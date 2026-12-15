import React, { useState, useEffect } from 'react';
import { Compass, CheckCircle2, FileText, ArrowRight } from 'lucide-react';
import { LoanType, WebsiteCmsConfig } from '../../types/loan';
import { DEFAULT_WEBSITE_CONFIG } from '../../data/appConfig';
import { getWebsiteConfig } from '../../utils/storage';
import { formatINR } from '../../utils/formatters';
import { isZeroProcessingFeeActive } from '../../utils/presentationFilter';

interface LoanFinderSectionProps {
  onApplyMatchedPlan: (loanType: LoanType, amount: number, tenureMonths: number) => void;
  embedded?: boolean;
}

type AmountTier = 'micro' | 'mid' | 'large' | 'enterprise';
type ProfileType = 'salaried' | 'self_employed' | 'business';
type TenureChoice = 12 | 36 | 60;

const AMOUNT_TIERS: { id: AmountTier; label: string; amount: number }[] = [
  { id: 'micro', label: '₹10K – ₹1 Lakh', amount: 50000 },
  { id: 'mid', label: '₹1L – ₹5 Lakhs', amount: 300000 },
  { id: 'large', label: '₹5L – ₹15 Lakhs', amount: 800000 },
  { id: 'enterprise', label: '₹15L – ₹1 Crore', amount: 2500000 },
];

const PROFILE_OPTIONS: { id: ProfileType; label: string }[] = [
  { id: 'salaried', label: 'Salaried Job' },
  { id: 'self_employed', label: 'Self-Employed / Freelance' },
  { id: 'business', label: 'Shop / Business Owner' },
];

const TENURE_OPTIONS: { value: TenureChoice; label: string }[] = [
  { value: 12, label: '6 – 12 Months' },
  { value: 36, label: '24 – 36 Months' },
  { value: 60, label: '48 – 60 Months' },
];

function calcMonthlyEmi(principal: number, annualRatePct: number, months: number): number {
  const r = annualRatePct / 12 / 100;
  if (r <= 0 || months <= 0) return Math.round(principal / Math.max(1, months));
  const factor = Math.pow(1 + r, months);
  return Math.round((principal * r * factor) / (factor - 1));
}

