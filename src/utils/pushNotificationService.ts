import { ApplicationStatus, ClientNotification, LoanApplication, RegisteredClient } from '../types/loan';
import { formatINR } from './formatters';

export type PushPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export interface SimulatedPushPayload {
  key: string;
  title: string;
  body: string;
  stage: 'approved' | 'disbursed';
  applicationId: string;
  notificationId?: string;
  partnerName?: string;
  amountInr?: number;
  url?: string;
  tag?: string;
}

export interface PushDispatchLogEntry {
  id: string;
  key: string;
  title: string;
  body: string;
  stage: 'approved' | 'disbursed';
  applicationId: string;
  notificationId?: string;
  dispatchedAt: string;
  deliveryChannel: 'service-worker' | 'window-notification' | 'in-app-fallback';
  backgroundedAtDispatch: boolean;
}

const PUSH_DISPATCHED_KEYS_STORAGE = 'udaan_dispatched_push_keys_v1';
const PUSH_HISTORY_STORAGE = 'udaan_push_dispatch_history_v1';
const PUSH_OPT_IN_STORAGE = 'udaan_push_alerts_enabled_v1';
const STATUS_COALESCE_TIMERS = new Map<string, number>();

export function isPushNotificationStage(stage?: ApplicationStatus | string): stage is 'approved' | 'disbursed' {
  return stage === 'approved' || stage === 'disbursed';
}

export function getPushPermissionState(): PushPermissionState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export function isPushAlertsOptedIn(): boolean {
  try {
    const raw = localStorage.getItem(PUSH_OPT_IN_STORAGE);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function setPushAlertsOptIn(enabled: boolean): void {
  try {
    localStorage.setItem(PUSH_OPT_IN_STORAGE, String(enabled));
    window.dispatchEvent(new CustomEvent('udaan_push_state_change', { detail: { enabled } }));
  } catch {
    // ignore storage quota errors
  }
}

function getDispatchedKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(PUSH_DISPATCHED_KEYS_STORAGE);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function markKeyDispatched(keys: string[]): void {
  try {
    const set = getDispatchedKeys();
    keys.forEach((k) => {
      if (k) set.add(k);
    });
    const trimmed = Array.from(set).slice(-200);
    localStorage.setItem(PUSH_DISPATCHED_KEYS_STORAGE, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

export function getPushDispatchHistory(): PushDispatchLogEntry[] {
  try {
    const raw = localStorage.getItem(PUSH_HISTORY_STORAGE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function recordPushDispatchHistory(entry: PushDispatchLogEntry): void {
  try {
    const existing = getPushDispatchHistory();
    const next = [entry, ...existing.filter((item) => item.id !== entry.id)].slice(0, 20);
    localStorage.setItem(PUSH_HISTORY_STORAGE, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('udaan_push_dispatched', { detail: entry }));
  } catch {
    window.dispatchEvent(new CustomEvent('udaan_push_dispatched', { detail: entry }));
  }
}

async function getReadyServiceWorker(timeoutMs = 1800): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing) {
      return existing;
    }
    const readyPromise = navigator.serviceWorker.ready;
    const timeoutPromise = new Promise<null>((resolve) => {
      window.setTimeout(() => resolve(null), timeoutMs);
    });
    return await Promise.race([readyPromise, timeoutPromise]);
  } catch {
    return null;
  }
}

export async function requestDevicePushPermission(): Promise<PushPermissionState> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') {
      setPushAlertsOptIn(true);
    }
    window.dispatchEvent(new CustomEvent('udaan_push_state_change', { detail: { permission: result } }));
    return result;
  } catch {
    return Notification.permission || 'default';
  }
}

async function showOsNotificationNow(
  payload: SimulatedPushPayload
): Promise<'service-worker' | 'window-notification' | 'in-app-fallback'> {
  if (typeof window === 'undefined') return 'in-app-fallback';

  const permission = getPushPermissionState();
  const optedIn = isPushAlertsOptedIn();
  if (permission !== 'granted' || !optedIn) {
    return 'in-app-fallback';
  }

  const tag = payload.tag || `udaan-status-${payload.applicationId}-${payload.stage}`;
  const targetUrl =
    payload.url ||
    (payload.applicationId ? `/?app=1&track=${encodeURIComponent(payload.applicationId)}` : '/?app=1');

  const swReg = await getReadyServiceWorker();
  if (swReg && typeof swReg.showNotification === 'function') {
    try {
      await swReg.showNotification(payload.title, {
        body: payload.body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag,
        requireInteraction: true,
        data: {
          url: targetUrl,
          applicationId: payload.applicationId,
          notificationId: payload.notificationId || '',
          stage: payload.stage,
        },
      });
      return 'service-worker';
    } catch {
      // fall through to window Notification fallback
    }
  }

  try {
    const n = new Notification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      tag,
    });
    n.onclick = () => {
      try {
        window.focus();
        window.dispatchEvent(
          new CustomEvent('udaan_push_clicked', {
            detail: {
              url: targetUrl,
              applicationId: payload.applicationId,
              notificationId: payload.notificationId,
              stage: payload.stage,
            },
          })
        );
      } catch {
        // ignore
      }
      n.close();
    };
    return 'window-notification';
  } catch {
    return 'in-app-fallback';
  }
}

