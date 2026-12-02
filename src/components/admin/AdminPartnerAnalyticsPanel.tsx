import React, { useMemo, useState } from 'react';
import { LendingPartnerInfo, LoanApplication } from '../../types/loan';
import { getApplications, getPartnersConfig } from '../../utils/storage';
import { formatINR, formatINRShort } from '../../utils/formatters';
import { PartnerLogo } from '../common/BankLogos';
import {
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  IndianRupee,
  Landmark,
  TrendingUp,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Cell,
} from 'recharts';

const DEFAULT_PAYOUT_PCT: Record<string, number> = {
  'Aditya Birla Capital': 1.85,
  'Axis Bank': 1.6,
  'Bajaj Finserv': 2.0,
  'Piramal Finance': 2.25,
  'Muthoot Finance': 2.5,
  'Si Creva Capital': 3.0,
  'Home Credit': 2.75,
  'TVS Credit': 2.4,
  'Tata Capital': 1.75,
  'Direct NBFC Pool': 2.5,
};

function parseDsaPayoutPct(slab?: string, partnerName?: string): number {
  if (slab) {
    const matches = slab.match(/\d+(\.\d+)?/g);
    if (matches && matches.length > 0) {
      const nums = matches.map(Number).filter((n) => n > 0 && n <= 12);
      if (nums.length >= 2) {
        return Number(((nums[0] + nums[1]) / 2).toFixed(2));
      }
      if (nums.length === 1) {
        return Number(nums[0].toFixed(2));
      }
    }
  }
  return (partnerName && DEFAULT_PAYOUT_PCT[partnerName]) || 2.0;
}

