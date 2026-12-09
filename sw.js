// Keeps the app itself available offline. Songs come from Firestore's own offline cache.
const CACHE = 'halfstep-v33';
const SHELL = ['./', 'index.html', 'lib.js', 'chords.js', 'diagrams.js', 'fb.js', 'config.js', 'manifest.json', 'icon-192.png'];
const LIBS = ['app', 'auth', 'firestore'].map((n) => 'https://www.gstatic.com/firebasejs/13.4.0/firebase-' + n + '.js');
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))).then(() => Promise.all(LIBS.map((u) => c.add(new Request(u, { mode: 'cors' })).catch(() => {}))))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// skip GitHub's 10-minute page cache so a new version shows on the next reload
const fresh = (u) => { const x = new URL(u.href); x.searchParams.set('_v', Date.now().toString(36)); return x.href; };
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const own = u.origin === location.origin;
  const lib = u.hostname === 'www.gstatic.com' || u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';
  if (!own && !lib) return; // Firestore and login traffic go straight to the network
  // network first, but if the network is out or too slow (weak church Wi-Fi), use the saved copy after 3 seconds
  const net = fetch(own ? fresh(u) : e.request, own ? { cache: 'no-store' } : undefined).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((ca) => ca.put(e.request, c)); } return r; });
  const saved = () => caches.match(e.request, { ignoreSearch: own }).then((m) => m || (e.request.mode === 'navigate' ? caches.match('index.html') : undefined));
  const slow = new Promise((ok) => setTimeout(ok, 3000)).then(saved);
  e.respondWith(Promise.race([net.catch(() => saved()), slow.then((m) => m || net)]).then((r) => r || net).catch(() => saved().then((m) => m || Response.error())));
});
