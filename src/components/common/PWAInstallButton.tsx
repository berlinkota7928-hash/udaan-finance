import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  usePWAInstall,
  useOnlineStatus,
  getShareableAppUrl,
  getAndroidChromeIntentUrl,
  clearJustInstalledFlag,
} from '../../utils/usePWAInstall';
import { getAppConfig, getWebsiteConfig } from '../../utils/storage';
import { shouldShowPartners, shouldShowRbi } from '../../utils/presentationFilter';
import { useLanguage } from '../../utils/i18n';
import {
  Smartphone,
  Download,
  Share,
  PlusSquare,
  MoreVertical,
  CheckCircle2,
  X,
  Copy,
  Check,
  WifiOff,
  ExternalLink,
  Share2,
  Sparkles,
  RefreshCw,
} from 'lucide-react';

interface InstallGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export const InstallGuideModal: React.FC<InstallGuideModalProps> = ({ open, onClose }) => {
  const {
    isInstallable,
    wasDismissed,
    isIOS,
    isAndroid,
    isInAppBrowser,
    isInIframe,
    swReady,
    install,
  } = usePWAInstall();
  const { t } = useLanguage();
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [installingNow, setInstallingNow] = useState(false);

  if (!open || typeof document === 'undefined') return null;

  const shareUrl = getShareableAppUrl();
  const installLaunchUrl = getShareableAppUrl({ install: '1' });
  const chromeIntentUrl = getAndroidChromeIntentUrl({ install: '1' });
  const whatsappHref = `https://api.whatsapp.com/send?text=${encodeURIComponent(
    `Udaan Finance Mobile Loan App Install & Live Status Check: ${installLaunchUrl}`
  )}`;

  const handleTriggerNativeInstall = async () => {
    if (!isInstallable) return;
    setInstallingNow(true);
    const outcome = await install();
    setInstallingNow(false);
    if (outcome === 'accepted') {
      onClose();
    }
  };

  const handleCopy = (text: string) => {
    if (text && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2200);
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      const liveCms = getWebsiteConfig();
      const showPartners = shouldShowPartners(liveCms);
      const showRbi = shouldShowRbi(liveCms);
      const shareText = showPartners
        ? `Install Udaan Finance Loan App & check eligibility across 8 ${showRbi ? 'RBI ' : ''}banks:`
        : 'Install Udaan Finance Loan App & check instant loan eligibility with ₹0 Processing Fee:';
      try {
        await navigator.share({
          title: 'Udaan Finance — Mobile Loan App',
          text: shareText,
          url: installLaunchUrl,
        });
      } catch {
        handleCopy(installLaunchUrl);
      }
    } else {
      handleCopy(installLaunchUrl);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Install Udaan Finance App"
    >
      <div
        className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-amber-300 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#FFF8E1] via-[#FDE68A] to-[#FCD34D] dark:from-slate-900 dark:to-slate-950 text-slate-950 dark:text-white flex items-center justify-between gap-3 shrink-0 border-b border-amber-300 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="bg-white rounded-xl p-1 border border-amber-300 shadow-sm shrink-0">
              <img
                src="/pwa-192x192.png"
                alt="Udaan Finance App Icon"
                className="h-9 w-9 rounded-lg object-cover"
              />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-950 dark:text-white">
                {t('Install Udaan Loan App', 'फोन पर Udaan Finance ऐप इंस्टॉल करें')}
              </h3>
              <p className="text-[11px] text-amber-900 dark:text-amber-300 flex items-center gap-1.5 font-semibold">
                <span>{swReady ? 'App Engine Active ✓' : 'PWA Manifest Ready ✓'}</span>
                <span>·</span>
                <span>{t('Add to Home Screen', 'होम स्क्रीन पर जोड़ें')}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] rounded-xl text-amber-950 dark:text-slate-300 hover:bg-amber-950/10 dark:hover:bg-slate-800 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs text-slate-700 dark:text-slate-300 overflow-y-auto">
          {/* Direct 1-Tap Native Install when browser prompt is available */}
          {isInstallable && (
            <button
              type="button"
              onClick={() => void handleTriggerNativeInstall()}
              disabled={installingNow}
              className="w-full min-h-[52px] px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm flex items-center justify-center gap-2 shadow-md"
            >
              <Download className="w-4 h-4" />
              <span>
                {installingNow
                  ? t('Opening Install Popup...', 'इंस्टॉल पॉपअप खुल रहा है...')
                  : t('Install App on Phone Now (1-Tap)', 'अभी फोन में इंस्टॉल करें (1-टैप)')}
              </span>
            </button>
          )}

