import {
  LoanApplication,
  RegisteredClient,
  AppAdminConfig,
  LoanProductConfig,
  LendingPartnerInfo,
  CallbackRequest,
  RelationshipManager,
  WebsiteCmsConfig,
  ClientNotification,
  GrievanceTicket,
  VerificationRecord,
  LoginSecurityLog,
  DocumentItem,
  LoanRepaymentRecord,
  CollectionFollowUpLog,
  DuplicateLoanAttempt,
  CreditCardOrderDetails,
} from '../types/loan';
import { INITIAL_APPLICATIONS } from '../data/initialApplications';
import { DEFAULT_APP_CONFIG, INITIAL_REGISTERED_CLIENTS, DEFAULT_WEBSITE_CONFIG } from '../data/appConfig';
import { LENDING_PARTNERS } from '../data/partners';
import {
  buildVerificationChecksum,
  buildVerificationRecordForApp,
  computeInterestScheduleMeta,
  computeKfsAndSchedule,
  deriveLoanAccountId,
  deriveUniqueQrToken,
} from './hdDocumentGenerator';
import { formatDateOnly, formatINR } from './formatters';
import {
  fetchAppAdminConfigFromCloud,
  getCloudAuthState,
  getCurrentOwnerUid,
  pushPublicConfigToCloud,
  pushVerificationRecordToCloud,
  syncCallbackRequestToCloud,
  syncClientNotificationToCloud,
  syncGrievanceTicketToCloud,
  syncLoanApplicationToCloud,
  syncLoanRepaymentToCloud,
  syncLoginSecurityLogToCloud,
  syncRegisteredClientToCloud,
  syncCollectionLogToCloud,
  syncDuplicateAttemptToCloud,
} from './cloudSync';
import { findActiveLoanConflict } from './duplicateLoanGuard';
import {
  clearClientSessionToken,
  fetchAdminPortalStateApi,
  fetchClientPortalStateApi,
  fetchPublicPortalConfigApi,
  flushPendingServerSyncQueue,
  getAdminSessionToken,
  pushAdminPortalStateApi,
  syncClientRecordToServerApi,
} from './webhookClient';
import {
  evaluatePushForNotification,
  isPushNotificationStage,
  queuePushForApplicationStatusChange,
} from './pushNotificationService';
import {
  isZeroProcessingFeeActive,
  sanitizeCustomerCopy,
  shouldShowPartners,
  shouldShowRbi,
} from './presentationFilter';

const STORAGE_KEY = 'vittriddhi_loan_applications_v1';
const ACTIVE_USER_KEY = 'vittriddhi_active_customer_id';
const REGISTERED_CLIENTS_KEY = 'vittriddhi_registered_clients_v1';
const ACTIVE_CLIENT_SESSION_KEY = 'vittriddhi_active_client_session_v1';
const ACTIVE_CLIENT_SESSION_META_KEY = 'vittriddhi_client_session_meta_v1';
const LAST_CLIENT_HINT_KEY = 'vittriddhi_last_client_hint_v1';
export const BROWSER_SESSION_MAX_AGE_MS = 4 * 60 * 60 * 1000; // 4 hours in normal browser
const APP_CONFIG_KEY = 'vittriddhi_app_admin_config_v1';
const PARTNERS_CONFIG_KEY = 'vittriddhi_partners_config_v1';
const CALLBACKS_KEY = 'udaan_callback_requests_v1';
const WEBSITE_CONFIG_KEY = 'udaan_website_cms_config_v1';
const NOTIFICATIONS_KEY = 'udaan_client_notifications_v1';
const GRIEVANCES_KEY = 'udaan_grievance_tickets_v1';
const SECURITY_LOGS_KEY = 'udaan_login_security_logs_v1';
const REPAYMENTS_KEY = 'udaan_loan_repayments_v1';
const COLLECTION_LOGS_KEY = 'udaan_collection_followup_logs_v1';
const DUPLICATE_ATTEMPTS_KEY = 'udaan_duplicate_loan_attempts_v1';
const DEMO_PURGE_FLAG_KEY = 'udaan_legacy_demo_purged_v2';
const ALLOW_DEMO_SEED_KEY = 'udaan_allow_demo_seed';

const SAMPLE_APP_IDS = new Set(INITIAL_APPLICATIONS.map((a) => a.id));
const SAMPLE_CLIENT_IDS = new Set(INITIAL_REGISTERED_CLIENTS.map((c) => c.id));
const SAMPLE_CALLBACK_IDS = new Set(['CB-8801', 'CB-8802']);
const SAMPLE_GRIEVANCE_IDS = new Set(['GRV-9012']);
const SAMPLE_NOTIF_IDS = new Set([
  'NTF-8941-SANCTION',
  'NTF-8941-KYC',
  'NTF-7823-PRIORITY',
  'NTF-6419-SANCTION',
  'NTF-5120-UNDERWRITING',
  'NTF-9055-RECEIVED',
]);

function isDemoSeedExplicitlyAllowed(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(ALLOW_DEMO_SEED_KEY) === 'true';
  } catch {
    return false;
  }
}

function purgeLegacyDemoDataOnce(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (localStorage.getItem(DEMO_PURGE_FLAG_KEY) === 'true') return;
    localStorage.removeItem(ALLOW_DEMO_SEED_KEY);

    const filterStorageArray = (key: string, sampleIds: Set<string>) => {
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const cleaned = parsed.filter((item) => !item || !sampleIds.has(String(item.id || '')));
        localStorage.setItem(key, JSON.stringify(cleaned));
      }
    };

    filterStorageArray(STORAGE_KEY, SAMPLE_APP_IDS);
    filterStorageArray(REGISTERED_CLIENTS_KEY, SAMPLE_CLIENT_IDS);
    filterStorageArray(NOTIFICATIONS_KEY, SAMPLE_NOTIF_IDS);
    filterStorageArray(CALLBACKS_KEY, SAMPLE_CALLBACK_IDS);
    filterStorageArray(GRIEVANCES_KEY, SAMPLE_GRIEVANCE_IDS);

    const activeUser = localStorage.getItem(ACTIVE_USER_KEY);
    if (activeUser && SAMPLE_APP_IDS.has(activeUser)) {
      localStorage.removeItem(ACTIVE_USER_KEY);
    }

    const activeClientSession = localStorage.getItem(ACTIVE_CLIENT_SESSION_KEY);
    if (activeClientSession && SAMPLE_CLIENT_IDS.has(activeClientSession)) {
      localStorage.removeItem(ACTIVE_CLIENT_SESSION_KEY);
    }

    localStorage.setItem(DEMO_PURGE_FLAG_KEY, 'true');
  } catch {
    // ignore storage errors
  }
}

purgeLegacyDemoDataOnce();

function emitUpdate(): void {
  window.dispatchEvent(new CustomEvent('vittriddhi_storage_update'));
}

/* ==================== LOAN APPLICATIONS ==================== */

export function getApplications(): LoanApplication[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed;
  } catch (e) {
    console.error('Error reading applications from localStorage', e);
    return [];
  }
}

export function saveApplications(apps: LoanApplication[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(apps));
    emitUpdate();
  } catch (e) {
    // Fallback if base64 document previews exceed browser 5MB localStorage quota:
    // Strip heavy previews from older decided (rejected/disbursed) apps first, preserving newest & active files
    try {
      const prunedDecided = apps.map((app, index) => {
        const isDecidedOld =
          index >= 10 &&
          (app.status === 'disbursed' || app.status === 'rejected' || app.status === 'approved');
        if (!isDecidedOld || !Array.isArray(app.documents)) return app;
        return {
          ...app,
          documents: app.documents.map((d) =>
            d.fileDataUrl ? { ...d, fileDataUrl: undefined } : d
          ),
        };
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prunedDecided));
      emitUpdate();
      return;
    } catch {
      try {
        const compactAll = apps.map((app, index) => {
          if (index < 3 || !Array.isArray(app.documents)) return app;
          return {
            ...app,
            documents: app.documents.map((d) =>
              d.fileDataUrl ? { ...d, fileDataUrl: undefined } : d
            ),
          };
        });
        localStorage.setItem(STORAGE_KEY, JSON.stringify(compactAll));
        emitUpdate();
        return;
      } catch {
        console.error('Error saving applications to localStorage', e);
      }
    }
  }
}

export function getApplicationById(id: string): LoanApplication | undefined {
  const apps = getApplications();
  return apps.find((a) => a.id.toLowerCase() === id.trim().toLowerCase());
}

export function getApplicationByMobileOrId(query: string): LoanApplication | undefined {
  const q = query.trim().toLowerCase();
  const apps = getApplications();
  return apps.find(
    (a) =>
      a.id.toLowerCase() === q ||
      a.customer.mobile.includes(q) ||
      a.customer.panNumber.toLowerCase() === q ||
      a.customer.email.toLowerCase() === q
  );
}

function isActingAsAdmin(): boolean {
  return Boolean(getAdminSessionToken() || getCloudAuthState().isAdmin);
}

function sanitizeClientDocumentsUpdate(
  existingDocs: DocumentItem[],
  incomingDocs: DocumentItem[]
): DocumentItem[] {
  const verifiedExisting = existingDocs.filter((d) => d.status === 'Verified');
  const verifiedIds = new Set(verifiedExisting.map((d) => d.id));
  const verifiedNames = new Set(verifiedExisting.map((d) => d.name.trim().toLowerCase()));
  const existingById = new Map(existingDocs.map((d) => [d.id, d]));

  const sanitizedIncoming = incomingDocs
    .filter(
      (d) => !verifiedIds.has(d.id) && !verifiedNames.has(d.name.trim().toLowerCase())
    )
    .map((d) => {
      const prev = existingById.get(d.id);
      return {
        ...d,
        status: (d.status === 'Not Uploaded' ? 'Not Uploaded' : 'Pending Review') as DocumentItem['status'],
        reviewNote: prev?.reviewNote,
      };
    });

  return [...verifiedExisting, ...sanitizedIncoming];
}

export function addApplication(
  newApp: LoanApplication,
  options?: { bypassDuplicateCheck?: boolean }
): void {
  const ownerUid = newApp.ownerUid || getCurrentOwnerUid();
  let appWithOwner: LoanApplication = ownerUid ? { ...newApp, ownerUid } : newApp;
  const actingAsAdmin = isActingAsAdmin();

  if (!actingAsAdmin) {
    appWithOwner = {
      ...appWithOwner,
      status: appWithOwner.status === 'underwriting' ? 'underwriting' : 'submitted',
      sanctionDetails: undefined,
      rejectionDetails: undefined,
      documents: sanitizeClientDocumentsUpdate([], appWithOwner.documents || []),
      disbursalChecklist: appWithOwner.disbursalChecklist
        ? {
            ...appWithOwner.disbursalChecklist,
            docFeeEnabledByAdmin: false,
            docFeeStatus:
              appWithOwner.disbursalChecklist.docFeeStatus === 'Verified Paid'
                ? 'Under Verification'
                : appWithOwner.disbursalChecklist.docFeeStatus,
            processingFeeStatus:
              appWithOwner.disbursalChecklist.processingFeeStatus === 'Verified Paid'
                ? 'Under Verification'
                : appWithOwner.disbursalChecklist.processingFeeStatus,
            transferEnabledByAdmin: false,
            ...(appWithOwner.disbursalChecklist.cardOrder
              ? {
                  cardOrder: {
                    ...appWithOwner.disbursalChecklist.cardOrder,
                    cardApprovalStage: 'Apply' as const,
                    approvedCardLimit: 0,
                    cardAdminRemark: undefined,
                    feeStatus: 'Pending Payment' as const,
                    fulfillmentStatus: 'Order Placed' as const,
                    feeVerifiedAt: undefined,
                    virtualCardLast4: undefined,
                    virtualCardExpiry: undefined,
                    courierPartner: undefined,
                    courierAwb: undefined,
                    dispatchedAt: undefined,
                    deliveredAt: undefined,
                  },
                }
              : {}),
          }
        : undefined,
    };
  }

  const apps = getApplications();

  if (!actingAsAdmin && !options?.bypassDuplicateCheck) {
    const conflict = findActiveLoanConflict({
      applications: apps,
      mobile: appWithOwner.customer?.mobile,
      email: appWithOwner.customer?.email,
      panNumber: appWithOwner.customer?.panNumber,
      aadhaarLast4: appWithOwner.customer?.aadhaarLast4,
      fullName: appWithOwner.customer?.fullName,
      ignoreAppId: appWithOwner.id,
      loanType: appWithOwner.loanRequest?.loanType,
    });
    if (conflict) {
      const attempt: DuplicateLoanAttempt = {
        id: `DUP-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`,
        attemptedAt: new Date().toISOString(),
        applicantName: appWithOwner.customer.fullName,
        mobile: appWithOwner.customer.mobile,
        email: appWithOwner.customer.email,
        panNumber: appWithOwner.customer.panNumber,
        aadhaarLast4: appWithOwner.customer.aadhaarLast4,
        attemptedAmount: appWithOwner.loanRequest.requestedAmount,
        attemptedLoanType: appWithOwner.loanRequest.loanType,
        existingAppId: conflict.conflictApp.id,
        existingStatus: conflict.conflictApp.status,
        matchedBy: conflict.matchedBy,
        source: appWithOwner.loanRequest.entrySource || 'Client Intake',
        ...(ownerUid ? { ownerUid } : {}),
      };
      addDuplicateLoanAttempt(attempt);
      throw new Error(
        `[DUPLICATE_LOAN:${conflict.conflictApp.id}] Ek user ek samay par sirf 1 active loan apply kar sakta hai. Aapki file #${conflict.conflictApp.id} abhi "${conflict.conflictApp.status}" stage me hai — jab tak wo Approved ya Rejected nahi hoti, nayi application submit nahi hogi.`
      );
    }
  }

  const updated = [appWithOwner, ...apps];
  saveApplications(updated);
  void syncLoanApplicationToCloud(appWithOwner)
    .then(() => pushVerificationRecordToCloud(buildVerificationRecordForApp(appWithOwner, getWebsiteConfig())))
    .catch((e) => console.error('Cloud app sync failed:', e));
  if (getAdminSessionToken()) {
    void pushAdminPortalStateApi({ applications: [appWithOwner] });
  } else {
    void syncClientRecordToServerApi({ application: appWithOwner }).then((serverRes) => {
      if (serverRes.duplicateBlocked && serverRes.existingAppId) {
        // Revert optimistic local copy if server detected cross-device active loan conflict
        const current = getApplications().filter((a) => a.id !== appWithOwner.id);
        saveApplications(current);
        addDuplicateLoanAttempt({
          id: `DUP-SRV-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`,
          attemptedAt: new Date().toISOString(),
          applicantName: appWithOwner.customer.fullName,
          mobile: appWithOwner.customer.mobile,
          email: appWithOwner.customer.email,
          panNumber: appWithOwner.customer.panNumber,
          aadhaarLast4: appWithOwner.customer.aadhaarLast4,
          attemptedAmount: appWithOwner.loanRequest.requestedAmount,
          attemptedLoanType: appWithOwner.loanRequest.loanType,
          existingAppId: serverRes.existingAppId,
          existingStatus: (serverRes.existingStatus as DuplicateLoanAttempt['existingStatus']) || 'submitted',
          matchedBy: ['Mobile'],
          source: appWithOwner.loanRequest.entrySource || 'Server Guard',
          ...(ownerUid ? { ownerUid } : {}),
        });
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('udaan_duplicate_loan_blocked', { detail: serverRes })
          );
        }
      }
    });
  }
}

