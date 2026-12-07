import React, { useState, useEffect } from 'react';
import { PartnerLogo } from '../common/BankLogos';
import { MobileSlideTrack } from '../common/MobileSlideTrack';
import { formatINR } from '../../utils/formatters';
import { getWebsiteConfig } from '../../utils/storage';
import { WebsiteCmsConfig } from '../../types/loan';
import {
  isZeroProcessingFeeActive,
  sanitizeCustomerCopy,
  shouldShowPartners,
  shouldShowRbi,
} from '../../utils/presentationFilter';
import {
  ShieldCheck,
  CheckCircle2,
  FileText,
  Lock,
  ArrowRight,
  UserCheck,
  Lightbulb,
} from 'lucide-react';
import { LendingPartnerName, CommitteeMemberItem } from '../../types/loan';
import relationshipDeskImg from '../../assets/images/fintech_relationship_desk_1794585295740.jpg';

interface TrustProofSectionProps {
  onOpenRegister: () => void;
}

interface AdvisoryPlaybook {
  id: string;
  label: string;
  headline: string;
  primaryPartner: LendingPartnerName;
  secondaryPartner: LendingPartnerName;
  approvalTicket: string;
  expectedTat: string;
  expertSuggestions: string[];
  checklist: string[];
}

const ADVISORY_PLAYBOOKS: AdvisoryPlaybook[] = [
  {
    id: 'low_cibil',
    label: '500–599 Low CIBIL / Past Overdue',
    headline: 'Alternate Cashflow & Collateral-Backed Sanction Route',
    primaryPartner: 'Muthoot Finance',
    secondaryPartner: 'Si Creva Capital',
    approvalTicket: '₹50,000 – ₹10,00,000',
    expectedTat: '2 – 12 Hours',
    expertSuggestions: [
      'Do NOT submit multiple bank inquiries online — each rejected hard pull drops your score further. Our desk does manual pre-screening first.',
      'Pair your last 6 months active bank statement (showing steady UPI/salary credits) with Muthoot gold/collateral or Si Creva NBFC alternate scoring.',
      'Close or settle any minor sub-₹5,000 overdue flag using a short-term sanction so your credit bureau rebounds above 680 within 60 days.',
    ],
    checklist: ['PAN + Aadhaar eKYC', '6 Months Bank Statement (PDF)', 'Latest Salary Slip or Gold/Asset Security'],
  },
  {
    id: 'new_to_credit',
    label: 'First-Time Borrower (Zero / -1 CIBIL)',
    headline: 'Thin-File & Entry-Salary Rapid Approval Desk',
    primaryPartner: 'Home Credit',
    secondaryPartner: 'TVS Credit',
    approvalTicket: '₹25,000 – ₹5,00,000',
    expectedTat: '2 – 6 Hours',
    expertSuggestions: [
      'Home Credit and TVS Credit specialize in "-1 / NH" bureau files starting at ₹12,000 monthly salary without requiring old credit cards.',
      'Start with a clean 12–24 month repayment track; after 6 timely EMIs, Udaan Finance upgrades your limit automatically to Bajaj Finserv or Axis Bank.',
    ],
    checklist: ['Aadhaar + PAN Card', '3 Months Salary Credit Proof', 'Active Savings Account with UPI'],
  },
  {
    id: 'bank_rejected',
    label: 'Rejected by Another Bank / App',
    headline: 'Post-Rejection Dossier Rescue & NBFC Re-Routing',
    primaryPartner: 'Piramal Finance',
    secondaryPartner: 'Si Creva Capital',
    approvalTicket: '₹1,00,000 – ₹25,00,000',
    expectedTat: '6 – 24 Hours',
    expertSuggestions: [
      'Most automated apps decline for hidden FOIR ratios (above 50%) or non-listed employer PIN codes — not because you cannot repay.',
      'Our credit team recalculates net obligation, stretches tenure up to 60 months to cut monthly EMI burden, and re-routes to Piramal Finance or Muthoot.',
    ],
    checklist: ['Existing EMI Schedule', '6 Months Primary Bank PDF', 'Salary Slip / Shop Udhyam Proof'],
  },
  {
    id: 'msme_self_employed',
    label: 'Shop Owner / MSME / Self-Employed',
    headline: 'Banking-Surrogate & GST Cashflow Sanction',
    primaryPartner: 'Piramal Finance',
    secondaryPartner: 'Aditya Birla Capital',
    approvalTicket: '₹2,00,000 – ₹1,00,00,000',
    expectedTat: '24 – 48 Hours',
    expertSuggestions: [
      'Even without audited 3-year ITRs, Piramal Finance & Bajaj Finserv sanction loans using 12-month current account banking turnover & GST returns.',
      'Keep average monthly balance healthy 15 days prior to login to boost sanctioned limit by up to 35% at lower ROI.',
    ],
    checklist: ['GST / Udhyam / Shop Act', '12 Months Bank Statement', 'KYC of Proprietor / Partners'],
  },
  {
    id: 'prime_salaried',
    label: 'Prime Salaried (720+ CIBIL)',
    headline: 'Lowest Prime ROI Rate Negotiation (10.25% p.a.)',
    primaryPartner: 'Axis Bank',
    secondaryPartner: 'Aditya Birla Capital',
    approvalTicket: '₹3,00,000 – ₹50,00,000',
    expectedTat: '4 – 24 Hours',
    expertSuggestions: [
      'Our corporate DSA channel unlocks negotiated Cat-A interest bands (10.25% – 10.99% p.a.) and zero foreclosure options at Axis Bank & ABFL.',
      'Consolidate high-interest 24%+ credit card EMIs into one single 10.5% term loan to save ₹8,000+ monthly immediately.',
    ],
    checklist: ['PAN + Aadhaar', '3 Months Payslips & Form 16', '6 Months Salary Account Statement'],
  },
];

