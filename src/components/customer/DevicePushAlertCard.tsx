import React, { useEffect, useState } from 'react';
import { ClientNotification, LoanApplication, RegisteredClient } from '../../types/loan';
import {
  addClientNotification,
  buildNotificationForApplication,
  getActiveCustomerId,
} from '../../utils/storage';
import {
  evaluatePushForNotification,
  getPushDispatchHistory,
  getPushPermissionState,
  isPushAlertsOptedIn,
  PushDispatchLogEntry,
  PushPermissionState,
  requestDevicePushPermission,
  setPushAlertsOptIn,
} from '../../utils/pushNotificationService';
import { useLanguage } from '../../utils/i18n';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Clock,
  Send,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';

interface DevicePushAlertCardProps {
  client: RegisteredClient;
  clientApps: LoanApplication[];
  compact?: boolean;
}

export const DevicePushAlertCard: React.FC<DevicePushAlertCardProps> = ({
  client,
  clientApps,
  compact = false,
}) => {
  const { t } = useLanguage();
  const [permission, setPermission] = useState<PushPermissionState>(() => getPushPermissionState());
  const [optedIn, setOptedIn] = useState<boolean>(() => isPushAlertsOptedIn());
  const [history, setHistory] = useState<PushDispatchLogEntry[]>(() => getPushDispatchHistory());
  const [countdownSec, setCountdownSec] = useState<number>(0);
  const [scheduledStage, setScheduledStage] = useState<'approved' | 'disbursed' | null>(null);
  const [swReady, setSwReady] = useState<boolean>(false);

  useEffect(() => {
    const refresh = () => {
      setPermission(getPushPermissionState());
      setOptedIn(isPushAlertsOptedIn());
      setHistory(getPushDispatchHistory());
    };
    window.addEventListener('udaan_push_state_change', refresh);
    window.addEventListener('udaan_push_dispatched', refresh);
    document.addEventListener('visibilitychange', refresh);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration('/')
        .then((reg) => setSwReady(Boolean(reg)))
        .catch(() => setSwReady(false));
    }

    return () => {
      window.removeEventListener('udaan_push_state_change', refresh);
      window.removeEventListener('udaan_push_dispatched', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  useEffect(() => {
    if (countdownSec <= 0) {
      setScheduledStage(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdownSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [countdownSec]);

  const handleEnablePermission = async () => {
    const next = await requestDevicePushPermission();
    setPermission(next);
    if (next === 'granted') {
      setPushAlertsOptIn(true);
      setOptedIn(true);
    }
  };

  const handleToggleOptIn = async () => {
    if (!optedIn && permission === 'default') {
      await handleEnablePermission();
      return;
    }
    const next = !optedIn;
    setPushAlertsOptIn(next);
    setOptedIn(next);
  };

  const buildSimulatedLoanForStage = (stage: 'approved' | 'disbursed'): LoanApplication => {
    const baseApp = clientApps[0];
    const nowIso = new Date().toISOString();
    const sanctionedAmount =
      baseApp?.sanctionDetails?.sanctionedAmount ||
      baseApp?.loanRequest.requestedAmount ||
      Math.min(client.preApprovedLimit || 250000, 350000);
    const feeAmt = Math.round(sanctionedAmount * 0.03);
    const feeGstAmt = Math.round(feeAmt * 0.18);
    const netAmt = Math.max(0, sanctionedAmount - (feeAmt + feeGstAmt));

    if (baseApp) {
      return {
        ...baseApp,
        status: stage,
        assignedPartner:
          baseApp.assignedPartner === 'Unassigned' ? 'Aditya Birla Capital' : baseApp.assignedPartner,
        sanctionDetails: {
          sanctionedAmount,
          approvedRoi: baseApp.sanctionDetails?.approvedRoi || 11.75,
          approvedTenureMonths:
            baseApp.sanctionDetails?.approvedTenureMonths || baseApp.loanRequest.requestedTenureMonths || 36,
          monthlyEmi: baseApp.sanctionDetails?.monthlyEmi || Math.round(sanctionedAmount / 30),
          processingFeePercent: baseApp.sanctionDetails?.processingFeePercent || 3,
          processingFeeAmount: baseApp.sanctionDetails?.processingFeeAmount || feeAmt,
          sanctionLetterNo:
            baseApp.sanctionDetails?.sanctionLetterNo || `UDAAN/SAN/2026/${baseApp.id.slice(-4)}`,
          sanctionDate: baseApp.sanctionDetails?.sanctionDate || nowIso,
          validUntil:
            baseApp.sanctionDetails?.validUntil ||
            new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          conditions: baseApp.sanctionDetails?.conditions || [],
          ...(stage === 'disbursed'
            ? {
                disbursementDate: nowIso,
                disbursementUtr:
                  baseApp.sanctionDetails?.disbursementUtr ||
                  `UDNNEFT${Date.now().toString().slice(-8)}`,
                disbursedAmount: baseApp.sanctionDetails?.disbursedAmount || netAmt,
              }
            : {}),
        },
      };
    }

    const partner =
      client.preferredPartner && client.preferredPartner !== 'Best Match'
        ? client.preferredPartner
        : 'Aditya Birla Capital';
    return {
      id: `VR-SIM-${client.id.slice(-4)}`,
      ownerUid: client.ownerUid,
      createdAt: nowIso,
      updatedAt: nowIso,
      customer: {
        fullName: `${client.firstName} ${client.lastName}`.trim(),
        mobile: client.phone,
        email: client.email,
        panNumber: client.panNumber || 'ABCDE1234F',
        aadhaarLast4: '0000',
        dob: '1992-01-01',
        gender: 'Other',
        residenceType: 'Owned',
        currentAddress: `${client.city || 'Mumbai'}, India`,
        city: client.city || 'Mumbai',
        state: 'India',
        pincode: '400001',
      },
      financials: {
        employmentType: client.employmentType,
        employerOrBusinessName: 'Verified Profile',
        designationOrNature: 'Applicant',
        monthlyInHandIncome: client.monthlySalary,
        salaryCreditBank: 'HDFC Bank',
        existingActiveEmis: 0,
        estimatedCibilScore: 745,
        experienceYears: 3,
      },
      loanRequest: {
        loanType: 'Personal Loan',
        requestedAmount: sanctionedAmount,
        requestedTenureMonths: 36,
        loanPurpose: 'Personal Credit Facility',
        preferredPartner: partner,
      },
      assignedPartner: partner,
      status: stage,
      sanctionDetails: {
        sanctionedAmount,
        approvedRoi: 11.75,
        approvedTenureMonths: 36,
        monthlyEmi: Math.round(sanctionedAmount / 30),
        processingFeePercent: 3,
        processingFeeAmount: feeAmt,
        sanctionLetterNo: `UDAAN/SAN/2026/${client.id.slice(-4)}`,
        sanctionDate: nowIso,
        validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        conditions: [],
        ...(stage === 'disbursed'
          ? {
              disbursementDate: nowIso,
              disbursementUtr: `UDNNEFT${Date.now().toString().slice(-8)}`,
              disbursedAmount: netAmt,
            }
          : {}),
      },
      documents: [],
      timeline: [],
      internalNotes: [],
    };
  };

  const handleSimulateBackgroundPush = async (stage: 'approved' | 'disbursed') => {
    if (permission === 'default') {
      await handleEnablePermission();
    }
    const simApp = buildSimulatedLoanForStage(stage);
    const notif: ClientNotification = buildNotificationForApplication(
      simApp,
      stage === 'disbursed'
        ? `Disbursed! ${simApp.sanctionDetails?.disbursedAmount ? `₹${simApp.sanctionDetails.disbursedAmount.toLocaleString('en-IN')}` : ''} Credited to Bank (${simApp.id})`
        : `Loan Approved! ${simApp.sanctionDetails?.sanctionedAmount ? `₹${simApp.sanctionDetails.sanctionedAmount.toLocaleString('en-IN')}` : ''} Sanctioned (${simApp.id})`,
      undefined,
      'Udaan Finance Push Notification Desk'
    );

    // Schedule via Service Worker first with 5s delay so backgrounding/switching tabs still delivers on the device.
    evaluatePushForNotification(
      notif,
      {
        activeClient: client,
        activeCustomerId: getActiveCustomerId(),
        isAdminSession: false,
      },
      { force: true, delayMs: 5000, isSimulation: true }
    );

    // Log into the existing client notification inbox cleanly (dedup prevents t=0 duplicate push).
    addClientNotification(notif);

    setScheduledStage(stage);
    setCountdownSec(5);
  };

  const isActive = permission === 'granted' && optedIn;

  return (
    <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-gradient-to-br from-[#FFFDF7] via-[#FFF9E6] to-amber-50/70 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/20 p-4 space-y-3 text-xs shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
              isActive
                ? 'bg-emerald-500 text-white border-emerald-600'
                : 'bg-amber-400 text-slate-950 border-amber-500/60'
            }`}
          >
            {isActive ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <strong className="text-slate-900 dark:text-white font-extrabold block text-xs sm:text-sm">
              {t('Device Push Alerts (Approved & Disbursed)', 'डिवाइस पुश अलर्ट (अप्रूव व डिसबर्स सूचना)')}
            </strong>
            <span className="text-[11px] text-slate-600 dark:text-slate-300 block leading-snug">
              {isActive
                ? t(
                    `Active · ${swReady ? 'Service Worker ready for background alerts' : 'Browser push active'}`,
                    `चालू · ${swReady ? 'बैकग्राउंड ऐप में भी अलर्ट मिलेगा' : 'ब्राउज़र पुश सक्रिय'}`
                  )
                : permission === 'denied'
                ? t(
                    'Blocked in browser site settings — allow notifications to receive lock-screen alerts.',
                    'ब्राउज़र सेटिंग से नोटिफिकेशन ब्लॉक हैं — चालू करने के लिए साइट अनुमति दें।'
                  )
                : permission === 'unsupported'
                ? t(
                    'OS push unavailable in this webview; in-app live alert banners remain active.',
                    'इस व्यू में OS पुश उपलब्ध नहीं; इन-ऐप लाइव अलर्ट चालू हैं।'
                  )
                : t(
                    'Get instant device alerts when Admin marks your loan Approved or Disbursed, even when backgrounded.',
                    'लोन अप्रूव या डिसबर्स होते ही फोन/डेस्कटॉप पर तुरंत पुश अलर्ट पाएं, चाहे ऐप बैकग्राउंड में हो।'
                  )}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {permission === 'default' && (
            <button
              type="button"
              onClick={() => void handleEnablePermission()}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 font-black text-[11px] flex items-center gap-1.5"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>{t('Allow Device Alerts', 'अलर्ट चालू करें')}</span>
            </button>
          )}
          {permission === 'granted' && (
            <button
              type="button"
              role="switch"
              aria-checked={optedIn}
              onClick={() => void handleToggleOptIn()}
              className={`min-h-[34px] px-3 py-1 rounded-xl font-bold text-[11px] flex items-center gap-1.5 border transition-colors ${
                optedIn
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {optedIn ? <CheckCircle2 className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
              <span>{optedIn ? t('Push On', 'चालू') : t('Muted', 'बंद')}</span>
            </button>
          )}
          {permission === 'denied' && (
            <span className="px-2.5 py-1 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-bold text-[11px] flex items-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>{t('Blocked', 'ब्लॉक')}</span>
            </span>
          )}
        </div>
      </div>

      {countdownSec > 0 && scheduledStage && (
        <div className="p-2.5 rounded-xl bg-amber-100/90 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200 flex items-center gap-2 font-semibold text-[11px]">
          <Clock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 animate-pulse" />
          <span>
            {t(
              `Simulated "${scheduledStage}" push queued in Service Worker (${countdownSec}s). Switch tabs or minimize now to test background delivery!`,
              `सिम्युलेटेड "${scheduledStage}" पुश अलर्ट ${countdownSec} सेकंड में भेजा जाएगा। अभी टैब बदलें या ऐप मिनिमाइज़ करके बैकग्राउंड अलर्ट टेस्ट करें!`
            )}
          </span>
        </div>
      )}

      {!compact && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={countdownSec > 0}
            onClick={() => void handleSimulateBackgroundPush('approved')}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 border border-amber-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-bold text-[11px] flex items-center gap-1.5 disabled:opacity-50"
          >
            <Send className="w-3 h-3 text-amber-600 dark:text-amber-400" />
            <span>{t('Simulate Background Approved Push (5s)', 'अप्रूव्ड बैकग्राउंड पुश टेस्ट (5s)')}</span>
          </button>

          <button
            type="button"
            disabled={countdownSec > 0}
            onClick={() => void handleSimulateBackgroundPush('disbursed')}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-slate-700 border border-emerald-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-bold text-[11px] flex items-center gap-1.5 disabled:opacity-50"
          >
            <Send className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            <span>{t('Simulate Background Disbursed Push (5s)', 'डिसबर्स्ड बैकग्राउंड पुश टेस्ट (5s)')}</span>
          </button>
        </div>
      )}

      {!compact && history.length > 0 && (
        <div className="pt-2 border-t border-amber-200/70 dark:border-slate-800 space-y-1.5">
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            {t('Recent Device Push Dispatches', 'हालिया डिवाइस पुश अलर्ट')}
          </span>
          <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
            {history.slice(0, 3).map((item) => (
              <div
                key={item.id}
                className="px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2 text-[11px]"
              >
                <div className="min-w-0">
                  <strong className="text-slate-900 dark:text-slate-100 truncate block">{item.title}</strong>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    {item.stage.toUpperCase()} · {item.deliveryChannel}
                    {item.backgroundedAtDispatch ? ' · backgrounded' : ''}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 font-bold shrink-0">
                  Sent ✓
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
