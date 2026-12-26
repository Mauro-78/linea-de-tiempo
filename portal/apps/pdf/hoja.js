// Una página en grande: firmar, escribir, marcar, tapar, y números y marca de agua.
const H = { varias: new Set(), zoom: 1, obj: null, uso: null, turno: 0, dibujo: null, m: null, escala: 1, fondo: null, color: { resaltar: '#ffe45c', subrayar: '#d32f2f', dibujar: '#1a3f9c', flecha: '#d32f2f' }, grosor: { resaltar: 16, subrayar: 1.5, dibujar: 2, flecha: 2 } };
const TINTAS = [['#ffe45c', 'Amarillo'], ['#a5e887', 'Verde claro'], ['#ffb3d1', 'Rosa'], ['#d32f2f', 'Rojo'], ['#1a3f9c', 'Azul'], ['#2f7d32', 'Verde'], ['#111111', 'Negro']];
const DECIR = {
  campo: 'Tocá la hoja donde va, o arrastrá para darle el tamaño.', 'c-casilla': 'Tocá la hoja donde va la casilla.', 'c-opcion': 'Tocá la hoja donde va la primera opción.',
  texto: 'Tocá en la hoja el lugar donde va el texto.', nota: 'Tocá en la hoja el lugar donde va la nota.',
  resaltar: 'Elegí el ancho y arrastrá por el medio del renglón.', subrayar: 'Arrastrá por debajo del texto.', dibujar: 'Dibujá sobre la hoja.', flecha: 'Arrastrá desde donde empieza hasta donde apunta.',
  propias: 'Buscando las imágenes…', varias: 'Tocá de a una las cosas que agregaste, o arrastrá un recuadro que las toque.', copiar: 'Marcá el texto que quieras copiar.', corregir: 'Leyendo el texto…',
  tapar: 'Arrastrá sobre los datos a ocultar. Al guardar, esta página pasa a ser una imagen, y lo tapado no se puede recuperar.'
};
// Los campos se tocan en «Crear campos», y lo demás en «Firmar y escribir».
const editando = () => P.tab === 'firmar' || armando();
const conPropias = () => H.uso === 'propias'; // se están eligiendo las imágenes que ya trae el PDF
const conLetras = () => H.uso === 'corregir'; // se está eligiendo el renglón que se quiere corregir
const seToca = o => editando() && o.tipo !== 'propia' && o.tipo !== 'letra' && !conPropias() && !conLetras() && (o.tipo === 'campo') === armando();
const pagina = () => D.estado.paginas[P.activa];
const conVarias = () => H.uso === 'varias', delGrupo = () => conVarias() ? pagina().objs.filter(o => H.varias.has(o.id) && seToca(o)) : [];
const claveHoja = p => p.src + ':' + p.idx;
const halladas = () => H.propias?.de === claveHoja(pagina()) ? H.propias.lista : [];
// Las imágenes del PDF como están ahora. Una que todavía no se cambió no está en la página: sale de lo hallado.
const propias = () => { const ya = new Map(pagina().objs.filter(o => o.tipo === 'propia').map(o => [o.k, o])); return halladas().map(i => ya.get(i.k) || i).filter(o => !o.borrada); };
// Los renglones de la página, cada uno con lo que dice ahora.
const renglon = k => H.renglones?.de === claveHoja(pagina()) ? H.renglones.lista.find(r => r.k === k) : undefined;
const letras = () => {
  if (H.renglones?.de !== claveHoja(pagina())) return [];
  const ya = new Map(pagina().objs.filter(o => o.tipo === 'letra').map(o => [o.k, o]));
  return H.renglones.lista.map(r => ya.get(r.k) || { id: 'letra' + r.k, tipo: 'letra', k: r.k, de: r.txt, txt: r.txt, alin: 'i', usa: null, cx: r.cx, cy: r.cy, w: r.w, h: r.h, ang: r.ang });
};
const objeto = () => pagina()?.objs.find(o => o.id === H.obj && !o.borrada) || (conLetras() && pagina() ? letras().find(o => o.id === H.obj) : undefined) || (conPropias() && pagina() ? propias().find(o => o.id === H.obj) : undefined);
const cambiarObjeto = (fn, clave) => {
  const id = H.obj;
  D.cambiar(() => {
    let o = objeto(); if (!o) return;
    if ((o.tipo === 'propia' || o.tipo === 'letra') && !pagina().objs.includes(o)) { o = structuredClone(o); pagina().objs.push(o); }
    fn(o);
  }, clave && clave + id);
};

