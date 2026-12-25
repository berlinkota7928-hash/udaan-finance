import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Search,
  Sparkles,
  QrCode,
  Send,
  EyeOff,
  RotateCw,
  CheckCircle2,
  Bell,
} from 'lucide-react';
import { LoanApplication } from '../../types/loan';
import { formatINR } from '../../utils/formatters';
import { getAppConfig, getApplications } from '../../utils/storage';
import {
  disableAdminCongratsPush,
  getDefaultCongratsMessage,
  getDefaultCongratsTitle,
  saveAdminCongratsPush,
} from '../../utils/adminCongratsHelper';

interface AdminCongratsControlToolProps {
  /** If provided, locks onto this specific loan file (for 360° View / Loan Decision Modal) */
  app?: LoanApplication;
  /** If true, renders a search box so Admin can search ANY client/loan and push directly */
  allowSearch?: boolean;
  onUpdated?: (updated: LoanApplication) => void;
  onToast?: (msg: string) => void;
}

export const AdminCongratsControlTool: React.FC<AdminCongratsControlToolProps> = ({
  app: lockedApp,
  allowSearch = false,
  onUpdated,
  onToast,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedAppId, setSelectedAppId] = useState<string>(lockedApp?.id || '');
  const [tick, setTick] = useState<number>(0);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setTick((n) => n + 1);
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  const allApps = useMemo(() => {
    void tick;
    return getApplications();
  }, [tick]);

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allApps.slice(0, 12);
    return allApps
      .filter((a) => {
        return (
          a.id.toLowerCase().includes(q) ||
          a.customer.fullName.toLowerCase().includes(q) ||
          (a.customer.mobile || '').replace(/\D/g, '').includes(q.replace(/\D/g, '') || q) ||
          (a.customer.email || '').toLowerCase().includes(q) ||
          (a.customer.panNumber || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 15);
  }, [allApps, searchQuery]);

  const targetApp = useMemo(() => {
    if (lockedApp) {
      return allApps.find((a) => a.id === lockedApp.id) || lockedApp;
    }
    if (selectedAppId) {
      return allApps.find((a) => a.id === selectedAppId);
    }
    return filteredApps[0];
  }, [lockedApp, selectedAppId, allApps, filteredApps]);

  const existingPush = targetApp?.disbursalChecklist?.adminCongratsPush;

  const [title, setTitle] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  const [amountOverride, setAmountOverride] = useState<string>('');
  const [docFeeAmount, setDocFeeAmount] = useState<string>('999');
  const [ctaLabel, setCtaLabel] = useState<string>('');
  const [showPopup, setShowPopup] = useState<boolean>(true);
  const [showBanner, setShowBanner] = useState<boolean>(true);
  const [showDocFeePayButton, setShowDocFeePayButton] = useState<boolean>(true);
  const [notifyClient, setNotifyClient] = useState<boolean>(true);

  useEffect(() => {
    if (!targetApp) return;
    const p = targetApp.disbursalChecklist?.adminCongratsPush;
    const defaultFee =
      p?.docFeeAmount ??
      targetApp.disbursalChecklist?.docFeeAmount ??
      getAppConfig().documentationFeeAmount ??
      999;
    setTitle(p?.title || getDefaultCongratsTitle(targetApp));
    setMessage(p?.message || getDefaultCongratsMessage(targetApp));
    setAmountOverride(p?.amountOverride ? String(p.amountOverride) : '');
    setDocFeeAmount(String(defaultFee));
    setCtaLabel(p?.ctaLabel || `Pay ₹${defaultFee} Documentation Fee Now →`);
    setShowPopup(p ? p.showPopup : true);
    setShowBanner(p ? p.showBanner : true);
    setShowDocFeePayButton(p ? p.showDocFeePayButton : true);
  }, [targetApp?.id]);

  const flash = (msg: string) => {
    setFeedback(msg);
    onToast?.(msg);
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const handleSendLive = (bumpNonce: boolean) => {
    if (!targetApp) return;
    const feeVal = Math.max(1, Number(docFeeAmount) || 999);
    const amtVal = Number(amountOverride);
    const updated = saveAdminCongratsPush(targetApp, {
      enabled: true,
      showPopup,
      showBanner,
      showDocFeePayButton,
      docFeeAmount: feeVal,
      title: title.trim() || getDefaultCongratsTitle(targetApp),
      message: message.trim() || getDefaultCongratsMessage(targetApp),
      amountOverride: !Number.isNaN(amtVal) && amtVal > 0 ? amtVal : undefined,
      ctaLabel: ctaLabel.trim() || `Pay ₹${feeVal} Documentation Fee Now →`,
      bumpNonce,
      notifyClient,
    });
    if (updated) {
      onUpdated?.(updated);
      flash(
        bumpNonce
          ? `Animated Congratulations Popup & Banner re-sent LIVE to ${updated.customer.fullName} (${updated.id})!`
          : `Congratulations Banner${showPopup ? ' + Popup' : ''} is now LIVE for ${updated.customer.fullName} (${updated.id})!`
      );
    }
  };

  const handleTurnOff = () => {
    if (!targetApp) return;
    const updated = disableAdminCongratsPush(targetApp);
    if (updated) {
      onUpdated?.(updated);
      flash(`Congratulations Popup & Banner turned OFF for ${updated.customer.fullName} (${updated.id}).`);
    }
  };

  const isLive = existingPush?.enabled === true;

  return (
    <div className="rounded-2xl border-2 border-amber-400/70 dark:border-amber-500/45 bg-gradient-to-br from-[#FFFBEB] via-white to-amber-50/50 dark:from-[#0C192E] dark:via-slate-900 dark:to-[#131A26] p-4 sm:p-5 space-y-3.5 shadow-xs text-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-amber-200/80 dark:border-slate-700 pb-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-slate-950 text-amber-400 flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-black text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
              <span>Admin Loan Congratulations Popup &amp; Banner Control</span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                  isLive
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {isLive ? 'LIVE IN CLIENT APP' : 'OFF (HIDDEN)'}
              </span>
            </h4>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              Sirf tabhi dikhega jab Admin ON karega. Client ke App, Profile Hub aur animated Popup Box me custom message + Documentation Fee pay button direct bhejein.
            </p>
          </div>
        </div>
      </div>

      {feedback && (
        <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Search & Pick Any Client (Standalone Mode) */}
      {allowSearch && !lockedApp && (
        <div className="space-y-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Client Name, Mobile, PAN, Email ya Loan ID search karein..."
              className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-amber-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>

          {filteredApps.length > 0 ? (
            <select
              aria-label="Select client loan file"
              value={targetApp?.id || ''}
              onChange={(e) => setSelectedAppId(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold text-slate-900 dark:text-white"
            >
              {filteredApps.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.id} · {a.customer.fullName} · {a.customer.mobile} · {formatINR(a.sanctionDetails?.sanctionedAmount || a.loanRequest.requestedAmount)} · [{a.disbursalChecklist?.adminCongratsPush?.enabled ? 'CONGRATS ON' : a.status.toUpperCase()}]
                </option>
              ))}
            </select>
          ) : (
            <p className="text-[11px] text-slate-500">Koi matching client ya loan file nahi mili.</p>
          )}
        </div>
      )}

      {!targetApp ? (
        <p className="text-[11px] text-slate-500">Pehle koi loan application select karein.</p>
      ) : (
        <div className="space-y-3">
          {/* Selected Client Strip */}
          <div className="p-2.5 rounded-xl bg-white/80 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <strong className="text-slate-900 dark:text-white font-extrabold">
                {targetApp.customer.fullName}
              </strong>{' '}
              <span className="font-mono text-slate-500 dark:text-slate-400">
                · {targetApp.id} · {targetApp.customer.mobile}
              </span>
            </div>
            <span className="font-mono font-bold text-amber-700 dark:text-amber-300">
              {formatINR(
                targetApp.sanctionDetails?.sanctionedAmount ||
                  targetApp.loanRequest.requestedAmount
              )}
            </span>
          </div>

          {/* Toggle Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPopup((v) => !v)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1.5 border ${
                showPopup
                  ? 'bg-slate-950 text-amber-300 border-amber-400'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Animated Popup: {showPopup ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowBanner((v) => !v)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1.5 border ${
                showBanner
                  ? 'bg-amber-400 text-slate-950 border-amber-500'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>App + Profile Banner: {showBanner ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowDocFeePayButton((v) => !v)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1.5 border ${
                showDocFeePayButton
                  ? 'bg-emerald-600 text-white border-emerald-700'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Pay Doc Fee Button: {showDocFeePayButton ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => setNotifyClient((v) => !v)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1.5 border ${
                notifyClient
                  ? 'bg-sky-600 text-white border-sky-700'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Portal Alert: {notifyClient ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          {/* Editable Message Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Congratulations Headline
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold text-slate-900 dark:text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Congratulations Message (Banner &amp; Popup me dikhega)
              </label>
              <textarea
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-medium text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Approved Amount Override (Optional ₹)
              </label>
              <input
                type="number"
                value={amountOverride}
                onChange={(e) => setAmountOverride(e.target.value)}
                placeholder={`Default: ${
                  targetApp.sanctionDetails?.sanctionedAmount ||
                  targetApp.loanRequest.requestedAmount
                }`}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono font-bold text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Documentation Fee Amount (₹)
              </label>
              <input
                type="number"
                value={docFeeAmount}
                onChange={(e) => {
                  const v = e.target.value;
                  setDocFeeAmount(v);
                  setCtaLabel(`Pay ₹${Number(v) || 999} Documentation Fee Now →`);
                }}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono font-bold text-slate-900 dark:text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Documentation Fee Button Text
              </label>
              <input
                type="text"
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleSendLive(!isLive)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black inline-flex items-center gap-1.5 shadow-sm"
            >
              <Send className="w-4 h-4" />
              <span>{isLive ? 'Update Live Message ✓' : 'Send Congratulations Live ✓'}</span>
            </button>

            {isLive && (
              <button
                type="button"
                onClick={() => handleSendLive(true)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 font-black inline-flex items-center gap-1.5"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Re-Trigger Popup Again</span>
              </button>
            )}

            {isLive && (
              <button
                type="button"
                onClick={handleTurnOff}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black inline-flex items-center gap-1.5"
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>Turn OFF / Hide</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
