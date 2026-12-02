import { LoanApplication } from '../types/loan';
import { formatINR, getStatusMeta } from './formatters';
import { getShareableAppUrl } from './usePWAInstall';

export function normalizeIndianWhatsAppNumber(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '919820145990';
  const last10 = digits.length >= 10 ? digits.slice(-10) : digits;
  return `91${last10}`;
}

export function buildClientWhatsAppMessage(
  app: LoanApplication,
  customOverride?: { title?: string; body?: string }
): string {
  const trackUrl = getShareableAppUrl({ track: app.id });
  const statusMeta = getStatusMeta(app.status);
  const firstName = app.customer.fullName.split(' ')[0] || app.customer.fullName;

  if (customOverride && (customOverride.title?.trim() || customOverride.body?.trim())) {
    const lines = [
      `Dear ${firstName},`,
      customOverride.title ? `*${customOverride.title.trim()}*` : '',
      customOverride.body ? customOverride.body.trim() : '',
      ``,
      `File ID: *${app.id}* | Partner: ${app.assignedPartner}`,
      `Track live status & PDFs: ${trackUrl}`,
      `— Udaan Finance Pvt. Ltd. (DSA Code: UF-901 | ₹0 Advance Fee Guarantee)`,
    ].filter(Boolean);
    return lines.join('\n');
  }

  if (app.status === 'approved' && app.sanctionDetails) {
    return [
      `Congratulations ${firstName}!`,
      `Your *${app.loanRequest.loanType}* (File *${app.id}*) has been *OFFICIALLY SANCTIONED* by *${app.assignedPartner}*.`,
      ``,
      `• Sanctioned Amount: *${formatINR(app.sanctionDetails.sanctionedAmount)}*`,
      `• Approved ROI: *${app.sanctionDetails.approvedRoi}% p.a.*`,
      `• Monthly EMI: *${formatINR(app.sanctionDetails.monthlyEmi)}* (${app.sanctionDetails.approvedTenureMonths} mo)`,
      `• Sanction Letter Ref: ${app.sanctionDetails.sanctionLetterNo}`,
      ``,
      `Next Step: Open your link to accept KFS e-Sign, complete ₹1 Penny-Drop & activate e-Mandate for instant bank credit (₹0 advance fee):`,
      trackUrl,
      `— Udaan Finance Pvt. Ltd.`,
    ].join('\n');
  }

  if (app.status === 'disbursed' && app.sanctionDetails) {
    const netDisbursed =
      app.sanctionDetails.disbursedAmount || app.sanctionDetails.sanctionedAmount;
    return [
      `Great News ${firstName}!`,
      `Your *${app.loanRequest.loanType}* (File *${app.id}*) via *${app.assignedPartner}* has been *DISBURSED*.`,
      ``,
      `• Credited Amount: *${formatINR(netDisbursed)}*`,
      `• Bank UTR Reference: *${app.sanctionDetails.disbursementUtr || 'Settled'}*`,
      `• Monthly EMI: *${formatINR(app.sanctionDetails.monthlyEmi)}*`,
      ``,
      `Download your Statement of Account (SOA), RBI KFS & EMI Schedule anytime here:`,
      trackUrl,
      `— Udaan Finance Pvt. Ltd.`,
    ].join('\n');
  }

  if (app.status === 'rejected') {
    const rescuePartner = app.rejectionDetails?.suggestedPartner || 'Si Creva Capital';
    return [
      `Dear ${firstName},`,
      `Update on your *${app.loanRequest.loanType}* (File *${app.id}*):`,
      `${app.rejectionDetails?.rejectedBy || app.assignedPartner} could not approve under current norms (${app.rejectionDetails?.primaryReason || 'Policy cutoff'}).`,
      ``,
      `*Good News:* Zero-CIBIL-impact re-routing is ready via *${rescuePartner}*. Open your tracking link below to request re-submission in 1 click:`,
      trackUrl,
      `— Udaan Finance Pvt. Ltd.`,
    ].join('\n');
  }

  const actionDocs = app.documents.filter((d) => d.status === 'Re-upload Requested');
  const pendingDocsLine =
    actionDocs.length > 0
      ? `• Action Needed: Re-upload *${actionDocs.map((d) => d.name).join(', ')}* to speed up sanction.`
      : `• Stage Progress: ${statusMeta.label} (${statusMeta.hindiLabel})`;

  return [
    `Hello ${firstName}, live update on your Loan Application *${app.id}*:`,
    `• Loan Type: ${app.loanRequest.loanType} (${formatINR(app.loanRequest.requestedAmount)})`,
    `• Current Status: *${statusMeta.label}*`,
    `• Assigned Desk: ${app.assignedPartner}${app.partnerRefNumber ? ` (Ref: ${app.partnerRefNumber})` : ''}`,
    pendingDocsLine,
    ``,
    `Check real-time approval status & download dossier here:`,
    trackUrl,
    `— Udaan Finance Pvt. Ltd. (₹0 Advance Fee Guarantee)`,
  ].join('\n');
}

export function buildClientWhatsAppHref(
  app: LoanApplication,
  customOverride?: { title?: string; body?: string }
): string {
  const waPhone = normalizeIndianWhatsAppNumber(app.customer.mobile);
  const message = buildClientWhatsAppMessage(app, customOverride);
  return `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(message)}`;
}