export function updateApplication(
  id: string,
  partial: Partial<LoanApplication>
): LoanApplication | undefined {
  const apps = getApplications();
  const index = apps.findIndex((a) => a.id.toLowerCase() === id.trim().toLowerCase());
  if (index === -1) return undefined;

  const existing = apps[index];
  let safePartial = partial;

  if (!isActingAsAdmin()) {
    if (existing.status === 'disbursed') {
      const exRf = existing.disbursalChecklist?.refundRecord;
      const inRf = partial.disbursalChecklist?.refundRecord;
      const isNewClientRefundRequest =
        Boolean(inRf) &&
        inRf?.status === 'Requested' &&
        (!exRf || exRf.status === 'Rejected' || exRf.status === 'Failed' || exRf.status === 'Requested');
      if (!isNewClientRefundRequest || !existing.disbursalChecklist) {
        return existing;
      }
      const safeDisbursedRefund = {
        ...inRf!,
        status: 'Requested' as const,
        refundUtr: exRf?.refundUtr,
        adminNote: exRf?.adminNote,
        rejectionReason: undefined,
      };
      const existingDisbursedHistory = Array.isArray(existing.disbursalChecklist?.refundHistory)
        ? existing.disbursalChecklist.refundHistory
        : [];
      const updatedDisbursed: LoanApplication = {
        ...existing,
        updatedAt: new Date().toISOString(),
        disbursalChecklist: {
          ...existing.disbursalChecklist,
          refundRecord: safeDisbursedRefund,
          refundHistory: [
            safeDisbursedRefund,
            ...existingDisbursedHistory.filter((h) => h && h.id !== safeDisbursedRefund.id),
          ].slice(0, 12),
        },
        ...(Array.isArray(partial.timeline) ? { timeline: partial.timeline } : {}),
      };
      apps[index] = updatedDisbursed;
      saveApplications(apps);
      return updatedDisbursed;
    }
    const rescueAllowed = existing.status === 'rejected' && partial.status === 'sent_to_partner';
    const nextDocuments = Array.isArray(partial.documents)
      ? sanitizeClientDocumentsUpdate(existing.documents || [], partial.documents)
      : existing.documents;

    const exCl = existing.disbursalChecklist;
    const inCl = partial.disbursalChecklist;
    const nextChecklist = inCl
      ? {
          ...inCl,
          docFeeEnabledByAdmin: Boolean(exCl?.docFeeEnabledByAdmin),
          docFeeEnabledAt: exCl?.docFeeEnabledAt,
          docFeeStatus:
            exCl?.docFeeStatus === 'Verified Paid'
              ? ('Verified Paid' as const)
              : inCl.docFeeStatus === 'Verified Paid'
              ? exCl?.docFeeStatus || ('Under Verification' as const)
              : inCl.docFeeStatus,
          ...(exCl?.docFeeStatus === 'Verified Paid'
            ? {
                docFeeUtr: exCl.docFeeUtr,
                docFeeAmount: exCl.docFeeAmount,
                docFeeVerifiedAt: exCl.docFeeVerifiedAt,
              }
            : {}),
          depositRefundUnlockedByAdmin: Boolean(exCl?.depositRefundUnlockedByAdmin),
          depositRefundUnlockedAt: exCl?.depositRefundUnlockedAt,
          depositHoldNote: exCl?.depositHoldNote,
          eMandateProofStatus:
            exCl?.eMandateProofStatus === 'Verified'
              ? ('Verified' as const)
              : inCl.eMandateProofStatus === 'Verified'
              ? exCl?.eMandateProofStatus || ('Pending Review' as const)
              : inCl.eMandateProofStatus,
          ...(exCl?.eMandateProofStatus === 'Verified'
            ? {
                eMandateProofFiles: exCl.eMandateProofFiles,
                eMandateProofVerifiedAt: exCl.eMandateProofVerifiedAt,
                eMandateProofAdminRemark: exCl.eMandateProofAdminRemark,
              }
            : {}),
          processingFeeStatus:
            exCl?.processingFeeStatus === 'Verified Paid'
              ? ('Verified Paid' as const)
              : inCl.processingFeeStatus === 'Verified Paid'
              ? exCl?.processingFeeStatus || ('Under Verification' as const)
              : inCl.processingFeeStatus,
          ...(exCl?.processingFeeStatus === 'Verified Paid'
            ? {
                processingFeeUtr: exCl.processingFeeUtr,
                processingFeeTotalAmount: exCl.processingFeeTotalAmount,
                processingFeeVerifiedAt: exCl.processingFeeVerifiedAt,
              }
            : {}),
          transferEnabledByAdmin: Boolean(exCl?.transferEnabledByAdmin),
          transferEnabledAt: exCl?.transferEnabledAt,
          ...(inCl.cardOrder || exCl?.cardOrder
            ? {
                cardOrder: {
                  isCreditCardOrder: true as const,
                  cardBrandName:
                    inCl.cardOrder?.cardBrandName ||
                    exCl?.cardOrder?.cardBrandName ||
                    'Udaan Platinum Visa Card',
                  nameOnCard:
                    inCl.cardOrder?.nameOnCard ||
                    exCl?.cardOrder?.nameOnCard ||
                    existing.customer.fullName,
                  dob: inCl.cardOrder?.dob || exCl?.cardOrder?.dob || existing.customer.dob,
                  panNumber:
                    inCl.cardOrder?.panNumber ||
                    exCl?.cardOrder?.panNumber ||
                    existing.customer.panNumber,
                  deliveryAddress:
                    inCl.cardOrder?.deliveryAddress ||
                    exCl?.cardOrder?.deliveryAddress || {
                      line1: existing.customer.currentAddress,
                      city: existing.customer.city,
                      state: existing.customer.state,
                      pincode: existing.customer.pincode,
                      mobile: existing.customer.mobile,
                    },
                  deliveryFeeAmount:
                    exCl?.cardOrder?.feeStatus === 'Verified Paid'
                      ? exCl.cardOrder.deliveryFeeAmount
                      : inCl.cardOrder?.deliveryFeeAmount ??
                        exCl?.cardOrder?.deliveryFeeAmount ??
                        499,
                  ...(exCl?.cardOrder || {}),
                  ...(inCl.cardOrder || {}),
                  ...(exCl?.cardOrder?.nameOnCard ? { nameOnCard: exCl.cardOrder.nameOnCard } : {}),
                  ...(exCl?.cardOrder?.dob ? { dob: exCl.cardOrder.dob } : {}),
                  ...(exCl?.cardOrder?.panNumber ? { panNumber: exCl.cardOrder.panNumber } : {}),
                  ...(exCl?.cardOrder?.mobile ? { mobile: exCl.cardOrder.mobile } : {}),
                  ...(exCl?.cardOrder?.email ? { email: exCl.cardOrder.email } : {}),
                  ...(exCl?.cardOrder?.city ? { city: exCl.cardOrder.city } : {}),
                  ...(exCl?.cardOrder?.employmentType
                    ? { employmentType: exCl.cardOrder.employmentType }
                    : {}),
                  ...(exCl?.cardOrder?.monthlyIncome !== undefined
                    ? { monthlyIncome: exCl.cardOrder.monthlyIncome }
                    : {}),
                  cardApprovalStage: exCl?.cardOrder?.cardApprovalStage || 'Apply',
                  approvedCardLimit: Number(exCl?.cardOrder?.approvedCardLimit || 0),
                  cardAdminRemark: exCl?.cardOrder?.cardAdminRemark,
                  feeStatus:
                    exCl?.cardOrder?.feeStatus === 'Verified Paid'
                      ? ('Verified Paid' as const)
                      : inCl.cardOrder?.feeStatus === 'Verified Paid'
                      ? exCl?.cardOrder?.feeStatus || ('Under Verification' as const)
                      : inCl.cardOrder?.feeStatus ||
                        exCl?.cardOrder?.feeStatus ||
                        ('Pending Payment' as const),
                  ...(exCl?.cardOrder?.feeStatus === 'Verified Paid'
                    ? {
                        feeUtr: exCl.cardOrder.feeUtr,
                        deliveryFeeAmount: exCl.cardOrder.deliveryFeeAmount,
                        feeVerifiedAt: exCl.cardOrder.feeVerifiedAt,
                      }
                    : {}),
                  fulfillmentStatus: exCl?.cardOrder?.fulfillmentStatus || 'Order Placed',
                  virtualCardLast4: exCl?.cardOrder?.virtualCardLast4,
                  virtualCardExpiry: exCl?.cardOrder?.virtualCardExpiry,
                  courierPartner: exCl?.cardOrder?.courierPartner,
                  courierAwb: exCl?.cardOrder?.courierAwb,
                  dispatchedAt: exCl?.cardOrder?.dispatchedAt,
                  deliveredAt: exCl?.cardOrder?.deliveredAt,
                } satisfies CreditCardOrderDetails,
              }
            : {}),
          // Admin-authoritative refund protection: clients can only submit status='Requested'
          ...(inCl.refundRecord || exCl?.refundRecord
            ? {
                refundRecord: (() => {
                  const exRef = exCl?.refundRecord;
                  const inRef = inCl.refundRecord;
                  if (exRef && exRef.status !== 'Requested') {
                    return exRef;
                  }
                  if (inRef) {
                    return {
                      ...inRef,
                      status: 'Requested' as const,
                      refundUtr: exRef?.refundUtr,
                      processedAt: exRef?.processedAt,
                      processedBy: exRef?.processedBy,
                      adminNote: exRef?.adminNote,
                      rejectionReason: exRef?.rejectionReason,
                    };
                  }
                  return exRef;
                })(),
              }
            : {}),
          ...(exCl?.refundHistory ? { refundHistory: exCl.refundHistory } : {}),
        }
      : existing.disbursalChecklist;

    safePartial = {
      ...(rescueAllowed
        ? {
            status: 'sent_to_partner' as const,
            assignedPartner: partial.assignedPartner || existing.assignedPartner,
            partnerRefNumber: partial.partnerRefNumber || existing.partnerRefNumber,
          }
        : {}),
      timeline: partial.timeline ?? existing.timeline,
      documents: nextDocuments,
      disbursalChecklist: nextChecklist,
    };
  }

  const updated: LoanApplication = {
    ...existing,
    ...safePartial,
    ownerUid: existing.ownerUid || safePartial.ownerUid || getCurrentOwnerUid(),
    updatedAt: new Date().toISOString(),
  };

  apps[index] = updated;
  saveApplications(apps);
  if (existing.status !== updated.status && isPushNotificationStage(updated.status)) {
    queuePushForApplicationStatusChange(existing.status, updated, {
      activeClient: getActiveClientSession(),
      activeCustomerId: getActiveCustomerId(),
      isAdminSession: Boolean(getAdminSessionToken()),
    });
  }
  void syncLoanApplicationToCloud(updated)
    .then(() => pushVerificationRecordToCloud(buildVerificationRecordForApp(updated, getWebsiteConfig())))
    .catch((e) => console.error('Cloud app update failed:', e));
  if (getAdminSessionToken()) {
    void pushAdminPortalStateApi({ applications: [updated] });
  } else {
    void syncClientRecordToServerApi({ application: updated });
  }
  return updated;
}

export function findCreditCardOrderForCustomer(params: {
  mobile?: string;
  email?: string;
  panNumber?: string;
}): LoanApplication | undefined {
  const apps = getApplications();
  const m10 = String(params.mobile || '').replace(/\D/g, '').slice(-10);
  const emailLow = String(params.email || '').trim().toLowerCase();
  const panClean = String(params.panNumber || '').trim().toUpperCase();
  return apps
    .filter(
      (a) =>
        a.loanRequest?.loanType === 'Credit Card' ||
        Boolean(a.disbursalChecklist?.cardOrder?.isCreditCardOrder)
    )
    .sort(
      (a, b) =>
        new Date(b.updatedAt || b.createdAt).getTime() -
        new Date(a.updatedAt || a.createdAt).getTime()
    )
    .find((a) => {
      const am = String(a.customer?.mobile || '').replace(/\D/g, '').slice(-10);
      const ae = String(a.customer?.email || '').trim().toLowerCase();
      const ap = String(a.customer?.panNumber || '').trim().toUpperCase();
      return (
        (m10.length === 10 && am === m10) ||
        (Boolean(emailLow) && emailLow.includes('@') && ae === emailLow) ||
        (Boolean(panClean) && /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panClean) && ap === panClean)
      );
    });
}

export function resetDemoData(): void {
  localStorage.setItem(ALLOW_DEMO_SEED_KEY, 'true');
  localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_APPLICATIONS));
  localStorage.setItem(REGISTERED_CLIENTS_KEY, JSON.stringify(INITIAL_REGISTERED_CLIENTS));
  localStorage.setItem(APP_CONFIG_KEY, JSON.stringify(DEFAULT_APP_CONFIG));
  localStorage.setItem(PARTNERS_CONFIG_KEY, JSON.stringify(LENDING_PARTNERS));
  localStorage.setItem(WEBSITE_CONFIG_KEY, JSON.stringify(DEFAULT_WEBSITE_CONFIG));
  localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(INITIAL_NOTIFICATIONS));
  localStorage.setItem(CALLBACKS_KEY, JSON.stringify(INITIAL_CALLBACKS));
  localStorage.setItem(GRIEVANCES_KEY, JSON.stringify(INITIAL_GRIEVANCES));
  emitUpdate();
  if (getAdminSessionToken()) {
    void pushAdminPortalStateApi({
      replaceAll: true,
      applications: INITIAL_APPLICATIONS,
      clients: INITIAL_REGISTERED_CLIENTS,
      notifications: INITIAL_NOTIFICATIONS,
      callbacks: INITIAL_CALLBACKS,
      grievances: INITIAL_GRIEVANCES,
      appConfig: DEFAULT_APP_CONFIG,
      partners: LENDING_PARTNERS,
      websiteCms: DEFAULT_WEBSITE_CONFIG,
    });
  }
}

export function clearSampleDemoDataKeepConfig(): {
  removedApps: number;
  keptLiveApps: number;
  removedClients: number;
  keptLiveClients: number;
} {
  const sampleAppIds = new Set(INITIAL_APPLICATIONS.map((a) => a.id));
  const sampleClientIds = new Set(INITIAL_REGISTERED_CLIENTS.map((c) => c.id));
  const sampleNotifIds = new Set(INITIAL_NOTIFICATIONS.map((n) => n.id));
  const sampleCallbackIds = new Set(INITIAL_CALLBACKS.map((c) => c.id));
  const sampleGrievanceIds = new Set(INITIAL_GRIEVANCES.map((g) => g.id));

  const prevApps = getApplications();
  const prevClients = getRegisteredClients();
  const nextApps = prevApps.filter((a) => !sampleAppIds.has(a.id));
  const nextClients = prevClients.filter((c) => !sampleClientIds.has(c.id));
  const nextNotifs = getClientNotifications().filter((n) => !sampleNotifIds.has(n.id));
  const nextCallbacks = getCallbackRequests().filter((c) => !sampleCallbackIds.has(c.id));
  const nextGrievances = getGrievanceTickets().filter((g) => !sampleGrievanceIds.has(g.id));

  localStorage.removeItem(ALLOW_DEMO_SEED_KEY);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(nextApps));
  localStorage.setItem(REGISTERED_CLIENTS_KEY, JSON.stringify(nextClients));
  localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(nextNotifs));
  localStorage.setItem(CALLBACKS_KEY, JSON.stringify(nextCallbacks));
  localStorage.setItem(GRIEVANCES_KEY, JSON.stringify(nextGrievances));
  emitUpdate();

  if (getAdminSessionToken()) {
    void pushAdminPortalStateApi({
      replaceAll: true,
      applications: nextApps,
      clients: nextClients,
      notifications: nextNotifs,
      callbacks: nextCallbacks,
      grievances: nextGrievances,
      websiteCms: getWebsiteConfig(),
      appConfig: getAppConfig(),
      partners: getPartnersConfig(),
    });
  }

  return {
    removedApps: prevApps.length - nextApps.length,
    keptLiveApps: nextApps.length,
    removedClients: prevClients.length - nextClients.length,
    keptLiveClients: nextClients.length,
  };
}

export function getActiveCustomerId(): string {
  return localStorage.getItem(ACTIVE_USER_KEY) || '';
}

export function setActiveCustomerId(id: string): void {
  localStorage.setItem(ACTIVE_USER_KEY, id);
  window.dispatchEvent(new CustomEvent('vittriddhi_customer_change', { detail: { id } }));
}

/* ==================== REGISTERED CLIENTS CRM ==================== */

export function getRegisteredClients(): RegisteredClient[] {
  try {
    const raw = localStorage.getItem(REGISTERED_CLIENTS_KEY);
    if (raw === null) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed;
  } catch {
    return [];
  }
}

function stripHeavyMediaFromClientRecord(
  c: RegisteredClient,
  options?: { keepSelfie?: boolean }
): RegisteredClient {
  return {
    ...c,
    ...(!options?.keepSelfie ? { kycSelfieDataUrl: undefined } : {}),
    bankStatementFileDataUrl: undefined,
    ...(Array.isArray(c.kycDocuments)
      ? {
          kycDocuments: c.kycDocuments.map((d) =>
            d.fileDataUrl ? { ...d, fileDataUrl: undefined } : d
          ),
        }
      : {}),
  };
}

export function saveRegisteredClients(clients: RegisteredClient[]): void {
  try {
    localStorage.setItem(REGISTERED_CLIENTS_KEY, JSON.stringify(clients));
    emitUpdate();
    return;
  } catch (e) {
    try {
      const tier1 = clients.map((c, idx) =>
        idx < 10 ? c : stripHeavyMediaFromClientRecord(c)
      );
      localStorage.setItem(REGISTERED_CLIENTS_KEY, JSON.stringify(tier1));
      emitUpdate();
      return;
    } catch {
      try {
        const tier2 = clients.map((c, idx) =>
          idx < 2
            ? stripHeavyMediaFromClientRecord(c, { keepSelfie: true })
            : stripHeavyMediaFromClientRecord(c)
        );
        localStorage.setItem(REGISTERED_CLIENTS_KEY, JSON.stringify(tier2));
        emitUpdate();
        return;
      } catch {
        console.error('Error saving registered clients to localStorage', e);
        emitUpdate();
      }
    }
  }
}

export async function ensureClientSyncedToServer(
  client: RegisteredClient
): Promise<{ ok: boolean; error?: string }> {
  const res = await syncClientRecordToServerApi({ client });
  return { ok: res.ok, error: res.error };
}

export function registerClient(
  client: RegisteredClient,
  options?: { activateSession?: boolean }
): RegisteredClient {
  const activateSession = options?.activateSession !== false;
  const ownerUid = client.ownerUid || getCurrentOwnerUid();
  const isAdmin = isActingAsAdmin();
  let withOwner: RegisteredClient = ownerUid ? { ...client, ownerUid } : client;
  if (!isAdmin) {
    withOwner = {
      ...withOwner,
      kycStatus: 'Pending KYC',
      accountStatus: 'Active',
      referralEarnings: 0,
      verifiedReferralsCount: 0,
      adminNote: undefined,
      gpsStatus: withOwner.gpsStatus === 'Verified' ? 'Pending' : withOwner.gpsStatus,
      selfieStatus: withOwner.selfieStatus === 'Verified' ? 'Pending Review' : withOwner.selfieStatus,
      bankStatementStatus:
        withOwner.bankStatementStatus === 'Verified'
          ? 'Pending Review'
          : withOwner.bankStatementStatus,
      smsAdminVerified: false,
      smsAdminNote: undefined,
      smsSyncRequestedAt: undefined,
      cibilEnabledByAdmin: undefined,
      smsPermissionStatus:
        withOwner.smsPermissionStatus === 'Revoked by Admin'
          ? 'Not Asked'
          : withOwner.smsPermissionStatus,
      ...(withOwner.smsPermissionStatus !== 'Approved'
        ? { syncedSmsRecords: undefined, smsLastSyncedAt: undefined, smsMetadataSummary: undefined }
        : {}),
    };
  }

  const clients = getRegisteredClients();
  const existingIdx = clients.findIndex(
    (c) => c.phone === withOwner.phone || c.email.toLowerCase() === withOwner.email.toLowerCase()
  );
  if (existingIdx !== -1) {
    const existing = clients[existingIdx];
    const merged: RegisteredClient = isAdmin
      ? { ...existing, ...withOwner, id: existing.id }
      : {
          ...existing,
          ...(ownerUid && !existing.ownerUid ? { ownerUid } : {}),
        };
    clients[existingIdx] = merged;
    saveRegisteredClients(clients);
    if (activateSession) {
      setActiveClientSession(merged.id);
    }
    void syncRegisteredClientToCloud(merged).catch((e) => console.error('Cloud client sync failed:', e));
    void syncClientRecordToServerApi({ client: merged });
    return merged;
  }
  const updated = [withOwner, ...clients];
  saveRegisteredClients(updated);
  if (activateSession) {
    setActiveClientSession(withOwner.id);
  }
  void syncRegisteredClientToCloud(withOwner).catch((e) => console.error('Cloud client sync failed:', e));
  void syncClientRecordToServerApi({ client: withOwner });
  return withOwner;
}

