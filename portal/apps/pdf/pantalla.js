// La pantalla de «Editar PDF»: abrir, guardar, páginas, formularios, separar y convertir.
const $ = id => document.getElementById(id);
const crear = Portal.crear;
const D = Documento;
const pags = n => n + (n === 1 ? ' página' : ' páginas');
const peso = b => b < 1e6 ? Math.max(1, Math.round(b / 1e3)) + ' KB' : (b / 1e6).toFixed(1).replace('.', ',') + ' MB';
const P = { tab: 'paginas', elegidas: new Set(), ultima: null, activa: 0, trabajando: false, modoForm: 'completar' };

/* ---------- avisos y preguntas ---------- */
let relojAviso;
function avisar(texto, fijo = false) {
  clearTimeout(relojAviso);
  $('aviso').textContent = texto; $('aviso').hidden = !texto;
  if (!fijo) relojAviso = setTimeout(() => { $('aviso').hidden = true; }, 4000 + texto.length * 45);
}
$('aviso').onclick = () => { $('aviso').hidden = true; };

// Devuelve true o false; con «numero», el número elegido o null.
function preguntar({ titulo, texto, si, no = 'Cancelar', numero = null, maximo }) {
  const d = $('pregunta'), campo = d.querySelector('input'), [bn, bs] = d.querySelectorAll('button');
  d.querySelector('h2').textContent = titulo; d.querySelector('p').textContent = texto;
  bs.textContent = si; bn.textContent = no;
  campo.hidden = campo.disabled = numero === null;
  if (numero !== null) { campo.max = maximo; campo.value = numero; }
  d.returnValue = 'no'; d.showModal();
  if (numero !== null) campo.select();
  return new Promise(ok => d.addEventListener('close', () => {
    const va = d.returnValue === 'si';
    ok(numero === null ? va : va ? +campo.value : null);
  }, { once: true }));
}
// Enter en el número confirma, aunque el primer botón sea «Cancelar».
$('pregunta').querySelector('input').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('pregunta').querySelector('.main').click(); } };

// Una tarea larga por vez. Lo que devuelve la función se muestra como aviso.
async function tarea(cartel, fn) {
  if (P.trabajando) return;
  P.trabajando = true;
  document.body.style.cursor = 'progress';
  avisar(cartel, true);
  try { avisar(await fn() || ''); }
  catch (e) { console.error(e); avisar(e.message || 'Algo falló. Probá de nuevo.'); }
  finally { P.trabajando = false; document.body.style.cursor = ''; }
}