/* ---------- dibujar la página ---------- */
async function refrescarHoja() {
  const turno = ++H.turno, p = pagina(), n = D.estado.paginas.length;
  $('cual').textContent = 'Página ' + (P.activa + 1) + ' de ' + n;
  $('ant').disabled = P.activa === 0; $('sig').disabled = P.activa === n - 1;
  $('menos').disabled = H.zoom <= 1; $('mas').disabled = H.zoom >= 4;
  const m = await D.medidas(p);
  if (turno !== H.turno) return;
  const mesa = $('mesa'), borde = parseFloat(getComputedStyle(mesa).paddingLeft) * 2 + 2;
  const e = Math.max(0.05, Math.min((mesa.clientWidth - borde) / m.w, (mesa.clientHeight - borde) / m.h)) * H.zoom;
  H.m = m; H.escala = e;
  $('papel').style.width = m.w * e + 'px'; $('papel').style.height = m.h * e + 'px';
  // Más de 4096 puntos no entra en la memoria de algunos celulares.
  const d = Math.min(devicePixelRatio || 1, 4096 / (Math.max(m.w, m.h) * e)), an = Math.round(m.w * e * d), al = Math.round(m.h * e * d);
  if (conPropias() && H.propias?.de !== claveHoja(p)) buscarPropias(p);
  if (conLetras() && H.renglones?.de !== claveHoja(p)) buscarRenglones(p);
  mostrarObjeto(); ponerCajas(); mostrarMuestra(); ponerLetras(p, m, e);
  const firma = D.firmaDe(p), base = [p.src, p.idx, m.giro, an, firma].join();
  // Mientras se dibuja con la nitidez nueva, sirve la misma página que ya estaba, estirada.
  if (H.fondo && [H.fondo.src, H.fondo.idx, H.fondo.giro].join() !== [p.src, p.idx, m.giro].join()) H.fondo = null;
  await pintarHoja(p, m, e * d, an, al, turno);
  if (base === H.fondo?.base || turno !== H.turno) return;
  // Cambiar una imagen del PDF obliga a dibujar la página de nuevo: se espera a que termine el movimiento.
  if (H.fondo && H.fondo.firma !== firma) {
    if (gesto) return;
    await new Promise(ok => setTimeout(ok, 150));
    if (turno !== H.turno) return;
  }
  const hv = await D.hojaVista(p);
  if (turno !== H.turno) return;
  H.dibujo?.cancel();
  const c = crear('canvas', { width: an, height: al }), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, an, al);
  const t = H.dibujo = hv.render({ canvasContext: x, viewport: hv.getViewport({ scale: e * d, rotation: m.giro }) });
  try { await t.promise; } catch (err) { if (err.name === 'RenderingCancelledException') return; throw err; }
  const actual = pagina();
  if (!actual || actual.src !== p.src || actual.idx !== p.idx || actual.rot !== p.rot || D.firmaDe(actual) !== firma) return;
  H.fondo = { canvas: c, base, firma, propias: structuredClone(p.objs.filter(o => o.tipo === 'propia')), src: p.src, idx: p.idx, giro: m.giro };
  await pintarHoja(actual, m, e * d, an, al);
}
// La página y lo que lleva encima van en el mismo dibujo, para que el resaltador deje ver el texto.
async function pintarHoja(p, m, escala, an, al, turno = H.turno) {
  const c = crear('canvas', { width: an, height: al }), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, an, al);
  if (H.fondo) { x.drawImage(H.fondo.canvas, 0, 0, an, al); if (H.fondo.firma !== D.firmaDe(p)) await adelantar(x, p, m, escala); }
  await D.dibujarCapas(x, D.capas(p, m), escala);
  if (turno !== H.turno) return;
  const e = $('vista'); e.width = an; e.height = al; e.getContext('2d').drawImage(c, 0, 0);
}
// Mientras se mueve una imagen del PDF se muestra una copia de cómo va a quedar, y el lugar de antes se ve apagado.
async function adelantar(x, p, m, escala) {
  const antes = new Map(H.fondo.propias.map(o => [o.k, o])), ahora = new Map(p.objs.filter(o => o.tipo === 'propia').map(o => [o.k, o]));
  const enCaja = o => { const [cx, cy] = D.alFinal(o.cx, o.cy, p.rot, m.W, m.H); return new DOMMatrix().translate(cx, cy).rotate(o.ang + p.rot).scale(o.w, o.h); };
  const cambios = [...new Set([...antes.keys(), ...ahora.keys()])].map(k => {
    const uno = ahora.get(k) || antes.get(k);
    return [antes.get(k) || { ...uno, ...uno.orig, rec: undefined, borrada: false }, ahora.get(k) || { ...uno, ...uno.orig, rec: undefined, borrada: false }];
  }).filter(([a, b]) => ['cx', 'cy', 'w', 'h', 'ang', 'rec', 'borrada'].some(k => (a[k] || 0) !== (b[k] || 0)));
  for (const [, b] of cambios) if (b.rec) await D.dibujarCapas(crear('canvas').getContext('2d'), [{ tipo: 'img', rec: b.rec, x: 0, y: 0, w: 1, h: 1, ang: 0 }], 1);
  for (const [a] of cambios) if (!a.borrada) { x.save(); x.scale(escala, escala); const t = enCaja(a); x.transform(t.a, t.b, t.c, t.d, t.e, t.f); x.fillStyle = 'rgba(255,255,255,.7)'; x.fillRect(-0.5, -0.5, 1, 1); x.restore(); }
  for (const [a, b] of cambios) {
    if (b.borrada) continue;
    const t = enCaja(b);
    x.save(); x.scale(escala, escala); x.transform(t.a, t.b, t.c, t.d, t.e, t.f);
    if (b.rec) x.drawImage(D.recursos.get(b.rec).dibujo, -0.5, -0.5, 1, 1);
    else if (!a.borrada && !a.rec) {
      x.beginPath(); x.rect(-0.5, -0.5, 1, 1); x.clip();
      const v = enCaja(a).inverse(); x.transform(v.a, v.b, v.c, v.d, v.e, v.f);
      x.drawImage(H.fondo.canvas, 0, 0, m.w, m.h);
    }
    x.restore();
  }
}
async function buscarPropias(p) {
  const de = claveHoja(p);
  H.propias = { de, lista: [] };
  let lista = [];
  try { lista = await D.imagenesDe(p); } catch (e) { console.warn('No se pudieron leer las imágenes de la página', e); }
  if (H.propias.de !== de) return;
  H.propias = { de, lista, listo: true };
  if (conPropias()) refrescarHoja();
}
async function buscarRenglones(p) {
  const de = claveHoja(p); H.renglones = { de, lista: [] };
  let lista = [];
  try { lista = await D.renglonesDe(p); } catch (e) { console.warn('No se pudo leer el texto de la página', e); }
  if (H.renglones.de !== de) return;
  H.renglones = { de, lista, listo: true };
  if (conLetras()) refrescarHoja();
}
function decirLetras(o) {
  const v = H.renglones?.de === claveHoja(pagina()) && H.renglones.listo;
  $('firmarmsg').textContent = !v ? DECIR.corregir : o ? '' : H.renglones.lista.length ? 'Tocá el renglón que quieras corregir.' : 'Esta página no tiene texto para corregir. Si es un papel escaneado, primero tocá «Reconocer el texto» en «Separar y convertir».';
}
function mostrarLetra(o) {
  const r = renglon(o.k); if (!r) return;
  if ($('ltxt') !== document.activeElement || $('ltxt').value !== o.txt) $('ltxt').value = o.txt;
  $('lalin').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === o.alin));
  const s = o.txt === o.de ? null : Textos.resolver(r, o.txt, o.alin);
  $('lmsg').textContent = !s ? 'Cambiá lo que haga falta. Lo de al lado se acomoda solo.' : !o.txt ? 'El renglón va a quedar vacío.'
    : [s.raros.length ? 'Estos signos no se pueden usar y no van a salir: ' + s.raros.join(' ') + '.' : '', s.usa ? 'Se escribe con la misma letra.' : 'El PDF no trae todas esas letras: se usa una parecida.', s.choca ? 'No entra en su lugar. Probá con «Mismo ancho» o acortalo.' : ''].filter(Boolean).join(' ');
  $('lvolver').disabled = !s; $('ltodas').hidden = !s || D.estado.paginas.length < 2;
}
const cambiarLetra = (fn, clave) => cambiarObjeto(o => { fn(o); const r = renglon(o.k); o.usa = r && o.txt !== o.de ? Textos.resolver(r, o.txt, o.alin).usa : null; }, clave);
// Un renglón que no se puede cambiar por dentro se tapa con el color del papel y se escribe encima.
async function escribirEncima(o, r) {
  const p = pagina(), m = H.m; let fondo = '#ffffff', tinta = '#111111';
  try {
    // Se mira el renglón ampliado: en chico, el borde de las letras aclara la tinta.
    const l = lugar(o), e = Math.min(4, 2400 / (l.x1 - l.x0)), w = Math.max(1, Math.ceil((l.x1 - l.x0) * e)), h = Math.max(1, Math.ceil((l.y1 - l.y0) * e)), x = crear('canvas', { width: w, height: h }).getContext('2d', { willReadFrequently: true }), hoja = await D.hojaVista(p);
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
    await hoja.render({ canvasContext: x, viewport: hoja.getViewport({ scale: e, rotation: m.giro, offsetX: -l.x0 * e, offsetY: -l.y0 * e }) }).promise;
    const d = x.getImageData(0, 0, w, h).data, veces = new Map(), hexa = v => '#' + v.map(n => Math.round(n).toString(16).padStart(2, '0')).join('');
    for (let i = 0; i < d.length; i += 4) { const k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4, v = veces.get(k) || [0, 0, 0, 0]; v[0]++; for (let j = 0; j < 3; j++) v[j + 1] += d[i + j]; veces.set(k, v); }
    const colores = [...veces.values()].map(v => [v[0], v.slice(1).map(n => n / v[0])]), papel = colores.sort((a, b) => b[0] - a[0])[0][1], lejos = q => Math.hypot(...q.map((n, i) => n - papel[i]));
    const max = Math.max(...colores.map(q => lejos(q[1]))), tintas = colores.filter(q => lejos(q[1]) > max * 0.75), n = tintas.reduce((s, q) => s + q[0], 0);
    fondo = hexa(papel); if (max > 60) tinta = hexa([0, 1, 2].map(i => tintas.reduce((s, q) => s + q[1][i] * q[0], 0) / n));
  } catch (e) { console.error(e); }
  if (!conLetras() || pagina() !== p) return; // mientras tanto cambió de página o de herramienta
  const id = D.nuevoId(), tam = Math.max(4, Math.round(r.tam * 2) / 2);
  usar(null); H.obj = id;
  D.cambiar(() => pagina().objs.push({ id, tipo: 'texto', txt: D.limpio(r.txt), tam, color: tinta, fondo, aire: 0.08, minimo: r.w, neg: false, cx: o.cx, cy: o.cy, ang: o.ang }));
  mostrarObjeto(); $('otxt').focus({ preventScroll: true });
  avisar('Este renglón es parte de una imagen o usa una letra especial. Se tapa con el color del papel y se escribe encima. Lo de abajo sigue en el archivo: para datos privados usá «Tapar datos».');
}
function decirPropias() {
  const listo = H.propias?.de === claveHoja(pagina()) && H.propias.listo, n = propias().length;
  $('comoestaban').hidden = !pagina().objs.some(o => o.tipo === 'propia');
  $('firmarmsg').textContent = !listo ? DECIR.propias : objeto() ? 'Arrastrala para moverla. Desde la esquina cambiás el tamaño.'
    : n ? (n === 1 ? 'Hay 1 imagen en esta página. Tocala para elegirla.' : 'Hay ' + n + ' imágenes en esta página. Tocá la que quieras cambiar.')
    : halladas().length ? 'No quedan imágenes en esta página.' : 'En esta página no hay imágenes para cambiar. Un logo dibujado con líneas no cuenta como imagen.';
}
function ponerCajas() {
  const p = pagina(), m = H.m, vistas = new Map([...$('cajas').children].map(c => [c.dataset.id, c]));
  // Las más grandes van primero, así una chica que está encima se puede tocar.
  for (const o of conPropias() ? propias().sort((a, b) => b.w * b.h - a.w * a.h) : conLetras() ? letras() : p.objs.filter(seToca)) {
    let c = vistas.get(o.id);
    if (!c) { c = crear('div', { className: 'caja' }, crear('i')); c.dataset.id = o.id; $('cajas').append(c); }
    vistas.delete(o.id);
    const [x, y] = D.alFinal(o.cx, o.cy, p.rot, m.W, m.H), d = D.medida(o), e = H.escala;
    // Un trazo recto casi no tiene alto: se le da un mínimo para poder tocarlo.
    const w = Math.max(d.w * e, 8), h = Math.max(d.h * e, 8);
    Object.assign(c.style, { width: w + 'px', height: h + 'px', left: x * e - w / 2 + 'px', top: y * e - h / 2 + 'px', transform: `rotate(${o.ang + p.rot}deg)` });
    const junto = conVarias() && H.varias.has(o.id);
    c.classList.toggle('sel', o.id === H.obj || junto); c.classList.toggle('junto', junto); c.classList.toggle('propia', o.tipo === 'propia'); c.classList.toggle('letra', o.tipo === 'letra');
    if (o.tipo === 'propia') $('cajas').append(c);
  }
  vistas.forEach(c => c.remove());
}
new ResizeObserver(() => { if (!$('dos').hidden && D.estado.paginas.length) refrescarHoja(); }).observe($('mesa'));

