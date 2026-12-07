import { LoanApplication, LoanRepaymentRecord, VerificationRecord, WebsiteCmsConfig } from '../types/loan';
import { calculateEMI, formatDate, formatDateOnly, formatINR, getPartnerBrandMeta } from './formatters';
import {
  getEffectiveFeePcts,
  isZeroProcessingFeeActive,
  sanitizeCustomerCopy,
  shouldShowPartners,
  shouldShowRbi,
} from './presentationFilter';

export interface AmortizationRow {
  month: number;
  openingBalance: number;
  emi: number;
  principalComponent: number;
  interestComponent: number;
  closingBalance: number;
}

export interface KfsComputation {
  principal: number;
  roi: number;
  tenureMonths: number;
  monthlyEmi: number;
  processingFeePct: number;
  processingFeeAmount: number;
  gstAmount: number;
  totalUpfrontDeduction: number;
  netDisbursalAmount: number;
  totalInterestPayable: number;
  totalRepaymentAmount: number;
  aprPercent: number;
  scheduleSample: AmortizationRow[];
  fullSchedule: AmortizationRow[];
}

export function computeKfsAndSchedule(
  app: LoanApplication,
  cms: WebsiteCmsConfig
): KfsComputation {
  const principal =
    app.sanctionDetails?.sanctionedAmount || app.loanRequest.requestedAmount || 200000;
  const roi =
    app.sanctionDetails?.approvedRoi ||
    (app.financials.estimatedCibilScore >= 720
      ? cms.kfsPrimeRoi
      : app.financials.estimatedCibilScore >= 650
      ? cms.kfsStandardRoi
      : cms.kfsInclusionRoi);
  const tenureMonths =
    app.sanctionDetails?.approvedTenureMonths || app.loanRequest.requestedTenureMonths || 36;
  const zeroFee = isZeroProcessingFeeActive(cms);
  const effFees = getEffectiveFeePcts(cms);
  const processingFeePct = zeroFee
    ? 0
    : (app.sanctionDetails?.processingFeePercent ??
      (app.financials.estimatedCibilScore >= 720 ? effFees.primeFeePct : effFees.standardFeePct));

  const monthlyEmi =
    app.sanctionDetails?.monthlyEmi || calculateEMI(principal, roi, tenureMonths);
  const processingFeeAmount = zeroFee
    ? 0
    : (app.sanctionDetails?.processingFeeAmount ??
      Math.round((principal * processingFeePct) / 100));
  const gstAmount = zeroFee ? 0 : Math.round((processingFeeAmount * effFees.gstPct) / 100);
  const totalUpfrontDeduction = processingFeeAmount + gstAmount;
  const netDisbursalAmount = Math.max(0, principal - totalUpfrontDeduction);

  const monthlyRate = roi / (12 * 100);
  let balance = principal;
  let totalInterest = 0;
  const allRows: AmortizationRow[] = [];

  for (let m = 1; m <= tenureMonths; m++) {
    const interest = Math.round(balance * monthlyRate);
    const principalComp = m === tenureMonths ? balance : Math.min(balance, monthlyEmi - interest);
    const emiPaid = m === tenureMonths ? principalComp + interest : monthlyEmi;
    const closing = Math.max(0, balance - principalComp);
    totalInterest += interest;

    allRows.push({
      month: m,
      openingBalance: balance,
      emi: emiPaid,
      principalComponent: principalComp,
      interestComponent: interest,
      closingBalance: closing,
    });
    balance = closing;
  }

  const totalRepaymentAmount = principal + totalInterest;
  const approxYears = Math.max(0.5, tenureMonths / 12);
  const totalCost = totalInterest + totalUpfrontDeduction;
  const aprPercent = Number(
    (roi + (totalUpfrontDeduction / Math.max(1, principal) / approxYears) * 100).toFixed(2)
  );
  void totalCost;

  const scheduleSample: AmortizationRow[] =
    allRows.length <= 7
      ? allRows
      : [...allRows.slice(0, 6), allRows[allRows.length - 1]];

  return {
    principal,
    roi,
    tenureMonths,
    monthlyEmi,
    processingFeePct,
    processingFeeAmount,
    gstAmount,
    totalUpfrontDeduction,
    netDisbursalAmount,
    totalInterestPayable: totalInterest,
    totalRepaymentAmount,
    aprPercent,
    scheduleSample,
    fullSchedule: allRows,
  };
}

/**
 * Deterministic crisp 9x9 QR verification pattern derived from document reference ID
 */
export function buildQrMatrixCells(seed: string): boolean[] {
  const size = 9;
  const cells: boolean[] = [];
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      // Top-left & Top-right & Bottom-left 3x3 finder squares
      const inTL = r < 3 && c < 3;
      const inTR = r < 3 && c >= size - 3;
      const inBL = r >= size - 3 && c < 3;

      if (inTL || inTR || inBL) {
        const lr = r >= size - 3 ? r - (size - 3) : r;
        const lc = c >= size - 3 ? c - (size - 3) : c;
        const isEdge = lr === 0 || lr === 2 || lc === 0 || lc === 2;
        const isCenter = lr === 1 && lc === 1;
        cells.push(isEdge || isCenter);
      } else {
        const bit = ((hash >>> ((r * size + c) % 28)) ^ (r * 7 + c * 13)) & 1;
        cells.push(bit === 1);
      }
    }
  }
  return cells;
}

export function buildVerificationChecksum(app: LoanApplication): string {
  const base = `${app.id}-${app.customer.panNumber}-${app.sanctionDetails?.sanctionLetterNo || app.status}`;
  let h = 0;
  for (let i = 0; i < base.length; i++) {
    h = (h * 31 + base.charCodeAt(i)) >>> 0;
  }
  return `VER-UF-${h.toString(16).toUpperCase().padStart(8, '0')}`;
}

export interface InterestScheduleMeta {
  anchorDateIso: string;
  firstEmiDueDate: string;
  nextInterestDueDate: string;
  maturityDate: string;
  monthlyDueDayLabel: string;
}

