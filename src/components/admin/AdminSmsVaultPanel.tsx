import React, { useEffect, useMemo, useState } from 'react';
import {
  AppAdminConfig,
  LoanApplication,
  RegisteredClient,
  SmsCategory,
  SmsMetadataItem,
} from '../../types/loan';
import {
  addClientNotification,
  getAppConfig,
  getApplications,
  getRegisteredClients,
  saveAppConfig,
  updateRegisteredClient,
} from '../../utils/storage';
import { formatDate, formatINR } from '../../utils/formatters';
import { normalizeIndianWhatsAppNumber } from '../../utils/whatsappHelper';
import {
  CheckCircle2,
  Download,
  FilePlus2,
  Lock,
  MessageCircle,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Smartphone,
  Trash2,
  Unlock,
  ExternalLink,
  Ban,
  Check,
} from 'lucide-react';

interface AdminSmsVaultPanelProps {
  onOpenApplication?: (app: LoanApplication) => void;
  onCreateLoanForClient?: (client: RegisteredClient) => void;
}

type SmsVaultFilter = 'approved' | 'all' | 'verified_locked' | 'resync_pending' | 'declined_revoked';

const CATEGORY_BADGE_MAP: Record<SmsCategory, string> = {
  'Salary Credit':
    'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  'Loan EMI':
    'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  'Bank Credit/Debit':
    'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800',
  'UPI / Payment':
    'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
  'OTP / KYC':
    'bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  'Other Alert':
    'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
};

