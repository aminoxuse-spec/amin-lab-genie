/* عامل خدمة تطبيق الأساتذة: تخزين هيكل التطبيق فقط، وكل /api يبقى على الشبكة. */
const CACHE = 'amin-teacher-v5';
const SHELL = ['/mobile/index.html', '/mobile/mobile.css', '/mobile/mobile.js', '/mobile/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;

  // الصفحة (HTML) تُجلب من الشبكة أولاً كي يصل أي تعديل على الواجهة فوراً،
  // وبقية الأصول من الكاش أولاً مع تحديثها في الخلفية.
  const isPage = event.request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname === '/mobile/';

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request)
        .then((response) => {
          if (response.ok && url.origin === self.location.origin) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached || caches.match('/mobile/index.html'));
      return isPage ? network.catch(() => cached || caches.match('/mobile/index.html')) : cached || network;
    }),
  );
});
