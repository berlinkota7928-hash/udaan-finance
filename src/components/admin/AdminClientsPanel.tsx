import React, { useState, useEffect, useMemo } from 'react';
import {
  RegisteredClient,
  LoanApplication,
  LoginSecurityLog,
  CallbackRequest,
  LendingPartnerName,
  EmploymentOption,
  ClientNotification,
} from '../../types/loan';
import {
  getRegisteredClients,
  getApplications,
  getLoginSecurityLogs,
  getCallbackRequests,
  updateRegisteredClient,
  updateApplication,
  updateLoginSecurityLog,
  addClientNotification,
  buildNotificationForApplication,
  buildPremiumBankingEmailHtml,
  getWebsiteConfig,
  getAppConfig,
  getLoanRepayments,
  syncWithServerPortalState,
} from '../../utils/storage';
import { scanCrossAccountAnomalies } from '../../utils/fraudTelemetry';
import { computeCreditTrustScore, CreditTrustAssessment } from '../../utils/riskScore';
import {
  adminBlockEntityApi,
  adminUnblockEntityApi,
  sendTransactionalEmailApi,
} from '../../utils/webhookClient';
import { normalizeIndianWhatsAppNumber } from '../../utils/whatsappHelper';
import { formatINR, formatINRShort, formatDate, formatDateOnly, getIstDateKey, getStatusMeta, getTodayIstKey } from '../../utils/formatters';
import {
  Search,
  Check,
  FilePlus2,
  Mail,
  Phone,
  Briefcase,
  ShieldCheck,
  ShieldAlert,
  MapPin,
  Wifi,
  Smartphone,
  ExternalLink,
  MessageCircle,
  Sparkles,
  ArrowRight,
  Ban,
  Unlock,
  Send,
  X,
  Compass,
  AlertTriangle,
  CheckCircle2,
  Sliders,
  FileText,
  Clock,
  IndianRupee,
  Camera,
  Lock,
  Radio,
  BarChart3,
  Cpu,
  Gift,
  Eye,
  Bell,
  CalendarClock,
  CheckCheck,
  Upload,
  Copy,
} from 'lucide-react';
import {
  buildClient360CopySummary,
  decodeRiskFlag,
} from '../../utils/adminRiskDecoder';
import { AdminPendingIssueTool } from './AdminPendingIssueTool';
import { verifyAllDisbursalStepsForApplication } from '../../utils/adminVerifyAll';
import { AdminCongratsControlTool } from './AdminCongratsControlTool';
import { DocumentItem } from '../../types/loan';
import {
  ADMIN_STANDARD_DOC_SLOTS,
  adminUploadClientDocument,
  detectDocSlotKey,
} from '../../utils/adminDocUpload';
import {
  AdminDocumentLightbox,
  LightboxBorrowerContext,
  LightboxDocumentInput,
} from './AdminDocumentLightbox';
import {
  ADMIN_WHATSAPP_TEMPLATES,
  buildAdminWhatsAppTemplateHref,
} from '../../utils/adminWhatsappTemplates';

interface AdminClientsPanelProps {
  onCreateLoanForClient: (client: RegisteredClient) => void;
  onOpenApplication?: (app: LoanApplication) => void;
  initialClientId?: string | null;
  onClearInitialClient?: () => void;
}

type FilterMode =
  | 'all'
  | 'new_24h'
  | 'no_loan'
  | 'has_loan'
  | 'action_needed'
  | 'verification_pending'
  | 'referral_claims'
  | 'location_alert'
  | 'suspended';

interface NextAdminRecommendation {
  badge: string;
  title: string;
  detail: string;
  priority: 'urgent' | 'action' | 'watch' | 'done';
  actionType: 'open_loan' | 'verify_kyc' | 'create_loan' | 'review_risk' | 'none';
}

interface ClientIntelligence {
  client: RegisteredClient;
  apps: LoanApplication[];
  latestApp?: LoanApplication;
  logs: LoginSecurityLog[];
  latestLog?: LoginSecurityLog;
  callbacks: CallbackRequest[];
  isNew24h: boolean;
  hasLocationAlert: boolean;
  highestRiskScore: number;
  trust: CreditTrustAssessment;
  recommendation: NextAdminRecommendation;
}

const normalizePhone10 = (raw?: string): string =>
  String(raw || '')
    .replace(/\D/g, '')
    .slice(-10);

const normalizeEmail = (raw?: string): string =>
  String(raw || '')
    .trim()
    .toLowerCase();

function computeRecommendation(
  client: RegisteredClient,
  apps: LoanApplication[],
  latestLog: LoginSecurityLog | undefined,
  hasLocationAlert: boolean
): NextAdminRecommendation {
  if (client.accountStatus === 'Suspended') {
    return {
      badge: 'Account Frozen',
      title: 'Suspended Account · Verify Identity Before Unlocking',
      detail: 'Client portal is locked. Inspect live IP & location logs before restoring Active status.',
      priority: 'urgent',
      actionType: 'review_risk',
    };
  }

  if (hasLocationAlert && latestLog && latestLog.reviewStatus !== 'Verified Safe') {
    return {
      badge: 'Location / Risk Alert',
      title: `Verify Location (${latestLog.city || 'Unknown'}) & Device Before Approval`,
      detail:
        latestLog.flags.length > 0
          ? `Triggered: ${latestLog.flags.slice(0, 2).join(', ')}. Confirm with client or mark Safe.`
          : `High risk score (${latestLog.riskScore}/100) recorded from ${latestLog.ipAddress}.`,
      priority: 'urgent',
      actionType: 'review_risk',
    };
  }

  const primaryApp = apps[0];
  if (!primaryApp) {
    if (client.kycStatus !== 'Verified') {
      return {
        badge: 'New User · Verify KYC',
        title: 'Registered Only (No Loan Applied Yet)',
        detail:
          'Step 1: Verify KYC / Call client to confirm salary & create loan file or prompt quick apply.',
        priority: 'action',
        actionType: 'verify_kyc',
      };
    }
    return {
      badge: 'Ready · Pitch Loan',
      title: 'KYC Verified · Awaiting Loan Application',
      detail: 'Create a loan application directly on client’s behalf or send WhatsApp/Email offer.',
      priority: 'action',
      actionType: 'create_loan',
    };
  }

  if (primaryApp.status === 'submitted' || primaryApp.status === 'docs_verified') {
    return {
      badge: 'New Loan Applied',
      title: `Review ${formatINRShort(primaryApp.loanRequest.requestedAmount)} File & Assign Partner`,
      detail: `Applied from ${primaryApp.loanRequest.entrySource || primaryApp.loanRequest.preferredPartner}. Verify docs & move to Underwriting.`,
      priority: 'action',
      actionType: 'open_loan',
    };
  }

  if (primaryApp.status === 'sent_to_partner' || primaryApp.status === 'underwriting') {
    return {
      badge: 'Decision Needed',
      title: `Approve or Reject ${formatINRShort(primaryApp.loanRequest.requestedAmount)} Application`,
      detail: `In ${primaryApp.assignedPartner} underwriting. Issue Sanction Amount/ROI or Rescue NBFC option.`,
      priority: 'urgent',
      actionType: 'open_loan',
    };
  }

  if (primaryApp.status === 'approved') {
    const dc = primaryApp.disbursalChecklist;
    if (dc?.docFeeStatus === 'Under Verification') {
      return {
        badge: 'Verify ₹999 UTR',
        title: `Client Paid ₹999 Fee (UTR: ${dc.docFeeUtr || 'Submitted'})`,
        detail: 'Open loan file right now to verify UTR & unlock e-Sign, Penny-Drop & e-Mandate.',
        priority: 'urgent',
        actionType: 'open_loan',
      };
    }
    if (!dc?.docFeeEnabledByAdmin) {
      return {
        badge: 'Enable ₹999 QR',
        title: 'Loan Approved · Enable ₹999 Documentation Fee Option',
        detail: 'Turn ON the ₹999 QR payment option inside this loan file so the client can pay.',
        priority: 'urgent',
        actionType: 'open_loan',
      };
    }
    if (dc?.processingFeeStatus === 'Under Verification') {
      return {
        badge: 'Verify Final Fee',
        title: 'Verify Processing Fee & Enable Bank Transfer',
        detail: 'Confirm client’s processing fee UTR and mark final NEFT/RTGS Disbursed.',
        priority: 'urgent',
        actionType: 'open_loan',
      };
    }
    return {
      badge: 'Disbursal Pending',
      title: 'Monitor Post-Sanction Steps & Mark Disbursed',
      detail: '₹999 QR enabled. Open file to track KFS e-Sign, Penny-Drop & e-Mandate completion.',
      priority: 'watch',
      actionType: 'open_loan',
    };
  }

  if (primaryApp.status === 'rejected') {
    return {
      badge: 'Rescue Re-Route',
      title: 'Re-Route Declined File to NBFC Partner',
      detail: 'Zero-CIBIL-impact NBFC path (Si Creva / Home Credit / Muthoot) available in Loan Modal.',
      priority: 'action',
      actionType: 'open_loan',
    };
  }

  return {
    badge: 'Completed · Disbursed',
    title: 'Loan Credited to Client Bank Account',
    detail: 'All stages finished cleanly. Monitor EMI repayments or pitch pre-approved top-up.',
    priority: 'done',
    actionType: 'open_loan',
  };
}

function buildQuickWhatsAppLink(intel: ClientIntelligence): string {
  const phone = normalizeIndianWhatsAppNumber(intel.client.phone);
  const firstName = intel.client.firstName || 'Borrower';
  const msg = intel.latestApp
    ? `Namaste ${firstName}, this is Udaan Finance Desk regarding your ${intel.latestApp.loanRequest.loanType} (${intel.latestApp.id}) for ${formatINR(intel.latestApp.loanRequest.requestedAmount)}. Next step: ${intel.recommendation.title}. Reply here for fast processing.`
    : `Namaste ${firstName}, welcome to Udaan Finance (DSA UF-901)! Your profile is registered for ${intel.client.city}. Complete your loan application anytime for fast RBI-partner approval with ₹0 advance cash charge.`;
  return `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(msg)}`;
}

