import React, { useState, useEffect, useMemo } from 'react';
import {
  LoanApplication,
  RegisteredClient,
  LoginSecurityLog,
  LendingPartnerInfo,
} from '../../types/loan';
import {
  getApplications,
  getRegisteredClients,
  getLoginSecurityLogs,
  getPartnersConfig,
} from '../../utils/storage';
import { classifyTelecomCarrier } from '../../utils/fraudTelemetry';
import { formatINR, formatINRShort, formatDate } from '../../utils/formatters';
import { PartnerLogo } from '../common/BankLogos';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  BarChart3,
  Users,
  MapPin,
  Building2,
  TrendingUp,
  Layers,
  Calendar,
  Radio,
  Smartphone,
  Wifi,
  ShieldCheck,
  ExternalLink,
  Search,
} from 'lucide-react';

type TimeRange = '7d' | '14d' | '30d';
type DataOverlayMode = 'hybrid' | 'live_only';
type IndiaZone = 'All India' | 'West' | 'North' | 'South' | 'East';
type PartnerMetric = 'count' | 'volume' | 'approval';

interface GeoHubSeed {
  city: string;
  state: string;
  zone: Exclude<IndiaZone, 'All India'>;
  lat: number;
  lng: number;
  simulatedUsers: number;
  simulatedAvgTicket: number;
  simulatedDemandIndex: number;
}

const INDIA_HUB_SEEDS: GeoHubSeed[] = [
  { city: 'Mumbai', state: 'Maharashtra', zone: 'West', lat: 19.076, lng: 72.8777, simulatedUsers: 148, simulatedAvgTicket: 420000, simulatedDemandIndex: 96 },
  { city: 'Delhi NCR', state: 'Delhi', zone: 'North', lat: 28.6139, lng: 77.209, simulatedUsers: 134, simulatedAvgTicket: 385000, simulatedDemandIndex: 91 },
  { city: 'Bengaluru', state: 'Karnataka', zone: 'South', lat: 12.9716, lng: 77.5946, simulatedUsers: 118, simulatedAvgTicket: 460000, simulatedDemandIndex: 87 },
  { city: 'Pune', state: 'Maharashtra', zone: 'West', lat: 18.5204, lng: 73.8567, simulatedUsers: 96, simulatedAvgTicket: 350000, simulatedDemandIndex: 79 },
  { city: 'Hyderabad', state: 'Telangana', zone: 'South', lat: 17.385, lng: 78.4867, simulatedUsers: 88, simulatedAvgTicket: 340000, simulatedDemandIndex: 74 },
  { city: 'Ahmedabad', state: 'Gujarat', zone: 'West', lat: 23.0225, lng: 72.5714, simulatedUsers: 76, simulatedAvgTicket: 310000, simulatedDemandIndex: 68 },
  { city: 'Jaipur', state: 'Rajasthan', zone: 'North', lat: 26.9124, lng: 75.7873, simulatedUsers: 64, simulatedAvgTicket: 245000, simulatedDemandIndex: 58 },
  { city: 'Chennai', state: 'Tamil Nadu', zone: 'South', lat: 13.0827, lng: 80.2707, simulatedUsers: 61, simulatedAvgTicket: 325000, simulatedDemandIndex: 56 },
  { city: 'Kolkata', state: 'West Bengal', zone: 'East', lat: 22.5726, lng: 88.3639, simulatedUsers: 57, simulatedAvgTicket: 265000, simulatedDemandIndex: 52 },
  { city: 'Lucknow', state: 'Uttar Pradesh', zone: 'North', lat: 26.8467, lng: 80.9462, simulatedUsers: 52, simulatedAvgTicket: 215000, simulatedDemandIndex: 47 },
  { city: 'Surat', state: 'Gujarat', zone: 'West', lat: 21.1702, lng: 72.8311, simulatedUsers: 45, simulatedAvgTicket: 290000, simulatedDemandIndex: 42 },
  { city: 'Indore', state: 'Madhya Pradesh', zone: 'West', lat: 22.7196, lng: 75.8577, simulatedUsers: 41, simulatedAvgTicket: 225000, simulatedDemandIndex: 38 },
  { city: 'Patna', state: 'Bihar', zone: 'East', lat: 25.5941, lng: 85.1376, simulatedUsers: 36, simulatedAvgTicket: 185000, simulatedDemandIndex: 34 },
  { city: 'Chandigarh', state: 'Punjab / UT', zone: 'North', lat: 30.7333, lng: 76.7794, simulatedUsers: 33, simulatedAvgTicket: 305000, simulatedDemandIndex: 31 },
];

const SIMULATED_PARTNER_BASELINE: Record<string, { apps: number; avgTicket: number; approvalPct: number }> = {
  'Aditya Birla Capital': { apps: 42, avgTicket: 620000, approvalPct: 74 },
  'Bajaj Finserv': { apps: 38, avgTicket: 480000, approvalPct: 71 },
  'Axis Bank': { apps: 34, avgTicket: 740000, approvalPct: 68 },
  'Si Creva Capital': { apps: 31, avgTicket: 145000, approvalPct: 82 },
  'Piramal Finance': { apps: 26, avgTicket: 360000, approvalPct: 76 },
  'Muthoot Finance': { apps: 22, avgTicket: 240000, approvalPct: 79 },
  'Home Credit': { apps: 19, avgTicket: 115000, approvalPct: 81 },
  'TVS Credit': { apps: 16, avgTicket: 165000, approvalPct: 77 },
};

const SIMULATED_CARRIER_BASELINE: Array<{ name: string; count: number; color: string }> = [
  { name: 'Reliance Jio (SIM)', count: 44, color: '#0284c7' },
  { name: 'Bharti Airtel (SIM)', count: 31, color: '#dc2626' },
  { name: 'Vi · Vodafone Idea (SIM)', count: 14, color: '#d97706' },
  { name: 'Fiber / Wi-Fi Broadband', count: 18, color: '#16a34a' },
  { name: 'BSNL / MTNL', count: 6, color: '#475569' },
];

