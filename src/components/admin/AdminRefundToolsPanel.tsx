import React, { useMemo, useState } from 'react';
import {
  LoanApplication,
  RefundFeeType,
  RefundMode,
  RefundRecord,
  RefundStatus,
} from '../../types/loan';
import { formatDate, formatINR } from '../../utils/formatters';
import {
  buildRefundWhatsAppHref,
  collectAllRefundRecords,
  computeRefundBreakdown,
  detectPaidFeesForApp,
  downloadRefundVoucher,
  getRefundStatusMeta,
} from '../../utils/refundHelper';
import { saveRefundRecordOnApplication } from '../../utils/refundStorage';
import {
  RotateCcw,
  Plus,
  Search,
  Download,
  CheckCircle2,
  Clock,
  Send,
  XCircle,
  Calculator,
  MessageCircle,
  FileSpreadsheet,
  AlertTriangle,
  Copy,
  Check,
  Eye,
  X,
  Banknote,
  ShieldCheck,
} from 'lucide-react';

interface AdminRefundToolsPanelProps {
  applications: LoanApplication[];
  onRefresh: () => void;
  onInspectApp?: (app: LoanApplication) => void;
}

const FEE_TYPES: RefundFeeType[] = [
  '₹999 Documentation Fee',
  'Processing Fee',
  'Card Delivery Fee',
  'Excess EMI / Overpayment',
  'Security / Other Fee',
];

const STATUS_OPTIONS: RefundStatus[] = [
  'Requested',
  'Under Review',
  'Approved',
  'Initiated',
  'Processed',
  'Failed',
  'Rejected',
];

