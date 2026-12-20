import { LendingPartnerName, LoanApplication, RegisteredClient } from '../types/loan';
import { calculateEMI, formatINR } from './formatters';

export interface DecodedRiskFlag {
  code: string;
  title: string;
  meaning: string;
  actionTip: string;
  severity: 'high' | 'medium' | 'info';
}

export function decodeRiskFlag(rawFlag: string): DecodedRiskFlag {
  const upper = String(rawFlag || '').toUpperCase();
  if (upper.includes('MULTI_ACCOUNT_DEVICE')) {
    return {
      code: rawFlag,
      title: 'Same Phone · Multiple Accounts',
      meaning: 'Ek hi device se alag-alag mobile numbers login hue hain.',
      actionTip: 'Client se confirm karein ki family member ka phone hai ya duplicate try.',
      severity: 'high',
    };
  }
  if (upper.includes('SHARED_IP_RING')) {
    return {
      code: rawFlag,
      title: 'Same Wi-Fi / IP Address Shared',
      meaning: 'Same internet IP par 2 ya zyada alag accounts detect hue hain.',
      actionTip: 'Office/Jio CGNAT IP bhi ho sakta hai — KYC & selfie match karke hi approve karein.',
      severity: 'high',
    };
  }
  if (upper.includes('LOCATION_MISMATCH') || upper.includes('CITY_MISMATCH') || upper.includes('DIFFERS')) {
    return {
      code: rawFlag,
      title: 'Declared City vs Live GPS Mismatch',
      meaning: 'Form me likha city aur live GPS/IP city alag-alag dikh raha hai.',
      actionTip: 'Call par live current city aur residence proof poochhein.',
      severity: 'medium',
    };
  }
  if (upper.includes('VPN') || upper.includes('PROXY') || upper.includes('TOR') || upper.includes('DATACENTER')) {
    return {
      code: rawFlag,
      title: 'VPN / Proxy Network Detected',
      meaning: 'Real location chhupane wala VPN, Proxy ya cloud IP mila hai.',
      actionTip: 'VPN OFF karwake normal SIM mobile data se re-login karwayein.',
      severity: 'high',
    };
  }
  if (upper.includes('FOREIGN') || upper.includes('COUNTRY')) {
    return {
      code: rawFlag,
      title: 'Non-India IP Location',
      meaning: 'Login India ke bahar ke IP address se aaya hai.',
      actionTip: 'Suspicious login ho sakta hai — bina call verification approve na karein.',
      severity: 'high',
    };
  }
  if (upper.includes('IMPOSSIBLE_TRAVEL') || upper.includes('RAPID_CITY')) {
    return {
      code: rawFlag,
      title: 'Sudden Location Jump',
      meaning: 'Kam samay me alag-alag cities se login activity hui hai.',
      actionTip: 'Account sharing ya OTP leak check karein.',
      severity: 'high',
    };
  }
  if (upper.includes('DUPLICATE') || upper.includes('REPEAT')) {
    return {
      code: rawFlag,
      title: 'Duplicate PAN / Mobile File',
      meaning: 'Is borrower ki ek aur loan file ya account pehle se system me hai.',
      actionTip: 'Purani linked file check karke double approval se bachein.',
      severity: 'high',
    };
  }
  if (upper.includes('NEW_DEVICE') || upper.includes('DEVICE_CHANGE')) {
    return {
      code: rawFlag,
      title: 'New Device Login',
      meaning: 'Pichhli baar se alag phone/browser use kiya gaya hai.',
      actionTip: 'Confirm karein ki client ne khud login kiya hai.',
      severity: 'medium',
    };
  }
  return {
    code: rawFlag,
    title: rawFlag.replace(/_/g, ' ').replace(/\([^)]*\)/g, '').trim() || 'Security Signal',
    meaning: 'Automated risk check ne is activity ko review ke liye mark kiya hai.',
    actionTip: 'Call par basic verification karke Safe mark karein ya Hold par rakhein.',
    severity: 'info',
  };
}

export interface SmartUnderwritingSummary {
  monthlyIncome: number;
  existingEmis: number;
  requestedAmount: number;
  tenureMonths: number;
  roiPercent: number;
  proposedEmi: number;
  totalEmisAfterLoan: number;
  existingFoirPct: number;
  newFoirPct: number;
  foirTier: 'Healthy' | 'Moderate' | 'High Risk';
  foirTone: 'emerald' | 'amber' | 'rose';
  netDisposableMonthly: number;
  safeMaxLoanAmount: number;
  recommendedPartner: LendingPartnerName;
  recommendedRoi: number;
  recommendedReason: string;
  docsUploadedCount: number;
  docsVerifiedCount: number;
  docsTotalCount: number;
  missingDocNames: string[];
}

