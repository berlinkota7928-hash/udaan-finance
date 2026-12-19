import {
  DocumentItem,
  LoanApplication,
  RefundFeeType,
  RefundRecord,
  RefundStatus,
  RegisteredClient,
} from '../types/loan';
import { formatDate, formatINR } from './formatters';
import { normalizeIndianWhatsAppNumber } from './whatsappHelper';

export interface RefundStatusMeta {
  label: string;
  labelHi: string;
  stageIndex: number; // 0-3 for progress stepper, -1 for failed/rejected
  badgeClass: string;
  dotClass: string;
  summary: string;
  summaryHi: string;
}

export function getRefundStatusMeta(status: RefundStatus): RefundStatusMeta {
  switch (status) {
    case 'Requested':
      return {
        label: 'Refund Requested',
        labelHi: 'रिफंड अनुरोध प्राप्त',
        stageIndex: 0,
        badgeClass:
          'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-700',
        dotClass: 'bg-amber-500',
        summary: 'Your refund request has been logged and queued for desk verification.',
        summaryHi: 'आपका रिफंड अनुरोध दर्ज हो गया है और टीम द्वारा जांच की जा रही है।',
      };
    case 'Under Review':
      return {
        label: 'Under Verification',
        labelHi: 'जांच प्रक्रिया में',
        stageIndex: 1,
        badgeClass:
          'bg-blue-100 dark:bg-blue-950/60 text-blue-900 dark:text-blue-300 border-blue-300 dark:border-blue-700',
        dotClass: 'bg-blue-500',
        summary: 'Accounts team is matching your payment UTR and bank destination.',
        summaryHi: 'अकाउंट्स टीम आपका भुगतान UTR और बैंक विवरण सत्यापित कर रही है।',
      };
    case 'Approved':
      return {
        label: 'Refund Approved',
        labelHi: 'रिफंड मंजूर',
        stageIndex: 2,
        badgeClass:
          'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700',
        dotClass: 'bg-indigo-500',
        summary: 'Refund approved by Accounts Desk and queued for payout dispatch.',
        summaryHi: 'रिफंड मंजूर कर दिया गया है और जल्द ही बैंक में भेजा जाएगा।',
      };
    case 'Initiated':
      return {
        label: 'Payout Initiated',
        labelHi: 'रिफंड ट्रांसफर शुरू',
        stageIndex: 2,
        badgeClass:
          'bg-sky-100 dark:bg-sky-950/60 text-sky-900 dark:text-sky-300 border-sky-300 dark:border-sky-700',
        dotClass: 'bg-sky-500',
        summary: 'Refund transfer has been initiated to your bank/UPI. Settlement takes 24–72 hrs.',
        summaryHi: 'आपके बैंक/UPI में रिफंड भेज दिया गया है। 24–72 घंटे में खाते में आ जाएगा।',
      };
    case 'Processed':
      return {
        label: 'Refund Credited ✓',
        labelHi: 'रिफंड जमा हो गया ✓',
        stageIndex: 3,
        badgeClass:
          'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700',
        dotClass: 'bg-emerald-500',
        summary: 'Refund has been completed and settled to your account.',
        summaryHi: 'रिफंड सफलतापूर्वक आपके खाते में पूरा कर दिया गया है।',
      };
    case 'Failed':
      return {
        label: 'Transfer Failed — Retry Pending',
        labelHi: 'ट्रांसफर विफल — पुनः प्रयास बाकी',
        stageIndex: -1,
        badgeClass:
          'bg-orange-100 dark:bg-orange-950/60 text-orange-900 dark:text-orange-300 border-orange-300 dark:border-orange-700',
        dotClass: 'bg-orange-500',
        summary: 'Bank/UPI transfer failed. Please check destination details or contact RM.',
        summaryHi: 'बैंक/UPI ट्रांसफर विफल रहा। कृपया खाता विवरण जांचें या सहायता से संपर्क करें।',
      };
    case 'Rejected':
      return {
        label: 'Refund Declined',
        labelHi: 'रिफंड अस्वीकृत',
        stageIndex: -1,
        badgeClass:
          'bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-300 border-rose-300 dark:border-rose-700',
        dotClass: 'bg-rose-500',
        summary: 'This refund request was declined. See desk note below for details.',
        summaryHi: 'यह रिफंड अनुरोध अस्वीकृत कर दिया गया है। कारण नीचे देखें।',
      };
  }
}

