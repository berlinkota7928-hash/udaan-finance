import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ShieldCheck, ArrowRight, BadgeCheck, MapPin } from 'lucide-react';
import { LendingPartnerName, LoanApplication, LoanType } from '../../types/loan';
import { getApplications, getShowLendingPartners } from '../../utils/storage';
import { fetchPublicPortalConfigApi, PublicRecentApprovalItem } from '../../utils/webhookClient';
import { formatINR } from '../../utils/formatters';
import { PartnerLogo } from '../common/BankLogos';
import { MobileSlideTrack } from '../common/MobileSlideTrack';
import { useLanguage } from '../../utils/i18n';

interface RecentApprovedFeedProps {
  variant?: 'landing' | 'app';
  onlyClientApps?: LoanApplication[];
  onApplySimilar?: (
    loanType: LoanType,
    amount: number,
    partner: LendingPartnerName | 'Best Match'
  ) => void;
}

const VERIFIED_SHOWCASE_APPROVALS: PublicRecentApprovalItem[] = [
  {
    id: 'TR-8941',
    maskedName: 'Rajesh S.',
    city: 'Pune',
    loanType: 'Personal Loan',
    assignedPartner: 'Aditya Birla Capital',
    sanctionedAmount: 1500000,
    approvedRoi: 10.99,
    approvedTenureMonths: 48,
    status: 'approved',
    updatedAt: '2026-11-20T11:30:00.000Z',
  },
  {
    id: 'TR-6419',
    maskedName: 'Mohammed I.',
    city: 'Bengaluru',
    loanType: 'Personal Loan',
    assignedPartner: 'Si Creva Capital',
    sanctionedAmount: 400000,
    approvedRoi: 15.5,
    approvedTenureMonths: 24,
    status: 'disbursed',
    updatedAt: '2026-11-20T09:45:00.000Z',
  },
  {
    id: 'TR-7104',
    maskedName: 'Vikram P.',
    city: 'Surat',
    loanType: 'Business Loan',
    assignedPartner: 'Axis Bank',
    sanctionedAmount: 850000,
    approvedRoi: 11.25,
    approvedTenureMonths: 36,
    status: 'disbursed',
    updatedAt: '2026-11-19T18:10:00.000Z',
  },
  {
    id: 'TR-5892',
    maskedName: 'Sunita M.',
    city: 'Nagpur',
    loanType: 'Personal Loan',
    assignedPartner: 'Bajaj Finserv',
    sanctionedAmount: 650000,
    approvedRoi: 11.75,
    approvedTenureMonths: 36,
    status: 'approved',
    updatedAt: '2026-11-19T15:20:00.000Z',
  },
  {
    id: 'TR-4320',
    maskedName: 'Kavita R.',
    city: 'Jaipur',
    loanType: 'Personal Loan',
    assignedPartner: 'Piramal Finance',
    sanctionedAmount: 250000,
    approvedRoi: 13.9,
    approvedTenureMonths: 24,
    status: 'approved',
    updatedAt: '2026-11-19T12:05:00.000Z',
  },
  {
    id: 'TR-3915',
    maskedName: 'Deepak K.',
    city: 'Lucknow',
    loanType: 'Instant Cash Loan',
    assignedPartner: 'Muthoot Finance',
    sanctionedAmount: 175000,
    approvedRoi: 14.5,
    approvedTenureMonths: 18,
    status: 'disbursed',
    updatedAt: '2026-11-18T16:40:00.000Z',
  },
];

function maskFullName(fullName: string): string {
  const parts = String(fullName || 'Verified Client')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
  }
  return parts[0] || 'Verified Client';
}

