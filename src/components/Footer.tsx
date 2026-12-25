import React, { useState, useEffect } from 'react';
import { Phone, Mail, MapPin, Award, Smartphone, MessageCircle, ExternalLink, UserCheck } from 'lucide-react';
import { PartnerLogo } from './common/BankLogos';
import { PWAInstallButton } from './common/PWAInstallButton';
import { LendingPartnerName, WebsiteCmsConfig } from '../types/loan';
import { getWebsiteConfig } from '../utils/storage';
import {
  isZeroProcessingFeeActive,
  sanitizeCustomerCopy,
  shouldShowRbi,
} from '../utils/presentationFilter';
import { resolveFestiveTheme } from '../utils/festiveTheme';

const FOOTER_PARTNERS: LendingPartnerName[] = [
  'Aditya Birla Capital',
  'Axis Bank',
  'Bajaj Finserv',
  'Piramal Finance',
  'Muthoot Finance',
  'Si Creva Capital',
  'Home Credit',
  'TVS Credit',
];

interface FooterProps {
  onOpenAdminLogin?: () => void;
}

export const Footer: React.FC<FooterProps> = ({ onOpenAdminLogin }) => {
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  const showPartners = cms.showLendingPartners === true;
  const showRbi = shouldShowRbi(cms);
  const zeroFee = isZeroProcessingFeeActive(cms);
  const festive = resolveFestiveTheme(cms.festiveThemePreset);

  return (
    <footer
      style={festive.footerTopBorderStyle}
      className="bg-[#051630] text-slate-300 pt-10 sm:pt-12 pb-24 lg:pb-8 border-t-2 border-amber-400/80 no-print transition-colors"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className={`grid grid-cols-1 ${showPartners ? 'md:grid-cols-4' : 'md:grid-cols-3'} gap-8 pb-10 border-b border-white/10`}>
          {/* Col 1 */}
          <div className="space-y-3 md:col-span-1">
            <div className="inline-block bg-white rounded-xl px-2.5 py-1 border border-amber-400/40 shadow-xs">
              <img
                src="/assets/aistudio/IMG-20261117-WA0003_cbe15f41.jpg"
                alt={cms.companyLegalName}
                className="h-10 w-auto object-contain"
              />
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              {showPartners
                ? sanitizeCustomerCopy(
                    `Corporate FinTech loan distribution company (DSA Code: ${cms.dsaCode}). Structured underwriting for prime CIBIL and 500+ credit-inclusion profiles across 8 RBI-regulated banks & NBFCs.`,
                    cms
                  )
                : `Corporate FinTech loan platform (Code: ${cms.dsaCode}). Structured digital underwriting for prime CIBIL and 500+ credit-inclusion profiles${zeroFee ? ' with ₹0 Processing Fee' : ''} across India.`}
            </p>
            <p className="text-xs font-bold text-amber-300 italic">
              “{sanitizeCustomerCopy(cms.brandTagline, cms)}”
            </p>
            <div className="flex items-center gap-1.5 text-xs text-amber-400 pt-1 font-semibold">
              <Award className="w-4 h-4 shrink-0 text-amber-400" />
              <span>Authorized Institutional Credit Desk</span>
            </div>
          </div>

          {/* Col 2: All 8 Partners (shown only when Lending Partners toggle is ON) */}
          {showPartners && (
            <div className="space-y-3 md:col-span-1">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                8 Authorized Lending Partners
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-1 gap-1.5">
                {FOOTER_PARTNERS.map((p) => (
                  <div
                    key={p}
                    className="px-2.5 py-1.5 bg-slate-900 rounded-lg border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <PartnerLogo partner={p} size="sm" variant="icon" />
                    <span className="text-[11px] text-slate-200 font-medium truncate">{p}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Col 3 */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">Loan Products</h4>
            <ul className="space-y-1.5 text-xs text-slate-400">
              <li>Personal Loans (500+ CIBIL Accepted)</li>
              <li>Loan Against Mutual Funds (10% p.a.)</li>
              <li>Business Growth Loans (Up to ₹1 Crore)</li>
              <li>{showPartners ? 'Two Wheeler Loans (TVS & Home Credit)' : 'Two Wheeler & Mobility Loans'}</li>
              <li>Loan Against Property (Up to 20 Years)</li>
            </ul>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('udaan_open_verifier'))}
              className="mt-2 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-400/40 text-amber-400 text-[11px] font-bold transition-colors"
            >
              Verify Sanction Letter / Checksum Online →
            </button>
          </div>

          {/* Col 4 */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">
              Udaan Finance Desk
            </h4>
            <div className="space-y-2 text-xs text-slate-400">
              <p className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <a
                  href={`tel:${(cms.helplinePhone || '+918957664968').replace(/\s+/g, '')}`}
                  className="text-slate-200 hover:text-amber-300 font-mono font-semibold transition-colors"
                >
                  {cms.helplinePhone}
                  {cms.landlinePhone ? ` / ${cms.landlinePhone}` : ''}
                </a>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <a
                  href={`mailto:${cms.supportEmail || 'creditdesk@udaanloan.in'}`}
                  className="text-slate-200 hover:text-amber-300 font-mono transition-colors break-all"
                >
                  {cms.supportEmail}
                </a>
              </p>
              <p className="flex items-start gap-2">
                <UserCheck className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-slate-100 block">{cms.rmDirectory[0]?.name || 'Shivam Singh Rajput'}</strong>
                  <span className="text-[11px] text-amber-300/90">
                    {cms.rmDirectory[0]?.role || 'Relationship Manager · Loan Advisory'}
                  </span>
                </span>
              </p>
              <p className="flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>{cms.officeAddress}</span>
              </p>

              {/* Official WhatsApp Credit Desk QR & 1-Tap Chat */}
              <div className="p-2.5 bg-slate-900 rounded-xl border border-emerald-500/30 flex items-center gap-3 mt-2">
                <a
                  href={cms.whatsappLink || 'https://wa.me/message/574JER75TNRRF1'}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Scan or tap to chat with Udaan Finance Credit Desk on WhatsApp"
                  className="w-14 h-14 rounded-lg overflow-hidden bg-white p-0.5 shrink-0 border border-slate-700 hover:border-emerald-400 transition-colors"
                >
                  <img
                    src={cms.whatsappQrImage || '/assets/aistudio/WhatsApp_Image_2026-12-02_at_9.18.33_AM_e62c3880.jpeg'}
                    alt="Udaan Finance Credit Desk WhatsApp QR"
                    className="w-full h-full object-cover rounded"
                  />
                </a>
                <div className="min-w-0 space-y-1">
                  <span className="text-[11px] font-bold text-emerald-400 block">
                    Official WhatsApp Desk
                  </span>
                  <a
                    href={cms.whatsappLink || 'https://wa.me/message/574JER75TNRRF1'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] transition-colors"
                  >
                    <MessageCircle className="w-3 h-3" />
                    <span>Chat on WhatsApp</span>
                  </a>
                </div>
              </div>

              {/* Official Facebook & Instagram Handles */}
              <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
                <a
                  href={cms.facebookUrl || 'https://www.facebook.com/search/top/?q=Udaan%20Finance%20Loan'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 transition-colors"
                >
                  <span className="font-bold text-blue-400">FB:</span>
                  <span>{cms.facebookPageName || 'Udaan Finance Loan'}</span>
                  <ExternalLink className="w-2.5 h-2.5 text-slate-500" />
                </a>
                <a
                  href={cms.instagramUrl || 'https://www.instagram.com/udaan.finserv/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 transition-colors"
                >
                  <span className="font-bold text-pink-400">IG:</span>
                  <span>@{cms.instagramHandle || 'udaan.finserv'}</span>
                  <ExternalLink className="w-2.5 h-2.5 text-slate-500" />
                </a>
              </div>

              <div className="p-2.5 bg-slate-900 rounded-xl border border-slate-800 space-y-1 text-[11px] mt-2">
                <span className="text-amber-400 font-bold block">Grievance &amp; Advisory ({cms.groSla})</span>
                <span className="text-slate-300 block">
                  {cms.groName} · {cms.groEmail}
                </span>
                <span className="text-slate-500 font-mono block">CIN: {cms.cinNumber}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Mobile App Download Strip */}
        <div className="mt-6 mb-2 p-4 sm:p-5 rounded-2xl bg-slate-900/90 border border-amber-400/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-white p-1 border border-amber-400/60 shrink-0 flex items-center justify-center">
              <img
                src="/pwa-192x192.png"
                alt={`${cms.companyLegalName} App`}
                className="w-full h-full rounded-lg object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-amber-300 text-[11px] font-bold uppercase tracking-wider">
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>Official Mobile Loan App</span>
              </div>
              <h4 className="text-sm sm:text-base font-extrabold text-white truncate">
                Download {cms.companyLegalName.replace(/Private Limited|Pvt\.?\s*Ltd\.?/gi, '').trim() || 'Udaan Finance'} App
              </h4>
              <p className="text-xs text-slate-400">
                1-Tap Phone Install (Android &amp; iOS) · Instant Eligibility, Live Status &amp; Sanction PDFs
              </p>
            </div>
          </div>
          <div className="shrink-0 flex items-center">
            <PWAInstallButton prominent />
          </div>
        </div>

        <div className="pt-6 text-[11px] text-slate-500 space-y-2 leading-relaxed">
          <p>
            <strong>Regulatory, ₹0 Agent Commission &amp; Disclosure:</strong> {cms.companyLegalName} (CIN: {cms.cinNumber} · Code: {cms.dsaCode}) operates as an authorized corporate credit platform{' '}
            {showPartners
              ? sanitizeCustomerCopy(
                  'under institutional agreements with Aditya Birla Capital, Axis Bank, Bajaj Finserv, Piramal Finance, Muthoot Finance, Si Creva Capital, Home Credit India, and TVS Credit Services (all RBI-regulated Banks & NBFCs).',
                  cms
                )
              : `facilitating ${showRbi ? 'RBI-compliant ' : ''}digital credit underwriting across authorized institutional channels.`}{' '}
            <strong>
              {zeroFee
                ? `${cms.companyLegalName} offers Zero Processing Fee (₹0) & ₹0 agent commissions`
                : `${cms.companyLegalName} charges ₹0 unofficial agent commissions`}
            </strong>{' '}
            — only official terms shown inside your verified customer desk and Key Fact Statement (KFS) apply.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 text-slate-500">
            <span>© 2026 {cms.companyLegalName}. All rights reserved.</span>
            <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-[11px]">
              <span>{zeroFee ? '₹0 Zero Processing Fee' : '₹0 Cash Agent Commission'}</span>
              <span>·</span>
              <span>{showRbi ? 'RBI Fair Practices Code' : 'Fair Practices & Transparency Code'}</span>
              <span>·</span>
              <span>No-Spam Consent Policy</span>
              {onOpenAdminLogin && (
                <>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={onOpenAdminLogin}
                    className="text-slate-500 hover:text-amber-400 transition-colors underline underline-offset-2"
                  >
                    Staff / Officer Desk
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};
