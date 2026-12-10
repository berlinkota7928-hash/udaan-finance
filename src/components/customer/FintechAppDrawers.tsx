import React, { useState, useEffect } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  RegisteredClient,
  LoanApplication,
  LendingPartnerName,
  WebsiteCmsConfig,
  AppAdminConfig,
} from '../../types/loan';
import {
  getPartnersConfig,
  getShowLendingPartners,
  getWebsiteConfig,
  getAppConfig,
  getLoginSecurityLogs,
  addCallbackRequest,
  updateRegisteredClient,
  updateApplication,
  addClientNotification,
  buildNotificationForApplication,
  formatFormalEmailText,
  buildPremiumBankingEmailHtml,
  clearClientSession,
} from '../../utils/storage';
import {
  getEffectiveFeePcts,
  isZeroProcessingFeeActive,
  sanitizeCustomerCopy,
  shouldShowRbi,
} from '../../utils/presentationFilter';
import { getOrCreateDeviceFingerprint, recordClientSecurityEvent } from '../../utils/fraudTelemetry';
import { formatDate, formatINR } from '../../utils/formatters';
import {
  buildQrMatrixCells,
  computeInterestScheduleMeta,
  deriveLoanAccountId,
  deriveUniqueQrToken,
} from '../../utils/hdDocumentGenerator';
import {
  emitFinTechWebhookEvent,
  resolveBankFromIfsc,
  sendTransactionalEmailApi,
  verifyBankPennyDropApi,
} from '../../utils/webhookClient';
import { useLanguage } from '../../utils/i18n';
import { PartnerLogo } from '../common/BankLogos';
import { UdaanBlueLogo } from '../common/UdaanBlueLogo';
import { UdaanQrPassSvg, downloadBorrowerQrPassPng } from '../common/UdaanQrPassSvg';
import { MobileSlideTrack } from '../common/MobileSlideTrack';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { LiveSyncStatusIndicator } from '../common/LiveSyncStatusIndicator';
import {
  CompanyDocFeePaymentCard,
  PostSanctionDisbursalFlow,
  RmDigitalIdAndGrievanceDesk,
} from './LoanReadinessAndServicing';
import { KycDocumentWizard, buildRequiredKycChecklist } from './KycDocumentWizard';
import { DevicePushAlertCard } from './DevicePushAlertCard';
import { HelpDeskFAQView } from './HelpDeskFAQView';
import {
  getBiometricPrefs,
  saveBiometricPrefs,
  enrollDeviceBiometricPasskey,
  lockPortalBiometricSession,
} from '../../utils/biometricAuth';
import {
  CloudAuthState,
  getCloudAuthState,
  signInWithGoogleCloud,
  signOutFromGoogleCloud,
} from '../../utils/cloudSync';
import {
  ChevronRight,
  ChevronLeft,
  QrCode,
  Wallet,
  Gift,
  Gauge,
  Star,
  HelpCircle,
  Settings,
  SlidersHorizontal,
  Info,
  Scale,
  ShieldAlert,
  Building2,
  Languages,
  LogOut,
  Download,
  Copy,
  Check,
  Edit3,
  PhoneCall,
  Sparkles,
  BadgeCheck,
  ShieldCheck,
  ArrowRight,
  AlertCircle,
  CreditCard,
  Fingerprint,
  UploadCloud,
  Lock,
  KeyRound,
  ChevronDown,
  ChevronUp,
  Landmark,
  FileCheck2,
  Banknote,
  CheckCircle2,
  Clock,
  Unlock,
  Mail,
} from 'lucide-react';

/* ==================== LOCAL CLIENT PREFERENCES STORE ==================== */

interface ClientMobilePrefs {
  upiId: string;
  promoAlertsEnabled: boolean;
  udaanPoints: number;
  softCheckedDone: boolean;
}

function getClientMobilePrefs(clientId: string): ClientMobilePrefs {
  const defaultPts = getAppConfig().defaultRewardPoints ?? 250;
  try {
    const raw = localStorage.getItem(`udaan_client_prefs_${clientId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        upiId: parsed.upiId || '',
        promoAlertsEnabled: parsed.promoAlertsEnabled !== false,
        udaanPoints: typeof parsed.udaanPoints === 'number' ? parsed.udaanPoints : defaultPts,
        softCheckedDone: !!parsed.softCheckedDone,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    upiId: '',
    promoAlertsEnabled: true,
    udaanPoints: defaultPts,
    softCheckedDone: false,
  };
}

function saveClientMobilePrefs(clientId: string, prefs: ClientMobilePrefs): void {
  try {
    localStorage.setItem(`udaan_client_prefs_${clientId}`, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

/* ==================== 1. ONBOARDING PROGRESS RING CARD (SCREENSHOT 1) ==================== */

interface OnboardingProgressCardProps {
  client: RegisteredClient;
  hasLoanFile: boolean;
  activeStep?: 'eligibility' | 'kyc' | 'profile';
  onGoEligibility: () => void;
  onGoKyc: () => void;
  onGoProfile: () => void;
}

export const OnboardingProgressCard: React.FC<OnboardingProgressCardProps> = ({
  client,
  hasLoanFile,
  activeStep,
  onGoEligibility,
  onGoKyc,
  onGoProfile,
}) => {
  const { t } = useLanguage();
  const hasPan = !!(client.panNumber && client.panNumber.trim().length >= 8);
  const kycVerified = client.kycStatus === 'Verified' || hasPan;

  // Step completion scoring
  const step1Done = client.monthlySalary >= 10000;
  const step2Done = kycVerified;
  const step3Done = hasLoanFile || (step1Done && step2Done && Boolean(client.city));

  const pct =
    step1Done && step2Done && step3Done
      ? 100
      : step1Done && step2Done
      ? 67
      : step1Done
      ? 33
      : 0;

  const radius = 21;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (pct / 100) * circumference;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3.5 shadow-2xs flex items-center gap-3 sm:gap-5">
      {/* Progress Ring */}
      <div className="relative w-13 h-13 shrink-0 flex items-center justify-center">
        <svg className="w-13 h-13 -rotate-90" viewBox="0 0 52 52">
          <circle
            cx="26"
            cy="26"
            r={radius}
            fill="none"
            className="stroke-slate-200 dark:stroke-slate-700"
            strokeWidth="4"
          />
          <circle
            cx="26"
            cy="26"
            r={radius}
            fill="none"
            stroke={pct === 100 ? '#10b981' : '#f59e0b'}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
          />
        </svg>
        <span className="absolute font-mono text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums">
          {pct}%
        </span>
      </div>

      {/* Connected 3-Node Horizontal Stepper Track */}
      <div className="relative flex-1 grid grid-cols-3 gap-1 text-center items-start">
        <div
          className="absolute top-[13px] left-[17%] right-[17%] h-0.5 bg-slate-200 dark:bg-slate-700 pointer-events-none"
          aria-hidden="true"
        />

        <button
          type="button"
          onClick={onGoEligibility}
          className="relative z-10 flex flex-col items-center gap-1 min-h-[44px] group"
        >
          <span
            className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black border-2 transition-all ${
              step1Done
                ? 'bg-amber-400 border-amber-500 text-slate-950'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-400'
            } ${activeStep === 'eligibility' ? 'ring-2 ring-amber-400 ring-offset-2 dark:ring-offset-slate-900' : ''}`}
          >
            {step1Done ? '✓' : '1'}
          </span>
          <span
            className={`text-[11px] leading-tight transition-colors ${
              activeStep === 'eligibility'
                ? 'font-extrabold text-slate-950 dark:text-amber-300 underline decoration-amber-400 decoration-2 underline-offset-4'
                : 'font-semibold text-slate-800 dark:text-slate-200 group-hover:text-amber-700 dark:group-hover:text-amber-400'
            }`}
          >
            {t('Check Eligibility', 'पात्रता')}
          </span>
        </button>

        <button
          type="button"
          onClick={onGoKyc}
          className="relative z-10 flex flex-col items-center gap-1 min-h-[44px] group"
        >
          <span
            className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black border-2 transition-all ${
              step2Done
                ? 'bg-emerald-500 border-emerald-600 text-white'
                : 'bg-white dark:bg-slate-900 border-amber-400 text-amber-700 dark:text-amber-400'
            } ${activeStep === 'kyc' ? 'ring-2 ring-emerald-500 ring-offset-2 dark:ring-offset-slate-900' : ''}`}
          >
            {step2Done ? '✓' : '2'}
          </span>
          <span
            className={`text-[11px] leading-tight transition-colors ${
              activeStep === 'kyc'
                ? 'font-extrabold text-emerald-800 dark:text-emerald-400 underline decoration-emerald-500 decoration-2 underline-offset-4'
                : step2Done
                ? 'font-semibold text-slate-800 dark:text-slate-200'
                : 'font-semibold text-amber-800 dark:text-amber-400 group-hover:text-amber-600'
            }`}
          >
            {t('KYC', 'KYC पूरा करें')}
          </span>
        </button>

        <button
          type="button"
          onClick={onGoProfile}
          className="relative z-10 flex flex-col items-center gap-1 min-h-[44px] group"
        >
          <span
            className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black border-2 transition-all ${
              step3Done
                ? 'bg-emerald-500 border-emerald-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400'
            } ${activeStep === 'profile' ? 'ring-2 ring-emerald-500 ring-offset-2 dark:ring-offset-slate-900' : ''}`}
          >
            {step3Done ? '✓' : '3'}
          </span>
          <span
            className={`text-[11px] leading-tight transition-colors ${
              activeStep === 'profile'
                ? 'font-extrabold text-emerald-800 dark:text-emerald-400 underline decoration-emerald-500 decoration-2 underline-offset-4'
                : 'font-semibold text-slate-700 dark:text-slate-300 group-hover:text-amber-700 dark:group-hover:text-amber-400'
            }`}
          >
            {t('Profile', 'प्रोफाइल')}
          </span>
        </button>
      </div>
    </div>
  );
};

/* ==================== 2. SEMICIRCLE CREDIT SCORE & REPORT METER (SCREENSHOT 2) ==================== */

interface CreditHealthSemicircleProps {
  score: number;
  clientPhone: string;
  matchedCount: number;
  totalPartners: number;
  onCibilChange: (newScore: number) => void;
  onApplyBest: () => void;
}

