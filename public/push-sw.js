/* Udaan Finance Service Worker Push & Background Notification Handler */
/* global self, clients */

const DEFAULT_ICON = '/pwa-192x192.png';
const DEFAULT_BADGE = '/pwa-192x192.png';

function buildNotificationOptions(payload) {
  const stage = payload && payload.stage === 'disbursed' ? 'disbursed' : 'approved';
  const appId = (payload && payload.applicationId) || '';
  const tag =
    (payload && payload.tag) ||
    (appId ? `udaan-status-${appId}-${stage}` : `udaan-push-${Date.now()}`);
  const targetUrl =
    (payload && payload.url) ||
    (appId ? `/?app=1&track=${encodeURIComponent(appId)}` : '/?app=1');

  return {
    body:
      (payload && payload.body) ||
      'Open Udaan Finance app to view your updated loan status and official PDFs.',
    icon: DEFAULT_ICON,
    badge: DEFAULT_BADGE,
    tag,
    renotify: true,
    requireInteraction: true,
    vibrate: [200, 100, 200],
    timestamp: Date.now(),
    data: {
      url: targetUrl,
      applicationId: appId,
      notificationId: (payload && payload.notificationId) || '',
      stage,
    },
    actions: [
      {
        action: 'open_vault',
        title: stage === 'disbursed' ? 'View Disbursal' : 'Open My Loan',
      },
      {
        action: 'dismiss',
        title: 'Dismiss',
      },
    ],
  };
}

function broadcastToClients(message) {
  return clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((windowClients) => {
      windowClients.forEach((client) => {
        try {
          client.postMessage(message);
        } catch {
          // ignore postMessage errors on closing windows
        }
      });
    })
    .catch(() => {});
}

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    if (event.data) {
      payload = event.data.json();
    }
  } catch {
    try {
      payload = { body: event.data ? event.data.text() : '' };
    } catch {
      payload = {};
    }
  }

  const title =
    (payload && payload.title) || 'Udaan Finance · Loan Status Update';
  const options = buildNotificationOptions(payload);

  event.waitUntil(
    self.registration
      .showNotification(title, options)
      .then(() =>
        broadcastToClients({
          type: 'UDAAN_PUSH_DELIVERED',
          payload: options.data,
        })
      )
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'UDAAN_SIMULATED_PUSH') return;

  const payload = data.payload || {};
  const delayMs = Math.max(0, Math.min(30000, Number(data.delayMs) || 0));
  const title = payload.title || 'Udaan Finance · Loan Update';
  const options = buildNotificationOptions(payload);

  const triggerShow = () =>
    self.registration
      .showNotification(title, options)
      .then(() =>
        broadcastToClients({
          type: 'UDAAN_PUSH_DELIVERED',
          payload: options.data,
        })
      )
      .catch(() => {});

  if (typeof event.waitUntil === 'function') {
    event.waitUntil(
      delayMs > 0
        ? new Promise((resolve) => {
            setTimeout(() => {
              triggerShow().finally(resolve);
            }, delayMs);
          })
        : triggerShow()
    );
  } else if (delayMs > 0) {
    setTimeout(() => {
      void triggerShow();
    }, delayMs);
  } else {
    void triggerShow();
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const data = event.notification.data || {};
  const targetUrl = data.url || '/?app=1';

  event.waitUntil(
    clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if ('focus' in client) {
            try {
              client.postMessage({
                type: 'UDAAN_PUSH_CLICKED',
                payload: data,
              });
            } catch {
              // ignore
            }
            return client.focus();
          }
        }
        if (clients.openWindow) {
          return clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
