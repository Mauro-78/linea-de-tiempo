
// Hospedajes: arma un PPT por provincia con dos diapositivas por vivienda.
const SECTIONS = [
  { key: 'sat', label: 'Imagen satelital', hint: 'Normalmente 1 imagen' },
  { key: 'plano', label: 'Plano de la vivienda', hint: 'Una o varias (también PDF)' },
  { key: 'ext', label: 'Fotos de la vivienda exteriormente', hint: 'Van primero en el recuadro “Exterior y Ambientes”' },
  { key: 'amb', label: 'Fotos de los ambientes', hint: 'Siguen a las del exterior en el mismo recuadro' },
  { key: 'eq', label: 'Fotos de los equipos y muebles', hint: 'Recuadro “Fotos de Equipos y Muebles”' }
];
const FIELDS = [
  ['whq', 'WHQ / N° Local (identifica la vivienda)'], ['provincia', 'Provincia'], ['zona', 'Zona'],
  ['direccion', 'Dirección'], ['coordenadas', 'Coordenadas'], ['satCaption', 'Texto bajo la imagen satelital'],
  ['estadoOcup', 'Ocupado / Desocupado'], ['ocupantes', 'Ocupantes'], ['asignacion', 'Asignación'],
  ['capacitadores', 'Capacitadores'], ['circuito', 'Circuito'], ['congregacion', 'Congregación o Salón del Reino'],
  ['m2', 'Metros cuadrados'], ['ambientes', 'Cantidad de ambientes'], ['estadoGeneral', 'Estado general (1 al 4)'],
  ['distribucion', 'Distribución', 'area'], ['observaciones', 'Observaciones', 'area'],
  ['equipos', 'Listado de equipos y muebles (uno por renglón)', 'area'],
  ['planoCaption', 'Texto bajo el plano'], ['extCaption', 'Texto bajo exterior y ambientes'], ['eqCaption', 'Texto bajo fotos de equipos']
];
const MAX_PX = 1600, JPEG_Q = 0.85;

// dirty: hay cambios que todavía no están en un PPT guardado
const state = { provincia: '', viviendas: [], sel: -1, dirty: false };
const ICONS = {};
const plantilla = fetch('plantilla.pptx').then(r => { if (!r.ok) throw new Error('No se pudo cargar la plantilla. Conectate a internet y volvé a abrir la app.'); return r.arrayBuffer(); });
let pendingSection = null;

const $ = s => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
function toast(msg, ms = 3500) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms); }
function busy(on, msg) { if (msg) $('#busyMsg').textContent = msg; const d = $('#busy'); if (on && !d.open) d.showModal(); if (!on && d.open) d.close(); }
// Los cuadros se muestran de a uno: si llega otro, espera su turno.
let turno = Promise.resolve();
const preguntar = (titulo, texto, si) => turno = turno.then(() => cuadro(titulo, texto, si, true));
const informar = (titulo, texto) => turno = turno.then(() => cuadro(titulo, texto, 'Entendido', false));
function cuadro(titulo, texto, si, conCancelar) {
  const d = $('#pregunta');
  d.querySelector('[value=no]').hidden = !conCancelar;
  d.querySelector('h2').textContent = titulo; d.querySelector('p').textContent = texto; d.querySelector('[value=si]').textContent = si;
  d.returnValue = ''; d.showModal();
  return new Promise(ok => d.addEventListener('close', () => ok(d.returnValue === 'si'), { once: true }));
}

