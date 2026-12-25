export type LoanType =
  | 'Personal Loan'
  | 'Instant Cash Loan'
  | 'Loan Against Mutual Funds'
  | 'Business Loan'
  | 'Two Wheeler Loan'
  | 'Home Loan'
  | 'Loan Against Property (LAP)'
  | 'MSME / Machinery Loan'
  | 'Credit Card';

export type LendingPartnerName =
  | 'Aditya Birla Capital'
  | 'Axis Bank'
  | 'Si Creva Capital'
  | 'Muthoot Finance'
  | 'Piramal Finance'
  | 'Home Credit'
  | 'TVS Credit'
  | 'Bajaj Finserv'
  | 'Tata Capital'
  | 'Direct NBFC Pool';

export type ApplicationStatus =
  | 'submitted'          // Customer applied
  | 'docs_verified'       // Agency verified documents
  | 'sent_to_partner'    // Forwarded to bank/NBFC
  | 'underwriting'       // Partner Credit Manager evaluating
  | 'approved'           // Sanctioned / Approved
  | 'rejected'           // Rejected by partner
  | 'disbursed';         // Money credited to customer account

export interface DocumentItem {
  id: string;
  name: string;
  category: 'Identity Proof' | 'Income Proof' | 'Banking' | 'Business Proof' | 'Property';
  fileName: string;
  fileSize?: string;
  fileDataUrl?: string;
  mimeType?: string;
  uploadedAt: string;
  status: 'Verified' | 'Pending Review' | 'Re-upload Requested' | 'Not Uploaded';
  reviewNote?: string;
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  title: string;
  description: string;
  actor: string;
  stage: ApplicationStatus;
  isClientVisible: boolean;
}

export interface SanctionDetails {
  sanctionedAmount: number;
  approvedRoi: number; // % p.a.
  approvedTenureMonths: number;
  monthlyEmi: number;
  processingFeePercent: number;
  processingFeeAmount: number;
  sanctionLetterNo: string;
  sanctionDate: string;
  validUntil: string;
  conditions: string[];
  disbursementDate?: string;
  disbursedAmount?: number;
  disbursementUtr?: string;
}

export interface RejectionDetails {
  rejectedBy: LendingPartnerName;
  rejectionDate: string;
  primaryReason: string;
  detailedRemarks: string;
  coolingPeriodDays: number;
  agencyRecommendation: string;
  canReapplyWithAnotherPartner: boolean;
  suggestedPartner?: LendingPartnerName;
}

export interface DisbursalChecklist {
  // Step 1: ₹999 Corporate Documentation & Legal Agreement Execution Fee (Enabled by Admin post-approval)
  docFeeEnabledByAdmin?: boolean;
  docFeeEnabledAt?: string;
  docFeeAmount?: number;
  docFeeStatus?: 'Pending Payment' | 'Under Verification' | 'Verified Paid';
  docFeeUtr?: string;
  docFeePayerUpi?: string;
  docFeePaymentApp?: string;
  docFeeReceiptDataUrl?: string;
  docFeeAdminRemark?: string;
  docFeePaidAt?: string;
  docFeeVerifiedAt?: string;
  // Admin-Controlled Refundable Security Deposit Settings (links to ₹999 fee)
  depositRefundUnlockedByAdmin?: boolean;
  depositRefundUnlockedAt?: string;
  depositHoldNote?: string;
  // Step 2: Final Approval & RBI KFS OTP e-Sign
  sanctionAcceptedAt?: string;
  eSignVerified?: boolean;
  eSignReference?: string;
  eSignDeviceSummary?: string;
  // Step 3: Customer Disbursal Bank Account & ₹1 IMPS Penny-Drop
  pennyDropVerified: boolean;
  disbursalBankName?: string;
  bankAccountLast4?: string;
  bankAccountNumberMasked?: string;
  ifscCode?: string;
  accountHolderName?: string;
  bankVerifiedAt?: string;
  // Step 4: NPCI NACH e-Mandate (Safe PCI-DSS metadata only — never full card/CVV/expiry/Aadhaar)
  eMandateStatus: 'Not Started' | 'Pending Auth' | 'Verified Active' | 'Bounced';
  eMandateMethod?: 'NetBanking' | 'Debit Card' | 'Aadhaar e-Sign' | 'UPI AutoPay';
  eMandateRef?: string;
  eMandateUmn?: string;
  eMandateBounceReason?: string;
  eMandateCompletedAt?: string;
  eMandateUpiId?: string;
  eMandatePreferredApp?: 'Paytm' | 'PhonePe' | 'Google Pay' | 'BHIM';
  eMandateBankName?: string;
  eMandateCardNetwork?: 'RuPay' | 'Visa' | 'Mastercard';
  eMandateCardLast4?: string;
  eMandateAccountHolder?: string;
  eMandateAccountLast4?: string;
  eMandateIfsc?: string;
  eMandateAadhaarMobileLast4?: string;
  eMandateSubmittedAt?: string;
  eMandateConsentAccepted?: boolean;
  eMandateProofFiles?: Array<{
    id: string;
    fileName: string;
    fileDataUrl: string;
    mimeType: string;
    uploadedAt: string;
  }>;
  eMandateProofStatus?: 'Not Uploaded' | 'Pending Review' | 'Verified' | 'Re-upload Requested';
  eMandateProofAdminRemark?: string;
  eMandateProofVerifiedAt?: string;
  // Step 5: My Loan Balance -> 3% Processing Fee + 18% GST & Admin-Controlled Bank Transfer
  processingFeePct?: number;
  processingFeeGstPct?: number;
  processingFeeBaseAmount?: number;
  processingFeeGstAmount?: number;
  processingFeeTotalAmount?: number;
  processingFeeStatus?: 'Pending Payment' | 'Under Verification' | 'Verified Paid';
  processingFeeUtr?: string;
  processingFeePayerUpi?: string;
  processingFeePaidAt?: string;
  processingFeeVerifiedAt?: string;
  processingFeeEnabledByAdmin?: boolean;
  processingFeeEnabledAt?: string;
  transferEnabledByAdmin?: boolean;
  transferEnabledAt?: string;
  transferRequestedAt?: string;
  transferRequestedBankMasked?: string;
  // Admin-Controlled Client Repayment Access (Default OFF for all new users)
  repaymentEnabledByAdmin?: boolean;
  repaymentEnabledAt?: string;
  // Credit Card Physical Order & ₹499 Delivery Fee Workflow
  cardOrder?: CreditCardOrderDetails;
  // Refund Tracking & Admin Refund Tools
  refundRecord?: RefundRecord;
  refundHistory?: RefundRecord[];
  // Admin-Highlighted Pending Issue / Loan Hold Resolver (visible to Client + Helpdesk + Admin)
  pendingIssueFix?: PendingIssueFix;
  // Admin-Controlled Loan Congratulations Popup & Banner Push (ONLY visible when Admin enables)
  adminCongratsPush?: AdminCongratsPush;
}

