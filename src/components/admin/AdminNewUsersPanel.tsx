import React, { useEffect, useMemo, useState } from 'react';
import {
  DuplicateLoanAttempt,
  LoanApplication,
  LoginSecurityLog,
  RegisteredClient,
} from '../../types/loan';
import {
  formatDate,
  formatINR,
  formatINRShort,
  formatIstCalendarLabel,
  getIstDateKey,
  getLastNDaysIstKeys,
  getLiveIstClockLabel,
  getStatusMeta,
  getTodayIstKey,
  getYesterdayIstKey,
} from '../../utils/formatters';
import { getDuplicateColumnMeta } from '../../utils/duplicateLoanGuard';
import {
  ADMIN_WHATSAPP_TEMPLATES,
  AdminWhatsAppTemplateId,
  buildAdminWhatsAppTemplateHref,
} from '../../utils/adminWhatsappTemplates';
import {
  syncWithServerPortalState,
  updateApplication,
  updateRegisteredClient,
} from '../../utils/storage';
import {
  adminBlockEntityApi,
  adminUnblockEntityApi,
} from '../../utils/webhookClient';
import {
  AdminDocumentLightbox,
  LightboxBorrowerContext,
  LightboxDocumentInput,
} from './AdminDocumentLightbox';
import {
  adminUploadClientDocument,
} from '../../utils/adminDocUpload';
import { DocumentItem } from '../../types/loan';
import {
  Ban,
  Calendar,
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FileCheck2,
  FilePlus2,
  FileText,
  Image as ImageIcon,
  Landmark,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Unlock,
  Upload,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';

interface AdminNewUsersPanelProps {
  clients: RegisteredClient[];
  applications: LoanApplication[];
  duplicateAttempts: DuplicateLoanAttempt[];
  securityLogs: LoginSecurityLog[];
  onOpenApplication: (app: LoanApplication) => void;
  onCreateLoanForClient: (client: RegisteredClient) => void;
  onOpenClient360: (clientId: string) => void;
  onRefresh: () => void;
}

type DateFilterMode = 'today' | 'yesterday' | 'last7' | 'all' | 'custom';
type SegmentFilterMode = 'all' | 'no_loan' | 'has_loan' | 'docs_uploaded' | 'duplicate';

function cleanPhone10(raw?: string): string {
  return String(raw || '')
    .replace(/\D/g, '')
    .slice(-10);
}

export const AdminNewUsersPanel: React.FC<AdminNewUsersPanelProps> = ({
  clients,
  applications,
  duplicateAttempts,
  securityLogs,
  onOpenApplication,
  onCreateLoanForClient,
  onOpenClient360,
  onRefresh,
}) => {
  const [liveClock, setLiveClock] = useState<string>(() => getLiveIstClockLabel());
  const [dateMode, setDateMode] = useState<DateFilterMode>('today');
  const [customDateKey, setCustomDateKey] = useState<string>(() => getTodayIstKey());
  const [segmentFilter, setSegmentFilter] = useState<SegmentFilterMode>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [openWaClientId, setOpenWaClientId] = useState<string | null>(null);
  const [openNoteClientId, setOpenNoteClientId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [followUpDraft, setFollowUpDraft] = useState<string>('');
  const [priorityDraft, setPriorityDraft] = useState<RegisteredClient['adminPriorityTag']>('hot');
  const [refreshingServer, setRefreshingServer] = useState<boolean>(false);

  const [lightboxState, setLightboxState] = useState<{
    doc: LightboxDocumentInput;
    borrower: LightboxBorrowerContext;
    sourceApp?: LoanApplication;
    sourceDocId?: string;
    sourceClient?: RegisteredClient;
    clientGate?: 'selfie' | 'bank' | 'kyc_doc';
  } | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setLiveClock(getLiveIstClockLabel());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const todayKey = getTodayIstKey();
  const yesterdayKey = getYesterdayIstKey();
  const last7Keys = useMemo(() => getLastNDaysIstKeys(7), [todayKey]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 4000);
  };

  // Enrich each user with linked apps, documents (Aadhaar/PAN/Selfie/Bank), duplicate intel & security log
  const enrichedUsers = useMemo(() => {
    const sorted = [...clients].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return sorted.map((client) => {
      const cPhone = cleanPhone10(client.phone);
      const cEmail = client.email.trim().toLowerCase();
      const cPan = (client.panNumber || '').trim().toUpperCase();

      const linkedApps = applications
        .filter((app) => {
          const aPhone = cleanPhone10(app.customer?.mobile);
          const aEmail = (app.customer?.email || '').trim().toLowerCase();
          const aPan = (app.customer?.panNumber || '').trim().toUpperCase();
          return (
            (cPhone.length === 10 && aPhone === cPhone) ||
            (Boolean(cEmail) && aEmail === cEmail) ||
            (Boolean(cPan) && cPan.length === 10 && aPan === cPan)
          );
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const latestApp = linkedApps[0];
      const latestLog = securityLogs.find(
        (l) =>
          l.clientId === client.id ||
          (cPhone.length === 10 && cleanPhone10(l.phone) === cPhone) ||
          (Boolean(cEmail) && (l.email || '').trim().toLowerCase() === cEmail)
      );

      // Find Aadhaar, PAN, Selfie, Bank docs across linked apps AND pre-loan client.kycDocuments
      const allAppDocs: Array<{ doc: import('../../types/loan').DocumentItem; app?: LoanApplication; fromClient?: boolean }> = [
        ...linkedApps.flatMap((app) =>
          (app.documents || []).map((doc) => ({ doc, app, fromClient: false }))
        ),
        ...(client.kycDocuments || []).map((doc) => ({
          doc,
          app: latestApp,
          fromClient: true,
        })),
      ];
      const aadhaarFrontEntry =
        allAppDocs.find(
          (d) => /aadhaar.*front|front.*aadhaar/i.test(d.doc.name) && d.doc.status !== 'Not Uploaded' && Boolean(d.doc.fileDataUrl)
        ) ||
        allAppDocs.find(
          (d) =>
            (/aadhaar.*front|front.*aadhaar/i.test(d.doc.name) ||
              (/aadhaar|uid/i.test(d.doc.name) && !/back/i.test(d.doc.name))) &&
            d.doc.status !== 'Not Uploaded'
        ) ||
        allAppDocs.find(
          (d) =>
            /aadhaar.*front|front.*aadhaar/i.test(d.doc.name) ||
            (/aadhaar|uid/i.test(d.doc.name) && !/back/i.test(d.doc.name))
        );
      const aadhaarBackEntry =
        allAppDocs.find(
          (d) => /aadhaar.*back|back.*aadhaar/i.test(d.doc.name) && d.doc.status !== 'Not Uploaded' && Boolean(d.doc.fileDataUrl)
        ) ||
        allAppDocs.find(
          (d) => /aadhaar.*back|back.*aadhaar/i.test(d.doc.name) && d.doc.status !== 'Not Uploaded'
        ) ||
        allAppDocs.find((d) => /aadhaar.*back|back.*aadhaar/i.test(d.doc.name));
      const panEntry =
        allAppDocs.find(
          (d) => /\bpan\b/i.test(d.doc.name) && d.doc.status !== 'Not Uploaded' && Boolean(d.doc.fileDataUrl)
        ) ||
        allAppDocs.find(
          (d) => /\bpan\b/i.test(d.doc.name) && d.doc.status !== 'Not Uploaded'
        ) ||
        allAppDocs.find((d) => /\bpan\b/i.test(d.doc.name));
      const selfieEntry = allAppDocs.find(
        (d) => /selfie|liveness|face/i.test(d.doc.name) && d.doc.status !== 'Not Uploaded'
      );
      const bankEntry =
        allAppDocs.find(
          (d) =>
            (d.doc.category === 'Banking' || /bank statement/i.test(d.doc.name)) &&
            d.doc.status !== 'Not Uploaded' &&
            Boolean(d.doc.fileDataUrl)
        ) ||
        allAppDocs.find(
          (d) => (d.doc.category === 'Banking' || /bank statement/i.test(d.doc.name)) && d.doc.status !== 'Not Uploaded'
        );

      const hasAadhaarFrontDoc = Boolean(aadhaarFrontEntry && aadhaarFrontEntry.doc.status !== 'Not Uploaded');
      const hasAadhaarBackDoc = Boolean(aadhaarBackEntry && aadhaarBackEntry.doc.status !== 'Not Uploaded');
      const hasPanDoc = Boolean(panEntry && panEntry.doc.status !== 'Not Uploaded');
      const hasSelfieDoc = Boolean(client.kycSelfieDataUrl || selfieEntry?.doc.fileDataUrl || client.kycSelfieCapturedAt);
      const hasBankDoc = Boolean(
        client.bankStatementFileDataUrl ||
          client.bankStatementUploadedAt ||
          (bankEntry && bankEntry.doc.status !== 'Not Uploaded')
      );
      const hasAnyPreview = Boolean(
        aadhaarFrontEntry?.doc.fileDataUrl ||
          aadhaarBackEntry?.doc.fileDataUrl ||
          panEntry?.doc.fileDataUrl ||
          client.kycSelfieDataUrl ||
          selfieEntry?.doc.fileDataUrl ||
          client.bankStatementFileDataUrl ||
          bankEntry?.doc.fileDataUrl
      );
      const docsUploadedCount = [
        hasAadhaarFrontDoc,
        hasAadhaarBackDoc,
        hasPanDoc,
        hasSelfieDoc,
        hasBankDoc,
      ].filter(Boolean).length;

      const dupMeta = latestApp
        ? getDuplicateColumnMeta(latestApp, applications, duplicateAttempts)
        : null;

      const matchingBlockedAttempts = duplicateAttempts.filter((att) => {
        const m = cleanPhone10(att.mobile);
        const e = (att.email || '').trim().toLowerCase();
        const p = (att.panNumber || '').trim().toUpperCase();
        return (
          (cPhone.length === 10 && m === cPhone) ||
          (Boolean(cEmail) && e === cEmail) ||
          (Boolean(cPan) && p === cPan)
        );
      });

      const hasDuplicateFlag = Boolean(
        dupMeta?.hasDuplicateFlag || linkedApps.length > 1 || matchingBlockedAttempts.length > 0
      );

      const istDateKey = getIstDateKey(client.createdAt);

      return {
        client,
        istDateKey,
        linkedApps,
        latestApp,
        latestLog,
        aadhaarFrontEntry,
        aadhaarBackEntry,
        panEntry,
        selfieEntry,
        bankEntry,
        hasAadhaarFrontDoc,
        hasAadhaarBackDoc,
        hasPanDoc,
        hasSelfieDoc,
        hasBankDoc,
        hasAnyPreview,
        docsUploadedCount,
        dupMeta,
        matchingBlockedAttempts,
        hasDuplicateFlag,
      };
    });
  }, [clients, applications, duplicateAttempts, securityLogs]);

  // Day-wise counts for KPI cards & 7-day calendar grid
  const kpiStats = useMemo(() => {
    const todayUsers = enrichedUsers.filter((u) => u.istDateKey === todayKey);
    const yesterdayUsers = enrichedUsers.filter((u) => u.istDateKey === yesterdayKey);
    const last7Users = enrichedUsers.filter((u) => last7Keys.includes(u.istDateKey));

    const dailyBreakdown = last7Keys.map((key) => {
      const dayUsers = enrichedUsers.filter((u) => u.istDateKey === key);
      const withLoan = dayUsers.filter((u) => u.linkedApps.length > 0).length;
      const withDocs = dayUsers.filter((u) => u.docsUploadedCount > 0).length;
      return {
        dateKey: key,
        label: formatIstCalendarLabel(key),
        usersCount: dayUsers.length,
        withLoan,
        withDocs,
      };
    });

    const todayDocs = todayUsers.filter((u) => u.docsUploadedCount > 0).length;
    const todayLoans = todayUsers.filter((u) => u.linkedApps.length > 0).length;

    return {
      todayCount: todayUsers.length,
      todayLoans,
      todayProfileOnly: Math.max(0, todayUsers.length - todayLoans),
      todayDocs,
      yesterdayCount: yesterdayUsers.length,
      yesterdayLoans: yesterdayUsers.filter((u) => u.linkedApps.length > 0).length,
      last7Count: last7Users.length,
      totalCount: enrichedUsers.length,
      dailyBreakdown,
    };
  }, [enrichedUsers, todayKey, yesterdayKey, last7Keys]);

  // Filter by dateMode + segmentFilter + searchQuery
  const dateFilteredUsers = useMemo(() => {
    return enrichedUsers.filter((u) => {
      if (dateMode === 'today') return u.istDateKey === todayKey;
      if (dateMode === 'yesterday') return u.istDateKey === yesterdayKey;
      if (dateMode === 'last7') return last7Keys.includes(u.istDateKey);
      if (dateMode === 'custom') return u.istDateKey === customDateKey;
      return true;
    });
  }, [enrichedUsers, dateMode, todayKey, yesterdayKey, last7Keys, customDateKey]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dateFilteredUsers.filter((u) => {
      if (segmentFilter === 'no_loan' && u.linkedApps.length > 0) return false;
      if (segmentFilter === 'has_loan' && u.linkedApps.length === 0) return false;
      if (segmentFilter === 'docs_uploaded' && u.docsUploadedCount === 0) return false;
      if (segmentFilter === 'duplicate' && !u.hasDuplicateFlag) return false;

      if (q) {
        const hay = `${u.client.id} ${u.client.firstName} ${u.client.lastName} ${u.client.phone} ${u.client.email} ${u.client.panNumber || ''} ${u.client.city} ${u.latestApp?.id || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dateFilteredUsers, segmentFilter, searchQuery]);

  const buildBorrowerCtx = (
    u: (typeof enrichedUsers)[number]
  ): LightboxBorrowerContext => ({
    fullName: `${u.client.firstName} ${u.client.lastName}`.trim(),
    mobile: u.client.phone,
    email: u.client.email,
    panNumber: u.client.panNumber || u.latestApp?.customer.panNumber,
    aadhaarLast4: u.latestApp?.customer.aadhaarLast4,
    dob: u.latestApp?.customer.dob,
    gender: u.latestApp?.customer.gender,
    residenceType: u.latestApp?.customer.residenceType,
    currentAddress: u.latestApp?.customer.currentAddress,
    city: u.client.city,
    state: u.latestApp?.customer.state,
    pincode: u.latestApp?.customer.pincode,
    employmentType: u.client.employmentType,
    employerName: u.latestApp?.financials.employerOrBusinessName,
    monthlyIncome: u.client.monthlySalary,
    cibilScore: u.latestApp?.financials.estimatedCibilScore,
    bankName: u.client.bankStatementBankName || u.latestApp?.financials.salaryCreditBank,
    bankAccountLast4: u.latestApp?.disbursalChecklist?.bankAccountLast4,
    ifscCode: u.latestApp?.disbursalChecklist?.ifscCode,
    pennyDropVerified: u.latestApp?.disbursalChecklist?.pennyDropVerified,
    applicationId: u.latestApp?.id,
  });

  const handleOpenDocLightbox = (
    u: (typeof enrichedUsers)[number],
    docType: 'aadhaar_front' | 'aadhaar_back' | 'pan' | 'selfie' | 'bank'
  ) => {
    const borrower = buildBorrowerCtx(u);
    if (docType === 'aadhaar_front' || docType === 'aadhaar_back') {
      const isFront = docType === 'aadhaar_front';
      const entry = isFront ? u.aadhaarFrontEntry : u.aadhaarBackEntry;
      setLightboxState({
        doc: {
          id: entry?.doc.id || `${docType}-${u.client.id}`,
          name:
            entry?.doc.name ||
            (isFront ? 'Aadhaar Card (Front Side)' : 'Aadhaar Card (Back Side)'),
          category: entry?.doc.category || 'Identity Proof',
          fileName:
            entry?.doc.fileName ||
            (isFront ? 'Aadhaar_Front.jpg' : 'Aadhaar_Back.jpg'),
          fileSize: entry?.doc.fileSize,
          uploadedAt: entry?.doc.uploadedAt || u.client.createdAt,
          status: entry?.doc.status || 'Not Uploaded',
          fileDataUrl: entry?.doc.fileDataUrl,
          mimeType: entry?.doc.mimeType,
          reviewNote: entry?.doc.reviewNote,
        },
        borrower,
        sourceApp: entry?.app || u.latestApp,
        sourceDocId: entry?.doc.id,
        sourceClient: u.client,
        clientGate: 'kyc_doc',
      });
      return;
    }

    if (docType === 'pan') {
      const entry = u.panEntry;
      setLightboxState({
        doc: {
          id: entry?.doc.id || `pan-${u.client.id}`,
          name: entry?.doc.name || 'PAN Card Copy',
          category: entry?.doc.category || 'Identity Proof',
          fileName: entry?.doc.fileName || 'PAN_Card.jpg',
          fileSize: entry?.doc.fileSize,
          uploadedAt: entry?.doc.uploadedAt || u.client.createdAt,
          status: entry?.doc.status || 'Not Uploaded',
          fileDataUrl: entry?.doc.fileDataUrl,
          mimeType: entry?.doc.mimeType,
          reviewNote: entry?.doc.reviewNote,
        },
        borrower,
        sourceApp: entry?.app || u.latestApp,
        sourceDocId: entry?.doc.id,
        sourceClient: u.client,
        clientGate: 'kyc_doc',
      });
      return;
    }

    if (docType === 'selfie') {
      const entry = u.selfieEntry;
      const hasAnySelfie = Boolean(u.client.kycSelfieDataUrl || entry?.doc.fileDataUrl);
      setLightboxState({
        doc: {
          id: entry?.doc.id || `selfie-${u.client.id}`,
          name: 'Live Selfie / Face Liveness KYC',
          category: 'Identity Proof',
          fileName: entry?.doc.fileName || `Selfie_${u.client.id}.jpg`,
          fileSize: entry?.doc.fileSize || (hasAnySelfie ? 'Compressed Photo' : undefined),
          uploadedAt: u.client.kycSelfieCapturedAt || entry?.doc.uploadedAt || u.client.createdAt,
          status: hasAnySelfie
            ? u.client.selfieStatus || entry?.doc.status || 'Pending Review'
            : 'Not Uploaded',
          fileDataUrl: u.client.kycSelfieDataUrl || entry?.doc.fileDataUrl,
          mimeType: 'image/jpeg',
          reviewNote: entry?.doc.reviewNote,
        },
        borrower,
        sourceApp: entry?.app || u.latestApp,
        sourceDocId: entry?.doc.id,
        sourceClient: u.client,
        clientGate: 'selfie',
      });
      return;
    }

    const entry = u.bankEntry;
    const hasAnyBank = Boolean(
      u.client.bankStatementUploadedAt ||
        u.client.bankStatementFileDataUrl ||
        (entry && entry.doc.status !== 'Not Uploaded')
    );
    setLightboxState({
      doc: {
        id: entry?.doc.id || `bank-${u.client.id}`,
        name:
          u.client.bankStatementPeriod || entry?.doc.name || '6 Months Bank Account Statement',
        category: 'Banking',
        fileName: u.client.bankStatementFileName || entry?.doc.fileName || 'Bank_Statement.pdf',
        fileSize: u.client.bankStatementFileSize || entry?.doc.fileSize,
        uploadedAt: u.client.bankStatementUploadedAt || entry?.doc.uploadedAt || u.client.createdAt,
        status: hasAnyBank
          ? u.client.bankStatementStatus || entry?.doc.status || 'Pending Review'
          : 'Not Uploaded',
        fileDataUrl: u.client.bankStatementFileDataUrl || entry?.doc.fileDataUrl,
        mimeType: u.client.bankStatementMimeType || entry?.doc.mimeType,
        reviewNote: entry?.doc.reviewNote,
      },
      borrower,
      sourceApp: entry?.app || u.latestApp,
      sourceDocId: entry?.doc.id,
      sourceClient: u.client,
      clientGate: 'bank',
    });
  };

  const handleQuickVerifyKyc = (client: RegisteredClient) => {
    const nextStatus = client.kycStatus === 'Verified' ? 'Pending KYC' : 'Verified';
    updateRegisteredClient(client.id, { kycStatus: nextStatus });
    onRefresh();
    showToast(
      `${client.firstName} ${client.lastName} KYC marked "${nextStatus}" — synced to client immediately.`
    );
  };

  const handleVerifyAllUserDocsAndKyc = (u: (typeof enrichedUsers)[number]) => {
    const { client, linkedApps } = u;
    const nowLabel = 'Batch verified & locked by Admin';

    linkedApps.forEach((app) => {
      const nextDocs = (app.documents || []).map((doc) =>
        doc.status !== 'Not Uploaded'
          ? {
              ...doc,
              status: 'Verified' as const,
              reviewNote: doc.reviewNote || nowLabel,
            }
          : doc
      );
      updateApplication(app.id, { documents: nextDocs });
    });

    const nextClientDocs = (client.kycDocuments || []).map((doc) =>
      doc.status !== 'Not Uploaded'
        ? {
            ...doc,
            status: 'Verified' as const,
            reviewNote: doc.reviewNote || nowLabel,
          }
        : doc
    );

    updateRegisteredClient(client.id, {
      kycStatus: 'Verified',
      ...(nextClientDocs.length > 0 ? { kycDocuments: nextClientDocs } : {}),
      ...(client.kycSelfieDataUrl || client.kycSelfieCapturedAt ? { selfieStatus: 'Verified' } : {}),
      ...(client.bankStatementFileDataUrl || client.bankStatementUploadedAt
        ? { bankStatementStatus: 'Verified' }
        : {}),
      ...(client.gpsVerifiedCity ? { gpsStatus: 'Verified' } : {}),
      adminNote: 'All uploaded KYC documents & profile batch-verified in 1 tap by Admin.',
    });

    onRefresh();
    showToast(
      `✓ Verified & Locked all uploaded docs + KYC for ${client.firstName} ${client.lastName}!`
    );
  };

  const escapeCsvCell = (raw: string | number | boolean | undefined): string => {
    const str = String(raw ?? '').replace(/\r?\n/g, ' ').trim();
    const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const handleExportCsv = () => {
    const headers = [
      'Client ID',
      'IST Date',
      'Full Name',
      'Mobile',
      'Email',
      'City',
      'PAN',
      'Employment',
      'Monthly Salary',
      'KYC Status',
      'Docs Uploaded (/4)',
      'Latest Loan ID',
      'Loan Type',
      'Requested Amount',
      'Loan Status',
      'Duplicate Flag',
    ];
    const rows = filteredUsers.map((u) => [
      u.client.id,
      u.istDateKey,
      `${u.client.firstName} ${u.client.lastName}`.trim(),
      cleanPhone10(u.client.phone) || u.client.phone,
      u.client.email,
      u.client.city,
      u.client.panNumber || u.latestApp?.customer.panNumber || '',
      u.client.employmentType,
      u.client.monthlySalary,
      u.client.kycStatus,
      u.docsUploadedCount,
      u.latestApp?.id || 'Profile Only',
      u.latestApp?.loanRequest.loanType || '',
      u.latestApp?.loanRequest.requestedAmount || 0,
      u.latestApp ? getStatusMeta(u.latestApp.status).label : 'No Loan Yet',
      u.hasDuplicateFlag ? 'YES' : 'NO',
    ]);

    const csvString =
      '\uFEFF' +
      [headers, ...rows]
        .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
        .join('\n');

    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `udaan_users_${dateMode}_${todayKey}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Downloaded ${filteredUsers.length} users to CSV (Excel-ready)!`);
  };

  const handleCopyWhatsappDailySummary = () => {
    const cohortLabel =
      dateMode === 'today'
        ? `Aaj (${formatIstCalendarLabel(todayKey)})`
        : dateMode === 'yesterday'
        ? `Kal (${formatIstCalendarLabel(yesterdayKey)})`
        : dateMode === 'custom'
        ? formatIstCalendarLabel(customDateKey)
        : dateMode === 'last7'
        ? 'Last 7 Days (IST)'
        : 'All Registered Users';

    const lines = [
      `*📊 Udaan Finance · Daily New Users Summary*`,
      `Cohort: *${cohortLabel}* | Filtered: *${filteredUsers.length} Users*`,
      `• Aaj Total: *${kpiStats.todayCount}* (${kpiStats.todayLoans} Loan · ${kpiStats.todayDocs} Docs)`,
      `• Kal Total: *${kpiStats.yesterdayCount}* (${kpiStats.yesterdayLoans} Loan)`,
      ``,
      ...filteredUsers.slice(0, 15).map((u, idx) => {
        const name = `${u.client.firstName} ${u.client.lastName}`.trim();
        const phone = cleanPhone10(u.client.phone) || u.client.phone;
        const loanTxt = u.latestApp
          ? `${u.latestApp.id} (${formatINRShort(u.latestApp.loanRequest.requestedAmount)} · ${getStatusMeta(u.latestApp.status).label})`
          : 'No Loan Yet';
        return `${idx + 1}. *${name}* (+91 ${phone}) · ${u.client.city} · Docs ${u.docsUploadedCount}/4 · ${loanTxt}`;
      }),
    ];
    if (filteredUsers.length > 15) {
      lines.push(`...and ${filteredUsers.length - 15} more in Admin Panel.`);
    }

    if (navigator.clipboard) {
      void navigator.clipboard.writeText(lines.join('\n'));
      showToast(`Copied WhatsApp Daily Summary (${filteredUsers.length} users) to clipboard!`);
    }
  };

  const [blockingClientId, setBlockingClientId] = useState<string | null>(null);

  const handleFullBlockOrUnblockUser = async (u: (typeof enrichedUsers)[number]) => {
    const { client, latestLog } = u;
    const isBlocked = client.accountStatus === 'Suspended';
    setBlockingClientId(client.id);
    try {
      if (isBlocked) {
        await adminUnblockEntityApi({
          clientId: client.id,
          phone: client.phone,
          email: client.email,
          restoreAccount: true,
        });
        await syncWithServerPortalState({ isAdmin: true });
        onRefresh();
        showToast(
          `✓ Unblocked ${client.firstName} ${client.lastName}: Website, App & Login restored immediately.`
        );
      } else {
        const res = await adminBlockEntityApi({
          clientId: client.id,
          clientName: `${client.firstName} ${client.lastName}`.trim(),
          phone: client.phone,
          email: client.email,
          panNumber: client.panNumber,
          ipAddress: latestLog?.ipAddress,
          deviceId: latestLog?.deviceId,
          blockWebsite: true,
          blockLogin: true,
          blockLoanApply: true,
          reason: `Blocked by Admin from New Users Desk (${latestLog?.city || client.city}).`,
        });
        await syncWithServerPortalState({ isAdmin: true });
        onRefresh();
        showToast(
          res.skippedSelfIpWarning
            ? `Blocked ${client.firstName} ${client.lastName}'s Account/Device/Phone (${res.skippedSelfIpWarning}).`
            : `Blocked ${client.firstName} ${client.lastName}: IP + Device + App + Website locked immediately!`
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Block/Unblock action failed');
    } finally {
      setBlockingClientId(null);
    }
  };

  const handleSaveQuickNote = (client: RegisteredClient) => {
    updateRegisteredClient(client.id, {
      adminFollowUpNote: noteDraft.trim() || undefined,
      adminFollowUpAt: followUpDraft || undefined,
      adminPriorityTag: priorityDraft,
    });
    setOpenNoteClientId(null);
    onRefresh();
    showToast(`Saved follow-up note & priority for ${client.firstName} ${client.lastName}.`);
  };

  return (
    <div className="space-y-5">
      {toastMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{toastMsg}</span>
          </span>
        </div>
      )}

      {/* Live IST Calendar Header */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-300/80 dark:border-slate-800 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded bg-amber-400 text-slate-950 font-black text-[10px] uppercase tracking-wider inline-flex items-center gap-1">
                <UserPlus className="w-3 h-3" />
                <span>New Users Live IST Desk</span>
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-mono font-bold text-[10px] inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>{liveClock} IST</span>
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
              Daily New Registrations, KYC Docs &amp; Instant CRM (Today / Yesterday / Calendar)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Exact Indian Standard Time (Asia/Kolkata) calendar grouping. View Aadhaar / PAN / Selfie / Bank PDFs, verify KYC, send WhatsApp updates, or open 360° profile without confusion.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={refreshingServer}
              onClick={async () => {
                setRefreshingServer(true);
                try {
                  await syncWithServerPortalState({ isAdmin: true });
                  onRefresh();
                  showToast('Fetched latest registered users & KYC documents from server.');
                } finally {
                  setRefreshingServer(false);
                }
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingServer ? 'animate-spin' : ''}`} />
              <span>{refreshingServer ? 'Refreshing...' : 'Refresh Server Users'}</span>
            </button>

            <button
              type="button"
              disabled={filteredUsers.length === 0}
              onClick={handleExportCsv}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-black inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV (Excel)</span>
            </button>

            <button
              type="button"
              onClick={handleCopyWhatsappDailySummary}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5 text-amber-400" />
              <span>Copy WA Summary</span>
            </button>

            <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100">
              <Calendar className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="whitespace-nowrap">Pick Date:</span>
              <input
                type="date"
                value={customDateKey}
                max={todayKey}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) {
                    setCustomDateKey(val);
                    setDateMode('custom');
                  }
                }}
                className="bg-transparent font-mono text-xs text-slate-900 dark:text-white focus:outline-none"
              />
            </label>
          </div>
        </div>

        {/* 4 Summary KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setDateMode('today')}
            className={`p-3.5 rounded-xl border text-left transition-all ${
              dateMode === 'today'
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 ring-1 ring-amber-400'
                : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 hover:border-amber-400'
            }`}
          >
            <span className="text-[11px] font-bold text-amber-900 dark:text-amber-300 block">
              New Today (Aaj Aaye)
            </span>
            <div className="flex items-baseline justify-between mt-1">
              <strong className="text-2xl font-black font-mono text-slate-950 dark:text-white tabular-nums">
                {kpiStats.todayCount}
              </strong>
              <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                {kpiStats.todayLoans} Loan · {kpiStats.todayProfileOnly} Reg Only
              </span>
            </div>
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 block mt-0.5">
              {formatIstCalendarLabel(todayKey)} · {kpiStats.todayDocs} Docs Uploaded
            </span>
          </button>

          <button
            type="button"
            onClick={() => setDateMode('yesterday')}
            className={`p-3.5 rounded-xl border text-left transition-all ${
              dateMode === 'yesterday'
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 ring-1 ring-amber-400'
                : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 hover:border-amber-400'
            }`}
          >
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
              New Yesterday (Kal)
            </span>
            <div className="flex items-baseline justify-between mt-1">
              <strong className="text-2xl font-black font-mono text-slate-950 dark:text-white tabular-nums">
                {kpiStats.yesterdayCount}
              </strong>
              <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                {kpiStats.yesterdayLoans} Applied Loan
              </span>
            </div>
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 block mt-0.5">
              {formatIstCalendarLabel(yesterdayKey)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setDateMode('last7')}
            className={`p-3.5 rounded-xl border text-left transition-all ${
              dateMode === 'last7'
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 ring-1 ring-amber-400'
                : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 hover:border-amber-400'
            }`}
          >
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
              Last 7 Days (IST)
            </span>
            <div className="flex items-baseline justify-between mt-1">
              <strong className="text-2xl font-black font-mono text-slate-950 dark:text-white tabular-nums">
                {kpiStats.last7Count}
              </strong>
              <span className="text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                Weekly Cohort
              </span>
            </div>
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 block mt-0.5">
              Rolling 7 IST Calendar Days
            </span>
          </button>

          <button
            type="button"
            onClick={() => setDateMode('all')}
            className={`p-3.5 rounded-xl border text-left transition-all ${
              dateMode === 'all'
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 ring-1 ring-amber-400'
                : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 hover:border-amber-400'
            }`}
          >
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
              All Registered Users
            </span>
            <div className="flex items-baseline justify-between mt-1">
              <strong className="text-2xl font-black font-mono text-slate-950 dark:text-white tabular-nums">
                {kpiStats.totalCount}
              </strong>
              <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                Full Directory
              </span>
            </div>
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 block mt-0.5">
              Complete Client Ledger
            </span>
          </button>
        </div>

        {/* 7-Day Day-Wise Calendar Strip */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <CalendarDays className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Last 7 Days IST Calendar Breakdown (Click any day to filter):</span>
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {kpiStats.dailyBreakdown.map((day) => {
              const isSelected =
                (dateMode === 'today' && day.dateKey === todayKey) ||
                (dateMode === 'yesterday' && day.dateKey === yesterdayKey) ||
                (dateMode === 'custom' && customDateKey === day.dateKey);
              return (
                <button
                  key={day.dateKey}
                  type="button"
                  onClick={() => {
                    if (day.dateKey === todayKey) {
                      setDateMode('today');
                    } else if (day.dateKey === yesterdayKey) {
                      setDateMode('yesterday');
                    } else {
                      setCustomDateKey(day.dateKey);
                      setDateMode('custom');
                    }
                  }}
                  className={`p-2.5 rounded-xl border text-left transition-all text-[11px] ${
                    isSelected
                      ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 border-slate-900 dark:border-amber-400 shadow-2xs'
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                  }`}
                >
                  <span className="font-bold block truncate text-[10px]">
                    {day.dateKey === todayKey
                      ? 'Aaj · Today'
                      : day.dateKey === yesterdayKey
                      ? 'Kal · Yesterday'
                      : day.dateKey.slice(5)}
                  </span>
                  <strong className="text-base font-black font-mono block mt-0.5 tabular-nums">
                    {day.usersCount} Users
                  </strong>
                  <span
                    className={`text-[10px] font-mono block ${
                      isSelected ? 'opacity-90' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {day.withLoan} Loans · {day.withDocs} Docs
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Search & Segment Filter Chips */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Name, Mobile, PAN, Client ID, City..."
              className="w-full min-h-[38px] pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {[
              { id: 'all' as const, label: `All (${dateFilteredUsers.length})` },
              {
                id: 'no_loan' as const,
                label: `No Loan Yet (${dateFilteredUsers.filter((u) => u.linkedApps.length === 0).length})`,
              },
              {
                id: 'has_loan' as const,
                label: `Has Loan (${dateFilteredUsers.filter((u) => u.linkedApps.length > 0).length})`,
              },
              {
                id: 'docs_uploaded' as const,
                label: `Docs Uploaded (${dateFilteredUsers.filter((u) => u.docsUploadedCount > 0).length})`,
              },
              {
                id: 'duplicate' as const,
                label: `Duplicate Flag (${dateFilteredUsers.filter((u) => u.hasDuplicateFlag).length})`,
              },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setSegmentFilter(chip.id)}
                className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition-colors ${
                  segmentFilter === chip.id
                    ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Filtered User Cards */}
      {filteredUsers.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
          <Users className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            No registered users matched for{' '}
            {dateMode === 'today'
              ? formatIstCalendarLabel(todayKey)
              : dateMode === 'yesterday'
              ? formatIstCalendarLabel(yesterdayKey)
              : dateMode === 'custom'
              ? formatIstCalendarLabel(customDateKey)
              : 'selected filters'}
            .
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Switch to &quot;Last 7 Days&quot; or &quot;All Registered Users&quot; above to browse earlier signups.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredUsers.map((u) => {
            const { client, latestApp, latestLog } = u;
            const fullName = `${client.firstName} ${client.lastName}`.trim();
            const phone10 = cleanPhone10(client.phone);
            const appStatusMeta = latestApp ? getStatusMeta(latestApp.status) : null;
            const isNoteOpen = openNoteClientId === client.id;
            const isWaOpen = openWaClientId === client.id;

            return (
              <div
                key={client.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs space-y-3.5 text-xs"
              >
                {/* Row 1: Identity, IST Registration Date & Badges */}
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-sm sm:text-base font-black text-slate-950 dark:text-white">
                        {fullName}
                      </strong>
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-300">
                        {client.id}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-black border ${
                          u.istDateKey === todayKey
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                            : u.istDateKey === yesterdayKey
                            ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {formatIstCalendarLabel(u.istDateKey)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          client.kycStatus === 'Verified'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                        }`}
                      >
                        KYC: {client.kycStatus}
                      </span>
                      {client.profileCompleted === false || !client.panNumber?.trim() || !client.city?.trim() ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold border bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700">
                          Profile Pending
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold border bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 border-sky-300 dark:border-sky-700">
                          Profile Complete
                        </span>
                      )}
                      {client.accountStatus === 'Suspended' && (
                        <span className="px-2 py-0.5 rounded bg-rose-600 text-white border border-rose-700 text-[10px] font-black inline-flex items-center gap-1">
                          <Ban className="w-3 h-3" />
                          <span>BLOCKED</span>
                        </span>
                      )}
                      {u.hasDuplicateFlag && (
                        <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-700 text-[10px] font-black inline-flex items-center gap-1">
                          <ShieldAlert className="w-3 h-3" />
                          <span>
                            Duplicate{u.matchingBlockedAttempts.length > 0 ? ` · ${u.matchingBlockedAttempts.length} Blocked` : ''}
                          </span>
                        </span>
                      )}
                      {client.adminPriorityTag && (
                        <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700 text-[10px] font-bold uppercase">
                          {client.adminPriorityTag === 'hot'
                            ? 'Hot Lead'
                            : client.adminPriorityTag === 'inclusion'
                            ? 'Priority / Docs'
                            : 'Warm Follow-Up'}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                      <span>+91 {phone10 || client.phone}</span>
                      <span>· {client.email}</span>
                      <span>· PAN: {client.panNumber || latestApp?.customer.panNumber || 'Not Entered'}</span>
                      <span>
                        · {client.city || 'City Pending'}
                        {client.pincode ? ` (${client.pincode})` : ''}
                      </span>
                      <span>· Registered: {formatDate(client.createdAt)} IST</span>
                    </div>

                    {latestLog && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                          IP City: {latestLog.city}
                          {latestLog.region ? `, ${latestLog.region}` : ''}
                        </span>
                        <span>IP: {latestLog.ipAddress}</span>
                        <span>SIM/ISP: {latestLog.simCarrier || latestLog.isp || 'Detected'}</span>
                        <span>
                          Device: {latestLog.deviceType} · {latestLog.osBrowser}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Linked Loan Box */}
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 shrink-0 min-w-[220px]">
                    {latestApp && appStatusMeta ? (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-black text-slate-900 dark:text-white">
                            {latestApp.id}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${appStatusMeta.badgeBg}`}
                          >
                            {appStatusMeta.label}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 font-semibold">
                          {latestApp.loanRequest.loanType} · {formatINR(latestApp.loanRequest.requestedAmount)}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          Partner: {latestApp.assignedPartner}
                          {u.linkedApps.length > 1 ? ` · ${u.linkedApps.length} Total Files` : ''}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300 block">
                          Profile Only (No Loan File Yet)
                        </span>
                        <strong className="text-xs font-mono text-slate-900 dark:text-white block">
                          Pre-Cap: {formatINRShort(client.preApprovedLimit)} · Sal {formatINRShort(client.monthlySalary)}/m
                        </strong>
                      </div>
                    )}
                  </div>
                </div>

                {/* Row 2: Client Documents Quick View & 1-Tap Admin Upload (Aadhaar Front/Back / PAN / Selfie / Bank) */}
                <div className="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1 mr-1">
                      <FileCheck2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>Docs ({u.docsUploadedCount}/5):</span>
                    </span>

                    {[
                      {
                        key: 'aadhaar_front' as const,
                        label: 'Aadhaar Front',
                        hasPreview: Boolean(u.aadhaarFrontEntry?.doc.fileDataUrl),
                        hasDoc: u.hasAadhaarFrontDoc,
                        icon: ImageIcon,
                      },
                      {
                        key: 'aadhaar_back' as const,
                        label: 'Aadhaar Back',
                        hasPreview: Boolean(u.aadhaarBackEntry?.doc.fileDataUrl),
                        hasDoc: u.hasAadhaarBackDoc,
                        icon: ImageIcon,
                      },
                      {
                        key: 'pan' as const,
                        label: 'PAN',
                        hasPreview: Boolean(u.panEntry?.doc.fileDataUrl),
                        hasDoc: u.hasPanDoc,
                        icon: FileText,
                      },
                      {
                        key: 'selfie' as const,
                        label: 'Selfie',
                        hasPreview: Boolean(client.kycSelfieDataUrl || u.selfieEntry?.doc.fileDataUrl),
                        hasDoc: u.hasSelfieDoc,
                        icon: UserCheck,
                      },
                      {
                        key: 'bank' as const,
                        label: 'Bank Stmt',
                        hasPreview: Boolean(
                          client.bankStatementFileDataUrl || u.bankEntry?.doc.fileDataUrl
                        ),
                        hasDoc: u.hasBankDoc,
                        icon: Landmark,
                      },
                    ].map((chip) => {
                      const IconComp = chip.icon;
                      return (
                        <button
                          key={chip.key}
                          type="button"
                          onClick={() => handleOpenDocLightbox(u, chip.key)}
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                            chip.hasPreview
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100'
                              : chip.hasDoc
                              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 text-amber-900 dark:text-amber-200 hover:bg-amber-100'
                              : 'bg-white dark:bg-slate-900 border-dashed border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-amber-400 hover:text-amber-800 dark:hover:text-amber-300'
                          }`}
                          title={
                            chip.hasPreview || chip.hasDoc
                              ? `Click to View / Replace ${chip.label}`
                              : `Click to Upload ${chip.label} as Admin`
                          }
                        >
                          {chip.hasPreview || chip.hasDoc ? (
                            <IconComp className="w-3.5 h-3.5" />
                          ) : (
                            <Upload className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                          )}
                          <span>
                            {chip.label}{' '}
                            {chip.hasPreview
                              ? '· View ✓'
                              : chip.hasDoc
                              ? '· Metadata'
                              : '· Upload'}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(u.docsUploadedCount > 0 || client.kycStatus !== 'Verified') && (
                      <button
                        type="button"
                        onClick={() => handleVerifyAllUserDocsAndKyc(u)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black inline-flex items-center gap-1.5 shadow-2xs"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Verify All Docs &amp; KYC ✓</span>
                      </button>
                    )}

                    {client.adminFollowUpNote && (
                      <span className="text-[11px] text-amber-900 dark:text-amber-300 font-semibold">
                        Note: {client.adminFollowUpNote}
                      </span>
                    )}
                  </div>
                </div>

                {/* Row 3: All CRM Actions (360° Desk, Verify KYC, Call, 5 WhatsApp Templates, Note, Create/Open Loan) */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenClient360(client.id)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] inline-flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Open 360° Desk</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleQuickVerifyKyc(client)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1.5 ${
                        client.kycStatus === 'Verified'
                          ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-500'
                          : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{client.kycStatus === 'Verified' ? 'KYC Verified ✓' : 'Verify KYC ✓'}</span>
                    </button>

                    {latestApp ? (
                      <button
                        type="button"
                        onClick={() => onOpenApplication(latestApp)}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-amber-400 font-bold text-[11px] inline-flex items-center gap-1.5"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Open Loan {latestApp.id}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onCreateLoanForClient(client)}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white font-bold text-[11px] inline-flex items-center gap-1.5"
                      >
                        <FilePlus2 className="w-3.5 h-3.5 text-amber-400" />
                        <span>Create Loan File</span>
                      </button>
                    )}

                    <a
                      href={`tel:+91${phone10}`}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-[11px] inline-flex items-center gap-1"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Call</span>
                    </a>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setOpenWaClientId(isWaOpen ? null : client.id)}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] inline-flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp Templates</span>
                      </button>

                      {isWaOpen && (
                        <div className="absolute left-0 mt-1.5 w-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl z-20 p-1.5 space-y-1">
                          {ADMIN_WHATSAPP_TEMPLATES.map((tpl) => (
                            <a
                              key={tpl.id}
                              href={buildAdminWhatsAppTemplateHref({
                                templateId: tpl.id as AdminWhatsAppTemplateId,
                                phone: client.phone,
                                clientName: fullName,
                                amount: latestApp?.loanRequest.requestedAmount || client.preApprovedLimit,
                                fileId: latestApp?.id,
                                partner: latestApp?.assignedPartner || client.preferredPartner,
                                statusLabel: latestApp ? getStatusMeta(latestApp.status).label : undefined,
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => setOpenWaClientId(null)}
                              className="block px-2.5 py-2 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-left"
                            >
                              <strong className="text-[11px] font-bold text-slate-900 dark:text-white block">
                                {tpl.shortLabel} · {tpl.label}
                              </strong>
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                                {tpl.description}
                              </span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (isNoteOpen) {
                          setOpenNoteClientId(null);
                        } else {
                          setNoteDraft(client.adminFollowUpNote || '');
                          setFollowUpDraft(client.adminFollowUpAt || '');
                          setPriorityDraft(client.adminPriorityTag || 'hot');
                          setOpenNoteClientId(client.id);
                        }
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-amber-400 text-slate-700 dark:text-slate-200 font-bold text-[11px] inline-flex items-center gap-1"
                    >
                      <StickyNote className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>Note / Reminder</span>
                    </button>

                    <button
                      type="button"
                      disabled={blockingClientId === client.id}
                      onClick={() => void handleFullBlockOrUnblockUser(u)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl font-bold text-[11px] inline-flex items-center gap-1 disabled:opacity-60 ${
                        client.accountStatus === 'Suspended'
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          : 'bg-rose-600 hover:bg-rose-700 text-white'
                      }`}
                    >
                      {client.accountStatus === 'Suspended' ? (
                        <>
                          <Unlock className="w-3.5 h-3.5" />
                          <span>{blockingClientId === client.id ? 'Wait...' : 'Unblock Everything'}</span>
                        </>
                      ) : (
                        <>
                          <Ban className="w-3.5 h-3.5" />
                          <span>{blockingClientId === client.id ? 'Blocking...' : 'Block (IP + App)'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {isNoteOpen && (
                  <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-slate-800/80 border border-amber-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-5">
                      <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
                        Follow-Up Note
                      </label>
                      <input
                        type="text"
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="e.g. Call at 4 PM for Aadhaar back photo"
                        className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
                        Priority Tag
                      </label>
                      <select
                        value={priorityDraft}
                        onChange={(e) =>
                          setPriorityDraft(e.target.value as RegisteredClient['adminPriorityTag'])
                        }
                        className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="hot">Hot Lead</option>
                        <option value="warm">Warm Follow-Up</option>
                        <option value="inclusion">Priority / Docs Ready</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
                        Reminder Time
                      </label>
                      <input
                        type="datetime-local"
                        value={followUpDraft}
                        onChange={(e) => setFollowUpDraft(e.target.value)}
                        className="w-full px-2 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[11px] text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-2 flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSaveQuickNote(client)}
                        className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpenNoteClientId(null)}
                        className="py-2 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {lightboxState && (
        <AdminDocumentLightbox
          doc={lightboxState.doc}
          borrower={lightboxState.borrower}
          onClose={() => setLightboxState(null)}
          onVerifyAndLock={(note) => {
            if (lightboxState.sourceApp && lightboxState.sourceDocId) {
              const nextDocs = lightboxState.sourceApp.documents.map((d) =>
                d.id === lightboxState.sourceDocId ||
                d.name.toLowerCase() === lightboxState.doc.name.toLowerCase()
                  ? {
                      ...d,
                      status: 'Verified' as const,
                      reviewNote: note || d.reviewNote || 'Verified & locked by Admin',
                    }
                  : d
              );
              updateApplication(lightboxState.sourceApp.id, { documents: nextDocs });
            }
            if (lightboxState.sourceClient && (lightboxState.clientGate === 'kyc_doc' || lightboxState.sourceClient.kycDocuments?.length)) {
              const updatedClientDocs = (lightboxState.sourceClient.kycDocuments || []).map((d) =>
                d.id === lightboxState.sourceDocId ||
                d.name.toLowerCase() === lightboxState.doc.name.toLowerCase()
                  ? {
                      ...d,
                      status: 'Verified' as const,
                      reviewNote: note || d.reviewNote || 'Verified & locked by Admin',
                    }
                  : d
              );
              updateRegisteredClient(lightboxState.sourceClient.id, {
                kycDocuments: updatedClientDocs,
              });
            }
            if (lightboxState.sourceClient && lightboxState.clientGate === 'selfie') {
              updateRegisteredClient(lightboxState.sourceClient.id, { selfieStatus: 'Verified' });
            } else if (lightboxState.sourceClient && lightboxState.clientGate === 'bank') {
              updateRegisteredClient(lightboxState.sourceClient.id, {
                bankStatementStatus: 'Verified',
              });
            }
            onRefresh();
            setLightboxState(null);
            showToast('Document marked Verified ✓ & locked immediately for client.');
          }}
          onEnableReupload={(note) => {
            if (lightboxState.sourceApp && lightboxState.sourceDocId) {
              const nextDocs = lightboxState.sourceApp.documents.map((d) =>
                d.id === lightboxState.sourceDocId ||
                d.name.toLowerCase() === lightboxState.doc.name.toLowerCase()
                  ? {
                      ...d,
                      status: 'Re-upload Requested' as const,
                      reviewNote: note || 'Please re-upload a clearer document photo/PDF',
                    }
                  : d
              );
              updateApplication(lightboxState.sourceApp.id, { documents: nextDocs });
            }
            if (lightboxState.sourceClient && (lightboxState.clientGate === 'kyc_doc' || lightboxState.sourceClient.kycDocuments?.length)) {
              const updatedClientDocs = (lightboxState.sourceClient.kycDocuments || []).map((d) =>
                d.id === lightboxState.sourceDocId ||
                d.name.toLowerCase() === lightboxState.doc.name.toLowerCase()
                  ? {
                      ...d,
                      status: 'Re-upload Requested' as const,
                      reviewNote: note || 'Please re-upload a clearer document photo/PDF',
                    }
                  : d
              );
              updateRegisteredClient(lightboxState.sourceClient.id, {
                kycDocuments: updatedClientDocs,
              });
            }
            if (lightboxState.sourceClient && lightboxState.clientGate === 'selfie') {
              updateRegisteredClient(lightboxState.sourceClient.id, {
                selfieStatus: 'Re-upload Requested',
              });
            } else if (lightboxState.sourceClient && lightboxState.clientGate === 'bank') {
              updateRegisteredClient(lightboxState.sourceClient.id, {
                bankStatementStatus: 'Re-upload Requested',
              });
            }
            onRefresh();
            setLightboxState(null);
            showToast('Re-upload enabled for client — synced live.');
          }}
          onAdminUploadReplacement={async (file, markVerified, reviewNote) => {
            const client = lightboxState.sourceClient;
            const res = await adminUploadClientDocument({
              file,
              docName: lightboxState.doc.name,
              category: (lightboxState.doc.category as DocumentItem['category']) || 'Identity Proof',
              markVerified,
              reviewNote,
              existingDocId: lightboxState.sourceDocId,
              client,
              targetApp: lightboxState.sourceApp,
            });
            onRefresh();
            setLightboxState(null);
            showToast(
              res.skippedReason
                ? `✓ ${res.savedDoc.name} recorded (${res.skippedReason})`
                : `✓ ${res.savedDoc.name} uploaded & synced live to client!`
            );
          }}
        />
      )}
    </div>
  );
};