// ---------- borrador: lo que se está armando queda guardado en este equipo ----------
// Las fotos van aparte de los datos, para no volver a escribirlas con cada letra que se cambia.
let base = null, relojBorrador = null, sinBorrador = false;
function abrirBase() {
  return base ||= new Promise((ok, mal) => {
    const r = indexedDB.open('portal-hospedajes', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('datos'); r.result.createObjectStore('fotos'); };
    // Al cerrar sesión el portal borra la base: esta pestaña deja de guardar.
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); sinBorrador = true; }; ok(r.result); };
    r.onerror = () => mal(r.error);
  });
}
const esperar = r => new Promise((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
async function guardarBorrador() {
  clearTimeout(relojBorrador); relojBorrador = null;
  if (sinBorrador) return;
  try {
    const t = (await abrirBase()).transaction(['datos', 'fotos'], 'readwrite'), fotos = t.objectStore('fotos');
    const listo = new Promise((ok, mal) => { t.oncomplete = ok; t.onabort = t.onerror = () => mal(t.error); });
    listo.catch(() => {});
    const hay = new Set(await esperar(fotos.getAllKeys()));
    const viviendas = state.viviendas.map(v => ({ ...v, photos: Object.fromEntries(Object.entries(v.photos).map(([k, l]) => [k, l.map(({ dataUrl, ...p }) => {
      if (!hay.delete(p.id)) fotos.put(dataUrl, p.id);
      return p;
    })])) }));
    for (const id of hay) fotos.delete(id);
    t.objectStore('datos').put({ provincia: state.provincia, viviendas, sel: state.sel, dirty: state.dirty }, 'actual');
    await listo;
  } catch (e) {
    if (sinBorrador) return;
    console.error(e); sinBorrador = true;
    toast('Este equipo no tiene lugar para guardar el trabajo solo. Descargá el PPT antes de salir para no perder nada.', 9000);
  }
}
async function leerBorrador() {
  try {
    const t = (await abrirBase()).transaction(['datos', 'fotos']), fotos = t.objectStore('fotos');
    const [d, ids, urls] = await Promise.all([esperar(t.objectStore('datos').get('actual')), esperar(fotos.getAllKeys()), esperar(fotos.getAll())]);
    if (!d || state.viviendas.length) return;
    const url = new Map(ids.map((id, i) => [id, urls[i]]));
    for (const v of d.viviendas) for (const k in v.photos) v.photos[k] = v.photos[k].filter(p => url.has(p.id)).map(p => ({ ...p, dataUrl: url.get(p.id) }));
    Object.assign(state, d);
  } catch (e) { console.warn('No se pudo leer el borrador', e); }
}
function agendarBorrador() { clearTimeout(relojBorrador); relojBorrador = setTimeout(guardarBorrador, 800); }
let relojFicha = null;
function markDirty() {
  state.dirty = true; agendarBorrador();
  clearTimeout(relojFicha); relojFicha = setTimeout(anotarActual, 1500);
}
// Lo que se cambia en la vivienda pasa también al Mapa de Cuba.
function anotarActual() { clearTimeout(relojFicha); relojFicha = null; const v = cur(); if (v) Fichas.anotar(v); }
document.addEventListener('visibilitychange', () => { if (document.hidden && relojBorrador) guardarBorrador(); if (document.hidden && relojFicha) anotarActual(); });

// ---------- prolijidad de los textos ----------
const SMALL = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', 'a', 'con', 'por', 'o']);
function smartCase(s) {
  if (!s) return s;
  const letters = s.replace(/[^A-Za-zÁÉÍÓÚÑÜáéíóúñü]/g, '');
  if (letters.length < 3 || letters !== letters.toUpperCase()) return s; // solo corrige lo que está todo en mayúsculas
  return s.toLowerCase().split(/(\s+)/).map((w, i) => {
    if (/^\s+$/.test(w) || (i > 0 && SMALL.has(w))) return w;
    if (/^[a-z]{1,3}-\d/.test(w) || /^(lr|vc|cf|whq|s\/n)/.test(w) && /\d/.test(w)) return w.toUpperCase();
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join('');
}
function sentenceCase(s) {
  if (!s) return s;
  const letters = s.replace(/[^A-Za-zÁÉÍÓÚÑÜáéíóúñü]/g, '');
  if (letters.length < 3 || letters !== letters.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^\s*|[.!?]\s+)([a-záéíóúñü])/g, (m, a, b) => a + b.toUpperCase());
}
const trimDot = s => String(s ?? '').replace(/\s+/g, ' ').trim().replace(/\.+$/, '').trim();
const isCheck = s => /^[\s√✓✔xX-]*$/.test(String(s ?? ''));
function normM2(s) {
  s = String(s ?? '').trim(); if (!s) return '';
  const m = s.match(/([\d.,]+)/); return m ? m[1] + ' m²' : s;
}
function normCoord(s) { return String(s ?? '').trim().replace(/\s*,\s*/, ', '); }
function cleanPhotoName(n) {
  let s = n.replace(/\.[a-z0-9]+$/i, '').replace(/#U00f1/gi, 'ñ');
  if (/^(img|dsc|pxl|whatsapp|captura|screenshot|\d{6,}|image)/i.test(s.replace(/^\d+(\.\d+)?\s*-\s*/, ''))) return '';
  s = s.replace(/^\d+(\.\d+)?\s*-\s*/, '').replace(/\(\d+\)/g, '').replace(/usar esta/ig, '').replace(/\.+$/, '').replace(/\s+/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}
const ACCENTS = { fogon: 'fogón', multiproposito: 'multipropósito', arrozera: 'arrocera', automatica: 'automática', automatico: 'automático',
  electrica: 'eléctrica', electrico: 'eléctrico', electricos: 'eléctricos', telefono: 'teléfono', colchon: 'colchón', axeso: 'acceso', balcon: 'balcón',
  labado: 'lavado', area: 'área', jardin: 'jardín', provicional: 'provisional', comedor: 'comedor', lampara: 'lámpara', television: 'televisión', televisor: 'televisor' };
function fixAccents(s) { return s.replace(/[A-Za-zñÑ]+/g, w => { const r = ACCENTS[w.toLowerCase()]; if (!r) return w; return w[0] === w[0].toUpperCase() ? r.charAt(0).toUpperCase() + r.slice(1) : r; }); }
function namesFrom(list) { const out = []; const seen = new Set(); for (const p of list) { const c = cleanPhotoName(p.name); if (c && !seen.has(c.toLowerCase())) { seen.add(c.toLowerCase()); out.push(fixAccents(c)); } } return out; }

// ---------- Excel ----------
const COLS = [
  ['whq', /whq|n.?\s*local/i], ['provincia', /provincia/i], ['zona', /^zona/i], ['direccion', /direcci/i],
  ['coordenadas', /coordenad/i], ['estadoOcup', /ocupado/i], ['ocupan', /quienes|ocupan/i], ['capacitadores', /capacitador/i],
  ['circuito', /circuito/i], ['congregacion', /congregaci|sal[oó]n/i], ['m2', /cuadrad|m2|m²/i], ['ambientes', /ambientes/i],
  ['estadoGeneral', /estado general|1 al 4/i], ['observaciones', /observaci/i], ['equipos', /equipos|muebles/i]
];
function viviendaFromRow(get) {
  const occ = trimDot(get('ocupan'));
  let ocupantes = occ, asignacion = '';
  const cut = occ.indexOf('. ');
  if (cut > 0) { ocupantes = occ.slice(0, cut).trim(); asignacion = trimDot(occ.slice(cut + 2)); }
  const eqRaw = get('equipos');
  const equipos = isCheck(eqRaw) ? '' : String(eqRaw).split(/[,;\n]+/).map(s => trimDot(s)).filter(Boolean).map(s => fixAccents(s.charAt(0).toUpperCase() + s.slice(1))).join('\n');
  const zona = smartCase(trimDot(get('zona')));
  const v = {
    whq: trimDot(get('whq')), provincia: smartCase(trimDot(get('provincia'))), zona,
    direccion: smartCase(trimDot(get('direccion'))), coordenadas: normCoord(get('coordenadas')),
    estadoOcup: smartCase(trimDot(get('estadoOcup'))), ocupantes: smartCase(ocupantes), asignacion: smartCase(asignacion),
    capacitadores: smartCase(trimDot(get('capacitadores'))), circuito: trimDot(get('circuito')).toUpperCase(),
    congregacion: smartCase(trimDot(get('congregacion'))), m2: normM2(get('m2')), ambientes: trimDot(get('ambientes')),
    estadoGeneral: trimDot(get('estadoGeneral')), observaciones: sentenceCase(String(get('observaciones') ?? '').replace(/\s+/g, ' ').trim()),
    equipos, distribucion: '',
    satCaption: 'Imagen Satelital' + (zona ? ' · ' + zona : ''), planoCaption: 'Plano de la Vivienda',
    extCaption: 'Exterior y Ambientes Interiores', eqCaption: 'Fotos de Equipos y Muebles',
    photos: { sat: [], plano: [], ext: [], amb: [], eq: [] },
    _auto: { equipos: !equipos, distribucion: true }
  };
  if (v.estadoOcup) v.estadoOcup = v.estadoOcup.charAt(0).toUpperCase() + v.estadoOcup.slice(1).toLowerCase();
  return v;
}
// Lee las hojas en un proceso aparte: los Excel vienen de otras personas y así quedan aislados de la página.
async function hojasDe(file) {
  const datos = await file.arrayBuffer(), w = new Worker('excel-trabajo.js');
  try {
    return await new Promise((ok, mal) => {
      w.onmessage = e => e.data.error ? mal(new Error(e.data.error)) : ok(e.data.hojas);
      w.onerror = () => mal(new Error('no se pudo abrir el archivo.'));
      w.postMessage(datos, [datos]);
    });
  } finally { w.terminate(); }
}
async function readExcel(file) {
  const out = [];
  for (const rows of await hojasDe(file)) {
    const hi = rows.findIndex(r => r.some(c => /whq/i.test(c)));
    if (hi < 0) continue;
    const head = rows[hi]; const idx = {};
    for (const [k, re] of COLS) { const i = head.findIndex((h, j) => re.test(String(h)) && !Object.values(idx).includes(j)); if (i >= 0) idx[k] = i; }
    for (const r of rows.slice(hi + 1)) {
      if (!['whq', 'circuito', 'direccion'].some(k => String(r[idx[k]] ?? '').trim())) continue; // renglón vacío
      out.push(viviendaFromRow(k => idx[k] === undefined ? '' : r[idx[k]]));
    }
  }
  return out;
}

// ---------- fotos (imágenes y páginas de PDF) ----------
function imageSize(url) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = rej; i.src = url; }); }
function loadImg(url) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('No se pudo leer la imagen')); i.src = url; }); }
function canvasToPhoto(cv, name) {
  let { width: w, height: h } = cv;
  const s = Math.min(1, MAX_PX / Math.max(w, h));
  let out = cv;
  if (s < 1) { out = document.createElement('canvas'); out.width = Math.round(w * s); out.height = Math.round(h * s); const g = out.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, out.width, out.height); }
  return { id: uid(), name, dataUrl: out.toDataURL('image/jpeg', JPEG_Q), w: out.width, h: out.height };
}
async function fileToPhotos(file) {
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const res = [];
    for (let p = 1; p <= Math.min(pdf.numPages, 12); p++) {
      const page = await pdf.getPage(p);
      const vp0 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min(4, MAX_PX / Math.max(vp0.width, vp0.height)) });
      const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: g, viewport: vp }).promise;
      res.push(canvasToPhoto(cv, pdf.numPages > 1 ? `${file.name} (pág. ${p})` : file.name));
    }
    return res;
  }
  if (/\.(heic|heif)$/i.test(file.name)) throw new Error(`${file.name}: el formato HEIC no se puede leer en el navegador. Guardala como JPG.`);
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImg(url);
    const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0);
    return [canvasToPhoto(cv, file.name)];
  } finally { URL.revokeObjectURL(url); }
}
async function addPhotos(sec, files) {
  const v = cur(); if (!v) return;
  busy(true, 'Procesando fotos…');
  const errs = [];
  try {
    for (const f of files) {
      try { v.photos[sec].push(...await fileToPhotos(f)); } catch (e) { errs.push(e.message || String(e)); }
    }
  } finally { busy(false); }
  autoFill(v); markDirty(); renderAll();
  if (errs.length) toast(errs.join(' · '), 7000);
}
function autoFill(v) {
  if (v._auto?.equipos) { const n = namesFrom(v.photos.eq); if (n.length) v.equipos = n.join('\n'); }
  if (v._auto?.distribucion) { const n = namesFrom(v.photos.amb); if (n.length) v.distribucion = n.join(', '); }
}

