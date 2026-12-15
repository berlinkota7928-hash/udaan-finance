import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  FileImage,
  MapPin,
  Package,
  Pencil,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import type {
  AppAdminConfig,
  CardApprovalStage,
  CreditCardOrderDetails,
  LendingPartnerName,
  LoanApplication,
  LoanType,
  RegisteredClient,
} from '../../types/loan';
import {
  addApplication,
  findCreditCardOrderForCustomer,
  getApplications,
  syncWithServerPortalState,
  updateApplication,
  updateRegisteredClient,
} from '../../utils/storage';
import { formatDate, formatINR } from '../../utils/formatters';
import { useLanguage } from '../../utils/i18n';
import {
  buildUdaanQrCells,
  compressPaymentScreenshot,
  downloadUdaanQrPng,
} from '../../utils/paymentQrHelper';
import { resolveCreditCardVisualTheme } from '../../utils/creditCardTheme';

type CardFlowStep =
  | 'name'
  | 'dob'
  | 'pan'
  | 'confirm'
  | 'card_status'
  | 'order_delivery'
  | 'order_payment'
  | 'order_success';

const CARD_APPROVAL_STAGES: CardApprovalStage[] = [
  'Apply',
  'Under Process',
  'Document Verification',
  'Approved',
];

export function resolveCardApprovalStage(app?: LoanApplication): CardApprovalStage {
  const co = app?.disbursalChecklist?.cardOrder;
  if (co?.cardApprovalStage && CARD_APPROVAL_STAGES.includes(co.cardApprovalStage)) {
    return co.cardApprovalStage;
  }
  if (app?.status === 'approved' || app?.status === 'disbursed') return 'Approved';
  if (app?.status === 'docs_verified') return 'Document Verification';
  if (app?.status === 'underwriting' || app?.status === 'sent_to_partner') return 'Under Process';
  return 'Apply';
}

interface CreditCardLimitCheckerProps {
  client?: RegisteredClient | null;
  appConfig: AppAdminConfig;
  showPartners: boolean;
  isOpen: boolean;
  onToggleOpen: (nextOpen: boolean) => void;
  onClientUpdated?: (updated: RegisteredClient) => void;
  hideEntryCard?: boolean;
  onApplyProduct?: (
    loanType: LoanType,
    amount: number,
    partner: LendingPartnerName | 'Best Match'
  ) => void;
}

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

function formatDobInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function isValidDobString(dob: string): { valid: boolean; error?: string } {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dob.trim());
  if (!match) return { valid: false };
  const dd = Number(match[1]);
  const mm = Number(match[2]);
  const yyyy = Number(match[3]);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || yyyy < 1940 || yyyy > 2015) {
    return { valid: false, error: 'Please enter a valid DD/MM/YYYY date' };
  }
  const dt = new Date(yyyy, mm - 1, dd);
  if (dt.getFullYear() !== yyyy || dt.getMonth() !== mm - 1 || dt.getDate() !== dd) {
    return { valid: false, error: 'Invalid calendar date' };
  }
  const today = new Date();
  let age = today.getFullYear() - yyyy;
  const mDiff = today.getMonth() - (mm - 1);
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < dd)) age--;
  if (age < 18) {
    return { valid: false, error: 'Applicant must be at least 18 years old' };
  }
  return { valid: true };
}

function isoToDobDisplay(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return '';
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function dobDisplayToIso(dob: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dob.trim());
  if (!match) return '';
  return `${match[3]}-${match[2]}-${match[1]}`;
}

const GUEST_CARD_ORDER_ID_KEY = 'udaan_guest_card_order_id_v1';

