import React, { useState, useEffect } from 'react';
import {
  WebsiteCmsConfig,
  RelationshipManager,
  CibilJourneyItem,
  LendingPartnerName,
  CustomerAdvantageItem,
  HeroProductCardItem,
  TrustGuaranteeItem,
  VerifiedReviewItem,
  EmiComparisonTierItem,
  LiveSanctionToastItem,
  BankRateRowItem,
  FaqItem,
  LoanType,
} from '../../types/loan';
import {
  getWebsiteConfig,
  saveWebsiteConfig,
  setHideAllRbiAndPartnersMaster,
  getAppConfig,
  saveAppConfig,
} from '../../utils/storage';
import { DEFAULT_WEBSITE_CONFIG } from '../../data/appConfig';
import {
  Save,
  Check,
  Globe,
  ShieldCheck,
  Percent,
  UserCheck,
  TrendingUp,
  Plus,
  Trash2,
  RotateCcw,
  Users,
  HeartHandshake,
  Eye,
  EyeOff,
  Star,
  CreditCard,
  CheckCircle2,
  MessageSquareQuote,
  Tag,
  PhoneCall,
  BellRing,
  Calculator,
  FileSearch,
  Gauge,
  Compass,
  Gift,
  Clock,
  HelpCircle,
} from 'lucide-react';
import { AdminWebsiteControlStudio } from './AdminWebsiteControlStudio';

const PARTNER_OPTIONS: LendingPartnerName[] = [
  'Aditya Birla Capital',
  'Axis Bank',
  'Bajaj Finserv',
  'Piramal Finance',
  'Muthoot Finance',
  'Si Creva Capital',
  'Home Credit',
  'TVS Credit',
];

const HERO_LOAN_TYPE_OPTIONS: LoanType[] = [
  'Personal Loan',
  'Instant Cash Loan',
  'Business Loan',
  'Credit Card',
  'Loan Against Mutual Funds',
  'Two Wheeler Loan',
  'Home Loan',
  'Loan Against Property (LAP)',
  'MSME / Machinery Loan',
];