export interface AdminCongratsPush {
  enabled: boolean;
  showPopup: boolean;
  showBanner: boolean;
  showDocFeePayButton: boolean;
  docFeeAmount?: number;
  title: string;
  message: string;
  amountOverride?: number;
  ctaLabel?: string;
  triggerNonce: number;
  updatedAt: string;
  sentBy?: string;
}

export type PendingIssueCategory =
  | 'kyc_document'
  | 'name_mismatch'
  | 'bank_statement'
  | 'payment_utr'
  | 'enach_mandate'
  | 'location_device'
  | 'cibil_partner'
  | 'other';

export type PendingIssuePriority = 'critical' | 'normal';

export type PendingIssueStatus = 'open' | 'client_submitted' | 'resolved';

export interface PendingIssueFix {
  active: boolean;
  category: PendingIssueCategory;
  priority: PendingIssuePriority;
  status: PendingIssueStatus;
  title: string;
  reason: string;
  requiredAction: string;
  adminPhotoDataUrl?: string;
  adminPhotoCaption?: string;
  clientReplyNote?: string;
  clientProofDataUrl?: string;
  clientProofFileName?: string;
  clientSubmittedAt?: string;
  highlightedAt: string;
  updatedAt: string;
  resolvedAt?: string;
  highlightedBy: string;
}

export type RefundStatus =
  | 'Requested'
  | 'Under Review'
  | 'Approved'
  | 'Initiated'
  | 'Processed'
  | 'Failed'
  | 'Rejected';

export type RefundFeeType =
  | '₹999 Documentation Fee'
  | 'Processing Fee'
  | 'Card Delivery Fee'
  | 'Excess EMI / Overpayment'
  | 'Security / Other Fee';

export type RefundMode = 'UPI' | 'IMPS' | 'NEFT' | 'Original Source';

export interface RefundTimelineEvent {
  id: string;
  status: RefundStatus;
  title: string;
  note?: string;
  actor: string;
  timestamp: string;
}

export interface RefundRecord {
  id: string;
  applicationId: string;
  clientId?: string;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  feeType: RefundFeeType;
  originalPaidAmount: number;
  deductionAmount: number;
  refundAmount: number;
  originalPaymentUtr?: string;
  status: RefundStatus;
  mode: RefundMode;
  destinationUpi?: string;
  destinationBankName?: string;
  destinationAccountMasked?: string;
  destinationIfsc?: string;
  refundUtr?: string;
  reason: string;
  adminNote?: string;
  rejectionReason?: string;
  expectedCreditDate?: string;
  requestedAt: string;
  updatedAt: string;
  processedAt?: string;
  processedBy?: string;
  timeline: RefundTimelineEvent[];
}

export type CardApprovalStage = 'Apply' | 'Under Process' | 'Document Verification' | 'Approved';

