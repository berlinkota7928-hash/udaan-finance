import React, { useState, useEffect } from 'react';
import { LendingPartnerName, LendingPartnerInfo } from '../../types/loan';
import { getPartnersConfig } from '../../utils/storage';
import { PartnerLogo } from '../common/BankLogos';
import { MobileSlideTrack } from '../common/MobileSlideTrack';
import { Check, ArrowRight, ShieldCheck, ChevronDown, ChevronUp } from 'lucide-react';

interface PartnerShowcaseProps {
  onApplyWithPartner: (partner: LendingPartnerName) => void;
}

const PARTNER_IDEAL_FOR: Record<string, string> = {
  'Aditya Birla Capital': 'Salaried Executives, Self-Employed Professionals & High-Ticket Business Owners',
  'Axis Bank': 'Prime Salaried, Govt Employees, Home Buyers & Established Firms',
  'Bajaj Finserv': 'Salaried Professionals, Mutual Fund Holders & Flexi Dropline Seekers',
  'Piramal Finance': 'Self-Employed Traders, Tier-2/3 Shop Owners & Recovering Credit Files (575+)',
  'Muthoot Finance': '500+ Low CIBIL Borrowers, Collateral/Gold-Backed Credit & Urgent Personal Needs',
  'Si Creva Capital': '500+ CIBIL Profiles, New-to-Credit & Express Digital Personal/Merchant Cash',
  'Home Credit': '500+ CIBIL & Zero-History First-Time Borrowers (₹12,000+ Monthly Salary)',
  'TVS Credit': '525+ CIBIL Two-Wheeler Buyers, Rural/Semi-Urban Mobility & Instant Cash Loans',
};

const PARTNER_BADGE_LINE: Record<string, string> = {
  'Aditya Birla Capital': 'High Ticket Sanctions',
  'Axis Bank': 'Lowest Prime ROI',
  'Bajaj Finserv': 'Flexi Hybrid Dropline',
  'Piramal Finance': 'MSME & Self-Employed',
  'Muthoot Finance': '500+ CIBIL · Same Day',
  'Si Creva Capital': '500+ CIBIL · Fast NBFC',
  'Home Credit': '500+ CIBIL · Thin-File',
  'TVS Credit': '525+ CIBIL · Mobility & Cash',
};

