// 通知だけを扱う。画面は毎回取り直し、古い状態を見せない。
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const { number } = event.data?.json() ?? {};
  event.waitUntil(self.registration.showNotification('承認待ちがあります', { body: `PR ${number} のCIが成功しました。`, tag: `pr-${number}`, data: { number }, icon: 'icon-192.png' }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { number } = event.notification.data;
  event.waitUntil((async () => {
    const [client] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (client) { client.postMessage({ pr: number }); return client.focus(); }
    return self.clients.openWindow(`./?pr=${number}`);
  })());
});
