import React, { useState, useEffect } from 'react';
import { ClientNotification, LoanApplication } from '../../types/loan';
import {
  acknowledgeNotification,
  formatFormalEmailText,
  getWebsiteConfig,
  markNotificationRead,
  updateApplication,
} from '../../utils/storage';
import {
  sanitizeCustomerCopy,
  shouldShowPartners,
  shouldShowRbi,
} from '../../utils/presentationFilter';
import { formatDate, formatINR } from '../../utils/formatters';
import {
  computeInterestScheduleMeta,
  computeKfsAndSchedule,
  deriveLoanAccountId,
  deriveUniqueQrToken,
} from '../../utils/hdDocumentGenerator';
import { PartnerLogo } from '../common/BankLogos';
import {
  X,
  Mail,
  ShieldCheck,
  CheckCircle2,
  FileText,
  Copy,
  Check,
  ExternalLink,
  CheckCheck,
  PhoneCall,
} from 'lucide-react';

interface OfficialMailAndAlertsModalProps {
  notification: ClientNotification;
  application?: LoanApplication;
  onOpenHdPdf: () => void;
  onClose: () => void;
}

export const OfficialMailAndAlertsModal: React.FC<OfficialMailAndAlertsModalProps> = ({
  notification,
  application,
  onOpenHdPdf,
  onClose,
}) => {
  const [cms, setCms] = useState(() => getWebsiteConfig());
  const [copiedMail, setCopiedMail] = useState<boolean>(false);
  const [acknowledgedAt, setAcknowledgedAt] = useState<string | undefined>(
    notification.acknowledgedAt
  );

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  useEffect(() => {
    if (!notification.isRead) {
      markNotificationRead(notification.id);
    }
  }, [notification.id, notification.isRead]);

  const showPartners = shouldShowPartners(cms);
  const showRbi = shouldShowRbi(cms);
  const kfs = application ? computeKfsAndSchedule(application, cms) : null;
  const scheduleMeta = application ? computeInterestScheduleMeta(application) : null;
  const loanAccountId = application ? deriveLoanAccountId(application) : notification.applicationId;
  const qrToken = application
    ? deriveUniqueQrToken(`${application.id}-${loanAccountId}`)
    : deriveUniqueQrToken(notification.applicationId);
  const canShowOfficialPdf = Boolean(
    notification.hasPdfAttachment &&
      application &&
      (application.status === 'approved' || application.status === 'disbursed')
  );

  const plainEmailBody = formatFormalEmailText(notification, application);

  const handleCopyEmail = () => {
    navigator.clipboard?.writeText(plainEmailBody);
    setCopiedMail(true);
    setTimeout(() => setCopiedMail(false), 2500);
  };

  const handleAcknowledge = () => {
    acknowledgeNotification(notification.id);
    const nowIso = new Date().toISOString();
    setAcknowledgedAt(nowIso);
    if (application) {
      updateApplication(application.id, {
        timeline: [
          {
            id: `tl-ack-${Date.now()}`,
            timestamp: nowIso,
            title: 'Client Read & Confirmed Official Loan Dispatch',
            description: `${notification.clientName} acknowledged official notice "${notification.title}" via Client Portal.`,
            actor: 'Customer Confirmation',
            stage: application.status,
            isClientVisible: true,
          },
          ...application.timeline,
        ],
      });
    }
  };

  const mailtoHref = `mailto:${encodeURIComponent(notification.clientEmail)}?subject=${encodeURIComponent(
    sanitizeCustomerCopy(notification.emailSubject, cms)
  )}&body=${encodeURIComponent(plainEmailBody)}`;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-3xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-[94dvh] flex flex-col">
        {/* Top Mail Chrome Header */}
        <div className="bg-gradient-to-r from-[#FFFDF7] via-[#FEF3C7] to-[#FDE68A] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 text-slate-900 dark:text-white px-5 py-3.5 flex items-center justify-between gap-3 shrink-0 border-b border-amber-300 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 border border-amber-500/40">
              <Mail className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <span className="text-xs sm:text-sm font-bold text-slate-950 dark:text-white block truncate">
                Official Institutional Loan Email &amp; Alert
              </span>
              <span className="text-[11px] text-amber-800 dark:text-emerald-400 font-mono block truncate">
                {notification.channel} · Verified Channel {cms.dsaCode} · QR {qrToken}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close mail modal"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center hover:bg-amber-200/60 dark:hover:bg-slate-800 rounded-xl text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Email Body */}
        <div className="p-5 sm:p-7 overflow-y-auto space-y-5 text-xs flex-1 bg-slate-50/70 dark:bg-slate-950">
          {/* Email Envelope Metadata */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 shadow-2xs">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug">
              {sanitizeCustomerCopy(notification.emailSubject, cms)}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
              <p>
                <strong className="text-slate-800 dark:text-slate-200">From:</strong> {cms.companyLegalName} &lt;
                <span className="font-mono">{cms.supportEmail}</span>&gt;
              </p>
              <p className="sm:text-right">
                <strong className="text-slate-800 dark:text-slate-200">Dispatched:</strong>{' '}
                <span className="font-mono">{formatDate(notification.createdAt)}</span>
              </p>
              <p>
                <strong className="text-slate-800 dark:text-slate-200">To:</strong> {notification.clientName} &lt;
                <span className="font-mono">{notification.clientEmail}</span>&gt;
              </p>
              <p className="sm:text-right">
                <strong className="text-slate-800 dark:text-slate-200">File Ref:</strong>{' '}
                <span className="font-mono font-bold text-slate-900 dark:text-white">{notification.applicationId}</span>
              </p>
            </div>
          </div>

          {/* Official Institutional Email Card */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            {/* Champagne Gold Brand Banner inside Email */}
            <div className="bg-gradient-to-r from-[#FFFDF7] via-[#FEF6DA] to-[#FDE68A]/85 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 text-slate-900 dark:text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-amber-400 text-slate-950 font-black flex items-center justify-center text-xs border border-amber-500">
                  UF
                </div>
                <div>
                  <strong className="text-xs sm:text-sm text-slate-950 dark:text-white block">{cms.companyLegalName}</strong>
                  <span className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold block">{cms.brandTagline}</span>
                </div>
              </div>
              {showPartners && application && application.assignedPartner !== 'Unassigned' && (
                <div className="bg-white px-2.5 py-1.5 rounded-lg border border-amber-200">
                  <PartnerLogo partner={application.assignedPartner} size="sm" variant="full" />
                </div>
              )}
            </div>

            <div className="p-5 sm:p-6 space-y-5 text-slate-700 dark:text-slate-300 leading-relaxed">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white mb-1.5">
                  {sanitizeCustomerCopy(notification.title, cms)}
                </h3>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                  Dear <strong className="text-slate-900 dark:text-white">{notification.clientName}</strong>,
                </p>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 mt-2">
                  {sanitizeCustomerCopy(notification.message, cms)}
                </p>
              </div>

              {/* Highlights Box */}
              <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-400 block">
                  Official Credit Desk Summary
                </span>
                <ul className="space-y-1.5">
                  {notification.emailHighlights.map((hl, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs text-slate-800 dark:text-slate-200 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{sanitizeCustomerCopy(hl, cms)}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Live RBI KFS & Interest Schedule Table if application exists */}
              {kfs && application && scheduleMeta && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-amber-50/50 dark:bg-slate-800/80 border border-amber-200 dark:border-slate-700">
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold block">
                        Loan Account ID
                      </span>
                      <strong className="font-mono text-xs sm:text-sm font-black text-amber-900 dark:text-amber-300">
                        {loanAccountId}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold block">
                        Facility Amount
                      </span>
                      <strong className="font-mono text-sm font-black text-slate-900 dark:text-white tabular-nums">
                        {formatINR(kfs.principal)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold block">
                        ROI &amp; Monthly EMI
                      </span>
                      <strong className="font-mono text-xs sm:text-sm font-black text-slate-900 dark:text-white tabular-nums">
                        {kfs.roi.toFixed(2)}% · {formatINR(kfs.monthlyEmi)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-emerald-700 dark:text-emerald-400 uppercase font-bold block">
                        Next Interest Due Date
                      </span>
                      <strong className="font-mono text-xs sm:text-sm font-black text-emerald-800 dark:text-emerald-400">
                        {scheduleMeta.nextInterestDueDate}
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              {/* Attached HD PDF Action Box — STRICTLY only shown after Approval / Disbursal */}
              {canShowOfficialPdf && application ? (
                <div className="p-4 rounded-xl bg-gradient-to-r from-[#FFFDF7] via-[#FEF3C7] to-[#FDE68A] dark:from-slate-900 dark:to-slate-950 text-slate-900 dark:text-white border border-amber-300 dark:border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 border border-amber-500">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div>
                      <strong className="text-xs sm:text-sm text-slate-950 dark:text-white block">
                        Attached: Official{' '}
                        {application.status === 'disbursed'
                          ? 'Sanction, KFS & Disbursal'
                          : showRbi
                          ? 'Sanction & RBI KFS'
                          : 'Sanction & KFS'}{' '}
                        PDF ({loanAccountId})
                      </strong>
                      <span className="text-[11px] text-slate-700 dark:text-slate-300">
                        Includes {showPartners ? 'Partner Seal, ' : ''}Unique QR Seal ({qrToken}), Interest Schedule &amp; EMI Amortization
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenHdPdf();
                    }}
                    className="min-h-[42px] px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-xl shrink-0 border border-amber-500 transition-colors"
                  >
                    Open &amp; Download HD PDF
                  </button>
                </div>
              ) : application ? (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
                  <strong>Official Sanction Letter &amp; KFS PDFs:</strong> Unlocked automatically in your My Loan section upon final credit approval.
                </div>
              ) : null}

              {/* Zero Advance Fee & GRO Footer inside Mail */}
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-start gap-2.5 text-[11px] text-emerald-950 dark:text-emerald-200">
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <strong>₹0 Advance Fee Statutory Guarantee:</strong> Do not pay cash or UPI to any agent before bank disbursement. Verified Helpline:{' '}
                  <a href={`tel:${cms.helplinePhone.replace(/\s+/g, '')}`} className="underline font-mono font-bold">
                    {cms.helplinePhone}
                  </a>
                  {' · '}GRO: {cms.groName} ({cms.groEmail})
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Utility Actions */}
        <div className="bg-white dark:bg-slate-900 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyEmail}
              className="min-h-[40px] px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              {copiedMail ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedMail ? 'Email Copied' : 'Copy Mail'}</span>
            </button>

            <a
              href={mailtoHref}
              className="min-h-[40px] px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Mail App</span>
            </a>

            <a
              href={`tel:${cms.helplinePhone.replace(/\s+/g, '')}`}
              className="min-h-[40px] px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-semibold hidden sm:flex items-center gap-1.5 transition-colors"
            >
              <PhoneCall className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Call Desk</span>
            </a>
          </div>

          <div className="flex items-center gap-2">
            {acknowledgedAt ? (
              <span className="px-3 py-2 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-bold flex items-center gap-1.5">
                <CheckCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Confirmed Receipt</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={handleAcknowledge}
                className="min-h-[40px] px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 transition-colors"
              >
                <CheckCheck className="w-4 h-4" />
                <span>Acknowledge &amp; Confirm</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
