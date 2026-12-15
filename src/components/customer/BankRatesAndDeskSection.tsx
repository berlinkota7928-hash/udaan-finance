import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Phone,
  Mail,
  MapPin,
  Clock,
  UserCheck,
  QrCode,
  ArrowRight,
  MessageCircle,
  CheckCircle2,
} from 'lucide-react';
import { WebsiteCmsConfig } from '../../types/loan';
import { DEFAULT_WEBSITE_CONFIG } from '../../data/appConfig';
import { getWebsiteConfig } from '../../utils/storage';
import { isZeroProcessingFeeActive, shouldShowRbi } from '../../utils/presentationFilter';
import { useLanguage } from '../../utils/i18n';

interface BankRatesAndDeskSectionProps {
  onOpenApply: () => void;
  onOpenCreditCard: () => void;
}

export const BankRatesAndDeskSection: React.FC<BankRatesAndDeskSectionProps> = ({
  onOpenApply,
  onOpenCreditCard,
}) => {
  const { t } = useLanguage();
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  if (cms.showBankRatesSection === false) {
    return null;
  }

  const zeroFee = isZeroProcessingFeeActive(cms);
  const showRbi = shouldShowRbi(cms);
  const primaryRm = cms.rmDirectory?.[0];
  const secondaryRm = cms.rmDirectory?.[1];

  const configuredRows = (
    cms.bankRateSchedule && cms.bankRateSchedule.length > 0
      ? cms.bankRateSchedule
      : DEFAULT_WEBSITE_CONFIG.bankRateSchedule || []
  ).filter((row) => row.isEnabled !== false);

  return (
    <section
      aria-label="Current Interest Rates and Banking Advisory Desk"
      className="py-12 sm:py-16 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 transition-colors"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2.5 text-xs font-extrabold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
              <span className="inline-block w-7 h-1 bg-amber-400 rounded-full" aria-hidden="true" />
              <span>{t('Bank Tariff & Advisory Desk', 'बैंक ब्याज दर और सलाहकार डेस्क')}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-[#082958] dark:text-white tracking-tight text-balance">
              {t(
                'Transparent Interest Rates & Official Relationship Desk',
                'पारदर्शी ब्याज दरें और आधिकारिक ब्रांच डेस्क'
              )}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {t(
                'Every customer receives clear interest terms upfront before signing, backed by dedicated human support and instant sanction letter verification.',
                'हर ग्राहक को सैंक्शन से पहले साफ ब्याज दर और ₹0 छुपी हुई फीस की जानकारी मिलती है, साथ ही हमारे अधिकारी सीधी मदद करते हैं।'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-400">
            <CheckCircle2 className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              {showRbi
                ? t('RBI Fair Practices & KFS Compliant', 'RBI Fair Practices और KFS अनुपालन')
                : t('Fair Practices & KFS Compliant', 'Fair Practices और KFS अनुपालन')}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left 7 Cols: Clean Tabular Bank Interest Rate Board */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-amber-300/80 dark:border-slate-800 overflow-hidden flex flex-col justify-between shadow-2xs">
            <div className="px-5 py-4 bg-gradient-to-r from-[#FFF9E6] via-[#FFFDF6] to-white dark:bg-slate-900/90 border-b border-amber-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#082958] dark:text-white">
                  {t('Current Lending Rates & Zero-Fee Schedule', 'मौजूदा लोन ब्याज दर और फीस चार्ट')}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {t(
                    'Indicative institutional tariff · Final terms confirmed in your Key Fact Statement',
                    'अनुमानित दरें · अंतिम शर्तें आपके Key Fact Statement (KFS) में पक्की होती हैं'
                  )}
                </p>
              </div>
              <span className="text-[11px] font-mono font-extrabold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                FY 2026–27
              </span>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 sm:px-5">{t('Banking Product', 'लोन / कार्ड')}</th>
                    <th className="py-3 px-3">{t('Interest Rate', 'ब्याज दर')}</th>
                    <th className="py-3 px-3">{t('Max Limit', 'अधिकतम सीमा')}</th>
                    <th className="py-3 px-3 hidden sm:table-cell">{t('Tenure', 'अवधि')}</th>
                    <th className="py-3 px-4 sm:px-5 text-right">{t('Fee', 'फीस')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 text-xs sm:text-sm">
                  {configuredRows.map((row) => (
                    <tr
                      key={row.id}
                      className="hover:bg-amber-50/50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3.5 px-4 sm:px-5">
                        <button
                          type="button"
                          onClick={row.actionType === 'credit_card' ? onOpenCreditCard : onOpenApply}
                          className="text-left group"
                        >
                          <span className="font-extrabold text-[#082958] dark:text-white group-hover:underline block">
                            {row.product}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                            {row.sub}
                          </span>
                        </button>
                      </td>
                      <td className="py-3.5 px-3 font-mono font-extrabold text-amber-700 dark:text-amber-300 tabular-nums whitespace-nowrap">
                        {row.roi}
                      </td>
                      <td className="py-3.5 px-3 font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap">
                        {row.maxLimit}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-600 dark:text-slate-400 hidden sm:table-cell whitespace-nowrap">
                        {row.tenure}
                      </td>
                      <td className="py-3.5 px-4 sm:px-5 text-right font-mono font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                        {zeroFee ? row.fee : row.fee === '₹0' ? 'As per KFS' : row.fee}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-3.5 bg-[#FFFDF5] dark:bg-slate-950/60 border-t border-amber-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 dark:text-slate-400">
                {t(
                  'No hidden charges or advance cash collection by agents.',
                  'कोई छुपी हुई फीस नहीं और न ही किसी एजेंट को नकद देना है।'
                )}
              </span>
              <button
                type="button"
                onClick={onOpenApply}
                className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black inline-flex items-center gap-1 whitespace-nowrap transition-colors"
              >
                <span>{t('Check Personalized Rate', 'अपना ब्याज दर देखें')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Right 5 Cols: Midnight Navy & Champagne Gold Private Banking Desk */}
          <div className="lg:col-span-5 bg-gradient-to-br from-[#082958] via-[#0B2F64] to-[#051B3E] text-white rounded-2xl border border-[#C89D3C]/40 shadow-lg p-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-white/15 pb-4">
                <div>
                  <span className="text-[11px] font-bold text-[#E6BE68] uppercase tracking-wider flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{t('Official Branch & Advisory Desk', 'आधिकारिक ब्रांच व सलाहकार डेस्क')}</span>
                  </span>
                  <h3 className="text-lg font-black text-white mt-1">
                    {cms.companyLegalName}
                  </h3>
                  <p className="text-xs text-blue-200 font-mono mt-0.5">
                    CIN: {cms.cinNumber} · Code: {cms.dsaCode}
                  </p>
                </div>
              </div>

              {/* Dedicated Relationship Managers */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-3 p-3 rounded-xl bg-white/10 border border-white/15">
                  <div className="w-10 h-10 rounded-full bg-[#C89D3C] text-slate-950 font-black text-sm flex items-center justify-center shrink-0">
                    {(primaryRm?.name || 'SR').slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-sm text-white truncate">
                        {primaryRm?.name || 'Shivam Singh Rajput'}
                      </strong>
                      <span className="text-[11px] font-mono text-[#E6BE68] whitespace-nowrap">
                        {primaryRm?.code || 'RM-01'}
                      </span>
                    </div>
                    <span className="text-xs text-blue-100/85 block truncate">
                      {primaryRm?.role || 'Senior Relationship Manager · Loan Advisory'}
                    </span>
                  </div>
                </div>

                {secondaryRm && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/5 text-xs text-blue-100/90">
                    <span className="flex items-center gap-1.5 truncate">
                      <UserCheck className="w-3.5 h-3.5 text-[#E6BE68] shrink-0" />
                      <span className="truncate">
                        {secondaryRm.name} · {secondaryRm.role}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-[#E6BE68] shrink-0">
                      {secondaryRm.code}
                    </span>
                  </div>
                )}
              </div>

              {/* Contact & Timings */}
              <div className="space-y-2 text-xs text-blue-100/90 pt-1">
                <div className="flex items-center gap-2.5">
                  <Phone className="w-3.5 h-3.5 text-[#E6BE68] shrink-0" />
                  <a
                    href={`tel:${(cms.helplinePhone || '+918957664968').replace(/\s+/g, '')}`}
                    className="font-mono font-bold text-white hover:text-[#E6BE68] transition-colors"
                  >
                    {cms.helplinePhone}
                    {cms.landlinePhone ? ` / ${cms.landlinePhone}` : ''}
                  </a>
                </div>
                <div className="flex items-center gap-2.5">
                  <Mail className="w-3.5 h-3.5 text-[#E6BE68] shrink-0" />
                  <a
                    href={`mailto:${cms.supportEmail}`}
                    className="font-mono text-white hover:text-[#E6BE68] transition-colors truncate"
                  >
                    {cms.supportEmail}
                  </a>
                </div>
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-3.5 h-3.5 text-[#E6BE68] shrink-0 mt-0.5" />
                  <span className="leading-snug">{cms.officeAddress}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Clock className="w-3.5 h-3.5 text-[#E6BE68] shrink-0" />
                  <span>Mon – Sat · 9:30 AM – 7:00 PM IST ({cms.groSla})</span>
                </div>
              </div>
            </div>

            {/* Clean Concierge Actions */}
            <div className="pt-3 border-t border-white/15 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('udaan_open_verifier'))}
                className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <QrCode className="w-3.5 h-3.5 text-[#E6BE68]" />
                <span>{t('Verify Sanction Letter', 'सैंक्शन लेटर जांचें')}</span>
              </button>
              <a
                href={cms.whatsappLink || 'https://wa.me/message/574JER75TNRRF1'}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>{t('WhatsApp Desk', 'व्हाट्सएप डेस्क')}</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
