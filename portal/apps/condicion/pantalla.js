// La pantalla de «Condición de AH»: abrir el ppt, recorrerlo, cambiar datos y fotos, y guardar.
const $ = id => document.getElementById(id);
const { crear } = Portal;
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const P = { paq: null, nombre: '', lista: [], ancho: 0, alto: 0, actual: 0, sucio: false, copiado: false, trabajando: false };
const originales = new Map(); // fotos sin girar, para volver a ajustarlas: { blob, archivo, estado }
const quitadas = new Set();   // fotos reemplazadas: al guardar se sacan, si nadie más las usa

/* ---------- avisos y preguntas ---------- */
let relojAviso;
function avisar(texto, fijo = false) {
  clearTimeout(relojAviso);
  $('aviso').textContent = texto; $('aviso').hidden = !texto;
  if (!fijo) relojAviso = setTimeout(() => { $('aviso').hidden = true; }, 4000 + texto.length * 45);
}
$('aviso').onclick = () => { $('aviso').hidden = true; };
function preguntar(titulo, texto, si, no = 'Cancelar') {
  const d = $('pregunta');
  d.querySelector('h2').textContent = titulo; d.querySelector('p').textContent = texto; d.querySelector('.main').textContent = si; d.querySelector('[value=no]').textContent = no;
  d.returnValue = 'no'; d.showModal();
  return new Promise(ok => d.addEventListener('close', () => ok(d.returnValue === 'si'), { once: true }));
}
// Una tarea por vez; mientras tanto no se puede tocar nada. Lo que devuelve la función se muestra como aviso.
async function tarea(cartel, fn) {
  if (P.trabajando) return;
  P.trabajando = true; $('app').inert = true;
  avisar(cartel, true);
  try { avisar(await fn() || ''); }
  catch (e) { console.error(e); avisar(e.name === 'NotReadableError' ? 'No se pudo leer el archivo. Fijate que siga en su lugar y volvé a abrirlo.' : e.message || 'Algo falló. Probá de nuevo.'); }
  finally { P.trabajando = false; $('app').inert = false; }
}

/* ---------- copia en este equipo ---------- */
const porCopiar = new Set(); // diapositivas cambiadas desde la última copia
let extras = [], espera = null, avisoCopia = false;
const sinCopia = e => {
  console.warn('No se pudo guardar la copia en el equipo', e);
  if (!avisoCopia) avisar('Este equipo no tiene lugar para guardar una copia del trabajo. Guardá el ppt antes de cerrar.');
  avisoCopia = true;
};
function pasarCambios() {
  clearTimeout(espera); espera = null;
  if (!porCopiar.size && !extras.length) return;
  const cosas = extras; extras = [];
  for (const d of porCopiar) for (const [r, x] of [[d.ruta, d.doc], [d.rutaRel, d.rels]]) {
    const t = Diapo.escribir(x);
    P.paq.cambios.set(r, t); cosas.push(['c:' + r, t]);
  }
  porCopiar.clear();
  if (!P.copiado) Paquete.copia.entero(P.paq).catch(sinCopia); // el ppt completo, una sola vez, con el primer cambio
  P.copiado = true;
  cosas.push(['estado', { nombre: P.nombre, actual: P.actual, quitadas: [...quitadas] }]);
  Paquete.copia.sumar(cosas).catch(sinCopia);
}
function cambio(d) {
  d.cambio = true; P.sucio = true; porCopiar.add(d);
  clearTimeout(espera); espera = setTimeout(pasarCambios, 500);
  marcar();
}
addEventListener('visibilitychange', () => { if (document.hidden && espera) pasarCambios(); });
addEventListener('pagehide', () => { if (espera) pasarCambios(); });

