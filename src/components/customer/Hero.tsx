import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  Search,
  UserPlus,
  SlidersHorizontal,
  QrCode,
  Languages,
  Banknote,
  Zap,
  Briefcase,
} from 'lucide-react';
import { getPartnersConfig, getWebsiteConfig } from '../../utils/storage';
import { DEFAULT_WEBSITE_CONFIG } from '../../data/appConfig';
import { formatINR } from '../../utils/formatters';
import { PartnerLogo } from '../common/BankLogos';
import { MobileSlideTrack } from '../common/MobileSlideTrack';
import { LendingPartnerName, LoanType, WebsiteCmsConfig } from '../../types/loan';
import { useLanguage } from '../../utils/i18n';
import {
  isZeroProcessingFeeActive,
  sanitizeCustomerCopy,
  shouldShowPartners,
  shouldShowRbi,
} from '../../utils/presentationFilter';
import heroLuxuryImg from '../../assets/images/hero_fintech_luxury_1794483212902.jpg';

interface HeroProps {
  onOpenApply: () => void;
  onOpenRegister: () => void;
  onGoToTrack: () => void;
  onSelectPartner: (partnerName: string) => void;
  onQuickSelectProduct?: (loanType: LoanType, amount: number) => void;
}

type CibilBracket = 'prime' | 'standard' | 'inclusion';