export function deriveLoanAccountId(app: Pick<LoanApplication, 'id' | 'partnerRefNumber'>): string {
  const cleanId = app.id.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  let h = 0;
  for (let i = 0; i < cleanId.length; i++) {
    h = (h * 33 + cleanId.charCodeAt(i)) >>> 0;
  }
  const suffix = h.toString(36).toUpperCase().padStart(4, '0').slice(-4);
  return `LN-UF-${cleanId.slice(-6)}-${suffix}`;
}

export function deriveUniqueQrToken(seed: string): string {
  const clean = seed.trim().toUpperCase() || 'UDAAN-FINANCE';
  let h = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `UF-QR-${(h >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(-6)}`;
}

export function computeInterestScheduleMeta(app: LoanApplication): InterestScheduleMeta {
  const anchorIso =
    app.sanctionDetails?.disbursementDate ||
    app.sanctionDetails?.sanctionDate ||
    app.updatedAt ||
    app.createdAt;
  const parsed = new Date(anchorIso);
  const baseDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;

  // First EMI & monthly interest debit date is locked on the 5th of the next billing cycle
  const firstDue = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 5);
  const tenure =
    app.sanctionDetails?.approvedTenureMonths || app.loanRequest.requestedTenureMonths || 36;
  const maturity = new Date(firstDue.getFullYear(), firstDue.getMonth() + Math.max(0, tenure - 1), 5);

  const now = new Date();
  let nextDue = new Date(firstDue.getTime());
  if (app.status === 'disbursed' && nextDue.getTime() < now.getTime()) {
    nextDue = new Date(now.getFullYear(), now.getDate() >= 5 ? now.getMonth() + 1 : now.getMonth(), 5);
  }

  const fmt = (d: Date) =>
    d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  return {
    anchorDateIso: baseDate.toISOString(),
    firstEmiDueDate: fmt(firstDue),
    nextInterestDueDate: fmt(nextDue),
    maturityDate: fmt(maturity),
    monthlyDueDayLabel: '5th of every month (Auto NACH / UPI Mandate)',
  };
}

export interface EmiDueReminderMeta {
  nextEmiNumber: number;
  dueDateLabel: string;
  dueIso: string;
  cycleKey: string;
  daysUntilDue: number;
  isDueSoon: boolean;
  isDueToday: boolean;
  isEMandateAlert: boolean;
}

export function computeEmiDueReminderMeta(
  app: LoanApplication,
  paidInstallmentCount = 0
): EmiDueReminderMeta {
  const anchorIso =
    app.sanctionDetails?.disbursementDate ||
    app.sanctionDetails?.sanctionDate ||
    app.updatedAt ||
    app.createdAt;
  const parsed = new Date(anchorIso);
  const baseDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const firstDue = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 5);
  const tenure =
    app.sanctionDetails?.approvedTenureMonths || app.loanRequest.requestedTenureMonths || 36;
  const nextEmiNumber = Math.min(tenure, Math.max(1, paidInstallmentCount + 1));

  // Target due date for the next unpaid installment
  const dueObj = new Date(firstDue.getFullYear(), firstDue.getMonth() + (nextEmiNumber - 1), 5);
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dueMidnight = new Date(dueObj.getFullYear(), dueObj.getMonth(), dueObj.getDate()).getTime();
  const daysUntilDue = Math.round((dueMidnight - todayMidnight) / (24 * 60 * 60 * 1000));

  const cycleKey = `${dueObj.getFullYear()}-${String(dueObj.getMonth() + 1).padStart(2, '0')}`;
  const dueDateLabel = dueObj.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const eMandateStatus = app.disbursalChecklist?.eMandateStatus;

  return {
    nextEmiNumber,
    dueDateLabel,
    dueIso: dueObj.toISOString(),
    cycleKey,
    daysUntilDue,
    isDueSoon: daysUntilDue <= 3 && daysUntilDue >= -5,
    isDueToday: daysUntilDue === 0,
    isEMandateAlert: eMandateStatus === 'Bounced' || eMandateStatus === 'Pending Auth',
  };
}

export function generateUniqueApplicationId(existingIds: string[]): string {
  const used = new Set(existingIds.map((id) => id.toUpperCase()));
  for (let attempt = 0; attempt < 25; attempt++) {
    const timePart = Date.now().toString().slice(-4);
    const randPart = Math.floor(10 + Math.random() * 89);
    const candidate = `UF-2026-${timePart}${randPart}`;
    if (!used.has(candidate)) return candidate;
  }
  return `UF-2026-${Date.now().toString().slice(-6)}`;
}

export function generateUniqueClientId(existingIds: string[]): string {
  const used = new Set(existingIds.map((id) => id.toUpperCase()));
  for (let attempt = 0; attempt < 25; attempt++) {
    const timePart = Date.now().toString().slice(-3);
    const randPart = Math.floor(10 + Math.random() * 89);
    const candidate = `CL-2026-${timePart}${randPart}`;
    if (!used.has(candidate)) return candidate;
  }
  return `CL-2026-${Date.now().toString().slice(-5)}`;
}

/**
 * Generates and downloads a standalone, crisp, offline-readable HD A4 document (.html)
 * strictly AFTER formal approval or disbursement.
 */
