import React, { useState, useEffect } from 'react';
import { RegisteredClient } from '../types/loan';
import { getWebsiteConfig, getShowLendingPartners, getAppConfig } from '../utils/storage';
import { useLanguage } from '../utils/i18n';
import { useTheme } from '../utils/theme';
import { PWAInstallButton } from './common/PWAInstallButton';
import {
  Search,
  ArrowRight,
  UserCheck,
  UserPlus,
  QrCode,
  Languages,
  Sun,
  Moon,
  LogOut,
  CreditCard,
} from 'lucide-react';

interface NavbarProps {
  currentView: 'customer' | 'admin';
  setCurrentView: (view: 'customer' | 'admin') => void;
  activeCustomerTab: 'home' | 'partners' | 'calculator' | 'track' | 'app';
  setActiveCustomerTab: (tab: 'home' | 'partners' | 'calculator' | 'track' | 'app') => void;
  loggedInClient: RegisteredClient | null;
  onOpenApplyModal: () => void;
  onOpenClientLogin: (mode?: 'login' | 'register') => void;
  onOpenAdminLogin: () => void;
  onAdminLogout?: () => void;
  onOpenVerifier?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  setCurrentView,
  activeCustomerTab,
  setActiveCustomerTab,
  loggedInClient,
  onOpenApplyModal,
  onOpenClientLogin,
  onOpenAdminLogin,
  onAdminLogout,
  onOpenVerifier,
}) => {
  const { lang, setLang, t } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const [companyName, setCompanyName] = useState<string>(() => getWebsiteConfig().companyLegalName);
  const [showPartners, setShowPartners] = useState<boolean>(() => getShowLendingPartners());
  const [showCreditCard, setShowCreditCard] = useState<boolean>(
    () => getAppConfig().showCreditCardChecker !== false
  );

  useEffect(() => {
    const sync = () => {
      setCompanyName(getWebsiteConfig().companyLegalName);
      setShowPartners(getShowLendingPartners());
      setShowCreditCard(getAppConfig().showCreditCardChecker !== false);
    };
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  const shortBrand = companyName.replace(/Private Limited|Pvt\.? Ltd\.?/gi, '').trim() || 'Udaan Finance';

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-t-[3px] border-t-amber-400 border-b border-slate-200 dark:border-slate-800 shadow-xs transition-colors">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-2 sm:gap-5 min-h-[58px] sm:h-[68px]">
          {/* Zone 1: Official Full Brand Logo */}
          <button
            onClick={() => {
              setCurrentView('customer');
              setActiveCustomerTab(loggedInClient ? 'app' : 'home');
            }}
            aria-label={shortBrand}
            className="flex items-center text-left group whitespace-nowrap shrink-0 min-h-[44px] py-1"
          >
            <div className="bg-white rounded-xl px-1.5 sm:px-2.5 py-0.5 sm:py-1 border border-slate-200 dark:border-slate-700 flex items-center">
              <img
                src="/assets/aistudio/IMG-20261117-WA0003_cbe15f41.jpg"
                alt="Udaan Finance — Loans for a Better Tomorrow"
                className="h-8 sm:h-11 w-auto object-contain"
              />
            </div>
          </button>

          {/* Zone 2: Clean Uniform Bank Nav Links */}
          {currentView === 'customer' ? (
            <nav className="hidden lg:flex items-center gap-6 text-[13px] font-semibold text-slate-600 dark:text-slate-300">
              <button
                onClick={() => setActiveCustomerTab('home')}
                className={`hover:text-[#082958] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 py-1.5 ${
                  activeCustomerTab === 'home'
                    ? 'text-[#082958] dark:text-amber-400 font-bold border-b-2 border-[#082958] dark:border-amber-400'
                    : ''
                }`}
              >
                {t('Overview', 'मुख्य पेज')}
              </button>
              {showCreditCard && (
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('udaan_open_credit_card'))}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-300 border border-amber-300/80 dark:border-amber-700 font-bold transition-colors whitespace-nowrap shrink-0"
                >
                  <CreditCard className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>{t('Credit Limit', 'क्रेडिट लिमिट')}</span>
                </button>
              )}
              {showPartners && (
                <button
                  onClick={() => setActiveCustomerTab('partners')}
                  className={`hover:text-[#082958] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 py-1.5 ${
                    activeCustomerTab === 'partners'
                      ? 'text-[#082958] dark:text-amber-400 font-bold border-b-2 border-[#082958] dark:border-amber-400'
                      : ''
                  }`}
                >
                  {t('Lending Partners', 'पार्टनर बैंक')}
                </button>
              )}
              <button
                onClick={() => setActiveCustomerTab('calculator')}
                className={`hover:text-[#082958] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 py-1.5 ${
                  activeCustomerTab === 'calculator'
                    ? 'text-[#082958] dark:text-amber-400 font-bold border-b-2 border-[#082958] dark:border-amber-400'
                    : ''
                }`}
              >
                {t('EMI Calculator', 'EMI कैलकुलेटर')}
              </button>
              <button
                onClick={() => setActiveCustomerTab('track')}
                className={`flex items-center gap-1.5 hover:text-[#082958] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 py-1.5 ${
                  activeCustomerTab === 'track'
                    ? 'text-[#082958] dark:text-amber-400 font-bold border-b-2 border-[#082958] dark:border-amber-400'
                    : ''
                }`}
              >
                <Search className="w-3.5 h-3.5 text-[#082958] dark:text-amber-400" />
                <span>{t('Track Application', 'फाइल ट्रैक')}</span>
              </button>
              {onOpenVerifier && (
                <button
                  onClick={onOpenVerifier}
                  className="flex items-center gap-1.5 hover:text-[#082958] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 py-1.5"
                >
                  <QrCode className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>{t('Verify Letter', 'लेटर जांचें')}</span>
                </button>
              )}
            </nav>
          ) : (
            <nav className="hidden md:flex items-center gap-4 text-xs font-bold text-[#082958] dark:text-amber-300 whitespace-nowrap">
              <span>Udaan Finance Pvt. Ltd. · Master Admin Console</span>
            </nav>
          )}

          {/* Zone 3: Actions + Theme Toggle */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="min-h-[40px] min-w-[40px] px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-amber-300 flex items-center justify-center gap-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700 shrink-0" />
              )}
              <span className="hidden xl:inline">{isDark ? 'Light' : 'Dark'}</span>
            </button>

            {currentView === 'customer' ? (
              <>
                <PWAInstallButton compact />

                <button
                  type="button"
                  onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
                  title="Switch English / हिंदी में देखें"
                  className="min-h-[40px] px-2.5 sm:px-3 py-1.5 text-[11px] font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Languages className="w-3.5 h-3.5 text-[#082958] dark:text-amber-400 shrink-0" />
                  <span className="sm:hidden">{lang === 'en' ? 'हिंदी' : 'EN'}</span>
                  <span className="hidden sm:inline">{lang === 'en' ? 'हिंदी' : 'English'}</span>
                </button>

                {loggedInClient ? (
                  <button
                    onClick={() => setActiveCustomerTab('app')}
                    className="min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs font-bold text-[#082958] dark:text-amber-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg border border-slate-300 dark:border-slate-700 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <UserCheck className="w-3.5 h-3.5 text-[#082958] dark:text-amber-300 shrink-0" />
                    <span>{t('My Account', 'मेरा खाता')}</span>
                  </button>
                ) : (
                  <button
                    onClick={() => onOpenClientLogin()}
                    className="min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs font-bold text-[#082958] dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg border border-slate-300 dark:border-slate-700 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-[#082958] dark:text-amber-400 shrink-0" />
                    <span>{t('Login', 'लॉगिन')}</span>
                  </button>
                )}

                <button
                  onClick={onOpenApplyModal}
                  className="hidden sm:flex min-h-[40px] px-4 py-2 text-xs md:text-sm font-black text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg shadow-2xs transition-colors whitespace-nowrap shrink-0 items-center gap-1.5"
                >
                  <span>{t('Apply Online', 'ऑनलाइन अप्लाई')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setCurrentView('customer')}
                  className="min-h-[44px] sm:min-h-[40px] flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all whitespace-nowrap shrink-0"
                >
                  <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="hidden sm:inline">Client App View</span>
                  <span className="sm:hidden">Client App</span>
                </button>

                <button
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('vittriddhi_open_new_application'));
                  }}
                  className="min-h-[44px] sm:min-h-[40px] px-3 sm:px-3.5 py-1.5 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors shadow-2xs whitespace-nowrap shrink-0"
                >
                  + New File
                </button>

                {onAdminLogout && (
                  <button
                    type="button"
                    onClick={onAdminLogout}
                    title="Lock & Sign Out of Admin Console"
                    className="min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Lock Admin</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

