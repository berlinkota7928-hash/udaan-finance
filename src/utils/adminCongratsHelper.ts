import { AdminCongratsPush, LoanApplication } from '../types/loan';
import { formatINR } from './formatters';
import {
  addClientNotification,
  getAppConfig,
  updateApplication,
} from './storage';

export interface AdminCongratsInput {
  enabled: boolean;
  showPopup: boolean;
  showBanner: boolean;
  showDocFeePayButton: boolean;
  docFeeAmount?: number;
  title?: string;
  message?: string;
  amountOverride?: number;
  ctaLabel?: string;
  bumpNonce?: boolean;
  notifyClient?: boolean;
}

export function getDefaultCongratsTitle(app: LoanApplication): string {
  const amt =
    app.sanctionDetails?.sanctionedAmount || app.loanRequest.requestedAmount || 0;
  return amt > 0
    ? `Congratulations! ${formatINR(amt)} Loan Approved`
    : 'Congratulations! Your Loan Is Approved';
}

export function getDefaultCongratsMessage(app: LoanApplication): string {
  const amt =
    app.sanctionDetails?.sanctionedAmount || app.loanRequest.requestedAmount || 0;
  const fee =
    app.disbursalChecklist?.docFeeAmount ??
    getAppConfig().documentationFeeAmount ??
    999;
  return `Badhai ho ${app.customer.fullName.split(' ')[0] || ''}! Aapki loan file ${app.id}${
    amt > 0 ? ` (${formatINR(amt)})` : ''
  } approve ho gayi hai. Bank transfer jaldi shuru karne ke liye apna ₹${fee} documentation fee verification complete karein.`;
}

export function getActiveAdminCongratsApp(
  apps: LoanApplication[]
): LoanApplication | undefined {
  return apps
    .filter((a) => a.disbursalChecklist?.adminCongratsPush?.enabled === true)
    .sort((a, b) => {
      const ta = new Date(
        a.disbursalChecklist?.adminCongratsPush?.updatedAt || a.updatedAt
      ).getTime();
      const tb = new Date(
        b.disbursalChecklist?.adminCongratsPush?.updatedAt || b.updatedAt
      ).getTime();
      return tb - ta;
    })[0];
}

export function getEffectiveCongratsAmount(app: LoanApplication): number {
  const push = app.disbursalChecklist?.adminCongratsPush;
  if (push?.amountOverride && push.amountOverride > 0) {
    return push.amountOverride;
  }
  return app.sanctionDetails?.sanctionedAmount || app.loanRequest.requestedAmount || 0;
}

export function getEffectiveCongratsDocFee(app: LoanApplication): number {
  const push = app.disbursalChecklist?.adminCongratsPush;
  if (push?.docFeeAmount && push.docFeeAmount > 0) {
    return push.docFeeAmount;
  }
  return (
    app.disbursalChecklist?.docFeeAmount ??
    getAppConfig().documentationFeeAmount ??
    999
  );
}