export interface CreditCardOrderDetails {
  isCreditCardOrder: true;
  cardBrandName: string;
  cardApprovalStage?: CardApprovalStage;
  approvedCardLimit: number;
  cardAdminRemark?: string;
  nameOnCard: string;
  dob: string;
  panNumber: string;
  mobile?: string;
  email?: string;
  city?: string;
  employmentType?: string;
  monthlyIncome?: number;
  deliveryAddress: {
    line1: string;
    landmark?: string;
    city: string;
    state: string;
    pincode: string;
    mobile: string;
  };
  deliveryFeeAmount: number;
  feeStatus: 'Pending Payment' | 'Under Verification' | 'Verified Paid' | 'Re-upload Requested';
  feeUtr?: string;
  feePayerUpi?: string;
  feePaymentApp?: string;
  feeReceiptDataUrl?: string;
  feePaidAt?: string;
  feeVerifiedAt?: string;
  feeAdminRemark?: string;
  fulfillmentStatus:
    | 'Order Placed'
    | 'Payment Verified · Virtual Card Active'
    | 'Card Embossed & Dispatched'
    | 'Delivered & PIN Active';
  virtualCardLast4?: string;
  virtualCardExpiry?: string;
  courierPartner?: string;
  courierAwb?: string;
  dispatchedAt?: string;
  deliveredAt?: string;
  estimatedDeliveryText?: string;
}

export interface LoanApplication {
  id: string; // e.g. VR-2026-8941
  ownerUid?: string;
  createdAt: string;
  updatedAt: string;

  // Customer Profile
  customer: {
    fullName: string;
    mobile: string;
    email: string;
    city: string;
    state: string;
    pincode: string;
    panNumber: string;
    aadhaarLast4: string;
    dob: string;
    gender: 'Male' | 'Female' | 'Other';
    residenceType: 'Owned' | 'Rented' | 'Company Provided';
    currentAddress: string;
  };

  // Financial & Employment
  financials: {
    employmentType: 'Salaried' | 'Self Employed Professional' | 'Business Owner / MSME';
    employerOrBusinessName: string;
    designationOrNature: string;
    monthlyInHandIncome: number;
    annualTurnover?: number;
    salaryCreditBank: string;
    existingActiveEmis: number;
    estimatedCibilScore: number;
    experienceYears: number;
  };

  // Loan Request
  loanRequest: {
    loanType: LoanType;
    requestedAmount: number;
    requestedTenureMonths: number;
    loanPurpose: string;
    preferredPartner: LendingPartnerName | 'Best Match';
    entrySource?: string;
  };

  // Processing & Partner Assignment
  assignedPartner: LendingPartnerName | 'Unassigned';
  partnerRefNumber?: string; // Reference given by Aditya Birla or Axis or Si Creva
  partnerDeskNotes?: string;

  // Pipeline State
  status: ApplicationStatus;

  // Approval / Rejection / Post-Sanction Payloads
  sanctionDetails?: SanctionDetails;
  rejectionDetails?: RejectionDetails;
  disbursalChecklist?: DisbursalChecklist;

  // Documents & Timeline
  documents: DocumentItem[];
  timeline: TimelineEvent[];
  internalNotes: {
    id: string;
    timestamp: string;
    author: string;
    text: string;
  }[];
}

export interface LendingPartnerInfo {
  id: string;
  name: LendingPartnerName;
  type: 'Private Bank' | 'NBFC (Non-Banking Financial Company)' | 'Digital Conglomerate NBFC';
  tagline: string;
  description: string;
  interestRange: string;
  maxAmount: string;
  maxTenure: string;
  turnaroundTime: string;
  minCibil: number;
  minIncome: string;
  keyProducts: LoanType[];
  accentColor: string;
  badgeBg: string;
  features: string[];
  submissionEmail: string;
  contactDeskName: string;
  isActive?: boolean;
  dsaPayoutSlab?: string;
}

export type EmploymentOption = 'Salaried' | 'Self Employed Professional' | 'Business Owner / MSME';

export type SmsPermissionStatus = 'Not Asked' | 'Approved' | 'Declined' | 'Revoked by Admin';
export type SmsCategory =
  | 'Salary Credit'
  | 'Bank Credit/Debit'
  | 'Loan EMI'
  | 'UPI / Payment'
  | 'OTP / KYC'
  | 'Other Alert';

export interface SmsMetadataItem {
  id: string;
  sender: string;
  category: SmsCategory;
  snippet: string;
  detectedAmountInr?: number;
  receivedAt: string;
  syncedAt: string;
  syncMethod: 'WebOTP / Browser SMS' | 'Alert Text Sync' | 'Install Consent Metadata';
}

export interface SmsMetadataSummary {
  totalSynced: number;
  bankAlertsCount: number;
  salaryAlertsCount: number;
  emiAlertsCount: number;
  lastSender?: string;
  lastCategory?: SmsCategory;
  lastReceivedAt?: string;
  syncMode?: string;
}

