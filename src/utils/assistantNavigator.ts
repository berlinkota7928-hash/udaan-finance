import { LoanApplication, RegisteredClient, AppAdminConfig } from '../types/loan';
import { isPendingIssueVisibleToClient } from './pendingIssueHelper';

export type AssistantNavTarget =
  | 'none'
  | 'home'
  | 'apply_loan'
  | 'login'
  | 'loans'
  | 'my_loan'
  | 'eligibility'
  | 'calculator'
  | 'profile_account'
  | 'kyc_wizard'
  | 'pending_fix'
  | 'disbursal_desk'
  | 'my_balance'
  | 'refund_status'
  | 'deposit_balance'
  | 'repayment_desk'
  | 'helpdesk_modal'
  | 'grievance_policy'
  | 'credit_card_checker'
  | 'sanction_pdf'
  | 'track_public'
  | 'public_partners';

export const ALL_ASSISTANT_NAV_TARGETS: AssistantNavTarget[] = [
  'none',
  'home',
  'apply_loan',
  'login',
  'loans',
  'my_loan',
  'eligibility',
  'calculator',
  'profile_account',
  'kyc_wizard',
  'pending_fix',
  'disbursal_desk',
  'my_balance',
  'refund_status',
  'deposit_balance',
  'repayment_desk',
  'helpdesk_modal',
  'grievance_policy',
  'credit_card_checker',
  'sanction_pdf',
  'track_public',
  'public_partners',
];

export interface AssistantNextStepInfo {
  stepKey:
    | 'login'
    | 'pending_fix'
    | 'kyc'
    | 'apply'
    | 'under_review'
    | 'doc_fee_pay'
    | 'doc_fee_verifying'
    | 'sanction_esign'
    | 'bank_verify'
    | 'enach_mandate'
    | 'processing_fee'
    | 'bank_transfer_ready'
    | 'waiting_transfer_unlock'
    | 'disbursed_active'
    | 'rejected_support';
  target: AssistantNavTarget;
  shortLabel: string;
  explanation: string;
  progressLabel: string;
}

export interface AssistantLoanSnapshot {
  isLoggedIn: boolean;
  customerFirstName?: string;
  hasActiveApp: boolean;
  applicationId?: string;
  applicationStatus?: string;
  loanType?: string;
  approvedAmount?: number;
  kycVerified: boolean;
  hasPendingIssue: boolean;
  pendingIssueTitle?: string;
  pendingIssueReason?: string;
  pendingIssueAction?: string;
  pendingIssueCategory?: string;
  pendingIssuePriority?: string;
  pendingIssueStatus?: string;
  docFeeEnabled: boolean;
  docFeeAmount: number;
  docFeeStatus: 'Not Enabled' | 'Pending Payment' | 'Under Verification' | 'Verified Paid';
  sanctionEsignDone: boolean;
  bankVerified: boolean;
  eMandateStatus: 'Not Started' | 'Pending Auth' | 'Verified Active' | 'Bounced';
  processingFeeEnabled: boolean;
  processingFeeStatus: 'Not Enabled' | 'Pending Payment' | 'Under Verification' | 'Verified Paid';
  transferEnabled: boolean;
  repaymentEnabled: boolean;
  congratsActive: boolean;
  hasRefundRecord: boolean;
  refundStatus?: string;
  depositRefundUnlocked: boolean;
  canShowCibil: boolean;
  canShowCreditCard: boolean;
  showPartners: boolean;
  exactNextStep: AssistantNextStepInfo;
}

