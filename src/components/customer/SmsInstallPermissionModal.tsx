import React, { useEffect, useState } from 'react';
import { RegisteredClient, SmsMetadataItem } from '../../types/loan';
import { updateRegisteredClient } from '../../utils/storage';
import { usePWAInstall } from '../../utils/usePWAInstall';
import {
  appendSmsMetadataRecord,
  buildInstallConsentMetadataRecord,
  computeSmsMetadataSummary,
  parseSmsAlertToMetadata,
  tryWebOtpSmsCapture,
} from '../../utils/smsMetadataHelper';
import { useLanguage } from '../../utils/i18n';
import {
  MessageSquare,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  X,
  Lock,
  Smartphone,
  RefreshCw,
  Send,
  AlertTriangle,
} from 'lucide-react';

interface SmsInstallPermissionModalProps {
  client: RegisteredClient;
  requireOnInstall: boolean;
  forceOpen?: boolean;
  onCloseForceOpen?: () => void;
  onClientUpdated: (updated: RegisteredClient) => void;
}

export const SmsInstallPermissionModal: React.FC<SmsInstallPermissionModalProps> = ({
  client,
  requireOnInstall,
  forceOpen = false,
  onCloseForceOpen,
  onClientUpdated,
}) => {
  const { t } = useLanguage();
  const { justInstalled, isInstalled, isAndroid, isIOS } = usePWAInstall();

  const [dismissedForSession, setDismissedForSession] = useState(false);
  const [consentChecked, setConsentChecked] = useState(true);
  const [busy, setBusy] = useState(false);
  const [webOtpBusy, setWebOtpBusy] = useState(false);
  const [senderInput, setSenderInput] = useState('');
  const [alertText, setAlertText] = useState('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const isInstallUrlLaunch =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('install') === '1';

  const smsPromptDoneKey = `udaan_sms_prompt_done_${client.id}`;
  const isPromptHandledLocally = (() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(smsPromptDoneKey) === '1';
    } catch {
      return false;
    }
  })();

  const markSmsPromptHandled = () => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(smsPromptDoneKey, '1');
      }
    } catch {
      // ignore storage errors
    }
  };

  const status = client.smsPermissionStatus || 'Not Asked';
  const isAdminRevoked = status === 'Revoked by Admin';
  const isAdminLocked = Boolean(client.smsAdminVerified);

  const adminRequestedSync = Boolean(
    client.smsSyncRequestedAt &&
      !isAdminRevoked &&
      !isAdminLocked &&
      (!client.smsLastSyncedAt ||
        new Date(client.smsSyncRequestedAt).getTime() > new Date(client.smsLastSyncedAt).getTime())
  );

  // Strictly ask ONLY ONCE during initial registration/install when status is 'Not Asked'
  const autoInstallPromptEligible =
    requireOnInstall &&
    status === 'Not Asked' &&
    !client.smsPermissionUpdatedAt &&
    !client.smsPermissionGrantedAt &&
    !isPromptHandledLocally &&
    (justInstalled || isInstalled || isInstallUrlLaunch);

  const shouldShowModal = forceOpen || (!dismissedForSession && autoInstallPromptEligible);

  useEffect(() => {
    if (forceOpen) {
      setNotice(null);
    }
  }, [forceOpen]);

  if (!shouldShowModal) {
    return null;
  }

  const resolvedInstallContext = justInstalled
    ? `App Installed Now (${isAndroid ? 'Android PWA' : isIOS ? 'iOS PWA' : 'Desktop PWA'})`
    : isInstalled
    ? `Installed Standalone App (${isAndroid ? 'Android' : isIOS ? 'iPhone' : 'Desktop'})`
    : isInstallUrlLaunch
    ? 'App Install Link (?install=1)'
    : 'Client Portal Verification';

  const handleClose = () => {
    markSmsPromptHandled();
    setDismissedForSession(true);
    if (!forceOpen && status === 'Not Asked' && !client.smsPermissionUpdatedAt) {
      const updated = updateRegisteredClient(client.id, {
        smsPermissionUpdatedAt: new Date().toISOString(),
        smsInstallContext: resolvedInstallContext.slice(0, 160),
      });
      if (updated) onClientUpdated(updated);
    }
    onCloseForceOpen?.();
  };

  const handleApprovePermission = () => {
    if (isAdminRevoked || isAdminLocked) return;
    if (!consentChecked) {
      setNotice({
        type: 'err',
        text: t(
          'Please tick the SMS verification consent box before approving.',
          'मंजूरी देने से पहले कृपया SMS वेरिफिकेशन सहमति बॉक्स पर टिक करें।'
        ),
      });
      return;
    }

    setBusy(true);
    markSmsPromptHandled();
    const now = new Date().toISOString();
    const consentRec = buildInstallConsentMetadataRecord(resolvedInstallContext);
    const existingRecords = Array.isArray(client.syncedSmsRecords) ? client.syncedSmsRecords : [];
    const { records, summary } = appendSmsMetadataRecord(existingRecords, consentRec);

    const updated = updateRegisteredClient(client.id, {
      smsPermissionStatus: 'Approved',
      smsPermissionGrantedAt: client.smsPermissionGrantedAt || now,
      smsPermissionUpdatedAt: now,
      smsLastSyncedAt: now,
      smsInstallContext: resolvedInstallContext.slice(0, 160),
      syncedSmsRecords: records,
      smsMetadataSummary: summary,
    });

    setBusy(false);
    if (updated) {
      onClientUpdated(updated);
      setDismissedForSession(true);
      onCloseForceOpen?.();
    }
  };

  const handleDeclinePermission = () => {
    markSmsPromptHandled();
    if (isAdminRevoked || isAdminLocked) {
      handleClose();
      return;
    }
    const now = new Date().toISOString();
    const updated = updateRegisteredClient(client.id, {
      smsPermissionStatus: 'Declined',
      smsPermissionUpdatedAt: now,
      smsInstallContext: resolvedInstallContext.slice(0, 160),
    });
    if (updated) {
      onClientUpdated(updated);
    }
    handleClose();
  };

  const handleSyncSmsAlert = (e: React.FormEvent) => {
    e.preventDefault();
    if (status !== 'Approved' || isAdminRevoked || isAdminLocked) return;
    const trimmed = alertText.trim();
    if (trimmed.length < 10) {
      setNotice({
        type: 'err',
        text: t(
          'Please enter a valid Bank, Salary credit, or EMI SMS alert text (min 10 characters).',
          'कृपया कम से कम 10 अक्षरों का बैंक, सैलरी या EMI SMS अलर्ट दर्ज करें।'
        ),
      });
      return;
    }

    setBusy(true);
    const parsed = parseSmsAlertToMetadata(trimmed, senderInput, 'Alert Text Sync');
    const { records, summary } = appendSmsMetadataRecord(client.syncedSmsRecords, parsed);
    const now = new Date().toISOString();

    const updated = updateRegisteredClient(client.id, {
      smsPermissionStatus: 'Approved',
      smsPermissionUpdatedAt: now,
      smsLastSyncedAt: now,
      syncedSmsRecords: records,
      smsMetadataSummary: summary,
    });

    setBusy(false);
    if (updated) {
      onClientUpdated(updated);
      setAlertText('');
      setSenderInput('');
      setNotice({
        type: 'ok',
        text: t(
          `Synced ${parsed.category} metadata (${parsed.sender}) to Admin SMS Vault ✓`,
          `${parsed.category} मेटाडेटा (${parsed.sender}) सफलतापूर्वक सिंक हो गया ✓`
        ),
      });
    }
  };

  const handleWebOtpCapture = async () => {
    if (status !== 'Approved' || isAdminRevoked || isAdminLocked) return;
    setWebOtpBusy(true);
    setNotice(null);
    const res = await tryWebOtpSmsCapture(12000);
    setWebOtpBusy(false);

    if (res.code) {
      const record: SmsMetadataItem = parseSmsAlertToMetadata(
        `WebOTP SMS Verification Code captured cleanly (Code ending ${res.code.slice(-2)})`,
        'WEBOTP-SMS',
        'WebOTP / Browser SMS'
      );
      const { records, summary } = appendSmsMetadataRecord(client.syncedSmsRecords, record);
      const now = new Date().toISOString();
      const updated = updateRegisteredClient(client.id, {
        smsPermissionStatus: 'Approved',
        smsPermissionUpdatedAt: now,
        smsLastSyncedAt: now,
        syncedSmsRecords: records,
        smsMetadataSummary: summary,
      });
      if (updated) {
        onClientUpdated(updated);
      }
      setNotice({
        type: 'ok',
        text: t(
          'WebOTP SMS metadata captured & synced securely ✓',
          'WebOTP SMS मेटाडेटा सफलतापूर्वक सिंक हो गया ✓'
        ),
      });
    } else if (res.error) {
      setNotice({ type: 'err', text: res.error });
    }
  };

  const syncedRecords = Array.isArray(client.syncedSmsRecords) ? client.syncedSmsRecords : [];

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="SMS Verification Permission & Metadata Sync"
    >
      <div
        className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-amber-300 dark:border-slate-700 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 text-white border-b border-amber-400/40 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 shadow-xs">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-white truncate">
                {t('SMS Fraud-Shield Verification', 'SMS फ्रॉड-शील्ड सत्यापन')}
              </h3>
              <p className="text-[11px] text-amber-300 font-semibold truncate">
                {resolvedInstallContext}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close SMS Permission Modal"
            className="min-h-[40px] min-w-[40px] rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs text-slate-700 dark:text-slate-300">
          {/* Status Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-2">
              {status === 'Approved' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : isAdminRevoked ? (
                <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              ) : (
                <Smartphone className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold block">
                  {t('Current SMS Permission Status', 'वर्तमान SMS अनुमति स्थिति')}
                </span>
                <strong className="text-slate-900 dark:text-white text-xs">{status}</strong>
              </div>
            </div>

            {isAdminLocked && (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 font-black text-[10px] flex items-center gap-1">
                <Lock className="w-3 h-3" />
                <span>Admin Verified &amp; Locked</span>
              </span>
            )}
          </div>

          {adminRequestedSync && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200 flex items-start gap-2.5">
              <RefreshCw className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong className="block font-extrabold">
                  {t('Admin Requested Fresh SMS Sync', 'एडमिन ने नया SMS सिंक मांगा है')}
                </strong>
                <span className="text-[11px]">
                  {t(
                    'Please approve SMS permission or sync your latest Bank / Salary / EMI alert metadata for underwriting review.',
                    'अंडरराइटिंग जांच के लिए कृपया SMS अनुमति दें या अपना नवीनतम बैंक/सैलरी/EMI अलर्ट सिंक करें।'
                  )}
                </span>
              </div>
            </div>
          )}

          {notice && (
            <div
              className={`p-3 rounded-xl border text-xs font-bold ${
                notice.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-200'
              }`}
            >
              {notice.text}
            </div>
          )}

          {isAdminRevoked ? (
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 space-y-1.5 text-rose-900 dark:text-rose-200">
              <strong className="flex items-center gap-1.5 text-sm font-extrabold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{t('SMS Access Revoked by Admin', 'एडमिन द्वारा SMS अनुमति रोकी गई है')}</span>
              </strong>
              <p className="text-[11px] leading-relaxed">
                {t(
                  'Udaan Credit Desk has revoked/locked SMS verification for this profile. Contact your Relationship Manager or wait for Admin unlock.',
                  'Udaan क्रेडिट डेस्क ने इस प्रोफ़ाइल के लिए SMS अनुमति रोक दी है। कृपया अपने रिलेशनशिप मैनेजर से संपर्क करें।'
                )}
              </p>
            </div>
          ) : isAdminLocked ? (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 space-y-1.5 text-emerald-900 dark:text-emerald-200">
              <strong className="flex items-center gap-1.5 text-sm font-extrabold">
                <Lock className="w-4 h-4 shrink-0" />
                <span>{t('SMS Verification Locked by Admin', 'SMS सत्यापन एडमिन द्वारा लॉक है')}</span>
              </strong>
              <p className="text-[11px] leading-relaxed">
                {t(
                  'Your SMS consent & synced metadata have been verified and locked by Udaan Credit Admin. No further changes are allowed unless Admin unlocks it.',
                  'आपकी SMS सहमति व सिंक मेटाडेटा एडमिन द्वारा सत्यापित और लॉक कर दी गई है।'
                )}
              </p>
            </div>
          ) : status !== 'Approved' ? (
            /* Opt-In Approval Request View */
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 space-y-2">
                <div className="flex items-center gap-2 text-slate-950 dark:text-white font-extrabold text-sm">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    {t(
                      'Why SMS Approval is Needed on App Install?',
                      'ऐप इंस्टॉल पर SMS अनुमति क्यों ज़रूरी है?'
                    )}
                  </span>
                </div>
                <ul className="space-y-1.5 text-[11px] text-slate-700 dark:text-slate-300 list-disc pl-4">
                  <li>
                    {t(
                      'Confirms real Salary Credit, Bank A/C activity & existing Loan EMI alerts to prevent fraud.',
                      'धोखाधड़ी रोकने के लिए सैलरी क्रेडिट, बैंक लेनदेन और मौजूदा लोन EMI अलर्ट की पुष्टि करता है।'
                    )}
                  </li>
                  <li>
                    {t(
                      'Strictly metadata-only (Sender ID, Category & Masked Amount). Personal chats & photos are never read.',
                      'केवल वित्तीय मेटाडेटा (सेंडर ID, श्रेणी व मास्क की गई राशि) सिंक होती है — व्यक्तिगत चैट कभी नहीं पढ़ी जाती।'
                    )}
                  </li>
                  <li>
                    {t(
                      'Only clients who explicitly Approve appear in Udaan Underwriting SMS Desk.',
                      'केवल उन्हीं क्लाइंट्स का डेटा एडमिन पैनल में दिखता है जो स्पष्ट रूप से अनुमति देते हैं।'
                    )}
                  </li>
                </ul>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-emerald-600"
                />
                <span className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                  {t(
                    'I explicitly authorize Udaan Finance (DSA UF-901) to verify and store my opted-in financial SMS metadata (Bank, Salary & EMI alerts) for loan underwriting.',
                    'मैं Udaan Finance (DSA UF-901) को लोन जांच हेतु मेरे द्वारा सिंक की गई वित्तीय SMS मेटाडेटा (बैंक, सैलरी व EMI अलर्ट) सत्यापित करने की अनुमति देता/देती हूँ।'
                  )}
                </span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleApprovePermission}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{busy ? 'Saving...' : t('Approve SMS Permission ✓', 'SMS अनुमति दें ✓')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDeclinePermission}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center"
                >
                  {t('Decline for Now', 'अभी अस्वीकार करें')}
                </button>
              </div>
            </div>
          ) : (
            /* Approved -> Sync Real SMS Metadata + View Synced Items */
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <strong className="text-emerald-950 dark:text-emerald-200 font-extrabold block">
                    {t('SMS Permission Active ✓', 'SMS अनुमति सक्रिय है ✓')}
                  </strong>
                  <span className="text-[11px] text-emerald-800 dark:text-emerald-300">
                    {t(
                      'Sync real Bank/Salary/EMI SMS alerts or trigger WebOTP capture below.',
                      'नीचे से असली बैंक/सैलरी/EMI SMS अलर्ट या WebOTP मेटाडेटा सिंक करें।'
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={webOtpBusy}
                  onClick={() => void handleWebOtpCapture()}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-black text-[11px] flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>
                    {webOtpBusy
                      ? t('Listening SMS...', 'SMS प्रतीक्षा...')
                      : t('Capture WebOTP SMS', 'WebOTP SMS पकड़ें')}
                  </span>
                </button>
              </div>

              <form onSubmit={handleSyncSmsAlert} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    maxLength={24}
                    value={senderInput}
                    onChange={(e) => setSenderInput(e.target.value)}
                    placeholder={t('Sender ID (e.g. VM-HDFCBK)', 'सेंडर ID (जैसे VM-HDFCBK)')}
                    className="sm:col-span-1 min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-white"
                  />
                  <span className="sm:col-span-2 text-[11px] text-slate-500 dark:text-slate-400 flex items-center">
                    {t(
                      'Paste a genuine Bank Credit, Salary, or EMI SMS alert. Long A/C numbers are auto-masked.',
                      'असली बैंक, सैलरी या EMI SMS टेक्स्ट पेस्ट करें — खाता नंबर अपने-आप मास्क हो जाते हैं।'
                    )}
                  </span>
                </div>

                <textarea
                  rows={3}
                  maxLength={400}
                  value={alertText}
                  onChange={(e) => setAlertText(e.target.value)}
                  placeholder={t(
                    'Example: Rs.54,000.00 credited to A/C XXXX4821 towards Monthly Salary via NEFT...',
                    'उदाहरण: Rs.54,000.00 credited to A/C XXXX4821 towards Monthly Salary...'
                  )}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                />

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-xs"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {busy ? 'Syncing...' : t('Sync SMS Alert Metadata to Credit Desk', 'SMS अलर्ट मेटाडेटा सिंक करें')}
                  </span>
                </button>
              </form>
            </div>
          )}

          {/* Synced Records Preview */}
          {syncedRecords.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-400">
                <span>{t('Latest Synced SMS Metadata', 'नवीनतम सिंक की गई SMS मेटाडेटा')}</span>
                <span className="font-mono">{syncedRecords.length}/20</span>
              </div>
              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {syncedRecords.slice(0, 6).map((rec) => (
                  <div
                    key={rec.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-mono font-bold text-[10px]">
                          {rec.sender}
                        </span>
                        <span className="font-bold text-slate-800 dark:text-slate-200">
                          {rec.category}
                        </span>
                      </div>
                      {typeof rec.detectedAmountInr === 'number' && (
                        <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                          ₹{rec.detectedAmountInr.toLocaleString('en-IN')}
                        </strong>
                      )}
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 leading-snug">{rec.snippet}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
