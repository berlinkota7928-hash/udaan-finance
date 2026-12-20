import React, { useState, useEffect, useRef } from 'react';
import { DuplicateLoanAttempt, LoanApplication, RegisteredClient } from '../../types/loan';
import {
  getApplications,
  getCallbackRequests,
  getGrievanceTickets,
  getRegisteredClients,
  getLoginSecurityLogs,
  getDuplicateLoanAttempts,
  getWebsiteConfig,
  getAppConfig,
  getPartnersConfig,
  getShowLendingPartners,
  setShowLendingPartnersMaster,
  setShowRbiMentionsMaster,
  setHideAllRbiAndPartnersMaster,
  setZeroProcessingFeeMaster,
  getClientNotifications,
  resetDemoData,
  clearSampleDemoDataKeepConfig,
  seedAllLocalToCloudAsAdmin,
  syncWithServerPortalState,
} from '../../utils/storage';
import { fetchAdminBlocklistApi, pushAdminPortalStateApi } from '../../utils/webhookClient';
import { getDuplicateColumnMeta } from '../../utils/duplicateLoanGuard';
import { scanCrossAccountAnomalies } from '../../utils/fraudTelemetry';
import { CloudAuthState, getCloudAuthState, signInWithGoogleCloud } from '../../utils/cloudSync';
import { isAuthorizedAdminEmail } from '../../firebase';
import {
  formatINR,
  formatINRShort,
  formatDate,
  formatDateOnly,
  getIstDateKey,
  getStatusMeta,
  getTodayIstKey,
  getYesterdayIstKey,
} from '../../utils/formatters';
import { PartnerLogo } from '../common/BankLogos';
import { ApplicationDetailModal } from './ApplicationDetailModal';
import { BankCamModal } from './BankCamModal';
import { PartnersManager } from './PartnersManager';
import { AdminClientsPanel } from './AdminClientsPanel';
import { AdminNewUsersPanel } from './AdminNewUsersPanel';
import { AdminAppControlsPanel } from './AdminAppControlsPanel';
import { AdminFraudShieldPanel } from './AdminFraudShieldPanel';
import { AdminBlocklistPanel } from './AdminBlocklistPanel';
import { AdminSecurityAnalyticsPanel } from './AdminSecurityAnalyticsPanel';
import { AdminFintechOpsPanel, exportApplicationsCsv } from './AdminFintechOpsPanel';
import { AdminPartnerAnalyticsPanel } from './AdminPartnerAnalyticsPanel';
import { AdminAnalyticsView } from './AdminAnalyticsView';
import { AdminWebsiteCmsPanel } from './AdminWebsiteCmsPanel';
import { AdminSmsVaultPanel } from './AdminSmsVaultPanel';
import { AdminCollectionPanel } from './AdminCollectionPanel';
import { AdminActionInboxPanel } from './AdminActionInboxPanel';
import { AdminCardOrdersPanel } from './AdminCardOrdersPanel';
import { AdminRefundToolsPanel } from './AdminRefundToolsPanel';
import { AdminNachDeskPanel } from './AdminNachDeskPanel';
import { AdminTrustPolicyPanel } from './AdminTrustPolicyPanel';
import { collectAllRefundRecords } from '../../utils/refundHelper';
import { buildClientWhatsAppHref } from '../../utils/whatsappHelper';
import {
  ADMIN_QUICK_SEARCH_CHIPS,
  ADMIN_SEARCH_CATALOG,
} from '../../utils/adminSearchIndex';
import {
  Search,
  RotateCcw,
  ArrowUpRight,
  Plus,
  Lock,
  Users,
  Sliders,
  Building2,
  FileSpreadsheet,
  Sparkles,
  Download,
  Globe,
  Cloud,
  ShieldAlert,
  ShieldCheck,
  Activity,
  BarChart3,
  MessageCircle,
  MessageSquare,
  PhoneCall,
  Trash2,
  Inbox,
  Eye,
  EyeOff,
  X,
  Phone,
  UserPlus,
  Zap,
  CopyCheck,
  RefreshCw,
  GlobeLock,
  CreditCard,
  Landmark,
} from 'lucide-react';

