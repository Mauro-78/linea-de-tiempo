// Mapa de Cuba: provincias con su representante y los puntos marcados.
// Los límites (provincias.json) son públicos. Los representantes y los puntos son privados:
// están en Supabase y acá solo queda la última copia del equipo.
(() => {
  const { crear, sb } = Portal;
  const $ = id => document.getElementById(id);
  const COPIA = 'portal_cuba'; // también se borra al cerrar sesión, en comun/ingreso.js
  // Los cambios que todavía no subieron: { 'pestaña/id del punto': color }. No se borran al cerrar sesión,
  // para no perderlos; no tienen datos personales y suben cuando el dueño vuelve a entrar.
  const CAMBIOS = 'portal_cuba_cambios';
  const AH = 'ah';
  const TIPOS = { ah: 'Salón de Asambleas', rep: 'Representante' };
  const llano = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const plural = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);

  const PESTANA = 'portal_cuba_pestana'; // la última que se usó en este equipo

  // Cada pestaña muestra los mismos puntos con sus propios colores (tabla cuba_estados, columna «capa»).
  // En «general» todos los salones van del mismo color.
  let capa = 'lca';
  try { capa = localStorage.getItem(PESTANA) === 'general' ? 'general' : 'lca'; } catch (e) {}
  const VACIO = { representantes: [], provincias: [], puntos: [], estados: [] };
  let datos = VACIO;
  const estadoDe = (p, c = capa) => datos.estados.find(e => e.capa === c && e.punto_id === p.id);
  const colorDe = (p, c = capa) => estadoDe(p, c)?.color;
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
  const filtroDe = p => p.tipo !== AH ? 'v-otros' : capa === 'general' ? 'v-ah' : colorDe(p) === 'rojo' ? 'v-rojos' : 'v-verdes';
  const visible = p => $(filtroDe(p)).getAttribute('aria-pressed') === 'true';
  const claseMarca = p => 'marca' + (p.tipo === AH ? ' ah' : '') + (colorDe(p) ? ' ' + colorDe(p) : '');
  // Verde: ya enviaron la evaluación del AH. Rojo: falta.
  const EVALUACION = { verde: 'Evaluación enviada', rojo: 'Falta la evaluación' };
  const queEs = p => [TIPOS[p.tipo], p.tipo === AH && EVALUACION[colorDe(p)], zonas.get(p.iso)?.nombre].filter(Boolean).join(' · ');

  function pintar() {
    const tinta = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim();
    const activas = !elegido ? null : elegido.punto ? [elegido.punto.iso] : elegido.iso ? [elegido.iso] : isosDe(elegido.rep);
    for (const [iso, z] of zonas) {
      const si = !activas || activas.includes(iso);
      z.capa.setStyle({ color: tinta, weight: activas && si ? 2.5 : 1, opacity: si ? .9 : .4,
        fillColor: color(repDe(iso)), fillOpacity: si ? .5 : .15 });
    }
  }

  const icono = p => L.divIcon({ className: 'punto', iconSize: [30, 30], html: `<i class="${claseMarca(p)}"></i>` });

  function dibujarPuntos() {
    capaPuntos.clearLayers();
    marcas.clear();
    for (const p of datos.puntos) {
      const ah = p.tipo === AH;
      const m = L.marker([p.lat, p.lng], { title: p.nombre, alt: p.nombre, zIndexOffset: ah ? 1000 : 0, icon: icono(p) });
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
    const rojos = ps.filter(p => p.tipo === AH && colorDe(p) === 'rojo').length;
    return `${ah} AH${ah && capa === 'lca' ? ` (${plural(ah - rojos, 'enviada', 'enviadas')}, ${plural(rojos, 'falta', 'faltan')})` : ''} · ${plural(ps.length - ah, 'otro punto', 'otros puntos')}`;
  };
  const listaProvincias = isos => crear('ul', {}, ...isos.map(iso =>
    item(muestra(repDe(iso)), zonas.get(iso).nombre, cuenta([iso]), () => elegir({ iso }))));
  const listaPuntos = ps => crear('ul', {}, ...ps.map(p =>
    item(marca(p), p.nombre, queEs(p), () => irAPunto(p))));

  // El botón que cambia la evaluación de un salón, y cómo quedó guardado el cambio.
  function evaluacion(p) {
    const enviada = colorDe(p) === 'verde';
    const caja = crear('div', { className: 'evaluacion' },
      crear('button', { type: 'button', className: enviada ? 'volver' : 'p-btn', textContent: enviada ? 'Volver a «falta la evaluación»' : 'Marcar evaluación enviada',
        onclick: () => cambiarColor(p, enviada ? 'rojo' : 'verde') }));
    if (p.id === ultimoCambio) caja.append(crear('p', { textContent: 'lca/' + p.id in cambios ? 'Guardado en este equipo. Falta subirlo.' : 'Guardado.' }));
    return caja;
  }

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
        ...(p.tipo === AH && capa === 'lca' && estadoDe(p) ? [evaluacion(p)] : []),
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

  let cambios = {}, ultimoCambio = null, ediciones = 0;
  try { cambios = JSON.parse(localStorage.getItem(CAMBIOS)) || {}; } catch (e) {}
  const guardarCambios = () => localStorage.setItem(CAMBIOS, JSON.stringify(cambios));
  const guardarCopia = () => { try { localStorage.setItem(COPIA, JSON.stringify(datos)); } catch (e) {} };
  const avisarCambios = () => {
    const n = Object.keys(cambios).length;
    $('sin-subir').textContent = n ? plural(n, 'cambio guardado en este equipo, sin subir.', 'cambios guardados en este equipo, sin subir.') + ' Se sube solo cuando haya conexión.' : '';
  };

  function cambiarColor(p, color) {
    const antes = { ...cambios };
    cambios['lca/' + p.id] = color;
    try { guardarCambios(); } catch (e) {
      cambios = antes;
      $('estado').textContent = 'No se pudo guardar el cambio en este equipo. Liberá espacio y probá de nuevo.';
      return;
    }
    estadoDe(p).color = color;
    ultimoCambio = p.id;
    ediciones++;
    guardarCopia();
    const m = marcas.get(p.id);
    m.setIcon(icono(p));
    m.getPopup().update();
    if (!visible(p)) $(filtroDe(p)).click();
    avisarCambios();
    mostrar();
    subir();
  }

  let subiendo = false;
  async function subir() {
    if (subiendo || !navigator.onLine || !('entro' in document.documentElement.dataset)) return;
    subiendo = true;
    try {
      for (let clave; (clave = Object.keys(cambios)[0]);) {
        const color = cambios[clave], [suCapa, id] = clave.split('/');
        const { data, error } = await sb.from('cuba_estados').update({ color }).eq('capa', suCapa).eq('punto_id', id).select('punto_id').abortSignal(AbortSignal.timeout(15000));
        if (error) throw error;
        if (!data.length) throw new Error('sin permiso, o el punto ya no existe');
        if (cambios[clave] === color) { delete cambios[clave]; guardarCambios(); } // si cambió mientras subía, va otra vuelta
      }
    } catch (e) { console.warn('Quedaron cambios sin subir', e); }
    subiendo = false;
    avisarCambios();
    if (elegido?.punto) mostrar();
  }

  async function tabla(nombre, ...orden) {
    const filas = [];
    for (;;) { // Supabase entrega de a 1000
      const { data, error } = await orden.reduce((q, o) => q.order(o), sb.from(nombre).select('*')).range(filas.length, filas.length + 999);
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

  let cargando = false, otraVez = false;
  async function cargar() {
    if (cargando) otraVez = true;
    if (cargando || !('entro' in document.documentElement.dataset)) return;
    cargando = true;
    try {
      await subir();
      const antes = ediciones;
      const [representantes, provincias, puntos, estados] = await Promise.all([
        tabla('cuba_representantes', 'orden'), tabla('cuba_provincias', 'iso'), tabla('cuba_puntos', 'nombre', 'id'), tabla('cuba_estados', 'capa', 'punto_id')]);
      // Lo que se tocó en este equipo mientras tanto, o todavía no subió, vale más que lo que llegó.
      for (const e of estados) {
        if (ediciones !== antes) e.color = colorDe({ id: e.punto_id }, e.capa) ?? e.color;
        e.color = cambios[e.capa + '/' + e.punto_id] ?? e.color;
      }
      const claves = new Set(estados.map(e => e.capa + '/' + e.punto_id));
      for (const clave of Object.keys(cambios)) if (!claves.has(clave)) delete cambios[clave];
      guardarCambios();
      usar({ representantes, provincias, puntos, estados });
      guardarCopia();
      avisarCambios();
      $('estado').textContent = '';
    } catch (e) {
      $('estado').textContent = datos.puntos.length ? 'Sin conexión con tus datos: se ve lo último que se cargó en este equipo.'
        : 'No se pudieron cargar los representantes y los puntos. Conectate a internet y volvé a abrir el mapa.';
    }
    cargando = false;
    if (otraVez) { otraVez = false; return cargar(); }
  }

  for (const id of ['v-ah', 'v-verdes', 'v-rojos', 'v-otros']) $(id).onclick = e => {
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
  function abrirPestana(cual) {
    capa = cual;
    try { localStorage.setItem(PESTANA, cual); } catch (e) {}
    for (const b of document.querySelectorAll('[data-capa]')) b.setAttribute('aria-selected', b.dataset.capa === cual);
    for (const e of document.querySelectorAll('[data-solo]')) e.hidden = e.dataset.solo !== cual;
    ultimoCambio = null;
    mapa.closePopup();
    dibujarPuntos();
    mostrar();
  }
  for (const b of document.querySelectorAll('[data-capa]')) b.onclick = () => abrirPestana(b.dataset.capa);

  $('excel').onclick = async e => {
    const b = e.currentTarget;
    b.disabled = true;
    $('estado').textContent = 'Armando el Excel…';
    try {
      if (navigator.onLine) await Promise.race([cargar(), new Promise(r => setTimeout(r, 10000))]); // con lo último; si la red no contesta, con lo del equipo
      if (!datos.puntos.length) throw new Error('sin datos');
      const hoy = new Date();
      const archivo = await excelDeEvaluaciones(datos, p => colorDe(p, 'lca'), iso => zonas.get(iso)?.nombre || '', hoy);
      const a = crear('a', { href: URL.createObjectURL(archivo), download: `Evaluaciones de AH ${hoy.toLocaleDateString('sv')}.xlsx` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      $('estado').textContent = 'Listo: el Excel quedó en Descargas.';
    } catch (err) {
      console.warn('Excel', err);
      $('estado').textContent = 'No se pudo armar el Excel. Conectate a internet, volvé a abrir el mapa y probá de nuevo.';
    }
    b.disabled = false;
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
  addEventListener('online', () => { subir(); cargar(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Object.keys(cambios).length) subir(); });
  new ResizeObserver(() => mapa.invalidateSize()).observe($('mapa'));

  // El portal vuelve a marcar la entrada cada vez que revisa la sesión: solo cuenta la primera.
  let adentro = false;
  function entrar() {
    const entro = 'entro' in document.documentElement.dataset;
    if (entro && adentro) return;
    adentro = entro;
    if (!entro) return usar(VACIO);
    mapa.invalidateSize();
    elegir(null);
    let copia; try { copia = JSON.parse(localStorage.getItem(COPIA)); } catch (e) {}
    if (copia) usar({ ...VACIO, ...copia });
    avisarCambios();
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
    adentro = false;
    abrirPestana(capa);
    entrar();
  }).catch(() => { $('estado').textContent = 'No se pudo cargar el mapa. Conectate a internet y volvé a abrirlo.'; });
})();