export function generateRefundId(): string {
  const num = Math.floor(100000 + Math.random() * 899999);
  return `RFD-${new Date().getFullYear()}-${num}`;
}

export function collectAllRefundRecords(applications: LoanApplication[]): RefundRecord[] {
  const byId = new Map<string, RefundRecord>();
  for (const app of applications) {
    const cl = app.disbursalChecklist;
    if (!cl) continue;
    if (Array.isArray(cl.refundHistory)) {
      for (const r of cl.refundHistory) {
        if (r && r.id) byId.set(r.id, r);
      }
    }
    if (cl.refundRecord && cl.refundRecord.id) {
      byId.set(cl.refundRecord.id, cl.refundRecord);
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.updatedAt || b.requestedAt).getTime() - new Date(a.updatedAt || a.requestedAt).getTime()
  );
}

export function collectClientRefundRecords(clientApps: LoanApplication[]): RefundRecord[] {
  return collectAllRefundRecords(clientApps);
}

export function detectPaidFeesForApp(app: LoanApplication): Array<{
  feeType: RefundFeeType;
  amount: number;
  utr?: string;
  payerUpi?: string;
  status: string;
}> {
  const cl = app.disbursalChecklist;
  const list: Array<{
    feeType: RefundFeeType;
    amount: number;
    utr?: string;
    payerUpi?: string;
    status: string;
  }> = [];

  if (cl?.docFeeStatus === 'Verified Paid' || cl?.docFeeStatus === 'Under Verification' || cl?.docFeeUtr) {
    list.push({
      feeType: '₹999 Documentation Fee',
      amount: cl.docFeeAmount || 999,
      utr: cl.docFeeUtr,
      payerUpi: cl.docFeePayerUpi,
      status: cl.docFeeStatus || 'Under Verification',
    });
  }
  if (
    cl?.processingFeeStatus === 'Verified Paid' ||
    cl?.processingFeeStatus === 'Under Verification' ||
    cl?.processingFeeUtr
  ) {
    list.push({
      feeType: 'Processing Fee',
      amount: cl.processingFeeTotalAmount || app.sanctionDetails?.processingFeeAmount || 0,
      utr: cl.processingFeeUtr,
      payerUpi: cl.processingFeePayerUpi,
      status: cl.processingFeeStatus || 'Under Verification',
    });
  }
  if (
    cl?.cardOrder &&
    (cl.cardOrder.feeStatus === 'Verified Paid' ||
      cl.cardOrder.feeStatus === 'Under Verification' ||
      cl.cardOrder.feeUtr)
  ) {
    list.push({
      feeType: 'Card Delivery Fee',
      amount: cl.cardOrder.deliveryFeeAmount || 499,
      utr: cl.cardOrder.feeUtr,
      status: cl.cardOrder.feeStatus || 'Under Verification',
    });
  }
  return list;
}

export function computeRefundBreakdown(params: {
  originalPaidAmount: number;
  deductionAmount?: number;
  includeGstReversal?: boolean;
  gstPct?: number;
}): {
  paid: number;
  deduction: number;
  gstPortion: number;
  netRefundable: number;
} {
  const paid = Math.max(0, Math.round(Number(params.originalPaidAmount) || 0));
  const deduction = Math.max(0, Math.min(paid, Math.round(Number(params.deductionAmount) || 0)));
  const baseAfterDeduction = Math.max(0, paid - deduction);
  const gstPct = params.gstPct ?? 18;
  const gstPortion =
    params.includeGstReversal === false
      ? 0
      : Math.round(baseAfterDeduction - baseAfterDeduction / (1 + gstPct / 100));
  const netRefundable = baseAfterDeduction;
  return { paid, deduction, gstPortion, netRefundable };
}

