import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Calendar,
  Check,
  ChevronRight,
  CreditCard,
  Edit3,
  Pencil,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AppAdminConfig,
  LendingPartnerName,
  LoanType,
  RegisteredClient,
} from '../../types/loan';
import { updateRegisteredClient } from '../../utils/storage';
import { formatINR } from '../../utils/formatters';
import { useLanguage } from '../../utils/i18n';

type CardFlowStep = 'intro' | 'name' | 'dob' | 'pan' | 'confirm' | 'result';

interface CreditCardLimitCheckerProps {
  client?: RegisteredClient | null;
  appConfig: AppAdminConfig;
  showPartners: boolean;
  isOpen: boolean;
  onToggleOpen: (nextOpen: boolean) => void;
  onClientUpdated?: (updated: RegisteredClient) => void;
  hideEntryCard?: boolean;
  onApplyProduct: (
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

export const CreditCardLimitChecker: React.FC<CreditCardLimitCheckerProps> = ({
  client,
  appConfig,
  showPartners,
  isOpen,
  onToggleOpen,
  onClientUpdated,
  hideEntryCard = false,
  onApplyProduct,
}) => {
  const { t } = useLanguage();

  const ccMinLimit = Math.max(5000, appConfig.creditCardMinLimit ?? 25000);
  const ccMaxLimit = Math.max(ccMinLimit, appConfig.creditCardMaxLimit ?? 500000);
  const ccProduct = appConfig.loanProducts.find((p) => p.id === 'prod-credit-card');
  const ccPartner = (showPartners
    ? ccProduct?.defaultPartner || 'Axis Bank'
    : 'Best Match') as LendingPartnerName | 'Best Match';
  const cardBrandTitle =
    appConfig.creditCardDefaultPartner || 'Udaan Platinum Card';

  const initialFullName = client
    ? `${client.firstName || ''} ${client.lastName || ''}`.trim()
    : '';

  const [step, setStep] = useState<CardFlowStep>('intro');
  const [fullName, setFullName] = useState<string>(initialFullName);
  const [dob, setDob] = useState<string>('');
  const [pan, setPan] = useState<string>((client?.panNumber || '').toUpperCase());
  const [consentAccepted, setConsentAccepted] = useState<boolean>(true);
  const [showConsentInfo, setShowConsentInfo] = useState<boolean>(false);

  // PAN edit bottom sheet (matches clean modal sheet UX)
  const [isPanSheetOpen, setIsPanSheetOpen] = useState<boolean>(false);
  const [panDraft, setPanDraft] = useState<string>('');
  const [panAttemptsLeft, setPanAttemptsLeft] = useState<number>(3);
  const [panSheetError, setPanSheetError] = useState<string | null>(null);

  // Income & Limit calculation state (Final Result step)
  const [monthlyIncome, setMonthlyIncome] = useState<number>(client?.monthlySalary || 45000);
  const [employmentType, setEmploymentType] = useState<RegisteredClient['employmentType']>(
    client?.employmentType || 'Salaried'
  );
  const [existingEmis, setExistingEmis] = useState<number>(0);

  useEffect(() => {
    if (!isOpen) {
      setStep('intro');
      return;
    }
    setFullName((prev) => prev || initialFullName);
    setPan((prev) => prev || (client?.panNumber || '').toUpperCase());
    setMonthlyIncome((prev) => prev || client?.monthlySalary || 45000);
    setEmploymentType(client?.employmentType || 'Salaried');
  }, [isOpen, initialFullName, client?.panNumber, client?.monthlySalary, client?.employmentType]);

  const computeEligibleCardLimit = () => {
    const netIncome = Math.max(8000, Number(monthlyIncome) || 35000);
    const disposable = Math.max(5000, netIncome - (Number(existingEmis) || 0) * 0.5);
    const mult =
      employmentType === 'Business Owner / MSME'
        ? 3.4
        : employmentType === 'Salaried'
        ? 3.1
        : 2.7;
    const raw = Math.round((disposable * mult) / 5000) * 5000;
    return Math.min(ccMaxLimit, Math.max(ccMinLimit, raw));
  };

  const liveLimitPreview = computeEligibleCardLimit();

  const dobCheck = isValidDobString(dob);
  const isNameValid = fullName.trim().replace(/\s+/g, ' ').length >= 2;
  const isPanValid = PAN_REGEX.test(pan.trim().toUpperCase());

  const openPanEditSheet = () => {
    setPanDraft(pan);
    setPanSheetError(null);
    setIsPanSheetOpen(true);
  };

  const handleConfirmPanSheet = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = panDraft.trim().toUpperCase();
    if (!PAN_REGEX.test(cleaned)) {
      setPanSheetError(t('Enter a valid 10-character PAN (e.g. ABCDE1234F)', 'सही 10-अक्षर का PAN नंबर डालें'));
      return;
    }
    if (cleaned !== pan && panAttemptsLeft > 0) {
      setPanAttemptsLeft((c) => Math.max(0, c - 1));
    }
    setPan(cleaned);
    setIsPanSheetOpen(false);
  };

  const handleProceedToResult = () => {
    if (!consentAccepted) return;
    // Persist Name & PAN back to client profile when signed in and KYC isn't locked
    if (client && client.kycStatus !== 'Verified') {
      const parts = fullName.trim().replace(/\s+/g, ' ').split(' ');
      const firstName = parts[0] || client.firstName;
      const lastName = parts.slice(1).join(' ');
      const updated = updateRegisteredClient(client.id, {
        firstName,
        lastName,
        panNumber: pan.trim().toUpperCase(),
      });
      if (updated && onClientUpdated) onClientUpdated(updated);
    }
    setStep('result');
  };

  const handleStepBack = () => {
    if (step === 'intro') {
      onToggleOpen(false);
    } else if (step === 'name') {
      setStep('intro');
    } else if (step === 'dob') {
      setStep('name');
    } else if (step === 'pan') {
      setStep('dob');
    } else if (step === 'confirm') {
      setStep('pan');
    } else if (step === 'result') {
      setStep('confirm');
    }
  };

  const renderUdaanVirtualCard = (options?: {
    showEditButton?: boolean;
    attachedPanFooter?: boolean;
  }) => {
    const showEditBtn = options?.showEditButton ?? false;
    const attachedPanFooter = options?.attachedPanFooter ?? false;

    return (
      <div className="w-full max-w-[360px] mx-auto">
        <div
          className={`relative overflow-hidden bg-gradient-to-br from-[#07142B] via-[#0F274F] to-[#0A3A2E] text-white p-5 sm:p-6 shadow-xl border border-amber-400/35 ${
            attachedPanFooter ? 'rounded-t-2xl' : 'rounded-2xl'
          } aspect-[1.62/1] flex flex-col justify-between`}
        >
          {/* Subtle geometric card sheen */}
          <div className="pointer-events-none absolute -right-12 -top-10 w-44 h-44 rounded-full bg-gradient-to-br from-amber-300/20 to-emerald-400/10 blur-xl" />
          <div className="pointer-events-none absolute right-5 bottom-12 w-24 h-24 rounded-full border border-white/10" />
          <div className="pointer-events-none absolute right-9 bottom-16 w-16 h-16 rounded-full border border-amber-300/15" />

          {/* Top Row: Udaan Brand + Card Tier */}
          <div className="relative flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#FDE047] via-[#FBBF24] to-[#D97706] text-[#07142B] flex items-center justify-center font-black text-xs shadow-xs">
                U
              </div>
              <div className="leading-none">
                <span className="text-sm font-black tracking-tight text-white block">
                  udaan
                </span>
                <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-amber-300/90">
                  Finance
                </span>
              </div>
            </div>
            <span className="text-[10px] font-semibold tracking-wide text-slate-200/90 text-right truncate max-w-[150px]">
              {cardBrandTitle}
            </span>
          </div>

          {/* Card Chip */}
          <div className="relative flex items-center gap-2 my-auto pt-2">
            <div className="w-9 h-7 rounded-md bg-gradient-to-br from-amber-200 via-amber-400 to-amber-600/90 border border-amber-100/50 opacity-90" />
            <span className="text-[10px] font-mono tracking-widest text-emerald-300/90 uppercase">
              RuPay · UPI Credit
            </span>
          </div>

          {/* Bottom Row: Cardholder Name + DOB + Edit Button */}
          <div className="relative flex items-end justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              {fullName.trim() ? (
                <p className="text-sm sm:text-[15px] font-bold tracking-wide text-white truncate">
                  {fullName.trim()}
                </p>
              ) : (
                <p className="text-xs font-medium text-white/40 tracking-wide">
                  {t('Cardholder Name', 'कार्डधारक का नाम')}
                </p>
              )}
              {dob.trim() && (
                <p className="text-xs font-mono text-amber-200/95 tabular-nums tracking-wider">
                  {dob.trim()}
                </p>
              )}
            </div>

            {showEditBtn && (
              <button
                type="button"
                onClick={() => setStep('name')}
                className="min-h-[34px] px-3 py-1 rounded-full bg-white text-slate-950 hover:bg-amber-50 font-bold text-xs inline-flex items-center gap-1.5 shadow-sm shrink-0 transition-colors"
              >
                <Pencil className="w-3 h-3" />
                <span>{t('Edit', 'बदलें')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Attached PAN Footer Strip (Screenshot 2) */}
        {attachedPanFooter && (
          <div className="bg-slate-50 dark:bg-slate-800/90 border-x border-b border-slate-200 dark:border-slate-700 rounded-b-2xl px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm">
              <span className="font-semibold text-slate-500 dark:text-slate-400">PAN</span>
              <strong className="font-mono font-extrabold text-slate-900 dark:text-white tracking-wider uppercase">
                {pan || '----------'}
              </strong>
            </div>
            <button
              type="button"
              onClick={openPanEditSheet}
              aria-label="Edit PAN number"
              className="min-w-[38px] min-h-[38px] rounded-xl hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors"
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

  return (
    <div id={hideEntryCard ? undefined : 'check-credit-limit-section'}>
      {/* Compact Entry Card on Home (100% Udaan Finance, clean & uncluttered) */}
      {!hideEntryCard && (
        <div className="rounded-2xl bg-gradient-to-br from-[#07142B] via-[#0B1E3E] to-[#122952] text-white p-4 sm:p-5 border border-amber-400/35 shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#FDE047] via-[#FBBF24] to-[#D97706] text-[#07142B] flex items-center justify-center shrink-0 shadow-sm">
              <CreditCard className="w-6 h-6" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                <span className="text-amber-300">
                  {appConfig.creditCardBadgeText || 'Lifetime Free · ₹0 Joining Fee'}
                </span>
                <span className="text-white/30">·</span>
                <span className="text-slate-300">{cardBrandTitle}</span>
              </div>
              <h3 className="text-sm sm:text-base font-black text-white">
                {appConfig.creditCardProgramTitle ||
                  t(
                    'Udaan Lifetime Free Credit Card & Instant Limit',
                    'उड़ान लाइफटाइम फ्री क्रेडिट कार्ड और इंस्टेंट लिमिट'
                  )}
              </h3>
              <p className="text-xs text-slate-300 tabular-nums">
                {appConfig.creditCardCashbackText || '5% Cashback on Shopping, Fuel & Dining'} ·{' '}
                {formatINR(ccMinLimit)} – {formatINR(ccMaxLimit)} ·{' '}
                {appConfig.creditCardAnnualFeeText || '₹0 Annual Fee'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setStep('intro');
              onToggleOpen(true);
            }}
            className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 bg-gradient-to-r from-[#FDE047] via-[#FBBF24] to-[#D97706] hover:brightness-105 text-[#07142B] text-xs font-black rounded-xl shrink-0 transition-all shadow-sm flex items-center justify-center gap-2"
          >
            <CreditCard className="w-4 h-4" />
            <span>
              {appConfig.creditCardCtaLabel ||
                t('Check Credit Limit →', 'क्रेडिट लिमिट जांचें →')}
            </span>
          </button>
        </div>
      </div>
      )}

      {/* Focused Step-by-Step Udaan Credit Card Experience Modal (Clean UX from Screenshots) */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Udaan Finance Credit Card Limit Check"
        >
          <div className="relative w-full sm:max-w-[440px] h-[94dvh] sm:h-auto sm:max-h-[90dvh] bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
            {/* Minimal Top Navigation Bar */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <button
                type="button"
                onClick={handleStepBack}
                aria-label="Go Back"
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-300 flex items-center justify-center transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <div className="text-center">
                <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200 block">
                  {t('Udaan Credit Card', 'उड़ान क्रेडिट कार्ड')}
                </span>
                {step !== 'intro' && (
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    {step === 'name'
                      ? t('Step 1 of 4 · Name', 'चरण 1/4 · नाम')
                      : step === 'dob'
                      ? t('Step 2 of 4 · Date of Birth', 'चरण 2/4 · जन्म तिथि')
                      : step === 'pan'
                      ? t('Step 3 of 4 · PAN', 'चरण 3/4 · PAN नंबर')
                      : step === 'confirm'
                      ? t('Step 4 of 4 · Confirm', 'चरण 4/4 · पुष्टि')
                      : t('Instant Card Limit Ready', 'क्रेडिट लिमिट तैयार')}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => onToggleOpen(false)}
                aria-label="Close"
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-900 text-slate-500 dark:text-slate-400 flex items-center justify-center transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body Content */}
            <div className="flex-1 overflow-y-auto flex flex-col">
              {/* STEP 0: CLEAN INTRO SPLASH (Screenshot 4 — 100% Udaan Finance) */}
              {step === 'intro' && (
                <div className="flex-1 flex flex-col justify-between bg-gradient-to-b from-white via-emerald-50/40 to-emerald-100/70 dark:from-slate-950 dark:via-slate-950 dark:to-emerald-950/35 px-6 pt-8 pb-6 text-center">
                  <div className="space-y-4 my-auto">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{appConfig.creditCardBadgeText || 'Lifetime Free · ₹0 Joining Fee'}</span>
                    </span>

                    <h2 className="text-3xl sm:text-[34px] font-serif font-bold tracking-tight leading-[1.15] text-emerald-950 dark:text-emerald-100">
                      {t(
                        'Cashback everywhere, everytime — straight to your bank',
                        'हर खर्च पर कैशबैक, हर बार सीधे आपके खाते में'
                      )}
                    </h2>

                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-xs mx-auto leading-relaxed">
                      {appConfig.creditCardCashbackText ||
                        '5% Cashback on Shopping, Fuel & Dining'} ·{' '}
                      {appConfig.creditCardAnnualFeeText || '₹0 Joining & ₹0 Annual Fee'}
                    </p>

                    {/* Clean Udaan Cashback Wallet Visual */}
                    <div className="pt-4 flex justify-center">
                      <div className="relative w-52 h-32 rounded-2xl bg-gradient-to-br from-[#07142B] to-[#0E2B4E] border border-amber-400/50 shadow-xl p-4 flex flex-col justify-between text-left text-white">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black tracking-tight text-amber-300">
                            UDAAN CARD
                          </span>
                          <Wallet className="w-4 h-4 text-emerald-300" />
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-300 block">
                            {t('Pre-Approved Limit Up To', 'अधिकतम क्रेडिट लिमिट')}
                          </span>
                          <strong className="text-lg font-black font-mono text-white tabular-nums">
                            {formatINR(ccMaxLimit)}
                          </strong>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-6 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setStep('name')}
                      className="w-full min-h-[50px] py-3 rounded-full bg-gradient-to-r from-[#FDE047] via-[#FBBF24] to-[#D97706] hover:brightness-105 text-[#07142B] font-black text-sm shadow-md transition-all flex items-center justify-center gap-2"
                    >
                      <span>{t('Check My Credit Limit', 'मेरी क्रेडिट लिमिट जांचें')}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {t('Zero CIBIL impact · Takes 30 seconds', 'CIBIL स्कोर पर कोई असर नहीं · मात्र 30 सेकंड')}
                    </p>
                  </div>
                </div>
              )}

              {/* STEP 1: NAME AS PER PAN (Screenshot 3) */}
              {step === 'name' && (
                <div className="flex-1 flex flex-col justify-between px-6 pt-6 pb-6">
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
                        className="w-full text-center text-2xl sm:text-[26px] font-extrabold text-slate-900 dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-600 bg-transparent border-0 border-b-2 border-slate-200 dark:border-slate-800 focus:border-amber-500 focus:outline-none pb-2 transition-colors"
                      />
                    </div>
                  </div>

                  <div className="pt-6">
                    <button
                      type="button"
                      disabled={!isNameValid}
                      onClick={() => setStep('dob')}
                      className={`w-full min-h-[50px] py-3 rounded-full font-black text-sm transition-all ${
                        isNameValid
                          ? 'bg-gradient-to-r from-[#FDE047] via-[#FBBF24] to-[#D97706] text-[#07142B] shadow-md hover:brightness-105'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {t('Next', 'आगे बढ़ें')}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 2: DATE OF BIRTH (Screenshot 5) */}
              {step === 'dob' && (
                <div className="flex-1 flex flex-col justify-between px-6 pt-6 pb-6">
                  <div className="space-y-8">
                    {renderUdaanVirtualCard({ showEditButton: true })}

                    <div className="text-center space-y-3">
                      <label
                        htmlFor="udaan-cc-dob"
                        className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 block"
                      >
                        {t('Enter your date of birth', 'अपनी जन्म तिथि दर्ज करें')}
                      </label>

                      <div className="flex items-center justify-center gap-2 max-w-[280px] mx-auto border-b-2 border-slate-200 dark:border-slate-800 focus-within:border-amber-500 pb-2 transition-colors">
                        <input
                          id="udaan-cc-dob"
                          type="text"
                          inputMode="numeric"
                          autoFocus
                          maxLength={10}
                          value={dob}
                          onChange={(e) => setDob(formatDobInput(e.target.value))}
                          placeholder="DD/MM/YYYY"
                          className="w-full text-center text-2xl sm:text-[26px] font-extrabold font-mono tabular-nums tracking-wider text-slate-900 dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-600 bg-transparent border-0 focus:outline-none"
                        />
                        <label
                          className="relative min-w-[38px] min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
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
                      className={`w-full min-h-[50px] py-3 rounded-full font-black text-sm transition-all ${
                        dobCheck.valid
                          ? 'bg-gradient-to-r from-[#FDE047] via-[#FBBF24] to-[#D97706] text-[#07142B] shadow-md hover:brightness-105'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {t('Next', 'आगे बढ़ें')}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 3: PAN NUMBER (Screenshot 6) */}
              {step === 'pan' && (
                <div className="flex-1 flex flex-col justify-between px-6 pt-6 pb-6">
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
                        onChange={(e) => setPan(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                        placeholder={t('Enter your PAN number', 'PAN नंबर लिखें')}
                        className="w-full text-center text-2xl sm:text-[26px] font-extrabold font-mono uppercase tracking-widest text-slate-900 dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-600 placeholder:font-sans placeholder:tracking-normal placeholder:normal-case placeholder:text-xl bg-transparent border-0 border-b-2 border-slate-200 dark:border-slate-800 focus:border-amber-500 focus:outline-none pb-2 transition-colors"
                      />
                      {pan.length === 10 && !isPanValid && (
                        <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                          {t('Invalid PAN format (example: ABCDE1234F)', 'सही PAN फॉर्मेट दर्ज करें (जैसे ABCDE1234F)')}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pt-6 space-y-3">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{t('Zero CIBIL impact · Trusted across India', 'CIBIL पर कोई असर नहीं · पूरे भारत में विश्वसनीय')}</span>
                    </p>
                    <button
                      type="button"
                      disabled={!isPanValid}
                      onClick={() => setStep('confirm')}
                      className={`w-full min-h-[50px] py-3 rounded-full font-black text-sm transition-all ${
                        isPanValid
                          ? 'bg-gradient-to-r from-[#FDE047] via-[#FBBF24] to-[#D97706] text-[#07142B] shadow-md hover:brightness-105'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {t('Next', 'आगे बढ़ें')}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 4: CONFIRM YOUR DETAILS (Screenshot 2) */}
              {step === 'confirm' && (
                <div className="flex-1 flex flex-col justify-between px-6 pt-5 pb-6">
                  <div className="space-y-5">
                    <h2 className="text-2xl sm:text-[26px] font-serif font-bold text-center text-emerald-950 dark:text-emerald-100 leading-tight">
                      {t('Confirm your details', 'अपने विवरण की पुष्टि करें')}
                    </h2>

                    {renderUdaanVirtualCard({
                      showEditButton: true,
                      attachedPanFooter: true,
                    })}
                  </div>

                  <div className="pt-6 space-y-4">
                    {/* Consent Checkbox */}
                    <div className="space-y-2">
                      <label className="flex items-start gap-3 cursor-pointer text-left">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={consentAccepted}
                          onClick={() => setConsentAccepted((p) => !p)}
                          className={`mt-0.5 w-5 h-5 rounded flex items-center justify-center shrink-0 transition-colors ${
                            consentAccepted
                              ? 'bg-emerald-600 text-white'
                              : 'border-2 border-slate-300 dark:border-slate-600 bg-transparent'
                          }`}
                        >
                          {consentAccepted && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </button>
                        <span className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {t(
                            'I agree to the T&Cs of TransUnion CIBIL & Experian and explicitly consent to Udaan Finance checking my credit eligibility.',
                            'मैं TransUnion CIBIL और Experian की शर्तों से सहमत हूँ और उड़ान फाइनेंस को अपनी क्रेडिट कार्ड लिमिट जांचने की अनुमति देता हूँ।'
                          )}{' '}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              setShowConsentInfo((p) => !p);
                            }}
                            className="font-bold underline text-slate-800 dark:text-amber-300"
                          >
                            {showConsentInfo ? t('Hide', 'छुपाएं') : t('Read More', 'और पढ़ें')}
                          </button>
                        </span>
                      </label>

                      {showConsentInfo && (
                        <p className="pl-8 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          {t(
                            'This is a soft inquiry used solely to compute your pre-approved Udaan Finance Credit Card limit. It does not reduce your credit score.',
                            'यह केवल आपकी प्री-अप्रूव्ड क्रेडिट लिमिट देखने के लिए सॉफ्ट चेक है। इससे आपके CIBIL स्कोर में कोई कमी नहीं आती।'
                          )}
                        </p>
                      )}
                    </div>

                    {/* Bureau Trust Row */}
                    <div className="space-y-1.5 pt-1 text-center">
                      <div className="flex items-center justify-center gap-5 text-xs font-extrabold tracking-tight">
                        <span className="text-sky-700 dark:text-sky-400">
                          CIBIL <span className="text-[9px] font-medium text-slate-400">TransUnion</span>
                        </span>
                        <span className="text-slate-300 dark:text-slate-700">|</span>
                        <span className="text-indigo-700 dark:text-indigo-400">experian</span>
                      </div>
                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center justify-center gap-1.5">
                        <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>{t('Your credit score will not be affected', 'आपके क्रेडिट स्कोर पर कोई असर नहीं होगा')}</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={!consentAccepted}
                      onClick={handleProceedToResult}
                      className={`w-full min-h-[50px] py-3 rounded-full font-black text-sm transition-all ${
                        consentAccepted
                          ? 'bg-gradient-to-r from-[#FDE047] via-[#FBBF24] to-[#D97706] text-[#07142B] shadow-md hover:brightness-105'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {t('Proceed', 'आगे बढ़ें')}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 5: INSTANT LIMIT RESULT & APPLY */}
              {step === 'result' && (
                <div className="flex-1 flex flex-col justify-between px-6 pt-5 pb-6 space-y-5">
                  <div className="space-y-4">
                    {/* Pre-Approved Limit Card */}
                    <div className="rounded-2xl bg-gradient-to-br from-[#07142B] via-[#0F274F] to-[#0A3A2E] text-white p-5 border border-amber-400/40 shadow-lg space-y-3">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-amber-300 uppercase tracking-wider">
                          {t('Eligible Credit Card Limit', 'स्वीकृत संभावित लिमिट')}
                        </span>
                        <span className="font-mono text-slate-300 uppercase">{pan}</span>
                      </div>
                      <div className="text-3xl font-black font-mono text-white tabular-nums">
                        {formatINR(liveLimitPreview)}
                      </div>
                      <p className="text-xs text-slate-200 leading-relaxed">
                        {appConfig.creditCardCashbackText || '5% Cashback on Shopping, Fuel & Dining'} ·{' '}
                        {appConfig.creditCardAnnualFeeText || '₹0 Joining & ₹0 Annual Fee'}
                      </p>
                      <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-emerald-300 font-semibold">
                        <span>{fullName}</span>
                        <span>{cardBrandTitle}</span>
                      </div>
                    </div>

                    {/* Fine-tune Income / EMIs to update Limit live */}
                    <div className="space-y-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-800 dark:text-slate-200">
                          {t('Adjust Monthly Income for Exact Limit', 'सटीक लिमिट के लिए मासिक आय चुनें')}
                        </span>
                        <button
                          type="button"
                          onClick={() => setStep('confirm')}
                          className="text-[11px] font-bold text-amber-700 dark:text-amber-400 inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>{t('Edit PAN/DOB', 'PAN बदलें')}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                            {t('Monthly Net Income (₹)', 'मासिक शुद्ध आय (₹)')}
                          </label>
                          <input
                            type="number"
                            min={10000}
                            step={5000}
                            value={monthlyIncome}
                            onChange={(e) => setMonthlyIncome(Number(e.target.value) || 0)}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold tabular-nums text-sm"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                            {t('Existing Monthly EMIs (₹)', 'मौजूदा मासिक EMI (₹)')}
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={1000}
                            value={existingEmis}
                            onChange={(e) => setExistingEmis(Math.max(0, Number(e.target.value) || 0))}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold tabular-nums text-sm"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                          {t('Employment Type', 'रोजगार का प्रकार')}
                        </label>
                        <select
                          value={employmentType}
                          onChange={(e) =>
                            setEmploymentType(e.target.value as RegisteredClient['employmentType'])
                          }
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold text-sm"
                        >
                          <option value="Salaried">Salaried</option>
                          <option value="Self Employed Professional">Self Employed</option>
                          <option value="Business Owner / MSME">Business Owner / MSME</option>
                        </select>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {appConfig.creditCardEligibilityNote ||
                        t(
                          'Instant soft limit check · Zero CIBIL impact · Direct digital card issuance',
                          'तुरंत लिमिट जांच · CIBIL पर कोई असर नहीं · सीधा डिजिटल कार्ड अप्लाई'
                        )}
                    </p>
                  </div>

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        onToggleOpen(false);
                        onApplyProduct('Credit Card', liveLimitPreview, ccPartner);
                      }}
                      className="w-full min-h-[50px] py-3 rounded-full bg-gradient-to-r from-[#FDE047] via-[#FBBF24] to-[#D97706] hover:brightness-105 text-[#07142B] font-black text-sm shadow-md transition-all flex items-center justify-center gap-2"
                    >
                      <span>
                        {t(
                          `Apply for Credit Card (${formatINR(liveLimitPreview)}) →`,
                          `क्रेडिट कार्ड अप्लाई करें (${formatINR(liveLimitPreview)}) →`
                        )}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* PAN EDIT BOTTOM SHEET OVERLAY (Matches Screenshot 1) */}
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
                      className="w-full text-center text-2xl sm:text-[26px] font-extrabold font-mono uppercase tracking-widest text-slate-900 dark:text-white bg-transparent border-0 border-b-2 border-slate-200 dark:border-slate-700 focus:border-amber-500 focus:outline-none pb-1.5"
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
                    className="w-full min-h-[48px] py-3 rounded-full bg-gradient-to-r from-[#FDE047] via-[#FBBF24] to-[#D97706] hover:brightness-105 text-[#07142B] font-black text-sm shadow-sm"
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
