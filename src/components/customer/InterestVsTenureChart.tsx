import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Area,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ReferenceDot,
} from 'recharts';
import { calculateEMI, formatINR, formatINRShort } from '../../utils/formatters';
import { useLanguage } from '../../utils/i18n';

interface InterestVsTenureChartProps {
  loanAmount: number;
  selectedMonths: number;
  annualRoi: number;
  isDark: boolean;
  onSelectMonths?: (months: number) => void;
}

interface TenureDataPoint {
  months: number;
  label: string;
  principal: number;
  emi: number;
  totalInterest: number;
  totalPayable: number;
  interestPct: number;
  isSelected: boolean;
}

interface CustomTooltipPayloadItem {
  payload?: TenureDataPoint;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  t: (en: string, hi: string) => string;
}

const TENURE_STEPS = [6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36, 39, 42, 45, 48, 51, 54, 57, 60];
const BREAKDOWN_TICKS = [6, 12, 18, 24, 30, 36, 48, 60];

function formatAxisINR(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '₹0';
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(1)}Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `₹${Math.round(value / 1000)}k`;
  return `₹${Math.round(value)}`;
}

const CustomTenureTooltip: React.FC<CustomTooltipProps> = ({ active, payload, t }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3 shadow-lg text-xs min-w-[205px] space-y-2">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-1.5">
        <strong className="font-mono font-black text-slate-900 dark:text-white">
          {point.months} {t('Months', 'माह')}
        </strong>
        <span className="font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
          {point.interestPct}% {t('interest share', 'ब्याज हिस्सा')}
        </span>
      </div>

      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-500 dark:text-slate-400">{t('Monthly EMI', 'मासिक EMI')}</span>
          <strong className="font-bold text-teal-700 dark:text-teal-400">{formatINR(point.emi)}</strong>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-500 dark:text-slate-400">{t('Total Interest', 'कुल ब्याज')}</span>
          <strong className="font-bold text-amber-700 dark:text-amber-400">{formatINR(point.totalInterest)}</strong>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-500 dark:text-slate-400">{t('Loan Principal', 'मूल राशि')}</span>
          <span className="text-slate-700 dark:text-slate-300">{formatINR(point.principal)}</span>
        </div>
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800">
          <span className="font-sans font-semibold text-slate-700 dark:text-slate-200">
            {t('Total Payable', 'कुल देय राशि')}
          </span>
          <strong className="font-black text-slate-950 dark:text-white">{formatINR(point.totalPayable)}</strong>
        </div>
      </div>
    </div>
  );
};

