import React, { useState, useEffect, useMemo } from 'react';
import { LoginSecurityLog, RegisteredClient } from '../../types/loan';
import {
  getLoginSecurityLogs,
  getRegisteredClients,
  updateLoginSecurityLog,
  updateRegisteredClient,
  findClientByPhoneOrEmail,
} from '../../utils/storage';
import { recordClientSecurityEvent } from '../../utils/fraudTelemetry';
import { formatDate } from '../../utils/formatters';
import {
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  MapPin,
  Activity,
  Ban,
  Unlock,
  Search,
  Globe,
  RefreshCw,
  AlertTriangle,
  Wifi,
} from 'lucide-react';

interface DeviceAggregate {
  deviceId: string;
  deviceType: string;
  osBrowser: string;
  attempts: number;
  blockedAttempts: number;
  maxRiskScore: number;
  uniquePhones: string[];
  clientNames: string[];
  cities: string[];
  lastSeen: string;
  anySuspended: boolean;
  allSuspended: boolean;
}

interface GeoCluster {
  key: string;
  city: string;
  region: string;
  country: string;
  isp: string;
  lat: number;
  lng: number;
  hasExactCoords: boolean;
  attempts: number;
  mismatchCount: number;
  maxRiskScore: number;
  ips: string[];
  phones: string[];
  clientNames: string[];
  lastSeen: string;
}

interface VelocityAccount {
  phone: string;
  clientName: string;
  clientId: string;
  totalAttempts: number;
  burst10m: number;
  rate1h: number;
  uniqueDevices: number;
  uniqueIps: number;
  uniqueCities: number;
  maxRiskScore: number;
  flags: string[];
  lastSeen: string;
  lastIp: string;
  lastCity: string;
  isSuspended: boolean;
}

const CITY_CENTROIDS: Record<string, [number, number]> = {
  mumbai: [19.076, 72.8777],
  pune: [18.5204, 73.8567],
  delhi: [28.6139, 77.209],
  'new delhi': [28.6139, 77.209],
  bengaluru: [12.9716, 77.5946],
  bangalore: [12.9716, 77.5946],
  ahmedabad: [23.0225, 72.5714],
  jaipur: [26.9124, 75.7873],
  hyderabad: [17.385, 78.4867],
  chennai: [13.0827, 80.2707],
  kolkata: [22.5726, 88.3639],
  surat: [21.1702, 72.8311],
  nagpur: [21.1458, 79.0882],
  indore: [22.7196, 75.8577],
  lucknow: [26.8467, 80.9462],
  patna: [25.5941, 85.1376],
  bhopal: [23.2599, 77.4126],
  chandigarh: [30.7333, 76.7794],
};

function resolveCoords(log: LoginSecurityLog): { lat: number; lng: number; exact: boolean } {
  if (typeof log.latitude === 'number' && typeof log.longitude === 'number') {
    return { lat: log.latitude, lng: log.longitude, exact: true };
  }
  const key = log.city.trim().toLowerCase();
  const match = Object.entries(CITY_CENTROIDS).find(([cityName]) => key.includes(cityName));
  if (match) {
    return { lat: match[1][0], lng: match[1][1], exact: false };
  }
  // Fallback center near Central India for unmapped cities
  return { lat: 21.5, lng: 78.5, exact: false };
}

function computeMax10mBurst(timestampsMs: number[]): number {
  if (timestampsMs.length === 0) return 0;
  const sorted = [...timestampsMs].sort((a, b) => a - b);
  let maxWindow = 1;
  let left = 0;
  const tenMinMs = 10 * 60 * 1000;
  for (let right = 0; right < sorted.length; right++) {
    while (sorted[right] - sorted[left] > tenMinMs) {
      left++;
    }
    maxWindow = Math.max(maxWindow, right - left + 1);
  }
  return maxWindow;
}

