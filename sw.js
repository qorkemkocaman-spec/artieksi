const APP_CACHE = 'artieksi-pwa-v3.9.24-r1';
const CDN_CACHE = 'artieksi-cdn-v1';
const API_CACHE = 'artieksi-api-v1';
const KEEP_CACHES = new Set([APP_CACHE, CDN_CACHE, API_CACHE]);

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

const CDN_ASSETS = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/dist/umd/supabase.js',
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.3/dist/chart.umd.min.js',
  'https://cdn.jsdelivr.net/npm/pdfmake@0.2.10/build/pdfmake.min.js',
  'https://cdn.jsdelivr.net/npm/pdfmake@0.2.10/build/vfs_fonts.js'
];

function isHostMatch(hostname, suffix) {
  const h = String(hostname || '').toLowerCase();
  const s = String(suffix || '').toLowerCase();
  return h === s || h.endsWith('.' + s);
}

function hasValidContentType(req, res) {
  if (!res) return false;
  const ct = String(res.headers.get('content-type') || '').toLowerCase();
  if (!ct) return true;
  const url = new URL(req.url);
  if (url.pathname.endsWith('.js')) return ct.includes('javascript') || ct.includes('ecmascript');
  if (url.pathname.endsWith('.css')) return ct.includes('text/css');
  if (url.pathname.endsWith('.json') || isHostMatch(url.hostname, 'er-api.com') || isHostMatch(url.hostname, 'gold-api.com')) {
    return ct.includes('json');
  }
  return true;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(APP_CACHE).then((cache) =>
        Promise.all(APP_SHELL.map((u) => fetch(new Request(u, { cache: 'reload' })).then((res) => {
          if (!res.ok) throw new Error('Precache failed: ' + u);
          return cache.put(u, res);
        })))
      ),
      caches.open(CDN_CACHE).then((cache) =>
        Promise.allSettled(CDN_ASSETS.map((u) =>
          cache.match(u).then((existing) => existing || fetch(u, { mode: 'cors' }).then((res) => {
            if (res && res.status === 200) return cache.put(u, res);
          }))
        ))
      )
    ]).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => !KEEP_CACHES.has(k)).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Supabase oturum ve API isteklerini doğrudan tarayıcıya bırak (önbellek müdahalesini önler)
  if (isHostMatch(url.hostname, 'supabase.co')) return;

  // OAuth / şifre sıfırlama callback URL'lerini asla önbelleğe alma
  if (
    url.search.includes('code=') ||
    url.search.includes('type=recovery') ||
    url.hash.includes('access_token') ||
    url.hash.includes('type=recovery')
  ) {
    return;
  }

  // Kur ve emtia API istekleri -> ayrı API_CACHE
  if (isHostMatch(url.hostname, 'er-api.com') || isHostMatch(url.hostname, 'gold-api.com')) {
    event.respondWith(
      fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.status === 200 && hasValidContentType(req, networkRes)) {
            const clone = networkRes.clone();
            event.waitUntil(caches.open(API_CACHE).then((cache) => cache.put(req, clone)).catch(() => {}));
          }
          return networkRes;
        })
        .catch(() => caches.open(API_CACHE).then((cache) => cache.match(req)).then((c) => c || new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } })))
    );
    return;
  }

  // Aynı origin uygulama dosyaları için önce ağ (güncelleme tek yenilemede gelir), çevrimdışıyken önbellek
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.status === 200 && hasValidContentType(req, networkRes)) {
            const clone = networkRes.clone();
            event.waitUntil(caches.open(APP_CACHE).then((cache) => cache.put(req, clone)).catch(() => {}));
          }
          return networkRes;
        })
        .catch(() =>
          caches.open(APP_CACHE).then((cache) =>
            cache.match(req, { ignoreSearch: true }).then((cached) =>
              cached || (req.mode === 'navigate' ? cache.match('./index.html') : new Response('', { status: 503, statusText: 'Offline' }))
            )
          )
        )
    );
    return;
  }

  // Harici CDN kütüphaneleri için ayrı CDN_CACHE (uygulama güncellemelerinde silinmez)
  if (isHostMatch(url.hostname, 'cdn.jsdelivr.net')) {
    event.respondWith(
      caches.open(CDN_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((networkRes) => {
            if (networkRes && networkRes.status === 200 && hasValidContentType(req, networkRes)) {
              const clone = networkRes.clone();
              event.waitUntil(cache.put(req, clone).catch(() => {}));
            }
            return networkRes;
          }).catch(() => new Response('', { status: 503, statusText: 'Offline' }));
        })
      )
    );
  }
});