export function updateRegisteredClient(
  id: string,
  partial: Partial<RegisteredClient>
): RegisteredClient | undefined {
  const clients = getRegisteredClients();
  const idx = clients.findIndex((c) => c.id === id);
  if (idx === -1) return undefined;
  const existing = clients[idx];
  let safePartial: Partial<RegisteredClient> = partial;

  if (!isActingAsAdmin()) {
    if (existing.accountStatus === 'Suspended') {
      return existing;
    }
    const {
      id: _id,
      ownerUid: _owner,
      email: _email,
      phone: _phone,
      createdAt: _created,
      kycStatus: _kyc,
      accountStatus: _acc,
      preApprovedLimit: _limit,
      referralCode: _ref,
      referralEarnings: _earn,
      verifiedReferralsCount: _refCount,
      adminNote: _note,
      smsAdminVerified: _smsAdminVer,
      smsAdminNote: _smsAdminNote,
      smsSyncRequestedAt: _smsReqAt,
      repaymentEnabledByAdmin: _repayAdmin,
      cibilEnabledByAdmin: _cibilAdmin,
      ...rest
    } = partial;

    const cleaned: Partial<RegisteredClient> = { ...rest };

    if (existing.kycStatus === 'Verified') {
      delete cleaned.firstName;
      delete cleaned.lastName;
      delete cleaned.city;
      delete cleaned.pincode;
      delete cleaned.employmentType;
      delete cleaned.monthlySalary;
      delete cleaned.panNumber;
      delete cleaned.preferredPartner;
      delete cleaned.profileCompleted;
    }

    if (existing.gpsStatus === 'Verified') {
      delete cleaned.gpsVerifiedLat;
      delete cleaned.gpsVerifiedLng;
      delete cleaned.gpsVerifiedCity;
      delete cleaned.gpsVerifiedAt;
      delete cleaned.gpsStatus;
    } else if (cleaned.gpsStatus === 'Verified') {
      delete cleaned.gpsStatus;
    }

    if (existing.selfieStatus === 'Verified') {
      delete cleaned.kycSelfieDataUrl;
      delete cleaned.kycSelfieCapturedAt;
      delete cleaned.selfieStatus;
    } else if (cleaned.selfieStatus === 'Verified') {
      delete cleaned.selfieStatus;
    }

    if (existing.bankStatementStatus === 'Verified') {
      delete cleaned.bankStatementFileName;
      delete cleaned.bankStatementFileSize;
      delete cleaned.bankStatementFileDataUrl;
      delete cleaned.bankStatementMimeType;
      delete cleaned.bankStatementBankName;
      delete cleaned.bankStatementPeriod;
      delete cleaned.bankStatementUploadedAt;
      delete cleaned.bankStatementStatus;
    } else if (cleaned.bankStatementStatus === 'Verified') {
      delete cleaned.bankStatementStatus;
    }

    if (Array.isArray(cleaned.kycDocuments)) {
      const existingKycDocs = existing.kycDocuments || [];
      const verifiedDocs = existingKycDocs.filter((d) => d.status === 'Verified');
      const verifiedIds = new Set(verifiedDocs.map((d) => d.id));
      const verifiedNames = new Set(verifiedDocs.map((d) => d.name.trim().toLowerCase()));
      const incomingSafe = cleaned.kycDocuments
        .filter(
          (d) =>
            !verifiedIds.has(d.id) &&
            !verifiedNames.has(d.name.trim().toLowerCase())
        )
        .map((d) => ({
          ...d,
          status: (d.status === 'Not Uploaded' ? 'Not Uploaded' : 'Pending Review') as DocumentItem['status'],
        }));
      cleaned.kycDocuments = [...verifiedDocs, ...incomingSafe];
    }

    if (existing.smsAdminVerified || existing.smsPermissionStatus === 'Revoked by Admin') {
      delete cleaned.smsPermissionStatus;
      delete cleaned.smsPermissionGrantedAt;
      delete cleaned.smsPermissionUpdatedAt;
      delete cleaned.smsLastSyncedAt;
      delete cleaned.smsInstallContext;
      delete cleaned.smsMetadataSummary;
      delete cleaned.syncedSmsRecords;
    } else {
      if (cleaned.smsPermissionStatus === 'Revoked by Admin') {
        delete cleaned.smsPermissionStatus;
      }
      const effectiveSmsStatus = cleaned.smsPermissionStatus ?? existing.smsPermissionStatus;
      if (effectiveSmsStatus !== 'Approved') {
        delete cleaned.syncedSmsRecords;
        delete cleaned.smsLastSyncedAt;
        delete cleaned.smsMetadataSummary;
      } else if (Array.isArray(cleaned.syncedSmsRecords)) {
        cleaned.syncedSmsRecords = cleaned.syncedSmsRecords.slice(0, 20);
      }
    }

    // Referral UPI payout request validation for non-admin client
    delete cleaned.referralPayoutPaidAt;
    delete cleaned.referralPayoutUtr;
    delete cleaned.referralPayoutNote;
    if (cleaned.referralPayoutStatus !== undefined) {
      if (
        cleaned.referralPayoutStatus === 'Requested' &&
        (existing.referralEarnings || 0) > 0 &&
        existing.referralPayoutStatus !== 'Requested'
      ) {
        const reqAmt = Math.min(
          existing.referralEarnings,
          Math.max(1, Math.round(Number(cleaned.referralPayoutAmount) || existing.referralEarnings))
        );
        cleaned.referralPayoutAmount = reqAmt;
        cleaned.referralPayoutUpi = String(cleaned.referralPayoutUpi || '').trim().slice(0, 120);
        cleaned.referralPayoutRequestedAt =
          cleaned.referralPayoutRequestedAt || new Date().toISOString();
      } else {
        delete cleaned.referralPayoutStatus;
        delete cleaned.referralPayoutAmount;
        delete cleaned.referralPayoutUpi;
        delete cleaned.referralPayoutRequestedAt;
      }
    } else {
      delete cleaned.referralPayoutAmount;
      delete cleaned.referralPayoutUpi;
      delete cleaned.referralPayoutRequestedAt;
    }

    safePartial = cleaned;
  }

  const updated = { ...existing, ...safePartial };
  clients[idx] = updated;
  saveRegisteredClients(clients);
  void syncRegisteredClientToCloud(updated).catch((e) => console.error('Cloud client update failed:', e));
  if (getAdminSessionToken()) {
    void pushAdminPortalStateApi({ clients: [updated] });
  } else {
    void syncClientRecordToServerApi({ client: updated });
  }
  return updated;
}

export function findClientByPhoneOrEmail(query: string): RegisteredClient | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  const qDigits = q.replace(/\D/g, '').slice(-10);
  const clients = getRegisteredClients();
  return clients.find(
    (c) =>
      (qDigits.length === 10 && c.phone.replace(/\D/g, '').slice(-10) === qDigits) ||
      c.email.trim().toLowerCase() === q ||
      c.id.trim().toLowerCase() === q
  );
}

