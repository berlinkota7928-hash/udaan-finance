import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Wallet,
  CreditCard,
  Building2,
  Car,
  HeartPulse,
  Accessibility,
  Plane,
  GraduationCap,
  ShoppingBag,
  Home,
} from 'lucide-react';

interface OnboardingWelcomeScreenProps {
  onGetStarted: () => void;
  onTrackStatus?: () => void;
  onCheckCreditLimit?: () => void;
  onBrowseWebsite?: () => void;
  showCreditLimitAction?: boolean;
}

const ROTATING_FINTECH_FEATURES = [
  { icon: Wallet, label: 'Instant Cash Loan', subtitle: '₹10K – ₹1L in 10 Min', color: 'from-amber-500 to-yellow-500' },
  { icon: CreditCard, label: 'Credit Card & Limits', subtitle: 'Lifetime Free Rewards', color: 'from-blue-600 to-sky-500' },
  { icon: Building2, label: 'Personal & Business', subtitle: 'Up to ₹1 Crore Financing', color: 'from-emerald-600 to-teal-600' },
  { icon: Car, label: 'Car & Two-Wheeler', subtitle: 'Lowest ROI Starting @ 9.9%', color: 'from-purple-600 to-indigo-600' },
  { icon: HeartPulse, label: 'Medical Emergency', subtitle: 'Instant Hospital Bills Credit', color: 'from-rose-600 to-pink-600' },
  { icon: Accessibility, label: 'Wheelchair & Assistive', subtitle: 'Special Care Equipment Loan', color: 'from-cyan-600 to-blue-600' },
  { icon: Plane, label: 'Travel & Holiday Pay', subtitle: 'Book Now, Easy EMIs Later', color: 'from-orange-500 to-amber-600' },
  { icon: GraduationCap, label: 'Higher Education Fee', subtitle: 'Tuition Fee Financing', color: 'from-violet-600 to-purple-600' },
  { icon: ShoppingBag, label: 'Pay Later & Shopping', subtitle: '0% Interest EMI Offers', color: 'from-emerald-500 to-green-600' },
  { icon: Home, label: 'Home & Property Loan', subtitle: 'LAP & Renovation Advance', color: 'from-blue-700 to-indigo-800' },
];

const FLOATING_WATERMARKS = [
  { text: '₹0 Processing Fee', top: '38%', delay: 0 },
  { text: '500+ CIBIL Accepted', top: '52%', delay: 1.8 },
  { text: 'Instant Bank Transfer', top: '64%', delay: 0.9 },
  { text: '100% Secure & Paperless', top: '72%', delay: 2.5 },
];

