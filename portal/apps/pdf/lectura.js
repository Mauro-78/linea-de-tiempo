// Reconocer el texto de un escaneo. El texto queda en el PDF, invisible, justo encima de lo que se ve en la foto.
const Lectura = (() => {
  const LIB = new URL('../../librerias/lectura/', location.href).href, COPIA = 'portal-texto-1'; // el mismo nombre que en sw.js
  const PARTES = [['tesseract-core-simd-lstm.wasm.js', 3899472], ['spa.traineddata.gz', 2100190], ['worker.min.js', 111269], ['tesseract.min.js', 62920]];
  let cancelada = false, lectores = [];

  /* ---------- la descarga, una sola vez ---------- */
  async function faltan() {
    const c = await caches.open(COPIA), r = [];
    for (const p of PARTES) if (!(await c.match(LIB + p[0]))) r.push(p);
    return r;
  }
  async function bajar() {
    const c = await caches.open(COPIA), lista = await faltan(), total = lista.reduce((s, p) => s + p[1], 0);
    let hecho = 0;
    for (const [nombre, peso] of lista) {
      const r = await fetch(LIB + nombre).catch(() => null);
      if (!r?.ok) throw new Error('La primera vez hace falta internet para bajar el lector de texto. Conectate y probá de nuevo.');
      const lector = r.body.getReader(), trozos = []; let van = 0;
      for (;;) {
        const { done, value } = await lector.read().catch(() => { throw new Error('Se cortó la descarga. Probá de nuevo.'); });
        if (cancelada) { lector.cancel().catch(() => {}); throw new Error('Cancelado.'); }
        if (done) break;
        trozos.push(value); van += value.length;
        avisar('Bajando el lector de texto, por única vez: ' + Math.min(99, Math.floor((hecho + van) / total * 100)) + ' %', true);
      }
      if (van !== peso) throw new Error('La descarga quedó incompleta. Probá de nuevo.');
      await c.put(LIB + nombre, new Response(new Blob(trozos), { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } }))
        .catch(() => { throw new Error('No hay lugar en este equipo para guardar el lector de texto.'); });
      hecho += peso;
    }
  }
  async function preparar(cuantos) {
    await bajar();
    if (!window.Tesseract) await new Promise((ok, mal) => { const s = crear('script', { src: LIB + 'tesseract.min.js', onload: ok, onerror: () => mal(new Error('No se pudo abrir el lector de texto. Cerrá y abrí el portal.')) }); document.head.append(s); });
    while (lectores.length < cuantos) {
      const w = await Tesseract.createWorker('spa', 1, { workerPath: LIB + 'worker.min.js', corePath: LIB + 'tesseract-core-simd-lstm.wasm.js', langPath: LIB.slice(0, -1), cacheMethod: 'none', workerBlobURL: false, errorHandler: e => console.warn(e) });
      if (cancelada) { w.terminate(); throw new Error('Cancelado.'); }
      lectores.push(w);
    }
  }
  function soltar() { lectores.forEach(w => w.terminate()); lectores = []; }

  /* ---------- leer ---------- */
  async function foto(p, lado, giro = 0) {
    const m = await D.medidas(p), h = await D.hojaVista(p), v = h.getViewport({ scale: lado / Math.max(m.w, m.h), rotation: (m.giro + giro) % 360 });
    const c = crear('canvas', { width: Math.round(v.width), height: Math.round(v.height) }), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    await h.render({ canvasContext: x, viewport: v }).promise;
    return { c, v };
  }
  const SIRVE = /[\p{L}\p{N}]/u;
  async function mirar(w, c) {
    const { data } = await w.recognize(c, {}, { blocks: true, text: false }), renglones = [];
    for (const b of data.blocks || []) for (const q of b.paragraphs) for (const l of q.lines) {
      const ps = l.words.filter(x => x.confidence >= (SIRVE.test(x.text) ? 30 : 70) && x.text.trim());
      if (ps.length) renglones.push({ base: l.baseline, alto: l.bbox.y1 - l.bbox.y0, ps: ps.map(x => ({ t: x.text, ...x.bbox, c: x.confidence })) });
    }
    const todas = renglones.flatMap(l => l.ps).filter(x => SIRVE.test(x.t));
    // Cuánto se entendió: letras leídas con seguridad.
    const puntos = todas.reduce((s, x) => s + (x.c > 80 && x.t.length > 2 ? x.t.length : 0), 0), vistas = (data.blocks || []).flatMap(b => b.paragraphs.flatMap(q => q.lines.flatMap(l => l.words))).reduce((s, x) => s + x.text.length, 0);
    return { renglones, puntos, claro: vistas ? puntos / vistas : 0 };
  }
  async function leer(w, p) {
    let { c, v } = await foto(p, 3300), r = await mirar(w, c), giro = 0;
    if (r.puntos < 40 || r.claro < 0.5) { // se entendió poco: puede estar de costado o cabeza abajo
      const pruebas = [];
      for (const g of [90, 270, 180]) { if (cancelada) break; const f = await foto(p, 1700, g); pruebas.push({ g, n: (await mirar(w, f.c)).puntos }); f.c.width = 0; }
      const mejor = pruebas.sort((a, b) => b.n - a.n)[0];
      if (mejor?.n > Math.max(30, r.puntos * 1.5)) { giro = mejor.g; c.width = 0; ({ c, v } = await foto(p, 3300, giro)); r = await mirar(w, c); }
    }
    c.width = c.height = 0;
    // Del dibujo a la hoja: cada palabra con dónde empieza, dónde termina y cuánto sube la letra.
    const renglones = [];
    for (const l of r.renglones) {
      const palabras = []; renglones.push(palabras);
      const { x0, y0, x1, y1 } = l.base, inc = x1 > x0 ? (y1 - y0) / (x1 - x0) : 0, firme = Math.abs(inc) < 0.3 && y0 > 0;
      l.ps.forEach((x, i) => {
        const y = a => firme ? y0 + (a - x0) * inc : x.y1, sig = l.ps[i + 1];
        const A = v.convertToPdfPoint(x.x0, y(x.x0)), B = v.convertToPdfPoint(x.x1, y(x.x1)), alto = Math.max(4, l.alto * 0.8), C = v.convertToPdfPoint(x.x0, y(x.x0) - alto);
        palabras.push({ t: x.t, A, B, tam: Math.hypot(C[0] - A[0], C[1] - A[1]), S: sig && sig.x0 > x.x1 ? v.convertToPdfPoint(sig.x0, y(sig.x0)) : null });
      });
    }
    return { renglones, giro };
  }

  async function tieneTexto(p) { const t = await (await D.hoja(p)).getTextContent(); return t.items.reduce((s, i) => s + i.str.trim().length, 0) > 15; }

  // Lee varias páginas. Devuelve qué pasó con ellas para poder contarlo.
  async function reconocer(paginas) {
    cancelada = false; $('cancelarleer').hidden = false;
    try {
      const faltanLeer = []; for (const p of paginas) if (!await tieneTexto(p)) faltanLeer.push({ id: p.id, src: p.src, idx: p.idx, p: structuredClone(p) });
      if (!faltanLeer.length) return { leidas: 0, vacias: 0, giradas: 0, tenian: paginas.length };
      avisar('Preparando el lector de texto…', true);
      const tactil = matchMedia('(pointer:coarse)').matches, cuantos = Math.min(faltanLeer.length, tactil ? 1 : Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2))));
      await preparar(cuantos);
      const hechas = []; let sig = 0, n = 0;
      const decir = () => avisar('Leyendo… ' + n + ' de ' + faltanLeer.length + (faltanLeer.length === 1 ? ' página' : ' páginas') + '. Puede tardar unos segundos por página.', true);
      decir();
      await Promise.all(lectores.slice(0, cuantos).map(async w => {
        while (sig < faltanLeer.length && !cancelada) { const f = faltanLeer[sig++], r = await leer(w, f.p); if (cancelada) return; hechas.push({ ...f, ...r }); n++; decir(); }
      }));
      if (cancelada && !hechas.length) return null;
      const buenas = hechas.filter(h => h.renglones.length);
      if (buenas.length) { avisar('Guardando el texto en el PDF…', true); await D.ponerTexto(buenas); }
      return { leidas: buenas.length, vacias: hechas.length - buenas.length, giradas: buenas.filter(h => h.giro).length, tenian: paginas.length - faltanLeer.length, cancelada };
    } finally { $('cancelarleer').hidden = true; soltar(); }
  }
  function contar(r) {
    if (!r) return 'Cancelado.';
    const l = [];
    if (r.leidas) l.push((r.cancelada ? 'Cancelado, pero quedó ' : 'Listo: se reconoció ') + 'el texto de ' + pags(r.leidas) + '. Ya se puede copiar y buscar.');
    if (r.giradas) l.push(r.giradas === 1 ? 'Había 1 de costado y quedó derecha.' : 'Había ' + r.giradas + ' de costado y quedaron derechas.');
    if (r.vacias) l.push('En ' + pags(r.vacias) + ' no se encontró texto que se pueda leer.');
    if (r.tenian) l.push((r.tenian === 1 ? '1 página ya tenía' : r.tenian + ' páginas ya tenían') + ' texto.');
    return l.join('\n');
  }
  // Cancelar espera a que termine la página que se está leyendo. Lo que ya se leyó se conserva.
  $('cancelarleer').onclick = () => { cancelada = true; avisar('Cancelando… termina la página que está leyendo.', true); };
  async function verPeso() {
    const f = await faltan().catch(() => []);
    $('leerpeso').hidden = !f.length; $('leerpeso').textContent = 'La primera vez baja el lector de texto (' + Math.ceil(f.reduce((s, p) => s + p[1], 0) / 1e6) + ' MB). Después anda sin internet.';
  }
  return { reconocer: async ps => { try { return contar(await reconocer(ps)); } finally { verPeso(); } }, verPeso };
})();

$('leer').onclick = () => tarea('Buscando páginas sin texto…', async () => {
  const ps = $('leercuales').value === 'elegidas' ? elegidas() : [...D.estado.paginas];
  if (!ps.length) throw new Error('No hay páginas elegidas. Elegilas en «Páginas».');
  return Lectura.reconocer(ps);
});
$('leerhoja').onclick = () => tarea('Preparando el lector de texto…', () => Lectura.reconocer([pagina()]));
$('atxt').onclick = () => tarea('Juntando el texto…', async () => {
  const l = []; for (const p of D.estado.paginas) l.push(await textoDe(p));
  const t = l.filter(Boolean).join('\r\n\r\n').replace(/\r?\n/g, '\r\n');
  if (!t) throw new Error('El documento no tiene texto. Si es un escaneo, primero reconocé el texto.');
  const n = await guardarUno(new Blob(['\ufeff' + t], { type: 'text/plain' }), nombreCorto() + '.txt');
  return n && 'Guardado: ' + n + '.';
});
tabs.find(b => b.dataset.t === 'partes').addEventListener('click', Lectura.verPeso);