/* ---------- guardar ---------- */
const TIPOS = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png', zip: 'application/zip', txt: 'text/plain' };
const nombreLimpio = t => t.replace(/[\\/:*?"<>|\n]/g, ' ').replace(/\s+/g, ' ').trim() || 'documento';
function descargar(blob, nombre) {
  const a = crear('a', { href: URL.createObjectURL(blob), download: nombre });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
// Devuelve el nombre con el que quedó, o null si se canceló.
async function guardarUno(blob, nombre) {
  const ext = nombre.split('.').pop(), cerrado = ext === 'pdf' && D.estado.clave ? ', con contraseña' : '';
  if (ext === 'pdf') blob = await Clave.aplicar(blob);
  if (window.showSaveFilePicker) {
    try {
      const h = await showSaveFilePicker({ suggestedName: nombre, types: [{ description: ext.toUpperCase(), accept: { [TIPOS[ext]]: ['.' + ext] } }] });
      const w = await h.createWritable(); await w.write(blob); await w.close();
      return '«' + h.name + '»' + cerrado;
    } catch (e) { if (e.name === 'AbortError') return null; }
  }
  descargar(blob, nombre);
  return '«' + nombre + '» en Descargas' + cerrado;
}
async function guardarVarios(archivos, nombreZip) {
  if (archivos.length === 1) return guardarUno(archivos[0].blob, archivos[0].nombre);
  if (D.estado.clave) for (const a of archivos) if (/\.pdf$/.test(a.nombre)) a.blob = await Clave.aplicar(a.blob);
  if (window.showDirectoryPicker) {
    let dir = null;
    try { dir = await showDirectoryPicker({ mode: 'readwrite' }); } catch (e) { if (e.name === 'AbortError') return null; }
    if (dir) {
      const existe = async n => { try { await dir.getFileHandle(n); return true; } catch (e) { return e.name !== 'NotFoundError'; } };
      for (const a of archivos) {
        const p = a.nombre.lastIndexOf('.'), base = a.nombre.slice(0, p), ext = a.nombre.slice(p);
        let n = a.nombre; for (let i = 1; await existe(n); i++) n = base + ' (' + i + ')' + ext;
        const w = await (await dir.getFileHandle(n, { create: true })).createWritable(); await w.write(a.blob); await w.close();
      }
      return archivos.length + ' archivos en la carpeta «' + dir.name + '»';
    }
  }
  const z = new JSZip(), usados = new Set();
  for (const a of archivos) {
    const p = a.nombre.lastIndexOf('.');
    let n = a.nombre; for (let i = 1; usados.has(n); i++) n = a.nombre.slice(0, p) + ' (' + i + ')' + a.nombre.slice(p);
    usados.add(n); z.file(n, a.blob);
  }
  descargar(await z.generateAsync({ type: 'blob' }), nombreZip + '.zip');
  return archivos.length + ' archivos juntos en «' + nombreZip + '.zip», en Descargas';
}
const nombreActual = () => nombreLimpio(D.estado.nombre);
const nombreCorto = () => nombreActual().replace(/ - (editado|unido)$/, '');

$('guardar').onclick = () => tarea('Armando el PDF…', async () => {
  const v = D.version, n = await guardarUno(await D.completo(), nombreActual() + '.pdf');
  if (n === null) return '';
  if (v === D.version) await D.guardado();
  return 'Guardado: ' + n + '.';
});
const enArchivo = b => new File([b], nombreActual() + '.pdf', { type: 'application/pdf' });
try { $('compartir').hidden = !navigator.canShare?.({ files: [new File(['a'], 'a.pdf', { type: 'application/pdf' })] }); } catch (e) {}
let compartido = null; // ya armado, por si hay que tocar compartir otra vez
$('compartir').onclick = () => tarea('Armando el PDF…', async () => {
  const v = D.version;
  if (compartido?.version !== v) compartido = { version: v, blob: await Clave.aplicar(await D.completo()) };
  const f = enArchivo(compartido.blob);
  try { await navigator.share({ files: [f], title: nombreActual() }); return ''; }
  catch (e) {
    if (e.name === 'AbortError') return '';
    if (e.name === 'NotAllowedError') return 'El PDF ya está listo. Tocá compartir otra vez.';
    throw new Error('No se pudo compartir. Guardalo y compartilo desde Descargas.');
  }
});
$('nombre').oninput = () => { const t = $('nombre').value; D.cambiar(e => { e.nombre = t; e.nombrePropio = !!t.trim(); }, 'nombre'); };

/* ---------- abrir y cerrar ---------- */
async function abrirArchivos(lista) {
  const fs = [...lista];
  if (!fs.length) return;
  await tarea('Abriendo…', async () => {
    const nuevo = !D.estado.paginas.length;
    const r = await D.agregar(fs, n => avisar('Abriendo «' + n + '»…', true), Clave.abrir), llave = r.conClave ? (r.conClave === 1 ? 'Uno tenía' : r.conClave + ' tenían') + ' contraseña. Al guardar, el PDF queda con la misma. La podés sacar o cambiar en «Separar y convertir».' : '';
    if (r.errores.length) return (r.agregadas ? 'Se sumaron ' + pags(r.agregadas) + '.\n' : '') + 'No se pudo abrir:\n' + r.errores.join('\n');
    if (nuevo) return llave && fs.length === 1 ? llave.replace('Uno tenía', 'Este PDF tenía') : llave;
    return 'Se ' + (r.agregadas === 1 ? 'sumó ' : 'sumaron ') + pags(r.agregadas) + ' al final.' + (llave && '\n' + llave);
  });
}
$('abrir').onclick = $('agregar').onclick = () => { if (!P.trabajando) $('archivos').click(); };
$('archivos').onchange = e => { const l = [...e.target.files]; e.target.value = ''; abrirArchivos(l); };
const traeArchivos = e => 'entro' in document.documentElement.dataset && e.dataTransfer?.types.includes('Files');
let arrastres = 0;
addEventListener('dragenter', e => { if (traeArchivos(e)) { arrastres++; $('app').classList.add('sobre'); } });
addEventListener('dragleave', e => { if (traeArchivos(e) && --arrastres <= 0) { arrastres = 0; $('app').classList.remove('sobre'); } });
addEventListener('dragover', e => { if (traeArchivos(e)) e.preventDefault(); });
addEventListener('drop', e => { if (!traeArchivos(e)) return; e.preventDefault(); arrastres = 0; $('app').classList.remove('sobre'); abrirArchivos(e.dataTransfer.files); });

$('cerrar').onclick = async () => {
  if (P.trabajando) return;
  if (D.sucio && !await preguntar({ titulo: 'Hay cambios sin guardar', texto: 'Si cerrás ahora se pierden. Tus archivos originales siguen como estaban.', si: 'Cerrar sin guardar', no: 'Seguir trabajando' })) return;
  P.elegidas.clear(); P.activa = 0; minis.clear(); avisar(''); compartido = null;
  D.cerrar(); Clave.olvidar(); verModo('completar'); verTab('paginas');
};

/* ---------- pestañas ---------- */
const tabs = [...document.querySelectorAll('[data-t]')];
function verTab(t) {
  if (t !== P.tab && !P.trabajando) avisar('');
  P.tab = t;
  tabs.forEach(b => b.setAttribute('aria-selected', b.dataset.t === t));
  for (const k of ['paginas', 'firmar', 'marcas', 'form', 'partes']) $('t-' + k).hidden = k !== t;
  $('modoform').hidden = t !== 'form';
  $('t-campos').hidden = !armando(); if (armando()) $('t-form').hidden = true;
  $('dos').hidden = t !== 'firmar' && t !== 'marcas' && !armando();
  soltarHoja();
  refrescar();
  if (t === 'form' && !armando()) mostrarFormularios();
  if (t === 'partes') { mostrarDatos(); Margenes.muestra(); Clave.mostrar(); }
}
const armando = () => P.tab === 'form' && P.modoForm === 'armar';
function verModo(m) {
  P.modoForm = m;
  $('modoform').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
  verTab('form');
}
$('modoform').onclick = e => { const b = e.target.closest('button'); if (b && !P.trabajando) verModo(b.dataset.m); };
tabs.forEach((b, i) => {
  b.onclick = () => verTab(b.dataset.t);
  b.onkeydown = e => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) { const x = tabs[(i + d + tabs.length) % tabs.length]; x.focus(); x.click(); }
  };
});

/* ---------- miniaturas ---------- */
const minis = new Map(); // «fuente:página:giro» → miniatura ya dibujada
let filaMinis = Promise.resolve();
const tarjetas = new Map();
const mirador = new IntersectionObserver(es => es.forEach(e => {
  const t = tarjetas.get(e.target.dataset.id);
  if (!t) return;
  t.visible = e.isIntersecting;
  if (t.visible) pintarMini(t);
  else { t.canvas.width = t.canvas.height = 0; t.pintada = ''; }
}), { rootMargin: '400px' });

async function imagenMini(p) {
  const k = p.src + ':' + p.idx + ':' + p.rot + D.firmaDe(p);
  if (minis.has(k)) { const v = minis.get(k); minis.delete(k); minis.set(k, v); return v; }
  const m = await D.medidas(p), h = await D.hojaVista(p), c = document.createElement('canvas');
  const e = 176 * Math.min(2, devicePixelRatio || 1) / Math.max(m.w, m.h), v = h.getViewport({ scale: e, rotation: m.giro });
  c.width = Math.max(1, Math.round(v.width)); c.height = Math.max(1, Math.round(v.height));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  await h.render({ canvasContext: x, viewport: v }).promise;
  const r = { canvas: c, m, escala: e };
  minis.set(k, r);
  if (minis.size > 90) minis.delete(minis.keys().next().value);
  return r;
}
function pintarMini(t) {
  if (!t.visible || t.enCola) return;
  t.enCola = true;
  filaMinis = filaMinis.then(async () => {
    t.enCola = false;
    const p = D.estado.paginas.find(x => x.id === t.id);
    if (!t.visible || !p || P.tab !== 'paginas') return;
    const r = await imagenMini(p), capas = D.capas(p, r.m), firma = p.src + p.idx + p.rot + D.firmaDe(p) + JSON.stringify(capas);
    if (t.pintada === firma) return;
    t.canvas.width = r.canvas.width; t.canvas.height = r.canvas.height;
    const x = t.canvas.getContext('2d');
    x.drawImage(r.canvas, 0, 0);
    await D.dibujarCapas(x, capas, r.escala);
    t.pintada = firma;
  }).catch(e => console.warn('No se pudo dibujar una página', e));
}
function nuevaTarjeta(p) {
  const canvas = crear('canvas'), num = crear('b'), origen = crear('small');
  const el = crear('div', { className: 'hoja', tabIndex: 0, draggable: true }, crear('div', { className: 'mini' }, canvas), num, origen);
  el.dataset.id = p.id; el.setAttribute('role', 'button');
  const t = { id: p.id, el, canvas, num, origen, pintada: '', visible: false };
  tarjetas.set(p.id, t); mirador.observe(el);
  return t;
}
function dibujarHojas() {
  const ps = D.estado.paginas, varias = new Set(ps.map(p => p.src)).size > 1;
  const vivas = new Set(ps.map(p => p.id));
  for (const [id, t] of tarjetas) if (!vivas.has(id)) { mirador.unobserve(t.el); t.el.remove(); tarjetas.delete(id); }
  const enfocada = document.activeElement?.dataset?.id;
  ps.forEach((p, i) => {
    const t = tarjetas.get(p.id) || nuevaTarjeta(p), nombre = D.fuentes.get(p.src).nombre;
    t.num.textContent = i + 1;
    t.origen.textContent = varias ? nombre : ''; t.origen.title = nombre; t.origen.hidden = !varias;
    t.el.setAttribute('aria-label', 'Página ' + (i + 1));
    t.el.setAttribute('aria-pressed', P.elegidas.has(p.id));
    if ($('hojas').children[i] !== t.el) $('hojas').insertBefore(t.el, $('hojas').children[i] || null);
    pintarMini(t);
  });
  if (enfocada && document.activeElement?.dataset?.id !== enfocada) tarjetas.get(enfocada)?.el.focus({ preventScroll: true });
}

/* ---------- elegir páginas ---------- */
const elegidas = () => D.estado.paginas.filter(p => P.elegidas.has(p.id));
function tocarHoja(id, conMayus) {
  const ids = D.estado.paginas.map(p => p.id), i = ids.indexOf(id), u = ids.indexOf(P.ultima);
  if (conMayus && u >= 0) ids.slice(Math.min(i, u), Math.max(i, u) + 1).forEach(x => P.elegidas.add(x));
  else P.elegidas.has(id) ? P.elegidas.delete(id) : P.elegidas.add(id);
  P.ultima = id; P.activa = i;
  refrescar();
}
$('hojas').onclick = e => { const h = e.target.closest('.hoja'); if (h) tocarHoja(h.dataset.id, e.shiftKey); };
$('hojas').onkeydown = e => { const h = e.target.closest('.hoja'); if (h && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); tocarHoja(h.dataset.id, e.shiftKey); } };
$('todas').onclick = () => { D.estado.paginas.forEach(p => P.elegidas.add(p.id)); $('rango').value = ''; refrescar(); };
$('ninguna').onclick = () => { P.elegidas.clear(); $('rango').value = ''; refrescar(); };