export const AdminRefundToolsPanel: React.FC<AdminRefundToolsPanelProps> = ({
  applications,
  onRefresh,
  onInspectApp,
}) => {
  const allRefunds = useMemo(() => collectAllRefundRecords(applications), [applications]);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [feeTypeFilter, setFeeTypeFilter] = useState<string>('all');
  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);
  const [showCalcTool, setShowCalcTool] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Create New Refund Form
  const [targetAppId, setTargetAppId] = useState<string>(applications[0]?.id || '');
  const selectedApp = applications.find((a) => a.id === targetAppId) || applications[0];
  const detectedPaidFees = useMemo(
    () => (selectedApp ? detectPaidFeesForApp(selectedApp) : []),
    [selectedApp]
  );

  const [newFeeType, setNewFeeType] = useState<RefundFeeType>('₹999 Documentation Fee');
  const [newPaidAmt, setNewPaidAmt] = useState<string>('999');
  const [newDeductionAmt, setNewDeductionAmt] = useState<string>('0');
  const [newOrigUtr, setNewOrigUtr] = useState<string>('');
  const [newStatus, setNewStatus] = useState<RefundStatus>('Approved');
  const [newMode, setNewMode] = useState<RefundMode>('UPI');
  const [newDestUpi, setNewDestUpi] = useState<string>('');
  const [newDestBank, setNewDestBank] = useState<string>('');
  const [newDestAcct, setNewDestAcct] = useState<string>('');
  const [newDestIfsc, setNewDestIfsc] = useState<string>('');
  const [newRefundUtr, setNewRefundUtr] = useState<string>('');
  const [newExpectedDate, setNewExpectedDate] = useState<string>(
    new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [newReason, setNewReason] = useState<string>('Application fee refund processed as requested');
  const [newAdminNote, setNewAdminNote] = useState<string>('');
  const [notifyOnCreate, setNotifyOnCreate] = useState<boolean>(true);

  // Quick Update Modal
  const [editingRefund, setEditingRefund] = useState<RefundRecord | null>(null);
  const [editStatus, setEditStatus] = useState<RefundStatus>('Processed');
  const [editRefundUtr, setEditRefundUtr] = useState<string>('');
  const [editExpectedDate, setEditExpectedDate] = useState<string>('');
  const [editAdminNote, setEditAdminNote] = useState<string>('');
  const [editRejectReason, setEditRejectReason] = useState<string>('');
  const [editNotifyClient, setEditNotifyClient] = useState<boolean>(true);

  // Interactive Refund Calculator
  const [calcPaid, setCalcPaid] = useState<string>('999');
  const [calcDeductionPct, setCalcDeductionPct] = useState<string>('0');
  const [calcIncludeGst, setCalcIncludeGst] = useState<boolean>(true);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4000);
  };

  const handleCopy = (key: string, text: string) => {
    try {
      void navigator.clipboard?.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleAppSelectionChange = (appId: string) => {
    setTargetAppId(appId);
    const app = applications.find((a) => a.id === appId);
    if (!app) return;
    const paid = detectPaidFeesForApp(app);
    if (paid.length > 0) {
      setNewFeeType(paid[0].feeType);
      setNewPaidAmt(String(paid[0].amount));
      setNewOrigUtr(paid[0].utr || '');
      setNewDestUpi(paid[0].payerUpi || '');
    } else {
      setNewPaidAmt('999');
      setNewOrigUtr('');
      setNewDestUpi('');
    }
    setNewDestBank(app.disbursalChecklist?.disbursalBankName || app.financials.salaryCreditBank || '');
    setNewDestAcct(app.disbursalChecklist?.bankAccountNumberMasked || '');
    setNewDestIfsc(app.disbursalChecklist?.ifscCode || '');
  };

  const createCalc = computeRefundBreakdown({
    originalPaidAmount: Number(newPaidAmt) || 0,
    deductionAmount: Number(newDeductionAmt) || 0,
  });

  const calcResult = computeRefundBreakdown({
    originalPaidAmount: Number(calcPaid) || 0,
    deductionAmount: Math.round(((Number(calcPaid) || 0) * (Number(calcDeductionPct) || 0)) / 100),
    includeGstReversal: calcIncludeGst,
  });

  const handleCreateRefund = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp) return;

    const { refund } = saveRefundRecordOnApplication({
      app: selectedApp,
      feeType: newFeeType,
      originalPaidAmount: createCalc.paid,
      deductionAmount: createCalc.deduction,
      refundAmount: createCalc.netRefundable,
      originalPaymentUtr: newOrigUtr,
      status: newStatus,
      mode: newMode,
      destinationUpi: newMode === 'UPI' ? newDestUpi : undefined,
      destinationBankName: newMode !== 'UPI' ? newDestBank : undefined,
      destinationAccountMasked: newMode !== 'UPI' ? newDestAcct : undefined,
      destinationIfsc: newMode !== 'UPI' ? newDestIfsc : undefined,
      refundUtr: newRefundUtr || undefined,
      reason: newReason,
      adminNote: newAdminNote || undefined,
      expectedCreditDate: newExpectedDate || undefined,
      actor: 'Udaan Finance Accounts Desk (Admin)',
      isClientAction: false,
      notifyClient: notifyOnCreate,
      eventTitle: `Refund Created by Admin (${getRefundStatusMeta(newStatus).label})`,
    });

    setShowCreateForm(false);
    setNewRefundUtr('');
    setNewAdminNote('');
    onRefresh();
    showToast(
      `Refund ${refund.id} (${formatINR(refund.refundAmount)}) saved & synced to Client Profile!`
    );
  };

  const handleQuickStageUpdate = (refund: RefundRecord, nextStatus: RefundStatus) => {
    const app = applications.find((a) => a.id === refund.applicationId);
    if (!app) return;
    const autoUtr =
      nextStatus === 'Processed' && !refund.refundUtr
        ? `UDNRFD${Date.now().toString().slice(-8)}`
        : refund.refundUtr;

    saveRefundRecordOnApplication({
      app,
      existingRefund: refund,
      feeType: refund.feeType,
      originalPaidAmount: refund.originalPaidAmount,
      deductionAmount: refund.deductionAmount,
      refundAmount: refund.refundAmount,
      originalPaymentUtr: refund.originalPaymentUtr,
      status: nextStatus,
      mode: refund.mode,
      destinationUpi: refund.destinationUpi,
      destinationBankName: refund.destinationBankName,
      destinationAccountMasked: refund.destinationAccountMasked,
      destinationIfsc: refund.destinationIfsc,
      refundUtr: autoUtr,
      reason: refund.reason,
      adminNote: refund.adminNote,
      expectedCreditDate: refund.expectedCreditDate,
      actor: 'Udaan Finance Accounts Desk (Admin)',
      notifyClient: true,
    });
    onRefresh();
    showToast(
      `${refund.id} updated to "${getRefundStatusMeta(nextStatus).label}" & client notified!`
    );
  };

  const openEditModal = (refund: RefundRecord) => {
    setEditingRefund(refund);
    setEditStatus(refund.status);
    setEditRefundUtr(refund.refundUtr || '');
    setEditExpectedDate(refund.expectedCreditDate || '');
    setEditAdminNote(refund.adminNote || '');
    setEditRejectReason(refund.rejectionReason || '');
    setEditNotifyClient(true);
  };

  const handleSaveEditModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRefund) return;
    const app = applications.find((a) => a.id === editingRefund.applicationId);
    if (!app) return;

    saveRefundRecordOnApplication({
      app,
      existingRefund: editingRefund,
      feeType: editingRefund.feeType,
      originalPaidAmount: editingRefund.originalPaidAmount,
      deductionAmount: editingRefund.deductionAmount,
      refundAmount: editingRefund.refundAmount,
      originalPaymentUtr: editingRefund.originalPaymentUtr,
      status: editStatus,
      mode: editingRefund.mode,
      destinationUpi: editingRefund.destinationUpi,
      destinationBankName: editingRefund.destinationBankName,
      destinationAccountMasked: editingRefund.destinationAccountMasked,
      destinationIfsc: editingRefund.destinationIfsc,
      refundUtr: editRefundUtr.trim() || undefined,
      reason: editingRefund.reason,
      adminNote: editAdminNote.trim() || undefined,
      rejectionReason: editStatus === 'Rejected' ? editRejectReason.trim() : undefined,
      expectedCreditDate: editExpectedDate.trim() || undefined,
      actor: 'Udaan Finance Accounts Desk (Admin)',
      notifyClient: editNotifyClient,
    });
    setEditingRefund(null);
    onRefresh();
    showToast(`Refund ${editingRefund.id} updated successfully!`);
  };

  const exportRefundsCsv = () => {
    const headers = [
      'Refund ID',
      'Application ID',
      'Client Name',
      'Mobile',
      'Fee Type',
      'Paid Amount',
      'Deduction',
      'Refund Amount',
      'Status',
      'Mode',
      'Original UTR',
      'Refund UTR',
      'Destination',
      'Requested At',
      'Processed At',
      'Reason',
      'Admin Note',
    ];
    const rows = filteredRefunds.map((r) => [
      r.id,
      r.applicationId,
      r.clientName,
      r.clientPhone,
      r.feeType,
      r.originalPaidAmount,
      r.deductionAmount,
      r.refundAmount,
      r.status,
      r.mode,
      r.originalPaymentUtr || '',
      r.refundUtr || '',
      r.destinationUpi || `${r.destinationBankName || ''} ${r.destinationAccountMasked || ''}`.trim(),
      r.requestedAt,
      r.processedAt || '',
      r.reason,
      r.adminNote || '',
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Udaan_Refund_Register_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('Refund CSV register exported!');
  };

  // KPIs
  const pendingCount = allRefunds.filter(
    (r) => r.status === 'Requested' || r.status === 'Under Review'
  ).length;
  const inProgressCount = allRefunds.filter(
    (r) => r.status === 'Approved' || r.status === 'Initiated'
  ).length;
  const completedRefunds = allRefunds.filter((r) => r.status === 'Processed');
  const totalRefundedAmount = completedRefunds.reduce((s, r) => s + r.refundAmount, 0);
  const failedOrRejectedCount = allRefunds.filter(
    (r) => r.status === 'Failed' || r.status === 'Rejected'
  ).length;

  const filteredRefunds = allRefunds.filter((r) => {
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (feeTypeFilter !== 'all' && r.feeType !== feeTypeFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hit =
        r.id.toLowerCase().includes(q) ||
        r.applicationId.toLowerCase().includes(q) ||
        r.clientName.toLowerCase().includes(q) ||
        r.clientPhone.includes(q) ||
        (r.refundUtr || '').toLowerCase().includes(q) ||
        (r.originalPaymentUtr || '').toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  // Paid fee candidates who don't have an active refund yet
  const quickCandidates = useMemo(() => {
    return applications
      .map((app) => ({ app, paid: detectPaidFeesForApp(app) }))
      .filter((item) => item.paid.length > 0 && !item.app.disbursalChecklist?.refundRecord);
  }, [applications]);

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="bg-gradient-to-r from-[#07142B] via-[#0B2247] to-[#07142B] text-white rounded-3xl p-5 border border-amber-400/40 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
            <RotateCcw className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black tracking-tight">
              Admin Refund Tools &amp; Settlement Desk
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Initiate full/partial refunds, enter bank UTRs, update live client status, send WhatsApp alerts &amp; export receipts.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCalcTool((v) => !v)}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs inline-flex items-center gap-1.5"
          >
            <Calculator className="w-3.5 h-3.5 text-amber-300" />
            <span>Calculator</span>
          </button>
          <button
            type="button"
            onClick={exportRefundsCsv}
            disabled={filteredRefunds.length === 0}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-300" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!showCreateForm && applications[0]) {
                handleAppSelectionChange(targetAppId || applications[0].id);
              }
              setShowCreateForm((v) => !v);
            }}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>{showCreateForm ? 'Close Form' : 'Initiate Refund'}</span>
          </button>
        </div>
      </div>

      {toastMsg && (
        <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] font-bold uppercase text-slate-500 block">Total Cases</span>
          <strong className="text-2xl font-mono font-black text-slate-900 dark:text-white tabular-nums">
            {allRefunds.length}
          </strong>
        </div>
        <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-700/50">
          <span className="text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300 block">
            Pending Review
          </span>
          <strong className="text-2xl font-mono font-black text-amber-900 dark:text-amber-300 tabular-nums">
            {pendingCount}
          </strong>
        </div>
        <div className="p-4 rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800">
          <span className="text-[10px] font-bold uppercase text-sky-800 dark:text-sky-300 block">
            Approved / Initiated
          </span>
          <strong className="text-2xl font-mono font-black text-sky-900 dark:text-sky-300 tabular-nums">
            {inProgressCount}
          </strong>
        </div>
        <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700">
          <span className="text-[10px] font-bold uppercase text-emerald-800 dark:text-emerald-300 block">
            Refunded Total
          </span>
          <strong className="text-xl font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
            {formatINR(totalRefundedAmount)}
          </strong>
          <span className="text-[10px] text-emerald-700 dark:text-emerald-400 block">
            {completedRefunds.length} credited
          </span>
        </div>
        <div className="p-4 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 col-span-2 lg:col-span-1">
          <span className="text-[10px] font-bold uppercase text-rose-800 dark:text-rose-300 block">
            Failed / Declined
          </span>
          <strong className="text-2xl font-mono font-black text-rose-700 dark:text-rose-300 tabular-nums">
            {failedOrRejectedCount}
          </strong>
        </div>
      </div>

      {/* Built-in Interactive Refund Calculator */}
      {showCalcTool && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-amber-300 dark:border-amber-600/50 p-5 space-y-4 text-xs shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-amber-600" />
              <strong className="text-sm font-black text-slate-900 dark:text-white">
                Smart Refund Deduction &amp; GST Calculator
              </strong>
            </div>
            <button
              type="button"
              onClick={() => setShowCalcTool(false)}
              className="p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Paid Amount (₹)
              </label>
              <input
                type="number"
                value={calcPaid}
                onChange={(e) => setCalcPaid(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono font-bold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Deduction (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={calcDeductionPct}
                onChange={(e) => setCalcDeductionPct(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono font-bold"
              />
            </div>
            <label className="flex items-center gap-2 min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={calcIncludeGst}
                onChange={(e) => setCalcIncludeGst(e.target.checked)}
              />
              <span className="font-bold">Include 18% GST Component Info</span>
            </label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-2xl bg-amber-50/70 dark:bg-slate-800 border border-amber-200 dark:border-slate-700">
            <div>
              <span className="text-[10px] text-slate-500 block">Paid</span>
              <strong className="font-mono font-bold text-sm">{formatINR(calcResult.paid)}</strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">Deduction</span>
              <strong className="font-mono font-bold text-sm text-rose-600">
                -{formatINR(calcResult.deduction)}
              </strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">GST Portion (18%)</span>
              <strong className="font-mono font-bold text-sm">
                {formatINR(calcResult.gstPortion)}
              </strong>
            </div>
            <div>
              <span className="text-[10px] font-black text-emerald-800 dark:text-emerald-400 block">
                Net Refundable
              </span>
              <strong className="font-mono font-black text-base text-emerald-700 dark:text-emerald-400">
                {formatINR(calcResult.netRefundable)}
              </strong>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setNewPaidAmt(String(calcResult.paid));
                setNewDeductionAmt(String(calcResult.deduction));
                setShowCreateForm(true);
                showToast('Copied calculation into Refund Form!');
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px]"
            >
              Use in Initiate Refund Form →
            </button>
          </div>
        </div>
      )}

      {/* Create / Initiate Refund Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateRefund}
          className="bg-white dark:bg-slate-900 rounded-3xl border-2 border-amber-400/70 p-5 space-y-4 text-xs shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                Initiate New Refund for Customer
              </h3>
              <span className="text-[11px] text-slate-500">
                Instantly appears in client&apos;s Profile → Refund Status with live progress stepper.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="p-1.5 text-slate-400 hover:text-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="lg:col-span-2">
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Select Client / Application *
              </label>
              <select
                value={targetAppId}
                onChange={(e) => handleAppSelectionChange(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold"
                required
              >
                {applications.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.customer.fullName} · {a.id} · {a.customer.mobile} ({a.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Fee Type *
              </label>
              <select
                value={newFeeType}
                onChange={(e) => setNewFeeType(e.target.value as RefundFeeType)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold"
              >
                {FEE_TYPES.map((ft) => (
                  <option key={ft} value={ft}>
                    {ft}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {detectedPaidFees.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
              <span className="text-[10px] font-black uppercase text-emerald-800 dark:text-emerald-300">
                Detected Payments:
              </span>
              {detectedPaidFees.map((pf) => (
                <button
                  key={pf.feeType}
                  type="button"
                  onClick={() => {
                    setNewFeeType(pf.feeType);
                    setNewPaidAmt(String(pf.amount));
                    setNewOrigUtr(pf.utr || '');
                    setNewDestUpi(pf.payerUpi || '');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-[11px] font-bold text-emerald-800 dark:text-emerald-300"
                >
                  {pf.feeType}: {formatINR(pf.amount)} {pf.utr ? `(${pf.utr})` : ''}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Paid Amount (₹) *
              </label>
              <input
                type="number"
                min={1}
                value={newPaidAmt}
                onChange={(e) => setNewPaidAmt(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono font-bold"
                required
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Deduction (₹)
              </label>
              <input
                type="number"
                min={0}
                value={newDeductionAmt}
                onChange={(e) => setNewDeductionAmt(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono font-bold"
              />
            </div>
            <div>
              <label className="font-bold text-emerald-800 dark:text-emerald-400 block mb-1">
                Net Refundable
              </label>
              <div className="min-h-[42px] px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 font-mono font-black text-emerald-700 dark:text-emerald-400 flex items-center text-sm">
                {formatINR(createCalc.netRefundable)}
              </div>
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Initial Status
              </label>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as RefundStatus)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold"
              >
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Refund Mode
              </label>
              <select
                value={newMode}
                onChange={(e) => setNewMode(e.target.value as RefundMode)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold"
              >
                <option value="UPI">UPI</option>
                <option value="IMPS">IMPS (Bank)</option>
                <option value="NEFT">NEFT (Bank)</option>
                <option value="Original Source">Original Source</option>
              </select>
            </div>
            {newMode === 'UPI' ? (
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Client UPI ID
                </label>
                <input
                  type="text"
                  value={newDestUpi}
                  onChange={(e) => setNewDestUpi(e.target.value)}
                  placeholder="client@okicici"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                />
              </div>
            ) : (
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Bank Account (Masked/No.)
                </label>
                <input
                  type="text"
                  value={newDestAcct}
                  onChange={(e) => setNewDestAcct(e.target.value)}
                  placeholder="XXXX4821"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono"
                />
              </div>
            )}
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Refund Credit UTR (Optional)
              </label>
              <input
                type="text"
                value={newRefundUtr}
                onChange={(e) => setNewRefundUtr(e.target.value.toUpperCase())}
                placeholder="e.g. UDNRFD2026..."
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Expected Credit Date
              </label>
              <input
                type="date"
                value={newExpectedDate}
                onChange={(e) => setNewExpectedDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Refund Reason (Shown to Client) *
              </label>
              <input
                type="text"
                value={newReason}
                onChange={(e) => setNewReason(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                required
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Accounts Desk Note (Optional)
              </label>
              <input
                type="text"
                value={newAdminNote}
                onChange={(e) => setNewAdminNote(e.target.value)}
                placeholder="e.g. Verified via HDFC corporate portal"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyOnCreate}
                onChange={(e) => setNotifyOnCreate(e.target.checked)}
              />
              <span>Auto-send In-App Notification &amp; Email to Client</span>
            </label>
            <button
              type="submit"
              className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Save Refund &amp; Sync to Client ✓</span>
            </button>
          </div>
        </form>
      )}

      {/* Priority Queue: Customer Self-Raised Refund Requests (Clear & Unconfusing for Admin) */}
      {(() => {
        const customerPending = allRefunds.filter(
          (r) => r.status === 'Requested' || r.status === 'Under Review'
        );
        if (customerPending.length === 0) return null;
        return (
          <div className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-xs font-black text-emerald-950 dark:text-emerald-200 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>Action Required: Customer Refund Requests ({customerPending.length})</span>
              </strong>
              <span className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">
                Approving updates both Refund Status &amp; client&apos;s Refundable Deposit Balance instantly.
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {customerPending.map((req) => (
                <div
                  key={req.id}
                  className="bg-white dark:bg-slate-900 rounded-xl border border-emerald-200 dark:border-emerald-800/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <strong className="text-slate-900 dark:text-white truncate">{req.clientName}</strong>
                      <span className="font-mono text-emerald-700 dark:text-emerald-400 font-black">
                        {formatINR(req.refundAmount)}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                      {req.feeType} · {req.destinationUpi || req.destinationAccountMasked || req.mode}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleQuickStageUpdate(req, 'Approved')}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[10.5px]"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(req)}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-[10.5px]"
                    >
                      Pay / UTR
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Quick Candidates (Clients with Paid Fees & No Refund Case Yet) */}
      {quickCandidates.length > 0 && (
        <div className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-300/80 dark:border-amber-700/50 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-xs font-black text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
              <Banknote className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              <span>Paid Fee Files Ready for Quick Refund ({quickCandidates.length})</span>
            </strong>
          </div>
          <div className="flex flex-wrap gap-2">
            {quickCandidates.slice(0, 6).map(({ app, paid }) => (
              <button
                key={app.id}
                type="button"
                onClick={() => {
                  handleAppSelectionChange(app.id);
                  setShowCreateForm(true);
                }}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-amber-100 border border-amber-300 dark:border-amber-700 text-[11px] font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5"
              >
                <span>{app.customer.fullName}</span>
                <span className="font-mono text-emerald-700 dark:text-emerald-400">
                  {formatINR(paid[0].amount)}
                </span>
                <span className="text-amber-700 dark:text-amber-300">+ Refund</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Refund ID, App ID, Client Name, Mobile or UTR..."
            className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold"
        >
          <option value="all">All Statuses</option>
          {STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
        <select
          value={feeTypeFilter}
          onChange={(e) => setFeeTypeFilter(e.target.value)}
          className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold"
        >
          <option value="all">All Fee Types</option>
          {FEE_TYPES.map((ft) => (
            <option key={ft} value={ft}>
              {ft}
            </option>
          ))}
        </select>
      </div>

      {/* Refund Cases Queue */}
      {filteredRefunds.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
          <Clock className="w-8 h-8 text-slate-400 mx-auto" />
          <strong className="text-sm font-black text-slate-900 dark:text-white block">
            No Refund Cases Match Your Filter
          </strong>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Click &quot;Initiate Refund&quot; above to create a refund for any customer, or wait for customer refund requests from their Profile → Refund Status screen.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRefunds.map((refund) => {
            const meta = getRefundStatusMeta(refund.status);
            const app = applications.find((a) => a.id === refund.applicationId);
            return (
              <div
                key={refund.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs shadow-2xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="font-mono font-black text-slate-900 dark:text-white text-sm">
                        {refund.id}
                      </strong>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border inline-flex items-center gap-1 ${meta.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                        {meta.label}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {refund.feeType}
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 font-semibold">
                      {refund.clientName} · {refund.clientPhone} ·{' '}
                      <span className="font-mono text-slate-500">{refund.applicationId}</span>
                    </p>
                  </div>
                  <div className="sm:text-right shrink-0">
                    <strong className="text-lg font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums block">
                      {formatINR(refund.refundAmount)}
                    </strong>
                    <span className="text-[10px] text-slate-500">
                      Paid {formatINR(refund.originalPaidAmount)} · Ded {formatINR(refund.deductionAmount)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 text-[11px]">
                  <div>
                    <span className="text-slate-500 block">Destination ({refund.mode})</span>
                    <strong className="text-slate-900 dark:text-white truncate block">
                      {refund.destinationUpi ||
                        `${refund.destinationBankName || 'Bank'} ${refund.destinationAccountMasked || ''}`.trim() ||
                        'Original Source'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Refund UTR</span>
                    {refund.refundUtr ? (
                      <div className="flex items-center gap-1.5">
                        <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                          {refund.refundUtr}
                        </strong>
                        <button
                          type="button"
                          onClick={() => handleCopy(refund.id, refund.refundUtr || '')}
                          className="text-slate-400 hover:text-slate-800"
                        >
                          {copiedKey === refund.id ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    ) : (
                      <span className="text-slate-400">Not entered yet</span>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-500 block">Last Updated</span>
                    <strong className="text-slate-800 dark:text-slate-200 font-mono">
                      {formatDate(refund.updatedAt)}
                    </strong>
                  </div>
                </div>

                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  <strong>Reason:</strong> {refund.reason}
                  {refund.adminNote && (
                    <span className="text-amber-800 dark:text-amber-300 font-semibold">
                      {' '}
                      · Note: {refund.adminNote}
                    </span>
                  )}
                  {refund.rejectionReason && (
                    <span className="text-rose-700 dark:text-rose-300 font-semibold">
                      {' '}
                      · Declined: {refund.rejectionReason}
                    </span>
                  )}
                </p>

                {/* 1-Click Stage & Utility Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {refund.status === 'Requested' && (
                    <button
                      type="button"
                      onClick={() => handleQuickStageUpdate(refund, 'Under Review')}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px]"
                    >
                      Start Review
                    </button>
                  )}
                  {(refund.status === 'Requested' || refund.status === 'Under Review') && (
                    <button
                      type="button"
                      onClick={() => handleQuickStageUpdate(refund, 'Approved')}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[11px]"
                    >
                      Approve Refund
                    </button>
                  )}
                  {refund.status === 'Approved' && (
                    <button
                      type="button"
                      onClick={() => handleQuickStageUpdate(refund, 'Initiated')}
                      className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px]"
                    >
                      Mark Initiated
                    </button>
                  )}
                  {refund.status !== 'Processed' && refund.status !== 'Rejected' && (
                    <button
                      type="button"
                      onClick={() => handleQuickStageUpdate(refund, 'Processed')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Mark Processed (Credited) ✓</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditModal(refund)}
                    className="px-3 py-1.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 hover:bg-amber-200 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-300 font-bold text-[11px]"
                  >
                    Edit UTR / Note / Status
                  </button>
                  <a
                    href={buildRefundWhatsAppHref(refund)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-bold text-[11px] inline-flex items-center gap-1"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => downloadRefundVoucher(refund)}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-800 dark:text-slate-200 font-bold text-[11px] inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Slip</span>
                  </button>
                  {app && onInspectApp && (
                    <button
                      type="button"
                      onClick={() => onInspectApp(app)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] inline-flex items-center gap-1 ml-auto"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Open File</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Refund Modal */}
      {editingRefund && (
        <div className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditModal}
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl border border-amber-300/80 shadow-2xl overflow-hidden text-xs"
          >
            <div className="px-5 py-4 bg-[#07142B] text-white flex items-center justify-between">
              <div>
                <strong className="font-mono text-sm block">{editingRefund.id}</strong>
                <span className="text-[11px] text-amber-300">
                  {editingRefund.clientName} · {formatINR(editingRefund.refundAmount)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEditingRefund(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Refund Status
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as RefundStatus)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold"
                >
                  {STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Refund Bank / UPI UTR
                  </label>
                  <input
                    type="text"
                    value={editRefundUtr}
                    onChange={(e) => setEditRefundUtr(e.target.value.toUpperCase())}
                    placeholder="e.g. UDNRFD2026..."
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Expected Credit Date
                  </label>
                  <input
                    type="date"
                    value={editExpectedDate}
                    onChange={(e) => setEditExpectedDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Admin Desk Note (Visible to Client)
                </label>
                <textarea
                  rows={2}
                  value={editAdminNote}
                  onChange={(e) => setEditAdminNote(e.target.value)}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                />
              </div>
              {editStatus === 'Rejected' && (
                <div>
                  <label className="font-bold text-rose-700 dark:text-rose-400 block mb-1">
                    Decline Reason (Required for Rejected)
                  </label>
                  <textarea
                    rows={2}
                    value={editRejectReason}
                    onChange={(e) => setEditRejectReason(e.target.value)}
                    className="w-full p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700"
                    required
                  />
                </div>
              )}
              <label className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editNotifyClient}
                  onChange={(e) => setEditNotifyClient(e.target.checked)}
                />
                <span>Send Notification &amp; Email Update to Client</span>
              </label>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRefund(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black"
                >
                  Save &amp; Sync ✓
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Trust Footnote */}
      <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 px-1">
        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
        <span>
          Every refund update automatically syncs to the customer&apos;s Profile → Refund Status page, creates an audit timeline entry, and generates a downloadable credit slip.
        </span>
      </div>
    </div>
  );
};
