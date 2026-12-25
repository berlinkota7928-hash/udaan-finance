import React, { useState, useRef } from 'react';
import { 
  LoanApplication, 
  ApplicationStatus, 
  DisbursalChecklist,
  LendingPartnerName,
  SanctionDetails,
  RejectionDetails,
  ClientNotification,
} from '../../types/loan';
import {
  updateApplication,
  addClientNotification,
  buildNotificationForApplication,
  getClientNotifications,
  formatFormalEmailText,
  getAppConfig,
  getRegisteredClients,
  getLoginSecurityLogs,
  getApplications,
  updateRegisteredClient,
  getLoanRepayments,
  getDuplicateLoanAttempts,
  buildPremiumBankingEmailHtml,
} from '../../utils/storage';
import { getDuplicateColumnMeta } from '../../utils/duplicateLoanGuard';
import { computeEmiDueReminderMeta } from '../../utils/hdDocumentGenerator';
import { scanCrossAccountAnomalies } from '../../utils/fraudTelemetry';
import { computeCreditTrustScore } from '../../utils/riskScore';
import { 
  formatINR, 
  formatDate, 
  formatDateOnly, 
  calculateEMI, 
  getStatusMeta,
  getPartnerBrandMeta 
} from '../../utils/formatters';
import { PartnerLogo } from '../common/BankLogos';
import { buildClientWhatsAppHref, buildClientWhatsAppMessage } from '../../utils/whatsappHelper';
import {
  buildRefundWhatsAppHref,
  detectPaidFeesForApp,
  downloadRefundVoucher,
  getRefundStatusMeta,
} from '../../utils/refundHelper';
import { saveRefundRecordOnApplication } from '../../utils/refundStorage';
import { emitFinTechWebhookEvent, sendTransactionalEmailApi } from '../../utils/webhookClient';
import {
  AdminDocumentLightbox,
  LightboxBorrowerContext,
  LightboxDocumentInput,
} from './AdminDocumentLightbox';
import { 
  X, 
  Check, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  FileText, 
  Building2, 
  Send, 
  AlertTriangle,
  User,
  CreditCard,
  Briefcase,
  Phone,
  Printer,
  ChevronRight,
  ShieldCheck,
  Award,
  Bell,
  Mail,
  CheckCheck,
  MessageCircle,
  Copy,
  QrCode,
  Landmark,
  Banknote,
  Lock,
  Unlock,
  Camera,
  MapPin,
  Eye,
  Upload,
} from 'lucide-react';
import { DocumentItem } from '../../types/loan';
import {
  ADMIN_STANDARD_DOC_SLOTS,
  adminUploadClientDocument,
  detectDocSlotKey,
} from '../../utils/adminDocUpload';
import { DisbursalReadinessBar } from '../customer/DisbursalReadinessBar';
import {
  computeSmartUnderwriting,
  decodeRiskFlag,
} from '../../utils/adminRiskDecoder';
import { Sparkles } from 'lucide-react';
import { AdminPendingIssueTool } from './AdminPendingIssueTool';
import { verifyAllDisbursalStepsForApplication } from '../../utils/adminVerifyAll';
import { AdminCongratsControlTool } from './AdminCongratsControlTool';

interface ApplicationDetailModalProps {
  application: LoanApplication;
  onClose: () => void;
  onOpenCam: (app: LoanApplication) => void;
}

