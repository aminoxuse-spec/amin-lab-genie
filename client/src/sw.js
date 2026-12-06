/* Amin-Lab -Pro🔬 — Service Worker */
const CACHE = 'amin-lab-genie-v71';
const SHELL = [
  '/index.html',
  '/dashboard.html',
  '/style.css',
  '/app.js',
  '/i18n.js',
  '/manifest.json',
  '/assets/icons/icon-192.png',
  '/assets/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // بيانات الـ API دائماً من الشبكة (لا تخزين مؤقت لبيانات حساسة)
  if (url.pathname.startsWith('/api/')) return;

  // صفحات HTML: الشبكة أولاً حتى تظهر التحديثات فوراً، والكاش احتياطياً دون اتصال.
  const isNavigation =
    request.mode === 'navigate' || String(request.headers.get('accept') || '').includes('text/html');
  if (isNavigation) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match('/index.html'))),
    );
    return;
  }

  // ملفات JS/CSS: الشبكة أولاً (بتجاوز كاش HTTP) حتى يظهر تحديث الواجهة فوراً،
  // والكاش احتياطياً دون اتصال.
  if (/\.(?:js|css)$/.test(url.pathname)) {
    event.respondWith(
      fetch(new Request(request, { cache: 'no-store' }))
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || Response.error())),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached || caches.match('/index.html'));
      return cached || network;
    }),
  );
});