export function buildRefundWhatsAppHref(refund: RefundRecord): string {
  const statusMeta = getRefundStatusMeta(refund.status);
  const lines = [
    `Hello ${refund.clientName},`,
    ``,
    `*Udaan Finance — Refund Status Update*`,
    `Refund ID: ${refund.id}`,
    `Application: ${refund.applicationId}`,
    `Fee Type: ${refund.feeType}`,
    `Refund Amount: *${formatINR(refund.refundAmount)}*`,
    `Status: *${statusMeta.label}*`,
    ...(refund.refundUtr ? [`Bank/UPI UTR: *${refund.refundUtr}*`] : []),
    ...(refund.destinationUpi
      ? [`Refund To (UPI): ${refund.destinationUpi}`]
      : refund.destinationAccountMasked
      ? [`Refund To: ${refund.destinationBankName || 'Bank'} (${refund.destinationAccountMasked})`]
      : []),
    ...(refund.expectedCreditDate ? [`Expected Credit: ${refund.expectedCreditDate}`] : []),
    ...(refund.adminNote ? [`Note: ${refund.adminNote}`] : []),
    ...(refund.rejectionReason ? [`Reason: ${refund.rejectionReason}`] : []),
    ``,
    `Check full receipt anytime under Profile → Refund Status in your portal.`,
  ];
  const waPhone = normalizeIndianWhatsAppNumber(refund.clientPhone);
  return `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(lines.join('\n'))}`;
}

