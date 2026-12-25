import React, { useState, useEffect, Suspense, lazy } from 'react';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { Hero } from './components/customer/Hero';
import { RecentApprovedFeed } from './components/customer/RecentApprovedFeed';
import { TrustProofSection } from './components/customer/TrustProofSection';
import { TrustCharterSection } from './components/customer/TrustCharterSection';
import { VerifiedReviewsSection } from './components/customer/VerifiedReviewsSection';
import { FintechStory } from './components/customer/FintechStory';
import { TopOfferBanner } from './components/customer/TopOfferBanner';
import { PublicTrackWidget } from './components/customer/PublicTrackWidget';
import { BankingServicesHub } from './components/customer/BankingServicesHub';
import { BankRatesAndDeskSection } from './components/customer/BankRatesAndDeskSection';
import { FaqSection } from './components/customer/FaqSection';
import { ReferAndEarnSection } from './components/customer/ReferAndEarnSection';
import { useLanguage } from './utils/i18n';
import { SmartCallbackPopup } from './components/customer/SmartCallbackPopup';
import { LiveSanctionToast } from './components/customer/LiveSanctionToast';
import { SideDisplayControl } from './components/common/SideDisplayControl';
import { OfflineIndicator, PWAAutoInstallBanner } from './components/common/PWAInstallButton';
import { UdaanAiAssistant } from './components/customer/UdaanAiAssistant';
import type { AssistantNavTarget } from './utils/assistantNavigator';