export const AdminWebsiteCmsPanel: React.FC = () => {
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());
  const [referBonusInr, setReferBonusInr] = useState<number>(() => getAppConfig().referralBonusAmount ?? 75);
  const [showReferMaster, setShowReferMaster] = useState<boolean>(() => getAppConfig().showReferAndEarn !== false);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      setCms(getWebsiteConfig());
      const latestApp = getAppConfig();
      setReferBonusInr(latestApp.referralBonusAmount ?? 75);
      setShowReferMaster(latestApp.showReferAndEarn !== false);
    };
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  const showSaved = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(null), 3000);
  };

  const handleSaveAll = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    saveWebsiteConfig(cms);
    const appCfg = getAppConfig();
    const wantPartners = cms.showLendingPartners === true;
    const nextReferAmount = Math.max(0, Number(referBonusInr) || 0);
    if (
      appCfg.showLendingPartnersBar !== wantPartners ||
      appCfg.referralBonusAmount !== nextReferAmount ||
      appCfg.showReferAndEarn !== showReferMaster
    ) {
      saveAppConfig({
        ...appCfg,
        showLendingPartnersBar: wantPartners,
        referralBonusAmount: nextReferAmount,
        showReferAndEarn: showReferMaster,
      });
    }
    showSaved('All Website, Trust Charter, KFS, Finder, Tracker & Referral changes are now LIVE!');
  };

  const handleResetDefaults = () => {
    saveWebsiteConfig(DEFAULT_WEBSITE_CONFIG);
    const appCfg = getAppConfig();
    saveAppConfig({ ...appCfg, showLendingPartnersBar: DEFAULT_WEBSITE_CONFIG.showLendingPartners === true });
    setCms(DEFAULT_WEBSITE_CONFIG);
    showSaved('Website CMS restored to default company settings.');
  };

  const handleRmUpdate = (idx: number, field: keyof RelationshipManager, value: string) => {
    const next = [...cms.rmDirectory];
    next[idx] = { ...next[idx], [field]: value };
    setCms({ ...cms, rmDirectory: next });
  };

  const handleAddRm = () => {
    const nextNum = 101 + cms.rmDirectory.length;
    const newRm: RelationshipManager = {
      code: `UF-RM${nextNum}`,
      name: 'New Loan Officer',
      role: 'Credit Relationship Manager',
      hub: 'Mumbai / Regional Desk',
      languages: 'Hindi, English',
      specialization: '500+ CIBIL & Prime Bank Underwriting',
      verifiedSince: 'Nov 2026',
    };
    setCms({ ...cms, rmDirectory: [...cms.rmDirectory, newRm] });
  };

  const handleDeleteRm = (idx: number) => {
    setCms({
      ...cms,
      rmDirectory: cms.rmDirectory.filter((_, i) => i !== idx),
    });
  };

  const handleJourneyUpdate = (idx: number, field: keyof CibilJourneyItem, value: string) => {
    const next = [...cms.cibilJourneys];
    next[idx] = { ...next[idx], [field]: value } as CibilJourneyItem;
    setCms({ ...cms, cibilJourneys: next });
  };

  const handleAddJourney = () => {
    const newJourney: CibilJourneyItem = {
      id: `j-${Date.now()}`,
      borrowerLabel: 'Salaried Professional · ₹30,000/mo',
      city: 'Pune',
      startScore: '535 CIBIL',
      step1Partner: 'Si Creva Capital',
      step1Amount: '₹1.80 Lakh',
      endScore: '705 CIBIL',
      step2Partner: 'Axis Bank',
      step2Amount: '₹6.50 Lakh @ 10.99%',
      duration: '6 Months Clean EMIs',
      takeaway: 'Clean repayment history unlocked prime bank sanction.',
    };
    setCms({ ...cms, cibilJourneys: [...cms.cibilJourneys, newJourney] });
  };

  const handleDeleteJourney = (idx: number) => {
    setCms({
      ...cms,
      cibilJourneys: cms.cibilJourneys.filter((_, i) => i !== idx),
    });
  };

  const handleCommitteeUpdate = (idx: number, field: 'initials' | 'name' | 'role' | 'experience', value: string) => {
    const next = [...cms.creditCommittee];
    next[idx] = { ...next[idx], [field]: value };
    setCms({ ...cms, creditCommittee: next });
  };

  const handleAdvantageUpdate = (idx: number, field: keyof CustomerAdvantageItem, value: string) => {
    const next = [...cms.customerAdvantages];
    next[idx] = { ...next[idx], [field]: value };
    setCms({ ...cms, customerAdvantages: next });
  };

  const handleAddAdvantage = () => {
    const item: CustomerAdvantageItem = {
      id: `adv-${Date.now()}`,
      title: 'New Customer-First Guarantee',
      taglineNote: '100% In Your Favour',
      description: 'Dedicated support from login till sanction & post-disbursal EMI upgrades.',
    };
    setCms({ ...cms, customerAdvantages: [...cms.customerAdvantages, item] });
  };

  const handleDeleteAdvantage = (idx: number) => {
    setCms({
      ...cms,
      customerAdvantages: cms.customerAdvantages.filter((_, i) => i !== idx),
    });
  };

  const heroCardsList: HeroProductCardItem[] =
    cms.heroProductCards && cms.heroProductCards.length > 0
      ? cms.heroProductCards
      : DEFAULT_WEBSITE_CONFIG.heroProductCards || [];

  const handleHeroCardUpdate = <K extends keyof HeroProductCardItem>(
    idx: number,
    field: K,
    value: HeroProductCardItem[K]
  ) => {
    const next = [...heroCardsList];
    next[idx] = { ...next[idx], [field]: value };
    setCms({ ...cms, heroProductCards: next });
  };

  const handleAddHeroCard = () => {
    const newCard: HeroProductCardItem = {
      id: `hpc-${Date.now()}`,
      loanType: 'Personal Loan',
      title: 'Flexi Digital Loan',
      limit: 'Up to ₹15 Lakh',
      sub: 'Paperless approval in 15 mins · ₹0 Fee',
      cta: 'Apply Now',
      defaultAmount: 300000,
      accentStyle: 'blue',
      isEnabled: true,
    };
    setCms({ ...cms, heroProductCards: [...heroCardsList, newCard] });
  };

  const handleDeleteHeroCard = (idx: number) => {
    setCms({
      ...cms,
      heroProductCards: heroCardsList.filter((_, i) => i !== idx),
    });
  };

  const trustList: TrustGuaranteeItem[] =
    cms.trustGuarantees && cms.trustGuarantees.length > 0
      ? cms.trustGuarantees
      : DEFAULT_WEBSITE_CONFIG.trustGuarantees || [];

  const handleTrustUpdate = <K extends keyof TrustGuaranteeItem>(
    idx: number,
    field: K,
    value: TrustGuaranteeItem[K]
  ) => {
    const next = [...trustList];
    next[idx] = { ...next[idx], [field]: value };
    setCms({ ...cms, trustGuarantees: next });
  };

  const handleAddTrustItem = () => {
    const item: TrustGuaranteeItem = {
      id: `tg-${Date.now()}`,
      iconKey: 'zero_fee',
      title: 'Instant Digital Disbursal',
      sub: 'Direct bank NEFT/IMPS after eSign',
      isEnabled: true,
    };
    setCms({ ...cms, trustGuarantees: [...trustList, item] });
  };

  const handleDeleteTrustItem = (idx: number) => {
    setCms({
      ...cms,
      trustGuarantees: trustList.filter((_, i) => i !== idx),
    });
  };

  const reviewsList: VerifiedReviewItem[] =
    cms.verifiedReviews && cms.verifiedReviews.length > 0
      ? cms.verifiedReviews
      : DEFAULT_WEBSITE_CONFIG.verifiedReviews || [];

  const handleReviewUpdate = <K extends keyof VerifiedReviewItem>(
    idx: number,
    field: K,
    value: VerifiedReviewItem[K]
  ) => {
    const next = [...reviewsList];
    next[idx] = { ...next[idx], [field]: value };
    setCms({ ...cms, verifiedReviews: next });
  };

  const handleAddReview = () => {
    const rev: VerifiedReviewItem = {
      id: `rev-${Date.now()}`,
      borrowerName: 'Amit Verma',
      occupationCity: 'Salaried · Jaipur',
      productLabel: 'Personal Loan',
      sanctionedAmount: '₹4.50 Lakh',
      tatText: 'Disbursed in 6 Hrs',
      rating: 5,
      story:
        'Smooth 100% paperless process with ₹0 upfront fee and clear EMI breakdown before signing.',
      isEnabled: true,
    };
    setCms({ ...cms, verifiedReviews: [...reviewsList, rev] });
  };

  const handleDeleteReview = (idx: number) => {
    setCms({
      ...cms,
      verifiedReviews: reviewsList.filter((_, i) => i !== idx),
    });
  };

  const emiComparisonList: EmiComparisonTierItem[] =
    cms.emiComparisonRows && cms.emiComparisonRows.length > 0
      ? cms.emiComparisonRows
      : DEFAULT_WEBSITE_CONFIG.emiComparisonRows || [];

  const handleEmiTierUpdate = <K extends keyof EmiComparisonTierItem>(
    idx: number,
    field: K,
    value: EmiComparisonTierItem[K]
  ) => {
    const next = [...emiComparisonList];
    next[idx] = { ...next[idx], [field]: value };
    setCms({ ...cms, emiComparisonRows: next });
  };

  const handleAddEmiTier = () => {
    const tier: EmiComparisonTierItem = {
      id: `tier-${Date.now()}`,
      tierLabel: 'Custom Salary / Business Slab',
      cibilRange: '680+ CIBIL',
      annualRoiPct: 11.75,
      processingFeeText: '₹0 (Zero Fee)',
      approvalSpeed: '4 – 12 Hours',
      isRecommended: false,
      isEnabled: true,
    };
    setCms({ ...cms, emiComparisonRows: [...emiComparisonList, tier] });
  };

  const handleDeleteEmiTier = (idx: number) => {
    setCms({
      ...cms,
      emiComparisonRows: emiComparisonList.filter((_, i) => i !== idx),
    });
  };

  const liveToastsList: LiveSanctionToastItem[] =
    cms.liveSanctionToasts && cms.liveSanctionToasts.length > 0
      ? cms.liveSanctionToasts
      : DEFAULT_WEBSITE_CONFIG.liveSanctionToasts || [];

  const handleLiveToastUpdate = <K extends keyof LiveSanctionToastItem>(
    idx: number,
    field: K,
    value: LiveSanctionToastItem[K]
  ) => {
    const next = [...liveToastsList];
    next[idx] = { ...next[idx], [field]: value };
    setCms({ ...cms, liveSanctionToasts: next });
  };

  const handleAddLiveToast = () => {
    const item: LiveSanctionToastItem = {
      id: `toast-${Date.now()}`,
      borrowerName: 'Vikas K.',
      city: 'Indore',
      amountText: '₹3,25,000',
      productLabel: 'Personal Loan',
      timeAgoText: 'Just now',
      isEnabled: true,
    };
    setCms({ ...cms, liveSanctionToasts: [...liveToastsList, item] });
  };

  const handleDeleteLiveToast = (idx: number) => {
    setCms({
      ...cms,
      liveSanctionToasts: liveToastsList.filter((_, i) => i !== idx),
    });
  };

  return (
    <form onSubmit={handleSaveAll} className="space-y-6">
      {/* Top Sticky Save Bar */}
      <div className="bg-slate-950 text-white rounded-2xl p-4 sm:p-5 border border-amber-400/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Globe className="w-5 h-5 text-amber-400 shrink-0" />
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-white">
              Master Website, Trust Charter, KFS &amp; RM Control
            </h2>
            <p className="text-[11px] text-slate-400">
              Whatever you edit and save here reflects immediately across the Public Website, Customer Track Desk &amp; Mobile App.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="min-h-[40px] px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="submit"
            className="min-h-[42px] px-5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black rounded-xl flex items-center gap-1.5 shadow-sm"
          >
            <Save className="w-4 h-4" />
            <span>Publish All Changes Live</span>
          </button>
        </div>
      </div>

      {savedToast && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 rounded-xl text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{savedToast}</span>
        </div>
      )}

      {/* 1-CLICK MASTER VISIBILITY SHIELD: RBI + ALL LENDING PARTNERS */}
      <div className="bg-slate-900 text-white rounded-2xl border border-amber-400/50 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 shadow-xs">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-sm font-black text-white">
              1-Click Master Visibility: RBI &amp; All 8 Lending Partners
            </strong>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-black uppercase whitespace-nowrap ${
                !cms.showLendingPartners && !cms.showRbiMentions
                  ? 'bg-amber-400 text-slate-950'
                  : cms.showLendingPartners && cms.showRbiMentions
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-sky-400 text-slate-950'
              }`}
            >
              {!cms.showLendingPartners && !cms.showRbiMentions
                ? 'HIDDEN EVERYWHERE'
                : cms.showLendingPartners && cms.showRbiMentions
                ? 'VISIBLE EVERYWHERE'
                : 'MIXED'}
            </span>
          </div>
          <p className="text-xs text-slate-300">
            Instant 1-click control: Website, Client App, Calculators, FAQs, Emails aur PDFs par RBI aur sabhi Lending Partners ek saath OFF/ON karein.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const updated = setHideAllRbiAndPartnersMaster(true);
              setCms(updated);
              showSaved('1-Click Hide Applied: RBI + All 8 Lending Partners hidden everywhere live!');
            }}
            className={`min-h-[42px] px-4 py-2 rounded-xl font-black text-xs flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              !cms.showLendingPartners && !cms.showRbiMentions
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
            }`}
          >
            <EyeOff className="w-4 h-4 shrink-0" />
            <span>Hide All RBI &amp; Partners (1-Click)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const updated = setHideAllRbiAndPartnersMaster(false);
              setCms(updated);
              showSaved('1-Click Show Applied: RBI & All 8 Lending Partners restored everywhere live!');
            }}
            className={`min-h-[42px] px-4 py-2 rounded-xl font-black text-xs flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              cms.showLendingPartners && cms.showRbiMentions
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            <Eye className="w-4 h-4 shrink-0" />
            <span>Show All RBI &amp; Partners (1-Click)</span>
          </button>
        </div>
      </div>

      {/* 1-CLICK WEBSITE CONTROL STUDIO: HOME SECTIONS, OFFER TIMER & FESTIVE THEME */}
      <AdminWebsiteControlStudio
        cms={cms}
        onCmsUpdated={(next, notice) => {
          setCms(next);
          showSaved(notice);
        }}
      />

      {/* 1. HERO CONTENT, COMPANY IDENTITY & 4 METRICS */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs">
        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2.5">
          1. Public Website Hero Headline, Company Codes &amp; 4 Key Metrics
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Company Legal Name</label>
            <input
              type="text"
              value={cms.companyLegalName}
              onChange={(e) => setCms({ ...cms, companyLegalName: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-base sm:text-xs font-bold text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Official DSA Code</label>
            <input
              type="text"
              value={cms.dsaCode}
              onChange={(e) => setCms({ ...cms, dsaCode: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold text-base sm:text-xs text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Corporate CIN Number</label>
            <input
              type="text"
              value={cms.cinNumber}
              onChange={(e) => setCms({ ...cms, cinNumber: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono text-base sm:text-xs text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div>
          <label className="text-amber-900 dark:text-amber-300 font-bold flex items-center gap-1.5 mb-1">
            <HeartHandshake className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Heart-Connect Brand Tagline (Shown on Hero, Client App &amp; Footer)</span>
          </label>
          <input
            type="text"
            value={cms.brandTagline}
            onChange={(e) => setCms({ ...cms, brandTagline: e.target.value })}
            className="w-full min-h-[42px] p-2.5 bg-amber-50/70 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-lg font-bold text-slate-900 dark:text-white text-base sm:text-xs"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Hero Eyebrow Tagline</label>
            <input
              type="text"
              value={cms.heroEyebrow}
              onChange={(e) => setCms({ ...cms, heroEyebrow: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Hero Main Headline</label>
            <input
              type="text"
              value={cms.heroTitle}
              onChange={(e) => setCms({ ...cms, heroTitle: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
        </div>

        <div>
          <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Hero Description</label>
          <textarea
            rows={2}
            value={cms.heroSubtitle}
            onChange={(e) => setCms({ ...cms, heroSubtitle: e.target.value })}
            className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
          />
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Stat 1: Total Sanctions</label>
            <input
              type="text"
              value={cms.statSanctionsTotal}
              onChange={(e) => setCms({ ...cms, statSanctionsTotal: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Stat 2: Approval TAT</label>
            <input
              type="text"
              value={cms.statTat}
              onChange={(e) => setCms({ ...cms, statTat: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Stat 3: Min CIBIL Tag</label>
            <input
              type="text"
              value={cms.statMinCibil}
              onChange={(e) => setCms({ ...cms, statMinCibil: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Stat 4: Upfront Fee Tag</label>
            <input
              type="text"
              value={cms.statAdvanceFee}
              onChange={(e) => setCms({ ...cms, statAdvanceFee: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold text-base sm:text-xs"
            />
          </div>
        </div>

        {/* Hero CTAs, Eligibility Estimator & Quick Links Controls */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>Hero CTAs, Eligibility Estimator &amp; Quick Action Links (1-by-1 Control)</span>
            </h4>
            <button
              type="submit"
              className="min-h-[34px] px-3 py-1 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1 text-[11px]"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Hero Controls</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            {[
              { key: 'showHeroEligibilityEstimator', label: 'Show 2-Sec Eligibility Estimator Card' },
              { key: 'showHeroSecondaryCta', label: 'Show Secondary Client Register Button' },
              { key: 'showHeroDirectApplyLink', label: 'Show Quick Direct Loan Apply Link' },
              { key: 'showHeroTrackLink', label: 'Show Track File Link' },
              { key: 'showHeroVerifyLink', label: 'Show Verify QR Letter Link' },
            ].map((item) => (
              <label key={item.key} className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={(cms as any)[item.key] !== false}
                  onChange={(e) => setCms({ ...cms, [item.key]: e.target.checked })}
                  className="w-4 h-4 rounded"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Primary Apply CTA Label</label>
              <input
                type="text"
                value={cms.heroPrimaryCtaLabel ?? DEFAULT_WEBSITE_CONFIG.heroPrimaryCtaLabel ?? ''}
                onChange={(e) => setCms({ ...cms, heroPrimaryCtaLabel: e.target.value })}
                className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
              />
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Secondary CTA Label</label>
              <input
                type="text"
                value={cms.heroSecondaryCtaLabel ?? DEFAULT_WEBSITE_CONFIG.heroSecondaryCtaLabel ?? ''}
                onChange={(e) => setCms({ ...cms, heroSecondaryCtaLabel: e.target.value })}
                className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
              />
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Direct Apply Link Text</label>
              <input
                type="text"
                value={cms.heroDirectApplyLabel ?? DEFAULT_WEBSITE_CONFIG.heroDirectApplyLabel ?? ''}
                onChange={(e) => setCms({ ...cms, heroDirectApplyLabel: e.target.value })}
                className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
              />
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Track Link Text</label>
              <input
                type="text"
                value={cms.heroTrackLabel ?? DEFAULT_WEBSITE_CONFIG.heroTrackLabel ?? ''}
                onChange={(e) => setCms({ ...cms, heroTrackLabel: e.target.value })}
                className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
              />
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Verify QR Link Text</label>
              <input
                type="text"
                value={cms.heroVerifyLabel ?? DEFAULT_WEBSITE_CONFIG.heroVerifyLabel ?? ''}
                onChange={(e) => setCms({ ...cms, heroVerifyLabel: e.target.value })}
                className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
              />
            </div>
          </div>
        </div>

        {/* Hero 4-Product Quick Apply Grid Controls */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 cursor-pointer font-extrabold text-slate-900 dark:text-white">
              <input
                type="checkbox"
                checked={cms.showHeroProductGrid !== false}
                onChange={(e) => setCms({ ...cms, showHeroProductGrid: e.target.checked })}
                className="w-4 h-4 rounded"
              />
              <span>Show Hero 4-Product Quick Apply Cards Grid (ON/OFF)</span>
            </label>
            <button
              type="button"
              onClick={handleAddHeroCard}
              className="min-h-[34px] px-3 py-1 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1 text-[11px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Hero Product Card</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Product Grid Heading</label>
              <input
                type="text"
                value={cms.heroProductGridHeading ?? DEFAULT_WEBSITE_CONFIG.heroProductGridHeading ?? ''}
                onChange={(e) => setCms({ ...cms, heroProductGridHeading: e.target.value })}
                className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
              />
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Product Grid Subheading</label>
              <input
                type="text"
                value={cms.heroProductGridSubheading ?? DEFAULT_WEBSITE_CONFIG.heroProductGridSubheading ?? ''}
                onChange={(e) => setCms({ ...cms, heroProductGridSubheading: e.target.value })}
                className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {heroCardsList.map((card, idx) => (
              <div
                key={card.id}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800 dark:text-slate-100">
                    <input
                      type="checkbox"
                      checked={card.isEnabled !== false}
                      onChange={(e) => handleHeroCardUpdate(idx, 'isEnabled', e.target.checked)}
                      className="w-4 h-4 rounded"
                    />
                    <span>Show Card #{idx + 1}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => handleDeleteHeroCard(idx)}
                    className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg border border-rose-200 dark:border-rose-800"
                    title="Delete Card"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Loan / Card Target</label>
                    <select
                      value={card.loanType}
                      onChange={(e) => handleHeroCardUpdate(idx, 'loanType', e.target.value as LoanType)}
                      className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-semibold"
                    >
                      {HERO_LOAN_TYPE_OPTIONS.map((lt) => (
                        <option key={lt} value={lt}>
                          {lt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Icon Badge Style</label>
                    <select
                      value={card.accentStyle}
                      onChange={(e) =>
                        handleHeroCardUpdate(
                          idx,
                          'accentStyle',
                          e.target.value as HeroProductCardItem['accentStyle']
                        )
                      }
                      className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-semibold"
                    >
                      <option value="blue">Royal Blue</option>
                      <option value="amber">Gold Amber</option>
                      <option value="emerald">Emerald Green</option>
                      <option value="lime">Electric Lime</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Card Title</label>
                    <input
                      type="text"
                      value={card.title}
                      onChange={(e) => handleHeroCardUpdate(idx, 'title', e.target.value)}
                      className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Max Limit Tag</label>
                    <input
                      type="text"
                      value={card.limit}
                      onChange={(e) => handleHeroCardUpdate(idx, 'limit', e.target.value)}
                      className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Card Subtitle</label>
                  <input
                    type="text"
                    value={card.sub}
                    onChange={(e) => handleHeroCardUpdate(idx, 'sub', e.target.value)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">CTA Text</label>
                    <input
                      type="text"
                      value={card.cta}
                      onChange={(e) => handleHeroCardUpdate(idx, 'cta', e.target.value)}
                      className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Pre-fill Loan Amount (INR)</label>
                    <input
                      type="number"
                      min={5000}
                      step={5000}
                      value={card.defaultAmount}
                      onChange={(e) => handleHeroCardUpdate(idx, 'defaultAmount', Number(e.target.value) || 0)}
                      className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold tabular-nums"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 2. ANTI-FRAUD CHARTER, HELPLINE, GRO & SECTION VISIBILITY */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            2. ₹0 Advance Fee Charter, Helpline, GRO Contact &amp; Section Visibility
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="md:col-span-2">
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Zero Advance Fee Headline</label>
            <input
              type="text"
              value={cms.charterHeadline}
              onChange={(e) => setCms({ ...cms, charterHeadline: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
          <div className="md:col-span-2">
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Charter Anti-Fraud Message</label>
            <textarea
              rows={2}
              value={cms.charterDescription}
              onChange={(e) => setCms({ ...cms, charterDescription: e.target.value })}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Fraud &amp; Support Mobile Helpline</label>
            <input
              type="text"
              value={cms.helplinePhone}
              onChange={(e) => setCms({ ...cms, helplinePhone: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Secondary Desk Phone</label>
            <input
              type="text"
              value={cms.landlinePhone}
              onChange={(e) => setCms({ ...cms, landlinePhone: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Official Support Email</label>
            <input
              type="text"
              value={cms.supportEmail}
              onChange={(e) => setCms({ ...cms, supportEmail: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Registered Corporate Address</label>
            <input
              type="text"
              value={cms.officeAddress}
              onChange={(e) => setCms({ ...cms, officeAddress: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Grievance Officer (GRO) Name</label>
            <input
              type="text"
              value={cms.groName}
              onChange={(e) => setCms({ ...cms, groName: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-semibold text-base sm:text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">GRO Email</label>
              <input
                type="text"
                value={cms.groEmail}
                onChange={(e) => setCms({ ...cms, groEmail: e.target.value })}
                className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
              />
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">GRO SLA Tag</label>
              <input
                type="text"
                value={cms.groSla}
                onChange={(e) => setCms({ ...cms, groSla: e.target.value })}
                className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
              />
            </div>
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Official WhatsApp Business Link</label>
            <input
              type="text"
              value={cms.whatsappLink || ''}
              onChange={(e) => setCms({ ...cms, whatsappLink: e.target.value })}
              placeholder="https://wa.me/message/574JER75TNRRF1"
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono text-base sm:text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Facebook Page Name</label>
              <input
                type="text"
                value={cms.facebookPageName || ''}
                onChange={(e) => setCms({ ...cms, facebookPageName: e.target.value })}
                placeholder="Udaan Finance Loan"
                className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
              />
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Facebook Page URL</label>
              <input
                type="text"
                value={cms.facebookUrl || ''}
                onChange={(e) => setCms({ ...cms, facebookUrl: e.target.value })}
                className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Instagram Handle</label>
              <input
                type="text"
                value={cms.instagramHandle || ''}
                onChange={(e) => setCms({ ...cms, instagramHandle: e.target.value })}
                placeholder="udaan.finserv"
                className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
              />
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Instagram Profile URL</label>
              <input
                type="text"
                value={cms.instagramUrl || ''}
                onChange={(e) => setCms({ ...cms, instagramUrl: e.target.value })}
                className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
              />
            </div>
          </div>
        </div>

        {/* Section Visibility Toggles */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-4">
          {[
            { key: 'showLendingPartners', label: 'Show Lending Partners Everywhere (ON/OFF)' },
            { key: 'showRbiMentions', label: 'Show RBI Mentions Everywhere (ON/OFF)' },
            { key: 'zeroProcessingFeeMode', label: 'Zero Processing Fee (₹0 Everywhere)' },
            { key: 'showCustomerAdvantage', label: 'Show Why Apply Through Us Cards' },
            { key: 'showZeroFeeCharter', label: 'Show ₹0 Advance Fee Charter' },
            { key: 'showKfsSimulator', label: 'Show KFS Cost Simulator' },
            { key: 'showCibilJourneys', label: 'Show CIBIL Recovery Stories' },
            { key: 'showRmVerification', label: 'Show RM Code Verification' },
            { key: 'showCallbackBooking', label: 'Show 15-Min Callback Form' },
          ].map((item) => {
            const isChecked =
              item.key === 'zeroProcessingFeeMode'
                ? cms.zeroProcessingFeeMode !== false
                : Boolean((cms as any)[item.key]);
            return (
              <label key={item.key} className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    if (item.key === 'zeroProcessingFeeMode') {
                      setCms({
                        ...cms,
                        zeroProcessingFeeMode: checked,
                        kfsPrimeFeePct: checked ? 0 : cms.kfsPrimeFeePct === 0 ? 3 : cms.kfsPrimeFeePct,
                        kfsStandardFeePct: checked ? 0 : cms.kfsStandardFeePct === 0 ? 3 : cms.kfsStandardFeePct,
                        statAdvanceFee: checked ? '₹0 Proc. Fee' : '₹0 Adv. Fee',
                      });
                    } else {
                      setCms({ ...cms, [item.key]: checked });
                    }
                  }}
                  className="w-4 h-4 rounded"
                />
                <span>{item.label}</span>
              </label>
            );
          })}
        </div>
      </div>

      {/* 3. RBI KEY FACT STATEMENT (KFS) LIVE RATES & FEES */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <Percent className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            3. RBI Key Fact Statement (KFS) Live Interest &amp; Fee Rules
          </h3>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Prime 720+ ROI (%)</label>
            <input
              type="number"
              step="0.25"
              value={cms.kfsPrimeRoi}
              onChange={(e) => setCms({ ...cms, kfsPrimeRoi: Number(e.target.value) })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Standard 625+ ROI (%)</label>
            <input
              type="number"
              step="0.25"
              value={cms.kfsStandardRoi}
              onChange={(e) => setCms({ ...cms, kfsStandardRoi: Number(e.target.value) })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">500+ CIBIL ROI (%)</label>
            <input
              type="number"
              step="0.25"
              value={cms.kfsInclusionRoi}
              onChange={(e) => setCms({ ...cms, kfsInclusionRoi: Number(e.target.value) })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Prime Proc. Fee (%)</label>
            <input
              type="number"
              step="0.1"
              value={cms.kfsPrimeFeePct}
              onChange={(e) => setCms({ ...cms, kfsPrimeFeePct: Number(e.target.value) })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Standard/NBFC Fee (%)</label>
            <input
              type="number"
              step="0.1"
              value={cms.kfsStandardFeePct}
              onChange={(e) => setCms({ ...cms, kfsStandardFeePct: Number(e.target.value) })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">GST on Fee (%)</label>
            <input
              type="number"
              step="1"
              value={cms.kfsGstPct}
              onChange={(e) => setCms({ ...cms, kfsGstPct: Number(e.target.value) })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold text-base sm:text-xs"
            />
          </div>
        </div>
      </div>

      {/* 4. OFFICIAL RELATIONSHIP MANAGERS (RM LOOKUP DIRECTORY) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              4. Verified Relationship Managers (RM Code Lookup Directory)
            </h3>
          </div>
          <button
            type="button"
            onClick={handleAddRm}
            className="min-h-[38px] px-3 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add RM</span>
          </button>
        </div>

        <div className="space-y-3">
          {cms.rmDirectory.map((rm, idx) => (
            <div
              key={`${rm.code}-${idx}`}
              className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end"
            >
              <div className="md:col-span-2">
                <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">RM Code</label>
                <input
                  type="text"
                  value={rm.code}
                  onChange={(e) => handleRmUpdate(idx, 'code', e.target.value)}
                  className="w-full mt-0.5 p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold"
                />
              </div>
              <div className="md:col-span-2">
                <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">Officer Name</label>
                <input
                  type="text"
                  value={rm.name}
                  onChange={(e) => handleRmUpdate(idx, 'name', e.target.value)}
                  className="w-full mt-0.5 p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold"
                />
              </div>
              <div className="md:col-span-2">
                <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">Role &amp; Branch Hub</label>
                <input
                  type="text"
                  value={rm.hub}
                  onChange={(e) => handleRmUpdate(idx, 'hub', e.target.value)}
                  className="w-full mt-0.5 p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">Languages</label>
                <input
                  type="text"
                  value={rm.languages}
                  onChange={(e) => handleRmUpdate(idx, 'languages', e.target.value)}
                  className="w-full mt-0.5 p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                />
              </div>
              <div className="md:col-span-3">
                <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">Specialization</label>
                <input
                  type="text"
                  value={rm.specialization}
                  onChange={(e) => handleRmUpdate(idx, 'specialization', e.target.value)}
                  className="w-full mt-0.5 p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                />
              </div>
              <div className="md:col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => handleDeleteRm(idx)}
                  className="p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg border border-rose-200 dark:border-rose-800"
                  title="Remove RM"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 5. CIBIL RECOVERY JOURNEYS & CREDIT COMMITTEE */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              5. CIBIL Recovery Stories &amp; Senior Credit Committee
            </h3>
          </div>
          <button
            type="button"
            onClick={handleAddJourney}
            className="min-h-[38px] px-3 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add CIBIL Story</span>
          </button>
        </div>

        <div className="space-y-3">
          {cms.cibilJourneys.map((j, idx) => (
            <div key={j.id} className="p-3.5 rounded-xl bg-amber-50/40 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/70 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  value={j.borrowerLabel}
                  onChange={(e) => handleJourneyUpdate(idx, 'borrowerLabel', e.target.value)}
                  placeholder="Borrower Label"
                  className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold"
                />
                <input
                  type="text"
                  value={j.city}
                  onChange={(e) => handleJourneyUpdate(idx, 'city', e.target.value)}
                  placeholder="City"
                  className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                />
                <input
                  type="text"
                  value={j.duration}
                  onChange={(e) => handleJourneyUpdate(idx, 'duration', e.target.value)}
                  placeholder="Duration"
                  className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleDeleteJourney(idx)}
                    className="px-3 py-1.5 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800 rounded-lg font-bold flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                <input
                  type="text"
                  value={j.startScore}
                  onChange={(e) => handleJourneyUpdate(idx, 'startScore', e.target.value)}
                  placeholder="Start CIBIL"
                  className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono"
                />
                <select
                  value={j.step1Partner}
                  onChange={(e) => handleJourneyUpdate(idx, 'step1Partner', e.target.value)}
                  className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                >
                  {PARTNER_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={j.step1Amount}
                  onChange={(e) => handleJourneyUpdate(idx, 'step1Amount', e.target.value)}
                  placeholder="1st Loan Amt"
                  className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono"
                />
                <input
                  type="text"
                  value={j.endScore}
                  onChange={(e) => handleJourneyUpdate(idx, 'endScore', e.target.value)}
                  placeholder="New CIBIL"
                  className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono text-emerald-700 dark:text-emerald-400 font-bold"
                />
                <select
                  value={j.step2Partner}
                  onChange={(e) => handleJourneyUpdate(idx, 'step2Partner', e.target.value)}
                  className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                >
                  {PARTNER_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={j.step2Amount}
                  onChange={(e) => handleJourneyUpdate(idx, 'step2Amount', e.target.value)}
                  placeholder="Top-up Amt"
                  className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono text-emerald-700 dark:text-emerald-400 font-bold"
                />
              </div>

              <input
                type="text"
                value={j.takeaway}
                onChange={(e) => handleJourneyUpdate(idx, 'takeaway', e.target.value)}
                placeholder="Case Takeaway Summary"
                className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
              />
            </div>
          ))}
        </div>

        {/* Senior Credit Committee */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center gap-1.5 text-slate-800 dark:text-slate-200 font-bold">
            <Users className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <span>Senior Credit Underwriting Committee Members</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {cms.creditCommittee.map((m, idx) => (
              <div key={m.id} className="p-3 bg-slate-50 dark:bg-slate-800/70 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={3}
                    value={m.initials}
                    onChange={(e) => handleCommitteeUpdate(idx, 'initials', e.target.value)}
                    className="w-14 p-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded font-mono font-bold text-center"
                  />
                  <input
                    type="text"
                    value={m.name}
                    onChange={(e) => handleCommitteeUpdate(idx, 'name', e.target.value)}
                    className="flex-1 p-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded font-bold"
                  />
                </div>
                <input
                  type="text"
                  value={m.role}
                  onChange={(e) => handleCommitteeUpdate(idx, 'role', e.target.value)}
                  className="w-full p-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded"
                />
                <input
                  type="text"
                  value={m.experience}
                  onChange={(e) => handleCommitteeUpdate(idx, 'experience', e.target.value)}
                  className="w-full p-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded text-[11px]"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 6. CUSTOMER-FAVOUR ADVANTAGE CARDS (WHY APPLY THROUGH UDAAN FINANCE) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-200 dark:border-amber-800/70 p-5 space-y-4 shadow-xs text-xs">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <HeartHandshake className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              6. Customer-First Promises (Why Borrowers Apply Through You)
            </h3>
          </div>
          <button
            type="button"
            onClick={handleAddAdvantage}
            className="min-h-[38px] px-3 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Promise</span>
          </button>
        </div>

        <div>
          <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Section Headline</label>
          <input
            type="text"
            value={cms.customerAdvantageHeadline}
            onChange={(e) => setCms({ ...cms, customerAdvantageHeadline: e.target.value })}
            className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {cms.customerAdvantages.map((adv, idx) => (
            <div key={adv.id} className="p-3.5 rounded-xl bg-amber-50/40 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/70 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={adv.taglineNote}
                  onChange={(e) => handleAdvantageUpdate(idx, 'taglineNote', e.target.value)}
                  placeholder="Short Badge Note"
                  className="flex-1 p-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-bold text-amber-900 dark:text-amber-300"
                />
                <button
                  type="button"
                  onClick={() => handleDeleteAdvantage(idx)}
                  className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg border border-rose-200 dark:border-rose-800"
                  title="Remove Promise"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <input
                type="text"
                value={adv.title}
                onChange={(e) => handleAdvantageUpdate(idx, 'title', e.target.value)}
                placeholder="Promise Title"
                className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-bold text-slate-900 dark:text-white"
              />
              <textarea
                rows={2}
                value={adv.description}
                onChange={(e) => handleAdvantageUpdate(idx, 'description', e.target.value)}
                placeholder="Customer Benefit Description"
                className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              />
            </div>
          ))}
        </div>
      </div>

      {/* 7. TRUST GUARANTEES STRIP & VERIFIED CUSTOMER REVIEWS */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 shadow-xs text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <MessageSquareQuote className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              7. Trust Guarantees Strip &amp; Verified Customer Reviews
            </h3>
          </div>
          <button
            type="submit"
            className="min-h-[36px] px-3.5 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1.5 text-[11px]"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Trust &amp; Reviews</span>
          </button>
        </div>

        {/* Trust Guarantees Strip Manager */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 cursor-pointer font-extrabold text-slate-900 dark:text-white">
              <input
                type="checkbox"
                checked={cms.showTrustGuaranteesStrip !== false}
                onChange={(e) => setCms({ ...cms, showTrustGuaranteesStrip: e.target.checked })}
                className="w-4 h-4 rounded"
              />
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Show Trust Guarantees Strip on Website (ON/OFF)</span>
            </label>
            <button
              type="button"
              onClick={handleAddTrustItem}
              className="min-h-[34px] px-3 py-1 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1 text-[11px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Trust Tile</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {trustList.map((item, idx) => (
              <div
                key={item.id}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800 dark:text-slate-100">
                    <input
                      type="checkbox"
                      checked={item.isEnabled !== false}
                      onChange={(e) => handleTrustUpdate(idx, 'isEnabled', e.target.checked)}
                      className="w-4 h-4 rounded"
                    />
                    <span>Show Tile #{idx + 1}</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value={item.iconKey}
                      onChange={(e) =>
                        handleTrustUpdate(
                          idx,
                          'iconKey',
                          e.target.value as TrustGuaranteeItem['iconKey']
                        )
                      }
                      className="p-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-semibold"
                    >
                      <option value="paperless">Document Icon</option>
                      <option value="zero_fee">Verified Check Icon</option>
                      <option value="bank">Banknote Icon</option>
                      <option value="advisor">RM Support Icon</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleDeleteTrustItem(idx)}
                      className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg border border-rose-200 dark:border-rose-800"
                      title="Delete Trust Tile"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={item.title}
                  onChange={(e) => handleTrustUpdate(idx, 'title', e.target.value)}
                  placeholder="Guarantee Title"
                  className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold"
                />
                <input
                  type="text"
                  value={item.sub}
                  onChange={(e) => handleTrustUpdate(idx, 'sub', e.target.value)}
                  placeholder="Guarantee Subtitle"
                  className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Verified Customer Reviews Manager */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 cursor-pointer font-extrabold text-slate-900 dark:text-white">
              <input
                type="checkbox"
                checked={cms.showVerifiedReviews !== false}
                onChange={(e) => setCms({ ...cms, showVerifiedReviews: e.target.checked })}
                className="w-4 h-4 rounded"
              />
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              <span>Show Verified Customer Reviews Section on Website (ON/OFF)</span>
            </label>
            <button
              type="button"
              onClick={handleAddReview}
              className="min-h-[34px] px-3 py-1 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1 text-[11px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Customer Review</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Reviews Eyebrow Tag</label>
              <input
                type="text"
                value={cms.reviewsEyebrow ?? DEFAULT_WEBSITE_CONFIG.reviewsEyebrow ?? ''}
                onChange={(e) => setCms({ ...cms, reviewsEyebrow: e.target.value })}
                className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
              />
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Reviews Main Heading</label>
              <input
                type="text"
                value={cms.reviewsHeading ?? DEFAULT_WEBSITE_CONFIG.reviewsHeading ?? ''}
                onChange={(e) => setCms({ ...cms, reviewsHeading: e.target.value })}
                className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
              />
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Rating Summary Line</label>
              <input
                type="text"
                value={cms.reviewsRatingSummary ?? DEFAULT_WEBSITE_CONFIG.reviewsRatingSummary ?? ''}
                onChange={(e) => setCms({ ...cms, reviewsRatingSummary: e.target.value })}
                className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg tabular-nums text-base sm:text-xs"
              />
            </div>
          </div>

          <div className="space-y-3">
            {reviewsList.map((rev, idx) => (
              <div
                key={rev.id}
                className="p-3.5 rounded-xl bg-amber-50/40 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/70 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800 dark:text-slate-100">
                    <input
                      type="checkbox"
                      checked={rev.isEnabled !== false}
                      onChange={(e) => handleReviewUpdate(idx, 'isEnabled', e.target.checked)}
                      className="w-4 h-4 rounded"
                    />
                    <span>Show Review #{idx + 1}</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value={rev.rating}
                      onChange={(e) => handleReviewUpdate(idx, 'rating', Number(e.target.value))}
                      className="p-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold"
                    >
                      {[5, 4, 3, 2, 1].map((s) => (
                        <option key={s} value={s}>
                          {s} Stars
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleDeleteReview(idx)}
                      className="px-2.5 py-1.5 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 border border-rose-200 dark:border-rose-800 rounded-lg font-bold flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                  <input
                    type="text"
                    value={rev.borrowerName}
                    onChange={(e) => handleReviewUpdate(idx, 'borrowerName', e.target.value)}
                    placeholder="Borrower Name"
                    className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold"
                  />
                  <input
                    type="text"
                    value={rev.occupationCity}
                    onChange={(e) => handleReviewUpdate(idx, 'occupationCity', e.target.value)}
                    placeholder="Profession · City"
                    className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                  />
                  <input
                    type="text"
                    value={rev.productLabel}
                    onChange={(e) => handleReviewUpdate(idx, 'productLabel', e.target.value)}
                    placeholder="Product Name"
                    className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-semibold"
                  />
                  <input
                    type="text"
                    value={rev.sanctionedAmount}
                    onChange={(e) => handleReviewUpdate(idx, 'sanctionedAmount', e.target.value)}
                    placeholder="Sanctioned Amt (e.g. ₹6.50 Lakh)"
                    className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-emerald-700 dark:text-emerald-400 rounded-lg font-mono font-bold tabular-nums"
                  />
                  <input
                    type="text"
                    value={rev.tatText}
                    onChange={(e) => handleReviewUpdate(idx, 'tatText', e.target.value)}
                    placeholder="TAT (e.g. Approved in 4 Hrs)"
                    className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                  />
                </div>

                <textarea
                  rows={2}
                  value={rev.story}
                  onChange={(e) => handleReviewUpdate(idx, 'story', e.target.value)}
                  placeholder="Verified customer experience quote"
                  className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 8. TOP FESTIVE / OFFER TICKER BAR STUDIO */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-[#082958] dark:text-amber-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              8. Top Offer Ticker Bar (Website Top Strip)
            </h3>
          </div>
          <button
            type="submit"
            className="min-h-[36px] px-3.5 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1.5 text-[11px]"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Offer Bar</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <label className="flex items-center gap-2 cursor-pointer font-extrabold text-slate-900 dark:text-white">
            <input
              type="checkbox"
              checked={cms.showTopOfferBar !== false}
              onChange={(e) => setCms({ ...cms, showTopOfferBar: e.target.checked })}
              className="w-4 h-4 rounded"
            />
            <span>Show Top Offer Bar on Website (ON/OFF)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={cms.topOfferBarDismissible !== false}
              onChange={(e) => setCms({ ...cms, topOfferBarDismissible: e.target.checked })}
              className="w-4 h-4 rounded"
            />
            <span>Allow Customer to Close (X Button)</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6">
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Offer Ticker Message</label>
            <input
              type="text"
              value={cms.topOfferBarText ?? DEFAULT_WEBSITE_CONFIG.topOfferBarText ?? ''}
              onChange={(e) => setCms({ ...cms, topOfferBarText: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
          <div className="md:col-span-2">
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Bar Colour Theme</label>
            <select
              value={cms.topOfferBarTheme || 'royal_blue'}
              onChange={(e) =>
                setCms({
                  ...cms,
                  topOfferBarTheme: e.target.value as WebsiteCmsConfig['topOfferBarTheme'],
                })
              }
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-semibold"
            >
              <option value="royal_blue">Udaan Royal Blue</option>
              <option value="gold_dark">Midnight Gold</option>
              <option value="emerald">Emerald Green</option>
              <option value="crimson">Festive Crimson</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Button Action</label>
            <select
              value={cms.topOfferBarCtaAction || 'apply'}
              onChange={(e) =>
                setCms({
                  ...cms,
                  topOfferBarCtaAction: e.target.value as WebsiteCmsConfig['topOfferBarCtaAction'],
                })
              }
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-semibold"
            >
              <option value="apply">Open Loan Apply</option>
              <option value="credit_card">Open Credit Card Check</option>
              <option value="callback">Open 15-Min Callback</option>
              <option value="none">Hide CTA Button</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Button Label</label>
            <input
              type="text"
              value={cms.topOfferBarCtaLabel ?? DEFAULT_WEBSITE_CONFIG.topOfferBarCtaLabel ?? ''}
              onChange={(e) => setCms({ ...cms, topOfferBarCtaLabel: e.target.value })}
              className="w-full min-h-[40px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
        </div>

        {/* Live Countdown Timer Controls inside Offer Bar */}
        <div className="p-3.5 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/60 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 cursor-pointer font-extrabold text-slate-900 dark:text-white">
              <input
                type="checkbox"
                checked={cms.showTopOfferCountdown !== false}
                onChange={(e) => setCms({ ...cms, showTopOfferCountdown: e.target.checked })}
                className="w-4 h-4 rounded"
              />
              <Clock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              <span>Show Live Countdown Timer in Top Offer Strip (ON/OFF)</span>
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Timer Prefix Label</label>
              <input
                type="text"
                value={cms.topOfferCountdownLabel ?? 'Ends In'}
                onChange={(e) => setCms({ ...cms, topOfferCountdownLabel: e.target.value })}
                placeholder="Ends In"
                className="w-full min-h-[38px] p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
              />
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Countdown Mode</label>
              <select
                value={cms.topOfferCountdownMode || 'daily_midnight'}
                onChange={(e) =>
                  setCms({
                    ...cms,
                    topOfferCountdownMode: e.target.value as WebsiteCmsConfig['topOfferCountdownMode'],
                  })
                }
                className="w-full min-h-[38px] p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-semibold"
              >
                <option value="daily_midnight">Auto Daily Reset (Midnight 11:59 PM)</option>
                <option value="custom_end">Custom End Date &amp; Time</option>
              </select>
            </div>
            {cms.topOfferCountdownMode === 'custom_end' && (
              <div>
                <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Custom End Date/Time</label>
                <input
                  type="datetime-local"
                  value={(cms.topOfferCountdownEndIso || '').slice(0, 16)}
                  onChange={(e) => setCms({ ...cms, topOfferCountdownEndIso: e.target.value })}
                  className="w-full min-h-[38px] p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono text-xs"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 9. INTERACTIVE SIDE-BY-SIDE EMI & PLAN COMPARISON MATRIX */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              9. Side-by-Side EMI &amp; Plan Comparison Table
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAddEmiTier}
              className="min-h-[34px] px-3 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-bold rounded-lg flex items-center gap-1 text-[11px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Tier Row</span>
            </button>
            <button
              type="submit"
              className="min-h-[34px] px-3.5 py-1 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1.5 text-[11px]"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save EMI Matrix</span>
            </button>
          </div>
        </div>

        <label className="flex items-center gap-2 cursor-pointer font-extrabold text-slate-900 dark:text-white p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <input
            type="checkbox"
            checked={cms.showEmiComparisonMatrix !== false}
            onChange={(e) => setCms({ ...cms, showEmiComparisonMatrix: e.target.checked })}
            className="w-4 h-4 rounded"
          />
          <span>Show Side-by-Side EMI Comparison Table Below Calculator (ON/OFF)</span>
        </label>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Comparison Heading</label>
            <input
              type="text"
              value={cms.emiComparisonHeading ?? DEFAULT_WEBSITE_CONFIG.emiComparisonHeading ?? ''}
              onChange={(e) => setCms({ ...cms, emiComparisonHeading: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Comparison Subheading</label>
            <input
              type="text"
              value={cms.emiComparisonSubheading ?? DEFAULT_WEBSITE_CONFIG.emiComparisonSubheading ?? ''}
              onChange={(e) => setCms({ ...cms, emiComparisonSubheading: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
            />
          </div>
        </div>

        <div className="space-y-3">
          {emiComparisonList.map((row, idx) => (
            <div
              key={row.id}
              className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800 dark:text-slate-100">
                    <input
                      type="checkbox"
                      checked={row.isEnabled !== false}
                      onChange={(e) => handleEmiTierUpdate(idx, 'isEnabled', e.target.checked)}
                      className="w-4 h-4 rounded"
                    />
                    <span>Show Row #{idx + 1}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer font-semibold text-amber-800 dark:text-amber-300">
                    <input
                      type="checkbox"
                      checked={row.isRecommended === true}
                      onChange={(e) => handleEmiTierUpdate(idx, 'isRecommended', e.target.checked)}
                      className="w-4 h-4 rounded"
                    />
                    <span>Highlight as Lowest Cost</span>
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteEmiTier(idx)}
                  className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg border border-rose-200 dark:border-rose-800"
                  title="Delete Comparison Tier"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Plan Title</label>
                  <input
                    type="text"
                    value={row.tierLabel}
                    onChange={(e) => handleEmiTierUpdate(idx, 'tierLabel', e.target.value)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">CIBIL Range Label</label>
                  <input
                    type="text"
                    value={row.cibilRange}
                    onChange={(e) => handleEmiTierUpdate(idx, 'cibilRange', e.target.value)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Annual ROI (% p.a.)</label>
                  <input
                    type="number"
                    step="0.25"
                    min={6}
                    max={36}
                    value={row.annualRoiPct}
                    onChange={(e) => handleEmiTierUpdate(idx, 'annualRoiPct', Number(e.target.value) || 10)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Fee Label (if not ₹0 mode)</label>
                  <input
                    type="text"
                    value={row.processingFeeText}
                    onChange={(e) => handleEmiTierUpdate(idx, 'processingFeeText', e.target.value)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Decision Speed</label>
                  <input
                    type="text"
                    value={row.approvalSpeed}
                    onChange={(e) => handleEmiTierUpdate(idx, 'approvalSpeed', e.target.value)}
                    className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 10. SMART EXIT-INTENT & DWELL CALLBACK POPUP */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              10. Smart Exit-Intent &amp; Dwell Callback Popup
            </h3>
          </div>
          <button
            type="submit"
            className="min-h-[36px] px-3.5 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1.5 text-[11px]"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Smart Popup</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 items-center">
          <label className="flex items-center gap-2 cursor-pointer font-extrabold text-slate-900 dark:text-white">
            <input
              type="checkbox"
              checked={cms.showSmartExitPopup !== false}
              onChange={(e) => setCms({ ...cms, showSmartExitPopup: e.target.checked })}
              className="w-4 h-4 rounded"
            />
            <span>Enable Smart Callback Popup on Website (ON/OFF)</span>
          </label>
          <div className="flex items-center gap-2 sm:justify-end">
            <label className="text-slate-600 dark:text-slate-300 font-semibold">Auto-Show Delay (Sec, min 10s):</label>
            <input
              type="number"
              min={10}
              max={180}
              value={cms.smartExitPopupDelaySeconds ?? 20}
              onChange={(e) =>
                setCms({
                  ...cms,
                  smartExitPopupDelaySeconds: Math.max(10, Number(e.target.value) || 20),
                })
              }
              className="w-20 min-h-[36px] p-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold text-center tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Top Kicker Label</label>
            <input
              type="text"
              value={cms.smartExitPopupBadge ?? DEFAULT_WEBSITE_CONFIG.smartExitPopupBadge ?? ''}
              onChange={(e) => setCms({ ...cms, smartExitPopupBadge: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Popup Headline</label>
            <input
              type="text"
              value={cms.smartExitPopupHeadline ?? DEFAULT_WEBSITE_CONFIG.smartExitPopupHeadline ?? ''}
              onChange={(e) => setCms({ ...cms, smartExitPopupHeadline: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Submit CTA Button Text</label>
            <input
              type="text"
              value={cms.smartExitPopupCtaLabel ?? DEFAULT_WEBSITE_CONFIG.smartExitPopupCtaLabel ?? ''}
              onChange={(e) => setCms({ ...cms, smartExitPopupCtaLabel: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
        </div>

        <div>
          <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Popup Description Text</label>
          <textarea
            rows={2}
            value={cms.smartExitPopupSubtext ?? DEFAULT_WEBSITE_CONFIG.smartExitPopupSubtext ?? ''}
            onChange={(e) => setCms({ ...cms, smartExitPopupSubtext: e.target.value })}
            className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
          />
        </div>
      </div>

      {/* 11. LIVE CITY DISBURSAL SOCIAL-PROOF TOASTS */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <BellRing className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              11. Live City Sanction Social-Proof Toasts (Corner Alert Feed)
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAddLiveToast}
              className="min-h-[34px] px-3 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-bold rounded-lg flex items-center gap-1 text-[11px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Sanction Toast</span>
            </button>
            <button
              type="submit"
              className="min-h-[34px] px-3.5 py-1 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1.5 text-[11px]"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Live Toasts</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 items-center">
          <label className="flex items-center gap-2 cursor-pointer font-extrabold text-slate-900 dark:text-white">
            <input
              type="checkbox"
              checked={cms.showLiveSanctionToasts !== false}
              onChange={(e) => setCms({ ...cms, showLiveSanctionToasts: e.target.checked })}
              className="w-4 h-4 rounded"
            />
            <span>Show Live Sanction Corner Toasts (ON/OFF)</span>
          </label>
          <div className="flex items-center gap-2 sm:justify-end">
            <label className="text-slate-600 dark:text-slate-300 font-semibold">Rotate Every (Sec):</label>
            <input
              type="number"
              min={6}
              max={60}
              value={cms.liveSanctionIntervalSeconds ?? 14}
              onChange={(e) =>
                setCms({
                  ...cms,
                  liveSanctionIntervalSeconds: Math.max(6, Number(e.target.value) || 14),
                })
              }
              className="w-20 min-h-[36px] p-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold text-center tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {liveToastsList.map((toast, idx) => (
            <div
              key={toast.id}
              className="p-3 rounded-xl bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/70 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800 dark:text-slate-100">
                  <input
                    type="checkbox"
                    checked={toast.isEnabled !== false}
                    onChange={(e) => handleLiveToastUpdate(idx, 'isEnabled', e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  <span>Show Alert #{idx + 1}</span>
                </label>
                <button
                  type="button"
                  onClick={() => handleDeleteLiveToast(idx)}
                  className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg border border-rose-200 dark:border-rose-800"
                  title="Delete Alert"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={toast.borrowerName}
                  onChange={(e) => handleLiveToastUpdate(idx, 'borrowerName', e.target.value)}
                  placeholder="Name (e.g. Saurabh M.)"
                  className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold"
                />
                <input
                  type="text"
                  value={toast.city}
                  onChange={(e) => handleLiveToastUpdate(idx, 'city', e.target.value)}
                  placeholder="City (e.g. Pune)"
                  className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                />
                <input
                  type="text"
                  value={toast.amountText}
                  onChange={(e) => handleLiveToastUpdate(idx, 'amountText', e.target.value)}
                  placeholder="Amount (e.g. ₹4,50,000)"
                  className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-emerald-700 dark:text-emerald-400 rounded-lg font-mono font-bold tabular-nums"
                />
                <input
                  type="text"
                  value={toast.productLabel}
                  onChange={(e) => handleLiveToastUpdate(idx, 'productLabel', e.target.value)}
                  placeholder="Product (e.g. Personal Loan)"
                  className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
                />
              </div>
              <input
                type="text"
                value={toast.timeAgoText}
                onChange={(e) => handleLiveToastUpdate(idx, 'timeAgoText', e.target.value)}
                placeholder="Time label (e.g. 12 mins ago)"
                className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg"
              />
            </div>
          ))}
        </div>
      </div>

      {/* 12. PUBLIC LOAN STATUS TRACKER WIDGET */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <FileSearch className="w-4 h-4 text-[#082958] dark:text-amber-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              12. Public Loan Status Tracker Bar (Login-Free Lookup)
            </h3>
          </div>
          <button
            type="submit"
            className="min-h-[36px] px-3.5 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1.5 text-[11px]"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Tracker Bar</span>
          </button>
        </div>

        <label className="flex items-center gap-2 cursor-pointer font-extrabold text-slate-900 dark:text-white p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <input
            type="checkbox"
            checked={cms.showPublicTrackWidget !== false}
            onChange={(e) => setCms({ ...cms, showPublicTrackWidget: e.target.checked })}
            className="w-4 h-4 rounded"
          />
          <span>Show Public Loan Status Lookup Strip Below Hero (ON/OFF)</span>
        </label>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Tracker Heading</label>
            <input
              type="text"
              value={cms.publicTrackHeading ?? DEFAULT_WEBSITE_CONFIG.publicTrackHeading ?? ''}
              onChange={(e) => setCms({ ...cms, publicTrackHeading: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Button Label</label>
            <input
              type="text"
              value={cms.publicTrackButtonLabel ?? DEFAULT_WEBSITE_CONFIG.publicTrackButtonLabel ?? ''}
              onChange={(e) => setCms({ ...cms, publicTrackButtonLabel: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Subheading Text</label>
            <input
              type="text"
              value={cms.publicTrackSubheading ?? DEFAULT_WEBSITE_CONFIG.publicTrackSubheading ?? ''}
              onChange={(e) => setCms({ ...cms, publicTrackSubheading: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Search Input Placeholder</label>
            <input
              type="text"
              value={cms.publicTrackPlaceholder ?? DEFAULT_WEBSITE_CONFIG.publicTrackPlaceholder ?? ''}
              onChange={(e) => setCms({ ...cms, publicTrackPlaceholder: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
            />
          </div>
        </div>
      </div>

      {/* 13. CREDIT HEALTH & LOAN POWER ESTIMATOR */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              13. 10-Sec Credit Health &amp; FOIR Loan Power Check
            </h3>
          </div>
          <button
            type="submit"
            className="min-h-[36px] px-3.5 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1.5 text-[11px]"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Health Estimator</span>
          </button>
        </div>

        <label className="flex items-center gap-2 cursor-pointer font-extrabold text-slate-900 dark:text-white p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <input
            type="checkbox"
            checked={cms.showCreditHealthEstimator !== false}
            onChange={(e) => setCms({ ...cms, showCreditHealthEstimator: e.target.checked })}
            className="w-4 h-4 rounded"
          />
          <span>Show Free Credit Health &amp; Loan Power Estimator on Website (ON/OFF)</span>
        </label>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Section Heading</label>
            <input
              type="text"
              value={cms.creditHealthHeading ?? DEFAULT_WEBSITE_CONFIG.creditHealthHeading ?? ''}
              onChange={(e) => setCms({ ...cms, creditHealthHeading: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Primary Apply CTA Label</label>
            <input
              type="text"
              value={cms.creditHealthCtaLabel ?? DEFAULT_WEBSITE_CONFIG.creditHealthCtaLabel ?? ''}
              onChange={(e) => setCms({ ...cms, creditHealthCtaLabel: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
        </div>

        <div>
          <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Section Subheading</label>
          <input
            type="text"
            value={cms.creditHealthSubheading ?? DEFAULT_WEBSITE_CONFIG.creditHealthSubheading ?? ''}
            onChange={(e) => setCms({ ...cms, creditHealthSubheading: e.target.value })}
            className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Max Safe FOIR (% of Income)</label>
            <input
              type="number"
              min={30}
              max={75}
              value={cms.creditHealthMaxFoirPct ?? 55}
              onChange={(e) => setCms({ ...cms, creditHealthMaxFoirPct: Number(e.target.value) || 55 })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Salaried Loan Multiplier (x)</label>
            <input
              type="number"
              min={6}
              max={36}
              value={cms.creditHealthSalariedMultiplier ?? 18}
              onChange={(e) =>
                setCms({ ...cms, creditHealthSalariedMultiplier: Number(e.target.value) || 18 })
              }
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Business Loan Multiplier (x)</label>
            <input
              type="number"
              min={6}
              max={36}
              value={cms.creditHealthBusinessMultiplier ?? 14}
              onChange={(e) =>
                setCms({ ...cms, creditHealthBusinessMultiplier: Number(e.target.value) || 14 })
              }
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono font-bold tabular-nums"
            />
          </div>
        </div>
      </div>

      {/* 14. 3-STEP BEST LOAN FINDER & DOCUMENT CHECKLIST */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#082958] dark:text-amber-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              14. 3-Step Best Loan Finder &amp; Required Document Checklist
            </h3>
          </div>
          <button
            type="submit"
            className="min-h-[36px] px-3.5 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1.5 text-[11px]"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Loan Finder</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <label className="flex items-center gap-2 cursor-pointer font-extrabold text-slate-900 dark:text-white">
            <input
              type="checkbox"
              checked={cms.showLoanFinderWidget !== false}
              onChange={(e) => setCms({ ...cms, showLoanFinderWidget: e.target.checked })}
              className="w-4 h-4 rounded"
            />
            <span>Show 3-Step Best Loan Finder Section (ON/OFF)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={cms.loanFinderShowDocsChecklist !== false}
              onChange={(e) => setCms({ ...cms, loanFinderShowDocsChecklist: e.target.checked })}
              className="w-4 h-4 rounded"
            />
            <span>Show Required Documents Checklist</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Finder Heading</label>
            <input
              type="text"
              value={cms.loanFinderHeading ?? DEFAULT_WEBSITE_CONFIG.loanFinderHeading ?? ''}
              onChange={(e) => setCms({ ...cms, loanFinderHeading: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">CTA Button Label</label>
            <input
              type="text"
              value={cms.loanFinderCtaLabel ?? DEFAULT_WEBSITE_CONFIG.loanFinderCtaLabel ?? ''}
              onChange={(e) => setCms({ ...cms, loanFinderCtaLabel: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
        </div>

        <div>
          <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Finder Subheading</label>
          <input
            type="text"
            value={cms.loanFinderSubheading ?? DEFAULT_WEBSITE_CONFIG.loanFinderSubheading ?? ''}
            onChange={(e) => setCms({ ...cms, loanFinderSubheading: e.target.value })}
            className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">
              Salaried Documents (separate with | )
            </label>
            <textarea
              rows={2}
              value={cms.loanFinderSalariedDocsText ?? DEFAULT_WEBSITE_CONFIG.loanFinderSalariedDocsText ?? ''}
              onChange={(e) => setCms({ ...cms, loanFinderSalariedDocsText: e.target.value })}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">
              Business / Shop Owner Documents (separate with | )
            </label>
            <textarea
              rows={2}
              value={cms.loanFinderBusinessDocsText ?? DEFAULT_WEBSITE_CONFIG.loanFinderBusinessDocsText ?? ''}
              onChange={(e) => setCms({ ...cms, loanFinderBusinessDocsText: e.target.value })}
              className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
            />
          </div>
        </div>
      </div>

      {/* 15. PUBLIC REFER & EARN CASHBACK SPOTLIGHT */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Gift className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              15. Public Refer &amp; Earn Cashback Program
            </h3>
          </div>
          <button
            type="submit"
            className="min-h-[36px] px-3.5 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1.5 text-[11px]"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Referral Program</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 items-center">
          <label className="flex items-center gap-2 cursor-pointer font-extrabold text-slate-900 dark:text-white">
            <input
              type="checkbox"
              checked={showReferMaster}
              onChange={(e) => setShowReferMaster(e.target.checked)}
              className="w-4 h-4 rounded"
            />
            <span>Master Refer &amp; Earn Program (ON/OFF)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={cms.showPublicReferAndEarn !== false}
              onChange={(e) => setCms({ ...cms, showPublicReferAndEarn: e.target.checked })}
              className="w-4 h-4 rounded"
            />
            <span>Show on Public Website</span>
          </label>
          <div className="flex items-center gap-2 sm:justify-end">
            <label className="text-slate-600 dark:text-slate-300 font-semibold">Reward Per Disbursal (₹):</label>
            <input
              type="number"
              min={0}
              max={25000}
              step={25}
              value={referBonusInr}
              onChange={(e) => setReferBonusInr(Math.max(0, Number(e.target.value) || 0))}
              className="w-24 min-h-[36px] p-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-emerald-700 dark:text-emerald-400 rounded-lg font-mono font-bold text-center tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Referral Section Heading</label>
            <input
              type="text"
              value={cms.referAndEarnHeading ?? DEFAULT_WEBSITE_CONFIG.referAndEarnHeading ?? ''}
              onChange={(e) => setCms({ ...cms, referAndEarnHeading: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Primary CTA Button Label</label>
            <input
              type="text"
              value={cms.referAndEarnCtaLabel ?? DEFAULT_WEBSITE_CONFIG.referAndEarnCtaLabel ?? ''}
              onChange={(e) => setCms({ ...cms, referAndEarnCtaLabel: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold text-base sm:text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Highlight Tagline</label>
            <input
              type="text"
              value={cms.referAndEarnHighlightNote ?? DEFAULT_WEBSITE_CONFIG.referAndEarnHighlightNote ?? ''}
              onChange={(e) => setCms({ ...cms, referAndEarnHighlightNote: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Terms / Payout Note</label>
            <input
              type="text"
              value={cms.referAndEarnTncNote ?? DEFAULT_WEBSITE_CONFIG.referAndEarnTncNote ?? ''}
              onChange={(e) => setCms({ ...cms, referAndEarnTncNote: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-base sm:text-xs"
            />
          </div>
        </div>
      </div>

      {/* 16. Live Bank Interest Rates & Schedule */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Percent className="w-4 h-4 text-[#082958] dark:text-amber-400" />
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">
              16. Bank Interest Rates &amp; Zero-Fee Schedule
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700 dark:text-slate-200 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <input
                type="checkbox"
                checked={cms.showBankRatesSection !== false}
                onChange={(e) => setCms({ ...cms, showBankRatesSection: e.target.checked })}
                className="w-3.5 h-3.5 rounded"
              />
              <span>Show Rates &amp; Advisory Desk</span>
            </label>
            <button
              type="submit"
              className="min-h-[36px] px-3.5 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1.5 text-[11px]"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Rates</span>
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          {(cms.bankRateSchedule && cms.bankRateSchedule.length > 0
            ? cms.bankRateSchedule
            : DEFAULT_WEBSITE_CONFIG.bankRateSchedule || []
          ).map((row, idx, arr) => {
            const updateRow = (patch: Partial<BankRateRowItem>) => {
              const next = arr.map((r, i) => (i === idx ? { ...r, ...patch } : r));
              setCms({ ...cms, bankRateSchedule: next });
            };
            return (
              <div
                key={row.id}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 font-bold text-slate-900 dark:text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={row.isEnabled !== false}
                      onChange={(e) => updateRow({ isEnabled: e.target.checked })}
                      className="w-3.5 h-3.5 rounded"
                    />
                    <span>{row.product || `Row ${idx + 1}`}</span>
                  </label>
                  <select
                    value={row.actionType || 'apply'}
                    onChange={(e) =>
                      updateRow({ actionType: e.target.value as BankRateRowItem['actionType'] })
                    }
                    className="p-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-[11px] font-semibold"
                  >
                    <option value="apply">Open Loan Apply</option>
                    <option value="credit_card">Open Credit Limit</option>
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <input
                    type="text"
                    value={row.product}
                    onChange={(e) => updateRow({ product: e.target.value })}
                    placeholder="Product Name"
                    className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-bold"
                  />
                  <input
                    type="text"
                    value={row.sub}
                    onChange={(e) => updateRow({ sub: e.target.value })}
                    placeholder="Subtitle"
                    className="sm:col-span-2 p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="text"
                    value={row.roi}
                    onChange={(e) => updateRow({ roi: e.target.value })}
                    placeholder="ROI e.g. 10.25% – 16.50% p.a."
                    className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={row.maxLimit}
                      onChange={(e) => updateRow({ maxLimit: e.target.value })}
                      placeholder="Max Limit"
                      className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono"
                    />
                    <input
                      type="text"
                      value={row.fee}
                      onChange={(e) => updateRow({ fee: e.target.value })}
                      placeholder="Fee"
                      className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 17. Bilingual Banking FAQs */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-[#082958] dark:text-amber-400" />
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">
              17. Banking FAQs (English &amp; Hindi)
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700 dark:text-slate-200 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <input
                type="checkbox"
                checked={cms.showFaqSection !== false}
                onChange={(e) => setCms({ ...cms, showFaqSection: e.target.checked })}
                className="w-3.5 h-3.5 rounded"
              />
              <span>Show FAQ Section</span>
            </label>
            <button
              type="button"
              onClick={() => {
                const current =
                  cms.faqItems && cms.faqItems.length > 0
                    ? cms.faqItems
                    : DEFAULT_WEBSITE_CONFIG.faqItems || [];
                const nextItem: FaqItem = {
                  id: `faq-${Date.now()}`,
                  questionEn: 'New Customer Question',
                  questionHi: 'नया ग्राहक सवाल',
                  answerEn: 'Clear banking answer here.',
                  answerHi: 'यहाँ हिंदी में साफ जवाब लिखें।',
                  isEnabled: true,
                };
                setCms({ ...cms, faqItems: [...current, nextItem] });
              }}
              className="min-h-[36px] px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-bold rounded-lg inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add FAQ</span>
            </button>
            <button
              type="submit"
              className="min-h-[36px] px-3.5 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg flex items-center gap-1.5 text-[11px]"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save FAQs</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">FAQ Heading</label>
            <input
              type="text"
              value={cms.faqHeading ?? DEFAULT_WEBSITE_CONFIG.faqHeading ?? ''}
              onChange={(e) => setCms({ ...cms, faqHeading: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-bold"
            />
          </div>
          <div>
            <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">FAQ Subheading</label>
            <input
              type="text"
              value={cms.faqSubheading ?? DEFAULT_WEBSITE_CONFIG.faqSubheading ?? ''}
              onChange={(e) => setCms({ ...cms, faqSubheading: e.target.value })}
              className="w-full min-h-[38px] p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
        </div>

        <div className="space-y-3">
          {(cms.faqItems && cms.faqItems.length > 0
            ? cms.faqItems
            : DEFAULT_WEBSITE_CONFIG.faqItems || []
          ).map((faq, idx, arr) => {
            const updateFaq = (patch: Partial<FaqItem>) => {
              const next = arr.map((f, i) => (i === idx ? { ...f, ...patch } : f));
              setCms({ ...cms, faqItems: next });
            };
            const removeFaq = () => {
              setCms({ ...cms, faqItems: arr.filter((_, i) => i !== idx) });
            };
            return (
              <div
                key={faq.id}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 font-bold text-slate-900 dark:text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={faq.isEnabled !== false}
                      onChange={(e) => updateFaq({ isEnabled: e.target.checked })}
                      className="w-3.5 h-3.5 rounded"
                    />
                    <span>FAQ #{idx + 1}</span>
                  </label>
                  {arr.length > 1 && (
                    <button
                      type="button"
                      onClick={removeFaq}
                      className="text-rose-600 hover:text-rose-700 p-1 rounded"
                      title="Delete FAQ"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={faq.questionEn}
                    onChange={(e) => updateFaq({ questionEn: e.target.value })}
                    placeholder="Question (English)"
                    className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-semibold"
                  />
                  <input
                    type="text"
                    value={faq.questionHi}
                    onChange={(e) => updateFaq({ questionHi: e.target.value })}
                    placeholder="Question (Hindi)"
                    className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-semibold"
                  />
                  <textarea
                    rows={2}
                    value={faq.answerEn}
                    onChange={(e) => updateFaq({ answerEn: e.target.value })}
                    placeholder="Answer (English)"
                    className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <textarea
                    rows={2}
                    value={faq.answerHi}
                    onChange={(e) => updateFaq({ answerHi: e.target.value })}
                    placeholder="Answer (Hindi)"
                    className="p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Publish Action */}
      <div className="flex justify-end">
        <button
          type="submit"
          className="min-h-[48px] px-6 py-3 bg-slate-950 dark:bg-amber-400 hover:bg-slate-900 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-black text-xs sm:text-sm rounded-xl flex items-center gap-2 shadow-sm transition-colors"
        >
          <Save className="w-4 h-4" />
          <span>Publish All Website &amp; Customer Changes Live</span>
        </button>
      </div>
    </form>
  );
};
