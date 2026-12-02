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
} from 'lucide-react';
import { useTheme } from '../../utils/theme';
import { useLanguage } from '../../utils/i18n';
import { usePWAInstall, openInstallGuideDialog } from '../../utils/usePWAInstall';
import { getWebsiteConfig } from '../../utils/storage';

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
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [helplinePhone, setHelplinePhone] = useState<string>(() => getWebsiteConfig().helplinePhone);

  const [whatsappLink, setWhatsappLink] = useState<string>(
    () => getWebsiteConfig().whatsappLink || 'https://wa.me/message/574JER75TNRRF1'
  );

  useEffect(() => {
    const onFsChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    const onCmsUpdate = () => {
      const cfg = getWebsiteConfig();
      setHelplinePhone(cfg.helplinePhone);
      setWhatsappLink(cfg.whatsappLink || 'https://wa.me/message/574JER75TNRRF1');
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('vittriddhi_storage_update', onCmsUpdate);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('vittriddhi_storage_update', onCmsUpdate);
    };
  }, []);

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
    setIsOpen(false);
  };

  const handleInstallAction = async () => {
    setIsOpen(false);
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') return;
    }
    openInstallGuideDialog();
  };

  const cleanWhatsappDigits = (helplinePhone || '918957664968').replace(/\D/g, '');
  const normalizedWhatsappDigits =
    cleanWhatsappDigits.length >= 10 ? `91${cleanWhatsappDigits.slice(-10)}` : '918957664968';
  const whatsappDeskHref =
    whatsappLink ||
    `https://api.whatsapp.com/send?phone=${normalizedWhatsappDigits}&text=${encodeURIComponent(
      'Hello Udaan Finance HelpDesk, I need quick assistance with my Loan Application / Eligibility.'
    )}`;

  return (
    <aside
      aria-label="FinTech Quick Action Menu"
      className="fixed bottom-[72px] right-3 sm:bottom-6 sm:right-5 z-40 no-print flex flex-col items-end gap-2"
    >
      {isOpen && (
        <div className="w-56 rounded-2xl bg-[#07142B]/95 backdrop-blur-md border border-amber-400/40 shadow-2xl p-2 space-y-1 text-white text-xs">
          <div className="px-2.5 py-1.5 border-b border-white/10 flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
              {t('Quick Controls', 'क्विक टूल्स')}
            </span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close quick controls"
              className="w-6 h-6 rounded-full hover:bg-white/10 flex items-center justify-center text-slate-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              window.dispatchEvent(new CustomEvent('udaan_open_instant_loan'));
            }}
            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 flex items-center gap-2 text-left font-bold text-amber-200"
          >
            <Zap className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{t('Instant ₹10K–₹1L Loan', 'इंस्टेंट ₹10K–₹1L लोन')}</span>
          </button>

          <a
            href={whatsappDeskHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setIsOpen(false)}
            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 flex items-center gap-2 text-left font-bold text-emerald-200"
          >
            <MessageCircle className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{t('WhatsApp HelpDesk', 'WhatsApp सहायता')}</span>
          </a>

          {!isInstalled && (
            <button
              type="button"
              onClick={() => void handleInstallAction()}
              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl hover:bg-white/10 flex items-center gap-2 text-left font-semibold text-white"
            >
              <Download className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{t('Install App on Phone', 'फोन में इंस्टॉल करें')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              toggleTheme();
              setIsOpen(false);
            }}
            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl hover:bg-white/10 flex items-center gap-2 text-left font-semibold text-slate-100"
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Moon className="w-4 h-4 text-amber-300 shrink-0" />
            )}
            <span>{isDark ? t('Light Mode', 'लाइट थीम') : t('Dark Mode', 'डार्क थीम')}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl hover:bg-white/10 flex items-center gap-2 text-left font-semibold text-slate-100"
          >
            {isNativeFullscreen ? (
              <Minimize2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <Maximize2 className="w-4 h-4 text-slate-300 shrink-0" />
            )}
            <span>
              {isNativeFullscreen ? t('Exit Full Screen', 'फुल स्क्रीन बंद') : t('Full Screen Mode', 'फुल स्क्रीन देखें')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleFullDisplay();
              setIsOpen(false);
            }}
            className="hidden sm:flex w-full min-h-[38px] px-2.5 py-1.5 rounded-xl hover:bg-white/10 items-center gap-2 text-left font-semibold text-slate-100"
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

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="Toggle FinTech Quick Controls"
        aria-expanded={isOpen}
        title="Quick Controls & Display"
        className={`w-10 h-10 rounded-full border shadow-lg flex items-center justify-center transition-all ${
          isOpen
            ? 'bg-amber-400 text-slate-950 border-amber-300 rotate-90'
            : 'bg-[#07142B]/90 hover:bg-[#0B1D3B] text-amber-300 border-amber-400/50'
        }`}
      >
        {isOpen ? <X className="w-4 h-4" /> : <MoreVertical className="w-4 h-4" />}
      </button>
    </aside>
  );
};