const PartnerShowcase = lazy(() =>
  import('./components/customer/PartnerShowcase').then((m) => ({ default: m.PartnerShowcase }))
);
const EmiCalculator = lazy(() =>
  import('./components/customer/EmiCalculator').then((m) => ({ default: m.EmiCalculator }))
);
const CustomerAccount = lazy(() =>
  import('./components/customer/CustomerAccount').then((m) => ({ default: m.CustomerAccount }))
);
const KreditBeeClientApp = lazy(() =>
  import('./components/customer/KreditBeeClientApp').then((m) => ({ default: m.KreditBeeClientApp }))
);
const ApplyLoanModal = lazy(() =>
  import('./components/customer/ApplyLoanModal').then((m) => ({ default: m.ApplyLoanModal }))
);
const DocumentVerifierModal = lazy(() =>
  import('./components/customer/DocumentVerifierModal').then((m) => ({
    default: m.DocumentVerifierModal,
  }))
);
const AdminDashboard = lazy(() =>
  import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const ClientLoginModal = lazy(() =>
  import('./components/auth/ClientLoginModal').then((m) => ({ default: m.ClientLoginModal }))
);
const AdminLoginModal = lazy(() =>
  import('./components/auth/AdminLoginModal').then((m) => ({ default: m.AdminLoginModal }))
);
import { OnboardingWelcomeScreen } from './components/customer/OnboardingWelcomeScreen';
import { CreditCardLimitChecker } from './components/customer/CreditCardLimitChecker';
import { LendingPartnerName, LoanType, RegisteredClient, WebsiteCmsConfig } from './types/loan';
import { resolveFestiveTheme } from './utils/festiveTheme';
import {
  applyCloudSnapshotAppConfig,
  applyCloudSnapshotPartners,
  applyCloudSnapshotWebsiteCms,
  clearClientSession,
  expireBrowserSessionIfNeeded,
  getActiveClientSession,
  getAppConfig,
  getLastClientHint,
  getRegisteredClients,
  getShowLendingPartners,
  getWebsiteConfig,
  mergeCloudApplications,
  mergeCloudCallbacks,
  mergeCloudClients,
  mergeCloudGrievances,
  mergeCloudNotifications,
  mergeCloudSecurityLogs,
  mergeCloudCollectionLogs,
  mergeCloudDuplicateAttempts,
  seedAllLocalToCloudAsAdmin,
  syncWithServerPortalState,
  updateRegisteredClient,
} from './utils/storage';
import { fetchRealGeoTelemetry, recordClientSecurityEvent } from './utils/fraudTelemetry';
import { startCloudSyncEngine, signOutFromGoogleCloud, CloudAuthState } from './utils/cloudSync';
import { auth, isAuthorizedAdminEmail } from './firebase';
import { isUploadMemoryGuardActive } from './utils/imageCompress';
import {
  checkAdminSessionApi,
  checkClientAccessStatusApi,
  clearAdminSessionToken,
  flushPendingServerSyncQueue,
  getAdminSessionToken,
  subscribePortalRealtimeStream,
  verifyAdminGoogleApi,
} from './utils/webhookClient';
import { PushDispatchLogEntry } from './utils/pushNotificationService';
import { clearApplyModalDraft, loadApplyModalDraft } from './utils/applyDraftStorage';
import {
  ArrowRight,
  Smartphone,
  Home,
  Building2,
  Calculator,
  Search,
  BellRing,
  X,
  CheckCircle2,
  Ban,
  Lock,
  ShieldAlert,
  RefreshCw,
  CreditCard,
} from 'lucide-react';

export default function App() {
  const { t } = useLanguage();
  const [currentView, setCurrentView] = useState<'customer' | 'admin'>('customer');
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() =>
    Boolean(getAdminSessionToken())
  );
  const [loggedInClient, setLoggedInClient] = useState<RegisteredClient | null>(() =>
    getActiveClientSession()
  );
  const [showWelcomeSplash, setShowWelcomeSplash] = useState<boolean>(() => !getActiveClientSession());
  const [activeCustomerTab, setActiveCustomerTab] = useState<
    'home' | 'partners' | 'calculator' | 'track' | 'app'
  >(() => (getActiveClientSession() ? 'app' : 'home'));

  const [isApplyModalOpen, setIsApplyModalOpen] = useState<boolean>(() =>
    Boolean(loadApplyModalDraft()?.isOpen)
  );
  const [isClientLoginOpen, setIsClientLoginOpen] = useState<boolean>(false);
  const [clientAuthMode, setClientAuthMode] = useState<'login' | 'register'>('register');
  const [isAdminLoginOpen, setIsAdminLoginOpen] = useState<boolean>(false);
  const [isVerifierOpen, setIsVerifierOpen] = useState<boolean>(false);
  const [isPublicCreditCardOpen, setIsPublicCreditCardOpen] = useState<boolean>(false);
  const [verifierInitialQuery, setVerifierInitialQuery] = useState<string>('');
  const [showAutoInstallBanner, setShowAutoInstallBanner] = useState<boolean>(false);
  const [showPartners, setShowPartners] = useState<boolean>(() => getShowLendingPartners());
  const [appConfig, setAppConfig] = useState(() => getAppConfig());
  const [websiteCms, setWebsiteCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());
  const [isFullDisplay, setIsFullDisplay] = useState<boolean>(() => {
    try {
      return localStorage.getItem('udaan_full_display_view') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const syncVisibility = () => {
      const nextVisible = getShowLendingPartners();
      setShowPartners(nextVisible);
      setAppConfig(getAppConfig());
      setWebsiteCms(getWebsiteConfig());
      if (!nextVisible) {
        setActiveCustomerTab((prev) => (prev === 'partners' ? 'home' : prev));
      }
    };
    window.addEventListener('vittriddhi_storage_update', syncVisibility);
    return () => window.removeEventListener('vittriddhi_storage_update', syncVisibility);
  }, []);

  const activeFestiveTheme = resolveFestiveTheme(websiteCms.festiveThemePreset);

  // Request live GPS location smoothly when customer opens the app (without cluttering Home screen)
  useEffect(() => {
    if (currentView !== 'customer') return;
    if (typeof window === 'undefined' || !navigator?.geolocation) return;

    let cancelled = false;
    const requestOpenGps = async () => {
      try {
        if (sessionStorage.getItem('udaan_boot_gps_asked_v1') === '1') return;
        if (navigator.permissions?.query) {
          const perm = await navigator.permissions
            .query({ name: 'geolocation' as PermissionName })
            .catch(() => null);
          if (perm?.state === 'denied') return;
        }
        sessionStorage.setItem('udaan_boot_gps_asked_v1', '1');
        const geo = await fetchRealGeoTelemetry(true);
        if (cancelled) return;
        if (
          geo.locationSource === 'Browser GPS + IP' &&
          typeof geo.latitude === 'number' &&
          typeof geo.longitude === 'number'
        ) {
          const cityLabel = `${geo.city}${geo.region ? `, ${geo.region}` : ''}`;
          const nowIso = new Date().toISOString();
          sessionStorage.setItem(
            'udaan_open_gps_v1',
            JSON.stringify({
              latitude: geo.latitude,
              longitude: geo.longitude,
              city: cityLabel,
              capturedAt: nowIso,
            })
          );
          if (loggedInClient && loggedInClient.gpsStatus !== 'Verified') {
            const updated = updateRegisteredClient(loggedInClient.id, {
              onboardingConsentAcceptedAt: loggedInClient.onboardingConsentAcceptedAt || nowIso,
              gpsVerifiedLat: geo.latitude,
              gpsVerifiedLng: geo.longitude,
              gpsVerifiedCity: cityLabel,
              gpsVerifiedAt: nowIso,
              gpsStatus: 'Pending',
            });
            if (updated) setLoggedInClient(updated);
            void recordClientSecurityEvent({
              clientId: loggedInClient.id,
              clientName: `${loggedInClient.firstName} ${loggedInClient.lastName}`.trim(),
              phone: loggedInClient.phone,
              email: loggedInClient.email,
              declaredCity: loggedInClient.city,
              panNumber: loggedInClient.panNumber,
              accountStatus: loggedInClient.accountStatus,
              eventType: 'GPS_VERIFICATION',
              requestGps: false,
            });
          }
        }
      } catch {
        // ignore geolocation/storage blocks
      }
    };

    void requestOpenGps();
    return () => {
      cancelled = true;
    };
  }, [currentView, loggedInClient?.id]);

  const handleToggleFullDisplay = () => {
    setIsFullDisplay((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('udaan_full_display_view', String(next));
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  const [applyDefaultPartner, setApplyDefaultPartner] = useState<LendingPartnerName | 'Best Match'>(
    'Best Match'
  );
  const [applyDefaultLoanType, setApplyDefaultLoanType] = useState<LoanType>('Personal Loan');
  const [applyDefaultAmount, setApplyDefaultAmount] = useState<number>(1000000);
  const [applyDefaultTenure, setApplyDefaultTenure] = useState<number>(48);
  const [prefillForApply, setPrefillForApply] = useState<RegisteredClient | null>(null);
  const [activeCustomerSearchId, setActiveCustomerSearchId] = useState<string>('');
  const [livePushToast, setLivePushToast] = useState<PushDispatchLogEntry | null>(null);
  const [clientSessionNotice, setClientSessionNotice] = useState<string | null>(null);
  const [accessLockout, setAccessLockout] = useState<{
    blocked: boolean;
    blockWebsite: boolean;
    blockLogin: boolean;
    reason: string;
    matchedOn: string[];
  } | null>(null);
  const [checkingAccessNow, setCheckingAccessNow] = useState<boolean>(false);

  useEffect(() => {
    const stopCloud = startCloudSyncEngine({
      onWebsiteCms: applyCloudSnapshotWebsiteCms,
      onAppConfig: applyCloudSnapshotAppConfig,
      onPartners: applyCloudSnapshotPartners,
      onApplications: mergeCloudApplications,
      onClients: mergeCloudClients,
      onNotifications: mergeCloudNotifications,
      onCallbacks: mergeCloudCallbacks,
      onGrievances: mergeCloudGrievances,
      onSecurityLogs: mergeCloudSecurityLogs,
      onCollectionLogs: mergeCloudCollectionLogs,
      onDuplicateAttempts: mergeCloudDuplicateAttempts,
      seedCloudAsAdmin: seedAllLocalToCloudAsAdmin,
    });
    return () => stopCloud();
  }, []);

  // Enforce 4-hour re-login policy in standard Web Browser; Installed App stays logged in until manual Sign Out
  useEffect(() => {
    const checkBrowserExpiry = () => {
      // Do not interrupt active loan application / camera or file picker upload mid-flow
      if (isApplyModalOpen) return;
      const { expired } = expireBrowserSessionIfNeeded();
      if (expired) {
        setLoggedInClient(null);
        setActiveCustomerTab((prev) => (prev === 'app' ? 'home' : prev));
        setClientAuthMode('login');
        setClientSessionNotice(
          'For your security, browser sessions expire after 4 hours. Your profile and loan records are safely saved — verify via OTP to continue.'
        );
        if (currentView === 'customer') {
          setIsClientLoginOpen(true);
        }
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkBrowserExpiry();
      }
    };

    checkBrowserExpiry();
    const timer = window.setInterval(checkBrowserExpiry, 30000);
    window.addEventListener('focus', checkBrowserExpiry);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', checkBrowserExpiry);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [currentView, isApplyModalOpen]);

  // Verify in-memory Admin session token or silently restore via verified Google Admin session
  useEffect(() => {
    let cancelled = false;

    const tryRestoreGoogleAdminSession = async (fbUser = auth.currentUser) => {
      if (getAdminSessionToken()) {
        const valid = await checkAdminSessionApi();
        if (!cancelled) {
          setIsAdminAuthenticated(valid);
          if (!valid) setCurrentView('customer');
        }
        return;
      }

      if (fbUser && isAuthorizedAdminEmail(fbUser.email, fbUser.emailVerified)) {
        try {
          const idToken = await fbUser.getIdToken();
          await verifyAdminGoogleApi(idToken);
          if (!cancelled) {
            setIsAdminAuthenticated(true);
            setIsAdminLoginOpen(false);
          }
          return;
        } catch {
          // Fall through to unauthenticated state if server rejects token
        }
      }

      if (!cancelled) {
        setIsAdminAuthenticated(false);
      }
    };

    void tryRestoreGoogleAdminSession();

    const onCloudAuthUpdate = (e: Event) => {
      const detail = (e as CustomEvent<CloudAuthState>).detail;
      if (!getAdminSessionToken() && detail?.user) {
        void tryRestoreGoogleAdminSession(detail.user);
      }
    };

    window.addEventListener('udaan_cloud_auth_update', onCloudAuthUpdate);
    return () => {
      cancelled = true;
      window.removeEventListener('udaan_cloud_auth_update', onCloudAuthUpdate);
    };
  }, []);

  // Real-time sub-second Express SSE + polling sync (Admin <-> Mobile OTP Clients & Public QR/CMS Config)
  useEffect(() => {
    let sseDebounceTimer: number | null = null;
    let focusDebounceTimer: number | null = null;
    const runSync = () => {
      if (isUploadMemoryGuardActive()) return;
      void syncWithServerPortalState({
        isAdmin: isAdminAuthenticated && currentView === 'admin',
        client: loggedInClient,
        trackAppId: activeCustomerTab === 'track' ? activeCustomerSearchId : undefined,
      });
    };
    const scheduleFocusSync = () => {
      if (document.visibilityState !== 'visible') return;
      if (focusDebounceTimer !== null) {
        window.clearTimeout(focusDebounceTimer);
      }
      // Delay sync after Android file/camera picker closes so PWA doesn't spike RAM during image compression
      focusDebounceTimer = window.setTimeout(() => {
        focusDebounceTimer = null;
        runSync();
      }, 1200);
    };
    runSync();
    const stopStream = subscribePortalRealtimeStream(() => {
      if (sseDebounceTimer !== null) {
        window.clearTimeout(sseDebounceTimer);
      }
      sseDebounceTimer = window.setTimeout(() => {
        sseDebounceTimer = null;
        runSync();
      }, 120);
    });
    const timer = window.setInterval(runSync, 20000);
    const onOnline = () => {
      void flushPendingServerSyncQueue().then(() => runSync());
    };
    window.addEventListener('focus', scheduleFocusSync);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', scheduleFocusSync);
    return () => {
      stopStream();
      if (sseDebounceTimer !== null) {
        window.clearTimeout(sseDebounceTimer);
      }
      if (focusDebounceTimer !== null) {
        window.clearTimeout(focusDebounceTimer);
      }
      window.clearInterval(timer);
      window.removeEventListener('focus', scheduleFocusSync);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', scheduleFocusSync);
    };
  }, [
    isAdminAuthenticated,
    currentView,
    loggedInClient?.id,
    loggedInClient?.phone,
    activeCustomerTab,
    activeCustomerSearchId,
  ]);

  // Real-time Server Access Blocklist Gatekeeper (<1s lockout & auto-unlock via SSE)
  const evaluateAccessLockout = React.useCallback(async () => {
    if (isAdminAuthenticated && currentView === 'admin') {
      setAccessLockout(null);
      return;
    }
    if (getAdminSessionToken()) {
      setAccessLockout(null);
      return;
    }
    const lastHint = getLastClientHint();
    const res = await checkClientAccessStatusApi({
      clientId: loggedInClient?.id,
      phone: loggedInClient?.phone || lastHint?.phone,
      email: loggedInClient?.email || lastHint?.email,
      panNumber: loggedInClient?.panNumber,
    });

    if (res?.isAdminBypass) {
      setAccessLockout(null);
      return;
    }

    if (res?.blocked && (res.blockWebsite || res.blockLogin)) {
      const reasonText =
        res.reason ||
        'Website and Mobile App access has been restricted by Udaan Finance Administrator.';
      if (res.blockWebsite) {
        clearClientSession(true);
        clearApplyModalDraft();
        setLoggedInClient(null);
        setIsClientLoginOpen(false);
        setIsApplyModalOpen(false);
        setIsVerifierOpen(false);
        setActiveCustomerTab('home');
        setAccessLockout({
          blocked: true,
          blockWebsite: true,
          blockLogin: Boolean(res.blockLogin),
          reason: reasonText,
          matchedOn: Array.isArray(res.matchedOn) ? res.matchedOn : [],
        });
      } else {
        setAccessLockout(null);
        if (loggedInClient) {
          clearClientSession(true);
          setLoggedInClient(null);
          setActiveCustomerTab('home');
          setClientSessionNotice(reasonText);
        }
      }
      return;
    }

    if (res && !res.blocked) {
      setAccessLockout(null);
      return;
    }

    // Offline fallback if signed-in local profile was suspended by Admin
    if (!res && loggedInClient?.accountStatus === 'Suspended') {
      clearClientSession(true);
      clearApplyModalDraft();
      setLoggedInClient(null);
      setIsClientLoginOpen(false);
      setIsApplyModalOpen(false);
      setAccessLockout({
        blocked: true,
        blockWebsite: true,
        blockLogin: true,
        reason:
          loggedInClient.adminNote ||
          'Your account and app access have been restricted by Udaan Finance Administrator.',
        matchedOn: ['Account'],
      });
    }
  }, [
    isAdminAuthenticated,
    currentView,
    loggedInClient?.id,
    loggedInClient?.phone,
    loggedInClient?.email,
    loggedInClient?.panNumber,
    loggedInClient?.accountStatus,
    loggedInClient?.adminNote,
  ]);

  useEffect(() => {
    let sseDebounce: number | null = null;
    let focusLockTimer: number | null = null;
    void evaluateAccessLockout();
    const stopStream = subscribePortalRealtimeStream(() => {
      if (sseDebounce !== null) {
        window.clearTimeout(sseDebounce);
      }
      sseDebounce = window.setTimeout(() => {
        sseDebounce = null;
        if (!isUploadMemoryGuardActive()) {
          void evaluateAccessLockout();
        }
      }, 150);
    });
    const timer = window.setInterval(() => {
      if (!isUploadMemoryGuardActive()) {
        void evaluateAccessLockout();
      }
    }, 20000);
    const onFocusOrVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (focusLockTimer !== null) {
        window.clearTimeout(focusLockTimer);
      }
      focusLockTimer = window.setTimeout(() => {
        focusLockTimer = null;
        if (!isUploadMemoryGuardActive()) {
          void evaluateAccessLockout();
        }
      }, 1200);
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      stopStream();
      if (sseDebounce !== null) {
        window.clearTimeout(sseDebounce);
      }
      if (focusLockTimer !== null) {
        window.clearTimeout(focusLockTimer);
      }
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [evaluateAccessLockout]);

  // Listen for Service Worker push delivery & notification click events
  useEffect(() => {
    let toastTimer: number | undefined;

    const navigateFromPushPayload = (payload?: { applicationId?: string; notificationId?: string; stage?: string }) => {
      if (payload?.applicationId) {
        setActiveCustomerSearchId(payload.applicationId);
      }
      setCurrentView('customer');
      const currentClient = getActiveClientSession();
      if (currentClient) {
        setLoggedInClient(currentClient);
        setActiveCustomerTab('app');
        window.setTimeout(() => {
          window.dispatchEvent(new CustomEvent('udaan_open_loan_from_push', { detail: payload || {} }));
        }, 80);
      } else {
        setActiveCustomerTab('track');
      }
    };

    const onPushDispatched = (e: Event) => {
      const entry = (e as CustomEvent<PushDispatchLogEntry>).detail;
      if (!entry) return;
      setLivePushToast(entry);
      if (toastTimer) window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => setLivePushToast(null), 9000);
    };

    const onWindowPushClick = (e: Event) => {
      const detail = (e as CustomEvent<{ applicationId?: string; notificationId?: string; stage?: string }>).detail;
      navigateFromPushPayload(detail);
    };

    const onSwMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'UDAAN_PUSH_CLICKED') {
        navigateFromPushPayload(event.data.payload);
      }
    };

    window.addEventListener('udaan_push_dispatched', onPushDispatched);
    window.addEventListener('udaan_push_clicked', onWindowPushClick);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    return () => {
      if (toastTimer) window.clearTimeout(toastTimer);
      window.removeEventListener('udaan_push_dispatched', onPushDispatched);
      window.removeEventListener('udaan_push_clicked', onWindowPushClick);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, []);

  // Support shareable deep-link query parameters (?track=..., ?verify=..., ?app=1, ?install=1, ?admin=1)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const trackParam = params.get('track');
      const verifyParam = params.get('verify');
      const appParam = params.get('app');
      const installParam = params.get('install');
      const adminParam = params.get('admin');

      if (adminParam === '1') {
        if (isAdminAuthenticated) {
          setCurrentView('admin');
        } else {
          setIsAdminLoginOpen(true);
        }
        try {
          params.delete('admin');
          const qs = params.toString();
          const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
          window.history.replaceState({}, '', cleanUrl);
        } catch {
          // ignore history restrictions
        }
      } else if (installParam === '1') {
        setShowAutoInstallBanner(true);
        if (loggedInClient) {
          setActiveCustomerTab('app');
        }
        try {
          params.delete('install');
          const qs = params.toString();
          const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
          window.history.replaceState({}, '', cleanUrl);
        } catch {
          // ignore history restrictions
        }
      } else if (appParam === '1' && trackParam) {
        setActiveCustomerSearchId(trackParam);
        setCurrentView('customer');
        if (loggedInClient) {
          setActiveCustomerTab('app');
          window.setTimeout(() => {
            window.dispatchEvent(
              new CustomEvent('udaan_open_loan_from_push', { detail: { applicationId: trackParam } })
            );
          }, 120);
        } else {
          setActiveCustomerTab('track');
        }
      } else if (trackParam) {
        if (trackParam !== '1' && trackParam.toLowerCase() !== 'true') {
          setActiveCustomerSearchId(trackParam);
        }
        setActiveCustomerTab('track');
        setCurrentView('customer');
      } else if (verifyParam) {
        if (verifyParam !== '1' && verifyParam.toLowerCase() !== 'true') {
          setVerifierInitialQuery(verifyParam);
        }
        setIsVerifierOpen(true);
      } else if (appParam === '1') {
        if (loggedInClient) {
          setActiveCustomerTab('app');
        } else {
          setIsClientLoginOpen(true);
        }
      }
    } catch {
      // ignore invalid URL params
    }
  }, []);

  useEffect(() => {
    const handleOpenNew = () => {
      setPrefillForApply(loggedInClient);
      setIsApplyModalOpen(true);
    };

    const handleOpenInstantMicro = () => {
      setApplyDefaultLoanType('Instant Cash Loan');
      setApplyDefaultAmount(50000);
      setApplyDefaultTenure(12);
      setApplyDefaultPartner(getShowLendingPartners() ? 'Si Creva Capital' : 'Best Match');
      setPrefillForApply(loggedInClient);
      setIsApplyModalOpen(true);
    };

    const handleOpenCreditCard = (e: Event) => {
      const detail = (e as CustomEvent<{ amount?: number }>).detail;
      if (!detail?.amount) {
        setIsPublicCreditCardOpen(true);
        return;
      }
      const liveCfg = getAppConfig();
      const maxLim = liveCfg.creditCardMaxLimit ?? 500000;
      const minLim = liveCfg.creditCardMinLimit ?? 25000;
      const chosenAmt = Math.min(maxLim, Math.max(minLim, detail.amount));
      setApplyDefaultLoanType('Credit Card');
      setApplyDefaultAmount(chosenAmt);
      setApplyDefaultTenure(12);
      setApplyDefaultPartner(getShowLendingPartners() ? 'Axis Bank' : 'Best Match');
      setPrefillForApply(loggedInClient);
      setIsApplyModalOpen(true);
    };

    const handleOpenVerifier = (e: Event) => {
      const detail = (e as CustomEvent<{ query?: string }>).detail;
      if (detail?.query) setVerifierInitialQuery(detail.query);
      setIsVerifierOpen(true);
    };

    const handleStorageSync = () => {
      setAppConfig(getAppConfig());
      const updatedSession = getActiveClientSession();
      setLoggedInClient((prev) => {
        if (prev === updatedSession) return prev;
        try {
          if (JSON.stringify(prev) === JSON.stringify(updatedSession)) return prev;
        } catch {
          // ignore
        }
        return updatedSession;
      });
    };

    window.addEventListener('vittriddhi_open_new_application', handleOpenNew);
    window.addEventListener('udaan_open_instant_loan', handleOpenInstantMicro);
    window.addEventListener('udaan_open_credit_card', handleOpenCreditCard);
    window.addEventListener('udaan_open_verifier', handleOpenVerifier);
    window.addEventListener('vittriddhi_storage_update', handleStorageSync);
    return () => {
      window.removeEventListener('vittriddhi_open_new_application', handleOpenNew);
      window.removeEventListener('udaan_open_instant_loan', handleOpenInstantMicro);
      window.removeEventListener('udaan_open_credit_card', handleOpenCreditCard);
      window.removeEventListener('udaan_open_verifier', handleOpenVerifier);
      window.removeEventListener('vittriddhi_storage_update', handleStorageSync);
    };
  }, [loggedInClient]);

  const handleOpenClientAuth = (mode?: 'login' | 'register') => {
    setClientSessionNotice(null);
    const resolvedMode: 'login' | 'register' =
      mode ||
      (getLastClientHint() || getRegisteredClients().length > 0 ? 'login' : 'register');
    setClientAuthMode(resolvedMode);
    setIsClientLoginOpen(true);
  };

  const handleApplyWithPartner = (partnerName: LendingPartnerName | string) => {
    setApplyDefaultPartner(partnerName as any);
    setPrefillForApply(loggedInClient);
    setIsApplyModalOpen(true);
  };

  const handleProceedWithEmi = (amount: number, tenure: number) => {
    setApplyDefaultAmount(amount);
    setApplyDefaultTenure(tenure);
    setPrefillForApply(loggedInClient);
    setIsApplyModalOpen(true);
  };

  const handleApplicationCreated = (appId: string) => {
    setActiveCustomerSearchId(appId);
    setActiveCustomerTab(loggedInClient ? 'app' : 'track');
    setCurrentView('customer');
  };

  const handleSwitchToCustomerView = (appId?: string) => {
    if (appId) {
      setActiveCustomerSearchId(appId);
    }
    setActiveCustomerTab('track');
    setCurrentView('customer');
  };

  const handleSelectCustomerTab = (tab: 'home' | 'partners' | 'calculator' | 'track' | 'app') => {
    setActiveCustomerTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAdminEntry = () => {
    if (isAdminAuthenticated) {
      setCurrentView('admin');
    } else {
      setIsAdminLoginOpen(true);
    }
  };

  const handleAdminLogout = () => {
    clearAdminSessionToken();
    setIsAdminAuthenticated(false);
    setCurrentView('customer');
    void signOutFromGoogleCloud().catch(() => {});
  };

  const isInsideClientApp =
    currentView === 'customer' && activeCustomerTab === 'app' && Boolean(loggedInClient);

  const isWebsiteBlockedWallActive =
    Boolean(accessLockout?.blocked && accessLockout.blockWebsite) &&
    !(isAdminAuthenticated && currentView === 'admin');

  if (showWelcomeSplash && currentView === 'customer' && !loggedInClient) {
    return (
      <OnboardingWelcomeScreen
        onGetStarted={() => {
          setShowWelcomeSplash(false);
          setClientAuthMode('register');
          setIsClientLoginOpen(true);
        }}
        onTrackStatus={() => {
          setShowWelcomeSplash(false);
          setActiveCustomerTab('track');
        }}
        showCreditLimitAction={appConfig.showCreditCardChecker !== false}
        onCheckCreditLimit={() => {
          setShowWelcomeSplash(false);
          setActiveCustomerTab('home');
          setIsPublicCreditCardOpen(true);
        }}
        onBrowseWebsite={() => {
          setShowWelcomeSplash(false);
          setActiveCustomerTab('home');
        }}
      />
    );
  }

  if (isWebsiteBlockedWallActive && accessLockout) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-lg rounded-3xl bg-slate-900 border-2 border-rose-500/60 shadow-2xl p-6 sm:p-8 space-y-5 text-center">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-600/20 border border-rose-500/50 flex items-center justify-center text-rose-400">
            <Ban className="w-8 h-8" />
          </div>

          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-950/90 border border-rose-500/40 text-rose-300 text-[11px] font-black uppercase tracking-wider">
              <Lock className="w-3.5 h-3.5" />
              <span>Access Restricted by Administrator</span>
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-white pt-1">
              Website &amp; App Access Blocked
            </h1>
            <p className="text-xs text-rose-200/90 font-semibold">
              एडमिन द्वारा इस डिवाइस / IP / अकाउंट के लिए वेबसाइट और मोबाइल ऐप एक्सेस बंद कर दिया गया है।
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 text-left space-y-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              <span>Restriction Notice</span>
            </span>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-medium">
              {accessLockout.reason}
            </p>
            {accessLockout.matchedOn.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {accessLockout.matchedOn.map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 rounded bg-rose-950/80 border border-rose-700/60 text-rose-300 text-[10px] font-mono font-bold"
                  >
                    Locked: {tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={checkingAccessNow}
              onClick={() => {
                setCheckingAccessNow(true);
                void evaluateAccessLockout().finally(() => setCheckingAccessNow(false));
              }}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingAccessNow ? 'animate-spin' : ''}`} />
              <span>{checkingAccessNow ? 'Checking Access...' : 'Recheck Access Status'}</span>
            </button>
          </div>

          <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
            <span>Udaan Finance Security Shield</span>
            <button
              type="button"
              onClick={handleOpenAdminEntry}
              className="text-slate-400 hover:text-amber-400 underline font-semibold"
            >
              Admin Sign In
            </button>
          </div>
        </div>

        <Suspense fallback={null}>
          {isAdminLoginOpen && (
            <AdminLoginModal
              isOpen={isAdminLoginOpen}
              onClose={() => setIsAdminLoginOpen(false)}
              onAdminLoginSuccess={() => {
                setIsAdminAuthenticated(true);
                setAccessLockout(null);
                setCurrentView('admin');
              }}
            />
          )}
        </Suspense>
      </div>
    );
  }

  return (
    <div className={`min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans transition-colors ${isFullDisplay ? 'udaan-full-display' : ''}`}>
      {currentView === 'customer' && !isInsideClientApp && (
        <TopOfferBanner
          onCtaAction={(action) => {
            if (action === 'credit_card') {
              setIsPublicCreditCardOpen(true);
            } else if (action === 'callback') {
              window.dispatchEvent(new CustomEvent('udaan_open_quick_callback'));
            } else {
              setApplyDefaultPartner('Best Match');
              setApplyDefaultLoanType('Personal Loan');
              setPrefillForApply(loggedInClient);
              setIsApplyModalOpen(true);
            }
          }}
        />
      )}
      {!isInsideClientApp && (
        <Navbar
          currentView={currentView}
          setCurrentView={(v) => {
            if (v === 'admin' && !isAdminAuthenticated) {
              setIsAdminLoginOpen(true);
              return;
            }
            setCurrentView(v);
          }}
          activeCustomerTab={activeCustomerTab}
          setActiveCustomerTab={handleSelectCustomerTab}
          loggedInClient={loggedInClient}
          onOpenApplyModal={() => {
            setApplyDefaultPartner('Best Match');
            setApplyDefaultLoanType('Personal Loan');
            setPrefillForApply(loggedInClient);
            setIsApplyModalOpen(true);
          }}
          onOpenClientLogin={handleOpenClientAuth}
          onOpenAdminLogin={handleOpenAdminEntry}
          onAdminLogout={handleAdminLogout}
          onOpenVerifier={() => setIsVerifierOpen(true)}
        />
      )}

      <main className="flex-1">
        <Suspense
          fallback={
            <div className="min-h-[45vh] flex items-center justify-center p-6 text-xs font-semibold text-slate-500 dark:text-slate-400">
              Loading Udaan Finance...
            </div>
          }
        >
        {currentView === 'admin' && isAdminAuthenticated ? (
          <AdminDashboard
            onOpenNewApplication={(client) => {
              setPrefillForApply(client || null);
              setIsApplyModalOpen(true);
            }}
            onSwitchToCustomerView={handleSwitchToCustomerView}
          />
        ) : (
          <div>
            {/* LOGGED-IN KREDITBEE-STYLE MOBILE CLIENT APP */}
            {activeCustomerTab === 'app' && loggedInClient && (
              <KreditBeeClientApp
                client={loggedInClient}
                activeLinkedAppId={activeCustomerSearchId}
                onApplyProduct={(loanType, defaultAmount, partner) => {
                  setApplyDefaultLoanType(loanType);
                  setApplyDefaultAmount(defaultAmount);
                  setApplyDefaultPartner(partner);
                  setPrefillForApply(loggedInClient);
                  setIsApplyModalOpen(true);
                }}
                onLogout={() => {
                  clearApplyModalDraft();
                  setLoggedInClient(null);
                  setActiveCustomerSearchId('');
                  setActiveCustomerTab('home');
                }}
                onClientUpdated={(updated) => setLoggedInClient(updated)}
                onOpenOverview={() => setActiveCustomerTab('home')}
                onOpenVerifier={() => setIsVerifierOpen(true)}
              />
            )}

            {/* PUBLIC LANDING VIEW */}
            {activeCustomerTab === 'home' && (
              <div className="space-y-0 pb-16 md:pb-0">
                {websiteCms.showHeroSection !== false && (
                  <Hero
                    onOpenApply={() => {
                      setApplyDefaultPartner('Best Match');
                      setPrefillForApply(loggedInClient);
                      setIsApplyModalOpen(true);
                    }}
                    onOpenRegister={() => handleOpenClientAuth('register')}
                    onGoToTrack={() => setActiveCustomerTab('track')}
                    onSelectPartner={handleApplyWithPartner}
                    onQuickSelectProduct={(loanType, amount) => {
                      setApplyDefaultLoanType(loanType);
                      setApplyDefaultAmount(amount);
                      setApplyDefaultPartner('Best Match');
                      setPrefillForApply(loggedInClient);
                      setIsApplyModalOpen(true);
                    }}
                  />
                )}

                {websiteCms.showPublicTrackWidget !== false && (
                  <PublicTrackWidget
                    onOpenFullTrack={(q) => {
                      if (q) setActiveCustomerSearchId(q);
                      setActiveCustomerTab('track');
                    }}
                  />
                )}

                {websiteCms.showBankingServicesHub !== false && (
                  <BankingServicesHub
                    onApplyMatchedPlan={(loanType, amount, tenure) => {
                      setApplyDefaultLoanType(loanType);
                      setApplyDefaultAmount(amount);
                      setApplyDefaultTenure(tenure);
                      setApplyDefaultPartner('Best Match');
                      setPrefillForApply(loggedInClient);
                      setIsApplyModalOpen(true);
                    }}
                    onApplyEstimatedLoan={(loanType, amount) => {
                      setApplyDefaultLoanType(loanType);
                      setApplyDefaultAmount(amount);
                      setApplyDefaultPartner('Best Match');
                      setPrefillForApply(loggedInClient);
                      setIsApplyModalOpen(true);
                    }}
                    onProceedWithEmi={handleProceedWithEmi}
                  />
                )}

                {/* Clear 4-Step Banking Process */}
                {websiteCms.showHowItWorksSection !== false && (
                <section className="py-12 sm:py-16 bg-[#FFFDF6] dark:bg-slate-950 border-b border-amber-200/70 dark:border-slate-800 transition-colors">
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
                    <div className="text-center max-w-2xl mx-auto space-y-2">
                      <span className="text-xs font-extrabold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                        {t('How Udaan Finance Works', 'उड़ान फाइनेंस कैसे काम करता है')}
                      </span>
                      <h2 className="text-2xl sm:text-3xl font-black text-[#082958] dark:text-slate-100 tracking-tight text-balance">
                        {t('4 Simple Steps From Application to Payout', 'आवेदन से बैंक पेआउट तक 4 आसान कदम')}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        {(() => {
                          const liveCms = getWebsiteConfig();
                          const rbiLabel = liveCms.showRbiMentions ? 'RBI-regulated ' : 'authorized ';
                          const feeLabel =
                            liveCms.zeroProcessingFeeMode !== false
                              ? ' with Zero Processing Fee (₹0)'
                              : '';
                          return showPartners
                            ? `Our credit managers build compliant loan dossiers across Aditya Birla, Axis Bank, Bajaj Finserv, Piramal Finance, Muthoot Finance, Si Creva, Home Credit & TVS Credit${feeLabel}.`
                            : `Our credit managers build compliant loan dossiers matched to ${rbiLabel}institutional underwriting policies for prime and 500+ CIBIL profiles${feeLabel}.`;
                        })()}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
                      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-amber-300/80 dark:border-slate-800 shadow-xs space-y-2.5">
                        <div className="w-9 h-9 rounded-lg bg-amber-400 text-slate-950 font-mono font-black flex items-center justify-center text-sm shadow-2xs">
                          01
                        </div>
                        <h3 className="font-bold text-[#082958] dark:text-slate-100 text-sm">
                          {t('Quick 3-Field Email OTP Login', 'तेज़ 3-फील्ड ईमेल OTP लॉगिन')}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {t(
                            'Sign in smoothly with Full Name (as per PAN), Mobile Number & Email OTP to unlock instant credit offers.',
                            'पूरा नाम (PAN के अनुसार), मोबाइल नंबर और ईमेल OTP से लॉगिन करें और तुरंत ऑफ़र देखें।'
                          )}
                        </p>
                      </div>

                      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-amber-300/80 dark:border-slate-800 shadow-xs space-y-2.5">
                        <div className="w-9 h-9 rounded-lg bg-[#082958] dark:bg-amber-400 text-amber-300 dark:text-slate-950 font-mono font-black flex items-center justify-center text-sm shadow-2xs">
                          02
                        </div>
                        <h3 className="font-bold text-[#082958] dark:text-slate-100 text-sm">
                          {t('500+ CIBIL Inclusion Check', '500+ CIBIL पात्रता जांच')}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {showPartners
                            ? 'Profiles starting at 500+ CIBIL are structured with cashflow and collateral-backed underwriting for Muthoot, Home Credit, Si Creva & TVS Credit.'
                            : t(
                                'Profiles starting at 500+ CIBIL are structured with cashflow and collateral-backed underwriting for specialized NBFC credit inclusion.',
                                '500+ CIBIL स्कोर वाली फाइलों को भी कैशफ्लो और विशेष NBFC मानकों के तहत प्रोसेस किया जाता है।'
                              )}
                        </p>
                      </div>

                      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-amber-300/80 dark:border-slate-800 shadow-xs space-y-2.5">
                        <div className="w-9 h-9 rounded-lg bg-amber-400 text-slate-950 font-mono font-black flex items-center justify-center text-sm shadow-2xs">
                          03
                        </div>
                        <h3 className="font-bold text-[#082958] dark:text-slate-100 text-sm">
                          {t('Direct Underwriting Submission', 'सीधी अंडरराइटिंग जांच')}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {showPartners
                            ? 'Formal CAM dossier forwarded to your matched lender among our 8 institutional partners with real-time app tracking.'
                            : t(
                                'Formal CAM dossier processed through our direct underwriting desk with real-time digital application tracking.',
                                'आपकी फाइल को हमारे डायरेक्ट अंडरराइटिंग डेस्क से प्रोसेस किया जाता है और लाइव ट्रैकिंग मिलती है।'
                              )}
                        </p>
                      </div>

                      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-amber-300/80 dark:border-slate-800 shadow-xs space-y-2.5">
                        <div className="w-9 h-9 rounded-lg bg-[#082958] dark:bg-emerald-600 text-amber-300 dark:text-white font-mono font-black flex items-center justify-center text-sm shadow-2xs">
                          04
                        </div>
                        <h3 className="font-bold text-[#082958] dark:text-slate-100 text-sm">
                          {t('Sanction & Instant Payout', 'सैंक्शन व बैंक पेआउट')}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {t(
                            'Download your official Sanction Letter inside your account and receive funds straight into your bank account.',
                            'अपने अकाउंट से आधिकारिक सैंक्शन लेटर डाउनलोड करें और सीधे अपने बैंक खाते में पैसे प्राप्त करें।'
                          )}
                        </p>
                      </div>
                    </div>
                  </div>
                </section>
                )}

                {websiteCms.showBankRatesSection !== false && (
                  <BankRatesAndDeskSection
                    onOpenApply={() => {
                      setApplyDefaultPartner('Best Match');
                      setPrefillForApply(loggedInClient);
                      setIsApplyModalOpen(true);
                    }}
                    onOpenCreditCard={() => setIsPublicCreditCardOpen(true)}
                  />
                )}

                {websiteCms.showVerifiedReviews !== false && <VerifiedReviewsSection />}

                {websiteCms.showRecentApprovedFeed !== false && (
                  <RecentApprovedFeed
                    variant="landing"
                    onApplySimilar={(loanType, amount, partner) => {
                      setApplyDefaultLoanType(loanType);
                      setApplyDefaultAmount(amount);
                      setApplyDefaultPartner(partner);
                      setPrefillForApply(loggedInClient);
                      setIsApplyModalOpen(true);
                    }}
                  />
                )}

                {websiteCms.showTrustProofSection !== false && (
                  <TrustProofSection
                    onOpenRegister={() => handleOpenClientAuth('register')}
                  />
                )}

                {websiteCms.showTrustCharterSection !== false && (
                  <TrustCharterSection onApplyWithKfs={handleProceedWithEmi} />
                )}

                {websiteCms.showFintechStorySection !== false && (
                  <FintechStory
                    onOpenApply={() => {
                      setApplyDefaultPartner('Best Match');
                      setPrefillForApply(loggedInClient);
                      setIsApplyModalOpen(true);
                    }}
                    onOpenClientLogin={() => handleOpenClientAuth('register')}
                  />
                )}

                {showPartners && <PartnerShowcase onApplyWithPartner={handleApplyWithPartner} />}

                {websiteCms.showPublicReferAndEarn !== false && (
                  <ReferAndEarnSection
                    loggedInClient={loggedInClient}
                    referralBonusAmount={appConfig.referralBonusAmount}
                    showReferFeature={appConfig.showReferAndEarn}
                    onGetReferralCode={() => handleOpenClientAuth('register')}
                  />
                )}

                {websiteCms.showFaqSection !== false && <FaqSection />}

                {/* Festive / Brand-Accented Bottom CTA */}
                {websiteCms.showBottomCtaSection !== false && (
                  <section
                    style={activeFestiveTheme.bottomCtaBorderStyle}
                    className={`py-12 sm:py-14 border-t-2 transition-colors ${activeFestiveTheme.bottomCtaClassName}`}
                  >
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-5">
                      <span
                        className={`text-xs font-extrabold uppercase tracking-wider block ${activeFestiveTheme.bottomCtaEyebrowClassName}`}
                      >
                        {websiteCms.companyLegalName || 'Udaan Finance Private Limited'} · Fast-Track Lending Desk
                      </span>
                      <h2 className="text-2xl sm:text-4xl font-black tracking-tight text-balance max-w-2xl mx-auto">
                        {t('Ready to Start Your Loan Application?', 'क्या आप अपना लोन आवेदन शुरू करने के लिए तैयार हैं?')}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
                        {t(
                          'Submit one simple online application or sign in to track your existing sanction file directly with our banking desk.',
                          'एक आसान ऑनलाइन आवेदन जमा करें या अपनी मौजूदा फाइल का स्टेटस देखने के लिए लॉगिन करें।'
                        )}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setApplyDefaultPartner('Best Match');
                            setPrefillForApply(loggedInClient);
                            setIsApplyModalOpen(true);
                          }}
                          className={`min-h-[48px] px-7 py-3 font-black text-sm rounded-xl transition-colors flex items-center gap-2 shadow-sm ${activeFestiveTheme.primaryCtaClassName}`}
                        >
                          <span>{t('Apply Online', 'ऑनलाइन अप्लाई करें')}</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>

                        {appConfig.showCreditCardChecker !== false && (
                          <button
                            type="button"
                            onClick={() => setIsPublicCreditCardOpen(true)}
                            className="min-h-[48px] px-6 py-3 bg-[#082958] hover:bg-[#0B3570] text-white font-bold text-sm rounded-xl transition-colors flex items-center gap-2 shadow-sm"
                          >
                            <CreditCard className="w-4 h-4 text-amber-400 shrink-0" />
                            <span>{appConfig.creditCardCtaLabel || 'Check Credit Limit →'}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleOpenClientAuth('login')}
                          className="min-h-[48px] px-6 py-3 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-slate-800 text-[#082958] dark:text-white font-bold text-sm rounded-xl border border-amber-300 dark:border-slate-700 transition-colors"
                        >
                          <span>{t('Customer Login / Track File', 'कस्टमर लॉगिन / फाइल ट्रैक')}</span>
                        </button>
                      </div>
                    </div>
                  </section>
                )}
              </div>
            )}

            {showPartners && activeCustomerTab === 'partners' && (
              <PartnerShowcase onApplyWithPartner={handleApplyWithPartner} />
            )}

            {activeCustomerTab === 'calculator' && (
              <EmiCalculator onProceedWithLoan={handleProceedWithEmi} />
            )}

            {activeCustomerTab === 'track' && (
              <CustomerAccount
                initialSearchId={activeCustomerSearchId}
                onOpenApply={() => {
                  setApplyDefaultPartner('Best Match');
                  setPrefillForApply(loggedInClient);
                  setIsApplyModalOpen(true);
                }}
              />
            )}
          </div>
        )}
        </Suspense>
      </main>

      {/* Thumb-Zone Mobile Bottom Tab Bar on Public Views (<= 60px height, under 15% sticky cap) */}
      {currentView === 'customer' && activeCustomerTab !== 'app' && (() => {
        const pubNavItems = [
          { id: 'home', label: 'Home', icon: Home, visible: true },
          { id: 'credit_limit', label: 'Credit Limit', icon: CreditCard, visible: appConfig.showCreditCardChecker !== false },
          { id: 'partners', label: 'Partners', icon: Building2, visible: showPartners },
          { id: 'calculator', label: 'EMI Calc', icon: Calculator, visible: true },
          { id: 'track', label: 'Track', icon: Search, visible: true },
        ].filter((item) => item.visible);
        const totalPubCols = pubNavItems.length + 1;
        const pubGridClass =
          totalPubCols >= 6
            ? 'grid-cols-6'
            : totalPubCols === 5
            ? 'grid-cols-5'
            : 'grid-cols-4';
        return (
        <nav
          aria-label="Mobile Navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 shadow-lg pb-safe no-print"
        >
          <div className={`grid ${pubGridClass} items-center h-[58px] px-1`}>
            {pubNavItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.id === 'credit_limit'
                  ? isPublicCreditCardOpen
                  : activeCustomerTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'credit_limit') {
                      setIsPublicCreditCardOpen(true);
                    } else {
                      handleSelectCustomerTab(item.id as any);
                    }
                  }}
                  className={`flex flex-col items-center justify-center min-h-[46px] rounded-xl transition-colors ${
                    active
                      ? 'text-[#082958] dark:text-amber-400 font-extrabold'
                      : 'text-slate-500 dark:text-slate-400 hover:text-[#082958] dark:hover:text-slate-200 font-medium'
                  }`}
                >
                  <Icon
                    className={`w-5 h-5 ${
                      active ? 'text-[#082958] dark:text-amber-400' : ''
                    }`}
                  />
                  <span
                    className={`${
                      totalPubCols >= 6 ? 'text-[9px]' : 'text-[10px]'
                    } leading-tight mt-0.5 whitespace-nowrap`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() =>
                loggedInClient ? handleSelectCustomerTab('app') : handleOpenClientAuth()
              }
              className="flex flex-col items-center justify-center min-h-[46px] mx-0.5 rounded-xl bg-[#082958] hover:bg-[#062044] dark:bg-amber-400 dark:hover:bg-amber-300 text-white dark:text-slate-950 font-bold transition-colors shadow-2xs"
            >
              <Smartphone className="w-4 h-4" />
              <span className="text-[10px] leading-tight mt-0.5 whitespace-nowrap">
                {loggedInClient ? 'My App' : 'Login'}
              </span>
            </button>
          </div>
        </nav>
        );
      })()}

      {!(currentView === 'customer' && activeCustomerTab === 'app' && loggedInClient && appConfig.showFooterInApp !== true) && (
        <Footer onOpenAdminLogin={handleOpenAdminEntry} />
      )}

      <Suspense fallback={null}>
        {isApplyModalOpen && (
          <ApplyLoanModal
            isOpen={isApplyModalOpen}
            onClose={() => setIsApplyModalOpen(false)}
            onApplicationCreated={handleApplicationCreated}
            defaultPartner={applyDefaultPartner}
            defaultLoanType={applyDefaultLoanType}
            defaultAmount={applyDefaultAmount}
            defaultTenure={applyDefaultTenure}
            prefillClient={prefillForApply}
          />
        )}

        {isClientLoginOpen && (
          <ClientLoginModal
            isOpen={isClientLoginOpen}
            initialMode={clientAuthMode}
            sessionNotice={clientSessionNotice}
            defaultLoginIdentifier={getLastClientHint()?.email || getLastClientHint()?.phone || ''}
            onClose={() => {
              setIsClientLoginOpen(false);
              setClientSessionNotice(null);
            }}
            onTrackStatusWithoutLogin={() => handleSelectCustomerTab('track')}
            onLoginSuccess={(client, linkedAppId) => {
              setClientSessionNotice(null);
              setLoggedInClient(client);
              setActiveCustomerSearchId(linkedAppId || '');
              setActiveCustomerTab('app');
              setCurrentView('customer');
            }}
          />
        )}

        {isAdminLoginOpen && (
          <AdminLoginModal
            isOpen={isAdminLoginOpen}
            onClose={() => setIsAdminLoginOpen(false)}
            onAdminLoginSuccess={() => {
              setIsAdminAuthenticated(true);
              setCurrentView('admin');
            }}
          />
        )}

        {isVerifierOpen && (
          <DocumentVerifierModal
            isOpen={isVerifierOpen}
            initialQuery={verifierInitialQuery}
            onClose={() => setIsVerifierOpen(false)}
          />
        )}
      </Suspense>

      {appConfig.showCreditCardChecker !== false && (
        <CreditCardLimitChecker
          client={loggedInClient}
          appConfig={appConfig}
          showPartners={showPartners}
          isOpen={isPublicCreditCardOpen}
          onToggleOpen={setIsPublicCreditCardOpen}
          hideEntryCard
          onClientUpdated={(updated) => setLoggedInClient(updated)}
          onApplyProduct={(loanType, amount, partner) => {
            setApplyDefaultLoanType(loanType);
            setApplyDefaultAmount(amount);
            setApplyDefaultTenure(12);
            setApplyDefaultPartner(partner);
            setPrefillForApply(loggedInClient);
            setIsApplyModalOpen(true);
          }}
        />
      )}

      <LiveSanctionToast
        visible={
          currentView === 'customer' &&
          !isInsideClientApp &&
          activeCustomerTab === 'home' &&
          !livePushToast
        }
        onApplyQuick={(productLabel) => {
          if (productLabel.toLowerCase().includes('card')) {
            setIsPublicCreditCardOpen(true);
          } else {
            const matchedType: LoanType = productLabel.toLowerCase().includes('business')
              ? 'Business Loan'
              : productLabel.toLowerCase().includes('instant')
              ? 'Instant Cash Loan'
              : 'Personal Loan';
            setApplyDefaultLoanType(matchedType);
            setApplyDefaultPartner('Best Match');
            setPrefillForApply(loggedInClient);
            setIsApplyModalOpen(true);
          }
        }}
      />

      <SmartCallbackPopup
        enabled={currentView === 'customer' && !isInsideClientApp}
        suppressTriggers={
          isApplyModalOpen ||
          isClientLoginOpen ||
          isAdminLoginOpen ||
          isVerifierOpen ||
          isPublicCreditCardOpen
        }
      />

      <SideDisplayControl
        isFullDisplay={isFullDisplay}
        onToggleFullDisplay={handleToggleFullDisplay}
      />

      <PWAAutoInstallBanner
        visible={showAutoInstallBanner}
        onDismiss={() => setShowAutoInstallBanner(false)}
      />

      {livePushToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 right-4 left-4 sm:left-auto sm:max-w-sm z-[70] bg-slate-950 text-white rounded-2xl border-2 border-amber-400/80 shadow-2xl p-3.5 flex items-start gap-3 no-print"
        >
          <div className="w-9 h-9 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
            {livePushToast.stage === 'disbursed' ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <BellRing className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-300">
                {livePushToast.stage === 'disbursed' ? 'Disbursal Push Alert' : 'Sanction Push Alert'}
              </span>
              <button
                type="button"
                onClick={() => setLivePushToast(null)}
                aria-label="Dismiss push alert"
                className="text-slate-400 hover:text-white p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <strong className="text-xs font-extrabold block leading-snug text-white">
              {livePushToast.title}
            </strong>
            <p className="text-[11px] text-slate-300 line-clamp-2 leading-relaxed">
              {livePushToast.body}
            </p>
            <div className="pt-1 flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono text-emerald-300">
                {livePushToast.deliveryChannel === 'service-worker'
                  ? 'Delivered via Service Worker'
                  : livePushToast.deliveryChannel === 'window-notification'
                  ? 'Delivered via Browser Push'
                  : 'In-App Push Alert'}
              </span>
              <button
                type="button"
                onClick={() => {
                  const target = livePushToast;
                  setLivePushToast(null);
                  window.dispatchEvent(
                    new CustomEvent('udaan_push_clicked', {
                      detail: {
                        applicationId: target.applicationId,
                        notificationId: target.notificationId,
                        stage: target.stage,
                      },
                    })
                  );
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] shrink-0"
              >
                Open Loan →
              </button>
            </div>
          </div>
        </div>
      )}

      {currentView === 'customer' && !isInsideClientApp && (
        <UdaanAiAssistant
          client={loggedInClient}
          appConfigOverride={appConfig}
          showPartnersOverride={showPartners}
          canShowCreditCard={appConfig.showCreditCardChecker !== false}
          onNavigate={(target: AssistantNavTarget) => {
            switch (target) {
              case 'home':
                handleSelectCustomerTab('home');
                break;
              case 'apply_loan':
                setApplyDefaultPartner('Best Match');
                setPrefillForApply(loggedInClient);
                setIsApplyModalOpen(true);
                break;
              case 'login':
                handleOpenClientAuth('login');
                break;
              case 'track_public':
                handleSelectCustomerTab('track');
                break;
              case 'calculator':
                handleSelectCustomerTab('calculator');
                break;
              case 'public_partners':
                if (showPartners) {
                  handleSelectCustomerTab('partners');
                } else {
                  handleSelectCustomerTab('home');
                }
                break;
              default:
                if (loggedInClient) {
                  handleSelectCustomerTab('app');
                } else {
                  handleOpenClientAuth('login');
                }
                break;
            }
          }}
          onQuickApply={() => {
            setApplyDefaultPartner('Best Match');
            setPrefillForApply(loggedInClient);
            setIsApplyModalOpen(true);
          }}
          onQuickTrack={() => handleSelectCustomerTab('track')}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