export const InterestVsTenureChart: React.FC<InterestVsTenureChartProps> = ({
  loanAmount,
  selectedMonths,
  annualRoi,
  isDark,
  onSelectMonths,
}) => {
  const { t } = useLanguage();
  const [chartMode, setChartMode] = useState<'curve' | 'breakdown'>('curve');

  const safeAmount = Math.max(10000, loanAmount || 200000);
  const safeRoi = Math.max(1, annualRoi || 12);

  const curveData = useMemo<TenureDataPoint[]>(() => {
    const monthsList = TENURE_STEPS.includes(selectedMonths)
      ? TENURE_STEPS
      : [...TENURE_STEPS, selectedMonths].sort((a, b) => a - b);

    return monthsList.map((m) => {
      const emi = calculateEMI(safeAmount, safeRoi, m);
      const totalPayable = emi * m;
      const totalInterest = Math.max(0, totalPayable - safeAmount);
      const interestPct =
        totalPayable > 0 ? Math.round((totalInterest / totalPayable) * 1000) / 10 : 0;

      return {
        months: m,
        label: `${m}m`,
        principal: safeAmount,
        emi,
        totalInterest,
        totalPayable,
        interestPct,
        isSelected: m === selectedMonths,
      };
    });
  }, [safeAmount, safeRoi, selectedMonths]);

  const breakdownData = useMemo<TenureDataPoint[]>(() => {
    const targetTicks = BREAKDOWN_TICKS.includes(selectedMonths)
      ? BREAKDOWN_TICKS
      : [...BREAKDOWN_TICKS, selectedMonths].sort((a, b) => a - b);

    return curveData.filter((pt) => targetTicks.includes(pt.months));
  }, [curveData, selectedMonths]);

  const currentPoint = useMemo(() => {
    return (
      curveData.find((p) => p.months === selectedMonths) ||
      curveData[0]
    );
  }, [curveData, selectedMonths]);

  const baseline12m = useMemo(() => {
    return curveData.find((p) => p.months === 12) || curveData[0];
  }, [curveData]);

  const interestDeltaVs12m = currentPoint.totalInterest - baseline12m.totalInterest;
  const emiDeltaVs12m = baseline12m.emi - currentPoint.emi;

  const axisTextColor = isDark ? '#94a3b8' : '#475569';
  const gridStrokeColor = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.08)';

  const handleChartClick = (chartState: unknown) => {
    if (!onSelectMonths || !chartState || typeof chartState !== 'object') return;
    const stateObj = chartState as { activeLabel?: string | number };
    const clickedMonths = Number(stateObj.activeLabel);
    if (Number.isFinite(clickedMonths) && clickedMonths >= 6 && clickedMonths <= 60) {
      onSelectMonths(clickedMonths);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
      {/* Header + Mode Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t('Interest vs Tenure Analysis', 'ब्याज बनाम अवधि विश्लेषण')}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            <span className="font-mono tabular-nums">{formatINRShort(safeAmount)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{safeRoi}% p.a.</span>
            <span aria-hidden="true">·</span>
            <span>{t('Tap any point to jump tenure', 'अवधि चुनने के लिए ग्राफ पर टैप करें')}</span>
          </div>
        </div>

        <div
          role="group"
          aria-label="Chart View Mode"
          className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 self-start sm:self-auto"
        >
          <button
            type="button"
            onClick={() => setChartMode('curve')}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              chartMode === 'curve'
                ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t('Interest vs EMI Curve', 'ब्याज व EMI ग्राफ')}
          </button>
          <button
            type="button"
            onClick={() => setChartMode('breakdown')}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              chartMode === 'breakdown'
                ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t('Principal vs Interest', 'मूलधन बनाम ब्याज')}
          </button>
        </div>
      </div>

      {/* Live Numeric Readout Strip synced to Amount + Months Sliders */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 p-2.5 sm:p-3">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
            {t('Selected Tenure', 'चुनी गई अवधि')}
          </span>
          <strong className="font-mono text-sm sm:text-base font-black text-slate-900 dark:text-white tabular-nums">
            {currentPoint.months} {t('Mo', 'माह')}
          </strong>
        </div>

        <div className="rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-800/60 p-2.5 sm:p-3">
          <span className="text-[11px] font-medium text-teal-800 dark:text-teal-300 block">
            {t('Monthly EMI', 'मासिक EMI')}
          </span>
          <strong className="font-mono text-sm sm:text-base font-black text-teal-700 dark:text-teal-400 tabular-nums">
            {formatINR(currentPoint.emi)}
          </strong>
        </div>

        <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 p-2.5 sm:p-3">
          <span className="text-[11px] font-medium text-amber-900 dark:text-amber-300 block">
            {t('Total Interest', 'कुल ब्याज')} ({currentPoint.interestPct}%)
          </span>
          <strong className="font-mono text-sm sm:text-base font-black text-amber-800 dark:text-amber-400 tabular-nums">
            {formatINR(currentPoint.totalInterest)}
          </strong>
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 p-2.5 sm:p-3">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
            {t('Total Payable', 'कुल देय राशि')}
          </span>
          <strong className="font-mono text-sm sm:text-base font-black text-slate-900 dark:text-white tabular-nums">
            {formatINR(currentPoint.totalPayable)}
          </strong>
        </div>
      </div>

      {/* Recharts Interactive Canvas */}
      <div className="w-full h-[265px] sm:h-[290px] pt-1">
        {chartMode === 'curve' ? (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={curveData}
              margin={{ top: 10, right: 8, left: -6, bottom: 4 }}
              onClick={handleChartClick}
            >
              <defs>
                <linearGradient id="udaanInterestAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#d97706" stopOpacity={isDark ? 0.38 : 0.28} />
                  <stop offset="95%" stopColor="#d97706" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStrokeColor} />
              <XAxis
                dataKey="months"
                tickFormatter={(m) => `${m}m`}
                tick={{ fill: axisTextColor, fontSize: 11, fontFamily: 'monospace' }}
                axisLine={{ stroke: gridStrokeColor }}
                tickLine={false}
                minTickGap={16}
              />
              <YAxis
                yAxisId="left"
                tickFormatter={(v) => formatAxisINR(Number(v))}
                tick={{ fill: '#d97706', fontSize: 10.5, fontFamily: 'monospace' }}
                axisLine={false}
                tickLine={false}
                width={52}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                tickFormatter={(v) => formatAxisINR(Number(v))}
                tick={{ fill: '#0d9488', fontSize: 10.5, fontFamily: 'monospace' }}
                axisLine={false}
                tickLine={false}
                width={50}
              />
              <Tooltip
                content={<CustomTenureTooltip t={t} />}
                cursor={{ stroke: isDark ? '#475569' : '#cbd5e1', strokeWidth: 1.5 }}
              />
              <ReferenceLine
                x={selectedMonths}
                yAxisId="left"
                stroke={isDark ? '#38bdf8' : '#0f172a'}
                strokeDasharray="4 4"
                strokeWidth={1.5}
              />
              <Area
                yAxisId="left"
                type="monotone"
                dataKey="totalInterest"
                name={t('Total Interest', 'कुल ब्याज')}
                stroke="#d97706"
                strokeWidth={2.5}
                fill="url(#udaanInterestAreaGrad)"
                isAnimationActive={false}
                activeDot={{ r: 6, strokeWidth: 2, stroke: '#ffffff', fill: '#d97706' }}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="emi"
                name={t('Monthly EMI', 'मासिक EMI')}
                stroke="#0d9488"
                strokeWidth={2.25}
                dot={false}
                isAnimationActive={false}
                activeDot={{ r: 5, strokeWidth: 2, stroke: '#ffffff', fill: '#0d9488' }}
              />
              <ReferenceDot
                yAxisId="left"
                x={selectedMonths}
                y={currentPoint.totalInterest}
                r={5.5}
                fill="#d97706"
                stroke="#ffffff"
                strokeWidth={2}
              />
              <ReferenceDot
                yAxisId="right"
                x={selectedMonths}
                y={currentPoint.emi}
                r={5}
                fill="#0d9488"
                stroke="#ffffff"
                strokeWidth={2}
              />
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={breakdownData}
              margin={{ top: 10, right: 8, left: -4, bottom: 4 }}
              onClick={handleChartClick}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStrokeColor} />
              <XAxis
                dataKey="months"
                tickFormatter={(m) => `${m}m`}
                tick={{ fill: axisTextColor, fontSize: 11, fontFamily: 'monospace' }}
                axisLine={{ stroke: gridStrokeColor }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => formatAxisINR(Number(v))}
                tick={{ fill: axisTextColor, fontSize: 10.5, fontFamily: 'monospace' }}
                axisLine={false}
                tickLine={false}
                width={52}
              />
              <Tooltip
                content={<CustomTenureTooltip t={t} />}
                cursor={{ fill: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.04)' }}
              />
              <ReferenceLine
                x={selectedMonths}
                stroke={isDark ? '#38bdf8' : '#0f172a'}
                strokeDasharray="4 4"
                strokeWidth={1.5}
              />
              <Bar
                dataKey="principal"
                stackId="total"
                name={t('Principal', 'मूल राशि')}
                fill="#0f766e"
                radius={[0, 0, 4, 4]}
                isAnimationActive={false}
              />
              <Bar
                dataKey="totalInterest"
                stackId="total"
                name={t('Total Interest', 'कुल ब्याज')}
                fill="#f59e0b"
                radius={[6, 6, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Legend + Dynamic Tenure Trade-Off Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
        <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-300 font-medium">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 shrink-0" />
            <span>{t('Total Interest (₹)', 'कुल ब्याज (₹)')}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 shrink-0" />
            <span>
              {chartMode === 'curve'
                ? t('Monthly EMI (₹)', 'मासिक EMI (₹)')
                : t('Loan Principal (₹)', 'मूल राशि (₹)')}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-slate-500 dark:text-slate-400">
            <span className="w-3 border-t-2 border-dashed border-slate-900 dark:border-sky-400" />
            <span>{selectedMonths}m</span>
          </span>
        </div>

        <div className="text-slate-600 dark:text-slate-300 font-medium tabular-nums">
          {selectedMonths === 12 ? (
            <span>
              {t('12-month baseline selected · balanced interest cost', '12 माह बेसलाइन चुनी गई · संतुलित ब्याज खर्च')}
            </span>
          ) : selectedMonths > 12 ? (
            <span>
              {t('Vs 12m: EMI drops by', '12m की तुलना में EMI कम:')}{' '}
              <strong className="font-mono text-teal-700 dark:text-teal-400">{formatINR(emiDeltaVs12m)}/mo</strong>{' '}
              · {t('extra interest', 'अतिरिक्त ब्याज')}{' '}
              <strong className="font-mono text-amber-700 dark:text-amber-400">+{formatINR(interestDeltaVs12m)}</strong>
            </span>
          ) : (
            <span>
              {t('Vs 12m: You save', '12m की तुलना में बचत:')}{' '}
              <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                {formatINR(Math.abs(interestDeltaVs12m))}
              </strong>{' '}
              {t('in interest', 'ब्याज में')}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
