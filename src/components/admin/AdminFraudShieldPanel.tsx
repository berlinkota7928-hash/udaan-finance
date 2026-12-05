import React, { useState, useEffect, useMemo } from 'react';
import { LoginSecurityLog, RegisteredClient, LoanApplication } from '../../types/loan';
import {
  getLoginSecurityLogs,
  getRegisteredClients,
  getApplications,
  updateLoginSecurityLog,
  updateRegisteredClient,
  findClientByPhoneOrEmail,
  syncWithServerPortalState,
} from '../../utils/storage';
import {
  adminBlockEntityApi,
  adminUnblockEntityApi,
} from '../../utils/webhookClient';
import { scanCrossAccountAnomalies } from '../../utils/fraudTelemetry';
import { formatDate } from '../../utils/formatters';
import {
  ShieldAlert,
  ShieldCheck,
  MapPin,
  Smartphone,
  Ban,
  CheckCircle2,
  Search,
  Download,
  AlertTriangle,
  Wifi,
  Lock,
  Unlock,
  Flag,
} from 'lucide-react';

function exportSecurityLogsCsv(logs: LoginSecurityLog[]): void {
  const headers = [
    'Log ID',
    'Timestamp',
    'Client ID',
    'Client Name',
    'Phone',
    'Event Type',
    'IP Address',
    'Live City',
    'Region',
    'Country',
    'ISP',
    'SIM / Telecom Carrier',
    'ASN',
    'Connection Mode',
    'Latitude',
    'Longitude',
    'Location Source',
    'Declared City',
    'Device ID',
    'Device Type',
    'OS / Browser',
    'Timezone',
    'Risk Score',
    'Risk Level',
    'Flags',
    'Review Status',
  ];

  const rows = logs.map((l) => [
    l.id,
    l.createdAt,
    l.clientId,
    l.clientName,
    l.phone,
    l.eventType,
    l.ipAddress,
    l.city,
    l.region,
    l.country,
    l.isp,
    l.simCarrier || l.isp || '',
    l.asn || '',
    l.connectionType || '',
    l.latitude ?? '',
    l.longitude ?? '',
    l.locationSource,
    l.declaredCity || '',
    l.deviceId,
    l.deviceType,
    l.osBrowser,
    l.timezone,
    l.riskScore,
    l.riskLevel,
    l.flags.join(' | '),
    l.reviewStatus,
  ]);

  const csv = [headers, ...rows]
    .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `udaan-fraud-security-audit-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const AdminFraudShieldPanel: React.FC = () => {
  const [logs, setLogs] = useState<LoginSecurityLog[]>([]);
  const [clients, setClients] = useState<RegisteredClient[]>([]);
  const [apps, setApps] = useState<LoanApplication[]>([]);
  const [filter, setFilter] = useState<'all' | 'high_risk' | 'watchlist' | 'blocked'>('all');
  const [anomalyFilter, setAnomalyFilter] = useState<'all' | 'IP_RING' | 'BANK_ACCOUNT' | 'PAN' | 'DEVICE' | 'CITY_DRIFT'>('all');
  const [query, setQuery] = useState<string>('');
  const [toast, setToast] = useState<string | null>(null);

  const loadAll = () => {
    setLogs(getLoginSecurityLogs());
    setClients(getRegisteredClients());
    setApps(getApplications());
  };

  useEffect(() => {
    loadAll();
    window.addEventListener('vittriddhi_storage_update', loadAll);
    return () => window.removeEventListener('vittriddhi_storage_update', loadAll);
  }, []);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const anomalies = useMemo(
    () => scanCrossAccountAnomalies(clients, apps, logs),
    [clients, apps, logs]
  );

  const visibleAnomalies = useMemo(
    () =>
      anomalyFilter === 'all'
        ? anomalies
        : anomalies.filter((a) => a.category === anomalyFilter),
    [anomalies, anomalyFilter]
  );

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      if (filter === 'high_risk' && l.riskLevel !== 'High Risk') return false;
      if (filter === 'watchlist' && l.riskLevel !== 'Watchlist' && l.riskLevel !== 'High Risk') {
        return false;
      }
      if (
        filter === 'blocked' &&
        l.eventType !== 'BLOCKED_ATTEMPT' &&
        l.reviewStatus !== 'Blocked'
      ) {
        return false;
      }

      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const hay = `${l.clientName} ${l.phone} ${l.ipAddress} ${l.city} ${l.region} ${l.deviceId} ${l.declaredCity || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, filter, query]);

  const highRiskCount = logs.filter((l) => l.riskLevel === 'High Risk').length;
  const suspendedCount = clients.filter((c) => c.accountStatus === 'Suspended').length;

  const findClientForLog = (log: LoginSecurityLog): RegisteredClient | undefined => {
    return (
      clients.find((c) => c.id === log.clientId) ||
      findClientByPhoneOrEmail(log.phone)
    );
  };

  const handleFreezeAccount = async (log: LoginSecurityLog) => {
    const targetClient = findClientForLog(log);
    if (targetClient) {
      updateRegisteredClient(targetClient.id, {
        accountStatus: 'Suspended',
        adminNote: `Account + IP + Device blocked by Fraud Shield (${log.city}, IP ${log.ipAddress}, Score ${log.riskScore}/100).`,
      });
    }
    updateLoginSecurityLog(log.id, { reviewStatus: 'Blocked' });
    try {
      const res = await adminBlockEntityApi({
        clientId: targetClient?.id || log.clientId,
        clientName: log.clientName,
        phone: log.phone,
        email: targetClient?.email,
        panNumber: targetClient?.panNumber,
        ipAddress: log.ipAddress,
        deviceId: log.deviceId,
        blockWebsite: true,
        blockLogin: true,
        blockLoanApply: true,
        reason: `Blocked by Fraud Shield (${log.city}, IP ${log.ipAddress}, Risk ${log.riskScore}/100).`,
      });
      await syncWithServerPortalState({ isAdmin: true });
      loadAll();
      flash(
        res.skippedSelfIpWarning
          ? `Blocked ${log.clientName}'s Device/Phone/App (${res.skippedSelfIpWarning}).`
          : `Blocked ${log.clientName} (+91 ${log.phone}): IP + Device + Website & App locked immediately!`
      );
    } catch {
      loadAll();
      flash(`Frozen access for ${log.clientName} (+91 ${log.phone}). Client Portal immediately locked.`);
    }
  };

  const handleActivateAccount = async (log: LoginSecurityLog) => {
    const targetClient = findClientForLog(log);
    if (targetClient) {
      updateRegisteredClient(targetClient.id, {
        accountStatus: 'Active',
        adminNote: `Verified & re-activated after Fraud Shield location check (${log.city}).`,
      });
    }
    updateLoginSecurityLog(log.id, { reviewStatus: 'Verified Safe' });
    try {
      await adminUnblockEntityApi({
        clientId: targetClient?.id || log.clientId,
        phone: log.phone,
        email: targetClient?.email,
        ipAddress: log.ipAddress,
        deviceId: log.deviceId,
        restoreAccount: true,
      });
      await syncWithServerPortalState({ isAdmin: true });
    } catch {
      // keep local restore
    }
    loadAll();
    flash(`Unblocked IP/Device & restored Active access for ${log.clientName}.`);
  };

  const handleFreezePhones = (phones: string[], reasonTitle: string) => {
    let frozen = 0;
    phones.forEach((ph) => {
      const c = findClientByPhoneOrEmail(ph);
      if (c && c.accountStatus !== 'Suspended') {
        updateRegisteredClient(c.id, {
          accountStatus: 'Suspended',
          adminNote: `Auto-frozen by Fraud Shield Anomaly: ${reasonTitle}`,
        });
        frozen++;
      }
    });
    loadAll();
    flash(
      frozen > 0
        ? `Froze ${frozen} account(s) flagged under "${reasonTitle}".`
        : 'All matching registered client accounts are already suspended.'
    );
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="p-3 bg-slate-900 dark:bg-slate-950 text-amber-300 border border-amber-400/50 rounded-xl text-xs font-bold flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* 4 Fraud Intelligence KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Monitored Logins &amp; Applies</span>
          <strong className="text-2xl font-black font-mono text-slate-900 dark:text-white block tabular-nums">
            {logs.length}
          </strong>
          <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">IP Geo + Device Fingerprinted</span>
        </div>

        <div className="bg-rose-50/70 dark:bg-rose-950/35 p-4 rounded-xl border border-rose-200 dark:border-rose-800 shadow-xs space-y-1">
          <span className="text-xs text-rose-800 dark:text-rose-300 font-bold block">High-Risk Alerts (60+)</span>
          <strong className="text-2xl font-black font-mono text-rose-700 dark:text-rose-400 block tabular-nums">
            {highRiskCount}
          </strong>
          <span className="text-[11px] text-rose-700 dark:text-rose-300/90">VPN, Mule Device or Blocked Hits</span>
        </div>

        <div className="bg-amber-50/70 dark:bg-amber-950/35 p-4 rounded-xl border border-amber-200 dark:border-amber-800 shadow-xs space-y-1">
          <span className="text-xs text-amber-900 dark:text-amber-300 font-bold block">Cross-Account Anomalies</span>
          <strong className="text-2xl font-black font-mono text-amber-800 dark:text-amber-400 block tabular-nums">
            {anomalies.length}
          </strong>
          <span className="text-[11px] text-amber-800 dark:text-amber-300/90">Duplicate PAN / Device / City Drift</span>
        </div>

        <div className="bg-slate-900 dark:bg-slate-950 text-white p-4 rounded-xl border border-slate-800 shadow-xs space-y-1">
          <span className="text-xs text-slate-400 font-semibold block">Suspended / Frozen Clients</span>
          <strong className="text-2xl font-black font-mono text-amber-400 block tabular-nums">
            {suspendedCount}
          </strong>
          <span className="text-[11px] text-slate-400">Real-Time Client Lock Active</span>
        </div>
      </div>

      {/* Cross-Account Fraud Anomaly Scanner */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-200 dark:border-amber-800/70 p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Syndicate Ring &amp; Cross-Account Fraud Scanner (IP Ring, Shared Bank A/C, PAN &amp; Device)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Automatically scans all registered users, loan files, bank accounts, public IPs, and device fingerprints for organized fraud rings.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[11px] font-bold self-start sm:self-auto">
            {visibleAnomalies.length} / {anomalies.length} Findings
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {[
            { id: 'all', label: `All (${anomalies.length})` },
            { id: 'IP_RING', label: `IP Ring (${anomalies.filter((a) => a.category === 'IP_RING').length})` },
            { id: 'BANK_ACCOUNT', label: `Shared Bank A/C (${anomalies.filter((a) => a.category === 'BANK_ACCOUNT').length})` },
            { id: 'PAN', label: `Duplicate PAN (${anomalies.filter((a) => a.category === 'PAN').length})` },
            { id: 'DEVICE', label: `Shared Device (${anomalies.filter((a) => a.category === 'DEVICE').length})` },
            { id: 'CITY_DRIFT', label: `City Drift (${anomalies.filter((a) => a.category === 'CITY_DRIFT').length})` },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setAnomalyFilter(pill.id as any)}
              className={`px-2.5 py-1 rounded-lg font-bold transition-colors ${
                anomalyFilter === pill.id
                  ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {visibleAnomalies.length === 0 ? (
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Zero cross-account syndicate rings, shared bank accounts, or duplicate PAN anomalies in this filter.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {visibleAnomalies.map((item) => (
              <div
                key={item.id}
                className={`p-4 rounded-xl border space-y-2.5 ${
                  item.severity === 'High'
                    ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800'
                    : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-extrabold text-slate-900 dark:text-white">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        item.severity === 'High' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'
                      }`}
                    />
                    <span>{item.title}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2 py-0.5 rounded bg-slate-900 dark:bg-slate-800 text-amber-300 font-mono text-[9px] font-bold uppercase">
                      {item.category}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                        item.severity === 'High'
                          ? 'bg-rose-600 text-white'
                          : 'bg-amber-400 text-slate-950'
                      }`}
                    >
                      {item.severity}
                    </span>
                  </div>
                </div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{item.detail}</p>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Phones: {item.affectedPhones.join(', ')}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleFreezePhones(item.affectedPhones, item.title)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] flex items-center gap-1 transition-colors"
                  >
                    <Ban className="w-3 h-3" />
                    <span>Freeze Ring Accounts</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Real-Time Login Geolocation & Device Telemetry Ledger */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Live Client Login Location, IP &amp; Device Intelligence Ledger
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Captures real IP city, ISP, Lat/Lng coordinates, browser fingerprint, timezone &amp; automated risk flags on every client login &amp; application.
            </p>
          </div>

          <button
            type="button"
            onClick={() => exportSecurityLogsCsv(filteredLogs)}
            className="min-h-[38px] px-3.5 py-2 bg-amber-100 dark:bg-amber-950/60 hover:bg-amber-200 dark:hover:bg-amber-900/70 text-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-800 rounded-xl text-xs font-bold flex items-center gap-1.5 self-start lg:self-auto"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Fraud Audit CSV</span>
          </button>
        </div>

        {/* Filters + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search Name, Mobile, IP, City, Device ID..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full min-h-[40px] pl-8 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: `All Events (${logs.length})` },
              { id: 'high_risk', label: `High Risk (${highRiskCount})` },
              {
                id: 'watchlist',
                label: `Watchlist+ (${logs.filter((l) => l.riskScore >= 30).length})`,
              },
              {
                id: 'blocked',
                label: `Blocked (${logs.filter((l) => l.reviewStatus === 'Blocked' || l.eventType === 'BLOCKED_ATTEMPT').length})`,
              },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id as any)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg font-bold transition-colors ${
                  filter === pill.id
                    ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="p-8 text-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 space-y-1">
            <strong className="text-slate-800 dark:text-white block text-sm">No Login Location Events Logged Yet</strong>
            <span>
              As soon as any borrower logs in, registers, submits a loan, or taps GPS verification, their real IP, City, Coordinates &amp; Device ID appear here instantly.
            </span>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredLogs.map((log) => {
              const clientObj = findClientForLog(log);
              const isSuspended = clientObj?.accountStatus === 'Suspended';
              return (
                <div
                  key={log.id}
                  className={`p-4 rounded-2xl border text-xs space-y-3 ${
                    log.riskLevel === 'High Risk' || isSuspended
                      ? 'bg-rose-50/40 dark:bg-rose-950/25 border-rose-300 dark:border-rose-800'
                      : log.riskLevel === 'Watchlist'
                      ? 'bg-amber-50/40 dark:bg-amber-950/25 border-amber-300 dark:border-amber-800'
                      : 'bg-slate-50/70 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-slate-900 dark:text-white">{log.clientName}</span>
                        <span className="font-mono text-slate-600 dark:text-slate-300">+91 {log.phone}</span>
                        <span className="px-2 py-0.5 rounded bg-slate-900 dark:bg-slate-950 text-amber-400 font-mono text-[10px] font-bold">
                          {log.eventType}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                            log.riskLevel === 'High Risk'
                              ? 'bg-rose-600 text-white'
                              : log.riskLevel === 'Watchlist'
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300'
                          }`}
                        >
                          Risk {log.riskScore}/100 · {log.riskLevel}
                        </span>
                        {isSuspended && (
                          <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-800 font-bold text-[10px] inline-flex items-center gap-1">
                            <Lock className="w-3 h-3" /> Account Frozen
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-semibold">
                          {log.reviewStatus}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400 block">
                        {formatDate(log.createdAt)} · Log {log.id}
                      </span>
                    </div>

                    {/* Admin 1-Tap Enforcement Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {!isSuspended ? (
                        <button
                          type="button"
                          onClick={() => void handleFreezeAccount(log)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>Block IP + App</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleActivateAccount(log)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Unblock All</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          updateLoginSecurityLog(log.id, { reviewStatus: 'Verified Safe' });
                          loadAll();
                          flash(`Marked ${log.id} as Verified Safe.`);
                        }}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border border-slate-300 dark:border-slate-700 text-emerald-800 dark:text-emerald-300 font-bold flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Safe</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          updateLoginSecurityLog(log.id, { reviewStatus: 'Flagged Fraud' });
                          loadAll();
                          flash(`Flagged ${log.id} for Compliance Review.`);
                        }}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-amber-950/40 border border-slate-300 dark:border-slate-700 text-amber-800 dark:text-amber-300 font-bold flex items-center gap-1"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>Flag</span>
                      </button>
                    </div>
                  </div>

                  {/* Location + Device Intel Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200/80 dark:border-slate-700">
                    <div className="space-y-0.5">
                      <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-rose-600 dark:text-rose-400" /> Live Login Location ({log.locationSource})
                      </span>
                      <strong className="text-slate-900 dark:text-white block">
                        {log.city}{log.region ? `, ${log.region}` : ''} · {log.country}
                      </strong>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 block">
                        {log.latitude !== undefined && log.longitude !== undefined
                          ? `Lat/Lng: ${log.latitude}, ${log.longitude}`
                          : 'Coordinates via ISP'}
                        {log.declaredCity ? ` · Profile City: ${log.declaredCity}` : ''}
                      </span>
                    </div>

                    <div className="space-y-0.5">
                      <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                        <Wifi className="w-3 h-3 text-sky-600 dark:text-sky-400" /> Network, IP &amp; SIM / Carrier
                      </span>
                      <strong className="font-mono text-slate-900 dark:text-white block">
                        {log.ipAddress}{log.asn ? ` · ${log.asn}` : ''}
                      </strong>
                      <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 block truncate">
                        SIM / ISP: {log.simCarrier || log.isp}
                        {log.connectionType ? ` · ${log.connectionType}` : ''}
                      </span>
                    </div>

                    <div className="space-y-0.5">
                      <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                        <Smartphone className="w-3 h-3 text-amber-600 dark:text-amber-400" /> Device &amp; Browser Fingerprint
                      </span>
                      <strong className="font-mono text-slate-900 dark:text-white block">{log.deviceId}</strong>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                        {log.deviceType} · {log.osBrowser} · {log.timezone} ({log.screenSize})
                      </span>
                    </div>
                  </div>

                  {/* Risk Flags */}
                  {log.flags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {log.flags.map((flag, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-mono text-[10px] font-bold"
                        >
                          ⚠ {flag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
