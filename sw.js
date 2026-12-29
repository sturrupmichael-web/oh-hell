// Offline support. This file sits in /oh-hell/, so the browser limits it to that folder
// and it never touches the other games on the domain. Cache storage is shared by the whole
// domain, so only caches starting with "ohhell_" are ever read or deleted.
//
// The deploy workflow replaces "dev" with the commit, which is what tells phones that
// there is a new version. Uploading by hand instead? Change it yourself each time.
const VERSION = 'dev';
const CACHE = `ohhell_${VERSION}`;
const FILES = [
  './',
  'css/style.css',
  'js/theme.js',
  'js/engine.js',
  'js/store.js',
  'js/app.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ohhell_') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The page asks for this only as it opens, never in the middle of a hand.
self.addEventListener('message', (e) => {
  if (e.data === 'update') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(
    caches
      .open(CACHE)
      .then((c) => c.match(key, { ignoreSearch: true }))
      .then((hit) => hit ?? fetch(e.request)),
  );
});