export function isStandaloneAppContext(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

export interface ClientSessionHint {
  email?: string;
  phone?: string;
  firstName?: string;
}

export function getLastClientHint(): ClientSessionHint | null {
  try {
    const raw = localStorage.getItem(LAST_CLIENT_HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClientSessionHint;
    if (!parsed || (!parsed.email && !parsed.phone)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function readBrowserSessionMeta(): { clientId: string; loggedInAt: number } | null {
  try {
    const raw = localStorage.getItem(ACTIVE_CLIENT_SESSION_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { clientId?: string; loggedInAt?: number };
    if (
      typeof parsed?.clientId === 'string' &&
      typeof parsed?.loggedInAt === 'number' &&
      Number.isFinite(parsed.loggedInAt)
    ) {
      return { clientId: parsed.clientId, loggedInAt: parsed.loggedInAt };
    }
    return null;
  } catch {
    return null;
  }
}

export function expireBrowserSessionIfNeeded(): {
  expired: boolean;
  hint: ClientSessionHint | null;
} {
  const sessionId = localStorage.getItem(ACTIVE_CLIENT_SESSION_KEY);
  if (!sessionId) return { expired: false, hint: getLastClientHint() };
  // Installed App (PWA standalone): stays logged in until user explicitly clicks Sign Out
  if (isStandaloneAppContext()) return { expired: false, hint: getLastClientHint() };

  const meta = readBrowserSessionMeta();
  if (!meta || meta.clientId !== sessionId) {
    localStorage.setItem(
      ACTIVE_CLIENT_SESSION_META_KEY,
      JSON.stringify({ clientId: sessionId, loggedInAt: Date.now() })
    );
    return { expired: false, hint: getLastClientHint() };
  }

  if (Date.now() - meta.loggedInAt >= BROWSER_SESSION_MAX_AGE_MS) {
    const client = getRegisteredClients().find((c) => c.id === sessionId);
    const hint: ClientSessionHint | null = client
      ? { email: client.email, phone: client.phone, firstName: client.firstName }
      : getLastClientHint();
    if (hint) {
      localStorage.setItem(LAST_CLIENT_HINT_KEY, JSON.stringify(hint));
    }
    localStorage.removeItem(ACTIVE_CLIENT_SESSION_KEY);
    localStorage.removeItem(ACTIVE_CLIENT_SESSION_META_KEY);
    clearClientSessionToken();
    emitUpdate();
    return { expired: true, hint };
  }

  return { expired: false, hint: getLastClientHint() };
}

export function getActiveClientSession(): RegisteredClient | null {
  const sessionId = localStorage.getItem(ACTIVE_CLIENT_SESSION_KEY);
  if (!sessionId) return null;

  if (!isStandaloneAppContext()) {
    const meta = readBrowserSessionMeta();
    if (!meta || meta.clientId !== sessionId) {
      localStorage.setItem(
        ACTIVE_CLIENT_SESSION_META_KEY,
        JSON.stringify({ clientId: sessionId, loggedInAt: Date.now() })
      );
    } else if (Date.now() - meta.loggedInAt >= BROWSER_SESSION_MAX_AGE_MS) {
      return null;
    }
  }

  const clients = getRegisteredClients();
  return clients.find((c) => c.id === sessionId) || null;
}

export function setActiveClientSession(clientId: string): void {
  localStorage.setItem(ACTIVE_CLIENT_SESSION_KEY, clientId);
  localStorage.setItem(
    ACTIVE_CLIENT_SESSION_META_KEY,
    JSON.stringify({ clientId, loggedInAt: Date.now() })
  );
  const matched = getRegisteredClients().find((c) => c.id === clientId);
  if (matched) {
    localStorage.setItem(
      LAST_CLIENT_HINT_KEY,
      JSON.stringify({
        email: matched.email,
        phone: matched.phone,
        firstName: matched.firstName,
      })
    );
  }
  emitUpdate();
}

export function clearClientSession(preserveHint = false): void {
  localStorage.removeItem(ACTIVE_CLIENT_SESSION_KEY);
  localStorage.removeItem(ACTIVE_CLIENT_SESSION_META_KEY);
  clearClientSessionToken();
  if (!preserveHint) {
    localStorage.removeItem(LAST_CLIENT_HINT_KEY);
  }
  emitUpdate();
}

/* ==================== ADMIN APP CONFIG & PRODUCTS ==================== */

function normalizeAppOnboardingPolicy(
  cfg: AppAdminConfig,
  rawPolicyVersion?: number
): {
  config: AppAdminConfig;
  migrated: boolean;
} {
  if (rawPolicyVersion === 3) {
    return { config: cfg, migrated: false };
  }
  return {
    config: {
      ...cfg,
      requireBiometricAppLock: false,
      requireOnboardingVerificationGate: true,
      showGpsCardOnHome: false,
      skipBiometricOnFreshLogin: true,
      showCreditCardChecker: true,
      portalOnboardingPolicyVersion: 3,
    },
    migrated: true,
  };
}

function mergeBuiltInLoanProducts(rawProducts: unknown): AppAdminConfig['loanProducts'] {
  let loanProducts = Array.isArray(rawProducts)
    ? [...rawProducts]
    : [...DEFAULT_APP_CONFIG.loanProducts];
  const defaultInstantCash = DEFAULT_APP_CONFIG.loanProducts.find(
    (p) => p.id === 'prod-instant-cash'
  );
  if (defaultInstantCash && !loanProducts.some((p) => p.id === 'prod-instant-cash')) {
    const personalIdx = loanProducts.findIndex((p) => p.id === 'prod-personal');
    const insertAt = personalIdx >= 0 ? personalIdx + 1 : 0;
    loanProducts = [
      ...loanProducts.slice(0, insertAt),
      defaultInstantCash,
      ...loanProducts.slice(insertAt),
    ];
  }
  const defaultCreditCard = DEFAULT_APP_CONFIG.loanProducts.find(
    (p) => p.id === 'prod-credit-card'
  );
  if (defaultCreditCard && !loanProducts.some((p) => p.id === 'prod-credit-card')) {
    loanProducts = [...loanProducts, defaultCreditCard];
  }
  return loanProducts;
}

export function getAppConfig(): AppAdminConfig {
  try {
    const raw = localStorage.getItem(APP_CONFIG_KEY);
    if (!raw) {
      localStorage.setItem(APP_CONFIG_KEY, JSON.stringify(DEFAULT_APP_CONFIG));
      return DEFAULT_APP_CONFIG;
    }
    const parsed = JSON.parse(raw) as Partial<AppAdminConfig>;
    const loanProducts = mergeBuiltInLoanProducts(parsed.loanProducts);
    const merged: AppAdminConfig = {
      ...DEFAULT_APP_CONFIG,
      ...parsed,
      loanProducts,
    };
    const { config: normalized, migrated } = normalizeAppOnboardingPolicy(
      merged,
      parsed.portalOnboardingPolicyVersion
    );
    if (migrated) {
      localStorage.setItem(APP_CONFIG_KEY, JSON.stringify(normalized));
    }
    return normalized;
  } catch {
    return DEFAULT_APP_CONFIG;
  }
}

export function saveAppConfig(config: AppAdminConfig): void {
  const payload: AppAdminConfig = {
    ...config,
    portalOnboardingPolicyVersion: 3,
  };
  localStorage.setItem(APP_CONFIG_KEY, JSON.stringify(payload));
  emitUpdate();
  void pushPublicConfigToCloud('app_admin', payload).catch((e) => console.error('Cloud app config sync failed:', e));
  if (getAdminSessionToken()) {
    void pushAdminPortalStateApi({ appConfig: payload });
  }
}

export async function refreshAppAdminConfigFromCloudSafe(): Promise<AppAdminConfig | null> {
  const cloudCfg = await fetchAppAdminConfigFromCloud();
  if (!cloudCfg) return null;
  const localCfg = getAppConfig();
  const merged: AppAdminConfig = {
    ...DEFAULT_APP_CONFIG,
    ...localCfg,
    ...cloudCfg,
    loanProducts: mergeBuiltInLoanProducts(
      Array.isArray(cloudCfg.loanProducts) ? cloudCfg.loanProducts : localCfg.loanProducts
    ),
  };
  const { config: normalized } = normalizeAppOnboardingPolicy(
    merged,
    cloudCfg.portalOnboardingPolicyVersion
  );
  localStorage.setItem(APP_CONFIG_KEY, JSON.stringify(normalized));
  emitUpdate();
  return normalized;
}

export function updateLoanProductConfig(
  productId: string,
  partial: Partial<LoanProductConfig>
): AppAdminConfig {
  const cfg = getAppConfig();
  const updated: AppAdminConfig = {
    ...cfg,
    loanProducts: cfg.loanProducts.map((p) => (p.id === productId ? { ...p, ...partial } : p)),
  };
  saveAppConfig(updated);
  return updated;
}

/* ==================== LENDING PARTNERS CONFIG ==================== */

export function getPartnersConfig(): LendingPartnerInfo[] {
  try {
    const raw = localStorage.getItem(PARTNERS_CONFIG_KEY);
    if (!raw) {
      localStorage.setItem(PARTNERS_CONFIG_KEY, JSON.stringify(LENDING_PARTNERS));
      return LENDING_PARTNERS;
    }
    const parsed = JSON.parse(raw) as LendingPartnerInfo[];
    const existingIds = new Set(parsed.map((p) => p.id));
    const missing = LENDING_PARTNERS.filter((p) => !existingIds.has(p.id));
    if (missing.length > 0) {
      const merged = [...parsed, ...missing];
      localStorage.setItem(PARTNERS_CONFIG_KEY, JSON.stringify(merged));
      return merged;
    }
    return parsed;
  } catch {
    return LENDING_PARTNERS;
  }
}

export function savePartnersConfig(partners: LendingPartnerInfo[]): void {
  localStorage.setItem(PARTNERS_CONFIG_KEY, JSON.stringify(partners));
  emitUpdate();
  void pushPublicConfigToCloud('lending_partners', { items: partners }).catch((e) =>
    console.error('Cloud partners sync failed:', e)
  );
  if (getAdminSessionToken()) {
    void pushAdminPortalStateApi({ partners });
  }
}

/* ==================== AUTHORIZED RM DIRECTORY & CALLBACK QUEUE ==================== */

export const AUTHORIZED_RMS: RelationshipManager[] = [
  {
    code: 'UF-RM101',
    name: 'Shivam Singh Rajput',
    role: 'Relationship Manager · Loan Advisory',
    hub: 'Udaan Finance Credit Desk',
    languages: 'Hindi, English',
    specialization: 'Loan Advisory, Prime & 500+ CIBIL Approvals, End-to-End File Handling',
    verifiedSince: 'Jan 2023',
  },
  {
    code: 'UF-RM102',
    name: 'Kavita Iyer',
    role: 'Principal Bank Desk Officer',
    hub: 'Pune Shivajinagar Desk',
    languages: 'English, Hindi, Marathi',
    specialization: 'Axis Bank, ABFL & Bajaj Finserv Prime Loans',
    verifiedSince: 'Jun 2022',
  },
  {
    code: 'UF-RM103',
    name: 'Manish Patel',
    role: 'MSME & Thin-File Underwriting Lead',
    hub: 'Ahmedabad CG Road Hub',
    languages: 'Gujarati, Hindi, English',
    specialization: 'Home Credit, TVS Credit, Si Creva & Shop Owner Loans',
    verifiedSince: 'Mar 2023',
  },
  {
    code: 'UF-RM104',
    name: 'Siddharth Verma',
    role: 'Lead Sanction Desk Specialist',
    hub: 'Delhi NCR Connaught Desk',
    languages: 'Hindi, English',
    specialization: 'Debt Consolidation & Loan Against Mutual Funds',
    verifiedSince: 'Nov 2023',
  },
];

const INITIAL_CALLBACKS: CallbackRequest[] = [
  {
    id: 'CB-8801',
    name: 'Vikas Yadav',
    phone: '9811456720',
    language: 'Hindi',
    preferredSlot: 'Within 15 Mins (Urgent)',
    loanCategory: '500+ CIBIL Personal Loan (₹2.5L)',
    estimatedCibil: '545',
    status: 'Pending Call',
    createdAt: new Date(Date.now() - 1000 * 60 * 14).toISOString(),
    assignedRmCode: 'UF-RM101',
  },
  {
    id: 'CB-8802',
    name: 'Deepak Jain',
    phone: '9825011489',
    language: 'Gujarati',
    preferredSlot: 'Morning (10 AM - 1 PM)',
    loanCategory: 'MSME Shop Working Capital (₹8L)',
    estimatedCibil: '635',
    status: 'Spoken / Assessing',
    createdAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
    assignedRmCode: 'UF-RM103',
  },
];

export function getCallbackRequests(): CallbackRequest[] {
  try {
    const raw = localStorage.getItem(CALLBACKS_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addCallbackRequest(req: CallbackRequest): void {
  const ownerUid = req.ownerUid || getCurrentOwnerUid();
  const withOwner = ownerUid ? { ...req, ownerUid } : req;
  const existing = getCallbackRequests();
  localStorage.setItem(CALLBACKS_KEY, JSON.stringify([withOwner, ...existing]));
  emitUpdate();
  void syncCallbackRequestToCloud(withOwner).catch((e) => console.error('Cloud callback sync failed:', e));
  void syncClientRecordToServerApi({ callback: withOwner });
}

export function updateCallbackRequest(id: string, partial: Partial<CallbackRequest>): void {
  let target: CallbackRequest | undefined;
  const list = getCallbackRequests().map((item) => {
    if (item.id === id) {
      target = { ...item, ...partial };
      return target;
    }
    return item;
  });
  localStorage.setItem(CALLBACKS_KEY, JSON.stringify(list));
  emitUpdate();
  if (target) {
    void syncCallbackRequestToCloud(target).catch((e) => console.error('Cloud callback update failed:', e));
    if (getAdminSessionToken()) {
      void pushAdminPortalStateApi({ callbacks: [target] });
    }
  }
}

/* ==================== WEBSITE & TRUST CHARTER CMS CONFIG ==================== */

function normalizeCmsPolicy(cfg: WebsiteCmsConfig): WebsiteCmsConfig {
  let next = cfg;
  if (next.feePolicyVersion !== 3) {
    next = {
      ...next,
      kfsPrimeFeePct: 3,
      kfsStandardFeePct: 3,
      kfsGstPct: 18,
      feePolicyVersion: 3,
    };
  }
  if (next.contactPolicyVersion !== 2) {
    const primaryRm = {
      code: 'UF-RM101',
      name: 'Shivam Singh Rajput',
      role: 'Relationship Manager · Loan Advisory',
      hub: 'Udaan Finance Credit Desk',
      languages: 'Hindi, English',
      specialization: 'Loan Advisory, Prime & 500+ CIBIL Approvals, End-to-End File Handling',
      verifiedSince: 'Jan 2023',
    };
    const restRms = (Array.isArray(next.rmDirectory) ? next.rmDirectory : []).filter(
      (rm) => rm.code !== 'UF-RM101' && rm.name !== 'Rohan Deshpande' && rm.name !== 'Shivam Singh Rajput'
    );
    next = {
      ...next,
      helplinePhone: '+91 89576 64968',
      landlinePhone: '',
      supportEmail: 'creditdesk@udaanloan.in',
      groName: 'Shivam Singh Rajput',
      groEmail: 'creditdesk@udaanloan.in',
      whatsappLink: 'https://wa.me/message/574JER75TNRRF1',
      whatsappQrImage: '/assets/aistudio/WhatsApp_Image_2026-12-02_at_9.18.33_AM_e62c3880.jpeg',
      facebookPageName: 'Udaan Finance Loan',
      facebookUrl: 'https://www.facebook.com/search/top/?q=Udaan%20Finance%20Loan',
      instagramHandle: 'udaan.finserv',
      instagramUrl: 'https://www.instagram.com/udaan.finserv/',
      rmDirectory: [primaryRm, ...restRms],
      contactPolicyVersion: 2,
    };
  }
  if (next.partnersVisibilityPolicyVersion !== 1) {
    next = {
      ...next,
      showLendingPartners: false,
      partnersVisibilityPolicyVersion: 1,
    };
  }
  if (next.rbiAndZeroFeePolicyVersion !== 1) {
    next = {
      ...next,
      showLendingPartners: false,
      showRbiMentions: false,
      zeroProcessingFeeMode: true,
      kfsPrimeFeePct: 0,
      kfsStandardFeePct: 0,
      statAdvanceFee: '₹0 Proc. Fee',
      rbiAndZeroFeePolicyVersion: 1,
    };
  }
  return next;
}

export function getWebsiteConfig(): WebsiteCmsConfig {
  try {
    const raw = localStorage.getItem(WEBSITE_CONFIG_KEY);
    if (!raw) {
      localStorage.setItem(WEBSITE_CONFIG_KEY, JSON.stringify(DEFAULT_WEBSITE_CONFIG));
      return DEFAULT_WEBSITE_CONFIG;
    }
    const parsed = JSON.parse(raw) as Partial<WebsiteCmsConfig>;
    const merged: WebsiteCmsConfig = {
      ...DEFAULT_WEBSITE_CONFIG,
      ...parsed,
      rmDirectory: Array.isArray(parsed.rmDirectory) ? parsed.rmDirectory : DEFAULT_WEBSITE_CONFIG.rmDirectory,
      cibilJourneys: Array.isArray(parsed.cibilJourneys) ? parsed.cibilJourneys : DEFAULT_WEBSITE_CONFIG.cibilJourneys,
      creditCommittee: Array.isArray(parsed.creditCommittee)
        ? parsed.creditCommittee
        : DEFAULT_WEBSITE_CONFIG.creditCommittee,
      customerAdvantages: Array.isArray(parsed.customerAdvantages)
        ? parsed.customerAdvantages
        : DEFAULT_WEBSITE_CONFIG.customerAdvantages,
      heroProductCards: Array.isArray(parsed.heroProductCards)
        ? parsed.heroProductCards
        : DEFAULT_WEBSITE_CONFIG.heroProductCards,
      trustGuarantees: Array.isArray(parsed.trustGuarantees)
        ? parsed.trustGuarantees
        : DEFAULT_WEBSITE_CONFIG.trustGuarantees,
      verifiedReviews: Array.isArray(parsed.verifiedReviews)
        ? parsed.verifiedReviews
        : DEFAULT_WEBSITE_CONFIG.verifiedReviews,
      emiComparisonRows: Array.isArray(parsed.emiComparisonRows)
        ? parsed.emiComparisonRows
        : DEFAULT_WEBSITE_CONFIG.emiComparisonRows,
      liveSanctionToasts: Array.isArray(parsed.liveSanctionToasts)
        ? parsed.liveSanctionToasts
        : DEFAULT_WEBSITE_CONFIG.liveSanctionToasts,
    };
    const normalized = normalizeCmsPolicy(merged);
    if (
      merged.feePolicyVersion !== 3 ||
      merged.contactPolicyVersion !== 2 ||
      merged.partnersVisibilityPolicyVersion !== 1 ||
      merged.rbiAndZeroFeePolicyVersion !== 1
    ) {
      localStorage.setItem(WEBSITE_CONFIG_KEY, JSON.stringify(normalized));
    }
    return normalized;
  } catch {
    return DEFAULT_WEBSITE_CONFIG;
  }
}

export function saveWebsiteConfig(config: WebsiteCmsConfig): void {
  const payload: WebsiteCmsConfig = {
    ...config,
    feePolicyVersion: 3,
    contactPolicyVersion: 2,
    partnersVisibilityPolicyVersion: 1,
    rbiAndZeroFeePolicyVersion: 1,
  };
  localStorage.setItem(WEBSITE_CONFIG_KEY, JSON.stringify(payload));
  emitUpdate();
  void pushPublicConfigToCloud('website_cms', payload).catch((e) => console.error('Cloud website CMS sync failed:', e));
  if (getAdminSessionToken()) {
    void pushAdminPortalStateApi({ websiteCms: payload });
  }
}

export function getShowLendingPartners(): boolean {
  return getWebsiteConfig().showLendingPartners === true;
}

export function setShowLendingPartnersMaster(visible: boolean): WebsiteCmsConfig {
  const currentCms = getWebsiteConfig();
  const nextCms: WebsiteCmsConfig = {
    ...currentCms,
    showLendingPartners: visible,
    partnersVisibilityPolicyVersion: 1,
  };
  saveWebsiteConfig(nextCms);

  const currentApp = getAppConfig();
  const nextApp: AppAdminConfig = {
    ...currentApp,
    showLendingPartnersBar: visible,
  };
  saveAppConfig(nextApp);
  return nextCms;
}

export function setShowRbiMentionsMaster(visible: boolean): WebsiteCmsConfig {
  const currentCms = getWebsiteConfig();
  const nextCms: WebsiteCmsConfig = {
    ...currentCms,
    showRbiMentions: visible,
    rbiAndZeroFeePolicyVersion: 1,
  };
  saveWebsiteConfig(nextCms);
  return nextCms;
}

export function setHideAllRbiAndPartnersMaster(hideAll: boolean): WebsiteCmsConfig {
  const visible = !hideAll;
  const currentCms = getWebsiteConfig();
  const nextCms: WebsiteCmsConfig = {
    ...currentCms,
    showLendingPartners: visible,
    showRbiMentions: visible,
    partnersVisibilityPolicyVersion: 1,
    rbiAndZeroFeePolicyVersion: 1,
  };
  saveWebsiteConfig(nextCms);

  const currentApp = getAppConfig();
  const nextApp: AppAdminConfig = {
    ...currentApp,
    showLendingPartnersBar: visible,
  };
  saveAppConfig(nextApp);
  return nextCms;
}

export function setZeroProcessingFeeMaster(enabled: boolean): WebsiteCmsConfig {
  const currentCms = getWebsiteConfig();
  const nextCms: WebsiteCmsConfig = {
    ...currentCms,
    zeroProcessingFeeMode: enabled,
    kfsPrimeFeePct: enabled ? 0 : currentCms.kfsPrimeFeePct === 0 ? 3 : currentCms.kfsPrimeFeePct,
    kfsStandardFeePct: enabled ? 0 : currentCms.kfsStandardFeePct === 0 ? 3 : currentCms.kfsStandardFeePct,
    statAdvanceFee: enabled ? '₹0 Proc. Fee' : '₹0 Adv. Fee',
    rbiAndZeroFeePolicyVersion: 1,
  };
  saveWebsiteConfig(nextCms);
  return nextCms;
}

/* ==================== CLIENT NOTIFICATIONS & OFFICIAL MAIL LOG ==================== */

export const INITIAL_NOTIFICATIONS: ClientNotification[] = [
  {
    id: 'NTF-8941-SANCTION',
    applicationId: 'VR-2026-8941',
    clientName: 'Rajesh Sharma',
    clientEmail: 'rajesh.sharma@tcs.com',
    clientPhone: '9820145672',
    partnerName: 'Aditya Birla Capital',
    title: 'Formal Loan Sanctioned — ₹15,00,000 Approved @ 10.99% p.a.',
    message:
      'Congratulations Rajesh! Aditya Birla Capital Credit Committee has formally sanctioned your Personal Loan of ₹15,00,000. Your HD Sanction Letter & RBI KFS PDF is ready to download.',
    emailSubject: '[OFFICIAL SANCTION] ₹15,00,000 Personal Loan Approved · Ref ABFL/DSA/PUN/2026/8941',
    emailHighlights: [
      'Sanctioned Amount: ₹15,00,000 @ 10.99% p.a. (48 Months · EMI ₹38,760/mo)',
      'RBI KFS Net Bank Credit: ₹14,77,875 (Processing fee auto-adjusted; ₹0 Advance Fee)',
      'Sanction Letter Ref: ABFL/DSA/PUN/2026/8941 (Valid 30 Days)',
      'Final Step: Complete NACH e-Mandate for same-day NEFT transfer',
    ],
    channel: 'Sanction Dispatch',
    stage: 'approved',
    createdAt: '2026-11-10T14:32:00.000Z',
    isRead: false,
    sentBy: 'Shivam Singh Rajput · Relationship Manager (Loan Advisory)',
    hasPdfAttachment: true,
  },
  {
    id: 'NTF-8941-KYC',
    applicationId: 'VR-2026-8941',
    clientName: 'Rajesh Sharma',
    clientEmail: 'rajesh.sharma@tcs.com',
    clientPhone: '9820145672',
    partnerName: 'Aditya Birla Capital',
    title: 'KYC & Bank Statement Verified — Logged at ABFL Desk',
    message:
      'Your PAN, Aadhaar, Salary Slips, and 6-month HDFC Bank statement passed 100% verification and were forwarded to Aditya Birla Capital.',
    emailSubject: 'File Update VR-2026-8941: KYC Verified & Logged with Aditya Birla Capital',
    emailHighlights: [
      'NSDL PAN & Income Verification: Completed',
      'Partner LAN Reference: ABFL-PL-2026-99218',
      'RM Assigned: Kavita Iyer (UF-RM102)',
    ],
    channel: 'Portal + Official Email + SMS',
    stage: 'sent_to_partner',
    createdAt: '2026-11-09T11:05:00.000Z',
    isRead: true,
    acknowledgedAt: '2026-11-09T11:20:00.000Z',
    sentBy: 'Udaan Finance Automated Underwriting Desk',
    hasPdfAttachment: false,
  },
  {
    id: 'NTF-7823-UW',
    applicationId: 'VR-2026-7823',
    clientName: 'Priya Patel',
    clientEmail: 'priya@pateltexfab.com',
    clientPhone: '9879512340',
    partnerName: 'Axis Bank',
    title: 'Credit Underwriting in Final Stage — ₹35,00,000 Business Loan',
    message:
      'Axis Bank Commercial Asset Hub has completed GST & CA financial reconciliation (DSCR 1.78). Your file is scheduled for final sanction sign-off.',
    emailSubject: '[PRIORITY UPDATE] File VR-2026-7823 in Final Underwriting · Axis Bank SME Hub',
    emailHighlights: [
      'Partner LAN: AXIS-SME-2026-4410 (Axis Bank Ellis Bridge Hub)',
      'Verified Annual GST Turnover: ₹1.45 Cr · Positive Field Inspection',
      'Zero Advance Fee Guarantee: ₹0 payable upfront',
    ],
    channel: 'Underwriting Update',
    stage: 'underwriting',
    createdAt: '2026-11-11T16:05:00.000Z',
    isRead: false,
    sentBy: 'Manish Patel · MSME Desk Lead (UF-RM103)',
    hasPdfAttachment: false,
  },
  {
    id: 'NTF-6419-DISB',
    applicationId: 'VR-2026-6419',
    clientName: 'Mohammed Imran',
    clientEmail: 'imran.m@cloudlogic.in',
    clientPhone: '9740112890',
    partnerName: 'Si Creva Capital',
    title: 'Loan Disbursed! ₹3,90,560 Credited via NEFT UTR',
    message:
      'Your loan of ₹4,00,000 from Si Creva Capital has been disbursed. Net amount ₹3,90,560 credited to your ICICI Bank account (UTR: ICICR52026110900891234).',
    emailSubject: '[DISBURSAL ADVICE] ₹3,90,560 Credited · UTR ICICR52026110900891234',
    emailHighlights: [
      'Gross Sanction: ₹4,00,000 · Net Bank Transfer: ₹3,90,560',
      'NEFT / RTGS UTR: ICICR52026110900891234',
      'Repayment: ₹19,488/mo for 24 months via registered e-Mandate',
    ],
    channel: 'Disbursal Alert',
    stage: 'disbursed',
    createdAt: '2026-11-09T17:50:00.000Z',
    isRead: false,
    sentBy: 'Si Creva Treasury & Udaan Finance Desk',
    hasPdfAttachment: true,
  },
  {
    id: 'NTF-5120-RESCUE',
    applicationId: 'VR-2026-5120',
    clientName: 'Amit Verma',
    clientEmail: 'amit.verma82@gmail.com',
    clientPhone: '9811223344',
    partnerName: 'Si Creva Capital',
    title: 'Alternative Pre-Matched Approval Path Ready (Zero CIBIL Impact)',
    message:
      'Axis Bank cutoff could not match 662 CIBIL, but your profile is pre-matched for Si Creva Capital NBFC approval. One-click re-route keeps your CIBIL score safe.',
    emailSubject: 'Important: Zero-CIBIL-Impact Approval Path Ready for File VR-2026-5120',
    emailHighlights: [
      'Pre-Matched NBFC Desk: Si Creva Capital (500–680 CIBIL Inclusion Policy)',
      'Re-routing internally does NOT trigger a fresh hard bureau inquiry',
      'Direct RM Callback available via UF-RM101',
    ],
    channel: 'Portal + Official Email + SMS',
    stage: 'rejected',
    createdAt: '2026-11-08T17:35:00.000Z',
    isRead: false,
    sentBy: 'Shivam Singh Rajput · Relationship Manager (UF-RM101)',
    hasPdfAttachment: false,
  },
  {
    id: 'NTF-9055-INTAKE',
    applicationId: 'VR-2026-9055',
    clientName: 'Sunita Deshmukh',
    clientEmail: 'sunita.deshmukh@gmail.com',
    clientPhone: '9822098765',
    partnerName: 'Udaan Finance Desk',
    title: 'Loan File Registered (VR-2026-9055) · Document Verification Active',
    message:
      'Welcome Sunita! Your Personal Loan application for ₹8,00,000 is received. Senior underwriting officer is reviewing your salary slips and Kotak statement for prime sanction.',
    emailSubject: 'Application Confirmed: VR-2026-9055 · ₹8,00,000 Personal Loan (Udaan Finance)',
    emailHighlights: [
      'CIBIL Profile: 760 · Monthly Take-Home: ₹78,000 (Eligible for Prime Rates)',
      '0% Advance Fee Promise: No upfront cash or UPI charges ever',
      'Official Sanction Letter & RBI KFS PDF will unlock automatically on final approval',
    ],
    channel: 'Portal + Official Email + SMS',
    stage: 'submitted',
    createdAt: '2026-11-12T02:50:00.000Z',
    isRead: false,
    sentBy: 'Udaan Finance Intake & KYC Desk',
    hasPdfAttachment: false,
  },
];

export function getClientNotifications(applicationIdOrPhone?: string): ClientNotification[] {
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_KEY);
    let list: ClientNotification[];
    if (raw === null) {
      list = [];
    } else {
      const parsed = JSON.parse(raw);
      list = Array.isArray(parsed) ? parsed : [];
    }
    if (!applicationIdOrPhone) return list;
    const q = applicationIdOrPhone.trim().toLowerCase();
    return list.filter(
      (n) =>
        n.applicationId.toLowerCase() === q ||
        n.clientPhone.includes(q) ||
        n.clientEmail.toLowerCase() === q
    );
  } catch {
    return [];
  }
}

export function addClientNotification(notif: ClientNotification): void {
  const ownerUid = notif.ownerUid || getCurrentOwnerUid();
  const withOwner = ownerUid ? { ...notif, ownerUid } : notif;
  const existing = getClientNotifications();
  localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify([withOwner, ...existing]));
  emitUpdate();
  if (isPushNotificationStage(withOwner.stage)) {
    evaluatePushForNotification(withOwner, {
      activeClient: getActiveClientSession(),
      activeCustomerId: getActiveCustomerId(),
      isAdminSession: Boolean(getAdminSessionToken()),
    });
  }
  void syncClientNotificationToCloud(withOwner).catch((e) => console.error('Cloud notif sync failed:', e));
  if (getAdminSessionToken()) {
    void pushAdminPortalStateApi({ notifications: [withOwner] });
  } else {
    void syncClientRecordToServerApi({ notification: withOwner });
  }
}

export function markNotificationRead(id: string): void {
  let target: ClientNotification | undefined;
  const updated = getClientNotifications().map((n) => {
    if (n.id === id) {
      target = { ...n, isRead: true };
      return target;
    }
    return n;
  });
  localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(updated));
  emitUpdate();
  if (target) {
    void syncClientNotificationToCloud(target).catch((e) => console.error('Cloud notif read sync failed:', e));
  }
}

export function markAllNotificationsRead(applicationId?: string): void {
  const q = applicationId?.trim().toLowerCase();
  const changed: ClientNotification[] = [];
  const updated = getClientNotifications().map((n) => {
    if ((!q || n.applicationId.toLowerCase() === q) && !n.isRead) {
      const next = { ...n, isRead: true };
      changed.push(next);
      return next;
    }
    return n;
  });
  localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(updated));
  emitUpdate();
  changed.forEach((n) => {
    void syncClientNotificationToCloud(n).catch((e) => console.error('Cloud notif read-all sync failed:', e));
  });
}

export function acknowledgeNotification(id: string): void {
  const now = new Date().toISOString();
  let target: ClientNotification | undefined;
  const updated = getClientNotifications().map((n) => {
    if (n.id === id) {
      target = { ...n, isRead: true, acknowledgedAt: now };
      return target;
    }
    return n;
  });
  localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(updated));
  emitUpdate();
  if (target) {
    void syncClientNotificationToCloud(target).catch((e) => console.error('Cloud notif ack sync failed:', e));
  }
}

export function buildWelcomeNotificationForClient(client: RegisteredClient): ClientNotification {
  const fullName = `${client.firstName} ${client.lastName}`.trim();
  const qrToken = deriveUniqueQrToken(`${client.id}-${client.phone}`);
  const cms = getWebsiteConfig();
  const showPartners = shouldShowPartners(cms);
  const showRbi = shouldShowRbi(cms);
  const zeroFee = isZeroProcessingFeeActive(cms);
  const matchedPartnerLabel: ClientNotification['partnerName'] =
    showPartners && client.preferredPartner && client.preferredPartner !== 'Best Match'
      ? client.preferredPartner
      : 'Udaan Finance Desk';

  const rawTitle = `Welcome to Udaan Finance — Profile Verified & Pre-Approved Cap ${formatINR(client.preApprovedLimit)}`;
  const rawMessage = `Dear ${fullName}, your borrower profile is active with Udaan Finance & Advisors (DSA Code: ${cms.dsaCode}). Your unique Client ID (${client.id}) and Digital QR Verification Pass (${qrToken}) are ready. You are pre-matched for up to ${formatINR(client.preApprovedLimit)}${
    showPartners
      ? ` across our 8 ${showRbi ? 'RBI-regulated ' : ''}lending partners.`
      : zeroFee
      ? ' with Zero Processing Fee (₹0).'
      : ' for instant digital credit approval.'
  }`;
  const rawHighlights = [
    `Unique Client Profile ID: ${client.id} · Unique QR Pass: ${qrToken}`,
    `Pre-Approved Eligibility Cap: ${formatINR(client.preApprovedLimit)} (Subject to KYC & Income Verification)`,
    showPartners
      ? `Matched Primary Partner Desk: ${client.preferredPartner === 'Best Match' ? `Best Match (Auto-Route across 8 ${showRbi ? 'RBI ' : ''}Partners)` : client.preferredPartner}`
      : `Underwriting Desk: ${cms.companyLegalName} Direct Credit Desk${zeroFee ? ' · ₹0 Processing Fee' : ''}`,
    `Registered City & Profile: ${client.city} · ${client.employmentType} (${formatINR(client.monthlySalary)}/mo)`,
    `Official Sanction PDFs unlock automatically inside your portal upon credit approval`,
  ];

  return {
    id: `NTF-WELCOME-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`,
    ownerUid: client.ownerUid || getCurrentOwnerUid(),
    applicationId: client.id,
    clientName: fullName,
    clientEmail: client.email,
    clientPhone: client.phone,
    partnerName: matchedPartnerLabel,
    title: sanitizeCustomerCopy(rawTitle, cms),
    message: sanitizeCustomerCopy(rawMessage, cms),
    emailSubject: sanitizeCustomerCopy(`Welcome to Udaan Finance — Profile ${client.id} Active`, cms),
    emailHighlights: rawHighlights.map((h) => sanitizeCustomerCopy(h, cms)),
    channel: 'Portal + Official Email + SMS',
    stage: 'submitted',
    createdAt: new Date().toISOString(),
    isRead: false,
    sentBy: 'Udaan Finance Client Onboarding Desk',
    hasPdfAttachment: false,
  };
}

export function buildNotificationForApplication(
  app: LoanApplication,
  customTitle?: string,
  customMessage?: string,
  sentBy: string = 'Udaan Finance Senior Credit Desk'
): ClientNotification {
  const cms = getWebsiteConfig();
  const showPartners = shouldShowPartners(cms);
  const showRbi = shouldShowRbi(cms);
  const zeroFee = isZeroProcessingFeeActive(cms);
  const partnerLabel =
    !showPartners || app.assignedPartner === 'Unassigned'
      ? 'Udaan Finance Desk'
      : app.assignedPartner;
  const kfsName = showRbi ? 'RBI Key Fact Statement (KFS)' : 'Key Fact Statement (KFS)';
  const kfsShort = showRbi ? 'RBI KFS' : 'KFS';
  const loanAccountId = deriveLoanAccountId(app);
  const qrToken = deriveUniqueQrToken(`${app.id}-${loanAccountId}`);
  const checksum = buildVerificationChecksum(app);
  const kfs = computeKfsAndSchedule(app, cms);
  const scheduleMeta = computeInterestScheduleMeta(app);
  const targetBank =
    app.disbursalChecklist?.disbursalBankName || app.financials.salaryCreditBank;
  const targetAcct =
    app.disbursalChecklist?.bankAccountNumberMasked ||
    (app.disbursalChecklist?.bankAccountLast4
      ? `XXXX${app.disbursalChecklist.bankAccountLast4}`
      : 'Linked Primary Account');
  const targetIfsc = app.disbursalChecklist?.ifscCode ? ` · IFSC ${app.disbursalChecklist.ifscCode}` : '';

  const isApprovedOrDisbursed = app.status === 'approved' || app.status === 'disbursed';

  let defaultTitle = `Status Update: ${app.id} (${app.loanRequest.loanType})`;
  let defaultMessage = `Your ${app.loanRequest.loanType} file for ${formatINR(app.loanRequest.requestedAmount)} has been updated by ${sentBy}.`;
  let emailSubject = `Udaan Finance Application Update — ${app.id} (${loanAccountId})`;
  let channel: ClientNotification['channel'] = 'Portal + Official Email + SMS';

  const highlights: string[] = [
    `Application No: ${app.id} · Unique Loan Account ID: ${loanAccountId}`,
    `QR Verification Pass: ${qrToken} · Digital Checksum: ${checksum}`,
    showPartners
      ? `Assigned ${showRbi ? 'RBI ' : ''}Lending Desk: ${partnerLabel}${app.partnerRefNumber ? ` (Bank LAN: ${app.partnerRefNumber})` : ''}`
      : `Assigned Credit Desk: ${cms.companyLegalName}${app.partnerRefNumber ? ` (File Ref: ${app.partnerRefNumber})` : ''}`,
    `Loan Facility: ${app.loanRequest.loanType} · ${isApprovedOrDisbursed ? 'Sanctioned' : 'Assessed'} ${formatINR(kfs.principal)}`,
    `Interest Rate & EMI: ${kfs.roi.toFixed(2)}% p.a. (APR ${kfs.aprPercent}%) · ${kfs.tenureMonths} Months · EMI ${formatINR(kfs.monthlyEmi)}/mo`,
    `Processing Fee: ${zeroFee ? '₹0 (Zero Processing Fee)' : `${formatINR(kfs.totalUpfrontDeduction)} (${kfs.processingFeePct}% + ${cms.kfsGstPct}% GST)`}`,
    `Total Interest Payable: ${formatINR(kfs.totalInterestPayable)} · Interest & EMI Due Date: ${scheduleMeta.firstEmiDueDate} (${scheduleMeta.monthlyDueDayLabel})`,
    `Disbursal Target Account: ${targetBank} (${targetAcct}${targetIfsc})`,
  ];

  if (app.status === 'approved' && app.sanctionDetails) {
    channel = 'Sanction Dispatch';
    defaultTitle = `Loan Sanctioned: ${formatINR(app.sanctionDetails.sanctionedAmount)} Approved (${loanAccountId})`;
    defaultMessage = `We are pleased to inform you that ${partnerLabel} has approved and sanctioned your ${app.loanRequest.loanType} facility of ${formatINR(app.sanctionDetails.sanctionedAmount)} at ${kfs.roi.toFixed(2)}% p.a. (Monthly EMI ${formatINR(kfs.monthlyEmi)} starting ${scheduleMeta.firstEmiDueDate})${zeroFee ? ' with ₹0 Zero Processing Fee' : ''}. Your official Sanction Letter and ${kfsName} PDFs are now available inside My Loan.`;
    emailSubject = `Loan Sanction Letter Ready — Application ${app.id} (${loanAccountId})`;
    highlights.push(
      `Sanction Letter Ref: ${app.sanctionDetails.sanctionLetterNo}${app.sanctionDetails.validUntil ? ` (Valid till ${formatDateOnly(app.sanctionDetails.validUntil)})` : ''}`,
      `Net Bank Disbursal Estimate: ${formatINR(kfs.netDisbursalAmount)} · Sanction Letter & ${kfsShort} PDF Ready`
    );
  } else if (app.status === 'disbursed' && app.sanctionDetails) {
    channel = 'Disbursal Alert';
    const netAmt = app.sanctionDetails.disbursedAmount || kfs.netDisbursalAmount;
    defaultTitle = `Funds Disbursed: ${formatINR(netAmt)} Credited to ${targetBank} (${loanAccountId})`;
    defaultMessage = `Your ${partnerLabel} loan facility (${loanAccountId}) of ${formatINR(netAmt)} has been disbursed via NEFT/RTGS (UTR: ${app.sanctionDetails.disbursementUtr || 'CONFIRMED'}). Next monthly EMI debit of ${formatINR(kfs.monthlyEmi)} is scheduled on ${scheduleMeta.nextInterestDueDate}. Complete PDFs (Sanction Letter, Signed KFS, Disbursal Advice & SOA) are ready in My Loan.`;
    emailSubject = `Loan Disbursal Confirmation — Account ${loanAccountId} (${app.id})`;
    highlights.push(
      `NEFT / RTGS Bank UTR: ${app.sanctionDetails.disbursementUtr || 'CONFIRMED'} · Net Credited: ${formatINR(netAmt)}`,
      `Loan Account ID: ${loanAccountId} · Maturity Date: ${scheduleMeta.maturityDate}`,
      `Complete Loan PDFs (Sanction Letter, ${kfsShort} Schedule, Disbursal Advice & SOA) available in My Loan`
    );
  } else if (app.status === 'underwriting' || app.status === 'sent_to_partner') {
    channel = 'Underwriting Update';
    defaultTitle = `File Actively in ${partnerLabel} Credit Desk (${app.id})`;
    defaultMessage = `Your KYC & financial dossier is verified and logged with ${partnerLabel}. Our credit officer is reviewing your file for sanction approval. Official Sanction Letter & ${kfsName} PDFs will be available in your portal once sanction is issued.`;
    emailSubject = `Credit Review Update — File ${app.id} (${partnerLabel})`;
    highlights.push('Official Sanction Letter PDFs unlock automatically upon credit approval');
  } else if (app.status === 'rejected' && app.rejectionDetails) {
    const suggested = showPartners
      ? app.rejectionDetails.suggestedPartner || 'Alternate Lending Desk'
      : 'Alternate Credit Desk';
    defaultTitle = showPartners
      ? `Alternative Lending Option Available via ${suggested}`
      : `Alternative Credit Evaluation Option Ready (${app.id})`;
    defaultMessage = sanitizeCustomerCopy(app.rejectionDetails.agencyRecommendation, cms);
    emailSubject = `Alternative Credit Option Available — File ${app.id}`;
    highlights.push(
      `Suggested Pre-Matched Desk: ${suggested}`,
      `No fresh external CIBIL inquiry needed for internal re-routing`
    );
  } else if (app.status === 'docs_verified') {
    defaultTitle = `KYC & Banking Documents Verified (${app.id})`;
    defaultMessage = `Your PAN, Aadhaar & bank statement verification is complete. Forwarding file to ${partnerLabel} for credit sanction review.`;
    emailSubject = `Document Verification Complete — File ${app.id}`;
  } else {
    defaultTitle = `Application Registered (${app.id}) · Verification Started`;
    defaultMessage = `Thank you ${app.customer.fullName}. Your ${app.loanRequest.loanType} file (${app.id}) for ${formatINR(app.loanRequest.requestedAmount)} is registered with ${partnerLabel}. Complete summary, estimated EMI (${formatINR(kfs.monthlyEmi)}/mo), and verification pass (${qrToken}) are logged below.`;
    emailSubject = `Application Confirmation — ${app.id} (Udaan Finance)`;
    highlights.push('Sanction & Agreement PDFs will be available after credit approval');
  }

  return {
    id: `NTF-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`,
    ownerUid: app.ownerUid || getCurrentOwnerUid(),
    applicationId: app.id,
    clientName: app.customer.fullName,
    clientEmail: app.customer.email,
    clientPhone: app.customer.mobile,
    partnerName: partnerLabel,
    title: sanitizeCustomerCopy(customTitle?.trim() || defaultTitle, cms),
    message: sanitizeCustomerCopy(customMessage?.trim() || defaultMessage, cms),
    emailSubject: sanitizeCustomerCopy(emailSubject, cms),
    emailHighlights: highlights.slice(0, 15).map((h) => sanitizeCustomerCopy(h, cms)),
    channel,
    stage: app.status,
    createdAt: new Date().toISOString(),
    isRead: false,
    sentBy: sanitizeCustomerCopy(sentBy, cms),
    hasPdfAttachment: isApprovedOrDisbursed,
  };
}

export function formatFormalEmailText(
  notif: ClientNotification,
  app?: LoanApplication
): string {
  const cms = getWebsiteConfig();
  const showPartners = shouldShowPartners(cms);
  const showRbi = shouldShowRbi(cms);
  const zeroFee = isZeroProcessingFeeActive(cms);
  const kfs = app ? computeKfsAndSchedule(app, cms) : null;
  const loanAccountId = app ? deriveLoanAccountId(app) : notif.applicationId;
  const qrToken = app
    ? deriveUniqueQrToken(`${app.id}-${loanAccountId}`)
    : deriveUniqueQrToken(notif.applicationId);
  const checksum = app ? buildVerificationChecksum(app) : qrToken;
  const scheduleMeta = app ? computeInterestScheduleMeta(app) : null;
  const isApprovedOrDisbursed =
    app?.status === 'approved' || app?.status === 'disbursed';

  const lines: string[] = [
    sanitizeCustomerCopy(notif.message, cms),
    ``,
    ...notif.emailHighlights
      .filter((h) => !app || !h.toLowerCase().startsWith('application no:'))
      .map((h) => `• ${sanitizeCustomerCopy(h, cms)}`),
  ];

  if (app && kfs && scheduleMeta) {
    const targetBank =
      app.disbursalChecklist?.disbursalBankName || app.financials.salaryCreditBank;
    const targetAcct =
      app.disbursalChecklist?.bankAccountNumberMasked ||
      (app.disbursalChecklist?.bankAccountLast4
        ? `XXXX${app.disbursalChecklist.bankAccountLast4}`
        : 'Linked Primary Account');
    const targetIfsc = app.disbursalChecklist?.ifscCode || 'Verified IFSC';

    lines.push(
      ``,
      isApprovedOrDisbursed
        ? `SANCTIONED LOAN & REPAYMENT SCHEDULE`
        : `APPLICATION SUMMARY & INDICATIVE KFS ESTIMATE`,
      `• Application Number : ${app.id}`,
      `• Loan Account ID : ${loanAccountId}`,
      `• Verification QR Pass : ${qrToken} (Checksum: ${checksum})`,
      ...(showPartners
        ? [
            `• Lending Partner Desk : ${app.assignedPartner === 'Unassigned' ? cms.companyLegalName : app.assignedPartner}${app.partnerRefNumber ? ` (Bank LAN: ${app.partnerRefNumber})` : ''}`,
          ]
        : [
            `• Underwriting Desk : ${cms.companyLegalName}${app.partnerRefNumber ? ` (File Ref: ${app.partnerRefNumber})` : ''}`,
          ]),
      ...(app.sanctionDetails?.sanctionLetterNo
        ? [`• Sanction Letter Ref : ${app.sanctionDetails.sanctionLetterNo}`]
        : []),
      `• Loan Facility : ${app.loanRequest.loanType}`,
      `• ${isApprovedOrDisbursed ? 'Sanctioned Principal' : 'Requested Amount'} : ${formatINR(kfs.principal)}`,
      `• ${isApprovedOrDisbursed ? 'Approved ROI (Reducing)' : 'Indicative ROI (Reducing)'} : ${kfs.roi.toFixed(2)}% p.a. (APR ${kfs.aprPercent}%)`,
      `• ${isApprovedOrDisbursed ? 'Approved Tenure' : 'Requested Tenure'} : ${kfs.tenureMonths} Months`,
      `• ${isApprovedOrDisbursed ? 'Confirmed Monthly EMI' : 'Estimated Monthly EMI'} : ${formatINR(kfs.monthlyEmi)} / month`,
      `• Total Interest Payable : ${formatINR(kfs.totalInterestPayable)}`,
      `• Total Repayment Amount : ${formatINR(kfs.totalRepaymentAmount)}`,
      `• ${isApprovedOrDisbursed ? 'First EMI Due Date' : 'Indicative First EMI Date'} : ${scheduleMeta.firstEmiDueDate}`,
      `• Repayment Cycle : ${scheduleMeta.monthlyDueDayLabel}`,
      zeroFee
        ? `• Processing Fee : ₹0 (Zero Processing Fee)`
        : `• Processing Fee (${kfs.processingFeePct}%) + ${cms.kfsGstPct}% GST : ${formatINR(kfs.processingFeeAmount)} + ${formatINR(kfs.gstAmount)} = ${formatINR(kfs.totalUpfrontDeduction)}`,
      `• ${isApprovedOrDisbursed ? 'Net Disbursal to Bank' : 'Estimated Net Disbursal'} : ${formatINR(app.sanctionDetails?.disbursedAmount || kfs.netDisbursalAmount)}`,
      `• Receiving Bank Account : ${targetBank} · ${targetAcct} (${targetIfsc})`,
      ...(app.sanctionDetails?.disbursementUtr
        ? [`• NEFT / RTGS Bank UTR : ${app.sanctionDetails.disbursementUtr}`]
        : []),
      `• Official PDFs Status : ${
        app.status === 'disbursed'
          ? 'Unlocked in My Loan (Sanction Letter, KFS, Disbursal Advice, Statement)'
          : app.status === 'approved'
          ? `Official Sanction Letter & ${showRbi ? 'RBI ' : ''}KFS PDF unlocked inside My Loan`
          : 'Unlocks automatically upon formal credit sanction approval'
      }`
    );
  }

  lines.push(
    ``,
    `${showRbi ? 'RBI Fair Practice Notice' : 'Fair Practice & Security Notice'}: Please review all updates and complete verification steps directly inside your Udaan Finance portal. Never share your OTP with anyone.`,
    ``,
    `Regards,`,
    `${sanitizeCustomerCopy(notif.sentBy, cms)}`,
    `${cms.companyLegalName} (DSA ${cms.dsaCode} | CIN ${cms.cinNumber})`,
    `Helpline: ${cms.helplinePhone} | Support: ${cms.supportEmail}`,
    `Grievance Officer (GRO): ${cms.groName} (${cms.groEmail} · ${cms.groSla})`
  );

  return lines.join('\n');
}

function escapeMailHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPremiumBankingEmailHtml(
  notif: ClientNotification,
  app?: LoanApplication
): string {
  const cms = getWebsiteConfig();
  const showPartners = shouldShowPartners(cms);
  const showRbi = shouldShowRbi(cms);
  const zeroFee = isZeroProcessingFeeActive(cms);
  const kfs = app ? computeKfsAndSchedule(app, cms) : null;
  const loanAccountId = app ? deriveLoanAccountId(app) : notif.applicationId;
  const qrToken = app
    ? deriveUniqueQrToken(`${app.id}-${loanAccountId}`)
    : deriveUniqueQrToken(notif.applicationId);
  const checksum = app ? buildVerificationChecksum(app) : qrToken;
  const scheduleMeta = app ? computeInterestScheduleMeta(app) : null;
  const isApproved = app?.status === 'approved' || notif.stage === 'approved';
  const isDisbursed = app?.status === 'disbursed' || notif.stage === 'disbursed';
  const isApprovedOrDisbursed = isApproved || isDisbursed;
  const partnerLabel = !showPartners
    ? cms.companyLegalName
    : app && app.assignedPartner !== 'Unassigned'
    ? app.assignedPartner
    : notif.partnerName || cms.companyLegalName;

  const badge = isDisbursed
    ? { text: 'Funds Disbursed', bg: '#047857', fg: '#ffffff' }
    : isApproved
    ? { text: 'Sanction Approved', bg: '#059669', fg: '#ffffff' }
    : notif.stage === 'rejected'
    ? { text: 'Alternative Desk', bg: '#b45309', fg: '#ffffff' }
    : notif.channel === 'EMI Due Reminder'
    ? { text: 'EMI Schedule Alert', bg: '#b45309', fg: '#ffffff' }
    : { text: 'Credit Desk Update', bg: '#1e293b', fg: '#fbbf24' };

  const configuredPublicUrl = (
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PUBLIC_APP_URL ||
    ''
  ).trim();
  const portalHref =
    configuredPublicUrl && !configuredPublicUrl.includes('.run.app') ? configuredPublicUrl : '';

  const issueDateFormatted = new Date(notif.createdAt).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const targetBank = app
    ? app.disbursalChecklist?.disbursalBankName || app.financials.salaryCreditBank
    : '';
  const targetAcct = app
    ? app.disbursalChecklist?.bankAccountNumberMasked ||
      (app.disbursalChecklist?.bankAccountLast4
        ? `XXXX${app.disbursalChecklist.bankAccountLast4}`
        : 'Linked Primary Account')
    : '';
  const targetIfsc = app?.disbursalChecklist?.ifscCode || 'Verified IFSC';

  const heroSanctionHtml =
    app && kfs && scheduleMeta
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:18px 0;background:${
          isApprovedOrDisbursed ? '#f0fdf4' : '#f8fafc'
        };border:1px solid ${isApprovedOrDisbursed ? '#86efac' : '#cbd5e1'};border-radius:12px;">
          <tr>
            <td style="padding:16px 18px 12px 18px;border-bottom:1px solid ${
              isApprovedOrDisbursed ? '#bbf7d0' : '#e2e8f0'
            };">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${
                      isApprovedOrDisbursed ? '#166534' : '#475569'
                    };">
                      ${
                        isDisbursed
                          ? 'Disbursed Loan Amount'
                          : isApproved
                          ? 'Sanctioned Facility Limit'
                          : 'Requested Loan Facility'
                      }
                    </div>
                    <div style="font-size:24px;font-weight:800;color:#0f172a;margin-top:2px;font-variant-numeric:tabular-nums;">
                      ${escapeMailHtml(
                        formatINR(
                          isDisbursed
                            ? app.sanctionDetails?.disbursedAmount || kfs.netDisbursalAmount
                            : kfs.principal
                        )
                      )}
                    </div>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <div style="font-size:10px;color:#64748b;text-transform:uppercase;font-weight:700;">Loan Account ID</div>
                    <div style="font-size:13px;font-weight:800;color:#0f172a;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;margin-top:2px;">
                      ${escapeMailHtml(loanAccountId)}
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:12px 18px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td width="33%" style="padding:4px 6px 4px 0;vertical-align:top;">
                    <div style="font-size:10px;color:#64748b;text-transform:uppercase;font-weight:700;">Interest Rate</div>
                    <div style="font-size:13px;font-weight:800;color:#0f172a;margin-top:2px;font-variant-numeric:tabular-nums;">${kfs.roi.toFixed(
                      2
                    )}% p.a.</div>
                  </td>
                  <td width="33%" style="padding:4px 6px;vertical-align:top;border-left:1px solid ${
                    isApprovedOrDisbursed ? '#bbf7d0' : '#e2e8f0'
                  };padding-left:10px;">
                    <div style="font-size:10px;color:#64748b;text-transform:uppercase;font-weight:700;">${
                      isApprovedOrDisbursed ? 'Monthly EMI' : 'Est. EMI'
                    }</div>
                    <div style="font-size:13px;font-weight:800;color:#0f172a;margin-top:2px;font-variant-numeric:tabular-nums;">${escapeMailHtml(
                      formatINR(kfs.monthlyEmi)
                    )}/mo</div>
                  </td>
                  <td width="34%" style="padding:4px 0 4px 10px;vertical-align:top;border-left:1px solid ${
                    isApprovedOrDisbursed ? '#bbf7d0' : '#e2e8f0'
                  };">
                    <div style="font-size:10px;color:#64748b;text-transform:uppercase;font-weight:700;">Tenure</div>
                    <div style="font-size:13px;font-weight:800;color:#0f172a;margin-top:2px;font-variant-numeric:tabular-nums;">${
                      kfs.tenureMonths
                    } Months</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>`
      : '';

  const kfsRows: { label: string; value: string }[] =
    app && kfs && scheduleMeta
      ? [
          { label: 'Application Reference', value: app.id },
          {
            label: showPartners ? 'Lending Institution / NBFC' : 'Authorized Underwriting Desk',
            value: `${partnerLabel}${app.partnerRefNumber ? ` (LAN: ${app.partnerRefNumber})` : ''}`,
          },
          ...(app.sanctionDetails?.sanctionLetterNo
            ? [
                {
                  label: 'Sanction Letter No.',
                  value: `${app.sanctionDetails.sanctionLetterNo}${
                    app.sanctionDetails.validUntil
                      ? ` · Valid till ${formatDateOnly(app.sanctionDetails.validUntil)}`
                      : ''
                  }`,
                },
              ]
            : []),
          { label: 'Loan Facility Type', value: app.loanRequest.loanType },
          {
            label: 'Annual Percentage Rate (APR)',
            value: `${kfs.aprPercent}% (Reducing ROI ${kfs.roi.toFixed(2)}% p.a.)`,
          },
          zeroFee
            ? {
                label: 'Processing Fee (Zero Fee Offer)',
                value: '₹0 (Zero Processing Fee)',
              }
            : {
                label: `Processing Fee (${kfs.processingFeePct}%) + ${cms.kfsGstPct}% GST`,
                value: `${formatINR(kfs.processingFeeAmount)} + ${formatINR(kfs.gstAmount)} = ${formatINR(
                  kfs.totalUpfrontDeduction
                )}`,
              },
          {
            label: isApprovedOrDisbursed ? 'Net Bank Disbursal' : 'Est. Net Bank Disbursal',
            value: formatINR(app.sanctionDetails?.disbursedAmount || kfs.netDisbursalAmount),
          },
          { label: 'Total Interest Payable', value: formatINR(kfs.totalInterestPayable) },
          { label: 'Total Repayment Amount', value: formatINR(kfs.totalRepaymentAmount) },
          {
            label: isApprovedOrDisbursed ? 'First EMI & Auto-Debit Date' : 'Indicative First EMI Date',
            value: `${scheduleMeta.firstEmiDueDate} (5th Monthly e-NACH / UPI)`,
          },
          { label: 'Loan Maturity Date', value: scheduleMeta.maturityDate },
          {
            label: 'Disbursal Bank Account',
            value: `${targetBank} · ${targetAcct} (${targetIfsc})`,
          },
          ...(app.sanctionDetails?.disbursementUtr
            ? [{ label: 'NEFT / RTGS UTR Number', value: app.sanctionDetails.disbursementUtr }]
            : []),
          {
            label: 'Digital Verification Seal',
            value: `${qrToken} · ${checksum}`,
          },
        ]
      : notif.emailHighlights.map((hl, idx) => {
          const cleanHl = sanitizeCustomerCopy(hl, cms);
          const ci = cleanHl.indexOf(':');
          if (ci > 1 && ci < 36) {
            return { label: cleanHl.slice(0, ci).trim(), value: cleanHl.slice(ci + 1).trim() };
          }
          return { label: `Update #${idx + 1}`, value: cleanHl };
        });

  const kfsTableHtml =
    kfsRows.length > 0
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:16px 0;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden;">
          <thead>
            <tr>
              <th colspan="2" align="left" style="background:#0f172a;padding:10px 14px;font-size:11px;letter-spacing:0.06em;text-transform:uppercase;color:#fbbf24;">
                ${
                  isApprovedOrDisbursed
                    ? 'Key Fact Statement (KFS) &amp; Sanction Terms'
                    : 'Official Application &amp; Credit Desk Summary'
                }
              </th>
            </tr>
          </thead>
          <tbody>
            ${kfsRows
              .map(
                (row, i) => `<tr style="background:${i % 2 === 0 ? '#ffffff' : '#f8fafc'};">
                  <td style="padding:9px 14px;font-size:12px;color:#475569;border-bottom:1px solid #e2e8f0;width:44%;vertical-align:top;">${escapeMailHtml(
                    row.label
                  )}</td>
                  <td style="padding:9px 14px;font-size:12px;font-weight:700;color:#0f172a;border-bottom:1px solid #e2e8f0;text-align:right;vertical-align:top;font-variant-numeric:tabular-nums;">${escapeMailHtml(
                    row.value
                  )}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`
      : '';

  const approvalNextStepsHtml =
    app?.status === 'approved' && kfs
      ? `<div style="margin:18px 0;padding:14px 16px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;">
          <div style="font-size:12px;font-weight:800;color:#0f172a;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:8px;">
            Next Steps for Direct Bank Disbursal
          </div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:12px;color:#334155;line-height:1.55;">
            <tr>
              <td style="padding:3px 0;vertical-align:top;width:22px;font-weight:800;color:#059669;">1.</td>
              <td style="padding:3px 0;"><strong>Review &amp; e-Sign Sanction PDF:</strong> Open <em>My Loan</em> to verify your ${showRbi ? 'RBI ' : ''}KFS and complete OTP e-Sign.</td>
            </tr>
            <tr>
              <td style="padding:3px 0;vertical-align:top;font-weight:800;color:#059669;">2.</td>
              <td style="padding:3px 0;"><strong>Bank &amp; e-Mandate Confirmation:</strong> Confirm receiving account (<strong>${escapeMailHtml(
                targetAcct
              )}</strong>) and activate UPI AutoPay / e-NACH.</td>
            </tr>
            <tr>
              <td style="padding:3px 0;vertical-align:top;font-weight:800;color:#059669;">3.</td>
              <td style="padding:3px 0;"><strong>NEFT / RTGS Treasury Release:</strong> Verified funds (${escapeMailHtml(
                formatINR(kfs.netDisbursalAmount)
              )}) are transferred directly to your bank account.</td>
            </tr>
          </table>
        </div>`
      : '';

  const ctaButtonHtml = portalHref
    ? `<div style="margin:20px 0 6px 0;text-align:left;">
        <a href="${escapeMailHtml(
          portalHref
        )}" style="display:inline-block;background:#0b1736;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;padding:11px 20px;border-radius:8px;">
          ${
            isApprovedOrDisbursed
              ? 'Open My Loan &amp; Download Sanction PDF &rarr;'
              : 'View Application Status in Portal &rarr;'
          }
        </a>
      </div>`
    : `<div style="margin:18px 0 6px 0;padding:11px 14px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;color:#334155;line-height:1.5;">
        ${
          isApprovedOrDisbursed
            ? `Please sign in to your <strong>Udaan Finance</strong> client portal and open <strong>My Loan</strong> to view and download your signed Sanction Letter &amp; ${showRbi ? 'RBI ' : ''}KFS PDFs.`
            : 'Please sign in to your <strong>Udaan Finance</strong> client portal to track live underwriting progress and download your documents.'
        }
      </div>`;

  const displayTitle = sanitizeCustomerCopy(notif.title, cms);
  const displayMessage = sanitizeCustomerCopy(notif.message, cms);
  const displaySentBy = sanitizeCustomerCopy(notif.sentBy, cms);
  const preheaderSummary = escapeMailHtml(displayMessage || displayTitle).slice(0, 145);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background-color:#eef2f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${preheaderSummary}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#eef2f7;padding:20px 10px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background-color:#ffffff;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;">
          <!-- Corporate Bank Masthead -->
          <tr>
            <td style="background:#0b1736;padding:18px 24px;border-bottom:3px solid #d97706;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <div style="font-size:15px;font-weight:700;color:#ffffff;">${escapeMailHtml(
                      cms.companyLegalName
                    )}</div>
                    <div style="font-size:11px;color:#cbd5e1;margin-top:3px;">
                      Digital Lending &amp; Credit Advisory · DSA ${escapeMailHtml(
                        cms.dsaCode
                      )} · ${escapeMailHtml(partnerLabel)}
                    </div>
                  </td>
                  <td align="right" style="vertical-align:top;">
                    <span style="display:inline-block;background:${badge.bg};color:${badge.fg};font-size:10px;font-weight:800;letter-spacing:0.05em;padding:5px 10px;border-radius:6px;white-space:nowrap;">
                      ${badge.text}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Sub-Header Strip -->
          <tr>
            <td style="background:#fffbeb;padding:13px 24px;border-bottom:1px solid #fde68a;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="font-size:11px;font-weight:700;color:#92400e;">
                    FILE REF: ${escapeMailHtml(notif.applicationId)}${
                      app?.sanctionDetails?.sanctionLetterNo
                        ? ` · LETTER ${escapeMailHtml(app.sanctionDetails.sanctionLetterNo)}`
                        : ''
                    }
                  </td>
                  <td align="right" style="font-size:11px;color:#78350f;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">
                    ${escapeMailHtml(issueDateFormatted)}
                  </td>
                </tr>
                <tr>
                  <td colspan="2" style="padding-top:4px;font-size:16px;font-weight:800;color:#0f172a;line-height:1.35;">
                    ${escapeMailHtml(displayTitle)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Letter Content -->
          <tr>
            <td style="padding:22px 24px;color:#1e293b;font-size:14px;line-height:1.6;">
              <p style="margin:0 0 12px 0;color:#0f172a;">Dear <strong>${escapeMailHtml(
                notif.clientName
              )}</strong>,</p>
              <p style="margin:0 0 12px 0;color:#334155;">${escapeMailHtml(displayMessage)}</p>

              ${heroSanctionHtml}
              ${kfsTableHtml}
              ${approvalNextStepsHtml}
              ${ctaButtonHtml}

              <!-- Fair Practice Notice -->
              <div style="margin:18px 0 0 0;padding:12px 14px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;color:#475569;line-height:1.5;">
                <strong>${showRbi ? 'RBI Fair Practice Notice:' : 'Fair Practice Notice:'}</strong> ${escapeMailHtml(
                  cms.companyLegalName
                )} processes all loan approvals and updates strictly through the official portal. Never share your OTP with anyone. Support Helpline: ${escapeMailHtml(
    cms.helplinePhone
  )}.
              </div>

              <!-- Authorised Credit Desk Sign-Off -->
              <div style="margin-top:18px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:12px;color:#475569;line-height:1.55;">
                <strong style="color:#0f172a;">Regards,</strong><br/>
                <strong style="color:#0f172a;">${escapeMailHtml(displaySentBy)}</strong><br/>
                ${escapeMailHtml(cms.companyLegalName)} · DSA ${escapeMailHtml(
    cms.dsaCode
  )} · CIN ${escapeMailHtml(cms.cinNumber)}<br/>
                Helpline: ${escapeMailHtml(cms.helplinePhone)} · Support: ${escapeMailHtml(
    cms.supportEmail
  )}
              </div>
            </td>
          </tr>

          <!-- Statutory Footer -->
          <tr>
            <td style="background:#f8fafc;padding:13px 24px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;line-height:1.5;">
              <div><strong>Grievance Redressal Officer (GRO):</strong> ${escapeMailHtml(
                cms.groName
              )} (${escapeMailHtml(cms.groEmail)} · ${escapeMailHtml(cms.groSla)})</div>
              <div style="margin-top:2px;">This is an automated service notification for Reference ${escapeMailHtml(
                notif.applicationId
              )}. Please retain this email and your Key Fact Statement for your records.</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/* ==================== GRO GRIEVANCE TICKETS (48-HR SLA) ==================== */

export const INITIAL_GRIEVANCES: GrievanceTicket[] = [
  {
    id: 'GRV-9012',
    applicationId: 'VR-2026-8941',
    clientName: 'Rajesh Sharma',
    clientPhone: '9820145672',
    clientEmail: 'rajesh.sharma@tcs.com',
    category: 'Sanction / KFS Query',
    subject: 'Confirm NACH e-Mandate bank charge & zero upfront fee clause',
    description: 'Received Sanction Letter ABFL/DSA/PUN/2026/8941. Confirming that processing fee is deducted only from disbursal and no advance payment is needed.',
    status: 'Resolved',
    adminReply: 'Confirmed by GRO Desk: ₹0 advance fee applies. Processing fee (3% + 18% GST) is deducted exclusively by Aditya Birla Capital at NEFT release.',
    resolvedAt: '2026-11-11T10:15:00.000Z',
    createdAt: '2026-11-10T18:20:00.000Z',
    updatedAt: '2026-11-11T10:15:00.000Z',
  },
];

export function getGrievanceTickets(applicationIdOrPhone?: string): GrievanceTicket[] {
  try {
    const raw = localStorage.getItem(GRIEVANCES_KEY);
    let list: GrievanceTicket[];
    if (raw === null) {
      list = [];
    } else {
      const parsed = JSON.parse(raw);
      list = Array.isArray(parsed) ? parsed : [];
    }
    if (!applicationIdOrPhone) return list;
    const q = applicationIdOrPhone.trim().toLowerCase();
    return list.filter(
      (t) =>
        t.applicationId.toLowerCase() === q ||
        t.clientPhone.includes(q) ||
        t.id.toLowerCase() === q
    );
  } catch {
    return [];
  }
}

export function addGrievanceTicket(ticket: GrievanceTicket): void {
  const ownerUid = ticket.ownerUid || getCurrentOwnerUid();
  const withOwner = ownerUid ? { ...ticket, ownerUid } : ticket;
  const existing = getGrievanceTickets();
  localStorage.setItem(GRIEVANCES_KEY, JSON.stringify([withOwner, ...existing]));
  emitUpdate();
  void syncGrievanceTicketToCloud(withOwner).catch((e) => console.error('Cloud grievance sync failed:', e));
  void syncClientRecordToServerApi({ grievance: withOwner });
}

export function updateGrievanceTicket(
  id: string,
  partial: Partial<GrievanceTicket>
): GrievanceTicket | undefined {
  let target: GrievanceTicket | undefined;
  const list = getGrievanceTickets().map((item) => {
    if (item.id === id) {
      target = { ...item, ...partial, updatedAt: new Date().toISOString() };
      return target;
    }
    return item;
  });
  localStorage.setItem(GRIEVANCES_KEY, JSON.stringify(list));
  emitUpdate();
  if (target) {
    void syncGrievanceTicketToCloud(target).catch((e) => console.error('Cloud grievance update failed:', e));
    if (getAdminSessionToken()) {
      void pushAdminPortalStateApi({ grievances: [target] });
    }
  }
  return target;
}

/* ==================== VERIFICATION RECORD LOOKUP & CLOUD MERGE ==================== */

export function findLocalVerificationRecord(lookupKey: string): VerificationRecord | null {
  const q = lookupKey.trim().toUpperCase();
  if (!q) return null;
  const cms = getWebsiteConfig();
  const apps = getApplications();

  // 1. Check Borrower Digital QR Pass (Client ID or UF-QR-...)
  const clients = getRegisteredClients();
  for (const c of clients) {
    const clientQr = deriveUniqueQrToken(`${c.id}-${c.phone}`).toUpperCase();
    if (c.id.toUpperCase() === q || clientQr === q) {
      const linkedApp = apps.find(
        (a) =>
          (c.phone && a.customer.mobile === c.phone) ||
          (c.email && a.customer.email.toLowerCase() === c.email.toLowerCase())
      );
      const maskedName = `${c.firstName} ${c.lastName}`
        .trim()
        .split(/\s+/)
        .map((p) => (p.length <= 2 ? `${p[0] || ''}*` : `${p.slice(0, 2)}${'*'.repeat(Math.min(4, p.length - 2))}`))
        .join(' ');
      return {
        recordType: 'borrower_pass',
        applicationId: linkedApp?.id || c.id,
        clientId: c.id,
        qrPassToken: clientQr,
        checksum: clientQr,
        sanctionLetterNo: linkedApp?.sanctionDetails?.sanctionLetterNo || c.id,
        maskedBorrowerName: maskedName,
        partnerName:
          linkedApp?.assignedPartner && linkedApp.assignedPartner !== 'Unassigned'
            ? linkedApp.assignedPartner
            : c.preferredPartner && c.preferredPartner !== 'Best Match'
            ? c.preferredPartner
            : 'Udaan Finance Desk',
        loanType: linkedApp?.loanRequest.loanType || 'Verified Borrower Pass',
        sanctionedAmount:
          linkedApp?.sanctionDetails?.sanctionedAmount ||
          linkedApp?.loanRequest.requestedAmount ||
          c.preApprovedLimit,
        preApprovedLimit: c.preApprovedLimit,
        approvedRoi: linkedApp?.sanctionDetails?.approvedRoi || 10.75,
        tenureMonths:
          linkedApp?.sanctionDetails?.approvedTenureMonths ||
          linkedApp?.loanRequest.requestedTenureMonths ||
          36,
        kycStatus: c.kycStatus,
        city: c.city,
        statusLabel: `BORROWER PASS ACTIVE · KYC ${c.kycStatus.toUpperCase()}`,
        issueDate: c.createdAt,
        updatedAt: linkedApp?.updatedAt || c.createdAt,
      };
    }
  }

  // 2. Check Loan Applications (App ID, Checksum, Sanction Ref, or Application QR Pass)
  for (const app of apps) {
    const rec = buildVerificationRecordForApp(app, cms);
    const appQr = deriveUniqueQrToken(`${app.id}-${deriveLoanAccountId(app)}`).toUpperCase();
    if (
      rec.applicationId.toUpperCase() === q ||
      rec.checksum.toUpperCase() === q ||
      rec.sanctionLetterNo.toUpperCase() === q ||
      appQr === q
    ) {
      return {
        ...rec,
        recordType: 'application',
        qrPassToken: appQr,
      };
    }
  }
  return null;
}

export function applyCloudSnapshotWebsiteCms(cfg: WebsiteCmsConfig): void {
  const normalized = normalizeCmsPolicy({
    ...DEFAULT_WEBSITE_CONFIG,
    ...cfg,
    heroProductCards: Array.isArray(cfg?.heroProductCards)
      ? cfg.heroProductCards
      : DEFAULT_WEBSITE_CONFIG.heroProductCards,
    trustGuarantees: Array.isArray(cfg?.trustGuarantees)
      ? cfg.trustGuarantees
      : DEFAULT_WEBSITE_CONFIG.trustGuarantees,
    verifiedReviews: Array.isArray(cfg?.verifiedReviews)
      ? cfg.verifiedReviews
      : DEFAULT_WEBSITE_CONFIG.verifiedReviews,
    emiComparisonRows: Array.isArray(cfg?.emiComparisonRows)
      ? cfg.emiComparisonRows
      : DEFAULT_WEBSITE_CONFIG.emiComparisonRows,
    liveSanctionToasts: Array.isArray(cfg?.liveSanctionToasts)
      ? cfg.liveSanctionToasts
      : DEFAULT_WEBSITE_CONFIG.liveSanctionToasts,
  });
  localStorage.setItem(WEBSITE_CONFIG_KEY, JSON.stringify(normalized));
  emitUpdate();
}

export function applyCloudSnapshotAppConfig(cfg: AppAdminConfig): void {
  const merged: AppAdminConfig = {
    ...DEFAULT_APP_CONFIG,
    ...cfg,
    loanProducts: mergeBuiltInLoanProducts(cfg?.loanProducts),
  };
  const { config: normalized } = normalizeAppOnboardingPolicy(
    merged,
    cfg?.portalOnboardingPolicyVersion
  );
  localStorage.setItem(APP_CONFIG_KEY, JSON.stringify(normalized));
  emitUpdate();
}

export function applyCloudSnapshotPartners(partners: LendingPartnerInfo[]): void {
  localStorage.setItem(PARTNERS_CONFIG_KEY, JSON.stringify(partners));
  emitUpdate();
}

export function mergeCloudApplications(cloudApps: LoanApplication[]): void {
  const allowDemo = isDemoSeedExplicitlyAllowed();
  const local = getApplications();
  const prevStatusById = new Map(local.map((a) => [a.id, a.status]));
  const map = new Map<string, LoanApplication>();
  local.forEach((a) => {
    if (allowDemo || !SAMPLE_APP_IDS.has(a.id)) map.set(a.id, a);
  });
  cloudApps.forEach((incoming) => {
    if (!allowDemo && SAMPLE_APP_IDS.has(incoming.id)) return;
    const prev = map.get(incoming.id);
    if (!prev) {
      map.set(incoming.id, incoming);
      return;
    }
    const prevDocs = prev.documents || [];
    const incomingDocs = incoming.documents || [];
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();

    const mergedDocs = incomingDocs.map((incDoc) => {
      seenIds.add(incDoc.id);
      seenNames.add(incDoc.name.trim().toLowerCase());
      const matchedPrev = prevDocs.find(
        (pd) =>
          pd.id === incDoc.id ||
          pd.name.trim().toLowerCase() === incDoc.name.trim().toLowerCase()
      );
      if (!matchedPrev) return incDoc;

      // Admin authoritative Verified or Re-upload Requested always wins unless client just uploaded newer fileDataUrl
      const prevTs = new Date(matchedPrev.uploadedAt || 0).getTime() || 0;
      const incTs = new Date(incDoc.uploadedAt || 0).getTime() || 0;
      if (
        matchedPrev.status !== 'Not Uploaded' &&
        incDoc.status === 'Not Uploaded' &&
        prevTs >= incTs
      ) {
        return matchedPrev;
      }

      if (
        incDoc.status !== 'Verified' &&
        incDoc.status !== 'Re-upload Requested' &&
        matchedPrev.fileDataUrl &&
        prevTs > incTs
      ) {
        return matchedPrev;
      }

      if (!incDoc.fileDataUrl && matchedPrev.fileDataUrl && matchedPrev.fileName === incDoc.fileName) {
        return {
          ...incDoc,
          fileDataUrl: matchedPrev.fileDataUrl,
          mimeType: incDoc.mimeType || matchedPrev.mimeType,
        };
      }
      return incDoc;
    });

    // Preserve any newly created local doc not yet present in incoming poll snapshot
    prevDocs.forEach((pd) => {
      if (!seenIds.has(pd.id) && !seenNames.has(pd.name.trim().toLowerCase()) && pd.status !== 'Not Uploaded') {
        mergedDocs.push(pd);
      }
    });

    const isRedactedSnapshot = incoming.customer?.panNumber === 'XXXXX****X';
    const prevCo = prev.disbursalChecklist?.cardOrder;
    const incCo = incoming.disbursalChecklist?.cardOrder;
    const mergedCardOrder =
      prevCo || incCo
        ? {
            ...(prevCo || {}),
            ...(incCo || {}),
            ...(isRedactedSnapshot && prevCo
              ? {
                  nameOnCard: prevCo.nameOnCard,
                  dob: prevCo.dob,
                  panNumber: prevCo.panNumber,
                  mobile: prevCo.mobile,
                  email: prevCo.email,
                  city: prevCo.city,
                  employmentType: prevCo.employmentType,
                  monthlyIncome: prevCo.monthlyIncome,
                  deliveryAddress: prevCo.deliveryAddress,
                  feeUtr: prevCo.feeUtr,
                  feePayerUpi: prevCo.feePayerUpi,
                  feePaymentApp: prevCo.feePaymentApp,
                  feeReceiptDataUrl: prevCo.feeReceiptDataUrl,
                }
              : {}),
          }
        : undefined;

    map.set(incoming.id, {
      ...incoming,
      ...(isRedactedSnapshot
        ? {
            customer: prev.customer,
            financials: prev.financials,
          }
        : {}),
      ...(incoming.disbursalChecklist || prev.disbursalChecklist
        ? {
            disbursalChecklist: {
              pennyDropVerified: Boolean(
                incoming.disbursalChecklist?.pennyDropVerified ??
                  prev.disbursalChecklist?.pennyDropVerified
              ),
              eMandateStatus:
                incoming.disbursalChecklist?.eMandateStatus ||
                prev.disbursalChecklist?.eMandateStatus ||
                'Not Started',
              ...(prev.disbursalChecklist || {}),
              ...(incoming.disbursalChecklist || {}),
              ...(mergedCardOrder ? { cardOrder: mergedCardOrder as CreditCardOrderDetails } : {}),
            },
          }
        : {}),
      documents: mergedDocs.length > 0 ? mergedDocs : prevDocs,
    });
  });
  saveApplications(Array.from(map.values()));

  const activeClient = getActiveClientSession();
  const activeCustomerId = getActiveCustomerId();
  const isAdminSession = Boolean(getAdminSessionToken());
  cloudApps.forEach((app) => {
    if (!allowDemo && SAMPLE_APP_IDS.has(app.id)) return;
    const prevStatus = prevStatusById.get(app.id);
    if (prevStatus && prevStatus !== app.status && isPushNotificationStage(app.status)) {
      queuePushForApplicationStatusChange(prevStatus, app, {
        activeClient,
        activeCustomerId,
        isAdminSession,
      });
    }
  });
}

export function mergeCloudClients(cloudClients: RegisteredClient[]): void {
  const allowDemo = isDemoSeedExplicitlyAllowed();
  const local = getRegisteredClients();
  const map = new Map<string, RegisteredClient>();
  local.forEach((c) => {
    if (allowDemo || !SAMPLE_CLIENT_IDS.has(c.id)) map.set(c.id, c);
  });
  cloudClients.forEach((incoming) => {
    if (!allowDemo && SAMPLE_CLIENT_IDS.has(incoming.id)) return;
    const prev = map.get(incoming.id);
    if (!prev) {
      map.set(incoming.id, incoming);
      return;
    }
    const prevKycDocs = prev.kycDocuments || [];
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    const mergedKycDocs = Array.isArray(incoming.kycDocuments)
      ? incoming.kycDocuments.map((incDoc) => {
          seenIds.add(incDoc.id);
          seenNames.add(incDoc.name.trim().toLowerCase());
          const matchPrev = prevKycDocs.find(
            (pd) =>
              pd.id === incDoc.id ||
              pd.name.trim().toLowerCase() === incDoc.name.trim().toLowerCase()
          );
          if (!matchPrev) return incDoc;
          const prevTs = new Date(matchPrev.uploadedAt || 0).getTime() || 0;
          const incTs = new Date(incDoc.uploadedAt || 0).getTime() || 0;
          if (
            incDoc.status !== 'Verified' &&
            incDoc.status !== 'Re-upload Requested' &&
            matchPrev.fileDataUrl &&
            prevTs > incTs
          ) {
            return matchPrev;
          }
          if (!incDoc.fileDataUrl && matchPrev.fileDataUrl && matchPrev.fileName === incDoc.fileName) {
            return {
              ...incDoc,
              fileDataUrl: matchPrev.fileDataUrl,
              mimeType: incDoc.mimeType || matchPrev.mimeType,
            };
          }
          return incDoc;
        })
      : [...prevKycDocs];

    if (Array.isArray(incoming.kycDocuments)) {
      prevKycDocs.forEach((pd) => {
        if (!seenIds.has(pd.id) && !seenNames.has(pd.name.trim().toLowerCase()) && pd.status !== 'Not Uploaded') {
          mergedKycDocs.push(pd);
        }
      });
    }

    map.set(incoming.id, {
      ...incoming,
      kycSelfieDataUrl: incoming.kycSelfieDataUrl || prev.kycSelfieDataUrl,
      bankStatementFileDataUrl:
        incoming.bankStatementFileDataUrl || prev.bankStatementFileDataUrl,
      bankStatementMimeType:
        incoming.bankStatementMimeType || prev.bankStatementMimeType,
      ...(mergedKycDocs.length > 0 ? { kycDocuments: mergedKycDocs } : {}),
    });
  });
  saveRegisteredClients(Array.from(map.values()));
}

export function mergeCloudNotifications(cloudNotifs: ClientNotification[]): void {
  const allowDemo = isDemoSeedExplicitlyAllowed();
  const local = getClientNotifications();
  const existingIds = new Set(local.map((n) => n.id));
  const map = new Map<string, ClientNotification>();
  local.forEach((n) => {
    if (allowDemo || !SAMPLE_NOTIF_IDS.has(n.id)) map.set(n.id, n);
  });
  cloudNotifs.forEach((n) => {
    if (allowDemo || !SAMPLE_NOTIF_IDS.has(n.id)) map.set(n.id, n);
  });
  localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(Array.from(map.values())));
  emitUpdate();

  const activeClient = getActiveClientSession();
  const activeCustomerId = getActiveCustomerId();
  const isAdminSession = Boolean(getAdminSessionToken());
  const nowMs = Date.now();
  const maxAgeMs = 24 * 60 * 60 * 1000;

  cloudNotifs.forEach((notif) => {
    if (!allowDemo && SAMPLE_NOTIF_IDS.has(notif.id)) return;
    if (existingIds.has(notif.id) || notif.isRead) return;
    if (!isPushNotificationStage(notif.stage)) return;
    const createdMs = new Date(notif.createdAt).getTime();
    if (!Number.isFinite(createdMs) || nowMs - createdMs > maxAgeMs) return;
    evaluatePushForNotification(notif, {
      activeClient,
      activeCustomerId,
      isAdminSession,
    });
  });
}

