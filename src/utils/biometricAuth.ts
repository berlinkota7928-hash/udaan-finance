export interface ClientBiometricPrefs {
  enabled: boolean;
  enrolledAt?: string;
  credentialId?: string;
  modalityLabel: 'FaceID / TouchID' | 'Fingerprint / Biometric' | 'Device Biometric';
  backupPin: string; // 4-digit backup PIN when browser/iframe blocks WebAuthn sensor
  lastVerifiedAt?: string;
}

const PREFS_PREFIX = 'udaan_biometric_prefs_';
const SESSION_PREFIX = 'udaan_biometric_unlocked_';

function detectDeviceBiometricLabel(): ClientBiometricPrefs['modalityLabel'] {
  if (typeof navigator === 'undefined') return 'Device Biometric';
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod|macintosh/.test(ua)) return 'FaceID / TouchID';
  if (/android/.test(ua)) return 'Fingerprint / Biometric';
  return 'Device Biometric';
}

export function getBiometricPrefs(clientId: string): ClientBiometricPrefs {
  try {
    const raw = localStorage.getItem(`${PREFS_PREFIX}${clientId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ClientBiometricPrefs>;
      return {
        enabled: parsed.enabled !== false,
        enrolledAt: parsed.enrolledAt,
        credentialId: parsed.credentialId,
        modalityLabel: parsed.modalityLabel || detectDeviceBiometricLabel(),
        backupPin: typeof parsed.backupPin === 'string' && /^\d{4}$/.test(parsed.backupPin)
          ? parsed.backupPin
          : '2026',
        lastVerifiedAt: parsed.lastVerifiedAt,
      };
    }
  } catch {
    // ignore storage restrictions
  }
  return {
    enabled: true,
    modalityLabel: detectDeviceBiometricLabel(),
    backupPin: '2026',
  };
}

export function saveBiometricPrefs(clientId: string, prefs: ClientBiometricPrefs): void {
  try {
    localStorage.setItem(`${PREFS_PREFIX}${clientId}`, JSON.stringify(prefs));
    window.dispatchEvent(new CustomEvent('vittriddhi_storage_update'));
  } catch {
    // ignore storage restrictions
  }
}

export function isPortalBiometricUnlocked(clientId: string): boolean {
  try {
    return sessionStorage.getItem(`${SESSION_PREFIX}${clientId}`) === '1';
  } catch {
    return false;
  }
}

export function markPortalBiometricUnlocked(clientId: string): void {
  try {
    sessionStorage.setItem(`${SESSION_PREFIX}${clientId}`, '1');
    const prefs = getBiometricPrefs(clientId);
    saveBiometricPrefs(clientId, {
      ...prefs,
      lastVerifiedAt: new Date().toISOString(),
    });
  } catch {
    // ignore sessionStorage restrictions
  }
}

export function lockPortalBiometricSession(clientId: string): void {
  try {
    sessionStorage.removeItem(`${SESSION_PREFIX}${clientId}`);
  } catch {
    // ignore sessionStorage restrictions
  }
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUint8Array(b64u: string): Uint8Array {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const raw = atob(b64 + pad);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function isPlatformBiometricSupported(): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') {
      return false;
    }
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export interface BiometricActionResult {
  success: boolean;
  mode: 'webauthn' | 'iframe_fallback' | 'pin' | 'cancelled';
  message: string;
  credentialId?: string;
}

export async function enrollDeviceBiometricPasskey(
  clientId: string,
  displayName: string,
  phone: string
): Promise<BiometricActionResult> {
  const prefs = getBiometricPrefs(clientId);
  const supported = await isPlatformBiometricSupported();

  if (supported && navigator.credentials?.create) {
    try {
      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      const userIdBytes = new TextEncoder().encode(clientId);

      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'Udaan Finance Pvt. Ltd.' },
          user: {
            id: userIdBytes,
            name: `+91 ${phone}`,
            displayName: displayName || `Client ${phone}`,
          },
          pubKeyCredParams: [
            { alg: -7, type: 'public-key' },
            { alg: -257, type: 'public-key' },
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
            residentKey: 'preferred',
          },
          timeout: 45000,
          attestation: 'none',
        },
      })) as PublicKeyCredential | null;

      if (cred?.rawId) {
        const credentialId = bufferToBase64Url(cred.rawId);
        saveBiometricPrefs(clientId, {
          ...prefs,
          enabled: true,
          credentialId,
          enrolledAt: new Date().toISOString(),
        });
        return {
          success: true,
          mode: 'webauthn',
          credentialId,
          message: `${prefs.modalityLabel} passkey enrolled on this device.`,
        };
      }
    } catch (err) {
      const errName = err instanceof DOMException ? err.name : '';
      if (errName === 'NotAllowedError') {
        return {
          success: false,
          mode: 'cancelled',
          message: 'Biometric prompt was cancelled or blocked by browser permissions. You can unlock using your 4-digit Security mPIN.',
        };
      }
      // SecurityError (e.g. cross-origin preview iframe) or NotSupportedError falls through to fallback check below
    }
  }

  return {
    success: false,
    mode: 'iframe_fallback',
    message: 'Native WebAuthn sensor is unavailable in this embedded browser frame. Use your 4-digit Security mPIN or verify on standalone mobile PWA.',
  };
}

export async function verifyDeviceBiometricPasskey(
  clientId: string
): Promise<BiometricActionResult> {
  const prefs = getBiometricPrefs(clientId);
  const supported = await isPlatformBiometricSupported();

  if (supported && prefs.credentialId && navigator.credentials?.get) {
    try {
      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      const allowId = base64UrlToUint8Array(prefs.credentialId);

      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge,
          allowCredentials: [
            {
              type: 'public-key',
              id: allowId.buffer as ArrayBuffer,
              transports: ['internal'],
            },
          ],
          userVerification: 'required',
          timeout: 45000,
        },
      });

      if (assertion) {
        return {
          success: true,
          mode: 'webauthn',
          message: `${prefs.modalityLabel} verified.`,
        };
      }
    } catch (err) {
      const errName = err instanceof DOMException ? err.name : '';
      if (errName === 'NotAllowedError') {
        return {
          success: false,
          mode: 'cancelled',
          message: 'Biometric check was dismissed or timed out. Retry FaceID/Fingerprint or enter your 4-digit Security mPIN.',
        };
      }
    }
  }

  return {
    success: false,
    mode: 'iframe_fallback',
    message: 'Hardware FaceID/Fingerprint sensor is restricted in this browser frame. Enter your 4-digit Security mPIN to continue.',
  };
}
