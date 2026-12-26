// Escanear: de una foto de un papel a una página derecha y limpia.
const E = { cola: [], total: 0, hechas: 0, esquinas: null, foto: null, giro: 0, reemplaza: null, turno: 0 };
const FILTROS = ['color', 'grises', 'bn', 'foto'];
try { E.filtro = localStorage.portal_pdf_filtro; } catch (e) {}
if (!FILTROS.includes(E.filtro)) E.filtro = 'color';

let ayudante = null, pedidos = new Map(), nroPedido = 0;
function pedir(m, pasar = []) {
  if (!ayudante) {
    ayudante = new Worker('escaner-trabajo.js');
    ayudante.onmessage = ({ data }) => { const p = pedidos.get(data.id); pedidos.delete(data.id); if (data.error) p?.[1](new Error(data.error)); else p?.[0](data); };
    ayudante.onerror = () => { for (const p of pedidos.values()) p[1](new Error('No se pudo preparar la foto. Probá con otra más chica.')); pedidos.clear(); ayudante = null; };
  }
  return new Promise((ok, mal) => { const id = ++nroPedido; pedidos.set(id, [ok, mal]); ayudante.postMessage({ ...m, id }, pasar); });
}

const PASOS = ['e-inicio', 'e-esquinas', 'e-resultado'];
function pasoEscaner(p) {
  PASOS.forEach(x => { $(x).hidden = x !== p; });
  $('e-titulo').textContent = p === 'e-inicio' ? 'Escanear' : (p === 'e-esquinas' ? 'Acomodá las esquinas' : 'Así va a quedar') + (E.total > 1 ? ' (foto ' + (E.total - E.cola.length) + ' de ' + E.total + ')' : '');
  $('escaner').scrollTop = 0;
}
const decirEscaner = t => { $('e-msg').textContent = t; $('e-msg').hidden = !t; };
function abrirEscaner() {
  if (P.trabajando) return;
  avisar(''); decirEscaner(''); Object.assign(E, { cola: [], total: 0, hechas: 0, reemplaza: null });
  pasoEscaner('e-inicio'); $('escaner').showModal();
}
function cerrarEscaner() {
  E.turno++; E.foto?.close(); E.foto = null; E.cola = [];
  ayudante?.terminate(); ayudante = null; pedidos.clear(); // libera la memoria de la foto
  if ($('escaner').open) $('escaner').close();
  if (E.hechas) avisar(E.hechas === 1 ? 'Se sumó 1 hoja escaneada.' : 'Se sumaron ' + E.hechas + ' hojas escaneadas.');
}
$('escanear').onclick = $('escanearmas').onclick = abrirEscaner;
document.querySelectorAll('[data-e=cancelar]').forEach(b => { b.onclick = cerrarEscaner; });
$('escaner').addEventListener('cancel', e => { e.preventDefault(); if (!E.ocupado) cerrarEscaner(); });
$('e-camara').onclick = () => $('camara').click();
$('e-galeria').onclick = () => $('galeria').click();
for (const id of ['camara', 'galeria']) $(id).onchange = e => {
  const l = [...e.target.files]; e.target.value = '';
  if (!l.length || !$('escaner').open) return;
  E.cola = l; E.total = l.length; enEspera.then(siguienteFoto);
};

