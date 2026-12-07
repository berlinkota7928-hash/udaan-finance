import React, { useState, useEffect, useCallback } from 'react';
import { VerificationRecord } from '../../types/loan';
import { fetchVerificationRecordFromCloud } from '../../utils/cloudSync';
import { verifyDocumentOnServerApi } from '../../utils/webhookClient';
import { findLocalVerificationRecord, getWebsiteConfig } from '../../utils/storage';
import { shouldShowPartners, shouldShowRbi } from '../../utils/presentationFilter';
import { UdaanQrPassSvg } from '../common/UdaanQrPassSvg';
import { formatINR } from '../../utils/formatters';
import { useLanguage } from '../../utils/i18n';
import {
  X,
  ShieldCheck,
  Search,
  CheckCircle2,
  AlertTriangle,
  QrCode,
  FileCheck2,
} from 'lucide-react';

interface DocumentVerifierModalProps {
  isOpen: boolean;
  initialQuery?: string;
  onClose: () => void;
}

export const DocumentVerifierModal: React.FC<DocumentVerifierModalProps> = ({
  isOpen,
  initialQuery = '',
  onClose,
}) => {
  const { t } = useLanguage();
  const cms = getWebsiteConfig();
  const [queryText, setQueryText] = useState<string>(initialQuery);
  const [loading, setLoading] = useState<boolean>(false);
  const [result, setResult] = useState<VerificationRecord | null>(() =>
    initialQuery ? findLocalVerificationRecord(initialQuery) : null
  );
  const [searched, setSearched] = useState<boolean>(Boolean(initialQuery));
  const [sourceTag, setSourceTag] = useState<'cloud' | 'local'>('local');

  const runVerification = useCallback(async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (!q) return;
    setLoading(true);
    setSearched(true);

    try {
      const serverRec = await verifyDocumentOnServerApi(q);
      if (serverRec && (serverRec.applicationId || serverRec.clientId)) {
        setResult(serverRec as unknown as VerificationRecord);
        setSourceTag('cloud');
        setLoading(false);
        return;
      }
    } catch {
      // Continue to Firestore cloud / local lookup
    }

    try {
      const cloudRec = await fetchVerificationRecordFromCloud(q);
      if (cloudRec) {
        setResult(cloudRec);
        setSourceTag('cloud');
        setLoading(false);
        return;
      }
    } catch {
      // Fall back to local verification index
    }

    const localRec = findLocalVerificationRecord(q);
    setResult(localRec);
    setSourceTag('local');
    setLoading(false);
  }, []);

  useEffect(() => {
    if (isOpen && initialQuery.trim()) {
      setQueryText(initialQuery.trim());
      void runVerification(initialQuery.trim());
    }
  }, [isOpen, initialQuery, runVerification]);

  if (!isOpen) return null;

  const handleVerify = async (e?: React.FormEvent, overrideQuery?: string) => {
    e?.preventDefault();
    const q = (overrideQuery ?? queryText).trim();
    if (!q) return;
    await runVerification(q);
  };

  const verifyKey = result
    ? result.qrPassToken || result.checksum || result.applicationId
    : '';
  const verifyUrl =
    typeof window !== 'undefined' && verifyKey
      ? `${window.location.origin}/?verify=${encodeURIComponent(verifyKey)}`
      : `https://www.udaanloan.in/?verify=${encodeURIComponent(verifyKey)}`;
  const isBorrowerPass = result?.recordType === 'borrower_pass';
  const displayName = result?.maskedBorrowerName || result?.applicantMaskedName || 'Verified Borrower';

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-amber-300 dark:border-amber-700/60 overflow-hidden animate-in fade-in zoom-in-95 duration-150 pb-safe">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#FFF8E1] via-[#FDE68A] to-[#FCD34D] dark:from-slate-950 dark:to-slate-900 text-slate-950 dark:text-white px-5 py-4 flex items-center justify-between border-b border-amber-400/50 dark:border-amber-400/30">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500 dark:bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 shadow-xs">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-black text-amber-900 dark:text-amber-400 uppercase tracking-wider block">
                {cms.companyLegalName} · {t('Public Audit Portal', 'पब्लिक ऑडिट पोर्टल')}
              </span>
              <h3 className="text-sm sm:text-base font-black text-slate-950 dark:text-white">
                {t('Verify Borrower Pass & Sanction QR', 'बोर्रोवर QR पास और सैंक्शन सत्यापन')}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close document verifier"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-amber-950 dark:text-slate-300 hover:bg-amber-950/10 dark:hover:bg-slate-800 rounded-xl transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5 text-xs">
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            {t(
              'Enter a Borrower QR Pass (UF-QR-...), Client ID (UF-CL-...), Application ID, or Verification Checksum (VER-UF-...) to confirm authenticity live.',
              'तुरंत पुष्टि करने के लिए बोर्रोवर QR पास (UF-QR-...), क्लाइंट ID, एप्लिकेशन ID या चेकसम (VER-UF-...) दर्ज करें।'
            )}
          </p>

          <form onSubmit={handleVerify} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-amber-600 dark:text-amber-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="UF-QR-... / Client ID / Application ID / VER-UF-..."
                className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-sm sm:text-xs text-slate-900 dark:text-white uppercase"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="min-h-[44px] px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-xl transition-colors shrink-0"
            >
              {loading ? t('Checking...', 'जांच...') : t('Verify Now', 'सत्यापित करें')}
            </button>
          </form>

          {searched && result ? (
            <div className="rounded-2xl border-2 border-emerald-400 dark:border-emerald-700 bg-gradient-to-br from-emerald-50/80 via-white to-amber-50/40 dark:from-emerald-950/50 dark:via-slate-900 dark:to-amber-950/30 p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-900 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/60 px-2.5 py-1 rounded-md border border-emerald-300 dark:border-emerald-700">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    <span>
                      {isBorrowerPass
                        ? t('VERIFIED BORROWER DIGITAL QR PASS', 'सत्यापित डिजिटल बोर्रोवर QR पास')
                        : t('AUTHENTIC DOCUMENT VERIFIED', 'असली दस्तावेज़ सत्यापित')}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono pt-1">
                    {isBorrowerPass ? 'QR Seal:' : 'Checksum:'}{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {result.qrPassToken || result.checksum}
                    </strong>{' '}
                    · <span>{sourceTag === 'cloud' ? 'Live Server Registry' : 'Verified Registry'}</span>
                  </div>
                </div>

                {/* Real Scannable QR with Centered Udaan Emblem */}
                <div className="p-1.5 bg-white border border-amber-300 rounded-xl text-center shrink-0 shadow-2xs">
                  <UdaanQrPassSvg
                    value={verifyUrl}
                    size={72}
                    ariaLabel="Verified Udaan Finance QR Code"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-white dark:bg-slate-800/80 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 text-xs">
                <div>
                  <span className="text-slate-400 text-[10px] block uppercase">Masked Borrower</span>
                  <strong className="text-slate-900 dark:text-white font-bold">{displayName}</strong>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block uppercase">
                    {shouldShowPartners(cms)
                      ? isBorrowerPass
                        ? 'Matched Partner Desk'
                        : 'Lending Partner'
                      : 'Credit Desk'}
                  </span>
                  <strong className="text-slate-900 dark:text-white font-bold">
                    {shouldShowPartners(cms) ? result.partnerName : cms.companyLegalName}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block uppercase">Status</span>
                  <strong className="text-emerald-700 dark:text-emerald-400 font-bold">{result.statusLabel}</strong>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block uppercase">
                    {isBorrowerPass ? 'Eligibility / Loan Limit' : 'Sanctioned / Assessed'}
                  </span>
                  <strong className="font-mono text-slate-900 dark:text-white font-extrabold tabular-nums">
                    {formatINR(result.sanctionedAmount || result.preApprovedLimit || 0)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block uppercase">
                    {isBorrowerPass ? 'KYC & City' : 'Interest & Tenor'}
                  </span>
                  <strong className="font-mono text-slate-900 dark:text-white font-bold tabular-nums">
                    {isBorrowerPass
                      ? `${result.kycStatus || 'Verified'} · ${result.city || 'India'}`
                      : `${result.approvedRoi}% · ${result.tenureMonths}m`}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block uppercase">
                    {isBorrowerPass ? 'Client / File Ref' : 'Letter / File Ref'}
                  </span>
                  <strong className="font-mono text-slate-900 dark:text-white truncate block">
                    {result.clientId || result.sanctionLetterNo}
                  </strong>
                </div>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-emerald-900 dark:text-emerald-200 bg-emerald-100/70 dark:bg-emerald-950/60 px-3 py-2 rounded-xl border border-transparent dark:border-emerald-800/60">
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>
                  {shouldShowRbi(cms)
                    ? t(
                        'Borrower PII is privacy-masked per RBI Digital Lending norms. Authorized DSA Code:',
                        'RBI डिजिटल लेंडिंग नियमों के तहत ग्राहक का नाम सुरक्षित रखा गया है। अधिकृत DSA कोड:'
                      )
                    : t(
                        'Borrower PII is privacy-masked under verified data protection norms. Authorized DSA Code:',
                        'डेटा सुरक्षा नियमों के तहत ग्राहक की जानकारी सुरक्षित रखी गई है। अधिकृत DSA कोड:'
                      )}{' '}
                  <strong className="font-mono">{cms.dsaCode}</strong>
                </span>
              </div>
            </div>
          ) : searched ? (
            <div className="p-5 rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <strong className="block text-sm">
                  {t('No Matching Borrower Pass or Sanction Found', 'कोई मेल खाने वाला QR पास या सैंक्शन रिकॉर्ड नहीं मिला')}
                </strong>
                <p className="text-xs text-rose-800 dark:text-rose-300">
                  {t(
                    'Please recheck the QR Pass ID (UF-QR-...), Client ID, or Application ID. Remember: Udaan Finance never charges any advance fee on WhatsApp or UPI.',
                    'कृपया QR पास ID (UF-QR-...), क्लाइंट ID या एप्लिकेशन ID दोबारा जांचें। याद रखें: उड़ान फाइनेंस कभी भी WhatsApp या UPI पर एडवांस फीस नहीं मांगता।'
                  )}
                </p>
              </div>
            </div>
          ) : (
            <div className="p-6 text-center text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-2xl">
              <FileCheck2 className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <span>Enter a QR Pass ID, Client ID, or Application ID above to run live verification.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