/* ---------- moverse ---------- */
function irA(i) { soltarObjeto(); P.activa = i; $('mesa').scrollTop = 0; refrescar(); }
$('ant').onclick = () => irA(P.activa - 1);
$('sig').onclick = () => irA(P.activa + 1);
function acercar(k) {
  const m = $('mesa'), fx = (m.scrollLeft + m.clientWidth / 2) / m.scrollWidth, fy = (m.scrollTop + m.clientHeight / 2) / m.scrollHeight;
  H.zoom = Math.max(1, Math.min(4, H.zoom * k));
  refrescarHoja();
  requestAnimationFrame(() => setTimeout(() => { m.scrollLeft = fx * m.scrollWidth - m.clientWidth / 2; m.scrollTop = fy * m.scrollHeight - m.clientHeight / 2; }, 30));
}
$('mas').onclick = () => acercar(1.4);
$('menos').onclick = () => acercar(1 / 1.4);

/* ---------- herramientas ---------- */
const usos = [...document.querySelectorAll('[data-u]')];
function usar(u) {
  H.uso = u; H.varias.clear();
  usos.forEach(b => b.setAttribute('aria-pressed', b.dataset.u === u));
  $('papel').classList.toggle('apuntar', !!u && !['propias', 'varias', 'copiar', 'corregir'].includes(u));
  $('papel').classList.toggle('dibujar', !!u && u !== 'propias' && u !== 'copiar' && u !== 'corregir' && u !== 'texto' && u !== 'nota');
  $('firmarmsg').textContent = $('camposmsg').textContent = '';
  $(armando() ? 'camposmsg' : 'firmarmsg').textContent = u ? DECIR[u] || DECIR.campo : armando() && !D.camposCreados() ? 'Elegí qué campo querés poner en la hoja.' : '';
  $('traer').hidden = !D.conFormulario().length;
  $('pluma').hidden = !H.color[u]; $('comoestaban').hidden = true;
  if (H.color[u]) {
    marcarTinta($('tintas'), H.color[u]);
    const ancho = u === 'resaltar', g = $('grosor');
    $('grosorlbl').textContent = ancho ? 'Ancho del resaltador' : 'Grosor';
    g.min = ancho ? 4 : 0.5; g.max = ancho ? 60 : 12; g.step = ancho ? 1 : 0.5; g.value = H.grosor[u];
    mostrarMuestra();
  }
}
usos.forEach(b => { b.onclick = () => { soltarObjeto(); usar(H.uso === b.dataset.u ? null : b.dataset.u); refrescar(); }; });
const marcarTinta = (caja, c) => caja.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === c));
for (const [caja, al] of [[$('tintas'), c => { H.color[H.uso] = c; marcarTinta($('tintas'), c); mostrarMuestra(); }], [$('otintas'), c => cambiarObjeto(o => { if (o.fondo) o.fondo = c; else o.color = c; })]]) {
  for (const [c, n] of TINTAS) { const b = crear('button', { type: 'button', title: n, onclick: () => al(c) }); b.style.background = c; b.dataset.c = c; b.setAttribute('aria-label', n); caja.append(b); }
}
// Una franja con el color y el ancho que va a tener el resaltador en la hoja, con el acercamiento actual.
function mostrarMuestra() {
  $('muestra').hidden = H.uso !== 'resaltar';
  Object.assign($('muestra').firstElementChild.style, { height: H.grosor.resaltar * H.escala + 'px', background: H.color.resaltar });
}
$('grosor').oninput = () => { H.grosor[H.uso] = +$('grosor').value; mostrarMuestra(); };

// Agrega un objeto con el centro en (x, y) del marco que se ve.
function poner(o, x, y, elegir = true) {
  const p = pagina(), m = H.m, [cx, cy] = D.alOrigen(x, y, p.rot, m.W, m.H), id = D.nuevoId();
  if (elegir) H.obj = id;
  D.cambiar(() => pagina().objs.push({ ...o, id, cx, cy, ang: (360 - p.rot) % 360 }));
}
function soltarObjeto() {
  const o = objeto(); H.obj = null; H.varias.clear(); D.cortarClave();
  // Un texto que quedó vacío no se ve: se saca.
  if (o?.tipo === 'texto' && !o.txt.trim()) { const p = pagina(); D.cambiar(() => { p.objs = p.objs.filter(x => x !== o); }); }
}
function soltarHoja() { soltarObjeto(); usar(null); }

const punto = e => { const r = $('papel').getBoundingClientRect(); return [(e.clientX - r.left) / H.escala, (e.clientY - r.top) / H.escala]; };
let gesto = null;
$('papel').onpointerdown = e => {
  if (e.button || !editando() || gesto || !H.m) return;
  const caja = e.target.closest('.caja'), [x, y] = punto(e);
  if (H.uso === 'copiar' || conLetras()) return;
  if (conVarias()) { empezarVarias(e, caja, x, y); return; }
  if (caja && !H.uso && e.shiftKey) { // Mayúsculas y clic: suma a lo que ya estaba elegido
    const antes = H.obj; soltarObjeto(); usar('varias'); if (antes && pagina().objs.some(o => o.id === antes)) H.varias.add(antes);
    empezarVarias(e, caja, x, y); return;
  }
  if (H.uso === 'texto' || H.uso === 'nota') return; // se resuelve al soltar, así se puede desplazar la hoja
  if (H.uso && !conPropias()) {
    e.preventDefault(); $('papel').setPointerCapture(e.pointerId);
    gesto = { id: e.pointerId, tipo: 'trazar', pts: [[x, y]] };
  } else if (caja && conPropias() && H.obj !== caja.dataset.id) return; // primero se elige con un toque, para no mover sin querer el fondo de la hoja
  else if (caja) {
    e.preventDefault(); $('papel').setPointerCapture(e.pointerId);
    if (H.obj !== caja.dataset.id) { soltarObjeto(); H.obj = caja.dataset.id; refrescar(); }
    const o = objeto();
    gesto = { id: e.pointerId, tipo: e.target.tagName === 'I' ? 'agrandar' : 'mover', x, y, o: structuredClone(o), d: D.medida(o), clave: 'gesto' + D.nuevoId() };
  }
};
$('papel').onpointermove = e => {
  if (gesto?.id !== e.pointerId) return;
  const [x, y] = punto(e), p = pagina();
  if (gesto.tipo === 'trazar') {
    for (const c of e.getCoalescedEvents?.() || [e]) gesto.pts.push(punto(c));
    if (H.uso !== 'dibujar') gesto.pts = [gesto.pts[0], [x, y]];
    vistaPrevia(); return;
  }
  if (gesto.tipo === 'marco') { gesto.b = [x, y]; mostrarMarco(gesto.a, gesto.b); return; }
  const dx = x - gesto.x, dy = y - gesto.y;
  if (!gesto.movio && Math.hypot(dx, dy) * H.escala < 4) return;
  gesto.movio = true;
  if (gesto.tipo === 'varias') { H.varias.add(gesto.caja); gesto.objs ||= delGrupo().map(o => structuredClone(o)); correrVarias(gesto.objs, dx, dy, gesto.clave); return; }
  if (gesto.tipo === 'mover') {
    const [ax, ay] = D.girarVector(dx, dy, -p.rot);
    cambiarObjeto(o => { o.cx = Math.max(0, Math.min(H.m.W, gesto.o.cx + ax)); o.cy = Math.max(0, Math.min(H.m.H, gesto.o.cy + ay)); }, gesto.clave);
    return;
  }
  // Agrandar desde la esquina: la esquina opuesta queda quieta.
  const [lx, ly] = D.girarVector(dx, dy, -(gesto.o.ang + p.rot)), g = gesto.o, d = gesto.d;
  cambiarObjeto(o => {
    if (o.tipo === 'texto') o.tam = Math.round(Math.max(4, Math.min(200, g.tam * Math.max(0.1, 1 + (lx / d.w + ly / d.h) / 2))) * 2) / 2;
    else if (o.tipo === 'img' || o.tipo === 'propia') { const k = Math.max(0.05, 1 + (lx * d.w + ly * d.h) / (d.w * d.w + d.h * d.h)); o.w = d.w * k; o.h = d.h * k; }
    else if (o.clase === 'casilla' || o.clase === 'opcion') o.w = o.h = Math.max(6, d.w + (lx + ly) / 2);
    else if (o.tipo === 'campo') { o.w = Math.max(12, d.w + lx); o.h = Math.max(8, d.h + ly); }
    else { o.w = Math.max(2, d.w + lx); o.h = o.clase === 'subrayar' ? 0 : Math.max(o.tipo === 'rect' ? 2 : 0, d.h + ly); }
    const f = D.medida(o), [sx, sy] = D.girarVector((f.w - d.w) / 2, (f.h - d.h) / 2, o.ang);
    o.cx = g.cx + sx; o.cy = g.cy + sy;
  }, gesto.clave);
};
$('papel').onpointerup = $('papel').onpointercancel = e => {
  if (gesto?.id === e.pointerId) {
    const g = gesto; gesto = null; D.cortarClave();
    if (g.o?.tipo === 'propia') refrescarHoja();
    if (g.tipo === 'marco' || g.tipo === 'varias') { terminarVarias(g, e.type === 'pointerup'); return; }
    if (g.tipo === 'trazar' && H.uso.startsWith('c-')) { if (e.type === 'pointerup') nuevoCampo(g.pts); else refrescarHoja(); }
    else if (g.tipo === 'trazar') { const o = e.type === 'pointerup' && trazado(g.pts); if (o) poner(o.o, o.x, o.y, false); else refrescarHoja(); }
  }
};
$('papel').onclick = e => {
  if (!editando() || conVarias() || H.uso === 'copiar') return;
  if (H.uso === 'texto' || H.uso === 'nota') {
    const [x, y] = punto(e), nota = H.uso === 'nota';
    const o = { tipo: 'texto', txt: '', tam: H.tam || 12, color: '#000000', neg: false, ...(nota && { fondo: '#ffe45c' }) }, d = D.medida(o);
    usar(null); poner(o, x + d.w / 2, y);
    mostrarObjeto(); // tiene que estar a la vista para poder escribir
    $('otxt').focus({ preventScroll: true });
  } else if (conLetras()) {
    const id = e.target.closest('.caja')?.dataset.id;
    if (id === H.obj) return;
    soltarObjeto(); H.obj = id || null;
    const o = objeto(), r = o && renglon(o.k);
    if (r?.tapa) { H.obj = null; escribirEncima(o, r); return; }
    refrescar(); if (o) { mostrarObjeto(); if (matchMedia('(pointer:fine)').matches) $('ltxt').focus({ preventScroll: true }); }
  } else if (conPropias() && e.target.closest('.caja')) {
    const id = e.target.closest('.caja').dataset.id;
    if (id !== H.obj) { soltarObjeto(); H.obj = id; refrescar(); }
  } else if ((!H.uso || conPropias()) && !e.target.closest('.caja') && H.obj && e.target.closest('#papel') && !recien) { soltarObjeto(); refrescar(); }
};
// Con el puntero capturado, el clic que sigue a mover una caja llega a la hoja: no tiene que soltarla.
let recien = false;
$('papel').addEventListener('pointerdown', e => { recien = !!e.target.closest('.caja'); }, true);

