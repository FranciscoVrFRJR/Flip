const CACHE_NAME = 'memorizei-games-v3';
const KARATECA_CACHE_NAME = 'memorizei-karateca-v1';
const KARATECA_PATH = '/imagens/karateca.webp';

const CORE_PAGES = [
  '/',
  '/index.html',
  '/arcade.html',
  '/manifest.webmanifest'
];
const STATIC_ASSETS = [
  '/imagens/memorizei.png',
  '/imagens/Designer.png',
  '/imagens/Android.png',
  '/imagens/qrcode-pix.png',
  '/imagens/qrcode-btc.png',
  '/imagens/qrcode-ln.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_NAME).then((cache) => cache.addAll([...CORE_PAGES, ...STATIC_ASSETS])),
      caches.open(KARATECA_CACHE_NAME).then((cache) =>
        cache.add(KARATECA_PATH).catch(() => {})
      )
    ])
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const VALID_CACHES = new Set([CACHE_NAME, KARATECA_CACHE_NAME]);
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => !VALID_CACHES.has(key)).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // Ignora requisições externas (EmulatorJS CDN, Google Fonts, Tailwind CDN, etc.)
  if (url.origin !== self.location.origin) return;

  // Não faz cache pesado de ROMs .zip para não lotar o armazenamento do dispositivo
  if (url.pathname.endsWith('.zip')) return;

  // Cache First com chave fixa (ignora ?ss=... e qualquer query string) para evitar duplicatas
  if (url.pathname.toLowerCase() === KARATECA_PATH.toLowerCase()) {
    event.respondWith((async () => {
      const cache = await caches.open(KARATECA_CACHE_NAME);
      const cached = await cache.match(KARATECA_PATH, { ignoreSearch: true });
      if (cached) return cached;

      const networkResponse = await fetch(new Request(KARATECA_PATH, { cache: 'no-store' }));
      if (networkResponse && networkResponse.ok) {
        await cache.put(KARATECA_PATH, networkResponse.clone());
      }
      return networkResponse;
    })());
    return;
  }

  const isHtmlOrManifest =
    event.request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('/sw.js') ||
    url.pathname.endsWith('.webmanifest');

  // Network First para páginas HTML, SW e manifest: evita que o navegador fique preso em código antigo
  if (isHtmlOrManifest) {
    event.respondWith(
      fetch(new Request(event.request, { cache: 'no-store' }))
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return networkResponse;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // Cache First com atualização em segundo plano para imagens e outros estáticos leves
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