/* ---------- abrir, guardar y cerrar ---------- */
async function mostrar(paq, nombre, actual = 0) {
  const p = await Diapo.presentacion(paq);
  Object.assign(P, { paq, nombre, ...p, sucio: false, copiado: false });
  for (const d of P.lista) if (paq.cambios.has(d.ruta)) d.cambio = P.sucio = P.copiado = true;
  $('nombre').textContent = nombre;
  $('app').classList.remove('vacio');
  $('indice').replaceChildren(...P.lista.map((d, i) => { const b = crear('button', { type: 'button', onclick: () => ir(i) }); return b; }));
  $('elegir').replaceChildren(...P.lista.map((d, i) => crear('option', { value: i })));
  await ir(Math.min(actual, P.lista.length - 1));
}
async function abrir(f) {
  await alEntrar;
  if (!f || P.trabajando) return;
  if (P.sucio && !(await preguntar('Hay cambios sin guardar', 'Si abrís otro ppt, los cambios que hiciste en «' + P.nombre + '» se pierden.', 'Abrir igual'))) return;
  await tarea('Abriendo «' + f.name + '»…', async () => {
    const paq = await Paquete.abrir(f);
    originales.clear(); quitadas.clear(); porCopiar.clear(); extras = []; clearTimeout(espera); espera = null;
    await mostrar(paq, f.name);
    Paquete.copia.borrar().catch(() => {});
    AlMapa.revisar(f);
  });
}
// Pone la fecha de hoy: cambia la que ya tenga el nombre, o la agrega al final.
function nombreNuevo() {
  const h = new Date(), hoy = [h.getFullYear(), h.getMonth() + 1, h.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const base = P.nombre.replace(/\.pptx$/i, '').replace(/ \(\d+\)$/, ''), fecha = /\d{4}-\d{2}-\d{2}/;
  return (fecha.test(base) ? base.replace(fecha, hoy) : base + '_' + hoy) + '.pptx';
}
$('guardar').onclick = () => tarea('Armando el ppt nuevo…', async () => {
  pasarCambios();
  if (quitadas.size) {
    const usa = await Diapo.enUso(P.paq, P.lista);
    for (const q of quitadas) if (!usa.has(q)) P.paq.cambios.set(q, null);
  }
  const blob = await P.paq.armar(PPTX);
  let nombre = nombreNuevo(), guardado = null;
  if (window.showSaveFilePicker) {
    try {
      const h = await showSaveFilePicker({ suggestedName: nombre, types: [{ description: 'PowerPoint', accept: { [PPTX]: ['.pptx'] } }] });
      avisar('Guardando…', true);
      const w = await h.createWritable(); await w.write(blob); await w.close();
      guardado = await h.getFile(); nombre = h.name;
    } catch (e) {
      if (e.name === 'AbortError') return '';
      if (e.name === 'NotReadableError') throw e;
    }
  }
  if (!guardado) {
    const a = crear('a', { href: URL.createObjectURL(blob), download: nombre });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  // Se sigue trabajando sobre el ppt recién guardado.
  P.paq = await Paquete.abrir(guardado || blob);
  P.nombre = nombre; P.sucio = P.copiado = false; quitadas.clear();
  AlMapa.revisar(guardado || blob, P.lista.filter(d => d.cambio).map(AlMapa.codigo).filter(Boolean));
  P.lista.forEach(d => { d.cambio = false; });
  $('nombre').textContent = nombre; marcar();
  Paquete.copia.borrar().catch(() => {});
  return guardado ? 'Guardado: «' + nombre + '».' : '«' + nombre + '» quedó en Descargas.';
});
$('cerrar').onclick = async () => {
  if (P.trabajando) return;
  if (P.sucio && !(await preguntar('Hay cambios sin guardar', 'Si cerrás el ppt ahora, los cambios se pierden. El archivo original sigue como estaba.', 'Cerrar sin guardar'))) return;
  clearTimeout(espera); espera = null; porCopiar.clear(); extras = []; originales.clear(); quitadas.clear();
  Object.assign(P, { paq: null, lista: [], actual: 0, sucio: false });
  $('app').classList.add('vacio'); $('hoja').replaceChildren(); $('datos').replaceChildren(); soltarFotos();
  Paquete.copia.borrar().catch(() => {});
};
$('abrir').onclick = () => $('archivo').click();
$('archivo').onchange = e => { const f = e.target.files[0]; e.target.value = ''; abrir(f); };
const trae = e => 'entro' in document.documentElement.dataset && e.dataTransfer?.types.includes('Files') && !document.querySelector('dialog[open]');
let arrastres = 0;
const fin = () => { arrastres = 0; $('app').classList.remove('sobre'); };
addEventListener('dragenter', e => { if (trae(e)) { arrastres++; $('app').classList.add('sobre'); } });
addEventListener('dragleave', e => { if (trae(e) && --arrastres <= 0) fin(); });
addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', e => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault(); fin();
  if (trae(e)) abrir(e.dataTransfer.files[0]);
});