// Convierte los puntos marcados en un objeto. Devuelve null si fue apenas un toque.
function trazado(pts) {
  if (H.uso.startsWith('c-')) return marcoCampo(pts);
  const u = H.uso, xs = () => pts.map(p => p[0]), ys = () => pts.map(p => p[1]);
  if (u === 'subrayar') pts = [pts[0], [pts[pts.length - 1][0], pts[0][1]]];
  const x0 = Math.min(...xs()), x1 = Math.max(...xs()), y0 = Math.min(...ys()), y1 = Math.max(...ys()), w = x1 - x0, h = y1 - y0, x = (x0 + x1) / 2, y = (y0 + y1) / 2;
  if (Math.max(w, h) * H.escala < 5 && u !== 'dibujar') return null;
  if (u === 'resaltar') {
    // Una franja derecha, del ancho elegido, centrada donde se empezó. Si se arrastra hacia abajo, va parada.
    const g = H.grosor.resaltar, vert = h > w;
    return { x: vert ? pts[0][0] : x, y: vert ? y : pts[0][1], o: { tipo: 'rect', clase: u, vert, w: vert ? g : w, h: vert ? h : g, color: H.color.resaltar } };
  }
  if (u === 'tapar') return w > 1 && h > 1 ? { x, y, o: { tipo: 'rect', clase: u, w, h, color: '#000000' } } : null;
  return { x, y, o: { tipo: 'trazo', clase: u, w, h, color: H.color[u], grosor: H.grosor[u], pts: pts.map(p => [w ? (p[0] - x) / w : 0, h ? (p[1] - y) / h : 0]) } };
}
let pendiente = false;
function vistaPrevia() {
  if (pendiente) return;
  pendiente = true;
  requestAnimationFrame(async () => {
    pendiente = false;
    const t = gesto?.tipo === 'trazar' && trazado(gesto.pts); if (!t) return;
    const p = pagina(), m = H.m, [cx, cy] = D.alOrigen(t.x, t.y, p.rot, m.W, m.H), c = $('vista');
    const prueba = { ...p, objs: [...p.objs, { ...t.o, id: 'prueba', cx, cy, ang: (360 - p.rot) % 360 }] };
    await pintarHoja(prueba, m, c.width / m.w, c.width, c.height);
  });
}

/* ---------- lo elegido ---------- */
function mostrarObjeto() {
  const o = objeto(), campo = o?.tipo === 'campo';
  $('objeto').hidden = !o || campo; $('campo').hidden = !campo;
  if (campo) mostrarCampo(o);
  if (conPropias()) decirPropias(); else if (conLetras()) decirLetras(o);
  mostrarVarias(); $('copia').hidden = H.uso !== 'copiar';
  if (!o || campo) return;
  const texto = o.tipo === 'texto', conTinta = o.fondo || o.tipo === 'trazo' || o.clase === 'resaltar';
  $('detexto').hidden = !texto; $('deimagen').hidden = $('ootra').hidden = o.tipo !== 'img' && o.tipo !== 'propia'; $('ogirar').hidden = !texto && $('deimagen').hidden;
  const varias = D.estado.paginas.filter(p => p.src === pagina().src).length > 1, propia = o.tipo === 'propia';
  $('orepetir').hidden = propia; $('otodas').hidden = !propia || !varias || !pagina().objs.includes(o); $('oborrartodas').hidden = !propia || !varias;
  $('deletra').hidden = o.tipo !== 'letra'; if (o.tipo === 'letra') { $('orepetir').hidden = true; mostrarLetra(o); }
  $('deresaltado').hidden = o.clase !== 'resaltar'; if (o.clase === 'resaltar') $('oresaltado').value = o.vert ? o.w : o.h;
  $('otintas').hidden = !conTinta; if (conTinta) marcarTinta($('otintas'), o.fondo || o.color);
  if (texto) {
    if ($('otxt') !== document.activeElement || $('otxt').value.replace(/\r/g, '') !== o.txt) $('otxt').value = o.txt;
    if ($('otam') !== document.activeElement) $('otam').value = o.tam;
    $('ocolor').value = o.color; $('oneg').setAttribute('aria-pressed', o.neg);
    const feos = D.raros(o.txt);
    $('firmarmsg').textContent = feos.length ? 'Estos signos no se pueden usar en el PDF y no van a salir: ' + feos.join(' ') : '';
  } else if (o.tipo === 'img' || propia) $('oancho').value = o.w / H.m.w * 100;
}
// Cambia un texto dejando quieta su esquina de arriba a la izquierda.
function cambiarTexto(fn, clave) {
  cambiarObjeto(o => {
    const a = D.medida(o); fn(o);
    const b = D.medida(o), [x, y] = D.girarVector((b.w - a.w) / 2, (b.h - a.h) / 2, o.ang);
    o.cx += x; o.cy += y;
  }, clave);
}
$('otxt').oninput = () => cambiarTexto(o => { o.txt = $('otxt').value; }, 'txt');
$('otam').oninput = () => { const t = +$('otam').value; if (t >= 4 && t <= 200) { H.tam = t; cambiarTexto(o => { o.tam = t; }, 'tam'); } };
$('ocolor').oninput = () => cambiarObjeto(o => { o.color = $('ocolor').value; }, 'color');
$('oneg').onclick = () => cambiarTexto(o => { o.neg = !o.neg; });
$('oancho').oninput = () => cambiarObjeto(o => { const k = $('oancho').value / 100 * H.m.w / o.w; o.w *= k; o.h *= k; }, 'ancho');
$('oresaltado').oninput = () => cambiarObjeto(o => { o[o.vert ? 'w' : 'h'] = +$('oresaltado').value; }, 'resaltado');
$('ogirar').onclick = () => cambiarObjeto(o => { o.ang = (o.ang + 90) % 360; });

$('ltxt').oninput = () => cambiarLetra(o => { o.txt = $('ltxt').value; }, 'letra');
$('ltxt').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('ltxt').blur(); soltarObjeto(); refrescar(); } };
$('lalin').onclick = e => { const m = e.target.closest('button')?.dataset.m; if (m) cambiarLetra(o => { o.alin = m; }); };
$('lvolver').onclick = () => { D.cortarClave(); cambiarLetra(o => { o.txt = o.de; o.alin = 'i'; }); };
$('ltodas').onclick = () => tarea('Buscando en las otras páginas…', async () => {
  const p = pagina(), o = structuredClone(objeto()), hechas = []; let encima = 0;
  for (const q of D.estado.paginas) {
    const lista = q === p ? H.renglones.lista : await D.renglonesDe(q), ya = new Set(q.objs.filter(x => x.tipo === 'letra').map(x => x.k));
    for (const r of lista) {
      if (r.txt !== o.de || (q === p && r.k === o.k) || ya.has(r.k)) continue;
      if (r.tapa) { encima++; continue; }
      hechas.push([q.id, { ...o, id: 'letra' + r.k, k: r.k, usa: Textos.resolver(r, o.txt, o.alin).usa, cx: r.cx, cy: r.cy, w: r.w, h: r.h, ang: r.ang }]);
    }
  }
  if (hechas.length) D.cambiar(e => hechas.forEach(([id, l]) => e.paginas.find(q => q.id === id)?.objs.push(l)));
  return (hechas.length ? 'Se cambió también en ' + (hechas.length === 1 ? '1 lugar más.' : hechas.length + ' lugares más.') : 'No hay otro renglón que diga exactamente lo mismo.') + (encima ? ' En otros ' + encima + ' hay que hacerlo a mano.' : '');
});

