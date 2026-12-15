import React, { useState, useEffect } from 'react';
import {
  Maximize2,
  Minimize2,
  Monitor,
  Shrink,
  MoreVertical,
  X,
  Sun,
  Moon,
  Zap,
  MessageCircle,
  Download,
  PhoneCall,
  CheckCircle2,
  Clock,
  ArrowRight,
} from 'lucide-react';
import { useTheme } from '../../utils/theme';
import { useLanguage } from '../../utils/i18n';
import { usePWAInstall, openInstallGuideDialog } from '../../utils/usePWAInstall';
import { getWebsiteConfig, getAppConfig, addCallbackRequest } from '../../utils/storage';
import { AppAdminConfig } from '../../types/loan';

interface SideDisplayControlProps {
  isFullDisplay: boolean;
  onToggleFullDisplay: () => void;
}

export const SideDisplayControl: React.FC<SideDisplayControlProps> = ({
  isFullDisplay,
  onToggleFullDisplay,
}) => {
  const { isDark, toggleTheme } = useTheme();
  const { t } = useLanguage();
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(false);
  const [activePanel, setActivePanel] = useState<'none' | 'controls' | 'callback'>('none');
  const [appConfig, setAppConfig] = useState<AppAdminConfig>(() => getAppConfig());
  const [helplinePhone, setHelplinePhone] = useState<string>(() => getWebsiteConfig().helplinePhone);
  const [whatsappLink, setWhatsappLink] = useState<string>(
    () => getWebsiteConfig().whatsappLink || 'https://wa.me/message/574JER75TNRRF1'
  );
  const [defaultRmCode, setDefaultRmCode] = useState<string>(
    () => getWebsiteConfig().rmDirectory?.[0]?.code || 'UF-RM101'
  );

  // Quick 15-Min Callback Form State
  const [cbName, setCbName] = useState<string>('');
  const [cbPhone, setCbPhone] = useState<string>('');
  const [cbCategory, setCbCategory] = useState<string>('Personal Loan (₹10K - ₹5L)');
  const [cbLanguage, setCbLanguage] = useState<'Hindi' | 'English'>('Hindi');
  const [cbError, setCbError] = useState<string | null>(null);
  const [cbSuccessId, setCbSuccessId] = useState<string | null>(null);

  useEffect(() => {
    const onFsChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    const onCmsUpdate = () => {
      const cfg = getWebsiteConfig();
      const nextAppCfg = getAppConfig();
      setAppConfig(nextAppCfg);
      setHelplinePhone(cfg.helplinePhone);
      setWhatsappLink(cfg.whatsappLink || 'https://wa.me/message/574JER75TNRRF1');
      setDefaultRmCode(cfg.rmDirectory?.[0]?.code || 'UF-RM101');
    };
    const onOpenQuickCallback = () => {
      setCbSuccessId(null);
      setCbError(null);
      setActivePanel('callback');
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('vittriddhi_storage_update', onCmsUpdate);
    window.addEventListener('udaan_open_quick_callback', onOpenQuickCallback);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('vittriddhi_storage_update', onCmsUpdate);
      window.removeEventListener('udaan_open_quick_callback', onOpenQuickCallback);
    };
  }, []);

  if (appConfig.showFloatingWidgetDock === false) {
    return null;
  }

  const showCallbackBtn = appConfig.showFloatingCallbackButton !== false;
  const showWhatsappBtn = appConfig.showFloatingWhatsappButton !== false;
  const showControlsBtn = appConfig.showFloatingQuickControlsButton !== false;

  if (!showCallbackBtn && !showWhatsappBtn && !showControlsBtn) {
    return null;
  }

  const callbackBtnLabel = (appConfig.floatingCallbackButtonLabel || '15-Min Call').trim() || '15-Min Call';
  const callbackDrawerTitle =
    (appConfig.floatingCallbackDrawerTitle || '15-Min Quick Callback').trim() || '15-Min Quick Callback';
  const callbackAdvisorSubtitle =
    (appConfig.floatingCallbackAdvisorSubtitle || 'Senior Loan Advisor').trim() || 'Senior Loan Advisor';
  const callbackSubmitLabel =
    (appConfig.floatingCallbackSubmitLabel || 'Request Call in 15 Mins').trim() || 'Request Call in 15 Mins';
  const whatsappBtnLabel = (appConfig.floatingWhatsappButtonLabel || 'WhatsApp').trim() || 'WhatsApp';
  const whatsappPrefill =
    (appConfig.floatingWhatsappPrefillText || '').trim() ||
    'Hello Udaan Finance HelpDesk, I need quick assistance with my Loan Application / Eligibility.';

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        if (!isFullDisplay) {
          onToggleFullDisplay();
        }
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      onToggleFullDisplay();
    }
    setActivePanel('none');
  };

  const handleInstallAction = async () => {
    setActivePanel('none');
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') return;
    }
    openInstallGuideDialog();
  };

  const handleQuickCallbackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCbError(null);
    const trimmedName = cbName.trim();
    const digits = cbPhone.replace(/\D/g, '').slice(-10);

    if (trimmedName.length < 2) {
      setCbError('Please enter your full name.');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setCbError('Enter a valid 10-digit Indian mobile number.');
      return;
    }

    const ticketId = `CB-${Math.floor(1000 + Math.random() * 8999)}`;
    addCallbackRequest({
      id: ticketId,
      name: trimmedName,
      phone: digits,
      language: cbLanguage,
      preferredSlot: 'Within 15 Mins (Urgent)',
      loanCategory: cbCategory,
      status: 'Pending Call',
      createdAt: new Date().toISOString(),
      assignedRmCode: defaultRmCode,
    });

    setCbSuccessId(ticketId);
    setCbName('');
    setCbPhone('');
  };

  const cleanWhatsappDigits = (helplinePhone || '918957664968').replace(/\D/g, '');
  const normalizedWhatsappDigits =
    cleanWhatsappDigits.length >= 10 ? `91${cleanWhatsappDigits.slice(-10)}` : '918957664968';
  const whatsappDeskHref =
    whatsappLink ||
    `https://api.whatsapp.com/send?phone=${normalizedWhatsappDigits}&text=${encodeURIComponent(
      whatsappPrefill
    )}`;

  return (
    <aside
      aria-label="Direct Help, Quick Callback & Display Controls"
      className="fixed bottom-[72px] right-3 sm:bottom-6 sm:right-5 z-40 no-print flex flex-col items-end gap-2.5"
    >
      {/* 15-Minute Quick Callback Drawer */}
      {showCallbackBtn && activePanel === 'callback' && (
        <div className="w-[300px] sm:w-[320px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden text-left">
          <div className="bg-[#082958] px-4 py-3 text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-400/20 border border-amber-300/40 flex items-center justify-center shrink-0">
                <PhoneCall className="w-4 h-4 text-amber-300" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-black tracking-wide truncate">{callbackDrawerTitle}</p>
                <p className="text-[11px] text-blue-100/90 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-emerald-300 shrink-0" />
                  <span>{callbackAdvisorSubtitle}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActivePanel('none')}
              aria-label="Close callback drawer"
              className="w-8 h-8 rounded-lg hover:bg-white/15 flex items-center justify-center text-white/80 hover:text-white transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4">
            {cbSuccessId ? (
              <div className="space-y-3 text-center py-2">
                <div className="w-11 h-11 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-black text-slate-900 dark:text-white">
                    Callback Scheduled!
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Ticket <span className="font-mono font-bold text-[#082958] dark:text-amber-300">{cbSuccessId}</span> logged. Our loan advisor will call you within 15 minutes.
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCbSuccessId(null)}
                    className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    New Request
                  </button>
                  <a
                    href={whatsappDeskHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>{whatsappBtnLabel}</span>
                  </a>
                </div>
              </div>
            ) : (
              <form onSubmit={handleQuickCallbackSubmit} className="space-y-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={cbName}
                    onChange={(e) => setCbName(e.target.value)}
                    placeholder="e.g. Rajesh Sharma"
                    maxLength={80}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#082958]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Mobile Number (10 Digits)
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={cbPhone}
                    onChange={(e) => setCbPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="98XXXXXXXX"
                    maxLength={10}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#082958]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Loan Need
                    </label>
                    <select
                      value={cbCategory}
                      onChange={(e) => setCbCategory(e.target.value)}
                      className="w-full h-10 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#082958]"
                    >
                      <option value="Personal Loan (₹10K - ₹5L)">Personal Loan</option>
                      <option value="Instant Cash Loan">Instant Cash</option>
                      <option value="Business / MSME Loan">Business Loan</option>
                      <option value="Credit Card Limit">Credit Card</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Language
                    </label>
                    <select
                      value={cbLanguage}
                      onChange={(e) => setCbLanguage(e.target.value as 'Hindi' | 'English')}
                      className="w-full h-10 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#082958]"
                    >
                      <option value="Hindi">Hindi / Hinglish</option>
                      <option value="English">English</option>
                    </select>
                  </div>
                </div>

                {cbError && (
                  <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                    {cbError}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl bg-[#082958] hover:bg-[#0B3675] text-white text-xs font-black flex items-center justify-center gap-2 shadow-sm transition-colors whitespace-nowrap"
                >
                  <span>{callbackSubmitLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Existing Quick Display & App Controls Drawer */}
      {showControlsBtn && activePanel === 'controls' && (
        <div className="w-56 rounded-2xl bg-[#07142B]/95 backdrop-blur-md border border-amber-400/40 shadow-2xl p-2 space-y-1 text-white text-xs">
          <div className="px-2.5 py-1.5 border-b border-white/10 flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
              {t('Quick Controls', 'Quick Controls')}
            </span>
            <button
              type="button"
              onClick={() => setActivePanel('none')}
              aria-label="Close quick controls"
              className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-slate-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setActivePanel('none');
              window.dispatchEvent(new CustomEvent('udaan_open_instant_loan'));
            }}
            className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 flex items-center gap-2 text-left font-bold text-amber-200"
          >
            <Zap className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{t('Instant ₹10K–₹1L Loan', 'Instant ₹10K–₹1L Loan')}</span>
          </button>

          {showWhatsappBtn && (
            <a
              href={whatsappDeskHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setActivePanel('none')}
              className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 flex items-center gap-2 text-left font-bold text-emerald-200"
            >
              <MessageCircle className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{t('WhatsApp HelpDesk', 'WhatsApp HelpDesk')}</span>
            </a>
          )}

          {!isInstalled && (
            <button
              type="button"
              onClick={() => void handleInstallAction()}
              className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl hover:bg-white/10 flex items-center gap-2 text-left font-semibold text-white"
            >
              <Download className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{t('Install App on Phone', 'Install App on Phone')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              toggleTheme();
              setActivePanel('none');
            }}
            className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl hover:bg-white/10 flex items-center gap-2 text-left font-semibold text-slate-100"
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Moon className="w-4 h-4 text-amber-300 shrink-0" />
            )}
            <span>{isDark ? t('Light Mode', 'Light Mode') : t('Dark Mode', 'Dark Mode')}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl hover:bg-white/10 flex items-center gap-2 text-left font-semibold text-slate-100"
          >
            {isNativeFullscreen ? (
              <Minimize2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <Maximize2 className="w-4 h-4 text-slate-300 shrink-0" />
            )}
            <span>
              {isNativeFullscreen ? t('Exit Full Screen', 'Exit Full Screen') : t('Full Screen Mode', 'Full Screen Mode')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleFullDisplay();
              setActivePanel('none');
            }}
            className="hidden sm:flex w-full min-h-[40px] px-2.5 py-1.5 rounded-xl hover:bg-white/10 items-center gap-2 text-left font-semibold text-slate-100"
          >
            {isFullDisplay ? (
              <Shrink className="w-4 h-4 text-amber-300 shrink-0" />
            ) : (
              <Monitor className="w-4 h-4 text-slate-300 shrink-0" />
            )}
            <span>{isFullDisplay ? 'Standard Width' : 'Wide Display'}</span>
          </button>
        </div>
      )}

      {/* Compact Floating Action Dock: Callback + Direct WhatsApp + Quick Controls */}
      <div className="flex items-center gap-2">
        {showCallbackBtn && (
          <button
            type="button"
            onClick={() => {
              setCbSuccessId(null);
              setCbError(null);
              setActivePanel((prev) => (prev === 'callback' ? 'none' : 'callback'));
            }}
            aria-label="Request 15-Minute Callback"
            aria-expanded={activePanel === 'callback'}
            title={callbackDrawerTitle}
            className={`min-h-[44px] min-w-[44px] px-3 sm:px-3.5 rounded-full border shadow-lg flex items-center justify-center gap-1.5 text-xs font-extrabold transition-all whitespace-nowrap ${
              activePanel === 'callback'
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-[#082958] hover:bg-[#0B3675] text-white border-blue-400/40'
            }`}
          >
            <PhoneCall className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{callbackBtnLabel}</span>
          </button>
        )}

        {showWhatsappBtn && (
          <a
            href={whatsappDeskHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Direct WhatsApp Loan Help"
            title="Chat on WhatsApp"
            className="min-h-[44px] min-w-[44px] px-3 sm:px-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-400/40 shadow-lg flex items-center justify-center gap-1.5 text-xs font-extrabold transition-all whitespace-nowrap"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{whatsappBtnLabel}</span>
          </a>
        )}

        {showControlsBtn && (
          <button
            type="button"
            onClick={() => setActivePanel((prev) => (prev === 'controls' ? 'none' : 'controls'))}
            aria-label="Toggle FinTech Quick Controls"
            aria-expanded={activePanel === 'controls'}
            title="Quick Controls & Display"
            className={`min-w-[44px] min-h-[44px] rounded-full border shadow-lg flex items-center justify-center transition-all ${
              activePanel === 'controls'
                ? 'bg-amber-400 text-slate-950 border-amber-300 rotate-90'
                : 'bg-[#07142B]/90 hover:bg-[#0B1D3B] text-amber-300 border-amber-400/50'
            }`}
          >
            {activePanel === 'controls' ? (
              <X className="w-4 h-4" />
            ) : (
              <MoreVertical className="w-4 h-4" />
            )}
          </button>
        )}
      </div>
    </aside>
  );
};
