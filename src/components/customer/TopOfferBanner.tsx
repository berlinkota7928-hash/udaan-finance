import React, { useState, useEffect } from 'react';
import { X, Tag, ArrowRight, Clock } from 'lucide-react';
import { getWebsiteConfig } from '../../utils/storage';
import { DEFAULT_WEBSITE_CONFIG } from '../../data/appConfig';
import { WebsiteCmsConfig } from '../../types/loan';
import { sanitizeCustomerCopy } from '../../utils/presentationFilter';

interface TopOfferBannerProps {
  onCtaAction: (action: 'apply' | 'credit_card' | 'callback') => void;
}

const OFFER_THEME_STYLES = {
  royal_blue: {
    bar: 'bg-[#082958] text-white border-b border-blue-900/60',
    cta: 'bg-amber-400 hover:bg-amber-300 text-slate-950',
    timerBox: 'bg-white/10 border-white/20 text-amber-300',
    close: 'text-blue-200 hover:text-white hover:bg-white/10',
  },
  gold_dark: {
    bar: 'bg-slate-950 text-amber-100 border-b border-amber-500/30',
    cta: 'bg-amber-400 hover:bg-amber-300 text-slate-950',
    timerBox: 'bg-amber-400/15 border-amber-400/30 text-amber-300',
    close: 'text-amber-300/80 hover:text-white hover:bg-white/10',
  },
  emerald: {
    bar: 'bg-emerald-800 text-white border-b border-emerald-950/50',
    cta: 'bg-white hover:bg-emerald-50 text-emerald-950',
    timerBox: 'bg-black/20 border-white/20 text-emerald-100',
    close: 'text-emerald-200 hover:text-white hover:bg-white/10',
  },
  crimson: {
    bar: 'bg-rose-800 text-white border-b border-rose-950/40',
    cta: 'bg-amber-300 hover:bg-amber-200 text-slate-950',
    timerBox: 'bg-black/20 border-white/20 text-amber-200',
    close: 'text-rose-200 hover:text-white hover:bg-white/10',
  },
} as const;

function computeRemainingMs(mode: 'daily_midnight' | 'custom_end', customEndIso?: string): number {
  const now = new Date();
  if (mode === 'custom_end' && customEndIso) {
    const parsed = new Date(customEndIso).getTime();
    if (!Number.isNaN(parsed)) {
      return Math.max(0, parsed - now.getTime());
    }
  }
  const midnight = new Date(now);
  midnight.setHours(23, 59, 59, 999);
  return Math.max(0, midnight.getTime() - now.getTime());
}

function formatCountdownClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${pad(hours)}h:${pad(mins)}m:${pad(secs)}s`;
  }
  return `${pad(hours)}h:${pad(mins)}m:${pad(secs)}s`;
}

export const TopOfferBanner: React.FC<TopOfferBannerProps> = ({ onCtaAction }) => {
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('udaan_top_offer_dismissed_v1') === '1';
    } catch {
      return false;
    }
  });

  const countdownMode = cms.topOfferCountdownMode || 'daily_midnight';
  const customEndIso = cms.topOfferCountdownEndIso;
  const showCountdown = cms.showTopOfferCountdown !== false;
  const offerSignature = `${cms.topOfferBarText || ''}::${customEndIso || countdownMode}`;
  const dismissKey = `udaan_top_offer_dismissed_v2_${offerSignature.slice(0, 60)}`;

  const [remainingMs, setRemainingMs] = useState<number>(() =>
    computeRemainingMs(countdownMode, customEndIso)
  );

  useEffect(() => {
    try {
      setDismissed(sessionStorage.getItem(dismissKey) === '1');
    } catch {
      setDismissed(false);
    }
  }, [dismissKey]);

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  useEffect(() => {
    if (!showCountdown) return;
    setRemainingMs(computeRemainingMs(countdownMode, customEndIso));
    const timer = window.setInterval(() => {
      setRemainingMs(computeRemainingMs(countdownMode, customEndIso));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [showCountdown, countdownMode, customEndIso]);

  if (cms.showTopOfferBar === false || dismissed) {
    return null;
  }

  const rawText = (cms.topOfferBarText ?? DEFAULT_WEBSITE_CONFIG.topOfferBarText ?? '').trim();
  if (!rawText) {
    return null;
  }

  const displayText = sanitizeCustomerCopy(rawText, cms);
  const themeKey = cms.topOfferBarTheme || 'royal_blue';
  const theme = OFFER_THEME_STYLES[themeKey] || OFFER_THEME_STYLES.royal_blue;
  const ctaAction = cms.topOfferBarCtaAction || 'apply';
  const ctaLabel = (cms.topOfferBarCtaLabel ?? DEFAULT_WEBSITE_CONFIG.topOfferBarCtaLabel ?? '').trim();
  const canDismiss = cms.topOfferBarDismissible !== false;
  const countdownLabel = (cms.topOfferCountdownLabel ?? 'Ends In').trim() || 'Ends In';

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(dismissKey, '1');
    } catch {
      // ignore storage failure
    }
  };

  return (
    <div
      role="region"
      aria-label="Promotional Loan Offer"
      className={`w-full px-3 sm:px-6 py-2 text-xs transition-colors no-print ${theme.bar}`}
    >
      <div className="max-w-7xl mx-auto flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 min-w-0 flex-1 justify-start">
          <Tag className="w-3.5 h-3.5 shrink-0 opacity-90" />
          <p className="font-semibold leading-snug truncate sm:whitespace-normal">
            {displayText}
          </p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
          {showCountdown && remainingMs > 0 && (
            <div
              className={`inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg border text-[10px] sm:text-[11px] font-bold whitespace-nowrap ${theme.timerBox}`}
            >
              <Clock className="w-3 h-3 shrink-0" />
              <span className="opacity-90 hidden sm:inline">{countdownLabel}:</span>
              <span className="font-mono font-black tabular-nums">
                {formatCountdownClock(remainingMs)}
              </span>
            </div>
          )}

          {ctaAction !== 'none' && ctaLabel && (
            <button
              type="button"
              onClick={() => onCtaAction(ctaAction)}
              className={`min-h-[28px] sm:min-h-[30px] px-2.5 sm:px-3 py-1 rounded-lg font-extrabold text-[10.5px] sm:text-[11px] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors shadow-2xs ${theme.cta}`}
            >
              <span>{ctaLabel}</span>
              <ArrowRight className="w-3 h-3 shrink-0" />
            </button>
          )}

          {canDismiss && (
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss offer bar"
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${theme.close}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
