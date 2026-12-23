import {
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  where,
  serverTimestamp,
  Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  isAuthorizedAdminEmail,
  OperationType,
  handleFirestoreError,
} from '../firebase';
import {
  AppAdminConfig,
  CallbackRequest,
  ClientNotification,
  CollectionFollowUpLog,
  DocumentItem,
  DuplicateLoanAttempt,
  GrievanceTicket,
  LendingPartnerInfo,
  LoanApplication,
  LoanRepaymentRecord,
  LoginSecurityLog,
  RegisteredClient,
  VerificationRecord,
  WebsiteCmsConfig,
} from '../types/loan';

export interface CloudAuthState {
  ready: boolean;
  user: User | null;
  isAdmin: boolean;
  lastSyncedAt: string | null;
  syncActive: boolean;
}

const initialAuthState: CloudAuthState = {
  ready: false,
  user: null,
  isAdmin: false,
  lastSyncedAt: null,
  syncActive: false,
};

let currentAuthState: CloudAuthState = { ...initialAuthState };

function emitAuthUpdate() {
  window.dispatchEvent(
    new CustomEvent('udaan_cloud_auth_update', { detail: currentAuthState })
  );
}

export function getCloudAuthState(): CloudAuthState {
  return currentAuthState;
}

export function getCurrentOwnerUid(): string | undefined {
  return auth.currentUser?.uid;
}

export function isPlainObject(val: unknown): val is Record<string, unknown> {
  return (
    val !== null &&
    typeof val === 'object' &&
    Object.getPrototypeOf(val) === Object.prototype
  );
}

export function stripUndefinedDeep<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (isPlainObject(input)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return input;
}

export function stripNullAndUndefinedDeep<T>(input: T): T {
  if (Array.isArray(input)) {
    return input
      .filter((item) => item !== undefined && item !== null)
      .map((item) => stripNullAndUndefinedDeep(item)) as unknown as T;
  }
  if (isPlainObject(input)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input)) {
      if (v !== undefined && v !== null) {
        out[k] = stripNullAndUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return input;
}

function sanitizeId(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120) || `DOC-${Date.now()}`;
}

function clampStr(val: string | undefined, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

/* ==================== PUBLIC CONFIG & DOCUMENT VERIFICATION ==================== */

export async function fetchPublicConfigsFromCloud(handlers: {
  onWebsiteCms?: (cfg: WebsiteCmsConfig) => void;
  onAppConfig?: (cfg: AppAdminConfig) => void;
  onPartners?: (partners: LendingPartnerInfo[]) => void;
}): Promise<void> {
  const targets = [
    { id: 'website_cms', key: 'onWebsiteCms' as const },
    { id: 'app_admin', key: 'onAppConfig' as const },
    { id: 'lending_partners', key: 'onPartners' as const },
  ];

  for (const t of targets) {
    const path = `config/${t.id}`;
    try {
      const snap = await getDoc(doc(db, 'config', t.id));
      if (snap.exists()) {
        const data = snap.data();
        if (t.id === 'website_cms' && data?.payload && handlers.onWebsiteCms) {
          handlers.onWebsiteCms(data.payload as WebsiteCmsConfig);
        } else if (t.id === 'app_admin' && data?.payload && handlers.onAppConfig) {
          handlers.onAppConfig(data.payload as AppAdminConfig);
        } else if (
          t.id === 'lending_partners' &&
          data?.payload?.items &&
          handlers.onPartners
        ) {
          handlers.onPartners(data.payload.items as LendingPartnerInfo[]);
        }
      }
    } catch (err) {
      // Allow offline/initial empty reads gracefully without blocking boot unless permission error
      if (err instanceof Error && err.message.toLowerCase().includes('permission')) {
        handleFirestoreError(err, OperationType.GET, path);
      }
    }
  }
}

export async function fetchAppAdminConfigFromCloud(): Promise<AppAdminConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'config', 'app_admin'));
    if (snap.exists() && snap.data()?.payload) {
      return snap.data().payload as AppAdminConfig;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchVerificationRecordFromCloud(
  lookupKey: string
): Promise<VerificationRecord | null> {
  const cleaned = lookupKey.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!cleaned) return null;
  const path = `verification_records/${cleaned}`;
  try {
    const snap = await getDoc(doc(db, 'verification_records', cleaned));
    if (!snap.exists()) return null;
    return snap.data() as VerificationRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
    return null;
  }
}