function escapeHtml(raw: string | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function downloadRefundVoucher(refund: RefundRecord): void {
  const meta = getRefundStatusMeta(refund.status);
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Refund Receipt ${escapeHtml(refund.id)}</title>
<style>
  body { font-family: Arial, sans-serif; background: #f8fafc; margin: 0; padding: 32px; color: #0f172a; }
  .sheet { max-width: 720px; margin: 0 auto; background: #ffffff; border: 2px solid #082958; border-radius: 16px; overflow: hidden; }
  .hdr { background: linear-gradient(135deg, #07142B, #0B254A); color: #ffffff; padding: 24px 28px; display: flex; justify-content: space-between; align-items: center; }
  .hdr h1 { margin: 0; font-size: 20px; letter-spacing: 0.3px; }
  .hdr p { margin: 4px 0 0; font-size: 12px; color: #fde68a; }
  .badge { background: #fbbf24; color: #0f172a; padding: 6px 12px; border-radius: 999px; font-weight: 800; font-size: 11px; text-transform: uppercase; }
  .body { padding: 24px 28px; }
  .amtBox { background: #fffbeb; border: 1px solid #f59e0b; border-radius: 12px; padding: 16px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
  .amtBox strong { font-size: 26px; color: #047857; font-family: monospace; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 18px; }
  td { padding: 10px 8px; border-bottom: 1px solid #e2e8f0; }
  td.lbl { color: #64748b; width: 42%; font-weight: 600; }
  td.val { font-weight: 700; color: #0f172a; text-align: right; font-family: monospace; }
  .foot { font-size: 11px; color: #64748b; padding: 14px 28px; background: #f1f5f9; border-top: 1px solid #e2e8f0; }
</style>
</head>
<body>
<div class="sheet">
  <div class="hdr">
    <div>
      <h1>Udaan Finance Private Limited</h1>
      <p>Official Refund Advice &amp; Settlement Receipt</p>
    </div>
    <span class="badge">${escapeHtml(meta.label)}</span>
  </div>
  <div class="body">
    <div class="amtBox">
      <div>
        <div style="font-size:11px;text-transform:uppercase;color:#92400e;font-weight:700;">Net Refund Amount</div>
        <div style="font-size:12px;color:#475569;margin-top:2px;">${escapeHtml(refund.feeType)}</div>
      </div>
      <strong>${escapeHtml(formatINR(refund.refundAmount))}</strong>
    </div>
    <table>
      <tr><td class="lbl">Refund Reference ID</td><td class="val">${escapeHtml(refund.id)}</td></tr>
      <tr><td class="lbl">Application ID</td><td class="val">${escapeHtml(refund.applicationId)}</td></tr>
      <tr><td class="lbl">Borrower Name</td><td class="val">${escapeHtml(refund.clientName)}</td></tr>
      <tr><td class="lbl">Registered Mobile</td><td class="val">${escapeHtml(refund.clientPhone)}</td></tr>
      <tr><td class="lbl">Original Paid Amount</td><td class="val">${escapeHtml(formatINR(refund.originalPaidAmount))}</td></tr>
      <tr><td class="lbl">Deductions (if any)</td><td class="val">${escapeHtml(formatINR(refund.deductionAmount))}</td></tr>
      <tr><td class="lbl">Refund Mode</td><td class="val">${escapeHtml(refund.mode)}</td></tr>
      ${refund.originalPaymentUtr ? `<tr><td class="lbl">Original Payment UTR</td><td class="val">${escapeHtml(refund.originalPaymentUtr)}</td></tr>` : ''}
      ${refund.refundUtr ? `<tr><td class="lbl">Refund Credit UTR</td><td class="val">${escapeHtml(refund.refundUtr)}</td></tr>` : ''}
      ${refund.destinationUpi ? `<tr><td class="lbl">Destination UPI ID</td><td class="val">${escapeHtml(refund.destinationUpi)}</td></tr>` : ''}
      ${refund.destinationAccountMasked ? `<tr><td class="lbl">Destination Bank</td><td class="val">${escapeHtml(`${refund.destinationBankName || 'Bank'} (${refund.destinationAccountMasked})`)}</td></tr>` : ''}
      ${refund.expectedCreditDate ? `<tr><td class="lbl">Expected Credit Date</td><td class="val">${escapeHtml(refund.expectedCreditDate)}</td></tr>` : ''}
      <tr><td class="lbl">Requested On</td><td class="val">${escapeHtml(formatDate(refund.requestedAt))}</td></tr>
      <tr><td class="lbl">Last Updated</td><td class="val">${escapeHtml(formatDate(refund.updatedAt))}</td></tr>
      ${refund.processedAt ? `<tr><td class="lbl">Settled On</td><td class="val">${escapeHtml(formatDate(refund.processedAt))}</td></tr>` : ''}
    </table>
    <div style="font-size:12px;color:#334155;background:#f8fafc;border:1px solid #e2e8f0;padding:12px;border-radius:10px;">
      <strong>Reason / Remark:</strong> ${escapeHtml(refund.reason)}${refund.adminNote ? `<br/><strong>Accounts Desk Note:</strong> ${escapeHtml(refund.adminNote)}` : ''}${refund.rejectionReason ? `<br/><strong>Decline Reason:</strong> ${escapeHtml(refund.rejectionReason)}` : ''}
    </div>
  </div>
  <div class="foot">
    Computer-generated refund receipt · No physical signature required · Udaan Finance Private Limited
  </div>
</div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Refund_Receipt_${refund.id}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/* ==================== UNIFIED CLIENT DOCUMENT AUTO-FETCHER ==================== */

function docBelongsToSameClient(
  app: LoanApplication,
  client?: RegisteredClient | null,
  identifiers?: { phone?: string; email?: string; pan?: string }
): boolean {
  const cleanPhone = (client?.phone || identifiers?.phone || '').replace(/\D/g, '').slice(-10);
  const cleanEmail = (client?.email || identifiers?.email || '').trim().toLowerCase();
  const cleanPan = (client?.panNumber || identifiers?.pan || '').trim().toUpperCase();
  const appPhone = (app.customer?.mobile || '').replace(/\D/g, '').slice(-10);
  const appEmail = (app.customer?.email || '').trim().toLowerCase();
  const appPan = (app.customer?.panNumber || '').trim().toUpperCase();

  if (client?.ownerUid && app.ownerUid && client.ownerUid === app.ownerUid) return true;
  if (cleanPhone && appPhone && cleanPhone === appPhone) return true;
  if (cleanEmail && appEmail && cleanEmail === appEmail) return true;
  if (cleanPan && cleanPan.length >= 10 && appPan === cleanPan) return true;
  return false;
}

const DOC_STATUS_PRIORITY: Record<DocumentItem['status'], number> = {
  Verified: 4,
  'Pending Review': 3,
  'Re-upload Requested': 2,
  'Not Uploaded': 1,
};

function getDocCanonicalKey(doc: DocumentItem): string {
  const hay = `${doc.name} ${doc.fileName} ${doc.category}`.toLowerCase();
  if (/aadhaar.*front|front.*aadhaar/.test(hay) || (/aadhaar|aadhar|uid/.test(hay) && !/back/.test(hay))) {
    return 'aadhaar_front';
  }
  if (/aadhaar.*back|back.*aadhaar/.test(hay)) return 'aadhaar_back';
  if (/selfie|liveness|face photo/.test(hay)) return 'live_selfie';
  if (/\bpan\b/.test(hay)) return 'pan';
  if (/bank statement|account statement|bank_statement|current account|passbook/.test(hay)) return 'bank_stmt';
  if (/salary slip|payslip|form 16|form16|itr|computation|gst|udyam/.test(hay)) return 'income_proof';
  return `${doc.category.toLowerCase()}::${doc.name.trim().toLowerCase()}`;
}

export function collectAllClientDocuments(
  client?: RegisteredClient | null,
  allApps: LoanApplication[] = [],
  identifiers?: { phone?: string; email?: string; pan?: string }
): DocumentItem[] {
  const pool: DocumentItem[] = [];
  if (client?.kycDocuments?.length) {
    pool.push(...client.kycDocuments);
  }
  for (const app of allApps) {
    if (docBelongsToSameClient(app, client, identifiers) && Array.isArray(app.documents)) {
      pool.push(...app.documents);
    }
  }
  if (client && (client.kycSelfieDataUrl || client.kycSelfieCapturedAt)) {
    pool.push({
      id: `client-selfie-${client.id}`,
      name: 'Live Selfie / Liveness Photo KYC',
      category: 'Identity Proof',
      fileName: `Selfie_${client.id}.jpg`,
      fileSize: 'Saved Photo ✓',
      fileDataUrl: client.kycSelfieDataUrl,
      mimeType: 'image/jpeg',
      uploadedAt: client.kycSelfieCapturedAt || client.createdAt,
      status:
        client.selfieStatus === 'Verified'
          ? 'Verified'
          : client.selfieStatus === 'Re-upload Requested'
          ? 'Re-upload Requested'
          : 'Pending Review',
    });
  }
  if (client && (client.bankStatementUploadedAt || client.bankStatementFileName || client.bankStatementFileDataUrl)) {
    pool.push({
      id: `client-bank-${client.id}`,
      name: '6 Months Bank Account Statement',
      category: 'Banking',
      fileName: client.bankStatementFileName || `Bank_Statement_${client.id}.pdf`,
      fileSize: client.bankStatementFileSize || 'Saved PDF ✓',
      fileDataUrl: client.bankStatementFileDataUrl,
      mimeType: client.bankStatementMimeType || 'application/pdf',
      uploadedAt: client.bankStatementUploadedAt || client.createdAt,
      status:
        client.bankStatementStatus === 'Verified'
          ? 'Verified'
          : client.bankStatementStatus === 'Re-upload Requested'
          ? 'Re-upload Requested'
          : 'Pending Review',
    });
  }

  // Deduplicate keeping highest status priority and preferring docs that have fileDataUrl
  const bestByKey = new Map<string, DocumentItem>();
  for (const d of pool) {
    if (!d) continue;
    const key = getDocCanonicalKey(d);
    const existing = bestByKey.get(key);
    if (!existing) {
      bestByKey.set(key, d);
      continue;
    }
    const newPrio = DOC_STATUS_PRIORITY[d.status] || 0;
    const oldPrio = DOC_STATUS_PRIORITY[existing.status] || 0;
    if (newPrio > oldPrio) {
      bestByKey.set(key, {
        ...d,
        fileDataUrl: d.fileDataUrl || existing.fileDataUrl,
      });
    } else if (newPrio === oldPrio && !existing.fileDataUrl && d.fileDataUrl) {
      bestByKey.set(key, { ...d });
    }
  }
  return Array.from(bestByKey.values());
}

export function isDocumentAlreadyUploaded(status?: DocumentItem['status']): boolean {
  return status === 'Verified' || status === 'Pending Review';
}

/* ==================== REFUNDABLE DEPOSIT BALANCE HELPER ==================== */

export interface RefundableDepositItem {
  app: LoanApplication;
  depositAmount: number;
  feeStatus: 'Pending Payment' | 'Under Verification' | 'Verified Paid';
  utr?: string;
  payerUpi?: string;
  verifiedAt?: string;
  paidAt?: string;
  isDisbursed: boolean;
  isEarlyUnlocked: boolean;
  holdNote?: string;
  latestRefund?: RefundRecord;
  isActiveHeldDeposit: boolean;
  isRefundInProgress: boolean;
  isRefunded: boolean;
  canClientRaiseRefund: boolean;
}

export interface RefundableDepositSummary {
  items: RefundableDepositItem[];
  activeHeldBalance: number;
  pendingVerificationBalance: number;
  inProgressRefundBalance: number;
  totalRefundedBalance: number;
  totalVerifiedCount: number;
  hasEligibleRefundAction: boolean;
}

function isDepositFeeRefund(r: RefundRecord): boolean {
  return r.feeType === '₹999 Documentation Fee' || r.feeType === 'Security / Other Fee';
}

export function computeDepositSummaryForApps(clientApps: LoanApplication[]): RefundableDepositSummary {
  const items: RefundableDepositItem[] = [];
  let activeHeldBalance = 0;
  let pendingVerificationBalance = 0;
  let inProgressRefundBalance = 0;
  let totalRefundedBalance = 0;
  let totalVerifiedCount = 0;
  let hasEligibleRefundAction = false;

  for (const app of clientApps) {
    const cl = app.disbursalChecklist;
    if (!cl) continue;

    const feeStatus = cl.docFeeStatus || 'Pending Payment';
    const hasFeeActivity =
      feeStatus === 'Verified Paid' ||
      feeStatus === 'Under Verification' ||
      Boolean(cl.docFeeUtr) ||
      Boolean(cl.docFeeEnabledByAdmin);

    const appRefunds: RefundRecord[] = [];
    if (Array.isArray(cl.refundHistory)) {
      for (const r of cl.refundHistory) {
        if (r && r.id && isDepositFeeRefund(r)) appRefunds.push(r);
      }
    }
    if (cl.refundRecord && isDepositFeeRefund(cl.refundRecord)) {
      if (!appRefunds.some((x) => x.id === cl.refundRecord?.id)) {
        appRefunds.push(cl.refundRecord);
      }
    }
    appRefunds.sort(
      (a, b) =>
        new Date(b.updatedAt || b.requestedAt).getTime() -
        new Date(a.updatedAt || a.requestedAt).getTime()
    );
    const latestRefund = appRefunds[0];

    if (!hasFeeActivity && !latestRefund) continue;

    const depositAmount = Number(cl.docFeeAmount || latestRefund?.originalPaidAmount || 999);
    const isDisbursed = app.status === 'disbursed';
    const isEarlyUnlocked = Boolean(cl.depositRefundUnlockedByAdmin);
    const isRefunded = latestRefund?.status === 'Processed';
    const isRefundInProgress = Boolean(
      latestRefund &&
        (latestRefund.status === 'Requested' ||
          latestRefund.status === 'Under Review' ||
          latestRefund.status === 'Approved' ||
          latestRefund.status === 'Initiated')
    );

    const isActiveHeldDeposit = feeStatus === 'Verified Paid' && !isRefunded;

    if (feeStatus === 'Verified Paid') {
      totalVerifiedCount += 1;
      if (!isRefunded) activeHeldBalance += depositAmount;
    } else if (feeStatus === 'Under Verification') {
      pendingVerificationBalance += depositAmount;
    }

    if (isRefundInProgress && latestRefund) {
      inProgressRefundBalance += latestRefund.refundAmount;
    }
    for (const r of appRefunds) {
      if (r.status === 'Processed') {
        totalRefundedBalance += r.refundAmount;
      }
    }

    const canClientRaiseRefund =
      feeStatus === 'Verified Paid' &&
      !isRefunded &&
      !isRefundInProgress &&
      (isDisbursed || isEarlyUnlocked);

    if (canClientRaiseRefund) {
      hasEligibleRefundAction = true;
    }

    items.push({
      app,
      depositAmount,
      feeStatus,
      utr: cl.docFeeUtr,
      payerUpi: cl.docFeePayerUpi,
      verifiedAt: cl.docFeeVerifiedAt,
      paidAt: cl.docFeePaidAt,
      isDisbursed,
      isEarlyUnlocked,
      holdNote: cl.depositHoldNote,
      latestRefund,
      isActiveHeldDeposit,
      isRefundInProgress,
      isRefunded,
      canClientRaiseRefund,
    });
  }

  return {
    items,
    activeHeldBalance,
    pendingVerificationBalance,
    inProgressRefundBalance,
    totalRefundedBalance,
    totalVerifiedCount,
    hasEligibleRefundAction,
  };
}

