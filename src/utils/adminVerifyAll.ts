import {
  ApplicationStatus,
  LendingPartnerName,
  LoanApplication,
  RegisteredClient,
  SanctionDetails,
} from '../types/loan';
import { calculateEMI, formatINR } from './formatters';
import {
  addClientNotification,
  buildNotificationForApplication,
  getAppConfig,
  getRegisteredClients,
  updateApplication,
  updateRegisteredClient,
} from './storage';

export interface VerifyAllOptions {
  markDisbursed?: boolean;
  includeDepositPaid?: boolean;
  partnerOverride?: LendingPartnerName | 'Unassigned';
  notifyClient?: boolean;
}

export interface VerifyAllResult {
  updatedApp?: LoanApplication;
  updatedClient?: RegisteredClient;
  summary: string;
}

function partnerLetterCode(partner: string): string {
  switch (partner) {
    case 'Aditya Birla Capital':
      return 'ABFL';
    case 'Axis Bank':
      return 'AXIS';
    case 'Muthoot Finance':
      return 'MUTHOOT';
    case 'Piramal Finance':
      return 'PIRAMAL';
    case 'Bajaj Finserv':
      return 'BAJAJ';
    case 'Home Credit':
      return 'HOMECRED';
    case 'TVS Credit':
      return 'TVSCR';
    default:
      return 'UDAAN';
  }
}

