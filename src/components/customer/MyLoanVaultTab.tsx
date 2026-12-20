import React, { useState, useEffect, useMemo } from 'react';
import {
  LendingPartnerName,
  LoanApplication,
  LoanRepaymentGateway,
  LoanRepaymentMethod,
  LoanRepaymentRecord,
  WebsiteCmsConfig,
} from '../../types/loan';
import { formatDate, formatINR } from '../../utils/formatters';
import {
  computeEmiDueReminderMeta,
  computeInterestScheduleMeta,
  computeKfsAndSchedule,
  deriveLoanAccountId,
  downloadLoanClosureNocPdf,
  downloadOfflineHdDocument,
  downloadOfficialPaymentReceiptPdf,
  downloadStatementOfAccountHd,
} from '../../utils/hdDocumentGenerator';
import { dispatchEmiDueReminderPush } from '../../utils/pushNotificationService';
import {
  getAppConfig,
  getLoanRepayments,
  getRegisteredClients,
  getWebsiteConfig,
  mergeLoanRepayments,
} from '../../utils/storage';
import { shouldShowRbi } from '../../utils/presentationFilter';
import { subscribeApplicationRepaymentsFromCloud } from '../../utils/cloudSync';
import { fetchVerifiedPaymentsApi } from '../../utils/webhookClient';
import { useLanguage } from '../../utils/i18n';
import { PartnerLogo } from '../common/BankLogos';
import { ActiveLoanServicingVault, CompanyDocFeePaymentCard } from './LoanReadinessAndServicing';
import { DisbursalReadinessBar } from './DisbursalReadinessBar';
import { PendingIssueFixCard } from './PendingIssueFixCard';
import { RepayNowModal } from './RepayNowModal';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BadgeCheck,
  Banknote,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  FileText,
  Landmark,
  Printer,
  Receipt,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

interface MyLoanVaultTabProps {
  myLoanApps: LoanApplication[];
  onAppUpdated?: (updated: LoanApplication) => void;
  onOpenPdf: (app: LoanApplication) => void;
  onOpenMyBalance?: () => void;
  onOpenDisbursalDesk?: () => void;
  onApplyTopUp?: (amount: number, partner: LendingPartnerName | 'Best Match') => void;
  onToast?: (msg: string) => void;
}