export interface RegisteredClient {
  id: string; // e.g. CL-2026-101
  ownerUid?: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  employmentType: EmploymentOption;
  monthlySalary: number;
  city: string;
  pincode?: string;
  panNumber?: string;
  profileCompleted?: boolean;
  createdAt: string;
  kycStatus: 'Pending KYC' | 'Verified' | 'Reviewing';
  accountStatus: 'Active' | 'Suspended';
  preApprovedLimit: number;
  preferredPartner: LendingPartnerName | 'Best Match';
  referralCode: string;
  referralEarnings: number;
  referredByCode?: string;
  verifiedReferralsCount?: number;
  adminNote?: string;
  onboardingConsentAcceptedAt?: string;
  gpsVerifiedLat?: number;
  gpsVerifiedLng?: number;
  gpsVerifiedCity?: string;
  gpsVerifiedAt?: string;
  gpsStatus?: 'Pending' | 'Verified' | 'Re-verify Requested';
  kycSelfieDataUrl?: string;
  kycSelfieCapturedAt?: string;
  selfieStatus?: 'Pending Review' | 'Verified' | 'Re-upload Requested';
  bankStatementFileName?: string;
  bankStatementFileSize?: string;
  bankStatementFileDataUrl?: string;
  bankStatementMimeType?: string;
  bankStatementBankName?: string;
  bankStatementPeriod?: string;
  bankStatementUploadedAt?: string;
  bankStatementStatus?: 'Not Uploaded' | 'Pending Review' | 'Verified' | 'Re-upload Requested';
  kycDocuments?: DocumentItem[];
  smsPermissionStatus?: SmsPermissionStatus;
  smsPermissionGrantedAt?: string;
  smsPermissionUpdatedAt?: string;
  smsLastSyncedAt?: string;
  smsInstallContext?: string;
  smsSyncRequestedAt?: string;
  smsAdminVerified?: boolean;
  smsAdminNote?: string;
  smsMetadataSummary?: SmsMetadataSummary;
  syncedSmsRecords?: SmsMetadataItem[];
  referralPayoutStatus?: 'None' | 'Requested' | 'Paid' | 'Declined';
  referralPayoutAmount?: number;
  referralPayoutUpi?: string;
  referralPayoutRequestedAt?: string;
  referralPayoutPaidAt?: string;
  referralPayoutUtr?: string;
  referralPayoutNote?: string;
  // Admin-Controlled Repayment Option Visibility (Default OFF for all new users)
  repaymentEnabledByAdmin?: boolean;
  // Admin-Controlled CIBIL Option Visibility (Default OFF for all users until Admin enables per client)
  cibilEnabledByAdmin?: boolean;
  // Admin Productivity CRM: Priority Tag & Quick Follow-up Reminder
  adminPriorityTag?: 'hot' | 'warm' | 'inclusion';
  adminFollowUpNote?: string;
  adminFollowUpAt?: string;
}

export interface LoanProductConfig {
  id: string;
  loanType: LoanType;
  title: string;
  highlightTag: string;
  maxAmountDisplay: string;
  maxAmountNumeric: number;
  tenureOrRateSubtext: string;
  ctaLabel: 'Get now' | 'Apply now' | 'Know more';
  iconType: 'personal' | 'instant_cash' | 'mutual_fund' | 'business' | 'two_wheeler' | 'property' | 'credit_card';
  isEnabled: boolean;
  defaultPartner: LendingPartnerName | 'Best Match';
}