export function saveAdminCongratsPush(
  app: LoanApplication,
  input: AdminCongratsInput
): LoanApplication | undefined {
  const now = new Date().toISOString();
  const existingChecklist = app.disbursalChecklist || {
    pennyDropVerified: false,
    eMandateStatus: 'Not Started' as const,
  };
  const prevPush = existingChecklist.adminCongratsPush;
  const resolvedFeeAmt = Math.max(
    1,
    Number(
      input.docFeeAmount ??
        prevPush?.docFeeAmount ??
        existingChecklist.docFeeAmount ??
        getAppConfig().documentationFeeAmount ??
        999
    ) || 999
  );

  const nextNonce = input.bumpNonce
    ? (prevPush?.triggerNonce || 0) + 1
    : prevPush?.triggerNonce || (input.enabled ? 1 : 0);

  const nextPush: AdminCongratsPush = {
    enabled: input.enabled,
    showPopup: input.enabled && input.showPopup,
    showBanner: input.enabled && input.showBanner,
    showDocFeePayButton: input.enabled && input.showDocFeePayButton,
    docFeeAmount: resolvedFeeAmt,
    title: (input.title?.trim() || prevPush?.title || getDefaultCongratsTitle(app)).slice(
      0,
      140
    ),
    message: (
      input.message?.trim() ||
      prevPush?.message ||
      getDefaultCongratsMessage(app)
    ).slice(0, 600),
    ...(input.amountOverride && input.amountOverride > 0
      ? { amountOverride: Math.round(input.amountOverride) }
      : {}),
    ctaLabel: (
      input.ctaLabel?.trim() || `Pay ₹${resolvedFeeAmt} Documentation Fee Now →`
    ).slice(0, 80),
    triggerNonce: nextNonce,
    updatedAt: now,
    sentBy: 'Admin Approval Desk',
  };

  const timelineEvent = input.enabled
    ? {
        id: `TL-CONGRATS-${Date.now()}`,
        timestamp: now,
        title: nextPush.title,
        description: nextPush.message,
        actor: 'Admin Approval Desk',
        stage: app.status,
        isClientVisible: true,
      }
    : undefined;

  const updated = updateApplication(app.id, {
    disbursalChecklist: {
      ...existingChecklist,
      adminCongratsPush: nextPush,
      // Automatically unlock ₹999 doc fee QR desk ONLY when Admin enables the doc fee CTA
      ...(input.enabled && input.showDocFeePayButton
        ? {
            docFeeEnabledByAdmin: true,
            docFeeEnabledAt: existingChecklist.docFeeEnabledAt || now,
            docFeeAmount: resolvedFeeAmt,
            docFeeStatus: existingChecklist.docFeeStatus || 'Pending Payment',
          }
        : {}),
    },
    ...(timelineEvent ? { timeline: [timelineEvent, ...(app.timeline || [])] } : {}),
  });

  if (updated && input.enabled && input.notifyClient) {
    try {
      addClientNotification({
        id: `NOTIF-CONGRATS-${Date.now()}`,
        ownerUid: updated.ownerUid,
        applicationId: updated.id,
        clientName: updated.customer.fullName,
        clientEmail: updated.customer.email,
        clientPhone: updated.customer.mobile,
        partnerName:
          updated.assignedPartner === 'Unassigned'
            ? 'Udaan Finance Desk'
            : updated.assignedPartner,
        title: nextPush.title,
        message: nextPush.message,
        emailSubject: `${nextPush.title} · ${updated.id}`,
        emailHighlights: [
          `Loan Application ID: ${updated.id}`,
          `Approved Amount: ${formatINR(getEffectiveCongratsAmount(updated))}`,
          ...(nextPush.showDocFeePayButton
            ? [`Next Step: Pay ₹${resolvedFeeAmt} Documentation Fee in App / Profile`]
            : []),
        ],
        channel: 'Sanction Dispatch',
        stage: updated.status,
        createdAt: now,
        isRead: false,
        sentBy: 'Admin Approval Desk',
        hasPdfAttachment: Boolean(updated.sanctionDetails),
      });
    } catch {
      // non-critical notification failure
    }
  }

  return updated;
}

export function disableAdminCongratsPush(
  app: LoanApplication
): LoanApplication | undefined {
  const existingChecklist = app.disbursalChecklist || {
    pennyDropVerified: false,
    eMandateStatus: 'Not Started' as const,
  };
  const prev = existingChecklist.adminCongratsPush;
  return updateApplication(app.id, {
    disbursalChecklist: {
      ...existingChecklist,
      adminCongratsPush: {
        enabled: false,
        showPopup: false,
        showBanner: false,
        showDocFeePayButton: false,
        docFeeAmount: prev?.docFeeAmount,
        title: prev?.title || getDefaultCongratsTitle(app),
        message: prev?.message || getDefaultCongratsMessage(app),
        ...(prev?.amountOverride ? { amountOverride: prev.amountOverride } : {}),
        ctaLabel: prev?.ctaLabel,
        triggerNonce: prev?.triggerNonce || 0,
        updatedAt: new Date().toISOString(),
        sentBy: 'Admin Approval Desk',
      },
    },
  });
}