export const MyLoanVaultTab: React.FC<MyLoanVaultTabProps> = ({
  myLoanApps,
  onAppUpdated,
  onOpenPdf,
  onOpenMyBalance,
  onOpenDisbursalDesk,
  onApplyTopUp,
  onToast,
}) => {
  const { t } = useLanguage();
  const cms: WebsiteCmsConfig = getWebsiteConfig();
  const [selectedId, setSelectedId] = useState<string>(myLoanApps[0]?.id || '');
  const [copiedUtr, setCopiedUtr] = useState<boolean>(false);
  const [showFullSchedule, setShowFullSchedule] = useState<boolean>(false);
  const [repayments, setRepayments] = useState<LoanRepaymentRecord[]>(() =>
    myLoanApps[0] ? getLoanRepayments(myLoanApps[0].id) : []
  );
  const [repayModalState, setRepayModalState] = useState<{
    open: boolean;
    installmentNumber?: number;
  }>({ open: false });
  const [storageTick, setStorageTick] = useState<number>(0);

  useEffect(() => {
    if (!myLoanApps.some((a) => a.id === selectedId) && myLoanApps[0]) {
      setSelectedId(myLoanApps[0].id);
    }
  }, [myLoanApps, selectedId]);

  const selectedApp = myLoanApps.find((a) => a.id === selectedId) || myLoanApps[0];
  const activeAppId = selectedApp?.id || '';

  const linkedClient = useMemo(() => {
    if (!selectedApp) return undefined;
    const mob10 = (selectedApp.customer.mobile || '').replace(/\D/g, '').slice(-10);
    const em = (selectedApp.customer.email || '').trim().toLowerCase();
    return getRegisteredClients().find(
      (c) =>
        (selectedApp.ownerUid && c.ownerUid === selectedApp.ownerUid) ||
        (mob10.length === 10 && (c.phone || '').replace(/\D/g, '').slice(-10) === mob10) ||
        (em && (c.email || '').trim().toLowerCase() === em)
    );
  }, [selectedApp, storageTick]);

  const isRepaymentEnabled = Boolean(
    selectedApp &&
      (selectedApp.disbursalChecklist?.repaymentEnabledByAdmin !== undefined
        ? selectedApp.disbursalChecklist.repaymentEnabledByAdmin === true
        : linkedClient?.repaymentEnabledByAdmin === true)
  );

  useEffect(() => {
    if (!activeAppId) return;
    setRepayments(getLoanRepayments(activeAppId));

    const refreshFromStorage = () => {
      setRepayments(getLoanRepayments(activeAppId));
      setStorageTick((n) => n + 1);
    };
    window.addEventListener('vittriddhi_storage_update', refreshFromStorage);

    const unsubCloud = subscribeApplicationRepaymentsFromCloud(activeAppId, (cloudItems) => {
      if (cloudItems.length > 0) {
        mergeLoanRepayments(cloudItems);
        setRepayments(getLoanRepayments(activeAppId));
      }
    });

    void fetchVerifiedPaymentsApi(activeAppId).then((pgItems) => {
      const mapped: LoanRepaymentRecord[] = pgItems
        .filter((p) => p.feeType === 'repayment_installment')
        .map((p) => {
          const gwUpper = (p.gateway || 'RAZORPAY').toUpperCase();
          const normalizedGw: LoanRepaymentGateway =
            gwUpper === 'CASHFREE' || gwUpper === 'UDAAN-PG' ? gwUpper : 'RAZORPAY';
          const normalizedMethod: LoanRepaymentMethod =
            p.paymentMethod === 'UPI ID / Collect' ||
            p.paymentMethod === 'NetBanking' ||
            p.paymentMethod === 'Debit Card / eMandate'
              ? p.paymentMethod
              : 'UPI Intent';
          return {
            id: p.id,
            applicationId: p.applicationId,
            loanAccountId: p.loanAccountId || `UF-${p.applicationId.slice(-6)}`,
            amountInr: p.amountInr,
            repaymentMode: p.repaymentMode || 'single_emi',
            paymentMethod: normalizedMethod,
            gateway: normalizedGw,
            paymentId: p.paymentId,
            utr: p.utr,
            signatureVerified: p.signatureVerified,
            status: 'Captured',
            ...(p.installmentNumbers ? { installmentNumbers: p.installmentNumbers } : {}),
            ...(p.payerUpi ? { payerUpi: p.payerUpi } : {}),
            webhookEventId: p.webhookEventId || p.id,
            paidAt: p.verifiedAt,
          };
        });
      if (mapped.length > 0) {
        mergeLoanRepayments(mapped);
        setRepayments(getLoanRepayments(activeAppId));
      }
    });

    return () => {
      window.removeEventListener('vittriddhi_storage_update', refreshFromStorage);
      unsubCloud();
    };
  }, [activeAppId]);

  const paidInstallmentSet = useMemo(() => {
    const set = new Set<number>();
    if (selectedApp?.status === 'disbursed' && selectedApp.sanctionDetails) {
      const kfsTmp = computeKfsAndSchedule(selectedApp, cms);
      const tenure = kfsTmp.tenureMonths;
      const baselinePaid = Math.min(tenure, Math.min(3, Math.max(1, Math.floor(tenure / 6))));
      for (let i = 1; i <= baselinePaid; i += 1) {
        set.add(i);
      }
    }
    repayments.forEach((rep) => {
      (rep.installmentNumbers || []).forEach((n) => set.add(n));
    });
    return set;
  }, [selectedApp, cms, repayments]);

  useEffect(() => {
    if (!isRepaymentEnabled || !selectedApp || selectedApp.status !== 'disbursed' || !selectedApp.sanctionDetails) return;
    const kfsTmp = computeKfsAndSchedule(selectedApp, cms);
    if (paidInstallmentSet.size >= kfsTmp.tenureMonths) return;
    const dueMeta = computeEmiDueReminderMeta(selectedApp, paidInstallmentSet.size);
    if (dueMeta.isDueSoon || dueMeta.isEMandateAlert) {
      dispatchEmiDueReminderPush(selectedApp, dueMeta);
    }
  }, [isRepaymentEnabled, selectedApp, cms, paidInstallmentSet]);

  if (!selectedApp || !selectedApp.sanctionDetails) return null;

  const kfs = computeKfsAndSchedule(selectedApp, cms);
  const loanAccountId = deriveLoanAccountId(selectedApp);
  const scheduleMeta = computeInterestScheduleMeta(selectedApp);
  const dueReminderMeta = computeEmiDueReminderMeta(selectedApp, paidInstallmentSet.size);
  const isDisbursed = selectedApp.status === 'disbursed';
  const checklist = selectedApp.disbursalChecklist;

  const creditedAmount =
    selectedApp.sanctionDetails.disbursedAmount || kfs.netDisbursalAmount;
  const utrNumber =
    selectedApp.sanctionDetails.disbursementUtr || 'UTR-CONFIRMED';
  const targetBank =
    checklist?.disbursalBankName || selectedApp.financials.salaryCreditBank;
  const targetAcct =
    checklist?.bankAccountNumberMasked ||
    (checklist?.bankAccountLast4 ? `XXXX${checklist.bankAccountLast4}` : 'Account Not Linked');
  const targetIfsc = checklist?.ifscCode || '';

  const totalRepaidViaPg = repayments.reduce((sum, r) => sum + (Number(r.amountInr) || 0), 0);

  const handleCopyUtr = () => {
    if (navigator.clipboard && utrNumber) {
      void navigator.clipboard.writeText(utrNumber);
      setCopiedUtr(true);
      setTimeout(() => setCopiedUtr(false), 2000);
    }
  };

  // Disbursal readiness checks (when approved, awaiting final release)
  const docFeeEnabled = Boolean(
    checklist?.docFeeEnabledByAdmin === true ||
      getAppConfig().enableDocFeePaymentPage === true ||
      checklist?.docFeeStatus === 'Verified Paid' ||
      checklist?.docFeeStatus === 'Under Verification'
  );
  const docFeeDone = checklist?.docFeeStatus === 'Verified Paid';
  const docFeeSubmitted = checklist?.docFeeStatus === 'Under Verification';
  const kfsSigned = Boolean(checklist?.sanctionAcceptedAt);
  const bankVerified = Boolean(checklist?.pennyDropVerified);
  const mandateDone = checklist?.eMandateStatus === 'Verified Active';
  const totalFormalities = docFeeEnabled ? 4 : 3;
  const completedFormalities = (
    docFeeEnabled
      ? [docFeeDone, kfsSigned, bankVerified, mandateDone]
      : [kfsSigned, bankVerified, mandateDone]
  ).filter(Boolean).length;

  const visibleInstallments = showFullSchedule
    ? kfs.fullSchedule.slice(0, 12)
    : kfs.fullSchedule.slice(0, 4);

  const isLoanFullyClosed =
    isDisbursed &&
    (paidInstallmentSet.size >= kfs.tenureMonths || totalRepaidViaPg >= kfs.totalRepaymentAmount);
  const eligibleTopUp = isDisbursed && !isLoanFullyClosed && paidInstallmentSet.size >= 2;
  const topUpLimit = Math.min(
    300000,
    Math.max(25000, Math.round((kfs.principal * 0.45) / 5000) * 5000)
  );
  const eMandateStatus = checklist?.eMandateStatus;

  return (
    <div className="my-loan-sf-pro space-y-5">
      {/* Multi-loan Switcher (shown only when borrower has 2+ loans) */}
      {myLoanApps.length > 1 && (
        <div className="bg-[#FAF6EC] dark:bg-slate-900 rounded-2xl border border-[#E5DAC2] dark:border-slate-800 p-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[#665C48] dark:text-slate-400 px-1">
            {t('Loan Account:', 'लोन खाता चुनें:')}
          </span>
          {myLoanApps.map((a) => {
            const active = a.id === selectedApp.id;
            const itemLoanId = deriveLoanAccountId(a);
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setSelectedId(a.id)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 border ${
                  active
                    ? 'bg-[#8B6A2A] dark:bg-[#C6A254] text-white dark:text-slate-950 border-[#7A5C22] dark:border-[#C6A254]'
                    : 'bg-[#FCFBF6] dark:bg-slate-800 text-[#3F3A30] dark:text-slate-300 border-[#E5DAC2] dark:border-slate-700 hover:bg-[#F3ECD9] dark:hover:bg-slate-700'
                }`}
              >
                <span className="font-mono">{itemLoanId}</span>
                <span>·</span>
                <span className="tabular-nums">
                  {formatINR(a.sanctionDetails?.sanctionedAmount || a.loanRequest.requestedAmount)}
                </span>
                <span className="text-[10px] opacity-80">
                  {a.status === 'disbursed' ? 'Active' : 'Sanctioned'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* ==================== ADMIN-HIGHLIGHTED PENDING ISSUE FIX ==================== */}
      <PendingIssueFixCard
        app={selectedApp}
        lang={t('en', 'hi') === 'hi' ? 'hi' : 'en'}
        onUpdated={(updated) => onAppUpdated?.(updated || selectedApp)}
      />

      {/* ==================== 1-SCREEN DISBURSAL READINESS SUMMARY ==================== */}
      <DisbursalReadinessBar
        app={selectedApp}
        appConfig={getAppConfig()}
        lang={t('en', 'hi') === 'hi' ? 'hi' : 'en'}
      />

      {/* ==================== MAIN LOAN ACCOUNT SUMMARY CARD (CALM GHEE / IVORY PRIVATE-BANK PASSBOOK) ==================== */}
      <div className="rounded-3xl bg-gradient-to-br from-[#FBF8EE] via-[#F7F2E4] to-[#EFE6D2] dark:from-[#161B22] dark:via-[#181E26] dark:to-[#1F242B] text-[#1E242B] dark:text-slate-100 border border-[#DFD2B5] dark:border-[#3A352A] shadow-sm overflow-hidden">
        <div className="p-5 sm:p-6 space-y-5">
          {/* Header Row: Partner, Account ID & Status */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="bg-white dark:bg-slate-900 rounded-xl p-1.5 border border-[#E5DAC2] dark:border-slate-700 shrink-0 shadow-2xs">
                <PartnerLogo partner={selectedApp.assignedPartner} size="sm" variant="icon" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#7A6232] dark:text-[#D4B878] font-semibold">
                  <span>{selectedApp.loanRequest.loanType}</span>
                  <span aria-hidden="true" className="text-[#C7B896]">·</span>
                  <span className="font-mono text-[#524A3B] dark:text-slate-300">{loanAccountId}</span>
                </div>
                <h2 className="text-base sm:text-xl font-extrabold text-[#1E242B] dark:text-white truncate tracking-tight">
                  {selectedApp.assignedPartner}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                  isDisbursed
                    ? 'bg-[#EAF3ED] dark:bg-emerald-950/60 border-[#BFD8C8] dark:border-emerald-700/70 text-[#21593F] dark:text-emerald-300'
                    : 'bg-[#F8EFE0] dark:bg-amber-950/50 border-[#E2CDA3] dark:border-amber-700/60 text-[#7A5918] dark:text-amber-200'
                }`}
              >
                {isDisbursed ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('Active Loan · Disbursed', 'एक्टिव लोन · बैंक में जमा')}</span>
                  </>
                ) : (
                  <>
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('Sanctioned · Disbursal Pending', 'स्वीकृत · डिस्बर्सल बाकी')}</span>
                  </>
                )}
              </span>
            </div>
          </div>

          {/* Primary Financial Figures: Principal + EMI + Rate/Tenure + Next EMI Date */}
          <div className="rounded-2xl bg-[#FCFBF7] dark:bg-slate-900/75 border border-[#E6DAC0] dark:border-[#3A352A] p-4 sm:p-5 grid grid-cols-2 lg:grid-cols-4 gap-4 shadow-2xs">
            <div>
              <span className="text-[11px] font-medium text-[#6C6353] dark:text-slate-400 block">
                {isDisbursed
                  ? t('Active Loan Principal', 'कुल लोन राशि')
                  : t('Sanctioned Limit', 'स्वीकृत लोन सीमा')}
              </span>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-xs font-semibold text-[#21593F] dark:text-emerald-400">₹</span>
                <strong className="financial-amount text-xl sm:text-2xl text-[#21593F] dark:text-emerald-300 tracking-tight">
                  {formatINR(kfs.principal).replace(/^₹\s*/, '')}
                </strong>
              </div>
            </div>

            <div>
              <span className="text-[11px] font-medium text-[#6C6353] dark:text-slate-400 block">
                {t('Monthly EMI', 'मासिक किस्त (EMI)')}
              </span>
              <strong className="financial-amount text-lg sm:text-xl text-[#1E242B] dark:text-white mt-1 block">
                {formatINR(kfs.monthlyEmi)}
                <span className="text-xs font-medium text-[#7A7160] dark:text-slate-400">/mo</span>
              </strong>
            </div>

            <div>
              <span className="text-[11px] font-medium text-[#6C6353] dark:text-slate-400 block">
                {t('Rate & Tenure', 'ब्याज दर व अवधि')}
              </span>
              <strong className="financial-amount text-base sm:text-lg text-[#7C5D1E] dark:text-[#D9BD7D] mt-1 block">
                {kfs.roi.toFixed(2)}% <span className="text-xs text-[#6C6353] dark:text-slate-300">· {kfs.tenureMonths}m</span>
              </strong>
            </div>

            <div>
              <span className="text-[11px] font-medium text-[#6C6353] dark:text-slate-400 flex items-center gap-1">
                <CalendarClock className="w-3 h-3 text-[#8B6A2A] dark:text-[#D4B878] shrink-0" />
                <span>
                  {isDisbursed
                    ? t('Next EMI Due', 'अगली EMI तारीख')
                    : t('First EMI Cycle', 'पहली EMI तारीख')}
                </span>
              </span>
              <strong className="text-base sm:text-lg font-bold font-mono text-[#1E242B] dark:text-white tabular-nums mt-1 block">
                {isDisbursed ? dueReminderMeta.dueDateLabel : scheduleMeta.firstEmiDueDate}
              </strong>
              {isDisbursed && !isLoanFullyClosed && (
                <span
                  className={`text-[10px] font-semibold mt-0.5 block tabular-nums ${
                    dueReminderMeta.isDueToday || dueReminderMeta.daysUntilDue < 0
                      ? 'text-[#9E3A32] dark:text-rose-300'
                      : dueReminderMeta.isDueSoon
                      ? 'text-[#8C6218] dark:text-amber-300'
                      : 'text-[#2C684C] dark:text-emerald-300'
                  }`}
                >
                  {dueReminderMeta.isDueToday
                    ? t(`EMI #${dueReminderMeta.nextEmiNumber} Due Today`, `EMI #${dueReminderMeta.nextEmiNumber} आज देय`)
                    : dueReminderMeta.daysUntilDue < 0
                    ? t(
                        `EMI #${dueReminderMeta.nextEmiNumber} Overdue ${Math.abs(dueReminderMeta.daysUntilDue)}d`,
                        `EMI #${dueReminderMeta.nextEmiNumber} ${Math.abs(dueReminderMeta.daysUntilDue)} दिन बाकी`
                      )
                    : t(
                        `EMI #${dueReminderMeta.nextEmiNumber} in ${dueReminderMeta.daysUntilDue}d · Auto-Debit`,
                        `EMI #${dueReminderMeta.nextEmiNumber} · ${dueReminderMeta.daysUntilDue} दिन में`
                      )}
                </span>
              )}
            </div>
          </div>

          {/* Secondary Strip: Cost Breakup + Linked Bank + Primary Action */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs pt-2 border-t border-[#E2D6BA] dark:border-slate-700/70">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#5A5243] dark:text-slate-300">
              <span>
                {t('Net Bank Credit:', 'बैंक में प्राप्त राशि:')}{' '}
                <strong className="financial-amount text-[#1E242B] dark:text-white">
                  {formatINR(isDisbursed ? creditedAmount : kfs.netDisbursalAmount)}
                </strong>
              </span>
              <span aria-hidden="true" className="text-[#C7B896] hidden sm:inline">·</span>
              <span>
                {t('Total Interest:', 'कुल ब्याज:')}{' '}
                <strong className="financial-amount text-[#1E242B] dark:text-slate-100">
                  {formatINR(kfs.totalInterestPayable)}
                </strong>
              </span>
              <span aria-hidden="true" className="text-[#C7B896] hidden sm:inline">·</span>
              <span>
                {t('Bank A/C:', 'बैंक खाता:')}{' '}
                <strong className="font-mono text-[#6E521C] dark:text-[#D9BD7D]">
                  {targetBank} ({targetAcct})
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isRepaymentEnabled && (
                <button
                  type="button"
                  onClick={() => setRepayModalState({ open: true })}
                  className="min-h-[40px] px-4 py-2 bg-[#235E45] hover:bg-[#1C4D38] text-white font-bold text-xs rounded-xl inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors shadow-2xs"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>{t('Repay Now', 'अभी किस्त भरें')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenPdf(selectedApp)}
                className="min-h-[40px] px-4 py-2 bg-[#8B6A2A] hover:bg-[#755720] dark:bg-[#C6A254] dark:hover:bg-[#B89344] text-white dark:text-slate-950 font-bold text-xs rounded-xl inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors shadow-2xs"
              >
                <Printer className="w-4 h-4" />
                <span>{t('Sanction & KFS PDF', 'सैंक्शन व KFS PDF')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ==================== NPCI e-MANDATE ALERT BANNER (BOUNCED / PENDING AUTH) ==================== */}
      {(eMandateStatus === 'Bounced' || eMandateStatus === 'Pending Auth') && (
        <div
          className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
            eMandateStatus === 'Bounced'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-950 dark:text-rose-200'
              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                eMandateStatus === 'Bounced'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            />
            <div className="min-w-0 space-y-0.5">
              <strong className="font-extrabold block text-sm">
                {eMandateStatus === 'Bounced'
                  ? t(
                      'NPCI Auto-Debit / e-Mandate Bounced · Action Needed',
                      'NPCI ऑटो-डेबिट (e-Mandate) बाउंस हुआ · तुरंत भुगतान करें'
                    )
                  : t(
                      'NPCI e-Mandate / UPI AutoPay Auth Pending',
                      'NPCI e-Mandate / UPI AutoPay अप्रूवल बाकी है'
                    )}
              </strong>
              <p className="text-[11px] opacity-90">
                {eMandateStatus === 'Bounced'
                  ? checklist?.eMandateBounceReason ||
                    (isRepaymentEnabled
                      ? 'Auto-debit mandate presentation failed. Please pay via UPI now to protect your CIBIL score and avoid overdue charges.'
                      : 'Auto-debit mandate presentation failed. Please re-authorize UPI AutoPay / e-NACH inside Disbursal Steps.')
                  : `Method: ${checklist?.eMandateMethod || 'NPCI e-NACH'}${
                      checklist?.eMandateUmn ? ` · UMN ${checklist.eMandateUmn}` : ''
                    }.${isRepaymentEnabled ? ' Complete authorization or pay directly below.' : ' Complete authorization inside Disbursal Steps.'}`}
              </p>
            </div>
          </div>
          {isRepaymentEnabled && (
            <button
              type="button"
              onClick={() => setRepayModalState({ open: true })}
              className={`min-h-[38px] px-4 py-2 rounded-xl font-black text-xs shrink-0 inline-flex items-center gap-1.5 ${
                eMandateStatus === 'Bounced'
                  ? 'bg-rose-600 hover:bg-rose-500 text-white'
                  : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>{t('Pay via UPI Now', 'अभी UPI से भरें')}</span>
            </button>
          )}
        </div>
      )}

      {/* ==================== LOAN CLOSURE ZERO-BALANCE NOC CERTIFICATE BANNER ==================== */}
      {isLoanFullyClosed && (
        <div className="rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-100/80 dark:from-emerald-950/60 dark:to-teal-950/50 border border-emerald-300 dark:border-emerald-700 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div className="space-y-0.5 text-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 block">
                {t('All Installments Cleared · Zero Balance', 'सभी किस्तें पूर्ण · शून्य बकाया')}
              </span>
              <strong className="text-sm sm:text-base font-black text-emerald-950 dark:text-white block">
                {t('Official Loan Closure NOC Ready', 'लोन क्लोजर NOC सर्टिफिकेट तैयार है')}
              </strong>
              <p className="text-[11px] text-emerald-900 dark:text-emerald-200">
                {t(
                  'Download your signed No Objection Certificate (NOC) & zero-dues confirmation for CIBIL & banking records.',
                  'CIBIL और बैंक रिकॉर्ड के लिए अपना आधिकारिक नो-ऑब्जेक्शन सर्टिफिकेट (NOC PDF) डाउनलोड करें।'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              downloadLoanClosureNocPdf(
                selectedApp,
                cms,
                totalRepaidViaPg || kfs.totalRepaymentAmount,
                repayments[0]?.utr || utrNumber
              );
              onToast?.(t('Official Loan Closure NOC downloaded!', 'आधिकारिक लोन क्लोजर NOC डाउनलोड हो गया!'));
            }}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>{t('Download Closure NOC PDF', 'NOC सर्टिफिकेट PDF डाउनलोड')}</span>
          </button>
        </div>
      )}

      {/* ==================== PRE-APPROVED INSTANT TOP-UP LOAN OFFER ==================== */}
      {eligibleTopUp && onApplyTopUp && (
        <div className="rounded-2xl bg-gradient-to-r from-[#FAF6EC] via-[#F7F1E2] to-[#F1E8D2] dark:from-slate-900 dark:via-slate-900 dark:to-[#242018] border border-[#DFD1B1] dark:border-[#4A4131] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#EFE4CA] dark:bg-[#3A3122] text-[#7A5918] dark:text-[#D9BD7D] flex items-center justify-center shrink-0 border border-[#DFCFA8] dark:border-[#524632]">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="space-y-0.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-md bg-[#EAF3ED] dark:bg-emerald-950/60 border border-[#BFD8C8] dark:border-emerald-700 text-[#21593F] dark:text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
                  {t('Pre-Approved Loyalty Offer', 'प्री-अप्रूव्ड टॉप-अप ऑफर')}
                </span>
                <span className="text-[11px] font-semibold text-[#6C5C3E] dark:text-slate-300">
                  {paidInstallmentSet.size} {t('EMIs Paid On-Time', 'किस्तें समय पर भरीं')}
                </span>
              </div>
              <strong className="text-sm sm:text-base font-extrabold text-[#1E242B] dark:text-white block">
                {t(
                  `Instant Top-Up Limit Unlocked: ${formatINR(topUpLimit)}`,
                  `तुरंत ${formatINR(topUpLimit)} तक का टॉप-अप लोन उपलब्ध`
                )}
              </strong>
              <p className="text-[11px] text-[#5E5545] dark:text-slate-300">
                {t(
                  `Zero branch visit · Fast-track appraisal via ${selectedApp.assignedPartner} on your active repayment track record.`,
                  `${selectedApp.assignedPartner} के साथ समय पर EMI भुगतान के आधार पर बिना दस्तावेज़ झंझट अतिरिक्त लोन पाएं।`
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              onApplyTopUp(
                topUpLimit,
                selectedApp.assignedPartner === 'Unassigned' ? 'Best Match' : selectedApp.assignedPartner
              )
            }
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#8B6A2A] hover:bg-[#755720] dark:bg-[#C6A254] dark:hover:bg-[#B89344] text-white dark:text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
          >
            <span>{t(`Claim ${formatINR(topUpLimit)} Top-Up`, `${formatINR(topUpLimit)} टॉप-अप लें`)}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ==================== QUICK REPAYMENT GATEWAY RECEIPTS (ADMIN REPAYMENT ENABLED ONLY) ==================== */}
      {isRepaymentEnabled && repayments.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-emerald-300 dark:border-emerald-800/80 p-4 sm:p-5 space-y-3 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <BadgeCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                  {t('Verified Repayment Receipts (PG Webhook)', 'सत्यापित किस्त भुगतान रसीदें')}
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {repayments.length} {t('installment(s) captured', 'किस्तें सत्यापित')} ·{' '}
                  <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                    {formatINR(totalRepaidViaPg)}
                  </strong>{' '}
                  {t('repaid', 'जमा')}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRepayModalState({ open: true })}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1.5 self-start sm:self-auto"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>{t('Pay Next Installment', 'अगली किस्त भरें')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {repayments.slice(0, 4).map((rep) => {
              return (
                <div
                  key={rep.id}
                  className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <strong className="font-mono font-black text-emerald-900 dark:text-emerald-300">
                        {formatINR(rep.amountInr)}
                      </strong>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold">
                        {rep.gateway} ✓
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-700 dark:text-slate-300 block truncate">
                      {rep.installmentNumbers?.length
                        ? `EMI #${rep.installmentNumbers.join(', #')}`
                        : 'Part-Prepayment'}{' '}
                      · UTR <span className="font-mono font-semibold">{rep.utr}</span>
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                      {formatDate(rep.paidAt)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      downloadOfficialPaymentReceiptPdf(selectedApp, cms, rep);
                      onToast?.(t('Official Tax Payment Receipt downloaded!', 'आधिकारिक भुगतान टैक्स रसीद डाउनलोड हो गई!'));
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-bold text-[10px] inline-flex items-center gap-1 shrink-0 hover:bg-emerald-50"
                  >
                    <Receipt className="w-3 h-3" />
                    <span>Tax PDF</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== SECTION A: IF APPROVED (PRE-DISBURSAL ACTION & LOAN DETAILS) ==================== */}
      {!isDisbursed && (
        <div className="bg-[#FCFBF7] dark:bg-slate-900 rounded-2xl border border-[#E6DAC0] dark:border-slate-800 p-5 space-y-4 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#1E242B] dark:text-white">
                <Landmark className="w-4 h-4 text-[#8B6A2A] dark:text-[#D4B878] shrink-0" />
                <span>
                  {t(
                    `Disbursal Readiness (${completedFormalities}/${totalFormalities} Formalities Completed)`,
                    `बैंक ट्रांसफर की तैयारी (${completedFormalities}/${totalFormalities} चरण पूरे)`
                  )}
                </span>
              </div>
              <p className="text-xs text-[#5E5545] dark:text-slate-300 leading-relaxed">
                {checklist?.transferEnabledByAdmin
                  ? t(
                      `Your sanctioned balance of ${formatINR(kfs.principal)} is unlocked for direct bank transfer.`,
                      `${formatINR(kfs.principal)} का बैलेंस सीधे बैंक में ट्रांसफर करने के लिए तैयार है।`
                    )
                  : docFeeEnabled
                  ? t(
                      'Complete the remaining formal steps (₹999 Stamp Fee, KFS OTP e-Sign, Bank A/C check & NPCI e-Mandate) to credit funds to your bank account.',
                      'बैंक खाते में पैसा पाने के लिए नीचे दिए बचे हुए औपचारिक चरण (₹999 स्टांप फीस, KFS ई-साइन, बैंक खाता व e-Mandate) पूरे करें।'
                    )
                  : t(
                      'Complete the remaining formal steps (KFS OTP e-Sign, Bank A/C check & NPCI e-Mandate) to credit funds to your bank account.',
                      'बैंक खाते में पैसा पाने के लिए नीचे दिए बचे हुए औपचारिक चरण (KFS ई-साइन, बैंक खाता व e-Mandate) पूरे करें।'
                    )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onOpenDisbursalDesk && (
                <button
                  type="button"
                  onClick={onOpenDisbursalDesk}
                  className="min-h-[42px] px-4 py-2 bg-[#8B6A2A] hover:bg-[#755720] dark:bg-[#C6A254] dark:hover:bg-[#B89344] text-white dark:text-slate-950 font-bold text-xs rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shadow-2xs"
                >
                  <span>{t('Complete Disbursal Steps →', 'डिस्बर्सल चरण पूरे करें →')}</span>
                </button>
              )}
              {onOpenMyBalance && (
                <button
                  type="button"
                  onClick={onOpenMyBalance}
                  className="min-h-[42px] px-3.5 py-2 bg-[#F3ECE0] dark:bg-slate-800 hover:bg-[#EAE0CE] dark:hover:bg-slate-700 border border-[#DFD2B5] dark:border-slate-700 text-[#2E2920] dark:text-white font-bold text-xs rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Banknote className="w-4 h-4 text-[#235E45] dark:text-emerald-400" />
                  <span>{t('Loan Escrow Balance', 'बैलेंस ट्रांसफर')}</span>
                </button>
              )}
            </div>
          </div>

          <div className={`grid grid-cols-2 ${docFeeEnabled ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-2.5 text-xs`}>
            {[
              ...(docFeeEnabled
                ? [
                    {
                      label: t('1. Stamp QR Fee (₹999)', '1. ₹999 स्टांप फीस'),
                      status: docFeeDone
                        ? t('Verified ✓', 'सत्यापित ✓')
                        : docFeeSubmitted
                        ? t('Under Review', 'जांच में')
                        : t('Pending', 'बाकी'),
                      done: docFeeDone,
                      warn: docFeeSubmitted,
                    },
                  ]
                : []),
              {
                label: shouldShowRbi(getWebsiteConfig())
                  ? t(docFeeEnabled ? '2. RBI KFS e-Sign' : '1. RBI KFS e-Sign', docFeeEnabled ? '2. RBI KFS ई-साइन' : '1. RBI KFS ई-साइन')
                  : t(docFeeEnabled ? '2. KFS Agreement e-Sign' : '1. KFS Agreement e-Sign', docFeeEnabled ? '2. KFS ई-साइन' : '1. KFS ई-साइन'),
                status: kfsSigned ? t('Signed ✓', 'साइन हुआ ✓') : t('Pending', 'बाकी'),
                done: kfsSigned,
                warn: false,
              },
              {
                label: t(docFeeEnabled ? '3. Bank A/C Penny Drop' : '2. Bank A/C Penny Drop', docFeeEnabled ? '3. बैंक खाता जांच' : '2. बैंक खाता जांच'),
                status: bankVerified ? t('Verified ✓', 'सत्यापित ✓') : t('Pending', 'बाकी'),
                done: bankVerified,
                warn: false,
              },
              {
                label: t(docFeeEnabled ? '4. NPCI e-Mandate' : '3. NPCI e-Mandate', docFeeEnabled ? '4. NPCI ई-मैंडेट' : '3. NPCI ई-मैंडेट'),
                status: mandateDone ? t('Active ✓', 'सक्रिय ✓') : t('Pending', 'बाकी'),
                done: mandateDone,
                warn: false,
              },
            ].map((item) => (
              <div
                key={item.label}
                className={`p-3 rounded-xl border ${
                  item.done
                    ? 'bg-[#EAF3ED] dark:bg-emerald-950/35 border-[#BFD8C8] dark:border-emerald-800'
                    : item.warn
                    ? 'bg-[#FBF3DF] dark:bg-amber-950/35 border-[#E6D1A2] dark:border-amber-800'
                    : 'bg-[#F6F1E6] dark:bg-slate-800/60 border-[#E5DAC2] dark:border-slate-700'
                }`}
              >
                <span className="text-[11px] font-semibold text-[#5E5545] dark:text-slate-300 block truncate">
                  {item.label}
                </span>
                <strong
                  className={`text-xs font-extrabold block mt-0.5 ${
                    item.done
                      ? 'text-[#21593F] dark:text-emerald-400'
                      : item.warn
                      ? 'text-[#87611A] dark:text-amber-300'
                      : 'text-[#3F3A30] dark:text-slate-300'
                  }`}
                >
                  {item.status}
                </strong>
              </div>
            ))}
          </div>

          {docFeeEnabled && !docFeeDone && (
            <div className="pt-2">
              <CompanyDocFeePaymentCard
                app={selectedApp}
                onUpdated={(updated) => onAppUpdated?.(updated)}
                onToast={onToast}
              />
            </div>
          )}
        </div>
      )}

      {/* ==================== SECTION B: IF DISBURSED (BANK CREDIT RECEIPT + OFFICIAL PDFs) ==================== */}
      {isDisbursed && (
        <div className="bg-[#FCFBF7] dark:bg-slate-900 rounded-2xl border border-[#E6DAC0] dark:border-slate-800 p-5 space-y-4 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#1E242B] dark:text-white">
              <ShieldCheck className="w-4 h-4 text-[#235E45] dark:text-emerald-400 shrink-0" />
              <span>{t('Bank Disbursal & Official Loan Documents', 'बैंक ट्रांसफर रसीद व आधिकारिक PDF')}</span>
            </div>
            <span className="text-[11px] font-mono text-[#6C6353] dark:text-slate-400">
              {t('Maturity Date:', 'अंतिम किस्त:')} {scheduleMeta.maturityDate}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-[#F6F1E6] dark:bg-slate-800/60 border border-[#E5DAC2] dark:border-slate-700">
              <span className="text-[11px] text-[#6C6353] dark:text-slate-400 block">
                {t('Credited Bank Account', 'क्रेडिट बैंक खाता')}
              </span>
              <strong className="font-bold text-[#1E242B] dark:text-white block mt-0.5 truncate">
                {targetBank}
              </strong>
              <span className="font-mono text-[11px] text-[#5E5545] dark:text-slate-400 block truncate">
                {targetAcct}
                {targetIfsc ? ` · ${targetIfsc}` : ''}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F6F1E6] dark:bg-slate-800/60 border border-[#E5DAC2] dark:border-slate-700">
              <span className="text-[11px] text-[#6C6353] dark:text-slate-400 block">
                {t('NEFT / RTGS Bank UTR', 'बैंक UTR नंबर')}
              </span>
              <div className="flex items-center justify-between gap-2 mt-0.5">
                <strong className="font-mono font-bold text-[#21593F] dark:text-emerald-400 truncate">
                  {utrNumber}
                </strong>
                <button
                  type="button"
                  onClick={handleCopyUtr}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-[#DDD1B7] dark:border-slate-700 text-[#3F3A30] dark:text-slate-200 font-bold text-[10px] inline-flex items-center gap-1 shrink-0 hover:bg-[#FAF6EC]"
                >
                  {copiedUtr ? <Check className="w-3 h-3 text-[#21593F]" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedUtr ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F6F1E6] dark:bg-slate-800/60 border border-[#E5DAC2] dark:border-slate-700">
              <span className="text-[11px] text-[#6C6353] dark:text-slate-400 block">
                {t('Sanction Letter Ref', 'सैंक्शन लेटर नंबर')}
              </span>
              <strong className="font-mono text-[#1E242B] dark:text-white block mt-0.5 truncate">
                {selectedApp.sanctionDetails.sanctionLetterNo}
              </strong>
              <span className="text-[11px] text-[#6C6353] dark:text-slate-400 block">
                {t('Auto-Debit Active', 'ऑटो-डेबिट सक्रिय')}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onOpenPdf(selectedApp)}
              className="min-h-[40px] px-4 py-2 bg-[#8B6A2A] hover:bg-[#755720] dark:bg-[#C6A254] dark:hover:bg-[#B89344] text-white dark:text-slate-950 text-xs font-bold rounded-xl inline-flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>{t('Sanction & KFS PDF', 'सैंक्शन व KFS PDF')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                downloadOfflineHdDocument(selectedApp, cms);
                onToast?.('Official Disbursal Advice downloaded!');
              }}
              className="min-h-[40px] px-3.5 py-2 bg-[#EAF3ED] dark:bg-emerald-950/60 hover:bg-[#DFECE3] border border-[#BFD8C8] dark:border-emerald-700 text-[#21593F] dark:text-emerald-300 text-xs font-bold rounded-xl inline-flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              <span>{t('Disbursal Advice', 'डिस्बर्सल रसीद')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                downloadStatementOfAccountHd(selectedApp, cms, 1);
                onToast?.('Official Statement of Account downloaded!');
              }}
              className="min-h-[40px] px-3.5 py-2 bg-[#F3ECE0] dark:bg-slate-800 hover:bg-[#EAE0CE] border border-[#DFD2B5] dark:border-slate-700 text-[#3F3A30] dark:text-slate-200 text-xs font-bold rounded-xl inline-flex items-center gap-1.5"
            >
              <FileText className="w-4 h-4" />
              <span>{t('Statement (SOA)', 'स्टेटमेंट PDF')}</span>
            </button>
          </div>
        </div>
      )}

      {/* ==================== SECTION C: REPAYMENT & EMI SCHEDULE TABLE (ADMIN REPAYMENT ENABLED ONLY) ==================== */}
      {isRepaymentEnabled && (
      <div className="bg-[#FCFBF7] dark:bg-slate-900 rounded-2xl border border-[#E6DAC0] dark:border-slate-800 overflow-hidden shadow-2xs">
        <div className="px-5 py-3.5 border-b border-[#EAE0CA] dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs sm:text-sm font-extrabold text-[#1E242B] dark:text-white">
              {t('Monthly EMI Repayment Schedule', 'मासिक किस्त (EMI) शेड्यूल')}
            </h3>
            <span className="text-[11px] text-[#6C6353] dark:text-slate-400">
              {t(
                `Total Payable: ${formatINR(kfs.totalRepaymentAmount)} (${kfs.tenureMonths} EMIs of ${formatINR(kfs.monthlyEmi)})`,
                `कुल देय राशि: ${formatINR(kfs.totalRepaymentAmount)} (${kfs.tenureMonths} किस्तें · ${formatINR(kfs.monthlyEmi)}/माह)`
              )}
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setRepayModalState({ open: true })}
              className="min-h-[34px] px-3 py-1.5 bg-[#235E45] hover:bg-[#1C4D38] text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>{t('Repay Now', 'अभी भरें')}</span>
            </button>
            {kfs.fullSchedule.length > 4 && (
              <button
                type="button"
                onClick={() => setShowFullSchedule((v) => !v)}
                className="text-xs font-bold text-[#8B6A2A] dark:text-[#D4B878] hover:underline inline-flex items-center gap-1 shrink-0"
              >
                <span>{showFullSchedule ? t('Show Less', 'कम देखें') : t('Show 12 EMIs', '12 किस्तें देखें')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5EFE1] dark:bg-slate-800/70 text-[11px] text-[#665C48] dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-semibold">EMI #</th>
                <th className="px-4 py-2.5 font-semibold">{t('Principal', 'मूलधन')}</th>
                <th className="px-4 py-2.5 font-semibold">{t('Interest', 'ब्याज')}</th>
                <th className="px-4 py-2.5 font-semibold">{t('Total EMI', 'कुल EMI')}</th>
                <th className="px-4 py-2.5 font-semibold">{t('Balance Left', 'शेष मूलधन')}</th>
                <th className="px-4 py-2.5 font-semibold text-right">{t('Action', 'भुगतान')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDE4CF] dark:divide-slate-800 font-mono tabular-nums">
              {visibleInstallments.map((row) => {
                const isRowPaid = paidInstallmentSet.has(row.month);
                return (
                  <tr key={row.month} className="hover:bg-[#F7F1E2]/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-bold text-[#3F3A30] dark:text-slate-300">
                      #{row.month}
                    </td>
                    <td className="px-4 py-2.5 text-[#4A4338] dark:text-slate-300">
                      {formatINR(row.principalComponent)}
                    </td>
                    <td className="px-4 py-2.5 text-[#6C6353] dark:text-slate-400">
                      {formatINR(row.interestComponent)}
                    </td>
                    <td className="px-4 py-2.5 font-bold text-[#1E242B] dark:text-white">
                      {formatINR(row.emi)}
                    </td>
                    <td className="px-4 py-2.5 text-[#5E5545] dark:text-slate-300">
                      {formatINR(row.closingBalance)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-sans">
                      {isRowPaid ? (
                        <span className="px-2 py-0.5 rounded bg-[#EAF3ED] dark:bg-emerald-950/70 border border-[#BFD8C8] dark:border-emerald-800 text-[#21593F] dark:text-emerald-300 text-[10px] font-bold">
                          Paid ✓
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setRepayModalState({ open: true, installmentNumber: row.month })
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#235E45] hover:bg-[#1C4D38] text-white text-[10px] font-bold"
                        >
                          {t('Pay', 'भरें')}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Interactive EMI Pay / Statement / Foreclosure Tools when Disbursed */}
      {isDisbursed && (
        <ActiveLoanServicingVault
          app={selectedApp}
          repayments={repayments}
          repaymentEnabled={isRepaymentEnabled}
          onOpenRepayModal={
            isRepaymentEnabled
              ? (emiNo) => setRepayModalState({ open: true, installmentNumber: emiNo })
              : undefined
          }
        />
      )}

      {/* Repay Now Quick Installment Modal */}
      {isRepaymentEnabled && repayModalState.open && (
        <RepayNowModal
          app={selectedApp}
          cms={cms}
          paidInstallmentSet={paidInstallmentSet}
          initialInstallmentNumber={repayModalState.installmentNumber}
          onClose={() => setRepayModalState({ open: false })}
          onRepaymentCaptured={() => {
            setRepayments(getLoanRepayments(selectedApp.id));
            onAppUpdated?.(selectedApp);
          }}
          onToast={onToast}
        />
      )}
    </div>
  );
};
