import React, { useState, useEffect } from 'react';
import { CheckCircle2, X, ArrowRight } from 'lucide-react';
import { getWebsiteConfig } from '../../utils/storage';
import { DEFAULT_WEBSITE_CONFIG } from '../../data/appConfig';
import { WebsiteCmsConfig } from '../../types/loan';

interface LiveSanctionToastProps {
  visible: boolean;
  onApplyQuick: (productLabel: string) => void;
}

export const LiveSanctionToast: React.FC<LiveSanctionToastProps> = ({
  visible,
  onApplyQuick,
}) => {
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [isCardVisible, setIsCardVisible] = useState<boolean>(false);
  const [dismissed, setDismissed] = useState<boolean>(false);

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  const items = (
    cms.liveSanctionToasts && cms.liveSanctionToasts.length > 0
      ? cms.liveSanctionToasts
      : DEFAULT_WEBSITE_CONFIG.liveSanctionToasts || []
  ).filter((item) => item.isEnabled !== false);

  useEffect(() => {
    if (!visible || dismissed || cms.showLiveSanctionToasts === false || items.length === 0) {
      setIsCardVisible(false);
      return;
    }

    const intervalMs = Math.max(6, Math.min(60, Number(cms.liveSanctionIntervalSeconds) || 14)) * 1000;

    const initialTimer = window.setTimeout(() => {
      setIsCardVisible(true);
    }, 4500);

    const cycleTimer = window.setInterval(() => {
      setIsCardVisible(true);
      setActiveIndex((prev) => (prev + 1) % items.length);
    }, intervalMs);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(cycleTimer);
    };
  }, [visible, dismissed, cms.showLiveSanctionToasts, cms.liveSanctionIntervalSeconds, items.length]);

  if (
    !visible ||
    dismissed ||
    !isCardVisible ||
    cms.showLiveSanctionToasts === false ||
    items.length === 0
  ) {
    return null;
  }

  const currentItem = items[activeIndex % items.length] || items[0];
  if (!currentItem) return null;

  return (
    <aside
      aria-label="Recent Approved Sanction"
      className="fixed bottom-[72px] left-3 sm:bottom-6 sm:left-5 z-30 max-w-[275px] sm:max-w-[310px] rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-lg p-3 flex items-start gap-2.5 no-print transition-opacity duration-200"
    >
      <div className="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
        <CheckCircle2 className="w-4 h-4" />
      </div>

      <div className="min-w-0 flex-1 space-y-1 text-xs">
        <div className="flex items-start justify-between gap-2">
          <p className="font-bold text-slate-900 dark:text-white leading-snug">
            {currentItem.borrowerName}{' '}
            <span className="font-normal text-slate-500 dark:text-slate-400">
              from {currentItem.city}
            </span>
          </p>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Close live sanction alert"
            className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-0.5 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug">
          Sanctioned{' '}
          <strong className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {currentItem.amountText}
          </strong>{' '}
          ({currentItem.productLabel})
        </p>

        <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
          <span>Verified · {currentItem.timeAgoText}</span>
          <button
            type="button"
            onClick={() => onApplyQuick(currentItem.productLabel)}
            className="font-extrabold text-[#082958] dark:text-amber-300 hover:underline inline-flex items-center gap-0.5 shrink-0"
          >
            <span>Apply</span>
            <ArrowRight className="w-2.5 h-2.5" />
          </button>
        </div>
      </div>
    </aside>
  );
};