// ---------- viviendas ----------
const cur = () => state.viviendas[state.sel];
function addViviendas(list) {
  let added = 0, updated = 0;
  for (const nv of list) {
    if (!state.provincia && nv.provincia) state.provincia = nv.provincia;
    const i = state.viviendas.findIndex(v => v.whq.toLowerCase() === nv.whq.toLowerCase());
    if (i >= 0) {
      const old = state.viviendas[i];
      // volver a leer el Excel actualiza los datos y conserva las fotos y los textos de abajo de cada recuadro
      for (const [k] of FIELDS) {
        if (['satCaption', 'planoCaption', 'extCaption', 'eqCaption', 'distribucion'].includes(k)) continue;
        if (k === 'equipos' && !nv.equipos) continue;
        old[k] = nv[k];
      }
      if (nv.equipos) old._auto.equipos = false;
      updated++; state.sel = i;
    } else { state.viviendas.push(nv); state.sel = state.viviendas.length - 1; added++; }
  }
  markDirty(); renderAll();
  const cargadas = list.map(nv => state.viviendas.find(v => v.whq.toLowerCase() === nv.whq.toLowerCase()));
  cargadas.forEach(v => Fichas.anotar(v));
  const sinLugar = cargadas.filter(v => !Hospedaje.coordenadas(v.coordenadas) || !Hospedaje.provincias.some(p => Hospedaje.llano(p) === Hospedaje.llano(v.provincia)));
  if (sinLugar.length) informar('Revisá la ubicación', `${sinLugar.map(v => v.whq).join(', ')}: ${sinLugar.length > 1 ? 'no se pueden' : 'no se puede'} ubicar bien en el Mapa de Cuba. La provincia tiene que estar bien escrita, y las coordenadas ser como estas: 21.5218, -77.7812. Corregilo en «Datos de la vivienda».`);
  const other = list.filter(v => state.provincia && v.provincia && v.provincia.toLowerCase() !== state.provincia.toLowerCase());
  let msg = `${added} vivienda(s) agregada(s)` + (updated ? `, ${updated} actualizada(s) (mismo WHQ)` : '');
  if (other.length) msg += `. Atención: ${other.map(v => v.whq).join(', ')} figura en otra provincia (${other[0].provincia}).`;
  toast(msg, 6000);
}