export interface AppAdminConfig {
  brandTitle: string;
  welcomeHeadline: string;
  welcomeMaxAmountText: string;
  adminBroadcastBanner: string;
  showBroadcastBanner: boolean;
  referralBonusAmount: number;
  showReferAndEarn: boolean;
  // Master Client-Side Feature Controls
  showGlobalSearchBar?: boolean;
  showUdaanPayUpiBanner?: boolean;
  upiCashbackText?: string;
  showOnboardingRing?: boolean;
  showBorrowerQrPass?: boolean;
  showHelpSupportShortcut?: boolean;
  showCibilChecker?: boolean;
  showCreditCardChecker?: boolean;
  creditCardProgramTitle?: string;
  creditCardMaxLimit?: number;
  creditCardMinLimit?: number;
  creditCardCashbackText?: string;
  creditCardDefaultPartner?: string;
  creditCardBadgeText?: string;
  creditCardCtaLabel?: string;
  creditCardAnnualFeeText?: string;
  creditCardEligibilityNote?: string;
  creditCardDeliveryFeeAmount?: number;
  creditCardDeliveryFeeTitle?: string;
  showBankCompare?: boolean;
  showEmiCalculator?: boolean;
  showRepaymentPlanner?: boolean;
  showRmCallbackCard?: boolean;
  showRewardPoints?: boolean;
  defaultRewardPoints?: number;
  showLendingPartnersBar?: boolean;
  showCommPreferences?: boolean;
  showPolicyReader?: boolean;
  showInstallAppBanner?: boolean;
  requireSmsPermissionOnInstall?: boolean;
  requireBiometricAppLock?: boolean;
  skipBiometricOnFreshLogin?: boolean;
  requireOnboardingVerificationGate?: boolean;
  showGpsCardOnHome?: boolean;
  showFooterInApp?: boolean;
  showRefundableDeposit?: boolean;
  showKycDocumentWizard?: boolean;
  showNewUserGuideChecklist?: boolean;
  allowProfileEditAfterLogin?: boolean;
  expandProfileEditorForNewUsers?: boolean;
  enableAaInstantBankFetch?: boolean;
  strictPincodeCityMatch?: boolean;
  defaultNewUserCity?: string;
  defaultNewUserSalary?: number;
  defaultPreApprovedLimitNewUser?: number;
  defaultNewUserEmployment?: EmploymentOption;
  portalOnboardingPolicyVersion?: number;
  pauseNewApplications?: boolean;
  maintenanceNotice?: string;
  appVersionLabel?: string;
  // Corporate ₹999 Documentation Fee & Admin-Updatable Company Payment QR
  documentationFeeAmount?: number;
  documentationFeeTitle?: string;
  showDocFeeTrustCard?: boolean;
  docFeeTrustHeading?: string;
  docFeePurposeNote?: string;
  docFeeRefundPolicyText?: string;
  docFeeRefundSlaText?: string;
  docFeeGstPercent?: number;
  companyCinNumber?: string;
  companyGstNumber?: string;
  companyOfficeAddress?: string;
  companySupportPhone?: string;
  companySupportEmail?: string;
  companyGroName?: string;
  companyGroContact?: string;
  showDisbursalReadinessBar?: boolean;
  readinessBarTitle?: string;
  readinessBarSubtitle?: string;
  readinessShowDepositStep?: boolean;
  readinessTransferRuleNote?: string;
  mandateProofInstructions?: string;
  companyPaymentQrImage?: string;
  companyUpiId?: string;
  companyUpiName?: string;
  companyBankAccountLabel?: string;
  companyQrUpdatedAt?: string;
  redirectToDocFeeAfterSubmit?: boolean;
  enableDocFeePaymentPage?: boolean;
  autoEnableDocFeeOnApprove?: boolean;
  // Geo-Fencing, City Blacklist/Whitelist & VPN Guard
  geoFenceMode?: 'allow_all' | 'whitelist_only' | 'blacklist_mode';
  geoBlockedCities?: string[];
  geoAllowedCities?: string[];
  geoBlockedStates?: string[];
  geoBlockForeignOrVpn?: boolean;
  // Admin-Controlled Client App Top Header Color & Theme
  clientHeaderThemePreset?:
    | 'udaan_blue'
    | 'royal_blue'
    | 'midnight_navy'
    | 'crisp_white'
    | 'emerald_green'
    | 'executive_slate'
    | 'amber_gold'
    | 'executive_maroon'
    | 'custom';
  clientHeaderCustomHex?: string;
  // Admin-Controlled Platinum Virtual Credit Card Visual Studio
  creditCardVisualTheme?: 'midnight_platinum' | 'obsidian_black' | 'royal_emerald' | 'imperial_gold';
  creditCardNetworkLabel?: 'VISA' | 'RuPay' | 'Mastercard';
  creditCardTierLabel?: string;
  creditCardIssuerWordmark?: string;
  creditCardTierTag?: string;
  creditCardMaskedLast4?: string;
  creditCardValidThru?: string;
  creditCardShowContactlessIcon?: boolean;
  // Admin-Controlled Floating Direct WhatsApp + 15-Min Callback Dock
  showFloatingWidgetDock?: boolean;
  showFloatingCallbackButton?: boolean;
  floatingCallbackButtonLabel?: string;
  floatingCallbackDrawerTitle?: string;
  floatingCallbackAdvisorSubtitle?: string;
  floatingCallbackSubmitLabel?: string;
  showFloatingWhatsappButton?: boolean;
  floatingWhatsappButtonLabel?: string;
  floatingWhatsappPrefillText?: string;
  showFloatingQuickControlsButton?: boolean;
  loanProducts: LoanProductConfig[];
  bulkCampaignHistory?: AdminBulkCampaignRecord[];
}

export interface AdminBulkCampaignRecord {
  id: string;
  segment: string;
  segmentLabel: string;
  title: string;
  message: string;
  sentCount: number;
  updatedBanner: boolean;
  sentAt: string;
  sentBy: string;
}

export type FraudEventType =
  | 'LOGIN_OTP'
  | 'REGISTER'
  | 'QUICK_LOGIN'
  | 'LOAN_APPLY'
  | 'SESSION_RESUME'
  | 'BLOCKED_ATTEMPT'
  | 'GPS_VERIFICATION';

export type FraudRiskLevel = 'Safe' | 'Watchlist' | 'High Risk';
export type FraudReviewStatus = 'Pending Review' | 'Verified Safe' | 'Flagged Fraud' | 'Blocked';

export interface LoginSecurityLog {
  id: string;
  ownerUid?: string;
  clientId: string;
  clientName: string;
  phone: string;
  email?: string;
  eventType: FraudEventType;
  ipAddress: string;
  city: string;
  region: string;
  country: string;
  isp: string;
  latitude?: number;
  longitude?: number;
  locationSource: 'IP Geo' | 'Browser GPS + IP' | 'Network Fallback';
  declaredCity: string;
  deviceId: string;
  deviceType: 'Android' | 'iPhone/iPad' | 'Desktop' | 'Mobile Web';
  osBrowser: string;
  screenSize: string;
  timezone: string;
  simCarrier?: string;
  asn?: string;
  connectionType?: string;
  effectiveNetwork?: string;
  riskScore: number;
  riskLevel: FraudRiskLevel;
  flags: string[];
  reviewStatus: FraudReviewStatus;
  adminRemarks?: string;
  createdAt: string;
}