export async function pushPublicConfigToCloud(
  configType: 'website_cms' | 'app_admin' | 'lending_partners',
  payload: WebsiteCmsConfig | AppAdminConfig | { items: LendingPartnerInfo[] }
): Promise<void> {
  if (!isAuthorizedAdminEmail(auth.currentUser?.email, auth.currentUser?.emailVerified)) {
    return;
  }
  const path = `config/${configType}`;
  try {
    await setDoc(doc(db, 'config', configType), {
      configType,
      payload: stripUndefinedDeep(payload),
      updatedAt: new Date().toISOString().slice(0, 64),
      serverUpdatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function isFirebaseIdentityVerified(user: User | null): boolean {
  return Boolean(user && (user.emailVerified || (user.phoneNumber && user.phoneNumber.length >= 10)));
}

export async function pushVerificationRecordToCloud(record: VerificationRecord): Promise<void> {
  if (!isFirebaseIdentityVerified(auth.currentUser)) return;
  const isAdmin = isAuthorizedAdminEmail(
    auth.currentUser?.email,
    auth.currentUser?.emailVerified
  );
  const keys = Array.from(
    new Set([
      record.applicationId.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
      record.checksum.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
    ])
  ).filter(Boolean);

  for (const docId of keys) {
    const path = `verification_records/${docId}`;
    try {
      const ref = doc(db, 'verification_records', docId);
      if (!isAdmin) {
        const existingSnap = await getDoc(ref);
        if (existingSnap.exists()) continue;
      }
      await setDoc(ref, {
        applicationId: clampStr(record.applicationId, 64),
        checksum: clampStr(record.checksum, 64),
        sanctionLetterNo: clampStr(record.sanctionLetterNo, 80),
        maskedBorrowerName: clampStr(record.maskedBorrowerName, 80),
        partnerName: clampStr(record.partnerName, 80),
        loanType: clampStr(record.loanType, 64),
        sanctionedAmount: Number(record.sanctionedAmount) || 0,
        approvedRoi: Number(record.approvedRoi) || 0,
        tenureMonths: Number(record.tenureMonths) || 0,
        statusLabel: clampStr(record.statusLabel, 64),
        issueDate: clampStr(record.issueDate, 64),
        updatedAt: clampStr(record.updatedAt, 64),
        serverUpdatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }
}

/* ==================== ENTITY SYNC WRITES ==================== */

function isCurrentUserAdmin(): boolean {
  return isAuthorizedAdminEmail(auth.currentUser?.email, auth.currentUser?.emailVerified);
}

async function syncApplicationDocumentsSubcollection(
  appId: string,
  ownerUid: string,
  docs: DocumentItem[],
  legacyParentDocs: DocumentItem[],
  isAdmin: boolean
): Promise<void> {
  for (const docItem of docs.slice(0, 40)) {
    const subDocId = sanitizeId(docItem.id);
    const subPath = `loan_applications/${appId}/documents/${subDocId}`;
    try {
      const subRef = doc(db, 'loan_applications', appId, 'documents', subDocId);
      const subSnap = await getDoc(subRef);
      const parentLocked = legacyParentDocs.some(
        (d) =>
          (d.id === docItem.id ||
            d.name.trim().toLowerCase() === docItem.name.trim().toLowerCase()) &&
          d.status === 'Verified'
      );

      if (!isAdmin) {
        if ((subSnap.exists() && subSnap.data().status === 'Verified') || parentLocked) {
          continue;
        }
      }

      const safeStatus: DocumentItem['status'] = isAdmin
        ? docItem.status
        : docItem.status === 'Not Uploaded'
        ? 'Not Uploaded'
        : 'Pending Review';

      const existingReviewNote =
        subSnap.exists() && typeof subSnap.data().reviewNote === 'string'
          ? clampStr(subSnap.data().reviewNote as string, 500)
          : undefined;

      const existingDataUrl =
        subSnap.exists() && typeof subSnap.data().fileDataUrl === 'string'
          ? (subSnap.data().fileDataUrl as string)
          : undefined;
      const incomingDataUrl =
        typeof docItem.fileDataUrl === 'string' &&
        docItem.fileDataUrl.startsWith('data:') &&
        docItem.fileDataUrl.length <= 445_000
          ? docItem.fileDataUrl
          : undefined;
      const resolvedDataUrl =
        incomingDataUrl ||
        (existingDataUrl && existingDataUrl.length <= 445_000 ? existingDataUrl : undefined);

      const resolvedMimeType = docItem.mimeType
        ? clampStr(docItem.mimeType, 100)
        : subSnap.exists() && typeof subSnap.data().mimeType === 'string'
        ? clampStr(subSnap.data().mimeType as string, 100)
        : undefined;

      const subPayload = stripUndefinedDeep({
        id: subDocId,
        applicationId: appId,
        ownerUid,
        name: clampStr(docItem.name || 'Document', 160),
        category: docItem.category,
        fileName: clampStr(docItem.fileName || 'pending-upload.pdf', 200),
        fileSize: docItem.fileSize ? clampStr(docItem.fileSize, 40) : undefined,
        uploadedAt: clampStr(docItem.uploadedAt || new Date().toISOString(), 64),
        status: safeStatus,
        ...(resolvedDataUrl ? { fileDataUrl: resolvedDataUrl } : {}),
        ...(resolvedMimeType ? { mimeType: resolvedMimeType } : {}),
        reviewNote: isAdmin
          ? docItem.reviewNote
            ? clampStr(docItem.reviewNote, 500)
            : undefined
          : existingReviewNote,
        ...(!subSnap.exists() ? { serverCreatedAt: serverTimestamp() } : {}),
        serverUpdatedAt: serverTimestamp(),
      });

      await setDoc(subRef, subPayload, { merge: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, subPath);
    }
  }
}

export async function syncLoanApplicationToCloud(app: LoanApplication): Promise<void> {
  if (!isFirebaseIdentityVerified(auth.currentUser)) return;
  const currentUid = auth.currentUser!.uid;
  const isAdmin = isCurrentUserAdmin();
  const docId = sanitizeId(app.id);
  const path = `loan_applications/${docId}`;
  try {
    const ref = doc(db, 'loan_applications', docId);
    const existingSnap = await getDoc(ref);

    if (!isAdmin && existingSnap.exists() && existingSnap.data().status === 'disbursed') {
      return;
    }

    const resolvedOwnerUid = existingSnap.exists()
      ? (existingSnap.data().ownerUid as string)
      : app.ownerUid || currentUid;

    const legacyParentDocs = existingSnap.exists() && Array.isArray(existingSnap.data().documents)
      ? (existingSnap.data().documents as DocumentItem[])
      : [];

    const compactDocs = (app.documents || []).slice(0, 40).map((d) => {
      const copy = { ...d };
      delete copy.fileDataUrl;
      delete copy.mimeType;
      return copy;
    });

    const parentDocuments = isAdmin
      ? compactDocs
      : existingSnap.exists()
      ? legacyParentDocs
      : [];

    const payload = stripNullAndUndefinedDeep({
      id: docId,
      ownerUid: resolvedOwnerUid,
      status: app.status,
      assignedPartner: clampStr(app.assignedPartner || 'Unassigned', 80),
      partnerRefNumber: app.partnerRefNumber ? clampStr(app.partnerRefNumber, 80) : undefined,
      partnerDeskNotes: app.partnerDeskNotes ? clampStr(app.partnerDeskNotes, 1000) : undefined,
      customer: app.customer,
      financials: app.financials,
      loanRequest: app.loanRequest,
      sanctionDetails: app.sanctionDetails,
      rejectionDetails: app.rejectionDetails,
      disbursalChecklist: app.disbursalChecklist,
      documents: parentDocuments,
      timeline: (app.timeline || []).slice(0, 100),
      internalNotes: (app.internalNotes || []).slice(0, 50),
      createdAt: existingSnap.exists()
        ? (existingSnap.data().createdAt as string)
        : clampStr(app.createdAt, 64),
      updatedAt: clampStr(app.updatedAt || new Date().toISOString(), 64),
      serverCreatedAt: existingSnap.exists()
        ? existingSnap.data().serverCreatedAt
        : serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });

    await setDoc(ref, payload);
    await syncApplicationDocumentsSubcollection(
      docId,
      resolvedOwnerUid,
      app.documents || [],
      legacyParentDocs,
      isAdmin
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncLoanRepaymentToCloud(repay: LoanRepaymentRecord): Promise<void> {
  if (!isFirebaseIdentityVerified(auth.currentUser)) return;
  const currentUid = auth.currentUser!.uid;
  const appId = sanitizeId(repay.applicationId);
  const repayId = sanitizeId(repay.id);
  const path = `loan_applications/${appId}/repayments/${repayId}`;
  try {
    const parentSnap = await getDoc(doc(db, 'loan_applications', appId));
    const resolvedOwnerUid =
      parentSnap.exists() && typeof parentSnap.data().ownerUid === 'string'
        ? (parentSnap.data().ownerUid as string)
        : repay.ownerUid || currentUid;

    const ref = doc(db, 'loan_applications', appId, 'repayments', repayId);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists() && !isCurrentUserAdmin()) {
      return;
    }

    const payload = stripUndefinedDeep({
      id: repayId,
      applicationId: appId,
      ownerUid: resolvedOwnerUid,
      loanAccountId: clampStr(repay.loanAccountId, 64),
      amountInr: Math.max(1, Math.round(Number(repay.amountInr) || 0)),
      repaymentMode: repay.repaymentMode,
      paymentMethod: repay.paymentMethod,
      gateway: repay.gateway,
      paymentId: clampStr(repay.paymentId, 128),
      utr: clampStr(repay.utr, 80),
      signatureVerified: Boolean(repay.signatureVerified),
      status: repay.status,
      ...(Array.isArray(repay.installmentNumbers) && repay.installmentNumbers.length > 0
        ? {
            installmentNumbers: repay.installmentNumbers
              .slice(0, 36)
              .map((n) => Math.max(1, Math.floor(Number(n)))),
          }
        : {}),
      ...(repay.payerUpi ? { payerUpi: clampStr(repay.payerUpi, 120) } : {}),
      ...(repay.webhookEventId ? { webhookEventId: clampStr(repay.webhookEventId, 80) } : {}),
      ...(repay.notes ? { notes: clampStr(repay.notes, 240) } : {}),
      paidAt: clampStr(repay.paidAt || new Date().toISOString(), 64),
      serverCreatedAt: existingSnap.exists()
        ? existingSnap.data().serverCreatedAt
        : serverTimestamp(),
    });

    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeApplicationRepaymentsFromCloud(
  applicationId: string,
  onRepayments: (items: LoanRepaymentRecord[]) => void
): Unsubscribe {
  const user = auth.currentUser;
  if (!user || !applicationId) {
    return () => {};
  }
  const appId = sanitizeId(applicationId);
  const isAdmin = isCurrentUserAdmin();
  const path = `loan_applications/${appId}/repayments`;
  const q = isAdmin
    ? collection(db, 'loan_applications', appId, 'repayments')
    : query(
        collection(db, 'loan_applications', appId, 'repayments'),
        where('ownerUid', '==', user.uid)
      );

  return onSnapshot(
    q,
    (snap) => {
      const rows: LoanRepaymentRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          applicationId: String(data.applicationId || appId),
          ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : undefined,
          loanAccountId: String(data.loanAccountId || ''),
          amountInr: Number(data.amountInr || 0),
          repaymentMode: data.repaymentMode as LoanRepaymentRecord['repaymentMode'],
          paymentMethod: data.paymentMethod as LoanRepaymentRecord['paymentMethod'],
          gateway: data.gateway as LoanRepaymentRecord['gateway'],
          paymentId: String(data.paymentId || ''),
          utr: String(data.utr || ''),
          signatureVerified: Boolean(data.signatureVerified),
          status: (data.status as LoanRepaymentRecord['status']) || 'Captured',
          ...(Array.isArray(data.installmentNumbers)
            ? { installmentNumbers: data.installmentNumbers.map((n: unknown) => Number(n)) }
            : {}),
          ...(typeof data.payerUpi === 'string' ? { payerUpi: data.payerUpi } : {}),
          ...(typeof data.webhookEventId === 'string' ? { webhookEventId: data.webhookEventId } : {}),
          ...(typeof data.notes === 'string' ? { notes: data.notes } : {}),
          paidAt: String(data.paidAt || ''),
        };
      });
      onRepayments(rows);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function syncRegisteredClientToCloud(client: RegisteredClient): Promise<void> {
  if (!isFirebaseIdentityVerified(auth.currentUser)) return;
  const currentUid = auth.currentUser!.uid;
  const isAdmin = isCurrentUserAdmin();
  const docId = sanitizeId(client.id);
  const path = `registered_clients/${docId}`;
  try {
    const ref = doc(db, 'registered_clients', docId);
    const existingSnap = await getDoc(ref);
    const existingData = existingSnap.exists() ? existingSnap.data() : undefined;
    const stripNullAndUndef = (input: Record<string, unknown>): Record<string, unknown> => {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(input)) {
        if (v === undefined || v === null) continue;
        if (Array.isArray(v)) {
          out[k] = v.map((item) =>
            isPlainObject(item) ? stripNullAndUndef(item) : item
          );
        } else if (isPlainObject(v)) {
          out[k] = stripNullAndUndef(v);
        } else {
          out[k] = v;
        }
      }
      return out;
    };

    const rawOwner =
      existingData && typeof existingData.ownerUid === 'string' && existingData.ownerUid.trim()
        ? existingData.ownerUid.trim()
        : client.ownerUid && client.ownerUid.trim()
        ? client.ownerUid.trim()
        : currentUid;
    const resolvedOwnerUid = sanitizeId(rawOwner);

    const safePhoneRaw = String(client.phone ?? '').trim();
    const safePhone =
      safePhoneRaw.length >= 6 ? safePhoneRaw.slice(0, 20) : '0000000000';
    const safeEmailRaw = String(client.email ?? '').trim();
    const safeEmail =
      safeEmailRaw.length >= 3 ? safeEmailRaw.slice(0, 160) : 'unknown@udaan.local';
    const safeFirstName = String(client.firstName ?? '').trim().slice(0, 80) || 'Borrower';
    const safeEmployment = String(client.employmentType ?? '').trim().slice(0, 60) || 'Salaried';
    const safeCity = String(client.city ?? '').trim().slice(0, 80) || 'India';
    const safePartner = String(client.preferredPartner ?? '').trim().slice(0, 80) || 'Best Match';
    const safeReferralCode =
      String(client.referralCode ?? '').trim().slice(0, 40) || `UF-${docId.slice(-6)}`;
    const safeCreatedAt =
      (existingData && typeof existingData.createdAt === 'string' && existingData.createdAt.trim()
        ? existingData.createdAt.trim()
        : String(client.createdAt ?? '').trim()) || new Date().toISOString();

    const safeEnum = <T extends string>(val: unknown, allowed: readonly T[]): T | undefined =>
      typeof val === 'string' && (allowed as readonly string[]).includes(val)
        ? (val as T)
        : undefined;

    const safeNum = (val: unknown): number | undefined => {
      const n = Number(val);
      return Number.isFinite(n) ? n : undefined;
    };

    const safeBankFileDataUrl =
      typeof client.bankStatementFileDataUrl === 'string' &&
      client.bankStatementFileDataUrl.startsWith('data:') &&
      client.bankStatementFileDataUrl.length <= 445_000
        ? client.bankStatementFileDataUrl
        : existingData && typeof existingData.bankStatementFileDataUrl === 'string'
        ? (existingData.bankStatementFileDataUrl as string)
        : undefined;

    const payload = stripNullAndUndef({
      id: docId,
      ownerUid: resolvedOwnerUid,
      firstName: safeFirstName,
      lastName: clampStr(client.lastName, 80),
      email: safeEmail,
      phone: safePhone,
      employmentType: safeEmployment,
      monthlySalary: safeNum(client.monthlySalary) ?? 0,
      city: safeCity,
      panNumber: client.panNumber ? clampStr(client.panNumber, 20) : undefined,
      kycStatus: safeEnum(client.kycStatus, ['Pending KYC', 'Verified', 'Reviewing']) || 'Pending KYC',
      accountStatus: safeEnum(client.accountStatus, ['Active', 'Suspended']) || 'Active',
      preApprovedLimit: safeNum(client.preApprovedLimit) ?? 0,
      preferredPartner: safePartner,
      referralCode: safeReferralCode,
      referralEarnings: safeNum(client.referralEarnings) ?? 0,
      ...(client.referredByCode ? { referredByCode: clampStr(client.referredByCode, 40) } : {}),
      ...(safeNum(client.verifiedReferralsCount) !== undefined
        ? {
            verifiedReferralsCount: Math.max(
              0,
              Math.min(5000, Math.round(safeNum(client.verifiedReferralsCount)!))
            ),
          }
        : {}),
      adminNote: isAdmin
        ? client.adminNote
          ? clampStr(client.adminNote, 500)
          : undefined
        : existingData && typeof existingData.adminNote === 'string'
        ? clampStr(existingData.adminNote as string, 500)
        : undefined,
      adminPriorityTag: isAdmin
        ? safeEnum(client.adminPriorityTag, ['hot', 'warm', 'inclusion'])
        : safeEnum(existingData?.adminPriorityTag, ['hot', 'warm', 'inclusion']),
      adminFollowUpNote: isAdmin
        ? client.adminFollowUpNote
          ? clampStr(client.adminFollowUpNote, 500)
          : undefined
        : existingData && typeof existingData.adminFollowUpNote === 'string'
        ? clampStr(existingData.adminFollowUpNote as string, 500)
        : undefined,
      adminFollowUpAt: isAdmin
        ? client.adminFollowUpAt
          ? clampStr(client.adminFollowUpAt, 64)
          : undefined
        : existingData && typeof existingData.adminFollowUpAt === 'string'
        ? clampStr(existingData.adminFollowUpAt as string, 64)
        : undefined,
      onboardingConsentAcceptedAt: client.onboardingConsentAcceptedAt
        ? clampStr(client.onboardingConsentAcceptedAt, 64)
        : undefined,
      gpsVerifiedLat: safeNum(client.gpsVerifiedLat),
      gpsVerifiedLng: safeNum(client.gpsVerifiedLng),
      gpsVerifiedCity: client.gpsVerifiedCity ? clampStr(client.gpsVerifiedCity, 80) : undefined,
      gpsVerifiedAt: client.gpsVerifiedAt ? clampStr(client.gpsVerifiedAt, 64) : undefined,
      gpsStatus: safeEnum(client.gpsStatus, ['Pending', 'Verified', 'Re-verify Requested']),
      kycSelfieDataUrl: client.kycSelfieDataUrl ? clampStr(client.kycSelfieDataUrl, 80000) : undefined,
      kycSelfieCapturedAt: client.kycSelfieCapturedAt ? clampStr(client.kycSelfieCapturedAt, 64) : undefined,
      selfieStatus: safeEnum(client.selfieStatus, ['Pending Review', 'Verified', 'Re-upload Requested']),
      bankStatementFileName: client.bankStatementFileName ? clampStr(client.bankStatementFileName, 140) : undefined,
      bankStatementFileSize: client.bankStatementFileSize ? clampStr(client.bankStatementFileSize, 32) : undefined,
      bankStatementFileDataUrl: safeBankFileDataUrl,
      bankStatementMimeType: client.bankStatementMimeType ? clampStr(client.bankStatementMimeType, 100) : undefined,
      bankStatementBankName: client.bankStatementBankName ? clampStr(client.bankStatementBankName, 80) : undefined,
      bankStatementPeriod: client.bankStatementPeriod ? clampStr(client.bankStatementPeriod, 64) : undefined,
      bankStatementUploadedAt: client.bankStatementUploadedAt
        ? clampStr(client.bankStatementUploadedAt, 64)
        : undefined,
      bankStatementStatus: safeEnum(client.bankStatementStatus, [
        'Not Uploaded',
        'Pending Review',
        'Verified',
        'Re-upload Requested',
      ]),
      smsPermissionStatus: safeEnum(client.smsPermissionStatus, [
        'Not Asked',
        'Approved',
        'Declined',
        'Revoked by Admin',
      ]),
      smsPermissionGrantedAt: client.smsPermissionGrantedAt
        ? clampStr(client.smsPermissionGrantedAt, 64)
        : undefined,
      smsPermissionUpdatedAt: client.smsPermissionUpdatedAt
        ? clampStr(client.smsPermissionUpdatedAt, 64)
        : undefined,
      smsLastSyncedAt: client.smsLastSyncedAt
        ? clampStr(client.smsLastSyncedAt, 64)
        : undefined,
      smsInstallContext: client.smsInstallContext
        ? clampStr(client.smsInstallContext, 160)
        : undefined,
      smsSyncRequestedAt: isAdmin
        ? client.smsSyncRequestedAt
          ? clampStr(client.smsSyncRequestedAt, 64)
          : undefined
        : existingData && typeof existingData.smsSyncRequestedAt === 'string'
        ? clampStr(existingData.smsSyncRequestedAt as string, 64)
        : undefined,
      smsAdminVerified: isAdmin
        ? typeof client.smsAdminVerified === 'boolean'
          ? client.smsAdminVerified
          : undefined
        : existingData && typeof existingData.smsAdminVerified === 'boolean'
        ? (existingData.smsAdminVerified as boolean)
        : undefined,
      smsAdminNote: isAdmin
        ? client.smsAdminNote
          ? clampStr(client.smsAdminNote, 500)
          : undefined
        : existingData && typeof existingData.smsAdminNote === 'string'
        ? clampStr(existingData.smsAdminNote as string, 500)
        : undefined,
      smsMetadataSummary: client.smsMetadataSummary
        ? {
            totalSynced: safeNum(client.smsMetadataSummary.totalSynced) ?? 0,
            bankAlertsCount: safeNum(client.smsMetadataSummary.bankAlertsCount) ?? 0,
            salaryAlertsCount: safeNum(client.smsMetadataSummary.salaryAlertsCount) ?? 0,
            emiAlertsCount: safeNum(client.smsMetadataSummary.emiAlertsCount) ?? 0,
            ...(client.smsMetadataSummary.lastSender
              ? { lastSender: clampStr(client.smsMetadataSummary.lastSender, 40) }
              : {}),
            ...(client.smsMetadataSummary.lastCategory
              ? { lastCategory: client.smsMetadataSummary.lastCategory }
              : {}),
            ...(client.smsMetadataSummary.lastReceivedAt
              ? { lastReceivedAt: clampStr(client.smsMetadataSummary.lastReceivedAt, 64) }
              : {}),
            ...(client.smsMetadataSummary.syncMode
              ? { syncMode: clampStr(client.smsMetadataSummary.syncMode, 64) }
              : {}),
          }
        : undefined,
      syncedSmsRecords: Array.isArray(client.syncedSmsRecords)
        ? client.syncedSmsRecords.slice(0, 20).map((r) => ({
            id: clampStr(r.id, 64),
            sender: clampStr(r.sender, 40),
            category: r.category,
            snippet: clampStr(r.snippet, 240),
            ...(safeNum(r.detectedAmountInr) !== undefined
              ? { detectedAmountInr: safeNum(r.detectedAmountInr)! }
              : {}),
            receivedAt: clampStr(r.receivedAt, 64),
            syncedAt: clampStr(r.syncedAt, 64),
            syncMethod: r.syncMethod,
          }))
        : undefined,
      createdAt: safeCreatedAt.slice(0, 64),
      referralPayoutStatus: safeEnum(client.referralPayoutStatus, [
        'None',
        'Requested',
        'Paid',
        'Declined',
      ]),
      referralPayoutAmount:
        safeNum(client.referralPayoutAmount) !== undefined
          ? Math.max(0, Math.min(1000000, Math.round(safeNum(client.referralPayoutAmount)!)))
          : undefined,
      referralPayoutUpi: client.referralPayoutUpi ? clampStr(client.referralPayoutUpi, 120) : undefined,
      referralPayoutRequestedAt: client.referralPayoutRequestedAt
        ? clampStr(client.referralPayoutRequestedAt, 64)
        : undefined,
      referralPayoutPaidAt: isAdmin
        ? client.referralPayoutPaidAt
          ? clampStr(client.referralPayoutPaidAt, 64)
          : undefined
        : typeof existingData?.referralPayoutPaidAt === 'string'
        ? existingData.referralPayoutPaidAt
        : undefined,
      referralPayoutUtr: isAdmin
        ? client.referralPayoutUtr
          ? clampStr(client.referralPayoutUtr, 80)
          : undefined
        : typeof existingData?.referralPayoutUtr === 'string'
        ? existingData.referralPayoutUtr
        : undefined,
      referralPayoutNote: isAdmin
        ? client.referralPayoutNote
          ? clampStr(client.referralPayoutNote, 240)
          : undefined
        : typeof existingData?.referralPayoutNote === 'string'
        ? existingData.referralPayoutNote
        : undefined,
      repaymentEnabledByAdmin: isAdmin
        ? typeof client.repaymentEnabledByAdmin === 'boolean'
          ? client.repaymentEnabledByAdmin
          : undefined
        : existingData && typeof existingData.repaymentEnabledByAdmin === 'boolean'
        ? (existingData.repaymentEnabledByAdmin as boolean)
        : undefined,
      cibilEnabledByAdmin: isAdmin
        ? typeof client.cibilEnabledByAdmin === 'boolean'
          ? client.cibilEnabledByAdmin
          : undefined
        : existingData && typeof existingData.cibilEnabledByAdmin === 'boolean'
        ? (existingData.cibilEnabledByAdmin as boolean)
        : undefined,
      serverCreatedAt: existingData?.serverCreatedAt
        ? existingData.serverCreatedAt
        : serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });

    await setDoc(ref, payload);
    if (Array.isArray(client.kycDocuments) && client.kycDocuments.length > 0) {
      await syncClientKycDocumentsSubcollection(
        docId,
        resolvedOwnerUid,
        client.kycDocuments,
        isAdmin
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

async function syncClientKycDocumentsSubcollection(
  clientId: string,
  ownerUid: string,
  docs: DocumentItem[],
  isAdmin: boolean
): Promise<void> {
  for (const docItem of docs.slice(0, 30)) {
    const subDocId = sanitizeId(docItem.id);
    const subPath = `registered_clients/${clientId}/kyc_documents/${subDocId}`;
    try {
      const subRef = doc(db, 'registered_clients', clientId, 'kyc_documents', subDocId);
      const subSnap = await getDoc(subRef);

      if (!isAdmin && subSnap.exists() && subSnap.data().status === 'Verified') {
        continue;
      }

      const safeStatus: DocumentItem['status'] = isAdmin
        ? docItem.status
        : docItem.status === 'Not Uploaded'
        ? 'Not Uploaded'
        : 'Pending Review';

      const existingReviewNote =
        subSnap.exists() && typeof subSnap.data().reviewNote === 'string'
          ? clampStr(subSnap.data().reviewNote as string, 500)
          : undefined;

      const existingDataUrl =
        subSnap.exists() && typeof subSnap.data().fileDataUrl === 'string'
          ? (subSnap.data().fileDataUrl as string)
          : undefined;
      const incomingDataUrl =
        typeof docItem.fileDataUrl === 'string' &&
        docItem.fileDataUrl.startsWith('data:') &&
        docItem.fileDataUrl.length <= 445_000
          ? docItem.fileDataUrl
          : undefined;
      const resolvedDataUrl =
        incomingDataUrl ||
        (existingDataUrl && existingDataUrl.length <= 445_000 ? existingDataUrl : undefined);

      const resolvedMimeType = docItem.mimeType
        ? clampStr(docItem.mimeType, 100)
        : subSnap.exists() && typeof subSnap.data().mimeType === 'string'
        ? clampStr(subSnap.data().mimeType as string, 100)
        : undefined;

      const subPayload = stripUndefinedDeep({
        id: subDocId,
        clientId,
        ownerUid,
        name: clampStr(docItem.name || 'Document', 160),
        category: docItem.category,
        fileName: clampStr(docItem.fileName || 'pending-upload.pdf', 200),
        fileSize: docItem.fileSize ? clampStr(docItem.fileSize, 40) : undefined,
        uploadedAt: clampStr(docItem.uploadedAt || new Date().toISOString(), 64),
        status: safeStatus,
        ...(resolvedDataUrl ? { fileDataUrl: resolvedDataUrl } : {}),
        ...(resolvedMimeType ? { mimeType: resolvedMimeType } : {}),
        reviewNote: isAdmin
          ? docItem.reviewNote
            ? clampStr(docItem.reviewNote, 500)
            : undefined
          : existingReviewNote,
        serverCreatedAt: subSnap.exists()
          ? subSnap.data().serverCreatedAt
          : serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
      });

      await setDoc(subRef, subPayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, subPath);
    }
  }
}

export async function syncClientNotificationToCloud(notif: ClientNotification): Promise<void> {
  if (!isFirebaseIdentityVerified(auth.currentUser)) return;
  const currentUid = auth.currentUser!.uid;
  const docId = sanitizeId(notif.id);
  const path = `client_notifications/${docId}`;
  try {
    const ref = doc(db, 'client_notifications', docId);
    const existingSnap = await getDoc(ref);
    const resolvedOwnerUid = existingSnap.exists()
      ? (existingSnap.data().ownerUid as string)
      : notif.ownerUid || currentUid;

    const payload = stripUndefinedDeep({
      ...notif,
      id: docId,
      ownerUid: resolvedOwnerUid,
      applicationId: sanitizeId(notif.applicationId),
      clientName: clampStr(notif.clientName, 120),
      clientEmail: clampStr(notif.clientEmail, 160),
      clientPhone: clampStr(notif.clientPhone, 20),
      partnerName: clampStr(notif.partnerName, 80),
      title: clampStr(notif.title, 240),
      message: clampStr(notif.message, 1500),
      emailSubject: clampStr(notif.emailSubject, 240),
      emailHighlights: (notif.emailHighlights || []).slice(0, 15).map((h) => clampStr(h, 240)),
      channel: clampStr(notif.channel, 80),
      sentBy: clampStr(notif.sentBy, 160),
      createdAt: existingSnap.exists()
        ? (existingSnap.data().createdAt as string)
        : clampStr(notif.createdAt, 64),
      serverCreatedAt: existingSnap.exists()
        ? existingSnap.data().serverCreatedAt
        : serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });

    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncCallbackRequestToCloud(cb: CallbackRequest): Promise<void> {
  if (!isFirebaseIdentityVerified(auth.currentUser)) return;
  const currentUid = auth.currentUser!.uid;
  const isAdmin = isCurrentUserAdmin();
  const docId = sanitizeId(cb.id);
  const path = `callback_requests/${docId}`;
  try {
    const ref = doc(db, 'callback_requests', docId);
    const existingSnap = await getDoc(ref);
    const existingData = existingSnap.exists() ? existingSnap.data() : undefined;
    const resolvedOwnerUid = existingData
      ? (existingData.ownerUid as string)
      : cb.ownerUid || currentUid;

    const payload = stripUndefinedDeep({
      id: docId,
      ownerUid: resolvedOwnerUid,
      name: clampStr(cb.name, 100),
      phone: clampStr(cb.phone, 20),
      language: cb.language,
      preferredSlot: clampStr(cb.preferredSlot, 64),
      loanCategory: clampStr(cb.loanCategory, 160),
      estimatedCibil: cb.estimatedCibil ? clampStr(cb.estimatedCibil, 20) : undefined,
      status: cb.status,
      assignedRmCode: cb.assignedRmCode ? clampStr(cb.assignedRmCode, 32) : undefined,
      adminFollowUpNote: isAdmin
        ? cb.adminFollowUpNote
          ? clampStr(cb.adminFollowUpNote, 500)
          : undefined
        : existingData && typeof existingData.adminFollowUpNote === 'string'
        ? clampStr(existingData.adminFollowUpNote as string, 500)
        : undefined,
      adminFollowUpAt: isAdmin
        ? cb.adminFollowUpAt
          ? clampStr(cb.adminFollowUpAt, 64)
          : undefined
        : existingData && typeof existingData.adminFollowUpAt === 'string'
        ? clampStr(existingData.adminFollowUpAt as string, 64)
        : undefined,
      createdAt: existingData
        ? (existingData.createdAt as string)
        : clampStr(cb.createdAt, 64),
      serverCreatedAt: existingData
        ? existingData.serverCreatedAt
        : serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });

    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncGrievanceTicketToCloud(ticket: GrievanceTicket): Promise<void> {
  if (!isFirebaseIdentityVerified(auth.currentUser)) return;
  const currentUid = auth.currentUser!.uid;
  const isAdmin = isCurrentUserAdmin();
  const docId = sanitizeId(ticket.id);
  const path = `grievance_tickets/${docId}`;
  try {
    const ref = doc(db, 'grievance_tickets', docId);
    const existingSnap = await getDoc(ref);
    const existingData = existingSnap.exists() ? existingSnap.data() : undefined;
    const resolvedOwnerUid = existingData
      ? (existingData.ownerUid as string)
      : ticket.ownerUid || currentUid;

    const payload = stripUndefinedDeep({
      id: docId,
      ownerUid: resolvedOwnerUid,
      applicationId: clampStr(ticket.applicationId, 64),
      clientName: clampStr(ticket.clientName, 120),
      clientPhone: clampStr(ticket.clientPhone, 20),
      clientEmail: ticket.clientEmail ? clampStr(ticket.clientEmail, 160) : undefined,
      category: clampStr(ticket.category, 80),
      subject: clampStr(ticket.subject, 200),
      description: clampStr(ticket.description, 1500),
      status: ticket.status,
      adminReply: isAdmin
        ? ticket.adminReply
          ? clampStr(ticket.adminReply, 1500)
          : undefined
        : existingData?.adminReply,
      resolvedAt: isAdmin
        ? ticket.resolvedAt
          ? clampStr(ticket.resolvedAt, 64)
          : undefined
        : existingData?.resolvedAt,
      adminFollowUpNote: isAdmin
        ? ticket.adminFollowUpNote
          ? clampStr(ticket.adminFollowUpNote, 500)
          : undefined
        : existingData && typeof existingData.adminFollowUpNote === 'string'
        ? clampStr(existingData.adminFollowUpNote as string, 500)
        : undefined,
      adminFollowUpAt: isAdmin
        ? ticket.adminFollowUpAt
          ? clampStr(ticket.adminFollowUpAt, 64)
          : undefined
        : existingData && typeof existingData.adminFollowUpAt === 'string'
        ? clampStr(existingData.adminFollowUpAt as string, 64)
        : undefined,
      createdAt: existingData
        ? (existingData.createdAt as string)
        : clampStr(ticket.createdAt, 64),
      updatedAt: clampStr(ticket.updatedAt || new Date().toISOString(), 64),
      serverCreatedAt: existingData
        ? existingData.serverCreatedAt
        : serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });

    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncLoginSecurityLogToCloud(log: LoginSecurityLog): Promise<void> {
  if (!isFirebaseIdentityVerified(auth.currentUser)) return;
  const currentUid = auth.currentUser!.uid;
  const docId = sanitizeId(log.id);
  const path = `login_security_logs/${docId}`;
  try {
    const ref = doc(db, 'login_security_logs', docId);
    const existingSnap = await getDoc(ref);
    const resolvedOwnerUid = existingSnap.exists()
      ? (existingSnap.data().ownerUid as string)
      : log.ownerUid || currentUid;

    const payload = stripUndefinedDeep({
      ...log,
      id: docId,
      ownerUid: resolvedOwnerUid,
      clientId: clampStr(log.clientId, 64),
      clientName: clampStr(log.clientName || 'Borrower', 120),
      phone: clampStr(log.phone || '0000000000', 20),
      email: log.email ? clampStr(log.email, 160) : undefined,
      ipAddress: clampStr(log.ipAddress || 'Unknown', 64),
      city: clampStr(log.city || 'Unknown', 80),
      region: clampStr(log.region || '', 80),
      country: clampStr(log.country || 'India', 80),
      isp: clampStr(log.isp || '', 160),
      declaredCity: clampStr(log.declaredCity || '', 80),
      deviceId: clampStr(log.deviceId || 'DEV-UNKNOWN', 80),
      osBrowser: clampStr(log.osBrowser || 'Browser', 160),
      screenSize: clampStr(log.screenSize || 'unknown', 40),
      timezone: clampStr(log.timezone || 'UTC', 64),
      simCarrier: log.simCarrier ? clampStr(log.simCarrier, 120) : undefined,
      asn: log.asn ? clampStr(log.asn, 40) : undefined,
      connectionType: log.connectionType ? clampStr(log.connectionType, 64) : undefined,
      effectiveNetwork: log.effectiveNetwork ? clampStr(log.effectiveNetwork, 64) : undefined,
      riskScore: Math.min(100, Math.max(0, Math.round(Number(log.riskScore) || 0))),
      flags: (log.flags || []).slice(0, 10).map((f) => clampStr(f, 120)),
      adminRemarks: log.adminRemarks ? clampStr(log.adminRemarks, 500) : undefined,
      createdAt: existingSnap.exists()
        ? (existingSnap.data().createdAt as string)
        : clampStr(log.createdAt, 64),
      serverCreatedAt: existingSnap.exists()
        ? existingSnap.data().serverCreatedAt
        : serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });

    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncCollectionLogToCloud(log: CollectionFollowUpLog): Promise<void> {
  if (!isCurrentUserAdmin()) return;
  const docId = sanitizeId(log.id);
  const path = `collection_logs/${docId}`;
  try {
    const ref = doc(db, 'collection_logs', docId);
    const existingSnap = await getDoc(ref);

    const payload = stripUndefinedDeep({
      id: docId,
      ...(log.ownerUid ? { ownerUid: sanitizeId(log.ownerUid) } : {}),
      applicationId: sanitizeId(log.applicationId),
      ...(log.clientId ? { clientId: clampStr(log.clientId, 64) } : {}),
      borrowerName: clampStr(log.borrowerName || 'Borrower', 120),
      phone: clampStr(log.phone || '0000000000', 20),
      city: clampStr(log.city || '', 80),
      emiAmount: Math.max(0, Math.round(Number(log.emiAmount) || 0)),
      overdueDays: Math.max(0, Math.min(3650, Math.round(Number(log.overdueDays) || 0))),
      dpdBucket: log.dpdBucket,
      outcome: log.outcome,
      ...(log.ptpDate ? { ptpDate: clampStr(log.ptpDate, 40) } : {}),
      remark: clampStr(log.remark || 'Follow-up logged', 600),
      agentName: clampStr(log.agentName || 'Udaan Recovery Desk', 100),
      ...(log.referenceContact ? { referenceContact: clampStr(log.referenceContact, 120) } : {}),
      createdAt: existingSnap.exists()
        ? (existingSnap.data().createdAt as string)
        : clampStr(log.createdAt || new Date().toISOString(), 64),
      serverCreatedAt: existingSnap.exists()
        ? existingSnap.data().serverCreatedAt
        : serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });

    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncDuplicateAttemptToCloud(attempt: DuplicateLoanAttempt): Promise<void> {
  if (!isFirebaseIdentityVerified(auth.currentUser)) return;
  const currentUid = auth.currentUser!.uid;
  const docId = sanitizeId(attempt.id);
  const path = `duplicate_attempts/${docId}`;
  try {
    const ref = doc(db, 'duplicate_attempts', docId);
    const existingSnap = await getDoc(ref);
    const resolvedOwnerUid = existingSnap.exists()
      ? (existingSnap.data().ownerUid as string)
      : attempt.ownerUid || currentUid;

    const payload = stripUndefinedDeep({
      id: docId,
      ownerUid: resolvedOwnerUid,
      existingAppId: sanitizeId(attempt.existingAppId),
      existingStatus: attempt.existingStatus,
      applicantName: clampStr(attempt.applicantName || 'Applicant', 120),
      mobile: clampStr(attempt.mobile || '0000000000', 20),
      ...(attempt.email ? { email: clampStr(attempt.email, 160) } : {}),
      ...(attempt.panNumber ? { panNumber: clampStr(attempt.panNumber, 20) } : {}),
      ...(attempt.aadhaarLast4 ? { aadhaarLast4: clampStr(attempt.aadhaarLast4, 8) } : {}),
      ...(attempt.city ? { city: clampStr(attempt.city, 80) } : {}),
      attemptedLoanType: clampStr(attempt.attemptedLoanType || 'Personal Loan', 80),
      attemptedAmount: Math.max(0, Math.round(Number(attempt.attemptedAmount) || 0)),
      matchedBy:
        Array.isArray(attempt.matchedBy) && attempt.matchedBy.length > 0
          ? attempt.matchedBy.slice(0, 6).map((m) => clampStr(m, 32))
          : ['Mobile'],
      source: clampStr(attempt.source || 'Client Intake', 80),
      attemptedAt: existingSnap.exists()
        ? (existingSnap.data().attemptedAt as string)
        : clampStr(attempt.attemptedAt || new Date().toISOString(), 64),
      serverCreatedAt: existingSnap.exists()
        ? existingSnap.data().serverCreatedAt
        : serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    });

    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/* ==================== AUTHENTICATION & REAL-TIME SYNC HOOKUP ==================== */

export type { ConfirmationResult };

let activeRecaptchaVerifier: RecaptchaVerifier | null = null;

export function clearFirebaseRecaptcha(): void {
  if (activeRecaptchaVerifier) {
    try {
      activeRecaptchaVerifier.clear();
    } catch {
      // ignore cleanup errors on detached DOM
    }
    activeRecaptchaVerifier = null;
  }
}

export async function sendFirebasePhoneOtp(
  phone10Digits: string,
  containerEl: HTMLElement
): Promise<ConfirmationResult> {
  const cleanPhone = phone10Digits.replace(/\D/g, '').slice(-10);
  if (cleanPhone.length !== 10) {
    throw new Error('Please enter a valid 10-digit Indian mobile number.');
  }

  clearFirebaseRecaptcha();
  containerEl.innerHTML = '';

  const verifier = new RecaptchaVerifier(auth, containerEl, {
    size: 'invisible',
  });
  activeRecaptchaVerifier = verifier;

  try {
    await verifier.render();
    const confirmation = await signInWithPhoneNumber(auth, `+91${cleanPhone}`, verifier);
    return confirmation;
  } catch (err) {
    clearFirebaseRecaptcha();
    throw err;
  }
}

export async function verifyFirebasePhoneOtp(
  confirmationResult: ConfirmationResult,
  otpCode: string
): Promise<User> {
  const cred = await confirmationResult.confirm(otpCode.trim());
  clearFirebaseRecaptcha();
  return cred.user;
}

export async function signInWithGoogleCloud(): Promise<User | null> {
  const result = await signInWithPopup(auth, googleProvider);
  if (isAuthorizedAdminEmail(result.user.email, result.user.emailVerified)) {
    const adminPath = `admins/${result.user.uid}`;
    try {
      await setDoc(doc(db, 'admins', result.user.uid), {
        uid: result.user.uid,
        email: result.user.email,
        displayName: clampStr(result.user.displayName || 'Udaan Admin', 120),
        serverCreatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, adminPath);
    }
  }
  return result.user;
}

export async function signOutFromGoogleCloud(): Promise<void> {
  await signOut(auth);
}

export interface SnapshotMergeCallbacks {
  onWebsiteCms: (cfg: WebsiteCmsConfig) => void;
  onAppConfig: (cfg: AppAdminConfig) => void;
  onPartners: (partners: LendingPartnerInfo[]) => void;
  onApplications: (apps: LoanApplication[]) => void;
  onClients: (clients: RegisteredClient[]) => void;
  onNotifications: (notifs: ClientNotification[]) => void;
  onCallbacks: (cbs: CallbackRequest[]) => void;
  onGrievances: (tickets: GrievanceTicket[]) => void;
  onSecurityLogs?: (logs: LoginSecurityLog[]) => void;
  onCollectionLogs?: (logs: CollectionFollowUpLog[]) => void;
  onDuplicateAttempts?: (attempts: DuplicateLoanAttempt[]) => void;
  seedCloudAsAdmin?: () => Promise<void>;
}

export function startCloudSyncEngine(callbacks: SnapshotMergeCallbacks): () => void {
  let activeUnsubs: Unsubscribe[] = [];
  let docUnsubsByAppId = new Map<string, Unsubscribe>();
  let docUnsubsByClientId = new Map<string, Unsubscribe>();
  const appDocsByAppId = new Map<string, DocumentItem[]>();
  const clientDocsByClientId = new Map<string, DocumentItem[]>();
  const backfilledAppIds = new Set<string>();
  let latestApps: LoanApplication[] = [];
  let latestClients: RegisteredClient[] = [];

  const clearListeners = () => {
    activeUnsubs.forEach((u) => u());
    activeUnsubs = [];
    docUnsubsByAppId.forEach((u) => u());
    docUnsubsByAppId.clear();
    docUnsubsByClientId.forEach((u) => u());
    docUnsubsByClientId.clear();
    appDocsByAppId.clear();
    clientDocsByClientId.clear();
    backfilledAppIds.clear();
    latestApps = [];
    latestClients = [];
  };

  // Fetch public non-PII CMS configs once on boot
  fetchPublicConfigsFromCloud({
    onWebsiteCms: callbacks.onWebsiteCms,
    onAppConfig: callbacks.onAppConfig,
    onPartners: callbacks.onPartners,
  });

  const authUnsub = onAuthStateChanged(auth, async (user) => {
    clearListeners();

    const isAdmin = Boolean(user && isAuthorizedAdminEmail(user.email, user.emailVerified));

    currentAuthState = {
      ready: true,
      user,
      isAdmin,
      lastSyncedAt: user ? new Date().toISOString() : null,
      syncActive: Boolean(user),
    };
    emitAuthUpdate();

    // Only attach onSnapshot listeners if auth is ready and user is authenticated
    if (!user) return;

    const markSynced = () => {
      currentAuthState = {
        ...currentAuthState,
        lastSyncedAt: new Date().toISOString(),
        syncActive: true,
      };
      emitAuthUpdate();
    };

    const emitMergedApplications = () => {
      if (latestApps.length === 0) return;
      const merged = latestApps.map((app) => {
        const subDocs = appDocsByAppId.get(app.id) || [];
        if (subDocs.length === 0) return app;
        const docMap = new Map<string, DocumentItem>();
        (app.documents || []).forEach((d) => docMap.set(d.id, d));
        subDocs.forEach((sd) => {
          const existing = docMap.get(sd.id);
          if (existing?.status === 'Verified' && sd.status !== 'Verified') {
            docMap.set(sd.id, existing);
          } else {
            docMap.set(sd.id, sd);
          }
        });
        return {
          ...app,
          documents: Array.from(docMap.values()),
        };
      });
      callbacks.onApplications(merged);
      markSynced();
    };

    const emitMergedClients = () => {
      if (latestClients.length === 0) return;
      const merged = latestClients.map((client) => {
        const subDocs = clientDocsByClientId.get(client.id) || [];
        if (subDocs.length === 0) return client;
        const docMap = new Map<string, DocumentItem>();
        (client.kycDocuments || []).forEach((d) => docMap.set(d.id, d));
        subDocs.forEach((sd) => {
          const existing = docMap.get(sd.id);
          if (existing?.status === 'Verified' && sd.status !== 'Verified') {
            docMap.set(sd.id, existing);
          } else {
            docMap.set(sd.id, sd);
          }
        });
        return {
          ...client,
          kycDocuments: Array.from(docMap.values()),
        };
      });
      callbacks.onClients(merged);
      markSynced();
    };

    // 1. Public Config Listeners (Admin & Borrowers get real-time CMS updates)
    activeUnsubs.push(
      onSnapshot(
        doc(db, 'config', 'website_cms'),
        (snap) => {
          if (snap.exists() && snap.data()?.payload) {
            callbacks.onWebsiteCms(snap.data().payload as WebsiteCmsConfig);
            markSynced();
          } else if (isAdmin && callbacks.seedCloudAsAdmin) {
            callbacks.seedCloudAsAdmin();
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'config/website_cms')
      )
    );

    activeUnsubs.push(
      onSnapshot(
        doc(db, 'config', 'app_admin'),
        (snap) => {
          if (snap.exists() && snap.data()?.payload) {
            callbacks.onAppConfig(snap.data().payload as AppAdminConfig);
            markSynced();
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'config/app_admin')
      )
    );

    activeUnsubs.push(
      onSnapshot(
        doc(db, 'config', 'lending_partners'),
        (snap) => {
          if (snap.exists() && snap.data()?.payload?.items) {
            callbacks.onPartners(snap.data().payload.items as LendingPartnerInfo[]);
            markSynced();
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'config/lending_partners')
      )
    );

    // 2. Owner-scoped (or Admin-scoped) real-time listeners
    const appsQuery = isAdmin
      ? collection(db, 'loan_applications')
      : query(collection(db, 'loan_applications'), where('ownerUid', '==', user.uid));

    activeUnsubs.push(
      onSnapshot(
        appsQuery,
        (snap) => {
          latestApps = snap.docs.map((d) => d.data() as LoanApplication);
          const activeIds = new Set(latestApps.map((a) => a.id));

          // Clean up listeners for removed apps
          for (const [appId, unsub] of docUnsubsByAppId.entries()) {
            if (!activeIds.has(appId)) {
              unsub();
              docUnsubsByAppId.delete(appId);
              appDocsByAppId.delete(appId);
            }
          }

          // Attach per-application document subcollection listeners
          for (const app of latestApps) {
            if (!docUnsubsByAppId.has(app.id)) {
              const subQ = isAdmin
                ? collection(db, 'loan_applications', app.id, 'documents')
                : query(
                    collection(db, 'loan_applications', app.id, 'documents'),
                    where('ownerUid', '==', user.uid)
                  );
              const subUnsub = onSnapshot(
                subQ,
                (subSnap) => {
                  const subDocs: DocumentItem[] = subSnap.docs.map((sd) => {
                    const data = sd.data();
                    return {
                      id: String(data.id || sd.id),
                      name: String(data.name || 'Document'),
                      category: data.category as DocumentItem['category'],
                      fileName: String(data.fileName || ''),
                      ...(typeof data.fileSize === 'string' ? { fileSize: data.fileSize } : {}),
                      uploadedAt: String(data.uploadedAt || ''),
                      status: data.status as DocumentItem['status'],
                      ...(typeof data.fileDataUrl === 'string'
                        ? { fileDataUrl: data.fileDataUrl }
                        : {}),
                      ...(typeof data.mimeType === 'string'
                        ? { mimeType: data.mimeType }
                        : {}),
                      ...(typeof data.reviewNote === 'string'
                        ? { reviewNote: data.reviewNote }
                        : {}),
                    };
                  });
                  appDocsByAppId.set(app.id, subDocs);

                  if (
                    isAdmin &&
                    !backfilledAppIds.has(app.id) &&
                    app.documents &&
                    app.documents.length > 0 &&
                    subDocs.length < app.documents.length &&
                    app.ownerUid
                  ) {
                    backfilledAppIds.add(app.id);
                    const subIds = new Set(subDocs.map((d) => d.id));
                    const missing = app.documents.filter((d) => !subIds.has(sanitizeId(d.id)));
                    if (missing.length > 0) {
                      void syncApplicationDocumentsSubcollection(
                        app.id,
                        app.ownerUid,
                        missing,
                        app.documents,
                        true
                      );
                    }
                  }

                  emitMergedApplications();
                },
                (err) =>
                  handleFirestoreError(
                    err,
                    OperationType.LIST,
                    `loan_applications/${app.id}/documents`
                  )
              );
              docUnsubsByAppId.set(app.id, subUnsub);
            }
          }

          emitMergedApplications();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'loan_applications')
      )
    );

    const clientsQuery = isAdmin
      ? collection(db, 'registered_clients')
      : query(collection(db, 'registered_clients'), where('ownerUid', '==', user.uid));

    activeUnsubs.push(
      onSnapshot(
        clientsQuery,
        (snap) => {
          latestClients = snap.docs.map((d) => d.data() as RegisteredClient);
          const activeClientIds = new Set(latestClients.map((c) => c.id));

          for (const [cid, unsub] of docUnsubsByClientId.entries()) {
            if (!activeClientIds.has(cid)) {
              unsub();
              docUnsubsByClientId.delete(cid);
              clientDocsByClientId.delete(cid);
            }
          }

          for (const c of latestClients) {
            if (!docUnsubsByClientId.has(c.id)) {
              const subClientQ = isAdmin
                ? collection(db, 'registered_clients', c.id, 'kyc_documents')
                : query(
                    collection(db, 'registered_clients', c.id, 'kyc_documents'),
                    where('ownerUid', '==', user.uid)
                  );
              const subUnsub = onSnapshot(
                subClientQ,
                (subSnap) => {
                  const subDocs: DocumentItem[] = subSnap.docs.map((sd) => {
                    const data = sd.data();
                    return {
                      id: String(data.id || sd.id),
                      name: String(data.name || 'Document'),
                      category: data.category as DocumentItem['category'],
                      fileName: String(data.fileName || ''),
                      ...(typeof data.fileSize === 'string' ? { fileSize: data.fileSize } : {}),
                      uploadedAt: String(data.uploadedAt || ''),
                      status: data.status as DocumentItem['status'],
                      ...(typeof data.fileDataUrl === 'string'
                        ? { fileDataUrl: data.fileDataUrl }
                        : {}),
                      ...(typeof data.mimeType === 'string'
                        ? { mimeType: data.mimeType }
                        : {}),
                      ...(typeof data.reviewNote === 'string'
                        ? { reviewNote: data.reviewNote }
                        : {}),
                    };
                  });
                  clientDocsByClientId.set(c.id, subDocs);
                  emitMergedClients();
                },
                (err) =>
                  handleFirestoreError(
                    err,
                    OperationType.LIST,
                    `registered_clients/${c.id}/kyc_documents`
                  )
              );
              docUnsubsByClientId.set(c.id, subUnsub);
            }
          }

          emitMergedClients();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'registered_clients')
      )
    );

    const notifsQuery = isAdmin
      ? collection(db, 'client_notifications')
      : query(collection(db, 'client_notifications'), where('ownerUid', '==', user.uid));

    activeUnsubs.push(
      onSnapshot(
        notifsQuery,
        (snap) => {
          const rows = snap.docs.map((d) => d.data() as ClientNotification);
          if (rows.length > 0) {
            callbacks.onNotifications(rows);
          }
          markSynced();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'client_notifications')
      )
    );

    const cbQuery = isAdmin
      ? collection(db, 'callback_requests')
      : query(collection(db, 'callback_requests'), where('ownerUid', '==', user.uid));

    activeUnsubs.push(
      onSnapshot(
        cbQuery,
        (snap) => {
          const rows = snap.docs.map((d) => d.data() as CallbackRequest);
          if (rows.length > 0) {
            callbacks.onCallbacks(rows);
          }
          markSynced();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'callback_requests')
      )
    );

    const grvQuery = isAdmin
      ? collection(db, 'grievance_tickets')
      : query(collection(db, 'grievance_tickets'), where('ownerUid', '==', user.uid));

    activeUnsubs.push(
      onSnapshot(
        grvQuery,
        (snap) => {
          const rows = snap.docs.map((d) => d.data() as GrievanceTicket);
          if (rows.length > 0) {
            callbacks.onGrievances(rows);
          }
          markSynced();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'grievance_tickets')
      )
    );

    if (callbacks.onSecurityLogs) {
      const secQuery = isAdmin
        ? collection(db, 'login_security_logs')
        : query(collection(db, 'login_security_logs'), where('ownerUid', '==', user.uid));

      activeUnsubs.push(
        onSnapshot(
          secQuery,
          (snap) => {
            const rows = snap.docs.map((d) => d.data() as LoginSecurityLog);
            if (rows.length > 0) {
              callbacks.onSecurityLogs?.(rows);
            }
            markSynced();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'login_security_logs')
        )
      );
    }

    if (isAdmin && callbacks.onCollectionLogs) {
      activeUnsubs.push(
        onSnapshot(
          collection(db, 'collection_logs'),
          (snap) => {
            const rows = snap.docs.map((d) => d.data() as CollectionFollowUpLog);
            if (rows.length > 0) {
              callbacks.onCollectionLogs?.(rows);
            }
            markSynced();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'collection_logs')
        )
      );
    }

    if (callbacks.onDuplicateAttempts) {
      const dupQuery = isAdmin
        ? collection(db, 'duplicate_attempts')
        : query(collection(db, 'duplicate_attempts'), where('ownerUid', '==', user.uid));

      activeUnsubs.push(
        onSnapshot(
          dupQuery,
          (snap) => {
            const rows = snap.docs.map((d) => d.data() as DuplicateLoanAttempt);
            if (rows.length > 0) {
              callbacks.onDuplicateAttempts?.(rows);
            }
            markSynced();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'duplicate_attempts')
        )
      );
    }
  });

  return () => {
    clearListeners();
    authUnsub();
  };
}