export async function dispatchSimulatedDevicePush(
  payload: SimulatedPushPayload,
  options?: { delayMs?: number; force?: boolean; extraKeysToMark?: string[] }
): Promise<PushDispatchLogEntry | null> {
  if (typeof window === 'undefined') return null;

  const delayMs = Math.max(0, Math.min(30000, Number(options?.delayMs) || 0));
  const force = Boolean(options?.force);

  const keysToCheck = [payload.key, ...(options?.extraKeysToMark || [])].filter(Boolean);
  if (!force) {
    const dispatched = getDispatchedKeys();
    if (keysToCheck.some((k) => dispatched.has(k))) {
      return null;
    }
  }

  markKeyDispatched(keysToCheck);

  const tag = payload.tag || `udaan-status-${payload.applicationId}-${payload.stage}`;
  const targetUrl =
    payload.url ||
    (payload.applicationId ? `/?app=1&track=${encodeURIComponent(payload.applicationId)}` : '/?app=1');

  const swPayload = {
    ...payload,
    tag,
    url: targetUrl,
  };

  if (delayMs > 0) {
    const permission = getPushPermissionState();
    const optedIn = isPushAlertsOptedIn();
    if (permission === 'granted' && optedIn) {
      const swReg = await getReadyServiceWorker();
      const swController = swReg?.active || navigator.serviceWorker?.controller;
      if (swController) {
        try {
          swController.postMessage({
            type: 'UDAAN_SIMULATED_PUSH',
            delayMs,
            payload: swPayload,
          });
        } catch {
          // fallback timer below still delivers if SW message fails
        }
      }
    }

    return await new Promise<PushDispatchLogEntry>((resolve) => {
      window.setTimeout(async () => {
        const channel = await showOsNotificationNow(swPayload);
        const entry: PushDispatchLogEntry = {
          id: `PUSH-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`,
          key: payload.key,
          title: payload.title,
          body: payload.body,
          stage: payload.stage,
          applicationId: payload.applicationId,
          notificationId: payload.notificationId,
          dispatchedAt: new Date().toISOString(),
          deliveryChannel: channel,
          backgroundedAtDispatch: typeof document !== 'undefined' ? document.hidden : false,
        };
        recordPushDispatchHistory(entry);
        resolve(entry);
      }, delayMs);
    });
  }

  const channel = await showOsNotificationNow(swPayload);
  const entry: PushDispatchLogEntry = {
    id: `PUSH-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`,
    key: payload.key,
    title: payload.title,
    body: payload.body,
    stage: payload.stage,
    applicationId: payload.applicationId,
    notificationId: payload.notificationId,
    dispatchedAt: new Date().toISOString(),
    deliveryChannel: channel,
    backgroundedAtDispatch: typeof document !== 'undefined' ? document.hidden : false,
  };
  recordPushDispatchHistory(entry);
  return entry;
}

