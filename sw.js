const CACHE_NAME = 'memorizei-games-v4';
const MEDIA_CACHE_NAME = 'memorizei-media-v1';
const KARATECA_CACHE_NAME = 'memorizei-karateca-v1';
const KARATECA_PATH = '/imagens/karateca.webp';
const MAX_MEDIA_ENTRIES = 60;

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

const HEAVY_ROM_EXTS = [
  '.zip', '.jsdos', '.wad', '.iwad', '.pwad',
  '.iso', '.cue', '.bin', '.chd', '.img', '.7z'
];

function isHeavyRomRequest(url) {
  const path = url.pathname.toLowerCase();
  if (path.includes('/roms/') || path.includes('/jsdos/')) return true;
  return HEAVY_ROM_EXTS.some((ext) => path.endsWith(ext));
}

async function trimCacheFIFO(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const excess = keys.length - maxEntries;
  for (let i = 0; i < excess; i++) {
    await cache.delete(keys[i]);
  }
}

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
  const VALID_CACHES = new Set([CACHE_NAME, MEDIA_CACHE_NAME, KARATECA_CACHE_NAME]);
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

  // Não faz cache pesado de ROMs / pacotes js-dos para não lotar o armazenamento do dispositivo
  if (isHeavyRomRequest(url)) {
    event.respondWith(fetch(event.request));
    return;
  }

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

  // Cache First com teto FIFO para imagens fora do núcleo; estáticos base ficam no CACHE_NAME
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;
      return fetch(event.request).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse;
        }
        const isImage = url.pathname.startsWith('/imagens/');
        const targetCache = isImage ? MEDIA_CACHE_NAME : CACHE_NAME;
        const responseToCache = networkResponse.clone();
        caches.open(targetCache).then(async (cache) => {
          await cache.put(event.request, responseToCache);
          if (isImage) {
            await trimCacheFIFO(MEDIA_CACHE_NAME, MAX_MEDIA_ENTRIES);
          }
        });
        return networkResponse;
      });
    })
  );
});