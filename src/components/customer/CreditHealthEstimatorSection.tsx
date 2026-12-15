import React, { useState, useEffect } from 'react';
import { ShieldCheck, ArrowRight, PhoneCall, Gauge } from 'lucide-react';
import { LoanType, WebsiteCmsConfig } from '../../types/loan';
import { DEFAULT_WEBSITE_CONFIG } from '../../data/appConfig';
import { getWebsiteConfig } from '../../utils/storage';
import { formatINR } from '../../utils/formatters';
import { isZeroProcessingFeeActive } from '../../utils/presentationFilter';

interface CreditHealthEstimatorSectionProps {
  onApplyEstimatedLoan: (loanType: LoanType, amount: number) => void;
  embedded?: boolean;
}

type EmploymentInput = 'salaried' | 'self_employed' | 'business';
type TrackRecordInput = 'clean' | 'minor_delays' | 'new_to_credit';

export const CreditHealthEstimatorSection: React.FC<CreditHealthEstimatorSectionProps> = ({
  onApplyEstimatedLoan,
  embedded = false,
}) => {
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());
  const [monthlyIncome, setMonthlyIncome] = useState<number>(45000);
  const [existingEmis, setExistingEmis] = useState<number>(5000);
  const [employment, setEmployment] = useState<EmploymentInput>('salaried');
  const [trackRecord, setTrackRecord] = useState<TrackRecordInput>('clean');

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  if (cms.showCreditHealthEstimator === false) {
    return null;
  }

  const maxFoirPct = Math.min(75, Math.max(30, Number(cms.creditHealthMaxFoirPct ?? 55)));
  const salariedMult = Math.min(36, Math.max(6, Number(cms.creditHealthSalariedMultiplier ?? 18)));
  const businessMult = Math.min(36, Math.max(6, Number(cms.creditHealthBusinessMultiplier ?? 14)));

  const safeMonthlyObligationCap = Math.round((monthlyIncome * maxFoirPct) / 100);
  const availableEmiCapacity = Math.max(1500, safeMonthlyObligationCap - existingEmis);
  const foirRatioPct = Math.min(100, Math.round((existingEmis / Math.max(1, monthlyIncome)) * 100));

  const baseMult = employment === 'salaried' ? salariedMult : businessMult;
  const trackFactor = trackRecord === 'clean' ? 1 : trackRecord === 'new_to_credit' ? 0.72 : 0.55;
  const foirPenalty = foirRatioPct > 45 ? 0.65 : foirRatioPct > 30 ? 0.85 : 1;

  const rawLimit = monthlyIncome * baseMult * trackFactor * foirPenalty;
  const maxEligibleLoan = Math.min(
    employment === 'business' ? 5000000 : 2500000,
    Math.max(25000, Math.round(rawLimit / 25000) * 25000)
  );

  const healthBand =
    trackRecord === 'clean' && foirRatioPct <= 35
      ? {
          title: 'Strong Credit Health (720+ Band)',
          tone: 'text-emerald-700 dark:text-emerald-400',
          desc: 'Low existing EMI burden and clean repayment profile qualify you for lowest interest slabs.',
          suggestedProduct: (employment === 'business' ? 'Business Loan' : 'Personal Loan') as LoanType,
        }
      : trackRecord === 'new_to_credit' || foirRatioPct <= 50
      ? {
          title: 'Moderate / Thin-File Band (625–719 Band)',
          tone: 'text-amber-700 dark:text-amber-400',
          desc: 'Eligible for flexible NBFC & salaried underwriting with single-desk verification.',
          suggestedProduct: (employment === 'business' ? 'Business Loan' : 'Personal Loan') as LoanType,
        }
      : {
          title: '500+ CIBIL Inclusion Eligible Band',
          tone: 'text-[#082958] dark:text-sky-300',
          desc: 'Higher active EMIs or past delays — our dedicated 500+ CIBIL inclusion desk structures starter or consolidation limits.',
          suggestedProduct: 'Instant Cash Loan' as LoanType,
        };

  const heading =
    (cms.creditHealthHeading ?? DEFAULT_WEBSITE_CONFIG.creditHealthHeading ?? '').trim() ||
    '10-Second Credit Health & Loan Power Check';
  const subheading =
    (cms.creditHealthSubheading ?? DEFAULT_WEBSITE_CONFIG.creditHealthSubheading ?? '').trim() ||
    'Check your safe EMI capacity, estimated credit health band & max loan eligibility — zero CIBIL score impact.';

  const content = (
    <div className="space-y-6">
      {!embedded && (
        <div className="max-w-2xl space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#082958] dark:text-amber-400">
            <Gauge className="w-4 h-4 shrink-0" />
            <span>Zero CIBIL Impact · Soft Eligibility &amp; FOIR Check</span>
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
        {/* Left Inputs */}
        <div className="lg:col-span-6 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="health-income" className="font-bold text-slate-700 dark:text-slate-200">
                Monthly Net Income / Profit
              </label>
              <span className="font-mono font-black text-base text-[#082958] dark:text-amber-400 tabular-nums">
                {formatINR(monthlyIncome)}/mo
              </span>
            </div>
            <input
              id="health-income"
              type="range"
              min={15000}
              max={300000}
              step={5000}
              value={monthlyIncome}
              onChange={(e) => {
                const next = Number(e.target.value);
                setMonthlyIncome(next);
                if (existingEmis > next) setExistingEmis(Math.round(next * 0.5));
              }}
              className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-lg appearance-none cursor-pointer accent-[#082958] dark:accent-amber-400"
            />
            <div className="flex justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              <span>₹15,000</span>
              <span>₹1,50,000</span>
              <span>₹3,00,000</span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="health-emis" className="font-bold text-slate-700 dark:text-slate-200">
                Current Running Monthly EMIs
              </label>
              <span className="font-mono font-black text-base text-slate-900 dark:text-white tabular-nums">
                {formatINR(existingEmis)}/mo
              </span>
            </div>
            <input
              id="health-emis"
              type="range"
              min={0}
              max={Math.max(10000, Math.round(monthlyIncome * 0.8))}
              step={1000}
              value={existingEmis}
              onChange={(e) => setExistingEmis(Number(e.target.value))}
              className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-lg appearance-none cursor-pointer accent-[#082958] dark:accent-amber-400"
            />
            <div className="flex justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              <span>₹0 (No EMI)</span>
              <span>Current Burden: {foirRatioPct}% of income</span>
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 block">
              Employment / Income Type
            </span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'salaried', label: 'Salaried' },
                { id: 'self_employed', label: 'Self-Employed' },
                { id: 'business', label: 'Business / MSME' },
              ].map((opt) => {
                const active = employment === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEmployment(opt.id as EmploymentInput)}
                    className={`min-h-[40px] px-2.5 py-2 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#082958] dark:bg-amber-400 text-white dark:text-slate-950 border-[#082958] dark:border-amber-400'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 block">
              Past Repayment Track Record
            </span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'clean', label: 'All Paid On Time' },
                { id: 'new_to_credit', label: 'First Loan / New' },
                { id: 'minor_delays', label: '1–2 Past Delays' },
              ].map((opt) => {
                const active = trackRecord === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTrackRecord(opt.id as TrackRecordInput)}
                    className={`min-h-[40px] px-2.5 py-2 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#082958] dark:bg-amber-400 text-white dark:text-slate-950 border-[#082958] dark:border-amber-400'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Live Output */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="space-y-0.5">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
                  Estimated Credit Health Band
                </span>
                <h3 className={`text-base sm:text-lg font-black ${healthBand.tone}`}>
                  {healthBand.title}
                </h3>
              </div>
              <ShieldCheck className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
                  Max Estimated Loan Limit
                </span>
                <span className="text-2xl sm:text-3xl font-black font-mono text-[#082958] dark:text-amber-400 tabular-nums mt-1 block">
                  {formatINR(maxEligibleLoan)}
                </span>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block">
                  Safe Monthly EMI Capacity
                </span>
                <span className="text-2xl sm:text-3xl font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums mt-1 block">
                  {formatINR(availableEmiCapacity)}
                  <span className="text-xs font-sans font-semibold text-slate-500 dark:text-slate-400">
                    /mo
                  </span>
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {healthBand.desc}
            </p>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400 pt-1">
              <span>
                Best Match: <strong className="text-slate-900 dark:text-white">{healthBand.suggestedProduct}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>FOIR Cap: {maxFoirPct}%</span>
              <span aria-hidden="true">·</span>
              <span>
                {isZeroProcessingFeeActive(cms) ? '₹0 Processing Fee' : 'Transparent KFS Terms'}
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('udaan_open_quick_callback'))}
              className="text-slate-600 dark:text-slate-400 hover:text-[#082958] dark:hover:text-amber-300 font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <PhoneCall className="w-3.5 h-3.5 shrink-0" />
              <span>Need help? Request Free Call</span>
            </button>
            <button
              type="button"
              onClick={() => onApplyEstimatedLoan(healthBand.suggestedProduct, maxEligibleLoan)}
              className="font-bold text-[#082958] dark:text-amber-300 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Use {formatINR(maxEligibleLoan)} limit</span>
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
      id="credit-health-check"
      className="py-12 sm:py-16 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 transition-colors"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">{content}</div>
    </section>
  );
};
