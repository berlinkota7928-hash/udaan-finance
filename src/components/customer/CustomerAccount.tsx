import React, { useState, useEffect, useRef } from 'react';
import { LoanApplication, LendingPartnerName, ClientNotification, DocumentItem } from '../../types/loan';
import { 
  getApplications, 
  getApplicationById, 
  getApplicationByMobileOrId, 
  updateApplication,
  setActiveCustomerId,
  getClientNotifications,
  markAllNotificationsRead,
  getWebsiteConfig,
  getAppConfig,
  getRegisteredClients,
  updateRegisteredClient,
  getShowLendingPartners,
} from '../../utils/storage';
import {
  isZeroProcessingFeeActive,
  sanitizeCustomerCopy,
  shouldShowRbi,
} from '../../utils/presentationFilter';
import { prepareDocumentPreviewDataUrl } from '../../utils/imageCompress';
import { 
  formatINR, 
  formatDate, 
  formatDateOnly, 
  getStatusMeta, 
  getPartnerBrandMeta 
} from '../../utils/formatters';
import {
  computeInterestScheduleMeta,
  computeKfsAndSchedule,
  deriveLoanAccountId,
  deriveUniqueQrToken,
  downloadOfflineHdDocument,
} from '../../utils/hdDocumentGenerator';
import { SanctionLetterModal } from './SanctionLetterModal';
import { OfficialMailAndAlertsModal } from './OfficialMailAndAlertsModal';
import {
  ActiveLoanServicingVault,
  CompanyDocFeePaymentCard,
  CreditFoirReadinessCard,
  PostSanctionDisbursalFlow,
  RmDigitalIdAndGrievanceDesk,
} from './LoanReadinessAndServicing';
import { useLanguage } from '../../utils/i18n';
import { speakGuideText } from '../../utils/audioGuide';
import { PartnerLogo } from '../common/BankLogos';
import { LiveSyncStatusIndicator } from '../common/LiveSyncStatusIndicator';
import { getShareableAppUrl } from '../../utils/usePWAInstall';
import confetti from 'canvas-confetti';
import { 
  Search, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  FileText, 
  Building2, 
  Download, 
  Upload, 
  AlertCircle, 
  Phone, 
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  ExternalLink,
  Info,
  Award,
  Bell,
  Mail,
  CheckCheck,
  Printer,
  Share2,
  ChevronDown,
  ChevronUp,
  Eye,
  X,
  Landmark,
  Camera,
  Lock,
  Languages,
  Volume2,
  Copy,
} from 'lucide-react';

interface CustomerAccountProps {
  initialSearchId?: string;
  onOpenApply: () => void;
  clientPortalMode?: boolean;
  cibilEnabled?: boolean;
  loggedInPhone?: string;
  loggedInEmail?: string;
  viewAllTrigger?: boolean;
}