let enEspera = Promise.resolve(); // la hoja anterior, que se termina de guardar mientras se saca otra foto
function ocupar(si) { E.ocupado = si; $('escaner').querySelectorAll('button').forEach(b => { b.disabled = si; }); }
async function siguienteFoto() {
  const f = E.cola.shift();
  if (!f) { cerrarEscaner(); return; }
  await cargarFoto(f, 'La foto «' + (f.name || '') + '» no se pudo leer.');
}
async function cargarFoto(origen, fallo) {
  const turno = ++E.turno;
  decirEscaner('Buscando los bordes de la hoja…'); ocupar(true);
  try {
    let bmp; try { bmp = await createImageBitmap(origen); } catch (e) { throw new Error(fallo); }
    const k = Math.min(1, 4200 / Math.max(bmp.width, bmp.height)), c = crear('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) }), x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
    const puntos = x.getImageData(0, 0, c.width, c.height).data.buffer, chica = Math.min(1, 1600 / Math.max(c.width, c.height));
    E.foto?.close(); E.foto = await createImageBitmap(c, { resizeWidth: Math.round(c.width * chica), resizeHeight: Math.round(c.height * chica), resizeQuality: 'high' });
    E.w = c.width; E.h = c.height; c.width = c.height = 0; E.giro = 0;
    const r = await pedir({ pedido: 'cargar', puntos, w: E.w, h: E.h }, [puntos]);
    if (turno !== E.turno) return;
    E.esquinas = r.esquinas;
    pasoEscaner('e-esquinas'); pintarEsquinas();
    decirEscaner(r.hallada ? 'Si algún borde no quedó justo, arrastrá los círculos.' : 'No encontré los bordes de la hoja. Llevá cada círculo a una esquina del papel.');
  } catch (e) {
    if (turno !== E.turno) return;
    console.warn(e); decirEscaner(e.message);
    if (E.cola.length) { ocupar(false); $('e-inicio').hidden = false; await siguienteFoto(); decirEscaner(e.message + ' Seguimos con la próxima.'); return; }
    pasoEscaner('e-inicio');
  } finally { if (turno === E.turno) ocupar(false); }
}

/* ---------- las esquinas ---------- */
const eLienzo = $('e-foto');
let eEscala = 1;
const MARGEN = 22; // lugar para agarrar un círculo que está en el borde de la foto
function pintarEsquinas(agarrada = -1) {
  if (!E.foto || $('e-esquinas').hidden) return;
  const caja = $('e-mesa'), d = Math.min(2, devicePixelRatio || 1), an = caja.clientWidth - MARGEN * 2, al = Math.max(200, caja.clientHeight - MARGEN * 2);
  eEscala = Math.min(an / E.w, al / E.h);
  const w = E.w * eEscala, h = E.h * eEscala, W = w + MARGEN * 2, H = h + MARGEN * 2, x = eLienzo.getContext('2d');
  eLienzo.style.width = W + 'px'; eLienzo.style.height = H + 'px'; eLienzo.width = Math.round(W * d); eLienzo.height = Math.round(H * d);
  x.scale(d, d); x.translate(MARGEN, MARGEN); x.drawImage(E.foto, 0, 0, w, h);
  const q = E.esquinas.map(([a, b]) => [a * eEscala, b * eEscala]), camino = () => { x.beginPath(); q.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); };
  x.fillStyle = 'rgba(0,0,0,.45)'; camino(); x.rect(w, 0, -w, h); x.fill('evenodd');
  x.lineWidth = 2.500; x.strokeStyle = '#5cb8c4'; camino(); x.stroke();
  q.forEach(([a, b], i) => { x.beginPath(); x.arc(a, b, 13, 0, 7); x.fillStyle = i === agarrada ? 'rgba(92,184,196,.25)' : 'rgba(15,94,107,.85)'; x.fill(); x.lineWidth = 3; x.strokeStyle = '#fff'; x.stroke(); });
  if (agarrada < 0) return;
  // La lupa: el dedo tapa justo lo que hay que ver.
  const [a, b] = q[agarrada], R = 58, lx = a < w / 2 ? w - R - 4 : R + 4, ly = R + 4, z = 2.500, f = E.foto.width / w;
  x.save(); x.beginPath(); x.arc(lx, ly, R, 0, 7); x.fillStyle = '#222'; x.fill(); x.clip();
  x.translate(lx, ly); x.scale(z, z); x.translate(-a, -b); x.drawImage(E.foto, 0, 0, w, h);
  x.lineWidth = 1; x.strokeStyle = '#5cb8c4'; camino(); x.stroke(); x.restore();
  x.beginPath(); x.arc(lx, ly, R, 0, 7); x.lineWidth = 3; x.strokeStyle = '#fff'; x.stroke();
  x.beginPath(); x.moveTo(lx - 7, ly); x.lineTo(lx + 7, ly); x.moveTo(lx, ly - 7); x.lineTo(lx, ly + 7); x.lineWidth = 1.500; x.strokeStyle = '#d32f2f'; x.stroke();
}
new ResizeObserver(() => pintarEsquinas()).observe($('e-mesa'));
const derecha = q => { let s = 0; for (let i = 0; i < 4; i++) { const [a, b] = q[i], [c, d] = q[(i + 1) % 4], [e, f] = q[(i + 2) % 4], g = (c - a) * (f - d) - (d - b) * (e - c); if (g <= 0) return false; s += a * d - c * b; } return s / 2 > E.w * E.h * 0.004; };
let agarre = null;
const puntoFoto = e => { const r = eLienzo.getBoundingClientRect(); return [(e.clientX - r.left - MARGEN) / eEscala, (e.clientY - r.top - MARGEN) / eEscala]; };
eLienzo.onpointerdown = e => {
  if (agarre || E.ocupado || e.button) return;
  const [x, y] = puntoFoto(e), d = E.esquinas.map(([a, b]) => Math.hypot(a - x, b - y) * eEscala), i = d.indexOf(Math.min(...d));
  if (d[i] > 44) return;
  e.preventDefault(); eLienzo.setPointerCapture(e.pointerId);
  agarre = { id: e.pointerId, i, dx: E.esquinas[i][0] - x, dy: E.esquinas[i][1] - y }; pintarEsquinas(i);
};
eLienzo.onpointermove = e => {
  if (agarre?.id !== e.pointerId) return;
  const [x, y] = puntoFoto(e), q = E.esquinas.map(p => [...p]);
  q[agarre.i] = [Math.max(0, Math.min(E.w, x + agarre.dx)), Math.max(0, Math.min(E.h, y + agarre.dy))];
  if (derecha(q)) { E.esquinas = q; pintarEsquinas(agarre.i); } // las esquinas no se cruzan
};
eLienzo.onpointerup = eLienzo.onpointercancel = e => { if (agarre?.id === e.pointerId) { agarre = null; pintarEsquinas(); } };
$('e-entera').onclick = () => { E.esquinas = [[0, 0], [E.w, 0], [E.w, E.h], [0, E.h]]; pintarEsquinas(); };
$('e-enderezar').onclick = () => verResultado();
$('e-volver').onclick = () => { E.turno++; pasoEscaner('e-esquinas'); decirEscaner(''); pintarEsquinas(); };

