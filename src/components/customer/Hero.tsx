import React, { useState, useEffect } from 'react';
import { ArrowRight, CheckCircle2, CreditCard, ShieldCheck, Search, UserPlus, SlidersHorizontal, QrCode, Languages } from 'lucide-react';
import { getPartnersConfig, getWebsiteConfig } from '../../utils/storage';
import { formatINR } from '../../utils/formatters';
import { PartnerLogo } from '../common/BankLogos';
import { MobileSlideTrack } from '../common/MobileSlideTrack';
import { LendingPartnerName, WebsiteCmsConfig } from '../../types/loan';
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
}

type CibilBracket = 'prime' | 'standard' | 'inclusion';

export const Hero: React.FC<HeroProps> = ({
  onOpenApply,
  onOpenRegister,
  onGoToTrack,
  onSelectPartner,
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

  // Interactive 2-Second Eligibility & Partner Estimator
  const [monthlyIncome, setMonthlyIncome] = useState<number>(65000);
  const [cibilBracket, setCibilBracket] = useState<CibilBracket>('prime');
  const [heroImgFailed, setHeroImgFailed] = useState<boolean>(false);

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
    <section className="relative overflow-hidden bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
      <div className="absolute inset-0 bg-gradient-to-b from-amber-50/45 via-white to-white dark:from-amber-950/15 dark:via-slate-950 dark:to-slate-950 pointer-events-none" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-12 space-y-6 sm:space-y-8">
        {/* Clean Unboxed Institutional Header Strip */}
        <div className="pb-3 sm:pb-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
            <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{cms.companyLegalName}</span>
            <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">·</span>
            <span className="font-mono text-slate-700 dark:text-slate-300 font-semibold hidden sm:inline">
              Official DSA Code {cms.dsaCode}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-400">
            {shouldShowPartners(cms) && (
              <>
                <span>
                  {shouldShowRbi(cms) ? `${partners.length} RBI Partners` : `${partners.length} Credit Partners`}
                </span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
              </>
            )}
            <span className="text-emerald-800 dark:text-emerald-400 font-semibold">{cms.statMinCibil} Accepted</span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
            <span className="font-bold text-emerald-700 dark:text-emerald-400">
              {isZeroProcessingFeeActive(cms) ? '₹0 Zero Processing Fee' : `${cms.statAdvanceFee} Upfront`}
            </span>
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
              className="ml-1 px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 hover:bg-amber-200 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-300 font-bold text-[11px] inline-flex items-center gap-1"
            >
              <Languages className="w-3 h-3" />
              <span>{lang === 'en' ? 'हिंदी में देखें' : 'View in English'}</span>
            </button>
          </div>
        </div>

        {/* Heart-Connecting Brand Tagline Strip */}
        <div className="px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300/80 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
          <span className="font-extrabold text-amber-950 dark:text-amber-200 tracking-tight">
            “{sanitizeCustomerCopy(cms.brandTagline, cms)}”
          </span>
          <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-400">
            {isZeroProcessingFeeActive(cms)
              ? 'Zero Processing Fee (₹0) · Single-File Digital Approval'
              : 'Single-File Safety · Transparent Terms & Fast Sanction'}
          </span>
        </div>

        {/* 12-Col Hero Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
          {/* Left Column (7 cols) */}
          <div className="lg:col-span-7 flex flex-col justify-between space-y-5 sm:space-y-6">
            <div className="space-y-3 sm:space-y-4">
              <p className="text-[11px] sm:text-xs font-bold text-amber-800 dark:text-amber-400 tracking-wide uppercase">
                {sanitizeCustomerCopy(cms.heroEyebrow, cms)}
              </p>

              <h1 className="text-[28px] sm:text-4xl lg:text-[48px] font-black tracking-tight text-slate-900 dark:text-white text-balance leading-[1.1]">
                {sanitizeCustomerCopy(cms.heroTitle, cms)}
              </h1>

              <p className="text-sm sm:text-base lg:text-lg text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
                {shouldShowPartners(cms)
                  ? sanitizeCustomerCopy(cms.heroSubtitle, cms)
                  : `${cms.companyLegalName} structures your credit dossier through transparent digital underwriting${isZeroProcessingFeeActive(cms) ? ' with Zero Processing Fee (₹0)' : ''} — delivering fast paperless approvals starting at 500+ CIBIL.`}
              </p>
            </div>

            {/* CTAs - Dominant Full-Width Mobile Primary + Compact Secondary Row */}
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
              <button
                onClick={onOpenRegister}
                className="w-full sm:w-auto min-h-[48px] px-5 sm:px-6 py-3 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm rounded-xl shadow-xs transition-colors flex items-center justify-center gap-2 border border-amber-500/40 whitespace-nowrap active:scale-[0.99]"
              >
                <UserPlus className="w-4 h-4 text-slate-950" />
                <span>{t('Register & Open Loan App', 'रजिस्टर करें और लोन ऐप खोलें')}</span>
              </button>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5">
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('udaan_open_credit_card'))}
                  className="min-h-[46px] sm:min-h-[48px] px-3 sm:px-4 py-2.5 sm:py-3 bg-[#94E218] hover:bg-[#85D40C] text-[#112B04] font-black text-xs sm:text-sm rounded-xl border border-[#7ED312] shadow-xs transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <CreditCard className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('Credit Limit', 'क्रेडिट लिमिट')}</span>
                </button>

                <button
                  onClick={onOpenApply}
                  className="min-h-[46px] sm:min-h-[48px] px-2.5 sm:px-4 py-2.5 sm:py-3 bg-gradient-to-r from-[#FFFDF7] via-[#FFF6D6] to-[#FDE68A] dark:from-slate-800 dark:to-slate-800 hover:from-[#FEF3C7] hover:to-[#FCD34D] dark:hover:bg-slate-700 text-amber-950 dark:text-amber-300 font-bold text-xs sm:text-sm rounded-xl border border-amber-300 dark:border-amber-600/40 shadow-2xs transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <span>{t('Direct Apply', 'डायरेक्ट अप्लाई')}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-amber-800 dark:text-amber-400" />
                </button>

                <button
                  onClick={onGoToTrack}
                  className="min-h-[46px] sm:min-h-[48px] px-2.5 sm:px-4 py-2.5 sm:py-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-xs sm:text-sm rounded-xl border border-slate-300 dark:border-slate-700 transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <Search className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>{t('Track File', 'फाइल ट्रैक')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('udaan_open_verifier'))}
                  className="min-h-[46px] sm:min-h-[48px] px-2.5 sm:px-4 py-2.5 sm:py-3 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-900 dark:text-emerald-300 font-bold text-xs sm:text-sm rounded-xl border border-emerald-300 dark:border-emerald-800 transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <QrCode className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>{t('Verify Letter', 'लेटर जांचें')}</span>
                </button>
              </div>
            </div>

            {/* All 8 Official Lending Partner Vector Logos (Slide on Mobile, Grid on Desktop) */}
            {cms.showLendingPartners === true && (
              <div className="pt-4 sm:pt-5 border-t border-slate-200 dark:border-slate-800 space-y-2.5 sm:space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Authorized Lending Partners ({partners.length} Desks)
                  </span>
                  <span className="text-[11px]">{t('Tap any bank to apply', 'अप्लाई करने के लिए टैप करें')}</span>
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
                      className="w-[58vw] max-w-[215px] snap-start shrink-0 sm:w-auto sm:max-w-none min-h-[52px] sm:min-h-[54px] p-2.5 bg-slate-50/90 dark:bg-white hover:bg-amber-50 dark:hover:bg-amber-50 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-amber-400 transition-all text-left flex items-center justify-between gap-2 group overflow-hidden"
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

          {/* Right Column (5 cols): Executive Image + Live 2-Second Eligibility Estimator */}
          <div className="lg:col-span-5 bg-gradient-to-br from-[#FFFDF8] via-[#FFF8E6] to-[#FEF3C7]/70 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900 text-slate-900 dark:text-white rounded-2xl border border-amber-300/90 dark:border-amber-500/30 shadow-xl overflow-hidden flex flex-col justify-between">
            {/* Compact Architectural Backdrop Header */}
            <div className="relative h-36 sm:h-40 overflow-hidden bg-slate-900">
              {!heroImgFailed ? (
                <img
                  src={heroLuxuryImg}
                  alt="Udaan Finance Private Limited Executive Credit Office"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-slate-900 to-slate-800" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/65 to-slate-950/20" />
              <div className="absolute bottom-3 left-5 right-5 flex items-end justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>2-Second Eligibility Estimator</span>
                  </span>
                  <h2 className="text-base sm:text-lg font-extrabold text-white leading-tight mt-0.5">
                    {shouldShowPartners(cms)
                      ? 'Instant Limit & Best Partner Match'
                      : 'Instant Limit & Pre-Approved Check'}
                  </h2>
                </div>
              </div>
            </div>

            {/* Interactive Controls */}
            <div className="p-5 space-y-5 flex-1 flex flex-col justify-between">
              <div className="space-y-4">
                {/* Monthly Income Slider */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="hero-income-range" className="text-amber-950 dark:text-slate-300 font-semibold">
                      Your Monthly Net Income
                    </label>
                    <span className="font-mono font-black text-base text-amber-900 dark:text-amber-400 tabular-nums">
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
                    className="w-full h-2 bg-amber-200/80 dark:bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-600 dark:accent-amber-400"
                  />
                  <div className="flex justify-between text-[10px] font-mono text-amber-900/70 dark:text-slate-400">
                    <span>₹15,000</span>
                    <span>₹1.5L</span>
                    <span>₹3,00,000</span>
                  </div>
                </div>

                {/* CIBIL Profile Selector */}
                <div className="space-y-2">
                  <span className="text-xs text-amber-950 dark:text-slate-300 font-semibold block">
                    Approximate CIBIL / Credit Score
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 p-1 bg-white/90 dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-slate-800">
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
                          className={`min-h-[40px] px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-gradient-to-r from-[#F59E0B] via-[#FBBF24] to-[#F59E0B] text-slate-950 shadow-xs border border-amber-500/40'
                              : 'text-slate-700 dark:text-slate-300 hover:text-amber-950 dark:hover:text-white hover:bg-amber-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Dynamic Eligibility Output */}
              <div className="p-4 rounded-xl bg-white/95 dark:bg-slate-900 border border-amber-300/80 dark:border-slate-800 space-y-3 shadow-xs">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] text-amber-900/75 dark:text-slate-400 font-semibold">
                    Estimated Eligible Limit
                  </span>
                  <span className="text-2xl sm:text-3xl font-black font-mono text-amber-950 dark:text-amber-400 tabular-nums">
                    {formatINR(estimatedLimit)}
                  </span>
                </div>

                <div className="pt-2.5 border-t border-amber-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
                  {cms.showLendingPartners === true ? (
                    <div className="bg-white rounded-lg px-2.5 py-1.5 border border-amber-100 dark:border-transparent shrink-0">
                      <PartnerLogo partner={recommendedPartner} size="sm" variant="full" />
                    </div>
                  ) : (
                    <div className="bg-amber-50 dark:bg-slate-800 rounded-lg px-2.5 py-1.5 border border-amber-200 dark:border-slate-700 shrink-0">
                      <span className="text-[11px] font-extrabold text-amber-950 dark:text-amber-300">
                        Direct Sanction Desk
                      </span>
                    </div>
                  )}
                  <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug text-right">
                    {recommendedReason}
                  </p>
                </div>
              </div>

              {/* Direct Claim Action */}
              <button
                type="button"
                onClick={() =>
                  onSelectPartner(cms.showLendingPartners === true ? recommendedPartner : 'Best Match')
                }
                className="w-full min-h-[48px] px-5 py-3 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm rounded-xl transition-colors flex items-center justify-center gap-2 shadow-sm"
              >
                <span>
                  {cms.showLendingPartners === true
                    ? `Apply for ${formatINR(estimatedLimit)} via ${recommendedPartner}`
                    : `Apply for ${formatINR(estimatedLimit)} Now`}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column Quantitative Proof Row below Hero Split */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 pt-2">
          <div className="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
            <span className="block text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums">
              {cms.statSanctionsTotal}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-400 font-medium mt-0.5 block">
              Cumulative Sanctions Facilitated
            </span>
          </div>
          <div className="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
            <span className="block text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums">
              {cms.statTat}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-400 font-medium mt-0.5 block">
              Direct NBFC &amp; Bank Decision TAT
            </span>
          </div>
          <div className="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
            <span className="block text-xl sm:text-2xl font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
              {cms.statMinCibil}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-400 font-medium mt-0.5 block">
              Dedicated Credit Inclusion Desk
            </span>
          </div>
          <div className="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums">
                {isZeroProcessingFeeActive(cms) ? '₹0 Fee' : cms.statAdvanceFee}
              </span>
            </div>
            <span className="text-xs text-slate-600 dark:text-slate-400 font-medium mt-0.5 block">
              {isZeroProcessingFeeActive(cms) ? 'Zero Processing Fee Everywhere' : 'Zero Upfront Cash Guarantee'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
