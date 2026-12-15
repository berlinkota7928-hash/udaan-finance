import React, { useState, useEffect, useRef } from 'react';
import { PhoneCall, X, CheckCircle2, ShieldCheck, ArrowRight } from 'lucide-react';
import { addCallbackRequest, getWebsiteConfig } from '../../utils/storage';
import { DEFAULT_WEBSITE_CONFIG } from '../../data/appConfig';
import { WebsiteCmsConfig } from '../../types/loan';

interface SmartCallbackPopupProps {
  enabled: boolean;
  suppressTriggers?: boolean;
}

const SESSION_DISMISS_KEY = 'udaan_smart_callback_popup_seen_v1';

export const SmartCallbackPopup: React.FC<SmartCallbackPopupProps> = ({
  enabled,
  suppressTriggers = false,
}) => {
  const [cms, setCms] = useState<WebsiteCmsConfig>(() => getWebsiteConfig());
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [name, setName] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [loanType, setLoanType] = useState<string>('Personal Loan (₹10K - ₹5L)');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<string | null>(null);

  const mountedAtRef = useRef<number>(Date.now());
  const triggeredRef = useRef<boolean>(false);

  useEffect(() => {
    const sync = () => setCms(getWebsiteConfig());
    window.addEventListener('vittriddhi_storage_update', sync);
    return () => window.removeEventListener('vittriddhi_storage_update', sync);
  }, []);

  useEffect(() => {
    if (!enabled || suppressTriggers || cms.showSmartExitPopup === false) {
      return;
    }

    try {
      if (sessionStorage.getItem(SESSION_DISMISS_KEY) === '1') {
        triggeredRef.current = true;
        return;
      }
    } catch {
      // ignore storage restriction
    }

    const markAndOpen = () => {
      if (triggeredRef.current || suppressTriggers) return;
      triggeredRef.current = true;
      try {
        sessionStorage.setItem(SESSION_DISMISS_KEY, '1');
      } catch {
        // ignore storage restriction
      }
      setIsOpen(true);
    };

    const delaySeconds = Math.max(10, Math.min(180, Number(cms.smartExitPopupDelaySeconds) || 20));
    const dwellTimer = window.setTimeout(markAndOpen, delaySeconds * 1000);

    const handleMouseLeave = (e: MouseEvent) => {
      if (e.clientY <= 4 && Date.now() - mountedAtRef.current >= 10000) {
        markAndOpen();
      }
    };

    document.documentElement.addEventListener('mouseleave', handleMouseLeave);
    return () => {
      window.clearTimeout(dwellTimer);
      document.documentElement.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [enabled, suppressTriggers, cms.showSmartExitPopup, cms.smartExitPopupDelaySeconds]);

  const handleClose = () => {
    triggeredRef.current = true;
    try {
      sessionStorage.setItem(SESSION_DISMISS_KEY, '1');
    } catch {
      // ignore
    }
    setIsOpen(false);
  };

  if (!isOpen || !enabled || cms.showSmartExitPopup === false) {
    return null;
  }

  const badge = (cms.smartExitPopupBadge ?? DEFAULT_WEBSITE_CONFIG.smartExitPopupBadge ?? 'Zero-Fee Advisory Desk').trim();
  const headline = (cms.smartExitPopupHeadline ?? DEFAULT_WEBSITE_CONFIG.smartExitPopupHeadline ?? '').trim();
  const subtext = (cms.smartExitPopupSubtext ?? DEFAULT_WEBSITE_CONFIG.smartExitPopupSubtext ?? '').trim();
  const ctaLabel = (cms.smartExitPopupCtaLabel ?? DEFAULT_WEBSITE_CONFIG.smartExitPopupCtaLabel ?? 'Request Free 15-Min Callback').trim();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmedName = name.trim();
    const digits = phone.replace(/\D/g, '').slice(-10);

    if (trimmedName.length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setErrorMsg('Enter a valid 10-digit Indian mobile number.');
      return;
    }

    const ticketId = `CB-${Math.floor(1000 + Math.random() * 8999)}`;
    addCallbackRequest({
      id: ticketId,
      name: trimmedName,
      phone: digits,
      language: 'Hindi',
      preferredSlot: 'Within 15 Mins (Urgent)',
      loanCategory: loanType,
      status: 'Pending Call',
      createdAt: new Date().toISOString(),
      assignedRmCode: cms.rmDirectory?.[0]?.code || 'UF-RM101',
    });

    setSubmittedTicket(ticketId);
    setName('');
    setPhone('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="smart-callback-heading"
      className="fixed inset-0 z-[65] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 no-print"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="bg-[#082958] text-white px-5 py-4 flex items-start justify-between gap-3">
          <div className="space-y-1">
            {badge && (
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300 block">
                {badge}
              </span>
            )}
            <h2 id="smart-callback-heading" className="text-base sm:text-lg font-extrabold leading-snug text-white">
              {headline || 'Need help picking the lowest EMI plan before you go?'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close callback popup"
            className="w-9 h-9 rounded-lg hover:bg-white/15 flex items-center justify-center text-white/80 hover:text-white shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {submittedTicket ? (
            <div className="text-center space-y-3 py-2">
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Callback Ticket Confirmed!
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Reference <span className="font-mono font-bold text-[#082958] dark:text-amber-300">{submittedTicket}</span> has been logged. Our Senior Loan Advisor will reach out within 15 minutes.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="w-full min-h-[44px] rounded-xl bg-[#082958] hover:bg-[#0B3675] text-white text-xs font-extrabold transition-colors"
              >
                Continue Browsing
              </button>
            </div>
          ) : (
            <>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {subtext}
              </p>

              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-200 block mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Amit Kumar"
                    maxLength={80}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm sm:text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#082958]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200 block mb-1">
                      Mobile Number
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="10-digit mobile"
                      maxLength={10}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm sm:text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#082958]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200 block mb-1">
                      Product Needed
                    </label>
                    <select
                      value={loanType}
                      onChange={(e) => setLoanType(e.target.value)}
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#082958]"
                    >
                      <option value="Personal Loan (₹10K - ₹5L)">Personal Loan</option>
                      <option value="Instant Cash Loan">Instant Cash Loan</option>
                      <option value="Business / MSME Loan">Business Loan</option>
                      <option value="Credit Card Limit">Credit Card Limit</option>
                    </select>
                  </div>
                </div>

                {errorMsg && (
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
                >
                  <PhoneCall className="w-4 h-4 shrink-0" />
                  <span>{ctaLabel}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </form>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>₹0 Processing Fee · Zero Spam</span>
                </span>
                <button
                  type="button"
                  onClick={handleClose}
                  className="font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline"
                >
                  No thanks
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
