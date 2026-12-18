'use strict';

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', event => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (error) {
    payload = {
      title: 'RainGuard',
      body: event.data ? event.data.text() : 'Ada pembaruan kondisi RainGuard.'
    };
  }

  const title = payload.title || 'RainGuard';
  const body = payload.body || 'Kondisi sensor RainGuard berubah.';
  const url = payload.url || '/';
  const severity = payload.severity || (/hujan|ditutup|perlindungan/i.test(body) ? 'red' : 'amber');

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    });
    const visibleClient = windows.find(client => client.visibilityState === 'visible');

    if (visibleClient) {
      visibleClient.postMessage({
        type: 'RAINGUARD_PUSH',
        title,
        body,
        severity
      });
      return;
    }

    await self.registration.showNotification(title, {
      body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: 'rainguard-' + severity,
      renotify: true,
      data: {url}
    });
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = event.notification.data && event.notification.data.url || '/';

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    });

    for (const client of windows) {
      if ('focus' in client) {
        await client.focus();
        if ('navigate' in client) await client.navigate(url);
        return;
      }
    }

    if (self.clients.openWindow) {
      await self.clients.openWindow(url);
    }
  })());
});
