import {
  DocumentItem,
  LoanApplication,
  RegisteredClient,
} from '../types/loan';
import { prepareDocumentPreviewDataUrl } from './imageCompress';
import { updateApplication, updateRegisteredClient } from './storage';

export type StandardAdminDocSlotKey =
  | 'pan'
  | 'aadhaar_front'
  | 'aadhaar_back'
  | 'bank_statement'
  | 'live_selfie'
  | 'salary_itr'
  | 'custom';

export interface AdminDocSlotDefinition {
  slotKey: StandardAdminDocSlotKey;
  label: string;
  hindiHint: string;
  docName: string;
  category: DocumentItem['category'];
  accept: string;
}

export const ADMIN_STANDARD_DOC_SLOTS: AdminDocSlotDefinition[] = [
  {
    slotKey: 'pan',
    label: 'PAN Card',
    hindiHint: 'पैन कार्ड की फ़ोटो',
    docName: 'PAN Card Copy',
    category: 'Identity Proof',
    accept: 'image/*,.pdf',
  },
  {
    slotKey: 'aadhaar_front',
    label: 'Aadhaar Front',
    hindiHint: 'आधार आगे की फ़ोटो',
    docName: 'Aadhaar Card (Front Side)',
    category: 'Identity Proof',
    accept: 'image/*,.pdf',
  },
  {
    slotKey: 'aadhaar_back',
    label: 'Aadhaar Back',
    hindiHint: 'आधार पीछे की फ़ोटो',
    docName: 'Aadhaar Card (Back Side)',
    category: 'Identity Proof',
    accept: 'image/*,.pdf',
  },
  {
    slotKey: 'live_selfie',
    label: 'Live Selfie',
    hindiHint: 'चेहरा सेल्फी फ़ोटो',
    docName: 'Live Selfie / Face Liveness KYC',
    category: 'Identity Proof',
    accept: 'image/*',
  },
  {
    slotKey: 'bank_statement',
    label: 'Bank Statement',
    hindiHint: 'बैंक स्टेटमेंट PDF/फोटो',
    docName: '6 Months Bank Account Statement',
    category: 'Banking',
    accept: 'application/pdf,image/*',
  },
  {
    slotKey: 'salary_itr',
    label: 'Salary / ITR',
    hindiHint: 'सैलरी स्लिप / ITR',
    docName: 'Income Proof (Salary Slips / ITR)',
    category: 'Income Proof',
    accept: 'image/*,.pdf',
  },
];

export function formatReadableFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '1 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function detectDocSlotKey(docName: string, category?: string): StandardAdminDocSlotKey {
  const n = (docName || '').toLowerCase();
  if (/aadhaar.*back|back.*aadhaar/.test(n)) return 'aadhaar_back';
  if (/aadhaar.*front|front.*aadhaar/.test(n) || (/aadhaar|uid/.test(n) && !/back/.test(n))) {
    return 'aadhaar_front';
  }
  if (/\bpan\b/.test(n)) return 'pan';
  if (/selfie|liveness|face/.test(n)) return 'live_selfie';
  if (category === 'Banking' || /bank statement|passbook|statement/.test(n)) return 'bank_statement';
  if (category === 'Income Proof' || /salary|itr|gst|business/.test(n)) return 'salary_itr';
  return 'custom';
}

export function matchDocumentBySlotOrName(
  doc: Pick<DocumentItem, 'id' | 'name' | 'category'>,
  targetName: string,
  existingDocId?: string
): boolean {
  if (existingDocId && doc.id === existingDocId) return true;
  if (doc.name.trim().toLowerCase() === targetName.trim().toLowerCase()) return true;
  const docSlot = detectDocSlotKey(doc.name, doc.category);
  const targetSlot = detectDocSlotKey(targetName);
  if (docSlot !== 'custom' && targetSlot !== 'custom') {
    return docSlot === targetSlot;
  }
  return false;
}

/**
 * Uploads or replaces a KYC/Loan document as Admin and syncs across BOTH
 * RegisteredClient (`kycDocuments`, `kycSelfieDataUrl`, `bankStatement*`) AND
 * linked LoanApplication (`documents` + client-visible timeline event).
 */
