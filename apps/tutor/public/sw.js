// Guarda apenas a casca do app. Dados de saúde e respostas da API nunca entram no cache.
const CACHE = 'casca-1';
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.add('/app/')).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith('/app')) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then((k) => k.put('/app/', c))); } return r; }).catch(() => caches.match('/app/')));
  } else if (u.pathname.startsWith('/app/assets/')) {
    e.respondWith(caches.match(e.request).then((h) => h || fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then((k) => k.put(e.request, c))); } return r; })));
  }
});