export const Hero: React.FC<HeroProps> = ({
  onOpenApply,
  onOpenRegister,
  onGoToTrack,
  onSelectPartner,
  onQuickSelectProduct,
}) => {
  const { lang, setLang, t } = useLanguage();
  const [partners, setPartners] = useState(() =>
    getPartnersConfig().filter((p) => p.isActive !== false)
  );
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());

  useEffect(() => {
    const sync = () => {
      setPartners(getPartnersConfig().filter((p) => p.isActive !== false));
      setCms(getWebsiteConfig());
    };
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  // Interactive 2-Second Eligibility & Partner Estimator + Metallic Platinum Card Mode
  const [monthlyIncome, setMonthlyIncome] = useState<number>(65000);
  const [cibilBracket, setCibilBracket] = useState<CibilBracket>('prime');
  const [heroImgFailed, setHeroImgFailed] = useState<boolean>(false);
  const [heroCardMode, setHeroCardMode] = useState<'loan' | 'card'>('loan');

  const multiplier = cibilBracket === 'prime' ? 18 : cibilBracket === 'standard' ? 12 : 6;
  const maxCap = cibilBracket === 'prime' ? 5000000 : cibilBracket === 'standard' ? 3500000 : 1000000;
  const estimatedLimit = Math.min(
    maxCap,
    Math.max(25000, Math.round((monthlyIncome * multiplier) / 25000) * 25000)
  );

  const recommendedPartner: LendingPartnerName =
    cibilBracket === 'inclusion'
      ? monthlyIncome >= 35000
        ? 'Muthoot Finance'
        : 'Home Credit'
      : cibilBracket === 'standard'
      ? monthlyIncome >= 50000
        ? 'Piramal Finance'
        : 'TVS Credit'
      : monthlyIncome >= 80000
      ? 'Axis Bank'
      : 'Bajaj Finserv';

  const recommendedReason =
    cibilBracket === 'inclusion'
      ? '500+ CIBIL Inclusion Desk · Alternate Cashflow & Asset-Backed Approval in 2–8 Hrs'
      : cibilBracket === 'standard'
      ? 'Flexible Business & Salaried Underwriting · Sanction in 12–48 Hrs'
      : recommendedPartner === 'Axis Bank'
      ? 'Lowest Prime ROI starting 10.25% p.a. · Direct Retail Asset Hub'
      : 'Flexi Hybrid & Term Sanction · Instant 4–24 Hr Processing';

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-[#FFFBF0] via-[#FFFDF7] to-white dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 border-b border-amber-200/70 dark:border-slate-800">
      {/* Subtle Architectural Golden & Blue Ambient Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-0 w-[520px] h-[520px] rounded-full bg-amber-400/15 dark:bg-amber-400/5 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-40 -left-24 w-[420px] h-[420px] rounded-full bg-blue-500/10 dark:bg-blue-500/5 blur-3xl"
      />

      {/* Crisp Institutional Bar with Warm Golden Yellow Highlights */}
      <div className="relative bg-[#082958] dark:bg-slate-900 text-white border-b-2 border-amber-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="text-white">{cms.companyLegalName}</span>
            <span className="text-blue-300/60 hidden sm:inline" aria-hidden="true">|</span>
            <span className="font-mono text-amber-300 hidden sm:inline">
              Authorized Channel {cms.dsaCode}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-[11px] sm:text-xs text-blue-100">
            {shouldShowPartners(cms) && (
              <>
                <span>
                  {shouldShowRbi(cms) ? `${partners.length} RBI Partners` : `${partners.length} Credit Partners`}
                </span>
                <span className="text-blue-300/60" aria-hidden="true">·</span>
              </>
            )}
            <span className="font-semibold text-white">{cms.statMinCibil} Accepted</span>
            <span className="text-blue-300/60" aria-hidden="true">·</span>
            <span className="font-bold text-amber-300">
              {isZeroProcessingFeeActive(cms) ? '₹0 Zero Processing Fee' : `${cms.statAdvanceFee} Upfront`}
            </span>
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
              className="ml-1 px-2.5 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[11px] inline-flex items-center gap-1 transition-colors"
            >
              <Languages className="w-3 h-3" />
              <span>{lang === 'en' ? 'हिंदी' : 'English'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-12 space-y-8 sm:space-y-10">
        {/* 12-Col Real Bank Hero Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left Column */}
          <div
            className={`${
              cms.showHeroEligibilityEstimator !== false ? 'lg:col-span-7' : 'lg:col-span-12'
            } flex flex-col justify-between space-y-6`}
          >
            <div className="space-y-4">
              <div className="flex items-center gap-2.5 text-xs font-extrabold text-amber-700 dark:text-amber-400 tracking-wide uppercase">
                <span className="inline-block w-7 h-1 bg-amber-400 rounded-full" aria-hidden="true" />
                <span>{sanitizeCustomerCopy(cms.heroEyebrow, cms)}</span>
              </div>

              <h1 className="text-[28px] sm:text-4xl lg:text-[44px] font-black tracking-tight text-[#082958] dark:text-white text-balance leading-[1.12]">
                {sanitizeCustomerCopy(cms.heroTitle, cms)}
              </h1>

              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
                {shouldShowPartners(cms)
                  ? sanitizeCustomerCopy(cms.heroSubtitle, cms)
                  : `${cms.companyLegalName} offers transparent digital loans starting at 500+ CIBIL${isZeroProcessingFeeActive(cms) ? ' with ₹0 Processing Fee' : ''} and direct bank account credit.`}
              </p>

              {/* Clean Banking Assurance Line */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span className="text-amber-700 dark:text-amber-400 font-extrabold">
                  {isZeroProcessingFeeActive(cms) ? '₹0 Processing Fee' : 'Transparent Fee Charter'}
                </span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                <span>2–24 Hr Direct Sanction</span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                <span>100% Digital Paperless KYC</span>
              </div>
            </div>

            {/* Clear Bank CTAs: Vibrant Golden Yellow Apply + Royal Navy Check Limit + Clean Login */}
            <div className="space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenApply}
                  className="w-full sm:w-auto min-h-[48px] px-6 py-3 bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-400 hover:from-amber-300 hover:to-yellow-300 text-slate-950 font-black text-sm rounded-xl shadow-md shadow-amber-500/20 transition-all flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <span>
                    {cms.heroDirectApplyLabel && cms.heroDirectApplyLabel !== 'Direct Loan Apply'
                      ? cms.heroDirectApplyLabel
                      : t('Apply for Loan', 'लोन के लिए अप्लाई करें')}
                  </span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>

                {cms.showHeroSecondaryCta !== false && (
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('udaan_open_credit_card'))}
                    className="w-full sm:w-auto min-h-[48px] px-5 py-3 bg-[#082958] hover:bg-[#0B3570] dark:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold text-sm rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 whitespace-nowrap border border-[#082958] dark:border-amber-400/40"
                  >
                    <CreditCard className="w-4 h-4 shrink-0 text-amber-400" />
                    <span>
                      {cms.heroSecondaryCtaLabel && cms.heroSecondaryCtaLabel !== 'Check Credit Limit'
                        ? cms.heroSecondaryCtaLabel
                        : t('Check Credit Limit', 'क्रेडिट लिमिट जांचें')}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onOpenRegister}
                  className="w-full sm:w-auto min-h-[48px] px-5 py-3 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-slate-800 text-[#082958] dark:text-white font-bold text-sm rounded-xl border border-amber-300 dark:border-slate-700 hover:border-amber-400 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    {cms.heroPrimaryCtaLabel && cms.heroPrimaryCtaLabel !== 'Register & Open Loan App'
                      ? cms.heroPrimaryCtaLabel
                      : t('Customer Login / Register', 'कस्टमर लॉगिन / रजिस्टर')}
                  </span>
                </button>
              </div>

              {(cms.showHeroTrackLink !== false || cms.showHeroVerifyLink !== false) && (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {cms.showHeroTrackLink !== false && (
                    <button
                      type="button"
                      onClick={onGoToTrack}
                      className="inline-flex items-center gap-1.5 text-[#082958] dark:text-amber-300 hover:underline whitespace-nowrap"
                    >
                      <Search className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>
                        {cms.heroTrackLabel && cms.heroTrackLabel !== 'Track Existing File'
                          ? cms.heroTrackLabel
                          : t('Track Application Status', 'आवेदन स्टेटस जांचें')}
                      </span>
                    </button>
                  )}
                  {cms.showHeroVerifyLink !== false && (
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new CustomEvent('udaan_open_verifier'))}
                      className="inline-flex items-center gap-1.5 text-[#082958] dark:text-amber-300 hover:underline whitespace-nowrap"
                    >
                      <QrCode className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>
                        {cms.heroVerifyLabel && cms.heroVerifyLabel !== 'Verify Sanction Letter'
                          ? cms.heroVerifyLabel
                          : t('Verify Sanction Letter', 'सैंक्शन लेटर जांचें')}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Partner Strip (only if enabled by Admin) */}
            {cms.showLendingPartners === true && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Authorized Lending Partners ({partners.length} Desks)
                  </span>
                  <span className="text-[11px]">{t('Select a bank to check options', 'बैंक चुनें')}</span>
                </div>
                <MobileSlideTrack
                  itemCount={partners.length}
                  breakpoint="sm"
                  desktopClassName="sm:grid sm:grid-cols-4 sm:gap-2.5"
                  mobileGapClass="gap-2.5"
                  label={t('Slide 8 Partners', '8 पार्टनर्स स्लाइड करें')}
                  compactHeader
                >
                  {partners.map((partner) => (
                    <button
                      key={partner.id}
                      type="button"
                      onClick={() => onSelectPartner(partner.name)}
                      className="w-[58vw] max-w-[215px] snap-start shrink-0 sm:w-auto sm:max-w-none min-h-[52px] p-2.5 bg-slate-50 dark:bg-white hover:bg-slate-100 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-[#082958] transition-colors text-left flex items-center justify-between gap-2 overflow-hidden"
                    >
                      <div className="min-w-0 w-full scale-95 origin-left">
                        <PartnerLogo partner={partner.name} size="sm" variant="full" />
                      </div>
                    </button>
                  ))}
                </MobileSlideTrack>
              </div>
            )}
          </div>

          {/* Right Column (5 cols): Elevated Golden-Accented Estimator & Metallic Card Preview */}
          {cms.showHeroEligibilityEstimator !== false && (
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-2xl border border-amber-300/80 dark:border-slate-700 shadow-lg shadow-amber-950/5 overflow-hidden flex flex-col justify-between">
              {/* Architectural Banking Banner + Mode Toggle */}
              <div className="relative h-32 sm:h-36 overflow-hidden bg-[#082958] border-b-[3px] border-amber-400">
                {!heroImgFailed ? (
                  <img
                    src={heroLuxuryImg}
                    alt="Udaan Finance Private Limited Banking Desk"
                    className="w-full h-full object-cover opacity-75"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                  />
                ) : (
                  <div className="w-full h-full bg-[#082958]" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#082958] via-[#082958]/75 to-transparent" />
                <div className="absolute top-3 right-4 flex items-center gap-1 p-0.5 rounded-lg bg-black/40 backdrop-blur-sm border border-amber-400/30">
                  <button
                    type="button"
                    onClick={() => setHeroCardMode('loan')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                      heroCardMode === 'loan'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-blue-100 hover:text-white'
                    }`}
                  >
                    Loan Limit
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeroCardMode('card')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                      heroCardMode === 'card'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-blue-100 hover:text-white'
                    }`}
                  >
                    Platinum Card
                  </button>
                </div>
                <div className="absolute bottom-3 left-5 right-5">
                  <span className="text-[11px] font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                    {heroCardMode === 'loan' ? (
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                    ) : (
                      <CreditCard className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {heroCardMode === 'loan'
                        ? 'Quick Eligibility Estimate'
                        : 'Udaan Infinite · Lifetime Free'}
                    </span>
                  </span>
                  <h2 className="text-base sm:text-lg font-extrabold text-white leading-tight mt-0.5">
                    {heroCardMode === 'card'
                      ? 'Platinum Credit Card Preview'
                      : shouldShowPartners(cms)
                      ? 'Check Your Approximate Loan Limit'
                      : 'Instant Soft Eligibility Check (Zero Impact)'}
                  </h2>
                </div>
              </div>

              {heroCardMode === 'loan' ? (
                /* Loan Eligibility Controls */
                <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="hero-income-range" className="text-slate-700 dark:text-slate-300 font-semibold">
                          Monthly Net Income
                        </label>
                        <span className="font-mono font-black text-base text-[#082958] dark:text-amber-300 tabular-nums">
                          {formatINR(monthlyIncome)}/mo
                        </span>
                      </div>
                      <input
                        id="hero-income-range"
                        type="range"
                        min={15000}
                        max={300000}
                        step={5000}
                        value={monthlyIncome}
                        onChange={(e) => setMonthlyIncome(Number(e.target.value))}
                        className="w-full h-2 bg-amber-100 dark:bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-500"
                      />
                      <div className="flex justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        <span>₹15,000</span>
                        <span>₹1.5L</span>
                        <span>₹3,00,000</span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-xs text-slate-700 dark:text-slate-300 font-semibold block">
                        Approximate CIBIL Score
                      </span>
                      <div className="grid grid-cols-3 gap-1.5 p-1 bg-amber-50/70 dark:bg-slate-950 rounded-xl border border-amber-200/80 dark:border-slate-800">
                        {[
                          { id: 'prime', label: '720+ Prime' },
                          { id: 'standard', label: '600–719' },
                          { id: 'inclusion', label: '500–599 Low' },
                        ].map((opt) => {
                          const active = cibilBracket === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setCibilBracket(opt.id as CibilBracket)}
                              className={`min-h-[38px] px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                                active
                                  ? 'bg-amber-400 text-slate-950 font-black shadow-2xs'
                                  : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Warm Golden-Ivory Eligible Limit Result Box */}
                  <div className="p-4 rounded-xl bg-gradient-to-br from-amber-50/90 via-[#FFFDF5] to-white dark:from-slate-950 dark:to-slate-900 border border-amber-300/80 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-slate-700 dark:text-slate-300 font-bold">
                        Estimated Eligible Limit
                      </span>
                      <span className="text-2xl sm:text-3xl font-black font-mono text-[#082958] dark:text-amber-300 tabular-nums">
                        {formatINR(estimatedLimit)}
                      </span>
                    </div>

                    <div className="pt-2.5 border-t border-amber-200/70 dark:border-slate-800 flex items-center justify-between gap-3">
                      {cms.showLendingPartners === true ? (
                        <div className="bg-white rounded-lg px-2.5 py-1 border border-slate-200 dark:border-transparent shrink-0">
                          <PartnerLogo partner={recommendedPartner} size="sm" variant="full" />
                        </div>
                      ) : (
                        <span className="text-[11px] font-extrabold text-amber-800 dark:text-amber-300 shrink-0">
                          Direct Bank Desk
                        </span>
                      )}
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug text-right">
                        {recommendedReason}
                      </p>
                    </div>
                  </div>

                  {/* Clear Action Link */}
                  <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      Zero CIBIL impact preview
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onSelectPartner(cms.showLendingPartners === true ? recommendedPartner : 'Best Match')
                      }
                      className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                    >
                      <span>Proceed with {formatINR(estimatedLimit)}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                /* Metallic Platinum Visa Card Preview Mode */
                <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                  <div className="relative rounded-2xl p-5 text-white bg-gradient-to-br from-[#07152B] via-[#102A54] to-[#061124] border border-[#C89D3C]/50 shadow-lg overflow-hidden">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-10 -top-12 w-40 h-40 rounded-full bg-[#C89D3C]/20 blur-2xl"
                    />
                    <div className="relative space-y-5">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="text-base font-black tracking-tight text-white">udaan</span>
                          <span className="ml-2 text-[10px] font-bold uppercase tracking-widest text-[#E6BE68]">
                            Platinum
                          </span>
                        </div>
                        <span className="text-[11px] font-mono font-bold tracking-widest text-blue-100">
                          VISA Infinite
                        </span>
                      </div>

                      {/* Gold EMV Chip & Contactless Icon */}
                      <div className="flex items-center justify-between">
                        <div className="w-10 h-7 rounded-md bg-gradient-to-br from-[#F3D78A] via-[#C89D3C] to-[#9B7320] border border-amber-200/40 flex items-center justify-center">
                          <div className="w-6 h-4 border border-slate-900/30 rounded-xs grid grid-cols-2" />
                        </div>
                        <span className="text-[11px] font-semibold text-emerald-300">
                          ₹0 Joining &amp; Annual Fee
                        </span>
                      </div>

                      <div className="font-mono text-base sm:text-lg tracking-[0.2em] text-white/95 tabular-nums">
                        4532 &nbsp;•••• &nbsp;•••• &nbsp;4912
                      </div>

                      <div className="flex items-end justify-between text-[11px]">
                        <div>
                          <span className="text-blue-200/70 uppercase block text-[9px]">Pre-Approved Limit</span>
                          <span className="font-mono font-extrabold text-[#E6BE68] text-sm tabular-nums">
                            Up to ₹5,00,000
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-blue-200/70 uppercase block text-[9px]">Valid Thru</span>
                          <span className="font-mono font-bold text-white tabular-nums">12/31</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span className="block font-extrabold text-[#082958] dark:text-[#E6BE68]">5% Back</span>
                      <span>Shopping &amp; Fuel</span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span className="block font-extrabold text-[#082958] dark:text-[#E6BE68]">50 Days</span>
                      <span>Interest-Free</span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span className="block font-extrabold text-emerald-700 dark:text-emerald-400">₹0 Fee</span>
                      <span>Lifetime Free</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('udaan_open_credit_card'))}
                    className="w-full min-h-[44px] px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm rounded-xl transition-colors flex items-center justify-center gap-2"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Check Your Exact Credit Limit</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Color-Coded 4-Product Banking Grid */}
        {cms.showHeroProductGrid !== false && (() => {
          const activeCards = (
            cms.heroProductCards && cms.heroProductCards.length > 0
              ? cms.heroProductCards
              : DEFAULT_WEBSITE_CONFIG.heroProductCards || []
          ).filter((c) => c.isEnabled !== false);
          if (activeCards.length === 0) return null;
          const iconMap = {
            'Personal Loan': Banknote,
            'Instant Cash Loan': Zap,
            'Business Loan': Briefcase,
            'Credit Card': CreditCard,
          } as Record<string, typeof Banknote>;
          const styleMap: Record<
            string,
            { cardBg: string; iconBg: string; limitText: string; ctaText: string }
          > = {
            'Personal Loan': {
              cardBg:
                'bg-gradient-to-br from-blue-50/85 via-white to-white dark:from-blue-950/40 dark:via-slate-900 dark:to-slate-900 border-blue-200/80 dark:border-blue-900/60 hover:border-[#082958]',
              iconBg: 'bg-[#082958] text-white dark:bg-blue-600',
              limitText: 'text-[#082958] dark:text-blue-300',
              ctaText: 'text-[#082958] dark:text-blue-300',
            },
            'Instant Cash Loan': {
              cardBg:
                'bg-gradient-to-br from-amber-50/90 via-white to-white dark:from-amber-950/35 dark:via-slate-900 dark:to-slate-900 border-amber-200/80 dark:border-amber-900/60 hover:border-amber-600',
              iconBg: 'bg-amber-500 text-slate-950',
              limitText: 'text-amber-800 dark:text-amber-300',
              ctaText: 'text-amber-800 dark:text-amber-300',
            },
            'Business Loan': {
              cardBg:
                'bg-gradient-to-br from-indigo-50/85 via-white to-white dark:from-indigo-950/40 dark:via-slate-900 dark:to-slate-900 border-indigo-200/80 dark:border-indigo-900/60 hover:border-indigo-600',
              iconBg: 'bg-indigo-700 text-white dark:bg-indigo-600',
              limitText: 'text-indigo-800 dark:text-indigo-300',
              ctaText: 'text-indigo-800 dark:text-indigo-300',
            },
            'Credit Card': {
              cardBg:
                'bg-gradient-to-br from-emerald-50/85 via-white to-white dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-900 border-emerald-200/80 dark:border-emerald-900/60 hover:border-emerald-600',
              iconBg: 'bg-emerald-700 text-white dark:bg-emerald-600',
              limitText: 'text-emerald-800 dark:text-emerald-300',
              ctaText: 'text-emerald-800 dark:text-emerald-300',
            },
          };
          return (
            <div className="pt-2 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm sm:text-base font-extrabold text-[#082958] dark:text-white">
                  {cms.heroProductGridHeading && cms.heroProductGridHeading !== 'Choose Your Credit Product'
                    ? cms.heroProductGridHeading
                    : t('Banking & Loan Services', 'हमारी लोन और कार्ड सेवाएं')}
                </h2>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {cms.heroProductGridSubheading && cms.heroProductGridSubheading !== 'Tap any option to start'
                    ? cms.heroProductGridSubheading
                    : t('Select a service to proceed', 'आगे बढ़ने के लिए विकल्प चुनें')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {activeCards.map((card) => {
                  const CardIcon = iconMap[card.loanType] || Banknote;
                  const cardTheme = styleMap[card.loanType] || styleMap['Personal Loan'];
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => {
                        if (card.loanType === 'Credit Card') {
                          window.dispatchEvent(new CustomEvent('udaan_open_credit_card'));
                        } else if (onQuickSelectProduct) {
                          onQuickSelectProduct(card.loanType, card.defaultAmount || 300000);
                        } else {
                          onOpenApply();
                        }
                      }}
                      className={`text-left p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 group shadow-2xs ${cardTheme.cardBg}`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 shadow-2xs ${cardTheme.iconBg}`}>
                            <CardIcon className="w-4 h-4" />
                          </div>
                          <span className={`text-xs font-mono font-extrabold tabular-nums ${cardTheme.limitText}`}>
                            {card.limit}
                          </span>
                        </div>
                        <div>
                          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                            {card.title}
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                            {card.sub}
                          </p>
                        </div>
                      </div>
                      <span className={`text-xs font-extrabold inline-flex items-center gap-1 group-hover:underline ${cardTheme.ctaText}`}>
                        <span>{t('Select', 'चुनें')}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Warm Sunlit Golden-Ivory 4-Column Bank Key Facts Ribbon */}
        <div className="rounded-2xl bg-gradient-to-r from-[#FFF9E6] via-white to-[#FFF7DB] dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 text-slate-900 dark:text-white border border-amber-300/90 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-amber-200/80 dark:divide-slate-800">
            <div className="p-4 sm:p-5">
              <span className="block text-xl sm:text-2xl font-black font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                {cms.statSanctionsTotal}
              </span>
              <span className="text-xs text-slate-700 dark:text-slate-300 font-semibold mt-0.5 block">
                Cumulative Sanctions Facilitated
              </span>
            </div>
            <div className="p-4 sm:p-5">
              <span className="block text-xl sm:text-2xl font-black font-mono text-[#082958] dark:text-white tabular-nums">
                {cms.statTat}
              </span>
              <span className="text-xs text-slate-700 dark:text-slate-300 font-semibold mt-0.5 block">
                Direct Digital Decision TAT
              </span>
            </div>
            <div className="p-4 sm:p-5">
              <span className="block text-xl sm:text-2xl font-black font-mono text-[#082958] dark:text-amber-300 tabular-nums">
                {cms.statMinCibil}
              </span>
              <span className="text-xs text-slate-700 dark:text-slate-300 font-semibold mt-0.5 block">
                Inclusive Credit Eligibility
              </span>
            </div>
            <div className="p-4 sm:p-5">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="text-xl sm:text-2xl font-black font-mono text-[#082958] dark:text-white tabular-nums">
                  {isZeroProcessingFeeActive(cms) ? '₹0 Fee' : cms.statAdvanceFee}
                </span>
              </div>
              <span className="text-xs text-slate-700 dark:text-slate-300 font-semibold mt-0.5 block">
                {isZeroProcessingFeeActive(cms) ? 'Zero Processing Fee Everywhere' : 'Zero Upfront Cash Guarantee'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