export function downloadOfflineHdDocument(
  app: LoanApplication,
  cms: WebsiteCmsConfig
): void {
  const isSanctioned = Boolean(
    app.sanctionDetails && (app.status === 'approved' || app.status === 'disbursed')
  );
  if (!isSanctioned) {
    return;
  }
  const kfs = computeKfsAndSchedule(app, cms);
  const showPartners = shouldShowPartners(cms);
  const showRbi = shouldShowRbi(cms);
  const zeroFee = isZeroProcessingFeeActive(cms);
  const partnerMeta = getPartnerBrandMeta(app.assignedPartner);
  const deskLabel =
    !showPartners || app.assignedPartner === 'Unassigned'
      ? cms.companyLegalName
      : partnerMeta.name;
  const deskTag = !showPartners
    ? 'Authorized Digital Credit & Underwriting Desk'
    : sanitizeCustomerCopy(partnerMeta.tag, cms);
  const loanAccountId = deriveLoanAccountId(app);
  const scheduleMeta = computeInterestScheduleMeta(app);
  const docRef = app.sanctionDetails?.sanctionLetterNo || `SANC/${app.id}`;
  const docTitle =
    app.status === 'disbursed'
      ? 'OFFICIAL LOAN SANCTION, KFS & DISBURSAL ADVICE'
      : showRbi
      ? 'OFFICIAL LOAN SANCTION LETTER & RBI KFS'
      : 'OFFICIAL LOAN SANCTION LETTER & KEY FACT STATEMENT (KFS)';
  const checksum = buildVerificationChecksum(app);
  const qrToken = deriveUniqueQrToken(`${app.id}-${loanAccountId}`);
  const qrCells = buildQrMatrixCells(`${app.id}-${loanAccountId}-${docRef}`);

  const qrSvgRects = qrCells
    .map((filled, idx) => {
      if (!filled) return '';
      const r = Math.floor(idx / 9);
      const c = idx % 9;
      return `<rect x="${c * 6}" y="${r * 6}" width="5.4" height="5.4" rx="0.8" fill="#0f172a"/>`;
    })
    .join('');

  const scheduleRowsHtml = kfs.scheduleSample
    .map(
      (row, idx) => `
      ${
        idx === 6 && kfs.tenureMonths > 7
          ? `<tr><td colspan="6" style="text-align:center;color:#64748b;font-size:11px;padding:6px;background:#f8fafc;">... Months 7 to ${kfs.tenureMonths - 1} continue at ${formatINR(kfs.monthlyEmi)}/mo ...</td></tr>`
          : ''
      }
      <tr>
        <td style="padding:7px 10px;font-family:monospace;font-weight:700;">#${row.month}</td>
        <td style="padding:7px 10px;text-align:right;font-family:monospace;">${formatINR(row.openingBalance)}</td>
        <td style="padding:7px 10px;text-align:right;font-family:monospace;font-weight:700;">${formatINR(row.emi)}</td>
        <td style="padding:7px 10px;text-align:right;font-family:monospace;color:#047857;">${formatINR(row.principalComponent)}</td>
        <td style="padding:7px 10px;text-align:right;font-family:monospace;color:#b45309;">${formatINR(row.interestComponent)}</td>
        <td style="padding:7px 10px;text-align:right;font-family:monospace;">${formatINR(row.closingBalance)}</td>
      </tr>
    `
    )
    .join('');

  const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${docTitle} - ${app.id}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      background: #f1f5f9;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      max-width: 820px;
      margin: 0 auto 24px auto;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      padding: 36px;
      box-shadow: 0 10px 30px rgba(15,23,42,0.08);
    }
    .print-bar {
      max-width: 820px;
      margin: 0 auto 16px auto;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 55%, #fde68a 100%);
      color: #0f172a;
      border: 1px solid #f59e0b;
      padding: 12px 18px;
      border-radius: 10px;
      font-size: 13px;
    }
    .print-btn {
      background: #b45309;
      color: #ffffff;
      border: none;
      padding: 8px 16px;
      font-weight: 800;
      border-radius: 8px;
      cursor: pointer;
    }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #fde68a; }
    th { background: #fef3c7; text-align: left; padding: 8px 10px; font-weight: 800; color: #78350f; }
    @media print {
      body { background: #fff; padding: 0; }
      .print-bar { display: none !important; }
      .sheet { border: none; box-shadow: none; margin: 0; padding: 8px; border-radius: 0; }
      .page-break { page-break-before: always; break-before: page; }
    }
  </style>
</head>
<body>
  <div class="print-bar">
    <span><strong>${cms.companyLegalName}</strong> · ${docTitle} · Loan ID ${loanAccountId}</span>
    <button class="print-btn" onclick="window.print()">Save as HD PDF / Print</button>
  </div>

  <div class="sheet">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #d97706;padding-bottom:18px;gap:16px;">
      <div>
        <div style="font-size:18px;font-weight:900;color:${showPartners ? partnerMeta.accentHex : '#0f172a'};letter-spacing:-0.02em;">
          ${deskLabel.toUpperCase()}
        </div>
        <div style="font-size:11px;color:#475569;margin-top:3px;">${deskTag}</div>
        <div style="font-size:11px;color:#0f172a;font-weight:600;margin-top:6px;">
          Authorized Corporate DSA: ${cms.companyLegalName} (Code: ${cms.dsaCode} · CIN: ${cms.cinNumber})
        </div>
      </div>
      <div style="text-align:right;font-size:11px;">
        <div style="display:inline-block;padding:4px 10px;border-radius:6px;font-weight:800;background:#ecfdf5;color:#065f46;border:1px solid #6ee7b7;">
          ${docTitle}
        </div>
        <div style="margin-top:6px;"><strong>Sanction Ref:</strong> <span style="font-family:monospace;">${docRef}</span></div>
        <div><strong>Loan Account ID:</strong> <span style="font-family:monospace;font-weight:800;color:#92400e;">${loanAccountId}</span></div>
        <div><strong>Date:</strong> ${formatDateOnly(app.sanctionDetails?.sanctionDate || app.updatedAt)}</div>
        ${app.partnerRefNumber ? `<div><strong>Account LAN:</strong> <span style="font-family:monospace;">${app.partnerRefNumber}</span></div>` : ''}
      </div>
    </div>

    <div style="display:flex;justify-content:space-between;gap:16px;background:linear-gradient(135deg,#fffbeb,#fef9e7);border:1px solid #fcd34d;border-radius:10px;padding:14px;margin-top:18px;font-size:12px;">
      <div style="line-height:1.6;">
        <div style="font-weight:800;font-size:14px;color:#0f172a;">${app.customer.fullName}</div>
        <div>PAN: <strong style="font-family:monospace;">${app.customer.panNumber}</strong> · Aadhaar: <span style="font-family:monospace;">XXXX-XXXX-${app.customer.aadhaarLast4}</span></div>
        <div>Mobile: <span style="font-family:monospace;">+91 ${app.customer.mobile}</span> · Email: ${app.customer.email}</div>
        <div style="color:#475569;">${app.customer.currentAddress}, ${app.customer.city}, ${app.customer.state} - ${app.customer.pincode}</div>
      </div>
      <div style="text-align:center;flex-shrink:0;">
        <svg width="58" height="58" viewBox="0 0 54 54" xmlns="http://www.w3.org/2000/svg">${qrSvgRects}</svg>
        <div style="font-family:monospace;font-size:9px;color:#78350f;font-weight:700;margin-top:3px;">${qrToken}</div>
        <div style="font-family:monospace;font-size:8px;color:#475569;">${checksum}</div>
      </div>
    </div>

    <p style="font-size:12px;line-height:1.6;color:#334155;margin:16px 0;">
      Dear <strong>${app.customer.fullName}</strong>,<br/>
      With reference to your <strong>${app.loanRequest.loanType}</strong> application (<strong>${app.id}</strong> · Loan Account ID: <strong>${loanAccountId}</strong>) routed through <strong>${cms.companyLegalName}</strong>, please find the official sanctioned terms, ${showRbi ? 'RBI Key Fact Statement (KFS)' : 'Key Fact Statement (KFS)'}, and interest repayment schedule below:
    </p>

    <table>
      <thead>
        <tr>
          <th>Facility &amp; Credit Parameter</th>
          <th style="text-align:right;">Approved Terms</th>
        </tr>
      </thead>
      <tbody>
        <tr><td style="padding:8px 10px;">${showPartners ? 'Lending Partner Desk &amp; Loan ID' : 'Underwriting Desk &amp; Loan ID'}</td><td style="padding:8px 10px;text-align:right;font-weight:700;">${deskLabel} · <span style="font-family:monospace;color:#92400e;">${loanAccountId}</span></td></tr>
        <tr><td style="padding:8px 10px;">Sanctioned Principal Amount</td><td style="padding:8px 10px;text-align:right;font-family:monospace;font-weight:800;font-size:14px;color:#047857;">${formatINR(kfs.principal)}</td></tr>
        <tr><td style="padding:8px 10px;">Interest Rate (Reducing Balance)</td><td style="padding:8px 10px;text-align:right;font-family:monospace;font-weight:700;">${kfs.roi.toFixed(2)}% p.a. (APR: ${kfs.aprPercent}%)</td></tr>
        <tr><td style="padding:8px 10px;">Tenure &amp; Monthly EMI</td><td style="padding:8px 10px;text-align:right;font-family:monospace;font-weight:700;">${kfs.tenureMonths} Months · ${formatINR(kfs.monthlyEmi)}/mo</td></tr>
        <tr><td style="padding:8px 10px;">First Interest &amp; EMI Due Date</td><td style="padding:8px 10px;text-align:right;font-family:monospace;font-weight:700;color:#92400e;">${scheduleMeta.firstEmiDueDate} (${scheduleMeta.monthlyDueDayLabel})</td></tr>
        <tr><td style="padding:8px 10px;">Final Maturity Date</td><td style="padding:8px 10px;text-align:right;font-family:monospace;">${scheduleMeta.maturityDate}</td></tr>
        <tr><td style="padding:8px 10px;">${zeroFee ? 'Processing Fee (Zero Processing Fee Offer)' : `Processing Fee (${kfs.processingFeePct}%) + ${cms.kfsGstPct}% GST (Adjusted at Disbursal)`}</td><td style="padding:8px 10px;text-align:right;font-family:monospace;${zeroFee ? 'color:#047857;font-weight:800;' : ''}">${zeroFee ? '₹0 (Zero Processing Fee)' : `${formatINR(kfs.processingFeeAmount)} + ${formatINR(kfs.gstAmount)} = ${formatINR(kfs.totalUpfrontDeduction)}`}</td></tr>
        <tr style="background:#ecfdf5;"><td style="padding:8px 10px;font-weight:800;color:#065f46;">Net Credit to Bank Account</td><td style="padding:8px 10px;text-align:right;font-family:monospace;font-weight:900;font-size:14px;color:#065f46;">${formatINR(app.sanctionDetails?.disbursedAmount || kfs.netDisbursalAmount)}</td></tr>
        ${
          app.sanctionDetails?.disbursementUtr
            ? `<tr><td style="padding:8px 10px;font-weight:700;">NEFT / RTGS Bank UTR Reference</td><td style="padding:8px 10px;text-align:right;font-family:monospace;font-weight:800;">${app.sanctionDetails.disbursementUtr}</td></tr>`
            : ''
        }
      </tbody>
    </table>

    <div style="margin-top:16px;padding:12px 14px;background:#fefce8;border:1px solid #fde047;border-radius:8px;font-size:11px;color:#713f12;">
      <strong>${zeroFee ? '₹0 Zero Processing Fee &amp; ₹0 Advance Fee Guarantee:' : '₹0 Advance Fee Statutory Guarantee:'}</strong> ${cms.companyLegalName} never collects advance cash, UPI, or processing charges before disbursement. ${zeroFee ? 'Zero processing fee (₹0) applies directly across approved sanctions.' : `All charges are disclosed transparently inside your ${showRbi ? 'RBI KFS' : 'Key Fact Statement'}.`}
    </div>

    <div class="page-break" style="margin-top:26px;padding-top:20px;border-top:1px dashed #cbd5e1;">
      <h3 style="font-size:13px;font-weight:800;margin:0 0 8px 0;">${showRbi ? 'RBI Key Fact Statement (KFS)' : 'Key Fact Statement (KFS)'} &amp; Amortization Snapshot</h3>
      <p style="font-size:11px;color:#475569;margin:0 0 10px 0;">
        Total Interest Payable: <strong>${formatINR(kfs.totalInterestPayable)}</strong> · Total Repayment Over ${kfs.tenureMonths} Months: <strong>${formatINR(kfs.totalRepaymentAmount)}</strong> · Cooling-off Period: <strong>3 Days</strong>
      </p>
      <table>
        <thead>
          <tr>
            <th>EMI #</th>
            <th style="text-align:right;">Opening Principal</th>
            <th style="text-align:right;">Monthly EMI</th>
            <th style="text-align:right;">Principal</th>
            <th style="text-align:right;">Interest</th>
            <th style="text-align:right;">Closing Balance</th>
          </tr>
        </thead>
        <tbody>
          ${scheduleRowsHtml}
        </tbody>
      </table>
    </div>

    <div style="margin-top:24px;padding-top:14px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:flex-end;font-size:11px;color:#475569;">
      <div>
        <div><strong>Customer &amp; Grievance Desk:</strong> ${cms.helplinePhone} · ${cms.supportEmail}</div>
        <div><strong>Grievance Redressal Officer (GRO):</strong> ${cms.groName} (${cms.groEmail} · ${cms.groSla})</div>
        <div>${cms.officeAddress}</div>
      </div>
      <div style="text-align:right;">
        <div style="font-weight:800;color:#0f172a;">Authorized Credit Signatory</div>
        <div>${cms.companyLegalName} · Verification Hash ${checksum}</div>
      </div>
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const prefix = isSanctioned ? 'Sanction_Letter_HD' : 'Provisional_Dossier_HD';
  a.download = `${prefix}_${app.id}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function maskBorrowerName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'V*** B***';
  return parts
    .map((word) => {
      if (word.length <= 2) return word[0] + '*';
      return word.slice(0, 2) + '*'.repeat(Math.min(5, word.length - 2));
    })
    .join(' ');
}

export function buildVerificationRecordForApp(
  app: LoanApplication,
  cms: WebsiteCmsConfig
): VerificationRecord {
  const kfs = computeKfsAndSchedule(app, cms);
  const partnerMeta = getPartnerBrandMeta(app.assignedPartner);
  const showPartners = shouldShowPartners(cms);
  const statusMap: Record<LoanApplication['status'], string> = {
    submitted: 'Logged & Under KYC Review',
    docs_verified: 'KYC Verified · Ready for Credit',
    sent_to_partner: showPartners ? 'Logged with Lending Partner' : 'Under Credit Appraisal',
    underwriting: 'Credit Committee Appraisal',
    approved: 'Formally Sanctioned (Valid)',
    rejected: 'Re-Routing Available',
    disbursed: 'Disbursed & Active Loan',
  };

  return {
    applicationId: app.id,
    checksum: buildVerificationChecksum(app),
    sanctionLetterNo: app.sanctionDetails?.sanctionLetterNo || `FILE-CERT/${app.id}`,
    maskedBorrowerName: maskBorrowerName(app.customer.fullName),
    partnerName:
      !showPartners || app.assignedPartner === 'Unassigned'
        ? cms.companyLegalName
        : partnerMeta.name,
    loanType: app.loanRequest.loanType,
    sanctionedAmount: kfs.principal,
    approvedRoi: kfs.roi,
    tenureMonths: kfs.tenureMonths,
    statusLabel: statusMap[app.status] || app.status,
    issueDate: formatDateOnly(app.sanctionDetails?.sanctionDate || app.updatedAt),
    updatedAt: app.updatedAt,
  };
}

export function downloadStatementOfAccountHd(
  app: LoanApplication,
  cms: WebsiteCmsConfig,
  paidInstallments: number = 3
): void {
  const kfs = computeKfsAndSchedule(app, cms);
  const partnerMeta = getPartnerBrandMeta(app.assignedPartner);
  const checksum = buildVerificationChecksum(app);
  const paidEmis = Math.min(kfs.tenureMonths, Math.max(1, paidInstallments));
  const principalPaid = Math.round((kfs.principal / Math.max(1, kfs.tenureMonths)) * paidEmis);
  const outstandingPrincipal = Math.max(0, kfs.principal - principalPaid);
  const accountNo = deriveLoanAccountId(app);

  const ledgerRows = Array.from({ length: paidEmis }, (_, idx) => {
    const emiNo = idx + 1;
    const isAuto = app.disbursalChecklist?.eMandateStatus === 'Verified Active' ? 'NPCI NACH Auto-Debit' : 'NEFT / e-Mandate';
    return `
      <tr>
        <td style="padding:7px 10px;font-family:monospace;">EMI-${String(emiNo).padStart(2, '0')}</td>
        <td style="padding:7px 10px;">05-${String(((10 + idx) % 12) + 1).padStart(2, '0')}-2026</td>
        <td style="padding:7px 10px;">${isAuto} (${app.financials.salaryCreditBank})</td>
        <td style="padding:7px 10px;text-align:right;font-family:monospace;font-weight:700;color:#047857;">${formatINR(kfs.monthlyEmi)}</td>
        <td style="padding:7px 10px;text-align:center;color:#065f46;font-weight:700;">CLEARED</td>
      </tr>
    `;
  }).join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Statement of Account - ${accountNo}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    body { margin:0; padding:24px; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; color:#0f172a; background:#f1f5f9; }
    .sheet { max-width:820px; margin:0 auto; background:#fff; border:1px solid #cbd5e1; border-radius:12px; padding:32px; }
    .print-bar { max-width:820px; margin:0 auto 14px auto; background:#0f172a; color:#fff; padding:10px 16px; border-radius:10px; display:flex; justify-content:space-between; align-items:center; font-size:13px; }
    .btn { background:#fbbf24; color:#0f172a; border:none; padding:7px 14px; font-weight:800; border-radius:8px; cursor:pointer; }
    table { width:100%; border-collapse:collapse; font-size:12px; margin-top:12px; }
    th, td { border:1px solid #e2e8f0; }
    th { background:#f8fafc; padding:8px 10px; text-align:left; }
    @media print { body{background:#fff;padding:0;} .print-bar{display:none!important;} .sheet{border:none;} }
  </style>
</head>
<body>
  <div class="print-bar">
    <span><strong>${cms.companyLegalName}</strong> · Official Statement of Account (${accountNo})</span>
    <button class="btn" onclick="window.print()">Print / Save SOA PDF</button>
  </div>
  <div class="sheet">
    <div style="display:flex;justify-content:space-between;border-bottom:2px solid #0f172a;padding-bottom:14px;">
      <div>
        <div style="font-size:18px;font-weight:900;color:${partnerMeta.accentHex};">${partnerMeta.name.toUpperCase()}</div>
        <div style="font-size:11px;color:#475569;">Servicing Partner: ${cms.companyLegalName} (Code: ${cms.dsaCode})</div>
      </div>
      <div style="text-align:right;font-size:11px;">
        <div style="font-weight:800;color:#065f46;">STATEMENT OF ACCOUNT (SOA)</div>
        <div>Loan Account: <strong style="font-family:monospace;">${accountNo}</strong></div>
        <div>App Ref: <strong style="font-family:monospace;">${app.id}</strong></div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:16px 0;background:#f8fafc;padding:12px;border:1px solid #e2e8f0;border-radius:8px;font-size:11px;">
      <div><span style="color:#64748b;display:block;">Borrower</span><strong>${app.customer.fullName}</strong></div>
      <div><span style="color:#64748b;display:block;">Sanctioned Loan</span><strong style="font-family:monospace;">${formatINR(kfs.principal)}</strong></div>
      <div><span style="color:#64748b;display:block;">Principal Paid</span><strong style="font-family:monospace;color:#047857;">${formatINR(principalPaid)}</strong></div>
      <div><span style="color:#64748b;display:block;">Outstanding Balance</span><strong style="font-family:monospace;color:#b45309;">${formatINR(outstandingPrincipal)}</strong></div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Installment</th>
          <th>Value Date</th>
          <th>Debit Mode / Bank</th>
          <th style="text-align:right;">Amount Paid</th>
          <th style="text-align:center;">Status</th>
        </tr>
      </thead>
      <tbody>${ledgerRows}</tbody>
    </table>

    <div style="margin-top:20px;font-size:11px;color:#475569;display:flex;justify-content:space-between;">
      <span>GRO Desk: ${cms.groName} (${cms.groEmail})</span>
      <span style="font-family:monospace;">Verification Checksum: ${checksum}</span>
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Statement_Of_Account_${app.id}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface EmiReceiptPayload {
  emiNumber: number;
  dueDateLabel: string;
  emiAmount: number;
  principalComponent: number;
  interestComponent: number;
  closingBalance: number;
  receiptNo: string;
  paymentMode: string;
}

export function downloadEmiReceiptHd(
  app: LoanApplication,
  cms: WebsiteCmsConfig,
  receipt: EmiReceiptPayload
): void {
  const partnerMeta = getPartnerBrandMeta(app.assignedPartner);
  const checksum = buildVerificationChecksum(app);
  const accountNo = deriveLoanAccountId(app);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>EMI Payment Receipt - ${receipt.receiptNo}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    body { margin:0; padding:24px; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; color:#0f172a; background:#f1f5f9; }
    .sheet { max-width:720px; margin:0 auto; background:#fff; border:1px solid #cbd5e1; border-radius:12px; padding:32px; }
    .print-bar { max-width:720px; margin:0 auto 14px auto; background:#0f172a; color:#fff; padding:10px 16px; border-radius:10px; display:flex; justify-content:space-between; align-items:center; font-size:13px; }
    .btn { background:#fbbf24; color:#0f172a; border:none; padding:7px 14px; font-weight:800; border-radius:8px; cursor:pointer; }
    table { width:100%; border-collapse:collapse; font-size:12px; margin-top:14px; }
    th, td { border:1px solid #e2e8f0; padding:9px 12px; }
    th { background:#f8fafc; text-align:left; color:#334155; }
    @media print { body{background:#fff;padding:0;} .print-bar{display:none!important;} .sheet{border:none;} }
  </style>
</head>
<body>
  <div class="print-bar">
    <span><strong>${cms.companyLegalName}</strong> · Official EMI Payment Receipt (${receipt.receiptNo})</span>
    <button class="btn" onclick="window.print()">Print / Save Receipt PDF</button>
  </div>
  <div class="sheet">
    <div style="display:flex;justify-content:space-between;border-bottom:2px solid #0f172a;padding-bottom:14px;">
      <div>
        <div style="font-size:18px;font-weight:900;color:${partnerMeta.accentHex};">${partnerMeta.name.toUpperCase()}</div>
        <div style="font-size:11px;color:#475569;">Servicing Desk: ${cms.companyLegalName} (Code: ${cms.dsaCode})</div>
      </div>
      <div style="text-align:right;font-size:11px;">
        <div style="display:inline-block;padding:3px 10px;border-radius:6px;background:#ecfdf5;color:#065f46;font-weight:800;border:1px solid #6ee7b7;">EMI PAID RECEIPT</div>
        <div style="margin-top:6px;">Receipt No: <strong style="font-family:monospace;">${receipt.receiptNo}</strong></div>
        <div>Loan A/C: <strong style="font-family:monospace;">${accountNo}</strong></div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:16px 0;background:#f8fafc;padding:12px;border:1px solid #e2e8f0;border-radius:8px;font-size:12px;">
      <div><span style="color:#64748b;display:block;">Borrower Name</span><strong>${app.customer.fullName}</strong> (PAN: ${app.customer.panNumber})</div>
      <div><span style="color:#64748b;display:block;">Value Date &amp; Mode</span><strong>${receipt.dueDateLabel}</strong> · ${receipt.paymentMode}</div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Installment Breakdown</th>
          <th style="text-align:right;">Amount (INR)</th>
        </tr>
      </thead>
      <tbody>
        <tr><td>Installment Number</td><td style="text-align:right;font-family:monospace;font-weight:700;">EMI #${String(receipt.emiNumber).padStart(2, '0')}</td></tr>
        <tr><td>Principal Component Cleared</td><td style="text-align:right;font-family:monospace;color:#047857;font-weight:700;">${formatINR(receipt.principalComponent)}</td></tr>
        <tr><td>Interest Component Cleared</td><td style="text-align:right;font-family:monospace;color:#b45309;">${formatINR(receipt.interestComponent)}</td></tr>
        <tr style="background:#ecfdf5;"><td style="font-weight:800;color:#065f46;">Total EMI Paid &amp; Credited</td><td style="text-align:right;font-family:monospace;font-weight:900;font-size:14px;color:#065f46;">${formatINR(receipt.emiAmount)}</td></tr>
        <tr><td>Closing Principal Balance</td><td style="text-align:right;font-family:monospace;font-weight:700;">${formatINR(receipt.closingBalance)}</td></tr>
      </tbody>
    </table>

    <div style="margin-top:20px;font-size:11px;color:#475569;display:flex;justify-content:space-between;">
      <span>Helpline: ${cms.helplinePhone} · ${cms.supportEmail}</span>
      <span style="font-family:monospace;">Checksum: ${checksum}</span>
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `EMI_Receipt_${app.id}_EMI${String(receipt.emiNumber).padStart(2, '0')}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadOfficialPaymentReceiptPdf(
  app: LoanApplication,
  cms: WebsiteCmsConfig,
  repay: LoanRepaymentRecord
): void {
  const partnerMeta = getPartnerBrandMeta(app.assignedPartner);
  const checksum = buildVerificationChecksum(app);
  const accountNo = deriveLoanAccountId(app);
  const kfs = computeKfsAndSchedule(app, cms);
  const firstEmi = repay.installmentNumbers?.[0] || 1;
  const matched = kfs.fullSchedule.find((r) => r.month === firstEmi);
  const principalPortion =
    repay.repaymentMode === 'part_prepayment'
      ? repay.amountInr
      : matched?.principalComponent ?? Math.round(repay.amountInr * 0.72);
  const interestPortion = Math.max(0, repay.amountInr - principalPortion);
  const installmentLabel = repay.installmentNumbers?.length
    ? `EMI #${repay.installmentNumbers.join(', #')}`
    : 'Principal Part-Prepayment';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Payment Tax Receipt - ${repay.utr}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    body { margin:0; padding:24px; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; color:#0f172a; background:#f1f5f9; }
    .sheet { max-width:740px; margin:0 auto; background:#fff; border:1px solid #cbd5e1; border-radius:12px; padding:32px; }
    .print-bar { max-width:740px; margin:0 auto 14px auto; background:#0f172a; color:#fff; padding:10px 16px; border-radius:10px; display:flex; justify-content:space-between; align-items:center; font-size:13px; }
    .btn { background:#fbbf24; color:#0f172a; border:none; padding:7px 14px; font-weight:800; border-radius:8px; cursor:pointer; }
    table { width:100%; border-collapse:collapse; font-size:12px; margin-top:14px; }
    th, td { border:1px solid #e2e8f0; padding:9px 12px; }
    th { background:#f8fafc; text-align:left; color:#334155; }
    @media print { body{background:#fff;padding:0;} .print-bar{display:none!important;} .sheet{border:none;} }
  </style>
</head>
<body>
  <div class="print-bar">
    <span><strong>${cms.companyLegalName}</strong> · Official Payment &amp; Tax Receipt (${repay.utr})</span>
    <button class="btn" onclick="window.print()">Print / Save PDF Receipt</button>
  </div>
  <div class="sheet">
    <div style="display:flex;justify-content:space-between;border-bottom:2px solid #0f172a;padding-bottom:14px;">
      <div>
        <div style="font-size:18px;font-weight:900;color:${partnerMeta.accentHex};">${partnerMeta.name.toUpperCase()}</div>
        <div style="font-size:11px;color:#475569;">Servicing Desk: ${cms.companyLegalName} · CIN: ${cms.cinNumber} · Code: ${cms.dsaCode}</div>
      </div>
      <div style="text-align:right;font-size:11px;">
        <div style="display:inline-block;padding:4px 10px;border-radius:6px;background:#ecfdf5;color:#065f46;font-weight:800;border:1px solid #6ee7b7;">PAYMENT CAPTURED ✓</div>
        <div style="margin-top:6px;">Bank UTR: <strong style="font-family:monospace;">${repay.utr}</strong></div>
        <div>PG Ref: <strong style="font-family:monospace;">${repay.paymentId}</strong></div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:16px 0;background:#f8fafc;padding:12px;border:1px solid #e2e8f0;border-radius:8px;font-size:12px;">
      <div>
        <span style="color:#64748b;display:block;">Borrower &amp; Loan Account</span>
        <strong>${app.customer.fullName}</strong> (PAN: ${app.customer.panNumber})<br/>
        <span style="font-family:monospace;font-size:11px;">A/C: ${accountNo} · App: ${app.id}</span>
      </div>
      <div>
        <span style="color:#64748b;display:block;">Gateway &amp; Timestamp</span>
        <strong>${repay.gateway} · ${repay.paymentMethod}</strong><br/>
        <span style="font-size:11px;">Paid On: ${formatDate(repay.paidAt)}${repay.payerUpi ? ` · VPA: ${repay.payerUpi}` : ''}</span>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Receipt Particulars</th>
          <th style="text-align:right;">Amount (INR)</th>
        </tr>
      </thead>
      <tbody>
        <tr><td>Repayment Category</td><td style="text-align:right;font-weight:700;">${installmentLabel}</td></tr>
        <tr><td>Principal Adjusted</td><td style="text-align:right;font-family:monospace;color:#047857;font-weight:700;">${formatINR(principalPortion)}</td></tr>
        <tr><td>Interest Component Adjusted</td><td style="text-align:right;font-family:monospace;color:#b45309;">${formatINR(interestPortion)}</td></tr>
        <tr><td>GST / Foreclosure Surcharge (${shouldShowRbi(cms) ? 'RBI Zero Penalty' : 'Zero Penalty'})</td><td style="text-align:right;font-family:monospace;">₹0</td></tr>
        <tr style="background:#ecfdf5;"><td style="font-weight:900;color:#065f46;">Total Amount Received &amp; Settled</td><td style="text-align:right;font-family:monospace;font-weight:900;font-size:15px;color:#065f46;">${formatINR(repay.amountInr)}</td></tr>
      </tbody>
    </table>

    <div style="margin-top:16px;padding:10px 12px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:11px;color:#78350f;">
      <strong>HMAC Webhook Verification:</strong> ${repay.signatureVerified ? 'Cryptographically verified via server payment webhook.' : 'Recorded in portal ledger.'} ${repay.webhookEventId ? `Event ID: ${repay.webhookEventId}` : ''}
    </div>

    <div style="margin-top:20px;font-size:11px;color:#475569;display:flex;justify-content:space-between;">
      <span>GRO Desk: ${cms.groName} (${cms.groEmail})</span>
      <span style="font-family:monospace;">Document Checksum: ${checksum}</span>
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Udaan_Payment_Receipt_${repay.utr}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadLoanClosureNocPdf(
  app: LoanApplication,
  cms: WebsiteCmsConfig,
  totalPaidInr: number,
  lastUtr: string
): void {
  const partnerMeta = getPartnerBrandMeta(app.assignedPartner);
  const checksum = buildVerificationChecksum(app);
  const accountNo = deriveLoanAccountId(app);
  const kfs = computeKfsAndSchedule(app, cms);
  const nocRef = `NOC/${app.id.replace(/[^A-Z0-9]/gi, '')}/${new Date().getFullYear()}`;
  const todayStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Loan Closure NOC - ${accountNo}</title>
  <style>
    @page { size: A4 portrait; margin: 16mm; }
    body { margin:0; padding:24px; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; color:#0f172a; background:#f1f5f9; }
    .sheet { max-width:740px; margin:0 auto; background:#fff; border:2px solid #0f172a; border-radius:12px; padding:36px; }
    .print-bar { max-width:740px; margin:0 auto 14px auto; background:#0f172a; color:#fff; padding:10px 16px; border-radius:10px; display:flex; justify-content:space-between; align-items:center; font-size:13px; }
    .btn { background:#fbbf24; color:#0f172a; border:none; padding:7px 14px; font-weight:800; border-radius:8px; cursor:pointer; }
    @media print { body{background:#fff;padding:0;} .print-bar{display:none!important;} }
  </style>
</head>
<body>
  <div class="print-bar">
    <span><strong>${cms.companyLegalName}</strong> · Official No Objection &amp; Loan Closure Certificate (NOC)</span>
    <button class="btn" onclick="window.print()">Print / Save NOC PDF</button>
  </div>
  <div class="sheet">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:16px;">
      <div>
        <div style="font-size:20px;font-weight:900;color:${partnerMeta.accentHex};">${partnerMeta.name.toUpperCase()}</div>
        <div style="font-size:11px;color:#475569;margin-top:2px;">Facilitated by ${cms.companyLegalName} (CIN: ${cms.cinNumber} · DSA: ${cms.dsaCode})</div>
      </div>
      <div style="text-align:right;font-size:11px;">
        <div style="padding:4px 10px;border-radius:6px;background:#ecfdf5;color:#065f46;font-weight:900;border:1px solid #34d399;">ZERO BALANCE · LOAN CLOSED</div>
        <div style="margin-top:6px;">NOC Ref: <strong style="font-family:monospace;">${nocRef}</strong></div>
        <div>Date: <strong>${todayStr}</strong></div>
      </div>
    </div>

    <h1 style="text-align:center;font-size:17px;font-weight:900;text-transform:uppercase;letter-spacing:0.8px;margin:24px 0 18px 0;">
      NO OBJECTION CERTIFICATE (NOC) &amp; FULL CLOSURE LETTER
    </h1>

    <p style="font-size:13px;line-height:1.7;color:#1e293b;">
      To Whomsoever It May Concern,<br/><br/>
      This is to officially certify that the <strong>${app.loanRequest.loanType}</strong> facility sanctioned to <strong>${app.customer.fullName}</strong> (PAN: <strong style="font-family:monospace;">${app.customer.panNumber}</strong>, Mobile: <strong>+91 ${app.customer.mobile}</strong>) under Loan Account Number <strong style="font-family:monospace;">${accountNo}</strong> (Application Ref: <strong style="font-family:monospace;">${app.id}</strong>) has been <strong>repaid in full with zero outstanding balance</strong>.
    </p>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:20px 0;background:#f8fafc;padding:16px;border:1px solid #cbd5e1;border-radius:10px;font-size:12px;">
      <div><span style="color:#64748b;display:block;">Sanctioned Principal</span><strong style="font-family:monospace;font-size:14px;">${formatINR(kfs.principal)}</strong></div>
      <div><span style="color:#64748b;display:block;">Total Verified Repaid</span><strong style="font-family:monospace;font-size:14px;color:#047857;">${formatINR(Math.max(totalPaidInr, kfs.principal))}</strong></div>
      <div><span style="color:#64748b;display:block;">Final Settlement UTR</span><strong style="font-family:monospace;">${lastUtr || 'SETTLED-IN-FULL'}</strong></div>
      <div><span style="color:#64748b;display:block;">Pending Dues / Overdue</span><strong style="font-family:monospace;color:#047857;">₹0 (NIL)</strong></div>
    </div>

    <p style="font-size:12px;line-height:1.65;color:#334155;">
      <strong>Lien &amp; Hypothecation Release:</strong> ${partnerMeta.name} and ${cms.companyLegalName} confirm there are no pending EMIs, penal charges, or claims against the borrower under this loan account. The NPCI NACH / UPI AutoPay mandate standing instruction for this loan stands cancelled/released, and closure status is scheduled for reporting to Credit Bureaus (CIBIL / Experian / Equifax) in the next reporting cycle.
    </p>

    <div style="margin-top:28px;padding-top:16px;border-top:1px dashed #cbd5e1;display:flex;justify-content:space-between;align-items:flex-end;font-size:11px;color:#475569;">
      <div>
        <strong style="color:#0f172a;display:block;font-size:12px;">Authorized Signatory</strong>
        Operations &amp; Loan Closure Desk<br/>
        ${cms.companyLegalName}
      </div>
      <div style="text-align:right;font-family:monospace;">
        Verification Checksum: <strong>${checksum}</strong><br/>
        Grievance Desk: ${cms.groEmail}
      </div>
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Loan_Closure_NOC_${app.id}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}


