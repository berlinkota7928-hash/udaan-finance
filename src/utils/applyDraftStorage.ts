import { LendingPartnerName, LoanType } from '../types/loan';

const DRAFT_KEY = 'udaan_apply_modal_draft_v1';
const DRAFT_TTL_MS = 25 * 60 * 1000; // 25 minutes recovery window

export interface ApplyAttachedFileMeta {
  fileName: string;
  fileSize: string;
  attached: boolean;
  userUploaded?: boolean;
  fileDataUrl?: string;
  mimeType?: string;
}

export interface ApplyModalDraft {
  isOpen: boolean;
  applyMode?: 'quick' | 'full';
  step: number;
  loanType: LoanType;
  amount: number;
  tenure: number;
  purpose: string;
  preferredPartner: LendingPartnerName | 'Best Match';
  fullName: string;
  mobile: string;
  email: string;
  city: string;
  state: string;
  area: string;
  pincode: string;
  panNumber: string;
  aadhaarLast4: string;
  dob: string;
  gender: 'Male' | 'Female' | 'Other';
  residenceType: 'Owned' | 'Rented' | 'Company Provided';
  selfiePreviewUrl: string | null;
  selfieFileName: string;
  selfieSizeLabel: string;
  selfieVerifyRef: string | null;
  bankAccountNumber: string;
  confirmBankAccountNumber: string;
  ifscCode: string;
  bankName: string;
  bankAccountType: 'Savings Account' | 'Current Account' | 'Salary Account';
  pennyDropVerified: boolean;
  pennyDropRef: string | null;
  pennyDropStatusText: string | null;
  employmentType: 'Salaried' | 'Self Employed Professional' | 'Business Owner / MSME';
  employerName: string;
  monthlyIncome: number;
  existingEmis: number;
  cibilScore: number;
  noSpamConsent: boolean;
  docAttachments: Record<string, ApplyAttachedFileMeta>;
  savedAt: number;
}

export function saveApplyModalDraft(draft: Omit<ApplyModalDraft, 'savedAt'>): void {
  const safeSelfie =
    draft.selfiePreviewUrl && draft.selfiePreviewUrl.length <= 160_000
      ? draft.selfiePreviewUrl
      : null;

  const lightweightDocs: Record<string, ApplyAttachedFileMeta> = {};
  Object.entries(draft.docAttachments || {}).forEach(([k, v]) => {
    lightweightDocs[k] = {
      fileName: v.fileName,
      fileSize: v.fileSize,
      attached: v.attached,
      userUploaded: v.userUploaded,
      ...(v.mimeType ? { mimeType: v.mimeType } : {}),
    };
  });

  const payload: ApplyModalDraft = {
    ...draft,
    selfiePreviewUrl: safeSelfie,
    docAttachments: lightweightDocs,
    savedAt: Date.now(),
  };

  const serialized = JSON.stringify(payload);
  try {
    sessionStorage.setItem(DRAFT_KEY, serialized);
  } catch {
    // ignore storage quota errors
  }
  try {
    // Keep a short-lived fallback in localStorage in case Android OS kills Chrome tab & wipes sessionStorage during Camera/Picker switch
    localStorage.setItem(DRAFT_KEY, serialized);
  } catch {
    // ignore storage quota errors
  }
}

export function loadApplyModalDraft(): ApplyModalDraft | null {
  const tryParse = (raw: string | null): ApplyModalDraft | null => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as ApplyModalDraft;
      if (!parsed || typeof parsed !== 'object' || !parsed.isOpen) return null;
      if (!parsed.savedAt || Date.now() - parsed.savedAt > DRAFT_TTL_MS) {
        clearApplyModalDraft();
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  };

  try {
    const fromSession = tryParse(sessionStorage.getItem(DRAFT_KEY));
    if (fromSession) return fromSession;
  } catch {
    // ignore
  }
  try {
    return tryParse(localStorage.getItem(DRAFT_KEY));
  } catch {
    return null;
  }
}

export function clearApplyModalDraft(): void {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
}