interface AdminDashboardProps {
  onOpenNewApplication: (prefillClient?: RegisteredClient) => void;
  onSwitchToCustomerView: (appId?: string) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  onOpenNewApplication,
  onSwitchToCustomerView,
}) => {
  const [applications, setApplications] = useState<LoanApplication[]>([]);
  const [registeredClients, setRegisteredClients] = useState<RegisteredClient[]>([]);
  const [duplicateAttempts, setDuplicateAttempts] = useState<DuplicateLoanAttempt[]>([]);
  const [securityLogs, setSecurityLogs] = useState<ReturnType<typeof getLoginSecurityLogs>>([]);
  const [registeredClientsCount, setRegisteredClientsCount] = useState<number>(0);
  const [pendingCallbacksCount, setPendingCallbacksCount] = useState<number>(0);
  const [openGrievancesCount, setOpenGrievancesCount] = useState<number>(0);
  const [fraudAlertCount, setFraudAlertCount] = useState<number>(0);
  const [activeBlockedCount, setActiveBlockedCount] = useState<number>(0);
  const [smsApprovedCount, setSmsApprovedCount] = useState<number>(0);
  const [cloudAuth, setCloudAuth] = useState<CloudAuthState>(() => getCloudAuthState());
  const [cloudSyncing, setCloudSyncing] = useState<boolean>(false);
  const [liveSyncing, setLiveSyncing] = useState<boolean>(false);
  const [showLendingPartners, setShowLendingPartners] = useState<boolean>(() =>
    getShowLendingPartners()
  );
  const [showRbiMentions, setShowRbiMentions] = useState<boolean>(
    () => getWebsiteConfig().showRbiMentions === true
  );
  const [zeroProcessingFeeMode, setZeroProcessingFeeMode] = useState<boolean>(
    () => getWebsiteConfig().zeroProcessingFeeMode !== false
  );
  const [cloudSyncNotice, setCloudSyncNotice] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [globalSearch, setGlobalSearch] = useState<string>('');
  const [appControlFocus, setAppControlFocus] = useState<{
    text: string;
    nonce: number;
  } | null>(null);
  const globalSearchInputRef = useRef<HTMLInputElement>(null);
  const [inspectClientId, setInspectClientId] = useState<string | null>(null);
  const [callbacksList, setCallbacksList] = useState<ReturnType<typeof getCallbackRequests>>([]);
  const [ticketsList, setTicketsList] = useState<ReturnType<typeof getGrievanceTickets>>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [partnerFilter, setPartnerFilter] = useState<string>('all');
  const [loanTypeFilter, setLoanTypeFilter] = useState<string>('all');
  const [cibilFilter, setCibilFilter] = useState<string>('all');
  const [duplicateFilterOnly, setDuplicateFilterOnly] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<
    | 'action_inbox'
    | 'new_users'
    | 'card_orders'
    | 'refund_tools'
    | 'nach_desk'
    | 'trust_policy'
    | 'pipeline'
    | 'collection_crm'
    | 'analytics_view'
    | 'fintech_ops'
    | 'partner_analytics'
    | 'clients'
    | 'sms_vault'
    | 'fraud_shield'
    | 'blocklist'
    | 'security_analytics'
    | 'app_config'
    | 'website_cms'
    | 'partners'
  >('action_inbox');
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [confirmCleanLive, setConfirmCleanLive] = useState<boolean>(false);

  // Modals
  const [selectedApp, setSelectedApp] = useState<LoanApplication | null>(null);
  const [camApp, setCamApp] = useState<LoanApplication | null>(null);

  const loadData = () => {
    const appsList = getApplications();
    const clientsList = getRegisteredClients();
    const dupList = getDuplicateLoanAttempts();
    const secLogs = getLoginSecurityLogs();
    const cbs = getCallbackRequests();
    const tks = getGrievanceTickets();
    setApplications(appsList);
    setRegisteredClients(clientsList);
    setDuplicateAttempts(dupList);
    setSecurityLogs(secLogs);
    setCallbacksList(cbs);
    setTicketsList(tks);
    setRegisteredClientsCount(clientsList.length);
    setSmsApprovedCount(clientsList.filter((c) => c.smsPermissionStatus === 'Approved').length);
    setPendingCallbacksCount(cbs.filter((c) => c.status === 'Pending Call').length);
    setOpenGrievancesCount(tks.filter((t) => t.status !== 'Resolved').length);
    const highRisks = secLogs.filter((l) => l.riskLevel === 'High Risk').length;
    const anomalies = scanCrossAccountAnomalies(clientsList, appsList, secLogs).length;
    setFraudAlertCount(highRisks + anomalies);
    const liveCms = getWebsiteConfig();
    setShowLendingPartners(liveCms.showLendingPartners === true);
    setShowRbiMentions(liveCms.showRbiMentions === true);
    setZeroProcessingFeeMode(liveCms.zeroProcessingFeeMode !== false);
    void fetchAdminBlocklistApi()
      .then((res) => {
        setActiveBlockedCount(
          (res?.blockedEntities || []).filter((rule) => rule.isActive).length
        );
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadData();
    const handleUpdate = () => loadData();
    const handleCloud = () => setCloudAuth(getCloudAuthState());
    const handleShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        globalSearchInputRef.current?.focus();
        globalSearchInputRef.current?.select();
      }
    };
    window.addEventListener('vittriddhi_storage_update', handleUpdate);
    window.addEventListener('udaan_cloud_auth_update', handleCloud);
    window.addEventListener('keydown', handleShortcut);
    return () => {
      window.removeEventListener('vittriddhi_storage_update', handleUpdate);
      window.removeEventListener('udaan_cloud_auth_update', handleCloud);
      window.removeEventListener('keydown', handleShortcut);
    };
  }, []);

  const todayIstKey = getTodayIstKey();
  const yesterdayIstKey = getYesterdayIstKey();
  const newTodayCount = registeredClients.filter(
    (c) => getIstDateKey(c.createdAt) === todayIstKey
  ).length;
  const newYesterdayCount = registeredClients.filter(
    (c) => getIstDateKey(c.createdAt) === yesterdayIstKey
  ).length;

  const duplicateAppsCount = applications.filter(
    (app) => getDuplicateColumnMeta(app, applications, duplicateAttempts).hasDuplicateFlag
  ).length;

  // Filter logic
  const filteredApps = applications.filter((app) => {
    if (duplicateFilterOnly) {
      const dupMeta = getDuplicateColumnMeta(app, applications, duplicateAttempts);
      if (!dupMeta.hasDuplicateFlag) return false;
    }
    if (statusFilter !== 'all' && app.status !== statusFilter) return false;
    if (partnerFilter !== 'all' && app.assignedPartner !== partnerFilter) return false;
    if (loanTypeFilter !== 'all' && app.loanRequest.loanType !== loanTypeFilter) return false;
    if (cibilFilter === 'inclusion' && app.financials.estimatedCibilScore > 620) return false;
    if (
      cibilFilter === 'standard' &&
      (app.financials.estimatedCibilScore <= 620 || app.financials.estimatedCibilScore >= 720)
    )
      return false;
    if (cibilFilter === 'prime' && app.financials.estimatedCibilScore < 720) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = app.customer.fullName.toLowerCase().includes(q);
      const matchId = app.id.toLowerCase().includes(q);
      const matchMobile = app.customer.mobile.includes(q);
      const matchPan = app.customer.panNumber.toLowerCase().includes(q);
      const matchCity = app.customer.city.toLowerCase().includes(q);
      if (!matchName && !matchId && !matchMobile && !matchPan && !matchCity) return false;
    }

    return true;
  });

  const totalFiles = applications.length;
  const inPipelineVolume = applications
    .filter((a) => a.status !== 'rejected' && a.status !== 'disbursed')
    .reduce((sum, a) => sum + a.loanRequest.requestedAmount, 0);

  const sanctionedVolume = applications
    .filter((a) => a.sanctionDetails)
    .reduce((sum, a) => sum + (a.sanctionDetails?.sanctionedAmount || 0), 0);

  const disbursedVolume = applications
    .filter((a) => a.status === 'disbursed' && a.sanctionDetails)
    .reduce((sum, a) => sum + (a.sanctionDetails?.disbursedAmount || a.sanctionDetails?.sanctionedAmount || 0), 0);

  const approvedCount = applications.filter((a) => a.status === 'approved' || a.status === 'disbursed').length;
  const rejectedCount = applications.filter((a) => a.status === 'rejected').length;

  return (
    <div className="py-5 sm:py-6 bg-slate-50 dark:bg-slate-950 min-h-[calc(100vh-4rem)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
        {/* Compact Enterprise SaaS Admin Header (No oversized yellow box) */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 border-t-[3px] border-t-amber-400 px-4 py-3.5 sm:px-5 sm:py-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-400">
              <span className="text-amber-700 dark:text-amber-400 uppercase tracking-wider font-extrabold">
                Udaan Finance Admin Console
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-800 dark:text-slate-200">Agency Code: UF-901</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span className="hidden sm:inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                <span>Client, Credit Limit &amp; Loan Control</span>
              </span>
            </div>
            <h1 className="text-lg sm:text-2xl font-black text-slate-950 dark:text-white tracking-tight truncate">
              Udaan Finance Pvt. Ltd. — Master Control Desk
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={liveSyncing}
              onClick={async () => {
                setLiveSyncing(true);
                setCloudSyncNotice(null);
                try {
                  await syncWithServerPortalState({ isAdmin: true });
                  await pushAdminPortalStateApi({
                    websiteCms: getWebsiteConfig(),
                    appConfig: getAppConfig(),
                    partners: getPartnersConfig(),
                    applications: getApplications(),
                    clients: getRegisteredClients(),
                    notifications: getClientNotifications(),
                    callbacks: getCallbackRequests(),
                    grievances: getGrievanceTickets(),
                    securityLogs: getLoginSecurityLogs(),
                    duplicateAttempts: getDuplicateLoanAttempts(),
                  });
                  if (cloudAuth.isAdmin) {
                    await seedAllLocalToCloudAsAdmin();
                  }
                  loadData();
                  setCloudSyncNotice(
                    '⚡ Two-Way Live Sync completed! Latest registered users & docs pulled, and your updates pushed (<1s).'
                  );
                  setTimeout(() => setCloudSyncNotice(null), 4500);
                } catch (err) {
                  setCloudSyncNotice(
                    err instanceof Error ? `Live sync failed: ${err.message}` : 'Live sync failed.'
                  );
                } finally {
                  setLiveSyncing(false);
                }
              }}
              className="min-h-[38px] px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Zap className={`w-3.5 h-3.5 ${liveSyncing ? 'animate-pulse' : ''}`} />
              <span>{liveSyncing ? 'Syncing Live...' : 'Sync Live (<1s)'}</span>
            </button>

            <button
              onClick={() => onOpenNewApplication()}
              className="min-h-[38px] px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black rounded-lg inline-flex items-center gap-1.5 transition-colors shadow-2xs whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Log Inbound Lead</span>
            </button>
          </div>
        </div>

        {/* Slim Quick Visibility & Data Controls Bar */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-950 p-1 rounded-lg border border-slate-200 dark:border-slate-800">
              <span className="px-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 whitespace-nowrap">
                {!showLendingPartners && !showRbiMentions
                  ? 'RBI & Partners: HIDDEN'
                  : showLendingPartners && showRbiMentions
                  ? 'RBI & Partners: VISIBLE'
                  : 'RBI & Partners: PARTIAL'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setHideAllRbiAndPartnersMaster(true);
                  setShowLendingPartners(false);
                  setShowRbiMentions(false);
                  setCloudSyncNotice(
                    '🙈 1-Click Master Hide Active: RBI + Sabhi 8 Lending Partners Website, Client App, Calculators, Emails aur PDFs se turant HIDE ho gaye!'
                  );
                  setTimeout(() => setCloudSyncNotice(null), 5000);
                }}
                title="Hide ALL RBI mentions and ALL Lending Partner banks/NBFCs across Website, Client App, Emails & PDFs in 1 click"
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                  !showLendingPartners && !showRbiMentions
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200'
                }`}
              >
                <EyeOff className="w-3 h-3 shrink-0" />
                <span>Hide All</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHideAllRbiAndPartnersMaster(false);
                  setShowLendingPartners(true);
                  setShowRbiMentions(true);
                  setCloudSyncNotice(
                    '✅ 1-Click Master Show Active: RBI aur sabhi 8 Lending Partners wapas Website, Client App, Emails & PDFs par SHOW ho gaye!'
                  );
                  setTimeout(() => setCloudSyncNotice(null), 5000);
                }}
                title="Turn ON and show ALL RBI mentions and ALL 8 Lending Partners across Website, Client App & PDFs in 1 click"
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                  showLendingPartners && showRbiMentions
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white dark:bg-slate-800 hover:bg-emerald-50 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <Eye className="w-3 h-3 shrink-0" />
                <span>Show All</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                const next = !showLendingPartners;
                setShowLendingPartnersMaster(next);
                setShowLendingPartners(next);
                setCloudSyncNotice(
                  next
                    ? '✅ Lending Partners ON: Partner names & banks are now visible across Website & Client App (<1s live sync).'
                    : '🙈 Lending Partners OFF: All lending partners & bank names hidden everywhere on Website & App (<1s live sync).'
                );
                setTimeout(() => setCloudSyncNotice(null), 5000);
              }}
              className={`px-2.5 py-1.5 text-[11px] font-bold rounded-lg inline-flex items-center gap-1 transition-colors border whitespace-nowrap ${
                showLendingPartners
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
              }`}
            >
              {showLendingPartners ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              <span>Partners: {showLendingPartners ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !showRbiMentions;
                setShowRbiMentionsMaster(next);
                setShowRbiMentions(next);
                setCloudSyncNotice(
                  next
                    ? '✅ RBI Mentions ON: RBI regulatory tags & labels are now visible across Website & App.'
                    : '🙈 RBI Mentions OFF: All RBI words/badges hidden everywhere on Website, Client App & PDFs (<1s sync).'
                );
                setTimeout(() => setCloudSyncNotice(null), 5000);
              }}
              className={`px-2.5 py-1.5 text-[11px] font-bold rounded-lg inline-flex items-center gap-1 transition-colors border whitespace-nowrap ${
                showRbiMentions
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
              }`}
            >
              {showRbiMentions ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              <span>RBI: {showRbiMentions ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !zeroProcessingFeeMode;
                setZeroProcessingFeeMaster(next);
                setZeroProcessingFeeMode(next);
                setCloudSyncNotice(
                  next
                    ? '✅ Zero Processing Fee (₹0) ON: ₹0 Processing Fee now displayed everywhere on Website, Calculators, Apply Flow & Client App!'
                    : '💼 Zero Processing Fee OFF: Standard percentage processing fees restored.'
                );
                setTimeout(() => setCloudSyncNotice(null), 5000);
              }}
              className={`px-2.5 py-1.5 text-[11px] font-bold rounded-lg inline-flex items-center gap-1 transition-colors border whitespace-nowrap ${
                zeroProcessingFeeMode
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>Zero Fee ₹0: {zeroProcessingFeeMode ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={cloudSyncing}
              onClick={async () => {
                setCloudSyncing(true);
                setCloudSyncNotice(null);
                try {
                  let activeUser = cloudAuth.user;
                  if (!activeUser) {
                    activeUser = await signInWithGoogleCloud();
                  }
                  if (!isAuthorizedAdminEmail(activeUser?.email, activeUser?.emailVerified)) {
                    setCloudSyncNotice(
                      'Please sign in with the authorized admin Google account to push master sync.'
                    );
                    return;
                  }
                  await seedAllLocalToCloudAsAdmin();
                  setCloudSyncNotice('All applications, clients, callbacks, GRO tickets & security logs synced to Cloud.');
                  setTimeout(() => setCloudSyncNotice(null), 5000);
                } catch (err) {
                  setCloudSyncNotice(
                    err instanceof Error ? `Cloud sync failed: ${err.message}` : 'Cloud sync encountered a permission error.'
                  );
                } finally {
                  setCloudSyncing(false);
                }
              }}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-[11px] font-bold rounded-lg inline-flex items-center gap-1 border border-slate-200 dark:border-slate-700 whitespace-nowrap"
            >
              <Cloud className={`w-3.5 h-3.5 ${cloudAuth.isAdmin ? 'text-emerald-600' : 'text-amber-600'}`} />
              <span>
                {cloudSyncing
                  ? 'Syncing...'
                  : cloudAuth.isAdmin
                  ? 'Push Cloud Sync'
                  : 'Google Cloud'}
              </span>
            </button>

            {!confirmCleanLive ? (
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  setConfirmCleanLive(true);
                }}
                title="Remove sample demo files (VR-2026-*) while keeping your Company QR, UPI ID & CMS intact"
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold rounded-lg inline-flex items-center gap-1 border border-slate-200 dark:border-slate-700 whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" />
                <span>Go Live Clean</span>
              </button>
            ) : (
              <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800 p-0.5 rounded-lg border border-emerald-400">
                <button
                  type="button"
                  onClick={() => {
                    const res = clearSampleDemoDataKeepConfig();
                    loadData();
                    setConfirmCleanLive(false);
                    setCloudSyncNotice(
                      `Go Live Clean completed: Removed ${res.removedApps} sample loans & ${res.removedClients} sample clients. Preserved ${res.keptLiveApps} live loans, Company QR, UPI & CMS.`
                    );
                    setTimeout(() => setCloudSyncNotice(null), 6000);
                  }}
                  className="px-2 py-1 bg-emerald-600 text-white text-[11px] font-bold rounded"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmCleanLive(false)}
                  className="px-2 py-1 text-slate-600 dark:text-slate-300 text-[11px] font-semibold"
                >
                  Cancel
                </button>
              </div>
            )}

            {!confirmReset ? (
              <button
                onClick={() => {
                  setConfirmCleanLive(false);
                  setConfirmReset(true);
                }}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold rounded-lg inline-flex items-center gap-1 border border-slate-200 dark:border-slate-700 whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3 text-amber-600" />
                <span>Reset Demo</span>
              </button>
            ) : (
              <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800 p-0.5 rounded-lg border border-rose-300">
                <button
                  onClick={() => {
                    resetDemoData();
                    loadData();
                    setConfirmReset(false);
                  }}
                  className="px-2 py-1 bg-rose-600 text-white text-[11px] font-bold rounded"
                >
                  Confirm Reset
                </button>
                <button
                  onClick={() => setConfirmReset(false)}
                  className="px-2 py-1 text-slate-600 dark:text-slate-300 text-[11px] font-semibold"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {cloudSyncNotice && (
          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/40 text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-2xs flex items-center justify-between gap-2">
            <span>{cloudSyncNotice}</span>
            <button
              type="button"
              onClick={() => setCloudSyncNotice(null)}
              className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-bold px-2"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Daily New Registrations Clear Highlight Card ("Aaj Kitne User Aaye") */}
        {(() => {
          const todayClients = registeredClients.filter(
            (c) => getIstDateKey(c.createdAt) === todayIstKey
          );
          const todayWithLoan = todayClients.filter((c) => {
            const p10 = c.phone.replace(/\D/g, '').slice(-10);
            const em = c.email.trim().toLowerCase();
            return applications.some(
              (a) =>
                (p10.length === 10 && a.customer.mobile.replace(/\D/g, '').slice(-10) === p10) ||
                (em && a.customer.email.trim().toLowerCase() === em)
            );
          }).length;
          const todayProfileOnly = Math.max(0, todayClients.length - todayWithLoan);
          const todayDocsCount = todayClients.filter(
            (c) =>
              Boolean(c.kycSelfieDataUrl) ||
              Boolean(c.bankStatementUploadedAt) ||
              Boolean(c.kycDocuments && c.kycDocuments.some((d) => d.status !== 'Not Uploaded'))
          ).length;

          return (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 border-t-2 border-t-emerald-500 p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Aaj Kitne User Aaye · {todayIstKey} (IST)
                  </span>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Kal: <strong className="font-mono">{newYesterdayCount}</strong> · Total Users:{' '}
                    <strong className="font-mono">{registeredClientsCount}</strong>
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                  <span className="text-base sm:text-lg font-black text-slate-950 dark:text-white">
                    Today (Aaj): <span className="text-emerald-700 dark:text-emerald-400 font-mono">{newTodayCount}</span> New Users
                  </span>
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Loan Applied: <strong className="text-emerald-700 dark:text-emerald-300">{todayWithLoan}</strong> · Sirf Register:{' '}
                    <strong className="text-amber-700 dark:text-amber-300">{todayProfileOnly}</strong> · Docs Uploaded:{' '}
                    <strong className="text-indigo-700 dark:text-indigo-300">{todayDocsCount}</strong>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={liveSyncing}
                  onClick={async () => {
                    setLiveSyncing(true);
                    try {
                      await syncWithServerPortalState({ isAdmin: true });
                      loadData();
                      setCloudSyncNotice('✅ Refreshed latest registered users & documents from server.');
                      setTimeout(() => setCloudSyncNotice(null), 4000);
                    } finally {
                      setLiveSyncing(false);
                    }
                  }}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-emerald-600 ${liveSyncing ? 'animate-spin' : ''}`} />
                  <span>{liveSyncing ? 'Fetching...' : 'Fetch New Users'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('new_users')}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>View Aaj Ke Users ({newTodayCount}) →</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* 4 Metric Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-xl border border-amber-200/80 dark:border-slate-800 shadow-xs space-y-1">
            <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Total Active Applications</span>
            <div className="flex items-baseline justify-between">
              <span className="text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums">
                {totalFiles} Files
              </span>
              <span className="text-xs font-bold text-amber-900 dark:text-amber-400">{approvedCount} Sanctioned</span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-xl border border-amber-200/80 dark:border-slate-800 shadow-xs space-y-1">
            <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Registered Mobile Clients</span>
            <div className="flex items-baseline justify-between">
              <span className="text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums">
                {registeredClientsCount} Users
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Aaj: {newTodayCount}</span>
            </div>
          </div>

          <div className="bg-amber-50/40 dark:bg-amber-950/30 p-4 sm:p-5 rounded-xl border border-amber-300 dark:border-amber-500/40 shadow-xs space-y-1">
            <span className="text-xs text-amber-900 dark:text-amber-300 font-bold block">Total Sanctions Value</span>
            <div className="flex items-baseline justify-between">
              <span className="text-xl sm:text-2xl font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatINRShort(sanctionedVolume)}
              </span>
              <span className="text-xs text-emerald-800 dark:text-emerald-300 font-bold">Approved</span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-xl border border-amber-200/80 dark:border-slate-800 shadow-xs space-y-1">
            <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Underwriting & Disbursed</span>
            <div className="flex items-baseline justify-between">
              <span className="text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums">
                {formatINRShort(disbursedVolume || inPipelineVolume)}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">{rejectedCount} Declined</span>
            </div>
          </div>
        </div>

        {/* New Registered Users & Live Actions Queue Strip */}
        {(() => {
          const sortedClients = [...registeredClients].sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
          const newestClient = sortedClients[0];
          const noLoanYetCount = sortedClients.filter((c) => {
            const p10 = c.phone.replace(/\D/g, '').slice(-10);
            const em = c.email.trim().toLowerCase();
            return !applications.some(
              (a) =>
                (p10.length === 10 && a.customer.mobile.replace(/\D/g, '').slice(-10) === p10) ||
                (em && a.customer.email.trim().toLowerCase() === em)
            );
          }).length;
          const pendingVerify999 = applications.filter(
            (a) =>
              a.disbursalChecklist?.docFeeStatus === 'Under Verification' ||
              (a.status === 'approved' && !a.disbursalChecklist?.docFeeEnabledByAdmin)
          ).length;
          const newestLog = newestClient
            ? securityLogs.find(
                (l) =>
                  l.clientId === newestClient.id ||
                  l.phone.replace(/\D/g, '').slice(-10) === newestClient.phone.replace(/\D/g, '').slice(-10)
              )
            : undefined;
          const newestLoan = newestClient
            ? applications.find(
                (a) =>
                  a.customer.mobile.replace(/\D/g, '').slice(-10) ===
                    newestClient.phone.replace(/\D/g, '').slice(-10) ||
                  a.customer.email.trim().toLowerCase() === newestClient.email.trim().toLowerCase()
              )
            : undefined;

          const newestCarrier = newestLog
            ? newestLog.simCarrier || newestLog.isp || 'Network Resolving'
            : 'Pending Login';

          return (
            <div className="bg-slate-900 dark:bg-slate-900/95 text-white rounded-2xl border border-amber-500/40 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
              <div className="space-y-2 text-xs flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-black uppercase text-[10px] tracking-wider">
                    Live IST New User Radar
                  </span>
                  <span className="text-slate-300 font-semibold">
                    Today (Aaj): <strong className="text-emerald-300">{newTodayCount}</strong> · Yesterday (Kal):{' '}
                    <strong className="text-amber-300">{newYesterdayCount}</strong> · {noLoanYetCount} Without Loan · {pendingVerify999} ₹999 Actions
                  </span>
                </div>
                {newestClient ? (
                  <div className="space-y-1.5">
                    <p className="text-slate-100">
                      Latest User:{' '}
                      <strong className="text-amber-300">
                        {newestClient.firstName} {newestClient.lastName}
                      </strong>{' '}
                      <span className="font-mono text-slate-300">
                        (+91 {newestClient.phone} · {newestClient.city} · KYC: {newestClient.kycStatus})
                      </span>
                      {newestLoan ? (
                        <span className="text-emerald-300 font-semibold">
                          {' '}
                          · Applied {formatINR(newestLoan.loanRequest.requestedAmount)} ({newestLoan.loanRequest.loanType})
                        </span>
                      ) : (
                        <span className="text-slate-400"> · No Loan Applied Yet</span>
                      )}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-300">
                      <span>
                        Location:{' '}
                        <strong className="text-white">
                          {newestLog
                            ? `${newestLog.city}${newestLog.region ? `, ${newestLog.region}` : ''}`
                            : newestClient.gpsVerifiedCity || newestClient.city}
                        </strong>
                      </span>
                      <span>
                        IP:{' '}
                        <strong className="text-emerald-300">
                          {newestLog?.ipAddress || 'Pending Capture'}
                        </strong>
                      </span>
                      <span>
                        SIM / Carrier:{' '}
                        <strong className="text-amber-300">
                          {newestCarrier}
                          {newestLog?.connectionType ? ` (${newestLog.connectionType})` : ''}
                        </strong>
                      </span>
                      {newestLog && (
                        <span>
                          Device:{' '}
                          <strong className="text-sky-300">
                            {newestLog.deviceType} · {newestLog.osBrowser}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-slate-300">
                    Waiting for new user registrations — every signup, applied source, live IP, GPS location &amp; SIM/carrier appears here automatically.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-auto">
                <button
                  type="button"
                  onClick={() => setActiveTab('new_users')}
                  className="min-h-[38px] px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black rounded-xl flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>New Users Desk (Aaj: {newTodayCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('analytics_view')}
                  className="min-h-[38px] px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 text-xs font-bold rounded-xl flex items-center gap-1.5"
                >
                  <BarChart3 className="w-3.5 h-3.5 text-amber-400" />
                  <span>Live Graphs &amp; SIM Intel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('clients')}
                  className="min-h-[38px] px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black rounded-xl flex items-center gap-1.5"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Inspect Users, IP &amp; SIM →</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* #5 360° Universal Search Bar Across All Admin Options, Controls, Tabs + Loans + Clients + Callbacks + GRO */}
        {(() => {
          const q = globalSearch.trim().toLowerCase();
          const qTokens = q ? q.split(/\s+/).filter(Boolean) : [];
          const matchedCatalog = q
            ? ADMIN_SEARCH_CATALOG.filter((entry) => {
                const haystack = `${entry.title} ${entry.category} ${entry.desc} ${entry.keywords.join(' ')}`.toLowerCase();
                return qTokens.every((tok) => haystack.includes(tok));
              }).slice(0, 12)
            : [];
          const matchedControls = matchedCatalog.filter((e) => e.kind === 'control');
          const matchedTabs = matchedCatalog.filter((e) => e.kind === 'tab');
          const matchedApps = q
            ? applications
                .filter((a) =>
                  `${a.id} ${a.customer.fullName} ${a.customer.mobile} ${a.customer.panNumber} ${a.customer.city} ${a.assignedPartner}`
                    .toLowerCase()
                    .includes(q)
                )
                .slice(0, 5)
            : [];
          const matchedClients = q
            ? registeredClients
                .filter((c) =>
                  `${c.id} ${c.firstName} ${c.lastName} ${c.phone} ${c.email} ${c.panNumber || ''} ${c.city}`
                    .toLowerCase()
                    .includes(q)
                )
                .slice(0, 5)
            : [];
          const matchedCallbacks = q
            ? callbacksList
                .filter((cb) =>
                  `${cb.id} ${cb.name} ${cb.phone} ${cb.loanCategory} ${cb.preferredSlot}`
                    .toLowerCase()
                    .includes(q)
                )
                .slice(0, 3)
            : [];
          const matchedTickets = q
            ? ticketsList
                .filter((tk) =>
                  `${tk.id} ${tk.applicationId} ${tk.clientName} ${tk.clientPhone} ${tk.subject}`
                    .toLowerCase()
                    .includes(q)
                )
                .slice(0, 3)
            : [];
          const totalMatches =
            matchedCatalog.length +
            matchedApps.length +
            matchedClients.length +
            matchedCallbacks.length +
            matchedTickets.length;

          return (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-amber-600 dark:text-amber-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    ref={globalSearchInputRef}
                    type="text"
                    value={globalSearch}
                    onChange={(e) => setGlobalSearch(e.target.value)}
                    placeholder="360° Search: Any Admin Option (QR, Refund, Deposit, Blue Footer, e-Mandate, Credit Card, KYC, CMS), Client, Mobile, PAN or File ID..."
                    className="w-full min-h-[42px] pl-10 pr-20 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400/70"
                  />
                  {!globalSearch && (
                    <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
                      Ctrl+K
                    </span>
                  )}
                  {globalSearch && (
                    <button
                      type="button"
                      onClick={() => setGlobalSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
                      aria-label="Clear Global Search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('action_inbox')}
                  className="px-3.5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Inbox className="w-4 h-4" />
                  <span>Open Today&apos;s Inbox</span>
                </button>
              </div>

              {!q && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  <span className="text-[10px] font-black uppercase tracking-wide text-slate-400 dark:text-slate-500 shrink-0 mr-1">
                    Quick Find:
                  </span>
                  {ADMIN_QUICK_SEARCH_CHIPS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setGlobalSearch(chip.query)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-amber-100 dark:bg-slate-800 dark:hover:bg-amber-950/40 border border-slate-200 dark:border-slate-700 hover:border-amber-300 text-[11px] font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 transition-colors"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}

              {q && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs space-y-3">
                  {totalMatches === 0 ? (
                    <p className="text-slate-500 dark:text-slate-400">
                      No admin options, tabs, loan files, clients, callbacks or GRO tickets matched &quot;{globalSearch}&quot;.
                    </p>
                  ) : (
                    <>
                      {matchedControls.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-black uppercase tracking-wide text-amber-700 dark:text-amber-300 block">
                            Admin Controls &amp; Settings ({matchedControls.length})
                          </span>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {matchedControls.map((entry) => (
                              <button
                                key={entry.id}
                                type="button"
                                onClick={() => {
                                  setActiveTab('app_config');
                                  if (entry.focusText) {
                                    setAppControlFocus({
                                      text: entry.focusText,
                                      nonce: Date.now(),
                                    });
                                  }
                                  setGlobalSearch('');
                                }}
                                className="text-left p-2.5 rounded-xl bg-amber-50/75 hover:bg-amber-100/80 dark:bg-amber-950/25 dark:hover:bg-amber-950/45 border border-amber-300/80 dark:border-amber-700/60 flex items-center justify-between gap-2 transition-colors"
                              >
                                <div className="min-w-0">
                                  <span className="text-[9px] font-black uppercase text-amber-800 dark:text-amber-300 block">
                                    {entry.category}
                                  </span>
                                  <strong className="text-slate-900 dark:text-white block truncate">
                                    {entry.title}
                                  </strong>
                                  <span className="text-[10px] text-slate-600 dark:text-slate-400 block truncate">
                                    {entry.desc}
                                  </span>
                                </div>
                                <span className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black text-[10px] whitespace-nowrap shrink-0">
                                  Jump to Setting →
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {matchedTabs.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-black uppercase tracking-wide text-indigo-700 dark:text-indigo-300 block">
                            Admin Workspace Tabs ({matchedTabs.length})
                          </span>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {matchedTabs.map((entry) => (
                              <button
                                key={entry.id}
                                type="button"
                                onClick={() => {
                                  setActiveTab(entry.tab);
                                  setGlobalSearch('');
                                }}
                                className="text-left p-2.5 rounded-xl bg-indigo-50/70 hover:bg-indigo-100/70 dark:bg-indigo-950/25 dark:hover:bg-indigo-950/45 border border-indigo-200 dark:border-indigo-700/60 flex items-center justify-between gap-2 transition-colors"
                              >
                                <div className="min-w-0">
                                  <span className="text-[9px] font-black uppercase text-indigo-700 dark:text-indigo-300 block">
                                    {entry.category}
                                  </span>
                                  <strong className="text-slate-900 dark:text-white block truncate">
                                    {entry.title}
                                  </strong>
                                  <span className="text-[10px] text-slate-600 dark:text-slate-400 block truncate">
                                    {entry.desc}
                                  </span>
                                </div>
                                <span className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-indigo-400 text-white dark:text-slate-950 font-black text-[10px] whitespace-nowrap shrink-0">
                                  Open Tab →
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {matchedClients.map((c) => (
                        <div
                          key={`gc-${c.id}`}
                          className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="text-[9px] font-black uppercase text-amber-700 dark:text-amber-300 block">
                              Client 360° · {c.id}
                            </span>
                            <strong className="text-slate-900 dark:text-white block truncate">
                              {c.firstName} {c.lastName} · +91 {c.phone}
                            </strong>
                            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                              {c.city} · PAN: {c.panNumber || '—'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setInspectClientId(c.id);
                                setActiveTab('clients');
                                setGlobalSearch('');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black text-[10px] inline-flex items-center gap-1"
                            >
                              <Eye className="w-3 h-3" />
                              <span>360°</span>
                            </button>
                            <a
                              href={`tel:+91${c.phone.replace(/\D/g, '').slice(-10)}`}
                              className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200"
                              title="Call"
                            >
                              <Phone className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      ))}

                      {matchedApps.map((a) => (
                        <div
                          key={`ga-${a.id}`}
                          className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="text-[9px] font-black uppercase text-emerald-700 dark:text-emerald-300 block">
                              Loan File · {a.id} ({getStatusMeta(a.status).label})
                            </span>
                            <strong className="text-slate-900 dark:text-white block truncate">
                              {a.customer.fullName} · {formatINRShort(a.loanRequest.requestedAmount)}
                            </strong>
                            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                              +91 {a.customer.mobile} · {a.assignedPartner}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedApp(a);
                                setGlobalSearch('');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-black text-[10px]"
                            >
                              Open File
                            </button>
                            <a
                              href={buildClientWhatsAppHref(a)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-lg bg-emerald-600 text-white"
                              title="WhatsApp"
                            >
                              <MessageCircle className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      ))}

                      {matchedCallbacks.map((cb) => (
                        <div
                          key={`gcb-${cb.id}`}
                          className="p-2.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="text-[9px] font-black uppercase text-amber-800 dark:text-amber-300 block">
                              Callback · {cb.status}
                            </span>
                            <strong className="text-slate-900 dark:text-white block truncate">
                              {cb.name} · +91 {cb.phone}
                            </strong>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              {cb.loanCategory} · {cb.preferredSlot}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab('action_inbox');
                              setGlobalSearch('');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black text-[10px]"
                          >
                            Inbox
                          </button>
                        </div>
                      ))}

                      {matchedTickets.map((tk) => (
                        <div
                          key={`gtk-${tk.id}`}
                          className="p-2.5 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="text-[9px] font-black uppercase text-rose-700 dark:text-rose-300 block">
                              GRO Ticket · {tk.id} ({tk.status})
                            </span>
                            <strong className="text-slate-900 dark:text-white block truncate">
                              {tk.subject} · {tk.clientName}
                            </strong>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab('action_inbox');
                              setGlobalSearch('');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-black text-[10px]"
                          >
                            Inbox
                          </button>
                        </div>
                      ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Segmented Workspace Tabs (Mobile Horizontal Scrollable) */}
        <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <button
            onClick={() => setActiveTab('action_inbox')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'action_inbox'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-600/50 hover:bg-amber-100'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>
              Today&apos;s Action Inbox ({pendingCallbacksCount + openGrievancesCount + applications.filter((a) => a.status === 'submitted' || a.status === 'underwriting' || a.documents?.some((d) => d.status === 'Pending Review' || d.status === 'Re-upload Requested')).length})
            </span>
          </button>

          <button
            onClick={() => setActiveTab('new_users')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'new_users'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-600/50 hover:bg-emerald-100'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>
              New Users (Aaj: {newTodayCount} · Kal: {newYesterdayCount})
            </span>
          </button>

          <button
            onClick={() => setActiveTab('card_orders')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'card_orders'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-lime-50 dark:bg-lime-950/40 text-lime-950 dark:text-lime-300 border border-lime-400 dark:border-lime-600/50 hover:bg-lime-100'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>
              Card Limits &amp; Orders (
              {
                applications.filter(
                  (a) =>
                    a.loanRequest?.loanType === 'Credit Card' ||
                    Boolean(a.disbursalChecklist?.cardOrder?.isCreditCardOrder)
                ).length
              }
              )
            </span>
          </button>

          <button
            onClick={() => setActiveTab('refund_tools')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'refund_tools'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-sky-50 dark:bg-sky-950/40 text-sky-950 dark:text-sky-300 border border-sky-300 dark:border-sky-600/50 hover:bg-sky-100'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>
              Refund Tools ({collectAllRefundRecords(applications).length})
            </span>
          </button>

          <button
            onClick={() => setActiveTab('nach_desk')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'nach_desk'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-teal-50 dark:bg-teal-950/40 text-teal-950 dark:text-teal-300 border border-teal-300 dark:border-teal-600/50 hover:bg-teal-100'
            }`}
          >
            <Landmark className="w-3.5 h-3.5" />
            <span>
              e-NACH &amp; Mandates (
              {
                applications.filter((a) => {
                  if (a.status === 'rejected') return false;
                  const dc = a.disbursalChecklist;
                  const proofs = Array.isArray(dc?.eMandateProofFiles) ? dc.eMandateProofFiles : [];
                  const ps =
                    dc?.eMandateProofStatus || (proofs.length > 0 ? 'Pending Review' : 'Not Uploaded');
                  return (
                    (proofs.length > 0 && ps === 'Pending Review') ||
                    dc?.eMandateStatus === 'Pending Auth' ||
                    dc?.eMandateStatus === 'Bounced'
                  );
                }).length
              }
              )
            </span>
          </button>

          <button
            onClick={() => setActiveTab('trust_policy')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'trust_policy'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-600/50 hover:bg-emerald-100'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Trust &amp; Invoice Tool</span>
          </button>

          <button
            onClick={() => setActiveTab('pipeline')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'pipeline'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Loan Pipeline ({applications.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('collection_crm')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'collection_crm'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-rose-300 dark:border-rose-500/40 hover:bg-rose-50 dark:hover:bg-slate-800'
            }`}
          >
            <PhoneCall className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            <span>
              Collection Queue &amp; PTP ({applications.filter((a) => a.status === 'disbursed' || a.disbursalChecklist?.eMandateStatus === 'Bounced').length})
            </span>
          </button>

          <button
            onClick={() => setActiveTab('analytics_view')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'analytics_view'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-amber-300 dark:border-amber-500/40 hover:bg-amber-50 dark:hover:bg-slate-800'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Admin Analytics View</span>
          </button>

          <button
            onClick={() => setActiveTab('fintech_ops')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'fintech_ops'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-amber-300 dark:border-amber-500/40 hover:bg-amber-50 dark:hover:bg-slate-800'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>
              FOIR, Callbacks ({pendingCallbacksCount}) &amp; GRO ({openGrievancesCount})
            </span>
          </button>

          <button
            onClick={() => setActiveTab('partner_analytics')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'partner_analytics'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-emerald-300 dark:border-emerald-500/40 hover:bg-emerald-50 dark:hover:bg-slate-800'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Partner Conversion &amp; Payouts</span>
          </button>

          <button
            onClick={() => setActiveTab('clients')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'clients'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Clients CRM ({registeredClientsCount})</span>
          </button>

          <button
            onClick={() => setActiveTab('sms_vault')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'sms_vault'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-emerald-300 dark:border-emerald-500/40 hover:bg-emerald-50 dark:hover:bg-slate-800'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>SMS Vault &amp; Consent ({smsApprovedCount})</span>
          </button>

          <button
            onClick={() => setActiveTab('fraud_shield')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'fraud_shield'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-rose-300 dark:border-rose-500/40 hover:bg-rose-50 dark:hover:bg-slate-800'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            <span>Fraud &amp; Login Shield ({fraudAlertCount})</span>
          </button>

          <button
            onClick={() => setActiveTab('blocklist')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'blocklist'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 border border-rose-300 dark:border-rose-600/60 hover:bg-rose-100 dark:hover:bg-slate-800'
            }`}
          >
            <GlobeLock className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            <span>Blocklist &amp; Access Lock ({activeBlockedCount})</span>
          </button>

          <button
            onClick={() => setActiveTab('security_analytics')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'security_analytics'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Activity className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Security &amp; Fraud Analytics</span>
          </button>

          <button
            onClick={() => setActiveTab('app_config')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'app_config'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Client App Controls</span>
          </button>

          <button
            onClick={() => setActiveTab('website_cms')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'website_cms'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-amber-300 dark:border-amber-500/40 hover:bg-amber-50 dark:hover:bg-slate-800'
            }`}
          >
            <Globe className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Website &amp; Trust CMS</span>
          </button>

          <button
            onClick={() => setActiveTab('partners')}
            className={`min-h-[42px] px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'partners'
                ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>8 Lending Partners</span>
          </button>
        </div>

        {/* TAB 0: TODAY'S UNIFIED ACTION INBOX */}
        {activeTab === 'action_inbox' && (
          <AdminActionInboxPanel
            onOpenApplication={(app) => setSelectedApp(app)}
            onInspectClient360={(clientId) => {
              setInspectClientId(clientId);
              setActiveTab('clients');
            }}
          />
        )}

        {/* TAB 0B: DEDICATED IST NEW USERS DESK */}
        {activeTab === 'new_users' && (
          <AdminNewUsersPanel
            clients={registeredClients}
            applications={applications}
            duplicateAttempts={duplicateAttempts}
            securityLogs={securityLogs}
            onOpenApplication={(app) => setSelectedApp(app)}
            onCreateLoanForClient={(client) => onOpenNewApplication(client)}
            onOpenClient360={(clientId) => {
              setInspectClientId(clientId);
              setActiveTab('clients');
            }}
            onRefresh={loadData}
          />
        )}

        {/* TAB 1: PIPELINE WORKSPACE */}
        {activeTab === 'pipeline' && (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden space-y-4 p-5">
            {/* Filter Toolbar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search by Name, PAN, Mobile, ID, City..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white placeholder:text-slate-400"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all', label: 'All Files' },
                  { id: 'submitted', label: 'Applied' },
                  { id: 'docs_verified', label: 'Docs Verified' },
                  { id: 'sent_to_partner', label: 'Sent to Partner' },
                  { id: 'underwriting', label: 'Underwriting' },
                  { id: 'approved', label: 'Approved' },
                  { id: 'rejected', label: 'Rejected' },
                  { id: 'disbursed', label: 'Disbursed' },
                ].map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setStatusFilter(s.id)}
                    className={`px-2.5 py-1.5 rounded-md font-medium text-xs transition-colors ${
                      statusFilter === s.id
                        ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 shadow-2xs'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={cibilFilter}
                  onChange={(e) => setCibilFilter(e.target.value)}
                  className="p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                >
                  <option value="all">All CIBIL Tiers</option>
                  <option value="inclusion">500–620 Inclusion</option>
                  <option value="standard">621–719 Standard</option>
                  <option value="prime">720+ Prime</option>
                </select>

                <select
                  value={partnerFilter}
                  onChange={(e) => setPartnerFilter(e.target.value)}
                  className="p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                >
                  <option value="all">All Partners</option>
                  <option value="Aditya Birla Capital">Aditya Birla Capital</option>
                  <option value="Axis Bank">Axis Bank</option>
                  <option value="Bajaj Finserv">Bajaj Finserv</option>
                  <option value="Piramal Finance">Piramal Finance</option>
                  <option value="Muthoot Finance">Muthoot Finance</option>
                  <option value="Si Creva Capital">Si Creva Capital</option>
                  <option value="Home Credit">Home Credit</option>
                  <option value="TVS Credit">TVS Credit</option>
                  <option value="Unassigned">Unassigned</option>
                </select>

                <select
                  value={loanTypeFilter}
                  onChange={(e) => setLoanTypeFilter(e.target.value)}
                  className="p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                >
                  <option value="all">All Loan Types</option>
                  <option value="Instant Cash Loan">Instant Cash (₹10K–₹1L)</option>
                  <option value="Personal Loan">Personal Loan</option>
                  <option value="Loan Against Mutual Funds">Loan Against Mutual Funds</option>
                  <option value="Business Loan">Business Loan</option>
                  <option value="Two Wheeler Loan">Two Wheeler Loan</option>
                  <option value="Loan Against Property (LAP)">LAP</option>
                  <option value="Credit Card">Credit Card</option>
                </select>

                <button
                  type="button"
                  onClick={() => setDuplicateFilterOnly((prev) => !prev)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                    duplicateFilterOnly
                      ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                      : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800 hover:bg-rose-100'
                  }`}
                >
                  <CopyCheck className="w-3.5 h-3.5" />
                  <span>Duplicate / Repeat ({duplicateAppsCount})</span>
                </button>

                <button
                  type="button"
                  onClick={() => exportApplicationsCsv(filteredApps)}
                  className="min-h-[36px] px-3 py-1.5 bg-amber-100 dark:bg-amber-950/50 hover:bg-amber-200 dark:hover:bg-amber-900/60 text-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-700 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
              </div>
            </div>

            {duplicateAttempts.length > 0 && (
              <div className="p-3.5 rounded-xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-black text-rose-900 dark:text-rose-200">
                    <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>
                      Blocked Duplicate Loan Attempts ({duplicateAttempts.length}) — One-Active-Loan Shield
                    </span>
                  </div>
                  <span className="text-[11px] text-rose-700 dark:text-rose-300 font-semibold">
                    Users blocked while an existing file is still pending approval/rejection
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                  {duplicateAttempts.slice(0, 6).map((att) => {
                    const existingApp = applications.find((a) => a.id === att.existingAppId);
                    return (
                      <div
                        key={att.id}
                        className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/80 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <strong className="text-slate-900 dark:text-white block truncate">
                            {att.applicantName} · +91 {att.mobile}
                          </strong>
                          <span className="text-[10px] font-mono text-rose-700 dark:text-rose-300 block truncate">
                            Tried {formatINRShort(att.attemptedAmount)} ({att.attemptedLoanType}) · Matched:{' '}
                            {att.matchedBy.join('/')}
                          </span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                            Active File: {att.existingAppId} ({att.existingStatus}) · {formatDate(att.attemptedAt)} IST
                          </span>
                        </div>
                        {existingApp && (
                          <button
                            type="button"
                            onClick={() => setSelectedApp(existingApp)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-black text-[10px] shrink-0"
                          >
                            Open {existingApp.id}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Mobile Pipeline Cards (< md) */}
            <div className="md:hidden space-y-3">
              {filteredApps.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400 border border-slate-200 dark:border-slate-800 rounded-xl">
                  No applications found matching current filters.
                </div>
              ) : (
                filteredApps.map((app) => {
                  const statusMeta = getStatusMeta(app.status);
                  const dupMeta = getDuplicateColumnMeta(app, applications, duplicateAttempts);
                  return (
                    <div
                      key={app.id}
                      className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono font-bold text-slate-900 dark:text-white block">{app.id}</span>
                          <strong className="text-sm text-slate-900 dark:text-white block">{app.customer.fullName}</strong>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                            {app.customer.mobile} · {app.customer.city}
                          </span>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${statusMeta.badgeBg}`}
                          >
                            {statusMeta.label}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                              dupMeta.hasDuplicateFlag
                                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                                : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            }`}
                          >
                            {dupMeta.hasDuplicateFlag
                              ? dupMeta.blockedAttemptsCount > 0
                                ? `⚠ ${dupMeta.blockedAttemptsCount} Blocked Dup`
                                : `Repeat · ${dupMeta.relatedAppsCount + 1} Files`
                              : 'Unique · 1st'}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-[11px]">
                        <div>
                          <span className="text-slate-400 block">Requested</span>
                          <strong className="font-mono font-bold text-slate-900 dark:text-white">
                            {formatINRShort(app.loanRequest.requestedAmount)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-400 block">CIBIL</span>
                          <strong className="font-mono font-bold text-slate-900 dark:text-white">
                            {app.financials.estimatedCibilScore}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Partner</span>
                          <strong className="text-slate-900 dark:text-white truncate block">{app.assignedPartner}</strong>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setSelectedApp(app)}
                          className="flex-1 min-h-[44px] bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 rounded-xl font-bold text-xs"
                        >
                          Edit &amp; Decide
                        </button>
                        <a
                          href={buildClientWhatsAppHref(app)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Send WhatsApp Status Update"
                          className="min-h-[44px] min-w-[44px] bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl flex items-center justify-center"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </a>
                        <button
                          onClick={() => onSwitchToCustomerView(app.id)}
                          className="min-h-[44px] min-w-[44px] bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl flex items-center justify-center"
                          title="View Client Account Page"
                        >
                          <ArrowUpRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="hidden md:block overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="p-3">Ref ID & Date</th>
                    <th className="p-3">Applicant & City</th>
                    <th className="p-3">Loan Facility</th>
                    <th className="p-3 text-right">Requested Amt</th>
                    <th className="p-3">Income / CIBIL</th>
                    <th className="p-3">Duplicate Loan</th>
                    <th className="p-3">Lending Partner</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredApps.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-400">
                        No applications found matching the current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredApps.map((app) => {
                      const statusMeta = getStatusMeta(app.status);
                      const dupMeta = getDuplicateColumnMeta(app, applications, duplicateAttempts);
                      return (
                        <tr key={app.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/60 transition-colors">
                          <td className="p-3">
                            <span className="font-mono font-bold text-slate-900 dark:text-white block">{app.id}</span>
                            <span className="text-[11px] text-slate-400 font-mono">
                              {formatDateOnly(app.createdAt)} IST
                            </span>
                          </td>

                          <td className="p-3">
                            <strong className="text-slate-900 dark:text-white block font-semibold">
                              {app.customer.fullName}
                            </strong>
                            <div className="text-[11px] text-slate-400 font-mono">
                              <span>{app.customer.mobile}</span> · <span>{app.customer.city}</span>
                            </div>
                          </td>

                          <td className="p-3 font-medium text-slate-700 dark:text-slate-300">
                            {app.loanRequest.loanType}
                          </td>

                          <td className="p-3 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                            {formatINR(app.loanRequest.requestedAmount)}
                          </td>

                          <td className="p-3">
                            <span className="font-mono text-slate-800 dark:text-slate-200 block">
                              {formatINR(app.financials.monthlyInHandIncome)} / mo
                            </span>
                            <span className="text-[11px] font-mono text-slate-400">
                              CIBIL:{' '}
                              <strong
                                className={
                                  app.financials.estimatedCibilScore < 680
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }
                              >
                                {app.financials.estimatedCibilScore}
                              </strong>
                            </span>
                          </td>

                          <td className="p-3">
                            {dupMeta.hasDuplicateFlag ? (
                              <div className="space-y-1">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200 border border-rose-300 dark:border-rose-700 text-[10px] font-black">
                                  <ShieldAlert className="w-3 h-3 shrink-0" />
                                  <span>
                                    {dupMeta.blockedAttemptsCount > 0
                                      ? `${dupMeta.blockedAttemptsCount} Blocked Re-Apply`
                                      : `Repeat (${dupMeta.relatedAppsCount + 1} Files)`}
                                  </span>
                                </span>
                                {dupMeta.matchedReasons.length > 0 && (
                                  <span className="block text-[10px] font-mono text-rose-700 dark:text-rose-300">
                                    Same {dupMeta.matchedReasons.join(' + ')}
                                  </span>
                                )}
                                {dupMeta.relatedAppIds.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {dupMeta.relatedAppIds.slice(0, 2).map((relId) => {
                                      const relApp = applications.find((a) => a.id === relId);
                                      return (
                                        <button
                                          key={relId}
                                          type="button"
                                          onClick={() => relApp && setSelectedApp(relApp)}
                                          className="text-[9px] font-mono underline text-amber-800 dark:text-amber-300 hover:text-slate-900"
                                        >
                                          {relId}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold">
                                Unique · 1st Request
                              </span>
                            )}
                          </td>

                          <td className="p-3">
                            <div className="inline-block dark:bg-white dark:px-2 dark:py-0.5 dark:rounded-lg">
                              <PartnerLogo partner={app.assignedPartner} size="sm" variant="full" />
                            </div>
                            {app.partnerRefNumber ? (
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono block mt-1">
                                Ref: <strong className="text-slate-800 dark:text-slate-200">{app.partnerRefNumber}</strong>
                              </span>
                            ) : (
                              <span className="text-[10px] text-amber-700 dark:text-amber-400 font-semibold block mt-1">
                                Awaiting desk allocation
                              </span>
                            )}
                          </td>

                          <td className="p-3">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold border ${statusMeta.badgeBg}`}
                            >
                              {statusMeta.label}
                            </span>
                          </td>

                          <td className="p-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => setSelectedApp(app)}
                                className="px-2.5 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-white dark:text-slate-950 rounded text-[11px] font-semibold transition-colors"
                              >
                                Edit & Decide
                              </button>

                              <a
                                href={buildClientWhatsAppHref(app)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 text-emerald-700 dark:text-emerald-300 hover:text-white hover:bg-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded transition-colors"
                                title="Send 1-click WhatsApp status update to client"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>

                              <button
                                onClick={() => onSwitchToCustomerView(app.id)}
                                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 rounded"
                                title="View Client Account Page for this file"
                              >
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 0C: CREDIT CARD ORDERS & ₹499 DELIVERY FEE DESK */}
        {activeTab === 'card_orders' && (
          <AdminCardOrdersPanel
            applications={applications}
            onRefresh={loadData}
            onOpenApplication={(app) => setSelectedApp(app)}
          />
        )}

        {/* TAB 0D: ADMIN REFUND TOOLS & SETTLEMENT DESK */}
        {activeTab === 'refund_tools' && (
          <AdminRefundToolsPanel
            applications={applications}
            onRefresh={loadData}
            onInspectApp={(app) => setSelectedApp(app)}
          />
        )}

        {/* TAB 0E: DEDICATED NPCI e-NACH / UPI AUTOPAY MANDATE DESK */}
        {activeTab === 'nach_desk' && (
          <AdminNachDeskPanel
            applications={applications}
            onRefresh={loadData}
            onInspectApp={(app) => setSelectedApp(app)}
          />
        )}

        {/* TAB 0F: DEDICATED ₹999 TRUST CARD, INVOICE, REFUND POLICY & LEGAL (CIN/GST/GRO) TOOL */}
        {activeTab === 'trust_policy' && <AdminTrustPolicyPanel onRefresh={loadData} />}

        {/* TAB 1A: LIVE COLLECTION & TELECALLER FOLLOW-UP CRM */}
        {activeTab === 'collection_crm' && (
          <AdminCollectionPanel onOpenApplication={(app) => setSelectedApp(app)} />
        )}

        {/* TAB 1B: ADMIN ANALYTICS VIEW */}
        {activeTab === 'analytics_view' && <AdminAnalyticsView />}

        {/* TAB 2: FINTECH FOIR RISK ENGINE & DSA COMMISSION LEDGER */}
        {activeTab === 'fintech_ops' && (
          <AdminFintechOpsPanel onOpenApplication={(app) => setSelectedApp(app)} />
        )}

        {/* TAB 2B: PARTNER-WISE CONVERSION & DSA PAYOUT ANALYTICS */}
        {activeTab === 'partner_analytics' && <AdminPartnerAnalyticsPanel />}

        {/* TAB 3: REGISTERED CLIENTS CRM */}
        {activeTab === 'clients' && (
          <AdminClientsPanel
            onCreateLoanForClient={(client) => onOpenNewApplication(client)}
            onOpenApplication={(app) => setSelectedApp(app)}
            initialClientId={inspectClientId}
            onClearInitialClient={() => setInspectClientId(null)}
          />
        )}

        {/* TAB 3A: SMS CONSENT & METADATA VAULT */}
        {activeTab === 'sms_vault' && (
          <AdminSmsVaultPanel
            onCreateLoanForClient={(client) => onOpenNewApplication(client)}
            onOpenApplication={(app) => setSelectedApp(app)}
          />
        )}

        {/* TAB 3B: FRAUD & LOGIN LOCATION SHIELD */}
        {activeTab === 'fraud_shield' && <AdminFraudShieldPanel />}

        {/* TAB 3B-2: FULL ACCESS BLOCKLIST (IP / DEVICE / PHONE / APP LOCK) */}
        {activeTab === 'blocklist' && (
          <AdminBlocklistPanel onRefreshDashboard={loadData} />
        )}

        {/* TAB 3C: SECURITY & FRAUD ANALYTICS */}
        {activeTab === 'security_analytics' && <AdminSecurityAnalyticsPanel />}

        {/* TAB 4: CLIENT APP & LOAN PRODUCTS CONTROL */}
        {activeTab === 'app_config' && (
          <AdminAppControlsPanel
            searchFocusText={appControlFocus?.text}
            searchFocusNonce={appControlFocus?.nonce}
          />
        )}

        {/* TAB 5: WEBSITE, TRUST CHARTER, KFS & RM VERIFICATION CMS */}
        {activeTab === 'website_cms' && <AdminWebsiteCmsPanel />}

        {/* TAB 6: LENDING PARTNERS MASTER */}
        {activeTab === 'partners' && <PartnersManager />}
      </div>

      {selectedApp && (
        <ApplicationDetailModal
          application={selectedApp}
          onClose={() => {
            setSelectedApp(null);
            loadData();
          }}
          onOpenCam={(app) => {
            setSelectedApp(null);
            setCamApp(app);
          }}
        />
      )}

      {camApp && <BankCamModal application={camApp} onClose={() => setCamApp(null)} />}
    </div>
  );
};
