import React, { useMemo, useState } from 'react';
import { LoanApplication } from '../../types/loan';
import {
  addClientNotification,
  buildNotificationForApplication,
  updateApplication,
} from '../../utils/storage';
import { formatDate, formatINRShort, getStatusMeta } from '../../utils/formatters';
import {
  CheckCircle2,
  Eye,
  FileWarning,
  Landmark,
  Search,
  ShieldCheck,
  X,
  RefreshCw,
} from 'lucide-react';

interface AdminNachDeskPanelProps {
  applications: LoanApplication[];
  onRefresh: () => void;
  onInspectApp: (app: LoanApplication) => void;
}

type NachFilter =
  | 'all'
  | 'needs_action'
  | 'proofs_uploaded'
  | 'pending_auth'
  | 'verified_active'
  | 'bounced'
  | 'not_started';

export const AdminNachDeskPanel: React.FC<AdminNachDeskPanelProps> = ({
  applications,
  onRefresh,
  onInspectApp,
}) => {
  const [filter, setFilter] = useState<NachFilter>('all');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [remarkDrafts, setRemarkDrafts] = useState<Record<string, string>>({});
  const [umnDrafts, setUmnDrafts] = useState<Record<string, string>>({});
  const [bounceDrafts, setBounceDrafts] = useState<Record<string, string>>({});
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    src: string;
    title: string;
    subtitle: string;
  } | null>(null);

  const activeFiles = useMemo(
    () => applications.filter((a) => a.status !== 'rejected'),
    [applications]
  );

  const stats = useMemo(() => {
    let submitted = 0;
    let proofsPending = 0;
    let pendingAuth = 0;
    let verifiedActive = 0;
    let bounced = 0;

    for (const app of activeFiles) {
      const dc = app.disbursalChecklist;
      const proofs = Array.isArray(dc?.eMandateProofFiles) ? dc.eMandateProofFiles : [];
      const proofStatus =
        dc?.eMandateProofStatus || (proofs.length > 0 ? 'Pending Review' : 'Not Uploaded');
      const mStatus = dc?.eMandateStatus || 'Not Started';

      if (
        dc?.eMandateSubmittedAt ||
        dc?.eMandateUpiId ||
        dc?.eMandateCardLast4 ||
        dc?.eMandateBankName ||
        dc?.eMandateAadhaarMobileLast4 ||
        proofs.length > 0 ||
        mStatus !== 'Not Started'
      ) {
        submitted += 1;
      }
      if (proofs.length > 0 && proofStatus === 'Pending Review') proofsPending += 1;
      if (mStatus === 'Pending Auth') pendingAuth += 1;
      if (mStatus === 'Verified Active') verifiedActive += 1;
      if (mStatus === 'Bounced' || proofStatus === 'Re-upload Requested') bounced += 1;
    }

    return { submitted, proofsPending, pendingAuth, verifiedActive, bounced };
  }, [activeFiles]);

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeFiles
      .filter((app) => {
        const dc = app.disbursalChecklist;
        const proofs = Array.isArray(dc?.eMandateProofFiles) ? dc.eMandateProofFiles : [];
        const proofStatus =
          dc?.eMandateProofStatus || (proofs.length > 0 ? 'Pending Review' : 'Not Uploaded');
        const mStatus = dc?.eMandateStatus || 'Not Started';

        if (filter === 'needs_action') {
          const needs =
            (proofs.length > 0 && proofStatus === 'Pending Review') ||
            mStatus === 'Pending Auth' ||
            mStatus === 'Bounced' ||
            proofStatus === 'Re-upload Requested';
          if (!needs) return false;
        } else if (filter === 'proofs_uploaded' && proofs.length === 0) {
          return false;
        } else if (filter === 'pending_auth' && mStatus !== 'Pending Auth') {
          return false;
        } else if (filter === 'verified_active' && mStatus !== 'Verified Active') {
          return false;
        } else if (
          filter === 'bounced' &&
          mStatus !== 'Bounced' &&
          proofStatus !== 'Re-upload Requested'
        ) {
          return false;
        } else if (filter === 'not_started' && mStatus !== 'Not Started') {
          return false;
        }

        if (!q) return true;
        return [
          app.id,
          app.customer.fullName,
          app.customer.mobile,
          dc?.eMandateMethod || '',
          dc?.eMandateUpiId || '',
          dc?.eMandateBankName || '',
          dc?.eMandateCardLast4 || '',
          dc?.eMandateRef || '',
          dc?.eMandateUmn || '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        const score = (app: LoanApplication) => {
          const dc = app.disbursalChecklist;
          const proofs = Array.isArray(dc?.eMandateProofFiles) ? dc.eMandateProofFiles : [];
          const ps =
            dc?.eMandateProofStatus || (proofs.length > 0 ? 'Pending Review' : 'Not Uploaded');
          if (proofs.length > 0 && ps === 'Pending Review') return 0;
          if (dc?.eMandateStatus === 'Pending Auth') return 1;
          if (dc?.eMandateStatus === 'Bounced' || ps === 'Re-upload Requested') return 2;
          if (dc?.eMandateStatus === 'Verified Active') return 3;
          if (proofs.length > 0) return 4;
          return 5;
        };
        const diff = score(a) - score(b);
        if (diff !== 0) return diff;
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      });
  }, [activeFiles, filter, search]);

  const showToast = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3800);
  };

  const handleVerifyProofs = (app: LoanApplication) => {
    const dc = app.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const nowIso = new Date().toISOString();
    const remark = (remarkDrafts[app.id] ?? dc.eMandateProofAdminRemark ?? '').trim();
    const updated = updateApplication(app.id, {
      disbursalChecklist: {
        ...dc,
        eMandateProofStatus: 'Verified',
        eMandateProofVerifiedAt: nowIso,
        eMandateProofAdminRemark: remark || undefined,
      },
      timeline: [
        {
          id: `tl-mpv-${Date.now()}`,
          timestamp: nowIso,
          title: 'e-Mandate Proof Photos Verified & Locked ✓',
          description:
            'Accounts Desk verified uploaded e-Mandate proof photos. Client upload is now permanently locked.',
          actor: 'Udaan Finance Accounts Desk',
          stage: app.status,
          isClientVisible: true,
        },
        ...app.timeline,
      ],
    });
    if (updated) {
      addClientNotification(
        buildNotificationForApplication(
          updated,
          `e-Mandate Proofs Verified ✓ (${updated.id})`,
          'Your uploaded e-Mandate proof photos have been verified by Udaan Finance Accounts Desk.',
          'Udaan Finance Accounts Desk'
        )
      );
      onRefresh();
      showToast(`Proofs verified & locked for ${app.customer.fullName} (${app.id}).`);
    }
  };

  const handleRequestReupload = (app: LoanApplication) => {
    const dc = app.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const nowIso = new Date().toISOString();
    const remark =
      (remarkDrafts[app.id] ?? '').trim() ||
      'Uploaded proof photo(s) were unclear or incomplete. Please re-upload clear photos.';
    const updated = updateApplication(app.id, {
      disbursalChecklist: {
        ...dc,
        eMandateProofStatus: 'Re-upload Requested',
        eMandateProofAdminRemark: remark,
        eMandateProofVerifiedAt: undefined,
      },
      timeline: [
        {
          id: `tl-mpr-${Date.now()}`,
          timestamp: nowIso,
          title: 'e-Mandate Proof Re-upload Requested',
          description: remark,
          actor: 'Udaan Finance Accounts Desk',
          stage: app.status,
          isClientVisible: true,
        },
        ...app.timeline,
      ],
    });
    if (updated) {
      addClientNotification(
        buildNotificationForApplication(
          updated,
          `Re-upload e-Mandate Proof Photos (${updated.id})`,
          remark,
          'Udaan Finance Accounts Desk'
        )
      );
      onRefresh();
      showToast(`Re-upload requested from ${app.customer.fullName} (${app.id}).`);
    }
  };

  const handleUpdateMandateStatus = (
    app: LoanApplication,
    nextStatus: 'Verified Active' | 'Bounced'
  ) => {
    const dc = app.disbursalChecklist || {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started' as const,
    };
    const nowIso = new Date().toISOString();
    const method = dc.eMandateMethod || 'UPI AutoPay';
    const umnVal =
      (umnDrafts[app.id] ?? dc.eMandateUmn ?? dc.eMandateRef ?? '').trim() ||
      (nextStatus === 'Verified Active' ? `UMN${Date.now().toString().slice(-10)}@okaxis` : '');
    const reason =
      (bounceDrafts[app.id] ?? dc.eMandateBounceReason ?? '').trim() ||
      'Bank mandate authorization failed';

    const updated = updateApplication(app.id, {
      disbursalChecklist: {
        ...dc,
        eMandateStatus: nextStatus,
        eMandateMethod: method,
        ...(umnVal ? { eMandateRef: umnVal, eMandateUmn: umnVal } : {}),
        ...(nextStatus === 'Verified Active'
          ? { eMandateVerifiedAt: nowIso, eMandateBounceReason: undefined }
          : { eMandateBounceReason: reason }),
      },
      timeline: [
        {
          id: `tl-nm-${Date.now()}`,
          timestamp: nowIso,
          title: `NPCI e-Mandate Updated: ${nextStatus}`,
          description:
            nextStatus === 'Bounced'
              ? `e-Mandate Bounced (${method}). Reason: ${reason}`
              : `e-Mandate (${method}) marked Verified Active · UMN/Ref: ${umnVal}.`,
          actor: 'Udaan Finance NACH Desk',
          stage: app.status,
          isClientVisible: true,
        },
        ...app.timeline,
      ],
    });
    if (updated) {
      addClientNotification(
        buildNotificationForApplication(
          updated,
          nextStatus === 'Bounced'
            ? `Action Required: Auto-Debit e-Mandate Bounced (${updated.id})`
            : `Auto-Debit e-Mandate Active ✓ (${updated.id})`,
          nextStatus === 'Bounced'
            ? `Your ${method} auto-debit mandate bounced (${reason}). Open My Loan Vault to re-authorize UPI AutoPay / e-NACH.`
            : `Your NPCI ${method} mandate (${umnVal}) is Verified Active.`,
          'Udaan Finance NACH Operations'
        )
      );
      onRefresh();
      showToast(`${app.customer.fullName} mandate marked "${nextStatus}" live!`);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Landmark className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              NPCI e-NACH / UPI AutoPay Mandate Desk
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Review all client-submitted mandate details, inspect 2–4 proof photos, request re-upload, verify &amp; lock proofs, or mark mandates Active / Bounced in one place.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] font-bold uppercase text-slate-500 block">Started / Active</span>
          <strong className="text-lg font-black text-slate-900 dark:text-white">{stats.submitted}</strong>
        </div>
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60">
          <span className="text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300 block">Proofs to Review</span>
          <strong className="text-lg font-black text-amber-900 dark:text-amber-200">{stats.proofsPending}</strong>
        </div>
        <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-300 dark:border-sky-700/60">
          <span className="text-[10px] font-bold uppercase text-sky-800 dark:text-sky-300 block">Pending Auth</span>
          <strong className="text-lg font-black text-sky-900 dark:text-sky-200">{stats.pendingAuth}</strong>
        </div>
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700/60">
          <span className="text-[10px] font-bold uppercase text-emerald-800 dark:text-emerald-300 block">Verified Active</span>
          <strong className="text-lg font-black text-emerald-900 dark:text-emerald-200">{stats.verifiedActive}</strong>
        </div>
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-700/60 col-span-2 sm:col-span-1">
          <span className="text-[10px] font-bold uppercase text-rose-800 dark:text-rose-300 block">Bounced / Re-upload</span>
          <strong className="text-lg font-black text-rose-900 dark:text-rose-200">{stats.bounced}</strong>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="flex overflow-x-auto no-scrollbar items-center gap-1.5 flex-1">
          {(
            [
              { id: 'all', label: `All (${activeFiles.length})` },
              {
                id: 'needs_action',
                label: `Needs Action (${stats.proofsPending + stats.pendingAuth + stats.bounced})`,
              },
              { id: 'proofs_uploaded', label: 'Proofs Uploaded' },
              { id: 'pending_auth', label: `Pending Auth (${stats.pendingAuth})` },
              { id: 'verified_active', label: `Verified (${stats.verifiedActive})` },
              { id: 'bounced', label: `Bounced (${stats.bounced})` },
              { id: 'not_started', label: 'Not Started' },
            ] as Array<{ id: NachFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors ${
                filter === f.id
                  ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative lg:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Name, Mobile, File ID, UPI..."
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
          />
        </div>
      </div>

      {/* Mandate Cards */}
      {filteredApps.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Is filter me koi e-NACH / mandate record nahi mila.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filteredApps.map((app) => {
            const dc = app.disbursalChecklist;
            const proofs = Array.isArray(dc?.eMandateProofFiles) ? dc.eMandateProofFiles : [];
            const proofStatus =
              dc?.eMandateProofStatus || (proofs.length > 0 ? 'Pending Review' : 'Not Uploaded');
            const mStatus = dc?.eMandateStatus || 'Not Started';
            const mode = dc?.eMandateMethod || 'Not Selected';
            const hasDetails = Boolean(
              dc?.eMandateUpiId ||
                dc?.eMandateCardLast4 ||
                dc?.eMandateBankName ||
                dc?.eMandateAccountLast4 ||
                dc?.eMandateAadhaarMobileLast4 ||
                dc?.eMandateRef
            );

            return (
              <div
                key={app.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {app.customer.fullName}
                      </strong>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {app.id} · +91 {app.customer.mobile}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {formatINRShort(app.loanRequest.requestedAmount)} · {getStatusMeta(app.status).label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px]">
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold border ${
                          mStatus === 'Verified Active'
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                            : mStatus === 'Bounced'
                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                            : mStatus === 'Pending Auth'
                            ? 'bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-300 dark:border-sky-700'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        Mandate: {mStatus}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold">
                        Mode: {mode}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold border ${
                          proofStatus === 'Verified'
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                            : proofStatus === 'Re-upload Requested'
                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                            : proofStatus === 'Pending Review'
                            ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                            : 'bg-white dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        Proof Photos: {proofs.length}/4 ({proofStatus})
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectApp(app)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 font-black text-[11px] inline-flex items-center gap-1 self-start shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Open Full File</span>
                  </button>
                </div>

                {/* Safe Client-Submitted Details */}
                {hasDetails ? (
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-800 dark:text-slate-200">
                    {dc?.eMandateUpiId && (
                      <span>
                        UPI ID: <strong className="font-mono">{dc.eMandateUpiId}</strong>
                        {dc.eMandatePreferredApp ? ` (${dc.eMandatePreferredApp})` : ''}
                      </span>
                    )}
                    {dc?.eMandateCardLast4 && (
                      <span>
                        Card: <strong className="font-mono">{dc.eMandateCardNetwork || 'Card'} •••• {dc.eMandateCardLast4}</strong>
                      </span>
                    )}
                    {dc?.eMandateBankName && (
                      <span>
                        Bank: <strong>{dc.eMandateBankName}</strong>
                      </span>
                    )}
                    {dc?.eMandateAccountHolder && (
                      <span>
                        Holder: <strong>{dc.eMandateAccountHolder}</strong>
                      </span>
                    )}
                    {dc?.eMandateAccountLast4 && (
                      <span>
                        A/C: <strong className="font-mono">•••• {dc.eMandateAccountLast4}</strong>
                      </span>
                    )}
                    {dc?.eMandateIfsc && (
                      <span>
                        IFSC: <strong className="font-mono">{dc.eMandateIfsc}</strong>
                      </span>
                    )}
                    {dc?.eMandateAadhaarMobileLast4 && (
                      <span>
                        Aadhaar Mobile: <strong className="font-mono">••••••{dc.eMandateAadhaarMobileLast4}</strong>
                      </span>
                    )}
                    {(dc?.eMandateUmn || dc?.eMandateRef) && (
                      <span>
                        UMN / Ref: <strong className="font-mono text-emerald-700 dark:text-emerald-400">{dc.eMandateUmn || dc.eMandateRef}</strong>
                      </span>
                    )}
                    {dc?.eMandateSubmittedAt && (
                      <span className="text-slate-500">
                        Submitted: {formatDate(dc.eMandateSubmittedAt)}
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Client ne abhi tak koi mandate detail submit nahi ki hai.
                  </p>
                )}

                {/* Proof Photo Grid */}
                {proofs.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/60 space-y-2">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {proofs.map((pf, idx) => (
                        <button
                          key={pf.id}
                          type="button"
                          onClick={() =>
                            setLightboxPhoto({
                              src: pf.fileDataUrl,
                              title: `${app.customer.fullName} · Proof #${idx + 1}`,
                              subtitle: `${app.id} · ${pf.fileName}`,
                            })
                          }
                          className="group relative aspect-square sm:aspect-video rounded-lg overflow-hidden border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900"
                        >
                          <img
                            src={pf.fileDataUrl}
                            alt={pf.fileName}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <span className="absolute bottom-0 inset-x-0 bg-slate-950/70 text-white text-[9px] font-bold px-1.5 py-0.5 truncate">
                            #{idx + 1} · Zoom
                          </span>
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={remarkDrafts[app.id] ?? dc?.eMandateProofAdminRemark ?? ''}
                        onChange={(e) =>
                          setRemarkDrafts((prev) => ({ ...prev, [app.id]: e.target.value }))
                        }
                        placeholder="Optional remark / re-upload reason for client..."
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[11px] text-slate-900 dark:text-white"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleRequestReupload(app)}
                          className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-rose-50 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 font-bold text-[11px] inline-flex items-center gap-1"
                        >
                          <FileWarning className="w-3.5 h-3.5" />
                          <span>Ask Re-upload</span>
                        </button>
                        {proofStatus !== 'Verified' && (
                          <button
                            type="button"
                            onClick={() => handleVerifyProofs(app)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-[11px] inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Verify &amp; Lock ✓</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Quick Mandate Status Controls */}
                <div className="flex flex-col md:flex-row md:items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <input
                    type="text"
                    value={umnDrafts[app.id] ?? dc?.eMandateUmn ?? dc?.eMandateRef ?? ''}
                    onChange={(e) =>
                      setUmnDrafts((prev) => ({
                        ...prev,
                        [app.id]: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="UMN / Mandate Ref (auto if blank)"
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-mono text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={bounceDrafts[app.id] ?? dc?.eMandateBounceReason ?? ''}
                    onChange={(e) =>
                      setBounceDrafts((prev) => ({ ...prev, [app.id]: e.target.value }))
                    }
                    placeholder="Bounce reason (if Bounced)"
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] text-slate-900 dark:text-white"
                  />
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleUpdateMandateStatus(app, 'Verified Active')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] inline-flex items-center gap-1"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Mark Active</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateMandateStatus(app, 'Bounced')}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px]"
                    >
                      Mark Bounced
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox Modal for Proof Photo Zoom */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <strong className="text-sm font-extrabold text-slate-900 dark:text-white block">
                  {lightboxPhoto.title}
                </strong>
                <span className="text-[11px] text-slate-500">{lightboxPhoto.subtitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightboxPhoto.src}
              alt={lightboxPhoto.title}
              className="w-full max-h-[70vh] object-contain rounded-xl bg-slate-100 dark:bg-slate-950"
            />
          </div>
        </div>
      )}
    </div>
  );
};