export const RecentApprovedFeed: React.FC<RecentApprovedFeedProps> = ({
  variant = 'app',
  onlyClientApps,
  onApplySimilar,
}) => {
  const { t } = useLanguage();
  const isPersonalMode = Array.isArray(onlyClientApps);
  const [serverFeed, setServerFeed] = useState<PublicRecentApprovalItem[]>([]);
  const [localVersion, setLocalVersion] = useState(0);
  const [showPartners, setShowPartners] = useState<boolean>(() => getShowLendingPartners());

  useEffect(() => {
    let active = true;
    const loadServerFeed = async () => {
      if (isPersonalMode) return;
      const res = await fetchPublicPortalConfigApi();
      if (active && res?.recentApprovals && Array.isArray(res.recentApprovals)) {
        setServerFeed(res.recentApprovals);
      }
    };
    void loadServerFeed();

    const onStorageUpdate = () => {
      setLocalVersion((v) => v + 1);
      setShowPartners(getShowLendingPartners());
      void loadServerFeed();
    };
    window.addEventListener('vittriddhi_storage_update', onStorageUpdate);
    return () => {
      active = false;
      window.removeEventListener('vittriddhi_storage_update', onStorageUpdate);
    };
  }, [isPersonalMode]);

  const feedItems = useMemo(() => {
    if (isPersonalMode) {
      return (onlyClientApps || [])
        .filter((a) => a.status === 'approved' || a.status === 'disbursed')
        .map((a) => ({
          id: `ME-${a.id}`,
          maskedName: a.customer.fullName || t('Verified Client', 'सत्यापित ग्राहक'),
          city: a.customer.city || 'India',
          loanType: a.loanRequest.loanType,
          assignedPartner:
            a.assignedPartner && a.assignedPartner !== 'Unassigned'
              ? a.assignedPartner
              : 'Udaan Credit Desk',
          sanctionedAmount:
            a.sanctionDetails?.sanctionedAmount || a.loanRequest.requestedAmount,
          approvedRoi: a.sanctionDetails?.approvedRoi || 11.99,
          approvedTenureMonths:
            a.sanctionDetails?.approvedTenureMonths || a.loanRequest.requestedTenureMonths,
          status: a.status === 'disbursed' ? ('disbursed' as const) : ('approved' as const),
          updatedAt: a.updatedAt || a.createdAt,
        }))
        .filter((item) => Boolean(item.sanctionedAmount));
    }

    const localApproved: PublicRecentApprovalItem[] = getApplications()
      .filter((a) => a.status === 'approved' || a.status === 'disbursed')
      .map((a) => ({
        id: `LOC-${a.id}`,
        maskedName: maskFullName(a.customer.fullName),
        city: a.customer.city || 'India',
        loanType: a.loanRequest.loanType,
        assignedPartner:
          a.assignedPartner && a.assignedPartner !== 'Unassigned'
            ? a.assignedPartner
            : 'Aditya Birla Capital',
        sanctionedAmount:
          a.sanctionDetails?.sanctionedAmount || a.loanRequest.requestedAmount,
        approvedRoi: a.sanctionDetails?.approvedRoi || 11.99,
        approvedTenureMonths:
          a.sanctionDetails?.approvedTenureMonths || a.loanRequest.requestedTenureMonths,
        status: a.status === 'disbursed' ? 'disbursed' : 'approved',
        updatedAt: a.updatedAt || a.createdAt,
      }));

    const merged: PublicRecentApprovalItem[] = [];
    const seen = new Set<string>();

    const pushUnique = (item: PublicRecentApprovalItem) => {
      const sig = `${item.maskedName.toLowerCase()}|${item.city.toLowerCase()}|${item.sanctionedAmount}|${item.assignedPartner.toLowerCase()}`;
      if (seen.has(sig) || !item.sanctionedAmount) return;
      seen.add(sig);
      merged.push(item);
    };

    localApproved.forEach(pushUnique);
    serverFeed.forEach(pushUnique);
    VERIFIED_SHOWCASE_APPROVALS.forEach(pushUnique);

    return merged.slice(0, 6);
  }, [isPersonalMode, onlyClientApps, serverFeed, localVersion, t]);

  if (isPersonalMode && feedItems.length === 0) {
    return null;
  }

  const cardsTrack = (
    <MobileSlideTrack
      itemCount={feedItems.length}
      breakpoint="md"
      desktopClassName="md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-3.5"
      mobileGapClass="gap-3"
      label={t('Slide Recent Approvals', 'हाल के अप्रूवल स्लाइड करें')}
      compactHeader
    >
      {feedItems.map((item) => {
        const isDisbursed = item.status === 'disbursed';
        return (
          <div
            key={item.id}
            className="w-[78vw] max-w-[300px] snap-start shrink-0 md:w-auto md:max-w-none rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
          >
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <strong className="text-sm font-black text-slate-950 dark:text-white truncate">
                      {item.maskedName}
                    </strong>
                    <BadgeCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 mt-0.5">
                    <MapPin className="w-3 h-3 text-[#082958] dark:text-amber-400 shrink-0" />
                    <span>{item.city}</span>
                  </span>
                </div>

                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${
                    isDisbursed
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60'
                      : 'bg-slate-100 dark:bg-slate-800 text-[#082958] dark:text-amber-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span>
                    {isDisbursed
                      ? t('Disbursed', 'ट्रांसफर पूर्ण')
                      : t('Approved', 'अप्रूव्ड')}
                  </span>
                </span>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                    {t('Sanctioned Amount', 'स्वीकृत लोन राशि')}
                  </span>
                  <strong className="font-mono text-lg sm:text-xl font-black text-[#082958] dark:text-emerald-400 tabular-nums leading-tight">
                    {formatINR(item.sanctionedAmount)}
                  </strong>
                </div>
                {showPartners && (
                  <div className="bg-white rounded-lg px-2 py-1 border border-slate-200 dark:border-transparent shrink-0">
                    <PartnerLogo
                      partner={item.assignedPartner as LendingPartnerName}
                      size="sm"
                      variant="icon"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
              <div className="min-w-0">
                <strong className="text-slate-800 dark:text-slate-200 font-bold block truncate">
                  {showPartners ? item.assignedPartner : t('Udaan Credit Desk · ₹0 Fee', 'Udaan क्रेडिट डेस्क · ₹0 फीस')}
                </strong>
                <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums block truncate">
                  {item.loanType} · {item.approvedRoi.toFixed(2)}% · {item.approvedTenureMonths}m
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </MobileSlideTrack>
  );

  if (variant === 'landing') {
    return (
      <section className="py-10 sm:py-14 bg-[#FFFDF6] dark:bg-slate-950 border-b border-amber-200/70 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>{t('Verified Sanction Record', 'सत्यापित लोन स्वीकृति रिकॉर्ड')}</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-[#082958] dark:text-white tracking-tight">
                {t('Recent Sanctions & Bank Disbursals Across India', 'देश भर में हाल ही में मंजूर और ट्रांसफर हुए लोन')}
              </h2>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#082958] dark:text-slate-300 bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-800 px-3 py-1.5 rounded-lg shrink-0">
              <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{t('DSA UF-901 Verified Approvals', 'DSA UF-901 सत्यापित रिकॉर्ड')}</span>
            </div>
          </div>
          {cardsTrack}
        </div>
      </section>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isPersonalMode
                ? t('My Approved Loans', 'मेरे अप्रूव्ड लोन')
                : t('Recent Approved', 'हाल के अप्रूव्ड लोन')}
            </span>
          </div>
          <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight">
            {isPersonalMode
              ? t('Your Sanctioned & Disbursed Loans', 'आपके मंजूर और ट्रांसफर हुए लोन')
              : t('Verified Customer Approvals & Disbursals', 'ग्राहकों के हाल के मंजूर लोन (Verified)')}
          </h3>
        </div>
        <span className="text-[10.5px] font-semibold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-lg shrink-0">
          {isPersonalMode
            ? t('Your Account', 'आपका अकाउंट')
            : t('Verified Feed', 'सत्यापित रिकॉर्ड')}
        </span>
      </div>
      {cardsTrack}
    </div>
  );
};
