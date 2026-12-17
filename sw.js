const CACHE_NAME = 'artieksi-pwa-v3.9.22-r3';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/config.js',
  './js/tx_meta.js',
  './js/extensions.js',
  './js/currencies.js',
  './js/storage.js',
  './js/analytics.js',
  './js/sankey.js',
  './js/treemap.js',
  './js/finance_coach.js',
  './js/exports.js',
  './js/ui_helpers.js',
  './js/deep_search.js',
  './js/help_guide.js',
  './js/pin_lock.js',
  './js/app.js',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Supabase oturum ve API isteklerini doğrudan tarayıcıya bırak (önbellek müdahalesini önler)
  if (url.hostname.includes('supabase.co')) {
    return;
  }

  if (
    url.hostname.includes('er-api.com') ||
    url.hostname.includes('gold-api.com')
  ) {
    event.respondWith(
      fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return networkRes;
        })
        .catch(() => caches.match(req).then((c) => c || new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } })))
    );
    return;
  }

  // Aynı origin uygulama dosyaları için önce ağ (güncelleme tek yenilemede gelir), çevrimdışıyken önbellek
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return networkRes;
        })
        .catch(() =>
          caches.match(req, { ignoreSearch: true }).then((cached) =>
            cached || (req.mode === 'navigate' ? caches.match('./index.html') : new Response('', { status: 503, statusText: 'Offline' }))
          )
        )
    );
    return;
  }

  // Harici CDN kütüphaneleri için önbellek + arka planda güncelleme
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req).then((networkRes) => {
        if (networkRes && networkRes.status === 200) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return networkRes;
      }).catch(() => cached);
      return cached || fetchPromise.then((res) => res || new Response('', { status: 503, statusText: 'Offline' }));
    })
  );
});