// ---------- vista previa ----------
const PX = 1 / 10000; // la diapositiva mide 1219 x 686 px y se achica con CSS
function renderSlide(host, els, slideNo) {
  host.innerHTML = '';
  const s = document.createElement('div'); s.className = 'slide';
  for (const el of els) {
    const d = document.createElement('div');
    d.style.cssText = `left:${el.x * PX}px;top:${el.y * PX}px;width:${(el.w || 0) * PX}px;${el.h ? `height:${el.h * PX}px;` : ''}`;
    if (el.k === 'card') {
      d.className = 'el card'; d.style.background = '#' + el.fill;
      if (el.line) d.style.border = '1px solid #' + el.line;
      d.style.borderRadius = (Math.min(el.w, el.h) * el.adj / 100000 * PX) + 'px';
    } else if (el.k === 'text') {
      d.className = 'el txt'; d.style.paddingLeft = (el.lIns * PX) + 'px'; d.style.whiteSpace = el.wrap === 'none' ? 'pre' : 'pre-wrap';
      d.style.fontSize = (el.sz / 100 * PT * PX) + 'px';
      d.style.lineHeight = el.lnSpc ? (el.lnSpc / 100 * PT * PX) + 'px' : '1.2';
      d.style.height = 'auto';
      for (const p of el.paras) {
        const pd = document.createElement('div'); pd.style.textAlign = ({ r: 'right', ctr: 'center' })[p.algn || el.algn] || 'left';
        for (const r of p.runs) { const sp = document.createElement('span'); sp.textContent = r.t; sp.style.color = '#' + r.c; if (r.b) sp.style.fontWeight = '700'; pd.appendChild(sp); }
        d.appendChild(pd);
      }
    } else if (el.k === 'icon') {
      d.className = 'el'; d.innerHTML = `<img src="${ICONS[el.icon]}" style="width:100%;height:100%">`;
    } else if (el.k === 'pic') {
      d.className = 'el pic'; d.title = 'Tocá para encuadrar la foto (moverla o hacer zoom)';
      d.onclick = () => openFramer(el.photo, el.cell, el.mode); d.style.borderRadius = el.adj ? (Math.min(el.w, el.h) * el.adj / 100000 * PX) + 'px' : '0';
      const img = document.createElement('img'); img.src = el.photo.dataUrl;
      if (el.crop) {
        const vw = 1 - el.crop.l - el.crop.r, vh = 1 - el.crop.t - el.crop.b;
        img.style.cssText = `position:absolute;width:${100 / vw}%;height:${100 / vh}%;left:${-el.crop.l / vw * 100}%;top:${-el.crop.t / vh * 100}%`;
      } else img.style.cssText = 'width:100%;height:100%';
      d.appendChild(img);
    } else if (el.k === 'table') {
      d.className = 'el tbl'; d.style.width = ((el.colW[0] + el.colW[1]) * PX) + 'px';
      let y = 0;
      for (const r of el.rows) {
        const row = document.createElement('div'); row.className = 'trow'; row.style.height = (r.h * PX) + 'px';
        row.innerHTML = `<div style="width:${el.colW[0] * PX}px;font-size:${13.5 * PT * PX}px;color:#64748B"></div><div style="width:${el.colW[1] * PX}px;font-size:${r.sz / 100 * PT * PX}px;color:#1E293B;font-weight:700"></div>`;
        row.children[0].textContent = r.l; row.children[1].textContent = r.v;
        d.appendChild(row); y += r.h;
      }
    } else if (el.k === 'slot') {
      d.className = 'el slot' + (el.overlay ? ' overlay' : '');
      d.dataset.section = el.section;
      d.title = 'Tocá para elegir las fotos de esta sección';
      d.innerHTML = el.overlay ? '<span class="slotbtn" title="Cambiar o agregar fotos">📁 Fotos</span>' : `<span class="slotlbl">📁 ${el.label}<br><small>Tocá para elegir fotos</small></span>`;
      (el.overlay ? d.firstChild : d).onclick = e => { e.stopPropagation(); pickFor(el.section); };
    }
    s.appendChild(d);
  }
  host.appendChild(s);
  const fit = () => { if (!host.clientWidth) return; const sc = host.clientWidth / (SLIDE_W * PX); s.style.transform = `scale(${sc})`; host.style.height = (SLIDE_H * PX * sc) + 'px'; };
  host._ro?.disconnect(); fit(); (host._ro = new ResizeObserver(fit)).observe(host);
}

function pickFor(section) {
  if (section === 'extamb') {
    $('#which').showModal(); return; // ese recuadro junta dos secciones: pregunta cuál
  }
  pendingSection = section; const inp = $('#filePhotos'); inp.value = ''; inp.click();
}

