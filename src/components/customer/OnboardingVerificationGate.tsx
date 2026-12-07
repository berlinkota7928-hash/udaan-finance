import React, { useState } from 'react';
import { RegisteredClient } from '../../types/loan';
import { getWebsiteConfig, updateRegisteredClient } from '../../utils/storage';
import { shouldShowRbi } from '../../utils/presentationFilter';
import { recordClientSecurityEvent } from '../../utils/fraudTelemetry';
import { useLanguage } from '../../utils/i18n';
import {
  CheckCircle2,
  LogOut,
  MapPin,
  ShieldCheck,
  X,
  RefreshCw,
  Lock,
} from 'lucide-react';

interface OnboardingVerificationGateProps {
  client: RegisteredClient;
  enabled: boolean;
  forceOpen?: boolean;
  onCloseForceOpen?: () => void;
  onClientUpdated: (updated: RegisteredClient) => void;
  onLogout?: () => void;
}

export const OnboardingVerificationGate: React.FC<OnboardingVerificationGateProps> = ({
  client,
  enabled,
  forceOpen = false,
  onCloseForceOpen,
  onClientUpdated,
  onLogout,
}) => {
  const { t } = useLanguage();

  const [consentChecked, setConsentChecked] = useState<boolean>(
    Boolean(client.onboardingConsentAcceptedAt) || true
  );
  const [gpsBusy, setGpsBusy] = useState<boolean>(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [dismissedForSession, setDismissedForSession] = useState<boolean>(false);

  const gpsPromptKey = `udaan_gps_prompt_done_${client.id}`;
  const hasGpsPromptDone = (() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(gpsPromptKey) === '1';
    } catch {
      return false;
    }
  })();

  const markGpsPromptDone = () => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(gpsPromptKey, '1');
      }
    } catch {
      // ignore storage errors
    }
  };

  const isGpsLocked = client.gpsStatus === 'Verified';
  const hasGps = Boolean(client.gpsVerifiedAt) && client.gpsStatus !== 'Re-verify Requested';
  const completedCount = hasGps ? 1 : 0;
  const isAllDone = hasGps;
  const shouldShowModal =
    forceOpen || (enabled && !isAllDone && !hasGpsPromptDone && !dismissedForSession);

  const applyClientUpdate = (patch: Partial<RegisteredClient>) => {
    const updated =
      updateRegisteredClient(client.id, patch) || {
        ...client,
        ...patch,
      };
    onClientUpdated(updated);
    return updated;
  };

  const handleCaptureGps = async () => {
    if (isGpsLocked) return;
    const showRbi = shouldShowRbi(getWebsiteConfig());
    if (!consentChecked) {
      setGpsNotice(
        showRbi
          ? t(
              'Please confirm RBI verification consent above first.',
              'कृपया पहले ऊपर RBI सत्यापन सहमति चेकबॉक्स चुनें।'
            )
          : t(
              'Please confirm digital verification consent above first.',
              'कृपया पहले ऊपर डिजिटल सत्यापन सहमति चेकबॉक्स चुनें।'
            )
      );
      return;
    }
    setGpsBusy(true);
    setGpsNotice(null);
    try {
      const log = await recordClientSecurityEvent({
        clientId: client.id,
        clientName: `${client.firstName} ${client.lastName}`.trim(),
        phone: client.phone,
        email: client.email,
        declaredCity: client.city,
        panNumber: client.panNumber,
        accountStatus: client.accountStatus,
        eventType: 'GPS_VERIFICATION',
        requestGps: true,
      });

      const nowIso = new Date().toISOString();
      markGpsPromptDone();
      applyClientUpdate({
        onboardingConsentAcceptedAt: client.onboardingConsentAcceptedAt || nowIso,
        gpsVerifiedLat: log.latitude,
        gpsVerifiedLng: log.longitude,
        gpsVerifiedCity: `${log.city}${log.region ? `, ${log.region}` : ''}`,
        gpsVerifiedAt: nowIso,
        gpsStatus: 'Pending',
      });

      setGpsNotice(
        log.locationSource === 'Browser GPS + IP'
          ? t(
              `Exact GPS locked (${log.latitude}, ${log.longitude}) · ${log.city}`,
              `लाइव GPS लोकेशन सेव हो गई (${log.latitude}, ${log.longitude}) · ${log.city}`
            )
          : t(
              `Network Geo verified (${log.city} · IP ${log.ipAddress}). Allow browser location for exact GPS pin.`,
              `नेटवर्क लोकेशन सत्यापित (${log.city})। सटीक GPS के लिए ब्राउज़र लोकेशन अनुमति दें।`
            )
      );
    } finally {
      setGpsBusy(false);
    }
  };

  if (!shouldShowModal) return null;

  const showRbi = shouldShowRbi(getWebsiteConfig());

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={showRbi ? 'RBI Live GPS Verification Gate' : 'Live GPS Verification Gate'}
    >
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col">
        {/* Header */}
        <div className="bg-[#07142B] text-white px-5 py-4 flex items-center justify-between gap-3 border-b border-amber-400/25 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-amber-400" />
            </div>
            <div className="min-w-0">
              <strong className="text-sm sm:text-base font-black block truncate">
                {showRbi
                  ? t('RBI Anti-Fraud GPS Verification', 'RBI एंटी-फ्रॉड GPS सत्यापन')
                  : t('Anti-Fraud Live GPS Verification', 'एंटी-फ्रॉड लाइव GPS सत्यापन')}
              </strong>
              <span className="text-[11px] text-slate-300 block">
                {completedCount}/1 {t('Step Completed · Zero SMS/Contacts Access', 'चरण पूरा · कोई SMS या कॉन्टैक्ट एक्सेस नहीं')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                markGpsPromptDone();
                setDismissedForSession(true);
                onCloseForceOpen?.();
              }}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white"
              aria-label="Close Verification Modal"
            >
              <X className="w-4 h-4" />
            </button>
            {onLogout && !isAllDone && !forceOpen && (
              <button
                type="button"
                onClick={onLogout}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-rose-500/20 text-xs font-bold text-slate-200 flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t('Sign Out', 'लॉगआउट')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 text-xs">
          {/* Explicit Consent Disclosure */}
          <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 cursor-pointer">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-emerald-600 rounded shrink-0"
            />
            <span className="text-slate-700 dark:text-slate-200 leading-relaxed">
              <strong className="text-emerald-900 dark:text-emerald-300 block mb-0.5">
                {showRbi
                  ? t('Explicit RBI Digital Lending Consent', 'RBI डिजिटल लेंडिंग सहमति')
                  : t('Explicit Digital Lending Consent', 'डिजिटल लोन सत्यापन सहमति')}
              </strong>
              {t(
                'I voluntarily allow one-time Live GPS Location verification for Udaan Finance loan underwriting & fraud prevention. My personal SMS inbox, Contacts, and Call Logs are NEVER accessed.',
                'मैं लोन सत्यापन व धोखाधड़ी रोकने के लिए अपनी एक-बार लाइव GPS लोकेशन साझा करने की सहमति देता/देती हूँ। आपके SMS, कॉन्टैक्ट या कॉल लॉग कभी नहीं पढ़े जाते।'
              )}
            </span>
          </label>

          {/* LIVE GPS LOCATION CHECK */}
          <div
            className={`p-4 rounded-2xl border space-y-3 ${
              hasGps
                ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <strong className="text-sm font-extrabold text-slate-900 dark:text-white block">
                    {t('Live GPS Location Check', 'लाइव GPS लोकेशन सत्यापन')}
                  </strong>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {client.gpsStatus === 'Re-verify Requested'
                      ? t(
                          'Admin enabled GPS re-verification. Please verify your location again.',
                          'एडमिन ने दोबारा GPS सत्यापन चालू किया है। कृपया लोकेशन दें।'
                        )
                      : hasGps
                      ? `${client.gpsVerifiedCity || client.city} · ${
                          client.gpsVerifiedLat !== undefined
                            ? `${client.gpsVerifiedLat}, ${client.gpsVerifiedLng}`
                            : 'IP Verified'
                        }`
                      : t('Confirms your current city for fraud shield', 'सुरक्षा के लिए वर्तमान शहर की पुष्टि करता है')}
                  </span>
                </div>
              </div>

              {isGpsLocked ? (
                <span className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-bold text-xs flex items-center gap-1.5 shrink-0">
                  <Lock className="w-3.5 h-3.5" />
                  <span>{t('Verified & Locked ✓', 'वेरिफाइड व लॉक ✓')}</span>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={gpsBusy}
                  onClick={() => void handleCaptureGps()}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 shrink-0 ${
                    hasGps
                      ? 'bg-white dark:bg-slate-900 border border-emerald-400 text-emerald-700 dark:text-emerald-400'
                      : 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                  }`}
                >
                  {gpsBusy ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : hasGps ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <MapPin className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {gpsBusy
                      ? t('Locating...', 'जांच जारी...')
                      : hasGps
                      ? t('GPS Verified ✓ (Refresh)', 'GPS सत्यापित ✓')
                      : t('Allow & Capture GPS', 'GPS लोकेशन दें')}
                  </span>
                </button>
              )}
            </div>
            {gpsNotice && (
              <p className="text-[11px] font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 px-3 py-1.5 rounded-lg">
                {gpsNotice}
              </p>
            )}
          </div>
        </div>

        {/* Footer CTA */}
        <div className="p-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-slate-600 dark:text-slate-400 font-medium">
            {isAllDone
              ? t('GPS verification complete!', 'GPS सत्यापन पूरा हो गया!')
              : t(
                  'Verify Live GPS location to unlock portal',
                  'पोर्टल खोलने के लिए लाइव GPS लोकेशन सत्यापित करें'
                )}
          </div>

          {isAllDone ? (
            <button
              type="button"
              onClick={() => {
                markGpsPromptDone();
                setDismissedForSession(true);
                onCloseForceOpen?.();
              }}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{t('Continue to My App ✓', 'ऐप में आगे बढ़ें ✓')}</span>
            </button>
          ) : (
            <span className="text-[11px] font-mono font-bold text-amber-700 dark:text-amber-400">
              {completedCount}/1 Ready
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
