import React, { useEffect, useState } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';
import { getWebsiteConfig } from '../../utils/storage';
import { isZeroProcessingFeeActive, sanitizeCustomerCopy } from '../../utils/presentationFilter';

type FaqCategory = 'all' | 'status' | 'documents' | 'repayment';

interface FaqItem {
  id: string;
  category: Exclude<FaqCategory, 'all'>;
  categoryLabelEn: string;
  categoryLabelHi: string;
  questionEn: string;
  questionHi: string;
  answerEn: string;
  answerHi: string;
}

const HELPDESK_FAQS: FaqItem[] = [
  {
    id: 'faq-status-track',
    category: 'status',
    categoryLabelEn: 'Application Status',
    categoryLabelHi: 'आवेदन स्टेटस',
    questionEn: 'How do I check my live loan application status and sanction progress?',
    questionHi: 'मैं अपने लोन आवेदन का लाइव स्टेटस और सैंक्शन प्रगति कैसे देखूं?',
    answerEn:
      'Open the "Status" tab in your portal. Every file shows its current stage (Submitted, KYC Verified, Bank Underwriting, Approved, or Disbursed), assigned RBI lending partner, File ID (UF-2026-...), and timeline updates in real time.',
    answerHi:
      'अपने पोर्टल में "Status" टैब खोलें। वहां हर फाइल का लाइव चरण (Submitted, KYC Verified, Underwriting, Approved या Disbursed), पार्टनर बैंक/NBFC, File ID और टाइमलाइन तुरंत दिखती है।',
  },
  {
    id: 'faq-status-tat',
    category: 'status',
    categoryLabelEn: 'Application Status',
    categoryLabelHi: 'आवेदन स्टेटस',
    questionEn: 'How long does credit approval and bank disbursal take after applying?',
    questionHi: 'आवेदन करने के बाद अप्रूवल और बैंक में पैसे आने में कितना समय लगता है?',
    answerEn:
      'Once KYC, live selfie, and bank statement are verified, initial partner underwriting typically completes within 2 to 24 business hours. After sanction e-Sign and e-Mandate verification, NEFT/RTGS credit is processed rapidly.',
    answerHi:
      'KYC, लाइव सेल्फी और बैंक स्टेटमेंट वेरिफाई होने के बाद सामान्यतः 2 से 24 कार्य घंटों में अंडरराइटिंग पूरी हो जाती है। सैंक्शन e-Sign और e-Mandate के बाद NEFT/RTGS द्वारा खाते में राशि भेजी जाती है।',
  },
  {
    id: 'faq-status-cibil',
    category: 'status',
    categoryLabelEn: 'Application Status',
    categoryLabelHi: 'आवेदन स्टेटस',
    questionEn: 'Does checking my eligibility or partner match here lower my CIBIL score?',
    questionHi: 'क्या यहां पात्रता या पार्टनर मैच जांचने से मेरा CIBIL स्कोर कम होता है?',
    answerEn:
      'No. Pre-qualification checks and CIBIL estimator gauges inside Udaan Finance run on soft logic and do not trigger hard bureau inquiries. Official partner checks happen only when your file advances to lender underwriting.',
    answerHi:
      'नहीं। यहां होने वाली प्रारंभिक पात्रता जांच से आपके आधिकारिक CIBIL/Experian स्कोर पर कोई नकारात्मक असर नहीं पड़ता।',
  },
  {
    id: 'faq-docs-required',
    category: 'documents',
    categoryLabelEn: 'Document Upload',
    categoryLabelHi: 'डॉक्यूमेंट अपलोड',
    questionEn: 'Which documents are needed for verification and how can I submit banking proof?',
    questionHi: 'वेरिफिकेशन के लिए कौन-से डॉक्यूमेंट्स चाहिए और बैंक प्रूफ कैसे जमा करें?',
    answerEn:
      'You need your PAN card, Aadhaar identity, a live camera selfie, GPS consent, and your latest 3–6 months salary or business bank statement. For banking, you can either upload a PDF or use Instant Bank Fetch (Account Aggregator OTP).',
    answerHi:
      'आपको PAN कार्ड, आधार पहचान, लाइव कैमरा सेल्फी, GPS अनुमति और पिछले 3–6 महीनों का बैंक स्टेटमेंट चाहिए। बैंकिंग के लिए आप PDF अपलोड कर सकते हैं या Instant Bank Fetch (AA OTP) चुन सकते हैं।',
  },
  {
    id: 'faq-docs-lock',
    category: 'documents',
    categoryLabelEn: 'Document Upload',
    categoryLabelHi: 'डॉक्यूमेंट अपलोड',
    questionEn: 'Why is my uploaded document or selfie showing "Verified & Locked"?',
    questionHi: 'मेरा अपलोड किया हुआ डॉक्यूमेंट या सेल्फी "Verified & Locked" क्यों दिख रहा है?',
    answerEn:
      'Once our credit officer inspects and verifies a document, it is locked to protect your file integrity during bank review. If an updated file is needed, message HelpDesk or ask Admin to unlock re-upload for that item.',
    answerHi:
      'क्रेडिट अधिकारी द्वारा जांच और सत्यापन पूरा होने के बाद फाइल की सुरक्षा के लिए डॉक्यूमेंट लॉक कर दिया जाता है। यदि नया डॉक्यूमेंट अपलोड करना हो तो HelpDesk से री-अपलोड अनलॉक करवाएं।',
  },
  {
    id: 'faq-docs-selfie',
    category: 'documents',
    categoryLabelEn: 'Document Upload',
    categoryLabelHi: 'डॉक्यूमेंट अपलोड',
    questionEn: 'What should I do if my PDF upload fails or camera selfie permission is blocked?',
    questionHi: 'अगर PDF अपलोड न हो या कैमरा सेल्फी की अनुमति ब्लॉक हो जाए तो क्या करें?',
    answerEn:
      'Ensure your bank statement PDF is unencrypted or password-free and under 10 MB, or switch to Account Aggregator OTP fetch. For selfie capture, tap the lock icon in your browser address bar and allow Camera & Location access.',
    answerHi:
      'सुनिश्चित करें कि बैंक स्टेटमेंट PDF बिना पासवर्ड के हो, या Instant Bank Fetch (AA OTP) का उपयोग करें। सेल्फी के लिए ब्राउज़र के एड्रेस बार से Camera और Location अनुमति ऑन करें।',
  },
  {
    id: 'faq-repay-emandate',
    category: 'repayment',
    categoryLabelEn: 'Repayment & EMI',
    categoryLabelHi: 'रीपेमेंट और EMI',
    questionEn: 'When is my monthly EMI debited and how does UPI AutoPay / e-Mandate work?',
    questionHi: 'मेरी मासिक EMI किस तारीख को कटती है और Auto-Debit e-Mandate कैसे काम करता है?',
    answerEn:
      'Monthly EMIs follow the scheduled cycle shown in your RBI Key Fact Statement (typically the 5th of each month) via your verified e-NACH or UPI AutoPay mandate. Keeping sufficient balance 1 day prior prevents bounce charges.',
    answerHi:
      'मासिक EMI आपके RBI KFS शेड्यूल के अनुसार (सामान्यतः हर महीने की 5 तारीख) पंजीकृत e-NACH या UPI AutoPay मैंडेट से अपने-आप कटती है। एक दिन पहले खाते में पर्याप्त बैलेंस रखें।',
  },
  {
    id: 'faq-repay-online',
    category: 'repayment',
    categoryLabelEn: 'Repayment & EMI',
    categoryLabelHi: 'रीपेमेंट और EMI',
    questionEn: 'Can I pay an EMI manually or make a part-prepayment to reduce interest?',
    questionHi: 'क्या मैं खुद ऑनलाइन EMI भुगतान या पार्ट-प्रीपेमेंट करके ब्याज कम कर सकता हूं?',
    answerEn:
      'Yes. Open "My Loan" -> Loan Vault to pay upcoming EMIs or make part-prepayments using UPI Intent, NetBanking, or e-Mandate. Every verified payment immediately updates your paid schedule and generates a UTR receipt.',
    answerHi:
      'हां। "My Loan" में जाकर आप UPI, NetBanking या कार्ड से आगामी EMI या पार्ट-प्रीपेमेंट कर सकते हैं। भुगतान के तुरंत बाद UTR रसीद और अपडेटेड शेड्यूल दिखने लगता है।',
  },
  {
    id: 'faq-repay-fees',
    category: 'repayment',
    categoryLabelEn: 'Repayment & EMI',
    categoryLabelHi: 'रीपेमेंट और EMI',
    questionEn: 'Are there any hidden charges or unauthorized advance cash fees?',
    questionHi: 'क्या कोई छिपा हुआ शुल्क या लोन से पहले नकद एडवांस फीस ली जाती है?',
    answerEn:
      'Never. Udaan Finance enforces a strict Zero Unauthorized Advance Cash Policy. All applicable processing fees, GST, APR, and penal terms are disclosed transparently inside your Key Fact Statement (KFS) and Sanction Letter.',
    answerHi:
      'बिल्कुल नहीं। किसी भी एजेंट को अनधिकृत नकद एडवांस न दें। सभी लागू प्रोसेसिंग शुल्क, GST और APR विवरण आपके Key Fact Statement (KFS) और सैंक्शन लेटर में स्पष्ट रहते हैं।',
  },
];

