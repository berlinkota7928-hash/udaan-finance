import type { CSSProperties } from 'react';
import type { AppAdminConfig } from '../types/loan';

export type ClientHeaderPresetId = NonNullable<AppAdminConfig['clientHeaderThemePreset']>;

export interface HeaderPresetDefinition {
  id: Exclude<ClientHeaderPresetId, 'custom'>;
  label: string;
  swatchHex: string;
  gradientClass: string;
  isLight: boolean;
}

export const CLIENT_HEADER_PRESETS: HeaderPresetDefinition[] = [
  {
    id: 'udaan_blue',
    label: 'Udaan Signature Blue',
    swatchHex: '#082958',
    gradientClass: 'bg-gradient-to-b from-[#082958] via-[#0B3570] to-[#051B3B] border-b border-white/15',
    isLight: false,
  },
  {
    id: 'royal_blue',
    label: 'Royal Fintech Blue',
    swatchHex: '#1D4ED8',
    gradientClass: 'bg-gradient-to-b from-[#1D4ED8] via-[#1E40AF] to-[#172554] border-b border-white/15',
    isLight: false,
  },
  {
    id: 'midnight_navy',
    label: 'Deep Midnight Navy',
    swatchHex: '#06183A',
    gradientClass: 'bg-gradient-to-b from-[#06183A] via-[#0B2B66] to-[#041028] border-b border-white/15',
    isLight: false,
  },
  {
    id: 'crisp_white',
    label: 'Crisp Pure White',
    swatchHex: '#FFFFFF',
    gradientClass: 'bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800',
    isLight: true,
  },
  {
    id: 'emerald_green',
    label: 'Banking Emerald',
    swatchHex: '#047857',
    gradientClass: 'bg-gradient-to-b from-[#065F46] via-[#047857] to-[#022C22] border-b border-white/15',
    isLight: false,
  },
  {
    id: 'executive_slate',
    label: 'Executive Charcoal',
    swatchHex: '#0F172A',
    gradientClass: 'bg-gradient-to-b from-[#0F172A] via-[#1E293B] to-[#090D16] border-b border-white/15',
    isLight: false,
  },
  {
    id: 'amber_gold',
    label: 'Udaan Gold Cream',
    swatchHex: '#FDE68A',
    gradientClass: 'bg-gradient-to-b from-[#FFFBEB] via-[#FEF3C7] to-[#FDE68A] dark:from-slate-900 dark:to-slate-900 border-b border-amber-300/80 dark:border-slate-800',
    isLight: true,
  },
  {
    id: 'executive_maroon',
    label: 'Imperial Maroon',
    swatchHex: '#991B1B',
    gradientClass: 'bg-gradient-to-b from-[#7F1D1D] via-[#991B1B] to-[#450A0A] border-b border-white/15',
    isLight: false,
  },
];

export function normalizeHexColor(raw?: string): string {
  const cleaned = (raw || '').trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  if (/^[0-9A-Fa-f]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  return '#082958';
}

export function isHexColorLight(hex: string): boolean {
  const normalized = normalizeHexColor(hex);
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  const perceivedBrightness = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return perceivedBrightness > 0.62;
}

export interface ResolvedHeaderTheme {
  preset: ClientHeaderPresetId;
  label: string;
  swatchHex: string;
  isLight: boolean;
  headerClassName: string;
  headerStyle?: CSSProperties;
}

export function resolveClientHeaderTheme(config?: Partial<AppAdminConfig>): ResolvedHeaderTheme {
  const preset = config?.clientHeaderThemePreset || 'udaan_blue';
  if (preset === 'custom') {
    const customHex = normalizeHexColor(config?.clientHeaderCustomHex);
    const isLight = isHexColorLight(customHex);
    return {
      preset: 'custom',
      label: `Custom (${customHex})`,
      swatchHex: customHex,
      isLight,
      headerClassName: isLight
        ? 'text-slate-900 border-b border-slate-200/90'
        : 'text-white border-b border-white/15',
      headerStyle: { backgroundColor: customHex },
    };
  }

  const matched =
    CLIENT_HEADER_PRESETS.find((item) => item.id === preset) || CLIENT_HEADER_PRESETS[0];

  return {
    preset: matched.id,
    label: matched.label,
    swatchHex: matched.swatchHex,
    isLight: matched.isLight,
    headerClassName: `${matched.gradientClass} ${
      matched.isLight ? 'text-slate-900 dark:text-white' : 'text-white'
    }`,
  };
}