export function mergeCloudCallbacks(cloudCallbacks: CallbackRequest[]): void {
  const allowDemo = isDemoSeedExplicitlyAllowed();
  const local = getCallbackRequests();
  const map = new Map<string, CallbackRequest>();
  local.forEach((c) => {
    if (allowDemo || !SAMPLE_CALLBACK_IDS.has(c.id)) map.set(c.id, c);
  });
  cloudCallbacks.forEach((c) => {
    if (allowDemo || !SAMPLE_CALLBACK_IDS.has(c.id)) map.set(c.id, c);
  });
  localStorage.setItem(CALLBACKS_KEY, JSON.stringify(Array.from(map.values())));
  emitUpdate();
}

export function mergeCloudGrievances(cloudTickets: GrievanceTicket[]): void {
  const allowDemo = isDemoSeedExplicitlyAllowed();
  const local = getGrievanceTickets();
  const map = new Map<string, GrievanceTicket>();
  local.forEach((t) => {
    if (allowDemo || !SAMPLE_GRIEVANCE_IDS.has(t.id)) map.set(t.id, t);
  });
  cloudTickets.forEach((t) => {
    if (allowDemo || !SAMPLE_GRIEVANCE_IDS.has(t.id)) map.set(t.id, t);
  });
  localStorage.setItem(GRIEVANCES_KEY, JSON.stringify(Array.from(map.values())));
  emitUpdate();
}