// «1-3, 5» → [[1,3],[5,5]]. Da error si algo no se entiende.
function leerPartes(txt, n) {
  const partes = txt.split(/[,;]+/).map(s => s.trim()).filter(Boolean).map(s => {
    const m = s.match(/^(\d+)(?:\s*(?:-|–|a)\s*(\d+))?$/);
    if (!m) throw new Error('No entiendo «' + s + '». Escribí, por ejemplo, 1-3, 5.');
    const a = +m[1], b = +(m[2] || m[1]);
    if (a < 1 || b > n || a > b) throw new Error('«' + s + '» no va: el documento tiene ' + pags(n) + '.');
    return [a, b];
  });
  if (!partes.length) throw new Error('Escribí qué páginas, por ejemplo 1-3, 5.');
  return partes;
}
$('rango').onchange = () => {
  if (!$('rango').value.trim()) return;
  try {
    const ps = D.estado.paginas, partes = leerPartes($('rango').value, ps.length);
    P.elegidas.clear();
    partes.forEach(([a, b]) => ps.slice(a - 1, b).forEach(p => P.elegidas.add(p.id)));
    refrescar();
  } catch (e) { avisar(e.message); }
};

/* ---------- cambiar páginas ---------- */
function moverElegidas(ids, destino) { // destino: lugar en la lista sin las elegidas
  D.cambiar(e => {
    const van = e.paginas.filter(p => ids.has(p.id)), resto = e.paginas.filter(p => !ids.has(p.id));
    resto.splice(destino, 0, ...van); e.paginas = resto;
  });
}
const ACCIONES = {
  izq: () => D.cambiar(e => e.paginas.forEach(p => { if (P.elegidas.has(p.id)) p.rot = (p.rot + 270) % 360; })),
  der: () => D.cambiar(e => e.paginas.forEach(p => { if (P.elegidas.has(p.id)) p.rot = (p.rot + 90) % 360; })),
  antes: () => correr(-1),
  despues: () => correr(1),
  async mover() {
    const s = elegidas(), n = D.estado.paginas.length, tope = n - s.length + 1;
    const a = await preguntar({ titulo: s.length === 1 ? 'Mover la página' : 'Mover ' + pags(s.length), texto: (s.length === 1 ? 'Qué número de página va a ser' : 'En qué número empieza el grupo') + ' (de 1 a ' + tope + ').', si: 'Mover', numero: 1, maximo: tope });
    if (a !== null) moverElegidas(new Set(P.elegidas), Math.max(1, Math.min(tope, Math.round(a) || 1)) - 1);
  },
  enderezar() {
    const s = elegidas();
    if (s.length > 1) { avisar('Para enderezar, elegí una sola página.'); return; }
    enderezarPagina(s[0]);
  },
  recortar: () => Margenes.abrir(elegidas()),
  aparte: () => tarea('Armando el PDF…', async () => {
    const s = elegidas(), n = await guardarUno(await D.armar(s), nombreCorto() + ' - parte.pdf');
    return n && 'Guardado: ' + n + ', con ' + pags(s.length) + '.';
  }),
  ver() { P.activa = D.estado.paginas.findIndex(p => P.elegidas.has(p.id)); verTab('firmar'); },
  borrar() {
    const s = elegidas().length;
    if (s === D.estado.paginas.length) { avisar('No se pueden borrar todas las páginas. Para empezar de nuevo, tocá la cruz de arriba.'); return; }
    D.cambiar(e => { e.paginas = e.paginas.filter(p => !P.elegidas.has(p.id)); });
    avisar((s === 1 ? 'Se borró 1 página' : 'Se borraron ' + pags(s)) + '. Podés deshacerlo con la flecha de arriba.');
  }
};
function correr(d) {
  D.cambiar(e => {
    const l = e.paginas, van = p => P.elegidas.has(p.id);
    const orden = [...l.keys()]; if (d > 0) orden.reverse();
    for (const i of orden) { const j = i + d; if (j >= 0 && j < l.length && van(l[i]) && !van(l[j])) [l[i], l[j]] = [l[j], l[i]]; }
  });
}
$('acciones').onclick = e => { const b = e.target.closest('[data-a]'); if (b && !P.trabajando) ACCIONES[b.dataset.a](); };

