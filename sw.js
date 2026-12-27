// Red primero: siempre la última versión; si no hay conexión, la copia guardada.
// Con cada cambio en estos archivos hay que subir el número de CACHE.
const CACHE = 'lt-v9';
// portal/comun: el encabezado y los colores, que son los mismos en todo el portal.
const SHELL = ['./', 'index.html', 'pendientes.js', 'logo.svg', 'favicon.svg', 'manifest.json', 'icon-192.png',
  'portal/comun/estilo.css', 'portal/comun/comun.js',
  'portal/librerias/vis/vis.min.css', 'portal/librerias/vis/vis.min.js', 'portal/librerias/supabase/supabase.js'];
const ESPERA = 4000; // si la red no contesta en este tiempo y hay copia, se usa la copia
let lentaHasta = 0;   // y por un rato no se vuelve a esperar con cada archivo
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('lt-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

async function responder(pedido) {
  const c = await caches.open(CACHE);
  const copia = await c.match(pedido) || (pedido.mode === 'navigate' ? await c.match('index.html') : undefined);
  const red = fetch(pedido).then(r => { if (r.ok) c.put(pedido, r.clone()).catch(() => {}); return r; });
  if (!copia) return red;
  if (Date.now() < lentaHasta) { red.catch(() => {}); return copia; }
  let reloj;
  const espera = new Promise(r => { reloj = setTimeout(() => { lentaHasta = Date.now() + 30000; r(copia); }, ESPERA); });
  return Promise.race([red.catch(() => copia).finally(() => clearTimeout(reloj)), espera]);
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; // Supabase va directo a la red
  e.respondWith(responder(e.request));
});