/* ---------- recorrer ---------- */
let fotosAbiertas = new Map();
function soltarFotos() { for (const u of fotosAbiertas.values()) u.then(URL.revokeObjectURL, () => {}); fotosAbiertas = new Map(); }
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp', tif: 'image/tiff', tiff: 'image/tiff' };
const tipoDe = a => MIME[a.split('.').pop().toLowerCase()] || '';
function direccion(archivo) {
  if (!fotosAbiertas.has(archivo)) fotosAbiertas.set(archivo, P.paq.tiene(archivo) ? P.paq.blob(archivo).then(b => URL.createObjectURL(b.slice(0, b.size, tipoDe(archivo)))) : Promise.resolve(''));
  return fotosAbiertas.get(archivo);
}
function marcar() {
  P.lista.forEach((d, i) => {
    const t = i + 1 + '. ' + Diapo.titulo(d) + (d.cambio ? ' •' : ''), b = $('indice').children[i];
    b.textContent = $('elegir').options[i].textContent = t;
    if (i === P.actual) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  });
  $('elegir').value = P.actual;
  $('antes').disabled = P.actual === 0; $('despues').disabled = P.actual === P.lista.length - 1;
  $('estado').textContent = P.sucio ? 'Cambios sin guardar' : P.lista.length + ' diapositivas';
  $('estado').classList.toggle('falta', P.sucio);
  $('guardar').disabled = !P.sucio;
}
async function ir(i) {
  if (!P.lista[i]) return;
  P.actual = i; soltarFotos(); marcar();
  $('indice').children[i].scrollIntoView({ block: 'nearest' });
  armarDatos(); $('datos').scrollTop = 0;
  await dibujar();
}
let turno = 0;
async function dibujar() {
  const d = P.lista[P.actual], mio = ++turno, ancho = $('mesa').clientWidth;
  if (!d || !ancho) return;
  const alto = matchMedia('(min-width:1000px)').matches ? $('mesa').clientHeight : Infinity;
  const k = Math.min(ancho / P.ancho, alto / P.alto), h = crear('div', { className: 'hoja' });
  try { await Diapo.dibujar(d, h, P.ancho, P.alto, k, direccion); } catch (e) { console.warn(e); }
  if (mio !== turno) return;
  h.id = 'hoja'; $('hoja').replaceWith(h);
  for (const e of h.querySelectorAll('.el')) if ($('f' + e.dataset.id)) e.classList.add('toca');
  resaltar(document.activeElement?.closest?.('.campo')?.id.slice(1));
}
let relojDibujo;
const redibujar = () => { clearTimeout(relojDibujo); relojDibujo = setTimeout(dibujar, 200); };
addEventListener('resize', () => { if (P.paq) redibujar(); });
function resaltar(id) { for (const e of $('hoja').querySelectorAll('.el')) e.classList.toggle('sel', e.dataset.id === id); }
$('mesa').onclick = e => {
  const f = $('f' + e.target.closest('.el.toca')?.dataset.id);
  if (!f) return;
  const plegado = f.closest('details');
  if (plegado) plegado.open = true;
  f.scrollIntoView({ block: 'center' });
  (f.querySelector('textarea') || f.querySelector('button:not(:disabled)')).focus({ preventScroll: true });
};
$('antes').onclick = () => ir(P.actual - 1);
$('despues').onclick = () => ir(P.actual + 1);
$('elegir').onchange = e => ir(+e.target.value);
addEventListener('keydown', e => {
  if (!P.paq || P.trabajando || document.querySelector('dialog[open]') || /^(TEXTAREA|INPUT|SELECT)$/.test(e.target.tagName)) return;
  const n = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key];
  if (n) { e.preventDefault(); ir(P.actual + n); }
});