// Arrastrar para ordenar: con el mouse, o manteniendo apretado en Android.
let llevando = null;
const sacarMarcas = () => document.querySelectorAll('.entra-antes,.entra-despues').forEach(x => x.classList.remove('entra-antes', 'entra-despues'));
$('hojas').addEventListener('dragstart', e => {
  const h = e.target.closest?.('.hoja'); if (!h) return;
  llevando = P.elegidas.has(h.dataset.id) ? new Set(P.elegidas) : new Set([h.dataset.id]);
  e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', '');
});
$('hojas').addEventListener('dragover', e => {
  if (!llevando) return;
  e.preventDefault(); sacarMarcas();
  const h = e.target.closest('.hoja'); if (!h || llevando.has(h.dataset.id)) return;
  const r = h.getBoundingClientRect(); h.classList.add(e.clientX < r.left + r.width / 2 ? 'entra-antes' : 'entra-despues');
});
$('hojas').addEventListener('drop', e => {
  if (!llevando) return;
  e.preventDefault();
  const h = $('hojas').querySelector('.entra-antes,.entra-despues');
  if (h) {
    const resto = D.estado.paginas.filter(p => !llevando.has(p.id));
    moverElegidas(llevando, resto.findIndex(p => p.id === h.dataset.id) + (h.classList.contains('entra-despues') ? 1 : 0));
  }
  sacarMarcas(); llevando = null;
});
$('hojas').addEventListener('dragend', () => { sacarMarcas(); llevando = null; });

