import React, { useState, useEffect, useMemo, useRef, Suspense, lazy } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import confetti from 'canvas-confetti';
import {
  RegisteredClient,
  AppAdminConfig,
  LoanProductConfig,
  LoanApplication,
  ApplicationStatus,
  LoanType,
  LendingPartnerName,
  LendingPartnerInfo,
  ClientNotification,
} from '../../types/loan';
import {
  getAppConfig,
  getApplications,
  updateRegisteredClient,
  clearClientSession,
  addCallbackRequest,
  getWebsiteConfig,
  getClientNotifications,
  getPartnersConfig,
  getActiveCustomerId,
  refreshAppAdminConfigFromCloudSafe,
} from '../../utils/storage';
import {
  getEffectiveFeePcts,
  isZeroProcessingFeeActive,
  shouldShowRbi,
} from '../../utils/presentationFilter';
import { recordClientSecurityEvent } from '../../utils/fraudTelemetry';
import { submitEligibilityToUnderReview } from '../../utils/quickEligibilitySubmit';
import { formatINR, calculateEMI, formatDate, getStatusMeta } from '../../utils/formatters';
import { apiUrl } from '../../utils/apiBase';
import { deriveLoanAccountId, downloadOfflineHdDocument } from '../../utils/hdDocumentGenerator';
import { RecentApprovedFeed } from './RecentApprovedFeed';
import { BiometricLockGate } from './BiometricLockGate';
import { OnboardingVerificationGate } from './OnboardingVerificationGate';
import { DevicePushAlertCard } from './DevicePushAlertCard';
import { lockPortalBiometricSession } from '../../utils/biometricAuth';
import {
  queuePushForApplicationStatusChange,
} from '../../utils/pushNotificationService';
import type { HubScreen, HubViewRequest } from './FintechAppDrawers';
import type { EligibilityTrackerStep } from './EligibilityJourneyView';
import { buildRequiredKycChecklist } from './KycDocumentWizard';

const CustomerAccount = lazy(() =>
  import('./CustomerAccount').then((m) => ({ default: m.CustomerAccount }))
);
const SanctionLetterModal = lazy(() =>
  import('./SanctionLetterModal').then((m) => ({ default: m.SanctionLetterModal }))
);
const OfficialMailAndAlertsModal = lazy(() =>
  import('./OfficialMailAndAlertsModal').then((m) => ({ default: m.OfficialMailAndAlertsModal }))
);
const CreditFoirReadinessCard = lazy(() =>
  import('./LoanReadinessAndServicing').then((m) => ({ default: m.CreditFoirReadinessCard }))
);
const MyLoanVaultTab = lazy(() =>
  import('./MyLoanVaultTab').then((m) => ({ default: m.MyLoanVaultTab }))
);
const LoanRepaymentPlanner = lazy(() =>
  import('./LoanRepaymentPlanner').then((m) => ({ default: m.LoanRepaymentPlanner }))
);
const InterestVsTenureChart = lazy(() =>
  import('./InterestVsTenureChart').then((m) => ({ default: m.InterestVsTenureChart }))
);
const CreditHealthSemicircleCard = lazy(() =>
  import('./FintechAppDrawers').then((m) => ({ default: m.CreditHealthSemicircleCard }))
);
const CibilBureauReportCard = lazy(() =>
  import('./FintechAppDrawers').then((m) => ({ default: m.CibilBureauReportCard }))
);
const FintechAccountAndSettingsHub = lazy(() =>
  import('./FintechAppDrawers').then((m) => ({ default: m.FintechAccountAndSettingsHub }))
);
const EligibilityJourneyView = lazy(() =>
  import('./EligibilityJourneyView').then((m) => ({ default: m.EligibilityJourneyView }))
);
const HelpDeskFAQView = lazy(() =>
  import('./HelpDeskFAQView').then((m) => ({ default: m.HelpDeskFAQView }))
);
import { CreditCardLimitChecker } from './CreditCardLimitChecker';
import { useLanguage } from '../../utils/i18n';
import { useTheme } from '../../utils/theme';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { PartnerLogo } from '../common/BankLogos';
import { MobileSlideTrack } from '../common/MobileSlideTrack';
import { UdaanBlueLogo } from '../common/UdaanBlueLogo';
import { LiveSyncStatusIndicator } from '../common/LiveSyncStatusIndicator';
import heroMilestoneHorizon from '../../assets/images/hero_milestone_horizon_1794998695981.jpg';
import heroInstantSanctionSunrise from '../../assets/images/hero_instant_sanction_sunrise_1795000527530.jpg';
import heroRbiLowInterest from '../../assets/images/hero_rbi_low_interest_1795000526276.jpg';
import {
  Home,
  FileCheck2,
  User,
  CreditCard,
  ChevronRight,
  ChevronLeft,
  Zap,
  TrendingUp,
  Briefcase,
  Bike,
  Building2,
  Coins,
  Copy,
  Check,
  LogOut,
  PhoneCall,
  Mail,
  Download,
  FileText,
  Search,
  Gauge,
  QrCode,
  Scale,
  Megaphone,
  X,
  Wallet,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Banknote,
  ArrowLeft,
  RefreshCw,
  Bell,
  HelpCircle,
  Lock,
  Mic,
  ChevronDown,
  ChevronUp,
  Factory,
  Layers,
  Gift,
  BadgeCheck,
  Menu,
  Headphones,
  Languages,
  Sun,
  Moon,
  Eye,
  Landmark,
  MessageCircle,
  Square,
  Loader2,
  Award,
  CheckCircle2,
  Clock,
  XCircle,
} from 'lucide-react';

interface PartnerShowcaseBadgeMeta {
  tier: 'Top Lender' | 'Trusted Partner';
  minRate: number;
  avgHours: number;
  speedLabel: string;
  compositeScore: number;
}

function parseInterestFloor(interestRange: string, fallbackSubtext?: string): number {
  const matches = interestRange.match(/\d+(?:\.\d+)?/g);
  if (matches && matches.length > 0) {
    const nums = matches.map(Number).filter((n) => !Number.isNaN(n) && n > 0 && n < 60);
    if (nums.length > 0) {
      const baseMin = nums[0];
      if (fallbackSubtext) {
        const subMatch = fallbackSubtext.match(/@\s*(\d+(?:\.\d+)?)\s*%/i);
        if (subMatch) {
          const subRate = Number(subMatch[1]);
          if (!Number.isNaN(subRate) && subRate > 0) {
            return Math.min(baseMin, subRate);
          }
        }
      }
      return baseMin;
    }
  }
  return 14.5;
}

function parseTurnaroundHours(turnaroundTime: string, productHighlight?: string): { avgHours: number; label: string } {
  const cleanLabel = turnaroundTime.replace(/\s*\([^)]*\)/g, '').trim();
  const minMatch = productHighlight?.match(/(\d+)\s*min/i);
  if (minMatch) {
    const mins = Number(minMatch[1]);
    if (!Number.isNaN(mins) && mins > 0) {
      return { avgHours: Math.max(0.2, mins / 60), label: `${mins} Min` };
    }
  }
  if (productHighlight && /instant/i.test(productHighlight)) {
    const nums = turnaroundTime.match(/\d+(?:\.\d+)?/g)?.map(Number) || [12, 24];
    const baseAvg = nums.length >= 2 ? (nums[0] + nums[1]) / 2 : nums[0] || 12;
    return { avgHours: Math.min(baseAvg, 8), label: cleanLabel || 'Same-Day' };
  }
  const nums = turnaroundTime.match(/\d+(?:\.\d+)?/g)?.map(Number).filter((n) => !Number.isNaN(n));
  if (nums && nums.length > 0) {
    const avg = nums.length >= 2 ? (nums[0] + nums[1]) / 2 : nums[0];
    return { avgHours: avg, label: cleanLabel || `${avg}h` };
  }
  return { avgHours: 24, label: cleanLabel || '24 Hours' };
}

function computePartnerShowcaseBadge(
  partnerName: LendingPartnerName | 'Best Match',
  allPartners: LendingPartnerInfo[],
  productContext?: LoanProductConfig
): PartnerShowcaseBadgeMeta {
  const activePool = allPartners.length > 0 ? allPartners : [];
  const target =
    (partnerName !== 'Best Match' && activePool.find((p) => p.name === partnerName)) ||
    activePool[0];

  if (!target) {
    return {
      tier: 'Trusted Partner',
      minRate: 11.5,
      avgHours: 12,
      speedLabel: '12 Hours',
      compositeScore: 70,
    };
  }

  const scored = activePool.map((p) => {
    const isTarget = p.id === target.id;
    const rate = parseInterestFloor(
      p.interestRange,
      isTarget ? productContext?.tenureOrRateSubtext : undefined
    );
    const { avgHours, label } = parseTurnaroundHours(
      p.turnaroundTime,
      isTarget ? productContext?.highlightTag : undefined
    );
    return { id: p.id, name: p.name, rate, avgHours, speedLabel: label };
  });

  const rates = scored.map((s) => s.rate);
  const hours = scored.map((s) => s.avgHours);
  const minR = Math.min(...rates);
  const maxR = Math.max(...rates);
  const minH = Math.min(...hours);
  const maxH = Math.max(...hours);

  const ranked = scored
    .map((s) => {
      const rateScore = maxR > minR ? ((maxR - s.rate) / (maxR - minR)) * 100 : 80;
      const speedScore = maxH > minH ? ((maxH - s.avgHours) / (maxH - minH)) * 100 : 80;
      const compositeScore = Math.round(rateScore * 0.52 + speedScore * 0.48);
      return { ...s, compositeScore };
    })
    .sort((a, b) => b.compositeScore - a.compositeScore);

  const targetIndex = ranked.findIndex((r) => r.id === target.id);
  const entry = ranked[targetIndex] || ranked[0];
  const topCutoffCount = Math.max(1, Math.ceil(ranked.length * 0.5));
  const isTopLender = targetIndex >= 0 && targetIndex < topCutoffCount;

  return {
    tier: isTopLender ? 'Top Lender' : 'Trusted Partner',
    minRate: entry.rate,
    avgHours: entry.avgHours,
    speedLabel: entry.speedLabel,
    compositeScore: entry.compositeScore,
  };
}

interface GoldConfettiShard {
  id: number;
  startXPercent: number;
  driftX: number;
  fallY: number;
  rotateEnd: number;
  delay: number;
  duration: number;
  width: number;
  height: number;
  color: string;
  shape: 'ribbon' | 'coin' | 'diamond';
}

const APPROVAL_GOLD_CONFETTI_SHARDS: GoldConfettiShard[] = Array.from({ length: 34 }, (_, idx) => {
  const palette = ['#FDE047', '#FBBF24', '#F59E0B', '#D97706', '#FEF08A', '#FDE68A', '#10B981'];
  const shapes: GoldConfettiShard['shape'][] = ['ribbon', 'coin', 'diamond'];
  const shape = shapes[idx % shapes.length];
  return {
    id: idx,
    startXPercent: ((idx * 19 + 7) % 92) + 4,
    driftX: ((idx % 7) - 3) * 28,
    fallY: 320 + (idx % 5) * 85,
    rotateEnd: (idx % 2 === 0 ? 1 : -1) * (180 + (idx % 6) * 75),
    delay: (idx % 9) * 0.07,
    duration: 1.9 + (idx % 4) * 0.35,
    width: shape === 'ribbon' ? 10 : shape === 'coin' ? 8 : 7,
    height: shape === 'ribbon' ? 4 : shape === 'coin' ? 8 : 7,
    color: palette[idx % palette.length],
    shape,
  };
});

function fireGoldThemeConfettiBurst(): void {
  try {
    const goldColors = ['#FDE047', '#FBBF24', '#F59E0B', '#D97706', '#FEF08A', '#FFFBEB'];
    void confetti({
      particleCount: 70,
      spread: 78,
      origin: { y: 0.56 },
      colors: goldColors,
      scalar: 1.05,
      ticks: 220,
      zIndex: 9999,
    });
    window.setTimeout(() => {
      try {
        void confetti({
          particleCount: 38,
          angle: 60,
          spread: 58,
          origin: { x: 0.12, y: 0.65 },
          colors: goldColors,
          zIndex: 9999,
        });
        void confetti({
          particleCount: 38,
          angle: 120,
          spread: 58,
          origin: { x: 0.88, y: 0.65 },
          colors: goldColors,
          zIndex: 9999,
        });
      } catch {
        // ignore secondary burst failures
      }
    }, 180);
  } catch {
    // ignore confetti canvas fallback failures
  }
}

interface KreditBeeClientAppProps {
  client: RegisteredClient;
  initialSubTab?: 'home' | 'loans' | 'my_loan' | 'calculator' | 'profile';
  activeLinkedAppId?: string;
  onApplyProduct: (loanType: LoanType, defaultAmount: number, partner: LendingPartnerName | 'Best Match') => void;
  onLogout: () => void;
  onClientUpdated: (client: RegisteredClient) => void;
  onOpenOverview?: () => void;
  onOpenVerifier?: () => void;
}

