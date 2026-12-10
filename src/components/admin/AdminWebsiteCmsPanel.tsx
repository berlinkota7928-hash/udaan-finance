import React, { useState, useEffect } from 'react';
import {
  WebsiteCmsConfig,
  RelationshipManager,
  CibilJourneyItem,
  LendingPartnerName,
  CustomerAdvantageItem,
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
} from 'lucide-react';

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

export const AdminWebsiteCmsPanel: React.FC = () => {
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());
  const [savedToast, setSavedToast] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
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
    if (appCfg.showLendingPartnersBar !== wantPartners) {
      saveAppConfig({ ...appCfg, showLendingPartnersBar: wantPartners });
    }
    showSaved('All Website, Trust Charter, KFS & RM changes are now LIVE on Customer Side!');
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
