import {
  LoanApplication,
  PendingIssueCategory,
  PendingIssuePriority,
  RegisteredClient,
} from '../types/loan';

export interface IssueCategoryMeta {
  label: string;
  shortLabel: string;
  badgeClass: string;
}

export const ISSUE_CATEGORY_META: Record<PendingIssueCategory, IssueCategoryMeta> = {
  kyc_document: {
    label: 'KYC / Document Photo Issue',
    shortLabel: 'KYC Doc',
    badgeClass: 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-700',
  },
  name_mismatch: {
    label: 'PAN / Bank Name Mismatch',
    shortLabel: 'Name Mismatch',
    badgeClass: 'bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border-rose-300 dark:border-rose-700',
  },
  bank_statement: {
    label: 'Bank Statement / Income Proof',
    shortLabel: 'Bank Statement',
    badgeClass: 'bg-sky-100 dark:bg-sky-950/60 text-sky-900 dark:text-sky-200 border-sky-300 dark:border-sky-700',
  },
  payment_utr: {
    label: '₹999 Deposit / UTR Verification',
    shortLabel: 'UTR / Payment',
    badgeClass: 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200 border-indigo-300 dark:border-indigo-700',
  },
  enach_mandate: {
    label: 'e-NACH / AutoPay Pending or Failed',
    shortLabel: 'e-NACH',
    badgeClass: 'bg-purple-100 dark:bg-purple-950/60 text-purple-900 dark:text-purple-200 border-purple-300 dark:border-purple-700',
  },
  location_device: {
    label: 'Location / Device Security Hold',
    shortLabel: 'Security Check',
    badgeClass: 'bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border-rose-300 dark:border-rose-700',
  },
  cibil_partner: {
    label: 'Lender / CIBIL Verification Hold',
    shortLabel: 'Lender Hold',
    badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-600',
  },
  other: {
    label: 'Other Manual Verification',
    shortLabel: 'Other Hold',
    badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-600',
  },
};

export interface IssuePreset {
  id: string;
  category: PendingIssueCategory;
  priority: PendingIssuePriority;
  chipLabel: string;
  title: string;
  reason: string;
  requiredAction: string;
}

export const ISSUE_PRESETS: IssuePreset[] = [
  {
    id: 'aadhaar_blur',
    category: 'kyc_document',
    priority: 'critical',
    chipLabel: 'Aadhaar/PAN Blur',
    title: 'Aadhaar / PAN Photo Unclear or Cropped',
    reason: 'Uploaded ID card photo me text ya corner saaf nahi dikh raha, isliye verification ruka hai.',
    requiredAction: 'Neeche saaf, full-frame photo (bina flash/glare) upload karke Submit karein.',
  },
  {
    id: 'name_mismatch',
    category: 'name_mismatch',
    priority: 'critical',
    chipLabel: 'Name Mismatch',
    title: 'PAN Name aur Bank Account Name Match Nahi Hua',
    reason: 'Aapke PAN card aur target bank account holder ke naam me difference mila hai, isliye bank transfer ruka hai.',
    requiredAction: 'Apni bank passbook front page ya cancelled cheque ki photo upload karein jisme exact naam dikhe.',
  },
  {
    id: 'bank_stmt',
    category: 'bank_statement',
    priority: 'normal',
    chipLabel: 'Bank Statement',
    title: '6 Months Bank Statement Missing / Password Locked',
    reason: 'Salary/income verification ke liye unlocked latest 6-month bank statement zaroori hai.',
    requiredAction: 'Unlocked PDF ya clear salary credit page photo upload karein (ya password note me likhein).',
  },
  {
    id: 'utr_unclear',
    category: 'payment_utr',
    priority: 'critical',
    chipLabel: 'UTR / Receipt Issue',
    title: '₹999 Deposit Screenshot / UTR Match Nahi Hua',
    reason: 'Payment screenshot me 12-digit UTR ya status clear nahi hai, isliye fee verify nahi ho pa rahi.',
    requiredAction: 'Clear UPI payment success screenshot upload karein aur note me 12-digit UTR number likhein.',
  },
  {
    id: 'enach_fail',
    category: 'enach_mandate',
    priority: 'critical',
    chipLabel: 'e-NACH Failed',
    title: 'e-NACH / AutoPay Verification Incomplete',
    reason: 'Bank mandate (AutoPay) authorize nahi hua ya bounce ho gaya hai, isliye loan disbursal hold par hai.',
    requiredAction: 'UPI AutoPay / e-NACH complete karke success screen ka screenshot upload karein.',
  },
  {
    id: 'location_hold',
    category: 'location_device',
    priority: 'critical',
    chipLabel: 'Location / Device',
    title: 'Security Hold: Live Location / Device Verification',
    reason: 'Different city ya shared device login detect hua hai. Safety ke liye manual confirmation zaroori hai.',
    requiredAction: 'Apna current city aur ek line me confirmation likhein (ya live selfie / address proof upload karein).',
  },
  {
    id: 'kfs_pending',
    category: 'cibil_partner',
    priority: 'normal',
    chipLabel: 'KFS / Sign Pending',
    title: 'Final KFS Acceptance / Agreement Sign Pending',
    reason: 'Loan agreement / Key Fact Statement (KFS) sign na hone ki wajah se bank release ruka hua hai.',
    requiredAction: 'Disbursal Desk me KFS accept karein aur neeche "Done" reply submit karein.',
  },
  {
    id: 'selfie_blur',
    category: 'kyc_document',
    priority: 'normal',
    chipLabel: 'Selfie Retake',
    title: 'Live Selfie Dark / Face Not Clear',
    reason: 'Liveness check me face clear match nahi hua (lighting kam thi ya mask/cap thi).',
    requiredAction: 'Achi roshni me bina chashme/cap ke seedhi clear selfie upload karein.',
  },
];

