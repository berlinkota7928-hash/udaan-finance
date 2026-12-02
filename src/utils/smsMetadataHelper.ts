import { SmsCategory, SmsMetadataItem, SmsMetadataSummary } from '../types/loan';

function maskSensitiveDigits(text: string): string {
  // Mask card/account digit sequences of 8+ digits keeping last 4 digits
  return text.replace(/\b(\d{4,})(\d{4})\b/g, (_match, prefix: string, last4: string) => {
    const maskedLen = Math.min(8, prefix.length);
    return `${'X'.repeat(maskedLen)}${last4}`;
  });
}

function detectSenderId(rawText: string, senderInput?: string): string {
  const cleanedInput = (senderInput || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (cleanedInput.length >= 3) {
    return cleanedInput.slice(0, 24);
  }
  const headerMatch = rawText.match(/\b([A-Z]{2}-[A-Z0-9]{4,10})\b/);
  if (headerMatch?.[1]) {
    return headerMatch[1].slice(0, 24);
  }
  const bankKeywordMap: Array<[RegExp, string]> = [
    [/\bhdfc\b/i, 'HDFC-BANK'],
    [/\bicici\b/i, 'ICICI-BANK'],
    [/\bsbi\b|state bank/i, 'SBI-INB'],
    [/\baxis\b/i, 'AXIS-BANK'],
    [/\bkotak\b/i, 'KOTAK-BK'],
    [/\bbajaj\b/i, 'BAJAJ-FIN'],
    [/\bpiramal\b/i, 'PIRAMAL'],
    [/\bmuthoot\b/i, 'MUTHOOT'],
    [/\bpaytm\b/i, 'PAYTM-BNK'],
    [/\bupi\b/i, 'UPI-ALERT'],
  ];
  for (const [pattern, label] of bankKeywordMap) {
    if (pattern.test(rawText)) return label;
  }
  return 'BANK-ALERT';
}

function classifySmsCategory(rawText: string): SmsCategory {
  const txt = rawText.toLowerCase();
  if (
    /\b(salary|payroll|stipend|wages|monthly pay)\b/.test(txt) ||
    (/credited/.test(txt) && /(neft|imps|rtgs|sal)/.test(txt))
  ) {
    return 'Salary Credit';
  }
  if (/\b(emi|loan|installment|nach|ecs|auto.?debit|repayment|overdue|bounce|sanction)\b/.test(txt)) {
    return 'Loan EMI';
  }
  if (/\b(upi|vpa|gpay|phonepe|bhim|qr)\b/.test(txt)) {
    return 'UPI / Payment';
  }
  if (/\b(otp|one time password|verification code|passcode|kyc)\b/.test(txt)) {
    return 'OTP / KYC';
  }
  if (/\b(credited|debited|a\/c|acct|account|avl bal|available balance|imps|neft|rtgs)\b/.test(txt)) {
    return 'Bank Credit/Debit';
  }
  return 'Other Alert';
}

function extractAmountInr(rawText: string): number | undefined {
  const match = rawText.match(/(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
  if (!match?.[1]) return undefined;
  const num = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(num) || num <= 0 || num > 100000000) return undefined;
  return Math.round(num);
}

export function parseSmsAlertToMetadata(
  rawText: string,
  senderInput?: string,
  syncMethod: SmsMetadataItem['syncMethod'] = 'Alert Text Sync',
  receivedAtIso?: string
): SmsMetadataItem {
  const now = new Date().toISOString();
  const normalized = rawText.replace(/\s+/g, ' ').trim();
  const maskedSnippet = maskSensitiveDigits(normalized).slice(0, 240);
  const category = classifySmsCategory(normalized);
  const sender = detectSenderId(normalized, senderInput);
  const detectedAmountInr = extractAmountInr(normalized);

  return {
    id: `SMS-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
    sender,
    category,
    snippet: maskedSnippet,
    ...(detectedAmountInr !== undefined ? { detectedAmountInr } : {}),
    receivedAt: receivedAtIso || now,
    syncedAt: now,
    syncMethod,
  };
}

export function buildInstallConsentMetadataRecord(installContext: string): SmsMetadataItem {
  const now = new Date().toISOString();
  return {
    id: `SMS-CONSENT-${Date.now().toString(36).toUpperCase()}`,
    sender: 'UDAAN-APP',
    category: 'OTP / KYC',
    snippet: `Explicit client SMS verification permission approved (${installContext.slice(0, 90)}).`,
    receivedAt: now,
    syncedAt: now,
    syncMethod: 'Install Consent Metadata',
  };
}

export function computeSmsMetadataSummary(
  records: SmsMetadataItem[],
  syncMode?: string
): SmsMetadataSummary {
  const bankAlertsCount = records.filter(
    (r) => r.category === 'Bank Credit/Debit' || r.category === 'UPI / Payment'
  ).length;
  const salaryAlertsCount = records.filter((r) => r.category === 'Salary Credit').length;
  const emiAlertsCount = records.filter((r) => r.category === 'Loan EMI').length;
  const latest = records[0];

  return {
    totalSynced: records.length,
    bankAlertsCount,
    salaryAlertsCount,
    emiAlertsCount,
    ...(latest
      ? {
          lastSender: latest.sender,
          lastCategory: latest.category,
          lastReceivedAt: latest.receivedAt,
          syncMode: syncMode || latest.syncMethod,
        }
      : {
          ...(syncMode ? { syncMode } : {}),
        }),
  };
}

export function appendSmsMetadataRecord(
  existingRecords: SmsMetadataItem[] | undefined,
  newRecord: SmsMetadataItem
): { records: SmsMetadataItem[]; summary: SmsMetadataSummary } {
  const base = Array.isArray(existingRecords) ? existingRecords : [];
  const next = [newRecord, ...base].slice(0, 20);
  return {
    records: next,
    summary: computeSmsMetadataSummary(next, newRecord.syncMethod),
  };
}

export async function tryWebOtpSmsCapture(timeoutMs = 12000): Promise<{
  supported: boolean;
  code?: string;
  error?: string;
}> {
  if (
    typeof window === 'undefined' ||
    !('OTPCredential' in window) ||
    !navigator.credentials ||
    typeof navigator.credentials.get !== 'function'
  ) {
    return {
      supported: false,
      error:
        'WebOTP SMS listener is available on Chrome Android mobile devices. Use the Bank/Salary SMS Alert Sync box below on this device.',
    };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const cred = (await navigator.credentials.get({
      otp: { transport: ['sms'] },
      signal: controller.signal,
    } as unknown as CredentialRequestOptions)) as { code?: string } | null;

    window.clearTimeout(timer);
    if (cred?.code) {
      return { supported: true, code: String(cred.code).slice(0, 12) };
    }
    return {
      supported: true,
      error: 'No incoming WebOTP verification SMS detected within the wait window.',
    };
  } catch (err) {
    window.clearTimeout(timer);
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'WebOTP SMS wait timed out. You can still sync any Bank/Salary/EMI SMS alert text below.'
        : 'Browser cancelled or blocked WebOTP capture. Use the Bank/Salary SMS Alert Sync box below.';
    return { supported: true, error: msg };
  }
}
