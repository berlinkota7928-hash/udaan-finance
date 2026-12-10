import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface AnimatedOtpBoxesProps {
  value: string;
  onChange: (nextOtp: string) => void;
  disabled?: boolean;
  isVerifying?: boolean;
  isSpinningSuccess?: boolean;
  hasError?: boolean;
  autoFocus?: boolean;
  onComplete?: (code: string) => void;
}

const OTP_LENGTH = 6;

export const AnimatedOtpBoxes: React.FC<AnimatedOtpBoxesProps> = ({
  value,
  onChange,
  disabled = false,
  isVerifying = false,
  isSpinningSuccess = false,
  hasError = false,
  autoFocus = true,
  onComplete,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [focusedIndex, setFocusedIndex] = useState<number>(0);
  const lastCompletedRef = useRef<string>('');

  const cleanValue = value.replace(/\D/g, '').slice(0, OTP_LENGTH);
  const digits = Array.from({ length: OTP_LENGTH }, (_, idx) => cleanValue[idx] || '');
  const isComplete = cleanValue.length === OTP_LENGTH;

  useEffect(() => {
    if (autoFocus && !disabled && !isSpinningSuccess) {
      const targetIdx = Math.min(cleanValue.length, OTP_LENGTH - 1);
      const timer = window.setTimeout(() => {
        inputRefs.current[targetIdx]?.focus();
      }, 120);
      return () => window.clearTimeout(timer);
    }
  }, [autoFocus, disabled, isSpinningSuccess]);

  useEffect(() => {
    if (cleanValue.length < OTP_LENGTH) {
      lastCompletedRef.current = '';
      return;
    }
    if (
      cleanValue.length === OTP_LENGTH &&
      !disabled &&
      !isSpinningSuccess &&
      !hasError &&
      onComplete &&
      lastCompletedRef.current !== cleanValue
    ) {
      lastCompletedRef.current = cleanValue;
      onComplete(cleanValue);
    }
  }, [cleanValue, disabled, isSpinningSuccess, hasError, onComplete]);

  const commitDigits = (nextArray: string[], nextFocusIdx: number) => {
    const joined = nextArray.join('').replace(/\D/g, '').slice(0, OTP_LENGTH);
    onChange(joined);
    const bounded = Math.max(0, Math.min(OTP_LENGTH - 1, nextFocusIdx));
    window.requestAnimationFrame(() => {
      inputRefs.current[bounded]?.focus();
      setFocusedIndex(bounded);
    });
  };

  const handleDigitChange = (idx: number, rawInput: string) => {
    const extracted = rawInput.replace(/\D/g, '');
    if (!extracted) {
      const next = [...digits];
      next[idx] = '';
      commitDigits(next, idx);
      return;
    }

    // Handle autofill / multi-digit paste inside onChange
    if (extracted.length > 1) {
      const pasted = extracted.slice(0, OTP_LENGTH);
      if (pasted.length === OTP_LENGTH) {
        onChange(pasted);
        window.requestAnimationFrame(() => {
          inputRefs.current[OTP_LENGTH - 1]?.focus();
          setFocusedIndex(OTP_LENGTH - 1);
        });
        return;
      }
      const next = [...digits];
      for (let offset = 0; offset < pasted.length && idx + offset < OTP_LENGTH; offset++) {
        next[idx + offset] = pasted[offset];
      }
      const nextFocus = Math.min(OTP_LENGTH - 1, idx + pasted.length);
      commitDigits(next, nextFocus);
      return;
    }

    const next = [...digits];
    next[idx] = extracted[0];
    // Compact gaps cleanly when typing sequentially
    const compact = next.join('').replace(/\D/g, '').slice(0, OTP_LENGTH);
    onChange(compact);
    const nextIdx = Math.min(OTP_LENGTH - 1, compact.length < OTP_LENGTH ? compact.length : idx + 1);
    window.requestAnimationFrame(() => {
      inputRefs.current[nextIdx]?.focus();
      setFocusedIndex(nextIdx);
    });
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const next = [...digits];
      if (next[idx]) {
        next[idx] = '';
        commitDigits(next, idx);
      } else if (idx > 0) {
        next[idx - 1] = '';
        commitDigits(next, idx - 1);
      }
      return;
    }

    if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      inputRefs.current[idx - 1]?.focus();
      setFocusedIndex(idx - 1);
      return;
    }

    if (e.key === 'ArrowRight' && idx < OTP_LENGTH - 1) {
      e.preventDefault();
      inputRefs.current[idx + 1]?.focus();
      setFocusedIndex(idx + 1);
    }
  };

  const handlePaste = (idx: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const pastedDigits = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pastedDigits) return;
    e.preventDefault();

    if (pastedDigits.length >= OTP_LENGTH || idx === 0) {
      onChange(pastedDigits.slice(0, OTP_LENGTH));
      const target = Math.min(OTP_LENGTH - 1, pastedDigits.length - 1);
      window.requestAnimationFrame(() => {
        inputRefs.current[target]?.focus();
        setFocusedIndex(target);
      });
      return;
    }

    const next = [...digits];
    for (let i = 0; i < pastedDigits.length && idx + i < OTP_LENGTH; i++) {
      next[idx + i] = pastedDigits[i];
    }
    commitDigits(next, Math.min(OTP_LENGTH - 1, idx + pastedDigits.length));
  };

  const activeCursorIdx = Math.min(cleanValue.length, OTP_LENGTH - 1);

  return (
    <div className="space-y-2.5">
      <div
        className="grid grid-cols-6 gap-2 sm:gap-2.5 [perspective:900px]"
        role="group"
        aria-label="6-digit Email OTP verification input"
      >
        {digits.map((digit, idx) => {
          const isFilled = Boolean(digit);
          const isActiveSlot = !isComplete && (focusedIndex === idx || activeCursorIdx === idx);
          const shouldSpinCelebrate = !prefersReducedMotion && isSpinningSuccess;
          const shouldWaitingPulse =
            !prefersReducedMotion &&
            !isComplete &&
            !isFilled &&
            !disabled &&
            !isVerifying &&
            !isSpinningSuccess;
          const shouldVerifyingPulse =
            !prefersReducedMotion && isVerifying && isComplete && !isSpinningSuccess;

          return (
            <motion.div
              key={idx}
              initial={false}
              animate={
                hasError
                  ? {
                      x: [0, -4, 4, -3, 3, 0],
                      y: 0,
                      scale: 1,
                      rotateY: 0,
                      opacity: 1,
                    }
                  : shouldSpinCelebrate
                  ? {
                      rotateY: [0, 360],
                      scale: [1, 1.15, 1],
                      y: [0, -8, 0],
                      opacity: 1,
                    }
                  : shouldVerifyingPulse
                  ? {
                      y: 0,
                      rotateY: 0,
                      scale: [1, 1.05, 1],
                      opacity: [1, 0.72, 1],
                    }
                  : shouldWaitingPulse
                  ? {
                      y: [0, -4, 0],
                      rotateY: 0,
                      scale: [1, 1.05, 1],
                      opacity: 1,
                    }
                  : isFilled
                  ? {
                      y: 0,
                      rotateY: 0,
                      scale: [1.12, 1],
                      opacity: 1,
                    }
                  : {
                      y: 0,
                      rotateY: 0,
                      scale: 1,
                      opacity: 1,
                    }
              }
              transition={
                hasError
                  ? { duration: 0.36 }
                  : shouldSpinCelebrate
                  ? {
                      duration: 0.56,
                      delay: idx * 0.065,
                      ease: [0.22, 1, 0.36, 1],
                    }
                  : shouldVerifyingPulse
                  ? {
                      duration: 0.9,
                      repeat: Infinity,
                      delay: idx * 0.09,
                      ease: 'easeInOut',
                    }
                  : shouldWaitingPulse
                  ? {
                      duration: 1.5,
                      repeat: Infinity,
                      repeatDelay: 0.12,
                      delay: idx * 0.13,
                      ease: 'easeInOut',
                    }
                  : { type: 'spring', stiffness: 460, damping: 26 }
              }
              className="relative"
            >
              {/* Emerald-gold shimmer halo during success box spin */}
              {shouldSpinCelebrate && (
                <motion.span
                  aria-hidden="true"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: [0.2, 0.95, 0.45], scale: [0.95, 1.08, 1.02] }}
                  transition={{ duration: 0.56, delay: idx * 0.065, ease: 'easeOut' }}
                  className="pointer-events-none absolute -inset-1 rounded-2xl bg-gradient-to-br from-emerald-400/75 via-amber-300/60 to-emerald-500/75 blur-[3px]"
                />
              )}

              {/* Outer pulsing halo glow while waiting for email code */}
              {shouldWaitingPulse && (
                <motion.span
                  aria-hidden="true"
                  animate={{
                    opacity: isActiveSlot ? [0.4, 0.95, 0.4] : [0.22, 0.68, 0.22],
                    scale: isActiveSlot ? [0.98, 1.06, 0.98] : [0.97, 1.04, 0.97],
                  }}
                  transition={{
                    duration: 1.5,
                    repeat: Infinity,
                    repeatDelay: 0.12,
                    delay: idx * 0.13,
                    ease: 'easeInOut',
                  }}
                  className="pointer-events-none absolute -inset-1 rounded-2xl bg-gradient-to-br from-amber-400/60 via-amber-300/30 to-[#0B1E3D]/40 dark:from-amber-400/55 dark:to-amber-300/20 blur-[3px]"
                />
              )}

              <input
                ref={(el) => {
                  inputRefs.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                maxLength={idx === 0 ? OTP_LENGTH : 2}
                disabled={disabled || isSpinningSuccess}
                value={digit}
                aria-label={`OTP digit ${idx + 1} of ${OTP_LENGTH}`}
                onFocus={(e) => {
                  setFocusedIndex(idx);
                  e.target.select();
                }}
                onChange={(e) => handleDigitChange(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                onPaste={(e) => handlePaste(idx, e)}
                className={`relative z-10 w-full h-14 sm:h-[60px] rounded-2xl text-center font-mono text-xl sm:text-2xl font-black tabular-nums transition-colors focus:outline-none disabled:opacity-90 ${
                  hasError
                    ? 'bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-500 text-rose-700 dark:text-rose-200'
                    : isSpinningSuccess
                    ? 'bg-emerald-500 text-white border-2 border-emerald-400 shadow-md shadow-emerald-500/25'
                    : isComplete
                    ? 'bg-emerald-50/85 dark:bg-emerald-950/35 border-2 border-emerald-500 dark:border-emerald-400 text-emerald-900 dark:text-emerald-100 shadow-xs'
                    : isFilled
                    ? 'bg-slate-50 dark:bg-slate-800 border-2 border-[#0B1E3D] dark:border-amber-400 text-slate-950 dark:text-white shadow-xs'
                    : isActiveSlot
                    ? 'bg-white/95 dark:bg-slate-900/95 border-2 border-[#0B1E3D] dark:border-amber-400 text-slate-950 dark:text-white shadow-sm'
                    : 'bg-white/90 dark:bg-slate-900/90 border-2 border-amber-300/80 dark:border-amber-500/45 text-slate-950 dark:text-white hover:border-amber-400 dark:hover:border-amber-400'
                }`}
              />

              {/* Subtle inner pulsing wash inside empty waiting boxes */}
              {shouldWaitingPulse && (
                <motion.span
                  aria-hidden="true"
                  animate={{
                    opacity: isActiveSlot ? [0.08, 0.26, 0.08] : [0.04, 0.18, 0.04],
                  }}
                  transition={{
                    duration: 1.5,
                    repeat: Infinity,
                    repeatDelay: 0.12,
                    delay: idx * 0.13,
                    ease: 'easeInOut',
                  }}
                  className="pointer-events-none absolute inset-[2px] z-20 rounded-[14px] bg-gradient-to-b from-amber-300/50 via-amber-200/20 to-transparent dark:from-amber-400/35 dark:via-amber-500/10 dark:to-transparent"
                />
              )}

              {/* Animated bottom cursor bar on the active empty digit box */}
              {!isFilled && !isComplete && isActiveSlot && !disabled && !isSpinningSuccess && (
                <motion.span
                  aria-hidden="true"
                  animate={prefersReducedMotion ? undefined : { opacity: [0.3, 1, 0.3], scaleX: [0.65, 1, 0.65] }}
                  transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
                  className="pointer-events-none absolute z-30 bottom-2.5 left-1/2 -translate-x-1/2 w-5 h-[2.5px] rounded-full bg-[#0B1E3D] dark:bg-amber-400"
                />
              )}
            </motion.div>
          );
        })}
      </div>

      {/* Clear real-time status caption explaining the animation state */}
      <div className="flex items-center justify-between gap-2 text-[11px] font-medium px-0.5">
        <span
          className={
            hasError
              ? 'text-rose-600 dark:text-rose-400'
              : isSpinningSuccess
              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
              : isVerifying
              ? 'text-amber-700 dark:text-amber-400 font-semibold'
              : isComplete
              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }
        >
          {hasError
            ? 'Code did not match — re-enter all 6 digits'
            : isSpinningSuccess
            ? 'OTP Verified! Completing secure sign in...'
            : isVerifying
            ? 'Verifying your 6-digit Email OTP...'
            : isComplete
            ? '6 digits entered — ready to verify'
            : `Waiting for 6-digit Email OTP (${cleanValue.length}/6 entered)`}
        </span>
        {cleanValue.length > 0 && !disabled && !isSpinningSuccess && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              inputRefs.current[0]?.focus();
              setFocusedIndex(0);
            }}
            className="text-slate-500 dark:text-slate-400 hover:text-[#0B1E3D] dark:hover:text-amber-400 font-semibold transition-colors"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
};