export function computeSmartUnderwriting(
  app: LoanApplication,
  roiOverride?: number,
  amountOverride?: number,
  tenureOverride?: number
): SmartUnderwritingSummary {
  const monthlyIncome = Math.max(0, Number(app.financials.monthlyInHandIncome) || 0);
  const existingEmis = Math.max(0, Number(app.financials.existingActiveEmis) || 0);
  const cibil = Number(app.financials.estimatedCibilScore) || 680;
  const requestedAmount = Math.max(
    10000,
    Number(amountOverride ?? app.sanctionDetails?.sanctionedAmount ?? app.loanRequest.requestedAmount) || 50000
  );
  const tenureMonths = Math.max(
    6,
    Number(tenureOverride ?? app.sanctionDetails?.approvedTenureMonths ?? app.loanRequest.requestedTenureMonths) || 24
  );

  // Partner recommendation by CIBIL & income profile
  let recommendedPartner: LendingPartnerName = 'Aditya Birla Capital';
  let recommendedRoi = 12.25;
  let recommendedReason = 'Strong CIBIL (720+) & steady income — best fit for low-rate NBFC/Bank tier.';

  if (cibil >= 750 && monthlyIncome >= 35000) {
    recommendedPartner = 'Axis Bank';
    recommendedRoi = 10.99;
    recommendedReason = 'Prime CIBIL (750+) & healthy salary — eligible for Axis Bank prime rates.';
  } else if (cibil >= 720 && monthlyIncome >= 25000) {
    recommendedPartner = 'Bajaj Finserv';
    recommendedRoi = 11.75;
    recommendedReason = 'Good CIBIL (720+) — fast digital sanction with Bajaj Finserv.';
  } else if (cibil >= 680) {
    recommendedPartner = 'Piramal Finance';
    recommendedRoi = 14.5;
    recommendedReason = 'Moderate CIBIL (680–719) — smooth approval via Piramal Finance.';
  } else if (cibil >= 600) {
    recommendedPartner = 'Si Creva Capital';
    recommendedRoi = 18.0;
    recommendedReason = 'Thin/sub-prime CIBIL (600–679) — Si Creva NBFC specializes in this band.';
  } else {
    recommendedPartner = 'Home Credit';
    recommendedRoi = 21.5;
    recommendedReason = 'Low CIBIL (<600) — best realistic shot via Home Credit / Muthoot secured option.';
  }

  const roiPercent = Number.isFinite(roiOverride) && (roiOverride as number) > 0
    ? (roiOverride as number)
    : app.sanctionDetails?.approvedRoi || recommendedRoi;

  const proposedEmi = calculateEMI(requestedAmount, roiPercent, tenureMonths);
  const totalEmisAfterLoan = existingEmis + proposedEmi;
  const existingFoirPct = monthlyIncome > 0 ? Math.round((existingEmis / monthlyIncome) * 100) : 100;
  const newFoirPct = monthlyIncome > 0 ? Math.round((totalEmisAfterLoan / monthlyIncome) * 100) : 100;
  const netDisposableMonthly = Math.max(0, monthlyIncome - totalEmisAfterLoan);

  const foirTier: 'Healthy' | 'Moderate' | 'High Risk' =
    newFoirPct <= 40 ? 'Healthy' : newFoirPct <= 55 ? 'Moderate' : 'High Risk';
  const foirTone: 'emerald' | 'amber' | 'rose' =
    foirTier === 'Healthy' ? 'emerald' : foirTier === 'Moderate' ? 'amber' : 'rose';

  // Compute Safe Max Loan keeping total FOIR <= 50%
  const maxAllowedNewEmi = Math.max(0, Math.round(monthlyIncome * 0.5 - existingEmis));
  const r = roiPercent / 12 / 100;
  let safeMaxLoanAmount = 0;
  if (maxAllowedNewEmi > 0 && tenureMonths > 0) {
    if (r === 0) {
      safeMaxLoanAmount = maxAllowedNewEmi * tenureMonths;
    } else {
      const factor = (Math.pow(1 + r, tenureMonths) - 1) / (r * Math.pow(1 + r, tenureMonths));
      safeMaxLoanAmount = Math.floor((maxAllowedNewEmi * factor) / 1000) * 1000;
    }
  }

  const docs = app.documents || [];
  const docsUploadedCount = docs.filter((d) => d.status !== 'Not Uploaded').length;
  const docsVerifiedCount = docs.filter((d) => d.status === 'Verified').length;
  const missingDocNames = docs
    .filter((d) => d.status === 'Not Uploaded' || d.status === 'Re-upload Requested')
    .map((d) => d.name);

  return {
    monthlyIncome,
    existingEmis,
    requestedAmount,
    tenureMonths,
    roiPercent,
    proposedEmi,
    totalEmisAfterLoan,
    existingFoirPct,
    newFoirPct,
    foirTier,
    foirTone,
    netDisposableMonthly,
    safeMaxLoanAmount,
    recommendedPartner,
    recommendedRoi,
    recommendedReason,
    docsUploadedCount,
    docsVerifiedCount,
    docsTotalCount: docs.length,
    missingDocNames,
  };
}

export function buildClient360CopySummary(
  client: RegisteredClient,
  latestApp?: LoanApplication,
  trustScore?: number,
  ipAddress?: string,
  city?: string
): string {
  const lines = [
    `Client 360 Summary — ${client.firstName} ${client.lastName}`.trim(),
    `Client ID: ${client.id} | Mobile: ${client.phone}`,
    `Email: ${client.email} | PAN: ${client.panNumber || 'Pending'}`,
    `KYC: ${client.kycStatus} | Trust Score: ${trustScore ?? '—'}/100`,
    `City: ${city || client.city} | IP: ${ipAddress || '—'}`,
  ];
  if (latestApp) {
    lines.push(
      `Loan File: ${latestApp.id} | ${latestApp.loanRequest.loanType}`,
      `Amount: ${formatINR(latestApp.sanctionDetails?.sanctionedAmount || latestApp.loanRequest.requestedAmount)} | Partner: ${latestApp.assignedPartner}`,
      `Status: ${latestApp.status} | Deposit: ${latestApp.disbursalChecklist?.docFeeStatus || 'Pending Payment'} | e-NACH: ${latestApp.disbursalChecklist?.eMandateStatus || 'Not Started'}`
    );
  }
  return lines.join('\n');
}
