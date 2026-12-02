import React, { useEffect, useMemo, useState } from 'react';
import {
  CollectionCallOutcome,
  CollectionDpdBucket,
  CollectionFollowUpLog,
  LoanApplication,
  LoanRepaymentRecord,
  RegisteredClient,
} from '../../types/loan';
import {
  addCollectionLog,
  getApplications,
  getCollectionLogs,
  getLoanRepayments,
  getRegisteredClients,
  getWebsiteConfig,
} from '../../utils/storage';
import { formatDate, formatINR, formatINRShort } from '../../utils/formatters';
import {
  computeKfsAndSchedule,
  downloadLoanClosureNocPdf,
  downloadStatementOfAccountHd,
} from '../../utils/hdDocumentGenerator';
import { normalizeIndianWhatsAppNumber } from '../../utils/whatsappHelper';
import {
  AlertTriangle,
  Award,
  CalendarClock,
  CheckCircle2,
  Download,
  FileText,
  MessageCircle,
  MessageSquare,
  PhoneCall,
  Plus,
  Search,
  Send,
  UserCheck,
} from 'lucide-react';

interface AdminCollectionPanelProps {
  onOpenApplication: (app: LoanApplication) => void;
}

interface CollectionQueueItem {
  app: LoanApplication;
  client?: RegisteredClient;
  repayments: LoanRepaymentRecord[];
  emiAmount: number;
  tenureMonths: number;
  paidCount: number;
  pendingEmis: number;
  totalRepaidInr: number;
  outstandingInr: number;
  overdueDays: number;
  dpdBucket: CollectionDpdBucket;
  mandateStatus: string;
  latestLog?: CollectionFollowUpLog;
  smsInsightsCount: number;
  salarySmsCount: number;
  emiSmsCount: number;
}

function computeDpdMeta(app: LoanApplication, paidCount: number, tenureMonths: number): {
  overdueDays: number;
  dpdBucket: CollectionDpdBucket;
} {
  if (paidCount >= tenureMonths) {
    return { overdueDays: 0, dpdBucket: 'Upcoming / 0 DPD' };
  }
  const anchorIso =
    app.sanctionDetails?.disbursementDate ||
    app.sanctionDetails?.sanctionDate ||
    app.updatedAt ||
    app.createdAt;
  const anchorTime = new Date(anchorIso).getTime();
  if (Number.isNaN(anchorTime)) {
    return { overdueDays: 0, dpdBucket: 'Upcoming / 0 DPD' };
  }
  const daysSinceStart = Math.max(0, Math.floor((Date.now() - anchorTime) / (24 * 60 * 60 * 1000)));
  const expectedEmisDue = Math.min(tenureMonths, Math.floor(daysSinceStart / 30));
  const missedCount = Math.max(0, expectedEmisDue - paidCount);
  if (missedCount <= 0) {
    return { overdueDays: 0, dpdBucket: 'Upcoming / 0 DPD' };
  }
  const overdueDays = Math.max(1, daysSinceStart - paidCount * 30 - 30);
  const dpdBucket: CollectionDpdBucket =
    overdueDays > 30 ? '30+ DPD' : overdueDays >= 8 ? '8-30 DPD' : overdueDays >= 1 ? '1-7 DPD' : 'Upcoming / 0 DPD';
  return { overdueDays, dpdBucket };
}