/* ==================== LOGIN SECURITY & FRAUD TELEMETRY LOGS ==================== */

export function getLoginSecurityLogs(): LoginSecurityLog[] {
  try {
    const raw = localStorage.getItem(SECURITY_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addLoginSecurityLog(log: LoginSecurityLog): void {
  const ownerUid = log.ownerUid || getCurrentOwnerUid();
  const withOwner = ownerUid ? { ...log, ownerUid } : log;
  const existing = getLoginSecurityLogs();
  const next = [withOwner, ...existing].slice(0, 250);
  localStorage.setItem(SECURITY_LOGS_KEY, JSON.stringify(next));
  emitUpdate();
  void syncLoginSecurityLogToCloud(withOwner).catch((e) =>
    console.error('Cloud security log sync failed:', e)
  );
  void syncClientRecordToServerApi({ securityLog: withOwner });
}

export function updateLoginSecurityLog(
  id: string,
  partial: Partial<LoginSecurityLog>
): LoginSecurityLog | undefined {
  let target: LoginSecurityLog | undefined;
  const updated = getLoginSecurityLogs().map((item) => {
    if (item.id === id) {
      target = { ...item, ...partial };
      return target;
    }
    return item;
  });
  localStorage.setItem(SECURITY_LOGS_KEY, JSON.stringify(updated));
  emitUpdate();
  if (target) {
    void syncLoginSecurityLogToCloud(target).catch((e) =>
      console.error('Cloud security log update failed:', e)
    );
    if (getAdminSessionToken()) {
      void pushAdminPortalStateApi({ securityLogs: [target] });
    }
  }
  return target;
}

export function mergeCloudSecurityLogs(cloudLogs: LoginSecurityLog[]): void {
  const local = getLoginSecurityLogs();
  const map = new Map<string, LoginSecurityLog>();
  local.forEach((l) => map.set(l.id, l));
  cloudLogs.forEach((l) => map.set(l.id, l));
  const merged = Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  localStorage.setItem(SECURITY_LOGS_KEY, JSON.stringify(merged.slice(0, 250)));
  emitUpdate();
}

export function getLoanRepayments(applicationId?: string): LoanRepaymentRecord[] {
  try {
    const raw = localStorage.getItem(REPAYMENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const all = parsed as LoanRepaymentRecord[];
    const filtered = applicationId
      ? all.filter((r) => r.applicationId.toLowerCase() === applicationId.trim().toLowerCase())
      : all;
    return filtered.sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime());
  } catch {
    return [];
  }
}

export function saveLoanRepayment(repay: LoanRepaymentRecord): void {
  const ownerUid = repay.ownerUid || getCurrentOwnerUid();
  const record: LoanRepaymentRecord = {
    ...repay,
    ...(ownerUid ? { ownerUid } : {}),
  };
  const existing = getLoanRepayments();
  const deduped = [record, ...existing.filter((r) => r.id !== record.id && r.paymentId !== record.paymentId)];
  localStorage.setItem(REPAYMENTS_KEY, JSON.stringify(deduped.slice(0, 200)));
  emitUpdate();
  void syncLoanRepaymentToCloud(record).catch((e) => console.error('Cloud repayment sync failed:', e));
}

export function mergeLoanRepayments(items: LoanRepaymentRecord[]): void {
  if (!items || items.length === 0) return;
  const existing = getLoanRepayments();
  const map = new Map<string, LoanRepaymentRecord>();
  existing.forEach((r) => map.set(r.id, r));
  items.forEach((r) => map.set(r.id, r));
  const merged = Array.from(map.values())
    .sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime())
    .slice(0, 200);
  localStorage.setItem(REPAYMENTS_KEY, JSON.stringify(merged));
  emitUpdate();
}

export function getCollectionLogs(applicationId?: string): CollectionFollowUpLog[] {
  try {
    const raw = localStorage.getItem(COLLECTION_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const all = parsed as CollectionFollowUpLog[];
    const filtered = applicationId
      ? all.filter((l) => l.applicationId.toLowerCase() === applicationId.trim().toLowerCase())
      : all;
    return filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch {
    return [];
  }
}

export function addCollectionLog(log: CollectionFollowUpLog): void {
  const existing = getCollectionLogs();
  const next = [log, ...existing].slice(0, 300);
  localStorage.setItem(COLLECTION_LOGS_KEY, JSON.stringify(next));
  emitUpdate();
  void syncCollectionLogToCloud(log).catch((e) => console.error('Cloud collection log sync failed:', e));
}

export function mergeCloudCollectionLogs(cloudLogs: CollectionFollowUpLog[]): void {
  if (!cloudLogs || cloudLogs.length === 0) return;
  const existing = getCollectionLogs();
  const map = new Map<string, CollectionFollowUpLog>();
  existing.forEach((l) => map.set(l.id, l));
  cloudLogs.forEach((l) => map.set(l.id, l));
  const merged = Array.from(map.values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 300);
  localStorage.setItem(COLLECTION_LOGS_KEY, JSON.stringify(merged));
  emitUpdate();
}

/* ==================== DUPLICATE LOAN ATTEMPTS LEDGER ==================== */

export function getDuplicateLoanAttempts(): DuplicateLoanAttempt[] {
  try {
    const raw = localStorage.getItem(DUPLICATE_ATTEMPTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as DuplicateLoanAttempt[]).sort(
      (a, b) => new Date(b.attemptedAt).getTime() - new Date(a.attemptedAt).getTime()
    );
  } catch {
    return [];
  }
}

export function addDuplicateLoanAttempt(attempt: DuplicateLoanAttempt): void {
  const ownerUid = attempt.ownerUid || getCurrentOwnerUid();
  const record: DuplicateLoanAttempt = {
    ...attempt,
    ...(ownerUid ? { ownerUid } : {}),
  };
  const existing = getDuplicateLoanAttempts();
  const next = [record, ...existing.filter((d) => d.id !== record.id)].slice(0, 200);
  try {
    localStorage.setItem(DUPLICATE_ATTEMPTS_KEY, JSON.stringify(next));
    emitUpdate();
  } catch {
    // ignore quota
  }
  void syncDuplicateAttemptToCloud(record).catch((e) =>
    console.error('Cloud duplicate attempt sync failed:', e)
  );
  if (getAdminSessionToken()) {
    void pushAdminPortalStateApi({ duplicateAttempts: [record] });
  } else {
    void syncClientRecordToServerApi({ duplicateAttempt: record });
  }
}

export function mergeCloudDuplicateAttempts(items: DuplicateLoanAttempt[]): void {
  if (!Array.isArray(items) || items.length === 0) return;
  const existing = getDuplicateLoanAttempts();
  const map = new Map<string, DuplicateLoanAttempt>();
  existing.forEach((d) => map.set(d.id, d));
  items.forEach((d) => {
    if (d && d.id) map.set(d.id, d);
  });
  const merged = Array.from(map.values())
    .sort((a, b) => new Date(b.attemptedAt).getTime() - new Date(a.attemptedAt).getTime())
    .slice(0, 200);
  try {
    localStorage.setItem(DUPLICATE_ATTEMPTS_KEY, JSON.stringify(merged));
    emitUpdate();
  } catch {
    // ignore quota
  }
}

export async function syncWithServerPortalState(options: {
  isAdmin: boolean;
  client?: RegisteredClient | null;
  trackAppId?: string;
}): Promise<void> {
  await flushPendingServerSyncQueue();
  if (options.isAdmin) {
    const adminData = await fetchAdminPortalStateApi();
    if (adminData) {
      const serverApps = Array.isArray(adminData.applications)
        ? (adminData.applications as LoanApplication[])
        : [];
      const serverClients = Array.isArray(adminData.clients)
        ? (adminData.clients as RegisteredClient[])
        : [];
      const serverNotifs = Array.isArray(adminData.notifications)
        ? (adminData.notifications as ClientNotification[])
        : [];
      const serverCallbacks = Array.isArray(adminData.callbacks)
        ? (adminData.callbacks as CallbackRequest[])
        : [];
      const serverGrievances = Array.isArray(adminData.grievances)
        ? (adminData.grievances as GrievanceTicket[])
        : [];
      const serverLogs = Array.isArray(adminData.securityLogs)
        ? (adminData.securityLogs as LoginSecurityLog[])
        : [];
      const serverDuplicateAttempts = Array.isArray(adminData.duplicateAttempts)
        ? (adminData.duplicateAttempts as DuplicateLoanAttempt[])
        : [];

      if (serverApps.length > 0) mergeCloudApplications(serverApps);
      if (serverClients.length > 0) mergeCloudClients(serverClients);
      if (serverNotifs.length > 0) mergeCloudNotifications(serverNotifs);
      if (serverCallbacks.length > 0) mergeCloudCallbacks(serverCallbacks);
      if (serverGrievances.length > 0) mergeCloudGrievances(serverGrievances);
      if (serverLogs.length > 0) mergeCloudSecurityLogs(serverLogs);
      if (serverDuplicateAttempts.length > 0) {
        mergeCloudDuplicateAttempts(serverDuplicateAttempts);
      }

      if (adminData.websiteCms && typeof adminData.websiteCms === 'object') {
        applyCloudSnapshotWebsiteCms(adminData.websiteCms as WebsiteCmsConfig);
      }
      if (adminData.appConfig && typeof adminData.appConfig === 'object') {
        applyCloudSnapshotAppConfig(adminData.appConfig as AppAdminConfig);
      }
      if (Array.isArray(adminData.partners)) {
        applyCloudSnapshotPartners(adminData.partners as LendingPartnerInfo[]);
      }

      // If server store didn't have configs yet, seed current configs once
      if (!adminData.websiteCms || !adminData.appConfig || !adminData.partners) {
        await pushAdminPortalStateApi({
          websiteCms: getWebsiteConfig(),
          appConfig: getAppConfig(),
          partners: getPartnersConfig(),
          applications: getApplications(),
          clients: getRegisteredClients(),
          notifications: getClientNotifications(),
          callbacks: getCallbackRequests(),
          grievances: getGrievanceTickets(),
          securityLogs: getLoginSecurityLogs(),
          duplicateAttempts: getDuplicateLoanAttempts(),
        });
      }
    }
    return;
  }

  const pub = await fetchPublicPortalConfigApi();
  if (pub) {
    if (pub.websiteCms && typeof pub.websiteCms === 'object') {
      applyCloudSnapshotWebsiteCms(pub.websiteCms as unknown as WebsiteCmsConfig);
    }
    if (pub.appConfig && typeof pub.appConfig === 'object') {
      applyCloudSnapshotAppConfig(pub.appConfig as unknown as AppAdminConfig);
    }
    if (Array.isArray(pub.partners)) {
      applyCloudSnapshotPartners(pub.partners as unknown as LendingPartnerInfo[]);
    }
  }

  if (options.client || options.trackAppId) {
    const clientState = await fetchClientPortalStateApi({
      phone: options.client?.phone,
      email: options.client?.email,
      appId: options.trackAppId,
    });
    if (clientState) {
      if (Array.isArray(clientState.clients) && clientState.clients.length > 0) {
        mergeCloudClients(clientState.clients as RegisteredClient[]);
      }
      if (Array.isArray(clientState.applications) && clientState.applications.length > 0) {
        mergeCloudApplications(clientState.applications as LoanApplication[]);
      }
      if (Array.isArray(clientState.notifications) && clientState.notifications.length > 0) {
        mergeCloudNotifications(clientState.notifications as ClientNotification[]);
      }
      if (Array.isArray(clientState.grievances) && clientState.grievances.length > 0) {
        mergeCloudGrievances(clientState.grievances as GrievanceTicket[]);
      }
    }
  }
}

export async function seedAllLocalToCloudAsAdmin(): Promise<void> {
  const cms = getWebsiteConfig();
  await pushPublicConfigToCloud('website_cms', cms);
  await pushPublicConfigToCloud('app_admin', getAppConfig());
  await pushPublicConfigToCloud('lending_partners', { items: getPartnersConfig() });

  const apps = getApplications();
  for (const app of apps) {
    await syncLoanApplicationToCloud(app);
    await pushVerificationRecordToCloud(buildVerificationRecordForApp(app, cms));
  }
  for (const client of getRegisteredClients()) {
    await syncRegisteredClientToCloud(client);
  }
  for (const notif of getClientNotifications()) {
    await syncClientNotificationToCloud(notif);
  }
  for (const cb of getCallbackRequests()) {
    await syncCallbackRequestToCloud(cb);
  }
  for (const ticket of getGrievanceTickets()) {
    await syncGrievanceTicketToCloud(ticket);
  }
  for (const secLog of getLoginSecurityLogs()) {
    await syncLoginSecurityLogToCloud(secLog);
  }
  for (const colLog of getCollectionLogs()) {
    await syncCollectionLogToCloud(colLog);
  }
  for (const dupAttempt of getDuplicateLoanAttempts()) {
    await syncDuplicateAttemptToCloud(dupAttempt);
  }

  if (getAdminSessionToken()) {
    await pushAdminPortalStateApi({
      websiteCms: cms,
      appConfig: getAppConfig(),
      partners: getPartnersConfig(),
      applications: apps,
      clients: getRegisteredClients(),
      notifications: getClientNotifications(),
      callbacks: getCallbackRequests(),
      grievances: getGrievanceTickets(),
      securityLogs: getLoginSecurityLogs(),
      duplicateAttempts: getDuplicateLoanAttempts(),
    });
  }
}




