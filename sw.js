const CACHE_NAME = 'memorizei-games-v1';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/arcade.html',
  '/manifest.webmanifest',
  '/imagens/memorizei.png',
  '/imagens/Designer.png',
  '/imagens/Android.png',
  '/imagens/qrcode-pix.png',
  '/imagens/qrcode-btc.png',
  '/imagens/qrcode-ln.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS_TO_CACHE))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // Ignora requisições externas (EmulatorJS CDN, Google Fonts, Tailwind CDN, etc.)
  if (url.origin !== self.location.origin) return;

  // Não faz cache pesado de ROMs .zip para não lotar o armazenamento do dispositivo
  if (url.pathname.endsWith('.zip')) return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;
      return fetch(event.request).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse;
        }
        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseToCache);
        });
        return networkResponse;
      });
    })
  );
});