const SIMULATED_DEVICE_BASELINE: Array<{ name: string; count: number; color: string }> = [
  { name: 'Android', count: 78, color: '#16a34a' },
  { name: 'iPhone/iPad', count: 18, color: '#0f172a' },
  { name: 'Desktop', count: 14, color: '#d97706' },
  { name: 'Mobile Web', count: 9, color: '#0284c7' },
];

const PARTNER_CHART_COLORS = [
  '#0f172a',
  '#d97706',
  '#0284c7',
  '#16a34a',
  '#475569',
  '#b45309',
  '#0369a1',
  '#15803d',
  '#64748b',
];

const CARRIER_COLORS: Record<string, string> = {
  'Reliance Jio (SIM)': '#0284c7',
  'Bharti Airtel (SIM)': '#dc2626',
  'Vi · Vodafone Idea (SIM)': '#d97706',
  'BSNL / MTNL': '#475569',
  'Fiber / Wi-Fi Broadband': '#16a34a',
  'Other / Unknown': '#64748b',
};

const DEVICE_COLORS: Record<string, string> = {
  Android: '#16a34a',
  'iPhone/iPad': '#0f172a',
  Desktop: '#d97706',
  'Mobile Web': '#0284c7',
};

function formatDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatShortDay(date: Date): string {
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

function simulatedDailyCount(dayOffsetFromEnd: number): { regs: number; apps: number } {
  const wave = Math.sin((dayOffsetFromEnd + 2) * 0.72) * 3.5 + Math.cos(dayOffsetFromEnd * 1.15) * 2;
  const trendBoost = Math.max(0, (30 - dayOffsetFromEnd) * 0.18);
  const regs = Math.max(3, Math.round(7 + wave + trendBoost));
  const apps = Math.max(2, Math.round(regs * 0.68 + (dayOffsetFromEnd % 3 === 0 ? 1 : 0)));
  return { regs, apps };
}

function projectIndiaCoords(lat: number, lng: number): { x: number; y: number } {
  const minLng = 67.5;
  const maxLng = 96.5;
  const minLat = 7.5;
  const maxLat = 35.5;
  const x = ((lng - minLng) / (maxLng - minLng)) * 390 + 45;
  const y = ((maxLat - lat) / (maxLat - minLat)) * 350 + 35;
  return {
    x: Math.max(28, Math.min(452, x)),
    y: Math.max(28, Math.min(392, y)),
  };
}

function normalizeCarrierBucket(log?: LoginSecurityLog): string {
  if (!log) return 'Other / Unknown';
  const raw = (log.simCarrier || classifyTelecomCarrier(log.isp || '', log.asn || '', log.connectionType || '')).toLowerCase();
  if (raw.includes('jiofiber') || raw.includes('xstream') || raw.includes('wi-fi') || raw.includes('broadband') || raw.includes('fiber')) {
    return 'Fiber / Wi-Fi Broadband';
  }
  if (raw.includes('jio')) return 'Reliance Jio (SIM)';
  if (raw.includes('airtel')) return 'Bharti Airtel (SIM)';
  if (raw.includes('vi ') || raw.includes('vodafone') || raw.includes('idea')) return 'Vi · Vodafone Idea (SIM)';
  if (raw.includes('bsnl') || raw.includes('mtnl')) return 'BSNL / MTNL';
  return 'Other / Unknown';
}

const normalizePhone10 = (raw?: string): string =>
  String(raw || '')
    .replace(/\D/g, '')
    .slice(-10);

export const AdminAnalyticsView: React.FC = () => {
  const [clients, setClients] = useState<RegisteredClient[]>(() => getRegisteredClients());
  const [applications, setApplications] = useState<LoanApplication[]>(() => getApplications());
  const [securityLogs, setSecurityLogs] = useState<LoginSecurityLog[]>(() => getLoginSecurityLogs());
  const [partners, setPartners] = useState<LendingPartnerInfo[]>(() => getPartnersConfig());

  const [timeRange, setTimeRange] = useState<TimeRange>('14d');
  const [dataMode, setDataMode] = useState<DataOverlayMode>('hybrid');
  const [zoneFilter, setZoneFilter] = useState<IndiaZone>('All India');
  const [partnerMetric, setPartnerMetric] = useState<PartnerMetric>('count');
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const [selectedPartner, setSelectedPartner] = useState<string | null>(null);
  const [selectedCarrierFilter, setSelectedCarrierFilter] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState<string>('');

  const loadData = () => {
    setClients(getRegisteredClients());
    setApplications(getApplications());
    setSecurityLogs(getLoginSecurityLogs());
    setPartners(getPartnersConfig());
  };

  useEffect(() => {
    loadData();
    window.addEventListener('vittriddhi_storage_update', loadData);
    return () => window.removeEventListener('vittriddhi_storage_update', loadData);
  }, []);

  const daysCount = timeRange === '7d' ? 7 : timeRange === '14d' ? 14 : 30;

  // Map each client to their latest security telemetry & latest loan application
  const enrichedNewUsers = useMemo(() => {
    return [...clients]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((client) => {
        const p10 = normalizePhone10(client.phone);
        const em = client.email.trim().toLowerCase();
        const latestLog = securityLogs
          .filter(
            (l) =>
              l.clientId === client.id ||
              (p10.length === 10 && normalizePhone10(l.phone) === p10) ||
              (em && (l.email || '').trim().toLowerCase() === em)
          )
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];

        const latestApp = applications
          .filter(
            (a) =>
              (p10.length === 10 && normalizePhone10(a.customer.mobile) === p10) ||
              (em && a.customer.email.trim().toLowerCase() === em)
          )
          .sort(
            (a, b) =>
              new Date(b.updatedAt || b.createdAt).getTime() -
              new Date(a.updatedAt || a.createdAt).getTime()
          )[0];

        const simLabel = latestLog
          ? latestLog.simCarrier ||
            classifyTelecomCarrier(latestLog.isp || '', latestLog.asn || '', latestLog.connectionType || '')
          : 'Pending Login';

        return {
          client,
          latestLog,
          latestApp,
          carrierBucket: normalizeCarrierBucket(latestLog),
          simLabel,
        };
      });
  }, [clients, applications, securityLogs]);

  // 1. Registrations & Loan Applications Time Series (for Recharts AreaChart)
  const registrationSeries = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const liveRegByDay = new Map<string, number>();
    clients.forEach((c) => {
      const d = new Date(c.createdAt);
      if (!Number.isNaN(d.getTime())) {
        const key = formatDayKey(d);
        liveRegByDay.set(key, (liveRegByDay.get(key) || 0) + 1);
      }
    });

    const liveAppByDay = new Map<string, number>();
    applications.forEach((a) => {
      const d = new Date(a.createdAt);
      if (!Number.isNaN(d.getTime())) {
        const key = formatDayKey(d);
        liveAppByDay.set(key, (liveAppByDay.get(key) || 0) + 1);
      }
    });

    const points = [];
    for (let i = daysCount - 1; i >= 0; i--) {
      const dt = new Date(today);
      dt.setDate(today.getDate() - i);
      const key = formatDayKey(dt);
      const liveRegs = liveRegByDay.get(key) || 0;
      const liveApps = liveAppByDay.get(key) || 0;
      const sim = dataMode === 'hybrid' ? simulatedDailyCount(i) : { regs: 0, apps: 0 };
      const totalRegs = liveRegs + sim.regs;
      const totalApps = liveApps + sim.apps;

      points.push({
        key,
        label: formatShortDay(dt),
        liveRegs,
        liveApps,
        totalRegs,
        totalApps,
      });
    }
    return points;
  }, [clients, applications, daysCount, dataMode]);

  const regStats = useMemo(() => {
    const windowRegs = registrationSeries.reduce((s, p) => s + p.totalRegs, 0);
    const liveRegsWindow = registrationSeries.reduce((s, p) => s + p.liveRegs, 0);
    const windowApps = registrationSeries.reduce((s, p) => s + p.totalApps, 0);
    const peakPoint = registrationSeries.reduce(
      (best, p) => (p.totalRegs > best.totalRegs ? p : best),
      registrationSeries[0] || { label: '—', totalRegs: 0 }
    );
    return {
      windowRegs,
      liveRegsWindow,
      windowApps,
      peakLabel: peakPoint.label,
      peakCount: peakPoint.totalRegs,
      avgPerDay: (windowRegs / Math.max(1, registrationSeries.length)).toFixed(1),
    };
  }, [registrationSeries]);

  // 2. Telecom SIM / Carrier & Device Breakdown (Live + Optional Benchmark)
  const carrierDistribution = useMemo(() => {
    const map = new Map<string, number>();
    if (dataMode === 'hybrid') {
      SIMULATED_CARRIER_BASELINE.forEach((b) => map.set(b.name, b.count));
    }
    // Count latest per-user carrier from logs (fallback to all logs if unique user count is 0)
    const loggedClients = enrichedNewUsers.filter((u) => Boolean(u.latestLog));
    if (loggedClients.length > 0) {
      loggedClients.forEach((u) => {
        map.set(u.carrierBucket, (map.get(u.carrierBucket) || 0) + 1);
      });
    } else {
      securityLogs.forEach((l) => {
        const b = normalizeCarrierBucket(l);
        map.set(b, (map.get(b) || 0) + 1);
      });
    }

    const items = Array.from(map.entries())
      .map(([name, value]) => ({
        name,
        value,
        color: CARRIER_COLORS[name] || '#64748b',
      }))
      .filter((i) => i.value > 0)
      .sort((a, b) => b.value - a.value);

    const total = Math.max(1, items.reduce((s, i) => s + i.value, 0));
    return {
      total: items.reduce((s, i) => s + i.value, 0),
      items: items.map((i) => ({
        ...i,
        pct: Math.round((i.value / total) * 100),
      })),
    };
  }, [enrichedNewUsers, securityLogs, dataMode]);

  const deviceDistribution = useMemo(() => {
    const map = new Map<string, number>();
    if (dataMode === 'hybrid') {
      SIMULATED_DEVICE_BASELINE.forEach((d) => map.set(d.name, d.count));
    }
    const loggedClients = enrichedNewUsers.filter((u) => Boolean(u.latestLog));
    if (loggedClients.length > 0) {
      loggedClients.forEach((u) => {
        const dt = u.latestLog!.deviceType || 'Desktop';
        map.set(dt, (map.get(dt) || 0) + 1);
      });
    } else {
      securityLogs.forEach((l) => {
        const dt = l.deviceType || 'Desktop';
        map.set(dt, (map.get(dt) || 0) + 1);
      });
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({
        name,
        count,
        color: DEVICE_COLORS[name] || '#475569',
      }))
      .filter((d) => d.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [enrichedNewUsers, securityLogs, dataMode]);

  // 3. Loan Conversion Funnel Stages (Recharts BarChart)
  const funnelData = useMemo(() => {
    const baseReg = clients.length + (dataMode === 'hybrid' ? 240 : 0);
    const baseKyc =
      clients.filter((c) => c.kycStatus === 'Verified').length + (dataMode === 'hybrid' ? 174 : 0);
    const baseApps = applications.length + (dataMode === 'hybrid' ? 142 : 0);
    const baseApproved =
      applications.filter((a) => a.status === 'approved' || a.status === 'disbursed').length +
      (dataMode === 'hybrid' ? 98 : 0);
    const baseDisbursed =
      applications.filter((a) => a.status === 'disbursed').length + (dataMode === 'hybrid' ? 76 : 0);

    const safeTotal = Math.max(1, baseReg);
    return [
      { stage: 'Registered', users: baseReg, ratePct: 100, fill: '#0f172a' },
      { stage: 'KYC Verified', users: baseKyc, ratePct: Math.round((baseKyc / safeTotal) * 100), fill: '#d97706' },
      { stage: 'Loan Applied', users: baseApps, ratePct: Math.round((baseApps / safeTotal) * 100), fill: '#0284c7' },
      { stage: 'Sanctioned', users: baseApproved, ratePct: Math.round((baseApproved / safeTotal) * 100), fill: '#10b981' },
      { stage: 'Disbursed', users: baseDisbursed, ratePct: Math.round((baseDisbursed / safeTotal) * 100), fill: '#15803d' },
    ];
  }, [clients, applications, dataMode]);

  // 4. Simulated + Live User Locations Heatmap
  const locationHeatmapData = useMemo(() => {
    const hubMap = new Map<
      string,
      {
        city: string;
        state: string;
        zone: Exclude<IndiaZone, 'All India'>;
        lat: number;
        lng: number;
        liveUsers: number;
        simulatedUsers: number;
        totalUsers: number;
        liveLogs: number;
        requestedVolume: number;
        intensity: number;
      }
    >();

    INDIA_HUB_SEEDS.forEach((seed) => {
      const simCount = dataMode === 'hybrid' ? seed.simulatedUsers : 0;
      hubMap.set(seed.city.toLowerCase(), {
        city: seed.city,
        state: seed.state,
        zone: seed.zone,
        lat: seed.lat,
        lng: seed.lng,
        liveUsers: 0,
        simulatedUsers: simCount,
        totalUsers: simCount,
        liveLogs: 0,
        requestedVolume: simCount * Math.round(seed.simulatedAvgTicket * 0.45),
        intensity: simCount,
      });
    });

    const matchCityKey = (rawCity: string): string => {
      const lower = rawCity.trim().toLowerCase();
      if (!lower || lower === 'unknown' || lower === 'location unavailable') return 'mumbai';
      if (lower.includes('delhi') || lower.includes('noida') || lower.includes('gurugram') || lower.includes('gurgaon')) {
        return 'delhi ncr';
      }
      if (lower.includes('bangalore') || lower.includes('bengaluru')) return 'bengaluru';
      for (const k of hubMap.keys()) {
        if (lower.includes(k) || k.includes(lower)) return k;
      }
      return lower;
    };

    clients.forEach((c) => {
      const key = matchCityKey(c.city);
      const existing = hubMap.get(key);
      if (existing) {
        existing.liveUsers += 1;
        existing.totalUsers += 1;
      } else {
        hubMap.set(key, {
          city: c.city || 'Other Hub',
          state: 'India',
          zone: 'North',
          lat: 22.8,
          lng: 79.2,
          liveUsers: 1,
          simulatedUsers: 0,
          totalUsers: 1,
          liveLogs: 0,
          requestedVolume: 0,
          intensity: 1,
        });
      }
    });

    securityLogs.forEach((l) => {
      const key = matchCityKey(l.city || l.declaredCity);
      const existing = hubMap.get(key);
      if (existing) {
        existing.liveLogs += 1;
        if (typeof l.latitude === 'number' && typeof l.longitude === 'number') {
          existing.lat = l.latitude;
          existing.lng = l.longitude;
        }
      }
    });

    applications.forEach((a) => {
      const key = matchCityKey(a.customer.city);
      const existing = hubMap.get(key);
      if (existing) {
        existing.requestedVolume += a.loanRequest.requestedAmount || 0;
      }
    });

    const filtered = Array.from(hubMap.values())
      .filter((h) => zoneFilter === 'All India' || h.zone === zoneFilter)
      .filter((h) => h.totalUsers > 0 || h.liveLogs > 0)
      .sort((a, b) => b.totalUsers + b.liveLogs - (a.totalUsers + a.liveLogs));

    const maxScore = Math.max(1, ...filtered.map((h) => h.totalUsers + h.liveLogs));
    return filtered.map((h) => ({
      ...h,
      heatRatio: Math.min(1, (h.totalUsers + h.liveLogs) / maxScore),
      coords: projectIndiaCoords(h.lat, h.lng),
    }));
  }, [clients, securityLogs, applications, zoneFilter, dataMode]);

  // 5. Lending Partner Application Distribution Chart
  const partnerDistribution = useMemo(() => {
    const partnerNames = new Set<string>();
    partners.forEach((p) => partnerNames.add(p.name));
    applications.forEach((a) => {
      if (a.assignedPartner && a.assignedPartner !== 'Unassigned') {
        partnerNames.add(a.assignedPartner);
      } else if (a.loanRequest.preferredPartner && a.loanRequest.preferredPartner !== 'Best Match') {
        partnerNames.add(a.loanRequest.preferredPartner);
      }
    });

    const rows = Array.from(partnerNames).map((name, idx) => {
      const liveMatched = applications.filter(
        (a) =>
          a.assignedPartner === name ||
          (a.assignedPartner === 'Unassigned' && a.loanRequest.preferredPartner === name)
      );
      const liveApproved = liveMatched.filter(
        (a) => a.status === 'approved' || a.status === 'disbursed'
      ).length;
      const liveVolume = liveMatched.reduce(
        (s, a) => s + (a.sanctionDetails?.sanctionedAmount || a.loanRequest.requestedAmount || 0),
        0
      );

      const simSeed =
        dataMode === 'hybrid'
          ? SIMULATED_PARTNER_BASELINE[name] || { apps: 10, avgTicket: 200000, approvalPct: 72 }
          : { apps: 0, avgTicket: 0, approvalPct: 0 };

      const totalApps = liveMatched.length + simSeed.apps;
      const totalVolume = liveVolume + simSeed.apps * simSeed.avgTicket;
      const estApproved =
        liveApproved + Math.round((simSeed.apps * simSeed.approvalPct) / 100);
      const approvalPct = totalApps > 0 ? Math.round((estApproved / totalApps) * 100) : 0;

      return {
        name,
        color: PARTNER_CHART_COLORS[idx % PARTNER_CHART_COLORS.length],
        liveApps: liveMatched.length,
        simApps: simSeed.apps,
        totalApps,
        totalVolume,
        approvalPct,
        approvedCount: estApproved,
      };
    });

    const activeRows = rows.filter((r) => r.totalApps > 0 || dataMode === 'hybrid');
    const sorted = [...activeRows].sort((a, b) => {
      if (partnerMetric === 'volume') return b.totalVolume - a.totalVolume;
      if (partnerMetric === 'approval') return b.approvalPct - a.approvalPct;
      return b.totalApps - a.totalApps;
    });

    const totalAllApps = Math.max(1, sorted.reduce((s, r) => s + r.totalApps, 0));
    const maxMetricVal = Math.max(
      1,
      ...sorted.map((r) =>
        partnerMetric === 'volume'
          ? r.totalVolume
          : partnerMetric === 'approval'
          ? r.approvalPct
          : r.totalApps
      )
    );

    return {
      totalAllApps: sorted.reduce((s, r) => s + r.totalApps, 0),
      maxMetricVal,
      rows: sorted.map((r) => ({
        ...r,
        sharePct: Math.round((r.totalApps / totalAllApps) * 1000) / 10,
      })),
    };
  }, [partners, applications, dataMode, partnerMetric]);

  const filteredLiveUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return enrichedNewUsers.filter((u) => {
      if (selectedCarrierFilter && u.carrierBucket !== selectedCarrierFilter) return false;
      if (selectedCity) {
        const cName = selectedCity.toLowerCase();
        const userCity = `${u.client.city} ${u.latestLog?.city || ''}`.toLowerCase();
        if (!userCity.includes(cName.split(' ')[0])) return false;
      }
      if (!q) return true;
      const hay = `${u.client.firstName} ${u.client.lastName} ${u.client.phone} ${u.client.city} ${u.latestLog?.ipAddress || ''} ${u.latestLog?.city || ''} ${u.simLabel} ${u.latestLog?.deviceType || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [enrichedNewUsers, selectedCarrierFilter, selectedCity, userSearch]);

  const topCity = locationHeatmapData[0];
  const topPartner = partnerDistribution.rows[0];
  const topCarrier = carrierDistribution.items[0];

  const donutSlices = useMemo(() => {
    const topFive = partnerDistribution.rows.slice(0, 5);
    const restCount = partnerDistribution.rows.slice(5).reduce((s, r) => s + r.totalApps, 0);
    const items = restCount > 0
      ? [...topFive.map((r) => ({ name: r.name, val: r.totalApps, color: r.color })), { name: 'Others', val: restCount, color: '#94a3b8' }]
      : topFive.map((r) => ({ name: r.name, val: r.totalApps, color: r.color }));

    const sum = Math.max(1, items.reduce((s, i) => s + i.val, 0));
    const circumference = 2 * Math.PI * 52;
    let offset = 0;
    return items.map((item) => {
      const len = (item.val / sum) * circumference;
      const slice = {
        ...item,
        pct: Math.round((item.val / sum) * 100),
        dasharray: `${len.toFixed(2)} ${(circumference - len).toFixed(2)}`,
        dashoffset: -offset,
      };
      offset += len;
      return slice;
    });
  }, [partnerDistribution.rows]);

  return (
    <div className="space-y-6">
      {/* Top Toolbar & Controls */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Admin Intelligence Suite</span>
            <span aria-hidden="true">·</span>
            <span>User Telemetry, SIM / ISP &amp; Conversion Graphs</span>
            <span aria-hidden="true">·</span>
            <span>{dataMode === 'hybrid' ? 'Live + Benchmark Overlay' : 'Strict Live DB Only'}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Advanced Analytics — New Users, Location, IP, SIM Carrier &amp; Funnel Graphs
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Time Range Segmented Filter */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
            {([
              { id: '7d', label: '7 Days' },
              { id: '14d', label: '14 Days' },
              { id: '30d', label: '30 Days' },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTimeRange(item.id)}
                className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  timeRange === item.id
                    ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Dataset Overlay Segmented Toggle */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setDataMode('hybrid')}
              className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                dataMode === 'hybrid'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Live + Benchmark
            </button>
            <button
              type="button"
              onClick={() => setDataMode('live_only')}
              className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                dataMode === 'live_only'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Live Portal Only
            </button>
          </div>
        </div>
      </div>

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-semibold">
            <span>New Registrations ({daysCount}d)</span>
            <Users className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <strong className="text-2xl font-black font-mono tabular-nums text-slate-900 dark:text-white">
              {regStats.windowRegs}
            </strong>
            <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
              {regStats.avgPerDay}/day · {clients.length} live
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-semibold">
            <span>Dominant SIM / Carrier</span>
            <Radio className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <strong className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
              {topCarrier ? topCarrier.name : 'Pending Telemetry'}
            </strong>
            <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400 font-bold shrink-0">
              {topCarrier ? `${topCarrier.pct}%` : '—'}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-semibold">
            <span>Top User Location Hub</span>
            <MapPin className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <strong className="text-xl font-black text-slate-900 dark:text-white truncate">
              {topCity ? topCity.city : 'India'}
            </strong>
            <span className="text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
              {topCity ? `${topCity.totalUsers} users` : '0'}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-semibold">
            <span>Most Active Lender</span>
            <Building2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <strong className="text-lg font-black text-slate-900 dark:text-white truncate">
              {topPartner ? topPartner.name : 'Unassigned'}
            </strong>
            <span className="text-xs font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums shrink-0">
              {topPartner ? `${topPartner.sharePct}% share` : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* SECTION 1: INTERACTIVE RECHARTS — REGISTRATIONS & CONVERSION FUNNEL */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 7 Cols: New Signups vs Loan Applications Over Time (Recharts AreaChart) */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>01. New User Signups &amp; Loan Intake Graph</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Daily registrations compared with loan applications · Peak: {regStats.peakLabel} ({regStats.peakCount})
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                Signups
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                Loan Files
              </span>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={registrationSeries} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradRegs" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#d97706" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#d97706" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="gradApps" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#16a34a" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#16a34a" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.22} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '10px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="totalRegs"
                  name="New Users"
                  stroke="#d97706"
                  strokeWidth={2.5}
                  fill="url(#gradRegs)"
                />
                <Area
                  type="monotone"
                  dataKey="totalApps"
                  name="Loan Applications"
                  stroke="#16a34a"
                  strokeWidth={2.2}
                  fill="url(#gradApps)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right 5 Cols: User-to-Disbursal Conversion Funnel Bar Graph */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>02. User-to-Loan Conversion Funnel</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Track drop-offs from Registration to Final Bank Disbursal
            </p>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={funnelData} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.22} />
                <XAxis dataKey="stage" tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  formatter={(value: unknown, _name: unknown, props: { payload?: { ratePct?: number } }) => [
                    `${String(value)} users (${props.payload?.ratePct ?? 0}%)`,
                    'Count',
                  ]}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '10px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="users" radius={[6, 6, 0, 0]}>
                  {funnelData.map((entry, idx) => (
                    <Cell key={`funnel-${idx}`} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* SECTION 2: TELECOM SIM / CARRIER & DEVICE TELEMETRY GRAPHS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 6 Cols: SIM / Telecom Carrier Mix (Recharts PieChart + Interactive Filter) */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Radio className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>03. SIM / Telecom Carrier &amp; Network Share</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Detected via Live IP ASN + ISP + Browser Cellular Network API · Click slice/row to filter users
              </p>
            </div>
            {selectedCarrierFilter && (
              <button
                type="button"
                onClick={() => setSelectedCarrierFilter(null)}
                className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-950 dark:text-amber-300 text-xs font-bold shrink-0"
              >
                Clear Filter ({selectedCarrierFilter})
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
            <div className="sm:col-span-5 h-52">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={carrierDistribution.items}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={74}
                    paddingAngle={2}
                  >
                    {carrierDistribution.items.map((entry, idx) => (
                      <Cell
                        key={`carrier-cell-${idx}`}
                        fill={entry.color}
                        className="cursor-pointer"
                        onClick={() =>
                          setSelectedCarrierFilter(
                            selectedCarrierFilter === entry.name ? null : entry.name
                          )
                        }
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '10px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="sm:col-span-7 space-y-2">
              {carrierDistribution.items.map((item) => {
                const active = selectedCarrierFilter === item.name;
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => setSelectedCarrierFilter(active ? null : item.name)}
                    className={`w-full text-left p-2 rounded-lg border text-xs flex items-center justify-between gap-2 transition-colors ${
                      active
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                        {item.name}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                      {item.value} ({item.pct}%)
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right 6 Cols: Device OS Distribution Bar Graph + Quick Admin Suggestions */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>04. Borrower Device Platforms (Android vs iPhone vs Web)</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Hardware OS distribution captured across user sessions &amp; loan submissions
            </p>
          </div>

          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={deviceDistribution}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 16, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.22} />
                <XAxis type="number" tick={{ fontSize: 10, fill: '#64748b' }} allowDecimals={false} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={84}
                  tick={{ fontSize: 11, fill: '#64748b', fontWeight: 600 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '10px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Users" radius={[0, 6, 6, 0]}>
                  {deviceDistribution.map((d, i) => (
                    <Cell key={`dev-cell-${i}`} fill={d.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* SECTION 3: LIVE NEW USERS FULL CLARITY MATRIX (LOCATION, IP, SIM CARRIER & DEVICE) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>05. New Users Live Directory — Location, IP, SIM / Telecom Carrier &amp; Loan Status</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Complete single-screen clarity of every registered borrower · Showing {filteredLiveUsers.length} of {enrichedNewUsers.length} users
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(selectedCity || selectedCarrierFilter) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCity(null);
                  setSelectedCarrierFilter(null);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-950 dark:text-amber-300 text-xs font-bold"
              >
                Reset Map/Carrier Filter
              </button>
            )}
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search user, IP, Jio/Airtel, city..."
                className="w-full min-h-[38px] pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="p-3">New User Details</th>
                <th className="p-3">Live Location &amp; GPS</th>
                <th className="p-3">IP Address &amp; ASN</th>
                <th className="p-3">SIM / Telecom Carrier</th>
                <th className="p-3">Device &amp; Loan File</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredLiveUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-400">
                    No matching registered users found for the active filter.
                  </td>
                </tr>
              ) : (
                filteredLiveUsers.slice(0, 20).map(({ client, latestLog, latestApp, simLabel }) => {
                  const mapUrl =
                    latestLog?.latitude !== undefined && latestLog?.longitude !== undefined
                      ? `https://www.google.com/maps?q=${latestLog.latitude},${latestLog.longitude}`
                      : null;

                  return (
                    <tr key={client.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="p-3 space-y-0.5">
                        <strong className="text-slate-900 dark:text-white block">
                          {client.firstName} {client.lastName}
                        </strong>
                        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 block">
                          +91 {client.phone} · {client.kycStatus}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono block">
                          Joined {formatDate(client.createdAt)}
                        </span>
                      </td>

                      <td className="p-3 space-y-0.5">
                        <strong className="text-slate-900 dark:text-white block">
                          {latestLog
                            ? `${latestLog.city}${latestLog.region ? `, ${latestLog.region}` : ''}`
                            : client.gpsVerifiedCity || client.city}
                        </strong>
                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 block">
                          Declared: {client.city} · {latestLog?.locationSource || 'Profile'}
                        </span>
                        {mapUrl && (
                          <a
                            href={mapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:underline"
                          >
                            <span>View Map Pin</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </td>

                      <td className="p-3 space-y-0.5 font-mono">
                        <strong className="text-slate-900 dark:text-white flex items-center gap-1">
                          <Wifi className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
                          <span>{latestLog?.ipAddress || 'Pending'}</span>
                        </strong>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                          {latestLog?.asn ? `ASN: ${latestLog.asn}` : 'ISP resolving on login'}
                        </span>
                      </td>

                      <td className="p-3 space-y-0.5">
                        <strong className="text-amber-800 dark:text-amber-300 block">
                          {simLabel}
                        </strong>
                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 block">
                          {latestLog?.connectionType || 'Web / Standard'}
                          {latestLog?.effectiveNetwork && latestLog.effectiveNetwork !== 'Standard'
                            ? ` · ${latestLog.effectiveNetwork}`
                            : ''}
                        </span>
                      </td>

                      <td className="p-3 space-y-0.5">
                        <strong className="text-slate-900 dark:text-white block">
                          {latestApp
                            ? `${formatINR(latestApp.sanctionDetails?.sanctionedAmount || latestApp.loanRequest.requestedAmount)} (${latestApp.loanRequest.loanType})`
                            : `No Loan · Cap ${formatINR(client.preApprovedLimit)}`}
                        </strong>
                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 block">
                          {latestLog
                            ? `${latestLog.deviceType} · ${latestLog.osBrowser} · Risk ${latestLog.riskScore}/100`
                            : 'No active telemetry ping yet'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 4 + 5: 2-COLUMN SPLIT — USER LOCATIONS HEATMAP & LENDING PARTNER DISTRIBUTION */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* LEFT (6 COLS): SIMULATED + LIVE USER LOCATIONS HEATMAP */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <MapPin className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <span>06. Pan-India User Locations Heatmap</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any city pin or row to filter the Live User Directory above
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 overflow-x-auto">
              {(['All India', 'West', 'North', 'South', 'East'] as const).map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoneFilter(z)}
                  className={`px-2 py-1 rounded text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                    zoneFilter === z
                      ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  {z === 'All India' ? 'All' : z}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Geographic Heat Cloud SVG Canvas */}
          <div className="bg-slate-950 rounded-xl border border-slate-800 p-3 relative overflow-hidden">
            <svg
              viewBox="0 0 480 420"
              className="w-full h-72 sm:h-80"
              role="img"
              aria-label="India user locations heatmap"
            >
              <defs>
                <radialGradient id="heatHigh" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#ef4444" stopOpacity="0.82" />
                  <stop offset="45%" stopColor="#f59e0b" stopOpacity="0.42" />
                  <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="heatMed" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.72" />
                  <stop offset="55%" stopColor="#10b981" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="heatLow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.65" />
                  <stop offset="60%" stopColor="#0284c7" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
                </radialGradient>
              </defs>

              {[80, 160, 240, 320, 400].map((gx) => (
                <line
                  key={`gx-${gx}`}
                  x1={gx}
                  y1={20}
                  x2={gx}
                  y2={400}
                  stroke="#1e293b"
                  strokeWidth={1}
                  strokeDasharray="3 5"
                />
              ))}
              {[70, 140, 210, 280, 350].map((gy) => (
                <line
                  key={`gy-${gy}`}
                  x1={24}
                  y1={gy}
                  x2={456}
                  y2={gy}
                  stroke="#1e293b"
                  strokeWidth={1}
                  strokeDasharray="3 5"
                />
              ))}

              <polygon
                points="178,42 222,38 258,74 282,112 344,128 408,118 424,154 390,192 348,228 292,276 248,348 214,386 184,344 154,282 132,226 88,194 96,154 132,126 156,82"
                fill="#0f172a"
                stroke="#334155"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />

              {locationHeatmapData.map((hub) => {
                const heatRadius = 22 + hub.heatRatio * 44;
                const gradId =
                  hub.heatRatio >= 0.65
                    ? 'url(#heatHigh)'
                    : hub.heatRatio >= 0.35
                    ? 'url(#heatMed)'
                    : 'url(#heatLow)';
                const isSelected = selectedCity === hub.city;
                return (
                  <g
                    key={hub.city}
                    className="cursor-pointer"
                    onClick={() => setSelectedCity(isSelected ? null : hub.city)}
                  >
                    <circle cx={hub.coords.x} cy={hub.coords.y} r={heatRadius} fill={gradId} />
                    <circle
                      cx={hub.coords.x}
                      cy={hub.coords.y}
                      r={isSelected ? 7 : 4.5}
                      fill={hub.heatRatio >= 0.65 ? '#fef08a' : '#fbbf24'}
                      stroke="#0f172a"
                      strokeWidth={1.5}
                    />
                    {(hub.heatRatio >= 0.32 || isSelected) && (
                      <text
                        x={hub.coords.x + 8}
                        y={hub.coords.y + 3}
                        className="fill-slate-100 text-[10px] font-semibold"
                      >
                        {hub.city} ({hub.totalUsers})
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 text-[11px] text-slate-300">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                  <span>High Density</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
                  <span>Medium</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" />
                  <span>Emerging</span>
                </span>
              </div>
              <span className="font-mono text-slate-400">
                {locationHeatmapData.length} Active Hubs Shown
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
              <span>Top Cities by User &amp; Access Concentration</span>
              <span className="font-mono text-slate-400">Users / Live Logs / Demand</span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {locationHeatmapData.slice(0, 6).map((hub) => {
                const widthPct = Math.max(8, Math.round(hub.heatRatio * 100));
                const isSelected = selectedCity === hub.city;
                return (
                  <button
                    key={hub.city}
                    type="button"
                    onClick={() => setSelectedCity(isSelected ? null : hub.city)}
                    className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs transition-colors ${
                      isSelected
                        ? 'bg-amber-50 dark:bg-amber-950/30'
                        : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white truncate">
                          {hub.city} <span className="font-normal text-slate-400">· {hub.zone}</span>
                        </span>
                        <span className="font-mono text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                          {hub.totalUsers} users
                          {hub.liveLogs > 0 ? ` · ${hub.liveLogs} pings` : ''}
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            hub.heatRatio >= 0.65
                              ? 'bg-rose-500'
                              : hub.heatRatio >= 0.35
                              ? 'bg-amber-500'
                              : 'bg-sky-500'
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums w-16 text-right shrink-0">
                      {hub.requestedVolume > 0 ? formatINRShort(hub.requestedVolume) : '—'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT (6 COLS): LENDING PARTNER APPLICATION DISTRIBUTION CHART */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>07. Lending Partner Application Distribution</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Which banks &amp; NBFCs receive the most borrower applications
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
              {([
                { id: 'count', label: 'Apps' },
                { id: 'volume', label: 'Volume ₹' },
                { id: 'approval', label: 'Approval %' },
              ] as const).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPartnerMetric(m.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                    partnerMetric === m.id
                      ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
            <div className="sm:col-span-5 flex items-center justify-center">
              <svg viewBox="0 0 140 140" className="w-36 h-36">
                <circle
                  cx="70"
                  cy="70"
                  r="52"
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-700"
                  strokeWidth="18"
                />
                <g transform="rotate(-90 70 70)">
                  {donutSlices.map((slice) => (
                    <circle
                      key={slice.name}
                      cx="70"
                      cy="70"
                      r="52"
                      fill="none"
                      stroke={slice.color}
                      strokeWidth="18"
                      strokeDasharray={slice.dasharray}
                      strokeDashoffset={slice.dashoffset}
                      className="cursor-pointer transition-opacity hover:opacity-80"
                      onClick={() =>
                        setSelectedPartner(selectedPartner === slice.name ? null : slice.name)
                      }
                    />
                  ))}
                </g>
                <text
                  x="70"
                  y="66"
                  textAnchor="middle"
                  className="fill-slate-900 dark:fill-white font-mono text-lg font-black"
                >
                  {partnerDistribution.totalAllApps}
                </text>
                <text
                  x="70"
                  y="83"
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 text-[9px] font-semibold"
                >
                  TOTAL APPS
                </text>
              </svg>
            </div>

            <div className="sm:col-span-7 space-y-2 text-xs">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                Top Application Share
              </span>
              {donutSlices.map((slice) => (
                <div
                  key={slice.name}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: slice.color }}
                    />
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {slice.name}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                    {slice.val} ({slice.pct}%)
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            {partnerDistribution.rows.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-xl">
                No live partner applications recorded yet. Switch to &ldquo;Live + Benchmark&rdquo; or submit an application to populate distribution.
              </div>
            ) : (
              partnerDistribution.rows.map((r) => {
                const rawMetric =
                  partnerMetric === 'volume'
                    ? r.totalVolume
                    : partnerMetric === 'approval'
                    ? r.approvalPct
                    : r.totalApps;
                const barWidth =
                  partnerMetric === 'approval'
                    ? Math.max(4, r.approvalPct)
                    : Math.max(4, Math.round((rawMetric / partnerDistribution.maxMetricVal) * 100));
                const isSelected = selectedPartner === r.name;

                return (
                  <button
                    key={r.name}
                    type="button"
                    onClick={() => setSelectedPartner(isSelected ? null : r.name)}
                    className={`w-full text-left p-2.5 rounded-xl border transition-colors space-y-1.5 ${
                      isSelected
                        ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="inline-block dark:bg-white dark:px-1.5 dark:py-0.5 dark:rounded shrink-0">
                          <PartnerLogo partner={r.name as any} size="sm" variant="icon" />
                        </div>
                        <span className="font-bold text-slate-900 dark:text-white truncate">
                          {r.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums shrink-0">
                        <strong className="text-slate-900 dark:text-white">
                          {partnerMetric === 'volume'
                            ? formatINRShort(r.totalVolume)
                            : partnerMetric === 'approval'
                            ? `${r.approvalPct}% conv`
                            : `${r.totalApps} apps`}
                        </strong>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500 dark:text-slate-400">{r.sharePct}%</span>
                      </div>
                    </div>

                    <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${barWidth}%`, backgroundColor: r.color }}
                      />
                    </div>

                    {isSelected && (
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                        <span>Live Files: {r.liveApps}</span>
                        <span>·</span>
                        <span>Approved: {r.approvedCount} ({r.approvalPct}%)</span>
                        <span>·</span>
                        <span>Total Volume: {formatINRShort(r.totalVolume)}</span>
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Footer Attribution Note */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 px-1">
        <span className="inline-flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          <span>
            Telecom SIM/Carrier is derived in real-time from public IP ASN/ISP &amp; browser Network Information API (hardware SIM slot IMSI requires native Android APK permissions).
          </span>
        </span>
        <span className="font-mono tabular-nums">
          Live DB Counts: {clients.length} Users · {applications.length} Loans · {securityLogs.length} Telemetry Logs
        </span>
      </div>
    </div>
  );
};