/* ---------- formularios ---------- */
let turnoForm = 0;
async function mostrarFormularios() {
  const turno = ++turnoForm, caja = $('formularios'), fs = D.conFormulario(), nuevos = D.camposCreados();
  const recien = nuevos ? [crear('section', { className: 'tarjeta' }, crear('h2', { textContent: nuevos === 1 ? 'Creaste 1 campo' : 'Creaste ' + nuevos + ' campos' }),
    crear('p', { className: 'hint', textContent: 'Guardá el PDF y quien lo reciba lo completa en su lector. Si lo querés completar vos ahora, primero se fija todo lo que hiciste.' }),
    crear('button', { type: 'button', className: 'btn main', textContent: 'Completarlo ahora', onclick: () => tarea('Preparando…', async () => { P.elegidas.clear(); await D.fijar(); mostrarFormularios(); return ''; }) }))] : [];
  if (!fs.length && nuevos) { caja.replaceChildren(...recien); return; }
  if (!fs.length) {
    caja.replaceChildren(crear('section', { className: 'tarjeta' }, crear('h2', { textContent: 'Este PDF no tiene campos para completar' }),
      crear('p', { className: 'hint', textContent: 'Podés agregarle campos para que otros lo completen, o escribir vos directamente en la hoja.' }),
      crear('button', { type: 'button', className: 'btn', textContent: 'Crear campos', onclick: () => verModo('armar') }),
      crear('button', { type: 'button', className: 'btn main', textContent: 'Escribir en la hoja', onclick: () => verTab('firmar') })));
    return;
  }
  const armadas = await Promise.all(fs.map(async f => {
    let campos;
    try { campos = await D.leerFormulario(f); }
    catch (e) { return crear('p', { className: 'hint', textContent: 'No se pudo leer el formulario de «' + f.nombre + '».' }); }
    const cambios = {}, form = crear('form', { className: 'tarjeta' }, crear('h2', { textContent: f.nombre }));
    for (const c of campos) {
      let ctrl;
      if (c.tipo === 'tilde') ctrl = crear('input', { type: 'checkbox', checked: c.valor });
      else if (c.tipo === 'largo') ctrl = crear('textarea', { rows: 3, value: c.valor });
      else if (c.tipo === 'texto') ctrl = crear('input', { type: 'text', value: c.valor, autocomplete: 'off' });
      else if (c.tipo === 'lista') { ctrl = crear('select', {}, crear('option', { value: '', textContent: '' }), ...c.opciones.map(o => crear('option', { value: o, textContent: o }))); ctrl.value = c.valor; }
      else if (c.tipo === 'varias') {
        const caja = crear('fieldset', { className: 'varias', disabled: c.bloqueado }, crear('legend', { textContent: c.rotulo }),
          ...c.opciones.map(o => crear('label', { className: 'chk' }, crear('input', { type: 'checkbox', value: o, checked: c.valor.includes(o) }), o)));
        caja.oninput = () => { cambios[c.nombre] = [...caja.querySelectorAll(':checked')].map(x => x.value); };
        form.append(caja); continue;
      } else continue; // firmas digitales y botones no se completan acá
      if (c.maximo) ctrl.maxLength = c.maximo;
      ctrl.disabled = c.bloqueado;
      ctrl.oninput = () => { cambios[c.nombre] = c.tipo === 'tilde' ? ctrl.checked : ctrl.value; };
      form.append(c.tipo === 'tilde' ? crear('label', { className: 'chk' }, ctrl, c.rotulo) : crear('label', { className: 'campo' }, crear('span', { textContent: c.rotulo }), ctrl));
    }
    const fijar = crear('input', { type: 'checkbox' });
    form.append(crear('label', { className: 'chk' }, fijar, 'Dejarlo fijo: después nadie puede cambiar las respuestas'),
      crear('button', { type: 'submit', className: 'btn main', textContent: 'Completar' }));
    form.onsubmit = e => {
      e.preventDefault();
      const feos = [...new Set(Object.values(cambios).filter(v => typeof v === 'string').flatMap(D.raros))];
      if (feos.length) { avisar('Estos signos no se pueden usar en el PDF: ' + feos.join(' ')); return; }
      if (!Object.keys(cambios).length && !fijar.checked) { avisar('Todavía no cambiaste ningún campo.'); return; }
      tarea('Completando…', async () => { await D.completar(f, cambios, fijar.checked); mostrarFormularios(); return 'Formulario completado. Acordate de guardar el PDF.'; });
    };
    return form;
  }));
  if (turno === turnoForm) caja.replaceChildren(...recien, ...armadas);
}

