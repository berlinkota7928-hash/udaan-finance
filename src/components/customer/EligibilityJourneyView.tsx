import React, { useState, useEffect } from 'react';
import {
  LendingPartnerInfo,
  LendingPartnerName,
  LoanApplication,
  LoanType,
  RegisteredClient,
} from '../../types/loan';
import { getPartnersConfig, updateRegisteredClient, getShowLendingPartners, getWebsiteConfig } from '../../utils/storage';
import { shouldShowRbi } from '../../utils/presentationFilter';
import { submitEligibilityToUnderReview } from '../../utils/quickEligibilitySubmit';
import { formatINR } from '../../utils/formatters';
import { useLanguage } from '../../utils/i18n';
import { CibilBureauReportCard } from './FintechAppDrawers';
import { CreditFoirReadinessCard } from './LoanReadinessAndServicing';
import { KycDocumentWizard } from './KycDocumentWizard';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Gauge,
  IndianRupee,
  ShieldCheck,
} from 'lucide-react';

export type EligibilityTrackerStep = 'kyc' | 'cibil' | 'bank_selection';

interface EligibilityJourneyViewProps {
  client: RegisteredClient;
  clientApps: LoanApplication[];
  initialCibilScore: number;
  cibilEnabled?: boolean;
  activeStep?: EligibilityTrackerStep;
  onStepChange?: (step: EligibilityTrackerStep) => void;
  onCibilScoreChange?: (score: number) => void;
  onClientUpdated: (updated: RegisteredClient) => void;
  onBackHome: () => void;
  onOpenCibilTools: () => void;
  onViewLoanStatus: (appId?: string) => void;
  onApplyProduct: (
    loanType: LoanType,
    defaultAmount: number,
    partner: LendingPartnerName | 'Best Match'
  ) => void;
}