export type CallbackStatus = 'Pending Call' | 'Spoken / Assessing' | 'File Logged';

export interface CallbackRequest {
  id: string;
  ownerUid?: string;
  name: string;
  phone: string;
  language: 'Hindi' | 'English' | 'Marathi' | 'Gujarati';
  preferredSlot: 'Within 15 Mins (Urgent)' | 'Morning (10 AM - 1 PM)' | 'Afternoon (2 PM - 5 PM)' | 'Evening (5 PM - 8 PM)';
  loanCategory: string;
  estimatedCibil?: string;
  status: CallbackStatus;
  createdAt: string;
  assignedRmCode?: string;
  adminFollowUpNote?: string;
  adminFollowUpAt?: string;
}

export interface RelationshipManager {
  code: string;
  name: string;
  role: string;
  hub: string;
  languages: string;
  specialization: string;
  verifiedSince: string;
}

export interface CibilJourneyItem {
  id: string;
  borrowerLabel: string;
  city: string;
  startScore: string;
  step1Partner: LendingPartnerName;
  step1Amount: string;
  endScore: string;
  step2Partner: LendingPartnerName;
  step2Amount: string;
  duration: string;
  takeaway: string;
}

export interface CommitteeMemberItem {
  id: string;
  initials: string;
  name: string;
  role: string;
  experience: string;
}

export interface CustomerAdvantageItem {
  id: string;
  title: string;
  taglineNote: string;
  description: string;
}

export interface HeroProductCardItem {
  id: string;
  loanType: LoanType;
  title: string;
  limit: string;
  sub: string;
  cta: string;
  defaultAmount: number;
  accentStyle: 'blue' | 'amber' | 'emerald' | 'lime';
  isEnabled: boolean;
}

export interface TrustGuaranteeItem {
  id: string;
  iconKey: 'paperless' | 'zero_fee' | 'bank' | 'advisor';
  title: string;
  sub: string;
  isEnabled: boolean;
}

export interface VerifiedReviewItem {
  id: string;
  borrowerName: string;
  occupationCity: string;
  productLabel: string;
  sanctionedAmount: string;
  tatText: string;
  rating: number;
  story: string;
  isEnabled: boolean;
}

export interface EmiComparisonTierItem {
  id: string;
  tierLabel: string;
  cibilRange: string;
  annualRoiPct: number;
  processingFeeText: string;
  approvalSpeed: string;
  isRecommended: boolean;
  isEnabled: boolean;
}

export interface LiveSanctionToastItem {
  id: string;
  borrowerName: string;
  city: string;
  amountText: string;
  productLabel: string;
  timeAgoText: string;
  isEnabled: boolean;
}

export interface BankRateRowItem {
  id: string;
  product: string;
  sub: string;
  roi: string;
  maxLimit: string;
  tenure: string;
  fee: string;
  actionType: 'apply' | 'credit_card';
  isEnabled: boolean;
}

export interface FaqItem {
  id: string;
  questionEn: string;
  questionHi: string;
  answerEn: string;
  answerHi: string;
  isEnabled: boolean;
}

export type FestiveThemePreset =
  | 'default'
  | 'diwali_gold'
  | 'holi_teal'
  | 'independence_tri'
  | 'republic_royal'
  | 'new_year_platinum'
  | 'emerald_fest';

export interface WebsiteCmsConfig {
  companyLegalName: string;
  brandTagline: string;
  customerAdvantageHeadline: string;
  dsaCode: string;
  cinNumber: string;
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  statSanctionsTotal: string;
  statTat: string;
  statMinCibil: string;
  statAdvanceFee: string;

  // Admin-Controlled Website Hero CTAs, Estimator & 4-Product Grid
  showHeroEligibilityEstimator?: boolean;
  heroPrimaryCtaLabel?: string;
  showHeroSecondaryCta?: boolean;
  heroSecondaryCtaLabel?: string;
  showHeroDirectApplyLink?: boolean;
  heroDirectApplyLabel?: string;
  showHeroTrackLink?: boolean;
  heroTrackLabel?: string;
  showHeroVerifyLink?: boolean;
  heroVerifyLabel?: string;
  showHeroProductGrid?: boolean;
  heroProductGridHeading?: string;
  heroProductGridSubheading?: string;
  heroProductCards?: HeroProductCardItem[];

  // Admin-Controlled Trust Guarantees Strip & Verified Borrower Reviews
  showTrustGuaranteesStrip?: boolean;
  trustGuarantees?: TrustGuaranteeItem[];
  showVerifiedReviews?: boolean;
  reviewsEyebrow?: string;
  reviewsHeading?: string;
  reviewsRatingSummary?: string;
  verifiedReviews?: VerifiedReviewItem[];

