import type { CSSProperties } from 'react';
import { FestiveThemePreset } from '../types/loan';

export interface FestiveThemeMeta {
  id: FestiveThemePreset;
  label: string;
  shortLabel: string;
  subtitle: string;
  swatchGradient: string;
  accentHex: string;
  topStripStyle: CSSProperties;
  navbarTopBorderStyle: CSSProperties;
  footerTopBorderStyle: CSSProperties;
  ribbonClassName: string;
  bottomCtaClassName: string;
  bottomCtaEyebrowClassName: string;
  bottomCtaBorderStyle: CSSProperties;
  primaryCtaClassName: string;
  recommendedOfferTheme: 'royal_blue' | 'gold_dark' | 'emerald' | 'crimson';
  defaultRibbonText: string;
}

export const FESTIVE_THEME_PRESETS: FestiveThemeMeta[] = [
  {
    id: 'default',
    label: 'Udaan Navy & Gold',
    shortLabel: 'Default',
    subtitle: 'Classic trusted banking look',
    swatchGradient: 'linear-gradient(135deg, #082958 0%, #0B3570 60%, #FBBF24 100%)',
    accentHex: '#FBBF24',
    topStripStyle: { background: 'linear-gradient(90deg, #F59E0B, #FBBF24, #F59E0B)' },
    navbarTopBorderStyle: { borderTopColor: '#FBBF24' },
    footerTopBorderStyle: { borderTopColor: 'rgba(251, 191, 36, 0.8)' },
    ribbonClassName: 'bg-[#082958] text-amber-200 border-b border-amber-400/30',
    bottomCtaClassName:
      'bg-gradient-to-r from-[#FFF9E6] via-[#FFFDF7] to-[#FFF6D6] dark:from-slate-950 dark:via-slate-950 dark:to-slate-950 text-[#082958] dark:text-white',
    bottomCtaEyebrowClassName: 'text-amber-700 dark:text-amber-400',
    bottomCtaBorderStyle: { borderTopColor: '#FBBF24' },
    primaryCtaClassName: 'bg-amber-400 hover:bg-amber-300 text-slate-950',
    recommendedOfferTheme: 'royal_blue',
    defaultRibbonText: 'Udaan Finance · Fast-Track Digital Loan Desk',
  },
  {
    id: 'diwali_gold',
    label: 'Diwali Royal Gold',
    shortLabel: 'Diwali',
    subtitle: 'Warm saffron & royal gold glow',
    swatchGradient: 'linear-gradient(135deg, #7C2D12 0%, #B45309 55%, #FCD34D 100%)',
    accentHex: '#F59E0B',
    topStripStyle: { background: 'linear-gradient(90deg, #B45309, #F59E0B, #FDE047, #EA580C)' },
    navbarTopBorderStyle: { borderTopColor: '#EA580C' },
    footerTopBorderStyle: { borderTopColor: '#F59E0B' },
    ribbonClassName:
      'bg-gradient-to-r from-amber-950 via-orange-900 to-amber-950 text-amber-200 border-b border-amber-400/40',
    bottomCtaClassName:
      'bg-gradient-to-r from-amber-50 via-orange-50 to-yellow-50 dark:from-[#1A0E04] dark:via-slate-950 dark:to-[#1C1005] text-[#451A03] dark:text-amber-100',
    bottomCtaEyebrowClassName: 'text-orange-700 dark:text-amber-300',
    bottomCtaBorderStyle: { borderTopColor: '#EA580C' },
    primaryCtaClassName: 'bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950',
    recommendedOfferTheme: 'gold_dark',
    defaultRibbonText: 'Shubh Diwali Loan Mahotsav · Special Festival Approval Rates',
  },
  {
    id: 'holi_teal',
    label: 'Holi Festive Teal',
    shortLabel: 'Holi',
    subtitle: 'Fresh teal, magenta & amber accent',
    swatchGradient: 'linear-gradient(135deg, #0F766E 0%, #DB2777 55%, #FBBF24 100%)',
    accentHex: '#14B8A6',
    topStripStyle: { background: 'linear-gradient(90deg, #0D9488, #EC4899, #F59E0B, #0284C7)' },
    navbarTopBorderStyle: { borderTopColor: '#0D9488' },
    footerTopBorderStyle: { borderTopColor: '#EC4899' },
    ribbonClassName:
      'bg-gradient-to-r from-teal-900 via-fuchsia-900 to-sky-900 text-amber-100 border-b border-teal-400/40',
    bottomCtaClassName:
      'bg-gradient-to-r from-teal-50 via-fuchsia-50/70 to-amber-50 dark:from-[#041D1B] dark:via-slate-950 dark:to-[#1E0A1A] text-slate-900 dark:text-white',
    bottomCtaEyebrowClassName: 'text-teal-700 dark:text-teal-300',
    bottomCtaBorderStyle: { borderTopColor: '#0D9488' },
    primaryCtaClassName: 'bg-teal-600 hover:bg-teal-500 text-white',
    recommendedOfferTheme: 'emerald',
    defaultRibbonText: 'Holi Special Savings · Express Digital Approvals Across India',
  },
  {
    id: 'independence_tri',
    label: 'Independence Tri-Accent',
    shortLabel: '15 Aug',
    subtitle: 'Saffron, white & India green',
    swatchGradient: 'linear-gradient(135deg, #FF671F 0%, #FFFFFF 50%, #046A38 100%)',
    accentHex: '#FF671F',
    topStripStyle: { background: 'linear-gradient(90deg, #FF671F 0%, #FFFFFF 50%, #046A38 100%)' },
    navbarTopBorderStyle: { borderTopColor: '#FF671F' },
    footerTopBorderStyle: { borderTopColor: '#046A38' },
    ribbonClassName:
      'bg-gradient-to-r from-[#FF671F] via-[#0B2B6B] to-[#046A38] text-white border-b border-white/20',
    bottomCtaClassName:
      'bg-gradient-to-r from-orange-50 via-white to-emerald-50 dark:from-[#1B0E06] dark:via-slate-950 dark:to-[#041A10] text-[#082958] dark:text-white',
    bottomCtaEyebrowClassName: 'text-orange-700 dark:text-orange-300',
    bottomCtaBorderStyle: { borderTopColor: '#FF671F' },
    primaryCtaClassName: 'bg-[#046A38] hover:bg-[#058246] text-white',
    recommendedOfferTheme: 'emerald',
    defaultRibbonText: 'Azadi Financial Freedom Offer · Paperless Loans Made Simple',
  },
  {
    id: 'republic_royal',
    label: 'Republic Royal Blue',
    shortLabel: '26 Jan',
    subtitle: 'Ashoka blue with subtle tri-stripe',
    swatchGradient: 'linear-gradient(135deg, #1E3A8A 0%, #FF671F 55%, #16A34A 100%)',
    accentHex: '#1D4ED8',
    topStripStyle: { background: 'linear-gradient(90deg, #EA580C 0%, #1D4ED8 50%, #15803D 100%)' },
    navbarTopBorderStyle: { borderTopColor: '#1D4ED8' },
    footerTopBorderStyle: { borderTopColor: '#2563EB' },
    ribbonClassName:
      'bg-gradient-to-r from-slate-950 via-[#082958] to-slate-950 text-sky-200 border-b border-sky-400/35',
    bottomCtaClassName:
      'bg-gradient-to-r from-blue-50 via-white to-indigo-50 dark:from-[#07132B] dark:via-slate-950 dark:to-[#0B1733] text-[#082958] dark:text-white',
    bottomCtaEyebrowClassName: 'text-blue-700 dark:text-sky-300',
    bottomCtaBorderStyle: { borderTopColor: '#1D4ED8' },
    primaryCtaClassName: 'bg-[#082958] hover:bg-[#0B3570] text-white',
    recommendedOfferTheme: 'royal_blue',
    defaultRibbonText: 'Republic Day Finance Drive · Transparent Rates & Fast Disbursal',
  },
  {
    id: 'new_year_platinum',
    label: 'New Year Platinum',
    shortLabel: 'New Year',
    subtitle: 'Midnight indigo & champagne gold',
    swatchGradient: 'linear-gradient(135deg, #0F172A 0%, #312E81 55%, #FDE68A 100%)',
    accentHex: '#FDE68A',
    topStripStyle: { background: 'linear-gradient(90deg, #312E81, #FDE68A, #4338CA)' },
    navbarTopBorderStyle: { borderTopColor: '#4F46E5' },
    footerTopBorderStyle: { borderTopColor: '#6366F1' },
    ribbonClassName:
      'bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-950 text-amber-200 border-b border-indigo-400/40',
    bottomCtaClassName:
      'bg-gradient-to-r from-indigo-50 via-slate-50 to-amber-50 dark:from-[#0D0B21] dark:via-slate-950 dark:to-[#13112E] text-slate-900 dark:text-white',
    bottomCtaEyebrowClassName: 'text-indigo-700 dark:text-indigo-300',
    bottomCtaBorderStyle: { borderTopColor: '#4F46E5' },
    primaryCtaClassName: 'bg-indigo-600 hover:bg-indigo-500 text-white',
    recommendedOfferTheme: 'gold_dark',
    defaultRibbonText: 'New Year Fresh Credit Goals · Unlock Your Best Loan Offer Today',
  },
  {
    id: 'emerald_fest',
    label: 'Emerald Prosperity',
    shortLabel: 'Emerald',
    subtitle: 'Rich emerald green & gold shine',
    swatchGradient: 'linear-gradient(135deg, #064E3B 0%, #059669 60%, #FBBF24 100%)',
    accentHex: '#10B981',
    topStripStyle: { background: 'linear-gradient(90deg, #047857, #10B981, #FBBF24)' },
    navbarTopBorderStyle: { borderTopColor: '#059669' },
    footerTopBorderStyle: { borderTopColor: '#10B981' },
    ribbonClassName:
      'bg-gradient-to-r from-emerald-950 via-emerald-900 to-teal-950 text-emerald-100 border-b border-emerald-400/35',
    bottomCtaClassName:
      'bg-gradient-to-r from-emerald-50 via-white to-amber-50/70 dark:from-[#031B13] dark:via-slate-950 dark:to-[#041E18] text-emerald-950 dark:text-white',
    bottomCtaEyebrowClassName: 'text-emerald-700 dark:text-emerald-300',
    bottomCtaBorderStyle: { borderTopColor: '#059669' },
    primaryCtaClassName: 'bg-emerald-600 hover:bg-emerald-500 text-white',
    recommendedOfferTheme: 'emerald',
    defaultRibbonText: 'Prosperity Season Special · Smart EMIs & Instant Digital Verification',
  },
];

export function resolveFestiveTheme(preset?: FestiveThemePreset): FestiveThemeMeta {
  return (
    FESTIVE_THEME_PRESETS.find((t) => t.id === preset) || FESTIVE_THEME_PRESETS[0]
  );
}