export const AdminSmsVaultPanel: React.FC<AdminSmsVaultPanelProps> = ({
  onOpenApplication,
  onCreateLoanForClient,
}) => {
  const [clients, setClients] = useState<RegisteredClient[]>(() => getRegisteredClients());
  const [applications, setApplications] = useState<LoanApplication[]>(() => getApplications());
  const [appConfig, setAppConfig] = useState<AppAdminConfig>(() => getAppConfig());

  const [filterTab, setFilterTab] = useState<SmsVaultFilter>('approved');
  const [categoryFilter, setCategoryFilter] = useState<'all' | SmsCategory>('all');
  const [search, setSearch] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [adminNoteDraft, setAdminNoteDraft] = useState<string>('');
  const [limitEditValue, setLimitEditValue] = useState<string>('');
  const [editingLimit, setEditingLimit] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const reload = () => {
    setClients(getRegisteredClients());
    setApplications(getApplications());
    setAppConfig(getAppConfig());
  };

  useEffect(() => {
    reload();
    window.addEventListener('vittriddhi_storage_update', reload);
    return () => window.removeEventListener('vittriddhi_storage_update', reload);
  }, []);

  const flashToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const approvedClients = useMemo(
    () => clients.filter((c) => c.smsPermissionStatus === 'Approved'),
    [clients]
  );

  const totalSyncedCount = useMemo(
    () =>
      approvedClients.reduce(
        (sum, c) => sum + (Array.isArray(c.syncedSmsRecords) ? c.syncedSmsRecords.length : 0),
        0
      ),
    [approvedClients]
  );

  const totalSalaryAlerts = useMemo(
    () =>
      approvedClients.reduce(
        (sum, c) => sum + (c.smsMetadataSummary?.salaryAlertsCount || 0),
        0
      ),
    [approvedClients]
  );

  const totalEmiAlerts = useMemo(
    () =>
      approvedClients.reduce(
        (sum, c) => sum + (c.smsMetadataSummary?.emiAlertsCount || 0),
        0
      ),
    [approvedClients]
  );

  const verifiedLockedCount = useMemo(
    () => clients.filter((c) => Boolean(c.smsAdminVerified)).length,
    [clients]
  );

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients
      .filter((c) => {
        const st = c.smsPermissionStatus || 'Not Asked';
        if (filterTab === 'approved' && st !== 'Approved') return false;
        if (filterTab === 'verified_locked' && !c.smsAdminVerified) return false;
        if (filterTab === 'resync_pending') {
          if (!c.smsSyncRequestedAt) return false;
          const pending =
            !c.smsLastSyncedAt ||
            new Date(c.smsSyncRequestedAt).getTime() > new Date(c.smsLastSyncedAt).getTime();
          if (!pending) return false;
        }
        if (
          filterTab === 'declined_revoked' &&
          st !== 'Declined' &&
          st !== 'Revoked by Admin'
        ) {
          return false;
        }

        const records = Array.isArray(c.syncedSmsRecords) ? c.syncedSmsRecords : [];
        if (categoryFilter !== 'all' && !records.some((r) => r.category === categoryFilter)) {
          return false;
        }

        if (q) {
          const name = `${c.firstName} ${c.lastName}`.toLowerCase();
          const smsMatch = records.some(
            (r) =>
              r.sender.toLowerCase().includes(q) ||
              r.snippet.toLowerCase().includes(q) ||
              r.category.toLowerCase().includes(q)
          );
          if (
            !name.includes(q) &&
            !c.phone.includes(q) &&
            !c.id.toLowerCase().includes(q) &&
            !c.city.toLowerCase().includes(q) &&
            !(c.panNumber || '').toLowerCase().includes(q) &&
            !smsMatch
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        const ta = new Date(a.smsLastSyncedAt || a.smsPermissionGrantedAt || a.createdAt).getTime();
        const tb = new Date(b.smsLastSyncedAt || b.smsPermissionGrantedAt || b.createdAt).getTime();
        return tb - ta;
      });
  }, [clients, filterTab, categoryFilter, search]);

  const selectedClient = useMemo(() => {
    if (filteredClients.length === 0) return undefined;
    return filteredClients.find((c) => c.id === selectedClientId) || filteredClients[0];
  }, [filteredClients, selectedClientId]);

  useEffect(() => {
    if (selectedClient) {
      setAdminNoteDraft(selectedClient.smsAdminNote || '');
      setLimitEditValue(String(selectedClient.preApprovedLimit || 0));
      setEditingLimit(false);
    }
  }, [selectedClient?.id]);

  const selectedClientApps = useMemo(() => {
    if (!selectedClient) return [];
    const p10 = selectedClient.phone.replace(/\D/g, '').slice(-10);
    const em = selectedClient.email.trim().toLowerCase();
    return applications.filter(
      (a) =>
        (p10.length === 10 && a.customer.mobile.replace(/\D/g, '').slice(-10) === p10) ||
        (em && a.customer.email.trim().toLowerCase() === em)
    );
  }, [applications, selectedClient]);

  const handleToggleInstallSmsPrompt = () => {
    const current = appConfig.requireSmsPermissionOnInstall !== false;
    const next: AppAdminConfig = { ...appConfig, requireSmsPermissionOnInstall: !current };
    saveAppConfig(next);
    setAppConfig(next);
    flashToast(
      `Install-Time SMS Permission Prompt: ${next.requireSmsPermissionOnInstall ? 'ENABLED ✓' : 'DISABLED'}`
    );
  };

  const handleToggleSmsAdminLock = (c: RegisteredClient) => {
    const nextLocked = !c.smsAdminVerified;
    updateRegisteredClient(c.id, { smsAdminVerified: nextLocked });
    flashToast(
      nextLocked
        ? `SMS metadata Verified & Locked for ${c.firstName} (client cannot modify).`
        : `SMS metadata Unlocked for ${c.firstName} — client can sync again.`
    );
  };

  const handleRequestClientReSync = (c: RegisteredClient) => {
    const now = new Date().toISOString();
    updateRegisteredClient(c.id, {
      smsSyncRequestedAt: now,
      smsAdminVerified: false,
      ...(c.smsPermissionStatus === 'Revoked by Admin' ? { smsPermissionStatus: 'Not Asked' } : {}),
    });
    const linkedApp = applications.find(
      (a) =>
        a.customer.mobile.replace(/\D/g, '').slice(-10) === c.phone.replace(/\D/g, '').slice(-10)
    );
    addClientNotification({
      id: `NTF-SMS-SYNC-${Date.now().toString().slice(-6)}`,
      ownerUid: c.ownerUid,
      applicationId: linkedApp?.id || c.id,
      clientName: `${c.firstName} ${c.lastName}`.trim(),
      clientEmail: c.email,
      clientPhone: c.phone,
      partnerName: 'Udaan Finance Desk',
      title: 'Action Required: Sync Latest Bank / Salary SMS Metadata',
      message: `Dear ${c.firstName}, Udaan Finance Credit Underwriting Desk has requested a fresh SMS verification sync for your profile (${c.id}). Please open the app to confirm SMS permission or sync your latest Bank/Salary/EMI alert.`,
      emailSubject: `[ACTION] Fresh SMS Metadata Sync Requested · ${c.id}`,
      emailHighlights: [
        'Requested by: Udaan Finance Master Admin Credit Desk',
        'Purpose: Fast Salary & EMI Verification for Higher Approval Limit',
      ],
      channel: 'Portal + Official Email + SMS',
      stage: linkedApp?.status || 'underwriting',
      createdAt: now,
      isRead: false,
      sentBy: 'Udaan Finance Credit Underwriting Admin',
      hasPdfAttachment: false,
    });
    flashToast(`Re-Sync request & notification dispatched to ${c.firstName} ✓`);
  };

  const handleSetSmsStatus = (
    c: RegisteredClient,
    nextStatus: 'Approved' | 'Not Asked' | 'Revoked by Admin'
  ) => {
    const now = new Date().toISOString();
    updateRegisteredClient(c.id, {
      smsPermissionStatus: nextStatus,
      smsPermissionUpdatedAt: now,
      ...(nextStatus === 'Revoked by Admin' ? { smsAdminVerified: false } : {}),
    });
    flashToast(`${c.firstName} SMS Permission set to "${nextStatus}".`);
  };

  const handlePurgeClientSmsCache = (c: RegisteredClient) => {
    updateRegisteredClient(c.id, {
      syncedSmsRecords: [],
      smsMetadataSummary: {
        totalSynced: 0,
        bankAlertsCount: 0,
        salaryAlertsCount: 0,
        emiAlertsCount: 0,
        syncMode: 'Purged by Admin',
      },
      smsLastSyncedAt: new Date().toISOString(),
    });
    flashToast(`Cleared synced SMS metadata cache for ${c.firstName}.`);
  };

  const handleSaveAdminSmsNote = (c: RegisteredClient) => {
    updateRegisteredClient(c.id, { smsAdminNote: adminNoteDraft.trim() });
    flashToast(`Admin SMS underwriting note saved for ${c.firstName} ✓`);
  };

  const handleExportCsv = () => {
    const headers = [
      'Client ID',
      'Client Name',
      'Phone',
      'City',
      'KYC Status',
      'Account Status',
      'SMS Permission Status',
      'Admin SMS Lock',
      'Install Context',
      'Granted At',
      'Last Synced At',
      'Total Synced SMS',
      'Salary Alerts',
      'Bank/UPI Alerts',
      'EMI Alerts',
      'Latest Sender',
      'Latest Snippet',
      'Admin SMS Note',
    ];
    const rows = filteredClients.map((c) => {
      const latest = c.syncedSmsRecords?.[0];
      return [
        c.id,
        `${c.firstName} ${c.lastName}`.trim(),
        c.phone,
        c.city,
        c.kycStatus,
        c.accountStatus,
        c.smsPermissionStatus || 'Not Asked',
        c.smsAdminVerified ? 'Verified & Locked' : 'Unlocked',
        c.smsInstallContext || '',
        c.smsPermissionGrantedAt || '',
        c.smsLastSyncedAt || '',
        String(c.syncedSmsRecords?.length || 0),
        String(c.smsMetadataSummary?.salaryAlertsCount || 0),
        String(c.smsMetadataSummary?.bankAlertsCount || 0),
        String(c.smsMetadataSummary?.emiAlertsCount || 0),
        latest?.sender || '',
        (latest?.snippet || '').replace(/"/g, '""'),
        (c.smsAdminNote || '').replace(/"/g, '""'),
      ]
        .map((cell) => `"${cell}"`)
        .join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `udaan-sms-consent-vault-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    flashToast(`Exported ${filteredClients.length} SMS Vault records to CSV.`);
  };

  const promptEnabled = appConfig.requireSmsPermissionOnInstall !== false;

  return (
    <div className="space-y-5">
      {toast && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="px-2 font-black">
            ×
          </button>
        </div>
      )}

      {/* Master Control & Summary Header */}
      <div className="bg-slate-900 text-white rounded-2xl border border-amber-400/50 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded bg-amber-400 text-slate-950 font-black text-[10px] uppercase tracking-wider">
                SMS CONSENT &amp; METADATA VAULT
              </span>
              <span className="text-xs font-mono text-emerald-300 font-bold">
                {approvedClients.length} Approved Client{approvedClients.length === 1 ? '' : 's'}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white">
              Approved Client SMS Metadata &amp; Admin Full Control Desk
            </h2>
            <p className="text-xs text-slate-300 max-w-2xl">
              Only clients who explicitly approved SMS permission upon app install appear in Approved Vault. Inspect Salary, Bank &amp; EMI metadata, verify &amp; lock records, trigger fresh client re-syncs, revoke access, or manage KYC &amp; loan limits directly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleInstallSmsPrompt}
              className={`min-h-[42px] px-4 py-2 rounded-xl font-black text-xs flex items-center gap-1.5 transition-colors ${
                promptEnabled
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Install SMS Prompt: {promptEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-amber-300" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* 4 Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-white/5 border border-white/10">
            <span className="text-slate-400 block text-[11px]">SMS Approved Clients</span>
            <strong className="text-xl font-black font-mono text-emerald-400">
              {approvedClients.length}
            </strong>
          </div>
          <div className="p-3 rounded-xl bg-white/5 border border-white/10">
            <span className="text-slate-400 block text-[11px]">Total Synced SMS Records</span>
            <strong className="text-xl font-black font-mono text-amber-300">
              {totalSyncedCount}
            </strong>
          </div>
          <div className="p-3 rounded-xl bg-white/5 border border-white/10">
            <span className="text-slate-400 block text-[11px]">Salary / EMI Alerts</span>
            <strong className="text-xl font-black font-mono text-white">
              {totalSalaryAlerts} Sal · {totalEmiAlerts} EMI
            </strong>
          </div>
          <div className="p-3 rounded-xl bg-white/5 border border-white/10">
            <span className="text-slate-400 block text-[11px]">Admin Verified &amp; Locked</span>
            <strong className="text-xl font-black font-mono text-sky-300">
              {verifiedLockedCount} Locked
            </strong>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'approved', label: `SMS Approved (${approvedClients.length})` },
                { id: 'verified_locked', label: `Verified & Locked (${verifiedLockedCount})` },
                { id: 'resync_pending', label: 'Re-Sync Requested' },
                { id: 'declined_revoked', label: 'Declined / Revoked' },
                { id: 'all', label: `All Clients (${clients.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  filterTab === tab.id
                    ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1 sm:flex-none">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search client, phone, sender, SMS text..."
                className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | SmsCategory)}
              className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            >
              <option value="all">All SMS Categories</option>
              <option value="Salary Credit">Salary Credit</option>
              <option value="Loan EMI">Loan EMI</option>
              <option value="Bank Credit/Debit">Bank Credit/Debit</option>
              <option value="UPI / Payment">UPI / Payment</option>
              <option value="OTP / KYC">OTP / KYC</option>
              <option value="Other Alert">Other Alert</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Master-Detail View */}
      {filteredClients.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2 text-xs">
          <MessageSquare className="w-8 h-8 text-slate-400 mx-auto" />
          <strong className="text-sm text-slate-900 dark:text-white block">
            No matching clients found in this SMS Vault filter
          </strong>
          <p className="text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Clients appear in <strong>SMS Approved</strong> as soon as they grant SMS verification permission upon installing the app or from their verification center. Switch to <strong>All Clients</strong> to trigger a prompt or pre-request sync.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Client List */}
          <div className="lg:col-span-5 space-y-2.5">
            {filteredClients.map((c) => {
              const isSelected = selectedClient?.id === c.id;
              const records = Array.isArray(c.syncedSmsRecords) ? c.syncedSmsRecords : [];
              const st = c.smsPermissionStatus || 'Not Asked';
              const latest = records[0];

              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedClientId(c.id)}
                  className={`w-full text-left p-4 rounded-2xl border transition-all space-y-2 text-xs ${
                    isSelected
                      ? 'bg-amber-50/70 dark:bg-slate-900 border-amber-400 ring-2 ring-amber-400/30 shadow-xs'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-amber-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <strong className="text-sm font-extrabold text-slate-900 dark:text-white block truncate">
                        {c.firstName} {c.lastName}
                      </strong>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 block">
                        +91 {c.phone} · {c.city} · {c.id}
                      </span>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-black border ${
                          st === 'Approved'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : st === 'Revoked by Admin'
                            ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {st}
                      </span>
                      {c.smsAdminVerified && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-black text-[9px] flex items-center gap-0.5">
                          <Lock className="w-2.5 h-2.5" />
                          <span>LOCKED</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono font-bold">
                      {records.length} SMS Synced
                    </span>
                    {(c.smsMetadataSummary?.salaryAlertsCount || 0) > 0 && (
                      <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 font-bold">
                        {c.smsMetadataSummary?.salaryAlertsCount} Salary
                      </span>
                    )}
                    {(c.smsMetadataSummary?.emiAlertsCount || 0) > 0 && (
                      <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 font-bold">
                        {c.smsMetadataSummary?.emiAlertsCount} EMI
                      </span>
                    )}
                  </div>

                  {latest && (
                    <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 text-[11px] truncate text-slate-600 dark:text-slate-300">
                      <strong className="font-mono text-slate-900 dark:text-white">[{latest.sender}]</strong>{' '}
                      {latest.snippet}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right Detailed Inspector + Full Admin Toolkit */}
          {selectedClient && (
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 text-xs">
              {/* Client Banner & Status */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                      {selectedClient.firstName} {selectedClient.lastName}
                    </h3>
                    <span className="px-2 py-0.5 rounded bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-mono font-bold text-[10px]">
                      {selectedClient.id}
                    </span>
                    {selectedClient.accountStatus === 'Suspended' && (
                      <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-black text-[10px]">
                        SUSPENDED
                      </span>
                    )}
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 font-mono">
                    +91 {selectedClient.phone} · {selectedClient.email} · {selectedClient.city}
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    Declared Salary: <strong>{formatINR(selectedClient.monthlySalary)}/mo</strong> · Pre-Approved Limit:{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      {formatINR(selectedClient.preApprovedLimit)}
                    </strong>{' '}
                    · KYC: <strong>{selectedClient.kycStatus}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <a
                    href={`https://api.whatsapp.com/send?phone=${normalizeIndianWhatsAppNumber(selectedClient.phone)}&text=${encodeURIComponent(
                      `Namaste ${selectedClient.firstName}, this is Udaan Finance Credit Desk regarding your profile (${selectedClient.id}).`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>

                  {selectedClientApps[0] && onOpenApplication ? (
                    <button
                      type="button"
                      onClick={() => onOpenApplication(selectedClientApps[0])}
                      className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-bold flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Loan ({selectedClientApps[0].id})</span>
                    </button>
                  ) : onCreateLoanForClient ? (
                    <button
                      type="button"
                      onClick={() => onCreateLoanForClient(selectedClient)}
                      className="px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black flex items-center gap-1.5"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      <span>Create Loan File</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Consent Provenance Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                    SMS Permission
                  </span>
                  <strong className="text-slate-900 dark:text-white">
                    {selectedClient.smsPermissionStatus || 'Not Asked'}
                  </strong>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                    Install Context
                  </span>
                  <strong className="text-slate-900 dark:text-white truncate block">
                    {selectedClient.smsInstallContext || 'N/A'}
                  </strong>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                    Approved At
                  </span>
                  <strong className="text-slate-900 dark:text-white font-mono">
                    {selectedClient.smsPermissionGrantedAt
                      ? formatDate(selectedClient.smsPermissionGrantedAt)
                      : '—'}
                  </strong>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                    Latest Sync
                  </span>
                  <strong className="text-slate-900 dark:text-white font-mono">
                    {selectedClient.smsLastSyncedAt
                      ? formatDate(selectedClient.smsLastSyncedAt)
                      : '—'}
                  </strong>
                </div>
              </div>

              {/* Admin Power Toolkit: SMS Controls */}
              <div className="p-4 rounded-2xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-300/80 dark:border-amber-700/50 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-slate-900 dark:text-white font-extrabold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                    <span>Admin SMS &amp; Client Authority Controls</span>
                  </strong>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    Full Zero-Trust Override
                  </span>
                </div>

                {/* Row 1: SMS Action Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleSmsAdminLock(selectedClient)}
                    className={`px-3 py-2 rounded-xl font-bold flex items-center gap-1.5 transition-colors ${
                      selectedClient.smsAdminVerified
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        : 'bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950'
                    }`}
                  >
                    {selectedClient.smsAdminVerified ? (
                      <>
                        <Unlock className="w-3.5 h-3.5" />
                        <span>Unlock SMS Metadata</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        <span>Verify &amp; Lock SMS ✓</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRequestClientReSync(selectedClient)}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white font-bold flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-amber-600" />
                    <span>Request Client Re-Sync</span>
                  </button>

                  {selectedClient.smsPermissionStatus !== 'Revoked by Admin' ? (
                    <button
                      type="button"
                      onClick={() => handleSetSmsStatus(selectedClient, 'Revoked by Admin')}
                      className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-300 font-bold flex items-center gap-1.5"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Revoke SMS Access</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSetSmsStatus(selectedClient, 'Not Asked')}
                      className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-bold flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Re-Enable &amp; Re-Ask SMS</span>
                    </button>
                  )}

                  {selectedClient.smsPermissionStatus !== 'Not Asked' &&
                    selectedClient.smsPermissionStatus !== 'Revoked by Admin' && (
                      <button
                        type="button"
                        onClick={() => handleSetSmsStatus(selectedClient, 'Not Asked')}
                        className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold"
                      >
                        Reset to Re-Ask
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => handlePurgeClientSmsCache(selectedClient)}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-slate-300 dark:border-slate-700 text-rose-700 dark:text-rose-300 font-bold flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Purge SMS Cache</span>
                  </button>
                </div>

                {/* Row 2: Direct CRM Overrides (KYC Lock, Limit Edit, Account Freeze) */}
                <div className="pt-2.5 border-t border-amber-200/80 dark:border-amber-800/40 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextKyc =
                        selectedClient.kycStatus === 'Verified' ? 'Reviewing' : 'Verified';
                      updateRegisteredClient(selectedClient.id, { kycStatus: nextKyc });
                      flashToast(
                        nextKyc === 'Verified'
                          ? `Profile KYC Verified & Locked for ${selectedClient.firstName}.`
                          : `Profile KYC Unlocked for ${selectedClient.firstName}.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold flex items-center gap-1"
                  >
                    {selectedClient.kycStatus === 'Verified' ? (
                      <>
                        <Unlock className="w-3 h-3 text-amber-600" />
                        <span>Unlock Profile KYC</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        <span>Verify &amp; Lock Profile KYC</span>
                      </>
                    )}
                  </button>

                  {!editingLimit ? (
                    <button
                      type="button"
                      onClick={() => setEditingLimit(true)}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold"
                    >
                      Edit Limit ({formatINR(selectedClient.preApprovedLimit)})
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={10000000}
                        step={10000}
                        value={limitEditValue}
                        onChange={(e) => setLimitEditValue(e.target.value)}
                        className="w-28 px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-amber-400 font-mono font-bold text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const num = Math.max(0, Number(limitEditValue) || 0);
                          updateRegisteredClient(selectedClient.id, { preApprovedLimit: num });
                          setEditingLimit(false);
                          flashToast(`Pre-approved limit updated to ${formatINR(num)}.`);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" />
                        <span>Save</span>
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const nextAcc =
                        selectedClient.accountStatus === 'Suspended' ? 'Active' : 'Suspended';
                      updateRegisteredClient(selectedClient.id, { accountStatus: nextAcc });
                      flashToast(
                        nextAcc === 'Suspended'
                          ? `Account suspended for ${selectedClient.firstName}.`
                          : `Account reactivated for ${selectedClient.firstName}.`
                      );
                    }}
                    className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 ${
                      selectedClient.accountStatus === 'Suspended'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-rose-600 text-white'
                    }`}
                  >
                    <Ban className="w-3 h-3" />
                    <span>
                      {selectedClient.accountStatus === 'Suspended'
                        ? 'Reactivate Client'
                        : 'Suspend Account'}
                    </span>
                  </button>
                </div>

                {/* Row 3: Admin Underwriting Note */}
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    maxLength={500}
                    value={adminNoteDraft}
                    onChange={(e) => setAdminNoteDraft(e.target.value)}
                    placeholder="Admin SMS fraud / salary verification underwriting note..."
                    className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveAdminSmsNote(selectedClient)}
                    className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-black shrink-0"
                  >
                    Save SMS Note
                  </button>
                </div>
              </div>

              {/* Synced SMS Metadata Feed */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <strong className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>
                      Latest Synced SMS Metadata (
                      {Array.isArray(selectedClient.syncedSmsRecords)
                        ? selectedClient.syncedSmsRecords.length
                        : 0}
                      )
                    </span>
                  </strong>
                  {selectedClient.smsMetadataSummary && (
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {selectedClient.smsMetadataSummary.salaryAlertsCount} Salary ·{' '}
                      {selectedClient.smsMetadataSummary.bankAlertsCount} Bank/UPI ·{' '}
                      {selectedClient.smsMetadataSummary.emiAlertsCount} EMI
                    </span>
                  )}
                </div>

                {!selectedClient.syncedSmsRecords || selectedClient.syncedSmsRecords.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-center text-slate-500 dark:text-slate-400 space-y-2">
                    <p>No SMS alert records synced yet for this client.</p>
                    <p className="text-[11px]">
                      Click <strong>Request Client Re-Sync</strong> above to prompt this client to sync fresh Bank / Salary / EMI alerts on their app.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                    {selectedClient.syncedSmsRecords.map((rec: SmsMetadataItem) => (
                      <div
                        key={rec.id}
                        className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-mono font-bold text-[10px]">
                              {rec.sender}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded border font-bold text-[10px] ${
                                CATEGORY_BADGE_MAP[rec.category] || CATEGORY_BADGE_MAP['Other Alert']
                              }`}
                            >
                              {rec.category}
                            </span>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                              {rec.syncMethod}
                            </span>
                          </div>

                          {typeof rec.detectedAmountInr === 'number' && (
                            <strong className="font-mono text-sm font-black text-emerald-700 dark:text-emerald-400">
                              {formatINR(rec.detectedAmountInr)}
                            </strong>
                          )}
                        </div>

                        <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                          {rec.snippet}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 font-mono">
                          <span>ID: {rec.id}</span>
                          <span>Synced: {formatDate(rec.syncedAt)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