function exportCollectionQueueCsv(items: CollectionQueueItem[], logs: CollectionFollowUpLog[]): void {
  const headers = [
    'Application ID',
    'Borrower Name',
    'Mobile',
    'City',
    'Partner',
    'Monthly EMI (INR)',
    'Paid EMIs',
    'Pending EMIs',
    'Total Repaid (INR)',
    'Outstanding Est (INR)',
    'DPD Bucket',
    'Overdue Days',
    'e-Mandate Status',
    'Last Call Outcome',
    'PTP Date',
    'Last Remark',
  ];

  const rows = items.map((item) => {
    const latest = item.latestLog || logs.find((l) => l.applicationId === item.app.id);
    return [
      item.app.id,
      item.app.customer.fullName,
      item.app.customer.mobile,
      item.app.customer.city,
      item.app.assignedPartner,
      item.emiAmount,
      item.paidCount,
      item.pendingEmis,
      item.totalRepaidInr,
      item.outstandingInr,
      item.dpdBucket,
      item.overdueDays,
      item.mandateStatus,
      latest?.outcome || 'No Call Logged',
      latest?.ptpDate || '',
      latest?.remark || '',
    ];
  });

  const csv = [headers, ...rows]
    .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `udaan-collection-queue-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const AdminCollectionPanel: React.FC<AdminCollectionPanelProps> = ({
  onOpenApplication,
}) => {
  const [apps, setApps] = useState<LoanApplication[]>(() => getApplications());
  const [clients, setClients] = useState<RegisteredClient[]>(() => getRegisteredClients());
  const [allRepayments, setAllRepayments] = useState<LoanRepaymentRecord[]>(() => getLoanRepayments());
  const [logs, setLogs] = useState<CollectionFollowUpLog[]>(() => getCollectionLogs());

  const [bucketFilter, setBucketFilter] = useState<'all' | CollectionDpdBucket | 'bounced_mandate'>('all');
  const [search, setSearch] = useState<string>('');
  const [selectedAppId, setSelectedAppId] = useState<string>('');

  // Follow-up form state
  const [outcome, setOutcome] = useState<CollectionCallOutcome>('Promise to Pay');
  const [ptpDate, setPtpDate] = useState<string>(
    new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [remark, setRemark] = useState<string>('');
  const [agentName, setAgentName] = useState<string>('Senior Recovery Officer');
  const [referenceContact, setReferenceContact] = useState<string>('');
  const [toast, setToast] = useState<string | null>(null);

  const loadAll = () => {
    setApps(getApplications());
    setClients(getRegisteredClients());
    setAllRepayments(getLoanRepayments());
    setLogs(getCollectionLogs());
  };

  useEffect(() => {
    loadAll();
    window.addEventListener('vittriddhi_storage_update', loadAll);
    return () => window.removeEventListener('vittriddhi_storage_update', loadAll);
  }, []);

  const cms = getWebsiteConfig();

  const queueItems = useMemo<CollectionQueueItem[]>(() => {
    const activeLoanApps = apps.filter(
      (a) => a.status === 'disbursed' || a.status === 'approved'
    );
    return activeLoanApps.map((app) => {
      const kfs = computeKfsAndSchedule(app, cms);
      const mob10 = app.customer.mobile.replace(/\D/g, '').slice(-10);
      const matchedClient = clients.find(
        (c) =>
          c.phone.replace(/\D/g, '').slice(-10) === mob10 ||
          c.email.trim().toLowerCase() === app.customer.email.trim().toLowerCase()
      );
      const reps = allRepayments.filter((r) => r.applicationId === app.id);
      const paidSet = new Set<number>();
      if (app.status === 'disbursed') {
        const baselinePaid = Math.min(
          kfs.tenureMonths,
          Math.min(3, Math.max(1, Math.floor(kfs.tenureMonths / 6)))
        );
        for (let i = 1; i <= baselinePaid; i += 1) paidSet.add(i);
      }
      reps.forEach((r) => (r.installmentNumbers || []).forEach((n) => paidSet.add(n)));

      const paidCount = Math.min(kfs.tenureMonths, paidSet.size);
      const pendingEmis = Math.max(0, kfs.tenureMonths - paidCount);
      const pgTotal = reps.reduce((s, r) => s + (Number(r.amountInr) || 0), 0);
      const baselinePaidInr =
        app.status === 'disbursed'
          ? Math.max(0, paidCount - reps.reduce((s, r) => s + (r.installmentNumbers?.length || 0), 0)) *
            kfs.monthlyEmi
          : 0;
      const totalRepaidInr = pgTotal + baselinePaidInr;
      const outstandingInr = Math.max(0, kfs.totalRepaymentAmount - totalRepaidInr);
      const dpd = computeDpdMeta(app, paidCount, kfs.tenureMonths);
      const latestLog = logs.find((l) => l.applicationId === app.id);

      return {
        app,
        client: matchedClient,
        repayments: reps,
        emiAmount: kfs.monthlyEmi,
        tenureMonths: kfs.tenureMonths,
        paidCount,
        pendingEmis,
        totalRepaidInr,
        outstandingInr,
        overdueDays: dpd.overdueDays,
        dpdBucket: dpd.dpdBucket,
        mandateStatus: app.disbursalChecklist?.eMandateStatus || 'Not Started',
        latestLog,
        smsInsightsCount: matchedClient?.syncedSmsRecords?.length || 0,
        salarySmsCount: matchedClient?.smsMetadataSummary?.salaryAlertsCount || 0,
        emiSmsCount: matchedClient?.smsMetadataSummary?.emiAlertsCount || 0,
      };
    });
  }, [apps, clients, allRepayments, logs, cms]);

  const filteredItems = useMemo(() => {
    return queueItems.filter((item) => {
      if (bucketFilter === 'bounced_mandate' && item.mandateStatus !== 'Bounced') return false;
      if (
        bucketFilter !== 'all' &&
        bucketFilter !== 'bounced_mandate' &&
        item.dpdBucket !== bucketFilter
      ) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${item.app.id} ${item.app.customer.fullName} ${item.app.customer.mobile} ${item.app.customer.city} ${item.app.assignedPartner}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [queueItems, bucketFilter, search]);

  const activeItem =
    filteredItems.find((i) => i.app.id === selectedAppId) ||
    queueItems.find((i) => i.app.id === selectedAppId) ||
    filteredItems[0];

  const stats = useMemo(() => {
    const upcoming = queueItems.filter((i) => i.dpdBucket === 'Upcoming / 0 DPD').length;
    const dpd1_7 = queueItems.filter((i) => i.dpdBucket === '1-7 DPD').length;
    const dpd8_30 = queueItems.filter((i) => i.dpdBucket === '8-30 DPD').length;
    const dpd30Plus = queueItems.filter((i) => i.dpdBucket === '30+ DPD').length;
    const bouncedMandates = queueItems.filter((i) => i.mandateStatus === 'Bounced').length;
    const ptpToday = logs.filter((l) => l.outcome === 'Promise to Pay').length;
    const totalOutstanding = queueItems.reduce((s, i) => s + i.outstandingInr, 0);
    return { upcoming, dpd1_7, dpd8_30, dpd30Plus, bouncedMandates, ptpToday, totalOutstanding };
  }, [queueItems, logs]);

  const handleLogFollowUp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;
    const cleanRemark = remark.trim() || `Follow-up call marked as ${outcome}.`;
    const log: CollectionFollowUpLog = {
      id: `COL-${Date.now().toString(36).toUpperCase()}-${Math.floor(10 + Math.random() * 89)}`,
      ownerUid: activeItem.app.ownerUid,
      applicationId: activeItem.app.id,
      clientId: activeItem.client?.id,
      borrowerName: activeItem.app.customer.fullName,
      phone: activeItem.app.customer.mobile,
      city: activeItem.app.customer.city,
      emiAmount: activeItem.emiAmount,
      overdueDays: activeItem.overdueDays,
      dpdBucket: activeItem.dpdBucket,
      outcome,
      ...(outcome === 'Promise to Pay' && ptpDate ? { ptpDate } : {}),
      remark: cleanRemark,
      agentName: agentName.trim() || 'Recovery Officer',
      ...(referenceContact.trim() ? { referenceContact: referenceContact.trim() } : {}),
      createdAt: new Date().toISOString(),
    };
    addCollectionLog(log);
    setRemark('');
    setReferenceContact('');
    setToast(`Logged "${outcome}" for ${activeItem.app.customer.fullName} (${activeItem.app.id}).`);
    setTimeout(() => setToast(null), 4000);
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="p-3 bg-slate-900 text-amber-300 border border-amber-400/50 rounded-xl text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Top DPD & Recovery KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
            Active Collection Book
          </span>
          <strong className="text-xl font-black font-mono text-slate-900 dark:text-white block">
            {formatINRShort(stats.totalOutstanding)}
          </strong>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {queueItems.length} Active / Sanctioned Accounts
          </span>
        </div>

        <div className="bg-emerald-50/70 dark:bg-emerald-950/35 p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 shadow-xs space-y-1">
          <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 block">
            Upcoming / 0 DPD
          </span>
          <strong className="text-xl font-black font-mono text-emerald-700 dark:text-emerald-400 block">
            {stats.upcoming} Accounts
          </strong>
          <span className="text-[11px] text-emerald-700 dark:text-emerald-300/90">
            On-Time Cycle
          </span>
        </div>

        <div className="bg-amber-50/70 dark:bg-amber-950/35 p-4 rounded-2xl border border-amber-200 dark:border-amber-800 shadow-xs space-y-1">
          <span className="text-[11px] font-bold text-amber-900 dark:text-amber-300 block">
            Early Overdue (1–7 DPD)
          </span>
          <strong className="text-xl font-black font-mono text-amber-800 dark:text-amber-400 block">
            {stats.dpd1_7} Accounts
          </strong>
          <span className="text-[11px] text-amber-800 dark:text-amber-300/90">
            Soft Telecaller Reminder
          </span>
        </div>

        <div className="bg-rose-50/70 dark:bg-rose-950/35 p-4 rounded-2xl border border-rose-200 dark:border-rose-800 shadow-xs space-y-1">
          <span className="text-[11px] font-bold text-rose-800 dark:text-rose-300 block">
            8–30 &amp; 30+ DPD Critical
          </span>
          <strong className="text-xl font-black font-mono text-rose-700 dark:text-rose-400 block">
            {stats.dpd8_30 + stats.dpd30Plus} Accounts
          </strong>
          <span className="text-[11px] text-rose-700 dark:text-rose-300/90">
            {stats.bouncedMandates} Bounced e-Mandates
          </span>
        </div>

        <div className="bg-slate-900 text-white p-4 rounded-2xl border border-slate-800 shadow-xs space-y-1">
          <span className="text-[11px] font-bold text-slate-400 block">
            PTP / Follow-Ups Logged
          </span>
          <strong className="text-xl font-black font-mono text-amber-400 block">
            {logs.length} Calls
          </strong>
          <span className="text-[11px] text-emerald-300">
            {stats.ptpToday} Promise-to-Pay Active
          </span>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Collection Queue List */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <PhoneCall className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>Collection Queue &amp; Overdue Aging Buckets</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Select any borrower loan account to view e-Mandate health, SMS clues &amp; log telecaller calls.
              </p>
            </div>
            <button
              type="button"
              onClick={() => exportCollectionQueueCsv(filteredItems, logs)}
              className="min-h-[36px] px-3 py-1.5 bg-amber-100 dark:bg-amber-950/60 hover:bg-amber-200 text-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-800 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 self-start"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Queue CSV</span>
            </button>
          </div>

          {/* Search & DPD Bucket Filters */}
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Loan ID, Borrower Name, Mobile, City or Partner..."
                className="w-full pl-8 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {(
                [
                  { id: 'all', label: `All (${queueItems.length})` },
                  { id: 'Upcoming / 0 DPD', label: `0 DPD (${stats.upcoming})` },
                  { id: '1-7 DPD', label: `1-7 DPD (${stats.dpd1_7})` },
                  { id: '8-30 DPD', label: `8-30 DPD (${stats.dpd8_30})` },
                  { id: '30+ DPD', label: `30+ DPD (${stats.dpd30Plus})` },
                  { id: 'bounced_mandate', label: `Mandate Bounced (${stats.bouncedMandates})` },
                ] as const
              ).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBucketFilter(b.id)}
                  className={`px-2.5 py-1.5 rounded-lg font-bold transition-colors ${
                    bucketFilter === b.id
                      ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-8 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500">
              No sanctioned or disbursed loan accounts match the selected filter.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[580px] overflow-y-auto pr-1">
              {filteredItems.map((item) => {
                const isSelected = activeItem?.app.id === item.app.id;
                return (
                  <button
                    key={item.app.id}
                    type="button"
                    onClick={() => setSelectedAppId(item.app.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all space-y-2 text-xs ${
                      isSelected
                        ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/25 shadow-xs'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 hover:border-amber-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="text-sm font-black text-slate-900 dark:text-white">
                            {item.app.customer.fullName}
                          </strong>
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {item.app.id}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 block">
                          +91 {item.app.customer.mobile} · {item.app.customer.city} · {item.app.assignedPartner}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-black shrink-0 ${
                          item.dpdBucket === 'Upcoming / 0 DPD'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                            : item.dpdBucket === '1-7 DPD'
                            ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                        }`}
                      >
                        {item.dpdBucket}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-200/70 dark:border-slate-800">
                      <span className="font-mono">
                        EMI: <strong className="text-slate-900 dark:text-white">{formatINR(item.emiAmount)}</strong> ·{' '}
                        {item.paidCount}/{item.tenureMonths} Paid
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            item.mandateStatus === 'Verified Active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : item.mandateStatus === 'Bounced'
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          e-NACH: {item.mandateStatus}
                        </span>
                        {item.latestLog && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 text-[10px] font-bold">
                            {item.latestLog.outcome}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Telecaller Action Console + History + NOC/SOA Downloads */}
        <div className="lg:col-span-5 space-y-4">
          {activeItem ? (
            <>
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
                      Telecaller Recovery Desk
                    </span>
                    <h4 className="text-base font-black text-slate-900 dark:text-white">
                      {activeItem.app.customer.fullName}
                    </h4>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      +91 {activeItem.app.customer.mobile} · {activeItem.app.id}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={`tel:+91${activeItem.app.customer.mobile.replace(/\D/g, '').slice(-10)}`}
                      className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-400 font-bold inline-flex items-center gap-1"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>Call</span>
                    </a>
                    <a
                      href={`https://api.whatsapp.com/send?phone=${normalizeIndianWhatsAppNumber(
                        activeItem.app.customer.mobile
                      )}&text=${encodeURIComponent(
                        `Namaste ${activeItem.app.customer.fullName.split(' ')[0] || activeItem.app.customer.fullName}, reminder from Udaan Finance regarding your EMI of ${formatINR(
                          activeItem.emiAmount
                        )} for Loan ${activeItem.app.id}. Complete instant UPI repayment inside My Loan Vault to avoid late penal impact.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </a>
                  </div>
                </div>

                {/* SMS & e-Mandate Quick Intel */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] text-slate-500 block">Outstanding / EMI</span>
                    <strong className="font-mono text-slate-900 dark:text-white block">
                      {formatINR(activeItem.outstandingInr)}
                    </strong>
                    <span className="text-[10px] text-slate-500">
                      EMI {formatINR(activeItem.emiAmount)} · {activeItem.pendingEmis} left
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] text-slate-500 flex items-center gap-1">
                      <MessageSquare className="w-3 h-3 text-emerald-600" />
                      <span>SMS Vault Clues</span>
                    </span>
                    <strong className="font-mono text-slate-900 dark:text-white block">
                      {activeItem.smsInsightsCount} Synced SMS
                    </strong>
                    <span className="text-[10px] text-slate-500">
                      {activeItem.salarySmsCount} Salary · {activeItem.emiSmsCount} EMI alerts
                    </span>
                  </div>
                </div>

                {activeItem.mandateStatus === 'Bounced' && (
                  <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <strong>e-NACH Auto-Debit Bounced:</strong>{' '}
                      {activeItem.app.disbursalChecklist?.eMandateBounceReason ||
                        'Mandate returned unpaid. Pitch UPI Repayment Link or re-register NPCI e-Mandate.'}
                    </div>
                  </div>
                )}

                {/* Quick Documents & Loan File Open */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenApplication(activeItem.app)}
                    className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] inline-flex items-center gap-1"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Open Loan Decision</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadStatementOfAccountHd(activeItem.app, cms, Math.max(1, activeItem.paidCount));
                      setToast(`Statement of Account (SOA) downloaded for ${activeItem.app.id}.`);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-[11px] inline-flex items-center gap-1"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>SOA PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const lastUtr =
                        activeItem.repayments[0]?.utr ||
                        activeItem.app.sanctionDetails?.disbursementUtr ||
                        'SETTLED-IN-FULL';
                      downloadLoanClosureNocPdf(activeItem.app, cms, activeItem.totalRepaidInr, lastUtr);
                      setToast(`Official Closure NOC generated for ${activeItem.app.id}.`);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-300 font-bold text-[11px] inline-flex items-center gap-1"
                  >
                    <Award className="w-3.5 h-3.5" />
                    <span>Issue Closure NOC</span>
                  </button>
                </div>

                {/* Call Follow-Up Logger Form */}
                <form onSubmit={handleLogFollowUp} className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <h5 className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 text-amber-600" />
                    <span>Log Collection Call Outcome</span>
                  </h5>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                        Call Disposition
                      </label>
                      <select
                        value={outcome}
                        onChange={(e) => setOutcome(e.target.value as CollectionCallOutcome)}
                        className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      >
                        <option value="Promise to Pay">Promise to Pay (PTP)</option>
                        <option value="Ringing / No Answer">Ringing / No Answer</option>
                        <option value="Switched Off">Switched Off / Unreachable</option>
                        <option value="Callback Requested">Callback Requested</option>
                        <option value="Paid / Settled">Paid / UTR Confirmed</option>
                        <option value="Escalated / Legal">Escalated / Field Visit</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                        {outcome === 'Promise to Pay' ? 'PTP Committed Date' : 'Telecaller Name'}
                      </label>
                      {outcome === 'Promise to Pay' ? (
                        <input
                          type="date"
                          value={ptpDate}
                          onChange={(e) => setPtpDate(e.target.value)}
                          className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                        />
                      ) : (
                        <input
                          type="text"
                          value={agentName}
                          onChange={(e) => setAgentName(e.target.value)}
                          className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                        />
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={agentName}
                      onChange={(e) => setAgentName(e.target.value)}
                      placeholder="Agent / RM Name"
                      className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    />
                    <input
                      type="text"
                      value={referenceContact}
                      onChange={(e) => setReferenceContact(e.target.value)}
                      placeholder="Ref Contact / Alternate Ph (optional)"
                      className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    />
                  </div>

                  <textarea
                    rows={2}
                    value={remark}
                    onChange={(e) => setRemark(e.target.value)}
                    placeholder="Enter borrower response, salary date commitment, or UPI payment UTR note..."
                    className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />

                  <button
                    type="submit"
                    className="w-full min-h-[38px] bg-slate-900 hover:bg-slate-800 text-amber-400 font-black rounded-xl inline-flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Save Collection Follow-Up Log</span>
                  </button>
                </form>
              </div>

              {/* Follow-Up Timeline for Selected Loan */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-xs text-xs">
                <h5 className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-amber-600" />
                  <span>Follow-Up History ({activeItem.app.id})</span>
                </h5>
                {logs.filter((l) => l.applicationId === activeItem.app.id).length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    No telecaller remarks logged yet for this loan account.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {logs
                      .filter((l) => l.applicationId === activeItem.app.id)
                      .map((l) => (
                        <div
                          key={l.id}
                          className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-950 font-bold text-[10px]">
                              {l.outcome}
                            </span>
                            <span className="text-[10px] font-mono text-slate-500">
                              {formatDate(l.createdAt)}
                            </span>
                          </div>
                          <p className="text-slate-700 dark:text-slate-300">{l.remark}</p>
                          <div className="text-[10px] text-slate-500 flex flex-wrap gap-2">
                            <span>By: {l.agentName}</span>
                            {l.ptpDate && <span>· PTP Date: {l.ptpDate}</span>}
                            {l.referenceContact && <span>· Ref: {l.referenceContact}</span>}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
              Select a loan account from the Collection Queue to view telecaller tools.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