/* ---------- campos de formulario ---------- */
const MEDIDA = { texto: [180, 20], fecha: [90, 20], casilla: [13, 13], opcion: [13, 13], desplegable: [150, 20], lista: [150, 62] };
const LLAMAR = { texto: 'Texto', fecha: 'Fecha', casilla: 'Casilla', opcion: 'Pregunta', desplegable: 'Desplegable', lista: 'Lista' };
function marcoCampo(pts) {
  const clase = H.uso.slice(2), a = pts[0], b = pts[pts.length - 1], chico = clase === 'casilla' || clase === 'opcion';
  let [w, h] = MEDIDA[clase], x = chico ? a[0] : a[0] + w / 2, y = clase === 'lista' ? a[1] + h / 2 : a[1];
  if (!chico && Math.abs(b[0] - a[0]) * H.escala > 12) {
    w = Math.max(12, Math.abs(b[0] - a[0])); x = (a[0] + b[0]) / 2;
    if (Math.abs(b[1] - a[1]) > 8) { h = Math.abs(b[1] - a[1]); y = (a[1] + b[1]) / 2; }
  }
  // Que no se salga de la hoja.
  w = Math.min(w, H.m.w - 4); h = Math.min(h, H.m.h - 4);
  x = Math.max(w / 2 + 2, Math.min(H.m.w - w / 2 - 2, x)); y = Math.max(h / 2 + 2, Math.min(H.m.h - h / 2 - 2, y));
  return { x, y, o: {
    tipo: 'campo', clase, w, h, nombre: '', tam: h < 15 ? Math.max(5, Math.round(h * 0.65)) : 11, borde: true, obligatorio: false,
    ...(clase === 'texto' && { largo: h >= 36 }), ...(clase === 'opcion' && { valor: 'Opción 1' }),
    ...((clase === 'lista' || clase === 'desplegable') && { opciones: ['Opción 1', 'Opción 2', 'Opción 3'] })
  } };
}
const todosLosCampos = () => D.estado.paginas.flatMap(p => p.objs.filter(o => o.tipo === 'campo'));
function nombreSinUsar(base) {
  const hay = new Set(todosLosCampos().map(o => o.nombre));
  let n = base; for (let i = 2; hay.has(n); i++) n = base.replace(/ \d+$/, '') + ' ' + i;
  return n;
}
async function nuevoCampo(pts) {
  const { x, y, o } = marcoCampo(pts), p = pagina(), chico = o.clase === 'casilla' || o.clase === 'opcion';
  usar(null);
  let cerca = '';
  try { cerca = await D.nombreCercano(p, x, y, o.w, o.h, chico); } catch (e) { console.warn('No se pudo leer el texto cercano', e); }
  if (pagina() !== p || !armando()) return;
  if (o.clase === 'opcion') { if (cerca) o.valor = cerca; cerca = ''; }
  poner({ ...o, lazo: D.nuevoId(), nombre: nombreSinUsar(cerca || LLAMAR[o.clase] + ' 1') }, x, y);
}
function mostrarCampo(o) {
  const poner = (id, v) => { if ($(id) !== document.activeElement || $(id).type === 'checkbox') $(id)[typeof v === 'boolean' ? 'checked' : 'value'] = v; };
  document.querySelectorAll('#campo [data-para]').forEach(e => { e.hidden = !e.dataset.para.split(' ').includes(o.clase); });
  $('cnombrelbl').textContent = o.clase === 'opcion' ? 'Qué se pregunta (es el mismo para todo el grupo)' : 'Nombre del campo';
  poner('cnombre', o.nombre); poner('cvalor', o.valor || ''); poner('copciones', (o.opciones || []).join('\n'));
  poner('cobligatorio', o.obligatorio); poner('clargo', !!o.largo); poner('cvarios', !!o.varios); poner('callado', !!o.alLado); poner('cborde', o.borde);
  poner('ctam', o.tam); poner('cmaximo', o.maximo || '');
  $('ctam').parentElement.hidden = (o.clase === 'casilla' || o.clase === 'opcion') && !o.alLado;
  $('cotro').textContent = o.clase === 'opcion' ? 'Agregar otra opción' : 'Otro igual';
  $('crepetir').hidden = o.clase === 'opcion' || D.estado.paginas.length < 2;
  const feos = D.raros([o.valor || '', ...(o.opciones || []), o.alLado ? o.nombre : ''].join(''));
  $('camposmsg').textContent = feos.length ? 'Estos signos no se pueden usar en el PDF y no van a salir: ' + feos.join(' ')
    : o.opciones && !o.opciones.some(x => x.trim()) ? 'Escribí al menos una cosa para elegir.' : '';
}
// Lo que es de todo el campo cambia en todas sus copias, o en todo el grupo de opciones.
const cambiarCampo = (fn, clave) => { const l = objeto()?.lazo; if (l) D.cambiar(() => todosLosCampos().forEach(o => { if (o.lazo === l) fn(o); }), clave && clave + l); };
$('cnombre').oninput = () => cambiarCampo(o => { o.nombre = $('cnombre').value; }, 'cnombre');
$('cvalor').oninput = () => cambiarObjeto(o => { o.valor = $('cvalor').value; }, 'cvalor');
$('copciones').oninput = () => cambiarCampo(o => { o.opciones = $('copciones').value.split('\n'); }, 'copciones');
$('cmaximo').oninput = () => cambiarCampo(o => { o.maximo = Math.max(0, Math.round(+$('cmaximo').value)) || undefined; }, 'cmaximo');
$('ctam').oninput = () => { const t = +$('ctam').value; if (t >= 4 && t <= 72) cambiarCampo(o => { o.tam = t; }, 'ctam'); };
for (const [id, k] of [['cobligatorio', 'obligatorio'], ['cvarios', 'varios'], ['callado', 'alLado'], ['cborde', 'borde']]) $(id).onchange = () => cambiarCampo(o => { o[k] = $(id).checked; });
// Al pasar a varios renglones el campo crece hacia abajo.
$('clargo').onchange = () => cambiarCampo(o => {
  o.largo = $('clargo').checked;
  if (o.largo && o.h < o.tam * 3) { const d = o.tam * 4.5 - o.h, [x, y] = D.girarVector(0, d / 2, o.ang); o.h += d; o.cx += x; o.cy += y; }
});
$('cotro').onclick = () => {
  const o = objeto(), p = pagina(), m = H.m, opcion = o.clase === 'opcion', del = opcion ? p.objs.filter(x => x.lazo === o.lazo) : [o];
  // Va abajo del último del grupo, o de este.
  const lugares = del.map(x => D.alFinal(x.cx, x.cy, p.rot, m.W, m.H)), [x, y] = lugares.reduce((a, b) => b[1] > a[1] ? b : a);
  const [, bajar] = D.girarVector(0, o.h, 0), dy = bajar + (o.h < 16 ? 8 : 6), abajo = y + dy + o.h / 2 < m.h;
  const n = { ...structuredClone(o), valorPuesto: undefined };
  if (opcion) { const hay = new Set(todosLosCampos().filter(q => q.lazo === o.lazo).map(q => q.valor)); let k = hay.size + 1; while (hay.has('Opción ' + k)) k++; n.valor = 'Opción ' + k; }
  else { n.lazo = D.nuevoId(); n.nombre = nombreSinUsar(/ \d+$/.test(o.nombre) ? o.nombre : o.nombre + ' 2'); }
  const px = abajo ? x : Math.min(m.w - o.w / 2, x + o.w + 10), py = abajo ? y + dy : y, id = D.nuevoId();
  (async () => {
    if (opcion || o.clase === 'casilla' || o.clase === 'texto') {
      const c = await D.nombreCercano(p, px, py, o.w, o.h, o.clase !== 'texto').catch(() => '');
      if (c && opcion) n.valor = c; else if (c) n.nombre = nombreSinUsar(c);
    }
    if (pagina() !== p) return;
    const [cx, cy] = D.alOrigen(px, py, p.rot, m.W, m.H);
    H.obj = id; D.cambiar(() => pagina().objs.push({ ...n, id, cx, cy }));
  })();
};
$('crepetir').onclick = () => $('orepetir').click();
$('cborrar').onclick = () => quitarObjeto();
$('traer').onclick = async () => {
  if (!await preguntar({ titulo: 'Cambiar los campos que ya tiene', texto: 'Vas a poder mover, cambiar o quitar cada campo. Se conserva lo que ya esté completado. Si el formulario hace cálculos o controles automáticos, se pierden.', si: 'Cambiar los campos' })) return;
  tarea('Leyendo los campos…', async () => {
    let t = 0, q = 0;
    for (const f of D.conFormulario()) { const r = await D.traerCampos(f); t += r.traidos; q += r.quedan; }
    usar(null);
    return (t === 1 ? 'Listo: 1 campo para cambiar.' : 'Listo: ' + t + ' campos para cambiar.') + (q ? ' Quedaron ' + q + ' como estaban, porque son firmas digitales o botones.' : '');
  });
};