export const KreditBeeClientApp: React.FC<KreditBeeClientAppProps> = ({
  client,
  initialSubTab = 'home',
  activeLinkedAppId,
  onApplyProduct,
  onLogout,
  onClientUpdated,
  onOpenOverview,
  onOpenVerifier,
}) => {
  const { lang, setLang, t } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const prefersReducedMotion = useReducedMotion();
  const [subTab, setSubTab] = useState<'home' | 'eligibility' | 'loans' | 'my_loan' | 'calculator' | 'profile'>(initialSubTab);
  const [isQuickDrawerOpen, setIsQuickDrawerOpen] = useState<boolean>(false);
  const [celebratedApprovedApp, setCelebratedApprovedApp] = useState<LoanApplication | null>(null);
  const [approvalConfettiNonce, setApprovalConfettiNonce] = useState<number>(0);
  const prevAppStatusMapRef = useRef<Map<string, ApplicationStatus> | null>(null);
  const [eligibilityStep, setEligibilityStep] = useState<EligibilityTrackerStep>('kyc');
  const [backendEligibilityStatus, setBackendEligibilityStatus] = useState<{
    kycWebhookVerified: boolean;
    bankWebhookVerified: boolean;
    latestEventSummary: string;
    latestPartner: string | null;
    syncedAt: string | null;
    syncing: boolean;
  }>({
    kycWebhookVerified: false,
    bankWebhookVerified: false,
    latestEventSummary: 'Synced with Lending Core',
    latestPartner: null,
    syncedAt: null,
    syncing: false,
  });
  const [trackerOverrideId, setTrackerOverrideId] = useState<string | undefined>(activeLinkedAppId);

  const [appConfig, setAppConfig] = useState<AppAdminConfig>(getAppConfig());
  const [websiteCfg, setWebsiteCfg] = useState(() => getWebsiteConfig());
  const [partners, setPartners] = useState(() => getPartnersConfig().filter((p) => p.isActive !== false));
  const [clientApps, setClientApps] = useState<LoanApplication[]>([]);
  const [clientNotifications, setClientNotifications] = useState<ClientNotification[]>([]);
  const [activeMailNotif, setActiveMailNotif] = useState<ClientNotification | null>(null);
  const [pdfModalApp, setPdfModalApp] = useState<LoanApplication | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [productFilter, setProductFilter] = useState<'all' | 'unsecured' | 'secured'>('all');
  const [profileViewRequest, setProfileViewRequest] = useState<HubViewRequest | null>(null);
  const [biometricGateNonce, setBiometricGateNonce] = useState<number>(0);
  const [isVerificationGateOpen, setIsVerificationGateOpen] = useState<boolean>(false);

  // Global Smart Search Bar & Hybrid Voice Recognition inside Client App
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchFocused, setIsSearchFocused] = useState<boolean>(false);
  const [isVoiceListening, setIsVoiceListening] = useState<boolean>(false);
  const [isVoiceTranscribing, setIsVoiceTranscribing] = useState<boolean>(false);
  const [voiceStatusMsg, setVoiceStatusMsg] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const speechRecRef = useRef<{ stop: () => void; abort?: () => void } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const voiceAutoStopTimerRef = useRef<number | null>(null);

  const cleanupVoiceResources = () => {
    if (voiceAutoStopTimerRef.current !== null) {
      window.clearTimeout(voiceAutoStopTimerRef.current);
      voiceAutoStopTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      try {
        speechRecRef.current?.abort?.();
      } catch {
        // ignore unmount cleanup
      }
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore unmount cleanup
      }
      cleanupVoiceResources();
    };
  }, []);

  const startRecorderVoiceSearch = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setIsVoiceListening(false);
      setVoiceStatusMsg(null);
      setVoiceError(
        t(
          'Voice microphone is not supported in this browser tab. Tap a quick search tag below or open in Chrome.',
          'इस ब्राउज़र में माइक उपलब्ध नहीं है। नीचे दिए गए क्विक सर्च टैग चुनें या Chrome में खोलें।'
        )
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenType = preferredTypes.find((mt) => {
        try {
          return MediaRecorder.isTypeSupported(mt);
        } catch {
          return false;
        }
      });
      const recorder = chosenType
        ? new MediaRecorder(stream, { mimeType: chosenType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      const chunks: Blob[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        cleanupVoiceResources();
        mediaRecorderRef.current = null;
        setIsVoiceListening(false);

        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) {
          setVoiceStatusMsg(null);
          setVoiceError(
            t('No voice detected. Tap Mic and speak clearly.', 'आवाज़ साफ़ नहीं आई। माइक दबाकर फिर से बोलें।')
          );
          return;
        }

        setIsVoiceTranscribing(true);
        setVoiceStatusMsg(t('Understanding your voice query...', 'आपकी आवाज़ समझी जा रही है...'));
        try {
          const base64Audio = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Failed to read recorded audio'));
            reader.readAsDataURL(blob);
          });

          const resp = await fetch(apiUrl('/api/voice/transcribe'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64Audio,
              mimeType: recorder.mimeType || 'audio/webm',
              language: lang,
            }),
          });
          const data = (await resp.json()) as { ok?: boolean; transcript?: string; error?: string };
          if (!resp.ok || !data.transcript) {
            setVoiceError(
              data.error ||
                t('Could not transcribe voice. Try speaking closer or type below.', 'आवाज़ पहचानी नहीं जा सकी।')
            );
            setVoiceStatusMsg(null);
          } else {
            setVoiceError(null);
            setVoiceStatusMsg(null);
            setSearchQuery(data.transcript);
            setIsSearchFocused(true);
          }
        } catch {
          setVoiceError(
            t('Voice transcription network error. Please type or tap a quick tag.', 'वॉइस नेटवर्क त्रुटि हुई।')
          );
          setVoiceStatusMsg(null);
        } finally {
          setIsVoiceTranscribing(false);
        }
      };

      setVoiceError(null);
      setIsVoiceListening(true);
      setIsSearchFocused(true);
      setVoiceStatusMsg(
        canShowCibil
          ? showPartners
            ? t(
                'Recording voice... Speak "Instant Cash", "Axis Bank", or "CIBIL" (tap Stop when done)',
                'सुन रहा हूँ... "Instant Cash", "Axis Bank" या "CIBIL" बोलें (रोकने के लिए Stop दबाएं)'
              )
            : t(
                'Recording voice... Speak "Instant Cash", "Personal Loan", or "CIBIL" (tap Stop when done)',
                'सुन रहा हूँ... "Instant Cash", "Personal Loan" या "CIBIL" बोलें (रोकने के लिए Stop दबाएं)'
              )
          : showPartners
          ? t(
              'Recording voice... Speak "Instant Cash", "Personal Loan", or "Axis Bank" (tap Stop when done)',
              'सुन रहा हूँ... "Instant Cash", "Personal Loan" या "Axis Bank" बोलें (रोकने के लिए Stop दबाएं)'
            )
          : t(
              'Recording voice... Speak "Instant Cash", "Personal Loan", or "Business Loan" (tap Stop when done)',
              'सुन रहा हूँ... "Instant Cash", "Personal Loan" या "Business Loan" बोलें (रोकने के लिए Stop दबाएं)'
            )
      );
      recorder.start();
      voiceAutoStopTimerRef.current = window.setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      }, 4500);
    } catch (err: unknown) {
      cleanupVoiceResources();
      setIsVoiceListening(false);
      setVoiceStatusMsg(null);
      const errName = err instanceof DOMException ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setVoiceError(
          t(
            'Microphone permission denied. Tap the lock/site icon in Chrome address bar and allow Microphone, or tap a tag below.',
            'माइक की अनुमति ब्लॉक है। ब्राउज़र सेटिंग से Microphone Allow करें या नीचे टैग चुनें।'
          )
        );
      } else {
        setVoiceError(
          t(
            'Microphone unavailable on this device/tab. Tap a quick tag below or type to search.',
            'इस डिवाइस/टैब में माइक उपलब्ध नहीं है। नीचे दिए गए टैग से तुरंत खोजें।'
          )
        );
      }
    }
  };

  const handleVoiceSearchToggle = () => {
    setIsSearchFocused(true);
    setVoiceError(null);

    if (isVoiceTranscribing) return;

    if (isVoiceListening) {
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore stop failure
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        mediaRecorderRef.current.stop();
        return;
      }
      cleanupVoiceResources();
      setIsVoiceListening(false);
      setVoiceStatusMsg(null);
      return;
    }

    type SpeechRecognitionInstance = {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      continuous: boolean;
      onstart: (() => void) | null;
      onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: ((ev: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
      abort?: () => void;
    };

    const speechWin = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRecCtor = speechWin.SpeechRecognition || speechWin.webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      void startRecorderVoiceSearch();
      return;
    }

    try {
      const rec = new SpeechRecCtor();
      speechRecRef.current = rec;
      rec.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.continuous = false;

      let receivedTranscript = false;

      rec.onstart = () => {
        setIsVoiceListening(true);
        setVoiceError(null);
        setVoiceStatusMsg(
          canShowCibil
            ? showPartners
              ? t(
                  'Listening... Speak "Personal Loan", "Instant Cash", "Axis Bank", or "CIBIL"',
                  'सुन रहा हूँ... "Personal Loan", "Instant Cash", "Axis Bank" या "CIBIL" बोलें'
                )
              : t(
                  'Listening... Speak "Personal Loan", "Instant Cash", or "CIBIL"',
                  'सुन रहा हूँ... "Personal Loan", "Instant Cash" या "CIBIL" बोलें'
                )
            : showPartners
            ? t(
                'Listening... Speak "Personal Loan", "Instant Cash", or "Axis Bank"',
                'सुन रहा हूँ... "Personal Loan", "Instant Cash" या "Axis Bank" बोलें'
              )
            : t(
                'Listening... Speak "Personal Loan", "Instant Cash", or "Business Loan"',
                'सुन रहा हूँ... "Personal Loan", "Instant Cash" या "Business Loan" बोलें'
              )
        );
      };

      rec.onresult = (ev) => {
        let combined = '';
        for (let i = 0; i < ev.results.length; i += 1) {
          combined += ev.results[i]?.[0]?.transcript || '';
        }
        const cleaned = combined.replace(/[।.?!]+$/g, '').trim();
        if (cleaned) {
          receivedTranscript = true;
          setSearchQuery(cleaned);
          setIsSearchFocused(true);
        }
      };

      rec.onerror = (ev) => {
        const code = ev?.error || '';
        speechRecRef.current = null;
        if (code === 'network' || code === 'service-not-allowed' || code === 'audio-capture') {
          setIsVoiceListening(false);
          void startRecorderVoiceSearch();
          return;
        }
        setIsVoiceListening(false);
        setVoiceStatusMsg(null);
        if (code === 'not-allowed') {
          setVoiceError(
            t(
              'Microphone permission denied. Allow Microphone in Chrome site settings or use quick search chips below.',
              'माइक अनुमति अस्वीकृत है। Chrome सेटिंग में Microphone Allow करें।'
            )
          );
        } else if (code === 'no-speech') {
          setVoiceError(
            t('Did not hear anything — tap Mic again and speak clearly.', 'आवाज़ नहीं सुनाई दी — माइक दबाकर फिर बोलें।')
          );
        } else if (code !== 'aborted') {
          void startRecorderVoiceSearch();
        }
      };

      rec.onend = () => {
        speechRecRef.current = null;
        setIsVoiceListening(false);
        if (receivedTranscript) {
          setVoiceStatusMsg(null);
        }
      };

      setIsVoiceListening(true);
      setVoiceStatusMsg(
        t(
          'Starting microphone... Speak your loan or bank query',
          'माइक शुरू हो रहा है... अपना लोन या बैंक नाम बोलें'
        )
      );
      rec.start();
    } catch {
      speechRecRef.current = null;
      void startRecorderVoiceSearch();
    }
  };

  // Soft CIBIL & Eligibility Checker State (Tab 3)
  const [cibilPanInput, setCibilPanInput] = useState<string>(client.panNumber || '');
  const [softCibilScore, setSoftCibilScore] = useState<number>(710);
  const [softMonthlyIncome, setSoftMonthlyIncome] = useState<number>(client.monthlySalary || 35000);
  const [softExistingEmi, setSoftExistingEmi] = useState<number>(0);

  // 2-Bank Quick Compare State (Tab 3)
  const [compareBankA, setCompareBankA] = useState<string>('Axis Bank');
  const [compareBankB, setCompareBankB] = useState<string>('Muthoot Finance');

  // Flexible EMI Slider State (Tab 3)
  const [sliderAmount, setSliderAmount] = useState<number>(200000);
  const [sliderMonths, setSliderMonths] = useState<number>(24);
  const sliderRoi = websiteCfg.kfsStandardRoi;

  const [profileSavedToast, setProfileSavedToast] = useState<boolean>(false);
  const [callbackBookedId, setCallbackBookedId] = useState<string | null>(null);

  // Top FinTech Pre-Approved / Check Eligibility -> Under Review inline state
  const [isQuickEligOpen, setIsQuickEligOpen] = useState<boolean>(false);
  const [quickPan, setQuickPan] = useState<string>(client.panNumber || '');
  const [quickIncome, setQuickIncome] = useState<number>(client.monthlySalary || 35000);
  const [quickEmployment, setQuickEmployment] = useState<RegisteredClient['employmentType']>(
    client.employmentType || 'Salaried'
  );
  const [quickCity, setQuickCity] = useState<string>(client.city || 'Mumbai');
  const [quickPartner, setQuickPartner] = useState<LendingPartnerName | 'Best Match'>(
    client.preferredPartner || 'Best Match'
  );
  const [quickAmount, setQuickAmount] = useState<number>(
    Math.min(client.preApprovedLimit || 300000, 500000)
  );
  const [quickEligError, setQuickEligError] = useState<string | null>(null);
  const [quickEligSuccess, setQuickEligSuccess] = useState<string | null>(null);
  const [heroSlideIdx, setHeroSlideIdx] = useState<number>(0);
  const [isHeroGalleryOpen, setIsHeroGalleryOpen] = useState<boolean>(false);
  const [isHelpDeskOpen, setIsHelpDeskOpen] = useState<boolean>(false);
  const [helpQueryTopic, setHelpQueryTopic] = useState<string>(
    'Instant ₹10,000 – ₹1,00,000 Loan Inquiry'
  );
  const [helpCustomNote, setHelpCustomNote] = useState<string>('');
  const [showEligibilityPhotoBanner, setShowEligibilityPhotoBanner] = useState<boolean>(false);
  const [statusViewAll, setStatusViewAll] = useState<boolean>(false);
  const [showStatusActiveRow, setShowStatusActiveRow] = useState<boolean>(false);
  const [showSavedLetters, setShowSavedLetters] = useState<boolean>(false);

  // Bottom Check Credit Limit (Credit Card) Interactive Flow Toggle
  const [isCreditCardCheckerOpen, setIsCreditCardCheckerOpen] = useState<boolean>(false);

  useEffect(() => {
    if (isHeroGalleryOpen) return;
    const timer = window.setInterval(() => {
      setHeroSlideIdx((prev) => (prev + 1) % 3);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [isHeroGalleryOpen]);

  const handleQuickRmCallback = () => {
    const ticketId = `CB-${Math.floor(1000 + Math.random() * 8999)}`;
    addCallbackRequest({
      id: ticketId,
      name: `${client.firstName} ${client.lastName}`,
      phone: client.phone,
      language: 'Hindi',
      preferredSlot: 'Within 15 Mins (Urgent)',
      loanCategory: `Pre-Approved ${formatINR(client.preApprovedLimit)} Assist`,
      status: 'Pending Call',
      createdAt: new Date().toISOString(),
      assignedRmCode: websiteCfg.rmDirectory[0]?.code || 'UF-RM101',
    });
    setCallbackBookedId(ticketId);
  };

  const syncLive = () => {
    setAppConfig(getAppConfig());
    setWebsiteCfg(getWebsiteConfig());
    setPartners(getPartnersConfig().filter((p) => p.isActive !== false));
    const allApps = getApplications();
    const cleanClientPhone = client.phone.replace(/\D/g, '').slice(-10);
    const cleanClientEmail = client.email.trim().toLowerCase();
    const matched = allApps.filter((a) => {
      const appPhone = (a.customer.mobile || '').replace(/\D/g, '').slice(-10);
      const appEmail = (a.customer.email || '').trim().toLowerCase();
      return (
        (cleanClientPhone.length === 10 && appPhone === cleanClientPhone) ||
        (Boolean(cleanClientEmail) && appEmail === cleanClientEmail)
      );
    });

    // Detect transition to 'approved' across live updates or cross-view Admin -> Customer approvals
    const storageKey = `udaan_known_app_statuses_${client.id}`;
    let persistedStatuses: Record<string, ApplicationStatus> = {};
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        persistedStatuses = JSON.parse(raw) as Record<string, ApplicationStatus>;
      }
    } catch {
      persistedStatuses = {};
    }

    const inMemMap = prevAppStatusMapRef.current;
    const newlyApproved = matched.find((app) => {
      if (app.status !== 'approved') return false;
      const prevInMem = inMemMap?.get(app.id);
      const prevPersisted = persistedStatuses[app.id];
      if (prevInMem && prevInMem !== 'approved') return true;
      if (prevPersisted && prevPersisted !== 'approved') return true;
      if (inMemMap !== null && !prevInMem && prevPersisted !== 'approved') return true;
      return false;
    });

    const newlyDisbursed = matched.find((app) => {
      if (app.status !== 'disbursed') return false;
      const prevInMem = inMemMap?.get(app.id);
      const prevPersisted = persistedStatuses[app.id];
      if (prevInMem && prevInMem !== 'disbursed') return true;
      if (prevPersisted && prevPersisted !== 'disbursed') return true;
      if (inMemMap !== null && !prevInMem && prevPersisted !== 'disbursed') return true;
      return false;
    });

    const nextMap = new Map<string, ApplicationStatus>();
    const nextPersisted: Record<string, ApplicationStatus> = { ...persistedStatuses };
    matched.forEach((app) => {
      nextMap.set(app.id, app.status);
      nextPersisted[app.id] = app.status;
    });
    prevAppStatusMapRef.current = nextMap;
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextPersisted));
    } catch {
      // ignore storage quota errors
    }

    if (newlyApproved) {
      setCelebratedApprovedApp(newlyApproved);
      setApprovalConfettiNonce((n) => n + 1);
      if (!prefersReducedMotion) {
        fireGoldThemeConfettiBurst();
      }
      queuePushForApplicationStatusChange(inMemMap?.get(newlyApproved.id) || persistedStatuses[newlyApproved.id], newlyApproved, {
        activeClient: client,
        activeCustomerId: getActiveCustomerId(),
        isAdminSession: false,
      });
    }

    if (newlyDisbursed) {
      queuePushForApplicationStatusChange(inMemMap?.get(newlyDisbursed.id) || persistedStatuses[newlyDisbursed.id], newlyDisbursed, {
        activeClient: client,
        activeCustomerId: getActiveCustomerId(),
        isAdminSession: false,
      });
    }

    setClientApps(matched);
    if (matched[0]?.financials.estimatedCibilScore) {
      setSoftCibilScore(matched[0].financials.estimatedCibilScore);
    }
    if (matched[0]?.financials.existingActiveEmis !== undefined) {
      setSoftExistingEmi(matched[0].financials.existingActiveEmis);
    }

    const allNotifs = getClientNotifications();
    const matchedIds = new Set(matched.map((m) => m.id));
    setClientNotifications(
      allNotifs.filter((n) => {
        const nPhone = (n.clientPhone || '').replace(/\D/g, '').slice(-10);
        const nEmail = (n.clientEmail || '').trim().toLowerCase();
        return (
          matchedIds.has(n.applicationId) ||
          (cleanClientPhone.length === 10 && nPhone === cleanClientPhone) ||
          (Boolean(cleanClientEmail) && nEmail === cleanClientEmail)
        );
      })
    );
  };

  const fetchBackendEligibilityStatus = async (appIdParam?: string) => {
    setBackendEligibilityStatus((prev) => ({ ...prev, syncing: true }));
    try {
      const qs = appIdParam ? `?applicationId=${encodeURIComponent(appIdParam)}` : '';
      const res = await fetch(apiUrl(`/api/eligibility/status${qs}`));
      if (res.ok) {
        const data = await res.json();
        setBackendEligibilityStatus({
          kycWebhookVerified: Boolean(data.kycWebhookVerified),
          bankWebhookVerified: Boolean(data.bankWebhookVerified),
          latestEventSummary: String(data.latestEventSummary || 'Live Backend Synced'),
          latestPartner: data.latestPartner ? String(data.latestPartner) : null,
          syncedAt: String(data.syncedAt || new Date().toISOString()),
          syncing: false,
        });
        return;
      }
    } catch {
      // ignore transient network errors
    }
    setBackendEligibilityStatus((prev) => ({
      ...prev,
      syncedAt: new Date().toISOString(),
      syncing: false,
    }));
  };

  useEffect(() => {
    prevAppStatusMapRef.current = null;
    syncLive();
    void refreshAppAdminConfigFromCloudSafe();
    const firstId = getApplications().find(
      (a) =>
        a.customer.mobile.includes(client.phone) ||
        a.customer.email.toLowerCase() === client.email.toLowerCase()
    )?.id;
    void fetchBackendEligibilityStatus(activeLinkedAppId || firstId);
    const onStorage = () => {
      syncLive();
      const matchedId = getApplications().find(
        (a) =>
          a.customer.mobile.includes(client.phone) ||
          a.customer.email.toLowerCase() === client.email.toLowerCase()
      )?.id;
      void fetchBackendEligibilityStatus(activeLinkedAppId || matchedId);
    };
    window.addEventListener('vittriddhi_storage_update', onStorage);
    const onOpenLoanFromPush = (e: Event) => {
      const detail = (e as CustomEvent<{ applicationId?: string; notificationId?: string; stage?: string }>).detail;
      const latestApps = getApplications();
      const matchedApps = latestApps.filter((a) => {
        const cleanPhone = client.phone.replace(/\D/g, '').slice(-10);
        const appPhone = (a.customer.mobile || '').replace(/\D/g, '').slice(-10);
        return (
          (cleanPhone.length === 10 && appPhone === cleanPhone) ||
          a.customer.email.trim().toLowerCase() === client.email.trim().toLowerCase()
        );
      });
      const targetNotif = detail?.notificationId
        ? getClientNotifications().find((n) => n.id === detail.notificationId)
        : undefined;
      if (targetNotif) {
        setActiveMailNotif(targetNotif);
      }
      if (matchedApps.some((a) => a.status === 'approved' || a.status === 'disbursed')) {
        setSubTab('my_loan');
      } else {
        setTrackerOverrideId(detail?.applicationId || matchedApps[0]?.id || client.phone);
        setSubTab('eligibility');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('udaan_open_loan_from_push', onOpenLoanFromPush);
    return () => {
      window.removeEventListener('vittriddhi_storage_update', onStorage);
      window.removeEventListener('udaan_open_loan_from_push', onOpenLoanFromPush);
    };
  }, [client.id, activeLinkedAppId]);

  useEffect(() => {
    if (subTab !== 'eligibility') return;
    const primaryAppId = activeLinkedAppId || clientApps[0]?.id;
    void fetchBackendEligibilityStatus(primaryAppId);
    const timer = window.setInterval(() => {
      void fetchBackendEligibilityStatus(primaryAppId);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [subTab, activeLinkedAppId, clientApps[0]?.id]);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    const checkAndOpenDocFeeDesk = () => {
      try {
        const pendingId = sessionStorage.getItem('udaan_pending_docfee_redirect');
        if (!pendingId) return;
        sessionStorage.removeItem('udaan_pending_docfee_redirect');
        const cfg = getAppConfig();
        if (cfg.redirectToDocFeeAfterSubmit === true) {
          setProfileViewRequest({ screen: 'disbursal_desk', openEditor: false, nonce: Date.now() });
          setSubTab('profile');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      } catch {
        // ignore storage errors
      }
    };
    checkAndOpenDocFeeDesk();
    const onRedirectDocFee = () => {
      checkAndOpenDocFeeDesk();
    };
    window.addEventListener('udaan_redirect_doc_fee_payment', onRedirectDocFee);
    return () => {
      window.removeEventListener('udaan_redirect_doc_fee_payment', onRedirectDocFee);
    };
  }, [client.id]);

  const myLoanApps = useMemo(
    () => clientApps.filter((a) => a.status === 'approved' || a.status === 'disbursed'),
    [clientApps]
  );
  const hasMyLoan = myLoanApps.length > 0;
  const canShowCibil = client.cibilEnabledByAdmin === true;
  const showPartners =
    websiteCfg.showLendingPartners === true && appConfig.showLendingPartnersBar !== false;
  const showRbi = shouldShowRbi(websiteCfg);
  const zeroFee = isZeroProcessingFeeActive(websiteCfg);
  const effectiveSubTab =
    subTab === 'my_loan' && !hasMyLoan
      ? 'home'
      : subTab === 'calculator' && !canShowCibil
      ? 'home'
      : subTab;
  const effectiveEligibilityStep: EligibilityTrackerStep =
    !canShowCibil && eligibilityStep === 'cibil' ? 'bank_selection' : eligibilityStep;

  useEffect(() => {
    setSoftMonthlyIncome(client.monthlySalary || 35000);
    setQuickIncome(client.monthlySalary || 35000);
    if (client.panNumber) {
      setCibilPanInput(client.panNumber);
      setQuickPan(client.panNumber);
    }
    if (client.employmentType) setQuickEmployment(client.employmentType);
    if (client.city) setQuickCity(client.city);
    if (client.preferredPartner) setQuickPartner(client.preferredPartner);
  }, [
    client.monthlySalary,
    client.panNumber,
    client.employmentType,
    client.city,
    client.preferredPartner,
  ]);

  useEffect(() => {
    const sessionKey = `udaan_sec_session_logged_${client.id}`;
    if (typeof sessionStorage !== 'undefined' && !sessionStorage.getItem(sessionKey)) {
      sessionStorage.setItem(sessionKey, '1');
      void recordClientSecurityEvent({
        clientId: client.id,
        clientName: `${client.firstName} ${client.lastName}`,
        phone: client.phone,
        email: client.email,
        declaredCity: client.city,
        panNumber: client.panNumber,
        accountStatus: client.accountStatus,
        eventType: 'SESSION_RESUME',
      });
    }
  }, [
    client.id,
    client.firstName,
    client.lastName,
    client.phone,
    client.email,
    client.city,
    client.panNumber,
    client.accountStatus,
  ]);

  const handleCopyReferral = () => {
    const shareUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/?ref=${encodeURIComponent(client.referralCode)}`
        : client.referralCode;
    navigator.clipboard?.writeText(shareUrl);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const isKycProfileLocked = client.kycStatus === 'Verified';

  const handleSavePanFromCibil = () => {
    if (isKycProfileLocked) return;
    const cleanPan = cibilPanInput.trim().toUpperCase();
    if (cleanPan.length >= 6) {
      const updated = updateRegisteredClient(client.id, {
        panNumber: cleanPan,
        monthlySalary: softMonthlyIncome,
      });
      if (updated) {
        onClientUpdated(updated);
        setProfileSavedToast(true);
        setTimeout(() => setProfileSavedToast(false), 2500);
      }
    }
  };

  const handleQuickEligibilitySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setQuickEligError(null);
    const cleanPan = quickPan.trim().toUpperCase();
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPan)) {
      setQuickEligError(
        t(
          'Enter a valid 10-character PAN number (e.g., ABCDE1234F) to submit for review.',
          'कृपया सही 10-अक्षरों का PAN नंबर (उदा. ABCDE1234F) दर्ज करें।'
        )
      );
      return;
    }
    if (!quickCity.trim()) {
      setQuickEligError(t('Please enter your current city.', 'कृपया अपना शहर दर्ज करें।'));
      return;
    }
    const res = submitEligibilityToUnderReview({
      client,
      panNumber: cleanPan,
      monthlyIncome: quickIncome,
      existingEmi: softExistingEmi,
      cibilScore: softCibilScore,
      employmentType: quickEmployment,
      city: quickCity,
      requestedAmount: quickAmount,
      loanType: 'Personal Loan',
      preferredPartner: quickPartner,
    });
    if (!res.ok) {
      setQuickEligError(
        t(
          `Active loan #${res.existingAppId} is currently ${res.existingStatus}. Wait until it is Approved or Rejected before applying again.`,
          `आपकी पुरानी लोन फाइल #${res.existingAppId} अभी "${res.existingStatus}" में है — जब तक वह Approved या Rejected नहीं होती, नया लोन आवेदन नहीं कर सकते।`
        )
      );
      return;
    }
    const { updatedClient, application } = res;
    onClientUpdated(updatedClient);
    syncLive();
    setIsQuickEligOpen(false);
    setQuickEligSuccess(
      t(
        `File #${application.id} submitted! Your application is now Under Review.`,
        `फाइल #${application.id} सबमिट हो गई है — अब Under Review में है।`
      )
    );
    setTimeout(() => setQuickEligSuccess(null), 5000);
  };

  const openEligibilityFlow = (targetStep?: EligibilityTrackerStep) => {
    if (targetStep) {
      setEligibilityStep(!canShowCibil && targetStep === 'cibil' ? 'bank_selection' : targetStep);
    }
    setSubTab('eligibility');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openStatusTracker = (appId?: string) => {
    if (appId) setTrackerOverrideId(appId);
    setSubTab('loans');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openCibilTools = () => {
    if (!canShowCibil) {
      openEligibilityFlow('bank_selection');
      return;
    }
    setSubTab('calculator');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openProfileTab = (screen: HubScreen = 'account', openEditor = false) => {
    setProfileViewRequest({ screen, openEditor, nonce: Date.now() });
    setSubTab('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Smart Global Search Filtering
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;

    const matchedApps = clientApps
      .filter(
        (a) =>
          a.id.toLowerCase().includes(q) ||
          a.customer.mobile.includes(q) ||
          a.customer.fullName.toLowerCase().includes(q) ||
          a.assignedPartner.toLowerCase().includes(q) ||
          a.loanRequest.loanType.toLowerCase().includes(q)
      )
      .slice(0, 4);

    const matchedProducts = appConfig.loanProducts
      .filter(
        (p) =>
          p.isEnabled &&
          (p.title.toLowerCase().includes(q) ||
            p.loanType.toLowerCase().includes(q) ||
            p.highlightTag.toLowerCase().includes(q))
      )
      .slice(0, 4);

    const matchedPartners = showPartners
      ? partners
          .filter(
            (p) =>
              p.name.toLowerCase().includes(q) ||
              p.tagline.toLowerCase().includes(q) ||
              (q.includes('500') && p.minCibil <= 550) ||
              (q.includes('low') && p.minCibil <= 575)
          )
          .slice(0, 4)
      : [];

    const quickTools = [
      {
        id: 'tool-eligibility',
        title: canShowCibil
          ? t('Check Loan Eligibility (3-Step Match)', 'लोन पात्रता जांच (3 स्टेप)')
          : showPartners
          ? t('Check Loan Eligibility & Bank Match', 'लोन पात्रता व बैंक मैच जांच')
          : t('Check Loan Eligibility & KYC Readiness', 'लोन पात्रता व KYC जांच'),
        subtitle: showPartners
          ? t('Check Eligibility, KYC & Profile readiness across 8 banks', 'पात्रता, KYC और 8 बैंकों का मैच तुरंत देखें')
          : t('Check Eligibility, KYC & Profile readiness', 'पात्रता, KYC और प्रोफाइल तुरंत जांचें'),
        keywords: 'eligibility check pre approved pan income kyc profile',
        action: () => openEligibilityFlow(),
      },
      {
        id: 'tool-cibil',
        title: t('Free CIBIL Score & Bureau Report', 'फ्री CIBIL स्कोर और रिपोर्ट'),
        subtitle: t('Check credit score with zero hard pull', 'बिना स्कोर घटाए अपना CIBIL स्कोर जांचें'),
        keywords: 'cibil score credit bureau report score band',
        action: () => openCibilTools(),
      },
      {
        id: 'tool-status',
        title: t('Application Status & Sanction Letters', 'लोन स्टेटस और सैंक्शन लेटर'),
        subtitle: t('Track your Loan File ID, download HD PDF & timeline', 'फाइल ट्रैक करें और HD PDF डाउनलोड करें'),
        keywords: 'status track application file pdf sanction letter',
        action: () => openStatusTracker(),
      },
      {
        id: 'tool-emi',
        title: showRbi
          ? t('EMI & RBI KFS Calculator', 'EMI और RBI KFS कैलकुलेटर')
          : t('EMI & KFS Fee Calculator', 'EMI और KFS कैलकुलेटर'),
        subtitle: zeroFee
          ? t('₹0 Processing Fee · Calculate monthly EMI & net bank credit', '₹0 प्रोसेसिंग फीस · मासिक EMI व नेट क्रेडिट देखें')
          : t('Calculate monthly EMI, processing fee & net bank credit', 'मासिक EMI और नेट बैंक क्रेडिट देखें'),
        keywords: 'emi calculator interest tenure kfs zero fee',
        action: () => openCibilTools(),
      },
      {
        id: 'tool-repayment',
        title: t('Loan Repayment & Prepayment Planner', 'लोन रीपेमेंट व प्रीपेमेंट प्लानर'),
        subtitle: t('Simulate extra monthly or lump-sum payments & save interest', 'जल्दी लोन चुकाने से ब्याज व अवधि की बचत देखें'),
        keywords: 'repayment planner prepayment foreclosure early interest burden tenure simulator',
        action: () => {
          openCibilTools();
          setTimeout(() => {
            document.getElementById('loan-repayment-planner')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 120);
        },
      },
      {
        id: 'tool-kyc-wizard',
        title: t('KYC Document Upload Wizard', 'KYC दस्तावेज़ अपलोड विज़ार्ड'),
        subtitle: t('See exact pending PAN, Aadhaar, Salary/ITR & Bank PDFs', 'अपलोड होने वाले बाकी KYC दस्तावेज़ देखें और जमा करें'),
        keywords: 'kyc document upload wizard pan aadhaar salary bank statement itr pending',
        action: () => openProfileTab('kyc_wizard'),
      },
      {
        id: 'tool-profile',
        title: t('My Profile, KYC Vault & RM Help', 'मेरा प्रोफाइल, KYC और RM हेल्प'),
        subtitle: t('Update PAN, income, city or call RM desk', 'PAN, सैलरी अपडेट करें या RM से बात करें'),
        keywords: 'profile kyc pan rm callback help support logout',
        action: () => openProfileTab(),
      },
      {
        id: 'tool-credit-limit',
        title: t('Check Credit Limit (Lifetime Free Card)', 'क्रेडिट कार्ड लिमिट जांचें (Check Credit Limit)'),
        subtitle:
          appConfig.creditCardProgramTitle ||
          t('Instant Credit Card Limit Check · Zero CIBIL Impact', 'तुरंत क्रेडिट कार्ड लिमिट जांचें · बिना CIBIL असर'),
        keywords: 'credit card check credit limit visa rupay platinum cashback lifetime free',
        action: () => {
          setSubTab('home');
          setIsCreditCardCheckerOpen(true);
          setTimeout(() => {
            document
              .getElementById('check-credit-limit-section')
              ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 120);
        },
      },
      {
        id: 'tool-verify',
        title: t('Verify Official Sanction Letter (QR/Checksum)', 'असली सैंक्शन लेटर जांचें'),
        subtitle: t('Verify authenticity of any Udaan Finance letter', 'सैंक्शन लेटर की सत्यता जांचें'),
        keywords: 'verify checksum authenticity qr genuine fake',
        action: () => window.dispatchEvent(new CustomEvent('udaan_open_verifier')),
      },
    ].filter(
      (item) =>
        (item.id !== 'tool-cibil' || (canShowCibil && appConfig.showCibilChecker !== false)) &&
        (item.id !== 'tool-emi' || (canShowCibil && appConfig.showEmiCalculator !== false)) &&
        (item.id !== 'tool-repayment' || (canShowCibil && appConfig.showRepaymentPlanner !== false)) &&
        (item.id !== 'tool-kyc-wizard' || appConfig.showKycDocumentWizard !== false) &&
        (item.id !== 'tool-credit-limit' || appConfig.showCreditCardChecker !== false) &&
        (item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.keywords.includes(q))
    );

    return { matchedApps, matchedProducts, matchedPartners, quickTools };
  }, [searchQuery, clientApps, appConfig.loanProducts, appConfig.showCibilChecker, appConfig.showEmiCalculator, appConfig.showRepaymentPlanner, appConfig.showKycDocumentWizard, appConfig.showCreditCardChecker, appConfig.creditCardProgramTitle, partners, canShowCibil, showPartners]);

  const renderProductIcon = (type: LoanProductConfig['iconType']) => {
    switch (type) {
      case 'instant_cash':
        return (
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
            <Zap className="w-5 h-5" />
          </div>
        );
      case 'personal':
        return (
          <div className="w-11 h-11 rounded-2xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800/70 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
            <Coins className="w-5 h-5" />
          </div>
        );
      case 'mutual_fund':
        return (
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
        );
      case 'business':
        return (
          <div className="w-11 h-11 rounded-2xl bg-lime-50 dark:bg-lime-950/50 border border-lime-200 dark:border-lime-800/70 flex items-center justify-center text-lime-800 dark:text-lime-300 shrink-0">
            <Briefcase className="w-5 h-5" />
          </div>
        );
      case 'two_wheeler':
        return (
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/70 flex items-center justify-center text-indigo-700 dark:text-indigo-300 shrink-0">
            <Bike className="w-5 h-5" />
          </div>
        );
      case 'credit_card':
        return (
          <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/70 flex items-center justify-center text-blue-700 dark:text-blue-300 shrink-0">
            <CreditCard className="w-5 h-5" />
          </div>
        );
      case 'property':
      default:
        return (
          <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 flex items-center justify-center text-amber-800 dark:text-amber-300 shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
        );
    }
  };

  const monthlyEmi = calculateEMI(sliderAmount, sliderRoi, sliderMonths);
  const unreadNotifCount = clientNotifications.filter((n) => !n.isRead).length;

  // Soft CIBIL derived metrics
  const matchedBanksCount = partners.filter((p) => softCibilScore >= p.minCibil).length;
  const softFoirPct = Math.min(95, Math.round((softExistingEmi / Math.max(15000, softMonthlyIncome)) * 100));
  const softMaxSafeEmi = Math.max(
    0,
    Math.round(softMonthlyIncome * (softCibilScore >= 700 ? 0.58 : 0.48) - softExistingEmi)
  );
  const softEstimatedEligibility = Math.min(
    softCibilScore >= 720 ? 3500000 : softCibilScore >= 620 ? 1500000 : 750000,
    Math.max(25000, Math.round((softMaxSafeEmi * 24) / 25000) * 25000)
  );

  const bankAData = partners.find((p) => p.name === compareBankA) || partners[0];
  const bankBData = partners.find((p) => p.name === compareBankB) || partners[1] || partners[0];

  if (client.accountStatus === 'Suspended') {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-slate-50 dark:bg-slate-950 flex items-center justify-center px-4 py-10">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-3xl border-2 border-rose-300 dark:border-rose-700 shadow-lg p-6 sm:p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400 block">
              Security Risk &amp; Fraud Hold
            </span>
            <h2 className="text-xl font-black text-slate-900 dark:text-white">
              {t('Account Access Paused', 'अकाउंट सुरक्षा कारणों से होल्ड पर है')}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {t(
                'Your Udaan Finance borrower account (+91 ' +
                  client.phone +
                  ') has been temporarily suspended by our Compliance & Risk Shield team due to unusual device, location, or KYC activity.',
                'संदिग्ध लोकेशन, डिवाइस या KYC बदलाव के कारण +91 ' +
                  client.phone +
                  ' अकाउंट को सुरक्षा के लिए अस्थायी रूप से रोका गया है।'
              )}
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-left text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Official Helpline:</span>
              <strong className="font-mono text-slate-900 dark:text-slate-100">{websiteCfg.helplinePhone}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Compliance / GRO Email:</span>
              <strong className="font-mono text-slate-900 dark:text-slate-100 truncate max-w-[190px]">{websiteCfg.groEmail}</strong>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              clearClientSession();
              onLogout();
            }}
            className="w-full min-h-[46px] py-2.5 bg-gradient-to-r from-amber-300 via-amber-400 to-amber-300 hover:from-amber-400 hover:to-amber-400 text-slate-950 border border-amber-400/80 font-black text-xs rounded-xl flex items-center justify-center gap-2 transition-colors shadow-xs"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('Sign Out', 'लॉगआउट करें')}</span>
          </button>
        </div>
      </div>
    );
  }

  const handleSecureLogout = () => {
    lockPortalBiometricSession(client.id);
    clearClientSession();
    onLogout();
  };

  const handleLockPortalNow = () => {
    lockPortalBiometricSession(client.id);
    setBiometricGateNonce((n) => n + 1);
  };

  return (
    <BiometricLockGate
      key={`${client.id}-${biometricGateNonce}`}
      client={client}
      enabled={appConfig.requireBiometricAppLock !== false}
      onLogout={handleSecureLogout}
    >
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-24 md:pb-12 transition-colors">
      {/* UNIFIED EDGE-TO-EDGE MIDNIGHT NAVY TOP HEADER (FLUSH TO TOP, ZERO SEPARATE WHITE STRIP ABOVE) */}
      <header className="w-full bg-gradient-to-br from-[#07142B] via-[#0B1D3B] to-[#122D58] text-white rounded-b-[26px] border-b border-amber-400/25 shadow-xl relative z-30">
        <div className="max-w-5xl mx-auto px-3.5 sm:px-6 pt-2.5 pb-3.5 space-y-3">
          {/* ROW 1: HAMBURGER MENU + UDAAN FINANCE GOLD BRAND + INSTALL / LANG / BELL / SUPPORT */}
          <div className="flex items-center justify-between gap-1.5 sm:gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0 overflow-hidden">
              <button
                type="button"
                onClick={() => setIsQuickDrawerOpen((prev) => !prev)}
                aria-label={isQuickDrawerOpen ? 'Close menu' : 'Open menu'}
                className="w-9 h-9 rounded-full border border-white/15 bg-white/5 hover:bg-white/15 flex items-center justify-center text-white transition-colors shrink-0"
              >
                {isQuickDrawerOpen ? <X className="w-4 h-4 text-amber-300" /> : <Menu className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsQuickDrawerOpen(false);
                  setSubTab('home');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="flex items-center min-w-0 flex-1 text-left group"
              >
                <UdaanBlueLogo
                  compact
                  tagline={t('Loans for a Better Tomorrow', 'भरोसे के साथ, तरक्की की उड़ान')}
                />
              </button>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <PWAInstallButton compact navyHeader />

              <button
                type="button"
                onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
                title="Switch English / हिंदी"
                className="min-h-[34px] px-2 sm:px-2.5 py-1 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 text-white text-[11px] font-extrabold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
              >
                <Languages className="w-3.5 h-3.5 text-amber-300 shrink-0 hidden sm:inline" />
                <span>{lang === 'en' ? 'हिं' : 'EN'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsQuickDrawerOpen(false);
                  openStatusTracker();
                }}
                aria-label="Alerts & Notifications"
                className="relative w-[34px] h-[34px] rounded-full border border-white/15 bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors shrink-0"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center border border-[#07142B]">
                    {unreadNotifCount}
                  </span>
                )}
              </button>

              {appConfig.showHelpSupportShortcut !== false && (
                <button
                  type="button"
                  onClick={() => {
                    setIsQuickDrawerOpen(false);
                    setIsHelpDeskOpen(true);
                  }}
                  aria-label="WhatsApp HelpDesk & RM Support"
                  title="WhatsApp HelpDesk & Support"
                  className="w-[34px] h-[34px] rounded-full border border-emerald-400/50 bg-emerald-500/15 hover:bg-emerald-500/30 flex items-center justify-center text-white transition-colors shrink-0 relative"
                >
                  <Headphones className="w-4 h-4 text-amber-300" />
                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#25D366] border border-[#07142B]" />
                </button>
              )}

              {effectiveSubTab !== 'home' && effectiveSubTab !== 'profile' && (
                <button
                  type="button"
                  onClick={() => openProfileTab('account')}
                  aria-label="My Account"
                  className="w-[34px] h-[34px] rounded-full border border-amber-400/60 bg-amber-400/15 hover:bg-amber-400/30 flex items-center justify-center text-amber-300 transition-colors shrink-0"
                >
                  <User className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* SLIDE-DOWN QUICK TOOLS DRAWER (QR, THEME, CHECK ELIGIBILITY, VERIFY, LOCK, ADMIN, OVERVIEW, LOGOUT) */}
          {isQuickDrawerOpen && (
            <div className="rounded-2xl bg-[#07142B]/95 border border-amber-400/30 p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs shadow-xl">
              <button
                type="button"
                onClick={() => {
                  setIsQuickDrawerOpen(false);
                  onApplyProduct('Instant Cash Loan', 50000, showPartners ? 'Si Creva Capital' : 'Best Match');
                }}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 flex items-center gap-2 text-left font-bold text-amber-200"
              >
                <Zap className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="truncate">{t('Instant Cash ₹10K–₹1L', 'इंस्टेंट कैश ₹10K–₹1L')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsQuickDrawerOpen(false);
                  openEligibilityFlow();
                }}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-white/10 hover:bg-amber-400/20 border border-white/10 flex items-center gap-2 text-left font-bold text-white"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="truncate">
                  {showPartners
                    ? t('Check Eligibility · 8 Banks', 'पात्रता जांच · 8 बैंक')
                    : t('Check Loan Eligibility', 'पात्रता जांचें')}
                </span>
              </button>

              {appConfig.showBorrowerQrPass !== false && (
                <button
                  type="button"
                  onClick={() => {
                    setIsQuickDrawerOpen(false);
                    openProfileTab('my_qr');
                  }}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-white/10 hover:bg-amber-400/20 border border-white/10 flex items-center gap-2 text-left font-bold text-white"
                >
                  <QrCode className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="truncate">{t('My Borrower QR Pass', 'मेरा QR पास')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-white/10 hover:bg-amber-400/20 border border-white/10 flex items-center gap-2 text-left font-bold text-white"
              >
                {isDark ? (
                  <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                ) : (
                  <Moon className="w-4 h-4 text-amber-300 shrink-0" />
                )}
                <span className="truncate">{isDark ? t('Light Mode', 'लाइट मोड') : t('Dark Mode', 'डार्क मोड')}</span>
              </button>

              {onOpenVerifier && (
                <button
                  type="button"
                  onClick={() => {
                    setIsQuickDrawerOpen(false);
                    onOpenVerifier();
                  }}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-white/10 hover:bg-amber-400/20 border border-white/10 flex items-center gap-2 text-left font-bold text-white"
                >
                  <FileCheck2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="truncate">{t('Verify Sanction Letter', 'सैंक्शन लेटर जांच')}</span>
                </button>
              )}

              {appConfig.requireBiometricAppLock !== false && (
                <button
                  type="button"
                  onClick={() => {
                    setIsQuickDrawerOpen(false);
                    handleLockPortalNow();
                  }}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-white/10 hover:bg-amber-400/20 border border-white/10 flex items-center gap-2 text-left font-bold text-white"
                >
                  <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="truncate">{t('Lock App Vault', 'ऐप लॉक करें')}</span>
                </button>
              )}

              {onOpenOverview && (
                <button
                  type="button"
                  onClick={() => {
                    setIsQuickDrawerOpen(false);
                    onOpenOverview();
                  }}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-white/10 hover:bg-amber-400/20 border border-white/10 flex items-center gap-2 text-left font-bold text-white"
                >
                  <Home className="w-4 h-4 text-amber-300 shrink-0" />
                  <span className="truncate">{t('Website Overview', 'मुख्य वेबसाइट')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSecureLogout}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/30 flex items-center gap-2 text-left font-bold text-rose-200"
              >
                <LogOut className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="truncate">{t('Sign Out', 'लॉगआउट')}</span>
              </button>
            </div>
          )}

          {/* DESKTOP SEGMENTED NAVIGATION STRIP (EMBEDDED CLEANLY INSIDE NAVY HEADER) */}
          <div className="hidden md:flex items-center justify-between gap-2 pt-1 border-t border-white/10">
            <div className="flex items-center gap-1">
              {[
                { id: 'home', label: t('Loan Offers', 'होम और लोन'), icon: Home },
                ...(appConfig.showCreditCardChecker !== false
                  ? [{ id: 'credit_limit', label: t('Credit Limit', 'क्रेडिट लिमिट'), icon: CreditCard }]
                  : []),
                ...(hasMyLoan
                  ? [{ id: 'my_loan', label: t('My Loan', 'मेरा लोन'), icon: Banknote }]
                  : []),
                { id: 'loans', label: t(`Status & Docs (${clientApps.length})`, `स्टेटस और PDF (${clientApps.length})`), icon: FileCheck2 },
                ...(canShowCibil
                  ? [{ id: 'calculator', label: t('CIBIL Score & EMI', 'CIBIL व EMI टूल'), icon: Gauge }]
                  : []),
                { id: 'profile', label: t('Account & Settings', 'खाता और सेटिंग्स'), icon: User },
              ].map((tab) => {
                const Icon = tab.icon;
                const active =
                  tab.id === 'credit_limit'
                    ? isCreditCardCheckerOpen
                    : effectiveSubTab === tab.id || (tab.id === 'home' && effectiveSubTab === 'eligibility');
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      if (tab.id === 'credit_limit') {
                        setSubTab('home');
                        setIsCreditCardCheckerOpen(true);
                      } else if (tab.id === 'profile') {
                        openProfileTab('account');
                      } else {
                        setSubTab(tab.id as any);
                      }
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                      active
                        ? tab.id === 'credit_limit'
                          ? 'bg-[#94E218] text-[#112B04] shadow-2xs'
                          : 'bg-gradient-to-r from-[#FDE047] via-[#FBBF24] to-[#F59E0B] text-slate-950 shadow-2xs'
                        : tab.id === 'credit_limit'
                        ? 'text-lime-300 bg-lime-400/15 hover:bg-lime-400/25'
                        : tab.id === 'my_loan'
                        ? 'text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {appConfig.showBorrowerQrPass !== false && (
                <button
                  type="button"
                  onClick={() => openProfileTab('my_qr')}
                  className="px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10 rounded-full border border-white/15 flex items-center gap-1 whitespace-nowrap"
                >
                  <QrCode className="w-3.5 h-3.5 text-amber-400" />
                  <span>QR</span>
                </button>
              )}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className="w-8 h-8 rounded-full border border-white/15 bg-white/5 hover:bg-white/15 flex items-center justify-center text-amber-300"
              >
                {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={handleSecureLogout}
                className="px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:text-rose-300 hover:bg-rose-500/15 rounded-full border border-white/15 flex items-center gap-1 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t('Sign Out', 'लॉगआउट')}</span>
              </button>
            </div>
          </div>

          {/* ROW 2 (HOME TAB ONLY): INTEGRATED SEARCH BAR INSIDE SAME NAVY HEADER */}
          {effectiveSubTab === 'home' && (
            <div className="space-y-3 pt-0.5">
              {/* Integrated Rounded Search Bar Inside Unified Navy Header */}
              {appConfig.showGlobalSearchBar !== false && (
                <div className="relative z-20">
                  <div className="relative flex items-center bg-white dark:bg-slate-900 rounded-full border-2 border-amber-300/85 dark:border-amber-500/50 focus-within:border-amber-400 shadow-sm transition-all">
                    <Search className="w-4 h-4 text-slate-600 dark:text-slate-400 ml-3.5 shrink-0" />
                    <input
                      type="text"
                      value={searchQuery}
                      onFocus={() => setIsSearchFocused(true)}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setIsSearchFocused(true);
                      }}
                      placeholder={
                        canShowCibil
                          ? showPartners
                            ? t(
                                'Search loan, bank (Axis / Muthoot), File ID or CIBIL',
                                'लोन, बैंक (Axis / Muthoot), फाइल नंबर या CIBIL खोजें'
                              )
                            : t(
                                'Search loan, product, File ID or CIBIL',
                                'लोन, प्रोडक्ट, फाइल नंबर या CIBIL खोजें'
                              )
                          : showPartners
                          ? t(
                              'Search loan, bank (Axis / Muthoot) or File ID',
                              'लोन, बैंक (Axis / Muthoot) या फाइल नंबर खोजें'
                            )
                          : t(
                              'Search loan, product or File ID',
                              'लोन, प्रोडक्ट या फाइल नंबर खोजें'
                            )
                      }
                      className="w-full min-h-[42px] sm:min-h-[44px] px-2.5 py-1.5 bg-transparent text-base sm:text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
                    />
                    <div className="flex items-center gap-0.5 mr-1 shrink-0">
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setVoiceError(null);
                          }}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 rounded-full"
                          aria-label="Clear search"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleVoiceSearchToggle}
                        disabled={isVoiceTranscribing}
                        className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full transition-all ${
                          isVoiceListening
                            ? 'bg-rose-600 text-white animate-pulse shadow-sm'
                            : isVoiceTranscribing
                            ? 'bg-amber-100 text-amber-700'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-amber-100 dark:hover:bg-slate-800 hover:text-amber-700 dark:hover:text-amber-400'
                        }`}
                        aria-label={isVoiceListening ? 'Stop voice search' : 'Start voice search'}
                        title={isVoiceListening ? t('Stop Voice Search', 'वॉइस रोकें') : t('Speak to Search', 'बोलकर खोजें')}
                      >
                        {isVoiceTranscribing ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : isVoiceListening ? (
                          <Square className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Mic className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Voice Listening / Error / Quick Voice Suggestion Card */}
                  {(isVoiceListening || isVoiceTranscribing || voiceStatusMsg || voiceError || (isSearchFocused && !searchQuery)) && (
                    <div className="mt-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl border border-amber-300 dark:border-amber-500/50 shadow-xl p-3 space-y-2 text-xs">
                      {(isVoiceListening || isVoiceTranscribing || voiceStatusMsg) && (
                        <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                isVoiceListening ? 'bg-rose-500 animate-ping' : 'bg-amber-500 animate-pulse'
                              }`}
                            />
                            <span className="font-bold text-slate-900 dark:text-amber-100 truncate">
                              {voiceStatusMsg}
                            </span>
                          </div>
                          {isVoiceListening && (
                            <button
                              type="button"
                              onClick={handleVoiceSearchToggle}
                              className="px-2.5 py-1 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] shrink-0"
                            >
                              {t('Stop', 'रोकें')}
                            </button>
                          )}
                        </div>
                      )}

                      {voiceError && (
                        <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 font-semibold flex items-start justify-between gap-2">
                          <span>{voiceError}</span>
                          <button
                            type="button"
                            onClick={() => setVoiceError(null)}
                            className="text-rose-600 dark:text-rose-300 font-bold shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          {t('Try speaking or tap a quick search:', 'बोलें या नीचे से चुनें:')}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setIsSearchFocused(false);
                            setVoiceError(null);
                            setVoiceStatusMsg(null);
                          }}
                          className="text-[11px] font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white"
                        >
                          {t('Close', 'बंद')}
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {[
                          'Instant Cash',
                          'Personal Loan',
                          ...(showPartners ? ['Axis Bank', 'Muthoot'] : []),
                          ...(canShowCibil ? ['CIBIL'] : []),
                          'Business Loan',
                        ].map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => {
                              setSearchQuery(chip);
                              setIsSearchFocused(true);
                              setVoiceError(null);
                            }}
                            className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-800 dark:text-slate-200 transition-colors"
                          >
                            {chip}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Live Search Dropdown Results */}
                  {searchResults && isSearchFocused && (
                    <div className="mt-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl border border-amber-300 dark:border-amber-500/50 shadow-2xl p-4 space-y-3 text-xs">
                      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                        <strong className="text-slate-800 dark:text-slate-100">
                          Search results for "{searchQuery}"
                        </strong>
                        <button
                          type="button"
                          onClick={() => setIsSearchFocused(false)}
                          className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-semibold"
                        >
                          Close
                        </button>
                      </div>

                      {searchResults.matchedApps.length === 0 &&
                      searchResults.matchedProducts.length === 0 &&
                      searchResults.matchedPartners.length === 0 &&
                      searchResults.quickTools.length === 0 ? (
                        <p className="text-slate-500 dark:text-slate-400 py-2">
                          {showPartners
                            ? 'No exact match found. Try "Personal", "Instant Cash", "Muthoot", or "CIBIL".'
                            : 'No exact match found. Try "Personal", "Instant Cash", or "Business Loan".'}
                        </p>
                      ) : (
                        <div className="space-y-2 max-h-[300px] overflow-y-auto">
                          {searchResults.matchedApps.map((app) => (
                            <button
                              key={app.id}
                              type="button"
                              onClick={() => {
                                setIsSearchFocused(false);
                                openStatusTracker(app.id);
                              }}
                              className="w-full p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/40 border border-amber-200 dark:border-amber-800/60 flex items-center justify-between gap-2 text-left"
                            >
                              <div className="min-w-0">
                                <strong className="font-mono text-slate-900 dark:text-slate-100 block">
                                  {app.id} · {app.loanRequest.loanType}
                                </strong>
                                <span className="text-[11px] text-slate-600 dark:text-slate-300 block truncate">
                                  {app.customer.fullName} · {showPartners ? `${app.assignedPartner} · ` : ''}{app.status.replace('_', ' ')}
                                </span>
                              </div>
                              <span className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black text-[11px] shrink-0">
                                Track →
                              </span>
                            </button>
                          ))}

                          {searchResults.matchedProducts.map((prod) => (
                            <button
                              key={prod.id}
                              type="button"
                              onClick={() => {
                                setIsSearchFocused(false);
                                onApplyProduct(prod.loanType, Math.min(prod.maxAmountNumeric, client.preApprovedLimit || 500000), showPartners ? prod.defaultPartner : 'Best Match');
                              }}
                              className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-left"
                            >
                              <div>
                                <strong className="text-slate-900 dark:text-slate-100 block">{prod.title}</strong>
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Up to {prod.maxAmountDisplay}{showPartners ? ` · ${prod.defaultPartner}` : ''}
                                </span>
                              </div>
                              <span className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black text-[11px] shrink-0">
                                Apply →
                              </span>
                            </button>
                          ))}

                          {searchResults.matchedPartners.map((partner) => (
                            <button
                              key={partner.id}
                              type="button"
                              onClick={() => {
                                setIsSearchFocused(false);
                                onApplyProduct('Personal Loan', Math.min(client.preApprovedLimit, 500000), partner.name);
                              }}
                              className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-left"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <PartnerLogo partner={partner.name} size="sm" variant="icon" />
                                <div className="min-w-0">
                                  <strong className="text-slate-900 dark:text-slate-100 block truncate">{partner.name}</strong>
                                  <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                                    {canShowCibil ? `Min ${partner.minCibil}+ CIBIL · ` : ''}
                                    {partner.interestRange}
                                  </span>
                                </div>
                              </div>
                              <span className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black text-[11px] shrink-0">
                                Apply →
                              </span>
                            </button>
                          ))}

                          {searchResults.quickTools.map((tool) => (
                            <button
                              key={tool.id}
                              type="button"
                              onClick={() => {
                                setIsSearchFocused(false);
                                tool.action();
                              }}
                              className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-left"
                            >
                              <div>
                                <strong className="text-slate-900 dark:text-slate-100 block">{tool.title}</strong>
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">{tool.subtitle}</span>
                              </div>
                              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* MAIN APP VIEWPORT */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-3.5 sm:pt-5">
        <Suspense
          fallback={
            <div className="py-12 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
              Loading module...
            </div>
          }
        >
        {/* ==================== TAB 1: SAMPLE-MATCHED FINTECH HOME ==================== */}
        {effectiveSubTab === 'home' && (() => {
          const displayedPreApprovedCap = Math.max(
            client.preApprovedLimit || 0,
            softEstimatedEligibility
          );
          const heroSlides = [
            {
              image: heroMilestoneHorizon,
              rbiTag: showPartners
                ? showRbi
                  ? t('RBI Regulated NBFC / Bank Partners', 'RBI पंजीकृत बैंक व NBFC पार्टनर्स')
                  : t('Authorized NBFC / Bank Partners', 'अधिकृत बैंक व NBFC पार्टनर्स')
                : showRbi
                ? t('RBI Regulated Lending Network', 'RBI पंजीकृत डिजिटल लेंडिंग नेटवर्क')
                : zeroFee
                ? t('₹0 Zero Processing Fee · Instant Desk', '₹0 प्रोसेसिंग फीस · डायरेक्ट लोन डेस्क')
                : t('Verified Digital Lending Desk', 'भरोसेमंद डिजिटल लोन डेस्क'),
              lead: t('Financial Support', 'हर सपने के लिए'),
              accent: t('for Every Milestone', 'भरोसेमंद वित्तीय साथ'),
              sub: showPartners
                ? t(
                    `${client.kycStatus === 'Verified' || Boolean(client.panNumber) ? 'Pre-Approved' : 'Estimated Limit'} up to ${formatINR(displayedPreApprovedCap)} · ${matchedBanksCount}/${partners.length} Banks`,
                    `${client.kycStatus === 'Verified' || Boolean(client.panNumber) ? 'प्री-अप्रूव्ड सीमा' : 'अनुमानित सीमा'} ${formatINR(displayedPreApprovedCap)} · ${matchedBanksCount}/${partners.length} बैंक`
                  )
                : zeroFee
                ? t(
                    `${client.kycStatus === 'Verified' || Boolean(client.panNumber) ? 'Pre-Approved' : 'Estimated Limit'} up to ${formatINR(displayedPreApprovedCap)} · ₹0 Processing Fee`,
                    `${client.kycStatus === 'Verified' || Boolean(client.panNumber) ? 'प्री-अप्रूव्ड सीमा' : 'अनुमानित सीमा'} ${formatINR(displayedPreApprovedCap)} · ₹0 प्रोसेसिंग फीस`
                  )
                : t(
                    `${client.kycStatus === 'Verified' || Boolean(client.panNumber) ? 'Pre-Approved Limit' : 'Estimated Limit'} up to ${formatINR(displayedPreApprovedCap)} · Direct Desk`,
                    `${client.kycStatus === 'Verified' || Boolean(client.panNumber) ? 'प्री-अप्रूव्ड सीमा' : 'अनुमानित सीमा'} ${formatINR(displayedPreApprovedCap)} तक · डायरेक्ट डेस्क`
                  ),
              caption: showPartners
                ? showRbi
                  ? t(
                      'Zero advance fee guarantee with formal Key Fact Statement (KFS) from every RBI lending partner.',
                      'हर RBI पार्टनर बैंक से पारदर्शी KFS व बिना किसी एडवांस फीस के लोन मंजूरी।'
                    )
                  : t(
                      'Zero advance fee guarantee with formal Key Fact Statement (KFS) from every partner.',
                      'हर पार्टनर बैंक से पारदर्शी KFS व बिना किसी एडवांस फीस के लोन मंजूरी।'
                    )
                : zeroFee
                ? t(
                    '₹0 Zero Processing Fee & zero advance charges with transparent Key Fact Statement.',
                    '₹0 प्रोसेसिंग फीस व बिना किसी एडवांस चार्ज के सीधे बैंक खाते में लोन मंजूरी।'
                  )
                : t(
                    'Zero advance fee guarantee with formal Key Fact Statement (KFS) and direct bank credit.',
                    'पारदर्शी KFS व बिना किसी एडवांस फीस के सीधे बैंक खाते में लोन मंजूरी।'
                  ),
            },
            {
              image: heroInstantSanctionSunrise,
              rbiTag: zeroFee
                ? t('₹0 Processing Fee · 10-Min Approval', '₹0 प्रोसेसिंग फीस · तुरंत मंजूरी')
                : t('100% Digital KYC · 10-Min Approval', '100% डिजिटल KYC · तुरंत मंजूरी'),
              lead: t('Instant Micro &', 'तुरंत ₹10,000 से ₹1 लाख'),
              accent: t('₹10,000 – ₹1,00,000 Cash', 'इंस्टेंट कैश व पर्सनल लोन'),
              sub: t(
                'Instant Cash Loan ₹10K–₹1L · Flexible 3–18 Month EMIs',
                'आसान किस्तें 3–18 माह · बिना CIBIL स्कोर नुकसान'
              ),
              caption: t(
                'Direct NEFT / IMPS transfer to your verified bank account with paperless Aadhaar & PAN e-Sign.',
                'आधार व PAN e-Sign के साथ सीधे आपके बैंक खाते में तुरंत पैसा ट्रांसफर।'
              ),
            },
            {
              image: heroRbiLowInterest,
              rbiTag: showRbi
                ? t('RBI Compliant KFS · Direct Bank Credit', 'RBI मानक KFS · सुरक्षित बैंक क्रेडिट')
                : zeroFee
                ? t('₹0 Zero Processing Fee · Direct Bank Credit', '₹0 प्रोसेसिंग फीस · सीधा बैंक क्रेडिट')
                : t('Transparent KFS · Direct Bank Credit', 'पारदर्शी KFS · सुरक्षित बैंक क्रेडिट'),
              lead: t(`Rates From ${websiteCfg.kfsStandardRoi}% p.a.`, `${websiteCfg.kfsStandardRoi}% ब्याज से`),
              accent: t('Trusted Bank Security', 'भरोसेमंद बैंकिंग सुरक्षा'),
              sub: showPartners
                ? showRbi
                  ? t('8/8 Tier-1 Banks & NBFCs · Transparent Fees', '8 प्रमुख RBI बैंक व NBFC · पूरी तरह पारदर्शी')
                  : t('8/8 Tier-1 Banks & NBFCs · Transparent Fees', '8 प्रमुख बैंक व NBFC · पूरी तरह पारदर्शी')
                : zeroFee
                ? t('₹0 Processing Fee · Direct NEFT Credit', '₹0 प्रोसेसिंग फीस · सीधा बैंक ट्रांसफर')
                : t('Transparent Processing · Direct NEFT Credit', 'पूरी तरह पारदर्शी · सीधा बैंक ट्रांसफर'),
              caption: showPartners
                ? t(
                    'Compare Axis Bank, Aditya Birla Capital, Bajaj Finserv, Piramal & Muthoot offers cleanly.',
                    'Axis Bank, Aditya Birla, Bajaj Finserv व Muthoot के ऑफर्स की सीधी तुलना करें।'
                  )
                : t(
                    'Paperless digital sanction with transparent Key Fact Statement and direct account disbursal.',
                    'पारदर्शी Key Fact Statement और पेपरलेस डिजिटल प्रक्रिया के साथ सीधा बैंक क्रेडिट।'
                  ),
            },
          ];
          const activeHeroSlide = heroSlides[heroSlideIdx] || heroSlides[0];

          const enabledProducts = appConfig.loanProducts.filter((p) => p.isEnabled);
          const filteredProducts = enabledProducts.filter((prod) => {
            if (productFilter === 'unsecured') {
              return (
                prod.iconType === 'personal' ||
                prod.iconType === 'instant_cash' ||
                prod.iconType === 'business' ||
                prod.iconType === 'credit_card'
              );
            }
            if (productFilter === 'secured') {
              return (
                prod.iconType === 'mutual_fund' ||
                prod.iconType === 'two_wheeler' ||
                prod.iconType === 'property'
              );
            }
            return true;
          });

          return (
          <div className="space-y-4">
            {quickEligSuccess && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2.5 text-xs font-bold text-emerald-900 dark:text-emerald-300">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{quickEligSuccess}</span>
              </div>
            )}

            {/* 1. CONTINUOUS VIDEO-LIKE HORIZONTAL MARQUEE OF ALL RBI LENDING PARTNERS (DIRECTLY BELOW SEARCH BAR) */}
            {showPartners && (
            <div className="rounded-2xl bg-gradient-to-r from-[#07142B] via-[#0B2042] to-[#07142B] text-white border border-amber-400/35 shadow-sm py-2.5 overflow-hidden">
              <div className="px-3.5 pb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Landmark className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="text-[11px] font-extrabold tracking-wide text-amber-200 uppercase truncate">
                    {showRbi
                      ? t('Official RBI Lending Partners', 'अधिकृत RBI लेंडिंग पार्टनर्स')
                      : t('Official Lending Partners', 'अधिकृत लेंडिंग पार्टनर्स')}
                  </span>
                </div>
                <span className="text-[10px] font-bold text-emerald-300 shrink-0">
                  {t(`${partners.length} Active Banks & NBFCs`, `${partners.length} सक्रिय बैंक व NBFC`)}
                </span>
              </div>

              <div className="udaan-marquee-wrap relative overflow-hidden">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-7 bg-gradient-to-r from-[#07142B] to-transparent z-10"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-[#07142B] to-transparent z-10"
                />

                <div className="udaan-marquee-track gap-2.5 px-2">
                  {[...partners, ...partners].map((partner, idx) => (
                    <button
                      key={`${partner.id}-mq-${idx}`}
                      type="button"
                      onClick={() =>
                        onApplyProduct(
                          'Personal Loan',
                          Math.min(client.preApprovedLimit || 300000, 500000),
                          partner.name
                        )
                      }
                      className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-amber-400/20 border border-white/15 hover:border-amber-400/60 transition-colors shrink-0 text-left"
                    >
                      <PartnerLogo partner={partner.name} size="sm" variant="icon" />
                      <div className="leading-tight whitespace-nowrap">
                        <strong className="text-[11px] sm:text-xs font-extrabold text-white block">
                          {partner.name}
                        </strong>
                        <span className="text-[9.5px] font-mono font-semibold text-amber-300 block">
                          {partner.interestRange}
                          {canShowCibil ? ` · CIBIL ${partner.minCibil}+` : showRbi ? ' · RBI Partner' : ' · Partner'}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            )}

            {/* 2. SLIM YELLOW-GOLDEN CHECK ELIGIBILITY STRIP WITH RBI TAG (EXPANDS FULL DETAILS + 3 PHOTOS ON VIEW ALL) */}
            {!showEligibilityPhotoBanner ? (
              <div className="rounded-2xl bg-gradient-to-r from-[#FFFDF2] via-[#FEF3C7] to-[#FDE68A] dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/50 border border-amber-400/90 dark:border-amber-500/45 shadow-2xs px-3 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openEligibilityFlow()}
                  className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                >
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#07142B] text-amber-300 border border-amber-400/60 flex items-center justify-center shrink-0 shadow-2xs">
                    <Landmark className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <strong className="text-xs sm:text-sm font-black text-slate-950 dark:text-white tracking-tight leading-none">
                        {t('Check Eligibility', 'पात्रता जांचें')}
                      </strong>
                      {showRbi && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#07142B] text-amber-300 border border-amber-400/60 text-[9px] font-black tracking-wide leading-none">
                          RBI
                        </span>
                      )}
                      {zeroFee && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-700 text-white text-[9px] font-black tracking-wide leading-none">
                          ₹0 FEE
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] sm:text-[11px] font-bold text-amber-950/85 dark:text-amber-200/85 block truncate mt-0.5">
                      {showPartners
                        ? t(
                            `Up to ${formatINR(displayedPreApprovedCap)} · ${matchedBanksCount}/${partners.length} Banks`,
                            `${formatINR(displayedPreApprovedCap)} तक · ${matchedBanksCount}/${partners.length} बैंक`
                          )
                        : zeroFee
                        ? t(
                            `Up to ${formatINR(displayedPreApprovedCap)} · ₹0 Processing Fee`,
                            `${formatINR(displayedPreApprovedCap)} तक · ₹0 प्रोसेसिंग फीस`
                          )
                        : t(
                            `Up to ${formatINR(displayedPreApprovedCap)} · ${client.kycStatus === 'Verified' || Boolean(client.panNumber) ? 'Pre-Approved Limit' : 'Estimated Limit'}`,
                            `${formatINR(displayedPreApprovedCap)} तक · ${client.kycStatus === 'Verified' || Boolean(client.panNumber) ? 'प्री-अप्रूव्ड लिमिट' : 'अनुमानित सीमा'}`
                          )}
                    </span>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEligibilityFlow()}
                    className="min-h-[34px] sm:min-h-[36px] px-3 sm:px-3.5 py-1.5 rounded-full bg-gradient-to-r from-[#FBBF24] to-[#F59E0B] hover:from-[#F59E0B] hover:to-[#D97706] text-slate-950 font-black text-[11px] sm:text-xs inline-flex items-center gap-1 border border-amber-600/30 shadow-2xs active:scale-[0.98] transition-all whitespace-nowrap"
                  >
                    <span>{t('Check →', 'जांचें →')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEligibilityPhotoBanner(true)}
                    className="min-h-[34px] sm:min-h-[36px] px-2.5 py-1.5 rounded-full bg-white/95 dark:bg-slate-800 hover:bg-white text-slate-900 dark:text-amber-300 border border-amber-400/80 font-extrabold text-[10px] sm:text-[11px] inline-flex items-center gap-0.5 whitespace-nowrap transition-colors"
                  >
                    <span>{t('View All', 'पूरा देखें')}</span>
                    <ChevronDown className="w-3 h-3 shrink-0" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative rounded-3xl overflow-hidden bg-[#07142B] text-white border border-amber-400/35 shadow-md min-h-[205px] sm:min-h-[232px] flex flex-col justify-between">
                <img
                  src={activeHeroSlide.image}
                  alt={activeHeroSlide.lead}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover object-right opacity-95 select-none pointer-events-none transition-opacity duration-500"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-r from-[#07142B] via-[#091A36]/90 to-[#091A36]/25"
                />

                {/* Top Row Inside Hero: Institutional RBI Regulated Tag + Hide / Gallery Buttons */}
                <div className="relative z-10 px-4 sm:px-6 pt-3.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/50 text-emerald-200 text-[10px] sm:text-[11px] font-bold tracking-wide backdrop-blur-xs">
                    <Landmark className="w-3 h-3 text-emerald-400 shrink-0" />
                    <span>{activeHeroSlide.rbiTag}</span>
                  </span>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsHeroGalleryOpen(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#07142B]/80 hover:bg-amber-400 text-amber-200 hover:text-slate-950 border border-amber-400/45 text-[10px] sm:text-[11px] font-bold transition-colors backdrop-blur-xs"
                    >
                      <Eye className="w-3 h-3 shrink-0" />
                      <span>{t('All (3)', 'सभी (3)')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowEligibilityPhotoBanner(false);
                        setIsQuickEligOpen(false);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/25 text-[10px] sm:text-[11px] font-bold transition-colors backdrop-blur-xs"
                    >
                      <span>{t('Hide', 'छुपाएं')}</span>
                      <ChevronUp className="w-3 h-3 shrink-0" />
                    </button>
                  </div>
                </div>

                <div className="relative z-10 p-4 sm:p-6 pt-2 flex flex-col justify-between gap-3 max-w-xl">
                  <div className="space-y-1">
                    <h1 className="text-xl sm:text-2xl font-black tracking-tight leading-tight text-white text-balance">
                      {activeHeroSlide.lead}{' '}
                      <span className="text-amber-400 italic block sm:inline">
                        {activeHeroSlide.accent}
                      </span>
                    </h1>
                    <p className="text-[11px] sm:text-xs font-mono text-amber-200/95">
                      {activeHeroSlide.sub}
                    </p>
                  </div>

                  {/* 3 Real Working Quick Highlights */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] sm:text-xs">
                    <button
                      type="button"
                      onClick={() => openEligibilityFlow()}
                      className="flex items-center gap-1.5 text-slate-100 hover:text-amber-300 font-semibold transition-colors"
                    >
                      <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{t('Quick Approval', 'त्वरित मंजूरी')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={openCibilTools}
                      className="flex items-center gap-1.5 text-slate-100 hover:text-amber-300 font-semibold transition-colors"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{t('Low Interest', 'कम ब्याज दर')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openStatusTracker()}
                      className="flex items-center gap-1.5 text-slate-100 hover:text-amber-300 font-semibold transition-colors"
                    >
                      <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{t('Trusted & Secure', 'भरोसेमंद व सुरक्षित')}</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEligibilityFlow()}
                        className="min-h-[40px] px-4 sm:px-5 py-2 rounded-full bg-gradient-to-r from-[#FDE047] via-[#FBBF24] to-[#F59E0B] hover:from-[#FBBF24] hover:to-[#D97706] text-slate-950 font-black text-xs sm:text-sm inline-flex items-center gap-1.5 shadow-md active:scale-[0.98] transition-all whitespace-nowrap"
                      >
                        <span>{t('Check Eligibility →', 'पात्रता जांचें →')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickEligError(null);
                          setIsQuickEligOpen((prev) => !prev);
                        }}
                        className="min-h-[40px] px-3 py-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white font-bold text-[11px] inline-flex items-center gap-1 whitespace-nowrap backdrop-blur-xs"
                      >
                        <span>{isQuickEligOpen ? t('Hide PAN', 'बंद करें') : t('Quick PAN', 'PAN जांच')}</span>
                        {isQuickEligOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    {/* Interactive Prev / 3-Dot / Next Slide Switcher */}
                    <div className="flex items-center gap-1 bg-[#07142B]/80 backdrop-blur-xs px-1.5 py-1 rounded-full border border-white/15">
                      <button
                        type="button"
                        aria-label="Previous slide"
                        onClick={() => setHeroSlideIdx((prev) => (prev + 2) % 3)}
                        className="w-6 h-6 rounded-full hover:bg-white/15 flex items-center justify-center text-slate-200"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      {[0, 1, 2].map((dotIdx) => (
                        <button
                          key={dotIdx}
                          type="button"
                          aria-label={`Milestone slide ${dotIdx + 1}`}
                          onClick={() => setHeroSlideIdx(dotIdx)}
                          className={`h-2 rounded-full transition-all ${
                            heroSlideIdx === dotIdx
                              ? 'w-5 bg-amber-400'
                              : 'w-2 bg-white/40 hover:bg-amber-300/80'
                          }`}
                        />
                      ))}
                      <button
                        type="button"
                        aria-label="Next slide"
                        onClick={() => setHeroSlideIdx((prev) => (prev + 1) % 3)}
                        className="w-6 h-6 rounded-full hover:bg-white/15 flex items-center justify-center text-slate-200"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* NEW USER GUIDED 3-STEP ONBOARDING CHECKLIST (ADMIN-CONTROLLED) */}
            {appConfig.showNewUserGuideChecklist !== false &&
              (clientApps.length === 0 ||
                !client.panNumber ||
                !client.city?.trim() ||
                client.profileCompleted === false) &&
              (() => {
                const step1Done = Boolean(client.panNumber && client.city?.trim() && client.profileCompleted !== false);
                const kycSlotsCheck = buildRequiredKycChecklist(client, clientApps[0]);
                const kycUploadedCount = kycSlotsCheck.filter(
                  (s) => s.status === 'Pending Review' || s.status === 'Verified'
                ).length;
                const step2Done = kycUploadedCount === kycSlotsCheck.length && kycSlotsCheck.length > 0;
                const step3Done = clientApps.length > 0;
                const completedStepCount = [step1Done, step2Done, step3Done].filter(Boolean).length;

                return (
                  <div className="rounded-2xl border border-amber-300 dark:border-amber-600/50 bg-gradient-to-br from-[#FFFDF6] via-white to-[#FFF4D6] dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/25 p-4 space-y-3 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-xs sm:text-sm font-black text-slate-950 dark:text-white block">
                          {t(
                            'Quick 3-Step Loan Guide — Easy Start for New Users',
                            'नए ग्राहक के लिए आसान 3-स्टेप गाइड — बिना कन्फ्यूजन लोन पाएं'
                          )}
                        </strong>
                        <span className="text-[11px] text-slate-600 dark:text-slate-300">
                          {t(
                            'Tap any step below to finish your profile, upload documents, and apply.',
                            'नीचे किसी भी स्टेप पर टैप करके प्रोफाइल पूरा करें, दस्तावेज़ अपलोड करें और लोन अप्लाई करें।'
                          )}
                        </span>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 font-mono font-black text-[11px] shrink-0 whitespace-nowrap tabular-nums">
                        {completedStepCount}/3 {t('Done', 'पूर्ण')}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      <button
                        type="button"
                        onClick={() => openProfileTab('account', true)}
                        className={`min-h-[56px] p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                          step1Done
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-700'
                            : 'bg-white dark:bg-slate-800/80 border-amber-300 dark:border-amber-600/60 hover:border-amber-500'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 block">
                            {t('Step 1 · Profile & PAN', 'स्टेप 1 · प्रोफाइल व PAN')}
                          </span>
                          <strong className="text-xs font-extrabold text-slate-900 dark:text-white block truncate">
                            {step1Done
                              ? t('PAN & City Saved ✓', 'PAN व शहर सेव ✓')
                              : t('Add PAN, City & Work →', 'PAN, शहर व काम लिखें →')}
                          </strong>
                        </div>
                        <ChevronRight className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      </button>

                      <button
                        type="button"
                        onClick={() => openProfileTab('kyc_wizard')}
                        className={`min-h-[56px] p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                          step2Done
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-700'
                            : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 block">
                            {t('Step 2 · Upload KYC', 'स्टेप 2 · दस्तावेज़ अपलोड')}
                          </span>
                          <strong className="text-xs font-extrabold text-slate-900 dark:text-white block truncate">
                            {step2Done
                              ? t('All Docs Uploaded ✓', 'सभी दस्तावेज़ अपलोड ✓')
                              : t(
                                  `Upload Docs (${kycUploadedCount}/${kycSlotsCheck.length}) →`,
                                  `दस्तावेज़ अपलोड (${kycUploadedCount}/${kycSlotsCheck.length}) →`
                                )}
                          </strong>
                        </div>
                        <ChevronRight className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onApplyProduct(
                            'Personal Loan',
                            Math.min(client.preApprovedLimit || 300000, 500000),
                            showPartners ? client.preferredPartner : 'Best Match'
                          )
                        }
                        className={`min-h-[56px] p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                          step3Done
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-700'
                            : 'bg-gradient-to-r from-amber-300 to-amber-400 text-slate-950 border-amber-500/50 hover:brightness-105'
                        }`}
                      >
                        <div className="min-w-0">
                          <span
                            className={`text-[10px] font-black uppercase tracking-wider block ${
                              step3Done ? 'text-emerald-800 dark:text-emerald-300' : 'text-slate-900'
                            }`}
                          >
                            {t('Step 3 · Loan Request', 'स्टेप 3 · लोन आवेदन')}
                          </span>
                          <strong className={`text-xs font-black block truncate ${step3Done ? 'text-slate-900 dark:text-white' : 'text-slate-950'}`}>
                            {step3Done
                              ? t(`${clientApps.length} Loan Submitted ✓`, `${clientApps.length} आवेदन सबमिट ✓`)
                              : t('Apply in 2 Minutes →', '2 मिनट में अप्लाई करें →')}
                          </strong>
                        </div>
                        <ChevronRight className={`w-4 h-4 shrink-0 ${step3Done ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-950'}`} />
                      </button>
                    </div>
                  </div>
                );
              })()}

            {/* RBI ANTI-FRAUD GPS VERIFICATION SHIELD */}
            {appConfig.showGpsCardOnHome !== false &&
              (() => {
              const gpsOk =
                Boolean(client.gpsVerifiedAt) && client.gpsStatus !== 'Re-verify Requested';
              const stepsDone = gpsOk ? 1 : 0;
              const needsAttention = !gpsOk || client.gpsStatus === 'Re-verify Requested';

              return (
                <div
                  className={`rounded-2xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
                    needsAttention
                      ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700/70'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <strong className="text-slate-900 dark:text-white font-extrabold block truncate">
                        {showRbi
                          ? t('RBI Live GPS Verification', 'RBI लाइव GPS सत्यापन')
                          : t('Anti-Fraud Live GPS Verification', 'लाइव GPS सुरक्षा सत्यापन')}{' '}
                        · {stepsDone}/1
                      </strong>
                      <span className="text-[11px] text-slate-600 dark:text-slate-300 block truncate">
                        GPS{' '}
                        {client.gpsStatus === 'Verified'
                          ? 'Locked ✓'
                          : gpsOk
                          ? `${client.gpsVerifiedCity || 'Verified'} ✓`
                          : 'Pending'}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsVerificationGateOpen(true)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl font-bold text-xs ${
                        needsAttention
                          ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {needsAttention
                        ? t('Verify GPS →', 'GPS सत्यापित करें →')
                        : t('GPS Status', 'GPS स्टेटस')}
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* DIRECT HOME KYC DOCUMENTS QUICK UPLOAD CARD (ZERO-CONFUSION) */}
            {appConfig.showKycDocumentWizard !== false &&
              (() => {
                const kycSlots = buildRequiredKycChecklist(client, clientApps[0]);
                const completedSlots = kycSlots.filter(
                  (s) => s.status === 'Pending Review' || s.status === 'Verified'
                ).length;
                const reuploadCount = kycSlots.filter(
                  (s) => s.status === 'Re-upload Requested'
                ).length;
                const pendingCount = kycSlots.length - completedSlots;
                const allKycDone = pendingCount === 0;

                return (
                  <div
                    className={`rounded-2xl border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-2xs ${
                      reuploadCount > 0
                        ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-300 dark:border-rose-800'
                        : allKycDone
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800'
                        : 'bg-gradient-to-r from-amber-50 via-white to-amber-50/70 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/25 border-amber-300/90 dark:border-amber-700/60'
                    }`}
                  >
                    <div className="min-w-0 space-y-2">
                      <div className="flex items-start gap-2.5">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            reuploadCount > 0
                              ? 'bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300'
                              : allKycDone
                              ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          <FileText className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <strong className="text-slate-900 dark:text-white font-extrabold block">
                            {reuploadCount > 0
                              ? t(
                                  `Re-upload Needed (${reuploadCount} Doc) · KYC Documents`,
                                  `कृपया ${reuploadCount} दस्तावेज़ दोबारा अपलोड करें`
                                )
                              : allKycDone
                              ? t(
                                  `All KYC Docs Uploaded (${completedSlots}/${kycSlots.length}) ✓`,
                                  `सभी KYC दस्तावेज़ अपलोड हो चुके हैं (${completedSlots}/${kycSlots.length}) ✓`
                                )
                              : t(
                                  `Upload KYC Docs (${completedSlots}/${kycSlots.length}) — PAN, Aadhaar Front/Back, Selfie & Bank`,
                                  `KYC दस्तावेज़ अपलोड करें (${completedSlots}/${kycSlots.length}) — PAN, आधार आगे/पीछे, सेल्फी व बैंक`
                                )}
                          </strong>
                          <span className="text-[11px] text-slate-600 dark:text-slate-300 block mt-0.5">
                            {allKycDone
                              ? t(
                                  'Tap to view or replace any uploaded document anytime.',
                                  'अपने अपलोड दस्तावेज़ देखने या बदलने के लिए टैप करें।'
                                )
                              : t(
                                  'Tap button to upload each document in its separate labelled box.',
                                  'हर दस्तावेज़ के लिए अलग साफ़ बॉक्स बना है — बटन दबाकर 1 टैप में अपलोड करें।'
                                )}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 pl-11 sm:pl-0">
                        {kycSlots.map((slot) => {
                          const ok = slot.status === 'Pending Review' || slot.status === 'Verified';
                          const warn = slot.status === 'Re-upload Requested';
                          const shortTitle =
                            slot.key === 'pan'
                              ? 'PAN'
                              : slot.key === 'aadhaar_front'
                              ? t('Aadhaar Front', 'आधार आगे')
                              : slot.key === 'aadhaar_back'
                              ? t('Aadhaar Back', 'आधार पीछे')
                              : slot.isSelfieStep
                              ? t('Selfie', 'सेल्फी')
                              : slot.category === 'Banking'
                              ? t('Bank Stmt', 'बैंक')
                              : t('Income', 'सैलरी/ITR');
                          return (
                            <span
                              key={slot.key}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                slot.status === 'Verified'
                                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                                  : ok
                                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                                  : warn
                                  ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {shortTitle} {slot.status === 'Verified' ? '✓✓' : ok ? '✓' : warn ? '!' : '·'}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openProfileTab('kyc_wizard')}
                      className={`min-h-[40px] px-4 py-2 rounded-xl font-extrabold text-xs shrink-0 transition-colors ${
                        allKycDone
                          ? 'bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50'
                          : 'bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 hover:bg-slate-800'
                      }`}
                    >
                      {allKycDone
                        ? t('View Docs →', 'दस्तावेज़ देखें →')
                        : t('Upload Docs Now →', 'दस्तावेज़ अपलोड करें →')}
                    </button>
                  </div>
                );
              })()}

            {/* PROMINENT ₹999 COMPANY QR PAYMENT BANNER (UNLOCKED BY ADMIN OR GLOBAL PRE-APPROVAL) */}
            {(() => {
              const feeTargetApp = clientApps.find(
                (a) =>
                  a.status !== 'rejected' &&
                  a.status !== 'disbursed' &&
                  a.disbursalChecklist?.docFeeStatus !== 'Verified Paid' &&
                  (a.disbursalChecklist?.docFeeEnabledByAdmin === true ||
                    appConfig.enableDocFeePaymentPage === true)
              );
              if (!feeTargetApp) return null;
              const feeAmt =
                feeTargetApp.disbursalChecklist?.docFeeAmount ??
                appConfig.documentationFeeAmount ??
                999;
              const feeStatus = feeTargetApp.disbursalChecklist?.docFeeStatus || 'Pending Payment';
              const isUnderReview = feeStatus === 'Under Verification';
              return (
                <div
                  className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-sm ${
                    isUnderReview
                      ? 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-300 dark:border-amber-700/70'
                      : 'bg-gradient-to-r from-[#07142B] via-[#0B1E3D] to-[#13294B] text-white border-amber-400/70'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider ${
                          isUnderReview
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-amber-400 text-slate-950'
                        }`}
                      >
                        {isUnderReview
                          ? t('Payment Under Review', 'भुगतान जांच में है')
                          : t(`Action Ready · ₹${feeAmt} QR Fee`, `भुगतान तैयार · ₹${feeAmt} QR फीस`)}
                      </span>
                      <span
                        className={`text-[11px] font-mono ${
                          isUnderReview ? 'text-amber-900 dark:text-amber-200' : 'text-amber-300'
                        }`}
                      >
                        App #{feeTargetApp.id}
                      </span>
                    </div>
                    <strong
                      className={`text-sm sm:text-base font-black block ${
                        isUnderReview ? 'text-slate-900 dark:text-white' : 'text-white'
                      }`}
                    >
                      {isUnderReview
                        ? t(
                            `₹${feeAmt} Payment Submitted — Awaiting Admin Approval`,
                            `₹${feeAmt} भुगतान सबमिट हो गया है — एडमिन वेरिफिकेशन बाकी`
                          )
                        : t(
                            `Pay ₹${feeAmt} Documentation Fee on Official Company QR`,
                            `₹${feeAmt} डॉक्यूमेंटेशन फीस ऑफिशियल कंपनी QR पर जमा करें`
                          )}
                    </strong>
                    <p
                      className={`text-xs leading-relaxed ${
                        isUnderReview ? 'text-slate-600 dark:text-slate-300' : 'text-slate-300'
                      }`}
                    >
                      {isUnderReview
                        ? t(
                            `Reference ${feeTargetApp.disbursalChecklist?.docFeeUtr || 'Attached'} received. You can update UTR or upload payment screenshot if needed.`,
                            `रेफरेंस ${feeTargetApp.disbursalChecklist?.docFeeUtr || 'प्राप्त'} मिला। जरूरत हो तो स्क्रीनशॉट दोबारा अपलोड करें।`
                          )
                        : t(
                            'Scan QR, save QR to PhonePe/GPay/Paytm gallery, or upload payment screenshot in 30 seconds.',
                            'QR स्कैन करें, गैलरी में सेव करके PhonePe/GPay/Paytm से पे करें या स्क्रीनशॉट अपलोड करें।'
                          )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openProfileTab('disbursal_desk')}
                    className={`min-h-[44px] px-4 py-2.5 rounded-xl font-black text-xs shrink-0 inline-flex items-center justify-center gap-2 transition-colors ${
                      isUnderReview
                        ? 'bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 hover:bg-slate-800'
                        : 'bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-400 hover:from-amber-400 hover:to-yellow-500 text-slate-950 shadow-md'
                    }`}
                  >
                    <QrCode className="w-4 h-4 shrink-0" />
                    <span>
                      {isUnderReview
                        ? t('View Receipt & Status →', 'रसीद व स्टेटस देखें →')
                        : t(`Pay ₹${feeAmt} Now →`, `अभी ₹${feeAmt} भरें →`)}
                    </span>
                  </button>
                </div>
              );
            })()}

            {/* INLINE QUICK PAN ELIGIBILITY FORM (OPENED ONLY WHEN USER CLICKS QUICK PAN) */}
            {isQuickEligOpen && (
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-amber-300/90 dark:border-amber-500/40 shadow-sm overflow-hidden">
                <form
                  onSubmit={handleQuickEligibilitySubmit}
                  className="p-4 sm:p-6 space-y-3.5 text-xs"
                >
                  {quickEligError && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 font-bold text-rose-800 dark:text-rose-300">
                      {quickEligError}
                    </div>
                  )}

                  {isKycProfileLocked && (
                    <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 font-bold flex items-center gap-2">
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>
                        {t(
                          'Profile KYC (PAN, Income, Employment & City) Verified & Locked by Admin.',
                          'आपकी प्रोफाइल KYC (PAN, आय, रोजगार और शहर) एडमिन द्वारा सत्यापित व लॉक है।'
                        )}
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                        {t('PAN Card Number *', 'PAN कार्ड नंबर *')}
                      </label>
                      <input
                        type="text"
                        maxLength={10}
                        required
                        disabled={isKycProfileLocked}
                        value={quickPan}
                        onChange={(e) => setQuickPan(e.target.value.toUpperCase())}
                        placeholder="ABCDE1234F"
                        className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-800 border border-amber-300/90 dark:border-slate-700 rounded-xl font-mono font-bold text-base sm:text-sm text-slate-950 dark:text-white uppercase focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                        {t('Monthly Net Income (₹) *', 'मासिक इन-हैंड आय (₹) *')}
                      </label>
                      <input
                        type="number"
                        min={10000}
                        step={5000}
                        required
                        disabled={isKycProfileLocked}
                        value={quickIncome}
                        onChange={(e) => {
                          const val = Math.max(10000, Number(e.target.value) || 15000);
                          setQuickIncome(val);
                          setSoftMonthlyIncome(val);
                        }}
                        className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-800 border border-amber-300/90 dark:border-slate-700 rounded-xl font-mono font-bold text-base sm:text-sm text-slate-950 dark:text-white focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                        {t('Required Loan Amount (₹) *', 'लोन राशि चुनें (₹) *')}
                      </label>
                      <input
                        type="number"
                        min={10000}
                        max={3500000}
                        step={10000}
                        required
                        value={quickAmount}
                        onChange={(e) => setQuickAmount(Math.max(10000, Number(e.target.value) || 50000))}
                        className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-800 border border-amber-300/90 dark:border-slate-700 rounded-xl font-mono font-bold text-base sm:text-sm text-slate-950 dark:text-white focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                        {t('Employment Type', 'रोजगार का प्रकार')}
                      </label>
                      <select
                        disabled={isKycProfileLocked}
                        value={quickEmployment}
                        onChange={(e) =>
                          setQuickEmployment(e.target.value as RegisteredClient['employmentType'])
                        }
                        className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-800 border border-amber-300/90 dark:border-slate-700 rounded-xl font-semibold text-base sm:text-sm text-slate-950 dark:text-white focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <option value="Salaried">Salaried</option>
                        <option value="Self Employed Professional">Self Employed Professional</option>
                        <option value="Business Owner / MSME">Business Owner / MSME</option>
                      </select>
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                        {t('City *', 'शहर *')}
                      </label>
                      <input
                        type="text"
                        required
                        disabled={isKycProfileLocked}
                        value={quickCity}
                        onChange={(e) => setQuickCity(e.target.value)}
                        placeholder="Mumbai"
                        className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-800 border border-amber-300/90 dark:border-slate-700 rounded-xl font-semibold text-base sm:text-sm text-slate-950 dark:text-white focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                      />
                    </div>

                    {showPartners && (
                      <div>
                        <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          {showRbi
                            ? t('Preferred RBI Partner', 'पसंदीदा बैंक')
                            : t('Preferred Partner Desk', 'पसंदीदा बैंक')}
                        </label>
                        <select
                          value={quickPartner}
                          onChange={(e) =>
                            setQuickPartner(e.target.value as LendingPartnerName | 'Best Match')
                          }
                          className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-800 border border-amber-300/90 dark:border-slate-700 rounded-xl font-semibold text-base sm:text-sm text-slate-950 dark:text-white focus:outline-none focus:border-amber-500"
                        >
                          <option value="Best Match">Best Match (Auto-Route Top Approval)</option>
                          {partners.map((p) => (
                            <option key={p.id} value={p.name}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => openEligibilityFlow(canShowCibil ? 'cibil' : 'bank_selection')}
                      className="text-left font-bold text-amber-900 dark:text-amber-400 hover:underline"
                    >
                      {canShowCibil
                        ? t('View Full 3-Step KYC & CIBIL Breakdown →', 'विस्तृत KYC व CIBIL रिपोर्ट देखें →')
                        : showPartners
                        ? t('View Full KYC & Bank Eligibility Breakdown →', 'विस्तृत KYC व बैंक पात्रता देखें →')
                        : t('View Full KYC & Eligibility Breakdown →', 'विस्तृत KYC व पात्रता देखें →')}
                    </button>
                    <button
                      type="submit"
                      className="min-h-[44px] px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm transition-colors"
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>{t('Submit Details for Under Review →', 'जानकारी सबमिट करें (Under Review)')}</span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* CLEAN FINTECH HOME OFFERS BELOW */}

            {/* UDAAN PAY UPI BANNER & REDUNDANT SECOND CHECK ELIGIBILITY BAR REMOVED FOR CLEAN FINTECH FLOW */}

            {appConfig.pauseNewApplications && (
              <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 flex items-start gap-2.5 text-xs text-rose-900 dark:text-rose-200">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-extrabold block">
                    {t('Applications Temporarily Paused', 'नए आवेदन अस्थायी रूप से रुके हैं')}
                  </strong>
                  <span>
                    {appConfig.maintenanceNotice ||
                      t(
                        'New loan applications are paused briefly for partner banking maintenance. Status tracking & existing files stay active.',
                        'बैंक सिस्टम अपडेट के कारण नए आवेदन थोड़ी देर के लिए रुके हैं। आप अपने पुराने लोन का स्टेटस देख सकते हैं।'
                      )}
                  </span>
                </div>
              </div>
            )}

            {/* PROMINENT UDAAN CREDIT CARD & CHECK CREDIT LIMIT SECTION */}
            {appConfig.showCreditCardChecker !== false && (
              <CreditCardLimitChecker
                client={client}
                appConfig={appConfig}
                showPartners={showPartners}
                isOpen={isCreditCardCheckerOpen}
                onToggleOpen={setIsCreditCardCheckerOpen}
                onClientUpdated={onClientUpdated}
                onApplyProduct={onApplyProduct}
              />
            )}

            {/* 6. INSTANT LOAN OFFERS FOR YOU (ALL PRODUCTS + ALL LOANS / INSTANT / ASSET TABS + VIEW ALL) */}
            <div id="instant-loan-offers-section" className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-0.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                      {t('Instant Loan Offers For You', 'आपके लिए आसान लोन ऑफर्स')}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {showPartners
                        ? showRbi
                          ? t(
                              `Pre-approved limit up to ${formatINR(client.preApprovedLimit)} · ${partners.length} RBI Partners`,
                              `प्री-अप्रूव्ड लिमिट ${formatINR(client.preApprovedLimit)} · ${partners.length} पार्टनर बैंक`
                            )
                          : t(
                              `Pre-approved limit up to ${formatINR(client.preApprovedLimit)} · ${partners.length} Partners`,
                              `प्री-अप्रूव्ड लिमिट ${formatINR(client.preApprovedLimit)} · ${partners.length} पार्टनर`
                            )
                        : t(
                            `Pre-approved limit up to ${formatINR(client.preApprovedLimit)} · Direct Digital Sanction`,
                            `प्री-अप्रूव्ड लिमिट ${formatINR(client.preApprovedLimit)} · डायरेक्ट डिजिटल सैंक्शन`
                          )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProductFilter('all');
                      document.getElementById('instant-loan-offers-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="sm:hidden text-xs font-extrabold text-amber-800 dark:text-amber-400 flex items-center gap-0.5 shrink-0 pt-0.5"
                  >
                    <span>{t('View All', 'सभी देखें')}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                    {[
                      { id: 'all', label: t('All Loans', 'सभी') },
                      { id: 'unsecured', label: t('Instant', 'पर्सनल/बिजनेस') },
                      { id: 'secured', label: t('Asset', 'वाहन/प्रॉपर्टी') },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setProductFilter(f.id as any)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                          productFilter === f.id
                            ? 'bg-[#07142B] dark:bg-amber-400 text-white dark:text-slate-950 shadow-2xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setProductFilter('all')}
                    className="hidden sm:inline-flex items-center gap-0.5 text-xs font-extrabold text-amber-800 dark:text-amber-400 hover:underline whitespace-nowrap"
                  >
                    <span>{t('View All', 'सभी देखें')}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {filteredProducts.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center space-y-2">
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-100">No loan products match this filter</p>
                  <button
                    type="button"
                    onClick={() => setProductFilter('all')}
                    className="px-4 py-2 bg-amber-400 text-slate-950 font-bold text-xs rounded-xl"
                  >
                    Show All Loans
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {filteredProducts.map((prod, idx) => {
                    const lenderBadge = computePartnerShowcaseBadge(prod.defaultPartner, partners, prod);
                    const isTopLender = lenderBadge.tier === 'Top Lender';
                    return (
                      <div
                        key={prod.id}
                        onClick={() => {
                          if (prod.loanType === 'Credit Card' && appConfig.showCreditCardChecker !== false) {
                            setIsCreditCardCheckerOpen(true);
                            return;
                          }
                          onApplyProduct(
                            prod.loanType,
                            Math.min(prod.maxAmountNumeric, client.preApprovedLimit || 500000),
                            showPartners ? prod.defaultPartner : 'Best Match'
                          );
                        }}
                        className="bg-gradient-to-br from-[#FFFDF8] via-white to-[#FFF8E3] dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 rounded-2xl border border-amber-200/90 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500/70 transition-all cursor-pointer overflow-hidden shadow-xs group"
                      >
                        <div className="px-4 py-2.5 bg-gradient-to-r from-[#FFF6D6]/90 via-[#FFFBF0] to-white dark:from-slate-800/80 dark:to-slate-900 border-b border-amber-100 dark:border-slate-800 flex items-center justify-between gap-2">
                          <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
                            {prod.title}
                          </h3>
                          <span className="text-[11px] font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1 shrink-0">
                            <Zap className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span>{prod.highlightTag}</span>
                          </span>
                        </div>

                        <div className="px-4 py-4 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3.5 min-w-0">
                            {renderProductIcon(prod.iconType)}
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                                {t('UP TO', 'अधिकतम')}
                              </span>
                              <strong className="text-xl sm:text-2xl font-black text-slate-950 dark:text-white tabular-nums tracking-tight block leading-tight">
                                {prod.maxAmountDisplay}
                              </strong>
                              <span className="text-[11px] text-slate-600 dark:text-slate-400 block truncate mt-0.5">
                                {prod.tenureOrRateSubtext}
                                {showPartners ? ` · ${prod.defaultPartner}` : ''}
                              </span>
                              <div className="mt-1.5 flex items-center gap-1.5 min-w-0 text-[10.5px]">
                                {showPartners ? (
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-extrabold border shrink-0 ${
                                      isTopLender
                                        ? 'bg-amber-100/90 dark:bg-amber-500/15 text-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-500/40'
                                        : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-300 border-emerald-300/80 dark:border-emerald-500/35'
                                    }`}
                                  >
                                    {isTopLender ? (
                                      <Award className="w-3 h-3 text-amber-700 dark:text-amber-400 shrink-0" />
                                    ) : (
                                      <ShieldCheck className="w-3 h-3 text-emerald-700 dark:text-emerald-400 shrink-0" />
                                    )}
                                    <span>{lenderBadge.tier}</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-extrabold border shrink-0 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-300 border-emerald-300/80 dark:border-emerald-500/35">
                                    <ShieldCheck className="w-3 h-3 text-emerald-700 dark:text-emerald-400 shrink-0" />
                                    <span>{zeroFee ? '₹0 Proc. Fee' : 'Digital Approval'}</span>
                                  </span>
                                )}
                                <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                                  {lenderBadge.minRate.toFixed(1)}%+ · {lenderBadge.speedLabel}
                                </span>
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (prod.loanType === 'Credit Card' && appConfig.showCreditCardChecker !== false) {
                                setIsCreditCardCheckerOpen(true);
                                return;
                              }
                              onApplyProduct(
                                prod.loanType,
                                Math.min(prod.maxAmountNumeric, client.preApprovedLimit || 500000),
                                showPartners ? prod.defaultPartner : 'Best Match'
                              );
                            }}
                            className={`min-h-[42px] px-4 sm:px-5 py-2 rounded-full font-black text-xs whitespace-nowrap shrink-0 transition-all inline-flex items-center gap-1 shadow-2xs ${
                              idx === 0
                                ? 'bg-gradient-to-r from-[#FDE047] via-[#FBBF24] to-[#F59E0B] hover:from-[#FBBF24] hover:to-[#D97706] text-slate-950 border border-amber-500/40'
                                : 'border-2 border-amber-400 bg-white dark:bg-slate-800 group-hover:bg-amber-400 text-slate-900 dark:text-amber-300 group-hover:text-slate-950'
                            }`}
                          >
                            <span>{prod.ctaLabel}</span>
                            <span>→</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* RECENT APPROVED LOANS TRUST FEED (READ-ONLY SOCIAL PROOF FOR ALL CLIENTS) */}
            <RecentApprovedFeed variant="app" onApplySimilar={onApplyProduct} />

            {/* 7. INTERACTIVE SMART EMI & BEST-MATCH RBI LENDER PLANNER (REPLACES REDUNDANT PARTNER BOX) */}
            {appConfig.showEmiCalculator !== false && (() => {
              const clampedAmount = Math.min(1000000, Math.max(10000, sliderAmount));
              const matchedPool = partners.filter((p) => softCibilScore >= p.minCibil);
              const candidatePool = matchedPool.length > 0 ? matchedPool : partners;

              const scoredCandidates = candidatePool
                .map((p) => {
                  const badge = computePartnerShowcaseBadge(p.name, partners);
                  const microBonus =
                    clampedAmount <= 100000 &&
                    (p.name === 'Si Creva Capital' ||
                      p.name === 'Home Credit' ||
                      p.name === 'Muthoot Finance')
                      ? 18
                      : 0;
                  return {
                    partner: p,
                    badge,
                    rankScore: badge.compositeScore + microBonus,
                  };
                })
                .sort((a, b) => b.rankScore - a.rankScore);

              const bestMatch = scoredCandidates[0];
              const effectiveRoi = bestMatch ? bestMatch.badge.minRate : sliderRoi;
              const liveEmi = calculateEMI(clampedAmount, effectiveRoi, sliderMonths);
              const totalPayable = liveEmi * sliderMonths;
              const totalInterest = Math.max(0, totalPayable - clampedAmount);
              const targetLoanType: LoanType =
                clampedAmount <= 100000 ? 'Instant Cash Loan' : 'Personal Loan';
              const isBestTop = bestMatch?.badge.tier === 'Top Lender';

              return (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-300/90 dark:border-amber-500/40 shadow-xs overflow-hidden">
                  {/* Sleek Navy-Gold Header */}
                  <div className="px-4 py-3 bg-gradient-to-r from-[#07142B] via-[#0B2042] to-[#07142B] text-white flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/30">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                        <Gauge className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <strong className="text-xs sm:text-sm font-black text-white block truncate">
                          {showPartners
                            ? t('Smart EMI & Best-Match Lender', 'स्मार्ट EMI और बेस्ट बैंक मैच')
                            : zeroFee
                            ? t('Smart EMI Planner · ₹0 Processing Fee', 'स्मार्ट EMI प्लानर · ₹0 प्रोसेसिंग फीस')
                            : t('Smart EMI Planner', 'स्मार्ट EMI प्लानर')}
                        </strong>
                        <span className="text-[10px] text-amber-200/90 block truncate">
                          {showPartners
                            ? showRbi
                              ? t(
                                  'Slide amount & tenure to preview live EMI and instant RBI bank match',
                                  'राशि व अवधि चुनें — तुरंत EMI और सबसे सस्ता RBI बैंक देखें'
                                )
                              : t(
                                  'Slide amount & tenure to preview live EMI and instant partner match',
                                  'राशि व अवधि चुनें — तुरंत EMI और बेस्ट पार्टनर देखें'
                                )
                            : zeroFee
                            ? t(
                                'Slide amount & tenure to preview live EMI with ₹0 Zero Processing Fee',
                                'राशि व अवधि चुनें — ₹0 प्रोसेसिंग फीस के साथ तुरंत EMI देखें'
                              )
                            : t(
                                'Slide amount & tenure to preview live monthly EMI',
                                'राशि व अवधि चुनें — तुरंत मासिक EMI देखें'
                              )}
                        </span>
                      </div>
                    </div>

                    {canShowCibil && (
                      <button
                        type="button"
                        onClick={openCibilTools}
                        className="text-[11px] font-extrabold text-amber-300 hover:text-amber-200 inline-flex items-center gap-0.5 shrink-0"
                      >
                        <span>{t('Full Planner', 'पूरा प्लानर')}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                    {/* Left Controls: Amount + Quick Chips + Tenure */}
                    <div className="lg:col-span-7 space-y-3.5">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                            {t('Select Loan Amount', 'लोन राशि चुनें')}
                          </span>
                          <strong className="font-mono text-base sm:text-lg font-black text-slate-950 dark:text-amber-300 tabular-nums">
                            {formatINR(clampedAmount)}
                          </strong>
                        </div>

                        <input
                          type="range"
                          min={10000}
                          max={1000000}
                          step={5000}
                          value={clampedAmount}
                          onChange={(e) => setSliderAmount(Number(e.target.value))}
                          aria-label="Loan Amount Slider"
                          className="w-full accent-amber-500 cursor-pointer h-2 rounded-lg bg-slate-200 dark:bg-slate-800"
                        />

                        <div className="flex flex-wrap items-center gap-1.5">
                          {[
                            { amt: 25000, label: '₹25K' },
                            { amt: 50000, label: '₹50K' },
                            { amt: 100000, label: '₹1L' },
                            { amt: 250000, label: '₹2.5L' },
                            { amt: 500000, label: '₹5L' },
                            { amt: 1000000, label: '₹10L' },
                          ].map((preset) => {
                            const active = clampedAmount === preset.amt;
                            return (
                              <button
                                key={preset.amt}
                                type="button"
                                onClick={() => setSliderAmount(preset.amt)}
                                className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold tabular-nums border transition-colors ${
                                  active
                                    ? 'bg-[#07142B] dark:bg-amber-400 text-white dark:text-slate-950 border-[#07142B] dark:border-amber-400'
                                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-700 dark:text-slate-300">
                            {t('Repayment Tenure', 'अवधि (महीने)')}
                          </span>
                          <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                            {sliderMonths} {t('Months', 'माह')}
                          </span>
                        </div>
                        <div className="grid grid-cols-6 gap-1.5">
                          {[6, 12, 18, 24, 36, 48].map((mo) => {
                            const active = sliderMonths === mo;
                            return (
                              <button
                                key={mo}
                                type="button"
                                onClick={() => setSliderMonths(mo)}
                                className={`min-h-[34px] py-1 rounded-xl text-xs font-mono font-extrabold tabular-nums border transition-colors ${
                                  active
                                    ? 'bg-amber-400 text-slate-950 border-amber-500 shadow-2xs'
                                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-300'
                                }`}
                              >
                                {mo}m
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Right Output Card: Live EMI + Best Matched Lender + 1-Tap Apply */}
                    <div className="lg:col-span-5 rounded-2xl bg-gradient-to-br from-[#FFFDF6] via-[#FEF9E6] to-[#FEF3C7]/75 dark:from-slate-800/90 dark:to-slate-900 border border-amber-300/90 dark:border-amber-500/35 p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300 block">
                            {t('Estimated Monthly EMI', 'अनुमानित मासिक EMI')}
                          </span>
                          <strong className="font-mono text-2xl font-black text-slate-950 dark:text-white tabular-nums block leading-tight">
                            {formatINR(liveEmi)}
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">/mo</span>
                          </strong>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                            {t('Total Interest', 'कुल ब्याज')}
                          </span>
                          <strong className="font-mono text-xs font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {formatINR(totalInterest)}
                          </strong>
                        </div>
                      </div>

                      {showPartners && bestMatch && (
                        <div className="pt-2.5 border-t border-amber-200/90 dark:border-slate-700 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
                              {showRbi
                                ? t('Top Matched RBI Partner', 'आपके लिए बेस्ट RBI पार्टनर')
                                : t('Top Matched Partner', 'आपके लिए बेस्ट पार्टनर')}
                            </span>
                            <PartnerLogo partner={bestMatch.partner.name} size="sm" variant="full" />
                          </div>
                          <div className="text-right shrink-0 space-y-1">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${
                                isBestTop
                                  ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-500/40'
                                  : 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40'
                              }`}
                            >
                              {isBestTop ? (
                                <Award className="w-2.5 h-2.5 shrink-0" />
                              ) : (
                                <ShieldCheck className="w-2.5 h-2.5 shrink-0" />
                              )}
                              <span>{bestMatch.badge.tier}</span>
                            </span>
                            <span className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 block tabular-nums">
                              {effectiveRoi.toFixed(1)}% p.a. · {bestMatch.badge.speedLabel}
                            </span>
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          onApplyProduct(
                            targetLoanType,
                            clampedAmount,
                            showPartners && bestMatch ? bestMatch.partner.name : 'Best Match'
                          )
                        }
                        className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#FDE047] via-[#FBBF24] to-[#F59E0B] hover:from-[#FBBF24] hover:to-[#D97706] text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 border border-amber-500/50 shadow-xs transition-all active:scale-[0.99]"
                      >
                        <Zap className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {showPartners
                            ? t(
                                `Apply ${formatINR(clampedAmount)} with ${bestMatch?.partner.name || 'Best Match'} →`,
                                `${bestMatch?.partner.name || 'बेस्ट बैंक'} से ${formatINR(clampedAmount)} अप्लाई करें →`
                              )
                            : t(
                                `Apply for ${formatINR(clampedAmount)} Now →`,
                                `${formatINR(clampedAmount)} के लिए अभी अप्लाई करें →`
                              )}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Admin Broadcast Notice Bar */}
            {appConfig.showBroadcastBanner && appConfig.adminBroadcastBanner && (
              <div className="px-4 py-2.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-center gap-2.5 text-xs text-amber-950 dark:text-amber-200">
                <Megaphone className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <span className="font-medium leading-snug">{appConfig.adminBroadcastBanner}</span>
              </div>
            )}

            {/* 8. CALM BOTTOM 2-COLUMN RM SUPPORT & REFER STRIP */}
            {(appConfig.showRmCallbackCard !== false || appConfig.showReferAndEarn !== false) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {appConfig.showRmCallbackCard !== false && (
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <strong className="text-slate-900 dark:text-white font-bold block">
                        {t('Need 15-Min RM Help?', '15 मिनट में RM कॉल पाएं')}
                      </strong>
                      <span className="text-slate-500 dark:text-slate-400 block truncate">
                        {canShowCibil
                          ? zeroFee
                            ? t('₹0 Processing Fee · Low CIBIL Support', '₹0 प्रोसेसिंग फीस · कम CIBIL सहायता')
                            : t('₹0 Advance Fee · Low CIBIL Support', '₹0 एडवांस फीस · कम CIBIL सहायता')
                          : showPartners
                          ? showRbi
                            ? t('₹0 Advance Fee · 8 RBI Partner Support', '₹0 एडवांस फीस · 8 RBI बैंक सहायता')
                            : t('₹0 Advance Fee · 8 Partner Support', '₹0 एडवांस फीस · 8 पार्टनर सहायता')
                          : zeroFee
                          ? t('₹0 Processing Fee · Priority Credit Desk', '₹0 प्रोसेसिंग फीस · प्रायोरिटी क्रेडिट डेस्क')
                          : t('₹0 Advance Fee · Priority Credit Desk', '₹0 एडवांस फीस · प्रायोरिटी क्रेडिट डेस्क')}
                      </span>
                    </div>
                    {callbackBookedId ? (
                      <span className="text-emerald-700 dark:text-emerald-400 font-bold shrink-0">Ticket #{callbackBookedId}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleQuickRmCallback}
                        className="min-h-[40px] px-4 py-2 bg-gradient-to-r from-amber-300 to-amber-400 hover:from-amber-400 hover:to-amber-400 text-slate-950 border border-amber-400/80 font-bold rounded-xl flex items-center gap-1.5 shrink-0"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span>{t('Call Me', 'कॉल बुक करें')}</span>
                      </button>
                    )}
                  </div>
                )}

                {appConfig.showReferAndEarn !== false && (
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <strong className="text-slate-900 dark:text-white font-bold block">
                        {t(`Refer & Earn ₹${appConfig.referralBonusAmount}`, `रेफर करें व ₹${appConfig.referralBonusAmount} पाएं`)}
                      </strong>
                      <span className="font-mono text-slate-500 dark:text-slate-400 block truncate">
                        Code: {client.referralCode} · Verified: {client.verifiedReferralsCount || 0} · Earned:{' '}
                        {formatINR(client.referralEarnings || 0)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyReferral}
                      className="min-h-[40px] px-4 py-2 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-300 font-bold rounded-xl flex items-center gap-1.5 shrink-0"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCode ? 'Link Copied' : 'Share Link'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

          </div>
          );
        })()}

        {/* ==================== DEDICATED CHECK ELIGIBILITY JOURNEY (REAL-TIME RING + KYC -> CIBIL -> BANK SELECTION) ==================== */}
        {effectiveSubTab === 'eligibility' && (() => {
          const primaryApp = clientApps[0];
          const hasPan = Boolean(client.panNumber && client.panNumber.trim().length >= 8);
          const kycDone =
            client.kycStatus === 'Verified' ||
            hasPan ||
            backendEligibilityStatus.kycWebhookVerified;
          const cibilDone = softCibilScore >= 500 && matchedBanksCount > 0;
          const bankDone =
            Boolean(primaryApp) ||
            backendEligibilityStatus.bankWebhookVerified ||
            client.preferredPartner !== 'Best Match';

          const totalStages = canShowCibil ? 3 : 2;
          const completedCount = (canShowCibil ? [kycDone, cibilDone, bankDone] : [kycDone, bankDone]).filter(Boolean).length;
          const progressPct = canShowCibil
            ? completedCount === 3
              ? 100
              : completedCount === 2
              ? 67
              : completedCount === 1
              ? 33
              : 0
            : completedCount === 2
            ? 100
            : completedCount === 1
            ? 50
            : 0;
          const ringRadius = 24;
          const ringCircumference = 2 * Math.PI * ringRadius;
          const ringDashOffset = ringCircumference - (progressPct / 100) * ringCircumference;

          const trackerSteps: {
            id: EligibilityTrackerStep;
            stepNum: string;
            label: string;
            subtext: string;
            done: boolean;
          }[] = [
            {
              id: 'kyc',
              stepNum: '1',
              label: t('KYC', 'KYC सत्यापन'),
              subtext: kycDone
                ? backendEligibilityStatus.kycWebhookVerified
                  ? t('Webhook Verified', 'सत्यापित')
                  : t('PAN / Docs Ready', 'तैयार')
                : t('Upload Required', 'दस्तावेज़ अपलोड'),
              done: kycDone,
            },
            ...(canShowCibil
              ? [
                  {
                    id: 'cibil' as EligibilityTrackerStep,
                    stepNum: '2',
                    label: t('CIBIL', 'CIBIL स्कोर'),
                    subtext: cibilDone
                      ? `${softCibilScore} · ${matchedBanksCount} ${t('Banks', 'बैंक')}`
                      : t('Verify Score', 'स्कोर जांचें'),
                    done: cibilDone,
                  },
                ]
              : []),
            {
              id: 'bank_selection',
              stepNum: canShowCibil ? '3' : '2',
              label: showPartners ? t('Bank Selection', 'बैंक चयन') : t('Credit Desk', 'क्रेडिट डेस्क'),
              subtext: showPartners
                ? primaryApp
                  ? `${primaryApp.assignedPartner} · ${primaryApp.status.replace('_', ' ')}`
                  : client.preferredPartner !== 'Best Match'
                  ? client.preferredPartner
                  : backendEligibilityStatus.latestPartner || t('Choose Partner', 'बैंक चुनें')
                : primaryApp
                ? primaryApp.status.replace('_', ' ')
                : t('Ready to Apply', 'आवेदन के लिए तैयार'),
              done: bankDone,
            },
          ];

          return (
            <div className="space-y-4 sm:space-y-5">
              {/* Top Header + Live Backend Sync Control */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSubTab('home');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{t('Back', 'वापस')}</span>
                  </button>
                  <div className="min-w-0">
                    <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
                      {t('Loan Eligibility & Readiness Tracker', 'लोन पात्रता और लाइव ट्रैकर')}
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {showPartners
                        ? `${matchedBanksCount} / ${partners.length} ${showRbi ? t('RBI Partners Ready', 'RBI बैंक उपलब्ध') : t('Partners Ready', 'पार्टनर उपलब्ध')} · `
                        : `${t('Pre-Approved Limit', 'प्री-अप्रूव्ड लिमिट')} · `}
                      <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200 font-semibold">
                        {formatINR(softEstimatedEligibility)}
                      </span>{' '}
                      {t('Max Cap', 'अधिकतम लिमिट')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => void fetchBackendEligibilityStatus(primaryApp?.id)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-amber-400 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 ${backendEligibilityStatus.syncing ? 'animate-spin' : ''}`} />
                    <span>{t('Sync Status', 'लाइव अपडेट')}</span>
                  </button>
                  {canShowCibil && (
                    <button
                      type="button"
                      onClick={openCibilTools}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-amber-400 hover:from-amber-400 hover:to-amber-400 text-slate-950 border border-amber-400/80 text-xs font-bold flex items-center gap-1.5 transition-colors"
                    >
                      <Gauge className="w-3.5 h-3.5" />
                      <span>{t('CIBIL Report', 'CIBIL रिपोर्ट')}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Visual SVG Progress Ring + Interactive Step-by-Step Tracker */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-3">
                <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-6">
                  {/* Live Circular SVG Progress Ring */}
                  <div className="flex items-center gap-3.5 shrink-0">
                    <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
                      <svg className="w-16 h-16 -rotate-90" viewBox="0 0 60 60">
                        <circle
                          cx="30"
                          cy="30"
                          r={ringRadius}
                          fill="none"
                          className="stroke-slate-200 dark:stroke-slate-700"
                          strokeWidth="5"
                        />
                        <circle
                          cx="30"
                          cy="30"
                          r={ringRadius}
                          fill="none"
                          stroke={progressPct === 100 ? '#16a34a' : '#f59e0b'}
                          strokeWidth="5"
                          strokeLinecap="round"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringDashOffset}
                          className="transition-all duration-300"
                        />
                      </svg>
                      <span className="absolute font-mono text-xs font-black text-slate-900 dark:text-white tabular-nums">
                        {progressPct}%
                      </span>
                    </div>
                    <div className="text-xs">
                      <strong className="text-slate-900 dark:text-white font-extrabold block">
                        {t('Real-Time Readiness', 'लाइव पात्रता प्रगति')}
                      </strong>
                      <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums text-[11px] block">
                        {completedCount}/{totalStages} {t('Stages Complete', 'चरण पूर्ण')}
                      </span>
                    </div>
                  </div>

                  {/* Connected Stage Stepper */}
                  <div className={`relative flex-1 grid ${canShowCibil ? 'grid-cols-3' : 'grid-cols-2'} gap-2 items-start`}>
                    <div
                      className="absolute top-[15px] left-[16%] right-[16%] h-0.5 bg-slate-200 dark:bg-slate-700 pointer-events-none"
                      aria-hidden="true"
                    />
                    {trackerSteps.map((item) => {
                      const isCurrent = effectiveEligibilityStep === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setEligibilityStep(item.id)}
                          className={`relative z-10 flex flex-col items-center text-center gap-1 min-h-[54px] px-1 py-1 rounded-xl transition-colors ${
                            isCurrent ? 'bg-amber-50/70 dark:bg-amber-950/35' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <span
                            className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black border-2 transition-all ${
                              item.done
                                ? 'bg-emerald-600 border-emerald-700 text-white'
                                : isCurrent
                                ? 'bg-amber-400 border-amber-500 text-slate-950'
                                : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-300'
                            } ${isCurrent ? 'ring-2 ring-amber-400 ring-offset-2 dark:ring-offset-slate-900' : ''}`}
                          >
                            {item.done ? '✓' : item.stepNum}
                          </span>
                          <span
                            className={`text-xs leading-tight whitespace-nowrap ${
                              isCurrent ? 'font-extrabold text-slate-950 dark:text-amber-300' : 'font-bold text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {item.label}
                          </span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate max-w-full">
                            {item.subtext}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Real-Time Backend Sync Feed Line */}
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="truncate">
                    <strong className="text-slate-700 dark:text-slate-200">{t('Backend Status:', 'सर्वर अपडेट:')}</strong>{' '}
                    {backendEligibilityStatus.latestEventSummary}
                  </span>
                  {backendEligibilityStatus.syncedAt && (
                    <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                      {new Date(backendEligibilityStatus.syncedAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  )}
                </div>
              </div>

              <EligibilityJourneyView
                client={client}
                clientApps={clientApps}
                initialCibilScore={softCibilScore}
                cibilEnabled={canShowCibil}
                activeStep={effectiveEligibilityStep}
                onStepChange={setEligibilityStep}
                onCibilScoreChange={setSoftCibilScore}
                onClientUpdated={onClientUpdated}
                onBackHome={() => {
                  setSubTab('home');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onOpenCibilTools={openCibilTools}
                onViewLoanStatus={(appId) => openStatusTracker(appId)}
                onApplyProduct={onApplyProduct}
              />
            </div>
          );
        })()}

        {/* ==================== CONDITIONAL TAB: MY LOAN (ONLY WHEN APPROVED OR DISBURSED) ==================== */}
        {effectiveSubTab === 'my_loan' && hasMyLoan && (
          <MyLoanVaultTab
            myLoanApps={myLoanApps}
            onAppUpdated={() => syncLive()}
            onOpenPdf={(app) => setPdfModalApp(app)}
            onOpenMyBalance={() => openProfileTab('my_balance')}
            onOpenDisbursalDesk={() => openProfileTab('disbursal_desk')}
            onApplyTopUp={(amt, partner) => onApplyProduct('Personal Loan', amt, partner)}
          />
        )}

        {/* ==================== TAB 2: EXECUTIVE FINTECH STATUS DESK ==================== */}
        {effectiveSubTab === 'loans' && (() => {
          const activeStatusApp =
            clientApps.find((a) => a.id === trackerOverrideId) || clientApps[0] || null;
          const activeStatusMeta = activeStatusApp ? getStatusMeta(activeStatusApp.status) : null;
          const activeStepIdx = activeStatusMeta?.stepIndex || 1;
          const activeStepPct = Math.round((Math.max(1, activeStepIdx) / 5) * 100);
          const isApprovedOrDisbursed =
            activeStatusApp?.status === 'approved' || activeStatusApp?.status === 'disbursed';
          const isRejectedApp = activeStatusApp?.status === 'rejected';
          const heroDisplayAmount = activeStatusApp
            ? activeStatusApp.sanctionDetails?.sanctionedAmount || activeStatusApp.loanRequest.requestedAmount
            : 0;
          const docFeePendingOrUnderReview = Boolean(
            activeStatusApp &&
              activeStatusApp.status !== 'rejected' &&
              activeStatusApp.status !== 'disbursed' &&
              (activeStatusApp.disbursalChecklist?.docFeeEnabledByAdmin === true ||
                appConfig.enableDocFeePaymentPage === true) &&
              activeStatusApp.disbursalChecklist?.docFeeStatus !== 'Verified Paid'
          );

          return (
            <div className="space-y-4">
              {/* Clean Application Status & File Pipeline Card */}
              <div className="rounded-3xl bg-gradient-to-br from-[#07142B] via-[#0B1E3D] to-[#10264C] text-white border border-amber-400/35 shadow-xl overflow-hidden">
                <div className="p-4 sm:p-6 space-y-4">
                  {/* Top Bar: File ID & Kicker + Live Sync + Apply */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-amber-300/90">
                        <span>{t('Application Status Tracker', 'आवेदन स्टेटस ट्रैकर')}</span>
                        {activeStatusApp && (
                          <>
                            <span aria-hidden="true" className="text-slate-500">·</span>
                            <span className="font-mono text-slate-200 tabular-nums">{activeStatusApp.id}</span>
                            <span aria-hidden="true" className="text-slate-500">·</span>
                            <span className="text-slate-300 truncate max-w-[140px]">
                              {activeStatusApp.loanRequest.loanType}
                            </span>
                          </>
                        )}
                      </div>
                      <h2 className="text-base sm:text-xl font-extrabold text-white tracking-tight text-balance mt-0.5">
                        {activeStatusApp
                          ? activeStatusApp.status === 'disbursed'
                            ? t('Stage 5 of 5 · Funds Credited to Bank', 'चरण 5/5 · बैंक खाते में राशि ट्रांसफर हो चुकी है')
                            : activeStatusApp.status === 'approved'
                            ? t('Stage 5 of 5 · Sanction Issued (Disbursal Pending)', 'चरण 5/5 · फाइल स्वीकृत (बैंक ट्रांसफर बाकी)')
                            : activeStatusApp.status === 'rejected'
                            ? t('File Declined · Alternate NBFC Match Available', 'फाइल अस्वीकृत · वैकल्पिक बैंक विकल्प उपलब्ध')
                            : `${t(`Stage ${activeStepIdx} of 5`, `चरण ${activeStepIdx}/5`)} · ${activeStatusMeta?.label || 'In Review'}`
                          : t('Live Loan Application Tracker', 'लाइव लोन आवेदन ट्रैकर')}
                      </h2>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {activeStatusApp && (
                        <LiveSyncStatusIndicator
                          compact
                          darkSurface
                          partnerName={showPartners ? activeStatusApp.assignedPartner : 'Udaan Credit Desk'}
                          updatedAt={activeStatusApp.updatedAt}
                          syncedAt={backendEligibilityStatus.syncedAt || undefined}
                          onManualSync={() => {
                            syncLive();
                            void fetchBackendEligibilityStatus(activeStatusApp.id);
                          }}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onApplyProduct(
                            'Personal Loan',
                            Math.min(client.preApprovedLimit, 500000),
                            showPartners ? client.preferredPartner : 'Best Match'
                          )
                        }
                        className="min-h-[40px] px-3.5 py-2 bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-400 hover:from-amber-400 hover:to-yellow-500 text-slate-950 font-black text-xs rounded-xl whitespace-nowrap shrink-0 transition-colors shadow-xs"
                      >
                        {t('+ Apply', '+ नया लोन')}
                      </button>
                    </div>
                  </div>

                  {/* Multi-File Segmented Switcher (Shown only when borrower has 2+ loans) */}
                  {clientApps.length > 1 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      {clientApps.map((appItem) => {
                        const isSel = activeStatusApp?.id === appItem.id;
                        return (
                          <button
                            key={appItem.id}
                            type="button"
                            onClick={() => setTrackerOverrideId(appItem.id)}
                            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors border ${
                              isSel
                                ? 'bg-amber-400 text-slate-950 border-amber-300'
                                : 'bg-white/5 hover:bg-white/10 text-slate-300 border-white/15'
                            }`}
                          >
                            <span className="font-mono">{appItem.id}</span>
                            <span className="mx-1 opacity-60">·</span>
                            <span>{getStatusMeta(appItem.status).label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {activeStatusApp ? (
                    <>
                      {/* Application File Summary Row */}
                      <div className="rounded-2xl bg-slate-950/65 border border-white/15 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex items-center gap-2 text-xs font-bold">
                            {isApprovedOrDisbursed ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                            ) : isRejectedApp ? (
                              <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                            ) : (
                              <Clock className="w-4 h-4 text-amber-300 shrink-0" />
                            )}
                            <span
                              className={
                                isApprovedOrDisbursed
                                  ? 'text-emerald-300'
                                  : isRejectedApp
                                  ? 'text-rose-300'
                                  : 'text-amber-300'
                              }
                            >
                              {isApprovedOrDisbursed
                                ? t('Approved File Amount', 'स्वीकृत फाइल राशि')
                                : t('Applied Loan Amount', 'आवेदित लोन राशि')}
                            </span>
                          </div>

                          <div className="flex items-baseline gap-1.5">
                            <span className="text-sm font-bold text-emerald-400/90">Rs</span>
                            <strong className="font-mono font-black text-2xl sm:text-3xl text-emerald-400 tracking-tight tabular-nums">
                              {formatINR(heroDisplayAmount).replace(/^₹\s*/, '')}
                            </strong>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-300">
                            <span className="font-semibold text-white">
                              {!showPartners || activeStatusApp.assignedPartner === 'Unassigned'
                                ? t('Udaan Underwriting Desk', 'उड़ान अंडरराइटिंग डेस्क')
                                : activeStatusApp.assignedPartner}
                            </span>
                            <span aria-hidden="true" className="text-slate-500">·</span>
                            <span className="font-mono text-slate-300 tabular-nums">
                              {deriveLoanAccountId(activeStatusApp)}
                            </span>
                            <span aria-hidden="true" className="text-slate-500">·</span>
                            <span className="font-mono text-slate-400 tabular-nums">
                              {activeStatusApp.sanctionDetails?.approvedTenureMonths || activeStatusApp.loanRequest.requestedTenureMonths} Months
                            </span>
                          </div>
                        </div>

                        {/* Step Completion Readout */}
                        <div className="sm:text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/10">
                          <span className="text-[11px] text-slate-400 font-medium">
                            {t('Verification Stage', 'जांच चरण')}
                          </span>
                          <div className="flex items-baseline gap-1.5">
                            <strong className="font-mono text-lg sm:text-xl font-black text-amber-300 tabular-nums">
                              {activeStepIdx}/5
                            </strong>
                            <span className="text-[11px] text-slate-300 font-semibold">
                              {activeStatusMeta?.label}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* 5-Stage Connected Progress Bar */}
                      <div className="space-y-2">
                        <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isRejectedApp
                                ? 'bg-gradient-to-r from-rose-500 to-rose-400'
                                : isApprovedOrDisbursed
                                ? 'bg-gradient-to-r from-emerald-500 via-emerald-400 to-amber-300'
                                : 'bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-300'
                            }`}
                            style={{ width: `${activeStepPct}%` }}
                          />
                        </div>
                        <div className="grid grid-cols-5 gap-1 text-[10px] font-semibold">
                          {[
                            t('Applied', 'आवेदन'),
                            t('KYC', 'KYC'),
                            t('Bank Login', 'बैंक लॉगिन'),
                            isRejectedApp ? t('Declined', 'रिव्यू') : t('Review', 'जांच'),
                            activeStatusApp.status === 'disbursed' ? t('Credited', 'ट्रांसफर') : t('Decision', 'फैसला'),
                          ].map((lbl, idx) => {
                            const doneOrNow = idx + 1 <= activeStepIdx;
                            return (
                              <span
                                key={lbl}
                                className={`truncate ${
                                  idx === 0
                                    ? 'text-left'
                                    : idx === 4
                                    ? 'text-right'
                                    : 'text-center'
                                } ${
                                  doneOrNow
                                    ? isRejectedApp && idx + 1 === activeStepIdx
                                      ? 'text-rose-300 font-bold'
                                      : 'text-amber-300 font-bold'
                                    : 'text-slate-500'
                                }`}
                              >
                                {lbl}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      {/* Single Contextual Next Step + Logs Toggle */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div>
                          {docFeePendingOrUnderReview ? (
                            <button
                              type="button"
                              onClick={() => openProfileTab('disbursal_desk')}
                              className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-amber-300 to-amber-400 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                            >
                              <QrCode className="w-4 h-4" />
                              <span>
                                {t(
                                  `Pay ₹${appConfig.documentationFeeAmount ?? 999} Stamp Fee →`,
                                  `₹${appConfig.documentationFeeAmount ?? 999} स्टांप फीस भरें →`
                                )}
                              </span>
                            </button>
                          ) : isApprovedOrDisbursed ? (
                            <button
                              type="button"
                              onClick={() => setSubTab('my_loan')}
                              className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                            >
                              <Wallet className="w-4 h-4" />
                              <span>
                                {activeStatusApp.status === 'disbursed'
                                  ? t('Open My Loan & EMI Schedule →', 'मेरा लोन व EMI शेड्यूल देखें →')
                                  : t('Open My Loan (EMI & Disbursal) →', 'मेरा लोन व डिस्बर्सल खोलें →')}
                              </span>
                            </button>
                          ) : null}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            const next = !statusViewAll;
                            setStatusViewAll(next);
                            setShowStatusActiveRow(next);
                            setShowSavedLetters(next);
                          }}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                        >
                          <span>
                            {statusViewAll
                              ? t('Hide Timeline & Docs', 'टाइमलाइन बंद करें')
                              : t('View Full Timeline & Docs', 'पूरा विवरण व दस्तावेज़')}
                          </span>
                          {statusViewAll ? (
                            <ChevronUp className="w-4 h-4 text-amber-300" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-amber-300" />
                          )}
                        </button>
                      </div>
                    </>
                  ) : (
                    /* Premium Empty State Inside Hero Card */
                    <div className="rounded-2xl bg-slate-950/65 border border-amber-400/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1 text-xs">
                        <strong className="text-sm font-extrabold text-white block">
                          {t('No Loan File Linked Yet', 'अभी कोई लोन फाइल लिंक नहीं है')}
                        </strong>
                        <p className="text-slate-300 leading-relaxed max-w-md">
                          {t(
                            `Mobile +91 ${client.phone} par abhi koi active application nahi hai. Naya loan 2 minute me apply karein ya File ID neeche search karein.`,
                            `मोबाइल +91 ${client.phone} पर अभी कोई लोन फाइल नहीं है। नया लोन 2 मिनट में अप्लाई करें या नीचे अपनी File ID खोजें।`
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onApplyProduct(
                            'Personal Loan',
                            Math.min(client.preApprovedLimit, 500000),
                            showPartners ? client.preferredPartner : 'Best Match'
                          )
                        }
                        className="min-h-[44px] px-5 py-2.5 bg-gradient-to-r from-amber-300 to-amber-400 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-black text-xs rounded-xl whitespace-nowrap shrink-0 transition-colors"
                      >
                        {t('Apply in 2 Minutes →', '2 मिनट में अप्लाई करें →')}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <CustomerAccount
                clientPortalMode
                cibilEnabled={canShowCibil}
                loggedInPhone={client.phone}
                loggedInEmail={client.email}
                initialSearchId={trackerOverrideId || clientApps[0]?.id || client.phone}
                viewAllTrigger={statusViewAll}
                onOpenApply={() =>
                  onApplyProduct(
                    'Personal Loan',
                    Math.min(client.preApprovedLimit, 500000),
                    showPartners ? client.preferredPartner : 'Best Match'
                  )
                }
              />

              <DevicePushAlertCard client={client} clientApps={clientApps} />

              {/* Saved Sanction Letters & QR Verifier (Clean Edge-Tinted Drawer) */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs">
                <button
                  type="button"
                  onClick={() => setShowSavedLetters((v) => !v)}
                  aria-expanded={showSavedLetters}
                  className="w-full min-h-[56px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Mail className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <strong className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white block truncate">
                        {t('Saved Sanction Letters & QR Verifier', 'सैंक्शन लेटर व QR सत्यापन')}
                      </strong>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                        {t(
                          `${clientNotifications.length} alerts · Offline PDF downloads & QR checksum check`,
                          `${clientNotifications.length} अलर्ट · ऑफलाइन PDF व QR चेकसम जांच`
                        )}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                      {clientNotifications.length} {t('items', 'दस्तावेज़')}
                    </span>
                    {showSavedLetters ? (
                      <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                  </div>
                </button>

                {showSavedLetters && (
                <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 space-y-4 text-xs">
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <QrCode className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-slate-900 dark:text-white font-bold block">
                          Verify Official Sanction Letter (QR / Checksum)
                        </strong>
                        <span className="text-emerald-900 dark:text-emerald-300 text-[11px]">
                          Confirm authenticity of any Udaan Finance letter online.
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new CustomEvent('udaan_open_verifier'))}
                      className="min-h-[40px] px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white font-bold rounded-xl shrink-0 transition-colors"
                    >
                      Open Verifier
                    </button>
                  </div>

                {clientApps.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {clientApps.map((app) => {
                      const canDownloadPdf = app.status === 'approved' || app.status === 'disbursed';
                      return (
                        <div
                          key={app.id}
                          className="p-3.5 rounded-xl bg-gradient-to-r from-[#FFFDF7] to-amber-50/50 dark:from-slate-800 dark:to-slate-800 border border-amber-200 dark:border-slate-700 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <strong className="font-mono text-slate-900 dark:text-white block">
                              {app.id} · <span className="text-amber-900 dark:text-amber-300">{deriveLoanAccountId(app)}</span>
                            </strong>
                            <span className="text-slate-600 dark:text-slate-300 text-[11px] block truncate">
                              {app.loanRequest.loanType} · {showPartners ? app.assignedPartner : 'Udaan Credit Desk'}
                            </span>
                          </div>
                          {canDownloadPdf ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setPdfModalApp(app)}
                                className="min-h-[36px] px-3 py-1.5 bg-gradient-to-r from-amber-300 to-amber-400 text-slate-950 border border-amber-400/80 font-black rounded-lg flex items-center gap-1"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>PDF</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadOfflineHdDocument(app, websiteCfg)}
                                className="min-h-[36px] px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-amber-300 dark:border-slate-600 text-amber-950 dark:text-slate-200 font-bold rounded-lg"
                                title="Save Offline HTML"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 shrink-0">
                              {t('Unlocks on Sanction', 'अप्रूवल पर खुलेगा')}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {clientNotifications.length > 0 && (
                  <div className="space-y-2">
                    <strong className="text-slate-800 dark:text-slate-200 block">Official Mail &amp; Dispatch Inbox</strong>
                    {clientNotifications.map((notif) => (
                      <button
                        key={notif.id}
                        type="button"
                        onClick={() => setActiveMailNotif(notif)}
                        className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-amber-400 bg-slate-50/80 dark:bg-slate-800 flex items-center justify-between gap-3 text-left"
                      >
                        <div className="min-w-0">
                          <strong className="text-slate-900 dark:text-white font-bold block truncate">{notif.title}</strong>
                          <span className="text-slate-600 dark:text-slate-300 text-[11px] block truncate">{notif.emailSubject}</span>
                          <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 block mt-0.5">
                            {formatDate(notif.createdAt)} · App #{notif.applicationId}
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              )}
            </div>
          </div>
          );
        })()}

        {/* ==================== TAB 3: FREE CIBIL SCORE, 2-BANK COMPARE, EMI & REPAYMENT PLANNER ==================== */}
        {effectiveSubTab === 'calculator' && canShowCibil && (
          <div className="space-y-6">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
                  {t('Zero Hard Inquiry · Soft Credit Bureau Check', 'बिना स्कोर घटाए · मुफ्त क्रेडिट रिपोर्ट')}
                </span>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                  {t('Free CIBIL Score, Bank Compare & EMI Planner', 'फ्री CIBIL स्कोर, बैंक तुलना और EMI प्लानर')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => openEligibilityFlow()}
                className="min-h-[40px] px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-xl shrink-0"
              >
                {t('Check Loan Eligibility →', 'लोन पात्रता जांचें →')}
              </button>
            </div>
            {appConfig.showCibilChecker === false &&
              appConfig.showBankCompare === false &&
              appConfig.showEmiCalculator === false &&
              appConfig.showRepaymentPlanner === false && (
                <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
                  <strong className="text-base font-extrabold text-slate-900 dark:text-white block">
                    {t('CIBIL & EMI Tools Paused by Admin Desk', 'CIBIL और EMI टूल एडमिन द्वारा बंद हैं')}
                  </strong>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t(
                      'These calculators are temporarily disabled in Client App Controls.',
                      'एडमिन पैनल से यह सेक्शन अस्थायी रूप से बंद किया गया है।'
                    )}
                  </p>
                </div>
              )}

            {/* 1. FINTECH SEMICIRCLE CREDIT SCORE & REPORT METER */}
            {appConfig.showCibilChecker !== false && (
              <>
                <CreditHealthSemicircleCard
                  score={softCibilScore}
                  clientPhone={client.phone}
                  matchedCount={matchedBanksCount}
                  totalPartners={partners.length}
                  onCibilChange={setSoftCibilScore}
                  onApplyBest={() =>
                    onApplyProduct(
                      'Personal Loan',
                      softEstimatedEligibility,
                      showPartners ? client.preferredPartner : 'Best Match'
                    )
                  }
                />

                {/* 1A. FINANCIAL DASHBOARD CIBIL BUREAU REPORT (Payment History, Credit Mix, Age of Accounts) */}
                <CibilBureauReportCard
                  score={softCibilScore}
                  panNumber={cibilPanInput}
                  clientName={`${client.firstName} ${client.lastName}`}
                  existingMonthlyEmi={softExistingEmi}
                  activeLoanCount={clientApps.length}
                  onCheckEligibility={() => openEligibilityFlow('cibil')}
                />

                {/* 1B. PAN & INCOME QUICK UPDATE BAR */}
                <div className="bg-gradient-to-br from-[#FFFDF7] via-[#FFF8E1] to-[#FEF3C7]/85 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 text-slate-900 dark:text-white rounded-3xl border border-amber-300 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-xs">
                  {isKycProfileLocked && (
                    <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>
                        {t(
                          'PAN & Income Verified & Locked by Admin — editing disabled until Admin enables update.',
                          'PAN और आय एडमिन द्वारा सत्यापित व लॉक हैं — एडमिन अनुमति के बिना बदलाव बंद है।'
                        )}
                      </span>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs items-end">
                    <div>
                      <label className="text-amber-950 dark:text-slate-300 font-semibold block mb-1">
                        {t('PAN Card Number (Soft Link)', 'PAN नंबर (सॉफ्ट मैच)')}
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          maxLength={10}
                          disabled={isKycProfileLocked}
                          value={cibilPanInput}
                          onChange={(e) => setCibilPanInput(e.target.value.toUpperCase())}
                          placeholder="ABCDE1234F"
                          className="flex-1 min-h-[44px] px-3 py-2 bg-white dark:bg-slate-900 border border-amber-300 dark:border-slate-700 rounded-xl font-mono font-bold text-base sm:text-sm text-slate-950 dark:text-white uppercase focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                        {isKycProfileLocked ? (
                          <span className="min-h-[44px] px-3 py-2 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold rounded-xl shrink-0 border border-emerald-300 dark:border-emerald-700 inline-flex items-center gap-1">
                            <Lock className="w-3.5 h-3.5" />
                            <span>{t('Locked', 'लॉक')}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={handleSavePanFromCibil}
                            className="min-h-[44px] px-3.5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-xl shrink-0 border border-amber-500/60"
                          >
                            {t('Save', 'सेव')}
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="text-amber-950 dark:text-slate-300 font-semibold block mb-1">
                        {t('Monthly Net Income (₹)', 'मासिक इन-हैंड आय (₹)')}
                      </label>
                      <input
                        type="number"
                        min={10000}
                        step={5000}
                        disabled={isKycProfileLocked}
                        value={softMonthlyIncome}
                        onChange={(e) => setSoftMonthlyIncome(Math.max(10000, Number(e.target.value) || 15000))}
                        className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-900 border border-amber-300 dark:border-slate-700 rounded-xl font-mono font-bold text-base sm:text-sm text-amber-950 dark:text-amber-300 focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                      />
                    </div>

                    <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-900 border border-amber-300/80 dark:border-slate-800">
                      <span className="text-[10px] text-amber-800 dark:text-slate-400 font-semibold block">Estimated Loan Cap</span>
                      <strong className="font-mono text-base font-black text-amber-950 dark:text-amber-400 tabular-nums">
                        {formatINR(softEstimatedEligibility)}
                      </strong>
                    </div>

                    <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-900 border border-emerald-200 dark:border-slate-800">
                      <span className="text-[10px] text-slate-600 dark:text-slate-400 font-semibold block">
                        Safe Monthly EMI · FOIR {softFoirPct}%
                      </span>
                      <strong className="font-mono text-base font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatINR(softMaxSafeEmi)}/mo
                      </strong>
                    </div>
                  </div>

                  {profileSavedToast && (
                    <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950 border border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300 font-semibold text-xs">
                      PAN &amp; Income posture saved to your Udaan Finance profile!
                    </div>
                  )}
                </div>

                {/* 2. LIVE 8-PARTNER PRE-MATCH SLIDER MATRIX */}
                <CreditFoirReadinessCard
                  income={softMonthlyIncome}
                  existingEmis={softExistingEmi}
                  cibilScore={softCibilScore}
                  panNumber={cibilPanInput}
                  salaryBank={clientApps[0]?.financials.salaryCreditBank || 'HDFC / ICICI Salary Account'}
                  onApplyWithPartner={(partnerName) =>
                    onApplyProduct(
                      'Personal Loan',
                      softEstimatedEligibility,
                      showPartners ? partnerName : 'Best Match'
                    )
                  }
                />
              </>
            )}

            {/* 3. MOBILE-FRIENDLY 2-BANK SIDE-BY-SIDE COMPARE */}
            {showPartners && appConfig.showBankCompare !== false && bankAData && bankBData && (
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400 flex items-center gap-1.5">
                      <Scale className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      <span>{t('Quick 2-Bank Side-by-Side Compare', '2 बैंकों की सीधी तुलना करें')}</span>
                    </span>
                    <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                      Compare Interest, Min CIBIL &amp; Approval Speed
                    </h3>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">Bank / NBFC #1</label>
                    <select
                      value={compareBankA}
                      onChange={(e) => setCompareBankA(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold text-slate-900 dark:text-white text-base sm:text-xs"
                    >
                      {partners.map((p) => (
                        <option key={p.id} value={p.name}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">Bank / NBFC #2</label>
                    <select
                      value={compareBankB}
                      onChange={(e) => setCompareBankB(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold text-slate-900 dark:text-white text-base sm:text-xs"
                    >
                      {partners.map((p) => (
                        <option key={p.id} value={p.name}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  {[bankAData, bankBData].map((b, idx) => (
                    <div
                      key={`${b.id}-${idx}`}
                      className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-2.5">
                        <PartnerLogo partner={b.name} size="sm" variant="full" />
                        <div className="space-y-1.5 pt-2 border-t border-slate-200/80 dark:border-slate-700">
                          <div>
                            <span className="text-[10px] text-slate-400 dark:text-slate-500 block">Max Loan</span>
                            <strong className="font-mono font-bold text-slate-900 dark:text-white">{b.maxAmount}</strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 dark:text-slate-500 block">Min CIBIL</span>
                            <strong
                              className={`font-mono font-bold ${
                                softCibilScore >= b.minCibil ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {b.minCibil}+ ({softCibilScore >= b.minCibil ? 'Match ✓' : 'Low'})
                            </strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 dark:text-slate-500 block">Interest Range</span>
                            <strong className="font-mono text-slate-800 dark:text-slate-200">{b.interestRange}</strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 dark:text-slate-500 block">Speed</span>
                            <strong className="text-slate-800 dark:text-slate-200">{b.turnaroundTime.split('(')[0]}</strong>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onApplyProduct('Personal Loan', softEstimatedEligibility, b.name)}
                        className="w-full min-h-[42px] py-2 bg-gradient-to-r from-amber-300 to-amber-400 hover:from-amber-400 hover:to-amber-400 text-slate-950 border border-amber-400/80 font-bold rounded-xl text-[11px]"
                      >
                        Apply {b.name.split(' ')[0]} →
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 4. FLEXIBLE EMI & RBI KFS TRANSPARENCY CALCULATOR + RECHARTS INTEREST VS TENURE */}
            {appConfig.showEmiCalculator !== false && (
              <div className="bg-amber-50/60 dark:bg-amber-950/20 rounded-3xl border border-amber-200 dark:border-amber-800/50 p-5 sm:p-7 space-y-6 shadow-xs">
                <div className="space-y-1">
                  <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                    {showRbi
                      ? t('Flexible EMI Tenures & RBI KFS Cost', 'आसान EMI और पूरा खर्च कैलकुलेटर')
                      : t('Flexible EMI Tenures & Total KFS Cost', 'आसान EMI और पूरा खर्च कैलकुलेटर')}
                  </h2>
                  <p className="text-sm font-semibold text-teal-700 dark:text-teal-400">
                    {zeroFee
                      ? 'Repay in 6 to 60 months · ₹0 Zero Processing Fee'
                      : 'Repay in 6 to 60 months · Zero hidden charges'}
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                  <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-5 flex flex-col justify-between">
                    <div className="space-y-5">
                      <div>
                        <div className="flex items-center justify-between text-xs mb-2">
                          <span className="font-semibold text-slate-600 dark:text-slate-300">Select Loan Amount</span>
                          <strong className="font-mono text-base font-black text-slate-900 dark:text-white tabular-nums">
                            {formatINR(sliderAmount)}
                          </strong>
                        </div>
                        <input
                          type="range"
                          min={25000}
                          max={Math.max(1000000, client.preApprovedLimit)}
                          step={25000}
                          value={sliderAmount}
                          onChange={(e) => setSliderAmount(Number(e.target.value))}
                          className="w-full accent-teal-600 h-2 bg-slate-200 dark:bg-slate-700 rounded-lg cursor-pointer"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-xs mb-2">
                          <span className="font-semibold text-slate-600 dark:text-slate-300">Months</span>
                          <strong className="font-mono text-base font-black text-teal-700 dark:text-teal-400 tabular-nums">
                            {sliderMonths} Months
                          </strong>
                        </div>
                        <input
                          type="range"
                          min={6}
                          max={60}
                          step={3}
                          value={sliderMonths}
                          onChange={(e) => setSliderMonths(Number(e.target.value))}
                          className="w-full accent-amber-500 h-2 bg-teal-100 dark:bg-slate-700 rounded-lg cursor-pointer"
                        />
                        <div className="flex justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 pt-1.5">
                          <span>6</span>
                          <span>15</span>
                          <span>30</span>
                          <span>45</span>
                          <span>60</span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="p-4 bg-gradient-to-r from-[#FFFDF7] via-[#FEF6DA] to-[#FDE68A] dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 border border-amber-300 dark:border-slate-800 text-slate-950 dark:text-white rounded-2xl flex items-center justify-between gap-3">
                        <div>
                          <span className="text-[11px] text-amber-900 dark:text-slate-400 font-bold block">Estimated Monthly EMI @ {sliderRoi}%</span>
                          <strong className="text-2xl font-black font-mono text-amber-950 dark:text-amber-400 tabular-nums">
                            {formatINR(monthlyEmi)}
                          </strong>
                        </div>
                        <button
                          onClick={() =>
                            onApplyProduct(
                              'Personal Loan',
                              sliderAmount,
                              showPartners ? client.preferredPartner : 'Best Match'
                            )
                          }
                          className="min-h-[44px] px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-xl transition-colors shrink-0 border border-amber-500/70"
                        >
                          Apply Now
                        </button>
                      </div>

                      {(() => {
                        const effFees = getEffectiveFeePcts(websiteCfg);
                        const totalFeePct = zeroFee
                          ? 0
                          : effFees.standardFeePct * (1 + effFees.gstPct / 100);
                        const feeDed = zeroFee ? 0 : Math.round((sliderAmount * totalFeePct) / 100);
                        const netCred = Math.max(0, sliderAmount - feeDed);
                        return (
                          <div className="p-3.5 bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl grid grid-cols-3 gap-2 text-[11px]">
                            <div>
                              <span className="text-slate-500 dark:text-slate-400 block">Sanctioned Loan</span>
                              <strong className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">{formatINR(sliderAmount)}</strong>
                            </div>
                            <div>
                              <span className="text-slate-500 dark:text-slate-400 block">
                                {zeroFee
                                  ? 'Processing Fee (Zero Fee)'
                                  : `Proc. Fee (${effFees.standardFeePct}%) + ${effFees.gstPct}% GST`}
                              </span>
                              <strong className={`font-mono font-bold tabular-nums ${zeroFee ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                                {zeroFee ? '₹0 (Waived)' : `-${formatINR(feeDed)}`}
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-500 dark:text-slate-400 block">Net Bank Credit</span>
                              <strong className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                                {formatINR(netCred)}
                              </strong>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="lg:col-span-7">
                    <InterestVsTenureChart
                      loanAmount={sliderAmount}
                      selectedMonths={sliderMonths}
                      annualRoi={sliderRoi}
                      isDark={isDark}
                      onSelectMonths={setSliderMonths}
                    />
                  </div>
                </div>
              </div>
            )}
            {/* 5. INTERACTIVE LOAN REPAYMENT & PREPAYMENT PLANNER */}
            {appConfig.showRepaymentPlanner !== false && (
              <div id="loan-repayment-planner">
                <LoanRepaymentPlanner
                  client={client}
                  clientApps={clientApps}
                  defaultRoi={sliderRoi}
                  onRequestBalanceTransfer={(amount) =>
                    onApplyProduct('Personal Loan', amount, showPartners ? 'Axis Bank' : 'Best Match')
                  }
                />
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 4: FINTECH MY ACCOUNT, SETTINGS, QR PASS, UPI & POLICIES ==================== */}
        {effectiveSubTab === 'profile' && (
          <FintechAccountAndSettingsHub
            client={client}
            clientApps={clientApps}
            cibilEnabled={canShowCibil}
            requestedView={profileViewRequest}
            onClientUpdated={onClientUpdated}
            onAppUpdated={() => syncLive()}
            onOpenMyLoan={() => {
              setSubTab('my_loan');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onApplyProduct={onApplyProduct}
            onGoToCibil={openCibilTools}
            onOpenCreditCard={() => {
              setSubTab('home');
              setIsCreditCardCheckerOpen(true);
              window.setTimeout(() => {
                document
                  .getElementById('check-credit-limit-section')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }, 120);
            }}
            onViewLoanStatus={(appId) => openStatusTracker(appId)}
            onLockApp={handleLockPortalNow}
            onLogout={handleSecureLogout}
          />
        )}
        </Suspense>
      </div>

      {/* MOBILE BOTTOM FINTECH NAVIGATION BAR (MIDNIGHT NAVY + GOLD/LIME ACTIVE INDICATOR) */}
      {(() => {
        const mobileNavItems = [
          { id: 'home', label: t('Home', 'होम'), icon: Home },
          ...(appConfig.showCreditCardChecker !== false
            ? [{ id: 'credit_limit', label: t('Credit Limit', 'क्रेडिट'), icon: CreditCard }]
            : []),
          ...(hasMyLoan
            ? [
                {
                  id: 'my_loan',
                  label: t('My Loan', 'मेरा लोन'),
                  icon: Banknote,
                  badge: myLoanApps.length,
                },
              ]
            : []),
          {
            id: 'loans',
            label: t('Status', 'स्टेटस'),
            icon: FileCheck2,
            badge: clientApps.length > 0 ? clientApps.length : unreadNotifCount > 0 ? unreadNotifCount : 0,
          },
          ...(canShowCibil ? [{ id: 'calculator', label: t('CIBIL', 'CIBIL'), icon: Gauge }] : []),
          { id: 'profile', label: t('Profile', 'प्रोफाइल'), icon: User },
        ];
        const mobileNavGridClass =
          mobileNavItems.length >= 6
            ? 'grid-cols-6'
            : mobileNavItems.length === 5
            ? 'grid-cols-5'
            : mobileNavItems.length === 4
            ? 'grid-cols-4'
            : 'grid-cols-3';
        return (
      <nav
        aria-label="Client App Navigation"
        className={`md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#07142B]/95 backdrop-blur-md border-t border-amber-400/25 grid ${mobileNavGridClass} h-[60px] pb-safe shadow-2xl`}
      >
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          const active =
            item.id === 'credit_limit'
              ? isCreditCardCheckerOpen
              : effectiveSubTab === item.id || (item.id === 'home' && effectiveSubTab === 'eligibility');
          return (
            <button
              key={item.id}
              onClick={() => {
                if (item.id === 'credit_limit') {
                  setSubTab('home');
                  setIsCreditCardCheckerOpen(true);
                } else if (item.id === 'profile') {
                  openProfileTab('account');
                } else {
                  setSubTab(item.id as any);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              className={`relative flex flex-col items-center justify-center min-h-[46px] ${
                mobileNavItems.length >= 6 ? 'text-[9px]' : 'text-[10px]'
              } transition-colors ${
                active
                  ? item.id === 'credit_limit'
                    ? 'text-lime-400 font-extrabold'
                    : item.id === 'my_loan'
                    ? 'text-emerald-400 font-extrabold'
                    : 'text-amber-400 font-extrabold'
                  : item.id === 'credit_limit'
                  ? 'text-lime-300/90 hover:text-lime-300 font-bold'
                  : 'text-slate-300 hover:text-white font-semibold'
              }`}
            >
              <div className="relative">
                <Icon
                  className={`w-5 h-5 ${
                    active
                      ? item.id === 'credit_limit'
                        ? 'text-lime-400'
                        : item.id === 'my_loan'
                        ? 'text-emerald-400'
                        : 'text-amber-400'
                      : item.id === 'credit_limit'
                      ? 'text-lime-300'
                      : ''
                  }`}
                />
                {item.badge ? (
                  <span
                    className={`absolute -top-1 -right-2 min-w-[15px] h-[15px] px-1 rounded-full font-mono font-black text-[9px] flex items-center justify-center ${
                      item.id === 'my_loan'
                        ? 'bg-emerald-500 text-white'
                        : 'bg-amber-400 text-slate-950'
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </div>
              <span className="leading-tight mt-0.5 whitespace-nowrap">{item.label}</span>
              {active && (
                <span
                  className={`absolute bottom-0.5 w-9 h-1 rounded-full ${
                    item.id === 'credit_limit'
                      ? 'bg-lime-400'
                      : item.id === 'my_loan'
                      ? 'bg-emerald-400'
                      : 'bg-amber-400'
                  }`}
                />
              )}
            </button>
          );
        })}
      </nav>
        );
      })()}

      {/* Official Mail & Notification Center Modal */}
      <Suspense fallback={null}>
        {activeMailNotif && (
          <OfficialMailAndAlertsModal
            notification={activeMailNotif}
            application={clientApps.find((a) => a.id === activeMailNotif.applicationId) || clientApps[0]}
            onClose={() => setActiveMailNotif(null)}
            onOpenHdPdf={() => {
              const targetApp =
                clientApps.find((a) => a.id === activeMailNotif.applicationId) || clientApps[0];
              setActiveMailNotif(null);
              if (targetApp) setPdfModalApp(targetApp);
            }}
          />
        )}

        {/* HD Sanction Letter / Application Dossier PDF Modal */}
        {pdfModalApp && (
          <SanctionLetterModal
            application={pdfModalApp}
            onClose={() => setPdfModalApp(null)}
          />
        )}
      </Suspense>

      {/* HERO CAROUSEL PHOTO GALLERY VIEWER MODAL (VIEW ALL 3 CURATED RBI / MILESTONE SLIDES) */}
      {isHeroGalleryOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setIsHeroGalleryOpen(false)}
        >
          <div
            className="w-full sm:max-w-xl bg-[#07142B] text-white rounded-t-3xl sm:rounded-3xl border border-amber-400/40 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Landmark className="w-4 h-4 text-emerald-400 shrink-0" />
                <strong className="text-sm font-black text-white">
                  {showPartners
                    ? showRbi
                      ? t('Udaan Finance · RBI Partner Highlights', 'Udaan Finance · RBI पार्टनर हाइलाइट्स')
                      : t('Udaan Finance · Partner Highlights', 'Udaan Finance · पार्टनर हाइलाइट्स')
                    : t('Udaan Finance · Credit Highlights', 'Udaan Finance · लोन हाइलाइट्स')}
                </strong>
              </div>
              <button
                type="button"
                onClick={() => setIsHeroGalleryOpen(false)}
                aria-label="Close gallery"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              {[
                {
                  idx: 0,
                  img: heroMilestoneHorizon,
                  tag: showPartners
                    ? showRbi
                      ? 'RBI Regulated NBFC / Bank Network'
                      : 'Verified NBFC / Bank Partner Network'
                    : zeroFee
                    ? '₹0 Zero Processing Fee · Digital Credit Desk'
                    : 'Verified Digital Lending Desk',
                  title: 'Financial Support for Every Milestone',
                  desc: showPartners
                    ? `Pre-Approved offers up to ${formatINR(Math.max(client.preApprovedLimit || 0, softEstimatedEligibility))} across ${partners.length} ${showRbi ? 'RBI-licensed partners' : 'authorized partners'}.`
                    : `Pre-Approved offers up to ${formatINR(Math.max(client.preApprovedLimit || 0, softEstimatedEligibility))} with fast digital KYC & direct credit.`,
                },
                {
                  idx: 1,
                  img: heroInstantSanctionSunrise,
                  tag: zeroFee
                    ? '₹0 Processing Fee · ₹10,000 – ₹1,00,000 Instant'
                    : '100% Paperless · ₹10,000 – ₹1,00,000 Instant',
                  title: 'Instant Cash Loan in Minutes',
                  desc: 'Fast digital Aadhaar & PAN e-Sign approval from ₹10,000 to ₹1,00,000 with direct IMPS bank credit.',
                },
                {
                  idx: 2,
                  img: heroRbiLowInterest,
                  tag: zeroFee
                    ? '₹0 Zero Processing Fee · Zero Advance Fee'
                    : 'Zero Advance Fee · Verified KFS',
                  title: showRbi
                    ? `Rates From ${websiteCfg.kfsStandardRoi}% p.a. & RBI KFS`
                    : `Rates From ${websiteCfg.kfsStandardRoi}% p.a. & Verified KFS`,
                  desc: zeroFee
                    ? 'Every loan comes with ₹0 Zero Processing Fee, transparent Key Fact Statement and direct bank transfer.'
                    : 'Every loan comes with a transparent Key Fact Statement and direct bank transfer with ₹0 upfront charges.',
                },
              ].map((item) => (
                <div
                  key={item.idx}
                  onClick={() => setHeroSlideIdx(item.idx)}
                  className={`rounded-2xl overflow-hidden border transition-all cursor-pointer ${
                    heroSlideIdx === item.idx
                      ? 'border-amber-400 ring-2 ring-amber-400/30 bg-[#0B1D3B]'
                      : 'border-white/15 bg-[#091731] hover:border-amber-300/60'
                  }`}
                >
                  <div className="relative h-40 sm:h-48 w-full overflow-hidden">
                    <img
                      src={item.img}
                      alt={item.title}
                      className="w-full h-full object-cover object-right"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#07142B] via-[#07142B]/80 to-transparent" />
                    <div className="absolute inset-0 p-4 flex flex-col justify-end max-w-sm">
                      <span className="inline-flex items-center gap-1 self-start px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[10px] font-bold mb-1.5">
                        <ShieldCheck className="w-3 h-3 text-emerald-400" />
                        <span>{item.tag}</span>
                      </span>
                      <strong className="text-base font-black text-white leading-tight">
                        {item.title}
                      </strong>
                      <p className="text-[11px] text-slate-200 mt-1 leading-snug">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                </div>
              ))}

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsHeroGalleryOpen(false);
                    onApplyProduct('Instant Cash Loan', 50000, showPartners ? 'Si Creva Capital' : 'Best Match');
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
                >
                  <Zap className="w-4 h-4" />
                  <span>{t('Instant ₹10K–₹1L →', 'तुरंत ₹10K–₹1L लोन →')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsHeroGalleryOpen(false);
                    openEligibilityFlow();
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
                >
                  <span>{t('Check Eligibility →', 'पात्रता जांचें →')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 24x7 WHATSAPP HELPDESK & HEADPHONES SUPPORT MODAL */}
      {isHelpDeskOpen && (() => {
        const cleanHelpDigits = (websiteCfg.helplinePhone || '918957664968').replace(/\D/g, '');
        const waDeskPhone =
          cleanHelpDigits.length >= 10 ? `91${cleanHelpDigits.slice(-10)}` : '918957664968';
        const rmLead = websiteCfg.rmDirectory?.[0];
        const rmName = rmLead?.name || 'Shivam Singh Rajput';
        const deskEmail = websiteCfg.supportEmail || 'creditdesk@udaanloan.in';
        const whatsappHelpHref =
          websiteCfg.whatsappLink || 'https://wa.me/message/574JER75TNRRF1';
        const whatsappQrSrc =
          websiteCfg.whatsappQrImage ||
          '/assets/aistudio/WhatsApp_Image_2026-12-02_at_9.18.33_AM_e62c3880.jpeg';
        const fbName = websiteCfg.facebookPageName || 'Udaan Finance Loan';
        const fbHref =
          websiteCfg.facebookUrl ||
          'https://www.facebook.com/search/top/?q=Udaan%20Finance%20Loan';
        const igHandle = (websiteCfg.instagramHandle || 'udaan.finserv').replace(/^@/, '');
        const igHref =
          websiteCfg.instagramUrl || `https://www.instagram.com/${igHandle}/`;

        const queryTopics = [
          'Instant ₹10,000 – ₹1,00,000 Loan Inquiry',
          showPartners
            ? showRbi
              ? 'Check Eligibility & 8 RBI Bank Match'
              : 'Check Eligibility & 8 Partner Match'
            : 'Check Loan Eligibility & Limit',
          'Document Upload / Selfie KYC Help',
          'Sanction Letter & Approval Status',
          'Post-Approval Disbursal & Bank Credit',
          canShowCibil ? 'ROI, EMI & CIBIL Clarification' : 'ROI, EMI & ₹0 Processing Fee',
        ];

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setIsHelpDeskOpen(false)}
          >
            <div
              className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-amber-300 dark:border-slate-700 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Navy + Emerald WhatsApp HelpDesk Header */}
              <div className="px-5 py-4 bg-gradient-to-r from-[#07142B] via-[#0E2549] to-[#07142B] text-white flex items-center justify-between gap-3 border-b border-amber-400/30">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[#25D366] text-white flex items-center justify-center shadow-md shrink-0">
                    {/* Official WhatsApp Vector Emblem */}
                    <svg viewBox="0 0 32 32" className="w-6 h-6 fill-current" aria-hidden="true">
                      <path d="M16 3C8.832 3 3 8.832 3 16c0 2.49.708 4.918 2.046 7.015L3.4 28.6l5.744-1.608A12.94 12.94 0 0 0 16 29c7.168 0 13-5.832 13-13S23.168 3 16 3zm0 23.625c-2.203 0-4.35-.62-6.197-1.792l-.444-.28-3.41.955.974-3.32-.298-.463A10.57 10.57 0 0 1 5.375 16c0-5.859 4.766-10.625 10.625-10.625S26.625 10.141 26.625 16 21.859 26.625 16 26.625zm5.825-7.957c-.319-.16-1.889-.932-2.182-1.038-.293-.107-.506-.16-.719.16-.213.319-.826 1.038-1.012 1.251-.186.213-.373.24-.692.08-.319-.16-1.348-.497-2.568-1.585-.949-.846-1.59-1.891-1.776-2.21-.186-.32-.02-.493.14-.652.143-.143.319-.373.479-.559.16-.186.213-.319.32-.532.106-.213.053-.4-.027-.559-.08-.16-.719-1.732-.985-2.371-.26-.623-.523-.538-.719-.548l-.613-.011c-.213 0-.559.08-.852.4-.293.319-1.118 1.092-1.118 2.664s1.145 3.09 1.305 3.303c.16.213 2.253 3.44 5.458 4.824.762.329 1.357.526 1.821.673.766.243 1.463.209 2.014.127.614-.092 1.889-.772 2.155-1.518.266-.746.266-1.385.186-1.518-.08-.133-.293-.213-.612-.373z" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <strong className="text-sm sm:text-base font-black text-white truncate">
                        {t('WhatsApp HelpDesk & RM', 'WhatsApp हेल्पडेस्क व सहायता')}
                      </strong>
                      <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                    </div>
                    <span className="text-[11px] font-mono text-amber-300 block truncate">
                      {websiteCfg.helplinePhone} · {rmName} (Loan Advisory)
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsHelpDeskOpen(false)}
                  aria-label="Close helpdesk"
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto text-xs">
                <div className="space-y-2">
                  <strong className="text-slate-800 dark:text-slate-100 block">
                    {t('Select Your Query Topic:', 'आपकी क्या समस्या / सवाल है? चुनें:')}
                  </strong>
                  <div className="flex flex-wrap gap-1.5">
                    {queryTopics.map((topic) => (
                      <button
                        key={topic}
                        type="button"
                        onClick={() => setHelpQueryTopic(topic)}
                        className={`px-2.5 py-1.5 rounded-xl font-bold text-[11px] border transition-colors text-left ${
                          helpQueryTopic === topic
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                        }`}
                      >
                        {topic}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {t('Write Extra Note / Question (Optional):', 'अतिरिक्त जानकारी लिखें (वैकल्पिक):')}
                  </label>
                  <textarea
                    rows={2}
                    value={helpCustomNote}
                    onChange={(e) => setHelpCustomNote(e.target.value)}
                    placeholder={t(
                      'e.g. Need ₹50,000 instant loan or help with sanction letter...',
                      'जैसे: ₹50,000 इंस्टेंट लोन या सैंक्शन लेटर की जानकारी चाहिए...'
                    )}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-base sm:text-xs focus:outline-none focus:border-emerald-500"
                  />
                </div>

                {/* Official Credit Desk WhatsApp QR + Direct WhatsApp Visit CTA */}
                <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 flex items-center gap-3">
                  <div className="w-20 h-20 rounded-xl bg-white p-1 border border-emerald-300 dark:border-emerald-700 shrink-0 overflow-hidden shadow-2xs">
                    <img
                      src={whatsappQrSrc}
                      alt="Udaan Finance Credit Desk WhatsApp Business QR"
                      className="w-full h-full object-contain rounded-lg"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <strong className="text-xs font-extrabold text-emerald-950 dark:text-emerald-200 block">
                      Udaan Finance Credit Desk
                    </strong>
                    <span className="text-[11px] text-slate-600 dark:text-slate-300 block leading-snug">
                      {t(
                        'Scan official WhatsApp Business QR or tap below to chat directly with',
                        'कंपनी का ऑफिशियल WhatsApp QR स्कैन करें या नीचे बटन से सीधे बात करें:'
                      )}{' '}
                      <strong className="text-slate-900 dark:text-white">{rmName}</strong>
                    </span>
                    <a
                      href={`mailto:${deskEmail}`}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:underline break-all"
                    >
                      <Mail className="w-3 h-3 shrink-0" />
                      <span>{deskEmail}</span>
                    </a>
                  </div>
                </div>

                {/* Primary Green 1-Tap Official WhatsApp Visit CTA */}
                <a
                  href={whatsappHelpHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#25D366] hover:bg-[#1ebe5d] text-white font-black text-sm flex items-center justify-center gap-2.5 shadow-md transition-colors"
                >
                  <svg viewBox="0 0 32 32" className="w-5 h-5 fill-current shrink-0" aria-hidden="true">
                    <path d="M16 3C8.832 3 3 8.832 3 16c0 2.49.708 4.918 2.046 7.015L3.4 28.6l5.744-1.608A12.94 12.94 0 0 0 16 29c7.168 0 13-5.832 13-13S23.168 3 16 3zm0 23.625c-2.203 0-4.35-.62-6.197-1.792l-.444-.28-3.41.955.974-3.32-.298-.463A10.57 10.57 0 0 1 5.375 16c0-5.859 4.766-10.625 10.625-10.625S26.625 10.141 26.625 16 21.859 26.625 16 26.625z" />
                  </svg>
                  <span>{t('Visit WhatsApp HelpDesk Now →', 'WhatsApp हेल्पडेस्क पर बात करें →')}</span>
                </a>

                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={`tel:+${waDeskPhone}`}
                    className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold flex items-center justify-center gap-1.5"
                  >
                    <PhoneCall className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{t('Call Helpline', 'कॉल हेल्पलाइन')}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      handleQuickRmCallback();
                      setIsHelpDeskOpen(false);
                    }}
                    className="min-h-[42px] px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black flex items-center justify-center gap-1.5"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>{t('15-Min RM Call', '15-मिनट RM कॉल')}</span>
                  </button>
                </div>

                {/* Official Facebook & Instagram Channels */}
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={fbHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 font-bold text-[11px] flex items-center justify-center gap-1.5 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors truncate"
                  >
                    <span>Facebook: {fbName}</span>
                  </a>
                  <a
                    href={igHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-xl bg-pink-50 dark:bg-pink-950/30 border border-pink-200 dark:border-pink-800 text-pink-900 dark:text-pink-200 font-bold text-[11px] flex items-center justify-center gap-1.5 hover:bg-pink-100 dark:hover:bg-pink-900/40 transition-colors truncate"
                  >
                    <span>Instagram: @{igHandle}</span>
                  </a>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsHelpDeskOpen(false);
                    openProfileTab('help');
                  }}
                  className="w-full py-2 text-center font-bold text-amber-800 dark:text-amber-400 hover:underline"
                >
                  {t('Open Full Help Center & Grievance Desk →', 'पूरा हेल्प सेंटर व शिकायत डेस्क खोलें →')}
                </button>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-700">
                  <Suspense fallback={null}>
                    <HelpDeskFAQView lang={lang} compact />
                  </Suspense>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* CELEBRATORY GOLD-THEME APPROVAL OVERLAY (FRAMER MOTION + GOLD CONFETTI) */}
      <AnimatePresence>
        {celebratedApprovedApp && (() => {
          const sanctionedAmt =
            celebratedApprovedApp.sanctionDetails?.sanctionedAmount ||
            celebratedApprovedApp.loanRequest.requestedAmount;
          const approvedRoi =
            celebratedApprovedApp.sanctionDetails?.approvedRoi || websiteCfg.kfsStandardRoi;
          const approvedTenure =
            celebratedApprovedApp.sanctionDetails?.approvedTenureMonths ||
            celebratedApprovedApp.loanRequest.requestedTenureMonths;
          const monthlyEmi =
            celebratedApprovedApp.sanctionDetails?.monthlyEmi ||
            calculateEMI(sanctionedAmt, approvedRoi, approvedTenure);
          const loanId = deriveLoanAccountId(celebratedApprovedApp);

          return (
            <motion.div
              key={`approval-celebration-${celebratedApprovedApp.id}-${approvalConfettiNonce}`}
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-hidden"
              onClick={() => setCelebratedApprovedApp(null)}
            >
              {/* Framer Motion Gold-Theme Confetti Foil & Coin Cascade */}
              {!prefersReducedMotion && (
                <div
                  key={`confetti-layer-${approvalConfettiNonce}`}
                  aria-hidden="true"
                  className="pointer-events-none fixed inset-0 overflow-hidden"
                >
                  {APPROVAL_GOLD_CONFETTI_SHARDS.map((shard) => (
                    <motion.span
                      key={shard.id}
                      initial={{
                        y: -30,
                        x: 0,
                        opacity: 0,
                        scale: 0.5,
                        rotate: 0,
                      }}
                      animate={{
                        y: [0, shard.fallY],
                        x: [0, shard.driftX],
                        opacity: [0, 1, 1, 0],
                        scale: [0.6, 1.1, 0.9],
                        rotate: shard.rotateEnd,
                      }}
                      transition={{
                        duration: shard.duration,
                        delay: shard.delay,
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      style={{
                        left: `${shard.startXPercent}%`,
                        top: '4%',
                        width: shard.width,
                        height: shard.height,
                        backgroundColor: shard.color,
                        borderRadius:
                          shard.shape === 'coin'
                            ? '9999px'
                            : shard.shape === 'diamond'
                            ? '2px'
                            : '1px',
                        boxShadow: '0 0 10px rgba(251, 191, 36, 0.45)',
                      }}
                      className="absolute"
                    />
                  ))}
                </div>
              )}

              {/* Luxury Midnight Navy & Champagne Gold Approval Card */}
              <motion.div
                initial={
                  prefersReducedMotion
                    ? { opacity: 1 }
                    : { opacity: 0, scale: 0.86, y: 26 }
                }
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.92, y: 16 }
                }
                transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                onClick={(e) => e.stopPropagation()}
                className="relative w-full max-w-md rounded-3xl overflow-hidden bg-gradient-to-br from-[#07142B] via-[#0B2042] to-[#07142B] text-white border border-amber-400/70 shadow-2xl"
              >
                {/* Diagonal Gold Sheen Sweep */}
                {!prefersReducedMotion && (
                  <motion.div
                    aria-hidden="true"
                    initial={{ x: '-130%', opacity: 0 }}
                    animate={{ x: '240%', opacity: [0, 0.45, 0] }}
                    transition={{ duration: 1.4, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
                    className="pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-amber-300/25 to-transparent -skew-x-12"
                  />
                )}

                <button
                  type="button"
                  onClick={() => setCelebratedApprovedApp(null)}
                  aria-label="Close approval celebration"
                  className="absolute top-3.5 right-3.5 z-20 min-h-[38px] min-w-[38px] rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="relative z-10 p-6 sm:p-7 text-center space-y-5">
                  {/* Animated Gold Medallion Crest with Expanding Pulse Rings */}
                  <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
                    {!prefersReducedMotion && (
                      <>
                        <motion.span
                          initial={{ scale: 0.7, opacity: 0.9 }}
                          animate={{ scale: 1.9, opacity: 0 }}
                          transition={{ duration: 1.3, repeat: Infinity, repeatDelay: 0.5, ease: 'easeOut' }}
                          className="absolute inset-1 rounded-full border-2 border-amber-400/80"
                        />
                        <motion.span
                          initial={{ scale: 0.7, opacity: 0.65 }}
                          animate={{ scale: 2.25, opacity: 0 }}
                          transition={{ duration: 1.5, delay: 0.25, repeat: Infinity, repeatDelay: 0.5, ease: 'easeOut' }}
                          className="absolute inset-1 rounded-full border border-amber-300/60"
                        />
                      </>
                    )}
                    <motion.div
                      initial={prefersReducedMotion ? false : { scale: 0.4, rotate: -18 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={{ type: 'spring', stiffness: 360, damping: 16, delay: 0.08 }}
                      className="relative z-10 w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-300 via-amber-400 to-amber-600 text-slate-950 border-2 border-amber-200 shadow-lg flex items-center justify-center"
                    >
                      <svg viewBox="0 0 36 36" className="w-9 h-9" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <motion.circle
                          cx="18"
                          cy="18"
                          r="14"
                          stroke="#07142B"
                          strokeOpacity="0.3"
                          strokeWidth="2"
                          initial={prefersReducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 0.5, delay: 0.1 }}
                        />
                        <motion.path
                          d="M11 18.5L15.8 23.2L25.5 13"
                          stroke="#07142B"
                          strokeWidth="3.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          initial={prefersReducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 0.45, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
                        />
                      </svg>
                    </motion.div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-amber-300 block">
                      {t('Loan Approved', 'लोन स्वीकृत')} · {loanId}
                    </span>
                    <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight text-balance">
                      {t(
                        'Congratulations! Your Loan Is Approved',
                        'बधाई हो! आपका लोन अप्रूव हो गया है'
                      )}
                    </h2>
                    <p className="text-xs text-slate-300">
                      {showPartners ? celebratedApprovedApp.assignedPartner : 'Udaan Finance Credit Desk'} · App{' '}
                      <span className="font-mono text-amber-200">{celebratedApprovedApp.id}</span>
                    </p>
                  </div>

                  {/* Sanctioned Figures Grid */}
                  <div className="grid grid-cols-3 gap-2 text-left bg-white/8 border border-amber-400/35 rounded-2xl p-3">
                    <div>
                      <span className="text-[10px] text-amber-200/80 block">
                        {t('Approved Limit', 'मंज़ूर राशि')}
                      </span>
                      <strong className="font-mono text-sm sm:text-base font-black text-amber-300 tabular-nums">
                        {formatINR(sanctionedAmt)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-amber-200/80 block">
                        {t('Monthly EMI', 'मासिक EMI')}
                      </span>
                      <strong className="font-mono text-sm sm:text-base font-black text-white tabular-nums">
                        {formatINR(monthlyEmi)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-amber-200/80 block">
                        {t('ROI & Tenure', 'ब्याज व अवधि')}
                      </span>
                      <strong className="font-mono text-xs sm:text-sm font-bold text-emerald-300 tabular-nums">
                        {approvedRoi.toFixed(1)}% · {approvedTenure}m
                      </strong>
                    </div>
                  </div>

                  {/* Primary Gold CTAs */}
                  <div className="space-y-2 pt-1">
                    {(celebratedApprovedApp.disbursalChecklist?.docFeeEnabledByAdmin === true ||
                      appConfig.enableDocFeePaymentPage === true) &&
                      celebratedApprovedApp.disbursalChecklist?.docFeeStatus !== 'Verified Paid' && (
                        <button
                          type="button"
                          onClick={() => {
                            setCelebratedApprovedApp(null);
                            openProfileTab('disbursal_desk');
                          }}
                          className="w-full min-h-[46px] px-5 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-lg transition-all active:scale-[0.99]"
                        >
                          <QrCode className="w-4 h-4 shrink-0" />
                          <span>
                            {t(
                              `Pay ₹${celebratedApprovedApp.disbursalChecklist?.docFeeAmount ?? appConfig.documentationFeeAmount ?? 999} Company QR Fee Now →`,
                              `₹${celebratedApprovedApp.disbursalChecklist?.docFeeAmount ?? appConfig.documentationFeeAmount ?? 999} कंपनी QR फीस अभी भरें →`
                            )}
                          </span>
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() => {
                        setCelebratedApprovedApp(null);
                        setSubTab('my_loan');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="w-full min-h-[46px] px-5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-400 hover:from-amber-400 hover:to-yellow-500 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-lg transition-all active:scale-[0.99]"
                    >
                      <Award className="w-4 h-4 shrink-0" />
                      <span>{t('Open My Loan Vault →', 'माय लोन वॉल्ट खोलें →')}</span>
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const target = celebratedApprovedApp;
                          setCelebratedApprovedApp(null);
                          setPdfModalApp(target);
                        }}
                        className="min-h-[42px] px-3 py-2 rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <span>{t('View Sanction PDF', 'सैंक्शन PDF')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setApprovalConfettiNonce((n) => n + 1);
                          if (!prefersReducedMotion) {
                            fireGoldThemeConfettiBurst();
                          }
                        }}
                        className="min-h-[42px] px-3 py-2 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/45 text-amber-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Zap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <span>{t('Replay Gold Confetti', 'फिर जश्न मनाएं')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
    <OnboardingVerificationGate
      client={client}
      enabled={appConfig.requireOnboardingVerificationGate !== false}
      forceOpen={isVerificationGateOpen}
      onCloseForceOpen={() => setIsVerificationGateOpen(false)}
      onClientUpdated={onClientUpdated}
      onLogout={handleSecureLogout}
    />
    </BiometricLockGate>
  );
};
