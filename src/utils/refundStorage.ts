import {
  LoanApplication,
  RefundFeeType,
  RefundMode,
  RefundRecord,
  RefundStatus,
} from '../types/loan';
import {
  addClientNotification,
  buildNotificationForApplication,
  buildPremiumBankingEmailHtml,
  formatFormalEmailText,
  updateApplication,
} from './storage';
import { formatINR } from './formatters';
import { generateRefundId, getRefundStatusMeta } from './refundHelper';
import { sendTransactionalEmailApi } from './webhookClient';

export function saveRefundRecordOnApplication(params: {
  app: LoanApplication;
  existingRefund?: RefundRecord;
  feeType: RefundFeeType;
  originalPaidAmount: number;
  deductionAmount: number;
  refundAmount: number;
  originalPaymentUtr?: string;
  status: RefundStatus;
  mode: RefundMode;
  destinationUpi?: string;
  destinationBankName?: string;
  destinationAccountMasked?: string;
  destinationIfsc?: string;
  refundUtr?: string;
  reason: string;
  adminNote?: string;
  rejectionReason?: string;
  expectedCreditDate?: string;
  actor: string;
  isClientAction?: boolean;
  notifyClient?: boolean;
  eventTitle?: string;
  eventNote?: string;
}): { updatedApp?: LoanApplication; refund: RefundRecord } {
  const nowIso = new Date().toISOString();
  const prev = params.existingRefund || params.app.disbursalChecklist?.refundRecord;
  const isNew = !prev || (params.isClientAction ? prev.status === 'Processed' || prev.status === 'Rejected' : false);
  const refundId = isNew || !prev ? generateRefundId() : prev.id;
  const meta = getRefundStatusMeta(params.status);

  const eventTitle =
    params.eventTitle ||
    (isNew
      ? `Refund Case Created (${formatINR(params.refundAmount)})`
      : `Status updated to ${meta.label}`);

  const newEvent = {
    id: `rft-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    status: params.status,
    title: eventTitle,
    note:
      params.eventNote ||
      (params.status === 'Rejected'
        ? params.rejectionReason
        : params.refundUtr
        ? `UTR / Ref: ${params.refundUtr}`
        : params.adminNote || params.reason),
    actor: params.actor,
    timestamp: nowIso,
  };

  const refund: RefundRecord = {
    id: refundId,
    applicationId: params.app.id,
    clientId: prev?.clientId,
    clientName: params.app.customer.fullName,
    clientPhone: params.app.customer.mobile,
    clientEmail: params.app.customer.email,
    feeType: params.feeType,
    originalPaidAmount: Math.max(0, Math.round(params.originalPaidAmount)),
    deductionAmount: Math.max(0, Math.round(params.deductionAmount)),
    refundAmount: Math.max(0, Math.round(params.refundAmount)),
    originalPaymentUtr: params.originalPaymentUtr?.trim() || prev?.originalPaymentUtr,
    status: params.status,
    mode: params.mode,
    destinationUpi: params.destinationUpi?.trim() || undefined,
    destinationBankName: params.destinationBankName?.trim() || undefined,
    destinationAccountMasked: params.destinationAccountMasked?.trim() || undefined,
    destinationIfsc: params.destinationIfsc?.trim().toUpperCase() || undefined,
    refundUtr: params.refundUtr?.trim().toUpperCase() || prev?.refundUtr,
    reason: params.reason.trim() || 'Fee refund',
    adminNote: params.adminNote?.trim() || undefined,
    rejectionReason:
      params.status === 'Rejected'
        ? params.rejectionReason?.trim() || params.adminNote?.trim() || 'Declined after verification'
        : undefined,
    expectedCreditDate: params.expectedCreditDate?.trim() || prev?.expectedCreditDate,
    requestedAt: isNew || !prev ? nowIso : prev.requestedAt,
    updatedAt: nowIso,
    processedAt:
      params.status === 'Processed'
        ? nowIso
        : prev?.processedAt,
    processedBy:
      params.status === 'Processed' || !params.isClientAction
        ? params.actor
        : prev?.processedBy,
    timeline: [newEvent, ...(isNew || !prev ? [] : prev.timeline || [])].slice(0, 20),
  };

  const prevChecklist = params.app.disbursalChecklist || {
    pennyDropVerified: false,
    eMandateStatus: 'Not Started' as const,
  };

  const existingHistory = Array.isArray(prevChecklist.refundHistory)
    ? prevChecklist.refundHistory
    : [];
  const mergedHistory = [
    refund,
    ...existingHistory.filter((h) => h && h.id !== refund.id),
  ].slice(0, 12);

  const tlEntry = {
    id: `tl-rfd-${Date.now()}`,
    timestamp: nowIso,
    title: `Refund ${meta.label}: ${formatINR(refund.refundAmount)} (${refund.id})`,
    description: `${refund.feeType} · ${refund.mode}${refund.refundUtr ? ` · UTR: ${refund.refundUtr}` : ''}${refund.adminNote ? ` · ${refund.adminNote}` : ''}`,
    actor: params.actor,
    stage: params.app.status,
    isClientVisible: true,
  };

  const updatedApp = updateApplication(params.app.id, {
    disbursalChecklist: {
      ...prevChecklist,
      refundRecord: refund,
      refundHistory: mergedHistory,
    },
    timeline: [tlEntry, ...(params.app.timeline || [])].slice(0, 90),
  });

  if (updatedApp && params.notifyClient !== false && !params.isClientAction) {
    const notif = buildNotificationForApplication(
      updatedApp,
      `Refund Update: ${meta.label} — ${formatINR(refund.refundAmount)} (${refund.id})`,
      `${meta.summary} Fee Type: ${refund.feeType}. Refund Amount: ${formatINR(refund.refundAmount)}${refund.refundUtr ? `. Bank/UPI UTR: ${refund.refundUtr}` : ''}${refund.expectedCreditDate ? `. Expected Credit: ${refund.expectedCreditDate}` : ''}${refund.adminNote ? `. Note: ${refund.adminNote}` : ''}`,
      'Udaan Finance Refund & Accounts Desk'
    );
    addClientNotification(notif);
    if (updatedApp.customer.email) {
      void sendTransactionalEmailApi({
        toEmail: updatedApp.customer.email,
        toName: updatedApp.customer.fullName,
        subject: notif.emailSubject || `Refund Status Update - ${refund.id}`,
        textBody: formatFormalEmailText(notif, updatedApp),
        htmlBody: buildPremiumBankingEmailHtml(notif, updatedApp),
        applicationId: updatedApp.id,
      });
    }
  }

  return { updatedApp, refund };
}
