import React, { useState, useEffect } from 'react';
import { RegisteredClient } from '../../types/loan';
import { updateRegisteredClient } from '../../utils/storage';
import { recordClientSecurityEvent } from '../../utils/fraudTelemetry';
import { useLanguage } from '../../utils/i18n';
import {
  CheckCircle2,
  MapPin,
  X,
  RefreshCw,
} from 'lucide-react';

interface OnboardingVerificationGateProps {
  client: RegisteredClient;
  enabled: boolean;
  forceOpen?: boolean;
  onCloseForceOpen?: () => void;
  onClientUpdated: (updated: RegisteredClient) => void;
  onLogout?: () => void;
}

const OPEN_GPS_SESSION_KEY = 'udaan_open_gps_v1';

export const OnboardingVerificationGate: React.FC<OnboardingVerificationGateProps> = ({
  client,
  enabled,
  forceOpen = false,
  onCloseForceOpen,
  onClientUpdated,
}) => {
  const { t } = useLanguage();

  const [gpsBusy, setGpsBusy] = useState<boolean>(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [dismissedForSession, setDismissedForSession] = useState<boolean>(false);

  const sessionDismissKey = `udaan_gps_session_dismiss_${client.id}`;
  const hasDismissedInSession = (() => {
    try {
      return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(sessionDismissKey) === '1';
    } catch {
      return false;
    }
  })();

  const markDismissedForSession = () => {
    setDismissedForSession(true);
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(sessionDismissKey, '1');
      }
    } catch {
      // ignore storage errors
    }
  };

  const isGpsLocked = client.gpsStatus === 'Verified';
  const hasExactGps =
    Boolean(client.gpsVerifiedAt) &&
    typeof client.gpsVerifiedLat === 'number' &&
    typeof client.gpsVerifiedLng === 'number' &&
    client.gpsStatus !== 'Re-verify Requested';

  // Auto-sync GPS captured on initial website open, or capture silently if browser permission is already granted
  useEffect(() => {
    if (!enabled || isGpsLocked || hasExactGps) return;
    let cancelled = false;

    const syncOrAutoCapture = async () => {
      try {
        const raw = sessionStorage.getItem(OPEN_GPS_SESSION_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            latitude?: number;
            longitude?: number;
            city?: string;
            capturedAt?: string;
          };
          if (typeof parsed.latitude === 'number' && typeof parsed.longitude === 'number') {
            const updated = updateRegisteredClient(client.id, {
              onboardingConsentAcceptedAt:
                client.onboardingConsentAcceptedAt || parsed.capturedAt || new Date().toISOString(),
              gpsVerifiedLat: parsed.latitude,
              gpsVerifiedLng: parsed.longitude,
              gpsVerifiedCity: parsed.city || client.city,
              gpsVerifiedAt: parsed.capturedAt || new Date().toISOString(),
              gpsStatus: 'Pending',
            });
            if (updated && !cancelled) onClientUpdated(updated);
            return;
          }
        }

        if (navigator.permissions?.query) {
          const perm = await navigator.permissions
            .query({ name: 'geolocation' as PermissionName })
            .catch(() => null);
          if (perm?.state === 'granted' && !cancelled) {
            const log = await recordClientSecurityEvent({
              clientId: client.id,
              clientName: `${client.firstName} ${client.lastName}`.trim(),
              phone: client.phone,
              email: client.email,
              declaredCity: client.city,
              panNumber: client.panNumber,
              accountStatus: client.accountStatus,
              eventType: 'GPS_VERIFICATION',
              requestGps: true,
            });
            if (!cancelled && log.locationSource === 'Browser GPS + IP') {
              const nowIso = new Date().toISOString();
              const cityLabel = `${log.city}${log.region ? `, ${log.region}` : ''}`;
              const updated = updateRegisteredClient(client.id, {
                onboardingConsentAcceptedAt: client.onboardingConsentAcceptedAt || nowIso,
                gpsVerifiedLat: log.latitude,
                gpsVerifiedLng: log.longitude,
                gpsVerifiedCity: cityLabel,
                gpsVerifiedAt: nowIso,
                gpsStatus: 'Pending',
              });
              if (updated) onClientUpdated(updated);
            }
          }
        }
      } catch {
        // ignore storage/permission errors
      }
    };

    void syncOrAutoCapture();
    return () => {
      cancelled = true;
    };
  }, [client.id, enabled, isGpsLocked, hasExactGps]);

  const shouldShowModal =
    forceOpen || (enabled && !isGpsLocked && !hasExactGps && !dismissedForSession && !hasDismissedInSession);

  const handleCaptureGps = async () => {
    if (isGpsLocked) return;
    setGpsBusy(true);
    setGpsNotice(null);
    try {
      const log = await recordClientSecurityEvent({
        clientId: client.id,
        clientName: `${client.firstName} ${client.lastName}`.trim(),
        phone: client.phone,
        email: client.email,
        declaredCity: client.city,
        panNumber: client.panNumber,
        accountStatus: client.accountStatus,
        eventType: 'GPS_VERIFICATION',
        requestGps: true,
      });

      const nowIso = new Date().toISOString();
      const cityLabel = `${log.city}${log.region ? `, ${log.region}` : ''}`;
      if (log.locationSource === 'Browser GPS + IP' && typeof log.latitude === 'number' && typeof log.longitude === 'number') {
        try {
          sessionStorage.setItem(
            OPEN_GPS_SESSION_KEY,
            JSON.stringify({
              latitude: log.latitude,
              longitude: log.longitude,
              city: cityLabel,
              capturedAt: nowIso,
            })
          );
        } catch {
          // ignore storage errors
        }
      }

      const updated =
        updateRegisteredClient(client.id, {
          onboardingConsentAcceptedAt: client.onboardingConsentAcceptedAt || nowIso,
          gpsVerifiedLat: log.latitude,
          gpsVerifiedLng: log.longitude,
          gpsVerifiedCity: cityLabel,
          gpsVerifiedAt: nowIso,
          gpsStatus: 'Pending',
        }) || {
          ...client,
          gpsVerifiedLat: log.latitude,
          gpsVerifiedLng: log.longitude,
          gpsVerifiedCity: cityLabel,
          gpsVerifiedAt: nowIso,
          gpsStatus: 'Pending' as const,
        };
      onClientUpdated(updated);

      if (log.locationSource === 'Browser GPS + IP') {
        markDismissedForSession();
        onCloseForceOpen?.();
      } else {
        setGpsNotice(
          t(
            'Please tap "Allow" on your browser location popup to verify exact GPS.',
            'कृपया सटीक लोकेशन के लिए अपने ब्राउज़र पॉपअप में "Allow" चुनें।'
          )
        );
      }
    } finally {
      setGpsBusy(false);
    }
  };

  if (!shouldShowModal) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Allow Location Access"
    >
      <div className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-lime-400 flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white leading-tight">
                {t('Allow Location Access', 'लोकेशन की अनुमति दें')}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {t('Required for city & loan security verification', 'शहर व सुरक्षित लोन सत्यापन के लिए')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              markDismissedForSession();
              onCloseForceOpen?.();
            }}
            className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0"
            aria-label="Close Location Prompt"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {t(
            'Udaan Finance uses your one-time live GPS location to confirm your city and keep your loan profile secure.',
            'Udaan Finance आपके शहर की पुष्टि और आपके लोन अकाउंट को सुरक्षित रखने के लिए एक-बार लाइव GPS लोकेशन जांचती है।'
          )}
        </p>

        {gpsNotice && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-amber-900 dark:text-amber-200">
            {gpsNotice}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            disabled={gpsBusy}
            onClick={() => void handleCaptureGps()}
            className="flex-1 min-h-[46px] px-5 py-2.5 rounded-full bg-[#94E218] hover:bg-[#85D40C] text-[#112B04] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            {gpsBusy ? (
              <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
            ) : hasExactGps ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <MapPin className="w-4 h-4 shrink-0" />
            )}
            <span>
              {gpsBusy
                ? t('Getting Location...', 'लोकेशन ले रहे हैं...')
                : t('Allow Location', 'लोकेशन Allow करें')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              markDismissedForSession();
              onCloseForceOpen?.();
            }}
            className="min-h-[46px] px-4 py-2.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors"
          >
            {t('Not Now', 'अभी नहीं')}
          </button>
        </div>
      </div>
    </div>
  );
};
