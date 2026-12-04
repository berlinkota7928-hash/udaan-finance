import { ApplicationStatus, LendingPartnerName } from '../types/loan';

export function formatINR(amount: number): string {
  if (isNaN(amount) || amount === null || amount === undefined) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatINRShort(amount: number): string {
  if (isNaN(amount)) return '₹0';
  if (amount >= 10000000) {
    return `₹${(amount / 10000000).toFixed(2)} Cr`;
  }
  if (amount >= 100000) {
    return `₹${(amount / 100000).toFixed(2)} Lakh`;
  }
  if (amount >= 1000) {
    return `₹${(amount / 1000).toFixed(1)}k`;
  }
  return `₹${amount}`;
}

export function calculateEMI(principal: number, annualRatePercent: number, tenureMonths: number): number {
  if (!principal || !annualRatePercent || !tenureMonths) return 0;
  const monthlyRate = annualRatePercent / (12 * 100);
  const emi = (principal * monthlyRate * Math.pow(1 + monthlyRate, tenureMonths)) / (Math.pow(1 + monthlyRate, tenureMonths) - 1);
  return Math.round(emi);
}

export const IST_TIMEZONE = 'Asia/Kolkata';

export function formatDate(isoString: string): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatDateOnly(isoString: string): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/**
 * Returns canonical Indian Standard Time (Asia/Kolkata) calendar date key: YYYY-MM-DD
 */
export function getIstDateKey(isoOrDate?: string | Date | number): string {
  const date =
    isoOrDate === undefined
      ? new Date()
      : isoOrDate instanceof Date
      ? isoOrDate
      : new Date(isoOrDate);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value || '';
  const month = parts.find((p) => p.type === 'month')?.value || '';
  const day = parts.find((p) => p.type === 'day')?.value || '';
  return year && month && day ? `${year}-${month}-${day}` : '';
}

export function getTodayIstKey(): string {
  return getIstDateKey(new Date());
}

export function getYesterdayIstKey(): string {
  return getIstDateKey(Date.now() - 24 * 60 * 60 * 1000);
}

export function getLastNDaysIstKeys(days: number): string[] {
  const keys: string[] = [];
  const count = Math.max(1, Math.min(90, Math.floor(days)));
  const nowMs = Date.now();
  for (let i = 0; i < count; i += 1) {
    const key = getIstDateKey(nowMs - i * 24 * 60 * 60 * 1000);
    if (key && !keys.includes(key)) {
      keys.push(key);
    }
  }
  return keys;
}

export function formatIstCalendarLabel(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey;
  const todayKey = getTodayIstKey();
  const yesterdayKey = getYesterdayIstKey();
  const safeMidday = new Date(`${dateKey}T12:00:00+05:30`);
  const shortStr = new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(safeMidday);
  if (dateKey === todayKey) return `Today (Aaj) · ${shortStr}`;
  if (dateKey === yesterdayKey) return `Yesterday (Kal) · ${shortStr}`;
  return shortStr;
}

export function getLiveIstClockLabel(): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(new Date());
}

export function getStatusMeta(status: ApplicationStatus): {
  label: string;
  hindiLabel: string;
  badgeBg: string;
  badgeText: string;
  borderColor: string;
  stepIndex: number;
} {
  switch (status) {
    case 'submitted':
      return {
        label: 'Application Received',
        hindiLabel: 'आवेदन प्राप्त हुआ',
        badgeBg: 'bg-blue-50 text-blue-800 border-blue-200',
        badgeText: 'text-blue-700',
        borderColor: 'border-blue-400',
        stepIndex: 1,
      };
    case 'docs_verified':
      return {
        label: 'KYC & Docs Verified',
        hindiLabel: 'दस्तावेज़ सत्यापित',
        badgeBg: 'bg-amber-50 text-amber-800 border-amber-200',
        badgeText: 'text-amber-700',
        borderColor: 'border-amber-400',
        stepIndex: 2,
      };
    case 'sent_to_partner':
      return {
        label: 'Forwarded to Partner',
        hindiLabel: 'पार्टनर बैंक को भेजा गया',
        badgeBg: 'bg-indigo-50 text-indigo-800 border-indigo-200',
        badgeText: 'text-indigo-700',
        borderColor: 'border-indigo-400',
        stepIndex: 3,
      };
    case 'underwriting':
      return {
        label: 'Credit Underwriting',
        hindiLabel: 'क्रेडिट मूल्यांकन जारी',
        badgeBg: 'bg-purple-50 text-purple-800 border-purple-200',
        badgeText: 'text-purple-700',
        borderColor: 'border-purple-400',
        stepIndex: 3,
      };
    case 'approved':
      return {
        label: 'Approved / Sanctioned',
        hindiLabel: 'ऋण स्वीकृत (Approved)',
        badgeBg: 'bg-emerald-50 text-emerald-800 border-emerald-300',
        badgeText: 'text-emerald-700',
        borderColor: 'border-emerald-500',
        stepIndex: 4,
      };
    case 'rejected':
      return {
        label: 'Rejected by Partner',
        hindiLabel: 'पार्टनर द्वारा अस्वीकृत',
        badgeBg: 'bg-rose-50 text-rose-800 border-rose-300',
        badgeText: 'text-rose-700',
        borderColor: 'border-rose-500',
        stepIndex: 4,
      };
    case 'disbursed':
      return {
        label: 'Loan Disbursed',
        hindiLabel: 'खाते में वितरित (Disbursed)',
        badgeBg: 'bg-emerald-100 text-emerald-900 border-emerald-400',
        badgeText: 'text-emerald-800',
        borderColor: 'border-emerald-600',
        stepIndex: 5,
      };
    default:
      return {
        label: status,
        hindiLabel: status,
        badgeBg: 'bg-slate-100 text-slate-800 border-slate-300',
        badgeText: 'text-slate-700',
        borderColor: 'border-slate-300',
        stepIndex: 1,
      };
  }
}

