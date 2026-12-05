import React, { useState, useEffect } from 'react';
import {
  getRegisteredClients,
  registerClient,
  findClientByPhoneOrEmail,
  setActiveClientSession,
  getApplications,
  setActiveCustomerId,
  addClientNotification,
  buildWelcomeNotificationForClient,
  buildPremiumBankingEmailHtml,
  formatFormalEmailText,
  mergeCloudClients,
  mergeCloudApplications,
  mergeCloudNotifications,
  mergeCloudGrievances,
  getLastClientHint,
  isStandaloneAppContext,
  ensureClientSyncedToServer,
} from '../../utils/storage';
import { deriveUniqueQrToken, generateUniqueClientId } from '../../utils/hdDocumentGenerator';
import { recordClientSecurityEvent } from '../../utils/fraudTelemetry';
import {
  sendAuthOtpApi,
  verifyAuthOtpApi,
  sendTransactionalEmailApi,
  fetchClientPortalStateApi,
  lookupClientAccountApi,
  fetchOtpCapabilitiesApi,
  checkClientAccessStatusApi,
  VerifyAuthOtpResponse,
} from '../../utils/webhookClient';
import {
  lookupIndianPincode,
  doesCityMatchPincode,
  PincodeLookupResult,
} from '../../utils/pincodeLookup';
import {
  ClientNotification,
  EmploymentOption,
  GrievanceTicket,
  LoanApplication,
  RegisteredClient,
} from '../../types/loan';
import {
  X,
  ArrowRight,
  KeyRound,
  UserPlus,
  LogIn,
  Briefcase,
  Mail,
  IndianRupee,
  RefreshCw,
  CheckCircle2,
  ArrowLeft,
  Clock,
  MapPin,
  AlertTriangle,
  MessageCircle,
  Lock,
} from 'lucide-react';
import { UdaanBlueLogo } from '../common/UdaanBlueLogo';

interface ClientLoginModalProps {
  isOpen: boolean;
  initialMode?: 'login' | 'register';
  sessionNotice?: string | null;
  defaultLoginIdentifier?: string;
  onClose: () => void;
  onLoginSuccess: (client: RegisteredClient, linkedAppId?: string) => void;
  onTrackStatusWithoutLogin?: () => void;
}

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

