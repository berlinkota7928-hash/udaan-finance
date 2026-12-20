import React, { useState } from 'react';
import { LoanApplication } from '../../types/loan';
import { formatDate } from '../../utils/formatters';
import {
  compressIssueImageFile,
  isPendingIssueVisibleToClient,
} from '../../utils/pendingIssueHelper';
import { getWebsiteConfig, updateApplication } from '../../utils/storage';
import { normalizeIndianWhatsAppNumber } from '../../utils/whatsappHelper';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  MessageCircle,
  Send,
  Upload,
  X,
} from 'lucide-react';

interface PendingIssueFixCardProps {
  app: LoanApplication;
  lang?: 'en' | 'hi';
  compact?: boolean;
  defaultOpen?: boolean;
  onOpenDedicated?: () => void;
  onUpdated?: (updatedApp?: LoanApplication) => void;
}

export const PendingIssueFixCard: React.FC<PendingIssueFixCardProps> = ({
  app,
  lang = 'en',
  compact = false,
  defaultOpen = false,
  onOpenDedicated,
  onUpdated,
}) => {
  const issue = app.disbursalChecklist?.pendingIssueFix;
  const [replyNote, setReplyNote] = useState<string>(issue?.clientReplyNote || '');
  const [proofDataUrl, setProofDataUrl] = useState<string>(issue?.clientProofDataUrl || '');
  const [proofFileName, setProofFileName] = useState<string>(issue?.clientProofFileName || '');
  const [isFormOpen, setIsFormOpen] = useState<boolean>(defaultOpen);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [zoomImg, setZoomImg] = useState<{ src: string; caption: string } | null>(null);

  if (!isPendingIssueVisibleToClient(app) || !issue) return null;

  const isSubmitted = issue.status === 'client_submitted';
  const isCritical = issue.priority === 'critical' && !isSubmitted;
  const site = getWebsiteConfig();

  const helpdeskWaNumber = normalizeIndianWhatsAppNumber(
    site.helplinePhone || site.landlinePhone || '919829000000'
  );
  const waText = encodeURIComponent(
    `Hello Helpdesk,\nMy loan file ${app.id} needs help:\n• Issue: ${issue.title}\n• Status: ${isSubmitted ? 'Fix Sent (In Review)' : 'Pending Fix'}`
  );
  const helpdeskHref = `https://wa.me/${helpdeskWaNumber}?text=${waText}`;

  // Compact 1-line reassuring banner for Profile Hub (avoids duplicate big form!)
  if (compact && onOpenDedicated) {
    return (
      <button
        type="button"
        onClick={onOpenDedicated}
        className={`w-full text-left rounded-2xl border p-3.5 flex items-center justify-between gap-3 transition-colors shadow-2xs ${
          isSubmitted
            ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/90 dark:bg-emerald-950/35 hover:bg-emerald-100/70'
            : isCritical
            ? 'border-amber-400 dark:border-amber-600 bg-gradient-to-r from-[#FFF9EB] to-[#FEF1D4] dark:from-amber-950/40 dark:to-slate-900 hover:brightness-[0.99]'
            : 'border-amber-300 dark:border-amber-700 bg-[#FFFDF7] dark:bg-slate-900 hover:bg-amber-50/60'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isSubmitted
                ? 'bg-emerald-600 text-white'
                : 'bg-amber-400 text-slate-950'
            }`}
          >
            {isSubmitted ? <Clock className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-300 block">
              {isSubmitted
                ? lang === 'hi'
                  ? 'Fix Mil Gaya · Check Ho Raha Hai'
                  : 'Fix Received · Team Checking'
                : lang === 'hi'
                ? 'Bas 1 Chhota Step Baaki Hai'
                : '1 Simple Step Pending'}
            </span>
            <strong className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white block truncate">
              {issue.title}
            </strong>
          </div>
        </div>
        <span className="px-2.5 py-1.5 rounded-xl bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 text-[11px] font-black inline-flex items-center gap-1 shrink-0">
          <span>
            {isSubmitted
              ? lang === 'hi'
                ? 'Dekhein'
                : 'View'
              : lang === 'hi'
              ? 'Fix Karein'
              : 'Fix Now'}
          </span>
          <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </button>
    );
  }

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setUploading(true);
    try {
      const compressed = await compressIssueImageFile(file);
      setProofDataUrl(compressed);
      setProofFileName(file.name.slice(0, 80));
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Please upload a clear photo (JPG, PNG, or WebP).'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitFix = () => {
    setErrorMsg(null);
    const noteClean = replyNote.trim();
    if (!noteClean && !proofDataUrl) {
      setErrorMsg(
        lang === 'hi'
          ? 'Kripya chhota reply likhein ya photo upload karein.'
          : 'Please add a short reply or upload a photo first.'
      );
      return;
    }
    setSubmitting(true);
    try {
      const now = new Date().toISOString();
      const updated = updateApplication(app.id, {
        disbursalChecklist: {
          pennyDropVerified: Boolean(app.disbursalChecklist?.pennyDropVerified),
          eMandateStatus: app.disbursalChecklist?.eMandateStatus || 'Not Started',
          ...(app.disbursalChecklist || {}),
          pendingIssueFix: {
            ...issue,
            active: true,
            status: 'client_submitted',
            clientReplyNote: noteClean || 'Proof photo uploaded for team review.',
            ...(proofDataUrl ? { clientProofDataUrl: proofDataUrl } : {}),
            ...(proofFileName ? { clientProofFileName: proofFileName } : {}),
            clientSubmittedAt: now,
            updatedAt: now,
          },
        },
        timeline: [
          ...app.timeline,
          {
            id: `TL-ISSUE-FIX-${Date.now()}`,
            stage: app.status,
            title: `Customer Submitted Fix · ${issue.title}`,
            description: noteClean || 'Proof photo uploaded via Pending Status Fix.',
            actor: app.customer.fullName || 'Borrower',
            timestamp: now,
            isClientVisible: true,
          },
        ],
      });
      setIsFormOpen(false);
      setSuccessMsg(
        lang === 'hi'
          ? 'Done! Aapki jankari hamari team ko mil gayi hai. Verify hote hi loan aage badh jayega.'
          : 'Done! Our team has received your update. Your loan will resume once verified.'
      );
      onUpdated?.(updated || undefined);
    } catch {
      setErrorMsg('Could not send right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`rounded-2xl border p-4 space-y-3 shadow-2xs ${
        isSubmitted
          ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/85 dark:bg-emerald-950/30'
          : 'border-amber-400 dark:border-amber-700 bg-gradient-to-br from-[#FFFDF7] via-[#FFF8E6] to-[#FEF2D0]/60 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/25'
      }`}
    >
      {/* Calm, Reassuring Header */}
      <div className="flex items-start gap-3">
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
            isSubmitted
              ? 'bg-emerald-600 text-white'
              : 'bg-amber-400 text-slate-950'
          }`}
        >
          {isSubmitted ? (
            <Clock className="w-5 h-5" />
          ) : (
            <AlertCircle className="w-5 h-5" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <span
            className={`text-[10.5px] font-extrabold uppercase tracking-wider block ${
              isSubmitted
                ? 'text-emerald-800 dark:text-emerald-300'
                : 'text-amber-900 dark:text-amber-300'
            }`}
          >
            {isSubmitted
              ? lang === 'hi'
                ? 'Bhej Diya ✓ · Team Check Kar Rahi Hai'
                : 'Received ✓ · Team Is Checking'
              : lang === 'hi'
              ? 'Bas 1 Chhota Step Baaki Hai'
              : '1 Simple Step Needed'}
          </span>
          <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug">
            {issue.title}
          </h4>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {isSubmitted
              ? lang === 'hi'
                ? 'Aapka loan safe hai. Hamari team jald hi verify karke aage process kar degi.'
                : 'Your loan is safe. Our team will verify your update and continue processing shortly.'
              : lang === 'hi'
              ? 'Aapka loan safe hai — bas ye step poora karte hi aage badh jayega.'
              : 'Your loan is safe — once this quick step is done, processing continues automatically.'}
          </p>
        </div>
      </div>

      {/* Clear 2-Line Summary: Why + What To Do */}
      <div className="rounded-xl bg-white/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700/80 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
        <div className="p-3">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-0.5">
            {lang === 'hi' ? 'Kya hua?' : 'Reason'}
          </span>
          <p className="text-slate-800 dark:text-slate-200 leading-relaxed">{issue.reason}</p>
        </div>
        <div className="p-3">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block mb-0.5">
            {lang === 'hi' ? 'Ab kya karein?' : 'What to do'}
          </span>
          <p className="text-slate-900 dark:text-white font-semibold leading-relaxed">
            {issue.requiredAction}
          </p>
        </div>
      </div>

      {/* Admin Attached Reference Screenshot (only shown if Admin added one) */}
      {issue.adminPhotoDataUrl && (
        <button
          type="button"
          onClick={() =>
            setZoomImg({
              src: issue.adminPhotoDataUrl!,
              caption: issue.adminPhotoCaption || 'Verification team reference photo',
            })
          }
          className="w-full text-left p-2.5 rounded-xl bg-white dark:bg-slate-950/65 border border-slate-200 dark:border-slate-700 flex items-center gap-3 hover:border-amber-400 transition-colors"
        >
          <div className="w-12 h-12 rounded-lg overflow-hidden border border-amber-400 shrink-0">
            <img
              src={issue.adminPhotoDataUrl}
              alt="Reference photo"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1 text-xs">
            <strong className="text-slate-900 dark:text-white block">
              {lang === 'hi' ? 'Reference Photo Dekhein' : 'View Reference Photo'}
            </strong>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
              {issue.adminPhotoCaption || 'Tap to zoom in clearly'}
            </span>
          </div>
          <Eye className="w-4 h-4 text-slate-500 shrink-0 mr-1" />
        </button>
      )}

      {/* Clean Action Buttons Row (Single Primary CTA + Calm Helpdesk Link) */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setIsFormOpen((v) => !v)}
          className={`flex-1 min-w-[180px] px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 transition-colors ${
            isSubmitted
              ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700'
              : 'bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 shadow-2xs'
          }`}
        >
          <Upload className="w-3.5 h-3.5" />
          <span>
            {isSubmitted
              ? lang === 'hi'
                ? 'Update / Dubara Bhejein'
                : 'Update Sent Proof'
              : lang === 'hi'
              ? 'Photo / Reply Bhejein'
              : 'Upload Photo / Reply'}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${isFormOpen ? 'rotate-180' : ''}`}
          />
        </button>

        <a
          href={helpdeskHref}
          target="_blank"
          rel="noopener noreferrer"
          className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-700 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>{lang === 'hi' ? 'Madad Chahiye?' : 'Need Help?'}</span>
        </a>
      </div>

      {successMsg && !isFormOpen && (
        <p className="text-[11.5px] font-bold text-emerald-800 dark:text-emerald-300 flex items-start gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </p>
      )}

      {/* Expandable Simple Upload & Reply Form (Keeps screen calm!) */}
      {isFormOpen && (
        <div className="p-3 rounded-xl bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-700 space-y-2.5">
          <textarea
            rows={2}
            value={replyNote}
            onChange={(e) => setReplyNote(e.target.value)}
            placeholder={
              lang === 'hi'
                ? 'Chhota message ya UTR likhein (optional)...'
                : 'Write a short reply or UTR (optional)...'
            }
            className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
          />

          <div className="flex flex-wrap items-center gap-2">
            <label className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-amber-600" />
              <span>
                {uploading
                  ? 'Uploading...'
                  : proofDataUrl
                  ? 'Change Photo'
                  : lang === 'hi'
                  ? 'Photo Chunein'
                  : 'Choose Photo'}
              </span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploading}
                onChange={(e) => void handlePhotoUpload(e)}
              />
            </label>

            {proofDataUrl && (
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-[10.5px]">
                <img
                  src={proofDataUrl}
                  alt="Proof"
                  className="w-7 h-7 rounded object-cover border border-emerald-400"
                />
                <span className="font-bold text-emerald-900 dark:text-emerald-200 max-w-[120px] truncate">
                  {proofFileName || 'Ready ✓'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setProofDataUrl('');
                    setProofFileName('');
                  }}
                  className="p-0.5 text-slate-500 hover:text-rose-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={submitting || uploading}
              onClick={handleSubmitFix}
              className="ml-auto px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-black inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? 'Sending...' : lang === 'hi' ? 'Submit Karein ✓' : 'Send Now ✓'}</span>
            </button>
          </div>

          {errorMsg && (
            <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">{errorMsg}</p>
          )}
        </div>
      )}

      {/* Subtle Footer Ref (For Helpdesk only — doesn't clutter the card) */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400 pt-0.5">
        <span className="font-mono">Ref: {app.id}</span>
        <span>Updated {formatDate(issue.updatedAt)}</span>
      </div>

      {/* Fullscreen Photo Zoom Modal */}
      {zoomImg && (
        <div
          className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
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
              <img
                src={zoomImg.src}
                alt={zoomImg.caption}
                className="max-w-full max-h-[70vh] rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