/* ---------- datos ---------- */
const COMUN = /^(TextBox|CuadroTexto|Rectangle|Rectángulo|Rounded Rectangle|Insignia|Marco|Picture|Imagen \d|Straight|BotonInicio)/;
const LINDO = { Titulo: 'Título', AnioConstruccion: 'Año de construcción', AnioRM: 'Año proyectado RM', Usos2025: 'Usos 2025', RecomendadoWDC: 'Recomendado por WDC', EtiquetaRango: 'Etiqueta del rango', RangoFines: 'Rango de fines de semana', Designacion: 'Desig. / Aprob.', EdadSuperintendente: 'Edad del superintendente', EdadAuxiliar: 'Edad del auxiliar', EsposaSuperintendente: 'Esposa del superintendente' };
// El rótulo que está a la izquierda, en el mismo renglón de la diapositiva («Calle:»).
function rotulo(d, sp, x) {
  let mejor = null;
  for (const o of Diapo.cuadros(d)) {
    const t = o !== sp && (Diapo.texto(o) || '').trim();
    if (!t || t.length > 40 || !t.endsWith(':')) continue;
    const l = Diapo.lugar(o);
    if (!l || l.x >= x.x) continue;
    const dy = Math.abs(l.y + l.h / 2 - x.y - x.h / 2), dx = x.x - l.x, n = dy * 3 + dx;
    if (dy <= 150000 && dx <= 2600000 && (!mejor || n < mejor.n)) mejor = { n, t: t.slice(0, -1) };
  }
  return mejor?.t;
}
function armarDatos() {
  const d = P.lista[P.actual], propios = [], otros = [];
  for (const sp of Diapo.cuadros(d)) {
    const t = Diapo.texto(sp), x = Diapo.lugar(sp), n = Diapo.nombre(sp);
    if (t === null || !x) continue;
    const dato = !COMUN.test(n);
    if (dato || t.trim()) (dato ? propios : otros).push({ sp, x, t, rot: dato ? rotulo(d, sp, x) || LINDO[n] || n : t.trim().slice(0, 40) });
  }
  const columna = c => Math.round(c.x.x / 1500000), arriba = c => c.x.y < 1600000 ? 0 : 1, orden = (a, b) => columna(a) - columna(b) || a.x.y - b.x.y;
  propios.sort((a, b) => arriba(a) - arriba(b) || orden(a, b)); otros.sort(orden);
  const partes = [];
  if (propios.length) partes.push(crear('h2', { textContent: 'Datos' }), ...propios.map(c => campo(d, c)));
  const fotos = armarFotos(d);
  if (fotos.length) partes.push(crear('h2', { textContent: 'Fotos e imágenes' }), ...fotos);
  if (otros.length) partes.push(crear('details', { open: !propios.length }, crear('summary', { textContent: (propios.length ? 'Títulos, etiquetas y otros textos' : 'Nombres del mapa y otros textos') + ' (' + otros.length + ')' }), ...otros.map(c => campo(d, c))));
  $('datos').replaceChildren(...partes);
}
function campo(d, { sp, t, rot }) {
  const visto = t.trimEnd(), cola = t.slice(visto.length), id = Diapo.id(sp);
  const ta = crear('textarea', { value: visto, rows: Math.min(6, visto.split('\n').length), spellcheck: false });
  ta.oninput = () => { Diapo.escribirTexto(sp, ta.value + cola); cambio(d); redibujar(); };
  ta.onfocus = () => resaltar(id); ta.onblur = () => resaltar(null);
  return crear('label', { className: 'campo', id: 'f' + id }, crear('span', { textContent: rot }), ta);
}

