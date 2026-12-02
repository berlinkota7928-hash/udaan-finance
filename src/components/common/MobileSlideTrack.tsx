import React, { useRef, useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, MoveHorizontal } from 'lucide-react';
import { useLanguage } from '../../utils/i18n';

interface MobileSlideTrackProps {
  children: React.ReactNode;
  itemCount: number;
  /** Desktop layout classes applied at breakpoint+, e.g. "md:grid md:grid-cols-2 lg:grid-cols-4 md:gap-5" */
  desktopClassName: string;
  /** Responsive breakpoint where horizontal carousel switches to grid */
  breakpoint?: 'sm' | 'md' | 'lg';
  /** Optional mobile track label shown next to counter */
  label?: string;
  /** Mobile gap class, defaults to gap-3.5 */
  mobileGapClass?: string;
  /** Optional visual tone */
  tone?: 'light' | 'dark';
  /** Hide top prev/next arrow header on ultra-compact strips */
  compactHeader?: boolean;
}

export const MobileSlideTrack: React.FC<MobileSlideTrackProps> = ({
  children,
  itemCount,
  desktopClassName,
  breakpoint = 'md',
  label,
  mobileGapClass = 'gap-3.5',
  tone = 'light',
  compactHeader = false,
}) => {
  const { t } = useLanguage();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  const hideMobileControlsClass =
    breakpoint === 'sm'
      ? 'sm:hidden'
      : breakpoint === 'lg'
      ? 'lg:hidden'
      : 'md:hidden';

  const resetDesktopTrackClass =
    breakpoint === 'sm'
      ? 'sm:overflow-visible sm:snap-none sm:pb-0 sm:mx-0 sm:px-0'
      : breakpoint === 'lg'
      ? 'lg:overflow-visible lg:snap-none lg:pb-0 lg:mx-0 lg:px-0'
      : 'md:overflow-visible md:snap-none md:pb-0 md:mx-0 md:px-0';

  const updateActiveIndex = useCallback(() => {
    const el = trackRef.current;
    if (!el || itemCount <= 1) return;

    const childrenEls = Array.from(el.children) as HTMLElement[];
    if (childrenEls.length === 0) return;

    const currentScroll = el.scrollLeft + el.clientWidth * 0.25;
    let closestIdx = 0;
    let minDiff = Infinity;

    childrenEls.forEach((child, index) => {
      const diff = Math.abs(child.offsetLeft - currentScroll + el.clientWidth * 0.25);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = index;
      }
    });

    setActiveIdx(Math.min(itemCount - 1, Math.max(0, closestIdx)));
  }, [itemCount]);

  useEffect(() => {
    setActiveIdx(0);
    if (trackRef.current) {
      trackRef.current.scrollLeft = 0;
    }
  }, [itemCount]);

  const scrollToIndex = (index: number) => {
    const el = trackRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(itemCount - 1, index));
    const targetChild = el.children[clamped] as HTMLElement | undefined;
    if (targetChild) {
      el.scrollTo({
        left: Math.max(0, targetChild.offsetLeft - 4),
        behavior: 'smooth',
      });
      setActiveIdx(clamped);
    }
  };

  const scrollStep = (dir: -1 | 1) => {
    scrollToIndex(activeIdx + dir);
  };

  const isDark = tone === 'dark';

  return (
    <div className="space-y-2.5">
      {/* Mobile Slide Controls Bar */}
      {itemCount > 1 && (
        <div
          className={`${hideMobileControlsClass} flex items-center justify-between gap-2 ${
            compactHeader ? 'pt-0.5' : ''
          }`}
        >
          <div className="flex items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 font-semibold ${
                isDark ? 'text-amber-300' : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              <MoveHorizontal className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>{label || t('Swipe to explore', 'स्लाइड करके देखें')}</span>
            </span>
            <span
              className={`font-mono font-bold tabular-nums text-[11px] px-2 py-0.5 rounded-md ${
                isDark
                  ? 'bg-slate-800 text-amber-400 border border-slate-700'
                  : 'bg-slate-200/80 dark:bg-slate-800 text-slate-800 dark:text-amber-400 dark:border dark:border-slate-700'
              }`}
            >
              {activeIdx + 1} / {itemCount}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollStep(-1)}
              disabled={activeIdx === 0}
              aria-label="Previous slide"
              className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center border transition-colors ${
                isDark
                  ? 'bg-slate-900 border-slate-700 text-white disabled:opacity-35 hover:border-amber-400'
                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 disabled:opacity-35 hover:border-amber-500 shadow-2xs'
              }`}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollStep(1)}
              disabled={activeIdx >= itemCount - 1}
              aria-label="Next slide"
              className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center border transition-colors ${
                isDark
                  ? 'bg-slate-900 border-slate-700 text-amber-400 disabled:opacity-35 hover:border-amber-400'
                  : 'bg-amber-400 dark:bg-amber-400 border-amber-500/60 dark:border-amber-300 text-slate-950 disabled:opacity-35 hover:bg-amber-300 shadow-2xs'
              }`}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Horizontal Snap Track on Mobile -> Grid on Breakpoint+ */}
      <div
        ref={trackRef}
        onScroll={updateActiveIndex}
        className={`flex overflow-x-auto snap-x snap-mandatory no-scrollbar scroll-smooth pb-2 -mx-1 px-1 ${mobileGapClass} ${resetDesktopTrackClass} ${desktopClassName}`}
      >
        {children}
      </div>

      {/* Interactive Mobile Slide Indicator Dots */}
      {itemCount > 1 && (
        <div
          className={`${hideMobileControlsClass} flex items-center justify-center gap-1.5 pt-0.5`}
          role="tablist"
          aria-label="Slide position"
        >
          {Array.from({ length: itemCount }).map((_, idx) => {
            const isCurrent = idx === activeIdx;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => scrollToIndex(idx)}
                aria-label={`Go to slide ${idx + 1}`}
                aria-selected={isCurrent}
                className="py-2 px-0.5 flex items-center justify-center focus:outline-none"
              >
                <span
                  className={`block h-1.5 rounded-full transition-all duration-200 ${
                    isCurrent
                      ? 'w-6 bg-amber-500'
                      : isDark
                      ? 'w-1.5 bg-slate-700'
                      : 'w-1.5 bg-slate-300 dark:bg-slate-700'
                  }`}
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
