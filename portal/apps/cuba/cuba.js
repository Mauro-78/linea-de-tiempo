// Mapa de Cuba: provincias con su representante y los puntos marcados.
// Los límites (provincias.json) son públicos. Los representantes y los puntos son privados:
// están en Supabase y acá solo queda la última copia del equipo.
(() => {
  const { crear, sb } = Portal;
  const $ = id => document.getElementById(id);
  const COPIA = 'portal_cuba'; // también se borra al cerrar sesión, en comun/ingreso.js
  const AH = 'ah';
  const TIPOS = { ah: 'Salón de Asambleas', rep: 'Representante' };
  const llano = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const plural = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);

  let datos = { representantes: [], provincias: [], puntos: [] };
  let elegido = null; // { iso }, { rep } o { punto }
  const zonas = new Map();  // iso → { capa, nombre }
  const marcas = new Map(); // id del punto → marcador

  const mapa = L.map('mapa', { zoomSnap: .25, minZoom: 5, maxZoom: 18, attributionControl: true });
  mapa.attributionControl.setPrefix('');
  mapa.zoomControl.setPosition('topright');
  mapa.createPane('nombres').style.zIndex = 590; // debajo de los puntos, para no taparles el color
  const capaPuntos = L.layerGroup().addTo(mapa);
  const calles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18 });
  // Los límites también salen de OpenStreetMap, por eso se nombra siempre.
  mapa.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>');

  const repDe = iso => {
    const p = datos.provincias.find(p => p.iso === iso);
    return datos.representantes.find(r => r.id === p?.representante_id);
  };
  const isosDe = rep => datos.provincias.filter(p => p.representante_id === rep.id && zonas.has(p.iso)).map(p => p.iso);
  const color = rep => {
    const i = datos.representantes.indexOf(rep);
    return getComputedStyle(document.documentElement).getPropertyValue('--r' + (i < 0 ? 0 : i % 5 + 1)).trim();
  };
  const puntosDe = iso => datos.puntos.filter(p => p.iso === iso);
  const filtroDe = p => p.tipo !== AH ? 'v-otros' : p.color === 'rojo' ? 'v-rojos' : 'v-verdes';
  const visible = p => $(filtroDe(p)).getAttribute('aria-pressed') === 'true';
  const claseMarca = p => 'marca' + (p.tipo === AH ? ' ah' : '') + (p.color ? ' ' + p.color : '');
  // Verde: ya enviaron la evaluación del AH. Rojo: falta.
  const EVALUACION = { verde: 'Evaluación enviada', rojo: 'Falta la evaluación' };
  const queEs = p => [TIPOS[p.tipo], p.tipo === AH && EVALUACION[p.color], zonas.get(p.iso)?.nombre].filter(Boolean).join(' · ');

  function pintar() {
    const tinta = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim();
    const activas = !elegido ? null : elegido.punto ? [elegido.punto.iso] : elegido.iso ? [elegido.iso] : isosDe(elegido.rep);
    for (const [iso, z] of zonas) {
      const si = !activas || activas.includes(iso);
      z.capa.setStyle({ color: tinta, weight: activas && si ? 2.5 : 1, opacity: si ? .9 : .4,
        fillColor: color(repDe(iso)), fillOpacity: si ? .5 : .15 });
    }
  }

  function dibujarPuntos() {
    capaPuntos.clearLayers();
    marcas.clear();
    for (const p of datos.puntos) {
      const ah = p.tipo === AH;
      const m = L.marker([p.lat, p.lng], { title: p.nombre, alt: p.nombre, zIndexOffset: ah ? 1000 : 0,
        icon: L.divIcon({ className: 'punto', iconSize: [30, 30], html: `<i class="${claseMarca(p)}"></i>` }) });
      m.bindPopup(() => crear('div', {}, crear('b', { textContent: p.nombre }),
        queEs(p)));
      m.on('click', () => elegirPunto(p));
      marcas.set(p.id, m);
      if (visible(p)) capaPuntos.addLayer(m);
    }
  }

  const item = (icono, texto, chico, alTocar) => crear('li', {}, crear('button', { type: 'button', className: 'item', onclick: alTocar },
    icono, crear('span', {}, texto, crear('small', { textContent: chico }))));
  const muestra = rep => { const c = crear('i', { className: 'color' }); c.style.background = color(rep); return c; };
  const marca = p => crear('i', { className: claseMarca(p) });
  const cuenta = isos => {
    const ps = datos.puntos.filter(p => isos.includes(p.iso));
    const ah = ps.filter(p => p.tipo === AH).length;
    const rojos = ps.filter(p => p.tipo === AH && p.color === 'rojo').length;
    return `${ah} AH${ah ? ` (${plural(ah - rojos, 'enviada', 'enviadas')}, ${plural(rojos, 'falta', 'faltan')})` : ''} · ${plural(ps.length - ah, 'otro punto', 'otros puntos')}`;
  };
  const listaProvincias = isos => crear('ul', {}, ...isos.map(iso =>
    item(muestra(repDe(iso)), zonas.get(iso).nombre, cuenta([iso]), () => elegir({ iso }))));
  const listaPuntos = ps => crear('ul', {}, ...ps.map(p =>
    item(marca(p), p.nombre, queEs(p), () => irAPunto(p))));

  function mostrar() {
    const texto = llano($('buscar').value.trim());
    const d = $('detalle');
    if (texto) {
      const isos = [...zonas.keys()].filter(iso => llano(zonas.get(iso).nombre).includes(texto));
      const ps = datos.puntos.filter(p => llano(p.nombre).includes(texto));
      d.replaceChildren(crear('p', { textContent: isos.length + ps.length ? plural(isos.length + ps.length, 'resultado', 'resultados') : 'No hay nada con ese nombre.' }),
        listaProvincias(isos), listaPuntos(ps));
      return;
    }
    const volver = crear('button', { type: 'button', className: 'volver', textContent: 'Ver todo', onclick: () => elegir(null) });
    if (elegido?.punto) {
      const p = elegido.punto, rep = repDe(p.iso);
      d.replaceChildren(volver, crear('h2', { textContent: p.nombre }),
        crear('p', { textContent: queEs(p) }),
        ...(rep ? [crear('p', { textContent: 'Representante: ' + rep.nombre })] : []),
        crear('button', { type: 'button', className: 'volver', textContent: 'Ver la provincia', onclick: () => elegir({ iso: p.iso }) }),
        ...(p.detalle || '').split('\n').filter(Boolean).map(l => {
          const [, rotulo, valor] = l.match(/^([^:]{3,40}): (.+)$/) || [];
          return crear('p', { className: 'dato' }, ...(rotulo ? [crear('b', { textContent: rotulo + ': ' }), valor] : [l]));
        }));
    } else if (elegido?.iso) {
      const rep = repDe(elegido.iso), ps = puntosDe(elegido.iso);
      d.replaceChildren(volver, crear('h2', { textContent: zonas.get(elegido.iso).nombre }),
        crear('p', { textContent: rep ? 'Representante: ' + rep.nombre : 'Sin representante asignado' }),
        crear('h3', { textContent: cuenta([elegido.iso]) }), listaPuntos(ps));
    } else if (elegido?.rep) {
      const isos = isosDe(elegido.rep);
      d.replaceChildren(volver, crear('h2', { textContent: elegido.rep.nombre }),
        crear('p', { textContent: cuenta(isos) }), crear('h3', { textContent: 'Provincias' }), listaProvincias(isos));
    } else {
      const libres = [...zonas.keys()].filter(iso => !repDe(iso));
      d.replaceChildren(...(datos.representantes.length ? [crear('h2', { textContent: 'Representantes' }),
        crear('ul', {}, ...datos.representantes.map(r => item(muestra(r), r.nombre, isosDe(r).map(i => zonas.get(i).nombre).join(', '), () => elegir({ rep: r }))))] : []),
        ...(libres.length ? [crear('h3', { textContent: datos.representantes.length ? 'Sin representante' : 'Provincias' }), listaProvincias(libres)] : []));
    }
  }

  function elegir(que) {
    elegido = que;
    $('buscar').value = '';
    mapa.closePopup();
    pintar();
    mostrar();
    $('panel').scrollTop = 0;
    const isos = !que ? [...zonas.keys()] : que.iso ? [que.iso] : isosDe(que.rep);
    if (isos.length) mapa.fitBounds(isos.map(i => zonas.get(i).capa.getBounds()).reduce((a, b) => a.extend(b), L.latLngBounds([])), { padding: [16, 16] });
  }

  function elegirPunto(p) {
    elegido = { punto: p };
    $('buscar').value = '';
    pintar();
    mostrar();
    $('panel').scrollTop = 0;
  }

  function irAPunto(p) {
    const boton = $(filtroDe(p));
    if (!visible(p)) { boton.setAttribute('aria-pressed', 'true'); dibujarPuntos(); }
    mapa.setView([p.lat, p.lng], Math.max(mapa.getZoom(), 10));
    marcas.get(p.id).openPopup();
    elegirPunto(p);
  }

  async function tabla(nombre, orden) {
    const filas = [];
    for (;;) { // Supabase entrega de a 1000
      const { data, error } = await sb.from(nombre).select('*').order(orden).range(filas.length, filas.length + 999);
      if (error) throw error;
      filas.push(...data);
      if (data.length < 1000) return filas;
    }
  }

  function usar(nuevos) {
    datos = nuevos;
    const repElegido = elegido?.rep && datos.representantes.find(r => r.id === elegido.rep.id);
    if (elegido?.rep) elegido = repElegido ? { rep: repElegido } : null;
    const puntoElegido = elegido?.punto && datos.puntos.find(p => p.id === elegido.punto.id);
    if (elegido?.punto) elegido = puntoElegido ? { punto: puntoElegido } : null;
    dibujarPuntos(); pintar(); mostrar();
  }

  let cargando = false;
  async function cargar() {
    if (cargando || !('entro' in document.documentElement.dataset)) return;
    cargando = true;
    try {
      const [representantes, provincias, puntos] = await Promise.all([
        tabla('cuba_representantes', 'orden'), tabla('cuba_provincias', 'iso'), tabla('cuba_puntos', 'nombre')]);
      const nuevos = { representantes, provincias, puntos };
      try { localStorage.setItem(COPIA, JSON.stringify(nuevos)); } catch (e) {}
      usar(nuevos);
      $('estado').textContent = '';
    } catch (e) {
      $('estado').textContent = datos.puntos.length ? 'Sin conexión con tus datos: se ve lo último que se cargó en este equipo.'
        : 'No se pudieron cargar los representantes y los puntos. Conectate a internet y volvé a abrir el mapa.';
    }
    cargando = false;
  }

  for (const id of ['v-verdes', 'v-rojos', 'v-otros']) $(id).onclick = e => {
    const b = e.currentTarget;
    b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
    dibujarPuntos();
  };
  $('v-calles').onclick = e => {
    const si = !mapa.hasLayer(calles);
    e.currentTarget.setAttribute('aria-pressed', si);
    if (si) calles.addTo(mapa); else calles.remove();
    $('estado').textContent = si && !navigator.onLine ? 'Las calles necesitan internet.' : '';
  };
  $('buscar').oninput = mostrar;
  mapa.on('zoomend', () => {
    $('mapa').classList.toggle('lejos', mapa.getZoom() < 6.5);
    $('mapa').classList.toggle('medio', mapa.getZoom() >= 6.5 && mapa.getZoom() < 8);
  });

  // Al cambiar el tema se repintan los límites. Al entrar aparece la pantalla: el mapa mide su lugar y carga.
  new MutationObserver(cambios => {
    pintar();
    if (cambios.some(c => c.attributeName === 'data-entro')) entrar();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-entro'] });
  addEventListener('online', cargar);
  new ResizeObserver(() => mapa.invalidateSize()).observe($('mapa'));

  function entrar() {
    if (!('entro' in document.documentElement.dataset)) return usar({ representantes: [], provincias: [], puntos: [] });
    mapa.invalidateSize();
    elegir(null);
    let copia; try { copia = JSON.parse(localStorage.getItem(COPIA)); } catch (e) {}
    if (copia) usar(copia);
    cargar();
  }

  mapa.setView([21.7, -79.5], 6);
  fetch('provincias.json').then(r => { if (!r.ok) throw 0; return r.json(); }).then(geo => {
    L.geoJSON(geo, { onEachFeature: (f, capa) => {
      const { iso, nombre, centro } = f.properties;
      zonas.set(iso, { capa, nombre });
      capa.on('click', () => elegir({ iso }));
      L.tooltip(centro, { permanent: true, direction: 'center', className: 'nombre', pane: 'nombres', content: nombre }).addTo(mapa);
    } }).addTo(mapa);
    entrar();
  }).catch(() => { $('estado').textContent = 'No se pudo cargar el mapa. Conectate a internet y volvé a abrirlo.'; });
})();