export const OnboardingWelcomeScreen: React.FC<OnboardingWelcomeScreenProps> = ({
  onGetStarted,
  onCheckCreditLimit,
  onBrowseWebsite,
  showCreditLimitAction = true,
}) => {
  const [featureIdx, setFeatureIdx] = useState<number>(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setFeatureIdx((prev) => (prev + 1) % ROTATING_FINTECH_FEATURES.length);
    }, 2400);
    return () => window.clearInterval(timer);
  }, []);

  const activeFeature = ROTATING_FINTECH_FEATURES[featureIdx] || ROTATING_FINTECH_FEATURES[0];
  const ActiveIconComp = activeFeature.icon;

  return (
    <main className="fixed inset-0 z-50 flex min-h-[100svh] w-full flex-col justify-between overflow-hidden bg-gradient-to-br from-white via-[#eef6ff] to-[#c9e4ff] px-5 py-6 text-[#082958] select-none">
      {/* Top navy-and-gold corner sweep */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 h-44 w-full overflow-hidden z-10"
      >
        <div className="absolute -left-[12%] -top-28 h-52 w-[125%] -rotate-[13deg] rounded-[50%] bg-[#082958]" />
        <div className="absolute -left-[12%] -top-[106px] h-52 w-[125%] -rotate-[13deg] rounded-[50%] border-b-[5px] border-[#eab52d]" />
      </div>

      {/* Soft blue lower waves */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 h-[38%] w-full overflow-hidden z-10"
      >
        <div className="absolute -bottom-36 -left-[18%] h-64 w-[140%] rotate-[-9deg] rounded-[50%] bg-[#d9edff]/80" />
        <div className="absolute -bottom-44 -left-[18%] h-64 w-[140%] rotate-[-9deg] rounded-[50%] border-t-[4px] border-[#eab52d]" />
      </div>

      {/* Animated Floating Watermark Badges from All Sides */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none z-15">
        {FLOATING_WATERMARKS.map((wm, idx) => (
          <motion.div
            key={idx}
            initial={{ x: idx % 2 === 0 ? '-100vw' : '100vw', opacity: 0 }}
            animate={{ x: idx % 2 === 0 ? '100vw' : '-100vw', opacity: [0, 0.28, 0.28, 0] }}
            transition={{
              duration: 9 + idx * 2.2,
              repeat: Infinity,
              delay: wm.delay,
              ease: 'linear',
            }}
            style={{ top: wm.top }}
            className="absolute whitespace-nowrap px-3.5 py-1 rounded-full bg-[#082958]/10 border border-[#eab52d]/40 text-[#082958] font-mono font-bold text-xs tracking-widest backdrop-blur-xs shadow-2xs"
          >
            {wm.text} ★ UDAAN FINANCE
          </motion.div>
        ))}
      </div>

      {/* Center Content Section */}
      <section className="relative z-20 mx-auto flex w-full max-w-[480px] flex-col items-center text-center my-auto pt-2">
        {/* Native Vector Emblem & Italic Typography Brand Lockup */}
        <div className="flex w-full items-center justify-center gap-2.5">
          <svg
            viewBox="0 0 88 84"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-label="Udaan Finance logo emblem"
            className="w-[96px] h-[90px] shrink-0 sm:w-[112px] sm:h-[104px] drop-shadow-sm"
          >
            <path
              d="M21 24H37.5L31.2 57.5C29.6 66.2 33.4 71.5 42.2 71.5C45.6 71.5 49.2 70.6 52.2 68.8C47.5 74.6 40.2 78.2 31.8 78.2C20.2 78.2 14.5 70.2 16.9 57.2L21 24Z"
              fill="#082958"
            />
            <path
              d="M12.5 55.8C13.6 71.2 26.2 79.4 40.8 74.6C53.6 70.4 62.6 54.4 67.8 33.4L62.6 31.4C56.2 50.8 47.6 63.2 36.8 66.2C26.4 69.0 17.4 64.6 12.5 55.8Z"
              fill="#F59E0B"
            />
            <path
              d="M17.2 54.5C22.4 61.8 32.0 63.4 41.4 58.6C50.2 54.2 57.2 42.4 61.8 29.2L58.4 28.4C53.4 41.2 46.6 51.4 38.8 55.4C31.0 59.4 22.8 59.0 17.2 54.5Z"
              fill="#FBBF24"
            />
            <path
              d="M44.2 29.5C50.4 25.0 54.8 22.2 57.4 19.8C52.6 14.8 46.8 9.2 41.6 4.8C46.8 6.8 52.8 11.4 56.6 15.2C54.6 11.8 52.4 8.8 49.8 6.2C54.4 8.6 58.8 12.2 61.8 15.6C63.6 14.2 65.8 13.6 68.0 14.2C69.8 14.7 71.2 15.8 74.6 16.0C71.8 17.4 70.0 18.2 69.4 19.6C68.4 22.2 66.0 24.4 62.2 25.8C57.0 27.6 50.8 28.4 44.2 29.5Z"
              fill="#F59E0B"
            />
          </svg>

          <div className="min-w-0 text-left">
            <div className="whitespace-nowrap text-[clamp(1.75rem,7vw,2.65rem)] font-extrabold italic leading-none tracking-[-0.05em]">
              <span className="text-[#082958]">Udaan</span>
              <span className="text-[#F59E0B]">Finance</span>
              <sup className="ml-1 align-top text-[0.28em] font-bold not-italic text-[#082958]">
                ®
              </sup>
            </div>
            <p className="mt-2 whitespace-nowrap text-[clamp(0.68rem,2.7vw,0.95rem)] font-semibold italic text-[#082958]">
              Loans for a Better Tomorrow
            </p>
            <div className="mt-2 h-[2px] w-full bg-[#F59E0B]" />
          </div>
        </div>

        {/* Services */}
        <p className="mt-6 flex w-full items-center justify-center gap-2 whitespace-nowrap text-[clamp(0.82rem,3.2vw,1.1rem)] font-semibold sm:gap-4">
          <span>Loan</span>
          <span className="text-[#e8ad17]">•</span>
          <span>Credit Card</span>
          <span className="text-[#e8ad17]">•</span>
          <span>Pay Later</span>
        </p>

        {/* Animated Feature Icon Carousel Card */}
        <div className="mt-5 h-30 w-full max-w-[260px] flex flex-col items-center justify-center relative">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeFeature.label}
              initial={{ opacity: 0, scale: 0.85, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: -10 }}
              transition={{ duration: 0.32, ease: 'easeOut' }}
              className="flex items-center gap-3 p-3.5 rounded-2xl bg-white/90 backdrop-blur-md border border-[#082958]/15 shadow-lg w-full text-left"
            >
              <div className={`w-11 h-11 rounded-xl bg-gradient-to-tr ${activeFeature.color} text-white flex items-center justify-center shrink-0 shadow-md`}>
                <ActiveIconComp className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <strong className="text-xs font-black text-[#082958] block truncate">
                  {activeFeature.label}
                </strong>
                <span className="text-[11px] text-[#e8a900] font-bold block truncate">
                  {activeFeature.subtitle}
                </span>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

      {/* Bottom Pinned Action Area */}
      <div className="relative z-20 mx-auto w-full max-w-[480px] pb-5 pt-2 space-y-2.5">
        <button
          type="button"
          onClick={onGetStarted}
          className="flex min-h-[60px] w-full items-center justify-center gap-4 rounded-full border-[2px] border-[#eab52d] bg-[#082958] px-7 py-3.5 text-xl font-bold text-white shadow-[0_10px_22px_rgba(8,41,88,0.28)] transition hover:bg-[#103b73] active:scale-[0.98] focus:outline-none sm:text-2xl"
        >
          <span>Get Started</span>
          <span aria-hidden="true" className="text-2xl leading-none">
            →
          </span>
        </button>

        <div className="flex items-center justify-center gap-2.5">
          {showCreditLimitAction && onCheckCreditLimit && (
            <button
              type="button"
              onClick={onCheckCreditLimit}
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-full bg-gradient-to-r from-[#C8FB3A] via-[#94E218] to-[#65C70A] hover:brightness-105 text-[#112B04] font-black text-xs sm:text-sm border border-[#7ED312] shadow-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.98]"
            >
              <CreditCard className="w-4 h-4 shrink-0" />
              <span>Check Credit Limit</span>
            </button>
          )}
          {onBrowseWebsite && (
            <button
              type="button"
              onClick={onBrowseWebsite}
              className="min-h-[46px] px-4 py-2.5 rounded-full bg-white/90 hover:bg-white text-[#082958] font-bold text-xs sm:text-sm border border-[#082958]/20 shadow-2xs transition-colors"
            >
              Explore Website
            </button>
          )}
        </div>
      </div>
    </main>
  );
};
