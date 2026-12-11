import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  addClientNotification,
  buildPremiumBankingEmailHtml,
  buildWelcomeNotificationForClient,
  ensureClientSyncedToServer,
  findClientByPhoneOrEmail,
  formatFormalEmailText,
  getAppConfig,
  getApplications,
  getLastClientHint,
  getRegisteredClients,
  getShowLendingPartners,
  getWebsiteConfig,
  isStandaloneAppContext,
  mergeCloudApplications,
  mergeCloudClients,
  mergeCloudGrievances,
  mergeCloudNotifications,
  registerClient,
  setActiveClientSession,
  setActiveCustomerId,
} from '../../utils/storage';
import { markPortalBiometricUnlocked } from '../../utils/biometricAuth';
import { deriveUniqueQrToken, generateUniqueClientId } from '../../utils/hdDocumentGenerator';
import { recordClientSecurityEvent } from '../../utils/fraudTelemetry';
import { isZeroProcessingFeeActive, shouldShowRbi } from '../../utils/presentationFilter';
import {
  checkClientAccessStatusApi,
  fetchClientPortalStateApi,
  lookupClientAccountApi,
  sendAuthOtpApi,
  sendTransactionalEmailApi,
  verifyAuthOtpApi,
  VerifyAuthOtpResponse,
} from '../../utils/webhookClient';
import {
  ClientNotification,
  GrievanceTicket,
  LoanApplication,
  RegisteredClient,
} from '../../types/loan';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Lock,
  Mail,
  RefreshCw,
  UserCheck,
  X,
} from 'lucide-react';
import { UdaanBlueLogo } from '../common/UdaanBlueLogo';
import { AnimatedOtpBoxes } from './AnimatedOtpBoxes';
import udaanLoginHeroNavy from '../../assets/images/udaan_login_hero_navy_1796909144206.jpg';
import udaanLoginHeroChampagne from '../../assets/images/udaan_login_hero_champagne_1796909151540.jpg';

interface ClientLoginModalProps {
  isOpen: boolean;
  initialMode?: 'login' | 'register';
  sessionNotice?: string | null;
  defaultLoginIdentifier?: string;
  onClose: () => void;
  onLoginSuccess: (client: RegisteredClient, linkedAppId?: string) => void;
  onTrackStatusWithoutLogin?: () => void;
}

const HERO_ARTWORK_SLIDES = [
  {
    src: udaanLoginHeroNavy,
    alt: 'Udaan Finance digital credit and financial freedom tabletop illustration',
  },
  {
    src: udaanLoginHeroChampagne,
    alt: 'Udaan Finance business and personal loan onboarding tabletop scene',
  },
];

function parseLoginIdentifier(input: string): {
  isEmail: boolean;
  cleanEmail?: string;
  cleanPhone?: string;
} | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lower)) {
    return { isEmail: true, cleanEmail: lower };
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10 || (digits.length === 12 && digits.startsWith('91'))) {
    return { isEmail: false, cleanPhone: digits.slice(-10) };
  }
  return null;
}

function splitPanFullName(rawFullName: string): { firstName: string; lastName: string } {
  const parts = rawFullName
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean);
  if (parts.length === 0) {
    return { firstName: 'Valued', lastName: 'Client' };
  }
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

const PoweredByCreditBureaus: React.FC = () => (
  <div
    aria-label="Credit bureau verification powered by TransUnion CIBIL and Experian"
    className="flex flex-wrap items-center justify-center gap-4 sm:gap-5 py-1.5 select-none"
  >
    {/* TransUnion CIBIL Mark */}
    <div className="flex flex-col items-start leading-none">
      <span className="text-[9.5px] font-medium text-slate-500 dark:text-slate-400 tracking-tight mb-0.5">
        Powered by
      </span>
      <div className="flex items-center gap-1">
        <span className="text-[17px] sm:text-[18px] font-extrabold tracking-tight text-[#009CDE] dark:text-[#38BDF8] leading-none">
          CIBIL
        </span>
      </div>
      <span className="text-[8.5px] font-semibold text-[#0077B6] dark:text-sky-300/90 tracking-tight mt-0.5">
        Part of TransUnion
      </span>
    </div>

    <span aria-hidden="true" className="h-7 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />

    {/* Experian Mark */}
    <div className="flex items-center gap-1.5">
      <svg
        viewBox="0 0 28 28"
        className="w-6 h-6 shrink-0"
        fill="none"
        aria-hidden="true"
      >
        <rect x="3" y="4" width="4.5" height="4.5" rx="1.2" fill="#0EA5E9" />
        <rect x="9.5" y="2" width="4.5" height="4.5" rx="1.2" fill="#2563EB" />
        <rect x="2" y="10.5" width="5" height="5" rx="1.2" fill="#1D4ED8" />
        <rect x="9.5" y="9.5" width="4.5" height="4.5" rx="1.2" fill="#7C3AED" />
        <rect x="4" y="17.5" width="4.5" height="4.5" rx="1.2" fill="#C026D3" />
        <rect x="10.5" y="16" width="4.5" height="4.5" rx="1.2" fill="#EC4899" />
      </svg>
      <span className="text-[17px] sm:text-[18px] font-bold tracking-tight text-[#1E3A8A] dark:text-slate-100 leading-none">
        experian<span className="text-[#0EA5E9]">.</span>
      </span>
    </div>
  </div>
);