/* ---------- el resultado ---------- */
// Girar es cambiar cuál es la primera esquina.
const giradas = () => { const g = E.giro / 90; return [...E.esquinas.slice(4 - g), ...E.esquinas.slice(0, 4 - g)]; };
async function verResultado() {
  const turno = ++E.turno;
  pasoEscaner('e-resultado'); decirEscaner('');
  $('e-filtros').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === E.filtro));
  $('e-otra').hidden = !!E.reemplaza || E.cola.length > 0 || E.total > 1;
  $('e-listo').textContent = E.reemplaza ? 'Usar así' : E.cola.length ? 'Usar y seguir con la próxima' : 'Listo';
  try {
    const r = await pedir({ pedido: 'armar', esquinas: giradas(), lado: 1100, filtro: E.filtro });
    if (turno !== E.turno) return;
    const c = $('e-hoja'); c.width = r.w; c.height = r.h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.datos), r.w, r.h), 0, 0);
  } catch (e) { if (turno === E.turno) decirEscaner(e.message); }
}
$('e-filtros').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  E.filtro = b.dataset.f; try { localStorage.portal_pdf_filtro = E.filtro; } catch (x) {}
  verResultado();
};
$('e-girar').onclick = () => { E.giro = (E.giro + 90) % 360; verResultado(); };
async function usarHoja() {
  const r = await pedir({ pedido: 'armar', esquinas: giradas(), lado: 3508, filtro: E.filtro, fina: true });
  await D.sumarEscaneo({ ...r, datos: new Uint8ClampedArray(r.datos), bn: E.filtro === 'bn' }, E.reemplaza);
  E.hechas++;
}
$('e-otra').onclick = () => {
  ocupar(true); decirEscaner('Guardando la hoja…');
  const t = ++E.turno;
  enEspera = usarHoja().then(() => { if (t === E.turno) { ocupar(false); pasoEscaner('e-inicio'); decirEscaner(E.hechas === 1 ? 'Ya hay 1 hoja. Sacá la foto de la próxima.' : 'Ya hay ' + E.hechas + ' hojas. Sacá la foto de la próxima.'); } })
    .catch(e => { console.error(e); ocupar(false); decirEscaner(e.message); });
  if (matchMedia('(pointer:coarse)').matches) $('camara').click(); // la cámara se abre mientras tanto
};
$('e-terminar').onclick = cerrarEscaner;
$('e-listo').onclick = async () => {
  ocupar(true); decirEscaner('Guardando la hoja…');
  try {
    await usarHoja(); ocupar(false);
    if (E.cola.length) await siguienteFoto();
    else if (E.reemplaza) { E.hechas = 0; cerrarEscaner(); avisar('Listo. Si no te gusta, podés deshacerlo.'); }
    else cerrarEscaner();
  } catch (e) { console.error(e); ocupar(false); decirEscaner(e.message || 'No se pudo guardar la hoja.'); }
};

// Una página que ya está en el documento, como una foto de un papel, también se puede enderezar.
async function enderezarPagina(p) {
  if (p.objs.some(o => o.tipo !== 'propia' && o.tipo !== 'letra')) { avisar('Esta página tiene cosas agregadas. Enderezala antes de firmar o escribir encima.'); return; }
  const h = await D.hoja(p), t = await h.getTextContent();
  if (t.items.some(i => i.str.trim()) && !await preguntar({ titulo: 'Enderezar esta página', texto: 'La página pasa a ser una imagen. Vas a verla igual, pero ya no se va a poder buscar ni copiar su texto.', si: 'Seguir' })) return;
  abrirEscaner();
  E.reemplaza = p.id; E.total = 1;
  const v = await D.hojaVista(p), m = await D.medidas(p), e = 3508 / Math.max(m.w, m.h), c = crear('canvas', { width: Math.round(m.w * e), height: Math.round(m.h * e) }), x = c.getContext('2d');
  decirEscaner('Preparando la página…'); $('e-inicio').hidden = true;
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  await v.render({ canvasContext: x, viewport: v.getViewport({ scale: e, rotation: m.giro }) }).promise;
  if ($('escaner').open) await cargarFoto(c, 'No se pudo leer la página.');
}
