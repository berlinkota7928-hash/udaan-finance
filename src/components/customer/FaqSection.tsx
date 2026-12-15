import React, { useState, useEffect } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';
import { WebsiteCmsConfig } from '../../types/loan';
import { DEFAULT_WEBSITE_CONFIG } from '../../data/appConfig';
import { getWebsiteConfig } from '../../utils/storage';
import { useLanguage } from '../../utils/i18n';

export const FaqSection: React.FC = () => {
  const { lang, t } = useLanguage();
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());
  const [openId, setOpenId] = useState<string | null>('faq-1');

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  if (cms.showFaqSection === false) {
    return null;
  }

  const items = (
    cms.faqItems && cms.faqItems.length > 0
      ? cms.faqItems
      : DEFAULT_WEBSITE_CONFIG.faqItems || []
  ).filter((item) => item.isEnabled !== false);

  if (items.length === 0) {
    return null;
  }

  const heading =
    cms.faqHeading && cms.faqHeading !== 'Frequently Asked Questions'
      ? cms.faqHeading
      : t('Frequently Asked Questions', 'अक्सर पूछे जाने वाले सवाल (FAQ)');

  const subheading =
    cms.faqSubheading &&
    cms.faqSubheading !==
      'Clear answers to common banking, eligibility, and processing questions before you apply.'
      ? cms.faqSubheading
      : t(
          'Clear answers to common banking, eligibility, and processing questions before you apply.',
          'लोन अप्लाई करने से पहले पात्रता, फीस और प्रोसेसिंग से जुड़े मुख्य सवालों के साफ जवाब।'
        );

  return (
    <section
      id="banking-faqs"
      aria-label="Banking Frequently Asked Questions"
      className="py-12 sm:py-16 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 transition-colors"
    >
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="text-center space-y-2 max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{t('Customer Help & Clarity', 'ग्राहक सहायता केंद्र')}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-[#082958] dark:text-white tracking-tight text-balance">
            {heading}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {subheading}
          </p>
        </div>

        <div className="divide-y divide-amber-200/70 dark:divide-slate-800 rounded-2xl border border-amber-300/80 dark:border-slate-800 bg-[#FFFDF7] dark:bg-slate-900 overflow-hidden shadow-2xs">
          {items.map((item, idx) => {
            const isOpen = openId === item.id;
            const question = lang === 'hi' && item.questionHi ? item.questionHi : item.questionEn;
            const answer = lang === 'hi' && item.answerHi ? item.answerHi : item.answerEn;
            return (
              <div key={item.id} className="transition-colors">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenId(isOpen ? null : item.id)}
                  className="w-full px-5 sm:px-6 py-4 sm:py-5 text-left flex items-center justify-between gap-4 hover:bg-amber-50/70 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="font-mono text-xs font-black text-amber-700 dark:text-amber-400 pt-0.5 shrink-0 tabular-nums">
                      0{idx + 1}.
                    </span>
                    <span className="text-sm sm:text-base font-bold text-[#082958] dark:text-white leading-snug">
                      {question}
                    </span>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 sm:px-6 pb-5 pl-12 sm:pl-14 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
