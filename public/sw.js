// Relay 서비스워커 — 폰 푸시 표시와 클릭 처리만 한다. (오프라인 캐시 없음)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data?.json()?.data || {}; } catch { /* 형식이 달라도 알림은 띄운다 */ }
  const options = {
    body: d.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { projectId: d.projectId || '', messageId: d.messageId || '' },
  };
  // 같은 메시지 알림은 쌓지 않고 바꿔 끼운다 (열려 있는 창의 알림과도 합쳐진다)
  if (d.messageId) { options.tag = d.messageId; options.renotify = true; }
  event.waitUntil(self.registration.showNotification(d.title || 'Relay', options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { projectId, messageId } = event.notification.data || {};
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find((c) => new URL(c.url).pathname.startsWith('/app'));
    if (win) {
      await win.focus();
      if (projectId && messageId) win.postMessage({ type: 'relay-open-message', projectId, messageId });
      return;
    }
    const q = projectId && messageId ? `?${new URLSearchParams({ project: projectId, message: messageId })}` : '';
    await self.clients.openWindow(`/app${q}`);
  })());
});