function doesRecordBelongToDeviceBorrower(
  params: { phone?: string; email?: string; applicationId?: string },
  activeClient: RegisteredClient | null,
  activeCustomerId: string
): boolean {
  const recPhone = (params.phone || '').replace(/\D/g, '').slice(-10);
  const recEmail = (params.email || '').trim().toLowerCase();
  const recAppId = (params.applicationId || '').trim().toLowerCase();

  if (activeCustomerId && recAppId && activeCustomerId.trim().toLowerCase() === recAppId) {
    return true;
  }

  if (activeClient) {
    const clientPhone = (activeClient.phone || '').replace(/\D/g, '').slice(-10);
    const clientEmail = (activeClient.email || '').trim().toLowerCase();
    if (
      (clientPhone.length === 10 && recPhone === clientPhone) ||
      (Boolean(clientEmail) && recEmail === clientEmail)
    ) {
      return true;
    }
  }

  return false;
}

export function evaluatePushForNotification(
  notif: ClientNotification,
  context: {
    activeClient: RegisteredClient | null;
    activeCustomerId: string;
    isAdminSession: boolean;
  },
  options?: { force?: boolean; delayMs?: number; isSimulation?: boolean }
): void {
  if (!isPushNotificationStage(notif.stage)) return;

  const belongsToDevice = doesRecordBelongToDeviceBorrower(
    {
      phone: notif.clientPhone,
      email: notif.clientEmail,
      applicationId: notif.applicationId,
    },
    context.activeClient,
    context.activeCustomerId
  );

  // Skip triggering borrower OS alerts on an Admin's own console unless this file belongs to the logged-in client on this browser.
  if (!belongsToDevice) {
    return;
  }

  const coalesceKey = `${notif.applicationId}:${notif.stage}`;
  const pendingTimer = STATUS_COALESCE_TIMERS.get(coalesceKey);
  if (pendingTimer !== undefined) {
    window.clearTimeout(pendingTimer);
    STATUS_COALESCE_TIMERS.delete(coalesceKey);
  }

  const titlePrefix =
    notif.stage === 'disbursed' ? 'Funds Disbursed' : 'Loan Approved';
  const payload: SimulatedPushPayload = {
    key: `notif:${notif.id}`,
    title: `${titlePrefix} · ${notif.title}`,
    body: notif.message,
    stage: notif.stage,
    applicationId: notif.applicationId,
    notificationId: notif.id,
    partnerName: notif.partnerName,
    url: `/?app=1&track=${encodeURIComponent(notif.applicationId)}`,
    tag: options?.isSimulation
      ? `udaan-sim-${notif.id}`
      : `udaan-status-${notif.applicationId}-${notif.stage}`,
  };

  void dispatchSimulatedDevicePush(payload, {
    delayMs: options?.delayMs,
    force: options?.force,
    extraKeysToMark: options?.isSimulation
      ? []
      : [`status:${notif.applicationId}:${notif.stage}`],
  });
}

