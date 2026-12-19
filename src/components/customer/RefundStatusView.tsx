import React, { useMemo, useState } from 'react';
import {
  LoanApplication,
  RefundFeeType,
  RefundMode,
  RefundRecord,
  RegisteredClient,
} from '../../types/loan';
import { useLanguage } from '../../utils/i18n';
import { formatDate, formatINR } from '../../utils/formatters';
import {
  collectClientRefundRecords,
  detectPaidFeesForApp,
  downloadRefundVoucher,
  getRefundStatusMeta,
} from '../../utils/refundHelper';
import { saveRefundRecordOnApplication } from '../../utils/refundStorage';
import {
  CheckCircle2,
  Clock,
  Copy,
  Check,
  Download,
  RotateCcw,
  AlertCircle,
  XCircle,
  Landmark,
  FileText,
  Send,
  ShieldCheck,
  HelpCircle,
} from 'lucide-react';

interface RefundStatusViewProps {
  client: RegisteredClient;
  clientApps: LoanApplication[];
  onAppUpdated?: () => void;
  onOpenSupport?: () => void;
}

const PROGRESS_STEPS = [
  { key: 'requested', en: 'Requested', hi: 'अनुरोध' },
  { key: 'review', en: 'Under Review', hi: 'जांच में' },
  { key: 'initiated', en: 'Initiated', hi: 'शुरू हुआ' },
  { key: 'credited', en: 'Credited', hi: 'जमा हुआ' },
];

