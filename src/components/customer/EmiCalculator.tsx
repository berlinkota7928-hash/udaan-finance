import React, { useState, useEffect } from 'react';
import { calculateEMI, formatINR } from '../../utils/formatters';
import { getWebsiteConfig } from '../../utils/storage';
import { WebsiteCmsConfig } from '../../types/loan';
import {
  isZeroProcessingFeeActive,
  shouldShowPartners,
} from '../../utils/presentationFilter';
import { PartnerLogo } from '../common/BankLogos';
import { ArrowRight, CheckCircle2 } from 'lucide-react';

interface EmiCalculatorProps {
  onProceedWithLoan: (amount: number, tenure: number) => void;
}

export const EmiCalculator: React.FC<EmiCalculatorProps> = ({ onProceedWithLoan }) => {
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

  return (
    <section className="py-16 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        {/* Section Title */}
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 uppercase tracking-wider">
            Loan Planning Tool{zeroFee ? ' · ₹0 Processing Fee' : ''}
          </span>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            {showPartners
              ? 'Interactive Loan EMI & Partner Repayment Calculator'
              : 'Interactive Loan EMI & Repayment Calculator'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {showPartners
              ? 'Simulate your monthly installment and compare estimated EMIs across Axis Bank, Aditya Birla, Bajaj Finserv, Muthoot Finance, Piramal & Si Creva NBFC.'
              : `Simulate your monthly installment, interest breakdown, and exact repayment schedule${zeroFee ? ' with Zero Processing Fee (₹0).' : '.'}`}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Sliders Area (7 cols) */}
          <div className="lg:col-span-7 bg-slate-50 dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-7">
            {/* Slider 1: Loan Amount */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-sm font-semibold text-slate-700 dark:text-slate-200">Loan Amount</label>
                <div className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums bg-white dark:bg-slate-800 px-3 py-1 rounded border border-slate-200 dark:border-slate-700 shadow-2xs">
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
                className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-slate-900 dark:accent-amber-400"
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
                <div className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums bg-white dark:bg-slate-800 px-3 py-1 rounded border border-slate-200 dark:border-slate-700 shadow-2xs">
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
                className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-slate-900 dark:accent-amber-400"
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
                <div className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums bg-white dark:bg-slate-800 px-3 py-1 rounded border border-slate-200 dark:border-slate-700 shadow-2xs">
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
                className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-slate-900 dark:accent-amber-400"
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
                className="min-h-[40px] text-xs bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors"
              >
                ₹5L / 3 Yrs (Personal)
              </button>
              <button
                onClick={() => { setLoanAmount(1500000); setTenureMonths(48); setInterestRate(10.75); }}
                className="min-h-[40px] text-xs bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors"
              >
                {showPartners ? '₹15L / 4 Yrs (Aditya Birla)' : '₹15L / 4 Yrs (Prime Salaried)'}
              </button>
              <button
                onClick={() => { setLoanAmount(3000000); setTenureMonths(60); setInterestRate(11.0); }}
                className="min-h-[40px] text-xs bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors"
              >
                {showPartners ? '₹30L / 5 Yrs (Axis SME)' : '₹30L / 5 Yrs (Business Growth)'}
              </button>
            </div>
          </div>

          {/* Result Card (5 cols) */}
          <div className="lg:col-span-5 bg-gradient-to-br from-[#FFFDF7] via-[#FFF8E2] to-[#FEF3C7]/80 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 border border-amber-300 dark:border-slate-800 text-slate-900 dark:text-white p-6 sm:p-8 rounded-2xl space-y-6 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-slate-400 block mb-1">
                  Estimated Monthly Repayment
                </span>
                <div className="text-3xl sm:text-4xl font-black font-mono text-slate-950 dark:text-white tabular-nums tracking-tight">
                  {formatINR(emi)}
                  <span className="text-sm font-normal text-amber-900/75 dark:text-slate-400 font-sans ml-2">/ month</span>
                </div>
              </div>
              {zeroFee && (
                <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-black shrink-0 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>₹0 Processing Fee</span>
                </span>
              )}
            </div>

            {/* Breakdown */}
            <div className="grid grid-cols-2 gap-4 py-4 border-y border-amber-200/80 dark:border-slate-800 text-xs">
              <div>
                <span className="text-amber-900/75 dark:text-slate-400 block text-[11px] font-semibold">Principal Amount</span>
                <span className="text-base font-bold font-mono text-slate-950 dark:text-white tabular-nums">
                  {formatINR(loanAmount)}
                </span>
              </div>
              <div>
                <span className="text-amber-900/75 dark:text-slate-400 block text-[11px] font-semibold">Total Interest</span>
                <span className="text-base font-bold font-mono text-amber-800 dark:text-amber-400 tabular-nums">
                  {formatINR(totalInterest)}
                </span>
              </div>
              <div>
                <span className="text-amber-900/75 dark:text-slate-400 block text-[11px] font-semibold">Total Repayable</span>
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

            {/* Benchmark Table (Partner names only when showPartners === true, generic Credit Tiers otherwise) */}
            <div className="space-y-2 text-xs">
              <span className="text-[11px] font-bold text-amber-900/80 dark:text-slate-400 uppercase tracking-wider block">
                {showPartners ? 'Partner Desk Rate Comparison' : 'Credit Slab EMI Comparison'}
              </span>
              <div className="space-y-2">
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/95 dark:bg-slate-800/90 border border-amber-200 dark:border-slate-700">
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

                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/95 dark:bg-slate-800/90 border border-amber-200 dark:border-slate-700">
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

                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/95 dark:bg-slate-800/90 border border-amber-200 dark:border-slate-700">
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

            {/* CTA */}
            <button
              onClick={() => onProceedWithLoan(loanAmount, tenureMonths)}
              className="w-full min-h-[48px] py-3.5 px-4 bg-gradient-to-r from-[#FBBF24] via-[#F59E0B] to-[#D97706] hover:from-[#F59E0B] hover:to-[#B45309] text-slate-950 font-black text-sm rounded-xl transition-all flex items-center justify-center gap-2 shadow-sm border border-amber-500/40"
            >
              <span>Apply for {formatINR(loanAmount)} Now</span>
              <ArrowRight className="w-4 h-4 text-slate-950" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
