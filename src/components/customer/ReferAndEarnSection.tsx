import React, { useState, useEffect } from 'react';
import { Gift, Copy, Check, Share2, ArrowRight } from 'lucide-react';
import { RegisteredClient, WebsiteCmsConfig } from '../../types/loan';
import { DEFAULT_WEBSITE_CONFIG } from '../../data/appConfig';
import { getWebsiteConfig } from '../../utils/storage';
import { formatINR } from '../../utils/formatters';

interface ReferAndEarnSectionProps {
  loggedInClient: RegisteredClient | null;
  referralBonusAmount: number;
  showReferFeature: boolean;
  onGetReferralCode: () => void;
}

export const ReferAndEarnSection: React.FC<ReferAndEarnSectionProps> = ({
  loggedInClient,
  referralBonusAmount,
  showReferFeature,
  onGetReferralCode,
}) => {
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  if (!showReferFeature || cms.showPublicReferAndEarn === false) {
    return null;
  }

  const rewardInr = Number.isFinite(referralBonusAmount) && referralBonusAmount > 0 ? referralBonusAmount : 75;
  const heading =
    (cms.referAndEarnHeading ?? DEFAULT_WEBSITE_CONFIG.referAndEarnHeading ?? '').trim() ||
    'Refer Friends & Earn Instant UPI Cashback';
  const subheading =
    (cms.referAndEarnSubheading ?? DEFAULT_WEBSITE_CONFIG.referAndEarnSubheading ?? '').trim() ||
    'Share your referral code with friends or family looking for a Personal, Business or Instant Cash Loan.';
  const highlightNote =
    (cms.referAndEarnHighlightNote ?? DEFAULT_WEBSITE_CONFIG.referAndEarnHighlightNote ?? '').trim() ||
    'Zero Limit on Referrals · Direct UPI Payout on Verified Disbursal';
  const ctaLabel =
    (cms.referAndEarnCtaLabel ?? DEFAULT_WEBSITE_CONFIG.referAndEarnCtaLabel ?? '').trim() ||
    'Get My Referral Code';
  const tncNote =
    (cms.referAndEarnTncNote ?? DEFAULT_WEBSITE_CONFIG.referAndEarnTncNote ?? '').trim() ||
    'Cashback is credited to your registered UPI ID once the referred borrower completes verification & loan disbursal.';

  const shareUrl =
    typeof window !== 'undefined' && loggedInClient?.referralCode
      ? `${window.location.origin}/?ref=${encodeURIComponent(loggedInClient.referralCode)}`
      : typeof window !== 'undefined'
      ? window.location.origin
      : '';

  const handleCopyCode = async () => {
    const textToCopy = loggedInClient?.referralCode ? shareUrl : shareUrl;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleWhatsappShare = () => {
    const codeText = loggedInClient?.referralCode
      ? `Use my referral code *${loggedInClient.referralCode}* on ${cms.companyLegalName} (${shareUrl})`
      : `Apply directly on ${cms.companyLegalName} for ₹0 Processing Fee Loans (${shareUrl})`;
    const msg = encodeURIComponent(
      `Check instant loan & credit limit eligibility with 500+ CIBIL support! ${codeText}`
    );
    window.location.href = `https://wa.me/?text=${msg}`;
  };

  return (
    <section
      id="refer-and-earn"
      className="py-12 sm:py-16 bg-[#FFFDF6] dark:bg-slate-950 border-b border-amber-200/70 dark:border-slate-800 transition-colors"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-300/80 dark:border-slate-800 p-6 sm:p-8 shadow-xs grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center gap-2 text-xs font-extrabold text-amber-700 dark:text-amber-400">
              <Gift className="w-4 h-4 shrink-0" />
              <span>Earn {formatINR(rewardInr)} Per Disbursal · {highlightNote}</span>
            </div>

            <h2 className="text-2xl sm:text-3xl font-black text-[#082958] dark:text-white tracking-tight text-balance">
              {heading}
            </h2>

            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
              {subheading}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="p-3.5 rounded-xl bg-amber-50/60 dark:bg-slate-800/70 border border-amber-200/80 dark:border-slate-700 space-y-1">
                <span className="text-xs font-mono font-bold text-amber-700 dark:text-amber-400">01. Share</span>
                <p className="text-xs text-slate-700 dark:text-slate-300 font-semibold">
                  Send your unique invite link via WhatsApp
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50/60 dark:bg-slate-800/70 border border-amber-200/80 dark:border-slate-700 space-y-1">
                <span className="text-xs font-mono font-bold text-[#082958] dark:text-amber-400">02. Disbursal</span>
                <p className="text-xs text-slate-700 dark:text-slate-300 font-semibold">
                  Friend completes KYC &amp; loan disbursement
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50/60 dark:bg-slate-800/70 border border-amber-200/80 dark:border-slate-700 space-y-1">
                <span className="text-xs font-mono font-bold text-amber-700 dark:text-amber-400">03. Earn {formatINR(rewardInr)}</span>
                <p className="text-xs text-slate-700 dark:text-slate-300 font-semibold">
                  Cashback settles directly to your UPI ID
                </p>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {tncNote}
            </p>
          </div>

          <div className="lg:col-span-5 bg-gradient-to-br from-[#082958] to-[#051B3E] dark:bg-slate-950 text-white rounded-2xl border border-amber-400/50 p-5 sm:p-6 space-y-4">
            <div className="flex items-baseline justify-between gap-2 border-b border-white/15 pb-3">
              <span className="text-xs font-semibold text-blue-200 dark:text-slate-400">
                Cashback Per Friend
              </span>
              <span className="text-2xl sm:text-3xl font-black font-mono text-amber-300 tabular-nums">
                {formatINR(rewardInr)}
              </span>
            </div>

            {loggedInClient ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-white/10 border border-white/15 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] text-blue-200 block">Your Active Referral Code</span>
                    <span className="text-lg font-mono font-black tracking-wider text-white">
                      {loggedInClient.referralCode}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-blue-200 block">Total Earned</span>
                    <span className="text-sm font-mono font-bold text-amber-300 tabular-nums">
                      {formatINR(loggedInClient.referralEarnings || 0)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="min-h-[44px] px-3 py-2.5 bg-white hover:bg-slate-100 text-slate-950 font-extrabold text-xs rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    <span>{copied ? 'Link Copied' : 'Copy Invite Link'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleWhatsappShare}
                    className="min-h-[44px] px-3 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>WhatsApp Share</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-blue-100 dark:text-slate-300 leading-relaxed">
                  Register in 30 seconds to unlock your personal referral code and track every friend&apos;s payout status.
                </p>
                <button
                  type="button"
                  onClick={onGetReferralCode}
                  className="w-full min-h-[48px] px-5 py-3 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm rounded-xl transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <span>{ctaLabel}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