  // Admin-Controlled Top Offer Ticker Bar + Live Countdown Timer
  showTopOfferBar?: boolean;
  topOfferBarText?: string;
  topOfferBarCtaLabel?: string;
  topOfferBarCtaAction?: 'apply' | 'credit_card' | 'callback' | 'none';
  topOfferBarTheme?: 'royal_blue' | 'gold_dark' | 'emerald' | 'crimson';
  topOfferBarDismissible?: boolean;
  showTopOfferCountdown?: boolean;
  topOfferCountdownLabel?: string;
  topOfferCountdownMode?: 'daily_midnight' | 'custom_end';
  topOfferCountdownEndIso?: string;

  // Admin-Controlled Interactive EMI Comparison Matrix
  showEmiComparisonMatrix?: boolean;
  emiComparisonHeading?: string;
  emiComparisonSubheading?: string;
  emiComparisonRows?: EmiComparisonTierItem[];

  // Admin-Controlled Smart Exit / Dwell Callback Popup
  showSmartExitPopup?: boolean;
  smartExitPopupDelaySeconds?: number;
  smartExitPopupBadge?: string;
  smartExitPopupHeadline?: string;
  smartExitPopupSubtext?: string;
  smartExitPopupCtaLabel?: string;

  // Admin-Controlled Live City Disbursal Social-Proof Toasts
  showLiveSanctionToasts?: boolean;
  liveSanctionIntervalSeconds?: number;
  liveSanctionToasts?: LiveSanctionToastItem[];

  // 12. Admin-Controlled Public Quick Loan Status Tracker Bar
  showPublicTrackWidget?: boolean;
  publicTrackHeading?: string;
  publicTrackSubheading?: string;
  publicTrackPlaceholder?: string;
  publicTrackButtonLabel?: string;

  // 13. Admin-Controlled Free Credit Health & Loan Power Estimator
  showCreditHealthEstimator?: boolean;
  creditHealthHeading?: string;
  creditHealthSubheading?: string;
  creditHealthMaxFoirPct?: number;
  creditHealthSalariedMultiplier?: number;
  creditHealthBusinessMultiplier?: number;
  creditHealthCtaLabel?: string;

  // 14. Admin-Controlled 3-Step Best Loan Finder & Document Checklist
  showLoanFinderWidget?: boolean;
  loanFinderHeading?: string;
  loanFinderSubheading?: string;
  loanFinderShowDocsChecklist?: boolean;
  loanFinderSalariedDocsText?: string;
  loanFinderBusinessDocsText?: string;
  loanFinderCtaLabel?: string;

  // 15. Admin-Controlled Public Refer & Earn Spotlight
  showPublicReferAndEarn?: boolean;
  referAndEarnHeading?: string;
  referAndEarnSubheading?: string;
  referAndEarnHighlightNote?: string;
  referAndEarnCtaLabel?: string;
  referAndEarnTncNote?: string;

  // 16. Admin-Controlled Live Bank Interest Rate Schedule
  showBankRatesSection?: boolean;
  bankRateSchedule?: BankRateRowItem[];

  // 17. Admin-Controlled Bilingual Public Banking FAQs
  showFaqSection?: boolean;
  faqHeading?: string;
  faqSubheading?: string;
  faqItems?: FaqItem[];

  charterHeadline: string;
  charterDescription: string;
  helplinePhone: string;
  landlinePhone: string;
  supportEmail: string;
  officeAddress: string;
  groName: string;
  groEmail: string;
  groSla: string;

  kfsPrimeRoi: number;
  kfsStandardRoi: number;
  kfsInclusionRoi: number;
  kfsPrimeFeePct: number;
  kfsStandardFeePct: number;
  kfsGstPct: number;
  feePolicyVersion?: number;
  contactPolicyVersion?: number;
  partnersVisibilityPolicyVersion?: number;
  rbiAndZeroFeePolicyVersion?: number;

  whatsappLink?: string;
  whatsappQrImage?: string;
  facebookPageName?: string;
  facebookUrl?: string;
  instagramHandle?: string;
  instagramUrl?: string;

  showLendingPartners?: boolean;
  showRbiMentions?: boolean;
  zeroProcessingFeeMode?: boolean;
  showZeroFeeCharter: boolean;
  showKfsSimulator: boolean;
  showCibilJourneys: boolean;
  showRmVerification: boolean;
  showCallbackBooking: boolean;
  showCustomerAdvantage: boolean;

  // 18. Admin-Controlled Home Section Visibility Master Flags & Festive Theme Accent
  showHeroSection?: boolean;
  showBankingServicesHub?: boolean;
  showHowItWorksSection?: boolean;
  showRecentApprovedFeed?: boolean;
  showTrustProofSection?: boolean;
  showTrustCharterSection?: boolean;
  showFintechStorySection?: boolean;
  showBottomCtaSection?: boolean;
  festiveThemePreset?: FestiveThemePreset;
  showFestiveRibbon?: boolean;
  festiveRibbonText?: string;

