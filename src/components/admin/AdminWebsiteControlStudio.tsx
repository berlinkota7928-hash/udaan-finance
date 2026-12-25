import React, { useEffect, useState } from 'react';
import {
  Palette,
  Clock,
  LayoutGrid,
  Sparkles,
  Eye,
  EyeOff,
  Tag,
  ArrowRight,
  Check,
  Minimize2,
  Maximize2,
  Megaphone,
} from 'lucide-react';
import { FestiveThemePreset, WebsiteCmsConfig } from '../../types/loan';
import {
  getAppConfig,
  saveAppConfig,
  saveWebsiteConfig,
} from '../../utils/storage';
import { FESTIVE_THEME_PRESETS, resolveFestiveTheme } from '../../utils/festiveTheme';

interface AdminWebsiteControlStudioProps {
  cms: WebsiteCmsConfig;
  onCmsUpdated: (next: WebsiteCmsConfig, notice: string) => void;
}

type StudioTab = 'sections' | 'banner' | 'festive';

interface SectionToggleDef {
  key: keyof WebsiteCmsConfig;
  label: string;
  desc: string;
  defaultOn: boolean;
  syncPartnersBar?: boolean;
  keepInMinimal?: boolean;
}

const HOME_SECTION_CONTROLS: SectionToggleDef[] = [
  {
    key: 'showHeroSection',
    label: 'Hero Banner & Estimator',
    desc: 'Main top headline, CTAs & quick eligibility card',
    defaultOn: true,
    keepInMinimal: true,
  },
  {
    key: 'showPublicTrackWidget',
    label: 'Quick Loan Track Bar',
    desc: 'Search by Mobile / PAN / App ID on Home',
    defaultOn: true,
    keepInMinimal: true,
  },
  {
    key: 'showBankingServicesHub',
    label: 'Tools Hub (Finder / Health / EMI)',
    desc: '3-tab loan finder, credit check & EMI calculator',
    defaultOn: true,
    keepInMinimal: true,
  },
  {
    key: 'showHowItWorksSection',
    label: '4-Step Loan Process',
    desc: 'Step-by-step application to payout visual',
    defaultOn: true,
    keepInMinimal: true,
  },
  {
    key: 'showBankRatesSection',
    label: 'Interest Rates & Desk Table',
    desc: 'Loan rates, tenure & credit card comparison',
    defaultOn: true,
    keepInMinimal: false,
  },
  {
    key: 'showVerifiedReviews',
    label: 'Verified Borrower Reviews',
    desc: 'Customer ratings & feedback cards',
    defaultOn: true,
    keepInMinimal: false,
  },
  {
    key: 'showRecentApprovedFeed',
    label: 'Recent Approved Feed',
    desc: 'Latest sanctioned loan showcase cards',
    defaultOn: true,
    keepInMinimal: false,
  },
  {
    key: 'showTrustProofSection',
    label: 'Trust Proof & Stats',
    desc: 'Key numbers & security assurance block',
    defaultOn: true,
    keepInMinimal: false,
  },
  {
    key: 'showTrustCharterSection',
    label: 'Trust Charter & KFS Desk',
    desc: 'Fee transparency, GRO details & KFS simulator',
    defaultOn: true,
    keepInMinimal: true,
  },
  {
    key: 'showFintechStorySection',
    label: 'About / Brand Story',
    desc: 'Company mission & customer advantage section',
    defaultOn: true,
    keepInMinimal: false,
  },
  {
    key: 'showLendingPartners',
    label: 'Lending Partners Showcase',
    desc: 'Partner bank/NBFC logo slider across website',
    defaultOn: false,
    syncPartnersBar: true,
    keepInMinimal: false,
  },
  {
    key: 'showPublicReferAndEarn',
    label: 'Refer & Earn Spotlight',
    desc: 'Referral bonus promotion section on Home',
    defaultOn: true,
    keepInMinimal: false,
  },
  {
    key: 'showFaqSection',
    label: 'Bilingual FAQ Section',
    desc: 'Common questions & answers accordion',
    defaultOn: true,
    keepInMinimal: true,
  },
  {
    key: 'showBottomCtaSection',
    label: 'Bottom Apply CTA Strip',
    desc: 'Final "Ready to Start?" call-to-action bar',
    defaultOn: true,
    keepInMinimal: true,
  },
];