export interface AutoDetectedBlocker {
  id: string;
  category: PendingIssueCategory;
  priority: PendingIssuePriority;
  title: string;
  reason: string;
  requiredAction: string;
}

export function detectAutoLoanBlockers(
  app: LoanApplication,
  client?: RegisteredClient
): AutoDetectedBlocker[] {
  const found: AutoDetectedBlocker[] = [];
  if (app.status === 'disbursed' || app.status === 'rejected') return found;

  const dc = app.disbursalChecklist;
  const reuploadDocs = (app.documents || []).filter((d) => d.status === 'Re-upload Requested');
  const missingDocs = (app.documents || []).filter((d) => d.status === 'Not Uploaded');

  if (reuploadDocs.length > 0) {
    found.push({
      id: 'auto-reupload',
      category: 'kyc_document',
      priority: 'critical',
      title: `Re-upload Required: ${reuploadDocs.map((d) => d.name).slice(0, 2).join(', ')}`,
      reason: `${reuploadDocs.length} document(s) re-upload ke liye marked hain (${reuploadDocs.map((d) => d.name).join(', ')}).`,
      requiredAction: 'Saaf aur readable photo/PDF upload karke Submit Fix dabayein.',
    });
  } else if (missingDocs.length > 0) {
    found.push({
      id: 'auto-missing-docs',
      category: 'kyc_document',
      priority: 'normal',
      title: `Missing Documents (${missingDocs.length} Pending)`,
      reason: `Ye documents abhi upload nahi hue hain: ${missingDocs.map((d) => d.name).slice(0, 3).join(', ')}.`,
      requiredAction: 'Baaki documents upload karke yahan confirm reply submit karein.',
    });
  }

  if (dc?.docFeeEnabledByAdmin && dc.docFeeStatus === 'Pending Payment') {
    found.push({
      id: 'auto-fee-due',
      category: 'payment_utr',
      priority: 'normal',
      title: `₹${dc.docFeeAmount || 999} Refundable Deposit Payment Pending`,
      reason: 'Deposit fee abhi pay nahi hui hai, isliye final execution hold par hai.',
      requiredAction: `₹${dc.docFeeAmount || 999} official QR par pay karke receipt screenshot upload karein.`,
    });
  } else if (dc?.docFeeStatus === 'Under Verification') {
    found.push({
      id: 'auto-fee-verify',
      category: 'payment_utr',
      priority: 'normal',
      title: `₹${dc.docFeeAmount || 999} Deposit UTR Under Verification`,
      reason: 'Payment screenshot review me hai; UTR match hone ke baad step green ho jayega.',
      requiredAction: 'Agar UTR unclear ho to clear payment success screenshot yahan upload karein.',
    });
  }

  if (app.status === 'approved' && !dc?.sanctionAcceptedAt) {
    found.push({
      id: 'auto-kfs',
      category: 'cibil_partner',
      priority: 'normal',
      title: 'Final KFS e-Sign Pending',
      reason: 'Sanction ke baad Key Fact Statement (KFS) sign nahi hua hai.',
      requiredAction: 'Loan Vault / Disbursal Desk me KFS accept & sign karein.',
    });
  }

  if (app.status === 'approved' && !dc?.pennyDropVerified) {
    found.push({
      id: 'auto-bank',
      category: 'name_mismatch',
      priority: 'normal',
      title: 'Target Bank Account Verification Pending',
      reason: 'Loan amount kis bank account me transfer hoga uska penny-drop/confirmation baaki hai.',
      requiredAction: 'Apna valid bank account details submit karein (PAN name se match hona chahiye).',
    });
  }

  if (dc?.eMandateStatus === 'Bounced') {
    found.push({
      id: 'auto-nach-bounced',
      category: 'enach_mandate',
      priority: 'critical',
      title: 'e-NACH / AutoPay Mandate Bounced',
      reason: dc.eMandateBounceReason
        ? `AutoPay fail reason: ${dc.eMandateBounceReason}`
        : 'Bank AutoPay mandate reject/bounce ho gaya hai.',
      requiredAction: 'Dobara UPI AutoPay / e-NACH setup karke success screenshot upload karein.',
    });
  } else if (app.status === 'approved' && (!dc?.eMandateStatus || dc.eMandateStatus === 'Not Started')) {
    found.push({
      id: 'auto-nach-pending',
      category: 'enach_mandate',
      priority: 'normal',
      title: 'NPCI e-NACH / AutoPay Not Started',
      reason: 'EMI auto-debit mandate abhi start nahi hua hai.',
      requiredAction: 'Disbursal Desk me e-NACH step complete karke screenshot submit karein.',
    });
  }

  if (client?.selfieStatus === 'Re-upload Requested') {
    found.push({
      id: 'auto-selfie',
      category: 'kyc_document',
      priority: 'critical',
      title: 'Live Selfie Re-upload Required',
      reason: 'Admin ne clear selfie dobara lene ke liye mark kiya hai.',
      requiredAction: 'Achi lighting me clear selfie upload karke Submit karein.',
    });
  }

  if (client?.bankStatementStatus === 'Re-upload Requested') {
    found.push({
      id: 'auto-bank-stmt',
      category: 'bank_statement',
      priority: 'critical',
      title: 'Bank Statement Re-upload Required',
      reason: 'Pichhla bank statement unclear/incomplete ya password protected tha.',
      requiredAction: 'Unlocked latest 6-month bank statement upload karein.',
    });
  }

  return found;
}

export function isPendingIssueVisibleToClient(app?: LoanApplication | null): boolean {
  const issue = app?.disbursalChecklist?.pendingIssueFix;
  return Boolean(issue && issue.active && issue.status !== 'resolved');
}

export function getFirstAppWithActiveIssue(apps: LoanApplication[]): LoanApplication | undefined {
  const critical = apps.find(
    (a) =>
      isPendingIssueVisibleToClient(a) &&
      a.disbursalChecklist?.pendingIssueFix?.priority === 'critical'
  );
  if (critical) return critical;
  return apps.find((a) => isPendingIssueVisibleToClient(a));
}

export async function compressIssueImageFile(
  file: File,
  maxWidth = 860,
  quality = 0.72
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!file.type.startsWith('image/')) {
        reject(new Error('Please upload an image file (JPG, PNG, or WebP).'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}
