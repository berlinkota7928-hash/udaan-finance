import {
  EmploymentOption,
  LendingPartnerName,
  LoanApplication,
  LoanType,
  RegisteredClient,
} from '../types/loan';
import {
  addApplication,
  addClientNotification,
  addDuplicateLoanAttempt,
  buildNotificationForApplication,
  getApplications,
  updateRegisteredClient,
} from './storage';
import { emitFinTechWebhookEvent, sendTransactionalEmailApi } from './webhookClient';
import { buildPremiumBankingEmailHtml, formatFormalEmailText } from './storage';
import { formatINR } from './formatters';
import { recordClientSecurityEvent } from './fraudTelemetry';
import { findActiveLoanConflict } from './duplicateLoanGuard';
import { DuplicateMatchReason } from '../types/loan';

export interface QuickEligibilitySubmitInput {
  client: RegisteredClient;
  panNumber: string;
  monthlyIncome: number;
  existingEmi: number;
  cibilScore: number;
  employmentType: EmploymentOption;
  city: string;
  requestedAmount: number;
  loanType?: LoanType;
  preferredPartner?: LendingPartnerName | 'Best Match';
}

export type QuickEligibilitySubmitResult =
  | {
      ok: true;
      duplicateBlocked?: false;
      updatedClient: RegisteredClient;
      application: LoanApplication;
    }
  | {
      ok: false;
      duplicateBlocked: true;
      existingAppId: string;
      existingStatus: string;
      matchedBy: DuplicateMatchReason[];
      error: string;
    };