/* ---------- separar, imágenes, peso y datos ---------- */
const unoDe = (caja, alElegir) => caja.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  caja.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); alElegir?.(b);
});
const elegido = caja => caja.querySelector('[aria-pressed=true]').dataset;
unoDe($('sepmodo'), b => { $('separtes').hidden = b.dataset.m !== 'rangos'; });
unoDe($('peso'));

$('separar').onclick = () => tarea('Separando…', async () => {
  const ps = D.estado.paginas, n = ps.length, modo = elegido($('sepmodo')).m, dig = String(n).length, z = x => String(x).padStart(dig, '0');
  let grupos;
  if (modo === 'todas') grupos = ps.map((p, i) => ({ ps: [p], nombre: ' - pág ' + z(i + 1) }));
  else if (modo === 'rangos') grupos = leerPartes($('seprangos').value, n).map(([a, b]) => ({ ps: ps.slice(a - 1, b), nombre: a === b ? ' - pág ' + z(a) : ' - págs ' + z(a) + ' a ' + z(b) }));
  else {
    const m = new Map(); ps.forEach(p => m.set(p.src, [...(m.get(p.src) || []), p]));
    grupos = [...m].map(([s, l]) => ({ ps: l, entero: D.fuentes.get(s).nombre.replace(/\.[^.]+$/, '') }));
  }
  const archivos = [], cargados = new Map();
  for (const g of grupos) {
    avisar('Separando… ' + (archivos.length + 1) + ' de ' + grupos.length, true);
    archivos.push({ nombre: (g.entero ? nombreLimpio(g.entero) : nombreCorto() + g.nombre) + '.pdf', blob: await D.armar(g.ps, { cargados }) });
  }
  const r = await guardarVarios(archivos, nombreCorto() + ' - separado');
  return r && 'Listo: ' + r + '.';
});

