// Red primero: siempre la última versión; si no hay conexión, la copia guardada.
const CACHE = 'lt-v7';
// portal/comun: el encabezado y los colores, que son los mismos en todo el portal.
const SHELL = ['./', 'index.html', 'logo.svg', 'favicon.svg', 'manifest.json', 'icon-192.png',
  'portal/comun/estilo.css', 'portal/comun/comun.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('lt-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const cacheable = u.origin === location.origin || /cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/.test(u.host);
  if (!cacheable) return; // Supabase y Sheets siempre van directo a la red
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); } return r; })
    .catch(() => caches.open(CACHE).then(c => c.match(e.request).then(r => r || c.match('index.html')))));
});