// ---------- encuadre: mover y acercar una foto dentro de su recuadro ----------
function framePhotoById(id) {
  const v = cur(); if (!v) return;
  const el = layoutSlide1(v).concat(layoutSlide2(v)).find(e => e.k === 'pic' && e.photo.id === id);
  if (el) openFramer(el.photo, el.cell, el.mode);
}
function openFramer(photo, cell, mode) {
  const M = $('#framer'), stage = $('#fStage'), frame = $('#fFrame'), img = $('#fImg'), zr = $('#fZoom'), num = $('#fNum');
  let escribiendo = false; // mientras se escribe el número, no se lo pisa
  const orig = photo.fit ? { ...photo.fit } : null;
  const f = photo.fit = { z: 1, ox: 0, oy: 0, ...(photo.fit || {}) };
  img.src = photo.dataUrl; $('#fName').textContent = photo.name;
  M.showModal();
  const SW = stage.clientWidth, SH = stage.clientHeight, margin = Math.min(70, stage.clientWidth * 0.1);
  const k = Math.min((SW - 2 * margin) / cell.w, (SH - 2 * margin) / cell.h);
  const FW = cell.w * k, FH = cell.h * k, FX = (SW - FW) / 2, FY = (SH - FH) / 2;
  Object.assign(frame.style, { left: FX + 'px', top: FY + 'px', width: FW + 'px', height: FH + 'px' });
  const base = baseScale(photo, cell, mode);
  const zFull = baseScale(photo, cell, 'contain') / base, zFill = baseScale(photo, cell, 'cover') / base;
  const ZMIN = Math.min(0.3, zFull * 0.6), ZMAX = 6;
  const toSlider = z => Math.round(Math.log(z / ZMIN) / Math.log(ZMAX / ZMIN) * 1000);
  const fromSlider = s => ZMIN * Math.pow(ZMAX / ZMIN, s / 1000);
  const draw = () => {
    const s = base * f.z * k, iw = photo.w * s, ih = photo.h * s;
    Object.assign(img.style, { width: iw + 'px', height: ih + 'px', left: (FX + FW / 2 + f.ox * FW - iw / 2) + 'px', top: (FY + FH / 2 + f.oy * FH - ih / 2) + 'px' });
    zr.value = toSlider(f.z); if (!escribiendo) num.value = Math.round(f.z / zFill * 100);
  };
  const setZ = (z, cx, cy) => { // acerca sin mover el punto (cx, cy)
    z = Math.max(ZMIN, Math.min(ZMAX, z));
    if (cx !== undefined) {
      const px = (cx - FX - FW / 2) / FW, py = (cy - FY - FH / 2) / FH;
      f.ox = px - (px - f.ox) * z / f.z; f.oy = py - (py - f.oy) * z / f.z;
    }
    f.z = z; draw();
  };
  // Un dedo (o el mouse) mueve; dos dedos, además, acercan o alejan.
  const dedos = new Map();
  let antes = null;
  const medir = () => {
    const p = [...dedos.values()], r = stage.getBoundingClientRect();
    return { x: p.reduce((a, q) => a + q.x, 0) / p.length - r.left, y: p.reduce((a, q) => a + q.y, 0) / p.length - r.top, d: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 };
  };
  stage.onpointerdown = e => { stage.setPointerCapture(e.pointerId); dedos.set(e.pointerId, { x: e.clientX, y: e.clientY }); antes = medir(); stage.classList.add('grab'); };
  stage.onpointermove = e => {
    if (!dedos.has(e.pointerId)) return;
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const m = medir();
    f.ox += (m.x - antes.x) / FW; f.oy += (m.y - antes.y) / FH;
    if (m.d && antes.d) setZ(f.z * m.d / antes.d, m.x, m.y); else draw();
    antes = m;
  };
  stage.onpointerup = stage.onpointercancel = e => { dedos.delete(e.pointerId); if (dedos.size) antes = medir(); else stage.classList.remove('grab'); };
  stage.onwheel = e => { e.preventDefault(); const r = stage.getBoundingClientRect(); setZ(f.z * Math.pow(1.0015, -e.deltaY), e.clientX - r.left, e.clientY - r.top); };
  zr.oninput = () => setZ(fromSlider(+zr.value), SW / 2, SH / 2);
  num.min = Math.ceil(ZMIN / zFill * 100); num.max = Math.floor(ZMAX / zFill * 100);
  num.oninput = () => { // se ve mientras se escribe, salvo que el número todavía no sirva
    const n = num.valueAsNumber;
    if (!(n >= +num.min && n <= +num.max)) return;
    escribiendo = true; setZ(n / 100 * zFill, SW / 2, SH / 2); escribiendo = false;
  };
  num.onchange = () => { // al terminar: si se pasó, queda en el límite; si está vacío, vuelve el anterior
    const n = num.valueAsNumber;
    if (n < +num.min || n > +num.max) setZ(n / 100 * zFill, SW / 2, SH / 2); else draw();
  };
  num.onkeydown = e => { if (e.key === 'Enter') num.blur(); };
  const cuadricula = si => { frame.classList.toggle('lisa', !si); $('#fGrid').setAttribute('aria-pressed', si); };
  cuadricula(localStorage.getItem('portal_hospedajes_cuadricula') !== 'no');
  $('#fGrid').onclick = () => { const si = frame.classList.contains('lisa'); cuadricula(si); localStorage.setItem('portal_hospedajes_cuadricula', si ? 'si' : 'no'); };
  $('#fFill').onclick = () => { f.z = zFill; f.ox = 0; f.oy = 0; draw(); };
  $('#fWhole').onclick = () => { f.z = zFull; f.ox = 0; f.oy = 0; draw(); };
  $('#fMinus').onclick = () => setZ(f.z / 1.15, SW / 2, SH / 2);
  $('#fPlus').onclick = () => setZ(f.z * 1.15, SW / 2, SH / 2);
  const close = ok => {
    M.close();
    if (!ok) { if (orig) photo.fit = orig; else delete photo.fit; }
    else { markDirty(); }
    renderPreview();
  };
  $('#fOk').onclick = () => close(true);
  $('#fCancel').onclick = () => close(false);
  M.oncancel = e => { e.preventDefault(); close(false); };
  draw();
}