export const AdminClientsPanel: React.FC<AdminClientsPanelProps> = ({
  onCreateLoanForClient,
  onOpenApplication,
  initialClientId,
  onClearInitialClient,
}) => {
  const [clients, setClients] = useState<RegisteredClient[]>(() => getRegisteredClients());
  const [apps, setApps] = useState<LoanApplication[]>(() => getApplications());
  const [logs, setLogs] = useState<LoginSecurityLog[]>(() => getLoginSecurityLogs());
  const [callbacks, setCallbacks] = useState<CallbackRequest[]>(() => getCallbackRequests());

  const [search, setSearch] = useState<string>('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [toast, setToast] = useState<string | null>(null);

  // Selected client for 360 Command Center Modal
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);

  // Fullscreen Document / Aadhaar / PAN / Bank Lightbox State
  const [inspectDocModal, setInspectDocModal] = useState<{
    doc: LightboxDocumentInput;
    appId?: string;
    gateType?: 'selfie' | 'bank';
  } | null>(null);
  const [uploadingSlotKey, setUploadingSlotKey] = useState<string | null>(null);

  // Quick Call Note & Follow-up Reminder State inside 360°
  const [quickNote, setQuickNote] = useState<string>('');
  const [quickFollowUpAt, setQuickFollowUpAt] = useState<string>('');

  // Modal Profile Edit State
  const [editFirstName, setEditFirstName] = useState<string>('');
  const [editLastName, setEditLastName] = useState<string>('');
  const [editCity, setEditCity] = useState<string>('');
  const [editPan, setEditPan] = useState<string>('');
  const [editEmployment, setEditEmployment] = useState<EmploymentOption>('Salaried');
  const [editSalary, setEditSalary] = useState<number>(45000);
  const [editLimit, setEditLimit] = useState<number>(100000);
  const [editKyc, setEditKyc] = useState<RegisteredClient['kycStatus']>('Pending KYC');
  const [editPartner, setEditPartner] = useState<LendingPartnerName | 'Best Match'>('Best Match');
  const [editStatus, setEditStatus] = useState<RegisteredClient['accountStatus']>('Active');
  const [editAdminNote, setEditAdminNote] = useState<string>('');

  // Modal Direct Notification + Email Composer State
  const [msgTitle, setMsgTitle] = useState<string>('');
  const [msgBody, setMsgBody] = useState<string>('');
  const [sendingMsg, setSendingMsg] = useState<boolean>(false);

  // Modal Referral UPI Payout Settlement State
  const [refPayoutUtr, setRefPayoutUtr] = useState<string>('');
  const [refPayoutNote, setRefPayoutNote] = useState<string>('');

  const loadAll = () => {
    setClients(getRegisteredClients());
    setApps(getApplications());
    setLogs(getLoginSecurityLogs());
    setCallbacks(getCallbackRequests());
  };

  useEffect(() => {
    loadAll();
    window.addEventListener('vittriddhi_storage_update', loadAll);
    return () => window.removeEventListener('vittriddhi_storage_update', loadAll);
  }, []);

  useEffect(() => {
    if (initialClientId) {
      setSelectedClientId(initialClientId);
      onClearInitialClient?.();
    }
  }, [initialClientId, onClearInitialClient]);

  const flash = (message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 4000);
  };

  // Build joined intelligence for every registered client
  const clientIntelList = useMemo<ClientIntelligence[]>(() => {
    const now = Date.now();
    const anomalies = scanCrossAccountAnomalies(clients, apps, logs);
    const sortedClients = [...clients].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return sortedClients.map((client) => {
      const cPhone = normalizePhone10(client.phone);
      const cEmail = normalizeEmail(client.email);

      const clientApps = apps
        .filter((a) => {
          const aPhone = normalizePhone10(a.customer?.mobile);
          const aEmail = normalizeEmail(a.customer?.email);
          return (cPhone.length === 10 && aPhone === cPhone) || (Boolean(cEmail) && aEmail === cEmail);
        })
        .sort(
          (a, b) =>
            new Date(b.updatedAt || b.createdAt).getTime() -
            new Date(a.updatedAt || a.createdAt).getTime()
        );

      const clientLogs = logs
        .filter((l) => {
          const lPhone = normalizePhone10(l.phone);
          const lEmail = normalizeEmail(l.email);
          return (
            l.clientId === client.id ||
            (cPhone.length === 10 && lPhone === cPhone) ||
            (Boolean(cEmail) && lEmail === cEmail)
          );
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const clientCallbacks = callbacks.filter((cb) => normalizePhone10(cb.phone) === cPhone);
      const latestLog = clientLogs[0];
      const latestApp = clientApps[0];
      const isNew24h = getIstDateKey(client.createdAt) === getTodayIstKey();

      const highestRiskScore = clientLogs.reduce((max, l) => Math.max(max, l.riskScore || 0), 0);
      const hasFlaggedAnomaly = clientLogs.some(
        (l) =>
          l.reviewStatus !== 'Verified Safe' &&
          (l.riskLevel === 'High Risk' ||
            l.riskLevel === 'Watchlist' ||
            l.flags.some(
              (f) =>
                f.startsWith('CITY_MISMATCH') ||
                f.startsWith('VPN_OR_OUTSIDE_INDIA') ||
                f.startsWith('MULTI_ACCOUNT_DEVICE') ||
                f.startsWith('DUPLICATE_PAN') ||
                f.startsWith('SHARED_IP_RING')
            ))
      );

      const trust = computeCreditTrustScore({
        client,
        app: latestApp,
        logs: clientLogs,
        anomalies,
      });

      const recommendation = computeRecommendation(client, clientApps, latestLog, hasFlaggedAnomaly);

      return {
        client,
        apps: clientApps,
        latestApp,
        logs: clientLogs,
        latestLog,
        callbacks: clientCallbacks,
        isNew24h,
        hasLocationAlert: hasFlaggedAnomaly,
        highestRiskScore,
        trust,
        recommendation,
      };
    });
  }, [clients, apps, logs, callbacks]);

  const selectedIntel = useMemo(
    () => clientIntelList.find((item) => item.client.id === selectedClientId) || null,
    [clientIntelList, selectedClientId]
  );

  // Sync modal edit fields whenever selectedClientId changes
  useEffect(() => {
    if (!selectedIntel) return;
    const c = selectedIntel.client;
    setEditFirstName(c.firstName || '');
    setEditLastName(c.lastName || '');
    setEditCity(c.city || '');
    setEditPan(c.panNumber || '');
    setEditEmployment(c.employmentType || 'Salaried');
    setEditSalary(c.monthlySalary || 35000);
    setEditLimit(c.preApprovedLimit || 0);
    setEditKyc(c.kycStatus || 'Pending KYC');
    setEditPartner(c.preferredPartner || 'Best Match');
    setEditStatus(c.accountStatus || 'Active');
    setEditAdminNote(c.adminNote || '');
    setMsgTitle('');
    setMsgBody('');
    setRefPayoutUtr(c.referralPayoutUtr || '');
    setRefPayoutNote(c.referralPayoutNote || '');
    setQuickNote(c.adminFollowUpNote || '');
    setQuickFollowUpAt(c.adminFollowUpAt || '');
  }, [selectedClientId]);

  const counts = useMemo(() => {
    const new24h = clientIntelList.filter((i) => i.isNew24h).length;
    const hasLoan = clientIntelList.filter((i) => i.apps.length > 0).length;
    const noLoan = clientIntelList.filter((i) => i.apps.length === 0).length;
    const actionNeeded = clientIntelList.filter(
      (i) => i.recommendation.priority === 'urgent' || i.recommendation.priority === 'action'
    ).length;
    const locationAlert = clientIntelList.filter((i) => i.hasLocationAlert).length;
    const suspended = clientIntelList.filter((i) => i.client.accountStatus === 'Suspended').length;
    const referralClaims = clientIntelList.filter(
      (i) => i.client.referralPayoutStatus === 'Requested'
    ).length;
    const verificationPending = clientIntelList.filter((i) => {
      const c = i.client;
      return (
        !c.gpsVerifiedAt ||
        c.gpsStatus === 'Re-verify Requested' ||
        c.gpsStatus === 'Pending' ||
        !c.kycSelfieDataUrl ||
        c.selfieStatus === 'Pending Review' ||
        c.selfieStatus === 'Re-upload Requested' ||
        !c.bankStatementUploadedAt ||
        c.bankStatementStatus === 'Pending Review' ||
        c.bankStatementStatus === 'Re-upload Requested'
      );
    }).length;
    return {
      new24h,
      hasLoan,
      noLoan,
      actionNeeded,
      locationAlert,
      suspended,
      referralClaims,
      verificationPending,
    };
  }, [clientIntelList]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clientIntelList.filter((intel) => {
      if (filterMode === 'new_24h' && !intel.isNew24h) return false;
      if (filterMode === 'no_loan' && intel.apps.length > 0) return false;
      if (filterMode === 'has_loan' && intel.apps.length === 0) return false;
      if (
        filterMode === 'action_needed' &&
        intel.recommendation.priority !== 'urgent' &&
        intel.recommendation.priority !== 'action'
      ) {
        return false;
      }
      if (filterMode === 'verification_pending') {
        const c = intel.client;
        const needsCheck =
          !c.gpsVerifiedAt ||
          c.gpsStatus === 'Re-verify Requested' ||
          c.gpsStatus === 'Pending' ||
          !c.kycSelfieDataUrl ||
          c.selfieStatus === 'Pending Review' ||
          c.selfieStatus === 'Re-upload Requested' ||
          !c.bankStatementUploadedAt ||
          c.bankStatementStatus === 'Pending Review' ||
          c.bankStatementStatus === 'Re-upload Requested';
        if (!needsCheck) return false;
      }
      if (filterMode === 'referral_claims' && intel.client.referralPayoutStatus !== 'Requested') {
        return false;
      }
      if (filterMode === 'location_alert' && !intel.hasLocationAlert) return false;
      if (filterMode === 'suspended' && intel.client.accountStatus !== 'Suspended') return false;

      if (!q) return true;

      const c = intel.client;
      const appText = intel.apps
        .map(
          (a) =>
            `${a.id} ${a.loanRequest.loanType} ${a.loanRequest.entrySource || ''} ${a.assignedPartner} ${a.loanRequest.requestedAmount}`
        )
        .join(' ');
      const logText = intel.logs
        .map(
          (l) =>
            `${l.ipAddress} ${l.city} ${l.region} ${l.country} ${l.isp} ${l.simCarrier || ''} ${l.asn || ''} ${l.connectionType || ''} ${l.deviceId} ${l.osBrowser}`
        )
        .join(' ');

      const haystack = `${c.id} ${c.firstName} ${c.lastName} ${c.email} ${c.phone} ${c.city} ${c.panNumber || ''} ${appText} ${logText}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [clientIntelList, filterMode, search]);

  const handleQuickToggleKyc = (c: RegisteredClient) => {
    const nextStatus: RegisteredClient['kycStatus'] =
      c.kycStatus === 'Verified' ? 'Reviewing' : 'Verified';
    updateRegisteredClient(c.id, {
      kycStatus: nextStatus,
      adminNote:
        nextStatus === 'Verified'
          ? 'Profile & PAN KYC verified & locked by Admin (client edit disabled).'
          : 'Profile & PAN edit unlocked by Admin for client re-submission.',
    });
    if (selectedClientId === c.id) {
      setEditKyc(nextStatus);
    }
    loadAll();
    flash(
      nextStatus === 'Verified'
        ? `${c.firstName} ${c.lastName} Profile & PAN KYC Verified & Locked 🔒!`
        : `Unlocked Profile & PAN editing for ${c.firstName} ${c.lastName} — client can now update details.`
    );
  };

  const handleReviewGps = (
    c: RegisteredClient,
    status: 'Verified' | 'Re-verify Requested'
  ) => {
    updateRegisteredClient(c.id, {
      gpsStatus: status,
      adminNote:
        status === 'Verified'
          ? `GPS Location (${c.gpsVerifiedCity || c.city}) verified & locked by Admin.`
          : `Admin enabled GPS re-verification for client.`,
    });
    loadAll();
    flash(
      status === 'Verified'
        ? `GPS location Verified & Locked 🔒 for ${c.firstName} ${c.lastName}.`
        : `Enabled GPS re-verification for ${c.firstName} ${c.lastName}.`
    );
  };

  const handleReviewSelfie = (
    intel: ClientIntelligence,
    status: 'Verified' | 'Re-upload Requested'
  ) => {
    const c = intel.client;
    updateRegisteredClient(c.id, {
      selfieStatus: status,
      adminNote:
        status === 'Verified'
          ? `Live Camera Selfie verified & locked by Admin.`
          : `Admin enabled Live Selfie re-upload for client.`,
    });
    intel.apps.forEach((app) => {
      const hasSelfieDoc = app.documents?.some((d) =>
        `${d.name} ${d.fileName}`.toLowerCase().includes('selfie') ||
        `${d.name} ${d.fileName}`.toLowerCase().includes('liveness')
      );
      if (hasSelfieDoc) {
        updateApplication(app.id, {
          documents: app.documents.map((d) =>
            `${d.name} ${d.fileName}`.toLowerCase().includes('selfie') ||
            `${d.name} ${d.fileName}`.toLowerCase().includes('liveness')
              ? {
                  ...d,
                  status,
                  reviewNote:
                    status === 'Verified'
                      ? 'Verified & Locked by Admin'
                      : 'Re-upload enabled by Admin',
                }
              : d
          ),
        });
      }
    });
    loadAll();
    flash(
      status === 'Verified'
        ? `Live Selfie Verified & Locked 🔒 for ${c.firstName} ${c.lastName}.`
        : `Enabled Live Selfie re-upload for ${c.firstName} ${c.lastName}.`
    );
  };

  const handleReviewBankStatement = (
    intel: ClientIntelligence,
    status: 'Verified' | 'Re-upload Requested'
  ) => {
    const c = intel.client;
    updateRegisteredClient(c.id, {
      bankStatementStatus: status,
      adminNote:
        status === 'Verified'
          ? `Bank Statement (${c.bankStatementFileName || 'PDF'}) verified & locked by Admin.`
          : `Admin enabled Bank Statement PDF re-upload for client.`,
    });
    intel.apps.forEach((app) => {
      const hasBankDoc = app.documents?.some((d) => d.category === 'Banking');
      if (hasBankDoc) {
        updateApplication(app.id, {
          documents: app.documents.map((d) =>
            d.category === 'Banking'
              ? {
                  ...d,
                  status,
                  reviewNote:
                    status === 'Verified'
                      ? 'Verified & Locked by Admin'
                      : 'Re-upload enabled by Admin',
                }
              : d
          ),
        });
      }
    });
    loadAll();
    flash(
      status === 'Verified'
        ? `Bank Statement PDF Verified & Locked 🔒 for ${c.firstName} ${c.lastName}!`
        : `Enabled Bank Statement PDF re-upload for ${c.firstName} ${c.lastName}.`
    );
  };

  const handleAdminUploadForClient = async (
    intel: ClientIntelligence,
    params: {
      file: File;
      slotKey: string;
      docName: string;
      category: DocumentItem['category'];
      existingDocId?: string;
      appId?: string;
      markVerified?: boolean;
      reviewNote?: string;
    }
  ) => {
    setUploadingSlotKey(params.slotKey);
    try {
      const targetApp = params.appId
        ? intel.apps.find((a) => a.id === params.appId) || intel.latestApp
        : intel.latestApp;
      const result = await adminUploadClientDocument({
        file: params.file,
        docName: params.docName,
        category: params.category,
        markVerified: params.markVerified ?? true,
        reviewNote: params.reviewNote,
        existingDocId: params.existingDocId,
        client: intel.client,
        targetApp,
        linkedApps: intel.apps,
      });
      loadAll();
      flash(
        result.skippedReason
          ? `✓ ${result.savedDoc.name} saved (${result.skippedReason})`
          : `✓ ${result.savedDoc.name} uploaded & synced to ${intel.client.firstName} ${intel.client.lastName}!`
      );
    } finally {
      setUploadingSlotKey(null);
    }
  };

  const handleVerifyAllDocsAndKyc = (intel: ClientIntelligence) => {
    const c = intel.client;
    const lockNote = 'Batch verified & locked by Admin';

    intel.apps.forEach((app) => {
      const nextDocs = (app.documents || []).map((doc) =>
        doc.status !== 'Not Uploaded'
          ? {
              ...doc,
              status: 'Verified' as const,
              reviewNote: doc.reviewNote || lockNote,
            }
          : doc
      );
      updateApplication(app.id, { documents: nextDocs });
    });

    const nextClientDocs = (c.kycDocuments || []).map((doc) =>
      doc.status !== 'Not Uploaded'
        ? {
            ...doc,
            status: 'Verified' as const,
            reviewNote: doc.reviewNote || lockNote,
          }
        : doc
    );

    updateRegisteredClient(c.id, {
      kycStatus: 'Verified',
      ...(nextClientDocs.length > 0 ? { kycDocuments: nextClientDocs } : {}),
      ...(c.kycSelfieDataUrl || c.kycSelfieCapturedAt ? { selfieStatus: 'Verified' } : {}),
      ...(c.bankStatementFileDataUrl || c.bankStatementUploadedAt
        ? { bankStatementStatus: 'Verified' }
        : {}),
      ...(c.gpsVerifiedCity || c.gpsStatus === 'Re-verify Requested'
        ? { gpsStatus: 'Verified' }
        : {}),
      adminNote: 'All uploaded KYC docs, selfie, bank PDF & profile verified & locked in 1 click.',
    });

    if (selectedClientId === c.id) {
      setEditKyc('Verified');
    }
    loadAll();
    flash(
      `✓ All uploaded docs, Selfie, Bank Stmt & KYC Verified & Locked 🔒 for ${c.firstName} ${c.lastName}!`
    );
  };

  const handleToggleAppDocFee = (app: LoanApplication, enable: boolean) => {
    const dc = app.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const nowIso = new Date().toISOString();
    const feeAmt = dc.docFeeAmount || getAppConfig().documentationFeeAmount || 999;
    const updated = updateApplication(app.id, {
      disbursalChecklist: {
        ...dc,
        docFeeEnabledByAdmin: enable,
        docFeeEnabledAt: enable ? nowIso : undefined,
        docFeeAmount: feeAmt,
        docFeeStatus: dc.docFeeStatus || 'Pending Payment',
      },
      timeline: [
        {
          id: `tl-${Date.now()}`,
          timestamp: nowIso,
          title: enable
            ? `₹${feeAmt} Documentation Fee Option Enabled ✓`
            : `₹${feeAmt} Documentation Fee Option Hidden by Admin`,
          description: enable
            ? `Admin enabled the ₹${feeAmt} Company QR payment screen inside customer's portal.`
            : `Admin hid the ₹${feeAmt} payment screen for this file.`,
          actor: 'Udaan Finance Accounts Desk',
          stage: app.status,
          isClientVisible: enable,
        },
        ...app.timeline,
      ],
    });
    if (updated && enable) {
      const notif = buildNotificationForApplication(
        updated,
        `Action Ready: Pay ₹${feeAmt} Company QR Fee (${updated.id})`,
        `Admin has enabled the ₹${feeAmt} Company QR payment desk for your loan file ${updated.id}. Open your Udaan portal to scan QR or upload payment screenshot.`,
        'Udaan Finance Accounts Desk'
      );
      addClientNotification(notif);
    }
    loadAll();
    flash(
      enable
        ? `₹${feeAmt} Company QR Pay Option ENABLED for ${app.customer.fullName} (${app.id})!`
        : `₹${feeAmt} QR Pay Option hidden on ${app.id}.`
    );
  };

  const handleDocFeeVerifyAction = (app: LoanApplication, action: 'verify' | 'reset') => {
    const dc = app.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const nowIso = new Date().toISOString();
    const feeAmt = dc.docFeeAmount || getAppConfig().documentationFeeAmount || 999;
    const utrNote = dc.docFeeUtr ? ` (UTR: ${dc.docFeeUtr})` : '';

    if (action === 'verify') {
      const updated = updateApplication(app.id, {
        disbursalChecklist: {
          ...dc,
          docFeeEnabledByAdmin: true,
          docFeeAmount: feeAmt,
          docFeeStatus: 'Verified Paid',
          docFeeVerifiedAt: nowIso,
          docFeeAdminRemark: undefined,
        },
        timeline: [
          {
            id: `tl-${Date.now()}`,
            timestamp: nowIso,
            title: `₹${feeAmt} Documentation Fee Verified Paid`,
            description: `Admin accounts desk confirmed ₹${feeAmt} payment${utrNote}.`,
            actor: 'Udaan Finance Accounts Desk',
            stage: app.status,
            isClientVisible: true,
          },
          ...app.timeline,
        ],
      });
      if (updated) {
        const notif = buildNotificationForApplication(
          updated,
          `₹${feeAmt} Documentation Fee Verified ✓ (${updated.id})`,
          `Your ₹${feeAmt} documentation fee payment${utrNote} is confirmed by Udaan Finance.`,
          'Udaan Finance Accounts Desk'
        );
        addClientNotification(notif);
      }
      flash(`✓ Verified ₹${feeAmt} Fee Paid on ${app.id}!`);
    } else {
      updateApplication(app.id, {
        disbursalChecklist: {
          ...dc,
          docFeeEnabledByAdmin: true,
          docFeeAmount: feeAmt,
          docFeeStatus: 'Pending Payment',
          docFeeAdminRemark: `Please upload a clear ₹${feeAmt} payment screenshot or valid UTR.`,
        },
      });
      flash(`Reset ₹${feeAmt} status to Pending Payment on ${app.id}.`);
    }
    loadAll();
  };

  const handleToggleClientRepayment = (intel: ClientIntelligence, enable: boolean) => {
    const c = intel.client;
    const nowIso = new Date().toISOString();
    updateRegisteredClient(c.id, {
      repaymentEnabledByAdmin: enable,
      adminNote: enable
        ? `Client Repayment (Repay Now & EMI Schedule) enabled by Admin.`
        : `Client Repayment option hidden by Admin.`,
    });
    intel.apps.forEach((app) => {
      const existingChecklist = app.disbursalChecklist || {
        pennyDropVerified: false,
        eMandateStatus: 'Not Started' as const,
      };
      updateApplication(app.id, {
        disbursalChecklist: {
          ...existingChecklist,
          repaymentEnabledByAdmin: enable,
          repaymentEnabledAt: enable ? nowIso : undefined,
        },
      });
    });
    loadAll();
    flash(
      enable
        ? `Repayment (Repay Now) ENABLED for ${c.firstName} ${c.lastName} across client portal!`
        : `Repayment (Repay Now) HIDDEN for ${c.firstName} ${c.lastName}.`
    );
  };

  const handleToggleClientCibil = (intel: ClientIntelligence, enable: boolean) => {
    const c = intel.client;
    updateRegisteredClient(c.id, {
      cibilEnabledByAdmin: enable,
      adminNote: enable
        ? `CIBIL Score & Bureau Report ENABLED by Admin.`
        : `CIBIL option hidden by Admin.`,
    });
    loadAll();
    flash(
      enable
        ? `CIBIL Option ENABLED for ${c.firstName} ${c.lastName}! They can now view CIBIL tools.`
        : `CIBIL Option HIDDEN for ${c.firstName} ${c.lastName}.`
    );
  };

  const handleSaveClientProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIntel) return;
    updateRegisteredClient(selectedIntel.client.id, {
      firstName: editFirstName.trim() || 'Client',
      lastName: editLastName.trim(),
      city: editCity.trim() || 'India',
      panNumber: editPan.trim().toUpperCase(),
      employmentType: editEmployment,
      monthlySalary: Math.max(0, Number(editSalary) || 0),
      preApprovedLimit: Math.max(0, Number(editLimit) || 0),
      kycStatus: editKyc,
      preferredPartner: editPartner,
      accountStatus: editStatus,
      adminNote: editAdminNote.trim(),
    });
    loadAll();
    flash(`Saved 360° profile updates & pre-approved limit for ${editFirstName} ${editLastName}.`);
  };

  const handleFreezeOrRestoreClient = async (intel: ClientIntelligence, freeze: boolean) => {
    updateRegisteredClient(intel.client.id, {
      accountStatus: freeze ? 'Suspended' : 'Active',
      adminNote: freeze
        ? `Account + IP + Device + Website/App blocked from Admin Clients Desk (${intel.latestLog?.city || intel.client.city}).`
        : `Account & IP/Device access restored Active by Admin Desk.`,
    });
    if (intel.latestLog) {
      updateLoginSecurityLog(intel.latestLog.id, {
        reviewStatus: freeze ? 'Blocked' : 'Verified Safe',
      });
    }
    try {
      if (freeze) {
        const res = await adminBlockEntityApi({
          clientId: intel.client.id,
          clientName: `${intel.client.firstName} ${intel.client.lastName}`.trim(),
          phone: intel.client.phone,
          email: intel.client.email,
          panNumber: intel.client.panNumber,
          ipAddress: intel.latestLog?.ipAddress,
          deviceId: intel.latestLog?.deviceId,
          blockWebsite: true,
          blockLogin: true,
          blockLoanApply: true,
          reason: `Blocked by Admin from Clients 360° Desk (${intel.latestLog?.city || intel.client.city}).`,
        });
        await syncWithServerPortalState({ isAdmin: true });
        loadAll();
        flash(
          res.skippedSelfIpWarning
            ? `Blocked ${intel.client.firstName} ${intel.client.lastName}'s Account/Device/App (${res.skippedSelfIpWarning}).`
            : `Blocked ${intel.client.firstName} ${intel.client.lastName} across IP + Device + Website & App!`
        );
      } else {
        await adminUnblockEntityApi({
          clientId: intel.client.id,
          phone: intel.client.phone,
          email: intel.client.email,
          restoreAccount: true,
        });
        await syncWithServerPortalState({ isAdmin: true });
        loadAll();
        flash(
          `Unblocked all rules & restored Active Website/App access for ${intel.client.firstName} ${intel.client.lastName}.`
        );
      }
    } catch {
      loadAll();
      flash(
        freeze
          ? `Frozen ${intel.client.firstName} ${intel.client.lastName}'s portal access locally.`
          : `Restored Active access for ${intel.client.firstName} ${intel.client.lastName}.`
      );
    }
  };

  const handleSendDirectAlertAndEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIntel) return;
    const c = selectedIntel.client;
    if (!msgTitle.trim() || !msgBody.trim()) return;

    setSendingMsg(true);
    try {
      const cms = getWebsiteConfig();
      const targetAppId = selectedIntel.latestApp?.id || c.id;
      const partnerName: ClientNotification['partnerName'] =
        selectedIntel.latestApp?.assignedPartner &&
        selectedIntel.latestApp.assignedPartner !== 'Unassigned'
          ? selectedIntel.latestApp.assignedPartner
          : 'Udaan Finance Desk';

      const notif: ClientNotification = {
        id: `NTF-ADM-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`,
        ownerUid: c.ownerUid,
        applicationId: targetAppId,
        clientName: `${c.firstName} ${c.lastName}`.trim(),
        clientEmail: c.email,
        clientPhone: c.phone,
        partnerName,
        title: msgTitle.trim(),
        message: msgBody.trim(),
        emailSubject: `[UDAAN FINANCE] ${msgTitle.trim()} (${targetAppId})`,
        emailHighlights: [
          `Client Profile: ${c.firstName} ${c.lastName} (+91 ${c.phone})`,
          `Registered City: ${c.city} · Live IP City: ${selectedIntel.latestLog?.city || 'Checked'}`,
          selectedIntel.latestApp
            ? `Linked Loan File: ${selectedIntel.latestApp.id} (${formatINR(selectedIntel.latestApp.loanRequest.requestedAmount)})`
            : `Pre-Approved Limit Cap: ${formatINR(c.preApprovedLimit)}`,
          `Helpline: ${cms.helplinePhone} · Zero Advance Cash Policy`,
        ],
        channel: 'Portal + Official Email + SMS',
        stage: selectedIntel.latestApp?.status || 'submitted',
        createdAt: new Date().toISOString(),
        isRead: false,
        sentBy: 'Udaan Finance Admin Control Desk (UF-901)',
        hasPdfAttachment: false,
      };

      addClientNotification(notif);

      if (c.email && c.email.includes('@')) {
        await sendTransactionalEmailApi({
          toEmail: c.email,
          toName: `${c.firstName} ${c.lastName}`.trim(),
          subject: notif.emailSubject,
          textBody: `Dear ${c.firstName},\n\n${msgBody.trim()}\n\nReference: ${targetAppId}\nUdaan Finance Advisory Services (DSA UF-901)`,
          htmlBody: buildPremiumBankingEmailHtml(notif, selectedIntel.latestApp || undefined),
          applicationId: targetAppId,
        });
      }

      setMsgTitle('');
      setMsgBody('');
      loadAll();
      flash(`Notification pushed to Client App & emailed to ${c.email || c.phone}!`);
    } finally {
      setSendingMsg(false);
    }
  };

  const handleOpenLoan = (app: LoanApplication) => {
    if (onOpenApplication) {
      setSelectedClientId(null);
      onOpenApplication(app);
    }
  };

  const priorityStyle = (p: NextAdminRecommendation['priority']) => {
    if (p === 'urgent') {
      return 'bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200 border-rose-300 dark:border-rose-800';
    }
    if (p === 'action') {
      return 'bg-amber-50 dark:bg-amber-950/40 text-amber-950 dark:text-amber-200 border-amber-300 dark:border-amber-700';
    }
    if (p === 'watch') {
      return 'bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-800';
    }
    return 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800';
  };

  return (
    <div className="space-y-5">
      {/* 4 Live Client Intelligence KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
            Registered Users
          </span>
          <div className="flex items-baseline justify-between gap-2">
            <strong className="text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums">
              {clientIntelList.length}
            </strong>
            <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold border border-emerald-200 dark:border-emerald-800">
              +{counts.new24h} New (24h)
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
            Loan Applied vs Fresh
          </span>
          <div className="flex items-baseline justify-between gap-2">
            <strong className="text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums">
              {counts.hasLoan} Applied
            </strong>
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
              {counts.noLoan} No Loan Yet
            </span>
          </div>
        </div>

        <div className="bg-amber-50/70 dark:bg-amber-950/30 p-4 rounded-2xl border border-amber-300 dark:border-amber-700 shadow-xs space-y-1">
          <span className="text-[11px] font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wider block">
            Admin Actions Pending
          </span>
          <div className="flex items-baseline justify-between gap-2">
            <strong className="text-2xl font-black font-mono text-amber-950 dark:text-amber-300 tabular-nums">
              {counts.actionNeeded}
            </strong>
            <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300/90">
              KYC / Decide / ₹999
            </span>
          </div>
        </div>

        <div className="bg-rose-50/60 dark:bg-rose-950/30 p-4 rounded-2xl border border-rose-200 dark:border-rose-800 shadow-xs space-y-1">
          <span className="text-[11px] font-bold text-rose-800 dark:text-rose-300 uppercase tracking-wider block">
            Live Location / Risk Alerts
          </span>
          <div className="flex items-baseline justify-between gap-2">
            <strong className="text-2xl font-black font-mono text-rose-700 dark:text-rose-400 tabular-nums">
              {counts.locationAlert}
            </strong>
            <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
              {counts.suspended} Frozen
            </span>
          </div>
        </div>
      </div>

      {/* Visual New User Funnel + SIM / Telecom Carrier & City Concentration Strip */}
      {(() => {
        const total = clientIntelList.length;
        const kycVerifiedCount = clientIntelList.filter((i) => i.client.kycStatus === 'Verified').length;
        const appliedCount = counts.hasLoan;
        const sanctionedCount = clientIntelList.filter((i) =>
          i.apps.some((a) => a.status === 'approved' || a.status === 'disbursed')
        ).length;

        const carrierMap = new Map<string, number>();
        clientIntelList.forEach((i) => {
          const rawCarrier = i.latestLog?.simCarrier || i.latestLog?.isp;
          if (!rawCarrier) {
            carrierMap.set('Pending Telemetry', (carrierMap.get('Pending Telemetry') || 0) + 1);
            return;
          }
          const lower = rawCarrier.toLowerCase();
          const bucket = lower.includes('jiofiber')
            ? 'JioFiber'
            : lower.includes('jio')
            ? 'Reliance Jio'
            : lower.includes('airtel xstream')
            ? 'Airtel Xstream'
            : lower.includes('airtel')
            ? 'Bharti Airtel'
            : lower.includes('vi') || lower.includes('vodafone') || lower.includes('idea')
            ? 'Vi (Vodafone Idea)'
            : lower.includes('bsnl') || lower.includes('mtnl')
            ? 'BSNL / MTNL'
            : rawCarrier.split('(')[0].trim().slice(0, 22) || 'Broadband ISP';
          carrierMap.set(bucket, (carrierMap.get(bucket) || 0) + 1);
        });
        const topCarriers = Array.from(carrierMap.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5);
        const maxCarrierCount = Math.max(1, ...topCarriers.map((c) => c[1]));

        const funnelSteps = [
          { label: 'Registered', count: total, color: 'bg-slate-900 dark:bg-slate-200' },
          { label: 'KYC Verified', count: kycVerifiedCount, color: 'bg-amber-500' },
          { label: 'Loan Applied', count: appliedCount, color: 'bg-sky-600' },
          { label: 'Sanctioned', count: sanctionedCount, color: 'bg-emerald-600' },
        ];

        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Onboarding & Conversion Funnel Graph */}
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>New User Conversion Funnel</span>
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Signup → KYC → Applied → Approved
                </span>
              </div>
              <div className="space-y-2">
                {funnelSteps.map((step) => {
                  const pct = total > 0 ? Math.round((step.count / total) * 100) : 0;
                  return (
                    <div key={step.label} className="space-y-1 text-[11px]">
                      <div className="flex items-center justify-between font-mono">
                        <span className="font-semibold text-slate-700 dark:text-slate-300 font-sans">
                          {step.label}
                        </span>
                        <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                          {step.count} users ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${step.color}`}
                          style={{ width: `${Math.max(step.count > 0 ? 6 : 0, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Detected SIM / Telecom Carrier & Network Graph */}
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Radio className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>User SIM / Telecom Carrier &amp; ISP Mix</span>
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                  IP ASN + Network API
                </span>
              </div>
              {topCarriers.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">
                  No client telemetry recorded yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {topCarriers.map(([carrierName, count]) => {
                    const barPct = Math.round((count / maxCarrierCount) * 100);
                    return (
                      <button
                        key={carrierName}
                        type="button"
                        onClick={() =>
                          setSearch(
                            carrierName === 'Pending Telemetry' ? '' : carrierName.split(' ')[0]
                          )
                        }
                        className="w-full text-left space-y-1 text-[11px] group"
                      >
                        <div className="flex items-center justify-between font-mono">
                          <span className="font-semibold text-slate-800 dark:text-slate-200 font-sans group-hover:text-amber-600 dark:group-hover:text-amber-400 truncate">
                            {carrierName}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                            {count} user{count > 1 ? 's' : ''}
                          </span>
                        </div>
                        <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-500 transition-all"
                            style={{ width: `${Math.max(8, barPct)}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Main Client CRM Command Container */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Client 360° Command Desk — New Signups, Loan Source, Live Location &amp; Next Action</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              See every registered user clearly: their signup details, exact loan amount &amp; source (where they applied), live IP/GPS location, and exact next action for Admin.
            </p>
          </div>

          <div className="relative w-full lg:w-80">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, email, city, IP, loan ID..."
              className="w-full min-h-[40px] pl-8 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400"
            />
          </div>
        </div>

        {/* Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: `All Users (${clientIntelList.length})` },
            { id: 'new_24h', label: `New Today (Aaj · ${counts.new24h})` },
            { id: 'verification_pending', label: `GPS/Selfie/Bank Review (${counts.verificationPending})` },
            { id: 'referral_claims', label: `Referral Claims (${counts.referralClaims})` },
            { id: 'action_needed', label: `Action Needed (${counts.actionNeeded})` },
            { id: 'has_loan', label: `Loan Applied (${counts.hasLoan})` },
            { id: 'no_loan', label: `No Loan Yet (${counts.noLoan})` },
            { id: 'location_alert', label: `Location / Risk Alerts (${counts.locationAlert})` },
            { id: 'suspended', label: `Frozen (${counts.suspended})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id as FilterMode)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors border ${
                filterMode === tab.id
                  ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 border-slate-900 dark:border-amber-400'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {toast && (
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 rounded-xl text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* Desktop Command Table */}
        <div className="hidden lg:block overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-amber-50/90 dark:bg-slate-800 text-slate-900 dark:text-slate-200 font-bold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="p-3">Registered User &amp; Profile</th>
                <th className="p-3">Live Access Location &amp; Device</th>
                <th className="p-3">Loan Applied &amp; Applied From</th>
                <th className="p-3">What To Do (Hame Kya Karna Hai)</th>
                <th className="p-3 text-right">Admin Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-10 text-center text-slate-400">
                    No users match the selected filter or search query.
                  </td>
                </tr>
              ) : (
                filteredList.map((intel) => {
                  const { client, latestApp, apps: userApps, latestLog, isNew24h, hasLocationAlert, recommendation } = intel;
                  const appStatusMeta = latestApp ? getStatusMeta(latestApp.status) : null;
                  const mapsUrl =
                    latestLog?.latitude !== undefined && latestLog?.longitude !== undefined
                      ? `https://www.google.com/maps?q=${latestLog.latitude},${latestLog.longitude}`
                      : null;

                  return (
                    <tr
                      key={client.id}
                      className="hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors align-top"
                    >
                      {/* 1. User Profile */}
                      <td className="p-3.5 space-y-1 min-w-[230px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="text-sm font-extrabold text-slate-900 dark:text-white">
                            {client.firstName} {client.lastName}
                          </strong>
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-black ${
                              intel.trust.tone === 'emerald'
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                : intel.trust.tone === 'amber'
                                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                : 'bg-rose-600 text-white'
                            }`}
                          >
                            Trust {intel.trust.trustScore}/100
                          </span>
                          {isNew24h && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-black uppercase tracking-wider">
                              NEW
                            </span>
                          )}
                          {client.referralPayoutStatus === 'Requested' && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black uppercase">
                              UPI CLAIM
                            </span>
                          )}
                          {client.accountStatus === 'Suspended' && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black uppercase">
                              FROZEN
                            </span>
                          )}
                        </div>

                        <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono flex items-center gap-1.5">
                          <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>+91 {client.phone}</span>
                          <span>·</span>
                          <span className="font-sans font-semibold text-slate-800 dark:text-slate-200">
                            {client.city || 'City Pending'}
                            {client.pincode ? ` (${client.pincode})` : ''}
                          </span>
                        </div>

                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate max-w-[240px]">
                          <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{client.email}</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px] font-mono">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            PAN: {client.panNumber || 'Not Linked'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {formatINR(client.monthlySalary)}/mo · {client.employmentType}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]">
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold border inline-flex items-center gap-0.5 ${
                              client.kycStatus === 'Verified'
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                            }`}
                          >
                            {client.kycStatus === 'Verified' && <Lock className="w-2.5 h-2.5" />}
                            <span>{client.kycStatus}</span>
                          </span>
                          {(client.profileCompleted === false || !client.panNumber?.trim() || !client.city?.trim()) && (
                            <span className="px-1.5 py-0.5 rounded font-bold border bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800">
                              Profile Pending
                            </span>
                          )}
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono font-bold ${
                              client.gpsStatus === 'Verified'
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                : client.gpsStatus === 'Re-verify Requested'
                                ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                                : client.gpsVerifiedAt
                                ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                            }`}
                          >
                            GPS{' '}
                            {client.gpsStatus === 'Verified'
                              ? '🔒'
                              : client.gpsStatus === 'Re-verify Requested'
                              ? 'Re-verify'
                              : client.gpsVerifiedAt
                              ? '✓'
                              : '—'}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono font-bold ${
                              client.selfieStatus === 'Verified'
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                : client.selfieStatus === 'Re-upload Requested'
                                ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                                : client.kycSelfieDataUrl
                                ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                            }`}
                          >
                            Selfie{' '}
                            {client.selfieStatus === 'Verified'
                              ? '🔒'
                              : client.selfieStatus === 'Re-upload Requested'
                              ? 'Re-upload'
                              : client.kycSelfieDataUrl
                              ? '✓'
                              : '—'}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono font-bold ${
                              client.bankStatementStatus === 'Verified'
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                : client.bankStatementStatus === 'Re-upload Requested'
                                ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                                : client.bankStatementUploadedAt
                                ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                            }`}
                          >
                            Bank PDF{' '}
                            {client.bankStatementStatus === 'Verified'
                              ? '🔒'
                              : client.bankStatementStatus === 'Re-upload Requested'
                              ? 'Re-upload'
                              : client.bankStatementUploadedAt
                              ? 'New'
                              : '—'}
                          </span>
                          <span className="text-slate-400 font-mono">
                            Joined {formatDateOnly(client.createdAt)}
                          </span>
                        </div>
                      </td>

                      {/* 2. Live Location, IP, SIM & Device */}
                      <td className="p-3.5 space-y-1.5 min-w-[250px]">
                        {latestLog ? (
                          <>
                            <div className="flex items-center gap-1.5">
                              <MapPin
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  hasLocationAlert ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              />
                              <strong className="text-slate-900 dark:text-white">
                                {latestLog.city}
                                {latestLog.region ? `, ${latestLog.region}` : ''} · {latestLog.country}
                              </strong>
                            </div>

                            <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                              <Wifi className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
                              <span className="truncate max-w-[220px]">
                                IP: {latestLog.ipAddress}
                                {latestLog.asn ? ` · ${latestLog.asn}` : ''}
                              </span>
                            </div>

                            <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                              <Radio className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span className="truncate max-w-[220px]">
                                SIM/ISP: {latestLog.simCarrier || latestLog.isp}
                                {latestLog.connectionType ? ` · ${latestLog.connectionType}` : ''}
                              </span>
                            </div>

                            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                              <Smartphone className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                              <span className="truncate max-w-[220px]">
                                {latestLog.deviceType} · {latestLog.osBrowser}
                                {latestLog.effectiveNetwork && latestLog.effectiveNetwork !== 'Standard'
                                  ? ` · ${latestLog.effectiveNetwork}`
                                  : ''}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                              <span
                                className={`px-1.5 py-0.5 rounded font-bold ${
                                  hasLocationAlert
                                    ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300'
                                    : 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                                }`}
                              >
                                {hasLocationAlert
                                  ? `⚠ Alert (Risk ${latestLog.riskScore}/100)`
                                  : `Safe (${latestLog.locationSource})`}
                              </span>
                              {mapsUrl && (
                                <a
                                  href={mapsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 font-semibold inline-flex items-center gap-0.5 hover:underline"
                                >
                                  <span>Map Pin</span>
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              )}
                            </div>
                          </>
                        ) : (
                          <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
                            Declared City: <strong className="text-slate-700 dark:text-slate-200">{client.city}</strong>
                            <span className="block text-[10px] mt-0.5">
                              Live IP, SIM carrier &amp; GPS captures on next login or loan apply.
                            </span>
                          </div>
                        )}
                      </td>

                      {/* 3. Loan Applied & Applied From */}
                      <td className="p-3.5 space-y-1.5 min-w-[220px]">
                        {latestApp ? (
                          <>
                            <div className="flex items-center justify-between gap-2">
                              <strong className="font-mono text-sm font-black text-slate-900 dark:text-white tabular-nums">
                                {formatINR(
                                  latestApp.sanctionDetails?.sanctionedAmount ||
                                    latestApp.loanRequest.requestedAmount
                                )}
                              </strong>
                              {appStatusMeta && (
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${appStatusMeta.badgeBg}`}>
                                  {appStatusMeta.label}
                                </span>
                              )}
                            </div>

                            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                              {latestApp.loanRequest.loanType} · {latestApp.id}
                              {userApps.length > 1 && (
                                <span className="ml-1 text-[10px] text-amber-700 dark:text-amber-400 font-bold">
                                  (+{userApps.length - 1} more)
                                </span>
                              )}
                            </div>

                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold">
                              <Compass className="w-3 h-3 shrink-0" />
                              <span>
                                From: {latestApp.loanRequest.entrySource || latestApp.loanRequest.preferredPartner || 'Portal'}
                              </span>
                            </div>

                            <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                              Partner: <strong className="text-slate-700 dark:text-slate-200">{latestApp.assignedPartner}</strong>
                              {(latestApp.status === 'approved' || latestApp.status === 'disbursed') && (
                                <span className="block text-[10px] mt-0.5">
                                  e-Mandate:{' '}
                                  <strong
                                    className={
                                      latestApp.disbursalChecklist?.eMandateStatus === 'Verified Active'
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : latestApp.disbursalChecklist?.eMandateStatus === 'Bounced'
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : 'text-amber-700 dark:text-amber-300'
                                    }
                                  >
                                    {latestApp.disbursalChecklist?.eMandateStatus || 'Not Started'}
                                  </strong>
                                </span>
                              )}
                              {latestApp.status !== 'rejected' && latestApp.status !== 'disbursed' && (
                                <span className="block text-[10px] mt-0.5">
                                  ₹999 QR:{' '}
                                  <strong className="text-amber-700 dark:text-amber-300">
                                    {latestApp.disbursalChecklist?.docFeeStatus ||
                                      (latestApp.disbursalChecklist?.docFeeEnabledByAdmin
                                        ? 'Enabled (Unpaid)'
                                        : 'Disabled')}
                                  </strong>
                                </span>
                              )}
                            </div>
                          </>
                        ) : (
                          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 space-y-1">
                            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block">
                              No Loan Applied Yet
                            </span>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-mono">
                              My Profile Cap: {formatINR(client.preApprovedLimit)}
                            </span>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                              Pref: {client.preferredPartner}
                            </span>
                          </div>
                        )}
                      </td>

                      {/* 4. Hame Kya Karna Hai (Admin Playbook) */}
                      <td className="p-3.5 min-w-[230px]">
                        <div className={`p-2.5 rounded-xl border space-y-1 ${priorityStyle(recommendation.priority)}`}>
                          <span className="text-[10px] font-black uppercase tracking-wider block">
                            {recommendation.badge}
                          </span>
                          <strong className="text-[11px] font-extrabold block leading-snug">
                            {recommendation.title}
                          </strong>
                          <p className="text-[10px] opacity-90 leading-relaxed">
                            {recommendation.detail}
                          </p>
                        </div>
                      </td>

                      {/* 5. Admin Actions */}
                      <td className="p-3.5 text-right min-w-[175px]">
                        <div className="flex flex-col items-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedClientId(client.id)}
                            className="w-full px-3 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1 shadow-xs"
                          >
                            <Sliders className="w-3 h-3" />
                            <span>360° Inspect &amp; Control</span>
                          </button>

                          <div className="flex items-center justify-end gap-1.5 w-full">
                            {latestApp && onOpenApplication ? (
                              <button
                                type="button"
                                onClick={() => handleOpenLoan(latestApp)}
                                className="flex-1 px-2.5 py-1.5 bg-amber-100 dark:bg-amber-950/60 hover:bg-amber-200 dark:hover:bg-amber-900/70 text-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-700 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1"
                              >
                                <span>Open Loan</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onCreateLoanForClient(client)}
                                className="flex-1 px-2.5 py-1.5 bg-amber-100 dark:bg-amber-950/60 hover:bg-amber-200 text-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-700 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1"
                              >
                                <FilePlus2 className="w-3 h-3" />
                                <span>+ New Loan</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleQuickToggleKyc(client)}
                              className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border inline-flex items-center gap-1 ${
                                client.kycStatus === 'Verified'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                                  : 'bg-emerald-600 text-white border-emerald-700'
                              }`}
                              title={
                                client.kycStatus === 'Verified'
                                  ? 'Profile & PAN Verified & Locked (Click to Unlock for Client Edit)'
                                  : 'Verify & Lock Client Profile KYC'
                              }
                            >
                              {client.kycStatus === 'Verified' ? (
                                <>
                                  <Lock className="w-2.5 h-2.5" />
                                  <span>Locked (Unlock)</span>
                                </>
                              ) : (
                                <span>Verify &amp; Lock</span>
                              )}
                            </button>

                            <a
                              href={buildQuickWhatsAppLink(intel)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg"
                              title="Send WhatsApp Message to Client"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards (< lg) */}
        <div className="lg:hidden space-y-3">
          {filteredList.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 border border-slate-200 dark:border-slate-800 rounded-xl">
              No users match the selected filter or search query.
            </div>
          ) : (
            filteredList.map((intel) => {
              const { client, latestApp, latestLog, isNew24h, hasLocationAlert, recommendation } = intel;
              const appStatusMeta = latestApp ? getStatusMeta(latestApp.status) : null;
              return (
                <div
                  key={client.id}
                  className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <strong className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {client.firstName} {client.lastName}
                        </strong>
                        {isNew24h && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-black uppercase">
                            NEW
                          </span>
                        )}
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                            client.kycStatus === 'Verified'
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200'
                              : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200'
                          }`}
                        >
                          {client.kycStatus}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                        +91 {client.phone} · {client.city}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate max-w-[230px]">
                        {client.email}
                      </span>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-[10px] text-slate-400 block">
                        {latestApp ? 'Applied Loan' : 'Profile Cap'}
                      </span>
                      <strong className="font-mono text-sm font-black text-slate-900 dark:text-white tabular-nums">
                        {latestApp
                          ? formatINRShort(
                              latestApp.sanctionDetails?.sanctionedAmount ||
                                latestApp.loanRequest.requestedAmount
                            )
                          : formatINRShort(client.preApprovedLimit)}
                      </strong>
                    </div>
                  </div>

                  {/* Live Location + Loan Source Mini Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-[11px]">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        Location, IP &amp; SIM Carrier
                      </span>
                      {latestLog ? (
                        <>
                          <strong className="text-slate-900 dark:text-white block">
                            {latestLog.city}
                            {latestLog.region ? `, ${latestLog.region}` : ''}
                          </strong>
                          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 block">
                            IP {latestLog.ipAddress} · {latestLog.deviceType}
                          </span>
                          <span className="text-[10px] font-semibold text-amber-800 dark:text-amber-300 block truncate">
                            SIM/ISP: {latestLog.simCarrier || latestLog.isp}
                            {latestLog.connectionType ? ` (${latestLog.connectionType})` : ''}
                          </span>
                          {hasLocationAlert && (
                            <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 block">
                              ⚠ Location / Risk Alert ({latestLog.riskScore}/100)
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">
                          Declared: {client.city} (No live log yet)
                        </span>
                      )}
                    </div>

                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        Loan Source &amp; Status
                      </span>
                      {latestApp ? (
                        <>
                          <strong className="text-slate-900 dark:text-white block">
                            {latestApp.loanRequest.loanType} ({latestApp.id})
                          </strong>
                          <span className="text-[10px] text-indigo-700 dark:text-indigo-300 font-semibold block">
                            From: {latestApp.loanRequest.entrySource || latestApp.loanRequest.preferredPartner}
                          </span>
                          {appStatusMeta && (
                            <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                              Status: {appStatusMeta.label}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">
                          No Loan Applied Yet
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Next Action Banner */}
                  <div className={`p-2.5 rounded-xl border space-y-0.5 ${priorityStyle(recommendation.priority)}`}>
                    <span className="text-[10px] font-black uppercase block">{recommendation.badge}</span>
                    <strong className="text-[11px] font-extrabold block">{recommendation.title}</strong>
                    <p className="text-[10px] opacity-90">{recommendation.detail}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedClientId(client.id)}
                      className="flex-1 min-h-[42px] bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>360° Inspect &amp; Control</span>
                    </button>
                    {latestApp && onOpenApplication && (
                      <button
                        type="button"
                        onClick={() => handleOpenLoan(latestApp)}
                        className="min-h-[42px] px-3 bg-amber-100 dark:bg-amber-950/60 text-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-700 rounded-xl font-bold text-xs"
                      >
                        Open Loan
                      </button>
                    )}
                    <a
                      href={buildQuickWhatsAppLink(intel)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] min-w-[42px] bg-emerald-600 text-white rounded-xl flex items-center justify-center"
                      title="WhatsApp Client"
                    >
                      <MessageCircle className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* CLIENT 360 COMMAND CENTER MODAL */}
      {selectedIntel && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 w-full max-w-5xl rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col">
            {/* Modal Header */}
            <div className="bg-slate-950 text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0 border-b border-amber-500/30">
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-black uppercase">
                    Client 360° Command Desk
                  </span>
                  <span className="font-mono text-xs text-slate-300">{selectedIntel.client.id}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      selectedIntel.client.accountStatus === 'Active'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-rose-600 text-white'
                    }`}
                  >
                    {selectedIntel.client.accountStatus}
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-black text-white truncate">
                  {selectedIntel.client.firstName} {selectedIntel.client.lastName} · +91{' '}
                  {selectedIntel.client.phone}
                </h3>
                <p className="text-xs text-slate-300 font-mono truncate">
                  {selectedIntel.client.email} · Declared City: {selectedIntel.client.city} · Joined{' '}
                  {formatDate(selectedIntel.client.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClientId(null)}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0"
                aria-label="Close Client 360 Modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 overflow-y-auto space-y-6 text-xs">
              {/* New User Full Clarity Snapshot: Identity, Location, IP, SIM/Carrier & Device */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-950/70 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                <div className="space-y-0.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    User Identity &amp; Income
                  </span>
                  <strong className="text-slate-900 dark:text-white block truncate">
                    PAN: {selectedIntel.client.panNumber || 'Not Linked'} · {selectedIntel.client.employmentType}
                  </strong>
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 block">
                    {formatINR(selectedIntel.client.monthlySalary)}/mo · Cap {formatINR(selectedIntel.client.preApprovedLimit)}
                  </span>
                </div>

                <div className="space-y-0.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                    <span>Live Location</span>
                  </span>
                  <strong className="text-slate-900 dark:text-white block truncate">
                    {selectedIntel.latestLog
                      ? `${selectedIntel.latestLog.city}${selectedIntel.latestLog.region ? `, ${selectedIntel.latestLog.region}` : ''}`
                      : selectedIntel.client.gpsVerifiedCity || selectedIntel.client.city}
                  </strong>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                    {selectedIntel.latestLog?.latitude !== undefined
                      ? `Coords: ${selectedIntel.latestLog.latitude}, ${selectedIntel.latestLog.longitude}`
                      : `Declared: ${selectedIntel.client.city}`}
                  </span>
                </div>

                <div className="space-y-0.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                    <Radio className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    <span>IP &amp; SIM / Telecom Carrier</span>
                  </span>
                  <strong className="font-mono text-slate-900 dark:text-white block truncate">
                    {selectedIntel.latestLog?.ipAddress || 'Pending'}
                    {selectedIntel.latestLog?.asn ? ` (${selectedIntel.latestLog.asn})` : ''}
                  </strong>
                  <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300 block truncate">
                    {selectedIntel.latestLog
                      ? selectedIntel.latestLog.simCarrier || selectedIntel.latestLog.isp
                      : 'Awaiting Login Ping'}
                    {selectedIntel.latestLog?.connectionType ? ` · ${selectedIntel.latestLog.connectionType}` : ''}
                  </span>
                </div>

                <div className="space-y-0.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                    <Cpu className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                    <span>Device &amp; Network Speed</span>
                  </span>
                  <strong className="font-mono text-slate-900 dark:text-white block truncate">
                    {selectedIntel.latestLog
                      ? `${selectedIntel.latestLog.deviceId} · ${selectedIntel.latestLog.deviceType}`
                      : 'Pending Device Fingerprint'}
                  </strong>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                    {selectedIntel.latestLog
                      ? `${selectedIntel.latestLog.osBrowser}${selectedIntel.latestLog.effectiveNetwork ? ` · ${selectedIntel.latestLog.effectiveNetwork}` : ''}`
                      : `SMS Consent: ${selectedIntel.client.smsPermissionStatus || 'Not Asked'}`}
                  </span>
                </div>
              </div>

              {/* Full Borrower KYC Details Cross-Check Strip + Smart WhatsApp Templates + Quick Follow-Up Note */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Full Borrower KYC Details &amp; Bank Verification Strip</span>
                    </span>
                    <span className="font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      {selectedIntel.latestApp ? `Linked File: ${selectedIntel.latestApp.id}` : 'Profile KYC Record'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-[11px]">
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400 block">Aadhaar Last 4</span>
                      <strong className="font-mono text-slate-900 dark:text-white">
                        {selectedIntel.latestApp?.customer.aadhaarLast4
                          ? `XXXX-XXXX-${selectedIntel.latestApp.customer.aadhaarLast4}`
                          : 'Pending Loan Apply'}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400 block">DOB &amp; Gender</span>
                      <strong className="text-slate-900 dark:text-white">
                        {selectedIntel.latestApp?.customer.dob || '—'}{' '}
                        {selectedIntel.latestApp?.customer.gender
                          ? `· ${selectedIntel.latestApp.customer.gender}`
                          : ''}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400 block">Residence / CIBIL</span>
                      <strong className="text-slate-900 dark:text-white font-mono">
                        {selectedIntel.latestApp?.customer.residenceType || '—'} ·{' '}
                        {selectedIntel.latestApp?.financials.estimatedCibilScore || '—'}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 col-span-2 sm:col-span-2">
                      <span className="text-[10px] text-slate-400 block">Verified PIN Address</span>
                      <strong className="text-slate-900 dark:text-white block truncate">
                        {selectedIntel.latestApp?.customer.currentAddress ||
                          `${selectedIntel.client.city}${selectedIntel.latestApp?.customer.pincode ? ` - ${selectedIntel.latestApp.customer.pincode}` : ''}`}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400 block">Bank A/C &amp; IFSC</span>
                      <strong className="font-mono text-slate-900 dark:text-white block truncate">
                        {selectedIntel.latestApp?.disbursalChecklist?.bankAccountLast4
                          ? `**${selectedIntel.latestApp.disbursalChecklist.bankAccountLast4} · ${selectedIntel.latestApp.disbursalChecklist.ifscCode || ''}`
                          : selectedIntel.client.bankStatementBankName || 'Not Linked'}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Smart WhatsApp Templates + Quick Call Note & Follow-Up Reminder */}
                <div className="lg:col-span-5 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800/70 space-y-3">
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>1-Click Smart WhatsApp Templates</span>
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {ADMIN_WHATSAPP_TEMPLATES.map((tpl) => (
                        <a
                          key={tpl.id}
                          href={buildAdminWhatsAppTemplateHref({
                            templateId: tpl.id,
                            phone: selectedIntel.client.phone,
                            clientName: `${selectedIntel.client.firstName} ${selectedIntel.client.lastName}`,
                            amount:
                              selectedIntel.latestApp?.loanRequest.requestedAmount ||
                              selectedIntel.client.preApprovedLimit,
                            fileId: selectedIntel.latestApp?.id,
                            partner:
                              selectedIntel.latestApp?.assignedPartner ||
                              selectedIntel.client.preferredPartner,
                            statusLabel: selectedIntel.latestApp
                              ? getStatusMeta(selectedIntel.latestApp.status).label
                              : undefined,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={tpl.description}
                          className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 hover:bg-emerald-600 hover:text-white text-emerald-900 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 text-[10px] font-bold transition-colors"
                        >
                          {tpl.shortLabel}
                        </a>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-emerald-200/80 dark:border-emerald-800/60 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1">
                        <CalendarClock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        <span>Quick Call Note &amp; Follow-Up</span>
                      </span>
                      {quickFollowUpAt && (
                        <span className="font-mono text-[10px] font-bold text-amber-800 dark:text-amber-300">
                          Due: {formatDate(quickFollowUpAt)}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {[
                        {
                          label: '+2 Hrs',
                          iso: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
                        },
                        {
                          label: 'Today 5 PM',
                          iso: (() => {
                            const d = new Date();
                            d.setHours(17, 0, 0, 0);
                            return d.toISOString();
                          })(),
                        },
                        {
                          label: 'Tomorrow 11 AM',
                          iso: (() => {
                            const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
                            d.setHours(11, 0, 0, 0);
                            return d.toISOString();
                          })(),
                        },
                      ].map((slot) => (
                        <button
                          key={slot.label}
                          type="button"
                          onClick={() => setQuickFollowUpAt(slot.iso)}
                          className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 hover:border-amber-400"
                        >
                          <Bell className="w-2.5 h-2.5 inline mr-0.5 text-amber-600" />
                          {slot.label}
                        </button>
                      ))}
                      {quickFollowUpAt && (
                        <button
                          type="button"
                          onClick={() => setQuickFollowUpAt('')}
                          className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-bold"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={quickNote}
                        onChange={(e) => setQuickNote(e.target.value)}
                        placeholder="Quick call note (e.g. Asked Aadhaar back photo)..."
                        className="flex-1 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-[11px] text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          updateRegisteredClient(selectedIntel.client.id, {
                            adminFollowUpNote: quickNote.trim() || undefined,
                            adminFollowUpAt: quickFollowUpAt || undefined,
                          });
                          loadAll();
                          flash(`Saved call note & follow-up reminder for ${selectedIntel.client.firstName}.`);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-black text-[10px] shrink-0"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Real-Time 0-100 Credit Trust Meter + Referral Verification Card */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-8 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                        Real-Time Credit Trust Meter
                      </span>
                      <strong className="text-sm font-black text-slate-900 dark:text-white">
                        {selectedIntel.trust.trustScore} / 100 · {selectedIntel.trust.tier}
                      </strong>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-lg font-mono text-xs font-black ${
                        selectedIntel.trust.tone === 'emerald'
                          ? 'bg-emerald-600 text-white'
                          : selectedIntel.trust.tone === 'amber'
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      Score {selectedIntel.trust.trustScore}%
                    </span>
                  </div>
                  <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        selectedIntel.trust.tone === 'emerald'
                          ? 'bg-emerald-500'
                          : selectedIntel.trust.tone === 'amber'
                          ? 'bg-amber-500'
                          : 'bg-rose-600'
                      }`}
                      style={{ width: `${Math.max(4, selectedIntel.trust.trustScore)}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                    {selectedIntel.trust.factors.map((f) => (
                      <div
                        key={f.id}
                        className={`p-2 rounded-xl border text-[10px] space-y-0.5 ${
                          f.status === 'pass'
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                            : f.status === 'warn'
                            ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
                            : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800'
                        }`}
                      >
                        <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                          <span className="truncate">{f.label}</span>
                          <span className="font-mono shrink-0">
                            {f.score}/{f.max}
                          </span>
                        </div>
                        <span className="text-slate-600 dark:text-slate-300 block leading-snug">
                          {f.detail}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Referral Bonus & Attribution Card */}
                {(() => {
                  const bonusPerRef = getAppConfig().referralBonusAmount || 500;
                  const c = selectedIntel.client;
                  const claimStatus = c.referralPayoutStatus || 'None';
                  const claimAmt = Math.min(c.referralEarnings || 0, c.referralPayoutAmount || c.referralEarnings || 0);

                  const handleSettleReferralClaim = async (action: 'Paid' | 'Declined') => {
                    if (action === 'Paid') {
                      const utrClean =
                        refPayoutUtr.trim().toUpperCase() ||
                        `UTR${Date.now().toString().slice(-8)}`;
                      const remainingBalance = Math.max(0, (c.referralEarnings || 0) - claimAmt);
                      updateRegisteredClient(c.id, {
                        referralEarnings: remainingBalance,
                        referralPayoutStatus: 'Paid',
                        referralPayoutUtr: utrClean,
                        referralPayoutPaidAt: new Date().toISOString(),
                        referralPayoutNote: refPayoutNote.trim() || `Transferred to ${c.referralPayoutUpi || 'client UPI'}`,
                        adminNote: `Referral payout ₹${claimAmt} marked Paid (UTR: ${utrClean}).`,
                      });
                      const site = getWebsiteConfig();
                      const targetAppId = selectedIntel.latestApp?.id || `CLIENT-${c.id}`;
                      const partnerName: ClientNotification['partnerName'] =
                        selectedIntel.latestApp?.assignedPartner &&
                        selectedIntel.latestApp.assignedPartner !== 'Unassigned'
                          ? selectedIntel.latestApp.assignedPartner
                          : 'Udaan Finance Desk';
                      const notif: ClientNotification = {
                        id: `NOTIF-REF-PAID-${Date.now()}`,
                        ownerUid: c.ownerUid,
                        applicationId: targetAppId,
                        clientName: `${c.firstName} ${c.lastName}`.trim(),
                        clientEmail: c.email,
                        clientPhone: c.phone,
                        partnerName,
                        title: `Referral Bonus ${formatINR(claimAmt)} Sent to UPI ✓`,
                        message: `Your referral withdrawal of ${formatINR(claimAmt)} has been transferred to ${c.referralPayoutUpi || 'your UPI VPA'}. Bank UTR: ${utrClean}.`,
                        emailSubject: `[${site.companyLegalName}] Referral Payout Settled · ${formatINR(claimAmt)} (UTR ${utrClean})`,
                        emailHighlights: [
                          `Amount: ${formatINR(claimAmt)}`,
                          `UPI VPA: ${c.referralPayoutUpi || 'Registered UPI'}`,
                          `Bank UTR: ${utrClean}`,
                        ],
                        stage: 'approved',
                        channel: 'Portal + Official Email + SMS',
                        createdAt: new Date().toISOString(),
                        isRead: false,
                        sentBy: 'Admin Referral Payout Desk',
                        hasPdfAttachment: false,
                      };
                      addClientNotification(notif);
                      await sendTransactionalEmailApi({
                        applicationId: targetAppId,
                        toEmail: c.email,
                        toName: `${c.firstName} ${c.lastName}`,
                        subject: notif.emailSubject,
                        textBody: `Dear ${c.firstName},\n\nYour referral bonus payout of ${formatINR(claimAmt)} to ${c.referralPayoutUpi || 'your UPI ID'} has been settled.\nUTR Reference: ${utrClean}\n\nRegards,\n${site.companyLegalName} Desk`,
                        htmlBody: buildPremiumBankingEmailHtml(notif, selectedIntel.latestApp || undefined),
                      });
                      loadAll();
                      flash(`Settled ${formatINR(claimAmt)} referral payout for ${c.firstName} (UTR: ${utrClean}).`);
                    } else {
                      const targetAppId = selectedIntel.latestApp?.id || `CLIENT-${c.id}`;
                      const declineReason =
                        refPayoutNote.trim() || 'UPI VPA verification failed. Please re-submit valid UPI ID.';
                      updateRegisteredClient(c.id, {
                        referralPayoutStatus: 'Declined',
                        referralPayoutNote: declineReason,
                      });
                      addClientNotification({
                        id: `NOTIF-REF-DECLINED-${Date.now()}`,
                        ownerUid: c.ownerUid,
                        applicationId: targetAppId,
                        clientName: `${c.firstName} ${c.lastName}`.trim(),
                        clientEmail: c.email,
                        clientPhone: c.phone,
                        partnerName: 'Udaan Finance Desk',
                        title: 'Referral Withdrawal Needs Attention',
                        message: declineReason,
                        emailSubject: 'Referral Withdrawal Needs Attention',
                        emailHighlights: [declineReason],
                        stage: 'submitted',
                        channel: 'Portal + Official Email + SMS',
                        createdAt: new Date().toISOString(),
                        isRead: false,
                        sentBy: 'Admin Referral Payout Desk',
                        hasPdfAttachment: false,
                      });
                      loadAll();
                      flash(`Declined referral claim for ${c.firstName} with remark.`);
                    }
                  };

                  return (
                    <div className="lg:col-span-4 bg-amber-50/60 dark:bg-amber-950/25 p-4 rounded-2xl border border-amber-300 dark:border-amber-800/70 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-black uppercase tracking-wider text-amber-900 dark:text-amber-300 flex items-center gap-1">
                            <Gift className="w-3.5 h-3.5" />
                            <span>Referral &amp; Bonus Wallet</span>
                          </span>
                          <span className="font-mono text-[10px] font-bold text-slate-600 dark:text-slate-300">
                            {c.referralCode}
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between">
                          <strong className="font-mono text-xl font-black text-slate-950 dark:text-white tabular-nums">
                            {formatINR(c.referralEarnings || 0)}
                          </strong>
                          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                            {c.verifiedReferralsCount || 0} Verified Refs
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-600 dark:text-slate-300 block">
                          {c.referredByCode
                            ? `Referred By Code: ${c.referredByCode}`
                            : 'Direct Signup (No referral code applied)'}
                        </span>

                        {claimStatus !== 'None' && (
                          <div className="mt-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 space-y-1.5 text-[11px]">
                            <div className="flex items-center justify-between gap-1">
                              <strong className="text-slate-900 dark:text-white">
                                UPI Withdrawal: {claimStatus}
                              </strong>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                                  claimStatus === 'Requested'
                                    ? 'bg-amber-400 text-slate-950'
                                    : claimStatus === 'Paid'
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-rose-600 text-white'
                                }`}
                              >
                                {claimStatus}
                              </span>
                            </div>
                            <div className="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                              UPI: <strong>{c.referralPayoutUpi || '—'}</strong> · Amt:{' '}
                              <strong>{formatINR(c.referralPayoutAmount || 0)}</strong>
                            </div>
                            {c.referralPayoutUtr && (
                              <div className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                                UTR: {c.referralPayoutUtr}
                              </div>
                            )}

                            {claimStatus === 'Requested' && (
                              <div className="space-y-1.5 pt-1">
                                <input
                                  type="text"
                                  value={refPayoutUtr}
                                  onChange={(e) => setRefPayoutUtr(e.target.value.toUpperCase())}
                                  placeholder="Enter Bank UTR / IMPS Ref"
                                  className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded font-mono text-[10px] text-slate-900 dark:text-white"
                                />
                                <input
                                  type="text"
                                  value={refPayoutNote}
                                  onChange={(e) => setRefPayoutNote(e.target.value)}
                                  placeholder="Optional payout / decline note"
                                  className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-[10px] text-slate-900 dark:text-white"
                                />
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleSettleReferralClaim('Paid')}
                                    className="flex-1 py-1.5 px-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-[10px]"
                                  >
                                    Mark Referral Paid ✓
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSettleReferralClaim('Declined')}
                                    className="py-1.5 px-2.5 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 font-bold rounded-lg text-[10px]"
                                  >
                                    Decline
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          updateRegisteredClient(c.id, {
                            verifiedReferralsCount: (c.verifiedReferralsCount || 0) + 1,
                            referralEarnings: (c.referralEarnings || 0) + bonusPerRef,
                            adminNote: `Credited ₹${bonusPerRef} verified referral bonus by Admin.`,
                          });
                          loadAll();
                          flash(`Credited ₹${bonusPerRef} referral bonus to ${c.firstName} ${c.lastName}!`);
                        }}
                        className="w-full py-2 px-3 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 text-amber-400 dark:text-slate-950 font-black text-[11px] rounded-xl flex items-center justify-center gap-1.5"
                      >
                        <Gift className="w-3.5 h-3.5" />
                        <span>Credit ₹{bonusPerRef} Verified Referral</span>
                      </button>
                    </div>
                  );
                })()}
              </div>

              {/* Hame Kya Karna Hai Playbook + Quick Action Buttons (Fixed wrap, Zero overflow) */}
              <div
                className={`p-4 rounded-2xl border space-y-3.5 overflow-hidden ${priorityStyle(
                  selectedIntel.recommendation.priority
                )}`}
              >
                <div className="space-y-3 min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 min-w-0">
                    <div className="space-y-1 min-w-0 flex-1">
                      <span className="text-[10px] font-black uppercase tracking-wider block">
                        HAME KYA KARNA HAI (RECOMMENDED ADMIN ACTION) · {selectedIntel.recommendation.badge}
                      </span>
                      <h4 className="text-sm sm:text-base font-black break-words">
                        {selectedIntel.recommendation.title}
                      </h4>
                      <p className="text-xs opacity-90 break-words leading-relaxed">
                        {selectedIntel.recommendation.detail}
                      </p>
                    </div>

                    {/* Quick 360° Utility Pills (Call / Copy Summary / Copy IP) */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <a
                        href={`tel:${selectedIntel.client.phone}`}
                        className="px-2.5 py-1.5 rounded-lg bg-white/90 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-[11px] font-bold inline-flex items-center gap-1 hover:bg-white"
                      >
                        <Phone className="w-3 h-3 text-emerald-600" />
                        <span>Call</span>
                      </a>
                      {selectedIntel.latestLog?.ipAddress && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(selectedIntel.latestLog!.ipAddress);
                            flash(`Copied IP: ${selectedIntel.latestLog!.ipAddress}`);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-white/90 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-[11px] font-bold inline-flex items-center gap-1 hover:bg-white"
                        >
                          <Copy className="w-3 h-3 text-sky-600" />
                          <span>Copy IP</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const txt = buildClient360CopySummary(
                            selectedIntel.client,
                            selectedIntel.latestApp,
                            selectedIntel.trust.trustScore,
                            selectedIntel.latestLog?.ipAddress,
                            selectedIntel.latestLog?.city
                          );
                          navigator.clipboard?.writeText(txt);
                          flash('Copied full 360° Client Summary!');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white/90 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-[11px] font-bold inline-flex items-center gap-1 hover:bg-white"
                      >
                        <Copy className="w-3 h-3 text-amber-600" />
                        <span>Copy Summary</span>
                      </button>
                    </div>
                  </div>

                  {/* Plain-Hinglish Risk Flag Decoder (Explains MULTI_ACCOUNT_DEVICE, SHARED_IP_RING, etc.) */}
                  {selectedIntel.latestLog &&
                    (selectedIntel.latestLog.flags.length > 0 || selectedIntel.hasLocationAlert) && (
                      <div className="p-3 rounded-xl bg-white/85 dark:bg-slate-950/70 border border-rose-200 dark:border-rose-900/70 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[10.5px] font-black uppercase tracking-wider text-rose-800 dark:text-rose-300 inline-flex items-center gap-1.5">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>
                              Risk Signals Samjhein ({selectedIntel.latestLog.flags.length || 1} Alert
                              · Score {selectedIntel.latestLog.riskScore}/100)
                            </span>
                          </span>
                          {selectedIntel.latestLog.reviewStatus !== 'Verified Safe' && (
                            <button
                              type="button"
                              onClick={() => {
                                selectedIntel.logs.forEach((l) => {
                                  if (l.reviewStatus !== 'Verified Safe') {
                                    updateLoginSecurityLog(l.id, { reviewStatus: 'Verified Safe' });
                                  }
                                });
                                updateRegisteredClient(selectedIntel.client.id, {
                                  adminNote: `Risk/Location flags manually verified safe by Admin on ${new Date().toLocaleDateString('en-IN')}.`,
                                });
                                loadAll();
                                flash(
                                  `Marked all login/risk flags for ${selectedIntel.client.firstName} as Verified Safe ✓`
                                );
                              }}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-black inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Confirm Client Genuine · Mark Safe ✓</span>
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {(selectedIntel.latestLog.flags.length > 0
                            ? selectedIntel.latestLog.flags
                            : [`HIGH_RISK_SCORE (${selectedIntel.latestLog.riskScore}/100)`]
                          ).map((rawFlag, i) => {
                            const dec = decodeRiskFlag(rawFlag);
                            return (
                              <div
                                key={`${rawFlag}-${i}`}
                                className={`p-2.5 rounded-lg border text-[11px] space-y-0.5 ${
                                  dec.severity === 'high'
                                    ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/80 text-rose-950 dark:text-rose-100'
                                    : dec.severity === 'medium'
                                    ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/80 text-amber-950 dark:text-amber-100'
                                    : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                                }`}
                              >
                                <strong className="block font-extrabold">{dec.title}</strong>
                                <span className="block opacity-90">{dec.meaning}</span>
                                <span className="block text-[10px] font-semibold opacity-80">
                                  Tip: {dec.actionTip}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                  {/* Clean Wrapped Action Buttons Bar — Guaranteed Inside Card Border */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-black/10 dark:border-white/10 w-full">
                    {selectedIntel.latestApp && onOpenApplication && (
                      <button
                        type="button"
                        onClick={() => handleOpenLoan(selectedIntel.latestApp!)}
                        className="px-3.5 py-2 bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 rounded-xl font-extrabold text-xs inline-flex items-center gap-1.5 shadow-xs"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Open &amp; Decide Loan ({selectedIntel.latestApp.id})</span>
                      </button>
                    )}

                    {selectedIntel.latestApp && (
                      <button
                        type="button"
                        onClick={() => {
                          const res = verifyAllDisbursalStepsForApplication(
                            selectedIntel.latestApp!,
                            selectedIntel.client,
                            { markDisbursed: false, includeDepositPaid: true }
                          );
                          loadAll();
                          flash(res.summary);
                        }}
                        className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-extrabold text-xs inline-flex items-center gap-1.5 shadow-xs border border-emerald-700"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Verify All Loan Steps ✓</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleQuickToggleKyc(selectedIntel.client)}
                      className={`px-3 py-2 rounded-xl font-bold text-xs inline-flex items-center gap-1 border ${
                        selectedIntel.client.kycStatus === 'Verified'
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-700'
                      }`}
                    >
                      {selectedIntel.client.kycStatus === 'Verified' ? (
                        <>
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Unlock Profile &amp; PAN Edit</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>Verify &amp; Lock Profile KYC ✓</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleToggleClientRepayment(
                          selectedIntel,
                          !(selectedIntel.client.repaymentEnabledByAdmin === true)
                        )
                      }
                      className={`px-3 py-2 rounded-xl font-bold text-xs inline-flex items-center gap-1 border ${
                        selectedIntel.client.repaymentEnabledByAdmin === true
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-700'
                          : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {selectedIntel.client.repaymentEnabledByAdmin === true ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Repay Option: ON ✓</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>Repay Option: OFF (Enable)</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleToggleClientCibil(
                          selectedIntel,
                          !(selectedIntel.client.cibilEnabledByAdmin === true)
                        )
                      }
                      className={`px-3 py-2 rounded-xl font-bold text-xs inline-flex items-center gap-1 border ${
                        selectedIntel.client.cibilEnabledByAdmin === true
                          ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 border-amber-500'
                          : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {selectedIntel.client.cibilEnabledByAdmin === true ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>CIBIL Option: ON ✓</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>CIBIL Option: OFF (Enable)</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedIntel.client;
                        setSelectedClientId(null);
                        onCreateLoanForClient(target);
                      }}
                      className="px-3 py-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-xs inline-flex items-center gap-1"
                    >
                      <FilePlus2 className="w-3.5 h-3.5 text-amber-600" />
                      <span>+ Create Loan File</span>
                    </button>

                    <a
                      href={buildQuickWhatsAppLink(selectedIntel)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold text-xs inline-flex items-center gap-1"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </a>

                    <button
                      type="button"
                      onClick={() =>
                        void handleFreezeOrRestoreClient(
                          selectedIntel,
                          selectedIntel.client.accountStatus !== 'Suspended'
                        )
                      }
                      className={`px-3 py-2 rounded-xl font-bold text-xs inline-flex items-center gap-1 ${
                        selectedIntel.client.accountStatus === 'Suspended'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {selectedIntel.client.accountStatus === 'Suspended' ? (
                        <>
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Unblock All</span>
                        </>
                      ) : (
                        <>
                          <Ban className="w-3.5 h-3.5" />
                          <span>Block Everything (IP + App)</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Admin Loan Hold & Pending Issue Highlighter (Direct inside 360° View) */}
              {selectedIntel.latestApp && (
                <AdminPendingIssueTool
                  app={selectedIntel.latestApp}
                  client={selectedIntel.client}
                  onUpdated={() => loadAll()}
                  onToast={(msg) => flash(msg)}
                />
              )}

              {/* Admin-Controlled Congratulations Popup + Banner + Doc Fee Push (Direct inside 360° View) */}
              {selectedIntel.latestApp && (
                <AdminCongratsControlTool
                  app={selectedIntel.latestApp}
                  onUpdated={() => loadAll()}
                  onToast={(msg) => flash(msg)}
                />
              )}

              {/* RBI Verification Dossier: Live Selfie + GPS Pin + Bank Statement PDF (Verify/Lock + Enable Re-upload Controls) */}
              <div className="bg-slate-50 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Camera className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>RBI Verification Dossier &amp; Client Lock Controls</span>
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Any item marked Verified is automatically locked for the client until you click &quot;Enable Re-upload / Re-verify&quot;.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {selectedIntel.client.onboardingConsentAcceptedAt && (
                      <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 font-bold">
                        Consent Signed: {formatDate(selectedIntel.client.onboardingConsentAcceptedAt)}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleVerifyAllDocsAndKyc(selectedIntel)}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-2xs"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Verify All Docs &amp; KYC ✓</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* 1. Captured Live Selfie */}
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5 flex flex-col justify-between">
                    <div className="flex items-center gap-3">
                      {selectedIntel.client.kycSelfieDataUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            setInspectDocModal({
                              gateType: 'selfie',
                              doc: {
                                id: 'gate-selfie',
                                name: 'Live Camera Selfie KYC',
                                category: 'Identity Proof',
                                fileName: `Selfie_KYC_${selectedIntel.client.id}.jpg`,
                                uploadedAt:
                                  selectedIntel.client.kycSelfieCapturedAt ||
                                  selectedIntel.client.createdAt,
                                status: selectedIntel.client.selfieStatus || 'Pending Review',
                                fileDataUrl: selectedIntel.client.kycSelfieDataUrl,
                                mimeType: 'image/jpeg',
                              },
                            })
                          }
                          className="w-14 h-14 rounded-xl overflow-hidden border-2 border-emerald-400 shrink-0 hover:opacity-90"
                          title="View Live Selfie Fullscreen"
                        >
                          <img
                            src={selectedIntel.client.kycSelfieDataUrl}
                            alt={`${selectedIntel.client.firstName} Live Selfie`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ) : (
                        <div className="w-14 h-14 rounded-xl bg-slate-100 dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-400 shrink-0">
                          <Camera className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase text-slate-400">
                            Live Selfie
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                              selectedIntel.client.selfieStatus === 'Verified'
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                : selectedIntel.client.selfieStatus === 'Re-upload Requested'
                                ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                                : selectedIntel.client.kycSelfieDataUrl
                                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            }`}
                          >
                            {selectedIntel.client.selfieStatus === 'Verified'
                              ? 'Verified 🔒'
                              : selectedIntel.client.selfieStatus ||
                                (selectedIntel.client.kycSelfieDataUrl ? 'Pending Review' : 'Not Captured')}
                          </span>
                        </div>
                        <strong className="text-slate-900 dark:text-white block truncate">
                          {selectedIntel.client.kycSelfieDataUrl ? 'Selfie Uploaded' : 'No Selfie Yet'}
                        </strong>
                        {selectedIntel.client.kycSelfieCapturedAt && (
                          <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 block">
                            {formatDate(selectedIntel.client.kycSelfieCapturedAt)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="px-2 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[10px] inline-flex items-center gap-1 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>
                          {uploadingSlotKey === 'selfie-360'
                            ? 'Saving...'
                            : selectedIntel.client.kycSelfieDataUrl
                            ? 'Replace'
                            : 'Upload Selfie'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={uploadingSlotKey === 'selfie-360'}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (!f) return;
                            void handleAdminUploadForClient(selectedIntel, {
                              file: f,
                              slotKey: 'selfie-360',
                              docName: 'Live Selfie / Face Liveness KYC',
                              category: 'Identity Proof',
                            });
                          }}
                        />
                      </label>
                      {selectedIntel.client.kycSelfieDataUrl && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setInspectDocModal({
                                gateType: 'selfie',
                                doc: {
                                  id: 'gate-selfie',
                                  name: 'Live Camera Selfie KYC',
                                  category: 'Identity Proof',
                                  fileName: `Selfie_KYC_${selectedIntel.client.id}.jpg`,
                                  uploadedAt:
                                    selectedIntel.client.kycSelfieCapturedAt ||
                                    selectedIntel.client.createdAt,
                                  status: selectedIntel.client.selfieStatus || 'Pending Review',
                                  fileDataUrl: selectedIntel.client.kycSelfieDataUrl,
                                  mimeType: 'image/jpeg',
                                },
                              })
                            }
                            className="px-2 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-amber-400 font-bold text-[10px] inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewSelfie(selectedIntel, 'Verified')}
                            className={`flex-1 px-2 py-1.5 rounded-lg font-bold text-[10px] flex items-center justify-center gap-1 ${
                              selectedIntel.client.selfieStatus === 'Verified'
                                ? 'bg-emerald-700 text-white'
                                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                            }`}
                          >
                            <Lock className="w-3 h-3" />
                            <span>
                              {selectedIntel.client.selfieStatus === 'Verified'
                                ? 'Verified & Locked ✓'
                                : 'Verify & Lock ✓'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewSelfie(selectedIntel, 'Re-upload Requested')}
                            className="px-2 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-bold text-[10px]"
                          >
                            Re-upload
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* 2. Verified GPS Coordinates */}
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5 flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase text-slate-400">
                          Consented GPS Pin
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                            selectedIntel.client.gpsStatus === 'Verified'
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                              : selectedIntel.client.gpsStatus === 'Re-verify Requested'
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                              : selectedIntel.client.gpsVerifiedAt
                              ? 'bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          {selectedIntel.client.gpsStatus === 'Verified'
                            ? 'Verified 🔒'
                            : selectedIntel.client.gpsStatus ||
                              (selectedIntel.client.gpsVerifiedAt ? 'Captured' : 'Pending')}
                        </span>
                      </div>
                      <strong className="text-slate-900 dark:text-white block truncate">
                        {selectedIntel.client.gpsVerifiedAt
                          ? selectedIntel.client.gpsVerifiedCity || selectedIntel.client.city
                          : 'Pending GPS Consent'}
                      </strong>
                      {selectedIntel.client.gpsVerifiedLat !== undefined &&
                      selectedIntel.client.gpsVerifiedLng !== undefined ? (
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            {selectedIntel.client.gpsVerifiedLat}, {selectedIntel.client.gpsVerifiedLng}
                          </span>
                          <a
                            href={`https://www.google.com/maps?q=${selectedIntel.client.gpsVerifiedLat},${selectedIntel.client.gpsVerifiedLng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-0.5"
                          >
                            <span>Map Pin</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400 block">
                          {selectedIntel.client.gpsVerifiedAt
                            ? `Verified ${formatDate(selectedIntel.client.gpsVerifiedAt)}`
                            : 'Awaiting client GPS prompt'}
                        </span>
                      )}
                    </div>

                    {selectedIntel.client.gpsVerifiedAt && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleReviewGps(selectedIntel.client, 'Verified')}
                          className={`flex-1 px-2 py-1.5 rounded-lg font-bold text-[10px] flex items-center justify-center gap-1 ${
                            selectedIntel.client.gpsStatus === 'Verified'
                              ? 'bg-emerald-700 text-white'
                              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          }`}
                        >
                          <Lock className="w-3 h-3" />
                          <span>
                            {selectedIntel.client.gpsStatus === 'Verified'
                              ? 'Verified & Locked ✓'
                              : 'Verify & Lock ✓'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewGps(selectedIntel.client, 'Re-verify Requested')}
                          className="px-2 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-bold text-[10px]"
                        >
                          Enable Re-verify
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 3. Bank Statement PDF */}
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5 flex flex-col justify-between">
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase text-slate-400">
                          Bank Statement PDF
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                            selectedIntel.client.bankStatementStatus === 'Verified'
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                              : selectedIntel.client.bankStatementStatus === 'Re-upload Requested'
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                              : selectedIntel.client.bankStatementUploadedAt
                              ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          {selectedIntel.client.bankStatementStatus === 'Verified'
                            ? 'Verified 🔒'
                            : selectedIntel.client.bankStatementStatus || 'Not Uploaded'}
                        </span>
                      </div>
                      <strong className="text-slate-900 dark:text-white block truncate">
                        {selectedIntel.client.bankStatementFileName || 'No Bank PDF Uploaded'}
                      </strong>
                      {selectedIntel.client.bankStatementUploadedAt && (
                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 block">
                          {selectedIntel.client.bankStatementBankName || 'Bank'} ·{' '}
                          {selectedIntel.client.bankStatementPeriod || 'PDF'} ·{' '}
                          {selectedIntel.client.bankStatementFileSize || ''}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="px-2 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[10px] inline-flex items-center gap-1 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>
                          {uploadingSlotKey === 'bank-360'
                            ? 'Saving...'
                            : selectedIntel.client.bankStatementUploadedAt
                            ? 'Replace'
                            : 'Upload Bank PDF'}
                        </span>
                        <input
                          type="file"
                          accept="application/pdf,image/*"
                          className="hidden"
                          disabled={uploadingSlotKey === 'bank-360'}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (!f) return;
                            void handleAdminUploadForClient(selectedIntel, {
                              file: f,
                              slotKey: 'bank-360',
                              docName: '6 Months Bank Account Statement',
                              category: 'Banking',
                            });
                          }}
                        />
                      </label>
                      {selectedIntel.client.bankStatementUploadedAt && (
                        <>
                          {selectedIntel.client.bankStatementFileDataUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setInspectDocModal({
                                  gateType: 'bank',
                                  doc: {
                                    id: 'gate-bank',
                                    name: '6 Months Bank Statement',
                                    category: 'Banking',
                                    fileName:
                                      selectedIntel.client.bankStatementFileName || 'bank_statement.pdf',
                                    fileSize: selectedIntel.client.bankStatementFileSize,
                                    uploadedAt:
                                      selectedIntel.client.bankStatementUploadedAt ||
                                      selectedIntel.client.createdAt,
                                    status:
                                      selectedIntel.client.bankStatementStatus || 'Pending Review',
                                    fileDataUrl: selectedIntel.client.bankStatementFileDataUrl,
                                    mimeType: selectedIntel.client.bankStatementMimeType,
                                  },
                                })
                              }
                              className="px-2 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-amber-400 font-bold text-[10px] inline-flex items-center gap-1"
                            >
                              <Eye className="w-3 h-3" />
                              <span>View</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleReviewBankStatement(selectedIntel, 'Verified')}
                            className={`flex-1 px-2 py-1.5 rounded-lg font-bold text-[10px] flex items-center justify-center gap-1 ${
                              selectedIntel.client.bankStatementStatus === 'Verified'
                                ? 'bg-emerald-700 text-white'
                                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                            }`}
                          >
                            <Lock className="w-3 h-3" />
                            <span>
                              {selectedIntel.client.bankStatementStatus === 'Verified'
                                ? 'Verified & Locked ✓'
                                : 'Verify & Lock ✓'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleReviewBankStatement(selectedIntel, 'Re-upload Requested')
                            }
                            className="px-2 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-bold text-[10px]"
                          >
                            Re-upload
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Always visible Client Profile KYC Documents + Admin 1-Tap Upload */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300 block">
                      Client Profile KYC Documents ({(selectedIntel.client.kycDocuments || []).length}) — Admin 1-Tap Upload &amp; Live Sync
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      Uploads sync immediately to Client Profile &amp; Active Loan File
                    </span>
                  </div>

                  {/* Quick 1-Tap Slot Buttons */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
                    {ADMIN_STANDARD_DOC_SLOTS.map((slot) => {
                      const existing = (selectedIntel.client.kycDocuments || []).find(
                        (d) =>
                          detectDocSlotKey(d.name, d.category) === slot.slotKey &&
                          d.status !== 'Not Uploaded'
                      );
                      const isBusy = uploadingSlotKey === `360-${slot.slotKey}`;
                      return (
                        <label
                          key={slot.slotKey}
                          className={`p-2 rounded-lg border text-center cursor-pointer transition-colors flex flex-col items-center justify-between gap-1 ${
                            existing
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-700'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                          }`}
                        >
                          <strong className="text-[10px] font-bold text-slate-900 dark:text-white truncate w-full">
                            {slot.label}
                          </strong>
                          <span className="px-2 py-0.5 rounded bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-black text-[9px] inline-flex items-center gap-1">
                            <Upload className="w-2.5 h-2.5" />
                            <span>{isBusy ? '...' : existing ? 'Replace ✓' : 'Upload'}</span>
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
                              void handleAdminUploadForClient(selectedIntel, {
                                file: f,
                                slotKey: `360-${slot.slotKey}`,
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

                  {selectedIntel.client.kycDocuments &&
                    selectedIntel.client.kycDocuments.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {selectedIntel.client.kycDocuments.map((doc) => {
                          const isImg =
                            Boolean(doc.fileDataUrl) &&
                            (doc.mimeType?.startsWith('image/') ||
                              doc.fileDataUrl?.startsWith('data:image/'));
                          const isRowBusy = uploadingSlotKey === `360-row-${doc.id}`;
                          return (
                            <div
                              key={doc.id}
                              className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-[10px]"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {isImg && doc.fileDataUrl ? (
                                  <button
                                    type="button"
                                    onClick={() => setInspectDocModal({ doc })}
                                    className="w-10 h-10 rounded-lg overflow-hidden border-2 border-amber-400 shrink-0"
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
                                    onClick={() => setInspectDocModal({ doc })}
                                    className="w-10 h-10 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0"
                                  >
                                    <FileText className="w-4 h-4" />
                                  </button>
                                )}
                                <div className="min-w-0">
                                  <strong className="text-slate-900 dark:text-white block truncate">
                                    {doc.name}
                                  </strong>
                                  <span className="font-mono text-slate-500 dark:text-slate-400 block truncate">
                                    {doc.fileName} · {doc.status}
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <label className="px-2 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-black inline-flex items-center gap-1 cursor-pointer">
                                  <Upload className="w-3 h-3" />
                                  <span>{isRowBusy ? '...' : 'Replace'}</span>
                                  <input
                                    type="file"
                                    accept={doc.category === 'Banking' ? 'application/pdf,image/*' : 'image/*,.pdf'}
                                    className="hidden"
                                    disabled={isRowBusy}
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      e.target.value = '';
                                      if (!f) return;
                                      void handleAdminUploadForClient(selectedIntel, {
                                        file: f,
                                        slotKey: `360-row-${doc.id}`,
                                        docName: doc.name,
                                        category: doc.category,
                                        existingDocId: doc.id,
                                      });
                                    }}
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => setInspectDocModal({ doc })}
                                  className="px-2 py-1 rounded bg-slate-900 dark:bg-slate-700 text-amber-400 font-bold inline-flex items-center gap-1"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>View</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateRegisteredClient(selectedIntel.client.id, {
                                      kycDocuments: (selectedIntel.client.kycDocuments || []).map((d) =>
                                        d.id === doc.id
                                          ? { ...d, status: 'Verified', reviewNote: 'Verified & Locked by Admin' }
                                          : d
                                      ),
                                    });
                                    loadAll();
                                    flash(`Verified & Locked ${doc.name} ✓`);
                                  }}
                                  className={`px-2 py-1 rounded font-bold ${
                                    doc.status === 'Verified'
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'
                                  }`}
                                >
                                  {doc.status === 'Verified' ? 'Locked ✓' : 'Verify'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                </div>
              </div>

              {/* Linked Loan Applications + Applied Source */}
              <div className="bg-slate-50 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Briefcase className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>Loans Applied &amp; Entry Source ({selectedIntel.apps.length})</span>
                  </h4>
                </div>

                {selectedIntel.apps.length === 0 ? (
                  <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <strong className="text-slate-900 dark:text-white block">
                        This user has NOT applied for any loan yet.
                      </strong>
                      <span className="text-slate-500 dark:text-slate-400">
                        You can create a loan file on their behalf or send a notification/WhatsApp link encouraging them to apply.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedIntel.client;
                        setSelectedClientId(null);
                        onCreateLoanForClient(target);
                      }}
                      className="px-3.5 py-2 bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 rounded-xl font-bold shrink-0"
                    >
                      + Create Loan For Client
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {selectedIntel.apps.map((app) => {
                      const sm = getStatusMeta(app.status);
                      const appRepayments = getLoanRepayments(app.id);
                      const totalRepaid = appRepayments.reduce((s, r) => s + r.amountInr, 0);
                      return (
                        <div
                          key={app.id}
                          className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5"
                        >
                          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono font-black text-slate-900 dark:text-white">
                                  {app.id}
                                </span>
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${sm.badgeBg}`}>
                                  {sm.label}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold">
                                  Applied From: {app.loanRequest.entrySource || app.loanRequest.preferredPartner}
                                </span>
                              </div>
                              <div className="text-slate-700 dark:text-slate-200 font-semibold">
                                {app.loanRequest.loanType} · Requested{' '}
                                <strong className="font-mono">{formatINR(app.loanRequest.requestedAmount)}</strong>
                                {app.sanctionDetails && (
                                  <span className="text-emerald-700 dark:text-emerald-400 ml-2">
                                    · Sanctioned {formatINR(app.sanctionDetails.sanctionedAmount)} @{' '}
                                    {app.sanctionDetails.approvedRoi}%
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                Partner: {app.assignedPartner} · CIBIL: {app.financials.estimatedCibilScore} · Updated{' '}
                                {formatDate(app.updatedAt || app.createdAt)}
                                {app.status !== 'rejected' && app.status !== 'disbursed' && (
                                  <span className="ml-2 text-amber-700 dark:text-amber-300 font-bold">
                                    · ₹999 QR: {app.disbursalChecklist?.docFeeEnabledByAdmin ? 'ON' : 'OFF'} (
                                    {app.disbursalChecklist?.docFeeStatus || 'Not Paid'})
                                  </span>
                                )}
                              </div>
                            </div>

                            {onOpenApplication && (
                              <button
                                type="button"
                                onClick={() => handleOpenLoan(app)}
                                className="px-3.5 py-2 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 text-amber-400 dark:text-slate-950 rounded-xl font-extrabold flex items-center gap-1.5 shrink-0 self-start md:self-center"
                              >
                                <span>Open Decision Modal</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {/* 1-Tap ₹999 Company QR Controls & Receipt Preview inside 360° Loan Card */}
                          {app.status !== 'rejected' && app.status !== 'disbursed' && (() => {
                            const dc = app.disbursalChecklist;
                            const isEnabled = dc?.docFeeEnabledByAdmin === true;
                            const feeStatus = dc?.docFeeStatus || 'Pending Payment';
                            const feeAmt = dc?.docFeeAmount || getAppConfig().documentationFeeAmount || 999;
                            return (
                              <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                  <span className="font-extrabold text-amber-950 dark:text-amber-200">
                                    ₹{feeAmt} QR Fee: {feeStatus}
                                  </span>
                                  {dc?.docFeePaymentApp && (
                                    <span className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 font-bold text-slate-800 dark:text-slate-200">
                                      {dc.docFeePaymentApp}
                                    </span>
                                  )}
                                  {dc?.docFeeUtr && (
                                    <span className="font-mono text-slate-700 dark:text-slate-300">
                                      UTR: {dc.docFeeUtr}
                                    </span>
                                  )}
                                  {dc?.docFeeReceiptDataUrl && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setInspectDocModal({
                                          doc: {
                                            id: `receipt-${app.id}`,
                                            name: `₹${feeAmt} Payment Screenshot`,
                                            category: 'Other',
                                            fileName: `Payment_Receipt_${app.id}.jpg`,
                                            uploadedAt: dc.docFeePaidAt || app.updatedAt,
                                            status:
                                              feeStatus === 'Verified Paid'
                                                ? 'Verified'
                                                : 'Pending Review',
                                            fileDataUrl: dc.docFeeReceiptDataUrl,
                                            mimeType: 'image/jpeg',
                                          },
                                        })
                                      }
                                      className="px-2 py-0.5 rounded bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 font-bold inline-flex items-center gap-1"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>View Screenshot</span>
                                    </button>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleAppDocFee(app, !isEnabled)}
                                    className={`px-2.5 py-1 rounded-lg font-bold transition-colors ${
                                      isEnabled
                                        ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200 border border-emerald-400 dark:border-emerald-700'
                                        : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                                    }`}
                                  >
                                    {isEnabled ? `₹${feeAmt} QR: ON (Hide)` : `Enable ₹${feeAmt} QR`}
                                  </button>

                                  {feeStatus !== 'Verified Paid' &&
                                    (isEnabled || feeStatus === 'Under Verification') && (
                                      <button
                                        type="button"
                                        onClick={() => handleDocFeeVerifyAction(app, 'verify')}
                                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black"
                                      >
                                        Verify Paid ✓
                                      </button>
                                    )}

                                  {feeStatus === 'Under Verification' && (
                                    <button
                                      type="button"
                                      onClick={() => handleDocFeeVerifyAction(app, 'reset')}
                                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 font-bold"
                                    >
                                      Reset
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })()}

                          {/* Uploaded Loan Documents Quick View / Zoom / Verify / Unlock */}
                          {app.documents && app.documents.length > 0 && (
                            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                                Uploaded Aadhaar, PAN &amp; Loan Documents Vault ({app.documents.length}) — Click Photo/View to Inspect &amp; Verify
                              </span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {app.documents.map((doc) => {
                                  const isImg =
                                    Boolean(doc.fileDataUrl) &&
                                    (doc.mimeType?.startsWith('image/') ||
                                      doc.fileDataUrl?.startsWith('data:image/'));
                                  return (
                                    <div
                                      key={doc.id}
                                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-[10px]"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        {isImg && doc.fileDataUrl ? (
                                          <button
                                            type="button"
                                            onClick={() => setInspectDocModal({ doc, appId: app.id })}
                                            className="w-11 h-11 rounded-lg overflow-hidden border-2 border-amber-400 shrink-0 hover:opacity-90"
                                            title="Click to Open Aadhaar / PAN Fullscreen"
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
                                            onClick={() => setInspectDocModal({ doc, appId: app.id })}
                                            className="w-10 h-10 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0"
                                            title="Inspect Document"
                                          >
                                            <FileText className="w-4 h-4" />
                                          </button>
                                        )}
                                        <div className="min-w-0">
                                          <strong className="text-slate-900 dark:text-white block truncate">
                                            {doc.name}
                                          </strong>
                                          <span className="font-mono text-slate-500 dark:text-slate-400 block truncate">
                                            {doc.fileName} · {doc.status}
                                          </span>
                                          {doc.fileDataUrl && (
                                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold text-[9px]">
                                              Viewable ✓
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => setInspectDocModal({ doc, appId: app.id })}
                                          className="px-2 py-1 rounded bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-bold inline-flex items-center gap-1"
                                        >
                                          <Eye className="w-3 h-3" />
                                          <span>View</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            updateApplication(app.id, {
                                              documents: app.documents.map((d) =>
                                                d.id === doc.id
                                                  ? { ...d, status: 'Verified', reviewNote: 'Verified & Locked by Admin' }
                                                  : d
                                              ),
                                            });
                                            loadAll();
                                            flash(`Verified & Locked ${doc.name} on ${app.id}.`);
                                          }}
                                          className={`px-2 py-1 rounded font-bold ${
                                            doc.status === 'Verified'
                                              ? 'bg-emerald-600 text-white'
                                              : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'
                                          }`}
                                        >
                                          {doc.status === 'Verified' ? 'Locked ✓' : 'Verify'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            updateApplication(app.id, {
                                              documents: app.documents.map((d) =>
                                                d.id === doc.id
                                                  ? { ...d, status: 'Re-upload Requested', reviewNote: 'Re-upload enabled by Admin' }
                                                  : d
                                              ),
                                            });
                                            loadAll();
                                            flash(`Re-upload enabled for ${doc.name} on ${app.id}.`);
                                          }}
                                          className="px-2 py-1 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-bold"
                                        >
                                          Unlock
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* PG EMI Repayment Receipts Synced From Client */}
                          {appRepayments.length > 0 && (
                            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="font-bold uppercase text-emerald-700 dark:text-emerald-400">
                                  PG EMI Repayment Receipts ({appRepayments.length})
                                </span>
                                <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                                  Total Collected: {formatINR(totalRepaid)}
                                </span>
                              </div>
                              <div className="space-y-1">
                                {appRepayments.slice(0, 4).map((rep) => (
                                  <div
                                    key={rep.id}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono"
                                  >
                                    <span className="text-slate-900 dark:text-white font-bold">
                                      {rep.installmentNumbers && rep.installmentNumbers.length > 0
                                        ? `EMI #${rep.installmentNumbers.join(', #')}`
                                        : rep.repaymentMode === 'part_prepayment'
                                        ? 'Part Prepayment'
                                        : 'EMI Payment'}{' '}
                                      · {rep.gateway}
                                    </span>
                                    <span className="text-slate-600 dark:text-slate-300">
                                      UTR {rep.utr} · {formatDateOnly(rep.paidAt)}
                                    </span>
                                    <strong className="text-emerald-700 dark:text-emerald-400 tabular-nums">
                                      {formatINR(rep.amountInr)}
                                    </strong>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Live Location & Access Telemetry Timeline */}
              <div className="bg-slate-50 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                    <span>Live Access Locations, IP &amp; Device Fingerprints ({selectedIntel.logs.length})</span>
                  </h4>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Declared City: {selectedIntel.client.city}
                  </span>
                </div>

                {selectedIntel.logs.length === 0 ? (
                  <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    No live IP/GPS security event recorded for this account yet. Events auto-record whenever the user logs in, registers, or applies for a loan.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {selectedIntel.logs.slice(0, 10).map((log) => {
                      const mapHref =
                        log.latitude !== undefined && log.longitude !== undefined
                          ? `https://www.google.com/maps?q=${log.latitude},${log.longitude}`
                          : null;
                      return (
                        <div
                          key={log.id}
                          className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-slate-900 text-amber-400 font-mono text-[10px] font-bold">
                                {log.eventType}
                              </span>
                              <strong className="text-slate-900 dark:text-white">
                                {log.city}
                                {log.region ? `, ${log.region}` : ''} · {log.country}
                              </strong>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  log.riskLevel === 'High Risk'
                                    ? 'bg-rose-600 text-white'
                                    : log.riskLevel === 'Watchlist'
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                }`}
                              >
                                Risk {log.riskScore}/100 · {log.riskLevel}
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                {formatDate(log.createdAt)}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              {mapHref && (
                                <a
                                  href={mapHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-[10px] font-bold inline-flex items-center gap-1"
                                >
                                  <MapPin className="w-3 h-3" />
                                  <span>Google Maps</span>
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  updateLoginSecurityLog(log.id, { reviewStatus: 'Verified Safe' });
                                  loadAll();
                                  flash(`Marked access log ${log.id} (${log.city}) as Verified Safe.`);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold"
                              >
                                Mark Safe ✓
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                            <div>
                              IP: <strong>{log.ipAddress}</strong>
                              {log.asn ? ` (${log.asn})` : ''}
                            </div>
                            <div>
                              SIM/ISP: <strong className="text-amber-800 dark:text-amber-300">{log.simCarrier || log.isp}</strong>
                              {log.connectionType ? ` · ${log.connectionType}` : ''}
                            </div>
                            <div>
                              Device: <strong>{log.deviceId}</strong> · {log.deviceType} ({log.osBrowser})
                            </div>
                            <div>
                              Source: {log.locationSource}
                              {log.effectiveNetwork && log.effectiveNetwork !== 'Standard' ? ` · ${log.effectiveNetwork}` : ''}
                              {log.latitude !== undefined && log.longitude !== undefined
                                ? ` · (${log.latitude}, ${log.longitude})`
                                : ''}
                            </div>
                          </div>

                          {log.flags.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {log.flags.map((flag, i) => (
                                <span
                                  key={i}
                                  className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-mono text-[10px] font-bold inline-flex items-center gap-1"
                                >
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>{flag}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Bottom 2-Column Grid: Profile Control Form + Direct Alert & Email */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Profile & Limit Controls */}
                <form
                  onSubmit={handleSaveClientProfile}
                  className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Sliders className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>Edit Profile, Pre-Approved Cap, KYC &amp; Internal Notes</span>
                  </h4>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                        First Name
                      </label>
                      <input
                        type="text"
                        value={editFirstName}
                        onChange={(e) => setEditFirstName(e.target.value)}
                        className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                        Last Name
                      </label>
                      <input
                        type="text"
                        value={editLastName}
                        onChange={(e) => setEditLastName(e.target.value)}
                        className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                        City
                      </label>
                      <input
                        type="text"
                        value={editCity}
                        onChange={(e) => setEditCity(e.target.value)}
                        className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                        PAN Number
                      </label>
                      <input
                        type="text"
                        value={editPan}
                        onChange={(e) => setEditPan(e.target.value.toUpperCase())}
                        className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono uppercase text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                        Employment Type
                      </label>
                      <select
                        value={editEmployment}
                        onChange={(e) => setEditEmployment(e.target.value as EmploymentOption)}
                        className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      >
                        <option value="Salaried">Salaried</option>
                        <option value="Self Employed Professional">Self Employed Professional</option>
                        <option value="Business Owner / MSME">Business Owner / MSME</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                        Monthly Salary (₹)
                      </label>
                      <input
                        type="number"
                        step={5000}
                        value={editSalary}
                        onChange={(e) => setEditSalary(Number(e.target.value))}
                        className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                        My Profile Pre-Approved Cap (₹)
                      </label>
                      <div className="relative">
                        <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="number"
                          step={25000}
                          value={editLimit}
                          onChange={(e) => setEditLimit(Number(e.target.value))}
                          className="w-full pl-7 pr-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-amber-400 rounded-lg font-mono font-bold text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                        Preferred Lending Desk
                      </label>
                      <select
                        value={editPartner}
                        onChange={(e) => setEditPartner(e.target.value as any)}
                        className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      >
                        <option value="Best Match">Best Match</option>
                        <option value="Aditya Birla Capital">Aditya Birla Capital</option>
                        <option value="Axis Bank">Axis Bank</option>
                        <option value="Bajaj Finserv">Bajaj Finserv</option>
                        <option value="Piramal Finance">Piramal Finance</option>
                        <option value="Muthoot Finance">Muthoot Finance</option>
                        <option value="Si Creva Capital">Si Creva Capital</option>
                        <option value="Home Credit">Home Credit</option>
                        <option value="TVS Credit">TVS Credit</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                        KYC Status
                      </label>
                      <select
                        value={editKyc}
                        onChange={(e) => setEditKyc(e.target.value as any)}
                        className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      >
                        <option value="Pending KYC">Pending KYC</option>
                        <option value="Reviewing">Reviewing</option>
                        <option value="Verified">Verified</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                        Account Status
                      </label>
                      <select
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as any)}
                        className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      >
                        <option value="Active">Active</option>
                        <option value="Suspended">Suspended</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      Internal Admin Remarks / Call Notes
                    </label>
                    <textarea
                      rows={2}
                      value={editAdminNote}
                      onChange={(e) => setEditAdminNote(e.target.value)}
                      placeholder="Write call feedback, document requirement, or underwriter note..."
                      className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 text-amber-400 dark:text-slate-950 rounded-xl font-extrabold flex items-center justify-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    <span>Save &amp; Sync Client Profile Live</span>
                  </button>
                </form>

                {/* Direct Client Notification & Email Dispatch */}
                <form
                  onSubmit={handleSendDirectAlertAndEmail}
                  className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Send className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Send In-App Notice + Live Email to {selectedIntel.client.firstName}</span>
                    </h4>

                    <div className="flex flex-wrap gap-1.5">
                      {[
                        {
                          label: 'Apply Prompt',
                          title: 'Complete Your Loan Application for Fast Sanction',
                          body: `Dear ${selectedIntel.client.firstName}, your profile is registered with Udaan Finance (UF-901). Tap "Apply Loan" inside your portal to lock your best interest rate today with ₹0 advance fee.`,
                        },
                        {
                          label: 'KYC Verified',
                          title: 'KYC Profile Verified ✓ · Priority Review Active',
                          body: `Congratulations ${selectedIntel.client.firstName}! Our compliance team has verified your KYC profile. Your application is prioritized for quick partner review.`,
                        },
                        {
                          label: 'Location Check',
                          title: 'Action Required: Confirm Recent Login Location',
                          body: `Dear ${selectedIntel.client.firstName}, we detected a login from ${selectedIntel.latestLog?.city || 'a different city'}. Reply on WhatsApp or call our helpline to confirm so we can process your file.`,
                        },
                      ].map((tpl) => (
                        <button
                          key={tpl.label}
                          type="button"
                          onClick={() => {
                            setMsgTitle(tpl.title);
                            setMsgBody(tpl.body);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-950/50 text-slate-700 dark:text-slate-200 text-[10px] font-bold border border-slate-200 dark:border-slate-700"
                        >
                          + {tpl.label}
                        </button>
                      ))}
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                        Notification Title / Email Subject
                      </label>
                      <input
                        type="text"
                        required
                        value={msgTitle}
                        onChange={(e) => setMsgTitle(e.target.value)}
                        placeholder="e.g. Action Needed: Upload Bank Statement / Sanction Ready"
                        className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                        Message Body
                      </label>
                      <textarea
                        rows={5}
                        required
                        value={msgBody}
                        onChange={(e) => setMsgBody(e.target.value)}
                        placeholder="Write clear instructions for this client. It appears immediately in their Client App inbox and sends to their email..."
                        className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={sendingMsg}
                    className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-xl font-extrabold flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {sendingMsg
                        ? 'Dispatching Notice & Email...'
                        : `Send App Alert + Email (${selectedIntel.client.email || 'In-App'})`}
                    </span>
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {inspectDocModal && selectedIntel && (() => {
        const appForDoc = inspectDocModal.appId
          ? selectedIntel.apps.find((a) => a.id === inspectDocModal.appId) || selectedIntel.latestApp
          : selectedIntel.latestApp;
        const c = selectedIntel.client;
        const borrowerCtx: LightboxBorrowerContext = {
          fullName: appForDoc?.customer.fullName || `${c.firstName} ${c.lastName}`.trim(),
          mobile: appForDoc?.customer.mobile || c.phone,
          email: appForDoc?.customer.email || c.email,
          panNumber: appForDoc?.customer.panNumber || c.panNumber,
          aadhaarLast4: appForDoc?.customer.aadhaarLast4,
          dob: appForDoc?.customer.dob,
          gender: appForDoc?.customer.gender,
          residenceType: appForDoc?.customer.residenceType,
          currentAddress: appForDoc?.customer.currentAddress || c.city,
          city: appForDoc?.customer.city || c.city,
          state: appForDoc?.customer.state,
          pincode: appForDoc?.customer.pincode,
          employmentType: appForDoc?.financials.employmentType || c.employmentType,
          employerName: appForDoc?.financials.employerOrBusinessName,
          monthlyIncome: appForDoc?.financials.monthlyInHandIncome || c.monthlySalary,
          cibilScore: appForDoc?.financials.estimatedCibilScore,
          bankName:
            appForDoc?.disbursalChecklist?.disbursalBankName ||
            appForDoc?.financials.salaryCreditBank ||
            c.bankStatementBankName,
          bankAccountLast4: appForDoc?.disbursalChecklist?.bankAccountLast4,
          ifscCode: appForDoc?.disbursalChecklist?.ifscCode,
          pennyDropVerified: appForDoc?.disbursalChecklist?.pennyDropVerified,
          applicationId: appForDoc?.id,
        };
        return (
          <AdminDocumentLightbox
            doc={inspectDocModal.doc}
            borrower={borrowerCtx}
            onClose={() => setInspectDocModal(null)}
            onVerifyAndLock={(note) => {
              if (inspectDocModal.gateType === 'selfie') {
                handleReviewSelfie(selectedIntel, 'Verified');
              } else if (inspectDocModal.gateType === 'bank') {
                handleReviewBankStatement(selectedIntel, 'Verified');
              } else {
                if (appForDoc) {
                  updateApplication(appForDoc.id, {
                    documents: appForDoc.documents.map((d) =>
                      d.id === inspectDocModal.doc.id ||
                      d.name.toLowerCase() === inspectDocModal.doc.name.toLowerCase()
                        ? {
                            ...d,
                            status: 'Verified',
                            reviewNote: note || 'Verified & Locked by Admin',
                          }
                        : d
                    ),
                  });
                }
                if (c.kycDocuments && c.kycDocuments.length > 0) {
                  updateRegisteredClient(c.id, {
                    kycDocuments: c.kycDocuments.map((d) =>
                      d.id === inspectDocModal.doc.id ||
                      d.name.toLowerCase() === inspectDocModal.doc.name.toLowerCase()
                        ? {
                            ...d,
                            status: 'Verified',
                            reviewNote: note || 'Verified & Locked by Admin',
                          }
                        : d
                    ),
                  });
                }
                loadAll();
                flash(`Verified & Locked ${inspectDocModal.doc.name} ✓`);
              }
              setInspectDocModal(null);
            }}
            onEnableReupload={(note) => {
              if (inspectDocModal.gateType === 'selfie') {
                handleReviewSelfie(selectedIntel, 'Re-upload Requested');
              } else if (inspectDocModal.gateType === 'bank') {
                handleReviewBankStatement(selectedIntel, 'Re-upload Requested');
              } else {
                if (appForDoc) {
                  updateApplication(appForDoc.id, {
                    documents: appForDoc.documents.map((d) =>
                      d.id === inspectDocModal.doc.id ||
                      d.name.toLowerCase() === inspectDocModal.doc.name.toLowerCase()
                        ? {
                            ...d,
                            status: 'Re-upload Requested',
                            reviewNote: note || 'Re-upload enabled by Admin',
                          }
                        : d
                    ),
                  });
                }
                if (c.kycDocuments && c.kycDocuments.length > 0) {
                  updateRegisteredClient(c.id, {
                    kycDocuments: c.kycDocuments.map((d) =>
                      d.id === inspectDocModal.doc.id ||
                      d.name.toLowerCase() === inspectDocModal.doc.name.toLowerCase()
                        ? {
                            ...d,
                            status: 'Re-upload Requested',
                            reviewNote: note || 'Re-upload enabled by Admin',
                          }
                        : d
                    ),
                  });
                }
                loadAll();
                flash(`Re-upload enabled for ${inspectDocModal.doc.name}.`);
              }
              setInspectDocModal(null);
            }}
            onAdminUploadReplacement={async (file, markVerified, reviewNote) => {
              await handleAdminUploadForClient(selectedIntel, {
                file,
                slotKey: `lightbox-360-${inspectDocModal.doc.id}`,
                docName: inspectDocModal.doc.name,
                category:
                  (inspectDocModal.doc.category as DocumentItem['category']) || 'Identity Proof',
                existingDocId: inspectDocModal.gateType ? undefined : inspectDocModal.doc.id,
                appId: inspectDocModal.appId,
                markVerified,
                reviewNote,
              });
              setInspectDocModal(null);
            }}
          />
        );
      })()}
    </div>
  );
};
