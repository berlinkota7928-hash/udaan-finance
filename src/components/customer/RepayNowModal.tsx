import React, { useMemo, useState } from 'react';
import {
  LoanApplication,
  LoanRepaymentGateway,
  LoanRepaymentMethod,
  LoanRepaymentMode,
  LoanRepaymentRecord,
  WebsiteCmsConfig,
} from '../../types/loan';
import { formatDate, formatINR } from '../../utils/formatters';
import {
  computeKfsAndSchedule,
  deriveLoanAccountId,
  downloadOfficialPaymentReceiptPdf,
} from '../../utils/hdDocumentGenerator';
import {
  addClientNotification,
  buildNotificationForApplication,
  buildPremiumBankingEmailHtml,
  formatFormalEmailText,
  saveLoanRepayment,
} from '../../utils/storage';
import {
  repayInstallmentViaPgWebhookApi,
  sendTransactionalEmailApi,
} from '../../utils/webhookClient';
import { useLanguage } from '../../utils/i18n';
import {
  BadgeCheck,
  Banknote,
  Check,
  Copy,
  CreditCard,
  Download,
  Lock,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';

export interface RepayNowModalProps {
  app: LoanApplication;
  cms: WebsiteCmsConfig;
  paidInstallmentSet: Set<number>;
  initialInstallmentNumber?: number;
  onClose: () => void;
  onRepaymentCaptured: (repay: LoanRepaymentRecord) => void;
  onToast?: (msg: string) => void;
}

const GATEWAY_OPTIONS: {
  id: 'razorpay' | 'cashfree' | 'udaan-pg';
  label: string;
  tag: string;
  gatewayEnum: LoanRepaymentGateway;
}[] = [
  { id: 'razorpay', label: 'Razorpay PG', tag: 'Instant UPI / NetBanking', gatewayEnum: 'RAZORPAY' },
  { id: 'cashfree', label: 'Cashfree PG', tag: 'Zero-Fee UPI / NACH', gatewayEnum: 'CASHFREE' },
  { id: 'udaan-pg', label: 'Udaan UPI Desk', tag: 'Direct Signed Webhook', gatewayEnum: 'UDAAN-PG' },
];

const METHOD_OPTIONS: {
  id: LoanRepaymentMethod;
  labelEn: string;
  labelHi: string;
}[] = [
  { id: 'UPI Intent', labelEn: 'UPI App (GPay / PhonePe)', labelHi: 'UPI ऐप (GPay / PhonePe)' },
  { id: 'UPI ID / Collect', labelEn: 'UPI ID / Collect', labelHi: 'UPI आईडी से भुगतान' },
  { id: 'NetBanking', labelEn: 'NetBanking', labelHi: 'नेटबैंकिंग' },
  { id: 'Debit Card / eMandate', labelEn: 'Debit Card / eMandate', labelHi: 'डेबिट कार्ड / ऑटो-डेबिट' },
];

export const RepayNowModal: React.FC<RepayNowModalProps> = ({
  app,
  cms,
  paidInstallmentSet,
  initialInstallmentNumber,
  onClose,
  onRepaymentCaptured,
  onToast,
}) => {
  const { t } = useLanguage();
  const kfs = useMemo(() => computeKfsAndSchedule(app, cms), [app, cms]);
  const loanAccountId = useMemo(() => deriveLoanAccountId(app), [app]);

  const unpaidRows = useMemo(
    () => kfs.fullSchedule.filter((r) => !paidInstallmentSet.has(r.month)),
    [kfs.fullSchedule, paidInstallmentSet]
  );
  const selectableRows = unpaidRows.length > 0 ? unpaidRows : kfs.fullSchedule;

  const defaultRow = useMemo(() => {
    if (initialInstallmentNumber) {
      const found = selectableRows.find((r) => r.month === initialInstallmentNumber);
      if (found) return found;
    }
    return selectableRows[0];
  }, [initialInstallmentNumber, selectableRows]);

  const [mode, setMode] = useState<LoanRepaymentMode>('single_emi');
  const [selectedEmiNo, setSelectedEmiNo] = useState<number>(defaultRow?.month || 1);
  const [bundleCount, setBundleCount] = useState<number>(Math.min(2, Math.max(1, selectableRows.length)));
  const [customAmountStr, setCustomAmountStr] = useState<string>(String(kfs.monthlyEmi || 5000));
  const [gateway, setGateway] = useState<'razorpay' | 'cashfree' | 'udaan-pg'>('razorpay');
  const [paymentMethod, setPaymentMethod] = useState<LoanRepaymentMethod>('UPI Intent');
  const [payerUpi, setPayerUpi] = useState<string>(app.disbursalChecklist?.docFeePayerUpi || '');
  const [customUtr, setCustomUtr] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [capturedRecord, setCapturedRecord] = useState<{
    repay: LoanRepaymentRecord;
    eventType: string;
    signatureHeader: string;
  } | null>(null);
  const [copiedUtr, setCopiedUtr] = useState<boolean>(false);

  const selectedSingleRow =
    selectableRows.find((r) => r.month === selectedEmiNo) || selectableRows[0];

  const bundleRows = useMemo(
    () => selectableRows.slice(0, Math.max(1, Math.min(bundleCount, selectableRows.length))),
    [selectableRows, bundleCount]
  );

  const computedDetails = useMemo(() => {
    if (mode === 'single_emi' && selectedSingleRow) {
      return {
        amountInr: Math.round(selectedSingleRow.emi),
        principalPart: Math.round(selectedSingleRow.principalComponent),
        interestPart: Math.round(selectedSingleRow.interestComponent),
        installmentNumbers: [selectedSingleRow.month],
        closingBalanceAfter: Math.round(selectedSingleRow.closingBalance),
      };
    }
    if (mode === 'multi_emi' && bundleRows.length > 0) {
      return {
        amountInr: Math.round(bundleRows.reduce((s, r) => s + r.emi, 0)),
        principalPart: Math.round(bundleRows.reduce((s, r) => s + r.principalComponent, 0)),
        interestPart: Math.round(bundleRows.reduce((s, r) => s + r.interestComponent, 0)),
        installmentNumbers: bundleRows.map((r) => r.month),
        closingBalanceAfter: Math.round(bundleRows[bundleRows.length - 1].closingBalance),
      };
    }
    const parsedCustom = Math.round(Number(customAmountStr.replace(/[^0-9]/g, '')) || 0);
    return {
      amountInr: parsedCustom,
      principalPart: parsedCustom,
      interestPart: 0,
      installmentNumbers: [] as number[],
      closingBalanceAfter: Math.max(
        0,
        Math.round((selectedSingleRow?.closingBalance || kfs.principal) - parsedCustom)
      ),
    };
  }, [mode, selectedSingleRow, bundleRows, customAmountStr, kfs.principal]);

  const handleCopyUtr = (utr: string) => {
    if (navigator.clipboard && utr) {
      void navigator.clipboard.writeText(utr);
      setCopiedUtr(true);
      setTimeout(() => setCopiedUtr(false), 2000);
    }
  };

  const handleSubmitRepayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!Number.isFinite(computedDetails.amountInr) || computedDetails.amountInr < 100) {
      setErrorMsg(t('Minimum repayment installment amount is ₹100.', 'न्यूनतम किस्त भुगतान राशि ₹100 है।'));
      return;
    }
    if (computedDetails.amountInr > 10000000) {
      setErrorMsg(t('Maximum single transaction limit is ₹1,00,00,000.', 'एक बार में अधिकतम भुगतान सीमा ₹1,00,00,000 है।'));
      return;
    }
    if (paymentMethod === 'UPI ID / Collect' && payerUpi.trim() && !payerUpi.includes('@')) {
      setErrorMsg(t('Please enter a valid UPI ID (e.g. name@okicici).', 'कृपया सही UPI ID दर्ज करें (जैसे name@okicici)।'));
      return;
    }

    setSubmitting(true);
    try {
      const apiRes = await repayInstallmentViaPgWebhookApi({
        applicationId: app.id,
        loanAccountId,
        amountInr: computedDetails.amountInr,
        gateway,
        paymentMethod,
        repaymentMode: mode,
        ...(computedDetails.installmentNumbers.length > 0
          ? { installmentNumbers: computedDetails.installmentNumbers }
          : {}),
        ...(payerUpi.trim() ? { payerUpi: payerUpi.trim() } : {}),
        ...(customUtr.trim() ? { utr: customUtr.trim().toUpperCase() } : {}),
      });

      const gwUpper = (apiRes.payment.gateway || gateway.toUpperCase()) as LoanRepaymentGateway;
      const normalizedGateway: LoanRepaymentGateway =
        gwUpper === 'CASHFREE' || gwUpper === 'UDAAN-PG' ? gwUpper : 'RAZORPAY';

      const repayRecord: LoanRepaymentRecord = {
        id: apiRes.payment.id,
        applicationId: app.id,
        ownerUid: app.ownerUid,
        loanAccountId,
        amountInr: apiRes.payment.amountInr,
        repaymentMode: mode,
        paymentMethod,
        gateway: normalizedGateway,
        paymentId: apiRes.payment.paymentId,
        utr: apiRes.payment.utr,
        signatureVerified: Boolean(apiRes.payment.signatureVerified),
        status: 'Captured',
        ...(computedDetails.installmentNumbers.length > 0
          ? { installmentNumbers: computedDetails.installmentNumbers }
          : {}),
        ...(payerUpi.trim() ? { payerUpi: payerUpi.trim() } : {}),
        webhookEventId: apiRes.payment.webhookEventId || apiRes.payment.id,
        notes:
          computedDetails.installmentNumbers.length > 0
            ? `EMI #${computedDetails.installmentNumbers.join(', #')} via ${normalizedGateway} (${paymentMethod})`
            : `Part-Prepayment via ${normalizedGateway} (${paymentMethod})`,
        paidAt: apiRes.payment.verifiedAt,
      };

      saveLoanRepayment(repayRecord);

      const notif = buildNotificationForApplication(
        app,
        `Repayment Captured: ${formatINR(repayRecord.amountInr)} (${loanAccountId})`,
        `${normalizedGateway} webhook verified your ${repayRecord.notes || 'installment payment'} (Payment ID: ${repayRecord.paymentId} · UTR: ${repayRecord.utr}). Receipt is archived in My Loan Vault.`,
        'Udaan Finance Repayment Desk'
      );
      addClientNotification(notif);

      if (app.customer.email && app.customer.email.includes('@')) {
        void sendTransactionalEmailApi({
          toEmail: app.customer.email,
          toName: app.customer.fullName,
          subject: notif.emailSubject || `Repayment Receipt ${repayRecord.utr} - ${loanAccountId}`,
          textBody: formatFormalEmailText(notif, app),
          htmlBody: buildPremiumBankingEmailHtml(notif, app),
          applicationId: app.id,
        });
      }

      onRepaymentCaptured(repayRecord);
      onToast?.(
        t(
          `Repayment of ${formatINR(repayRecord.amountInr)} verified via ${normalizedGateway} (UTR: ${repayRecord.utr})`,
          `${formatINR(repayRecord.amountInr)} की किस्त ${normalizedGateway} द्वारा सत्यापित हुई (UTR: ${repayRecord.utr})`
        )
      );

      setCapturedRecord({
        repay: repayRecord,
        eventType: apiRes.eventType,
        signatureHeader: apiRes.signatureHeader,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('Unable to process repayment webhook right now.', 'अभी भुगतान प्रोसेस नहीं हो सका। कृपया पुनः प्रयास करें।')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadReceipt = () => {
    if (!capturedRecord) return;
    downloadOfficialPaymentReceiptPdf(app, cms, capturedRecord.repay);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="repay-now-modal-title"
    >
      <div className="bg-white dark:bg-slate-900 w-full max-w-xl rounded-3xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden my-4">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#07142B] via-[#0B1E3D] to-[#10264C] text-white px-5 py-4 flex items-center justify-between gap-3 border-b border-amber-400/30">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-bold text-amber-300 uppercase tracking-wider">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{t('Quick Repayment Gateway Desk', 'तुरंत किस्त भुगतान (PG वेरिफाइड)')}</span>
            </div>
            <h3 id="repay-now-modal-title" className="text-base sm:text-lg font-black text-white truncate mt-0.5">
              {capturedRecord
                ? t('Repayment Captured & Verified ✓', 'भुगतान सफल और सत्यापित ✓')
                : t(`Repay Loan A/C ${loanAccountId}`, `लोन खाता ${loanAccountId} किस्त भरें`)}
            </h3>
            <p className="text-[11px] text-slate-300 truncate">
              {app.assignedPartner} · {t('Monthly EMI:', 'मासिक किस्त:')} {formatINR(kfs.monthlyEmi)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close modal', 'बंद करें')}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {capturedRecord ? (
          /* ==================== SUCCESS RECEIPT VIEW ==================== */
          <div className="p-5 sm:p-6 space-y-4">
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 p-4 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <BadgeCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm font-black text-emerald-950 dark:text-emerald-200">
                    {formatINR(capturedRecord.repay.amountInr)} {t('Captured Successfully', 'भुगतान सफल रहा')}
                  </strong>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold">
                    HMAC-SHA256 Verified ✓
                  </span>
                </div>
                <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                  {capturedRecord.repay.notes} · {formatDate(capturedRecord.repay.paidAt)}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Gateway &amp; Webhook</span>
                <strong className="font-mono text-slate-900 dark:text-white">
                  {capturedRecord.repay.gateway} · {capturedRecord.eventType}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">PG Payment ID</span>
                <strong className="font-mono text-slate-900 dark:text-white">
                  {capturedRecord.repay.paymentId}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">UTR / Bank Reference</span>
                <div className="flex items-center gap-1.5">
                  <strong className="font-mono font-black text-emerald-700 dark:text-emerald-400">
                    {capturedRecord.repay.utr}
                  </strong>
                  <button
                    type="button"
                    onClick={() => handleCopyUtr(capturedRecord.repay.utr)}
                    className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                  >
                    {copiedUtr ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedUtr ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Payment Mode</span>
                <strong className="text-slate-900 dark:text-white">
                  {capturedRecord.repay.paymentMethod}
                  {capturedRecord.repay.payerUpi ? ` (${capturedRecord.repay.payerUpi})` : ''}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Webhook Signature Header</span>
                <strong className="font-mono text-amber-800 dark:text-amber-300">
                  {capturedRecord.signatureHeader} Verified
                </strong>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleDownloadReceipt}
                className="min-h-[44px] px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-xl inline-flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>{t('Download Official Receipt PDF', 'आधिकारिक रसीद PDF डाउनलोड')}</span>
              </button>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setCapturedRecord(null)}
                  className="min-h-[44px] px-3.5 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {t('Pay Another', 'एक और भुगतान')}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-5 py-2 bg-[#07142B] dark:bg-emerald-600 text-white font-black text-xs rounded-xl hover:opacity-95"
                >
                  {t('Done', 'पूरा हुआ')}
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* ==================== PAYMENT FORM VIEW ==================== */
          <form onSubmit={handleSubmitRepayment} className="p-5 sm:p-6 space-y-4">
            {/* Step 1: Select Installment Mode */}
            <div className="space-y-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                {t('1. Choose Installment Option', '1. भुगतान विकल्प चुनें')}
              </span>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {[
                  {
                    id: 'single_emi' as const,
                    title: t('Next 1 EMI', 'अगली 1 EMI'),
                    sub: formatINR(selectedSingleRow?.emi || kfs.monthlyEmi),
                  },
                  {
                    id: 'multi_emi' as const,
                    title: t('Quick Bundle', 'एक साथ EMI'),
                    sub: `${Math.min(bundleCount, selectableRows.length)}x EMI`,
                  },
                  {
                    id: 'part_prepayment' as const,
                    title: t('Custom / Part-Pay', 'अन्य / पार्ट-पे'),
                    sub: t('Flexible ₹', 'मनचाही राशि'),
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    className={`p-3 rounded-2xl border text-left transition-colors ${
                      mode === opt.id
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 ring-1 ring-amber-400'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <strong className="block font-extrabold text-slate-900 dark:text-white truncate">
                      {opt.title}
                    </strong>
                    <span className="font-mono text-[11px] text-amber-800 dark:text-amber-300 font-bold block mt-0.5">
                      {opt.sub}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Mode-Specific Controls */}
            {mode === 'single_emi' && (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 space-y-2.5 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="font-bold text-slate-700 dark:text-slate-200">
                    {t('Installment #', 'किस्त संख्या चुनें')}
                  </label>
                  <select
                    value={selectedEmiNo}
                    onChange={(e) => setSelectedEmiNo(Number(e.target.value))}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white"
                  >
                    {selectableRows.slice(0, 12).map((row) => (
                      <option key={row.month} value={row.month}>
                        EMI #{row.month} · {formatINR(row.emi)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-200 dark:border-slate-700 font-mono">
                  <div>
                    <span className="text-[10px] text-slate-500 block">Principal</span>
                    <strong className="text-slate-900 dark:text-white">
                      {formatINR(computedDetails.principalPart)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Interest</span>
                    <strong className="text-slate-900 dark:text-white">
                      {formatINR(computedDetails.interestPart)}
                    </strong>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-500 block">Payable</span>
                    <strong className="text-emerald-700 dark:text-emerald-400 font-black">
                      {formatINR(computedDetails.amountInr)}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            {mode === 'multi_emi' && (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    {t('Number of Upcoming EMIs', 'कितनी किस्तें भरनी हैं?')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[2, 3, 4].map((cnt) => {
                      const disabled = selectableRows.length < cnt;
                      return (
                        <button
                          key={cnt}
                          type="button"
                          disabled={disabled}
                          onClick={() => setBundleCount(cnt)}
                          className={`px-3 py-1 rounded-lg font-mono font-bold border ${
                            bundleCount === cnt
                              ? 'bg-amber-400 text-slate-950 border-amber-500'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 disabled:opacity-40'
                          }`}
                        >
                          {cnt}x
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-200 dark:border-slate-700">
                  <span>
                    {t('Covers EMIs:', 'शामिल किस्तें:')}{' '}
                    <strong className="font-mono">
                      #{computedDetails.installmentNumbers.join(', #')}
                    </strong>
                  </span>
                  <strong className="font-mono text-sm text-emerald-700 dark:text-emerald-400">
                    {formatINR(computedDetails.amountInr)}
                  </strong>
                </div>
              </div>
            )}

            {mode === 'part_prepayment' && (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 space-y-2.5 text-xs">
                <label className="font-bold text-slate-700 dark:text-slate-200 block">
                  {t('Enter Custom Installment / Part-Payment (₹)', 'किस्त या पार्ट-पेमेंट राशि दर्ज करें (₹)')}
                </label>
                <input
                  type="number"
                  min={100}
                  max={10000000}
                  value={customAmountStr}
                  onChange={(e) => setCustomAmountStr(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-base font-black text-slate-900 dark:text-white"
                  required
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { label: '1x EMI', val: kfs.monthlyEmi },
                    { label: '2x EMI', val: kfs.monthlyEmi * 2 },
                    { label: '+₹5,000', val: computedDetails.amountInr + 5000 },
                    { label: '+₹10,000', val: computedDetails.amountInr + 10000 },
                  ].map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setCustomAmountStr(String(Math.round(chip.val)))}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-amber-400"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Step 2: Payment Gateway & Method */}
            <div className="space-y-2.5 text-xs">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                {t('2. Payment Gateway & Method', '2. पेमेंट गेटवे और माध्यम चुनें')}
              </span>
              <div className="grid grid-cols-3 gap-2">
                {GATEWAY_OPTIONS.map((gw) => (
                  <button
                    key={gw.id}
                    type="button"
                    onClick={() => setGateway(gw.id)}
                    className={`p-2.5 rounded-xl border text-left transition-colors ${
                      gateway === gw.id
                        ? 'bg-[#07142B] dark:bg-amber-400 text-white dark:text-slate-950 border-[#07142B] dark:border-amber-400'
                        : 'bg-white dark:bg-slate-800/70 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <strong className="block font-extrabold text-[11px] truncate">{gw.label}</strong>
                    <span
                      className={`text-[10px] block truncate ${
                        gateway === gw.id
                          ? 'text-amber-300 dark:text-slate-800'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {gw.tag}
                    </span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {METHOD_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`min-h-[40px] px-3 py-2 rounded-xl border font-bold text-left flex items-center gap-2 transition-colors ${
                      paymentMethod === m.id
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-900 dark:text-emerald-300'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {m.id.includes('UPI') ? (
                      <Smartphone className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <CreditCard className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="truncate">{t(m.labelEn, m.labelHi)}</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    {paymentMethod === 'UPI ID / Collect'
                      ? t('Your UPI ID *', 'आपकी UPI ID *')
                      : t('UPI ID (Optional)', 'UPI ID (वैकल्पिक)')}
                  </label>
                  <input
                    type="text"
                    value={payerUpi}
                    onChange={(e) => setPayerUpi(e.target.value)}
                    placeholder="e.g. borrower@okicici"
                    required={paymentMethod === 'UPI ID / Collect'}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    {t('Manual UTR Ref (Optional)', 'UTR नंबर (यदि पहले पे किया हो)')}
                  </label>
                  <input
                    type="text"
                    value={customUtr}
                    onChange={(e) => setCustomUtr(e.target.value.toUpperCase())}
                    placeholder="Auto-assigned if blank"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 text-xs font-semibold">
                {errorMsg}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{t('Signed PG Webhook Capture', 'सुरक्षित वेभुक सत्यापन')}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {t('Cancel', 'रद्द करें')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] px-5 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs rounded-xl inline-flex items-center gap-2 shadow-sm disabled:opacity-60"
                >
                  <Banknote className="w-4 h-4" />
                  <span>
                    {submitting
                      ? t('Capturing via PG Webhook...', 'भुगतान सत्यापित हो रहा है...')
                      : t(`Pay ${formatINR(computedDetails.amountInr)} Now`, `${formatINR(computedDetails.amountInr)} अभी भरें`)}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
