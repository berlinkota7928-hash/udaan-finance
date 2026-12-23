import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AppAdminConfig, LoanApplication } from '../../types/loan';
import { Check, Clock, AlertCircle, ArrowRight, ShieldCheck } from 'lucide-react';

interface DisbursalReadinessBarProps {
  app: LoanApplication;
  appConfig: AppAdminConfig;
  lang?: 'en' | 'hi';
}

type StepState = 'done' | 'in_progress' | 'error' | 'pending';

interface StepDef {
  id: string;
  label: string;
  statusText: string;
  state: StepState;
}

export const DisbursalReadinessBar: React.FC<DisbursalReadinessBarProps> = ({
  app,
  appConfig,
  lang = 'en',
}) => {
  const prefersReducedMotion = useReducedMotion();

  if (appConfig.showDisbursalReadinessBar === false) return null;
  if (app.status === 'rejected') return null;

  const dc = app.disbursalChecklist;
  const isDisbursed = app.status === 'disbursed';
  const feeAmt = appConfig.documentationFeeAmount ?? dc?.docFeeAmount ?? 999;

  // Step 1: KYC
  const docsVerifiedCount = (app.documents || []).filter((d) => d.status === 'Verified').length;
  const hasAnyUploadedDocs = (app.documents || []).some((d) => d.status !== 'Not Uploaded');
  const kycState: StepState =
    isDisbursed ||
    app.status === 'approved' ||
    app.status === 'docs_verified' ||
    app.status === 'sent_to_partner' ||
    (docsVerifiedCount >= 2 && docsVerifiedCount > 0)
      ? 'done'
      : hasAnyUploadedDocs || app.status === 'underwriting'
      ? 'in_progress'
      : 'pending';

  // Step 2: Sanction
  const hasSanction = Boolean(app.sanctionDetails) || app.status === 'approved' || isDisbursed;
  const kfsSigned = Boolean(dc?.sanctionAcceptedAt);
  const sanctionState: StepState =
    isDisbursed || (hasSanction && kfsSigned)
      ? 'done'
      : hasSanction
      ? 'in_progress'
      : 'pending';

  // Step 3: Deposit (Optional — Admin can turn OFF for ₹0 upfront mode)
  const includeDeposit = appConfig.readinessShowDepositStep !== false;
  const feeStatus = dc?.docFeeStatus || 'Pending Payment';
  const depositState: StepState =
    isDisbursed || feeStatus === 'Verified Paid'
      ? 'done'
      : feeStatus === 'Under Verification'
      ? 'in_progress'
      : 'pending';

  // Step 4: e-NACH / AutoPay
  const mandateStatus = dc?.eMandateStatus || 'Not Started';
  const nachState: StepState =
    isDisbursed || mandateStatus === 'Verified Active'
      ? 'done'
      : mandateStatus === 'Bounced'
      ? 'error'
      : mandateStatus === 'Pending Auth' || dc?.eMandateProofStatus === 'Pending Review'
      ? 'in_progress'
      : 'pending';

  // Step 5: Bank Transfer
  const transferDone = isDisbursed;
  const prereqsDone =
    kycState === 'done' &&
    sanctionState === 'done' &&
    (!includeDeposit || depositState === 'done') &&
    nachState === 'done';
  const bankTransferState: StepState = transferDone
    ? 'done'
    : prereqsDone || dc?.transferEnabledByAdmin === true
    ? 'in_progress'
    : 'pending';

  const steps: StepDef[] = [
    {
      id: 'kyc',
      label: lang === 'hi' ? 'KYC' : 'KYC',
      statusText:
        kycState === 'done'
          ? 'Verified'
          : kycState === 'in_progress'
          ? 'In Review'
          : 'Pending',
      state: kycState,
    },
    {
      id: 'sanction',
      label: lang === 'hi' ? 'सैंक्शन' : 'Sanction',
      statusText:
        sanctionState === 'done'
          ? isDisbursed
            ? 'Approved'
            : 'Signed'
          : sanctionState === 'in_progress'
          ? 'Sign KFS'
          : 'Pending',
      state: sanctionState,
    },
    ...(includeDeposit
      ? [
          {
            id: 'deposit',
            label: lang === 'hi' ? 'डिपॉजिट' : 'Deposit',
            statusText:
              depositState === 'done'
                ? 'Verified'
                : depositState === 'in_progress'
                ? 'Checking'
                : `₹${feeAmt} Due`,
            state: depositState,
          },
        ]
      : []),
    {
      id: 'nach',
      label: 'e-NACH',
      statusText:
        nachState === 'done'
          ? 'Active'
          : nachState === 'error'
          ? 'Re-auth'
          : nachState === 'in_progress'
          ? 'Pending Auth'
          : 'Pending',
      state: nachState,
    },
    {
      id: 'transfer',
      label: lang === 'hi' ? 'बैंक ट्रांसफर' : 'Bank Transfer',
      statusText:
        bankTransferState === 'done'
          ? 'Credited'
          : bankTransferState === 'in_progress'
          ? 'Ready'
          : 'Next',
      state: bankTransferState,
    },
  ];

  const doneCount = steps.filter((s) => s.state === 'done').length;
  const pct = Math.round((doneCount / steps.length) * 100);
  const nextStep = steps.find((s) => s.state !== 'done');

  const title =
    appConfig.readinessBarTitle?.trim() ||
    (lang === 'hi' ? 'लोन ट्रांसफर रेडीनेस स्टेटस' : 'Disbursal Readiness Summary');
  const subtitle =
    appConfig.readinessBarSubtitle?.trim() ||
    (lang === 'hi'
      ? 'जानें कि हर स्टेप कब पूरा होगा और पैसा बैंक खाते में कब आएगा।'
      : 'Simple checklist showing when and why your loan transfers to your bank.');
  const ruleNote =
    appConfig.readinessTransferRuleNote?.trim() ||
    (lang === 'hi'
      ? 'जैसे ही सभी जरूरी स्टेप्स Verified ✓ हो जाते हैं, पैसा आपके वेरिफाइड बैंक खाते में ट्रांसफर हो जाता है।'
      : 'Money transfers to your verified bank account as soon as all required steps show Verified ✓.');

  return (
    <motion.div
      key={`readiness-${app.id}`}
      initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="rounded-2xl border border-[#DFD2B5] dark:border-amber-700/50 bg-gradient-to-br from-[#FFFDF7] via-[#FAF4E4] to-[#F3E9D2]/65 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800/80 p-3.5 sm:p-4 space-y-3 shadow-2xs"
    >
      {/* Top Row: Title + Progress Pill */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
              {title}
            </h4>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
            {subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <motion.span
            key={`pill-${doneCount}-${pct}`}
            initial={prefersReducedMotion ? false : { scale: 0.92, opacity: 0.8 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            className={`px-2.5 py-1 rounded-full text-[10.5px] font-extrabold border inline-flex items-center gap-1.5 ${
              isDisbursed
                ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs shadow-emerald-600/25'
                : nextStep?.state === 'error'
                ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border-rose-300 dark:border-rose-700'
                : 'bg-white dark:bg-slate-950 text-slate-900 dark:text-amber-300 border-[#C8B282] dark:border-amber-700/60'
            }`}
          >
            {(isDisbursed || bankTransferState === 'in_progress') && !prefersReducedMotion && (
              <span className="relative flex h-2 w-2">
                <span
                  className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                    isDisbursed ? 'bg-emerald-200' : 'bg-amber-400'
                  }`}
                />
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    isDisbursed ? 'bg-white' : 'bg-amber-500'
                  }`}
                />
              </span>
            )}
            <span>
              {isDisbursed
                ? 'Disbursed ✓'
                : `${doneCount}/${steps.length} Done · ${pct}%`}
            </span>
          </motion.span>
        </div>
      </div>

      {/* Slim Animated Progress Track */}
      <div className="relative h-1.5 w-full rounded-full bg-[#E6DAC0] dark:bg-slate-700 overflow-hidden">
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-emerald-600 to-teal-500 relative overflow-hidden"
          initial={prefersReducedMotion ? false : { width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        >
          {pct > 0 && pct < 100 && !prefersReducedMotion && (
            <motion.div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-transparent via-white/45 to-transparent"
              animate={{ x: ['-100%', '200%'] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut', repeatDelay: 0.6 }}
            />
          )}
        </motion.div>
      </div>

      {/* 5-Step Checklist with Smooth Transitions & Live Pulse on Verified KYC / Bank Transfer */}
      <div
        className={`grid gap-2 ${
          steps.length === 5
            ? 'grid-cols-2 sm:grid-cols-5'
            : 'grid-cols-2 sm:grid-cols-4'
        }`}
      >
        {steps.map((st, idx) => {
          const pulseVerifiedKyc = st.id === 'kyc' && st.state === 'done';
          const pulseBankTransfer =
            st.id === 'transfer' && (st.state === 'done' || st.state === 'in_progress');
          const shouldPulse = (pulseVerifiedKyc || pulseBankTransfer) && !prefersReducedMotion;
          const isAmberPulse = st.id === 'transfer' && st.state === 'in_progress';

          return (
            <motion.div
              key={`${app.id}-${st.id}`}
              layout
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{
                duration: 0.32,
                delay: prefersReducedMotion ? 0 : idx * 0.055,
                ease: [0.22, 1, 0.36, 1],
              }}
              className={`relative p-2.5 rounded-xl border text-[11px] flex items-center gap-2 transition-colors duration-300 ${
                st.state === 'done'
                  ? pulseVerifiedKyc || pulseBankTransfer
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-600 text-emerald-950 dark:text-emerald-100 shadow-xs shadow-emerald-500/15'
                    : 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700/80 text-emerald-950 dark:text-emerald-200'
                  : st.state === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-200'
                  : st.state === 'in_progress'
                  ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-300 dark:border-amber-700/80 text-amber-950 dark:text-amber-200'
                  : 'bg-white/85 dark:bg-slate-950/40 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              {/* Soft Live Outer Glow for Verified KYC & Bank Transfer */}
              {shouldPulse && (
                <motion.span
                  aria-hidden="true"
                  className={`pointer-events-none absolute -inset-[1px] rounded-xl border ${
                    isAmberPulse
                      ? 'border-amber-400/70 dark:border-amber-400/50'
                      : 'border-emerald-400/70 dark:border-emerald-400/50'
                  }`}
                  animate={{ opacity: [0.25, 0.85, 0.25] }}
                  transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                />
              )}

              <div className="relative w-6 h-6 shrink-0 flex items-center justify-center">
                {shouldPulse && (
                  <motion.span
                    aria-hidden="true"
                    className={`absolute inset-0 rounded-full ${
                      isAmberPulse ? 'bg-amber-400' : 'bg-emerald-500'
                    }`}
                    initial={{ scale: 1, opacity: 0.48 }}
                    animate={{ scale: 1.75, opacity: 0 }}
                    transition={{
                      duration: 1.9,
                      repeat: Infinity,
                      ease: 'easeOut',
                      delay: st.id === 'transfer' ? 0.45 : 0,
                    }}
                  />
                )}
                <motion.div
                  key={`${st.id}-${st.state}`}
                  initial={prefersReducedMotion ? false : { scale: 0.72 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 460, damping: 20 }}
                  className={`relative w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black ${
                    st.state === 'done'
                      ? 'bg-emerald-600 text-white'
                      : st.state === 'error'
                      ? 'bg-rose-600 text-white'
                      : st.state === 'in_progress'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {st.state === 'done' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : st.state === 'error' ? (
                    <AlertCircle className="w-3.5 h-3.5" />
                  ) : st.state === 'in_progress' ? (
                    <Clock className="w-3.5 h-3.5" />
                  ) : (
                    idx + 1
                  )}
                </motion.div>
              </div>

              <div className="min-w-0 relative">
                <strong className="block font-extrabold leading-tight truncate">
                  {st.label}
                </strong>
                <span className="flex items-center gap-1 text-[10px] opacity-90 truncate">
                  {shouldPulse && (
                    <span
                      className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                        isAmberPulse ? 'bg-amber-500 animate-pulse' : 'bg-emerald-600 animate-pulse'
                      }`}
                    />
                  )}
                  <span className="truncate">{st.statusText}</span>
                </span>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Clear Bottom Line: When & Why Money Transfers + Next Step */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pt-1 text-[10.5px] text-slate-700 dark:text-slate-300 border-t border-[#E5D8B8] dark:border-slate-700/70">
        <span>{ruleNote}</span>
        {nextStep && !isDisbursed && (
          <motion.span
            key={`next-${nextStep.id}-${nextStep.statusText}`}
            initial={prefersReducedMotion ? false : { opacity: 0, x: 4 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.25 }}
            className="font-extrabold text-amber-900 dark:text-amber-300 inline-flex items-center gap-1 shrink-0"
          >
            <ArrowRight className="w-3 h-3" />
            <span>
              Next: {nextStep.label} ({nextStep.statusText})
            </span>
          </motion.span>
        )}
      </div>
    </motion.div>
  );
};