const quitarObjeto = () => {
  if (objeto()?.tipo === 'letra') { D.cortarClave(); cambiarLetra(o => { o.txt = ''; }); return; }
  if (objeto()?.tipo === 'propia') { cambiarObjeto(o => { o.borrada = true; }); H.obj = null; refrescar(); return; }
  const id = H.obj; H.obj = null; D.cambiar(() => { const p = pagina(); p.objs = p.objs.filter(o => o.id !== id); });
};
$('oborrar').onclick = quitarObjeto;
// El mismo objeto en el mismo lugar de cada una de las otras páginas.
async function enLasDemas(o) {
  const p = pagina(), m = H.m, [x, y] = D.alFinal(o.cx, o.cy, p.rot, m.W, m.H), ang = o.ang + p.rot, otras = [];
  for (const q of D.estado.paginas) if (q !== p) {
    const n = await D.medidas(q), [cx, cy] = D.alOrigen(x / m.w * n.w, y / m.h * n.h, q.rot, n.W, n.H);
    otras.push([q.id, { ...o, id: D.nuevoId(), cx, cy, ang: (ang - q.rot + 720) % 360 }]);
  }
  return otras;
}
$('orepetir').onclick = () => tarea('Repitiendo…', async () => {
  const o = structuredClone(objeto()), otras = await enLasDemas(o);
  if (!otras.length) return 'El documento tiene una sola página.';
  D.cambiar(e => otras.forEach(([id, c]) => e.paginas.find(q => q.id === id)?.objs.push(c)));
  return 'Quedó en las ' + D.estado.paginas.length + ' páginas.' + (o.tipo === 'campo' ? ' Al completar uno se completan todos.' : '');
});
// Cambia una imagen por otra: entra entera en el lugar de la anterior, sin estirarse y derecha.
$('ootra').onclick = () => $('otraimagen').click();
$('otraimagen').onchange = e => {
  const f = e.target.files[0], id = H.obj, p = pagina(); e.target.value = '';
  if (f) tarea('Cambiando la imagen…', async () => {
    const r = await D.nuevoRecurso(f);
    if (H.obj !== id || pagina() !== p) return;
    cambiarObjeto(o => {
      if (o.tipo === 'propia' && !o.rec && o.ang % 90 === 0) { const a = (360 - pagina().rot) % 360; if ((o.ang - a) % 180) [o.w, o.h] = [o.h, o.w]; o.ang = a; }
      const k = Math.min(o.w / r.w, o.h / r.h); o.rec = r.id; o.w = r.w * k; o.h = r.h * k;
    });
    return 'Listo. Si hace falta, cambiale el tamaño desde la esquina.';
  });
};
// La misma imagen suele estar en todas las páginas, como un logo: se cambia en todas de una vez.
async function enTodas(cambio) {
  const p = pagina(), o = objeto(), hechas = [];
  const suya = halladas().find(i => i.k === o.k), orden = halladas().filter(i => i.ref === suya.ref).indexOf(suya);
  for (const q of D.estado.paginas) {
    if (q === p || q.src !== p.src) continue;
    const iguales = (await D.imagenesDe(q)).filter(i => i.ref === suya.ref), mismo = iguales.filter(i => ['cx', 'cy', 'w', 'h'].every(k => Math.abs(i.orig[k] - suya.orig[k]) < 2));
    // Si en la otra página está en otro lugar, y hay varias iguales, va la que tiene el mismo orden.
    for (const i of mismo.length ? mismo : iguales.slice(orden, orden + 1)) hechas.push([q.id, { ...i, ...cambio(i.orig, suya.orig, o) }]);
  }
  const n = new Set(hechas.map(([id]) => id)).size;
  D.cambiar(e => {
    for (const [id, i] of hechas) { const q = e.paginas.find(x => x.id === id); if (q) q.objs = [...q.objs.filter(x => x.tipo !== 'propia' || x.k !== i.k), i]; }
    if (cambio === borrar) { const q = pagina(); q.objs = [...q.objs.filter(x => x.tipo !== 'propia' || x.k !== o.k), { ...structuredClone(o), borrada: true }]; }
  });
  if (cambio === borrar) { H.obj = null; refrescar(); }
  return n ? (cambio === borrar ? 'Se quitó de ' : 'Quedó igual en ') + (n + 1) + ' páginas.' : cambio === borrar ? 'Se quitó. No estaba en las otras páginas.' : 'Esta imagen no está en las otras páginas.';
}
const borrar = () => ({ borrada: true });
const igual = (de, a, o) => ({ rec: o.rec, cx: de.cx + o.cx - a.cx, cy: de.cy + o.cy - a.cy, w: de.w * o.w / a.w, h: de.h * o.h / a.h, ang: (de.ang + o.ang - a.ang + 360) % 360 });
$('otodas').onclick = () => tarea('Cambiando las otras páginas…', () => enTodas(igual));
$('oborrartodas').onclick = () => tarea('Quitando la imagen…', () => enTodas(borrar));
$('comoestaban').onclick = () => { H.obj = null; D.cambiar(() => { const p = pagina(); p.objs = p.objs.filter(o => o.tipo !== 'propia'); }); };
function teclaHoja(e) {
  if (!editando()) return;
  if (e.key === 'Escape') { soltarHoja(); refrescar(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && (conVarias() || H.uso === 'copiar')) {
    e.preventDefault();
    if (conVarias()) $('gtodo').click(); else getSelection().selectAllChildren($('letras'));
    return;
  }
  if (e.ctrlKey || e.metaKey) return;
  const grupo = delGrupo();
  if (!objeto() && !grupo.length) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (grupo.length) ENGRUPO.borrar(grupo); else quitarObjeto(); return; }
  if (objeto()?.tipo === 'letra') return;
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!d || e.target.type === 'range') return;
  e.preventDefault();
  if (grupo.length) { const k = e.shiftKey ? 10 : 1; correrVarias(grupo.map(o => structuredClone(o)), d[0] * k, d[1] * k, 'flechas'); return; }
  const k = e.shiftKey ? 10 : 1, [x, y] = D.girarVector(d[0] * k, d[1] * k, -pagina().rot);
  cambiarObjeto(o => { o.cx = Math.max(0, Math.min(H.m.W, o.cx + x)); o.cy = Math.max(0, Math.min(H.m.H, o.cy + y)); }, 'flechas');
}

