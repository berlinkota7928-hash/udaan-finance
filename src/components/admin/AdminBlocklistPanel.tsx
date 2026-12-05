import React, { useEffect, useMemo, useState } from 'react';
import {
  BlockedEntityRule,
  LoginSecurityLog,
  RegisteredClient,
} from '../../types/loan';
import {
  getLoginSecurityLogs,
  getRegisteredClients,
  syncWithServerPortalState,
} from '../../utils/storage';
import {
  adminBlockEntityApi,
  adminToggleBlockRuleApi,
  adminUnblockEntityApi,
  fetchAdminBlocklistApi,
} from '../../utils/webhookClient';
import { formatDate } from '../../utils/formatters';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Cpu,
  GlobeLock,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  UserX,
  WifiOff,
} from 'lucide-react';

interface AdminBlocklistPanelProps {
  onRefreshDashboard?: () => void;
}

const REASON_PRESETS = [
  'Abusive / Harassing Behaviour with Team',
  'Spam / Repeated Fake Loan Requests',
  'Tampered / Fraudulent KYC Documents',
  'Defaulter / Legal Hold — Access Restricted',
];

export const AdminBlocklistPanel: React.FC<AdminBlocklistPanelProps> = ({
  onRefreshDashboard,
}) => {
  const [rules, setRules] = useState<BlockedEntityRule[]>([]);
  const [callerIp, setCallerIp] = useState<string>('');
  const [clients, setClients] = useState<RegisteredClient[]>([]);
  const [logs, setLogs] = useState<LoginSecurityLog[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Manual Block Form State
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [labelInput, setLabelInput] = useState<string>('');
  const [phoneInput, setPhoneInput] = useState<string>('');
  const [emailInput, setEmailInput] = useState<string>('');
  const [panInput, setPanInput] = useState<string>('');
  const [ipInput, setIpInput] = useState<string>('');
  const [deviceInput, setDeviceInput] = useState<string>('');
  const [reasonInput, setReasonInput] = useState<string>(REASON_PRESETS[0]);
  const [blockWebsite, setBlockWebsite] = useState<boolean>(true);
  const [blockLogin, setBlockLogin] = useState<boolean>(true);
  const [blockLoanApply, setBlockLoanApply] = useState<boolean>(true);
  const [includeSelfIp, setIncludeSelfIp] = useState<boolean>(false);

  // Filter / Search State
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const flash = (msg: string) => {
    setErrorMsg(null);
    setToast(msg);
    window.setTimeout(() => setToast(null), 4500);
  };

  const loadBlocklist = async () => {
    setLoading(true);
    setClients(getRegisteredClients());
    setLogs(getLoginSecurityLogs());
    try {
      const res = await fetchAdminBlocklistApi();
      if (res?.ok) {
        setRules(Array.isArray(res.blockedEntities) ? res.blockedEntities : []);
        setCallerIp(res.callerIp || '');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadBlocklist();
    const onUpdate = () => {
      setClients(getRegisteredClients());
      setLogs(getLoginSecurityLogs());
    };
    window.addEventListener('vittriddhi_storage_update', onUpdate);
    return () => window.removeEventListener('vittriddhi_storage_update', onUpdate);
  }, []);

  const handleSelectClientPreset = (cid: string) => {
    setSelectedClientId(cid);
    if (!cid) return;
    const c = clients.find((item) => item.id === cid);
    if (!c) return;
    const cPhone10 = c.phone.replace(/\D/g, '').slice(-10);
    const matchingLogs = logs.filter(
      (l) =>
        l.clientId === c.id ||
        (cPhone10.length === 10 && l.phone.replace(/\D/g, '').slice(-10) === cPhone10) ||
        (c.email && (l.email || '').trim().toLowerCase() === c.email.trim().toLowerCase())
    );
    const uniqueIps = Array.from(
      new Set(
        matchingLogs
          .map((l) => (l.ipAddress || '').trim())
          .filter((ip) => ip && ip !== 'Client Network' && ip.toLowerCase() !== 'unknown')
      )
    );
    const uniqueDevices = Array.from(
      new Set(
        matchingLogs
          .map((l) => (l.deviceId || '').trim())
          .filter((dev) => dev && dev.length >= 4)
      )
    );

    setLabelInput(`${c.firstName} ${c.lastName}`.trim());
    setPhoneInput(cPhone10);
    setEmailInput(c.email || '');
    setPanInput(c.panNumber || '');
    setIpInput(uniqueIps.join(', '));
    setDeviceInput(uniqueDevices.join(', '));
  };

  const ipMatchesAdminCaller = useMemo(() => {
    if (!callerIp || !ipInput.trim()) return false;
    return ipInput
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .includes(callerIp.trim().toLowerCase());
  }, [callerIp, ipInput]);

  const handleCreateOrUpdateBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanPhone = phoneInput.replace(/\D/g, '').slice(-10);
    const cleanEmail = emailInput.trim().toLowerCase();
    const cleanPan = panInput.trim().toUpperCase();
    const cleanIp = ipInput.trim();
    const cleanDev = deviceInput.trim();

    if (
      !selectedClientId &&
      cleanPhone.length !== 10 &&
      !cleanEmail &&
      cleanPan.length < 8 &&
      !cleanIp &&
      !cleanDev
    ) {
      setErrorMsg(
        'Enter at least one Mobile, Email, IP Address, Device ID, PAN, or pick a Client above.'
      );
      return;
    }

    setBusyId('create-form');
    try {
      const res = await adminBlockEntityApi({
        ...(selectedClientId ? { clientId: selectedClientId } : {}),
        ...(labelInput.trim() ? { label: labelInput.trim(), clientName: labelInput.trim() } : {}),
        ...(cleanPhone.length === 10 ? { phone: cleanPhone } : {}),
        ...(cleanEmail ? { email: cleanEmail } : {}),
        ...(cleanPan.length >= 8 ? { panNumber: cleanPan } : {}),
        ...(cleanIp ? { ipAddress: cleanIp } : {}),
        ...(cleanDev ? { deviceId: cleanDev } : {}),
        blockWebsite,
        blockLogin,
        blockLoanApply,
        reason: reasonInput.trim() || REASON_PRESETS[0],
        suspendAccount: true,
        includeSelfIp,
      });
      setRules(res.blockedEntities);
      await syncWithServerPortalState({ isAdmin: true });
      onRefreshDashboard?.();

      setSelectedClientId('');
      setLabelInput('');
      setPhoneInput('');
      setEmailInput('');
      setPanInput('');
      setIpInput('');
      setDeviceInput('');
      setIncludeSelfIp(false);

      flash(
        res.skippedSelfIpWarning
          ? `Blocked Device, Phone & App for "${res.rule.label}". (Admin's own preview IP ${res.callerIp} was kept safe unless toggled manually.)`
          : `Full Block activated for "${res.rule.label}" — Website, App, Login & OTP locked in <1s!`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to apply access block.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleRuleField = async (
    rule: BlockedEntityRule,
    patch: {
      isActive?: boolean;
      blockWebsite?: boolean;
      blockLogin?: boolean;
      blockLoanApply?: boolean;
    }
  ) => {
    setBusyId(rule.id);
    setErrorMsg(null);
    try {
      const res = await adminToggleBlockRuleApi({
        id: rule.id,
        ...patch,
      });
      setRules(res.blockedEntities);
      flash(`Updated block controls for "${rule.label}". Synced live (<1s).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update block rule.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnblockOrDelete = async (rule: BlockedEntityRule, deleteRule: boolean) => {
    setBusyId(rule.id);
    setErrorMsg(null);
    try {
      const res = await adminUnblockEntityApi({
        id: rule.id,
        deleteRule,
        restoreAccount: true,
      });
      setRules(res.blockedEntities);
      await syncWithServerPortalState({ isAdmin: true });
      onRefreshDashboard?.();
      flash(
        deleteRule
          ? `Deleted rule "${rule.label}" and restored client access.`
          : `Unblocked "${rule.label}" — Website, App & Login restored immediately.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not unblock rule.');
    } finally {
      setBusyId(null);
    }
  };

  const activeRules = rules.filter((r) => r.isActive !== false);
  const websiteBlockedCount = activeRules.filter((r) => r.blockWebsite).length;
  const loginBlockedCount = activeRules.filter((r) => r.blockLogin).length;
  const suspendedAccountsCount = clients.filter((c) => c.accountStatus === 'Suspended').length;

  const filteredRules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rules.filter((r) => {
      if (statusFilter === 'active' && r.isActive === false) return false;
      if (statusFilter === 'inactive' && r.isActive !== false) return false;
      if (!q) return true;
      const hay = `${r.id} ${r.label} ${r.clientName || ''} ${r.clientId || ''} ${r.phone || ''} ${r.email || ''} ${r.ipAddress || ''} ${r.deviceId || ''} ${r.panNumber || ''} ${r.reason}`.toLowerCase();
      return hay.includes(q);
    });
  }, [rules, statusFilter, searchQuery]);

  return (
    <div className="space-y-5">
      {/* Top Admin Protection Banner + Sync */}
      <div className="bg-slate-950 text-white rounded-2xl border border-rose-500/40 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1">
              <GlobeLock className="w-3 h-3" />
              <span>Admin Access Lock &amp; Full Blocklist Control</span>
            </span>
            {callerIp && (
              <span className="px-2.5 py-0.5 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-600/50 font-mono text-[10px] font-bold">
                Your Admin IP: {callerIp} (Admin ?admin=1 Always Protected)
              </span>
            )}
          </div>
          <h3 className="text-base sm:text-lg font-black text-white">
            Block Harassing / Spam Clients Across IP, Phone, Device, Website &amp; Mobile App
          </h3>
          <p className="text-xs text-slate-300">
            Admin decides everything: 1 click blocks their phone device, public IP, mobile/email OTP login, and shuts down the website/app screen in under 1 second.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadBlocklist()}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 self-start lg:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'Refreshing...' : 'Refresh Blocklist'}</span>
        </button>
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-200 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-rose-200 dark:border-rose-800/70 space-y-1">
          <span className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
            Active Block Rules
          </span>
          <strong className="text-2xl font-black font-mono text-rose-600 dark:text-rose-400 tabular-nums">
            {activeRules.length}
          </strong>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-1">
          <span className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
            Website &amp; App Locked
          </span>
          <strong className="text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums">
            {websiteBlockedCount}
          </strong>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-1">
          <span className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
            Login &amp; OTP Blocked
          </span>
          <strong className="text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums">
            {loginBlockedCount}
          </strong>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-1">
          <span className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
            Suspended Accounts
          </span>
          <strong className="text-2xl font-black font-mono text-amber-700 dark:text-amber-400 tabular-nums">
            {suspendedAccountsCount}
          </strong>
        </div>
      </div>

      {/* Add / Block Entity Form */}
      <form
        onSubmit={handleCreateOrUpdateBlock}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 text-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
              <UserX className="w-4 h-4 text-rose-600" />
              <span>Add Client / IP / Phone / Device to Full Blocklist</span>
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Select any registered client to auto-fill their Phone, Email, IP &amp; Device ID — or type manually.
            </p>
          </div>
          <select
            value={selectedClientId}
            onChange={(e) => handleSelectClientPreset(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white max-w-xs"
          >
            <option value="">-- Quick Pick Registered Client (Optional) --</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.firstName} {c.lastName} · +91 {c.phone} ({c.accountStatus})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
              Display Label / Client Name
            </label>
            <input
              type="text"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              placeholder="e.g. Rahul Verma (Harassment)"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
              Mobile Phone Number (10-digit)
            </label>
            <input
              type="text"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="e.g. 9876543210"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
              Email Address
            </label>
            <input
              type="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="e.g. spammer@gmail.com"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
              IP Address (Comma separated if multiple)
            </label>
            <input
              type="text"
              value={ipInput}
              onChange={(e) => setIpInput(e.target.value)}
              placeholder="e.g. 106.215.42.19"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
              Phone / Browser Device ID
            </label>
            <input
              type="text"
              value={deviceInput}
              onChange={(e) => setDeviceInput(e.target.value)}
              placeholder="e.g. UF-DEV-8A91C2"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
              PAN Number (Optional)
            </label>
            <input
              type="text"
              value={panInput}
              onChange={(e) => setPanInput(e.target.value.toUpperCase())}
              placeholder="e.g. ABCDE1234F"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-mono uppercase text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {ipMatchesAdminCaller && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-[11px] font-semibold">
              Note: IP <strong>{callerIp}</strong> matches your own current Admin browser IP. Blocking it will also block the public homepage on this browser (you can always open Admin via <code className="font-mono">?admin=1</code>).
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold shrink-0 cursor-pointer">
              <input
                type="checkbox"
                checked={includeSelfIp}
                onChange={(e) => setIncludeSelfIp(e.target.checked)}
                className="rounded accent-rose-600"
              />
              <span>Confirm Block This IP</span>
            </label>
          </div>
        )}

        {/* Reason & Scope Controls */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mr-1">
              Quick Reason:
            </span>
            {REASON_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReasonInput(preset)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                  reasonInput === preset
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-rose-400'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={reasonInput}
            onChange={(e) => setReasonInput(e.target.value)}
            placeholder="Reason shown on client's locked screen..."
            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
          />
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={blockWebsite}
                onChange={(e) => setBlockWebsite(e.target.checked)}
                className="w-4 h-4 accent-rose-600 rounded"
              />
              <span>Block Website &amp; App Opening</span>
            </label>
            <label className="inline-flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={blockLogin}
                onChange={(e) => setBlockLogin(e.target.checked)}
                className="w-4 h-4 accent-rose-600 rounded"
              />
              <span>Block Login, Register &amp; OTP</span>
            </label>
            <label className="inline-flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={blockLoanApply}
                onChange={(e) => setBlockLoanApply(e.target.checked)}
                className="w-4 h-4 accent-rose-600 rounded"
              />
              <span>Block New Loan Apply</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={busyId === 'create-form'}
            className="min-h-[42px] px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs inline-flex items-center justify-center gap-2 shadow-sm shrink-0"
          >
            <Ban className="w-4 h-4" />
            <span>{busyId === 'create-form' ? 'Locking Access...' : 'Block Everything Now'}</span>
          </button>
        </div>
      </form>

      {/* Active & Historical Rules List */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search blocked Name, Mobile, IP, Device ID, PAN..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            {[
              { id: 'all', label: `All (${rules.length})` },
              { id: 'active', label: `Blocked Now (${activeRules.length})` },
              { id: 'inactive', label: `Unblocked (${rules.length - activeRules.length})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id as 'all' | 'active' | 'inactive')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors ${
                  statusFilter === f.id
                    ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredRules.length === 0 ? (
          <div className="p-8 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 space-y-1">
            <ShieldCheck className="w-7 h-7 text-emerald-500 mx-auto" />
            <strong className="block text-slate-800 dark:text-slate-200">
              No Blocked Entities Matching Current Filter
            </strong>
            <span>
              Use the form above or click &quot;Block (IP + App)&quot; on any user in New Users, Clients 360°, or Fraud Shield.
            </span>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredRules.map((rule) => {
              const isBusy = busyId === rule.id;
              return (
                <div
                  key={rule.id}
                  className={`p-4 rounded-2xl border text-xs space-y-3 ${
                    rule.isActive
                      ? 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-300 dark:border-rose-800'
                      : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 opacity-80'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                            rule.isActive
                              ? 'bg-rose-600 text-white'
                              : 'bg-emerald-600 text-white'
                          }`}
                        >
                          {rule.isActive ? 'BLOCKED ACTIVE' : 'UNBLOCKED'}
                        </span>
                        <strong className="text-sm font-black text-slate-950 dark:text-white">
                          {rule.label}
                        </strong>
                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {rule.id} · Updated {formatDate(rule.updatedAt)} IST
                        </span>
                      </div>

                      <p className="text-rose-900 dark:text-rose-200 font-semibold">
                        Reason: {rule.reason}
                      </p>

                      {/* Matched Identifier Chips */}
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                        {rule.phone && (
                          <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1">
                            <Phone className="w-3 h-3 text-rose-600" />
                            <span>+91 {rule.phone}</span>
                          </span>
                        )}
                        {rule.email && (
                          <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1">
                            <Mail className="w-3 h-3 text-rose-600" />
                            <span>{rule.email}</span>
                          </span>
                        )}
                        {rule.ipAddress && (
                          <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 inline-flex items-center gap-1">
                            <WifiOff className="w-3 h-3" />
                            <span>IP: {rule.ipAddress}</span>
                          </span>
                        )}
                        {rule.deviceId && (
                          <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 inline-flex items-center gap-1">
                            <Cpu className="w-3 h-3" />
                            <span>Device: {rule.deviceId}</span>
                          </span>
                        )}
                        {rule.panNumber && (
                          <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
                            PAN: {rule.panNumber}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Rule Action Controls */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {rule.isActive ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleUnblockOrDelete(rule, false)}
                          className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black inline-flex items-center gap-1.5"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Unblock Everything</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleRuleField(rule, { isActive: true })}
                          className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black inline-flex items-center gap-1.5"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Re-Block Now</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUnblockOrDelete(rule, true)}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold inline-flex items-center gap-1"
                        title="Delete rule & restore access"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>

                  {/* Individual Scope Toggles (Admin Chooses Exact Lock Scope) */}
                  <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/70 flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mr-1">
                      Admin Controls:
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleToggleRuleField(rule, { blockWebsite: !rule.blockWebsite })
                      }
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                        rule.blockWebsite
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      <GlobeLock className="w-3 h-3" />
                      <span>Website &amp; App: {rule.blockWebsite ? 'BLOCKED' : 'Allowed'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleToggleRuleField(rule, { blockLogin: !rule.blockLogin })
                      }
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                        rule.blockLogin
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      <ShieldAlert className="w-3 h-3" />
                      <span>Login &amp; OTP: {rule.blockLogin ? 'BLOCKED' : 'Allowed'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleToggleRuleField(rule, { blockLoanApply: !rule.blockLoanApply })
                      }
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                        rule.blockLoanApply
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      <Ban className="w-3 h-3" />
                      <span>New Loan Apply: {rule.blockLoanApply ? 'BLOCKED' : 'Allowed'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
