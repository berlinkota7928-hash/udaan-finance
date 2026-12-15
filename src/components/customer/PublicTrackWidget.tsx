import React, { useState, useEffect } from 'react';
import { Search, ArrowRight, CheckCircle2, Clock, FileSearch, AlertCircle } from 'lucide-react';
import { LoanApplication, WebsiteCmsConfig } from '../../types/loan';
import { DEFAULT_WEBSITE_CONFIG } from '../../data/appConfig';
import { getApplications, getWebsiteConfig } from '../../utils/storage';
import { publicTrackLoanApi } from '../../utils/webhookClient';
import { formatINR, getStatusMeta } from '../../utils/formatters';
import { shouldShowPartners } from '../../utils/presentationFilter';

interface PublicTrackWidgetProps {
  onOpenFullTrack: (query: string) => void;
}

const STAGE_ORDER = [
  'submitted',
  'docs_verified',
  'sent_to_partner',
  'underwriting',
  'approved',
  'disbursed',
] as const;

export const PublicTrackWidget: React.FC<PublicTrackWidgetProps> = ({
  onOpenFullTrack,
}) => {
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());
  const [query, setQuery] = useState<string>('');
  const [searching, setSearching] = useState<boolean>(false);
  const [matchedApp, setMatchedApp] = useState<LoanApplication | null>(null);
  const [notFoundQuery, setNotFoundQuery] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  if (cms.showPublicTrackWidget === false) {
    return null;
  }

  const heading =
    (cms.publicTrackHeading ?? DEFAULT_WEBSITE_CONFIG.publicTrackHeading ?? '').trim() ||
    'Track Your Loan File Without Login';
  const subheading =
    (cms.publicTrackSubheading ?? DEFAULT_WEBSITE_CONFIG.publicTrackSubheading ?? '').trim() ||
    'Enter your 10-digit Mobile Number or Application ID for live status.';
  const placeholder =
    (cms.publicTrackPlaceholder ?? DEFAULT_WEBSITE_CONFIG.publicTrackPlaceholder ?? '').trim() ||
    'Enter Mobile Number or Application ID (VR-...)';
  const btnLabel =
    (cms.publicTrackButtonLabel ?? DEFAULT_WEBSITE_CONFIG.publicTrackButtonLabel ?? '').trim() ||
    'Check Live Status';

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    if (!clean) return;

    setSearching(true);
    setNotFoundQuery(null);

    const upper = clean.toUpperCase();
    const digits = clean.replace(/\D/g, '').slice(-10);

    // 1. Check local cache first
    const localApps = getApplications();
    const localMatch = localApps.find((a) => {
      const aid = (a.id || '').trim().toUpperCase();
      const mob = (a.customer?.mobile || '').replace(/\D/g, '').slice(-10);
      return aid === upper || (digits.length === 10 && mob === digits);
    });

    if (localMatch) {
      setMatchedApp(localMatch);
      setSearching(false);
      return;
    }

    // 2. Fetch cross-device redacted status from server
    const serverResults = await publicTrackLoanApi(clean);
    if (serverResults.length > 0) {
      setMatchedApp(serverResults[0] as unknown as LoanApplication);
    } else {
      setMatchedApp(null);
      setNotFoundQuery(clean);
    }
    setSearching(false);
  };

  const statusMeta = matchedApp ? getStatusMeta(matchedApp.status) : null;
  const stageIndex = matchedApp
    ? Math.max(0, STAGE_ORDER.indexOf(matchedApp.status as (typeof STAGE_ORDER)[number]))
    : 0;

  return (
    <section
      aria-label="Quick Loan Status Lookup"
      className="bg-[#FFFDF5] dark:bg-slate-900/80 border-b border-amber-200/70 dark:border-slate-800 py-5 sm:py-6"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-300/80 dark:border-slate-800 shadow-sm p-4 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 max-w-xl">
              <div className="w-10 h-10 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                <FileSearch className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <span className="text-xs font-extrabold text-amber-700 dark:text-amber-400 uppercase tracking-wider block">
                  Application Status Lookup · Zero Login Needed
                </span>
                <h2 className="text-base sm:text-lg font-black text-[#082958] dark:text-white tracking-tight text-balance">
                  {heading}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {subheading}
                </p>
              </div>
            </div>

            <form
              onSubmit={handleLookup}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto lg:min-w-[440px]"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-amber-600 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={placeholder}
                  aria-label="Mobile Number or Application ID"
                  className="w-full min-h-[44px] pl-10 pr-3 py-2 bg-[#FFFDF8] dark:bg-slate-800 border border-amber-300/80 dark:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 text-slate-900 dark:text-white rounded-xl text-sm font-semibold outline-none transition-colors"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !query.trim()}
                className="min-h-[44px] px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm rounded-xl shadow-2xs transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <span>{searching ? 'Checking...' : btnLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          {matchedApp && statusMeta && (
            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {matchedApp.id}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{matchedApp.customer?.fullName || 'Verified Applicant'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{matchedApp.loanRequest?.loanType || 'Personal Loan'}</span>
                    {shouldShowPartners(cms) && matchedApp.assignedPartner && matchedApp.assignedPartner !== 'Unassigned' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{matchedApp.assignedPartner}</span>
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-0.5">
                    <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{statusMeta.label}</span>
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                      Amount:{' '}
                      {formatINR(
                        matchedApp.sanctionDetails?.sanctionedAmount ||
                          matchedApp.loanRequest?.requestedAmount ||
                          0
                      )}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenFullTrack(matchedApp.id || query.trim())}
                  className="min-h-[40px] px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[#082958] dark:text-amber-300 border border-slate-300 dark:border-slate-700 font-bold text-xs rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  <span>Open Full Tracker &amp; Timeline</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {matchedApp.status !== 'rejected' && (
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 pt-1">
                  {[
                    { key: 'submitted', label: 'Submitted' },
                    { key: 'docs_verified', label: 'KYC Verified' },
                    { key: 'sent_to_partner', label: 'Desk Logged' },
                    { key: 'underwriting', label: 'Underwriting' },
                    { key: 'approved', label: 'Approved' },
                    { key: 'disbursed', label: 'Disbursed' },
                  ].map((step, i) => {
                    const reached = i <= stageIndex;
                    return (
                      <div
                        key={step.key}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-bold text-center border transition-colors ${
                          reached
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300'
                            : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {step.label}
                      </div>
                    );
                  })}
                </div>
              )}

              {matchedApp.timeline && matchedApp.timeline.length > 0 && (
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">
                    Latest Update:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {matchedApp.timeline[matchedApp.timeline.length - 1]?.title}
                    </strong>{' '}
                    — {matchedApp.timeline[matchedApp.timeline.length - 1]?.description}
                  </span>
                </div>
              )}
            </div>
          )}

          {notFoundQuery && !matchedApp && (
            <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2 text-xs text-slate-700 dark:text-amber-300">
                <AlertCircle className="w-4 h-4 text-[#082958] dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  No file found for <strong>“{notFoundQuery}”</strong>. Check your Application ID
                  (e.g. VR-2026-8941) or 10-digit registered mobile number.
                </span>
              </div>
              <button
                type="button"
                onClick={() => onOpenFullTrack(notFoundQuery)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-[#082958] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Open Full Tracker
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