/* ---------- varias cosas juntas ---------- */
function empezarVarias(e, caja, x, y) {
  e.preventDefault(); $('papel').setPointerCapture(e.pointerId);
  gesto = caja ? { id: e.pointerId, tipo: 'varias', x, y, caja: caja.dataset.id, clave: 'gesto' + D.nuevoId() } : { id: e.pointerId, tipo: 'marco', a: [x, y], b: [x, y] };
}
function mostrarMarco(a, b) {
  const e = H.escala, m = $('marco'); m.hidden = false;
  Object.assign(m.style, { left: Math.min(a[0], b[0]) * e + 'px', top: Math.min(a[1], b[1]) * e + 'px', width: Math.abs(a[0] - b[0]) * e + 'px', height: Math.abs(a[1] - b[1]) * e + 'px' });
}
// El rectángulo que ocupa un objeto en la hoja como se ve.
function lugar(o) {
  const p = pagina(), [x, y] = D.alFinal(o.cx, o.cy, p.rot, H.m.W, H.m.H), d = D.medida(o), a = (o.ang + p.rot) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const w = (d.w * c + d.h * s) / 2, h = (d.w * s + d.h * c) / 2;
  return { x0: x - w, y0: y - h, x1: x + w, y1: y + h };
}
function terminarVarias(g, bien) {
  $('marco').hidden = true;
  if (g.tipo === 'varias') { if (!g.movio && bien && !H.varias.delete(g.caja)) H.varias.add(g.caja); }
  else if (bien) {
    const [x0, x1] = [g.a[0], g.b[0]].sort((a, b) => a - b), [y0, y1] = [g.a[1], g.b[1]].sort((a, b) => a - b);
    if ((x1 - x0 + y1 - y0) * H.escala < 6) H.varias.clear();
    else for (const o of pagina().objs.filter(seToca)) { const l = lugar(o); if (l.x0 <= x1 && l.x1 >= x0 && l.y0 <= y1 && l.y1 >= y0) H.varias.add(o.id); }
  }
  refrescarHoja();
}
// Mueve todas a la vez (dx, dy en la hoja como se ve). objs: cómo estaban al empezar.
function correrVarias(objs, dx, dy, clave) {
  const p = pagina(), m = H.m, [ax, ay] = D.girarVector(dx, dy, -p.rot);
  // El grupo no se deforma contra el borde: se frena entero cuando la primera llega.
  const freno = (v, l, max) => Math.max(-Math.min(...l), Math.min(max - Math.max(...l), v)), x = freno(ax, objs.map(o => o.cx), m.W), y = freno(ay, objs.map(o => o.cy), m.H);
  D.cambiar(() => { for (const g of objs) { const o = pagina().objs.find(q => q.id === g.id); if (o) { o.cx = g.cx + x; o.cy = g.cy + y; } } }, clave + [...H.varias].join());
}
function mostrarVarias() {
  $('grupo').hidden = !conVarias();
  if (!conVarias()) return;
  const n = delGrupo().length, hay = pagina().objs.some(seToca);
  $(armando() ? 'camposmsg' : 'firmarmsg').textContent = !hay ? 'En esta página todavía no agregaste nada.' : n ? 'Arrastrá cualquiera de las elegidas para moverlas todas.' : DECIR.varias;
  $('grupomsg').textContent = !n ? '' : n === 1 ? '1 elegida' : n + ' elegidas';
  $('gtodo').disabled = !hay;
  document.querySelectorAll('[data-g]').forEach(b => { b.disabled = n < (b.dataset.g === 'izq' || b.dataset.g === 'arr' ? 2 : 1); });
  document.querySelector('[data-g=repetir]').hidden = D.estado.paginas.length < 2;
}
$('gtodo').onclick = () => { pagina().objs.filter(seToca).forEach(o => H.varias.add(o.id)); refrescarHoja(); };
// Copias de los elegidos. Los campos copiados son campos nuevos, y un grupo de opciones sigue siendo un grupo.
function copias(objs) {
  const lazos = new Map(), hay = new Set(todosLosCampos().map(o => o.nombre));
  return objs.map(o => {
    const n = { ...structuredClone(o), id: D.nuevoId() };
    if (o.tipo === 'campo') {
      if (!lazos.has(o.lazo)) { let t, i = 2; const base = o.nombre.replace(/ \d+$/, ''); do t = base + ' ' + i++; while (hay.has(t)); hay.add(t); lazos.set(o.lazo, [D.nuevoId(), t]); }
      [n.lazo, n.nombre] = lazos.get(o.lazo); n.valorPuesto = undefined;
    }
    return n;
  });
}
const ENGRUPO = {
  borrar(l) { const ids = new Set(l.map(o => o.id)); H.varias.clear(); D.cambiar(() => { const p = pagina(); p.objs = p.objs.filter(o => !ids.has(o.id)); }); },
  duplicar(l) {
    const p = pagina(), n = copias(l), lugares = l.map(lugar), abajo = Math.max(...lugares.map(r => r.y1)) + 16 < H.m.h ? 14 : -14, derecha = Math.max(...lugares.map(r => r.x1)) + 16 < H.m.w ? 14 : -14, [x, y] = D.girarVector(derecha, abajo, -p.rot);
    H.varias = new Set(n.map(o => o.id));
    D.cambiar(() => pagina().objs.push(...n.map(o => ({ ...o, cx: o.cx + x, cy: o.cy + y }))));
  },
  repetir: l => tarea('Repitiendo…', async () => {
    const nuevas = [];
    for (const o of l.map(q => structuredClone(q))) nuevas.push(...await enLasDemas(o));
    D.cambiar(e => nuevas.forEach(([id, c]) => e.paginas.find(q => q.id === id)?.objs.push(c)));
    return 'Quedaron en las ' + D.estado.paginas.length + ' páginas.';
  }),
  izq: l => alinear(l, 'x0'), arr: l => alinear(l, 'y0')
};
function alinear(l, lado) {
  const p = pagina(), lugares = l.map(lugar), fin = Math.min(...lugares.map(r => r[lado]));
  D.cambiar(() => l.forEach((g, i) => { const d = fin - lugares[i][lado], [x, y] = D.girarVector(lado === 'x0' ? d : 0, lado === 'y0' ? d : 0, -p.rot), o = pagina().objs.find(q => q.id === g.id); o.cx += x; o.cy += y; }));
}
document.querySelectorAll('[data-g]').forEach(b => { b.onclick = () => { D.cortarClave(); ENGRUPO[b.dataset.g](delGrupo()); }; });

/* ---------- copiar texto ---------- */
// Encima de la hoja va el mismo texto, transparente, para poder marcarlo como en cualquier página.
let turnoLetras = 0;
async function ponerLetras(p, m, escala) {
  const caja = $('letras'), clave = H.uso === 'copiar' ? [p.src, p.idx, m.giro, escala, D.firmaDe(p)].join() : '';
  if (caja.dataset.clave === clave) return;
  caja.dataset.clave = clave; caja.hidden = !clave; caja.replaceChildren(); $('copiarelegido').disabled = true;
  const turno = ++turnoLetras;
  if (!clave) return;
  const texto = await leerTexto(await D.hojaVista(p));
  if (turno !== turnoLetras) return;
  const hay = texto.items.some(i => i.str.trim());
  $('firmarmsg').textContent = hay ? DECIR.copiar : 'Esta página no tiene texto para copiar. Si es un papel escaneado, primero hay que reconocerlo.';
  $('copiarhoja').disabled = !hay; $('leerhoja').hidden = hay; $('copiarelegido').hidden = !hay;
  caja.style.setProperty('--scale-factor', escala);
  await pdfjsLib.renderTextLayer({ textContentSource: texto, container: caja, viewport: m.hoja.getViewport({ scale: escala, rotation: m.giro }) }).promise;
  if (turno === turnoLetras) caja.append(crear('div', { className: 'resto' }));
}
// Al marcar sobre un espacio vacío la marca no salta a otro lado de la hoja.
$('letras').addEventListener('pointerdown', () => $('letras').classList.add('marcando'));
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => $('letras').classList.remove('marcando'));
let marcado = '';
document.addEventListener('selectionchange', () => {
  if (H.uso !== 'copiar') return;
  const s = getSelection(), adentro = s.rangeCount && s.anchorNode && $('letras').contains(s.anchorNode);
  // Tocar el botón puede soltar la marca: se recuerda lo último que se marcó.
  if (adentro) { marcado = s.toString(); $('copiarelegido').disabled = !marcado.trim(); }
});
async function alPortapapeles(t) {
  t = t.replace(/\0/g, '').trim();
  if (!t) return 'No hay texto para copiar.';
  try { await navigator.clipboard.writeText(t); }
  catch (e) {
    const c = crear('textarea', { value: t }); c.style.cssText = 'position:fixed;opacity:0'; document.body.append(c); c.select();
    const bien = document.execCommand('copy'); c.remove();
    if (!bien) return 'El navegador no dejó copiar. Marcá el texto y copialo desde el menú del teléfono o con Ctrl y C.';
  }
  return 'Texto copiado. Ya lo podés pegar donde quieras.';
}
// El lector corta el renglón en cada palabra si la hoja quedó apenas torcida. Acá se corta solo cuando el texto baja de verdad.
function enRenglones(t) {
  const l = t.items.filter(i => i.transform), falta = new Set();
  for (let k = 0; k + 1 < l.length; k++) {
    const a = l[k].transform, b = l[k + 1].transform, n = Math.hypot(a[0], a[1]) || 1, alto = Math.hypot(a[2], a[3]) || 1, x = b[4] - a[4], y = b[5] - a[5];
    if (Math.abs(a[1]) < 1e-3 * n || Math.abs(a[0]) < 1e-3 * n) continue; // derecho: ya viene bien
    const baja = Math.abs(-x * a[1] + y * a[0]) / n, sigue = (x * a[0] + y * a[1]) / n;
    if ((a[0] * b[0] + a[1] * b[1]) / n / (Math.hypot(b[0], b[1]) || 1) < 0.98) continue;
    l[k].hasEOL = !(baja < alto * 0.5 && sigue > -alto);
    if (!l[k].hasEOL && sigue - l[k].width > alto * 0.12 && !/\s$/.test(l[k].str) && !/^\s/.test(l[k + 1].str)) l[k].str += ' ';
  }
  return t;
}
// El texto que se ve. Lo que quedó escondido por un recorte no cuenta.
async function leerTexto(hoja) {
  const t = await hoja.getTextContent(), [x0, y0, x1, y1] = hoja.view, quedan = [];
  for (const i of t.items) {
    if (i.transform && i.str.trim()) {
      const [a, b, , , e, f] = i.transform, n = Math.hypot(a, b) || 1, x = e + a / n * i.width / 2, y = f + b / n * i.width / 2;
      if (x < x0 || x > x1 || y < y0 - 1 || y > y1) { if (i.hasEOL && quedan.length) quedan[quedan.length - 1].hasEOL = true; continue; }
    }
    quedan.push(i);
  }
  t.items = quedan;
  return enRenglones(t);
}
async function textoDe(p) { const t = await leerTexto(await D.hojaVista(p)); return t.items.map(i => i.str + (i.hasEOL ? '\n' : '')).join('').trim(); }
$('copiarelegido').onclick = () => { const t = marcado; tarea('Copiando…', () => alPortapapeles(t)); };
$('copiarhoja').onclick = () => tarea('Copiando…', async () => alPortapapeles(await textoDe(pagina())));
$('copiardoc').onclick = () => tarea('Copiando…', async () => { const l = []; for (const p of D.estado.paginas) l.push(await textoDe(p)); return alPortapapeles(l.filter(Boolean).join('\n\n')); });