  rmDirectory: RelationshipManager[];
  cibilJourneys: CibilJourneyItem[];
  creditCommittee: CommitteeMemberItem[];
  customerAdvantages: CustomerAdvantageItem[];
}

export type NotificationChannel =
  | 'Portal + Official Email + SMS'
  | 'Sanction Dispatch'
  | 'Disbursal Alert'
  | 'Underwriting Update'
  | 'EMI Due Reminder'
  | 'Admin Campaign';

export interface ClientNotification {
  id: string;
  ownerUid?: string;
  applicationId: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  partnerName: LendingPartnerName | 'Udaan Finance Desk';
  title: string;
  message: string;
  emailSubject: string;
  emailHighlights: string[];
  channel: NotificationChannel;
  stage: ApplicationStatus;
  createdAt: string;
  isRead: boolean;
  acknowledgedAt?: string;
  sentBy: string;
  hasPdfAttachment: boolean;
}

export type GrievanceStatus = 'Open' | 'Under GRO Review' | 'Resolved';

export interface GrievanceTicket {
  id: string;
  ownerUid?: string;
  applicationId: string;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  category: 'ROI / Charges Clarification' | 'Disbursal Delay' | 'CIBIL / Bureau Update' | 'RM Conduct / Support' | 'Sanction / KFS Query';
  subject: string;
  description: string;
  status: GrievanceStatus;
  adminReply?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
  adminFollowUpNote?: string;
  adminFollowUpAt?: string;
}

export interface VerificationRecord {
  applicationId: string;
  checksum: string;
  sanctionLetterNo: string;
  maskedBorrowerName: string;
  applicantMaskedName?: string;
  partnerName: string;
  loanType: string;
  sanctionedAmount: number;
  approvedRoi: number;
  tenureMonths: number;
  statusLabel: string;
  issueDate: string;
  updatedAt: string;
  recordType?: 'application' | 'borrower_pass';
  qrPassToken?: string;
  clientId?: string;
  kycStatus?: string;
  city?: string;
  preApprovedLimit?: number;
}

export type LoanRepaymentMode = 'single_emi' | 'multi_emi' | 'part_prepayment';
export type LoanRepaymentMethod =
  | 'UPI Intent'
  | 'UPI ID / Collect'
  | 'NetBanking'
  | 'Debit Card / eMandate';
export type LoanRepaymentGateway = 'RAZORPAY' | 'CASHFREE' | 'UDAAN-PG';

export interface LoanRepaymentRecord {
  id: string;
  applicationId: string;
  ownerUid?: string;
  loanAccountId: string;
  amountInr: number;
  repaymentMode: LoanRepaymentMode;
  paymentMethod: LoanRepaymentMethod;
  gateway: LoanRepaymentGateway;
  paymentId: string;
  utr: string;
  signatureVerified: boolean;
  status: 'Captured' | 'Settled';
  installmentNumbers?: number[];
  payerUpi?: string;
  webhookEventId?: string;
  notes?: string;
  paidAt: string;
}

export type CollectionCallOutcome =
  | 'Promise to Pay'
  | 'Ringing / No Answer'
  | 'Switched Off'
  | 'Callback Requested'
  | 'Paid / Settled'
  | 'Escalated / Legal';

export type CollectionDpdBucket = 'Upcoming / 0 DPD' | '1-7 DPD' | '8-30 DPD' | '30+ DPD';

export interface CollectionFollowUpLog {
  id: string;
  ownerUid?: string;
  applicationId: string;
  clientId?: string;
  borrowerName: string;
  phone: string;
  city: string;
  emiAmount: number;
  overdueDays: number;
  dpdBucket: CollectionDpdBucket;
  outcome: CollectionCallOutcome;
  ptpDate?: string;
  remark: string;
  agentName: string;
  referenceContact?: string;
  createdAt: string;
}

export type DuplicateMatchReason = 'Mobile' | 'Email' | 'PAN' | 'Same Details';

export interface DuplicateLoanAttempt {
  id: string;
  ownerUid?: string;
  existingAppId: string;
  existingStatus: ApplicationStatus;
  applicantName: string;
  mobile: string;
  email?: string;
  panNumber?: string;
  aadhaarLast4?: string;
  city?: string;
  attemptedLoanType: string;
  attemptedAmount: number;
  matchedBy: DuplicateMatchReason[];
  source: string;
  attemptedAt: string;
}

export interface BlockedEntityRule {
  id: string;
  label: string;
  clientId?: string;
  clientName?: string;
  phone?: string;
  email?: string;
  panNumber?: string;
  ipAddress?: string;
  deviceId?: string;
  blockWebsite: boolean;
  blockLogin: boolean;
  blockLoanApply: boolean;
  reason: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface AccessCheckResult {
  ok: boolean;
  allowed: boolean;
  blocked: boolean;
  blockWebsite: boolean;
  blockLogin: boolean;
  blockLoanApply: boolean;
  reason?: string;
  matchedOn?: string[];
  callerIp?: string;
  isAdminBypass?: boolean;
  updatedAt?: string;
}