export const ClientLoginModal: React.FC<ClientLoginModalProps> = ({
  isOpen,
  initialMode = 'register',
  sessionNotice = null,
  defaultLoginIdentifier = '',
  onClose,
  onLoginSuccess,
  onTrackStatusWithoutLogin,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const websiteCfg = getWebsiteConfig();
  const showRbi = shouldShowRbi(websiteCfg);
  const zeroFeeMode = isZeroProcessingFeeActive(websiteCfg);

  // Hero visual slide index
  const [heroIndex, setHeroIndex] = useState<number>(0);

  // Primary 3-Field Entry vs Returning Quick Sign-In
  const [quickLookupMode, setQuickLookupMode] = useState<boolean>(false);
  const [fullName, setFullName] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [loginIdentifier, setLoginIdentifier] = useState<string>('');
  const [consentAccepted, setConsentAccepted] = useState<boolean>(true);
  const [referredByCode, setReferredByCode] = useState<string>('');

  // Pending Email OTP Session
  const [otpStep, setOtpStep] = useState<boolean>(false);
  const [pendingPurpose, setPendingPurpose] = useState<'login' | 'register'>('register');
  const [targetEmail, setTargetEmail] = useState<string>('');
  const [targetPhone, setTargetPhone] = useState<string>('');
  const [maskedTargetLabel, setMaskedTargetLabel] = useState<string>('');
  const [resolvedViaMobileHint, setResolvedViaMobileHint] = useState<string | null>(null);
  const [otp, setOtp] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [otpDeliveryMsg, setOtpDeliveryMsg] = useState<string | null>(null);
  const [otpLiveDispatched, setOtpLiveDispatched] = useState<boolean>(false);
  const [resendSeconds, setResendSeconds] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [celebrationStage, setCelebrationStage] = useState<
    'none' | 'boxes_spin' | 'verified_circle'
  >('none');
  const [celebrationClientName, setCelebrationClientName] = useState<string>('');
  const celebrationTimersRef = useRef<number[]>([]);

  const clearCelebrationTimers = useCallback(() => {
    celebrationTimersRef.current.forEach((id) => window.clearTimeout(id));
    celebrationTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearCelebrationTimers();
    };
  }, [clearCelebrationTimers]);

  // Subtle crossfade between custom Udaan 3D illustrations
  useEffect(() => {
    if (!isOpen || prefersReducedMotion) return;
    const interval = window.setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % HERO_ARTWORK_SLIDES.length);
    }, 5500);
    return () => window.clearInterval(interval);
  }, [isOpen, prefersReducedMotion]);

  // Reset & initialize modal state on open
  useEffect(() => {
    if (!isOpen) {
      clearCelebrationTimers();
      return;
    }
    clearCelebrationTimers();
    const hint = getLastClientHint();
    const prefillId = defaultLoginIdentifier || hint?.email || hint?.phone || '';

    // Pre-fill gently without forcing quick-lookup wall unless returning user explicitly had session notice
    setQuickLookupMode(initialMode === 'login' && Boolean(prefillId) && Boolean(sessionNotice));
    if (prefillId) {
      setLoginIdentifier(prefillId);
      const parsed = parseLoginIdentifier(prefillId);
      if (parsed?.cleanEmail) setEmail(parsed.cleanEmail);
      if (parsed?.cleanPhone) setPhone(parsed.cleanPhone);
    }
    if (hint?.email && !email) setEmail(hint.email);
    if (hint?.phone && !phone) setPhone(hint.phone);

    setOtpStep(false);
    setOtp('');
    setBusy(false);
    setErrorMsg(null);
    setOtpDeliveryMsg(null);
    setOtpLiveDispatched(false);
    setResendSeconds(0);
    setTargetEmail('');
    setTargetPhone('');
    setMaskedTargetLabel('');
    setResolvedViaMobileHint(null);
    setConsentAccepted(true);
    setCelebrationStage('none');
    setCelebrationClientName('');

    try {
      const refParam = new URLSearchParams(window.location.search).get('ref');
      if (refParam) {
        setReferredByCode(refParam.trim().toUpperCase().slice(0, 40));
      }
    } catch {
      // ignore URL parse errors
    }
  }, [isOpen, initialMode, defaultLoginIdentifier, sessionNotice, clearCelebrationTimers]);

  // Countdown timer for Resend Email OTP
  useEffect(() => {
    if (!otpStep || resendSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setResendSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpStep, resendSeconds]);

  if (!isOpen) return null;

  const findLinkedAppId = (clientPhone: string, clientEmail: string): string | undefined => {
    const applications = getApplications();
    const cleanPhone = clientPhone.replace(/\D/g, '').slice(-10);
    const cleanEmail = clientEmail.trim().toLowerCase();
    const match = applications.find((a) => {
      const appPhone = (a.customer.mobile || '').replace(/\D/g, '').slice(-10);
      const appEmail = (a.customer.email || '').trim().toLowerCase();
      return (
        (cleanPhone.length === 10 && appPhone === cleanPhone) ||
        (Boolean(cleanEmail) && appEmail === cleanEmail)
      );
    });
    return match?.id;
  };

  const synthesizeClientFromApplications = (
    apps: LoanApplication[],
    lookupEmail?: string,
    lookupPhone?: string
  ): RegisteredClient | undefined => {
    const match = apps.find((a) => {
      const appPhone = (a.customer?.mobile || '').replace(/\D/g, '').slice(-10);
      const appEmail = (a.customer?.email || '').trim().toLowerCase();
      return (
        (Boolean(lookupEmail) && appEmail === lookupEmail) ||
        (Boolean(lookupPhone) && appPhone === lookupPhone)
      );
    });
    if (!match || !match.customer?.email) return undefined;
    const { firstName: firstPart, lastName: lastPart } = splitPanFullName(
      match.customer.fullName || 'Valued Client'
    );
    const sal = Number(match.financials?.monthlyInHandIncome) || 45000;
    const cid = generateUniqueClientId(getRegisteredClients().map((c) => c.id));
    const autoClient: RegisteredClient = {
      id: cid,
      firstName: firstPart,
      lastName: lastPart,
      email: match.customer.email.trim().toLowerCase(),
      phone: match.customer.mobile.replace(/\D/g, '').slice(-10),
      employmentType: match.financials?.employmentType || 'Salaried',
      monthlySalary: sal,
      city: match.customer.city || 'Mumbai',
      panNumber: match.customer.panNumber,
      createdAt: match.createdAt || new Date().toISOString(),
      kycStatus: 'Pending KYC',
      accountStatus: 'Active',
      preApprovedLimit: Math.min(1000000, Math.max(100000, Math.round((sal * 12) / 50000) * 50000)),
      preferredPartner:
        match.assignedPartner && match.assignedPartner !== 'Unassigned' && getShowLendingPartners()
          ? match.assignedPartner
          : getShowLendingPartners()
          ? 'Aditya Birla Capital'
          : 'Best Match',
      referralCode: `UF-${(firstPart.slice(0, 3).toUpperCase() || 'CLI')}${Math.floor(10 + Math.random() * 89)}`,
      referralEarnings: 0,
      verifiedReferralsCount: 0,
      adminNote: `Linked from Application ${match.id} · Returning client login enabled.`,
    };
    return registerClient(autoClient, { activateSession: false });
  };

  /* -------------------- STEP 1A: 3-FIELD SMART SUBMIT (AUTO LOGIN OR REGISTER -> EMAIL OTP) -------------------- */
  const handleThreeFieldSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);

    const cleanName = fullName.trim().replace(/\s+/g, ' ');
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      setErrorMsg('Please enter your Full Name as printed on your PAN card.');
      return;
    }
    if (cleanPhone.length !== 10) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid Email ID to receive your 6-digit OTP.');
      return;
    }
    if (!consentAccepted) {
      setErrorMsg('Please accept the Terms & Privacy Policy to receive your Email OTP.');
      return;
    }

    setBusy(true);
    try {
      const liveAccess = await checkClientAccessStatusApi({
        phone: cleanPhone,
        email: cleanEmail,
      });
      if (liveAccess?.blocked && (liveAccess.blockWebsite || liveAccess.blockLogin)) {
        setErrorMsg(
          liveAccess.reason ||
            'Access to Udaan Finance login & app has been blocked by Administrator.'
        );
        return;
      }

      let matchedClient =
        findClientByPhoneOrEmail(cleanEmail) || findClientByPhoneOrEmail(cleanPhone);
      if (!matchedClient) {
        matchedClient = synthesizeClientFromApplications(getApplications(), cleanEmail, cleanPhone);
      }

      const serverLookup = !matchedClient
        ? await lookupClientAccountApi({ email: cleanEmail, phone: cleanPhone })
        : null;

      if (serverLookup?.accessBlocked) {
        setErrorMsg(
          serverLookup.error ||
            'Access to Udaan Finance login & app has been blocked by Administrator.'
        );
        return;
      }

      if (
        matchedClient?.accountStatus === 'Suspended' ||
        serverLookup?.accountStatus === 'Suspended'
      ) {
        if (matchedClient) {
          void recordClientSecurityEvent({
            clientId: matchedClient.id,
            clientName: `${matchedClient.firstName} ${matchedClient.lastName}`.trim(),
            phone: matchedClient.phone,
            email: matchedClient.email,
            declaredCity: matchedClient.city,
            panNumber: matchedClient.panNumber,
            accountStatus: 'Suspended',
            eventType: 'BLOCKED_ATTEMPT',
          });
        }
        setErrorMsg(
          'Your account is currently suspended by Udaan Finance Fraud & Risk Desk. Contact GRO support.'
        );
        return;
      }

      const isExistingAccount = Boolean(matchedClient || (serverLookup && serverLookup.exists));
      const flowPurpose: 'login' | 'register' = isExistingAccount ? 'login' : 'register';
      const dispatchEmail =
        matchedClient?.email?.trim().toLowerCase() || cleanEmail;
      const dispatchPhone = matchedClient?.phone || cleanPhone;

      const res = await sendAuthOtpApi({
        channel: 'email',
        email: dispatchEmail,
        mobile: dispatchPhone,
        purpose: flowPurpose,
        applicantName: cleanName,
      });

      setPendingPurpose(flowPurpose);
      setTargetEmail(dispatchEmail);
      setTargetPhone(dispatchPhone);
      setMaskedTargetLabel(res.maskedTarget || dispatchEmail);
      setResolvedViaMobileHint(
        matchedClient && matchedClient.email.trim().toLowerCase() !== cleanEmail
          ? `Sent to your saved account email (${res.maskedTarget || matchedClient.email})`
          : null
      );
      setOtp('');
      setOtpDeliveryMsg(res.message);
      setOtpLiveDispatched(Boolean(res.liveDispatched));
      setOtpStep(true);
      setResendSeconds(30);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to send Email OTP right now. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  /* -------------------- STEP 1B: QUICK RETURNING SIGN-IN (1-FIELD EMAIL OR MOBILE -> EMAIL OTP) -------------------- */
  const handleQuickLookupSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);

    const parsed = parseLoginIdentifier(loginIdentifier);
    if (!parsed) {
      setErrorMsg('Please enter your registered Email ID or 10-digit Mobile Number.');
      return;
    }

    setBusy(true);
    try {
      const lookupKey = parsed.cleanEmail || parsed.cleanPhone || '';
      let matchedClient = findClientByPhoneOrEmail(lookupKey);
      if (!matchedClient) {
        matchedClient = synthesizeClientFromApplications(
          getApplications(),
          parsed.cleanEmail,
          parsed.cleanPhone
        );
      }

      if (matchedClient) {
        const liveAccess = await checkClientAccessStatusApi({
          phone: matchedClient.phone,
          email: matchedClient.email,
          panNumber: matchedClient.panNumber,
          clientId: matchedClient.id,
        });
        if (liveAccess?.blocked && (liveAccess.blockWebsite || liveAccess.blockLogin)) {
          setErrorMsg(
            liveAccess.reason ||
              'Access to Udaan Finance login & app has been blocked by Administrator.'
          );
          return;
        }
      }

      const serverLookup = !matchedClient
        ? await lookupClientAccountApi(
            parsed.isEmail ? { email: parsed.cleanEmail } : { phone: parsed.cleanPhone }
          )
        : null;

      if (serverLookup?.accessBlocked) {
        setErrorMsg(
          serverLookup.error ||
            'Access to Udaan Finance login & app has been blocked by Administrator.'
        );
        return;
      }

      if (!matchedClient && (!serverLookup || !serverLookup.exists)) {
        if (parsed.cleanEmail) setEmail(parsed.cleanEmail);
        if (parsed.cleanPhone) setPhone(parsed.cleanPhone);
        setQuickLookupMode(false);
        setErrorMsg(
          'No saved profile matched that detail. Enter your Full Name, Mobile & Email below to get started in 10 seconds.'
        );
        return;
      }

      if (
        matchedClient?.accountStatus === 'Suspended' ||
        serverLookup?.accountStatus === 'Suspended'
      ) {
        if (matchedClient) {
          void recordClientSecurityEvent({
            clientId: matchedClient.id,
            clientName: `${matchedClient.firstName} ${matchedClient.lastName}`.trim(),
            phone: matchedClient.phone,
            email: matchedClient.email,
            declaredCity: matchedClient.city,
            panNumber: matchedClient.panNumber,
            accountStatus: 'Suspended',
            eventType: 'BLOCKED_ATTEMPT',
          });
        }
        setErrorMsg(
          'Your account is currently suspended by Udaan Finance Fraud & Risk Desk. Contact GRO support.'
        );
        return;
      }

      const dispatchEmail = matchedClient?.email?.trim().toLowerCase() || parsed.cleanEmail || '';
      const dispatchPhone = matchedClient?.phone || parsed.cleanPhone || '';

      const res = await sendAuthOtpApi({
        channel: 'email',
        ...(dispatchEmail ? { email: dispatchEmail } : {}),
        ...(dispatchPhone ? { mobile: dispatchPhone } : {}),
        purpose: 'login',
        ...(matchedClient
          ? { applicantName: `${matchedClient.firstName} ${matchedClient.lastName}`.trim() }
          : {}),
      });

      setPendingPurpose('login');
      setTargetEmail(dispatchEmail);
      setTargetPhone(dispatchPhone);
      setMaskedTargetLabel(res.maskedTarget || dispatchEmail || `XXXXXX${dispatchPhone.slice(-4)}`);
      setResolvedViaMobileHint(
        !parsed.isEmail && dispatchPhone
          ? `Sent to your registered email linked with +91 XXXXXX${dispatchPhone.slice(-4)}`
          : null
      );
      setOtp('');
      setOtpDeliveryMsg(res.message);
      setOtpLiveDispatched(Boolean(res.liveDispatched));
      setOtpStep(true);
      setResendSeconds(30);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to send Email OTP. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  /* -------------------- STEP 2: VERIFY 6-DIGIT EMAIL OTP & COMPLETE LOGIN / REGISTRATION -------------------- */
  const triggerSuccessCelebration = useCallback(
    (resolvedClient: RegisteredClient, linkedAppId?: string) => {
      clearCelebrationTimers();
      setBusy(false);
      setErrorMsg(null);
      setCelebrationClientName(
        `${resolvedClient.firstName} ${resolvedClient.lastName}`.trim() || resolvedClient.firstName
      );
      setCelebrationStage('boxes_spin');

      const spinDurationMs = prefersReducedMotion ? 160 : 880;
      const badgeDurationMs = prefersReducedMotion ? 320 : 1100;

      const t1 = window.setTimeout(() => {
        setCelebrationStage('verified_circle');
      }, spinDurationMs);

      const t2 = window.setTimeout(() => {
        setCelebrationStage('none');
        onLoginSuccess(resolvedClient, linkedAppId);
        onClose();
      }, spinDurationMs + badgeDurationMs);

      celebrationTimersRef.current = [t1, t2];
    },
    [clearCelebrationTimers, onClose, onLoginSuccess, prefersReducedMotion]
  );

  const finalizeVerifiedRegistration = async (verificationResult: VerifyAuthOtpResponse) => {
    const cleanPhone = (targetPhone || phone).replace(/\D/g, '').slice(-10);
    const cleanEmail = (verificationResult.email || targetEmail || email).trim().toLowerCase();
    const { firstName, lastName } = splitPanFullName(fullName);
    const appCfg = getAppConfig();
    const showPartners = getShowLendingPartners();
    const defaultSalary =
      typeof appCfg.defaultNewUserSalary === 'number' && appCfg.defaultNewUserSalary >= 0
        ? appCfg.defaultNewUserSalary
        : 45000;
    const computedLimit =
      typeof appCfg.defaultPreApprovedLimitNewUser === 'number' && appCfg.defaultPreApprovedLimitNewUser >= 0
        ? appCfg.defaultPreApprovedLimitNewUser
        : 300000;
    const defaultCity = (appCfg.defaultNewUserCity || '').trim();
    const defaultEmp = appCfg.defaultNewUserEmployment || 'Salaried';
    const codePrefix = firstName.slice(0, 3).toUpperCase() || 'CLI';
    const latestClients = getRegisteredClients();
    const uniqueClientId = generateUniqueClientId(latestClients.map((c) => c.id));
    const uniqueQrPass = deriveUniqueQrToken(`${uniqueClientId}-${cleanPhone}`);

    const newClient: RegisteredClient = {
      id: uniqueClientId,
      firstName,
      lastName,
      email: cleanEmail,
      phone: cleanPhone,
      employmentType: defaultEmp,
      monthlySalary: defaultSalary,
      city: defaultCity,
      profileCompleted: false,
      createdAt: new Date().toISOString(),
      kycStatus: 'Pending KYC',
      accountStatus: 'Active',
      preApprovedLimit: computedLimit,
      preferredPartner: showPartners ? 'Aditya Birla Capital' : 'Best Match',
      referralCode: `UF-${codePrefix}${Math.floor(10 + Math.random() * 89)}`,
      referralEarnings: 0,
      verifiedReferralsCount: 0,
      onboardingConsentAcceptedAt: new Date().toISOString(),
      ...(referredByCode.trim() ? { referredByCode: referredByCode.trim().toUpperCase() } : {}),
      adminNote: `Email OTP Verified (${verificationResult.providerMode.toUpperCase()} · ${verificationResult.verificationToken}) · PAN Name: ${fullName.trim()} · QR Pass: ${uniqueQrPass}`,
    };

    const saved = registerClient(newClient);
    if (appCfg.skipBiometricOnFreshLogin !== false) {
      markPortalBiometricUnlocked(saved.id);
    }
    await Promise.race([
      ensureClientSyncedToServer(saved),
      new Promise((resolve) => window.setTimeout(resolve, 2500)),
    ]);

    const welcomeNotif = buildWelcomeNotificationForClient(saved);
    addClientNotification(welcomeNotif);
    void sendTransactionalEmailApi({
      toEmail: saved.email,
      toName: `${saved.firstName} ${saved.lastName}`.trim(),
      subject: welcomeNotif.emailSubject,
      textBody: formatFormalEmailText(welcomeNotif),
      htmlBody: buildPremiumBankingEmailHtml(welcomeNotif),
      applicationId: saved.id,
    });

    const linkedAppId = findLinkedAppId(saved.phone, saved.email);
    void recordClientSecurityEvent({
      clientId: saved.id,
      clientName: `${saved.firstName} ${saved.lastName}`.trim(),
      phone: saved.phone,
      email: saved.email,
      declaredCity: saved.city,
      panNumber: saved.panNumber,
      accountStatus: saved.accountStatus,
      eventType: 'REGISTER',
    });

    triggerSuccessCelebration(saved, linkedAppId);
  };

  const verifyOtpCode = useCallback(
    async (codeOverride?: string) => {
      if (busy || celebrationStage !== 'none') return;
      setErrorMsg(null);
      const cleanOtp = (codeOverride ?? otp).replace(/\D/g, '').slice(0, 6);
      if (cleanOtp.length !== 6) {
        setErrorMsg('Please enter all 6 digits of your Email OTP verification code.');
        return;
      }

      if (!targetEmail && !targetPhone) {
        setErrorMsg('Session expired. Please request a fresh Email OTP.');
        setOtpStep(false);
        return;
      }

      setBusy(true);
      let verifyResult: VerifyAuthOtpResponse;
      try {
        verifyResult = await verifyAuthOtpApi({
          channel: 'email',
          ...(targetEmail ? { email: targetEmail } : {}),
          ...(targetPhone ? { mobile: targetPhone } : {}),
          otp: cleanOtp,
        });
      } catch (err) {
        setBusy(false);
        setErrorMsg(err instanceof Error ? err.message : 'Invalid or expired Email OTP code.');
        return;
      }

      if (pendingPurpose === 'register') {
        try {
          await finalizeVerifiedRegistration(verifyResult);
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Unable to activate your profile. Please retry.'
          );
          setBusy(false);
        }
        return;
      }

      // Existing account login flow: hydrate latest records from cloud
      const verifiedEmail = (verifyResult.email || targetEmail || '').trim().toLowerCase();
      const verifiedPhone = verifyResult.mobile || targetPhone;

      const serverState = await fetchClientPortalStateApi({
        ...(verifiedEmail ? { email: verifiedEmail } : {}),
        ...(verifiedPhone ? { phone: verifiedPhone } : {}),
      });
      if (serverState) {
        if (Array.isArray(serverState.clients) && serverState.clients.length > 0) {
          mergeCloudClients(serverState.clients as RegisteredClient[]);
        }
        if (Array.isArray(serverState.applications) && serverState.applications.length > 0) {
          mergeCloudApplications(serverState.applications as LoanApplication[]);
        }
        if (Array.isArray(serverState.notifications) && serverState.notifications.length > 0) {
          mergeCloudNotifications(serverState.notifications as ClientNotification[]);
        }
        if (Array.isArray(serverState.grievances) && serverState.grievances.length > 0) {
          mergeCloudGrievances(serverState.grievances as GrievanceTicket[]);
        }
      }

      let foundClient =
        (verifiedEmail ? findClientByPhoneOrEmail(verifiedEmail) : undefined) ||
        (verifiedPhone ? findClientByPhoneOrEmail(verifiedPhone) : undefined);

      if (!foundClient) {
        foundClient = synthesizeClientFromApplications(
          getApplications(),
          verifiedEmail || undefined,
          verifiedPhone || undefined
        );
      }

      if (foundClient) {
        if (foundClient.accountStatus === 'Suspended') {
          setBusy(false);
          void recordClientSecurityEvent({
            clientId: foundClient.id,
            clientName: `${foundClient.firstName} ${foundClient.lastName}`.trim(),
            phone: foundClient.phone,
            email: foundClient.email,
            declaredCity: foundClient.city,
            panNumber: foundClient.panNumber,
            accountStatus: 'Suspended',
            eventType: 'BLOCKED_ATTEMPT',
          });
          setErrorMsg(
            'Your account is currently suspended by Udaan Finance Fraud & Risk Desk. Contact GRO support.'
          );
          return;
        }
        setActiveClientSession(foundClient.id);
        if (getAppConfig().skipBiometricOnFreshLogin !== false) {
          markPortalBiometricUnlocked(foundClient.id);
        }
        const linkedAppId = findLinkedAppId(foundClient.phone, foundClient.email);
        if (linkedAppId) setActiveCustomerId(linkedAppId);
        void recordClientSecurityEvent({
          clientId: foundClient.id,
          clientName: `${foundClient.firstName} ${foundClient.lastName}`.trim(),
          phone: foundClient.phone,
          email: foundClient.email,
          declaredCity: foundClient.city,
          panNumber: foundClient.panNumber,
          accountStatus: foundClient.accountStatus,
          eventType: 'LOGIN_OTP',
        });
        triggerSuccessCelebration(foundClient, linkedAppId);
        return;
      }

      // Edge fallback: server recognized verified email but client record wasn't synced yet & 3 fields are available
      if (fullName.trim().length >= 2 && cleanOtp.length === 6) {
        try {
          await finalizeVerifiedRegistration(verifyResult);
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Unable to activate your profile. Please retry.'
          );
          setBusy(false);
        }
        return;
      }

      setBusy(false);
      setErrorMsg('Email verified, please enter your Full Name to finish opening your account.');
      setOtpStep(false);
      setQuickLookupMode(false);
    },
    [busy, celebrationStage, otp, targetEmail, targetPhone, pendingPurpose, fullName, triggerSuccessCelebration]
  );

  const handleOtpFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void verifyOtpCode();
  };

  const handleResendOtp = () => {
    if (busy || resendSeconds > 0) return;
    if (quickLookupMode) {
      void handleQuickLookupSubmit();
    } else {
      void handleThreeFieldSubmit();
    }
  };

  const activeHero = HERO_ARTWORK_SLIDES[heroIndex] || HERO_ARTWORK_SLIDES[0];

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/75 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-6"
      onClick={() => {
        if (celebrationStage === 'none') onClose();
      }}
    >
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="bg-white dark:bg-slate-900 w-full md:max-w-[880px] rounded-t-[28px] md:rounded-3xl shadow-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden max-h-[96vh] flex flex-col md:grid md:grid-cols-12"
        onClick={(e) => e.stopPropagation()}
      >
        {/* TOP HERO BANNER (Mobile) / LEFT VISUAL SHOWCASE PANEL (Desktop) */}
        <div className="relative h-48 sm:h-56 md:h-auto md:min-h-[540px] md:col-span-5 bg-gradient-to-br from-[#07142B] via-[#0B1E3D] to-[#1A396B] overflow-hidden shrink-0">
          {/* Custom Generated 3D Udaan Studio Artwork with Smooth Crossfade */}
          <AnimatePresence mode="sync">
            <motion.img
              key={activeHero.src}
              src={activeHero.src}
              alt={activeHero.alt}
              referrerPolicy="no-referrer"
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 1.03 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0 }}
              transition={{ duration: 0.9, ease: 'easeInOut' }}
              className="absolute inset-0 w-full h-full object-cover object-center select-none pointer-events-none"
            />
          </AnimatePresence>

          {/* Top Contrast Scrim so Udaan Wordmark & Close Button are always crisp */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#07142B]/85 via-[#07142B]/40 to-transparent"
          />

          {/* Seamless Bottom Surface Blend on Mobile (smooth Kiwi-inspired fade into form sheet) */}
          <div
            aria-hidden="true"
            className="md:hidden absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-white via-white/75 to-transparent dark:from-slate-900 dark:via-slate-900/75"
          />

          {/* Subtle Bottom Contrast Scrim on Desktop Left Panel */}
          <div
            aria-hidden="true"
            className="hidden md:block absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#07142B]/90 via-[#07142B]/45 to-transparent"
          />

          {/* Top Bar Inside Visual Hero: Centered/Anchored Brand + Mobile Close */}
          <div className="relative z-10 flex items-center justify-between px-5 pt-4 md:p-6">
            <div className="flex-1 flex items-center justify-center md:justify-start">
              <div className="inline-flex items-center">
                <UdaanBlueLogo compact tagline="Instant Digital Credit" />
              </div>
            </div>

            {celebrationStage === 'none' && (
              <button
                type="button"
                onClick={onClose}
                className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-slate-950/45 text-white hover:bg-slate-950/65 backdrop-blur-sm transition-colors shrink-0"
                aria-label="Close login"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Desktop Left Panel Footer Copy */}
          <div className="hidden md:flex flex-col justify-end relative z-10 h-[calc(100%-84px)] p-6 text-white space-y-2">
            <h2 className="text-xl font-bold tracking-tight leading-snug text-balance">
              Paperless Loans, Verified in Seconds
            </h2>
            <p className="text-xs text-slate-200/90 leading-relaxed">
              {zeroFeeMode
                ? 'Quick Email OTP access with Zero Processing Fee offers across instant loan options.'
                : 'Quick Email OTP access to track offers, upload KYC, and receive fast credit sanction.'}
            </p>
          </div>
        </div>

        {/* RIGHT / BOTTOM CLEAN INPUT SURFACE */}
        <div className="md:col-span-7 flex flex-col justify-between overflow-y-auto flex-1 bg-white dark:bg-slate-900">
          <div className="px-5 pt-2 pb-5 sm:px-8 sm:pt-6 sm:pb-6 space-y-5 flex-1">
            {/* Desktop Top-Right Close Button */}
            <div className="hidden md:flex items-center justify-end -mt-1 min-h-[44px]">
              {celebrationStage === 'none' && (
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors"
                  aria-label="Close login modal"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            {sessionNotice && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-2xl text-xs text-amber-950 dark:text-amber-200 leading-relaxed flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>{sessionNotice}</span>
              </div>
            )}

            <AnimatePresence mode="wait">
              {!otpStep ? (
                quickLookupMode ? (
                  /* RETURNING USER 1-FIELD QUICK EMAIL OTP SIGN-IN */
                  <motion.form
                    key="quick-signin"
                    initial={prefersReducedMotion ? false : { opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, x: -12 }}
                    transition={{ duration: 0.2 }}
                    onSubmit={handleQuickLookupSubmit}
                    className="space-y-5"
                  >
                    <div className="text-center md:text-left space-y-1">
                      <h3 className="text-xl sm:text-2xl font-bold text-slate-950 dark:text-white tracking-tight text-balance">
                        Welcome Back
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                        Enter your registered Email ID or Mobile Number to receive an Email OTP.
                      </p>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                        Registered Email or Mobile Number
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={loginIdentifier}
                          onChange={(e) => setLoginIdentifier(e.target.value)}
                          placeholder="name@example.com or 9876543210"
                          className="w-full min-h-[50px] pl-10 pr-4 py-3 bg-slate-50/70 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl text-base sm:text-sm text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-amber-500/40 focus:border-[#0B1E3D] dark:focus:border-amber-400 transition-all"
                          required
                        />
                      </div>
                    </div>

                    {errorMsg && (
                      <div className="p-3 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800 rounded-2xl text-xs font-medium flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        <span>{errorMsg}</span>
                      </div>
                    )}

                    <div className="space-y-2.5 pt-0.5">
                      <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 text-center">
                        Secured{' '}
                        <strong className="font-semibold text-emerald-700 dark:text-emerald-400">TUCIBIL</strong> &amp;{' '}
                        <strong className="font-semibold text-emerald-700 dark:text-emerald-400">Experian</strong>{' '}
                        credit check authorized under Udaan Finance® Terms &amp; Privacy Policy.
                      </p>
                      <PoweredByCreditBureaus />
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[52px] py-3.5 px-5 rounded-full bg-[#0B1E3D] hover:bg-[#132E5C] dark:bg-amber-400 dark:hover:bg-amber-300 disabled:opacity-60 text-white dark:text-slate-950 font-bold text-sm transition-colors flex items-center justify-center gap-2 shadow-sm"
                    >
                      <span>{busy ? 'Sending Email OTP...' : 'Get Email OTP'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <div className="text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setQuickLookupMode(false);
                          setErrorMsg(null);
                        }}
                        className="min-h-[40px] px-3 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0B1E3D] dark:hover:text-amber-400 transition-colors"
                      >
                        New customer or enter Full Name (PAN), Mobile &amp; Email →
                      </button>
                    </div>
                  </motion.form>
                ) : (
                  /* PRIMARY 3-FIELD SMOOTH LOGIN / SIGNUP VIEW */
                  <motion.form
                    key="three-field-login"
                    initial={prefersReducedMotion ? false : { opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, x: 12 }}
                    transition={{ duration: 0.2 }}
                    onSubmit={handleThreeFieldSubmit}
                    className="space-y-4"
                  >
                    <div className="text-center md:text-left space-y-1">
                      <h3 className="text-xl sm:text-2xl font-bold text-slate-950 dark:text-white tracking-tight text-balance">
                        Sign In or Get Started
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                        Enter 3 quick details — we will send a 6-digit OTP to your Email.
                      </p>
                    </div>

                    {/* THE 3 FIELDS ONLY */}
                    <div className="space-y-3.5">
                      {/* 1. Full Name as per PAN */}
                      <div>
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                          Full Name <span className="text-slate-500 dark:text-slate-400 font-normal">(as per PAN)</span>
                        </label>
                        <div className="relative">
                          <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            autoComplete="name"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="RAHUL KUMAR SHARMA"
                            className="w-full min-h-[48px] pl-10 pr-4 py-2.5 bg-slate-50/70 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl text-base sm:text-sm font-medium text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-amber-500/40 focus:border-[#0B1E3D] dark:focus:border-amber-400 transition-all"
                            required
                          />
                        </div>
                      </div>

                      {/* 2. Mobile Number */}
                      <div>
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                          Mobile Number
                        </label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-300 font-mono font-bold text-sm tabular-nums select-none">
                            +91
                          </span>
                          <input
                            type="tel"
                            inputMode="numeric"
                            autoComplete="tel-national"
                            maxLength={10}
                            value={phone}
                            onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                            placeholder="00000 00000"
                            className="w-full min-h-[48px] pl-12 pr-4 py-2.5 bg-slate-50/70 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl font-mono font-semibold tabular-nums text-base sm:text-sm tracking-wide text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-amber-500/40 focus:border-[#0B1E3D] dark:focus:border-amber-400 transition-all"
                            required
                          />
                        </div>
                      </div>

                      {/* 3. Email Address */}
                      <div>
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                          Email Address <span className="text-slate-500 dark:text-slate-400 font-normal">(for Email OTP)</span>
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="email"
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="name@example.com"
                            className="w-full min-h-[48px] pl-10 pr-4 py-2.5 bg-slate-50/70 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl text-base sm:text-sm font-medium text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-amber-500/40 focus:border-[#0B1E3D] dark:focus:border-amber-400 transition-all"
                            required
                          />
                        </div>
                      </div>
                    </div>

                    {/* TransUnion CIBIL & Experian CIC Consent Checkbox */}
                    <label className="flex items-start gap-2.5 cursor-pointer select-none pt-0.5">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={consentAccepted}
                        onClick={() => setConsentAccepted((prev) => !prev)}
                        className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center shrink-0 border transition-colors ${
                          consentAccepted
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </button>
                      <span className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                        I agree to the T&amp;Cs of{' '}
                        <strong className="font-semibold text-emerald-700 dark:text-emerald-400">TUCIBIL</strong>,{' '}
                        <strong className="font-semibold text-emerald-700 dark:text-emerald-400">Experian</strong>{' '}
                        (each a &ldquo;CIC&rdquo;) and explicitly consent to{' '}
                        <strong className="font-semibold text-slate-800 dark:text-slate-200">Udaan Finance®</strong>{' '}
                        fetching my Credit Information from all or any of the above CICs and sharing the same with me for loan eligibility &amp; credit assessment.
                      </span>
                    </label>

                    {errorMsg && (
                      <div className="p-3 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800 rounded-2xl text-xs font-medium flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        <span>{errorMsg}</span>
                      </div>
                    )}

                    {/* Powered by TransUnion CIBIL & Experian Trust Row */}
                    <PoweredByCreditBureaus />

                    {/* Smooth Rounded Primary CTA */}
                    <button
                      type="submit"
                      disabled={busy || !consentAccepted}
                      className="w-full min-h-[52px] py-3.5 px-5 rounded-full bg-[#0B1E3D] hover:bg-[#132E5C] dark:bg-amber-400 dark:hover:bg-amber-300 disabled:opacity-50 text-white dark:text-slate-950 font-bold text-sm transition-all flex items-center justify-center gap-2 shadow-sm"
                    >
                      <span>{busy ? 'Sending Email OTP...' : 'Get Email OTP'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <div className="text-center pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setQuickLookupMode(true);
                          setErrorMsg(null);
                        }}
                        className="min-h-[38px] px-3 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0B1E3D] dark:hover:text-amber-400 transition-colors"
                      >
                        Already registered? Quick Sign In with Email / Mobile
                      </button>
                    </div>
                  </motion.form>
                )
              ) : celebrationStage === 'verified_circle' ? (
                /* STAGE 2 CELEBRATION: ANIMATED CIRCLE WITH CHECKMARK SIGN -> AUTO-ENTER PORTAL */
                <motion.div
                  key="verified-circle-celebration"
                  initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.32, ease: 'easeOut' }}
                  className="py-10 sm:py-14 flex flex-col items-center justify-center text-center space-y-5"
                >
                  <div className="relative flex items-center justify-center">
                    {/* Expanding concentric emerald confirmation ripple */}
                    {!prefersReducedMotion && (
                      <motion.span
                        aria-hidden="true"
                        initial={{ scale: 0.75, opacity: 0.65 }}
                        animate={{ scale: [0.85, 1.55], opacity: [0.55, 0] }}
                        transition={{ duration: 1.0, repeat: Infinity, ease: 'easeOut' }}
                        className="absolute w-24 h-24 rounded-full bg-emerald-400/35"
                      />
                    )}

                    {/* Main Glowing Emerald Checkmark Circle */}
                    <motion.div
                      initial={prefersReducedMotion ? false : { scale: 0.35, rotate: -25 }}
                      animate={{ scale: [0.35, 1.12, 1], rotate: 0 }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      className="relative w-24 h-24 rounded-full bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-600 shadow-xl shadow-emerald-500/30 flex items-center justify-center border-4 border-emerald-200/60 dark:border-emerald-300/30"
                    >
                      <svg
                        viewBox="0 0 52 52"
                        className="w-14 h-14 text-white"
                        fill="none"
                        aria-hidden="true"
                      >
                        <motion.circle
                          cx="26"
                          cy="26"
                          r="22"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          strokeOpacity="0.35"
                          initial={prefersReducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 0.4, ease: 'easeOut' }}
                        />
                        <motion.path
                          d="M15 27.5L22.5 35L37.5 18.5"
                          stroke="currentColor"
                          strokeWidth="4.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          initial={prefersReducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 0.38, delay: 0.14, ease: 'easeOut' }}
                        />
                      </svg>
                    </motion.div>
                  </div>

                  <motion.div
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: 0.18 }}
                    className="space-y-1.5 max-w-xs"
                  >
                    <h3 className="text-2xl font-bold text-slate-950 dark:text-white tracking-tight">
                      Verification Complete
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Welcome,{' '}
                      <strong className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        {celebrationClientName || 'Valued Client'}
                      </strong>
                      ! Opening your Udaan Finance® portal...
                    </p>
                  </motion.div>
                </motion.div>
              ) : (
                /* STEP 2: EMAIL OTP VERIFICATION WITH ANIMATED 6-DIGIT BOXES */
                <motion.form
                  key="email-otp-step"
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0, y: -12 }}
                  transition={{ duration: 0.22 }}
                  onSubmit={handleOtpFormSubmit}
                  className="space-y-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-xl sm:text-2xl font-bold text-slate-950 dark:text-white tracking-tight">
                        Verify Email OTP
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                        Enter the 6-digit code sent to{' '}
                        <strong className="text-slate-950 dark:text-white font-semibold">
                          {maskedTargetLabel || targetEmail}
                        </strong>
                      </p>
                    </div>
                    {celebrationStage === 'none' && (
                      <button
                        type="button"
                        onClick={() => {
                          setOtpStep(false);
                          setOtp('');
                          setErrorMsg(null);
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0 transition-colors"
                      >
                        Edit
                      </button>
                    )}
                  </div>

                  {/* Delivery confirmation */}
                  <div className="p-3 bg-emerald-50/75 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 rounded-2xl text-xs text-slate-700 dark:text-slate-200 flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="space-y-0.5 min-w-0">
                      <span className="font-semibold text-emerald-900 dark:text-emerald-300 block">
                        Email Verification Passcode Sent
                      </span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-300 block">
                        {resolvedViaMobileHint ||
                          otpDeliveryMsg ||
                          (otpLiveDispatched
                            ? `Check your email inbox (${targetEmail}) for the 6-digit code.`
                            : `Check your email Inbox or Spam folder (${targetEmail}).`)}
                      </span>
                    </div>
                  </div>

                  {/* ANIMATED 6-DIGIT OTP BOXES (pulse while waiting -> 3D spin cascade when matched) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        6-Digit Email Passcode
                      </label>
                      <button
                        type="button"
                        disabled={busy || resendSeconds > 0 || celebrationStage !== 'none'}
                        onClick={handleResendOtp}
                        className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline disabled:opacity-50 inline-flex items-center gap-1 tabular-nums"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                        <span>{resendSeconds > 0 ? `Resend in ${resendSeconds}s` : 'Resend OTP'}</span>
                      </button>
                    </div>

                    <AnimatedOtpBoxes
                      value={otp}
                      onChange={(nextVal) => {
                        setOtp(nextVal);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      disabled={busy}
                      isVerifying={busy}
                      isSpinningSuccess={celebrationStage === 'boxes_spin'}
                      hasError={Boolean(errorMsg)}
                      onComplete={(completedCode) => {
                        void verifyOtpCode(completedCode);
                      }}
                    />
                  </div>

                  {errorMsg && (
                    <div className="p-3 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800 rounded-2xl text-xs font-medium flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={celebrationStage !== 'none'}
                      onClick={() => {
                        setOtpStep(false);
                        setOtp('');
                        setErrorMsg(null);
                      }}
                      className="px-4 py-3 min-h-[50px] rounded-full border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back</span>
                    </button>
                    <button
                      type="submit"
                      disabled={
                        busy ||
                        celebrationStage !== 'none' ||
                        otp.replace(/\D/g, '').length < 6
                      }
                      className="flex-1 min-h-[50px] py-3 px-5 rounded-full bg-[#0B1E3D] hover:bg-[#132E5C] dark:bg-amber-400 dark:hover:bg-amber-300 disabled:opacity-50 text-white dark:text-slate-950 font-bold text-sm transition-all flex items-center justify-center gap-2 shadow-sm"
                    >
                      <span>
                        {celebrationStage === 'boxes_spin'
                          ? 'Verified!'
                          : busy
                          ? 'Verifying OTP...'
                          : 'Verify & Continue'}
                      </span>
                      <CheckCircle2 className="w-4 h-4" />
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {onTrackStatusWithoutLogin && (
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 text-center">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onTrackStatusWithoutLogin();
                  }}
                  className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-amber-700 dark:hover:text-amber-400 inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Only checking loan status? Track by File ID</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Minimal Security Footer */}
          <div className="bg-slate-50 dark:bg-slate-950 px-5 py-3 border-t border-slate-200/80 dark:border-slate-800 text-center text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2 shrink-0">
            <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              {isStandaloneAppContext()
                ? 'Installed App · Persistent Session · 256-Bit TLS Encrypted'
                : showRbi
                ? '256-Bit TLS Encrypted · RBI-Aligned Data Privacy'
                : '256-Bit TLS Encrypted · Secure Client Portal'}
            </span>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