export const LoanFinderSection: React.FC<LoanFinderSectionProps> = ({
  onApplyMatchedPlan,
  embedded = false,
}) => {
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());
  const [amountTier, setAmountTier] = useState<AmountTier>('mid');
  const [profile, setProfile] = useState<ProfileType>('salaried');
  const [tenure, setTenure] = useState<TenureChoice>(36);

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  if (cms.showLoanFinderWidget === false) {
    return null;
  }

  const chosenAmount = AMOUNT_TIERS.find((t) => t.id === amountTier)?.amount || 300000;

  let recommendedLoanType: LoanType = 'Personal Loan';
  let estimatedRoi = Number(cms.kfsStandardRoi || 12.5);
  let speedText = '6 – 24 Hours Digital Approval';

  if (amountTier === 'micro') {
    recommendedLoanType = 'Instant Cash Loan';
    estimatedRoi = 15.5;
    speedText = '10 – 30 Mins Instant Disbursal';
  } else if (profile === 'business' || amountTier === 'enterprise') {
    recommendedLoanType = 'Business Loan';
    estimatedRoi = amountTier === 'enterprise' ? Number(cms.kfsPrimeRoi || 11.5) : 13.5;
    speedText = '24 – 48 Hours Business Desk Approval';
  } else {
    recommendedLoanType = 'Personal Loan';
    estimatedRoi = Number(cms.kfsPrimeRoi || 10.5);
    speedText = '4 – 24 Hours Direct Bank Payout';
  }

  const effectiveTenure = amountTier === 'micro' && tenure > 24 ? 12 : tenure;
  const approxEmi = calcMonthlyEmi(chosenAmount, estimatedRoi, effectiveTenure);

  const salariedDocsRaw =
    cms.loanFinderSalariedDocsText ??
    DEFAULT_WEBSITE_CONFIG.loanFinderSalariedDocsText ??
    'PAN Card | Aadhaar Card | 3 Months Salary Slips | 3 Months Bank Statement';
  const businessDocsRaw =
    cms.loanFinderBusinessDocsText ??
    DEFAULT_WEBSITE_CONFIG.loanFinderBusinessDocsText ??
    'PAN Card | Aadhaar Card | Udyam / GST Proof | 6 Months Bank Statement';

  const activeDocsList = (profile === 'business' ? businessDocsRaw : salariedDocsRaw)
    .split(/[|\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);

  const heading =
    (cms.loanFinderHeading ?? DEFAULT_WEBSITE_CONFIG.loanFinderHeading ?? '').trim() ||
    'Best Loan Finder & Document Checklist';
  const subheading =
    (cms.loanFinderSubheading ?? DEFAULT_WEBSITE_CONFIG.loanFinderSubheading ?? '').trim() ||
    'Select 3 quick details below to see your matched loan plan, monthly EMI & exact documents needed.';

  const content = (
    <div className="space-y-6">
      {!embedded && (
        <div className="max-w-2xl space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#082958] dark:text-amber-400">
            <Compass className="w-4 h-4 shrink-0" />
            <span>3-Step Guided Loan Match · Zero Guesswork</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight text-balance">
            {heading}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {subheading}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* 3-Question Selector Column */}
        <div className="lg:col-span-7 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
          <div className="space-y-2.5">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
              01. How much loan amount do you need?
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {AMOUNT_TIERS.map((tier) => {
                const active = amountTier === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => setAmountTier(tier.id)}
                    className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#082958] dark:bg-amber-400 text-white dark:text-slate-950 border-[#082958] dark:border-amber-400'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500'
                    }`}
                  >
                    {tier.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
              02. What is your work / income source?
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {PROFILE_OPTIONS.map((opt) => {
                const active = profile === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setProfile(opt.id)}
                    className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#082958] dark:bg-amber-400 text-white dark:text-slate-950 border-[#082958] dark:border-amber-400'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
              03. Preferred repayment duration?
            </span>
            <div className="grid grid-cols-3 gap-2">
              {TENURE_OPTIONS.map((opt) => {
                const active = tenure === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTenure(opt.value)}
                    className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#082958] dark:bg-amber-400 text-white dark:text-slate-950 border-[#082958] dark:border-amber-400'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Matched Recommendation + Document Checklist */}
        <div className="lg:col-span-5 bg-[#082958] dark:bg-slate-950 text-white rounded-xl border border-blue-900 dark:border-slate-800 p-5 sm:p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-amber-300 uppercase tracking-wider block">
                Recommended Banking Plan
              </span>
              <h3 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                {recommendedLoanType}
              </h3>
              <div className="flex flex-wrap items-center gap-2 text-xs text-blue-100 pt-0.5">
                <span>{speedText}</span>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-300 font-semibold">
                  {isZeroProcessingFeeActive(cms) ? '₹0 Processing Fee' : 'Low Processing Fee'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-white/10 border border-white/15">
              <div>
                <span className="text-[11px] text-blue-200 block">Selected Amount</span>
                <span className="text-base sm:text-lg font-black font-mono text-white tabular-nums">
                  {formatINR(chosenAmount)}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-blue-200 block">
                  Est. EMI ({effectiveTenure}m @ {estimatedRoi}%)
                </span>
                <span className="text-base sm:text-lg font-black font-mono text-amber-300 tabular-nums">
                  {formatINR(approxEmi)}/mo
                </span>
              </div>
            </div>

            {cms.loanFinderShowDocsChecklist !== false && activeDocsList.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-2 text-xs font-bold text-blue-100">
                  <FileText className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>Documents Required ({activeDocsList.length} Items):</span>
                </div>
                <ul className="space-y-1.5">
                  {activeDocsList.map((docItem, idx) => (
                    <li
                      key={`${docItem}-${idx}`}
                      className="flex items-start gap-2 text-xs text-blue-100"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0 mt-0.5" />
                      <span>{docItem}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-white/15 flex items-center justify-between gap-2 text-xs">
            <span className="text-blue-200">Ready with these documents?</span>
            <button
              type="button"
              onClick={() => onApplyMatchedPlan(recommendedLoanType, chosenAmount, effectiveTenure)}
              className="font-bold text-amber-300 hover:text-amber-200 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Select {recommendedLoanType}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <section
      id="best-loan-finder"
      className="py-12 sm:py-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 transition-colors"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">{content}</div>
    </section>
  );
};
