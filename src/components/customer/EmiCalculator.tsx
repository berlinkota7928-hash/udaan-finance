import React, { useState } from 'react';
import { calculateEMI, formatINR } from '../../utils/formatters';
import { PartnerLogo } from '../common/BankLogos';
import { Calculator, ArrowRight, CheckCircle2, Award } from 'lucide-react';

interface EmiCalculatorProps {
  onProceedWithLoan: (amount: number, tenure: number) => void;
}

export const EmiCalculator: React.FC<EmiCalculatorProps> = ({ onProceedWithLoan }) => {
  const [loanAmount, setLoanAmount] = useState<number>(1000000); // 10 Lakhs
  const [interestRate, setInterestRate] = useState<number>(11.5); // 11.5%
  const [tenureMonths, setTenureMonths] = useState<number>(48); // 4 years

  const emi = calculateEMI(loanAmount, interestRate, tenureMonths);
  const totalAmount = emi * tenureMonths;
  const totalInterest = Math.max(0, totalAmount - loanAmount);
  const interestPercentage = Math.round((totalInterest / totalAmount) * 100) || 0;

  // Comparison across partners for this loan amount
  const axisEstimate = calculateEMI(loanAmount, 10.49, tenureMonths);
  const adityaBirlaEstimate = calculateEMI(loanAmount, 10.99, tenureMonths);
  const siCrevaEstimate = calculateEMI(loanAmount, 14.50, Math.min(36, tenureMonths));

  return (
    <section className="py-16 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        {/* Section Title */}
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 uppercase tracking-wider">
            Loan Planning Tool
          </span>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            Interactive Loan EMI & Partner Repayment Calculator
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Simulate your monthly installment and compare estimated EMIs across Axis Bank, Aditya Birla, Bajaj Finserv, Muthoot Finance, Piramal &amp; Si Creva NBFC.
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
                <span>24.0% (NBFC Sub-prime)</span>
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
                ₹15L / 4 Yrs (Aditya Birla)
              </button>
              <button
                onClick={() => { setLoanAmount(3000000); setTenureMonths(60); setInterestRate(11.0); }}
                className="min-h-[40px] text-xs bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors"
              >
                ₹30L / 5 Yrs (Axis SME)
              </button>
            </div>
          </div>

          {/* Result Card (5 cols) */}
          <div className="lg:col-span-5 bg-gradient-to-br from-[#FFFDF7] via-[#FFF8E2] to-[#FEF3C7]/80 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 border border-amber-300 dark:border-slate-800 text-slate-900 dark:text-white p-6 sm:p-8 rounded-2xl space-y-6 shadow-sm">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-slate-400 block mb-1">
                Estimated Monthly Repayment
              </span>
              <div className="text-3xl sm:text-4xl font-black font-mono text-slate-950 dark:text-white tabular-nums tracking-tight">
                {formatINR(emi)}
                <span className="text-sm font-normal text-amber-900/75 dark:text-slate-400 font-sans ml-2">/ month</span>
              </div>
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
              <div className="col-span-2">
                <span className="text-amber-900/75 dark:text-slate-400 block text-[11px] font-semibold">Total Repayable (Principal + Interest)</span>
                <span className="text-lg font-bold font-mono text-slate-950 dark:text-white tabular-nums">
                  {formatINR(totalAmount)}
                </span>
              </div>
            </div>

            {/* Partner Rate Benchmark Table */}
            <div className="space-y-2 text-xs">
              <span className="text-[11px] font-bold text-amber-900/80 dark:text-slate-400 uppercase tracking-wider block">
                Partner Desk Rate Comparison
              </span>
              <div className="space-y-2">
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/95 dark:bg-slate-800/90 border border-amber-200 dark:border-slate-700">
                  <div className="flex items-center gap-2">
                    <PartnerLogo partner="Axis Bank" size="sm" variant="icon" />
                    <div>
                      <span className="text-slate-900 dark:text-slate-200 font-semibold block">Axis Bank</span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">10.25% p.a. (Prime 720+)</span>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-slate-950 dark:text-white tabular-nums text-sm">{formatINR(axisEstimate)}/mo</span>
                </div>

                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/95 dark:bg-slate-800/90 border border-amber-200 dark:border-slate-700">
                  <div className="flex items-center gap-2">
                    <PartnerLogo partner="Aditya Birla Capital" size="sm" variant="icon" />
                    <div>
                      <span className="text-slate-900 dark:text-slate-200 font-semibold block">Aditya Birla Capital</span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">10.99% p.a. (Salaried / SME)</span>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-slate-950 dark:text-white tabular-nums text-sm">{formatINR(adityaBirlaEstimate)}/mo</span>
                </div>

                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/95 dark:bg-slate-800/90 border border-amber-200 dark:border-slate-700">
                  <div className="flex items-center gap-2">
                    <PartnerLogo partner="Muthoot Finance" size="sm" variant="icon" />
                    <div>
                      <span className="text-slate-900 dark:text-slate-200 font-semibold block">Muthoot Finance / Piramal</span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">12.00% (500–650 CIBIL Inclusion)</span>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-slate-950 dark:text-white tabular-nums text-sm">{formatINR(calculateEMI(loanAmount, 12.0, tenureMonths))}/mo</span>
                </div>

                <div className="flex items-center justify-between p-2.5 rounded-lg bg-white/95 dark:bg-slate-800/90 border border-amber-200 dark:border-slate-700">
                  <div className="flex items-center gap-2">
                    <PartnerLogo partner="Si Creva Capital" size="sm" variant="icon" />
                    <div>
                      <span className="text-slate-900 dark:text-slate-200 font-semibold block">Si Creva / Home Credit / TVS</span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">14.50% (500+ Fast Track 2–12h)</span>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-slate-950 dark:text-white tabular-nums text-sm">{formatINR(siCrevaEstimate)}/mo</span>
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