export function queuePushForApplicationStatusChange(
  prevStatus: ApplicationStatus | undefined,
  app: LoanApplication,
  context: {
    activeClient: RegisteredClient | null;
    activeCustomerId: string;
    isAdminSession: boolean;
  }
): void {
  if (!isPushNotificationStage(app.status)) return;
  if (prevStatus === app.status) return;

  const belongsToDevice = doesRecordBelongToDeviceBorrower(
    {
      phone: app.customer.mobile,
      email: app.customer.email,
      applicationId: app.id,
    },
    context.activeClient,
    context.activeCustomerId
  );

  if (!belongsToDevice) {
    return;
  }

  const stage = app.status;
  const statusKey = `status:${app.id}:${stage}`;
  if (getDispatchedKeys().has(statusKey)) {
    return;
  }

  const coalesceKey = `${app.id}:${stage}`;
  if (STATUS_COALESCE_TIMERS.has(coalesceKey)) {
    return;
  }

  // Brief 350ms coalesce window so if a rich ClientNotification is dispatched right after updateApplication(),
  // that notification payload is used instead of the fallback summary.
  const timerId = window.setTimeout(() => {
    STATUS_COALESCE_TIMERS.delete(coalesceKey);
    const partner =
      app.assignedPartner === 'Unassigned' ? 'Udaan Finance' : app.assignedPartner;
    const sanctionedAmt =
      app.sanctionDetails?.sanctionedAmount || app.loanRequest.requestedAmount;
    const disbursedAmt = app.sanctionDetails?.disbursedAmount || sanctionedAmt;

    const payload: SimulatedPushPayload =
      stage === 'disbursed'
        ? {
            key: statusKey,
            title: `Funds Disbursed! ${formatINR(disbursedAmt)} Credited`,
            body: `${partner} released ${formatINR(disbursedAmt)} for file ${app.id}${
              app.sanctionDetails?.disbursementUtr
                ? ` (UTR: ${app.sanctionDetails.disbursementUtr})`
                : ''
            }. Tap to open My Loan Vault.`,
            stage: 'disbursed',
            applicationId: app.id,
            partnerName: partner,
            amountInr: disbursedAmt,
            url: `/?app=1&track=${encodeURIComponent(app.id)}`,
            tag: `udaan-status-${app.id}-disbursed`,
          }
        : {
            key: statusKey,
            title: `Loan Approved! ${formatINR(sanctionedAmt)} Sanctioned`,
            body: `Congratulations ${app.customer.fullName}! ${partner} approved your ${app.loanRequest.loanType} (${app.id}). Tap to download your Sanction Letter & RBI KFS.`,
            stage: 'approved',
            applicationId: app.id,
            partnerName: partner,
            amountInr: sanctionedAmt,
            url: `/?app=1&track=${encodeURIComponent(app.id)}`,
            tag: `udaan-status-${app.id}-approved`,
          };

    void dispatchSimulatedDevicePush(payload);
  }, 350);

  STATUS_COALESCE_TIMERS.set(coalesceKey, timerId);
}

export function dispatchEmiDueReminderPush(
  app: LoanApplication,
  meta: {
    nextEmiNumber: number;
    dueDateLabel: string;
    cycleKey: string;
    daysUntilDue: number;
    isDueSoon: boolean;
    isEMandateAlert: boolean;
  },
  options?: { force?: boolean }
): void {
  if (app.status !== 'disbursed' || !app.sanctionDetails) return;
  if (!options?.force && !meta.isDueSoon && !meta.isEMandateAlert) return;
  if (!options?.force && getPushPermissionState() !== 'granted') return;

  const emiAmt = app.sanctionDetails.monthlyEmi || 0;
  const isBounced = app.disbursalChecklist?.eMandateStatus === 'Bounced';
  const title = isBounced
    ? `Auto-Debit Bounced · Pay ${formatINR(emiAmt)} Now`
    : meta.daysUntilDue <= 0
    ? `EMI #${meta.nextEmiNumber} Due Today (${meta.dueDateLabel})`
    : `EMI #${meta.nextEmiNumber} Due in ${meta.daysUntilDue} Day${meta.daysUntilDue === 1 ? '' : 's'} (${meta.dueDateLabel})`;

  const body = isBounced
    ? `Your NPCI e-Mandate failed for ${app.id}. Pay ${formatINR(emiAmt)} via UPI now to protect your CIBIL score.`
    : `Keep ${formatINR(emiAmt)} ready in your bank account for ${app.id} auto-debit or pay early in My Loan Vault.`;

  void dispatchSimulatedDevicePush(
    {
      key: `emi-due:${app.id}:${meta.cycleKey}`,
      title,
      body,
      stage: 'disbursed',
      applicationId: app.id,
      partnerName: app.assignedPartner === 'Unassigned' ? 'Udaan Finance' : app.assignedPartner,
      amountInr: emiAmt,
      url: `/?app=1&track=${encodeURIComponent(app.id)}`,
      tag: `udaan-emi-due-${app.id}-${meta.cycleKey}`,
    },
    { force: options?.force }
  );
}