// ---------- pantalla ----------
function renderList() {
  const ul = $('#list'); ul.innerHTML = '';
  state.viviendas.forEach((v, i) => {
    const li = document.createElement('li'); li.className = i === state.sel ? 'sel' : '';
    const n = Object.values(v.photos).reduce((a, l) => a + l.length, 0);
    li.innerHTML = `<button type="button" class="li-main"><b></b><span></span><small>${n} foto(s) · diapositivas ${i * 2 + 1}-${i * 2 + 2}</small></button>
      <div class="li-btns"><button title="Subir" data-a="up">▲</button><button title="Bajar" data-a="down">▼</button><button title="Quitar vivienda" data-a="del" class="danger">✕</button></div>`;
    li.querySelector('b').textContent = v.whq + (v.circuito ? ' · ' + v.circuito : '');
    li.querySelector('span').textContent = [v.zona, v.direccion].filter(Boolean).join(' — ');
    li.onclick = async e => {
      const a = e.target.dataset.a;
      if (a === 'up' && i > 0) { [state.viviendas[i - 1], state.viviendas[i]] = [state.viviendas[i], state.viviendas[i - 1]]; state.sel = i - 1; markDirty(); }
      else if (a === 'down' && i < state.viviendas.length - 1) { [state.viviendas[i + 1], state.viviendas[i]] = [state.viviendas[i], state.viviendas[i + 1]]; state.sel = i + 1; markDirty(); }
      else if (a === 'del') { if (!await preguntar('¿Quitar esta vivienda?', `Se saca ${v.whq} de esta presentación, con sus fotos. Tus archivos no se tocan.`, 'Quitar')) return; state.viviendas.splice(i, 1); state.sel = Math.min(state.sel, state.viviendas.length - 1); markDirty(); }
      else state.sel = i;
      renderAll();
    };
    ul.appendChild(li);
  });
  $('#count').textContent = state.viviendas.length ? `${state.viviendas.length} vivienda(s) · ${state.viviendas.length * 2} diapositivas` : '';
  $('#prov').value = state.provincia || '';
}
function renderForm() {
  const v = cur(); const f = $('#form');
  if (!v) { f.innerHTML = ''; return; }
  f.innerHTML = '';
  for (const [k, label, kind] of FIELDS) {
    const w = document.createElement('label'); w.className = 'fld' + (kind === 'area' ? ' wide' : '');
    w.innerHTML = `<span>${label}</span>`;
    const inp = document.createElement(kind === 'area' ? 'textarea' : 'input');
    if (kind === 'area') inp.rows = k === 'equipos' ? 6 : 3;
    inp.value = v[k] ?? '';
    inp.oninput = () => {
      v[k] = inp.value; if (v._auto && k in v._auto) v._auto[k] = false;
      markDirty(); renderPreview(); if (k === 'whq' || k === 'circuito' || k === 'zona' || k === 'direccion') renderList();
    };
    w.appendChild(inp);
    if (k === 'equipos' || k === 'distribucion') {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'mini'; b.textContent = 'Completar con los nombres de las fotos';
      b.onclick = () => { const n = namesFrom(k === 'equipos' ? v.photos.eq : v.photos.amb); if (!n.length) return toast('Las fotos no tienen nombres descriptivos.'); v[k] = n.join(k === 'equipos' ? '\n' : ', '); inp.value = v[k]; markDirty(); renderPreview(); };
      w.appendChild(b);
    }
    f.appendChild(w);
  }
}
function renderPhotos() {
  const v = cur(); const host = $('#photos'); host.innerHTML = '';
  if (!v) return;
  for (const s of SECTIONS) {
    const box = document.createElement('div'); box.className = 'psec';
    box.innerHTML = `<div class="psec-h"><div><b>${s.label}</b> <small>${s.hint}</small></div><div><button class="mini" data-a="add">📁 Elegir fotos…</button> ${v.photos[s.key].length ? '<button class="mini ghost" data-a="clear">Quitar todas</button>' : ''}</div></div><div class="thumbs"></div>`;
    box.querySelector('[data-a=add]').onclick = () => pickFor(s.key);
    const clr = box.querySelector('[data-a=clear]'); if (clr) clr.onclick = () => { v.photos[s.key] = []; autoFill(v); markDirty(); renderAll(); };
    const th = box.querySelector('.thumbs');
    v.photos[s.key].forEach((p, i) => {
      const t = document.createElement('div'); t.className = 'thumb'; t.draggable = true; t.title = p.name;
      t.innerHTML = `<img src="${p.dataUrl}"><div class="tn"></div><div class="tb"><button data-a="l" title="Mover a la izquierda">◀</button><button data-a="f" title="Encuadrar: mover / zoom">✥</button><button data-a="x" class="danger" title="Quitar">✕</button><button data-a="r" title="Mover a la derecha">▶</button></div>`;
      t.querySelector('.tn').textContent = p.name;
      t.onclick = e => {
        const a = e.target.dataset.a; const L = v.photos[s.key];
        if (a === 'f' || e.target.tagName === 'IMG') { framePhotoById(p.id); return; }
        if (a === 'x') L.splice(i, 1);
        else if (a === 'l' && i > 0) [L[i - 1], L[i]] = [L[i], L[i - 1]];
        else if (a === 'r' && i < L.length - 1) [L[i + 1], L[i]] = [L[i], L[i + 1]];
        else return;
        autoFill(v); markDirty(); renderAll();
      };
      t.ondragstart = e => e.dataTransfer.setData('text/plain', s.key + '|' + i);
      t.ondragover = e => e.preventDefault();
      t.ondrop = e => {
        e.preventDefault(); e.stopPropagation();
        const [fs, fi] = e.dataTransfer.getData('text/plain').split('|');
        if (fs !== s.key) return; const L = v.photos[s.key]; const [m] = L.splice(+fi, 1); L.splice(i, 0, m); markDirty(); renderAll();
      };
      th.appendChild(t);
    });
    // también se pueden soltar archivos de una carpeta sobre cada sección
    box.ondragover = e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); box.classList.add('drop'); } };
    box.ondragleave = () => box.classList.remove('drop');
    box.ondrop = e => { box.classList.remove('drop'); if (e.dataTransfer.files.length) { e.preventDefault(); addPhotos(s.key, [...e.dataTransfer.files]); } };
    host.appendChild(box);
  }
}
let prevTimer = null;
function renderPreview() {
  clearTimeout(prevTimer);
  prevTimer = setTimeout(() => {
    const v = cur();
    $('#empty').hidden = !!v; $('#cuerpo').hidden = $('#editor').hidden = !v;
    if (!v) return;
    renderSlide($('#s1'), layoutSlide1(v), 1);
    renderSlide($('#s2'), layoutSlide2(v), 2);
    $('#s1t').textContent = `Diapositiva ${state.sel * 2 + 1} · Ficha de propiedad`;
    $('#s2t').textContent = `Diapositiva ${state.sel * 2 + 2} · Infraestructura, planos y equipamiento`;
  }, 60);
}
function renderAll() { renderList(); renderForm(); renderPhotos(); renderPreview(); $('#btnDownload').disabled = $('#btnNew').disabled = !state.viviendas.length; }