export const ClientLoginModal: React.FC<ClientLoginModalProps> = ({
  isOpen,
  initialMode = 'register',
  sessionNotice = null,
  defaultLoginIdentifier = '',
  onClose,
  onLoginSuccess,
  onTrackStatusWithoutLogin,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [otpChannel, setOtpChannel] = useState<'whatsapp' | 'email'>('email');
  const [whatsappReady, setWhatsappReady] = useState<boolean>(false);

  // Login State (Registered Email ID or 10-Digit Mobile -> WhatsApp / Email OTP)
  const [loginIdentifier, setLoginIdentifier] = useState<string>('');
  const [resolvedLoginEmail, setResolvedLoginEmail] = useState<string>('');
  const [loginViaMobileHint, setLoginViaMobileHint] = useState<string | null>(null);
  const [resolvedLoginMobile, setResolvedLoginMobile] = useState<string>('');
  const [loginSentChannel, setLoginSentChannel] = useState<'whatsapp' | 'email'>('email');
  const [otpStep, setOtpStep] = useState<boolean>(false);
  const [otp, setOtp] = useState<string>('');
  const [otpBusy, setOtpBusy] = useState<boolean>(false);
  const [otpDeliveryMsg, setOtpDeliveryMsg] = useState<string | null>(null);
  const [otpLiveDispatched, setOtpLiveDispatched] = useState<boolean>(false);
  const [resendSeconds, setResendSeconds] = useState<number>(0);

  // Registration State + Mandatory WhatsApp/Email OTP Gate
  const [firstName, setFirstName] = useState<string>('');
  const [lastName, setLastName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [employmentType, setEmploymentType] = useState<EmploymentOption>('Salaried');
  const [monthlySalary, setMonthlySalary] = useState<string>('45000');
  const [pincode, setPincode] = useState<string>('');
  const [city, setCity] = useState<string>('');
  const [regState, setRegState] = useState<string>('');
  const [regArea, setRegArea] = useState<string>('');
  const [regPincodeData, setRegPincodeData] = useState<PincodeLookupResult | null>(null);
  const [regPincodeLoading, setRegPincodeLoading] = useState<boolean>(false);
  const [regPincodeError, setRegPincodeError] = useState<string | null>(null);
  const [regCityTouched, setRegCityTouched] = useState<boolean>(false);
  const [referredByCode, setReferredByCode] = useState<string>('');
  const [regSentChannel, setRegSentChannel] = useState<'whatsapp' | 'email'>('email');
  const [regOtpStep, setRegOtpStep] = useState<boolean>(false);
  const [regOtp, setRegOtp] = useState<string>('');
  const [regOtpBusy, setRegOtpBusy] = useState<boolean>(false);
  const [regOtpDeliveryMsg, setRegOtpDeliveryMsg] = useState<string | null>(null);
  const [regLiveDispatched, setRegLiveDispatched] = useState<boolean>(false);
  const [regResendSeconds, setRegResendSeconds] = useState<number>(0);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [duplicateAccountHint, setDuplicateAccountHint] = useState<{
    identifier: string;
    label: string;
  } | null>(null);
  const [notFoundSwitchHint, setNotFoundSwitchHint] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      const hint = getLastClientHint();
      const prefillId = defaultLoginIdentifier || hint?.email || hint?.phone || '';
      setMode(initialMode);
      if (prefillId) {
        setLoginIdentifier(prefillId);
      }
      setResolvedLoginEmail('');
      setResolvedLoginMobile('');
      setLoginViaMobileHint(null);
      setErrorMsg(null);
      setDuplicateAccountHint(null);
      setNotFoundSwitchHint(false);
      setOtpStep(false);
      setOtp('');
      setOtpDeliveryMsg(null);
      setOtpLiveDispatched(false);
      setResendSeconds(0);
      setRegOtpStep(false);
      setRegOtp('');
      setRegOtpDeliveryMsg(null);
      setRegLiveDispatched(false);
      setRegResendSeconds(0);
      setPincode('');
      setCity('');
      setRegState('');
      setRegArea('');
      setRegPincodeData(null);
      setRegPincodeLoading(false);
      setRegPincodeError(null);
      setRegCityTouched(false);
      void fetchOtpCapabilitiesApi().then((caps) => {
        setWhatsappReady(Boolean(caps.whatsappReady));
        setOtpChannel(caps.whatsappReady ? 'whatsapp' : 'email');
      });
      try {
        const refParam = new URLSearchParams(window.location.search).get('ref');
        if (refParam) {
          setReferredByCode(refParam.trim().toUpperCase().slice(0, 40));
        }
      } catch {
        // ignore URL parse errors
      }
    }
  }, [initialMode, isOpen, defaultLoginIdentifier]);

  useEffect(() => {
    if (!isOpen) return;
    const cleanPin = pincode.replace(/\D/g, '').slice(0, 6);
    if (cleanPin.length < 6) {
      setRegPincodeData(null);
      setRegPincodeError(null);
      setRegPincodeLoading(false);
      setRegState('');
      setRegArea('');
      return;
    }

    let cancelled = false;
    setRegPincodeLoading(true);
    setRegPincodeError(null);

    void lookupIndianPincode(cleanPin).then((res) => {
      if (cancelled) return;
      setRegPincodeLoading(false);
      if (!res.valid) {
        setRegPincodeData(null);
        setRegState('');
        setRegArea('');
        setRegPincodeError(res.error || `PIN code ${cleanPin} is invalid.`);
        return;
      }

      setRegPincodeData(res);
      setRegPincodeError(null);
      setRegState(res.state || '');
      const defaultArea = res.areas?.[0]?.name || res.block || res.city || '';
      setRegArea(defaultArea);
      if (!regCityTouched && !city.trim()) {
        setCity(res.city || res.district || '');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, pincode]);

  useEffect(() => {
    if (!otpStep || resendSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setResendSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpStep, resendSeconds]);

  useEffect(() => {
    if (!regOtpStep || regResendSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setRegResendSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [regOtpStep, regResendSeconds]);

  const clients = getRegisteredClients();
  const applications = getApplications();

  if (!isOpen) return null;

  const findLinkedAppId = (clientPhone: string, clientEmail: string): string | undefined => {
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
    const nameParts = (match.customer.fullName || 'Valued Client').trim().split(/\s+/).filter(Boolean);
    const firstPart = nameParts[0] || 'Valued';
    const lastPart = nameParts.slice(1).join(' ') || 'Client';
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
        match.assignedPartner && match.assignedPartner !== 'Unassigned'
          ? match.assignedPartner
          : 'Aditya Birla Capital',
      referralCode: `UF-${(firstPart.slice(0, 3).toUpperCase() || 'CLI')}${Math.floor(10 + Math.random() * 89)}`,
      referralEarnings: 0,
      verifiedReferralsCount: 0,
      adminNote: `Linked from Application ${match.id} · Returning client login enabled.`,
    };
    return registerClient(autoClient, { activateSession: false });
  };

  /* -------------------- LOGIN FLOW (EMAIL OR 10-DIGIT MOBILE -> OTP) -------------------- */
  const requestLoginOtp = async (overrideIdentifier?: string) => {
    const rawInput = (overrideIdentifier ?? loginIdentifier).trim();
    const parsed = parseLoginIdentifier(rawInput);
    if (!parsed) {
      setErrorMsg('Please enter your registered Email ID or 10-digit Mobile Number.');
      return;
    }

    setOtpBusy(true);
    setErrorMsg(null);
    setNotFoundSwitchHint(false);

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

      const serverLookup = !matchedClient
        ? await lookupClientAccountApi(
            parsed.isEmail ? { email: parsed.cleanEmail } : { phone: parsed.cleanPhone }
          )
        : null;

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

      if (serverLookup?.accessBlocked) {
        setErrorMsg(
          serverLookup.error ||
            'Access to Udaan Finance login & app has been blocked by Administrator.'
        );
        return;
      }

      if (!matchedClient && (!serverLookup || !serverLookup.exists)) {
        setNotFoundSwitchHint(true);
        setErrorMsg(
          parsed.isEmail
            ? `No saved account found for ${parsed.cleanEmail}. Create an account once to save your profile & loans.`
            : `No saved account found for +91 ${parsed.cleanPhone}. Create an account once to save your profile & loans.`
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
            clientName: `${matchedClient.firstName} ${matchedClient.lastName}`,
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

      const targetEmail = matchedClient?.email?.trim().toLowerCase() || parsed.cleanEmail || '';
      const targetMobile = matchedClient?.phone || parsed.cleanPhone || '';
      const activeChannel: 'whatsapp' | 'email' =
        otpChannel === 'whatsapp' && whatsappReady ? 'whatsapp' : 'email';

      if (activeChannel === 'email' && parsed.isEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
        setErrorMsg('Linked email address for this account is invalid. Contact support desk.');
        return;
      }
      if (activeChannel === 'whatsapp' && !targetMobile && !targetEmail) {
        setErrorMsg('Please enter your 10-digit WhatsApp mobile number.');
        return;
      }

      const res = await sendAuthOtpApi({
        channel: activeChannel,
        ...(targetEmail ? { email: targetEmail } : {}),
        ...(targetMobile ? { mobile: targetMobile } : {}),
        purpose: 'login',
        ...(matchedClient
          ? { applicantName: `${matchedClient.firstName} ${matchedClient.lastName}`.trim() }
          : {}),
      });
      setLoginSentChannel(activeChannel);
      setResolvedLoginEmail(targetEmail || (activeChannel === 'email' ? res.maskedTarget : '') || '');
      setResolvedLoginMobile(targetMobile || res.mobile || '');
      setLoginViaMobileHint(
        activeChannel === 'email' && !parsed.isEmail && targetMobile
          ? `XXXXXX${targetMobile.slice(-4)}`
          : null
      );
      setOtp('');
      setOtpDeliveryMsg(res.message);
      setOtpLiveDispatched(Boolean(res.liveDispatched));
      setOtpStep(true);
      setResendSeconds(30);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to send login OTP. Please try again.'
      );
    } finally {
      setOtpBusy(false);
    }
  };

  const handleSendOtp = (e: React.FormEvent) => {
    e.preventDefault();
    void requestLoginOtp();
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanOtp = otp.replace(/\D/g, '');
    if (cleanOtp.length < 4) {
      setErrorMsg('Please enter the 6-digit OTP verification code.');
      return;
    }

    const parsed = parseLoginIdentifier(loginIdentifier);
    const candidateEmail =
      parsed?.cleanEmail ||
      (resolvedLoginEmail.includes('*') ? '' : resolvedLoginEmail.trim().toLowerCase());
    const candidateMobile = resolvedLoginMobile || parsed?.cleanPhone || '';

    if (!candidateEmail && !candidateMobile) {
      setErrorMsg('Session lookup expired. Please request a fresh OTP.');
      setOtpStep(false);
      return;
    }

    setOtpBusy(true);
    let verifyResult: VerifyAuthOtpResponse;
    try {
      verifyResult = await verifyAuthOtpApi({
        channel: loginSentChannel,
        ...(candidateEmail ? { email: candidateEmail } : {}),
        ...(candidateMobile ? { mobile: candidateMobile } : {}),
        otp: cleanOtp,
      });
    } catch (err) {
      setOtpBusy(false);
      setErrorMsg(
        err instanceof Error ? err.message : 'Invalid or expired OTP code.'
      );
      return;
    }

    const verifiedEmail = (verifyResult.email || candidateEmail || '').trim().toLowerCase();
    const verifiedPhone = verifyResult.mobile || candidateMobile;

    // Hydrate cross-device client profile & loan files from server store (authenticated with newly issued clientToken)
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
    setOtpBusy(false);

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
        void recordClientSecurityEvent({
          clientId: foundClient.id,
          clientName: `${foundClient.firstName} ${foundClient.lastName}`,
          phone: foundClient.phone,
          email: foundClient.email,
          declaredCity: foundClient.city,
          panNumber: foundClient.panNumber,
          accountStatus: 'Suspended',
          eventType: 'BLOCKED_ATTEMPT',
        });
        setErrorMsg('Your account is currently suspended by Udaan Finance Fraud & Risk Desk. Contact GRO support.');
        return;
      }
      setActiveClientSession(foundClient.id);
      const linkedAppId = findLinkedAppId(foundClient.phone, foundClient.email);
      if (linkedAppId) setActiveCustomerId(linkedAppId);
      void recordClientSecurityEvent({
        clientId: foundClient.id,
        clientName: `${foundClient.firstName} ${foundClient.lastName}`,
        phone: foundClient.phone,
        email: foundClient.email,
        declaredCity: foundClient.city,
        panNumber: foundClient.panNumber,
        accountStatus: foundClient.accountStatus,
        eventType: 'LOGIN_OTP',
      });
      onLoginSuccess(foundClient, linkedAppId);
      onClose();
    } else {
      setErrorMsg('OTP verified, but profile record could not be located. Please register once.');
    }
  };

  /* -------------------- REGISTRATION + MANDATORY EMAIL OTP GATE -------------------- */
  const sendRegistrationOtp = async () => {
    setErrorMsg(null);
    setDuplicateAccountHint(null);
    setNotFoundSwitchHint(false);

    if (!firstName.trim() || !lastName.trim()) {
      setErrorMsg('Please enter both First Name and Last Name.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid Email ID for OTP verification.');
      return;
    }
    const cleanPhone = phone.replace(/\D/g, '').slice(0, 10);
    if (cleanPhone.length !== 10) {
      setErrorMsg('Please enter a valid 10-digit Phone Number.');
      return;
    }
    const cleanPin = pincode.replace(/\D/g, '');
    if (cleanPin.length !== 6) {
      setErrorMsg('Please enter a valid 6-digit Indian PIN Code to verify your State, City & Area.');
      return;
    }
    if (regPincodeLoading) {
      setErrorMsg('Verifying PIN code with India Post. Please wait a second...');
      return;
    }
    if (!regPincodeData || !regPincodeData.valid) {
      setErrorMsg(
        regPincodeError ||
          `PIN code ${cleanPin} is not valid in the India Post directory. Please enter a correct PIN code.`
      );
      return;
    }
    if (!city.trim()) {
      setErrorMsg('Please enter your City name matching your PIN code.');
      return;
    }
    const pinCityCheck = doesCityMatchPincode(city, regPincodeData);
    if (!pinCityCheck.matched) {
      setErrorMsg(
        pinCityCheck.reason ||
          `Entered City "${city.trim()}" does not match PIN ${cleanPin} (${regPincodeData.city}, ${regPincodeData.state}).`
      );
      return;
    }
    const salaryNum = Number(monthlySalary);
    if (!salaryNum || salaryNum < 5000) {
      setErrorMsg('Please enter a valid Monthly Salary / Income (minimum ₹5,000).');
      return;
    }

    setRegOtpBusy(true);
    const localExisting =
      findClientByPhoneOrEmail(cleanEmail) || findClientByPhoneOrEmail(cleanPhone);

    if (localExisting) {
      setRegOtpBusy(false);
      if (localExisting.accountStatus === 'Suspended') {
        void recordClientSecurityEvent({
          clientId: localExisting.id,
          clientName: `${localExisting.firstName} ${localExisting.lastName}`,
          phone: localExisting.phone,
          email: localExisting.email,
          declaredCity: city.trim() || localExisting.city,
          panNumber: localExisting.panNumber,
          accountStatus: 'Suspended',
          eventType: 'BLOCKED_ATTEMPT',
        });
        setErrorMsg('This email or mobile number is restricted by Udaan Finance Fraud Shield. Contact Compliance Desk.');
        return;
      }
      setDuplicateAccountHint({
        identifier: localExisting.email || cleanEmail,
        label: `${localExisting.firstName} (${localExisting.email} · +91 ${localExisting.phone})`,
      });
      setErrorMsg(
        `Account already saved for ${localExisting.firstName} (${localExisting.email} · +91 ${localExisting.phone}). No need to create a new account — login directly with OTP.`
      );
      return;
    }

    const serverLookup = await lookupClientAccountApi({
      email: cleanEmail,
      phone: cleanPhone,
    });
    if (serverLookup?.accessBlocked) {
      setRegOtpBusy(false);
      setErrorMsg(
        serverLookup.error ||
          'Access to Udaan Finance registration & app is blocked by Administrator.'
      );
      return;
    }
    if (serverLookup && serverLookup.exists) {
      setRegOtpBusy(false);
      if (serverLookup.accountStatus === 'Suspended') {
        setErrorMsg('This email or mobile number is restricted by Udaan Finance Fraud Shield. Contact Compliance Desk.');
        return;
      }
      const contactHint = [serverLookup.maskedEmail, serverLookup.maskedPhone ? `+91 ${serverLookup.maskedPhone}` : null]
        .filter(Boolean)
        .join(' · ');
      setDuplicateAccountHint({
        identifier: cleanEmail || cleanPhone,
        label: contactHint || cleanEmail,
      });
      setErrorMsg(
        `Account already saved (${contactHint || cleanEmail}). No need to create a new account — login directly with OTP.`
      );
      return;
    }

    const activeRegChannel: 'whatsapp' | 'email' =
      otpChannel === 'whatsapp' && whatsappReady ? 'whatsapp' : 'email';

    try {
      const res = await sendAuthOtpApi({
        channel: activeRegChannel,
        email: cleanEmail,
        mobile: cleanPhone,
        purpose: 'register',
        applicantName: `${firstName.trim()} ${lastName.trim()}`.trim(),
      });
      setRegSentChannel(activeRegChannel);
      setRegOtp('');
      setRegOtpDeliveryMsg(res.message);
      setRegLiveDispatched(Boolean(res.liveDispatched));
      setRegOtpStep(true);
      setRegResendSeconds(30);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : `Unable to send registration OTP via ${activeRegChannel === 'whatsapp' ? 'WhatsApp' : 'email'}. Please try again.`
      );
    } finally {
      setRegOtpBusy(false);
    }
  };

  const handleRequestRegisterOtp = (e: React.FormEvent) => {
    e.preventDefault();
    void sendRegistrationOtp();
  };

  const finalizeVerifiedRegistration = async (verificationResult: VerifyAuthOtpResponse) => {
    const cleanPhone = phone.replace(/\D/g, '').slice(0, 10);
    const cleanEmail = email.trim().toLowerCase();
    const salaryNum = Number(monthlySalary);

    const computedLimit = Math.min(1000000, Math.max(100000, Math.round((salaryNum * 12) / 50000) * 50000));
    const codePrefix = firstName.trim().slice(0, 3).toUpperCase() || 'CLI';
    const latestClients = getRegisteredClients();
    const uniqueClientId = generateUniqueClientId(latestClients.map((c) => c.id));
    const uniqueQrPass = deriveUniqueQrToken(`${uniqueClientId}-${cleanPhone}`);
    const otpMethodLabel =
      verificationResult.channel === 'whatsapp' ? 'WhatsApp OTP Verified' : 'Email OTP Verified';
    const newClient: RegisteredClient = {
      id: uniqueClientId,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: cleanEmail,
      phone: cleanPhone,
      employmentType,
      monthlySalary: salaryNum,
      city: city.trim() || regPincodeData?.city || 'Mumbai',
      createdAt: new Date().toISOString(),
      kycStatus: 'Pending KYC',
      accountStatus: 'Active',
      preApprovedLimit: computedLimit,
      preferredPartner: salaryNum >= 50000 ? 'Aditya Birla Capital' : 'Si Creva Capital',
      referralCode: `UF-${codePrefix}${Math.floor(10 + Math.random() * 89)}`,
      referralEarnings: 0,
      verifiedReferralsCount: 0,
      ...(referredByCode.trim() ? { referredByCode: referredByCode.trim().toUpperCase() } : {}),
      adminNote: `${otpMethodLabel} (${verificationResult.providerMode.toUpperCase()} · ${verificationResult.verificationToken}) · PIN: ${pincode.trim()} (${regArea ? `${regArea}, ` : ''}${city.trim()}, ${regState}) · QR Pass: ${uniqueQrPass}. Eligible for credit sanction workflow.`,
    };

    const saved = registerClient(newClient);
    // Ensure server receives registration before modal closes (bounded at 2.5s so mobile UX stays fast)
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
      clientName: `${saved.firstName} ${saved.lastName}`,
      phone: saved.phone,
      email: saved.email,
      declaredCity: saved.city,
      panNumber: saved.panNumber,
      accountStatus: saved.accountStatus,
      eventType: 'REGISTER',
    });
    onLoginSuccess(saved, linkedAppId);
    onClose();
  };

  const handleVerifyRegisterOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanOtp = regOtp.replace(/\D/g, '');
    if (cleanOtp.length < 4) {
      setErrorMsg(
        `Please enter the 6-digit verification OTP sent to your ${regSentChannel === 'whatsapp' ? 'WhatsApp' : 'email'}.`
      );
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.replace(/\D/g, '').slice(0, 10);

    setRegOtpBusy(true);
    try {
      const verificationResult = await verifyAuthOtpApi({
        channel: regSentChannel,
        email: cleanEmail,
        mobile: cleanPhone,
        otp: cleanOtp,
      });
      await finalizeVerifiedRegistration(verificationResult);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Invalid or expired OTP code.'
      );
    } finally {
      setRegOtpBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 w-full sm:max-w-[480px] rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden max-h-[94vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Executive Dark-Navy Header */}
        <div className="bg-gradient-to-br from-[#07142B] via-[#0B1E3D] to-[#102952] text-white px-5 pt-3 pb-4 border-b border-amber-400/25 shrink-0">
          {/* Mobile bottom-sheet drag indicator */}
          <div className="w-10 h-1 bg-white/25 rounded-full mx-auto mb-3 sm:hidden" />

          <div className="flex items-center justify-between gap-3 mb-3">
            <UdaanBlueLogo compact tagline="Client Advisory & Loan Portal" />
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-300 hover:text-white rounded-xl bg-white/10 hover:bg-white/15 transition-colors shrink-0"
              aria-label="Close authentication modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                {mode === 'register'
                  ? regOtpStep
                    ? 'Verify Your Identity'
                    : 'Create Your Account'
                  : otpStep
                  ? 'Enter Verification Code'
                  : 'Client Sign In'}
              </h3>
              <span className="text-[11px] font-medium text-amber-300/90 whitespace-nowrap shrink-0 tabular-nums">
                {mode === 'register'
                  ? regOtpStep
                    ? 'Step 2 of 2'
                    : 'Step 1 of 2'
                  : otpStep
                  ? 'Step 2 of 2'
                  : 'OTP Access'}
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {mode === 'register'
                ? regOtpStep
                  ? 'Confirm the 6-digit security passcode to activate your client profile.'
                  : 'Set up your verified borrower profile for instant multi-lender loan eligibility.'
                : otpStep
                ? 'Confirm the one-time passcode to unlock your saved applications and documents.'
                : 'Sign in with your registered email or mobile number to access your account.'}
            </p>
          </div>
        </div>

        {/* Segmented Control: Create Account | Sign In */}
        <div className="px-5 pt-4 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800/90 rounded-xl border border-slate-200/80 dark:border-slate-700/80">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
                setDuplicateAccountHint(null);
                setNotFoundSwitchHint(false);
              }}
              className={`min-h-[42px] py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Create Account</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
                setDuplicateAccountHint(null);
                setNotFoundSwitchHint(false);
              }}
              className={`min-h-[42px] py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <LogIn className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Sign In</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          {sessionNotice && (
            <div className="p-3 bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-xl text-xs text-amber-950 dark:text-amber-200 leading-relaxed flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>{sessionNotice}</span>
            </div>
          )}

          {mode === 'register' ? (
            !regOtpStep ? (
              <form onSubmit={handleRequestRegisterOtp} className="space-y-4 text-xs">
                {/* Section 1: Personal & Contact */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      01. Personal &amp; Contact Details
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1.5">
                        First Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="Rahul"
                        className="w-full min-h-[44px] px-3.5 py-2.5 bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 transition-colors"
                        required
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1.5">
                        Last Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="Sharma"
                        className="w-full min-h-[44px] px-3.5 py-2.5 bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 transition-colors"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1.5">
                      Email Address <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 transition-colors"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1.5">
                      Mobile Number <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 font-mono font-semibold text-xs tabular-nums">
                        +91
                      </span>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                        placeholder="10-digit mobile number"
                        className="w-full min-h-[44px] pl-12 pr-3.5 py-2.5 bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-semibold tabular-nums text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 transition-colors"
                        required
                      />
                    </div>
                  </div>
                </div>

                {/* Section 2: Address Verification (PIN Code) */}
                <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>02. Residential Location</span>
                    </span>
                    {regPincodeData?.valid && doesCityMatchPincode(city, regPincodeData).matched && (
                      <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Verified</span>
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1.5">
                        PIN Code (6 Digits) <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={pincode}
                        onChange={(e) =>
                          setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))
                        }
                        placeholder="302017"
                        className="w-full min-h-[44px] px-3.5 py-2.5 bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-semibold tabular-nums text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 transition-colors"
                        required
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1.5">
                        City / District <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => {
                          setRegCityTouched(true);
                          setCity(e.target.value);
                        }}
                        placeholder="Jaipur"
                        className="w-full min-h-[44px] px-3.5 py-2.5 bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 transition-colors"
                        required
                      />
                    </div>
                  </div>

                  {regPincodeLoading && (
                    <div className="text-[11px] text-amber-800 dark:text-amber-300 font-medium flex items-center gap-1.5">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>Verifying PIN code with India Post directory...</span>
                    </div>
                  )}

                  {regPincodeError && !regPincodeLoading && (
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-[11px] font-medium flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{regPincodeError}</span>
                    </div>
                  )}

                  {regPincodeData?.valid && !regPincodeLoading && (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-slate-600 dark:text-slate-400 font-medium block mb-1">
                            State (Auto-Detected)
                          </label>
                          <input
                            type="text"
                            value={regState}
                            readOnly
                            className="w-full min-h-[42px] px-3 py-2 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl font-semibold text-xs text-emerald-950 dark:text-emerald-200 cursor-default"
                          />
                        </div>
                        <div>
                          <label className="text-slate-600 dark:text-slate-400 font-medium block mb-1">
                            Area / Locality <span className="text-rose-500">*</span>
                          </label>
                          <select
                            value={regArea}
                            onChange={(e) => setRegArea(e.target.value)}
                            className="w-full min-h-[42px] px-3 py-2 bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl font-medium text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                          >
                            {(regPincodeData.areas && regPincodeData.areas.length > 0
                              ? regPincodeData.areas
                              : [
                                  {
                                    name: regPincodeData.block || regPincodeData.city || 'Main Area',
                                    district: regPincodeData.district || '',
                                  },
                                ]
                            ).map((opt) => (
                              <option key={opt.name} value={opt.name}>
                                {opt.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {!doesCityMatchPincode(city, regPincodeData).matched ? (
                        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium">
                          <span>
                            Entered city does not match PIN {pincode} ({regPincodeData.city}, {regPincodeData.state}).
                          </span>
                          {regPincodeData.city && (
                            <button
                              type="button"
                              onClick={() => {
                                setCity(regPincodeData.city || regPincodeData.district || '');
                                setRegCityTouched(false);
                                setErrorMsg(null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px] whitespace-nowrap"
                            >
                              Use {regPincodeData.city}
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {regArea}, {city}, {regState} - {pincode}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Section 3: Employment & Income */}
                <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                    03. Income &amp; Eligibility Profile
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1.5">
                        Employment Type
                      </label>
                      <div className="relative">
                        <Briefcase className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <select
                          value={employmentType}
                          onChange={(e) => setEmploymentType(e.target.value as EmploymentOption)}
                          className="w-full min-h-[44px] pl-10 pr-3 py-2.5 bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                        >
                          <option value="Salaried">Salaried Employee</option>
                          <option value="Self Employed Professional">Self Employed</option>
                          <option value="Business Owner / MSME">Business / MSME</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1.5">
                        Monthly Net Income (₹)
                      </label>
                      <div className="relative">
                        <IndianRupee className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="number"
                          min={5000}
                          step={1000}
                          value={monthlySalary}
                          onChange={(e) => setMonthlySalary(e.target.value)}
                          placeholder="45000"
                          className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-semibold tabular-nums text-base sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                          required
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="text-slate-600 dark:text-slate-400 font-medium block mb-1.5">
                      Partner / Referral Code <span className="text-slate-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={referredByCode}
                      onChange={(e) => setReferredByCode(e.target.value.toUpperCase())}
                      placeholder="UF-RAH42"
                      className="w-full min-h-[42px] px-3.5 py-2 bg-slate-50/70 dark:bg-slate-800/50 border border-slate-300 dark:border-slate-700 rounded-xl font-mono uppercase text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                    />
                  </div>
                </div>

                {errorMsg && (
                  <div className="p-3 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200 border border-rose-200 dark:border-rose-800 rounded-xl text-xs font-medium space-y-2.5">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <p>{errorMsg}</p>
                    </div>
                    {duplicateAccountHint && (
                      <button
                        type="button"
                        onClick={() => {
                          const targetIdentifier = duplicateAccountHint.identifier;
                          setMode('login');
                          setLoginIdentifier(targetIdentifier);
                          setErrorMsg(null);
                          setDuplicateAccountHint(null);
                          void requestLoginOtp(targetIdentifier);
                        }}
                        className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5"
                      >
                        <span>Sign In with OTP Instead</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {/* Verification Channel Selector (clean single-purpose UI, zero technical clutter) */}
                {whatsappReady ? (
                  <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                      Verification Method
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setOtpChannel('whatsapp')}
                        className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                          otpChannel === 'whatsapp'
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-emerald-500'
                        }`}
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp OTP</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOtpChannel('email')}
                        className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                          otpChannel === 'email'
                            ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 border-slate-900 dark:border-amber-400 shadow-xs'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-slate-400'
                        }`}
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Email OTP</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {otpChannel === 'whatsapp'
                        ? `A 6-digit verification code will be sent via WhatsApp to +91 ${phone || 'your mobile'}.`
                        : 'A 6-digit verification code will be sent to your email address.'}
                    </p>
                  </div>
                ) : (
                  <div className="pt-2 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <Mail className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>A 6-digit security passcode will be sent to verify your email address.</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={regOtpBusy}
                  className="w-full min-h-[48px] py-3 px-4 bg-[#0B1736] hover:bg-[#132554] dark:bg-amber-400 dark:hover:bg-amber-300 disabled:opacity-60 text-white dark:text-slate-950 font-bold text-sm rounded-xl transition-colors flex items-center justify-center gap-2 shadow-sm"
                >
                  <span>
                    {regOtpBusy
                      ? 'Sending Verification Code...'
                      : otpChannel === 'whatsapp' && whatsappReady
                      ? 'Continue via WhatsApp OTP'
                      : 'Continue & Verify Email'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              /* Registration Step 2: Verification Gate */
              <form onSubmit={handleVerifyRegisterOtp} className="space-y-4 text-xs">
                <div className="pb-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <strong className="text-slate-900 dark:text-white text-sm block truncate">
                      {firstName.trim()} {lastName.trim()}
                    </strong>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate block">
                      {email.trim().toLowerCase()} · +91 {phone}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRegOtpStep(false);
                      setErrorMsg(null);
                    }}
                    className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    Edit Details
                  </button>
                </div>

                <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 rounded-xl text-slate-700 dark:text-slate-200 space-y-1">
                  <div className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {regSentChannel === 'whatsapp'
                        ? 'Passcode dispatched to WhatsApp'
                        : 'Passcode dispatched to your email'}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-600 dark:text-slate-300 block">
                    {regOtpDeliveryMsg ||
                      (regSentChannel === 'whatsapp'
                        ? `Enter the 6-digit code sent to +91 ${phone} (valid for 5 minutes).`
                        : regLiveDispatched
                        ? `Enter the 6-digit code sent to ${email.trim().toLowerCase()} (valid for 5 minutes).`
                        : `Enter the 6-digit code sent to ${email.trim().toLowerCase()} (check Inbox or Spam).`)}
                  </span>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-slate-700 dark:text-slate-300 font-semibold">
                      6-Digit Passcode
                    </label>
                    <button
                      type="button"
                      disabled={regOtpBusy || regResendSeconds > 0}
                      onClick={() => void sendRegistrationOtp()}
                      className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline disabled:opacity-50 inline-flex items-center gap-1 tabular-nums"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>{regResendSeconds > 0 ? `Resend in ${regResendSeconds}s` : 'Resend Code'}</span>
                    </button>
                  </div>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={regOtp}
                      onChange={(e) => setRegOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className="w-full min-h-[48px] pl-10 pr-4 py-2.5 bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold tabular-nums text-center text-lg tracking-[0.4em] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                      required
                    />
                  </div>
                </div>

                {errorMsg && (
                  <div className="p-2.5 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-xl text-xs font-medium">
                    {errorMsg}
                  </div>
                )}

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setRegOtpStep(false);
                      setErrorMsg(null);
                    }}
                    className="px-3.5 py-2.5 min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold text-xs inline-flex items-center gap-1.5"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back</span>
                  </button>
                  <button
                    type="submit"
                    disabled={regOtpBusy}
                    className="flex-1 min-h-[48px] py-3 px-4 bg-[#0B1736] hover:bg-[#132554] dark:bg-amber-400 dark:hover:bg-amber-300 disabled:opacity-60 text-white dark:text-slate-950 font-bold text-sm rounded-xl transition-colors flex items-center justify-center gap-2 shadow-sm"
                  >
                    <span>{regOtpBusy ? 'Verifying...' : 'Verify & Create Account'}</span>
                    <CheckCircle2 className="w-4 h-4" />
                  </button>
                </div>
              </form>
            )
          ) : !otpStep ? (
            <form onSubmit={handleSendOtp} className="space-y-4 text-xs">
              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1.5">
                  Registered Email Address or Mobile Number
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={loginIdentifier}
                    onChange={(e) => setLoginIdentifier(e.target.value)}
                    placeholder="name@example.com or 9876543210"
                    className="w-full min-h-[46px] pl-10 pr-3.5 py-2.5 bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 transition-colors"
                    required
                  />
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 block leading-relaxed">
                  Your account profile and loan records are securely saved. Sign in with a one-time passcode to continue.
                </span>
              </div>

              {whatsappReady && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                    Receive Passcode Via
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setOtpChannel('whatsapp')}
                      className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                        otpChannel === 'whatsapp'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp OTP</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOtpChannel('email')}
                      className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                        otpChannel === 'email'
                          ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 border-slate-900 dark:border-amber-400 shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Email OTP</span>
                    </button>
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800 rounded-xl text-xs space-y-2.5 font-medium">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <p>{errorMsg}</p>
                  </div>
                  {notFoundSwitchHint && (
                    <button
                      type="button"
                      onClick={() => {
                        const parsed = parseLoginIdentifier(loginIdentifier);
                        if (parsed?.cleanEmail) setEmail(parsed.cleanEmail);
                        if (parsed?.cleanPhone) setPhone(parsed.cleanPhone);
                        setMode('register');
                        setErrorMsg(null);
                        setNotFoundSwitchHint(false);
                      }}
                      className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5"
                    >
                      <span>Create New Account</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={otpBusy}
                className="w-full min-h-[48px] py-3 px-4 bg-[#0B1736] hover:bg-[#132554] dark:bg-amber-400 dark:hover:bg-amber-300 disabled:opacity-60 text-white dark:text-slate-950 font-bold text-sm rounded-xl transition-colors flex items-center justify-center gap-2 shadow-sm"
              >
                <span>
                  {otpBusy
                    ? 'Sending Passcode...'
                    : otpChannel === 'whatsapp' && whatsappReady
                    ? 'Continue via WhatsApp OTP'
                    : 'Send One-Time Passcode'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4 text-xs">
              <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 rounded-xl text-slate-700 dark:text-slate-200 space-y-1">
                <div className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {loginSentChannel === 'whatsapp'
                      ? 'Passcode delivered on WhatsApp'
                      : 'Passcode sent to your email'}
                  </span>
                </div>
                <span className="text-slate-600 dark:text-slate-300 block text-[11px] leading-relaxed">
                  {loginViaMobileHint
                    ? `Sent to the email linked with +91 ${loginViaMobileHint}: ${otpDeliveryMsg || resolvedLoginEmail} (valid for 5 minutes).`
                    : otpDeliveryMsg ||
                      (loginSentChannel === 'whatsapp'
                        ? `Enter the 6-digit code sent to +91 ${resolvedLoginMobile} (valid for 5 minutes).`
                        : otpLiveDispatched
                        ? `Enter the 6-digit code sent to ${resolvedLoginEmail || loginIdentifier} (valid for 5 minutes).`
                        : `Enter the 6-digit code sent to ${resolvedLoginEmail || loginIdentifier} (check Inbox or Spam).`)}
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-slate-700 dark:text-slate-300 font-semibold">
                    {loginSentChannel === 'whatsapp' ? '6-Digit WhatsApp Passcode' : '6-Digit Email Passcode'}
                  </label>
                  <button
                    type="button"
                    disabled={otpBusy || resendSeconds > 0}
                    onClick={() => void requestLoginOtp()}
                    className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline disabled:opacity-50 inline-flex items-center gap-1 tabular-nums"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{resendSeconds > 0 ? `Resend in ${resendSeconds}s` : 'Resend Code'}</span>
                  </button>
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full min-h-[48px] pl-10 pr-4 py-2.5 bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold tabular-nums text-center text-lg tracking-[0.4em] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                    required
                  />
                </div>
              </div>

              {errorMsg && (
                <div className="p-2.5 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-xl text-xs font-medium">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setOtpStep(false);
                    setErrorMsg(null);
                  }}
                  className="px-3.5 py-2.5 min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <button
                  type="submit"
                  disabled={otpBusy}
                  className="flex-1 min-h-[48px] py-3 px-4 bg-[#0B1736] hover:bg-[#132554] dark:bg-amber-400 dark:hover:bg-amber-300 disabled:opacity-60 text-white dark:text-slate-950 font-bold text-sm rounded-xl transition-colors flex items-center justify-center gap-2 shadow-sm"
                >
                  <span>{otpBusy ? 'Verifying...' : 'Verify & Sign In'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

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

        {/* Security & Encryption Footer */}
        <div className="bg-slate-50 dark:bg-slate-950 px-5 py-3 border-t border-slate-200/80 dark:border-slate-800 text-center text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2 shrink-0">
          <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>
            {isStandaloneAppContext()
              ? 'Installed App · Persistent Session · 256-Bit TLS Encrypted'
              : '256-Bit TLS Encrypted · RBI-Aligned Data Privacy'}
          </span>
        </div>
      </div>
    </div>
  );
};