export function verifyAllDisbursalStepsForApplication(
  app: LoanApplication,
  linkedClient?: RegisteredClient,
  opts: VerifyAllOptions = {}
): VerifyAllResult {
  const now = new Date().toISOString();
  const appConfig = getAppConfig();
  const feeAmt = app.disbursalChecklist?.docFeeAmount || appConfig.documentationFeeAmount || 999;
  const includeDeposit = opts.includeDepositPaid !== false;
  const effectivePartner =
    (opts.partnerOverride && opts.partnerOverride !== 'Unassigned'
      ? opts.partnerOverride
      : app.assignedPartner && app.assignedPartner !== 'Unassigned'
      ? app.assignedPartner
      : 'Aditya Birla Capital') as LendingPartnerName;

  // 1. Verify all documents on the loan file
  const verifiedDocs = (app.documents || []).map((doc) => ({
    ...doc,
    status: 'Verified' as const,
  }));

  // 2. Ensure sanction details exist (preserving Admin edits if already sanctioned)
  const sanctionedAmount =
    app.sanctionDetails?.sanctionedAmount || app.loanRequest.requestedAmount;
  const approvedRoi = app.sanctionDetails?.approvedRoi || 11.25;
  const approvedTenureMonths =
    app.sanctionDetails?.approvedTenureMonths || app.loanRequest.requestedTenureMonths;
  const processingFeePercent = app.sanctionDetails?.processingFeePercent ?? 3;
  const processingFeeAmount =
    app.sanctionDetails?.processingFeeAmount ??
    Math.round((sanctionedAmount * processingFeePercent) / 100);
  const monthlyEmi =
    app.sanctionDetails?.monthlyEmi ||
    calculateEMI(sanctionedAmount, approvedRoi, approvedTenureMonths);
  const gstAmt = Math.round((processingFeeAmount * 18) / 100);

  const nextStatus: ApplicationStatus =
    opts.markDisbursed || app.status === 'disbursed' ? 'disbursed' : 'approved';

  const sanctionDetails: SanctionDetails = {
    ...(app.sanctionDetails || {}),
    sanctionedAmount,
    approvedRoi,
    approvedTenureMonths,
    monthlyEmi,
    processingFeePercent,
    processingFeeAmount,
    sanctionLetterNo:
      app.sanctionDetails?.sanctionLetterNo ||
      `${partnerLetterCode(effectivePartner)}/SAN/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`,
    sanctionDate: app.sanctionDetails?.sanctionDate || now,
    validUntil:
      app.sanctionDetails?.validUntil ||
      new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    conditions: app.sanctionDetails?.conditions || [
      'Digital loan agreement & KFS accepted',
      'KYC verification and target bank account confirmed',
      'e-NACH / UPI AutoPay mandate active',
    ],
    ...(nextStatus === 'disbursed'
      ? {
          disbursementDate: app.sanctionDetails?.disbursementDate || now,
          disbursementUtr:
            app.sanctionDetails?.disbursementUtr || `UDNUTR${Date.now().toString().slice(-8)}`,
          disbursedAmount:
            app.sanctionDetails?.disbursedAmount ??
            Math.max(0, sanctionedAmount - (processingFeeAmount + gstAmt)),
        }
      : {}),
  };

  // 3. Build complete verified disbursal checklist (turns all 5 steps green / Ready!)
  const ex = app.disbursalChecklist;
  const resolvedIssue = ex?.pendingIssueFix
    ? {
        ...ex.pendingIssueFix,
        active: false,
        status: 'resolved' as const,
        resolvedAt: now,
        updatedAt: now,
      }
    : undefined;

  const nextChecklist = {
    ...(ex || {}),
    // Step 2: Sanction / KFS Signed
    sanctionAcceptedAt: ex?.sanctionAcceptedAt || now,
    eSignVerified: true,
    eSignReference: ex?.eSignReference || `ESIGN-${Date.now().toString().slice(-8)}`,
    // Step 3: ₹999 Deposit Verified Paid
    ...(includeDeposit
      ? {
          docFeeEnabledByAdmin: true,
          docFeeEnabledAt: ex?.docFeeEnabledAt || now,
          docFeeAmount: feeAmt,
          docFeeStatus: 'Verified Paid' as const,
          docFeePaidAt: ex?.docFeePaidAt || now,
          docFeeVerifiedAt: ex?.docFeeVerifiedAt || now,
        }
      : {}),
    // Target Bank Penny-Drop Verified
    pennyDropVerified: true,
    bankVerifiedAt: ex?.bankVerifiedAt || now,
    // Step 4: e-NACH / AutoPay Verified Active
    eMandateStatus: 'Verified Active' as const,
    eMandateMethod: ex?.eMandateMethod || ('UPI AutoPay' as const),
    eMandateUmn: ex?.eMandateUmn || `UMN${Date.now().toString().slice(-10)}`,
    eMandateCompletedAt: ex?.eMandateCompletedAt || now,
    ...(ex?.eMandateProofFiles && ex.eMandateProofFiles.length > 0
      ? {
          eMandateProofStatus: 'Verified' as const,
          eMandateProofVerifiedAt: now,
        }
      : {}),
    // Step 5: Bank Transfer Enabled / Ready
    transferEnabledByAdmin: true,
    transferEnabledAt: ex?.transferEnabledAt || now,
    // Clear any open hold issue
    ...(resolvedIssue ? { pendingIssueFix: resolvedIssue } : {}),
  };

  const timelineEvent = {
    id: `TL-VERIFY-ALL-${Date.now()}`,
    timestamp: now,
    title:
      nextStatus === 'disbursed'
        ? 'All Steps Verified & Loan Disbursed ✓'
        : 'All Readiness Steps Verified by Admin ✓',
    description:
      nextStatus === 'disbursed'
        ? `KYC, KFS, ${includeDeposit ? `₹${feeAmt} Deposit, ` : ''}e-NACH & Bank Transfer marked Verified (${formatINR(sanctionedAmount)}).`
        : `KYC, Sanction/KFS, ${includeDeposit ? `₹${feeAmt} Deposit, ` : ''}e-NACH & Bank Account verified by Admin — Ready for Bank Transfer!`,
    actor: 'Admin Master Verification Command',
    stage: nextStatus,
    isClientVisible: true,
  };

  const updatedApp = updateApplication(app.id, {
    status: nextStatus,
    assignedPartner: effectivePartner,
    sanctionDetails,
    documents: verifiedDocs,
    disbursalChecklist: nextChecklist,
    timeline: [timelineEvent, ...(app.timeline || [])],
  });

  // 4. Verify linked RegisteredClient KYC / Selfie / Bank Statement / GPS too
  const targetClient =
    linkedClient ||
    (() => {
      const clients = getRegisteredClients();
      const mob10 = (app.customer.mobile || '').replace(/\D/g, '').slice(-10);
      const emLow = (app.customer.email || '').trim().toLowerCase();
      return clients.find(
        (c) =>
          (app.ownerUid && c.ownerUid === app.ownerUid) ||
          (mob10.length === 10 && c.phone.replace(/\D/g, '').slice(-10) === mob10) ||
          (emLow && c.email.trim().toLowerCase() === emLow)
      );
    })();

  let updatedClient: RegisteredClient | undefined;
  if (targetClient) {
    updatedClient = updateRegisteredClient(targetClient.id, {
      kycStatus: 'Verified',
      ...(targetClient.kycSelfieDataUrl ? { selfieStatus: 'Verified' } : {}),
      ...(targetClient.bankStatementFileName || targetClient.bankStatementFileDataUrl
        ? { bankStatementStatus: 'Verified' }
        : {}),
      ...(targetClient.gpsVerifiedCity || targetClient.gpsVerifiedLat !== undefined
        ? { gpsStatus: 'Verified' }
        : {}),
      adminNote: `All KYC & Readiness steps verified via Admin 1-Click Command on ${new Date().toLocaleDateString('en-IN')}.`,
    });
  }

  // 5. Notify client live
  if (updatedApp && opts.notifyClient !== false) {
    try {
      const notif = buildNotificationForApplication(updatedApp);
      addClientNotification(notif);
    } catch {
      // ignore non-critical notification dispatch errors
    }
  }

  return {
    updatedApp,
    updatedClient,
    summary:
      nextStatus === 'disbursed'
        ? `All steps verified & ${app.id} marked Disbursed ✓ (5/5 Done · 100%)`
        : `All steps verified for ${app.id} ✓ (KYC, KFS, ${includeDeposit ? `₹${feeAmt} Deposit, ` : ''}e-NACH & Bank Transfer Ready!)`,
  };
}
