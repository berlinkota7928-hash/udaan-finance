import React, { useState, useEffect } from 'react';
import { DocFeeTrustExplainerCard } from './DocFeeTrustExplainerCard';
import { DisbursalReadinessBar } from './DisbursalReadinessBar';
import {
  AppAdminConfig,
  GrievanceTicket,
  LendingPartnerInfo,
  LoanApplication,
  LoanRepaymentRecord,
  WebsiteCmsConfig,
} from '../../types/loan';
import {
  addClientNotification,
  addGrievanceTicket,
  buildNotificationForApplication,
  buildPremiumBankingEmailHtml,
  formatFormalEmailText,
  getAppConfig,
  getGrievanceTickets,
  getPartnersConfig,
  getShowLendingPartners,
  getWebsiteConfig,
  refreshAppAdminConfigFromCloudSafe,
  updateApplication,
} from '../../utils/storage';
import {
  isZeroProcessingFeeActive,
  shouldShowPartners,
  shouldShowRbi,
} from '../../utils/presentationFilter';
import { calculateEMI, formatDate, formatINR } from '../../utils/formatters';
import {
  buildQrMatrixCells,
  computeInterestScheduleMeta,
  computeKfsAndSchedule,
  deriveLoanAccountId,
  downloadEmiReceiptHd,
  downloadStatementOfAccountHd,
} from '../../utils/hdDocumentGenerator';
import {
  emitFinTechWebhookEvent,
  resolveBankFromIfsc,
  sendTransactionalEmailApi,
  verifyBankPennyDropApi,
} from '../../utils/webhookClient';
import { prepareDocumentPreviewDataUrl } from '../../utils/imageCompress';
import { PartnerLogo } from '../common/BankLogos';
import { MobileSlideTrack } from '../common/MobileSlideTrack';
import { useLanguage } from '../../utils/i18n';
import {
  BadgeCheck,
  BellRing,
  Calculator,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileCheck2,
  KeyRound,
  Landmark,
  Lock,
  QrCode,
  Receipt,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';

/* ==================== 1. OFFICIAL COMPANY ₹999 QR DOCUMENTATION FEE CARD (REUSABLE) ==================== */

export interface CompanyDocFeePaymentCardProps {
  app: LoanApplication;
  onUpdated: (updated: LoanApplication) => void;
  onToast?: (msg: string) => void;
  stepNumberBadge?: string;
  standalonePreApproval?: boolean;
}

export const CompanyDocFeePaymentCard: React.FC<CompanyDocFeePaymentCardProps> = ({
  app,
  onUpdated,
  onToast,
  stepNumberBadge = '01',
  standalonePreApproval = false,
}) => {
  const { t } = useLanguage();
  const checklist = app.disbursalChecklist || {
    pennyDropVerified: false,
    eMandateStatus: 'Not Started' as const,
  };

  const [appConfig, setAppConfig] = useState<AppAdminConfig>(() => getAppConfig());
  const [docFeeUtrInput, setDocFeeUtrInput] = useState<string>(checklist.docFeeUtr || '');
  const [docFeePayerUpiInput, setDocFeePayerUpiInput] = useState<string>(
    checklist.docFeePayerUpi || ''
  );
  const [paymentAppUsed, setPaymentAppUsed] = useState<string>(
    checklist.docFeePaymentApp || 'PhonePe'
  );
  const [receiptDataUrl, setReceiptDataUrl] = useState<string>(
    checklist.docFeeReceiptDataUrl || ''
  );
  const [receiptBusy, setReceiptBusy] = useState<boolean>(false);
  const [copiedUpiId, setCopiedUpiId] = useState<boolean>(false);
  const [qrSavedMsg, setQrSavedMsg] = useState<string | null>(null);
  const [docFeeError, setDocFeeError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    const syncCfg = () => setAppConfig(getAppConfig());
    window.addEventListener('vittriddhi_storage_update', syncCfg);
    void refreshAppAdminConfigFromCloudSafe().then((cfg) => {
      if (cfg) setAppConfig(cfg);
    });
    return () => window.removeEventListener('vittriddhi_storage_update', syncCfg);
  }, []);

  useEffect(() => {
    if (app.disbursalChecklist?.docFeeUtr) {
      setDocFeeUtrInput(app.disbursalChecklist.docFeeUtr);
    }
    if (app.disbursalChecklist?.docFeePayerUpi) {
      setDocFeePayerUpiInput(app.disbursalChecklist.docFeePayerUpi);
    }
    if (app.disbursalChecklist?.docFeePaymentApp) {
      setPaymentAppUsed(app.disbursalChecklist.docFeePaymentApp);
    }
    if (app.disbursalChecklist?.docFeeReceiptDataUrl) {
      setReceiptDataUrl(app.disbursalChecklist.docFeeReceiptDataUrl);
    }
  }, [
    app.id,
    app.disbursalChecklist?.docFeeUtr,
    app.disbursalChecklist?.docFeePayerUpi,
    app.disbursalChecklist?.docFeePaymentApp,
    app.disbursalChecklist?.docFeeReceiptDataUrl,
  ]);

  if (app.status === 'rejected') return null;

  const feeAmount = appConfig.documentationFeeAmount ?? 999;
  const feeTitle =
    appConfig.documentationFeeTitle ||
    'Documentation, Stamp Duty & Legal File Execution Fee';
  const companyUpiId = appConfig.companyUpiId || 'udaanfinance.corp@icici';
  const companyUpiName = appConfig.companyUpiName || 'Udaan Finance Private Limited';
  const companyBankLabel =
    appConfig.companyBankAccountLabel || 'ICICI Bank · Corporate Current A/C · BKC Mumbai';
  const baseFeeExclGst = Math.round(feeAmount / 1.18);
  const feeGstPart = Math.max(0, feeAmount - baseFeeExclGst);
  const upiPayUri = `upi://pay?pa=${encodeURIComponent(companyUpiId)}&pn=${encodeURIComponent(companyUpiName)}&am=${encodeURIComponent(String(feeAmount))}&cu=INR&tn=${encodeURIComponent(`DocFee-${app.id}`)}`;
  const qrCells = buildQrMatrixCells(
    `upi://pay?pa=${companyUpiId}&pn=${companyUpiName}&am=${feeAmount}&cu=INR`
  );

  const handleCopyCompanyUpi = () => {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(companyUpiId);
      setCopiedUpiId(true);
      setTimeout(() => setCopiedUpiId(false), 2000);
    }
  };

  const handleDownloadQrImage = () => {
    try {
      const link = document.createElement('a');
      if (appConfig.companyPaymentQrImage) {
        link.href = appConfig.companyPaymentQrImage;
        link.download = `Udaan-Payment-QR-${feeAmount}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setQrSavedMsg(
          t(
            'QR Saved ✓ Open PhonePe / GPay / Paytm -> Scan QR -> Select from Gallery.',
            'QR सेव हो गया ✓ अब PhonePe / GPay / Paytm में "Scan -> Gallery" से पेमेंट करें।'
          )
        );
        setTimeout(() => setQrSavedMsg(null), 5000);
        return;
      }

      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 560;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(companyUpiName.slice(0, 34), 240, 42);
      ctx.fillStyle = '#b45309';
      ctx.font = 'bold 18px monospace';
      ctx.fillText(`Pay ${formatINR(feeAmount)} · ${companyUpiId}`, 240, 74);

      const gridX = 75;
      const gridY = 98;
      const cellSize = Math.floor(330 / 9);
      qrCells.forEach((on, i) => {
        if (!on) return;
        const x = gridX + (i % 9) * cellSize;
        const y = gridY + Math.floor(i / 9) * cellSize;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(x + 2, y + 2, cellSize - 4, cellSize - 4);
      });

      ctx.fillStyle = '#475569';
      ctx.font = '14px sans-serif';
      ctx.fillText(`File ID: ${app.id} · Official Company QR`, 240, 495);
      link.href = canvas.toDataURL('image/png');
      link.download = `Udaan-Payment-QR-${feeAmount}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setQrSavedMsg(
        t(
          'QR Saved ✓ Open PhonePe / GPay / Paytm -> Scan QR -> Select from Gallery.',
          'QR सेव हो गया ✓ अब PhonePe / GPay / Paytm में "Scan -> Gallery" से पेमेंट करें।'
        )
      );
      setTimeout(() => setQrSavedMsg(null), 5000);
    } catch {
      setDocFeeError(t('Could not download QR image. Copy UPI ID to pay directly.', 'QR डाउनलोड नहीं हो सका। ऊपर से UPI ID कॉपी करके पेमेंट करें।'));
    }
  };

  const handleUploadPaymentScreenshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDocFeeError(null);
    setReceiptBusy(true);
    try {
      const res = await prepareDocumentPreviewDataUrl(file);
      if (!res.fileDataUrl) {
        setDocFeeError(
          res.skippedReason ||
            t(
              'Please select a payment screenshot photo from Gallery.',
              'कृपया Gallery से पेमेंट का स्क्रीनशॉट चुनें।'
            )
        );
        return;
      }
      setReceiptDataUrl(res.fileDataUrl);
    } catch {
      setDocFeeError(t('Unable to read screenshot. Please enter 12-digit UTR.', 'स्क्रीनशॉट लोड नहीं हो सका। कृपया 12-अंक का UTR नंबर डालें।'));
    } finally {
      setReceiptBusy(false);
    }
  };

  const handleSubmitDocFeeUtr = (e: React.FormEvent) => {
    e.preventDefault();
    setDocFeeError(null);
    const cleanUtrRaw = docFeeUtrInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleanUtrRaw.length < 8 && !receiptDataUrl) {
      setDocFeeError(
        t(
          'Please enter your 12-digit UPI UTR / Ref number OR upload your payment screenshot.',
          'कृपया पेमेंट करने के बाद 12-अंक का UTR नंबर डालें या पेमेंट स्क्रीनशॉट अपलोड करें।'
        )
      );
      return;
    }
    const cleanUtr =
      cleanUtrRaw.length >= 8
        ? cleanUtrRaw
        : `SCREENSHOT-${Date.now().toString().slice(-6)}`;
    setSubmitting(true);
    setTimeout(() => {
      const paidAt = new Date().toISOString();
      const nextChecklist: NonNullable<LoanApplication['disbursalChecklist']> = {
        ...checklist,
        docFeeAmount: feeAmount,
        docFeeStatus: 'Under Verification',
        docFeeUtr: cleanUtr,
        docFeePaymentApp: paymentAppUsed,
        ...(receiptDataUrl ? { docFeeReceiptDataUrl: receiptDataUrl } : {}),
        docFeePayerUpi: docFeePayerUpiInput.trim() || undefined,
        docFeePaidAt: paidAt,
      };
      const title = `₹${feeAmount} Documentation Fee Payment Submitted (${paymentAppUsed} · UTR: ${cleanUtr})`;
      const description = `Borrower submitted ₹${feeAmount} official Company QR payment via ${paymentAppUsed} (UTR: ${cleanUtr}${receiptDataUrl ? ' + Screenshot Attached' : ''}) for documentation & stamp execution. Forwarded to Accounts Desk for instant clearance.`;
      const newEvent = {
        id: `tl-${Date.now()}`,
        timestamp: paidAt,
        title,
        description,
        actor: 'Client Official QR Payment Desk',
        stage: app.status,
        isClientVisible: true,
      };
      const updated = updateApplication(app.id, {
        disbursalChecklist: nextChecklist,
        timeline: [newEvent, ...app.timeline],
      });
      if (updated) {
        onUpdated(updated);
        const docFeeNotif = buildNotificationForApplication(
          updated,
          `₹${feeAmount} Company QR Payment Received (${updated.id})`,
          `We have received your ₹${feeAmount} Documentation & Stamp Execution Fee UTR (${cleanUtr}) on ${companyUpiName} (${companyUpiId}). Accounts Desk verification is active for Loan A/C ${deriveLoanAccountId(updated)}.`,
          'Udaan Finance Accounts Desk'
        );
        addClientNotification(docFeeNotif);
        void sendTransactionalEmailApi({
          toEmail: updated.customer.email,
          toName: updated.customer.fullName,
          subject: docFeeNotif.emailSubject || `Payment UTR Submitted - ${updated.id}`,
          textBody: formatFormalEmailText(docFeeNotif, updated),
          htmlBody: buildPremiumBankingEmailHtml(docFeeNotif, updated),
          applicationId: updated.id,
        });
        onToast?.(title);
      }
      void emitFinTechWebhookEvent({
        eventType: 'documentation_fee.submitted',
        applicationId: app.id,
        partnerName: app.assignedPartner,
        status: app.status,
        summary: `Customer submitted ₹${feeAmount} QR payment UTR ${cleanUtr} (${paymentAppUsed})`,
        payload: { feeAmount, utr: cleanUtr, paymentApp: paymentAppUsed },
      });
      setSubmitting(false);
    }, 250);
  };

  return (
    <div
      id="company-doc-fee-payment-desk"
      className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${
        checklist.docFeeStatus === 'Verified Paid'
          ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700'
          : checklist.docFeeStatus === 'Under Verification'
          ? 'bg-amber-50/60 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700'
          : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-300 dark:bg-amber-400 text-slate-950 font-mono font-black text-xs flex items-center justify-center shrink-0 border border-amber-500/50">
            {stepNumberBadge}
          </div>
          <div>
            <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              {t(
                `Pay ₹${feeAmount} Documentation & Stamp Execution Fee`,
                `कंपनी के आधिकारिक QR पर ₹${feeAmount} डॉक्यूमेंटेशन फीस जमा करें`
              )}
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300">{feeTitle}</p>
          </div>
        </div>

        <span
          className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold self-start sm:self-auto shrink-0 ${
            checklist.docFeeStatus === 'Verified Paid'
              ? 'bg-emerald-600 text-white'
              : checklist.docFeeStatus === 'Under Verification'
              ? 'bg-amber-400 text-slate-950'
              : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'
          }`}
        >
          {checklist.docFeeStatus === 'Verified Paid'
            ? 'Verified Paid ✓'
            : checklist.docFeeStatus === 'Under Verification'
            ? 'UTR Submitted · Verification Active'
            : `Payable: ${formatINR(feeAmount)}`}
        </span>
      </div>

      {/* Clean Trust Explainer: Invoice, GST Breakdown, Refund Guarantee, Live Timeline & Legal/GRO */}
      <DocFeeTrustExplainerCard
        app={app}
        appConfig={appConfig}
        feeAmount={feeAmount}
        feeTitle={feeTitle}
        companyUpiName={companyUpiName}
        companyUpiId={companyUpiId}
        companyBankLabel={companyBankLabel}
        lang={t('en', 'hi') === 'hi' ? 'hi' : 'en'}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        {/* Official Company QR Plaque (Calm Ghee / Ivory Cream) */}
        <div className="lg:col-span-5 bg-gradient-to-br from-[#FBF8EE] via-[#F5EEE0] to-[#EDE3CC] dark:from-slate-950 dark:to-slate-900 text-[#1E242B] dark:text-white rounded-2xl p-4 border border-[#DFD2B5] dark:border-[#3A352A] space-y-3 shadow-2xs">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-[#7A5918] dark:text-[#D9BD7D] flex items-center gap-1.5">
              <QrCode className="w-3.5 h-3.5" />
              <span>OFFICIAL COMPANY QR</span>
            </span>
            <span className="font-mono font-extrabold text-[#1E242B] dark:text-white tabular-nums">
              {formatINR(feeAmount)}
            </span>
          </div>

          <div className="w-44 h-44 mx-auto bg-white rounded-2xl p-2.5 flex items-center justify-center border border-[#D9C9A3] overflow-hidden shadow-2xs">
            {appConfig.companyPaymentQrImage ? (
              <img
                src={appConfig.companyPaymentQrImage}
                alt={`${companyUpiName} Official Payment QR`}
                className="w-full h-full object-contain"
              />
            ) : (
              <svg viewBox="0 0 90 90" className="w-full h-full">
                <rect x="0" y="0" width="90" height="90" fill="#ffffff" />
                {qrCells.map((on, i) => {
                  if (!on) return null;
                  const x = (i % 9) * 10;
                  const y = Math.floor(i / 9) * 10;
                  return (
                    <rect
                      key={i}
                      x={x + 1}
                      y={y + 1}
                      width="8"
                      height="8"
                      rx="1.2"
                      fill="#0f172a"
                    />
                  );
                })}
              </svg>
            )}
          </div>

          <div className="text-center space-y-1 text-xs">
            <strong className="text-slate-950 dark:text-white block">{companyUpiName}</strong>
            <div className="flex items-center justify-center gap-1.5">
              <span className="font-mono text-amber-900 dark:text-amber-300 font-bold text-[11px]">
                {companyUpiId}
              </span>
              <button
                type="button"
                onClick={handleCopyCompanyUpi}
                className="px-2 py-0.5 rounded bg-amber-200/80 dark:bg-slate-800 hover:bg-amber-300 dark:hover:bg-slate-700 text-amber-950 dark:text-amber-300 text-[10px] font-bold inline-flex items-center gap-1"
              >
                {copiedUpiId ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedUpiId ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <span className="text-[10px] text-slate-600 dark:text-slate-400 block">
              {companyBankLabel}
            </span>
            <div className="pt-1.5 flex flex-wrap items-center justify-center gap-2">
              <a
                href={upiPayUri}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#235E45] hover:bg-[#1C4D38] text-white font-bold text-[11px] transition-colors shadow-2xs"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>{t(`Pay ${formatINR(feeAmount)} via UPI App`, `UPI ऐप से ₹${feeAmount} भरें`)}</span>
              </a>
              <button
                type="button"
                onClick={handleDownloadQrImage}
                className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-[#FAF6EC] dark:hover:bg-slate-700 border border-[#D9C9A3] dark:border-slate-600 text-[#3F3A30] dark:text-[#D9BD7D] font-bold text-[11px] transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t('Save QR for Gallery', 'QR डाउनलोड करें')}</span>
              </button>
            </div>
            {qrSavedMsg && (
              <p className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-100/90 dark:bg-emerald-950/60 rounded-lg px-2 py-1 mt-1">
                {qrSavedMsg}
              </p>
            )}
          </div>
        </div>

        {/* Right Column: Formal Fee Breakup & UTR Submission */}
        <div className="lg:col-span-7 space-y-3 text-xs">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 grid grid-cols-3 gap-2">
            <div>
              <span className="text-[10px] text-slate-400 dark:text-slate-500 block">
                Stamp &amp; Legal Doc
              </span>
              <strong className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                {formatINR(baseFeeExclGst)}
              </strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 dark:text-slate-500 block">GST (18%)</span>
              <strong className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                {formatINR(feeGstPart)}
              </strong>
            </div>
            <div>
              <span className="text-[10px] text-amber-800 dark:text-amber-400 font-bold block">
                Total Fee
              </span>
              <strong className="font-mono font-black text-slate-950 dark:text-amber-300 tabular-nums">
                {formatINR(feeAmount)}
              </strong>
            </div>
          </div>

          {checklist.docFeeStatus === 'Verified Paid' ? (
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 space-y-1">
              <strong className="text-emerald-800 dark:text-emerald-400 font-extrabold block">
                ✓ ₹{checklist.docFeeAmount || feeAmount} Documentation Fee Verified by Accounts Desk
              </strong>
              {checklist.docFeeUtr && (
                <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 block">
                  UTR Ref: {checklist.docFeeUtr}
                </span>
              )}
              {checklist.docFeeVerifiedAt && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  Verified on {formatDate(checklist.docFeeVerifiedAt)} ·{' '}
                  {standalonePreApproval
                    ? 'Your application dossier is prioritized for sanction.'
                    : 'Proceed to Steps 2–4 below.'}
                </span>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleSubmitDocFeeUtr}
              className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-3"
            >
              <div className="space-y-1">
                <strong className="text-slate-900 dark:text-white block">
                  {checklist.docFeeStatus === 'Under Verification'
                    ? t('Payment Submitted — Accounts Desk Verification Active ✓', 'पेमेंट जमा हो गया है — जांच जारी है ✓')
                    : t(
                        'Easy 2-Step Payment: 1) Pay on QR / UPI App · 2) Enter UTR or Screenshot',
                        'आसान पेमेंट: 1) QR पर ₹' + feeAmount + ' भरें · 2) UTR डालें या स्क्रीनशॉट अपलोड करें'
                      )}
                </strong>
                {checklist.docFeeAdminRemark && (
                  <p className="text-[11px] font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-2.5 py-1.5">
                    {t('Admin Message:', 'एडमिन संदेश:')} {checklist.docFeeAdminRemark}
                  </p>
                )}
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  {t(
                    'Same phone tip: Tap "Save QR for Gallery" -> Open PhonePe / GPay / Paytm -> Scan QR -> Choose from Gallery. Then enter 12-digit UTR (or upload payment screenshot).',
                    'एक ही फ़ोन से पेमेंट करने के लिए: "QR डाउनलोड करें" दबाएं -> PhonePe/GPay/Paytm में "Scan from Gallery" चुनकर पेमेंट करें -> फिर नीचे UTR डालें या स्क्रीनशॉट अपलोड करें।'
                  )}
                </span>
              </div>

              {/* Quick UPI App Selector */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mr-1">
                  {t('Paid via:', 'किस ऐप से भरा:')}
                </span>
                {['PhonePe', 'Google Pay', 'Paytm', 'BHIM / Bank'].map((appLabel) => (
                  <button
                    key={appLabel}
                    type="button"
                    onClick={() => setPaymentAppUsed(appLabel)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                      paymentAppUsed === appLabel
                        ? 'bg-amber-400 text-slate-950 border-amber-500'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {appLabel}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    {t('12-Digit UPI UTR / Ref Number', '12-अंक का UTR / Ref नंबर (या नीचे स्क्रीनशॉट)')}
                  </label>
                  <input
                    type="text"
                    value={docFeeUtrInput}
                    onChange={(e) => setDocFeeUtrInput(e.target.value.toUpperCase())}
                    placeholder="e.g. 631948201942"
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono text-sm font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    {t('Your UPI ID / Payer Name (Optional)', 'आपकी UPI ID / नाम (वैकल्पिक)')}
                  </label>
                  <input
                    type="text"
                    value={docFeePayerUpiInput}
                    onChange={(e) => setDocFeePayerUpiInput(e.target.value)}
                    placeholder="e.g. name@okicici"
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Payment Screenshot Upload (Makes Payment Proof Zero-Friction) */}
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-dashed border-amber-300 dark:border-amber-700/70 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {receiptDataUrl ? (
                    <img
                      src={receiptDataUrl}
                      alt="Payment Screenshot"
                      className="w-10 h-10 rounded-lg object-cover border border-emerald-400 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
                      <Upload className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <strong className="text-[11px] text-slate-900 dark:text-white block truncate">
                      {receiptDataUrl
                        ? t('Payment Screenshot Attached ✓', 'पेमेंट स्क्रीनशॉट जुड़ गया ✓')
                        : t('Upload Payment Screenshot (Optional / Easy)', 'पेमेंट का स्क्रीनशॉट अपलोड करें (आसान विकल्प)')}
                    </strong>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                      {t('UTR nahi mil rha to PhonePe/GPay screenshot daalein', 'UTR नंबर न मिले तो सीधे पेमेंट स्क्रीनशॉट चुनें')}
                    </span>
                  </div>
                </div>
                <label className="relative overflow-hidden min-h-[36px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-400 text-slate-900 dark:text-amber-300 text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                  {receiptBusy ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {receiptBusy
                      ? t('Wait...', 'रुकें...')
                      : receiptDataUrl
                      ? t('Change Photo', 'बदलें')
                      : t('Choose Screenshot', 'स्क्रीनशॉट चुनें')}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={receiptBusy}
                    onChange={handleUploadPaymentScreenshot}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </label>
              </div>

              {docFeeError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 font-semibold text-[11px]">
                  {docFeeError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || receiptBusy}
                className="w-full min-h-[44px] py-2.5 bg-[#8B6A2A] hover:bg-[#755720] dark:bg-[#C6A254] dark:hover:bg-[#B89344] text-white dark:text-slate-950 font-bold rounded-xl flex items-center justify-center gap-2 transition-colors shadow-2xs"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {submitting
                    ? t('Submitting Payment...', 'जमा हो रहा है...')
                    : checklist.docFeeStatus === 'Under Verification'
                    ? t(`Update ₹${feeAmount} Payment Proof (${checklist.docFeeUtr})`, `₹${feeAmount} पेमेंट अपडेट करें (${checklist.docFeeUtr})`)
                    : t(`Confirm ₹${feeAmount} Payment & Submit ✓`, `₹${feeAmount} पेमेंट सबमिट करें ✓`)}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== 2. POST-SANCTION ₹999 QR DOC FEE, KFS, BANK A/C & e-MANDATE FLOW ==================== */

interface PostSanctionDisbursalFlowProps {
  app: LoanApplication;
  onUpdated: (updated: LoanApplication) => void;
  onToast?: (msg: string) => void;
}

export const PostSanctionDisbursalFlow: React.FC<PostSanctionDisbursalFlowProps> = ({
  app,
  onUpdated,
  onToast,
}) => {
  const { t } = useLanguage();
  const checklist = app.disbursalChecklist || {
    pennyDropVerified: false,
    eMandateStatus: 'Not Started' as const,
  };

  const cms = getWebsiteConfig();
  const [appConfig, setAppConfig] = useState<AppAdminConfig>(() => getAppConfig());

  // Step 3: Target Disbursal Bank Account (where customer wants the loan credited)
  const [editingBank, setEditingBank] = useState<boolean>(!checklist.pennyDropVerified);
  const [acctNumberInput, setAcctNumberInput] = useState<string>(
    checklist.bankAccountLast4 ? `000000${checklist.bankAccountLast4}` : ''
  );
  const [confirmAcctInput, setConfirmAcctInput] = useState<string>(
    checklist.bankAccountLast4 ? `000000${checklist.bankAccountLast4}` : ''
  );
  const [ifscCode, setIfscCode] = useState<string>(checklist.ifscCode || '');
  const [bankNameInput, setBankNameInput] = useState<string>(
    checklist.disbursalBankName || app.financials.salaryCreditBank || ''
  );
  const [holderNameInput, setHolderNameInput] = useState<string>(
    checklist.accountHolderName || app.customer.fullName
  );
  const [bankError, setBankError] = useState<string | null>(null);

  // Step 4: NPCI e-Mandate (Safe PCI-DSS metadata only — NEVER full card number, expiry, or CVV)
  const [mandateMethod, setMandateMethod] = useState<
    'NetBanking' | 'Debit Card' | 'Aadhaar e-Sign' | 'UPI AutoPay'
  >(checklist.eMandateMethod || 'UPI AutoPay');
  const [mandateUpiId, setMandateUpiId] = useState<string>(checklist.eMandateUpiId || '');
  const [mandatePreferredApp, setMandatePreferredApp] = useState<
    'Paytm' | 'PhonePe' | 'Google Pay' | 'BHIM'
  >(checklist.eMandatePreferredApp || 'Paytm');
  const [mandateBankName, setMandateBankName] = useState<string>(
    checklist.eMandateBankName || checklist.disbursalBankName || app.financials.salaryCreditBank || ''
  );
  const [mandateCardNetwork, setMandateCardNetwork] = useState<'RuPay' | 'Visa' | 'Mastercard'>(
    checklist.eMandateCardNetwork || 'RuPay'
  );
  const [mandateCardLast4, setMandateCardLast4] = useState<string>(
    checklist.eMandateCardLast4 || ''
  );
  const [mandateAccountHolder, setMandateAccountHolder] = useState<string>(
    checklist.eMandateAccountHolder || checklist.accountHolderName || app.customer.fullName || ''
  );
  const [mandateAccountLast4, setMandateAccountLast4] = useState<string>(
    checklist.eMandateAccountLast4 || checklist.bankAccountLast4 || ''
  );
  const [mandateIfsc, setMandateIfsc] = useState<string>(
    checklist.eMandateIfsc || checklist.ifscCode || ''
  );
  const [mandateAadhaarMobile, setMandateAadhaarMobile] = useState<string>(
    app.customer.mobile ? app.customer.mobile.replace(/\D/g, '').slice(-10) : ''
  );
  const [mandateRefInput, setMandateRefInput] = useState<string>(checklist.eMandateRef || '');
  const [mandateConsent, setMandateConsent] = useState<boolean>(
    Boolean(checklist.eMandateConsentAccepted)
  );
  const [mandateError, setMandateError] = useState<string | null>(null);
  const [mandateProofBusy, setMandateProofBusy] = useState<boolean>(false);
  const [busyStep, setBusyStep] = useState<string | null>(null);

  // Step 2: Digital KFS & OTP e-Sign Modal state
  const [showEsignModal, setShowEsignModal] = useState<boolean>(false);
  const [kfsConsentChecked, setKfsConsentChecked] = useState<boolean>(false);
  const [generatedOtp, setGeneratedOtp] = useState<string | null>(null);
  const [enteredOtp, setEnteredOtp] = useState<string>('');
  const [eSignError, setESignError] = useState<string | null>(null);

  useEffect(() => {
    const syncCfg = () => setAppConfig(getAppConfig());
    window.addEventListener('vittriddhi_storage_update', syncCfg);
    void refreshAppAdminConfigFromCloudSafe().then((cfg) => {
      if (cfg) setAppConfig(cfg);
    });
    return () => window.removeEventListener('vittriddhi_storage_update', syncCfg);
  }, []);

  if (app.status !== 'approved') return null;

  const kfsSummary = computeKfsAndSchedule(app, cms);
  const feeAmount = appConfig.documentationFeeAmount ?? 999;

  const commitChecklist = (
    nextChecklist: NonNullable<LoanApplication['disbursalChecklist']>,
    title: string,
    description: string
  ) => {
    const newEvent = {
      id: `tl-${Date.now()}`,
      timestamp: new Date().toISOString(),
      title,
      description,
      actor: 'Client Self-Service Disbursal Desk',
      stage: app.status,
      isClientVisible: true,
    };
    const updated = updateApplication(app.id, {
      disbursalChecklist: nextChecklist,
      timeline: [newEvent, ...app.timeline],
    });
    if (updated) {
      onUpdated(updated);
      const docFeeSubmittedOrPaid =
        nextChecklist.docFeeStatus === 'Verified Paid' ||
        nextChecklist.docFeeStatus === 'Under Verification';
      if (
        docFeeSubmittedOrPaid &&
        nextChecklist.sanctionAcceptedAt &&
        nextChecklist.pennyDropVerified &&
        nextChecklist.eMandateStatus === 'Verified Active'
      ) {
        const allDoneNotif = buildNotificationForApplication(
          updated,
          `All 4 Disbursal Steps Completed (${updated.id}) · Ready for Treasury Release`,
          `₹${feeAmount} Documentation UTR (${nextChecklist.docFeeUtr || 'Logged'}), KFS OTP e-Sign, Target Bank Account (${nextChecklist.disbursalBankName || ''} ${nextChecklist.bankAccountNumberMasked || ''}), and NPCI e-Mandate (${nextChecklist.eMandateRef}) are complete for Loan A/C ${deriveLoanAccountId(updated)}. Admin Treasury notified for bank credit.`,
          'Udaan Finance Disbursal Automation'
        );
        addClientNotification(allDoneNotif);
        void sendTransactionalEmailApi({
          toEmail: updated.customer.email,
          toName: updated.customer.fullName,
          subject: allDoneNotif.emailSubject || `All 4 Disbursal Steps Completed - ${updated.id}`,
          textBody: formatFormalEmailText(allDoneNotif, updated),
          htmlBody: buildPremiumBankingEmailHtml(allDoneNotif, updated),
          applicationId: updated.id,
        });
      }
      onToast?.(title);
    }
  };

  const handleTriggerESignOtp = () => {
    const code = String(Math.floor(1000 + Math.random() * 8999));
    setGeneratedOtp(code);
    setEnteredOtp('');
    setESignError(null);
  };

  const handleVerifyOtpAndAcceptSanction = (e: React.FormEvent) => {
    e.preventDefault();
    setESignError(null);
    const showRbi = shouldShowRbi(cms);
    if (!kfsConsentChecked) {
      setESignError(
        showRbi
          ? 'Please check the consent box to confirm RBI KFS & Final Approval terms.'
          : 'Please check the consent box to confirm KFS & Final Approval terms.'
      );
      return;
    }
    if (!generatedOtp) {
      setESignError('Please click "Send e-Sign OTP" first to receive your 4-digit code.');
      return;
    }
    if (enteredOtp.trim() !== generatedOtp) {
      setESignError('Invalid 4-digit OTP. Please match the verification code shown above.');
      return;
    }

    const eSignRef = `ESIGN-UF-${Math.floor(100000 + Math.random() * 899999)}`;
    setBusyStep('sanction');
    setTimeout(() => {
      commitChecklist(
        {
          ...checklist,
          sanctionAcceptedAt: new Date().toISOString(),
          eSignVerified: true,
          eSignReference: eSignRef,
          eSignDeviceSummary: 'Verified OTP e-Sign (Mobile/Web)',
        },
        showRbi
          ? 'Final Approval & RBI KFS Digitally e-Signed via OTP'
          : 'Final Approval & KFS Digitally e-Signed via OTP',
        `Borrower ${app.customer.fullName} completed 4-digit OTP KFS acceptance (${eSignRef}) for ${formatINR(kfsSummary.principal)} @ ${kfsSummary.roi}% p.a.`
      );
      void emitFinTechWebhookEvent({
        eventType: 'sanction.kfs_esigned',
        applicationId: app.id,
        partnerName: app.assignedPartner,
        status: app.status,
        summary: `Borrower completed 4-digit OTP e-Sign (${eSignRef})`,
        payload: { eSignRef },
      });
      setBusyStep(null);
      setShowEsignModal(false);
    }, 350);
  };

  const handleIfscChange = (val: string) => {
    const upper = val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11);
    setIfscCode(upper);
    const detected = resolveBankFromIfsc(upper);
    if (detected) {
      setBankNameInput(detected);
    }
  };

  const handlePennyDrop = async (e: React.FormEvent) => {
    e.preventDefault();
    setBankError(null);
    const cleanAcct = acctNumberInput.replace(/\D/g, '');
    const cleanConfirm = confirmAcctInput.replace(/\D/g, '');
    const cleanIfsc = ifscCode.trim().toUpperCase();

    if (cleanAcct.length < 8) {
      setBankError('Please enter your complete Bank Account Number (minimum 8 digits).');
      return;
    }
    if (cleanAcct !== cleanConfirm) {
      setBankError('Account Number and Confirm Account Number do not match.');
      return;
    }
    if (cleanIfsc.length !== 11) {
      setBankError('Please enter a valid 11-character Bank IFSC code (e.g. HDFC0001024).');
      return;
    }

    setBusyStep('penny');
    try {
      const apiRes = await verifyBankPennyDropApi({
        applicationId: app.id,
        accountNumber: cleanAcct,
        ifscCode: cleanIfsc,
        bankName: bankNameInput.trim() || resolveBankFromIfsc(cleanIfsc) || app.financials.salaryCreditBank,
        accountHolderName: holderNameInput.trim() || app.customer.fullName,
      });
      const maskedFull =
        cleanAcct.length > 4
          ? `${'X'.repeat(Math.min(8, cleanAcct.length - 4))}${apiRes.bankAccountLast4}`
          : `XXXX${apiRes.bankAccountLast4}`;
      commitChecklist(
        {
          ...checklist,
          pennyDropVerified: true,
          disbursalBankName: apiRes.bankName,
          bankAccountNumberMasked: maskedFull,
          bankAccountLast4: apiRes.bankAccountLast4,
          ifscCode: apiRes.ifscCode,
          accountHolderName: apiRes.accountHolderName,
          bankVerifiedAt: apiRes.verifiedAt,
        },
        `Disbursal Bank Account Verified (${apiRes.bankName} ${maskedFull})`,
        `NPCI IMPS ₹1 penny-drop confirmed (${apiRes.pennyDropRef}) for ${apiRes.accountHolderName} · ${apiRes.bankName} (${maskedFull} · ${apiRes.ifscCode}). Loan will be credited here.`
      );
      setEditingBank(false);
    } catch (err) {
      setBankError(
        err instanceof Error ? err.message : 'Unable to verify Bank Account & IFSC. Please recheck.'
      );
    } finally {
      setBusyStep(null);
    }
  };

  const handleSetupEmandate = () => {
    setMandateError(null);

    if (mandateMethod === 'UPI AutoPay') {
      const cleanUpi = mandateUpiId.trim();
      if (!cleanUpi || !cleanUpi.includes('@') || cleanUpi.length < 5) {
        setMandateError(
          t('Please enter a valid UPI ID (e.g. name@paytm).', 'कृपया सही UPI ID दर्ज करें (जैसे name@paytm)।')
        );
        return;
      }
    } else if (mandateMethod === 'Debit Card') {
      const last4 = mandateCardLast4.replace(/\D/g, '');
      if (!mandateBankName.trim()) {
        setMandateError(t('Please enter your bank name.', 'कृपया अपने बैंक का नाम लिखें।'));
        return;
      }
      if (last4.length !== 4) {
        setMandateError(
          t(
            'Enter only the last 4 digits of your debit card (never full card/CVV).',
            'केवल डेबिट कार्ड के अंतिम 4 अंक दर्ज करें (पूरा कार्ड नंबर/CVV न डालें)।'
          )
        );
        return;
      }
      if (!mandateAccountHolder.trim()) {
        setMandateError(t('Please enter cardholder name.', 'कृपया कार्डधारक का नाम दर्ज करें।'));
        return;
      }
    } else if (mandateMethod === 'NetBanking') {
      if (!mandateBankName.trim() || !mandateAccountHolder.trim()) {
        setMandateError(
          t('Please enter bank name and account holder name.', 'कृपया बैंक और खाताधारक का नाम भरें।')
        );
        return;
      }
      if (mandateIfsc.trim() && mandateIfsc.trim().length < 8) {
        setMandateError(t('Please enter a valid IFSC code.', 'कृपया सही IFSC कोड दर्ज करें।'));
        return;
      }
    } else if (mandateMethod === 'Aadhaar e-Sign') {
      const mobDigits = mandateAadhaarMobile.replace(/\D/g, '');
      if (mobDigits.length < 10) {
        setMandateError(
          t(
            'Enter your 10-digit Aadhaar-linked mobile number.',
            'कृपया आधार से जुड़ा 10 अंकों का मोबाइल नंबर दर्ज करें।'
          )
        );
        return;
      }
    }

    if (!mandateConsent) {
      setMandateError(
        t('Please tick the authorization checkbox to proceed.', 'आगे बढ़ने के लिए सहमति बॉक्स टिक करें।')
      );
      return;
    }

    setBusyStep('emandate');
    const reqRef =
      mandateRefInput.trim().toUpperCase() ||
      `NACH-REQ-${Math.floor(100000 + Math.random() * 899999)}`;
    const nowIso = new Date().toISOString();

    setTimeout(() => {
      commitChecklist(
        {
          ...checklist,
          eMandateStatus: 'Pending Auth',
          eMandateMethod: mandateMethod,
          eMandateRef: reqRef,
          eMandateSubmittedAt: nowIso,
          eMandateConsentAccepted: true,
          ...(mandateMethod === 'UPI AutoPay'
            ? {
                eMandateUpiId: mandateUpiId.trim(),
                eMandatePreferredApp: mandatePreferredApp,
              }
            : {}),
          ...(mandateMethod === 'Debit Card'
            ? {
                eMandateBankName: mandateBankName.trim(),
                eMandateCardNetwork: mandateCardNetwork,
                eMandateCardLast4: mandateCardLast4.replace(/\D/g, '').slice(-4),
                eMandateAccountHolder: mandateAccountHolder.trim(),
              }
            : {}),
          ...(mandateMethod === 'NetBanking'
            ? {
                eMandateBankName: mandateBankName.trim(),
                eMandateAccountHolder: mandateAccountHolder.trim(),
                eMandateAccountLast4: mandateAccountLast4.replace(/\D/g, '').slice(-4) || undefined,
                eMandateIfsc: mandateIfsc.trim().toUpperCase() || undefined,
              }
            : {}),
          ...(mandateMethod === 'Aadhaar e-Sign'
            ? {
                eMandateAadhaarMobileLast4: mandateAadhaarMobile.replace(/\D/g, '').slice(-4),
              }
            : {}),
        },
        `e-Mandate Request Submitted (${reqRef})`,
        `Safe ${mandateMethod} mandate authorization details submitted for Accounts Desk verification.`
      );
      void emitFinTechWebhookEvent({
        eventType: 'mandate.npci_requested',
        applicationId: app.id,
        partnerName: app.assignedPartner,
        status: app.status,
        summary: `Client submitted safe ${mandateMethod} e-Mandate request (${reqRef})`,
        payload: { reqRef, mandateMethod },
      });
      setBusyStep(null);
    }, 300);
  };

  const mandateProofFiles = Array.isArray(checklist.eMandateProofFiles)
    ? checklist.eMandateProofFiles
    : [];
  const mandateProofStatus = checklist.eMandateProofStatus || 'Not Uploaded';
  const isMandateProofLocked = mandateProofStatus === 'Verified';

  const handleUploadMandateProofPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isMandateProofLocked) {
      e.target.value = '';
      return;
    }
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (picked.length === 0) return;

    const remaining = Math.max(0, 4 - mandateProofFiles.length);
    if (remaining <= 0) {
      setMandateError(
        t('Maximum 4 photos allowed. Remove one to upload another.', 'अधिकतम 4 फोटो ही अपलोड हो सकती हैं।')
      );
      return;
    }

    const toProcess = picked.slice(0, remaining);
    setMandateError(null);
    setMandateProofBusy(true);
    try {
      const added: NonNullable<LoanApplication['disbursalChecklist']>['eMandateProofFiles'] = [];
      for (const file of toProcess) {
        if (!file.type.startsWith('image/')) {
          setMandateError(
            t('Please upload image photos only (JPG / PNG / WebP).', 'कृपया केवल फोटो (JPG / PNG / WebP) ही चुनें।')
          );
          continue;
        }
        const res = await prepareDocumentPreviewDataUrl(file);
        if (res.fileDataUrl) {
          added.push({
            id: `mp-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
            fileName: file.name || `Mandate_Proof_${mandateProofFiles.length + added.length + 1}.jpg`,
            fileDataUrl: res.fileDataUrl,
            mimeType: file.type || 'image/jpeg',
            uploadedAt: new Date().toISOString(),
          });
        }
      }
      if (added.length > 0) {
        const nextFiles = [...mandateProofFiles, ...added].slice(0, 4);
        commitChecklist(
          {
            ...checklist,
            eMandateProofFiles: nextFiles,
            eMandateProofStatus: 'Pending Review',
            eMandateProofAdminRemark: undefined,
            eMandateMethod: checklist.eMandateMethod || mandateMethod,
          },
          `Mandate Proof Photos Uploaded (${nextFiles.length}/4)`,
          `Borrower uploaded ${added.length} supporting e-Mandate proof photo(s) for Accounts Desk review.`
        );
      }
    } catch {
      setMandateError(
        t('Unable to process selected photo(s). Please try smaller JPG/PNG images.', 'फोटो अपलोड नहीं हो सकी। कृपया छोटी JPG/PNG फोटो चुनें।')
      );
    } finally {
      setMandateProofBusy(false);
    }
  };

  const handleRemoveMandateProofPhoto = (photoId: string) => {
    if (isMandateProofLocked) return;
    const nextFiles = mandateProofFiles.filter((p) => p.id !== photoId);
    commitChecklist(
      {
        ...checklist,
        eMandateProofFiles: nextFiles,
        eMandateProofStatus: nextFiles.length > 0 ? 'Pending Review' : 'Not Uploaded',
      },
      'Mandate Proof Photo Removed',
      `Borrower updated supporting e-Mandate photos (${nextFiles.length}/4 remaining).`
    );
  };

  const isDocFeeEnabled = Boolean(
    (app.status === 'approved' || app.status === 'disbursed') &&
      (checklist.docFeeEnabledByAdmin === true ||
        checklist.docFeeStatus === 'Verified Paid' ||
        checklist.docFeeStatus === 'Under Verification')
  );
  const docFeeSubmittedOrPaid =
    checklist.docFeeStatus === 'Verified Paid' ||
    checklist.docFeeStatus === 'Under Verification';
  const allDone =
    (!isDocFeeEnabled || docFeeSubmittedOrPaid) &&
    Boolean(checklist.sanctionAcceptedAt) &&
    checklist.pennyDropVerified &&
    checklist.eMandateStatus === 'Verified Active';

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-amber-300 dark:border-amber-600/60 p-5 sm:p-6 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
        <div>
          <span className="text-[11px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-400 block">
            {t('Post-Approval Finalization & Disbursal Desk', 'लोन अप्रूवल के बाद फाइनल प्रक्रिया')}
          </span>
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
            {t(
              `Complete Formal Steps to Release ${formatINR(kfsSummary.netDisbursalAmount)} to Your Bank`,
              `${formatINR(kfsSummary.netDisbursalAmount)} अपने बैंक खाते में पाने के लिए ये स्टेप्स पूरे करें`
            )}
          </h3>
        </div>
        <span
          className={`px-3 py-1 rounded-lg text-xs font-extrabold self-start sm:self-auto shrink-0 ${
            allDone
              ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700'
              : 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700'
          }`}
        >
          {allDone
            ? t('All Steps Complete · Treasury Queued', 'सभी स्टेप्स पूरे · बैंक ट्रांसफर लाइन में')
            : isDocFeeEnabled
            ? t('4 Steps to Bank Release', 'बैंक क्रेडिट के 4 स्टेप्स')
            : t('3 Steps to Bank Release', 'बैंक क्रेडिट के 3 स्टेप्स')}
        </span>
      </div>

      {/* 1-SCREEN DISBURSAL READINESS SUMMARY */}
      <DisbursalReadinessBar
        app={app}
        appConfig={getAppConfig()}
        lang={t('en', 'hi') === 'hi' ? 'hi' : 'en'}
      />

      {/* STEP 01: ₹999 OFFICIAL COMPANY QR DOCUMENTATION FEE (Visible ONLY when Admin enables post-approval) */}
      {isDocFeeEnabled && (
        <CompanyDocFeePaymentCard
          app={app}
          onUpdated={onUpdated}
          onToast={onToast}
          stepNumberBadge="01"
        />
      )}

      {/* STEPS 02, 03, 04: FINAL APPROVAL, TARGET BANK ACCOUNT & NPCI e-MANDATE */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
        {/* Step 2: Final Approval & KFS e-Sign */}
        <div
          className={`p-4 rounded-xl border space-y-3 ${
            checklist.sanctionAcceptedAt
              ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700'
              : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-mono font-bold text-slate-500 dark:text-slate-400">STEP 02</span>
            {checklist.sanctionAcceptedAt ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            )}
          </div>
          <h4 className="font-extrabold text-slate-900 dark:text-white">
            {shouldShowRbi(cms)
              ? t('Final Approval & RBI KFS e-Sign', 'फाइनल अप्रूवल व RBI KFS OTP साइन')
              : t('Final Approval & KFS e-Sign', 'फाइनल अप्रूवल व KFS OTP साइन')}
          </h4>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            {t(
              'Confirm interest rate, EMI schedule, and final sanction terms digitally.',
              'ब्याज दर, EMI और फाइनल लोन शर्तों को OTP से डिजिटल रूप से स्वीकार करें।'
            )}
          </p>
          {checklist.sanctionAcceptedAt ? (
            <div className="space-y-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 font-mono">
              <div>Accepted · {formatDate(checklist.sanctionAcceptedAt)}</div>
              {checklist.eSignReference && (
                <div className="text-[10px] text-emerald-800 dark:text-emerald-300">
                  OTP e-Sign Ref: {checklist.eSignReference}
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              disabled={busyStep === 'sanction'}
              onClick={() => {
                setESignError(null);
                setShowEsignModal(true);
              }}
              className="w-full min-h-[44px] py-2 bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 border border-amber-500/60 text-slate-950 font-extrabold rounded-xl flex items-center justify-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{t('Review KFS & OTP e-Sign', 'KFS देखें और OTP e-Sign करें')}</span>
            </button>
          )}
        </div>

        {/* Step 3: Target Bank Account Details (Where Customer Wants the Loan Credited) */}
        <div
          className={`p-4 rounded-xl border space-y-2.5 ${
            checklist.pennyDropVerified && !editingBank
              ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700'
              : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-mono font-bold text-slate-500 dark:text-slate-400">STEP 03</span>
            {checklist.pennyDropVerified && !editingBank ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Landmark className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            )}
          </div>
          <h4 className="font-extrabold text-slate-900 dark:text-white">
            {t(
              'Bank Account for Loan Credit',
              'बैंक खाता जोड़ें (जिसमें लोन चाहिए)'
            )}
          </h4>

          {checklist.pennyDropVerified && !editingBank ? (
            <div className="space-y-1.5 text-[11px] text-emerald-900 dark:text-emerald-300">
              <p className="font-bold">
                {checklist.disbursalBankName || app.financials.salaryCreditBank} (
                {checklist.bankAccountNumberMasked || `**${checklist.bankAccountLast4}`})
              </p>
              <p className="font-mono">IFSC: {checklist.ifscCode}</p>
              <p className="font-mono text-[10px]">Holder: {checklist.accountHolderName}</p>
              <button
                type="button"
                onClick={() => setEditingBank(true)}
                className="mt-1 px-2.5 py-1 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-bold rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-950"
              >
                {t('Change Bank Account', 'बैंक खाता बदलें')}
              </button>
            </div>
          ) : (
            <form onSubmit={handlePennyDrop} className="space-y-2">
              <input
                type="text"
                inputMode="numeric"
                value={acctNumberInput}
                onChange={(e) => setAcctNumberInput(e.target.value.replace(/\D/g, '').slice(0, 18))}
                placeholder={t('Full Bank Account Number', 'पूरा बैंक खाता नंबर')}
                className="w-full min-h-[40px] px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono text-xs"
                required
              />
              <input
                type="text"
                inputMode="numeric"
                value={confirmAcctInput}
                onChange={(e) => setConfirmAcctInput(e.target.value.replace(/\D/g, '').slice(0, 18))}
                placeholder={t('Confirm Account Number', 'खाता नंबर दोबारा डालें')}
                className="w-full min-h-[40px] px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono text-xs"
                required
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={11}
                  value={ifscCode}
                  onChange={(e) => handleIfscChange(e.target.value)}
                  placeholder="IFSC (11-Char)"
                  className="min-h-[40px] px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono text-xs uppercase"
                  required
                />
                <input
                  type="text"
                  value={bankNameInput}
                  onChange={(e) => setBankNameInput(e.target.value)}
                  placeholder="Bank Name"
                  className="min-h-[40px] px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-xs"
                  required
                />
              </div>
              <input
                type="text"
                value={holderNameInput}
                onChange={(e) => setHolderNameInput(e.target.value)}
                placeholder="Account Holder Name"
                className="w-full min-h-[40px] px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-xs"
                required
              />
              {bankError && (
                <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 text-[11px] font-semibold">
                  {bankError}
                </div>
              )}
              <button
                type="submit"
                disabled={busyStep === 'penny'}
                className="w-full min-h-[42px] py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-xl"
              >
                {busyStep === 'penny'
                  ? 'Verifying Bank (₹1 IMPS)...'
                  : t('Save & Verify Bank A/C ✓', 'बैंक खाता सेव व सत्यापित करें')}
              </button>
            </form>
          )}
        </div>

        {/* Step 4: NPCI e-Mandate */}
        <div
          className={`p-4 rounded-xl border space-y-2.5 ${
            checklist.eMandateStatus === 'Verified Active'
              ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700'
              : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-mono font-bold text-slate-500 dark:text-slate-400">STEP 04</span>
            {checklist.eMandateStatus === 'Verified Active' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            )}
          </div>
          <h4 className="font-extrabold text-slate-900 dark:text-white">
            {t('NPCI NACH e-Mandate Setup', 'NPCI ऑटो-डेबिट (e-Mandate)')}
          </h4>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            {t(
              'Link automatic monthly EMI mandate for instant bank release.',
              'तुरंत बैंक ट्रांसफर के लिए आसान मासिक EMI ऑटो-डेबिट चालू करें।'
            )}
          </p>

          {checklist.eMandateStatus === 'Verified Active' ? (
            <div className="space-y-1 text-[11px] text-emerald-800 dark:text-emerald-300">
              <p className="font-bold">Status: Verified Active ({checklist.eMandateMethod})</p>
              <p className="font-mono">UMRN: {checklist.eMandateUmn || checklist.eMandateRef}</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {checklist.eMandateStatus === 'Pending Auth' && (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-[11px] text-amber-900 dark:text-amber-200 space-y-0.5">
                  <strong className="font-bold block">
                    {t('Submitted — Pending Desk Verification', 'अनुरोध भेजा गया — सत्यापन बाकी')}
                  </strong>
                  <span className="block">
                    {checklist.eMandateMethod}
                    {checklist.eMandateUpiId ? ` · ${checklist.eMandateUpiId}` : ''}
                    {checklist.eMandateCardLast4 ? ` · Card •••• ${checklist.eMandateCardLast4}` : ''}
                    {checklist.eMandateRef ? ` · Ref: ${checklist.eMandateRef}` : ''}
                  </span>
                </div>
              )}

              <select
                value={mandateMethod}
                onChange={(e) => {
                  setMandateMethod(e.target.value as any);
                  setMandateError(null);
                }}
                className="w-full min-h-[40px] p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-xs font-semibold"
              >
                <option value="UPI AutoPay">UPI AutoPay (Paytm / PhonePe / GPay)</option>
                <option value="Debit Card">ATM / Debit Card NACH (Safe Last-4)</option>
                <option value="NetBanking">NetBanking e-Mandate</option>
                <option value="Aadhaar e-Sign">Aadhaar e-Sign (Linked Mobile)</option>
              </select>

              {mandateMethod === 'UPI AutoPay' && (
                <div className="space-y-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px]">
                  <input
                    type="text"
                    value={mandateUpiId}
                    onChange={(e) => setMandateUpiId(e.target.value)}
                    placeholder="Enter UPI ID (e.g. name@paytm)"
                    className="w-full p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                  <select
                    value={mandatePreferredApp}
                    onChange={(e) => setMandatePreferredApp(e.target.value as any)}
                    className="w-full p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold"
                  >
                    <option value="Paytm">Preferred App: Paytm</option>
                    <option value="PhonePe">Preferred App: PhonePe</option>
                    <option value="Google Pay">Preferred App: Google Pay</option>
                    <option value="BHIM">Preferred App: BHIM</option>
                  </select>
                  <input
                    type="text"
                    value={mandateRefInput}
                    onChange={(e) => setMandateRefInput(e.target.value.toUpperCase())}
                    placeholder="Optional: Mandate / Ref No. after approval"
                    className="w-full p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {t(
                      'Note: Live automatic Paytm/UPI recurring debit requires a licensed gateway (Razorpay / Cashfree / Paytm Business). Submitting here shares your UPI handle safely with our desk to send your official mandate link.',
                      'नोट: असली ऑटो-डेबिट (UPI AutoPay) के लिए लाइसेंस प्राप्त गेटवे लिंक ज़रूरी है। यहाँ सबमिट करने से आपकी UPI ID सुरक्षित रूप से टीम को मिल जाती है।'
                    )}
                  </p>
                </div>
              )}

              {mandateMethod === 'Debit Card' && (
                <div className="space-y-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px]">
                  <input
                    type="text"
                    value={mandateBankName}
                    onChange={(e) => setMandateBankName(e.target.value)}
                    placeholder="Issuing Bank Name (e.g. SBI / HDFC)"
                    className="w-full p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={mandateCardNetwork}
                      onChange={(e) => setMandateCardNetwork(e.target.value as any)}
                      className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold"
                    >
                      <option value="RuPay">RuPay</option>
                      <option value="Visa">Visa</option>
                      <option value="Mastercard">Mastercard</option>
                    </select>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={mandateCardLast4}
                      onChange={(e) => setMandateCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="Last 4 digits"
                      className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                  <input
                    type="text"
                    value={mandateAccountHolder}
                    onChange={(e) => setMandateAccountHolder(e.target.value)}
                    placeholder="Cardholder Name (as on bank A/C)"
                    className="w-full p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                  <p className="text-[10px] text-emerald-800 dark:text-emerald-300 font-semibold leading-snug">
                    {t(
                      'Safe Mode: Full card number, expiry date & CVV are never collected or stored (PCI-DSS / RBI compliant). Complete real card auth only on your bank’s official e-NACH link.',
                      'सुरक्षित तरीका: सुरक्षा व RBI नियमों के अनुसार पूरा कार्ड नंबर, एक्सपायरी या CVV कभी नहीं माँगा या सेव किया जाता।'
                    )}
                  </p>
                </div>
              )}

              {mandateMethod === 'NetBanking' && (
                <div className="space-y-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px]">
                  <input
                    type="text"
                    value={mandateBankName}
                    onChange={(e) => setMandateBankName(e.target.value)}
                    placeholder="Bank Name (e.g. ICICI / Axis)"
                    className="w-full p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={mandateAccountHolder}
                    onChange={(e) => setMandateAccountHolder(e.target.value)}
                    placeholder="Account Holder Name"
                    className="w-full p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={mandateAccountLast4}
                      onChange={(e) => setMandateAccountLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="A/C Last 4 digits"
                      className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                    />
                    <input
                      type="text"
                      maxLength={11}
                      value={mandateIfsc}
                      onChange={(e) => setMandateIfsc(e.target.value.toUpperCase())}
                      placeholder="IFSC Code"
                      className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono uppercase"
                    />
                  </div>
                </div>
              )}

              {mandateMethod === 'Aadhaar e-Sign' && (
                <div className="space-y-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px]">
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={mandateAadhaarMobile}
                    onChange={(e) => setMandateAadhaarMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="10-digit Aadhaar-linked mobile"
                    className="w-full p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    {t(
                      'Only the last 4 digits of your linked mobile are shared to send your official Aadhaar e-NACH link.',
                      'केवल अंतिम 4 अंक सुरक्षित रूप से शेयर किए जाते हैं (पूरा आधार नंबर नहीं)।'
                    )}
                  </p>
                </div>
              )}

              <label className="flex items-start gap-2 text-[10.5px] text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mandateConsent}
                  onChange={(e) => setMandateConsent(e.target.checked)}
                  className="mt-0.5 shrink-0"
                />
                <span>
                  {t(
                    'I request the official bank/gateway e-Mandate authorization link for my EMI auto-debit.',
                    'मैं EMI ऑटो-डेबिट के लिए आधिकारिक बैंक/गेटवे e-Mandate लिंक का अनुरोध करता/करती हूँ।'
                  )}
                </span>
              </label>

              {mandateError && (
                <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                  {mandateError}
                </p>
              )}

              <button
                type="button"
                disabled={busyStep === 'emandate'}
                onClick={handleSetupEmandate}
                className="w-full min-h-[42px] py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded-xl"
              >
                {busyStep === 'emandate'
                  ? t('Submitting...', 'सबमिट हो रहा है...')
                  : t('Submit Mandate Request', 'e-Mandate अनुरोध भेजें')}
              </button>
            </div>
          )}

          {/* Supporting Mandate Proof Photos Upload (2–4 Photos, Locked once Admin verifies) */}
          <div className="pt-2.5 mt-2 border-t border-slate-200 dark:border-slate-700/80 space-y-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <strong className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                <span>{t('Mandate Proof Photos', 'e-Mandate प्रूफ फोटो')} ({mandateProofFiles.length}/4)</span>
              </strong>
              <span
                className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${
                  mandateProofStatus === 'Verified'
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                    : mandateProofStatus === 'Re-upload Requested'
                    ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                    : mandateProofStatus === 'Pending Review'
                    ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {mandateProofStatus === 'Verified'
                  ? t('Verified ✓ Locked', 'सत्यापित ✓ लॉक')
                  : mandateProofStatus === 'Re-upload Requested'
                  ? t('Re-upload Asked', 'दोबारा अपलोड करें')
                  : mandateProofStatus === 'Pending Review'
                  ? t('Pending Review', 'जांच में')
                  : t('Optional 2–4', '2–4 फोटो')}
              </span>
            </div>

            {mandateProofStatus === 'Re-upload Requested' && checklist.eMandateProofAdminRemark && (
              <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-[10.5px] font-semibold">
                {t('Admin Remark:', 'एडमिन नोट:')} {checklist.eMandateProofAdminRemark}
              </div>
            )}

            <p className="text-[10px] text-slate-600 dark:text-slate-300 leading-snug">
              {appConfig.mandateProofInstructions ||
                t(
                  'Upload 2–4 photos: UPI AutoPay screenshot, signed NACH form, cancelled cheque, or passbook photo.',
                  '2–4 फोटो अपलोड करें: UPI AutoPay स्क्रीनशॉट, साइन किया हुआ NACH फॉर्म, कैंसल्ड चेक, या पासबुक फोटो।'
                )}
            </p>
            <p className="text-[10px] text-amber-800 dark:text-amber-300 font-semibold leading-snug">
              {t(
                'Security Notice: Do NOT upload Debit/Credit Card front or back photos (no card number / CVV).',
                'सुरक्षा सूचना: डेबिट/क्रेडिट कार्ड के आगे-पीछे की फोटो कभी अपलोड न करें (कार्ड नंबर / CVV शेयर न करें)।'
              )}
            </p>

            {mandateProofFiles.length > 0 && (
              <div className="grid grid-cols-4 gap-1.5">
                {mandateProofFiles.map((pf) => (
                  <div
                    key={pf.id}
                    className="relative aspect-square rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800"
                  >
                    <img
                      src={pf.fileDataUrl}
                      alt={pf.fileName}
                      className="w-full h-full object-cover"
                    />
                    {!isMandateProofLocked && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMandateProofPhoto(pf.id)}
                        aria-label="Remove photo"
                        className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-slate-900/80 text-white flex items-center justify-center hover:bg-rose-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {isMandateProofLocked ? (
              <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-[10.5px] font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {t(
                    'Proofs verified & locked by Admin — re-upload disabled.',
                    'एडमिन ने फोटो वेरिफाई कर दी हैं — अब दोबारा अपलोड बंद है।'
                  )}
                </span>
              </div>
            ) : mandateProofFiles.length < 4 ? (
              <label className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-slate-800 dark:hover:bg-slate-700 border border-dashed border-amber-400 dark:border-amber-500/50 text-amber-900 dark:text-amber-300 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {mandateProofBusy
                    ? t('Uploading...', 'अपलोड हो रहा है...')
                    : t(
                        `Upload Photo(s) (${mandateProofFiles.length}/4)`,
                        `फोटो अपलोड करें (${mandateProofFiles.length}/4)`
                      )}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={mandateProofBusy}
                  onChange={handleUploadMandateProofPhotos}
                  className="hidden"
                />
              </label>
            ) : null}
          </div>
        </div>
      </div>

      {allDone && (
        <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 flex items-start gap-3 text-xs text-emerald-950 dark:text-emerald-100">
          <BadgeCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <strong className="font-extrabold block">
              {t(
                'All 4 Steps Complete — Treasury Release Initiated',
                'आपके सभी 4 स्टेप्स पूरे हो गए हैं — बैंक खाते में पैसा आने की प्रक्रिया शुरू हो गई है'
              )}
            </strong>
            <span className="text-emerald-800 dark:text-emerald-300 block leading-relaxed">
              {t(
                `Your net loan amount (${formatINR(kfsSummary.netDisbursalAmount)}) is queued for release to ${
                  checklist.disbursalBankName || app.financials.salaryCreditBank
                } (${checklist.bankAccountNumberMasked || `**${checklist.bankAccountLast4}`}). You will receive your Bank UTR confirmation right here in "My Loan".`,
                `आपका ${formatINR(kfsSummary.netDisbursalAmount)} लोन अमाउंट ${
                  checklist.disbursalBankName || app.financials.salaryCreditBank
                } (${checklist.bankAccountNumberMasked || `**${checklist.bankAccountLast4}`}) में भेजा जा रहा है। अब बिल्कुल परेशान होने की ज़रूरत नहीं है — जैसे ही फंड रिलीज़ होगा, यहीं "My Loan" में UTR नंबर दिख जाएगा।`
              )}
            </span>
          </div>
        </div>
      )}

      {/* DIGITAL SANCTION KFS & 4-DIGIT OTP E-SIGN MODAL */}
      {showEsignModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden my-4">
            <div className="bg-gradient-to-r from-[#FFFDF7] via-[#FFF6DC] to-[#FDE68A] dark:from-slate-950 dark:to-slate-900 text-slate-950 dark:text-white border-b border-amber-200 dark:border-slate-800 px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-5 h-5 text-amber-700 dark:text-amber-400" />
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-amber-900 dark:text-amber-300 block">
                    {shouldShowRbi(cms)
                      ? 'RBI KFS Consent & Final Approval e-Sign'
                      : 'KFS Consent & Final Approval e-Sign'}
                  </span>
                  <h4 className="text-sm font-extrabold text-slate-950 dark:text-white">
                    Sanction Agreement e-Sign ({app.id}) · {deriveLoanAccountId(app)}
                  </h4>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowEsignModal(false)}
                className="p-1.5 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white hover:bg-amber-200/60 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleVerifyOtpAndAcceptSanction} className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 space-y-2">
                <div className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">
                  Key Fact Statement (KFS) Verification Summary
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                  <div className="p-2 bg-white dark:bg-slate-900 rounded-lg border border-amber-100 dark:border-slate-700">
                    <span className="text-slate-400 dark:text-slate-500 block">Sanctioned Amount</span>
                    <strong className="font-mono text-sm text-emerald-700 dark:text-emerald-400">{formatINR(kfsSummary.principal)}</strong>
                  </div>
                  <div className="p-2 bg-white dark:bg-slate-900 rounded-lg border border-amber-100 dark:border-slate-700">
                    <span className="text-slate-400 dark:text-slate-500 block">ROI &amp; APR</span>
                    <strong className="font-mono text-slate-900 dark:text-white">{kfsSummary.roi.toFixed(2)}% (APR {kfsSummary.aprPercent}%)</strong>
                  </div>
                  <div className="p-2 bg-white dark:bg-slate-900 rounded-lg border border-amber-100 dark:border-slate-700">
                    <span className="text-slate-400 dark:text-slate-500 block">Monthly EMI</span>
                    <strong className="font-mono text-slate-900 dark:text-white">{formatINR(kfsSummary.monthlyEmi)} × {kfsSummary.tenureMonths}m</strong>
                  </div>
                  <div className="p-2 bg-white dark:bg-slate-900 rounded-lg border border-amber-100 dark:border-slate-700">
                    <span className="text-slate-400 dark:text-slate-500 block">First Interest / EMI Due</span>
                    <strong className="font-mono text-emerald-800 dark:text-emerald-400">{computeInterestScheduleMeta(app).firstEmiDueDate}</strong>
                  </div>
                </div>
                <p className="text-[11px] text-amber-900 dark:text-amber-300 font-medium">
                  Net Bank Credit: <strong className="font-mono">{formatINR(kfsSummary.netDisbursalAmount)}</strong>
                  {isZeroProcessingFeeActive(cms) ? ' · ₹0 Zero Processing Fee' : ''}
                  {shouldShowRbi(cms) ? ' · 3-Day RBI Cooling-Off Period active.' : ' · 3-Day Cooling-Off Period active.'}
                </p>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={kfsConsentChecked}
                  onChange={(e) => setKfsConsentChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-amber-400 shrink-0"
                />
                <span className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  I, <strong>{app.customer.fullName}</strong>, confirm receipt of the Official Sanction Letter &amp;{' '}
                  {shouldShowRbi(cms) ? 'RBI KFS' : 'Key Fact Statement (KFS)'} and authorize NACH setup with{' '}
                  <strong>
                    {shouldShowPartners(cms) && app.assignedPartner !== 'Unassigned'
                      ? app.assignedPartner
                      : cms.companyLegalName}
                  </strong>.
                </span>
              </label>

              {/* OTP Verification Section */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3 bg-white dark:bg-slate-800/70">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <strong className="text-slate-900 dark:text-white block">Mobile / Aadhaar OTP Verification</strong>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Registered Mobile: +91 XXXXXX{app.customer.mobile.slice(-4)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleTriggerESignOtp}
                    className="min-h-[38px] px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold rounded-lg shrink-0"
                  >
                    {generatedOtp ? 'Resend OTP' : 'Send e-Sign OTP'}
                  </button>
                </div>

                {generatedOtp && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-700 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-emerald-900 dark:text-emerald-300">
                      Verification OTP: <strong className="font-mono text-sm tracking-widest">{generatedOtp}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setEnteredOtp(generatedOtp)}
                      className="px-2.5 py-1 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-bold rounded-md hover:bg-emerald-100 dark:hover:bg-emerald-900"
                    >
                      Auto-Fill
                    </button>
                  </div>
                )}

                <div>
                  <label className="text-slate-600 dark:text-slate-300 font-semibold block mb-1">Enter 4-Digit e-Sign OTP</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={enteredOtp}
                    onChange={(e) => setEnteredOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="4-digit code"
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-mono text-base sm:text-sm font-bold tracking-[0.35em] text-center"
                  />
                </div>
              </div>

              {eSignError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 font-semibold">
                  {eSignError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowEsignModal(false)}
                  className="min-h-[44px] px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyStep === 'sanction'}
                  className="min-h-[44px] px-5 py-2 bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 border border-amber-500/60 text-slate-950 font-black rounded-xl flex items-center gap-1.5"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{busyStep === 'sanction' ? 'Signing Agreement...' : 'Verify OTP & Sign Agreement'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

/* ==================== 2. ACTIVE LOAN SERVICING VAULT (FOR DISBURSED LOANS) ==================== */

export const ActiveLoanServicingVault: React.FC<{
  app: LoanApplication;
  repayments?: LoanRepaymentRecord[];
  repaymentEnabled?: boolean;
  onOpenRepayModal?: (emiNo?: number) => void;
}> = ({ app, repayments = [], repaymentEnabled = false, onOpenRepayModal }) => {
  const { t } = useLanguage();
  const cms = getWebsiteConfig();
  const [prepayAmount, setPrepayAmount] = useState<number>(50000);
  const [emiFilter, setEmiFilter] = useState<'upcoming' | 'paid' | 'all'>('upcoming');
  const [dueReminderActive, setDueReminderActive] = useState<boolean>(true);

  if (app.status !== 'disbursed' || !app.sanctionDetails) return null;

  const kfs = computeKfsAndSchedule(app, cms);
  const principal = kfs.principal;
  const tenure = kfs.tenureMonths;
  const roi = kfs.roi;
  const baselinePaidEmis = Math.min(tenure, Math.min(3, Math.max(1, Math.floor(tenure / 6))));

  const repayByEmi = new Map<number, LoanRepaymentRecord>();
  const paidEmiSet = new Set<number>();
  for (let i = 1; i <= baselinePaidEmis; i += 1) {
    paidEmiSet.add(i);
  }
  repayments.forEach((rep) => {
    (rep.installmentNumbers || []).forEach((n) => {
      paidEmiSet.add(n);
      if (!repayByEmi.has(n)) {
        repayByEmi.set(n, rep);
      }
    });
  });

  const extraPartPrepaidInr = repayments
    .filter((r) => r.repaymentMode === 'part_prepayment')
    .reduce((sum, r) => sum + (Number(r.amountInr) || 0), 0);

  const disbDate = app.sanctionDetails.disbursementDate
    ? new Date(app.sanctionDetails.disbursementDate)
    : new Date();

  const basePaymentMode =
    app.disbursalChecklist?.eMandateStatus === 'Verified Active'
      ? `NPCI NACH (${app.disbursalChecklist.eMandateMethod || 'Auto-Debit'})`
      : `NACH Auto-Debit (${app.financials.salaryCreditBank})`;

  let foundNextUpcoming = false;
  const scheduleWithDates = kfs.fullSchedule.map((row, idx) => {
    const due = new Date(disbDate);
    due.setMonth(due.getMonth() + idx + 1);
    due.setDate(5);
    const dueDateLabel = due.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const isPaid = paidEmiSet.has(row.month);
    let emiStatus: 'Paid' | 'Upcoming Next' | 'Scheduled' = 'Scheduled';
    if (isPaid) {
      emiStatus = 'Paid';
    } else if (!foundNextUpcoming) {
      emiStatus = 'Upcoming Next';
      foundNextUpcoming = true;
    }
    const matchedRepay = repayByEmi.get(row.month);
    const receiptNo =
      matchedRepay?.utr ||
      `RCP-${app.id.replace(/[^A-Z0-9]/g, '').slice(-4)}-${String(row.month).padStart(2, '0')}`;
    const paymentMode = matchedRepay
      ? `${matchedRepay.gateway} ${matchedRepay.paymentMethod}`
      : basePaymentMode;
    return {
      ...row,
      dueDateLabel,
      emiStatus,
      receiptNo,
      paymentMode,
    };
  });

  const paidRows = scheduleWithDates.filter((r) => r.emiStatus === 'Paid');
  const paidEmis = paidRows.length;
  const remainingEmis = Math.max(0, tenure - paidEmis);
  const nextUpcomingRow = scheduleWithDates.find((r) => r.emiStatus === 'Upcoming Next');
  const principalPaidApprox =
    paidRows.reduce((s, r) => s + r.principalComponent, 0) + extraPartPrepaidInr;
  const outstanding = Math.max(
    0,
    (paidRows.length > 0 ? paidRows[paidRows.length - 1].closingBalance : principal) -
      extraPartPrepaidInr
  );
  const progressPct = Math.min(100, Math.round((principalPaidApprox / Math.max(1, principal)) * 100));

  const displayedEmiRows =
    emiFilter === 'paid'
      ? paidRows
      : emiFilter === 'upcoming'
      ? scheduleWithDates.filter((r) => r.emiStatus !== 'Paid').slice(0, 6)
      : scheduleWithDates.slice(0, 12);

  const safePrepay = Math.min(Math.max(5000, outstanding), Math.max(5000, prepayAmount));
  const estInterestSaved = Math.round(
    ((safePrepay * roi) / 100) * (Math.max(1, remainingEmis) / 24)
  );
  const emiSavedMonths = Math.max(
    1,
    Math.round(safePrepay / Math.max(1, app.sanctionDetails.monthlyEmi))
  );

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-emerald-400 dark:border-emerald-700 p-5 sm:p-6 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
        <div>
          <span className="text-[11px] font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-400 block">
            {t('Active Loan Servicing Vault', 'एक्टिव लोन सर्विसिंग वॉल्ट')}
          </span>
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
            Loan A/C <span className="font-mono">{deriveLoanAccountId(app)}</span> ·{' '}
            {app.assignedPartner}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => downloadStatementOfAccountHd(app, cms, paidEmis)}
          className="min-h-[42px] px-4 py-2 bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 border border-amber-500/60 text-slate-950 text-xs font-extrabold rounded-xl flex items-center gap-2 shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>{t('Statement of Account (SOA) PDF', 'स्टेटमेंट ऑफ अकाउंट (SOA) डाउनलोड')}</span>
        </button>
      </div>

      {/* Next EMI Due Reminder Strip */}
      {repaymentEnabled && nextUpcomingRow && (
        <div className="p-4 rounded-xl bg-gradient-to-r from-amber-50 to-emerald-50/50 dark:from-amber-950/35 dark:to-emerald-950/35 border border-amber-300 dark:border-amber-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-300 dark:bg-amber-400 text-slate-950 border border-amber-500/50 flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-900 dark:text-amber-300 block">
                Upcoming EMI #{nextUpcomingRow.month} Auto-Debit Reminder
              </span>
              <strong className="text-sm font-extrabold text-slate-900 dark:text-white block">
                {formatINR(nextUpcomingRow.emi)} due on {nextUpcomingRow.dueDateLabel}
              </strong>
              <span className="text-[11px] text-slate-600 dark:text-slate-300">
                Keep sufficient balance in <strong>{app.financials.salaryCreditBank}</strong> 24 hrs prior to avoid bounce charges.
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenRepayModal && (
              <button
                type="button"
                onClick={() => onOpenRepayModal(nextUpcomingRow.month)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs transition-colors shadow-2xs"
              >
                {t('Repay Now', 'अभी भरें')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setDueReminderActive((prev) => !prev)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl font-bold border text-xs shrink-0 transition-colors ${
                dueReminderActive
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              {dueReminderActive ? 'SMS & WhatsApp Alert On ✓' : 'Enable Due Reminder'}
            </button>
          </div>
        </div>
      )}

      {/* Metrics & Progress Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <span className="text-slate-400 dark:text-slate-500 block text-[10px]">Next EMI Due Date</span>
          <strong className="font-mono text-sm font-bold text-slate-900 dark:text-white">
            {nextUpcomingRow?.dueDateLabel || 'Settled'}
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <span className="text-slate-400 dark:text-slate-500 block text-[10px]">Auto-Debit Bank</span>
          <strong className="text-sm font-bold text-slate-900 dark:text-white truncate block">
            {app.financials.salaryCreditBank}
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800">
          <span className="text-emerald-700 dark:text-emerald-400 block text-[10px]">Principal Paid ({paidEmis}/{tenure} EMI)</span>
          <strong className="font-mono text-sm font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
            {formatINR(principalPaidApprox)}
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70">
          <span className="text-amber-800 dark:text-amber-300 block text-[10px]">Remaining Principal</span>
          <strong className="font-mono text-sm font-bold text-amber-950 dark:text-amber-200 tabular-nums">
            {formatINR(outstanding)}
          </strong>
        </div>
      </div>

      {repaymentEnabled && (
        <>
          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300">
              <span>Repayment Progress</span>
              <span className="font-mono">{progressPct}% Cleared</span>
            </div>
            <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full"
                style={{ width: `${Math.max(8, progressPct)}%` }}
              />
            </div>
          </div>

          {/* Monthly EMI Schedule & Downloadable Payment Receipts */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50/50 dark:bg-slate-950/50">
            <div className="px-4 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                  {t('Monthly EMI Schedule & Payment Receipts', 'मासिक EMI कैलेंडर और पेमेंट रसीद')}
                </h4>
              </div>
              <div className="flex items-center gap-1.5 text-[11px]">
                {[
                  { id: 'upcoming' as const, label: `Upcoming (${remainingEmis})` },
                  { id: 'paid' as const, label: `Paid Receipts (${paidEmis})` },
                  { id: 'all' as const, label: `First 12 Mo` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setEmiFilter(tab.id)}
                    className={`px-2.5 py-1.5 rounded-lg font-bold transition-colors ${
                      emiFilter === tab.id
                        ? 'bg-amber-400 text-slate-950 border border-amber-500/60'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2.5 px-3">EMI #</th>
                    <th className="py-2.5 px-3">Due Date</th>
                    <th className="py-2.5 px-3 text-right">EMI Amount</th>
                    <th className="py-2.5 px-3 text-right hidden sm:table-cell">Principal</th>
                    <th className="py-2.5 px-3 text-right hidden sm:table-cell">Interest</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
                  {displayedEmiRows.map((row) => (
                    <tr key={row.month} className="hover:bg-amber-50/30 dark:hover:bg-slate-800/60">
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-900 dark:text-white">
                        #{String(row.month).padStart(2, '0')}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {row.dueDateLabel}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatINR(row.emi)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-700 dark:text-emerald-400 tabular-nums hidden sm:table-cell">
                        {formatINR(row.principalComponent)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-700 dark:text-amber-400 tabular-nums hidden sm:table-cell">
                        {formatINR(row.interestComponent)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                            row.emiStatus === 'Paid'
                              ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                              : row.emiStatus === 'Upcoming Next'
                              ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {row.emiStatus === 'Paid' ? 'Paid ✓' : row.emiStatus}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {row.emiStatus === 'Paid' ? (
                          <button
                            type="button"
                            onClick={() =>
                              downloadEmiReceiptHd(app, cms, {
                                emiNumber: row.month,
                                dueDateLabel: row.dueDateLabel,
                                emiAmount: row.emi,
                                principalComponent: row.principalComponent,
                                interestComponent: row.interestComponent,
                                closingBalance: row.closingBalance,
                                receiptNo: row.receiptNo,
                                paymentMode: row.paymentMode,
                              })
                            }
                            className="px-2.5 py-1 bg-amber-400 hover:bg-amber-300 border border-amber-500/60 text-slate-950 rounded-lg text-[10px] font-bold inline-flex items-center gap-1"
                          >
                            <Receipt className="w-3 h-3" />
                            <span>Receipt</span>
                          </button>
                        ) : onOpenRepayModal ? (
                          <button
                            type="button"
                            onClick={() => onOpenRepayModal(row.month)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-bold inline-flex items-center gap-1"
                          >
                            <span>Pay Now</span>
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">Auto-NACH</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Interactive Foreclosure / Part-Payment Simulator */}
          <div className="p-4 rounded-xl bg-gradient-to-br from-[#FFFDF7] via-[#FFF8E1] to-[#FEF3C7] dark:from-slate-950 dark:to-slate-900 text-slate-950 dark:text-white border border-amber-300 dark:border-slate-800 space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-400 font-bold">
            <Calculator className="w-4 h-4" />
            <span>{t('Part-Payment / Foreclosure Savings Estimator', 'लोन जल्दी बंद / पार्ट-पेमेंट बचत कैलकुलेटर')}</span>
          </div>
          <span className="font-mono text-slate-700 dark:text-slate-300 font-semibold">ROI {roi}% p.a.</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
          <div>
            <label className="text-[11px] text-slate-700 dark:text-slate-400 font-medium block mb-1">
              Part-Payment Amount ({formatINR(safePrepay)})
            </label>
            <input
              type="range"
              min={10000}
              max={Math.max(20000, outstanding)}
              step={5000}
              value={safePrepay}
              onChange={(e) => setPrepayAmount(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>
          <div className="p-2.5 rounded-lg bg-white/85 dark:bg-slate-900 border border-amber-200 dark:border-slate-800">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Interest You Save</span>
            <strong className="font-mono text-base font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatINR(estInterestSaved)}
            </strong>
          </div>
          <div className="p-2.5 rounded-lg bg-white/85 dark:bg-slate-900 border border-amber-200 dark:border-slate-800">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Tenure Reduced By</span>
            <strong className="font-mono text-base font-black text-amber-900 dark:text-amber-400 tabular-nums">
              ~{emiSavedMonths} Months
            </strong>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
};

/* ==================== 3. VERIFIED CREDIT, BUREAU & 8-PARTNER FOIR MATRIX ==================== */

interface CreditFoirReadinessProps {
  income: number;
  existingEmis?: number;
  cibilScore?: number;
  showCibil?: boolean;
  panNumber?: string;
  salaryBank?: string;
  onApplyWithPartner?: (partnerName: LendingPartnerInfo['name']) => void;
}

export const CreditFoirReadinessCard: React.FC<CreditFoirReadinessProps> = ({
  income,
  existingEmis = 0,
  cibilScore = 710,
  showCibil = true,
  panNumber = '',
  salaryBank = 'Primary Salary / Savings Bank',
  onApplyWithPartner,
}) => {
  const { t } = useLanguage();
  const [showPartners, setShowPartners] = useState<boolean>(() => getShowLendingPartners());
  useEffect(() => {
    const sync = () => setShowPartners(getShowLendingPartners());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);
  const partners = getPartnersConfig().filter((p) => p.isActive !== false);
  const safeIncome = Math.max(15000, income);
  const foirPct = Math.min(95, Math.round((existingEmis / safeIncome) * 100));
  const maxSafeEmi = Math.round(safeIncome * (cibilScore >= 700 ? 0.58 : 0.48) - existingEmis);
  const maskedPan =
    panNumber.trim().length >= 6
      ? `${panNumber.trim().slice(0, 3)}***${panNumber.trim().slice(-3)}`
      : t('Not Linked', 'लिंक नहीं');

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400 block">
            {t('Verified Eligibility & Cashflow Posture', 'सत्यापित पात्रता और बैंक बैलेंस स्कोर')}
          </span>
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
            {showPartners
              ? t('Eligibility Readiness, FOIR & 8-Partner Pre-Match Matrix', 'पात्रता, FOIR और 8 बैंक प्री-मैच मैट्रिक्स')
              : t('Eligibility Readiness & FOIR Posture', 'पात्रता और FOIR विश्लेषण')}
          </h3>
        </div>

        {showCibil && (
          <span
            className={`px-3 py-1 rounded-lg text-xs font-extrabold border ${
              cibilScore >= 720
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700'
                : cibilScore >= 620
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                : 'bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-300 border-sky-200 dark:border-sky-700'
            }`}
          >
            CIBIL {cibilScore} · {cibilScore >= 720 ? 'Prime' : cibilScore >= 620 ? 'Standard' : '500+ Inclusion'}
          </span>
        )}
      </div>

      {/* 4 Verification Tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 dark:text-slate-500 text-[10px]">NSDL PAN</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <strong className="font-mono text-slate-900 dark:text-white block">{maskedPan}</strong>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 dark:text-slate-500 text-[10px]">Bank Cashflow</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <strong className="text-slate-900 dark:text-white truncate block">{salaryBank}</strong>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 dark:text-slate-500 text-[10px]">Current FOIR</span>
            <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          </div>
          <strong className="font-mono text-slate-900 dark:text-white block">{foirPct}% Used</strong>
        </div>

        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-emerald-700 dark:text-emerald-400 text-[10px]">Eligible EMI Cap</span>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <strong className="font-mono text-emerald-800 dark:text-emerald-300 block tabular-nums">
            {formatINR(Math.max(0, maxSafeEmi))}/mo
          </strong>
        </div>
      </div>

      {/* 8-Partner Eligibility Grid (Horizontal Slide on Mobile, Grid on Desktop) */}
      {showPartners && (
        <MobileSlideTrack
          itemCount={partners.length}
          breakpoint="sm"
          desktopClassName="sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-2.5"
          mobileGapClass="gap-2.5"
          label={t('Slide 8 Pre-Matched Partners', 'प्री-मैच बैंक स्लाइड करें')}
          compactHeader
        >
          {partners.map((p) => {
            const matched = !showCibil || cibilScore >= p.minCibil;
            return (
              <div
                key={p.id}
                onClick={() => matched && onApplyWithPartner?.(p.name)}
                className={`w-[74vw] max-w-[260px] snap-start shrink-0 sm:w-auto sm:max-w-none p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2 text-xs ${
                  matched
                    ? 'bg-white dark:bg-slate-800/80 border-emerald-200 dark:border-emerald-800/70 hover:border-amber-400 dark:hover:border-amber-500 cursor-pointer'
                    : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 opacity-75'
                }`}
              >
                <PartnerLogo partner={p.name} size="sm" variant="full" />
                <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-100 dark:border-slate-700">
                  <span className="font-mono text-slate-600 dark:text-slate-300">{p.interestRange.split('-')[0].trim()}+</span>
                  <span
                    className={`font-bold ${
                      matched ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {matched ? t('Pre-Matched ✓', 'प्री-मैच ✓') : `Min ${p.minCibil}`}
                  </span>
                </div>
              </div>
            );
          })}
        </MobileSlideTrack>
      )}
    </div>
  );
};

/* ==================== 4. VERIFIED RM DIGITAL ID + GRO GRIEVANCE TICKET DESK ==================== */

interface RmAndGrievanceProps {
  applicationId?: string;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
}

export const RmDigitalIdAndGrievanceDesk: React.FC<RmAndGrievanceProps> = ({
  applicationId = 'GENERAL-INQUIRY',
  clientName,
  clientPhone,
  clientEmail,
}) => {
  const { t } = useLanguage();
  const cms: WebsiteCmsConfig = getWebsiteConfig();
  const rm = cms.rmDirectory[0] || {
    code: 'UF-RM101',
    name: 'Shivam Singh Rajput',
    role: 'Relationship Manager · Loan Advisory',
    hub: 'Udaan Finance Credit Desk',
    languages: 'Hindi, English',
    specialization: 'Loan Advisory, Prime & 500+ CIBIL Approvals',
    verifiedSince: 'Jan 2023',
  };

  const [tickets, setTickets] = useState<GrievanceTicket[]>(() =>
    getGrievanceTickets(applicationId !== 'GENERAL-INQUIRY' ? applicationId : clientPhone)
  );
  const [category, setCategory] = useState<GrievanceTicket['category']>('Sanction / KFS Query');
  const [subject, setSubject] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      setTickets(
        getGrievanceTickets(applicationId !== 'GENERAL-INQUIRY' ? applicationId : clientPhone)
      );
    };
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, [applicationId, clientPhone]);

  const handleSubmitTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !description.trim()) return;
    const now = new Date().toISOString();
    const newTicket: GrievanceTicket = {
      id: `GRV-${Math.floor(1000 + Math.random() * 8999)}`,
      applicationId,
      clientName,
      clientPhone,
      clientEmail,
      category,
      subject: subject.trim(),
      description: description.trim(),
      status: 'Open',
      createdAt: now,
      updatedAt: now,
    };
    addGrievanceTicket(newTicket);
    setSubmittedId(newTicket.id);
    setSubject('');
    setDescription('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left 5 Cols: Verified RM Digital Employee ID Card */}
      <div className="lg:col-span-5 bg-gradient-to-br from-[#FFFDF7] via-[#FFF6DC] to-[#FDE68A] dark:from-slate-950 dark:to-slate-900 text-slate-950 dark:text-white rounded-2xl border-2 border-amber-300 dark:border-amber-400/40 p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-amber-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-400 text-xs font-black uppercase tracking-wider">
            <BadgeCheck className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <span>{t('Verified RM Digital ID', 'सत्यापित RM डिजिटल आईडी कार्ड')}</span>
          </div>
          <span className="font-mono text-[11px] bg-amber-400 text-slate-950 font-black px-2 py-0.5 rounded border border-amber-500/50">
            {rm.code}
          </span>
        </div>

        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950 font-black text-base flex items-center justify-center shrink-0">
            {rm.name
              .split(' ')
              .map((w) => w[0])
              .slice(0, 2)
              .join('')}
          </div>
          <div>
            <h4 className="text-sm font-extrabold text-slate-950 dark:text-white">{rm.name}</h4>
            <p className="text-xs text-amber-900 dark:text-amber-300 font-semibold">{rm.role}</p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              {rm.hub} · Since {rm.verifiedSince}
            </p>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-white/85 dark:bg-slate-900 border border-amber-200 dark:border-slate-800 text-[11px] space-y-1 text-slate-700 dark:text-slate-300">
          <div>
            <strong className="text-slate-950 dark:text-white">Desk Focus:</strong> {rm.specialization}
          </div>
          <div>
            <strong className="text-slate-950 dark:text-white">Direct Contact:</strong>{' '}
            <a href={`tel:${(cms.helplinePhone || '+918957664968').replace(/\s+/g, '')}`} className="font-mono font-bold underline">
              {cms.helplinePhone}
            </a>{' '}
            ·{' '}
            <a href={`mailto:${cms.supportEmail || 'creditdesk@udaanloan.in'}`} className="font-mono underline">
              {cms.supportEmail}
            </a>
          </div>
          <div>
            <strong className="text-slate-950 dark:text-white">Advisory &amp; GRO:</strong> {cms.groName} ({cms.groEmail})
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-white/90 dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700/60 flex items-center gap-3">
          <a
            href={cms.whatsappLink || 'https://wa.me/message/574JER75TNRRF1'}
            target="_blank"
            rel="noopener noreferrer"
            className="w-14 h-14 rounded-lg overflow-hidden bg-white p-0.5 border border-slate-200 dark:border-slate-700 shrink-0"
          >
            <img
              src={cms.whatsappQrImage || '/assets/aistudio/WhatsApp_Image_2026-12-02_at_9.18.33_AM_e62c3880.jpeg'}
              alt="Udaan Finance Credit Desk WhatsApp QR"
              className="w-full h-full object-cover rounded"
            />
          </a>
          <div className="min-w-0 space-y-1 text-[11px]">
            <strong className="text-slate-900 dark:text-white block">Udaan Finance Credit Desk (WhatsApp)</strong>
            <a
              href={cms.whatsappLink || 'https://wa.me/message/574JER75TNRRF1'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition-colors"
            >
              <span>Open WhatsApp Chat →</span>
            </a>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-emerald-900 dark:text-emerald-300 bg-emerald-50/90 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-500/30 p-2.5 rounded-xl">
          <Lock className="w-3.5 h-3.5 shrink-0 text-emerald-700 dark:text-emerald-300" />
          <span>Official Udaan Finance employee · Never authorized to request UPI/cash fee.</span>
        </div>
      </div>

      {/* Right 7 Cols: GRO Grievance Ticket Desk (48-Hr SLA Synced to Admin) */}
      <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs text-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400 block">
              {cms.groSla} · Grievance Redressal Officer Desk
            </span>
            <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              {t('Support & GRO Grievance Escalation Desk', 'सहायता और GRO शिकायत निवारण डेस्क')}
            </h4>
          </div>
          <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400">
            {tickets.length} {t('Tickets', 'टिकट')}
          </span>
        </div>

        {submittedId && (
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 rounded-xl font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              Ticket #{submittedId} logged with GRO Officer ({cms.groName}). Updates appear below live.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmitTicket} className="space-y-3 bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as any)}
              className="p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-semibold text-xs"
            >
              <option value="Sanction / KFS Query">Sanction / KFS Query</option>
              <option value="ROI / Charges Clarification">ROI / Charges Clarification</option>
              <option value="Disbursal Delay">Disbursal Delay</option>
              <option value="CIBIL / Bureau Update">CIBIL / Bureau Update</option>
              <option value="RM Conduct / Support">RM Conduct / Support</option>
            </select>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={t('Subject / Summary...', 'विषय लिखें...')}
              className="p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-xs"
              required
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('Describe your query for Senior GRO Officer...', 'अपना सवाल या शिकायत लिखें...')}
              className="flex-1 p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-xs"
              required
            />
            <button
              type="submit"
              className="min-h-[40px] px-4 py-2 bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 border border-amber-500/60 text-slate-950 font-bold rounded-lg flex items-center justify-center gap-1.5 shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{t('Submit to GRO', 'GRO को भेजें')}</span>
            </button>
          </div>
        </form>

        {/* Live Ticket Status List */}
        {tickets.length > 0 && (
          <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
            {tickets.map((tk) => (
              <div
                key={tk.id}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-slate-500 dark:text-slate-400">{tk.id}</span>
                    <span className="font-bold text-slate-900 dark:text-white">{tk.subject}</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                      tk.status === 'Resolved'
                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                        : tk.status === 'Under GRO Review'
                        ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300'
                        : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {tk.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">{tk.description}</p>
                {tk.adminReply && (
                  <div className="p-2 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg text-[11px] text-emerald-900 dark:text-emerald-200">
                    <strong>GRO Official Reply:</strong> {tk.adminReply}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