$('aimagenes').onclick = () => tarea('Pasando a imágenes…', async () => {
  const ps = $('imgcuales').value === 'elegidas' ? elegidas() : D.estado.paginas;
  if (!ps.length) throw new Error('No hay páginas elegidas. Elegilas en «Páginas».');
  const ext = $('imgfmt').value, ppp = +$('imgppp').value, dig = String(D.estado.paginas.length).length;
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(await (await D.completo()).arrayBuffer()), isEvalSupported: false }).promise;
  const archivos = [];
  try {
    for (const p of ps) {
      const i = D.estado.paginas.indexOf(p);
      avisar('Pasando a imágenes… ' + (archivos.length + 1) + ' de ' + ps.length, true);
      const h = await doc.getPage(i + 1), v1 = h.getViewport({ scale: 1 });
      const v = h.getViewport({ scale: Math.min(ppp / 72, 8000 / Math.max(v1.width, v1.height)) });
      const c = crear('canvas', { width: Math.round(v.width), height: Math.round(v.height) }), x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      await h.render({ canvasContext: x, viewport: v }).promise;
      const blob = await new Promise(ok => c.toBlob(ok, TIPOS[ext], 0.9));
      c.width = c.height = 0;
      if (!blob) throw new Error('La página ' + (i + 1) + ' es demasiado grande para este equipo. Probá con «Liviana».');
      archivos.push({ nombre: nombreCorto() + ' - pág ' + String(i + 1).padStart(dig, '0') + '.' + ext, blob });
    }
  } finally { doc.destroy(); }
  const r = await guardarVarios(archivos, nombreCorto() + ' - imágenes');
  return r && 'Listo: ' + r + '.';
});

$('achicar').onclick = () => tarea('Achicando…', async () => {
  const [lado, calidad] = elegido($('peso')).p.split(',').map(Number), antes = await D.completo();
  const despues = await D.achicar(antes, lado, calidad, (i, n) => avisar('Achicando… imagen ' + i + ' de ' + n, true));
  avisar('');
  if (despues.size > antes.size * 0.95) return 'Este PDF ya es liviano (' + peso(antes.size) + ') y no se pudo achicar más.';
  if (!await preguntar({ titulo: 'Bajó de ' + peso(antes.size) + ' a ' + peso(despues.size), texto: 'Se guarda como un archivo aparte. Revisá que se lea bien antes de mandarlo.', si: 'Guardar' })) return '';
  const n = await guardarUno(despues, nombreCorto() + ' - liviano.pdf');
  return n && 'Guardado: ' + n + '.';
});