export const EligibilityJourneyView: React.FC<EligibilityJourneyViewProps> = ({
  client,
  clientApps,
  initialCibilScore,
  cibilEnabled = false,
  activeStep,
  onStepChange,
  onCibilScoreChange,
  onClientUpdated,
  onBackHome,
  onOpenCibilTools,
  onViewLoanStatus,
  onApplyProduct,
}) => {
  const { t } = useLanguage();
  const [internalStep, setInternalStep] = useState<EligibilityTrackerStep>('kyc');
  const rawStep = activeStep ?? internalStep;
  const step: EligibilityTrackerStep =
    !cibilEnabled && rawStep === 'cibil' ? 'bank_selection' : rawStep;
  const setStep = (next: EligibilityTrackerStep) => {
    const resolved: EligibilityTrackerStep =
      !cibilEnabled && next === 'cibil' ? 'bank_selection' : next;
    if (onStepChange) {
      onStepChange(resolved);
    } else {
      setInternalStep(resolved);
    }
  };

  const [partners] = useState<LendingPartnerInfo[]>(() =>
    getPartnersConfig().filter((p) => p.isActive !== false)
  );
  const [showPartners, setShowPartners] = useState<boolean>(() => getShowLendingPartners());

  useEffect(() => {
    const sync = () => setShowPartners(getShowLendingPartners());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  const [panInput, setPanInput] = useState<string>(client.panNumber || '');
  const [monthlyIncome, setMonthlyIncome] = useState<number>(client.monthlySalary || 35000);
  const [existingEmi, setExistingEmi] = useState<number>(
    clientApps[0]?.financials.existingActiveEmis ?? 0
  );
  const [employmentType, setEmploymentType] = useState<RegisteredClient['employmentType']>(
    client.employmentType || 'Salaried'
  );
  const [city, setCity] = useState<string>(client.city || 'Mumbai');
  const [preferredPartner, setPreferredPartner] = useState<LendingPartnerName | 'Best Match'>(
    client.preferredPartner || 'Best Match'
  );
  const [localScore, setLocalScore] = useState<number>(initialCibilScore || 710);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    setMonthlyIncome(client.monthlySalary || 35000);
    if (client.panNumber) setPanInput(client.panNumber);
    if (client.employmentType) setEmploymentType(client.employmentType);
    if (client.city) setCity(client.city);
    if (client.preferredPartner) setPreferredPartner(client.preferredPartner);
  }, [
    client.monthlySalary,
    client.panNumber,
    client.employmentType,
    client.city,
    client.preferredPartner,
  ]);

  useEffect(() => {
    if (initialCibilScore) setLocalScore(initialCibilScore);
  }, [initialCibilScore]);

  const effectiveScore = Math.max(500, Math.min(850, localScore || 710));
  const safeIncome = Math.max(10000, monthlyIncome);
  const foirPct = Math.min(95, Math.round((existingEmi / Math.max(15000, safeIncome)) * 100));
  const maxSafeEmi = Math.max(
    0,
    Math.round(safeIncome * (effectiveScore >= 700 ? 0.58 : 0.48) - existingEmi)
  );
  const estimatedLoanCap = Math.min(
    effectiveScore >= 720 ? 3500000 : effectiveScore >= 620 ? 1500000 : 750000,
    Math.max(25000, Math.round((maxSafeEmi * 24) / 25000) * 25000)
  );
  const matchedPartners = partners.filter((p) => effectiveScore >= p.minCibil);

  const handleScoreAdjust = (nextScore: number) => {
    setLocalScore(nextScore);
    onCibilScoreChange?.(nextScore);
  };

  const handleSaveEligibilityProfile = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSubmitError(null);
    const cleanPan = panInput.trim().toUpperCase();
    const updated = updateRegisteredClient(client.id, {
      panNumber: cleanPan.length >= 6 ? cleanPan : client.panNumber,
      monthlySalary: safeIncome,
      employmentType,
      city: city.trim() || client.city,
      preferredPartner,
      preApprovedLimit: Math.max(client.preApprovedLimit || 0, estimatedLoanCap),
    });
    if (updated) {
      onClientUpdated(updated);
      setSavedNotice(
        t(
          'Eligibility, KYC & Bank Selection preferences saved and synced.',
          'आपकी पात्रता, KYC और बैंक चयन जानकारी अपडेट हो गई है।'
        )
      );
      setTimeout(() => setSavedNotice(null), 3200);
    }
  };

  const handleSubmitFileForUnderReview = () => {
    setSubmitError(null);
    const cleanPan = panInput.trim().toUpperCase();
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPan)) {
      setSubmitError(
        t(
          'Please enter a valid 10-character PAN number (e.g., ABCDE1234F) to place your file Under Review.',
          'कृपया सही 10-अक्षरों का PAN नंबर (उदा. ABCDE1234F) दर्ज करें।'
        )
      );
      return;
    }
    const res = submitEligibilityToUnderReview({
      client,
      panNumber: cleanPan,
      monthlyIncome: safeIncome,
      existingEmi,
      cibilScore: effectiveScore,
      employmentType,
      city,
      requestedAmount: estimatedLoanCap,
      loanType: 'Personal Loan',
      preferredPartner,
    });
    if (!res.ok) {
      setSubmitError(
        t(
          `Existing file #${res.existingAppId} is currently ${res.existingStatus}. You can apply again only after it is Approved or Rejected.`,
          `आपकी पुरानी लोन फाइल #${res.existingAppId} अभी "${res.existingStatus}" में है — जब तक वह Approved या Rejected नहीं होती, नया लोन आवेदन नहीं कर सकते।`
        )
      );
      return;
    }
    const { updatedClient, application } = res;
    onClientUpdated(updatedClient);
    setSavedNotice(
      t(
        `File #${application.id} submitted! Status is now Under Review.`,
        `फाइल #${application.id} सबमिट हो गई है — अब Under Review में है।`
      )
    );
    onViewLoanStatus(application.id);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {savedNotice && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {submitError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-800 dark:text-rose-300">
          {submitError}
        </div>
      )}

      {/* ==================== STEP 1: KYC VERIFICATION & UPLOAD WIZARD ==================== */}
      {step === 'kyc' && (
        <div className="space-y-4">
          <KycDocumentWizard
            client={client}
            clientApps={clientApps}
            onClientUpdated={onClientUpdated}
            onApplyFirstLoan={() =>
              onApplyProduct('Personal Loan', estimatedLoanCap, preferredPartner)
            }
            onViewLoanStatus={onViewLoanStatus}
          />
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
            <button
              type="button"
              onClick={onBackHome}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t('Back to Offers', 'लोन ऑफर्स पर जाएं')}</span>
            </button>
            <button
              type="button"
              onClick={() => setStep(cibilEnabled ? 'cibil' : 'bank_selection')}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 border border-amber-500/60 text-slate-950 text-xs font-black flex items-center gap-1.5 transition-colors"
            >
              <span>
                {cibilEnabled
                  ? t('Next: CIBIL & Eligibility Parameters', 'अगला कदम: CIBIL व पात्रता जांच')
                  : showPartners
                  ? t('Next: Bank Selection & Apply', 'अगला कदम: बैंक चुनें व अप्लाई करें')
                  : t('Next: Confirm Profile & Apply', 'अगला कदम: प्रोफाइल कन्फर्म करें व अप्लाई करें')}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ==================== STEP 2: CIBIL BUREAU FACTORS & INCOME PARAMETERS ==================== */}
      {cibilEnabled && step === 'cibil' && (
        <div className="space-y-4 sm:space-y-5">
          {/* Interactive Eligibility Inputs + Live Summary */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 shadow-2xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  {t('Income, PAN & Credit Eligibility Parameters', 'आय, PAN और लोन पात्रता विकल्प')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {showPartners
                    ? shouldShowRbi(getWebsiteConfig())
                      ? t(
                          'Adjust income, existing EMIs or score posture to calculate instant loan eligibility across 8 RBI banks.',
                          'मासिक आय, वर्तमान EMI और PAN अपडेट करके तुरंत 8 RBI बैंकों में अपनी पात्रता देखें।'
                        )
                      : t(
                          'Adjust income, existing EMIs or score posture to calculate instant loan eligibility across 8 banks.',
                          'मासिक आय, वर्तमान EMI और PAN अपडेट करके तुरंत 8 बैंकों में अपनी पात्रता देखें।'
                        )
                    : t(
                        'Adjust income, existing EMIs or score posture to calculate your instant loan eligibility.',
                        'मासिक आय, वर्तमान EMI और PAN अपडेट करके तुरंत अपनी लोन पात्रता देखें।'
                      )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleSaveEligibilityProfile()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 border border-amber-500/60 text-slate-950 text-xs font-black shrink-0 transition-colors"
              >
                {t('Save & Recalculate', 'अपडेट और सेव करें')}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
              <div>
                <label className="text-slate-600 dark:text-slate-300 font-semibold block mb-1.5">
                  {t('PAN Card Number', 'PAN कार्ड नंबर')}
                </label>
                <input
                  type="text"
                  maxLength={10}
                  value={panInput}
                  onChange={(e) => setPanInput(e.target.value.toUpperCase())}
                  placeholder="ABCDE1234F"
                  className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-base sm:text-sm text-slate-900 dark:text-slate-100 uppercase focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="text-slate-600 dark:text-slate-300 font-semibold block mb-1.5">
                  {t('Monthly Net Income (₹)', 'मासिक इन-हैंड आय (₹)')}
                </label>
                <input
                  type="number"
                  min={10000}
                  step={5000}
                  value={monthlyIncome}
                  onChange={(e) => setMonthlyIncome(Math.max(10000, Number(e.target.value) || 15000))}
                  className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="text-slate-600 dark:text-slate-300 font-semibold block mb-1.5">
                  {t('Existing Monthly EMIs (₹)', 'पहले से चल रही EMI (₹)')}
                </label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={existingEmi}
                  onChange={(e) => setExistingEmi(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="text-slate-600 dark:text-slate-300 font-semibold block mb-1.5">
                  {t('Employment Type', 'रोजगार का प्रकार')}
                </label>
                <select
                  value={employmentType}
                  onChange={(e) => setEmploymentType(e.target.value as RegisteredClient['employmentType'])}
                  className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-semibold text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                >
                  <option value="Salaried">Salaried</option>
                  <option value="Self Employed Professional">Self Employed Professional</option>
                  <option value="Business Owner / MSME">Business Owner / MSME</option>
                </select>
              </div>
            </div>

            {/* Quick Income Presets + Score Simulator Band */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400 font-medium">{t('Quick Income:', 'जल्दी चुनें:')}</span>
                {[25000, 50000, 95000, 150000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMonthlyIncome(preset)}
                    className={`min-h-[34px] px-3 py-1 rounded-lg font-mono font-bold border transition-colors ${
                      monthlyIncome === preset
                        ? 'bg-amber-400 border-amber-500 text-slate-950'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-amber-400'
                    }`}
                  >
                    {formatINR(preset)}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400 font-medium">{t('CIBIL Band:', 'CIBIL स्कोर:')}</span>
                {[550, 650, 720, 780].map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => handleScoreAdjust(sc)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg font-mono font-bold border transition-colors ${
                      Math.abs(effectiveScore - sc) <= 20
                        ? 'bg-amber-400 border-amber-500 text-slate-950 shadow-2xs'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-amber-400'
                    }`}
                  >
                    {sc}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Computed 4-KPI Eligibility Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div className="p-3.5 rounded-xl bg-gradient-to-br from-[#FFFDF7] via-[#FFF6DC] to-[#FDE68A] dark:from-slate-900 dark:to-slate-950 border border-amber-300 dark:border-amber-500/40 text-slate-950 dark:text-white space-y-1">
                <span className="text-[11px] font-bold text-amber-900 dark:text-amber-300 block">
                  {t('Eligible Loan Cap', 'अधिकतम पात्र लोन')}
                </span>
                <strong className="font-mono text-lg sm:text-xl font-black text-slate-950 dark:text-amber-400 tabular-nums block">
                  {formatINR(estimatedLoanCap)}
                </strong>
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 space-y-1">
                <span className="text-[11px] text-emerald-700 dark:text-emerald-300 block">
                  {t('Max Safe Monthly EMI', 'सुरक्षित मासिक EMI')}
                </span>
                <strong className="font-mono text-lg sm:text-xl font-black text-emerald-800 dark:text-emerald-400 tabular-nums block">
                  {formatINR(maxSafeEmi)}/mo
                </strong>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  {t('FOIR Obligation Ratio', 'वर्तमान FOIR अनुपात')}
                </span>
                <strong className="font-mono text-lg sm:text-xl font-black text-slate-900 dark:text-slate-100 tabular-nums block">
                  {foirPct}% · {foirPct <= 45 ? t('Healthy', 'बेहतर') : t('Moderate', 'मध्यम')}
                </strong>
              </div>

              <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 space-y-1">
                {showPartners ? (
                  <>
                    <span className="text-[11px] text-amber-800 dark:text-amber-300 block">
                      {shouldShowRbi(getWebsiteConfig())
                        ? t('RBI Partners Matched', 'उपलब्ध RBI बैंक')
                        : t('Partners Matched', 'उपलब्ध पार्टनर')}
                    </span>
                    <strong className="font-mono text-lg sm:text-xl font-black text-slate-900 dark:text-slate-100 tabular-nums block">
                      {matchedPartners.length} / {partners.length}
                    </strong>
                  </>
                ) : (
                  <>
                    <span className="text-[11px] text-amber-800 dark:text-amber-300 block">
                      {t('Underwriting Desk', 'अंडरराइटिंग डेस्क')}
                    </span>
                    <strong className="font-mono text-lg sm:text-xl font-black text-slate-900 dark:text-slate-100 tabular-nums block">
                      {t('Active ✓', 'सक्रिय ✓')}
                    </strong>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* CIBIL Consumer Bureau Factors Report (Payment History, Credit Mix, Age of Accounts) */}
          <CibilBureauReportCard
            score={effectiveScore}
            panNumber={panInput}
            clientName={`${client.firstName} ${client.lastName}`}
            existingMonthlyEmi={existingEmi}
            activeLoanCount={clientApps.length}
            onCheckEligibility={() => setStep('bank_selection')}
          />

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <button
              type="button"
              onClick={onOpenCibilTools}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-amber-400 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Gauge className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>{t('Open Full CIBIL & EMI Calculators →', 'पूरा CIBIL व EMI कैलकुलेटर खोलें →')}</span>
            </button>

            <button
              type="button"
              onClick={() => setStep('bank_selection')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-xs transition-colors"
            >
              <span>{t('Next: Step 3 Bank Selection & Apply', 'अगला कदम: बैंक चुनें व अप्लाई करें')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ==================== STEP 3: BANK SELECTION & PROFILE CONFIRMATION ==================== */}
      {step === 'bank_selection' && (
        <div className="space-y-4 sm:space-y-5">
          {/* Live 8-Partner Pre-Match Matrix */}
          <CreditFoirReadinessCard
            income={safeIncome}
            existingEmis={existingEmi}
            cibilScore={effectiveScore}
            showCibil={cibilEnabled}
            panNumber={panInput}
            salaryBank={clientApps[0]?.financials.salaryCreditBank || 'Primary Salary / Savings Bank'}
            onApplyWithPartner={(partnerName) =>
              onApplyProduct('Personal Loan', estimatedLoanCap, partnerName)
            }
          />

          {/* Preferred Lender & Final Profile Confirmation */}
          <form
            onSubmit={handleSaveEligibilityProfile}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xs space-y-4 text-xs"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  {showPartners
                    ? t('Confirm Preferred Bank & Borrower Profile', 'पसंदीदा बैंक व प्रोफाइल कन्फर्म करें')
                    : t('Confirm Borrower Profile & Apply', 'प्रोफाइल कन्फर्म करें व अप्लाई करें')}
                </h2>
                <p className="text-slate-500 dark:text-slate-400">
                  {showPartners
                    ? t(
                        'Select your primary bank or let Udaan route your application to the fastest approval match.',
                        'अपना पसंदीदा बैंक चुनें या बेस्ट रेट वाले बैंक से तुरंत अप्रूवल पाएं।'
                      )
                    : t(
                        'Confirm your city and PAN details to submit directly to the Udaan Credit Underwriting Desk.',
                        'सीधे उड़ान क्रेडिट डेस्क पर आवेदन के लिए अपना शहर व PAN विवरण कन्फर्म करें।'
                      )}
                </p>
              </div>
              <span className="text-emerald-700 dark:text-emerald-400 font-bold inline-flex items-center gap-1 shrink-0">
                <BadgeCheck className="w-4 h-4" />
                <span>+91 {client.phone} · {client.kycStatus}</span>
              </span>
            </div>

            <div className={`grid grid-cols-1 ${showPartners ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-4`}>
              {showPartners && (
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1.5">
                    Preferred Banking Partner
                  </label>
                  <select
                    value={preferredPartner}
                    onChange={(e) =>
                      setPreferredPartner(e.target.value as LendingPartnerName | 'Best Match')
                    }
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-semibold text-slate-900 dark:text-slate-100 text-base sm:text-sm"
                  >
                    <option value="Best Match">Best Match (Auto-Route Top Rate)</option>
                    {partners.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1.5">City</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-semibold text-slate-900 dark:text-slate-100 text-base sm:text-sm"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1.5">PAN Card Number</label>
                <input
                  type="text"
                  maxLength={10}
                  value={panInput}
                  onChange={(e) => setPanInput(e.target.value.toUpperCase())}
                  className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-slate-900 dark:text-slate-100 uppercase text-base sm:text-sm"
                />
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>
                  {t(
                    'Disbursement bank account & live face selfie verification are collected securely in the Loan Application / Disbursal steps.',
                    'लोन किस बैंक खाते में चाहिए और लाइव सेल्फी वेरिफिकेशन आवेदन के समय सुरक्षित लिए जाते हैं।'
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setStep('kyc')}
                className="text-amber-800 dark:text-amber-400 hover:underline font-bold shrink-0 flex items-center gap-1"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>{t('Review KYC Docs →', 'KYC दस्तावेज़ देखें →')}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => setStep(cibilEnabled ? 'cibil' : 'kyc')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold flex items-center gap-1.5 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>
                  {cibilEnabled
                    ? t('Back to CIBIL & Factors', 'CIBIL रिपोर्ट पर वापस जाएं')
                    : t('Back to KYC Docs', 'KYC दस्तावेज़ पर वापस जाएं')}
                </span>
              </button>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="submit"
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-slate-700 border border-amber-300 dark:border-slate-700 text-amber-950 dark:text-amber-300 font-bold transition-colors"
                >
                  {showPartners
                    ? t('Save Bank Choice', 'बैंक प्राथमिकता सेव करें')
                    : t('Save Profile', 'प्रोफाइल सेव करें')}
                </button>
                {clientApps.length === 0 && (
                  <button
                    type="button"
                    onClick={handleSubmitFileForUnderReview}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center gap-1.5 transition-colors"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{t('Submit Eligibility (Under Review)', 'फाइल रिव्यू में भेजें')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onApplyProduct('Personal Loan', estimatedLoanCap, preferredPartner)
                  }
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black flex items-center gap-1.5"
                >
                  <IndianRupee className="w-4 h-4" />
                  <span>
                    {t(
                      `Apply Loan (${formatINR(estimatedLoanCap)}) →`,
                      `${formatINR(estimatedLoanCap)} लोन अप्लाई करें →`
                    )}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