export const AdminPartnerAnalyticsPanel: React.FC = () => {
  const applications: LoanApplication[] = getApplications();
  const partners: LendingPartnerInfo[] = getPartnersConfig();

  const [segmentFilter, setSegmentFilter] = useState<'all' | 'prime' | 'inclusion'>('all');
  const [sortBy, setSortBy] = useState<'commission' | 'volume' | 'conversion' | 'files'>('commission');

  const rows = useMemo(() => {
    return partners
      .filter((p) => {
        if (segmentFilter === 'prime') return p.minCibil >= 650;
        if (segmentFilter === 'inclusion') return p.minCibil < 650;
        return true;
      })
      .map((partner) => {
        const files = applications.filter((a) => a.assignedPartner === partner.name);
        const approvedOrDisbursed = files.filter(
          (a) => a.status === 'approved' || a.status === 'disbursed'
        );
        const disbursedFiles = files.filter((a) => a.status === 'disbursed');
        const rejectedFiles = files.filter((a) => a.status === 'rejected');
        const inProgressFiles = files.filter(
          (a) =>
            a.status === 'submitted' ||
            a.status === 'docs_verified' ||
            a.status === 'sent_to_partner' ||
            a.status === 'underwriting'
        );

        const totalFiles = files.length;
        const conversionPct =
          totalFiles > 0 ? Math.round((approvedOrDisbursed.length / totalFiles) * 100) : 0;

        const sanctionedVolume = approvedOrDisbursed.reduce(
          (sum, a) => sum + (a.sanctionDetails?.sanctionedAmount || a.loanRequest.requestedAmount),
          0
        );
        const disbursedVolume = disbursedFiles.reduce(
          (sum, a) =>
            sum +
            (a.sanctionDetails?.disbursedAmount ||
              a.sanctionDetails?.sanctionedAmount ||
              a.loanRequest.requestedAmount),
          0
        );
        const pipelineVolume = files.reduce((sum, a) => sum + a.loanRequest.requestedAmount, 0);

        const avgTicket =
          approvedOrDisbursed.length > 0
            ? Math.round(sanctionedVolume / approvedOrDisbursed.length)
            : files.length > 0
            ? Math.round(pipelineVolume / files.length)
            : 0;

        const avgRoi =
          approvedOrDisbursed.length > 0
            ? Number(
                (
                  approvedOrDisbursed.reduce(
                    (s, a) => s + (a.sanctionDetails?.approvedRoi || 12.5),
                    0
                  ) / approvedOrDisbursed.length
                ).toFixed(2)
              )
            : 0;

        const payoutPct = parseDsaPayoutPct(partner.dsaPayoutSlab, partner.name);
        const estPayoutEarned = Math.round((sanctionedVolume * payoutPct) / 100);
        const realizedPayout = Math.round((disbursedVolume * payoutPct) / 100);

        return {
          partner,
          totalFiles,
          approvedCount: approvedOrDisbursed.length,
          disbursedCount: disbursedFiles.length,
          rejectedCount: rejectedFiles.length,
          inProgressCount: inProgressFiles.length,
          conversionPct,
          sanctionedVolume,
          disbursedVolume,
          pipelineVolume,
          avgTicket,
          avgRoi,
          payoutPct,
          estPayoutEarned,
          realizedPayout,
        };
      })
      .sort((a, b) => {
        if (sortBy === 'volume') return b.sanctionedVolume - a.sanctionedVolume || b.pipelineVolume - a.pipelineVolume;
        if (sortBy === 'conversion') return b.conversionPct - a.conversionPct || b.approvedCount - a.approvedCount;
        if (sortBy === 'files') return b.totalFiles - a.totalFiles;
        return b.estPayoutEarned - a.estPayoutEarned || b.totalFiles - a.totalFiles;
      });
  }, [partners, applications, segmentFilter, sortBy]);

  const summary = useMemo(() => {
    const totalLogged = rows.reduce((s, r) => s + r.totalFiles, 0);
    const totalApproved = rows.reduce((s, r) => s + r.approvedCount, 0);
    const totalSanctionedVol = rows.reduce((s, r) => s + r.sanctionedVolume, 0);
    const totalProjectedPayout = rows.reduce((s, r) => s + r.estPayoutEarned, 0);
    const totalRealizedPayout = rows.reduce((s, r) => s + r.realizedPayout, 0);
    const overallConv = totalLogged > 0 ? Math.round((totalApproved / totalLogged) * 100) : 0;
    return {
      totalLogged,
      totalApproved,
      totalSanctionedVol,
      totalProjectedPayout,
      totalRealizedPayout,
      overallConv,
    };
  }, [rows]);

  const maxVolumeBar = Math.max(1, ...rows.map((r) => Math.max(r.sanctionedVolume, r.pipelineVolume)));

  const handleExportPartnerCsv = () => {
    const headers = [
      'Partner Name',
      'Category',
      'Min CIBIL',
      'TAT SLA',
      'Files Routed',
      'Approved + Disbursed',
      'Declined',
      'Conversion (%)',
      'Pipeline Volume (INR)',
      'Sanctioned Volume (INR)',
      'Disbursed Volume (INR)',
      'Avg Ticket (INR)',
      'DSA Slab (%)',
      'Projected Payout (INR)',
      'Realized Disbursed Payout (INR)',
    ];

    const csvRows = rows.map((r) => [
      `"${r.partner.name}"`,
      r.partner.minCibil < 650 ? '500+ Inclusion' : 'Prime / Standard',
      r.partner.minCibil,
      `"${r.partner.turnaroundTime}"`,
      r.totalFiles,
      r.approvedCount,
      r.rejectedCount,
      r.conversionPct,
      r.pipelineVolume,
      r.sanctionedVolume,
      r.disbursedVolume,
      r.avgTicket,
      r.payoutPct,
      r.estPayoutEarned,
      r.realizedPayout,
    ]);

    const content = [headers.join(','), ...csvRows.map((x) => x.join(','))].join('\n');
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `udaan_partner_payout_analytics_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header Command Banner */}
      <div className="bg-slate-950 text-white rounded-2xl p-5 sm:p-6 border border-amber-400/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-amber-400 font-bold uppercase tracking-wider">
            <BarChart3 className="w-4 h-4" />
            <span>Institutional Partner Conversion &amp; DSA Payout Intelligence</span>
          </div>
          <h2 className="text-lg sm:text-2xl font-black tracking-tight">
            Partner-Wise Approval Conversion, TAT SLA &amp; Agency Commission Analytics
          </h2>
          <p className="text-xs text-slate-300 max-w-2xl">
            Live funnel metrics across all 8 banking/NBFC desks — compare sanction conversion efficiency, ticket sizes, and realized DSA payouts against custom slabs.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportPartnerCsv}
          className="min-h-[44px] px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-xl flex items-center justify-center gap-2 shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Export Partner Analytics CSV</span>
        </button>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Active Lending Desks</span>
          <div className="flex items-baseline justify-between">
            <strong className="text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums">
              {rows.filter((r) => r.partner.isActive !== false).length} / {rows.length}
            </strong>
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{summary.totalLogged} Files</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-xl border border-emerald-200 dark:border-emerald-800 shadow-xs space-y-1">
          <span className="text-xs text-emerald-800 dark:text-emerald-300 font-semibold block">Approval Conversion Rate</span>
          <div className="flex items-baseline justify-between">
            <strong className="text-xl sm:text-2xl font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
              {summary.overallConv}%
            </strong>
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">{summary.totalApproved} Approved</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Sanctioned &amp; Disbursed Vol</span>
          <div className="flex items-baseline justify-between">
            <strong className="text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums">
              {formatINRShort(summary.totalSanctionedVol)}
            </strong>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Gross Credit</span>
          </div>
        </div>

        <div className="bg-amber-50 dark:bg-amber-950/40 p-4 sm:p-5 rounded-xl border border-amber-300 dark:border-amber-800 shadow-xs space-y-1">
          <span className="text-xs text-amber-950 dark:text-amber-300 font-bold block">Projected Agency DSA Payout</span>
          <div className="flex items-baseline justify-between">
            <strong className="text-xl sm:text-2xl font-black font-mono text-emerald-800 dark:text-emerald-400 tabular-nums">
              {formatINR(summary.totalProjectedPayout)}
            </strong>
            <span className="text-[11px] font-mono text-amber-900 dark:text-amber-300 font-semibold">
              {formatINRShort(summary.totalRealizedPayout)} Realized
            </span>
          </div>
        </div>
      </div>

      {/* Interactive Recharts Analytics: Conversion Funnel + Partner Comparison */}
      {(() => {
        const funnelData = [
          { stage: 'Submitted', count: applications.length, fill: '#64748b' },
          {
            stage: 'Docs Verified',
            count: applications.filter((a) =>
              ['docs_verified', 'sent_to_partner', 'underwriting', 'approved', 'disbursed'].includes(a.status)
            ).length,
            fill: '#0284c7',
          },
          {
            stage: 'Underwriting',
            count: applications.filter((a) =>
              ['sent_to_partner', 'underwriting', 'approved', 'disbursed'].includes(a.status)
            ).length,
            fill: '#d97706',
          },
          {
            stage: 'Sanctioned',
            count: applications.filter((a) => ['approved', 'disbursed'].includes(a.status)).length,
            fill: '#059669',
          },
          {
            stage: 'Disbursed',
            count: applications.filter((a) => a.status === 'disbursed').length,
            fill: '#047857',
          },
        ];

        const partnerChartData = rows.slice(0, 8).map((r) => ({
          partner: r.partner.name.replace(' Capital', '').replace(' Finance', ''),
          Approved: r.approvedCount,
          InProcess: r.inProgressCount,
          Declined: r.rejectedCount,
        }));

        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Lead-to-Disbursal Conversion Funnel</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Stage drop-off progression across {applications.length} live loan files
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  {summary.overallConv}% Overall
                </span>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={funnelData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '10px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="count" name="Files" radius={[6, 6, 0, 0]}>
                      {funnelData.map((entry) => (
                        <Cell key={entry.stage} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <BarChart3 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>Partner Approval vs Declined Breakdown</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Side-by-side underwriting outcomes across filtered lenders
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300">
                  Top {partnerChartData.length}
                </span>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={partnerChartData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="partner" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '10px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="Approved" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="InProcess" name="In Process" stackId="a" fill="#f59e0b" />
                    <Bar dataKey="Declined" stackId="a" fill="#ef4444" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Filters & Sorting Toolbar */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all' as const, label: 'All Lending Partners' },
            { id: 'prime' as const, label: 'Prime Banks & Tier-A (650+)' },
            { id: 'inclusion' as const, label: '500+ Inclusion NBFCs' },
          ].map((seg) => (
            <button
              key={seg.id}
              type="button"
              onClick={() => setSegmentFilter(seg.id)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg font-bold transition-colors ${
                segmentFilter === seg.id
                  ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {seg.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-slate-500 dark:text-slate-400 font-semibold">Sort by:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="min-h-[38px] px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-bold text-slate-900 dark:text-white text-xs"
          >
            <option value="commission">Projected DSA Commission</option>
            <option value="volume">Sanctioned Volume</option>
            <option value="conversion">Approval Conversion %</option>
            <option value="files">Files Routed</option>
          </select>
        </div>
      </div>

      {/* Visual Funnel & Volume Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rows.map((r) => {
          const volShareWidth = Math.max(
            6,
            Math.round(((r.sanctionedVolume || r.pipelineVolume) / maxVolumeBar) * 100)
          );
          return (
            <div
              key={r.partner.id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3 shadow-xs hover:border-amber-300 dark:hover:border-amber-600 transition-colors"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-block dark:bg-white dark:px-2 dark:py-0.5 dark:rounded-lg">
                    <PartnerLogo partner={r.partner.name} size="sm" variant="full" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-semibold">Min CIBIL {r.partner.minCibil}+</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                      {r.partner.turnaroundTime}
                    </span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Est. DSA Payout</span>
                  <strong className="font-mono text-base font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatINR(r.estPayoutEarned)}
                  </strong>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 block">
                    Slab: {r.payoutPct.toFixed(2)}%
                  </span>
                </div>
              </div>

              {/* Dual Progress Bars: Conversion & Volume */}
              <div className="grid grid-cols-2 gap-3 text-[11px]">
                <div className="space-y-1">
                  <div className="flex justify-between font-bold">
                    <span className="text-slate-600 dark:text-slate-400">Approval Conversion</span>
                    <span className="font-mono text-emerald-700 dark:text-emerald-400">{r.conversionPct}%</span>
                  </div>
                  <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full"
                      style={{ width: `${Math.max(r.totalFiles > 0 ? 6 : 0, r.conversionPct)}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between font-bold">
                    <span className="text-slate-600 dark:text-slate-400">Volume Strength</span>
                    <span className="font-mono text-slate-900 dark:text-white">
                      {formatINRShort(r.sanctionedVolume || r.pipelineVolume)}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400 rounded-full"
                      style={{ width: `${r.totalFiles > 0 ? volShareWidth : 0}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                <div>
                  <span className="text-slate-400 block">Routed</span>
                  <strong className="font-mono text-slate-900 dark:text-white">{r.totalFiles}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Approved</span>
                  <strong className="font-mono text-emerald-700 dark:text-emerald-400">{r.approvedCount}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">In Process</span>
                  <strong className="font-mono text-amber-700 dark:text-amber-400">{r.inProgressCount}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Avg Ticket</span>
                  <strong className="font-mono text-slate-900 dark:text-white tabular-nums">
                    {r.avgTicket > 0 ? formatINRShort(r.avgTicket) : '—'}
                  </strong>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Detailed Institutional Payout & SLA Matrix Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Complete Partner Conversion &amp; Payout Reconciliation Table
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            {rows.length} Partners Shown
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-bold">
              <tr>
                <th className="py-3 px-4">Partner Desk</th>
                <th className="py-3 px-3 text-center">Files</th>
                <th className="py-3 px-3 text-center">Approved</th>
                <th className="py-3 px-3 text-center">Declined</th>
                <th className="py-3 px-3 text-center">Conv %</th>
                <th className="py-3 px-3 text-right">Sanctioned Vol</th>
                <th className="py-3 px-3 text-right">Disbursed Vol</th>
                <th className="py-3 px-3 text-right">Slab</th>
                <th className="py-3 px-4 text-right">Projected Payout</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((r) => (
                <tr key={r.partner.id} className="hover:bg-amber-50/30 dark:hover:bg-slate-800/50">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="inline-block dark:bg-white dark:px-2 dark:py-0.5 dark:rounded-lg">
                      <PartnerLogo partner={r.partner.name} size="sm" variant="full" />
                    </div>
                  </td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-slate-900 dark:text-white">{r.totalFiles}</td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-emerald-700 dark:text-emerald-400">{r.approvedCount}</td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-rose-600 dark:text-rose-400">{r.rejectedCount}</td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-slate-900 dark:text-white">{r.conversionPct}%</td>
                  <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                    {formatINRShort(r.sanctionedVolume)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatINRShort(r.disbursedVolume)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-600 dark:text-slate-400">{r.payoutPct.toFixed(2)}%</td>
                  <td className="py-3 px-4 text-right font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatINR(r.estPayoutEarned)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