// ---------- números ----------
const casa = f => [f.circuito, f.zona, f.direccion].filter(Boolean).join(' · ') || 'otra vivienda';
// Revisa el número de cada vivienda del Excel. Si falta, usa el que ya tenía o propone el que sigue.
async function numerar(lista) {
  const listas = [];
  for (const v of lista) {
    let motivo = '';
    if (v.whq) {
      const otro = Numeros.anotar(v);
      if (!otro) { listas.push(v); continue; }
      motivo = `El Excel trae ${v.whq}, pero ese número ya es de ${casa(otro)}.`;
    }
    const suyo = Numeros.deLaCasa(v);
    if (suyo && Numeros.mismaDireccion(suyo, v)) { v.whq = suyo.numero; listas.push(v); continue; }
    v.whq = await pedirNumero(v, suyo, motivo);
    if (v.whq) { Numeros.anotar(v); listas.push(v); }
  }
  return listas;
}
function pedirNumero(v, suyo, motivo) {
  const d = $('#numero'), inp = $('#nNumero'), error = $('#nError');
  const libre = Numeros.siguiente(state.viviendas.map(x => x.whq));
  const seguro = Numeros.conocidos();
  $('#nCasa').textContent = casa(v);
  $('#nTexto').textContent = suyo
    ? `${motivo} Ya hay un hospedaje de ${v.circuito || 'esa dirección'} con el número ${suyo.numero}, con otra dirección: ${suyo.direccion || 'sin dirección'}. Si es la misma vivienda, dejá ese número. Si es otra, le toca ${libre}.`.trim()
    : seguro ? `${motivo || 'El Excel no trae el WHQ.'} Le toca ${libre}. Si tiene su WHQ verdadero, escribilo en su lugar.`
      : `${motivo || 'El Excel no trae el WHQ.'} En este equipo todavía no está la lista de números usados. Escribilo si lo sabés, o cancelá y probá con internet.`;
  $('#nSinRed').hidden = !seguro || navigator.onLine;
  const otra = $('#nOtra');
  otra.hidden = !suyo; otra.textContent = `Es otra vivienda: usar ${libre}`;
  otra.onclick = () => { inp.value = libre; d.querySelector('form').requestSubmit(); };
  inp.value = suyo ? suyo.numero : seguro ? libre : ''; error.textContent = '';
  return new Promise(ok => {
    let elegido = '';
    d.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const n = Numeros.normal(inp.value), usado = Numeros.duenoDe(n);
      const cargada = state.viviendas.find(x => Numeros.normal(x.whq) === n);
      const ajena = [usado, cargada].find(f => f && !Numeros.mismaCasa(f, v));
      if (!n) error.textContent = 'Falta el número.';
      else if (ajena) error.textContent = `${n} ya es de ${casa(ajena)}.`;
      else { elegido = n; d.close(); }
    };
    $('#nCancelar').onclick = () => d.close();
    d.addEventListener('close', () => ok(elegido), { once: true });
    d.showModal();
  });
}
// Sin internet, dos equipos pueden dar el mismo número. Al conectarse, el segundo recibe otro.
Numeros.alChocar = (f, otro, nuevo) => {
  Fichas.renumerar(f.numero, nuevo);
  const v = state.viviendas.find(x => Numeros.normal(x.whq) === f.numero && Numeros.mismaCasa(x, f));
  if (v && nuevo) { v.whq = nuevo; markDirty(); renderAll(); }
  informar('Un número estaba repetido', `${f.numero} ya se había usado para ${casa(otro)}. ` + (nuevo
    ? `A ${casa(f)} le toca ${nuevo}. Si ya descargaste su PPT, abrilo, cambiale el WHQ y descargalo de nuevo.`
    : `Revisá el WHQ de ${casa(f)}.`));
};
function pintarNumeros() {
  const lista = Numeros.todos().sort((a, b) => a.numero.localeCompare(b.numero, 'es', { numeric: true })), ul = $('#nLista');
  const faltan = new Set(Numeros.pendientes().map(f => f.numero));
  $('#nProximo').textContent = Numeros.conocidos() ? 'El próximo libre es ' + Numeros.siguiente() + '.' : 'Conectate a internet para ver la lista.';
  ul.replaceChildren(...lista.map(f => {
    const b = Portal.crear('button', { type: 'button', textContent: '✕', title: 'Quitar este número' });
    b.setAttribute('aria-label', 'Quitar ' + f.numero);
    b.onclick = async () => {
      if (!await preguntar('¿Quitar ' + f.numero + '?', `Era de ${casa(f)}. Quitalo solo si se anotó por error: podría volver a usarse para otra vivienda. También se saca del Mapa de Cuba.`, 'Quitar')) return;
      try { await Numeros.quitar(f.numero); await Fichas.quitar(f.numero); } catch (e) { toast('No se pudo quitar. Hace falta internet.'); }
      pintarNumeros();
    };
    return Portal.crear('li', {}, Portal.crear('div', {}, Portal.crear('b', { textContent: f.numero }), Portal.crear('span', { textContent: casa(f) + (faltan.has(f.numero) ? ' (falta subirlo)' : '') })), b);
  }));
}
Numeros.alCambiar = () => { if ($('#numeros').open) pintarNumeros(); };

