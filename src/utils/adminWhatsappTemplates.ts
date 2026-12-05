import { formatINR } from './formatters';
import { normalizeIndianWhatsAppNumber } from './whatsappHelper';
import { getShareableAppUrl } from './usePWAInstall';

export type AdminWhatsAppTemplateId =
  | 'request_docs'
  | 'pre_approved'
  | 'sanction_999'
  | 'callback_followup'
  | 'status_update';

export interface AdminWhatsAppTemplateOption {
  id: AdminWhatsAppTemplateId;
  label: string;
  shortLabel: string;
  description: string;
}

export const ADMIN_WHATSAPP_TEMPLATES: AdminWhatsAppTemplateOption[] = [
  {
    id: 'request_docs',
    label: 'Request Aadhaar / PAN / Docs',
    shortLabel: '🪪 Ask Docs',
    description: 'Ask client to upload clear Aadhaar, PAN, Selfie or Bank Statement',
  },
  {
    id: 'pre_approved',
    label: 'Pre-Approved Offer Ready',
    shortLabel: '✨ Offer Ready',
    description: 'Pitch pre-approved loan limit & fast RBI-partner review',
  },
  {
    id: 'sanction_999',
    label: 'Sanction / ₹999 Doc Fee Ready',
    shortLabel: '🎉 Sanction / ₹999',
    description: 'Notify client that Sanction & ₹999 QR Documentation step is ready',
  },
  {
    id: 'callback_followup',
    label: 'Callback / Follow-Up Reminder',
    shortLabel: '📞 Callback',
    description: 'Confirm callback schedule with Relationship Manager Shivam Singh Rajput',
  },
  {
    id: 'status_update',
    label: 'Live File Status Update',
    shortLabel: '📊 Status Update',
    description: 'Share live stage update & tracking link',
  },
];

export function buildAdminWhatsAppTemplateMessage(params: {
  templateId: AdminWhatsAppTemplateId;
  clientName: string;
  amount?: number;
  fileId?: string;
  partner?: string;
  statusLabel?: string;
}): string {
  const firstName = (params.clientName || 'Borrower').trim().split(/\s+/)[0] || 'Borrower';
  const trackUrl = params.fileId
    ? getShareableAppUrl({ track: params.fileId })
    : getShareableAppUrl();
  const amtText = params.amount ? formatINR(params.amount) : 'your requested amount';
  const partnerText =
    params.partner && params.partner !== 'Unassigned' ? params.partner : 'our RBI-licensed NBFC/Bank partner';
  const refLine = params.fileId ? `File ID: *${params.fileId}*` : 'Agency Code: *UF-901*';
  const signature = `\n— *Shivam Singh Rajput*\nRelationship Manager · Udaan Finance Credit Desk\n📞 +91 89576 64968 | Creditdesk@udaanloan.in`;

  switch (params.templateId) {
    case 'request_docs':
      return [
        `Namaste ${firstName} ji,`,
        `Your loan application (${refLine}) for *${amtText}* is ready for credit verification.`,
        ``,
        `Please open your direct link below (bina login ke 1-tap upload) & upload clear photos of:`,
        `• *Aadhaar Card (Front & Back)*`,
        `• *PAN Card Copy*`,
        `• *Live Selfie & 6M Bank Statement PDF*`,
        ``,
        `Direct Upload & Live Status Link: ${trackUrl}`,
        `*(Zero advance cash charge — 100% digital KYC)*`,
        signature,
      ].join('\n');

    case 'pre_approved':
      return [
        `Namaste ${firstName} ji,`,
        `Good news from *Udaan Finance Credit Desk*!`,
        `Your profile is eligible for a *Pre-Approved Loan Limit up to ${amtText}* via *${partnerText}*.`,
        ``,
        `Complete your quick application / KYC in 2 minutes to lock your lowest ROI today:`,
        trackUrl,
        signature,
      ].join('\n');

    case 'sanction_999':
      return [
        `Congratulations ${firstName} ji! 🎉`,
        `Your loan file (*${params.fileId || 'UF-SANCTION'}*) for *${amtText}* with *${partnerText}* is *SANCTIONED*!`,
        ``,
        `Your *₹999 Stamp & Documentation QR* & *KFS e-Sign* steps are now unlocked in your portal. Complete them to move to final Bank Penny-Drop & Disbursal:`,
        trackUrl,
        signature,
      ].join('\n');

    case 'callback_followup':
      return [
        `Namaste ${firstName} ji,`,
        `This is *Shivam Singh Rajput* (Relationship Manager, Udaan Finance) following up on your loan inquiry (${refLine}).`,
        ``,
        `Reply here with a convenient time to speak, or call me directly on *+91 89576 64968* so we can finalize your ${amtText} loan with ${partnerText}.`,
        signature,
      ].join('\n');

    case 'status_update':
    default:
      return [
        `Namaste ${firstName} ji, live update on ${refLine}:`,
        `• Amount: *${amtText}*`,
        `• Partner Desk: *${partnerText}*`,
        `• Current Stage: *${params.statusLabel || 'Under Credit Review'}*`,
        ``,
        `Check live status & download official documents here: ${trackUrl}`,
        signature,
      ].join('\n');
  }
}

export function buildAdminWhatsAppTemplateHref(params: {
  templateId: AdminWhatsAppTemplateId;
  phone: string;
  clientName: string;
  amount?: number;
  fileId?: string;
  partner?: string;
  statusLabel?: string;
}): string {
  const waPhone = normalizeIndianWhatsAppNumber(params.phone);
  const text = buildAdminWhatsAppTemplateMessage(params);
  return `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(text)}`;
}
