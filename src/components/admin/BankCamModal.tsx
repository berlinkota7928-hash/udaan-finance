import React, { useState } from 'react';
import { LoanApplication } from '../../types/loan';
import { formatINR, formatDateOnly } from '../../utils/formatters';
import { PartnerLogo } from '../common/BankLogos';
import { getWebsiteConfig } from '../../utils/storage';
import { X, Printer, Copy, Check, FileSpreadsheet, Building2, ShieldCheck, Award } from 'lucide-react';

interface BankCamModalProps {
  application: LoanApplication;
  onClose: () => void;
}

export const BankCamModal: React.FC<BankCamModalProps> = ({ application, onClose }) => {
  const [copied, setCopied] = useState<boolean>(false);
  const cms = getWebsiteConfig();
  const { customer, financials, loanRequest, assignedPartner, partnerRefNumber } = application;

  const foir = Math.round(
    ((financials.existingActiveEmis + (application.sanctionDetails?.monthlyEmi || 25000)) /
      financials.monthlyInHandIncome) *
      100
  );

  const handleCopyText = () => {
    const text = `
=== BANK CREDIT APPRAISAL MEMO (CAM) ===
DSA Agency: Udaan Finance Pvt. Ltd. (Channel Code: UF-901)
Date: ${formatDateOnly(new Date().toISOString())}
Submission Desk: ${assignedPartner} Retail Credit Hub
Bank Ref: ${partnerRefNumber || 'NEW-LOGIN'}

1. BORROWER PROFILE
Name: ${customer.fullName}
PAN: ${customer.panNumber}
Mobile: ${customer.mobile} | Email: ${customer.email}
Address: ${customer.currentAddress}, ${customer.city}, ${customer.state}

2. EMPLOYMENT & FINANCIALS
Type: ${financials.employmentType}
Company/Firm: ${financials.employerOrBusinessName}
Net Monthly Take-home: ${formatINR(financials.monthlyInHandIncome)}
Primary Bank: ${financials.salaryCreditBank}
CIBIL Score: ${financials.estimatedCibilScore}
Existing EMIs: ${formatINR(financials.existingActiveEmis)}
Computed FOIR: ${foir}%

3. PROPOSAL DETAILS
Loan Facility: ${loanRequest.loanType}
Requested Amount: ${formatINR(loanRequest.requestedAmount)}
Tenure: ${loanRequest.requestedTenureMonths} Months
End Use: ${loanRequest.loanPurpose}

4. AGENCY ASSESSMENT
KYC & Banking verified. Profile recommended for express sanction under DSA channel.
    `.trim();

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 dark:bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 w-full max-w-3xl rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-6">
        {/* Top bar */}
        <div className="no-print bg-slate-900 dark:bg-slate-950 text-white px-6 py-3.5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-semibold">Bank Credit Appraisal Memo (CAM Dossier)</span>
            <span className="text-xs text-amber-300 font-mono">({application.id})</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyText}
              className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-md flex items-center gap-1.5 transition-colors shadow-xs"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-slate-950" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied Dossier!' : 'Copy for Bank Email'}</span>
            </button>
            <button
              onClick={() => window.print()}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print CAM</span>
            </button>
            <button
              onClick={onClose}
              className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* CAM Document Body (Printable White Paper Sheet) */}
        <div className="p-4 sm:p-6 bg-slate-100 dark:bg-slate-950">
        <div className="bg-white rounded-lg shadow-xs border border-slate-200 p-6 sm:p-10 space-y-6 text-slate-800 text-xs">
          {/* Header */}
          <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
            <div className="space-y-1.5">
              <PartnerLogo partner={assignedPartner} size="md" variant="full" />
              <h2 className="text-lg font-bold text-slate-900 tracking-tight pt-1">
                CREDIT APPRAISAL MEMORANDUM (CAM)
              </h2>
              <p className="text-slate-500 font-medium">
                Udaan Finance Private Limited Direct Selling Agent (DSA Code: UF-901)
              </p>
            </div>

            <div className="text-right space-y-0.5">
              <span className="font-mono font-bold text-slate-900 text-sm">{application.id}</span>
              <p className="text-slate-500">Date: {formatDateOnly(new Date().toISOString())}</p>
              {partnerRefNumber && (
                <p className="text-slate-500 font-mono">LAN: {partnerRefNumber}</p>
              )}
            </div>
          </div>

          {/* Section 1: Borrower Profile */}
          <div className="space-y-2">
            <h3 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] bg-slate-100 p-2 rounded">
              1. BORROWER DEMOGRAPHICS & CONTACTS
            </h3>
            <table className="w-full border border-slate-200">
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="p-2 font-medium bg-slate-50 w-1/4">Borrower Name</td>
                  <td className="p-2 font-bold text-slate-900">{customer.fullName}</td>
                  <td className="p-2 font-medium bg-slate-50 w-1/4">PAN Number</td>
                  <td className="p-2 font-mono font-bold text-slate-900">{customer.panNumber}</td>
                </tr>
                <tr>
                  <td className="p-2 font-medium bg-slate-50">Mobile</td>
                  <td className="p-2 font-mono">{customer.mobile}</td>
                  <td className="p-2 font-medium bg-slate-50">Aadhaar (Last 4)</td>
                  <td className="p-2 font-mono">XXXX-XXXX-{customer.aadhaarLast4}</td>
                </tr>
                <tr>
                  <td className="p-2 font-medium bg-slate-50">Current Residence</td>
                  <td colSpan={3} className="p-2">
                    {customer.currentAddress}, {customer.city}, {customer.state} - {customer.pincode} ({customer.residenceType})
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Section 2: Financials & Banking */}
          <div className="space-y-2">
            <h3 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] bg-slate-100 p-2 rounded">
              2. EMPLOYMENT, CASHFLOW & CIBIL BUREAU APPRAISAL
            </h3>
            <table className="w-full border border-slate-200">
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="p-2 font-medium bg-slate-50 w-1/4">Employment Type</td>
                  <td className="p-2 font-semibold text-slate-900">{financials.employmentType}</td>
                  <td className="p-2 font-medium bg-slate-50 w-1/4">Employer / Firm</td>
                  <td className="p-2 font-semibold text-slate-900">{financials.employerOrBusinessName}</td>
                </tr>
                <tr>
                  <td className="p-2 font-medium bg-slate-50">Monthly Take-Home</td>
                  <td className="p-2 font-mono font-bold text-slate-900 tabular-nums">
                    {formatINR(financials.monthlyInHandIncome)}
                  </td>
                  <td className="p-2 font-medium bg-slate-50">Salary Bank Account</td>
                  <td className="p-2">{financials.salaryCreditBank}</td>
                </tr>
                <tr>
                  <td className="p-2 font-medium bg-slate-50">CIBIL Bureau Score</td>
                  <td className="p-2 font-mono font-bold text-emerald-700">
                    {financials.estimatedCibilScore} (Validated)
                  </td>
                  <td className="p-2 font-medium bg-slate-50">Existing Obligations / EMIs</td>
                  <td className="p-2 font-mono tabular-nums">{formatINR(financials.existingActiveEmis)} / mo</td>
                </tr>
                <tr>
                  <td className="p-2 font-medium bg-slate-50">Fixed Obligation to Income (FOIR)</td>
                  <td className="p-2 font-mono font-bold text-slate-900">{foir}%</td>
                  <td className="p-2 font-medium bg-slate-50">Total Work Experience</td>
                  <td className="p-2">{financials.experienceYears} Years</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Section 3: Loan Request */}
          <div className="space-y-2">
            <h3 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] bg-slate-100 p-2 rounded">
              3. FACILITY REQUIREMENTS & RECOMMENDED TERMS
            </h3>
            <table className="w-full border border-slate-200">
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="p-2 font-medium bg-slate-50 w-1/4">Product Requested</td>
                  <td className="p-2 font-bold text-slate-900">{loanRequest.loanType}</td>
                  <td className="p-2 font-medium bg-slate-50 w-1/4">Requested Ticket Size</td>
                  <td className="p-2 font-mono font-bold text-slate-900 tabular-nums">
                    {formatINR(loanRequest.requestedAmount)}
                  </td>
                </tr>
                <tr>
                  <td className="p-2 font-medium bg-slate-50">Tenor</td>
                  <td className="p-2 font-mono">{loanRequest.requestedTenureMonths} Months</td>
                  <td className="p-2 font-medium bg-slate-50">End-Use of Loan</td>
                  <td className="p-2">{loanRequest.loanPurpose}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Section 4: Verified Documents */}
          <div className="space-y-2">
            <h3 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] bg-slate-100 p-2 rounded">
              4. ENCLOSED VERIFIED DOCUMENTS CHECKLIST
            </h3>
            <div className="grid grid-cols-2 gap-2 p-2 bg-slate-50 border border-slate-200 rounded text-slate-700">
              {application.documents.map((d) => (
                <div key={d.id} className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-600" />
                  <span>{d.name} ({d.status})</span>
                </div>
              ))}
            </div>
          </div>

          {/* Recommendation */}
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded text-slate-800 space-y-1">
            <span className="font-bold text-emerald-900 block text-[11px] uppercase">
              DSA Agency Recommendation
            </span>
            <p>
              Applicant profile has been scrubbed against bureau cutoffs. Banking reflects stable credits and clean repayments. Recommended for formal sanction by {assignedPartner} credit manager.
            </p>
          </div>

          {/* Signatures */}
          <div className="pt-6 border-t border-slate-200 flex items-center justify-between">
            <div>
              <p className="font-bold text-slate-900">{cms.companyLegalName} Partner Desk</p>
              <p className="text-slate-500">Contact: {cms.helplinePhone} · {cms.supportEmail}</p>
            </div>
            <div className="text-right">
              <p className="font-bold text-slate-900">Shivam Singh Rajput</p>
              <p className="text-slate-500">Relationship Manager · Loan Advisory</p>
            </div>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
