import type { AppAdminConfig } from '../types/loan';

export type CreditCardVisualThemeId = NonNullable<AppAdminConfig['creditCardVisualTheme']>;

export interface CreditCardVisualThemeSpec {
  id: CreditCardVisualThemeId;
  label: string;
  gradientClass: string;
  borderClass: string;
  accentTextClass: string;
  subTextClass: string;
  swatchHex: string;
}

export const CREDIT_CARD_VISUAL_THEMES: CreditCardVisualThemeSpec[] = [
  {
    id: 'midnight_platinum',
    label: 'Midnight Platinum Blue',
    gradientClass: 'bg-gradient-to-br from-[#071836] via-[#0B2A5B] to-[#041024]',
    borderClass: 'border-sky-300/25',
    accentTextClass: 'text-lime-300',
    subTextClass: 'text-sky-200/85',
    swatchHex: '#0B2A5B',
  },
  {
    id: 'obsidian_black',
    label: 'Obsidian Metal Black',
    gradientClass: 'bg-gradient-to-br from-[#14171F] via-[#090B10] to-[#1F2430]',
    borderClass: 'border-slate-500/35',
    accentTextClass: 'text-amber-300',
    subTextClass: 'text-slate-300',
    swatchHex: '#14171F',
  },
  {
    id: 'royal_emerald',
    label: 'Royal Emerald Reserve',
    gradientClass: 'bg-gradient-to-br from-[#052E2B] via-[#064E3B] to-[#021F1A]',
    borderClass: 'border-emerald-300/30',
    accentTextClass: 'text-emerald-300',
    subTextClass: 'text-emerald-100/85',
    swatchHex: '#064E3B',
  },
  {
    id: 'imperial_gold',
    label: 'Imperial Navy & Gold',
    gradientClass: 'bg-gradient-to-br from-[#2B1F0A] via-[#4A320C] to-[#171005]',
    borderClass: 'border-amber-300/40',
    accentTextClass: 'text-amber-200',
    subTextClass: 'text-amber-100/85',
    swatchHex: '#4A320C',
  },
];

export function resolveCreditCardVisualTheme(
  id?: AppAdminConfig['creditCardVisualTheme']
): CreditCardVisualThemeSpec {
  return (
    CREDIT_CARD_VISUAL_THEMES.find((t) => t.id === id) || CREDIT_CARD_VISUAL_THEMES[0]
  );
}
