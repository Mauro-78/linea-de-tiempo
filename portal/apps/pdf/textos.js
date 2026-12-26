// El texto que ya viene escrito en una página: lo encuentra por renglones y lo cambia adentro del PDF.
// Lo viejo se saca de verdad, no se tapa. Se usa la misma letra si el PDF trae las que hacen falta; si no, una parecida.
const Textos = (() => {
  const { PDFName, PDFDict, PDFRef, PDFArray, PDFStream, PDFDocument, StandardFonts } = PDFLib, N = k => PDFName.of(k);
  const { por, punto, instrucciones, contenido, recursosDe, abrir, aTexto, aBytes } = Imagenes;
  const FAMILIAS = { Helvetica: ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique'], Times: ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic'], Courier: ['Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique'] };
  const comunes = {};
  const listo = (async () => { const d = await PDFDocument.create(); for (const k of Object.values(FAMILIAS).flat()) comunes[k] = await d.embedFont(StandardFonts[k]); })();
  const medidasComunes = new Map();
  // Ancho de una letra en milésimas, o null si esa letra no existe en las fuentes comunes.
  function anchoComun(cual, c) {
    const k = cual + c;
    if (!medidasComunes.has(k)) { let v = null; try { comunes[cual].encodeText(c); v = comunes[cual].widthOfTextAtSize(c, 1000); } catch (e) {} medidasComunes.set(k, v); }
    return medidasComunes.get(k);
  }

  /* ---------- las letras de cada fuente ---------- */
  const NOMBRES = (() => {
    const t = { space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%', ampersand: '&', quotesingle: "'", parenleft: '(', parenright: ')', asterisk: '*', plus: '+', comma: ',', hyphen: '-', minus: '−', period: '.', slash: '/', colon: ':', semicolon: ';', less: '<', equal: '=', greater: '>', question: '?', at: '@', bracketleft: '[', backslash: '\\', bracketright: ']', asciicircum: '^', underscore: '_', grave: '`', braceleft: '{', bar: '|', braceright: '}', asciitilde: '~', exclamdown: '¡', questiondown: '¿', quoteleft: '‘', quoteright: '’', quotedblleft: '“', quotedblright: '”', guillemotleft: '«', guillemotright: '»', endash: '–', emdash: '—', bullet: '•', ellipsis: '…', degree: '°', ordfeminine: 'ª', ordmasculine: 'º', Euro: '€', section: '§', periodcentered: '·', fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi', ffl: 'ffl', germandbls: 'ß', ae: 'æ', AE: 'Æ', oslash: 'ø', Oslash: 'Ø', nbspace: ' ', sterling: '£', copyright: '©', registered: '®', onehalf: '½', onequarter: '¼', threequarters: '¾', multiply: '×', divide: '÷', plusminus: '±' };
    ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'].forEach((n, i) => { t[n] = String(i); });
    for (const [n, s] of Object.entries({ acute: '\u0301', grave: '\u0300', circumflex: '\u0302', dieresis: '\u0308', tilde: '\u0303', ring: '\u030a', cedilla: '\u0327', caron: '\u030c' })) for (const l of 'aeiouncyszAEIOUNCYSZ') { const c = (l + s).normalize('NFC'); if (c.length === 1) t[l + n] = c; }
    return t;
  })();
  const nombreALetra = n => /^[A-Za-z]$/.test(n) ? n : NOMBRES[n] || (/^uni([0-9A-F]{4})$/.test(n) ? String.fromCharCode(parseInt(n.slice(3), 16)) : null);
  const ESTANDAR = { 0x27: '’', 0x60: '‘', 0xa1: '¡', 0xbf: '¿', 0xae: 'fi', 0xaf: 'fl', 0xb7: '•', 0xb1: '–', 0xd0: '—', 0xaa: '“', 0xba: '”' };
  function tablaBase(nombre) {
    const dec = nombre === '/WinAnsiEncoding' ? new TextDecoder('windows-1252') : nombre === '/MacRomanEncoding' ? new TextDecoder('macintosh') : null, t = [];
    for (let i = 32; i < 256; i++) t[i] = dec ? dec.decode(new Uint8Array([i])) : ESTANDAR[i] || (i < 127 ? String.fromCharCode(i) : null);
    return t;
  }
  const deHex = h => { let s = ''; for (let i = 0; i + 3 < h.length; i += 4) s += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return h.length === 2 ? String.fromCharCode(parseInt(h, 16)) : s; };
  function leerCMap(t) {
    const m = new Map();
    for (const [, b] of t.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const [, a, u] of b.matchAll(/<([\da-fA-F\s]+)>\s*<([\da-fA-F\s]*)>/g)) m.set(parseInt(a.replace(/\s/g, ''), 16), deHex(u.replace(/\s/g, '')));
    for (const [, b] of t.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const [, a, z, u, l] of b.matchAll(/<([\da-fA-F]+)>\s*<([\da-fA-F]+)>\s*(?:<([\da-fA-F\s]*)>|\[([^\]]*)\])/g)) {
      const d = parseInt(a, 16), h = Math.min(parseInt(z, 16), d + 65535);
      if (l !== undefined) [...l.matchAll(/<([\da-fA-F\s]*)>/g)].forEach(([, x], i) => { if (d + i <= h) m.set(d + i, deHex(x.replace(/\s/g, ''))); });
      else { const s = deHex(u.replace(/\s/g, '')), f = s.slice(0, -1), c = s.charCodeAt(s.length - 1); for (let i = d; i <= h; i++) m.set(i, f + String.fromCharCode(c + i - d)); }
    }
    return m;
  }
  const num = v => v?.asNumber ? v.asNumber() : undefined, nombreDe = v => v instanceof PDFName ? v.decodeText() : '';
  // Lo que hace falta saber de una fuente, o null si es de un tipo que no se puede cambiar.
  function leerFuente(f) {
    const x = f.context, tipo = nombreDe(f.lookup(N('Subtype'))), base = nombreDe(f.lookup(N('BaseFont'))), TU = f.lookup(N('ToUnicode'));
    const cmap = TU instanceof PDFStream ? leerCMap(aTexto(abrir(TU))) : null;
    let r;
    if (tipo === 'Type0') {
      if (nombreDe(f.lookup(N('Encoding'))) !== 'Identity-H' || !cmap) return null;
      const h = f.lookup(N('DescendantFonts')).lookup(0), an = new Map(), W = h.lookup(N('W')), dw = num(h.lookup(N('DW'))) ?? 1000;
      if (W instanceof PDFArray) for (let i = 0; i < W.size();) {
        const a = num(W.lookup(i)), b = W.lookup(i + 1);
        if (b instanceof PDFArray) { b.asArray().forEach((v, k) => an.set(a + k, num(x.lookup(v)))); i += 2; } else { const w = num(W.lookup(i + 2)); for (let c = a; c <= num(b); c++) an.set(c, w); i += 3; }
      }
      r = { bytes: 2, ancho: c => an.get(c) ?? dw, letra: c => cmap.get(c) || null, desc: h.lookup(N('FontDescriptor')) };
      r.trae = /^[A-Z]{6}\+/.test(base) && cmap.size <= 700 ? [...cmap.keys()] : [];
    } else if (tipo === 'Type1' || tipo === 'TrueType' || tipo === 'MMType1') {
      const E = f.lookup(N('Encoding')), desc = f.lookup(N('FontDescriptor')), dif = E instanceof PDFDict ? E.lookup(N('Differences')) : null;
      const tabla = tablaBase(E instanceof PDFName ? E.asString() : E instanceof PDFDict && E.lookup(N('BaseEncoding')) ? E.lookup(N('BaseEncoding')).asString() : '');
      if (dif instanceof PDFArray) { let c = 0; for (const v of dif.asArray().map(q => x.lookup(q))) if (v instanceof PDFName) tabla[c++] = nombreALetra(v.decodeText()); else c = num(v); }
      const W = f.lookup(N('Widths')), prim = num(f.lookup(N('FirstChar'))) || 0, falta = desc instanceof PDFDict ? num(desc.lookup(N('MissingWidth'))) || 0 : 0, letra = c => cmap?.get(c) || tabla[c] || null;
      r = { bytes: 1, letra, desc };
      const cual = parecida(base, desc);
      r.ancho = W instanceof PDFArray ? c => (c >= prim && c - prim < W.size() ? num(W.lookup(c - prim)) : undefined) ?? falta : c => anchoComun(cual, letra(c) || ' ') ?? 0;
      const adentro = desc instanceof PDFDict && ['FontFile', 'FontFile2', 'FontFile3'].some(k => desc.get(N(k)));
      r.trae = adentro ? [] : [...tabla.keys()].filter(c => tabla[c] && r.ancho(c) > 0);
    } else return null;
    r.cual = parecida(base, r.desc);
    return r;
  }
  function parecida(base, desc) {
    const n = base.replace(/^[A-Z]{6}\+/, ''), fl = desc instanceof PDFDict ? num(desc.lookup(N('Flags'))) || 0 : 0;
    const fam = fl & 1 || /courier|mono|consol|typewriter/i.test(n) ? 'Courier' : /arial|helvet|calibri|sans|verdana|tahoma|segoe|roboto|open|inter|lato/i.test(n) ? 'Helvetica' : /times|serif|roman|georgia|garamond|cambria|book|palat|minion|CMR|CMB/i.test(n) || fl & 2 ? 'Times' : 'Helvetica';
    const neg = /bold|black|heavy|semib|demi|CMB/i.test(n) || (desc instanceof PDFDict && (num(desc.lookup(N('StemV'))) || 0) > 130), cur = /ital|obli/i.test(n) || !!(fl & 64);
    return FAMILIAS[fam][(neg ? 1 : 0) + (cur ? 2 : 0)];
  }

  /* ---------- leer lo escrito ---------- */
  // «(hola) -20 <41>» → [bytes, -20, bytes]
  function operandos(s) {
    const r = []; let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '(') {
        const b = []; let hondo = 1; i++;
        while (i < s.length) {
          let d = s[i++];
          if (d === '\\') {
            d = s[i++];
            if (/[0-7]/.test(d)) { let o = d; while (o.length < 3 && /[0-7]/.test(s[i] || '')) o += s[i++]; b.push(parseInt(o, 8) & 255); }
            else if (d === '\r') { if (s[i] === '\n') i++; } else if (d !== '\n') b.push(({ n: 10, r: 13, t: 9, b: 8, f: 12 })[d] ?? d.charCodeAt(0));
            continue;
          }
          if (d === '(') hondo++; else if (d === ')' && !--hondo) break;
          if (d === '\r') { if (s[i] === '\n') i++; d = '\n'; }
          b.push(d.charCodeAt(0));
        }
        r.push(b);
      } else if (c === '<') { const f = s.indexOf('>', i); let h = s.slice(i + 1, f).replace(/\s/g, ''); if (h.length % 2) h += '0'; r.push((h.match(/../g) || []).map(v => parseInt(v, 16))); i = f + 1; }
      else { const m = /^[+-]?[\d.]+/.exec(s.slice(i, i + 40)); if (m) { r.push(+m[0]); i += m[0].length; } else i++; }
    }
    return r;
  }
  const largo = v => Math.hypot(v[0], v[1]);
  // Recorre la página y devuelve las órdenes de escribir, con el lugar de cada letra.
  function leer(hoja, fuentesLeidas = new Map(), soloCodigos = null) {
    const t = contenido(hoja), res = recursosDe(hoja), FS = res.lookup(N('Font')), x = hoja.doc.context, ordenes = [], pila = [], marcas = [];
    let e = { ctm: [1, 0, 0, 1, 0, 0], f: null, fs: 0, Tc: 0, Tw: 0, Th: 1, TL: 0, Ts: 0, Tr: 0 }, Tm = [1, 0, 0, 1, 0, 0], Tl = Tm, seguro = true;
    const fuente = nombre => {
      const ref = FS instanceof PDFDict ? FS.get(N(nombre)) : null, d = ref && x.lookup(ref), k = ref instanceof PDFRef ? ref.toString() : 'd' + nombre;
      if (!(d instanceof PDFDict)) return null;
      if (!fuentesLeidas.has(k)) { let f = null; try { f = leerFuente(d); } catch (err) { console.warn('Una letra del PDF no se pudo leer', err); } if (f) f.clave = k; fuentesLeidas.set(k, f); }
      return fuentesLeidas.get(k);
    };
    const bajar = (a, b) => { Tl = por([1, 0, 0, 1, a, b], Tl); Tm = Tl; seguro = true; };
    instrucciones(t, (op, a, b, w) => {
      const ns = () => t.slice(a, w).trim().split(/\s+/).map(Number);
      switch (op) {
        case 'q': pila.push({ ...e }); break;
        case 'Q': if (pila.length) e = pila.pop(); break;
        case 'cm': e.ctm = por(ns(), e.ctm); break;
        case 'BT': Tm = Tl = [1, 0, 0, 1, 0, 0]; seguro = true; break;
        case 'Tf': { const [, n, s] = /\/(\S+)\s+(\S+)/.exec(t.slice(a, w)) || []; if (n) { e.f = fuente(PDFName.of(n).decodeText()); e.fs = +s; e.orden = t.slice(a, b); } break; }
        case 'Tc': e.Tc = ns()[0]; break; case 'Tw': e.Tw = ns()[0]; break; case 'Tz': e.Th = ns()[0] / 100; break;
        case 'TL': e.TL = ns()[0]; break; case 'Ts': e.Ts = ns()[0]; break; case 'Tr': e.Tr = ns()[0]; break;
        case 'Td': bajar(...ns()); break; case 'TD': { const v = ns(); e.TL = -v[1]; bajar(...v); break; }
        case 'Tm': Tl = Tm = ns(); seguro = true; break; case 'T*': bajar(0, -e.TL); break;
        case 'gs': { const G = res.lookup(N('ExtGState')), g = G instanceof PDFDict && G.lookup(PDFName.of(t.slice(a, w).trim().slice(1))); if (g instanceof PDFDict && g.get(N('Font'))) e.f = null; break; }
        case 'BDC': case 'BMC': marcas.push([a, w]); break; case 'EMC': marcas.pop(); break;
        case "'": case '"': case 'Tj': case 'TJ': {
          let l = operandos(t.slice(a, w)), antes = '';
          if (op === '"') { [e.Tw, e.Tc] = l; antes = e.Tw + ' Tw ' + e.Tc + ' Tc '; l = l.slice(2); }
          if (op === "'" || op === '"') { bajar(0, -e.TL); antes += 'T* '; }
          const f = e.f; if (!f) { seguro = false; break; }
          if (soloCodigos) { const s = soloCodigos(f); for (const v of l) if (typeof v !== 'number') for (let i = 0; i + f.bytes <= v.length; i += f.bytes) s.add(f.bytes === 2 ? v[i] * 256 + v[i + 1] : v[i]); break; }
          const M = por([e.fs * e.Th, 0, 0, e.fs, 0, e.Ts], por(Tm, e.ctm)), u = largo(M), dir = u ? [M[0] / u, M[1] / u] : [1, 0], alto = largo([M[2], M[3]]);
          const o = { a, b, antes, f, fs: e.fs, orden: e.orden, u, dir, alto, seguro, Tr: e.Tr, letras: [], marcas: marcas.slice(), empieza: 0 };
          // Todo se mide a lo largo del renglón: s es cuánto se avanzó desde el comienzo de la hoja.
          const s0 = M[4] * dir[0] + M[5] * dir[1], n0 = -M[4] * dir[1] + M[5] * dir[0], porPunto = e.fs * e.Th ? u / (e.fs * e.Th) : 0; let s = s0; o.empieza = s0;
          for (const v of l) {
            if (typeof v === 'number') { s -= v / 1000 * u; continue; }
            for (let i = 0; i + f.bytes <= v.length; i += f.bytes) {
              const c = f.bytes === 2 ? v[i] * 256 + v[i + 1] : v[i], w1 = f.ancho(c) / 1000 * u, av = w1 + (e.Tc + (f.bytes === 1 && c === 32 ? e.Tw : 0)) * e.Th * porPunto;
              o.letras.push({ o, c, t: f.letra(c)?.replace(/\u00a0/g, ' ') ?? null, s, w: w1, av, n: n0 }); s += av;
            }
          }
          o.fin = s; o.extra = e.Tc * e.Th * porPunto; o.extraEsp = f.bytes === 1 ? e.Tw * e.Th * porPunto : 0;
          Tm = por([1, 0, 0, 1, porPunto ? (s - s0) / porPunto : 0, 0], Tm); // de vuelta a la medida del texto
          if (u > 0 && alto > 0) ordenes.push(o);
        }
      }
    });
    return { t, ordenes };
  }

  // Junta las letras en renglones. El orden es siempre el mismo, así que el número k sirve para volver a encontrarlo.
  function renglones(ordenes) {
    const lineas = [];
    for (const o of ordenes) for (const g of o.letras) {
      const l = lineas.slice(-60).reverse().find(q => Math.abs(q.n - g.n) < o.alto * 0.08 && q.dir[0] * o.dir[0] + q.dir[1] * o.dir[1] > 0.9999 && Math.max(q.alto, o.alto) / Math.min(q.alto, o.alto) < 1.5 && (q.Tr === 3) === (o.Tr === 3));
      if (l) l.g.push(g); else lineas.push({ n: g.n, dir: o.dir, alto: o.alto, Tr: o.Tr, g: [g] });
    }
    const salen = [];
    for (const l of lineas) {
      l.g.sort((a, b) => a.s - b.s);
      let r = null, ult = null;
      const cerrar = () => {
        if (!r) return;
        while (r.length && !(r[0].t || '').trim()) r.shift(); while (r.length && !(r[r.length - 1].t || '').trim()) r.pop();
        if (r.length) salen.push({ g: r, dir: l.dir, n: l.n, alto: l.alto, Tr: l.Tr, ini: r[0].s, fin: r[r.length - 1].s + r[r.length - 1].w, txt: r.map(q => q.t ?? '\ufffd').join(''), sano: r.every(q => q.t !== null && (q.nada || q.o.seguro)) });
        r = null;
      };
      for (const g of l.g) {
        // La misma letra puesta dos veces en el mismo lugar es una negrita simulada.
        const doble = r && r.slice(-3).find(q => !q.nada && q.t === g.t && q.t !== ' ' && Math.abs(q.s - g.s) < l.alto * 0.12 && q.o !== g.o); if (doble) { (doble.dobles ||= []).push(g); continue; }
        const hueco = ult ? g.s - (ult.s + ult.w) : 0;
        if (r && (hueco > l.alto * 1.1 || hueco < -l.alto * 1.5)) cerrar();
        if (r && hueco > l.alto * 0.17 && ult.t !== ' ' && g.t !== ' ') r.push({ nada: true, t: ' ', s: ult.s + ult.w, w: hueco });
        (r ||= []).push(g); ult = g;
      }
      cerrar();
    }
    salen.forEach((s, k) => { s.k = k; });
    return salen;
  }

  // Los códigos que cada fuente usa en el documento: esas letras seguro que están.
  const sabidos = new WeakMap();
  function usadosEn(doc, leidas) {
    if (!sabidos.has(doc)) {
      const m = new Map(), tope = performance.now() + 700;
      for (const h of doc.getPages()) { if (performance.now() > tope) break; try { leer(h, leidas, f => { if (!m.has(f.clave)) m.set(f.clave, new Set()); return m.get(f.clave); }); } catch (e) {} }
      sabidos.set(doc, m);
    }
    return sabidos.get(doc);
  }
  function mapaDe(f, usados) {
    const m = new Map();
    for (const c of [...f.trae, ...(usados.get(f.clave) || [])]) { const t = f.letra(c); if (t && !m.has(t)) m.set(t, c); }
    if (m.has('\u00a0') && !m.has(' ')) m.set(' ', m.get('\u00a0'));
    return m;
  }

  /* ---------- qué cambia ---------- */
  function partes(r, txt) {
    const g = r.g; let p = 0, q = g.length, a = 0, z = txt.length;
    while (p < q && txt.startsWith(g[p].t, a) && a + g[p].t.length <= z) a += g[p++].t.length;
    while (q > p && z - g[q - 1].t.length >= a && txt.slice(a, z).endsWith(g[q - 1].t)) z -= g[--q].t.length;
    return { p, q, nuevo: txt.slice(a, z) };
  }
  const baseDe = (r, p, q) => r.g.slice(p, q).find(v => !v.nada) || r.g.slice(0, p).reverse().find(v => !v.nada) || r.g.slice(q).find(v => !v.nada);
  // Con «usa» (letra → código) se escribe con la fuente del PDF. Sin «usa», con una parecida y la palabra entera.
  function planear(r, { txt, alin, usa }) {
    let { p, q, nuevo } = partes(r, txt); const g = r.g;
    if (!usa && nuevo.trim()) {
      while (p > 0 && g[p - 1].t !== ' ' && !/^\s/.test(nuevo)) nuevo = g[--p].t + nuevo;
      while (q < g.length && g[q].t !== ' ' && !/\s$/.test(nuevo)) nuevo += g[q++].t;
    }
    const b = baseDe(r, p, q), o = b.o, letras = [];
    let tam = 1;
    if (!usa) { // que la letra parecida ocupe más o menos lo mismo que la original
      let A = 0, B = 0; for (const v of g) if (!v.nada && v.t !== ' ' && v.o.f === o.f) { const c = [...v.t].reduce((s, h) => s + (anchoComun(o.f.cual, h) ?? 500), 0) / 1000 * o.u; A += v.w * o.u / v.o.u; B += c; }
      if (B) tam = Math.max(0.8, Math.min(1.15, A / B));
    }
    let an = 0;
    const espacio = (() => { const e = g.filter(v => v.t === ' ').map(v => v.w).sort((x, y) => x - y); return e.length ? e[e.length >> 1] : r.alto * 0.27; })();
    for (const c of nuevo) {
      const cod = usa ? usa[c] : null, w = c === ' ' && cod === undefined ? espacio : usa ? o.f.ancho(cod) / 1000 * o.u : (anchoComun(o.f.cual, c) ?? 0) / 1000 * o.u * tam;
      if (c === ' ' && (cod === undefined || !usa)) { letras.push({ t: ' ', d: an, w: espacio, nada: true }); an += espacio + o.extra; continue; }
      if (!usa && anchoComun(o.f.cual, c) === null) continue;
      letras.push({ t: c, c: cod, d: an, w }); an += w + o.extra + (cod === 32 ? o.extraEsp : 0);
    }
    const desde = p < g.length ? g[p].s : g[p - 1].s + (g[p - 1].av ?? g[p - 1].w), hasta = q < g.length ? g[q].s : r.fin + (q ? (g[g.length - 1].av ?? g[g.length - 1].w) - g[g.length - 1].w : 0);
    const dif = an - (hasta - desde), tot = r.fin - r.ini + dif;
    const correr = s => alin === 'c' ? -dif / 2 : alin === 'd' ? -dif : alin === 'j' && tot > 0 ? -dif * (s - r.ini) / tot : 0;
    return { p, q, b, tam, dif, letras: letras.map(l => ({ ...l, s: desde + l.d + correr(desde + l.d) })), lugar: i => { const s = g[i].s + (i >= q ? dif : 0); return s + correr(s); }, ini: r.ini + correr(r.ini), fin: r.fin + dif + correr(r.fin + dif) };
  }
  // Para la pantalla: con qué letra va a salir y si entra. Devuelve lo que hay que guardar en el objeto.
  function resolver(r, txt, alin) {
    const { p, q, nuevo } = partes(r, txt), b = baseDe(r, p, q), usa = {}; let igual = true;
    for (const c of new Set(nuevo)) { const v = b.mapa?.get(c); if (v !== undefined) usa[c] = v; else if (c !== ' ') igual = false; }
    const plan = planear(r, { txt, alin, usa: igual ? usa : null });
    return { usa: igual ? usa : null, choca: !!txt && (plan.fin > r.hasta + 0.5 || plan.ini < r.desde - 0.5), raros: igual ? [] : [...new Set(nuevo)].filter(c => c !== ' ' && anchoComun(b.o.f.cual, c) === null) };
  }

  /* ---------- escribir ---------- */
  const hex = (c, n) => c.toString(16).padStart(n * 2, '0'), corto = v => +v.toFixed(3);
  // cambios: [{ k, txt, alin, usa }]. letra(cual) da la referencia de una fuente común, ya puesta en el documento.
  async function aplicar(hoja, cambios, letra) {
    const { t, ordenes } = leer(hoja), rs = renglones(ordenes), tocadas = new Map(), marcas = new Set();
    const orden = o => { if (!tocadas.has(o)) tocadas.set(o, { va: new Map(), pone: [] }); o.marcas.forEach(m => marcas.add(m)); return tocadas.get(o); };
    for (const c of cambios) {
      const r = rs[c.k]; if (!r || r.txt !== c.de || c.txt === c.de) continue;
      const plan = planear(r, c), nombre = c.usa || !plan.letras.some(l => !l.nada) ? null : await letra(plan.b.o.f.cual);
      r.g.forEach((g, i) => { if (g.nada) return; const s = i >= plan.p && i < plan.q ? null : plan.lugar(i); for (const d of [g, ...(g.dobles || [])]) orden(d.o).va.set(d, s === null ? null : s + d.s - g.s); });
      const despues = r.g.indexOf(plan.b) < plan.p;
      for (const d of [plan.b, ...(plan.b.dobles || [])]) orden(d.o).pone.push({ junto: d, despues, letras: plan.letras.map(l => ({ ...l, s: l.s + d.s - plan.b.s })), nombre, cual: plan.b.o.f.cual, tam: plan.tam });
    }
    const arreglos = [];
    for (const [o, { va, pone }] of tocadas) {
      let sale = o.antes, lista = '', lapiz = o.empieza, u = o.u;
      const mover = s => { const d = s - lapiz; if (Math.abs(d) > 0.0005 * u) lista += ' ' + corto(-d / u * 1000) + ' '; lapiz = s; };
      const soltar = () => { if (lista) sale += '[' + lista + '] TJ '; lista = ''; };
      const escribir = n => {
        if (n.nombre) { soltar(); sale += '/' + n.nombre + ' ' + corto(o.fs * n.tam) + ' Tf '; u = o.u * n.tam; }
        for (const l of n.letras) { if (l.nada && !n.nombre) continue; mover(l.s); lista += l.nada ? '<20>' : n.nombre ? comunes[n.cual].encodeText(l.t).toString() : '<' + hex(l.c, o.f.bytes) + '>'; lapiz += (l.nada ? anchoComun(n.cual, ' ') / 1000 * u : l.w) + o.extra + (o.extraEsp && (l.nada || l.c === 32) ? o.extraEsp : 0); }
        if (n.nombre) { soltar(); sale += o.orden + ' '; u = o.u; }
      };
      for (const g of o.letras) {
        const s = va.has(g) ? va.get(g) : g.s;
        for (const n of pone) if (n.junto === g && !n.despues) escribir(n);
        if (s !== null) { mover(s); lista += '<' + hex(g.c, o.f.bytes) + '>'; lapiz += g.av; }
        for (const n of pone) if (n.junto === g && n.despues) escribir(n);
      }
      mover(o.fin); soltar();
      arreglos.push([o.a, o.b, sale]);
    }
    for (const [a, w] of marcas) if (/\/ActualText/.test(t.slice(a, w))) arreglos.push([a, w, t.slice(a, w).replace(/\/ActualText/g, '/Antes').replace(/\/Antes\s*(\((?:\\.|[^\\)])*\)|<[^>]*>)/g, '')]);
    if (!arreglos.length) return;
    let sale = '', i = 0;
    for (const [a, b, n] of arreglos.sort((x, y) => x[0] - y[0])) { sale += t.slice(i, a) + n; i = b; }
    const x = hoja.doc.context;
    hoja.node.set(N('Contents'), x.register(x.flateStream(aBytes(sale + t.slice(i)))));
    hoja.node.delete(N('Thumb'));
  }

  // Los renglones de una página para la pantalla. V: de la página a lo que se ve. ancho, alto: de la hoja.
  async function buscar(hoja, V, ancho, alto) {
    await listo;
    const leidas = new Map(), { ordenes } = leer(hoja, leidas), rs = renglones(ordenes), usados = usadosEn(hoja.doc, new Map()), mapas = new Map(), k = largo([V[0], V[1]]);
    for (const o of ordenes) { if (!mapas.has(o.f)) mapas.set(o.f, mapaDe(o.f, usados)); for (const g of o.letras) g.mapa = mapas.get(o.f); }
    for (const r of rs) {
      const pt = (s, n) => punto(V, s * r.dir[0] - n * r.dir[1], s * r.dir[1] + n * r.dir[0]), a = pt(r.ini, r.n), b = pt(r.fin, r.n), c = pt((r.ini + r.fin) / 2, r.n + r.alto * 0.33);
      Object.assign(r, { cx: c[0], cy: c[1], w: (r.fin - r.ini) * k, h: r.alto * 1.2 * k, tam: r.alto * k, ang: (Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) * 18000 / Math.PI) / 100 + 360) % 360 });
      // Hasta dónde puede crecer: lo que tenga al lado en el mismo renglón, o el borde de la hoja.
      r.desde = -Infinity; r.hasta = Infinity;
      for (const q of rs) if (q !== r && Math.abs(q.n - r.n) < r.alto * 0.6 && q.dir[0] * r.dir[0] + q.dir[1] * r.dir[1] > 0.999) { if (q.ini >= r.fin) r.hasta = Math.min(r.hasta, q.ini); if (q.fin <= r.ini) r.desde = Math.max(r.desde, q.fin); }
      if (r.ang % 90 === 0) { const [x, y] = a, [x1, y1] = b, l = { 0: [x, ancho - x1], 90: [y, alto - y1], 180: [ancho - x, x1], 270: [alto - y, y1] }[r.ang]; r.desde = Math.max(r.desde, r.ini - l[0] / k); r.hasta = Math.min(r.hasta, r.fin + l[1] / k); }
    }
    return rs.filter(r => r.w > 1 && r.cx + r.w / 2 > 0 && r.cx - r.w / 2 < ancho && r.cy > 0 && r.cy < alto);
  }
  return { listo, buscar, resolver, aplicar };
})();
