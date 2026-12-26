// Recortar los bordes de las páginas, y poner varias páginas en cada hoja para imprimir.
const Margenes = (() => {
  const MM = 72 / 25.4, NADA = [0, 0, 0, 0], AIRE = 5 * MM; // al ajustar solo quedan 5 mm alrededor
  // Un recorte es cuánto se saca de cada lado, de 0 a 1: izquierda, arriba, derecha, abajo.
  const R = { ps: [], k: 0, modo: 'igual', igual: NADA, cada: new Map(), foto: null, m: null, turno: 0, cajas: new Map() };
  const lienzo = $('r-hoja'), ORILLA = 22;
  let escala = 1;
  const actual = () => R.modo === 'igual' ? R.igual : R.cada.get(R.ps[R.k].id) || NADA;
  const poner = r => { if (R.modo === 'igual') R.igual = r; else R.cada.set(R.ps[R.k].id, r); };
  const decir = t => { $('r-msg').textContent = t; };
  const hayAlgo = r => r.some(v => v > 0.0005);

  async function dibujar(p, lado) {
    const m = await D.medidas(p), h = await D.hojaVista(p), e = lado / Math.max(m.w, m.h), c = crear('canvas', { width: Math.max(1, Math.round(m.w * e)), height: Math.max(1, Math.round(m.h * e)) }), x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    await h.render({ canvasContext: x, viewport: h.getViewport({ scale: e, rotation: m.giro }) }).promise;
    await D.dibujarCapas(x, D.capas(p, m), e);
    return { c, x, m };
  }
  // Dónde hay algo que no es el color del papel. Devuelve el recorte justo, o null si la hoja está vacía.
  async function contenido(p) {
    if (R.cajas.has(p.id)) return R.cajas.get(p.id);
    const { c, x, m } = await dibujar(p, 800), w = c.width, h = c.height, d = x.getImageData(0, 0, w, h).data, veces = new Map();
    for (let i = 0; i < d.length; i += 16) { const k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4; const v = veces.get(k) || [0, 0, 0, 0]; v[0]++; v[1] += d[i]; v[2] += d[i + 1]; v[3] += d[i + 2]; veces.set(k, v); }
    const papel = [...veces.values()].sort((a, b) => b[0] - a[0])[0], [r, g, b] = papel.slice(1).map(v => v / papel[0]);
    const tinta = new Uint8Array(w * h), o = Math.ceil(Math.max(w, h) * 0.012); // la sombra del borde de un escaneo no cuenta
    for (let i = 0; i < w * h; i++) tinta[i] = Math.max(Math.abs(d[i * 4] - r), Math.abs(d[i * 4 + 1] - g), Math.abs(d[i * 4 + 2] - b)) > 40;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = o; y < h - o; y++) for (let q = o; q < w - o; q++) {
      const i = y * w + q; if (!tinta[i]) continue;
      // Un punto suelto es suciedad del escaneo.
      if (tinta[i - 1] + tinta[i + 1] + tinta[i - w] + tinta[i + w] + tinta[i - w - 1] + tinta[i - w + 1] + tinta[i + w - 1] + tinta[i + w + 1] < 2) continue;
      if (q < x0) x0 = q; if (q > x1) x1 = q; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    c.width = 0;
    const res = x1 < 0 ? null : [x0 / w - AIRE / m.w, y0 / h - AIRE / m.h, 1 - (x1 + 1) / w - AIRE / m.w, 1 - (y1 + 1) / h - AIRE / m.h].map(v => Math.max(0, v));
    R.cajas.set(p.id, res);
    return res;
  }

  /* ---------- la pantalla de recortar ---------- */
  async function abrir(ps) {
    if (P.trabajando || !ps.length) return;
    avisar(''); decir('Arrastrá los bordes, o tocá «Ajustar al contenido».');
    Object.assign(R, { ps, k: 0, modo: 'igual', igual: NADA, cada: new Map(), foto: null, cajas: new Map() });
    $('r-modo').hidden = $('r-pasar').hidden = ps.length < 2; $('r-sacar').hidden = true;
    verModoRecorte('igual'); ocupado(false); $('recorte').showModal();
    const turno = ++R.turno;
    await verHoja();
    for (const p of ps) { if (turno !== R.turno) return; if (await D.recortada(p).catch(() => false)) { if (turno === R.turno) $('r-sacar').hidden = false; return; } }
  }
  function cerrar() { R.turno++; R.foto = null; R.cajas.clear(); lienzo.width = 0; if ($('recorte').open) $('recorte').close(); }
  function verModoRecorte(m) { R.modo = m; $('r-modo').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); }
  function ocupado(si) { R.ocupado = si; for (const b of $('recorte').querySelectorAll('button,input')) if (b.id !== 'r-cancelar') b.disabled = si; if (!si) botones(); }
  let turnoHoja = 0;
  async function verHoja() {
    const turno = ++turnoHoja, p = R.ps[R.k];
    $('r-cual').textContent = 'Página ' + (D.estado.paginas.indexOf(p) + 1) + ' (' + (R.k + 1) + ' de ' + R.ps.length + ')';
    try {
      const f = await dibujar(p, 1500);
      if (turno !== turnoHoja || !$('recorte').open) return;
      R.foto = f.c; R.m = f.m; pintar(); numeros();
    } catch (e) { console.error(e); if (turno === turnoHoja) decir('No se pudo mostrar esta página.'); }
  }
  function pintar(agarrado = null) {
    if (!R.foto || !$('recorte').open) return;
    const caja = $('r-mesa'), d = Math.min(2, devicePixelRatio || 1), x = lienzo.getContext('2d');
    escala = Math.min((caja.clientWidth - ORILLA * 2) / R.m.w, (caja.clientHeight - ORILLA * 2) / R.m.h);
    const w = R.m.w * escala, h = R.m.h * escala, W = w + ORILLA * 2, H = h + ORILLA * 2;
    lienzo.style.width = W + 'px'; lienzo.style.height = H + 'px'; lienzo.width = Math.round(W * d); lienzo.height = Math.round(H * d);
    x.scale(d, d); x.translate(ORILLA, ORILLA); x.imageSmoothingQuality = 'high'; x.drawImage(R.foto, 0, 0, w, h);
    const [i, a, dr, ab] = actual(), x0 = i * w, y0 = a * h, x1 = w - dr * w, y1 = h - ab * h;
    x.fillStyle = 'rgba(8,20,24,.62)'; x.beginPath(); x.rect(0, 0, w, h); x.rect(x1, y0, x0 - x1, y1 - y0); x.fill('evenodd');
    x.lineWidth = 2.5; x.strokeStyle = '#0f5e6b'; x.strokeRect(x0, y0, x1 - x0, y1 - y0);
    for (const [k, [px, py]] of Object.entries(manijas(x0, y0, x1, y1))) {
      x.beginPath(); x.arc(px, py, k.length > 1 ? 11 : 8, 0, 7); x.fillStyle = k === agarrado ? '#5cb8c4' : '#0f5e6b'; x.fill(); x.lineWidth = 2.5; x.strokeStyle = '#fff'; x.stroke();
    }
  }
  // Cada manija mueve los lados que nombra: 0 izquierda, 1 arriba, 2 derecha, 3 abajo.
  const manijas = (x0, y0, x1, y1) => ({ 0: [x0, (y0 + y1) / 2], 1: [(x0 + x1) / 2, y0], 2: [x1, (y0 + y1) / 2], 3: [(x0 + x1) / 2, y1], '01': [x0, y0], 21: [x1, y0], 23: [x1, y1], '03': [x0, y1] });
  // Lo que queda mide al menos 2 cm, o lo que mida la hoja si es más chica.
  function acotar(r, lados) {
    const n = [...r];
    for (const l of lados) { const larga = l % 2 ? R.m.h : R.m.w, min = Math.min(1, 20 * MM / larga); n[l] = Math.max(0, Math.min(1 - min - n[(l + 2) % 4], n[l])); }
    return n;
  }
  function numeros(menos = null) {
    if (!R.m) return;
    const r = actual();
    for (const c of $('r-mm').querySelectorAll('input')) if (c !== menos) { const l = +c.dataset.l; c.value = Math.round(r[l] * (l % 2 ? R.m.h : R.m.w) / MM * 10) / 10; }
    botones();
  }
  const queda = () => R.modo === 'igual' ? hayAlgo(R.igual) : R.ps.some(p => hayAlgo(R.cada.get(p.id) || NADA));
  function botones() { $('r-listo').disabled = R.ocupado || !queda(); $('r-ant').disabled = R.ocupado || !R.k; $('r-sig').disabled = R.ocupado || R.k >= R.ps.length - 1; }

  let agarre = null;
  const lugar = e => { const r = lienzo.getBoundingClientRect(); return [(e.clientX - r.left - ORILLA) / escala / R.m.w, (e.clientY - r.top - ORILLA) / escala / R.m.h]; };
  lienzo.onpointerdown = e => {
    if (agarre || R.ocupado || !R.foto || e.button) return;
    const [x, y] = lugar(e), r = actual(), X = r[0], Y = r[1], X1 = 1 - r[2], Y1 = 1 - r[3], px = v => v * R.m.w * escala, py = v => v * R.m.h * escala;
    // Se agarra la manija más cercana; si no hay, el borde entero, y desde adentro se corre todo el recuadro.
    let mejor = null, dist = 34;
    for (const [k, [a, b]] of Object.entries(manijas(X, Y, X1, Y1))) { const d = Math.hypot(px(a - x), py(b - y)) - (k.length > 1 ? 4 : 0); if (d < dist) { dist = d; mejor = k; } }
    if (!mejor) for (const [k, d, va] of [['0', px(x - X), y > Y && y < Y1], ['2', px(x - X1), y > Y && y < Y1], ['1', py(y - Y), x > X && x < X1], ['3', py(y - Y1), x > X && x < X1]]) if (va && Math.abs(d) < 20) mejor = k;
    if (!mejor && x > X && x < X1 && y > Y && y < Y1 && hayAlgo(r)) mejor = 'todo';
    if (!mejor) return;
    e.preventDefault(); lienzo.setPointerCapture(e.pointerId);
    agarre = { id: e.pointerId, k: mejor, x, y, r }; pintar(mejor);
  };
  lienzo.onpointermove = e => {
    if (agarre?.id !== e.pointerId) return;
    const [x, y] = lugar(e), r = [...agarre.r]; let dx = x - agarre.x, dy = y - agarre.y;
    if (agarre.k === 'todo') {
      dx = Math.max(-r[0], Math.min(r[2], dx)); dy = Math.max(-r[1], Math.min(r[3], dy));
      poner([r[0] + dx, r[1] + dy, r[2] - dx, r[3] - dy]);
    } else {
      const lados = [...agarre.k].map(Number);
      for (const l of lados) r[l] += [dx, dy, -dx, -dy][l];
      poner(acotar(r, lados));
    }
    pintar(agarre.k); numeros();
  };
  lienzo.onpointerup = lienzo.onpointercancel = e => { if (agarre?.id === e.pointerId) { agarre = null; pintar(); } };
  new ResizeObserver(() => pintar()).observe($('r-mesa'));
  $('r-mm').oninput = e => {
    if (!R.m) return;
    const l = +e.target.dataset.l, r = [...actual()]; r[l] = Math.max(0, +e.target.value || 0) * MM / (l % 2 ? R.m.h : R.m.w);
    poner(acotar(r, [l])); pintar(); botones();
  };
  $('r-mm').onchange = () => numeros();
  $('r-modo').onclick = e => {
    const m = e.target.closest('button')?.dataset.m; if (!m || m === R.modo) return;
    if (m === 'cada') for (const p of R.ps) R.cada.set(p.id, R.igual); else R.igual = actual();
    verModoRecorte(m); pintar(); numeros();
  };
  const pasar = d => { const k = R.k + d; if (k >= 0 && k < R.ps.length) { R.k = k; botones(); verHoja(); } };
  $('r-ant').onclick = () => pasar(-1); $('r-sig').onclick = () => pasar(1);
  $('r-entera').onclick = () => { if (R.modo === 'igual') R.igual = NADA; else R.cada.set(R.ps[R.k].id, NADA); pintar(); numeros(); };
  $('r-ajustar').onclick = async () => {
    const turno = R.turno; ocupado(true);
    try {
      let junto = null, vacias = 0;
      for (const [i, p] of R.ps.entries()) {
        decir('Buscando el contenido… ' + (i + 1) + ' de ' + R.ps.length);
        const r = await contenido(p); if (turno !== R.turno) return;
        if (!r) vacias++; else junto = junto ? junto.map((v, k) => Math.min(v, r[k])) : r;
        if (R.modo === 'cada') R.cada.set(p.id, r || NADA);
      }
      if (R.modo === 'igual') R.igual = junto || NADA;
      decir(!junto ? 'No encontré nada escrito para ajustar.' : !queda() ? 'El contenido llega hasta los bordes: no hay margen para sacar.'
        : R.ps.length < 2 ? 'Listo. Si hace falta, corregilo arrastrando los bordes.' : (R.modo === 'igual' ? 'Listo: entra lo escrito en todas las páginas.' : 'Listo: cada página tiene su recorte. Pasalas con las flechas para revisarlas.') + (vacias ? ' Hay ' + pags(vacias) + ' sin nada escrito.' : ''));
      ocupado(false); pintar(); numeros();
    } catch (e) { console.error(e); if (turno === R.turno) { ocupado(false); decir('No se pudo leer alguna página. Podés recortar a mano.'); } }
  };
  $('r-cancelar').onclick = cerrar;
  $('recorte').addEventListener('cancel', e => { e.preventDefault(); cerrar(); });
  function aplicar(cual, dicho) {
    const ps = R.ps; cerrar();
    tarea('Recortando…', async () => {
      const zonas = new Map();
      for (const p of ps) { const z = await cual(p); if (z !== undefined) zonas.set(p.id, z); }
      if (zonas.size) await D.recortar(zonas);
      return dicho(zonas.size);
    });
  }
  $('r-listo').onclick = () => {
    const { modo, igual, cada } = R, suyo = new Map(cada);
    aplicar(async p => {
      const r = modo === 'igual' ? igual : suyo.get(p.id) || NADA; if (!hayAlgo(r)) return undefined;
      const m = await D.medidas(p); return [r[0] * m.w, r[1] * m.h, (1 - r[2]) * m.w, (1 - r[3]) * m.h];
    }, n => (n === 1 ? 'Se recortó 1 página' : 'Se recortaron ' + pags(n)) + '. Podés deshacerlo con la flecha de arriba.');
  };
  $('r-sacar').onclick = () => aplicar(async p => await D.recortada(p) ? null : undefined, n => (n === 1 ? '1 página volvió' : pags(n) + ' volvieron') + ' a la hoja entera.');

  /* ---------- varias páginas por hoja ---------- */
  let turnoMuestra = 0, guardados = { version: -1, m: new Map() };
  const opciones = () => ({ modo: elegido($('xhmodo')).m, papel: $('xhpapel').value.split(',').map(Number), linea: $('xhlinea').checked });
  const cuales = () => $('xhcuales').value === 'elegidas' ? elegidas() : [...D.estado.paginas];
  const cargados = () => { if (guardados.version !== D.version) guardados = { version: D.version, m: new Map() }; return guardados.m; };
  async function muestra() {
    const turno = ++turnoMuestra, version = D.version, ps = cuales(), op = opciones(), caras = D.repartir(ps, op.modo), v = $('xhvista');
    $('xhguardar').disabled = !ps.length;
    if (!ps.length) { v.hidden = true; $('xhmsg').textContent = 'No hay páginas elegidas. Elegilas en «Páginas».'; return; }
    const n = op.modo === 'folleto' ? caras.length / 2 : caras.length;
    $('xhmsg').textContent = pags(ps.length) + ' en ' + n + (n === 1 ? ' hoja.' : ' hojas.') + (op.modo === 'folleto' ? ' Imprimilo de los dos lados, dando vuelta por el lado corto, y doblá las hojas juntas por la mitad.' : '');
    await new Promise(ok => setTimeout(ok, 150)); if (turno !== turnoMuestra || version !== D.version) return;
    let doc;
    try {
      const b = await D.porHoja(caras.slice(0, 1), op, cargados()); if (turno !== turnoMuestra) return;
      doc = await pdfjsLib.getDocument({ data: new Uint8Array(await b.arrayBuffer()), isEvalSupported: false }).promise;
      const h = await doc.getPage(1), v1 = h.getViewport({ scale: 1 }), vp = h.getViewport({ scale: 900 / Math.max(v1.width, v1.height) }), c = crear('canvas', { width: Math.round(vp.width), height: Math.round(vp.height) }), x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await h.render({ canvasContext: x, viewport: vp }).promise;
      if (turno !== turnoMuestra) return;
      v.width = c.width; v.height = c.height; v.getContext('2d').drawImage(c, 0, 0); v.hidden = false;
    } catch (e) { console.warn('No se pudo mostrar cómo queda', e); if (turno === turnoMuestra) v.hidden = true; }
    finally { doc?.destroy(); }
  }
  unoDe($('xhmodo'), muestra);
  $('xhcuales').onchange = $('xhpapel').onchange = $('xhlinea').onchange = muestra;
  $('xhguardar').onclick = () => tarea('Acomodando las páginas…', async () => {
    const ps = cuales(), op = opciones(); if (!ps.length) throw new Error('No hay páginas elegidas. Elegilas en «Páginas».');
    const n = await guardarUno(await D.porHoja(D.repartir(ps, op.modo), op, cargados()), nombreCorto() + (op.modo === 'folleto' ? ' - folleto' : ' - ' + op.modo + ' por hoja') + '.pdf');
    return n && 'Guardado: ' + n + '.';
  });
  return { abrir, muestra };
})();
