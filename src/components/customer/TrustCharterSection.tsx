import React, { useState, useEffect } from 'react';
import { PartnerLogo } from '../common/BankLogos';
import { MobileSlideTrack } from '../common/MobileSlideTrack';
import { getWebsiteConfig, addCallbackRequest } from '../../utils/storage';
import { calculateEMI, formatINR } from '../../utils/formatters';
import { CallbackRequest, LendingPartnerName, WebsiteCmsConfig } from '../../types/loan';
import {
  getEffectiveFeePcts,
  isZeroProcessingFeeActive,
  sanitizeCustomerCopy,
  shouldShowRbi,
} from '../../utils/presentationFilter';
import {
  ShieldCheck,
  Ban,
  FileCheck2,
  UserCheck,
  PhoneCall,
  TrendingUp,
  ArrowRight,
  Search,
  CheckCircle2,
  Languages,
  Clock,
  Lock,
  HeartHandshake,
  MessageCircle,
  Mail,
} from 'lucide-react';

interface TrustCharterSectionProps {
  onApplyWithKfs: (amount: number, tenure: number) => void;
}

interface CibilJourneyCard {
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

const CIBIL_JOURNEYS: CibilJourneyCard[] = [
  {
    id: 'j1',
    borrowerLabel: 'Salaried Technician · ₹24,000/mo',
    city: 'Nagpur',
    startScore: '518 CIBIL',
    step1Partner: 'Home Credit',
    step1Amount: '₹1.50 Lakh',
    endScore: '704 CIBIL',
    step2Partner: 'Bajaj Finserv',
    step2Amount: '₹6.00 Lakh @ 11.75%',
    duration: '6 Months Clean EMIs',
    takeaway: 'Settled one old ₹3,800 card late flag via first NBFC sanction, then upgraded to prime Flexi line.',
  },
  {
    id: 'j2',
    borrowerLabel: 'Hardware Merchant · Shop Owner',
    city: 'Surat',
    startScore: '542 CIBIL',
    step1Partner: 'Muthoot Finance',
    step1Amount: '₹3.20 Lakh',
    endScore: '692 CIBIL',
    step2Partner: 'Axis Bank',
    step2Amount: '₹8.50 Lakh @ 10.75%',
    duration: '8 Months Clean EMIs',
    takeaway: 'Used Muthoot asset-backed sanction to clear two high-interest app dues before prime bank takeover.',
  },
  {
    id: 'j3',
    borrowerLabel: 'First-Time Earner · No Credit History',
    city: 'Indore',
    startScore: '-1 / Zero',
    step1Partner: 'TVS Credit',
    step1Amount: '₹1.15 Lakh',
    endScore: '721 CIBIL',
    step2Partner: 'Aditya Birla Capital',
    step2Amount: '₹5.00 Lakh @ 10.99%',
    duration: '7 Months Clean EMIs',
    takeaway: 'Thin-file borrower built verified repayment score with TVS Credit, unlocking prime ABFL top-up.',
  },
];

export const TrustCharterSection: React.FC<TrustCharterSectionProps> = ({ onApplyWithKfs }) => {
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  const showPartners = cms.showLendingPartners === true;
  const showRbi = shouldShowRbi(cms);
  const zeroFee = isZeroProcessingFeeActive(cms);
  const effFees = getEffectiveFeePcts(cms);

  // KFS Live Calculator State
  const [kfsAmount, setKfsAmount] = useState<number>(300000);
  const [kfsTenure, setKfsTenure] = useState<number>(36);
  const [selectedKfsTier, setSelectedKfsTier] = useState<'prime' | 'standard' | 'inclusion'>('standard');

  const kfsRoi =
    selectedKfsTier === 'prime'
      ? cms.kfsPrimeRoi
      : selectedKfsTier === 'inclusion'
      ? cms.kfsInclusionRoi
      : cms.kfsStandardRoi;

  const kfsProfileLabel =
    selectedKfsTier === 'prime'
      ? `Prime 720+ (${cms.kfsPrimeRoi}%)`
      : selectedKfsTier === 'inclusion'
      ? `500+ Inclusion (${cms.kfsInclusionRoi}%)`
      : `Standard 625+ (${cms.kfsStandardRoi}%)`;

  // RM Code Verification Lookup State
  const [rmQuery, setRmQuery] = useState<string>(cms.rmDirectory[0]?.code || 'UF-RM101');
  const normalizedQuery = rmQuery.trim().toLowerCase();
  const matchedRm =
    cms.rmDirectory.find(
      (rm) =>
        rm.code.toLowerCase() === normalizedQuery ||
        rm.name.toLowerCase().includes(normalizedQuery)
    ) || null;

  // 15-Minute Senior Underwriter Callback Form State
  const [cbName, setCbName] = useState<string>('');
  const [cbPhone, setCbPhone] = useState<string>('');
  const [cbLanguage, setCbLanguage] = useState<CallbackRequest['language']>('Hindi');
  const [cbSlot, setCbSlot] = useState<CallbackRequest['preferredSlot']>('Within 15 Mins (Urgent)');
  const [cbCategory, setCbCategory] = useState<string>('500+ CIBIL Personal Loan');
  const [cbError, setCbError] = useState<string | null>(null);
  const [cbSuccessId, setCbSuccessId] = useState<string | null>(null);

  // KFS Math (Zero Processing Fee when zeroFee is ON)
  const processingFeePct = selectedKfsTier === 'prime' ? effFees.primeFeePct : effFees.standardFeePct;
  const processingFee = Math.round((kfsAmount * processingFeePct) / 100);
  const gstOnFee = Math.round((processingFee * effFees.gstPct) / 100);
  const totalDeductedCharges = processingFee + gstOnFee;
  const netBankCredit = Math.max(0, kfsAmount - totalDeductedCharges);
  const monthlyEmi = calculateEMI(kfsAmount, kfsRoi, kfsTenure);
  const totalRepayable = monthlyEmi * kfsTenure;
  const totalInterest = Math.max(0, totalRepayable - kfsAmount);
  const effectiveApr = Number((kfsRoi + (processingFeePct * 12) / kfsTenure).toFixed(2));

  const handleBookCallback = (e: React.FormEvent) => {
    e.preventDefault();
    setCbError(null);
    const digits = cbPhone.replace(/\D/g, '');
    if (!cbName.trim()) {
      setCbError('Please enter your full name.');
      return;
    }
    if (digits.length !== 10) {
      setCbError('Please enter a valid 10-digit mobile number.');
      return;
    }

    const newId = `CB-${Math.floor(1000 + Math.random() * 8999)}`;
    addCallbackRequest({
      id: newId,
      name: cbName.trim(),
      phone: digits,
      language: cbLanguage,
      preferredSlot: cbSlot,
      loanCategory: cbCategory,
      status: 'Pending Call',
      createdAt: new Date().toISOString(),
      assignedRmCode: matchedRm?.code || 'UF-RM101',
    });

    setCbSuccessId(newId);
    setCbName('');
    setCbPhone('');
  };

  return (
    <section className="py-12 sm:py-16 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* 0. CUSTOMER-FIRST EXCLUSIVE ADVANTAGE (WHY APPLY THROUGH UDAAN FINANCE) */}
        {cms.showCustomerAdvantage && (
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-amber-300 dark:border-amber-700/60 p-6 sm:p-8 shadow-xs space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
              <div className="space-y-2 max-w-3xl">
                <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-800 dark:text-amber-400">
                  <HeartHandshake className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>{sanitizeCustomerCopy(cms.brandTagline, cms)}</span>
                </div>
                <h2 className="text-xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight text-balance">
                  {sanitizeCustomerCopy(cms.customerAdvantageHeadline, cms)}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onApplyWithKfs(kfsAmount, kfsTenure)}
                className="min-h-[46px] px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm rounded-xl transition-colors flex items-center justify-center gap-2 shrink-0 shadow-xs"
              >
                <span>Apply Safe Through {cms.companyLegalName.split(' ')[0]}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <MobileSlideTrack
              itemCount={cms.customerAdvantages.length}
              breakpoint="md"
              desktopClassName="md:grid md:grid-cols-2 md:gap-4"
              mobileGapClass="gap-3.5"
              label="Slide Advantages"
            >
              {cms.customerAdvantages.map((adv, idx) => (
                <div
                  key={adv.id}
                  className="w-[84vw] max-w-[335px] snap-start shrink-0 md:w-auto md:max-w-none p-4 sm:p-5 rounded-2xl bg-amber-50/45 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-amber-900 dark:text-amber-400">
                      0{idx + 1} · {sanitizeCustomerCopy(adv.taglineNote, cms)}
                    </span>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  </div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug">
                    {sanitizeCustomerCopy(adv.title, cms)}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {sanitizeCustomerCopy(adv.description, cms)}
                  </p>
                </div>
              ))}
            </MobileSlideTrack>
          </div>
        )}

        {/* 1. ZERO ADVANCE FEE & ANTI-FRAUD GUARANTEE CHARTER */}
        {cms.showZeroFeeCharter && (
        <div className="rounded-3xl bg-gradient-to-br from-[#FFFDF7] via-[#FFF7DC] to-[#FDE68A]/75 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 text-slate-900 dark:text-white border border-amber-300 dark:border-amber-400/40 p-6 sm:p-8 shadow-xl relative overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-8 space-y-3">
              <div className="flex items-center gap-2 text-amber-800 dark:text-amber-400 text-xs font-black uppercase tracking-wider">
                <Ban className="w-4 h-4 shrink-0" />
                <span>{zeroFee ? '₹0 Zero Processing Fee & Anti-Fraud Charter' : '₹0 Agent Commission & Anti-Fraud Charter'}</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight text-balance">
                {zeroFee
                  ? 'Zero Processing Fee (₹0) & ₹0 Advance Charges — Complete Transparency'
                  : sanitizeCustomerCopy(cms.charterHeadline, cms)}
              </h2>
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-2xl">
                {zeroFee
                  ? 'Apply with ₹0 Processing Fee and ₹0 upfront charges. Your Key Fact Statement (KFS) guarantees clear monthly EMI, zero hidden deductions, and 100% principal credit directly to your verified bank account.'
                  : sanitizeCustomerCopy(cms.charterDescription, cms)}
              </p>
              <div className="flex flex-wrap gap-3 pt-1 text-xs">
                <span className="px-3 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900 border border-emerald-300 dark:border-slate-700 text-emerald-800 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  <span>No-Spam Single-Lender Consent Policy</span>
                </span>
                <span className="px-3 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900 border border-amber-300 dark:border-slate-700 text-amber-950 dark:text-amber-300 font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  <span>{cms.groSla} Grievance Officer · {cms.groEmail}</span>
                </span>
              </div>
            </div>

            <div className="lg:col-span-4 bg-white/95 dark:bg-slate-900 rounded-2xl border border-amber-300 dark:border-amber-500/30 p-5 space-y-3 text-xs shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400 block">
                Official Credit &amp; Advisory Desk
              </span>
              <a
                href={`tel:${(cms.helplinePhone || '+918957664968').replace(/\s+/g, '')}`}
                className="text-base sm:text-lg font-mono font-black text-slate-950 dark:text-white hover:text-amber-700 dark:hover:text-amber-300 block tabular-nums"
              >
                {cms.helplinePhone}
              </a>
              <a
                href={`mailto:${cms.supportEmail || 'creditdesk@udaanloan.in'}`}
                className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-300 hover:underline break-all"
              >
                <Mail className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>{cms.supportEmail}</span>
              </a>

              <div className="pt-2 border-t border-amber-200/70 dark:border-slate-800 flex items-center gap-3">
                <a
                  href={cms.whatsappLink || 'https://wa.me/message/574JER75TNRRF1'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-14 h-14 rounded-xl overflow-hidden bg-white p-0.5 border border-emerald-300 dark:border-slate-700 shrink-0"
                >
                  <img
                    src={cms.whatsappQrImage || '/assets/aistudio/WhatsApp_Image_2026-12-02_at_9.18.33_AM_e62c3880.jpeg'}
                    alt="Udaan Finance Credit Desk WhatsApp QR"
                    className="w-full h-full object-cover rounded-lg"
                  />
                </a>
                <div className="min-w-0 space-y-1.5">
                  <a
                    href={cms.whatsappLink || 'https://wa.me/message/574JER75TNRRF1'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp Credit Desk</span>
                  </a>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                    RM: <strong className="text-slate-900 dark:text-white">{cms.rmDirectory[0]?.name || 'Shivam Singh Rajput'}</strong>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
        )}

        {/* 2. RBI KEY FACT STATEMENT (KFS) LIVE TRANSPARENCY SIMULATOR */}
        {cms.showKfsSimulator && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-6 sm:p-8 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                <FileCheck2 className="w-4 h-4" />
                <span>
                  {showRbi
                    ? 'RBI Digital Lending Format · Key Fact Statement (KFS) Preview'
                    : 'Transparent Loan Cost · Key Fact Statement (KFS) Preview'}
                </span>
              </span>
              <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                See Exact Net Bank Credit &amp; Total Cost Before You Apply
              </h3>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { id: 'prime', label: `Prime 720+ (${cms.kfsPrimeRoi}%)` },
                { id: 'standard', label: `Standard 625+ (${cms.kfsStandardRoi}%)` },
                { id: 'inclusion', label: `500+ Inclusion (${cms.kfsInclusionRoi}%)` },
              ].map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => setSelectedKfsTier(tier.id as 'prime' | 'standard' | 'inclusion')}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                    selectedKfsTier === tier.id
                      ? 'bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] dark:from-amber-400 dark:to-amber-400 text-slate-950 border-amber-500 dark:border-amber-400 shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {tier.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Sliders */}
            <div className="lg:col-span-6 space-y-5">
              <div>
                <div className="flex justify-between text-xs mb-2">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Sanctioned Loan Amount</span>
                  <strong className="font-mono text-base font-black text-slate-900 dark:text-white">
                    {formatINR(kfsAmount)}
                  </strong>
                </div>
                <input
                  type="range"
                  min={50000}
                  max={1500000}
                  step={25000}
                  value={kfsAmount}
                  onChange={(e) => setKfsAmount(Number(e.target.value))}
                  className="w-full accent-slate-900 dark:accent-amber-400 h-2 bg-slate-200 dark:bg-slate-700 rounded-lg cursor-pointer"
                />
                <div className="flex justify-between text-[11px] font-mono text-slate-400 pt-1">
                  <span>₹50K</span>
                  <span>₹5L</span>
                  <span>₹10L</span>
                  <span>₹15L</span>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-2">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Repayment Tenure</span>
                  <strong className="font-mono text-base font-black text-slate-900 dark:text-white">
                    {kfsTenure} Months
                  </strong>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {[12, 24, 36, 48, 60].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setKfsTenure(m)}
                      className={`min-h-[42px] rounded-xl text-xs font-mono font-bold border transition-colors ${
                        kfsTenure === m
                          ? 'bg-amber-400 text-slate-950 border-amber-500'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {m}M
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                Active Tier: <strong className="text-slate-900 dark:text-white">{kfsProfileLabel}</strong> ·{' '}
                {zeroFee
                  ? 'Zero Processing Fee (₹0) active — 100% of sanctioned principal is credited to your bank.'
                  : 'Zero hidden foreclosure surprises after standard lock-in. Final KFS is issued prior to e-Sign.'}
              </p>
            </div>

            {/* Live Key Fact Breakdown Table */}
            <div className="lg:col-span-6 bg-slate-50 dark:bg-slate-800/70 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                    Net Amount Credited to Bank
                  </span>
                  <strong className="text-2xl sm:text-3xl font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatINR(netBankCredit)}
                  </strong>
                </div>
                <div className="text-right">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                    Monthly EMI
                  </span>
                  <strong className="text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums">
                    {formatINR(monthlyEmi)}
                  </strong>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-400 block text-[11px]">Sanctioned Principal</span>
                  <strong className="font-mono text-slate-900 dark:text-white">{formatINR(kfsAmount)}</strong>
                </div>
                <div className="p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-400 block text-[11px]">
                    {zeroFee
                      ? 'Processing Fee (Zero Fee Offer)'
                      : `Processing Fee (${processingFeePct}%) + ${effFees.gstPct}% GST`}
                  </span>
                  <strong
                    className={`font-mono ${
                      zeroFee ? 'text-emerald-700 dark:text-emerald-400 font-black' : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {zeroFee ? '₹0 (Zero Processing Fee)' : `-${formatINR(totalDeductedCharges)}`}
                  </strong>
                </div>
                <div className="p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-400 block text-[11px]">Annualized APR</span>
                  <strong className="font-mono text-slate-900 dark:text-white">{effectiveApr}% p.a.</strong>
                </div>
                <div className="p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-400 block text-[11px]">Total Repayable (Incl. Int.)</span>
                  <strong className="font-mono text-slate-900 dark:text-white">
                    {formatINR(totalRepayable)} ({formatINR(totalInterest)} int.)
                  </strong>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onApplyWithKfs(kfsAmount, kfsTenure)}
                className="w-full min-h-[48px] py-3 bg-gradient-to-r from-[#FBBF24] via-[#F59E0B] to-[#D97706] dark:from-amber-400 dark:to-amber-400 hover:from-[#F59E0B] hover:to-[#B45309] dark:hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm rounded-xl transition-all flex items-center justify-center gap-2 shadow-sm border border-amber-500/40"
              >
                <span>Apply With This Exact KFS Offer</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
        )}

        {/* 3. BEFORE -> AFTER CIBIL RECOVERY JOURNEYS */}
        {cms.showCibilJourneys && (
        <div className="space-y-5">
          <div className="space-y-1">
            <span className="text-xs font-bold text-amber-800 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4" />
              <span>Real Credit Transformation Desk</span>
            </span>
            <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              From Low / Zero CIBIL to Prime Bank Sanctions
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
              We do not stop at your first 500+ CIBIL loan — our desk tracks your repayment so after 6 timely EMIs you unlock lowest-interest bank top-ups.
            </p>
          </div>

          <MobileSlideTrack
            itemCount={cms.cibilJourneys.length}
            breakpoint="md"
            desktopClassName="md:grid md:grid-cols-3 md:gap-5"
            mobileGapClass="gap-3.5"
            label="Slide CIBIL Journeys"
          >
            {cms.cibilJourneys.map((card) => (
              <div
                key={card.id}
                className="w-[84vw] max-w-[335px] snap-start shrink-0 md:w-auto md:max-w-none bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4"
              >
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <strong className="text-xs font-bold text-slate-900 dark:text-white block">
                      {card.borrowerLabel}
                    </strong>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">{card.city} · {card.duration}</span>
                  </div>
                </div>

                {/* Before -> After Progression */}
                <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase text-amber-800 dark:text-amber-400 block">
                      Before ({card.startScore})
                    </span>
                    {showPartners ? (
                      <div className="inline-block dark:bg-white dark:p-1 dark:rounded-lg">
                        <PartnerLogo partner={card.step1Partner} size="sm" variant="icon" />
                      </div>
                    ) : (
                      <span className="inline-block px-2 py-0.5 rounded bg-amber-100/80 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 text-[10px] font-bold">
                        Credit Builder Tier
                      </span>
                    )}
                    <strong className="font-mono text-slate-900 dark:text-white block">{card.step1Amount}</strong>
                  </div>

                  <ArrowRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />

                  <div className="space-y-1 text-right">
                    <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400 block">
                      After ({card.endScore})
                    </span>
                    {showPartners ? (
                      <div className="flex justify-end">
                        <div className="inline-block dark:bg-white dark:p-1 dark:rounded-lg">
                          <PartnerLogo partner={card.step2Partner} size="sm" variant="icon" />
                        </div>
                      </div>
                    ) : (
                      <span className="inline-block px-2 py-0.5 rounded bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                        Prime Sanction Tier
                      </span>
                    )}
                    <strong className="font-mono text-emerald-700 dark:text-emerald-400 block">{card.step2Amount}</strong>
                  </div>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {showPartners
                    ? card.takeaway
                    : `Started with ${card.step1Amount} (${card.startScore}) and paid ${card.duration} cleanly to unlock ${card.step2Amount} at ${card.endScore}.`}
                </p>
              </div>
            ))}
          </MobileSlideTrack>
        </div>
        )}

        {/* 4. VERIFY LOAN OFFICER + 15-MIN SENIOR UNDERWRITER CALLBACK */}
        {(cms.showRmVerification || cms.showCallbackBooking) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Official RM Verification Lookup */}
          {cms.showRmVerification && (
          <div className={`${cms.showCallbackBooking ? 'lg:col-span-5' : 'lg:col-span-12'} bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4`}>
            <div className="space-y-1">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Verify Your Relationship Manager</span>
              </span>
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Official RM Code Lookup
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Check any {cms.companyLegalName} representative ID before sharing OTP or PDF statements.
              </p>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={rmQuery}
                onChange={(e) => setRmQuery(e.target.value)}
                placeholder="Enter RM Code (e.g. UF-RM101) or Name"
                className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm font-mono font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            {/* Quick Tap Codes */}
            <div className="flex flex-wrap gap-1.5">
              {cms.rmDirectory.map((rm) => (
                <button
                  key={rm.code}
                  type="button"
                  onClick={() => setRmQuery(rm.code)}
                  className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition-colors ${
                    rmQuery.trim().toLowerCase() === rm.code.toLowerCase()
                      ? 'bg-gradient-to-r from-[#FEF3C7] to-[#FDE68A] dark:from-amber-400 dark:to-amber-400 text-amber-950 dark:text-slate-950 border-amber-400 shadow-2xs'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {rm.code}
                </button>
              ))}
            </div>

            {matchedRm ? (
              <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <strong className="text-sm font-extrabold text-slate-900 dark:text-white">{matchedRm.name}</strong>
                  <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/60 px-2 py-0.5 rounded-md flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Verified RM</span>
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-200 font-medium">{matchedRm.role} · {matchedRm.hub}</p>
                <p className="text-slate-600 dark:text-slate-300">
                  <strong>Desk:</strong> {sanitizeCustomerCopy(matchedRm.specialization, cms)}
                </p>
                <p className="text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                  Code: {matchedRm.code} · Languages: {matchedRm.languages} · Active Since {matchedRm.verifiedSince}
                </p>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-300 font-medium">
                No verified Udaan Finance officer matched "{rmQuery}". Do not share documents or OTP with unverified callers.
              </div>
            )}
          </div>
          )}

          {/* Right: Book 15-Minute Senior Underwriter Callback */}
          {cms.showCallbackBooking && (
          <div className={`${cms.showRmVerification ? 'lg:col-span-7' : 'lg:col-span-12'} bg-white dark:bg-slate-900 rounded-3xl border border-amber-300 dark:border-amber-700/60 p-5 sm:p-6 shadow-xs space-y-4`}>
            <div className="space-y-1">
              <span className="text-xs font-bold text-amber-800 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                <PhoneCall className="w-4 h-4" />
                <span>Priority Mobile Callback Desk</span>
              </span>
              <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                Book 15-Min Call With Senior Underwriter
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choose your preferred Indian language and callback slot — syncs live to our Udaan Finance Admin Queue.
              </p>
            </div>

            {cbSuccessId && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 text-xs text-emerald-950 dark:text-emerald-200 flex items-center justify-between gap-3">
                <div>
                  <strong className="block text-sm">Callback Confirmed · Ticket #{cbSuccessId}</strong>
                  <span>{matchedRm?.name || 'Shivam Singh Rajput'} ({matchedRm?.role || 'Relationship Manager · Loan Advisory'}) will call you in your selected slot.</span>
                </div>
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              </div>
            )}

            <form onSubmit={handleBookCallback} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">Your Full Name</label>
                  <input
                    type="text"
                    value={cbName}
                    onChange={(e) => setCbName(e.target.value)}
                    placeholder="e.g. Suresh Verma"
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                    required
                  />
                </div>
                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">10-Digit Mobile No.</label>
                  <input
                    type="tel"
                    maxLength={10}
                    value={cbPhone}
                    onChange={(e) => setCbPhone(e.target.value.replace(/\D/g, ''))}
                    placeholder="10-digit mobile number"
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-base sm:text-sm text-slate-900 dark:text-white"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1 mb-1">
                    <Languages className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>Preferred Language</span>
                  </label>
                  <select
                    value={cbLanguage}
                    onChange={(e) => setCbLanguage(e.target.value as CallbackRequest['language'])}
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                  >
                    <option value="Hindi">Hindi (हिंदी)</option>
                    <option value="English">English</option>
                    <option value="Marathi">Marathi (मराठी)</option>
                    <option value="Gujarati">Gujarati (ગુજરાતી)</option>
                  </select>
                </div>

                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1 mb-1">
                    <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span>Callback Time Slot</span>
                  </label>
                  <select
                    value={cbSlot}
                    onChange={(e) => setCbSlot(e.target.value as CallbackRequest['preferredSlot'])}
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                  >
                    <option value="Within 15 Mins (Urgent)">Within 15 Mins (Urgent)</option>
                    <option value="Morning (10 AM - 1 PM)">Morning (10 AM - 1 PM)</option>
                    <option value="Afternoon (2 PM - 5 PM)">Afternoon (2 PM - 5 PM)</option>
                    <option value="Evening (5 PM - 8 PM)">Evening (5 PM - 8 PM)</option>
                  </select>
                </div>

                <div>
                  <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">Loan Requirement</label>
                  <select
                    value={cbCategory}
                    onChange={(e) => setCbCategory(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-sm text-slate-900 dark:text-white"
                  >
                    <option value="500+ CIBIL Personal Loan">500+ CIBIL Personal Loan</option>
                    <option value="Prime Bank Lower ROI Loan">Prime Bank Lower ROI Loan</option>
                    <option value="Shop / MSME Business Loan">Shop / MSME Business Loan</option>
                    <option value="Previous Bank Rejection Rescue">Previous Rejection Rescue</option>
                    <option value="Loan Against Mutual Funds / Gold">LAS / Gold / Property Loan</option>
                  </select>
                </div>
              </div>

              {cbError && (
                <div className="p-2.5 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-xl text-xs font-semibold">
                  {cbError}
                </div>
              )}

              <button
                type="submit"
                className="w-full min-h-[48px] py-3 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm rounded-xl transition-colors flex items-center justify-center gap-2 shadow-sm"
              >
                <PhoneCall className="w-4 h-4" />
                <span>Request Verified Callback Now</span>
              </button>
            </form>
          </div>
          )}
        </div>
        )}
      </div>
    </section>
  );
};
