import React, { useEffect, useState } from 'react';
import { AppAdminConfig, LoanApplication } from '../../types/loan';
import { getAppConfig, saveAppConfig } from '../../utils/storage';
import { DocFeeTrustExplainerCard } from '../customer/DocFeeTrustExplainerCard';
import { DisbursalReadinessBar } from '../customer/DisbursalReadinessBar';
import {
  CheckCircle2,
  Eye,
  ListChecks,
  RotateCcw,
  Save,
  ShieldCheck,
  Building2,
} from 'lucide-react';

interface AdminTrustPolicyPanelProps {
  onRefresh?: () => void;
}

const DEFAULT_HEADING = 'Why This ₹999 Fee? · Official Invoice & Refund Guarantee';
const DEFAULT_PURPOSE =
  'Covers digital loan agreement documentation, e-stamp execution, and legal file preparation against an official invoice.';
const DEFAULT_POLICY =
  '100% refundable after loan disbursal (or if cancelled before final execution). Raise a refund request directly from Profile -> Refundable Deposit Balance and track live status with bank UTR.';
const DEFAULT_SLA = '3–5 business days';
const DEFAULT_READINESS_TITLE = 'Disbursal Readiness Summary';
const DEFAULT_READINESS_SUBTITLE =
  'Simple checklist showing when and why your loan transfers to your bank.';
const DEFAULT_READINESS_RULE =
  'Money transfers to your verified bank account as soon as all required steps show Verified ✓.';

