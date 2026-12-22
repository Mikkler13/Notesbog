// Gør appen brugbar offline. Nyeste version hentes, når der er net; ellers bruges kopien.
const CACHE = 'notesbog-1';
const FILES = [
  './', 'app.css', 'manifest.webmanifest',
  'js/app.js', 'js/store.js', 'js/mentions.js', 'js/dates.js',
  'icons/icon-192.png', 'icons/apple-touch-icon.png',
];
const WAIT_MS = 2500;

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

  const fresh = fetch(e.request.url, { cache: 'no-cache' }).then(async res => {
    if (res.ok) await (await caches.open(CACHE)).put(key, res.clone());
    return res;
  });
  e.waitUntil(fresh.catch(() => {}));

  e.respondWith((async () => {
    const cached = await caches.match(key);
    if (!cached) return fresh;
    const timeout = new Promise(r => setTimeout(() => r(cached), WAIT_MS));
    return Promise.race([fresh.then(r => (r.ok ? r : cached), () => cached), timeout]);
  })());
});
