// Lo que comparten las dos partes de «Renombrar y convertir»: avisos, preguntas, carpetas y guardado.
const $ = id => document.getElementById(id);
const { crear } = Portal;
const ANDROID = /Android/i.test(navigator.userAgent);
const HAY_CARPETAS = 'showDirectoryPicker' in window;
const cuantos = (n, uno = 'archivo', varios = 'archivos') => n.toLocaleString('es-AR') + ' ' + (n === 1 ? uno : varios);
let trabajando = false;

/* ---------- avisos y preguntas ---------- */
let relojAviso;
function avisar(texto, fijo = false) {
  clearTimeout(relojAviso);
  $('aviso').textContent = texto; $('aviso').hidden = !texto;
  if (!fijo) relojAviso = setTimeout(() => { $('aviso').hidden = true; }, 4000 + texto.length * 45);
}
$('aviso').onclick = () => { if (!trabajando) $('aviso').hidden = true; };

function preguntar({ titulo, texto, si, no = 'Cancelar' }) {
  const d = $('pregunta'), [bn, bs] = d.querySelectorAll('button');
  d.querySelector('h2').textContent = titulo; d.querySelector('p').textContent = texto;
  bs.textContent = si; bn.textContent = no;
  d.returnValue = 'no'; d.showModal(); bs.focus();
  return new Promise(ok => d.addEventListener('close', () => ok(d.returnValue === 'si'), { once: true }));
}

// Una tarea larga por vez. Lo que devuelve la función se muestra como aviso.
async function tarea(cartel, fn) {
  if (trabajando) return;
  trabajando = true;
  document.body.style.cursor = 'progress';
  avisar(cartel, true);
  try { avisar(await fn() || ''); }
  catch (e) { console.error(e); avisar(e.message || 'Algo falló. Probá de nuevo.'); }
  finally { trabajando = false; document.body.style.cursor = ''; }
}
addEventListener('beforeunload', e => { if (trabajando) e.preventDefault(); });

/* ---------- nombres ---------- */
// Lo que va después del último punto cuenta como terminación solo si parece una: «Plano 1.Revisión final» no la tiene.
function partir(nombre) {
  const m = /^(.+)(\.[A-Za-z0-9]{1,8})$/.exec(nombre);
  return m ? { base: m[1], ext: m[2] } : { base: nombre, ext: '' };
}
const tipoDe = nombre => partir(nombre).ext.slice(1).toLowerCase();
// Windows no distingue mayúsculas: «Foto» y «foto» son el mismo archivo.
const igualar = nombre => nombre.normalize('NFC').toLowerCase();
const porNombre = (a, b) => (a.ruta + a.nombre).localeCompare(b.ruta + b.nombre, 'es', { numeric: true });

/* ---------- carpetas ---------- */
const SOBRA = /^(~\$|\.)|^(desktop\.ini|thumbs\.db)$/i; // temporales de Office y archivos ocultos
const TOPE = 20000;

async function elegirCarpeta(desde) {
  try { return await showDirectoryPicker({ mode: 'readwrite', ...(desde && { startIn: desde }) }); }
  catch (e) {
    if (e.name === 'AbortError') return null;
    throw new Error('El navegador no dejó abrir esa carpeta. Probá con otra: las del sistema están protegidas.');
  }
}
async function conPermiso(dir) {
  const modo = { mode: 'readwrite' };
  return await dir.queryPermission(modo) === 'granted' || await dir.requestPermission(modo) === 'granted';
}
// Devuelve los archivos y, por carpeta, todos los nombres que ya están usados.
async function recorrer(dir, conSub, ruta = '', r = { archivos: [], usados: new Map(), cortado: false, sinLeer: [] }) {
  const usados = new Set();
  r.usados.set(ruta, usados);
  const adentro = [];
  try {
    for await (const h of dir.values()) {
      usados.add(igualar(h.name));
      if (h.kind === 'directory') { if (conSub && !h.name.startsWith('.')) adentro.push(h); continue; }
      if (SOBRA.test(h.name)) continue;
      if (r.archivos.length >= TOPE) { r.cortado = true; return r; }
      r.archivos.push({ dir, nombre: h.name, ruta });
      if (r.archivos.length % 500 === 0) avisar('Buscando… ' + cuantos(r.archivos.length), true);
    }
  } catch (e) { r.sinLeer.push(ruta || dir.name); return r; }
  for (const h of adentro) { await recorrer(h, true, ruta + h.name + '/', r); if (r.cortado) break; }
  return r;
}
const notaDe = r => (r.cortado ? ' Son demasiados: se muestran los primeros ' + TOPE.toLocaleString('es-AR') + '.' : '')
  + (r.sinLeer.length ? ' No se pudo leer: ' + r.sinLeer.join(', ') + '.' : '');

