// Los nombres de los AH alrededor del mapa, cada uno con una flecha hasta su punto, como en la primera
// diapositiva de «Condición de AH». Se acomodan solos según lo que se ve: buscan el mar y no se pisan.
function nombresConFlecha(mapa, { tierra, alTocar }) {
  const SVG = 'http://www.w3.org/2000/svg', AIRE = 4, PUNTA = 10; // PUNTA: hasta dónde llega la flecha, para no tapar el punto
  const panel = mapa.createPane('nombres-ah');
  panel.style.zIndex = 595; // debajo de los puntos
  const hoja = Portal.crear('div', { className: 'nombres-ah leaflet-zoom-hide' });
  hoja.setAttribute('aria-hidden', 'true'); // para el lector de pantalla los nombres ya están en los puntos y en la lista
  panel.append(hoja);
  // El aviso va en una esquina del mapa. Aunque no se vea ocupa su lugar, para que ningún nombre quede debajo.
  const aviso = L.control({ position: 'bottomleft' });
  aviso.onAdd = () => Portal.crear('div', { className: 'faltan-nombres' });
  aviso.addTo(mapa);
  function avisar(se, total) {
    aviso.getContainer().textContent = `${se} de ${total} nombres. Acercá para ver más.`;
    aviso.getContainer().style.visibility = se < total ? '' : 'hidden';
  }
  avisar(0, 0);
  const lados = Array.from({ length: 36 }, (_, i) => [Math.cos(i * Math.PI / 18), Math.sin(i * Math.PI / 18)]);
  const lejos = [20, 28, 38, 50, 64, 80, 98, 120, 145, 170];
  let puntos = [], prendido = true, antes = { zoom: null, lugares: new Map() };

  // Una foto chica del mapa que dice dónde hay tierra.
  function mascara(w, h) {
    const E = 4, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    c.width = Math.ceil(w / E); c.height = Math.ceil(h / E);
    const trazar = l => {
      if (Array.isArray(l[0])) return l.forEach(trazar);
      l.forEach((ll, i) => { const p = mapa.latLngToContainerPoint(ll); g[i ? 'lineTo' : 'moveTo'](p.x / E, p.y / E); });
    };
    g.beginPath(); tierra().forEach(trazar); g.fill('evenodd');
    const d = g.getImageData(0, 0, c.width, c.height).data;
    return (x, y) => d[(Math.floor(y / E) * c.width + Math.floor(x / E)) * 4 + 3] > 0;
  }
  const pisa = (a, b, m) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
  const giro = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  const cruza = (a, b) => giro(a.a, a.b, b.a) !== giro(a.a, a.b, b.b) && giro(b.a, b.b, a.a) !== giro(b.a, b.b, a.b);
  function atraviesa(l, r) { // la línea pasa por arriba del recuadro
    const e = [{ x: r.x - 2, y: r.y - 2 }, { x: r.x + r.w + 2, y: r.y - 2 }, { x: r.x + r.w + 2, y: r.y + r.h + 2 }, { x: r.x - 2, y: r.y + r.h + 2 }];
    return e.some((p, i) => cruza(l, { a: p, b: e[(i + 1) % 4] }));
  }
  function cerca(l, p) { // distancia de un punto a la línea
    const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, t = Math.max(0, Math.min(1, ((p.x - l.a.x) * dx + (p.y - l.a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(l.a.x + t * dx - p.x, l.a.y + t * dy - p.y);
  }
  function armar(e, dx, dy) {
    const r = { x: e.x + dx - e.w / 2, y: e.y + dy - e.h / 2, w: e.w, h: e.h };
    const a = { x: Math.max(r.x, Math.min(e.x, r.x + r.w)), y: Math.max(r.y, Math.min(e.y, r.y + r.h)) }, largo = Math.hypot(a.x - e.x, a.y - e.y);
    return { ...r, dx, dy, largo, linea: { a, b: { x: e.x, y: e.y } } };
  }

  function dibujar() {
    hoja.replaceChildren();
    if (!prendido || !puntos.length) return avisar(0, 0);
    const { x: W, y: H } = mapa.getSize(), zoom = mapa.getZoom(), origen = mapa.containerPointToLayerPoint([0, 0]);
    if (!W || !H) return;
    const marcas = puntos.map(p => ({ ...mapa.latLngToContainerPoint([p.lat, p.lng]), p })).filter(m => m.x > 0 && m.y > 0 && m.x < W && m.y < H);
    const van = marcas.filter(m => m.p.nombre_corto);
    for (const e of van) {
      e.caja = Portal.crear('div', { textContent: e.p.nombre_corto, onclick: ev => { ev.stopPropagation(); alTocar(e.p); } });
      L.DomEvent.disableClickPropagation(e.caja);
    }
    hoja.append(...van.map(e => e.caja));
    for (const e of van) { e.w = e.caja.offsetWidth; e.h = e.caja.offsetHeight; }
    const marco = mapa.getContainer().getBoundingClientRect(), hayTierra = mascara(W, H);
    const ocupa = q => [...mapa.getContainer().querySelectorAll(q)].filter(x => x === aviso.getContainer() || getComputedStyle(x).visibility !== 'hidden')
      .map(x => x.getBoundingClientRect()).filter(r => r.width).map(r => ({ x: r.x - marco.x, y: r.y - marco.y, w: r.width, h: r.height }));
    const fijos = ocupa('.leaflet-control'), provincias = ocupa('.leaflet-tooltip.nombre');

    // Cuánto conviene un lugar: cerca del punto, sobre el mar y sin cruzar otras flechas. Infinity si no se puede.
    function costo(e, c) {
      if (c.x < 3 || c.y < 3 || c.x + c.w > W - 3 || c.y + c.h > H - 3) return Infinity;
      if (fijos.some(f => pisa(c, f, 2)) || marcas.some(m => m.x > c.x - 9 && m.x < c.x + c.w + 9 && m.y > c.y - 9 && m.y < c.y + c.h + 9)) return Infinity;
      let n = c.largo;
      for (const o of van) {
        if (o === e || !o.lugar) continue;
        if (pisa(c, o.lugar, AIRE) || atraviesa(c.linea, o.lugar) || atraviesa(o.lugar.linea, c)) return Infinity;
        if (cruza(c.linea, o.lugar.linea)) n += 90;
      }
      for (const m of marcas) {
        const d = m.p === e.p ? Infinity : cerca(c.linea, m);
        // Una flecha que roza otro punto confunde, salvo que los dos puntos estén pegados.
        if (d < 7 && Math.hypot(m.x - e.x, m.y - e.y) > 14) return Infinity;
        if (d < 12) n += 30;
      }
      for (const f of provincias) if (pisa(c, f, 0)) n += 60;
      let suelo = 0;
      for (const fx of [0.05, 0.35, 0.65, 0.95]) for (const fy of [0.1, 0.9]) if (hayTierra(c.x + c.w * fx, c.y + c.h * fy)) suelo++;
      return n + suelo * 9;
    }
    function buscar(e) {
      let mejor = null, menos = Infinity;
      for (const [cx, cy] of lados) for (const d of lejos) {
        if (d >= menos) break;
        // Se corre el recuadro hasta que su borde quede a esa distancia.
        const borde = Math.min(cx ? e.w / 2 / Math.abs(cx) : Infinity, cy ? e.h / 2 / Math.abs(cy) : Infinity);
        const c = armar(e, cx * (d + borde), cy * (d + borde)), n = costo(e, c);
        if (n < menos) { menos = n; mejor = c; }
      }
      e.lugar = mejor;
    }
    // Al correr el mapa, los que ya estaban se quedan donde estaban.
    const igual = antes.zoom === zoom;
    if (igual) for (const e of van) { const v = antes.lugares.get(e.p.id), c = v && armar(e, v.dx, v.dy); if (c && costo(e, c) < Infinity) e.lugar = c; }
    // Primero los que tienen más vecinos: son los que menos lugar encuentran.
    const vecinos = new Map(van.map(e => [e, van.filter(o => Math.hypot(o.x - e.x, o.y - e.y) < 90).length]));
    van.sort((a, b) => vecinos.get(b) - vecinos.get(a));
    for (const e of van) if (!e.lugar) buscar(e);
    if (!igual) {
      // Si alguno no entró, se prueba de nuevo empezando por esos, y queda la vuelta en la que entraron más.
      let mejor = null;
      for (let i = 0; i < 6; i++) {
        const sin = van.filter(e => !e.lugar);
        if (!mejor || sin.length < mejor.faltan) mejor = { faltan: sin.length, lugares: van.map(e => [e, e.lugar]) };
        if (!sin.length) break;
        van.sort((a, b) => !!a.lugar - !!b.lugar);
        for (const e of van) e.lugar = null;
        for (const e of van) buscar(e);
      }
      for (const [e, l] of mejor.lugares) e.lugar = l;
      for (let i = 0; i < 2; i++) for (const e of van) { e.lugar = null; buscar(e); }
    }
    antes = { zoom, lugares: new Map(van.filter(e => e.lugar).map(e => [e.p.id, e.lugar])) };

    const svg = document.createElementNS(SVG, 'svg'); let trazos = '';
    for (const e of van) {
      if (!e.lugar) { e.caja.remove(); continue; }
      const { x, y, largo, linea: { a, b } } = e.lugar, k = Math.max(0, 1 - PUNTA / (largo || 1));
      e.caja.style.transform = `translate(${x}px,${y}px)`;
      const fx = a.x + (b.x - a.x) * k, fy = a.y + (b.y - a.y) * k;
      if (largo > PUNTA) trazos += `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${fx.toFixed(1)} ${fy.toFixed(1)}`;
      e.punta = largo > PUNTA && { fx, fy, giro: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI };
    }
    const puntas = van.filter(e => e.lugar && e.punta).map(({ punta: q }) => `<path d="M1 0L-7 -4V4z" transform="translate(${q.fx} ${q.fy}) rotate(${q.giro})"/>`).join('');
    svg.setAttribute('width', W); svg.setAttribute('height', H);
    svg.innerHTML = `<path class="halo" d="${trazos}"/><path class="linea" d="${trazos}"/>${puntas}`;
    hoja.prepend(svg);
    L.DomUtil.setPosition(hoja, origen);
    avisar(antes.lugares.size, van.length);
  }
  let espera;
  const pronto = () => { cancelAnimationFrame(espera); espera = requestAnimationFrame(dibujar); };
  mapa.on('moveend resize', pronto);
  return { mostrar(ps) { puntos = ps; pronto(); }, prender(si) { prendido = si; pronto(); } };
}
