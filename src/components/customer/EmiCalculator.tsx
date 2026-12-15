import React, { useState, useEffect } from 'react';
import { calculateEMI, formatINR } from '../../utils/formatters';
import { getWebsiteConfig } from '../../utils/storage';
import { DEFAULT_WEBSITE_CONFIG } from '../../data/appConfig';
import { WebsiteCmsConfig } from '../../types/loan';
import {
  isZeroProcessingFeeActive,
  shouldShowPartners,
} from '../../utils/presentationFilter';
import { PartnerLogo } from '../common/BankLogos';
import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';

interface EmiCalculatorProps {
  onProceedWithLoan: (amount: number, tenure: number) => void;
  embedded?: boolean;
}

export const EmiCalculator: React.FC<EmiCalculatorProps> = ({
  onProceedWithLoan,
  embedded = false,
}) => {
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());
  const [loanAmount, setLoanAmount] = useState<number>(1000000);
  const [interestRate, setInterestRate] = useState<number>(11.5);
  const [tenureMonths, setTenureMonths] = useState<number>(48);

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  const showPartners = shouldShowPartners(cms);
  const zeroFee = isZeroProcessingFeeActive(cms);

  const emi = calculateEMI(loanAmount, interestRate, tenureMonths);
  const totalAmount = emi * tenureMonths;
  const totalInterest = Math.max(0, totalAmount - loanAmount);

  // Comparison estimates
  const primeEstimate = calculateEMI(loanAmount, cms.kfsPrimeRoi || 10.5, tenureMonths);
  const standardEstimate = calculateEMI(loanAmount, cms.kfsStandardRoi || 12.5, tenureMonths);
  const inclusionEstimate = calculateEMI(
    loanAmount,
    cms.kfsInclusionRoi || 16.5,
    Math.min(36, tenureMonths)
  );

  const content = (
    <div className="space-y-8">
      {!embedded && (
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <span className="text-xs font-semibold text-[#082958] dark:text-amber-400 uppercase tracking-wider">
            Loan Planning Tool{zeroFee ? ' · ₹0 Processing Fee' : ''}
          </span>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            {showPartners
              ? 'Interactive Loan EMI & Partner Repayment Calculator'
              : 'Interactive Loan EMI & Repayment Calculator'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {showPartners
              ? 'Simulate your monthly installment and compare estimated EMIs across our authorized bank & NBFC desks.'
              : `Simulate your monthly installment, interest breakdown, and exact repayment schedule${zeroFee ? ' with Zero Processing Fee (₹0).' : '.'}`}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sliders Area (7 cols) */}
        <div className="lg:col-span-7 bg-slate-50 dark:bg-slate-950 p-5 sm:p-7 rounded-xl border border-slate-200 dark:border-slate-800 space-y-6">
          {/* Slider 1: Loan Amount */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-slate-700 dark:text-slate-200">Loan Amount</label>
              <div className="font-mono text-base font-bold text-[#082958] dark:text-white tabular-nums bg-white dark:bg-slate-800 px-3 py-1 rounded border border-slate-200 dark:border-slate-700">
                {formatINR(loanAmount)}
              </div>
            </div>
            <input
              type="range"
              min={50000}
              max={5000000}
              step={25000}
              value={loanAmount}
              onChange={(e) => setLoanAmount(Number(e.target.value))}
              className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-[#082958] dark:accent-amber-400"
            />
            <div className="flex justify-between text-[11px] text-slate-400 font-mono">
              <span>₹50,000</span>
              <span>₹25 Lakhs</span>
              <span>₹50 Lakhs</span>
            </div>
          </div>

          {/* Slider 2: Interest Rate */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-slate-700 dark:text-slate-200">Interest Rate (% p.a.)</label>
              <div className="font-mono text-base font-bold text-[#082958] dark:text-white tabular-nums bg-white dark:bg-slate-800 px-3 py-1 rounded border border-slate-200 dark:border-slate-700">
                {interestRate.toFixed(2)}%
              </div>
            </div>
            <input
              type="range"
              min={9.5}
              max={24.0}
              step={0.25}
              value={interestRate}
              onChange={(e) => setInterestRate(Number(e.target.value))}
              className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-[#082958] dark:accent-amber-400"
            />
            <div className="flex justify-between text-[11px] text-slate-400 font-mono">
              <span>9.5% (Prime)</span>
              <span>15.0%</span>
              <span>24.0% (Standard)</span>
            </div>
          </div>

          {/* Slider 3: Tenure Months */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-slate-700 dark:text-slate-200">Loan Tenure</label>
              <div className="font-mono text-base font-bold text-[#082958] dark:text-white tabular-nums bg-white dark:bg-slate-800 px-3 py-1 rounded border border-slate-200 dark:border-slate-700">
                {tenureMonths} Months ({(tenureMonths / 12).toFixed(1)} Yrs)
              </div>
            </div>
            <input
              type="range"
              min={12}
              max={84}
              step={6}
              value={tenureMonths}
              onChange={(e) => setTenureMonths(Number(e.target.value))}
              className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-[#082958] dark:accent-amber-400"
            />
            <div className="flex justify-between text-[11px] text-slate-400 font-mono">
              <span>1 Year (12 Mo)</span>
              <span>4 Years (48 Mo)</span>
              <span>7 Years (84 Mo)</span>
            </div>
          </div>

          {/* Quick Presets */}
          <div className="pt-2 flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Quick Presets:</span>
            <button
              onClick={() => { setLoanAmount(500000); setTenureMonths(36); setInterestRate(11.25); }}
              className="min-h-[38px] text-xs bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors"
            >
              ₹5L / 3 Yrs (Personal)
            </button>
            <button
              onClick={() => { setLoanAmount(1500000); setTenureMonths(48); setInterestRate(10.75); }}
              className="min-h-[38px] text-xs bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors"
            >
              {showPartners ? '₹15L / 4 Yrs (Aditya Birla)' : '₹15L / 4 Yrs (Prime Salaried)'}
            </button>
            <button
              onClick={() => { setLoanAmount(3000000); setTenureMonths(60); setInterestRate(11.0); }}
              className="min-h-[38px] text-xs bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors"
            >
              {showPartners ? '₹30L / 5 Yrs (Axis SME)' : '₹30L / 5 Yrs (Business Growth)'}
            </button>
          </div>
        </div>

        {/* Result Card (5 cols) */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white p-5 sm:p-7 rounded-xl space-y-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">
                Estimated Monthly EMI
              </span>
              <div className="text-3xl sm:text-4xl font-black font-mono text-[#082958] dark:text-white tabular-nums tracking-tight">
                {formatINR(emi)}
                <span className="text-sm font-normal text-slate-500 dark:text-slate-400 font-sans ml-2">/ month</span>
              </div>
            </div>
            {zeroFee && (
              <span className="px-2.5 py-1 rounded-md bg-emerald-600 text-white text-[10px] font-bold shrink-0 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />
                <span>₹0 Processing Fee</span>
              </span>
            )}
          </div>

          {/* Breakdown */}
          <div className="grid grid-cols-2 gap-4 py-4 border-y border-slate-200 dark:border-slate-800 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400 block text-[11px] font-semibold">Principal Amount</span>
              <span className="text-base font-bold font-mono text-slate-950 dark:text-white tabular-nums">
                {formatINR(loanAmount)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block text-[11px] font-semibold">Total Interest</span>
              <span className="text-base font-bold font-mono text-slate-900 dark:text-amber-400 tabular-nums">
                {formatINR(totalInterest)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block text-[11px] font-semibold">Total Repayable</span>
              <span className="text-base font-bold font-mono text-slate-950 dark:text-white tabular-nums">
                {formatINR(totalAmount)}
              </span>
            </div>
            {zeroFee && (
              <div>
                <span className="text-emerald-800 dark:text-emerald-400 block text-[11px] font-semibold">Processing Fee</span>
                <span className="text-base font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                  ₹0 (Zero Fee)
                </span>
              </div>
            )}
          </div>

          {/* Benchmark Table */}
          <div className="space-y-2 text-xs">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
              {showPartners ? 'Partner Desk Rate Comparison' : 'Credit Slab EMI Comparison'}
            </span>
            <div className="space-y-2">
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700">
                <div className="flex items-center gap-2">
                  {showPartners && <PartnerLogo partner="Axis Bank" size="sm" variant="icon" />}
                  <div>
                    <span className="text-slate-900 dark:text-slate-200 font-semibold block">
                      {showPartners ? 'Axis Bank' : 'Prime Credit Tier (720+ CIBIL)'}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                      {(cms.kfsPrimeRoi || 10.5).toFixed(2)}% p.a.{zeroFee ? ' · ₹0 Proc. Fee' : ''}
                    </span>
                  </div>
                </div>
                <span className="font-mono font-bold text-slate-950 dark:text-white tabular-nums text-sm">
                  {formatINR(primeEstimate)}/mo
                </span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700">
                <div className="flex items-center gap-2">
                  {showPartners && <PartnerLogo partner="Aditya Birla Capital" size="sm" variant="icon" />}
                  <div>
                    <span className="text-slate-900 dark:text-slate-200 font-semibold block">
                      {showPartners ? 'Aditya Birla Capital' : 'Standard Tier (625+ CIBIL)'}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                      {(cms.kfsStandardRoi || 12.5).toFixed(2)}% p.a.{zeroFee ? ' · ₹0 Proc. Fee' : ''}
                    </span>
                  </div>
                </div>
                <span className="font-mono font-bold text-slate-950 dark:text-white tabular-nums text-sm">
                  {formatINR(standardEstimate)}/mo
                </span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700">
                <div className="flex items-center gap-2">
                  {showPartners && <PartnerLogo partner="Si Creva Capital" size="sm" variant="icon" />}
                  <div>
                    <span className="text-slate-900 dark:text-slate-200 font-semibold block">
                      {showPartners ? 'Si Creva / Home Credit / TVS' : '500+ CIBIL Inclusion Tier'}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                      {(cms.kfsInclusionRoi || 16.5).toFixed(2)}% p.a. (Fast 2–12h)
                    </span>
                  </div>
                </div>
                <span className="font-mono font-bold text-slate-950 dark:text-white tabular-nums text-sm">
                  {formatINR(inclusionEstimate)}/mo
                </span>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Satisfied with this EMI?</span>
            <button
              type="button"
              onClick={() => onProceedWithLoan(loanAmount, tenureMonths)}
              className="font-bold text-[#082958] dark:text-amber-300 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Proceed with {formatINR(loanAmount)}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Admin-Controlled Side-by-Side EMI & Plan Comparison Table (Informational Bank Rate Table) */}
      {cms.showEmiComparisonMatrix !== false && (() => {
        const activeRows = (
          cms.emiComparisonRows && cms.emiComparisonRows.length > 0
            ? cms.emiComparisonRows
            : DEFAULT_WEBSITE_CONFIG.emiComparisonRows || []
        ).filter((row) => row.isEnabled !== false);
        if (activeRows.length === 0) return null;

        return (
          <div className="bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                  {cms.emiComparisonHeading ||
                    DEFAULT_WEBSITE_CONFIG.emiComparisonHeading ||
                    'Side-by-Side Monthly EMI & Plan Comparison'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {cms.emiComparisonSubheading ||
                    DEFAULT_WEBSITE_CONFIG.emiComparisonSubheading ||
                    'Live breakdown based on your selected loan amount and tenure'}
                  {' · '}
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                    {formatINR(loanAmount)} / {tenureMonths} Mo
                  </span>
                </p>
              </div>
            </div>

            <div className="overflow-x-auto -mx-2 px-2">
              <table className="w-full min-w-[600px] text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-3 font-bold">Loan Tier &amp; Eligibility</th>
                    <th className="py-2.5 px-3 font-bold">Interest Rate</th>
                    <th className="py-2.5 px-3 font-bold">Monthly EMI</th>
                    <th className="py-2.5 px-3 font-bold">Total Interest</th>
                    <th className="py-2.5 px-3 font-bold">Processing Fee</th>
                    <th className="py-2.5 pl-3 text-right font-bold">Decision TAT</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {activeRows.map((row) => {
                    const rowEmi = calculateEMI(loanAmount, row.annualRoiPct || 12, tenureMonths);
                    const rowTotalInt = Math.max(0, rowEmi * tenureMonths - loanAmount);
                    const feeLabel = zeroFee ? '₹0 (Zero Fee)' : row.processingFeeText;
                    return (
                      <tr
                        key={row.id}
                        className={
                          row.isRecommended
                            ? 'bg-blue-50/60 dark:bg-amber-950/20'
                            : 'hover:bg-white dark:hover:bg-slate-800/50 transition-colors'
                        }
                      >
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <strong className="text-slate-900 dark:text-white font-extrabold">
                              {row.tierLabel}
                            </strong>
                            {row.isRecommended && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#082958] dark:text-amber-300">
                                <Sparkles className="w-3 h-3" />
                                Lowest Cost
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                            {row.cibilRange}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap">
                          {Number(row.annualRoiPct).toFixed(2)}% p.a.
                        </td>
                        <td className="py-3 px-3 font-mono font-black text-sm text-[#082958] dark:text-amber-300 tabular-nums whitespace-nowrap">
                          {formatINR(rowEmi)}/mo
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                          {formatINR(rowTotalInt)}
                        </td>
                        <td className="py-3 px-3 font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {feeLabel}
                        </td>
                        <td className="py-3 pl-3 text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {row.approvalSpeed}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <section className="py-16 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">{content}</div>
    </section>
  );
};
