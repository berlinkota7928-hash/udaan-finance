import React, { useState, useMemo } from 'react';
import { LoanApplication, RegisteredClient } from '../../types/loan';
import { formatINR } from '../../utils/formatters';
import { calculateEMI } from '../../utils/formatters';
import { getShowLendingPartners } from '../../utils/storage';
import {
  TrendingDown,
  CalendarCheck2,
  Coins,
  Download,
  RotateCcw,
  ArrowRight,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';

interface LoanRepaymentPlannerProps {
  client: RegisteredClient;
  clientApps: LoanApplication[];
  defaultRoi: number;
  onRequestBalanceTransfer?: (amount: number) => void;
}

interface AmortizationRow {
  month: number;
  year: number;
  baselineBalance: number;
  plannedBalance: number;
  emiPaid: number;
  prepaymentPaid: number;
  interestPaid: number;
  principalPaid: number;
}

interface SimulationOutput {
  baselineEmi: number;
  baselineMonths: number;
  baselineTotalInterest: number;
  baselineTotalPayable: number;
  plannedStartingEmi: number;
  plannedEndingEmi: number;
  plannedMonths: number;
  plannedTotalInterest: number;
  plannedTotalPayable: number;
  totalPrepayments: number;
  interestSaved: number;
  interestSavedPct: number;
  monthsSaved: number;
  schedule: AmortizationRow[];
}

function runAmortizationSimulation(params: {
  principal: number;
  annualRoi: number;
  tenureMonths: number;
  lumpSumToday?: number;
  extraMonthly: number;
  annualBonus: number;
  oneTimeLumpSum: number;
  oneTimeMonth: number;
  strategy: 'reduce_tenure' | 'reduce_emi';
}): SimulationOutput {
  const P = Math.max(10000, params.principal);
  const N = Math.max(1, Math.round(params.tenureMonths));
  const r = Math.max(0, params.annualRoi) / 12 / 100;
  const baselineEmi = calculateEMI(P, params.annualRoi, N);

  // 1. Simulate Baseline Schedule
  let baseBal = P;
  const baseBalances: number[] = [P];
  let baselineTotalInterest = 0;

  for (let m = 1; m <= N && baseBal > 0.5; m++) {
    const interest = baseBal * r;
    baselineTotalInterest += interest;
    const principalPart = Math.min(baseBal, Math.max(0, baselineEmi - interest));
    baseBal = Math.max(0, baseBal - principalPart);
    baseBalances.push(baseBal);
  }

  // 2. Simulate Early Repayment Schedule (including immediate Day-0 lump-sum payment today)
  const todayPrepay = Math.min(P, Math.max(0, params.lumpSumToday || 0));
  let planBal = Math.max(0, P - todayPrepay);
  let currentEmi = baselineEmi;
  if (params.strategy === 'reduce_emi' && todayPrepay > 0 && planBal > 1) {
    if (r === 0) {
      currentEmi = planBal / N;
    } else {
      const pow = Math.pow(1 + r, N);
      currentEmi = (planBal * r * pow) / (pow - 1);
    }
  }
  let plannedTotalInterest = 0;
  let totalPrepayments = todayPrepay;
  let plannedMonths = 0;
  let plannedEndingEmi = Math.round(currentEmi);
  const schedule: AmortizationRow[] = [];

  for (let m = 1; m <= N; m++) {
    if (planBal <= 0.5 && (baseBalances[m] ?? 0) <= 0.5) {
      break;
    }

    const baseBalanceAtMonth = baseBalances[m] ?? 0;

    if (planBal <= 0.5) {
      schedule.push({
        month: m,
        year: Math.ceil(m / 12),
        baselineBalance: Math.round(baseBalanceAtMonth),
        plannedBalance: 0,
        emiPaid: 0,
        prepaymentPaid: 0,
        interestPaid: 0,
        principalPaid: 0,
      });
      continue;
    }

    const interest = planBal * r;
    plannedTotalInterest += interest;

    const scheduledPrincipal = Math.min(planBal, Math.max(0, currentEmi - interest));
    const emiPaid = scheduledPrincipal + interest;
    let remainingAfterEmi = Math.max(0, planBal - scheduledPrincipal);

    // Extra monthly + annual bonus (every 12th month) + scheduled one-time lump sum
    let extraThisMonth = params.extraMonthly;
    if (params.annualBonus > 0 && m % 12 === 0) {
      extraThisMonth += params.annualBonus;
    }
    if (params.oneTimeLumpSum > 0 && m === params.oneTimeMonth) {
      extraThisMonth += params.oneTimeLumpSum;
    }

    const actualPrepay = Math.min(remainingAfterEmi, Math.max(0, extraThisMonth));
    remainingAfterEmi = Math.max(0, remainingAfterEmi - actualPrepay);
    totalPrepayments += actualPrepay;
    plannedMonths = m;

    // If user chose 'reduce_emi', recalculate EMI over remaining months after any prepayment
    if (
      params.strategy === 'reduce_emi' &&
      actualPrepay > 0 &&
      remainingAfterEmi > 1 &&
      m < N
    ) {
      const remMonths = N - m;
      if (r === 0) {
        currentEmi = remainingAfterEmi / remMonths;
      } else {
        const pow = Math.pow(1 + r, remMonths);
        currentEmi = (remainingAfterEmi * r * pow) / (pow - 1);
      }
    }

    plannedEndingEmi = Math.round(currentEmi);

    schedule.push({
      month: m,
      year: Math.ceil(m / 12),
      baselineBalance: Math.round(baseBalanceAtMonth),
      plannedBalance: Math.round(remainingAfterEmi),
      emiPaid: Math.round(emiPaid),
      prepaymentPaid: Math.round(actualPrepay),
      interestPaid: Math.round(interest),
      principalPaid: Math.round(scheduledPrincipal + actualPrepay),
    });

    planBal = remainingAfterEmi;
  }

  const roundedBaseInt = Math.round(baselineTotalInterest);
  const roundedPlanInt = Math.round(plannedTotalInterest);
  const interestSaved = Math.max(0, roundedBaseInt - roundedPlanInt);
  const interestSavedPct = roundedBaseInt > 0 ? Math.round((interestSaved / roundedBaseInt) * 1000) / 10 : 0;
  const monthsSaved = Math.max(0, N - plannedMonths);

  return {
    baselineEmi,
    baselineMonths: N,
    baselineTotalInterest: roundedBaseInt,
    baselineTotalPayable: P + roundedBaseInt,
    plannedStartingEmi: Math.round(todayPrepay > 0 && params.strategy === 'reduce_emi' ? currentEmi : baselineEmi),
    plannedEndingEmi,
    plannedMonths,
    plannedTotalInterest: roundedPlanInt,
    plannedTotalPayable: P + roundedPlanInt,
    totalPrepayments: Math.round(totalPrepayments),
    interestSaved,
    interestSavedPct,
    monthsSaved,
    schedule,
  };
}

export const LoanRepaymentPlanner: React.FC<LoanRepaymentPlannerProps> = ({
  client,
  clientApps,
  defaultRoi,
  onRequestBalanceTransfer,
}) => {
  const defaultPrincipal = useMemo(() => {
    const first = clientApps[0];
    if (first?.sanctionDetails?.sanctionedAmount) return first.sanctionDetails.sanctionedAmount;
    if (first?.loanRequest.requestedAmount) return first.loanRequest.requestedAmount;
    return Math.min(Math.max(200000, client.preApprovedLimit || 500000), 1000000);
  }, [clientApps, client.preApprovedLimit]);

  const defaultTenure = useMemo(() => {
    const first = clientApps[0];
    return first?.sanctionDetails?.approvedTenureMonths || first?.loanRequest.requestedTenureMonths || 36;
  }, [clientApps]);

  const initialRoi = useMemo(() => {
    const first = clientApps[0];
    return first?.sanctionDetails?.approvedRoi || defaultRoi || 12.5;
  }, [clientApps, defaultRoi]);

  const [principal, setPrincipal] = useState<number>(defaultPrincipal);
  const [annualRoi, setAnnualRoi] = useState<number>(initialRoi);
  const [tenureMonths, setTenureMonths] = useState<number>(defaultTenure);
  const [lumpSumToday, setLumpSumToday] = useState<number>(() =>
    Math.min(50000, Math.round((defaultPrincipal * 0.1) / 5000) * 5000)
  );
  const [extraMonthly, setExtraMonthly] = useState<number>(3000);
  const [annualBonus, setAnnualBonus] = useState<number>(25000);
  const [oneTimeLumpSum, setOneTimeLumpSum] = useState<number>(0);
  const [oneTimeMonth, setOneTimeMonth] = useState<number>(6);
  const [strategy, setStrategy] = useState<'reduce_tenure' | 'reduce_emi'>('reduce_tenure');
  const [scheduleMode, setScheduleMode] = useState<'yearly' | 'monthly'>('yearly');
  const [inspectMonth, setInspectMonth] = useState<number | null>(null);

  const safeLumpSumToday = Math.min(Math.max(0, lumpSumToday), principal);

  const simWithoutToday = useMemo(
    () =>
      runAmortizationSimulation({
        principal,
        annualRoi,
        tenureMonths,
        lumpSumToday: 0,
        extraMonthly,
        annualBonus,
        oneTimeLumpSum,
        oneTimeMonth: Math.min(oneTimeMonth, Math.max(1, tenureMonths - 1)),
        strategy,
      }),
    [principal, annualRoi, tenureMonths, extraMonthly, annualBonus, oneTimeLumpSum, oneTimeMonth, strategy]
  );

  const sim = useMemo(
    () =>
      runAmortizationSimulation({
        principal,
        annualRoi,
        tenureMonths,
        lumpSumToday: safeLumpSumToday,
        extraMonthly,
        annualBonus,
        oneTimeLumpSum,
        oneTimeMonth: Math.min(oneTimeMonth, Math.max(1, tenureMonths - 1)),
        strategy,
      }),
    [principal, annualRoi, tenureMonths, safeLumpSumToday, extraMonthly, annualBonus, oneTimeLumpSum, oneTimeMonth, strategy]
  );

  const todayImpact = useMemo(() => {
    const interestSavedToday = Math.max(
      0,
      simWithoutToday.plannedTotalInterest - sim.plannedTotalInterest
    );
    const monthsReducedToday = Math.max(
      0,
      simWithoutToday.plannedMonths - sim.plannedMonths
    );
    const remainingPrincipalToday = Math.max(0, principal - safeLumpSumToday);
    const roiSavingsMultiple =
      safeLumpSumToday > 0
        ? Math.round((interestSavedToday / safeLumpSumToday) * 1000) / 10
        : 0;
    return {
      interestSavedToday,
      monthsReducedToday,
      remainingPrincipalToday,
      roiSavingsMultiple,
    };
  }, [simWithoutToday, sim, principal, safeLumpSumToday]);

  const yearlySummary = useMemo(() => {
    const map = new Map<
      number,
      {
        year: number;
        emiTotal: number;
        prepayTotal: number;
        interestTotal: number;
        principalTotal: number;
        closingBalance: number;
      }
    >();
    sim.schedule.forEach((row) => {
      const ex = map.get(row.year);
      if (!ex) {
        map.set(row.year, {
          year: row.year,
          emiTotal: row.emiPaid,
          prepayTotal: row.prepaymentPaid,
          interestTotal: row.interestPaid,
          principalTotal: row.principalPaid,
          closingBalance: row.plannedBalance,
        });
      } else {
        ex.emiTotal += row.emiPaid;
        ex.prepayTotal += row.prepaymentPaid;
        ex.interestTotal += row.interestPaid;
        ex.principalTotal += row.principalPaid;
        ex.closingBalance = row.plannedBalance;
      }
    });
    return Array.from(map.values());
  }, [sim.schedule]);

  const handleLoadApp = (app: LoanApplication) => {
    setPrincipal(app.sanctionDetails?.sanctionedAmount || app.loanRequest.requestedAmount);
    setTenureMonths(app.sanctionDetails?.approvedTenureMonths || app.loanRequest.requestedTenureMonths);
    setAnnualRoi(app.sanctionDetails?.approvedRoi || defaultRoi || 12.5);
    setInspectMonth(null);
  };

  const handleResetExtra = () => {
    setLumpSumToday(0);
    setExtraMonthly(0);
    setAnnualBonus(0);
    setOneTimeLumpSum(0);
    setInspectMonth(null);
  };

  const handleDownloadCsv = () => {
    const headers = [
      'Month',
      'Original Balance (INR)',
      'Planned Balance (INR)',
      'EMI Paid (INR)',
      'Prepayment Paid (INR)',
      'Interest Paid (INR)',
      'Principal Reduced (INR)',
    ];
    const dayZeroRow =
      safeLumpSumToday > 0
        ? [[0, principal, Math.max(0, principal - safeLumpSumToday), 0, safeLumpSumToday, 0, safeLumpSumToday]]
        : [];
    const rows = [
      ...dayZeroRow,
      ...sim.schedule.map((r) => [
        r.month,
        r.baselineBalance,
        r.plannedBalance,
        r.emiPaid,
        r.prepaymentPaid,
        r.interestPaid,
        r.principalPaid,
      ]),
    ];
    const csv = [headers, ...rows].map((row) => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `udaan-repayment-plan-${principal}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // SVG Chart Path Calculations
  const chartPoints = useMemo(() => {
    const points = [{ month: 0, base: principal, plan: principal }];
    if (safeLumpSumToday > 0) {
      points.push({
        month: 0,
        base: principal,
        plan: Math.max(0, principal - safeLumpSumToday),
      });
    }
    sim.schedule.forEach((r) => {
      points.push({ month: r.month, base: r.baselineBalance, plan: r.plannedBalance });
    });

    const W = 640;
    const H = 200;
    const padL = 44;
    const padR = 16;
    const padT = 16;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxM = Math.max(1, tenureMonths);

    const toX = (m: number) => padL + (m / maxM) * plotW;
    const toY = (v: number) => padT + (1 - Math.min(1, Math.max(0, v / Math.max(1, principal)))) * plotH;

    const basePath = points
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.month).toFixed(1)} ${toY(pt.base).toFixed(1)}`)
      .join(' ');
    const planPath = points
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.month).toFixed(1)} ${toY(pt.plan).toFixed(1)}`)
      .join(' ');
    const areaPath = `${planPath} L ${toX(points[points.length - 1].month).toFixed(1)} ${toY(0).toFixed(1)} L ${toX(0).toFixed(1)} ${toY(0).toFixed(1)} Z`;

    return { W, H, padL, padR, padT, padB, toX, toY, basePath, planPath, areaPath, points };
  }, [sim.schedule, principal, tenureMonths, safeLumpSumToday]);

  const activeInspectedRow =
    inspectMonth !== null
      ? sim.schedule.find((r) => r.month === inspectMonth) || sim.schedule[sim.schedule.length - 1]
      : null;

  const debtFreeDateLabel = useMemo(() => {
    const dt = new Date();
    dt.setMonth(dt.getMonth() + sim.plannedMonths);
    return dt.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  }, [sim.plannedMonths]);

  const origInterestWidth = Math.min(
    100,
    Math.round((sim.baselineTotalInterest / Math.max(1, sim.baselineTotalPayable)) * 100)
  );
  const planInterestWidth = Math.min(
    100,
    Math.round((sim.plannedTotalInterest / Math.max(1, sim.baselineTotalPayable)) * 100)
  );
  const principalWidth = Math.min(
    100,
    Math.round((principal / Math.max(1, sim.baselineTotalPayable)) * 100)
  );

  return (
    <div id="loan-repayment-planner" className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-7 space-y-6 shadow-xs">
      {/* Header + Quick Load From Real Application */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Interactive Early Prepayment Simulator</span>
          </span>
          <h2 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            Loan Repayment Planner
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Simulate extra monthly payments or lump-sum prepayments to see how much interest burden and loan tenure you save.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {clientApps.slice(0, 2).map((app) => (
            <button
              key={app.id}
              type="button"
              onClick={() => handleLoadApp(app)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 border border-amber-300 dark:border-amber-700/60 text-amber-950 dark:text-amber-300 font-bold text-xs whitespace-nowrap"
            >
              Load {app.id}
            </button>
          ))}
          <button
            type="button"
            onClick={handleResetExtra}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Zero Prepay</span>
          </button>
        </div>
      </div>

      {/* Top Outcome KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-1">
          <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
            <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Total Interest Saved</span>
          </span>
          <strong className="text-2xl sm:text-3xl font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums block">
            {formatINR(sim.interestSaved)}
          </strong>
          <span className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-300 block">
            {sim.interestSavedPct}% reduction vs regular EMI schedule
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-gradient-to-br from-[#FFFDF7] via-[#FFF6D6] to-[#FDE68A]/75 dark:from-slate-900 dark:to-slate-950 text-slate-950 dark:text-white border border-amber-300 dark:border-slate-800 space-y-1">
          <span className="text-xs font-bold text-amber-900 dark:text-slate-300 flex items-center gap-1.5">
            <CalendarCheck2 className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <span>
              {strategy === 'reduce_tenure' ? 'Loan Tenure Reduced By' : 'Reduced Monthly EMI'}
            </span>
          </span>
          {strategy === 'reduce_tenure' ? (
            <>
              <strong className="text-2xl sm:text-3xl font-black font-mono text-amber-950 dark:text-amber-400 tabular-nums block">
                {sim.monthsSaved} Months
              </strong>
              <span className="text-[11px] text-amber-900/80 dark:text-slate-300 block font-mono">
                Payoff in {sim.plannedMonths} mo (vs {sim.baselineMonths} mo) · Debt-free {debtFreeDateLabel}
              </span>
            </>
          ) : (
            <>
              <strong className="text-2xl sm:text-3xl font-black font-mono text-amber-950 dark:text-amber-400 tabular-nums block">
                {formatINR(sim.plannedEndingEmi)}/mo
              </strong>
              <span className="text-[11px] text-amber-900/80 dark:text-slate-300 block font-mono">
                Drops from {formatINR(sim.baselineEmi)}/mo over {sim.baselineMonths} months
              </span>
            </>
          )}
        </div>

        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
            <TrendingDown className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>New Interest Burden</span>
          </span>
          <strong className="text-2xl sm:text-3xl font-black font-mono text-slate-900 dark:text-white tabular-nums block">
            {formatINR(sim.plannedTotalInterest)}
          </strong>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-mono">
            Original Interest: {formatINR(sim.baselineTotalInterest)}
          </span>
        </div>
      </div>

      {/* Dedicated Lump-Sum Payment Today Interactive Simulator */}
      <div className="rounded-2xl border-2 border-emerald-300 dark:border-emerald-700/80 bg-gradient-to-br from-emerald-50/85 via-white to-amber-50/70 dark:from-emerald-950/35 dark:via-slate-900 dark:to-slate-950 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-400 flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5" />
              <span>Instant Day-0 Prepayment Simulator</span>
            </span>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
              Additional Lump-Sum Payment Today
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Slide to simulate paying a lump sum right now — reduces principal immediately before Month 1 interest accrues.
            </p>
          </div>
          <div className="text-left sm:text-right shrink-0">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
              Pay Today
            </span>
            <strong className="font-mono text-xl sm:text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatINR(safeLumpSumToday)}
            </strong>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-7 space-y-2.5">
            <input
              type="range"
              aria-label="Additional Lump-Sum Payment Today"
              min={0}
              max={principal}
              step={5000}
              value={safeLumpSumToday}
              onChange={(e) => setLumpSumToday(Number(e.target.value))}
              className="w-full accent-emerald-600 h-2.5 bg-emerald-200/80 dark:bg-emerald-950 rounded-lg cursor-pointer"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: '₹0', val: 0 },
                  { label: '₹25k', val: 25000 },
                  { label: '₹50k', val: 50000 },
                  { label: '₹1L', val: 100000 },
                  { label: '25% Loan', val: Math.round((principal * 0.25) / 5000) * 5000 },
                ]
                  .filter((preset, idx, arr) => preset.val <= principal && arr.findIndex((p) => p.val === preset.val) === idx)
                  .map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setLumpSumToday(preset.val)}
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg font-mono font-bold border transition-colors ${
                        safeLumpSumToday === preset.val
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
              </div>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                New Principal Today:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {formatINR(todayImpact.remainingPrincipalToday)}
                </strong>
              </span>
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/80">
              <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 block">
                Interest Saved Today
              </span>
              <strong className="font-mono text-lg sm:text-xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums block mt-0.5">
                {formatINR(todayImpact.interestSavedToday)}
              </strong>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono block">
                {safeLumpSumToday > 0
                  ? `${todayImpact.roiSavingsMultiple}% extra ROI return`
                  : 'Move slider to simulate'}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/70">
              <span className="text-[11px] font-semibold text-amber-900 dark:text-amber-300 block">
                Reduced Loan Tenure
              </span>
              <strong className="font-mono text-lg sm:text-xl font-black text-amber-950 dark:text-amber-400 tabular-nums block mt-0.5">
                {todayImpact.monthsReducedToday > 0
                  ? `-${todayImpact.monthsReducedToday} Mo`
                  : '0 Mo'}
              </strong>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono block">
                {sim.plannedMonths} mo payoff (from {simWithoutToday.plannedMonths} mo)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Controls Grid + Live Payoff Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Cols: Interactive Prepayment Sliders */}
        <div className="lg:col-span-5 space-y-4 bg-slate-50/70 dark:bg-slate-800/70 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 sm:p-5 text-xs">
          {/* Strategy Selector */}
          <div className="space-y-1.5">
            <span className="font-bold text-slate-700 dark:text-slate-200 block">Early Prepayment Strategy</span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/80 dark:bg-slate-900 rounded-xl">
              <button
                type="button"
                onClick={() => setStrategy('reduce_tenure')}
                className={`min-h-[38px] px-2.5 py-1.5 rounded-lg font-bold transition-colors ${
                  strategy === 'reduce_tenure'
                    ? 'bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] dark:from-amber-400 dark:to-amber-400 text-slate-950 shadow-2xs'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Shorten Tenure
              </button>
              <button
                type="button"
                onClick={() => setStrategy('reduce_emi')}
                className={`min-h-[38px] px-2.5 py-1.5 rounded-lg font-bold transition-colors ${
                  strategy === 'reduce_emi'
                    ? 'bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] dark:from-amber-400 dark:to-amber-400 text-slate-950 shadow-2xs'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Lower Monthly EMI
              </button>
            </div>
          </div>

          {/* Loan Principal */}
          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300">Loan Amount</label>
              <strong className="font-mono font-black text-slate-900 dark:text-white tabular-nums">
                {formatINR(principal)}
              </strong>
            </div>
            <input
              type="range"
              min={25000}
              max={5000000}
              step={25000}
              value={principal}
              onChange={(e) => setPrincipal(Number(e.target.value))}
              className="w-full accent-amber-500 h-2 bg-slate-200 dark:bg-slate-700 rounded-lg cursor-pointer"
            />
          </div>

          {/* Annual ROI + Tenure */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300">Rate (% p.a.)</label>
                <strong className="font-mono font-bold text-slate-900 dark:text-white">{annualRoi.toFixed(2)}%</strong>
              </div>
              <input
                type="range"
                min={8}
                max={24}
                step={0.25}
                value={annualRoi}
                onChange={(e) => setAnnualRoi(Number(e.target.value))}
                className="w-full accent-slate-900 dark:accent-amber-400 h-2 bg-slate-200 dark:bg-slate-700 rounded-lg cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300">Tenure</label>
                <strong className="font-mono font-bold text-slate-900 dark:text-white">{tenureMonths} mo</strong>
              </div>
              <input
                type="range"
                min={6}
                max={84}
                step={3}
                value={tenureMonths}
                onChange={(e) => setTenureMonths(Number(e.target.value))}
                className="w-full accent-slate-900 dark:accent-amber-400 h-2 bg-slate-200 dark:bg-slate-700 rounded-lg cursor-pointer"
              />
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-700 pt-3 space-y-3.5">
            {/* Extra Monthly Payment */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="font-bold text-emerald-800 dark:text-emerald-300">Extra Monthly Prepay (+₹ / mo)</label>
                <strong className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                  +{formatINR(extraMonthly)}
                </strong>
              </div>
              <input
                type="range"
                min={0}
                max={50000}
                step={500}
                value={extraMonthly}
                onChange={(e) => setExtraMonthly(Number(e.target.value))}
                className="w-full accent-emerald-600 h-2 bg-emerald-100 dark:bg-emerald-950 rounded-lg cursor-pointer"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[0, 2000, 5000, 10000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setExtraMonthly(amt)}
                    className={`px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold border transition-colors ${
                      extraMonthly === amt
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                    }`}
                  >
                    +{amt === 0 ? '₹0' : `${amt / 1000}k`}
                  </button>
                ))}
              </div>
            </div>

            {/* Annual Bonus Prepayment */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="font-bold text-slate-700 dark:text-slate-300">Annual Lump-Sum Prepay (Every 12th Mo)</label>
                <strong className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                  {formatINR(annualBonus)}/yr
                </strong>
              </div>
              <input
                type="range"
                min={0}
                max={Math.min(500000, Math.round(principal * 0.4))}
                step={5000}
                value={annualBonus}
                onChange={(e) => setAnnualBonus(Number(e.target.value))}
                className="w-full accent-amber-500 h-2 bg-slate-200 dark:bg-slate-700 rounded-lg cursor-pointer"
              />
            </div>

            {/* One-Time Prepayment + Month */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">One-Time Lump Sum</label>
                  <strong className="font-mono font-bold text-slate-900 dark:text-white">
                    {formatINR(oneTimeLumpSum)}
                  </strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.min(1000000, Math.round(principal * 0.6))}
                  step={10000}
                  value={oneTimeLumpSum}
                  onChange={(e) => setOneTimeLumpSum(Number(e.target.value))}
                  className="w-full accent-sky-600 h-2 bg-slate-200 dark:bg-slate-700 rounded-lg cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">Pay At Month</label>
                  <strong className="font-mono font-bold text-slate-900 dark:text-white">
                    Month {Math.min(oneTimeMonth, Math.max(1, tenureMonths - 1))}
                  </strong>
                </div>
                <input
                  type="range"
                  min={1}
                  max={Math.max(2, tenureMonths - 1)}
                  step={1}
                  disabled={oneTimeLumpSum === 0}
                  value={Math.min(oneTimeMonth, Math.max(1, tenureMonths - 1))}
                  onChange={(e) => setOneTimeMonth(Number(e.target.value))}
                  className="w-full accent-sky-600 h-2 bg-slate-200 dark:bg-slate-700 rounded-lg cursor-pointer disabled:opacity-40"
                />
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <span className="text-slate-600 dark:text-slate-300 font-medium">Base Scheduled EMI</span>
            <strong className="font-mono font-black text-slate-900 dark:text-white text-sm tabular-nums">
              {formatINR(sim.baselineEmi)} / mo
            </strong>
          </div>
        </div>

        {/* Right 7 Cols: Balance Curve Visualization + Interest Comparison + Schedule */}
        <div className="lg:col-span-7 space-y-5">
          {/* Interactive Dual-Curve Payoff Chart */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <strong className="text-slate-900 dark:text-white font-extrabold">
                Remaining Principal Curve (Original vs Early Prepay)
              </strong>
              <div className="flex items-center gap-3 text-[11px] font-semibold">
                <span className="text-slate-500 dark:text-slate-400 font-mono">--- Original EMI</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-mono">━ Early Repayment</span>
              </div>
            </div>

            <svg
              viewBox={`0 0 ${chartPoints.W} ${chartPoints.H}`}
              className="w-full h-[190px] block"
              role="img"
              aria-label="Loan balance comparison curve"
            >
              {/* Grid lines */}
              {[0.25, 0.5, 0.75, 1].map((frac) => {
                const val = Math.round(principal * frac);
                const y = chartPoints.toY(val);
                return (
                  <g key={frac}>
                    <line
                      x1={chartPoints.padL}
                      y1={y}
                      x2={chartPoints.W - chartPoints.padR}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={chartPoints.padL - 6}
                      y={y + 3}
                      textAnchor="end"
                      fontSize="9"
                      fontFamily="monospace"
                      fill="#64748B"
                    >
                      {val >= 100000 ? `${(val / 100000).toFixed(1)}L` : `${Math.round(val / 1000)}k`}
                    </text>
                  </g>
                );
              })}

              {/* Baseline zero line */}
              <line
                x1={chartPoints.padL}
                y1={chartPoints.toY(0)}
                x2={chartPoints.W - chartPoints.padR}
                y2={chartPoints.toY(0)}
                stroke="#CBD5E1"
              />

              {/* Planned Area + Curve */}
              <path d={chartPoints.areaPath} fill="#16A34A" fillOpacity="0.12" />
              <path
                d={chartPoints.basePath}
                fill="none"
                stroke="#64748B"
                strokeWidth="2"
                strokeDasharray="5 4"
              />
              <path d={chartPoints.planPath} fill="none" stroke="#16A34A" strokeWidth="2.8" />

              {/* Payoff Milestone Marker */}
              {sim.plannedMonths > 0 && (
                <g>
                  <circle
                    cx={chartPoints.toX(sim.plannedMonths)}
                    cy={chartPoints.toY(0)}
                    r="5"
                    fill="#16A34A"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />
                  <text
                    x={Math.min(chartPoints.W - 45, chartPoints.toX(sim.plannedMonths))}
                    y={chartPoints.toY(0) + 15}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontFamily="monospace"
                    fontWeight="700"
                    fill="#15803D"
                  >
                    Closed Mo {sim.plannedMonths}
                  </text>
                </g>
              )}

              {/* End Month Axis Label */}
              <text
                x={chartPoints.toX(tenureMonths)}
                y={chartPoints.toY(0) + 15}
                textAnchor="end"
                fontSize="9"
                fontFamily="monospace"
                fill="#64748B"
              >
                Mo {tenureMonths}
              </text>
              <text
                x={chartPoints.padL}
                y={chartPoints.toY(0) + 15}
                textAnchor="start"
                fontSize="9"
                fontFamily="monospace"
                fill="#64748B"
              >
                Mo 0
              </text>
            </svg>

            {/* Month Scrubber Inspector */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Inspect Balance At Month:{' '}
                  <strong className="font-mono text-slate-900 dark:text-white">
                    {inspectMonth ?? sim.plannedMonths}
                  </strong>
                </span>
                {activeInspectedRow ? (
                  <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                    Orig: {formatINR(activeInspectedRow.baselineBalance)} · Planned:{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400">{formatINR(activeInspectedRow.plannedBalance)}</strong>
                  </span>
                ) : (
                  <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 font-bold">
                    Drag slider to compare any month
                  </span>
                )}
              </div>
              <input
                type="range"
                min={1}
                max={tenureMonths}
                step={1}
                value={inspectMonth ?? Math.min(tenureMonths, Math.max(1, sim.plannedMonths))}
                onChange={(e) => setInspectMonth(Number(e.target.value))}
                className="w-full accent-slate-900 dark:accent-amber-400 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg cursor-pointer"
              />
            </div>
          </div>

          {/* Interest Burden Visual Split Comparison */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <strong className="text-slate-900 dark:text-white font-extrabold">
                Total Outflow Comparison (Principal + Interest)
              </strong>
              <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 font-bold">
                Prepaid: {formatINR(sim.totalPrepayments)}
              </span>
            </div>

            <div className="space-y-2">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-600 dark:text-slate-300">Without Prepayment</span>
                  <strong className="font-mono text-slate-900 dark:text-white">{formatINR(sim.baselineTotalPayable)}</strong>
                </div>
                <div className="h-3 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
                  <div
                    className="bg-slate-800 dark:bg-slate-400 h-full"
                    style={{ width: `${principalWidth}%` }}
                    title={`Principal ${formatINR(principal)}`}
                  />
                  <div
                    className="bg-rose-500 h-full"
                    style={{ width: `${origInterestWidth}%` }}
                    title={`Original Interest ${formatINR(sim.baselineTotalInterest)}`}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-emerald-800 dark:text-emerald-300 font-bold">With Your Early Repayment Plan</span>
                  <strong className="font-mono text-emerald-700 dark:text-emerald-400">{formatINR(sim.plannedTotalPayable)}</strong>
                </div>
                <div className="h-3 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
                  <div
                    className="bg-slate-800 dark:bg-slate-400 h-full"
                    style={{ width: `${principalWidth}%` }}
                    title={`Principal ${formatINR(principal)}`}
                  />
                  <div
                    className="bg-emerald-500 h-full"
                    style={{ width: `${planInterestWidth}%` }}
                    title={`Planned Interest ${formatINR(sim.plannedTotalInterest)}`}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Yearly / Monthly Amortization Table */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-lg">
                <button
                  type="button"
                  onClick={() => setScheduleMode('yearly')}
                  className={`px-3 py-1 rounded-md font-bold transition-colors ${
                    scheduleMode === 'yearly' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Yearly Summary ({yearlySummary.length} Yrs)
                </button>
                <button
                  type="button"
                  onClick={() => setScheduleMode('monthly')}
                  className={`px-3 py-1 rounded-md font-bold transition-colors ${
                    scheduleMode === 'monthly' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Monthly Schedule ({sim.plannedMonths} Mo)
                </button>
              </div>

              <button
                type="button"
                onClick={handleDownloadCsv}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 hover:border-amber-400 text-slate-800 dark:text-slate-200 font-bold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Export CSV</span>
              </button>
            </div>

            <div className="max-h-[240px] overflow-auto">
              {scheduleMode === 'yearly' ? (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700 sticky top-0">
                    <tr>
                      <th className="p-2.5">Year</th>
                      <th className="p-2.5 text-right">EMIs Paid</th>
                      <th className="p-2.5 text-right">Prepayments</th>
                      <th className="p-2.5 text-right">Interest</th>
                      <th className="p-2.5 text-right">Closing Bal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {yearlySummary.map((y) => (
                      <tr key={y.year} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                        <td className="p-2.5 font-sans font-bold text-slate-900 dark:text-white">Year {y.year}</td>
                        <td className="p-2.5 text-right text-slate-700 dark:text-slate-300">{formatINR(y.emiTotal)}</td>
                        <td className="p-2.5 text-right font-bold text-emerald-700 dark:text-emerald-400">
                          {y.prepayTotal > 0 ? `+${formatINR(y.prepayTotal)}` : '—'}
                        </td>
                        <td className="p-2.5 text-right text-rose-700 dark:text-rose-400">{formatINR(y.interestTotal)}</td>
                        <td className="p-2.5 text-right font-bold text-slate-900 dark:text-white">
                          {formatINR(y.closingBalance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700 sticky top-0">
                    <tr>
                      <th className="p-2.5">Mo</th>
                      <th className="p-2.5 text-right">EMI</th>
                      <th className="p-2.5 text-right">Extra Prepay</th>
                      <th className="p-2.5 text-right">Interest</th>
                      <th className="p-2.5 text-right">Closing Bal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {sim.schedule.slice(0, sim.plannedMonths).map((r) => (
                      <tr
                        key={r.month}
                        className={r.prepaymentPaid > 0 ? 'bg-emerald-50/30 dark:bg-emerald-950/30' : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'}
                      >
                        <td className="p-2.5 font-bold text-slate-900 dark:text-white">M{r.month}</td>
                        <td className="p-2.5 text-right text-slate-700 dark:text-slate-300">{formatINR(r.emiPaid)}</td>
                        <td className="p-2.5 text-right font-bold text-emerald-700 dark:text-emerald-400">
                          {r.prepaymentPaid > 0 ? `+${formatINR(r.prepaymentPaid)}` : '—'}
                        </td>
                        <td className="p-2.5 text-right text-rose-700 dark:text-rose-400">{formatINR(r.interestPaid)}</td>
                        <td className="p-2.5 text-right font-bold text-slate-900 dark:text-white">
                          {formatINR(r.plannedBalance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {annualRoi >= 13 && onRequestBalanceTransfer && (
            <div className="p-3.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <strong className="text-slate-900 dark:text-white font-bold block">
                  Paying {annualRoi.toFixed(2)}% interest? Save even more via Balance Transfer
                </strong>
                <span className="text-slate-600 dark:text-slate-300">
                  {getShowLendingPartners()
                    ? 'Switch high-ROI loans to Axis Bank or Aditya Birla Capital starting @ 10.50% p.a.'
                    : 'Switch high-ROI loans to lower prime interest slabs starting @ 10.50% p.a.'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onRequestBalanceTransfer(principal)}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black flex items-center gap-1.5 shrink-0 self-start sm:self-center border border-amber-500/40"
              >
                <span>Check Lower Rate</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