export const CreditHealthSemicircleCard: React.FC<CreditHealthSemicircleProps> = ({
  score,
  clientPhone,
  matchedCount,
  totalPartners,
  onCibilChange,
  onApplyBest,
}) => {
  const { t } = useLanguage();
  const [showPartners, setShowPartners] = useState<boolean>(() => getShowLendingPartners());
  useEffect(() => {
    const sync = () => setShowPartners(getShowLendingPartners());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);
  const clamped = Math.max(300, Math.min(900, score));
  const normalized = (clamped - 300) / 600; // 0 .. 1
  const needleAngleDeg = -90 + normalized * 180; // -90deg left to +90deg right

  const scoreLabel =
    clamped >= 750
      ? t('Excellent · Prime Banks Open', 'शानदार · सभी बैंक उपलब्ध')
      : clamped >= 650
      ? t('Good · Fast Approval Band', 'अच्छा · तेज़ अप्रूवल बैंड')
      : clamped >= 575
      ? t('Fair · Multi-NBFC Ready', 'मध्यम · NBFC लोन उपलब्ध')
      : t('500+ Inclusion · Rebuild Mode', '500+ इन्क्लूजन · री-बिल्ड लोन');

  const scoreTips = [
    {
      title: t('Keep an eye on your credit health', 'अपने क्रेडिट स्कोर पर नज़र रखें'),
      body: t(
        'Checking your soft score on Udaan Finance NEVER reduces your CIBIL points (Zero Hard Pull).',
        'Udaan Finance पर सॉफ्ट चेक करने से आपका CIBIL स्कोर कभी कम नहीं होता।'
      ),
    },
    {
      title: t('Avoid multiple loan portal inquiries', 'हर जगह बार-बार अप्लाई न करें'),
      body: showPartners
        ? t(
            'Our credit desk matches your file to 1 best partner first so hard bureau hits stay minimum.',
            'हमारा डेस्क पहले सही बैंक चुनता है ताकि CIBIL पर बार-बार हार्ड इन्क्वायरी न लगे।'
          )
        : t(
            'Our direct credit desk evaluates your file cleanly so hard bureau hits stay minimum.',
            'हमारा डायरेक्ट क्रेडिट डेस्क आपकी फाइल जांचता है ताकि CIBIL पर अनावश्यक इन्क्वायरी न लगे।'
          ),
    },
    {
      title: t('500+ CIBIL? Build back to 720+', '500+ स्कोर को 720+ तक बढ़ाएं'),
      body: showPartners
        ? t(
            'Start with Muthoot, Home Credit or Si Creva & pay 6 timely EMIs to unlock 10.25% prime bank rates.',
            'Muthoot या Home Credit से शुरुआत करके 6 समय पर EMI भरें और प्राइम बैंक रेट पाएं।'
          )
        : t(
            'Start with an entry credit-builder loan & pay 6 timely EMIs to unlock 10.25% prime bank rates.',
            'शुरुआती क्रेडिट बिल्डर लोन पर 6 समय पर EMI भरें और कम ब्याज वाले प्राइम रेट पाएं।'
          ),
    },
  ];

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
      {/* Top FinTech Hero Banner with Live SVG Gauge (Screenshot 2) */}
      <div className="bg-gradient-to-br from-[#FFFDF7] via-[#FFF6DC] to-[#FDE68A] dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 text-slate-950 dark:text-white border-b border-amber-200 dark:border-slate-800 p-5 sm:p-7">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Gauge Side */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl border border-amber-200/80 dark:border-slate-800 p-5 flex flex-col items-center justify-center shadow-sm">
            <span className="px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 text-[11px] font-black uppercase tracking-wider mb-1">
              {clamped >= 720 ? 'Excellent' : clamped >= 625 ? 'Good' : '500+ Eligible'}
            </span>

            <svg viewBox="0 0 220 128" className="w-full max-w-[230px]">
              {/* Colored Arcs */}
              <path
                d="M 22 108 A 88 88 0 0 1 66 32"
                fill="none"
                stroke="#ef4444"
                strokeWidth="16"
                strokeLinecap="round"
              />
              <path
                d="M 71 29 A 88 88 0 0 1 149 29"
                fill="none"
                stroke="#f59e0b"
                strokeWidth="16"
              />
              <path
                d="M 154 32 A 88 88 0 0 1 198 108"
                fill="none"
                stroke="#10b981"
                strokeWidth="16"
                strokeLinecap="round"
              />
              {/* Needle */}
              <g transform={`translate(110, 108) rotate(${needleAngleDeg})`}>
                <line x1="0" y1="0" x2="0" y2="-66" className="stroke-slate-900 dark:stroke-slate-100" strokeWidth="4" strokeLinecap="round" />
                <circle cx="0" cy="0" r="7" className="fill-slate-900 dark:fill-slate-100" />
                <circle cx="0" cy="0" r="3" fill="#fbbf24" />
              </g>
              <text x="18" y="124" fontSize="10" fontWeight="700" className="fill-slate-500 dark:fill-slate-400">300</text>
              <text x="184" y="124" fontSize="10" fontWeight="700" className="fill-slate-500 dark:fill-slate-400">900</text>
            </svg>

            <div className="text-center -mt-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold block">
                {t('Soft Credit Health Score', 'आपका सॉफ्ट क्रेडिट स्कोर')}
              </span>
              <strong className="text-3xl font-black font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                {clamped}
              </strong>
              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 block mt-0.5">
                {scoreLabel}
              </span>
            </div>
          </div>

          {/* Right Info + Quick Presets */}
          <div className="lg:col-span-7 space-y-4">
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-amber-900 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                <span>Credit Health Matters · Zero Score Impact</span>
              </span>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-950 dark:text-white">
                {showPartners
                  ? t(
                      'Know Your Score & 8-Bank Pre-Approval Status Today',
                      'आज ही अपना स्कोर और 8 बैंकों में प्री-अप्रूवल जांचें'
                    )
                  : t(
                      'Know Your Credit Score & Pre-Approval Status Today',
                      'आज ही अपना क्रेडिट स्कोर और प्री-अप्रूवल जांचें'
                    )}
              </h2>
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {showPartners
                  ? shouldShowRbi(getWebsiteConfig())
                    ? `${matchedCount} of ${totalPartners} RBI partners match score ${clamped}. Adjust slider below to simulate approval power immediately.`
                    : `${matchedCount} of ${totalPartners} lending partners match score ${clamped}. Adjust slider below to simulate approval power immediately.`
                  : `Score ${clamped} unlocks matched credit offers. Adjust slider below to simulate your approval power immediately.`}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-white/85 dark:bg-slate-900/90 border border-amber-300 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-700 dark:text-slate-300 font-semibold">Slide to Check Score Band:</span>
                <strong className="font-mono text-amber-900 dark:text-amber-400">{clamped}</strong>
              </div>
              <input
                type="range"
                min={500}
                max={850}
                step={5}
                value={clamped}
                onChange={(e) => onCibilChange(Number(e.target.value))}
                className="w-full accent-amber-500 h-2 bg-amber-100 dark:bg-slate-800 rounded-lg cursor-pointer"
              />
              <div className="flex flex-wrap gap-1.5">
                {[525, 610, 690, 775].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onCibilChange(preset)}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                      Math.abs(clamped - preset) <= 20
                        ? 'bg-amber-400 text-slate-950 border-amber-500 shadow-2xs'
                        : 'bg-amber-50/70 dark:bg-slate-800 text-slate-800 dark:text-slate-300 border-amber-200 dark:border-slate-700 hover:bg-amber-100'
                    }`}
                  >
                    {preset === 525
                      ? '525 Low'
                      : preset === 610
                      ? '610 Fair'
                      : preset === 690
                      ? '690 Good'
                      : '775 Prime'}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={onApplyBest}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 text-slate-950 border border-amber-500/60 font-black text-xs sm:text-sm rounded-xl flex items-center justify-center gap-1.5 shadow-2xs transition-colors whitespace-nowrap"
            >
              <span>{t('Unlock Loan Match for Score ' + clamped, clamped + ' स्कोर पर बेस्ट लोन पाएं')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Swipeable Credit Tips + Registered Phone Match Tip */}
      <div className="p-5 sm:p-6 space-y-4 bg-slate-50/70 dark:bg-slate-950/60">
        <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
          {t('Your credit health matters', 'क्रेडिट स्कोर से जुड़े ज़रूरी सुझाव')}
        </div>

        <MobileSlideTrack
          itemCount={scoreTips.length}
          breakpoint="md"
          desktopClassName="md:grid md:grid-cols-3 md:gap-4"
          mobileGapClass="gap-3"
          compactHeader
        >
          {scoreTips.map((tip, i) => (
            <div
              key={i}
              className="w-[82vw] max-w-[315px] snap-start shrink-0 md:w-auto md:max-w-none bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5 shadow-2xs"
            >
              <strong className="text-sm font-extrabold text-slate-900 dark:text-slate-100 block">
                {tip.title}
              </strong>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{tip.body}</p>
            </div>
          ))}
        </MobileSlideTrack>

        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-slate-700 dark:text-amber-200">
          <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>
            Make sure your registered Udaan Finance mobile (<strong className="font-mono">+91 {clientPhone}</strong>) matches the mobile linked with your PAN &amp; bank accounts.
          </span>
        </div>
      </div>
    </div>
  );
};

/* ==================== 2B. CIBIL BUREAU REPORT FINANCIAL DASHBOARD ==================== */

interface CibilBureauReportCardProps {
  score: number;
  panNumber?: string;
  clientName: string;
  existingMonthlyEmi?: number;
  activeLoanCount?: number;
  onCheckEligibility?: () => void;
}

export const CibilBureauReportCard: React.FC<CibilBureauReportCardProps> = ({
  score,
  panNumber,
  clientName,
  existingMonthlyEmi = 0,
  activeLoanCount = 1,
  onCheckEligibility,
}) => {
  const { t } = useLanguage();
  const clamped = Math.max(300, Math.min(900, score || 710));
  const cleanPan = (panNumber || '').trim().toUpperCase();
  const maskedPan =
    cleanPan.length >= 6 ? `${cleanPan.slice(0, 3)}XXXX${cleanPan.slice(-3)}` : 'Not Linked';

  // Derived consumer credit bureau factor metrics
  const onTimePct =
    clamped >= 750 ? 99.4 : clamped >= 680 ? 96.8 : clamped >= 600 ? 92.1 : 86.5;
  const dpdCount = clamped >= 740 ? 0 : clamped >= 650 ? 1 : 2;
  const paymentStatus =
    clamped >= 720
      ? { label: t('Excellent', 'उत्तम'), text: 'text-emerald-700 dark:text-emerald-400', bar: 'bg-emerald-600 dark:bg-emerald-500' }
      : clamped >= 630
      ? { label: t('Good', 'अच्छा'), text: 'text-amber-700 dark:text-amber-400', bar: 'bg-amber-500' }
      : { label: t('Rebuilding', 'सुधार जारी'), text: 'text-rose-700 dark:text-rose-400', bar: 'bg-rose-600 dark:bg-rose-500' };

  const securedAccounts = clamped >= 700 ? 2 : 1;
  const unsecuredAccounts = Math.max(1, activeLoanCount + (clamped >= 680 ? 2 : 1));
  const creditMixScorePct = clamped >= 730 ? 88 : clamped >= 640 ? 74 : 58;
  const mixStatus =
    creditMixScorePct >= 80
      ? { label: t('Balanced Mix', 'संतुलित मिक्स'), text: 'text-emerald-700 dark:text-emerald-400', bar: 'bg-emerald-600 dark:bg-emerald-500' }
      : creditMixScorePct >= 68
      ? { label: t('Standard Mix', 'सामान्य मिक्स'), text: 'text-amber-700 dark:text-amber-400', bar: 'bg-amber-500' }
      : { label: t('Unsecured Heavy', 'असुरक्षित अधिक'), text: 'text-rose-700 dark:text-rose-400', bar: 'bg-rose-600 dark:bg-rose-500' };

  const historyYears = clamped >= 750 ? 6 : clamped >= 660 ? 4 : 2;
  const historyMonths = clamped >= 750 ? 4 : clamped >= 660 ? 2 : 8;
  const ageScorePct = clamped >= 740 ? 90 : clamped >= 650 ? 72 : 52;
  const ageStatus =
    ageScorePct >= 80
      ? { label: t('Seasoned', 'अनुभवी खाता'), text: 'text-emerald-700 dark:text-emerald-400', bar: 'bg-emerald-600 dark:bg-emerald-500' }
      : ageScorePct >= 65
      ? { label: t('Established', 'स्थापित'), text: 'text-amber-700 dark:text-amber-400', bar: 'bg-amber-500' }
      : { label: t('Young File', 'नया इतिहास'), text: 'text-rose-700 dark:text-rose-400', bar: 'bg-rose-600 dark:bg-rose-500' };

  const utilizationPct = Math.min(
    78,
    Math.max(14, existingMonthlyEmi > 0 ? Math.round((existingMonthlyEmi / 45000) * 38) : clamped >= 720 ? 19 : 34)
  );
  const creditLimitEst = clamped >= 740 ? 650000 : clamped >= 640 ? 350000 : 180000;
  const inquiries90d = clamped >= 730 ? 1 : clamped >= 630 ? 2 : 3;
  const reportDateLabel = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const factors = [
    {
      id: 'payment-history',
      title: t('Payment History', 'भुगतान इतिहास'),
      weight: '35% Weightage',
      impact: t('High Impact', 'उच्च प्रभाव'),
      primaryMetric: `${onTimePct.toFixed(1)}%`,
      primaryCaption: t('On-time repayments (24M)', 'समय पर EMI भुगतान'),
      detailRight:
        dpdCount === 0
          ? t('0 DPD / Zero missed EMIs', '0 देर से भुगतान')
          : `${dpdCount} ${t('minor delay event(s) >12M ago', 'पुरानी देरी')}`,
      progressPct: Math.round(onTimePct),
      status: paymentStatus,
    },
    {
      id: 'credit-mix',
      title: t('Credit Mix', 'क्रेडिट प्रकार (मिक्स)'),
      weight: '15% Weightage',
      impact: t('Medium Impact', 'मध्यम प्रभाव'),
      primaryMetric: `${securedAccounts}S / ${unsecuredAccounts}U`,
      primaryCaption: t('Secured vs. Unsecured accounts', 'सिक्योर्ड व अनसिक्योर्ड खाते'),
      detailRight: `${t('Utilization', 'उपयोग')}: ${utilizationPct}% · ${
        securedAccounts + unsecuredAccounts
      } ${t('Total Lines', 'कुल खाते')}`,
      progressPct: creditMixScorePct,
      status: mixStatus,
    },
    {
      id: 'age-of-accounts',
      title: t('Age of Accounts', 'खातों की अवधि'),
      weight: '15% Weightage',
      impact: t('Medium Impact', 'मध्यम प्रभाव'),
      primaryMetric: `${historyYears}y ${historyMonths}m`,
      primaryCaption: t('Credit history vintage', 'क्रेडिट इतिहास की आयु'),
      detailRight: `${t('Oldest Active', 'सबसे पुराना खाता')}: ${
        new Date().getFullYear() - historyYears
      } · ${t('Avg', 'औसत')}: ${Math.max(1, historyYears - 1)}.5y`,
      progressPct: ageScorePct,
      status: ageStatus,
    },
  ];

  return (
    <section
      aria-label="CIBIL Consumer Bureau Factors Report"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs transition-colors"
    >
      {/* Top Financial Dashboard Report Header */}
      <div className="px-5 py-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-800/50">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span className="font-bold text-slate-800 dark:text-amber-400 uppercase tracking-wider">
              CIBIL Consumer Bureau Report
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Ref CB-{cleanPan.slice(-4)}-{new Date().getFullYear()}
            </span>
            <span aria-hidden="true">·</span>
            <span>{reportDateLabel}</span>
          </div>
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
            {t('Credit Factor Breakdown & Bureau Assessment', 'क्रेडिट स्कोर फैक्टर व ब्यूरो रिपोर्ट')}
          </h3>
        </div>

        <div className="flex items-center gap-4 text-xs sm:text-right shrink-0">
          <div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
              {clientName} · PAN <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{maskedPan}</span>
            </span>
            <strong className="font-mono text-sm font-black text-slate-900 dark:text-slate-100 tabular-nums">
              Bureau Score: {clamped} / 900
            </strong>
          </div>
          {onCheckEligibility && (
            <button
              type="button"
              onClick={onCheckEligibility}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 border border-amber-500/60 text-slate-950 text-xs font-black whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors shadow-2xs"
            >
              <span>{t('Check Bank Match', 'बैंक मैच देखें')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 3 Primary Credit Factors — Clean Financial Dashboard Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
        {factors.map((factor) => (
          <div key={factor.id} className="p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">{factor.title}</h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {factor.weight} · {factor.impact}
                  </p>
                </div>
                <span className={`text-xs font-extrabold whitespace-nowrap shrink-0 ${factor.status.text}`}>
                  {factor.status.label}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2 pt-1">
                <strong className="font-mono text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tabular-nums tracking-tight">
                  {factor.primaryMetric}
                </strong>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 text-right leading-snug">
                  {factor.primaryCaption}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${factor.status.bar}`}
                  style={{ width: `${Math.min(100, Math.max(8, factor.progressPct))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 font-medium">
                <span>{factor.detailRight}</span>
                <span className="font-mono font-bold tabular-nums text-slate-800 dark:text-slate-200">
                  {factor.progressPct}%
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Bottom Tabular Bureau Telemetry Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/60 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 text-xs">
        <div className="px-5 py-3.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 block">{t('Active Tradelines', 'सक्रिय खाते')}</span>
          <strong className="font-mono text-sm font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5 block">
            {securedAccounts + unsecuredAccounts} {t('Accounts', 'खाते')}
          </strong>
        </div>
        <div className="px-5 py-3.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 block">{t('Sanctioned Credit Limit', 'कुल क्रेडिट लिमिट')}</span>
          <strong className="font-mono text-sm font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5 block">
            {formatINR(creditLimitEst)}
          </strong>
        </div>
        <div className="px-5 py-3.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 block">{t('Credit Utilization', 'लिमिट उपयोग')}</span>
          <strong className="font-mono text-sm font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5 block">
            {utilizationPct}% ({utilizationPct <= 30 ? t('Optimal', 'बेहतर') : t('Moderate', 'मध्यम')})
          </strong>
        </div>
        <div className="px-5 py-3.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 block">{t('Hard Inquiries (90d)', 'हार्ड इन्क्वायरी (90 दिन)')}</span>
          <strong className="font-mono text-sm font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5 block">
            {inquiries90d} · {t('Zero Soft Pull Impact', 'सुरक्षित')}
          </strong>
        </div>
      </div>
    </section>
  );
};

/* ==================== 3. FULL FINTECH MY ACCOUNT, SETTINGS, POLICIES & QR HUB (SCREENSHOTS 3-11) ==================== */

export type HubScreen =
  | 'account'
  | 'loan_overview'
  | 'disbursal_desk'
  | 'my_balance'
  | 'kyc_wizard'
  | 'my_qr'
  | 'my_upi'
  | 'rewards'
  | 'settings'
  | 'comm_prefs'
  | 'about_us'
  | 'legal'
  | 'grievance_policy'
  | 'lending_partners'
  | 'help';

export interface HubViewRequest {
  screen: HubScreen;
  openEditor?: boolean;
  nonce: number;
}

interface FintechAccountAndSettingsHubProps {
  client: RegisteredClient;
  clientApps: LoanApplication[];
  cibilEnabled?: boolean;
  requestedView?: HubViewRequest | null;
  onClientUpdated: (updated: RegisteredClient) => void;
  onAppUpdated?: () => void;
  onOpenMyLoan?: () => void;
  onApplyProduct: (loanType: any, amount: number, partner: LendingPartnerName | 'Best Match') => void;
  onGoToCibil: () => void;
  onViewLoanStatus?: (appId: string) => void;
  onLockApp?: () => void;
  onLogout: () => void;
}

export const FintechAccountAndSettingsHub: React.FC<FintechAccountAndSettingsHubProps> = ({
  client,
  clientApps,
  cibilEnabled = false,
  requestedView,
  onClientUpdated,
  onAppUpdated,
  onOpenMyLoan,
  onApplyProduct,
  onGoToCibil,
  onViewLoanStatus,
  onLockApp,
  onLogout,
}) => {
  const { lang, setLang, t } = useLanguage();
  const prefersReducedMotion = useReducedMotion();
  const [screen, setScreen] = useState<HubScreen>(requestedView?.screen || 'account');
  const [prefs, setPrefs] = useState<ClientMobilePrefs>(() => getClientMobilePrefs(client.id));
  const [bioPrefs, setBioPrefs] = useState(() => getBiometricPrefs(client.id));
  const [bioMsg, setBioMsg] = useState<string | null>(null);
  const [bioBusy, setBioBusy] = useState(false);
  const [pinDraft, setPinDraft] = useState<string>(() => getBiometricPrefs(client.id).backupPin);
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());
  const [appCfg, setAppCfg] = useState<AppAdminConfig>(() => getAppConfig());
  const showPartners = cms.showLendingPartners === true && appCfg.showLendingPartnersBar !== false;
  const showRbi = shouldShowRbi(cms);
  const zeroFee = isZeroProcessingFeeActive(cms);
  const [partners, setPartners] = useState(() => getPartnersConfig().filter((p) => p.isActive !== false));
  const [cloudAuth, setCloudAuth] = useState<CloudAuthState>(() => getCloudAuthState());
  const [cloudBusy, setCloudBusy] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [lastSecLog, setLastSecLog] = useState(() =>
    getLoginSecurityLogs().find((l) => l.phone === client.phone || l.clientId === client.id)
  );

  useEffect(() => {
    const onCfgSync = () => {
      setCms(getWebsiteConfig());
      setAppCfg(getAppConfig());
      setPartners(getPartnersConfig().filter((p) => p.isActive !== false));
      setBioPrefs(getBiometricPrefs(client.id));
      setLastSecLog(
        getLoginSecurityLogs().find((l) => l.phone === client.phone || l.clientId === client.id)
      );
    };
    window.addEventListener('vittriddhi_storage_update', onCfgSync);
    return () => window.removeEventListener('vittriddhi_storage_update', onCfgSync);
  }, [client.id, client.phone]);

  // Profile Editor State
  const isNewProfileIncomplete =
    client.kycStatus !== 'Verified' &&
    (!client.panNumber || !client.city?.trim() || client.profileCompleted === false);
  const [isEditing, setIsEditing] = useState<boolean>(
    Boolean(requestedView?.openEditor) ||
      (isNewProfileIncomplete && appCfg.expandProfileEditorForNewUsers !== false && appCfg.allowProfileEditAfterLogin !== false)
  );
  const [editFullName, setEditFullName] = useState(
    `${client.firstName} ${client.lastName || ''}`.trim()
  );
  const [editCity, setEditCity] = useState(client.city || '');
  const [editPincode, setEditPincode] = useState(client.pincode || '');
  const [editSalary, setEditSalary] = useState(client.monthlySalary);
  const [editEmployment, setEditEmployment] = useState(client.employmentType);
  const [editPan, setEditPan] = useState(client.panNumber || '');
  const [editError, setEditError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  // UPI Input & Collapsible Section Toggles (Auto-open profile details for unverified new users when enabled by Admin)
  const [upiInput, setUpiInput] = useState(prefs.upiId);
  const [copiedCode, setCopiedCode] = useState(false);
  const [payoutUpiInput, setPayoutUpiInput] = useState(
    client.referralPayoutUpi || prefs.upiId || ''
  );
  const [payoutBusy, setPayoutBusy] = useState(false);
  const [payoutBanner, setPayoutBanner] = useState<string | null>(null);
  const [cbTicket, setCbTicket] = useState<string | null>(null);
  const [showProfileDetails, setShowProfileDetails] = useState<boolean>(
    Boolean(requestedView?.openEditor) ||
      (isNewProfileIncomplete && appCfg.expandProfileEditorForNewUsers !== false)
  );
  const [showAllKycDetails, setShowAllKycDetails] = useState<boolean>(false);
  const [showBiometricDetails, setShowBiometricDetails] = useState<boolean>(false);
  const [showCloudSyncDetails, setShowCloudSyncDetails] = useState<boolean>(false);
  const [showUtilitiesDetails, setShowUtilitiesDetails] = useState<boolean>(false);
  const [showInlineKycWizard, setShowInlineKycWizard] = useState<boolean>(() =>
    buildRequiredKycChecklist(client, clientApps[0]).some(
      (s) => s.status === 'Not Uploaded' || s.status === 'Re-upload Requested'
    )
  );
  const [showInlineRmDesk, setShowInlineRmDesk] = useState<boolean>(false);

  // My Loan Balance (Approved/Disbursed Sanctioned Balance + 3% + 18% GST QR Payment & Transfer to Bank)
  const balanceEligibleApps = clientApps.filter(
    (a) => (a.status === 'approved' || a.status === 'disbursed') && Boolean(a.sanctionDetails)
  );
  const [selectedBalanceAppId, setSelectedBalanceAppId] = useState<string>(
    () => balanceEligibleApps[0]?.id || ''
  );
  const activeBalanceApp =
    balanceEligibleApps.find((a) => a.id === selectedBalanceAppId) || balanceEligibleApps[0];

  const [procFeeUtrInput, setProcFeeUtrInput] = useState<string>(
    () => activeBalanceApp?.disbursalChecklist?.processingFeeUtr || ''
  );
  const [procFeePayerUpiInput, setProcFeePayerUpiInput] = useState<string>(
    () => activeBalanceApp?.disbursalChecklist?.processingFeePayerUpi || ''
  );
  const [copiedCompanyQrUpi, setCopiedCompanyQrUpi] = useState<boolean>(false);
  const [procFeeError, setProcFeeError] = useState<string | null>(null);
  const [procFeeSuccess, setProcFeeSuccess] = useState<string | null>(null);
  const [procFeeBusy, setProcFeeBusy] = useState<boolean>(false);

  const [editingBalanceBank, setEditingBalanceBank] = useState<boolean>(
    () =>
      !Boolean(
        activeBalanceApp?.disbursalChecklist?.pennyDropVerified ||
          activeBalanceApp?.disbursalChecklist?.bankAccountLast4 ||
          activeBalanceApp?.disbursalChecklist?.bankAccountNumberMasked ||
          activeBalanceApp?.disbursalChecklist?.ifscCode
      )
  );
  const [balAcctInput, setBalAcctInput] = useState<string>(() =>
    activeBalanceApp?.disbursalChecklist?.bankAccountLast4
      ? `000000${activeBalanceApp.disbursalChecklist.bankAccountLast4}`
      : ''
  );
  const [balConfirmAcctInput, setBalConfirmAcctInput] = useState<string>(() =>
    activeBalanceApp?.disbursalChecklist?.bankAccountLast4
      ? `000000${activeBalanceApp.disbursalChecklist.bankAccountLast4}`
      : ''
  );
  const [balIfscInput, setBalIfscInput] = useState<string>(
    () => activeBalanceApp?.disbursalChecklist?.ifscCode || ''
  );
  const [balBankNameInput, setBalBankNameInput] = useState<string>(
    () =>
      activeBalanceApp?.disbursalChecklist?.disbursalBankName ||
      activeBalanceApp?.financials.salaryCreditBank ||
      ''
  );
  const [balHolderNameInput, setBalHolderNameInput] = useState<string>(
    () =>
      activeBalanceApp?.disbursalChecklist?.accountHolderName ||
      `${client.firstName} ${client.lastName}`
  );
  const [balBankError, setBalBankError] = useState<string | null>(null);
  const [balBankBusy, setBalBankBusy] = useState<boolean>(false);
  const [transferBusy, setTransferBusy] = useState<boolean>(false);
  const [transferToast, setTransferToast] = useState<string | null>(null);
  const [copiedQrLink, setCopiedQrLink] = useState<boolean>(false);
  const [qrDownloadedToast, setQrDownloadedToast] = useState<boolean>(false);

  useEffect(() => {
    if (!balanceEligibleApps.some((a) => a.id === selectedBalanceAppId) && balanceEligibleApps[0]) {
      setSelectedBalanceAppId(balanceEligibleApps[0].id);
    }
  }, [balanceEligibleApps, selectedBalanceAppId]);

  useEffect(() => {
    if (!activeBalanceApp) return;
    const cl = activeBalanceApp.disbursalChecklist;
    if (cl?.processingFeeUtr && !procFeeUtrInput) setProcFeeUtrInput(cl.processingFeeUtr);
    if (cl?.processingFeePayerUpi && !procFeePayerUpiInput) setProcFeePayerUpiInput(cl.processingFeePayerUpi);
    if (cl?.ifscCode && !balIfscInput) setBalIfscInput(cl.ifscCode);
    if (cl?.disbursalBankName && !balBankNameInput) setBalBankNameInput(cl.disbursalBankName);
    if (cl?.accountHolderName && !balHolderNameInput) setBalHolderNameInput(cl.accountHolderName);
    if (cl?.pennyDropVerified) setEditingBalanceBank(false);
  }, [activeBalanceApp?.id, activeBalanceApp?.disbursalChecklist?.pennyDropVerified]);

  useEffect(() => {
    setPrefs(getClientMobilePrefs(client.id));
  }, [client.id]);

  useEffect(() => {
    if (requestedView) {
      setScreen(requestedView.screen);
      if (requestedView.openEditor !== undefined) {
        setIsEditing(requestedView.openEditor);
        if (requestedView.openEditor) setShowProfileDetails(true);
      }
    }
  }, [requestedView]);

  useEffect(() => {
    const onCloudAuth = () => setCloudAuth(getCloudAuthState());
    window.addEventListener('udaan_cloud_auth_update', onCloudAuth);
    return () => window.removeEventListener('udaan_cloud_auth_update', onCloudAuth);
  }, []);

  const isProfileLocked = client.kycStatus === 'Verified';
  const canEditProfile = !isProfileLocked && appCfg.allowProfileEditAfterLogin !== false;

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);
    if (!canEditProfile) return;
    const cleanName = editFullName.trim().replace(/\s+/g, ' ');
    if (cleanName.length < 2) {
      setEditError(t('Please enter your Full Legal Name (as per PAN).', 'कृपया PAN के अनुसार पूरा नाम दर्ज करें।'));
      return;
    }
    const cleanPan = editPan.trim().toUpperCase();
    if (cleanPan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPan)) {
      setEditError(
        t(
          'Enter a valid 10-character PAN number (e.g., ABCPS8912K) or leave blank.',
          'कृपया सही 10-अक्षरों का PAN नंबर दर्ज करें (जैसे ABCPS8912K)।'
        )
      );
      return;
    }
    const cleanPin = editPincode.replace(/\D/g, '').slice(0, 6);
    if (editPincode.trim() && cleanPin.length !== 6) {
      setEditError(
        t(
          'PIN code must be 6 digits (or leave blank).',
          'पिन कोड पूरे 6 अंकों का होना चाहिए (या खाली छोड़ दें)।'
        )
      );
      return;
    }
    const nameTokens = cleanName.split(' ').filter(Boolean);
    const firstName = nameTokens[0] || client.firstName;
    const lastName = nameTokens.slice(1).join(' ');
    const updated = updateRegisteredClient(client.id, {
      firstName,
      lastName,
      city: editCity.trim(),
      pincode: cleanPin || undefined,
      monthlySalary: Math.max(0, Number(editSalary) || 0),
      employmentType: editEmployment,
      panNumber: cleanPan || undefined,
      profileCompleted: Boolean(cleanName.length >= 2 && editCity.trim()),
    });
    if (updated) {
      onClientUpdated(updated);
      setIsEditing(false);
      setEditError(null);
      setSavedBanner(t('Profile & PAN KYC updated and synced.', 'प्रोफाइल और PAN KYC अपडेट हो गया।'));
      setTimeout(() => setSavedBanner(null), 3000);
    }
  };

  const handleSaveUpi = (e: React.FormEvent) => {
    e.preventDefault();
    const next = { ...prefs, upiId: upiInput.trim() };
    saveClientMobilePrefs(client.id, next);
    setPrefs(next);
    setSavedBanner(t('Primary UPI handle verified & saved for disbursal/repayment.', 'UPI आईडी सुरक्षित सेव हो गई है।'));
    setTimeout(() => setSavedBanner(null), 3000);
  };

  const togglePromoAlerts = () => {
    const next = { ...prefs, promoAlertsEnabled: !prefs.promoAlertsEnabled };
    saveClientMobilePrefs(client.id, next);
    setPrefs(next);
  };

  const downloadPolicyDocument = (title: string, htmlBody: string) => {
    const fullHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${title} - Udaan Finance Private Limited</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; line-height: 1.65; max-width: 820px; margin: 36px auto; padding: 0 24px; }
  h1 { font-size: 24px; border-bottom: 3px solid #fbbf24; padding-bottom: 10px; }
  h2 { font-size: 16px; margin-top: 22px; color: #0f172a; }
  .meta { font-size: 12px; color: #475569; background: #f8fafc; padding: 12px; border-radius: 8px; border: 1px solid #e2e8f0; margin-bottom: 20px; }
</style>
</head>
<body>
  <div class="meta"><strong>Udaan Finance Private Limited</strong> · Official DSA Code: ${cms.dsaCode} · Helpline: ${cms.helplinePhone} · GRO: ${cms.groEmail}</div>
  <h1>${title}</h1>
  ${htmlBody}
</body>
</html>`;
    const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-udaan-finance.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  /* -------------------- SUB-SCREEN HEADER -------------------- */
  const renderSubHeader = (title: string, backTarget: HubScreen = 'account', rightSlot?: React.ReactNode) => (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between gap-3 shadow-2xs">
      <button
        type="button"
        onClick={() => setScreen(backTarget)}
        className="min-h-[44px] flex items-center gap-2 text-slate-900 dark:text-slate-100 font-extrabold text-sm hover:text-amber-700 dark:hover:text-amber-400"
      >
        <ChevronLeft className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
        <span className="truncate">{title}</span>
      </button>
      <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>
    </div>
  );

  const handleVerifyGpsLocation = async () => {
    setGpsBusy(true);
    try {
      const log = await recordClientSecurityEvent({
        clientId: client.id,
        clientName: `${client.firstName} ${client.lastName}`,
        phone: client.phone,
        email: client.email,
        declaredCity: client.city,
        panNumber: client.panNumber,
        accountStatus: client.accountStatus,
        eventType: 'GPS_VERIFICATION',
        requestGps: true,
      });
      setLastSecLog(log);
      setSavedBanner(
        t(
          `Location & device verified (${log.city} · IP ${log.ipAddress}).`,
          `आपकी लोकेशन व डिवाइस सत्यापित हो गई है (${log.city})।`
        )
      );
      setTimeout(() => setSavedBanner(null), 4000);
    } finally {
      setGpsBusy(false);
    }
  };

  const handleEnrollBiometric = async () => {
    setBioBusy(true);
    setBioMsg(null);
    try {
      const res = await enrollDeviceBiometricPasskey(
        client.id,
        `${client.firstName} ${client.lastName}`,
        client.phone
      );
      setBioPrefs(getBiometricPrefs(client.id));
      setBioMsg(res.message);
    } finally {
      setBioBusy(false);
    }
  };

  const handleToggleBiometricLock = () => {
    const next = { ...bioPrefs, enabled: !bioPrefs.enabled };
    saveBiometricPrefs(client.id, next);
    setBioPrefs(next);
    setBioMsg(
      next.enabled
        ? t('Biometric App Lock enabled for this mobile device.', 'बायोमेट्रिक लॉक चालू हो गया है।')
        : t('Biometric prompt paused for this device.', 'बायोमेट्रिक लॉक बंद किया गया है।')
    );
  };

  const handleUpdateSecurityPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinDraft)) {
      setBioMsg('Please enter an exact 4-digit numeric Security mPIN.');
      return;
    }
    const next = { ...bioPrefs, backupPin: pinDraft, enabled: true };
    saveBiometricPrefs(client.id, next);
    setBioPrefs(next);
    setBioMsg('4-Digit Backup Security mPIN updated.');
  };

  /* ==================== ALL LOANS & APPLICATIONS LEDGER SUB-SCREEN ==================== */
  if (screen === 'loan_overview') {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        {renderSubHeader(t('My Loans & Applications', 'मेरे लोन व आवेदन'), 'account')}

        {clientApps.length > 0 ? (
          <div className="space-y-3">
            {clientApps.map((appItem) => {
              const isSanctionedOrDisb =
                (appItem.status === 'approved' || appItem.status === 'disbursed') &&
                Boolean(appItem.sanctionDetails);
              const isDisb = appItem.status === 'disbursed';
              const isRej = appItem.status === 'rejected';
              const loanAcctId = deriveLoanAccountId(appItem);
              const amt =
                appItem.sanctionDetails?.sanctionedAmount || appItem.loanRequest.requestedAmount;

              return (
                <div
                  key={appItem.id}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3.5 shadow-2xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        <span className="font-bold text-slate-900 dark:text-white">{loanAcctId}</span>
                        <span>·</span>
                        <span>{appItem.id}</span>
                        <span>·</span>
                        <span>
                          {showPartners && appItem.assignedPartner !== 'Unassigned'
                            ? appItem.assignedPartner
                            : t('Udaan Credit Desk', 'उड़ान क्रेडिट डेस्क')}
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-base font-extrabold text-slate-950 dark:text-white mt-0.5">
                        {appItem.loanRequest.loanType}
                      </h3>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold self-start sm:self-auto shrink-0 ${
                        isDisb
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                          : isSanctionedOrDisb
                          ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                          : isRej
                          ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {isDisb
                        ? t('Active · Disbursed', 'एक्टिव लोन')
                        : isSanctionedOrDisb
                        ? t('Sanctioned · Disbursal Pending', 'स्वीकृत · डिस्बर्सल बाकी')
                        : isRej
                        ? t('Declined', 'अस्वीकृत')
                        : t('In Review', 'समीक्षाधीन')}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700/70 text-xs">
                    <div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                        {isSanctionedOrDisb ? t('Loan Amount', 'लोन राशि') : t('Requested Amount', 'आवेदित राशि')}
                      </span>
                      <strong className="font-mono font-black text-slate-950 dark:text-white tabular-nums">
                        {formatINR(amt)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                        {isSanctionedOrDisb ? t('Monthly EMI', 'मासिक EMI') : t('Tenure', 'अवधि')}
                      </span>
                      <strong className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {appItem.sanctionDetails
                          ? `${formatINR(appItem.sanctionDetails.monthlyEmi)}/mo`
                          : `${appItem.loanRequest.requestedTenureMonths} Months`}
                      </strong>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                        {isSanctionedOrDisb ? t('Interest Rate', 'ब्याज दर') : t('Applied Date', 'आवेदन तिथि')}
                      </span>
                      <strong className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {appItem.sanctionDetails
                          ? `${appItem.sanctionDetails.approvedRoi}% p.a.`
                          : formatDate(appItem.createdAt)}
                      </strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onViewLoanStatus?.(appItem.id)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-bold text-xs inline-flex items-center gap-1.5"
                    >
                      <span>{t('Track File Status →', 'फाइल स्टेटस देखें →')}</span>
                    </button>
                    {isSanctionedOrDisb && onOpenMyLoan && (
                      <button
                        type="button"
                        onClick={onOpenMyLoan}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs inline-flex items-center gap-1.5"
                      >
                        <Banknote className="w-4 h-4 shrink-0" />
                        <span>{t('EMI & Loan Account →', 'EMI व लोन खाता →')}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 text-center space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
              {t(
                'No loan application linked to your account yet. Apply in 2 minutes to start tracking your loan here.',
                'अभी आपके खाते में कोई लोन फाइल नहीं है। नया लोन अप्लाई करें और यहाँ अपना लोन खाता देखें।'
              )}
            </p>
            <button
              type="button"
              onClick={() =>
                onApplyProduct(
                  'Personal Loan',
                  Math.min(client.preApprovedLimit, 500000),
                  showPartners ? client.preferredPartner : 'Best Match'
                )
              }
              className="min-h-[44px] px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-xl"
            >
              {t('+ Apply New Loan', '+ नया लोन अप्लाई करें')}
            </button>
          </div>
        )}
      </div>
    );
  }

  /* ==================== DEDICATED POST-APPROVAL DISBURSAL DESK ==================== */
  if (screen === 'disbursal_desk') {
    const activeApprovedApp =
      clientApps.find((a) => a.status === 'approved' && Boolean(a.sanctionDetails)) ||
      clientApps.find((a) => a.status === 'disbursed' && Boolean(a.sanctionDetails));
    const preApprovalFeeApp = !activeApprovedApp
      ? clientApps.find(
          (a) =>
            a.status !== 'rejected' &&
            a.status !== 'disbursed' &&
            (a.disbursalChecklist?.docFeeEnabledByAdmin === true ||
              appCfg.enableDocFeePaymentPage === true)
        )
      : null;

    if (!activeApprovedApp || !activeApprovedApp.sanctionDetails) {
      if (preApprovalFeeApp) {
        return (
          <div className="max-w-3xl mx-auto space-y-4">
            {renderSubHeader(
              t(
                `₹${preApprovalFeeApp.disbursalChecklist?.docFeeAmount ?? appCfg.documentationFeeAmount ?? 999} Company QR Payment Desk`,
                `₹${preApprovalFeeApp.disbursalChecklist?.docFeeAmount ?? appCfg.documentationFeeAmount ?? 999} कंपनी QR पेमेंट डेस्क`
              ),
              'account'
            )}
            <CompanyDocFeePaymentCard
              app={preApprovalFeeApp}
              onUpdated={() => onAppUpdated?.()}
              standalonePreApproval
            />
          </div>
        );
      }
      return (
        <div className="max-w-2xl mx-auto space-y-4">
          {renderSubHeader(t('Post-Approval Disbursal Desk', 'बैंक डिस्बर्सल डेस्क'), 'account')}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 text-center space-y-4 shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 flex items-center justify-center mx-auto">
              <Landmark className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {t('Disbursal Desk Activates After Sanction', 'अप्रूवल के बाद डिस्बर्सल डेस्क सक्रिय होगा')}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
                {showRbi
                  ? t(
                      'Once Admin approves your loan file, post-approval disbursal steps (RBI KFS OTP e-Sign, Bank A/C Verification, and NPCI e-Mandate) unlock right here.',
                      'लोन अप्रूव होते ही RBI KFS e-Sign, बैंक खाता लिंक व NPCI e-Mandate के चरण यहाँ खुल जाएंगे।'
                    )
                  : t(
                      'Once Admin approves your loan file, post-approval disbursal steps (KFS OTP e-Sign, Bank A/C Verification, and NPCI e-Mandate) unlock right here.',
                      'लोन अप्रूव होते ही KFS e-Sign, बैंक खाता लिंक व NPCI e-Mandate के चरण यहाँ खुल जाएंगे।'
                    )}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => onViewLoanStatus?.(clientApps[0]?.id || client.id)}
                className="min-h-[42px] px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-xl"
              >
                {t('Check Loan Status →', 'लोन स्टेटस देखें →')}
              </button>
              <button
                type="button"
                onClick={() => setScreen('account')}
                className="min-h-[42px] px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-xs rounded-xl"
              >
                {t('Back to Profile', 'प्रोफाइल पर वापस जाएं')}
              </button>
            </div>
          </div>
        </div>
      );
    }

    const deskLoanId = deriveLoanAccountId(activeApprovedApp);
    return (
      <div className="max-w-4xl mx-auto space-y-4">
        {renderSubHeader(t('Post-Approval Disbursal Desk (4 Steps)', 'बैंक डिस्बर्सल डेस्क (4 चरण)'), 'account')}

        <div className="bg-gradient-to-r from-[#FFFDF7] via-[#FEF6DA] to-[#FDE68A]/80 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/35 rounded-2xl border border-amber-300 dark:border-amber-500/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 text-xs">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-400 block">
              {showPartners ? activeApprovedApp.assignedPartner : 'Udaan Credit Desk'} · App {activeApprovedApp.id} · {deskLoanId}
            </span>
            <strong className="text-sm sm:text-base font-black text-slate-950 dark:text-white tabular-nums block">
              {t('Sanctioned Amount:', 'स्वीकृत राशि:')}{' '}
              {formatINR(activeApprovedApp.sanctionDetails.sanctionedAmount)}
            </strong>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <LiveSyncStatusIndicator
              partnerName={showPartners ? activeApprovedApp.assignedPartner : 'Udaan Credit Desk'}
              updatedAt={activeApprovedApp.updatedAt}
              onManualSync={() => onAppUpdated?.()}
            />
            <button
              type="button"
              onClick={() => setScreen('my_balance')}
              className="min-h-[42px] px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs rounded-xl inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              <Banknote className="w-4 h-4" />
              <span>{t('Open My Loan Balance →', 'माय लोन बैलेंस खोलें →')}</span>
            </button>
          </div>
        </div>

        <PostSanctionDisbursalFlow
          app={activeApprovedApp}
          onUpdated={() => onAppUpdated?.()}
        />
      </div>
    );
  }

  /* ==================== DEDICATED MY LOAN BALANCE & BANK TRANSFER SUB-SCREEN ==================== */
  if (screen === 'my_balance') {
    const companyUpiId = appCfg.companyUpiId || 'udaanfinance.corp@icici';
    const companyUpiName = appCfg.companyUpiName || 'Udaan Finance Private Limited';
    const companyBankLabel =
      appCfg.companyBankAccountLabel || 'ICICI Bank · Corporate Current A/C · BKC Mumbai';

    if (!activeBalanceApp || !activeBalanceApp.sanctionDetails) {
      return (
        <div className="max-w-2xl mx-auto space-y-4">
          {renderSubHeader(t('My Loan Balance', 'मेरा लोन बैलेंस'), 'account')}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-7 space-y-5 shadow-xs">
            {/* Private Reserve Empty Wallet Card */}
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#FFFDF9] via-[#FDF3CE] to-[#F7D77E]/90 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/45 border border-amber-300/90 dark:border-amber-500/40 ring-1 ring-inset ring-white/80 dark:ring-amber-300/10 p-5 sm:p-6 shadow-sm space-y-4">
              <div className="pointer-events-none -right-10 -top-10 absolute w-40 h-40 rounded-full bg-amber-300/25 dark:bg-amber-500/10 blur-2xl" />
              <div className="relative flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-8 h-8 rounded-xl bg-amber-400/25 dark:bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-900 dark:text-amber-300">
                    <Wallet className="w-4 h-4" />
                  </span>
                  <span className="text-[10px] font-black uppercase tracking-widest text-amber-900 dark:text-amber-300">
                    {t('Udaan Reserve · Loan Wallet', 'उड़ान रिज़र्व · लोन वॉलेट')}
                  </span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-white/80 dark:bg-slate-800 border border-amber-300/80 dark:border-amber-500/30 text-[10px] font-bold text-amber-950 dark:text-amber-300">
                  {t('Awaiting Sanction', 'सैंक्शन की प्रतीक्षा')}
                </span>
              </div>

              <div className="relative space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 block">
                  {t('Available Loan Balance', 'उपलब्ध लोन बैलेंस')}
                </span>
                <strong className="text-3xl sm:text-4xl font-black font-mono text-slate-950 dark:text-white tabular-nums tracking-tight block">
                  ₹0.00
                </strong>
                <span className="text-xs text-slate-700 dark:text-slate-300 block">
                  {t(
                    'Your sanctioned loan balance credits here instantly upon Admin approval.',
                    'एडमिन द्वारा लोन अप्रूव होते ही आपकी स्वीकृत राशि तुरंत यहाँ जुड़ जाएगी।'
                  )}
                </span>
              </div>

              <div className="relative pt-3 border-t border-amber-300/60 dark:border-amber-500/20 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-700 dark:text-slate-300">
                <span>Reserve ID: {client.id}</span>
                <span className="font-sans font-bold text-amber-900 dark:text-amber-300">
                  {t('Pre-Approved Limit:', 'प्री-अप्रूव्ड लिमिट:')} {formatINR(client.preApprovedLimit)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left text-xs">
              {[
                { step: '01', title: t('Admin Sanction', 'लोन अप्रूवल'), sub: t('Approved balance unlocks here', 'अप्रूव राशि वॉलेट में दिखती है') },
                zeroFee
                  ? { step: '02', title: t('₹0 Processing Fee', '₹0 प्रोसेसिंग फीस'), sub: t('Zero fee — 100% waived', 'कोई प्रोसेसिंग चार्ज नहीं') }
                  : { step: '02', title: t('3% + 18% GST Fee', '3% + 18% GST फीस'), sub: t('Verify via Company QR', 'कंपनी QR पर जमा करें') },
                { step: '03', title: t('Direct Bank Credit', 'सीधा बैंक ट्रांसफर'), sub: t('Instant NEFT/IMPS release', 'तुरंत बैंक खाते में क्रेडिट') },
              ].map((item) => (
                <div
                  key={item.step}
                  className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-0.5"
                >
                  <span className="text-[10px] font-mono font-black text-amber-700 dark:text-amber-400">
                    STEP {item.step}
                  </span>
                  <strong className="block font-bold text-slate-900 dark:text-white">{item.title}</strong>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">{item.sub}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onViewLoanStatus?.(clientApps[0]?.id || client.id)}
                className="min-h-[44px] px-5 py-2.5 bg-gradient-to-r from-[#FBBF24] via-[#F59E0B] to-[#D97706] hover:from-[#F59E0B] hover:to-[#B45309] text-slate-950 font-black text-xs rounded-xl border border-amber-500/40 shadow-xs"
              >
                {t('Check Loan Application Status →', 'लोन स्टेटस देखें →')}
              </button>
              <button
                type="button"
                onClick={() => setScreen('account')}
                className="min-h-[44px] px-4 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-xs rounded-xl"
              >
                {t('Back to Profile', 'प्रोफाइल पर वापस जाएं')}
              </button>
            </div>
          </div>
        </div>
      );
    }

    const checklist = activeBalanceApp.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const sanctionedAmt = activeBalanceApp.sanctionDetails.sanctionedAmount;
    const isDisbursed = activeBalanceApp.status === 'disbursed';
    const effFees = getEffectiveFeePcts(cms);
    const procFeeBase = zeroFee ? 0 : Math.round((sanctionedAmt * effFees.standardFeePct) / 100);
    const procFeeGst = zeroFee ? 0 : Math.round((procFeeBase * effFees.gstPct) / 100);
    const procFeeTotal = procFeeBase + procFeeGst;

    const qrCellsBalance = buildQrMatrixCells(
      `upi://pay?pa=${companyUpiId}&pn=${companyUpiName}&am=${procFeeTotal}&cu=INR`
    );

    const targetBank =
      checklist.disbursalBankName || activeBalanceApp.financials.salaryCreditBank;
    const targetAcct =
      checklist.bankAccountNumberMasked ||
      (checklist.bankAccountLast4 ? `XXXX${checklist.bankAccountLast4}` : 'Not Linked Yet');
    const targetIfsc = checklist.ifscCode || '';
    const hasLinkedBankOnFile = Boolean(
      checklist.pennyDropVerified ||
        checklist.bankAccountLast4 ||
        checklist.bankAccountNumberMasked ||
        checklist.ifscCode
    );
    const transferEnabled = Boolean(checklist.transferEnabledByAdmin);

    const handleCopyProcUpi = () => {
      if (navigator.clipboard) {
        void navigator.clipboard.writeText(companyUpiId);
        setCopiedCompanyQrUpi(true);
        setTimeout(() => setCopiedCompanyQrUpi(false), 2000);
      }
    };

    const handleSubmitProcessingFeeUtr = (e: React.FormEvent) => {
      e.preventDefault();
      setProcFeeError(null);
      setProcFeeSuccess(null);
      const cleanUtr = procFeeUtrInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (cleanUtr.length < 8) {
        setProcFeeError(
          t(
            'Please enter a valid 12-digit UPI UTR / Transaction Reference number.',
            'कृपया सही 12-अंक का UPI UTR / ट्रांज़ैक्शन रेफरेंस नंबर डालें।'
          )
        );
        return;
      }
      setProcFeeBusy(true);
      setTimeout(() => {
        const paidAt = new Date().toISOString();
        const nextChecklist = {
          ...checklist,
          processingFeePct: 3,
          processingFeeGstPct: 18,
          processingFeeBaseAmount: procFeeBase,
          processingFeeGstAmount: procFeeGst,
          processingFeeTotalAmount: procFeeTotal,
          processingFeeStatus: 'Under Verification' as const,
          processingFeeUtr: cleanUtr,
          processingFeePayerUpi: procFeePayerUpiInput.trim() || undefined,
          processingFeePaidAt: paidAt,
        };
        const tlEvent = {
          id: `tl-${Date.now()}`,
          timestamp: paidAt,
          title: `3% (+ 18% GST) Processing Fee Submitted (${formatINR(procFeeTotal)} · UTR: ${cleanUtr})`,
          description: `Borrower submitted ${formatINR(procFeeTotal)} (${formatINR(procFeeBase)} 3% Processing Fee + ${formatINR(procFeeGst)} 18% GST) via Company QR for My Loan Balance ${formatINR(sanctionedAmt)}. Forwarded to Admin for verification & bank transfer unlock.`,
          actor: 'Client My Loan Balance Desk',
          stage: activeBalanceApp.status,
          isClientVisible: true,
        };
        const updated = updateApplication(activeBalanceApp.id, {
          disbursalChecklist: nextChecklist,
          timeline: [tlEvent, ...activeBalanceApp.timeline],
        });
        if (updated) {
          const procNotif = buildNotificationForApplication(
            updated,
            `3% (+ 18% GST) Processing Fee Submitted (${formatINR(procFeeTotal)} · UTR: ${cleanUtr})`,
            `Your ${formatINR(procFeeTotal)} processing fee UTR (${cleanUtr}) for Loan A/C ${deriveLoanAccountId(updated)} has been submitted for verification. Once confirmed, Admin will enable Transfer to Bank Account.`,
            'Udaan Finance Accounts Desk'
          );
          addClientNotification(procNotif);
          void sendTransactionalEmailApi({
            toEmail: updated.customer.email,
            toName: updated.customer.fullName,
            subject: procNotif.emailSubject || `Processing Fee Submitted - ${updated.id}`,
            textBody: formatFormalEmailText(procNotif, updated),
            htmlBody: buildPremiumBankingEmailHtml(procNotif, updated),
            applicationId: updated.id,
          });
          void emitFinTechWebhookEvent({
            eventType: 'processing_fee.submitted',
            applicationId: updated.id,
            partnerName: updated.assignedPartner,
            status: updated.status,
            summary: `Customer paid ${formatINR(procFeeTotal)} (3% + 18% GST) on Company QR · UTR ${cleanUtr}`,
            payload: {
              sanctionedAmt,
              procFeeBase,
              procFeeGst,
              procFeeTotal,
              utr: cleanUtr,
            },
          });
          setProcFeeSuccess(
            t(
              `UTR ${cleanUtr} submitted! Admin is verifying your ${formatINR(procFeeTotal)} (3% + 18% GST) payment to unlock "Transfer to Bank Account".`,
              `UTR ${cleanUtr} जमा हो गया है! एडमिन ${formatINR(procFeeTotal)} पेमेंट की पुष्टि करके आपका "Transfer to Bank Account" बटन चालू करेंगे।`
            )
          );
        }
        setProcFeeBusy(false);
      }, 280);
    };

    const handleSaveBalanceBank = async (e: React.FormEvent) => {
      e.preventDefault();
      setBalBankError(null);
      const cleanAcct = balAcctInput.replace(/\D/g, '');
      const cleanConfirm = balConfirmAcctInput.replace(/\D/g, '');
      const cleanIfsc = balIfscInput.trim().toUpperCase();
      if (cleanAcct.length < 8) {
        setBalBankError('Please enter your complete Bank Account Number (minimum 8 digits).');
        return;
      }
      if (cleanAcct !== cleanConfirm) {
        setBalBankError('Account Number and Confirm Account Number do not match.');
        return;
      }
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
        setBalBankError('Enter a valid 11-character IFSC code (e.g. HDFC0001024).');
        return;
      }
      setBalBankBusy(true);
      try {
        const res = await verifyBankPennyDropApi({
          applicationId: activeBalanceApp.id,
          accountNumber: cleanAcct,
          ifscCode: cleanIfsc,
          bankName: balBankNameInput.trim() || resolveBankFromIfsc(cleanIfsc) || targetBank,
          accountHolderName: balHolderNameInput.trim() || `${client.firstName} ${client.lastName}`,
        });
        const maskedFull =
          cleanAcct.length > 4
            ? `${'X'.repeat(Math.min(8, cleanAcct.length - 4))}${res.bankAccountLast4}`
            : `XXXX${res.bankAccountLast4}`;
        const nextChecklist = {
          ...checklist,
          pennyDropVerified: true,
          disbursalBankName: res.bankName,
          bankAccountNumberMasked: maskedFull,
          bankAccountLast4: res.bankAccountLast4,
          ifscCode: res.ifscCode,
          accountHolderName: res.accountHolderName,
          bankVerifiedAt: res.verifiedAt,
        };
        const tlEvent = {
          id: `tl-${Date.now()}`,
          timestamp: res.verifiedAt,
          title: `Bank Account Linked in My Balance (${res.bankName} ${maskedFull})`,
          description: `Borrower verified target credit account ${res.bankName} (${maskedFull} · ${res.ifscCode}) via NPCI ₹1 IMPS (${res.pennyDropRef}).`,
          actor: 'Client My Loan Balance Desk',
          stage: activeBalanceApp.status,
          isClientVisible: true,
        };
        updateApplication(activeBalanceApp.id, {
          disbursalChecklist: nextChecklist,
          timeline: [tlEvent, ...activeBalanceApp.timeline],
        });
        setEditingBalanceBank(false);
      } catch (err) {
        setBalBankError(
          err instanceof Error ? err.message : 'Unable to verify bank account details.'
        );
      } finally {
        setBalBankBusy(false);
      }
    };

    const handleTransferToBank = () => {
      if (!transferEnabled || isDisbursed) return;
      if (!hasLinkedBankOnFile) {
        setEditingBalanceBank(true);
        setTransferToast(
          t(
            'Please confirm your Bank Account Number & IFSC in Step 01 above first, then click Transfer.',
            'कृपया ऊपर चरण 01 में अपना बैंक खाता नंबर व IFSC कन्फर्म करें, फिर ट्रांसफर दबाएं।'
          )
        );
        document
          .getElementById('receiving-bank-card')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      setTransferBusy(true);
      setTimeout(() => {
        const requestedAt = new Date().toISOString();
        const bankSummary = `${targetBank} (${targetAcct}${targetIfsc ? ` · ${targetIfsc}` : ''})`;
        const nextChecklist = {
          ...checklist,
          transferRequestedAt: requestedAt,
          transferRequestedBankMasked: bankSummary,
        };
        const tlEvent = {
          id: `tl-${Date.now()}`,
          timestamp: requestedAt,
          title: `Customer Initiated Transfer to Bank Account (${formatINR(sanctionedAmt)})`,
          description: `Borrower triggered "Transfer to Bank Account" from My Loan Balance for ${formatINR(sanctionedAmt)} -> ${bankSummary}. Final Treasury NEFT/IMPS release queued.`,
          actor: 'Client My Loan Balance Desk',
          stage: activeBalanceApp.status,
          isClientVisible: true,
        };
        const updated = updateApplication(activeBalanceApp.id, {
          disbursalChecklist: nextChecklist,
          timeline: [tlEvent, ...activeBalanceApp.timeline],
        });
        if (updated) {
          const transferNotif = buildNotificationForApplication(
            updated,
            `Transfer to Bank Request Received (${formatINR(sanctionedAmt)})`,
            `Your bank transfer request for sanctioned balance ${formatINR(sanctionedAmt)} (Loan A/C ${deriveLoanAccountId(updated)}) to ${bankSummary} has been received by Treasury Desk.`,
            'Udaan Finance Treasury Automation'
          );
          addClientNotification(transferNotif);
          void sendTransactionalEmailApi({
            toEmail: updated.customer.email,
            toName: updated.customer.fullName,
            subject: transferNotif.emailSubject || `Bank Transfer Request Received - ${updated.id}`,
            textBody: formatFormalEmailText(transferNotif, updated),
            htmlBody: buildPremiumBankingEmailHtml(transferNotif, updated),
            applicationId: updated.id,
          });
          void emitFinTechWebhookEvent({
            eventType: 'loan_balance.transfer_requested',
            applicationId: updated.id,
            partnerName: updated.assignedPartner,
            status: updated.status,
            summary: `Customer clicked Transfer to Bank Account for ${formatINR(sanctionedAmt)} -> ${bankSummary}`,
            payload: { sanctionedAmt, bankSummary, requestedAt },
          });
          setTransferToast(
            t(
              `Transfer request submitted for ${formatINR(sanctionedAmt)} to ${bankSummary}! Admin Treasury is releasing the funds.`,
              `${bankSummary} में ${formatINR(sanctionedAmt)} ट्रांसफर करने की रिक्वेस्ट सफलतापूर्वक भेज दी गई है!`
            )
          );
        }
        setTransferBusy(false);
      }, 300);
    };

    const activeLoanAccountId = deriveLoanAccountId(activeBalanceApp);
    const activeQrToken = deriveUniqueQrToken(`${activeBalanceApp.id}-${client.id}`);
    const interestScheduleMeta = computeInterestScheduleMeta(activeBalanceApp);

    return (
      <div className="max-w-3xl mx-auto space-y-5">
        {renderSubHeader(t('My Loan Balance & Bank Transfer', 'मेरा लोन बैलेंस व बैंक ट्रांसफर'), 'account')}

        {/* Multi-loan Switcher */}
        {balanceEligibleApps.length > 1 && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 px-1">
              {t('Select Sanctioned Loan:', 'लोन चुनें:')}
            </span>
            {balanceEligibleApps.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setSelectedBalanceAppId(a.id)}
                className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border ${
                  a.id === activeBalanceApp.id
                    ? 'bg-gradient-to-r from-amber-400 to-amber-300 text-slate-950 border-amber-500 shadow-2xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-transparent'
                }`}
              >
                <span className="font-mono">{deriveLoanAccountId(a)}</span>
                <span>·</span>
                <span className="tabular-nums">
                  {formatINR(a.sanctionDetails?.sanctionedAmount || 0)}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* 1. Private Reserve Sanctioned Loan Balance Wallet Card */}
        <div className="relative overflow-hidden bg-gradient-to-br from-[#FFFDF8] via-[#FEF7DE] to-[#FBEBB6]/85 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/40 text-slate-950 dark:text-white rounded-3xl border-2 border-amber-300/90 dark:border-amber-500/45 ring-1 ring-inset ring-white/85 dark:ring-amber-300/10 p-5 sm:p-7 space-y-5 shadow-md">
          <div className="pointer-events-none -right-14 -top-14 absolute w-52 h-52 rounded-full bg-amber-300/20 dark:bg-amber-500/10 blur-2xl" />
          <div className="pointer-events-none -left-10 -bottom-12 absolute w-40 h-40 rounded-full bg-white/45 dark:bg-amber-400/5 blur-xl" />

          {/* Top Bank Crest & Live Status */}
          <div className="relative flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950 flex items-center justify-center shadow-xs border border-amber-300 shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-900 dark:text-amber-400 block">
                  {t('Udaan Reserve Escrow Wallet', 'उड़ान रिज़र्व एस्क्रो वॉलेट')}
                </span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate block">
                  {showPartners && activeBalanceApp.assignedPartner !== 'Unassigned'
                    ? activeBalanceApp.assignedPartner
                    : 'Udaan Credit Desk'}{' '}
                  · {activeBalanceApp.id}
                </span>
              </div>
            </div>

            <span
              className={`px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wide border shrink-0 inline-flex items-center gap-1.5 ${
                isDisbursed
                  ? 'bg-emerald-600 text-white border-emerald-700 shadow-2xs'
                  : transferEnabled
                  ? 'bg-emerald-100/95 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-400/50'
                  : checklist.processingFeeStatus === 'Under Verification'
                  ? 'bg-white/90 dark:bg-amber-400/20 text-amber-900 dark:text-amber-300 border-amber-400'
                  : 'bg-white/85 dark:bg-amber-400/15 text-amber-950 dark:text-amber-300 border-amber-400/70'
              }`}
            >
              {isDisbursed || transferEnabled ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-300 shrink-0" />
              ) : (
                <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
              )}
              {isDisbursed
                ? t('Credited to Bank ✓', 'बैंक में जमा ✓')
                : transferEnabled
                ? t('Transfer Unlocked ✓', 'ट्रांसफर चालू है ✓')
                : zeroFee || procFeeTotal === 0
                ? t('₹0 Processing Fee ✓', '₹0 प्रोसेसिंग फीस ✓')
                : checklist.processingFeeStatus === 'Under Verification'
                ? t('UTR Under Review', 'UTR सत्यापन में')
                : t('3% + 18% GST Escrow', '3% + 18% GST बाकी')}
            </span>
          </div>

          {/* Escrow Balance Box with Green Rs Amount */}
          <div className="relative rounded-2xl bg-gradient-to-br from-[#FFFDF7] via-[#FEF9E6] to-[#FDEFC8]/85 dark:from-amber-950/35 dark:via-slate-900/90 dark:to-amber-900/25 border-2 border-amber-300/90 dark:border-amber-400/40 ring-1 ring-inset ring-white/85 dark:ring-amber-300/10 p-4 sm:p-5 space-y-2.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-900 dark:text-amber-300">
                <Landmark className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  {isDisbursed
                    ? t('Disbursed to Linked Bank Account', 'बैंक खाते में सफलतापूर्वक ट्रांसफर')
                    : transferEnabled
                    ? t('Escrow Unlocked · Ready for Bank Transfer', 'बैंक ट्रांसफर के लिए तैयार')
                    : t('Escrow Balance Awaiting Transfer Release', 'बैंक ट्रांसफर रिलीज़ के लिए तैयार')}
                </span>
              </div>
              <span className="text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-300 bg-white/80 dark:bg-slate-950/60 border border-amber-300/80 dark:border-amber-500/30 px-2.5 py-0.5 rounded-lg">
                Ref: {activeBalanceApp.sanctionDetails.sanctionLetterNo}
              </span>
            </div>

            <div className="pt-1 space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 block">
                {t('Available Sanctioned Balance', 'उपलब्ध स्वीकृत लोन बैलेंस')}
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  Rs
                </span>
                <strong className="text-2xl sm:text-[34px] font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums tracking-tight leading-none">
                  {sanctionedAmt.toLocaleString('en-IN')}
                </strong>
              </div>
            </div>
          </div>

          {/* 3-Cell Reserve Ledger Strip */}
          <div className="relative grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 sm:p-3.5 rounded-2xl bg-white/75 dark:bg-slate-950/55 border border-amber-300/70 dark:border-amber-500/25 backdrop-blur-xs">
            <div className="space-y-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                {t('Loan Account ID', 'लोन खाता नंबर')}
              </span>
              <strong className="font-mono text-xs font-black text-slate-950 dark:text-amber-300 block truncate">
                {activeLoanAccountId}
              </strong>
            </div>
            <div className="space-y-0.5 sm:border-l sm:border-amber-200/80 dark:sm:border-slate-800 sm:pl-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                {t('Next Interest / EMI Due', 'पहली EMI तारीख')}
              </span>
              <strong className="font-mono text-xs font-black text-slate-950 dark:text-white block">
                {interestScheduleMeta.nextInterestDueDate}
              </strong>
            </div>
            <div className="space-y-0.5 sm:border-l sm:border-amber-200/80 dark:sm:border-slate-800 sm:pl-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                {t('Escrow Token QR', 'एस्क्रो टोकन QR')}
              </span>
              <strong className="font-mono text-xs font-black text-slate-950 dark:text-white block">
                {activeQrToken}
              </strong>
            </div>
          </div>

          {isDisbursed && (
            <div className="relative p-4 rounded-2xl bg-emerald-50/95 dark:bg-emerald-900/60 border border-emerald-300 dark:border-emerald-500/50 text-xs text-emerald-950 dark:text-emerald-50 space-y-1.5 shadow-2xs">
              <strong className="text-sm font-extrabold text-emerald-900 dark:text-amber-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
                <span>
                  {t(
                    'Amount Credited to Your Bank Account!',
                    'यह राशि आपके बैंक खाते में ट्रांसफर हो चुकी है!'
                  )}
                </span>
              </strong>
              <p className="leading-relaxed">
                {targetBank} ({targetAcct}
                {targetIfsc ? ` · ${targetIfsc}` : ''}) · Bank UTR:{' '}
                <strong className="font-mono text-slate-950 dark:text-white">
                  {activeBalanceApp.sanctionDetails.disbursementUtr || 'CONFIRMED'}
                </strong>
              </p>
            </div>
          )}
        </div>

        {/* 2. Disbursal Bank Account Verification / Selection */}
        {!isDisbursed && (
          <div
            id="receiving-bank-card"
            className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 space-y-4 text-xs shadow-xs"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Landmark className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
                    {t('Step 01 · Destination Account', 'चरण 01 · बैंक खाता')}
                  </span>
                  <strong className="text-sm font-extrabold text-slate-900 dark:text-white block">
                    {t('Receiving Bank Account', 'लोन पाने वाला बैंक खाता')}
                  </strong>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t(
                      'Confirm the bank account where your sanctioned balance will be transferred.',
                      'अपना सही बैंक खाता नंबर और IFSC कन्फर्म करें जहाँ पैसा लेना है।'
                    )}
                  </span>
                </div>
              </div>
              {hasLinkedBankOnFile && (
                <button
                  type="button"
                  onClick={() => setEditingBalanceBank((v) => !v)}
                  className="min-h-[36px] px-3.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-[11px] self-start sm:self-auto transition-colors"
                >
                  {editingBalanceBank ? t('Close', 'बंद करें') : t('Change Bank', 'बैंक बदलें')}
                </button>
              )}
            </div>

            {hasLinkedBankOnFile && !editingBalanceBank ? (
              <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-50/80 to-white dark:from-emerald-950/40 dark:to-slate-900 border border-emerald-200 dark:border-emerald-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="space-y-0.5">
                  <strong className="text-emerald-900 dark:text-emerald-300 font-extrabold text-sm flex items-center gap-1.5">
                    <BadgeCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{targetBank} · {targetAcct}</span>
                  </strong>
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 block">
                    {targetIfsc ? `IFSC: ${targetIfsc} · ` : ''}{checklist.accountHolderName || `${client.firstName} ${client.lastName}`}
                  </span>
                </div>
                <span className="px-3 py-1 rounded-full bg-emerald-600 text-white font-bold text-[10px] tracking-wide self-start sm:self-auto shrink-0">
                  {checklist.pennyDropVerified ? 'NPCI Verified ✓' : t('Bank Linked ✓', 'बैंक लिंक ✓')}
                </span>
              </div>
            ) : (
              <form onSubmit={handleSaveBalanceBank} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Account Holder Name *
                    </label>
                    <input
                      type="text"
                      value={balHolderNameInput}
                      onChange={(e) => setBalHolderNameInput(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold text-base sm:text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      11-Character Bank IFSC *
                    </label>
                    <input
                      type="text"
                      maxLength={11}
                      value={balIfscInput}
                      onChange={(e) => {
                        const upper = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11);
                        setBalIfscInput(upper);
                        const detected = resolveBankFromIfsc(upper);
                        if (detected) setBalBankNameInput(detected);
                      }}
                      placeholder="HDFC0001024"
                      className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white font-bold uppercase text-base sm:text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Bank Account Number *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={balAcctInput}
                      onChange={(e) => setBalAcctInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="Enter account number"
                      className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white font-bold text-base sm:text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Confirm Account Number *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={balConfirmAcctInput}
                      onChange={(e) => setBalConfirmAcctInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="Re-enter account number"
                      className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white font-bold text-base sm:text-xs"
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Bank Name
                  </label>
                  <input
                    type="text"
                    value={balBankNameInput}
                    onChange={(e) => setBalBankNameInput(e.target.value)}
                    placeholder="Auto-detected from IFSC"
                    className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold text-base sm:text-xs"
                  />
                </div>
                {balBankError && (
                  <p className="text-rose-600 dark:text-rose-400 font-semibold text-xs">{balBankError}</p>
                )}
                <button
                  type="submit"
                  disabled={balBankBusy}
                  className="w-full min-h-[44px] py-2 bg-gradient-to-r from-[#FBBF24] via-[#F59E0B] to-[#D97706] hover:from-[#F59E0B] hover:to-[#B45309] border border-amber-500/50 text-slate-950 font-black rounded-xl transition-all shadow-xs"
                >
                  {balBankBusy ? 'Verifying via NPCI...' : 'Save & Verify Receiving Bank Account ✓'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* 3. Processing Fee Card OR ₹0 Zero Processing Fee Waiver Card */}
        {!isDisbursed && (zeroFee || procFeeTotal === 0) ? (
          <div className="bg-emerald-50/90 dark:bg-emerald-950/35 rounded-3xl border border-emerald-300 dark:border-emerald-700/70 p-5 sm:p-6 space-y-4 text-xs shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-200 dark:border-emerald-800/60 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-800 dark:text-emerald-400 block">
                  {t('Step 02 · Zero Processing Fee Offer', 'चरण 02 · ₹0 प्रोसेसिंग फीस')}
                </span>
                <h3 className="text-sm sm:text-base font-extrabold text-emerald-950 dark:text-white">
                  {t('₹0 Zero Processing Fee — 100% Waived', '₹0 प्रोसेसिंग फीस — कोई चार्ज नहीं')}
                </h3>
              </div>
              <span className="px-3 py-1 rounded-full text-[11px] font-black bg-emerald-600 text-white self-start sm:self-auto shrink-0">
                ₹0 Fee Waived ✓
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800">
              <div>
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 block">Loan Balance</span>
                <strong className="font-mono font-bold text-sm text-slate-900 dark:text-white tabular-nums">{formatINR(sanctionedAmt)}</strong>
              </div>
              <div>
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 block">Processing Fee</span>
                <strong className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-400">₹0 (0%)</strong>
              </div>
              <div>
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 block">GST</span>
                <strong className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-400">₹0 (0%)</strong>
              </div>
              <div>
                <span className="text-[10px] font-black uppercase text-emerald-800 dark:text-emerald-300 block">Payable Fee</span>
                <strong className="font-mono font-black text-base text-emerald-700 dark:text-emerald-400">₹0</strong>
              </div>
            </div>
            <p className="text-[11px] text-emerald-900 dark:text-emerald-200 font-medium leading-relaxed">
              {t(
                'No processing fee payment is needed on QR. Once your receiving bank account is confirmed in Step 01 and Admin enables release, transfer directly in Step 03.',
                'QR पर किसी प्रोसेसिंग फीस भुगतान की आवश्यकता नहीं है। स्टेप 01 में बैंक खाता जोड़ें और स्टेप 03 से सीधे ट्रांसफर करें।'
              )}
            </p>
          </div>
        ) : !isDisbursed && (
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-amber-300/90 dark:border-amber-500/45 p-5 sm:p-6 space-y-5 text-xs shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-800 dark:text-amber-400 block">
                  {t('Step 02 · Unlock Bank Transfer', 'चरण 02 · बैंक ट्रांसफर चालू करें')}
                </span>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  {t(
                    'Processing Fee (3% + 18% GST) on Company QR',
                    'कंपनी QR पर प्रोसेसिंग फीस (3% + 18% GST) जमा करें'
                  )}
                </h3>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-extrabold self-start sm:self-auto shrink-0 border ${
                  checklist.processingFeeStatus === 'Verified Paid'
                    ? 'bg-emerald-600 text-white border-emerald-700'
                    : checklist.processingFeeStatus === 'Under Verification'
                    ? 'bg-amber-100 dark:bg-amber-400/20 text-amber-900 dark:text-amber-300 border-amber-300'
                    : 'bg-amber-50 dark:bg-slate-800 text-amber-950 dark:text-amber-300 border-amber-300/80 dark:border-slate-700'
                }`}
              >
                {checklist.processingFeeStatus === 'Verified Paid'
                  ? 'Fee Verified Paid ✓'
                  : checklist.processingFeeStatus === 'Under Verification'
                  ? 'UTR Under Verification'
                  : `Payable: ${formatINR(procFeeTotal)}`}
              </span>
            </div>

            {/* Fee Calculation Breakdown Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-gradient-to-r from-[#FFFDF7] via-[#FFF8E4] to-[#FEF2C7]/80 dark:from-amber-950/35 dark:to-slate-900 border border-amber-300/80 dark:border-amber-500/35">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 block">
                  Loan Balance
                </span>
                <strong className="font-mono font-bold text-sm text-slate-900 dark:text-white tabular-nums">
                  {formatINR(sanctionedAmt)}
                </strong>
              </div>
              <div className="sm:border-l sm:border-amber-200/80 dark:sm:border-amber-800/40 sm:pl-3">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 block">
                  Processing (3%)
                </span>
                <strong className="font-mono font-bold text-sm text-slate-900 dark:text-white tabular-nums">
                  {formatINR(procFeeBase)}
                </strong>
              </div>
              <div className="sm:border-l sm:border-amber-200/80 dark:sm:border-amber-800/40 sm:pl-3">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 block">
                  GST (18% on Fee)
                </span>
                <strong className="font-mono font-bold text-sm text-slate-900 dark:text-white tabular-nums">
                  {formatINR(procFeeGst)}
                </strong>
              </div>
              <div className="sm:border-l sm:border-amber-300/80 dark:sm:border-amber-700/50 sm:pl-3">
                <span className="text-[10px] font-black uppercase tracking-wide text-amber-900 dark:text-amber-300 block">
                  Total Payable QR
                </span>
                <strong className="font-mono font-black text-base text-slate-950 dark:text-amber-300 tabular-nums">
                  {formatINR(procFeeTotal)}
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              {/* Official Company Payment QR Pedestal */}
              <div className="lg:col-span-5 bg-gradient-to-br from-[#FFFDF8] via-[#FDF4D7] to-[#FAE29C]/90 dark:from-slate-950 dark:to-slate-900 text-slate-950 dark:text-white rounded-2xl p-4 border border-amber-300/90 dark:border-amber-500/40 ring-1 ring-inset ring-white/80 dark:ring-amber-300/10 space-y-3 shadow-xs">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-black tracking-wider text-amber-900 dark:text-amber-400 flex items-center gap-1.5">
                    <QrCode className="w-3.5 h-3.5" />
                    <span>OFFICIAL TREASURY QR</span>
                  </span>
                  <span className="font-mono font-black text-slate-950 dark:text-white tabular-nums">
                    {formatINR(procFeeTotal)}
                  </span>
                </div>

                <div className="w-40 h-40 mx-auto bg-white rounded-2xl p-2.5 flex items-center justify-center border-2 border-amber-400/90 overflow-hidden shadow-sm">
                  {appCfg.companyPaymentQrImage ? (
                    <img
                      src={appCfg.companyPaymentQrImage}
                      alt={`${companyUpiName} Company Payment QR`}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <svg viewBox="0 0 90 90" className="w-full h-full">
                      <rect x="0" y="0" width="90" height="90" fill="#ffffff" />
                      {qrCellsBalance.map((on, i) => {
                        if (!on) return null;
                        const x = (i % 9) * 10;
                        const y = Math.floor(i / 9) * 10;
                        return (
                          <rect
                            key={i}
                            x={x + 1}
                            y={y + 1}
                            width="8"
                            height="8"
                            rx="1.2"
                            fill="#0f172a"
                          />
                        );
                      })}
                    </svg>
                  )}
                </div>

                <div className="text-center space-y-1 text-xs">
                  <strong className="text-slate-950 dark:text-white block font-extrabold">
                    {companyUpiName}
                  </strong>
                  <div className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-full bg-white/80 dark:bg-slate-800/90 border border-amber-300/80 dark:border-slate-700">
                    <span className="font-mono text-amber-950 dark:text-amber-300 font-bold text-[11px]">
                      {companyUpiId}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyProcUpi}
                      className="px-2 py-0.5 rounded-full bg-amber-300/80 dark:bg-slate-700 hover:bg-amber-400 dark:hover:bg-slate-600 text-slate-950 dark:text-amber-300 text-[10px] font-black inline-flex items-center gap-1 transition-colors"
                    >
                      {copiedCompanyQrUpi ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedCompanyQrUpi ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <span className="text-[10px] text-slate-600 dark:text-slate-400 block pt-0.5">
                    {companyBankLabel}
                  </span>
                </div>
              </div>

              {/* Right Column: UTR Form OR Verified Banner */}
              <div className="lg:col-span-7 space-y-3">
                {checklist.processingFeeStatus === 'Verified Paid' ? (
                  <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 space-y-1.5">
                    <strong className="text-emerald-800 dark:text-emerald-300 font-extrabold flex items-center gap-1.5 text-sm">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        {formatINR(procFeeTotal)} Processing Fee (3% + 18% GST) Verified Paid
                      </span>
                    </strong>
                    {checklist.processingFeeUtr && (
                      <span className="font-mono text-xs text-slate-700 dark:text-slate-300 block">
                        UTR Reference: {checklist.processingFeeUtr}
                      </span>
                    )}
                    {checklist.processingFeeVerifiedAt && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                        Verified on {formatDate(checklist.processingFeeVerifiedAt)}
                      </span>
                    )}
                  </div>
                ) : (
                  <form
                    onSubmit={handleSubmitProcessingFeeUtr}
                    className="p-4 sm:p-5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3.5"
                  >
                    <div className="space-y-0.5">
                      <strong className="text-slate-900 dark:text-white text-sm font-extrabold block">
                        {t(
                          `Scan Company QR & Pay ${formatINR(procFeeTotal)} (3% + 18% GST)`,
                          `कंपनी QR स्कैन करके ${formatINR(procFeeTotal)} (3% + 18% GST) पेमेंट करें`
                        )}
                      </strong>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                        {t(
                          'Submit your 12-digit UPI UTR below. Admin will verify & enable Transfer to Bank.',
                          'पेमेंट करने के बाद नीचे 12-अंक का UTR नंबर सबमिट करें।'
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                          12-Digit UPI UTR / Ref Number *
                        </label>
                        <input
                          type="text"
                          value={procFeeUtrInput}
                          onChange={(e) => setProcFeeUtrInput(e.target.value.toUpperCase())}
                          placeholder="e.g. 631948201942"
                          className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-base sm:text-xs font-bold text-slate-900 dark:text-white"
                          required
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                          Your UPI ID (Optional)
                        </label>
                        <input
                          type="text"
                          value={procFeePayerUpiInput}
                          onChange={(e) => setProcFeePayerUpiInput(e.target.value)}
                          placeholder={prefs.upiId || 'name@okicici'}
                          className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    {procFeeError && (
                      <p className="text-rose-600 dark:text-rose-400 font-semibold text-xs">
                        {procFeeError}
                      </p>
                    )}
                    {procFeeSuccess && (
                      <p className="text-emerald-700 dark:text-emerald-400 font-semibold text-xs">
                        {procFeeSuccess}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={procFeeBusy}
                      className="w-full min-h-[46px] py-2.5 bg-gradient-to-r from-[#FBBF24] via-[#F59E0B] to-[#D97706] hover:from-[#F59E0B] hover:to-[#B45309] border border-amber-500/45 text-slate-950 font-black text-xs rounded-xl transition-all shadow-xs"
                    >
                      {procFeeBusy
                        ? 'Submitting UTR...'
                        : checklist.processingFeeStatus === 'Under Verification'
                        ? 'Update 3% + 18% GST Payment UTR ✓'
                        : `I Have Paid ${formatINR(procFeeTotal)} · Submit UTR ✓`}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 4. ADMIN-CONTROLLED "TRANSFER TO BANK ACCOUNT" ESCROW RELEASE CARD */}
        {!isDisbursed && (
          <div
            className={`rounded-3xl border p-5 sm:p-6 space-y-4 text-xs shadow-xs ${
              transferEnabled
                ? 'bg-gradient-to-br from-emerald-50/90 via-white to-emerald-50/70 dark:from-emerald-950/35 dark:via-slate-900 dark:to-emerald-950/20 border-emerald-400 dark:border-emerald-600'
                : 'bg-gradient-to-br from-[#FFFDF9] via-white to-amber-50/70 dark:from-slate-900 dark:to-slate-900 border-amber-300/80 dark:border-slate-800'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border ${
                    transferEnabled
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700/60'
                  }`}
                >
                  {transferEnabled ? (
                    <Unlock className="w-5 h-5" />
                  ) : (
                    <Lock className="w-5 h-5" />
                  )}
                </div>
                <div className="space-y-0.5">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 block">
                    {t('Step 03 · Final Settlement', 'चरण 03 · अंतिम बैंक ट्रांसफर')}
                  </span>
                  <strong className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white block">
                    {t('Transfer to Bank Account', 'बैंक खाते में लोन ट्रांसफर करें')}
                  </strong>
                  <span className="text-[11px] text-slate-600 dark:text-slate-300 block leading-relaxed">
                    {transferEnabled
                      ? t(
                          `Unlocked by Admin! Release ${formatINR(sanctionedAmt)} directly to ${targetBank} (${targetAcct}).`,
                          `एडमिन द्वारा चालू किया गया! अब आप ${formatINR(sanctionedAmt)} सीधे ${targetBank} (${targetAcct}) में ट्रांसफर कर सकते हैं।`
                        )
                      : zeroFee || procFeeTotal === 0
                      ? t(
                          'Button stays locked until Admin enables Transfer to Bank Account from Admin Panel.',
                          'एडमिन पैनल से "Transfer to Bank Account" बटन चालू होने के बाद आप राशि बैंक में ट्रांसफर कर सकते हैं।'
                        )
                      : t(
                          'Button stays locked until you pay 3% + 18% GST processing fee on Company QR and Admin enables Transfer from Admin Panel.',
                          'जब आप 3% + 18% GST प्रोसेसिंग फीस कंपनी QR पर जमा करेंगे, तब एडमिन पैनल से यह "Transfer to Bank Account" बटन चालू किया जाएगा।'
                        )}
                  </span>
                </div>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wide shrink-0 self-start sm:self-auto ${
                  transferEnabled
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'bg-amber-100 dark:bg-slate-800 text-amber-900 dark:text-amber-300 border border-amber-300/70 dark:border-slate-700'
                }`}
              >
                {transferEnabled ? 'Enabled by Admin ✓' : 'Locked by Admin'}
              </span>
            </div>

            {transferToast && (
              <div className="p-3.5 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 font-bold">
                {transferToast}
              </div>
            )}

            {checklist.transferRequestedAt ? (
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 space-y-1">
                <strong className="text-emerald-800 dark:text-emerald-300 font-extrabold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {t(
                      `Transfer to Bank Request Submitted (${formatINR(sanctionedAmt)})`,
                      `बैंक ट्रांसफर रिक्वेस्ट सफलतापूर्वक भेजी जा चुकी है (${formatINR(sanctionedAmt)})`
                    )}
                  </span>
                </strong>
                <span className="text-[11px] text-slate-600 dark:text-slate-300 block">
                  {checklist.transferRequestedBankMasked || `${targetBank} (${targetAcct})`} · Requested on{' '}
                  {formatDate(checklist.transferRequestedAt)} · Final NEFT/IMPS release in progress.
                </span>
              </div>
            ) : (
              <button
                type="button"
                disabled={!transferEnabled || transferBusy}
                onClick={handleTransferToBank}
                className={`w-full min-h-[50px] py-3 px-4 rounded-2xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-all ${
                  transferEnabled
                    ? 'bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white shadow-md cursor-pointer'
                    : 'bg-slate-200/90 dark:bg-slate-800 text-slate-600 dark:text-slate-400 cursor-not-allowed border border-slate-300/70 dark:border-slate-700'
                }`}
              >
                {transferEnabled ? (
                  <>
                    <Banknote className="w-4 h-4" />
                    <span>
                      {transferBusy
                        ? 'Processing Transfer Request...'
                        : hasLinkedBankOnFile
                        ? t(
                            `Transfer ${formatINR(sanctionedAmt)} to Bank Account →`,
                            `${formatINR(sanctionedAmt)} बैंक खाते में ट्रांसफर करें →`
                          )
                        : t(
                            'Add Bank Account Above & Transfer →',
                            'बैंक खाता जोड़ें और ट्रांसफर करें →'
                          )}
                    </span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>
                      {t(
                        'Transfer to Bank Account (Locked Until Admin Enables)',
                        'Transfer to Bank Account (एडमिन अनलॉक होने तक बंद है)'
                      )}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  /* ==================== DEDICATED KYC DOCUMENT WIZARD SUB-SCREEN ==================== */
  if (screen === 'kyc_wizard') {
    return (
      <div className="max-w-4xl mx-auto space-y-4">
        {renderSubHeader(t('Step-by-Step KYC Upload Wizard', 'KYC दस्तावेज़ अपलोड विज़ार्ड'), 'account')}
        <KycDocumentWizard
          client={client}
          clientApps={clientApps}
          onClientUpdated={onClientUpdated}
          onApplyFirstLoan={() =>
            onApplyProduct(
              'Personal Loan',
              Math.min(client.preApprovedLimit, 500000),
              showPartners ? client.preferredPartner : 'Best Match'
            )
          }
          onViewLoanStatus={onViewLoanStatus}
        />
      </div>
    );
  }

  /* ==================== MAIN ACCOUNT HUB VIEW ==================== */
  if (screen === 'account') {
    const kycChecklist = buildRequiredKycChecklist(client, clientApps[0]);
    const pendingKycDocsCount = kycChecklist.filter(
      (s) => s.status === 'Not Uploaded' || s.status === 'Re-upload Requested'
    ).length;

    const approvedBalApp = balanceEligibleApps.find((a) => a.status === 'approved');
    const headerBalApp = approvedBalApp || balanceEligibleApps[0];
    const headerBalanceAmt = headerBalApp?.sanctionDetails?.sanctionedAmount || 0;
    const headerBalanceIsDisbursed = headerBalApp?.status === 'disbursed';
    const preApprovalFeeRowApp = !headerBalApp
      ? clientApps.find(
          (a) =>
            a.status !== 'rejected' &&
            a.status !== 'disbursed' &&
            (a.disbursalChecklist?.docFeeEnabledByAdmin === true ||
              appCfg.enableDocFeePaymentPage === true)
        )
      : null;
    const effectiveFeeRowApp = headerBalApp || preApprovalFeeRowApp;
    const effectiveFeeRowEnabled = Boolean(
      effectiveFeeRowApp &&
        (effectiveFeeRowApp.disbursalChecklist?.docFeeEnabledByAdmin === true ||
          appCfg.enableDocFeePaymentPage === true)
    );

    const accountRows: {
      id: HubScreen | 'cibil' | 'refer';
      label: string;
      rightNote?: string;
      icon: React.ElementType;
      visible: boolean;
    }[] = [
      {
        id: 'loan_overview',
        label: t('Active Loan', 'एक्टिव लोन'),
        rightNote: headerBalApp
          ? `${formatINR(headerBalanceAmt)} · ${headerBalanceIsDisbursed ? t('Credited ✓', 'जमा ✓') : t('Approved', 'मंजूर')}`
          : clientApps[0]
          ? `${formatINR(clientApps[0].loanRequest.requestedAmount)} · ${
              clientApps[0].status === 'rejected' ? t('Rejected', 'अस्वीकृत') : t('Under Review', 'समीक्षाधीन')
            }`
          : t('No Active Loan', 'कोई लोन नहीं'),
        icon: FileCheck2,
        visible: true,
      },
      {
        id: 'my_balance',
        label: t('Loan Balance & Transfer', 'लोन बैलेंस व ट्रांसफर'),
        rightNote: headerBalApp
          ? headerBalanceIsDisbursed
            ? `${formatINR(headerBalanceAmt)} ✓`
            : formatINR(headerBalanceAmt)
          : '₹0',
        icon: Banknote,
        visible: balanceEligibleApps.length > 0,
      },
      {
        id: 'disbursal_desk',
        label: effectiveFeeRowEnabled
          ? t('₹999 Stamp QR & Disbursal', '₹999 स्टांप QR व डिस्बर्सल')
          : t('Disbursal & Bank Steps', 'डिस्बर्सल व बैंक चरण'),
        rightNote: effectiveFeeRowApp
          ? headerBalanceIsDisbursed
            ? t('Completed ✓', 'पूर्ण ✓')
            : effectiveFeeRowEnabled
            ? effectiveFeeRowApp.disbursalChecklist?.docFeeStatus === 'Verified Paid'
              ? t(`₹${appCfg.documentationFeeAmount ?? 999} Paid ✓`, `₹${appCfg.documentationFeeAmount ?? 999} पूर्ण ✓`)
              : effectiveFeeRowApp.disbursalChecklist?.docFeeStatus === 'Under Verification'
              ? t('UTR / Proof Sent', 'UTR / स्क्रीनशॉट जमा')
              : t(`Pay ₹${appCfg.documentationFeeAmount ?? 999}`, `₹${appCfg.documentationFeeAmount ?? 999} भरें`)
            : t('3 Steps', '3 चरण')
          : t('After Approval', 'अप्रूवल के बाद'),
        icon: Landmark,
        visible: Boolean(effectiveFeeRowApp),
      },
      {
        id: 'kyc_wizard',
        label: t('KYC Documents', 'KYC दस्तावेज़'),
        rightNote:
          pendingKycDocsCount > 0
            ? `${pendingKycDocsCount} ${t('Pending', 'बाकी')}`
            : t('Verified ✓', 'पूर्ण ✓'),
        icon: UploadCloud,
        visible: appCfg.showKycDocumentWizard !== false,
      },
      {
        id: 'my_qr',
        label: t('Borrower QR Pass', 'मेरा QR पास'),
        rightNote: client.id,
        icon: QrCode,
        visible: appCfg.showBorrowerQrPass !== false,
      },
      {
        id: 'my_upi',
        label: t('UPI & Payout Handle', 'UPI व बैंक हैंडल'),
        rightNote: prefs.upiId || t('Link UPI', 'UPI जोड़ें'),
        icon: Wallet,
        visible: appCfg.showUdaanPayUpiBanner !== false,
      },
      {
        id: 'refer',
        label: t('Refer & Earn', 'रेफर और कमाई'),
        rightNote: `Earn ₹${appCfg.referralBonusAmount}`,
        icon: Gift,
        visible: appCfg.showReferAndEarn !== false,
      },
      {
        id: 'cibil',
        label: t('Credit Score & Report', 'क्रेडिट स्कोर व रिपोर्ट'),
        rightNote: t('Free Check', 'फ्री जांच'),
        icon: Gauge,
        visible: appCfg.showCibilChecker !== false,
      },
      {
        id: 'rewards',
        label: t('Udaan Reward Points', 'उड़ान रिवॉर्ड पॉइंट्स'),
        rightNote: `${prefs.udaanPoints} Pts`,
        icon: Star,
        visible: appCfg.showRewardPoints !== false,
      },
      {
        id: 'help',
        label: t('Help & 15-Min RM Support', 'हेल्प और RM सपोर्ट'),
        icon: HelpCircle,
        visible: appCfg.showHelpSupportShortcut !== false,
      },
      {
        id: 'settings',
        label: t('Settings & Policies', 'सेटिंग्स और नीतियां'),
        icon: Settings,
        visible: true,
      },
    ];

    const visibleAccountRows = accountRows.filter((r) => r.visible);

    return (
      <div className="space-y-5 pb-12 sm:pb-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
          {/* Left 7 Cols: Compact Authentic Profile & Loan Summary + Unified Control List */}
          <div className="lg:col-span-7 space-y-4">
            {/* Compact Midnight Navy Member & Balance Header */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className="rounded-3xl bg-gradient-to-br from-[#07142B] via-[#0B1E3E] to-[#122952] text-white border border-amber-400/30 shadow-lg overflow-hidden"
            >
              <div className="p-4 space-y-3">
                {/* Compact Identity Row */}
                <button
                  type="button"
                  onClick={() => setShowProfileDetails((prev) => !prev)}
                  aria-expanded={showProfileDetails}
                  className="w-full flex items-center justify-between gap-3 rounded-xl p-1 -m-1 hover:bg-white/5 transition-colors text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#FDE047] via-[#FBBF24] to-[#D97706] text-[#07142B] font-black text-sm flex items-center justify-center shadow-xs shrink-0">
                      {(client.firstName?.[0] || 'U').toUpperCase()}
                      {(client.lastName?.[0] || '').toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="text-[15px] sm:text-base font-black text-white truncate">
                          {`${client.firstName} ${client.lastName || ''}`.trim()}
                        </h2>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-bold shrink-0 ${
                            client.kycStatus === 'Verified' ? 'text-emerald-300' : 'text-amber-300'
                          }`}
                        >
                          {client.kycStatus === 'Verified' ? (
                            <>
                              <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>{t('Verified', 'वेरिफाइड')}</span>
                            </>
                          ) : (
                            <>
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                              <span>{t('Pending', 'बाकी')}</span>
                            </>
                          )}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-300 block truncate">
                        +91 {client.phone}{client.panNumber ? ` · ${client.panNumber}` : ''}
                      </span>
                    </div>
                  </div>

                  <span className="w-8 h-8 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center text-amber-300 shrink-0">
                    {showProfileDetails || isEditing ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </button>

                {/* Expandable Contact / Email / PAN Summary & Edit Trigger */}
                {(showProfileDetails || isEditing) && (
                  <div className="pt-2.5 border-t border-white/10 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                      <div className="px-3 py-2 rounded-xl bg-white/8 border border-white/10">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-300 block">
                          {t('Mobile', 'मोबाइल')}
                        </span>
                        <strong className="font-mono font-bold text-white block truncate">
                          +91 {client.phone}
                        </strong>
                      </div>
                      <div className="px-3 py-2 rounded-xl bg-white/8 border border-white/10">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-300 block">
                          {t('Email ID', 'ईमेल आईडी')}
                        </span>
                        <strong className="font-medium text-white block truncate">
                          {client.email}
                        </strong>
                      </div>
                      <div className="px-3 py-2 rounded-xl bg-white/8 border border-white/10">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-300 block">
                          {t('PAN No', 'PAN नंबर')}
                        </span>
                        <strong className="font-mono font-bold text-amber-300 block truncate uppercase">
                          {client.panNumber || t('Not Linked', 'लिंक नहीं')}
                        </strong>
                      </div>
                    </div>

                    {isProfileLocked ? (
                      <div className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-bold text-emerald-200 flex items-center justify-center gap-1.5 text-center">
                        <Lock className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                        <span>
                          {t(
                            'Profile & PAN Verified & Locked · Edit disabled until Admin enables it',
                            'प्रोफाइल व PAN सत्यापित व लॉक है · एडमिन अनुमति के बिना बदलाव बंद है'
                          )}
                        </span>
                      </div>
                    ) : !canEditProfile ? (
                      <div className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-[11px] font-bold text-slate-200 flex items-center justify-center gap-1.5 text-center">
                        <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <span>
                          {t(
                            'Profile editing is currently locked by Admin Desk.',
                            'प्रोफाइल बदलाव अभी एडमिन द्वारा बंद है।'
                          )}
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsEditing((p) => !p)}
                        className="w-full min-h-[40px] px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-amber-300/35 text-xs font-bold text-amber-200 flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-amber-300" />
                        <span>
                          {isEditing
                            ? t('Close Editor', 'एडिटर बंद करें')
                            : !client.panNumber || !client.city?.trim()
                            ? t('Complete Profile & PAN Details', 'प्रोफाइल व PAN पूरा करें')
                            : t('Edit Profile & PAN', 'प्रोफाइल व PAN बदलें')}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {/* Compact Sanctioned Balance Strip */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    headerBalApp
                      ? setScreen('my_balance')
                      : onApplyProduct(
                          'Personal Loan',
                          Math.min(client.preApprovedLimit, 500000),
                          showPartners ? client.preferredPartner : 'Best Match'
                        )
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (headerBalApp) {
                        setScreen('my_balance');
                      } else {
                        onApplyProduct(
                          'Personal Loan',
                          Math.min(client.preApprovedLimit, 500000),
                          showPartners ? client.preferredPartner : 'Best Match'
                        );
                      }
                    }
                  }}
                  className="pt-3 border-t border-white/12 flex items-center justify-between gap-3 cursor-pointer group"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-[11px] font-semibold text-amber-200/90 min-w-0">
                      <span className="truncate">
                        {headerBalApp
                          ? showPartners && headerBalApp.assignedPartner !== 'Unassigned'
                            ? headerBalApp.assignedPartner
                            : t('Approved Credit Desk', 'स्वीकृत क्रेडिट डेस्क')
                          : clientApps[0]
                          ? t('Application Under Review', 'आवेदन समीक्षाधीन')
                          : t('Fresh Borrower Account', 'नया खाता · कोई लोन नहीं')}
                      </span>
                      <span className="text-white/30 shrink-0">·</span>
                      <span
                        className={`shrink-0 font-bold ${
                          headerBalApp &&
                          (headerBalanceIsDisbursed || headerBalApp.disbursalChecklist?.transferEnabledByAdmin)
                            ? 'text-emerald-300'
                            : 'text-amber-300'
                        }`}
                      >
                        {headerBalApp
                          ? headerBalanceIsDisbursed
                            ? t('Credited', 'जमा')
                            : headerBalApp.disbursalChecklist?.transferEnabledByAdmin
                            ? t('Ready', 'तैयार')
                            : t('Approved', 'मंजूर')
                          : clientApps[0]
                          ? t('Pending Approval', 'अप्रूवल बाकी')
                          : t('No Active Loan', '₹0 स्वीकृत')}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-2.5">
                      <strong className="text-2xl font-black font-mono text-white tabular-nums tracking-tight leading-none">
                        {formatINR(headerBalanceAmt)}
                      </strong>
                      <span className="text-[11px] font-mono text-slate-300 truncate">
                        {headerBalApp ? deriveLoanAccountId(headerBalApp) : client.id}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (headerBalApp) {
                        setScreen('my_balance');
                      } else if (clientApps[0]) {
                        onViewLoanStatus?.(clientApps[0].id);
                      } else {
                        onApplyProduct(
                          'Personal Loan',
                          Math.min(client.preApprovedLimit, 500000),
                          showPartners ? client.preferredPartner : 'Best Match'
                        );
                      }
                    }}
                    className="min-h-[40px] px-3.5 py-2 bg-gradient-to-r from-[#FDE047] via-[#FBBF24] to-[#D97706] group-hover:brightness-105 text-[#07142B] font-black text-xs rounded-xl shrink-0 inline-flex items-center gap-1 shadow-sm transition-all"
                  >
                    <span>
                      {headerBalApp
                        ? t('Transfer', 'ट्रांसफर')
                        : clientApps[0]
                        ? t('Track', 'स्टेटस')
                        : t('Apply Loan', 'अप्लाई करें')}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                </div>
              </div>

              {savedBanner && (
                <div className="mx-4 mb-4 p-3 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-xs font-bold text-emerald-200">
                  {savedBanner}
                </div>
              )}

              {isEditing && canEditProfile && (
                <form
                  onSubmit={handleSaveProfile}
                  className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 space-y-3 text-xs"
                >
                  {editError && (
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 font-bold text-xs">
                      {editError}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                        {t('Full Name (as per PAN)', 'पूरा नाम (PAN के अनुसार)')}
                      </label>
                      <input
                        type="text"
                        value={editFullName}
                        onChange={(e) => setEditFullName(e.target.value)}
                        placeholder="e.g. Rahul Kumar"
                        className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl text-base sm:text-sm"
                        required
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                        {t('PAN Number', 'PAN नंबर')}
                      </label>
                      <input
                        type="text"
                        maxLength={10}
                        value={editPan}
                        onChange={(e) => setEditPan(e.target.value.toUpperCase())}
                        placeholder="ABCPS8912K"
                        className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl font-mono uppercase text-base sm:text-sm"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                        {t('Employment Type', 'रोजगार का प्रकार')}
                      </label>
                      <select
                        value={editEmployment}
                        onChange={(e) => setEditEmployment(e.target.value as any)}
                        className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl text-base sm:text-sm"
                      >
                        <option value="Salaried">Salaried</option>
                        <option value="Self Employed Professional">Self Employed Professional</option>
                        <option value="Business Owner / MSME">Business Owner / MSME</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                        {t('Monthly Income (₹)', 'मासिक आय (₹)')}
                      </label>
                      <input
                        type="number"
                        value={editSalary}
                        onChange={(e) => setEditSalary(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl font-mono text-base sm:text-sm"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                        {t('City / Town', 'शहर / कस्बा')}
                      </label>
                      <input
                        type="text"
                        value={editCity}
                        onChange={(e) => setEditCity(e.target.value)}
                        placeholder="e.g. Jaipur, Patna, Surat"
                        className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl text-base sm:text-sm"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                        {t('PIN Code (Optional)', 'पिन कोड (वैकल्पिक)')}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={editPincode}
                        onChange={(e) => setEditPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="e.g. 302017"
                        className="w-full min-h-[44px] px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl font-mono text-base sm:text-sm"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[44px] py-2 bg-gradient-to-r from-[#FDE047] via-[#FBBF24] to-[#D97706] hover:brightness-105 text-[#07142B] font-black rounded-xl transition-all"
                  >
                    {t('Save & Sync Profile Details', 'प्रोफाइल विवरण सेव करें')}
                  </button>
                </form>
              )}
            </motion.div>

            {/* Unified Individual Edged FinTech Menu Boxes with Soft Elegant Tint */}
            <div className="space-y-2.5">
              {visibleAccountRows.map((row) => {
                const Icon = row.icon;
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => {
                      if (row.id === 'cibil') {
                        onGoToCibil();
                      } else if (row.id === 'refer') {
                        setScreen('rewards');
                      } else {
                        setScreen(row.id as HubScreen);
                      }
                    }}
                    className="group w-full min-h-[58px] px-4 sm:px-5 py-3 rounded-2xl bg-gradient-to-r from-[#FFFFFF] via-[#FDFCF8] to-[#FFF6E0]/75 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/20 border border-amber-200/85 dark:border-slate-800 hover:border-amber-400/90 dark:hover:border-amber-500/45 ring-1 ring-inset ring-white/90 dark:ring-white/5 shadow-2xs hover:shadow-xs flex items-center justify-between gap-3 transition-all text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#FFFDF7] to-[#FEF2CC] dark:from-slate-800 dark:to-slate-800 text-[#0A1E40] dark:text-amber-400 border border-amber-200/90 dark:border-amber-500/25 shadow-2xs flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-[13px] sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {row.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {row.rightNote && (
                        <span className="text-xs font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {row.rightNote}
                        </span>
                      )}
                      <ChevronRight className="w-4 h-4 text-amber-500 dark:text-amber-400 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right 5 Cols: Quick KYC Readiness, Cloud Sync & Utilities */}
          <div className="lg:col-span-5 space-y-5">
            {(() => {
              const latestApp = clientApps[0];
              const bankLast4 = latestApp?.disbursalChecklist?.bankAccountLast4;
              const bankIfsc = latestApp?.disbursalChecklist?.ifscCode;
              const pennyOk = latestApp?.disbursalChecklist?.pennyDropVerified;
              const mandateStatus = latestApp?.disbursalChecklist?.eMandateStatus || 'Not Started';

              return (
                <div className="bg-gradient-to-br from-[#FFFFFF] via-[#FDFCF8] to-[#FFF6E0]/70 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/20 rounded-2xl border border-amber-200/85 dark:border-slate-800 ring-1 ring-inset ring-white/90 dark:ring-white/5 p-5 space-y-3 text-xs shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <strong className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate block">
                          {t('KYC & Verification Summary', 'KYC और वेरिफिकेशन स्टेटस')}
                        </strong>
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 truncate block">
                          {client.kycStatus} · {t('Mobile, PAN, Income & Bank', 'मोबाइल, PAN, आय व बैंक')}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAllKycDetails((prev) => !prev)}
                      className="min-h-[34px] px-3 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-300 font-extrabold text-[11px] flex items-center gap-1 shrink-0 transition-colors"
                    >
                      <span>{showAllKycDetails ? t('Hide', 'बंद करें') : t('View All', 'पूरा देखें')}</span>
                      {showAllKycDetails ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Expanded Full Verification Dossier (Everything shows ONLY when View All is clicked) */}
                  {showAllKycDetails && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3.5 text-[11px]">
                      {/* Core 4 Verification Rows */}
                      <div className="space-y-2 text-xs">
                        {[
                          {
                            label: t('Mobile Verified', 'मोबाइल वेरिफाइड'),
                            val: `+91 ${client.phone}`,
                            ok: true,
                          },
                          {
                            label: t('NSDL PAN Linked', 'PAN लिंक स्टेटस'),
                            val: client.panNumber || t('Not Linked Yet', 'अभी लिंक नहीं'),
                            ok: !!client.panNumber,
                          },
                          {
                            label: t('Monthly Income', 'मासिक आय'),
                            val: `${formatINR(client.monthlySalary)}/mo`,
                            ok: true,
                          },
                          {
                            label: t('UPI Handle', 'UPI आईडी'),
                            val: prefs.upiId || t('Link UPI Handle', 'UPI जोड़ें'),
                            ok: !!prefs.upiId,
                          },
                        ].map((item) => (
                          <div
                            key={item.label}
                            className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2"
                          >
                            <span className="text-slate-600 dark:text-slate-400">{item.label}</span>
                            <strong className={`font-mono ${item.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                              {item.val}
                            </strong>
                          </div>
                        ))}
                      </div>
                      {/* Section A: Borrower Identity & Standing */}
                      <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                        <span className="font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wider text-[10px] block">
                          {t('1. Identity & Compliance Profile', '1. पहचान और प्रोफाइल विवरण')}
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Client ID</span>
                            <strong className="font-mono text-slate-900 dark:text-slate-100">{client.id}</strong>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">KYC Standing</span>
                            <strong
                              className={
                                client.kycStatus === 'Verified'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-800 dark:text-amber-400'
                              }
                            >
                              {client.kycStatus}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Registered Email</span>
                            <strong className="text-slate-900 dark:text-slate-100 truncate block">{client.email}</strong>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">City / Employment</span>
                            <strong className="text-slate-900 dark:text-slate-100 truncate block">
                              {client.city} · {client.employmentType.split(' ')[0]}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Pre-Approved Cap</span>
                            <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                              {formatINR(client.preApprovedLimit)}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">
                              {showPartners ? 'Preferred Partner' : 'Credit Processing Desk'}
                            </span>
                            <strong className="text-slate-900 dark:text-slate-100 truncate block">
                              {showPartners ? client.preferredPartner : 'Udaan Direct Desk'}
                            </strong>
                          </div>
                        </div>
                      </div>

                      {/* Section B: Disbursal Bank Account & Mandate Readiness */}
                      <div className="p-3.5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-emerald-950 dark:text-emerald-300 uppercase tracking-wider text-[10px] flex items-center gap-1">
                            <Landmark className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                            <span>{t('2. Disbursal Bank & Payout Readiness', '2. बैंक खाता व पेआउट स्टेटस')}</span>
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                              pennyOk
                                ? 'bg-emerald-100 dark:bg-emerald-900/70 text-emerald-800 dark:text-emerald-300'
                                : 'bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-300'
                            }`}
                          >
                            {pennyOk ? 'IMPS Verified ✓' : bankLast4 ? 'Linked' : 'Pending'}
                          </span>
                        </div>

                        {latestApp ? (
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <span className="text-slate-500 dark:text-slate-400 block">Disbursal Bank</span>
                              <strong className="text-slate-900 dark:text-slate-100 truncate block">
                                {latestApp.financials.salaryCreditBank}
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-500 dark:text-slate-400 block">Account &amp; IFSC</span>
                              <strong className="font-mono text-slate-900 dark:text-slate-100 block">
                                {bankLast4 ? `**${bankLast4}` : 'Not Added'}{' '}
                                {bankIfsc ? `· ${bankIfsc}` : ''}
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-500 dark:text-slate-400 block">NPCI e-Mandate</span>
                              <strong
                                className={
                                  mandateStatus === 'Verified Active'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-800 dark:text-amber-400'
                                }
                              >
                                {mandateStatus}
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-500 dark:text-slate-400 block">Linked Loan File</span>
                              <strong className="font-mono text-slate-900 dark:text-slate-100">{latestApp.id}</strong>
                            </div>
                          </div>
                        ) : (
                          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                            Disbursal Bank Account (IFSC + A/C) &amp; ₹1 IMPS Penny-Drop are added during Step 4 of your loan application.
                          </p>
                        )}
                      </div>

                      {/* Section C: Document & Live Selfie KYC Checklist Breakdown */}
                      <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wider text-[10px] flex items-center gap-1">
                            <FileCheck2 className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                            <span>
                              {t(
                                `3. KYC Documents & Selfie Checklist (${kycChecklist.length})`,
                                `3. KYC दस्तावेज़ व सेल्फी सूची (${kycChecklist.length})`
                              )}
                            </span>
                          </span>
                          <span className="font-mono font-bold text-slate-600 dark:text-slate-400">
                            {kycChecklist.filter((d) => d.status === 'Verified' || d.status === 'Pending Review').length}/
                            {kycChecklist.length} Ready
                          </span>
                        </div>

                        <div className="space-y-1.5">
                          {kycChecklist.map((doc) => (
                            <div
                              key={doc.key}
                              className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <strong className="text-slate-900 dark:text-slate-100 block truncate">
                                  {doc.name}
                                </strong>
                                <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 block truncate">
                                  {doc.existingDoc?.fileName || doc.category}
                                </span>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded font-bold text-[10px] shrink-0 ${
                                  doc.status === 'Verified'
                                    ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                                    : doc.status === 'Pending Review'
                                    ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300'
                                    : doc.status === 'Re-upload Requested'
                                    ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                                }`}
                              >
                                {doc.status === 'Verified'
                                  ? 'Verified ✓'
                                  : doc.status === 'Not Uploaded'
                                  ? 'Pending'
                                  : doc.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Quick Action Row inside Expanded Summary */}
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setScreen('kyc_wizard')}
                          className="min-h-[38px] px-3 py-1.5 bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 border border-amber-500/60 text-slate-950 font-black rounded-xl text-[11px] transition-colors"
                        >
                          {t('Upload / Update KYC →', 'KYC अपलोड करें →')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setScreen('my_upi')}
                          className="min-h-[38px] px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-bold rounded-xl text-[11px] transition-colors"
                        >
                          {t('Manage UPI & Bank →', 'UPI व बैंक बदलें →')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Live Biometric App Lock (FaceID/Fingerprint) & Fraud Protection Shield (Collapsed by default) */}
            <div className="bg-gradient-to-br from-[#FFFFFF] via-[#FDFCF8] to-[#FFF6E0]/70 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/20 rounded-2xl border border-amber-200/85 dark:border-slate-800 ring-1 ring-inset ring-white/90 dark:ring-white/5 p-5 space-y-3 text-xs shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Fingerprint className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <strong className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate block">
                      {t('Biometric Lock & Security', 'बायोमेट्रिक लॉक व सुरक्षा')}
                    </strong>
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      {bioPrefs.enabled ? t('Lock Active ✓', 'लॉक चालू ✓') : t('Paused', 'बंद')} ·{' '}
                      {lastSecLog ? lastSecLog.city : client.city}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBiometricDetails((prev) => !prev)}
                  className="min-h-[34px] px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 hover:border-amber-300 text-slate-900 dark:text-slate-100 font-bold text-[11px] flex items-center gap-1 shrink-0 transition-colors"
                >
                  <span>{showBiometricDetails ? t('Hide', 'बंद करें') : t('View All', 'खोलें')}</span>
                  {showBiometricDetails ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {showBiometricDetails && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 space-y-1.5 text-[11px]">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Biometric Modality:</span>
                      <strong className="font-mono text-slate-900 dark:text-slate-100">{bioPrefs.modalityLabel}</strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Passkey Status:</span>
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                        {bioPrefs.credentialId ? 'WebAuthn Enrolled ✓' : '4-Digit mPIN + Prompt'}
                      </strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Device Fingerprint:</span>
                      <strong className="font-mono text-slate-900 dark:text-slate-100">{getOrCreateDeviceFingerprint()}</strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Last Login City / IP:</span>
                      <strong className="font-mono text-slate-800 dark:text-slate-200">
                        {lastSecLog ? `${lastSecLog.city} (${lastSecLog.ipAddress})` : client.city}
                      </strong>
                    </div>
                  </div>

                  {bioMsg && (
                    <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300 font-semibold text-[11px]">
                      {bioMsg}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={bioBusy}
                      onClick={() => void handleEnrollBiometric()}
                      className="min-h-[40px] px-3 py-2 bg-amber-100 dark:bg-slate-800 hover:bg-amber-200 dark:hover:bg-slate-700 border border-amber-300 dark:border-slate-700 text-amber-950 dark:text-amber-400 font-bold rounded-xl flex items-center justify-center gap-1.5"
                    >
                      <Fingerprint className="w-3.5 h-3.5" />
                      <span>{bioBusy ? 'Checking...' : bioPrefs.credentialId ? 'Re-Sync Passkey' : 'Enroll Biometric'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleBiometricLock}
                      className="min-h-[40px] px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold rounded-xl"
                    >
                      {bioPrefs.enabled ? 'Disable App Lock' : 'Enable App Lock'}
                    </button>
                  </div>

                  <form onSubmit={handleUpdateSecurityPin} className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={pinDraft}
                        onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="4-digit mPIN"
                        className="w-full min-h-[40px] pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-slate-900 dark:text-slate-100 text-base sm:text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      className="min-h-[40px] px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-xl shrink-0"
                    >
                      Save mPIN
                    </button>
                  </form>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={gpsBusy}
                      onClick={() => void handleVerifyGpsLocation()}
                      className="min-h-[40px] px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl transition-colors"
                    >
                      {gpsBusy ? 'Verifying GPS...' : 'Verify GPS Location'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        lockPortalBiometricSession(client.id);
                        onLockApp?.();
                      }}
                      className="min-h-[40px] px-3 py-2 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-bold rounded-xl flex items-center justify-center gap-1.5"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Lock My App Now</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Cross-Device Cloud Sync Card (Collapsed by default) */}
            <div className="p-5 bg-gradient-to-br from-[#FFFFFF] via-[#FDFCF8] to-[#FFF6E0]/70 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/20 rounded-2xl border border-amber-200/85 dark:border-slate-800 ring-1 ring-inset ring-white/90 dark:ring-white/5 space-y-3 text-xs shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <strong className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate block">
                    {t('Cross-Device Cloud Sync', 'क्लाउड सिंक (मोबाइल ↔ लैपटॉप)')}
                  </strong>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate block">
                    {cloudAuth.user
                      ? `${cloudAuth.user.email}`
                      : t('Connect Google for cross-device backup', 'Google से सिंक करने के लिए खोलें')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCloudSyncDetails((prev) => !prev)}
                  className="min-h-[34px] px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 hover:border-amber-300 text-slate-900 dark:text-slate-100 font-bold text-[11px] flex items-center gap-1 shrink-0 transition-colors"
                >
                  <span>{showCloudSyncDetails ? t('Hide', 'बंद करें') : t('View All', 'खोलें')}</span>
                  {showCloudSyncDetails ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {showCloudSyncDetails && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <span className="text-slate-600 dark:text-slate-300 block leading-relaxed">
                    {cloudAuth.user
                      ? t(
                          'Your loan files, notifications, e-Mandate & GRO tickets sync live via Firebase Cloud.',
                          'आपकी लोन फाइलें, नोटिफिकेशन और टिकट क्लाउड पर लाइव सिंक हैं।'
                        )
                      : t(
                          'Connect Google so your approvals and documents follow you across mobile and laptop devices.',
                          'अपना Google जोड़ें ताकि किसी भी फोन या लैपटॉप पर फाइल खुल सके।'
                        )}
                  </span>
                  {cloudAuth.user ? (
                    <button
                      type="button"
                      onClick={() => void signOutFromGoogleCloud()}
                      className="w-full min-h-[40px] px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold rounded-xl"
                    >
                      {t('Disconnect Google Sync', 'Google सिंक हटाएं')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={cloudBusy}
                      onClick={async () => {
                        setCloudBusy(true);
                        try {
                          await signInWithGoogleCloud();
                        } finally {
                          setCloudBusy(false);
                        }
                      }}
                      className="w-full min-h-[42px] px-4 py-2 bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 border border-amber-500/60 text-slate-950 font-extrabold rounded-xl"
                    >
                      {cloudBusy ? t('Connecting...', 'कनेक्ट हो रहा है...') : t('Connect Google Cloud Sync', 'Google क्लाउड सिंक जोड़ें')}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Quick Account Utilities (Collapsed by default) */}
            <div className="bg-gradient-to-br from-[#FFFFFF] via-[#FDFCF8] to-[#FFF6E0]/70 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/20 rounded-2xl border border-amber-200/85 dark:border-slate-800 ring-1 ring-inset ring-white/90 dark:ring-white/5 p-5 space-y-3 text-xs shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CreditCard className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <div className="min-w-0">
                    <strong className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate block">
                      {t('Quick Account Utilities', 'त्वरित उपयोगिता')}
                    </strong>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate block">
                      {cibilEnabled
                        ? t('CIBIL Soft Check · Letter Verifier', 'CIBIL जांच · लेटर वेरिफिकेशन')
                        : t('Official Letter Verifier & Docs', 'आधिकारिक लेटर वेरिफिकेशन')}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowUtilitiesDetails((prev) => !prev)}
                  className="min-h-[34px] px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 hover:border-amber-300 text-slate-900 dark:text-slate-100 font-bold text-[11px] flex items-center gap-1 shrink-0 transition-colors"
                >
                  <span>{showUtilitiesDetails ? t('Hide', 'बंद करें') : t('View All', 'खोलें')}</span>
                  {showUtilitiesDetails ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {showUtilitiesDetails && (
                <div className={`pt-3 border-t border-slate-100 dark:border-slate-800 grid ${cibilEnabled ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                  {cibilEnabled && (
                    <button
                      type="button"
                      onClick={onGoToCibil}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 border border-amber-500/60 text-slate-950 font-bold text-left"
                    >
                      {t('CIBIL Check →', 'CIBIL जांचें →')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('udaan_open_verifier'))}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-bold text-left"
                  >
                    {t('Verify Letter →', 'लेटर जांचें →')}
                  </button>
                </div>
              )}
            </div>

            {appCfg.showInstallAppBanner !== false && <PWAInstallButton fullWidthCard />}

            <button
              type="button"
              onClick={() => {
                clearClientSession();
                onLogout();
              }}
              className="w-full min-h-[48px] py-2.5 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 font-bold text-xs rounded-2xl border border-rose-200 dark:border-rose-800 flex items-center justify-center gap-2 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>{t('Logout from Udaan Finance App', 'उड़ान फाइनेंस ऐप से लॉगआउट करें')}</span>
            </button>
          </div>
        </div>

        {/* Collapsible KYC Document Upload Wizard (Closed by default — opens on View All / Open) */}
        {appCfg.showKycDocumentWizard !== false && (
          <div className="bg-gradient-to-br from-[#FFFFFF] via-[#FDFCF8] to-[#FFF6E0]/70 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/20 rounded-2xl border border-amber-200/85 dark:border-slate-800 ring-1 ring-inset ring-white/90 dark:ring-white/5 overflow-hidden shadow-2xs">
            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <UploadCloud className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <strong className="text-sm font-extrabold text-slate-900 dark:text-slate-100 block truncate">
                    {t('Step-by-Step KYC & Live Selfie Upload Wizard', 'KYC दस्तावेज़ व लाइव सेल्फी अपलोड विज़ार्ड')}
                  </strong>
                  <span className="text-xs text-slate-500 dark:text-slate-400 block truncate">
                    {kycChecklist.length - pendingKycDocsCount}/{kycChecklist.length} {t('Completed · Aadhaar, PAN, Live Selfie & Income Docs', 'पूर्ण · आधार, PAN, सेल्फी व इनकम डॉक्यूमेंट्स')}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInlineKycWizard((prev) => !prev)}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 border border-amber-500/60 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <span>{showInlineKycWizard ? t('Hide Wizard', 'बंद करें') : t('View All / Open', 'पूरा खोलें')}</span>
                {showInlineKycWizard ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>
            {showInlineKycWizard && (
              <div className="border-t border-slate-200 dark:border-slate-800 p-4 sm:p-5 bg-slate-50/50 dark:bg-slate-950/60">
                <KycDocumentWizard
                  client={client}
                  clientApps={clientApps}
                  onClientUpdated={onClientUpdated}
                  onApplyFirstLoan={() =>
                    onApplyProduct(
                      'Personal Loan',
                      Math.min(client.preApprovedLimit, 500000),
                      showPartners ? client.preferredPartner : 'Best Match'
                    )
                  }
                  onViewLoanStatus={onViewLoanStatus}
                />
              </div>
            )}
          </div>
        )}

        {/* Collapsible RM Digital ID & Grievance Desk (Closed by default — opens on View All / Open) */}
        <div className="bg-gradient-to-br from-[#FFFFFF] via-[#FDFCF8] to-[#FFF6E0]/70 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/20 rounded-2xl border border-amber-200/85 dark:border-slate-800 ring-1 ring-inset ring-white/90 dark:ring-white/5 overflow-hidden shadow-2xs">
          <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5 text-amber-700 dark:text-amber-400" />
              </div>
              <div className="min-w-0">
                <strong className="text-sm font-extrabold text-slate-900 dark:text-slate-100 block truncate">
                  {t('Dedicated RM Digital ID & Grievance Desk', 'आपका RM डिजिटल ID और शिकायत निवारण डेस्क')}
                </strong>
                <span className="text-xs text-slate-500 dark:text-slate-400 block truncate">
                  RM {cms.rmDirectory[0]?.name || 'Shivam Singh Rajput'} ({cms.rmDirectory[0]?.code || 'UF-RM101'}) · {cms.groSla} GRO SLA
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowInlineRmDesk((prev) => !prev)}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-300 font-extrabold text-xs flex items-center gap-1.5 shrink-0 transition-colors"
            >
              <span>{showInlineRmDesk ? t('Hide Desk', 'बंद करें') : t('View All / Open', 'पूरा खोलें')}</span>
              {showInlineRmDesk ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
          {showInlineRmDesk && (
            <div className="border-t border-slate-200 dark:border-slate-800 p-4 sm:p-5 bg-slate-50/50 dark:bg-slate-950/60">
              <RmDigitalIdAndGrievanceDesk
                applicationId={clientApps[0]?.id || client.id}
                clientName={`${client.firstName} ${client.lastName}`}
                clientPhone={client.phone}
                clientEmail={client.email}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ==================== SETTINGS DIRECTORY VIEW (SCREENSHOTS 4 & 5) ==================== */
  if (screen === 'settings') {
    const allSettingsRows: {
      id: HubScreen | 'lang' | 'logout';
      label: string;
      icon: React.ElementType;
      right?: string;
      visible: boolean;
    }[] = [
      { id: 'comm_prefs', label: t('Communication Preferences', 'संदेश व अलर्ट सेटिंग्स'), icon: SlidersHorizontal, visible: appCfg.showCommPreferences !== false },
      { id: 'help', label: t('Help & Customer Support', 'सहायता और सपोर्ट'), icon: HelpCircle, visible: appCfg.showHelpSupportShortcut !== false },
      { id: 'about_us', label: t('About Udaan Finance', 'हमारे बारे में (About Us)'), icon: Info, visible: appCfg.showPolicyReader !== false },
      { id: 'legal', label: t('Legal & Fair Practices', 'कानूनी व नियम (Legal)'), icon: Scale, visible: appCfg.showPolicyReader !== false },
      { id: 'grievance_policy', label: t('Grievance Redressal Policy', 'शिकायत निवारण नीति'), icon: ShieldAlert, visible: appCfg.showPolicyReader !== false },
      { id: 'lending_partners', label: t('Authorized Lending Partners (8)', 'हमारे 8 पार्टनर बैंक'), icon: Building2, visible: showPartners },
      {
        id: 'lang',
        label: t('Change Language / भाषा बदलें', 'भाषा बदलें / Language'),
        icon: Languages,
        right: lang === 'en' ? 'English' : 'हिंदी',
        visible: true,
      },
      { id: 'logout', label: t('Logout', 'लॉगआउट'), icon: LogOut, visible: true },
    ];
    const settingsRows = allSettingsRows.filter((r) => r.visible);

    return (
      <div className="max-w-2xl mx-auto space-y-4">
        {renderSubHeader(
          t('Settings', 'सेटिंग्स'),
          'account',
          <span className="text-[11px] font-mono font-bold text-slate-400">
            {appCfg.appVersionLabel || 'v2.5.0'}
          </span>
        )}

        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden shadow-xs">
          {settingsRows.map((row) => {
            const Icon = row.icon;
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => {
                  if (row.id === 'lang') {
                    setLang(lang === 'en' ? 'hi' : 'en');
                  } else if (row.id === 'logout') {
                    clearClientSession();
                    onLogout();
                  } else {
                    setScreen(row.id);
                  }
                }}
                className="w-full min-h-[58px] px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-amber-50/40 dark:hover:bg-slate-800/70 transition-colors text-left"
              >
                <div className="flex items-center gap-3.5">
                  <Icon className={`w-5 h-5 ${row.id === 'logout' ? 'text-rose-600 dark:text-rose-400' : 'text-slate-600 dark:text-slate-400'}`} />
                  <span className={`text-sm font-semibold ${row.id === 'logout' ? 'text-rose-700 dark:text-rose-400 font-bold' : 'text-slate-900 dark:text-slate-100'}`}>
                    {row.label}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {row.right && (
                    <span className="text-xs font-bold text-amber-800 dark:text-amber-400">{row.right}</span>
                  )}
                  {row.id !== 'logout' && <ChevronRight className="w-4 h-4 text-amber-500 dark:text-amber-400" />}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  /* ==================== COMMUNICATION PREFERENCES (SCREENSHOT 3) ==================== */
  if (screen === 'comm_prefs') {
    return (
      <div className="max-w-2xl mx-auto space-y-4">
        {renderSubHeader(t('Communication Preferences', 'संदेश व अलर्ट सेटिंग्स'), 'settings')}

        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-5 shadow-xs">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-1">
              <strong className="text-base font-extrabold text-slate-900 dark:text-slate-100 block">
                {t('Send Promotional communication', 'लोन ऑफर्स व प्रोमोशनल अलर्ट')}
              </strong>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {t(
                  'Toggle off to opt out of promotional offers received on SMS, Email and WhatsApp.',
                  'SMS, ईमेल और व्हाट्सऐप पर ऑफर संदेश बंद करने के लिए इसे ऑफ करें।'
                )}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.promoAlertsEnabled}
              onClick={togglePromoAlerts}
              className={`relative w-14 h-8 rounded-full transition-colors shrink-0 ${
                prefs.promoAlertsEnabled ? 'bg-amber-400' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`absolute top-1 left-1 w-6 h-6 rounded-full bg-slate-900 transition-transform ${
                  prefs.promoAlertsEnabled ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <DevicePushAlertCard client={client} clientApps={clientApps} />

          <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-300 font-medium">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <span>
              {t(
                'You will always receive mandatory transaction, sanction approval, and loan repayment communication.',
                'लोन सैंक्शन, ट्रांज़ैक्शन और EMI रीपेमेंट की ज़रूरी सूचनाएं हमेशा मिलती रहेंगी।'
              )}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setScreen('settings')}
            className="w-full min-h-[48px] py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm rounded-2xl"
          >
            {t('Back to Settings', 'वापस जाएं')}
          </button>
        </div>
      </div>
    );
  }

  /* ==================== MY QR BORROWER PASS ==================== */
  if (screen === 'my_qr') {
    const clientQrToken = deriveUniqueQrToken(`${client.id}-${client.phone}`);
    const latestLoanAcctId = clientApps[0] ? deriveLoanAccountId(clientApps[0]) : null;
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://www.udaanloan.in';
    const borrowerQrUrl = `${origin}/?verify=${encodeURIComponent(clientQrToken)}`;
    const rmCode = cms.rmDirectory[0]?.code || 'UF-RM101';
    const fullBorrowerName = `${client.firstName} ${client.lastName}`.trim();

    const handleDownloadPass = () => {
      void downloadBorrowerQrPassPng({
        borrowerName: fullBorrowerName,
        clientId: client.id,
        maskedPhone: `+91 ${client.phone}`,
        qrToken: clientQrToken,
        qrVerifyUrl: borrowerQrUrl,
        preApprovedLimitText: formatINR(client.preApprovedLimit),
        rmCode,
        loanAccountId: latestLoanAcctId,
      }).then(() => {
        setQrDownloadedToast(true);
        setTimeout(() => setQrDownloadedToast(false), 3000);
      });
    };

    const handleCopyQrLink = () => {
      if (navigator.clipboard) {
        void navigator.clipboard.writeText(borrowerQrUrl);
        setCopiedQrLink(true);
        setTimeout(() => setCopiedQrLink(false), 2500);
      }
    };

    const handleTestLiveScan = () => {
      window.dispatchEvent(
        new CustomEvent('udaan_open_verifier', { detail: { query: clientQrToken } })
      );
    };

    return (
      <div className="max-w-md mx-auto space-y-4 pb-6">
        {renderSubHeader(t('My Digital Borrower QR Pass', 'मेरा डिजिटल QR पास'), 'account')}

        {/* Premium Corporate Navy & Gold Verified Borrower Card */}
        <div className="relative overflow-hidden bg-gradient-to-br from-[#07142B] via-[#0F172A] to-[#1E293B] text-white rounded-3xl border-2 border-amber-400/60 shadow-2xl p-5 sm:p-6 space-y-5">
          {/* Top Gold Accent Bar */}
          <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-500" />
          <div className="pointer-events-none -right-12 -top-12 absolute w-40 h-40 rounded-full bg-amber-400/10 blur-2xl" />

          {/* Masthead Strip */}
          <div className="relative flex items-center justify-between gap-2 pt-1">
            <UdaanBlueLogo compact tagline="Verified Borrower Digital Pass" />
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-mono text-[10px] font-extrabold tracking-wider shrink-0">
              <BadgeCheck className="w-3.5 h-3.5 text-emerald-300" />
              ACTIVE PASS
            </span>
          </div>

          {/* Borrower Identity */}
          <div className="text-center space-y-1">
            <h3 className="text-xl font-black tracking-tight text-white">
              {fullBorrowerName}
            </h3>
            <p className="font-mono text-xs text-slate-300">
              +91 {client.phone} · Client ID:{' '}
              <strong className="text-white">{client.id}</strong>
            </p>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-300 font-mono text-[11px] font-bold">
              <span>QR SEAL: {clientQrToken}</span>
              {latestLoanAcctId && <span>· A/C {latestLoanAcctId}</span>}
            </div>
          </div>

          {/* Real Scannable Level-H QR Matrix with Centered Udaan Emblem */}
          <div className="flex flex-col items-center">
            <div className="bg-white p-3.5 rounded-2xl border-2 border-amber-400 shadow-[0_8px_30px_rgba(251,191,36,0.25)] inline-block">
              <UdaanQrPassSvg
                value={borrowerQrUrl}
                size={208}
                ariaLabel={`Unique Scannable Borrower QR Pass for ${fullBorrowerName}`}
              />
            </div>
            <span className="mt-2.5 text-[11px] text-amber-200/90 font-semibold tracking-wide">
              {t(
                'Scan with any mobile camera or QR scanner to verify live',
                'लाइव सत्यापन के लिए किसी भी फोन कैमरे या QR स्कैनर से स्कैन करें'
              )}
            </span>
          </div>

          {/* Eligibility & Desk Details */}
          <div className="grid grid-cols-2 gap-2.5 text-left bg-white/5 border border-amber-400/25 rounded-2xl p-3.5">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
                {t('Pre-Approved Limit', 'प्री-अप्रूव्ड लिमिट')}
              </span>
              <strong className="font-mono text-base font-black text-amber-300 tabular-nums">
                {formatINR(client.preApprovedLimit)}
              </strong>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
                {t('KYC & Assigned RM', 'KYC और RM कोड')}
              </span>
              <strong className="font-mono text-xs font-bold text-white block mt-0.5">
                {client.kycStatus} · {rmCode}
              </strong>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <button
            type="button"
            onClick={handleDownloadPass}
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black flex items-center justify-center gap-1.5 shadow-xs transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>{qrDownloadedToast ? t('Saved PNG ✓', 'सेव हुआ ✓') : t('Download Pass', 'पास डाउनलोड')}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyQrLink}
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold flex items-center justify-center gap-1.5 transition-colors"
          >
            {copiedQrLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-amber-600" />}
            <span>{copiedQrLink ? t('Copied Link ✓', 'लिंक कॉपी ✓') : t('Copy Verify Link', 'लिंक कॉपी करें')}</span>
          </button>

          <button
            type="button"
            onClick={handleTestLiveScan}
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B1736] hover:bg-slate-900 text-amber-300 border border-amber-400/40 font-bold flex items-center justify-center gap-1.5 transition-colors"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{t('Verify Scan Live', 'लाइव स्कैन जांचें')}</span>
          </button>
        </div>

        <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 leading-relaxed px-2">
          {t(
            'Every borrower receives a unique cryptographic QR Pass linked to their Udaan Finance Client ID. Scanning opens instant privacy-protected verification.',
            'हर ग्राहक को उनके नाम और क्लाइंट ID से जुड़ा एक यूनिक QR पास मिलता है, जिसे स्कैन करके तुरंत असली प्रोफ़ाइल सत्यापित की जा सकती है।'
          )}
        </p>
      </div>
    );
  }

  /* ==================== MY UPI & BANK HANDLE ==================== */
  if (screen === 'my_upi') {
    return (
      <div className="max-w-lg mx-auto space-y-4">
        {renderSubHeader(t('My UPI & Payout Handle', 'मेरा UPI और बैंक हैंडल'), 'account')}
        <form onSubmit={handleSaveUpi} className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xs text-xs">
          <div className="space-y-1">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              Link Verified UPI ID for ₹1 Penny-Drop &amp; EMI Mandate
            </h3>
            <p className="text-slate-600 dark:text-slate-400">
              Ensure this UPI handle belongs to your active savings/salary account in your own name.
            </p>
          </div>
          {savedBanner && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-bold">
              {savedBanner}
            </div>
          )}
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Your UPI ID (e.g. name@okicici)</label>
            <input
              type="text"
              value={upiInput}
              onChange={(e) => setUpiInput(e.target.value)}
              placeholder={`${client.phone}@ybl`}
              className="w-full min-h-[46px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl font-mono text-base sm:text-sm"
              required
            />
          </div>
          <button
            type="submit"
            className="w-full min-h-[46px] py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm rounded-xl"
          >
            Save &amp; Verify UPI Handle
          </button>
        </form>
      </div>
    );
  }

  /* ==================== UDAAN REWARDS & REFER WALLET ==================== */
  if (screen === 'rewards') {
    return (
      <div className="max-w-lg mx-auto space-y-4">
        {renderSubHeader(t('Udaan Rewards & Refer Wallet', 'उड़ान पॉइंट्स और रेफर कमाई'), 'account')}
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-5 shadow-xs text-xs">
          <div className="p-5 rounded-2xl bg-gradient-to-br from-[#FFFDF7] via-[#FFF8E1] to-[#FEF3C7] dark:from-slate-900 dark:to-slate-950 border border-amber-300 dark:border-slate-800 text-slate-950 dark:text-white flex items-center justify-between shadow-2xs">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-amber-900 dark:text-amber-400 font-bold block">
                Your Loyalty Balance
              </span>
              <strong className="text-3xl font-black font-mono text-slate-950 dark:text-white">
                {prefs.udaanPoints} Pts
              </strong>
              <span className="text-[11px] text-slate-700 dark:text-slate-300 block mt-1">
                {zeroFee
                  ? 'Redeemable for loyalty cashback rewards & priority EMI perks.'
                  : 'Redeemable against processing fee discount on your next sanction.'}
              </span>
            </div>
            <Star className="w-9 h-9 text-amber-600 dark:text-amber-400 shrink-0" />
          </div>

          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm font-extrabold text-slate-900 dark:text-slate-100 block">
                Refer Friends · Get ₹{appCfg.referralBonusAmount} Each
              </strong>
              <span className="px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 font-mono text-[11px] font-bold">
                Earned: {formatINR(client.referralEarnings || 0)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-700">
                <span className="text-slate-500 dark:text-slate-400 block">Verified Referrals</span>
                <strong className="font-mono text-sm font-black text-slate-900 dark:text-white">
                  {client.verifiedReferralsCount || 0} Friends
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-700">
                <span className="text-slate-500 dark:text-slate-400 block">Bonus Wallet</span>
                <strong className="font-mono text-sm font-black text-emerald-700 dark:text-emerald-400">
                  {formatINR(client.referralEarnings || 0)}
                </strong>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-amber-800">
              <div className="min-w-0">
                <strong className="font-mono text-sm text-slate-900 dark:text-slate-100 block">
                  {client.referralCode}
                </strong>
                <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 block truncate">
                  /?ref={client.referralCode}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const inviteLink =
                    typeof window !== 'undefined'
                      ? `${window.location.origin}/?ref=${encodeURIComponent(client.referralCode)}`
                      : client.referralCode;
                  navigator.clipboard?.writeText(inviteLink);
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 2000);
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 border border-amber-500/60 text-slate-950 font-bold flex items-center gap-1 shrink-0"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'Invite Copied' : 'Share Link'}</span>
              </button>
            </div>

            {/* Referral Bonus UPI Withdrawal Section */}
            <div className="pt-2.5 border-t border-amber-200/80 dark:border-amber-800/50 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {t('Withdraw Bonus to UPI', 'बोनस सीधे UPI में निकालें')}
                </span>
                {client.referralPayoutStatus && client.referralPayoutStatus !== 'None' && (
                  <span
                    className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                      client.referralPayoutStatus === 'Paid'
                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                        : client.referralPayoutStatus === 'Requested'
                        ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300'
                        : 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300'
                    }`}
                  >
                    {client.referralPayoutStatus}
                  </span>
                )}
              </div>

              {payoutBanner && (
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-semibold text-[11px]">
                  {payoutBanner}
                </div>
              )}

              {client.referralPayoutStatus === 'Requested' && (
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-[11px] space-y-0.5">
                  <strong className="text-amber-900 dark:text-amber-300 block">
                    Payout Request Submitted · {formatINR(client.referralPayoutAmount || client.referralEarnings)}
                  </strong>
                  <span className="font-mono text-slate-600 dark:text-slate-300 block">
                    Target UPI: {client.referralPayoutUpi} · Pending Admin Treasury Settlement
                  </span>
                </div>
              )}

              {client.referralPayoutStatus === 'Paid' && client.referralPayoutUtr && (
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] space-y-0.5">
                  <strong className="text-emerald-900 dark:text-emerald-300 block">
                    Settled {formatINR(client.referralPayoutAmount || 0)} via UPI ✓
                  </strong>
                  <span className="font-mono text-emerald-800 dark:text-emerald-400 block">
                    UTR: {client.referralPayoutUtr} · {client.referralPayoutUpi}
                  </span>
                </div>
              )}

              {client.referralPayoutStatus === 'Declined' && client.referralPayoutNote && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-800 dark:text-rose-300">
                  Declined: {client.referralPayoutNote}
                </div>
              )}

              {(client.referralEarnings || 0) > 0 && client.referralPayoutStatus !== 'Requested' ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const cleanUpi = payoutUpiInput.trim();
                    if (!cleanUpi.includes('@') || cleanUpi.length < 5) {
                      setPayoutBanner(t('Please enter a valid UPI ID (e.g. name@ybl).', 'कृपया सही UPI ID दर्ज करें।'));
                      return;
                    }
                    setPayoutBusy(true);
                    const amt = Math.max(1, Math.round(client.referralEarnings || 0));
                    const updated = updateRegisteredClient(client.id, {
                      referralPayoutStatus: 'Requested',
                      referralPayoutAmount: amt,
                      referralPayoutUpi: cleanUpi,
                      referralPayoutRequestedAt: new Date().toISOString(),
                    });
                    if (updated) onClientUpdated(updated);
                    setPayoutBusy(false);
                    setPayoutBanner(
                      t(
                        `UPI payout claim for ${formatINR(amt)} (${cleanUpi}) sent to Admin Treasury Desk!`,
                        `${formatINR(amt)} का UPI निकासी अनुरोध एडमिन टीम को भेज दिया गया है!`
                      )
                    );
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    value={payoutUpiInput}
                    onChange={(e) => setPayoutUpiInput(e.target.value)}
                    placeholder="yourname@okicici"
                    className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-slate-700 font-mono text-slate-900 dark:text-slate-100 text-xs"
                    required
                  />
                  <button
                    type="submit"
                    disabled={payoutBusy}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shrink-0"
                  >
                    {payoutBusy
                      ? 'Submitting...'
                      : `Withdraw ${formatINR(client.referralEarnings || 0)}`}
                  </button>
                </form>
              ) : (client.referralEarnings || 0) <= 0 ? (
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {t(
                    'Share your invite link above. Once your friend’s loan KYC is verified, your bonus unlocks for instant UPI withdrawal.',
                    'ऊपर दिया लिंक शेयर करें। मित्र की KYC व लोन सत्यापित होते ही बोनस UPI से निकालने के लिए उपलब्ध हो जाएगा।'
                  )}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ==================== ABOUT UDAAN FINANCE (SCREENSHOTS 8 & 9) ==================== */
  if (screen === 'about_us') {
    const aboutTitle = t('About Udaan Finance', 'उड़ान फाइनेंस के बारे में');
    const htmlExport = sanitizeCustomerCopy(
      `
      <p>${cms.companyLegalName} (${cms.dsaCode}) is India's borrower-first mobile credit platform connecting salaried professionals, shop owners, MSMEs, and 500+ CIBIL inclusion applicants with ${showPartners ? (showRbi ? '8 RBI-regulated banks and NBFCs' : '8 authorized banks and NBFCs') : showRbi ? 'RBI-regulated banking & NBFC credit desks' : 'authorized digital banking & credit desks'}.</p>
      <h2>Why Apply Through Udaan Finance?</h2>
      <p>Unlike automated rejection portals, our senior underwriters manually structure your Credit Appraisal Memo (CAM) and place your dossier with the highest-approval underwriting desk — protecting your CIBIL score and locking negotiated interest rates.</p>
      ${
        showPartners
          ? '<h2>8 Direct RBI Lending Partners</h2><p>Aditya Birla Capital, Axis Bank, Bajaj Finserv, Piramal Finance, Muthoot Finance, Si Creva Capital, Home Credit &amp; TVS Credit.</p>'
          : ''
      }
    `,
      cms
    );

    return (
      <div className="max-w-3xl mx-auto space-y-4">
        {renderSubHeader(
          aboutTitle,
          'settings',
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
              className="min-h-[38px] px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200"
            >
              {lang === 'en' ? 'English ▾' : 'हिंदी ▾'}
            </button>
            <button
              type="button"
              onClick={() => downloadPolicyDocument('About Udaan Finance', htmlExport)}
              aria-label="Download About Document"
              className="min-h-[38px] min-w-[38px] rounded-full border border-amber-400 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 flex items-center justify-center"
            >
              <Download className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-4 text-sm text-slate-700 dark:text-slate-300 leading-relaxed shadow-xs">
          {lang === 'hi' ? (
            <>
              <p>
                <strong className="text-slate-900 dark:text-slate-100">{cms.companyLegalName}</strong> (ऑफिशियल DSA कोड{' '}
                <span className="font-mono font-bold">{cms.dsaCode}</span>) एक पारदर्शी पर्सनल, बिजनेस और MSME लोन प्लेटफॉर्म है जो{' '}
                <strong className="text-slate-900 dark:text-slate-100">₹25,000 से ₹1 करोड़</strong> तक आसान लोन दिलाता है।
              </p>
              <p>
                {sanitizeCustomerCopy(
                  showPartners
                    ? 'अगर आपका CIBIL स्कोर 500+ के करीब है या आप पहली बार लोन ले रहे हैं, तब भी हमारी सीनियर अंडरराइटिंग टीम आपकी फाइल को Muthoot Finance, Home Credit, Si Creva, Piramal Finance, TVS Credit, Axis Bank, Bajaj Finserv और Aditya Birla Capital जैसे 8 RBI-पंजीकृत पार्टनर बैंकों से जोड़ती है।'
                    : 'अगर आपका CIBIL स्कोर 500+ के करीब है या आप पहली बार लोन ले रहे हैं, तब भी हमारी सीनियर अंडरराइटिंग टीम आपकी फाइल को सीधे आंतरिक क्रेडिट डेस्क के माध्यम से प्रोसेस करती है।',
                  cms
                )}
              </p>
              <p>
                <strong className="text-emerald-800 dark:text-emerald-400">
                  {zeroFee ? '₹0 जीरो प्रोसेसिंग फीस और ₹0 एडवांस फीस गारंटी:' : '₹0 एडवांस फीस गारंटी:'}
                </strong>{' '}
                {zeroFee
                  ? 'सभी अप्रूव्ड लोन पर ₹0 प्रोसेसिंग फीस और ₹0 एडवांस चार्ज लागू है।'
                  : 'लोन सैंक्शन से पहले Udaan Finance कभी कोई एडवांस फीस या कैश नहीं लेता।'}
              </p>
            </>
          ) : (
            <>
              <p>
                <strong className="text-slate-900 dark:text-slate-100">{cms.companyLegalName}</strong> (DSA Channel{' '}
                <span className="font-mono font-bold">{cms.dsaCode}</span>) is a transparent personal, business &amp; MSME loan platform offering sanctions starting from <strong className="text-slate-900 dark:text-slate-100">₹25,000 up to ₹1 Crore</strong>.
              </p>
              <p>
                {sanitizeCustomerCopy(
                  showPartners
                    ? 'Even if you carry a low 500+ CIBIL score, are new to credit (-1 / NH), or have faced rejection on automated apps, Udaan Finance connects your file directly to specialized RBI-registered NBFC inclusion desks including Muthoot Finance, Home Credit, Si Creva Capital, Piramal Finance & TVS Credit — and prime bank desks like Axis Bank, Bajaj Finserv & Aditya Birla Capital.'
                    : 'Even if you carry a low 500+ CIBIL score, are new to credit (-1 / NH), or have faced rejection on automated apps, Udaan Finance routes your file directly through specialized digital underwriting desks.',
                  cms
                )}
              </p>
              <p>
                <strong className="text-emerald-800 dark:text-emerald-400">
                  {zeroFee ? '₹0 Zero Processing Fee & ₹0 Advance Fee Guarantee:' : '₹0 Advance Fee Guarantee:'}
                </strong>{' '}
                {zeroFee
                  ? 'Udaan Finance offers ₹0 Zero Processing Fee across approved sanctions and never charges cash, registration fees, or UPI advance payments.'
                  : 'Udaan Finance never charges cash, registration fees, or UPI advance payments before bank sanction.'}
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  /* ==================== GRIEVANCE REDRESSAL POLICY (SCREENSHOTS 6, 10, 11) ==================== */
  if (screen === 'grievance_policy' || screen === 'legal') {
    const isLegal = screen === 'legal';
    const docTitle = isLegal
      ? t('Legal & Fair Practices Code', 'कानूनी व निष्पक्ष व्यवहार नीति')
      : t('Grievance Redressal Policy', 'शिकायत निवारण नीति');

    const policyHtml = sanitizeCustomerCopy(
      `
      <h2>1. Purpose &amp; Fair Practices Commitment</h2>
      <p>${cms.companyLegalName} strictly adheres to RBI Digital Lending Guidelines. Zero upfront advance fees are ever collected. Key Fact Statement (KFS) showing net disbursement, APR, and processing fees is shared prior to agreement e-Sign.</p>
      <h2>2. Grievance Redressal Officer (GRO)</h2>
      <p><strong>Name:</strong> Compliance &amp; GRO Desk — ${cms.companyLegalName}<br/>
      <strong>Address:</strong> ${cms.officeAddress}<br/>
      <strong>Phone:</strong> ${cms.helplinePhone} (Mon–Sat 10 AM – 7 PM)<br/>
      <strong>Email:</strong> ${cms.groEmail}<br/>
      <strong>Target Resolution SLA:</strong> ${cms.groSla} fast-track review (max 14 working days under RBI norms).</p>
      <h2>3. Escalation &amp; Nodal Officer</h2>
      <p>If unresolved within 14 days, borrowers may escalate to the Senior Nodal Officer at BKC Mumbai Hub or via the RBI Ombudsman CMS portal (cms.rbi.org.in).</p>
    `,
      cms
    );

    return (
      <div className="max-w-3xl mx-auto space-y-4">
        {renderSubHeader(
          docTitle,
          'settings',
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
              className="min-h-[38px] px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200"
            >
              {lang === 'en' ? 'English ▾' : 'हिंदी ▾'}
            </button>
            <button
              type="button"
              onClick={() => downloadPolicyDocument(docTitle, policyHtml)}
              aria-label="Download Policy Document"
              className="min-h-[38px] min-w-[38px] rounded-full border border-amber-400 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 flex items-center justify-center"
            >
              <Download className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed shadow-xs">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-lg font-black text-slate-900 dark:text-slate-100">{docTitle}</h2>
            <p className="text-xs font-bold text-amber-800 dark:text-amber-400">{cms.companyLegalName} · CIN {cms.cinNumber}</p>
          </div>

          <div className="space-y-2">
            <h3 className="font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide text-xs">
              {t('1. Fair Practices & Zero-Spam Consent', '1. निष्पक्ष व्यवहार व पारदर्शी KFS नियम')}
            </h3>
            <p>
              {sanitizeCustomerCopy(
                t(
                  'All loan processing fees are disclosed transparently inside the Key Fact Statement (KFS). Personal data is forwarded strictly with explicit borrower consent.',
                  'सभी लोन विवरण व शर्तें ग्राहक को पहले ही Key Fact Statement (KFS) में साफ दिखाए जाते हैं। आपकी जानकारी केवल आपकी सहमति से ही प्रोसेस की जाती है।'
                ),
                cms
              )}
              {zeroFee
                ? lang === 'hi'
                  ? ' सभी अप्रूव्ड लोन पर ₹0 प्रोसेसिंग फीस लागू है।'
                  : ' ₹0 Zero Processing Fee applies across approved loans.'
                : ''}
            </p>
          </div>

          <div className="space-y-2 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <h3 className="font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide text-xs">
              {t(`2. Grievance Redressal Officer (GRO) · ${cms.groSla} SLA`, `2. शिकायत निवारण अधिकारी (GRO) · ${cms.groSla} समाधान`)}
            </h3>
            <p className="text-xs">
              <strong>{t('Address', 'पता')}:</strong> {cms.officeAddress}<br />
              <strong>{t('Helpline', 'हेल्पलाइन')}:</strong> <span className="font-mono">{cms.helplinePhone}</span><br />
              <strong>{t('Official GRO Email', 'आधिकारिक GRO ईमेल')}:</strong> <span className="font-mono text-amber-900 dark:text-amber-300">{cms.groEmail}</span>
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide text-xs">
              {showRbi
                ? t('3. Nodal Officer & RBI Escalation Matrix', '3. नोडल अधिकारी व RBI एस्केलेशन मैट्रिक्स')
                : t('3. Nodal Officer Escalation Matrix', '3. नोडल अधिकारी एस्केलेशन मैट्रिक्स')}
            </h3>
            <p>
              {sanitizeCustomerCopy(
                t(
                  `Every complaint receives an instant Ticket ID and is reviewed within ${cms.groSla} (maximum 14 days). Unresolved matters can be escalated to our Senior Nodal Officer or the RBI Integrated Ombudsman Scheme.`,
                  `हर शिकायत पर तुरंत टिकट नंबर मिलता है और ${cms.groSla} (अधिकतम 14 दिन) में समाधान किया जाता है। असंतुष्ट होने पर आप सीनियर नोडल अधिकारी या RBI इंटीग्रेटेड ओम्बड्समैन पोर्टल (cms.rbi.org.in) पर शिकायत भेज सकते हैं।`
                ),
                cms
              )}
            </p>
          </div>
        </div>
      </div>
    );
  }

  /* ==================== AUTHORIZED LENDING PARTNERS LIST ==================== */
  if (screen === 'lending_partners') {
    if (!showPartners) {
      return (
        <div className="max-w-2xl mx-auto space-y-4">
          {renderSubHeader(t('Credit Underwriting Desk', 'क्रेडिट अंडरराइटिंग डेस्क'), 'settings')}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 text-center space-y-3 text-xs">
            <strong className="text-sm font-extrabold text-slate-900 dark:text-white block">
              {t('Direct Credit Routing Active', 'डायरेक्ट क्रेडिट रूटिंग सक्रिय है')}
            </strong>
            <p className="text-slate-600 dark:text-slate-400">
              {t(
                'Partner listing is managed internally by the Udaan Finance Credit Desk.',
                'आवेदन सीधे उड़ान फाइनेंस क्रेडिट डेस्क से प्रोसेस होता है।'
              )}
            </p>
            <button
              type="button"
              onClick={() => setScreen('settings')}
              className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-black"
            >
              {t('Back to Settings', 'सेटिंग्स पर वापस जाएं')}
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        {renderSubHeader(
          showRbi
            ? t('Authorized RBI Lending Partners', 'हमारे 8 RBI पार्टनर बैंक')
            : t('Authorized Lending Partners', 'हमारे 8 पार्टनर बैंक'),
          'settings'
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {partners.map((p) => (
            <div key={p.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <PartnerLogo partner={p.name} size="sm" variant="full" />
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">Min {p.minCibil}+</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{p.description}</p>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">Up to {p.maxAmount}</span>
                <button
                  type="button"
                  onClick={() => onApplyProduct('Personal Loan', 300000, p.name)}
                  className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 border border-amber-500/60 text-slate-950 font-bold"
                >
                  Apply →
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  /* ==================== HELP & 15-MIN RM SUPPORT ==================== */
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {renderSubHeader(t('Help & Customer Support', 'सहायता और RM सपोर्ट'), 'account')}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 text-xs shadow-xs">
        <div className="p-4 rounded-2xl bg-gradient-to-r from-[#FFFDF7] via-[#FFF8E1] to-[#FEF3C7] dark:from-slate-950 dark:to-slate-900 text-slate-950 dark:text-white border border-amber-300 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <strong className="text-sm font-extrabold text-amber-950 dark:text-amber-400 block">
              Need Urgent Help on Your Loan?
            </strong>
            <span className="text-slate-700 dark:text-slate-300">
              Request a verified call from RM {cms.rmDirectory[0]?.name || 'Shivam Singh Rajput'} ({cms.rmDirectory[0]?.code || 'UF-RM101'}).
            </span>
          </div>
          {cbTicket ? (
            <span className="px-3 py-2 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 font-bold shrink-0">
              Booked · #{cbTicket}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => {
                const tid = `CB-${Math.floor(1000 + Math.random() * 8999)}`;
                addCallbackRequest({
                  id: tid,
                  name: `${client.firstName} ${client.lastName}`,
                  phone: client.phone,
                  language: lang === 'hi' ? 'Hindi' : 'English',
                  preferredSlot: 'Within 15 Mins (Urgent)',
                  loanCategory: 'Account Help & Support',
                  status: 'Pending Call',
                  createdAt: new Date().toISOString(),
                  assignedRmCode: cms.rmDirectory[0]?.code || 'UF-RM101',
                });
                setCbTicket(tid);
              }}
              className="min-h-[42px] px-4 py-2 bg-amber-400 hover:bg-amber-300 border border-amber-500/60 text-slate-950 font-black rounded-xl flex items-center gap-1.5 shrink-0"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>Call Me in 15 Mins</span>
            </button>
          )}
        </div>

        {/* Official Credit Desk Contact, WhatsApp QR & Social Channels */}
        {(() => {
          const cleanDigits = (cms.helplinePhone || '918957664968').replace(/\D/g, '');
          const telDigits = cleanDigits.length >= 10 ? `91${cleanDigits.slice(-10)}` : '918957664968';
          const rmName = cms.rmDirectory?.[0]?.name || 'Shivam Singh Rajput';
          const rmRole = cms.rmDirectory?.[0]?.role || 'Relationship Manager · Loan Advisory';
          const deskEmail = cms.supportEmail || 'creditdesk@udaanloan.in';
          const waLink = cms.whatsappLink || 'https://wa.me/message/574JER75TNRRF1';
          const waQr =
            cms.whatsappQrImage ||
            '/assets/aistudio/WhatsApp_Image_2026-12-02_at_9.18.33_AM_e62c3880.jpeg';
          const fbName = cms.facebookPageName || 'Udaan Finance Loan';
          const fbUrl =
            cms.facebookUrl || 'https://www.facebook.com/search/top/?q=Udaan%20Finance%20Loan';
          const igHandle = (cms.instagramHandle || 'udaan.finserv').replace(/^@/, '');
          const igUrl = cms.instagramUrl || `https://www.instagram.com/${igHandle}/`;

          return (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-400 block">
                    Udaan Finance Official Credit Desk
                  </span>
                  <strong className="text-sm font-extrabold text-slate-900 dark:text-white block">
                    {rmName} · <span className="font-semibold text-slate-600 dark:text-slate-300">{rmRole}</span>
                  </strong>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <a
                      href={`tel:+${telDigits}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-bold hover:border-emerald-500 transition-colors"
                    >
                      <PhoneCall className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>{cms.helplinePhone || '+91 89576 64968'}</span>
                    </a>
                    <a
                      href={`mailto:${deskEmail}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-semibold hover:border-amber-500 transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>{deskEmail}</span>
                    </a>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href={waLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white font-extrabold transition-colors"
                    >
                      <span>WhatsApp Credit Desk →</span>
                    </a>
                    <a
                      href={fbUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 font-bold"
                    >
                      <span>Facebook: {fbName}</span>
                    </a>
                    <a
                      href={igUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-pink-50 dark:bg-pink-950/40 border border-pink-200 dark:border-pink-800 text-pink-900 dark:text-pink-200 font-bold"
                    >
                      <span>Instagram: @{igHandle}</span>
                    </a>
                  </div>
                </div>
                <div className="flex flex-col items-center p-2 rounded-xl bg-white border border-emerald-300 dark:border-emerald-700 shrink-0 self-start sm:self-center shadow-2xs">
                  <img
                    src={waQr}
                    alt="Udaan Finance Credit Desk WhatsApp QR"
                    className="w-24 h-24 object-contain rounded-lg"
                  />
                  <span className="text-[9px] font-extrabold text-emerald-800 mt-1">
                    Scan WhatsApp QR
                  </span>
                </div>
              </div>
            </div>
          );
        })()}

        <HelpDeskFAQView lang={lang} />
      </div>

      <RmDigitalIdAndGrievanceDesk
        applicationId={clientApps[0]?.id || client.id}
        clientName={`${client.firstName} ${client.lastName}`}
        clientPhone={client.phone}
        clientEmail={client.email}
      />
    </div>
  );
};