const camposDatos = [...document.querySelectorAll('[data-d]')];
let turnoDatos = 0;
async function mostrarDatos() {
  const turno = ++turnoDatos;
  if (!D.estado.paginas.length) return;
  const d = await D.datos();
  if (turno === turnoDatos) camposDatos.forEach(c => { if (c !== document.activeElement) c.value = d[c.dataset.d]; });
}
camposDatos.forEach(c => { c.oninput = () => {
  const d = Object.fromEntries(camposDatos.map(x => [x.dataset.d, x.value]));
  turnoDatos++;
  D.cambiar(e => { e.datos = d; }, 'datos-' + c.dataset.d);
}; });

/* ---------- todo junto ---------- */
function refrescar() {
  const ps = D.estado.paginas, n = ps.length, vivas = new Set(ps.map(p => p.id));
  for (const id of P.elegidas) if (!vivas.has(id)) P.elegidas.delete(id);
  P.activa = Math.max(0, Math.min(P.activa, n - 1));
  $('app').classList.toggle('vacio', !n);
  if ($('nombre') !== document.activeElement) $('nombre').value = D.estado.nombre;
  $('atras').disabled = !D.puedeDeshacer; $('adelante').disabled = !D.puedeRehacer;
  const s = P.elegidas.size, enPaginas = P.tab === 'paginas';
  $('acciones').hidden = !s; $('app').classList.toggle('conacciones', enPaginas && s > 0);
  document.body.classList.toggle('conacciones', enPaginas && s > 0);
  $('cuenta').textContent = s ? (s === 1 ? '1 elegida' : s + ' elegidas') + ' de ' + n : pags(n) + '. Tocá las que quieras cambiar.';
  if (s) {
    const van = ps.map(p => P.elegidas.has(p.id));
    const alPrincipio = van.slice(0, s).every(Boolean), alFinal = van.slice(n - s).every(Boolean), b = a => $('acciones').querySelector(`[data-a=${a}]`);
    b('antes').disabled = alPrincipio; b('despues').disabled = alFinal; b('mover').disabled = s === n; b('ver').disabled = s !== 1;
  }
  if (enPaginas) dibujarHojas();
  if (!$('dos').hidden && n) refrescarHoja();
}
function volverUno(fn) {
  if (P.trabajando) return;
  const sigue = ['corregir', 'propias'].includes(H.uso) ? H.uso : null;
  soltarHoja(); fn(); if (sigue && D.estado.paginas.length) usar(sigue); refrescar();
  if (P.tab === 'form' && !armando()) mostrarFormularios();
  if (P.tab === 'partes') { mostrarDatos(); Margenes.muestra(); Clave.mostrar(); }
  if (P.tab === 'marcas') mostrarMarcas();
}
$('atras').onclick = () => volverUno(D.deshacer);
$('adelante').onclick = () => volverUno(D.rehacer);
addEventListener('keydown', e => {
  if (!D.estado.paginas.length || document.querySelector('dialog[open]')) return;
  const escribiendo = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !/^(range|checkbox)$/.test(e.target.type), k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); $('guardar').click(); }
  else if (escribiendo) return;
  else if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); (e.shiftKey ? $('adelante') : $('atras')).click(); }
  else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); $('adelante').click(); }
  else if (P.tab === 'paginas' && k === 'delete' && P.elegidas.size) ACCIONES.borrar();
  else teclaHoja(e);
});

async function arrancar() {
  D.alCambiar(refrescar);
  let avisado = false;
  D.alFallarCopia = f => { if (f && !avisado) avisar('No hay lugar en este equipo para la copia de respaldo. Guardá el PDF antes de cerrar.'); avisado = f; };
  await D.listo;
  prepararHoja();
  refrescar();
  if (await D.retomar()) avisar('Seguís donde habías dejado: había cambios sin guardar.');
  Portal.recibir({ que: 'Traer a Editar PDF', sirve: /\.(pdf|jpe?g|png|webp|gif|bmp)$/i, elegir: () => $('archivos').click(), alTraer: async l => {
    if (D.estado.paginas.length && !await preguntar({ titulo: 'Hay un trabajo sin guardar', texto: 'Si seguís, lo que traés se suma al final de ese PDF. Para abrirlo aparte, cancelá, guardá o cerrá el que está, y mandalo de nuevo desde el Explorador.', si: 'Sumar al final', no: 'Cancelar' })) return;
    abrirArchivos(l);
  } });
}
