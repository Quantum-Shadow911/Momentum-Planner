/* Momentum service worker — keeps the planner installable and current.
   Pages and app code use the network first, with cached files as an offline fallback.

   v2.24.0: cache cleanup and lookups are scoped to Momentum's own cache names
   (the `momentum-` prefix) so caches belonging to other applications on the
   same GitHub Pages origin are never touched. The precache list covers every
   essential app resource — HTML, CSS, all JS modules, fonts, brand artwork,
   icons and the manifest — so a fresh install works offline immediately. */
const CACHE = 'momentum-v2.24.2';
const PREFIX = 'momentum-';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './assets/brand.svg',
  './assets/fonts/inter-latin-wght-normal.woff2',
  './assets/fonts/inter-latin-ext-wght-normal.woff2',
  './assets/fonts/plus-jakarta-sans-latin-wght-normal.woff2',
  './assets/fonts/plus-jakarta-sans-latin-ext-wght-normal.woff2',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-192-maskable.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './js/icons.js',
  './js/utils.js',
  './js/cryptoutil.js',
  './js/auth.js',
  './js/storage.js',
  './js/attstore.js',
  './js/store.js',
  './js/priority.js',
  './js/planner.js',
  './js/ai.js',
  './js/timer.js',
  './js/music.js',
  './js/charts.js',
  './js/reminders.js',
  './js/nownext.js',
  './js/carryover.js',
  './js/timeline.js',
  './js/conflictfix.js',
  './js/ui.js',
  './js/assistant.js',
  './js/voice.js',
  './js/app.js',
  './js/views/dashboard.js',
  './js/views/classes.js',
  './js/views/activities.js',
  './js/views/exams.js',
  './js/views/tasks.js',
  './js/views/dates.js',
  './js/views/daily.js',
  './js/views/board.js',
  './js/views/monthly.js',
  './js/views/notes.js',
  './js/views/agenda.js',
  './js/views/analytics.js',
  './js/views/study.js',
  './js/views/practiceui.js',
  './js/views/settings.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(CORE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      /* Only remove obsolete Momentum caches — never another app's caches
         that happen to share this origin. */
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

/* Scoped lookups: only Momentum's own cache is ever searched. */
function fromCache(req) {
  return caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: req.mode === 'navigate' }));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;

  const isNavigation = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  if (isNavigation) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./', copy));
          return res;
        })
        .catch(() => fromCache('./').then((r) => r || fromCache('./index.html')))
    );
    return;
  }

  const isAppCode = req.destination === 'script' || req.destination === 'style'
    || /\.(?:js|css)$/.test(url.pathname);
  if (isAppCode) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => fromCache(req))
    );
    return;
  }

  e.respondWith(
    fromCache(req).then((cached) => {
      const refresh = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || refresh;
    })
  );
});