export const PartnerShowcase: React.FC<PartnerShowcaseProps> = ({ onApplyWithPartner }) => {
  const [partners, setPartners] = useState<LendingPartnerInfo[]>(getPartnersConfig());
  const [cibilFilter, setCibilFilter] = useState<'all' | 'inclusion' | 'prime'>('all');
  const [showMobileMatrix, setShowMobileMatrix] = useState<boolean>(false);

  useEffect(() => {
    const sync = () => setPartners(getPartnersConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  const activePartners = partners.filter((p) => p.isActive !== false);
  const filteredPartners = activePartners.filter((p) => {
    if (cibilFilter === 'inclusion') return p.minCibil <= 575;
    if (cibilFilter === 'prime') return p.minCibil >= 675;
    return true;
  });

  return (
    <section className="py-10 sm:py-20 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 sm:space-y-12">
        {/* Section Header + Mobile-First Segmented Filter Bar */}
        <div className="text-center max-w-3xl mx-auto space-y-4">
          <div className="text-xs font-bold text-amber-900 dark:text-amber-400 flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <span>Udaan Finance · {activePartners.length} Direct Institutional Lending Agreements</span>
          </div>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 dark:text-white tracking-tight text-balance">
            Direct Tie-Ups: How Much Loan &amp; For Whom (Kiske Liye)
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Whether you carry a prime 750+ bureau score or a 500+ impaired score, our underwriting team places your dossier with the exact partner bank or NBFC designed to approve your profile.
          </p>

          {/* 1-Tap Mobile & Desktop Filter Control */}
          <div className="flex items-center justify-start sm:justify-center overflow-x-auto no-scrollbar pt-1">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-slate-900 rounded-xl border border-slate-300/60 dark:border-slate-800 shrink-0">
              {[
                { id: 'all', label: `All ${activePartners.length} Partners` },
                { id: 'inclusion', label: '500–575 Low CIBIL' },
                { id: 'prime', label: '675+ Prime Banks' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCibilFilter(tab.id as any)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                    cibilFilter === tab.id
                      ? 'bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] dark:from-amber-400 dark:to-amber-400 text-slate-950 shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 8 Partner Cards: Slide View on Mobile, 2/4-Col Grid on Desktop */}
        <MobileSlideTrack
          itemCount={filteredPartners.length}
          breakpoint="md"
          desktopClassName="md:grid md:grid-cols-2 lg:grid-cols-4 md:gap-5"
          mobileGapClass="gap-3.5"
          label="Slide Lending Partners"
        >
          {filteredPartners.map((partner) => {
            const idealForText =
              PARTNER_IDEAL_FOR[partner.name] || 'Salaried, Self-Employed & MSME Applicants';
            const badgeLine = PARTNER_BADGE_LINE[partner.name] || 'Direct Underwriting Desk';
            const isInclusion = partner.minCibil <= 550;

            return (
              <div
                key={partner.id}
                className="w-[84vw] max-w-[335px] snap-start shrink-0 md:w-auto md:max-w-none bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between overflow-hidden hover:border-amber-400 dark:hover:border-amber-500 hover:shadow-md transition-all"
              >
                <div className="p-5 border-b border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <span className="truncate">{partner.type.split(' ')[0]}</span>
                    <span className={`font-bold shrink-0 ${isInclusion ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-800 dark:text-amber-400'}`}>
                      {badgeLine}
                    </span>
                  </div>

                  <div className="py-1">
                    <div className="inline-block dark:bg-white dark:px-2.5 dark:py-1.5 dark:rounded-xl">
                      <PartnerLogo partner={partner.name} size="md" variant="full" />
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{partner.description}</p>

                  {/* Explicit "Kiske Liye" Highlight */}
                  <div className="p-3 bg-amber-50/75 dark:bg-amber-950/35 rounded-xl border border-amber-200/80 dark:border-amber-800/60 text-xs">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-400 block">
                      Best For (Kiske Liye):
                    </span>
                    <strong className="text-slate-900 dark:text-slate-100 font-semibold leading-snug block mt-0.5">
                      {idealForText}
                    </strong>
                  </div>
                </div>

                {/* Key Metrics Grid */}
                <div className="p-5 space-y-4">
                  <div className="grid grid-cols-2 gap-2.5 p-3 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-700 text-xs">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Kitna Loan</span>
                      <strong className="font-mono text-slate-900 dark:text-white font-bold tabular-nums text-xs">
                        {partner.maxAmount}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Interest Rate</span>
                      <strong className="font-mono text-slate-900 dark:text-white font-semibold tabular-nums text-xs">
                        {partner.interestRange.split(' ')[0]}–{partner.interestRange.split(' ')[2]}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Min CIBIL</span>
                      <strong className={`font-mono font-bold tabular-nums text-xs ${isInclusion ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-white'}`}>
                        {partner.minCibil}+ {isInclusion ? 'Accepted' : ''}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Decision TAT</span>
                      <strong className="text-slate-900 dark:text-white font-semibold text-xs">{partner.turnaroundTime.split(' (')[0]}</strong>
                    </div>
                  </div>

                  <ul className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                    {partner.features.slice(0, 3).map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="p-5 pt-0">
                  <button
                    onClick={() => onApplyWithPartner(partner.name)}
                    className="w-full min-h-[44px] py-2.5 px-4 bg-gradient-to-r from-[#FFFDF7] via-[#FFF6D6] to-[#FDE68A] dark:from-amber-400 dark:to-amber-400 hover:from-[#FEF3C7] hover:to-[#FCD34D] dark:hover:bg-amber-300 text-amber-950 dark:text-slate-950 border border-amber-300 dark:border-transparent text-xs font-extrabold rounded-xl transition-all flex items-center justify-center gap-1.5 shadow-2xs"
                  >
                    <span>Apply via {partner.name}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </MobileSlideTrack>

        {/* Institutional Comparison Matrix ("Kitna Loan · Kiske Liye · Kis CIBIL Per") */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs">
          <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-[#FFF8E1] via-[#FDE68A] to-[#FCD34D]/80 dark:from-slate-950 dark:to-slate-950 text-slate-950 dark:text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-amber-300 dark:border-slate-800">
            <div>
              <h3 className="text-sm sm:text-base font-black tracking-tight text-slate-950 dark:text-white">
                Complete 8-Partner Underwriting Matrix — Kitna Loan · Kiske Liye · Kis CIBIL Per
              </h3>
              <p className="text-[11px] text-amber-950/80 dark:text-slate-300 font-medium">
                Dedicated banks for prime rates (700+) and specialized RBI-registered NBFCs for 500+ low-CIBIL &amp; thin-file sanctions.
              </p>
            </div>
            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
              <span className="text-[11px] font-mono text-amber-950 dark:text-amber-400 font-black">
                DSA Channel UF-901
              </span>
              <button
                type="button"
                onClick={() => setShowMobileMatrix((prev) => !prev)}
                className="md:hidden min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1 whitespace-nowrap"
              >
                <span>{showMobileMatrix ? 'Hide Table' : 'Compare All 8'}</span>
                {showMobileMatrix ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div className={`${showMobileMatrix ? 'block' : 'hidden md:block'} overflow-x-auto`}>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold">
                  <th className="py-3.5 px-4 sm:px-6 whitespace-nowrap">Lending Partner</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Loan Limit (Kitna)</th>
                  <th className="py-3.5 px-4">Ideal Borrower (Kiske Liye)</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Min CIBIL Policy</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Interest Band</th>
                  <th className="py-3.5 px-4 sm:px-6 whitespace-nowrap text-right">Sanction Speed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {activePartners.map((partner) => {
                  const isInclusion = partner.minCibil <= 575;
                  return (
                    <tr key={partner.id} className="hover:bg-amber-50/40 dark:hover:bg-slate-800/60 transition-colors">
                      <td className="py-3.5 px-4 sm:px-6 whitespace-nowrap">
                        <div className="inline-block dark:bg-white dark:px-2 dark:py-1 dark:rounded-lg">
                          <PartnerLogo partner={partner.name} size="sm" variant="full" />
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        {partner.maxAmount}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300 min-w-[230px]">
                        {PARTNER_IDEAL_FOR[partner.name] || partner.description}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold tabular-nums whitespace-nowrap">
                        <span className={isInclusion ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-white'}>
                          {partner.minCibil}+ {isInclusion ? 'Included' : 'Score'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap">
                        {partner.interestRange}
                      </td>
                      <td className="py-3.5 px-4 sm:px-6 text-right font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {partner.turnaroundTime}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
};
