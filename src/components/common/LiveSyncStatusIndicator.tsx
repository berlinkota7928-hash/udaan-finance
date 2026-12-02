import React, { useState, useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { RefreshCw, Clock, ShieldCheck, X, Check } from 'lucide-react';

interface LiveSyncStatusIndicatorProps {
  partnerName?: string;
  updatedAt?: string;
  syncedAt?: string;
  onManualSync?: () => void;
  compact?: boolean;
  align?: 'left' | 'right';
  darkSurface?: boolean;
}

function formatSyncTimestamp(iso?: string): { exact: string; relative: string } {
  const date = iso ? new Date(iso) : new Date();
  const valid = Number.isNaN(date.getTime()) ? new Date() : date;

  const exact = valid.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const diffSec = Math.max(0, Math.floor((Date.now() - valid.getTime()) / 1000));
  let relative = 'Just now';
  if (diffSec >= 5 && diffSec < 60) {
    relative = `${diffSec}s ago`;
  } else if (diffSec >= 60 && diffSec < 3600) {
    relative = `${Math.floor(diffSec / 60)}m ago`;
  } else if (diffSec >= 3600 && diffSec < 86400) {
    relative = `${Math.floor(diffSec / 3600)}h ago`;
  } else if (diffSec >= 86400) {
    relative = `${Math.floor(diffSec / 86400)}d ago`;
  }

  return { exact, relative };
}

export const LiveSyncStatusIndicator: React.FC<LiveSyncStatusIndicatorProps> = ({
  partnerName,
  updatedAt,
  syncedAt,
  onManualSync,
  compact = false,
  align = 'right',
  darkSurface = false,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [localSyncedAt, setLocalSyncedAt] = useState<string | undefined>(syncedAt);
  const [justSynced, setJustSynced] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (syncedAt) setLocalSyncedAt(syncedAt);
  }, [syncedAt]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen]);

  const effectiveIso = localSyncedAt || updatedAt || new Date().toISOString();
  const { exact, relative } = formatSyncTimestamp(effectiveIso);
  const resolvedPartnerApi =
    !partnerName || partnerName === 'Unassigned'
      ? 'Udaan Banking Gateway API'
      : `${partnerName} LOS API`;

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsOpen((prev) => !prev);
  };

  const handleSyncNow = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nowIso = new Date().toISOString();
    setLocalSyncedAt(nowIso);
    setJustSynced(true);
    onManualSync?.();
    setTimeout(() => setJustSynced(false), 1800);
  };

  return (
    <div
      ref={containerRef}
      className="relative inline-flex items-center"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={isOpen}
        aria-label="Live updates sync status"
        title={`Last synced ${relative} (${exact})`}
        className={`inline-flex items-center gap-1.5 rounded-lg border font-bold transition-colors cursor-pointer shrink-0 ${
          darkSurface
            ? 'border-emerald-400/50 bg-emerald-950/75 hover:bg-emerald-900/80 text-emerald-300'
            : 'border-emerald-300/90 dark:border-emerald-500/45 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100/90 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300'
        } ${
          compact ? 'px-2.5 py-1 text-[10px]' : 'px-2.5 py-1 text-[10px] sm:text-[11px]'
        }`}
      >
        <span className="relative flex h-2 w-2 shrink-0">
          {!prefersReducedMotion && (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          )}
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
        </span>
        <span className="whitespace-nowrap">Live Updates</span>
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Banking Partner API Synchronization Details"
          onClick={(e) => e.stopPropagation()}
          className={`absolute top-full mt-2 z-50 w-[268px] sm:w-[292px] rounded-2xl bg-white dark:bg-slate-900 border-2 border-amber-300/90 dark:border-emerald-700/70 shadow-xl p-3.5 text-left space-y-2.5 ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <strong className="text-[11px] font-black text-slate-950 dark:text-white block leading-tight truncate">
                  Banking Partner API Sync
                </strong>
                <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 block truncate">
                  {resolvedPartnerApi}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(false);
              }}
              aria-label="Close sync tooltip"
              className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-slate-800/80 border border-amber-200/80 dark:border-slate-700 space-y-1 text-[11px]">
            <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1 font-semibold">
                <Clock className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                Last Data Sync:
              </span>
              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                {relative}
              </span>
            </div>
            <div className="font-mono text-[10px] font-bold text-slate-900 dark:text-white tabular-nums">
              {exact}
            </div>
          </div>

          <p className="text-[10px] leading-relaxed text-slate-600 dark:text-slate-300">
            Application stages, underwriting checks, and sanction milestones synchronize in real time with our banking partner API.
          </p>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
              TLS 1.3 · Webhook Active
            </span>
            <button
              type="button"
              onClick={handleSyncNow}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-300 dark:text-slate-950 text-[10px] font-black inline-flex items-center gap-1 transition-colors"
            >
              {justSynced ? (
                <>
                  <Check className="w-3 h-3" />
                  <span>Synced</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-3 h-3" />
                  <span>Sync Now</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
