// Leer, dibujar y cambiar las diapositivas del ppt. Trabaja sobre el XML original: lo que no se toca queda igual.
const Diapo = (() => {
  const NS = {
    p: 'http://schemas.openxmlformats.org/presentationml/2006/main',
    a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
    r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    rel: 'http://schemas.openxmlformats.org/package/2006/relationships',
    ct: 'http://schemas.openxmlformats.org/package/2006/content-types'
  };
  const TIPO_IMAGEN = NS.r + '/image';
  const PUNTO = 12700; // un punto de letra, en la medida que usa PowerPoint
  let tema = {};

  function leer(t) {
    const d = new DOMParser().parseFromString(t, 'application/xml');
    if (d.querySelector('parsererror')) throw new Error('No se pudo leer una parte del ppt.');
    return d;
  }
  const escribir = d => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + new XMLSerializer().serializeToString(d.documentElement);
  const hijos = (e, ns, n) => e ? [...e.children].filter(c => c.namespaceURI === NS[ns] && c.localName === n) : [];
  const hijo = (e, ns, n) => hijos(e, ns, n)[0] || null;
  const todos = (e, ns, n) => e ? [...e.getElementsByTagNameNS(NS[ns], n)] : [];
  const uno = (e, ns, n) => todos(e, ns, n)[0] || null;
  function ruta(base, destino) {
    if (destino[0] === '/') return destino.slice(1);
    const p = base.split('/'); p.pop();
    for (const t of destino.split('/')) if (t === '..') p.pop(); else if (t !== '.') p.push(t);
    return p.join('/');
  }
  const rutaRel = p => p.replace(/([^/]*)$/, '_rels/$1.rels');

  /* ---------- abrir ---------- */
  async function presentacion(paq) {
    if (!paq.tiene('ppt/presentation.xml')) throw new Error('El archivo no es una presentación de PowerPoint (.pptx).');
    const pres = leer(await paq.texto('ppt/presentation.xml')), t = uno(pres, 'p', 'sldSz');
    const rels = leer(await paq.texto('ppt/_rels/presentation.xml.rels')), destino = {};
    for (const r of todos(rels, 'rel', 'Relationship')) destino[r.getAttribute('Id')] = r.getAttribute('Target');
    await leerTema(paq);
    const lista = [];
    for (const s of todos(pres, 'p', 'sldId')) lista.push(await una(paq, ruta('ppt/presentation.xml', destino[s.getAttributeNS(NS.r, 'id')])));
    if (!lista.length) throw new Error('El ppt no tiene diapositivas.');
    return { ancho: +t.getAttribute('cx'), alto: +t.getAttribute('cy'), lista };
  }
  async function leerTema(paq) {
    tema = { dk1: '000000', lt1: 'FFFFFF', dk2: '1F497D', lt2: 'EEECE1', accent1: '4F81BD', hlink: '0000FF' };
    const n = paq.nombres().find(n => /^ppt\/theme\/theme\d+\.xml$/.test(n));
    for (const c of n ? uno(leer(await paq.texto(n)), 'a', 'clrScheme')?.children || [] : []) {
      const v = c.firstElementChild;
      if (v) tema[c.localName] = v.getAttribute('lastClr') || v.getAttribute('val');
    }
    Object.assign(tema, { tx1: tema.dk1, bg1: tema.lt1, tx2: tema.dk2, bg2: tema.lt2 });
  }
  async function una(paq, r) {
    const rr = rutaRel(r);
    return { ruta: r, rutaRel: rr, doc: leer(await paq.texto(r)), rels: leer(paq.tiene(rr) ? await paq.texto(rr) : `<Relationships xmlns="${NS.rel}"/>`), cambio: false };
  }

  /* ---------- lo que hay en una diapositiva ---------- */
  const arbol = d => uno(d.doc, 'p', 'spTree');
  const datos = e => uno(e, 'p', 'cNvPr');
  const nombre = e => datos(e)?.getAttribute('name') || '';
  const id = e => datos(e).getAttribute('id');
  const cuadros = d => hijos(arbol(d), 'p', 'sp');
  const fotos = d => hijos(arbol(d), 'p', 'pic');
  const buscar = (d, n) => cuadros(d).find(s => nombre(s) === n);
  function titulo(d) {
    const t = texto(buscar(d, 'Titulo') || buscar(d, 'WHQ'));
    return t?.trim().replace(/\s+/g, ' ') || 'Mapa / portada';
  }
  function lugar(e) {
    const x = uno(e, 'a', 'xfrm'), o = hijo(x, 'a', 'off'), t = hijo(x, 'a', 'ext');
    if (!o || !t) return null;
    return { x: +o.getAttribute('x'), y: +o.getAttribute('y'), w: +t.getAttribute('cx'), h: +t.getAttribute('cy'),
      giro: +(x.getAttribute('rot') || 0) / 60000, espejoH: x.getAttribute('flipH') === '1', espejoV: x.getAttribute('flipV') === '1' };
  }
  function relacion(d, i) { return todos(d.rels, 'rel', 'Relationship').find(r => r.getAttribute('Id') === i); }
  function archivoDe(d, foto) {
    const r = relacion(d, uno(foto, 'a', 'blip')?.getAttributeNS(NS.r, 'embed'));
    return r && r.getAttribute('TargetMode') !== 'External' ? ruta(d.ruta, r.getAttribute('Target')) : null;
  }
  // Qué parte de la foto se ve: lo que se recorta de cada lado, de 0 a 1.
  function recorte(foto) {
    const s = uno(foto, 'a', 'srcRect'), g = n => +(s?.getAttribute(n) || 0) / 100000;
    return { l: g('l'), t: g('t'), r: g('r'), b: g('b') };
  }

  /* ---------- texto ---------- */
  const esTexto = e => e.namespaceURI === NS.a && (e.localName === 'r' || e.localName === 'fld');
  const esSalto = e => e.namespaceURI === NS.a && e.localName === 'br';
  const renglones = sp => hijos(hijo(sp, 'p', 'txBody'), 'a', 'p');
  function texto(sp) {
    if (!sp || !hijo(sp, 'p', 'txBody')) return null;
    return renglones(sp).map(p => [...p.children].map(c => esSalto(c) ? '\n' : esTexto(c) ? hijo(c, 'a', 't')?.textContent || '' : '').join('')).join('\n');
  }
  // Cambia solo lo que se escribió de distinto: el resto conserva su letra, su color y sus enlaces.
  function escribirTexto(sp, nuevo) {
    const viejo = texto(sp);
    if (viejo === null || viejo === nuevo) return;
    let a = 0, b = 0;
    while (a < viejo.length && a < nuevo.length && viejo[a] === nuevo[a]) a++;
    while (b < viejo.length - a && b < nuevo.length - a && viejo[viejo.length - 1 - b] === nuevo[nuevo.length - 1 - b]) b++;
    for (let n = viejo.length - a - b; n > 0; n--) borrarLetra(sp, a);
    [...nuevo.slice(a, nuevo.length - b).split('\n')].forEach((t, i) => {
      if (i) { partir(sp, a); a++; }
      if (t) { sumarTexto(sp, a, t); a += t.length; }
    });
  }
  // Dónde cae una posición: el renglón, la pieza y el lugar adentro de la pieza.
  // «antes» prefiere la pieza que termina ahí, para que lo escrito siga con la letra de lo anterior.
  function ubicar(sp, pos, antes) {
    const ps = renglones(sp);
    for (let i = 0; i < ps.length; i++) {
      for (const c of ps[i].children) {
        const n = esSalto(c) ? 1 : esTexto(c) ? (hijo(c, 'a', 't')?.textContent || '').length : 0;
        if (!n) continue;
        if (pos < n || (antes && pos === n && !esSalto(c))) return { p: ps[i], sigue: ps[i + 1], pieza: c, en: pos };
        pos -= n;
      }
      if (pos === 0) return { p: ps[i], sigue: ps[i + 1], pieza: null, en: 0 };
      pos--;
    }
    return { p: ps.at(-1), pieza: null, en: 0 };
  }
  function borrarLetra(sp, pos) {
    const u = ubicar(sp, pos);
    if (!u.pieza) { // el final de un renglón: se junta con el que sigue
      if (!u.sigue) return;
      const fin = hijo(u.p, 'a', 'endParaRPr');
      for (const c of [...u.sigue.children]) if (esTexto(c) || esSalto(c)) u.p.insertBefore(c, fin);
      u.sigue.remove();
    } else if (esSalto(u.pieza)) u.pieza.remove();
    else {
      const t = hijo(u.pieza, 'a', 't'), v = t.textContent;
      t.textContent = v.slice(0, u.en) + v.slice(u.en + 1);
      // Una pieza vacía se saca solo si queda otra que conserve la letra del renglón.
      if (!t.textContent && [...u.p.children].filter(esTexto).length > 1) u.pieza.remove();
    }
  }
  function sumarTexto(sp, pos, s) {
    const u = ubicar(sp, pos, true);
    if (u.pieza && esTexto(u.pieza)) { const t = hijo(u.pieza, 'a', 't'); t.textContent = t.textContent.slice(0, u.en) + s + t.textContent.slice(u.en); return; }
    const vacia = [...u.p.children].find(c => esTexto(c) && !hijo(c, 'a', 't')?.textContent);
    if (vacia && !u.pieza && ![...u.p.children].some(esSalto)) { hijo(vacia, 'a', 't').textContent = s; return; }
    // No hay de dónde seguir en este renglón: se copia la letra de la pieza más cercana.
    const doc = sp.ownerDocument, r = doc.createElementNS(NS.a, 'a:r'), t = doc.createElementNS(NS.a, 'a:t');
    const modelo = [...u.p.children].filter(esTexto).at(-1) || renglones(sp).flatMap(p => [...p.children].filter(esTexto))[0];
    const letra = hijo(modelo, 'a', 'rPr'), fin = hijo(u.p, 'a', 'endParaRPr');
    if (letra) r.append(letra.cloneNode(true));
    else if (fin) { const l = doc.createElementNS(NS.a, 'a:rPr'); for (const x of fin.attributes) l.setAttribute(x.name, x.value); l.append(...[...fin.children].map(c => c.cloneNode(true))); r.append(l); }
    t.textContent = s; r.append(t);
    u.p.insertBefore(r, u.pieza || fin);
  }
  function partir(sp, pos) {
    const u = ubicar(sp, pos), otro = u.p.cloneNode(false), pPr = hijo(u.p, 'a', 'pPr'), fin = hijo(u.p, 'a', 'endParaRPr');
    if (pPr) otro.append(pPr.cloneNode(true));
    let pasa = false;
    for (const c of [...u.p.children]) {
      if (c === u.pieza) {
        pasa = true;
        if (u.en) { // el corte cae en el medio de una pieza
          const c2 = c.cloneNode(true), t = hijo(c, 'a', 't'), v = t.textContent;
          t.textContent = v.slice(0, u.en); hijo(c2, 'a', 't').textContent = v.slice(u.en); otro.append(c2);
        } else otro.append(c);
      } else if (pasa && c !== fin) otro.append(c);
    }
    if (fin) otro.append(fin.cloneNode(true));
    u.p.after(otro);
  }

  /* ---------- imágenes ---------- */
  function ponerRecorte(foto, rec) {
    const bf = hijo(foto, 'p', 'blipFill'), doc = foto.ownerDocument;
    let est = hijo(bf, 'a', 'stretch'), s = hijo(bf, 'a', 'srcRect');
    if (!est) { hijo(bf, 'a', 'tile')?.remove(); est = doc.createElementNS(NS.a, 'a:stretch'); est.append(doc.createElementNS(NS.a, 'a:fillRect')); bf.append(est); }
    if (!s) { s = doc.createElementNS(NS.a, 'a:srcRect'); bf.insertBefore(s, est); }
    for (const k of 'ltrb') { const v = Math.round(rec[k] * 100000); if (Math.abs(v) < 2) s.removeAttribute(k); else s.setAttribute(k, v); }
  }
  // Cambia el archivo de una foto. Devuelve el anterior si esta diapositiva ya no lo usa.
  function ponerArchivo(d, foto, archivo) {
    const blip = uno(foto, 'a', 'blip'), antes = blip.getAttributeNS(NS.r, 'embed');
    const usados = new Set(todos(d.rels, 'rel', 'Relationship').map(r => r.getAttribute('Id')));
    let n = 1; while (usados.has('rId' + n)) n++;
    const r = d.rels.createElementNS(NS.rel, 'Relationship');
    r.setAttribute('Id', 'rId' + n); r.setAttribute('Type', TIPO_IMAGEN); r.setAttribute('Target', '../media/' + archivo.split('/').pop());
    d.rels.documentElement.append(r);
    blip.setAttributeNS(NS.r, 'r:embed', 'rId' + n);
    hijo(blip, 'a', 'extLst')?.remove(); // puede apuntar a otra versión de la foto anterior
    const vieja = antes && relacion(d, antes);
    if (!vieja || new XMLSerializer().serializeToString(d.doc).includes('"' + antes + '"')) return null;
    vieja.remove();
    return ruta(d.ruta, vieja.getAttribute('Target'));
  }
  function fotoNueva(d, sitio) {
    const n = Math.max(...todos(d.doc, 'p', 'cNvPr').map(c => +c.getAttribute('id') || 0)) + 1, t = arbol(d);
    const x = leer(`<p:pic xmlns:p="${NS.p}" xmlns:a="${NS.a}" xmlns:r="${NS.r}"><p:nvPicPr><p:cNvPr id="${n}" name="${sitio.nombre}" descr="imagen"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed=""/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${sitio.x}" y="${sitio.y}"/><a:ext cx="${sitio.w}" cy="${sitio.h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`);
    const e = d.doc.importNode(x.documentElement, true), abajo = sitio.nombre.startsWith('Foto');
    // Va arriba de su marco y debajo de los textos.
    const marco = buscar(d, abajo ? 'Marco' + sitio.nombre : 'Rectángulo 81');
    t.insertBefore(e, marco ? marco.nextSibling : (!abajo && buscar(d, 'Titulo')) || hijo(t, 'p', 'extLst'));
    return e;
  }
  // Los archivos que alguna parte del ppt todavía usa.
  async function enUso(paq, lista) {
    const usa = new Set(), abiertos = new Map(lista.map(d => [d.rutaRel, d.rels]));
    for (const n of paq.nombres().filter(n => n.endsWith('.rels'))) {
      const base = n.replace(/_rels\/([^/]*)\.rels$/, '$1');
      for (const r of todos(abiertos.get(n) || leer(await paq.texto(n)), 'rel', 'Relationship')) if (r.getAttribute('TargetMode') !== 'External') usa.add(ruta(base, r.getAttribute('Target')));
    }
    return usa;
  }
  async function declararTipo(paq, ext) {
    const n = '[Content_Types].xml', d = leer(await paq.texto(n));
    if (todos(d, 'ct', 'Default').some(x => x.getAttribute('Extension').toLowerCase() === ext)) return null;
    const x = d.createElementNS(NS.ct, 'Default');
    x.setAttribute('Extension', ext); x.setAttribute('ContentType', ext === 'png' ? 'image/png' : 'image/jpeg');
    d.documentElement.prepend(x);
    paq.cambios.set(n, escribir(d));
    return n;
  }

  /* ---------- dibujar ---------- */
  function color(e, si) {
    const n = [...e?.children || []].find(c => ['srgbClr', 'schemeClr', 'sysClr', 'prstClr'].includes(c.localName));
    if (!n) return si;
    const v = n.getAttribute('val');
    const c = { srgbClr: () => v, sysClr: () => n.getAttribute('lastClr') || '000000', schemeClr: () => tema[v] || '888888',
      prstClr: () => ({ black: '000000', white: 'FFFFFF', red: 'FF0000' })[v] || '888888' }[n.localName]();
    let rgb = [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)), alfa = 1;
    for (const m of n.children) {
      const x = +m.getAttribute('val') / 100000;
      if (m.localName === 'alpha') alfa = x;
      else if (m.localName === 'lumMod' || m.localName === 'shade') rgb = rgb.map(y => y * x);
      else if (m.localName === 'lumOff') rgb = rgb.map(y => y + 255 * x);
      else if (m.localName === 'tint') rgb = rgb.map(y => 255 - (255 - y) * x);
    }
    return `rgba(${rgb.map(y => Math.max(0, Math.min(255, Math.round(y)))).join()},${alfa})`;
  }
  function colorEstilo(sp, cual) {
    const r = hijo(hijo(sp, 'p', 'style'), 'a', cual);
    return !r || r.getAttribute('idx') === '0' ? null : color(r, null);
  }
  const fondo = d => color(uno(uno(d.doc, 'p', 'bg'), 'a', 'solidFill'), '#0f172a');

  // Dibuja en «hoja» con k píxeles por unidad. url(archivo) devuelve la dirección de cada foto.
  async function dibujar(d, hoja, ancho, alto, k, url) {
    const SVG = 'http://www.w3.org/2000/svg', svg = document.createElementNS(SVG, 'svg'), nuevas = [], esperas = [];
    svg.setAttribute('width', ancho * k); svg.setAttribute('height', alto * k);
    svg.innerHTML = '<defs><marker id="flecha" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="context-stroke"/></marker></defs>';
    for (const e of arbol(d).children) {
      if (e.namespaceURI !== NS.p || !['sp', 'pic', 'cxnSp'].includes(e.localName)) continue;
      const x = lugar(e);
      if (!x) continue;
      if (e.localName === 'cxnSp') { svg.append(linea(e, x, k)); continue; }
      const c = document.createElement('div');
      c.className = 'el'; c.dataset.id = id(e);
      c.style.cssText = `left:${x.x * k}px;top:${x.y * k}px;width:${x.w * k}px;height:${x.h * k}px`;
      c.style.transform = (x.giro ? `rotate(${x.giro}deg)` : '') + (x.espejoH ? ' scaleX(-1)' : '') + (x.espejoV ? ' scaleY(-1)' : '');
      if (e.localName === 'sp') cuadro(e, c, x, k);
      else esperas.push(imagen(d, e, c, x.w * k, x.h * k, url));
      nuevas.push(c);
    }
    await Promise.all(esperas);
    hoja.style.width = ancho * k + 'px'; hoja.style.height = alto * k + 'px'; hoja.style.background = fondo(d);
    hoja.replaceChildren(...nuevas, svg);
  }
  function linea(e, x, k) {
    const ln = uno(e, 'a', 'ln'), l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    let [x1, x2, y1, y2] = [x.x, x.x + x.w, x.y, x.y + x.h];
    if (x.espejoH) [x1, x2] = [x2, x1];
    if (x.espejoV) [y1, y2] = [y2, y1];
    for (const [n, v] of Object.entries({ x1, y1, x2, y2 })) l.setAttribute(n, v * k);
    l.setAttribute('stroke', color(hijo(ln, 'a', 'solidFill'), colorEstilo(e, 'lnRef') || '#f00'));
    l.setAttribute('stroke-width', Math.max(1, (+ln?.getAttribute('w') || PUNTO) * k));
    for (const [punta, lado] of [['tailEnd', 'end'], ['headEnd', 'start']]) { const t = hijo(ln, 'a', punta); if (t && t.getAttribute('type') !== 'none') l.setAttribute('marker-' + lado, 'url(#flecha)'); }
    return l;
  }
  async function imagen(d, foto, c, w, h, url) {
    c.style.overflow = 'hidden';
    const a = archivoDe(d, foto), u = a && await url(a);
    if (!u) return;
    const r = recorte(foto), vw = 1 - r.l - r.r, vh = 1 - r.t - r.b, i = new Image();
    i.src = u; i.alt = ''; i.draggable = false;
    i.style.cssText = `width:${w / vw}px;height:${h / vh}px;left:${-r.l * w / vw}px;top:${-r.t * h / vh}px`;
    c.append(i);
  }
  function cuadro(sp, c, x, k) {
    const pr = hijo(sp, 'p', 'spPr'), geo = uno(pr, 'a', 'prstGeom'), forma = geo?.getAttribute('prst');
    if (forma === 'roundRect') c.style.borderRadius = Math.min(x.w, x.h) * +(uno(geo, 'a', 'gd')?.getAttribute('fmla').replace(/\D/g, '') || 16667) / 100000 * k + 'px';
    else if (forma === 'ellipse') c.style.borderRadius = '50%';
    const lleno = hijo(pr, 'a', 'solidFill');
    if (lleno) c.style.background = color(lleno, 'transparent');
    else if (!hijo(pr, 'a', 'noFill') && !uno(sp, 'p', 'cNvSpPr')?.getAttribute('txBox')) c.style.background = colorEstilo(sp, 'fillRef') || '';
    const ln = hijo(pr, 'a', 'ln'), borde = hijo(ln, 'a', 'noFill') ? null : color(hijo(ln, 'a', 'solidFill'), colorEstilo(sp, 'lnRef'));
    if (borde) c.style.boxShadow = `inset 0 0 0 ${Math.max(1, (+ln?.getAttribute('w') || 9525) * k)}px ${borde}`;
    if (!texto(sp)?.trim()) return;
    const cuerpo = hijo(sp, 'p', 'txBody'), bp = hijo(cuerpo, 'a', 'bodyPr'), margen = (n, si) => +(bp?.getAttribute(n) ?? si) * k + 'px';
    const corta = bp?.getAttribute('wrap') !== 'none', base = color(hijo(hijo(sp, 'p', 'style'), 'a', 'fontRef'), null) || '#' + tema.tx1;
    const t = document.createElement('div');
    t.className = 'txt';
    t.style.padding = [margen('tIns', 45720), margen('rIns', 91440), margen('bIns', 45720), margen('lIns', 91440)].join(' ');
    t.style.justifyContent = { ctr: 'center', b: 'flex-end' }[bp?.getAttribute('anchor')] || 'flex-start';
    t.style.whiteSpace = corta ? 'pre-wrap' : 'pre';
    for (const p of renglones(sp)) {
      const l = document.createElement('div'), al = hijo(p, 'a', 'pPr')?.getAttribute('algn') || 'l', fin = hijo(p, 'a', 'endParaRPr');
      l.style.textAlign = { ctr: 'center', r: 'right', just: 'justify' }[al] || 'left';
      if (!corta) l.style.alignSelf = { ctr: 'center', r: 'flex-end' }[al] || 'flex-start';
      const piezas = [...p.children].filter(e => esTexto(e) || esSalto(e));
      if (!piezas.length) l.style.height = +(fin?.getAttribute('sz') || 1800) / 100 * PUNTO * k * 1.2 + 'px';
      for (const r of piezas) {
        if (esSalto(r)) { l.append(document.createElement('br')); continue; }
        const s = document.createElement('span'), f = hijo(r, 'a', 'rPr'), enlace = hijo(f, 'a', 'hlinkClick'), letra = hijo(f, 'a', 'latin')?.getAttribute('typeface');
        s.textContent = hijo(r, 'a', 't')?.textContent || '';
        s.style.fontSize = +(f?.getAttribute('sz') || fin?.getAttribute('sz') || 1800) / 100 * PUNTO * k + 'px';
        if (f?.getAttribute('b') === '1') s.style.fontWeight = '700';
        if (f?.getAttribute('i') === '1') s.style.fontStyle = 'italic';
        if (enlace) s.style.textDecoration = 'underline';
        s.style.color = enlace && !uno(enlace, 'a', 'extLst') ? '#' + tema.hlink : color(hijo(f, 'a', 'solidFill'), base);
        s.style.fontFamily = (letra && !letra.startsWith('+') ? `"${letra.replace(/["\\]/g, '')}",` : '') + '"Segoe UI",Calibri,Carlito,Arial,sans-serif';
        l.append(s);
      }
      t.append(l);
    }
    c.append(t);
  }

  return { presentacion, una, escribir, titulo, buscar, cuadros, fotos, nombre, id, datos, lugar, archivoDe, recorte, texto, escribirTexto, ponerRecorte, ponerArchivo, fotoNueva, enUso, declararTipo, dibujar };
})();