export function getPartnerBrandMeta(partner: LendingPartnerName | 'Unassigned'): {
  name: string;
  tag: string;
  colorClass: string;
  borderClass: string;
  bgLightClass: string;
  accentHex: string;
} {
  switch (partner) {
    case 'Aditya Birla Capital':
      return {
        name: 'Aditya Birla Capital',
        tag: 'ABFL - Aditya Birla Finance Ltd',
        colorClass: 'text-rose-900',
        borderClass: 'border-rose-200',
        bgLightClass: 'bg-rose-50',
        accentHex: '#991b1b',
      };
    case 'Axis Bank':
      return {
        name: 'Axis Bank',
        tag: 'Axis Bank Retail Lending Desk',
        colorClass: 'text-pink-900',
        borderClass: 'border-pink-200',
        bgLightClass: 'bg-pink-50',
        accentHex: '#9f1239',
      };
    case 'Si Creva Capital':
      return {
        name: 'Si Creva Capital Services',
        tag: 'Si Creva Capital Services Pvt Ltd (NBFC)',
        colorClass: 'text-blue-900',
        borderClass: 'border-blue-200',
        bgLightClass: 'bg-blue-50',
        accentHex: '#0f3876',
      };
    case 'Muthoot Finance':
      return {
        name: 'Muthoot Finance Ltd',
        tag: 'Muthoot Finance Limited (RBI Regd NBFC)',
        colorClass: 'text-red-900',
        borderClass: 'border-red-200',
        bgLightClass: 'bg-red-50',
        accentHex: '#b91c1c',
      };
    case 'Piramal Finance':
      return {
        name: 'Piramal Finance',
        tag: 'Piramal Capital & Housing Finance Ltd',
        colorClass: 'text-orange-900',
        borderClass: 'border-orange-200',
        bgLightClass: 'bg-orange-50',
        accentHex: '#ea580c',
      };
    case 'Home Credit':
      return {
        name: 'Home Credit India',
        tag: 'Home Credit India Finance Pvt Ltd',
        colorClass: 'text-rose-900',
        borderClass: 'border-rose-200',
        bgLightClass: 'bg-rose-50',
        accentHex: '#e11d48',
      };
    case 'TVS Credit':
      return {
        name: 'TVS Credit Services',
        tag: 'TVS Credit Services Limited',
        colorClass: 'text-indigo-900',
        borderClass: 'border-indigo-200',
        bgLightClass: 'bg-indigo-50',
        accentHex: '#1e3a8a',
      };
    case 'Bajaj Finserv':
      return {
        name: 'Bajaj Finserv',
        tag: 'Bajaj Finance Limited',
        colorClass: 'text-sky-900',
        borderClass: 'border-sky-200',
        bgLightClass: 'bg-sky-50',
        accentHex: '#003366',
      };
    default:
      return {
        name: partner || 'Direct Agency Network',
        tag: 'Partner Lending Consortium',
        colorClass: 'text-slate-900',
        borderClass: 'border-slate-200',
        bgLightClass: 'bg-slate-50',
        accentHex: '#334155',
      };
  }
}