export const ApplicationDetailModal: React.FC<ApplicationDetailModalProps> = ({
  application,
  onClose,
  onOpenCam,
}) => {
  const [currentApp, setCurrentApp] = useState<LoanApplication>(application);
  const [activeTab, setActiveTab] = useState<'decision' | 'documents' | 'profile' | 'notes' | 'notifications'>('decision');
  const [autoSendNotification, setAutoSendNotification] = useState<boolean>(true);
  const [customAlertTitle, setCustomAlertTitle] = useState<string>('');
  const [customAlertBody, setCustomAlertBody] = useState<string>('');
  const [alertSentToast, setAlertSentToast] = useState<string | null>(null);
  const [dispatchedList, setDispatchedList] = useState(() => getClientNotifications(application.id));
  const [isEmailPreviewOpen, setIsEmailPreviewOpen] = useState<boolean>(false);
  const [emailPreviewMode, setEmailPreviewMode] = useState<'current' | 'sample_approved' | 'sample_disbursed'>('sample_approved');
  const [inspectDocState, setInspectDocState] = useState<{
    doc: LightboxDocumentInput;
    gateType?: 'selfie' | 'bank';
  } | null>(null);
  const [adminDocVerifyOnUpload, setAdminDocVerifyOnUpload] = useState<boolean>(true);
  const [adminCustomDocName, setAdminCustomDocName] = useState<string>('');
  const [adminCustomDocCategory, setAdminCustomDocCategory] =
    useState<DocumentItem['category']>('Identity Proof');
  const [adminUploadingDocKey, setAdminUploadingDocKey] = useState<string | null>(null);
  const [adminDocToast, setAdminDocToast] = useState<string | null>(null);
  const [depositHoldNoteInput, setDepositHoldNoteInput] = useState<string>(
    currentApp.disbursalChecklist?.depositHoldNote || ''
  );
  const [mandateProofRemarkInput, setMandateProofRemarkInput] = useState<string>(
    currentApp.disbursalChecklist?.eMandateProofAdminRemark || ''
  );
  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);

  // Decision Form State
  const [decisionType, setDecisionType] = useState<'approve' | 'reject' | 'progress'>(
    currentApp.status === 'approved'
      ? 'approve'
      : currentApp.status === 'rejected'
      ? 'reject'
      : 'progress'
  );
  const [targetStatus, setTargetStatus] = useState<ApplicationStatus>(currentApp.status);
  const [assignedPartner, setAssignedPartner] = useState<LendingPartnerName | 'Unassigned'>(currentApp.assignedPartner);
  const [partnerRefNumber, setPartnerRefNumber] = useState<string>(currentApp.partnerRefNumber || '');

  // Sanction form fields
  const [sanctionAmount, setSanctionAmount] = useState<number>(
    currentApp.sanctionDetails?.sanctionedAmount || currentApp.loanRequest.requestedAmount
  );
  const [approvedRoi, setApprovedRoi] = useState<number>(
    currentApp.sanctionDetails?.approvedRoi || 11.25
  );
  const [approvedTenure, setApprovedTenure] = useState<number>(
    currentApp.sanctionDetails?.approvedTenureMonths || currentApp.loanRequest.requestedTenureMonths
  );
  const [processingFeePercent, setProcessingFeePercent] = useState<number>(
    currentApp.sanctionDetails?.processingFeePercent || 3
  );
  const [disbursedUtr, setDisbursedUtr] = useState<string>(
    currentApp.sanctionDetails?.disbursementUtr || ''
  );
  const [enableDocFeeOnApprove, setEnableDocFeeOnApprove] = useState<boolean>(
    currentApp.status === 'approved' || currentApp.status === 'disbursed'
      ? Boolean(currentApp.disbursalChecklist?.docFeeEnabledByAdmin)
      : getAppConfig().autoEnableDocFeeOnApprove !== false
  );

  // Rejection form fields
  const [rejectionReason, setRejectionReason] = useState<string>(
    currentApp.rejectionDetails?.primaryReason || 'CIBIL Score below lending policy cutoff (720 required)'
  );
  const [rejectionRemarks, setRejectionRemarks] = useState<string>(
    currentApp.rejectionDetails?.detailedRemarks || 'Credit bureau review indicates multiple inquiries in last 60 days and high existing revolving balance.'
  );
  const [agencyRecommendation, setAgencyRecommendation] = useState<string>(
    currentApp.rejectionDetails?.agencyRecommendation || 'Recommend re-routing file to Si Creva Capital (our NBFC partner) which approves moderate CIBIL profiles (650+) with quick 1-day turnaround.'
  );
  const [suggestedAlternativePartner, setSuggestedAlternativePartner] = useState<LendingPartnerName>(
    'Si Creva Capital'
  );

  // Notes state
  const [newNoteText, setNewNoteText] = useState<string>('');
  const [isClientVisibleNote, setIsClientVisibleNote] = useState<boolean>(true);

  // Admin Editable Borrower & Loan Request fields
  const [editFullName, setEditFullName] = useState<string>(currentApp.customer.fullName);
  const [editMobile, setEditMobile] = useState<string>(currentApp.customer.mobile);
  const [editEmail, setEditEmail] = useState<string>(currentApp.customer.email);
  const [editPan, setEditPan] = useState<string>(currentApp.customer.panNumber);
  const [editCity, setEditCity] = useState<string>(currentApp.customer.city);
  const [editEmpType, setEditEmpType] = useState(currentApp.financials.employmentType);
  const [editEmployer, setEditEmployer] = useState<string>(currentApp.financials.employerOrBusinessName);
  const [editIncome, setEditIncome] = useState<number>(currentApp.financials.monthlyInHandIncome);
  const [editCibil, setEditCibil] = useState<number>(currentApp.financials.estimatedCibilScore);
  const [editRequestedAmount, setEditRequestedAmount] = useState<number>(currentApp.loanRequest.requestedAmount);
  const [editRequestedTenure, setEditRequestedTenure] = useState<number>(currentApp.loanRequest.requestedTenureMonths);
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);
  const [decisionSavedMsg, setDecisionSavedMsg] = useState<string | null>(null);
  const [copiedWhatsAppMsg, setCopiedWhatsAppMsg] = useState<boolean>(false);

  // e-Mandate / Auto-Debit Tracking State
  const [eMandateStatus, setEMandateStatus] = useState<DisbursalChecklist['eMandateStatus']>(
    currentApp.disbursalChecklist?.eMandateStatus || 'Not Started'
  );
  const [eMandateMethod, setEMandateMethod] = useState<NonNullable<DisbursalChecklist['eMandateMethod']>>(
    currentApp.disbursalChecklist?.eMandateMethod || 'UPI AutoPay'
  );
  const [eMandateUmn, setEMandateUmn] = useState<string>(
    currentApp.disbursalChecklist?.eMandateUmn || currentApp.disbursalChecklist?.eMandateRef || ''
  );
  const [eMandateBounceReason, setEMandateBounceReason] = useState<string>(
    currentApp.disbursalChecklist?.eMandateBounceReason || ''
  );

  const handleCopyWhatsAppUpdate = (customOverride?: { title?: string; body?: string }) => {
    const text = buildClientWhatsAppMessage(currentApp, customOverride);
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setCopiedWhatsAppMsg(true);
      setTimeout(() => setCopiedWhatsAppMsg(false), 2500);
    }
  };

  const handleVerifyDocFeePaid = () => {
    const existingChecklist = currentApp.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const verifiedAt = new Date().toISOString();
    const feeAmt = existingChecklist.docFeeAmount || 999;
    const utrNote = existingChecklist.docFeeUtr ? ` (UTR: ${existingChecklist.docFeeUtr})` : '';
    const tlEvent = {
      id: `tl-${Date.now()}`,
      timestamp: verifiedAt,
      title: `₹${feeAmt} Documentation Fee Verified Paid`,
      description: `Admin accounts desk confirmed receipt of ₹${feeAmt} documentation & stamp duty fee${utrNote}. File moved to final approval & disbursal release queue.`,
      actor: 'Udaan Finance Accounts Desk',
      stage: currentApp.status,
      isClientVisible: true,
    };
    const updated = updateApplication(currentApp.id, {
      disbursalChecklist: {
        ...existingChecklist,
        docFeeAmount: feeAmt,
        docFeeStatus: 'Verified Paid',
        docFeeVerifiedAt: verifiedAt,
      },
      timeline: [tlEvent, ...currentApp.timeline],
    });
    if (updated) {
      setCurrentApp(updated);
      const notif = buildNotificationForApplication(
        updated,
        `₹${feeAmt} Documentation Fee Verified ✓ (${updated.id})`,
        `Your ₹${feeAmt} documentation payment${utrNote} is confirmed by Udaan Finance. Your loan is now in Final Approval & Treasury Release stage.`,
        'Udaan Finance Accounts & Disbursal Desk'
      );
      addClientNotification(notif);
      setDispatchedList(getClientNotifications(updated.id));
      void sendTransactionalEmailApi({
        toEmail: notif.clientEmail,
        toName: notif.clientName,
        subject: notif.emailSubject,
        textBody: formatFormalEmailText(notif, updated),
        htmlBody: buildPremiumBankingEmailHtml(notif, updated),
        applicationId: updated.id,
      });
      void emitFinTechWebhookEvent({
        eventType: 'documentation_fee.verified',
        applicationId: updated.id,
        partnerName: updated.assignedPartner,
        status: updated.status,
        summary: `Admin verified ₹${feeAmt} documentation fee${utrNote}`,
      });
      setDecisionSavedMsg(`₹${feeAmt} Documentation Fee marked Verified Paid & client notified!`);
      setTimeout(() => setDecisionSavedMsg(null), 4000);
    }
  };

  const handleResetDocFeeSubmission = () => {
    const existingChecklist = currentApp.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const nowIso = new Date().toISOString();
    const feeAmt = existingChecklist.docFeeAmount || getAppConfig().documentationFeeAmount || 999;
    const updated = updateApplication(currentApp.id, {
      disbursalChecklist: {
        ...existingChecklist,
        docFeeEnabledByAdmin: true,
        docFeeAmount: feeAmt,
        docFeeStatus: 'Pending Payment',
        docFeeAdminRemark:
          `UTR / payment screenshot could not be matched. Please pay ₹${feeAmt} on Company QR & upload a clear payment screenshot or valid UTR.`,
      },
      timeline: [
        {
          id: `tl-${Date.now()}`,
          timestamp: nowIso,
          title: `₹${feeAmt} Payment Proof Re-upload Requested`,
          description: `Admin reset ₹${feeAmt} verification status and asked borrower to upload valid UTR / screenshot.`,
          actor: 'Udaan Finance Accounts Desk',
          stage: currentApp.status,
          isClientVisible: true,
        },
        ...currentApp.timeline,
      ],
    });
    if (updated) {
      setCurrentApp(updated);
      setDecisionSavedMsg(`Reset ₹${feeAmt} fee to Pending Payment so client can re-upload proof.`);
      setTimeout(() => setDecisionSavedMsg(null), 4000);
    }
  };

  const handleToggleEarlyDepositRefund = (unlock: boolean) => {
    const existingChecklist = currentApp.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const nowIso = new Date().toISOString();
    const updated = updateApplication(currentApp.id, {
      disbursalChecklist: {
        ...existingChecklist,
        depositRefundUnlockedByAdmin: unlock,
        depositRefundUnlockedAt: unlock ? nowIso : undefined,
      },
      timeline: [
        {
          id: `tl-dep-${Date.now()}`,
          timestamp: nowIso,
          title: unlock
            ? 'Early Deposit Refund Unlocked by Admin'
            : 'Early Deposit Refund Locked (Unlocks on Loan Transfer)',
          description: unlock
            ? 'Customer can now raise a self-service ₹999 deposit refund request from Profile → Refundable Deposit.'
            : 'Deposit refund button will unlock automatically once loan transfers to customer bank.',
          actor: 'Udaan Finance Accounts Desk',
          stage: currentApp.status,
          isClientVisible: true,
        },
        ...currentApp.timeline,
      ],
    });
    if (updated) {
      setCurrentApp(updated);
      setDecisionSavedMsg(
        unlock
          ? 'Early Deposit Refund Unlocked! Client can now raise refund request in Profile → Refundable Deposit.'
          : 'Deposit Refund locked until loan transfer completes.'
      );
      setTimeout(() => setDecisionSavedMsg(null), 4000);
    }
  };

  const handleSaveDepositHoldNote = () => {
    const existingChecklist = currentApp.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const updated = updateApplication(currentApp.id, {
      disbursalChecklist: {
        ...existingChecklist,
        depositHoldNote: depositHoldNoteInput.trim() || undefined,
      },
    });
    if (updated) {
      setCurrentApp(updated);
      setDecisionSavedMsg('Deposit note updated & synced to client Profile!');
      setTimeout(() => setDecisionSavedMsg(null), 3500);
    }
  };

  const handleVerifyMandateProofs = () => {
    const existingChecklist = currentApp.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const nowIso = new Date().toISOString();
    const updated = updateApplication(currentApp.id, {
      disbursalChecklist: {
        ...existingChecklist,
        eMandateProofStatus: 'Verified',
        eMandateProofVerifiedAt: nowIso,
        eMandateProofAdminRemark: mandateProofRemarkInput.trim() || undefined,
      },
      timeline: [
        {
          id: `tl-mpv-${Date.now()}`,
          timestamp: nowIso,
          title: 'e-Mandate Proof Photos Verified & Locked ✓',
          description:
            'Accounts Desk verified uploaded e-Mandate proof photos. Client upload is now permanently locked.',
          actor: 'Udaan Finance Accounts Desk',
          stage: currentApp.status,
          isClientVisible: true,
        },
        ...currentApp.timeline,
      ],
    });
    if (updated) {
      setCurrentApp(updated);
      const notif = buildNotificationForApplication(
        updated,
        `e-Mandate Proofs Verified ✓ (${updated.id})`,
        'Your uploaded e-Mandate proof photos have been verified by Udaan Finance Accounts Desk.',
        'Udaan Finance Accounts Desk'
      );
      addClientNotification(notif);
      setDispatchedList(getClientNotifications(updated.id));
      setDecisionSavedMsg('e-Mandate proofs Verified & locked! Client can no longer re-upload.');
      setTimeout(() => setDecisionSavedMsg(null), 4000);
    }
  };

  const handleRequestMandateProofReupload = () => {
    const existingChecklist = currentApp.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const remark =
      mandateProofRemarkInput.trim() ||
      'Uploaded proof photo(s) were unclear or incomplete. Please re-upload clear photos.';
    const nowIso = new Date().toISOString();
    const updated = updateApplication(currentApp.id, {
      disbursalChecklist: {
        ...existingChecklist,
        eMandateProofStatus: 'Re-upload Requested',
        eMandateProofAdminRemark: remark,
        eMandateProofVerifiedAt: undefined,
      },
      timeline: [
        {
          id: `tl-mpr-${Date.now()}`,
          timestamp: nowIso,
          title: 'e-Mandate Proof Re-upload Requested',
          description: remark,
          actor: 'Udaan Finance Accounts Desk',
          stage: currentApp.status,
          isClientVisible: true,
        },
        ...currentApp.timeline,
      ],
    });
    if (updated) {
      setCurrentApp(updated);
      const notif = buildNotificationForApplication(
        updated,
        `Action Needed: Re-upload e-Mandate Proofs (${updated.id})`,
        remark,
        'Udaan Finance Accounts Desk'
      );
      addClientNotification(notif);
      setDispatchedList(getClientNotifications(updated.id));
      setDecisionSavedMsg('Re-upload unlocked & client notified with your remark!');
      setTimeout(() => setDecisionSavedMsg(null), 4000);
    }
  };

  const handleToggleDocFeeOption = (enable: boolean) => {
    const existingChecklist = currentApp.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const nowIso = new Date().toISOString();
    const feeAmt = existingChecklist.docFeeAmount || getAppConfig().documentationFeeAmount || 999;
    const tlEvent = {
      id: `tl-${Date.now()}`,
      timestamp: nowIso,
      title: enable
        ? `₹${feeAmt} Documentation Fee Payment Option Enabled for Client ✓`
        : `₹${feeAmt} Documentation Fee Payment Option Hidden by Admin`,
      description: enable
        ? `Admin enabled the ₹${feeAmt} Company QR payment option inside the customer's My Profile & Status tracker.`
        : `Admin paused/hidden the ₹${feeAmt} payment option for this approved file.`,
      actor: 'Udaan Finance Credit & Accounts Desk',
      stage: currentApp.status,
      isClientVisible: enable,
    };

    const updated = updateApplication(currentApp.id, {
      disbursalChecklist: {
        ...existingChecklist,
        docFeeEnabledByAdmin: enable,
        docFeeEnabledAt: enable ? nowIso : undefined,
        docFeeAmount: feeAmt,
        docFeeStatus: existingChecklist.docFeeStatus || 'Pending Payment',
      },
      timeline: [tlEvent, ...currentApp.timeline],
    });
    if (updated) {
      setCurrentApp(updated);
      setEnableDocFeeOnApprove(enable);
      if (enable) {
        const notif = buildNotificationForApplication(
          updated,
          `Action Ready: Complete ₹${feeAmt} Documentation Fee (${updated.id})`,
          `Your loan of ${formatINR(updated.sanctionDetails?.sanctionedAmount || updated.loanRequest.requestedAmount)} is approved and Admin has enabled the ₹${feeAmt} Company QR Documentation Fee step inside your My Profile & Loan Status portal.`,
          'Udaan Finance Accounts Desk'
        );
        addClientNotification(notif);
        setDispatchedList(getClientNotifications(updated.id));
        void sendTransactionalEmailApi({
          toEmail: notif.clientEmail,
          toName: notif.clientName,
          subject: notif.emailSubject,
          textBody: formatFormalEmailText(notif, updated),
          htmlBody: buildPremiumBankingEmailHtml(notif, updated),
          applicationId: updated.id,
        });
      }
      setDecisionSavedMsg(
        enable
          ? `₹${feeAmt} Payment Option ENABLED for client! Client can now see and pay ₹${feeAmt} in their portal.`
          : `₹${feeAmt} Payment Option hidden for this client.`
      );
      setTimeout(() => setDecisionSavedMsg(null), 4000);
    }
  };

  const handleToggleProcessingFeeOption = (enable: boolean) => {
    const existingChecklist = currentApp.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const nowIso = new Date().toISOString();
    const tlEvent = {
      id: `tl-${Date.now()}`,
      timestamp: nowIso,
      title: enable
        ? 'Processing Fee Payment Option Enabled for Client ✓'
        : 'Processing Fee Payment Option Hidden by Admin',
      description: enable
        ? 'Admin enabled the 3% + 18% GST Processing Fee Company QR payment step inside the customer My Loan Balance portal.'
        : 'Admin paused/hidden the processing fee payment option for this file.',
      actor: 'Udaan Finance Credit & Accounts Desk',
      stage: currentApp.status,
      isClientVisible: enable,
    };

    const updated = updateApplication(currentApp.id, {
      disbursalChecklist: {
        ...existingChecklist,
        processingFeeEnabledByAdmin: enable,
        processingFeeStatus: existingChecklist.processingFeeStatus || 'Pending Payment',
      },
      timeline: [tlEvent, ...currentApp.timeline],
    });
    if (updated) {
      setCurrentApp(updated);
      setDecisionSavedMsg(enable ? `Processing fee payment option enabled for client!` : `Processing fee payment option hidden.`);
      setTimeout(() => setDecisionSavedMsg(null), 4000);
    }
  };

  const handleToggleRepaymentOption = (enable: boolean) => {
    const existingChecklist = currentApp.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const nowIso = new Date().toISOString();
    const tlEvent = {
      id: `tl-${Date.now()}`,
      timestamp: nowIso,
      title: enable
        ? 'Client EMI Repayment Option Enabled by Admin ✓'
        : 'Client EMI Repayment Option Hidden by Admin',
      description: enable
        ? 'Admin enabled Repay Now & Monthly EMI Repayment Schedule access in Client My Loan portal.'
        : 'Admin disabled Repay Now & Monthly EMI Repayment Schedule access for this client.',
      actor: 'Udaan Finance Credit & Collections Desk',
      stage: currentApp.status,
      isClientVisible: false,
    };
    const updated = updateApplication(currentApp.id, {
      disbursalChecklist: {
        ...existingChecklist,
        repaymentEnabledByAdmin: enable,
        repaymentEnabledAt: enable ? nowIso : undefined,
      },
      timeline: [tlEvent, ...currentApp.timeline],
    });
    const linkedClient = findLinkedRegisteredClient();
    if (linkedClient) {
      updateRegisteredClient(linkedClient.id, {
        repaymentEnabledByAdmin: enable,
      });
    }
    if (updated) {
      setCurrentApp(updated);
      setDecisionSavedMsg(
        enable
          ? `Repay Now & EMI Repayment Schedule ENABLED for ${currentApp.customer.fullName}!`
          : `Repay Now & EMI Repayment Schedule HIDDEN for ${currentApp.customer.fullName}.`
      );
      setTimeout(() => setDecisionSavedMsg(null), 4000);
    }
  };

  const handleToggleCibilOption = (enable: boolean) => {
    const linkedClient = findLinkedRegisteredClient();
    if (!linkedClient) {
      setDecisionSavedMsg(
        `No registered client portal account found for +91 ${currentApp.customer.mobile} yet. Open Clients CRM once client registers to toggle CIBIL.`
      );
      setTimeout(() => setDecisionSavedMsg(null), 4500);
      return;
    }
    updateRegisteredClient(linkedClient.id, {
      cibilEnabledByAdmin: enable,
    });
    const nowIso = new Date().toISOString();
    const tlEvent = {
      id: `tl-${Date.now()}`,
      timestamp: nowIso,
      title: enable
        ? 'Client CIBIL Score & Report Option Enabled by Admin ✓'
        : 'Client CIBIL Option Hidden by Admin',
      description: enable
        ? 'Admin enabled CIBIL Score, Bureau Report & Calculator access in Client App portal.'
        : 'Admin disabled CIBIL Score & Bureau Report visibility for this client.',
      actor: 'Udaan Finance Credit & Risk Desk',
      stage: currentApp.status,
      isClientVisible: false,
    };
    const updated = updateApplication(currentApp.id, {
      timeline: [tlEvent, ...currentApp.timeline],
    });
    if (updated) {
      setCurrentApp(updated);
    }
    setDecisionSavedMsg(
      enable
        ? `CIBIL Option ENABLED for ${currentApp.customer.fullName}! They can now view CIBIL in the app.`
        : `CIBIL Option HIDDEN for ${currentApp.customer.fullName}.`
    );
    setTimeout(() => setDecisionSavedMsg(null), 4000);
  };

  const handleSaveEMandateStatus = () => {
    const existingChecklist = currentApp.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const nowIso = new Date().toISOString();
    const umnVal =
      eMandateUmn.trim() ||
      (eMandateStatus === 'Verified Active' ? `UMN${Date.now().toString().slice(-10)}@okaxis` : '');

    const tlEvent = {
      id: `tl-${Date.now()}`,
      timestamp: nowIso,
      title: `NPCI e-Mandate Updated: ${eMandateStatus}`,
      description:
        eMandateStatus === 'Bounced'
          ? `e-Mandate Bounced (${eMandateMethod}). Reason: ${eMandateBounceReason || 'Bank mandate auth failed'}`
          : `e-Mandate (${eMandateMethod}) marked ${eMandateStatus}${umnVal ? ` · UMN/Ref: ${umnVal}` : ''}.`,
      actor: 'Udaan Finance NACH Desk',
      stage: currentApp.status,
      isClientVisible: true,
    };

    const updated = updateApplication(currentApp.id, {
      disbursalChecklist: {
        ...existingChecklist,
        eMandateStatus,
        eMandateMethod,
        ...(umnVal ? { eMandateRef: umnVal, eMandateUmn: umnVal } : {}),
        ...(eMandateStatus === 'Verified Active' ? { eMandateVerifiedAt: nowIso } : {}),
        ...(eMandateStatus === 'Bounced' && eMandateBounceReason.trim()
          ? { eMandateBounceReason: eMandateBounceReason.trim() }
          : { eMandateBounceReason: undefined }),
      },
      timeline: [tlEvent, ...currentApp.timeline],
    });
    if (updated) {
      setCurrentApp(updated);
      if (eMandateStatus === 'Bounced' || eMandateStatus === 'Verified Active') {
        const notif = buildNotificationForApplication(
          updated,
          eMandateStatus === 'Bounced'
            ? `Action Required: Auto-Debit e-Mandate Bounced (${updated.id})`
            : `Auto-Debit e-Mandate Active ✓ (${updated.id})`,
          eMandateStatus === 'Bounced'
            ? `Your ${eMandateMethod} auto-debit mandate bounced (${eMandateBounceReason || 'Bank authorization failed'}). Open My Loan Vault to re-authorize UPI AutoPay / e-NACH.`
            : `Your NPCI ${eMandateMethod} mandate (${umnVal}) is Verified Active.`,
          'Udaan Finance NACH Operations'
        );
        addClientNotification(notif);
        setDispatchedList(getClientNotifications(updated.id));
      }
      setDecisionSavedMsg(`e-Mandate status updated to "${eMandateStatus}" live!`);
      setTimeout(() => setDecisionSavedMsg(null), 3500);
    }
  };

  const handleManageProcessingFeeAndTransfer = (
    action: 'verify_fee' | 'enable_transfer' | 'lock_transfer' | 'verify_and_enable'
  ) => {
    if (!currentApp.sanctionDetails) return;
    const existingChecklist = currentApp.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const nowIso = new Date().toISOString();
    const sanctionedAmt = currentApp.sanctionDetails.sanctionedAmount;
    const procFeeBase = Math.round(sanctionedAmt * 0.03);
    const procFeeGst = Math.round(procFeeBase * 0.18);
    const procFeeTotal = procFeeBase + procFeeGst;

    const verifyFee =
      action === 'verify_fee' || action === 'verify_and_enable';
    const nextTransferEnabled =
      action === 'enable_transfer' || action === 'verify_and_enable'
        ? true
        : action === 'lock_transfer'
        ? false
        : Boolean(existingChecklist.transferEnabledByAdmin);

    const tlTitle =
      action === 'verify_and_enable'
        ? `3% (+ 18% GST) Fee Verified & "Transfer to Bank Account" Unlocked ✓`
        : action === 'verify_fee'
        ? `3% (+ 18% GST) Processing Fee (${formatINR(procFeeTotal)}) Verified Paid`
        : action === 'enable_transfer'
        ? `"Transfer to Bank Account" Enabled in Customer Profile ✓`
        : `"Transfer to Bank Account" Locked by Admin`;

    const tlDesc =
      action === 'lock_transfer'
        ? `Admin locked the "Transfer to Bank Account" button for My Loan Balance ${formatINR(sanctionedAmt)}.`
        : `Admin verified 3% (+ 18% GST) processing fee (${formatINR(procFeeTotal)}) and updated customer My Loan Balance transfer permission.`;

    const tlEvent = {
      id: `tl-${Date.now()}`,
      timestamp: nowIso,
      title: tlTitle,
      description: tlDesc,
      actor: 'Udaan Finance Accounts & Treasury Desk',
      stage: currentApp.status,
      isClientVisible: true,
    };

    const updated = updateApplication(currentApp.id, {
      disbursalChecklist: {
        ...existingChecklist,
        processingFeePct: 3,
        processingFeeGstPct: 18,
        processingFeeBaseAmount: procFeeBase,
        processingFeeGstAmount: procFeeGst,
        processingFeeTotalAmount: procFeeTotal,
        processingFeeStatus: verifyFee
          ? 'Verified Paid'
          : existingChecklist.processingFeeStatus || 'Pending Payment',
        processingFeeVerifiedAt: verifyFee
          ? nowIso
          : existingChecklist.processingFeeVerifiedAt,
        transferEnabledByAdmin: nextTransferEnabled,
        transferEnabledAt: nextTransferEnabled ? nowIso : undefined,
      },
      timeline: [tlEvent, ...currentApp.timeline],
    });

    if (updated) {
      setCurrentApp(updated);
      if (nextTransferEnabled) {
        const transferNotif = buildNotificationForApplication(
          updated,
          `My Loan Balance Transfer Unlocked ✓ (${formatINR(sanctionedAmt)})`,
          `Your 3% (+ 18% GST) processing fee (${formatINR(procFeeTotal)}) is confirmed and "Transfer to Bank Account" is now ENABLED inside your My Profile -> My Loan Balance screen!`,
          'Udaan Finance Treasury Desk'
        );
        addClientNotification(transferNotif);
        setDispatchedList(getClientNotifications(updated.id));
        void sendTransactionalEmailApi({
          toEmail: transferNotif.clientEmail,
          toName: transferNotif.clientName,
          subject: transferNotif.emailSubject,
          textBody: formatFormalEmailText(transferNotif, updated),
          htmlBody: buildPremiumBankingEmailHtml(transferNotif, updated),
          applicationId: updated.id,
        });
      }
      void emitFinTechWebhookEvent({
        eventType: nextTransferEnabled
          ? 'loan_balance.transfer_enabled'
          : 'loan_balance.transfer_locked',
        applicationId: updated.id,
        partnerName: updated.assignedPartner,
        status: updated.status,
        summary: tlTitle,
        payload: { procFeeTotal, transferEnabled: nextTransferEnabled },
      });
      setDecisionSavedMsg(
        nextTransferEnabled
          ? `"Transfer to Bank Account" is now ENABLED in the customer's My Profile -> My Balance screen!`
          : 'Customer "Transfer to Bank Account" button has been locked.'
      );
      setTimeout(() => setDecisionSavedMsg(null), 4000);
    }
  };

  const handleReleaseLoanToBank = () => {
    if (!currentApp.sanctionDetails) return;
    const nowIso = new Date().toISOString();
    const generatedUtr = disbursedUtr.trim() || `UDNNEFT${Date.now().toString().slice(-10)}`;
    const feeGst = Math.round((currentApp.sanctionDetails.processingFeeAmount * 18) / 100);
    const netAmount = Math.max(
      0,
      currentApp.sanctionDetails.sanctionedAmount - (currentApp.sanctionDetails.processingFeeAmount + feeGst)
    );
    const targetBank =
      currentApp.disbursalChecklist?.disbursalBankName || currentApp.financials.salaryCreditBank;
    const targetAcct =
      currentApp.disbursalChecklist?.bankAccountNumberMasked ||
      (currentApp.disbursalChecklist?.bankAccountLast4
        ? `**${currentApp.disbursalChecklist.bankAccountLast4}`
        : 'Verified Bank A/C');
    const targetIfsc = currentApp.disbursalChecklist?.ifscCode || 'Verified IFSC';

    const nextSanction: SanctionDetails = {
      ...currentApp.sanctionDetails,
      disbursementDate: nowIso,
      disbursementUtr: generatedUtr,
      disbursedAmount: netAmount,
    };

    const tlEvent = {
      id: `tl-${Date.now()}`,
      timestamp: nowIso,
      title: `Loan Disbursed! ${formatINR(netAmount)} Credited to Customer Bank Account`,
      description: `Treasury released ${formatINR(netAmount)} via NEFT/RTGS to ${targetBank} (${targetAcct} · ${targetIfsc}). Bank UTR: ${generatedUtr}.`,
      actor: 'Partner Bank Treasury & Udaan Desk',
      stage: 'disbursed' as ApplicationStatus,
      isClientVisible: true,
    };

    const updated = updateApplication(currentApp.id, {
      status: 'disbursed',
      sanctionDetails: nextSanction,
      timeline: [tlEvent, ...currentApp.timeline],
    });
    if (updated) {
      setCurrentApp(updated);
      setDisbursedUtr(generatedUtr);
      const notif = buildNotificationForApplication(
        updated,
        `बधाई हो! ${formatINR(netAmount)} आपके बैंक खाते (${targetBank} ${targetAcct}) में ट्रांसफर हो गए हैं`,
        `Your loan amount ${formatINR(netAmount)} has been released by Treasury to ${targetBank} (${targetAcct} · ${targetIfsc}). NEFT/RTGS UTR: ${generatedUtr}. Open "My Loan" tab anytime to view your receipt & EMI schedule.`,
        'Udaan Finance Treasury Desk'
      );
      addClientNotification(notif);
      setDispatchedList(getClientNotifications(updated.id));
      void sendTransactionalEmailApi({
        toEmail: notif.clientEmail,
        toName: notif.clientName,
        subject: notif.emailSubject,
        textBody: formatFormalEmailText(notif, updated),
        htmlBody: buildPremiumBankingEmailHtml(notif, updated),
        applicationId: updated.id,
      });
      void emitFinTechWebhookEvent({
        eventType: 'loan.disbursed',
        applicationId: updated.id,
        partnerName: updated.assignedPartner,
        status: 'disbursed',
        summary: `Treasury released ${formatINR(netAmount)} to ${targetBank} (${targetAcct}) · UTR ${generatedUtr}`,
        payload: { utr: generatedUtr, netAmount, targetBank, targetAcct },
      });
      setDecisionSavedMsg(
        `Loan amount ${formatINR(netAmount)} released to customer's ${targetBank} (${targetAcct})! Customer "My Loan" tab is updated live.`
      );
      setTimeout(() => setDecisionSavedMsg(null), 5000);
    }
  };

  // Calculated EMI for preview
  const previewEmi = calculateEMI(sanctionAmount, approvedRoi, approvedTenure);
  const previewProcessingFeeAmount = Math.round((sanctionAmount * processingFeePercent) / 100);
  const previewProcessingGstAmount = Math.round((previewProcessingFeeAmount * 18) / 100);
  const previewTotalFeeWithGst = previewProcessingFeeAmount + previewProcessingGstAmount;

  const handleSaveEditedProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const tlEvent = {
      id: `tl-${Date.now()}`,
      timestamp: new Date().toISOString(),
      title: 'Application Profile Updated by Admin Desk',
      description: `Admin updated applicant details (${editFullName}, Income ₹${editIncome.toLocaleString('en-IN')}, Requested ₹${editRequestedAmount.toLocaleString('en-IN')}).`,
      actor: 'Udaan Finance Admin',
      stage: currentApp.status,
      isClientVisible: true,
    };
    const updated = updateApplication(currentApp.id, {
      customer: {
        ...currentApp.customer,
        fullName: editFullName,
        mobile: editMobile,
        email: editEmail,
        panNumber: editPan.toUpperCase(),
        city: editCity,
      },
      financials: {
        ...currentApp.financials,
        employmentType: editEmpType,
        employerOrBusinessName: editEmployer,
        monthlyInHandIncome: Number(editIncome) || currentApp.financials.monthlyInHandIncome,
        estimatedCibilScore: Number(editCibil) || currentApp.financials.estimatedCibilScore,
      },
      loanRequest: {
        ...currentApp.loanRequest,
        requestedAmount: Number(editRequestedAmount) || currentApp.loanRequest.requestedAmount,
        requestedTenureMonths: Number(editRequestedTenure) || currentApp.loanRequest.requestedTenureMonths,
      },
      timeline: [tlEvent, ...currentApp.timeline],
    });
    if (updated) {
      setCurrentApp(updated);
      setProfileSavedMsg('Saved! Updated details are now live on the Client Account portal.');
      setTimeout(() => setProfileSavedMsg(null), 3000);
    }
  };

  // Handler for updating status / decision
  const handleSaveDecision = (e: React.FormEvent) => {
    e.preventDefault();

    let newStatus: ApplicationStatus = targetStatus;
    let newSanctionDetails: SanctionDetails | undefined = currentApp.sanctionDetails;
    let newRejectionDetails: RejectionDetails | undefined = currentApp.rejectionDetails;

    const timelineUpdates = [...currentApp.timeline];

    if (decisionType === 'approve') {
      newStatus = 'approved';
      const letterCode =
        assignedPartner === 'Aditya Birla Capital'
          ? 'ABFL'
          : assignedPartner === 'Axis Bank'
          ? 'AXIS'
          : assignedPartner === 'Muthoot Finance'
          ? 'MUTHOOT'
          : assignedPartner === 'Piramal Finance'
          ? 'PIRAMAL'
          : assignedPartner === 'Bajaj Finserv'
          ? 'BAJAJ'
          : assignedPartner === 'Home Credit'
          ? 'HOMECRED'
          : assignedPartner === 'TVS Credit'
          ? 'TVSCR'
          : 'SICREVA';
      
      newSanctionDetails = {
        sanctionedAmount: Number(sanctionAmount),
        approvedRoi: Number(approvedRoi),
        approvedTenureMonths: Number(approvedTenure),
        monthlyEmi: previewEmi,
        processingFeePercent: Number(processingFeePercent),
        processingFeeAmount: previewProcessingFeeAmount,
        sanctionLetterNo: `${letterCode}/SAN/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`,
        sanctionDate: new Date().toISOString(),
        validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        conditions: [
          'Submission of signed loan agreement & NACH e-mandate registration',
          'KYC verification and penny drop test on salary bank account',
          'Subject to satisfactory final bureau re-check before disbursal'
        ],
        disbursementUtr: disbursedUtr || undefined,
      };

      timelineUpdates.unshift({
        id: `tl-${Date.now()}`,
        timestamp: new Date().toISOString(),
        title: `Loan Sanctioned by ${assignedPartner}`,
        description: `Credit committee issued sanction of ${formatINR(sanctionAmount)} @ ${approvedRoi}% p.a. for ${approvedTenure} months. Sanction letter generated.`,
        actor: `${assignedPartner} Credit Desk`,
        stage: 'approved',
        isClientVisible: true,
      });
    } else if (decisionType === 'reject') {
      newStatus = 'rejected';
      newRejectionDetails = {
        rejectedBy: (assignedPartner === 'Unassigned' ? 'Aditya Birla Capital' : assignedPartner) as LendingPartnerName,
        rejectionDate: new Date().toISOString(),
        primaryReason: rejectionReason,
        detailedRemarks: rejectionRemarks,
        coolingPeriodDays: 90,
        agencyRecommendation: agencyRecommendation,
        canReapplyWithAnotherPartner: true,
        suggestedPartner: suggestedAlternativePartner,
      };

      timelineUpdates.unshift({
        id: `tl-${Date.now()}`,
        timestamp: new Date().toISOString(),
        title: `Application Declined by ${newRejectionDetails.rejectedBy}`,
        description: `Reason: ${rejectionReason}. Agency recommendation logged for alternative re-routing.`,
        actor: `${newRejectionDetails.rejectedBy} Underwriting`,
        stage: 'rejected',
        isClientVisible: true,
      });
    } else if (targetStatus === 'disbursed') {
      newStatus = 'disbursed';
      if (newSanctionDetails) {
        newSanctionDetails.disbursementDate = new Date().toISOString();
        newSanctionDetails.disbursementUtr = disbursedUtr || `AXISUTR${Date.now()}`;
        const gstDed = Math.round((newSanctionDetails.processingFeeAmount * 18) / 100);
        newSanctionDetails.disbursedAmount = Math.max(
          0,
          newSanctionDetails.sanctionedAmount - (newSanctionDetails.processingFeeAmount + gstDed)
        );
      }
      timelineUpdates.unshift({
        id: `tl-${Date.now()}`,
        timestamp: new Date().toISOString(),
        title: `Loan Disbursed to Borrower Account`,
        description: `Funds released. UTR: ${newSanctionDetails?.disbursementUtr}. File marked complete.`,
        actor: 'Partner Bank Treasury',
        stage: 'disbursed',
        isClientVisible: true,
      });
    } else {
      // General stage move
      const meta = getStatusMeta(targetStatus);
      timelineUpdates.unshift({
        id: `tl-${Date.now()}`,
        timestamp: new Date().toISOString(),
        title: `Status Updated to: ${meta.label}`,
        description: `Agency loan officer updated application workflow stage. Forwarded to ${assignedPartner}.`,
        actor: 'Agency Loan Officer',
        stage: targetStatus,
        isClientVisible: true,
      });
    }

    const existingChecklist = currentApp.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const configuredFeeAmt = getAppConfig().documentationFeeAmount ?? 999;

    const updated = updateApplication(currentApp.id, {
      status: newStatus,
      assignedPartner,
      partnerRefNumber: partnerRefNumber || currentApp.partnerRefNumber,
      sanctionDetails: newSanctionDetails,
      rejectionDetails: newRejectionDetails,
      ...(decisionType === 'approve'
        ? {
            disbursalChecklist: {
              ...existingChecklist,
              docFeeEnabledByAdmin: enableDocFeeOnApprove,
              docFeeEnabledAt: enableDocFeeOnApprove
                ? existingChecklist.docFeeEnabledAt || new Date().toISOString()
                : undefined,
              docFeeAmount: existingChecklist.docFeeAmount || configuredFeeAmt,
              docFeeStatus: existingChecklist.docFeeStatus || 'Pending Payment',
            },
          }
        : {}),
      timeline: timelineUpdates,
    });

    if (updated) {
      setCurrentApp(updated);
      if (autoSendNotification) {
        const notif = buildNotificationForApplication(updated);
        addClientNotification(notif);
        setDispatchedList(getClientNotifications(updated.id));
        void sendTransactionalEmailApi({
          toEmail: notif.clientEmail,
          toName: notif.clientName,
          subject: notif.emailSubject,
          textBody: formatFormalEmailText(notif, updated),
          htmlBody: buildPremiumBankingEmailHtml(notif, updated),
          applicationId: updated.id,
        });
      }
      void emitFinTechWebhookEvent({
        eventType:
          newStatus === 'approved'
            ? 'application.approved'
            : newStatus === 'rejected'
            ? 'application.rejected'
            : newStatus === 'disbursed'
            ? 'loan.disbursed'
            : 'application.stage_updated',
        applicationId: updated.id,
        partnerName: updated.assignedPartner,
        status: updated.status,
        summary: `Admin updated ${updated.id} to ${updated.status.toUpperCase()} (${updated.assignedPartner})`,
      });
      setDecisionSavedMsg(
        newStatus === 'approved'
          ? autoSendNotification
            ? 'Loan Approved & Synced Live! Congratulations popup + Official Email armed for client.'
            : 'Loan Approved & Synced Live! Congratulations popup armed for client app.'
          : autoSendNotification
          ? 'Decision saved & Official Notification + Email dispatched to Client Portal!'
          : 'Decision saved! Customer "My Account" & Mobile App have been synchronized live.'
      );
      setTimeout(() => setDecisionSavedMsg(null), 4500);
    }
  };

  const handleSendCustomNotification = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customAlertTitle.trim() || !customAlertBody.trim()) return;
    const notif = buildNotificationForApplication(
      currentApp,
      customAlertTitle.trim(),
      customAlertBody.trim(),
      'Shivam Singh Rajput · Relationship Manager (UF-RM101)'
    );
    addClientNotification(notif);
    setDispatchedList(getClientNotifications(currentApp.id));
    void sendTransactionalEmailApi({
      toEmail: notif.clientEmail,
      toName: notif.clientName,
      subject: notif.emailSubject,
      textBody: formatFormalEmailText(notif, currentApp),
      htmlBody: buildPremiumBankingEmailHtml(notif, currentApp),
      applicationId: currentApp.id,
    });
    setCustomAlertTitle('');
    setCustomAlertBody('');
    setAlertSentToast('Official Notification & Email dispatched to client.');
    setTimeout(() => setAlertSentToast(null), 3500);
  };

  // Add loan officer note
  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteText.trim()) return;

    const newNote = {
      id: `note-${Date.now()}`,
      timestamp: new Date().toISOString(),
      author: 'Shivam Singh Rajput (Relationship Manager)',
      text: newNoteText.trim(),
    };

    const newTimeline = isClientVisibleNote ? {
      id: `tl-${Date.now()}`,
      timestamp: new Date().toISOString(),
      title: 'Update from Loan Officer',
      description: newNoteText.trim(),
      actor: 'Agency Credit Desk',
      stage: currentApp.status,
      isClientVisible: true,
    } : null;

    const updated = updateApplication(currentApp.id, {
      internalNotes: [newNote, ...currentApp.internalNotes],
      timeline: newTimeline ? [newTimeline, ...currentApp.timeline] : currentApp.timeline,
    });

    if (updated) {
      setCurrentApp(updated);
      setNewNoteText('');
    }
  };

  // Toggle document verification (Locks client re-upload when Verified; unlocks when Re-upload Requested)
  const findLinkedRegisteredClient = () => {
    const mobile10 = currentApp.customer.mobile.replace(/\D/g, '').slice(-10);
    const emailLow = currentApp.customer.email.trim().toLowerCase();
    return getRegisteredClients().find(
      (c) =>
        (currentApp.ownerUid && c.ownerUid === currentApp.ownerUid) ||
        (mobile10.length === 10 && c.phone.replace(/\D/g, '').slice(-10) === mobile10) ||
        (emailLow && c.email.trim().toLowerCase() === emailLow)
    );
  };

  const handleVerifyDocument = (
    docId: string,
    status: 'Verified' | 'Re-upload Requested',
    customNote?: string
  ) => {
    const targetDoc = currentApp.documents.find((d) => d.id === docId);
    const updatedDocs = currentApp.documents.map((d) => {
      if (d.id === docId) {
        return {
          ...d,
          status,
          reviewNote:
            customNote?.trim() ||
            (status === 'Verified'
              ? 'Verified & Locked by Admin (client re-upload disabled)'
              : 'Re-upload enabled by Admin (client can upload updated file)'),
        };
      }
      return d;
    });

    const updated = updateApplication(currentApp.id, { documents: updatedDocs });
    if (updated) {
      setCurrentApp(updated);
    }

    // Keep linked RegisteredClient RBI gate lock status synchronized for Selfie & Bank Statement
    if (targetDoc) {
      const linked = findLinkedRegisteredClient();
      if (linked) {
        const hay = `${targetDoc.name} ${targetDoc.fileName}`.toLowerCase();
        if (hay.includes('selfie') || hay.includes('liveness')) {
          updateRegisteredClient(linked.id, { selfieStatus: status });
        } else if (targetDoc.category === 'Banking') {
          updateRegisteredClient(linked.id, { bankStatementStatus: status });
        }
      }
    }
  };

  const handleAdminUploadDoc = async (params: {
    file: File;
    slotKey: string;
    docName: string;
    category: DocumentItem['category'];
    existingDocId?: string;
    markVerified?: boolean;
    reviewNote?: string;
  }) => {
    setAdminUploadingDocKey(params.slotKey);
    try {
      const linked = findLinkedRegisteredClient();
      const result = await adminUploadClientDocument({
        file: params.file,
        docName: params.docName,
        category: params.category,
        markVerified: params.markVerified ?? adminDocVerifyOnUpload,
        reviewNote: params.reviewNote,
        existingDocId: params.existingDocId,
        client: linked,
        targetApp: currentApp,
      });
      if (result.updatedApp) {
        setCurrentApp(result.updatedApp);
      }
      setAdminDocToast(
        result.skippedReason
          ? `✓ ${result.savedDoc.name} recorded (${result.skippedReason})`
          : `✓ ${result.savedDoc.name} uploaded & synced live to Client App (${result.savedDoc.status})!`
      );
      window.setTimeout(() => setAdminDocToast(null), 4500);
    } finally {
      setAdminUploadingDocKey(null);
    }
  };

  const statusMeta = getStatusMeta(currentApp.status);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 dark:bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 w-full max-w-4xl rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-4 max-h-[92vh] flex flex-col">
        {/* Modal Header */}
        <div className="bg-slate-900 dark:bg-slate-950 text-white px-6 py-4 flex items-center justify-between shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded bg-amber-500 text-slate-950 flex items-center justify-center font-mono font-bold text-xs">
              UF
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-sm text-amber-400">{currentApp.id}</span>
                <span className="text-slate-400">·</span>
                <span className="text-xs text-slate-200 font-semibold">{currentApp.customer.fullName}</span>
                <span className="text-slate-400">·</span>
                <span className={`text-[11px] px-2 py-0.5 rounded font-bold ${
                  currentApp.status === 'approved' 
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : currentApp.status === 'rejected'
                    ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                    : 'bg-amber-400/20 text-amber-300 border border-amber-400/30'
                }`}>
                  {statusMeta.label}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                <span>{currentApp.loanRequest.loanType}</span>
                <span>·</span>
                <span>Requested: <strong className="font-mono text-white">{formatINR(currentApp.loanRequest.requestedAmount)}</strong></span>
                <span>·</span>
                <span>Assigned Partner: <strong className="text-amber-400">{currentApp.assignedPartner}</strong></span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={buildClientWhatsAppHref(currentApp)}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">WhatsApp Client</span>
            </a>
            <button
              onClick={() => onOpenCam(currentApp)}
              className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Generate Bank CAM</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Navigation (Clean wrap — zero horizontal scrollbar or clipped tabs) */}
        <div className="bg-slate-100 dark:bg-slate-800/80 px-4 sm:px-6 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-1.5 text-xs shrink-0">
          <button
            onClick={() => setActiveTab('decision')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-colors whitespace-nowrap ${
              activeTab === 'decision'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs ring-1 ring-slate-200 dark:ring-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Decision &amp; Controls
          </button>
          <button
            onClick={() => setActiveTab('documents')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-colors whitespace-nowrap ${
              activeTab === 'documents'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs ring-1 ring-slate-200 dark:ring-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Docs ({currentApp.documents.length})
          </button>
          <button
            onClick={() => setActiveTab('profile')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-colors whitespace-nowrap ${
              activeTab === 'profile'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs ring-1 ring-slate-200 dark:ring-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Profile &amp; CIBIL
          </button>
          <button
            onClick={() => setActiveTab('notes')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-colors whitespace-nowrap ${
              activeTab === 'notes'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs ring-1 ring-slate-200 dark:ring-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Notes &amp; Log
          </button>
          <button
            onClick={() => {
              setDispatchedList(getClientNotifications(currentApp.id));
              setActiveTab('notifications');
            }}
            className={`px-3 py-1.5 rounded-lg font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'notifications'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Mail &amp; Alerts ({dispatchedList.length})</span>
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          {/* TAB 1: DECISION & PARTNER FORWARDING */}
          {activeTab === 'decision' && (
            <div className="space-y-6">
              {/* Real-Time Credit Trust Meter Banner */}
              {(() => {
                const clients = getRegisteredClients();
                const allLogs = getLoginSecurityLogs();
                const allApps = getApplications();
                const mob10 = currentApp.customer.mobile.replace(/\D/g, '').slice(-10);
                const emLow = currentApp.customer.email.trim().toLowerCase();
                const linkedClient = clients.find(
                  (c) =>
                    (currentApp.ownerUid && c.ownerUid === currentApp.ownerUid) ||
                    (mob10.length === 10 && c.phone.replace(/\D/g, '').slice(-10) === mob10) ||
                    (emLow && c.email.trim().toLowerCase() === emLow)
                );
                const clientLogs = allLogs.filter(
                  (l) =>
                    (linkedClient && l.clientId === linkedClient.id) ||
                    l.phone.replace(/\D/g, '').slice(-10) === mob10
                );
                const anomalies = scanCrossAccountAnomalies(clients, allApps, allLogs);
                const trust = computeCreditTrustScore({
                  client: linkedClient,
                  app: currentApp,
                  logs: clientLogs,
                  anomalies,
                });
                const dupMeta = getDuplicateColumnMeta(
                  currentApp,
                  allApps,
                  getDuplicateLoanAttempts()
                );

                const uw = computeSmartUnderwriting(
                  currentApp,
                  approvedRoi,
                  sanctionAmount,
                  approvedTenure
                );
                const latestClientLog = [...clientLogs].sort(
                  (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
                )[0];

                return (
                  <div className="space-y-3">
                    {/* 1-Screen Disbursal Readiness Summary inside Modal */}
                    <DisbursalReadinessBar app={currentApp} appConfig={getAppConfig()} />

                    {/* Single-Command Master Verify All Bar */}
                    <div className="p-2.5 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] font-black text-emerald-950 dark:text-emerald-200 flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>Single-Command Verification (KYC → e-NACH → Bank Ready)</span>
                        </span>
                        <span className="text-[10.5px] text-emerald-800/90 dark:text-emerald-300/85 block">
                          1 click me KYC, Sanction/KFS, ₹999 Deposit, Penny-Drop, e-NACH &amp; Bank Transfer sab verify karein.
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const res = verifyAllDisbursalStepsForApplication(currentApp, undefined, {
                              markDisbursed: false,
                              includeDepositPaid: true,
                              partnerOverride:
                                assignedPartner && assignedPartner !== 'Unassigned'
                                  ? assignedPartner
                                  : undefined,
                            });
                            if (res.updatedApp) {
                              setCurrentApp(res.updatedApp);
                              setTargetStatus(res.updatedApp.status);
                              setDispatchedList(getClientNotifications(res.updatedApp.id));
                            }
                            setDecisionSavedMsg(res.summary);
                            window.setTimeout(() => setDecisionSavedMsg(null), 5000);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black inline-flex items-center gap-1 shadow-xs"
                        >
                          <CheckCheck className="w-3.5 h-3.5" />
                          <span>Verify All Steps ✓</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const res = verifyAllDisbursalStepsForApplication(currentApp, undefined, {
                              markDisbursed: true,
                              includeDepositPaid: true,
                              partnerOverride:
                                assignedPartner && assignedPartner !== 'Unassigned'
                                  ? assignedPartner
                                  : undefined,
                            });
                            if (res.updatedApp) {
                              setCurrentApp(res.updatedApp);
                              setTargetStatus(res.updatedApp.status);
                              setDispatchedList(getClientNotifications(res.updatedApp.id));
                            }
                            setDecisionSavedMsg(res.summary);
                            window.setTimeout(() => setDecisionSavedMsg(null), 5000);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-amber-400 dark:hover:bg-amber-300 text-amber-300 dark:text-slate-950 text-[11px] font-black inline-flex items-center gap-1 shadow-xs"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          <span>Verify All + Mark Disbursed ✓</span>
                        </button>
                      </div>
                    </div>

                    {/* Quick Copy File / Mobile / PAN / Decision Brief Bar */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {[
                        { label: `File: ${currentApp.id}`, val: currentApp.id },
                        { label: `Mobile: ${currentApp.customer.mobile}`, val: currentApp.customer.mobile },
                        { label: `PAN: ${currentApp.customer.panNumber}`, val: currentApp.customer.panNumber },
                      ].map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(item.val);
                            setDecisionSavedMsg(`Copied ${item.val}`);
                            window.setTimeout(() => setDecisionSavedMsg(null), 2000);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-mono font-bold inline-flex items-center gap-1 border border-slate-200 dark:border-slate-700"
                        >
                          <Copy className="w-3 h-3 text-slate-500" />
                          <span>{item.label}</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          const brief = [
                            `Loan File: ${currentApp.id} (${currentApp.customer.fullName})`,
                            `Mobile: ${currentApp.customer.mobile} | PAN: ${currentApp.customer.panNumber}`,
                            `Amount: ${formatINR(uw.requestedAmount)} @ ${uw.roiPercent}% for ${uw.tenureMonths}m`,
                            `Proposed EMI: ${formatINR(uw.proposedEmi)} | Income: ${formatINR(uw.monthlyIncome)} | FOIR: ${uw.newFoirPct}% (${uw.foirTier})`,
                            `Safe Max Loan (50% FOIR): ${formatINR(uw.safeMaxLoanAmount)}`,
                            `Suggested Partner: ${uw.recommendedPartner} | Trust: ${trust.trustScore}/100`,
                          ].join('\n');
                          navigator.clipboard?.writeText(brief);
                          setDecisionSavedMsg('Copied full Underwriting Decision Summary!');
                          window.setTimeout(() => setDecisionSavedMsg(null), 2400);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 text-amber-950 dark:text-amber-200 font-bold inline-flex items-center gap-1 border border-amber-300 dark:border-amber-700"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy Decision Brief</span>
                      </button>
                    </div>

                    {dupMeta.hasDuplicateFlag && (
                      <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900 dark:text-rose-200">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                          <div>
                            <strong className="font-black block">
                              Duplicate / Repeat Loan Alert ({dupMeta.matchedReasons.join(' + ') || 'Same Borrower'})
                            </strong>
                            <span className="text-[11px]">
                              {dupMeta.blockedAttemptsCount > 0
                                ? `${dupMeta.blockedAttemptsCount} blocked re-apply attempt(s) logged while active. `
                                : ''}
                              {dupMeta.relatedAppIds.length > 0
                                ? `Other linked File IDs: ${dupMeta.relatedAppIds.join(', ')}`
                                : 'Same borrower identity matched.'}
                              {' '}— Purani file check karein taaki double sanction na ho.
                            </span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Plain-Hinglish Risk Signals if client has login security flags */}
                    {latestClientLog && latestClientLog.flags.length > 0 && (
                      <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-800/70 space-y-2">
                        <span className="text-[10.5px] font-black uppercase tracking-wider text-rose-800 dark:text-rose-300 block">
                          Security Flags Decoded ({latestClientLog.flags.length} · Risk {latestClientLog.riskScore}/100)
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {latestClientLog.flags.slice(0, 4).map((raw, i) => {
                            const dec = decodeRiskFlag(raw);
                            return (
                              <div
                                key={`${raw}-${i}`}
                                className="p-2 rounded-lg bg-white/90 dark:bg-slate-900 border border-rose-200 dark:border-rose-800/60 text-[10.5px]"
                              >
                                <strong className="text-slate-900 dark:text-white block">{dec.title}</strong>
                                <span className="text-slate-600 dark:text-slate-300 block">{dec.meaning}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                            Automated Credit Trust Score &amp; Syndicate Check
                          </span>
                          <strong className="text-sm font-black text-slate-900 dark:text-white">
                            Trust Meter: {trust.trustScore}/100 · {trust.tier}
                          </strong>
                        </div>
                        <span
                          className={`px-3 py-1 rounded-lg font-mono text-xs font-black ${
                            trust.tone === 'emerald'
                              ? 'bg-emerald-600 text-white'
                              : trust.tone === 'amber'
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-rose-600 text-white'
                          }`}
                        >
                          {trust.trustScore} / 100
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {trust.factors.map((f) => (
                          <div
                            key={f.id}
                            className={`p-2 rounded-lg border text-[10px] ${
                              f.status === 'pass'
                                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                                : f.status === 'warn'
                                ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
                                : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800'
                            }`}
                          >
                            <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                              <span className="truncate">{f.label}</span>
                              <span className="font-mono">{f.score}/{f.max}</span>
                            </div>
                            <span className="text-slate-600 dark:text-slate-300 block truncate mt-0.5" title={f.detail}>
                              {f.detail}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Advanced Smart Underwriting, FOIR & Safe Loan Calculator */}
                    <div className="p-4 rounded-xl bg-gradient-to-br from-slate-900 to-slate-800 text-white border border-slate-700 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                          <div>
                            <strong className="text-xs font-extrabold uppercase tracking-wider text-amber-300 block">
                              Smart Underwriting · EMI, FOIR &amp; Safe Limit Tool
                            </strong>
                            <span className="text-[10.5px] text-slate-300">
                              Instant affordability check linked to Sanction Amount ({formatINR(uw.requestedAmount)}), ROI ({uw.roiPercent}%) &amp; Tenure ({uw.tenureMonths}m)
                            </span>
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10.5px] font-black ${
                            uw.foirTone === 'emerald'
                              ? 'bg-emerald-500 text-white'
                              : uw.foirTone === 'amber'
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-rose-500 text-white'
                          }`}
                        >
                          FOIR {uw.newFoirPct}% · {uw.foirTier}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                        <div className="p-2.5 rounded-lg bg-white/10 border border-white/10">
                          <span className="text-[10px] text-slate-300 block">Monthly Income</span>
                          <strong className="font-mono text-sm text-white tabular-nums">
                            {formatINR(uw.monthlyIncome)}
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-lg bg-white/10 border border-white/10">
                          <span className="text-[10px] text-slate-300 block">New Proposed EMI</span>
                          <strong className="font-mono text-sm text-amber-300 tabular-nums">
                            {formatINR(uw.proposedEmi)}
                          </strong>
                          <span className="text-[9.5px] text-slate-300 block">
                            + Existing {formatINR(uw.existingEmis)}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-white/10 border border-white/10">
                          <span className="text-[10px] text-slate-300 block">Income Left After EMI</span>
                          <strong className="font-mono text-sm text-emerald-300 tabular-nums">
                            {formatINR(uw.netDisposableMonthly)}
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-lg bg-white/10 border border-white/10">
                          <span className="text-[10px] text-slate-300 block">Safe Max Loan (50% Cap)</span>
                          <strong className="font-mono text-sm text-white tabular-nums">
                            {formatINR(uw.safeMaxLoanAmount)}
                          </strong>
                          {uw.safeMaxLoanAmount > 0 && uw.safeMaxLoanAmount < uw.requestedAmount && (
                            <button
                              type="button"
                              onClick={() => {
                                setSanctionAmount(uw.safeMaxLoanAmount);
                                setDecisionSavedMsg(`Set sanction amount to safe max ${formatINR(uw.safeMaxLoanAmount)}`);
                                window.setTimeout(() => setDecisionSavedMsg(null), 2500);
                              }}
                              className="mt-1 px-2 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[9.5px]"
                            >
                              Apply Safe Max
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px]">
                        <div className="space-y-0.5 min-w-0">
                          <span className="text-slate-300 block">
                            Best Fit Partner:{' '}
                            <strong className="text-amber-300">{uw.recommendedPartner}</strong> @{' '}
                            <strong className="font-mono text-white">{uw.recommendedRoi}%</strong>
                          </span>
                          <span className="text-[10px] text-slate-400 block">
                            {uw.recommendedReason}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setAssignedPartner(uw.recommendedPartner);
                              setApprovedRoi(uw.recommendedRoi);
                              setDecisionSavedMsg(
                                `Applied ${uw.recommendedPartner} @ ${uw.recommendedRoi}% ROI`
                              );
                              window.setTimeout(() => setDecisionSavedMsg(null), 2500);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[10.5px]"
                          >
                            Apply Suggested Partner
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('documents')}
                            className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-bold text-[10.5px]"
                          >
                            Docs: {uw.docsVerifiedCount}/{uw.docsTotalCount} Verified
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Admin Loan Hold & Pending Issue Highlighter (Synced live to Client Profile + Status Tracker) */}
              {(() => {
                const clients = getRegisteredClients();
                const mob10 = currentApp.customer.mobile.replace(/\D/g, '').slice(-10);
                const emLow = currentApp.customer.email.trim().toLowerCase();
                const linkedClient = clients.find(
                  (c) =>
                    (currentApp.ownerUid && c.ownerUid === currentApp.ownerUid) ||
                    (mob10.length === 10 && c.phone.replace(/\D/g, '').slice(-10) === mob10) ||
                    (emLow && c.email.trim().toLowerCase() === emLow)
                );
                return (
                  <AdminPendingIssueTool
                    app={currentApp}
                    client={linkedClient}
                    onUpdated={(updated) => setCurrentApp(updated)}
                    onToast={(msg) => {
                      setDecisionSavedMsg(msg);
                      window.setTimeout(() => setDecisionSavedMsg(null), 3500);
                    }}
                  />
                );
              })()}

              {/* Admin-Controlled Loan Congratulations Popup & Banner Push */}
              <AdminCongratsControlTool
                app={currentApp}
                onUpdated={(updated) => setCurrentApp(updated)}
                onToast={(msg) => {
                  setDecisionSavedMsg(msg);
                  window.setTimeout(() => setDecisionSavedMsg(null), 4000);
                }}
              />

              {/* Partner Assignment Strip */}
              <div className="p-4 bg-amber-50/50 dark:bg-amber-950/25 rounded-xl border border-amber-300 dark:border-amber-800/70 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white block text-xs uppercase tracking-wider">
                    1. Lending Partner Allocation & Desk Login
                  </span>
                  <div className="inline-block dark:bg-white dark:px-2 dark:py-0.5 dark:rounded-lg">
                    <PartnerLogo partner={assignedPartner} size="sm" variant="full" />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">Target Lending Partner</label>
                    <select
                      value={assignedPartner}
                      onChange={(e) => setAssignedPartner(e.target.value as any)}
                      className="w-full p-2.5 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded font-semibold text-slate-900 dark:text-white text-xs focus:ring-1 focus:ring-amber-500"
                    >
                      <option value="Aditya Birla Capital">Aditya Birla Capital (ABFL)</option>
                      <option value="Axis Bank">Axis Bank Limited (Retail Hub)</option>
                      <option value="Bajaj Finserv">Bajaj Finserv (Bajaj Finance Ltd)</option>
                      <option value="Piramal Finance">Piramal Finance (Capital &amp; Housing)</option>
                      <option value="Muthoot Finance">Muthoot Finance (500+ CIBIL &amp; Gold/Secured)</option>
                      <option value="Si Creva Capital">Si Creva Capital Services (NBFC - 500+ CIBIL)</option>
                      <option value="Home Credit">Home Credit India (500+ CIBIL &amp; Thin-File)</option>
                      <option value="TVS Credit">TVS Credit Services (525+ CIBIL Mobility &amp; Cash)</option>
                      <option value="Tata Capital">Tata Capital</option>
                      <option value="Unassigned">Unassigned Pool</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">Partner Application Ref / LAN Number</label>
                    <input
                      type="text"
                      value={partnerRefNumber}
                      onChange={(e) => setPartnerRefNumber(e.target.value)}
                      placeholder="e.g. ABFL-PL-2026-99218 or AXIS-4410"
                      className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded font-mono text-slate-900 dark:text-white text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Borrower Post-Sanction & ₹999 QR Fee Control Card */}
              {currentApp.status !== 'rejected' && (
              <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-300 dark:border-emerald-800/70 text-xs space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="font-extrabold text-emerald-950 dark:text-emerald-200 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                    <QrCode className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    <span>
                      {currentApp.status === 'approved' || currentApp.status === 'disbursed'
                        ? 'Client Post-Approval Steps: ₹999 QR Fee, KFS, Bank A/C & e-Mandate'
                        : 'Company QR Fee Control (Pre-Approval / Active File)'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() =>
                        handleToggleDocFeeOption(!currentApp.disbursalChecklist?.docFeeEnabledByAdmin)
                      }
                      className={`px-3 py-1.5 font-black rounded-lg text-[11px] inline-flex items-center gap-1.5 transition-colors ${
                        currentApp.disbursalChecklist?.docFeeEnabledByAdmin
                          ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200 border border-emerald-400 dark:border-emerald-700 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-300'
                          : 'bg-amber-400 hover:bg-amber-300 text-slate-950 border border-amber-500 shadow-2xs'
                      }`}
                    >
                      {currentApp.disbursalChecklist?.docFeeEnabledByAdmin ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
                          <span>₹{currentApp.disbursalChecklist?.docFeeAmount || 999} Pay Option: ENABLED (Click to Hide)</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Enable ₹{currentApp.disbursalChecklist?.docFeeAmount || 999} Pay Option for Client</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleToggleProcessingFeeOption(currentApp.disbursalChecklist?.processingFeeEnabledByAdmin === false ? true : false)
                      }
                      className={`px-3 py-1.5 font-black rounded-lg text-[11px] inline-flex items-center gap-1.5 transition-colors ${
                        currentApp.disbursalChecklist?.processingFeeEnabledByAdmin !== false
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-400 dark:border-amber-700 hover:bg-rose-50 hover:text-rose-800'
                          : 'bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-700 shadow-2xs'
                      }`}
                    >
                      {currentApp.disbursalChecklist?.processingFeeEnabledByAdmin !== false ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                          <span>Processing Fee Option: ENABLED</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Enable Processing Fee Option for Client</span>
                        </>
                      )}
                    </button>

                    {(currentApp.disbursalChecklist?.docFeeEnabledByAdmin ||
                      currentApp.disbursalChecklist?.docFeeStatus === 'Under Verification') &&
                      currentApp.disbursalChecklist?.docFeeStatus !== 'Verified Paid' && (
                        <button
                          type="button"
                          onClick={handleVerifyDocFeePaid}
                          className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white font-bold rounded-lg text-[11px] inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Verify ₹{currentApp.disbursalChecklist?.docFeeAmount || 999} Fee Paid ✓</span>
                        </button>
                      )}

                    {currentApp.disbursalChecklist?.docFeeStatus === 'Under Verification' && (
                      <button
                        type="button"
                        onClick={handleResetDocFeeSubmission}
                        className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 font-bold rounded-lg text-[11px]"
                      >
                        Ask Re-submit
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px]">
                  <div className="p-2.5 bg-white dark:bg-slate-900 rounded-lg border border-emerald-200 dark:border-emerald-800/70 space-y-1">
                    <span className="text-slate-400 block">1. ₹999 Doc Fee (QR)</span>
                    <strong
                      className={
                        currentApp.disbursalChecklist?.docFeeStatus === 'Verified Paid'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : currentApp.disbursalChecklist?.docFeeStatus === 'Under Verification'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }
                    >
                      {currentApp.disbursalChecklist?.docFeeStatus || 'Pending Payment'}
                    </strong>
                    {currentApp.disbursalChecklist?.docFeePaymentApp && (
                      <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 block">
                        App: {currentApp.disbursalChecklist.docFeePaymentApp}
                      </span>
                    )}
                    {currentApp.disbursalChecklist?.docFeeUtr && (
                      <span className="font-mono text-[10px] text-slate-700 dark:text-slate-300 block truncate">
                        UTR: {currentApp.disbursalChecklist.docFeeUtr}
                      </span>
                    )}
                    {currentApp.disbursalChecklist?.docFeePayerUpi && (
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                        From: {currentApp.disbursalChecklist.docFeePayerUpi}
                      </span>
                    )}
                    {currentApp.disbursalChecklist?.docFeeReceiptDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setInspectDocState({
                            doc: {
                              id: 'doc-fee-receipt',
                              name: `₹${currentApp.disbursalChecklist?.docFeeAmount || 999} Payment Screenshot`,
                              category: 'Other',
                              fileName: `DocFee_Receipt_${currentApp.id}.jpg`,
                              uploadedAt: currentApp.disbursalChecklist?.docFeePaidAt || currentApp.updatedAt,
                              status:
                                currentApp.disbursalChecklist?.docFeeStatus === 'Verified Paid'
                                  ? 'Verified'
                                  : 'Pending Review',
                              fileDataUrl: currentApp.disbursalChecklist?.docFeeReceiptDataUrl,
                              mimeType: 'image/jpeg',
                            },
                          })
                        }
                        className="mt-1 inline-flex items-center gap-1.5 px-2 py-1 rounded bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 font-bold text-[10px]"
                      >
                        <Eye className="w-3 h-3" />
                        <span>View Payment Screenshot</span>
                      </button>
                    )}
                  </div>

                  <div className="p-2.5 bg-white dark:bg-slate-900 rounded-lg border border-emerald-200 dark:border-emerald-800/70 space-y-0.5">
                    <span className="text-slate-400 block">2. Final KFS e-Sign</span>
                    <strong className="text-emerald-700 dark:text-emerald-400 block">
                      {currentApp.disbursalChecklist?.sanctionAcceptedAt ? 'Verified e-Signed ✓' : 'Pending'}
                    </strong>
                    {currentApp.disbursalChecklist?.eSignReference && (
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                        {currentApp.disbursalChecklist.eSignReference}
                      </span>
                    )}
                  </div>

                  <div className="p-2.5 bg-white dark:bg-slate-900 rounded-lg border border-emerald-200 dark:border-emerald-800/70 space-y-0.5">
                    <span className="text-slate-400 block">3. Customer Target Bank A/C</span>
                    <strong className="text-emerald-700 dark:text-emerald-400 block truncate">
                      {currentApp.disbursalChecklist?.pennyDropVerified
                        ? `${currentApp.disbursalChecklist.disbursalBankName || currentApp.financials.salaryCreditBank} (${
                            currentApp.disbursalChecklist.bankAccountNumberMasked ||
                            `**${currentApp.disbursalChecklist.bankAccountLast4}`
                          })`
                        : 'Awaiting Bank A/C'}
                    </strong>
                    {currentApp.disbursalChecklist?.ifscCode && (
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                        {currentApp.disbursalChecklist.ifscCode} · {currentApp.disbursalChecklist.accountHolderName}
                      </span>
                    )}
                  </div>

                  <div className="p-2.5 bg-white dark:bg-slate-900 rounded-lg border border-emerald-200 dark:border-emerald-800/70 space-y-0.5">
                    <span className="text-slate-400 block">4. NPCI e-Mandate / AutoPay</span>
                    <strong
                      className={`block truncate ${
                        currentApp.disbursalChecklist?.eMandateStatus === 'Verified Active'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : currentApp.disbursalChecklist?.eMandateStatus === 'Bounced'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {currentApp.disbursalChecklist?.eMandateStatus || 'Not Started'}
                      {currentApp.disbursalChecklist?.eMandateMethod
                        ? ` (${currentApp.disbursalChecklist.eMandateMethod})`
                        : ''}
                    </strong>
                    {(currentApp.disbursalChecklist?.eMandateUmn || currentApp.disbursalChecklist?.eMandateRef) && (
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                        UMN: {currentApp.disbursalChecklist.eMandateUmn || currentApp.disbursalChecklist.eMandateRef}
                      </span>
                    )}
                  </div>
                </div>

                {/* Clean Single-Box ₹999 Refundable Deposit Control for Admin */}
                {(() => {
                  const dc = currentApp.disbursalChecklist;
                  const depAmt = dc?.docFeeAmount || getAppConfig().documentationFeeAmount || 999;
                  const depPaid = dc?.docFeeStatus === 'Verified Paid';
                  const depUnlocked = Boolean(dc?.depositRefundUnlockedByAdmin);
                  const latestRef = dc?.refundRecord;
                  const isRefOpen =
                    latestRef &&
                    (latestRef.status === 'Requested' ||
                      latestRef.status === 'Under Review' ||
                      latestRef.status === 'Approved' ||
                      latestRef.status === 'Initiated');
                  const isRefDone = latestRef?.status === 'Processed';
                  return (
                    <div className="p-3 bg-gradient-to-r from-[#FFFDF7] to-[#FEF5DC] dark:from-slate-900 dark:to-amber-950/20 rounded-xl border border-amber-300/90 dark:border-amber-700/60 space-y-2.5 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <strong className="text-[11.5px] font-extrabold text-amber-950 dark:text-amber-200 block">
                            ₹{depAmt} Refundable Deposit Control (Client Profile → Refundable Deposit)
                          </strong>
                          <span className="text-[10.5px] text-slate-600 dark:text-slate-300 block">
                            {isRefDone
                              ? `Refunded ✓ (${latestRef?.refundUtr || 'Settled'}) — Balance shows ₹0 to client.`
                              : isRefOpen
                              ? `Client Refund ${latestRef?.status}: ₹${latestRef?.refundAmount} (${latestRef?.destinationUpi || latestRef?.destinationAccountMasked || latestRef?.mode})`
                              : depPaid
                              ? currentApp.status === 'disbursed' || depUnlocked
                                ? `Active ₹${depAmt} Verified Paid — Client CAN raise refund request now.`
                                : `Active ₹${depAmt} Verified Paid — Locked until Loan Transfer (or unlock early below).`
                              : `Not verified yet — once you click "Verify ₹${depAmt} Fee Paid ✓", it shows instantly in client's Refundable Deposit balance.`}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {depPaid && !isRefDone && (
                            <button
                              type="button"
                              onClick={() => handleToggleEarlyDepositRefund(!depUnlocked)}
                              className={`px-2.5 py-1.5 rounded-lg font-bold text-[10.5px] border transition-colors ${
                                depUnlocked
                                  ? 'bg-emerald-600 text-white border-emerald-700'
                                  : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-amber-300 hover:bg-amber-100'
                              }`}
                            >
                              {depUnlocked ? 'Early Refund Unlocked ✓' : 'Unlock Early Refund'}
                            </button>
                          )}
                          {isRefOpen && latestRef && (
                            <>
                              {latestRef.status !== 'Approved' && latestRef.status !== 'Initiated' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const { updatedApp } = saveRefundRecordOnApplication({
                                      app: currentApp,
                                      existingRefund: latestRef,
                                      feeType: latestRef.feeType,
                                      originalPaidAmount: latestRef.originalPaidAmount,
                                      deductionAmount: latestRef.deductionAmount,
                                      refundAmount: latestRef.refundAmount,
                                      originalPaymentUtr: latestRef.originalPaymentUtr,
                                      status: 'Approved',
                                      mode: latestRef.mode,
                                      destinationUpi: latestRef.destinationUpi,
                                      destinationBankName: latestRef.destinationBankName,
                                      destinationAccountMasked: latestRef.destinationAccountMasked,
                                      destinationIfsc: latestRef.destinationIfsc,
                                      reason: latestRef.reason,
                                      actor: 'Udaan Finance Accounts Desk (Admin)',
                                      notifyClient: true,
                                    });
                                    if (updatedApp) {
                                      setCurrentApp(updatedApp);
                                      setDecisionSavedMsg(`Refund ${latestRef.id} Approved & synced to client!`);
                                      setTimeout(() => setDecisionSavedMsg(null), 4000);
                                    }
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[10.5px]"
                                >
                                  Approve Refund
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  const autoUtr =
                                    latestRef.refundUtr || `UDNRFD${Date.now().toString().slice(-8)}`;
                                  const { updatedApp } = saveRefundRecordOnApplication({
                                    app: currentApp,
                                    existingRefund: latestRef,
                                    feeType: latestRef.feeType,
                                    originalPaidAmount: latestRef.originalPaidAmount,
                                    deductionAmount: latestRef.deductionAmount,
                                    refundAmount: latestRef.refundAmount,
                                    originalPaymentUtr: latestRef.originalPaymentUtr,
                                    status: 'Processed',
                                    mode: latestRef.mode,
                                    destinationUpi: latestRef.destinationUpi,
                                    destinationBankName: latestRef.destinationBankName,
                                    destinationAccountMasked: latestRef.destinationAccountMasked,
                                    destinationIfsc: latestRef.destinationIfsc,
                                    refundUtr: autoUtr,
                                    reason: latestRef.reason,
                                    actor: 'Udaan Finance Accounts Desk (Admin)',
                                    notifyClient: true,
                                  });
                                  if (updatedApp) {
                                    setCurrentApp(updatedApp);
                                    setDecisionSavedMsg(`Refund Marked Processed (${autoUtr}) & Deposit Balance set to ₹0!`);
                                    setTimeout(() => setDecisionSavedMsg(null), 4500);
                                  }
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-[10.5px]"
                              >
                                Mark Refunded ✓
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={depositHoldNoteInput}
                          onChange={(e) => setDepositHoldNoteInput(e.target.value)}
                          placeholder="Optional note shown to client inside Refundable Deposit..."
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-700 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={handleSaveDepositHoldNote}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 font-bold text-[10.5px] shrink-0"
                        >
                          Save Note
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Admin NPCI e-NACH / UPI AutoPay Mandate Editor */}
                <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-emerald-200 dark:border-emerald-800/70 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-[11px] font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                      NPCI e-NACH / UPI AutoPay Mandate Tracking
                    </strong>
                    <button
                      type="button"
                      onClick={handleSaveEMandateStatus}
                      className="px-3 py-1 bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-bold rounded-lg text-[11px]"
                    >
                      Save e-Mandate Status
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-[11px]">
                    <div>
                      <label className="text-slate-500 block mb-0.5">Mandate Status</label>
                      <select
                        value={eMandateStatus}
                        onChange={(e) => setEMandateStatus(e.target.value as any)}
                        className="w-full p-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded font-semibold text-slate-900 dark:text-white"
                      >
                        <option value="Not Started">Not Started</option>
                        <option value="Pending Auth">Pending Auth</option>
                        <option value="Verified Active">Verified Active</option>
                        <option value="Bounced">Bounced</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-slate-500 block mb-0.5">Mode</label>
                      <select
                        value={eMandateMethod}
                        onChange={(e) => setEMandateMethod(e.target.value as any)}
                        className="w-full p-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded font-semibold text-slate-900 dark:text-white"
                      >
                        <option value="UPI AutoPay">UPI AutoPay</option>
                        <option value="Aadhaar e-NACH">Aadhaar e-NACH</option>
                        <option value="Debit Card NACH">Debit Card NACH</option>
                        <option value="NetBanking e-Mandate">NetBanking e-Mandate</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-slate-500 block mb-0.5">UMN / Mandate Ref</label>
                      <input
                        type="text"
                        value={eMandateUmn}
                        onChange={(e) => setEMandateUmn(e.target.value.toUpperCase())}
                        placeholder="Auto UMN if Active"
                        className="w-full p-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-slate-500 block mb-0.5">Bounce Reason (if Bounced)</label>
                      <input
                        type="text"
                        value={eMandateBounceReason}
                        onChange={(e) => setEMandateBounceReason(e.target.value)}
                        placeholder="e.g. Insufficient Auth / Limit"
                        className="w-full p-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  {/* Safe Client-Submitted e-Mandate Details (PCI-DSS compliant — never full card/CVV/expiry) */}
                  {(() => {
                    const dc = currentApp.disbursalChecklist;
                    if (!dc?.eMandateSubmittedAt && !dc?.eMandateUpiId && !dc?.eMandateCardLast4 && !dc?.eMandateBankName && !dc?.eMandateAadhaarMobileLast4) {
                      return null;
                    }
                    return (
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] space-y-1">
                        <strong className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 block">
                          Client Submitted Mandate Details ({dc.eMandateMethod || 'NACH'})
                        </strong>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-800 dark:text-slate-200">
                          {dc.eMandateUpiId && (
                            <span>
                              UPI ID: <strong className="font-mono">{dc.eMandateUpiId}</strong>
                              {dc.eMandatePreferredApp ? ` (${dc.eMandatePreferredApp})` : ''}
                            </span>
                          )}
                          {dc.eMandateCardLast4 && (
                            <span>
                              Card: <strong className="font-mono">{dc.eMandateCardNetwork || 'Card'} •••• {dc.eMandateCardLast4}</strong>
                            </span>
                          )}
                          {dc.eMandateBankName && (
                            <span>
                              Bank: <strong>{dc.eMandateBankName}</strong>
                            </span>
                          )}
                          {dc.eMandateAccountHolder && (
                            <span>
                              Holder: <strong>{dc.eMandateAccountHolder}</strong>
                            </span>
                          )}
                          {dc.eMandateAccountLast4 && (
                            <span>
                              A/C: <strong className="font-mono">•••• {dc.eMandateAccountLast4}</strong>
                            </span>
                          )}
                          {dc.eMandateIfsc && (
                            <span>
                              IFSC: <strong className="font-mono">{dc.eMandateIfsc}</strong>
                            </span>
                          )}
                          {dc.eMandateAadhaarMobileLast4 && (
                            <span>
                              Aadhaar Mobile: <strong className="font-mono">••••••{dc.eMandateAadhaarMobileLast4}</strong>
                            </span>
                          )}
                          {dc.eMandateRef && (
                            <span>
                              Ref: <strong className="font-mono text-emerald-700 dark:text-emerald-400">{dc.eMandateRef}</strong>
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                          Full card number, expiry &amp; CVV are intentionally never collected (PCI-DSS / RBI safe). Send your official gateway/bank e-NACH link to complete live authorization.
                        </span>
                      </div>
                    );
                  })()}

                  {/* Admin Viewer & Verify/Re-upload Controls for Client e-Mandate Proof Photos */}
                  {(() => {
                    const dc = currentApp.disbursalChecklist;
                    const proofFiles = Array.isArray(dc?.eMandateProofFiles) ? dc.eMandateProofFiles : [];
                    const proofStatus = dc?.eMandateProofStatus || (proofFiles.length > 0 ? 'Pending Review' : 'Not Uploaded');
                    return (
                      <div className="p-2.5 rounded-lg bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/60 text-[11px] space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="text-[10.5px] font-extrabold uppercase tracking-wider text-amber-950 dark:text-amber-200">
                            Uploaded Mandate Proof Photos ({proofFiles.length}/4)
                          </strong>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              proofStatus === 'Verified'
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                                : proofStatus === 'Re-upload Requested'
                                ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                                : proofStatus === 'Pending Review'
                                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {proofStatus === 'Verified' ? 'Verified ✓ (Client Locked)' : proofStatus}
                          </span>
                        </div>

                        {proofFiles.length === 0 ? (
                          <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                            No mandate proof photos uploaded by client yet.
                          </p>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {proofFiles.map((pf, idx) => (
                              <button
                                key={pf.id}
                                type="button"
                                onClick={() =>
                                  setInspectDocState({
                                    doc: {
                                      id: pf.id,
                                      name: `Mandate Proof Photo #${idx + 1}`,
                                      category: 'Banking',
                                      fileName: pf.fileName,
                                      uploadedAt: pf.uploadedAt,
                                      status: proofStatus === 'Verified' ? 'Verified' : 'Pending Review',
                                      fileDataUrl: pf.fileDataUrl,
                                      mimeType: pf.mimeType || 'image/jpeg',
                                    },
                                  })
                                }
                                className="group relative aspect-square rounded-lg overflow-hidden border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-left"
                              >
                                <img
                                  src={pf.fileDataUrl}
                                  alt={pf.fileName}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                />
                                <span className="absolute bottom-0 inset-x-0 bg-slate-950/70 text-white text-[9px] font-bold px-1.5 py-0.5 truncate">
                                  #{idx + 1} · View
                                </span>
                              </button>
                            ))}
                          </div>
                        )}

                        {proofFiles.length > 0 && (
                          <div className="flex flex-col sm:flex-row gap-2 pt-1">
                            <input
                              type="text"
                              value={mandateProofRemarkInput}
                              onChange={(e) => setMandateProofRemarkInput(e.target.value)}
                              placeholder="Optional remark / re-upload reason for client..."
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[10.5px]"
                            />
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={handleRequestMandateProofReupload}
                                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-rose-50 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 font-bold text-[10.5px]"
                              >
                                Ask Re-upload
                              </button>
                              {proofStatus !== 'Verified' && (
                                <button
                                  type="button"
                                  onClick={handleVerifyMandateProofs}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-[10.5px] inline-flex items-center gap-1"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Verify Proofs ✓</span>
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        <span className="text-[9.5px] text-slate-500 dark:text-slate-400 block">
                          Acceptable proofs: Signed NACH form, UPI AutoPay screenshot, cancelled cheque, or passbook. Never ask for debit card front/back photos.
                        </span>
                      </div>
                    );
                  })()}
                </div>

                {/* PG EMI Repayments & 1-Click EMI Due Reminder (For Disbursed Accounts) */}
                {(() => {
                  const repayments = getLoanRepayments(currentApp.id);
                  const paidCount = new Set(repayments.flatMap((r) => r.installmentNumbers || [])).size;
                  const totalPaidInr = repayments.reduce((s, r) => s + r.amountInr, 0);
                  const dueMeta = computeEmiDueReminderMeta(currentApp, paidCount);
                  const sanctionAmt =
                    currentApp.sanctionDetails?.sanctionedAmount || currentApp.loanRequest.requestedAmount;
                  const roi = currentApp.sanctionDetails?.approvedRoi || 12.5;
                  const tenure =
                    currentApp.sanctionDetails?.approvedTenureMonths ||
                    currentApp.loanRequest.requestedTenureMonths ||
                    36;
                  const emiAmount = calculateEMI(sanctionAmt, roi, tenure);
                  const dueStatusHeadline = dueMeta.isDueToday
                    ? `EMI #${dueMeta.nextEmiNumber} Due Today (${dueMeta.dueDateLabel})`
                    : dueMeta.daysUntilDue < 0
                    ? `EMI #${dueMeta.nextEmiNumber} Overdue (${Math.abs(dueMeta.daysUntilDue)}d)`
                    : `EMI #${dueMeta.nextEmiNumber} Due in ${dueMeta.daysUntilDue}d (${dueMeta.dueDateLabel})`;

                  const handleSendEmiDueReminder = async () => {
                    const msg = `${dueStatusHeadline} · Payable EMI: ${formatINR(emiAmount)}. Auto-Debit e-Mandate status: ${
                      currentApp.disbursalChecklist?.eMandateStatus || 'Active'
                    }. Maintain sufficient bank balance to protect CIBIL.`;
                    const partnerName: ClientNotification['partnerName'] =
                      currentApp.assignedPartner && currentApp.assignedPartner !== 'Unassigned'
                        ? currentApp.assignedPartner
                        : 'Udaan Finance Desk';
                    const notif = {
                      id: `NOTIF-EMI-${Date.now()}`,
                      ownerUid: currentApp.ownerUid,
                      applicationId: currentApp.id,
                      clientName: currentApp.customer.fullName,
                      clientEmail: currentApp.customer.email,
                      clientPhone: currentApp.customer.mobile,
                      partnerName,
                      title: `${dueStatusHeadline} · ${currentApp.id}`,
                      message: msg,
                      emailSubject: `[${currentApp.id}] ${dueStatusHeadline}`,
                      emailHighlights: [
                        `Installment: EMI #${dueMeta.nextEmiNumber}`,
                        `Amount Due: ${formatINR(emiAmount)}`,
                        `Due Date: ${dueMeta.dueDateLabel}`,
                      ],
                      stage: 'disbursed' as const,
                      channel: 'EMI Due Reminder' as const,
                      createdAt: new Date().toISOString(),
                      isRead: false,
                      sentBy: 'Admin Collections & e-Mandate Desk',
                      hasPdfAttachment: false,
                    };
                    addClientNotification(notif);
                    setDispatchedList(getClientNotifications(currentApp.id));
                    await sendTransactionalEmailApi({
                      applicationId: currentApp.id,
                      toEmail: currentApp.customer.email,
                      toName: currentApp.customer.fullName,
                      subject: notif.emailSubject,
                      textBody: formatFormalEmailText(notif, currentApp),
                      htmlBody: buildPremiumBankingEmailHtml(notif, currentApp),
                    });
                    setAlertSentToast(
                      `EMI Due Reminder (In-App + Push + Email) sent to ${currentApp.customer.fullName}!`
                    );
                    setTimeout(() => setAlertSentToast(null), 4000);
                  };

                  return (
                    <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-emerald-200 dark:border-emerald-800/70 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <strong className="text-[11px] font-extrabold text-slate-900 dark:text-white uppercase tracking-wider block">
                            Verified PG EMI Repayments ({repayments.length}) · Collected {formatINR(totalPaidInr)}
                          </strong>
                          {currentApp.status === 'disbursed' && (
                            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                              Next Scheduled: {dueStatusHeadline} ({formatINR(emiAmount)})
                            </span>
                          )}
                        </div>
                        {currentApp.status === 'disbursed' && (
                          <button
                            type="button"
                            onClick={handleSendEmiDueReminder}
                            className="px-3 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 text-amber-400 dark:text-slate-950 font-bold rounded-lg text-[11px] inline-flex items-center gap-1.5"
                          >
                            <Bell className="w-3.5 h-3.5" />
                            <span>Send EMI Due Reminder (App + Push)</span>
                          </button>
                        )}
                      </div>

                      {repayments.length === 0 ? (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          No online Payment Gateway EMI receipts recorded yet. Client EMI payments appear here with gateway Ref &amp; UTR.
                        </p>
                      ) : (
                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                          {repayments.map((rep) => (
                            <div
                              key={rep.id}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono"
                            >
                              <span className="font-bold text-slate-900 dark:text-white">
                                {rep.installmentNumbers && rep.installmentNumbers.length > 0
                                  ? `EMI #${rep.installmentNumbers.join(', #')}`
                                  : rep.repaymentMode === 'part_prepayment'
                                  ? 'Part Prepayment'
                                  : 'EMI Payment'}{' '}
                                · {rep.gateway}
                              </span>
                              <span className="text-slate-600 dark:text-slate-300">
                                UTR: {rep.utr} · {formatDate(rep.paidAt)}
                              </span>
                              <strong className="text-emerald-700 dark:text-emerald-400 tabular-nums">
                                {formatINR(rep.amountInr)}
                              </strong>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
              )}

              {/* CLIENT REPAYMENT ACCESS CONTROL (DEFAULT OFF FOR EVERY USER) */}
              {(() => {
                const linkedClient = findLinkedRegisteredClient();
                const isRepayOn =
                  currentApp.disbursalChecklist?.repaymentEnabledByAdmin !== undefined
                    ? Boolean(currentApp.disbursalChecklist.repaymentEnabledByAdmin)
                    : Boolean(linkedClient?.repaymentEnabledByAdmin === true);
                return (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <strong className="text-slate-900 dark:text-white font-extrabold uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                        <CreditCard className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span>Client Repayment Option (Repay Now &amp; EMI Schedule)</span>
                      </strong>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                        Default OFF for all new users. Turn ON only for this client when you want Repay Now &amp; Pay EMI buttons visible in their My Loan tab.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleRepaymentOption(!isRepayOn)}
                      className={`px-3.5 py-2 rounded-lg font-black text-[11px] inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                        isRepayOn
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          : 'bg-white dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {isRepayOn ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Repay Option: ENABLED (Click to Hide)</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>Repay Option: OFF (Click to Enable)</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })()}

              {/* CLIENT CIBIL ACCESS CONTROL (DEFAULT OFF FOR EVERY USER) */}
              {(() => {
                const linkedClient = findLinkedRegisteredClient();
                const isCibilOn = Boolean(linkedClient?.cibilEnabledByAdmin === true);
                return (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <strong className="text-slate-900 dark:text-white font-extrabold uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        <span>Client CIBIL Option (CIBIL Score &amp; Bureau Report)</span>
                      </strong>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                        Hidden from the client app by default. Enable ONLY for this client profile if you want them to see CIBIL tools.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleCibilOption(!isCibilOn)}
                      className={`px-3.5 py-2 rounded-lg font-black text-[11px] inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                        isCibilOn
                          ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                          : 'bg-white dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {isCibilOn ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>CIBIL Option: ENABLED (Click to Hide)</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>CIBIL Option: OFF (Click to Enable)</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })()}

              {/* MY LOAN BALANCE: 3% + 18% GST PROCESSING FEE & TRANSFER BUTTON CONTROL (WHEN SANCTIONED) */}
              {currentApp.sanctionDetails && currentApp.status === 'approved' && (() => {
                const sanctionedAmt = currentApp.sanctionDetails.sanctionedAmount;
                const baseFee = Math.round(sanctionedAmt * 0.03);
                const gstFee = Math.round(baseFee * 0.18);
                const totalFee = baseFee + gstFee;
                const cl = currentApp.disbursalChecklist;
                const isTransferEnabled = Boolean(cl?.transferEnabledByAdmin);
                return (
                  <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border-2 border-amber-300 dark:border-amber-600/60 text-xs space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <strong className="text-amber-950 dark:text-amber-300 font-extrabold uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                          <Banknote className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                          <span>
                            My Profile Loan Balance ({formatINR(sanctionedAmt)}) · 3% (+ 18% GST) &amp; Customer Transfer Access
                          </span>
                        </strong>
                        <span className="text-[11px] text-slate-600 dark:text-slate-300 block mt-0.5">
                          3% Processing Fee: <strong className="font-mono">{formatINR(baseFee)}</strong> + 18% GST:{' '}
                          <strong className="font-mono">{formatINR(gstFee)}</strong> = Total Payable on Company QR:{' '}
                          <strong className="font-mono text-slate-950 dark:text-amber-300">{formatINR(totalFee)}</strong>
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase self-start sm:self-auto shrink-0 ${
                          isTransferEnabled
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-900 dark:bg-slate-800 text-amber-300'
                        }`}
                      >
                        {isTransferEnabled ? 'Transfer Enabled ✓' : 'Transfer Locked'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
                      <div className="p-2.5 bg-white dark:bg-slate-900 rounded-lg border border-amber-200 dark:border-amber-800/60 space-y-0.5">
                        <span className="text-slate-400 block">3% + 18% GST QR Payment</span>
                        <strong
                          className={
                            cl?.processingFeeStatus === 'Verified Paid'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : cl?.processingFeeStatus === 'Under Verification'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-700 dark:text-slate-300'
                          }
                        >
                          {cl?.processingFeeStatus || 'Pending Payment'}
                        </strong>
                        {cl?.processingFeeUtr && (
                          <span className="font-mono text-[10px] text-slate-700 dark:text-slate-300 block truncate">
                            UTR: {cl.processingFeeUtr}
                          </span>
                        )}
                        {cl?.processingFeePayerUpi && (
                          <span className="font-mono text-[10px] text-slate-500 block truncate">
                            From: {cl.processingFeePayerUpi}
                          </span>
                        )}
                      </div>

                      <div className="p-2.5 bg-white dark:bg-slate-900 rounded-lg border border-amber-200 dark:border-amber-800/60 space-y-0.5">
                        <span className="text-slate-400 block">Customer Button Permission</span>
                        <strong className={isTransferEnabled ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                          {isTransferEnabled ? 'Transfer to Bank ENABLED ✓' : 'LOCKED (Disabled)'}
                        </strong>
                        {cl?.transferEnabledAt && (
                          <span className="text-[10px] text-slate-500 block">
                            Enabled {formatDateOnly(cl.transferEnabledAt)}
                          </span>
                        )}
                      </div>

                      <div className="p-2.5 bg-white dark:bg-slate-900 rounded-lg border border-amber-200 dark:border-amber-800/60 space-y-0.5">
                        <span className="text-slate-400 block">Customer Transfer Request</span>
                        <strong className={cl?.transferRequestedAt ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300'}>
                          {cl?.transferRequestedAt ? 'Requested by Client ✓' : 'Not Clicked Yet'}
                        </strong>
                        {cl?.transferRequestedBankMasked && (
                          <span className="text-[10px] text-slate-500 block truncate">
                            {cl.transferRequestedBankMasked}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {!isTransferEnabled ? (
                        <button
                          type="button"
                          onClick={() => handleManageProcessingFeeAndTransfer('verify_and_enable')}
                          className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-black rounded-lg text-[11px] inline-flex items-center gap-1.5"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Verify 3% + 18% GST Paid &amp; Enable &quot;Transfer to Bank&quot; Button ✓</span>
                        </button>
                      ) : (
                        <>
                          {cl?.processingFeeStatus !== 'Verified Paid' && (
                            <button
                              type="button"
                              onClick={() => handleManageProcessingFeeAndTransfer('verify_fee')}
                              className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white font-bold rounded-lg text-[11px] inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Mark 3% + 18% GST Fee Paid ✓</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleManageProcessingFeeAndTransfer('lock_transfer')}
                            className="px-3 py-1.5 bg-slate-200 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-slate-800 dark:text-rose-300 font-bold rounded-lg text-[11px] inline-flex items-center gap-1"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>Lock Customer Transfer Button</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* QUICK REFUND CONTROL CARD (ANY APPLICATION FILE) */}
              {(() => {
                const rf = currentApp.disbursalChecklist?.refundRecord;
                const paidFees = detectPaidFeesForApp(currentApp);
                const rfMeta = rf ? getRefundStatusMeta(rf.status) : null;
                return (
                  <div className="p-4 rounded-xl bg-sky-50/70 dark:bg-sky-950/25 border border-sky-300 dark:border-sky-800/70 text-xs space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-extrabold text-sky-950 dark:text-sky-200 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                        <Banknote className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                        <span>Customer Refund Control (Syncs to Client Profile)</span>
                      </div>
                      {rf && rfMeta && (
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${rfMeta.badgeClass}`}>
                          {rfMeta.label} · {formatINR(rf.refundAmount)}
                        </span>
                      )}
                    </div>
                    {rf ? (
                      <div className="space-y-2">
                        <div className="text-[11px] text-slate-700 dark:text-slate-300">
                          <strong className="font-mono">{rf.id}</strong> · {rf.feeType} · Mode: {rf.mode}
                          {rf.refundUtr && <span className="font-mono text-emerald-700 dark:text-emerald-400"> · UTR: {rf.refundUtr}</span>}
                          {rf.destinationUpi && <span> · To: {rf.destinationUpi}</span>}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {rf.status !== 'Processed' && (
                            <button
                              type="button"
                              onClick={() => {
                                const { updatedApp } = saveRefundRecordOnApplication({
                                  app: currentApp,
                                  existingRefund: rf,
                                  feeType: rf.feeType,
                                  originalPaidAmount: rf.originalPaidAmount,
                                  deductionAmount: rf.deductionAmount,
                                  refundAmount: rf.refundAmount,
                                  originalPaymentUtr: rf.originalPaymentUtr,
                                  status: 'Processed',
                                  mode: rf.mode,
                                  destinationUpi: rf.destinationUpi,
                                  destinationBankName: rf.destinationBankName,
                                  destinationAccountMasked: rf.destinationAccountMasked,
                                  destinationIfsc: rf.destinationIfsc,
                                  refundUtr: rf.refundUtr || `UDNRFD${Date.now().toString().slice(-8)}`,
                                  reason: rf.reason,
                                  adminNote: rf.adminNote || 'Refund credited to customer account.',
                                  actor: 'Udaan Finance Accounts Desk (Admin)',
                                  notifyClient: true,
                                });
                                if (updatedApp) {
                                  setCurrentApp(updatedApp);
                                  setDecisionSavedMsg(`Refund ${rf.id} marked Processed & client notified!`);
                                  setTimeout(() => setDecisionSavedMsg(null), 4000);
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px]"
                            >
                              Mark Refund Credited ✓
                            </button>
                          )}
                          <a
                            href={buildRefundWhatsAppHref(rf)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-bold text-[11px]"
                          >
                            WhatsApp Update
                          </a>
                          <button
                            type="button"
                            onClick={() => downloadRefundVoucher(rf)}
                            className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-bold text-[11px]"
                          >
                            Download Slip
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-600 dark:text-slate-300">
                          {paidFees.length > 0
                            ? `Detected payment: ${paidFees[0].feeType} (${formatINR(paidFees[0].amount)}). No refund issued yet.`
                            : 'No refund issued on this file yet. You can initiate one directly or from Refund Tools tab.'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const preset = paidFees[0] || {
                              feeType: '₹999 Documentation Fee' as const,
                              amount: currentApp.disbursalChecklist?.docFeeAmount || 999,
                              utr: currentApp.disbursalChecklist?.docFeeUtr,
                              payerUpi: currentApp.disbursalChecklist?.docFeePayerUpi,
                            };
                            const { updatedApp, refund } = saveRefundRecordOnApplication({
                              app: currentApp,
                              feeType: preset.feeType,
                              originalPaidAmount: preset.amount,
                              deductionAmount: 0,
                              refundAmount: preset.amount,
                              originalPaymentUtr: preset.utr,
                              status: 'Initiated',
                              mode: preset.payerUpi ? 'UPI' : 'IMPS',
                              destinationUpi: preset.payerUpi,
                              destinationBankName: currentApp.disbursalChecklist?.disbursalBankName,
                              destinationAccountMasked: currentApp.disbursalChecklist?.bankAccountNumberMasked,
                              destinationIfsc: currentApp.disbursalChecklist?.ifscCode,
                              reason: `${preset.feeType} refund initiated by Accounts Desk.`,
                              actor: 'Udaan Finance Accounts Desk (Admin)',
                              expectedCreditDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
                              notifyClient: true,
                            });
                            if (updatedApp) {
                              setCurrentApp(updatedApp);
                              setDecisionSavedMsg(`Refund ${refund.id} (${formatINR(refund.refundAmount)}) initiated & visible in Client Profile!`);
                              setTimeout(() => setDecisionSavedMsg(null), 4000);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#082958] hover:bg-[#0B3573] text-amber-300 font-black text-[11px] shrink-0"
                        >
                          Initiate {paidFees[0] ? formatINR(paidFees[0].amount) : '₹999'} Refund →
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 1-CLICK TREASURY RELEASE TO CUSTOMER BANK ACCOUNT (WHEN APPROVED) */}
              {currentApp.status === 'approved' && currentApp.sanctionDetails && (
                <div className="p-4 rounded-xl bg-slate-900 text-white border border-amber-400/50 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Banknote className="w-4 h-4 text-amber-400" />
                      <div>
                        <strong className="text-xs font-extrabold uppercase tracking-wider text-amber-300 block">
                          Final Treasury Release — Send Loan Amount to Customer Bank Account
                        </strong>
                        <span className="text-[11px] text-slate-300">
                          Net Disbursal:{' '}
                          <strong className="font-mono text-white">
                            {formatINR(
                              Math.max(
                                0,
                                currentApp.sanctionDetails.sanctionedAmount -
                                  (currentApp.sanctionDetails.processingFeeAmount +
                                    Math.round((currentApp.sanctionDetails.processingFeeAmount * 18) / 100))
                              )
                            )}
                          </strong>{' '}
                          →{' '}
                          <strong className="text-emerald-300">
                            {currentApp.disbursalChecklist?.disbursalBankName ||
                              currentApp.financials.salaryCreditBank}{' '}
                            (
                            {currentApp.disbursalChecklist?.bankAccountNumberMasked ||
                              (currentApp.disbursalChecklist?.bankAccountLast4
                                ? `**${currentApp.disbursalChecklist.bankAccountLast4}`
                                : 'Customer Bank')}
                            {currentApp.disbursalChecklist?.ifscCode
                              ? ` · ${currentApp.disbursalChecklist.ifscCode}`
                              : ''}
                            )
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                    <div className="flex-1 flex gap-2">
                      <input
                        type="text"
                        value={disbursedUtr}
                        onChange={(e) => setDisbursedUtr(e.target.value.toUpperCase())}
                        placeholder="NEFT / RTGS Bank UTR (e.g. UDNNEFT2026119042)"
                        className="flex-1 px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg font-mono text-xs text-white placeholder:text-slate-400"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDisbursedUtr(`UDNNEFT${Date.now().toString().slice(-10)}`)
                        }
                        className="px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-amber-300 font-bold rounded-lg text-[11px] shrink-0"
                      >
                        Auto UTR
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleReleaseLoanToBank}
                      className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-lg text-xs inline-flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <Landmark className="w-4 h-4" />
                      <span>Release Loan Amount to Customer Account ✓</span>
                    </button>
                  </div>
                  {currentApp.disbursalChecklist?.eMandateStatus !== 'Verified Active' && (
                    <div className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-400/50 text-[11px] text-amber-200 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>
                        Disbursal Guard Notice: NPCI Auto-Debit e-Mandate is currently{' '}
                        <strong className="text-white">{currentApp.disbursalChecklist?.eMandateStatus || 'Not Started'}</strong>. Verify e-NACH / UPI AutoPay above before releasing funds if required by partner bank.
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Action Mode Selector */}
              <div className="space-y-3">
                <span className="font-bold text-slate-900 dark:text-white block text-xs uppercase tracking-wider">
                  2. Choose Action to Take on Client File
                </span>
                <div className="grid grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setDecisionType('progress');
                      if (targetStatus === 'approved' || targetStatus === 'rejected') {
                        setTargetStatus('underwriting');
                      }
                    }}
                    className={`p-3 rounded-lg border text-left transition-all ${
                      decisionType === 'progress'
                        ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 border-slate-900 dark:border-amber-400'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Clock className="w-4 h-4 mb-1" />
                    <strong className="block">Workflow Progress</strong>
                    <span className="text-[10px] opacity-75">Update processing stage</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDecisionType('approve');
                      setTargetStatus('approved');
                    }}
                    className={`p-3 rounded-lg border text-left transition-all ${
                      decisionType === 'approve'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 mb-1 text-emerald-400" />
                    <strong className="block">Approve / Sanction</strong>
                    <span className="text-[10px] opacity-75">Generate official letter</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDecisionType('reject');
                      setTargetStatus('rejected');
                    }}
                    className={`p-3 rounded-lg border text-left transition-all ${
                      decisionType === 'reject'
                        ? 'bg-rose-700 text-white border-rose-700'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    <XCircle className="w-4 h-4 mb-1 text-rose-400" />
                    <strong className="block">Decline / Reject</strong>
                    <span className="text-[10px] opacity-75">Record policy reason</span>
                  </button>
                </div>
              </div>

              {/* Subform: Progress Stage */}
              {decisionType === 'progress' && (
                <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block">Move Application Stage</label>
                  <select
                    value={targetStatus}
                    onChange={(e) => setTargetStatus(e.target.value as ApplicationStatus)}
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded font-medium text-xs text-slate-900 dark:text-white"
                  >
                    <option value="submitted">Application Received (Submitted)</option>
                    <option value="docs_verified">KYC & Documents Verified</option>
                    <option value="sent_to_partner">Forwarded / Logged with Partner Desk</option>
                    <option value="underwriting">Partner Credit Underwriting in Progress</option>
                    <option value="disbursed">Disbursed (Funds Credited into Customer Account)</option>
                  </select>

                  {targetStatus === 'disbursed' && (
                    <div className="pt-2">
                      <label className="text-slate-600 dark:text-slate-400 block mb-1">Bank Disbursal NEFT / RTGS UTR Number</label>
                      <input
                        type="text"
                        value={disbursedUtr}
                        onChange={(e) => setDisbursedUtr(e.target.value)}
                        placeholder="e.g. ICICR52026110900891234"
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded font-mono text-xs"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Subform: APPROVE */}
              {decisionType === 'approve' && (
                <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl border border-emerald-300 dark:border-emerald-800/70 space-y-4">
                  <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-300 font-bold text-xs uppercase tracking-wider">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Configure Loan Sanction Terms for {assignedPartner}</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="text-slate-600 dark:text-slate-400 block mb-1">Sanctioned Amount (₹)</label>
                      <input
                        type="number"
                        step={25000}
                        value={sanctionAmount}
                        onChange={(e) => setSanctionAmount(Number(e.target.value))}
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded font-mono font-bold text-slate-900 dark:text-white"
                        required
                      />
                    </div>

                    <div>
                      <label className="text-slate-600 dark:text-slate-400 block mb-1">Approved ROI (% p.a.)</label>
                      <input
                        type="number"
                        step={0.1}
                        value={approvedRoi}
                        onChange={(e) => setApprovedRoi(Number(e.target.value))}
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded font-mono font-bold text-slate-900 dark:text-white"
                        required
                      />
                    </div>

                    <div>
                      <label className="text-slate-600 dark:text-slate-400 block mb-1">Approved Tenor (Mo)</label>
                      <input
                        type="number"
                        value={approvedTenure}
                        onChange={(e) => setApprovedTenure(Number(e.target.value))}
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded font-mono font-bold text-slate-900 dark:text-white"
                        required
                      />
                    </div>

                    <div>
                      <label className="text-slate-600 dark:text-slate-400 block mb-1">Processing Fee (%)</label>
                      <input
                        type="number"
                        step={0.25}
                        value={processingFeePercent}
                        onChange={(e) => setProcessingFeePercent(Number(e.target.value))}
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded font-mono font-bold text-slate-900 dark:text-white"
                        required
                      />
                    </div>
                  </div>

                  {/* Calculated summary pill */}
                  <div className="p-3 bg-white dark:bg-slate-900 rounded-lg border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-between text-xs">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Calculated Monthly EMI</span>
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400 text-sm">{formatINR(previewEmi)} / mo</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                        Processing Fee ({processingFeePercent}% + 18% GST)
                      </span>
                      <strong className="font-mono text-slate-900 dark:text-white">
                        {formatINR(previewProcessingFeeAmount)} + {formatINR(previewProcessingGstAmount)} GST ={' '}
                        {formatINR(previewTotalFeeWithGst)}
                      </strong>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Sanction Letter</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Auto-Generated & Printable</span>
                    </div>
                  </div>

                  {/* Per-Client ₹999 Company QR Fee Toggle on Approval */}
                  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableDocFeeOnApprove}
                      onChange={(e) => setEnableDocFeeOnApprove(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded text-emerald-600 shrink-0"
                    />
                    <div className="text-xs">
                      <strong className="text-slate-900 dark:text-white block">
                        Enable ₹{getAppConfig().documentationFeeAmount ?? 999} Company QR Payment Option for this Client
                      </strong>
                      <span className="text-[11px] text-slate-600 dark:text-slate-400 block">
                        When checked, the ₹{getAppConfig().documentationFeeAmount ?? 999} Stamp &amp; Documentation QR payment option unlocks for this client immediately after approval (you can also toggle it ON/OFF anytime above).
                      </span>
                    </div>
                  </label>
                </div>
              )}

              {/* Subform: REJECT */}
              {decisionType === 'reject' && (
                <div className="p-4 bg-rose-50 dark:bg-rose-950/30 rounded-xl border border-rose-300 dark:border-rose-800/70 space-y-4">
                  <div className="flex items-center gap-2 text-rose-900 dark:text-rose-300 font-bold text-xs uppercase tracking-wider">
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                    <span>Record Partner Decline Reason & Agency Advisory</span>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">Primary Decline Reason</label>
                      <select
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded text-xs text-slate-900 dark:text-white"
                      >
                        <option value="CIBIL Score below lending policy cutoff (720 required)">
                          CIBIL Score below lending policy cutoff (720 required)
                        </option>
                        <option value="High Debt-to-Income Ratio (FOIR/DTI above 60%)">
                          High Debt-to-Income Ratio (FOIR/DTI above 60%)
                        </option>
                        <option value="Recent 30+ DPD Overdue or Write-off in CIBIL">
                          Recent 30+ DPD Overdue or Write-off in CIBIL
                        </option>
                        <option value="Employer / Company category not eligible in target bank list">
                          Employer / Company category not eligible in target bank list
                        </option>
                        <option value="Inconsistent banking turnover or negative balance instances">
                          Inconsistent banking turnover or negative balance instances
                        </option>
                        <option value="Residence address / pincode out of bank negative area list">
                          Residence address / pincode out of bank negative area list
                        </option>
                      </select>
                    </div>

                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                        Bank Credit Desk Remarks (Visible in Customer My Account)
                      </label>
                      <textarea
                        rows={2}
                        value={rejectionRemarks}
                        onChange={(e) => setRejectionRemarks(e.target.value)}
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded text-xs text-slate-900 dark:text-white"
                        required
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                          Agency Advisory Recommendation (Alternative Path)
                        </label>
                        <input
                          type="text"
                          value={agencyRecommendation}
                          onChange={(e) => setAgencyRecommendation(e.target.value)}
                          className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded text-xs"
                          required
                        />
                      </div>

                      <div>
                        <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                          Suggest Alternative Partner for Re-routing
                        </label>
                        <select
                          value={suggestedAlternativePartner}
                          onChange={(e) => setSuggestedAlternativePartner(e.target.value as any)}
                          className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded text-xs font-semibold"
                        >
                          <option value="Muthoot Finance">Muthoot Finance (500+ CIBIL &amp; Asset Desk)</option>
                          <option value="Si Creva Capital">Si Creva Capital (NBFC - 500+ CIBIL)</option>
                          <option value="Home Credit">Home Credit (500+ CIBIL Inclusion)</option>
                          <option value="TVS Credit">TVS Credit (525+ CIBIL Cash &amp; Mobility)</option>
                          <option value="Piramal Finance">Piramal Finance (575+ CIBIL MSME/Retail)</option>
                          <option value="Bajaj Finserv">Bajaj Finserv</option>
                          <option value="Aditya Birla Capital">Aditya Birla Capital (ABFL)</option>
                          <option value="Axis Bank">Axis Bank</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {decisionSavedMsg && (
                <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 rounded-xl text-xs font-semibold flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <span>{decisionSavedMsg}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={buildClientWhatsAppHref(currentApp)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg inline-flex items-center gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Send on WhatsApp</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => handleCopyWhatsAppUpdate()}
                      className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-300 font-bold rounded-lg inline-flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedWhatsAppMsg ? 'Copied!' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Auto-Dispatch Notification Toggle + Save Button */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700 dark:text-slate-300 font-medium">
                  <input
                    type="checkbox"
                    checked={autoSendNotification}
                    onChange={(e) => setAutoSendNotification(e.target.checked)}
                    className="w-4 h-4 rounded accent-slate-900 dark:accent-amber-400"
                  />
                  <span>Auto-send Official Loan Alert &amp; HD Email to Client</span>
                </label>

                <div className="flex flex-wrap items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold"
                  >
                    Cancel
                  </button>

                  <a
                    href={buildClientWhatsAppHref(currentApp)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg shadow-xs transition-colors flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp Update</span>
                  </a>

                  <button
                    type="button"
                    onClick={handleSaveDecision}
                    className="px-5 py-2 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-white dark:text-slate-950 font-bold rounded-lg shadow-sm transition-colors flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Update Client My Account Status</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: DOCUMENTS VERIFICATION */}
          {activeTab === 'documents' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white text-xs uppercase tracking-wider">
                    Uploaded Verification Files &amp; Client Lock Controls
                  </h4>
                  <p className="text-slate-500 dark:text-slate-400 text-[11px]">
                    Marking any document Verified immediately locks editing &amp; re-upload in the Client App. Admin can also upload or replace any document directly below.
                  </p>
                </div>
              </div>

              {/* Admin 1-Tap Document Upload Panel */}
              <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-300 dark:border-amber-800/70 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong className="text-amber-950 dark:text-amber-200 uppercase tracking-wider text-[11px] block">
                      Admin 1-Tap Document Upload (Syncs Live to Client + Profile)
                    </strong>
                    <span className="text-[11px] text-amber-900/90 dark:text-amber-300/90">
                      Attach PAN, Aadhaar Front/Back, Bank Statement PDF/Photo, Selfie, or Income Proof directly on this file.
                    </span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-200 cursor-pointer bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700">
                    <input
                      type="checkbox"
                      checked={adminDocVerifyOnUpload}
                      onChange={(e) => setAdminDocVerifyOnUpload(e.target.checked)}
                      className="w-3.5 h-3.5 rounded accent-emerald-600"
                    />
                    <span>Mark Verified &amp; Locked 🔒</span>
                  </label>
                </div>

                {adminDocToast && (
                  <div className="p-2.5 rounded-lg bg-emerald-600 text-white font-bold text-[11px]">
                    {adminDocToast}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {ADMIN_STANDARD_DOC_SLOTS.map((slot) => {
                    const existing = currentApp.documents.find(
                      (d) =>
                        detectDocSlotKey(d.name, d.category) === slot.slotKey &&
                        d.status !== 'Not Uploaded'
                    );
                    const isBusy = adminUploadingDocKey === slot.slotKey;
                    return (
                      <label
                        key={slot.slotKey}
                        className={`p-2.5 rounded-lg border text-center cursor-pointer transition-colors flex flex-col items-center justify-between gap-1.5 ${
                          existing
                            ? 'bg-white dark:bg-slate-900 border-emerald-400 dark:border-emerald-600'
                            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 hover:border-amber-500'
                        }`}
                      >
                        <div className="min-w-0 w-full">
                          <strong className="text-[11px] font-extrabold text-slate-900 dark:text-white block truncate">
                            {slot.label}
                          </strong>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                            {slot.hindiHint}
                          </span>
                        </div>
                        <span
                          className={`w-full py-1 px-2 rounded text-[10px] font-black inline-flex items-center justify-center gap-1 ${
                            isBusy
                              ? 'bg-slate-200 text-slate-600'
                              : existing
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                              : 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                          }`}
                        >
                          <Upload className="w-3 h-3" />
                          <span>{isBusy ? 'Saving...' : existing ? 'Replace ✓' : 'Upload'}</span>
                        </span>
                        <input
                          type="file"
                          accept={slot.accept}
                          className="hidden"
                          disabled={isBusy}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (!f) return;
                            void handleAdminUploadDoc({
                              file: f,
                              slotKey: slot.slotKey,
                              docName: existing?.name || slot.docName,
                              category: slot.category,
                              existingDocId: existing?.id,
                            });
                          }}
                        />
                      </label>
                    );
                  })}
                </div>

                {/* Custom Document Name Quick Upload */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1 border-t border-amber-200/80 dark:border-amber-800/50">
                  <input
                    type="text"
                    value={adminCustomDocName}
                    onChange={(e) => setAdminCustomDocName(e.target.value)}
                    placeholder="Other doc name (e.g. Electricity Bill / Rent Agreement / Form 16)"
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                  />
                  <select
                    value={adminCustomDocCategory}
                    onChange={(e) =>
                      setAdminCustomDocCategory(e.target.value as DocumentItem['category'])
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="Identity Proof">Identity Proof</option>
                    <option value="Income Proof">Income Proof</option>
                    <option value="Banking">Banking</option>
                    <option value="Business Proof">Business Proof</option>
                    <option value="Property">Property</option>
                  </select>
                  <label className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 text-amber-400 dark:text-slate-950 font-black text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{adminUploadingDocKey === 'custom' ? 'Uploading...' : 'Upload Custom Doc'}</span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      disabled={adminUploadingDocKey === 'custom'}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        void handleAdminUploadDoc({
                          file: f,
                          slotKey: 'custom',
                          docName: adminCustomDocName.trim() || f.name.replace(/\.[^.]+$/, ''),
                          category: adminCustomDocCategory,
                        });
                        setAdminCustomDocName('');
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-3">
                {currentApp.documents.map((doc) => {
                  const isImg =
                    Boolean(doc.fileDataUrl) &&
                    (doc.mimeType?.startsWith('image/') ||
                      doc.fileDataUrl?.startsWith('data:image/'));
                  const isRowBusy = adminUploadingDocKey === `row-${doc.id}`;
                  return (
                    <div
                      key={doc.id}
                      className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {isImg && doc.fileDataUrl ? (
                          <button
                            type="button"
                            onClick={() => setInspectDocState({ doc })}
                            className="w-14 h-14 rounded-lg overflow-hidden border-2 border-amber-400 shrink-0 hover:opacity-90 transition-opacity"
                            title="Click to View Full & Zoom"
                          >
                            <img
                              src={doc.fileDataUrl}
                              alt={doc.name}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setInspectDocState({ doc })}
                            className="w-12 h-12 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-300 shrink-0 hover:border-amber-400"
                            title="Inspect Document"
                          >
                            <FileText className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                          </button>
                        )}
                        <div className="min-w-0">
                          <span className="font-bold text-slate-900 dark:text-white block">{doc.name}</span>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400 font-mono">
                            <span className="truncate max-w-[210px]">{doc.fileName}</span>
                            {doc.fileSize && <span>· {doc.fileSize}</span>}
                            <span>· {doc.category}</span>
                            {doc.fileDataUrl && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold">
                                Preview Ready ✓
                              </span>
                            )}
                          </div>
                          {doc.reviewNote && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 italic">
                              Reviewer note: &quot;{doc.reviewNote}&quot;
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <label className="px-3 py-1.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {isRowBusy
                              ? 'Uploading...'
                              : doc.status === 'Not Uploaded'
                              ? 'Upload File'
                              : 'Replace File'}
                          </span>
                          <input
                            type="file"
                            accept={doc.category === 'Banking' ? 'application/pdf,image/*' : 'image/*,.pdf'}
                            className="hidden"
                            disabled={isRowBusy}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              if (!f) return;
                              void handleAdminUploadDoc({
                                file: f,
                                slotKey: `row-${doc.id}`,
                                docName: doc.name,
                                category: doc.category,
                                existingDocId: doc.id,
                              });
                            }}
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => setInspectDocState({ doc })}
                          className="px-3 py-1.5 rounded bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-amber-400 text-xs font-bold flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View / Zoom</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleVerifyDocument(doc.id, 'Verified')}
                          className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors flex items-center gap-1 ${
                            doc.status === 'Verified'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {doc.status === 'Verified' ? (
                            <Lock className="w-3.5 h-3.5" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>{doc.status === 'Verified' ? 'Verified & Locked' : 'Verify & Lock'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleVerifyDocument(doc.id, 'Re-upload Requested')}
                          className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors flex items-center gap-1 ${
                            doc.status === 'Re-upload Requested'
                              ? 'bg-rose-600 text-white'
                              : 'bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                          }`}
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>
                            {doc.status === 'Verified'
                              ? 'Unlock & Enable Re-upload'
                              : doc.status === 'Re-upload Requested'
                              ? 'Re-upload Enabled'
                              : 'Enable Re-upload'}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Linked RegisteredClient RBI Gate Assets (Live Selfie, Bank PDF / AA Fetch, GPS Pin, SMS Consent) */}
              {(() => {
                const linkedClient = findLinkedRegisteredClient();
                if (!linkedClient) return null;
                const isAaFetch =
                  (linkedClient.bankStatementFileName || '').includes('AA-Consent') ||
                  (linkedClient.bankStatementPeriod || '').toLowerCase().includes('aa');

                const handleReviewLinkedGate = (
                  patch: Partial<typeof linkedClient>,
                  label: string
                ) => {
                  updateRegisteredClient(linkedClient.id, patch);
                  setAlertSentToast(label);
                  setTimeout(() => setAlertSentToast(null), 3500);
                };

                return (
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-slate-900 dark:text-white text-xs uppercase tracking-wider">
                          Borrower Profile RBI Gate Assets ({linkedClient.id})
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Synced directly from Onboarding Gate &amp; Profile Wizard — includes Camera Selfie photo, Bank PDF / AA Instant Fetch, GPS Pin &amp; SMS Consent.
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-300">
                        SMS Consent: {linkedClient.smsPermissionStatus || 'Not Asked'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                      {/* Live Camera Selfie */}
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                            <Camera className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                            <span>Live Selfie</span>
                          </span>
                          <span className="font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                            {linkedClient.selfieStatus || (linkedClient.kycSelfieDataUrl ? 'Pending Review' : 'Pending')}
                          </span>
                        </div>
                        {linkedClient.kycSelfieDataUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setInspectDocState({
                                gateType: 'selfie',
                                doc: {
                                  id: 'gate-selfie',
                                  name: 'Live Camera Selfie KYC',
                                  category: 'Identity Proof',
                                  fileName: `Selfie_KYC_${linkedClient.id}.jpg`,
                                  uploadedAt: linkedClient.kycSelfieCapturedAt || currentApp.createdAt,
                                  status: linkedClient.selfieStatus || 'Pending Review',
                                  fileDataUrl: linkedClient.kycSelfieDataUrl,
                                  mimeType: 'image/jpeg',
                                },
                              })
                            }
                            className="w-full block rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 hover:border-amber-400"
                          >
                            <img
                              src={linkedClient.kycSelfieDataUrl}
                              alt="Client KYC Selfie"
                              className="w-full h-28 object-cover"
                            />
                          </button>
                        ) : (
                          <div className="h-28 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center text-[11px] text-slate-400">
                            No Selfie Captured Yet
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <label className="py-1.5 px-2.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[10px] inline-flex items-center gap-1 cursor-pointer">
                            <Upload className="w-3 h-3" />
                            <span>{linkedClient.kycSelfieDataUrl ? 'Replace' : 'Upload Selfie'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                if (!f) return;
                                void handleAdminUploadDoc({
                                  file: f,
                                  slotKey: 'gate-selfie',
                                  docName: 'Live Selfie / Face Liveness KYC',
                                  category: 'Identity Proof',
                                });
                              }}
                            />
                          </label>
                          {linkedClient.kycSelfieDataUrl && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleReviewLinkedGate(
                                    { selfieStatus: 'Verified' },
                                    'Client Live Selfie Verified & Locked.'
                                  )
                                }
                                className="flex-1 py-1.5 rounded bg-emerald-600 text-white font-bold text-[10px]"
                              >
                                Verify &amp; Lock
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleReviewLinkedGate(
                                    { selfieStatus: 'Re-upload Requested' },
                                    'Enabled Selfie Re-capture for client.'
                                  )
                                }
                                className="py-1.5 px-2 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-bold text-[10px]"
                              >
                                Re-upload
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Bank Statement PDF / AA Instant Fetch */}
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2 flex flex-col justify-between">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                              <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>Bank Statement</span>
                            </span>
                            <span className="font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                              {linkedClient.bankStatementStatus || (linkedClient.bankStatementFileName ? 'Pending Review' : 'Pending')}
                            </span>
                          </div>
                          {isAaFetch && (
                            <span className="inline-block px-2 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-black uppercase">
                              RBI AA Instant Fetch ✓
                            </span>
                          )}
                          <div className="text-[11px] font-mono text-slate-700 dark:text-slate-300 break-all">
                            {linkedClient.bankStatementFileName || 'Not submitted yet'}
                          </div>
                          {linkedClient.bankStatementPeriod && (
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                              {linkedClient.bankStatementPeriod}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 pt-2">
                          <label className="py-1.5 px-2.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[10px] inline-flex items-center gap-1 cursor-pointer">
                            <Upload className="w-3 h-3" />
                            <span>
                              {linkedClient.bankStatementUploadedAt ? 'Replace' : 'Upload Bank PDF'}
                            </span>
                            <input
                              type="file"
                              accept="application/pdf,image/*"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                if (!f) return;
                                void handleAdminUploadDoc({
                                  file: f,
                                  slotKey: 'gate-bank',
                                  docName: '6 Months Bank Account Statement',
                                  category: 'Banking',
                                });
                              }}
                            />
                          </label>
                          {linkedClient.bankStatementUploadedAt && (
                            <>
                              {linkedClient.bankStatementFileDataUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInspectDocState({
                                      gateType: 'bank',
                                      doc: {
                                        id: 'gate-bank',
                                        name: '6 Months Bank Statement',
                                        category: 'Banking',
                                        fileName: linkedClient.bankStatementFileName || 'bank_statement.pdf',
                                        fileSize: linkedClient.bankStatementFileSize,
                                        uploadedAt: linkedClient.bankStatementUploadedAt || currentApp.createdAt,
                                        status: linkedClient.bankStatementStatus || 'Pending Review',
                                        fileDataUrl: linkedClient.bankStatementFileDataUrl,
                                        mimeType: linkedClient.bankStatementMimeType,
                                      },
                                    })
                                  }
                                  className="py-1.5 px-2 rounded bg-slate-900 dark:bg-slate-700 text-amber-400 font-bold text-[10px] inline-flex items-center gap-1"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>View</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  handleReviewLinkedGate(
                                    { bankStatementStatus: 'Verified' },
                                    'Bank Statement Verified & Locked.'
                                  )
                                }
                                className="flex-1 py-1.5 rounded bg-emerald-600 text-white font-bold text-[10px]"
                              >
                                Verify &amp; Lock
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleReviewLinkedGate(
                                    { bankStatementStatus: 'Re-upload Requested' },
                                    'Enabled Bank Statement Re-upload for client.'
                                  )
                                }
                                className="py-1.5 px-2 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-bold text-[10px]"
                              >
                                Re-upload
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Live GPS Pin */}
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2 flex flex-col justify-between">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                              <span>Live GPS Pin</span>
                            </span>
                            <span className="font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                              {linkedClient.gpsStatus || (linkedClient.gpsVerifiedAt ? 'Verified' : 'Pending')}
                            </span>
                          </div>
                          <div className="text-[11px] font-bold text-slate-900 dark:text-white">
                            {linkedClient.gpsVerifiedCity || linkedClient.city || 'Awaiting GPS'}
                          </div>
                          {linkedClient.gpsVerifiedLat !== undefined && linkedClient.gpsVerifiedLng !== undefined && (
                            <a
                              href={`https://www.google.com/maps?q=${linkedClient.gpsVerifiedLat},${linkedClient.gpsVerifiedLng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] font-mono text-sky-600 dark:text-sky-400 underline block"
                            >
                              {linkedClient.gpsVerifiedLat}, {linkedClient.gpsVerifiedLng} · View Map
                            </a>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 pt-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleReviewLinkedGate(
                                { gpsStatus: 'Verified' },
                                'Client GPS Pin Verified & Locked.'
                              )
                            }
                            className="flex-1 py-1.5 rounded bg-emerald-600 text-white font-bold text-[10px]"
                          >
                            Verify GPS
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleReviewLinkedGate(
                                { gpsStatus: 'Re-verify Requested' },
                                'Enabled GPS Re-verification for client.'
                              )
                            }
                            className="py-1.5 px-2 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-bold text-[10px]"
                          >
                            Re-verify
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* TAB 3: EDITABLE BORROWER PROFILE (Synced Live to Client) */}
          {activeTab === 'profile' && (
            <form onSubmit={handleSaveEditedProfile} className="space-y-4 text-xs">
              {(() => {
                const linkedClient = findLinkedRegisteredClient();
                const isProfileVerifiedLocked = linkedClient?.kycStatus === 'Verified';
                return (
                  <div className="p-3 bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800/70 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <strong className="text-amber-950 dark:text-amber-200 block">
                        Full Admin Edit Control &amp; Client Lock
                      </strong>
                      <span className="text-amber-900 dark:text-amber-300/90">
                        {linkedClient
                          ? isProfileVerifiedLocked
                            ? 'Client Profile & PAN edits are currently VERIFIED & LOCKED in the Client App.'
                            : 'Client Profile & PAN editing is currently UNLOCKED for the client.'
                          : 'Edit any client detail, income, CIBIL, or loan amount below — changes show immediately in the Client App.'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {linkedClient && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextStatus = isProfileVerifiedLocked ? 'Reviewing' : 'Verified';
                            updateRegisteredClient(linkedClient.id, {
                              kycStatus: nextStatus,
                              adminNote:
                                nextStatus === 'Verified'
                                  ? 'Profile & PAN KYC verified & locked from Loan Modal.'
                                  : 'Profile & PAN edit unlocked by Admin from Loan Modal.',
                            });
                            setProfileSavedMsg(
                              nextStatus === 'Verified'
                                ? 'Locked! Client can no longer edit Profile/PAN until Admin unlocks it.'
                                : 'Unlocked! Client can now edit their Profile & PAN details.'
                            );
                            setTimeout(() => setProfileSavedMsg(null), 3500);
                          }}
                          className={`px-3.5 py-2 rounded-lg font-bold flex items-center gap-1.5 border ${
                            isProfileVerifiedLocked
                              ? 'bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-300 border-amber-400'
                              : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-700'
                          }`}
                        >
                          {isProfileVerifiedLocked ? (
                            <>
                              <Unlock className="w-3.5 h-3.5" />
                              <span>Unlock Client Edit</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <span>Verify &amp; Lock Profile</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="submit"
                        className="px-4 py-2 bg-slate-950 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg shrink-0 transition-colors"
                      >
                        Save &amp; Sync to Client
                      </button>
                    </div>
                  </div>
                );
              })()}

              {profileSavedMsg && (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-lg font-semibold">
                  {profileSavedMsg}
                </div>
              )}

              <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-slate-500 dark:text-slate-400 font-semibold block mb-1">Full Name</label>
                  <input
                    type="text"
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-semibold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-500 dark:text-slate-400 font-semibold block mb-1">Mobile Phone</label>
                  <input
                    type="text"
                    value={editMobile}
                    onChange={(e) => setEditMobile(e.target.value)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-500 dark:text-slate-400 font-semibold block mb-1">Email ID</label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-500 dark:text-slate-400 font-semibold block mb-1">PAN Number</label>
                  <input
                    type="text"
                    value={editPan}
                    onChange={(e) => setEditPan(e.target.value.toUpperCase())}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono uppercase text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-500 dark:text-slate-400 font-semibold block mb-1">City</label>
                  <input
                    type="text"
                    value={editCity}
                    onChange={(e) => setEditCity(e.target.value)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-500 dark:text-slate-400 font-semibold block mb-1">Employment Type</label>
                  <select
                    value={editEmpType}
                    onChange={(e) => setEditEmpType(e.target.value as any)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  >
                    <option value="Salaried">Salaried</option>
                    <option value="Self Employed Professional">Self Employed Professional</option>
                    <option value="Business Owner / MSME">Business Owner / MSME</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-500 dark:text-slate-400 font-semibold block mb-1">Company / Firm</label>
                  <input
                    type="text"
                    value={editEmployer}
                    onChange={(e) => setEditEmployer(e.target.value)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-500 dark:text-slate-400 font-semibold block mb-1">Monthly Income (₹)</label>
                  <input
                    type="number"
                    value={editIncome}
                    onChange={(e) => setEditIncome(Number(e.target.value))}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-500 dark:text-slate-400 font-semibold block mb-1">CIBIL Score</label>
                  <input
                    type="number"
                    min={300}
                    max={900}
                    value={editCibil}
                    onChange={(e) => setEditCibil(Number(e.target.value))}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold text-emerald-700 dark:text-emerald-400"
                  />
                </div>
                <div>
                  <label className="text-slate-500 dark:text-slate-400 font-semibold block mb-1">Requested Loan Amount (₹)</label>
                  <input
                    type="number"
                    step={25000}
                    value={editRequestedAmount}
                    onChange={(e) => setEditRequestedAmount(Number(e.target.value))}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-amber-400 dark:border-amber-500 rounded-lg font-mono font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-500 dark:text-slate-400 font-semibold block mb-1">Tenure (Months)</label>
                  <input
                    type="number"
                    value={editRequestedTenure}
                    onChange={(e) => setEditRequestedTenure(Number(e.target.value))}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </form>
          )}

          {/* TAB 4: INTERNAL NOTES & TIMELINE */}
          {activeTab === 'notes' && (
            <div className="space-y-6">
              {/* Add Note Form */}
              <form onSubmit={handleAddNote} className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
                <span className="font-bold text-slate-900 dark:text-white block text-xs uppercase tracking-wider">
                  Post Officer Note or Client Status Broadcast
                </span>
                <textarea
                  rows={2}
                  value={newNoteText}
                  onChange={(e) => setNewNoteText(e.target.value)}
                  placeholder="e.g. Spoke to Axis Bank Credit Manager Arvind Dave, valuation report confirmed. Sanction meeting scheduled at 3 PM."
                  className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded text-xs text-slate-900 dark:text-white"
                  required
                />
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isClientVisibleNote}
                      onChange={(e) => setIsClientVisibleNote(e.target.checked)}
                      className="w-4 h-4 text-slate-900 dark:accent-amber-400 rounded"
                    />
                    <span className="text-slate-700 dark:text-slate-300 text-xs font-medium">
                      Publish to Client's "My Account" Timeline
                    </span>
                  </label>

                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 rounded text-xs font-semibold hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors"
                  >
                    Post Log Entry
                  </button>
                </div>
              </form>

              {/* Existing Logs List */}
              <div className="space-y-3">
                <span className="font-bold text-slate-900 dark:text-white block text-xs uppercase tracking-wider">
                  Application Timeline & Audit Log
                </span>
                <div className="space-y-2">
                  {currentApp.timeline.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 bg-white dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700 space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <strong className="text-slate-900 dark:text-white">{item.title}</strong>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {formatDate(item.timestamp)}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{item.description}</p>
                      <div className="flex items-center gap-3 pt-1 text-[10px] text-slate-400 font-mono">
                        <span>Actor: {item.actor}</span>
                        <span>·</span>
                        <span>{item.isClientVisible ? 'Client Visible: Yes' : 'Internal Only'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: CLIENT OFFICIAL MAIL & NOTIFICATION DISPATCH */}
          {activeTab === 'notifications' && (
            <div className="space-y-6">
              <div className="p-4 bg-amber-50/70 dark:bg-amber-950/25 rounded-xl border border-amber-300 dark:border-amber-800/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white text-xs uppercase tracking-wider block">
                      Dispatch Instant Loan Alert &amp; Official Email
                    </span>
                    <span className="text-[11px] text-slate-600 dark:text-slate-400">
                      Sends directly to {currentApp.customer.fullName}&apos;s Client Inbox ({currentApp.customer.email}) with HD PDF attached.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailPreviewMode(
                        currentApp.status === 'disbursed'
                          ? 'current'
                          : currentApp.status === 'approved'
                          ? 'current'
                          : 'sample_approved'
                      );
                      setIsEmailPreviewOpen(true);
                    }}
                    className="px-3 py-1.5 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-amber-400 border border-slate-700 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview Banking Email / Save PDF</span>
                  </button>
                </div>

                {/* 1-Click Preset Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {[
                    {
                      label: '100% Sanction Path Active',
                      title: `Priority Credit Sign-off Scheduled — ${currentApp.assignedPartner}`,
                      body: `Dear ${currentApp.customer.fullName}, your file (${currentApp.id}) has cleared KYC & banking verification cleanly. Our senior manager is coordinating final sanction release with ${currentApp.assignedPartner} within 2–24 hours with ₹0 advance fee.`,
                    },
                    {
                      label: 'Sanction PDF Ready',
                      title: `Official Sanction Letter & RBI KFS Ready (${currentApp.id})`,
                      body: `Your loan terms and RBI Key Fact Statement (KFS) are ready inside your Client Portal. Please review and confirm receipt to initiate NACH e-Mandate.`,
                    },
                    {
                      label: 'NACH e-Mandate Step',
                      title: `Final Step for Bank Credit: Complete e-Mandate`,
                      body: `Your sanction is approved. Complete digital NACH e-Mandate verification via netbanking/debit card so funds transfer directly to your ${currentApp.financials.salaryCreditBank} account.`,
                    },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setCustomAlertTitle(preset.title);
                        setCustomAlertBody(preset.body);
                      }}
                      className="px-2.5 py-1 bg-white dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-950/50 border border-amber-300 dark:border-amber-700 rounded-lg text-[11px] font-bold text-amber-950 dark:text-amber-300 transition-colors"
                    >
                      + {preset.label}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleSendCustomNotification} className="space-y-3 pt-1">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">Notification / Email Subject Title</label>
                    <input
                      type="text"
                      value={customAlertTitle}
                      onChange={(e) => setCustomAlertTitle(e.target.value)}
                      placeholder="e.g. Priority Sanction Approved — Download HD Sanction Letter PDF"
                      className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white font-semibold"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">Official Message Body</label>
                    <textarea
                      rows={3}
                      value={customAlertBody}
                      onChange={(e) => setCustomAlertBody(e.target.value)}
                      placeholder="Write a clear, transparent message for the client..."
                      className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                  {alertSentToast && (
                    <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-lg font-semibold text-xs">
                      {alertSentToast}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyWhatsAppUpdate(
                          customAlertTitle || customAlertBody
                            ? { title: customAlertTitle, body: customAlertBody }
                            : undefined
                        )
                      }
                      className="px-3.5 py-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs rounded-lg inline-flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedWhatsAppMsg ? 'Copied Text!' : 'Copy WhatsApp Text'}</span>
                    </button>
                    <a
                      href={buildClientWhatsAppHref(
                        currentApp,
                        customAlertTitle || customAlertBody
                          ? { title: customAlertTitle, body: customAlertBody }
                          : undefined
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg inline-flex items-center gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Send via WhatsApp</span>
                    </a>
                    <button
                      type="submit"
                      className="px-5 py-2 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1.5 transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Send Notification &amp; Official Email</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Delivery & Read Receipt Log */}
              <div className="space-y-2.5">
                <span className="font-bold text-slate-900 dark:text-white block text-xs uppercase tracking-wider">
                  Dispatched Client Alerts &amp; Email Receipts ({dispatchedList.length})
                </span>
                {dispatchedList.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
                    No notifications sent yet for this file.
                  </p>
                ) : (
                  dispatchedList.map((n) => (
                    <div key={n.id} className="p-3.5 bg-white dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="text-slate-900 dark:text-white">{n.title}</strong>
                        <div className="flex items-center gap-2 text-[10px] font-mono">
                          <span className="text-slate-400">{formatDate(n.createdAt)}</span>
                          {n.acknowledgedAt ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold inline-flex items-center gap-1">
                              <CheckCheck className="w-3 h-3" /> Client Confirmed
                            </span>
                          ) : n.isRead ? (
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold">
                              Read by Client
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-semibold">
                              Unread in Inbox
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">{n.message}</p>
                      <span className="text-[11px] text-slate-400 block font-mono">
                        Email Subject: {n.emailSubject}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {isEmailPreviewOpen && (() => {
        const previewApp: LoanApplication =
          emailPreviewMode === 'current'
            ? currentApp
            : emailPreviewMode === 'sample_disbursed'
            ? {
                ...currentApp,
                status: 'disbursed',
                assignedPartner: currentApp.assignedPartner !== 'Unassigned' ? currentApp.assignedPartner : 'Bajaj Finserv',
                sanctionDetails: {
                  sanctionedAmount: currentApp.sanctionDetails?.sanctionedAmount || currentApp.loanRequest.requestedAmount || 550000,
                  approvedRoi: currentApp.sanctionDetails?.approvedRoi || 10.5,
                  approvedTenureMonths: currentApp.sanctionDetails?.approvedTenureMonths || currentApp.loanRequest.requestedTenureMonths || 48,
                  processingFeePercent: currentApp.sanctionDetails?.processingFeePercent || 3,
                  processingFeeAmount: currentApp.sanctionDetails?.processingFeeAmount || 16500,
                  monthlyEmi: currentApp.sanctionDetails?.monthlyEmi || 14082,
                  sanctionDate: currentApp.sanctionDetails?.sanctionDate || new Date().toISOString(),
                  validUntil: currentApp.sanctionDetails?.validUntil || new Date(Date.now() + 30 * 86400000).toISOString(),
                  sanctionLetterNo: currentApp.sanctionDetails?.sanctionLetterNo || `SL-${currentApp.id}`,
                  conditions: currentApp.sanctionDetails?.conditions || ['Active UPI / e-NACH Mandate', 'Zero Advance Cash Fee'],
                  disbursedAmount: currentApp.sanctionDetails?.disbursedAmount || 530530,
                  disbursementDate: new Date().toISOString(),
                  disbursementUtr: currentApp.sanctionDetails?.disbursementUtr || 'HDFCR520261125849201',
                },
              }
            : {
                ...currentApp,
                status: 'approved',
                assignedPartner: currentApp.assignedPartner !== 'Unassigned' ? currentApp.assignedPartner : 'Bajaj Finserv',
                sanctionDetails: {
                  sanctionedAmount: currentApp.sanctionDetails?.sanctionedAmount || currentApp.loanRequest.requestedAmount || 550000,
                  approvedRoi: currentApp.sanctionDetails?.approvedRoi || 10.5,
                  approvedTenureMonths: currentApp.sanctionDetails?.approvedTenureMonths || currentApp.loanRequest.requestedTenureMonths || 48,
                  processingFeePercent: currentApp.sanctionDetails?.processingFeePercent || 3,
                  processingFeeAmount: currentApp.sanctionDetails?.processingFeeAmount || 16500,
                  monthlyEmi: currentApp.sanctionDetails?.monthlyEmi || 14082,
                  sanctionDate: currentApp.sanctionDetails?.sanctionDate || new Date().toISOString(),
                  validUntil: currentApp.sanctionDetails?.validUntil || new Date(Date.now() + 30 * 86400000).toISOString(),
                  sanctionLetterNo: currentApp.sanctionDetails?.sanctionLetterNo || `SL-${currentApp.id}`,
                  conditions: currentApp.sanctionDetails?.conditions || ['Complete OTP e-Sign on KFS', 'Active UPI / e-NACH Mandate'],
                },
              };
        const previewNotif = buildNotificationForApplication(
          previewApp,
          customAlertTitle.trim() || undefined,
          customAlertBody.trim() || undefined
        );
        const previewHtml = buildPremiumBankingEmailHtml(previewNotif, previewApp);
        return (
          <div className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
            <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
              <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 border-b border-slate-700">
                <div>
                  <div className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
                    Tier-1 Banking Email Preview
                  </div>
                  <div className="text-[11px] text-slate-300 truncate max-w-md">
                    Subject: {previewNotif.emailSubject}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => previewIframeRef.current?.contentWindow?.print()}
                    className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-lg text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print / Save PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEmailPreviewOpen(false)}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
                    aria-label="Close email preview"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="px-4 py-2 bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Sample Stage:</span>
                {[
                  { id: 'sample_approved', label: 'Sanction Approved' },
                  { id: 'sample_disbursed', label: 'Funds Disbursed' },
                  { id: 'current', label: `Current File (${currentApp.status})` },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEmailPreviewMode(opt.id as 'current' | 'sample_approved' | 'sample_disbursed')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      emailPreviewMode === opt.id
                        ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="flex-1 bg-slate-200 dark:bg-slate-950 overflow-hidden">
                <iframe
                  ref={previewIframeRef}
                  title="Official Banking Email Preview"
                  srcDoc={previewHtml}
                  className="w-full h-[70vh] border-0 bg-white"
                />
              </div>
            </div>
          </div>
        );
      })()}

      {inspectDocState && (() => {
        const borrowerCtx: LightboxBorrowerContext = {
          fullName: currentApp.customer.fullName,
          mobile: currentApp.customer.mobile,
          email: currentApp.customer.email,
          panNumber: currentApp.customer.panNumber,
          aadhaarLast4: currentApp.customer.aadhaarLast4,
          dob: currentApp.customer.dob,
          gender: currentApp.customer.gender,
          residenceType: currentApp.customer.residenceType,
          currentAddress: currentApp.customer.currentAddress,
          city: currentApp.customer.city,
          state: currentApp.customer.state,
          pincode: currentApp.customer.pincode,
          employmentType: currentApp.financials.employmentType,
          employerName: currentApp.financials.employerOrBusinessName,
          monthlyIncome: currentApp.financials.monthlyInHandIncome,
          cibilScore: currentApp.financials.estimatedCibilScore,
          bankName:
            currentApp.disbursalChecklist?.disbursalBankName ||
            currentApp.financials.salaryCreditBank,
          bankAccountLast4: currentApp.disbursalChecklist?.bankAccountLast4,
          ifscCode: currentApp.disbursalChecklist?.ifscCode,
          pennyDropVerified: currentApp.disbursalChecklist?.pennyDropVerified,
          applicationId: currentApp.id,
        };
        return (
          <AdminDocumentLightbox
            doc={inspectDocState.doc}
            borrower={borrowerCtx}
            onClose={() => setInspectDocState(null)}
            onVerifyAndLock={(note) => {
              const linked = findLinkedRegisteredClient();
              if (inspectDocState.gateType === 'selfie' && linked) {
                updateRegisteredClient(linked.id, { selfieStatus: 'Verified' });
                setAlertSentToast('Client Live Selfie Verified & Locked.');
              } else if (inspectDocState.gateType === 'bank' && linked) {
                updateRegisteredClient(linked.id, { bankStatementStatus: 'Verified' });
                setAlertSentToast('Bank Statement Verified & Locked.');
              } else {
                handleVerifyDocument(inspectDocState.doc.id, 'Verified', note);
                setAlertSentToast(`${inspectDocState.doc.name} Verified & Locked ✓`);
              }
              setInspectDocState(null);
            }}
            onEnableReupload={(note) => {
              const linked = findLinkedRegisteredClient();
              if (inspectDocState.gateType === 'selfie' && linked) {
                updateRegisteredClient(linked.id, { selfieStatus: 'Re-upload Requested' });
                setAlertSentToast('Enabled Selfie re-upload for client.');
              } else if (inspectDocState.gateType === 'bank' && linked) {
                updateRegisteredClient(linked.id, { bankStatementStatus: 'Re-upload Requested' });
                setAlertSentToast('Enabled Bank Statement re-upload for client.');
              } else {
                handleVerifyDocument(inspectDocState.doc.id, 'Re-upload Requested', note);
                setAlertSentToast(`Re-upload enabled for ${inspectDocState.doc.name}`);
              }
              setInspectDocState(null);
            }}
            onAdminUploadReplacement={async (file, markVerified, reviewNote) => {
              await handleAdminUploadDoc({
                file,
                slotKey: `lightbox-${inspectDocState.doc.id}`,
                docName: inspectDocState.doc.name,
                category: (inspectDocState.doc.category as DocumentItem['category']) || 'Identity Proof',
                existingDocId: inspectDocState.gateType ? undefined : inspectDocState.doc.id,
                markVerified,
                reviewNote,
              });
              setInspectDocState(null);
            }}
          />
        );
      })()}
    </div>
  );
};