function formatLivePreviewClock(mode: 'daily_midnight' | 'custom_end', endIso?: string): string {
  const now = new Date();
  let target = new Date(now);
  if (mode === 'custom_end' && endIso) {
    const parsed = new Date(endIso).getTime();
    if (!Number.isNaN(parsed)) {
      target = new Date(parsed);
    } else {
      target.setHours(23, 59, 59, 999);
    }
  } else {
    target.setHours(23, 59, 59, 999);
  }
  const diff = Math.max(0, target.getTime() - now.getTime());
  if (diff <= 0) return 'Ended';
  const totalSec = Math.floor(diff / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return d > 0 ? `${d}d ${pad(h)}h:${pad(m)}m:${pad(s)}s` : `${pad(h)}h:${pad(m)}m:${pad(s)}s`;
}

function toDateTimeLocalValue(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

const OFFER_PREVIEW_CLASSES = {
  royal_blue: 'bg-[#082958] text-white',
  gold_dark: 'bg-slate-950 text-amber-100',
  emerald: 'bg-emerald-800 text-white',
  crimson: 'bg-rose-800 text-white',
} as const;

export const AdminWebsiteControlStudio: React.FC<AdminWebsiteControlStudioProps> = ({
  cms,
  onCmsUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<StudioTab>('sections');
  const [previewTick, setPreviewTick] = useState<number>(0);

  useEffect(() => {
    if (activeTab !== 'banner') return;
    const t = window.setInterval(() => setPreviewTick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [activeTab]);

  const activeFestive = resolveFestiveTheme(cms.festiveThemePreset);

  const commitLive = (patch: Partial<WebsiteCmsConfig>, notice: string, syncPartners?: boolean) => {
    const next: WebsiteCmsConfig = { ...cms, ...patch };
    saveWebsiteConfig(next);
    if (syncPartners !== undefined) {
      const appCfg = getAppConfig();
      saveAppConfig({ ...appCfg, showLendingPartnersBar: syncPartners });
    }
    onCmsUpdated(next, notice);
  };

  const isSectionVisible = (item: SectionToggleDef): boolean => {
    const val = cms[item.key];
    if (val === undefined) return item.defaultOn;
    return val === true;
  };

  const visibleCount = HOME_SECTION_CONTROLS.filter(isSectionVisible).length;

  const handleApplyTimerPreset = (preset: 'midnight' | '2h' | '24h' | '3d' | '7d') => {
    if (preset === 'midnight') {
      commitLive(
        {
          showTopOfferBar: true,
          showTopOfferCountdown: true,
          topOfferCountdownMode: 'daily_midnight',
          topOfferCountdownLabel: 'Ends Tonight',
        },
        'Countdown set to Daily Midnight reset (LIVE on website)!'
      );
      return;
    }
    const msMap = {
      '2h': 2 * 3600 * 1000,
      '24h': 24 * 3600 * 1000,
      '3d': 3 * 24 * 3600 * 1000,
      '7d': 7 * 24 * 3600 * 1000,
    };
    const labelMap = {
      '2h': 'Flash Ends In',
      '24h': '24h Offer Ends',
      '3d': 'Sale Ends In',
      '7d': 'Offer Ends In',
    };
    const endIso = new Date(Date.now() + msMap[preset]).toISOString();
    commitLive(
      {
        showTopOfferBar: true,
        showTopOfferCountdown: true,
        topOfferCountdownMode: 'custom_end',
        topOfferCountdownEndIso: endIso,
        topOfferCountdownLabel: labelMap[preset],
      },
      `Offer Countdown set to +${preset.toUpperCase()} LIVE!`
    );
  };

  const handleSelectFestiveTheme = (presetId: FestiveThemePreset) => {
    const meta = resolveFestiveTheme(presetId);
    const showRibbon = presetId !== 'default';
    commitLive(
      {
        festiveThemePreset: presetId,
        topOfferBarTheme: meta.recommendedOfferTheme,
        showFestiveRibbon: showRibbon,
        festiveRibbonText: meta.defaultRibbonText,
      },
      `Festive Theme switched LIVE to ${meta.label}!`
    );
  };

  const previewClock = formatLivePreviewClock(
    cms.topOfferCountdownMode || 'daily_midnight',
    cms.topOfferCountdownEndIso
  );
  // reference previewTick so ESLint/TS knows it drives live refresh
  void previewTick;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-amber-400/70 dark:border-amber-500/40 shadow-sm overflow-hidden">
      {/* Accent Header Bar */}
      <div className="h-1.5 w-full" style={activeFestive.topStripStyle} />

      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-950 text-amber-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                <span>1-Click Website Control Studio</span>
                <span className="text-[11px] font-mono font-bold text-amber-700 dark:text-amber-300">
                  {visibleCount}/{HOME_SECTION_CONTROLS.length} Sections ON · {activeFestive.shortLabel} Theme
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Home page sections ON/OFF, Offer Banner Countdown Timer aur Festive Theme Accent — har click turant live update hota hai.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl shrink-0">
            {(
              [
                { id: 'sections', label: 'Home Sections', icon: LayoutGrid },
                { id: 'banner', label: 'Offer & Timer', icon: Clock },
                { id: 'festive', label: 'Festive Theme', icon: Palette },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition-all ${
                    isActive
                      ? 'bg-slate-950 text-amber-300 dark:bg-amber-400 dark:text-slate-950 shadow-2xs'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* TAB 1: HOME PAGE SECTIONS ON/OFF */}
        {activeTab === 'sections' && (
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Toggle any public Home Page section ON / OFF instantly
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const patch: Partial<WebsiteCmsConfig> = {};
                    HOME_SECTION_CONTROLS.forEach((s) => {
                      if (s.key !== 'showLendingPartners') {
                        (patch as Record<string, boolean>)[s.key] = true;
                      }
                    });
                    commitLive(patch, 'All Home Page sections turned ON live (Partners unchanged).');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>Show All</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const patch: Partial<WebsiteCmsConfig> = {};
                    HOME_SECTION_CONTROLS.forEach((s) => {
                      if (s.key !== 'showLendingPartners') {
                        (patch as Record<string, boolean>)[s.key] = Boolean(s.keepInMinimal);
                      }
                    });
                    commitLive(patch, 'Minimal Clean Home Mode applied live (Core 7 sections visible).');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-amber-400 dark:hover:bg-amber-300 text-amber-300 dark:text-slate-950 text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <Minimize2 className="w-3 h-3" />
                  <span>Minimal Clean Mode</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {HOME_SECTION_CONTROLS.map((item) => {
                const enabled = isSectionVisible(item);
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      const nextVal = !enabled;
                      commitLive(
                        { [item.key]: nextVal } as Partial<WebsiteCmsConfig>,
                        `${item.label} is now ${nextVal ? 'VISIBLE' : 'HIDDEN'} live on website!`,
                        item.syncPartnersBar ? nextVal : undefined
                      );
                    }}
                    className={`p-3 rounded-xl border text-left flex items-start justify-between gap-2.5 transition-all ${
                      enabled
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 hover:border-emerald-400'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 opacity-80 hover:opacity-100'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white block leading-snug">
                        {item.label}
                      </span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-400 block leading-snug mt-0.5">
                        {item.desc}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-1 rounded-lg text-[10px] font-black uppercase inline-flex items-center gap-1 ${
                        enabled
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-300 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {enabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      <span>{enabled ? 'ON' : 'OFF'}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: OFFER BANNER & LIVE COUNTDOWN TIMER */}
        {activeTab === 'banner' && (
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            {/* Live Preview Strip */}
            <div className="space-y-1">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Live Offer Bar Preview (Visible on Mobile &amp; Desktop)
              </span>
              {cms.showTopOfferBar === false ? (
                <div className="p-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 text-center">
                  Offer Banner abhi OFF hai — neeche se ON karein.
                </div>
              ) : (
                <div
                  className={`rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                    OFFER_PREVIEW_CLASSES[cms.topOfferBarTheme || 'royal_blue']
                  }`}
                >
                  <span className="font-semibold inline-flex items-center gap-1.5 min-w-0">
                    <Tag className="w-3.5 h-3.5 shrink-0 opacity-90" />
                    <span className="truncate sm:whitespace-normal">
                      {cms.topOfferBarText || 'Special Digital Loan Offer — Apply Today!'}
                    </span>
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {cms.showTopOfferCountdown !== false && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/15 border border-white/25 font-mono font-black text-[11px] text-amber-300 tabular-nums">
                        <Clock className="w-3 h-3" />
                        <span>{cms.topOfferCountdownLabel || 'Ends In'}:</span>
                        <span>{previewClock}</span>
                      </span>
                    )}
                    {cms.topOfferBarCtaAction !== 'none' && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black text-[11px]">
                        <span>{cms.topOfferBarCtaLabel || 'Apply Now'}</span>
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Quick Switches */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  commitLive(
                    { showTopOfferBar: cms.showTopOfferBar === false },
                    `Top Offer Banner turned ${cms.showTopOfferBar === false ? 'ON' : 'OFF'} live!`
                  )
                }
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl font-black text-xs inline-flex items-center gap-1.5 ${
                  cms.showTopOfferBar !== false
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200'
                }`}
              >
                <Megaphone className="w-3.5 h-3.5" />
                <span>Offer Bar: {cms.showTopOfferBar !== false ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  commitLive(
                    { showTopOfferCountdown: cms.showTopOfferCountdown === false },
                    `Countdown Timer turned ${cms.showTopOfferCountdown === false ? 'ON' : 'OFF'} live!`
                  )
                }
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl font-black text-xs inline-flex items-center gap-1.5 ${
                  cms.showTopOfferCountdown !== false
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Countdown: {cms.showTopOfferCountdown !== false ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  commitLive(
                    { topOfferBarDismissible: cms.topOfferBarDismissible === false },
                    'Dismiss button setting updated live!'
                  )
                }
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Close (X): {cms.topOfferBarDismissible !== false ? 'Allowed' : 'Locked'}
              </button>
            </div>

            {/* 1-Click Countdown Presets */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">
                1-Click Live Countdown Presets
              </span>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'midnight', label: 'Daily Midnight' },
                    { id: '2h', label: '+2 Hours Flash' },
                    { id: '24h', label: '+24 Hours Deal' },
                    { id: '3d', label: '+3 Days Sale' },
                    { id: '7d', label: '+7 Days Campaign' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleApplyTimerPreset(p.id)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-amber-100 dark:bg-slate-800 dark:hover:bg-amber-950/50 border border-slate-300 dark:border-slate-700 font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1"
                  >
                    <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Editable Fields */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="md:col-span-2 lg:col-span-2">
                <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">
                  Offer Banner Message
                </label>
                <input
                  type="text"
                  value={cms.topOfferBarText || ''}
                  onChange={(e) =>
                    commitLive(
                      { topOfferBarText: e.target.value },
                      'Offer banner message updated!'
                    )
                  }
                  placeholder="Festival Loan Offer: Instant Approval in 2 Hours!"
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-semibold text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">
                  Banner Color Theme
                </label>
                <select
                  value={cms.topOfferBarTheme || 'royal_blue'}
                  onChange={(e) =>
                    commitLive(
                      {
                        topOfferBarTheme: e.target.value as WebsiteCmsConfig['topOfferBarTheme'],
                      },
                      'Offer banner color updated live!'
                    )
                  }
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-white"
                >
                  <option value="royal_blue">Royal Navy Blue</option>
                  <option value="gold_dark">Midnight Black &amp; Gold</option>
                  <option value="emerald">Festive Emerald Green</option>
                  <option value="crimson">Urgent Crimson Red</option>
                </select>
              </div>

              <div>
                <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">
                  Countdown Label
                </label>
                <input
                  type="text"
                  value={cms.topOfferCountdownLabel || 'Ends In'}
                  onChange={(e) =>
                    commitLive(
                      { topOfferCountdownLabel: e.target.value },
                      'Countdown label updated!'
                    )
                  }
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-semibold text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">
                  Custom End Date &amp; Time
                </label>
                <input
                  type="datetime-local"
                  value={toDateTimeLocalValue(cms.topOfferCountdownEndIso)}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const iso = new Date(e.target.value).toISOString();
                    commitLive(
                      {
                        topOfferCountdownMode: 'custom_end',
                        topOfferCountdownEndIso: iso,
                        showTopOfferCountdown: true,
                      },
                      'Custom offer countdown date updated live!'
                    );
                  }}
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">
                  CTA Button Text &amp; Action
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={cms.topOfferBarCtaLabel || ''}
                    onChange={(e) =>
                      commitLive(
                        { topOfferBarCtaLabel: e.target.value },
                        'Offer CTA text updated!'
                      )
                    }
                    placeholder="Apply Now"
                    className="flex-1 min-w-0 min-h-[40px] px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-white"
                  />
                  <select
                    value={cms.topOfferBarCtaAction || 'apply'}
                    onChange={(e) =>
                      commitLive(
                        {
                          topOfferBarCtaAction: e.target.value as WebsiteCmsConfig['topOfferBarCtaAction'],
                        },
                        'Offer CTA action updated!'
                      )
                    }
                    className="min-h-[40px] px-2 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-white"
                  >
                    <option value="apply">Apply Loan</option>
                    <option value="credit_card">Credit Card</option>
                    <option value="callback">Callback</option>
                    <option value="none">No Button</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: 1-CLICK FESTIVE THEME ACCENTS */}
        {activeTab === 'festive' && (
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {FESTIVE_THEME_PRESETS.map((preset) => {
                const selected = (cms.festiveThemePreset || 'default') === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectFestiveTheme(preset.id)}
                    className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                      selected
                        ? 'border-slate-950 dark:border-amber-400 ring-2 ring-amber-400/40 bg-amber-50/50 dark:bg-slate-800'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-400'
                    }`}
                  >
                    <span
                      style={{ background: preset.swatchGradient }}
                      className="w-8 h-8 rounded-lg shrink-0 border border-black/10 shadow-2xs flex items-center justify-center"
                    >
                      {selected && <Check className="w-4 h-4 text-white drop-shadow" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white block leading-snug">
                        {preset.label}
                      </span>
                      <span className="text-[10.5px] text-slate-500 dark:text-slate-400 block leading-snug mt-0.5">
                        {preset.subtitle}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Optional Festive Greeting Ribbon Control */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>Festive Greeting Ribbon (Top Bar)</span>
                </strong>
                <button
                  type="button"
                  onClick={() =>
                    commitLive(
                      { showFestiveRibbon: !cms.showFestiveRibbon },
                      `Festive Greeting Ribbon turned ${!cms.showFestiveRibbon ? 'ON' : 'OFF'} live!`
                    )
                  }
                  className={`min-h-[34px] px-3 py-1 rounded-lg font-black text-[11px] ${
                    cms.showFestiveRibbon
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-300 dark:bg-slate-700 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  Ribbon: {cms.showFestiveRibbon ? 'ON' : 'OFF'}
                </button>
              </div>
              <input
                type="text"
                value={cms.festiveRibbonText ?? activeFestive.defaultRibbonText}
                onChange={(e) =>
                  commitLive(
                    { festiveRibbonText: e.target.value },
                    'Festive ribbon text updated!'
                  )
                }
                placeholder="e.g., Shubh Diwali · Special Festival Loan Approval Rates"
                className="w-full min-h-[40px] px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl font-semibold text-slate-900 dark:text-white"
              />
              {cms.showFestiveRibbon && (
                <div
                  className={`rounded-lg px-3 py-1.5 text-center text-[11px] font-bold tracking-wide ${activeFestive.ribbonClassName}`}
                >
                  {cms.festiveRibbonText || activeFestive.defaultRibbonText}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
