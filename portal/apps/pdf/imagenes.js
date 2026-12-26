// Las imágenes que ya vienen dentro de una página: las encuentra, y las mueve, cambia o saca.
// El contenido de la página se corta justo en la imagen y se vuelve a unir con la imagen ya cambiada,
// así todo lo demás queda igual y lo que iba por encima de la imagen sigue por encima.
const Imagenes = (() => {
  const { PDFName, PDFDict, PDFRef, PDFArray, PDFStream, PDFRawStream } = PDFLib, N = k => PDFName.of(k);

  /* ---------- cuentas: una matriz es [a b c d e f], y por(m, n) aplica primero m y después n ---------- */
  const por = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
  const punto = (m, x, y) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];
  const inversa = m => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
  const bordes = pts => [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
  const rincones = (m, [x0, y0, x1, y1]) => bordes([punto(m, x0, y0), punto(m, x1, y0), punto(m, x0, y1), punto(m, x1, y1)]);
  const cruce = (a, b) => !a ? b : !b ? a : [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
  const escrita = m => m.map(v => +v.toFixed(6)).join(' ');
  // Lleva un cuadrado de 1 × 1 con centro en el origen a la caja, con la y hacia abajo.
  const deCaja = o => { const a = o.ang * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [c * o.w, s * o.w, -s * o.h, c * o.h, o.cx, o.cy]; };

  const nombreNuevo = () => 'P' + crypto.randomUUID().replace(/-/g, ''); // no puede chocar con los del PDF

  /* ---------- leer ---------- */
  const aTexto = b => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return s; };
  const aBytes = s => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
  const abrir = s => s instanceof PDFRawStream ? PDFLib.decodePDFRawStream(s).decode() : s.getUnencodedContents ? s.getUnencodedContents() : s.getContents();
  function contenido(hoja) {
    const x = hoja.doc.context, c = x.lookup(hoja.node.get(N('Contents')));
    const partes = c instanceof PDFArray ? c.asArray().map(r => x.lookup(r)) : [c];
    return partes.filter(s => s instanceof PDFStream).map(s => aTexto(abrir(s))).join('\n');
  }
  const recursosDe = hoja => { const r = hoja.node.getInheritableAttribute(N('Resources')), d = hoja.doc.context.lookup(r); return d instanceof PDFDict ? d : hoja.doc.context.obj({}); };
  const numeros = (d, k) => { const a = d.lookup(N(k)); return a instanceof PDFArray ? a.asArray().map(v => d.context.lookup(v).asNumber()) : null; };

  // Recorre las instrucciones: llama a ver(nombre, desde, hasta, dónde empieza el nombre).
  const PALABRA = /[^\s\0()<>[\]{}/%]+/y, NUMERO = /^[+-]?[\d.]/;
  function instrucciones(t, ver) {
    let i = 0, desde = -1, hondo = 0;
    const n = t.length;
    while (i < n) {
      const c = t[i];
      if (c <= ' ') { i++; continue; }
      if (c === '%') { while (i < n && t[i] !== '\n' && t[i] !== '\r') i++; continue; }
      const antes = i;
      if (c === '(') { let p = 0; do { if (t[i] === '\\') i++; else if (t[i] === '(') p++; else if (t[i] === ')') p--; i++; } while (p && i < n); }
      else if (c === '<' && t[i + 1] !== '<') { i = t.indexOf('>', i) + 1; if (!i) return; }
      else if (c === '<' || (c === '>' && t[i + 1] === '>')) { hondo += c === '<' ? 1 : -1; i += 2; }
      else if (c === '[' || c === ']') { hondo += c === '[' ? 1 : -1; i++; }
      else if (c === '/') { PALABRA.lastIndex = ++i; if (PALABRA.test(t)) i = PALABRA.lastIndex; }
      else {
        PALABRA.lastIndex = i;
        if (!PALABRA.test(t)) { i++; continue; }
        i = PALABRA.lastIndex;
        const p = t.slice(antes, i);
        if (hondo <= 0 && !NUMERO.test(p) && p !== 'true' && p !== 'false' && p !== 'null') {
          if (p === 'BI') { // imagen escrita ahí mismo: los datos terminan en EI
            const id = /\sID[\s]/g; id.lastIndex = i; const a = id.exec(t); if (!a) return;
            const fin = /\sEI(?=\s|$)/g; fin.lastIndex = a.index + 4;
            let f; do f = fin.exec(t); while (f && /[^\t\n\r\x20-\x7e]/.test(t.slice(f.index + 3, f.index + 14)));
            if (!f) return;
            i = f.index + 3;
          }
          ver(p, desde < 0 ? antes : desde, i, antes);
          desde = -1; hondo = 0; continue;
        }
      }
      if (desde < 0) desde = antes;
    }
  }

  const nombrada = (t, a, w) => PDFName.of(t.slice(a, w).trim().slice(1));

  // Lo que hay que repetir para seguir igual después de un corte. Con la misma clave, solo cuenta lo último.
  const ESTADO = { w: 'w', J: 'J', j: 'j', M: 'M', d: 'd', ri: 'ri', i: 'i', g: 'fc', rg: 'fc', k: 'fc', cs: 'fc', sc: 'f', scn: 'f', G: 'sc', RG: 'sc', K: 'sc', CS: 'sc', SC: 's', SCN: 's', Tf: 'Tf', Tc: 'Tc', Tw: 'Tw', Tz: 'Tz', TL: 'TL', Tr: 'Tr', Ts: 'Ts' };
  const CAMINO = new Set(['m', 'l', 'c', 'v', 'y', 'h', 're']), PINTA = new Set(['n', 'f', 'F', 'f*', 'B', 'B*', 'b', 'b*', 'S', 's']);

  // Con g.cambios devuelve los pedazos en que queda cortado el contenido, o null si no hubo cortes.
  function recorrer(t, res, ctm, recorte, g, nivel = 0) {
    const x = res.context, XO = res.lookup(N('XObject')), hondos = [{ ops: new Map(), ctm, recorte }], marcas = [], pedazos = [];
    let hecho = '', desde = 0, cortes = false, camino = -1, pts = [], corta = null, enTexto = false, serie = 0;
    const arriba = () => hondos[hondos.length - 1];
    const abre = () => hondos.map(h => 'q\n' + [...h.ops.values()].map(o => o.m ? escrita(o.m) + ' cm' : o).join('\n')).join('\n') + '\n' + marcas.join('\n') + '\n';
    const cierra = () => '\n' + 'EMC\n'.repeat(marcas.length) + 'Q\n'.repeat(hondos.length);
    const anotar = (k, v) => { const o = arriba().ops; o.delete(k); o.set(k, v); };
    const cortar = (a, b) => { cortes = true; pedazos.push({ t: hecho + t.slice(desde, a) + cierra() }); hecho = abre(); desde = b; };
    hecho = 'q\n';
    instrucciones(t, (op, a, b, w) => {
      const nums = () => t.slice(a, w).trim().split(/\s+/).map(Number);
      if (op === 'q') { const h = arriba(); hondos.push({ ops: new Map(), ctm: h.ctm, recorte: h.recorte }); }
      else if (op === 'Q') {
        if (hondos.length > 1) hondos.pop();
        else { hecho += t.slice(desde, a) + '\n'; desde = b; } // uno de más: los lectores no le hacen caso
      } else if (op === 'cm') {
        const m = nums(), h = arriba(), previa = [...h.ops.keys()].pop();
        h.ctm = por(m, h.ctm);
        if (h.ops.get(previa)?.m) h.ops.set(previa, { m: por(m, h.ops.get(previa).m) }); else anotar('cm' + serie++, { m });
      } else if (CAMINO.has(op)) {
        if (camino < 0) camino = a;
        const v = nums(), c = arriba().ctm;
        if (op === 're') { const r = rincones(c, [v[0], v[1], v[0] + v[2], v[1] + v[3]]); pts.push([r[0], r[1]], [r[2], r[3]]); }
        else for (let i = 0; i + 1 < v.length; i += 2) pts.push(punto(c, v[i], v[i + 1]));
      } else if (op === 'W' || op === 'W*') corta = b;
      else if (PINTA.has(op)) {
        if (corta && pts.length) {
          anotar('W' + serie++, t.slice(camino, corta) + ' n');
          // Con Math.min(...), un dibujo de miles de puntos no entra.
          const h = arriba(), r = pts.reduce((r, p) => [Math.min(r[0], p[0]), Math.min(r[1], p[1]), Math.max(r[2], p[0]), Math.max(r[3], p[1])], [1e9, 1e9, -1e9, -1e9]);
          h.recorte = cruce(h.recorte, r);
        }
        camino = -1; pts = []; corta = null;
      } else if (op === 'gs') anotar('gs' + serie++, t.slice(a, b));
      else if (ESTADO[op]) {
        const k = ESTADO[op];
        if (k === 'fc') arriba().ops.delete('f'); if (k === 'sc') arriba().ops.delete('s');
        anotar(k, t.slice(a, b));
      } else if (op === 'BT') enTexto = true; else if (op === 'ET') enTexto = false;
      else if (op === 'BDC' || op === 'BMC') marcas.push(/^\/OC\b/.test(t.slice(a, w)) ? t.slice(a, b) : '/Artifact BMC');
      else if (op === 'EMC') marcas.pop();
      else if (op === 'BI' || op === 'Do') {
        let obj = null, ref = null;
        if (op === 'Do') {
          const nombre = nombrada(t, a, w);
          ref = XO instanceof PDFDict ? XO.get(nombre) : null; obj = ref && x.lookup(ref);
          if (!(obj instanceof PDFStream)) return;
        }
        const h = arriba(), clase = obj?.dict.lookup(N('Subtype'));
        if (op === 'BI' || clase === N('Image')) {
          const k = g.k++;
          if (!enTexto) g.lista.push({ k, ref: ref instanceof PDFRef ? ref.toString() : t.slice(a, b), m: h.ctm, recorte: h.recorte });
          if (!g.cambios?.has(k) || enTexto) return;
          const suelta = abre() + t.slice(a, b) + cierra();
          cortar(a, b); pedazos.push({ k, t: suelta });
        } else if (clase === N('Form') && nivel < 8) {
          const suyos = obj.dict.lookup(N('Resources')), r = suyos instanceof PDFDict ? suyos : res, m = por(numeros(obj.dict, 'Matrix') || [1, 0, 0, 1, 0, 0], h.ctm), caja = numeros(obj.dict, 'BBox');
          let sub; try { sub = recorrer(aTexto(abrir(obj)), r, m, caja ? cruce(h.recorte, rincones(m, caja)) : h.recorte, g, nivel + 1); } catch (e) { console.warn('No se pudo leer una parte de la página', e); return; }
          if (!sub || enTexto) return;
          hecho += t.slice(desde, a); desde = b;
          for (const p of sub) {
            const nombre = nombreNuevo();
            g.nuevos.set(nombre, guardarParte(x, obj, r, p.t, g));
            if (p.k === undefined) { hecho += '\n/' + nombre + ' Do\n'; continue; }
            const suelta = abre() + '/' + nombre + ' Do' + cierra();
            cortar(b, b); pedazos.push({ k: p.k, t: suelta });
          }
        }
      }
    });
    if (!cortes) return null;
    pedazos.push({ t: hecho + t.slice(desde) + cierra() });
    return pedazos;
  }

  // Copia los recursos dejando solo las imágenes y partes que este contenido usa.
  function soloUsados(x, res, t, g) {
    const r = res.clone(x), XO = res.lookup(N('XObject')), n = x.obj({}), usa = new Set();
    instrucciones(t, (op, a, b, w) => { if (op === 'Do') usa.add(nombrada(t, a, w)); });
    if (XO instanceof PDFDict) for (const [k, v] of XO.entries()) if (usa.has(k)) n.set(k, v);
    for (const [k, v] of g.nuevos) if (usa.has(N(k))) n.set(N(k), v);
    r.set(N('XObject'), n);
    return r;
  }
  function guardarParte(x, original, res, t, g) {
    const s = x.flateStream(aBytes(t));
    for (const [k, v] of original.dict.entries()) if (!['/Length', '/Filter', '/DecodeParms', '/Resources', '/StructParents', '/StructParent', '/PieceInfo', '/Metadata'].includes(k.asString())) s.dict.set(k, v);
    s.dict.set(N('Resources'), soloUsados(x, res, t, g));
    return x.register(s);
  }

  /* ---------- lo que usa el resto de la app ---------- */
  // Devuelve cada imagen con su caja como se ve en la página (V: de la página a la pantalla). Las primeras quedan más abajo.
  function buscar(hoja, V, ancho, alto) {
    const g = { k: 0, lista: [] };
    recorrer(contenido(hoja), recursosDe(hoja), [1, 0, 0, 1, 0, 0], null, g);
    return g.lista.map(i => {
      const m = por(i.m, V), w = Math.hypot(m[0], m[1]), h = Math.hypot(m[2], m[3]), [cx, cy] = punto(m, 0.5, 0.5);
      let caja = { cx, cy, w, h, ang: (Math.round(Math.atan2(m[1], m[0]) * 180 / Math.PI * 100) / 100 + 360) % 360 };
      if (i.recorte && caja.ang % 90 === 0) { // la parte que se ve, si está recortada
        const [x0, y0, x1, y1] = cruce(rincones(m, [0, 0, 1, 1]), rincones(V, i.recorte)), parada = caja.ang % 180;
        caja = { ...caja, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: parada ? y1 - y0 : x1 - x0, h: parada ? x1 - x0 : y1 - y0 };
      }
      return { k: i.k, ref: i.ref, orig: caja };
    }).filter(({ orig: o }) => o.w >= 4 && o.h >= 4 && o.cx + o.w / 2 > 0 && o.cy + o.h / 2 > 0 && o.cx - o.w / 2 < ancho && o.cy - o.h / 2 < alto);
  }

  // Aplica los cambios a la página: [{ k, orig, cx, cy, w, h, ang, borrada, rec }]. poner(rec) da la imagen nueva.
  async function aplicar(hoja, V, cambios, poner) {
    const x = hoja.doc.context, res = recursosDe(hoja), g = { k: 0, lista: [], nuevos: new Map(), cambios: new Map(cambios.map(c => [c.k, c])) };
    const pedazos = recorrer(contenido(hoja), res, [1, 0, 0, 1, 0, 0], null, g);
    if (!pedazos) return [];
    const V1 = inversa(V), sacadas = g.lista.filter(i => { const c = g.cambios.get(i.k); return c && (c.borrada || c.rec); }).map(i => i.ref);
    let t = '';
    for (const p of pedazos) {
      if (p.k === undefined) { t += p.t; continue; }
      const c = g.cambios.get(p.k);
      if (c.borrada) continue;
      if (c.rec) {
        const nombre = nombreNuevo(); g.nuevos.set(nombre, await poner(c.rec));
        t += 'q ' + escrita(por(por([1, 0, 0, -1, -0.5, 0.5], deCaja(c)), V1)) + ' cm /' + nombre + ' Do Q\n';
      } else t += 'q ' + escrita(por(por(V, por(inversa(deCaja(c.orig)), deCaja(c))), V1)) + ' cm\n' + p.t + 'Q\n';
    }
    hoja.node.set(N('Contents'), x.obj([x.register(x.flateStream(aBytes(t)))]));
    hoja.node.set(N('Resources'), soloUsados(x, res, t, g));
    hoja.node.delete(N('Thumb'));
    return sacadas;
  }

  // Una imagen sacada puede seguir anotada en otras páginas que no la muestran: ahí también se borra.
  function olvidar(doc, sacadas) {
    const fuera = new Set(sacadas), listas = new Map();
    if (!fuera.size) return;
    for (const h of doc.getPages()) {
      const XO = recursosDe(h).lookup(N('XObject'));
      if (!(XO instanceof PDFDict)) continue;
      const van = XO.entries().filter(([, v]) => v instanceof PDFRef && fuera.has(v.toString()));
      if (!van.length) continue;
      if (!listas.has(XO)) listas.set(XO, new Map(van.map(([k]) => [k, false])));
      try { const t = contenido(h); instrucciones(t, (op, a, b, w) => { const k = op === 'Do' && nombrada(t, a, w); if (k && listas.get(XO).has(k)) listas.get(XO).set(k, true); }); }
      catch (e) { listas.get(XO).clear(); }
    }
    for (const [XO, l] of listas) for (const [k, usada] of l) if (!usada) XO.delete(k);
  }
  return { buscar, aplicar, olvidar, por, punto, instrucciones, contenido, recursosDe, abrir, aTexto, aBytes };
})();