async function existe(dir, nombre) {
  try { await dir.getFileHandle(nombre); return true; }
  catch (e) { return e.name !== 'NotFoundError'; } // si no se sabe, mejor suponer que está
}
async function escribir(dir, nombre, blob) {
  const h = await dir.getFileHandle(nombre, { create: true });
  try {
    const w = await h.createWritable(); await w.write(blob); await w.close();
    if ((await h.getFile()).size !== blob.size) throw new Error('la copia quedó incompleta');
  } catch (e) { await dir.removeEntry(nombre).catch(() => {}); throw e; }
}
async function nombreLibre(dir, nombre) {
  const { base, ext } = partir(nombre);
  let n = nombre;
  for (let i = 1; await existe(dir, n); i++) n = base + ' (' + i + ')' + ext;
  return n;
}

/* ---------- guardar y compartir ---------- */
function descargar(blob, nombre) {
  const a = crear('a', { href: URL.createObjectURL(blob), download: nombre });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
// archivos: [{ nombre, blob }]. Devuelve dónde quedaron, o null si se canceló.
async function guardarVarios(archivos, nombreZip) {
  if (archivos.length === 1) {
    const { nombre, blob } = archivos[0];
    if (window.showSaveFilePicker && !ANDROID) {
      try {
        const h = await showSaveFilePicker({ suggestedName: nombre });
        const w = await h.createWritable(); await w.write(blob); await w.close();
        return 'Guardado: «' + h.name + '».';
      } catch (e) { if (e.name === 'AbortError') return null; }
    }
    descargar(blob, nombre);
    return '«' + nombre + '» quedó en Descargas.';
  }
  if (HAY_CARPETAS) {
    let dir;
    try { dir = await showDirectoryPicker({ mode: 'readwrite' }); } catch (e) { if (e.name === 'AbortError') return null; }
    if (dir) {
      for (const a of archivos) await escribir(dir, await nombreLibre(dir, a.nombre), a.blob);
      return cuantos(archivos.length) + ' en la carpeta «' + dir.name + '».';
    }
  }
  const z = new JSZip(), usados = new Set();
  for (const a of archivos) {
    const { base, ext } = partir(a.nombre);
    let n = a.nombre; for (let i = 1; usados.has(igualar(n)); i++) n = base + ' (' + i + ')' + ext;
    usados.add(igualar(n)); z.file(n, a.blob);
  }
  descargar(await z.generateAsync({ type: 'blob' }), nombreZip + '.zip');
  return cuantos(archivos.length) + ' juntos en «' + nombreZip + '.zip», en Descargas.';
}
const comoArchivos = lista => lista.map(a => new File([a.blob], a.nombre, { type: a.blob.type }));
function sePuedeCompartir(lista) {
  try { return lista.length > 0 && !!navigator.canShare?.({ files: comoArchivos(lista) }); } catch (e) { return false; }
}
async function compartir(lista) {
  try { await navigator.share({ files: comoArchivos(lista) }); return ''; }
  catch (e) {
    if (e.name === 'AbortError') return '';
    throw new Error('No se pudieron compartir. Guardalos y compartilos desde Descargas.');
  }
}

/* ---------- pestañas y arrastrar ---------- */
const tabs = [...document.querySelectorAll('[data-t]')];
let tabActual = 'renombrar';
const alSoltar = {}; // cada parte pone acá qué hacer con lo que se arrastra
function verTab(t) {
  tabActual = t;
  if (!trabajando) avisar('');
  tabs.forEach(b => { b.setAttribute('aria-selected', b.dataset.t === t); $('t-' + b.dataset.t).hidden = b.dataset.t !== t; });
  scrollTo(0, 0);
}
tabs.forEach((b, i) => {
  b.onclick = () => verTab(b.dataset.t);
  b.onkeydown = e => { if (/^Arrow(Left|Right)$/.test(e.key)) { const x = tabs[1 - i]; x.focus(); x.click(); } };
});
const traeArchivos = e => 'entro' in document.documentElement.dataset && e.dataTransfer?.types.includes('Files');
let arrastres = 0;
addEventListener('dragenter', e => { if (traeArchivos(e)) { arrastres++; $('app').classList.add('sobre'); } });
addEventListener('dragleave', e => { if (traeArchivos(e) && --arrastres <= 0) { arrastres = 0; $('app').classList.remove('sobre'); } });
addEventListener('dragover', e => { if (traeArchivos(e)) e.preventDefault(); });
addEventListener('drop', async e => {
  if (!traeArchivos(e)) return;
  e.preventDefault(); arrastres = 0; $('app').classList.remove('sobre');
  const archivos = [...e.dataTransfer.files];
  const pedidos = [...e.dataTransfer.items].filter(i => i.kind === 'file').map(i => i.getAsFileSystemHandle?.());
  const manijas = (await Promise.all(pedidos)).filter(Boolean);
  if (!trabajando) alSoltar[tabActual](archivos, manijas);
});

function marcar(boton, grupo) {
  grupo.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === boton));
}