export function getAssistantTargetMeta(
  target: AssistantNavTarget,
  isLoggedIn: boolean
): { label: string; subtitle: string; requiresLogin: boolean } {
  switch (target) {
    case 'home':
      return {
        label: 'Home Screen',
        subtitle: isLoggedIn ? 'App Dashboard par jaayein' : 'Main Website Home',
        requiresLogin: false,
      };
    case 'apply_loan':
      return {
        label: 'Apply New Loan',
        subtitle: 'Paperless application form kholein',
        requiresLogin: false,
      };
    case 'login':
      return {
        label: 'Customer Login',
        subtitle: 'Apne account me sign in karein',
        requiresLogin: false,
      };
    case 'loans':
      return {
        label: 'Live Status Tracker',
        subtitle: 'Apni file ka exact live stage dekhein',
        requiresLogin: true,
      };
    case 'my_loan':
      return {
        label: 'My Loan Vault',
        subtitle: 'Approved loan details & disbursal checklist',
        requiresLogin: true,
      };
    case 'eligibility':
      return {
        label: 'Eligibility Check',
        subtitle: 'Live eligibility & quick verification',
        requiresLogin: true,
      };
    case 'calculator':
      return {
        label: 'EMI & Credit Tools',
        subtitle: 'EMI calculate aur score check karein',
        requiresLogin: false,
      };
    case 'profile_account':
      return {
        label: 'My Profile & Account',
        subtitle: 'Personal details, documents & settings',
        requiresLogin: true,
      };
    case 'kyc_wizard':
      return {
        label: 'KYC Verification',
        subtitle: 'PAN / Aadhaar / Selfie verify karein',
        requiresLogin: true,
      };
    case 'pending_fix':
      return {
        label: 'Pending Issue Fix',
        subtitle: 'Admin highlighted issue ko abhi solve karein',
        requiresLogin: true,
      };
    case 'disbursal_desk':
      return {
        label: 'Disbursal & Fee Desk',
        subtitle: 'Doc Fee, KFS e-Sign, Bank & e-NACH step',
        requiresLogin: true,
      };
    case 'my_balance':
      return {
        label: 'My Loan Balance',
        subtitle: 'Processing fee & bank transfer desk',
        requiresLogin: true,
      };
    case 'refund_status':
      return {
        label: 'Refund Tracker',
        subtitle: 'Refund UTR aur live status dekhein',
        requiresLogin: true,
      };
    case 'deposit_balance':
      return {
        label: 'Refundable Deposit',
        subtitle: '₹999 documentation deposit details',
        requiresLogin: true,
      };
    case 'repayment_desk':
      return {
        label: 'Repayment Desk',
        subtitle: 'EMI schedule aur payment options',
        requiresLogin: true,
      };
    case 'helpdesk_modal':
      return {
        label: 'HelpDesk & RM Support',
        subtitle: 'Direct support & FAQ kholein',
        requiresLogin: true,
      };
    case 'grievance_policy':
      return {
        label: 'Grievance Officer',
        subtitle: 'Official escalation & policy details',
        requiresLogin: true,
      };
    case 'credit_card_checker':
      return {
        label: 'Credit Card Checker',
        subtitle: 'Instant card eligibility check karein',
        requiresLogin: true,
      };
    case 'sanction_pdf':
      return {
        label: 'Sanction Letter PDF',
        subtitle: 'Apna official sanction letter dekhein',
        requiresLogin: true,
      };
    case 'track_public':
      return {
        label: 'Track Application',
        subtitle: 'File ID se status track karein',
        requiresLogin: false,
      };
    case 'public_partners':
      return {
        label: 'Lending Partners',
        subtitle: 'Authorized NBFC & bank partners dekhein',
        requiresLogin: false,
      };
    default:
      return { label: '', subtitle: '', requiresLogin: false };
  }
}

