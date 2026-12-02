import React, { useState, useMemo, useEffect } from 'react';
import {
  LoanApplication,
  LendingPartnerName,
  LendingPartnerInfo,
  CallbackRequest,
  CallbackStatus,
  GrievanceTicket,
  GrievanceStatus,
} from '../../types/loan';
import {
  getApplications,
  getPartnersConfig,
  updateApplication,
  getCallbackRequests,
  updateCallbackRequest,
  getGrievanceTickets,
  updateGrievanceTicket,
} from '../../utils/storage';
import { formatINR, formatINRShort, calculateEMI } from '../../utils/formatters';
import { PartnerLogo } from '../common/BankLogos';
import {
  fetchApiHealth,
  fetchLaunchReadinessApi,
  fetchWebhookLogsApi,
  LaunchReadinessSnapshot,
  sendPartnerWebhookSimulationApi,
  simulatePaymentGatewayWebhookApi,
  triggerSignedTestWebhookApi,
  WebhookLogItem,
} from '../../utils/webhookClient';
import {
  ShieldCheck,
  TrendingUp,
  Download,
  Calculator,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  ArrowRight,
  Percent,
  Landmark,
  PhoneCall,
  MessageSquare,
  Webhook,
  RefreshCw,
  Copy,
  Check,
  Send,
} from 'lucide-react';

interface AdminFintechOpsPanelProps {
  onOpenApplication: (app: LoanApplication) => void;
}

const PARTNER_BASE_ROI: Record<LendingPartnerName, number> = {
  'Axis Bank': 10.25,
  'Aditya Birla Capital': 10.99,
  'Bajaj Finserv': 11.25,
  'Piramal Finance': 12.25,
  'Muthoot Finance': 12.5,
  'TVS Credit': 13.75,
  'Si Creva Capital': 14.5,
  'Home Credit': 16.5,
  'Tata Capital': 10.99,
  'Direct NBFC Pool': 14.0,
};

const PARTNER_PAYOUT_PCT: Record<LendingPartnerName, number> = {
  'Aditya Birla Capital': 2.0,
  'Axis Bank': 1.6,
  'Bajaj Finserv': 2.0,
  'Piramal Finance': 2.25,
  'Muthoot Finance': 2.5,
  'Si Creva Capital': 3.0,
  'Home Credit': 2.75,
  'TVS Credit': 2.4,
  'Tata Capital': 1.75,
  'Direct NBFC Pool': 2.5,
};

