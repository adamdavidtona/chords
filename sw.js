// Keeps the app itself available offline. Songs come from Firestore's own offline cache.
const CACHE = 'halfstep-v28';
const SHELL = ['./', 'index.html', 'lib.js', 'chords.js', 'fb.js', 'config.js', 'manifest.json', 'icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// skip GitHub's 10-minute page cache so a new version shows on the next reload
const fresh = (u) => { const x = new URL(u.href); x.searchParams.set('_v', Date.now().toString(36)); return x.href; };
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const own = u.origin === location.origin;
  const lib = u.hostname === 'www.gstatic.com' || u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';
  if (!own && !lib) return; // Firestore and login traffic go straight to the network
  // network first, fall back to cache when offline
  e.respondWith(fetch(own ? fresh(u) : e.request, own ? { cache: 'no-store' } : undefined).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((ca) => ca.put(e.request, c)); } return r; }).catch(() => caches.match(e.request).then((m) => m || caches.match('index.html'))));
});
