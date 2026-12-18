// Service worker: app shell is precached for offline use; online loads always get fresh files.
const VERSION = 'familiar-secreto-v11';
const APP_SHELL = [
  './',
  './index.html',
  './reveal.html',
  './manifest.webmanifest',
  './css/styles.css',
  './css/reveal.css',
  './js/app.js',
  './js/reveal.js',
  './js/store.js',
  './js/auth.js',
  './js/draw.js',
  './js/codec.js',
  './js/phone.js',
  './js/messages.js',
  './js/effects.js',
  './js/presentation.js',
  './js/config.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const isFont = url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com');
  if (url.origin !== self.location.origin && !isFont) return;

  // App files: network first (never mixes old and new versions), cache as offline fallback.
  // Fonts: cache first, they never change.
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      if (isFont) {
        const cached = await cache.match(request);
        if (cached) return cached;
      }
      try {
        const response = await fetch(request, isFont ? {} : { cache: 'no-cache' });
        if (response.ok || response.type === 'opaque') cache.put(request, response.clone());
        return response;
      } catch {
        const cached = await cache.match(request, { ignoreSearch: true });
        return cached ?? Response.error();
      }
    }),
  );
});