export function buildAssistantLoanSnapshot(params: {
  client?: RegisteredClient | null;
  activeApp?: LoanApplication | null;
  allApps?: LoanApplication[];
  appConfig?: Partial<AppAdminConfig>;
  showPartners?: boolean;
  canShowCibil?: boolean;
  canShowCreditCard?: boolean;
}): AssistantLoanSnapshot {
  const {
    client,
    activeApp,
    allApps = [],
    appConfig = {},
    showPartners = false,
    canShowCibil = true,
    canShowCreditCard = false,
  } = params;

  const isLoggedIn = Boolean(client);
  // Prefer any app that currently has an active admin-highlighted issue so we never miss a blocker
  const issueApp =
    allApps.find(
      (a) =>
        isPendingIssueVisibleToClient(a) &&
        a.disbursalChecklist?.pendingIssueFix?.priority === 'critical'
    ) ||
    allApps.find((a) => isPendingIssueVisibleToClient(a)) ||
    null;

  const primaryApp = issueApp || activeApp || allApps[0] || null;
  const chk = primaryApp?.disbursalChecklist;
  const issue = isPendingIssueVisibleToClient(primaryApp) ? chk?.pendingIssueFix : undefined;

  const docFeeAmount = Math.max(
    0,
    Number(
      chk?.adminCongratsPush?.docFeeAmount ??
        chk?.docFeeAmount ??
        appConfig.documentationFeeAmount ??
        999
    ) || 999
  );
  const docFeeEnabled = Boolean(
    chk?.docFeeEnabledByAdmin ||
      (chk?.adminCongratsPush?.enabled && chk?.adminCongratsPush?.showDocFeePayButton)
  );
  const docFeeStatus: AssistantLoanSnapshot['docFeeStatus'] = !docFeeEnabled
    ? 'Not Enabled'
    : chk?.docFeeStatus || 'Pending Payment';

  const kycVerified = Boolean(
    client?.kycStatus === 'Verified' ||
      (primaryApp && primaryApp.status !== 'submitted') ||
      (primaryApp?.documents || []).some(
        (d) => d.category === 'Identity Proof' && d.status === 'Verified'
      )
  );

  const sanctionEsignDone = Boolean(chk?.eSignVerified || chk?.sanctionAcceptedAt);
  const bankVerified = Boolean(chk?.pennyDropVerified);
  const eMandateStatus = chk?.eMandateStatus || 'Not Started';
  const processingFeeEnabled = Boolean(chk?.processingFeeEnabledByAdmin);
  const processingFeeStatus: AssistantLoanSnapshot['processingFeeStatus'] = !processingFeeEnabled
    ? 'Not Enabled'
    : chk?.processingFeeStatus || 'Pending Payment';
  const transferEnabled = Boolean(chk?.transferEnabledByAdmin);
  const repaymentEnabled = Boolean(chk?.repaymentEnabledByAdmin);
  const congratsActive = Boolean(chk?.adminCongratsPush?.enabled);
  const hasRefundRecord = Boolean(chk?.refundRecord);
  const depositRefundUnlocked = Boolean(chk?.depositRefundUnlockedByAdmin);

  const completedChecklistCount = [
    docFeeStatus === 'Verified Paid',
    sanctionEsignDone,
    bankVerified,
    eMandateStatus === 'Verified Active',
    transferEnabled || primaryApp?.status === 'disbursed',
  ].filter(Boolean).length;

  const progressLabel = primaryApp
    ? primaryApp.status === 'approved' || primaryApp.status === 'disbursed'
      ? `${completedChecklistCount}/5 Disbursal Steps Done`
      : primaryApp.status.replace(/_/g, ' ').toUpperCase()
    : kycVerified
    ? 'KYC Verified'
    : 'Ready to Apply';

  // Authoritative, deterministic next step computation (ZERO guessing)
  let exactNextStep: AssistantNextStepInfo;
  if (!isLoggedIn) {
    exactNextStep = {
      stepKey: 'login',
      target: 'login',
      shortLabel: 'Login / Apply Now',
      explanation: 'Pehle apne account me login karein ya naya loan apply karein.',
      progressLabel: 'Guest Mode',
    };
  } else if (issue) {
    exactNextStep = {
      stepKey: 'pending_fix',
      target: 'pending_fix',
      shortLabel: `Fix Issue: ${issue.title}`,
      explanation:
        issue.status === 'client_submitted'
          ? 'Aapka issue fix proof submit ho chuka hai, ab Admin verification chal rahi hai.'
          : issue.requiredAction || issue.reason,
      progressLabel: 'Action Required',
    };
  } else if (!primaryApp) {
    exactNextStep = kycVerified
      ? {
          stepKey: 'apply',
          target: 'apply_loan',
          shortLabel: 'Apply for a Loan',
          explanation: 'Aapki KYC ready hai! Ab bas loan amount select karke apply karein.',
          progressLabel,
        }
      : {
          stepKey: 'kyc',
          target: 'kyc_wizard',
          shortLabel: 'Complete KYC First',
          explanation: 'Fast approval ke liye pehle apni basic KYC (PAN/Aadhaar/Selfie) complete karein.',
          progressLabel,
        };
  } else if (primaryApp.status === 'rejected') {
    exactNextStep = {
      stepKey: 'rejected_support',
      target: 'helpdesk_modal',
      shortLabel: 'Speak to HelpDesk',
      explanation: 'Is file ke next option ya re-application ke liye HelpDesk team se baat karein.',
      progressLabel: 'Review Closed',
    };
  } else if (primaryApp.status === 'disbursed') {
    exactNextStep = {
      stepKey: 'disbursed_active',
      target: repaymentEnabled ? 'repayment_desk' : 'my_loan',
      shortLabel: repaymentEnabled ? 'Manage EMI Repayment' : 'Loan Disbursed',
      explanation: repaymentEnabled
        ? 'Aapka loan disbursed hai — EMI schedule aur repayment yahan se dekh sakte hain.'
        : 'Aapka loan successfully disburse ho chuka hai! Saari details My Loan Vault me hain.',
      progressLabel: '5/5 Complete',
    };
  } else if (docFeeEnabled && docFeeStatus === 'Pending Payment') {
    exactNextStep = {
      stepKey: 'doc_fee_pay',
      target: 'disbursal_desk',
      shortLabel: `Pay ₹${docFeeAmount} Doc Fee`,
      explanation: `Aapka next step Disbursal Desk par ₹${docFeeAmount} refundable documentation deposit complete karna hai.`,
      progressLabel,
    };
  } else if (docFeeEnabled && docFeeStatus === 'Under Verification') {
    exactNextStep = {
      stepKey: 'doc_fee_verifying',
      target: 'disbursal_desk',
      shortLabel: `₹${docFeeAmount} Under Verification`,
      explanation: `Aapki ₹${docFeeAmount} deposit receipt mil chuki hai aur verification me hai — dubara pay NA karein!`,
      progressLabel,
    };
  } else if (primaryApp.status === 'approved' && !sanctionEsignDone) {
    exactNextStep = {
      stepKey: 'sanction_esign',
      target: 'disbursal_desk',
      shortLabel: 'Sign KFS / Sanction',
      explanation: 'Congratulations! Aapka loan approved hai — ab Disbursal Desk par KFS e-Sign complete karein.',
      progressLabel,
    };
  } else if (primaryApp.status === 'approved' && !bankVerified) {
    exactNextStep = {
      stepKey: 'bank_verify',
      target: 'disbursal_desk',
      shortLabel: 'Verify Bank Account',
      explanation: 'Apna bank account aur IFSC verify karein taaki loan amount sahi account me transfer ho sake.',
      progressLabel,
    };
  } else if (primaryApp.status === 'approved' && eMandateStatus !== 'Verified Active') {
    exactNextStep = {
      stepKey: 'enach_mandate',
      target: 'disbursal_desk',
      shortLabel:
        eMandateStatus === 'Bounced'
          ? 'Re-do e-NACH Mandate'
          : eMandateStatus === 'Pending Auth'
          ? 'e-NACH Under Review'
          : 'Complete e-NACH Mandate',
      explanation:
        eMandateStatus === 'Pending Auth'
          ? 'Aapka e-NACH / AutoPay submission verification me hai.'
          : 'Bank transfer se pehle Disbursal Desk par NPCI e-Mandate / AutoPay complete karein.',
      progressLabel,
    };
  } else if (
    primaryApp.status === 'approved' &&
    processingFeeEnabled &&
    processingFeeStatus === 'Pending Payment'
  ) {
    exactNextStep = {
      stepKey: 'processing_fee',
      target: 'my_balance',
      shortLabel: 'Complete Processing Fee',
      explanation: 'My Loan Balance me jaakar applicable processing fee step complete karein.',
      progressLabel,
    };
  } else if (primaryApp.status === 'approved' && transferEnabled) {
    exactNextStep = {
      stepKey: 'bank_transfer_ready',
      target: 'my_balance',
      shortLabel: 'Transfer Ready!',
      explanation: 'Sabhi steps complete hain! My Loan Balance me jaakar Bank Transfer request confirm karein.',
      progressLabel,
    };
  } else if (primaryApp.status === 'approved') {
    exactNextStep = {
      stepKey: 'waiting_transfer_unlock',
      target: 'my_loan',
      shortLabel: 'Final Transfer Approval',
      explanation: 'Aapke saare required steps complete hain — final disbursal clearance jald activate hoga.',
      progressLabel,
    };
  } else {
    exactNextStep = {
      stepKey: 'under_review',
      target: 'loans',
      shortLabel: 'File Under Review',
      explanation: `Aapki file (${primaryApp.id}) abhi credit review stage par hai — Live Status Tracker par update check karte rahein.`,
      progressLabel,
    };
  }

  return {
    isLoggedIn,
    customerFirstName: client?.firstName,
    hasActiveApp: Boolean(primaryApp),
    applicationId: primaryApp?.id,
    applicationStatus: primaryApp?.status,
    loanType: primaryApp?.loanRequest?.loanType,
    approvedAmount:
      primaryApp?.disbursalChecklist?.adminCongratsPush?.amountOverride ||
      primaryApp?.sanctionDetails?.sanctionedAmount ||
      primaryApp?.loanRequest?.requestedAmount,
    kycVerified,
    hasPendingIssue: Boolean(issue),
    pendingIssueTitle: issue?.title,
    pendingIssueReason: issue?.reason,
    pendingIssueAction: issue?.requiredAction,
    pendingIssueCategory: issue?.category,
    pendingIssuePriority: issue?.priority,
    pendingIssueStatus: issue?.status,
    docFeeEnabled,
    docFeeAmount,
    docFeeStatus,
    sanctionEsignDone,
    bankVerified,
    eMandateStatus,
    processingFeeEnabled,
    processingFeeStatus,
    transferEnabled,
    repaymentEnabled,
    congratsActive,
    hasRefundRecord,
    refundStatus: chk?.refundRecord?.status,
    depositRefundUnlocked,
    canShowCibil,
    canShowCreditCard,
    showPartners,
    exactNextStep,
  };
}