export const CustomerAccount: React.FC<CustomerAccountProps> = ({
  initialSearchId,
  onOpenApply,
  clientPortalMode = false,
  cibilEnabled = false,
  loggedInPhone,
  loggedInEmail,
  viewAllTrigger,
}) => {
  const showCibilInfo = !clientPortalMode || cibilEnabled === true;
  const { lang, setLang, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState<string>(
    initialSearchId || (clientPortalMode ? loggedInPhone || '' : '')
  );
  const [activeApp, setActiveApp] = useState<LoanApplication | null>(null);
  const [allApps, setAllApps] = useState<LoanApplication[]>([]);
  const [notifications, setNotifications] = useState<ClientNotification[]>([]);
  const [showSanctionModal, setShowSanctionModal] = useState<boolean>(false);
  const [selectedMailNotif, setSelectedMailNotif] = useState<ClientNotification | null>(null);
  const [isUploadingDoc, setIsUploadingDoc] = useState<boolean>(false);
  const [newDocCategory, setNewDocCategory] = useState<string>('Income Proof');
  const [newDocName, setNewDocName] = useState<string>('Updated 3 Months Bank Statement');
  const [selectedAdditionalFile, setSelectedAdditionalFile] = useState<File | null>(null);
  const [uploadingAdditionalBusy, setUploadingAdditionalBusy] = useState<boolean>(false);
  const [additionalDocError, setAdditionalDocError] = useState<string | null>(null);
  const [quickDocUploadingId, setQuickDocUploadingId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showLookupSection, setShowLookupSection] = useState<boolean>(!clientPortalMode);
  const [showVerdictSection, setShowVerdictSection] = useState<boolean>(!clientPortalMode);
  const [showProgressSection, setShowProgressSection] = useState<boolean>(true);
  const [showDisbursalFlowSection, setShowDisbursalFlowSection] = useState<boolean>(!clientPortalMode);
  const [showInboxSection, setShowInboxSection] = useState<boolean>(!clientPortalMode);
  const [showFullDossier, setShowFullDossier] = useState<boolean>(!clientPortalMode);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [selectedPreviewDoc, setSelectedPreviewDoc] = useState<DocumentItem | null>(null);
  const [appConfig, setAppConfig] = useState(() => getAppConfig());
  const [websiteConfig, setWebsiteConfig] = useState(() => getWebsiteConfig());
  const [showPartners, setShowPartners] = useState<boolean>(() => getShowLendingPartners());
  const [docFeeRedirectActive, setDocFeeRedirectActive] = useState<boolean>(false);
  const celebratedAppIdsRef = useRef<Set<string>>(new Set());
  const isFirstViewAllRenderRef = useRef<boolean>(true);

  useEffect(() => {
    if (isFirstViewAllRenderRef.current) {
      isFirstViewAllRenderRef.current = false;
      return;
    }
    if (viewAllTrigger !== undefined && clientPortalMode) {
      setShowLookupSection(viewAllTrigger);
      setShowVerdictSection(viewAllTrigger);
      setShowDisbursalFlowSection(viewAllTrigger);
      setShowInboxSection(viewAllTrigger);
      setShowFullDossier(viewAllTrigger);
    }
  }, [viewAllTrigger, clientPortalMode]);

  useEffect(() => {
    if (initialSearchId) {
      setSearchQuery(initialSearchId);
    }
  }, [initialSearchId]);

  // Load and refresh
  const loadData = () => {
    setAppConfig(getAppConfig());
    setWebsiteConfig(getWebsiteConfig());
    setShowPartners(getShowLendingPartners());
    const apps = getApplications();
    setAllApps(apps);

    const ownApps = clientPortalMode
      ? apps.filter(
          (a) =>
            (loggedInPhone && a.customer.mobile.includes(loggedInPhone)) ||
            (loggedInEmail && a.customer.email.toLowerCase() === loggedInEmail.toLowerCase())
        )
      : apps;

    const cleanQuery = searchQuery.trim().toLowerCase();
    const target = clientPortalMode
      ? (cleanQuery
          ? ownApps.find(
              (a) =>
                a.id.toLowerCase() === cleanQuery ||
                a.customer.mobile.includes(cleanQuery) ||
                a.customer.panNumber.toLowerCase() === cleanQuery ||
                a.customer.email.toLowerCase() === cleanQuery
            )
          : undefined) || ownApps[0]
      : cleanQuery
      ? getApplicationByMobileOrId(cleanQuery)
      : undefined;

    if (target) {
      setActiveApp(target);
      setNotifications(getClientNotifications(target.id));
      if (target.status === 'approved' && !showSanctionModal && !celebratedAppIdsRef.current.has(target.id)) {
        celebratedAppIdsRef.current.add(target.id);
        confetti({
          particleCount: 45,
          spread: 60,
          origin: { y: 0.6 },
        });
      }
    } else {
      setActiveApp(null);
      setNotifications([]);
    }
  };

  useEffect(() => {
    loadData();

    // Listen to storage changes from admin updates
    const handleStorageChange = () => {
      loadData();
    };

    window.addEventListener('vittriddhi_storage_update', handleStorageChange);
    return () => {
      window.removeEventListener('vittriddhi_storage_update', handleStorageChange);
    };
  }, [searchQuery]);

  useEffect(() => {
    if (clientPortalMode) return;
    const handleDocFeeRedirect = (targetId?: string) => {
      const cfg = getAppConfig();
      if (cfg.redirectToDocFeeAfterSubmit !== true) {
        return;
      }
      try {
        sessionStorage.removeItem('udaan_pending_docfee_redirect');
      } catch {
        // ignore storage errors
      }
      if (targetId) setSearchQuery(targetId);
      setDocFeeRedirectActive(true);
      setTimeout(() => {
        document.getElementById('company-doc-fee-payment-desk')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 150);
    };

    try {
      const pendingId = sessionStorage.getItem('udaan_pending_docfee_redirect');
      if (pendingId) handleDocFeeRedirect(pendingId);
    } catch {
      // ignore storage errors
    }

    const onRedirect = (e: Event) => {
      const detail = (e as CustomEvent<{ appId?: string }>).detail;
      handleDocFeeRedirect(detail?.appId);
    };
    window.addEventListener('udaan_redirect_doc_fee_payment', onRedirect);
    return () => {
      window.removeEventListener('udaan_redirect_doc_fee_payment', onRedirect);
    };
  }, [clientPortalMode]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim().toLowerCase();
    if (!q) return;
    const match = clientPortalMode
      ? ownClientApps.find(
          (a) =>
            a.id.toLowerCase() === q ||
            a.customer.mobile.includes(q) ||
            a.customer.panNumber.toLowerCase() === q ||
            a.customer.email.toLowerCase() === q
        )
      : getApplicationByMobileOrId(searchQuery);
    if (match) {
      setActiveApp(match);
      setActiveCustomerId(match.id);
      showToast(`Loaded application for ${match.customer.fullName}`);
    } else {
      setActiveApp(null);
      showToast(`No application found for "${searchQuery}". Please check ID or Mobile.`);
    }
  };

  const handleSelectApp = (app: LoanApplication) => {
    setSearchQuery(app.id);
    setActiveApp(app);
    setActiveCustomerId(app.id);
    showToast(`Switched view to ${app.customer.fullName} (${app.id})`);
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Real compressed document upload for Loan Locker + Admin review
  const handleUploadAdditionalDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeApp) return;
    setAdditionalDocError(null);

    if (!selectedAdditionalFile) {
      setAdditionalDocError(
        'Please select a PDF or photo from Gallery first (कृपया पहले PDF या फोटो चुनें)।'
      );
      return;
    }
    if (selectedAdditionalFile.size > 15 * 1024 * 1024) {
      setAdditionalDocError(
        'Selected file exceeds 15 MB. Please upload a smaller PDF or compressed photo.'
      );
      return;
    }

    const normalizedTarget = newDocName.trim().toLowerCase().replace(/\s*\(updated\)\s*$/i, '');
    const matchingVerifiedDoc = activeApp.documents.find(
      (d) => d.status === 'Verified' && d.name.trim().toLowerCase() === normalizedTarget
    );
    if (matchingVerifiedDoc) {
      showToast(
        `"${matchingVerifiedDoc.name}" is Verified & Locked by Admin. Re-upload is disabled until Admin enables it.`
      );
      setIsUploadingDoc(false);
      return;
    }

    const isImageFile =
      (selectedAdditionalFile.type || '').toLowerCase().startsWith('image/') ||
      /\.(jpg|jpeg|png|webp|heic|heif|bmp)$/i.test(selectedAdditionalFile.name);

    setUploadingAdditionalBusy(true);
    try {
      const previewRes = await prepareDocumentPreviewDataUrl(selectedAdditionalFile);
      if (isImageFile && !previewRes.fileDataUrl) {
        setAdditionalDocError(
          previewRes.skippedReason ||
            'Device low memory error while reading photo. Please pick a smaller image or screenshot from Gallery.'
        );
        return;
      }

      const fileBytes = selectedAdditionalFile.size;
      const sizeStr =
        fileBytes < 1024 * 1024
          ? `${Math.max(12, Math.round(fileBytes / 1024))} KB`
          : `${(fileBytes / (1024 * 1024)).toFixed(1)} MB`;

      const newDocItem: DocumentItem = {
        id: `doc-${Date.now()}`,
        name: newDocName.trim() || selectedAdditionalFile.name.slice(0, 60),
        category: newDocCategory as DocumentItem['category'],
        fileName: selectedAdditionalFile.name.slice(0, 90),
        fileSize: sizeStr,
        uploadedAt: new Date().toISOString(),
        status: 'Pending Review',
        reviewNote: previewRes.skippedReason
          ? `Uploaded from Account Locker · ${previewRes.skippedReason}`
          : 'Uploaded by customer from My Account portal.',
        ...(previewRes.fileDataUrl ? { fileDataUrl: previewRes.fileDataUrl } : {}),
        ...(previewRes.mimeType ? { mimeType: previewRes.mimeType } : {}),
      };

      const newTimelineEvent = {
        id: `tl-${Date.now()}`,
        timestamp: new Date().toISOString(),
        title: 'Additional Document Uploaded by Client',
        description: `Client uploaded: ${newDocItem.name} (${newDocItem.fileName}) for agency desk verification.`,
        actor: 'Customer Portal',
        stage: activeApp.status,
        isClientVisible: true,
      };

      const updated = updateApplication(activeApp.id, {
        documents: [...activeApp.documents, newDocItem],
        timeline: [newTimelineEvent, ...activeApp.timeline],
      });

      const appMobile10 = activeApp.customer.mobile.replace(/\D/g, '').slice(-10);
      const appEmail = activeApp.customer.email.trim().toLowerCase();
      const matchedClient = getRegisteredClients().find(
        (c) =>
          c.phone.replace(/\D/g, '').slice(-10) === appMobile10 ||
          (appEmail && c.email.trim().toLowerCase() === appEmail)
      );
      if (matchedClient) {
        const prevDocs = matchedClient.kycDocuments || [];
        const matchIdx = prevDocs.findIndex(
          (d) => d.name.trim().toLowerCase() === newDocItem.name.trim().toLowerCase()
        );
        const mergedKycDocs =
          matchIdx !== -1
            ? prevDocs.map((d, idx) =>
                idx === matchIdx && d.status !== 'Verified' ? newDocItem : d
              )
            : [...prevDocs, newDocItem];
        updateRegisteredClient(matchedClient.id, {
          kycDocuments: mergedKycDocs,
        });
      }

      if (updated) {
        setActiveApp(updated);
        setSelectedAdditionalFile(null);
        setIsUploadingDoc(false);
        showToast(
          previewRes.skippedReason
            ? `Document attached ✓ (${previewRes.skippedReason})`
            : 'Document uploaded successfully! Our agency loan officer can now view & verify it.'
        );
      }
    } catch {
      setAdditionalDocError(
        'Could not process the selected file on this device. Please select a saved photo or screenshot from Gallery.'
      );
    } finally {
      setUploadingAdditionalBusy(false);
    }
  };

  // 1-Tap replacement/upload directly for any missing or re-upload requested slot (works on direct ?track= link too)
  const handleQuickReplaceDocument = async (
    targetDoc: DocumentItem,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeApp) return;

    if (targetDoc.status === 'Verified') {
      showToast(
        t(
          `"${targetDoc.name}" is Verified & Locked by Admin.`,
          `"${targetDoc.name}" Admin द्वारा Verify व Lock है।`
        )
      );
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast(
        t(
          `"${file.name}" exceeds 15 MB. Choose a smaller photo or PDF.`,
          `"${file.name}" 15 MB से बड़ा है। कृपया छोटी फोटो या PDF चुनें।`
        )
      );
      return;
    }

    const isImageFile =
      (file.type || '').toLowerCase().startsWith('image/') ||
      /\.(jpg|jpeg|png|webp|heic|heif|bmp)$/i.test(file.name);

    setQuickDocUploadingId(targetDoc.id);
    try {
      const previewRes = await prepareDocumentPreviewDataUrl(file);
      if (isImageFile && !previewRes.fileDataUrl) {
        showToast(
          previewRes.skippedReason ||
            t(
              'Phone memory low — please select a saved photo or screenshot from Gallery.',
              'फ़ोन मेमोरी कम है — कृपया Gallery से साफ फोटो या Screenshot चुनें।'
            )
        );
        return;
      }

      const fileBytes = file.size;
      const sizeStr =
        fileBytes < 1024 * 1024
          ? `${Math.max(12, Math.round(fileBytes / 1024))} KB`
          : `${(fileBytes / (1024 * 1024)).toFixed(1)} MB`;
      const nowIso = new Date().toISOString();

      const updatedSlot: DocumentItem = {
        ...targetDoc,
        fileName: file.name.slice(0, 90),
        fileSize: sizeStr,
        uploadedAt: nowIso,
        status: 'Pending Review',
        reviewNote: previewRes.skippedReason
          ? `Uploaded via Direct Track Link · ${previewRes.skippedReason}`
          : 'Uploaded directly by client via 1-Tap Upload Link.',
        ...(previewRes.fileDataUrl ? { fileDataUrl: previewRes.fileDataUrl } : {}),
        ...(previewRes.mimeType ? { mimeType: previewRes.mimeType } : {}),
      };

      const nextDocs = activeApp.documents.map((d) =>
        d.id === targetDoc.id ? updatedSlot : d
      );

      const tlEvent = {
        id: `tl-${Date.now()}`,
        timestamp: nowIso,
        title: `${targetDoc.name} Uploaded`,
        description: `Client uploaded ${file.name.slice(0, 60)} (${sizeStr}) via 1-Tap Upload.`,
        actor: clientPortalMode ? 'Client App' : 'Direct Track Link',
        stage: activeApp.status,
        isClientVisible: true,
      };

      const updated = updateApplication(activeApp.id, {
        documents: nextDocs,
        timeline: [tlEvent, ...activeApp.timeline],
      });

      const appMobile10 = activeApp.customer.mobile.replace(/\D/g, '').slice(-10);
      const appEmail = activeApp.customer.email.trim().toLowerCase();
      const matchedClient = getRegisteredClients().find(
        (c) =>
          (appMobile10.length === 10 && c.phone.replace(/\D/g, '').slice(-10) === appMobile10) ||
          (appEmail && c.email.trim().toLowerCase() === appEmail)
      );
      if (matchedClient) {
        const prevKycDocs = matchedClient.kycDocuments || [];
        const hasExisting = prevKycDocs.some(
          (d) => d.name.toLowerCase() === targetDoc.name.toLowerCase()
        );
        const mergedKycDocs = hasExisting
          ? prevKycDocs.map((d) =>
              d.name.toLowerCase() === targetDoc.name.toLowerCase() && d.status !== 'Verified'
                ? updatedSlot
                : d
            )
          : [...prevKycDocs, updatedSlot];
        updateRegisteredClient(matchedClient.id, { kycDocuments: mergedKycDocs });
      }

      if (updated) {
        setActiveApp(updated);
        showToast(
          t(
            `${targetDoc.name} uploaded ✓ Sent live to loan officer!`,
            `${targetDoc.name} अपलोड हो गया ✓ लोन अधिकारी को तुरंत दिखने लगा है!`
          )
        );
      }
    } catch {
      showToast(
        t(
          'Unable to process file on this device. Try selecting from Gallery.',
          'फ़ाइल लोड नहीं हो सकी। कृपया Gallery से फोटो चुनें।'
        )
      );
    } finally {
      setQuickDocUploadingId(null);
    }
  };

  // Request alternative partner re-submission for rejected file
  const handleRequestPartnerReroute = (targetPartner: LendingPartnerName) => {
    if (!activeApp) return;

    const newTimeline = {
      id: `tl-${Date.now()}`,
      timestamp: new Date().toISOString(),
      title: `Re-Submission Requested for ${targetPartner}`,
      description: `Client requested agency to forward file to ${targetPartner} NBFC following policy mismatch at previous bank.`,
      actor: 'Customer Request',
      stage: 'sent_to_partner' as const,
      isClientVisible: true,
    };

    const updated = updateApplication(activeApp.id, {
      status: 'sent_to_partner',
      assignedPartner: targetPartner,
      partnerRefNumber: `SICREVA-RELOG-${Math.floor(1000 + Math.random() * 9000)}`,
      timeline: [newTimeline, ...activeApp.timeline],
    });

    if (updated) {
      setActiveApp(updated);
      showToast(`File re-assigned to ${targetPartner} NBFC Desk! Our credit manager will process it.`);
    }
  };

  const statusMeta = activeApp ? getStatusMeta(activeApp.status) : null;
  const ownClientApps = clientPortalMode
    ? allApps.filter(
        (a) =>
          (loggedInPhone && a.customer.mobile.includes(loggedInPhone)) ||
          (loggedInEmail && a.customer.email.toLowerCase() === loggedInEmail.toLowerCase())
      )
    : allApps;

  const handleCopyTrackLink = (appId: string) => {
    const link = getShareableAppUrl({ track: appId });
    if (link && navigator.clipboard) {
      void navigator.clipboard.writeText(link);
      setCopiedLink(true);
      showToast('Shareable live status link copied!');
      setTimeout(() => setCopiedLink(false), 2200);
    }
  };

  return (
    <div className={clientPortalMode ? 'space-y-3 pb-6' : 'py-6 sm:py-10 pb-24 md:pb-12 bg-gradient-to-b from-amber-50/40 via-slate-50 to-amber-50/20 dark:from-slate-950 dark:via-slate-950 dark:to-slate-950 min-h-[calc(100vh-4rem)]'}>
      <div className={clientPortalMode ? 'space-y-3' : 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8'}>
        {/* Toast Alert */}
        {toastMessage && (
          <div className="fixed bottom-20 md:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-50 bg-slate-900 dark:bg-slate-800 text-white px-4 py-3 rounded-xl shadow-xl text-xs flex items-center gap-2 animate-in fade-in slide-in-from-bottom-4 border border-amber-400/40">
            <Info className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Top Header & Lookup Bar (Sleek Accordion in clientPortalMode) */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
          {clientPortalMode && (
            <button
              type="button"
              onClick={() => setShowLookupSection((v) => !v)}
              aria-expanded={showLookupSection}
              className="w-full min-h-[54px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-amber-50/40 dark:hover:bg-slate-800/70 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 border border-amber-300/70 dark:border-amber-700/50 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Search className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <strong className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white block truncate">
                    {t('Search File ID, Share Link & Loan Files', 'फाइल नंबर खोजें, शेयर लिंक व लोन फाइलें')}
                  </strong>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                    {ownClientApps.length > 0
                      ? t(
                          `${ownClientApps.length} file${ownClientApps.length > 1 ? 's' : ''} · Lookup by ID/Mobile & switch loan files`,
                          `${ownClientApps.length} लोन फाइल · ID से खोजें या फाइल बदलें`
                        )
                      : t('Search by your File ID or Mobile number', 'File ID या मोबाइल नंबर से स्टेटस खोजें')}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  {t('Lookup', 'खोजें')}
                </span>
                {showLookupSection ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                )}
              </div>
            </button>
          )}

          {(!clientPortalMode || showLookupSection) && (
            <div className={`p-4 sm:p-5 space-y-4 ${clientPortalMode ? 'border-t border-slate-100 dark:border-slate-800' : ''}`}>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-amber-900 dark:text-amber-400 uppercase tracking-wider">
                  {t('Loan Approval & Status Check', 'लोन अप्रूवल और स्टेटस चेक')}
                </span>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Live Bank Sync</span>
                <button
                  type="button"
                  onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
                  className="ml-1 px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 font-bold text-[10px] inline-flex items-center gap-1"
                >
                  <Languages className="w-3 h-3" />
                  <span>{lang === 'en' ? 'हिंदी में देखें' : 'English'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    speakGuideText(
                      lang === 'hi'
                        ? activeApp
                          ? 'Yahan aap apni loan file ka live status dekh sakte hain aur Aadhaar ya PAN bina login ke 1 tap mein upload kar sakte hain.'
                          : 'Apna loan file number ya 10 anko ka mobile number daalkar apna live status check karein.'
                        : activeApp
                        ? 'Check your live loan approval status here and upload any missing KYC documents in one tap.'
                        : 'Enter your Loan File ID or 10-digit mobile number to view your live approval status.',
                      lang
                    )
                  }
                  className="px-2 py-0.5 rounded-lg bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 font-bold text-[10px] inline-flex items-center gap-1"
                >
                  <Volume2 className="w-3 h-3" />
                  <span>{t('Listen', 'सुनें')}</span>
                </button>
              </div>
              <h1 className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-0.5">
                {clientPortalMode
                  ? t('Check Approved / Pending Status & PDFs', 'अपना लोन अप्रूव हुआ या नहीं — तुरंत देखें')
                  : t('My Account & Loan Application Tracker', 'मेरा अकाउंट और लोन एप्लिकेशन ट्रैकर')}
              </h1>
            </div>

            {/* Clean Lookup Form */}
            <form onSubmit={handleSearch} className="flex flex-wrap items-center gap-2 max-w-xl w-full md:w-auto">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-4 h-4 text-amber-600 dark:text-amber-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={t('Enter File ID or Registered Mobile', 'फाइल नंबर या मोबाइल नंबर डालें')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 text-base sm:text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold rounded-xl transition-colors shrink-0 shadow-2xs"
              >
                {t('Check Status', 'स्टेटस देखें')}
              </button>
              {activeApp && (
                <button
                  type="button"
                  onClick={() => handleCopyTrackLink(activeApp.id)}
                  title="Copy Direct Track & Upload Link"
                  className="min-h-[44px] px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-bold rounded-xl transition-colors shrink-0 flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  <span>{copiedLink ? t('Link Copied ✓', 'लिंक कॉपी ✓') : t('Direct Upload Link', 'डायरेक्ट लिंक')}</span>
                </button>
              )}
            </form>
          </div>

          {/* Client Portal shows ONLY user's own files; Public Tracker never leaks other users' cases */}
          {clientPortalMode ? (
            ownClientApps.length > 0 ? (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
                  {t('Your Submitted Loan Files:', 'आपकी लोन फाइलें:')}
                </span>
                <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-2 pb-1">
                  {ownClientApps.map((app) => {
                    const meta = getStatusMeta(app.status);
                    const isActive = activeApp?.id === app.id;
                    return (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => handleSelectApp(app)}
                        className={`min-h-[42px] px-3 py-1.5 text-xs font-medium rounded-xl border transition-all flex items-center gap-1.5 shrink-0 whitespace-nowrap ${
                          isActive
                            ? 'bg-gradient-to-r from-amber-300 to-amber-400 text-slate-950 border-amber-400 shadow-2xs font-bold'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-amber-50/40 dark:hover:bg-slate-700'
                        }`}
                      >
                        <span className="font-mono font-bold">{app.id}</span>
                        <span>· {app.loanRequest.loanType}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                            isActive ? 'bg-amber-100/80 dark:bg-slate-950 text-amber-950 dark:text-amber-400' : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {meta.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="pt-2.5 border-t border-amber-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-600 dark:text-slate-400">
                  {t(
                    'No loan application linked to your account yet. Apply in 2 minutes to track live approval & official sanction documents.',
                    'अभी आपके खाते में कोई लोन फाइल नहीं है। लाइव स्टेटस और अप्रूवल पाने के लिए 2 मिनट में आवेदन करें।'
                  )}
                </span>
                <button
                  type="button"
                  onClick={onOpenApply}
                  className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-amber-400 hover:from-amber-400 hover:to-amber-400 border border-amber-400/80 text-slate-950 font-black shrink-0"
                >
                  {t('+ Apply New Loan →', '+ नया लोन अप्लाई करें →')}
                </button>
              </div>
            )
          ) : null}
            </div>
          )}
        </div>

        {/* If no application found */}
        {!activeApp ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 sm:p-12 text-center space-y-4">
            {!clientPortalMode && !searchQuery.trim() ? (
              <>
                <Search className="w-10 h-10 text-amber-500 mx-auto" />
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {t('Track Your Loan Application Status', 'अपनी लोन फाइल का लाइव स्टेटस देखें')}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                    {t(
                      'Enter your Loan File ID or registered 10-digit mobile number above to view live approval stage, bank sync, and sanction PDFs.',
                      'अपना लोन फाइल नंबर या रजिस्टर्ड 10-अंकों का मोबाइल नंबर ऊपर डालकर लाइव स्टेटस और सैंक्शन PDF देखें।'
                    )}
                  </p>
                </div>
              </>
            ) : (
              <>
                <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {t('No Loan Application Submitted Yet', 'अभी कोई लोन फाइल सबमिट नहीं हुई है')}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                    {t(
                      searchQuery.trim()
                        ? `No active loan found for "${searchQuery}". Submit your 2-minute application now to track live approval & sanction status here.`
                        : 'Submit your 2-minute loan application to track live partner status & sanction PDFs here.',
                      searchQuery.trim()
                        ? `"${searchQuery}" के लिए कोई लोन नहीं मिला। अभी 2 मिनट में लोन अप्लाई करें और यहीं लाइव स्टेटस देखें।`
                        : 'अभी 2 मिनट में लोन अप्लाई करें और यहीं लाइव स्टेटस देखें।'
                    )}
                  </p>
                </div>
              </>
            )}
            <button
              onClick={onOpenApply}
              className="min-h-[44px] px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black rounded-xl transition-colors"
            >
              {t('Apply for Loan Now →', 'नया लोन अप्लाई करें →')}
            </button>
          </div>
        ) : (
          /* Populated Account Dashboard (Clean FinTech Expandable Bars in clientPortalMode) */
          <div className={clientPortalMode ? 'space-y-3' : 'space-y-6'}>
            {/* BAR 1: EXECUTIVE STATUS HERO CARD (Standalone Tracker Mode; Portal Mode already displays Navy Hero Card above) */}
            {!clientPortalMode && (() => {
              const loanAcctId = deriveLoanAccountId(activeApp);
              const qrPass = deriveUniqueQrToken(`${activeApp.id}-${loanAcctId}`);
              const schedMeta = computeInterestScheduleMeta(activeApp);
              const isSanctionedOrDisbursed =
                activeApp.status === 'approved' || activeApp.status === 'disbursed';
              const heroAmt =
                activeApp.sanctionDetails?.sanctionedAmount || activeApp.loanRequest.requestedAmount;

              return (
                <div className="rounded-3xl bg-gradient-to-br from-[#07142B] via-[#0B1E3D] to-[#10264C] text-white border border-amber-400/35 p-5 sm:p-7 shadow-xl space-y-5">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-amber-300">
                        <span>{activeApp.id}</span>
                        <span aria-hidden="true" className="text-slate-500">·</span>
                        <span className="text-slate-200">{loanAcctId}</span>
                        <span aria-hidden="true" className="text-slate-500">·</span>
                        <span className="text-slate-300">QR {qrPass}</span>
                        <span aria-hidden="true" className="text-slate-500">·</span>
                        <span className="font-sans font-semibold text-white">{activeApp.customer.fullName}</span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        {isSanctionedOrDisbursed ? (
                          <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                        ) : activeApp.status === 'rejected' ? (
                          <XCircle className="w-6 h-6 text-rose-400 shrink-0" />
                        ) : (
                          <Clock className="w-6 h-6 text-amber-300 shrink-0" />
                        )}
                        <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white text-balance">
                          {activeApp.status === 'disbursed'
                            ? t('Loan Disbursed to Bank Account', 'लोन राशि बैंक खाते में ट्रांसफर हो चुकी है')
                            : activeApp.status === 'approved'
                            ? t('Loan Approved & Formally Sanctioned', 'लोन औपचारिक रूप से स्वीकृत है')
                            : activeApp.status === 'rejected'
                            ? t('Declined by Partner · Alternate NBFC Ready', 'अस्वीकृत · वैकल्पिक NBFC विकल्प तैयार')
                            : `${t('Approval Status:', 'लोन स्टेटस:')} ${statusMeta?.label || 'In Review'}`}
                        </h2>
                      </div>

                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-2xl">
                        {activeApp.status === 'approved' && activeApp.sanctionDetails
                          ? `Approved with ${activeApp.assignedPartner} @ ${activeApp.sanctionDetails.approvedRoi}% p.a. · Monthly EMI ${formatINR(activeApp.sanctionDetails.monthlyEmi)} · First EMI Due ${schedMeta.firstEmiDueDate}`
                          : activeApp.status === 'disbursed' && activeApp.sanctionDetails
                          ? `Disbursed via ${activeApp.assignedPartner} · UTR ${activeApp.sanctionDetails.disbursementUtr || 'Settled'} · Interest Due ${schedMeta.nextInterestDueDate}`
                          : activeApp.status === 'rejected'
                          ? `Reason: ${activeApp.rejectionDetails?.primaryReason || 'Policy criteria'}. Use the rescue option below to re-route safely.`
                          : `${activeApp.loanRequest.loanType} · Desk: ${activeApp.assignedPartner === 'Unassigned' ? 'Udaan Credit Verification' : activeApp.assignedPartner}`}
                      </p>
                    </div>

                    {/* Golden-Edged Emerald Amount & Sync Box */}
                    <div className="rounded-2xl bg-slate-950/70 border border-amber-400/35 p-4 sm:min-w-[240px] space-y-2.5 shrink-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-amber-300">
                          {isSanctionedOrDisbursed ? t('Sanctioned Amount', 'स्वीकृत राशि') : t('Requested Amount', 'आवेदित राशि')}
                        </span>
                        <LiveSyncStatusIndicator
                          compact
                          darkSurface
                          partnerName={activeApp.assignedPartner}
                          updatedAt={activeApp.updatedAt}
                          onManualSync={() => {
                            loadData();
                            showToast('Synchronized latest status from banking partner API.');
                          }}
                        />
                      </div>
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-xs font-bold text-emerald-400">Rs</span>
                        <strong className="font-mono font-black text-2xl sm:text-3xl text-emerald-400 tabular-nums">
                          {formatINR(heroAmt).replace(/^₹\s*/, '')}
                        </strong>
                      </div>
                      {isSanctionedOrDisbursed ? (
                        <button
                          type="button"
                          onClick={() => setShowSanctionModal(true)}
                          className="w-full min-h-[42px] px-4 py-2 bg-gradient-to-r from-amber-300 to-amber-400 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-xs font-black rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Printer className="w-4 h-4" />
                          <span>HD Sanction PDF</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400 block">
                          {t('HD Sanction PDF unlocks upon approval', 'अप्रूवल पर HD PDF स्वतः खुलेगा')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* BAR 2: 5-STEP VISUAL STEPPER, BANK SYNC & 6-STAGE ROADMAP */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
              {clientPortalMode && (
                <button
                  type="button"
                  onClick={() => setShowProgressSection((v) => !v)}
                  aria-expanded={showProgressSection}
                  className="w-full min-h-[54px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <Landmark className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <strong className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white block truncate">
                        {t('Live Application Progress & Bank Sync', 'लाइव प्रोसेस स्टेप्स, बैंक व KYC स्टेटस')}
                      </strong>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                        {t(
                          `Step ${statusMeta?.stepIndex || 1}/5 · ${activeApp.financials.salaryCreditBank} · Selfie KYC & 6-Stage Guide`,
                          `चरण ${statusMeta?.stepIndex || 1}/5 · ${activeApp.financials.salaryCreditBank} व सेल्फी KYC`
                        )}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                      Step {statusMeta?.stepIndex || 1}/5
                    </span>
                    {showProgressSection ? (
                      <ChevronUp className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    )}
                  </div>
                </button>
              )}

              {(!clientPortalMode || showProgressSection) && (
                <div className={`space-y-4 ${clientPortalMode ? 'p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800' : 'p-6'}`}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">{activeApp.id}</span>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="text-xs text-slate-600 dark:text-slate-300 font-medium">{activeApp.loanRequest.loanType}</span>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatINR(activeApp.loanRequest.requestedAmount)}
                  </span>
                </div>

                {/* Real Partner Logo In Header */}
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-400">
                    {showPartners ? 'Underwriting Partner:' : 'Underwriting Desk:'}
                  </span>
                  {showPartners ? (
                    <div className="inline-block dark:bg-white dark:px-2 dark:py-0.5 dark:rounded-lg">
                      <PartnerLogo partner={activeApp.assignedPartner} size="sm" variant="full" />
                    </div>
                  ) : (
                    <span className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-300/80 dark:border-amber-700/60 font-bold text-amber-950 dark:text-amber-300">
                      Udaan Finance Credit Desk
                    </span>
                  )}
                </div>
              </div>

              {/* Connected 5-Step Process Stepper */}
              <div className="pt-2 relative">
                {/* Continuous horizontal connector rail */}
                <div className="hidden sm:block absolute top-[22px] left-[10%] right-[10%] h-0.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      activeApp.status === 'rejected'
                        ? 'bg-rose-500'
                        : 'bg-gradient-to-r from-emerald-500 to-amber-400'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(0, (((statusMeta?.stepIndex || 1) - 1) / 4) * 100))}%`,
                    }}
                  />
                </div>

                <div className="grid grid-cols-5 gap-2 sm:gap-4 relative">
                  {[
                    { step: 1, label: 'Applied', desc: 'File Ingested' },
                    { step: 2, label: 'KYC Verified', desc: 'Docs Checked' },
                    { step: 3, label: showPartners ? 'Partner Login' : 'Credit Login', desc: showPartners ? (activeApp.assignedPartner !== 'Unassigned' ? activeApp.assignedPartner : 'Lending Desk') : 'Udaan Credit Desk' },
                    { 
                      step: 4, 
                      label: activeApp.status === 'rejected' ? 'Declined' : 'Underwriting', 
                      desc: activeApp.status === 'rejected' ? 'Policy Cutoff' : 'Credit Appraisal' 
                    },
                    { 
                      step: 5, 
                      label: activeApp.status === 'disbursed' ? 'Disbursed' : 'Sanctioned', 
                      desc: activeApp.status === 'disbursed' ? 'Funds in Bank' : (activeApp.status === 'approved' ? 'Sanction Ready' : 'Final Release') 
                    },
                  ].map((s, idx) => {
                    const currentStep = statusMeta?.stepIndex || 1;
                    const isCompleted = s.step < currentStep || (s.step === currentStep && activeApp.status === 'disbursed');
                    const isCurrent = s.step === currentStep;
                    const isRejectedStep = isCurrent && activeApp.status === 'rejected';

                    return (
                      <div key={idx} className="flex flex-col items-center text-center space-y-1.5 relative z-10">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center font-mono text-xs font-bold transition-colors ${
                            isRejectedStep
                              ? 'bg-rose-600 text-white shadow-xs'
                              : isCurrent
                              ? 'bg-gradient-to-br from-amber-300 to-amber-400 text-slate-950 ring-4 ring-amber-100 dark:ring-amber-500/20 border border-amber-500/60'
                              : isCompleted
                              ? 'bg-emerald-600 text-white shadow-2xs'
                              : 'bg-white dark:bg-slate-900 text-slate-400 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {isRejectedStep ? (
                            <XCircle className="w-4 h-4" />
                          ) : isCompleted ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            s.step
                          )}
                        </div>

                        <div>
                          <span className={`text-[11px] sm:text-xs font-semibold block leading-tight ${
                            isRejectedStep ? 'text-rose-700 dark:text-rose-400' : isCurrent ? 'text-slate-900 dark:text-white' : isCompleted ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'
                          }`}>
                            {s.label}
                          </span>
                          <span className="text-[10px] text-slate-400 hidden sm:block truncate max-w-[100px]">
                            {s.desc}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Linked Disbursal Bank Account & Live Selfie KYC Verification Strip */}
              {(() => {
                const selfieDoc = activeApp.documents.find((d) =>
                  `${d.name} ${d.fileName}`.toLowerCase().includes('selfie') ||
                  `${d.name} ${d.fileName}`.toLowerCase().includes('liveness')
                );
                const bankLast4 = activeApp.disbursalChecklist?.bankAccountLast4;
                const bankIfsc = activeApp.disbursalChecklist?.ifscCode;
                const bankOk = activeApp.disbursalChecklist?.pennyDropVerified;

                return (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-400 flex items-center justify-center shrink-0">
                          <Landmark className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold block">
                            {t('Disbursal Credit Bank Account', 'लोन ट्रांसफर बैंक खाता')}
                          </span>
                          <strong className="font-mono text-slate-900 dark:text-white block truncate">
                            {activeApp.financials.salaryCreditBank}
                            {bankLast4 ? ` (**${bankLast4})` : ''}
                          </strong>
                          {bankIfsc && (
                            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 block">
                              IFSC: {bankIfsc}
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-extrabold shrink-0 ${
                          bankOk
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            : 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300'
                        }`}
                      >
                        {bankOk ? 'IMPS Verified ✓' : bankLast4 ? 'Linked' : 'At Sanction'}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-400 flex items-center justify-center shrink-0">
                          <Camera className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold block">
                            {t('Face Selfie & Digital KYC', 'कैमरा सेल्फी व KYC स्टेटस')}
                          </span>
                          <strong className="text-slate-900 dark:text-white block truncate">
                            {selfieDoc ? selfieDoc.fileName : 'PAN + Aadhaar KYC Attached'}
                          </strong>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                            {selfieDoc?.reviewNote || `${activeApp.documents.length} documents in vault`}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-extrabold shrink-0 ${
                          selfieDoc?.status === 'Verified'
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            : 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300'
                        }`}
                      >
                        {selfieDoc ? selfieDoc.status : 'In Review'}
                      </span>
                    </div>
                  </div>
                );
              })()}

            {/* Formal 6-Stage Loan Disbursal Journey Guide ("Kab kya hota hai?") */}
            <details
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs group"
              open={activeApp.status !== 'disbursed'}
            >
              <summary className="px-5 py-3.5 cursor-pointer list-none flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/70 hover:bg-amber-50/40 dark:hover:bg-slate-800 text-xs font-extrabold text-slate-900 dark:text-white">
                <span>
                  {t(
                    'Formal Loan Approval & Bank Disbursal Roadmap (6 Stages)',
                    'लोन अप्रूवल से बैंक में पैसे आने तक की पूरी प्रक्रिया (6 स्टेप्स)'
                  )}
                </span>
                <ChevronDown className="w-4 h-4 text-slate-400 group-open:rotate-180 transition-transform shrink-0" />
              </summary>
              <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {[
                  {
                    step: '01',
                    title: t('Applied & Selfie KYC', 'आवेदन व फेस सेल्फी KYC'),
                    active: activeApp.status === 'submitted',
                    done: ['docs_verified', 'sent_to_partner', 'underwriting', 'approved', 'disbursed'].includes(activeApp.status),
                    detail: t(
                      'Loan amount, Live Camera Selfie KYC, and your Disbursal Bank Account (IFSC + A/C) are captured securely.',
                      'लोन राशि, लाइव कैमरा सेल्फी और आपका बैंक खाता (जहां पैसा चाहिए) सुरक्षित जुड़ जाता है।'
                    ),
                  },
                  {
                    step: '02',
                    title: t('Docs Verification', 'KYC दस्तावेज़ जांच'),
                    active: activeApp.status === 'docs_verified',
                    done: ['sent_to_partner', 'underwriting', 'approved', 'disbursed'].includes(activeApp.status),
                    detail: t(
                      'Udaan Credit Officer checks PAN, Aadhaar, Income & Bank Statement before single-lender login.',
                      'क्रेडिट ऑफिसर PAN, आधार, इनकम व बैंक स्टेटमेंट जांचकर फाइल को 1 सही बैंक के लिए तैयार करता है।'
                    ),
                  },
                  {
                    step: '03',
                    title: showPartners
                      ? t('Under Process (Partner Login)', 'अंडर प्रोसेस (बैंक लॉगिन)')
                      : t('Under Process (Credit Desk)', 'अंडर प्रोसेस (क्रेडिट डेस्क)'),
                    active: activeApp.status === 'sent_to_partner',
                    done: ['underwriting', 'approved', 'disbursed'].includes(activeApp.status),
                    detail: showPartners
                      ? shouldShowRbi(getWebsiteConfig())
                        ? t(
                            'Dossier formally logged with matched RBI Bank/NBFC with Bank Reference Number.',
                            'फाइल आपके चुने गए RBI बैंक / NBFC डेस्क पर ऑफिशियल रेफरेंस नंबर के साथ लॉग हो जाती है।'
                          )
                        : t(
                            'Dossier formally logged with matched Bank/NBFC with official reference number.',
                            'फाइल आपके चुने गए बैंक / NBFC डेस्क पर ऑफिशियल रेफरेंस नंबर के साथ लॉग हो जाती है।'
                          )
                      : t(
                          'Dossier formally logged with Udaan Credit Underwriting Desk with official reference number.',
                          'फाइल हमारे अधिकृत क्रेडिट डेस्क पर ऑफिशियल रेफरेंस नंबर के साथ लॉग हो जाती है।'
                        ),
                  },
                  {
                    step: '04',
                    title: t('Credit Underwriting Review', 'क्रेडिट रिव्यू व असेसमेंट'),
                    active: activeApp.status === 'underwriting',
                    done: ['approved', 'disbursed'].includes(activeApp.status),
                    detail: t(
                      'Credit Manager verifies FOIR ratio, cashflow stability, and approves final Loan & ROI.',
                      'क्रेडिट मैनेजर आपकी आय व FOIR देखकर फाइनल लोन राशि व ब्याज दर मंजूर करता है।'
                    ),
                  },
                  {
                    step: '05',
                    title: t('Sanctioned + OTP e-Sign', 'सैंक्शन व OTP ई-साइन'),
                    active: activeApp.status === 'approved',
                    done: activeApp.status === 'disbursed',
                    detail: shouldShowRbi(getWebsiteConfig())
                      ? t(
                          'Sanction Letter & RBI KFS issued. Sign via 4-digit OTP, confirm ₹1 Penny-Drop & activate NPCI e-Mandate.',
                          'सैंक्शन लेटर मिलता है। 4-अंकों के OTP से RBI KFS साइन करें, ₹1 पेनी-ड्रॉप व e-Mandate पूरा करें।'
                        )
                      : t(
                          'Sanction Letter & KFS issued. Sign via 4-digit OTP, confirm Bank A/C & activate NPCI e-Mandate.',
                          'सैंक्शन लेटर मिलता है। 4-अंकों के OTP से KFS साइन करें, बैंक खाता व e-Mandate पूरा करें।'
                        ),
                  },
                  {
                    step: '06',
                    title: t('Final Step: Bank Credit (UTR)', 'फाइनल स्टेप: बैंक में पैसा ट्रांसफर'),
                    active: activeApp.status === 'disbursed',
                    done: activeApp.status === 'disbursed',
                    detail: t(
                      'Net loan amount is credited via NEFT/IMPS directly to your verified Bank Account with official UTR.',
                      'नेट लोन राशि NEFT/IMPS से सीधे आपके सत्यापित बैंक खाते में UTR नंबर के साथ ट्रांसफर हो जाती है।'
                    ),
                  },
                ].map((stage) => (
                  <div
                    key={stage.step}
                    className={`p-3 rounded-xl border space-y-1 ${
                      stage.done
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800'
                        : stage.active
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 dark:border-amber-600'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-black text-[11px] text-slate-600 dark:text-slate-400">
                        STAGE {stage.step}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          stage.done
                            ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300'
                            : stage.active
                            ? 'bg-amber-300 dark:bg-amber-400 text-slate-950 border border-amber-400'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {stage.done ? 'Completed ✓' : stage.active ? 'Current Stage' : 'Upcoming'}
                      </span>
                    </div>
                    <strong className="text-slate-900 dark:text-white block">{stage.title}</strong>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">{stage.detail}</p>
                  </div>
                ))}
              </div>
            </details>
            </div>
            )}
            </div>

            {/* DYNAMIC DECISION BANNER (Wrapped under showVerdictSection in clientPortalMode) */}
            {(!clientPortalMode || showVerdictSection) && (
              <>
            {/* CASE 1: APPROVED / SANCTIONED (Standalone Tracker Only — Portal handles EMI & PDFs cleanly in My Loan) */}
            {!clientPortalMode && activeApp.status === 'approved' && activeApp.sanctionDetails && (
              <div className="bg-gradient-to-br from-[#FFFDF7] via-amber-50/40 to-emerald-50/60 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/35 border border-amber-300/90 dark:border-amber-500/40 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-2">
                    <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-extrabold text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Congratulations! Loan Approved &amp; Formally Sanctioned</span>
                    </div>

                    {showPartners && (
                      <div className="pt-1">
                        <div className="inline-block dark:bg-white dark:px-3 dark:py-1.5 dark:rounded-xl">
                          <PartnerLogo partner={activeApp.assignedPartner} size="lg" variant="full" />
                        </div>
                      </div>
                    )}

                    <p className="text-xs text-slate-700 dark:text-slate-300 max-w-xl leading-relaxed">
                      Your loan application has been formally approved by{' '}
                      <strong>
                        {showPartners ? `the credit committee of ${activeApp.assignedPartner}` : 'the Udaan Finance Credit Committee'}
                      </strong>. Your HD Sanction Letter, Official Email &amp;{' '}
                      {shouldShowRbi(getWebsiteConfig()) ? 'RBI KFS PDF' : 'Key Fact Statement (KFS) PDF'} are ready
                      {isZeroProcessingFeeActive(getWebsiteConfig()) ? ' (with ₹0 Zero Processing Fee).' : '.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowSanctionModal(true)}
                      className="min-h-[44px] px-4 py-2.5 bg-gradient-to-r from-amber-300 to-amber-400 hover:from-amber-400 hover:to-amber-400 text-slate-950 border border-amber-500/60 text-xs font-extrabold rounded-xl shadow-sm flex items-center justify-center gap-2 transition-colors"
                    >
                      <Printer className="w-4 h-4" />
                      <span>View &amp; Save HD PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        downloadOfflineHdDocument(activeApp, getWebsiteConfig());
                        showToast('HD Sanction Letter downloaded!');
                      }}
                      className="min-h-[44px] px-3.5 py-2.5 bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-slate-700 text-slate-900 dark:text-white border border-emerald-300 dark:border-emerald-700 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Download className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                      <span>Download File</span>
                    </button>

                    {notifications[0] && (
                      <button
                        type="button"
                        onClick={() => setSelectedMailNotif(notifications[0])}
                        className="min-h-[44px] px-3.5 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Mail className="w-4 h-4" />
                        <span>Official Mail</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Approved Terms Highlights */}
                {(() => {
                  const kfs = computeKfsAndSchedule(activeApp, getWebsiteConfig());
                  return (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 bg-[#FFFDF8] dark:bg-slate-950/60 rounded-xl border border-amber-300/75 dark:border-amber-500/30 text-xs">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Sanctioned Amount</span>
                        <div className="flex items-baseline gap-1 mt-0.5">
                          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">Rs</span>
                          <strong className="text-base font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {formatINR(activeApp.sanctionDetails!.sanctionedAmount).replace(/^₹\s*/, '')}
                          </strong>
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Approved ROI</span>
                        <strong className="text-base font-bold font-mono text-slate-900 dark:text-white tabular-nums mt-0.5 block">
                          {activeApp.sanctionDetails!.approvedRoi.toFixed(2)}% p.a.
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Monthly EMI</span>
                        <strong className="text-base font-bold font-mono text-slate-900 dark:text-white tabular-nums mt-0.5 block">
                          {formatINR(activeApp.sanctionDetails!.monthlyEmi)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Approved Tenor</span>
                        <strong className="text-base font-bold font-mono text-slate-900 dark:text-white tabular-nums mt-0.5 block">
                          {activeApp.sanctionDetails!.approvedTenureMonths} Months
                        </strong>
                      </div>
                      <div className="col-span-2 sm:col-span-1 pt-2 sm:pt-0 border-t sm:border-t-0 sm:border-l border-amber-200/80 dark:border-slate-800 sm:pl-3">
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold block text-[11px]">Net Bank Credit</span>
                        <div className="flex items-baseline gap-1 mt-0.5">
                          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">Rs</span>
                          <strong className="text-base font-black font-mono text-emerald-700 dark:text-emerald-300 tabular-nums">
                            {formatINR(kfs.netDisbursalAmount).replace(/^₹\s*/, '')}
                          </strong>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between text-xs text-slate-700 dark:text-slate-300 gap-2 pt-1">
                  <span>
                    <strong>Next Step:</strong>{' '}
                    {activeApp.disbursalChecklist?.docFeeEnabledByAdmin
                      ? `Complete the post-approval steps below (₹${appConfig.documentationFeeAmount ?? 999} Company QR Documentation Fee, Final KFS e-Sign, Target Bank A/C & NPCI e-Mandate) for same-day NEFT credit.`
                      : 'Complete the post-approval steps below (Final KFS e-Sign, Target Bank A/C & NPCI e-Mandate) for same-day NEFT credit.'}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                    Letter Ref: {activeApp.sanctionDetails.sanctionLetterNo}
                  </span>
                </div>
              </div>
            )}

            {/* POST-SANCTION PENNY DROP & NPCI e-MANDATE CHECKLIST (Standalone Tracker Only — Portal has dedicated Disbursal Desk) */}
            {!clientPortalMode && activeApp.status === 'approved' && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-300/80 dark:border-slate-800 overflow-hidden shadow-xs">
                {clientPortalMode && (
                  <button
                    type="button"
                    onClick={() => setShowDisbursalFlowSection((v) => !v)}
                    aria-expanded={showDisbursalFlowSection}
                    className="w-full min-h-[54px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-amber-50/40 dark:hover:bg-slate-800/70 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 border border-amber-300/70 dark:border-amber-700/50 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <strong className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white block truncate">
                          {t('Post-Approval Finalization & Disbursal Desk', 'अप्रूवल के बाद बैंक रिलीज़ के चरण')}
                        </strong>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                          {activeApp.disbursalChecklist?.docFeeEnabledByAdmin
                            ? shouldShowRbi(getWebsiteConfig())
                              ? t('₹999 Stamp QR Fee, RBI KFS e-Sign, Bank A/C & NPCI e-Mandate', '₹999 फीस, RBI KFS साइन, बैंक खाता व e-Mandate')
                              : t('₹999 Stamp QR Fee, KFS e-Sign, Bank A/C & NPCI e-Mandate', '₹999 फीस, KFS साइन, बैंक खाता व e-Mandate')
                            : shouldShowRbi(getWebsiteConfig())
                            ? t('RBI KFS e-Sign, Bank A/C & NPCI e-Mandate', 'RBI KFS साइन, बैंक खाता व e-Mandate')
                            : t('KFS e-Sign, Bank A/C & NPCI e-Mandate', 'KFS साइन, बैंक खाता व e-Mandate')}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                        {t('4 Steps', '4 चरण')}
                      </span>
                      {showDisbursalFlowSection ? (
                        <ChevronUp className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      )}
                    </div>
                  </button>
                )}

                {(!clientPortalMode || showDisbursalFlowSection) && (
                  <div className={clientPortalMode ? 'p-4 border-t border-slate-100 dark:border-slate-800' : ''}>
                    <PostSanctionDisbursalFlow
                      app={activeApp}
                      onUpdated={setActiveApp}
                      onToast={showToast}
                    />
                  </div>
                )}
              </div>
            )}

            {/* CASE 2: REJECTED BY PARTNER */}
            {activeApp.status === 'rejected' && activeApp.rejectionDetails && (
              <div className="bg-rose-50/70 dark:bg-rose-950/35 border border-rose-300 dark:border-rose-800 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-2">
                    <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-extrabold text-rose-800 dark:text-rose-300">
                      <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      <span>
                        Application Declined by{' '}
                        {showPartners ? activeApp.rejectionDetails.rejectedBy : 'Credit Underwriting Desk'}
                      </span>
                    </div>
                    {showPartners && (
                      <div className="pt-1">
                        <div className="inline-block dark:bg-white dark:px-2.5 dark:py-1 dark:rounded-lg">
                          <PartnerLogo partner={activeApp.rejectionDetails.rejectedBy} size="md" variant="full" />
                        </div>
                      </div>
                    )}
                    <p className="text-xs text-slate-700 dark:text-slate-300">
                      Primary Policy Reason: <strong className="text-slate-900 dark:text-white">{activeApp.rejectionDetails.primaryReason}</strong>
                    </p>
                  </div>

                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono shrink-0">
                    Declined on: {formatDateOnly(activeApp.rejectionDetails.rejectionDate)}
                  </span>
                </div>

                <div className="p-4 bg-white dark:bg-slate-900 rounded-lg border border-rose-200 dark:border-rose-800/70 text-xs text-slate-700 dark:text-slate-300 space-y-1.5">
                  <span className="font-semibold text-slate-900 dark:text-white block">
                    {showPartners ? 'Bank Underwriting Desk Remarks:' : 'Credit Underwriting Desk Remarks:'}
                  </span>
                  <p className="leading-relaxed">
                    {sanitizeCustomerCopy(activeApp.rejectionDetails.detailedRemarks, getWebsiteConfig())}
                  </p>
                </div>

                {/* Udaan Finance Agency Recommendation Card */}
                <div className="p-4 bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-300 dark:border-amber-800/70 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <Info className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <span className="text-xs font-bold text-amber-900 dark:text-amber-300 block">
                        Udaan Finance Low-CIBIL Rescue Advisory: Alternative Approval Path Available!
                      </span>
                      <p className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                        {sanitizeCustomerCopy(activeApp.rejectionDetails.agencyRecommendation, getWebsiteConfig())}
                      </p>
                    </div>
                  </div>

                  {activeApp.rejectionDetails.canReapplyWithAnotherPartner && (
                    <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-3">
                      <button
                        onClick={() => handleRequestPartnerReroute(activeApp.rejectionDetails?.suggestedPartner || 'Si Creva Capital')}
                        className="px-4 py-2 bg-gradient-to-r from-amber-300 to-amber-400 hover:from-amber-400 hover:to-amber-400 text-slate-950 border border-amber-500/70 text-xs font-bold rounded-lg transition-colors flex items-center gap-2 shadow-xs shrink-0"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-amber-400 dark:text-slate-950" />
                        <span>
                          {showPartners
                            ? `Re-Route File to ${activeApp.rejectionDetails?.suggestedPartner || 'Si Creva Capital NBFC'}`
                            : 'Re-Route File to Alternate Credit Desk'}
                        </span>
                      </button>
                      <div className="flex items-center gap-2">
                        {showPartners && (
                          <div className="dark:bg-white dark:px-2 dark:py-0.5 dark:rounded">
                            <PartnerLogo partner={activeApp.rejectionDetails?.suggestedPartner || 'Si Creva Capital'} size="sm" variant="full" />
                          </div>
                        )}
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          (Zero CIBIL impact for internal re-routing)
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* CASE 3: DISBURSED (Standalone Tracker Only — Portal has My Loan for Servicing & SOA) */}
            {!clientPortalMode && activeApp.status === 'disbursed' && activeApp.sanctionDetails && (
              <div className="bg-gradient-to-br from-[#FFFDF7] via-amber-50/35 to-emerald-50/70 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/35 border border-amber-300/90 dark:border-amber-500/40 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-sm sm:text-base font-extrabold text-emerald-900 dark:text-emerald-300">
                        Loan Successfully Disbursed!
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Net proceeds credited via NEFT/RTGS. Download your HD Disbursal Advice &amp;{' '}
                      {shouldShowRbi(getWebsiteConfig()) ? 'RBI KFS PDF' : 'KFS PDF'} or view official email receipt.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowSanctionModal(true)}
                      className="min-h-[42px] px-4 py-2 bg-gradient-to-r from-amber-300 to-amber-400 hover:from-amber-400 hover:to-amber-400 text-slate-950 text-xs font-extrabold rounded-xl flex items-center gap-1.5 border border-amber-500/60"
                    >
                      <Printer className="w-4 h-4" />
                      <span>HD Disbursal &amp; KFS PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        downloadOfflineHdDocument(activeApp, getWebsiteConfig());
                        showToast('HD Disbursal Advice downloaded!');
                      }}
                      className="min-h-[42px] px-3.5 py-2 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-900/40 text-emerald-900 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 text-xs font-bold rounded-xl flex items-center gap-1.5"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download File</span>
                    </button>
                    {notifications[0] && (
                      <button
                        type="button"
                        onClick={() => setSelectedMailNotif(notifications[0])}
                        className="min-h-[42px] px-3.5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold rounded-xl flex items-center gap-1.5"
                      >
                        <Mail className="w-4 h-4" />
                        <span>Official Mail</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs bg-[#FFFDF8] dark:bg-slate-950/60 p-4 rounded-xl border border-amber-300/75 dark:border-amber-500/30">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Net Disbursed Amount</span>
                    <div className="flex items-baseline gap-1 mt-0.5">
                      <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">Rs</span>
                      <strong className="text-base font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatINR(activeApp.sanctionDetails.disbursedAmount || activeApp.sanctionDetails.sanctionedAmount).replace(/^₹\s*/, '')}
                      </strong>
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">NEFT / RTGS Bank UTR</span>
                    <strong className="text-xs font-mono text-slate-900 dark:text-white">
                      {activeApp.sanctionDetails.disbursementUtr || 'UTR-PENDING-RELEASE'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Disbursal Date</span>
                    <strong className="text-xs font-mono text-slate-900 dark:text-white">
                      {activeApp.sanctionDetails.disbursementDate ? formatDateOnly(activeApp.sanctionDetails.disbursementDate) : 'Today'}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            {/* ACTIVE LOAN SERVICING VAULT (Standalone Tracker Only) */}
            {!clientPortalMode && activeApp.status === 'disbursed' && (() => {
              const mob10 = (activeApp.customer.mobile || '').replace(/\D/g, '').slice(-10);
              const em = (activeApp.customer.email || '').trim().toLowerCase();
              const linkedClient = getRegisteredClients().find(
                (c) =>
                  (activeApp.ownerUid && c.ownerUid === activeApp.ownerUid) ||
                  (mob10.length === 10 && (c.phone || '').replace(/\D/g, '').slice(-10) === mob10) ||
                  (em && (c.email || '').trim().toLowerCase() === em)
              );
              const standaloneRepayEnabled =
                activeApp.disbursalChecklist?.repaymentEnabledByAdmin !== undefined
                  ? activeApp.disbursalChecklist.repaymentEnabledByAdmin === true
                  : linkedClient?.repaymentEnabledByAdmin === true;
              return <ActiveLoanServicingVault app={activeApp} repaymentEnabled={standaloneRepayEnabled} />;
            })()}

            {/* CASE 4: IN UNDERWRITING / SENT TO PARTNER */}
            {(activeApp.status === 'underwriting' || activeApp.status === 'sent_to_partner' || activeApp.status === 'docs_verified' || activeApp.status === 'submitted') && (
              <div className="bg-gradient-to-br from-[#FFFDF7] via-[#FFF8E1] to-[#FEF3C7]/80 dark:from-slate-900 dark:to-slate-950 text-slate-950 dark:text-white rounded-2xl p-5 sm:p-6 shadow-xs border border-amber-300 dark:border-amber-400/30 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 max-w-2xl">
                    <span className="text-xs font-mono font-bold text-amber-900 dark:text-emerald-400 uppercase tracking-wider block">
                      Active Processing Stage · Priority Underwriting Desk · {deriveLoanAccountId(activeApp)}
                    </span>
                    <h3 className="text-lg sm:text-xl font-extrabold text-slate-950 dark:text-white">
                      {statusMeta?.label}
                    </h3>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {activeApp.status === 'underwriting'
                        ? `The credit underwriting team at ${showPartners ? activeApp.assignedPartner : 'Udaan Finance Credit Desk'} is evaluating your verified income documents for formal sanction release.`
                        : activeApp.status === 'sent_to_partner'
                        ? `Your file is actively logged with ${showPartners ? activeApp.assignedPartner : 'the Udaan Credit Review Desk'}. Your dedicated senior credit manager is coordinating fast sign-off.`
                        : 'Your application is undergoing internal KYC & banking scrub before final underwriting review — protecting your CIBIL score with ₹0 advance fee.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {activeApp.partnerRefNumber && (
                      <div className="px-3.5 py-2 bg-white/90 dark:bg-slate-800 rounded-xl border border-amber-300 dark:border-slate-700 text-left">
                        <span className="text-[10px] text-amber-800 dark:text-slate-400 block uppercase font-bold">Bank / Desk Ref</span>
                        <strong className="font-mono text-xs text-slate-950 dark:text-amber-300">{activeApp.partnerRefNumber}</strong>
                      </div>
                    )}

                    <span className="min-h-[42px] px-3.5 py-2 bg-white/80 dark:bg-slate-800 border border-amber-300 dark:border-slate-700 text-amber-900 dark:text-amber-300 text-xs font-bold rounded-xl flex items-center gap-1.5">
                      <FileText className="w-4 h-4" />
                      <span>{t('Sanction PDF unlocks on approval', 'अप्रूवल पर सैंक्शन PDF मिलेगा')}</span>
                    </span>

                    {notifications[0] && (
                      <button
                        type="button"
                        onClick={() => setSelectedMailNotif(notifications[0])}
                        className="min-h-[42px] px-4 py-2 bg-gradient-to-r from-amber-300 to-amber-400 hover:from-amber-400 hover:to-amber-400 border border-amber-500/60 text-slate-950 text-xs font-black rounded-xl flex items-center gap-1.5 transition-colors"
                      >
                        <Mail className="w-4 h-4" />
                        <span>Official Login Mail</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
              </>
            )}

            {/* STANDALONE / PRE-APPROVAL COMPANY QR PAYMENT DESK (WHEN ENABLED BY ADMIN OR REDIRECTED AFTER SUBMIT) */}
            {activeApp.status !== 'approved' &&
              activeApp.status !== 'disbursed' &&
              activeApp.status !== 'rejected' &&
              (activeApp.disbursalChecklist?.docFeeEnabledByAdmin === true ||
                appConfig.enableDocFeePaymentPage === true ||
                docFeeRedirectActive) && (
                <CompanyDocFeePaymentCard
                  app={activeApp}
                  onUpdated={setActiveApp}
                  onToast={showToast}
                  standalonePreApproval
                />
              )}

            {/* LOAN NOTIFICATIONS & OFFICIAL EMAIL INBOX (Touch-to-Expand Bar in clientPortalMode) */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-amber-800/60 overflow-hidden shadow-xs">
              {clientPortalMode && (
                <button
                  type="button"
                  onClick={() => setShowInboxSection((v) => !v)}
                  aria-expanded={showInboxSection}
                  className="w-full min-h-[54px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-amber-50/40 dark:hover:bg-slate-800/70 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-300 border border-amber-300/60 flex items-center justify-center shrink-0">
                      <Bell className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <strong className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white block truncate">
                        {t('Loan Notifications & Official Mail Inbox', 'लोन अलर्ट और ऑफिशियल बैंक ईमेल')}
                      </strong>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                        {t('Sanction alerts, bank login mail & official PDF notices', 'सैंक्शन अलर्ट, बैंक लॉगिन ईमेल और आधिकारिक नोटिस')}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {notifications.filter((n) => !n.isRead).length > 0 ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">
                        {notifications.filter((n) => !n.isRead).length} New
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-bold">
                        {notifications.length}
                      </span>
                    )}
                    {showInboxSection ? (
                      <ChevronUp className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    )}
                  </div>
                </button>
              )}

              {(!clientPortalMode || showInboxSection) && (
                <div className={`p-5 sm:p-6 space-y-4 ${clientPortalMode ? 'border-t border-slate-100 dark:border-slate-800' : ''}`}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-300 flex items-center justify-center shrink-0">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                        Loan Notifications &amp; Official Mail Inbox
                      </h3>
                      {notifications.filter((n) => !n.isRead).length > 0 && (
                        <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-black">
                          {notifications.filter((n) => !n.isRead).length} New
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Every sanction alert, bank login confirmation, Official Email &amp; HD PDF notice dispatched for {activeApp.id}.
                    </p>
                  </div>
                </div>

                {notifications.some((n) => !n.isRead) && (
                  <button
                    type="button"
                    onClick={() => {
                      markAllNotificationsRead(activeApp.id);
                      setNotifications(getClientNotifications(activeApp.id));
                    }}
                    className="min-h-[38px] px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 self-start sm:self-auto"
                  >
                    <CheckCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Mark All Read</span>
                  </button>
                )}
              </div>

              {notifications.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                  No official notifications logged yet for this application.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {notifications.map((notif) => (
                    <div
                      key={notif.id}
                      onClick={() => setSelectedMailNotif(notif)}
                      className={`p-3.5 sm:p-4 rounded-xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        notif.isRead
                          ? 'bg-slate-50/70 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-amber-300 dark:hover:border-amber-500'
                          : 'bg-amber-50/60 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 hover:border-amber-400 shadow-2xs'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-bold text-amber-900 dark:text-amber-300">{notif.channel}</span>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="font-mono text-slate-500 dark:text-slate-400">{formatDate(notif.createdAt)}</span>
                          {notif.acknowledgedAt && (
                            <>
                              <span className="text-slate-300 dark:text-slate-600">·</span>
                              <span className="text-emerald-700 dark:text-emerald-400 font-bold inline-flex items-center gap-1">
                                <CheckCheck className="w-3 h-3" /> Confirmed
                              </span>
                            </>
                          )}
                        </div>
                        <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                          {notif.title}
                        </h4>
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{notif.message}</p>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 block truncate">
                          Mail Subject: {notif.emailSubject}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedMailNotif(notif);
                          }}
                          className="min-h-[40px] px-3.5 py-2 bg-gradient-to-r from-amber-300 to-amber-400 hover:from-amber-400 hover:to-amber-400 border border-amber-500/60 text-slate-950 text-xs font-black rounded-xl flex items-center gap-1.5"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span>Read Official Mail</span>
                        </button>

                        {notif.hasPdfAttachment && (activeApp.status === 'approved' || activeApp.status === 'disbursed') && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowSanctionModal(true);
                            }}
                            className="min-h-[40px] px-3 py-2 bg-white dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 border border-amber-300 dark:border-slate-600 text-amber-950 dark:text-slate-200 text-xs font-bold rounded-xl flex items-center gap-1.5"
                          >
                            <Download className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                            <span>HD PDF</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
                </div>
              )}
            </div>

            {/* 1-Tap Direct Missing / Re-upload Requested Document Upload Bar (Works Login-Free via ?track= link) */}
            {(() => {
              const actionDocs = activeApp.documents.filter(
                (d) => d.status === 'Not Uploaded' || d.status === 'Re-upload Requested'
              );
              const pendingDocs = activeApp.documents.filter((d) => d.status !== 'Verified');
              const reuploadDocs = activeApp.documents.filter((d) => d.status === 'Re-upload Requested');
              if (pendingDocs.length === 0) return null;
              return (
                <div
                  className={`rounded-2xl border p-4 space-y-3 text-xs ${
                    reuploadDocs.length > 0
                      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-950 dark:text-rose-200'
                      : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <Upload className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <strong className="font-extrabold block">
                          {reuploadDocs.length > 0
                            ? t(
                                `Action Needed: ${reuploadDocs.length} Document Re-upload Requested`,
                                `तुरंत ध्यान दें: ${reuploadDocs.length} दस्तावेज़ दोबारा अपलोड करने को कहा गया है`
                              )
                            : actionDocs.length > 0
                            ? t(
                                `${actionDocs.length} Document${actionDocs.length > 1 ? 's' : ''} Pending Upload — 1-Tap Upload Below`,
                                `${actionDocs.length} दस्तावेज़ बाकी हैं — नीचे 1 टैप में फोटो/PDF अपलोड करें`
                              )
                            : `${pendingDocs.length} KYC Document${pendingDocs.length > 1 ? 's' : ''} Pending Desk Verification`}
                        </strong>
                        <span className="text-[11px] opacity-90 block mt-0.5">
                          {actionDocs.length > 0
                            ? t(
                                'No login required on your tracking link — select Gallery photo or PDF and it syncs live to Admin.',
                                'बिना लॉगिन के यहीं से Gallery फोटो या PDF चुनें — सीधे लोन अधिकारी को दिख जाएगा।'
                              )
                            : t(
                                'Our credit officer is reviewing your uploaded KYC & income documents.',
                                'हमारा क्रेडिट अधिकारी आपके अपलोड दस्तावेज़ों की जांच कर रहा है।'
                              )}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowFullDossier(true);
                        setIsUploadingDoc(true);
                      }}
                      className="min-h-[38px] px-3.5 py-1.5 bg-white dark:bg-slate-900 border border-amber-400 text-slate-900 dark:text-amber-300 font-bold rounded-xl shrink-0"
                    >
                      {t('Open All Docs →', 'सभी दस्तावेज़ देखें →')}
                    </button>
                  </div>

                  {actionDocs.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {actionDocs.map((doc) => {
                        const isBusy = quickDocUploadingId === doc.id;
                        const isReupload = doc.status === 'Re-upload Requested';
                        const docHint = /aadhaar.*back|back.*aadhaar/i.test(doc.name)
                          ? t('Back side photo (पता व QR वाला पीछे का हिस्सा)', 'पता व QR वाला आधार का पीछे का हिस्सा चुनें')
                          : /aadhaar|uid/i.test(doc.name)
                          ? t('Front side photo (नाम व फ़ोटो वाला आगे का हिस्सा)', 'नाम व फ़ोटो वाला आधार का आगे का हिस्सा चुनें')
                          : /\bpan\b/i.test(doc.name)
                          ? t('PAN Card front photo (पैन कार्ड के आगे की साफ़ फ़ोटो)', 'पैन कार्ड के आगे की साफ़ फ़ोटो चुनें')
                          : /bank/i.test(doc.name)
                          ? t('6 Months Bank PDF or Passbook photo (बैंक स्टेटमेंट PDF / पासबुक)', '6 माह बैंक स्टेटमेंट PDF या पासबुक की फ़ोटो चुनें')
                          : /salary|income|itr/i.test(doc.name)
                          ? t('3 Months Salary Slip / ITR (सैलरी स्लिप या ITR फ़ोटो)', 'सैलरी स्लिप या ITR की फ़ोटो/PDF चुनें')
                          : /selfie/i.test(doc.name)
                          ? t('Clear front face selfie (चेहरे की साफ़ सेल्फी फ़ोटो)', 'चेहरे की साफ़ फ़ोटो चुनें')
                          : t('Gallery photo or PDF (साफ़ फ़ोटो या PDF चुनें)', 'साफ़ फ़ोटो या PDF चुनें');
                        return (
                          <div
                            key={doc.id}
                            className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 bg-white dark:bg-slate-900 ${
                              isReupload
                                ? 'border-rose-300 dark:border-rose-700'
                                : 'border-amber-300/80 dark:border-slate-700'
                            }`}
                          >
                            <div className="min-w-0">
                              <strong className="text-slate-900 dark:text-white block truncate text-xs">
                                {doc.name}
                              </strong>
                              <span className="text-[10px] text-slate-600 dark:text-slate-300 block truncate">
                                {docHint}
                              </span>
                              <span
                                className={`text-[10px] font-bold block truncate mt-0.5 ${
                                  isReupload
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {isReupload
                                  ? doc.reviewNote || t('Re-upload clearer photo/PDF', 'साफ़ फोटो दोबारा अपलोड करें')
                                  : t('Missing · Tap Upload File', 'बाकी है · बटन दबाकर अपलोड करें')}
                              </span>
                            </div>
                            <label
                              className={`relative overflow-hidden min-h-[36px] px-3 py-1.5 rounded-lg text-[11px] font-black inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                                isBusy
                                  ? 'bg-amber-200 text-slate-900 cursor-wait'
                                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              }`}
                            >
                              {isBusy ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Upload className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {isBusy
                                  ? t('Uploading...', 'अपलोड...')
                                  : t('Upload File', 'अपलोड करें')}
                              </span>
                              <input
                                type="file"
                                disabled={isBusy}
                                accept="application/pdf,image/*,.pdf,.jpg,.jpeg,.png,.webp"
                                onChange={(e) => handleQuickReplaceDocument(doc, e)}
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                              />
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Compact Uploaded & Pending Documents Strip (Always Visible Without Expanding Drawer) */}
            {activeApp.documents.length > 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs shadow-2xs">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="font-bold text-slate-700 dark:text-slate-300 mr-1">
                    {t('Docs:', 'दस्तावेज़:')}
                  </span>
                  {activeApp.documents.map((doc) => {
                    const isVerified = doc.status === 'Verified';
                    const isPendingReview = doc.status === 'Pending Review';
                    const isReup = doc.status === 'Re-upload Requested';
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => setSelectedPreviewDoc(doc)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors ${
                          isVerified
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : isPendingReview
                            ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                            : isReup
                            ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                            : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                        }`}
                      >
                        {doc.name.split('(')[0].trim().slice(0, 18)}{' '}
                        {isVerified ? '✓✓' : isPendingReview ? '✓' : isReup ? '!' : '·'}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowFullDossier(true);
                    setIsUploadingDoc(true);
                  }}
                  className="text-[11px] font-extrabold text-amber-800 dark:text-amber-300 hover:underline shrink-0"
                >
                  {t('+ Upload More Docs', '+ अन्य दस्तावेज़ जोड़ें')}
                </button>
              </div>
            )}

            {/* Collapsible Dossier, Docs, Timeline & RM Tools Drawer (Keeps Status View Zero-Confusion) */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
              <button
                type="button"
                onClick={() => setShowFullDossier((prev) => !prev)}
                className="w-full min-h-[52px] px-5 py-3.5 bg-slate-50 dark:bg-slate-800/80 hover:bg-amber-50/40 dark:hover:bg-slate-800 flex items-center justify-between gap-3 text-left transition-colors"
              >
                <div>
                  <strong className="text-sm font-extrabold text-slate-900 dark:text-white block">
                    {t('Documents, Timeline, FOIR Match & Helpdesk Details', 'डॉक्यूमेंट्स, लाइव टाइमलाइन व सहायता विवरण')}
                  </strong>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {activeApp.documents.length} Documents · {activeApp.timeline.filter((i) => i.isClientVisible).length} Status Updates · Officer Support
                  </span>
                </div>
                <span className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1 shrink-0">
                  {showFullDossier ? (
                    <>
                      <span>{t('Hide', 'छुपाएं')}</span>
                      <ChevronUp className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      <span>{t('View Docs & Timeline', 'डॉक्यूमेंट व लॉग देखें')}</span>
                      <ChevronDown className="w-4 h-4" />
                    </>
                  )}
                </span>
              </button>

              {showFullDossier && (
                <div className="p-5 sm:p-6 space-y-6 border-t border-slate-200 dark:border-slate-800">
                  {/* Split Grid: Details + Documents + Timeline */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                    {/* Left Column (7 cols): Customer Profile & Document Locker */}
                    <div className="lg:col-span-7 space-y-6">
                      {/* Borrower & Employment Summary */}
                      <div className="bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 p-5 shadow-xs space-y-4">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                          Applicant Information
                        </h3>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                          <div>
                            <span className="text-slate-400 block text-[11px]">Full Name</span>
                            <strong className="text-slate-900 dark:text-white">{activeApp.customer.fullName}</strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Contact Mobile</span>
                            <strong className="font-mono text-slate-900 dark:text-white">{activeApp.customer.mobile}</strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">PAN Card</span>
                            <strong className="font-mono text-slate-900 dark:text-white">
                              {activeApp.customer.panNumber === 'XXXXX****X'
                                ? t('Protected (Login to unmask)', 'सुरक्षित (OTP लॉगिन से देखें)')
                                : activeApp.customer.panNumber}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Employment Type</span>
                            <strong className="text-slate-900 dark:text-white">{activeApp.financials.employmentType}</strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Company / Business</span>
                            <strong className="text-slate-900 dark:text-white">{activeApp.financials.employerOrBusinessName}</strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Monthly Take-Home</span>
                            <strong className="font-mono text-slate-900 dark:text-white tabular-nums">
                              {formatINR(activeApp.financials.monthlyInHandIncome)}
                            </strong>
                          </div>
                          {showCibilInfo && (
                            <div>
                              <span className="text-slate-400 block text-[11px]">Estimated CIBIL</span>
                              <strong className="font-mono text-slate-900 dark:text-white">{activeApp.financials.estimatedCibilScore}</strong>
                            </div>
                          )}
                          <div>
                            <span className="text-slate-400 block text-[11px]">Salary / Primary Bank</span>
                            <strong className="text-slate-900 dark:text-white">{activeApp.financials.salaryCreditBank}</strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[11px]">Existing Active EMIs</span>
                            <strong className="font-mono text-slate-900 dark:text-white tabular-nums">
                              {formatINR(activeApp.financials.existingActiveEmis)}
                            </strong>
                          </div>
                        </div>
                      </div>

                      {/* Documents Locker */}
                      <div className="bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 p-5 shadow-xs space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                              Document Locker &amp; Verification
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Uploaded KYC &amp; income documents verified for partner bank compliance.
                            </p>
                          </div>

                          <button
                            onClick={() => setIsUploadingDoc(!isUploadingDoc)}
                            className="px-3 py-1.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 shrink-0"
                          >
                            <Upload className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                            <span>Upload More Docs</span>
                          </button>
                        </div>

                        {isUploadingDoc && (
                          <form onSubmit={handleUploadAdditionalDoc} className="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
                            <span className="text-xs font-bold text-slate-900 dark:text-white block">
                              {t('Submit Additional / Requested Document', 'कौन सा दस्तावेज़ अपलोड करना है? पहले 1 टैप में चुनें')}
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {[
                                { label: 'PAN Card', name: 'PAN Card Copy', cat: 'Identity Proof' },
                                { label: t('Aadhaar Front (आगे)', 'आधार आगे (Front)'), name: 'Aadhaar Card (Front Side)', cat: 'Identity Proof' },
                                { label: t('Aadhaar Back (पीछे)', 'आधार पीछे (Back)'), name: 'Aadhaar Card (Back Side)', cat: 'Identity Proof' },
                                { label: t('Bank Statement', 'बैंक स्टेटमेंट'), name: '6 Months Bank Account Statement', cat: 'Banking' },
                                { label: t('Salary Slip / ITR', 'सैलरी स्लिप / ITR'), name: 'Last 3 Months Salary Slips / Financials', cat: 'Income Proof' },
                              ].map((preset) => (
                                <button
                                  key={preset.name}
                                  type="button"
                                  onClick={() => {
                                    setNewDocName(preset.name);
                                    setNewDocCategory(preset.cat);
                                  }}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                                    newDocName === preset.name
                                      ? 'bg-amber-400 text-slate-950 border-amber-500'
                                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                              <div>
                                <label className="text-slate-600 dark:text-slate-300 font-semibold block mb-1">Document Category</label>
                                <select
                                  value={newDocCategory}
                                  onChange={(e) => setNewDocCategory(e.target.value)}
                                  className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white rounded-xl text-base sm:text-xs"
                                >
                                  <option value="Income Proof">Income Proof (Salary Slips / ITR)</option>
                                  <option value="Banking">Banking (6 Months Statement)</option>
                                  <option value="Identity Proof">Identity Proof (Aadhaar / Voter ID)</option>
                                  <option value="Business Proof">Business Proof (GST / Udhyam)</option>
                                  <option value="Property">Property / Collateral Documents</option>
                                </select>
                              </div>

                              <div>
                                <label className="text-slate-600 dark:text-slate-300 font-semibold block mb-1">Document Name / Title</label>
                                <input
                                  type="text"
                                  value={newDocName}
                                  onChange={(e) => setNewDocName(e.target.value)}
                                  className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white rounded-xl text-base sm:text-xs"
                                  placeholder="e.g. 6 Months Bank Statement with Stamp"
                                  required
                                />
                              </div>
                            </div>

                            <div className="space-y-1.5 text-xs">
                              <label className="text-slate-600 dark:text-slate-300 font-semibold block">
                                Select Photo / Screenshot / PDF (Gallery या PDF चुनें)
                              </label>
                              <div className="flex flex-wrap items-center gap-2">
                                <label className="relative overflow-hidden min-h-[42px] px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-dashed border-amber-400 hover:border-amber-500 text-slate-900 dark:text-white font-bold text-xs inline-flex items-center gap-2 cursor-pointer">
                                  <Upload className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                                  <span>
                                    {selectedAdditionalFile
                                      ? `Selected: ${selectedAdditionalFile.name.slice(0, 36)}`
                                      : 'Choose Gallery Photo or PDF'}
                                  </span>
                                  <input
                                    type="file"
                                    accept="application/pdf,image/*,.pdf,.jpg,.jpeg,.png,.webp"
                                    onChange={(ev) => {
                                      const f = ev.target.files?.[0] || null;
                                      ev.target.value = '';
                                      setAdditionalDocError(null);
                                      setSelectedAdditionalFile(f);
                                    }}
                                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                  />
                                </label>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Android tip: Camera low-memory error आए तो Gallery से फोटो या screenshot चुनें — auto compress हो जाएगा।
                              </p>
                            </div>

                            {additionalDocError && (
                              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 text-[11px] font-bold">
                                {additionalDocError}
                              </div>
                            )}

                            <div className="flex items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                disabled={uploadingAdditionalBusy}
                                onClick={() => {
                                  setIsUploadingDoc(false);
                                  setSelectedAdditionalFile(null);
                                  setAdditionalDocError(null);
                                }}
                                className="min-h-[40px] px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-semibold"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={uploadingAdditionalBusy}
                                className="min-h-[42px] px-4 py-2 bg-gradient-to-r from-amber-300 to-amber-400 hover:from-amber-400 hover:to-amber-400 disabled:opacity-60 border border-amber-500/60 text-slate-950 text-xs font-black rounded-xl inline-flex items-center gap-1.5"
                              >
                                {uploadingAdditionalBusy && (
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                )}
                                <span>
                                  {uploadingAdditionalBusy ? 'Compressing & Uploading...' : 'Confirm & Upload'}
                                </span>
                              </button>
                            </div>
                          </form>
                        )}

                        <div className="space-y-2">
                          {activeApp.documents.map((doc) => (
                            <div
                              key={doc.id}
                              onClick={() => setSelectedPreviewDoc(doc)}
                              className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 text-xs hover:bg-amber-50/40 dark:hover:bg-slate-800 hover:border-amber-300 dark:hover:border-amber-500 transition-colors cursor-pointer"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-8 h-8 rounded bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                                  <FileText className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <span className="font-semibold text-slate-900 dark:text-white block truncate">{doc.name}</span>
                                  <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono truncate">
                                    <span>{doc.fileName}</span>
                                    <span>·</span>
                                    <span>{formatDateOnly(doc.uploadedAt)}</span>
                                  </div>
                                  {doc.reviewNote && (
                                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">{doc.reviewNote}</p>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`text-[11px] px-2 py-0.5 rounded font-semibold shrink-0 inline-flex items-center gap-1 ${
                                    doc.status === 'Verified'
                                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                      : doc.status === 'Re-upload Requested'
                                      ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                                      : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                                  }`}
                                >
                                  {doc.status === 'Verified' && <Lock className="w-3 h-3" />}
                                  <span>{doc.status === 'Verified' ? 'Verified & Locked' : doc.status}</span>
                                </span>
                                <span className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600">
                                  <Eye className="w-3.5 h-3.5" />
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Right Column (5 cols): Activity Timeline & Helpdesk */}
                    <div className="lg:col-span-5 space-y-6">
                      <div className="bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 p-5 shadow-xs space-y-4">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                            Live Application Log
                          </h3>
                          <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">Real-Time Sync</span>
                        </div>

                        <div className="space-y-4 relative before:absolute before:inset-0 before:left-3.5 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
                          {activeApp.timeline
                            .filter((tl) => tl.isClientVisible)
                            .map((item) => (
                              <div key={item.id} className="relative pl-7 space-y-1">
                                <div className="absolute left-2 top-1.5 w-3 h-3 rounded-full bg-amber-400 ring-4 ring-white dark:ring-slate-900" />
                                <div className="flex items-baseline justify-between gap-2">
                                  <span className="text-xs font-bold text-slate-900 dark:text-white">{item.title}</span>
                                  <span className="text-[10px] text-slate-400 font-mono shrink-0">
                                    {formatDate(item.timestamp)}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{item.description}</p>
                                <span className="text-[10px] text-slate-400 font-mono block">
                                  By: {item.actor}
                                </span>
                              </div>
                            ))}
                        </div>
                      </div>

                      <div className="bg-amber-50/50 dark:bg-slate-800/60 rounded-xl border border-amber-200 dark:border-slate-700 p-5 space-y-3 text-xs">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-900 dark:text-slate-400 block">
                          Assigned Relationship Manager · Loan Advisory
                        </span>
                        {(() => {
                          const primaryRm = websiteConfig.rmDirectory?.[0];
                          const rmName = primaryRm?.name || 'Shivam Singh Rajput';
                          const rmRole = primaryRm?.role || 'Relationship Manager · Loan Advisory';
                          const rmCode = primaryRm?.code || 'UF-RM101';
                          const initials = rmName
                            .split(/\s+/)
                            .filter(Boolean)
                            .slice(0, 2)
                            .map((w) => w[0]?.toUpperCase() || '')
                            .join('') || 'SS';
                          const digits = (websiteConfig.helplinePhone || '918957664968').replace(/\D/g, '');
                          const telDigits = digits.length >= 10 ? `91${digits.slice(-10)}` : '918957664968';
                          const waHref = websiteConfig.whatsappLink || 'https://wa.me/message/574JER75TNRRF1';
                          const deskEmail = websiteConfig.supportEmail || 'creditdesk@udaanloan.in';

                          return (
                            <>
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-amber-300 to-amber-400 text-slate-950 border border-amber-500/60 font-bold flex items-center justify-center text-sm shrink-0">
                                  {initials}
                                </div>
                                <div className="min-w-0">
                                  <strong className="text-slate-900 dark:text-white block text-sm truncate">{rmName}</strong>
                                  <span className="text-slate-500 dark:text-slate-400 block">
                                    {rmRole} · {rmCode}
                                  </span>
                                </div>
                              </div>
                              <div className="pt-1 flex flex-wrap items-center gap-2">
                                <a
                                  href={`tel:+${telDigits}`}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-800 dark:text-slate-200 font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                >
                                  <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                  <span>{websiteConfig.helplinePhone || '+91 89576 64968'}</span>
                                </a>
                                <a
                                  href={`mailto:${deskEmail}`}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-800 dark:text-slate-200 font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                >
                                  <Mail className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                  <span>{deskEmail}</span>
                                </a>
                                <a
                                  href={waHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#25D366] hover:bg-[#1ebe5d] text-white rounded-lg font-bold transition-colors"
                                >
                                  <span>WhatsApp Credit Desk</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  </div>

                  {/* Verified Credit, FOIR & 8-Partner Pre-Match Matrix */}
                  <CreditFoirReadinessCard
                    income={activeApp.financials.monthlyInHandIncome}
                    existingEmis={activeApp.financials.existingActiveEmis}
                    cibilScore={activeApp.financials.estimatedCibilScore}
                    showCibil={showCibilInfo}
                    panNumber={activeApp.customer.panNumber}
                    salaryBank={activeApp.financials.salaryCreditBank}
                  />

                  {/* Verified RM Digital Employee ID Card + GRO Grievance Desk */}
                  <RmDigitalIdAndGrievanceDesk
                    applicationId={activeApp.id}
                    clientName={activeApp.customer.fullName}
                    clientPhone={activeApp.customer.mobile}
                    clientEmail={activeApp.customer.email}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* HD Sanction / Provisional File PDF Modal */}
      {showSanctionModal && activeApp && (
        <SanctionLetterModal
          application={activeApp}
          onClose={() => setShowSanctionModal(false)}
        />
      )}

      {/* Official Email & Alert Modal */}
      {selectedMailNotif && activeApp && (
        <OfficialMailAndAlertsModal
          notification={selectedMailNotif}
          application={activeApp}
          onOpenHdPdf={() => setShowSanctionModal(true)}
          onClose={() => {
            setSelectedMailNotif(null);
            loadData();
          }}
        />
      )}

      {/* KYC Document Preview & Compliance Summary Modal */}
      {selectedPreviewDoc && activeApp && (
        <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden my-4">
            <div className="bg-gradient-to-r from-[#FFFDF7] via-[#FEF6DA] to-[#FDE68A] dark:from-slate-950 dark:to-slate-900 text-slate-950 dark:text-white px-5 py-4 flex items-center justify-between border-b border-amber-300 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <FileText className="w-5 h-5 text-amber-800 dark:text-amber-400" />
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-amber-900 dark:text-amber-300 font-bold block">
                    {selectedPreviewDoc.category} · {activeApp.id}
                  </span>
                  <h4 className="text-sm font-extrabold">{selectedPreviewDoc.name}</h4>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPreviewDoc(null)}
                className="p-1.5 rounded-lg text-amber-900 dark:text-slate-400 hover:bg-amber-200/70 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Verification Status</span>
                  <span
                    className={`text-[11px] px-2.5 py-0.5 rounded font-extrabold border ${
                      selectedPreviewDoc.status === 'Verified'
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : selectedPreviewDoc.status === 'Re-upload Requested'
                        ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                        : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                    }`}
                  >
                    {selectedPreviewDoc.status}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Stored File Name</span>
                  <strong className="font-mono text-slate-900 dark:text-white truncate max-w-[200px]">
                    {selectedPreviewDoc.fileName}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">File Size &amp; Uploaded</span>
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    {selectedPreviewDoc.fileSize || '1.8 MB'} · {formatDateOnly(selectedPreviewDoc.uploadedAt)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Borrower Owner</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{activeApp.customer.fullName}</span>
                </div>
              </div>

              {selectedPreviewDoc.reviewNote && (
                <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200">
                  <strong className="block text-[11px] uppercase tracking-wider text-emerald-800 dark:text-emerald-400 mb-0.5">
                    Credit Officer Inspection Note
                  </strong>
                  <span>{selectedPreviewDoc.reviewNote}</span>
                </div>
              )}

              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-950 dark:text-amber-200 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <span>256-bit vault stored for {activeApp.assignedPartner} underwriting audit.</span>
              </div>

              {selectedPreviewDoc.status === 'Verified' && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-900 dark:text-emerald-200 font-bold flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span>
                    Verified &amp; Locked by Admin · Re-upload is disabled unless Admin enables it.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                {selectedPreviewDoc.status !== 'Verified' && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewDocCategory(selectedPreviewDoc.category);
                      setNewDocName(`${selectedPreviewDoc.name} (Updated)`);
                      setSelectedPreviewDoc(null);
                      setShowFullDossier(true);
                      setIsUploadingDoc(true);
                    }}
                    className="min-h-[42px] px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold rounded-xl flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Updated File</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedPreviewDoc(null)}
                  className="min-h-[42px] px-4 py-2 bg-amber-100 dark:bg-slate-800 hover:bg-amber-200 dark:hover:bg-slate-700 text-amber-950 dark:text-white border border-amber-300 dark:border-slate-700 font-bold rounded-xl"
                >
                  Close Preview
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