export const TrustProofSection: React.FC<TrustProofSectionProps> = ({
  onOpenRegister,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [selectedPlaybookId, setSelectedPlaybookId] = useState<string>('low_cibil');
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  const committee = cms.creditCommittee;
  const showPartners = shouldShowPartners(cms);
  const showRbi = shouldShowRbi(cms);
  const zeroFee = isZeroProcessingFeeActive(cms);

  const activePlaybook =
    ADVISORY_PLAYBOOKS.find((p) => p.id === selectedPlaybookId) || ADVISORY_PLAYBOOKS[0];

  return (
    <section className="py-12 sm:py-20 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Top Asymmetric Split: Editorial Story + Authentic Advisory Photo */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Photo Column (5 cols) */}
          <div className="lg:col-span-5 relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[260px] lg:min-h-[420px]">
            {!imgFailed ? (
              <img
                src={relationshipDeskImg}
                alt="Udaan Finance Senior Credit Advisor consulting with client at BKC Mumbai office"
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-slate-900 via-slate-800 to-amber-950 flex flex-col items-center justify-center p-8 text-center text-white">
                <ShieldCheck className="w-10 h-10 text-amber-400 mb-3" />
                <p className="font-bold text-base">Udaan Finance BKC Credit Committee</p>
                <p className="text-xs text-slate-300 mt-1">Mumbai · Direct DSA Channel UF-901</p>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 text-white space-y-1.5">
              <div className="text-[11px] font-semibold text-amber-300">
                Bandra Kurla Complex (BKC), Mumbai · DSA UF-901
              </div>
              <h3 className="text-lg sm:text-xl font-extrabold leading-snug text-balance">
                Dedicated Underwriting Desk — Real Credit Officers, Zero Automated Rejections.
              </h3>
            </div>
          </div>

          {/* Copy + Zero-Fee Trust Guarantees (7 cols) */}
          <div className="lg:col-span-7 flex flex-col justify-between space-y-6 py-1">
            <div className="space-y-4">
              <div className="text-xs font-bold text-amber-900 dark:text-amber-400 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  {showPartners
                    ? `500+ CIBIL Credit Inclusion + 8-${showRbi ? 'RBI ' : ''}Partner Banking Rail`
                    : `500+ CIBIL Credit Inclusion · ${zeroFee ? '₹0 Processing Fee' : 'Direct Digital Underwriting'}`}
                </span>
              </div>

              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 dark:text-white tracking-tight leading-tight text-balance">
                Why 14,800+ Borrowers Trust Udaan Finance — Every File Hand-Framed by Experts.
              </h2>

              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                Automated portals reject good borrowers for minor CIBIL dips (500–650) or mismatched FOIR ratios. At{' '}
                <strong className="text-slate-900 dark:text-white">Udaan Finance Private Limited</strong>, senior underwriters prepare a formal{' '}
                <strong className="text-slate-900 dark:text-white">Credit Appraisal Memo (CAM)</strong> tailored to your exact cashflow{' '}
                {showPartners ? (
                  <>
                    and match your dossier with{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {showRbi ? 'our 8 RBI-regulated banking & NBFC partners' : 'our 8 authorized banking & NBFC desks'}
                    </strong>
                  </>
                ) : (
                  <>
                    with{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      {zeroFee ? '₹0 Zero Processing Fee & instant digital sanction' : 'authorized institutional underwriting rules'}
                    </strong>
                  </>
                )}
                .
              </p>
            </div>

            {/* 3 Unboxed Hairline Guarantees */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-slate-900 dark:text-white font-bold text-sm">
                  <Lock className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span>{zeroFee ? '₹0 Zero Processing Fee' : '₹0 Advance Fee Pledge'}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {zeroFee
                    ? '₹0 Processing Fee & ₹0 upfront cash or UPI charges. Receive 100% of your sanctioned loan directly in your bank.'
                    : 'Zero upfront cash or UPI charges. Standard processing fee applies strictly post-sanction from loan disbursement.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-slate-900 dark:text-white font-bold text-sm">
                  <FileText className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>Zero Hard-Pull Pre-Check</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Our team screens your eligibility manually first, protecting your CIBIL score from unnecessary hard inquiries.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-slate-900 dark:text-white font-bold text-sm">
                  <CheckCircle2 className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
                  <span>Free Rescue Re-Routing</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Even if previous apps rejected your file, we re-structure your cashflow profile for fast inclusion sanction.
                </p>
              </div>
            </div>

            {/* Senior Credit Committee Leadership Row */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                <span>Your Senior Credit Underwriting Committee</span>
              </span>
              <MobileSlideTrack
                itemCount={committee.length}
                breakpoint="sm"
                desktopClassName="sm:grid sm:grid-cols-3 sm:gap-3"
                mobileGapClass="gap-3"
                label="Slide Credit Committee"
                compactHeader
              >
                {committee.map((officer) => (
                  <div
                    key={officer.id || officer.name}
                    className="w-[78vw] max-w-[290px] snap-start shrink-0 sm:w-auto sm:max-w-none p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-start gap-2.5"
                  >
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#FEF3C7] to-[#FCD34D] dark:from-amber-400 dark:to-amber-400 text-amber-950 dark:text-slate-950 border border-amber-400/70 font-black text-xs flex items-center justify-center shrink-0">
                      {officer.initials}
                    </div>
                    <div className="min-w-0">
                      <strong className="text-xs text-slate-900 dark:text-white block truncate">{officer.name}</strong>
                      <span className="text-[11px] font-semibold text-amber-900 dark:text-amber-400 block leading-tight">
                        {sanitizeCustomerCopy(officer.role, cms)}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5 leading-snug">
                        {sanitizeCustomerCopy(officer.experience, cms)}
                      </span>
                    </div>
                  </div>
                ))}
              </MobileSlideTrack>
            </div>
          </div>
        </div>

        {/* Interactive Underwriting Advisory & Approval Blueprint (Suggestions for Every Profile) */}
        <div className="bg-gradient-to-br from-[#FFFDF7] via-[#FFF8E2] to-[#FEF3C7]/75 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900 text-slate-900 dark:text-white rounded-3xl border border-amber-300 dark:border-amber-400/35 p-5 sm:p-8 space-y-6 shadow-xl">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 border-b border-amber-200/80 dark:border-slate-800 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-400 uppercase tracking-wider">
                <Lightbulb className="w-4 h-4" />
                <span>Interactive Approval Advisor · Expert FinTech Suggestions</span>
              </div>
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                Select Your Profile to See How Our Credit Team Gets Your Loan Approved
              </h3>
            </div>
            <span className="text-xs text-amber-900/70 dark:text-slate-400 font-medium shrink-0">
              Tap any borrower scenario below
            </span>
          </div>

          {/* Scenario Selector Tabs */}
          <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap gap-2 pb-1">
            {ADVISORY_PLAYBOOKS.map((pb) => {
              const active = pb.id === selectedPlaybookId;
              return (
                <button
                  key={pb.id}
                  type="button"
                  onClick={() => setSelectedPlaybookId(pb.id)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all border ${
                    active
                      ? 'bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] text-slate-950 border-amber-500 shadow-xs'
                      : 'bg-white/90 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-amber-200 dark:border-slate-800 hover:text-amber-950 dark:hover:text-white hover:border-amber-400 dark:hover:border-slate-700'
                  }`}
                >
                  {pb.label}
                </button>
              );
            })}
          </div>

          {/* Active Advisory Blueprint Card */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start bg-white/90 dark:bg-slate-900/90 rounded-2xl p-5 sm:p-6 border border-amber-200/90 dark:border-slate-800 shadow-xs">
            <div className="lg:col-span-7 space-y-4">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
                  Recommended Execution Plan
                </span>
                <h4 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {activePlaybook.headline}
                </h4>
              </div>

              <div className="space-y-2.5">
                <span className="text-xs font-bold text-amber-900 dark:text-amber-300 block">
                  Expert Suggestions from Udaan Finance Underwriting Desk:
                </span>
                <ul className="space-y-2">
                  {activePlaybook.expertSuggestions.map((tip, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed"
                    >
                      <span className="w-5 h-5 rounded-md bg-amber-400 text-slate-950 font-mono font-black text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span>{sanitizeCustomerCopy(tip, cms)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4 bg-gradient-to-b from-[#FFFDF8] to-[#FEF3C7]/60 dark:from-slate-950 dark:to-slate-950 p-4 sm:p-5 rounded-2xl border border-amber-300/80 dark:border-slate-800">
              {showPartners && (
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold text-amber-900/75 dark:text-slate-400 block">
                    Matched Direct Partners for This Profile
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-white rounded-xl p-2 border border-amber-100 dark:border-transparent flex items-center justify-center overflow-hidden">
                      <PartnerLogo partner={activePlaybook.primaryPartner} size="sm" variant="full" />
                    </div>
                    <div className="bg-white rounded-xl p-2 border border-amber-100 dark:border-transparent flex items-center justify-center overflow-hidden">
                      <PartnerLogo partner={activePlaybook.secondaryPartner} size="sm" variant="full" />
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-amber-200 dark:border-slate-800 text-xs">
                <div>
                  <span className="text-[10px] text-amber-900/70 dark:text-slate-400 block">Sanction Range</span>
                  <strong className="font-mono font-bold text-amber-950 dark:text-amber-400 tabular-nums">
                    {activePlaybook.approvalTicket}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] text-amber-900/70 dark:text-slate-400 block">Target Decision TAT</span>
                  <strong className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    {activePlaybook.expectedTat}
                  </strong>
                </div>
              </div>

              <div className="pt-2 border-t border-amber-200 dark:border-slate-800 space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider font-bold text-amber-900/70 dark:text-slate-400 block">
                  Keep Ready (Simple Checklist)
                </span>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-800 dark:text-slate-200">
                  {activePlaybook.checklist.map((doc) => (
                    <span key={doc} className="flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{doc}</span>
                    </span>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenRegister}
                className="w-full min-h-[48px] px-4 py-3 bg-gradient-to-r from-[#FBBF24] via-[#F59E0B] to-[#D97706] hover:from-[#F59E0B] hover:to-[#B45309] text-slate-950 font-black text-xs sm:text-sm rounded-xl transition-all flex items-center justify-center gap-2 shadow-sm border border-amber-500/40"
              >
                <span>Register &amp; Lock This Strategy Free</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

      </div>
    </section>
  );
};
