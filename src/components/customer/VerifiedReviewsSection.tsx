import React, { useState, useEffect } from 'react';
import { ShieldCheck, Star, CheckCircle2, FileCheck2, Banknote, UserCheck } from 'lucide-react';
import { useLanguage } from '../../utils/i18n';
import { getWebsiteConfig } from '../../utils/storage';
import { DEFAULT_WEBSITE_CONFIG } from '../../data/appConfig';
import { WebsiteCmsConfig } from '../../types/loan';

const TRUST_ICON_MAP = {
  paperless: FileCheck2,
  zero_fee: CheckCircle2,
  bank: Banknote,
  advisor: UserCheck,
} as const;

export const VerifiedReviewsSection: React.FC = () => {
  const { t } = useLanguage();
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  const showTrustStrip = cms.showTrustGuaranteesStrip !== false;
  const showReviews = cms.showVerifiedReviews !== false;

  const trustItems = (
    cms.trustGuarantees && cms.trustGuarantees.length > 0
      ? cms.trustGuarantees
      : DEFAULT_WEBSITE_CONFIG.trustGuarantees || []
  ).filter((item) => item.isEnabled !== false);

  const activeReviews = (
    cms.verifiedReviews && cms.verifiedReviews.length > 0
      ? cms.verifiedReviews
      : DEFAULT_WEBSITE_CONFIG.verifiedReviews || []
  ).filter((rev) => rev.isEnabled !== false);

  const hasTrustContent = showTrustStrip && trustItems.length > 0;
  const hasReviewContent = showReviews && activeReviews.length > 0;

  if (!hasTrustContent && !hasReviewContent) {
    return null;
  }

  return (
    <section className="py-10 sm:py-14 bg-[#FFFDF6] dark:bg-slate-950 border-b border-amber-200/60 dark:border-slate-800 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Admin-Controlled Trust Guarantees Strip */}
        {hasTrustContent && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {trustItems.map((item) => {
              const Icon = TRUST_ICON_MAP[item.iconKey] || CheckCircle2;
              return (
                <div
                  key={item.id}
                  className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-800 shadow-2xs flex items-start gap-3"
                >
                  <div className="w-9 h-9 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-extrabold text-[#082958] dark:text-white leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                      {item.sub}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Admin-Controlled Verified Borrower Testimonials */}
        {hasReviewContent && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <span className="text-xs font-extrabold text-amber-700 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>
                    {cms.reviewsEyebrow && cms.reviewsEyebrow !== 'Verified Customer Experiences'
                      ? cms.reviewsEyebrow
                      : t('Verified Customer Experiences', 'संतुष्ट ग्राहकों के अनुभव')}
                  </span>
                </span>
                <h2 className="text-xl sm:text-3xl font-black text-[#082958] dark:text-white tracking-tight mt-1">
                  {cms.reviewsHeading &&
                  cms.reviewsHeading !== 'Trusted by Borrowers Across 180+ Indian Cities'
                    ? cms.reviewsHeading
                    : t(
                        'Trusted by Borrowers Across 180+ Indian Cities',
                        'भारत के 180+ शहरों के ग्राहकों का भरोसा'
                      )}
                </h2>
              </div>
              <p className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-400 tabular-nums">
                {cms.reviewsRatingSummary || '4.9 / 5 Average Rating · 12,400+ Active App Users'}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
              {activeReviews.map((rev) => {
                const clampedStars = Math.min(5, Math.max(1, Math.round(rev.rating || 5)));
                return (
                  <article
                    key={rev.id}
                    className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-800 shadow-2xs flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-0.5" aria-label={`${clampedStars} out of 5 stars`}>
                          {Array.from({ length: clampedStars }).map((_, idx) => (
                            <Star
                              key={idx}
                              className="w-4 h-4 fill-amber-400 text-amber-400"
                            />
                          ))}
                        </div>
                        <span className="text-xs font-mono font-extrabold text-[#082958] dark:text-amber-300 tabular-nums">
                          {rev.sanctionedAmount}
                        </span>
                      </div>

                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        “{rev.story}”
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <strong className="text-[#082958] dark:text-white block truncate">
                          {rev.borrowerName}
                        </strong>
                        <span className="text-slate-500 dark:text-slate-400 block truncate">
                          {rev.occupationCity}
                        </span>
                      </div>
                      <div className="text-right shrink-0 text-[11px] text-slate-600 dark:text-slate-400">
                        <span className="font-bold text-[#9A721E] dark:text-[#E6BE68] block">
                          {rev.productLabel}
                        </span>
                        <span>{rev.tatText}</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
