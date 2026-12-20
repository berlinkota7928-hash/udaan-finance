import React, { useEffect, useState } from 'react';
import {
  LoanApplication,
  PendingIssueCategory,
  PendingIssueFix,
  PendingIssuePriority,
  RegisteredClient,
} from '../../types/loan';
import { formatDate } from '../../utils/formatters';
import {
  compressIssueImageFile,
  detectAutoLoanBlockers,
  ISSUE_CATEGORY_META,
  ISSUE_PRESETS,
} from '../../utils/pendingIssueHelper';
import {
  addClientNotification,
  getWebsiteConfig,
  updateApplication,
} from '../../utils/storage';
import { normalizeIndianWhatsAppNumber } from '../../utils/whatsappHelper';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  MessageCircle,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

interface AdminPendingIssueToolProps {
  app: LoanApplication;
  client?: RegisteredClient;
  onUpdated: (updatedApp: LoanApplication) => void;
  onToast?: (msg: string) => void;
}

export const AdminPendingIssueTool: React.FC<AdminPendingIssueToolProps> = ({
  app,
  client,
  onUpdated,
  onToast,
}) => {
  const existing = app.disbursalChecklist?.pendingIssueFix;
  const [category, setCategory] = useState<PendingIssueCategory>(
    existing?.category || 'kyc_document'
  );
  const [priority, setPriority] = useState<PendingIssuePriority>(
    existing?.priority || 'critical'
  );
  const [title, setTitle] = useState<string>(existing?.title || '');
  const [reason, setReason] = useState<string>(existing?.reason || '');
  const [requiredAction, setRequiredAction] = useState<string>(
    existing?.requiredAction || ''
  );
  const [adminPhotoDataUrl, setAdminPhotoDataUrl] = useState<string>(
    existing?.adminPhotoDataUrl || ''
  );
  const [adminPhotoCaption, setAdminPhotoCaption] = useState<string>(
    existing?.adminPhotoCaption || ''
  );
  const [uploading, setUploading] = useState(false);
  const [zoomImg, setZoomImg] = useState<{ src: string; caption: string } | null>(null);
  const [localMsg, setLocalMsg] = useState<string | null>(null);

  useEffect(() => {
    const cur = app.disbursalChecklist?.pendingIssueFix;
    setCategory(cur?.category || 'kyc_document');
    setPriority(cur?.priority || 'critical');
    setTitle(cur?.title || '');
    setReason(cur?.reason || '');
    setRequiredAction(cur?.requiredAction || '');
    setAdminPhotoDataUrl(cur?.adminPhotoDataUrl || '');
    setAdminPhotoCaption(cur?.adminPhotoCaption || '');
  }, [app.id, app.disbursalChecklist?.pendingIssueFix?.updatedAt]);

  const notify = (msg: string) => {
    setLocalMsg(msg);
    onToast?.(msg);
    window.setTimeout(() => setLocalMsg(null), 3500);
  };

  const autoBlockers = detectAutoLoanBlockers(app, client);
  const isLive = Boolean(existing?.active && existing?.status !== 'resolved');
  const isClientSubmitted = existing?.status === 'client_submitted' && existing?.active;

  const handleUploadAdminPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const compressed = await compressIssueImageFile(file);
      setAdminPhotoDataUrl(compressed);
      notify('Reference photo attached! Click "Highlight & Notify Client" to publish.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not attach image.');
    } finally {
      setUploading(false);
    }
  };

  const persistIssue = (
    nextIssue: PendingIssueFix | undefined,
    toastText: string,
    sendAlert?: boolean
  ) => {
    const now = new Date().toISOString();
    const nextChecklist = {
      pennyDropVerified: Boolean(app.disbursalChecklist?.pennyDropVerified),
      eMandateStatus: app.disbursalChecklist?.eMandateStatus || 'Not Started',
      ...(app.disbursalChecklist || {}),
    };
    if (nextIssue) {
      nextChecklist.pendingIssueFix = nextIssue;
    } else {
      delete nextChecklist.pendingIssueFix;
    }

    const updated = updateApplication(app.id, {
      disbursalChecklist: nextChecklist,
      timeline: [
        ...app.timeline,
        {
          id: `TL-ADMIN-ISSUE-${Date.now()}`,
          stage: app.status,
          title: nextIssue
            ? nextIssue.status === 'resolved'
              ? `Pending Issue Resolved ✓ · ${nextIssue.title}`
              : nextIssue.active
              ? `Issue Highlighted to Client · ${nextIssue.title}`
              : `Pending Issue Hidden by Admin`
            : 'Pending Issue Cleared by Admin',
          description: nextIssue?.reason || 'Updated by Admin Support & Risk Desk.',
          actor: 'Admin Support & Risk Desk',
          timestamp: now,
          isClientVisible: Boolean(nextIssue?.active || nextIssue?.status === 'resolved'),
        },
      ],
    });

    if (sendAlert && nextIssue && nextIssue.active && nextIssue.status === 'open') {
      const site = getWebsiteConfig();
      const targetPhone = app.customer.mobile;
      addClientNotification({
        id: `NOTIF-ISSUE-${Date.now()}`,
        ownerUid: app.ownerUid,
        applicationId: app.id,
        clientName: app.customer.fullName,
        clientEmail: app.customer.email,
        clientPhone: targetPhone,
        partnerName:
          app.assignedPartner && app.assignedPartner !== 'Unassigned'
            ? app.assignedPartner
            : 'Udaan Finance Desk',
        title: `Action Required: ${nextIssue.title}`,
        message: `${nextIssue.reason} — Next Step: ${nextIssue.requiredAction}`,
        emailSubject: `[${site.companyLegalName}] Action Needed on ${app.id}: ${nextIssue.title}`,
        emailHighlights: [
          `File ID: ${app.id}`,
          `Issue: ${nextIssue.title}`,
          `What to do: ${nextIssue.requiredAction}`,
        ],
        stage: app.status === 'disbursed' ? 'disbursed' : app.status === 'approved' ? 'approved' : 'underwriting',
        channel: 'Underwriting Update',
        createdAt: now,
        isRead: false,
        sentBy: 'Admin Helpdesk Resolution Tool',
        hasPdfAttachment: false,
      });
    }

    if (updated) onUpdated(updated);
    notify(toastText);
  };

  const handlePublishIssue = () => {
    const cleanTitle = title.trim();
    const cleanReason = reason.trim();
    const cleanAction = requiredAction.trim();
    if (!cleanTitle || !cleanReason) {
      notify('Please enter Issue Title and Reason (or click a quick preset above).');
      return;
    }
    const now = new Date().toISOString();
    const nextIssue: PendingIssueFix = {
      active: true,
      category,
      priority,
      status: 'open',
      title: cleanTitle,
      reason: cleanReason,
      requiredAction:
        cleanAction || 'Open Profile -> Pending Status Fix and upload proof / reply.',
      ...(adminPhotoDataUrl ? { adminPhotoDataUrl } : {}),
      ...(adminPhotoCaption.trim() ? { adminPhotoCaption: adminPhotoCaption.trim() } : {}),
      // preserve prior client proof if editing an open issue
      ...(existing?.clientReplyNote ? { clientReplyNote: existing.clientReplyNote } : {}),
      ...(existing?.clientProofDataUrl ? { clientProofDataUrl: existing.clientProofDataUrl } : {}),
      ...(existing?.clientProofFileName ? { clientProofFileName: existing.clientProofFileName } : {}),
      ...(existing?.clientSubmittedAt ? { clientSubmittedAt: existing.clientSubmittedAt } : {}),
      highlightedAt: existing?.highlightedAt || now,
      updatedAt: now,
      highlightedBy: 'Admin Desk',
    };
    persistIssue(
      nextIssue,
      'Issue highlighted live in Client Profile, Status Tracker & Loan Vault ✓',
      true
    );
  };

  const handleAskResubmit = () => {
    if (!existing) return;
    const now = new Date().toISOString();
    persistIssue(
      {
        ...existing,
        active: true,
        status: 'open',
        title: title.trim() || existing.title,
        reason: reason.trim() || existing.reason,
        requiredAction:
          requiredAction.trim() ||
          'Uploaded proof unclear/incomplete. Please upload a clearer photo and submit again.',
        ...(adminPhotoDataUrl ? { adminPhotoDataUrl } : {}),
        ...(adminPhotoCaption.trim() ? { adminPhotoCaption: adminPhotoCaption.trim() } : {}),
        updatedAt: now,
      },
      'Re-opened issue & asked client to re-submit fix!',
      true
    );
  };

  const handleMarkResolved = () => {
    if (!existing) return;
    const now = new Date().toISOString();
    persistIssue(
      {
        ...existing,
        active: false,
        status: 'resolved',
        resolvedAt: now,
        updatedAt: now,
      },
      'Issue Marked Resolved ✓ — Cleared from Client Profile.'
    );
  };

  const handleToggleVisibility = () => {
    if (!existing) return;
    const nextActive = !existing.active;
    persistIssue(
      {
        ...existing,
        active: nextActive,
        status: nextActive && existing.status === 'resolved' ? 'open' : existing.status,
        updatedAt: new Date().toISOString(),
      },
      nextActive ? 'Issue alert turned ON for client.' : 'Issue alert hidden from client.'
    );
  };

  const clientWaHref = `https://wa.me/${normalizeIndianWhatsAppNumber(
    app.customer.mobile
  )}?text=${encodeURIComponent(
    `Hello ${app.customer.fullName},\nAapki loan file ${app.id} ek pending verification ki wajah se ruki hai:\n• Issue: ${title.trim() || existing?.title || 'Verification Pending'}\n• Reason: ${reason.trim() || existing?.reason || ''}\n• Kya karna hai: ${requiredAction.trim() || existing?.requiredAction || 'App me Profile -> Pending Status Fix kholkar proof upload karein.'}\n\nUpload karte hi hum turant loan aage process kar denge.`
  )}`;

  return (
    <div className="p-4 rounded-2xl border border-amber-300 dark:border-amber-700/80 bg-gradient-to-br from-[#FFFDF7] via-white to-[#FEF3D6]/50 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/20 space-y-3.5 text-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-200/80 dark:border-slate-800 pb-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <strong className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
              Loan Hold &amp; Pending Issue Fix Control ({app.id})
            </strong>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                isClientSubmitted
                  ? 'bg-emerald-600 text-white border-emerald-700'
                  : isLive
                  ? 'bg-rose-600 text-white border-rose-700'
                  : existing?.status === 'resolved'
                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
              }`}
            >
              {isClientSubmitted
                ? 'CLIENT FIXED · REVIEW NOW'
                : isLive
                ? `LIVE TO CLIENT · ${existing?.priority === 'critical' ? 'CRITICAL' : 'NORMAL'}`
                : existing?.status === 'resolved'
                ? 'Resolved ✓'
                : 'No Active Hold'}
            </span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
            Highlight exact reason why the loan is stuck — shows prominently in Client Profile, Status Tracker &amp; Helpdesk with proof photo upload.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {existing && (
            <button
              type="button"
              onClick={handleToggleVisibility}
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-200 font-bold text-[10.5px] inline-flex items-center gap-1"
            >
              {existing.active ? <Eye className="w-3 h-3 text-emerald-600" /> : <EyeOff className="w-3 h-3 text-slate-400" />}
              <span>{existing.active ? 'Visible' : 'Hidden'}</span>
            </button>
          )}
          <a
            href={clientWaHref}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10.5px] inline-flex items-center gap-1"
          >
            <MessageCircle className="w-3 h-3" />
            <span>WhatsApp Issue</span>
          </a>
        </div>
      </div>

      {/* Auto-Detected Blockers (Helps Admin + Helpdesk see what's actually stuck immediately) */}
      {autoBlockers.length > 0 && (
        <div className="p-2.5 rounded-xl bg-rose-50/75 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-800/70 space-y-1.5">
          <span className="text-[10px] font-black uppercase tracking-wider text-rose-800 dark:text-rose-300 inline-flex items-center gap-1">
            <Sparkles className="w-3 h-3" />
            <span>Auto-Detected Blockers ({autoBlockers.length}) — Click to Load</span>
          </span>
          <div className="flex flex-wrap gap-1.5">
            {autoBlockers.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setCategory(b.category);
                  setPriority(b.priority);
                  setTitle(b.title);
                  setReason(b.reason);
                  setRequiredAction(b.requiredAction);
                  notify(`Loaded blocker: "${b.title}". Review & click Highlight & Notify Client.`);
                }}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 hover:bg-rose-600 hover:text-white border border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-200 text-[10.5px] font-bold transition-colors text-left"
              >
                + {b.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Client Submitted Fix Viewer (With Fullscreen Proof Photo Zoom!) */}
      {existing && (existing.clientReplyNote || existing.clientProofDataUrl) && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border-2 border-emerald-400 dark:border-emerald-700 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-emerald-200">
              Client Submitted Fix / Proof
              {existing.clientSubmittedAt ? ` · ${formatDate(existing.clientSubmittedAt)}` : ''}
            </strong>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleAskResubmit}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 font-bold text-[10.5px] inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Ask Re-submit</span>
              </button>
              <button
                type="button"
                onClick={handleMarkResolved}
                className="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-black text-[10.5px] inline-flex items-center gap-1"
              >
                <CheckCircle2 className="w-3 h-3" />
                <span>Verify &amp; Resolve ✓</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            {existing.clientProofDataUrl && (
              <button
                type="button"
                onClick={() =>
                  setZoomImg({
                    src: existing.clientProofDataUrl!,
                    caption: `Client Proof · ${existing.clientProofFileName || app.customer.fullName}`,
                  })
                }
                className="w-20 h-20 rounded-xl overflow-hidden border-2 border-emerald-500 shrink-0 hover:opacity-90"
                title="View Client Proof Fullscreen"
              >
                <img
                  src={existing.clientProofDataUrl}
                  alt="Client submitted proof"
                  className="w-full h-full object-cover"
                />
              </button>
            )}
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-xs font-semibold text-slate-900 dark:text-white leading-relaxed">
                {existing.clientReplyNote || 'Photo uploaded (no text reply).'}
              </p>
              {existing.clientProofFileName && (
                <span className="font-mono text-[10px] text-emerald-800 dark:text-emerald-300 block">
                  File: {existing.clientProofFileName} (Tap thumbnail to zoom)
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick 1-Tap Presets */}
      <div className="space-y-1">
        <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
          Quick Issue Presets (1-Tap Fill)
        </span>
        <div className="flex flex-wrap gap-1.5">
          {ISSUE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setCategory(p.category);
                setPriority(p.priority);
                setTitle(p.title);
                setReason(p.reason);
                setRequiredAction(p.requiredAction);
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-amber-200 dark:bg-slate-800 dark:hover:bg-amber-900/50 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[10.5px] font-bold transition-colors"
            >
              {p.chipLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Editor Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <div className="sm:col-span-5">
          <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
            Issue Category
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as PendingIssueCategory)}
            className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold"
          >
            {Object.entries(ISSUE_CATEGORY_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-3">
          <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
            Priority
          </label>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as PendingIssuePriority)}
            className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold"
          >
            <option value="critical">Critical (Red Hold)</option>
            <option value="normal">Normal (Amber Fix)</option>
          </select>
        </div>

        <div className="sm:col-span-4">
          <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
            Attach Reference Photo (Optional)
          </label>
          <label className="w-full p-2 rounded-xl bg-white dark:bg-slate-800 border border-dashed border-amber-400 dark:border-amber-600 text-slate-800 dark:text-slate-200 font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-amber-50 dark:hover:bg-slate-700">
            <Upload className="w-3.5 h-3.5 text-amber-600" />
            <span>
              {uploading ? 'Compressing...' : adminPhotoDataUrl ? 'Replace Photo ✓' : 'Upload Screenshot'}
            </span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={uploading}
              onChange={(e) => void handleUploadAdminPhoto(e)}
            />
          </label>
        </div>

        <div className="sm:col-span-12">
          <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
            Issue Title (Shown bold to Client &amp; Helpdesk)
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. PAN Name aur Bank Account Name Match Nahi Hua"
            className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold"
          />
        </div>

        <div className="sm:col-span-6">
          <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
            Loan Kyu Ruka Hai (Clear Reason)
          </label>
          <textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Simple language me likhein ki exact dikkt kya hai..."
            className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
          />
        </div>

        <div className="sm:col-span-6">
          <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
            Client Ko Kya Karna Hai (Action Step)
          </label>
          <textarea
            rows={2}
            value={requiredAction}
            onChange={(e) => setRequiredAction(e.target.value)}
            placeholder="e.g. Passbook ya cancelled cheque photo yahan upload karke Submit karein."
            className="w-full p-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
          />
        </div>

        {adminPhotoDataUrl && (
          <div className="sm:col-span-12 flex flex-wrap items-center gap-2.5 p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() =>
                setZoomImg({
                  src: adminPhotoDataUrl,
                  caption: adminPhotoCaption || 'Admin attached reference screenshot',
                })
              }
              className="w-14 h-14 rounded-lg overflow-hidden border border-amber-400 shrink-0"
            >
              <img src={adminPhotoDataUrl} alt="Admin reference" className="w-full h-full object-cover" />
            </button>
            <input
              type="text"
              value={adminPhotoCaption}
              onChange={(e) => setAdminPhotoCaption(e.target.value)}
              placeholder="Photo caption (e.g. Ye line blurry hai, dobara bhejein)..."
              className="flex-1 min-w-[180px] p-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-[11px] text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                setAdminPhotoDataUrl('');
                setAdminPhotoCaption('');
              }}
              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
              title="Remove photo"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Bottom Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-200/80 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePublishIssue}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shadow-2xs"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isLive ? 'Update Highlight & Notify' : 'Highlight & Notify Client'}</span>
          </button>
          {existing && existing.status !== 'resolved' && (
            <button
              type="button"
              onClick={handleMarkResolved}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Mark Resolved ✓</span>
            </button>
          )}
        </div>

        {existing && (
          <button
            type="button"
            onClick={() => persistIssue(undefined, 'Pending issue removed from loan file.')}
            className="px-2.5 py-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-bold text-[11px] inline-flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {localMsg && (
        <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{localMsg}</span>
        </p>
      )}

      {/* Fullscreen Zoom Modal */}
      {zoomImg && (
        <div
          className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomImg(null)}
        >
          <div
            className="max-w-2xl w-full bg-white dark:bg-slate-900 rounded-2xl overflow-hidden border border-slate-700 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <strong className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {zoomImg.caption}
              </strong>
              <button
                type="button"
                onClick={() => setZoomImg(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-950 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img src={zoomImg.src} alt={zoomImg.caption} className="max-w-full max-h-[70vh] rounded-lg object-contain" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