/**
 * Deterministic safety guardrail: verifies the ML-chosen route against the user's real live state.
 * Guarantees the voice assistant never navigates a client to a locked, non-existent, or wrong step.
 */
export function validateAssistantNavigation(
  requested: AssistantNavTarget,
  snapshot: AssistantLoanSnapshot
): { target: AssistantNavTarget; corrected: boolean; correctionNote?: string } {
  if (!requested || requested === 'none') {
    return { target: 'none', corrected: false };
  }

  const meta = getAssistantTargetMeta(requested, snapshot.isLoggedIn);

  // Guest user asking for logged-in screen -> route cleanly to login (or public equivalent)
  if (!snapshot.isLoggedIn && meta.requiresLogin) {
    if (requested === 'loans' || requested === 'my_loan' || requested === 'disbursal_desk') {
      return {
        target: 'login',
        corrected: true,
        correctionNote: 'Is page ko kholne ke liye pehle login karein.',
      };
    }
    return {
      target: 'login',
      corrected: true,
      correctionNote: 'Is option ke liye pehle apne account me sign in karein.',
    };
  }

  // Logged-in user asking for login -> send straight to their real next step
  if (snapshot.isLoggedIn && requested === 'login') {
    return {
      target: snapshot.exactNextStep.target,
      corrected: true,
      correctionNote: 'Aap pehle se login hain — seedha aapke active step par le ja raha hoon.',
    };
  }

  // Public track while logged in -> live in-app tracker
  if (snapshot.isLoggedIn && requested === 'track_public') {
    return { target: 'loans', corrected: true };
  }

  // Partners hidden by Admin toggle
  if (requested === 'public_partners' && !snapshot.showPartners) {
    return { target: 'home', corrected: true };
  }

  // Credit card checker disabled
  if (requested === 'credit_card_checker' && !snapshot.canShowCreditCard) {
    return {
      target: snapshot.exactNextStep.target,
      corrected: true,
      correctionNote: 'Credit Card checker abhi off hai.',
    };
  }

  // Pending issue fix requested when NO active issue exists
  if (requested === 'pending_fix' && !snapshot.hasPendingIssue) {
    return {
      target: snapshot.hasActiveApp ? 'loans' : 'apply_loan',
      corrected: true,
      correctionNote: snapshot.hasActiveApp
        ? 'Achi khabar hai! Aapki file par koi pending issue nahi hai — Live Status Tracker khol raha hoon.'
        : 'Aapki koi active loan file abhi nahi hai.',
    };
  }

  // Disbursal Desk requested before approval & without doc fee enabled
  if (
    requested === 'disbursal_desk' &&
    !snapshot.docFeeEnabled &&
    snapshot.applicationStatus !== 'approved' &&
    snapshot.applicationStatus !== 'disbursed'
  ) {
    return {
      target: snapshot.exactNextStep.target,
      corrected: true,
      correctionNote: snapshot.hasActiveApp
        ? 'Abhi aapka Disbursal / Fee step open nahi hua hai — pehle aapka current live step dikha raha hoon.'
        : 'Pehle loan apply karein, uske baad Disbursal Desk khulega.',
    };
  }

  // My Balance requested before approval/processing fee/transfer
  if (
    requested === 'my_balance' &&
    snapshot.applicationStatus !== 'approved' &&
    snapshot.applicationStatus !== 'disbursed' &&
    !snapshot.processingFeeEnabled &&
    !snapshot.transferEnabled
  ) {
    return {
      target: snapshot.exactNextStep.target,
      corrected: true,
      correctionNote: 'Loan approval ke baad My Loan Balance active hota hai.',
    };
  }

  // Repayment desk requested while disabled
  if (requested === 'repayment_desk' && !snapshot.repaymentEnabled) {
    return {
      target: snapshot.exactNextStep.target,
      corrected: true,
      correctionNote: 'Repayment option abhi active nahi hai (loan disbursal ke baad on hota hai).',
    };
  }

  // Sanction PDF requested when no sanction/approved app exists
  if (
    requested === 'sanction_pdf' &&
    (!snapshot.hasActiveApp ||
      (snapshot.applicationStatus !== 'approved' && snapshot.applicationStatus !== 'disbursed'))
  ) {
    return {
      target: snapshot.hasActiveApp ? 'loans' : 'apply_loan',
      corrected: true,
      correctionNote: 'Sanction letter approval ke baad available hota hai.',
    };
  }

  // Refund status requested when user has no refund/doc fee payment yet
  if (
    requested === 'refund_status' &&
    !snapshot.hasRefundRecord &&
    snapshot.docFeeStatus !== 'Verified Paid' &&
    snapshot.docFeeStatus !== 'Under Verification'
  ) {
    return {
      target: snapshot.depositRefundUnlocked ? 'deposit_balance' : snapshot.exactNextStep.target,
      corrected: true,
      correctionNote: 'Abhi koi refund record active nahi hai.',
    };
  }

  // CIBIL / calculator redirect when CIBIL disabled inside client app
  if (requested === 'calculator' && snapshot.isLoggedIn && !snapshot.canShowCibil) {
    return { target: 'calculator', corrected: false };
  }

  return { target: requested, corrected: false };
}
