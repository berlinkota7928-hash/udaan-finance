import React, { useState, useEffect } from 'react';
import { X, Lock, ArrowRight, Cloud, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { signInWithGoogleCloud, signOutFromGoogleCloud } from '../../utils/cloudSync';
import {
  claimInitialAdminPinApi,
  fetchAdminSetupStatusApi,
  verifyAdminGoogleApi,
  verifyAdminPinApi,
} from '../../utils/webhookClient';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../../firebase';

interface AdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdminLoginSuccess: () => void;
}

export const AdminLoginModal: React.FC<AdminLoginModalProps> = ({
  isOpen,
  onClose,
  onAdminLoginSuccess,
}) => {
  const [officerId, setOfficerId] = useState<string>('');
  const [pin, setPin] = useState<string>('');
  const [confirmPin, setConfirmPin] = useState<string>('');
  const [showPin, setShowPin] = useState<boolean>(false);
  const [pinBusy, setPinBusy] = useState<boolean>(false);
  const [googleBusy, setGoogleBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [needsInitialSetup, setNeedsInitialSetup] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    setAuthError(null);
    setPin('');
    setConfirmPin('');
    void fetchAdminSetupStatusApi()
      .then((status) => {
        setNeedsInitialSetup(Boolean(status.needsInitialSetup));
        if (status.needsInitialSetup && !officerId) {
          setOfficerId(status.defaultOfficerId || 'UF-901-ADMIN');
        }
      })
      .catch(() => {
        setNeedsInitialSetup(false);
      });
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (needsInitialSetup) {
      if (pin.trim().length < 6) {
        setAuthError('Create a strong Security PIN of at least 6 characters.');
        return;
      }
      if (pin !== confirmPin) {
        setAuthError('Security PIN and Confirm PIN do not match.');
        return;
      }
      setPinBusy(true);
      try {
        await claimInitialAdminPinApi(officerId, pin);
        setPin('');
        setConfirmPin('');
        setNeedsInitialSetup(false);
        onAdminLoginSuccess();
        onClose();
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'Unable to save Admin Security PIN.'
        );
      } finally {
        setPinBusy(false);
      }
      return;
    }

    setPinBusy(true);
    try {
      await verifyAdminPinApi(officerId, pin);
      setPin('');
      onAdminLoginSuccess();
      onClose();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Invalid Officer Agency ID or Security PIN.'
      );
    } finally {
      setPinBusy(false);
    }
  };

  const handleGoogleAdminLogin = async () => {
    setGoogleBusy(true);
    setAuthError(null);
    try {
      const user = await signInWithGoogleCloud();
      if (!user) {
        setAuthError('Google sign-in did not return an account.');
        return;
      }
      if (!user.emailVerified || user.email !== BOOTSTRAPPED_ADMIN_EMAIL) {
        await signOutFromGoogleCloud().catch(() => {});
        setAuthError(
          `Unauthorized Google account (${user.email || 'unknown'}). Only the authorized Udaan Finance Admin Google account is permitted.`
        );
        return;
      }
      const idToken = await user.getIdToken();
      await verifyAdminGoogleApi(idToken);
      onAdminLoginSuccess();
      onClose();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In verification failed');
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl shadow-2xl border border-amber-400/80 dark:border-amber-500/40 overflow-hidden animate-in fade-in zoom-in-95 duration-150 pb-safe">
        {/* Top Header */}
        <div className="bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-400 text-slate-950 p-5 sm:p-6 flex items-center justify-between border-b border-amber-500/40">
          <div>
            <div className="flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-slate-950" />
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-950">
                UDAAN FINANCE ADMIN BACKEND
              </span>
            </div>
            <h3 className="text-lg font-black text-slate-950 tracking-tight mt-0.5">
              {needsInitialSetup ? 'First-Run Admin Security Setup' : 'Master Admin Control Login'}
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Close admin login"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-900 hover:text-black rounded-xl hover:bg-black/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 text-xs">
          {needsInitialSetup ? (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-300 dark:border-emerald-800/60 text-emerald-950 dark:text-emerald-200 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">One-Time Admin PIN Claim Required</span>
                <span className="text-[11px] opacity-90">
                  No hardcoded default PIN is active. Set your own strong Master PIN below (6+ characters) or sign in directly with Google Admin.
                </span>
              </div>
            </div>
          ) : (
            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-200 dark:border-amber-800/60 text-slate-700 dark:text-slate-300">
              <span className="font-bold text-amber-950 dark:text-amber-300 block">Authorized Agency Access Only</span>
              <span className="text-[11px] text-slate-600 dark:text-slate-300">
                Sign in with your authorized Admin Google account for live cloud sync, or authenticate with your Officer Agency ID &amp; Security PIN.
              </span>
            </div>
          )}

          {authError && (
            <div className="p-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 rounded-xl text-[11px] font-semibold">
              {authError}
            </div>
          )}

          <button
            type="button"
            disabled={googleBusy || pinBusy}
            onClick={handleGoogleAdminLogin}
            className="w-full min-h-[46px] py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-white border-2 border-slate-300 dark:border-slate-700 font-extrabold text-xs rounded-xl transition-colors flex items-center justify-center gap-2 shadow-2xs"
          >
            <Cloud className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>
              {googleBusy ? 'Verifying Google Admin...' : 'Sign in with Google (Live Cloud Sync)'}
            </span>
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
            <span className="px-2 text-[10px] font-bold uppercase text-slate-400">
              {needsInitialSetup ? 'or Claim Initial Officer PIN' : 'or Officer PIN Auth'}
            </span>
            <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">Officer Agency ID</label>
            <input
              type="text"
              value={officerId}
              onChange={(e) => setOfficerId(e.target.value)}
              placeholder="Enter Officer Agency ID"
              className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-base sm:text-sm text-slate-900 dark:text-white"
              required
            />
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
              {needsInitialSetup ? 'Create Security PIN (Min 6 chars)' : 'Security PIN / Access Key'}
            </label>
            <div className="relative">
              <input
                type={showPin ? 'text' : 'password'}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder={needsInitialSetup ? 'Choose strong Admin PIN' : 'Enter Admin Security PIN'}
                autoComplete={needsInitialSetup ? 'new-password' : 'current-password'}
                className="w-full min-h-[44px] p-2.5 pr-11 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-base sm:text-sm text-slate-900 dark:text-white"
                required
              />
              <button
                type="button"
                onClick={() => setShowPin((v) => !v)}
                aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg"
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {needsInitialSetup && (
            <div>
              <label className="text-slate-700 dark:text-slate-300 font-semibold block mb-1">
                Confirm Security PIN
              </label>
              <input
                type={showPin ? 'text' : 'password'}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                placeholder="Re-enter your Admin PIN"
                autoComplete="new-password"
                className="w-full min-h-[44px] p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl font-mono font-bold text-base sm:text-sm text-slate-900 dark:text-white"
                required
              />
            </div>
          )}

          <button
            type="submit"
            disabled={pinBusy || googleBusy}
            className="w-full min-h-[48px] py-3 bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 disabled:opacity-60 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-2 shadow-sm border border-amber-500/40 mt-2"
          >
            <span>
              {pinBusy
                ? 'Verifying Admin Session...'
                : needsInitialSetup
                ? 'Save PIN & Open Admin Console'
                : 'Enter Admin Operations Desk'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};

