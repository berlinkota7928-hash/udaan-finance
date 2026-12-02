import {
  AppAdminConfig,
  LoanApplication,
  LoginSecurityLog,
  RegisteredClient,
} from '../types/loan';
import type { CrossAccountFraudFinding } from './fraudTelemetry';

export interface TrustFactor {
  id: string;
  label: string;
  score: number;
  max: number;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface CreditTrustAssessment {
  trustScore: number; // 0 - 100 (Higher = Safer / Lower Risk)
  tier: 'Low Risk (Trusted)' | 'Moderate Watch' | 'High Risk (Review)';
  tone: 'emerald' | 'amber' | 'rose';
  factors: TrustFactor[];
}

export function computeCreditTrustScore(params: {
  client?: RegisteredClient;
  app?: LoanApplication;
  logs?: LoginSecurityLog[];
  anomalies?: CrossAccountFraudFinding[];
}): CreditTrustAssessment {
  const { client, app, logs = [], anomalies = [] } = params;
  const latestLog = logs[0];
  const phone10 = (client?.phone || app?.customer.mobile || '').replace(/\D/g, '').slice(-10);

  // 1. Location Consistency (Max 25)
  const declCity = (client?.city || app?.customer.city || '').trim().toLowerCase();
  const liveCity = (latestLog?.city || '').trim().toLowerCase();
  const hasGpsVerified = client?.gpsStatus === 'Verified';
  const hasCityMismatch = latestLog?.flags.some((f) => f.startsWith('CITY_MISMATCH'));

  let locScore = 15;
  let locStatus: TrustFactor['status'] = 'warn';
  let locDetail = 'Awaiting live GPS / IP confirmation';

  if (hasCityMismatch) {
    locScore = 4;
    locStatus = 'fail';
    locDetail = `Declared ${declCity || 'city'} differs from live ${latestLog?.city || 'IP'}`;
  } else if (hasGpsVerified || (liveCity && declCity && (liveCity.includes(declCity) || declCity.includes(liveCity)))) {
    locScore = 25;
    locStatus = 'pass';
    locDetail = hasGpsVerified
      ? `Live GPS Verified (${client?.gpsVerifiedCity || declCity})`
      : `Live IP matches ${latestLog?.city || declCity}`;
  } else if (liveCity && liveCity !== 'location unavailable' && liveCity !== 'unknown') {
    locScore = 18;
    locStatus = 'pass';
    locDetail = `Live IP located at ${latestLog?.city}`;
  }

  // 2. Network, SIM & VPN Integrity (Max 20)
  const hasVpnFlag = latestLog?.flags.some((f) => f.startsWith('VPN_OR_OUTSIDE_INDIA'));
  const carrier = (latestLog?.simCarrier || latestLog?.isp || '').toLowerCase();
  const isCloudProxy = /proxy|server|cloudflare|amazon|digitalocean|linode|google cloud/.test(carrier);
  const isMobileSim = /jio|airtel|vi\b|vodafone|bsnl|cellular/.test(carrier);

  let netScore = 12;
  let netStatus: TrustFactor['status'] = 'warn';
  let netDetail = latestLog ? `${latestLog.simCarrier || latestLog.isp}` : 'No network event logged yet';

  if (hasVpnFlag || isCloudProxy) {
    netScore = 2;
    netStatus = 'fail';
    netDetail = hasVpnFlag
      ? `Foreign IP / Non-IST timezone (${latestLog?.country})`
      : `Cloud/Proxy ISP detected (${latestLog?.isp})`;
  } else if (isMobileSim) {
    netScore = 20;
    netStatus = 'pass';
    netDetail = `Verified Indian Carrier (${latestLog?.simCarrier || latestLog?.isp})`;
  } else if (latestLog && latestLog.country.toLowerCase().includes('india')) {
    netScore = 17;
    netStatus = 'pass';
    netDetail = `Indian Broadband/ISP (${latestLog.simCarrier || latestLog.isp})`;
  }

  // 3. KYC, Selfie, Bank & SMS Proof (Max 25)
  let kycPts = 0;
  const kycParts: string[] = [];
  if (client?.kycStatus === 'Verified' || (app?.customer.panNumber && app.customer.panNumber.length >= 10)) {
    kycPts += 8;
    kycParts.push('KYC/PAN');
  }
  if (client?.selfieStatus === 'Verified' || app?.documents.some((d) => d.name.toLowerCase().includes('selfie') && d.status === 'Verified')) {
    kycPts += 6;
    kycParts.push('Selfie');
  }
  if (client?.bankStatementStatus === 'Verified' || app?.disbursalChecklist?.pennyDropVerified) {
    kycPts += 6;
    kycParts.push('Bank');
  }
  if (client?.smsPermissionStatus === 'Approved') {
    const emiAlerts = client.smsMetadataSummary?.emiAlertsCount || 0;
    const salaryAlerts = client.smsMetadataSummary?.salaryAlertsCount || 0;
    if (salaryAlerts > 0) {
      kycPts += 5;
      kycParts.push('SMS Salary');
    } else if (emiAlerts > 2) {
      kycPts += 2;
      kycParts.push('SMS Active');
    } else {
      kycPts += 4;
      kycParts.push('SMS Sync');
    }
  }
  const kycScore = Math.min(25, kycPts);
  const kycStatus: TrustFactor['status'] =
    kycScore >= 18 ? 'pass' : kycScore >= 8 ? 'warn' : 'fail';
  const kycDetail =
    kycParts.length > 0 ? `Verified: ${kycParts.join(' + ')}` : 'Pending KYC, Selfie & Bank proof';

  // 4. Account & Syndicate Cleanliness (Max 15)
  const matchingAnomalies = phone10
    ? anomalies.filter((a) =>
        a.affectedPhones.some((p) => p.replace(/\D/g, '').slice(-10) === phone10)
      )
    : [];
  const isSuspended = client?.accountStatus === 'Suspended';
  const hasHighLogRisk = logs.some((l) => l.riskScore >= 60);

  let ringScore = 15;
  let ringStatus: TrustFactor['status'] = 'pass';
  let ringDetail = 'Unique device, IP & PAN identity';

  if (isSuspended || matchingAnomalies.some((a) => a.severity === 'High')) {
    ringScore = 0;
    ringStatus = 'fail';
    ringDetail = isSuspended
      ? 'Account Suspended by Fraud Shield'
      : matchingAnomalies[0]?.title || 'Duplicate ring anomaly';
  } else if (hasHighLogRisk || matchingAnomalies.length > 0) {
    ringScore = 6;
    ringStatus = 'warn';
    ringDetail = matchingAnomalies[0]?.title || 'Watchlist security log present';
  }

  // 5. CIBIL & FOIR Profile (Max 15)
  const cibil = app?.financials.estimatedCibilScore || 680;
  const income = app?.financials.monthlyInHandIncome || client?.monthlySalary || 0;
  const existingEmis = app?.financials.existingActiveEmis || 0;
  const foirPct = income > 0 ? (existingEmis / income) * 100 : 0;

  let bureauScore = 10;
  let bureauStatus: TrustFactor['status'] = 'warn';
  if (cibil >= 720 && foirPct <= 45) {
    bureauScore = 15;
    bureauStatus = 'pass';
  } else if (cibil >= 620 && foirPct <= 55) {
    bureauScore = 11;
    bureauStatus = 'pass';
  } else if (cibil < 550 || foirPct > 65) {
    bureauScore = 4;
    bureauStatus = 'fail';
  }
  const bureauDetail = `CIBIL ${cibil}${income > 0 ? ` · Existing FOIR ${Math.round(foirPct)}%` : ''}`;

  const trustScore = Math.max(
    0,
    Math.min(100, Math.round(locScore + netScore + kycScore + ringScore + bureauScore))
  );

  const tier: CreditTrustAssessment['tier'] =
    trustScore >= 72
      ? 'Low Risk (Trusted)'
      : trustScore >= 45
      ? 'Moderate Watch'
      : 'High Risk (Review)';

  const tone: CreditTrustAssessment['tone'] =
    trustScore >= 72 ? 'emerald' : trustScore >= 45 ? 'amber' : 'rose';

  return {
    trustScore,
    tier,
    tone,
    factors: [
      { id: 'loc', label: 'Location Consistency', score: locScore, max: 25, status: locStatus, detail: locDetail },
      { id: 'net', label: 'SIM / IP & VPN Check', score: netScore, max: 20, status: netStatus, detail: netDetail },
      { id: 'kyc', label: 'KYC, Selfie & SMS', score: kycScore, max: 25, status: kycStatus, detail: kycDetail },
      { id: 'ring', label: 'Device & Ring Check', score: ringScore, max: 15, status: ringStatus, detail: ringDetail },
      { id: 'cibil', label: 'CIBIL & FOIR Health', score: bureauScore, max: 15, status: bureauStatus, detail: bureauDetail },
    ],
  };
}

export function evaluateGeoFenceAccess(params: {
  city: string;
  state: string;
  config: AppAdminConfig;
  country?: string;
  timezone?: string;
}): { allowed: boolean; reason?: string; code?: string } {
  const { city, state, config, country, timezone } = params;
  const cleanCity = city.trim().toLowerCase();
  const cleanState = state.trim().toLowerCase();

  if (config.geoBlockForeignOrVpn) {
    const tz = (timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || '').toLowerCase();
    const isIndiaTz = !tz || tz.includes('kolkata') || tz.includes('calcutta');
    const isIndiaCountry = !country || country.toLowerCase().includes('india');
    if (!isIndiaCountry || !isIndiaTz) {
      return {
        allowed: false,
        code: 'VPN_FOREIGN_IP_BLOCKED',
        reason: `Geo-Security Policy: Applications via Foreign IP or VPN (${country || 'Non-India'} / ${tz}) are currently blocked by Udaan Finance Compliance.`,
      };
    }
  }

  const blockedStates = (config.geoBlockedStates || []).map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (cleanState && blockedStates.some((bs) => cleanState === bs || cleanState.includes(bs))) {
    return {
      allowed: false,
      code: 'STATE_RESTRICTED',
      reason: `Serviceability Restriction: Lending operations are currently paused for ${state}. Contact Credit Desk for manual review.`,
    };
  }

  const mode = config.geoFenceMode || 'allow_all';
  const blockedCities = (config.geoBlockedCities || []).map((c) => c.trim().toLowerCase()).filter(Boolean);
  const allowedCities = (config.geoAllowedCities || []).map((c) => c.trim().toLowerCase()).filter(Boolean);

  if (mode === 'blacklist_mode' && cleanCity && blockedCities.some((bc) => cleanCity === bc || cleanCity.includes(bc))) {
    return {
      allowed: false,
      code: 'CITY_BLACKLISTED',
      reason: `Geo-Fencing Policy: New loan applications from "${city}" are currently restricted by Admin Credit Policy.`,
    };
  }

  if (
    mode === 'whitelist_only' &&
    allowedCities.length > 0 &&
    cleanCity &&
    !allowedCities.some((ac) => cleanCity === ac || cleanCity.includes(ac) || ac.includes(cleanCity))
  ) {
    return {
      allowed: false,
      code: 'CITY_NOT_WHITELISTED',
      reason: `Geo-Fencing Policy: Loans are currently open only for whitelisted hubs (${(config.geoAllowedCities || []).join(', ')}).`,
    };
  }

  return { allowed: true };
}