// ---------- acciones ----------
async function onExcel(files) {
  busy(true, 'Leyendo Excel…');
  try {
    let all = [];
    for (const f of files) { const l = await readExcel(f); if (!l.length) toast(`${f.name}: no encontré ninguna vivienda.`, 6000); all = all.concat(l); }
    if (all.length) await Numeros.actualizar();
    busy(false);
    all = await numerar(all);
    if (all.length) addViviendas(all);
  } catch (e) { toast('No pude leer el Excel: ' + e.message, 7000); }
  finally { busy(false); }
}
async function onOpenPptx(file) {
  if (state.viviendas.length && state.dirty && !await preguntar('¿Abrir otro PPT?', 'Se reemplaza lo que tenés cargado ahora, y hay cambios que no descargaste.', 'Abrir')) return;
  busy(true, 'Abriendo PPT…');
  try {
    const saved = await readPptx(file);
    state.provincia = saved.provincia || ''; state.viviendas = saved.viviendas.map(v => ({ ...v, _auto: v._auto || { equipos: false, distribucion: false } }));
    state.sel = state.viviendas.length ? 0 : -1; state.dirty = false;
    const repetidos = state.viviendas.map(v => [v, Numeros.anotar(v)]).filter(([, otro]) => otro);
    if (repetidos.length) informar('Hay números repetidos', repetidos.map(([v, otro]) => `${v.whq} de ${casa(v)} ya es de ${casa(otro)}.`).join(' ') + ' Cambiá el WHQ en «Datos de la vivienda».');
    state.viviendas.forEach(v => Fichas.anotar(v, true));
    presentarLasQueFaltan([...state.viviendas]);
    agendarBorrador(); renderAll(); toast(`Abierto: ${state.viviendas.length} vivienda(s) de ${state.provincia}.`);
  } catch (e) { toast(e.message, 7000); }
  finally { busy(false); }
}
// Las dos diapositivas de cada vivienda quedan como imágenes livianas, para verlas desde el Mapa de Cuba.
async function presentar(viviendas) {
  await iconos;
  const imagenes = v => Promise.all([layoutSlide1(v), layoutSlide2(v)].map(dibujarDiapositiva));
  for (const v of viviendas) await Fichas.presentar(v, () => imagenes(v));
}
const avisarPresentacion = e => { console.warn('Presentación para el mapa', e); toast('El PPT está bien, pero no se pudo guardar la presentación para el Mapa de Cuba. Probá descargarlo de nuevo.', 7000); };
async function presentarLasQueFaltan(viviendas) {
  try {
    if (!await Fichas.actualizar()) return;
    const hay = await Fichas.conPresentacion();
    if (hay) await presentar(viviendas.filter(v => !hay.has(Numeros.normal(v.whq))));
  } catch (e) { avisarPresentacion(e); }
}
async function onNew() {
  if (state.dirty && !await preguntar('¿Empezar de nuevo?', 'Hay cambios que no descargaste en un PPT. Si seguís, se pierden.', 'Empezar de nuevo')) return;
  Object.assign(state, { provincia: '', viviendas: [], sel: -1, dirty: false });
  agendarBorrador(); renderAll();
}
async function onDownload() {
  if (!state.viviendas.length) return;
  const sinWhq = state.viviendas.filter(v => !v.whq); if (sinWhq.length) return toast('Hay una vivienda sin WHQ.');
  const dup = state.viviendas.map(v => v.whq.toLowerCase()).filter((w, i, a) => a.indexOf(w) !== i);
  if (dup.length) return toast('Hay WHQ repetidos: ' + dup.join(', '));
  const ajenos = state.viviendas.map(v => [v, Numeros.anotar(v)]).filter(([, otro]) => otro);
  if (ajenos.length && !await preguntar('¿Descargar igual?', ajenos.map(([v, otro]) => `${v.whq} ya es de ${casa(otro)}, y acá lo lleva ${casa(v)}.`).join(' '), 'Descargar igual')) return;
  busy(true, 'Armando el PPT…');
  try {
    const blob = await buildPptx(state, await plantilla);
    const viviendas = [...state.viviendas]; // por si se toca la lista mientras se dibujan
    const alMapa = () => { viviendas.forEach(v => Fichas.anotar(v)); presentar(viviendas).catch(avisarPresentacion); };
    const fname = `Hospedajes - ${(state.provincia || 'Provincia').replace(/[\\/:*?"<>|]/g, '')}.pptx`;
    if (window.showSaveFilePicker) {
      // Chrome y Edge dejan elegir la carpeta y el nombre
      try {
        busy(false);
        const h = await showSaveFilePicker({ suggestedName: fname, types: [{ description: 'Presentación de PowerPoint', accept: { 'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'] } }] });
        const w = await h.createWritable(); await w.write(blob); await w.close();
        alMapa(); state.dirty = false; guardarBorrador(); toast('PPT guardado: ' + h.name, 5000); return;
      } catch (e) { if (e.name === 'AbortError') return; console.warn(e); }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = fname;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    alMapa(); state.dirty = false; guardarBorrador(); toast('PPT descargado. Guardalo en la carpeta de la provincia para poder volver a abrirlo y editarlo.', 6000);
  } catch (e) { console.error(e); toast('Error al armar el PPT: ' + e.message, 8000); }
  finally { busy(false); }
}

pdfjsLib.GlobalWorkerOptions.workerSrc = '../../librerias/pdfjs/pdf.worker.min.js';
const elegir = id => () => { $(id).value = ''; $(id).click(); };
$('#btnExcel').onclick = $('#btnEmpty').onclick = elegir('#fileExcel');
$('#btnOpen').onclick = elegir('#filePptx');
$('#btnNew').onclick = onNew;
$('#btnNumeros').onclick = () => { pintarNumeros(); $('#numeros').showModal(); Numeros.actualizar(); };
$('#nCerrar').onclick = () => $('#numeros').close();
$('#btnDownload').onclick = onDownload;
$('#fileExcel').onchange = e => e.target.files.length && onExcel([...e.target.files]);
$('#filePptx').onchange = e => e.target.files.length && onOpenPptx(e.target.files[0]);
$('#filePhotos').onchange = e => { if (e.target.files.length && pendingSection) addPhotos(pendingSection, [...e.target.files]); };
$('#prov').oninput = e => { state.provincia = e.target.value; markDirty(); };
$('#which').onclick = e => { const b = e.target.closest('button'); if (!b) return; $('#which').close(); if (b.dataset.s) pickFor(b.dataset.s); };
$('#busy').oncancel = e => e.preventDefault();

// Los dibujitos de la vista previa son los mismos que van en el PPT.
const iconos = (async () => {
  const zip = await JSZip.loadAsync(await plantilla);
  for (const k in ICON_FILES) ICONS[k] = 'data:image/png;base64,' + await zip.file('ppt/media/' + ICON_FILES[k]).async('base64');
})();
(async () => {
  await leerBorrador();
  renderAll();
  // Un PPT ya hecho, o los Excel de las viviendas.
  Portal.recibir(en => en === 'ppt' ? { que: 'Traer un PPT de Hospedajes', uno: true, sirve: /\.pptx$/i, elegir: $('#btnOpen').onclick, alTraer: ([f]) => onOpenPptx(f) }
    : { que: 'Traer Excel de viviendas', sirve: /\.xls[xm]?$/i, elegir: $('#btnExcel').onclick, alTraer: onExcel });
  Fichas.actualizar();
  try { await iconos; renderPreview(); } catch (e) { toast(e.message, 9000); }
})();
