// Lo que hace andar el portal sin internet.
// IMPORTANTE: con cada cambio en el portal hay que subir el número de VERSION;
// así los equipos que ya lo tienen avisan que hay una versión nueva.
const VERSION = 48;
const PREFIJO = 'portal-';
const CACHE = PREFIJO + 'v' + VERSION;
// Lo que descarga «Quitar fondo» para las fotos (78 MB). Se conserva entre versiones del portal.
const MODELO = PREFIJO + 'modelo-1';
// Lo que descarga «Renombrar y convertir»: Word a PDF (78 MB) y PDF a Word (57 MB). También se conservan.
const APDF = PREFIJO + 'a-pdf-1';
const AWORD = PREFIJO + 'a-word-1';
// Lo que descarga «Editar PDF» para reconocer el texto de un escaneo (7 MB).
const TEXTO = PREFIJO + 'texto-1';
const DESCARGAS = [MODELO, APDF, AWORD, TEXTO];
const ARCHIVOS = [
  './',
  'manifest.webmanifest',
  'comun/estilo.css',
  'comun/comun.js',
  'comun/ingreso.js',
  'apps/catalogo.json',
  'compartir/',
  'apps/fondos/',
  'apps/fondos/fondos.css',
  'apps/fondos/fondos.js',
  'apps/fondos/recorte.js',
  'apps/fondos/recorte-trabajo.js',
  'apps/fondos/retoque.js',
  'apps/fondos/armado.js',
  'apps/fondos/toques-trabajo.js',
  'apps/pdf/',
  'apps/pdf/pdf.css',
  'apps/pdf/imagenes.js',
  'apps/pdf/textos.js',
  'apps/pdf/documento.js',
  'apps/pdf/pantalla.js',
  'apps/pdf/hoja.js',
  'apps/pdf/escaner.js',
  'apps/pdf/lectura.js',
  'apps/pdf/margenes.js',
  'apps/pdf/clave.js',
  'apps/pdf/clave-trabajo.js',
  'apps/pdf/escaner-trabajo.js',
  'apps/archivos/',
  'apps/archivos/archivos.css',
  'apps/archivos/pantalla.js',
  'apps/archivos/renombrar.js',
  'apps/archivos/convertir.js',
  'apps/archivos/word-a-pdf-trabajo.js',
  'apps/archivos/pdf-a-word-trabajo.js',
  'apps/cuba/',
  'apps/cuba/cuba.css',
  'apps/cuba/cuba.js',
  'apps/cuba/excel.js',
  'apps/cuba/nombres.js',
  'apps/cuba/fr.js',
  'apps/cuba/fichas.js',
  'apps/cuba/kh.js',
  'apps/cuba/ver.js',
  'apps/cuba/capacitadores.js',
  'apps/cuba/provincias.json',
  'apps/hospedajes/',
  'apps/hospedajes/hospedajes.css',
  'apps/hospedajes/diapositivas.js',
  'apps/hospedajes/pptx.js',
  'apps/hospedajes/comunes.js',
  'apps/hospedajes/numeros.js',
  'apps/hospedajes/fichas.js',
  'apps/hospedajes/imagen.js',
  'apps/hospedajes/hospedajes.js',
  'apps/hospedajes/excel-trabajo.js',
  'apps/hospedajes/plantilla.pptx',
  'librerias/xlsx/xlsx.full.min.js',
  'apps/condicion/',
  'apps/condicion/condicion.css',
  'apps/condicion/paquete.js',
  'apps/condicion/diapositiva.js',
  'apps/condicion/ajuste.js',
  'apps/condicion/almapa.js',
  'apps/condicion/pantalla.js',
  'apps/notas/',
  'apps/notas/editor.css',
  'apps/notas/notas.css',
  'apps/notas/datos.js',
  'apps/notas/lugares.js',
  'apps/notas/editor.js',
  'apps/notas/notas.js',
  'apps/explorador/',
  'librerias/exceljs/exceljs.min.js',
  'librerias/leaflet/leaflet.css',
  'librerias/leaflet/leaflet.js',
  'librerias/pdfjs/pdf.min.js',
  'librerias/pdfjs/pdf.worker.min.js',
  'librerias/pdflib/pdf-lib.min.js',
  'librerias/jszip/jszip.min.js',
  'librerias/qpdf/qpdf.js',
  'librerias/qpdf/qpdf.wasm',
  'librerias/supabase/supabase.js',
  'iconos/portal-192.png',
  'iconos/fondos.svg',
  'iconos/pdf.svg',
  'iconos/archivos.svg',
  'iconos/cuba.svg',
  'iconos/hospedajes.svg',
  'iconos/condicion.svg',
  'iconos/notas.svg',
  'iconos/explorador.svg',
  'iconos/linea.svg'
];

// Se saltea la copia temporal del navegador para no guardar archivos viejos.
const pedir = ruta => new Request(ruta, { cache: 'reload' });

async function completar() {
  const c = await caches.open(CACHE);
  const faltan = [];
  for (const ruta of ARCHIVOS) if (!(await c.match(ruta))) faltan.push(ruta);
  if (faltan.length) await c.addAll(faltan.map(pedir));
}

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS.map(pedir))));
});

// Solo borra versiones viejas del portal: en esta misma dirección hay otras apps con sus copias.
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIJO) && k !== CACHE && !DESCARGAS.includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', e => {
  if (e.data === 'actualizar') self.skipWaiting();
  // Si otra app o el navegador borró la copia, la vuelve a armar mientras haya internet.
  if (e.data === 'completar') e.waitUntil(completar().catch(() => {}));
});

// Con estos encabezados el navegador deja usar varios núcleos: las fotos salen bastante más rápido, y Word a PDF los necesita.
function conNucleos(r) {
  const h = new Headers(r.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}

async function responder(pedido, u) {
  let r;
  for (const nombre of [CACHE, ...DESCARGAS]) if ((r = await (await caches.open(nombre)).match(u.href))) break;
  r ||= await fetch(pedido);
  return r.ok && !r.redirected && /\/(apps\/(fondos|archivos)|librerias\/(recorte|oficina|apdf))\//.test(u.pathname) ? conNucleos(r) : r;
}

// Lo que se manda con «Compartir» desde otra app de Android llega como un envío a compartir/. Los archivos no salen
// del equipo: quedan guardados acá hasta que se elige la herramienta (los lee Portal.compartidos, en comun.js).
async function recibirCompartido(pedido) {
  const a = new URL('compartir/', self.registration.scope).href;
  try {
    const archivos = (await pedido.formData()).getAll('archivos').filter(f => f instanceof File);
    const db = await new Promise((si, no) => {
      const p = indexedDB.open('portal-compartido', 1);
      p.onupgradeneeded = () => p.result.createObjectStore('archivos');
      p.onsuccess = () => si(p.result); p.onerror = () => no(p.error);
    });
    await new Promise((si, no) => {
      const t = db.transaction('archivos', 'readwrite');
      t.objectStore('archivos').put(archivos, 'lista');
      t.oncomplete = si; t.onerror = t.onabort = () => no(t.error);
    });
    db.close();
    return Response.redirect(a, 303);
  } catch (e) { return Response.redirect(a + '#error', 303); }
}

self.addEventListener('fetch', e => {
  if (e.request.method === 'POST' && e.request.url === new URL('compartir/', self.registration.scope).href) return e.respondWith(recibirCompartido(e.request));
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (!u.href.startsWith(self.registration.scope)) return;
  u.search = ''; u.hash = '';
  u.pathname = u.pathname.replace(/index\.html$/, '');
  e.respondWith(responder(e.request, u));
});
