// El documento de trabajo de «Editar PDF».
// Los archivos abiertos (fuentes) no se tocan nunca. «estado» es la lista de páginas con lo que se les puso encima,
// y recién al guardar se arma un PDF nuevo. Por eso deshacer es volver a un estado anterior.
const Documento = (() => {
  const { PDFDocument, PDFName, PDFDict, PDFRef, PDFArray, PDFStream, PDFInvalidObject, PDFPageLeaf, PDFPageTree, PDFRawStream, StandardFonts, BlendMode, rgb, degrees } = PDFLib;
  pdfjsLib.GlobalWorkerOptions.workerSrc = '../../librerias/pdfjs/pdf.worker.min.js';
  const A4 = [595.28, 841.89];
  const INTERLINEA = 1.25;

  const fuentes = new Map();  // id → { id, nombre, blob, n, campos, vista }
  const recursos = new Map(); // id → { id, blob, w, h, png, dibujo }
  const nuevoId = () => crypto.randomUUID();
  const vacio = () => ({
    nombre: '', nombrePropio: false, primero: '', paginas: [], datos: null,
    clave: null, // { id, limites, sola }: con qué contraseña se guarda. La clave misma no va acá: la tiene «Clave».
    marcas: {
      en: null, // null: todas las páginas; si no, la lista de ids
      num: { on: false, fmt: 'Página {n} de {total}', pos: 'ad', sinPortada: false },
      fijo: { on: false, txt: '', pos: 'ri', tam: 10 },
      marca: { on: false, txt: '', op: 0.25, diag: true }
    }
  });
  let estado = vacio(), atras = [], adelante = [], ultimaClave = null, version = 0, sucio = false;
  let avisar = () => {};

  /* ---------- medidas del texto: las mismas letras que quedan en el PDF ---------- */
  let letra, negrita;
  const listo = (async () => {
    const d = await PDFDocument.create();
    letra = await d.embedFont(StandardFonts.Helvetica);
    negrita = await d.embedFont(StandardFonts.HelveticaBold);
  })();
  const sirve = new Map();
  function sePuede(c) {
    if (!sirve.has(c)) { try { letra.encodeText(c); sirve.set(c, true); } catch (e) { sirve.set(c, false); } }
    return sirve.get(c);
  }
  const normal = t => String(t).normalize('NFC').replace(/\r/g, '').replace(/\t/g, '    ');
  const raros = t => [...new Set([...normal(t)].filter(c => c !== '\n' && !sePuede(c)))];
  const limpio = t => [...normal(t)].filter(c => c === '\n' || sePuede(c)).join('');
  const ancho = (t, tam, neg) => (neg ? negrita : letra).widthOfTextAtSize(t, tam);
  function medida(o) {
    if (o.tipo !== 'texto') return { w: o.w, h: o.h };
    const l = limpio(o.txt).split('\n'), borde = o.fondo ? o.tam * 2 * (o.aire ?? 0.45) : 0;
    return { w: Math.max(o.tam, o.minimo || 0, ...l.map(x => ancho(x, o.tam, o.neg))) + borde, h: l.length * o.tam * INTERLINEA + borde };
  }

  /* ---------- posiciones ----------
     Los objetos se guardan en el marco de la página tal como vino (sin el giro que le dio la persona).
     Lo que se ve y lo que se arma usan el marco final, ya girado, con la y hacia abajo. */
  const alFinal = (x, y, rot, W, H) => rot === 90 ? [H - y, x] : rot === 180 ? [W - x, H - y] : rot === 270 ? [y, W - x] : [x, y];
  const alOrigen = (x, y, rot, W, H) => rot === 90 ? [y, H - x] : rot === 180 ? [W - x, H - y] : rot === 270 ? [W - y, x] : [x, y];
  const girarVector = (dx, dy, ang) => { const a = ang * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [dx * c - dy * s, dx * s + dy * c]; };

  const vista = f => f.vista ||= f.blob.arrayBuffer().then(b => pdfjsLib.getDocument({ data: new Uint8Array(b), isEvalSupported: false }).promise);
  async function hoja(p) { return (await vista(fuentes.get(p.src))).getPage(p.idx + 1); }
  // Medidas de la página como vino y como queda.
  async function medidas(p) {
    const h = await hoja(p), v = h.getViewport({ scale: 1 });
    const g = p.rot % 180 !== 0;
    return { hoja: h, W: v.width, H: v.height, w: g ? v.height : v.width, h: g ? v.width : v.height, giro: (h.rotate + p.rot) % 360 };
  }

  /* ---------- imágenes que ya venían en la página ----------
     Un objeto «propia» dice cómo queda la imagen número k del archivo. No va encima: cambia la página misma. */
  const cambiosDe = p => p.objs.filter(o => o.tipo === 'propia');
  // Un objeto «letra» dice qué pasa a decir el renglón número k. También cambia la página misma.
  const letrasDe = p => p.objs.filter(o => o.tipo === 'letra' && o.txt !== o.de);
  const firmaDe = p => { const c = cambiosDe(p), l = letrasDe(p); return (l.length ? JSON.stringify(l.map(o => [o.k, o.txt, o.alin, o.usa])) : '') + (c.length ? JSON.stringify(c.map(o => [o.k, o.cx, o.cy, o.w, o.h, o.ang, o.rec, o.borrada])) : ''); };
  let abierto = null; // el último archivo leído, para no abrirlo de nuevo con cada cambio
  function leido(id) {
    if (abierto?.id !== id) abierto = { id, doc: fuentes.get(id).blob.arrayBuffer().then(b => PDFDocument.load(b, { updateMetadata: false })) };
    return abierto.doc;
  }
  const enPantalla = h => h.getViewport({ scale: 1 }).transform;
  async function imagenesDe(p) {
    const h = await hoja(p), v = h.getViewport({ scale: 1 }), d = await leido(p.src);
    return Imagenes.buscar(d.getPage(p.idx), v.transform, v.width, v.height).map(i => ({ ...i, ...i.orig, id: 'propia' + i.k, tipo: 'propia' }));
  }
  // Los renglones escritos en la página. «tapa»: no se puede cambiar por dentro (un escaneo, o una letra rara) y hay que escribir encima.
  async function renglonesDe(p) {
    const h = await hoja(p), v = h.getViewport({ scale: 1 }), d = await leido(p.src), t = await leerTexto(h);
    let rs = []; try { rs = await Textos.buscar(d.getPage(p.idx), v.transform, v.width, v.height); } catch (e) { console.warn('No se pudo leer el texto por dentro', e); }
    const junto = s => s.normalize('NFKC').replace(/\s/g, ''), otros = t.items.filter(i => i.transform && i.str.trim()).map(i => {
      const n = Math.hypot(i.transform[0], i.transform[1]) || 1, dir = [i.transform[0] / n, i.transform[1] / n], pt = (s, n2) => v.convertToViewportPoint(i.transform[4] + dir[0] * s - dir[1] * n2, i.transform[5] + dir[1] * s + dir[0] * n2);
      const tam = Math.hypot(i.transform[2], i.transform[3]), a = pt(0, 0), b = pt(i.width, 0), c = pt(i.width / 2, tam * 0.33);
      return { txt: i.str, a, b, cx: c[0], cy: c[1], w: i.width, h: tam * 1.2, tam, ang: (Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) * 18000 / Math.PI) / 100 + 360) % 360 };
    });
    // Se comprueba contra lo que lee el visor: si no coinciden las letras, no se toca por dentro.
    const enCaja = (r, x, y) => { const [dx, dy] = girarVector(x - r.cx, y - r.cy, -r.ang); return Math.abs(dx) <= r.w / 2 + 1 && Math.abs(dy) <= r.h / 2; };
    const buenos = [], sueltos = new Set(otros);
    for (const r of rs) {
      const suyos = otros.filter(i => enCaja(r, i.cx, i.cy) || enCaja(i, r.cx, r.cy)), dicen = new Set(junto(suyos.map(i => i.txt).join('')));
      if (!r.sano || !suyos.length || [...junto(r.txt)].some(c => !dicen.has(c))) continue;
      suyos.forEach(i => sueltos.delete(i)); buenos.push({ ...r, tapa: r.Tr === 3 });
    }
    // Los que quedan se juntan por renglón.
    const resto = [];
    for (const i of sueltos) {
      const u = resto[resto.length - 1], [dx, dy] = u ? girarVector(i.a[0] - u.b[0], i.a[1] - u.b[1], -u.ang) : [];
      if (u && Math.abs(i.ang - u.ang) < 1 && Math.abs(dy) < u.tam * 0.2 && dx > -u.tam * 0.3 && dx < u.tam) {
        u.txt += (dx > u.tam * 0.12 && !/\s$/.test(u.txt) && !/^\s/.test(i.txt) ? ' ' : '') + i.txt; u.b = i.b; u.w = Math.hypot(u.b[0] - u.a[0], u.b[1] - u.a[1]);
        const [ex, ey] = girarVector(u.w / 2, -u.tam * 0.33, u.ang); u.cx = u.a[0] + ex; u.cy = u.a[1] + ey;
      } else resto.push({ ...i, tapa: true });
    }
    return [...buenos, ...resto.map((r, i) => ({ ...r, k: 't' + i }))].filter(r => r.txt.trim());
  }
  const letraComun = doc => { const m = new Map(); return cual => { if (!m.has(cual)) m.set(cual, doc.embedFont(StandardFonts[cual])); return m.get(cual); }; };
  async function corregir(pg, p, comun) {
    const l = letrasDe(p); if (!l.length) return;
    await Textos.listo;
    await Textos.aplicar(pg, l, async cual => pg.node.newFontDictionary('Letra', (await comun(cual)).ref).decodeText());
  }
  async function incrustar(doc, rec, puestas) {
    if (!puestas.has(rec)) {
      const r = recursos.get(rec), b = await r.blob.arrayBuffer();
      puestas.set(rec, r.png ? await doc.embedPng(b) : await doc.embedJpg(b));
    }
    return puestas.get(rec);
  }
  // La página para mostrar, con sus imágenes ya cambiadas. Se arma un PDF de una sola hoja.
  const cambiadas = new Map();
  function hojaVista(p) {
    const firma = firmaDe(p);
    if (!firma) return hoja(p);
    const k = p.src + ':' + p.idx + ':' + firma;
    if (!cambiadas.has(k)) {
      cambiadas.set(k, (async () => {
        const src = await leido(p.src), d = await PDFDocument.create(), copiar = PDFLib.PDFObjectCopier.for(src.context, d.context), V = enPantalla(await hoja(p));
        const nodo = copiar.copy(src.getPage(p.idx).node), pg = PDFLib.PDFPage.of(nodo, d.context.register(nodo), d), capasOC = src.catalog.get(PDFName.of('OCProperties'));
        d.addPage(pg);
        if (capasOC) d.catalog.set(PDFName.of('OCProperties'), copiar.copy(capasOC));
        const puestas = new Map();
        await corregir(pg, p, letraComun(d));
        await Imagenes.aplicar(pg, V, cambiosDe(p), async rec => (await incrustar(d, rec, puestas)).ref);
        await d.flush(); limpiar(d);
        return pdfjsLib.getDocument({ data: await d.save({ updateFieldAppearances: false }), isEvalSupported: false }).promise;
      })());
      cambiadas.get(k).catch(() => cambiadas.delete(k));
      if (cambiadas.size > 12) { const [v, doc] = cambiadas.entries().next().value; cambiadas.delete(v); setTimeout(() => doc.then(x => x.destroy()).catch(() => {}), 5000); }
    }
    return cambiadas.get(k).then(d => d.getPage(1));
  }

  // Todo lo que va encima de una página, en el marco final. Lo usan la pantalla y el PDF, así salen iguales.
  function capas(p, m, est = estado) {
    const out = [], i = est.paginas.indexOf(p), M = est.marcas, total = est.paginas.length;
    const { w, h } = m;
    const conMarcas = !M.en || M.en.includes(p.id);
    const texto = (txt, x, y, tam, extra) => out.push({ tipo: 'linea', txt, x, y, tam, ang: 0, neg: false, color: '#262626', op: 1, ...extra });
    const fijo = limpio(M.fijo.txt).replace(/\n/g, ' ').trim(), marca = limpio(M.marca.txt).replace(/\n/g, ' ').trim();
    if (conMarcas && M.marca.on && marca) {
      const a = M.marca.diag ? Math.atan2(h, w) : 0, largo = M.marca.diag ? Math.hypot(w, h) * 0.65 : w * 0.75;
      const tam = Math.min(110, largo / ancho(marca, 1, true)), t = ancho(marca, tam, true) / 2, alto = tam * 0.35;
      texto(marca, w / 2 - t * Math.cos(a) + alto * Math.sin(a), h / 2 + t * Math.sin(a) + alto * Math.cos(a), tam,
        { neg: true, color: '#808080', op: M.marca.op, ang: -a * 180 / Math.PI });
    }
    for (const o of p.objs) {
      if (o.tipo === 'propia' || o.tipo === 'letra') continue;
      const [cx, cy] = alFinal(o.cx, o.cy, p.rot, m.W, m.H), ang = (o.ang + p.rot + 360) % 360, d = medida(o);
      if (o.tipo === 'campo') {
        out.push({ ...o, x: cx, y: cy, ang });
        if (o.alLado && (o.clase === 'casilla' || o.clase === 'opcion')) {
          const [dx, dy] = girarVector(o.w / 2 + 5, o.tam * 0.35, ang), t = limpio(o.clase === 'opcion' ? o.valor : o.nombre);
          if (t.trim()) texto(t, cx + dx, cy + dy, o.tam, { ang, color: '#000000' });
        }
        continue;
      }
      if (o.tipo === 'img') { out.push({ tipo: 'img', rec: o.rec, x: cx, y: cy, w: o.w, h: o.h, ang }); continue; }
      if (o.tipo === 'rect') { out.push({ tipo: 'rect', x: cx, y: cy, w: o.w, h: o.h, ang, color: o.color, tapa: o.clase === 'tapar', mezcla: o.clase === 'resaltar' }); continue; }
      if (o.tipo === 'trazo') {
        // Los puntos van de -0.5 a 0.5 del tamaño, así se puede agrandar sin rehacerlos.
        const pts = o.pts.map(([x, y]) => { const [dx, dy] = girarVector(x * o.w, y * o.h, ang); return [cx + dx, cy + dy]; });
        out.push({ tipo: 'trazo', pts, color: o.color, grosor: o.grosor });
        if (o.clase === 'flecha') {
          const [a, b] = [pts[0], pts[pts.length - 1]], g = Math.atan2(b[1] - a[1], b[0] - a[0]), l = 6 + o.grosor * 3;
          const punta = s => [b[0] - l * Math.cos(g + s * 0.5), b[1] - l * Math.sin(g + s * 0.5)];
          out.push({ tipo: 'trazo', pts: [punta(1), b, punta(-1)], color: o.color, grosor: o.grosor });
        }
        continue;
      }
      if (o.fondo) out.push({ tipo: 'rect', x: cx, y: cy, w: d.w, h: d.h, ang, color: o.fondo });
      const borde = o.fondo ? o.tam * (o.aire ?? 0.45) : 0;
      limpio(o.txt).split('\n').forEach((l, k) => {
        if (!l.trim()) return;
        const [dx, dy] = girarVector(-d.w / 2 + borde, -d.h / 2 + borde + (k * INTERLINEA + 0.95) * o.tam, ang);
        texto(l, cx + dx, cy + dy, o.tam, { neg: o.neg, color: o.color, ang });
      });
    }
    const ubicar = (pos, tw, tam, corrido) => ({
      x: pos[1] === 'i' ? 28 : pos[1] === 'c' ? (w - tw) / 2 : w - 28 - tw,
      y: pos[0] === 'r' ? 24 + tam + corrido : h - 24 - corrido
    });
    const numera = conMarcas && M.num.on && !(M.num.sinPortada && i === 0);
    if (numera) {
      const s = M.num.sinPortada ? 1 : 0, t = M.num.fmt.replace('{n}', i + 1 - s).replace('{total}', total - s);
      const u = ubicar(M.num.pos, ancho(t, 9), 9, 0);
      texto(t, u.x, u.y, 9);
    }
    if (conMarcas && M.fijo.on && fijo) {
      const u = ubicar(M.fijo.pos, ancho(fijo, M.fijo.tam), M.fijo.tam, numera && M.num.pos === M.fijo.pos ? 14 : 0);
      texto(fijo, u.x, u.y, M.fijo.tam);
    }
    return [...out.filter(c => !c.tapa), ...out.filter(c => c.tapa)]; // lo tapado queda arriba de todo
  }

  async function dibujarCapas(ctx, lista, escala) {
    for (const c of lista) if (c.tipo === 'img') await dibujo(c.rec);
    for (const c of lista) {
      ctx.save();
      ctx.scale(escala, escala);
      if (c.tipo === 'trazo') {
        ctx.strokeStyle = c.color; ctx.lineWidth = c.grosor; ctx.lineCap = ctx.lineJoin = 'round';
        ctx.beginPath(); c.pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
        ctx.restore(); continue;
      }
      ctx.translate(c.x, c.y);
      ctx.rotate(c.ang * Math.PI / 180);
      if (c.tipo === 'img') ctx.drawImage(recursos.get(c.rec).dibujo, -c.w / 2, -c.h / 2, c.w, c.h);
      else if (c.tipo === 'rect') {
        if (c.mezcla) ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = c.color; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      } else if (c.tipo === 'campo') dibujarCampo(ctx, c);
      else {
        ctx.globalAlpha = c.op; ctx.fillStyle = c.color;
        ctx.font = (c.neg ? 'bold ' : '') + '100px Helvetica, Arial, "Liberation Sans", sans-serif';
        // La letra del equipo puede ser apenas distinta: se ajusta al ancho real que va a tener en el PDF.
        const real = ancho(c.txt, 100, c.neg), aca = ctx.measureText(c.txt).width || real;
        ctx.scale(c.tam / 100 * real / aca, c.tam / 100);
        ctx.fillText(c.txt, 0, 0);
      }
      ctx.restore();
    }
  }
  // Cómo se ve un campo mientras se arma el formulario. En el PDF queda vacío, listo para completar.
  function dibujarCampo(ctx, c) {
    const { w, h } = c, x = -w / 2, y = -h / 2;
    ctx.fillStyle = 'rgba(92,184,196,.28)'; ctx.strokeStyle = '#0f5e6b'; ctx.lineWidth = 0.8;
    if (!c.borde) ctx.setLineDash([3, 2]);
    ctx.beginPath();
    if (c.clase === 'opcion') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, 7); else ctx.rect(x, y, w, h);
    ctx.fill(); ctx.stroke();
    if (c.clase === 'casilla' || c.clase === 'opcion') return;
    ctx.setLineDash([]);
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const lista = c.clase === 'lista', t = Math.min(c.tam, 11);
    ctx.fillStyle = '#0f5e6b'; ctx.font = t + 'px Helvetica, Arial, sans-serif'; ctx.textBaseline = 'middle';
    if (lista) c.opciones.forEach((o, i) => ctx.fillText(o, x + 4, y + t * (0.8 + i * 1.25)));
    else ctx.fillText(c.nombre + (c.obligatorio ? ' *' : ''), x + 4, c.largo ? y + t * 0.8 : 0);
    if (c.clase === 'desplegable' || c.clase === 'fecha') {
      const d = Math.min(h * 0.5, 9), a = w / 2 - d - 4;
      ctx.clearRect(a - 3, y + 1, d + 6, h - 2); ctx.fillStyle = '#d6ecef'; ctx.fillRect(a - 3, y + 0.5, d + 7, h - 1); ctx.fillStyle = '#0f5e6b';
      if (c.clase === 'fecha') { ctx.strokeRect(a, -d / 2, d, d); ctx.fillRect(a, -d / 2, d, d * 0.3); }
      else { ctx.beginPath(); ctx.moveTo(a, -d * 0.3); ctx.lineTo(a + d, -d * 0.3); ctx.lineTo(a + d / 2, d * 0.35); ctx.fill(); }
    }
    ctx.restore();
  }
  async function dibujo(id) { const r = recursos.get(id); return r.dibujo ||= await createImageBitmap(r.blob); }

  /* ---------- cambios y deshacer ---------- */
  const copia = e => structuredClone(e);
  // clave: los cambios seguidos con la misma clave (escribir, mover una barra) se deshacen juntos.
  function cambiar(fn, clave = null) {
    if (!clave || clave !== ultimaClave) { atras.push(copia(estado)); if (atras.length > 100) atras.shift(); }
    ultimaClave = clave; adelante = [];
    fn(estado);
    tocado();
  }
  function tocado() {
    if (!estado.nombrePropio) {
      const usados = new Set(estado.paginas.map(p => p.src));
      if (usados.size && [...usados].every(s => fuentes.get(s).escaneo)) estado.nombre = estado.primero;
      else if (usados.size) estado.nombre = estado.primero + (usados.size > 1 ? ' - unido' : ' - editado');
    }
    version++; sucio = true; avisar(); recordar();
  }
  function volver(de, a) {
    if (!de.length) return false;
    a.push(copia(estado)); estado = de.pop(); ultimaClave = null;
    version++; sucio = true; avisar(); recordar();
    return true;
  }

  /* ---------- abrir ---------- */
  const esPdf = f => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name);
  const esImagen = f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name);

  async function crearFuente(nombre, bytes) {
    let d;
    try { d = await PDFDocument.load(bytes, { updateMetadata: false }); }
    catch (e) { throw Object.assign(new Error('no se pudo leer como PDF'), { conClave: /encrypt/i.test(e.message || '') }); }
    let campos = 0, n;
    try { n = d.getPageCount(); } catch (e) { throw new Error('no se pudo leer como PDF'); }
    if (!n) throw new Error('no tiene páginas');
    try { if (d.catalog.getAcroForm()) campos = d.getForm().getFields().length; } catch (e) {}
    const f = { id: nuevoId(), nombre, blob: new Blob([bytes], { type: 'application/pdf' }), n, campos };
    try { await vista(f); } catch (e) { throw new Error('no se pudo leer como PDF'); }
    fuentes.set(f.id, f);
    return f;
  }

  // Endereza las fotos según el celular y achica las muy grandes: 3508 puntos es una hoja A4 a 300 ppp.
  async function prepararImagen(archivo, conTransparencia) {
    let bmp;
    try { bmp = await createImageBitmap(archivo); } catch (e) { throw new Error('no se pudo leer como imagen'); }
    const k = Math.min(1, 3508 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const x = c.getContext('2d');
    if (!conTransparencia) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
    x.drawImage(bmp, 0, 0, c.width, c.height);
    const png = conTransparencia;
    const blob = await new Promise(ok => c.toBlob(ok, png ? 'image/png' : 'image/jpeg', 0.92));
    if (!blob) throw new Error('la imagen es demasiado grande para este equipo');
    return { blob, w: c.width, h: c.height, png };
  }
  async function imagenAPdf(archivo) {
    const r = await prepararImagen(archivo, false), d = await PDFDocument.create();
    const img = await d.embedJpg(await r.blob.arrayBuffer());
    const [W, H] = r.w > r.h ? [A4[1], A4[0]] : A4, k = Math.min((W - 48) / r.w, (H - 48) / r.h);
    d.addPage([W, H]).drawImage(img, { x: (W - r.w * k) / 2, y: (H - r.h * k) / 2, width: r.w * k, height: r.h * k });
    return d.save();
  }

  // abrirClave(bytes, nombre): pide la contraseña y devuelve el PDF ya abierto, o null si no se sabe.
  async function agregar(archivos, avance = () => {}, abrirClave) {
    const errores = [], paginas = []; let clave = null, conClave = 0;
    for (const f of archivos) {
      avance(f.name);
      try {
        if (!esPdf(f) && !esImagen(f)) throw new Error('no es un PDF ni una imagen');
        const bytes = esPdf(f) ? new Uint8Array(await f.arrayBuffer()) : await imagenAPdf(f);
        const s = await crearFuente(f.name, bytes).catch(async e => {
          if (!e.conClave) throw e;
          const r = await abrirClave(bytes, f.name); if (!r) throw new Error('no se abrió porque falta la clave');
          const n = await crearFuente(f.name, r.bytes); clave ||= r.clave; if (r.clave) conClave++;
          return n;
        });
        for (let i = 0; i < s.n; i++) paginas.push({ id: nuevoId(), src: s.id, idx: i, rot: 0, objs: [] });
      } catch (e) { errores.push('«' + f.name + '»: ' + e.message); }
    }
    if (paginas.length) {
      if (estado.paginas.length) cambiar(e => { e.paginas.push(...paginas); e.clave ||= clave; });
      else { estado.clave = clave; estado.primero = fuentes.get(paginas[0].src).nombre.replace(/\.[^.]+$/, ''); estado.paginas.push(...paginas); tocado(); }
    }
    return { agregadas: paginas.length, errores, conClave };
  }
  // Suma una hoja escaneada, o la pone en lugar de la página «reemplaza». papel: medidas en milímetros.
  async function sumarEscaneo({ datos, w, h, papel, bn }, reemplaza) {
    const d = await PDFDocument.create(), pt = papel.map(v => v * 72 / 25.4), pg = d.addPage(pt);
    if (bn) { // un solo bit por punto: pesa mucho menos y queda nítido
      const fila = Math.ceil(w / 8), b = new Uint8Array(fila * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (datos[(y * w + x) * 4] > 127) b[y * fila + (x >> 3)] |= 128 >> (x & 7);
      const ref = d.context.register(d.context.flateStream(b, { Type: 'XObject', Subtype: 'Image', Width: w, Height: h, ColorSpace: 'DeviceGray', BitsPerComponent: 1 }));
      const nombre = pg.node.newXObject('Hoja', ref);
      pg.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(pt[0], 0, 0, pt[1], 0, 0), PDFLib.drawObject(nombre), PDFLib.popGraphicsState());
    } else {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').putImageData(new ImageData(datos, w, h), 0, 0);
      const j = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.82)); c.width = c.height = 0;
      if (!j) throw new Error('La hoja es demasiado grande para este equipo.');
      pg.drawImage(await d.embedJpg(await j.arrayBuffer()), { x: 0, y: 0, width: pt[0], height: pt[1] });
    }
    const hoy = new Date(), nombre = 'Escaneo ' + [hoy.getDate(), hoy.getMonth() + 1, hoy.getFullYear()].map(v => String(v).padStart(2, '0')).join('-');
    const f = await crearFuente(nombre + '.pdf', await d.save()), nueva = { id: nuevoId(), src: f.id, idx: 0, rot: 0, objs: [] };
    if (reemplaza) { cambiar(e => { const p = e.paginas.find(q => q.id === reemplaza); if (p) Object.assign(p, { src: f.id, idx: 0, rot: 0, objs: [] }); }); return; }
    f.escaneo = true;
    if (estado.paginas.length) cambiar(e => { e.paginas.push(nueva); });
    else { estado.primero = nombre; estado.paginas.push(nueva); tocado(); }
  }
  async function nuevoRecurso(archivo) {
    const r = { id: nuevoId(), ...await prepararImagen(archivo, !/jpe?g$/i.test(archivo.type)) };
    recursos.set(r.id, r);
    return r;
  }

  /* ---------- armar el PDF ---------- */
  const color = c => rgb(...[1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255));

  // Saca del archivo todo lo que ya no usa ninguna página. Sin esto, una página borrada no se ve pero sigue adentro.
  function limpiar(doc) {
    const x = doc.context, vivas = new Set(doc.getPages().map(p => p.ref.toString())), vistos = new Set();
    const cola = [x.trailerInfo.Root, x.trailerInfo.Info, x.trailerInfo.ID];
    let dudoso = false;
    while (cola.length) {
      const o = cola.pop();
      if (!o) continue;
      if (o instanceof PDFRef) {
        const k = o.toString();
        if (vistos.has(k)) continue;
        const d = x.lookup(o);
        if (d instanceof PDFDict && !vivas.has(k) && (d instanceof PDFPageLeaf || d.get(PDFName.of('Type')) === PDFName.of('Page'))) continue;
        vistos.add(k);
        if (d instanceof PDFInvalidObject) dudoso = true;
        cola.push(d);
      } else if (o instanceof PDFDict) cola.push(...o.values());
      else if (o instanceof PDFArray) cola.push(...o.asArray());
      else if (o instanceof PDFStream) cola.push(...o.dict.values());
    }
    if (dudoso) return;
    for (const [ref] of x.enumerateIndirectObjects()) if (!vistos.has(ref.toString())) x.delete(ref);
  }

  // Deja el documento solo con estas páginas, en este orden.
  function ordenar(doc, hojas) {
    for (const p of hojas) for (const k of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) {
      const n = PDFName.of(k), v = p.node.getInheritableAttribute(n);
      if (v && !p.node.get(n)) p.node.set(n, v);
    }
    const x = doc.context;
    const arbol = PDFPageTree.withContext(x);
    arbol.set(PDFName.of('Kids'), x.obj(hojas.map(p => p.ref)));
    arbol.set(PDFName.of('Count'), x.obj(hojas.length));
    const raiz = x.register(arbol);
    hojas.forEach(p => p.node.setParent(raiz));
    doc.catalog.set(PDFName.of('Pages'), raiz);
    doc.pageCache.invalidate(); doc.pageMap.clear(); doc.pageCount = undefined;
  }

  // Un campo de formulario cuyas páginas se borraron se saca entero, con lo que tenía escrito.
  function sacarCampos(doc, quedan) {
    if (!doc.catalog.getAcroForm()) return;
    const anotaciones = new Set();
    quedan.forEach(p => p.node.Annots()?.asArray().forEach(a => anotaciones.add(a instanceof PDFRef ? doc.context.lookup(a) : a)));
    const form = doc.getForm();
    for (const c of form.getFields()) {
      if (c.acroField.getWidgets().some(w => anotaciones.has(w.dict))) continue;
      form.acroForm.removeField(c.acroField);
    }
  }

  // Una página con algo tapado se convierte en una foto de sí misma: lo de abajo deja de existir en el archivo.
  const tapada = p => p.objs.some(o => o.clase === 'tapar');
  async function fotografiar(p) {
    const m = await medidas(p), escala = Math.min(200 / 72, 5000 / Math.max(m.w, m.h));
    const c = document.createElement('canvas');
    c.width = Math.round(m.w * escala); c.height = Math.round(m.h * escala);
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    const h = await hojaVista(p);
    await h.render({ canvasContext: x, viewport: h.getViewport({ scale: escala, rotation: m.giro }) }).promise;
    await dibujarCapas(x, capas(p, m).filter(c => c.tipo !== 'campo'), escala);
    const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.9));
    if (!b) throw new Error('No se pudo tapar una página: es demasiado grande para este equipo.');
    return { w: m.w, h: m.h, bytes: await b.arrayBuffer() };
  }

  // Crea los campos del formulario. Los objetos con el mismo «lazo» son un solo campo: se completan juntos.
  async function ponerCampos(doc, paginas, hojas, letraCampo) {
    const grupos = new Map();
    for (const p of paginas) {
      const suyos = p.objs.filter(o => o.tipo === 'campo');
      if (!suyos.length) continue;
      const m = await medidas(p), foto = tapada(p), v = m.hoja.getViewport({ scale: 1, rotation: m.giro });
      const lista = capas(p, m).filter(c => c.tipo === 'campo').sort((a, b) => Math.abs(a.y - b.y) > 6 ? a.y - b.y : a.x - b.x);
      hojas.get(p.id).node.set(PDFName.of('Tabs'), PDFName.of('R')); // con Tab se avanza por renglón
      for (const c of lista) {
        const [dx, dy] = girarVector(-c.w / 2, c.h / 2, c.ang);
        const [x, y] = foto ? [c.x + dx, m.h - c.y - dy] : v.convertToPdfPoint(c.x + dx, c.y + dy);
        if (!grupos.has(c.lazo)) grupos.set(c.lazo, []);
        grupos.get(c.lazo).push({ c, hoja: hojas.get(p.id), x, y, giro: ((foto ? 0 : m.giro) - c.ang + 720) % 360 });
      }
    }
    if (!grupos.size) return;
    const form = doc.getForm(), usados = new Set(form.getFields().flatMap(f => { const n = f.getName(); return n.split('.').map((_, i, l) => l.slice(0, i + 1).join('.')); }));
    // Algunos lectores buscan la letra acá cuando alguien completa el campo.
    const af = form.acroForm.dict, x = doc.context;
    let dr = af.lookup(PDFName.of('DR')); if (!(dr instanceof PDFDict)) { dr = x.obj({}); af.set(PDFName.of('DR'), dr); }
    let fs = dr.lookup(PDFName.of('Font')); if (!(fs instanceof PDFDict)) { fs = x.obj({}); dr.set(PDFName.of('Font'), fs); }
    fs.set(PDFName.of(letraCampo.name), letraCampo.ref);
    if (!af.get(PDFName.of('DA'))) af.set(PDFName.of('DA'), PDFLib.PDFString.of('/' + letraCampo.name + ' 0 Tf 0 g'));

    for (const items of grupos.values()) {
      const c = items[0].c, crudo = c.nombre.replace(/\./g, ' ').replace(/\s+/g, ' ').trim() || 'Campo';
      let nombre = crudo; for (let i = 2; usados.has(nombre); i++) nombre = crudo + ' ' + i;
      usados.add(nombre);
      const puesto = i => ({
        x: i.x, y: i.y, width: i.c.w, height: i.c.h, rotate: degrees(i.giro), font: letraCampo, textColor: rgb(0, 0, 0),
        backgroundColor: i.c.borde ? rgb(1, 1, 1) : undefined, borderColor: i.c.borde ? rgb(0.35, 0.42, 0.44) : undefined, borderWidth: i.c.borde ? 1 : 0
      });
      const opciones = [...new Set((c.opciones || []).map(o => limpio(o).trim()).filter(Boolean))];
      let f;
      if (c.clase === 'casilla') {
        f = form.createCheckBox(nombre); items.forEach(i => f.addToPage(i.hoja, puesto(i)));
        if (c.valorPuesto) f.check();
      } else if (c.clase === 'opcion') {
        f = form.createRadioGroup(nombre);
        const vistos = new Set();
        for (const i of items) {
          const b = i.c.valor.trim() || 'Opción'; let t = b; for (let k = 2; vistos.has(t); k++) t = b + ' ' + k;
          vistos.add(t); f.addOptionToPage(t, i.hoja, puesto(i));
          if (i.c.valorPuesto) f.select(t);
        }
      } else {
        if (c.clase === 'lista') { f = form.createOptionList(nombre); f.setOptions(opciones); if (c.varios) f.enableMultiselect(); }
        else if (c.clase === 'desplegable') { f = form.createDropdown(nombre); f.setOptions(opciones); }
        else {
          f = form.createTextField(nombre);
          if (c.largo) f.enableMultiline();
          if (c.maximo) f.setMaxLength(c.maximo);
          if (c.alin) f.setAlignment(c.alin);
        }
        if (c.valorPuesto?.length) {
          if (c.clase === 'lista') f.select(c.valorPuesto.filter(o => opciones.includes(o)));
          else if (c.clase === 'desplegable') { if (opciones.includes(c.valorPuesto)) f.select(c.valorPuesto); }
          else f.setText(limpio(c.maximo ? c.valorPuesto.slice(0, c.maximo) : c.valorPuesto));
        }
        items.forEach(i => f.addToPage(i.hoja, puesto(i)));
        f.setFontSize(c.tam); f.updateAppearances(letraCampo);
        if (c.clase === 'fecha') {
          const js = t => x.obj({ S: 'JavaScript', JS: PDFLib.PDFString.of(t) });
          f.acroField.dict.set(PDFName.of('AA'), x.obj({ K: js('AFDate_KeystrokeEx("dd/mm/yyyy");'), F: js('AFDate_FormatEx("dd/mm/yyyy");') }));
        }
      }
      if (c.obligatorio) f.enableRequired();
      f.acroField.dict.set(PDFName.of('TU'), PDFLib.PDFHexString.fromText(c.nombre.trim() + (c.clase === 'fecha' ? ' (día/mes/año)' : '')));
    }
  }

  // Pasa los campos que ya tiene un PDF a objetos que se pueden mover y cambiar.
  async function traerCampos(f) {
    const d = await PDFDocument.load(await f.blob.arrayBuffer(), { updateMetadata: false }), L = PDFLib, N = PDFName.of;
    const form = d.getForm(), hojas = d.getPages(), donde = new Map(), objs = [];
    hojas.forEach((h, i) => h.node.Annots()?.asArray().forEach(a => donde.set(d.context.lookup(a), i)));
    let quedan = 0;
    for (const c of form.getFields()) {
      const base = { tipo: 'campo', lazo: nuevoId(), nombre: c.acroField.dict.lookup(N('TU'))?.decodeText?.().replace(/ \(día\/mes\/año\)$/, '') || c.getName().split('.').pop(), obligatorio: c.isRequired() };
      const ws = c.acroField.getWidgets(), partes = [];
      if (c instanceof L.PDFTextField) {
        const js = c.acroField.dict.toString() + (c.acroField.dict.lookup(N('AA'))?.lookup?.(N('F'))?.toString() || '');
        Object.assign(base, { clase: /AFDate/.test(js) ? 'fecha' : 'texto', largo: c.isMultiline(), maximo: c.getMaxLength(), alin: c.getAlignment(), valorPuesto: c.getText() || '' });
      } else if (c instanceof L.PDFCheckBox) Object.assign(base, { clase: 'casilla', valorPuesto: c.isChecked() });
      else if (c instanceof L.PDFRadioGroup) base.clase = 'opcion';
      else if (c instanceof L.PDFDropdown) Object.assign(base, { clase: 'desplegable', opciones: c.getOptions(), valorPuesto: c.getSelected()[0] || '' });
      else if (c instanceof L.PDFOptionList) Object.assign(base, { clase: 'lista', opciones: c.getOptions(), valorPuesto: c.getSelected(), varios: c.isMultiselect() });
      else { quedan++; continue; } // firmas con certificado y botones quedan como están
      if (!ws.length || ws.some(w => !donde.has(w.dict))) { quedan++; continue; }
      const DA = c.acroField.getDefaultAppearance() || '', puntos = +(DA.match(/([\d.]+)\s+Tf/)?.[1] || 0);
      const ops = base.clase === 'opcion' ? c.getOptions() : [], puesta = base.clase === 'opcion' ? c.getSelected() : null;
      for (const [k, w] of ws.entries()) {
        const i = donde.get(w.dict), h = await (await vista(f)).getPage(i + 1), v = h.getViewport({ scale: 1 }), r = w.getRectangle();
        const [x0, y0, x1, y1] = v.convertToViewportRectangle([r.x, r.y, r.x + r.width, r.y + r.height]);
        const mk = w.getAppearanceCharacteristics(), ang = ((h.rotate - (mk?.getRotation() || 0)) % 360 + 360) % 360;
        let an = Math.abs(x1 - x0), al = Math.abs(y1 - y0); if (ang % 180) [an, al] = [al, an];
        // El recuadro se dibuja por el medio de su borde: se descuenta para que no crezca en cada vuelta.
        const borde = !!mk?.getBorderColor(), g = borde ? w.getBorderStyle()?.getWidth() ?? 1 : 0;
        an = Math.max(2, an - g); al = Math.max(2, al - g);
        partes.push([i, { ...structuredClone(base), id: nuevoId(), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: an, h: al, ang, borde, tam: puntos || Math.max(6, Math.min(12, Math.round(al * 0.6))),
          ...(base.clase === 'opcion' && { valor: ops[k] ?? String(k + 1), valorPuesto: puesta !== null && puesta !== undefined && puesta === ops[k] }) }]);
      }
      objs.push(...partes);
      for (const w of ws) {
        const an = hojas[donde.get(w.dict)].node.Annots();
        for (let i = an.size() - 1; i >= 0; i--) if (d.context.lookup(an.get(i)) === w.dict) an.remove(i);
      }
      form.acroForm.removeField(c.acroField);
    }
    limpiar(d);
    const n = await crearFuente(f.nombre, await d.save({ updateFieldAppearances: false }));
    cambiar(e => e.paginas.forEach(p => {
      if (p.src !== f.id) return;
      p.src = n.id; p.objs.push(...objs.filter(([i]) => i === p.idx).map(([, o]) => o));
    }));
    return { traidos: new Set(objs.map(([, o]) => o.lazo)).size, quedan };
  }
  // Deja fijo todo lo hecho en un PDF nuevo, para completar en el momento un formulario recién creado.
  async function fijar() {
    const n = await crearFuente(estado.nombre + '.pdf', new Uint8Array(await (await completo()).arrayBuffer()));
    cambiar(e => {
      e.paginas = Array.from({ length: n.n }, (_, i) => ({ id: nuevoId(), src: n.id, idx: i, rot: 0, objs: [] }));
      e.marcas = vacio().marcas;
    });
  }
  // Escribe el texto reconocido, invisible, en su lugar de cada página. hechas: [{ id, src, idx, giro, renglones }].
  async function ponerTexto(hechas) {
    const L = PDFLib, nuevas = new Map();
    for (const src of new Set(hechas.map(h => h.src))) {
      const f = fuentes.get(src); if (!f) continue;
      const d = await PDFDocument.load(await f.blob.arrayBuffer(), { updateMetadata: false }), fu = await d.embedFont(StandardFonts.Helvetica);
      for (const h of hechas.filter(x => x.src === src)) {
        const pg = d.getPage(h.idx), nombre = pg.node.newFontDictionary('Leida', fu.ref), ops = [L.pushGraphicsState(), L.beginText(), L.setTextRenderingMode(L.TextRenderingMode.Invisible), L.setFontAndSize(nombre, 1)];
        const poner = (t, A, B, tam) => { // la palabra ocupa justo de A a B
          const an = fu.widthOfTextAtSize(t, 1), x = (B[0] - A[0]), y = (B[1] - A[1]), largo = Math.hypot(x, y); if (!an || !largo) return;
          ops.push(L.setTextMatrix(x / an, y / an, -y / largo * tam, x / largo * tam, A[0], A[1]), L.showText(fu.encodeText(t)));
        };
        for (const l of h.renglones) {
          const tam = l.map(q => q.tam).sort((a, b) => a - b)[l.length >> 1];
          for (const q of l) { const t = limpio(q.t).replace(/\n/g, ''); if (!t) continue; poner(t, q.A, q.B, tam); if (q.S) poner(' ', q.B, q.S, tam); }
        }
        ops.push(L.endText(), L.popGraphicsState());
        pg.node.normalize(); pg.getContentStream(); pg.pushOperators(...ops);
      }
      const n = await crearFuente(f.nombre, await d.save({ updateFieldAppearances: false }));
      if (f.escaneo) n.escaneo = true;
      nuevas.set(src, n.id);
    }
    const giros = new Map(hechas.map(h => [h.id, h.giro]));
    cambiar(e => e.paginas.forEach(p => { if (!nuevas.has(p.src)) return; p.src = nuevas.get(p.src); if (giros.get(p.id)) p.rot = (p.rot + giros.get(p.id)) % 360; }));
  }
  // Cambia la parte visible de las páginas. zonas: id → [izq, arriba, der, abajo] como se ve, o null para volver a la hoja entera.
  // Lo recortado queda escondido en el archivo: por eso se puede recuperar.
  async function recortar(zonas) {
    const suyas = estado.paginas.filter(p => zonas.has(p.id)), nuevas = new Map(), antes = new Map();
    for (const p of suyas) antes.set(p.id, await medidas(p));
    for (const src of new Set(suyas.map(p => p.src))) {
      const f = fuentes.get(src), d = await PDFDocument.load(await f.blob.arrayBuffer(), { updateMetadata: false });
      for (const p of suyas.filter(q => q.src === src)) {
        const z = zonas.get(p.id), m = antes.get(p.id), pg = d.getPage(p.idx);
        if (!z) { const b = pg.getMediaBox(); pg.setCropBox(b.x, b.y, b.width, b.height); continue; }
        const v = m.hoja.getViewport({ scale: 1, rotation: m.giro }), [a, b] = v.convertToPdfPoint(z[0], z[1]), [c, e] = v.convertToPdfPoint(z[2], z[3]), [x0, y0, x1, y1] = m.hoja.view;
        const izq = Math.max(x0, Math.min(a, c)), aba = Math.max(y0, Math.min(b, e)), der = Math.min(x1, Math.max(a, c)), arr = Math.min(y1, Math.max(b, e));
        pg.setCropBox(izq, aba, der - izq, arr - aba);
      }
      const n = await crearFuente(f.nombre, await d.save({ updateFieldAppearances: false }));
      if (f.escaneo) n.escaneo = true;
      nuevas.set(src, n.id);
    }
    // Lo que se puso encima se guarda contando desde la esquina de la hoja, que ahora es otra.
    const corridas = new Map();
    for (const p of suyas) {
      const v = antes.get(p.id).hoja.getViewport({ scale: 1 }), w = (await hoja({ src: nuevas.get(p.src), idx: p.idx })).getViewport({ scale: 1 });
      const [x, y] = w.convertToViewportPoint(...v.convertToPdfPoint(0, 0)); corridas.set(p.id, [x, y]);
    }
    cambiar(e => e.paginas.forEach(p => {
      const c = corridas.get(p.id); if (nuevas.has(p.src)) p.src = nuevas.get(p.src);
      if (c) for (const o of p.objs) for (const q of [o, o.orig]) if (q) { q.cx += c[0]; q.cy += c[1]; }
    }));
  }
  // Si la hoja tiene bordes escondidos por un recorte anterior, de esta app o de otra.
  async function recortada(p) {
    const pg = (await leido(p.src)).getPage(p.idx), a = pg.getMediaBox(), b = pg.getCropBox();
    return a.width - b.width > 1 || a.height - b.height > 1;
  }

  // Qué páginas van en cada cara impresa. null: un lugar vacío.
  function repartir(ps, modo) {
    const caras = [];
    if (modo === 'folleto') {
      const n = Math.ceil(ps.length / 4) * 4, q = i => ps[i] || null;
      for (let i = 0; i < n / 2; i++) caras.push(i % 2 ? [q(i), q(n - 1 - i)] : [q(n - 1 - i), q(i)]);
    } else for (let i = 0; i < ps.length; i += +modo) caras.push(ps.slice(i, i + +modo));
    return caras;
  }
  // Arma un PDF nuevo con varias páginas en cada hoja. papel: [ancho, alto] en puntos.
  async function porHoja(caras, { modo, papel, linea }, cargados) {
    const usan = caras.flat().filter(Boolean), todas = usan.length === estado.paginas.length;
    const orden = todas ? estado.paginas : estado.paginas.filter(p => usan.includes(p));
    const blob = todas ? await completo() : await armar(orden, { cargados });
    const d = await PDFDocument.load(await blob.arrayBuffer(), { updateMetadata: false }), x = d.context, L = PDFLib, N = PDFName.of, hojas = d.getPages();
    if (d.catalog.getAcroForm()) try { d.getForm().updateFieldAppearances(await d.embedFont(StandardFonts.Helvetica)); } catch (e) { console.warn('Algún campo puede salir vacío', e); }
    const nums = (o, k, si) => { const a = o.lookup(N(k)); return a instanceof PDFArray ? a.asArray().map(v => x.lookup(v).asNumber()) : si; };
    const partes = new Map();
    for (const [i, p] of orden.entries()) {
      const pg = hojas[i], m = pg.getMediaBox(), c = pg.getCropBox(), giro = ((pg.getRotation().angle % 360) + 360) % 360;
      let x0 = Math.max(m.x, c.x), y0 = Math.max(m.y, c.y), x1 = Math.min(m.x + m.width, c.x + c.width), y1 = Math.min(m.y + m.height, c.y + c.height);
      if (x1 <= x0 || y1 <= y0) [x0, y0, x1, y1] = [m.x, m.y, m.x + m.width, m.y + m.height];
      const w = x1 - x0, h = y1 - y0, gira = giro % 180 !== 0, dibujos = [];
      const cont = pg.node.Contents();
      if (cont && !(cont instanceof PDFArray && !cont.size())) dibujos.push({ ref: (await d.embedPage(pg, { left: x0, bottom: y0, right: x1, top: y1 })).ref });
      // Los campos completados y las notas viven aparte de la página: se dibujan con el aspecto que tienen.
      for (const r of pg.node.Annots()?.asArray() || []) {
        const a = x.lookup(r); if (!(a instanceof PDFDict) || a.lookup(N('Subtype')) === N('Popup') || (a.lookup(N('F'))?.asNumber?.() || 0) & 2) continue;
        const ap = a.lookup(N('AP')); if (!(ap instanceof PDFDict)) continue;
        let ref = ap.get(N('N')), o = x.lookup(ref);
        if (o instanceof PDFDict) { const e = a.lookup(N('AS')); ref = e && o.get(e); o = ref && x.lookup(ref); }
        const R = nums(a, 'Rect'); if (!(o instanceof PDFStream) || !(ref instanceof PDFRef) || !R) continue;
        const B = nums(o.dict, 'BBox', [0, 0, 1, 1]), M = nums(o.dict, 'Matrix', [1, 0, 0, 1, 0, 0]);
        const px = [], py = []; for (const u of [B[0], B[2]]) for (const v of [B[1], B[3]]) { px.push(u * M[0] + v * M[2] + M[4]); py.push(u * M[1] + v * M[3] + M[5]); }
        const bx = Math.min(...px), by = Math.min(...py), bw = Math.max(...px) - bx, bh = Math.max(...py) - by; if (!bw || !bh) continue;
        const rx = Math.min(R[0], R[2]), ry = Math.min(R[1], R[3]), sx = Math.abs(R[2] - R[0]) / bw, sy = Math.abs(R[3] - R[1]) / bh;
        o.dict.set(N('Type'), N('XObject')); o.dict.set(N('Subtype'), N('Form'));
        dibujos.push({ ref, m: [sx, 0, 0, sy, rx - bx * sx, ry - by * sy] });
      }
      const a = giro === 90 ? [0, -1, 1, 0, -y0, x1] : giro === 180 ? [-1, 0, 0, -1, x1, y1] : giro === 270 ? [0, 1, -1, 0, y1, -x0] : [1, 0, 0, 1, -x0, -y0];
      partes.set(p.id, { w: gira ? h : w, h: gira ? w : h, a, dibujos, zona: [x0, y0, w, h] });
    }
    // La hoja va parada o acostada, y las páginas al lado o una abajo de la otra: gana lo que se ve más grande.
    const BORDE = 20, MEDIO = 16, [corto, largo] = [Math.min(...papel), Math.max(...papel)];
    const formas = modo === '4' ? [[corto, largo, 2, 2], [largo, corto, 2, 2]] : modo === 'folleto' ? [[largo, corto, 2, 1]] : [[largo, corto, 2, 1], [corto, largo, 1, 2]];
    const celda = ([W, H, c, f]) => [(W - BORDE * 2 - MEDIO * (c - 1)) / c, (H - BORDE * 2 - MEDIO * (f - 1)) / f];
    const total = fo => { const [w, h] = celda(fo); let s = 0; for (const q of partes.values()) s += Math.min(w / q.w, h / q.h); return s; };
    const forma = formas.sort((a, b) => total(b) - total(a))[0], [W, H, cols] = forma, [cw, ch] = celda(forma), salen = [];
    for (const cara of caras) {
      const pg = d.addPage([W, H]), ops = []; salen.push(pg);
      cara.forEach((p, i) => {
        if (!p) return;
        const q = partes.get(p.id), s = Math.min(cw / q.w, ch / q.h), X = BORDE + (i % cols) * (cw + MEDIO) + (cw - q.w * s) / 2, Y = H - BORDE - Math.floor(i / cols) * (ch + MEDIO) - ch + (ch - q.h * s) / 2;
        ops.push(L.pushGraphicsState(), L.concatTransformationMatrix(...q.a.map(v => v * s).map((v, k) => k === 4 ? v + X : k === 5 ? v + Y : v)), L.rectangle(...q.zona), L.clip(), L.endPath());
        for (const b of q.dibujos) {
          const nombre = pg.node.newXObject('Pagina', b.ref);
          ops.push(L.pushGraphicsState(), ...(b.m ? [L.concatTransformationMatrix(...b.m)] : []), L.drawObject(nombre), L.popGraphicsState());
        }
        ops.push(L.popGraphicsState());
        if (linea) ops.push(L.pushGraphicsState(), L.setStrokingColor(rgb(0.55, 0.55, 0.55)), L.setLineWidth(0.6), L.rectangle(X, Y, q.w * s, q.h * s), L.stroke(), L.popGraphicsState());
      });
      pg.pushOperators(...ops);
    }
    for (const k of ['AcroForm', 'Outlines', 'Names', 'Dests', 'OpenAction', 'PageLabels', 'PageMode', 'StructTreeRoot', 'MarkInfo']) d.catalog.delete(N(k));
    ordenar(d, salen);
    await d.flush(); limpiar(d);
    return new Blob([await d.save({ updateFieldAppearances: false, addDefaultPage: false })], { type: 'application/pdf' });
  }
  const camposCreados = () => new Set(estado.paginas.flatMap(p => p.objs.filter(o => o.tipo === 'campo').map(o => o.lazo))).size;

  // Propone un nombre para el campo con el texto que tiene al lado o arriba. x, y: centro, en el marco final.
  async function nombreCercano(p, x, y, w, h, porDerecha) {
    const m = await medidas(p), v = m.hoja.getViewport({ scale: 1, rotation: m.giro }), t = await m.hoja.getTextContent();
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y - h / 2, y1 = y + h / 2, izq = [], der = [], arr = [];
    for (const i of t.items) {
      if (!i.str.trim()) continue;
      const [a, b] = v.convertToViewportPoint(i.transform[4], i.transform[5]), [c, d] = v.convertToViewportPoint(i.transform[4] + i.transform[0] / Math.hypot(i.transform[0], i.transform[1]) * i.width, i.transform[5] + i.transform[1] / Math.hypot(i.transform[0], i.transform[1]) * i.width);
      if (Math.abs(d - b) > 2 || c <= a) continue; // solo renglones derechos
      const alto = Math.hypot(i.transform[2], i.transform[3]), medio = b - alto * 0.35, letra = (c - a) / i.str.length;
      if (medio > y0 - 3 && medio < y1 + 3) {
        if (a < x0 + 2) izq.push([a, Math.min(c, x0), i.str.slice(0, Math.round((x0 - a) / letra))]);
        if (c > x1 - 2) der.push([Math.max(a, x1), c, i.str.slice(Math.max(0, Math.round((x1 - a) / letra)))]);
      } else if (b < y0 + 2 && y0 - b < 14 && a < x1 && c > x0) arr.push([a, c, i.str]);
    }
    const limpiarNombre = s => s.replace(/[_.…:·*]+$|^[_.…:·*]+/g, '').replace(/\s+/g, ' ').trim();
    const cortar = s => s.split(/_{2,}|\.{3,}|…+|\s{3,}/).map(limpiarNombre).filter(Boolean);
    const juntar = l => l.sort((a, b) => a[0] - b[0]).reduce((s, i, k) => s + (k && i[0] - l[k - 1][1] > 14 ? '   ' : k && i[0] - l[k - 1][1] > 1 ? ' ' : '') + i[2], '');
    const deIzq = () => { const s = izq.sort((a, b) => a[0] - b[0]); return s.length && x0 - s[s.length - 1][1] < 60 ? cortar(juntar(s)).pop() : ''; };
    const deDer = () => { const s = der.sort((a, b) => a[0] - b[0]); return s.length && s[0][0] - x1 < 25 ? cortar(juntar(s))[0] : ''; };
    const n = porDerecha ? deDer() || deIzq() : deIzq() || cortar(juntar(arr))[0];
    return (n || '').slice(0, 60);
  }

  async function armar(paginas = estado.paginas, { cargados = new Map() } = {}) {
    const leer = async id => PDFDocument.load(await fuentes.get(id).blob.arrayBuffer(), { updateMetadata: false });
    const enteras = paginas.filter(p => !tapada(p)), hayTapas = enteras.length < paginas.length;
    const usadas = [...new Set(enteras.map(p => p.src))];
    const parte = paginas.length < estado.paginas.length;
    // La base conserva su formulario y sus marcadores. Para sacar partes sueltas alcanza con copiar las páginas.
    const base = usadas.find(s => fuentes.get(s).campos) || (parte ? null : usadas[0]) || null;
    const doc = base ? await leer(base) : await PDFDocument.create();
    const hojas = new Map(), originales = base ? doc.getPages() : [];
    for (const s of usadas) {
      const suyas = enteras.filter(p => p.src === s);
      if (s === base) { suyas.forEach(p => hojas.set(p.id, originales[p.idx])); continue; }
      if (!cargados.has(s)) cargados.set(s, await leer(s));
      const copias = await doc.copyPages(cargados.get(s), suyas.map(p => p.idx));
      suyas.forEach((p, i) => hojas.set(p.id, copias[i]));
    }
    for (const p of paginas.filter(tapada)) {
      const f = await fotografiar(p), pg = doc.addPage([f.w, f.h]);
      pg.drawImage(await doc.embedJpg(f.bytes), { x: 0, y: 0, width: f.w, height: f.h });
      hojas.set(p.id, pg);
    }
    const orden = paginas.map(p => hojas.get(p.id));
    if (base && orden.filter(p => originales.includes(p)).length < originales.length) {
      sacarCampos(doc, orden);
      // El árbol de accesibilidad puede repetir el texto de las páginas borradas.
      doc.catalog.delete(PDFName.of('StructTreeRoot')); doc.catalog.delete(PDFName.of('MarkInfo'));
    }
    // Con datos tapados tampoco quedan títulos de marcadores, adjuntos ni descripciones que los puedan repetir.
    if (hayTapas) for (const k of ['Outlines', 'Names', 'Metadata', 'PieceInfo', 'StructTreeRoot', 'MarkInfo']) doc.catalog.delete(PDFName.of(k));
    ordenar(doc, orden);

    const letras = {}, imagenes = new Map(), sacadas = [], comun = letraComun(doc);
    const fuente = async neg => letras[neg] ||= await doc.embedFont(neg ? StandardFonts.HelveticaBold : StandardFonts.Helvetica);
    for (const p of enteras) {
      const pg = hojas.get(p.id), m = await medidas(p);
      if (p.rot) pg.setRotation(degrees(m.giro));
      const v = m.hoja.getViewport({ scale: 1, rotation: m.giro }), propias = cambiosDe(p);
      await corregir(pg, p, comun);
      if (propias.length) sacadas.push(...await Imagenes.aplicar(pg, enPantalla(m.hoja), propias, async rec => (await incrustar(doc, rec, imagenes)).ref));
      for (const c of capas(p, m)) {
        if (c.tipo === 'campo') continue; // van después, todos juntos
        if (c.tipo === 'img') {
          const img = await incrustar(doc, c.rec, imagenes);
          const [dx, dy] = girarVector(-c.w / 2, c.h / 2, c.ang), [x, y] = v.convertToPdfPoint(c.x + dx, c.y + dy);
          pg.drawImage(img, { x, y, width: c.w, height: c.h, rotate: degrees(m.giro - c.ang) });
        } else if (c.tipo === 'rect') {
          const [dx, dy] = girarVector(-c.w / 2, c.h / 2, c.ang), [x, y] = v.convertToPdfPoint(c.x + dx, c.y + dy);
          pg.drawRectangle({ x, y, width: c.w, height: c.h, rotate: degrees(m.giro - c.ang), color: color(c.color), ...(c.mezcla && { blendMode: BlendMode.Multiply }) });
        } else if (c.tipo === 'trazo') {
          const L = PDFLib, pts = c.pts.map(([x, y]) => v.convertToPdfPoint(x, y));
          pg.pushOperators(L.pushGraphicsState(), L.setStrokingColor(color(c.color)), L.setLineWidth(c.grosor), L.setLineCap(1), L.setLineJoin(1),
            ...pts.map(([x, y], i) => i ? L.lineTo(x, y) : L.moveTo(x, y)), L.stroke(), L.popGraphicsState());
        } else {
          const [x, y] = v.convertToPdfPoint(c.x, c.y);
          pg.drawText(c.txt, { x, y, size: c.tam, font: await fuente(c.neg), color: color(c.color), opacity: c.op, rotate: degrees(m.giro - c.ang) });
        }
      }
    }
    Imagenes.olvidar(doc, sacadas);
    await ponerCampos(doc, paginas, hojas, await fuente(false));
    const d = estado.datos;
    if (d) {
      // Los datos viejos pueden estar repetidos en un bloque aparte (XMP): se saca para que no se contradigan.
      doc.catalog.delete(PDFName.of('Metadata'));
      doc.setTitle(d.titulo); doc.setAuthor(d.autor); doc.setSubject(d.asunto);
      doc.setKeywords(d.claves ? [d.claves] : []);
    }
    doc.setModificationDate(new Date());
    await doc.flush();
    limpiar(doc);
    return new Blob([await doc.save({ updateFieldAppearances: false, addDefaultPage: false })], { type: 'application/pdf' });
  }

  // Saca las compresiones que envuelven a una imagen.
  function sinEnvoltorio(o, filtros) {
    if (!filtros.length) return o.contents;
    const d = o.dict.clone(o.dict.context);
    d.set(PDFName.of('Filter'), o.dict.context.obj(filtros)); d.delete(PDFName.of('DecodeParms'));
    return PDFLib.decodePDFRawStream(PDFRawStream.of(d, o.contents)).decode();
  }
  // Muchos PDF guardan cada renglón de la imagen como diferencia con el anterior (igual que un PNG).
  function sinPrediccion(b, parms, w, h, canales) {
    if (parms instanceof PDFArray) parms = parms.lookup(parms.size() - 1);
    const tipo = parms instanceof PDFDict ? parms.lookup(PDFName.of('Predictor'))?.asNumber() || 1 : 1;
    if (tipo === 1) return b;
    const largo = w * canales;
    if (tipo < 10 || b.length < (largo + 1) * h) return null;
    const s = new Uint8Array(largo * h);
    for (let y = 0; y < h; y++) {
      const f = b[y * (largo + 1)], de = y * (largo + 1) + 1, a = y * largo;
      for (let i = 0; i < largo; i++) {
        const izq = i >= canales ? s[a + i - canales] : 0, arr = y ? s[a + i - largo] : 0, dia = y && i >= canales ? s[a + i - largo - canales] : 0;
        let p = 0;
        if (f === 1) p = izq; else if (f === 2) p = arr; else if (f === 3) p = (izq + arr) >> 1;
        else if (f === 4) { const t = izq + arr - dia, pa = Math.abs(t - izq), pb = Math.abs(t - arr), pc = Math.abs(t - dia); p = pa <= pb && pa <= pc ? izq : pb <= pc ? arr : dia; }
        s[a + i] = b[de + i] + p;
      }
    }
    return s;
  }

  // Achica las imágenes de adentro del PDF. El texto y los dibujos quedan como están.
  async function achicar(blob, lado, calidad, avance = () => {}) {
    const d = await PDFDocument.load(await blob.arrayBuffer(), { updateMetadata: false }), x = d.context;
    const N = k => PDFName.of(k), nombre = v => v instanceof PDFName ? v.asString() : '';
    const todo = x.enumerateIndirectObjects(), mascaras = new Set(), imagenes = [];
    for (const [ref, o] of todo) {
      if (!(o instanceof PDFRawStream) || nombre(o.dict.lookup(N('Subtype'))) !== '/Image') continue;
      const s = o.dict.get(N('SMask')); if (s instanceof PDFRef) mascaras.add(s.toString());
      imagenes.push([ref, o]);
    }
    let i = 0;
    for (const [ref, o] of imagenes) {
      avance(++i, imagenes.length);
      const q = k => o.dict.lookup(N(k));
      if (mascaras.has(ref.toString()) || q('ImageMask') || q('Mask') || q('Decode') || o.contents.length < 20000) continue;
      const filtro = q('Filter'), filtros = filtro instanceof PDFArray ? filtro.asArray().map(v => x.lookup(v)) : [filtro], f = nombre(filtros[filtros.length - 1]);
      const cs = q('ColorSpace');
      let canales = { '/DeviceRGB': 3, '/DeviceGray': 1 }[nombre(cs)];
      if (cs instanceof PDFArray && nombre(cs.lookup(0)) === '/ICCBased') canales = cs.lookup(1).dict.lookup(N('N')).asNumber();
      if (cs instanceof PDFArray && nombre(cs.lookup(0)) === '/CalRGB') canales = 3;
      if (canales !== 3 && canales !== 1) continue;
      const w = q('Width').asNumber(), h = q('Height').asNumber();
      try {
        let bmp;
        if (f === '/DCTDecode') bmp = await createImageBitmap(new Blob([sinEnvoltorio(o, filtros.slice(0, -1))], { type: 'image/jpeg' }), { imageOrientation: 'none' });
        else if (f === '/FlateDecode' && q('BitsPerComponent')?.asNumber() === 8) {
          const b = sinPrediccion(sinEnvoltorio(o, filtros), q('DecodeParms'), w, h, canales), id = new ImageData(w, h), a = id.data;
          if (!b || b.length < w * h * canales) continue;
          for (let k = 0; k < w * h; k++) { for (let c = 0; c < 3; c++) a[k * 4 + c] = b[k * canales + (canales === 3 ? c : 0)]; a[k * 4 + 3] = 255; }
          bmp = await createImageBitmap(id);
        } else continue;
        const e = Math.min(1, lado / Math.max(w, h)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * e)); c.height = Math.max(1, Math.round(h * e));
        const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
        const j = await new Promise(ok => c.toBlob(ok, 'image/jpeg', calidad));
        if (!j || j.size > o.contents.length * 0.9) continue;
        const dict = o.dict.clone(x);
        for (const k of ['DecodeParms', 'Length']) dict.delete(N(k));
        dict.set(N('Width'), x.obj(c.width)); dict.set(N('Height'), x.obj(c.height));
        dict.set(N('BitsPerComponent'), x.obj(8)); dict.set(N('ColorSpace'), N('DeviceRGB')); dict.set(N('Filter'), N('DCTDecode'));
        x.assign(ref, PDFRawStream.of(dict, new Uint8Array(await j.arrayBuffer())));
      } catch (e) { console.warn('Una imagen quedó como estaba', e); }
    }
    limpiar(d);
    const r = new Blob([await d.save({ updateFieldAppearances: false, addDefaultPage: false })], { type: 'application/pdf' });
    return r.size < blob.size ? r : blob;
  }

  let armado = null;
  async function completo() {
    if (armado?.version !== version) { const v = version; armado = { version: v, blob: await armar() }; }
    return armado.blob;
  }

  async function datos() {
    if (estado.datos) return { ...estado.datos };
    const d = await PDFDocument.load(await fuentes.get(estado.paginas[0].src).blob.arrayBuffer(), { updateMetadata: false });
    const leer = f => { try { return f.call(d) || ''; } catch (e) { return ''; } };
    return { titulo: leer(d.getTitle), autor: leer(d.getAuthor), asunto: leer(d.getSubject), claves: leer(d.getKeywords) };
  }

  /* ---------- formularios ---------- */
  const conFormulario = () => [...new Set(estado.paginas.map(p => p.src))].map(s => fuentes.get(s)).filter(f => f.campos);
  async function leerFormulario(f) {
    const d = await PDFDocument.load(await f.blob.arrayBuffer(), { updateMetadata: false });
    const L = PDFLib;
    const lista = d.getForm().getFields().map(c => {
      const nombre = c.getName(), TU = c.acroField.dict.lookup(PDFName.of('TU'));
      const r = { nombre, rotulo: TU?.decodeText?.() || nombre, tipo: 'otro', valor: '', bloqueado: c.isReadOnly() };
      try {
        if (c instanceof L.PDFTextField) { r.valor = c.getText() || ''; r.tipo = c.isMultiline() ? 'largo' : 'texto'; r.maximo = c.getMaxLength(); }
        else if (c instanceof L.PDFCheckBox) { r.tipo = 'tilde'; r.valor = c.isChecked(); }
        else if (c instanceof L.PDFRadioGroup) { r.tipo = 'lista'; r.opciones = c.getOptions(); r.valor = c.getSelected() || ''; }
        else if (c instanceof L.PDFOptionList && c.isMultiselect()) { r.tipo = 'varias'; r.opciones = c.getOptions(); r.valor = c.getSelected(); }
        else if (c instanceof L.PDFDropdown || c instanceof L.PDFOptionList) { r.tipo = 'lista'; r.opciones = c.getOptions(); r.valor = c.getSelected()[0] || ''; }
      } catch (e) { r.tipo = 'otro'; }
      return r;
    });
    return lista;
  }
  // cambios: { nombre del campo: valor }. Deja una fuente nueva con el formulario completo.
  async function completar(f, cambios, fijar) {
    const d = await PDFDocument.load(await f.blob.arrayBuffer(), { updateMetadata: false });
    const form = d.getForm(), L = PDFLib;
    for (const [nombre, valor] of Object.entries(cambios)) {
      const c = form.getField(nombre);
      if (c instanceof L.PDFTextField) c.setText(limpio(valor) || undefined);
      else if (c instanceof L.PDFCheckBox) valor ? c.check() : c.uncheck();
      else if (valor?.length) c.select(valor); else c.clear();
    }
    form.updateFieldAppearances(await d.embedFont(StandardFonts.Helvetica));
    if (fijar) form.flatten({ updateFieldAppearances: false });
    const n = await crearFuente(f.nombre, await d.save({ updateFieldAppearances: false }));
    cambiar(e => e.paginas.forEach(p => { if (p.src === f.id) p.src = n.id; }));
    return n;
  }

  /* ---------- copia en este equipo, por si se cierra sin guardar ---------- */
  let base = null, espera, enCola = Promise.resolve(), activa = false;
  const pedido = r => new Promise((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  function abrirBase() {
    return base ||= new Promise((ok, mal) => {
      const r = indexedDB.open('portal-pdf', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('trabajo'); r.result.createObjectStore('archivos'); r.result.createObjectStore('firmas', { autoIncrement: true }); };
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); base = null; }; ok(r.result); };
      r.onerror = () => { base = null; mal(r.error); };
    });
  }
  async function escribir() {
    if (!activa) return;
    try {
      const b = await abrirBase(), e = copia(estado), limpia = !sucio || !e.paginas.length;
      const usados = new Map();
      if (!limpia) {
        for (const p of e.paginas) {
          usados.set(p.src, fuentes.get(p.src));
          p.objs.forEach(o => { if (o.rec) usados.set(o.rec, recursos.get(o.rec)); });
        }
      }
      const t = b.transaction(['trabajo', 'archivos'], 'readwrite'), arch = t.objectStore('archivos');
      const fin = new Promise((ok, mal) => { t.oncomplete = ok; t.onabort = () => mal(t.error); });
      const hay = new Set(await pedido(arch.getAllKeys()));
      for (const k of hay) if (!usados.has(k)) arch.delete(k);
      for (const [k, { vista: _v, dibujo: _d, ...resto }] of usados) if (!hay.has(k)) arch.put({ ...resto, clase: fuentes.has(k) ? 'fuente' : 'recurso' }, k);
      if (limpia) t.objectStore('trabajo').delete('estado'); else t.objectStore('trabajo').put(e, 'estado');
      await fin;
      api.alFallarCopia(false);
    } catch (err) { console.warn('No se pudo guardar la copia en el equipo', err); api.alFallarCopia(true); }
  }
  const yaMismo = () => { clearTimeout(espera); espera = null; return enCola = enCola.then(escribir); };
  function recordar() { clearTimeout(espera); espera = setTimeout(yaMismo, 400); }
  addEventListener('visibilitychange', () => { if (document.hidden && espera) yaMismo(); });

  // Devuelve true si había un trabajo sin guardar. Con dos pestañas abiertas, solo la primera guarda copia.
  async function retomar() {
    activa = await new Promise(ok => navigator.locks
      ? navigator.locks.request('portal-pdf', { ifAvailable: true }, l => { ok(!!l); return l ? new Promise(() => {}) : undefined; }).catch(() => ok(false))
      : ok(true));
    if (!activa) return false;
    try {
      const b = await abrirBase(), t = b.transaction(['trabajo', 'archivos']);
      const [e, claves, archivos] = await Promise.all([pedido(t.objectStore('trabajo').get('estado')), pedido(t.objectStore('archivos').getAllKeys()), pedido(t.objectStore('archivos').getAll())]);
      if (!e || estado.paginas.length) return false;
      claves.forEach((k, i) => { const { clase, ...r } = archivos[i]; (clase === 'fuente' ? fuentes : recursos).set(k, r); });
      if (!e.paginas.every(p => fuentes.has(p.src) && p.objs.every(o => !o.rec || recursos.has(o.rec)))) return false;
      estado = e; sucio = true; version++; avisar();
      return true;
    } catch (err) { console.warn('No se pudo recuperar el trabajo', err); return false; }
  }

  // Firmas guardadas en este equipo, para no dibujarlas cada vez.
  const firmas = {
    async lista() {
      try {
        const s = (await abrirBase()).transaction('firmas').objectStore('firmas');
        const [k, v] = await Promise.all([pedido(s.getAllKeys()), pedido(s.getAll())]);
        return k.map((id, i) => ({ id, blob: v[i] }));
      } catch (e) { return []; }
    },
    sumar: async blob => pedido((await abrirBase()).transaction('firmas', 'readwrite').objectStore('firmas').add(blob)),
    borrar: async id => pedido((await abrirBase()).transaction('firmas', 'readwrite').objectStore('firmas').delete(id))
  };

  function cerrar() {
    for (const f of fuentes.values()) f.vista?.then(v => v.destroy()).catch(() => {});
    for (const d of cambiadas.values()) d.then(x => x.destroy()).catch(() => {});
    fuentes.clear(); recursos.clear(); cambiadas.clear(); abierto = null;
    estado = vacio(); atras = []; adelante = []; ultimaClave = null; armado = null; sucio = false; version++;
    avisar();
    return yaMismo();
  }

  const api = {
    listo, fuentes, recursos, nuevoId, raros, limpio, ancho, medida, medidas, hoja, hojaVista, imagenesDe, renglonesDe, firmaDe, alFinal, alOrigen, girarVector, capas, dibujarCapas,
    cambiar, agregar, sumarEscaneo, nuevoRecurso, armar, traerCampos, ponerTexto, recortar, recortada, repartir, porHoja, fijar, camposCreados, nombreCercano, achicar, tapada, firmas, completo, datos, conFormulario, leerFormulario, completar, retomar, cerrar,
    deshacer: () => volver(atras, adelante), rehacer: () => volver(adelante, atras),
    cortarClave: () => { ultimaClave = null; },
    guardado: () => { sucio = false; return yaMismo(); },
    alCambiar: f => { avisar = f; },
    alFallarCopia: () => {},
    get estado() { return estado; }, get sucio() { return sucio; }, get version() { return version; },
    get puedeDeshacer() { return atras.length > 0; }, get puedeRehacer() { return adelante.length > 0; }
  };
  return api;
})();