export const RefundStatusView: React.FC<RefundStatusViewProps> = ({
  client,
  clientApps,
  onAppUpdated,
  onOpenSupport,
}) => {
  const { t } = useLanguage();
  const refunds = useMemo(() => collectClientRefundRecords(clientApps), [clientApps]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showRequestForm, setShowRequestForm] = useState<boolean>(false);

  // Request Refund Form State
  const defaultApp = clientApps[0];
  const [selectedAppId, setSelectedAppId] = useState<string>(defaultApp?.id || '');
  const selectedApp = clientApps.find((a) => a.id === selectedAppId) || defaultApp;
  const paidFeesForSelected = useMemo(
    () => (selectedApp ? detectPaidFeesForApp(selectedApp) : []),
    [selectedApp]
  );

  const [feeType, setFeeType] = useState<RefundFeeType>(
    paidFeesForSelected[0]?.feeType || '₹999 Documentation Fee'
  );
  const [amountInput, setAmountInput] = useState<string>(
    String(paidFeesForSelected[0]?.amount || 999)
  );
  const [paymentUtr, setPaymentUtr] = useState<string>(paidFeesForSelected[0]?.utr || '');
  const [refundMode, setRefundMode] = useState<RefundMode>('UPI');
  const [destUpi, setDestUpi] = useState<string>(paidFeesForSelected[0]?.payerUpi || '');
  const [destBankName, setDestBankName] = useState<string>(
    selectedApp?.disbursalChecklist?.disbursalBankName || ''
  );
  const [destAcctMasked, setDestAcctMasked] = useState<string>(
    selectedApp?.disbursalChecklist?.bankAccountNumberMasked || ''
  );
  const [destIfsc, setDestIfsc] = useState<string>(
    selectedApp?.disbursalChecklist?.ifscCode || ''
  );
  const [reason, setReason] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const handleCopyText = (key: string, value: string) => {
    try {
      void navigator.clipboard?.writeText(value);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleSelectFeePreset = (preset: {
    feeType: RefundFeeType;
    amount: number;
    utr?: string;
    payerUpi?: string;
  }) => {
    setFeeType(preset.feeType);
    setAmountInput(String(preset.amount));
    if (preset.utr) setPaymentUtr(preset.utr);
    if (preset.payerUpi) setDestUpi(preset.payerUpi);
  };

  const handleSubmitRefundRequest = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!selectedApp) {
      setFormError(
        t('No loan application found to link this refund.', 'रिफंड के लिए कोई लोन आवेदन नहीं मिला।')
      );
      return;
    }
    const amt = Math.round(Number(amountInput) || 0);
    if (amt <= 0) {
      setFormError(t('Please enter a valid refund amount.', 'कृपया सही रिफंड राशि दर्ज करें।'));
      return;
    }
    if (refundMode === 'UPI' && destUpi.trim().length < 5) {
      setFormError(
        t('Please enter a valid UPI ID where you want the refund.', 'कृपया सही UPI ID दर्ज करें।')
      );
      return;
    }
    if ((refundMode === 'IMPS' || refundMode === 'NEFT') && !destAcctMasked.trim()) {
      setFormError(
        t('Please enter your bank account number for refund.', 'कृपया रिफंड के लिए बैंक खाता नंबर दर्ज करें।')
      );
      return;
    }
    if (reason.trim().length < 5) {
      setFormError(
        t('Please briefly describe the reason for refund.', 'कृपया रिफंड का कारण संक्षेप में लिखें।')
      );
      return;
    }

    setSubmitting(true);
    setTimeout(() => {
      const { refund } = saveRefundRecordOnApplication({
        app: selectedApp,
        feeType,
        originalPaidAmount: amt,
        deductionAmount: 0,
        refundAmount: amt,
        originalPaymentUtr: paymentUtr.trim() || undefined,
        status: 'Requested',
        mode: refundMode,
        destinationUpi: refundMode === 'UPI' ? destUpi.trim() : undefined,
        destinationBankName: refundMode !== 'UPI' ? destBankName.trim() : undefined,
        destinationAccountMasked: refundMode !== 'UPI' ? destAcctMasked.trim() : undefined,
        destinationIfsc: refundMode !== 'UPI' ? destIfsc.trim().toUpperCase() : undefined,
        reason: reason.trim(),
        actor: `${client.firstName} ${client.lastName}`.trim() || 'Client',
        isClientAction: true,
        notifyClient: false,
        eventTitle: 'Refund Request Submitted by Customer',
      });
      setFormSuccess(
        t(
          `Refund request ${refund.id} submitted for ${formatINR(refund.refundAmount)}! Our Accounts Desk will review it shortly.`,
          `रिफंड अनुरोध ${refund.id} (${formatINR(refund.refundAmount)}) सफलतापूर्वक दर्ज हो गया है! हमारी टीम जल्द जांच करेगी।`
        )
      );
      setReason('');
      setShowRequestForm(false);
      setSubmitting(false);
      onAppUpdated?.();
    }, 250);
  };

  const renderRefundCard = (refund: RefundRecord) => {
    const meta = getRefundStatusMeta(refund.status);
    const isFailedOrRejected = refund.status === 'Failed' || refund.status === 'Rejected';

    return (
      <div
        key={refund.id}
        className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden"
      >
        {/* Top Royal Navy Header */}
        <div className="bg-gradient-to-r from-[#07142B] via-[#0B2247] to-[#07142B] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-amber-400/35">
          <div className="min-w-0">
            <span className="text-[10px] font-black uppercase tracking-widest text-amber-300 block">
              {refund.feeType} · App {refund.applicationId}
            </span>
            <strong className="text-base font-black font-mono tracking-tight block">
              {refund.id}
            </strong>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-[11px] font-extrabold border inline-flex items-center gap-1.5 ${meta.badgeClass}`}
          >
            <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} />
            {t(meta.label, meta.labelHi)}
          </span>
        </div>

        <div className="p-5 space-y-5 text-xs">
          {/* Amount Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-gradient-to-r from-[#FFFDF7] via-[#FFF7DE] to-[#FDEFC7] dark:from-slate-800 dark:to-slate-800/80 border border-amber-300/80 dark:border-amber-500/35">
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                {t('Refund Amount', 'रिफंड राशि')}
              </span>
              <strong className="text-lg font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatINR(refund.refundAmount)}
              </strong>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                {t('Paid Amount', 'भुगतान राशि')}
              </span>
              <strong className="text-sm font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {formatINR(refund.originalPaidAmount)}
              </strong>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                {t('Deduction', 'कटौती')}
              </span>
              <strong className="text-sm font-mono font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                {formatINR(refund.deductionAmount)}
              </strong>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                {t('Refund Mode', 'रिफंड माध्यम')}
              </span>
              <strong className="text-sm font-extrabold text-slate-900 dark:text-white">
                {refund.mode}
              </strong>
            </div>
          </div>

          {/* 4-Stage Visual Progress Stepper */}
          {!isFailedOrRejected ? (
            <div className="space-y-2">
              <div className="grid grid-cols-4 gap-2">
                {PROGRESS_STEPS.map((st, idx) => {
                  const done = meta.stageIndex >= idx;
                  const active = meta.stageIndex === idx;
                  return (
                    <div key={st.key} className="space-y-1.5 text-center">
                      <div
                        className={`h-2 rounded-full transition-colors ${
                          done
                            ? idx === 3
                              ? 'bg-emerald-500'
                              : 'bg-amber-400'
                            : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      />
                      <span
                        className={`text-[10px] font-extrabold block ${
                          active
                            ? 'text-slate-950 dark:text-amber-300'
                            : done
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {t(st.en, st.hi)}
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 text-center">
                {t(meta.summary, meta.summaryHi)}
              </p>
            </div>
          ) : (
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-start gap-2.5 text-rose-900 dark:text-rose-200">
              <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <strong className="font-extrabold block">{t(meta.label, meta.labelHi)}</strong>
                <span className="text-[11px]">
                  {refund.rejectionReason || t(meta.summary, meta.summaryHi)}
                </span>
              </div>
            </div>
          )}

          {/* Reference, UTR & Destination Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
              <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                {t('Refund Credit UTR / Reference', 'रिफंड बैंक UTR / रेफरेंस')}
              </span>
              {refund.refundUtr ? (
                <div className="flex items-center justify-between gap-2">
                  <strong className="font-mono font-black text-emerald-700 dark:text-emerald-400 text-xs">
                    {refund.refundUtr}
                  </strong>
                  <button
                    type="button"
                    onClick={() => handleCopyText(refund.id, refund.refundUtr || '')}
                    className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold inline-flex items-center gap-1"
                  >
                    {copiedId === refund.id ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedId === refund.id ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              ) : (
                <span className="text-slate-500 dark:text-slate-400 font-medium block">
                  {t('Will appear once bank dispatch completes', 'ट्रांसफर पूरा होने पर UTR यहाँ दिखेगा')}
                </span>
              )}
              {refund.originalPaymentUtr && (
                <span className="text-[10px] font-mono text-slate-500 block pt-0.5">
                  Orig. Paid UTR: {refund.originalPaymentUtr}
                </span>
              )}
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
              <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                {t('Destination Account / UPI', 'रिफंड प्राप्त करने वाला खाता')}
              </span>
              <strong className="text-slate-900 dark:text-white font-bold block truncate">
                {refund.destinationUpi
                  ? `UPI: ${refund.destinationUpi}`
                  : refund.destinationAccountMasked
                  ? `${refund.destinationBankName || 'Bank'} · ${refund.destinationAccountMasked}`
                  : t('Original Payment Source', 'मूल भुगतान स्रोत')}
              </strong>
              {refund.destinationIfsc && (
                <span className="text-[10px] font-mono text-slate-500 block">
                  IFSC: {refund.destinationIfsc}
                </span>
              )}
              {refund.expectedCreditDate && refund.status !== 'Processed' && (
                <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 block">
                  {t('Expected Credit:', 'अनुमानित तिथि:')} {refund.expectedCreditDate}
                </span>
              )}
            </div>
          </div>

          {/* Admin Desk Remark */}
          {(refund.reason || refund.adminNote) && (
            <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-1">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-900 dark:text-amber-300 block">
                {t('Reason & Desk Remarks', 'रिफंड कारण व टीम नोट')}
              </span>
              <p className="text-slate-800 dark:text-slate-200 font-medium">{refund.reason}</p>
              {refund.adminNote && (
                <p className="text-[11px] text-amber-950 dark:text-amber-200 font-semibold pt-1 border-t border-amber-200/70 dark:border-amber-800/40">
                  Accounts Desk: {refund.adminNote}
                </p>
              )}
            </div>
          )}

          {/* Mini Timeline */}
          {Array.isArray(refund.timeline) && refund.timeline.length > 0 && (
            <div className="space-y-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                {t('Refund Activity Log', 'रिफंड अपडेट इतिहास')}
              </span>
              <div className="space-y-1.5 border-l-2 border-amber-300 dark:border-amber-600/60 pl-3">
                {refund.timeline.slice(0, 6).map((ev) => (
                  <div key={ev.id} className="space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <strong className="text-slate-900 dark:text-white font-bold text-[11px]">
                        {ev.title}
                      </strong>
                      <span className="text-[10px] font-mono text-slate-500">
                        {formatDate(ev.timestamp)}
                      </span>
                    </div>
                    {ev.note && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">{ev.note}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Footer Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              {t('Updated:', 'अपडेट:')} {formatDate(refund.updatedAt)}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadRefundVoucher(refund)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t('Download Refund Slip', 'रसीद डाउनलोड करें')}</span>
              </button>
              {onOpenSupport && (
                <button
                  type="button"
                  onClick={onOpenSupport}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-[11px] inline-flex items-center gap-1"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>{t('Need Help', 'सहायता')}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      {/* Top Info Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-[#FFFDF7] via-[#FEF6DA] to-[#FCEBB6] dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/35 border border-amber-300/90 dark:border-amber-500/40 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#082958] text-amber-300 flex items-center justify-center shrink-0">
            <RotateCcw className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-black text-slate-950 dark:text-white">
              {t('Refund Status & Credit Receipts', 'रिफंड स्टेटस और रसीद केंद्र')}
            </h3>
            <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 leading-relaxed">
              {t(
                'Track any refund initiated by Udaan Finance Accounts Desk — complete with Bank UTR, date, and downloadable receipt.',
                'उड़ान फाइनेंस द्वारा जारी किए गए किसी भी रिफंड की लाइव स्थिति, बैंक UTR और रसीद यहाँ देखें।'
              )}
            </p>
          </div>
        </div>
        {clientApps.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setShowRequestForm((v) => !v);
              setFormError(null);
            }}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#082958] hover:bg-[#0B3573] text-amber-300 font-black text-xs shrink-0 inline-flex items-center justify-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            <span>
              {showRequestForm
                ? t('Close Form', 'फॉर्म बंद करें')
                : t('+ Request Refund', '+ रिफंड अनुरोध करें')}
            </span>
          </button>
        )}
      </div>

      {formSuccess && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{formSuccess}</span>
        </div>
      )}

      {/* Client Refund Request Form */}
      {showRequestForm && clientApps.length > 0 && (
        <form
          onSubmit={handleSubmitRefundRequest}
          className="bg-white dark:bg-slate-900 rounded-3xl border border-amber-300 dark:border-amber-600/50 p-5 space-y-4 text-xs shadow-sm"
        >
          <div className="border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <strong className="text-sm font-black text-slate-900 dark:text-white block">
              {t('Submit a Fee Refund Request', 'फीस रिफंड अनुरोध दर्ज करें')}
            </strong>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {t(
                'Enter your paid fee details & destination UPI/Bank account. Accounts team reviews within 24–48 hrs.',
                'भुगतान की गई फीस और जिस UPI/बैंक में रिफंड चाहिए उसका विवरण भरें।'
              )}
            </span>
          </div>

          {paidFeesForSelected.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">
                {t('Quick-select your detected payment:', 'आपका भुगतान चुनें:')}
              </span>
              <div className="flex flex-wrap gap-2">
                {paidFeesForSelected.map((pf) => (
                  <button
                    key={pf.feeType}
                    type="button"
                    onClick={() => handleSelectFeePreset(pf)}
                    className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold transition-colors ${
                      feeType === pf.feeType
                        ? 'bg-amber-400 border-amber-500 text-slate-950'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {pf.feeType} · {formatINR(pf.amount)}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                {t('Loan Application', 'लोन आवेदन')}
              </label>
              <select
                value={selectedAppId}
                onChange={(e) => setSelectedAppId(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold text-slate-900 dark:text-white"
              >
                {clientApps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id} · {a.loanRequest.loanType}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                {t('Fee Type', 'फीस का प्रकार')}
              </label>
              <select
                value={feeType}
                onChange={(e) => setFeeType(e.target.value as RefundFeeType)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold text-slate-900 dark:text-white"
              >
                <option value="₹999 Documentation Fee">₹999 Documentation Fee</option>
                <option value="Processing Fee">Processing Fee</option>
                <option value="Card Delivery Fee">Card Delivery Fee</option>
                <option value="Excess EMI / Overpayment">Excess EMI / Overpayment</option>
                <option value="Security / Other Fee">Security / Other Fee</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                {t('Amount Paid (₹) *', 'भुगतान राशि (₹) *')}
              </label>
              <input
                type="number"
                min={1}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white"
                required
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                {t('Original Payment UTR (if any)', 'भुगतान UTR नंबर')}
              </label>
              <input
                type="text"
                value={paymentUtr}
                onChange={(e) => setPaymentUtr(e.target.value.toUpperCase())}
                placeholder="e.g. 631948201942"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                {t('Receive Refund Via', 'रिफंड किस माध्यम से लें')}
              </label>
              <select
                value={refundMode}
                onChange={(e) => setRefundMode(e.target.value as RefundMode)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold text-slate-900 dark:text-white"
              >
                <option value="UPI">UPI ID (Fastest)</option>
                <option value="IMPS">Bank Account (IMPS)</option>
                <option value="NEFT">Bank Account (NEFT)</option>
              </select>
            </div>
            {refundMode === 'UPI' ? (
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {t('Your UPI ID *', 'आपकी UPI ID *')}
                </label>
                <input
                  type="text"
                  value={destUpi}
                  onChange={(e) => setDestUpi(e.target.value)}
                  placeholder="name@okicici / 9876543210@ybl"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  required
                />
              </div>
            ) : (
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {t('Bank Name', 'बैंक का नाम')}
                </label>
                <input
                  type="text"
                  value={destBankName}
                  onChange={(e) => setDestBankName(e.target.value)}
                  placeholder="HDFC / SBI / ICICI"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
            )}
          </div>

          {refundMode !== 'UPI' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {t('Account Number *', 'बैंक खाता नंबर *')}
                </label>
                <input
                  type="text"
                  value={destAcctMasked}
                  onChange={(e) => setDestAcctMasked(e.target.value)}
                  placeholder="Enter bank account number"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono text-slate-900 dark:text-white"
                  required
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  IFSC Code
                </label>
                <input
                  type="text"
                  maxLength={11}
                  value={destIfsc}
                  onChange={(e) => setDestIfsc(e.target.value.toUpperCase())}
                  placeholder="HDFC0001024"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono uppercase text-slate-900 dark:text-white"
                />
              </div>
            </div>
          )}

          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
              {t('Reason for Refund *', 'रिफंड का कारण *')}
            </label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t(
                'e.g. Application cancelled / duplicate fee paid / excess amount deducted',
                'जैसे: आवेदन रद्द हो गया / दो बार भुगतान हो गया / अतिरिक्त राशि कटी'
              )}
              className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
              required
            />
          </div>

          {formError && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-sm"
          >
            {submitting
              ? t('Submitting...', 'दर्ज हो रहा है...')
              : t('Submit Refund Request ✓', 'रिफंड अनुरोध सबमिट करें ✓')}
          </button>
        </form>
      )}

      {/* Refund Cards List OR Clean Empty State */}
      {refunds.length > 0 ? (
        <div className="space-y-4">{refunds.map((r) => renderRefundCard(r))}</div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 text-center space-y-3 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto">
            <Clock className="w-6 h-6" />
          </div>
          <h4 className="text-base font-black text-slate-900 dark:text-white">
            {t('No Active Refunds Found', 'अभी कोई रिफंड दर्ज नहीं है')}
          </h4>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
            {t(
              'If the Accounts Desk initiates a refund for your account, its live status, Bank UTR, and downloadable credit slip will appear right here automatically.',
              'यदि अकाउंट्स टीम आपके खाते के लिए कोई रिफंड जारी करती है, तो उसकी पूरी स्थिति, बैंक UTR और रसीद यहाँ अपने आप दिखेगी।'
            )}
          </p>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>
              {t('100% Transparent Refund Tracking', '100% पारदर्शी रिफंड ट्रैकिंग')}
            </span>
          </div>
        </div>
      )}

      {/* Refund SLA Quick Info */}
      <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px]">
        <div className="flex items-start gap-2">
          <Landmark className="w-4 h-4 text-[#082958] dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <strong className="text-slate-900 dark:text-white block">
              {t('UPI / IMPS Payout', 'UPI / IMPS रिफंड')}
            </strong>
            <span className="text-slate-500 dark:text-slate-400">
              {t('Typically credited within 24 hrs of approval', 'मंजूरी के 24 घंटे में जमा')}
            </span>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <FileText className="w-4 h-4 text-[#082958] dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <strong className="text-slate-900 dark:text-white block">
              {t('Bank UTR & Receipt', 'बैंक UTR और रसीद')}
            </strong>
            <span className="text-slate-500 dark:text-slate-400">
              {t('Download official slip anytime', 'कभी भी आधिकारिक रसीद डाउनलोड करें')}
            </span>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <strong className="text-slate-900 dark:text-white block">
              {t('Direct Help Desk', 'सीधी सहायता')}
            </strong>
            <span className="text-slate-500 dark:text-slate-400">
              {t('Need clarification? Tap Request Refund above.', 'कोई सवाल हो तो ऊपर से अनुरोध भेजें।')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
