import React from 'react';
import { AppAdminConfig, LoanApplication } from '../../types/loan';
import { formatINR } from '../../utils/formatters';
import {
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  Mail,
  Phone,
  ShieldCheck,
  UserCheck,
  Printer,
} from 'lucide-react';

interface DocFeeTrustExplainerCardProps {
  app: LoanApplication;
  appConfig: AppAdminConfig;
  feeAmount: number;
  feeTitle: string;
  companyUpiName: string;
  companyUpiId: string;
  companyBankLabel: string;
  lang?: 'en' | 'hi';
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const DocFeeTrustExplainerCard: React.FC<DocFeeTrustExplainerCardProps> = ({
  app,
  appConfig,
  feeAmount,
  feeTitle,
  companyUpiName,
  companyUpiId,
  companyBankLabel,
  lang = 'en',
}) => {
  if (appConfig.showDocFeeTrustCard === false) return null;

  const gstPct =
    typeof appConfig.docFeeGstPercent === 'number' &&
    Number.isFinite(appConfig.docFeeGstPercent) &&
    appConfig.docFeeGstPercent >= 0 &&
    appConfig.docFeeGstPercent <= 28
      ? appConfig.docFeeGstPercent
      : 18;

  const baseAmt = gstPct > 0 ? Math.round((feeAmount / (1 + gstPct / 100)) * 100) / 100 : feeAmount;
  const gstAmt = Math.max(0, Math.round((feeAmount - baseAmt) * 100) / 100);

  const heading =
    appConfig.docFeeTrustHeading?.trim() ||
    (lang === 'hi'
      ? `यह ₹${feeAmount} फीस क्यों है? · आधिकारिक इनवॉइस और रिफंड गारंटी`
      : `Why This ₹${feeAmount} Fee? · Official Invoice & Refund Guarantee`);

  const purposeNote =
    appConfig.docFeePurposeNote?.trim() ||
    `This fee covers digital loan agreement documentation, e-stamp execution, and legal file preparation for Application ${app.id}. It is collected strictly against an invoice in the company name.`;

  const refundPolicyText =
    appConfig.docFeeRefundPolicyText?.trim() ||
    `100% refundable after loan disbursal (or if your file is cancelled before final execution). You can raise a refund request directly from Profile -> Refundable Deposit Balance and track live status with bank UTR.`;

  const refundSlaText = appConfig.docFeeRefundSlaText?.trim() || '3–5 business days';

  const cin = appConfig.companyCinNumber?.trim() || '';
  const gstin = appConfig.companyGstNumber?.trim() || '';
  const officeAddress = appConfig.companyOfficeAddress?.trim() || '';
  const supportPhone = appConfig.companySupportPhone?.trim() || '';
  const supportEmail = appConfig.companySupportEmail?.trim() || '';
  const groName = appConfig.companyGroName?.trim() || '';
  const groContact = appConfig.companyGroContact?.trim() || '';

  const hasLegalMeta = Boolean(
    cin || gstin || officeAddress || supportPhone || supportEmail || groName || groContact
  );

  // Live 4-Step Refund Timeline state driven by real application checklist
  const dc = app.disbursalChecklist;
  const feeStatus = dc?.docFeeStatus || 'Pending Payment';
  const isPaid = feeStatus === 'Under Verification' || feeStatus === 'Verified Paid';
  const isVerified = feeStatus === 'Verified Paid';
  const isEligible =
    isVerified &&
    (app.status === 'disbursed' ||
      dc?.depositRefundUnlockedByAdmin === true ||
      Boolean(dc?.refundRecord));
  const isRefunded = dc?.refundRecord?.status === 'Processed';
  const refundUtr = dc?.refundRecord?.refundUtr || '';

  const steps = [
    {
      label: '1. Paid',
      sub: isPaid ? (feeStatus === 'Under Verification' ? 'UTR Submitted' : 'Received') : 'Pay & submit UTR',
      done: isPaid,
      active: !isPaid,
    },
    {
      label: '2. Verified',
      sub: isVerified ? 'Accounts Confirmed' : 'After payment check',
      done: isVerified,
      active: isPaid && !isVerified,
    },
    {
      label: '3. Refund Eligible',
      sub: isEligible ? 'Request Ready' : 'After loan transfer',
      done: isEligible,
      active: isVerified && !isEligible,
    },
    {
      label: '4. Refunded + UTR',
      sub: isRefunded ? (refundUtr ? `UTR: ${refundUtr}` : 'Settled') : refundSlaText,
      done: isRefunded,
      active: isEligible && !isRefunded,
    },
  ];

  const handlePrintProformaInvoice = () => {
    const invoiceDate = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const invoiceNo = `PF-${app.id}-${feeAmount}`;
    const htmlDoc = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Proforma Invoice & Refund Policy - ${escapeHtml(app.id)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #1e293b; margin: 28px; line-height: 1.45; }
    .box { border: 1px solid #cbd5e1; border-radius: 10px; padding: 18px; margin-bottom: 16px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; }
    h1 { font-size: 18px; margin: 0 0 4px 0; color: #0f172a; }
    h2 { font-size: 13px; margin: 0 0 8px 0; text-transform: uppercase; letter-spacing: 0.04em; color: #334155; }
    .muted { font-size: 11px; color: #64748b; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    th { background: #f8fafc; font-weight: bold; }
    .right { text-align: right; }
    .total { background: #fef9c3; font-weight: bold; font-size: 13px; }
    .policy { background: #f0fdf4; border-color: #86efac; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${escapeHtml(companyUpiName)}</h1>
      <div class="muted">${escapeHtml(companyBankLabel)}</div>
      <div class="muted">UPI ID: ${escapeHtml(companyUpiId)}</div>
      ${cin ? `<div class="muted"><strong>CIN:</strong> ${escapeHtml(cin)}</div>` : ''}
      ${gstin ? `<div class="muted"><strong>GSTIN:</strong> ${escapeHtml(gstin)}</div>` : ''}
      ${officeAddress ? `<div class="muted"><strong>Office:</strong> ${escapeHtml(officeAddress)}</div>` : ''}
    </div>
    <div style="text-align:right">
      <div style="font-size:13px;font-weight:bold;">PROFORMA INVOICE &amp; KFS FEE NOTE</div>
      <div class="muted">Ref No: ${escapeHtml(invoiceNo)}</div>
      <div class="muted">Date: ${escapeHtml(invoiceDate)}</div>
      <div class="muted">Loan File: ${escapeHtml(app.id)}</div>
    </div>
  </div>

  <div class="box">
    <h2>Borrower Details</h2>
    <div style="font-size:12px;">
      <strong>Name:</strong> ${escapeHtml(app.customer.fullName)} &nbsp;|&nbsp;
      <strong>Mobile:</strong> +91 ${escapeHtml(app.customer.mobile)} &nbsp;|&nbsp;
      <strong>City:</strong> ${escapeHtml(app.customer.city)}
    </div>
  </div>

  <div class="box">
    <h2>Transparent Fee &amp; GST Breakdown</h2>
    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th class="right">Amount (INR)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${escapeHtml(feeTitle)} (Taxable Base Value)</td>
          <td class="right">₹${baseAmt.toFixed(2)}</td>
        </tr>
        <tr>
          <td>GST @ ${gstPct}%</td>
          <td class="right">₹${gstAmt.toFixed(2)}</td>
        </tr>
        <tr class="total">
          <td>Total Payable Documentation Deposit</td>
          <td class="right">₹${feeAmount.toFixed(2)}</td>
        </tr>
      </tbody>
    </table>
    <p style="font-size:11px;color:#475569;margin-top:8px;">${escapeHtml(purposeNote)}</p>
  </div>

  <div class="box policy">
    <h2>Written Refund Guarantee Policy (SLA: ${escapeHtml(refundSlaText)})</h2>
    <p style="font-size:12px;margin:0;">${escapeHtml(refundPolicyText)}</p>
    <p style="font-size:11px;color:#475569;margin:8px 0 0 0;">
      Live Refund Status Stages: 1. Paid (UTR Submitted) → 2. Verified by Accounts → 3. Refund Eligible → 4. Refunded + Bank UTR.
    </p>
  </div>

  ${
    supportPhone || supportEmail || groName || groContact
      ? `<div class="box">
    <h2>Support &amp; Grievance Redressal Officer (GRO)</h2>
    <div style="font-size:12px;">
      ${supportPhone ? `<div><strong>Support Phone:</strong> ${escapeHtml(supportPhone)}</div>` : ''}
      ${supportEmail ? `<div><strong>Support Email:</strong> ${escapeHtml(supportEmail)}</div>` : ''}
      ${groName ? `<div><strong>GRO Name:</strong> ${escapeHtml(groName)}</div>` : ''}
      ${groContact ? `<div><strong>GRO Contact:</strong> ${escapeHtml(groContact)}</div>` : ''}
    </div>
  </div>`
      : ''
  }

  <p class="muted" style="text-align:center;margin-top:20px;">
    System-generated Proforma Fee Statement &amp; Refund Policy for Borrower Transparency (${escapeHtml(invoiceDate)}). Verify payment beneficiary name before authorizing any UPI transaction.
  </p>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.srcdoc = htmlDoc;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => iframe.remove(), 1500);
      }
    };
  };

  return (
    <div className="rounded-2xl border border-[#DFD2B5] dark:border-amber-700/50 bg-gradient-to-br from-[#FFFDF7] via-[#FAF4E4] to-[#F3E9D2]/70 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800/90 p-3.5 sm:p-4 space-y-3 shadow-2xs">
      {/* Header + Invoice PDF Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-[#E5D8B8] dark:border-slate-700/80 pb-2.5">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h5 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
              {heading}
            </h5>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
              Transparent fee breakdown, written refund terms &amp; live UTR tracking before you pay.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handlePrintProformaInvoice}
          className="px-3 py-1.5 rounded-xl bg-white hover:bg-amber-50 dark:bg-slate-800 dark:hover:bg-slate-700 border border-[#C8B282] dark:border-amber-600/60 text-slate-900 dark:text-amber-200 text-[11px] font-bold inline-flex items-center justify-center gap-1.5 self-start sm:self-auto shrink-0 shadow-2xs"
        >
          <Printer className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
          <span>Invoice &amp; Policy PDF</span>
        </button>
      </div>

      {/* 2-Column Clean Breakdown + Written Refund Policy */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[11px]">
        <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-950/50 border border-[#E5D8B8] dark:border-slate-700 space-y-1.5">
          <span className="font-extrabold uppercase tracking-wide text-[10px] text-slate-700 dark:text-amber-300 flex items-center gap-1">
            <FileText className="w-3.5 h-3.5" />
            <span>Fee &amp; GST Breakdown ({formatINR(feeAmount)})</span>
          </span>
          <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
            <span>Documentation Base Value</span>
            <strong className="font-mono text-slate-900 dark:text-white">₹{baseAmt.toFixed(2)}</strong>
          </div>
          <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
            <span>GST ({gstPct}%)</span>
            <strong className="font-mono text-slate-900 dark:text-white">₹{gstAmt.toFixed(2)}</strong>
          </div>
          <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-700 pt-1 font-extrabold text-slate-900 dark:text-white">
            <span>Total Payable</span>
            <span className="font-mono">{formatINR(feeAmount)}</span>
          </div>
          <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug pt-0.5">
            {purposeNote}
          </p>
        </div>

        <div className="p-3 rounded-xl bg-emerald-50/75 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/70 space-y-1.5">
          <span className="font-extrabold uppercase tracking-wide text-[10px] text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Written Refund Guarantee · SLA: {refundSlaText}</span>
          </span>
          <p className="text-[11px] text-emerald-950 dark:text-emerald-100 leading-relaxed">
            {refundPolicyText}
          </p>
          <span className="text-[10px] font-semibold text-emerald-800/90 dark:text-emerald-300 flex items-center gap-1 pt-0.5">
            <Clock className="w-3 h-3" />
            <span>Verify beneficiary name &ldquo;{companyUpiName}&rdquo; before paying.</span>
          </span>
        </div>
      </div>

      {/* Live 4-Step Refund Timeline Preview */}
      <div className="p-2.5 rounded-xl bg-white/85 dark:bg-slate-950/40 border border-[#E5D8B8] dark:border-slate-700 space-y-2">
        <span className="text-[10px] font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 block">
          Live Refund Proof &amp; Status Timeline
        </span>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {steps.map((st) => (
            <div
              key={st.label}
              className={`p-2 rounded-lg border text-[10.5px] ${
                st.done
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                  : st.active
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200'
                  : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
              }`}
            >
              <strong className="block font-extrabold leading-tight">{st.label}</strong>
              <span className="text-[10px] block truncate mt-0.5">{st.sub}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Optional Admin-Verified Company Legal & GRO Strip (shown only when Admin fills real details) */}
      {hasLegalMeta && (
        <div className="p-2.5 rounded-xl bg-slate-900/5 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 flex flex-wrap gap-x-4 gap-y-1.5 text-[10.5px] text-slate-700 dark:text-slate-300">
          {cin && (
            <span className="inline-flex items-center gap-1">
              <Building2 className="w-3 h-3 text-slate-500" />
              <strong>CIN:</strong> <span className="font-mono">{cin}</span>
            </span>
          )}
          {gstin && (
            <span>
              <strong>GSTIN:</strong> <span className="font-mono">{gstin}</span>
            </span>
          )}
          {officeAddress && (
            <span>
              <strong>Office:</strong> {officeAddress}
            </span>
          )}
          {supportPhone && (
            <span className="inline-flex items-center gap-1">
              <Phone className="w-3 h-3 text-slate-500" />
              <strong>Support:</strong> {supportPhone}
            </span>
          )}
          {supportEmail && (
            <span className="inline-flex items-center gap-1">
              <Mail className="w-3 h-3 text-slate-500" />
              <span>{supportEmail}</span>
            </span>
          )}
          {(groName || groContact) && (
            <span className="inline-flex items-center gap-1">
              <UserCheck className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
              <strong>GRO:</strong> {groName}
              {groName && groContact ? ' · ' : ''}
              {groContact}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