interface HelpDeskFAQViewProps {
  lang?: 'en' | 'hi';
  compact?: boolean;
}

export const HelpDeskFAQView: React.FC<HelpDeskFAQViewProps> = ({
  lang = 'en',
  compact = false,
}) => {
  const [cms, setCms] = useState(() => getWebsiteConfig());
  const [activeCategory, setActiveCategory] = useState<FaqCategory>('all');
  const [openFaqId, setOpenFaqId] = useState<string | null>(
    compact ? null : HELPDESK_FAQS[0].id
  );

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  const zeroFee = isZeroProcessingFeeActive(cms);
  const isHi = lang === 'hi';

  const categories: { id: FaqCategory; labelEn: string; labelHi: string }[] = [
    { id: 'all', labelEn: 'All', labelHi: 'सभी' },
    { id: 'status', labelEn: 'Status', labelHi: 'स्टेटस' },
    { id: 'documents', labelEn: 'Documents', labelHi: 'डॉक्यूमेंट्स' },
    { id: 'repayment', labelEn: 'Repayment', labelHi: 'रीपेमेंट' },
  ];

  const visibleFaqs =
    activeCategory === 'all'
      ? HELPDESK_FAQS
      : HELPDESK_FAQS.filter((item) => item.category === activeCategory);

  const toggleItem = (id: string) => {
    setOpenFaqId((prev) => (prev === id ? null : id));
  };

  return (
    <section
      aria-label={isHi ? 'सामान्य प्रश्न और सहायता' : 'Frequently Asked Questions'}
      className="space-y-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
            {isHi
              ? 'अक्सर पूछे जाने वाले सवाल (FAQs)'
              : 'Quick Answers & Borrower FAQs'}
          </h4>
        </div>
        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
          {visibleFaqs.length} {isHi ? 'विषय' : 'Topics'}
        </span>
      </div>

      {/* Interactive Segmented Category Filter */}
      <div
        role="tablist"
        aria-label={isHi ? 'FAQ श्रेणियां' : 'FAQ Categories'}
        className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700"
      >
        {categories.map((cat) => {
          const isActive = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setActiveCategory(cat.id);
                const firstMatch =
                  cat.id === 'all'
                    ? HELPDESK_FAQS[0]
                    : HELPDESK_FAQS.find((f) => f.category === cat.id);
                if (!compact && firstMatch) {
                  setOpenFaqId(firstMatch.id);
                } else {
                  setOpenFaqId(null);
                }
              }}
              className={`flex-1 min-h-[38px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${
                isActive
                  ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-amber-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {isHi ? cat.labelHi : cat.labelEn}
            </button>
          );
        })}
      </div>

      {/* Accordion List */}
      <div className="divide-y divide-slate-200 dark:divide-slate-700/80 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/90 overflow-hidden">
        {visibleFaqs.map((item) => {
          const isOpen = openFaqId === item.id;
          const panelId = `help-faq-panel-${item.id}`;
          return (
            <div key={item.id} className="transition-colors">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggleItem(item.id)}
                className="w-full min-h-[48px] px-4 py-3 text-left flex items-start justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 focus-visible:outline-2 focus-visible:outline-amber-500 transition-colors"
              >
                <div className="min-w-0 space-y-0.5">
                  <span className="text-[10px] font-bold text-amber-800 dark:text-amber-400 block">
                    {sanitizeCustomerCopy(isHi ? item.categoryLabelHi : item.categoryLabelEn, cms)}
                  </span>
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug block">
                    {sanitizeCustomerCopy(isHi ? item.questionHi : item.questionEn, cms)}
                  </span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-1 transition-transform duration-150 ${
                    isOpen ? 'rotate-180 text-amber-700 dark:text-amber-400' : ''
                  }`}
                />
              </button>

              {isOpen && (
                <div
                  id={panelId}
                  className="px-4 pb-3.5 pt-0.5 text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800"
                >
                  {item.id === 'faq-repay-fees' && zeroFee
                    ? isHi
                      ? 'बिल्कुल नहीं — हमारे सभी अप्रूव्ड लोन पर ₹0 प्रोसेसिंग फीस (Zero Processing Fee) और ₹0 एडवांस चार्ज लागू है। किसी भी एजेंट को अनधिकृत नकद एडवांस न दें। सभी शर्तें आपके Key Fact Statement (KFS) और सैंक्शन लेटर में स्पष्ट रहते हैं।'
                      : 'Never. Udaan Finance enforces a ₹0 Zero Processing Fee & Zero Advance Fee Policy across approved loans. All APR, repayment dates, and terms are disclosed transparently inside your Key Fact Statement (KFS) and Sanction Letter.'
                    : sanitizeCustomerCopy(isHi ? item.answerHi : item.answerEn, cms)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
