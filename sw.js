// Gør appen brugbar offline. Hver version hentes og gemmes samlet, så filer fra to versioner
// aldrig blandes. VERSION sættes af "npm run stamp"; en test fejler, hvis den er glemt.
const VERSION = '7fa36a3094';
const CACHE = `notesbog-${VERSION}`;
const FILES = [
  './', 'app.css', 'manifest.webmanifest',
  'js/app.js', 'js/backup.js', 'js/categories.js', 'js/dates.js', 'js/factsheet.js', 'js/mentions.js',
  'js/relations.js', 'js/search.js', 'js/speech.js', 'js/store.js', 'js/ui.js',
  'icons/icon-192.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys
      .filter(k => k.startsWith('notesbog-') && k !== CACHE)
      .map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(key)).then(hit => hit ?? fetch(e.request)));
});