export const CreditCardLimitChecker: React.FC<CreditCardLimitCheckerProps> = ({
  client,
  appConfig,
  showPartners,
  isOpen,
  onToggleOpen,
  onClientUpdated,
  hideEntryCard = false,
}) => {
  const { t } = useLanguage();

  const ccMinLimit = Math.max(5000, appConfig.creditCardMinLimit ?? 25000);
  const ccMaxLimit = Math.max(ccMinLimit, appConfig.creditCardMaxLimit ?? 500000);
  const deliveryFeeAmount = Math.max(0, appConfig.creditCardDeliveryFeeAmount ?? 499);
  const deliveryFeeTitle =
    appConfig.creditCardDeliveryFeeTitle ||
    'Physical Udaan Card Printing & Insured Express Delivery Fee';
  const ccProduct = appConfig.loanProducts.find((p) => p.id === 'prod-credit-card');
  const ccPartner = (showPartners
    ? ccProduct?.defaultPartner || 'Axis Bank'
    : 'Best Match') as LendingPartnerName | 'Best Match';
  const cardBrandTitle =
    appConfig.creditCardDefaultPartner || 'Udaan Platinum Visa Card';

  const initialFullName = client
    ? `${client.firstName || ''} ${client.lastName || ''}`.trim()
    : '';

  const [step, setStep] = useState<CardFlowStep>('name');
  const [fullName, setFullName] = useState<string>(initialFullName);
  const [dob, setDob] = useState<string>('');
  const [pan, setPan] = useState<string>((client?.panNumber || '').toUpperCase());
  const [consentAccepted, setConsentAccepted] = useState<boolean>(true);
  const [showConsentInfo, setShowConsentInfo] = useState<boolean>(false);

  // PAN edit bottom sheet
  const [isPanSheetOpen, setIsPanSheetOpen] = useState<boolean>(false);
  const [panDraft, setPanDraft] = useState<string>('');
  const [panAttemptsLeft, setPanAttemptsLeft] = useState<number>(3);
  const [panSheetError, setPanSheetError] = useState<string | null>(null);

  // Applicant review details collected at Confirm step for Admin review
  const [applicantMobile, setApplicantMobile] = useState<string>(client?.phone || '');
  const [applicantEmail, setApplicantEmail] = useState<string>(client?.email || '');
  const [applicantCity, setApplicantCity] = useState<string>(client?.city || '');
  const [monthlyIncomeInput, setMonthlyIncomeInput] = useState<string>(
    client?.monthlySalary ? String(client.monthlySalary) : ''
  );
  const [employmentType, setEmploymentType] = useState<RegisteredClient['employmentType']>(
    client?.employmentType || 'Salaried'
  );
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [submittingRequest, setSubmittingRequest] = useState<boolean>(false);
  const [refreshingStatus, setRefreshingStatus] = useState<boolean>(false);

  // Physical Card Delivery Address State (Step 6)
  const [deliveryMobile, setDeliveryMobile] = useState<string>(client?.phone || '');
  const [deliveryPincode, setDeliveryPincode] = useState<string>(client?.pincode || '');
  const [deliveryLine1, setDeliveryLine1] = useState<string>('');
  const [deliveryLandmark, setDeliveryLandmark] = useState<string>('');
  const [deliveryCity, setDeliveryCity] = useState<string>(client?.city || '');
  const [deliveryState, setDeliveryState] = useState<string>('');
  const [pincodeBusy, setPincodeBusy] = useState<boolean>(false);
  const [addressError, setAddressError] = useState<string | null>(null);

  // ₹499 Payment Checkout State (Step 7)
  const [paymentApp, setPaymentApp] = useState<'PhonePe' | 'Google Pay' | 'Paytm' | 'BHIM / Bank UPI'>('PhonePe');
  const [paymentUtr, setPaymentUtr] = useState<string>('');
  const [payerUpiId, setPayerUpiId] = useState<string>('');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string>('');
  const [receiptFileName, setReceiptFileName] = useState<string>('');
  const [copiedUpi, setCopiedUpi] = useState<boolean>(false);
  const [qrNotice, setQrNotice] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [submittingOrder, setSubmittingOrder] = useState<boolean>(false);

  // Persisted Card Order tracking
  const [activeOrderId, setActiveOrderId] = useState<string>(() => {
    try {
      return localStorage.getItem(GUEST_CARD_ORDER_ID_KEY) || '';
    } catch {
      return '';
    }
  });
  const [existingOrder, setExistingOrder] = useState<LoanApplication | undefined>(undefined);

  const syncExistingOrder = () => {
    const matched =
      findCreditCardOrderForCustomer({
        mobile: client?.phone || applicantMobile || deliveryMobile,
        email: client?.email || applicantEmail,
        panNumber: client?.panNumber || pan,
      }) ||
      (activeOrderId
        ? getApplications().find((a) => a.id === activeOrderId)
        : undefined);
    setExistingOrder(matched);
    return matched;
  };

  useEffect(() => {
    syncExistingOrder();
    const handleUpdate = () => syncExistingOrder();
    window.addEventListener('vittriddhi_data_update', handleUpdate);
    return () => window.removeEventListener('vittriddhi_data_update', handleUpdate);
  }, [client?.phone, client?.email, client?.panNumber, activeOrderId]);

  const handleManualStatusRefresh = async () => {
    const trackId = existingOrder?.id || activeOrderId;
    if (!trackId && !client) return;
    setRefreshingStatus(true);
    try {
      await syncWithServerPortalState({
        isAdmin: false,
        client: client || undefined,
        trackAppId: trackId || undefined,
      });
      syncExistingOrder();
    } finally {
      setRefreshingStatus(false);
    }
  };

  // Live poll Admin stage & approved limit updates while tracker modal is open
  useEffect(() => {
    if (!isOpen) return;
    const trackId = existingOrder?.id || activeOrderId;
    if (!trackId && !client) return;
    void syncWithServerPortalState({
      isAdmin: false,
      client: client || undefined,
      trackAppId: trackId || undefined,
    });
    const timer = window.setInterval(() => {
      void syncWithServerPortalState({
        isAdmin: false,
        client: client || undefined,
        trackAppId: trackId || undefined,
      });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [isOpen, existingOrder?.id, activeOrderId, client?.id]);

  useEffect(() => {
    if (!isOpen) {
      setIsPanSheetOpen(false);
      setConfirmError(null);
      setAddressError(null);
      setPaymentError(null);
      return;
    }

    const foundOrder = syncExistingOrder();
    if (foundOrder?.disbursalChecklist?.cardOrder) {
      const co = foundOrder.disbursalChecklist.cardOrder;
      setActiveOrderId(foundOrder.id);
      setFullName(co.nameOnCard || foundOrder.customer.fullName || initialFullName);
      setDob(co.dob || '');
      setPan((co.panNumber || foundOrder.customer.panNumber || '').toUpperCase());
      setApplicantMobile(co.mobile || co.deliveryAddress?.mobile || foundOrder.customer.mobile || client?.phone || '');
      setApplicantEmail(co.email || foundOrder.customer.email || client?.email || '');
      setApplicantCity(co.city || co.deliveryAddress?.city || foundOrder.customer.city || client?.city || '');
      setMonthlyIncomeInput(
        String(co.monthlyIncome || foundOrder.financials?.monthlyInHandIncome || client?.monthlySalary || '')
      );
      setEmploymentType(
        (co.employmentType as RegisteredClient['employmentType']) ||
          foundOrder.financials?.employmentType ||
          client?.employmentType ||
          'Salaried'
      );
      setDeliveryMobile(co.deliveryAddress?.mobile || co.mobile || foundOrder.customer.mobile || client?.phone || '');
      setDeliveryPincode(co.deliveryAddress?.pincode || foundOrder.customer.pincode || '');
      setDeliveryLine1(co.deliveryAddress?.line1 || '');
      setDeliveryLandmark(co.deliveryAddress?.landmark || '');
      setDeliveryCity(co.deliveryAddress?.city || co.city || foundOrder.customer.city || '');
      setDeliveryState(co.deliveryAddress?.state || foundOrder.customer.state || '');
      setPaymentUtr(co.feeUtr || '');
      setPayerUpiId(co.feePayerUpi || '');
      setReceiptDataUrl(co.feeReceiptDataUrl || '');

      const hasStartedPhysicalOrder = Boolean(
        co.feeUtr ||
          co.deliveryAddress?.line1 ||
          co.feeStatus === 'Verified Paid' ||
          co.feeStatus === 'Under Verification'
      );
      setStep(hasStartedPhysicalOrder ? 'order_success' : 'card_status');
      return;
    }

    setStep('name');
    setFullName((prev) => prev || initialFullName);
    setPan((prev) => prev || (client?.panNumber || '').toUpperCase());
    setApplicantMobile((prev) => prev || client?.phone || '');
    setApplicantEmail((prev) => prev || client?.email || '');
    setApplicantCity((prev) => prev || client?.city || '');
    setMonthlyIncomeInput((prev) => prev || (client?.monthlySalary ? String(client.monthlySalary) : ''));
    setEmploymentType(client?.employmentType || 'Salaried');
    setDeliveryMobile((prev) => prev || client?.phone || '');
    setDeliveryPincode((prev) => prev || client?.pincode || '');
    setDeliveryCity((prev) => prev || client?.city || '');
  }, [isOpen]);

  // Auto-lookup City & State from 6-digit PIN code
  useEffect(() => {
    const cleanPin = deliveryPincode.replace(/\D/g, '').slice(0, 6);
    if (cleanPin.length !== 6) return;
    let cancelled = false;
    setPincodeBusy(true);
    fetch(`/api/pincode/${cleanPin}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (data.city && !deliveryCity.trim()) setDeliveryCity(String(data.city));
        if (data.state && !deliveryState.trim()) setDeliveryState(String(data.state));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setPincodeBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [deliveryPincode]);

  const activeCardOrder = existingOrder?.disbursalChecklist?.cardOrder;
  const currentApprovalStage: CardApprovalStage = resolveCardApprovalStage(existingOrder);
  const adminApprovedLimit =
    currentApprovalStage === 'Approved' ? Math.max(0, Number(activeCardOrder?.approvedCardLimit || 0)) : 0;
  const isLimitApprovedByAdmin = currentApprovalStage === 'Approved' && adminApprovedLimit > 0;

  const dobCheck = isValidDobString(dob);
  const isNameValid = fullName.trim().replace(/\s+/g, ' ').length >= 2;
  const isPanValid = PAN_REGEX.test(pan.trim().toUpperCase());

  const companyUpiId = appConfig.companyUpiId || 'udaanfinance.corp@icici';
  const companyUpiName = appConfig.companyUpiName || 'Udaan Finance Private Limited';
  const companyBankLabel =
    appConfig.companyBankAccountLabel || 'ICICI Bank · Corporate Current A/C · BKC Mumbai';

  const orderReferenceDisplay = useMemo(
    () =>
      existingOrder?.id ||
      activeOrderId ||
      `UCD-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
    [existingOrder?.id, activeOrderId]
  );

  const upiPayUri = `upi://pay?pa=${encodeURIComponent(companyUpiId)}&pn=${encodeURIComponent(
    companyUpiName
  )}&am=${encodeURIComponent(String(deliveryFeeAmount))}&cu=INR&tn=${encodeURIComponent(
    `CardDelivery-${orderReferenceDisplay}`
  )}`;

  const qrCells = useMemo(
    () =>
      buildUdaanQrCells(
        `upi://pay?pa=${companyUpiId}&pn=${companyUpiName}&am=${deliveryFeeAmount}&cu=INR`
      ),
    [companyUpiId, companyUpiName, deliveryFeeAmount]
  );

  const openPanEditSheet = () => {
    setPanDraft(pan);
    setPanSheetError(null);
    setIsPanSheetOpen(true);
  };

  const handleConfirmPanSheet = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = panDraft.trim().toUpperCase();
    if (!PAN_REGEX.test(cleaned)) {
      setPanSheetError(
        t(
          'Enter a valid 10-character PAN (e.g. ABCDE1234F)',
          'सही 10-अक्षर का PAN नंबर डालें'
        )
      );
      return;
    }
    if (cleaned !== pan && panAttemptsLeft > 0) {
      setPanAttemptsLeft((c) => Math.max(0, c - 1));
    }
    setPan(cleaned);
    setIsPanSheetOpen(false);
  };

  const handleSubmitCardRequest = () => {
    if (!consentAccepted) return;
    const cleanMobile = applicantMobile.replace(/\D/g, '').slice(-10);
    const cleanCity = applicantCity.trim();
    const cleanIncome = Math.max(0, Number(monthlyIncomeInput.replace(/[^\d]/g, '')) || 0);
    const cleanName = fullName.trim().replace(/\s+/g, ' ');
    const cleanPan = pan.trim().toUpperCase();
    const cleanEmail = applicantEmail.trim() || client?.email || `${cleanMobile || 'guest'}@udaan-card.in`;

    if (cleanMobile.length !== 10 || !/^[6-9]/.test(cleanMobile)) {
      setConfirmError(
        t('Enter a valid 10-digit Indian mobile number', 'सही 10 अंकों का मोबाइल नंबर दर्ज करें')
      );
      return;
    }
    if (cleanCity.length < 2) {
      setConfirmError(t('Enter your current city name', 'अपने शहर का नाम दर्ज करें'));
      return;
    }
    if (cleanIncome < 5000) {
      setConfirmError(
        t('Enter your monthly net income (min ₹5,000)', 'अपनी मासिक शुद्ध आय दर्ज करें (कम से कम ₹5,000)')
      );
      return;
    }

    setConfirmError(null);
    setSubmittingRequest(true);
    try {
      const nowIso = new Date().toISOString();

      if (existingOrder) {
        setStep('card_status');
        return;
      }

      if (!existingOrder) {
        const orderId = `UCD-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 8999))}`;
        const cardOrderPayload: CreditCardOrderDetails = {
          isCreditCardOrder: true,
          cardBrandName: cardBrandTitle,
          cardApprovalStage: 'Apply',
          approvedCardLimit: 0,
          nameOnCard: cleanName,
          dob: dob.trim(),
          panNumber: cleanPan,
          mobile: cleanMobile,
          email: cleanEmail,
          city: cleanCity,
          employmentType,
          monthlyIncome: cleanIncome,
          deliveryAddress: {
            line1: '',
            city: cleanCity,
            state: '',
            pincode: client?.pincode || '',
            mobile: cleanMobile,
          },
          deliveryFeeAmount,
          feeStatus: 'Pending Payment',
          fulfillmentStatus: 'Order Placed',
          estimatedDeliveryText: '3–5 Business Days · Insured Speed Courier',
        };

        const newCardRequestApp: LoanApplication = {
          id: orderId,
          createdAt: nowIso,
          updatedAt: nowIso,
          customer: {
            fullName: cleanName,
            mobile: cleanMobile,
            email: cleanEmail,
            city: cleanCity,
            state: '',
            pincode: client?.pincode || '',
            panNumber: cleanPan,
            aadhaarLast4: '0000',
            dob: dobDisplayToIso(dob) || '1996-01-01',
            gender: 'Male',
            residenceType: 'Owned',
            currentAddress: cleanCity,
          },
          financials: {
            employmentType: employmentType || 'Salaried',
            employerOrBusinessName: 'Self / Declared',
            designationOrNature: employmentType || 'Salaried',
            monthlyInHandIncome: cleanIncome,
            salaryCreditBank: 'Primary Bank',
            existingActiveEmis: 0,
            estimatedCibilScore: 735,
            experienceYears: 3,
          },
          loanRequest: {
            loanType: 'Credit Card',
            requestedAmount: 0,
            requestedTenureMonths: 12,
            loanPurpose: `${cardBrandTitle} Limit Evaluation`,
            preferredPartner: ccPartner,
            entrySource: client ? 'Client App Credit Card Check' : 'Public Credit Card Check',
          },
          assignedPartner: ccPartner === 'Best Match' ? 'Axis Bank' : ccPartner,
          status: 'submitted',
          disbursalChecklist: {
            pennyDropVerified: false,
            eMandateStatus: 'Not Started',
            cardOrder: cardOrderPayload,
          },
          documents: [],
          timeline: [
            {
              id: `TL-${Date.now()}`,
              timestamp: nowIso,
              title: 'Credit Card Request Applied (Stage 1: Apply)',
              description: `${cleanName} (${cleanCity}) submitted PAN, DOB & income ₹${cleanIncome.toLocaleString('en-IN')}/mo for Admin credit limit approval.`,
              actor: cleanName,
              stage: 'submitted',
              isClientVisible: true,
            },
          ],
          internalNotes: [],
        };

        addApplication(newCardRequestApp, { bypassDuplicateCheck: true });
        try {
          localStorage.setItem(GUEST_CARD_ORDER_ID_KEY, orderId);
        } catch {
          // ignore
        }
        setActiveOrderId(orderId);
        setExistingOrder(newCardRequestApp);
      }

      if (client) {
        const parts = cleanName.split(' ');
        const firstName = parts[0] || client.firstName;
        const lastName = parts.slice(1).join(' ');
        const updatedClient = updateRegisteredClient(client.id, {
          ...(client.kycStatus !== 'Verified' ? { firstName, lastName, panNumber: cleanPan } : {}),
          city: cleanCity,
          monthlySalary: cleanIncome,
          employmentType,
        });
        if (updatedClient && onClientUpdated) onClientUpdated(updatedClient);
      }

      setDeliveryMobile((prev) => prev || cleanMobile);
      setDeliveryCity((prev) => prev || cleanCity);
      setStep('card_status');
    } catch (err) {
      setConfirmError(err instanceof Error ? err.message : 'Unable to submit request. Please try again.');
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleProceedFromAddress = () => {
    const cleanMobile = deliveryMobile.replace(/\D/g, '').slice(-10);
    const cleanPin = deliveryPincode.replace(/\D/g, '').slice(0, 6);
    if (cleanMobile.length !== 10 || !/^[6-9]/.test(cleanMobile)) {
      setAddressError(
        t('Enter a valid 10-digit Indian mobile number for courier delivery', 'डिलीवरी के लिए सही 10 अंकों का मोबाइल नंबर डालें')
      );
      return;
    }
    if (cleanPin.length !== 6) {
      setAddressError(t('Enter a valid 6-digit delivery PIN code', 'सही 6 अंकों का पिन कोड डालें'));
      return;
    }
    if (deliveryLine1.trim().length < 6) {
      setAddressError(
        t('Enter complete house/flat no., building & street address', 'पूरा मकान नंबर, गली और मोहल्ले का पता लिखें')
      );
      return;
    }
    if (deliveryCity.trim().length < 2 || deliveryState.trim().length < 2) {
      setAddressError(t('Enter your delivery City and State', 'डिलीवरी शहर और राज्य का नाम भरें'));
      return;
    }
    setAddressError(null);
    setStep('order_payment');
  };

  const handleScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressPaymentScreenshot(file);
      setReceiptDataUrl(compressed);
      setReceiptFileName(file.name);
      setPaymentError(null);
    } catch {
      setPaymentError(t('Could not attach image. You can still submit with UTR.', 'फोटो अपलोड नहीं हुई, आप UTR से सबमिट कर सकते हैं।'));
    }
  };

  const handleConfirmCardOrderPayment = () => {
    const cleanUtr = paymentUtr.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (deliveryFeeAmount > 0 && cleanUtr.length < 10) {
      setPaymentError(
        t(
          'Enter valid 12-digit UPI UTR / Reference No. after completing ₹' + deliveryFeeAmount + ' payment',
          '₹' + deliveryFeeAmount + ' पेमेंट के बाद 12 अंकों का UPI UTR / रेफरेंस नंबर डालें'
        )
      );
      return;
    }

    setPaymentError(null);
    setSubmittingOrder(true);

    try {
      const cleanMobile =
        deliveryMobile.replace(/\D/g, '').slice(-10) ||
        applicantMobile.replace(/\D/g, '').slice(-10) ||
        client?.phone ||
        '9000000000';
      const cleanPin = deliveryPincode.replace(/\D/g, '').slice(0, 6);
      const cleanPan = (pan || client?.panNumber || 'PENDINGPAN1').trim().toUpperCase();
      const cleanIncome = Math.max(0, Number(monthlyIncomeInput.replace(/[^\d]/g, '')) || 0);
      const nowIso = new Date().toISOString();
      const existingCo = existingOrder?.disbursalChecklist?.cardOrder;
      const lockedApprovedLimit = existingCo?.approvedCardLimit || adminApprovedLimit;

      const cardOrderPayload: CreditCardOrderDetails = {
        isCreditCardOrder: true,
        cardBrandName: existingCo?.cardBrandName || cardBrandTitle,
        cardApprovalStage: existingCo?.cardApprovalStage || 'Approved',
        approvedCardLimit: lockedApprovedLimit,
        ...(existingCo?.cardAdminRemark ? { cardAdminRemark: existingCo.cardAdminRemark } : {}),
        nameOnCard: fullName.trim() || initialFullName || 'Udaan Cardholder',
        dob: dob.trim() || '01/01/1995',
        panNumber: cleanPan,
        mobile: existingCo?.mobile || cleanMobile,
        email: existingCo?.email || applicantEmail || client?.email,
        city: existingCo?.city || deliveryCity.trim(),
        employmentType: existingCo?.employmentType || employmentType,
        monthlyIncome: existingCo?.monthlyIncome || cleanIncome,
        deliveryAddress: {
          line1: deliveryLine1.trim(),
          ...(deliveryLandmark.trim() ? { landmark: deliveryLandmark.trim() } : {}),
          city: deliveryCity.trim(),
          state: deliveryState.trim(),
          pincode: cleanPin,
          mobile: cleanMobile,
        },
        deliveryFeeAmount,
        feeStatus: deliveryFeeAmount === 0 ? 'Verified Paid' : 'Under Verification',
        feeUtr: cleanUtr || 'FREE-WAIVED',
        ...(payerUpiId.trim() ? { feePayerUpi: payerUpiId.trim() } : {}),
        feePaymentApp: paymentApp,
        ...(receiptDataUrl ? { feeReceiptDataUrl: receiptDataUrl } : {}),
        feePaidAt: nowIso,
        fulfillmentStatus: existingCo?.fulfillmentStatus || 'Order Placed',
        estimatedDeliveryText: '3–5 Business Days · Insured Speed Courier',
      };

      if (existingOrder) {
        const updated = updateApplication(existingOrder.id, {
          customer: {
            ...existingOrder.customer,
            fullName: cardOrderPayload.nameOnCard,
            mobile: cleanMobile,
            city: deliveryCity.trim(),
            state: deliveryState.trim(),
            pincode: cleanPin,
            panNumber: cleanPan,
            dob: dobDisplayToIso(dob) || existingOrder.customer.dob,
            currentAddress: `${deliveryLine1.trim()}${deliveryLandmark.trim() ? `, Near ${deliveryLandmark.trim()}` : ''}`,
          },
          loanRequest: {
            ...existingOrder.loanRequest,
            requestedAmount: lockedApprovedLimit,
          },
          disbursalChecklist: {
            pennyDropVerified: Boolean(existingOrder.disbursalChecklist?.pennyDropVerified),
            eMandateStatus: existingOrder.disbursalChecklist?.eMandateStatus || 'Not Started',
            ...(existingOrder.disbursalChecklist || {}),
            cardOrder: cardOrderPayload,
          },
          timeline: [
            ...(existingOrder.timeline || []),
            {
              id: `TL-${Date.now()}`,
              timestamp: nowIso,
              title: `₹${deliveryFeeAmount} Card Delivery UTR Submitted (${cleanUtr})`,
              description: `Card delivery order updated for ${deliveryCity.trim()} (${cleanPin}) via ${paymentApp}.`,
              actor: cardOrderPayload.nameOnCard,
              stage: existingOrder.status,
              isClientVisible: true,
            },
          ],
        });
        if (updated) {
          setExistingOrder(updated);
          setActiveOrderId(updated.id);
        }
      }

      if (client) {
        updateRegisteredClient(client.id, {
          panNumber: cleanPan,
          pincode: cleanPin,
          city: deliveryCity.trim(),
        });
      }

      setStep('order_success');
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : 'Unable to submit order. Please try again.');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleStepBack = () => {
    if (step === 'name') {
      onToggleOpen(false);
    } else if (step === 'dob') {
      setStep('name');
    } else if (step === 'pan') {
      setStep('dob');
    } else if (step === 'confirm') {
      setStep('pan');
    } else if (step === 'card_status') {
      onToggleOpen(false);
    } else if (step === 'order_delivery') {
      setStep('card_status');
    } else if (step === 'order_payment') {
      setStep('order_delivery');
    } else if (step === 'order_success') {
      onToggleOpen(false);
    }
  };

  const renderUdaanVirtualCard = (options?: {
    showEditButton?: boolean;
    attachedPanFooter?: boolean;
    limitBadge?: number;
    limitPendingLabel?: string;
    maskedDigits?: string;
    statusLine?: string;
  }) => {
    const showEditBtn = options?.showEditButton ?? false;
    const attachedPanFooter = options?.attachedPanFooter ?? false;

    const visualTheme = resolveCreditCardVisualTheme(appConfig.creditCardVisualTheme);
    const issuerWordmark = (appConfig.creditCardIssuerWordmark || 'udaan').trim() || 'udaan';
    const tierTag = (appConfig.creditCardTierTag || 'Platinum').trim();
    const networkLabel = appConfig.creditCardNetworkLabel || 'VISA';
    const tierLabel = (appConfig.creditCardTierLabel || 'Infinite').trim();
    const last4 = (appConfig.creditCardMaskedLast4 || '4912').replace(/\D/g, '').slice(-4) || '4912';
    const validThru = (appConfig.creditCardValidThru || '12/31').trim() || '12/31';
    const showContactless = appConfig.creditCardShowContactlessIcon !== false;
    const displayMaskedDigits = options?.maskedDigits || `••••  ••••  ••••  ${last4}`;

    return (
      <div className="w-full max-w-[365px] mx-auto">
        <div
          className={`relative overflow-hidden ${visualTheme.gradientClass} text-white p-5 sm:p-6 shadow-[0_18px_40px_-12px_rgba(8,41,88,0.65)] border ${visualTheme.borderClass} ${
            attachedPanFooter ? 'rounded-t-2xl' : 'rounded-2xl'
          } aspect-[1.6/1] flex flex-col justify-between`}
        >
          {/* Metallic Sheen & Geometric Guilloche Accents */}
          <div className="pointer-events-none absolute -left-10 -top-14 w-44 h-[180%] rotate-[24deg] bg-gradient-to-r from-transparent via-white/10 to-transparent" />
          <div className="pointer-events-none absolute -right-10 -bottom-10 w-44 h-44 rounded-full bg-lime-400/15 blur-2xl" />
          <div className="pointer-events-none absolute right-3 -top-6 w-36 h-36 rotate-45 border-l border-b border-white/10" />

          {/* Top Row: Udaan Platinum Branding + Contactless NFC Icon */}
          <div className="relative flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className={`text-xl font-black italic tracking-tight ${visualTheme.accentTextClass} leading-none`}>
                {issuerWordmark}
              </span>
              {tierTag && (
                <span className={`text-[10px] font-bold uppercase tracking-[0.18em] ${visualTheme.subTextClass}`}>
                  {tierTag}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-semibold tracking-wide text-slate-300 truncate max-w-[140px]">
                {cardBrandTitle}
              </span>
              {showContactless && (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className={`w-4 h-4 ${visualTheme.subTextClass} shrink-0`}
                >
                  <path
                    d="M6.5 8.5a6 6 0 0 1 0 7M10 6.5a9 9 0 0 1 0 11M13.5 4.5a12 12 0 0 1 0 15"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              )}
            </div>
          </div>

          {/* Middle Row: Realistic Gold EMV Chip + Approved Limit / Pending Status */}
          <div className="relative flex items-center justify-between gap-3 pt-1">
            {/* Metallic Gold EMV Chip */}
            <div className="w-11 h-8 rounded-md bg-gradient-to-br from-[#FDE68A] via-[#F59E0B] to-[#B45309] border border-amber-200/80 shadow-inner p-1 flex flex-col justify-between shrink-0">
              <div className="w-full h-px bg-amber-950/35" />
              <div className="flex items-center justify-between gap-1 flex-1">
                <div className="w-2.5 h-3.5 border border-amber-950/35 rounded-[2px]" />
                <div className="w-2.5 h-3.5 border border-amber-950/35 rounded-[2px]" />
              </div>
              <div className="w-full h-px bg-amber-950/35" />
            </div>

            {options?.limitBadge ? (
              <div className="text-right">
                <span className={`text-[10px] font-bold uppercase tracking-wider ${visualTheme.accentTextClass} block`}>
                  {t('Approved Card Limit', 'स्वीकृत कार्ड लिमिट')}
                </span>
                <span className="text-xl sm:text-2xl font-black font-mono text-white tabular-nums leading-tight">
                  {formatINR(options.limitBadge)}
                </span>
              </div>
            ) : options?.limitPendingLabel ? (
              <div className="text-right">
                <span className={`text-[10px] font-bold uppercase tracking-wider ${visualTheme.subTextClass} block`}>
                  {t('Credit Limit', 'क्रेडिट लिमिट')}
                </span>
                <span className={`text-xs sm:text-sm font-extrabold ${visualTheme.accentTextClass} leading-tight`}>
                  {options.limitPendingLabel}
                </span>
              </div>
            ) : (
              <div className="text-right">
                <span className={`text-[10px] font-bold uppercase tracking-wider ${visualTheme.subTextClass} block`}>
                  {t('Lifetime Free Card', 'लाइफटाइम फ्री कार्ड')}
                </span>
                <span className={`text-xs font-extrabold ${visualTheme.accentTextClass}`}>
                  {formatINR(ccMinLimit)} – {formatINR(ccMaxLimit)}
                </span>
              </div>
            )}
          </div>

          {/* Card Number Line */}
          <div className="relative pt-1 flex items-center justify-between gap-2">
            <span className="font-mono text-xs sm:text-sm font-semibold tracking-[0.18em] text-slate-200/95 tabular-nums">
              {displayMaskedDigits}
            </span>
            <span className="text-[9px] font-mono uppercase tracking-wider text-slate-300/80 shrink-0">
              Valid Thru {validThru}
            </span>
          </div>

          {/* Bottom Row: Cardholder Name + Edit or Network Emblem */}
          <div className="relative flex items-end justify-between gap-3 pt-1">
            <div className="min-w-0 space-y-0.5">
              {fullName.trim() ? (
                <p className="text-sm sm:text-[15px] font-mono font-bold tracking-wider uppercase text-white truncate">
                  {fullName.trim()}
                </p>
              ) : (
                <p className="text-xs font-mono uppercase text-slate-300/50 tracking-wider">
                  {t('Cardholder Name', 'कार्डधारक का नाम')}
                </p>
              )}
              {options?.statusLine ? (
                <p className={`text-[11px] font-medium ${visualTheme.subTextClass} truncate`}>
                  {options.statusLine}
                </p>
              ) : (
                dob.trim() && (
                  <p className={`text-xs font-mono ${visualTheme.subTextClass} tabular-nums tracking-wider`}>
                    DOB {dob.trim()}
                  </p>
                )
              )}
            </div>

            {showEditBtn ? (
              <button
                type="button"
                onClick={() => setStep('name')}
                className="min-h-[32px] px-3 py-1 rounded-full bg-white text-slate-900 hover:bg-slate-100 font-bold text-xs inline-flex items-center gap-1.5 shadow-sm shrink-0 transition-colors"
              >
                <Pencil className="w-3 h-3" />
                <span>{t('Edit', 'बदलें')}</span>
              </button>
            ) : (
              <div className="text-right shrink-0">
                <span className="text-base sm:text-lg font-black italic tracking-tight text-white leading-none block">
                  {networkLabel}
                </span>
                {tierLabel && (
                  <span className={`text-[8px] font-bold uppercase tracking-[0.2em] ${visualTheme.accentTextClass} block`}>
                    {tierLabel}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {attachedPanFooter && (
          <div className="bg-slate-50 dark:bg-slate-800/90 border-x border-b border-slate-200 dark:border-slate-700 rounded-b-2xl px-4 py-3 flex items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-3 text-xs sm:text-sm">
              <span className="font-semibold text-slate-500 dark:text-slate-400">PAN</span>
              <strong className="font-mono font-extrabold text-slate-900 dark:text-white tracking-wider uppercase">
                {pan || '----------'}
              </strong>
            </div>
            <button
              type="button"
              onClick={openPanEditSheet}
              aria-label="Edit PAN number"
              className="min-w-[36px] min-h-[36px] rounded-xl hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors"
            >
              <Pencil className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    );
  };

  if (hideEntryCard && !isOpen) {
    return null;
  }

  const hasPlacedPhysicalOrder = Boolean(
    activeCardOrder &&
      (activeCardOrder.feeUtr ||
        activeCardOrder.deliveryAddress?.line1 ||
        activeCardOrder.feeStatus === 'Verified Paid' ||
        activeCardOrder.feeStatus === 'Under Verification')
  );

  return (
    <div id={hideEntryCard ? undefined : 'check-credit-limit-section'}>
      {/* Home Entry Card */}
      {!hideEntryCard && (
        <div className="rounded-2xl bg-gradient-to-br from-[#07142B] via-[#0B1E3E] to-[#0D2E20] text-white p-4 sm:p-5 border border-lime-400/35 shadow-md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              {(() => {
                const miniTheme = resolveCreditCardVisualTheme(appConfig.creditCardVisualTheme);
                const miniWordmark = (appConfig.creditCardIssuerWordmark || 'udaan').trim() || 'udaan';
                const miniNetwork = appConfig.creditCardNetworkLabel || 'VISA';
                const miniLast4 = (appConfig.creditCardMaskedLast4 || '4912').replace(/\D/g, '').slice(-4) || '4912';
                return (
                  <div className={`w-16 h-11 rounded-xl ${miniTheme.gradientClass} text-white flex flex-col justify-between p-1.5 shrink-0 shadow-sm border ${miniTheme.borderClass}`}>
                    <div className="flex items-center justify-between">
                      <span className={`text-[8px] font-black italic ${miniTheme.accentTextClass} leading-none truncate max-w-[36px]`}>
                        {miniWordmark}
                      </span>
                      <span className="w-2.5 h-2 rounded-[2px] bg-amber-300 inline-block shrink-0" />
                    </div>
                    <div className="flex items-center justify-between">
                      <span className={`text-[7px] font-mono ${miniTheme.subTextClass}`}>•••• {miniLast4}</span>
                      <span className="text-[7px] font-black italic text-white">{miniNetwork}</span>
                    </div>
                  </div>
                );
              })()}
              <div className="space-y-0.5 min-w-0">
                {activeCardOrder ? (
                  !isLimitApprovedByAdmin ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        <span className="text-lime-300">
                          {t(`Stage: ${currentApprovalStage}`, `चरण: ${currentApprovalStage}`)}
                        </span>
                        <span className="text-white/30">·</span>
                        <span className="font-mono text-slate-300">{existingOrder?.id}</span>
                      </div>
                      <h3 className="text-sm sm:text-base font-black text-white truncate">
                        {t(
                          `Card Request: ${currentApprovalStage}`,
                          `क्रेडिट कार्ड स्टेटस: ${currentApprovalStage}`
                        )}
                      </h3>
                      <p className="text-xs text-slate-300 truncate">
                        {t(
                          'Apply → Under Process → Document Verification → Approved',
                          'आवेदन व डॉक्यूमेंट वेरिफिकेशन के बाद आपकी लिमिट दिखेगी'
                        )}
                      </p>
                    </>
                  ) : !hasPlacedPhysicalOrder ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        <span className="text-lime-300">{t('Approved ✓', 'स्वीकृत ✓')}</span>
                        <span className="text-white/30">·</span>
                        <span className="font-mono text-slate-300">{existingOrder?.id}</span>
                      </div>
                      <h3 className="text-sm sm:text-base font-black text-white truncate">
                        {t(
                          `Approved Card Limit: ${formatINR(adminApprovedLimit)}`,
                          `स्वीकृत कार्ड लिमिट: ${formatINR(adminApprovedLimit)}`
                        )}
                      </h3>
                      <p className="text-xs text-slate-300 tabular-nums truncate">
                        {t(
                          `Your limit is approved! Order physical card for ₹${deliveryFeeAmount} delivery.`,
                          `लिमिट स्वीकृत हो गई है! ₹${deliveryFeeAmount} डिलीवरी पर कार्ड मंगाएं।`
                        )}
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        <span className="text-lime-300">
                          {activeCardOrder.fulfillmentStatus}
                        </span>
                        <span className="text-white/30">·</span>
                        <span className="font-mono text-slate-300">{existingOrder?.id}</span>
                      </div>
                      <h3 className="text-sm sm:text-base font-black text-white truncate">
                        {t(
                          `Udaan Card Limit: ${formatINR(adminApprovedLimit)}`,
                          `उड़ान कार्ड लिमिट: ${formatINR(adminApprovedLimit)}`
                        )}
                      </h3>
                      <p className="text-xs text-slate-300 tabular-nums truncate">
                        {activeCardOrder.feeStatus === 'Verified Paid'
                          ? t(
                              `Card Fee Paid ✓ · ${activeCardOrder.courierAwb ? `Tracking: ${activeCardOrder.courierAwb}` : 'Virtual Card Ready & Dispatching'}`,
                              `₹${activeCardOrder.deliveryFeeAmount} पेमेंट सत्यापित ✓ · कार्ड उपयोग व डिलीवरी ट्रैकिंग देखें`
                            )
                          : activeCardOrder.feeStatus === 'Under Verification'
                          ? t(
                              `₹${activeCardOrder.deliveryFeeAmount} UTR Under Verification · Dispatch to ${activeCardOrder.deliveryAddress.city}`,
                              `₹${activeCardOrder.deliveryFeeAmount} पेमेंट जांच में है · डिलीवरी: ${activeCardOrder.deliveryAddress.city}`
                            )
                          : t(
                              `Pay ₹${activeCardOrder.deliveryFeeAmount} Delivery Fee to Activate & Dispatch Card`,
                              `कार्ड एक्टिवेट व डिलीवरी के लिए ₹${activeCardOrder.deliveryFeeAmount} फीस भरें`
                            )}
                      </p>
                    </>
                  )
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      <span className="text-lime-300">
                        {appConfig.creditCardBadgeText || 'Lifetime Free · ₹0 Joining Fee'}
                      </span>
                      <span className="text-white/30">·</span>
                      <span className="text-slate-300">{cardBrandTitle}</span>
                    </div>
                    <h3 className="text-sm sm:text-base font-black text-white truncate">
                      {appConfig.creditCardProgramTitle ||
                        t(
                          'Check Credit Limit · Instant Udaan Card',
                          'क्रेडिट लिमिट जांचें · उड़ान क्रेडिट कार्ड'
                        )}
                    </h3>
                    <p className="text-xs text-slate-300 tabular-nums truncate">
                      {formatINR(ccMinLimit)} – {formatINR(ccMaxLimit)} ·{' '}
                      {appConfig.creditCardCashbackText || '5% Cashback on Shopping, Fuel & Dining'}
                    </p>
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onToggleOpen(true);
              }}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 bg-gradient-to-r from-[#C8FB3A] via-[#9AE918] to-[#65C70A] hover:brightness-105 text-[#112E03] text-xs font-black rounded-full shrink-0 transition-all shadow-sm flex items-center justify-center gap-2"
            >
              <CreditCard className="w-4 h-4" />
              <span>
                {activeCardOrder
                  ? !isLimitApprovedByAdmin
                    ? t('Check Status →', 'स्टेटस देखें →')
                    : !hasPlacedPhysicalOrder ||
                      activeCardOrder.feeStatus === 'Pending Payment' ||
                      activeCardOrder.feeStatus === 'Re-upload Requested'
                    ? t(`Order Card (₹${deliveryFeeAmount}) →`, `कार्ड मंगाएं (₹${deliveryFeeAmount}) →`)
                    : t('View My Card & Track Order →', 'कार्ड व डिलीवरी स्टेटस देखें →')
                  : appConfig.creditCardCtaLabel ||
                    t('Check Credit Limit →', 'क्रेडिट लिमिट जांचें →')}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Focused Step-by-Step Udaan Green Card & 4-Stage Approval Modal */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Udaan Finance Credit Card Limit Check"
        >
          <div className="relative w-full sm:max-w-[440px] h-[94dvh] sm:h-auto sm:max-h-[92dvh] bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
            {/* Minimal Top Bar */}
            <div className="flex items-center justify-between px-4 py-2.5 bg-transparent shrink-0">
              <button
                type="button"
                onClick={handleStepBack}
                aria-label="Go Back"
                className="min-w-[38px] min-h-[38px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-300 flex items-center justify-center transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {step === 'name'
                  ? '1 / 4'
                  : step === 'dob'
                  ? '2 / 4'
                  : step === 'pan'
                  ? '3 / 4'
                  : step === 'confirm'
                  ? '4 / 4'
                  : step === 'card_status'
                  ? isLimitApprovedByAdmin
                    ? t('Approved Limit', 'स्वीकृत लिमिट')
                    : t('Card Application Status', 'कार्ड आवेदन स्टेटस')
                  : step === 'order_delivery'
                  ? t('Card Delivery Address', 'कार्ड डिलीवरी पता')
                  : step === 'order_payment'
                  ? t(`Pay ₹${deliveryFeeAmount} Card Delivery`, `₹${deliveryFeeAmount} डिलीवरी पेमेंट`)
                  : t('My Udaan Card', 'मेरा उड़ान कार्ड')}
              </span>

              <button
                type="button"
                onClick={() => onToggleOpen(false)}
                aria-label="Close"
                className="min-w-[38px] min-h-[38px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-900 text-slate-500 dark:text-slate-400 flex items-center justify-center transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body Content */}
            <div className="flex-1 overflow-y-auto flex flex-col">
              {/* STEP 1: NAME AS PER PAN */}
              {step === 'name' && (
                <div className="flex-1 flex flex-col justify-between px-6 pt-3 pb-6">
                  <div className="space-y-8">
                    {renderUdaanVirtualCard()}

                    <div className="text-center space-y-3">
                      <label
                        htmlFor="udaan-cc-name"
                        className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 block"
                      >
                        {t('Enter your name as per PAN', 'PAN के अनुसार अपना पूरा नाम दर्ज करें')}
                      </label>
                      <input
                        id="udaan-cc-name"
                        type="text"
                        autoFocus
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={t('Enter your full name', 'पूरा नाम लिखें')}
                        className="w-full text-center text-2xl sm:text-[26px] font-bold text-slate-900 dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-600 bg-transparent border-0 border-b-2 border-slate-200 dark:border-slate-800 focus:border-[#78D010] focus:outline-none pb-2 transition-colors"
                      />
                    </div>
                  </div>

                  <div className="pt-6">
                    <button
                      type="button"
                      disabled={!isNameValid}
                      onClick={() => setStep('dob')}
                      className={`w-full min-h-[50px] py-3 rounded-full font-bold text-sm transition-all ${
                        isNameValid
                          ? 'bg-[#94E218] hover:bg-[#85D40C] text-[#112B04] shadow-sm'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {t('Next', 'आगे बढ़ें')}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 2: DATE OF BIRTH */}
              {step === 'dob' && (
                <div className="flex-1 flex flex-col justify-between px-6 pt-3 pb-6">
                  <div className="space-y-8">
                    {renderUdaanVirtualCard({ showEditButton: true })}

                    <div className="text-center space-y-3">
                      <label
                        htmlFor="udaan-cc-dob"
                        className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 block"
                      >
                        {t('Enter your date of birth', 'अपनी जन्म तिथि दर्ज करें')}
                      </label>

                      <div className="flex items-center justify-center gap-2 max-w-[280px] mx-auto border-b-2 border-slate-200 dark:border-slate-800 focus-within:border-[#78D010] pb-2 transition-colors">
                        <input
                          id="udaan-cc-dob"
                          type="text"
                          inputMode="numeric"
                          autoFocus
                          maxLength={10}
                          value={dob}
                          onChange={(e) => setDob(formatDobInput(e.target.value))}
                          placeholder="DD/MM/YYYY"
                          className="w-full text-center text-2xl sm:text-[26px] font-bold font-mono tabular-nums tracking-wider text-slate-900 dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-600 bg-transparent border-0 focus:outline-none"
                        />
                        <label
                          className="relative min-w-[38px] min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-lime-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
                          title="Pick from calendar"
                        >
                          <Calendar className="w-4 h-4" />
                          <input
                            type="date"
                            max="2008-12-31"
                            min="1945-01-01"
                            value={dobDisplayToIso(dob)}
                            onChange={(e) => {
                              if (e.target.value) setDob(isoToDobDisplay(e.target.value));
                            }}
                            className="sr-only"
                          />
                        </label>
                      </div>

                      {dob.length === 10 && dobCheck.error && (
                        <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                          {dobCheck.error}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pt-6">
                    <button
                      type="button"
                      disabled={!dobCheck.valid}
                      onClick={() => setStep('pan')}
                      className={`w-full min-h-[50px] py-3 rounded-full font-bold text-sm transition-all ${
                        dobCheck.valid
                          ? 'bg-[#94E218] hover:bg-[#85D40C] text-[#112B04] shadow-sm'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {t('Next', 'आगे बढ़ें')}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 3: PAN NUMBER */}
              {step === 'pan' && (
                <div className="flex-1 flex flex-col justify-between px-6 pt-3 pb-6">
                  <div className="space-y-8">
                    {renderUdaanVirtualCard({ showEditButton: true })}

                    <div className="text-center space-y-3">
                      <label
                        htmlFor="udaan-cc-pan"
                        className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 block"
                      >
                        {t('Enter your PAN number', 'अपना PAN नंबर दर्ज करें')}
                      </label>
                      <input
                        id="udaan-cc-pan"
                        type="text"
                        autoFocus
                        maxLength={10}
                        value={pan}
                        onChange={(e) =>
                          setPan(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                        }
                        placeholder={t('Enter your PAN number', 'PAN नंबर लिखें')}
                        className="w-full text-center text-2xl sm:text-[26px] font-bold font-mono uppercase tracking-widest text-slate-900 dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-600 placeholder:font-sans placeholder:tracking-normal placeholder:normal-case placeholder:text-xl bg-transparent border-0 border-b-2 border-slate-200 dark:border-slate-800 focus:border-[#78D010] focus:outline-none pb-2 transition-colors"
                      />
                      {pan.length === 10 && !isPanValid && (
                        <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                          {t(
                            'Invalid PAN format (example: ABCDE1234F)',
                            'सही PAN फॉर्मेट दर्ज करें (जैसे ABCDE1234F)'
                          )}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pt-6 space-y-3">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#5CC007] shrink-0" />
                      <span>
                        {t(
                          'Zero CIBIL impact · Trusted across India',
                          'CIBIL पर कोई असर नहीं · पूरे भारत में विश्वसनीय'
                        )}
                      </span>
                    </p>
                    <button
                      type="button"
                      disabled={!isPanValid}
                      onClick={() => setStep('confirm')}
                      className={`w-full min-h-[50px] py-3 rounded-full font-bold text-sm transition-all ${
                        isPanValid
                          ? 'bg-[#94E218] hover:bg-[#85D40C] text-[#112B04] shadow-sm'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {t('Next', 'आगे बढ़ें')}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 4: CONFIRM DETAILS + CONTACT/INCOME FOR ADMIN REVIEW */}
              {step === 'confirm' && (
                <div className="flex-1 flex flex-col justify-between bg-gradient-to-b from-emerald-50/75 via-white to-white dark:from-slate-950 dark:via-slate-950 dark:to-slate-950 px-5 pt-2 pb-6">
                  <div className="space-y-4">
                    <h2 className="text-2xl sm:text-[26px] font-serif font-bold text-center text-[#0A5344] dark:text-emerald-200 leading-tight">
                      {t('Confirm your details', 'अपने विवरण की पुष्टि करें')}
                    </h2>

                    {renderUdaanVirtualCard({
                      showEditButton: true,
                      attachedPanFooter: true,
                    })}

                    {/* Clean Applicant Details sent to Admin for Limit Assignment */}
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-3.5 space-y-2.5 text-xs shadow-xs">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        {t('Details Sent for Credit Limit Review', 'क्रेडिट लिमिट जांच के लिए विवरण')}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label
                            htmlFor="udaan-cc-mobile"
                            className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1"
                          >
                            {t('Mobile Number *', 'मोबाइल नंबर *')}
                          </label>
                          <input
                            id="udaan-cc-mobile"
                            type="tel"
                            inputMode="numeric"
                            maxLength={10}
                            value={applicantMobile}
                            onChange={(e) => {
                              setApplicantMobile(e.target.value.replace(/\D/g, '').slice(0, 10));
                              setConfirmError(null);
                            }}
                            placeholder="9876543210"
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-sm"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="udaan-cc-city"
                            className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1"
                          >
                            {t('City *', 'शहर *')}
                          </label>
                          <input
                            id="udaan-cc-city"
                            type="text"
                            value={applicantCity}
                            onChange={(e) => {
                              setApplicantCity(e.target.value);
                              setConfirmError(null);
                            }}
                            placeholder="Mumbai"
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold text-sm"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label
                            htmlFor="udaan-cc-emp"
                            className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1"
                          >
                            {t('Employment Type', 'रोजगार का प्रकार')}
                          </label>
                          <select
                            id="udaan-cc-emp"
                            value={employmentType}
                            onChange={(e) =>
                              setEmploymentType(e.target.value as RegisteredClient['employmentType'])
                            }
                            className="w-full min-h-[42px] px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold text-xs"
                          >
                            <option value="Salaried">Salaried</option>
                            <option value="Self Employed Professional">Self Employed</option>
                            <option value="Business Owner / MSME">Business / MSME</option>
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="udaan-cc-income"
                            className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1"
                          >
                            {t('Monthly Net Income (₹) *', 'मासिक शुद्ध आय (₹) *')}
                          </label>
                          <input
                            id="udaan-cc-income"
                            type="text"
                            inputMode="numeric"
                            value={monthlyIncomeInput}
                            onChange={(e) => {
                              setMonthlyIncomeInput(e.target.value.replace(/\D/g, '').slice(0, 8));
                              setConfirmError(null);
                            }}
                            placeholder="35000"
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold tabular-nums text-sm"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 space-y-3">
                    <div className="space-y-2">
                      <label className="flex items-start gap-3 cursor-pointer text-left">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={consentAccepted}
                          onClick={() => setConsentAccepted((p) => !p)}
                          className={`mt-0.5 w-5 h-5 rounded flex items-center justify-center shrink-0 transition-colors ${
                            consentAccepted
                              ? 'bg-[#7ED312] text-[#112B04]'
                              : 'border-2 border-slate-300 dark:border-slate-600 bg-transparent'
                          }`}
                        >
                          {consentAccepted && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </button>
                        <span className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {t(
                            'I agree to the T&Cs of TransUnion CIBIL, Experian (each a "CIC") and explicitly consent to Udaan Finance reviewing my Credit Card Limit.',
                            'मैं TransUnion CIBIL और Experian की शर्तों से सहमत हूँ और उड़ान फाइनेंस को अपनी क्रेडिट कार्ड लिमिट जांचने की अनुमति देता हूँ।'
                          )}{' '}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              setShowConsentInfo((p) => !p);
                            }}
                            className="font-bold underline text-[#0A5344] dark:text-lime-400"
                          >
                            {showConsentInfo ? t('Hide', 'छुपाएं') : t('Read More.', 'और पढ़ें')}
                          </button>
                        </span>
                      </label>

                      {showConsentInfo && (
                        <p className="pl-8 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          {t(
                            'Your details are securely reviewed by our credit desk before your approved Udaan Card limit is issued. It does not negatively impact your credit score.',
                            'आपकी जानकारी की सुरक्षित जांच के बाद आपकी स्वीकृत क्रेडिट कार्ड लिमिट जारी की जाती है।'
                          )}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1 text-center">
                      <div className="flex items-center justify-center gap-5 text-xs font-extrabold tracking-tight">
                        <span className="text-sky-600 dark:text-sky-400">
                          CIBIL{' '}
                          <span className="text-[9px] font-medium text-slate-400">
                            Part of TransUnion
                          </span>
                        </span>
                        <span className="text-indigo-700 dark:text-indigo-400">experian</span>
                      </div>
                      <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-400 flex items-center justify-center gap-1.5">
                        <BadgeCheck className="w-3.5 h-3.5 text-[#5CC007] shrink-0" />
                        <span>
                          {t(
                            'Your credit score will not be affected',
                            'आपके क्रेडिट स्कोर पर कोई असर नहीं होगा'
                          )}
                        </span>
                      </p>
                    </div>

                    {confirmError && (
                      <p className="text-xs font-semibold text-rose-600 dark:text-rose-400 text-center">
                        {confirmError}
                      </p>
                    )}

                    <button
                      type="button"
                      disabled={!consentAccepted || submittingRequest}
                      onClick={handleSubmitCardRequest}
                      className={`w-full min-h-[50px] py-3 rounded-full font-extrabold text-sm transition-all ${
                        consentAccepted && !submittingRequest
                          ? 'bg-[#94E218] hover:bg-[#85D40C] text-[#112B04] shadow-sm'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {submittingRequest
                        ? t('Submitting Request...', 'अनुरोध भेजा जा रहा है...')
                        : t('Submit Card Request →', 'क्रेडिट कार्ड अनुरोध भेजें →')}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 5: STRICTLY 4 CLEAN STAGES (Apply -> Under Process -> Document Verification -> Approved) */}
              {step === 'card_status' && (
                <div className="flex-1 flex flex-col justify-between px-5 pt-2 pb-5 space-y-4">
                  <div className="space-y-4">
                    {/* Udaan Green Card: Shows "Limit: Under Review" until Admin Approves */}
                    {renderUdaanVirtualCard({
                      limitBadge: isLimitApprovedByAdmin ? adminApprovedLimit : undefined,
                      limitPendingLabel: !isLimitApprovedByAdmin
                        ? t('Limit: Under Review', 'लिमिट जांच में है')
                        : undefined,
                      statusLine: `${pan || activeCardOrder?.panNumber || ''} · ${orderReferenceDisplay}`,
                    })}

                    {/* Clean 4-Stage Progress Card */}
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-4 space-y-3.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                            {t('Application Tracker', 'आवेदन स्टेटस')}
                          </span>
                          <strong className="text-sm font-extrabold text-slate-900 dark:text-white">
                            {t(
                              `Current Stage: ${currentApprovalStage}`,
                              `वर्तमान चरण: ${currentApprovalStage}`
                            )}
                          </strong>
                        </div>
                        <button
                          type="button"
                          onClick={handleManualStatusRefresh}
                          disabled={refreshingStatus}
                          className="min-h-[34px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 shrink-0"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${refreshingStatus ? 'animate-spin' : ''}`} />
                          <span>{t('Refresh', 'रिफ्रेश')}</span>
                        </button>
                      </div>

                      {(() => {
                        const currentIdx = CARD_APPROVAL_STAGES.indexOf(currentApprovalStage);
                        const stageMeta: {
                          stage: CardApprovalStage;
                          label: string;
                          desc: string;
                        }[] = [
                          {
                            stage: 'Apply',
                            label: 'Apply',
                            desc: t(
                              'Application received with your PAN, DOB & profile details',
                              'आपका PAN, जन्मतिथि व प्रोफाइल अनुरोध प्राप्त हो गया है'
                            ),
                          },
                          {
                            stage: 'Under Process',
                            label: 'Under Process',
                            desc: t(
                              'Credit desk reviewing your eligibility & profile',
                              'क्रेडिट डेस्क आपकी पात्रता की जांच कर रहा है'
                            ),
                          },
                          {
                            stage: 'Document Verification',
                            label: 'Document Verification',
                            desc: t(
                              'PAN & income details verification before limit approval',
                              'लिमिट स्वीकृति से पहले PAN व आय विवरण सत्यापन'
                            ),
                          },
                          {
                            stage: 'Approved',
                            label: 'Approved',
                            desc: isLimitApprovedByAdmin
                              ? t(
                                  `Approved Credit Limit: ${formatINR(adminApprovedLimit)}`,
                                  `स्वीकृत क्रेडिट लिमिट: ${formatINR(adminApprovedLimit)}`
                                )
                              : t(
                                  'Approved credit limit will unlock here after verification',
                                  'सत्यापन के बाद आपकी स्वीकृत लिमिट यहाँ दिखेगी'
                                ),
                          },
                        ];

                        return (
                          <div className="space-y-3">
                            {stageMeta.map((item, idx) => {
                              const isDoneOrCurrent = idx <= currentIdx;
                              const isCurrent = idx === currentIdx;
                              return (
                                <div key={item.stage} className="flex items-start gap-3">
                                  <div
                                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 text-[11px] font-black transition-colors ${
                                      isDoneOrCurrent
                                        ? 'bg-[#7ED312] text-[#112B04]'
                                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                    }`}
                                  >
                                    {isDoneOrCurrent ? (
                                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                                    ) : (
                                      idx + 1
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <p
                                        className={`font-extrabold ${
                                          isDoneOrCurrent
                                            ? 'text-slate-900 dark:text-white'
                                            : 'text-slate-500 dark:text-slate-400'
                                        }`}
                                      >
                                        {item.label}
                                      </p>
                                      {isCurrent && (
                                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-lime-400">
                                          {item.stage === 'Approved'
                                            ? t('Limit Active', 'स्वीकृत')
                                            : t('In Progress', 'चालू')}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                                      {item.desc}
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}

                      {activeCardOrder?.cardAdminRemark && (
                        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-[11px] text-emerald-900 dark:text-emerald-200">
                          <strong className="block text-[10px] uppercase tracking-wider text-emerald-700 dark:text-lime-400">
                            {t('Desk Update', 'क्रेडिट डेस्क संदेश')}
                          </strong>
                          <span>{activeCardOrder.cardAdminRemark}</span>
                        </div>
                      )}
                    </div>

                    {/* Case A: Under Review (Stages 1-3) -> Show Submitted Details Summary */}
                    {!isLimitApprovedByAdmin && (
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <strong className="text-slate-900 dark:text-white">
                            {t('Submitted Details', 'सबमिट किए गए विवरण')}
                          </strong>
                          <span className="font-mono text-[11px] font-bold text-slate-500">
                            {orderReferenceDisplay}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-y-1.5 gap-x-3 text-[11px]">
                          <div>
                            <span className="text-slate-500 block">{t('Name', 'नाम')}</span>
                            <strong className="text-slate-900 dark:text-white truncate block">{fullName}</strong>
                          </div>
                          <div>
                            <span className="text-slate-500 block">{t('PAN & DOB', 'PAN व जन्मतिथि')}</span>
                            <strong className="font-mono text-slate-900 dark:text-white">
                              {pan} · {dob}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-500 block">{t('Mobile & City', 'मोबाइल व शहर')}</span>
                            <strong className="text-slate-900 dark:text-white">
                              +91 {applicantMobile || activeCardOrder?.mobile} · {applicantCity || activeCardOrder?.city}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-500 block">{t('Income & Work', 'आय व रोजगार')}</span>
                            <strong className="text-slate-900 dark:text-white font-mono">
                              {formatINR(
                                Number(monthlyIncomeInput || activeCardOrder?.monthlyIncome || 0)
                              )}/mo · {employmentType}
                            </strong>
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
                          {t(
                            'Your credit limit will appear right here as soon as Document Verification is Approved.',
                            'डॉक्यूमेंट वेरिफिकेशन पूरा होते ही आपकी स्वीकृत क्रेडिट लिमिट यहीं दिखाई देगी।'
                          )}
                        </p>
                      </div>
                    )}

                    {/* Case B: Admin Approved -> Show Approved Limit + How to Use + Order Card CTA */}
                    {isLimitApprovedByAdmin && (
                      <div className="rounded-2xl border border-lime-400/60 bg-lime-50/60 dark:bg-slate-900/80 p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-lime-400 block">
                              {t('Congratulations · Limit Approved', 'बधाई हो · लिमिट स्वीकृत')}
                            </span>
                            <strong className="text-xl font-black font-mono text-slate-900 dark:text-white tabular-nums">
                              {formatINR(adminApprovedLimit)}
                            </strong>
                          </div>
                          <span className="text-[11px] font-bold text-emerald-800 dark:text-lime-300">
                            {appConfig.creditCardAnnualFeeText || '₹0 Annual Fee'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-2 text-xs pt-1 border-t border-lime-500/20">
                          <div className="flex items-start gap-2.5">
                            <ScanLine className="w-4 h-4 text-[#4FA805] shrink-0 mt-0.5" />
                            <span className="text-[11px] text-slate-700 dark:text-slate-300">
                              <strong className="text-slate-900 dark:text-white">UPI Scan &amp; Pay:</strong>{' '}
                              {t('Link card to PhonePe, GPay or Paytm for QR payments.', 'PhonePe/GPay पर QR पेमेंट के लिए उपयोग करें।')}
                            </span>
                          </div>
                          <div className="flex items-start gap-2.5">
                            <ShoppingBag className="w-4 h-4 text-[#4FA805] shrink-0 mt-0.5" />
                            <span className="text-[11px] text-slate-700 dark:text-slate-300">
                              <strong className="text-slate-900 dark:text-white">Online Shopping:</strong>{' '}
                              {t('45-day 0% interest window + 5% cashback.', 'ऑनलाइन शॉपिंग पर 45 दिन 0% ब्याज व 5% कैशबैक।')}
                            </span>
                          </div>
                          <div className="flex items-start gap-2.5">
                            <CreditCard className="w-4 h-4 text-[#4FA805] shrink-0 mt-0.5" />
                            <span className="text-[11px] text-slate-700 dark:text-slate-300">
                              <strong className="text-slate-900 dark:text-white">Tap &amp; Pay Card:</strong>{' '}
                              {t(
                                `Order your physical card kit for just ₹${deliveryFeeAmount} insured delivery.`,
                                `सिर्फ ₹${deliveryFeeAmount} डिलीवरी शुल्क पर अपना फिजिकल कार्ड मंगाएं।`
                              )}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-1">
                    {isLimitApprovedByAdmin ? (
                      <button
                        type="button"
                        onClick={() => setStep('order_delivery')}
                        className="w-full min-h-[52px] py-3 px-4 rounded-full bg-[#94E218] hover:bg-[#85D40C] text-[#112B04] font-extrabold text-sm shadow-sm transition-all flex items-center justify-center gap-2"
                      >
                        <Package className="w-4 h-4 shrink-0" />
                        <span>
                          {t(
                            `Order Physical Udaan Card · ₹${deliveryFeeAmount} Delivery →`,
                            `फिजिकल उड़ान कार्ड ऑर्डर करें · ₹${deliveryFeeAmount} डिलीवरी →`
                          )}
                        </span>
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => onToggleOpen(false)}
                          className="w-full min-h-[48px] py-3 rounded-full bg-[#94E218] hover:bg-[#85D40C] text-[#112B04] font-extrabold text-sm shadow-sm"
                        >
                          {t('Done · Track Anytime', 'ठीक है · स्टेटस बाद में देखें')}
                        </button>
                        <p className="text-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {t(
                            'Application submitted & locked for review.',
                            'आवेदन सबमिट हो चुका है — अब इसमें बदलाव नहीं किया जा सकता।'
                          )}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 6: DELIVERY ADDRESS & CARD KIT SUMMARY */}
              {step === 'order_delivery' && (
                <div className="flex-1 flex flex-col justify-between px-5 pt-2 pb-5 space-y-4">
                  <div className="space-y-4">
                    {renderUdaanVirtualCard({
                      limitBadge: adminApprovedLimit,
                      statusLine: `${pan} · ${cardBrandTitle}`,
                    })}

                    <div className="space-y-3 text-xs">
                      <div className="flex items-center justify-between">
                        <h3 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                          <MapPin className="w-4 h-4 text-[#5CC007]" />
                          <span>{t('Where should we deliver your card?', 'आपका कार्ड कहाँ डिलीवर करें?')}</span>
                        </h3>
                        {pincodeBusy && (
                          <span className="text-[10px] font-semibold text-emerald-700 dark:text-lime-400">
                            {t('Checking PIN...', 'पिन कोड जांच...')}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                            {t('Delivery Mobile *', 'डिलीवरी मोबाइल *')}
                          </label>
                          <input
                            type="tel"
                            maxLength={10}
                            inputMode="numeric"
                            value={deliveryMobile}
                            onChange={(e) =>
                              setDeliveryMobile(e.target.value.replace(/\D/g, '').slice(0, 10))
                            }
                            placeholder="9876543210"
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-sm"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                            {t('Delivery PIN Code *', 'पिन कोड (6 अंक) *')}
                          </label>
                          <input
                            type="text"
                            maxLength={6}
                            inputMode="numeric"
                            value={deliveryPincode}
                            onChange={(e) =>
                              setDeliveryPincode(e.target.value.replace(/\D/g, '').slice(0, 6))
                            }
                            placeholder="400001"
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-sm"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                          {t('House / Flat No., Building & Street *', 'मकान नंबर, बिल्डिंग व पूरा पता *')}
                        </label>
                        <input
                          type="text"
                          value={deliveryLine1}
                          onChange={(e) => setDeliveryLine1(e.target.value)}
                          placeholder={t('e.g. Flat 302, Sai Enclave, MG Road', 'उदा. मकान नं 12, मेन रोड')}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-medium text-sm"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                            {t('City *', 'शहर *')}
                          </label>
                          <input
                            type="text"
                            value={deliveryCity}
                            onChange={(e) => setDeliveryCity(e.target.value)}
                            placeholder="Mumbai"
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold text-sm"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                            {t('State *', 'राज्य *')}
                          </label>
                          <input
                            type="text"
                            value={deliveryState}
                            onChange={(e) => setDeliveryState(e.target.value)}
                            placeholder="Maharashtra"
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold text-sm"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                          {t('Landmark (Optional)', 'नजदीकी पहचान (वैकल्पिक)')}
                        </label>
                        <input
                          type="text"
                          value={deliveryLandmark}
                          onChange={(e) => setDeliveryLandmark(e.target.value)}
                          placeholder={t('Near Metro Station / Temple', 'नजदीकी स्थान')}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-medium text-sm"
                        />
                      </div>
                    </div>

                    {/* Clear Price Breakdown */}
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-3.5 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                        <span>{t('Virtual Card & Joining Fee', 'वर्चुअल कार्ड व जॉइनिंग फीस')}</span>
                        <span className="font-bold text-emerald-700 dark:text-lime-400">₹0 FREE</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                        <span>{t('Card Kit & Express Courier (3–5 Days)', 'कार्ड किट व एक्सप्रेस कूरियर')}</span>
                        <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                          {formatINR(deliveryFeeAmount)}
                        </span>
                      </div>
                      <div className="pt-1.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between font-extrabold text-slate-900 dark:text-white">
                        <span>{t('Total Payable Now', 'कुल देय राशि')}</span>
                        <span className="font-mono text-base tabular-nums text-emerald-700 dark:text-lime-400">
                          {formatINR(deliveryFeeAmount)}
                        </span>
                      </div>
                    </div>

                    {addressError && (
                      <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                        {addressError}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleProceedFromAddress}
                    className="w-full min-h-[50px] py-3 rounded-full bg-[#94E218] hover:bg-[#85D40C] text-[#112B04] font-extrabold text-sm shadow-sm transition-all flex items-center justify-center gap-2"
                  >
                    <span>
                      {t(
                        `Proceed to Pay ₹${deliveryFeeAmount} →`,
                        `₹${deliveryFeeAmount} पेमेंट के लिए आगे बढ़ें →`
                      )}
                    </span>
                  </button>
                </div>
              )}

              {/* STEP 7: OFFICIAL COMPANY QR / UPI ₹499 PAYMENT DESK */}
              {step === 'order_payment' && (
                <div className="flex-1 flex flex-col justify-between px-5 pt-2 pb-5 space-y-4">
                  <div className="space-y-4">
                    {/* Payment Summary Header */}
                    <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-lime-300 font-bold">
                        <span>{t('Card Delivery Order', 'कार्ड डिलीवरी ऑर्डर')}</span>
                        <span className="font-mono">{orderReferenceDisplay}</span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs text-slate-300">{deliveryFeeTitle}</span>
                        <strong className="text-xl font-black font-mono text-lime-300 tabular-nums shrink-0">
                          {formatINR(deliveryFeeAmount)}
                        </strong>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {t('Delivering to:', 'डिलीवरी पता:')}{' '}
                        {fullName} · {deliveryCity} ({deliveryPincode})
                      </p>
                    </div>

                    {deliveryFeeAmount > 0 && (
                      <>
                        {/* Official Company QR & Direct UPI App Buttons */}
                        <div className="rounded-2xl border border-lime-500/40 bg-lime-50/50 dark:bg-slate-900 p-4 space-y-3 text-center">
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-300">
                            <span className="inline-flex items-center gap-1.5">
                              <QrCode className="w-3.5 h-3.5 text-[#5CC007]" />
                              <span>{t('OFFICIAL COMPANY QR', 'आधिकारिक कंपनी QR')}</span>
                            </span>
                            <span className="font-mono font-extrabold tabular-nums">
                              {formatINR(deliveryFeeAmount)}
                            </span>
                          </div>

                          <div className="w-40 h-40 mx-auto bg-white rounded-2xl p-2 flex items-center justify-center border-2 border-[#7ED312] shadow-xs overflow-hidden">
                            {appConfig.companyPaymentQrImage ? (
                              <img
                                src={appConfig.companyPaymentQrImage}
                                alt={`${companyUpiName} Card Delivery QR`}
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <svg viewBox="0 0 90 90" className="w-full h-full">
                                <rect x="0" y="0" width="90" height="90" fill="#ffffff" />
                                {qrCells.map((on, i) => {
                                  if (!on) return null;
                                  const x = (i % 9) * 10;
                                  const y = Math.floor(i / 9) * 10;
                                  return (
                                    <rect
                                      key={i}
                                      x={x + 1}
                                      y={y + 1}
                                      width="8"
                                      height="8"
                                      rx="1.2"
                                      fill="#0f172a"
                                    />
                                  );
                                })}
                              </svg>
                            )}
                          </div>

                          <div className="space-y-1 text-xs">
                            <strong className="text-slate-900 dark:text-white block">
                              {companyUpiName}
                            </strong>
                            <div className="flex items-center justify-center gap-1.5">
                              <span className="font-mono font-bold text-emerald-800 dark:text-lime-400 text-[11px]">
                                {companyUpiId}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  if (navigator.clipboard) {
                                    void navigator.clipboard.writeText(companyUpiId);
                                    setCopiedUpi(true);
                                    setTimeout(() => setCopiedUpi(false), 1800);
                                  }
                                }}
                                className="px-2 py-0.5 rounded bg-lime-200/80 dark:bg-slate-800 text-slate-900 dark:text-lime-300 text-[10px] font-bold inline-flex items-center gap-1"
                              >
                                {copiedUpi ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedUpi ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                              {companyBankLabel}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                            <a
                              href={upiPayUri}
                              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-[#94E218] dark:text-[#112B04] text-white font-extrabold text-xs transition-colors"
                            >
                              <Smartphone className="w-3.5 h-3.5" />
                              <span>{t(`Pay ₹${deliveryFeeAmount} via UPI App`, `UPI ऐप से ₹${deliveryFeeAmount} भरें`)}</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                const ok = downloadUdaanQrPng({
                                  feeAmount: deliveryFeeAmount,
                                  companyUpiId,
                                  companyUpiName,
                                  referenceId: orderReferenceDisplay,
                                  customQrImage: appConfig.companyPaymentQrImage,
                                });
                                setQrNotice(
                                  ok
                                    ? t(
                                        'QR Saved ✓ Open PhonePe / GPay / Paytm -> Scan -> Gallery.',
                                        'QR सेव हो गया ✓ अब PhonePe/GPay में गैलरी से स्कैन करें।'
                                      )
                                    : t('Copy UPI ID above to pay directly.', 'ऊपर से UPI ID कॉपी करके पेमेंट करें।')
                                );
                                setTimeout(() => setQrNotice(null), 4500);
                              }}
                              className="inline-flex items-center justify-center gap-1 px-3 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{t('Save QR', 'QR सेव करें')}</span>
                            </button>
                          </div>

                          {qrNotice && (
                            <p className="text-[11px] font-semibold text-emerald-800 dark:text-lime-400">
                              {qrNotice}
                            </p>
                          )}
                        </div>

                        {/* Payment App & UTR Submission */}
                        <div className="space-y-3 text-xs">
                          <div>
                            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1.5">
                              {t('Paid via UPI App', 'किस UPI ऐप से पेमेंट किया?')}
                            </label>
                            <div className="grid grid-cols-4 gap-1.5">
                              {(['PhonePe', 'Google Pay', 'Paytm', 'BHIM / Bank UPI'] as const).map(
                                (app) => (
                                  <button
                                    key={app}
                                    type="button"
                                    onClick={() => setPaymentApp(app)}
                                    className={`min-h-[38px] px-1.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors ${
                                      paymentApp === app
                                        ? 'bg-slate-900 dark:bg-[#94E218] text-white dark:text-[#112B04] border-slate-900 dark:border-[#94E218]'
                                        : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                    }`}
                                  >
                                    {app === 'BHIM / Bank UPI' ? 'BHIM/Bank' : app}
                                  </button>
                                )
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label
                                htmlFor="card-delivery-utr"
                                className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1"
                              >
                                {t('12-Digit UPI UTR / Ref No. *', '12 अंकों का UPI UTR नंबर *')}
                              </label>
                              <input
                                id="card-delivery-utr"
                                type="text"
                                value={paymentUtr}
                                onChange={(e) =>
                                  setPaymentUtr(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                                }
                                placeholder="e.g. 432891056712"
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-sm"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                                {t('Your UPI ID (Optional)', 'आपकी UPI ID (वैकल्पिक)')}
                              </label>
                              <input
                                type="text"
                                value={payerUpiId}
                                onChange={(e) => setPayerUpiId(e.target.value)}
                                placeholder="name@okicici"
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-sm"
                              />
                            </div>
                          </div>

                          {/* Optional Payment Screenshot Upload */}
                          <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-[#7ED312] cursor-pointer transition-colors">
                            <div className="flex items-center gap-2 min-w-0">
                              <FileImage className="w-4 h-4 text-[#5CC007] shrink-0" />
                              <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                                {receiptDataUrl
                                  ? receiptFileName || t('Payment Screenshot Attached ✓', 'पेमेंट स्क्रीनशॉट जुड़ गया ✓')
                                  : t('Attach Payment Screenshot (Recommended)', 'पेमेंट स्क्रीनशॉट अपलोड करें')}
                              </span>
                            </div>
                            <span className="text-[11px] font-bold text-emerald-700 dark:text-lime-400 shrink-0">
                              {receiptDataUrl ? t('Change', 'बदलें') : t('Upload', 'चुनें')}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleScreenshotUpload}
                              className="sr-only"
                            />
                          </label>
                        </div>
                      </>
                    )}

                    {paymentError && (
                      <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                        {paymentError}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={submittingOrder}
                    onClick={handleConfirmCardOrderPayment}
                    className="w-full min-h-[52px] py-3 rounded-full bg-[#94E218] hover:bg-[#85D40C] text-[#112B04] font-extrabold text-sm shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {submittingOrder
                        ? t('Confirming Order...', 'ऑर्डर सबमिट हो रहा है...')
                        : deliveryFeeAmount > 0
                        ? t(
                            `Confirm ₹${deliveryFeeAmount} Payment & Order Card →`,
                            `₹${deliveryFeeAmount} पेमेंट कन्फर्म व कार्ड ऑर्डर करें →`
                          )
                        : t('Confirm Free Card Order →', 'कार्ड ऑर्डर कन्फर्म करें →')}
                    </span>
                  </button>
                </div>
              )}

              {/* STEP 8: MY UDAAN CARD HUB & LIVE DELIVERY TRACKER */}
              {step === 'order_success' && (
                <div className="flex-1 flex flex-col justify-between px-5 pt-2 pb-5 space-y-4">
                  <div className="space-y-4">
                    {/* Card Preview with Live Activation Status */}
                    {renderUdaanVirtualCard({
                      limitBadge: activeCardOrder?.approvedCardLimit || adminApprovedLimit,
                      maskedDigits: activeCardOrder?.virtualCardLast4
                        ? `•••• •••• •••• ${activeCardOrder.virtualCardLast4}`
                        : activeCardOrder?.feeStatus === 'Verified Paid'
                        ? '•••• •••• •••• 4829'
                        : t('VIRTUAL CARD LOCKED', 'पेमेंट सत्यापन बाकी'),
                      statusLine:
                        activeCardOrder?.feeStatus === 'Verified Paid'
                          ? t(
                              `Active · Exp ${activeCardOrder.virtualCardExpiry || '08/30'} · Order ${existingOrder?.id || orderReferenceDisplay}`,
                              `एक्टिव · ऑर्डर ${existingOrder?.id || orderReferenceDisplay}`
                            )
                          : t(
                              `Order ${existingOrder?.id || orderReferenceDisplay} · ${activeCardOrder?.feeStatus || 'Under Verification'}`,
                              `ऑर्डर ${existingOrder?.id || orderReferenceDisplay} · ₹${deliveryFeeAmount} जांच में`
                            ),
                    })}

                    {/* Action Banner if UTR is pending / re-upload requested */}
                    {(activeCardOrder?.feeStatus === 'Pending Payment' ||
                      activeCardOrder?.feeStatus === 'Re-upload Requested') && (
                      <div className="rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-700 p-3.5 space-y-2 text-xs">
                        <strong className="text-amber-900 dark:text-amber-200 block">
                          {activeCardOrder.feeStatus === 'Re-upload Requested'
                            ? t('Valid ₹499 Payment Proof Needed', 'सही ₹499 पेमेंट UTR फिर से दर्ज करें')
                            : t(`Complete ₹${deliveryFeeAmount} Payment to Dispatch Card`, `कार्ड डिस्पैच के लिए ₹${deliveryFeeAmount} पेमेंट पूरा करें`)}
                        </strong>
                        {activeCardOrder.feeAdminRemark && (
                          <p className="text-amber-800 dark:text-amber-300 text-[11px]">
                            {activeCardOrder.feeAdminRemark}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => setStep('order_payment')}
                          className="w-full min-h-[42px] py-2 rounded-xl bg-[#94E218] text-[#112B04] font-extrabold text-xs"
                        >
                          {t(`Pay ₹${deliveryFeeAmount} Now →`, `अभी ₹${deliveryFeeAmount} भरें →`)}
                        </button>
                      </div>
                    )}

                    {/* 4-Step Delivery & Activation Timeline */}
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-4 space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Truck className="w-4 h-4 text-[#5CC007]" />
                          <span>{t('Card Delivery & Activation Status', 'कार्ड डिलीवरी व एक्टिवेशन स्टेटस')}</span>
                        </strong>
                        <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-lime-400">
                          {existingOrder?.id || orderReferenceDisplay}
                        </span>
                      </div>

                      {(() => {
                        const fStatus = activeCardOrder?.fulfillmentStatus || 'Order Placed';
                        const feeVerified = activeCardOrder?.feeStatus === 'Verified Paid';
                        const dispatched =
                          fStatus === 'Card Embossed & Dispatched' ||
                          fStatus === 'Delivered & PIN Active';
                        const delivered = fStatus === 'Delivered & PIN Active';

                        const stages = [
                          {
                            done: true,
                            label: t(
                              `Order Placed · ₹${activeCardOrder?.deliveryFeeAmount ?? deliveryFeeAmount} UTR (${activeCardOrder?.feeUtr || paymentUtr || 'Submitted'})`,
                              `ऑर्डर दर्ज · ₹${activeCardOrder?.deliveryFeeAmount ?? deliveryFeeAmount} UTR प्राप्त`
                            ),
                            sub: `${activeCardOrder?.deliveryAddress?.line1 || deliveryLine1}, ${
                              activeCardOrder?.deliveryAddress?.city || deliveryCity
                            } - ${activeCardOrder?.deliveryAddress?.pincode || deliveryPincode}`,
                          },
                          {
                            done: feeVerified,
                            label: feeVerified
                              ? t('Payment Verified ✓ Virtual Card Unlocked', 'पेमेंट सत्यापित ✓ वर्चुअल कार्ड चालू')
                              : t('Accounts Verifying ₹499 Payment', '₹499 पेमेंट की जांच चल रही है (15–30 मिनट)'),
                            sub: feeVerified && activeCardOrder?.feeVerifiedAt
                              ? `${t('Verified on', 'सत्यापित')}: ${formatDate(activeCardOrder.feeVerifiedAt)}`
                              : t('Once verified, online shopping & UPI card link unlocks immediately.', 'सत्यापन के तुरंत बाद ऑनलाइन शॉपिंग व UPI लिंक चालू होगा।'),
                          },
                          {
                            done: dispatched,
                            label: dispatched
                              ? t(
                                  `Dispatched via ${activeCardOrder?.courierPartner || 'Insured Courier'}`,
                                  `डिस्पैच हो गया (${activeCardOrder?.courierPartner || 'कूरियर'})`
                                )
                              : t('Card Printing & Express Dispatch', 'फिजिकल कार्ड प्रिंटिंग व डिस्पैच'),
                            sub: activeCardOrder?.courierAwb
                              ? `AWB Tracking: ${activeCardOrder.courierAwb}`
                              : t('ETA: 3–5 Business Days', 'अनुमानित समय: 3–5 कार्य दिवस'),
                          },
                          {
                            done: delivered,
                            label: t('Delivered & Physical Card PIN Set', 'डिलीवरी पूर्ण व पिन एक्टिव'),
                            sub: t('Ready for Tap & Pay, POS Swipe & ATM use.', 'टैप एंड पे, स्वाइप व ऑनलाइन उपयोग के लिए तैयार।'),
                          },
                        ];

                        return (
                          <div className="space-y-2.5">
                            {stages.map((st, idx) => (
                              <div key={idx} className="flex items-start gap-2.5">
                                <div
                                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 text-[10px] font-black ${
                                    st.done
                                      ? 'bg-[#7ED312] text-[#112B04]'
                                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                  }`}
                                >
                                  {st.done ? <Check className="w-3 h-3 stroke-[3]" /> : idx + 1}
                                </div>
                                <div className="min-w-0">
                                  <p
                                    className={`font-bold ${
                                      st.done
                                        ? 'text-slate-900 dark:text-white'
                                        : 'text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    {st.label}
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {st.sub}
                                  </p>
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>

                    {/* How Client Uses the Card Now */}
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 text-xs">
                      <strong className="text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#5CC007]" />
                        <span>{t('Ways to Use Your Udaan Limit', 'अपनी लिमिट का उपयोग कैसे करें')}</span>
                      </strong>
                      <ul className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                        <li>
                          • <strong className="text-slate-800 dark:text-slate-200">UPI QR Scan &amp; Pay:</strong>{' '}
                          {t('Add Udaan card inside PhonePe / GPay once Virtual Card activates.', 'वर्चुअल कार्ड एक्टिव होते ही PhonePe / GPay में जोड़कर QR पेमेंट करें।')}
                        </li>
                        <li>
                          • <strong className="text-slate-800 dark:text-slate-200">Online Shopping &amp; Bills:</strong>{' '}
                          {t('Enjoy 0% interest for 45 days + 5% cashback.', '45 दिनों तक 0% ब्याज व 5% कैशबैक पाएं।')}
                        </li>
                        <li>
                          • <strong className="text-slate-800 dark:text-slate-200">Physical Card Swipe / Tap:</strong>{' '}
                          {t('Use contactless Tap & Pay at stores upon courier delivery.', 'कार्ड डिलीवरी के बाद किसी भी स्टोर पर टैप एंड पे करें।')}
                        </li>
                      </ul>
                    </div>
                  </div>

                  <div className="space-y-2 pt-1">
                    <div className="grid grid-cols-2 gap-2">
                      {activeCardOrder?.feeStatus === 'Pending Payment' ||
                      activeCardOrder?.feeStatus === 'Re-upload Requested' ? (
                        <button
                          type="button"
                          onClick={() => setStep('order_payment')}
                          className="min-h-[44px] px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-xs font-bold text-amber-900 dark:text-amber-200"
                        >
                          {t(`Submit ₹${deliveryFeeAmount} UTR`, `₹${deliveryFeeAmount} UTR सबमिट करें`)}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleManualStatusRefresh}
                          disabled={refreshingStatus}
                          className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 inline-flex items-center justify-center gap-1.5"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${refreshingStatus ? 'animate-spin' : ''}`} />
                          <span>{t('Refresh Status', 'स्टेटस रिफ्रेश')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setStep('card_status')}
                        className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900"
                      >
                        {t('View Approval Stages', 'अप्रूवल स्टेज देखें')}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleOpen(false)}
                      className="w-full min-h-[48px] py-3 rounded-full bg-[#94E218] hover:bg-[#85D40C] text-[#112B04] font-extrabold text-sm shadow-sm"
                    >
                      {t('Done', 'हो गया')}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* PAN EDIT BOTTOM SHEET OVERLAY */}
            {isPanSheetOpen && (
              <div className="absolute inset-0 z-20 bg-slate-950/60 flex flex-col justify-end">
                <button
                  type="button"
                  aria-label="Dismiss PAN editor"
                  onClick={() => setIsPanSheetOpen(false)}
                  className="flex-1 w-full cursor-default"
                />
                <form
                  onSubmit={handleConfirmPanSheet}
                  className="bg-white dark:bg-slate-900 rounded-t-3xl px-6 pt-3 pb-6 space-y-5 shadow-2xl border-t border-slate-200 dark:border-slate-800"
                >
                  <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto" />

                  <div className="flex flex-col items-center text-center space-y-2">
                    <div className="w-14 h-10 rounded-xl bg-sky-100 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-sky-700 dark:text-sky-300">
                      <CreditCard className="w-6 h-6" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200">
                      {t('Edit your PAN number', 'अपना PAN नंबर बदलें')}
                    </h3>
                  </div>

                  <div className="space-y-1.5 text-center">
                    <input
                      type="text"
                      autoFocus
                      maxLength={10}
                      value={panDraft}
                      onChange={(e) => {
                        setPanDraft(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                        setPanSheetError(null);
                      }}
                      placeholder="ABCDE1234F"
                      className="w-full text-center text-2xl sm:text-[26px] font-bold font-mono uppercase tracking-widest text-slate-900 dark:text-white bg-transparent border-0 border-b-2 border-slate-200 dark:border-slate-700 focus:border-[#78D010] focus:outline-none pb-1.5"
                    />
                    {panSheetError ? (
                      <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                        {panSheetError}
                      </p>
                    ) : (
                      <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                        {t(
                          `You have ${panAttemptsLeft} attempt${panAttemptsLeft === 1 ? '' : 's'} left to make changes`,
                          `बदलाव करने के लिए आपके पास ${panAttemptsLeft} अवसर शेष हैं`
                        )}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    className="w-full min-h-[48px] py-3 rounded-full bg-[#94E218] hover:bg-[#85D40C] text-[#112B04] font-bold text-sm shadow-sm"
                  >
                    {t('Confirm', 'पुष्टि करें')}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