/* ---------- fotos ---------- */
const FIJAS = /^(Pin|MapaCuba)$/;
const arriba = x => x.y < 1600000, medio = x => x.y > 1600000 && x.y < 4000000;
const SITIOS = [
  { nombre: 'ImagenProvincia', rot: 'Imagen de la provincia', x: 2780000, y: 183549, w: 1959993, h: 1306662, es: x => arriba(x) && x.x > 2000000 && x.x < 6000000 },
  { nombre: 'ImagenPlano', rot: 'Plano', x: 7900000, y: 183549, w: 1959993, h: 1306662, es: x => arriba(x) && x.x >= 6000000 && x.x < 10000000 },
  { nombre: 'FotoActual', rot: 'Foto Estado actual', x: 647499, y: 2129545, w: 3212993, h: 1490472, es: x => medio(x) && x.x < 4000000 },
  { nombre: 'FotoWDC', rot: 'Foto Sugerido por WDC', x: 4334242, y: 2129545, w: 3227859, h: 1490472, es: x => medio(x) && x.x >= 4000000 && x.x < 7700000 },
  { nombre: 'FotoPropuesta', rot: 'Foto Propuesta', x: 8079574, y: 2129545, w: 3128175, h: 1490472, es: x => medio(x) && x.x >= 7700000 }
];
const esMapa = d => !Diapo.cuadros(d).some(s => Diapo.nombre(s) === 'Titulo');
const pendiente = f => /pendiente/i.test(Diapo.datos(f).getAttribute('descr') || '');
function armarFotos(d) {
  const filas = [], ocupados = new Set(), mapa = esMapa(d);
  for (const f of Diapo.fotos(d)) {
    const n = Diapo.nombre(f), x = Diapo.lugar(f), archivo = Diapo.archivoDe(d, f);
    if (!x || !archivo || FIJAS.test(n) || (mapa && x.w > P.ancho * 0.6)) continue;
    const sitio = SITIOS.find(s => s.nombre === n) || (!mapa && SITIOS.find(s => s.es(x)));
    if (sitio) ocupados.add(sitio.nombre);
    const mini = crear('div', { className: 'mini' }), rot = sitio?.rot || 'Imagen', falta = pendiente(f);
    const e = Math.min(96 / x.w, 64 / x.h), r = Diapo.recorte(f), w = x.w * e, h = x.h * e, vw = 1 - r.l - r.r, vh = 1 - r.t - r.b;
    direccion(archivo).then(u => {
      const i = crear('img', { src: u, alt: '' });
      i.style.cssText = `width:${w / vw}px;height:${h / vh}px;left:${-r.l * w / vw}px;top:${-r.t * h / vh}px`;
      mini.style.cssText = `width:${w}px;height:${h}px`; mini.append(i);
    }).catch(() => {});
    filas.push(fila('f' + Diapo.id(f), mini, rot, falta ? 'Pendiente de cargar' : '',
      boton('Cambiar', 'Cambiar: ' + rot, () => elegirFoto(a => ajustar(d, { foto: f, archivo: a, rot }))),
      ...falta ? [] : [boton('Ajustar', 'Ajustar: ' + rot, () => ajustar(d, { foto: f, rot }))]));
  }
  if (!mapa) for (const s of SITIOS) if (!ocupados.has(s.nombre)) filas.push(fila('', crear('div', { className: 'mini vacia' }), s.rot, 'Sin imagen', boton('Agregar', 'Agregar: ' + s.rot, () => elegirFoto(a => ajustar(d, { sitio: s, archivo: a, rot: s.rot })))));
  return filas;
}
function boton(t, largo, onclick) { const b = crear('button', { className: 'btn', type: 'button', textContent: t, onclick }); b.setAttribute('aria-label', largo); return b; }
const fila = (id, mini, rot, nota, ...botones) => crear('div', { className: 'foto', id }, crear('div', { className: 'marco' }, mini), crear('div', { className: 'que' }, crear('b', { textContent: rot }), crear('small', { textContent: nota })), crear('div', { className: 'fila' }, ...botones));
let conFoto = null;
function elegirFoto(fn) { conFoto = fn; $('imagen').click(); }
$('imagen').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) conFoto?.(f); };

