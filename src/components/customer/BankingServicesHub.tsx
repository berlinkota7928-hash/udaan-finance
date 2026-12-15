import React, { useState, useEffect, Suspense, lazy } from 'react';
import { Compass, Gauge, Calculator } from 'lucide-react';
import { LoanType, WebsiteCmsConfig } from '../../types/loan';
import { getWebsiteConfig } from '../../utils/storage';
import { LoanFinderSection } from './LoanFinderSection';
import { CreditHealthEstimatorSection } from './CreditHealthEstimatorSection';

const EmiCalculator = lazy(() =>
  import('./EmiCalculator').then((m) => ({ default: m.EmiCalculator }))
);

interface BankingServicesHubProps {
  onApplyMatchedPlan: (loanType: LoanType, amount: number, tenureMonths: number) => void;
  onApplyEstimatedLoan: (loanType: LoanType, amount: number) => void;
  onProceedWithEmi: (amount: number, tenure: number) => void;
}

type ToolTab = 'finder' | 'health' | 'emi';

export const BankingServicesHub: React.FC<BankingServicesHubProps> = ({
  onApplyMatchedPlan,
  onApplyEstimatedLoan,
  onProceedWithEmi,
}) => {
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  const showFinder = cms.showLoanFinderWidget !== false;
  const showHealth = cms.showCreditHealthEstimator !== false;

  const tabs: { id: ToolTab; label: string; icon: typeof Compass; enabled: boolean }[] = [
    { id: 'finder' as const, label: '1. Find Best Loan & Docs', icon: Compass, enabled: showFinder },
    { id: 'health' as const, label: '2. Check Credit Health', icon: Gauge, enabled: showHealth },
    { id: 'emi' as const, label: '3. EMI & Plan Calculator', icon: Calculator, enabled: true },
  ].filter((t) => t.enabled);

  const [activeTab, setActiveTab] = useState<ToolTab>(tabs[0]?.id || 'emi');

  useEffect(() => {
    if (!tabs.some((t) => t.id === activeTab)) {
      setActiveTab(tabs[0]?.id || 'emi');
    }
  }, [showFinder, showHealth, activeTab]);

  return (
    <section
      id="banking-tools-desk"
      className="py-10 sm:py-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 transition-colors"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div className="space-y-1.5 max-w-2xl">
            <span className="text-xs font-extrabold text-amber-700 dark:text-amber-400 uppercase tracking-wider block">
              Self-Service Banking Tools
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-[#082958] dark:text-white tracking-tight text-balance">
              Plan Your Loan Clearly Before You Apply
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Use our three simple banking calculators below to check required documents, your safe EMI limit, and exact monthly installments.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Banking Self-Service Tools"
            className="flex overflow-x-auto no-scrollbar gap-1.5 p-1 bg-amber-50/70 dark:bg-slate-950 rounded-xl border border-amber-200/80 dark:border-slate-800 shrink-0"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[42px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'bg-amber-400 text-slate-950 font-black shadow-2xs'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          {activeTab === 'finder' && showFinder && (
            <LoanFinderSection embedded onApplyMatchedPlan={onApplyMatchedPlan} />
          )}
          {activeTab === 'health' && showHealth && (
            <CreditHealthEstimatorSection embedded onApplyEstimatedLoan={onApplyEstimatedLoan} />
          )}
          {activeTab === 'emi' && (
            <Suspense
              fallback={
                <div className="py-12 text-center text-xs font-semibold text-slate-500">
                  Loading EMI Calculator...
                </div>
              }
            >
              <EmiCalculator embedded onProceedWithLoan={onProceedWithEmi} />
            </Suspense>
          )}
        </div>
      </div>
    </section>
  );
};
