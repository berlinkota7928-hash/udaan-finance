import React, { useState, useEffect, useRef } from 'react';
import {
  LoanType,
  LendingPartnerName,
  LoanApplication,
  RegisteredClient,
  DocumentItem,
} from '../../types/loan';
import {
  addApplication,
  getApplications,
  setActiveCustomerId,
  getWebsiteConfig,
  getAppConfig,
  getShowLendingPartners,
  addClientNotification,
  buildNotificationForApplication,
  buildPremiumBankingEmailHtml,
  formatFormalEmailText,
  findClientByPhoneOrEmail,
  registerClient,
  updateRegisteredClient,
  getRegisteredClients,
  addDuplicateLoanAttempt,
} from '../../utils/storage';
import {
  getEffectiveFeePcts,
  isZeroProcessingFeeActive,
  shouldShowRbi,
} from '../../utils/presentationFilter';
import { findActiveLoanConflict } from '../../utils/duplicateLoanGuard';
import { collectAllClientDocuments } from '../../utils/refundHelper';
import {
  deriveLoanAccountId,
  deriveUniqueQrToken,
  generateUniqueApplicationId,
  generateUniqueClientId,
} from '../../utils/hdDocumentGenerator';
import { recordClientSecurityEvent, fetchRealGeoTelemetry } from '../../utils/fraudTelemetry';
import { evaluateGeoFenceAccess } from '../../utils/riskScore';
import {
  verifyBankPennyDropApi,
  verifySelfieKycApi,
  emitFinTechWebhookEvent,
  sendTransactionalEmailApi,
  resolveBankFromIfsc,
  isValidIndianIfsc,
  getAdminSessionToken,
  checkClientAccessStatusApi,
} from '../../utils/webhookClient';
import {
  lookupIndianPincode,
  doesCityMatchPincode,
  PincodeLookupResult,
} from '../../utils/pincodeLookup';
import { formatINR, calculateEMI, getStatusMeta } from '../../utils/formatters';
import {
  compressImageFileToDataUrl,
  prepareDocumentPreviewDataUrl,
} from '../../utils/imageCompress';
import {
  clearApplyModalDraft,
  loadApplyModalDraft,
  saveApplyModalDraft,
} from '../../utils/applyDraftStorage';
import { LENDING_PARTNERS } from '../../data/partners';
import { useLanguage } from '../../utils/i18n';
import { speakGuideText, stopGuideSpeech } from '../../utils/audioGuide';
import { PartnerLogo } from '../common/BankLogos';
import {
  X,
  ArrowRight,
  ArrowLeft,
  Check,
  FileText,
  ShieldCheck,
  Lock,
  AlertTriangle,
  Camera,
  Landmark,
  CheckCircle2,
  RefreshCw,
  UploadCloud,
  UserCheck,
  Sparkles,
  HeartPulse,
  Home,
  Plane,
  GraduationCap,
  Briefcase,
  Wrench,
  Sprout,
  Car,
  ShieldAlert,
  PencilLine,
  ChevronDown,
  MapPin,
  Languages,
  Volume2,
  Zap,
  CreditCard,
} from 'lucide-react';

interface ApplyLoanModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplicationCreated: (appId: string) => void;
  defaultPartner?: LendingPartnerName | 'Best Match';
  defaultLoanType?: LoanType;
  defaultAmount?: number;
  defaultTenure?: number;
  prefillClient?: RegisteredClient | null;
}