export function submitEligibilityToUnderReview(
  input: QuickEligibilitySubmitInput
): QuickEligibilitySubmitResult {
  const {
    client,
    panNumber,
    monthlyIncome,
    existingEmi,
    cibilScore,
    employmentType,
    city,
    requestedAmount,
    loanType = 'Personal Loan',
    preferredPartner = 'Best Match',
  } = input;

  const isKycLocked = client.kycStatus === 'Verified';
  const cleanPan = isKycLocked && client.panNumber ? client.panNumber.trim().toUpperCase() : panNumber.trim().toUpperCase();
  const safeIncome = isKycLocked
    ? client.monthlySalary
    : Math.max(10000, Number(monthlyIncome) || client.monthlySalary || 35000);
  const safeEmployment = isKycLocked ? client.employmentType : employmentType;
  const safeCity = isKycLocked ? client.city : city.trim() || client.city;
  const safePartner = isKycLocked ? client.preferredPartner : preferredPartner;
  const safeRequested = Math.max(25000, Number(requestedAmount) || client.preApprovedLimit || 200000);

  const conflict = findActiveLoanConflict({
    applications: getApplications(),
    mobile: client.phone,
    email: client.email,
    panNumber: cleanPan,
    fullName: `${client.firstName} ${client.lastName}`.trim(),
  });

  if (conflict) {
    addDuplicateLoanAttempt({
      id: `DUP-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`,
      attemptedAt: new Date().toISOString(),
      applicantName: `${client.firstName} ${client.lastName}`.trim(),
      mobile: client.phone,
      email: client.email,
      panNumber: cleanPan,
      attemptedAmount: safeRequested,
      attemptedLoanType: loanType,
      existingAppId: conflict.conflictApp.id,
      existingStatus: conflict.conflictApp.status,
      matchedBy: conflict.matchedBy,
      source: 'Client App · Quick Eligibility',
      ownerUid: client.ownerUid,
    });
    return {
      ok: false,
      duplicateBlocked: true,
      existingAppId: conflict.conflictApp.id,
      existingStatus: conflict.conflictApp.status,
      matchedBy: conflict.matchedBy,
      error: `Your existing loan file #${conflict.conflictApp.id} is still "${conflict.conflictApp.status}". Only 1 active request is allowed until Approved or Rejected.`,
    };
  }

  const updated = isKycLocked
    ? client
    : updateRegisteredClient(client.id, {
        panNumber: cleanPan,
        monthlySalary: safeIncome,
        employmentType: safeEmployment,
        city: safeCity,
        preferredPartner: safePartner,
      }) || {
        ...client,
        panNumber: cleanPan,
        monthlySalary: safeIncome,
        employmentType: safeEmployment,
        city: safeCity,
        preferredPartner: safePartner,
      };

  const nowIso = new Date().toISOString();
  const appId = `VR-2026-${Math.floor(1000 + Math.random() * 9000)}`;
  const assignedPartner: LendingPartnerName | 'Unassigned' =
    safePartner && safePartner !== 'Best Match' ? safePartner : 'Aditya Birla Capital';

  const newApp: LoanApplication = {
    id: appId,
    ownerUid: client.ownerUid,
    createdAt: nowIso,
    updatedAt: nowIso,
    customer: {
      fullName: `${client.firstName} ${client.lastName}`.trim(),
      mobile: client.phone,
      email: client.email,
      city: safeCity || 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      panNumber: cleanPan,
      aadhaarLast4: '4829',
      dob: '1993-06-15',
      gender: 'Male',
      residenceType: 'Owned',
      currentAddress: `${safeCity || 'Mumbai'}, India`,
    },
    financials: {
      employmentType: safeEmployment,
      employerOrBusinessName: safeEmployment === 'Salaried' ? 'Verified Corporate Employer' : 'Self-Employed Enterprise',
      designationOrNature: safeEmployment,
      monthlyInHandIncome: safeIncome,
      salaryCreditBank: 'HDFC Bank',
      existingActiveEmis: Math.max(0, Number(existingEmi) || 0),
      estimatedCibilScore: Math.min(900, Math.max(550, Number(cibilScore) || 740)),
      experienceYears: 4,
    },
    loanRequest: {
      loanType,
      requestedAmount: safeRequested,
      requestedTenureMonths: 36,
      loanPurpose: 'Instant FinTech Pre-Approved Eligibility Submission',
      preferredPartner: safePartner,
      entrySource: 'Client App · Quick Eligibility',
    },
    assignedPartner,
    partnerRefNumber: `ABFL/DSA/2026/${appId.slice(-4)}`,
    status: 'underwriting',
    disbursalChecklist: {
      pennyDropVerified: false,
      eMandateStatus: 'Not Started',
    },
    documents: [
      {
        id: `doc-pan-${Date.now()}`,
        name: 'PAN Card E-KYC Verification',
        category: 'Identity Proof',
        fileName: `${cleanPan}_PAN_KYC.pdf`,
        fileSize: '420 KB',
        uploadedAt: nowIso,
        status: 'Pending Review',
      },
      ...(client.kycSelfieCapturedAt
        ? [
            {
              id: `doc-selfie-${Date.now()}`,
              name: 'Live Selfie / Liveness Photo KYC',
              category: 'Identity Proof' as const,
              fileName: `Selfie_KYC_${client.id}.jpg`,
              fileSize: '36 KB',
              uploadedAt: client.kycSelfieCapturedAt,
              status: 'Pending Review' as const,
              ...(client.kycSelfieDataUrl
                ? { fileDataUrl: client.kycSelfieDataUrl, mimeType: 'image/jpeg' }
                : {}),
            },
          ]
        : []),
      ...(client.bankStatementFileName && client.bankStatementUploadedAt
        ? [
            {
              id: `doc-bank-${Date.now()}`,
              name: `${client.bankStatementPeriod || 'Bank Statement PDF'} (${client.bankStatementBankName || 'Primary Bank'})`,
              category: 'Banking' as const,
              fileName: client.bankStatementFileName,
              fileSize: client.bankStatementFileSize || 'PDF',
              uploadedAt: client.bankStatementUploadedAt,
              status: 'Pending Review' as const,
              ...(client.bankStatementFileDataUrl
                ? { fileDataUrl: client.bankStatementFileDataUrl }
                : {}),
              ...(client.bankStatementMimeType
                ? { mimeType: client.bankStatementMimeType }
                : {}),
            },
          ]
        : []),
    ],
    timeline: [
      {
        id: `tl-ur-${Date.now()}`,
        timestamp: nowIso,
        title: 'File Under Credit Review (Underwriting)',
        description: `Eligibility check completed with PAN ${cleanPan} for ${formatINR(safeRequested)}. Credit desk is reviewing your dossier.`,
        actor: 'Udaan FinTech Automated Intake',
        stage: 'underwriting',
        isClientVisible: true,
      },
      {
        id: `tl-sub-${Date.now() - 1000}`,
        timestamp: nowIso,
        title: 'Eligibility File Logged',
        description: `Pre-approved eligibility file #${appId} registered for ${client.firstName} ${client.lastName}.`,
        actor: 'Client Portal',
        stage: 'submitted',
        isClientVisible: true,
      },
    ],
    internalNotes: [],
  };

  addApplication(newApp);

  const notif = buildNotificationForApplication(
    newApp,
    `File #${appId} Placed Under Review`,
    `Your ${loanType} eligibility file for ${formatINR(safeRequested)} with ${assignedPartner} is now Under Review. Sanction update will appear shortly.`,
    'Udaan Credit Desk'
  );
  addClientNotification(notif);

  void sendTransactionalEmailApi({
    toEmail: newApp.customer.email,
    toName: newApp.customer.fullName,
    subject: notif.emailSubject || `Application Under Review - #${appId}`,
    textBody: formatFormalEmailText(notif, newApp),
    htmlBody: buildPremiumBankingEmailHtml(notif, newApp),
    applicationId: newApp.id,
  });

  void emitFinTechWebhookEvent({
    eventType: 'eligibility.under_review',
    applicationId: newApp.id,
    partnerName: assignedPartner,
    status: 'underwriting',
    summary: `Quick eligibility submitted by ${newApp.customer.fullName} (${formatINR(safeRequested)}) -> Under Review`,
    payload: { panNumber: cleanPan, monthlyIncome: safeIncome, requestedAmount: safeRequested },
  });

  void recordClientSecurityEvent({
    clientId: updated.id,
    clientName: newApp.customer.fullName,
    phone: newApp.customer.mobile,
    email: newApp.customer.email,
    declaredCity: newApp.customer.city,
    panNumber: newApp.customer.panNumber,
    accountStatus: updated.accountStatus,
    eventType: 'LOAN_APPLY',
  });

  return { ok: true, updatedClient: updated, application: newApp };
}
