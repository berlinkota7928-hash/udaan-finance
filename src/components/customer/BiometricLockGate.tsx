import React, { useState, useEffect } from 'react';
import { RegisteredClient } from '../../types/loan';
import {
  getBiometricPrefs,
  saveBiometricPrefs,
  isPortalBiometricUnlocked,
  markPortalBiometricUnlocked,
  isPlatformBiometricSupported,
  enrollDeviceBiometricPasskey,
  verifyDeviceBiometricPasskey,
} from '../../utils/biometricAuth';
import { recordClientSecurityEvent } from '../../utils/fraudTelemetry';
import { useLanguage } from '../../utils/i18n';
import {
  Fingerprint,
  ScanFace,
  ShieldCheck,
  Lock,
  Delete,
  CheckCircle2,
  AlertTriangle,
  LogOut,
  KeyRound,
} from 'lucide-react';

interface BiometricLockGateProps {
  client: RegisteredClient;
  enabled: boolean;
  onLogout: () => void;
  children: React.ReactNode;
}

export const BiometricLockGate: React.FC<BiometricLockGateProps> = ({
  client,
  enabled,
  onLogout,
  children,
}) => {
  const { t } = useLanguage();
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (!enabled) return true;
    const prefs = getBiometricPrefs(client.id);
    if (!prefs.enabled) return true;
    return isPortalBiometricUnlocked(client.id);
  });
  const [prefs, setPrefs] = useState(() => getBiometricPrefs(client.id));
  const [hwSupported, setHwSupported] = useState<boolean | null>(null);
  const [mode, setMode] = useState<'biometric' | 'pin'>('biometric');
  const [pinDigits, setPinDigits] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const latestPrefs = getBiometricPrefs(client.id);
    setPrefs(latestPrefs);
    if (!enabled || !latestPrefs.enabled) {
      setUnlocked(true);
    } else {
      setUnlocked(isPortalBiometricUnlocked(client.id));
    }
  }, [client.id, enabled]);

  useEffect(() => {
    let active = true;
    void isPlatformBiometricSupported().then((ok) => {
      if (active) setHwSupported(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!enabled || !prefs.enabled || unlocked) {
    return <>{children}</>;
  }

  const completeUnlock = (via: string) => {
    markPortalBiometricUnlocked(client.id);
    setUnlocked(true);
    setErrorMessage(null);
    setStatusMessage(via);
    void recordClientSecurityEvent({
      clientId: client.id,
      clientName: `${client.firstName} ${client.lastName}`,
      phone: client.phone,
      email: client.email,
      declaredCity: client.city,
      panNumber: client.panNumber,
      accountStatus: client.accountStatus,
      eventType: 'SESSION_RESUME',
    });
  };

  const handleBiometricTrigger = async () => {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const hasPasskey = Boolean(prefs.credentialId);
      const res = hasPasskey
        ? await verifyDeviceBiometricPasskey(client.id)
        : await enrollDeviceBiometricPasskey(
            client.id,
            `${client.firstName} ${client.lastName}`,
            client.phone
          );

      if (res.success) {
        setPrefs(getBiometricPrefs(client.id));
        completeUnlock(res.message);
        return;
      }

      if (res.mode === 'iframe_fallback') {
        setStatusMessage(res.message);
        setMode('pin');
      } else {
        setErrorMessage(res.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePinKey = (digit: string) => {
    setErrorMessage(null);
    if (pinDigits.length >= 4) return;
    const next = pinDigits + digit;
    setPinDigits(next);
    if (next.length === 4) {
      if (next === prefs.backupPin) {
        if (!prefs.enrolledAt) {
          saveBiometricPrefs(client.id, {
            ...prefs,
            enabled: true,
            enrolledAt: new Date().toISOString(),
          });
        }
        completeUnlock('Unlocked via 4-digit Security mPIN');
      } else {
        setTimeout(() => {
          setPinDigits('');
          setErrorMessage(
            t(
              `Incorrect mPIN. Default mPIN is ${prefs.backupPin === '2026' ? '2026' : 'your configured 4-digit PIN'}.`,
              'गलत mPIN। कृपया सही 4-अंकों का सिक्योरिटी PIN दर्ज करें।'
            )
          );
        }, 160);
      }
    }
  };

  const isApple = prefs.modalityLabel.includes('FaceID');

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-slate-950 text-white flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-7 space-y-6 shadow-2xl">
        {/* Top Security Identity Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-amber-400 text-slate-950 font-black text-sm flex items-center justify-center shrink-0">
              {(client.firstName?.[0] || 'U').toUpperCase()}
              {(client.lastName?.[0] || '').toUpperCase()}
            </div>
            <div className="min-w-0">
              <strong className="text-sm font-extrabold text-white block truncate">
                {client.firstName} {client.lastName}
              </strong>
              <span className="text-xs font-mono text-slate-400 block truncate">
                +91 {client.phone} · {client.id}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 text-rose-400" />
            <span>{t('Sign Out', 'बाहर जाएं')}</span>
          </button>
        </div>

        {/* Mode Segmented Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-950 rounded-2xl border border-slate-800">
          <button
            type="button"
            onClick={() => {
              setMode('biometric');
              setErrorMessage(null);
            }}
            className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              mode === 'biometric'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {isApple ? <ScanFace className="w-4 h-4" /> : <Fingerprint className="w-4 h-4" />}
            <span>{t('FaceID / Touch', 'फेस / फिंगरप्रिंट')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('pin');
              setErrorMessage(null);
            }}
            className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              mode === 'pin'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>{t('4-Digit mPIN', '4-अंकों का PIN')}</span>
          </button>
        </div>

        {statusMessage && (
          <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-400/30 text-amber-200 text-xs flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {mode === 'biometric' ? (
          <div className="space-y-5 text-center py-2">
            <div className="w-20 h-20 rounded-3xl bg-slate-950 border-2 border-amber-400/60 mx-auto flex items-center justify-center shadow-lg">
              {isApple ? (
                <ScanFace className="w-10 h-10 text-amber-400" />
              ) : (
                <Fingerprint className="w-10 h-10 text-amber-400" />
              )}
            </div>

            <div className="space-y-1.5">
              <h2 className="text-lg font-black text-white tracking-tight">
                {prefs.credentialId
                  ? t('Biometric Verification Required', 'बायोमेट्रिक सुरक्षा जांच ज़रूरी है')
                  : t('Enable & Verify Device Biometrics', 'फेस ID / फिंगरप्रिंट सुरक्षा चालू करें')}
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed max-w-sm mx-auto">
                {t(
                  'To protect your Aadhaar/PAN KYC vault, sanction letters & loan approvals, verify with your phone biometrics or 4-digit mPIN.',
                  'आपके PAN/आधार KYC और लोन सैंक्शन दस्तावेज़ों की सुरक्षा के लिए फोन के फिंगरप्रिंट, फेस ID या mPIN से अनलॉक करें।'
                )}
              </p>
            </div>

            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 text-left text-[11px] text-slate-300 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-400">Sensor Method:</span>
                <strong className="font-mono text-amber-300">{prefs.modalityLabel}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">WebAuthn Passkey Status:</span>
                <strong className="font-mono text-emerald-400">
                  {prefs.credentialId
                    ? 'Enrolled ✓'
                    : hwSupported === true
                    ? 'Hardware Ready'
                    : 'mPIN + PWA Ready'}
                </strong>
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBiometricTrigger()}
              className="w-full min-h-[50px] py-3 px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
            >
              {isApple ? <ScanFace className="w-5 h-5" /> : <Fingerprint className="w-5 h-5" />}
              <span>
                {busy
                  ? t('Verifying Sensor...', 'जांच हो रही है...')
                  : prefs.credentialId
                  ? t(`Unlock with ${prefs.modalityLabel}`, 'फेस / फिंगरप्रिंट से खोलें')
                  : t('Verify Biometric & Unlock App', 'बायोमेट्रिक से अनलॉक करें')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMode('pin')}
              className="w-full min-h-[42px] text-xs font-bold text-slate-300 hover:text-amber-400"
            >
              {t('Or unlock with 4-digit Security mPIN →', 'या 4-अंकों के mPIN से खोलें →')}
            </button>
          </div>
        ) : (
          <div className="space-y-5 text-center">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400">
                <Lock className="w-3.5 h-3.5" />
                <span>{t('Enter 4-Digit Security mPIN', '4-अंकों का mPIN दर्ज करें')}</span>
              </div>
              <p className="text-[11px] text-slate-400">
                {prefs.backupPin === '2026'
                  ? t('Default mPIN: 2026 (customizable inside Profile Security)', 'डिफ़ॉल्ट mPIN: 2026 (प्रोफाइल से बदल सकते हैं)')
                  : t('Enter your configured 4-digit portal security mPIN', 'अपना सेट किया हुआ 4-अंकों का सिक्योरिटी PIN डालें')}
              </p>
            </div>

            {/* 4 PIN Indicators */}
            <div className="flex items-center justify-center gap-3">
              {[0, 1, 2, 3].map((idx) => {
                const filled = idx < pinDigits.length;
                return (
                  <div
                    key={idx}
                    className={`w-12 h-12 rounded-2xl border-2 flex items-center justify-center font-mono text-xl font-black transition-colors ${
                      filled
                        ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                        : 'border-slate-700 bg-slate-950 text-slate-600'
                    }`}
                  >
                    {filled ? '•' : ''}
                  </div>
                );
              })}
            </div>

            {/* Mobile Thumb Keypad */}
            <div className="grid grid-cols-3 gap-2.5 max-w-[280px] mx-auto">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handlePinKey(d)}
                  className="min-h-[52px] rounded-2xl bg-slate-800 hover:bg-slate-700 active:bg-amber-400 active:text-slate-950 font-mono text-lg font-black text-white transition-colors"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setMode('biometric')}
                aria-label="Use Biometrics"
                className="min-h-[52px] rounded-2xl bg-slate-950 border border-slate-800 hover:border-amber-400 text-amber-400 flex items-center justify-center"
              >
                {isApple ? <ScanFace className="w-5 h-5" /> : <Fingerprint className="w-5 h-5" />}
              </button>
              <button
                type="button"
                onClick={() => handlePinKey('0')}
                className="min-h-[52px] rounded-2xl bg-slate-800 hover:bg-slate-700 active:bg-amber-400 active:text-slate-950 font-mono text-lg font-black text-white transition-colors"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => {
                  setPinDigits((prev) => prev.slice(0, -1));
                  setErrorMessage(null);
                }}
                aria-label="Backspace"
                className="min-h-[52px] rounded-2xl bg-slate-950 border border-slate-800 hover:bg-slate-800 text-slate-300 flex items-center justify-center"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-slate-800 flex items-center justify-center gap-2 text-[11px] text-slate-400">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>256-bit Device Bound Protection · Udaan Finance Mobile Shield</span>
        </div>
      </div>
    </div>
  );
};