export const AdminTrustPolicyPanel: React.FC<AdminTrustPolicyPanelProps> = ({
  onRefresh,
}) => {
  const [config, setConfig] = useState<AppAdminConfig>(() => getAppConfig());
  const [previewStage, setPreviewStage] = useState<
    'pending' | 'under_verification' | 'verified' | 'eligible' | 'refunded'
  >('pending');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const onSync = () => setConfig(getAppConfig());
    window.addEventListener('vittriddhi_storage_update', onSync);
    return () => window.removeEventListener('vittriddhi_storage_update', onSync);
  }, []);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3800);
  };

  const handleSave = () => {
    saveAppConfig(config);
    onRefresh?.();
    flash('Trust Card, Invoice Policy & Legal Details saved & synced live!');
  };

  const handleToggleVisible = () => {
    const nextVal = !(config.showDocFeeTrustCard !== false);
    const next = { ...config, showDocFeeTrustCard: nextVal };
    setConfig(next);
    saveAppConfig(next);
    onRefresh?.();
    flash(`Trust Card & Invoice Box: ${nextVal ? 'ON (Visible to Clients)' : 'OFF (Hidden)'}`);
  };

  const handleToggleReadinessBar = () => {
    const nextVal = !(config.showDisbursalReadinessBar !== false);
    const next = { ...config, showDisbursalReadinessBar: nextVal };
    setConfig(next);
    saveAppConfig(next);
    onRefresh?.();
    flash(
      `Disbursal Readiness Summary Bar: ${nextVal ? 'ON (Visible to Clients)' : 'OFF (Hidden)'}`
    );
  };

  const handleToggleDepositStep = () => {
    const nextVal = !(config.readinessShowDepositStep !== false);
    const next = { ...config, readinessShowDepositStep: nextVal };
    setConfig(next);
    saveAppConfig(next);
    onRefresh?.();
    flash(
      `Deposit Step in Checklist: ${nextVal ? 'SHOWN (5 Steps)' : 'HIDDEN (4 Steps · ₹0 Mode)'}`
    );
  };

  const handleResetReadinessCopy = () => {
    setConfig({
      ...config,
      readinessBarTitle: DEFAULT_READINESS_TITLE,
      readinessBarSubtitle: DEFAULT_READINESS_SUBTITLE,
      readinessTransferRuleNote: DEFAULT_READINESS_RULE,
    });
    flash('Default Readiness Bar copy restored. Click "Save & Publish Live" to apply.');
  };

  const handleResetCopy = () => {
    const next: AppAdminConfig = {
      ...config,
      docFeeTrustHeading: DEFAULT_HEADING,
      docFeePurposeNote: DEFAULT_PURPOSE,
      docFeeRefundPolicyText: DEFAULT_POLICY,
      docFeeRefundSlaText: DEFAULT_SLA,
      docFeeGstPercent: 18,
    };
    setConfig(next);
    flash('Default text restored. Click "Save & Publish Live" to apply.');
  };

  const feeAmt = config.documentationFeeAmount ?? 999;
  const companyUpiName = config.companyUpiName || 'Udaan Finance Private Limited';
  const companyUpiId = config.companyUpiId || 'udaanfinance.corp@icici';
  const companyBankLabel =
    config.companyBankAccountLabel || 'ICICI Bank · Corporate Current A/C · BKC Mumbai';
  const feeTitle =
    config.documentationFeeTitle ||
    'Documentation, Stamp Duty & Legal File Execution Fee';

  const legalFieldsFilled = [
    config.companyCinNumber,
    config.companyGstNumber,
    config.companyOfficeAddress,
    config.companySupportPhone,
    config.companySupportEmail,
    config.companyGroName,
    config.companyGroContact,
  ].filter((v) => (v || '').trim().length > 0).length;

  const sampleApp: LoanApplication = {
    id: 'LN-PREVIEW-2026',
    status: previewStage === 'eligible' || previewStage === 'refunded' ? 'disbursed' : 'approved',
    assignedPartner: 'Aditya Birla Capital',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    customer: {
      fullName: 'Sample Borrower',
      mobile: '9800000000',
      email: 'preview@example.com',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      panNumber: 'ABCDE1234F',
      aadhaarLast4: '1234',
      dob: '1994-01-01',
      gender: 'Male',
      residenceType: 'Owned',
      currentAddress: 'Mumbai, Maharashtra',
    },
    financials: {
      employmentType: 'Salaried',
      employerOrBusinessName: 'Preview Corp',
      designationOrNature: 'Executive',
      monthlyInHandIncome: 50000,
      salaryCreditBank: 'HDFC Bank',
      existingActiveEmis: 0,
      estimatedCibilScore: 760,
      experienceYears: 4,
    },
    loanRequest: {
      loanType: 'Personal Loan',
      requestedAmount: 200000,
      requestedTenureMonths: 36,
      loanPurpose: 'Personal',
      preferredPartner: 'Best Match',
    },
    documents: [],
    timeline: [],
    internalNotes: [],
    disbursalChecklist: {
      pennyDropVerified: true,
      sanctionAcceptedAt:
        previewStage === 'pending' ? undefined : new Date().toISOString(),
      eMandateStatus:
        previewStage === 'verified' ||
        previewStage === 'eligible' ||
        previewStage === 'refunded'
          ? 'Verified Active'
          : previewStage === 'under_verification'
          ? 'Pending Auth'
          : 'Not Started',
      docFeeAmount: feeAmt,
      docFeeStatus:
        previewStage === 'pending'
          ? 'Pending Payment'
          : previewStage === 'under_verification'
          ? 'Under Verification'
          : 'Verified Paid',
      ...(previewStage === 'eligible' ? { depositRefundUnlockedByAdmin: true } : {}),
      ...(previewStage === 'refunded'
        ? {
            refundRecord: {
              id: 'RF-DEMO-01',
              applicationId: 'LN-PREVIEW-2026',
              clientName: 'Sample Borrower',
              clientPhone: '9800000000',
              feeType: '₹999 Documentation Fee',
              originalPaidAmount: feeAmt,
              deductionAmount: 0,
              refundAmount: feeAmt,
              status: 'Processed',
              mode: 'UPI',
              refundUtr: 'UTR609812345678',
              reason: 'Preview settled refund',
              requestedAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              timeline: [],
            },
          }
        : {}),
    },
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              ₹{feeAmt} Trust, Invoice &amp; Refund Guarantee Tool
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dedicated control box to edit the fee breakdown, GST %, written refund policy, real CIN / GSTIN / GRO details, and the 1-Screen Disbursal Readiness Summary Bar with instant live client preview.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleVisible}
            className={`px-3.5 py-2 rounded-xl text-xs font-black transition-colors border ${
              config.showDocFeeTrustCard !== false
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-700'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600'
            }`}
          >
            Card: {config.showDocFeeTrustCard !== false ? 'ON (Live)' : 'OFF (Hidden)'}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shadow-2xs"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save &amp; Publish Live</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* 2-Column Editor + Live Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT: Control Inputs */}
        <div className="xl:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <strong className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              1. Fee, GST &amp; Refund Guarantee Copy
            </strong>
            <button
              type="button"
              onClick={handleResetCopy}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Copy</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="sm:col-span-3">
              <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                Trust Card Heading
              </label>
              <input
                type="text"
                value={config.docFeeTrustHeading ?? DEFAULT_HEADING}
                onChange={(e) => setConfig({ ...config, docFeeTrustHeading: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                Deposit Amount (₹)
              </label>
              <input
                type="number"
                min={0}
                value={config.documentationFeeAmount ?? 999}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  setConfig({
                    ...config,
                    documentationFeeAmount: Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : 999,
                  });
                }}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono"
              />
            </div>

            <div>
              <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                GST % (0–28%)
              </label>
              <input
                type="number"
                min={0}
                max={28}
                value={config.docFeeGstPercent ?? 18}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  setConfig({
                    ...config,
                    docFeeGstPercent: Number.isFinite(raw) ? Math.max(0, Math.min(28, raw)) : 18,
                  });
                }}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono"
              />
            </div>

            <div>
              <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                Refund SLA Days
              </label>
              <input
                type="text"
                value={config.docFeeRefundSlaText ?? DEFAULT_SLA}
                onChange={(e) => setConfig({ ...config, docFeeRefundSlaText: e.target.value })}
                placeholder="3–5 business days"
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                Fee Purpose Explanation (What ₹{feeAmt} covers)
              </label>
              <textarea
                rows={2}
                value={config.docFeePurposeNote ?? DEFAULT_PURPOSE}
                onChange={(e) => setConfig({ ...config, docFeePurposeNote: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                Written Refund Guarantee Policy
              </label>
              <textarea
                rows={3}
                value={config.docFeeRefundPolicyText ?? DEFAULT_POLICY}
                onChange={(e) => setConfig({ ...config, docFeeRefundPolicyText: e.target.value })}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <strong className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>2. Verified Company Legal &amp; GRO Details</span>
              </strong>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                {legalFieldsFilled}/7 Filled
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  Company CIN
                </label>
                <input
                  type="text"
                  value={config.companyCinNumber || ''}
                  onChange={(e) =>
                    setConfig({ ...config, companyCinNumber: e.target.value.toUpperCase() })
                  }
                  placeholder="Enter real registered CIN"
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  Company GSTIN
                </label>
                <input
                  type="text"
                  value={config.companyGstNumber || ''}
                  onChange={(e) =>
                    setConfig({ ...config, companyGstNumber: e.target.value.toUpperCase() })
                  }
                  placeholder="Enter real registered GSTIN"
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  Registered Office Address
                </label>
                <input
                  type="text"
                  value={config.companyOfficeAddress || ''}
                  onChange={(e) => setConfig({ ...config, companyOfficeAddress: e.target.value })}
                  placeholder="Enter real office address"
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  Support Phone
                </label>
                <input
                  type="text"
                  value={config.companySupportPhone || ''}
                  onChange={(e) => setConfig({ ...config, companySupportPhone: e.target.value })}
                  placeholder="+91 ..."
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  Support Email
                </label>
                <input
                  type="email"
                  value={config.companySupportEmail || ''}
                  onChange={(e) => setConfig({ ...config, companySupportEmail: e.target.value })}
                  placeholder="support@yourcompany.com"
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  GRO Officer Name
                </label>
                <input
                  type="text"
                  value={config.companyGroName || ''}
                  onChange={(e) => setConfig({ ...config, companyGroName: e.target.value })}
                  placeholder="Grievance Officer Name"
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  GRO Contact (Email / Phone)
                </label>
                <input
                  type="text"
                  value={config.companyGroContact || ''}
                  onChange={(e) => setConfig({ ...config, companyGroContact: e.target.value })}
                  placeholder="gro@yourcompany.com"
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <p className="text-[11px] text-amber-800 dark:text-amber-300">
              Blank fields automatically stay hidden from customers. Fill only real registered company details.
            </p>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                <ListChecks className="w-3.5 h-3.5 text-amber-600" />
                <span>3. Disbursal Readiness Summary Bar Control</span>
              </strong>
              <button
                type="button"
                onClick={handleResetReadinessCopy}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Text</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleToggleReadinessBar}
                className={`px-3 py-2.5 rounded-xl text-xs font-black border text-left transition-colors ${
                  config.showDisbursalReadinessBar !== false
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                    : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <span className="block">
                  Progress Bar: {config.showDisbursalReadinessBar !== false ? 'ON (Live)' : 'OFF (Hidden)'}
                </span>
                <span className="block text-[10px] font-semibold opacity-80 mt-0.5">
                  Shows at top of Loan Vault &amp; Disbursal Desk
                </span>
              </button>

              <button
                type="button"
                onClick={handleToggleDepositStep}
                className={`px-3 py-2.5 rounded-xl text-xs font-black border text-left transition-colors ${
                  config.readinessShowDepositStep !== false
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 dark:border-amber-700 text-amber-950 dark:text-amber-200'
                    : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <span className="block">
                  Deposit Step: {config.readinessShowDepositStep !== false ? 'ON (5 Steps)' : 'OFF (4 Steps)'}
                </span>
                <span className="block text-[10px] font-semibold opacity-80 mt-0.5">
                  Turn OFF if ₹0 upfront deposit mode
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 text-xs">
              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  Checklist Bar Title
                </label>
                <input
                  type="text"
                  value={config.readinessBarTitle ?? DEFAULT_READINESS_TITLE}
                  onChange={(e) => setConfig({ ...config, readinessBarTitle: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  Checklist Subtitle
                </label>
                <input
                  type="text"
                  value={config.readinessBarSubtitle ?? DEFAULT_READINESS_SUBTITLE}
                  onChange={(e) => setConfig({ ...config, readinessBarSubtitle: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                  &ldquo;When &amp; Why Money Transfers&rdquo; Note
                </label>
                <textarea
                  rows={2}
                  value={config.readinessTransferRuleNote ?? DEFAULT_READINESS_RULE}
                  onChange={(e) =>
                    setConfig({ ...config, readinessTransferRuleNote: e.target.value })
                  }
                  className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Toggle buttons apply instantly. Click &ldquo;Save &amp; Publish Live&rdquo; above after editing text fields.
            </p>
          </div>
        </div>

        {/* RIGHT: Real-Time Client Preview */}
        <div className="xl:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
            <strong className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-amber-600" />
              <span>Live Client Screen Preview</span>
            </strong>
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'pending', label: 'Unpaid' },
                  { id: 'under_verification', label: 'Paid' },
                  { id: 'verified', label: 'Verified' },
                  { id: 'eligible', label: 'Eligible' },
                  { id: 'refunded', label: 'Refunded' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setPreviewStage(s.id)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                    previewStage === s.id
                      ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {config.showDisbursalReadinessBar === false ? (
            <div className="p-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
              Disbursal Readiness Summary Bar is currently <strong>OFF (Hidden)</strong> from clients. Turn it <strong>ON</strong> in Section 3 to preview.
            </div>
          ) : (
            <DisbursalReadinessBar app={sampleApp} appConfig={config} />
          )}

          {config.showDocFeeTrustCard === false ? (
            <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
              Trust Card is currently <strong>OFF (Hidden)</strong> from clients. Turn it <strong>ON</strong> above to preview and show it on the ₹{feeAmt} payment page.
            </div>
          ) : (
            <DocFeeTrustExplainerCard
              app={sampleApp}
              appConfig={config}
              feeAmount={feeAmt}
              feeTitle={feeTitle}
              companyUpiName={companyUpiName}
              companyUpiId={companyUpiId}
              companyBankLabel={companyBankLabel}
            />
          )}
        </div>
      </div>
    </div>
  );
};
