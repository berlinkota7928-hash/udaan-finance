import React, { useMemo, useState } from 'react';
import {
  LoanApplication,
  RefundMode,
  RegisteredClient,
} from '../../types/loan';
import { useLanguage } from '../../utils/i18n';
import { formatDate, formatINR } from '../../utils/formatters';
import { deriveLoanAccountId } from '../../utils/hdDocumentGenerator';
import {
  computeDepositSummaryForApps,
  downloadRefundVoucher,
  getRefundStatusMeta,
  RefundableDepositItem,
} from '../../utils/refundHelper';
import { saveRefundRecordOnApplication } from '../../utils/refundStorage';
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  HelpCircle,
  Landmark,
  Lock,
  RotateCcw,
  Send,
  ShieldCheck,
  Wallet,
} from 'lucide-react';

interface RefundableDepositViewProps {
  client: RegisteredClient;
  clientApps: LoanApplication[];
  savedUpiId?: string;
  onAppUpdated?: () => void;
  onOpenRefundStatus?: () => void;
  onOpenDisbursalDesk?: () => void;
  onOpenSupport?: () => void;
}

const REFUND_STEPS = [
  { key: 'requested', en: 'Requested', hi: 'अनुरोध' },
  { key: 'review', en: 'Under Review', hi: 'जांच में' },
  { key: 'initiated', en: 'Initiated', hi: 'शुरू हुआ' },
  { key: 'credited', en: 'Credited', hi: 'जमा हुआ' },
];

