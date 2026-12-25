import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Award, QrCode, Sparkles, ArrowRight } from 'lucide-react';
import { LoanApplication } from '../../types/loan';
import { formatINR } from '../../utils/formatters';
import {
  getEffectiveCongratsAmount,
  getEffectiveCongratsDocFee,
} from '../../utils/adminCongratsHelper';

interface AdminCongratsBannerBoxProps {
  app: LoanApplication;
  compact?: boolean;
  onPayDocFee: (app: LoanApplication) => void;
  onReplayPopup?: (app: LoanApplication) => void;
}

export const AdminCongratsBannerBox: React.FC<AdminCongratsBannerBoxProps> = ({
  app,
  compact = false,
  onPayDocFee,
  onReplayPopup,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const push = app.disbursalChecklist?.adminCongratsPush;

  // Strictly ONLY visible when Admin explicitly enables both master switch and banner
  if (!push || push.enabled !== true || push.showBanner !== true) {
    return null;
  }

  const displayAmt = getEffectiveCongratsAmount(app);
  const docFeeAmt = getEffectiveCongratsDocFee(app);
  const feeAlreadyPaid = app.disbursalChecklist?.docFeeStatus === 'Verified Paid';
  const showPayBtn = push.showDocFeePayButton === true && !feeAlreadyPaid;

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
      className={`relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#07142B] via-[#0C2348] to-[#07142B] text-white border border-amber-400/75 shadow-lg ${
        compact ? 'p-3.5 sm:p-4' : 'p-4 sm:p-5'
      }`}
    >
      {/* Subtle diagonal gold sheen animation */}
      {!prefersReducedMotion && (
        <motion.div
          aria-hidden="true"
          initial={{ x: '-130%', opacity: 0 }}
          animate={{ x: '260%', opacity: [0, 0.35, 0] }}
          transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 3.5, ease: [0.16, 1, 0.3, 1] }}
          className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-amber-300/25 to-transparent -skew-x-12"
        />
      )}

      <div className="relative z-10 flex flex-col gap-3">
        <div className="flex items-start gap-3">
          {/* Animated Medallion */}
          <div className="relative shrink-0">
            {!prefersReducedMotion && (
              <motion.span
                aria-hidden="true"
                initial={{ scale: 0.9, opacity: 0.7 }}
                animate={{ scale: 1.45, opacity: 0 }}
                transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 1.2, ease: 'easeOut' }}
                className="absolute inset-0 rounded-xl border border-amber-300/80"
              />
            )}
            <div
              className={`relative rounded-xl bg-gradient-to-br from-amber-300 via-amber-400 to-amber-600 text-slate-950 flex items-center justify-center shadow-md ${
                compact ? 'w-10 h-10' : 'w-12 h-12'
              }`}
            >
              <Award className={compact ? 'w-5 h-5' : 'w-6 h-6'} />
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10.5px] font-mono font-black uppercase tracking-widest text-amber-300 inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                <span>Loan Approved · {app.id}</span>
              </span>
              {displayAmt > 0 && (
                <span className="text-[11px] font-mono font-black text-emerald-300 tabular-nums">
                  {formatINR(displayAmt)}
                </span>
              )}
            </div>

            <h3
              className={`font-black text-white tracking-tight leading-snug ${
                compact ? 'text-sm' : 'text-base sm:text-lg'
              }`}
            >
              {push.title}
            </h3>

            <p className="text-xs text-slate-200/95 leading-relaxed">
              {push.message}
            </p>
          </div>
        </div>

        {/* Action Strip */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {showPayBtn && (
            <button
              type="button"
              onClick={() => onPayDocFee(app)}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 shadow-md transition-transform active:scale-[0.98]"
            >
              <QrCode className="w-3.5 h-3.5 shrink-0" />
              <span>{push.ctaLabel || `Pay ₹${docFeeAmt} Documentation Fee Now →`}</span>
            </button>
          )}

          {push.showDocFeePayButton && feeAlreadyPaid && (
            <span className="px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-bold text-xs inline-flex items-center gap-1">
              <span>₹{docFeeAmt} Documentation Fee Verified Paid ✓</span>
            </span>
          )}

          {push.showPopup && onReplayPopup && (
            <button
              type="button"
              onClick={() => onReplayPopup(app)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-amber-300/40 text-amber-200 font-bold text-xs inline-flex items-center gap-1.5 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>View Full Celebration</span>
              <ArrowRight className="w-3 h-3 shrink-0" />
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
};