async function ajustar(d, { foto, sitio, archivo, rot }) {
  let r = null;
  const clave = foto && d.ruta + '#' + Diapo.id(foto), viejo = foto && Diapo.archivoDe(d, foto);
  const previo = !archivo && originales.get(clave);
  await tarea('Preparando la imagen…', async () => {
    const lugar = foto ? Diapo.lugar(foto) : sitio;
    const blob = archivo ? await Ajuste.preparar(archivo) : previo ? previo.blob : (await P.paq.blob(viejo)).slice(0, undefined, tipoDe(viejo));
    r = await Ajuste.abrir({ titulo: rot, w: lugar.w, h: lugar.h, blob, nueva: !!archivo, estado: previo?.estado, recorte: !archivo && foto ? Diapo.recorte(foto) : null });
  });
  if (!r) return;
  let q;
  try { q = await r.listo; } catch (e) { avisar(e.message); return; }
  if (!q) return;
  await tarea('Aplicando…', async () => {
    foto ||= Diapo.fotoNueva(d, sitio);
    const llave = d.ruta + '#' + Diapo.id(foto);
    let puesto = Diapo.archivoDe(d, foto), derecho = q.cambio ? null : previo ? previo.archivo : viejo;
    if (q.cambio || q.estado.giro || puesto !== derecho) {
      const ext = q.blob.type === 'image/png' ? 'png' : 'jpg';
      let n = Date.now(); while (P.paq.tiene(`ppt/media/foto_${n}.${ext}`)) n++;
      puesto = `ppt/media/foto_${n}.${ext}`;
      P.paq.cambios.set(puesto, q.blob); extras.push(['c:' + puesto, q.blob]);
      const tipos = await Diapo.declararTipo(P.paq, ext);
      if (tipos) extras.push(['c:' + tipos, P.paq.cambios.get(tipos)]);
      const saco = Diapo.ponerArchivo(d, foto, puesto);
      if (saco) quitadas.add(saco);
      if (!q.estado.giro) derecho = puesto;
    }
    Diapo.ponerRecorte(foto, q.recorte);
    if (pendiente(foto)) Diapo.datos(foto).setAttribute('descr', 'imagen');
    const o = { blob: q.original, archivo: derecho, estado: q.estado };
    originales.set(llave, o); extras.push(['o:' + llave, o]);
    cambio(d); pasarCambios(); armarDatos(); await dibujar();
  });
}

/* ---------- al entrar ---------- */
AlMapa.alContar(texto => { $('al-mapa').textContent = texto; });
// Si quedó un trabajo sin guardar en este equipo, se sigue desde ahí.
const alEntrar = tarea('', async () => {
  const m = await Paquete.copia.empezar().catch(e => { console.warn(e); return null; });
  if (!m) return '';
  const paq = await Paquete.abrir(m.get('base')), e = m.get('estado');
  for (const [k, v] of m) {
    if (k.startsWith('c:')) paq.cambios.set(k.slice(2), v);
    if (k.startsWith('o:')) originales.set(k.slice(2), v);
  }
  e.quitadas.forEach(q => quitadas.add(q));
  await mostrar(paq, e.nombre, e.actual);
  return 'Seguís donde habías quedado, con los cambios sin guardar.';
});
alEntrar.then(AlMapa.retomar);
alEntrar.then(() => Portal.recibir({ que: 'Traer a Condición de AH', uno: true, sirve: /\.pptx$/i, elegir: () => $('archivo').click(), alTraer: ([f]) => abrir(f) }));