export const RefundableDepositView: React.FC<RefundableDepositViewProps> = ({
  client,
  clientApps,
  savedUpiId,
  onAppUpdated,
  onOpenRefundStatus,
  onOpenDisbursalDesk,
  onOpenSupport,
}) => {
  const { t } = useLanguage();
  const summary = useMemo(() => computeDepositSummaryForApps(clientApps), [clientApps]);

  const [openFormAppId, setOpenFormAppId] = useState<string | null>(null);
  const [refundMode, setRefundMode] = useState<RefundMode>('UPI');
  const [destUpi, setDestUpi] = useState<string>(savedUpiId || '');
  const [destBankName, setDestBankName] = useState<string>('');
  const [destAcct, setDestAcct] = useState<string>('');
  const [destIfsc, setDestIfsc] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = (key: string, value: string) => {
    try {
      void navigator.clipboard?.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleOpenRefundForm = (item: RefundableDepositItem) => {
    const cl = item.app.disbursalChecklist;
    setOpenFormAppId((prev) => (prev === item.app.id ? null : item.app.id));
    setFormError(null);
    setSuccessMsg(null);
    setRefundMode('UPI');
    setDestUpi(item.payerUpi || savedUpiId || '');
    setDestBankName(cl?.disbursalBankName || item.app.financials.salaryCreditBank || '');
    setDestAcct(cl?.bankAccountNumberMasked || '');
    setDestIfsc(cl?.ifscCode || '');
    setReason(
      item.isDisbursed
        ? 'Loan transferred to bank account — requesting ₹' + item.depositAmount + ' refundable deposit release'
        : 'Requesting ₹' + item.depositAmount + ' refundable deposit release'
    );
  };

  const handleSubmitRefund = (e: React.FormEvent, item: RefundableDepositItem) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMsg(null);

    if (refundMode === 'UPI' && destUpi.trim().length < 5) {
      setFormError(
        t('Please enter a valid UPI ID to receive your deposit refund.', 'कृपया सही UPI ID दर्ज करें।')
      );
      return;
    }
    if ((refundMode === 'IMPS' || refundMode === 'NEFT') && !destAcct.trim()) {
      setFormError(
        t('Please enter your bank account number for refund.', 'कृपया बैंक खाता नंबर दर्ज करें।')
      );
      return;
    }
    if (reason.trim().length < 5) {
      setFormError(
        t('Please enter a brief reason for your refund request.', 'कृपया रिफंड का कारण संक्षेप में लिखें।')
      );
      return;
    }

    setSubmitting(true);
    setTimeout(() => {
      const { refund } = saveRefundRecordOnApplication({
        app: item.app,
        feeType: '₹999 Documentation Fee',
        originalPaidAmount: item.depositAmount,
        deductionAmount: 0,
        refundAmount: item.depositAmount,
        originalPaymentUtr: item.utr,
        status: 'Requested',
        mode: refundMode,
        destinationUpi: refundMode === 'UPI' ? destUpi.trim() : undefined,
        destinationBankName: refundMode !== 'UPI' ? destBankName.trim() : undefined,
        destinationAccountMasked: refundMode !== 'UPI' ? destAcct.trim() : undefined,
        destinationIfsc: refundMode !== 'UPI' ? destIfsc.trim().toUpperCase() : undefined,
        reason: reason.trim(),
        actor: `${client.firstName} ${client.lastName || ''}`.trim() || 'Client',
        isClientAction: true,
        notifyClient: false,
        eventTitle: 'Refundable Deposit Release Requested by Customer',
      });

      setSuccessMsg(
        t(
          `Refund request ${refund.id} submitted for ${formatINR(refund.refundAmount)}! Track live updates here or in Refund Status.`,
          `रिफंड अनुरोध ${refund.id} (${formatINR(refund.refundAmount)}) दर्ज हो गया है! लाइव अपडेट यहीं या रिफंड स्टेटस में देखें।`
        )
      );
      setOpenFormAppId(null);
      setSubmitting(false);
      onAppUpdated?.();
    }, 220);
  };

  return (
    <div className="font-apple max-w-3xl mx-auto space-y-4">
      {/* Main Warm Ivory Balance Hero Card */}
      <div className="rounded-[24px] bg-gradient-to-br from-[#FBF8EE] via-[#F6EFE0] to-[#EFE6D2] dark:from-[#211E18] dark:via-[#26221B] dark:to-[#1C1A15] text-[#1D1D1F] dark:text-[#F5F5F7] border border-[#E4D9C2] dark:border-[#3A3327] shadow-[0_1px_2px_rgba(30,24,14,0.04),0_8px_24px_rgba(120,96,50,0.07)] overflow-hidden">
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#2B6E52] to-[#1D4E39] text-[#FBF8EE] flex items-center justify-center shadow-[0_2px_8px_rgba(35,94,69,0.22)] shrink-0">
                <Wallet className="w-5 h-5" strokeWidth={1.9} />
              </div>
              <div className="min-w-0">
                <span className="text-[11.5px] font-medium uppercase tracking-[0.04em] text-[#7A6A4A] dark:text-amber-300/90 block">
                  {t('Refundable Deposit Balance', 'रिफंडेबल डिपॉजिट बैलेंस')}
                </span>
                <strong className="text-[32px] sm:text-[36px] font-semibold tracking-[-0.03em] leading-tight text-[#1D1D1F] dark:text-white tabular-nums block">
                  {formatINR(summary.activeHeldBalance)}
                </strong>
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium border shrink-0 ${
                summary.activeHeldBalance > 0
                  ? 'bg-[#E3EFE8] text-[#1E563E] border-[#C4DBC9] dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                  : summary.totalRefundedBalance > 0
                  ? 'bg-[#EFE3C4]/80 text-[#7A5918] border-[#DFCFA8] dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                  : 'bg-white/75 text-[#6B6456] border-[#DDD1B8] dark:bg-white/10 dark:text-slate-300 dark:border-white/15'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
              <span>
                {summary.activeHeldBalance > 0
                  ? t('Verified & Safe', 'सुरक्षित और सत्यापित')
                  : summary.totalRefundedBalance > 0
                  ? t('Refunded ✓', 'रिफंड पूर्ण ✓')
                  : t('Live Synced', 'लाइव सिंक')}
              </span>
            </span>
          </div>

          {/* 3 Calm Summary Stats */}
          <div className="grid grid-cols-3 gap-2.5 pt-4 border-t border-[#E2D7BE] dark:border-white/10">
            <div className="rounded-2xl bg-white/75 dark:bg-white/5 border border-[#E6DAC0] dark:border-white/10 p-3">
              <span className="text-[11px] font-medium text-[#6B6456] dark:text-[#B8B1A2] block">
                {t('In Verification', 'जांच में')}
              </span>
              <strong className="text-[16px] sm:text-[18px] font-semibold tracking-[-0.02em] tabular-nums text-[#8B6218] dark:text-amber-300 block mt-0.5">
                {formatINR(summary.pendingVerificationBalance)}
              </strong>
            </div>
            <div className="rounded-2xl bg-white/75 dark:bg-white/5 border border-[#E6DAC0] dark:border-white/10 p-3">
              <span className="text-[11px] font-medium text-[#6B6456] dark:text-[#B8B1A2] block">
                {t('Refund Pending', 'रिफंड प्रक्रिया')}
              </span>
              <strong className="text-[16px] sm:text-[18px] font-semibold tracking-[-0.02em] tabular-nums text-[#1D1D1F] dark:text-white block mt-0.5">
                {formatINR(summary.inProgressRefundBalance)}
              </strong>
            </div>
            <div className="rounded-2xl bg-white/75 dark:bg-white/5 border border-[#E6DAC0] dark:border-white/10 p-3">
              <span className="text-[11px] font-medium text-[#6B6456] dark:text-[#B8B1A2] block">
                {t('Total Refunded', 'कुल रिफंड')}
              </span>
              <strong className="text-[16px] sm:text-[18px] font-semibold tracking-[-0.02em] tabular-nums text-[#235E45] dark:text-emerald-400 block mt-0.5">
                {formatINR(summary.totalRefundedBalance)}
              </strong>
            </div>
          </div>

          <p className="text-[12.5px] leading-relaxed text-[#5C564C] dark:text-[#BEB7A8]">
            {t(
              'Once your ₹999 documentation deposit is verified by Accounts Desk, it appears here immediately. As soon as your loan transfers to your bank account, you can raise a self-service refund request right from this screen.',
              'जैसे ही टीम आपका ₹999 भुगतान Verified Paid अपडेट करेगी, वह तुरंत यहाँ दिखने लगेगा। बैंक में लोन ट्रांसफर होते ही आप यहीं से खुद रिफंड अनुरोध कर सकते हैं।'
            )}
          </p>
        </div>
      </div>

      {successMsg && (
        <div className="p-3.5 rounded-2xl bg-[#E4F0E9] dark:bg-emerald-950/50 border border-[#C2DBC9] dark:border-emerald-700 text-[#1D4E39] dark:text-emerald-200 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#235E45] shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Per-Loan Deposit Records */}
      {summary.items.length === 0 ? (
        <div className="bg-gradient-to-r from-[#FFFDF7] via-[#FFF8E4] to-[#FEF3C7]/45 dark:bg-slate-900 rounded-2xl border border-amber-300/80 dark:border-slate-800 p-7 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-100/90 dark:bg-slate-800 text-amber-800 dark:text-amber-300 border border-amber-300/70 flex items-center justify-center mx-auto">
            <Clock className="w-5 h-5" />
          </div>
          <h4 className="text-[16px] font-semibold tracking-[-0.02em] text-[#1D1D1F] dark:text-white">
            {t('No Deposit Recorded Yet', 'अभी कोई डिपॉजिट दर्ज नहीं है')}
          </h4>
          <p className="text-[12.5px] text-[#5C564C] dark:text-slate-300 max-w-md mx-auto leading-relaxed">
            {t(
              'When you pay your ₹999 refundable deposit and Admin marks it Verified Paid, your balance will sync here automatically within seconds.',
              'जब आप ₹999 का भुगतान करेंगे और टीम उसे वेरिफाई करेगी, तो आपका बैलेंस कुछ ही सेकंड में यहाँ अपने आप दिखने लगेगा।'
            )}
          </p>
          {onOpenDisbursalDesk && clientApps.length > 0 && (
            <button
              type="button"
              onClick={onOpenDisbursalDesk}
              className="min-h-[40px] px-4 py-2 rounded-full bg-[#235E45] hover:bg-[#1C4D38] text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <span>{t('Check Disbursal Steps', 'डिस्बर्सल चरण देखें')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {summary.items.map((item) => {
            const loanId = deriveLoanAccountId(item.app);
            const refund = item.latestRefund;
            const refundMeta = refund ? getRefundStatusMeta(refund.status) : null;
            const isFormOpen = openFormAppId === item.app.id;

            const badgeLabel = item.isRefunded
              ? t('Refunded ✓', 'रिफंड पूरा ✓')
              : item.isRefundInProgress && refundMeta
              ? t(refundMeta.label, refundMeta.labelHi)
              : item.feeStatus === 'Verified Paid'
              ? item.canClientRaiseRefund
                ? t('Eligible for Refund ✓', 'रिफंड के लिए तैयार ✓')
                : t('Verified Paid · Refundable', 'वेरिफाइड · रिफंडेबल')
              : item.feeStatus === 'Under Verification'
              ? t('Under Verification', 'जांच में')
              : t('Pending Payment', 'भुगतान बाकी');

            const badgeTone = item.isRefunded
              ? 'bg-[#E3EFE8] text-[#1E563E] border-[#C4DBC9] dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
              : item.isRefundInProgress
              ? refundMeta?.badgeClass || 'bg-amber-100 text-amber-900 border-amber-300'
              : item.feeStatus === 'Verified Paid'
              ? 'bg-[#E3EFE8] text-[#1E563E] border-[#C4DBC9] dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
              : item.feeStatus === 'Under Verification'
              ? 'bg-[#FEF3C7] text-[#8B6218] border-[#E6D19D] dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
              : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';

            return (
              <div
                key={item.app.id}
                className="rounded-2xl bg-[#FCFBF7] dark:bg-slate-900 border border-[#E4D9C2] dark:border-slate-800 overflow-hidden shadow-2xs"
              >
                <div className="p-4 sm:p-5 space-y-4">
                  {/* Top Header */}
                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                    <div className="space-y-0.5 min-w-0">
                      <span className="text-[11px] font-medium text-[#7A6A4A] dark:text-amber-300 block">
                        {item.app.loanRequest.loanType} · {loanId}
                      </span>
                      <div className="flex items-baseline gap-2">
                        <strong className="text-[22px] font-semibold tracking-[-0.025em] tabular-nums text-[#1D1D1F] dark:text-white">
                          {formatINR(item.depositAmount)}
                        </strong>
                        <span className="text-[11.5px] font-medium text-[#6B6456] dark:text-slate-400">
                          {t('Documentation Deposit', 'रिफंडेबल डिपॉजिट')}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border shrink-0 ${badgeTone}`}
                    >
                      {item.feeStatus === 'Verified Paid' && !item.isRefundInProgress ? (
                        <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Clock className="w-3 h-3 shrink-0" />
                      )}
                      <span>{badgeLabel}</span>
                    </span>
                  </div>

                  {/* Key Metadata Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-[12px]">
                    <div className="p-2.5 rounded-xl bg-[#F5EFE1]/75 dark:bg-slate-800/70 border border-[#E8DEC7] dark:border-slate-700">
                      <span className="text-[10.5px] text-[#7A7265] dark:text-slate-400 block">
                        {t('Loan Status', 'लोन स्थिति')}
                      </span>
                      <strong className="font-semibold text-[#1D1D1F] dark:text-white block truncate mt-0.5">
                        {item.isDisbursed
                          ? t('Transferred to Bank ✓', 'बैंक में ट्रांसफर ✓')
                          : item.app.status === 'approved'
                          ? t('Approved', 'मंजूर')
                          : item.app.status === 'rejected'
                          ? t('Closed / Declined', 'बंद')
                          : t('In Progress', 'प्रक्रिया में')}
                      </strong>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#F5EFE1]/75 dark:bg-slate-800/70 border border-[#E8DEC7] dark:border-slate-700">
                      <span className="text-[10.5px] text-[#7A7265] dark:text-slate-400 block">
                        {t('Payment Ref / UTR', 'भुगतान UTR')}
                      </span>
                      <strong className="font-medium tabular-nums text-[#1D1D1F] dark:text-white block truncate mt-0.5">
                        {item.utr || t('Awaiting Ref', 'अपडेट बाकी')}
                      </strong>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#F5EFE1]/75 dark:bg-slate-800/70 border border-[#E8DEC7] dark:border-slate-700 col-span-2 sm:col-span-1">
                      <span className="text-[10.5px] text-[#7A7265] dark:text-slate-400 block">
                        {item.verifiedAt
                          ? t('Verified On', 'सत्यापित तिथि')
                          : t('Last Updated', 'अंतिम अपडेट')}
                      </span>
                      <strong className="font-medium tabular-nums text-[#1D1D1F] dark:text-white block truncate mt-0.5">
                        {formatDate(item.verifiedAt || item.paidAt || item.app.updatedAt)}
                      </strong>
                    </div>
                  </div>

                  {/* Admin Custom Note (if set) */}
                  {item.holdNote && (
                    <div className="p-3 rounded-xl bg-[#FEF7E3] dark:bg-amber-950/30 border border-[#E6D19D] dark:border-amber-800/50 text-[12px] text-[#6E521C] dark:text-amber-200">
                      <strong className="font-semibold">{t('Desk Note:', 'टीम नोट:')}</strong>{' '}
                      {item.holdNote}
                    </div>
                  )}

                  {/* Linked Live Refund Progress Card (Synced with Admin Refund Tools!) */}
                  {refund && refundMeta && (
                    <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-800/70 border border-[#DFD2B5] dark:border-slate-700 space-y-3 text-[12px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10.5px] font-medium uppercase tracking-[0.04em] text-[#7A7265] dark:text-slate-400 block">
                            {t('Refund Request', 'रिफंड अनुरोध')} · {refund.id}
                          </span>
                          <strong className="text-[14px] font-semibold text-[#1D1D1F] dark:text-white tabular-nums">
                            {formatINR(refund.refundAmount)} · {t(refundMeta.label, refundMeta.labelHi)}
                          </strong>
                        </div>
                        <button
                          type="button"
                          onClick={() => downloadRefundVoucher(refund)}
                          className="min-h-[34px] px-3 py-1.5 rounded-full bg-[#F5EFE1] hover:bg-[#EBE2CC] dark:bg-slate-700 border border-[#DFD2B5] dark:border-slate-600 text-[#1D1D1F] dark:text-white text-[11px] font-medium inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{t('Slip', 'रसीद')}</span>
                        </button>
                      </div>

                      {refund.status !== 'Rejected' && refund.status !== 'Failed' && (
                        <div className="grid grid-cols-4 gap-1.5">
                          {REFUND_STEPS.map((st, idx) => {
                            const done = refundMeta.stageIndex >= idx;
                            return (
                              <div key={st.key} className="text-center space-y-1">
                                <div
                                  className={`h-1.5 rounded-full ${
                                    done
                                      ? idx === 3
                                        ? 'bg-[#235E45]'
                                        : 'bg-[#C69738]'
                                      : 'bg-[#E8DEC7] dark:bg-slate-700'
                                  }`}
                                />
                                <span
                                  className={`text-[10px] font-medium block ${
                                    done
                                      ? 'text-[#1D1D1F] dark:text-white'
                                      : 'text-[#9A9182] dark:text-slate-500'
                                  }`}
                                >
                                  {t(st.en, st.hi)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {refund.refundUtr && (
                        <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#E3EFE8]/70 dark:bg-emerald-950/40 border border-[#C4DBC9] dark:border-emerald-800/60">
                          <span className="text-[11px] text-[#1E563E] dark:text-emerald-300 font-medium truncate">
                            UTR: <strong className="tabular-nums">{refund.refundUtr}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(refund.id, refund.refundUtr || '')}
                            className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-[#C4DBC9] text-[10.5px] font-medium text-[#1E563E] inline-flex items-center gap-1 shrink-0"
                          >
                            {copiedKey === refund.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedKey === refund.id ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      )}

                      {refund.rejectionReason && (
                        <p className="text-[11.5px] text-rose-700 dark:text-rose-300 font-medium">
                          {t('Reason:', 'कारण:')} {refund.rejectionReason}
                        </p>
                      )}
                      {refund.adminNote && !refund.rejectionReason && (
                        <p className="text-[11.5px] text-[#5C564C] dark:text-slate-300">
                          {t('Accounts Desk:', 'अकाउंट्स टीम:')} {refund.adminNote}
                        </p>
                      )}

                      {onOpenRefundStatus && (
                        <button
                          type="button"
                          onClick={onOpenRefundStatus}
                          className="text-[11.5px] font-medium text-[#235E45] dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                        >
                          <span>{t('Open full tracking in Refund Status', 'Refund Status में पूरा विवरण देखें')}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Self-Service Action Area */}
                  {item.canClientRaiseRefund && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11.5px] text-[#1E563E] dark:text-emerald-300 font-medium">
                        {item.isDisbursed
                          ? t('Loan transferred — refund unlocked ✓', 'लोन ट्रांसफर पूर्ण — रिफंड उपलब्ध ✓')
                          : t('Early refund unlocked by Admin ✓', 'एडमिन द्वारा रिफंड अनलॉक किया गया ✓')}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenRefundForm(item)}
                        className="min-h-[40px] px-4 py-2 rounded-full bg-[#235E45] hover:bg-[#1C4D38] text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 shadow-[0_2px_8px_rgba(35,94,69,0.2)] transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>
                          {isFormOpen
                            ? t('Close Form', 'फॉर्म बंद करें')
                            : t('Raise Refund Request', 'रिफंड अनुरोध करें')}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Locked Note Before Loan Disbursal */}
                  {item.feeStatus === 'Verified Paid' &&
                    !item.isRefunded &&
                    !item.isRefundInProgress &&
                    !item.canClientRaiseRefund && (
                      <div className="p-3 rounded-xl bg-[#F5EFE1]/70 dark:bg-slate-800/60 border border-[#E4D9C2] dark:border-slate-700 flex items-start gap-2.5 text-[12px] text-[#5C564C] dark:text-slate-300">
                        <Lock className="w-4 h-4 text-[#8B6A2A] shrink-0 mt-0.5" />
                        <span>
                          {t(
                            'Your ₹999 deposit is safely held as refundable security. The self-service "Raise Refund Request" button will unlock automatically as soon as your loan is transferred to your bank account.',
                            'आपका ₹999 डिपॉजिट सुरक्षित रूप से दर्ज है। जैसे ही लोन राशि आपके बैंक खाते में ट्रांसफर होगी, यहाँ "रिफंड अनुरोध करें" बटन अपने आप चालू हो जाएगा।'
                          )}
                        </span>
                      </div>
                    )}

                  {/* Inline Self-Service Refund Request Form */}
                  {isFormOpen && item.canClientRaiseRefund && (
                    <form
                      onSubmit={(e) => handleSubmitRefund(e, item)}
                      className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-[#DFD2B5] dark:border-slate-700 space-y-3 text-xs"
                    >
                      <strong className="text-[13.5px] font-semibold text-[#1D1D1F] dark:text-white block">
                        {t(
                          `Request ${formatINR(item.depositAmount)} Refund`,
                          `${formatINR(item.depositAmount)} रिफंड अनुरोध भेजें`
                        )}
                      </strong>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-[11px] font-medium text-[#5C564C] dark:text-slate-300 block mb-1">
                            {t('Receive Refund Via', 'रिफंड माध्यम')}
                          </label>
                          <select
                            value={refundMode}
                            onChange={(e) => setRefundMode(e.target.value as RefundMode)}
                            className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#FCFBF7] dark:bg-slate-900 border border-[#DDD1B8] dark:border-slate-700 text-[#1D1D1F] dark:text-white"
                          >
                            <option value="UPI">UPI ID (Fastest)</option>
                            <option value="IMPS">Bank Account (IMPS)</option>
                            <option value="NEFT">Bank Account (NEFT)</option>
                          </select>
                        </div>

                        {refundMode === 'UPI' ? (
                          <div>
                            <label className="text-[11px] font-medium text-[#5C564C] dark:text-slate-300 block mb-1">
                              {t('Your UPI ID *', 'आपकी UPI ID *')}
                            </label>
                            <input
                              type="text"
                              value={destUpi}
                              onChange={(e) => setDestUpi(e.target.value)}
                              placeholder="name@okicici / 9876543210@ybl"
                              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#FCFBF7] dark:bg-slate-900 border border-[#DDD1B8] dark:border-slate-700 text-[#1D1D1F] dark:text-white"
                              required
                            />
                          </div>
                        ) : (
                          <div>
                            <label className="text-[11px] font-medium text-[#5C564C] dark:text-slate-300 block mb-1">
                              {t('Bank Name', 'बैंक का नाम')}
                            </label>
                            <input
                              type="text"
                              value={destBankName}
                              onChange={(e) => setDestBankName(e.target.value)}
                              placeholder="HDFC / SBI / ICICI"
                              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#FCFBF7] dark:bg-slate-900 border border-[#DDD1B8] dark:border-slate-700 text-[#1D1D1F] dark:text-white"
                            />
                          </div>
                        )}
                      </div>

                      {refundMode !== 'UPI' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-[11px] font-medium text-[#5C564C] dark:text-slate-300 block mb-1">
                              {t('Account Number *', 'बैंक खाता नंबर *')}
                            </label>
                            <input
                              type="text"
                              value={destAcct}
                              onChange={(e) => setDestAcct(e.target.value)}
                              placeholder="Enter account number"
                              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#FCFBF7] dark:bg-slate-900 border border-[#DDD1B8] dark:border-slate-700 text-[#1D1D1F] dark:text-white tabular-nums"
                              required
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-medium text-[#5C564C] dark:text-slate-300 block mb-1">
                              IFSC Code
                            </label>
                            <input
                              type="text"
                              maxLength={11}
                              value={destIfsc}
                              onChange={(e) => setDestIfsc(e.target.value.toUpperCase())}
                              placeholder="HDFC0001024"
                              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#FCFBF7] dark:bg-slate-900 border border-[#DDD1B8] dark:border-slate-700 text-[#1D1D1F] dark:text-white uppercase tabular-nums"
                            />
                          </div>
                        </div>
                      )}

                      <div>
                        <label className="text-[11px] font-medium text-[#5C564C] dark:text-slate-300 block mb-1">
                          {t('Remark / Reason *', 'कारण *')}
                        </label>
                        <input
                          type="text"
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#FCFBF7] dark:bg-slate-900 border border-[#DDD1B8] dark:border-slate-700 text-[#1D1D1F] dark:text-white"
                          required
                        />
                      </div>

                      {formError && (
                        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{formError}</span>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full min-h-[42px] py-2 rounded-full bg-[#235E45] hover:bg-[#1C4D38] text-white font-medium text-[12.5px] inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {submitting
                            ? t('Submitting...', 'भेजा जा रहा है...')
                            : t('Submit Refund Request', 'रिफंड अनुरोध सबमिट करें')}
                        </span>
                      </button>
                    </form>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Calm Info Footer */}
      <div className="rounded-2xl bg-[#FCFBF7] dark:bg-slate-900 border border-[#E7DFCD] dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11.5px]">
        <div className="flex items-start gap-2">
          <Landmark className="w-4 h-4 text-[#235E45] shrink-0 mt-0.5" />
          <div>
            <strong className="font-semibold text-[#1D1D1F] dark:text-white block">
              {t('Instant Balance Sync', 'तुरंत लाइव अपडेट')}
            </strong>
            <span className="text-[#6B6456] dark:text-slate-400">
              {t('Updates automatically upon Admin verification', 'वेरिफाई होते ही बैलेंस दिखता है')}
            </span>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-[#235E45] shrink-0 mt-0.5" />
          <div>
            <strong className="font-semibold text-[#1D1D1F] dark:text-white block">
              {t('100% Trackable', '100% पारदर्शी')}
            </strong>
            <span className="text-[#6B6456] dark:text-slate-400">
              {t('Full UTR & receipt slip on every refund', 'हर रिफंड का UTR और रसीद')}
            </span>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <HelpCircle className="w-4 h-4 text-[#8B6A2A] shrink-0 mt-0.5" />
          <div>
            <strong className="font-semibold text-[#1D1D1F] dark:text-white block">
              {t('Need Assistance?', 'सहायता चाहिए?')}
            </strong>
            {onOpenSupport ? (
              <button
                type="button"
                onClick={onOpenSupport}
                className="text-[#235E45] dark:text-emerald-400 font-medium hover:underline"
              >
                {t('Contact RM Support →', 'RM सहायता से जुड़ें →')}
              </button>
            ) : (
              <span className="text-[#6B6456] dark:text-slate-400">
                {t('Reach our Accounts Desk anytime', 'अकाउंट्स टीम से संपर्क करें')}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