interface AttachedFileMeta {
  fileName: string;
  fileSize: string;
  attached: boolean;
  userUploaded?: boolean;
  fileDataUrl?: string;
  mimeType?: string;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '1.2 MB';
  if (bytes < 1024 * 1024) return `${Math.max(18, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const LOAN_PURPOSE_OPTIONS = [
  {
    value: 'Household Expenses (Ghar ke kharche)',
    title: 'Household Expenses',
    subtitle: 'Ghar ke kharche',
    Icon: Home,
  },
  {
    value: 'Medical Expenses (Dawai ya ilaaj)',
    title: 'Medical Expenses',
    subtitle: 'Dawai ya ilaaj',
    Icon: HeartPulse,
  },
  {
    value: 'Children’s Education (Bachchon ki padhai)',
    title: 'Children’s Education',
    subtitle: 'Bachchon ki padhai',
    Icon: GraduationCap,
  },
  {
    value: 'Small Business (Chhota business)',
    title: 'Small Business',
    subtitle: 'Chhota business',
    Icon: Briefcase,
  },
  {
    value: 'Home Repair (Ghar ki marammat)',
    title: 'Home Repair',
    subtitle: 'Ghar ki marammat',
    Icon: Wrench,
  },
  {
    value: 'Agriculture / Farming (Kheti ke liye)',
    title: 'Agriculture / Farming',
    subtitle: 'Kheti ke liye',
    Icon: Sprout,
  },
  {
    value: 'Vehicle Repair / Purchase (Gaadi ke liye)',
    title: 'Vehicle Repair / Purchase',
    subtitle: 'Gaadi ke liye',
    Icon: Car,
  },
  {
    value: 'Emergency Financial Needs (Achanak zaroorat)',
    title: 'Emergency Financial Needs',
    subtitle: 'Achanak zaroorat',
    Icon: ShieldAlert,
  },
  {
    value: 'Trip Loan (Yatra / Travel)',
    title: 'Trip Loan',
    subtitle: 'Yatra / Travel expenses',
    Icon: Plane,
  },
] as const;

export const ApplyLoanModal: React.FC<ApplyLoanModalProps> = ({
  isOpen,
  onClose,
  onApplicationCreated,
  defaultPartner = 'Best Match',
  defaultLoanType = 'Personal Loan',
  defaultAmount = 1000000,
  defaultTenure = 48,
  prefillClient = null,
}) => {
  const { lang, setLang, t } = useLanguage();
  const [applyMode, setApplyMode] = useState<'quick' | 'full'>('quick');
  const [step, setStep] = useState<number>(1);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Step 1: Loan Config
  const [loanType, setLoanType] = useState<LoanType>(defaultLoanType);
  const [amount, setAmount] = useState<number>(defaultAmount);
  const [tenure, setTenure] = useState<number>(defaultTenure);
  const [purpose, setPurpose] = useState<string>('');
  const [isPurposePickerOpen, setIsPurposePickerOpen] = useState<boolean>(false);
  const [isCustomPurposeMode, setIsCustomPurposeMode] = useState<boolean>(false);
  const [showPartners, setShowPartners] = useState<boolean>(() => getShowLendingPartners());
  const [preferredPartner, setPreferredPartner] =
    useState<LendingPartnerName | 'Best Match'>(defaultPartner);

  useEffect(() => {
    const syncPartnersFlag = () => setShowPartners(getShowLendingPartners());
    window.addEventListener('vittriddhi_storage_update', syncPartnersFlag);
    return () => window.removeEventListener('vittriddhi_storage_update', syncPartnersFlag);
  }, []);

  // Step 2: Identity & Address KYC
  const [fullName, setFullName] = useState<string>('');
  const [mobile, setMobile] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [city, setCity] = useState<string>('');
  const [state, setState] = useState<string>('');
  const [area, setArea] = useState<string>('');
  const [pincode, setPincode] = useState<string>('');
  const [pincodeData, setPincodeData] = useState<PincodeLookupResult | null>(null);
  const [pincodeLoading, setPincodeLoading] = useState<boolean>(false);
  const [pincodeError, setPincodeError] = useState<string | null>(null);
  const [cityTouchedManually, setCityTouchedManually] = useState<boolean>(false);
  const [panNumber, setPanNumber] = useState<string>('');
  const [aadhaarLast4, setAadhaarLast4] = useState<string>('');
  const [dob, setDob] = useState<string>('1992-05-15');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [residenceType, setResidenceType] = useState<
    'Owned' | 'Rented' | 'Company Provided'
  >('Owned');

  // Step 3: Live Camera Face Selfie KYC
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [selfiePreviewUrl, setSelfiePreviewUrl] = useState<string | null>(null);
  const [selfieFileName, setSelfieFileName] = useState<string>('');
  const [selfieSizeLabel, setSelfieSizeLabel] = useState<string>('');
  const [selfieVerifyRef, setSelfieVerifyRef] = useState<string | null>(null);
  const [selfieBusy, setSelfieBusy] = useState<boolean>(false);

  // Step 4: Disbursal Bank Account (where client wants loan credited)
  const [bankAccountNumber, setBankAccountNumber] = useState<string>('');
  const [confirmBankAccountNumber, setConfirmBankAccountNumber] = useState<string>('');
  const [ifscCode, setIfscCode] = useState<string>('');
  const [bankName, setBankName] = useState<string>('HDFC Bank');
  const [bankAccountType, setBankAccountType] = useState<
    'Savings Account' | 'Current Account' | 'Salary Account'
  >('Savings Account');
  const [pennyDropVerified, setPennyDropVerified] = useState<boolean>(false);
  const [pennyDropRef, setPennyDropRef] = useState<string | null>(null);
  const [pennyDropBusy, setPennyDropBusy] = useState<boolean>(false);
  const [pennyDropStatusText, setPennyDropStatusText] = useState<string | null>(null);

  // Step 5: Income, Partner & Documents Upload
  const [employmentType, setEmploymentType] = useState<
    'Salaried' | 'Self Employed Professional' | 'Business Owner / MSME'
  >('Salaried');
  const [employerName, setEmployerName] = useState<string>('');
  const [designation] = useState<string>('Senior Executive');
  const [monthlyIncome, setMonthlyIncome] = useState<number>(65000);
  const [existingEmis, setExistingEmis] = useState<number>(0);
  const [cibilScore, setCibilScore] = useState<number>(740);
  const [noSpamConsent, setNoSpamConsent] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [applyGpsCoords, setApplyGpsCoords] = useState<{
    latitude: number;
    longitude: number;
    city: string;
  } | null>(null);
  const [applyGpsBusy, setApplyGpsBusy] = useState<boolean>(false);
  const [applyGpsNotice, setApplyGpsNotice] = useState<string | null>(null);

  const [docUploadNotice, setDocUploadNotice] = useState<string | null>(null);
  const [uploadingDocKey, setUploadingDocKey] = useState<string | null>(null);
  const [docAttachments, setDocAttachments] = useState<Record<string, AttachedFileMeta>>({
    pan: { fileName: 'No file selected yet', fileSize: 'PDF / JPG / PNG', attached: false, userUploaded: false },
    aadhaarFront: { fileName: 'No file selected yet', fileSize: 'PDF / JPG / PNG', attached: false, userUploaded: false },
    aadhaarBack: { fileName: 'No file selected yet', fileSize: 'PDF / JPG / PNG', attached: false, userUploaded: false },
    income: { fileName: 'No file selected yet', fileSize: 'PDF / JPG / PNG', attached: false, userUploaded: false },
    bankStmt: { fileName: 'No file selected yet', fileSize: 'PDF / JPG / PNG', attached: false, userUploaded: false },
  });

  const requestApplyGpsPermission = async (silent = false) => {
    if (
      prefillClient &&
      typeof prefillClient.gpsVerifiedLat === 'number' &&
      typeof prefillClient.gpsVerifiedLng === 'number' &&
      prefillClient.gpsStatus !== 'Re-verify Requested'
    ) {
      setApplyGpsCoords({
        latitude: prefillClient.gpsVerifiedLat,
        longitude: prefillClient.gpsVerifiedLng,
        city: prefillClient.gpsVerifiedCity || prefillClient.city || 'Verified',
      });
      return;
    }
    try {
      const cachedRaw = sessionStorage.getItem('udaan_open_gps_v1');
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw) as {
          latitude?: number;
          longitude?: number;
          city?: string;
        };
        if (typeof parsed.latitude === 'number' && typeof parsed.longitude === 'number') {
          setApplyGpsCoords({
            latitude: parsed.latitude,
            longitude: parsed.longitude,
            city: parsed.city || 'Verified',
          });
          return;
        }
      }
    } catch {
      // ignore storage read error
    }

    setApplyGpsBusy(true);
    if (!silent) setApplyGpsNotice(null);
    try {
      const geo = await fetchRealGeoTelemetry(true);
      if (
        geo.locationSource === 'Browser GPS + IP' &&
        typeof geo.latitude === 'number' &&
        typeof geo.longitude === 'number'
      ) {
        const cityLabel = `${geo.city}${geo.region ? `, ${geo.region}` : ''}`;
        setApplyGpsCoords({
          latitude: geo.latitude,
          longitude: geo.longitude,
          city: cityLabel,
        });
        setApplyGpsNotice(null);
        try {
          sessionStorage.setItem(
            'udaan_open_gps_v1',
            JSON.stringify({
              latitude: geo.latitude,
              longitude: geo.longitude,
              city: cityLabel,
              capturedAt: new Date().toISOString(),
            })
          );
        } catch {
          // ignore storage errors
        }
        if (
          !cityTouchedManually &&
          !city.trim() &&
          geo.city &&
          geo.city !== 'Location Unavailable' &&
          geo.city !== 'Unknown'
        ) {
          setCity(geo.city);
        }
      } else if (!silent) {
        setApplyGpsNotice(
          t(
            'Allow location in your browser popup so we can verify your city.',
            'कृपया शहर सत्यापित करने के लिए ब्राउज़र में लोकेशन Allow करें।'
          )
        );
      }
    } finally {
      setApplyGpsBusy(false);
    }
  };

  const wasOpenRef = useRef<boolean>(false);
  const draftLoadedRef = useRef<boolean>(false);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  // Cleanup camera whenever modal closes, unmounts, or user moves away from Step 3
  useEffect(() => {
    if (!isOpen || step !== 3) {
      stopCameraStream();
    }
    return () => {
      stopCameraStream();
    };
  }, [isOpen, step]);

  // Only initialize when modal transitions from closed -> open so background Cloud/Server syncs never reset active steps
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      draftLoadedRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    void requestApplyGpsPermission(true);

    const draft = loadApplyModalDraft();
    if (draft && draft.isOpen) {
      draftLoadedRef.current = true;
      const restoredMode: 'quick' | 'full' =
        draft.applyMode === 'full' || (draft.step || 1) > 2 ? 'full' : 'quick';
      setApplyMode(restoredMode);
      setStep(Math.min(restoredMode === 'quick' ? 2 : 5, Math.max(1, draft.step || 1)));
      setValidationError(null);
      setLoanType(draft.loanType || defaultLoanType);
      setAmount(draft.amount || defaultAmount);
      setTenure(draft.tenure || defaultTenure);
      setPurpose(draft.purpose || '');
      setPreferredPartner(draft.preferredPartner || defaultPartner);
      setFullName(draft.fullName || '');
      setMobile(draft.mobile || '');
      setEmail(draft.email || '');
      setCity(draft.city || '');
      setState(draft.state || '');
      setArea(draft.area || '');
      setPincode(draft.pincode || '');
      setPanNumber(draft.panNumber || '');
      setAadhaarLast4(draft.aadhaarLast4 || '');
      setDob(draft.dob || '1992-05-15');
      setGender(draft.gender || 'Male');
      setResidenceType(draft.residenceType || 'Owned');
      setSelfiePreviewUrl(draft.selfiePreviewUrl || null);
      setSelfieFileName(draft.selfieFileName || '');
      setSelfieSizeLabel(draft.selfieSizeLabel || '');
      setSelfieVerifyRef(draft.selfieVerifyRef || null);
      setBankAccountNumber(draft.bankAccountNumber || '');
      setConfirmBankAccountNumber(draft.confirmBankAccountNumber || '');
      setIfscCode(draft.ifscCode || '');
      setBankName(draft.bankName || 'HDFC Bank');
      setBankAccountType(draft.bankAccountType || 'Savings Account');
      setPennyDropVerified(Boolean(draft.pennyDropVerified));
      setPennyDropRef(draft.pennyDropRef || null);
      setPennyDropStatusText(draft.pennyDropStatusText || null);
      setEmploymentType(draft.employmentType || 'Salaried');
      setEmployerName(draft.employerName || '');
      setMonthlyIncome(draft.monthlyIncome || 65000);
      setExistingEmis(draft.existingEmis || 0);
      setCibilScore(draft.cibilScore || 740);
      setNoSpamConsent(draft.noSpamConsent !== false);
      if (draft.docAttachments) {
        const emptySlot: AttachedFileMeta = {
          fileName: 'No file selected yet',
          fileSize: 'PDF / JPG / PNG',
          attached: false,
          userUploaded: false,
        };
        setDocAttachments({
          pan: draft.docAttachments.pan || { ...emptySlot },
          aadhaarFront:
            draft.docAttachments.aadhaarFront ||
            draft.docAttachments.aadhaar || { ...emptySlot },
          aadhaarBack: draft.docAttachments.aadhaarBack || { ...emptySlot },
          income: draft.docAttachments.income || { ...emptySlot },
          bankStmt: draft.docAttachments.bankStmt || { ...emptySlot },
        });
      }
      return;
    }

    setApplyMode('quick');
    setStep(1);
    setValidationError(null);
    setLoanType(defaultLoanType);
    setAmount(defaultAmount);
    setTenure(defaultTenure);
    if (defaultLoanType === 'Credit Card') {
      setPurpose('Credit Card Limit & Daily Spends');
    }
    setPreferredPartner(defaultPartner);
    setIsPurposePickerOpen(false);
    setIsCustomPurposeMode(false);
    setDocUploadNotice(null);
    setUploadingDocKey(null);
    const defaultAttachments: Record<string, AttachedFileMeta> = {
      pan: { fileName: 'No file selected yet', fileSize: 'PDF / JPG / PNG', attached: false, userUploaded: false },
      aadhaarFront: { fileName: 'No file selected yet', fileSize: 'PDF / JPG / PNG', attached: false, userUploaded: false },
      aadhaarBack: { fileName: 'No file selected yet', fileSize: 'PDF / JPG / PNG', attached: false, userUploaded: false },
      income: { fileName: 'No file selected yet', fileSize: 'PDF / JPG / PNG', attached: false, userUploaded: false },
      bankStmt: { fileName: 'No file selected yet', fileSize: 'PDF / JPG / PNG', attached: false, userUploaded: false },
    };
    setSelfiePreviewUrl(null);
    setSelfieFileName('');
    setSelfieSizeLabel('');
    setSelfieVerifyRef(null);
    setCameraError(null);
    setPennyDropVerified(false);
    setPennyDropRef(null);
    setPennyDropStatusText(null);
    setBankAccountNumber('');
    setConfirmBankAccountNumber('');
    setIfscCode('');
    setArea('');
    setState('');
    setPincode('');
    setPincodeData(null);
    setPincodeLoading(false);
    setPincodeError(null);
    setCityTouchedManually(false);

    if (prefillClient) {
      setFullName(`${prefillClient.firstName} ${prefillClient.lastName}`.trim());
      setMobile(prefillClient.phone);
      setEmail(prefillClient.email);
      setCity(prefillClient.city || '');
      const pinMatch = prefillClient.adminNote?.match(/\bPIN[:\s]+([1-8][0-9]{5})\b/i);
      if (prefillClient.pincode && /^[1-8][0-9]{5}$/.test(prefillClient.pincode)) {
        setPincode(prefillClient.pincode);
      } else if (pinMatch?.[1]) {
        setPincode(pinMatch[1]);
      }
      setEmploymentType(prefillClient.employmentType);
      setMonthlyIncome(prefillClient.monthlySalary);
      if (prefillClient.panNumber) setPanNumber(prefillClient.panNumber);
      if (prefillClient.kycSelfieDataUrl) {
        setSelfiePreviewUrl(prefillClient.kycSelfieDataUrl);
        setSelfieFileName(`KYC_Selfie_${prefillClient.id}.jpg`);
        setSelfieSizeLabel('Saved in KYC ✓');
        setSelfieVerifyRef(
          prefillClient.selfieStatus === 'Verified' ? 'VERIFIED-KYC' : 'PRE-UPLOADED'
        );
      }
      const preDocs = collectAllClientDocuments(prefillClient, getApplications(), {
        phone: prefillClient.phone,
        email: prefillClient.email,
        pan: prefillClient.panNumber,
      });
      if (!prefillClient.kycSelfieDataUrl) {
        const selfieDoc = preDocs.find(
          (d) => /selfie|liveness|face photo/i.test(`${d.name} ${d.fileName}`) && d.status !== 'Not Uploaded' && d.fileDataUrl
        );
        if (selfieDoc?.fileDataUrl) {
          setSelfiePreviewUrl(selfieDoc.fileDataUrl);
          setSelfieFileName(selfieDoc.fileName || `KYC_Selfie_${prefillClient.id}.jpg`);
          setSelfieSizeLabel('Auto-Attached ✓');
          setSelfieVerifyRef(selfieDoc.status === 'Verified' ? 'VERIFIED-KYC' : 'PRE-UPLOADED');
        }
      }
      const panSaved = preDocs.find((d) => /\bpan\b/i.test(`${d.name} ${d.fileName}`) && d.status !== 'Not Uploaded');
      if (panSaved) {
        defaultAttachments.pan = {
          fileName: panSaved.fileName,
          fileSize: panSaved.fileSize || 'Saved ✓',
          attached: true,
          userUploaded: true,
          ...(panSaved.fileDataUrl ? { fileDataUrl: panSaved.fileDataUrl } : {}),
          ...(panSaved.mimeType ? { mimeType: panSaved.mimeType } : {}),
        };
      }
      const aadhaarFrontSaved =
        preDocs.find(
          (d) => /aadhaar.*front|front.*aadhaar/i.test(`${d.name} ${d.fileName}`) && d.status !== 'Not Uploaded'
        ) ||
        preDocs.find(
          (d) =>
            /aadhaar|aadhar|uid/i.test(`${d.name} ${d.fileName}`) &&
            !/back/i.test(`${d.name} ${d.fileName}`) &&
            d.status !== 'Not Uploaded'
        );
      if (aadhaarFrontSaved) {
        defaultAttachments.aadhaarFront = {
          fileName: aadhaarFrontSaved.fileName,
          fileSize: aadhaarFrontSaved.fileSize || 'Saved ✓',
          attached: true,
          userUploaded: true,
          ...(aadhaarFrontSaved.fileDataUrl ? { fileDataUrl: aadhaarFrontSaved.fileDataUrl } : {}),
          ...(aadhaarFrontSaved.mimeType ? { mimeType: aadhaarFrontSaved.mimeType } : {}),
        };
      }
      const aadhaarBackSaved = preDocs.find(
        (d) => /aadhaar.*back|back.*aadhaar/i.test(`${d.name} ${d.fileName}`) && d.status !== 'Not Uploaded'
      );
      if (aadhaarBackSaved) {
        defaultAttachments.aadhaarBack = {
          fileName: aadhaarBackSaved.fileName,
          fileSize: aadhaarBackSaved.fileSize || 'Saved ✓',
          attached: true,
          userUploaded: true,
          ...(aadhaarBackSaved.fileDataUrl ? { fileDataUrl: aadhaarBackSaved.fileDataUrl } : {}),
          ...(aadhaarBackSaved.mimeType ? { mimeType: aadhaarBackSaved.mimeType } : {}),
        };
      }
      const incomeSaved = preDocs.find(
        (d) => /salary|itr|income|form 16|form16|gst|udyam/i.test(`${d.name} ${d.fileName}`) && d.status !== 'Not Uploaded'
      );
      if (incomeSaved) {
        defaultAttachments.income = {
          fileName: incomeSaved.fileName,
          fileSize: incomeSaved.fileSize || 'Saved ✓',
          attached: true,
          userUploaded: true,
          ...(incomeSaved.fileDataUrl ? { fileDataUrl: incomeSaved.fileDataUrl } : {}),
          ...(incomeSaved.mimeType ? { mimeType: incomeSaved.mimeType } : {}),
        };
      }
      const bankSaved =
        preDocs.find((d) => /bank statement|account statement|bank_statement|passbook/i.test(`${d.name} ${d.fileName}`) && d.status !== 'Not Uploaded') ||
        (prefillClient.bankStatementUploadedAt || prefillClient.bankStatementFileDataUrl
          ? {
              fileName: prefillClient.bankStatementFileName || 'Bank_Statement.pdf',
              fileSize: prefillClient.bankStatementFileSize || 'Saved ✓',
              fileDataUrl: prefillClient.bankStatementFileDataUrl,
              mimeType: prefillClient.bankStatementMimeType,
            }
          : undefined);
      if (bankSaved) {
        defaultAttachments.bankStmt = {
          fileName: bankSaved.fileName,
          fileSize: bankSaved.fileSize || 'Saved ✓',
          attached: true,
          userUploaded: true,
          ...(bankSaved.fileDataUrl ? { fileDataUrl: bankSaved.fileDataUrl } : {}),
          ...(bankSaved.mimeType ? { mimeType: bankSaved.mimeType } : {}),
        };
      }
    } else {
      setCity('');
    }
    setDocAttachments(defaultAttachments);
  }, [isOpen, defaultLoanType, defaultAmount, defaultTenure, defaultPartner, prefillClient]);

  // Continuously persist lightweight draft while open so Android low-memory reloads resume right at the active step
  useEffect(() => {
    if (!isOpen || !wasOpenRef.current) return;
    saveApplyModalDraft({
      isOpen: true,
      applyMode,
      step,
      loanType,
      amount,
      tenure,
      purpose,
      preferredPartner,
      fullName,
      mobile,
      email,
      city,
      state,
      area,
      pincode,
      panNumber,
      aadhaarLast4,
      dob,
      gender,
      residenceType,
      selfiePreviewUrl,
      selfieFileName,
      selfieSizeLabel,
      selfieVerifyRef,
      bankAccountNumber,
      confirmBankAccountNumber,
      ifscCode,
      bankName,
      bankAccountType,
      pennyDropVerified,
      pennyDropRef,
      pennyDropStatusText,
      employmentType,
      employerName,
      monthlyIncome,
      existingEmis,
      cibilScore,
      noSpamConsent,
      docAttachments,
    });
  }, [
    isOpen,
    applyMode,
    step,
    loanType,
    amount,
    tenure,
    purpose,
    preferredPartner,
    fullName,
    mobile,
    email,
    city,
    state,
    area,
    pincode,
    panNumber,
    aadhaarLast4,
    dob,
    gender,
    residenceType,
    selfiePreviewUrl,
    selfieFileName,
    selfieSizeLabel,
    selfieVerifyRef,
    bankAccountNumber,
    confirmBankAccountNumber,
    ifscCode,
    bankName,
    bankAccountType,
    pennyDropVerified,
    pennyDropRef,
    pennyDropStatusText,
    employmentType,
    employerName,
    monthlyIncome,
    existingEmis,
    cibilScore,
    noSpamConsent,
    docAttachments,
  ]);

  // Live Indian PIN Code -> State, City/District & Area Lookup
  useEffect(() => {
    if (!isOpen) return;
    const cleanPin = pincode.replace(/\D/g, '').slice(0, 6);
    if (cleanPin.length < 6) {
      setPincodeData(null);
      setPincodeError(null);
      setPincodeLoading(false);
      setState('');
      setArea('');
      return;
    }

    let cancelled = false;
    setPincodeLoading(true);
    setPincodeError(null);

    void lookupIndianPincode(cleanPin).then((res) => {
      if (cancelled) return;
      setPincodeLoading(false);
      if (!res.valid) {
        setPincodeData(null);
        setState('');
        setArea('');
        setPincodeError(res.error || `PIN code ${cleanPin} is invalid.`);
        return;
      }

      setPincodeData(res);
      setPincodeError(null);
      setState(res.state || '');
      const defaultArea = res.areas?.[0]?.name || res.block || res.city || '';
      setArea(defaultArea);
      if (!cityTouchedManually && !city.trim()) {
        setCity(res.city || res.district || '');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, pincode]);

  if (!isOpen) return null;

  const appConfig = getAppConfig();
  const cms = getWebsiteConfig();
  const isPausedByAdmin = !!appConfig.pauseNewApplications;
  const isSuspendedClient = prefillClient?.accountStatus === 'Suspended';
  const isAdminDesk = Boolean(getAdminSessionToken());
  const activeLoanConflict = !isAdminDesk
    ? findActiveLoanConflict({
        applications: getApplications(),
        mobile: mobile || prefillClient?.phone,
        email: email || prefillClient?.email,
        panNumber: panNumber || prefillClient?.panNumber,
        aadhaarLast4,
        fullName:
          fullName ||
          (prefillClient ? `${prefillClient.firstName} ${prefillClient.lastName}`.trim() : ''),
      })
    : null;

  const cityPinCheck = pincodeData?.valid ? doesCityMatchPincode(city, pincodeData) : null;
  const isAddressPinVerified = Boolean(
    pincodeData?.valid && state.trim() && area.trim() && cityPinCheck?.matched
  );

  const isPrime = cibilScore >= 700;
  const zeroFee = isZeroProcessingFeeActive(cms);
  const showRbi = shouldShowRbi(cms);
  const effFees = getEffectiveFeePcts(cms);
  const estFeePct = zeroFee ? 0 : isPrime ? effFees.primeFeePct : effFees.standardFeePct;
  const estFeeWithGst = zeroFee
    ? 0
    : Math.round(amount * (estFeePct / 100) * (1 + effFees.gstPct / 100));
  const estNetDisbursal = Math.max(0, amount - estFeeWithGst);
  const estRoi = isPrime ? cms.kfsPrimeRoi : cibilScore >= 600 ? cms.kfsStandardRoi : cms.kfsInclusionRoi;
  const estEmi = calculateEMI(amount, estRoi, tenure);

  const handleStartLiveCamera = async () => {
    setCameraError(null);
    setValidationError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Live camera preview is not supported in this browser view. Use "Upload / Choose Photo" below.'
      );
      return;
    }
    try {
      stopCameraStream();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 480, max: 720 },
          height: { ideal: 360, max: 540 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError(
        'Camera permission was blocked or no webcam detected. Use the "Upload / Choose Photo" button below.'
      );
      setCameraActive(false);
    }
  };

  const handleCaptureSelfieSnapshot = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const rawW = video.videoWidth || 480;
    const rawH = video.videoHeight || 360;
    const scale = Math.min(1, 640 / Math.max(rawW, rawH));
    const width = Math.max(1, Math.round(rawW * scale));
    const height = Math.max(1, Math.round(rawH * scale));
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Draw mirrored front-camera image cleanly
    ctx.save();
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, width, height);
    ctx.restore();

    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    // Free native canvas backing buffer immediately on low-RAM Android devices
    canvas.width = 0;
    canvas.height = 0;

    const approxBytes = Math.max(1024, Math.round((dataUrl.length * 3) / 4));
    const fname = `live_selfie_${Date.now().toString().slice(-6)}.jpg`;

    stopCameraStream();
    setSelfiePreviewUrl(dataUrl);
    setSelfieFileName(fname);
    setSelfieSizeLabel(formatFileSize(approxBytes));
    setSelfieBusy(true);
    try {
      const resp = await verifySelfieKycApi({
        applicantName: fullName || 'Applicant',
        fileName: fname,
        captureMode: 'webcam_live',
        byteLength: approxBytes,
      });
      setSelfieVerifyRef(resp.selfieVerificationRef);
    } finally {
      setSelfieBusy(false);
    }
  };

  const handleSelfieFileFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setCameraError('Selfie image exceeds 20 MB. Please choose a smaller photo.');
      return;
    }
    stopCameraStream();
    setCameraError(null);
    setValidationError(null);
    setSelfieBusy(true);

    try {
      // Compress immediately via object URL + bounded canvas so 50MP Android photos never blow up Chrome RAM
      const compressed = await compressImageFileToDataUrl(file, {
        maxDimension: 720,
        quality: 0.72,
      });
      setSelfiePreviewUrl(compressed.dataUrl);
      setSelfieFileName(file.name.slice(0, 80));
      setSelfieSizeLabel(formatFileSize(compressed.approxBytes));

      const resp = await verifySelfieKycApi({
        applicantName: fullName || 'Applicant',
        fileName: file.name,
        captureMode: 'camera_file',
        byteLength: compressed.approxBytes,
      });
      setSelfieVerifyRef(resp.selfieVerificationRef);
    } catch {
      setCameraError('Could not process the selected photo. Please use "Start Live Camera" or try another image.');
    } finally {
      setSelfieBusy(false);
    }
  };

  const handleIfscChange = (val: string) => {
    const upper = val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11);
    setIfscCode(upper);
    setPennyDropVerified(false);
    setPennyDropStatusText(null);
    const detected = resolveBankFromIfsc(upper);
    if (detected) {
      setBankName(detected);
    }
  };

  const handleRunPennyDropInIntake = async () => {
    setValidationError(null);
    const cleanAcct = bankAccountNumber.replace(/\D/g, '');
    const cleanConfirm = confirmBankAccountNumber.replace(/\D/g, '');

    if (cleanAcct.length < 9 || cleanAcct.length > 18) {
      setValidationError('Enter a valid 9 to 18-digit Bank Account Number where loan funds should be credited.');
      return;
    }
    if (cleanAcct !== cleanConfirm) {
      setValidationError('Bank Account Number and Confirm Account Number do not match.');
      return;
    }
    if (!isValidIndianIfsc(ifscCode)) {
      setValidationError('Enter a valid 11-character IFSC Code (e.g., HDFC0001024, SBIN0000300, UTIB0000100).');
      return;
    }

    setPennyDropBusy(true);
    try {
      const res = await verifyBankPennyDropApi({
        accountNumber: cleanAcct,
        ifscCode,
        bankName,
        accountType: bankAccountType,
        accountHolderName: fullName || 'APPLICANT',
      });
      setBankName(res.bankName);
      setPennyDropVerified(true);
      setPennyDropRef(res.pennyDropRef);
      setPennyDropStatusText(
        `Verified: ${res.bankName} (**${res.bankAccountLast4}) · Ref ${res.pennyDropRef}`
      );
    } catch (err) {
      setValidationError(
        err instanceof Error ? err.message : 'Unable to verify bank account right now.'
      );
    } finally {
      setPennyDropBusy(false);
    }
  };

  const handleAttachDocFile = async (key: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setValidationError(
        t(
          `"${file.name}" exceeds 15 MB limit. Please choose a smaller PDF or photo.`,
          `"${file.name}" 15 MB से बड़ी फाइल है। कृपया छोटी PDF या फोटो चुनें।`
        )
      );
      return;
    }

    setValidationError(null);
    setUploadingDocKey(key);
    const cleanName = file.name.slice(0, 90);
    const sizeLabel = formatFileSize(file.size);
    const isImageFile =
      (file.type || '').toLowerCase().startsWith('image/') ||
      /\.(jpg|jpeg|png|webp|heic|heif|bmp)$/i.test(file.name);

    try {
      const previewRes = await prepareDocumentPreviewDataUrl(file);
      if (isImageFile && !previewRes.fileDataUrl) {
        setValidationError(
          previewRes.skippedReason ||
            t(
              'Phone memory limit hit while reading camera photo. Please select a saved photo or screenshot from Gallery.',
              'फ़ोन मेमोरी कम होने से फोटो लोड नहीं हो सकी। कृपया Gallery से फोटो या Screenshot चुनें।'
            )
        );
        return;
      }

      setDocAttachments((prev) => ({
        ...prev,
        [key]: {
          fileName: cleanName,
          fileSize: sizeLabel,
          attached: true,
          userUploaded: true,
          ...(previewRes.fileDataUrl ? { fileDataUrl: previewRes.fileDataUrl } : {}),
          ...(previewRes.mimeType ? { mimeType: previewRes.mimeType } : {}),
        },
      }));
      setDocUploadNotice(
        previewRes.skippedReason
          ? `${cleanName} (${sizeLabel}) attached ✓ · ${previewRes.skippedReason}`
          : t(
              `Uploaded "${cleanName}" (${sizeLabel}) ✓`,
              `"${cleanName}" (${sizeLabel}) अपलोड हो गया ✓`
            )
      );
    } catch {
      setValidationError(
        t(
          'Unable to attach this file due to low device memory. Please close other apps or pick a smaller Gallery image.',
          'कम मेमोरी के कारण फाइल अपलोड नहीं हो सकी। कृपया Gallery से छोटी फोटो या Screenshot चुनें।'
        )
      );
    } finally {
      setUploadingDocKey(null);
    }
  };

  const handleNextStep = () => {
    setValidationError(null);

    if (step === 1) {
      if (!purpose.trim()) {
        setIsPurposePickerOpen(true);
        setValidationError(
          t(
            'Please select your Purpose of Loan (e.g. Medical, Household, Business).',
            'कृपया लोन का उद्देश्य (Purpose of Loan) चुनें।'
          )
        );
        return;
      }
    }

    if (step === 2) {
      if (!fullName.trim() || mobile.replace(/\D/g, '').length < 10) {
        setValidationError('Please enter your Full Legal Name and valid 10-digit Mobile Number.');
        return;
      }
      if (!email.trim() || !email.includes('@')) {
        setValidationError('Please enter a valid Email Address for official Sanction PDF & Alerts.');
        return;
      }
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/i.test(panNumber.trim())) {
        setValidationError('Please enter a valid 10-character PAN Card Number (e.g., ABCPS8912K).');
        return;
      }
      if (aadhaarLast4.replace(/\D/g, '').length < 4) {
        setValidationError('Please enter the last 4 digits of your Aadhaar Number.');
        return;
      }
      const cleanPin = pincode.replace(/\D/g, '');
      if (cleanPin.length !== 6) {
        setValidationError(
          t(
            'Please enter a valid 6-digit Indian PIN code to verify your State, City & Area.',
            'कृपया अपना सही 6 अंकों का पिन कोड (PIN Code) दर्ज करें।'
          )
        );
        return;
      }
      if (pincodeLoading) {
        setValidationError('Verifying your PIN code with India Post. Please wait a second...');
        return;
      }
      if (!pincodeData || !pincodeData.valid) {
        setValidationError(
          pincodeError ||
            t(
              `PIN code ${cleanPin} is not valid in the India Post directory. Please enter a correct PIN code.`,
              `पिन कोड ${cleanPin} सही नहीं है। कृपया सही भारतीय पिन कोड दर्ज करें।`
            )
        );
        return;
      }
      if (!city.trim()) {
        setValidationError('Please enter your City name matching your PIN code.');
        return;
      }
      const pinCityMatch = doesCityMatchPincode(city, pincodeData);
      if (!pinCityMatch.matched && appConfig.strictPincodeCityMatch === true) {
        setValidationError(
          pinCityMatch.reason ||
            `Entered City "${city.trim()}" does not match PIN ${cleanPin} (${pincodeData.city}, ${pincodeData.state}).`
        );
        return;
      }
      if (!area.trim()) {
        setValidationError('Please select your Area / Locality from the PIN code list.');
        return;
      }
      const step2GeoCheck = evaluateGeoFenceAccess({
        city: city.trim(),
        state: state.trim(),
        config: appConfig,
      });
      if (!step2GeoCheck.allowed) {
        setValidationError(
          step2GeoCheck.reason || 'Applications from your city or network are currently restricted by Admin Geo-Fencing.'
        );
        void recordClientSecurityEvent({
          clientId: prefillClient?.id || 'GUEST-GEO',
          clientName: fullName.trim() || 'Applicant',
          phone: mobile.replace(/\D/g, '').slice(-10) || '0000000000',
          email: email.trim(),
          declaredCity: city.trim() || 'Unknown',
          panNumber: panNumber.trim().toUpperCase(),
          accountStatus: prefillClient?.accountStatus || 'Active',
          eventType: 'BLOCKED_ATTEMPT',
        });
        return;
      }
      if (activeLoanConflict) {
        addDuplicateLoanAttempt({
          id: `DUP-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`,
          attemptedAt: new Date().toISOString(),
          applicantName: fullName.trim() || 'Borrower',
          mobile: mobile.replace(/\D/g, '').slice(-10),
          email: email.trim(),
          panNumber: panNumber.trim().toUpperCase(),
          aadhaarLast4: aadhaarLast4.replace(/\D/g, '').slice(-4),
          attemptedAmount: Number(amount) || 0,
          attemptedLoanType: loanType,
          existingAppId: activeLoanConflict.conflictApp.id,
          existingStatus: activeLoanConflict.conflictApp.status,
          matchedBy: activeLoanConflict.matchedBy,
          source: 'Apply Modal · Step 2',
        });
        setValidationError(
          t(
            `One Active Loan Rule: Your existing file #${activeLoanConflict.conflictApp.id} (${getStatusMeta(activeLoanConflict.conflictApp.status).label}) is still under process. You can submit a new application only after it is Approved or Rejected.`,
            `एक समय में केवल 1 सक्रिय लोन नियम: आपकी फाइल #${activeLoanConflict.conflictApp.id} (${getStatusMeta(activeLoanConflict.conflictApp.status).hindiLabel}) अभी प्रक्रिया में है — जब तक वह Approved या Rejected नहीं होती, नया आवेदन नहीं हो सकता।`
          )
        );
        return;
      }
    }

    if (step === 3 && !selfiePreviewUrl) {
      setValidationError(
        showRbi
          ? 'Please capture your Live Face Selfie photo (or upload via Phone Camera) for RBI Digital KYC.'
          : 'Please capture your Live Face Selfie photo (or upload via Phone Camera) for Digital KYC.'
      );
      return;
    }

    if (step === 4) {
      const cleanAcct = bankAccountNumber.replace(/\D/g, '');
      const cleanConfirm = confirmBankAccountNumber.replace(/\D/g, '');
      if (cleanAcct.length < 9 || cleanAcct.length > 18) {
        setValidationError('Please add your 9–18 digit Bank Account Number where you want the loan credited.');
        return;
      }
      if (cleanAcct !== cleanConfirm) {
        setValidationError('Bank Account Number and Confirm Account Number must match.');
        return;
      }
      if (!isValidIndianIfsc(ifscCode)) {
        setValidationError('Please enter a valid 11-character IFSC Code (e.g., HDFC0001024).');
        return;
      }
    }

    setStep((s) => Math.min(5, s + 1));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPausedByAdmin) {
      setValidationError(
        appConfig.maintenanceNotice || 'New loan applications are temporarily paused by Admin.'
      );
      return;
    }
    if (isSuspendedClient) {
      setValidationError('Your account is currently suspended by Udaan Finance Fraud Shield.');
      return;
    }
    if (activeLoanConflict) {
      addDuplicateLoanAttempt({
        id: `DUP-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`,
        attemptedAt: new Date().toISOString(),
        applicantName: fullName.trim() || 'Borrower',
        mobile: mobile.replace(/\D/g, '').slice(-10),
        email: email.trim(),
        panNumber: panNumber.trim().toUpperCase(),
        aadhaarLast4: aadhaarLast4.replace(/\D/g, '').slice(-4),
        attemptedAmount: Number(amount) || 0,
        attemptedLoanType: loanType,
        existingAppId: activeLoanConflict.conflictApp.id,
        existingStatus: activeLoanConflict.conflictApp.status,
        matchedBy: activeLoanConflict.matchedBy,
        source: 'Apply Modal · Final Submit',
      });
      setValidationError(
        t(
          `Existing file #${activeLoanConflict.conflictApp.id} is still "${activeLoanConflict.conflictApp.status}". Only 1 active loan request is allowed until Approved or Rejected.`,
          `पुरानी फाइल #${activeLoanConflict.conflictApp.id} अभी "${activeLoanConflict.conflictApp.status}" में है — Approved या Rejected होने से पहले नया लोन आवेदन नहीं कर सकते।`
        )
      );
      return;
    }
    if (applyMode === 'quick') {
      const cleanPhone = mobile.replace(/\D/g, '');
      if (!fullName.trim() || cleanPhone.length < 10) {
        setValidationError(
          t(
            'Please enter your Full Name (as per PAN) and valid 10-digit Mobile Number.',
            'कृपया अपना पूरा नाम (PAN के अनुसार) और सही 10 अंकों का मोबाइल नंबर लिखें।'
          )
        );
        return;
      }
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/i.test(panNumber.trim())) {
        setValidationError(
          t(
            'Please enter a valid 10-character PAN Card Number (e.g., ABCPS8912K).',
            'कृपया सही 10-अक्षरों का PAN नंबर दर्ज करें (जैसे ABCPS8912K)।'
          )
        );
        return;
      }
      if (!city.trim()) {
        setValidationError(
          t(
            'Please enter your City name so we can match the right lender desk.',
            'कृपया अपने शहर (City) का नाम लिखें।'
          )
        );
        return;
      }
      if (pincode.trim() && pincode.replace(/\D/g, '').length !== 6) {
        setValidationError(
          t(
            'If entering a PIN code, please enter all 6 digits (or leave blank).',
            'यदि पिन कोड लिख रहे हैं तो पूरे 6 अंक लिखें (या खाली छोड़ दें)।'
          )
        );
        return;
      }
      const quickGeoCheck = evaluateGeoFenceAccess({
        city: city.trim(),
        state: state.trim(),
        config: appConfig,
      });
      if (!quickGeoCheck.allowed) {
        setValidationError(
          quickGeoCheck.reason ||
            'Applications from your city or network are currently restricted by Admin Geo-Fencing.'
        );
        return;
      }
    }

    if (!noSpamConsent) {
      setValidationError('Please confirm single-lender consent so we keep your profile spam-free.');
      return;
    }

    setSubmitting(true);
    try {
      if (!isAdminDesk) {
        const accessCheck = await checkClientAccessStatusApi({
          phone: mobile.replace(/\D/g, '').slice(-10) || prefillClient?.phone,
          email: email.trim().toLowerCase() || prefillClient?.email,
          panNumber: panNumber.trim().toUpperCase() || prefillClient?.panNumber,
          clientId: prefillClient?.id,
        });
        if (accessCheck?.blocked && (accessCheck.blockWebsite || accessCheck.blockLogin || accessCheck.blockLoanApply)) {
          setValidationError(
            accessCheck.reason ||
              'Access to submit loan applications has been blocked by Administrator.'
          );
          return;
        }
      }

      const needLiveGeoCheck = Boolean(
        appConfig.geoBlockForeignOrVpn ||
          (appConfig.geoFenceMode && appConfig.geoFenceMode !== 'allow_all') ||
          (appConfig.geoBlockedStates && appConfig.geoBlockedStates.length > 0)
      );
      if (needLiveGeoCheck) {
        const liveGeo = await fetchRealGeoTelemetry(false).catch(() => null);
        const tz =
          typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;
        const declaredGeoCheck = evaluateGeoFenceAccess({
          city: city.trim() || liveGeo?.city || '',
          state: state.trim() || liveGeo?.region || '',
          config: appConfig,
          country: liveGeo?.country,
          timezone: tz,
        });
        if (!declaredGeoCheck.allowed) {
          setValidationError(
            declaredGeoCheck.reason ||
              'Geo-Fencing Policy: Application blocked from this city, state, or network.'
          );
          void recordClientSecurityEvent({
            clientId: prefillClient?.id || 'GUEST-GEO',
            clientName: fullName.trim() || 'Applicant',
            phone: mobile.replace(/\D/g, '').slice(-10) || '0000000000',
            email: email.trim(),
            declaredCity: city.trim() || liveGeo?.city || 'Unknown',
            panNumber: panNumber.trim().toUpperCase(),
            accountStatus: prefillClient?.accountStatus || 'Active',
            eventType: 'BLOCKED_ATTEMPT',
          });
          return;
        }
        if (
          liveGeo?.city &&
          liveGeo.city !== 'Location Unavailable' &&
          liveGeo.city !== 'Unknown'
        ) {
          const liveIpCityCheck = evaluateGeoFenceAccess({
            city: liveGeo.city,
            state: liveGeo.region || state.trim(),
            config: appConfig,
            country: liveGeo.country,
            timezone: tz,
          });
          if (!liveIpCityCheck.allowed) {
            setValidationError(
              liveIpCityCheck.reason ||
                `Geo-Fencing Policy: Live network location (${liveGeo.city}) is restricted.`
            );
            void recordClientSecurityEvent({
              clientId: prefillClient?.id || 'GUEST-GEO',
              clientName: fullName.trim() || 'Applicant',
              phone: mobile.replace(/\D/g, '').slice(-10) || '0000000000',
              email: email.trim(),
              declaredCity: city.trim() || liveGeo.city,
              panNumber: panNumber.trim().toUpperCase(),
              accountStatus: prefillClient?.accountStatus || 'Active',
              eventType: 'BLOCKED_ATTEMPT',
            });
            return;
          }
        }
      }

      const appId = generateUniqueApplicationId(getApplications().map((a) => a.id));
      const nowIso = new Date().toISOString();
      const isQuickMode = applyMode === 'quick';
      const cleanAcct = bankAccountNumber.replace(/\D/g, '');
      const acctLast4 = isQuickMode ? cleanAcct.slice(-4) || '0000' : cleanAcct.slice(-4) || '0000';
      const cleanIfsc = isQuickMode
        ? ifscCode.trim().toUpperCase() || 'PENDING0000'
        : ifscCode.trim().toUpperCase();
      const cleanPhone10 = mobile.replace(/\D/g, '').slice(-10);
      const resolvedEmail =
        email.trim() && email.includes('@')
          ? email.trim()
          : `${cleanPhone10 || 'client'}@client.udaanloan.in`;
      const resolvedPin =
        pincode.replace(/\D/g, '').length === 6 ? pincode.replace(/\D/g, '') : '400001';
      const resolvedCity = city.trim() || pincodeData?.city || 'Mumbai';
      const resolvedState = state.trim() || pincodeData?.state || 'India';

      // Store local selfie preview safely in sessionStorage (never put raw base64 blobs inside Firestore)
      if (selfiePreviewUrl) {
        try {
          sessionStorage.setItem(`udaan_selfie_${appId}`, selfiePreviewUrl);
        } catch {
          // ignore quota errors
        }
      }

      const docs: DocumentItem[] = [
        {
          id: `doc-${Date.now()}-selfie`,
          name: 'Live Selfie / Liveness Photo KYC',
          category: 'Identity Proof',
          fileName:
            selfiePreviewUrl
              ? selfieFileName || `live_selfie_${appId}.jpg`
              : 'Pending Live Selfie Upload',
          fileSize: selfiePreviewUrl ? selfieSizeLabel || '240 KB' : 'Upload after submit',
          uploadedAt: nowIso,
          status: !selfiePreviewUrl
            ? 'Not Uploaded'
            : selfieVerifyRef
            ? 'Verified'
            : 'Pending Review',
          ...(selfiePreviewUrl
            ? { fileDataUrl: selfiePreviewUrl, mimeType: 'image/jpeg' }
            : {}),
          reviewNote: !selfiePreviewUrl
            ? 'Quick 2-Step intake — client can upload via Track link or Profile.'
            : selfieVerifyRef
            ? `Face Liveness Token: ${selfieVerifyRef} · Captured at intake`
            : 'Live selfie photo captured during online application.',
        },
        {
          id: `doc-${Date.now()}-1`,
          name: 'PAN Card Copy',
          category: 'Identity Proof',
          fileName: docAttachments.pan.fileName,
          fileSize: docAttachments.pan.fileSize,
          uploadedAt: nowIso,
          status: docAttachments.pan.attached ? 'Pending Review' : 'Not Uploaded',
          ...(docAttachments.pan.fileDataUrl
            ? { fileDataUrl: docAttachments.pan.fileDataUrl }
            : {}),
          ...(docAttachments.pan.mimeType ? { mimeType: docAttachments.pan.mimeType } : {}),
        },
        {
          id: `doc-${Date.now()}-2`,
          name: 'Aadhaar Card (Front Side)',
          category: 'Identity Proof',
          fileName: docAttachments.aadhaarFront.fileName,
          fileSize: docAttachments.aadhaarFront.fileSize,
          uploadedAt: nowIso,
          status: docAttachments.aadhaarFront.attached ? 'Pending Review' : 'Not Uploaded',
          ...(docAttachments.aadhaarFront.fileDataUrl
            ? { fileDataUrl: docAttachments.aadhaarFront.fileDataUrl }
            : {}),
          ...(docAttachments.aadhaarFront.mimeType
            ? { mimeType: docAttachments.aadhaarFront.mimeType }
            : {}),
        },
        {
          id: `doc-${Date.now()}-2b`,
          name: 'Aadhaar Card (Back Side)',
          category: 'Identity Proof',
          fileName: docAttachments.aadhaarBack.fileName,
          fileSize: docAttachments.aadhaarBack.fileSize,
          uploadedAt: nowIso,
          status: docAttachments.aadhaarBack.attached ? 'Pending Review' : 'Not Uploaded',
          ...(docAttachments.aadhaarBack.fileDataUrl
            ? { fileDataUrl: docAttachments.aadhaarBack.fileDataUrl }
            : {}),
          ...(docAttachments.aadhaarBack.mimeType
            ? { mimeType: docAttachments.aadhaarBack.mimeType }
            : {}),
        },
        {
          id: `doc-${Date.now()}-3`,
          name: 'Last 3 Months Salary Slips / Financials',
          category: 'Income Proof',
          fileName: docAttachments.income.fileName,
          fileSize: docAttachments.income.fileSize,
          uploadedAt: nowIso,
          status: docAttachments.income.attached ? 'Pending Review' : 'Not Uploaded',
          ...(docAttachments.income.fileDataUrl
            ? { fileDataUrl: docAttachments.income.fileDataUrl }
            : {}),
          ...(docAttachments.income.mimeType ? { mimeType: docAttachments.income.mimeType } : {}),
        },
        {
          id: `doc-${Date.now()}-4`,
          name: '6 Months Bank Account Statement',
          category: 'Banking',
          fileName: docAttachments.bankStmt.fileName,
          fileSize: docAttachments.bankStmt.fileSize,
          uploadedAt: nowIso,
          status: docAttachments.bankStmt.attached ? 'Pending Review' : 'Not Uploaded',
          ...(docAttachments.bankStmt.fileDataUrl
            ? { fileDataUrl: docAttachments.bankStmt.fileDataUrl }
            : {}),
          ...(docAttachments.bankStmt.mimeType
            ? { mimeType: docAttachments.bankStmt.mimeType }
            : {}),
        },
      ];

      const newApp: LoanApplication = {
        id: appId,
        createdAt: nowIso,
        updatedAt: nowIso,
        customer: {
          fullName: fullName.trim() || 'Borrower',
          mobile: cleanPhone10,
          email: resolvedEmail,
          city: resolvedCity,
          state: resolvedState,
          pincode: resolvedPin,
          panNumber: panNumber.trim().toUpperCase() || 'ABCDE1234F',
          aadhaarLast4: aadhaarLast4.replace(/\D/g, '').slice(-4) || '0000',
          dob: dob || '1992-01-01',
          gender,
          residenceType,
          currentAddress: area.trim()
            ? `${area.trim()}, ${resolvedCity}, ${resolvedState} - ${resolvedPin}`
            : `${resolvedCity}, ${resolvedState} - ${resolvedPin}`,
        },
        financials: {
          employmentType,
          employerOrBusinessName: employerName.trim() || (isQuickMode ? 'Individual Applicant' : 'Private Organization'),
          designationOrNature: designation,
          monthlyInHandIncome: Number(monthlyIncome) || 50000,
          salaryCreditBank: isQuickMode && !bankAccountNumber ? 'To Be Linked' : `${bankName} (${bankAccountType})`,
          existingActiveEmis: Number(existingEmis) || 0,
          estimatedCibilScore: Number(cibilScore) || 720,
          experienceYears: 4,
        },
        loanRequest: {
          loanType,
          requestedAmount: Number(amount),
          requestedTenureMonths: Number(tenure),
          loanPurpose: purpose.trim() || 'Personal Requirement',
          preferredPartner: showPartners ? preferredPartner : 'Best Match',
          entrySource: isQuickMode
            ? prefillClient
              ? 'Client App · Quick 2-Step'
              : 'Website Direct · Quick 2-Step'
            : prefillClient
            ? 'Client App · Apply Form'
            : 'Website Direct Apply',
        },
        assignedPartner: !showPartners || preferredPartner === 'Best Match' ? 'Unassigned' : preferredPartner,
        status: 'submitted',
        disbursalChecklist: {
          pennyDropVerified: isQuickMode ? false : pennyDropVerified,
          bankAccountLast4: acctLast4,
          ifscCode: cleanIfsc,
          accountHolderName: (fullName || 'APPLICANT').trim().toUpperCase(),
          ...(pennyDropVerified && !isQuickMode ? { bankVerifiedAt: nowIso } : {}),
          eMandateStatus: 'Not Started',
        },
        documents: docs,
        timeline: [
          {
            id: `tl-${Date.now()}`,
            timestamp: nowIso,
            title: isQuickMode
              ? 'Quick 2-Step Application Submitted · Upload KYC Docs Next'
              : 'Application Submitted · Face Selfie & Disbursal Bank Linked',
            description: isQuickMode
              ? `Applied in Quick 2-Step mode for ${formatINR(Number(amount))} ${loanType} (Loan Account ID: ${deriveLoanAccountId({ id: appId })}). Upload Aadhaar/PAN/Selfie anytime via your Track link.`
              : `Applied for ${formatINR(Number(amount))} ${loanType} (Loan Account ID: ${deriveLoanAccountId({ id: appId })}). Live Face KYC (${selfieVerifyRef || 'Captured'}) & Disbursal Bank ${bankName} (**${acctLast4} · ${cleanIfsc}) attached.`,
            actor: 'Customer FinTech Intake',
            stage: 'submitted',
            isClientVisible: true,
          },
        ],
        internalNotes: [
          {
            id: `note-${Date.now()}`,
            timestamp: nowIso,
            author: 'FinTech Intake API',
            text: isQuickMode
              ? `Quick 2-Step Lead from ${resolvedCity} (PIN ${resolvedPin}). Documents pending client upload via Track Link or Profile.`
              : `Disbursal A/C: ${bankName} **${acctLast4} (${cleanIfsc}) · PennyDrop: ${pennyDropVerified ? `Verified (${pennyDropRef})` : 'Pending'} · Selfie Ref: ${selfieVerifyRef || 'Attached'}. Route to ${showPartners ? preferredPartner : 'Best Match'}.`,
          },
        ],
      };

      try {
        addApplication(newApp);
      } catch (err) {
        setValidationError(
          err instanceof Error
            ? err.message
            : 'An active loan application already exists for your details.'
        );
        return;
      }

      // Ensure every applicant is saved in Admin Clients Ledger so they can log in later via OTP without re-registering
      const existingClientProfile =
        findClientByPhoneOrEmail(newApp.customer.email) ||
        findClientByPhoneOrEmail(newApp.customer.mobile);
      let resolvedClientId = prefillClient?.id || existingClientProfile?.id;

      const uploadedKycDocsForClient = docs.filter(
        (d) => d.status !== 'Not Uploaded' && !/selfie/i.test(d.name)
      );

      let resolvedGps = applyGpsCoords;
      if (!resolvedGps) {
        const submitGeo = await fetchRealGeoTelemetry(true).catch(() => null);
        if (
          submitGeo &&
          submitGeo.locationSource === 'Browser GPS + IP' &&
          typeof submitGeo.latitude === 'number' &&
          typeof submitGeo.longitude === 'number'
        ) {
          resolvedGps = {
            latitude: submitGeo.latitude,
            longitude: submitGeo.longitude,
            city: `${submitGeo.city}${submitGeo.region ? `, ${submitGeo.region}` : ''}`,
          };
          setApplyGpsCoords(resolvedGps);
        }
      }

      if (!existingClientProfile) {
        const nameParts = newApp.customer.fullName.trim().split(/\s+/).filter(Boolean);
        const firstPart = nameParts[0] || 'Valued';
        const lastPart = nameParts.slice(1).join(' ') || 'Borrower';
        const cleanPhone = newApp.customer.mobile.replace(/\D/g, '').slice(-10);
        const cleanEmail = newApp.customer.email.trim().toLowerCase();
        const monthlySal = Number(newApp.financials.monthlyInHandIncome) || 45000;
        const computedLimit = Math.min(
          1000000,
          Math.max(100000, Math.round((monthlySal * 12) / 50000) * 50000)
        );
        const uniqueClientId = generateUniqueClientId(
          getRegisteredClients().map((c) => c.id)
        );
        const uniqueQrPass = deriveUniqueQrToken(`${uniqueClientId}-${cleanPhone}`);
        const codePrefix = firstPart.slice(0, 3).toUpperCase() || 'CLI';

        const autoClient: RegisteredClient = {
          id: uniqueClientId,
          firstName: firstPart,
          lastName: lastPart,
          email: cleanEmail,
          phone: cleanPhone,
          employmentType: newApp.financials.employmentType,
          monthlySalary: monthlySal,
          city: newApp.customer.city || 'Mumbai',
          pincode: newApp.customer.pincode || undefined,
          panNumber: newApp.customer.panNumber,
          profileCompleted: true,
          ...(resolvedGps
            ? {
                onboardingConsentAcceptedAt: nowIso,
                gpsVerifiedLat: resolvedGps.latitude,
                gpsVerifiedLng: resolvedGps.longitude,
                gpsVerifiedCity: resolvedGps.city,
                gpsVerifiedAt: nowIso,
                gpsStatus: 'Pending' as const,
              }
            : {}),
          createdAt: nowIso,
          kycStatus: 'Pending KYC',
          accountStatus: 'Active',
          preApprovedLimit: computedLimit,
          preferredPartner:
            showPartners && newApp.assignedPartner && newApp.assignedPartner !== 'Unassigned'
              ? newApp.assignedPartner
              : showPartners
              ? monthlySal >= 50000
                ? 'Aditya Birla Capital'
                : 'Si Creva Capital'
              : 'Best Match',
          referralCode: `UF-${codePrefix}${Math.floor(10 + Math.random() * 89)}`,
          referralEarnings: 0,
          verifiedReferralsCount: 0,
          ...(uploadedKycDocsForClient.length > 0
            ? { kycDocuments: uploadedKycDocsForClient }
            : {}),
          ...(selfiePreviewUrl
            ? {
                kycSelfieDataUrl: selfiePreviewUrl,
                kycSelfieCapturedAt: nowIso,
                selfieStatus: selfieVerifyRef ? ('Verified' as const) : ('Pending Review' as const),
              }
            : {}),
          ...(docAttachments.bankStmt.userUploaded
            ? {
                bankStatementFileName: docAttachments.bankStmt.fileName,
                bankStatementFileSize: docAttachments.bankStmt.fileSize,
                ...(docAttachments.bankStmt.fileDataUrl
                  ? { bankStatementFileDataUrl: docAttachments.bankStmt.fileDataUrl }
                  : {}),
                ...(docAttachments.bankStmt.mimeType
                  ? { bankStatementMimeType: docAttachments.bankStmt.mimeType }
                  : {}),
                bankStatementBankName: bankName,
                bankStatementPeriod: 'Last 6 Months PDF',
                bankStatementUploadedAt: nowIso,
                bankStatementStatus: 'Pending Review' as const,
              }
            : {}),
          adminNote: `Auto-saved from Loan Application ${appId} · QR Pass: ${uniqueQrPass}. Returning client can login anytime via Email/Mobile OTP.`,
        };

        const savedClient = registerClient(autoClient, {
          activateSession: Boolean(prefillClient),
        });
        resolvedClientId = savedClient.id;
      } else {
        const enrichPatch: Partial<RegisteredClient> = {
          profileCompleted: true,
        };
        if (resolvedGps && existingClientProfile.gpsStatus !== 'Verified') {
          enrichPatch.onboardingConsentAcceptedAt =
            existingClientProfile.onboardingConsentAcceptedAt || nowIso;
          enrichPatch.gpsVerifiedLat = resolvedGps.latitude;
          enrichPatch.gpsVerifiedLng = resolvedGps.longitude;
          enrichPatch.gpsVerifiedCity = resolvedGps.city;
          enrichPatch.gpsVerifiedAt = nowIso;
          enrichPatch.gpsStatus = 'Pending';
        }
        if (!existingClientProfile.panNumber && newApp.customer.panNumber) {
          enrichPatch.panNumber = newApp.customer.panNumber;
        }
        if (!existingClientProfile.city && newApp.customer.city) {
          enrichPatch.city = newApp.customer.city;
        }
        if (!existingClientProfile.pincode && newApp.customer.pincode) {
          enrichPatch.pincode = newApp.customer.pincode;
        }
        if (selfiePreviewUrl && existingClientProfile.selfieStatus !== 'Verified') {
          enrichPatch.kycSelfieDataUrl = selfiePreviewUrl;
          enrichPatch.kycSelfieCapturedAt = nowIso;
          enrichPatch.selfieStatus = selfieVerifyRef ? 'Verified' : 'Pending Review';
        }
        if (uploadedKycDocsForClient.length > 0) {
          const existingDocs = existingClientProfile.kycDocuments || [];
          const mergedDocs = [...existingDocs];
          uploadedKycDocsForClient.forEach((doc) => {
            const idx = mergedDocs.findIndex(
              (d) => d.name.toLowerCase() === doc.name.toLowerCase()
            );
            if (idx === -1) {
              mergedDocs.push(doc);
            } else if (mergedDocs[idx].status !== 'Verified') {
              mergedDocs[idx] = doc;
            }
          });
          enrichPatch.kycDocuments = mergedDocs;
        }
        if (
          docAttachments.bankStmt.userUploaded &&
          existingClientProfile.bankStatementStatus !== 'Verified'
        ) {
          enrichPatch.bankStatementFileName = docAttachments.bankStmt.fileName;
          enrichPatch.bankStatementFileSize = docAttachments.bankStmt.fileSize;
          if (docAttachments.bankStmt.fileDataUrl) {
            enrichPatch.bankStatementFileDataUrl = docAttachments.bankStmt.fileDataUrl;
          }
          if (docAttachments.bankStmt.mimeType) {
            enrichPatch.bankStatementMimeType = docAttachments.bankStmt.mimeType;
          }
          enrichPatch.bankStatementBankName = bankName;
          enrichPatch.bankStatementPeriod = 'Last 6 Months PDF';
          enrichPatch.bankStatementUploadedAt = nowIso;
          enrichPatch.bankStatementStatus = 'Pending Review';
        }
        if (Object.keys(enrichPatch).length > 0) {
          updateRegisteredClient(existingClientProfile.id, enrichPatch);
        }
      }

      const intakeNotif = buildNotificationForApplication(newApp);
      addClientNotification(intakeNotif);
      setActiveCustomerId(appId);
      void sendTransactionalEmailApi({
        toEmail: newApp.customer.email,
        toName: newApp.customer.fullName,
        subject: intakeNotif.emailSubject,
        textBody: formatFormalEmailText(intakeNotif, newApp),
        htmlBody: buildPremiumBankingEmailHtml(intakeNotif, newApp),
        applicationId: newApp.id,
      });

      void recordClientSecurityEvent({
        clientId: resolvedClientId || appId,
        clientName: newApp.customer.fullName,
        phone: newApp.customer.mobile,
        email: newApp.customer.email,
        declaredCity: newApp.customer.city,
        panNumber: newApp.customer.panNumber,
        accountStatus: prefillClient?.accountStatus || 'Active',
        eventType: 'LOAN_APPLY',
        requestGps: !resolvedGps,
      });

      void emitFinTechWebhookEvent({
        eventType: 'application.submitted',
        applicationId: appId,
        partnerName: newApp.assignedPartner,
        status: 'submitted',
        summary: `New ${loanType} dossier (${formatINR(Number(amount))}) with Selfie KYC & Bank **${acctLast4}`,
        payload: {
          bankName,
          ifscCode: cleanIfsc,
          pennyDropVerified,
          selfieVerifyRef,
        },
      });

      clearApplyModalDraft();
      const postSubmitCfg = getAppConfig();
      if (postSubmitCfg.redirectToDocFeeAfterSubmit === true && typeof window !== 'undefined') {
        try {
          sessionStorage.setItem('udaan_pending_docfee_redirect', appId);
        } catch {
          // ignore storage errors
        }
        window.dispatchEvent(
          new CustomEvent('udaan_redirect_doc_fee_payment', { detail: { appId } })
        );
      }
      onApplicationCreated(appId);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleExplicitClose = () => {
    stopGuideSpeech();
    stopCameraStream();
    clearApplyModalDraft();
    onClose();
  };

  const stepLabels =
    applyMode === 'quick'
      ? [
          { num: 1, label: t('1. Loan & Purpose', '1. लोन राशि') },
          { num: 2, label: t('2. Basic KYC & Submit', '2. बेसिक जानकारी व सबमिट') },
        ]
      : [
          { num: 1, label: t('Loan', 'लोन') },
          { num: 2, label: t('KYC ID', 'पहचान') },
          { num: 3, label: t('Face Selfie', 'सेल्फी KYC') },
          { num: 4, label: t('Bank A/C', 'बैंक खाता') },
          { num: 5, label: t('Docs & Submit', 'दस्तावेज़') },
        ];

  const handlePlayStepAudioGuide = () => {
    const stepSpeechHi =
      applyMode === 'quick'
        ? step === 1
          ? 'Namaste. Step 1 mein apna loan type, rashi aur loan ka uddeshya chunein aur Continue dabayein.'
          : 'Step 2 mein apna poora naam, 10 anko ka mobile number, PAN card aur shahar likh kar Submit dabayein.'
        : 'Apne details aur KYC documents bharein aur Continue button dabayein.';
    const stepSpeechEn =
      applyMode === 'quick'
        ? step === 1
          ? 'Step 1: Choose your loan product, loan amount, and purpose of loan, then tap Continue.'
          : 'Step 2: Enter your full name, 10-digit mobile number, PAN card number, and city, then tap Submit.'
        : 'Complete your KYC details and continue to the next verification step.';
    speakGuideText(lang === 'hi' ? stepSpeechHi : stepSpeechEn, lang);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-[94dvh] flex flex-col">
        {/* Mobile Drag Affordance */}
        <div className="w-10 h-1 bg-slate-600/30 dark:bg-slate-400/30 rounded-full mx-auto mt-2 sm:hidden shrink-0" />

        {/* FinTech Header Bar */}
        <div className="bg-gradient-to-r from-[#FFFDF7] via-[#FEF3C7] to-[#FDE68A] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 text-slate-900 dark:text-white px-4 sm:px-6 py-3 sm:py-3.5 flex items-center justify-between gap-2 shrink-0 border-b border-amber-300 dark:border-amber-400/20">
          <div className="min-w-0">
            <span className="text-[10px] font-mono uppercase tracking-wider text-amber-800 dark:text-amber-400 font-bold block truncate">
              Udaan Finance · ₹0 Agent Commission
            </span>
            <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-slate-950 dark:text-white truncate">
              {applyMode === 'quick'
                ? t('Quick Loan Application (30 Seconds)', '30 सेकंड में आसान लोन आवेदन')
                : t('Digital Loan Application & Instant KYC', 'डिजिटल लोन आवेदन व तुरंत KYC')}
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white/90 dark:bg-slate-800 border border-amber-400/60 text-slate-900 dark:text-amber-300 text-[11px] font-extrabold inline-flex items-center gap-1"
            >
              <Languages className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              <span>{lang === 'en' ? 'हिंदी' : 'EN'}</span>
            </button>
            <button
              type="button"
              onClick={handlePlayStepAudioGuide}
              title={t('Listen Step Instructions', 'आवाज़ में निर्देश सुनें')}
              className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 text-[11px] font-extrabold inline-flex items-center gap-1"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('Guide', 'सुनें')}</span>
            </button>
            <button
              type="button"
              onClick={handleExplicitClose}
              aria-label="Close application modal"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center hover:bg-amber-200/60 dark:hover:bg-slate-800 rounded-xl text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Quick 2-Step vs Full 5-Step Switcher Bar */}
        <div className="px-4 sm:px-6 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0 text-[11px]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setApplyMode('quick');
                setValidationError(null);
                if (step > 2) setStep(2);
              }}
              className={`px-3 py-1.5 rounded-lg font-extrabold inline-flex items-center gap-1.5 transition-colors ${
                applyMode === 'quick'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{t('Quick Apply (2 Steps · 30s)', 'आसान आवेदन (2 स्टेप)')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setApplyMode('full');
                setValidationError(null);
              }}
              className={`px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 transition-colors ${
                applyMode === 'full'
                  ? 'bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 shadow-2xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{t('Full KYC (5 Steps)', 'पूरा KYC (5 स्टेप)')}</span>
            </button>
          </div>
          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            {applyMode === 'quick'
              ? t('Upload Aadhaar/PAN later via Track link', 'दस्तावेज़ बाद में लिंक से अपलोड करें')
              : t('Fastest direct sanction with Selfie & Bank', 'सेल्फी और बैंक के साथ तेज़ मंजूरी')}
          </span>
        </div>

        {/* Stepper Header */}
        <div className="bg-amber-50/60 dark:bg-slate-950/60 px-3 sm:px-6 py-2.5 border-b border-amber-200 dark:border-slate-800 flex items-center justify-between text-[11px] sm:text-xs shrink-0 overflow-x-auto no-scrollbar gap-1.5">
          {stepLabels.map((item, idx) => (
            <React.Fragment key={item.num}>
              <button
                type="button"
                onClick={() => {
                  if (item.num < step) {
                    setValidationError(null);
                    setStep(item.num);
                  }
                }}
                className="flex items-center gap-1.5 shrink-0"
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black ${
                    step === item.num
                      ? 'bg-amber-400 text-slate-950 border border-amber-500'
                      : step > item.num
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {step > item.num ? '✓' : item.num}
                </span>
                <span
                  className={`whitespace-nowrap ${
                    step === item.num
                      ? 'font-extrabold text-slate-900 dark:text-white'
                      : step > item.num
                      ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.label}
                </span>
              </button>
              {idx < stepLabels.length - 1 && (
                <span className="text-slate-300 dark:text-slate-600 shrink-0" aria-hidden="true">
                  ·
                </span>
              )}
            </React.Fragment>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
            {(isPausedByAdmin || isSuspendedClient) && (
              <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 flex items-start gap-3 text-xs text-rose-900 dark:text-rose-200">
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <strong className="font-extrabold block text-sm">
                    {isSuspendedClient
                      ? 'Account Restricted by Risk Shield'
                      : 'New Applications Temporarily Paused'}
                  </strong>
                  <p className="leading-relaxed">
                    {isSuspendedClient
                      ? 'Your account is paused for security verification. Contact Grievance Officer for review.'
                      : appConfig.maintenanceNotice ||
                        'New loan intakes are temporarily paused by Admin for banking reconciliation.'}
                  </p>
                </div>
              </div>
            )}

            {activeLoanConflict && (
              <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950 dark:text-amber-200">
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <strong className="font-extrabold block text-sm">
                      Active Loan File Already Open: {activeLoanConflict.conflictApp.id}
                    </strong>
                    <p className="leading-relaxed">
                      Matched on{' '}
                      <strong>{activeLoanConflict.matchedBy.join(' / ')}</strong> · Status:{' '}
                      <strong>{getStatusMeta(activeLoanConflict.conflictApp.status).label}</strong>.{' '}
                      {t(
                        'Only 1 active loan request is allowed per user until the current file is Approved or Rejected.',
                        'एक समय में केवल 1 सक्रिय लोन आवेदन की अनुमति है — जब तक पुरानी फाइल Approved या Rejected नहीं होती।'
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const targetId = activeLoanConflict.conflictApp.id;
                    stopCameraStream();
                    clearApplyModalDraft();
                    onClose();
                    onApplicationCreated(targetId);
                  }}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-amber-400 font-black text-xs shrink-0"
                >
                  Track {activeLoanConflict.conflictApp.id} →
                </button>
              </div>
            )}

            {/* STEP 1: LOAN AMOUNT, EMI QUOTE & 6-STAGE ROADMAP */}
            {step === 1 && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1.5">
                    {t('Select Loan Product', 'लोन का प्रकार चुनें')}
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {[
                      'Personal Loan',
                      'Instant Cash Loan',
                      'Credit Card',
                      'Loan Against Mutual Funds',
                      'Business Loan',
                      'Two Wheeler Loan',
                      'Loan Against Property (LAP)',
                      'MSME / Machinery Loan',
                    ].map((type) => {
                      const ccMin = appConfig.creditCardMinLimit ?? 25000;
                      const ccMax = appConfig.creditCardMaxLimit ?? 500000;
                      return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => {
                          setLoanType(type as LoanType);
                          if (type === 'Instant Cash Loan') {
                            setAmount((prev) =>
                              prev >= 10000 && prev <= 100000 ? prev : 50000
                            );
                            setTenure((prev) => (prev > 18 ? 12 : prev));
                          } else if (type === 'Credit Card') {
                            setAmount((prev) =>
                              prev >= ccMin && prev <= ccMax ? prev : Math.min(ccMax, Math.max(ccMin, 150000))
                            );
                            setTenure(12);
                            if (!purpose.trim()) {
                              setPurpose('Credit Card Limit & Daily Spends');
                            }
                          }
                        }}
                        className={`min-h-[44px] p-2.5 rounded-xl border text-left font-bold transition-all ${
                          loanType === type
                            ? 'bg-gradient-to-r from-amber-300 to-yellow-300 dark:bg-amber-400 text-slate-950 border-amber-500 dark:border-amber-400 shadow-2xs'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {type === 'Credit Card' && <CreditCard className="w-3.5 h-3.5 shrink-0" />}
                          <span>{type}</span>
                        </span>
                        {type === 'Instant Cash Loan' && (
                          <span className="block text-[10px] font-mono text-emerald-800 dark:text-emerald-950 font-extrabold mt-0.5">
                            ₹10,000 – ₹1,00,000
                          </span>
                        )}
                        {type === 'Credit Card' && (
                          <span className="block text-[10px] font-mono text-indigo-800 dark:text-indigo-950 font-extrabold mt-0.5">
                            {appConfig.creditCardAnnualFeeText || 'Lifetime Free · ₹0 Fee'}
                          </span>
                        )}
                      </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      {loanType === 'Instant Cash Loan'
                        ? t('Requested Instant Loan (₹10,000 – ₹1,00,000)', 'इंस्टेंट लोन राशि (₹10,000 – ₹1,00,000)')
                        : loanType === 'Credit Card'
                        ? t('Requested Credit Card Limit (₹)', 'क्रेडिट कार्ड की अनुमानित लिमिट (₹)')
                        : t('Requested Loan Amount (₹)', 'लोन राशि (₹)')}
                    </label>
                    <input
                      type="number"
                      min={loanType === 'Credit Card' ? appConfig.creditCardMinLimit ?? 25000 : 10000}
                      max={
                        loanType === 'Instant Cash Loan'
                          ? 100000
                          : loanType === 'Credit Card'
                          ? appConfig.creditCardMaxLimit ?? 500000
                          : 10000000
                      }
                      step={5000}
                      value={amount}
                      onChange={(e) => setAmount(Number(e.target.value))}
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-base sm:text-sm text-slate-900 dark:text-white"
                      required
                    />
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      {(loanType === 'Instant Cash Loan'
                        ? [10000, 25000, 50000, 75000, 100000]
                        : loanType === 'Credit Card'
                        ? [25000, 50000, 100000, 250000, appConfig.creditCardMaxLimit ?? 500000].filter(
                            (v, i, arr) =>
                              v <= (appConfig.creditCardMaxLimit ?? 500000) && arr.indexOf(v) === i
                          )
                        : [10000, 50000, 100000, 500000, 1000000]
                      ).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAmount(preset)}
                          className={`px-2 py-1 rounded-lg font-mono text-[10px] font-bold border transition-colors ${
                            amount === preset
                              ? 'bg-amber-400 text-slate-950 border-amber-500'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                          }`}
                        >
                          {preset >= 100000 ? `₹${preset / 100000}L` : `₹${preset / 1000}K`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      {loanType === 'Credit Card'
                        ? t('Preferred Card EMI / Flexi Plan', 'कार्ड EMI / रीपेमेंट विकल्प')
                        : 'Repayment Tenure'}
                    </label>
                    <select
                      value={tenure}
                      onChange={(e) => setTenure(Number(e.target.value))}
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white font-semibold"
                    >
                      <option value={3}>3 Months</option>
                      <option value={6}>6 Months</option>
                      <option value={9}>9 Months</option>
                      <option value={12}>12 Months (1 Year)</option>
                      <option value={18}>18 Months</option>
                      <option value={24}>24 Months (2 Years)</option>
                      <option value={36}>36 Months (3 Years)</option>
                      <option value={48}>48 Months (4 Years)</option>
                      <option value={60}>60 Months (5 Years)</option>
                      <option value={84}>84 Months (7 Years)</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-slate-700 dark:text-slate-300 font-bold block">
                    {t('Purpose of Loan', 'लोन का उद्देश्य (Purpose of Loan)')}
                  </label>

                  {(() => {
                    const matchedOption = LOAN_PURPOSE_OPTIONS.find((opt) => opt.value === purpose);
                    const SelectedIcon = matchedOption ? matchedOption.Icon : PencilLine;
                    return (
                      <button
                        type="button"
                        onClick={() => setIsPurposePickerOpen((prev) => !prev)}
                        aria-expanded={isPurposePickerOpen}
                        className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-all ${
                          isPurposePickerOpen
                            ? 'bg-amber-50/70 dark:bg-slate-800 border-amber-500 ring-2 ring-amber-400/25'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 hover:border-amber-400'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              purpose
                                ? 'bg-amber-400/20 text-amber-800 dark:text-amber-300 border border-amber-400/40'
                                : 'bg-slate-200/80 dark:bg-slate-700 text-slate-500 dark:text-slate-300'
                            }`}
                          >
                            <SelectedIcon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            {matchedOption ? (
                              <>
                                <strong className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white block truncate">
                                  {matchedOption.title}
                                </strong>
                                <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                                  {matchedOption.subtitle}
                                </span>
                              </>
                            ) : purpose ? (
                              <>
                                <strong className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white block truncate">
                                  {purpose}
                                </strong>
                                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                                  {t('Custom loan purpose · Tap to change', 'कस्टम उद्देश्य · बदलने के लिए दबाएं')}
                                </span>
                              </>
                            ) : (
                              <>
                                <strong className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 block truncate">
                                  {t(
                                    'Tap to select Purpose of Loan',
                                    'लोन का उद्देश्य चुनने के लिए यहाँ दबाएं'
                                  )}
                                </strong>
                                <span className="text-[11px] text-slate-400 dark:text-slate-500 block truncate">
                                  Medical, Household, Education, Business, Trip, Emergency...
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 transition-transform duration-200 ${
                            isPurposePickerOpen ? 'rotate-180 text-amber-600 dark:text-amber-400' : ''
                          }`}
                        />
                      </button>
                    );
                  })()}

                  {isPurposePickerOpen && (
                    <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-amber-300/80 dark:border-slate-700 space-y-2.5 shadow-sm">
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300 px-0.5">
                        <span>{t('Choose your Loan Purpose:', 'अपना लोन उद्देश्य चुनें:')}</span>
                        <span className="text-amber-700 dark:text-amber-400">
                          {t('1-Tap Select', '1-टैप चुनें')}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {LOAN_PURPOSE_OPTIONS.map((opt) => {
                          const IconComp = opt.Icon;
                          const isSelected = purpose === opt.value && !isCustomPurposeMode;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                setPurpose(opt.value);
                                setIsCustomPurposeMode(false);
                                setIsPurposePickerOpen(false);
                                setValidationError(null);
                              }}
                              className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2.5 transition-all ${
                                isSelected
                                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 ring-1 ring-amber-400 shadow-2xs'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div
                                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                    isSelected
                                      ? 'bg-amber-400 text-slate-950'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-amber-300'
                                  }`}
                                >
                                  <IconComp className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <strong className="text-xs font-extrabold text-slate-900 dark:text-white block truncate">
                                    {opt.title}
                                  </strong>
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                                    {opt.subtitle}
                                  </span>
                                </div>
                              </div>
                              {isSelected && (
                                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              )}
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() => {
                            setIsCustomPurposeMode(true);
                            if (LOAN_PURPOSE_OPTIONS.some((o) => o.value === purpose)) {
                              setPurpose('');
                            }
                          }}
                          className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2.5 transition-all ${
                            isCustomPurposeMode
                              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 ring-1 ring-amber-400'
                              : 'bg-white dark:bg-slate-900 border-dashed border-slate-300 dark:border-slate-600 hover:border-amber-400'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                isCustomPurposeMode
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <PencilLine className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <strong className="text-xs font-extrabold text-slate-900 dark:text-white block truncate">
                                {t('Other Purpose', 'अन्य उद्देश्य लिखें')}
                              </strong>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                                {t('Type custom reason', 'अपनी जरूरत लिखें')}
                              </span>
                            </div>
                          </div>
                          {isCustomPurposeMode && (
                            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          )}
                        </button>
                      </div>

                      {isCustomPurposeMode && (
                        <div className="flex items-center gap-2 pt-1">
                          <input
                            type="text"
                            autoFocus
                            value={purpose}
                            onChange={(e) => setPurpose(e.target.value)}
                            className="flex-1 min-h-[42px] px-3 py-2 bg-white dark:bg-slate-900 border border-amber-400 rounded-xl text-sm text-slate-900 dark:text-white"
                            placeholder={t(
                              'Write your loan purpose (e.g. Wedding, Debt consolidation)',
                              'अपना उद्देश्य लिखें (जैसे शादी, पुराना कर्ज चुकता)'
                            )}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (purpose.trim()) setIsPurposePickerOpen(false);
                            }}
                            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shrink-0"
                          >
                            {t('Done', 'सेव')}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Live FinTech KFS Summary Strip */}
                <div className="p-3.5 rounded-2xl bg-gradient-to-r from-[#FFFDF7] via-[#FEF3C7] to-[#FDE68A]/80 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 text-slate-900 dark:text-white grid grid-cols-3 gap-2 text-[11px] border border-amber-300 dark:border-amber-400/20">
                  <div>
                    <span className="text-amber-900/80 dark:text-slate-400 font-semibold block">Est. Monthly EMI</span>
                    <strong className="font-mono text-sm sm:text-base text-slate-950 dark:text-amber-400 font-black tabular-nums">
                      {formatINR(estEmi)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-amber-900/80 dark:text-slate-400 font-semibold block">Est. Net Disbursal</span>
                    <strong className="font-mono text-sm sm:text-base text-emerald-800 dark:text-emerald-400 font-black tabular-nums">
                      {formatINR(estNetDisbursal)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-amber-900/80 dark:text-slate-400 font-semibold block">
                      {zeroFee ? 'Processing Fee' : 'Agent Fee'}
                    </span>
                    <strong className="font-mono text-sm sm:text-base text-emerald-700 dark:text-emerald-400 font-black">
                      {zeroFee ? '₹0 Zero Fee' : '₹0 Zero'}
                    </strong>
                  </div>
                </div>

                {/* Clear Step-by-Step Process Transparency */}
                <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-2">
                  <span className="font-extrabold text-amber-950 dark:text-amber-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                    <span>{t('How Your Loan Gets Approved & Credited:', 'आपका लोन कैसे अप्रूव व बैंक में ट्रांसफर होगा:')}</span>
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
                    <div>1. Identity &amp; PAN KYC</div>
                    <div>2. Live Face Camera Selfie</div>
                    <div>3. Add Disbursal Bank A/C</div>
                    <div>4. Docs Check &amp; Bank Review</div>
                    <div>5. Sanction &amp; OTP e-Sign</div>
                    <div className="font-bold text-emerald-800 dark:text-emerald-400">6. Direct NEFT Credit</div>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: QUICK 2-STEP BASIC KYC OR FULL STEP 2 IDENTITY & ADDRESS */}
            {step === 2 && applyMode === 'quick' && (
              <div className="space-y-4 text-xs">
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong className="font-extrabold block text-xs">
                      {t('⚡ Quick 30-Second Application', '⚡ 30 सेकंड आसान लोन आवेदन')}
                    </strong>
                    <span className="text-[11px] opacity-90">
                      {t(
                        'Just enter your basic 4 details below & submit. Our officer will review your file and you can upload Aadhaar/PAN anytime.',
                        'बस नीचे अपनी 4 बेसिक जानकारी भरें और सबमिट करें — दस्तावेज़ आप बाद में WhatsApp या पोर्टल से अपलोड कर सकते हैं।'
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setApplyMode('full')}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-400 text-emerald-800 dark:text-emerald-300 font-bold text-[10px] shrink-0"
                  >
                    {t('Switch to 5-Step Full KYC →', 'पूरा 5-स्टेप KYC भरें →')}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      {t('Full Legal Name (as per PAN) *', 'पूरा नाम (PAN कार्ड के अनुसार) *')}
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Rahul Sharma"
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      {t('Mobile Number (10 Digits) *', 'मोबाइल नंबर (10 अंक) *')}
                    </label>
                    <input
                      type="tel"
                      maxLength={10}
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="9876543210"
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-base sm:text-sm text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      {t('PAN Card Number *', 'पैन कार्ड नंबर (PAN) *')}
                    </label>
                    <input
                      type="text"
                      maxLength={10}
                      value={panNumber}
                      onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                      placeholder="ABCPS8912K"
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-base sm:text-sm text-slate-900 dark:text-white uppercase"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      {t('City / Town *', 'शहर / कस्बा (City) *')}
                    </label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => {
                        setCityTouchedManually(true);
                        setCity(e.target.value);
                      }}
                      placeholder="e.g. Lucknow, Jaipur, Patna"
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      {t('PIN Code (Optional)', 'पिन कोड (वैकल्पिक)')}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="e.g. 226001"
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-base sm:text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      {t('Monthly Income (₹)', 'मासिक आय (₹)')}
                    </label>
                    <input
                      type="number"
                      value={monthlyIncome}
                      onChange={(e) => setMonthlyIncome(Number(e.target.value))}
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-base sm:text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      {t('Email (Optional)', 'ईमेल (वैकल्पिक)')}
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {/* Live GPS Location Check (shown cleanly inside Loan Apply only) */}
                <div
                  className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                    applyGpsCoords
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                      : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MapPin
                      className={`w-4 h-4 shrink-0 ${
                        applyGpsCoords ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <strong className="text-slate-900 dark:text-white font-bold block truncate">
                        {applyGpsCoords
                          ? t('Live GPS Location Verified ✓', 'लाइव GPS लोकेशन सत्यापित ✓')
                          : t('Allow Live GPS Location', 'लाइव GPS लोकेशन Allow करें')}
                      </strong>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                        {applyGpsCoords
                          ? applyGpsCoords.city
                          : applyGpsNotice ||
                            t(
                              'Confirms your city for fast loan verification',
                              'तेज लोन सत्यापन के लिए आपके शहर की पुष्टि करता है'
                            )}
                      </span>
                    </div>
                  </div>
                  {!applyGpsCoords && (
                    <button
                      type="button"
                      disabled={applyGpsBusy}
                      onClick={() => void requestApplyGpsPermission(false)}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 font-extrabold text-[11px] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {applyGpsBusy ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <MapPin className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {applyGpsBusy
                          ? t('Locating...', 'जांच जारी...')
                          : t('Allow GPS', 'लोकेशन दें')}
                      </span>
                    </button>
                  )}
                </div>

                <label className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-xl flex items-start gap-2.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                  <input
                    type="checkbox"
                    checked={noSpamConsent}
                    onChange={(e) => setNoSpamConsent(e.target.checked)}
                    className="w-4 h-4 mt-0.5 text-slate-900 rounded shrink-0"
                  />
                  <span>
                    <strong className="text-slate-900 dark:text-white inline-flex items-center gap-1">
                      <Lock className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                      {t('Zero-Agent-Fee Protection Consent:', '₹0 एजेंट शुल्क सुरक्षा सहमति:')}
                    </strong>{' '}
                    {t(
                      'Submit my request to Udaan Finance Credit Desk. I understand there is zero upfront cash charge and I can upload Aadhaar/PAN via my tracking link.',
                      'मेरा आवेदन Udaan Finance Credit Desk को भेजें। मैं समझता हूँ कि दस्तावेज़ बाद में लिंक से अपलोड हो सकते हैं।'
                    )}
                  </span>
                </label>
              </div>
            )}

            {/* STEP 2: IDENTITY & ADDRESS PROFILE (FULL 5-STEP KYC) */}
            {step === 2 && applyMode === 'full' && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      Full Legal Name (as per PAN) *
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Full legal name as per PAN Card"
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      Mobile Number (Aadhaar Linked) *
                    </label>
                    <input
                      type="tel"
                      maxLength={10}
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="10-digit mobile number"
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-base sm:text-sm text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">Email Address *</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">Date of Birth *</label>
                    <input
                      type="date"
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">PAN Card Number *</label>
                    <input
                      type="text"
                      maxLength={10}
                      value={panNumber}
                      onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                      placeholder="ABCPS8912K"
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-base sm:text-sm text-slate-900 dark:text-white uppercase"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      Aadhaar (Last 4 Digits) *
                    </label>
                    <input
                      type="text"
                      maxLength={4}
                      value={aadhaarLast4}
                      onChange={(e) =>
                        setAadhaarLast4(e.target.value.replace(/\D/g, '').slice(0, 4))
                      }
                      placeholder="7721"
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-base sm:text-sm text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                </div>

                {/* PIN Code + City + State + Area Verification Block */}
                <div className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>{t('Address Verification (PIN Code, City & Area) *', 'पता सत्यापन (पिन कोड, शहर और क्षेत्र) *')}</span>
                    </span>
                    {isAddressPinVerified && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-bold text-[10px]">
                        India Post Verified ✓
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                        PIN Code (6 Digits) *
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={pincode}
                        onChange={(e) =>
                          setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))
                        }
                        placeholder="e.g. 302017 / 411057"
                        className="w-full min-h-[44px] p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-base sm:text-sm text-slate-900 dark:text-white"
                        required
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                        City / District *
                      </label>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => {
                          setCityTouchedManually(true);
                          setCity(e.target.value);
                        }}
                        placeholder="Enter your city (e.g. Jaipur, Pune)"
                        className="w-full min-h-[44px] p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                        required
                      />
                    </div>
                  </div>

                  {pincodeLoading && (
                    <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300 flex items-center gap-2 text-[11px] font-semibold">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>Checking India Post PIN directory for State, City &amp; Area...</span>
                    </div>
                  )}

                  {pincodeError && !pincodeLoading && (
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 flex items-start gap-2 text-[11px] font-semibold">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{pincodeError}</span>
                    </div>
                  )}

                  {pincodeData?.valid && !pincodeLoading && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                            State (Auto-Detected)
                          </label>
                          <input
                            type="text"
                            value={state}
                            readOnly
                            className="w-full min-h-[44px] p-2.5 bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700 rounded-xl font-semibold text-base sm:text-sm text-emerald-950 dark:text-emerald-200 cursor-default"
                          />
                        </div>
                        <div>
                          <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                            Area / Locality (Select from PIN) *
                          </label>
                          <select
                            value={area}
                            onChange={(e) => setArea(e.target.value)}
                            className="w-full min-h-[44px] p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-semibold text-base sm:text-sm text-slate-900 dark:text-white"
                            required
                          >
                            {(pincodeData.areas && pincodeData.areas.length > 0
                              ? pincodeData.areas
                              : [
                                  {
                                    name: pincodeData.block || pincodeData.city || 'Main Area',
                                    branchType: 'Post Office',
                                    deliveryStatus: 'Delivery',
                                    district: pincodeData.district || '',
                                    block: pincodeData.block || '',
                                    division: pincodeData.division || '',
                                    state: pincodeData.state || '',
                                  },
                                ]
                            ).map((opt) => (
                              <option key={opt.name} value={opt.name}>
                                {opt.name} ({opt.district || pincodeData.city})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {cityPinCheck && !cityPinCheck.matched ? (
                        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold">
                          <span className="flex items-start gap-1.5">
                            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            <span>
                              {cityPinCheck.reason ||
                                `Entered city doesn't match PIN ${pincode} (${pincodeData.city}, ${pincodeData.state}).`}
                            </span>
                          </span>
                          {pincodeData.city && (
                            <button
                              type="button"
                              onClick={() => {
                                setCity(pincodeData.city || pincodeData.district || '');
                                setCityTouchedManually(false);
                                setValidationError(null);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] shrink-0"
                            >
                              Use {pincodeData.city} ✓
                            </button>
                          )}
                        </div>
                      ) : isAddressPinVerified ? (
                        <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 flex items-center gap-2 text-[11px] font-bold">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>
                            Verified Address: {area}, {city}, {state} - {pincode}
                          </span>
                        </div>
                      ) : null}
                    </>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">Gender</label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value as any)}
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">Residence</label>
                    <select
                      value={residenceType}
                      onChange={(e) => setResidenceType(e.target.value as any)}
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                    >
                      <option value="Owned">Owned</option>
                      <option value="Rented">Rented</option>
                      <option value="Company Provided">Company Provided</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: LIVE CAMERA FACE SELFIE PHOTO CAPTURE */}
            {step === 3 && (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-2xl bg-gradient-to-br from-[#FFFDF7] via-[#FEF6DA] to-[#FDE68A]/70 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 text-slate-900 dark:text-white space-y-4 border border-amber-300 dark:border-amber-400/30">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-mono uppercase tracking-wider text-amber-800 dark:text-amber-400 font-bold block">
                        {showRbi
                          ? 'RBI Digital Lending Video / Selfie KYC'
                          : 'Digital Lending Video / Selfie KYC'}
                      </span>
                      <h3 className="text-base font-black text-slate-950 dark:text-white mt-0.5">
                        {t('Live Face Selfie Capture', 'लाइव कैमरा फेस सेल्फी फोटो कैप्चर')}
                      </h3>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                        Look straight into the front camera in good light so our underwriter can match your face with your PAN photo.
                      </p>
                    </div>
                    {selfieVerifyRef && (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-400/50 text-emerald-900 dark:text-emerald-300 font-bold text-[10px] shrink-0">
                        Liveness OK ✓
                      </span>
                    )}
                  </div>

                  {/* Camera Preview / Captured Selfie Frame */}
                  <div className="relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-800 aspect-[4/3] max-h-[260px] mx-auto flex items-center justify-center">
                    {selfiePreviewUrl ? (
                      <img
                        src={selfiePreviewUrl}
                        alt="Captured KYC Selfie"
                        className="w-full h-full object-cover"
                      />
                    ) : cameraActive ? (
                      <>
                        <video
                          ref={videoRef}
                          playsInline
                          muted
                          autoPlay
                          className="w-full h-full object-cover -scale-x-100"
                        />
                        {/* Face Oval Alignment Ring */}
                        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                          <div className="w-40 h-52 rounded-full border-2 border-dashed border-amber-400/80 shadow-[0_0_0_9999px_rgba(2,6,23,0.35)]" />
                        </div>
                      </>
                    ) : (
                      <div className="text-center p-6 space-y-2">
                        <div className="w-14 h-14 rounded-full bg-slate-800 border border-amber-400/40 text-amber-400 flex items-center justify-center mx-auto">
                          <Camera className="w-7 h-7" />
                        </div>
                        <p className="text-slate-300 font-semibold">
                          Tap &ldquo;Start Live Camera&rdquo; below to take your selfie
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Zero video stored — only an encrypted KYC photo snapshot is verified.
                        </p>
                      </div>
                    )}
                  </div>

                  <canvas ref={canvasRef} className="hidden" />

                  {cameraError && (
                    <div className="p-2.5 rounded-xl bg-amber-950/80 border border-amber-500/40 text-amber-200 text-[11px]">
                      {cameraError}
                    </div>
                  )}

                  {selfieVerifyRef && (
                    <div className="p-2.5 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-emerald-200 flex items-center justify-between gap-2 text-[11px]">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <UserCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>Selfie Captured ({selfieSizeLabel})</span>
                      </span>
                      <span className="font-mono text-emerald-300">{selfieVerifyRef}</span>
                    </div>
                  )}

                  {/* Camera Controls — hidden automatically when Selfie is already uploaded & auto-attached */}
                  {selfiePreviewUrl && (selfieVerifyRef === 'VERIFIED-KYC' || selfieVerifyRef === 'PRE-UPLOADED') ? (
                    <div className="p-3 rounded-xl bg-emerald-950/80 border border-emerald-500/50 text-emerald-200 flex items-center gap-2.5 text-xs font-bold">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                      <span>
                        {t(
                          'Selfie already uploaded in your KYC vault & auto-attached — no need to capture again.',
                          'आपकी सेल्फी पहले से सेव है और इस आवेदन में अपने आप जुड़ गई है।'
                        )}
                      </span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {!cameraActive ? (
                        <button
                          type="button"
                          onClick={() => void handleStartLiveCamera()}
                          className="min-h-[46px] px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-xl flex items-center justify-center gap-2"
                        >
                          <Camera className="w-4 h-4" />
                          <span>
                            {selfiePreviewUrl
                              ? t('Retake Live Camera Selfie', 'दोबारा लाइव सेल्फी लें')
                              : t('Start Live Camera', 'लाइव कैमरा चालू करें')}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={selfieBusy}
                          onClick={() => void handleCaptureSelfieSnapshot()}
                          className="min-h-[46px] px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-xl flex items-center justify-center gap-2"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{selfieBusy ? 'Verifying Face...' : t('Capture Face Photo', 'फोटो कैप्चर करें')}</span>
                        </button>
                      )}

                      <label className="relative overflow-hidden min-h-[46px] px-4 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer">
                        <UploadCloud className="w-4 h-4 text-amber-400" />
                        <span>{t('Upload / Choose Photo', 'गैलरी / फोटो चुनें')}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handleSelfieFileFallback(e)}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* STEP 4: DISBURSAL BANK ACCOUNT (WHERE LOAN CREDITS) */}
            {step === 4 && (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Landmark className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-emerald-950 dark:text-emerald-200">
                      {t(
                        'Add Your Disbursal Bank Account (Loan Credit A/C)',
                        'अपना बैंक खाता जोड़ें (जिसमें आपको लोन का पैसा चाहिए)'
                      )}
                    </h3>
                    <p className="text-[11px] text-emerald-900 dark:text-emerald-300 leading-relaxed mt-0.5">
                      Post approval &amp; KFS e-Sign, your sanctioned loan money is credited directly via NEFT/IMPS to this verified bank account. Account must belong to <strong>{fullName || 'you'}</strong>.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      Bank Account Number *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={18}
                      value={bankAccountNumber}
                      onChange={(e) => {
                        setBankAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 18));
                        setPennyDropVerified(false);
                      }}
                      placeholder="Enter 9–18 digit Account Number"
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-base sm:text-sm text-slate-900 dark:text-white"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      Re-enter Account Number *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={18}
                      value={confirmBankAccountNumber}
                      onChange={(e) => {
                        setConfirmBankAccountNumber(
                          e.target.value.replace(/\D/g, '').slice(0, 18)
                        );
                        setPennyDropVerified(false);
                      }}
                      placeholder="Confirm Account Number"
                      className={`w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl font-mono font-bold text-base sm:text-sm text-slate-900 dark:text-white ${
                        confirmBankAccountNumber &&
                        bankAccountNumber === confirmBankAccountNumber
                          ? 'border-emerald-500'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      11-Digit IFSC Code *
                    </label>
                    <input
                      type="text"
                      maxLength={11}
                      value={ifscCode}
                      onChange={(e) => handleIfscChange(e.target.value)}
                      placeholder="HDFC0001024"
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold uppercase text-base sm:text-sm text-slate-900 dark:text-white"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">Bank Name</label>
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g. HDFC Bank"
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-semibold text-base sm:text-sm text-slate-900 dark:text-white"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">Account Type</label>
                    <select
                      value={bankAccountType}
                      onChange={(e) => setBankAccountType(e.target.value as any)}
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-semibold text-base sm:text-sm text-slate-900 dark:text-white"
                    >
                      <option value="Savings Account">Savings Account</option>
                      <option value="Salary Account">Salary Account</option>
                      <option value="Current Account">Current Account</option>
                    </select>
                  </div>
                </div>

                {/* Live 1-Tap ₹1 IMPS Penny-Drop Verification Card */}
                <div className="p-4 rounded-2xl bg-gradient-to-r from-[#FFFDF7] via-[#FEF3C7] to-[#FDE68A]/80 dark:from-slate-900 dark:to-slate-950 text-slate-900 dark:text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-amber-300 dark:border-amber-400/30">
                  <div className="space-y-0.5">
                    <strong className="text-sm font-extrabold text-slate-950 dark:text-white block">
                      {pennyDropVerified
                        ? 'Bank Account Verified via ₹1 IMPS ✓'
                        : 'Instant ₹1 IMPS Penny-Drop Check (Recommended)'}
                    </strong>
                    <span className="text-[11px] text-slate-700 dark:text-slate-300 block">
                      {pennyDropStatusText ||
                        'Confirms account holder name match & active NEFT routing before sanction.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={pennyDropBusy}
                    onClick={() => void handleRunPennyDropInIntake()}
                    className={`min-h-[44px] px-4 py-2 rounded-xl font-black text-xs shrink-0 flex items-center justify-center gap-1.5 ${
                      pennyDropVerified
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                    }`}
                  >
                    {pennyDropBusy ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-4 h-4" />
                    )}
                    <span>
                      {pennyDropBusy
                        ? 'Verifying IFSC...'
                        : pennyDropVerified
                        ? 'Re-Verify A/C'
                        : 'Verify Bank Now'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* STEP 5: INCOME, PARTNER MATCH, DOCUMENTS & KFS SUBMIT */}
            {step === 5 && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">Employment Type</label>
                    <select
                      value={employmentType}
                      onChange={(e) => setEmploymentType(e.target.value as any)}
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                    >
                      <option value="Salaried">Salaried (Corporate / Govt)</option>
                      <option value="Self Employed Professional">
                        Self Employed (Doctor, CA, Architect)
                      </option>
                      <option value="Business Owner / MSME">
                        Business Owner / Trader / MSME
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      Company / Business Name
                    </label>
                    <input
                      type="text"
                      value={employerName}
                      onChange={(e) => setEmployerName(e.target.value)}
                      placeholder="e.g. Tata Consultancy Services / Enterprise"
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">
                      Monthly Income (₹)
                    </label>
                    <input
                      type="number"
                      value={monthlyIncome}
                      onChange={(e) => setMonthlyIncome(Number(e.target.value))}
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-base sm:text-sm text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">Active EMIs (₹)</label>
                    <input
                      type="number"
                      value={existingEmis}
                      onChange={(e) => setExistingEmis(Number(e.target.value))}
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-base sm:text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-bold block mb-1">Est. CIBIL</label>
                    <input
                      type="number"
                      min={300}
                      max={900}
                      value={cibilScore}
                      onChange={(e) => setCibilScore(Number(e.target.value))}
                      className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-base sm:text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {/* Preferred Partner with Live Approval Match % */}
                {showPartners && (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label className="text-slate-700 dark:text-slate-300 font-bold">
                        Choose Lending Partner Desk
                      </label>
                      <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        CIBIL-Aware Approval Match
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[188px] overflow-y-auto pr-1">
                      {[
                        { id: 'Best Match', name: 'Agency Best Match (Recommended)' },
                        { id: 'Aditya Birla Capital', name: 'Aditya Birla Capital' },
                        { id: 'Axis Bank', name: 'Axis Bank' },
                        { id: 'Bajaj Finserv', name: 'Bajaj Finserv' },
                        { id: 'Piramal Finance', name: 'Piramal Finance' },
                        { id: 'Muthoot Finance', name: 'Muthoot Finance (500+ CIBIL)' },
                        { id: 'Si Creva Capital', name: 'Si Creva Capital NBFC' },
                        { id: 'Home Credit', name: 'Home Credit (500+ CIBIL)' },
                        { id: 'TVS Credit', name: 'TVS Credit' },
                      ].map((p) => {
                        const info = LENDING_PARTNERS.find((lp) => lp.name === p.id);
                        let matchPct = 94;
                        if (info) {
                          const cibilGap = cibilScore - info.minCibil;
                          const foirRatio = monthlyIncome > 0 ? existingEmis / monthlyIncome : 0.4;
                          const productOk = info.keyProducts.includes(loanType);
                          let score = 74;
                          if (cibilGap >= 40) score += 16;
                          else if (cibilGap >= 0) score += 10;
                          else if (cibilGap >= -40) score -= 12;
                          else score -= 24;
                          if (productOk) score += 4;
                          if (foirRatio <= 0.35) score += 3;
                          else if (foirRatio > 0.55) score -= 8;
                          matchPct = Math.max(48, Math.min(96, score));
                        }
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setPreferredPartner(p.id as any)}
                            className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 ${
                              preferredPartner === p.id
                                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 text-slate-900 dark:text-amber-200 font-bold'
                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="truncate block">{p.name}</span>
                              <span
                                className={`text-[10px] font-mono font-bold block ${
                                  matchPct >= 82
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : matchPct >= 68
                                    ? 'text-amber-700 dark:text-amber-300'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {p.id === 'Best Match'
                                  ? '95% Optimal CIBIL Routing'
                                  : `${matchPct}% Match · Min ${info?.minCibil || 500}+`}
                              </span>
                            </div>
                            {p.id !== 'Best Match' && (
                              <div className="shrink-0 scale-75 origin-right dark:bg-white dark:p-0.5 dark:rounded">
                                <PartnerLogo partner={p.id} size="sm" variant="icon" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Summary Badges: Selfie + Bank A/C Ready */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2.5">
                    {selfiePreviewUrl ? (
                      <img
                        src={selfiePreviewUrl}
                        alt="Selfie"
                        className="w-9 h-9 rounded-full object-cover border border-emerald-500 shrink-0"
                      />
                    ) : (
                      <Camera className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <strong className="text-emerald-950 dark:text-emerald-200 block truncate">
                        Live Face Selfie KYC Ready ✓
                      </strong>
                      <span className="text-[10px] font-mono text-emerald-800 dark:text-emerald-300 block truncate">
                        {selfieVerifyRef || selfieFileName}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2.5">
                    <Landmark className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <strong className="text-emerald-950 dark:text-emerald-200 block truncate">
                        Disbursal A/C: {bankName} (**{bankAccountNumber.slice(-4)})
                      </strong>
                      <span className="text-[10px] font-mono text-emerald-800 dark:text-emerald-300 block truncate">
                        IFSC {ifscCode} · {pennyDropVerified ? 'IMPS Verified ✓' : 'Linked'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Quick Document File Attach / Replace */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-700 dark:text-slate-300 block">
                      {t(
                        'Attach KYC & Financial PDFs / Photos (or upload later in Profile)',
                        'KYC व बैंक दस्तावेज़ अपलोड करें (या बाद में प्रोफाइल से जोड़ें)'
                      )}
                    </span>
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
                      {Object.values(docAttachments).filter((d) => d.userUploaded).length}/5 Uploaded
                    </span>
                  </div>

                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    {t(
                      'Tap any card below to upload. Phone tip: Select a Gallery photo or PDF under 15 MB — auto-compressed so upload never fails.',
                      'नीचे हर दस्तावेज़ के सामने बटन दबाएं। फोन टिप: Gallery से साफ फोटो या PDF चुनें — फोटो अपने आप compress होकर तुरंत अपलोड होगी।'
                    )}
                  </p>

                  {docUploadNotice && (
                    <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 text-[11px] font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="break-words">{docUploadNotice}</span>
                    </div>
                  )}

                  {[
                    {
                      key: 'pan',
                      label: t('1. PAN Card Copy', '1. पैन कार्ड (PAN Card)'),
                      hint: t(
                        'Clear photo of PAN Card front side (पैन कार्ड के आगे की साफ़ फ़ोटो)',
                        'पैन कार्ड के आगे की साफ़ फ़ोटो चुनें'
                      ),
                    },
                    {
                      key: 'aadhaarFront',
                      label: t('2. Aadhaar Card — Front Side', '2. आधार कार्ड — आगे की फ़ोटो (Front)'),
                      hint: t(
                        'Front side with Photo & Name (नाम व फ़ोटो वाला आगे का हिस्सा)',
                        'नाम व फ़ोटो वाला आधार का आगे का हिस्सा चुनें'
                      ),
                    },
                    {
                      key: 'aadhaarBack',
                      label: t('3. Aadhaar Card — Back Side', '3. आधार कार्ड — पीछे की फ़ोटो (Back)'),
                      hint: t(
                        'Back side with Address & QR Code (पता व QR कोड वाला पीछे का हिस्सा)',
                        'पता व QR कोड वाला आधार का पीछे का हिस्सा चुनें'
                      ),
                    },
                    {
                      key: 'income',
                      label: t('4. Salary Slips / ITR / Business Proof', '4. सैलरी स्लिप / ITR प्रमाण'),
                      hint: t(
                        'Last 3 months salary slip or ITR PDF/photo (पिछले 3 माह की सैलरी स्लिप या ITR)',
                        'पिछले 3 माह की सैलरी स्लिप या ITR PDF/फ़ोटो चुनें'
                      ),
                    },
                    {
                      key: 'bankStmt',
                      label: t('5. 6 Months Bank Statement PDF / Passbook', '5. बैंक स्टेटमेंट (6 माह PDF / पासबुक)'),
                      hint: t(
                        '6 months salary/primary bank PDF or passbook photo (6 माह का बैंक स्टेटमेंट या पासबुक)',
                        '6 माह का बैंक स्टेटमेंट PDF या पासबुक की साफ़ फ़ोटो चुनें'
                      ),
                    },
                  ].map((item) => {
                    const meta = docAttachments[item.key] || {
                      fileName: 'No file selected yet',
                      fileSize: 'PDF / JPG / PNG',
                      attached: false,
                      userUploaded: false,
                    };
                    const isDone = Boolean(meta.userUploaded);
                    const isBusy = uploadingDocKey === item.key;
                    const isImgPreview = Boolean(
                      meta.fileDataUrl && meta.fileDataUrl.startsWith('data:image/')
                    );
                    return (
                      <div
                        key={item.key}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2.5 transition-colors ${
                          isDone
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                            : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isImgPreview ? (
                            <img
                              src={meta.fileDataUrl}
                              alt={item.label}
                              className="w-10 h-10 rounded-lg object-cover border border-emerald-300 dark:border-emerald-700 shrink-0"
                            />
                          ) : isDone ? (
                            <div className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 flex items-center justify-center shrink-0">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            </div>
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-slate-200/70 dark:bg-slate-700/70 flex items-center justify-center shrink-0">
                              <FileText className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <span className="font-bold text-slate-900 dark:text-white block truncate text-xs">
                              {item.label}
                            </span>
                            <span className="text-[10px] text-slate-600 dark:text-slate-300 block truncate">
                              {item.hint}
                            </span>
                            <span
                              className={`text-[10px] font-mono block truncate mt-0.5 ${
                                isDone
                                  ? 'text-emerald-800 dark:text-emerald-300 font-bold'
                                  : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              {isBusy
                                ? 'Compressing & saving...'
                                : isDone
                                ? `Uploaded ✓ · ${meta.fileName} (${meta.fileSize})`
                                : `${meta.fileName} · ${meta.fileSize}`}
                            </span>
                          </div>
                        </div>
                        {isDone ? (
                          <span className="min-h-[34px] px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>{t('Auto-Attached ✓', 'अपने आप जुड़ा ✓')}</span>
                          </span>
                        ) : (
                          <label
                            className={`relative overflow-hidden min-h-[38px] px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 shrink-0 border transition-colors ${
                              isBusy
                                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 cursor-wait'
                                : 'bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 border-slate-900 dark:border-amber-400 cursor-pointer'
                            }`}
                          >
                            {isBusy ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                            ) : (
                              <UploadCloud className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{isBusy ? t('Wait...', 'रुकें...') : t('Upload', 'अपलोड करें')}</span>
                            <input
                              type="file"
                              disabled={isBusy}
                              accept={
                                item.key === 'bankStmt'
                                  ? 'application/pdf,.pdf,image/*,.jpg,.jpeg,.png,.webp,.csv,.xls,.xlsx'
                                  : 'application/pdf,image/*,.pdf,.jpg,.jpeg,.png,.webp'
                              }
                              onChange={(e) => handleAttachDocFile(item.key, e)}
                              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                            />
                          </label>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Live GPS Location Check (shown cleanly inside Loan Apply only) */}
                <div
                  className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                    applyGpsCoords
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                      : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MapPin
                      className={`w-4 h-4 shrink-0 ${
                        applyGpsCoords ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <strong className="text-slate-900 dark:text-white font-bold block truncate">
                        {applyGpsCoords
                          ? t('Live GPS Location Verified ✓', 'लाइव GPS लोकेशन सत्यापित ✓')
                          : t('Allow Live GPS Location', 'लाइव GPS लोकेशन Allow करें')}
                      </strong>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                        {applyGpsCoords
                          ? applyGpsCoords.city
                          : applyGpsNotice ||
                            t(
                              'Confirms your city for fast loan verification',
                              'तेज लोन सत्यापन के लिए आपके शहर की पुष्टि करता है'
                            )}
                      </span>
                    </div>
                  </div>
                  {!applyGpsCoords && (
                    <button
                      type="button"
                      disabled={applyGpsBusy}
                      onClick={() => void requestApplyGpsPermission(false)}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 font-extrabold text-[11px] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {applyGpsBusy ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <MapPin className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {applyGpsBusy
                          ? t('Locating...', 'जांच जारी...')
                          : t('Allow GPS', 'लोकेशन दें')}
                      </span>
                    </button>
                  )}
                </div>

                <label className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-xl flex items-start gap-2.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                  <input
                    type="checkbox"
                    checked={noSpamConsent}
                    onChange={(e) => setNoSpamConsent(e.target.checked)}
                    className="w-4 h-4 mt-0.5 text-slate-900 rounded shrink-0"
                  />
                  <span>
                    <strong className="text-slate-900 dark:text-white inline-flex items-center gap-1">
                      <Lock className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                      Single-Lender CIBIL Protection Consent:
                    </strong>{' '}
                    Submit my dossier exclusively to{' '}
                    <strong>
                      {!showPartners || preferredPartner === 'Best Match'
                        ? 'Udaan Finance Underwriting Desk'
                        : preferredPartner}
                    </strong>{' '}
                    and authorize disbursal into A/C **{bankAccountNumber.slice(-4)} ({ifscCode}). Zero unofficial agent fee.
                  </span>
                </label>
              </div>
            )}

            {validationError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-xl text-xs font-semibold">
                {validationError}
              </div>
            )}
          </div>

          {/* Modal Sticky Footer */}
          <div className="px-5 sm:px-6 py-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 pb-safe">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setValidationError(null);
                  setStep((s) => Math.max(1, s - 1));
                }}
                className="min-h-[46px] px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleExplicitClose}
                className="min-h-[46px] px-4 py-2 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white text-xs font-semibold"
              >
                Cancel
              </button>
            )}

            {step < (applyMode === 'quick' ? 2 : 5) ? (
              <button
                type="button"
                onClick={handleNextStep}
                className="min-h-[46px] px-5 py-2.5 bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-400 hover:from-amber-400 hover:to-yellow-500 text-slate-950 rounded-xl text-xs font-black flex items-center gap-1.5 transition-colors border border-amber-400 shadow-xs"
              >
                <span>{t('Continue', 'आगे बढ़ें')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting || isPausedByAdmin || isSuspendedClient}
                className="min-h-[46px] px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white rounded-xl text-xs font-black flex items-center gap-2 shadow-sm transition-colors"
              >
                <span>
                  {submitting
                    ? t('Submitting...', 'सबमिट हो रहा है...')
                    : applyMode === 'quick'
                    ? t('Submit Quick Loan Request ✓', 'त्वरित लोन आवेदन सबमिट करें ✓')
                    : t('Submit Loan Application', 'लोन आवेदन सबमिट करें')}
                </span>
                <Check className="w-4 h-4" />
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