export function exportApplicationsCsv(apps: LoanApplication[]): void {
  const headers = [
    'Application ID',
    'Applicant Name',
    'Mobile',
    'City',
    'PAN',
    'Loan Type',
    'Requested Amount (INR)',
    'Monthly Income (INR)',
    'CIBIL Score',
    'Assigned Partner',
    'Status',
    'Sanctioned Amount (INR)',
    'ROI (%)',
    'Partner Ref',
  ];

  const rows = apps.map((a) => [
    a.id,
    `"${a.customer.fullName.replace(/"/g, '""')}"`,
    a.customer.mobile,
    `"${a.customer.city}"`,
    a.customer.panNumber,
    `"${a.loanRequest.loanType}"`,
    a.loanRequest.requestedAmount,
    a.financials.monthlyInHandIncome,
    a.financials.estimatedCibilScore,
    `"${a.assignedPartner}"`,
    a.status,
    a.sanctionDetails?.sanctionedAmount || 0,
    a.sanctionDetails?.approvedRoi || '',
    a.partnerRefNumber || '',
  ]);

  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `udaan_finance_pipeline_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const AdminFintechOpsPanel: React.FC<AdminFintechOpsPanelProps> = ({
  onOpenApplication,
}) => {
  const [applications, setApplications] = useState<LoanApplication[]>(() => getApplications());
  const [partners, setPartners] = useState<LendingPartnerInfo[]>(() =>
    getPartnersConfig().filter((p) => p.isActive !== false)
  );

  const [selectedFileId, setSelectedFileId] = useState<string>(applications[0]?.id || '');
  const selectedFile = applications.find((a) => a.id === selectedFileId) || applications[0];

  const [income, setIncome] = useState<number>(selectedFile?.financials.monthlyInHandIncome || 45000);
  const [existingEmi, setExistingEmi] = useState<number>(selectedFile?.financials.existingActiveEmis || 5000);
  const [cibil, setCibil] = useState<number>(selectedFile?.financials.estimatedCibilScore || 580);
  const [reqAmount, setReqAmount] = useState<number>(selectedFile?.loanRequest.requestedAmount || 400000);
  const [tenureMonths, setTenureMonths] = useState<number>(selectedFile?.loanRequest.requestedTenureMonths || 36);
  const [assignToast, setAssignToast] = useState<string | null>(null);
  const [callbacks, setCallbacks] = useState<CallbackRequest[]>(() => getCallbackRequests());
  const [grievances, setGrievances] = useState<GrievanceTicket[]>(() => getGrievanceTickets());
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Live FinTech Webhook & API Monitor State
  const [apiHealthOk, setApiHealthOk] = useState<boolean | null>(null);
  const [secretConfigured, setSecretConfigured] = useState<boolean | null>(null);
  const [secretMode, setSecretMode] = useState<string | null>(null);
  const [launchReadiness, setLaunchReadiness] = useState<LaunchReadinessSnapshot | null>(null);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLogItem[]>([]);
  const [webhookBusy, setWebhookBusy] = useState<boolean>(false);
  const [copiedWebhookUrl, setCopiedWebhookUrl] = useState<boolean>(false);
  const [webhookStatusMsg, setWebhookStatusMsg] = useState<string | null>(null);

  const refreshWebhookConsole = async () => {
    setWebhookBusy(true);
    try {
      const [h, l, lr] = await Promise.all([
        fetchApiHealth(),
        fetchWebhookLogsApi(),
        fetchLaunchReadinessApi().catch(() => null),
      ]);
      setApiHealthOk(Boolean(h.ok));
      setSecretConfigured(Boolean(h.webhookSecretConfigured));
      setSecretMode(h.secretMode || null);
      setWebhookLogs(l.logs || []);
      if (lr) setLaunchReadiness(lr);
    } catch {
      setApiHealthOk(false);
    } finally {
      setWebhookBusy(false);
    }
  };

  useEffect(() => {
    void refreshWebhookConsole();
    const syncCallbacks = () => {
      setApplications(getApplications());
      setPartners(getPartnersConfig().filter((p) => p.isActive !== false));
      setCallbacks(getCallbackRequests());
      setGrievances(getGrievanceTickets());
    };
    window.addEventListener('vittriddhi_storage_update', syncCallbacks);
    return () => window.removeEventListener('vittriddhi_storage_update', syncCallbacks);
  }, []);

  const handleUpdateCallbackStatus = (id: string, status: CallbackStatus) => {
    updateCallbackRequest(id, { status });
    setCallbacks(getCallbackRequests());
  };

  const handleReplyGrievance = (ticketId: string, nextStatus: GrievanceStatus) => {
    const draft = replyDrafts[ticketId]?.trim();
    updateGrievanceTicket(ticketId, {
      status: nextStatus,
      ...(draft ? { adminReply: draft } : {}),
      ...(nextStatus === 'Resolved' ? { resolvedAt: new Date().toISOString() } : {}),
    });
    setGrievances(getGrievanceTickets());
  };

  const handleLoadFromFile = (appId: string) => {
    setSelectedFileId(appId);
    const app = applications.find((a) => a.id === appId);
    if (app) {
      setIncome(app.financials.monthlyInHandIncome);
      setExistingEmi(app.financials.existingActiveEmis);
      setCibil(app.financials.estimatedCibilScore);
      setReqAmount(app.loanRequest.requestedAmount);
      setTenureMonths(app.loanRequest.requestedTenureMonths || 36);
    }
  };

  // Real FOIR & Underwriting Calculation
  const safeIncome = Math.max(1000, income);
  const proposedEmi = calculateEMI(reqAmount, cibil >= 700 ? 11.0 : cibil >= 600 ? 12.5 : 14.5, tenureMonths);
  const currentFoirPct = Math.round((existingEmi / safeIncome) * 100);
  const postLoanFoirPct = Math.round(((existingEmi + proposedEmi) / safeIncome) * 100);
  const maxAllowedTotalEmi = Math.round(safeIncome * (cibil >= 700 ? 0.6 : cibil >= 600 ? 0.52 : 0.45));
  const netEligibleEmi = Math.max(0, maxAllowedTotalEmi - existingEmi);
  const riskTier =
    cibil >= 720
      ? { label: 'Tier-A Prime Bank Grade', color: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/50 dark:border-emerald-800' }
      : cibil >= 600
      ? { label: 'Tier-B Standard NBFC Grade', color: 'text-amber-900 bg-amber-50 border-amber-300 dark:text-amber-300 dark:bg-amber-950/50 dark:border-amber-800' }
      : { label: 'Tier-C 500+ Inclusion / Rescue', color: 'text-sky-800 bg-sky-50 border-sky-200 dark:text-sky-300 dark:bg-sky-950/50 dark:border-sky-800' };

  // Match Score against all 8 partners
  const rankedPartners = useMemo(() => {
    return partners
      .map((p) => {
        const roi = PARTNER_BASE_ROI[p.name] || 13.5;
        const estEmi = calculateEMI(reqAmount, roi, tenureMonths);
        const cibilPass = cibil >= p.minCibil;
        const foirPass = existingEmi + estEmi <= safeIncome * (p.minCibil <= 575 ? 0.58 : 0.55);
        const payoutPct = PARTNER_PAYOUT_PCT[p.name] || 2.0;
        const estCommission = Math.round((reqAmount * payoutPct) / 100);

        let matchStatus: 'Strong Match' | 'Conditional' | 'Policy Mismatch' = 'Policy Mismatch';
        if (cibilPass && foirPass) matchStatus = 'Strong Match';
        else if (cibilPass || (cibil >= 500 && p.minCibil <= 550)) matchStatus = 'Conditional';

        return {
          partner: p,
          roi,
          estEmi,
          cibilPass,
          foirPass,
          estCommission,
          matchStatus,
        };
      })
      .sort((a, b) => {
        const rank = { 'Strong Match': 0, Conditional: 1, 'Policy Mismatch': 2 };
        return rank[a.matchStatus] - rank[b.matchStatus] || a.roi - b.roi;
      });
  }, [partners, reqAmount, tenureMonths, cibil, existingEmi, safeIncome]);

  // Partner-wise Analytics & DSA Revenue Ledger
  const partnerAnalytics = useMemo(() => {
    return partners.map((p) => {
      const files = applications.filter((a) => a.assignedPartner === p.name);
      const sanctioned = files.filter((a) => a.status === 'approved' || a.status === 'disbursed');
      const totalVolume = sanctioned.reduce(
        (sum, a) => sum + (a.sanctionDetails?.sanctionedAmount || a.loanRequest.requestedAmount),
        0
      );
      const pipelineVol = files.reduce((sum, a) => sum + a.loanRequest.requestedAmount, 0);
      const payoutRate = PARTNER_PAYOUT_PCT[p.name] || 2.0;
      const commissionEarned = Math.round((totalVolume * payoutRate) / 100);
      return {
        partner: p,
        totalFiles: files.length,
        sanctionedCount: sanctioned.length,
        totalVolume,
        pipelineVol,
        payoutRate,
        commissionEarned,
      };
    });
  }, [partners, applications]);

  const totalDsaCommission = partnerAnalytics.reduce((s, x) => s + x.commissionEarned, 0);

  const handleAssignPartnerToSelectedFile = (partnerName: LendingPartnerName) => {
    if (!selectedFile) return;
    const refPrefix = partnerName.slice(0, 4).toUpperCase().replace(/\s+/g, '');
    const newRef = `${refPrefix}-UF-${Math.floor(10000 + Math.random() * 89999)}`;
    updateApplication(selectedFile.id, {
      assignedPartner: partnerName,
      status: selectedFile.status === 'submitted' || selectedFile.status === 'rejected' ? 'sent_to_partner' : selectedFile.status,
      partnerRefNumber: newRef,
      timeline: [
        {
          id: `tl-${Date.now()}`,
          timestamp: new Date().toISOString(),
          title: `FOIR Engine Matched & Assigned to ${partnerName}`,
          description: `Underwriting Desk computed FOIR (${postLoanFoirPct}%) and routed dossier to ${partnerName} (Ref: ${newRef}).`,
          actor: 'Udaan Finance Underwriting Engine',
          stage: 'sent_to_partner',
          isClientVisible: true,
        },
        ...selectedFile.timeline,
      ],
    });
    setAssignToast(`File ${selectedFile.id} routed to ${partnerName} (${newRef}) & synced live!`);
    setTimeout(() => setAssignToast(null), 3500);
  };

  const handleSimulatePartnerWebhook = async (
    targetStatus: 'underwriting' | 'approved' | 'disbursed'
  ) => {
    if (!selectedFile) return;
    setWebhookBusy(true);
    setWebhookStatusMsg(null);
    const partner =
      selectedFile.assignedPartner !== 'Unassigned'
        ? selectedFile.assignedPartner
        : 'Axis Bank';
    const eventType =
      targetStatus === 'disbursed'
        ? 'partner.disbursal.utr_settled'
        : targetStatus === 'approved'
        ? 'partner.sanction.issued'
        : 'partner.underwriting.started';
    const utr = `UTR${Date.now().toString().slice(-8)}`;
    try {
      const res = await sendPartnerWebhookSimulationApi({
        applicationId: selectedFile.id,
        eventType,
        partnerName: partner,
        status: targetStatus,
        sanctionAmount: selectedFile.loanRequest.requestedAmount,
        ...(targetStatus === 'disbursed' ? { utr } : {}),
      });

      const roi = PARTNER_BASE_ROI[partner] || 11.25;
      const amt =
        selectedFile.sanctionDetails?.sanctionedAmount ||
        selectedFile.loanRequest.requestedAmount;
      const tenure =
        selectedFile.sanctionDetails?.approvedTenureMonths ||
        selectedFile.loanRequest.requestedTenureMonths ||
        36;

      updateApplication(selectedFile.id, {
        assignedPartner: partner,
        status: targetStatus,
        ...(targetStatus === 'approved' || targetStatus === 'disbursed'
          ? {
              sanctionDetails: {
                sanctionedAmount: amt,
                approvedRoi: selectedFile.sanctionDetails?.approvedRoi || roi,
                approvedTenureMonths: tenure,
                monthlyEmi: calculateEMI(amt, roi, tenure),
                processingFeePercent: 3,
                processingFeeAmount: Math.round(amt * 0.03),
                sanctionLetterNo:
                  selectedFile.sanctionDetails?.sanctionLetterNo ||
                  `UF-${partner.slice(0, 3).toUpperCase()}-${selectedFile.id.slice(-4)}`,
                sanctionDate:
                  selectedFile.sanctionDetails?.sanctionDate ||
                  new Date().toISOString().slice(0, 10),
                validUntil:
                  selectedFile.sanctionDetails?.validUntil ||
                  new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
                conditions: ['Zero advance cash fee', 'NPCI NACH e-Mandate Active'],
                ...(targetStatus === 'disbursed'
                  ? {
                      disbursementDate: new Date().toISOString().slice(0, 10),
                      disbursedAmount: Math.max(
                        0,
                        amt - (Math.round(amt * 0.03) + Math.round(Math.round(amt * 0.03) * 0.18))
                      ),
                      disbursementUtr: utr,
                    }
                  : {}),
              },
            }
          : {}),
        timeline: [
          {
            id: `tl-wh-${Date.now()}`,
            timestamp: new Date().toISOString(),
            title: `Partner Webhook (${eventType}) Received`,
            description: `${partner} pushed webhook ${res.deliveryId} -> status moved to ${targetStatus}${targetStatus === 'disbursed' ? ` (UTR: ${utr})` : ''}.`,
            actor: `${partner} Webhook API`,
            stage: targetStatus,
            isClientVisible: true,
          },
          ...selectedFile.timeline,
        ],
      });

      setWebhookStatusMsg(
        `Webhook ${res.deliveryId} verified & pushed ${selectedFile.id} -> ${targetStatus.toUpperCase()}`
      );
      await refreshWebhookConsole();
    } catch (err) {
      setWebhookStatusMsg(
        err instanceof Error ? err.message : 'Webhook simulation failed'
      );
      setWebhookBusy(false);
    }
  };

  const handleRunSignedSelfTest = async () => {
    setWebhookBusy(true);
    try {
      const res = await triggerSignedTestWebhookApi(selectedFile?.id || 'VR-2026-8941');
      setWebhookStatusMsg(
        `HMAC-SHA256 Signed Test Verified (${res.signature.slice(0, 22)}...)`
      );
      await refreshWebhookConsole();
    } catch {
      setWebhookStatusMsg('API backend unreachable.');
      setWebhookBusy(false);
    }
  };

  const handleSimulatePgFeeWebhook = async (
    feeType: 'documentation_fee' | 'processing_fee_gst'
  ) => {
    if (!selectedFile) return;
    setWebhookBusy(true);
    setWebhookStatusMsg(null);
    const baseLoan =
      selectedFile.sanctionDetails?.sanctionedAmount ||
      selectedFile.loanRequest.requestedAmount;
    const procTotal = Math.round(baseLoan * 0.03) + Math.round(Math.round(baseLoan * 0.03) * 0.18);
    const amountInr = feeType === 'documentation_fee' ? 999 : procTotal;

    try {
      const res = await simulatePaymentGatewayWebhookApi({
        applicationId: selectedFile.id,
        feeType,
        amountInr,
        gateway: 'razorpay',
      });

      const existingChecklist = selectedFile.disbursalChecklist || {
        pennyDropVerified: false,
        eMandateStatus: 'Not Started' as const,
      };
      const nowIso = new Date().toISOString();

      if (feeType === 'documentation_fee') {
        updateApplication(selectedFile.id, {
          disbursalChecklist: {
            ...existingChecklist,
            docFeeAmount: 999,
            docFeeStatus: 'Verified Paid',
            docFeeUtr: res.payment.utr,
            docFeePaidAt: nowIso,
            docFeeVerifiedAt: nowIso,
          },
          timeline: [
            {
              id: `tl-pg-${Date.now()}`,
              timestamp: nowIso,
              title: `PG Webhook Auto-Verified ₹999 Documentation Fee`,
              description: `${res.payment.gateway} webhook confirmed ₹999 documentation payment (UTR: ${res.payment.utr}).`,
              actor: 'Automated Payment Gateway Webhook',
              stage: selectedFile.status,
              isClientVisible: true,
            },
            ...selectedFile.timeline,
          ],
        });
      } else {
        updateApplication(selectedFile.id, {
          disbursalChecklist: {
            ...existingChecklist,
            processingFeePct: 3,
            processingFeeGstPct: 18,
            processingFeeBaseAmount: Math.round(baseLoan * 0.03),
            processingFeeGstAmount: Math.round(Math.round(baseLoan * 0.03) * 0.18),
            processingFeeTotalAmount: procTotal,
            processingFeeStatus: 'Verified Paid',
            processingFeeUtr: res.payment.utr,
            processingFeePaidAt: nowIso,
            processingFeeVerifiedAt: nowIso,
            transferEnabledByAdmin: true,
            transferEnabledAt: nowIso,
          },
          timeline: [
            {
              id: `tl-pg-${Date.now()}`,
              timestamp: nowIso,
              title: `PG Webhook Auto-Verified 3% (+ 18% GST) Fee & Enabled Transfer ✓`,
              description: `${res.payment.gateway} webhook captured ${formatINR(amountInr)} (UTR: ${res.payment.utr}) and unlocked My Loan Balance transfer.`,
              actor: 'Automated Payment Gateway Webhook',
              stage: selectedFile.status,
              isClientVisible: true,
            },
            ...selectedFile.timeline,
          ],
        });
      }

      setWebhookStatusMsg(
        `PG Webhook captured ${formatINR(amountInr)} (${feeType}) · UTR ${res.payment.utr} & synced to ${selectedFile.id}`
      );
      await refreshWebhookConsole();
    } catch (err) {
      setWebhookStatusMsg(
        err instanceof Error ? err.message : 'PG Webhook test failed'
      );
      setWebhookBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top FinTech Ops Command Banner */}
      <div className="bg-slate-950 text-white rounded-2xl p-5 sm:p-6 border border-amber-400/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-amber-400 font-bold uppercase tracking-wider">
            <Sparkles className="w-4 h-4" />
            <span>FinTech Underwriting Engine · FOIR &amp; DSA Payout Desk</span>
          </div>
          <h2 className="text-lg sm:text-2xl font-black tracking-tight">
            Automated Credit Risk Grader, Bank Matcher &amp; Commission Ledger
          </h2>
          <p className="text-xs text-slate-300 max-w-2xl">
            Evaluate client FOIR &amp; CIBIL eligibility across all 8 banking/NBFC partners in real time, route rejected/500+ CIBIL files to the highest-approval desk, and track DSA payouts.
          </p>
        </div>

        <button
          type="button"
          onClick={() => exportApplicationsCsv(applications)}
          className="min-h-[46px] px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-xl flex items-center justify-center gap-2 shrink-0 transition-colors shadow-sm"
        >
          <Download className="w-4 h-4" />
          <span>Export Full Pipeline CSV ({applications.length})</span>
        </button>
      </div>

      {assignToast && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 rounded-xl text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{assignToast}</span>
        </div>
      )}

      {/* Split Workspace: Left Interactive FOIR Engine | Right Live 8-Partner Match Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Cols: Live FOIR & Eligibility Simulator */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                FOIR &amp; Underwriting Simulator
              </h3>
            </div>
            <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded border ${riskTier.color}`}>
              {riskTier.label}
            </span>
          </div>

          {/* Load directly from active pipeline file */}
          <div className="text-xs space-y-1.5">
            <label className="text-slate-600 dark:text-slate-400 font-semibold block">
              Load Metrics from Active Loan File
            </label>
            <div className="flex items-center gap-2">
              <select
                value={selectedFileId}
                onChange={(e) => handleLoadFromFile(e.target.value)}
                className="flex-1 min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white"
              >
                {applications.map((app) => (
                  <option key={app.id} value={app.id}>
                    {app.id} — {app.customer.fullName} (CIBIL {app.financials.estimatedCibilScore})
                  </option>
                ))}
              </select>
              {selectedFile && (
                <button
                  type="button"
                  onClick={() => onOpenApplication(selectedFile)}
                  className="min-h-[44px] px-3 py-2 bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 rounded-xl text-xs font-bold shrink-0 transition-colors"
                >
                  Open File
                </button>
              )}
            </div>
          </div>

          {/* Inputs */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Monthly Income (₹)</label>
              <input
                type="number"
                step={5000}
                value={income}
                onChange={(e) => setIncome(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Existing EMIs (₹)</label>
              <input
                type="number"
                step={1000}
                value={existingEmi}
                onChange={(e) => setExistingEmi(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">CIBIL Score</label>
              <input
                type="number"
                min={300}
                max={900}
                value={cibil}
                onChange={(e) => setCibil(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="text-slate-600 dark:text-slate-400 font-semibold block mb-1">Loan Amount (₹)</label>
              <input
                type="number"
                step={25000}
                value={reqAmount}
                onChange={(e) => setReqAmount(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* FOIR Health Output */}
          <div className="p-4 rounded-xl bg-slate-900 dark:bg-slate-950 border border-slate-800 text-white space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Proposed Loan EMI ({tenureMonths} mo)</span>
              <strong className="font-mono text-base text-amber-400 tabular-nums">
                {formatINR(proposedEmi)}/mo
              </strong>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800 text-xs">
              <div>
                <span className="text-[10px] text-slate-400 block">Current FOIR</span>
                <strong className="font-mono text-sm tabular-nums">{currentFoirPct}%</strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Post-Loan FOIR</span>
                <strong
                  className={`font-mono text-sm tabular-nums ${
                    postLoanFoirPct <= 55
                      ? 'text-emerald-400'
                      : postLoanFoirPct <= 68
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  {postLoanFoirPct}%
                </strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Max EMI Cap</span>
                <strong className="font-mono text-sm text-white tabular-nums">
                  {formatINR(netEligibleEmi)}
                </strong>
              </div>
            </div>

            <p className="text-[11px] text-slate-300 leading-relaxed pt-1">
              {postLoanFoirPct > 60
                ? 'Underwriter Advisory: Reduce requested amount, stretch tenure to 60 months, or route to Muthoot Finance (collateral-backed) / Si Creva NBFC alternate cashflow desk.'
                : cibil < 600
                ? 'Underwriter Advisory: 500+ Inclusion Profile — Route directly to Muthoot Finance, Home Credit, Si Creva Capital, or TVS Credit.'
                : 'Underwriter Advisory: Healthy FOIR & score — eligible for lowest prime ROI negotiation with Axis Bank, Aditya Birla Capital, or Bajaj Finserv.'}
            </p>
          </div>
        </div>

        {/* Right 7 Cols: Live 8-Partner Automated Lender Ranker */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Smart Lender Match Matrix (All 8 Partners Ranked)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click &ldquo;Route File&rdquo; to assign the selected dossier ({selectedFile?.id}) directly to that partner desk.
              </p>
            </div>
          </div>

          <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
            {rankedPartners.map(({ partner, roi, estEmi, estCommission, matchStatus }) => (
              <div
                key={partner.id}
                className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs transition-all ${
                  matchStatus === 'Strong Match'
                    ? 'bg-emerald-50/50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                    : matchStatus === 'Conditional'
                    ? 'bg-amber-50/40 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 opacity-75'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="inline-block dark:bg-white dark:px-2 dark:py-0.5 dark:rounded-lg">
                    <PartnerLogo partner={partner.name} size="sm" variant="full" />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-[11px]">
                  <div>
                    <span className="text-slate-400 block">Min CIBIL</span>
                    <strong className="font-mono text-slate-900 dark:text-white">{partner.minCibil}+</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Est. EMI @ {roi}%</span>
                    <strong className="font-mono text-slate-900 dark:text-white tabular-nums">{formatINR(estEmi)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">DSA Payout</span>
                    <strong className="font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {formatINR(estCommission)}
                    </strong>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                      matchStatus === 'Strong Match'
                        ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300'
                        : matchStatus === 'Conditional'
                        ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-300'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {matchStatus}
                  </span>

                  {selectedFile && (
                    <button
                      type="button"
                      onClick={() => handleAssignPartnerToSelectedFile(partner.name)}
                      className="min-h-[36px] px-3 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg text-[11px] flex items-center gap-1 transition-colors"
                    >
                      <span>Route File</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Section: Partner-Wise Disbursement & DSA Commission Revenue Ledger */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="px-5 py-4 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Institutional Partner Volume &amp; DSA Commission Ledger
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Real-time pipeline volume and projected agency commission across active partner files.
              </p>
            </div>
          </div>
          <div className="text-right">
            <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">
              Est. Sanctioned DSA Commission
            </span>
            <strong className="font-mono text-lg font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatINR(totalDsaCommission)}
            </strong>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-bold">
              <tr>
                <th className="py-3 px-4">Lending Partner</th>
                <th className="py-3 px-4 text-center">Files Routed</th>
                <th className="py-3 px-4 text-center">Sanctioned / Disbursed</th>
                <th className="py-3 px-4 text-right">Pipeline Volume</th>
                <th className="py-3 px-4 text-right">Sanctioned Volume</th>
                <th className="py-3 px-4 text-right">DSA Slab</th>
                <th className="py-3 px-4 text-right">Est. Commission</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {partnerAnalytics.map((row) => (
                <tr key={row.partner.id} className="hover:bg-amber-50/30 dark:hover:bg-slate-800/50 transition-colors">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="inline-block dark:bg-white dark:px-2 dark:py-0.5 dark:rounded-lg">
                      <PartnerLogo partner={row.partner.name} size="sm" variant="full" />
                    </div>
                  </td>
                  <td className="py-3 px-4 text-center font-mono font-bold text-slate-900 dark:text-white">
                    {row.totalFiles}
                  </td>
                  <td className="py-3 px-4 text-center font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    {row.sanctionedCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                    {formatINRShort(row.pipelineVol)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatINRShort(row.totalVolume)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-600 dark:text-slate-400">
                    {row.payoutRate.toFixed(2)}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatINR(row.commissionEarned)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Priority Mobile Callback Queue Desk (Synced with Public Trust Charter & Client App) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="px-5 py-4 bg-slate-950 text-white border-b border-amber-400/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-amber-400" />
            <div>
              <h3 className="text-sm font-extrabold text-white">
                Senior Underwriter Priority Callback Queue ({callbacks.length})
              </h3>
              <p className="text-[11px] text-slate-400">
                15-minute mobile callback slots &amp; regional language requests submitted by customers.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold text-amber-400">
            {callbacks.filter((c) => c.status === 'Pending Call').length} Pending Calls
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {callbacks.map((cb) => (
            <div
              key={cb.id}
              className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs hover:bg-amber-50/20 dark:hover:bg-slate-800/40"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-slate-500 dark:text-slate-400">{cb.id}</span>
                  <strong className="text-sm text-slate-900 dark:text-white">{cb.name}</strong>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">+91 {cb.phone}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-[11px]">
                    {cb.language}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  <strong className="text-slate-800 dark:text-slate-200">Goal:</strong> {cb.loanCategory} · <strong className="text-slate-800 dark:text-slate-200">Slot:</strong> {cb.preferredSlot}{' '}
                  {cb.assignedRmCode && (
                    <span className="font-mono text-slate-500 dark:text-slate-400">· RM: {cb.assignedRmCode}</span>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {(['Pending Call', 'Spoken / Assessing', 'File Logged'] as CallbackStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleUpdateCallbackStatus(cb.id, st)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                      cb.status === st
                        ? st === 'File Logged'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : st === 'Spoken / Assessing'
                          ? 'bg-amber-400 text-slate-950 border-amber-500'
                          : 'bg-slate-900 dark:bg-slate-700 text-white border-slate-900 dark:border-slate-600'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* GRO Grievance Redressal Officer Escalation Queue (48-Hr SLA) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-300 dark:border-amber-800/70 overflow-hidden shadow-xs">
        <div className="px-5 py-4 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-amber-800 dark:text-amber-400" />
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                GRO Grievance &amp; Client Support Escalation Queue ({grievances.length})
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Reply directly to borrower queries and resolve tickets — updates sync live to the borrower portal.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold text-amber-900 dark:text-amber-300">
            {grievances.filter((g) => g.status !== 'Resolved').length} Open / Under Review
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {grievances.map((tk) => (
            <div key={tk.id} className="p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-slate-500 dark:text-slate-400">{tk.id}</span>
                  <strong className="text-slate-900 dark:text-white">{tk.clientName}</strong>
                  <span className="font-mono text-slate-600 dark:text-slate-400">({tk.applicationId})</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-[10px]">
                    {tk.category}
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                    tk.status === 'Resolved'
                      ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300'
                      : tk.status === 'Under GRO Review'
                      ? 'bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-300'
                      : 'bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300'
                  }`}
                >
                  {tk.status}
                </span>
              </div>

              <div className="text-slate-800 dark:text-slate-100 font-bold">{tk.subject}</div>
              <p className="text-slate-600 dark:text-slate-400">{tk.description}</p>

              {tk.adminReply && (
                <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg text-emerald-900 dark:text-emerald-200 text-[11px]">
                  <strong>Published Reply:</strong> {tk.adminReply}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  type="text"
                  value={replyDrafts[tk.id] ?? tk.adminReply ?? ''}
                  onChange={(e) =>
                    setReplyDrafts((prev) => ({ ...prev, [tk.id]: e.target.value }))
                  }
                  placeholder="Write official GRO response for borrower..."
                  className="flex-1 p-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleReplyGrievance(tk.id, 'Under GRO Review')}
                    className="min-h-[36px] px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-lg text-[11px]"
                  >
                    Mark Under Review
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReplyGrievance(tk.id, 'Resolved')}
                    className="min-h-[36px] px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-[11px]"
                  >
                    Publish &amp; Resolve
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* FinTech Launch Readiness: Webhook & Verification API Monitor */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="px-5 py-4 bg-slate-950 text-white border-b border-amber-400/20 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Webhook className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-extrabold text-white">
                  FinTech Webhook &amp; Verification API Monitor
                </h3>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-black ${
                    apiHealthOk === true
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                      : apiHealthOk === false
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {apiHealthOk === true
                    ? 'API LIVE ✓'
                    : apiHealthOk === false
                    ? 'OFFLINE'
                    : 'CHECKING...'}
                </span>
                {secretConfigured !== null && (
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-black ${
                      secretConfigured
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                        : 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                    }`}
                  >
                    {secretConfigured
                      ? 'ENV SECRET ACTIVE ✓'
                      : secretMode === 'persisted-instance-key'
                      ? '256-BIT PERSISTED KEY ✓'
                      : 'DEV FALLBACK KEY'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Lender Webhook: <code className="font-mono text-amber-300">/api/webhooks/lender-update</code> · PG Webhook: <code className="font-mono text-emerald-300">/api/webhooks/payment-gateway</code>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
            <button
              type="button"
              onClick={() => {
                const url = `${window.location.origin}/api/webhooks/lender-update`;
                if (navigator.clipboard) {
                  void navigator.clipboard.writeText(url);
                  setCopiedWebhookUrl(true);
                  setTimeout(() => setCopiedWebhookUrl(false), 2000);
                }
              }}
              className="min-h-[36px] px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-lg border border-slate-700 flex items-center gap-1.5"
            >
              {copiedWebhookUrl ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-amber-400" />
              )}
              <span>{copiedWebhookUrl ? 'Webhook URL Copied' : 'Copy Webhook URL'}</span>
            </button>
            <button
              type="button"
              disabled={webhookBusy}
              onClick={() => void handleRunSignedSelfTest()}
              className="min-h-[36px] px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-lg flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Test HMAC Signature</span>
            </button>
            <button
              type="button"
              disabled={webhookBusy}
              onClick={() => void refreshWebhookConsole()}
              className="min-h-[36px] px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-lg"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${webhookBusy ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-4 text-xs">
          {webhookStatusMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 font-bold">
              {webhookStatusMsg}
            </div>
          )}

          {/* 6-Item Launch Readiness Live Matrix */}
          {launchReadiness && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-slate-900 dark:text-white">1. HMAC Signing Key</strong>
                  <span className="px-2 py-0.5 rounded text-[10px] font-black bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300">
                    {launchReadiness.pillars.webhookSigning.configuredInEnv ? 'ENV SECRET' : 'AUTO 256-BIT KEY'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {launchReadiness.pillars.webhookSigning.algorithm} · Set <code className="font-mono">UDAAN_WEBHOOK_SECRET</code> in Secrets for multi-instance sync.
                </p>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-slate-900 dark:text-white">2. Firebase Auth Domains</strong>
                  <span className="px-2 py-0.5 rounded text-[10px] font-black bg-sky-100 dark:bg-sky-900/50 text-sky-800 dark:text-sky-300">
                    {launchReadiness.pillars.firebaseAuthDomains.projectId || 'CONFIGURED'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                  Preview Hosts: {launchReadiness.pillars.firebaseAuthDomains.recommendedAuthorizedDomains.join(', ')}
                </p>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-slate-900 dark:text-white">3. Email OTP Signup &amp; Login</strong>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-black ${
                      launchReadiness.pillars.smsOtp.emailLiveConfigured
                        ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300'
                        : 'bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-300'
                    }`}
                  >
                    {launchReadiness.pillars.smsOtp.emailLiveConfigured
                      ? `EMAIL OTP LIVE ✓`
                      : 'EMAIL OTP + FALLBACK'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Mandatory 6-digit Email OTP active on <code className="font-mono">/api/auth/send-otp</code> before signup. Add free Gmail App Password (<code className="font-mono">GMAIL_USER</code>) in Secrets for inbox delivery.
                </p>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-slate-900 dark:text-white">4. UPI / PG Webhook</strong>
                  <span className="px-2 py-0.5 rounded text-[10px] font-black bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300">
                    {launchReadiness.pillars.paymentGateway.razorpayWebhookConfigured ||
                    launchReadiness.pillars.paymentGateway.cashfreeWebhookConfigured
                      ? 'PG SECRET LIVE'
                      : 'MANUAL QR + PG ENDPOINT READY'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Auto-verifies Razorpay/Cashfree HMAC on <code className="font-mono">/api/webhooks/payment-gateway</code> ({launchReadiness.pillars.paymentGateway.verifiedPaymentsCount} verified).
                </p>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-slate-900 dark:text-white">5. Free Email &amp; OTP SMTP</strong>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-black ${
                      launchReadiness.pillars.emailService.liveProviderConfigured
                        ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300'
                        : 'bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-300'
                    }`}
                  >
                    {launchReadiness.pillars.emailService.liveProviderConfigured
                      ? launchReadiness.pillars.emailService.provider.toUpperCase()
                      : 'PORTAL + GMAIL SMTP READY'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Supports free <code className="font-mono">GMAIL_USER</code>+<code className="font-mono">GMAIL_APP_PASSWORD</code>, custom SMTP, or <code className="font-mono">RESEND_API_KEY</code> for live OTP &amp; alerts.
                </p>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-slate-900 dark:text-white">6. Persistent Webhook Log</strong>
                  <span className="px-2 py-0.5 rounded text-[10px] font-black bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300">
                    DISK PERSISTED ✓ ({launchReadiness.pillars.persistentLedger.recordCount})
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Atomic JSON disk persistence enabled ({launchReadiness.pillars.persistentLedger.ledgerFile}) — survives server restarts.
                </p>
              </div>
            </div>
          )}

          {selectedFile && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <strong className="text-slate-900 dark:text-white block">
                    Simulate Real Partner Webhook for File: <span className="font-mono">{selectedFile.id}</span>
                  </strong>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Triggers <code className="font-mono">POST /api/webhooks/lender-update</code> or <code className="font-mono">/api/webhooks/payment-gateway</code> and syncs live status.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={webhookBusy}
                    onClick={() => void handleSimulatePartnerWebhook('underwriting')}
                    className="min-h-[36px] px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 font-bold rounded-lg"
                  >
                    Webhook: Underwriting
                  </button>
                  <button
                    type="button"
                    disabled={webhookBusy}
                    onClick={() => void handleSimulatePartnerWebhook('approved')}
                    className="min-h-[36px] px-3 py-1.5 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-amber-400 dark:text-slate-950 font-bold rounded-lg"
                  >
                    Webhook: Sanctioned ✓
                  </button>
                  <button
                    type="button"
                    disabled={webhookBusy}
                    onClick={() => void handleSimulatePartnerWebhook('disbursed')}
                    className="min-h-[36px] px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg"
                  >
                    Webhook: Disbursed UTR
                  </button>
                </div>
              </div>

              <div className="pt-2.5 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Payment Gateway Auto-Capture Test:
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={webhookBusy}
                    onClick={() => void handleSimulatePgFeeWebhook('documentation_fee')}
                    className="min-h-[34px] px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg text-[11px]"
                  >
                    PG Webhook: ₹999 Doc Fee Paid
                  </button>
                  <button
                    type="button"
                    disabled={webhookBusy}
                    onClick={() => void handleSimulatePgFeeWebhook('processing_fee_gst')}
                    className="min-h-[34px] px-3 py-1 bg-emerald-700 hover:bg-emerald-600 text-white font-bold rounded-lg text-[11px]"
                  >
                    PG Webhook: 3%+GST Paid &amp; Unlock Transfer
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 px-3">Direction</th>
                  <th className="py-2.5 px-3">Event Type</th>
                  <th className="py-2.5 px-3">File ID</th>
                  <th className="py-2.5 px-3">Summary</th>
                  <th className="py-2.5 px-3 text-right">Auth / HTTP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                {webhookLogs.slice(0, 12).map((log) => (
                  <tr key={log.id} className="hover:bg-amber-50/20 dark:hover:bg-slate-800/50">
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-black ${
                          log.direction === 'INBOUND'
                            ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300'
                            : log.direction === 'VERIFICATION'
                            ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-300'
                            : 'bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-sky-300'
                        }`}
                      >
                        {log.direction}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                      {log.eventType}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {log.applicationId}
                    </td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-400 max-w-[320px] truncate">
                      {log.summary}
                    </td>
                    <td className="py-2 px-3 text-right font-mono whitespace-nowrap">
                      <span
                        className={`font-bold ${
                          log.verified && log.httpStatus < 400
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {log.verified ? 'HMAC ✓' : 'UNVERIFIED'} · {log.httpStatus}
                      </span>
                    </td>
                  </tr>
                ))}
                {webhookLogs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500 dark:text-slate-400">
                      No webhook deliveries logged yet. Click &ldquo;Test HMAC Signature&rdquo; above.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