/* ---------- imágenes y firma ---------- */
async function ponerImagen(archivo, parte) {
  const r = await D.nuevoRecurso(archivo), m = H.m, w = Math.min(m.w * parte, m.h * 0.5 * r.w / r.h), h = w * r.h / r.w;
  // Va al centro de lo que se está viendo.
  const a = $('mesa').getBoundingClientRect(), b = $('papel').getBoundingClientRect();
  const medio = (desde, hasta, inicio, largo) => Math.max(0, Math.min(largo, ((desde + hasta) / 2 - inicio) / H.escala));
  usar(null); soltarObjeto();
  poner({ tipo: 'img', rec: r.id, w, h }, medio(Math.max(a.left, b.left), Math.min(a.right, b.right), b.left, m.w), medio(Math.max(a.top, b.top), Math.min(a.bottom, b.bottom), b.top, m.h));
}
$('ponerimagen').onclick = () => $('imagen').click();
$('imagen').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) tarea('Abriendo la imagen…', async () => { await ponerImagen(f, 0.35); return 'Arrastrala a su lugar.'; }); };

const F = { trazos: [], tinta: '#111111', actual: null };
const lienzo = $('trazo');
function pintarFirma() {
  const d = devicePixelRatio || 1, r = lienzo.getBoundingClientRect(), x = lienzo.getContext('2d');
  if (lienzo.width !== Math.round(r.width * d)) { lienzo.width = Math.round(r.width * d); lienzo.height = Math.round(r.height * d); }
  x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, r.width, r.height);
  x.strokeStyle = '#c4d2d4'; x.lineWidth = 1; x.beginPath(); x.moveTo(24, r.height * 0.75); x.lineTo(r.width - 24, r.height * 0.75); x.stroke();
  trazarFirma(x);
  $('usarfirma').disabled = !F.trazos.length;
}
function trazarFirma(x) {
  x.strokeStyle = x.fillStyle = F.tinta; x.lineWidth = 3; x.lineCap = x.lineJoin = 'round';
  for (const t of F.trazos) {
    x.beginPath(); x.moveTo(...t[0]);
    if (t.length < 3) x.lineTo(t[t.length - 1][0] + 0.1, t[t.length - 1][1]);
    for (let i = 1; i < t.length - 1; i++) x.quadraticCurveTo(...t[i], (t[i][0] + t[i + 1][0]) / 2, (t[i][1] + t[i + 1][1]) / 2);
    x.stroke();
  }
}
const puntoFirma = e => { const r = lienzo.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
lienzo.onpointerdown = e => { if (F.actual !== null || e.button) return; e.preventDefault(); lienzo.setPointerCapture(e.pointerId); F.actual = e.pointerId; F.trazos.push([puntoFirma(e)]); pintarFirma(); };
lienzo.onpointermove = e => { if (F.actual !== e.pointerId) return; for (const c of e.getCoalescedEvents?.() || [e]) F.trazos[F.trazos.length - 1].push(puntoFirma(c)); pintarFirma(); };
lienzo.onpointerup = lienzo.onpointercancel = e => { if (F.actual === e.pointerId) F.actual = null; };
$('firmar').querySelectorAll('[data-tinta]').forEach((b, _, l) => { b.onclick = () => { F.tinta = b.dataset.tinta; l.forEach(x => x.setAttribute('aria-pressed', x === b)); pintarFirma(); }; });
const limpiarFirma = () => { F.trazos = []; F.actual = null; pintarFirma(); };
$('borrarfirma').onclick = limpiarFirma;
$('cancelarfirma').onclick = () => $('firmar').close();
const colocarFirma = blob => { $('firmar').close(); tarea('Poniendo la firma…', async () => { await ponerImagen(blob, 0.3); return 'Arrastrala a su lugar. Desde la esquina cambiás el tamaño.'; }); };
async function mostrarGuardadas() {
  const l = await D.firmas.lista(), caja = $('guardadas').querySelector('.fila');
  $('guardadas').hidden = !l.length;
  caja.replaceChildren(...l.map(f => {
    const img = crear('img', { alt: 'Firma guardada', src: URL.createObjectURL(f.blob) }); img.onload = () => URL.revokeObjectURL(img.src);
    const x = crear('button', { type: 'button', textContent: '×', title: 'Borrar esta firma', onclick: async () => { await D.firmas.borrar(f.id); mostrarGuardadas(); } });
    x.setAttribute('aria-label', 'Borrar esta firma');
    return crear('div', { className: 'guardada' }, crear('button', { type: 'button', onclick: () => colocarFirma(f.blob) }, img), x);
  }));
}
$('ponerfirma').onclick = async () => { avisar(''); await mostrarGuardadas(); $('firmar').showModal(); limpiarFirma(); };
$('usarfirma').onclick = async () => {
  const xs = F.trazos.flat().map(p => p[0]), ys = F.trazos.flat().map(p => p[1]), x0 = Math.min(...xs) - 4, y0 = Math.min(...ys) - 4, k = 3;
  const c = crear('canvas', { width: Math.ceil((Math.max(...xs) + 4 - x0) * k), height: Math.ceil((Math.max(...ys) + 4 - y0) * k) }), x = c.getContext('2d');
  x.scale(k, k); x.translate(-x0, -y0); trazarFirma(x);
  const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
  if ($('recordarfirma').checked) try { await D.firmas.sumar(blob); } catch (e) { console.warn('No se pudo guardar la firma', e); }
  colocarFirma(blob);
};

/* ---------- números, texto fijo y marca de agua ---------- */
const LUGARES = [['ai', 'Abajo a la izquierda'], ['ac', 'Abajo al centro'], ['ad', 'Abajo a la derecha'], ['ri', 'Arriba a la izquierda'], ['rc', 'Arriba al centro'], ['rd', 'Arriba a la derecha']];
for (const s of [$('numpos'), $('fijopos')]) s.append(...LUGARES.map(([v, t]) => crear('option', { value: v, textContent: t })));
$('numfmt').querySelectorAll('option').forEach(o => { o.value = o.textContent; o.textContent = o.value.replace('{n}', 1).replace('{total}', 10); });
const AJUSTES = [
  ['numon', 'num', 'on'], ['numfmt', 'num', 'fmt'], ['numpos', 'num', 'pos'], ['numportada', 'num', 'sinPortada'],
  ['fijoon', 'fijo', 'on'], ['fijotxt', 'fijo', 'txt'], ['fijopos', 'fijo', 'pos'], ['fijotam', 'fijo', 'tam'],
  ['marcaon', 'marca', 'on'], ['marcatxt', 'marca', 'txt'], ['marcaop', 'marca', 'op'], ['marcadiag', 'marca', 'diag']
];
function mostrarMarcas() {
  const M = D.estado.marcas;
  for (const [id, g, k] of AJUSTES) { const c = $(id); if (c === document.activeElement && c.type !== 'checkbox') continue; if (c.type === 'checkbox') c.checked = M[g][k]; else c.value = M[g][k]; }
  $('numcaja').hidden = !M.num.on; $('fijocaja').hidden = !M.fijo.on; $('marcacaja').hidden = !M.marca.on;
  $('marcasen').hidden = !M.num.on && !M.fijo.on && !M.marca.on;
  $('entodas').setAttribute('aria-pressed', !M.en); $('enelegidas').setAttribute('aria-pressed', !!M.en);
  const n = M.en ? D.estado.paginas.filter(p => M.en.includes(p.id)).length : P.elegidas.size;
  $('enelegidas').textContent = 'Solo en las elegidas' + (n ? ' (' + n + ')' : '');
  const feos = D.raros((M.fijo.on ? M.fijo.txt : '') + (M.marca.on ? M.marca.txt : ''));
  $('marcasmsg').textContent = feos.length ? 'Estos signos no se pueden usar en el PDF y no van a salir: ' + feos.join(' ') : '';
}
for (const [id, g, k] of AJUSTES) $(id).oninput = () => {
  const c = $(id), v = c.type === 'checkbox' ? c.checked : c.type === 'number' || c.type === 'range' ? +c.value : c.value;
  if (c.type === 'number' && !(v >= +c.min && v <= +c.max)) return;
  D.cambiar(e => { e.marcas[g][k] = v; }, c.type === 'checkbox' ? null : 'marca-' + id);
  mostrarMarcas();
  if (v === true && k === 'on' && g !== 'num') $(g + 'txt').focus();
};
$('entodas').onclick = () => { D.cambiar(e => { e.marcas.en = null; }); mostrarMarcas(); };
$('enelegidas').onclick = () => {
  if (!P.elegidas.size) { avisar('Primero elegí las páginas en «Páginas» y después volvé acá.'); return; }
  D.cambiar(e => { e.marcas.en = [...P.elegidas]; }); mostrarMarcas();
};
tabs.find(b => b.dataset.t === 'marcas').addEventListener('click', mostrarMarcas);

function prepararHoja() { usar(null); mostrarMarcas(); }