          {/* Embedded Preview Iframe -> Break out cleanly to standalone browser tab */}
          {isInIframe && (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border-2 border-emerald-400 dark:border-emerald-700 space-y-2.5">
              <strong className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white block">
                {t(
                  'Open Direct Browser Tab to Install:',
                  'सीधे Chrome में खोलकर Home Screen पर जोड़ें:'
                )}
              </strong>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                {t(
                  'Inside AI Studio Preview, browsers block Home Screen installation for security. Tap the green button below to open Udaan Finance in a standalone browser tab — then 1-Tap Install works directly.',
                  'AI Studio प्रिव्यू फ्रेम के अंदर ब्राउज़र होम स्क्रीन इंस्टॉल बंद रखता है। नीचे हरा बटन दबाकर सीधे ब्राउज़र टैब में खोलें — वहां 1-टैप में असली ऐप Home Screen पर जुड़ जाएगा।'
                )}
              </p>
              <a
                href={installLaunchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md"
              >
                <ExternalLink className="w-4 h-4" />
                <span>{t('Open Standalone Install Page →', 'सीधे ब्राउज़र में खोलें व इंस्टॉल करें →')}</span>
              </a>
              {isAndroid && (
                <a
                  href={chromeIntentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 border border-emerald-400 font-bold text-xs flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>{t('Launch in Android Chrome App', 'सीधे Android Chrome ऐप में खोलें')}</span>
                </a>
              )}
            </div>
          )}

          {/* Android In-App WebView (WhatsApp / Facebook / Google App internal browser) */}
          {!isInIframe && isAndroid && isInAppBrowser && !isInstallable && (
            <div className="p-4 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-300 dark:border-sky-800 space-y-2.5">
              <strong className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white block">
                {t('Open in Google Chrome to Install:', 'इंस्टॉल के लिए Chrome में खोलें:')}
              </strong>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                {t(
                  'You are inside an in-app browser. Tap below to open in Google Chrome for 1-tap Home Screen installation.',
                  'अभी आप इन-ऐप ब्राउज़र में हैं। नीचे टैप करके Google Chrome में खोलें और सीधे फोन होम स्क्रीन पर इंस्टॉल करें।'
                )}
              </p>
              <a
                href={chromeIntentUrl}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-sm border border-amber-500/40"
              >
                <ExternalLink className="w-4 h-4" />
                <span>{t('Open in Chrome to Install →', 'Chrome में खोलें व इंस्टॉल करें →')}</span>
              </a>
            </div>
          )}

          {/* Dismissed prompt recovery */}
          {!isInIframe && !isInstallable && wasDismissed && !isIOS && (
            <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-300 dark:border-sky-800 space-y-2">
              <p className="font-bold text-slate-900 dark:text-white">
                {t(
                  'Install popup was previously closed — reload once or use Chrome Menu (⋮) → Install app.',
                  'पिछली बार इंस्टॉल पॉपअप बंद हो गया था — पॉपअप दोबारा लाने के लिए नीचे Reload दबाएं या Chrome मेन्यू (⋮) → Install app चुनें।'
                )}
              </p>
              <button
                type="button"
                onClick={() => window.location.assign(installLaunchUrl)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center justify-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t('Reload & Re-enable 1-Tap Prompt', 'पॉपअप दोबारा चालू करें')}</span>
              </button>
            </div>
          )}

          {isIOS ? (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 space-y-2.5">
              <strong className="text-sm font-extrabold text-slate-900 dark:text-white block">
                {t('iPhone / iPad Safari Steps:', 'iPhone / Safari पर इंस्टॉल करें:')}
              </strong>
              <div className="flex items-start gap-2.5">
                <Share className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  {t(
                    '1. Open the link in Safari and tap the Share (↑) button at the bottom.',
                    '1. Safari में लिंक खोलकर नीचे Share (↑) बटन दबाएं।'
                  )}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <PlusSquare className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  {t(
                    '2. Scroll down and tap "Add to Home Screen", then tap Add.',
                    '2. नीचे स्क्रॉल करके "Add to Home Screen" चुनें और Add दबाएं।'
                  )}
                </span>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 space-y-2.5">
              <strong className="text-sm font-extrabold text-slate-900 dark:text-white block">
                {t('Chrome / Android Home Screen Steps:', 'Chrome / Android में होम स्क्रीन पर जोड़ें:')}
              </strong>
              <div className="flex items-start gap-2.5">
                <MoreVertical className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  {t(
                    '1. Tap Chrome Menu (⋮) at top-right (or the Install icon in the address bar).',
                    '1. Chrome में ऊपर दाएं 3-डॉट (⋮) मेन्यू या एड्रेस बार का इंस्टॉल आइकन दबाएं।'
                  )}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <Smartphone className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  {t(
                    '2. Tap "Add to Home screen" → "Install" — Udaan Loan icon will be added to your Home Screen.',
                    '2. "Add to Home screen" या "Install app" → "Install" दबाएं — ऐप होम स्क्रीन पर आ जाएगा।'
                  )}
                </span>
              </div>
            </div>
          )}

          {/* Shareable App Link for Clients */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2.5">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
              {t(
                'Send Install Link to Phone / Client:',
                'किसी भी फोन पर इंस्टॉल लिंक भेजें:'
              )}
            </span>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono text-slate-800 dark:text-slate-200 truncate">
                {installLaunchUrl}
              </code>
              <button
                type="button"
                onClick={() => handleCopy(installLaunchUrl)}
                className="min-h-[40px] px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center gap-1 shrink-0 border border-amber-500/40"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-800" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedUrl ? t('Copied', 'कॉपी हुआ') : t('Copy', 'कॉपी')}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleNativeShare()}
                aria-label="Share Link"
                className="min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 hover:bg-amber-200 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-300 font-bold text-xs flex items-center justify-center shrink-0"
              >
                <Share2 className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center justify-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{t('Send on WhatsApp', 'WhatsApp पर भेजें')}</span>
              </a>
              <button
                type="button"
                onClick={() => handleCopy(shareUrl)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-200 font-bold text-[11px] flex items-center justify-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                <span>{t('Copy Portal Link', 'पोर्टल लिंक कॉपी')}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-emerald-800 dark:text-emerald-400 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              {t(
                'Installs cleanly on your Home Screen and launches full-screen like a native app.',
                'होम स्क्रीन पर जुड़ने के बाद असली मोबाइल ऐप की तरह फुल स्क्रीन खुलता है।'
              )}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm transition-colors"
          >
            {t('Done', 'बंद करें')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

interface PWAInstallButtonProps {
  compact?: boolean;
  iconOnly?: boolean;
  fullWidthCard?: boolean;
  prominent?: boolean;
  navyHeader?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  iconOnly = false,
  fullWidthCard = false,
  prominent = false,
  navyHeader = false,
}) => {
  const {
    isInstallable,
    isInstalled,
    isInIframe,
    install,
  } = usePWAInstall();
  const { t } = useLanguage();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [installingNow, setInstallingNow] = useState(false);
  const [allowBanner, setAllowBanner] = useState<boolean>(
    () => getAppConfig().showInstallAppBanner !== false
  );

  useEffect(() => {
    const sync = () => setAllowBanner(getAppConfig().showInstallAppBanner !== false);
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  // Hide when already running as installed standalone app or turned off by Admin
  if (isInstalled || (fullWidthCard && !allowBanner)) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      setInstallingNow(true);
      const outcome = await install();
      setInstallingNow(false);
      if (outcome === 'accepted') {
        setShowGuideModal(false);
        return;
      }
    }
    setShowGuideModal(true);
  };

  return (
    <>
      {fullWidthCard ? (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          disabled={installingNow}
          className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-gradient-to-r from-[#FFFDF7] via-[#FFF6D6] to-[#FDE68A]/80 dark:from-slate-900 dark:to-slate-900 hover:from-[#FFF8E1] hover:to-[#FCD34D] dark:hover:bg-slate-800 text-slate-950 dark:text-white border border-amber-300 dark:border-amber-400/40 flex items-center justify-between gap-3 transition-colors shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0 text-left">
            <div className="w-9 h-9 rounded-xl bg-amber-400 text-slate-950 font-black flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <strong className="text-xs sm:text-sm font-extrabold block truncate text-slate-950 dark:text-white">
                {t('Install Udaan Loan App on Phone', 'फोन पर Udaan ऐप इंस्टॉल करें')}
              </strong>
              <span className="text-[11px] text-amber-900 dark:text-amber-300 block truncate font-medium">
                {isInstallable
                  ? t('1-Tap Install Ready · Tap to Add on Home Screen', '1-टैप इंस्टॉल तैयार · अभी फोन में जोड़ें')
                  : isInIframe
                  ? t('Open Full Browser Tab for 1-Tap Phone Install', '1-टैप फोन इंस्टॉल के लिए फुल टैब में खोलें')
                  : t('Phone Home Screen App · Works Fast & Offline', 'मोबाइल ऐप इंस्टॉल व शेयर लिंक')}
              </span>
            </div>
          </div>
          <span
            className={`px-3 py-1.5 rounded-xl text-xs font-black shrink-0 flex items-center gap-1 border ${
              isInstallable
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-amber-400 text-slate-950 border-amber-500/40'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{installingNow ? t('Installing...', 'इंस्टॉल...') : t('Install', 'इंस्टॉल')}</span>
          </span>
        </button>
      ) : iconOnly ? (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          disabled={installingNow}
          title={t('Install App on Phone', 'फोन पर ऐप इंस्टॉल करें')}
          aria-label={t('Install App on Phone', 'फोन पर ऐप इंस्टॉल करें')}
          className="w-9 h-9 rounded-full bg-gradient-to-br from-[#FFF8E1] to-[#FDE68A] dark:from-slate-900 dark:to-slate-900 hover:from-[#FEF3C7] hover:to-[#FCD34D] dark:hover:bg-slate-800 text-amber-950 dark:text-amber-400 border border-amber-400/70 flex items-center justify-center shadow-2xs shrink-0"
        >
          <Download className="w-4 h-4" />
        </button>
      ) : prominent ? (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          disabled={installingNow}
          title={t('Install Udaan Finance App on Phone', 'फोन पर Udaan ऐप इंस्टॉल करें')}
          className={`min-h-[40px] sm:min-h-[42px] px-3 sm:px-4 py-1.5 flex items-center gap-1.5 rounded-xl font-black text-xs sm:text-sm transition-all whitespace-nowrap shrink-0 shadow-sm active:scale-[0.99] border ${
            isInstallable
              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-400'
              : 'bg-gradient-to-r from-[#FBBF24] via-[#F59E0B] to-[#D97706] hover:from-[#F59E0B] hover:to-[#B45309] text-slate-950 border-amber-500/60'
          }`}
        >
          <Download className="w-4 h-4 shrink-0 text-slate-950" />
          <span>{installingNow ? t('Installing...', 'इंस्टॉल...') : t('Install App', 'ऐप इंस्टॉल')}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          disabled={installingNow}
          title={t('Install App on Phone Home Screen', 'मोबाइल स्क्रीन पर ऐप इंस्टॉल करें')}
          className={`flex items-center gap-1 font-black transition-all whitespace-nowrap shrink-0 shadow-xs border ${
            navyHeader
              ? isInstallable
                ? 'min-h-[34px] px-2.5 py-1 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white border-emerald-300 text-[11px]'
                : 'min-h-[34px] px-2.5 py-1 rounded-full bg-gradient-to-r from-[#FDE047] via-[#FBBF24] to-[#F59E0B] hover:from-[#FBBF24] hover:to-[#D97706] text-slate-950 border-amber-300/70 text-[11px]'
              : `${
                  isInstallable
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                    : 'bg-gradient-to-r from-[#FDE68A] via-[#FCD34D] to-[#FBBF24] dark:from-amber-400 dark:to-amber-500 hover:from-[#FCD34D] hover:to-[#F59E0B] text-slate-950 border-amber-500/60'
                } min-h-[40px] rounded-lg ${compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-1.5 text-xs'}`
          }`}
        >
          <Download className={`w-3.5 h-3.5 shrink-0 ${isInstallable ? 'text-white' : 'text-slate-950'}`} />
          <span className="sm:hidden">{installingNow ? '...' : t('Install', 'इंस्टॉल')}</span>
          <span className="hidden sm:inline">{installingNow ? t('Installing...', 'इंस्टॉल...') : t('Install App', 'ऐप इंस्टॉल')}</span>
        </button>
      )}

      <InstallGuideModal open={showGuideModal} onClose={() => setShowGuideModal(false)} />
    </>
  );
};

interface PWAAutoInstallBannerProps {
  visible: boolean;
  onDismiss: () => void;
}

export const PWAAutoInstallBanner: React.FC<PWAAutoInstallBannerProps> = ({
  visible,
  onDismiss,
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isAndroid,
    isInAppBrowser,
    isInIframe,
    swReady,
    install,
  } = usePWAInstall();
  const { t } = useLanguage();
  const [installing, setInstalling] = useState(false);
  const [showGuideFromBanner, setShowGuideFromBanner] = useState(false);

  if (typeof document === 'undefined') return null;

  return (
    <>
      {visible && !isInstalled && !isInIframe &&
        createPortal(
          <div className="fixed inset-x-0 bottom-20 md:bottom-6 z-[95] px-3 sm:px-4 pointer-events-none">
            <div className="max-w-md mx-auto bg-slate-950 text-white rounded-2xl border-2 border-amber-400 shadow-2xl p-4 pointer-events-auto space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src="/pwa-192x192.png"
                    alt="Udaan Finance"
                    className="w-11 h-11 rounded-xl border border-amber-400/50 shrink-0"
                  />
                  <div className="min-w-0">
                    <strong className="text-sm font-black text-white block truncate">
                      {t('Install Udaan Finance App', 'Udaan Finance ऐप इंस्टॉल करें')}
                    </strong>
                    <span className="text-[11px] text-amber-300 block">
                      {isInstallable
                        ? t('Ready! Tap button below to add to Home Screen.', 'तैयार है! फोन पर जोड़ने के लिए नीचे बटन दबाएं।')
                        : swReady
                        ? t('Tap below for quick Home Screen installation steps.', 'होम स्क्रीन पर जोड़ने के लिए नीचे बटन दबाएं।')
                        : t('Preparing offline app package...', 'फोन इंस्टॉल तैयार हो रहा है...')}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onDismiss}
                  aria-label="Dismiss install banner"
                  className="w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isInstallable ? (
                <button
                  type="button"
                  onClick={async () => {
                    setInstalling(true);
                    const outcome = await install();
                    setInstalling(false);
                    if (outcome === 'accepted') {
                      onDismiss();
                    } else {
                      setShowGuideFromBanner(true);
                    }
                  }}
                  disabled={installing}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-sm"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {installing
                      ? t('Installing on Phone...', 'इंस्टॉल हो रहा है...')
                      : t('Install App on Home Screen Now', 'अभी फोन होम स्क्रीन पर इंस्टॉल करें')}
                  </span>
                </button>
              ) : isIOS ? (
                <button
                  type="button"
                  onClick={() => setShowGuideFromBanner(true)}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center justify-center gap-2"
                >
                  <Share className="w-4 h-4" />
                  <span>{t('In Safari: Share (↑) → Add to Home Screen', 'Safari में Share (↑) → Add to Home Screen')}</span>
                </button>
              ) : isAndroid && isInAppBrowser ? (
                <a
                  href={getAndroidChromeIntentUrl({ install: '1' })}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{t('Open in Chrome for 1-Tap Install →', '1-टैप इंस्टॉल के लिए Chrome में खोलें →')}</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowGuideFromBanner(true)}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center justify-center gap-2"
                >
                  <MoreVertical className="w-4 h-4" />
                  <span>
                    {t(
                      'How to Add to Home Screen (Chrome ⋮ → Install)',
                      'होम स्क्रीन पर जोड़ें (Chrome ⋮ → Install App)'
                    )}
                  </span>
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
      <InstallGuideModal open={showGuideFromBanner} onClose={() => setShowGuideFromBanner(false)} />
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { justInstalled } = usePWAInstall();
  const { t } = useLanguage();
  const [showGlobalGuide, setShowGlobalGuide] = useState(false);

  useEffect(() => {
    const onOpenGuide = () => setShowGlobalGuide(true);
    window.addEventListener('udaan_open_install_guide', onOpenGuide);
    return () => window.removeEventListener('udaan_open_install_guide', onOpenGuide);
  }, []);

  useEffect(() => {
    if (!justInstalled) return;
    const timer = setTimeout(() => {
      clearJustInstalledFlag();
    }, 5500);
    return () => clearTimeout(timer);
  }, [justInstalled]);

  return (
    <>
      {justInstalled && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-2 rounded-2xl bg-emerald-600 border border-emerald-400 px-4 py-2.5 text-xs font-black text-white shadow-2xl whitespace-nowrap">
          <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
          <span>
            {t(
              'Udaan Finance App Installed on Phone ✓',
              'Udaan Finance ऐप फोन में इंस्टॉल हो गया ✓'
            )}
          </span>
        </div>
      )}

      {!isOnline && (
        <div className="fixed bottom-20 md:bottom-4 left-4 z-[95] flex items-center gap-2 rounded-xl bg-amber-50 dark:bg-slate-900 border border-amber-400 px-3.5 py-2 text-xs font-bold text-amber-950 dark:text-amber-300 shadow-lg">
          <WifiOff className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
          <span>Offline Mode — Cached loan data active</span>
        </div>
      )}

      <InstallGuideModal open={showGlobalGuide} onClose={() => setShowGlobalGuide(false)} />
    </>
  );
};