export const AdminSecurityAnalyticsPanel: React.FC = () => {
  const [logs, setLogs] = useState<LoginSecurityLog[]>([]);
  const [clients, setClients] = useState<RegisteredClient[]>([]);
  const [timeWindow, setTimeWindow] = useState<'all' | '24h' | '6h' | '1h'>('all');
  const [eventFilter, setEventFilter] = useState<'all' | 'LOGIN_OTP' | 'REGISTER' | 'LOAN_APPLY' | 'BLOCKED_ATTEMPT'>('all');
  const [query, setQuery] = useState<string>('');
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [selectedCityKey, setSelectedCityKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pingBusy, setPingBusy] = useState<boolean>(false);

  const loadAll = () => {
    setLogs(getLoginSecurityLogs());
    setClients(getRegisteredClients());
  };

  useEffect(() => {
    loadAll();
    window.addEventListener('vittriddhi_storage_update', loadAll);
    return () => window.removeEventListener('vittriddhi_storage_update', loadAll);
  }, []);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const clientByPhone = useMemo(() => {
    const map = new Map<string, RegisteredClient>();
    clients.forEach((c) => {
      if (c.phone) map.set(c.phone, c);
    });
    return map;
  }, [clients]);

  const filteredLogs = useMemo(() => {
    const now = Date.now();
    const cutoff =
      timeWindow === '1h'
        ? now - 60 * 60 * 1000
        : timeWindow === '6h'
        ? now - 6 * 60 * 60 * 1000
        : timeWindow === '24h'
        ? now - 24 * 60 * 60 * 1000
        : 0;

    return logs.filter((l) => {
      const ts = new Date(l.createdAt).getTime();
      if (cutoff > 0 && (!Number.isFinite(ts) || ts < cutoff)) return false;
      if (eventFilter !== 'all' && l.eventType !== eventFilter) return false;
      if (selectedDeviceId && l.deviceId !== selectedDeviceId) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const hay = `${l.clientName} ${l.phone} ${l.deviceId} ${l.ipAddress} ${l.city} ${l.region} ${l.isp}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, timeWindow, eventFilter, selectedDeviceId, query]);

  // 1. Device Fingerprint Aggregation
  const deviceStats = useMemo<DeviceAggregate[]>(() => {
    const map = new Map<
      string,
      {
        deviceType: string;
        osBrowser: string;
        attempts: number;
        blockedAttempts: number;
        maxRiskScore: number;
        phones: Set<string>;
        names: Set<string>;
        cities: Set<string>;
        lastSeen: string;
      }
    >();

    filteredLogs.forEach((l) => {
      const existing = map.get(l.deviceId);
      const isBlocked = l.eventType === 'BLOCKED_ATTEMPT' || l.reviewStatus === 'Blocked';
      if (!existing) {
        map.set(l.deviceId, {
          deviceType: l.deviceType,
          osBrowser: l.osBrowser,
          attempts: 1,
          blockedAttempts: isBlocked ? 1 : 0,
          maxRiskScore: l.riskScore,
          phones: new Set(l.phone ? [l.phone] : []),
          names: new Set(l.clientName ? [l.clientName] : []),
          cities: new Set(l.city ? [l.city] : []),
          lastSeen: l.createdAt,
        });
      } else {
        existing.attempts += 1;
        if (isBlocked) existing.blockedAttempts += 1;
        existing.maxRiskScore = Math.max(existing.maxRiskScore, l.riskScore);
        if (l.phone) existing.phones.add(l.phone);
        if (l.clientName) existing.names.add(l.clientName);
        if (l.city) existing.cities.add(l.city);
        if (new Date(l.createdAt).getTime() > new Date(existing.lastSeen).getTime()) {
          existing.lastSeen = l.createdAt;
        }
      }
    });

    return Array.from(map.entries())
      .map(([deviceId, d]) => {
        const phonesArr = Array.from(d.phones);
        const statuses = phonesArr.map((ph) => clientByPhone.get(ph)?.accountStatus);
        return {
          deviceId,
          deviceType: d.deviceType,
          osBrowser: d.osBrowser,
          attempts: d.attempts,
          blockedAttempts: d.blockedAttempts,
          maxRiskScore: d.maxRiskScore,
          uniquePhones: phonesArr,
          clientNames: Array.from(d.names),
          cities: Array.from(d.cities),
          lastSeen: d.lastSeen,
          anySuspended: statuses.some((s) => s === 'Suspended'),
          allSuspended: phonesArr.length > 0 && statuses.every((s) => s === 'Suspended'),
        };
      })
      .sort((a, b) => b.uniquePhones.length - a.uniquePhones.length || b.attempts - a.attempts);
  }, [filteredLogs, clientByPhone]);

  // 2. IP Geolocation Clustering
  const geoClusters = useMemo<GeoCluster[]>(() => {
    const map = new Map<
      string,
      {
        city: string;
        region: string;
        country: string;
        isp: string;
        lat: number;
        lng: number;
        hasExactCoords: boolean;
        attempts: number;
        mismatchCount: number;
        maxRiskScore: number;
        ips: Set<string>;
        phones: Set<string>;
        names: Set<string>;
        lastSeen: string;
      }
    >();

    filteredLogs.forEach((l) => {
      const cityLabel = l.city || 'Unknown';
      const regionLabel = l.region || '';
      const key = `${cityLabel.toLowerCase()}|${l.country.toLowerCase()}`;
      const coords = resolveCoords(l);
      const hasMismatch = l.flags.some((f) => f.startsWith('CITY_MISMATCH') || f.startsWith('VPN_OR_OUTSIDE_INDIA'));
      const existing = map.get(key);

      if (!existing) {
        map.set(key, {
          city: cityLabel,
          region: regionLabel,
          country: l.country || 'India',
          isp: l.isp || 'Standard ISP',
          lat: coords.lat,
          lng: coords.lng,
          hasExactCoords: coords.exact,
          attempts: 1,
          mismatchCount: hasMismatch ? 1 : 0,
          maxRiskScore: l.riskScore,
          ips: new Set([l.ipAddress]),
          phones: new Set(l.phone ? [l.phone] : []),
          names: new Set(l.clientName ? [l.clientName] : []),
          lastSeen: l.createdAt,
        });
      } else {
        existing.attempts += 1;
        if (hasMismatch) existing.mismatchCount += 1;
        existing.maxRiskScore = Math.max(existing.maxRiskScore, l.riskScore);
        if (coords.exact && !existing.hasExactCoords) {
          existing.lat = coords.lat;
          existing.lng = coords.lng;
          existing.hasExactCoords = true;
        }
        existing.ips.add(l.ipAddress);
        if (l.phone) existing.phones.add(l.phone);
        if (l.clientName) existing.names.add(l.clientName);
        if (new Date(l.createdAt).getTime() > new Date(existing.lastSeen).getTime()) {
          existing.lastSeen = l.createdAt;
          if (l.isp) existing.isp = l.isp;
        }
      }
    });

    return Array.from(map.entries())
      .map(([key, c]) => ({
        key,
        city: c.city,
        region: c.region,
        country: c.country,
        isp: c.isp,
        lat: c.lat,
        lng: c.lng,
        hasExactCoords: c.hasExactCoords,
        attempts: c.attempts,
        mismatchCount: c.mismatchCount,
        maxRiskScore: c.maxRiskScore,
        ips: Array.from(c.ips),
        phones: Array.from(c.phones),
        clientNames: Array.from(c.names),
        lastSeen: c.lastSeen,
      }))
      .sort((a, b) => b.attempts - a.attempts);
  }, [filteredLogs]);

  // 3. Velocity Timeline Buckets (Safe vs Elevated Risk)
  const velocityBuckets = useMemo(() => {
    if (filteredLogs.length === 0) return [];
    const timestamps = filteredLogs.map((l) => new Date(l.createdAt).getTime()).filter(Number.isFinite);
    const minTs = Math.min(...timestamps);
    const maxTs = Math.max(...timestamps);
    const span = Math.max(10 * 60 * 1000, maxTs - minTs);
    const bucketCount = 12;
    const step = span / bucketCount;

    const buckets = Array.from({ length: bucketCount }, (_, i) => {
      const start = minTs + i * step;
      const end = i === bucketCount - 1 ? maxTs + 1 : start + step;
      const d = new Date(start);
      const label =
        span > 36 * 60 * 60 * 1000
          ? d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
          : d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
      return { idx: i, start, end, label, safe: 0, elevated: 0, total: 0 };
    });

    filteredLogs.forEach((l) => {
      const ts = new Date(l.createdAt).getTime();
      if (!Number.isFinite(ts)) return;
      const rawIdx = Math.floor((ts - minTs) / step);
      const bucketIdx = Math.min(bucketCount - 1, Math.max(0, rawIdx));
      buckets[bucketIdx].total += 1;
      if (l.riskScore >= 30 || l.eventType === 'BLOCKED_ATTEMPT' || l.reviewStatus === 'Blocked') {
        buckets[bucketIdx].elevated += 1;
      } else {
        buckets[bucketIdx].safe += 1;
      }
    });

    return buckets;
  }, [filteredLogs]);

  // 4. Account Access Velocity Leaderboard
  const accountVelocityList = useMemo<VelocityAccount[]>(() => {
    const oneHourAgo = Date.now() - 60 * 60 * 1000;
    const map = new Map<
      string,
      {
        clientName: string;
        clientId: string;
        timestamps: number[];
        devices: Set<string>;
        ips: Set<string>;
        cities: Set<string>;
        flags: Set<string>;
        maxRiskScore: number;
        lastSeen: string;
        lastIp: string;
        lastCity: string;
      }
    >();

    filteredLogs.forEach((l) => {
      const ph = l.phone || l.clientId;
      const ts = new Date(l.createdAt).getTime();
      const existing = map.get(ph);
      if (!existing) {
        map.set(ph, {
          clientName: l.clientName,
          clientId: l.clientId,
          timestamps: Number.isFinite(ts) ? [ts] : [],
          devices: new Set([l.deviceId]),
          ips: new Set([l.ipAddress]),
          cities: new Set([l.city]),
          flags: new Set(l.flags),
          maxRiskScore: l.riskScore,
          lastSeen: l.createdAt,
          lastIp: l.ipAddress,
          lastCity: l.city,
        });
      } else {
        if (Number.isFinite(ts)) existing.timestamps.push(ts);
        existing.devices.add(l.deviceId);
        existing.ips.add(l.ipAddress);
        existing.cities.add(l.city);
        l.flags.forEach((f) => existing.flags.add(f));
        existing.maxRiskScore = Math.max(existing.maxRiskScore, l.riskScore);
        if (ts > new Date(existing.lastSeen).getTime()) {
          existing.lastSeen = l.createdAt;
          existing.lastIp = l.ipAddress;
          existing.lastCity = l.city;
          if (l.clientName) existing.clientName = l.clientName;
        }
      }
    });

    return Array.from(map.entries())
      .map(([phone, a]) => {
        const regClient = clientByPhone.get(phone) || findClientByPhoneOrEmail(phone);
        const burst10m = computeMax10mBurst(a.timestamps);
        const rate1h = a.timestamps.filter((t) => t >= oneHourAgo).length;
        return {
          phone,
          clientName: a.clientName,
          clientId: regClient?.id || a.clientId,
          totalAttempts: a.timestamps.length || 1,
          burst10m,
          rate1h,
          uniqueDevices: a.devices.size,
          uniqueIps: a.ips.size,
          uniqueCities: a.cities.size,
          maxRiskScore: a.maxRiskScore,
          flags: Array.from(a.flags),
          lastSeen: a.lastSeen,
          lastIp: a.lastIp,
          lastCity: a.lastCity,
          isSuspended: regClient?.accountStatus === 'Suspended',
        };
      })
      .sort((a, b) => b.burst10m - a.burst10m || b.maxRiskScore - a.maxRiskScore || b.totalAttempts - a.totalAttempts);
  }, [filteredLogs, clientByPhone]);

  // Actions: Block / Unblock Accounts
  const handleTogglePhonesStatus = (phones: string[], suspend: boolean, reason: string) => {
    let updatedCount = 0;
    phones.forEach((ph) => {
      const target = findClientByPhoneOrEmail(ph);
      if (target) {
        updateRegisteredClient(target.id, {
          accountStatus: suspend ? 'Suspended' : 'Active',
          adminNote: suspend
            ? `Blocked by Security & Fraud Analytics (${reason})`
            : `Access restored via Security & Fraud Analytics (${reason})`,
        });
        updatedCount++;
      }
      logs
        .filter((l) => l.phone === ph)
        .slice(0, 10)
        .forEach((l) => {
          updateLoginSecurityLog(l.id, {
            reviewStatus: suspend ? 'Blocked' : 'Verified Safe',
          });
        });
    });
    loadAll();
    flash(
      suspend
        ? `Blocked ${updatedCount || phones.length} account(s) (${reason}). Active client sessions locked.`
        : `Restored Active status for ${updatedCount || phones.length} account(s).`
    );
  };

  const handleDiagnosticPing = async () => {
    setPingBusy(true);
    try {
      const sample = clients[0];
      const log = await recordClientSecurityEvent({
        clientId: sample?.id || 'ADMIN-CHECK',
        clientName: sample ? `${sample.firstName} ${sample.lastName}` : 'Admin Diagnostic Probe',
        phone: sample?.phone || '9820145672',
        email: sample?.email,
        declaredCity: sample?.city || 'Pune',
        panNumber: sample?.panNumber,
        accountStatus: sample?.accountStatus || 'Active',
        eventType: 'GPS_VERIFICATION',
        requestGps: false,
      });
      loadAll();
      flash(`Captured live IP/Device telemetry (${log.city} · ${log.ipAddress} · ${log.deviceId}).`);
    } finally {
      setPingBusy(false);
    }
  };

  // Summary metrics
  const sharedDevicesCount = deviceStats.filter((d) => d.uniquePhones.length > 1).length;
  const mismatchGeoCount = geoClusters.reduce((s, c) => s + c.mismatchCount, 0);
  const peakBurst = accountVelocityList.reduce((m, a) => Math.max(m, a.burst10m), 0);
  const blockedHitsCount = filteredLogs.filter((l) => l.eventType === 'BLOCKED_ATTEMPT' || l.reviewStatus === 'Blocked').length;
  const maxDeviceAttempts = Math.max(1, ...deviceStats.map((d) => d.attempts));
  const maxBucketTotal = Math.max(1, ...velocityBuckets.map((b) => b.total));
  const activeGeoCluster = geoClusters.find((c) => c.key === selectedCityKey) || geoClusters[0] || null;

  return (
    <div className="space-y-5">
      {toast && (
        <div className="p-3 bg-slate-900 dark:bg-slate-950 text-amber-300 border border-amber-400/50 rounded-xl text-xs font-bold flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header + Filter Controls */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Security &amp; Fraud Analytics</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Visualize login attempts across device fingerprints, IP geolocation coordinates, and access velocity bursts to isolate and block high-risk accounts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedDeviceId && (
              <button
                type="button"
                onClick={() => setSelectedDeviceId(null)}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-300 text-xs font-bold"
              >
                Clear Device Filter ({selectedDeviceId})
              </button>
            )}
            <button
              type="button"
              disabled={pingBusy}
              onClick={() => void handleDiagnosticPing()}
              className="min-h-[38px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${pingBusy ? 'animate-spin' : ''}`} />
              <span>{pingBusy ? 'Sampling Network...' : 'Capture Telemetry Sample'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by Phone, Device ID, City, IP, ISP..."
              className="w-full min-h-[38px] pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {[
                { id: 'all', label: 'All Time' },
                { id: '24h', label: '24h' },
                { id: '6h', label: '6h' },
                { id: '1h', label: '1h' },
              ].map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setTimeWindow(w.id as typeof timeWindow)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    timeWindow === w.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>

            <select
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value as typeof eventFilter)}
              className="min-h-[36px] px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-800 dark:text-white"
            >
              <option value="all">All Event Types</option>
              <option value="LOGIN_OTP">OTP Logins</option>
              <option value="REGISTER">New Registrations</option>
              <option value="LOAN_APPLY">Loan Applications</option>
              <option value="BLOCKED_ATTEMPT">Blocked Attempts</option>
            </select>
          </div>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Access Attempts in Window</span>
          <strong className="text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums block">
            {filteredLogs.length}
          </strong>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
            {blockedHitsCount} blocked · {accountVelocityList.length} accounts
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Unique Device Fingerprints</span>
          <strong className="text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums block">
            {deviceStats.length}
          </strong>
          <span className={`text-[11px] font-mono ${sharedDevicesCount > 0 ? 'text-rose-700 dark:text-rose-400 font-bold' : 'text-emerald-700 dark:text-emerald-400'}`}>
            {sharedDevicesCount} multi-account shared device(s)
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">IP Geo Locations</span>
          <strong className="text-2xl font-black font-mono text-slate-900 dark:text-white tabular-nums block">
            {geoClusters.length} Cities
          </strong>
          <span className={`text-[11px] font-mono ${mismatchGeoCount > 0 ? 'text-amber-700 dark:text-amber-400 font-bold' : 'text-slate-500 dark:text-slate-400'}`}>
            {mismatchGeoCount} city/VPN mismatch hit(s)
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold block">Peak 10-Min Account Burst</span>
          <strong className={`text-2xl font-black font-mono tabular-nums block ${peakBurst >= 4 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
            {peakBurst}x / 10m
          </strong>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
            {accountVelocityList.filter((a) => a.isSuspended).length} account(s) currently frozen
          </span>
        </div>
      </div>

      {filteredLogs.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-amber-600 dark:text-amber-400 mx-auto" />
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              No Telemetry Events Match Current Filters
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Login attempts, registrations, session resumes, and loan submissions from the Client Portal appear here automatically with real IP geo &amp; device fingerprint analytics.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(query || selectedDeviceId || timeWindow !== 'all' || eventFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSelectedDeviceId(null);
                  setTimeWindow('all');
                  setEventFilter('all');
                }}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold"
              >
                Reset All Filters
              </button>
            )}
            <button
              type="button"
              disabled={pingBusy}
              onClick={() => void handleDiagnosticPing()}
              className="min-h-[38px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black"
            >
              {pingBusy ? 'Capturing...' : 'Capture Live Telemetry Sample'}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* ROW 1: DEVICE FINGERPRINT BAR VISUALIZATION + IP GEOLOCATION SCATTER MAP */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* 1. Device Fingerprint Analytics */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>Login Attempts by Device Fingerprint</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Shared devices linked to 2+ phones indicate organized mule/fraud rings. Click a row to filter.
                  </p>
                </div>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                  Top {Math.min(8, deviceStats.length)}
                </span>
              </div>

              <div className="space-y-3">
                {deviceStats.slice(0, 8).map((dev) => {
                  const pct = Math.max(8, Math.round((dev.attempts / maxDeviceAttempts) * 100));
                  const isMultiAccount = dev.uniquePhones.length > 1;
                  const barColor =
                    isMultiAccount || dev.maxRiskScore >= 60
                      ? '#DC2626'
                      : dev.maxRiskScore >= 30
                      ? '#D97706'
                      : '#16A34A';
                  const isSelected = selectedDeviceId === dev.deviceId;

                  return (
                    <div
                      key={dev.deviceId}
                      onClick={() => setSelectedDeviceId(isSelected ? null : dev.deviceId)}
                      className={`p-3 rounded-xl border transition-colors cursor-pointer space-y-2 text-xs ${
                        isSelected
                          ? 'bg-amber-50/70 dark:bg-amber-950/40 border-amber-400'
                          : 'bg-slate-50/60 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <strong className="font-mono text-slate-900 dark:text-white">{dev.deviceId}</strong>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {dev.deviceType} · {dev.osBrowser}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-600 dark:text-slate-300 font-mono block truncate">
                            {dev.uniquePhones.length} account(s): {dev.uniquePhones.join(', ')} · {dev.cities.join(', ')}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                            {dev.attempts} hits
                          </span>
                          {dev.allSuspended ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleTogglePhonesStatus(dev.uniquePhones, false, `Device ${dev.deviceId}`);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1"
                            >
                              <Unlock className="w-3 h-3" />
                              <span>Restore</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleTogglePhonesStatus(dev.uniquePhones, true, `Device ${dev.deviceId}`);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] flex items-center gap-1"
                            >
                              <Ban className="w-3 h-3" />
                              <span>Block</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Proportional SVG Bar */}
                      <svg
                        viewBox="0 0 400 10"
                        className="w-full h-2.5 block"
                        aria-label={`${dev.deviceId} attempt bar`}
                      >
                        <rect x="0" y="1" width="400" height="8" rx="4" className="fill-slate-200 dark:fill-slate-700" />
                        <rect
                          x="0"
                          y="1"
                          width={Math.round((pct / 100) * 400)}
                          height="8"
                          rx="4"
                          fill={barColor}
                        />
                      </svg>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2. IP Geolocation Map & City/IP Breakdown */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <span>IP Geolocation &amp; Coordinate Plot</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Live GeoIP/GPS login coordinates (67°E–98°E, 7°N–37°N) and ISP nodes. Click any pin to inspect IPs.
                  </p>
                </div>
                <div className="flex items-center gap-2 text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold">Safe</span>
                  <span>/</span>
                  <span className="text-amber-700 dark:text-amber-400 font-bold">Watch</span>
                  <span>/</span>
                  <span className="text-rose-700 dark:text-rose-400 font-bold">Risk</span>
                </div>
              </div>

              {/* SVG India Geographic Coordinate Grid */}
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                <svg
                  viewBox="0 0 460 220"
                  className="w-full h-[200px] block"
                  role="img"
                  aria-label="IP Geolocation Scatter Plot"
                >
                  {/* Coordinate Graticules */}
                  {[44, 88, 132, 176].map((y) => (
                    <line key={`h-${y}`} x1="16" y1={y} x2="444" y2={y} stroke="#1E293B" strokeWidth="1" />
                  ))}
                  {[92, 184, 276, 368].map((x) => (
                    <line key={`v-${x}`} x1={x} y1="14" x2={x} y2="204" stroke="#1E293B" strokeWidth="1" />
                  ))}

                  {/* Subtle Stylized India Subcontinent Polygon Reference */}
                  <polygon
                    points="175,24 220,22 252,58 318,76 346,84 328,118 282,126 236,162 204,202 184,186 154,132 118,98 134,68"
                    fill="#0F172A"
                    stroke="#334155"
                    strokeWidth="1.2"
                  />

                  <text x="20" y="24" fill="#94A3B8" fontSize="9" fontFamily="monospace">
                    37°N · GEO COORDINATE PLOT (INDIA + VPN OVERLAY)
                  </text>
                  <text x="20" y="212" fill="#94A3B8" fontSize="9" fontFamily="monospace">
                    67°E ———————————————————————————— 98°E
                  </text>

                  {geoClusters.map((c) => {
                    const isOutsideIndia = c.lat < 6 || c.lat > 38 || c.lng < 66 || c.lng > 99;
                    const x = isOutsideIndia
                      ? 410
                      : Math.min(430, Math.max(30, 30 + ((c.lng - 67) / (98 - 67)) * 390));
                    const y = isOutsideIndia
                      ? 42
                      : Math.min(196, Math.max(24, 196 - ((c.lat - 7) / (37 - 7)) * 170));
                    const radius = Math.min(16, 5 + c.attempts * 1.8);
                    const color =
                      c.maxRiskScore >= 60 || c.mismatchCount > 0 || isOutsideIndia
                        ? '#DC2626'
                        : c.maxRiskScore >= 30
                        ? '#D97706'
                        : '#16A34A';
                    const isSelected = activeGeoCluster?.key === c.key;

                    return (
                      <g
                        key={c.key}
                        onClick={() => setSelectedCityKey(c.key)}
                        style={{ cursor: 'pointer' }}
                      >
                        <circle
                          cx={x}
                          cy={y}
                          r={radius + 4}
                          fill={color}
                          fillOpacity={isSelected ? 0.35 : 0.16}
                        />
                        <circle
                          cx={x}
                          cy={y}
                          r={radius}
                          fill={color}
                          stroke={isSelected ? '#FBBF24' : '#FFFFFF'}
                          strokeWidth={isSelected ? 2 : 1}
                        />
                        <text
                          x={x}
                          y={y - radius - 4}
                          textAnchor="middle"
                          fill="#F8FAFC"
                          fontSize="9.5"
                          fontFamily="sans-serif"
                          fontWeight="700"
                        >
                          {c.city} ({c.attempts})
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Selected / Top Geo Cluster Detail + Action */}
              {activeGeoCluster && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                      <strong className="text-slate-900 dark:text-white">
                        {activeGeoCluster.city}
                        {activeGeoCluster.region ? `, ${activeGeoCluster.region}` : ''} · {activeGeoCluster.country}
                      </strong>
                    </div>
                    <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 block truncate">
                      IPs: {activeGeoCluster.ips.join(', ')} · ISP: {activeGeoCluster.isp}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 block">
                      Coords: {activeGeoCluster.lat.toFixed(3)}, {activeGeoCluster.lng.toFixed(3)} ·{' '}
                      {activeGeoCluster.mismatchCount} mismatch(es) · Users: {activeGeoCluster.phones.join(', ')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleTogglePhonesStatus(activeGeoCluster.phones, true, `Geo Node ${activeGeoCluster.city}`)
                    }
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] shrink-0 self-start sm:self-center"
                  >
                    Block City Cluster
                  </button>
                </div>
              )}

              {/* Compact City/IP List */}
              <div className="max-h-[150px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
                {geoClusters.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setSelectedCityKey(c.key)}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors ${
                      activeGeoCluster?.key === c.key ? 'bg-amber-50/80 dark:bg-amber-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Wifi className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                        {c.city}, {c.country}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">{c.ips[0]}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-[11px] shrink-0">
                      {c.mismatchCount > 0 && (
                        <span className="text-rose-700 dark:text-rose-400 font-bold">{c.mismatchCount} mismatch</span>
                      )}
                      <span className="font-bold text-slate-900 dark:text-white tabular-nums">{c.attempts} hits</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* ROW 2: VELOCITY OF ACCOUNT ACCESS CHART + ACCOUNT VELOCITY LEADERBOARD */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  <span>Velocity of Account Access &amp; Rapid Burst Monitor</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Detects rapid OTP retries, automated credential stuffing bursts (4+ hits in 10 mins), and multi-city IP hops per account.
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-semibold">
                <span className="text-emerald-700 dark:text-emerald-400">Safe Events</span>
                <span className="text-rose-700 dark:text-rose-400">Watchlist / High-Risk Spike</span>
              </div>
            </div>

            {/* SVG Velocity Time-Series Histogram */}
            {velocityBuckets.length > 0 && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5">
                <svg
                  viewBox="0 0 720 140"
                  className="w-full h-[140px] block"
                  role="img"
                  aria-label="Account Access Velocity Histogram"
                >
                  {[25, 55, 85, 115].map((y) => (
                    <line key={y} x1="28" y1={y} x2="705" y2={y} className="stroke-slate-200 dark:stroke-slate-800" strokeWidth="1" />
                  ))}
                  {velocityBuckets.map((b, i) => {
                    const slotW = (705 - 32) / velocityBuckets.length;
                    const barW = Math.max(14, Math.min(34, slotW * 0.58));
                    const x = 32 + i * slotW + (slotW - barW) / 2;
                    const maxH = 92;
                    const totalH = Math.round((b.total / maxBucketTotal) * maxH);
                    const elevatedH = b.total > 0 ? Math.round((b.elevated / maxBucketTotal) * maxH) : 0;
                    const safeH = Math.max(0, totalH - elevatedH);
                    const yTopElevated = 115 - totalH;
                    const yTopSafe = 115 - safeH;

                    return (
                      <g key={b.idx}>
                        {safeH > 0 && (
                          <rect x={x} y={yTopSafe} width={barW} height={safeH} rx="3" fill="#16A34A" />
                        )}
                        {elevatedH > 0 && (
                          <rect x={x} y={yTopElevated} width={barW} height={elevatedH} rx="3" fill="#DC2626" />
                        )}
                        {b.total > 0 && (
                          <text
                            x={x + barW / 2}
                            y={115 - totalH - 4}
                            textAnchor="middle"
                            fontSize="9"
                            fontFamily="monospace"
                            fontWeight="700"
                            className="fill-slate-900 dark:fill-slate-100"
                          >
                            {b.total}
                          </text>
                        )}
                        <text
                          x={x + barW / 2}
                          y={131}
                          textAnchor="middle"
                          fontSize="8.5"
                          fontFamily="monospace"
                          className="fill-slate-500 dark:fill-slate-400"
                        >
                          {b.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}

            {/* Account Velocity Leaderboard Table */}
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="p-3">Account / Mobile</th>
                    <th className="p-3 text-right">10-Min Burst</th>
                    <th className="p-3 text-right">Total Hits (1h)</th>
                    <th className="p-3 text-right">Devices / Cities</th>
                    <th className="p-3">Risk Posture &amp; Signals</th>
                    <th className="p-3">Last Network Hit</th>
                    <th className="p-3 text-right">Enforcement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {accountVelocityList.map((acc) => (
                    <tr
                      key={acc.phone}
                      className={acc.isSuspended ? 'bg-rose-50/40 dark:bg-rose-950/30' : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'}
                    >
                      <td className="p-3">
                        <strong className="text-slate-900 dark:text-white block">{acc.clientName}</strong>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          +91 {acc.phone} · {acc.clientId}
                        </span>
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums">
                        <span
                          className={`font-black ${
                            acc.burst10m >= 4
                              ? 'text-rose-700 dark:text-rose-400'
                              : acc.burst10m >= 2
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {acc.burst10m} / 10m
                        </span>
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {acc.totalAttempts} ({acc.rate1h} in 1h)
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {acc.uniqueDevices} dev · {acc.uniqueCities} city · {acc.uniqueIps} IP
                      </td>
                      <td className="p-3">
                        <div className="space-y-0.5">
                          <span
                            className={`font-mono font-bold ${
                              acc.maxRiskScore >= 60
                                ? 'text-rose-700 dark:text-rose-400'
                                : acc.maxRiskScore >= 30
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            Peak Risk {acc.maxRiskScore}/100
                          </span>
                          {acc.flags.length > 0 && (
                            <span className="text-[11px] text-rose-800 dark:text-rose-300 flex items-center gap-1 font-mono truncate max-w-[240px]">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span className="truncate">{acc.flags.slice(0, 2).join(', ')}</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3">
                        <span className="font-mono text-slate-800 dark:text-slate-200 block">{acc.lastIp}</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                          {acc.lastCity} · {formatDate(acc.lastSeen)}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        {acc.isSuspended ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleTogglePhonesStatus([acc.phone], false, `Account +91 ${acc.phone}`)
                            }
                            className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            <span>Unblock</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              handleTogglePhonesStatus([acc.phone], true, `Velocity/Risk +91 ${acc.phone}`)
                            }
                            className="min-h-[34px] px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>Block User</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
