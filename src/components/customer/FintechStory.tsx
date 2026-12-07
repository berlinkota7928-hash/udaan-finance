import React, { useState, useEffect } from 'react';
import { ArrowRight, ShieldCheck, Building2, FileCheck2, Banknote } from 'lucide-react';
import { getWebsiteConfig } from '../../utils/storage';
import { WebsiteCmsConfig } from '../../types/loan';
import {
  isZeroProcessingFeeActive,
  sanitizeCustomerCopy,
  shouldShowPartners,
} from '../../utils/presentationFilter';
import paperlessKycImg from '../../assets/images/feature_paperless_kyc_1794483213771.jpg';
import instantDisbursalImg from '../../assets/images/feature_instant_disbursal_1794483212989.jpg';
import clientTrustImg from '../../assets/images/client_trust_partnership_1794483214242.jpg';

interface FintechStoryProps {
  onOpenApply: () => void;
  onOpenClientLogin: () => void;
}

export const FintechStory: React.FC<FintechStoryProps> = ({ onOpenApply, onOpenClientLogin }) => {
  const [kycImgError, setKycImgError] = useState(false);
  const [disbursalImgError, setDisbursalImgError] = useState(false);
  const [hallImgError, setHallImgError] = useState(false);
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  const showPartners = shouldShowPartners(cms);
  const zeroFee = isZeroProcessingFeeActive(cms);

  return (
    <section className="py-16 sm:py-20 bg-slate-950 text-white relative overflow-hidden border-b border-amber-500/20">
      {/* Subtle architectural glow */}
      <div className="absolute top-0 right-1/4 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12 sm:space-y-16">
        {/* Section Header (Clean, No Sparkle Cliché) */}
        <div className="text-center max-w-3xl mx-auto space-y-3.5">
          <div className="text-xs font-bold text-amber-400 uppercase tracking-wider">
            Digital Lending Infrastructure · {cms.companyLegalName}
          </div>

          <h2 className="text-2xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight leading-tight text-balance">
            {showPartners
              ? 'The Speed of Modern FinTech. The Institutional Strength of Tier-1 Banking.'
              : 'The Speed of Modern FinTech. Instant Paperless Digital Underwriting.'}
          </h2>

          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl mx-auto">
            {showPartners ? (
              <>
                Combining mobile-first convenience with direct credit underwriting desks at{' '}
                <strong className="text-amber-400 font-semibold">
                  Aditya Birla Capital, Axis Bank, Bajaj Finserv, Piramal Finance, Muthoot Finance, Si Creva Capital, Home Credit &amp; TVS Credit
                </strong>
                .
              </>
            ) : (
              <>
                Combining mobile-first convenience with direct institutional credit underwriting{zeroFee ? ' and ' : '.'}
                {zeroFee && <strong className="text-emerald-400 font-semibold">Zero Processing Fee (₹0)</strong>}
                {zeroFee && ' across all verified loan profiles.'}
              </>
            )}
          </p>
        </div>

        {/* Asymmetric Bento Grid with Verified Local Image Assets & Resilient Fallbacks */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 items-stretch">
          {/* Card 1: 100% Paperless KYC (7 cols) */}
          <div className="md:col-span-7 bg-slate-900/90 rounded-2xl border border-slate-800 overflow-hidden flex flex-col justify-between hover:border-amber-400/50 transition-colors shadow-xl">
            <div className="relative aspect-[16/10] overflow-hidden bg-slate-900">
              {!kycImgError ? (
                <img
                  src={paperlessKycImg}
                  alt="100% Paperless digital KYC verification"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                  onError={() => setKycImgError(true)}
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-950 flex items-center justify-center">
                  <FileCheck2 className="w-12 h-12 text-amber-400" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/45 to-transparent" />
              <div className="absolute bottom-4 left-6 right-6">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400 block mb-1">
                  DigiLocker &amp; Aadhaar e-KYC
                </span>
                <h3 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  Instant 2-Minute Pre-Qualification
                </h3>
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-5">
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {showPartners
                  ? 'Skip physical branch queues and paperwork stacks. Submit PAN, salary slips, and bank statements digitally for rapid agency underwriting and partner matching.'
                  : 'Skip physical branch queues and paperwork stacks. Submit PAN, salary slips, and bank statements digitally for rapid single-desk credit underwriting.'}
              </p>

              <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-800 text-xs">
                <div>
                  <span className="text-slate-400 block text-[11px]">Processing Time</span>
                  <strong className="font-mono text-amber-400 font-bold tabular-nums">Under 15 Mins</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Documentation</span>
                  <strong className="text-white font-bold">100% Paperless</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Bureau Check</span>
                  <strong className="font-mono text-emerald-400 font-bold">Soft Inquiry</strong>
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Instant Transfer & Disbursal (5 cols) */}
          <div className="md:col-span-5 bg-slate-900/90 rounded-2xl border border-slate-800 overflow-hidden flex flex-col justify-between hover:border-amber-400/50 transition-colors shadow-xl">
            <div className="relative aspect-[4/3] overflow-hidden bg-slate-900">
              {!disbursalImgError ? (
                <img
                  src={instantDisbursalImg}
                  alt="Direct Bank Disbursal"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                  onError={() => setDisbursalImgError(true)}
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-slate-800 to-emerald-950 flex items-center justify-center">
                  <Banknote className="w-12 h-12 text-emerald-400" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />
              <div className="absolute bottom-4 left-6 right-6">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 block mb-1">
                  Direct Account Transfer
                </span>
                <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                  Instant Credit to Bank Account
                </h3>
              </div>
            </div>

            <div className="p-6 space-y-5 flex-1 flex flex-col justify-between">
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {showPartners
                  ? sanitizeCustomerCopy(
                      'Once sanctioned by Muthoot Finance, Piramal Finance, Home Credit, TVS Credit, Bajaj Finserv, Aditya Birla, Axis Bank, or Si Creva, sign your NPCI NACH e-mandate and receive direct NEFT/RTGS credit.',
                      cms
                    )
                  : `Once your dossier is sanctioned${zeroFee ? ' with ₹0 Processing Fee' : ''}, verify your NPCI NACH e-mandate and receive direct NEFT/RTGS transfer straight to your bank account.`}
              </p>

              <button
                onClick={onOpenApply}
                className="w-full min-h-[44px] py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-xl transition-colors flex items-center justify-center gap-1.5 shadow-sm"
              >
                <span>Check Credit Eligibility</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Card 3: Institutional Tie-Ups Full Width Architectural Strip */}
          <div className="md:col-span-12 bg-slate-900/90 rounded-2xl border border-slate-800 overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch shadow-xl">
            <div className="lg:col-span-6 relative h-64 lg:h-full min-h-[280px] overflow-hidden bg-slate-900">
              {!hallImgError ? (
                <img
                  src={clientTrustImg}
                  alt="Institutional Banking Headquarters"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                  onError={() => setHallImgError(true)}
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-950 flex items-center justify-center">
                  <Building2 className="w-12 h-12 text-amber-400" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-slate-950/35 to-slate-950 lg:block hidden" />
            </div>

            <div className="lg:col-span-6 p-6 sm:p-10 space-y-5 flex flex-col justify-center">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-400">
                <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{cms.companyLegalName} · DSA {cms.dsaCode}</span>
              </div>

              <h3 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight text-balance">
                {showPartners
                  ? 'Direct Credit Desks Across 8 Tier-1 Banks & Inclusion NBFCs'
                  : 'Dedicated Digital Underwriting & Inclusion Credit Desk'}
              </h3>

              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {showPartners
                  ? sanitizeCustomerCopy(
                      'For CIBIL scores starting at 500+, our credit underwriting division structures alternate-income, banking-cashflow, and collateral-backed files across Muthoot Finance, Home Credit, Si Creva Capital, TVS Credit, Piramal Finance, Bajaj Finserv, Aditya Birla Capital, and Axis Bank.',
                      cms
                    )
                  : `For CIBIL scores starting at 500+, our credit underwriting division structures alternate-income, banking-cashflow, and collateral-backed dossiers cleanly${zeroFee ? ' with Zero Processing Fee (₹0)' : ''}.`}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  onClick={onOpenApply}
                  className="min-h-[44px] px-5 py-3 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl transition-colors flex items-center gap-2 shadow-sm"
                >
                  <span>Apply for Instant Loan</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-950" />
                </button>

                <button
                  onClick={onOpenClientLogin}
                  className="min-h-[44px] px-5 py-3 bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs rounded-xl border border-slate-700 transition-colors"
                >
                  <span>Register / Open Loan App</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
