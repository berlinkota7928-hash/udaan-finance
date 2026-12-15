import {
  ApplicationStatus,
  DuplicateLoanAttempt,
  DuplicateMatchReason,
  LoanApplication,
} from '../types/loan';

export const DECIDED_LOAN_STATUSES = new Set<ApplicationStatus>([
  'approved',
  'rejected',
  'disbursed',
]);

export function isLoanApplicationActivePending(status?: ApplicationStatus | string): boolean {
  if (!status) return true;
  return !DECIDED_LOAN_STATUSES.has(status as ApplicationStatus);
}

const normalizeMobile = (raw?: string): string =>
  String(raw || '')
    .replace(/\D/g, '')
    .slice(-10);

const normalizeEmail = (raw?: string): string =>
  String(raw || '')
    .trim()
    .toLowerCase();

const normalizePan = (raw?: string): string => {
  const clean = String(raw || '')
    .trim()
    .toUpperCase();
  if (!clean || clean === 'ABCDE1234F' || !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(clean)) {
    return '';
  }
  return clean;
};

const normalizeName = (raw?: string): string =>
  String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

const normalizeAadhaar4 = (raw?: string): string => {
  const clean = String(raw || '')
    .replace(/\D/g, '')
    .slice(-4);
  if (clean.length !== 4 || clean === '1234' || clean === '4829') return '';
  return clean;
};

export interface BorrowerIdentityInput {
  mobile?: string;
  email?: string;
  panNumber?: string;
  aadhaarLast4?: string;
  fullName?: string;
  dob?: string;
}

export function matchBorrowerReasons(
  app: LoanApplication,
  identity: BorrowerIdentityInput
): DuplicateMatchReason[] {
  const reasons: DuplicateMatchReason[] = [];

  const inMobile = normalizeMobile(identity.mobile);
  const appMobile = normalizeMobile(app.customer?.mobile);
  if (inMobile.length === 10 && appMobile.length === 10 && inMobile === appMobile) {
    reasons.push('Mobile');
  }

  const inEmail = normalizeEmail(identity.email);
  const appEmail = normalizeEmail(app.customer?.email);
  if (inEmail && appEmail && inEmail.includes('@') && inEmail === appEmail) {
    reasons.push('Email');
  }

  const inPan = normalizePan(identity.panNumber);
  const appPan = normalizePan(app.customer?.panNumber);
  if (inPan && appPan && inPan === appPan) {
    reasons.push('PAN');
  }

  const inName = normalizeName(identity.fullName);
  const appName = normalizeName(app.customer?.fullName);
  const inAadhaar = normalizeAadhaar4(identity.aadhaarLast4);
  const appAadhaar = normalizeAadhaar4(app.customer?.aadhaarLast4);
  if (inName && appName && inName === appName && inAadhaar && appAadhaar && inAadhaar === appAadhaar) {
    reasons.push('Same Details');
  }

  return reasons;
}

export interface ActiveLoanConflictResult {
  conflictApp: LoanApplication;
  matchedBy: DuplicateMatchReason[];
}

export function findActiveLoanConflict(params: {
  applications: LoanApplication[];
  mobile?: string;
  email?: string;
  panNumber?: string;
  aadhaarLast4?: string;
  fullName?: string;
  dob?: string;
  ignoreAppId?: string;
  loanType?: string;
}): ActiveLoanConflictResult | null {
  const isIncomingCard = params.loanType === 'Credit Card';
  const sorted = [...params.applications].sort(
    (a, b) =>
      new Date(b.updatedAt || b.createdAt).getTime() -
      new Date(a.updatedAt || a.createdAt).getTime()
  );

  for (const app of sorted) {
    if (params.ignoreAppId && app.id === params.ignoreAppId) continue;
    const isAppCard =
      app.loanRequest?.loanType === 'Credit Card' ||
      Boolean(app.disbursalChecklist?.cardOrder?.isCreditCardOrder);
    // Keep Credit Card orders independent from Loans so a borrower can order a card alongside an active loan
    if (isIncomingCard !== isAppCard) continue;
    if (!isLoanApplicationActivePending(app.status)) continue;
    const matchedBy = matchBorrowerReasons(app, params);
    if (matchedBy.length > 0) {
      return { conflictApp: app, matchedBy };
    }
  }
  return null;
}

export interface DuplicateColumnMeta {
  hasDuplicateFlag: boolean;
  isRepeatBorrower: boolean;
  relatedAppsCount: number;
  activePendingCount: number;
  blockedAttemptsCount: number;
  matchedReasons: DuplicateMatchReason[];
  relatedAppIds: string[];
  latestAttemptAt?: string;
}

export function getDuplicateColumnMeta(
  app: LoanApplication,
  allApps: LoanApplication[],
  duplicateAttempts: DuplicateLoanAttempt[]
): DuplicateColumnMeta {
  const reasonSet = new Set<DuplicateMatchReason>();
  const relatedApps: LoanApplication[] = [];

  const identity: BorrowerIdentityInput = {
    mobile: app.customer?.mobile,
    email: app.customer?.email,
    panNumber: app.customer?.panNumber,
    aadhaarLast4: app.customer?.aadhaarLast4,
    fullName: app.customer?.fullName,
    dob: app.customer?.dob,
  };

  for (const other of allApps) {
    if (other.id === app.id) continue;
    const reasons = matchBorrowerReasons(other, identity);
    if (reasons.length > 0) {
      relatedApps.push(other);
      reasons.forEach((r) => reasonSet.add(r));
    }
  }

  const appMobile = normalizeMobile(app.customer?.mobile);
  const appEmail = normalizeEmail(app.customer?.email);
  const appPan = normalizePan(app.customer?.panNumber);

  const matchingAttempts = duplicateAttempts.filter((att) => {
    if (att.existingAppId === app.id) return true;
    const m = normalizeMobile(att.mobile);
    const e = normalizeEmail(att.email);
    const p = normalizePan(att.panNumber);
    return (
      (appMobile.length === 10 && m === appMobile) ||
      (Boolean(appEmail) && e === appEmail) ||
      (Boolean(appPan) && p === appPan)
    );
  });

  matchingAttempts.forEach((att) => {
    (att.matchedBy || []).forEach((r) => reasonSet.add(r));
  });

  const activePendingCount =
    (isLoanApplicationActivePending(app.status) ? 1 : 0) +
    relatedApps.filter((r) => isLoanApplicationActivePending(r.status)).length;

  const sortedAttempts = [...matchingAttempts].sort(
    (a, b) => new Date(b.attemptedAt).getTime() - new Date(a.attemptedAt).getTime()
  );

  return {
    hasDuplicateFlag: relatedApps.length > 0 || matchingAttempts.length > 0,
    isRepeatBorrower: relatedApps.length > 0,
    relatedAppsCount: relatedApps.length,
    activePendingCount,
    blockedAttemptsCount: matchingAttempts.length,
    matchedReasons: Array.from(reasonSet),
    relatedAppIds: relatedApps.map((r) => r.id),
    latestAttemptAt: sortedAttempts[0]?.attemptedAt,
  };
}