export async function adminUploadClientDocument(params: {
  file: File;
  docName: string;
  category: DocumentItem['category'];
  markVerified?: boolean;
  reviewNote?: string;
  existingDocId?: string;
  client?: RegisteredClient;
  targetApp?: LoanApplication;
  linkedApps?: LoanApplication[];
}): Promise<{
  savedDoc: DocumentItem;
  updatedClient?: RegisteredClient | null;
  updatedApp?: LoanApplication | null;
  skippedReason?: string;
}> {
  const {
    file,
    docName,
    category,
    markVerified = true,
    reviewNote,
    existingDocId,
    client,
    targetApp,
    linkedApps = [],
  } = params;

  const prep = await prepareDocumentPreviewDataUrl(file);
  const nowIso = new Date().toISOString();
  const cleanName = docName.trim() || file.name;
  const sizeLabel = formatReadableFileSize(file.size);
  const status: DocumentItem['status'] = markVerified ? 'Verified' : 'Pending Review';
  const note =
    reviewNote?.trim() ||
    prep.skippedReason ||
    (markVerified
      ? 'Uploaded & Verified directly by Admin Desk'
      : 'Uploaded by Admin Desk (Pending Review)');

  const savedDoc: DocumentItem = {
    id: existingDocId || `DOC-ADM-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`,
    name: cleanName,
    category,
    fileName: file.name,
    fileSize: sizeLabel,
    uploadedAt: nowIso,
    status,
    reviewNote: note,
    ...(prep.fileDataUrl ? { fileDataUrl: prep.fileDataUrl } : {}),
    ...(prep.mimeType ? { mimeType: prep.mimeType } : {}),
  };

  const slotKey = detectDocSlotKey(cleanName, category);

  let updatedClient: RegisteredClient | null | undefined;
  if (client) {
    const prevDocs = client.kycDocuments || [];
    const matchIndex = prevDocs.findIndex((d) =>
      matchDocumentBySlotOrName(d, cleanName, existingDocId)
    );
    const nextKycDocs =
      matchIndex >= 0
        ? prevDocs.map((d, idx) => (idx === matchIndex ? { ...savedDoc, id: d.id } : d))
        : [savedDoc, ...prevDocs];

    const clientPatch: Partial<RegisteredClient> = {
      kycDocuments: nextKycDocs,
      adminNote: `Admin uploaded ${cleanName} (${file.name}).`,
    };

    if (slotKey === 'live_selfie') {
      if (prep.fileDataUrl) {
        clientPatch.kycSelfieDataUrl = prep.fileDataUrl;
      }
      clientPatch.kycSelfieCapturedAt = nowIso;
      clientPatch.selfieStatus = markVerified ? 'Verified' : 'Pending Review';
    } else if (slotKey === 'bank_statement') {
      clientPatch.bankStatementFileName = file.name;
      clientPatch.bankStatementFileSize = sizeLabel;
      clientPatch.bankStatementUploadedAt = nowIso;
      clientPatch.bankStatementMimeType = prep.mimeType || file.type || 'application/pdf';
      clientPatch.bankStatementStatus = markVerified ? 'Verified' : 'Pending Review';
      if (prep.fileDataUrl) {
        clientPatch.bankStatementFileDataUrl = prep.fileDataUrl;
      }
    }

    updatedClient = updateRegisteredClient(client.id, clientPatch);
  }

  const appsToUpdate: LoanApplication[] = [];
  if (targetApp) appsToUpdate.push(targetApp);
  for (const app of linkedApps) {
    if (!appsToUpdate.some((a) => a.id === app.id)) {
      appsToUpdate.push(app);
    }
  }

  let updatedApp: LoanApplication | null | undefined;
  // Sync onto primary targetApp (or latest app if none specifically selected)
  const primaryApp = appsToUpdate[0];
  if (primaryApp) {
    const prevAppDocs = primaryApp.documents || [];
    const matchIndex = prevAppDocs.findIndex((d) =>
      matchDocumentBySlotOrName(d, cleanName, existingDocId)
    );
    const nextAppDocs =
      matchIndex >= 0
        ? prevAppDocs.map((d, idx) => (idx === matchIndex ? { ...savedDoc, id: d.id } : d))
        : [savedDoc, ...prevAppDocs];

    const tlEvent = {
      id: `tl-doc-${Date.now().toString().slice(-6)}`,
      timestamp: nowIso,
      title: `Document Updated by Admin: ${cleanName}`,
      description: `${file.name} (${sizeLabel}) attached by Relationship Desk and marked ${status}.`,
      actor: 'Udaan Finance Admin Desk',
      stage: primaryApp.status,
      isClientVisible: true,
    };

    updatedApp = updateApplication(primaryApp.id, {
      documents: nextAppDocs,
      timeline: [tlEvent, ...(primaryApp.timeline || [])],
    });
  }

  return {
    savedDoc,
    updatedClient,
    updatedApp,
    skippedReason: prep.skippedReason,
  };
}
