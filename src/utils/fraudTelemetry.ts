import {
  FraudEventType,
  FraudRiskLevel,
  LoanApplication,
  LoginSecurityLog,
  RegisteredClient,
} from '../types/loan';
import {
  addLoginSecurityLog,
  getApplications,
  getLoginSecurityLogs,
  getRegisteredClients,
} from './storage';
import { apiUrl } from './apiBase';

const DEVICE_FP_KEY = 'udaan_device_fp_v1';

export function getOrCreateDeviceFingerprint(): string {
  try {
    const existing = localStorage.getItem(DEVICE_FP_KEY);
    if (existing) return existing;
    const raw = [
      navigator.userAgent,
      navigator.language,
      screen.width + 'x' + screen.height,
      Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      String(navigator.hardwareConcurrency || 2),
      Math.random().toString(36).slice(2, 8).toUpperCase(),
    ].join('|');
    let hash = 0;
    for (let i = 0; i < raw.length; i++) {
      hash = (hash << 5) - hash + raw.charCodeAt(i);
      hash |= 0;
    }
    const fp = `UF-DEV-${Math.abs(hash).toString(36).toUpperCase().slice(0, 8)}`;
    localStorage.setItem(DEVICE_FP_KEY, fp);
    return fp;
  } catch {
    return `UF-DEV-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  }
}

export function getDeviceMetadata() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const lower = ua.toLowerCase();

  let deviceType: LoginSecurityLog['deviceType'] = 'Desktop';
  if (/iphone|ipad|ipod/.test(lower)) deviceType = 'iPhone/iPad';
  else if (/android/.test(lower)) deviceType = 'Android';
  else if (/mobile|mobi/.test(lower)) deviceType = 'Mobile Web';

  let os = 'Windows/Linux';
  if (/android/i.test(ua)) os = 'Android';
  else if (/iphone|ipad/i.test(ua)) os = 'iOS';
  else if (/mac os/i.test(ua)) os = 'macOS';
  else if (/windows/i.test(ua)) os = 'Windows';

  let browser = 'Browser';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/safari/i.test(ua) && !/chrome/i.test(ua)) browser = 'Safari';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';

  const screenSize =
    typeof screen !== 'undefined' ? `${screen.width}x${screen.height}` : 'Unknown';
  const timezone =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Unknown'
      : 'Unknown';

  return {
    deviceId: getOrCreateDeviceFingerprint(),
    deviceType,
    osBrowser: `${os} · ${browser}`,
    screenSize,
    timezone,
  };
}

export function classifyTelecomCarrier(isp: string, asn = '', connectionType = ''): string {
  const hay = `${isp} ${asn}`.toLowerCase();
  const isCellular = /cellular/i.test(connectionType);
  if (/jiofiber|jiogiga|jio fiber/.test(hay)) return 'JioFiber (Broadband)';
  if (/reliance jio|jio infocomm|jio\b|as55836|as134674/.test(hay)) {
    return isCellular ? 'Reliance Jio (SIM Data)' : 'Reliance Jio (SIM / Net)';
  }
  if (/airtel xstream|airtel broadband|bharti broadband/.test(hay)) return 'Airtel Xstream (Broadband)';
  if (/bharti airtel|airtel|as24560|as45609|as9498/.test(hay)) {
    return isCellular ? 'Bharti Airtel (SIM Data)' : 'Bharti Airtel (SIM / Net)';
  }
  if (/vodafone|idea cellular|vil\b|vi india|as55410|as38266/.test(hay)) {
    return isCellular ? 'Vi · Vodafone Idea (SIM Data)' : 'Vi · Vodafone Idea (SIM / Net)';
  }
  if (/bsnl|bharat sanchar|mtnl|as9829/.test(hay)) return 'BSNL / MTNL';
  if (/act fibernet|beam telecom|hathway|tata play|tata tele|excitel|you broadband|tikona|spectranet|alliance broadband|railwire/.test(hay)) {
    return `${isp || 'Fiber'} (Wi-Fi / ISP)`;
  }
  if (/google|amazon|cloudflare|microsoft|digitalocean|linode/.test(hay)) {
    return `${isp || 'Cloud'} (Proxy / Server)`;
  }
  return isp && isp !== 'Standard ISP' ? isp : isCellular ? 'Mobile Cellular SIM' : 'Standard Broadband / ISP';
}

export function getBrowserNetworkInfo(): {
  connectionType: string;
  effectiveNetwork: string;
} {
  try {
    const nav = navigator as Navigator & {
      connection?: {
        type?: string;
        effectiveType?: string;
        downlink?: number;
        rtt?: number;
        saveData?: boolean;
      };
      mozConnection?: { type?: string; effectiveType?: string; downlink?: number; rtt?: number };
      webkitConnection?: { type?: string; effectiveType?: string; downlink?: number; rtt?: number };
    };
    const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
    if (!conn) {
      return { connectionType: 'Web / Standard IP', effectiveNetwork: 'Standard' };
    }
    const rawType = conn.type || '';
    const eff = (conn.effectiveType || '').toUpperCase();
    const downlink = typeof conn.downlink === 'number' && conn.downlink > 0 ? `${conn.downlink} Mbps` : '';
    const rtt = typeof conn.rtt === 'number' && conn.rtt > 0 ? `${conn.rtt}ms` : '';

    const connectionType =
      rawType === 'cellular'
        ? `Cellular SIM (${eff || '4G'})`
        : rawType === 'wifi'
        ? 'Wi-Fi / Router'
        : rawType === 'ethernet'
        ? 'Wired Ethernet'
        : eff
        ? `${eff} Network`
        : 'Web / Standard IP';

    const effectiveNetwork = [eff, downlink, rtt].filter(Boolean).join(' · ') || 'Standard';
    return { connectionType, effectiveNetwork };
  } catch {
    return { connectionType: 'Web / Standard IP', effectiveNetwork: 'Standard' };
  }
}

interface GeoResult {
  ipAddress: string;
  city: string;
  region: string;
  country: string;
  isp: string;
  asn?: string;
  simCarrier?: string;
  latitude?: number;
  longitude?: number;
  locationSource: LoginSecurityLog['locationSource'];
}

export async function fetchRealGeoTelemetry(requestGps = false): Promise<GeoResult> {
  let geo: GeoResult = {
    ipAddress: 'Client Network',
    city: 'Location Unavailable',
    region: 'Network Fallback',
    country: 'India',
    isp: 'Standard ISP',
    locationSource: 'Network Fallback',
  };

  // 1. Server-assisted IP & edge Geo resolution (works even when third-party geo APIs are blocked)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const serverRes = await fetch(apiUrl('/api/telemetry/geo'), { signal: controller.signal });
    clearTimeout(timer);
    if (serverRes.ok) {
      const sData = await serverRes.json();
      if (sData && sData.ok) {
        if (sData.ipAddress && sData.ipAddress !== 'Client Network') {
          geo.ipAddress = String(sData.ipAddress);
        }
        if (sData.asn) geo.asn = String(sData.asn);
        if (sData.simCarrier) geo.simCarrier = String(sData.simCarrier);
        if (sData.city && sData.city !== 'Location Unavailable') {
          geo = {
            ipAddress: String(sData.ipAddress || geo.ipAddress),
            city: String(sData.city),
            region: String(sData.region || ''),
            country: String(sData.country || 'India'),
            isp: String(sData.isp || 'ISP Network'),
            asn: sData.asn ? String(sData.asn) : geo.asn,
            simCarrier: sData.simCarrier ? String(sData.simCarrier) : geo.simCarrier,
            latitude: typeof sData.latitude === 'number' ? sData.latitude : undefined,
            longitude: typeof sData.longitude === 'number' ? sData.longitude : undefined,
            locationSource: 'IP Geo',
          };
        }
      }
    }
  } catch {
    // proceed to client-side public Geo fallback
  }

  // 2. Direct client IP Geo fallback if server didn't resolve city (e.g., localhost / dev proxy)
  if (geo.city === 'Location Unavailable' || geo.ipAddress === 'Client Network') {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch('https://ipwho.is/', { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        if (data && data.success !== false && data.ip) {
          const ispVal = String(data.connection?.isp || data.connection?.org || 'ISP Network');
          const asnVal = data.connection?.asn ? `AS${String(data.connection.asn).replace(/^AS/i, '')}` : undefined;
          geo = {
            ipAddress: String(data.ip),
            city: String(data.city || 'Unknown'),
            region: String(data.region || ''),
            country: String(data.country || 'India'),
            isp: ispVal,
            asn: asnVal,
            simCarrier: classifyTelecomCarrier(ispVal, asnVal || ''),
            latitude: typeof data.latitude === 'number' ? data.latitude : undefined,
            longitude: typeof data.longitude === 'number' ? data.longitude : undefined,
            locationSource: 'IP Geo',
          };
        }
      }
    } catch {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        const res2 = await fetch('https://ipapi.co/json/', { signal: controller.signal });
        clearTimeout(timer);
        if (res2.ok) {
          const d2 = await res2.json();
          if (d2 && d2.ip) {
            const ispVal = String(d2.org || 'ISP Network');
            const asnVal = d2.asn ? String(d2.asn) : undefined;
            geo = {
              ipAddress: String(d2.ip),
              city: String(d2.city || 'Unknown'),
              region: String(d2.region || ''),
              country: String(d2.country_name || 'India'),
              isp: ispVal,
              asn: asnVal,
              simCarrier: classifyTelecomCarrier(ispVal, asnVal || ''),
              latitude: typeof d2.latitude === 'number' ? d2.latitude : undefined,
              longitude: typeof d2.longitude === 'number' ? d2.longitude : undefined,
              locationSource: 'IP Geo',
            };
          }
        }
      } catch {
        // keep safe fallback
      }
    }
  }

  if (requestGps && typeof navigator !== 'undefined' && navigator.geolocation) {
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 5000,
          maximumAge: 60000,
        });
      });
      geo.latitude = Number(pos.coords.latitude.toFixed(5));
      geo.longitude = Number(pos.coords.longitude.toFixed(5));
      geo.locationSource = 'Browser GPS + IP';
    } catch {
      // User declined or GPS unavailable — keep IP Geo
    }
  }

  return geo;
}

export async function recordClientSecurityEvent(params: {
  clientId: string;
  clientName: string;
  phone: string;
  email?: string;
  declaredCity?: string;
  panNumber?: string;
  accountStatus?: RegisteredClient['accountStatus'];
  eventType: FraudEventType;
  requestGps?: boolean;
}): Promise<LoginSecurityLog> {
  const geo = await fetchRealGeoTelemetry(Boolean(params.requestGps));
  const device = getDeviceMetadata();
  const netInfo = getBrowserNetworkInfo();
  const resolvedCarrier =
    geo.simCarrier || classifyTelecomCarrier(geo.isp, geo.asn || '', netInfo.connectionType);
  const existingLogs = getLoginSecurityLogs();
  const allApps = getApplications();
  const allClients = getRegisteredClients();

  const flags: string[] = [];
  let score = 5;

  // 1. Account suspended access attempt
  if (params.accountStatus === 'Suspended' || params.eventType === 'BLOCKED_ATTEMPT') {
    flags.push('SUSPENDED_ACCOUNT_ATTEMPT');
    score += 55;
  }

  // 2. Multi-account same device check
  const otherPhonesOnSameDevice = new Set(
    existingLogs
      .filter((l) => l.deviceId === device.deviceId && l.phone && l.phone !== params.phone)
      .map((l) => l.phone)
  );
  if (otherPhonesOnSameDevice.size >= 1) {
    flags.push(`MULTI_ACCOUNT_DEVICE (${otherPhonesOnSameDevice.size + 1} phones)`);
    score += 35;
  }

  // 2b. Multi-account same public IP ring check
  const cleanIp = geo.ipAddress.trim();
  const isGenericIp =
    !cleanIp ||
    cleanIp === 'Client Network' ||
    cleanIp === '127.0.0.1' ||
    cleanIp === '::1' ||
    cleanIp.toLowerCase() === 'unknown';
  if (!isGenericIp) {
    const otherPhonesOnSameIp = new Set(
      existingLogs
        .filter((l) => l.ipAddress === cleanIp && l.phone && l.phone !== params.phone)
        .map((l) => l.phone)
    );
    if (otherPhonesOnSameIp.size >= 1) {
      flags.push(`SHARED_IP_RING (${otherPhonesOnSameIp.size + 1} accounts on ${cleanIp})`);
      score += 30;
    }
  }

  // 3. Duplicate PAN across different phone numbers
  const cleanPan = (params.panNumber || '').trim().toUpperCase();
  if (cleanPan.length >= 8) {
    const phonesWithSamePan = new Set<string>();
    allClients.forEach((c) => {
      if ((c.panNumber || '').toUpperCase() === cleanPan && c.phone) {
        phonesWithSamePan.add(c.phone);
      }
    });
    allApps.forEach((a) => {
      if (a.customer.panNumber.toUpperCase() === cleanPan && a.customer.mobile) {
        phonesWithSamePan.add(a.customer.mobile);
      }
    });
    if (phonesWithSamePan.size > 1) {
      flags.push(`DUPLICATE_PAN_CONFLICT (${phonesWithSamePan.size} mobiles)`);
      score += 40;
    }
  }

  // 4. Declared City vs Live IP Geo City mismatch
  const decl = (params.declaredCity || '').trim().toLowerCase();
  const liveCity = geo.city.trim().toLowerCase();
  if (
    decl &&
    liveCity &&
    liveCity !== 'unknown' &&
    liveCity !== 'location unavailable' &&
    !liveCity.includes(decl) &&
    !decl.includes(liveCity)
  ) {
    flags.push(`CITY_MISMATCH (Declared: ${params.declaredCity} vs Live: ${geo.city})`);
    score += 20;
  }

  // 5. Foreign IP or Non-IST Timezone (VPN / Proxy indicator)
  const tzLower = device.timezone.toLowerCase();
  const isIndiaCountry = geo.country.toLowerCase().includes('india');
  const isIndiaTz = tzLower.includes('kolkata') || tzLower.includes('calcutta');
  if (geo.locationSource !== 'Network Fallback' && (!isIndiaCountry || !isIndiaTz)) {
    flags.push(`VPN_OR_OUTSIDE_INDIA (${geo.country} · ${device.timezone})`);
    score += 30;
  }

  // 6. Recent multi-city jump for same phone
  const recentCities = new Set(
    existingLogs
      .filter(
        (l) =>
          l.phone === params.phone &&
          l.city !== 'Location Unavailable' &&
          l.city !== 'Unknown'
      )
      .slice(0, 5)
      .map((l) => l.city.toLowerCase())
  );
  if (
    liveCity !== 'unknown' &&
    liveCity !== 'location unavailable' &&
    recentCities.size >= 1 &&
    !recentCities.has(liveCity)
  ) {
    flags.push('MULTI_CITY_IP_SWITCH');
    score += 20;
  }

  // 7. High frequency attempts within 10 mins
  const tenMinsAgo = Date.now() - 10 * 60 * 1000;
  const recentAttempts = existingLogs.filter(
    (l) => l.phone === params.phone && new Date(l.createdAt).getTime() >= tenMinsAgo
  ).length;
  if (recentAttempts >= 4) {
    flags.push(`HIGH_VELOCITY (${recentAttempts + 1} events / 10m)`);
    score += 20;
  }

  const finalScore = Math.min(100, score);
  const riskLevel: FraudRiskLevel =
    finalScore >= 60 ? 'High Risk' : finalScore >= 30 ? 'Watchlist' : 'Safe';

  const log: LoginSecurityLog = {
    id: `SEC-${Date.now().toString(36).toUpperCase()}-${Math.floor(10 + Math.random() * 89)}`,
    clientId: params.clientId,
    clientName: params.clientName,
    phone: params.phone,
    email: params.email,
    eventType: params.eventType,
    ipAddress: geo.ipAddress,
    city: geo.city,
    region: geo.region,
    country: geo.country,
    isp: geo.isp,
    latitude: geo.latitude,
    longitude: geo.longitude,
    locationSource: geo.locationSource,
    declaredCity: params.declaredCity || '',
    deviceId: device.deviceId,
    deviceType: device.deviceType,
    osBrowser: device.osBrowser,
    screenSize: device.screenSize,
    timezone: device.timezone,
    simCarrier: resolvedCarrier,
    asn: geo.asn,
    connectionType: netInfo.connectionType,
    effectiveNetwork: netInfo.effectiveNetwork,
    riskScore: finalScore,
    riskLevel,
    flags,
    reviewStatus:
      params.accountStatus === 'Suspended'
        ? 'Blocked'
        : riskLevel === 'High Risk'
        ? 'Pending Review'
        : 'Pending Review',
    createdAt: new Date().toISOString(),
  };

  addLoginSecurityLog(log);
  return log;
}

export interface CrossAccountFraudFinding {
  id: string;
  severity: 'High' | 'Medium';
  category?: 'PAN' | 'DEVICE' | 'IP_RING' | 'BANK_ACCOUNT' | 'CITY_DRIFT';
  title: string;
  detail: string;
  affectedPhones: string[];
}

export function scanCrossAccountAnomalies(
  clients: RegisteredClient[],
  apps: LoanApplication[],
  logs: LoginSecurityLog[]
): CrossAccountFraudFinding[] {
  const findings: CrossAccountFraudFinding[] = [];

  // 1. Same PAN used across different mobile numbers
  const panMap = new Map<string, Set<string>>();
  clients.forEach((c) => {
    const pan = (c.panNumber || '').trim().toUpperCase();
    if (pan.length >= 8 && c.phone) {
      if (!panMap.has(pan)) panMap.set(pan, new Set());
      panMap.get(pan)!.add(c.phone);
    }
  });
  apps.forEach((a) => {
    const pan = (a.customer.panNumber || '').trim().toUpperCase();
    if (pan.length >= 8 && a.customer.mobile) {
      if (!panMap.has(pan)) panMap.set(pan, new Set());
      panMap.get(pan)!.add(a.customer.mobile);
    }
  });
  panMap.forEach((phones, pan) => {
    if (phones.size > 1) {
      findings.push({
        id: `pan-${pan}`,
        severity: 'High',
        category: 'PAN',
        title: `Duplicate PAN Detected (${pan})`,
        detail: `Same PAN is linked to ${phones.size} distinct mobile numbers (${Array.from(phones).join(', ')}). Possible identity mule or synthetic loan attempt.`,
        affectedPhones: Array.from(phones),
      });
    }
  });

  // 2. Same Device Fingerprint used across multiple borrower phones
  const devMap = new Map<string, Set<string>>();
  logs.forEach((l) => {
    if (l.deviceId && l.phone) {
      if (!devMap.has(l.deviceId)) devMap.set(l.deviceId, new Set());
      devMap.get(l.deviceId)!.add(l.phone);
    }
  });
  devMap.forEach((phones, devId) => {
    if (phones.size > 1) {
      findings.push({
        id: `dev-${devId}`,
        severity: 'High',
        category: 'DEVICE',
        title: `Multi-Account Device (${devId})`,
        detail: `Device ${devId} logged into ${phones.size} separate borrower accounts: ${Array.from(phones).join(', ')}.`,
        affectedPhones: Array.from(phones),
      });
    }
  });

  // 3. Shared Public IP Syndicate Ring across multiple distinct mobiles
  const ipMap = new Map<string, Set<string>>();
  logs.forEach((l) => {
    const ip = (l.ipAddress || '').trim();
    if (
      ip &&
      ip !== 'Client Network' &&
      ip !== '127.0.0.1' &&
      ip !== '::1' &&
      ip.toLowerCase() !== 'unknown' &&
      l.phone
    ) {
      if (!ipMap.has(ip)) ipMap.set(ip, new Set());
      ipMap.get(ip)!.add(l.phone);
    }
  });
  ipMap.forEach((phones, ip) => {
    if (phones.size > 1) {
      findings.push({
        id: `ip-${ip}`,
        severity: 'High',
        category: 'IP_RING',
        title: `Syndicate / Shared IP Ring (${ip})`,
        detail: `${phones.size} different mobile accounts accessed from the exact same Public IP (${ip}): ${Array.from(phones).join(', ')}.`,
        affectedPhones: Array.from(phones),
      });
    }
  });

  // 4. Shared Disbursal Bank Account (IFSC + Last4) across different borrowers
  const bankMap = new Map<string, Set<string>>();
  apps.forEach((a) => {
    const last4 = (a.disbursalChecklist?.bankAccountLast4 || '').trim();
    const ifsc = (a.disbursalChecklist?.ifscCode || '').trim().toUpperCase();
    const mob = (a.customer.mobile || '').trim();
    if (last4.length >= 4 && ifsc.length >= 8 && mob) {
      const key = `${ifsc}-**${last4}`;
      if (!bankMap.has(key)) bankMap.set(key, new Set());
      bankMap.get(key)!.add(mob);
    }
  });
  bankMap.forEach((phones, bankKey) => {
    if (phones.size > 1) {
      findings.push({
        id: `bank-${bankKey}`,
        severity: 'High',
        category: 'BANK_ACCOUNT',
        title: `Shared Disbursal Bank A/C (${bankKey})`,
        detail: `Same bank account ${bankKey} was submitted by ${phones.size} separate mobile numbers (${Array.from(phones).join(', ')}).`,
        affectedPhones: Array.from(phones),
      });
    }
  });

  // 5. Declared City vs Live IP Mismatch alerts
  logs
    .filter((l) => l.flags.some((f) => f.startsWith('CITY_MISMATCH')))
    .slice(0, 5)
    .forEach((l) => {
      findings.push({
        id: `city-${l.id}`,
        severity: 'Medium',
        category: 'CITY_DRIFT',
        title: `Location Mismatch for ${l.clientName}`,
        detail: `Profile declares "${l.declaredCity}" while live login detected from "${l.city}, ${l.region}" (IP: ${l.ipAddress}).`,
        affectedPhones: [l.phone],
      });
    });

  return findings;
}
