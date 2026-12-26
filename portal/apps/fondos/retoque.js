// Herramientas para elegir qué queda y qué se borra de una foto: toques, pinceles, deshacer y zoom.
// Trabaja sobre las variables de fondos.js: src, srcCv, out, mask y auto.
const Retoque = (() => {
  const herr = $('herr'), sombra = $('sombra'), marco = $('marco'), rastro = $('rastro'), punta = $('punta');
  const MAX = 80e6; // memoria para deshacer
  let uso = 'sacar', toma = 'entero', atras = [], adelante = [], ocupado = false, foto = null;
  let k = 1, zx = 0, zy = 0;

  const activa = () => S.tipo === 'foto' && S.tab === 'bg' && !!mask;
  const esPincel = () => uso === 'pincel' || uso === 'goma';
  const decir = t => { $('photomsg').textContent = t; };

  /* ---------- Cambios y deshacer ---------- */
  function pintar(x, y, w, h) {
    const d = out.data, W = src.w;
    for (let j = y; j < y + h; j++) for (let i = j * W + x, fin = i + w; i < fin; i++) d[i * 4 + 3] = src.d[i * 4 + 3] * mask[i] / 255;
    view.getContext('2d').putImageData(out, 0, 0, x, y, w, h);
  }
  function copiar(de, x, y, w, h) {
    const c = new Uint8ClampedArray(w * h);
    for (let j = 0; j < h; j++) c.set(de.subarray((y + j) * src.w + x, (y + j) * src.w + x + w), j * w);
    return c;
  }
  // Guarda cómo estaba la parte que cambió. Devuelve false si no cambió nada.
  function anotar(antes) {
    const W = src.w, H = src.h;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0, i = y * W; x < W; x++, i++) if (Math.abs(antes[i] - mask[i]) > 8) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y;
    }
    if (x1 < 0) { mask.set(antes); pintar(0, 0, W, H); return false; }
    // También entran los cambios muy chicos del borde.
    x0 = Math.max(0, x0 - 12); y0 = Math.max(0, y0 - 12); x1 = Math.min(W - 1, x1 + 12); y1 = Math.min(H - 1, y1 + 12);
    const c = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    c.datos = copiar(antes, c.x, c.y, c.w, c.h);
    atras.push(c); adelante = [];
    let peso = 0, desde = atras.length;
    while (desde > 0 && (peso += atras[desde - 1].datos.length) <= MAX) desde--;
    atras.splice(0, Math.min(desde, atras.length - 1));
    return true;
  }
  function cambiar(nueva) {
    const antes = mask.slice();
    nueva(mask);
    pintar(0, 0, src.w, src.h);
    const hubo = anotar(antes);
    refrescar();
    return hubo;
  }
  function pasar(de, a) {
    const c = de.pop();
    if (!c || ocupado || trazo) { if (c) de.push(c); return; }
    const ahora = copiar(mask, c.x, c.y, c.w, c.h);
    for (let j = 0; j < c.h; j++) mask.set(c.datos.subarray(j * c.w, (j + 1) * c.w), (c.y + j) * src.w + c.x);
    c.datos = ahora; a.push(c);
    pintar(c.x, c.y, c.w, c.h); refrescar(); decir('');
  }
  const deshacer = () => atras.length ? pasar(atras, adelante) : ocupado || trazo || Armado.volver(), rehacer = () => pasar(adelante, atras);

  /* ---------- Toques y recuadros ---------- */
  async function tocar(zona) {
    if (ocupado) return;
    const cv = srcCv, dejar = uso === 'dejar';
    ocupado = true; stage.classList.add('working'); refrescar();
    try {
      let m, toda = false;
      if (toma === 'tal') {
        if (!zona.contorno) { decir('Con «Tal cual» hay que marcar una zona: arrastrá alrededor de lo que querés ' + (dejar ? 'dejar.' : 'sacar.')); return; }
        m = Recorte.rellenar(zona.contorno, src.w, src.h);
      } else if (!(await Recorte.estado()).toques) { decir('Para reconocer lo que tocás falta la descarga. Mientras tanto podés usar «Tal cual» o los pinceles.'); runPhoto(); return; }
      else {
        decir('Buscando lo que marcaste…');
        ({ m, toda } = await Recorte.elegir(cv, zona, toma === 'entero', !dejar));
      }
      if (cv !== srcCv) return;
      const hubo = cambiar(a => {
        if (dejar) { for (let i = 0; i < a.length; i++) if (m[i] > a[i]) a[i] = m[i]; }
        else for (let i = 0; i < a.length; i++) { const r = 255 - m[i]; if (r < a[i]) a[i] = r; }
      });
      decir(hubo ? toma === 'tal' ? 'Listo: tomé justo lo que marcaste.' : toda ? 'Listo. No vi un objeto claro ahí adentro, así que tomé toda la zona.'
        : 'Listo. Si no era eso, tocá «Deshacer» y probá con ' + (zona.contorno && !zona.raya ? '«Tal cual» o con un toque.' : '«' + (toma === 'entero' ? 'Una parte' : 'Entero') + '» o rodeándolo.')
        : dejar ? 'Eso ya estaba completo.' : 'Eso ya estaba borrado.');
    } catch (e) {
      decir('No se pudo reconocer: ' + e.message + '. Probá con los pinceles.');
    } finally {
      ocupado = false; if (!photoBusy) stage.classList.remove('working'); refrescar();
    }
  }

  // Un trazo que vuelve cerca de donde empezó rodea algo; si no, es una raya por encima de lo que se quiere marcar.
  function leerTrazo(ps) {
    let largo = 0, area = 0; const a = ps[0], z = ps[ps.length - 1];
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i], q = ps[(i + 1) % ps.length];
      if (i < ps.length - 1) largo += Math.hypot(q[0] - p[0], q[1] - p[1]);
      area += (p[0] * q[1] - q[0] * p[1]) / 2;
    }
    const abierto = Math.hypot(z[0] - a[0], z[1] - a[1]), redondez = 4 * Math.PI * Math.abs(area) / (largo + abierto) ** 2;
    if (toma === 'tal' || abierto < largo * .3 && redondez > .15) return { lazo: ps, contorno: ps };
    // De la raya se toman hasta 8 puntos, repartidos parejo.
    const raya = [], paso = largo / 7; let van = 0, falta = 0;
    for (let i = 0; i < ps.length; i++) {
      if (i) van += Math.hypot(ps[i][0] - ps[i - 1][0], ps[i][1] - ps[i - 1][1]);
      if (van >= falta) { raya.push(ps[i]); falta = van + paso; }
    }
    return { raya, contorno: ps };
  }
  function dibujarRastro() {
    const r = stage.getBoundingClientRect(), d = inicio.ruta.map(p => `${(p.x - r.left).toFixed(1)},${(p.y - r.top).toFixed(1)}`).join(' ');
    rastro.querySelectorAll('polyline').forEach(l => l.setAttribute('points', d));
    rastro.toggleAttribute('hidden', false);
  }
  const sinMarcas = () => { marco.hidden = true; rastro.toggleAttribute('hidden', true); };

  /* ---------- Pinceles ---------- */
  let trazo = null;
  const escala = () => { const r = view.getBoundingClientRect(); return Math.min(r.width / src.w, r.height / src.h); };
  function enFoto(e) {
    const r = view.getBoundingClientRect(), s = escala();
    return { x: (e.clientX - r.left - (r.width - src.w * s) / 2) / s, y: (e.clientY - r.top - (r.height - src.h * s) / 2) / s };
  }
  function pasada(a, b) {
    const R = Math.max(.7, $('grosor').value / 2 / escala()), W = src.w, dejar = uso === 'pincel';
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - R)), x1 = Math.min(W - 1, Math.ceil(Math.max(a.x, b.x) + R));
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - R)), y1 = Math.min(src.h - 1, Math.ceil(Math.max(a.y, b.y) + R));
    if (x1 < x0 || y1 < y0) return;
    const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1, borde = Math.max(1, R * .25);
    for (let y = y0; y <= y1; y++) for (let x = x0, i = y * W + x0; x <= x1; x++, i++) {
      const px = x + .5 - a.x, py = y + .5 - a.y, t = Math.max(0, Math.min(1, (px * dx + py * dy) / l));
      const v = Math.min(1, (R - Math.hypot(px - t * dx, py - t * dy)) / borde) * 255;
      if (v <= 0) continue;
      if (dejar) { if (v > mask[i]) mask[i] = v; } else if (255 - v < mask[i]) mask[i] = 255 - v;
    }
    pintar(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  }

  /* ---------- Zoom ---------- */
  function ubicar() {
    const t = k === 1 ? '' : `translate(${zx}px,${zy}px) scale(${k})`;
    // La copia gris va justo detrás de la foto.
    sombra.style.cssText = `left:${view.offsetLeft}px;top:${view.offsetTop}px;width:${view.offsetWidth}px;height:${view.offsetHeight}px`;
    view.style.transform = sombra.style.transform = t;
    $('menos').disabled = k <= 1;
  }
  // El punto (cx, cy) de la pantalla queda quieto mientras cambia el zoom.
  function acercar(f, cx, cy) {
    const r = view.getBoundingClientRect(), nk = Math.max(1, Math.min(12, k * f)), q = nk / k;
    const ox = r.left - zx, oy = r.top - zy;
    zx = cx - ox - (cx - r.left) * q; zy = cy - oy - (cy - r.top) * q; k = nk;
    limitar();
  }
  function limitar() {
    const w = view.offsetWidth, h = view.offsetHeight;
    zx = Math.min(0, Math.max(w * (1 - k), zx)); zy = Math.min(0, Math.max(h * (1 - k), zy));
    ubicar();
  }
  function alCentro(f) { const r = stage.getBoundingClientRect(); acercar(f, r.left + r.width / 2, r.top + r.height / 2); }

  /* ---------- Dedos y ratón ---------- */
  const dedos = new Map(); let inicio = null, pellizco = null;
  const medir = () => { const [a, b] = [...dedos.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  function soltarTrazo(cancelar) {
    if (!trazo) return;
    const antes = trazo.antes; trazo = null;
    if (cancelar) { mask.set(antes); pintar(0, 0, src.w, src.h); } else if (anotar(antes)) decir('');
    refrescar();
  }
  function mostrarPunta(e) {
    const ver = activa() && esPincel() && e;
    punta.hidden = !ver;
    if (!ver) return;
    const r = stage.getBoundingClientRect(), g = +$('grosor').value;
    punta.style.cssText = `width:${g}px;height:${g}px;left:${e.clientX - r.left - g / 2}px;top:${e.clientY - r.top - g / 2}px`;
  }
  view.addEventListener('pointerdown', e => {
    if (!activa() || e.button > 1) return;
    e.preventDefault(); view.setPointerCapture(e.pointerId);
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (dedos.size === 2) { soltarTrazo(true); inicio = null; sinMarcas(); pellizco = medir(); return; }
    if (dedos.size > 2) return;
    inicio = { x: e.clientX, y: e.clientY, mover: uso === 'mover' || e.button === 1, ruta: [{ x: e.clientX, y: e.clientY }] };
    if (esPincel() && !inicio.mover && !ocupado) { trazo = { antes: mask.slice(), ult: enFoto(e) }; pasada(trazo.ult, trazo.ult); }
    mostrarPunta(e);
  });
  view.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' || dedos.size === 1) mostrarPunta(e);
    const antes = dedos.get(e.pointerId);
    if (!antes) return;
    const ahora = { x: e.clientX, y: e.clientY };
    dedos.set(e.pointerId, ahora);
    if (dedos.size === 2 && pellizco) {
      const p = medir(); zx += p.x - pellizco.x; zy += p.y - pellizco.y; ubicar(); acercar(p.d / pellizco.d, p.x, p.y); pellizco = p;
    } else if (trazo) {
      for (const m of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = enFoto(m); pasada(trazo.ult, p); trazo.ult = p; }
    } else if (inicio?.mover) { zx += ahora.x - antes.x; zy += ahora.y - antes.y; limitar(); }
    else if (inicio && !esPincel()) {
      const lejos = Math.hypot(ahora.x - inicio.x, ahora.y - inicio.y) > 14; inicio.recuadro ||= lejos;
      if (S.trazo !== 'recuadro') {
        for (const m of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) inicio.ruta.push({ x: m.clientX, y: m.clientY });
        if (inicio.recuadro) dibujarRastro();
      } else if (inicio.recuadro) {
        const r = stage.getBoundingClientRect(); marco.hidden = false;
        marco.style.cssText = `left:${Math.min(inicio.x, ahora.x) - r.left}px;top:${Math.min(inicio.y, ahora.y) - r.top}px;width:${Math.abs(ahora.x - inicio.x)}px;height:${Math.abs(ahora.y - inicio.y)}px`;
      }
    }
  });
  function soltar(e) {
    if (!dedos.delete(e.pointerId)) return;
    pellizco = null; sinMarcas();
    if (e.pointerType !== 'mouse') mostrarPunta(null);
    const i = inicio; inicio = null;
    if (trazo) { soltarTrazo(e.type === 'pointercancel'); return; }
    if (!i || i.mover || esPincel() || e.type === 'pointercancel') return;
    const a = enFoto({ clientX: i.x, clientY: i.y }), b = enFoto(e);
    const X = v => Math.max(0, Math.min(src.w - 1, v)), Y = v => Math.max(0, Math.min(src.h - 1, v));
    if (i.recuadro && S.trazo !== 'recuadro') {
      const ps = [...i.ruta, { x: e.clientX, y: e.clientY }].map(p => enFoto({ clientX: p.x, clientY: p.y })).map(p => [X(p.x), Y(p.y)]);
      tocar(leerTrazo(ps));
    } else if (i.recuadro) {
      const z = { x: X(Math.min(a.x, b.x)), y: Y(Math.min(a.y, b.y)), x2: X(Math.max(a.x, b.x)), y2: Y(Math.max(a.y, b.y)) };
      if (z.x2 - z.x > 4 && z.y2 - z.y > 4) tocar({ ...z, contorno: [[z.x, z.y], [z.x2, z.y], [z.x2, z.y2], [z.x, z.y2]] });
    } else if (a.x >= 0 && a.y >= 0 && a.x < src.w && a.y < src.h) tocar(a);
  }
  view.addEventListener('pointerup', soltar);
  view.addEventListener('pointercancel', soltar);
  view.addEventListener('pointerleave', () => { if (!dedos.size) mostrarPunta(null); });
  view.addEventListener('wheel', e => { if (!activa()) return; e.preventDefault(); acercar(Math.exp(-e.deltaY * .0015), e.clientX, e.clientY); mostrarPunta(e); }, { passive: false });

  /* ---------- Botones ---------- */
  function usar(u) {
    uso = u; refrescar();
    decir({ dejar: 'Tocá lo que querés conservar, o rodealo. Lo gris es lo que está borrado.', sacar: 'Tocá lo que querés borrar, o rodealo.',
      pincel: 'Pintá sobre lo gris para recuperarlo.', goma: 'Pasá por encima de lo que querés borrar.', mover: 'Arrastrá para mover la foto.' }[u]);
  }
  function refrescar() {
    const a = activa();
    $('dl').disabled = S.tipo === 'foto' && photoBusy && !auto && !atras.length;
    herr.hidden = !a;
    stage.classList.toggle('retoque', a);
    stage.classList.toggle('mano', uso === 'mover');
    sombra.hidden = !a || !(uso === 'dejar' || uso === 'pincel');
    if (!a) { view.style.transform = ''; punta.hidden = true; sinMarcas(); return; }
    if (foto !== srcCv) {
      // La copia gris que muestra lo borrado; alcanza con un tamaño chico.
      foto = srcCv; const e = Math.min(1, 1400 / Math.max(src.w, src.h));
      sombra.width = Math.round(src.w * e); sombra.height = Math.round(src.h * e);
      sombra.getContext('2d').drawImage(srcCv, 0, 0, sombra.width, sombra.height);
    }
    ubicar();
    herr.querySelectorAll('[data-u]').forEach(b => b.setAttribute('aria-pressed', b.dataset.u === uso));
    herr.querySelectorAll('[data-e]').forEach(b => b.setAttribute('aria-pressed', b.dataset.e === toma));
    herr.querySelectorAll('[data-z]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.z === 'recuadro') === (S.trazo === 'recuadro')));
    $('cuanto').hidden = uso !== 'dejar' && uso !== 'sacar'; $('cajagrosor').hidden = !esPincel();
    $('atras').disabled = ocupado || !atras.length && !Armado.puedeVolver(); $('adelante').disabled = ocupado || !adelante.length;
    $('conauto').disabled = ocupado || !auto; $('connada').disabled = $('contodo').disabled = ocupado;
  }
  // Se llama con cada foto nueva.
  function empezar() { atras = []; adelante = []; dedos.clear(); trazo = inicio = pellizco = null; k = 1; zx = zy = 0; uso = 'sacar'; }

  herr.querySelectorAll('[data-u]').forEach(b => { b.onclick = () => usar(b.dataset.u); });
  herr.querySelectorAll('[data-e]').forEach(b => { b.onclick = () => { toma = b.dataset.e; refrescar(); }; });
  herr.querySelectorAll('[data-z]').forEach(b => { b.onclick = () => { S.trazo = b.dataset.z; save(); refrescar(); }; });
  $('atras').onclick = deshacer; $('adelante').onclick = rehacer;
  $('menos').onclick = () => alCentro(1 / 1.5); $('mas').onclick = () => alCentro(1.5);
  $('conauto').onclick = () => { cambiar(a => a.set(auto)); usar('sacar'); };
  $('connada').onclick = () => { cambiar(a => a.fill(0)); usar('dejar'); };
  $('contodo').onclick = () => { cambiar(a => a.fill(255)); usar('sacar'); };
  document.addEventListener('keydown', e => {
    if (!activa() || !(e.ctrlKey || e.metaKey) || document.querySelector('dialog[open]')) return;
    const t = e.key.toLowerCase();
    if (t === 'z' || t === 'y') { e.preventDefault(); (t === 'y' || e.shiftKey ? rehacer : deshacer)(); }
  });
  new ResizeObserver(() => { if (activa()) limitar(); }).observe(stage);

  // Para guardar los pasos junto con la foto de antes de un recorte.
  const pasos = () => ({ atras, adelante, uso });
  function reponer(p) { ({ atras, adelante, uso } = p); refrescar(); }

  return { empezar, refrescar, usar, pasos, reponer, decir, tocado: () => atras.length > 0 };
})();
