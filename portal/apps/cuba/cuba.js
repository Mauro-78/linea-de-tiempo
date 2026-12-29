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
  const TIPOS = { ah: 'Salón de Asambleas', rep: 'Representante', hospedaje: 'Hospedaje', kh: 'Salón del Reino' };
  const llano = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const plural = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);

  const PESTANA = 'portal_cuba_pestana'; // la última que se usó en este equipo

  // «general», «lca» y «planos» muestran los mismos puntos con sus propios colores (tabla cuba_estados, columna «capa»).
  // En «general» todos los salones van del mismo color. «hospedajes» y «kh» (los Salones del Reino) tienen sus propios puntos.
  let capa = 'lca';
  try { const p = localStorage.getItem(PESTANA); if (['general', 'planos', 'hospedajes', 'kh'].includes(p)) capa = p; } catch (e) {}
  // El Explorador Tobares (programa de la PC) deja los PDF copiados y abre «#cargar=ah&n=3» o «#cargar=kh&n=1»: acá se pegan.
  let pedido = /^#cargar=(ah|kh)(?:&n=(\d{1,4}))?$/.exec(location.hash);
  if (pedido) capa = pedido[1] === 'kh' ? 'kh' : 'general';
  const VACIO = { representantes: [], provincias: [], puntos: [], estados: [], hospedajes: [], diapositivas: [], kh: [], ah: [] };
  let datos = VACIO;
  let viviendas = []; // los hospedajes, con la misma forma que los demás puntos
  let salones = [];   // los Salones del Reino, igual
  let deAH = new Map(); // id del AH → sus inspecciones (tabla cuba_ah) y su capacitador; su ficha no cambia
  const PROPIOS = {
    hospedajes: { puntos: () => viviendas, contar: n => plural(n, 'hospedaje', 'hospedajes'), varios: 'hospedajes', buscar: 'Buscar un hospedaje o provincia', sinProvincia: 'Sin provincia: revisala en Hospedajes' },
    kh: { puntos: () => salones, contar: n => n + ' KH', varios: 'KH', buscar: 'Buscar un KH, dirección o provincia', sinProvincia: 'Sin provincia: corregí sus coordenadas' }
  };
  const propios = () => PROPIOS[capa]; // undefined en las pestañas de los AH
  const esPropio = p => p.tipo === 'hospedaje' || p.tipo === 'kh';
  const puntos = () => propios()?.puntos() || datos.puntos;
  const estadoDe = (p, c = capa) => datos.estados.find(e => e.capa === c && e.punto_id === p.id);
  const colorDe = (p, c = capa) => estadoDe(p, c)?.color;
  let elegido = null; // lo que se resalta en el mapa: { iso }, { rep }, { punto } o { cap }
  // Lo que está desplegado en la lista: un representante, sus provincias y un punto. Si se ve por capacitador, uno de ellos (cap).
  const abierto = { rep: undefined, isos: new Set(), punto: null, cap: undefined };
  const verCapacitadores = new Set(); // las pestañas que se están viendo por capacitador: «kh» y «general» se eligen por separado
  const conCapacitadores = c => c === 'kh' || c === 'general';
  const porCapacitador = () => verCapacitadores.has(capa);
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

  const NOMBRES = 'portal_cuba_nombres'; // «no» si en este equipo se apagaron los nombres
  const nombres = nombresConFlecha(mapa, {
    tierra: () => [...zonas.values()].flatMap(z => z.capa.getLatLngs()),
    alTocar: p => { mapa.closePopup(); marcas.get(p.id).openPopup(); elegirPunto(p); }
  });

  const repDe = iso => {
    const p = datos.provincias.find(p => p.iso === iso);
    return datos.representantes.find(r => r.id === p?.representante_id);
  };
  // Las provincias sin asignar van juntas, como si fueran de un representante más (id null).
  const libres = () => [...zonas.keys()].filter(iso => !repDe(iso));
  const SIN_REP = { id: null, nombre: 'Sin representante' };
  const isosDe = rep => rep.id === null ? libres() : datos.provincias.filter(p => p.representante_id === rep.id && zonas.has(p.iso)).map(p => p.iso);
  // Según su número, así cada uno conserva su color cuando se suma o se quita otro. Sin número, gris.
  const colorDeFR = id => getComputedStyle(document.documentElement).getPropertyValue('--r' + (id ? (id - 1) % 8 + 1 : 0)).trim();
  const color = rep => colorDeFR(rep?.id);
  const puntosDe = iso => puntos().filter(p => p.iso === iso);
  const filtroDe = p => p.tipo === 'hospedaje' ? 'v-hospedajes' : p.tipo === 'kh' ? 'v-kh' : p.tipo !== AH ? 'v-otros' : capa === 'general' ? 'v-ah' : colorDe(p) === 'rojo' ? 'v-rojos' : 'v-verdes';
  // Con un capacitador abierto, en el mapa quedan solo sus salones.
  const visible = p => $(filtroDe(p)).getAttribute('aria-pressed') === 'true' && (!porCapacitador() || abierto.cap === undefined || capDe(p) === abierto.cap);
  const claseMarca = p => 'marca' + (p.tipo === AH ? ' ah' : p.tipo === 'hospedaje' ? ' casa' : p.tipo === 'kh' ? ' kh' : '') + (colorDe(p) ? ' ' + colorDe(p) : '');
  // Lo que quiere decir cada color de un AH en las pestañas que los usan, y cómo se cambia.
  const COLORES = {
    lca: { verde: 'Evaluación enviada', rojo: 'Falta la evaluación', filtros: ['AH: evaluación enviada', 'AH: falta la evaluación'],
      cuenta: n => plural(n, 'enviada', 'enviadas'), marcar: 'Marcar evaluación enviada', volver: 'Volver a «falta la evaluación»' },
    planos: { verde: 'Tiene plano', rojo: 'Falta el plano', filtros: ['AH: tiene plano', 'AH: falta el plano'],
      cuenta: n => n + ' con plano', marcar: 'Marcar que ya tiene plano', volver: 'Volver a «falta el plano»' }
  };
  const dice = p => p.tipo === AH && COLORES[capa]?.[colorDe(p)];
  const queEs = p => [TIPOS[p.tipo], dice(p), p.ocupacion, zonas.get(p.iso)?.nombre].filter(Boolean).join(' · ');

  // El capacitador de un salón: su nombre, y la forma en que se comparan los nombres. undefined si no es un salón.
  const conInspecciones = p => p.tipo === AH || deAH.has(p.id);
  const capacitadorDe = p => p.tipo === 'kh' ? p.capacitador : conInspecciones(p) ? deAH.get(p.id)?.capacitador || '' : undefined;
  const capDe = p => { const c = capacitadorDe(p); return c === undefined ? c : palabras(c).join(' '); };

  // Pasa un hospedaje de la tabla hospedajes_fichas (la llena la app Hospedajes) a la forma de los demás puntos.
  function aPunto({ numero, datos: d, presentacion }) {
    const [lat, lng] = Hospedaje.coordenadas(d.coordenadas) || [];
    const iso = [...zonas].find(([, z]) => llano(z.nombre) === llano((d.provincia || '').trim()))?.[0];
    const renglones = [['Estado', d.estadoOcup], ['Ocupantes', d.ocupantes], ['Asignación', d.asignacion], ['Capacitadores', d.capacitadores], ['Circuito', d.circuito],
      ['Congregación', d.congregacion], ['Provincia y zona', [d.provincia, d.zona].filter(Boolean).join(' · ')], ['Dirección', d.direccion], ['Coordenadas', d.coordenadas],
      ['Superficie', d.m2], ['Ambientes', d.ambientes], ['Estado general', d.estadoGeneral && d.estadoGeneral + ' de 4'], ['Distribución', d.distribucion],
      ['Observaciones', d.observaciones], ['Equipos y muebles', (d.equipos || '').split('\n').filter(Boolean).join(', ')]];
    return { id: 'hospedaje/' + numero, numero, tipo: 'hospedaje', nombre: [numero, d.circuito].filter(Boolean).join(' · '), lat, lng, iso, presentacion,
      zona: d.zona, ocupacion: d.estadoOcup, nombres: [d.zona, d.direccion, d.congregacion].filter(Boolean),
      detalle: renglones.filter(([, v]) => v).map(([r, v]) => r + ': ' + String(v).replace(/\s+/g, ' ')).join('\n') };
  }

  const provinciaDe = d => Hospedaje.provinciaDe(d, zonas); // la de un Salón del Reino
  function aSalon({ lr, datos }) {
    const a = KH.actual(datos), d = { ...a, capacitador: KH.capacitador(a) };
    const [lat, lng] = Hospedaje.coordenadas(d.coordenadas) || [];
    return { id: 'kh/' + lr, lr, datos, inspecciones: KH.inspecciones(datos).length, capacitador: d.capacitador.trim(), tipo: 'kh', nombre: ['LR' + lr, d.nombre].filter(Boolean).join(' · '), lat, lng, iso: provinciaDe(d), zona: d.direccion, nombres: [d.direccion, d.whq].filter(Boolean),
      detalle: KH.CAMPOS.filter(([c]) => c !== 'nombre' && d[c]).map(([c, r]) => d[c].includes('\n') ? r + ':\n' + d[c].split('\n').map(l => '• ' + l).join('\n') : r + ': ' + d[c]).join('\n') };
  }
  const deUnAH = ({ punto_id, datos }) => [punto_id, { datos, actual: KH.actual(datos), inspecciones: KH.tiene(datos) ? KH.inspecciones(datos).length : 0, capacitador: KH.capacitador(KH.actual(datos)).trim() }];
  // En qué no coincide la última inspección de un AH con su ficha o con su punto del mapa. Manda la ficha: acá solo se avisa.
  function diferencias(p) {
    const d = deAH.get(p.id)?.actual, ficha = Ficha.leer(p.detalle || ''), lugar = d && Hospedaje.coordenadas(d.coordenadas), lejos = lugar && KH.km(lugar, [p.lat, p.lng]);
    if (!d) return [];
    return [...[['Asistencia promedio', 'asistencia', 'asistencia promedio'], ['Asientos', 'capacidad', 'capacidad']].flatMap(([rotulo, campo, enPDF]) => {
      const valor = ficha.find(f => f.rotulo === rotulo)?.valor;
      return valor && d[campo] && valor.trim() !== d[campo] ? [`${rotulo}: la ficha dice ${valor} y la inspección, ${d[campo]}${enPDF === rotulo.toLowerCase() ? '' : ` de ${enPDF}`}.`] : [];
    }), ...(lejos > .5 ? [`Ubicación: las coordenadas de la inspección quedan a ${lejos.toFixed(1).replace('.', ',')} km del punto del mapa.`] : [])];
  }

  // Con las zonas apagadas queda solo el borde de las provincias, que se siguen pudiendo tocar.
  function pintar() {
    const conZonas = $('v-zonas').getAttribute('aria-pressed') === 'true';
    $('mapa').classList.toggle('sin-zonas', !conZonas);
    const tinta = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim();
    const activas = !elegido ? null : elegido.cap !== undefined ? salonesDe(elegido.cap).map(p => p.iso) : elegido.punto ? [elegido.punto.iso] : elegido.iso ? [elegido.iso] : isosDe(elegido.rep);
    for (const [iso, z] of zonas) {
      const si = !activas || activas.includes(iso);
      z.capa.setStyle({ color: tinta, weight: activas && si ? 2.5 : 1, opacity: si ? .9 : .4,
        fillColor: color(repDe(iso)), fillOpacity: !conZonas ? 0 : si ? .5 : .15 });
    }
  }

  const icono = p => L.divIcon({ className: 'punto', iconSize: [30, 30], html: `<i class="${claseMarca(p)}"></i>` });

  function dibujarPuntos() {
    capaPuntos.clearLayers();
    marcas.clear();
    for (const p of puntos()) {
      if (p.lat === undefined) continue; // un hospedaje con las coordenadas mal escritas
      const ah = p.tipo === AH;
      const m = L.marker([p.lat, p.lng], { title: p.nombre, alt: p.nombre, zIndexOffset: ah ? 1000 : 0, icon: icono(p) });
      m.bindPopup(() => crear('div', {}, crear('b', { textContent: p.nombre }),
        queEs(p)));
      m.on('click', () => elegirPunto(p));
      marcas.set(p.id, m);
      if (visible(p)) capaPuntos.addLayer(m);
    }
    mostrarNombres();
  }
  const mostrarNombres = () => nombres.mostrar(propios() ? [] : puntos().filter(p => p.lat !== undefined && visible(p)));

  // Muestra u oculta los puntos sin volver a armarlos, para no cerrar el cartel que esté abierto.
  function filtrar() {
    for (const p of puntos()) if (marcas.has(p.id)) capaPuntos[visible(p) ? 'addLayer' : 'removeLayer'](marcas.get(p.id));
    mostrarNombres();
  }

  // clave: identifica el botón, para no perder el lugar cuando la lista se vuelve a armar.
  // Si se despliega, contenido es lo que va debajo cuando está abierto, y si no, null.
  function item(clave, icono, texto, chico, alTocar, contenido) {
    const b = crear('button', { type: 'button', className: 'item', onclick: alTocar },
      icono, crear('span', {}, texto, chico ? crear('small', { textContent: chico }) : ''));
    b.dataset.clave = clave;
    if (contenido !== undefined) b.setAttribute('aria-expanded', !!contenido);
    return crear('li', {}, b, contenido || '');
  }
  const muestra = rep => { const c = crear('i', { className: 'color' }); c.style.background = color(rep); return c; };
  const marca = p => crear('i', { className: claseMarca(p) });
  const cuenta = isos => {
    const ps = puntos().filter(p => isos.includes(p.iso));
    if (propios()) {
      const rep = repDe(isos[0]), hay = puntos().some(p => p.iso && repDe(p.iso) === rep); // si ese representante ya pasó datos
      const libres = ps.filter(p => /desocup/i.test(p.ocupacion || '')).length;
      return ps.length ? propios().contar(ps.length) + (libres ? ` (${plural(libres, 'desocupado', 'desocupados')})` : '') : hay ? 'Sin ' + propios().varios : 'Todavía sin datos';
    }
    const ah = ps.filter(p => p.tipo === AH).length;
    const deColor = c => ps.filter(p => p.tipo === AH && colorDe(p) === c).length, rojos = deColor('rojo');
    return `${ah} AH${ah && COLORES[capa] ? ` (${COLORES[capa].cuenta(deColor('verde'))}, ${plural(rojos, 'falta', 'faltan')})` : ''} · ${plural(ps.length - ah, 'otro punto', 'otros puntos')}`;
  };
  // El botón que cambia el color de un salón (si envió la evaluación o si tiene plano), y cómo quedó guardado el cambio.
  function evaluacion(p) {
    const verde = colorDe(p) === 'verde', { marcar, volver } = COLORES[capa];
    const caja = crear('div', { className: 'evaluacion' },
      crear('button', { type: 'button', className: verde ? 'volver' : 'p-btn', textContent: verde ? volver : marcar,
        onclick: () => cambiarColor(p, verde ? 'rojo' : 'verde') }));
    caja.firstChild.dataset.clave = 'evaluacion/' + p.id;
    if (p.id === ultimoCambio) caja.append(crear('p', { textContent: capa + '/' + p.id in cambios ? 'Guardado en este equipo. Falta subirlo.' : 'Guardado.' }));
    return caja;
  }

  // Todos los nombres con los que se conoce un punto: el del mapa, los de otros_nombres (separados por
  // renglón) y los de su ficha: lugar, finca, reparto, dirección, edificios y congregaciones.
  // Las notas quedan afuera, porque traen nombres de personas.
  function nombresDe(p) {
    if (p.nombres) return [p.nombre, ...p.nombres];
    const lineas = (p.detalle || '').split('\n'), fin = lineas.findIndex(l => l.startsWith('Uso principal:'));
    const lugar = fin < 0 ? (p.tipo === AH ? [] : lineas) : lineas.slice(0, fin);
    const demas = lineas.slice(Math.max(fin, 0)).filter(l => /^(Edificio|Auditorio): /.test(l));
    const congregaciones = lineas.filter(l => /^\P{Ll}+ - .+ \([A-Z]+\)$/u.test(l)).map(l => 'Congregación ' + l.replace(/ \([A-Z]+\)$/, ''));
    return [p.nombre, ...(p.otros_nombres || '').split('\n'), ...[...lugar, ...demas].map(l => l.replace(/^(Lugar|Edificio|Auditorio): /, '')), ...congregaciones].filter(Boolean);
  }

  const palabras = t => llano(t).split(/[^a-z0-9]+/).filter(Boolean);

  // Busca todas las palabras, en cualquier orden y aunque estén en nombres distintos del mismo punto.
  // Vale el comienzo de cada palabra; los números, en cualquier parte, para encontrar un código sin «CUB».
  // Devuelve por dónde lo encontró si no fue por el nombre del mapa, y null si no coincide.
  function coincide(p, buscadas) {
    const nombres = nombresDe(p), tiene = (t, b) => palabras(t).some(w => /^\d+$/.test(b) ? w.includes(b) : w.startsWith(b));
    if (!buscadas.every(b => tiene(nombres.join(' '), b))) return null;
    if (buscadas.every(b => tiene(p.nombre, b))) return { por: '' };
    return { por: nombres.slice(1).find(n => buscadas.every(b => tiene(n, b))) || nombres.slice(1).find(n => buscadas.some(b => !tiene(p.nombre, b) && tiene(n, b))) };
  }

  // Los otros nombres que agregan algo a lo que ya dice el del mapa.
  const otrosNombres = p => (p.otros_nombres || '').split('\n').filter(n => palabras(n).some(b => !palabras(p.nombre).includes(b)));

  // El botón que abre las diapositivas de un hospedaje.
  function presentacion(p) {
    if (!p.presentacion) return crear('p', { textContent: 'Todavía no tiene presentación. Se guarda al descargar o abrir su PPT en Hospedajes.' });
    const b = crear('button', { type: 'button', className: 'p-btn', textContent: 'Ver la presentación', onclick: () => verPresentacion(p, Hospedaje.rutas(p.numero).map(ruta => ({ espacio: 'hospedajes', ruta, version: p.presentacion }))) });
    b.dataset.clave = 'presentacion/' + p.id;
    return crear('div', { className: 'evaluacion' }, b);
  }

  // La diapositiva de un salón en el ppt «Condición de AH» (tabla cuba_diapositivas, la llena esa app). Se busca por el
  // código, el del mapa y los de sus otros nombres: si el salón figura con dos códigos, puede tener dos.
  function diapositiva(p) {
    const codigos = [p.nombre, p.otros_nombres].join(' ').match(/\b[A-Z]{3}\d{4}\b/g) || [];
    const suyas = datos.diapositivas.filter(d => codigos.includes(d.codigo));
    if (!suyas.length) return p.tipo === AH ? crear('p', { textContent: 'Todavía no tiene diapositiva. Se guarda al abrir el ppt en Condición de AH.' }) : '';
    const b = crear('button', { type: 'button', className: 'volver', textContent: suyas.length > 1 ? `Ver sus ${suyas.length} diapositivas` : 'Ver la diapositiva',
      onclick: () => verPresentacion(p, suyas.map(d => ({ espacio: 'cuba-diapositivas', ruta: d.codigo, version: d.actualizado }))) });
    b.dataset.clave = 'diapositiva/' + p.id;
    return crear('div', { className: 'evaluacion' }, b);
  }

  // Las que ya se vieron quedan en el equipo, para verlas sin internet. Se borran al cerrar sesión, en comun/ingreso.js.
  async function imagenDe({ espacio, ruta, version }) {
    const base = new URL('presentacion/' + espacio + '/' + ruta, location.href).href, clave = base + '?' + encodeURIComponent(version);
    const guardadas = await window.caches?.open('cuba-presentaciones').catch(() => null);
    const vista = await guardadas?.match(clave);
    if (vista) return vista.blob();
    const { data, error } = await sb.storage.from(espacio).download(ruta);
    if (error) throw error;
    try {
      await guardadas?.delete(base, { ignoreSearch: true });
      await guardadas?.put(clave, new Response(data, { headers: { 'content-type': data.type } }));
    } catch (e) { console.warn('No quedó guardada para ver sin internet', e); }
    return data;
  }
  let abierta = 0; // para no mezclar imágenes si se cierra una y se abre otra enseguida
  async function verPresentacion(p, imagenes) {
    const d = $('presentacion'), lugar = $('diapositivas'), esta = ++abierta;
    $('presentacion-titulo').textContent = p.nombre;
    lugar.replaceChildren(crear('p', { textContent: 'Abriendo…' }));
    d.showModal();
    try {
      const blobs = await Promise.all(imagenes.map(imagenDe));
      if (esta !== abierta || !d.open) return;
      lugar.replaceChildren(...blobs.map((b, i) => {
        const img = crear('img', { src: URL.createObjectURL(b), alt: `Diapositiva ${i + 1} de ${p.nombre}` });
        const boton = crear('button', { type: 'button', title: 'Tocá para agrandar o achicar', onclick: () => boton.classList.toggle('grande') }, img);
        return crear('div', {}, boton);
      }));
      lugar.scrollTop = 0;
    } catch (e) {
      console.warn('Presentación', e);
      if (esta === abierta) lugar.replaceChildren(crear('p', { textContent: navigator.onLine ? 'No se pudo abrir. Probá de nuevo en un momento.' : 'Todavía no se vio en este equipo. Conectate a internet para abrirla.' }));
    }
  }
  $('presentacion').onclose = () => { for (const i of $('diapositivas').querySelectorAll('img')) URL.revokeObjectURL(i.src); $('diapositivas').replaceChildren(); };
  $('presentacion-cerrar').onclick = () => $('presentacion').close();

  // Las notas de un representante, una provincia o un punto (app Notas), y el botón para escribir otra.
  function notasDe(c, nombre) {
    const suyas = Notas.todas().filter(n => !n.borrada && !n.archivada && n.lugares.some(l => l.c === c)).sort((a, b) => b.fijada - a.fijada || b.modificada.localeCompare(a.modificada));
    const boton = (clave, props, ...hijos) => { const b = crear('button', { type: 'button', ...props }, ...hijos); b.dataset.clave = 'nota/' + c + '/' + clave; return b; };
    return crear('div', { className: 'notas-de' }, ...(suyas.length ? [crear('b', { textContent: `Notas (${suyas.length})` })] : []),
      ...suyas.slice(0, 4).map(n => boton(n.id, { className: 'n-item', onclick: () => Nota.abrir(n.id) }, Nota.tituloDe(n), crear('small', { textContent: Nota.fecha(n.modificada) }))),
      boton('nueva', { className: 'volver', textContent: 'Escribir una nota', onclick: () => Nota.abrir(null, { lugares: [{ c, n: nombre }] }) }),
      ...(suyas.length > 4 ? [crear('a', { href: '../notas/#lugar=' + encodeURIComponent(c), textContent: `Ver las ${suyas.length}` })] : []));
  }
  // Solo si cambió algo de lo que se ve: volver a armar la lista mientras se toca un botón puede perder el toque.
  let notasEran = '';
  Notas.alCambiar(() => {
    const son = JSON.stringify(Notas.todas().map(n => [n.id, n.modificada, n.fijada, n.archivada, n.borrada]));
    if (son === notasEran) return;
    notasEran = son;
    if (abierto.rep !== undefined || abierto.punto !== null) mostrar();
  });

  // El botón para corregir los datos de un salón, y cómo quedó guardado el cambio.
  const esSalon = p => p.tipo === AH || /^Uso principal: /m.test(p.detalle || '');
  function editar(p) {
    const caja = crear('div', { className: 'evaluacion' }, crear('button', { type: 'button', className: 'volver', textContent: 'Editar datos', onclick: () => p.tipo === 'kh' ? editarKH(p) : editarFicha(p) }));
    caja.firstChild.dataset.clave = 'editar/' + p.id;
    const n = p.tipo === 'kh' ? p.inspecciones : deAH.get(p.id)?.inspecciones;
    if (p.tipo === 'kh' || esSalon(p)) {
      const ver = crear('button', { type: 'button', className: 'p-btn', textContent: 'Ver', onclick: () => p.tipo === 'kh' ? verKH(p) : verAH(p) });
      ver.dataset.clave = 'ver/' + p.id;
      caja.prepend(ver);
      if (n > 1) caja.append(crear('p', { textContent: `Tiene ${n} inspecciones. Acá está la última; las otras, en «Ver».` }));
    }
    if (p.id === ultimaFicha) caja.append(crear('p', { textContent: (p.tipo === 'kh' ? p.lr in COLAS.kh.van : p.id in cambiosFichas || p.id in COLAS.ah.van) ? 'Datos guardados en este equipo. Falta subirlos.' : 'Datos guardados.' }));
    return caja;
  }

  const ficha = p => crear('div', { className: 'ficha' },
    ...(p.tipo === 'hospedaje' ? [presentacion(p)] : []),
    ...(p.lat === undefined ? [crear('p', { textContent: 'No se puede marcar en el mapa: ' + (p.tipo === 'kh' ? 'tocá «Editar datos» y corregí sus coordenadas.' : 'revisá sus coordenadas en Hospedajes.') })] : []),
    ...(p.tipo === AH && COLORES[capa] && estadoDe(p) ? [evaluacion(p)] : []),
    ...(COLORES[capa] ? [diapositiva(p)] : []),
    ...(p.tipo === 'kh' || (p.tipo !== 'hospedaje' && esSalon(p)) ? [editar(p)] : []),
    ...(p.tipo === 'rep' ? [] : [notasDe(esPropio(p) ? p.id : 'punto/' + p.id, p.nombre)]),
    ...(p.tipo === AH && capa !== 'planos' && estadoDe(p, 'planos') ? [crear('p', { className: 'dato' }, crear('b', { textContent: 'Plano: ' }), COLORES.planos[colorDe(p, 'planos')])] : []),
    ...otrosNombres(p).map(n => crear('p', { className: 'dato' }, crear('b', { textContent: 'También figura como: ' }), n)),
    ...(p.detalle || (otrosNombres(p).length ? '' : 'No tiene más datos.')).split('\n').filter(Boolean).map(l => {
      const [, rotulo, valor] = l.match(/^([^:]{3,40}): (.+)$/) || [];
      return crear('p', { className: 'dato' }, ...(rotulo ? [crear('b', { textContent: rotulo + ': ' }), valor] : [l]));
    }), ...inspeccionDe(p));

  // Lo principal de la última inspección de un AH, debajo de su ficha. El resto se lee en «Ver».
  function inspeccionDe(p) {
    const suya = deAH.get(p.id), d = suya?.actual, puntos = (d?.seguimiento || '').split('\n').filter(Boolean).length;
    if (!suya) return [];
    const renglones = [['Capacitador', suya.capacitador], ...(suya.inspecciones ? [['Inspección DC-96', d.fecha || 'sin fecha'], ['Evaluado por', d.evaluado], ['Capacidad', d.capacidad], ['Asistencia en la inspección', d.asistencia], ['Congregaciones que lo usan', d.congregaciones],
      ['Puntos para seguimiento', puntos && String(puntos)]] : [])].filter(([, v]) => v);
    return [...renglones.map(([r, v]) => crear('p', { className: 'dato' }, crear('b', { textContent: r + ': ' }), v)), ...(suya.inspecciones ? [crear('p', { textContent: 'La inspección completa está en «Ver».' })] : [])];
  }

  const itemPunto = p => item('punto/' + p.id, marca(p), p.nombre, esPropio(p) ? [p.zona, p.ocupacion].filter(Boolean).join(' · ') : dice(p) || TIPOS[p.tipo],
    () => tocarPunto(p), abierto.punto === p.id ? ficha(p) : null);

  function itemProvincia(iso) {
    const ps = puntosDe(iso), otros = ps.filter(p => p.tipo !== AH && !esPropio(p)), ah = ps.filter(p => !otros.includes(p));
    return item('provincia/' + iso, muestra(repDe(iso)), zonas.get(iso).nombre, cuenta([iso]), () => tocarProvincia(iso),
      abierto.isos.has(iso) ? crear('ul', {}, crear('li', {}, notasDe('provincia/' + iso, zonas.get(iso).nombre)), ...ah.map(itemPunto),
        ...(otros.length ? [crear('li', { className: 'rotulo', textContent: 'Otros puntos' }), ...otros.map(itemPunto)] : []),
        ...(ps.length ? [] : [crear('li', { className: 'rotulo', textContent: propios() ? cuenta([iso]) + '.' : 'No tiene puntos.' })])) : null);
  }

  function itemRepresentante(rep) {
    const isos = isosDe(rep), si = abierto.rep === rep.id;
    let contenido = null;
    if (si) {
      const todas = isos.every(iso => abierto.isos.has(iso)), suyos = puntos().filter(p => (p.tipo === AH || esPropio(p)) && isos.includes(p.iso)).length;
      const boton = crear('button', { type: 'button', className: 'volver', onclick: () => tocarTodos(rep, !todas),
        textContent: todas ? 'Cerrar sus provincias' : `Ver todos sus ${propios()?.varios || 'AH'} (${suyos})` });
      boton.hidden = !suyos && !todas;
      boton.dataset.clave = 'todos/' + rep.id;
      contenido = crear('ul', {}, crear('li', { className: 'todos' }, boton, crear('p', { textContent: cuenta(isos) }), ...(rep.id === null ? [] : [notasDe('fr/' + rep.id, rep.nombre)])), ...isos.map(itemProvincia));
    }
    return item('rep/' + rep.id, muestra(rep), rep.nombre, si ? '' : isos.map(i => zonas.get(i).nombre).join(', ') || 'Sin provincias',
      () => elegir(si ? null : { rep }), contenido);
  }

  /* ---------- los KH o los AH por capacitador (KH.capacitador) ---------- */
  // Se juntan los que están escritos igual, sin contar mayúsculas, acentos ni puntos (capDe). Nunca los parecidos: pueden ser dos personas.
  const salonesDe = cap => puntos().filter(p => capDe(p) === cap);
  const sigla = () => capa === 'kh' ? 'KH' : 'AH';
  function capacitadores() {
    return [...new Set(puntos().map(capDe).filter(cap => cap !== undefined))].map(cap => {
      const suyos = salonesDe(cap), escritos = suyos.map(capacitadorDe), veces = t => escritos.filter(e => e === t).length;
      return { cap, suyos, nombre: cap ? escritos.reduce((a, b) => veces(b) > veces(a) ? b : a) : 'Sin capacitador' };
    }).sort((a, b) => !a.cap - !b.cap || a.nombre.localeCompare(b.nombre, 'es'));
  }
  const enPocas = provincias => provincias.length > 5 ? [provincias.length + ' provincias'] : provincias;
  const itemCapacitador = ({ cap, suyos, nombre }) => item('cap/' + cap, crear('i', { className: 'persona' }), nombre,
    [suyos.length + ' ' + sigla(), ...enPocas([...new Set(suyos.map(p => zonas.get(p.iso)?.nombre).filter(Boolean))])].join(' · '),
    () => abrirCapacitador(abierto.cap === cap ? undefined : cap), abierto.cap === cap ? crear('ul', {}, ...suyos.map(itemPunto)) : null);
  function abrirCapacitador(cap) {
    if (cap === undefined) return elegir(null);
    elegido = { cap };
    abierto.cap = cap;
    abierto.punto = null;
    mapa.closePopup();
    filtrar();
    pintar();
    mostrar();
    const lugares = salonesDe(cap).filter(p => p.lat !== undefined).map(p => [p.lat, p.lng]);
    if (lugares.length) mapa.fitBounds(lugares, { padding: [40, 40], maxZoom: 11 });
  }
  function cambiarCapacitadores() {
    const tipo = capa === 'kh' ? 'kh' : 'ah';
    Capacitadores.abrir(sigla(), puntos().filter(p => capDe(p) !== undefined).map(p => ({ id: p.lr ?? p.id, titulo: p.nombre, donde: [p.zona, zonas.get(p.iso)?.nombre].filter(Boolean).join(' · '), grupo: capDe(p) })), capacitadores(), c => {
      if (!cambiarSalones(tipo, c)) return false;
      elegir(null);
      return true;
    });
  }
  const marcarVerPor = () => { for (const b of $('ver-por').children) b.setAttribute('aria-pressed', (b.dataset.por === 'capacitador') === porCapacitador()); };
  function verPor(si) {
    if (si === porCapacitador()) return;
    verCapacitadores[si ? 'add' : 'delete'](capa);
    marcarVerPor();
    elegir(null);
  }
  for (const b of $('ver-por').children) b.onclick = () => verPor(b.dataset.por === 'capacitador');

  const botonDe = clave => [...$('detalle').querySelectorAll('[data-clave]')].find(b => b.dataset.clave === clave);

  // Arma la lista. Lo que se acaba de tocar queda en el mismo lugar de la pantalla.
  function mostrar() {
    const buscadas = palabras($('buscar').value);
    const d = $('detalle'), tocado = d.contains(document.activeElement) ? document.activeElement : null;
    const clave = tocado?.dataset.clave, antes = tocado?.getBoundingClientRect().top;
    $('panel').classList.toggle('buscando', !!buscadas.length);
    if (buscadas.length) {
      const isos = [...zonas.keys()].filter(iso => buscadas.every(b => llano(zonas.get(iso).nombre).includes(b)));
      const ps = puntos().map(p => ({ p, ...coincide(p, buscadas) })).filter(r => r.por !== undefined)
        .sort((a, b) => (b.p.tipo === AH) - (a.p.tipo === AH) || !!a.por - !!b.por); // primero los AH, y los que coinciden por su nombre
      d.replaceChildren(crear('p', { textContent: isos.length + ps.length ? plural(isos.length + ps.length, 'resultado', 'resultados') : 'No hay nada con ese nombre.' }),
        crear('ul', {}, ...isos.map(iso => item('provincia/' + iso, muestra(repDe(iso)), zonas.get(iso).nombre, cuenta([iso]), () => elegir({ iso }, true))),
          ...ps.map(({ p, por }) => item('punto/' + p.id, marca(p), p.nombre, (por ? `«${por}» · ` : '') + queEs(p), () => irAPunto(p)))));
      return;
    }
    const caps = porCapacitador() && capacitadores();
    const grupos = [...datos.representantes, ...(libres().length ? [SIN_REP] : [])];
    const sueltos = puntos().filter(p => !p.iso);
    const inicio = crear('button', { type: 'button', className: 'volver', textContent: 'Ver toda Cuba', onclick: () => elegir(null) });
    inicio.hidden = !elegido && abierto.rep === undefined && abierto.cap === undefined;
    const cambiar = crear('button', { type: 'button', className: 'volver', textContent: 'Cambiar', onclick: caps ? cambiarCapacitadores : cambiarFR });
    cambiar.setAttribute('aria-label', caps ? 'Cambiar los capacitadores y sus salones' : 'Cambiar los representantes y sus provincias');
    cambiar.dataset.clave = 'cambiar';
    cambiar.hidden = caps ? !caps.length : !datos.provincias.length;
    if (caps) d.replaceChildren(crear('div', { className: 'titulo' }, crear('h2', { textContent: 'Capacitadores' }), cambiar, inicio),
      caps.length ? crear('ul', { className: 'arbol' }, ...caps.map(itemCapacitador)) : crear('p', { textContent: `Todavía no hay ${sigla()} cargados.` }));
    else d.replaceChildren(crear('div', { className: 'titulo' }, crear('h2', { textContent: 'Representantes' }), cambiar, inicio),
      crear('ul', { className: 'arbol' }, ...grupos.map(itemRepresentante),
        ...(sueltos.length ? [crear('li', { className: 'rotulo', textContent: propios()?.sinProvincia || 'Sin provincia' }), ...sueltos.map(itemPunto)] : [])));
    const ahora = clave && botonDe(clave);
    if (ahora) {
      $('panel').scrollTop += ahora.getBoundingClientRect().top - antes;
      ahora.focus({ preventScroll: true });
    }
  }

  // Lleva la lista hasta lo que se tocó en el mapa o en la búsqueda.
  function llevarA(clave) {
    const b = botonDe(clave), panel = $('panel');
    if (b) panel.scrollTop += b.getBoundingClientRect().top - panel.getBoundingClientRect().top - 8;
  }

  function desplegar(rep, iso, punto = null) {
    if (abierto.rep !== rep) abierto.isos.clear();
    abierto.rep = rep;
    if (iso) abierto.isos.add(iso);
    abierto.punto = punto;
    abierto.cap = undefined;
  }

  function encuadrar(isos) {
    if (isos.length) mapa.fitBounds(isos.map(i => zonas.get(i).capa.getBounds()).reduce((a, b) => a.extend(b), L.latLngBounds([])), { padding: [16, 16] });
  }

  // desdeAfuera: se tocó en el mapa o en la búsqueda, y la lista tiene que ir hasta ahí.
  function elegir(que, desdeAfuera = false) {
    if (que && porCapacitador()) return verPor(false), elegir(que, desdeAfuera); // se tocó una provincia: están en la otra lista
    elegido = que;
    if (!que) desplegar(undefined);
    else if (que.rep) desplegar(que.rep.id);
    else desplegar(repDe(que.iso)?.id ?? null, que.iso);
    $('buscar').value = '';
    mapa.closePopup();
    if (conCapacitadores(capa)) filtrar();
    pintar();
    mostrar();
    if (desdeAfuera) llevarA('provincia/' + que.iso);
    encuadrar(!que ? [...zonas.keys()] : que.iso ? [que.iso] : isosDe(que.rep));
  }

  function tocarProvincia(iso) {
    if (!abierto.isos.has(iso)) return elegir({ iso });
    abierto.isos.delete(iso);
    elegir({ rep: repDe(iso) || SIN_REP });
  }

  function tocarTodos(rep, abrir) {
    abierto.isos.clear();
    if (abrir) for (const iso of isosDe(rep)) abierto.isos.add(iso);
    elegir({ rep });
  }

  function tocarPunto(p) {
    if (abierto.punto !== p.id) return irAPunto(p, false);
    abierto.punto = null;
    elegido = porCapacitador() && capDe(p) !== undefined ? { cap: capDe(p) } : p.iso ? { iso: p.iso } : null;
    mapa.closePopup();
    pintar();
    mostrar();
  }

  function elegirPunto(p, desdeAfuera = true) {
    elegido = { punto: p };
    desplegar(repDe(p.iso)?.id ?? null, p.iso, p.id);
    if (porCapacitador()) { abierto.cap = capDe(p); filtrar(); }
    $('buscar').value = '';
    pintar();
    mostrar();
    if (desdeAfuera) llevarA('punto/' + p.id);
  }

  function irAPunto(p, desdeAfuera = true) {
    const boton = $(filtroDe(p));
    if (porCapacitador()) { abierto.cap = capDe(p); filtrar(); }
    if (!visible(p)) { boton.setAttribute('aria-pressed', 'true'); dibujarPuntos(); }
    mapa.closePopup();
    if (p.lat !== undefined) {
      mapa.setView([p.lat, p.lng], Math.max(mapa.getZoom(), 10));
      marcas.get(p.id).openPopup();
    } else if (p.iso) encuadrar([p.iso]);
    elegirPunto(p, desdeAfuera);
  }

  let cambios = {}, ultimoCambio = null, ediciones = 0;
  try { cambios = JSON.parse(localStorage.getItem(CAMBIOS)) || {}; } catch (e) {}
  const CAMBIOS_FR = 'portal_cuba_fr_cambios'; // los representantes y provincias que todavía no subieron; tampoco se borran al salir
  let cambiosFR = FR.VACIO;
  try { cambiosFR = JSON.parse(localStorage.getItem(CAMBIOS_FR)) || FR.VACIO; } catch (e) {}
  const guardarCambiosFR = c => { if (FR.hay(c)) localStorage.setItem(CAMBIOS_FR, JSON.stringify(c)); else localStorage.removeItem(CAMBIOS_FR); };
  const CAMBIOS_FICHAS = 'portal_cuba_fichas_cambios'; // los datos corregidos que todavía no subieron, { id: cambio }; tampoco se borran al salir
  let cambiosFichas = {}, ultimaFicha = null;
  try { cambiosFichas = JSON.parse(localStorage.getItem(CAMBIOS_FICHAS)) || {}; } catch (e) {}
  const guardarCambiosFichas = c => { if (Object.keys(c).length) localStorage.setItem(CAMBIOS_FICHAS, JSON.stringify(c)); else localStorage.removeItem(CAMBIOS_FICHAS); };
  // Los Salones del Reino y las inspecciones de los AH cargados o corregidos que todavía no subieron, van: { id: { borrar, datos } }; tampoco se borran al salir.
  const COLAS = {
    kh: { guardada: 'portal_cuba_kh_cambios', tabla: 'cuba_kh', col: 'lr', funcion: 'cuba_guardar_kh', param: 'p_lr', van: {} },
    ah: { guardada: 'portal_cuba_ah_cambios', tabla: 'cuba_ah', col: 'punto_id', funcion: 'cuba_guardar_ah', param: 'p_id', van: {} }
  };
  for (const cola of Object.values(COLAS)) try { cola.van = JSON.parse(localStorage.getItem(cola.guardada)) || {}; } catch (e) {}
  const guardarCola = ({ guardada }, van) => { if (Object.keys(van).length) localStorage.setItem(guardada, JSON.stringify(van)); else localStorage.removeItem(guardada); };
  const enColas = () => Object.values(COLAS).reduce((n, { van }) => n + Object.keys(van).length, 0);
  const guardarCambios = () => localStorage.setItem(CAMBIOS, JSON.stringify(cambios));
  const guardarCopia = () => { try { localStorage.setItem(COPIA, JSON.stringify(datos)); } catch (e) {} };
  const avisarCambios = () => {
    const n = Object.keys(cambios).length + FR.hay(cambiosFR) + Object.keys(cambiosFichas).length + enColas();
    $('sin-subir').textContent = n ? plural(n, 'cambio guardado en este equipo, sin subir.', 'cambios guardados en este equipo, sin subir.') + ' Se sube solo cuando haya conexión.' : '';
  };

  function cambiarColor(p, color) {
    const antes = { ...cambios };
    cambios[capa + '/' + p.id] = color;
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

  function cambiarFR() {
    const orden = z => Hospedaje.provincias.findIndex(n => llano(n) === llano(z.nombre)); // de oeste a este
    FR.abrir(datos, [...zonas].map(([iso, z]) => ({ iso, nombre: z.nombre, lugar: orden(z) })).sort((a, b) => a.lugar - b.lugar), colorDeFR, c => {
      const todos = FR.juntar(cambiosFR, c);
      try { guardarCambiosFR(todos); } catch (e) { return false; }
      cambiosFR = todos;
      ediciones++;
      usar({ ...datos, ...FR.aplicar(datos, c) });
      if (!repAbierto()) elegir(null);
      guardarCopia();
      avisarCambios();
      subir();
      return true;
    });
  }
  const repAbierto = () => [undefined, null].includes(abierto.rep) || datos.representantes.some(r => r.id === abierto.rep);

  async function subirFR() {
    while (FR.hay(cambiosFR)) {
      const van = cambiosFR;
      const { error } = await sb.rpc('cuba_guardar_fr', { p_nombres: van.nombres, p_provincias: van.provincias, p_quitar: van.quitar }).abortSignal(AbortSignal.timeout(15000));
      if (error) throw error;
      if (cambiosFR === van) { cambiosFR = FR.VACIO; guardarCambiosFR(cambiosFR); } // si cambió mientras subía, va otra vuelta
    }
  }

  function editarFicha(p) {
    Ficha.abrir(p, c => {
      const todos = { ...cambiosFichas, [p.id]: { ...cambiosFichas[p.id], ...c } };
      try { guardarCambiosFichas(todos); } catch (e) { return false; }
      cambiosFichas = todos;
      ultimaFicha = p.id;
      ediciones++;
      usar({ ...datos, puntos: datos.puntos.map(o => o.id === p.id ? Ficha.aplicar(o, c) : o) });
      guardarCopia();
      avisarCambios();
      subir();
      return true;
    });
  }

  // tipo: 'kh' o 'ah'. nuevos: { id: { datos } } o { id: { borrar: true } }, con el LR o el punto del AH.
  function cambiarSalones(tipo, nuevos) {
    const cola = COLAS[tipo], todos = { ...cola.van };
    for (const [id, c] of Object.entries(nuevos)) todos[id] = KH.juntar(todos[id], c);
    try { guardarCola(cola, todos); } catch (e) { return false; }
    cola.van = todos;
    const claves = Object.keys(nuevos);
    ultimaFicha = claves.length !== 1 ? null : tipo === 'kh' ? 'kh/' + claves[0] : +claves[0];
    ediciones++;
    usar({ ...datos, [tipo]: KH.aplicar(datos[tipo], nuevos, cola.col) });
    guardarCopia();
    avisarCambios();
    subir();
    return true;
  }
  const editarKH = (p, inspeccion, alCorregir) => KH.editar({ nombre: 'LR' + p.lr, datos: p.datos }, c => cambiarSalones('kh', { [p.lr]: { datos: c } }), () => { abierto.punto = null; mapa.closePopup(); return cambiarSalones('kh', { [p.lr]: { borrar: true } }); }, inspeccion, alCorregir);
  const verKH = ({ lr }) => VerKH.abrir(() => { const p = salones.find(k => k.lr === lr); return p && { lr, nombre: p.nombre, provincia: zonas.get(p.iso)?.nombre, datos: p.datos }; },
    { editar: editarKH, quitar: (k, i) => cambiarSalones('kh', { [lr]: { datos: KH.sinInspeccion(k.datos, i.clave) } }) });

  // Un AH: su ficha y, aparte, sus inspecciones.
  function quitarDeAH(id, d, i) {
    if (KH.inspecciones(d).length > 1) return cambiarSalones('ah', { [id]: { datos: KH.sinInspeccion(d, i.clave) } });
    return cambiarSalones('ah', { [id]: { borrar: true, ...(d.capacitador === undefined ? {} : { datos: { capacitador: d.capacitador } }) } }); // el capacitador elegido a mano queda
  }
  const verAH = ({ id }) => VerKH.abrir(() => {
    const p = datos.puntos.find(o => o.id === id), suya = deAH.get(id);
    return p && { esAH: true, nombre: p.nombre, provincia: zonas.get(p.iso)?.nombre, capacitador: suya?.capacitador, datos: suya?.inspecciones ? suya.datos : null, ficha: Ficha.leer(p.detalle || ''), diferencias: diferencias(p) };
  }, { editar: (k, i, alCorregir) => KH.editar(k, c => cambiarSalones('ah', { [id]: { datos: c } }), null, i, alCorregir), quitar: (k, i) => quitarDeAH(id, k.datos, i), editarFicha: () => editarFicha(datos.puntos.find(o => o.id === id)) });
  $('cargar-dc').onclick = () => $('pdf-dc').click();
  $('pdf-dc').onchange = e => {
    const archivos = [...e.target.files];
    e.target.value = '';
    if (archivos.length) cargarPDF(archivos);
  };
  function cargarPDF(archivos) {
    if ($('traer').open) $('traer').close();
    const esAH = capa !== 'kh', tipo = esAH ? 'ah' : 'kh', { col } = COLAS[tipo];
    const losAH = datos.puntos.filter(esSalon).map(p => ({ id: p.id, nombre: p.nombre, lat: p.lat, lng: p.lng, codigos: [p.nombre, p.otros_nombres].join(' ').match(/\b[A-Z]{3}\d{4}\b/g) || [] }));
    KH.cargar(archivos, { esAH, salones: losAH, hay: id => datos[tipo].find(f => f[col] === id)?.datos, donde: d => zonas.get(provinciaDe(d))?.nombre || '', alGuardar: c => {
      if (!cambiarSalones(tipo, c)) return false;
      const ids = Object.keys(c), uno = ids.length === 1 && puntos().find(p => (esAH ? p.id : p.lr) === +ids[0]);
      $('estado').textContent = uno ? '' : esAH ? `Se cargaron las inspecciones de ${ids.length} AH.` : `Se cargaron ${ids.length} Salones del Reino.`;
      if (uno) irAPunto(uno); else elegir(null);
      return true;
    } });
  }
  // Se pide recién con los puntos a la vista: hacen falta para saber de qué AH es cada PDF.
  function pedirPegado() {
    if (!pedido || !datos.puntos.length || !('entro' in document.documentElement.dataset)) return;
    const n = +pedido[2] || 0;
    $('traer-titulo').textContent = pedido[1] === 'kh' ? 'PDF para KH (Salones del Reino)' : 'PDF para AH (Salones de Asambleas)';
    $('traer-que').textContent = n > 1 ? `los ${n} PDF` : n ? 'el PDF' : 'los PDF';
    $('traer-aviso').textContent = '';
    pedido = null;
    history.replaceState(null, '', location.pathname + location.search); // al recargar no se pide otra vez
    $('traer').showModal();
  }
  $('traer-cancelar').onclick = () => $('traer').close();
  $('traer-elegir').onclick = () => $('pdf-dc').click();
  document.addEventListener('paste', e => {
    if (!$('traer').open) return;
    e.preventDefault();
    const archivos = [...e.clipboardData.files].filter(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (archivos.length) cargarPDF(archivos);
    else $('traer-aviso').textContent = 'Lo último que copiaste no es un PDF. Volvé al Explorador y mandalos de nuevo.';
  });

  async function subirSalones(cola) {
    for (let id; (id = Object.keys(cola.van)[0]);) {
      const van = cola.van[id], corte = () => AbortSignal.timeout(15000);
      if (van.borrar) {
        const { error } = await sb.from(cola.tabla).delete().eq(cola.col, id).abortSignal(corte());
        if (error) throw error;
      }
      if (van.datos) {
        const { error } = await sb.rpc(cola.funcion, { [cola.param]: +id, p_datos: van.datos }).abortSignal(corte());
        if (error) throw error;
      }
      if (cola.van[id] !== van) continue; // cambió mientras subía: va otra vuelta
      const { [id]: _, ...quedan } = cola.van;
      cola.van = quedan;
      guardarCola(cola, quedan);
    }
  }

  // Cada cambio se suma a la ficha como está ahora en la base, por si se corrigió otro dato en otro equipo.
  async function subirFichas() {
    for (let id, vueltas = 0; (id = Object.keys(cambiosFichas)[0]);) {
      const van = cambiosFichas[id], corte = () => AbortSignal.timeout(15000);
      const { data: hoy, error } = await sb.from('cuba_puntos').select('nombre, detalle').eq('id', id).abortSignal(corte()).maybeSingle();
      if (error) throw error;
      if (!hoy) throw new Error('sin permiso, o el punto ya no existe');
      const queda = Ficha.aplicar(hoy, van);
      const { data: listo, error: mal } = await sb.rpc('cuba_guardar_ficha', { p_id: +id, p_nombre_antes: hoy.nombre, p_detalle_antes: hoy.detalle, p_nombre: queda.nombre, p_detalle: queda.detalle }).abortSignal(corte());
      if (mal) throw mal;
      if (!listo && ++vueltas > 5) throw new Error('la ficha cambia todo el tiempo');
      if (!listo || cambiosFichas[id] !== van) continue; // cambió mientras subía: va otra vuelta
      const { [id]: _, ...quedan } = cambiosFichas;
      cambiosFichas = quedan;
      guardarCambiosFichas(cambiosFichas);
    }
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
    try { await subirFR(); } catch (e) { console.warn('Quedaron cambios de los FR sin subir', e); }
    try { await subirFichas(); } catch (e) { console.warn('Quedaron fichas sin subir', e); }
    for (const cola of Object.values(COLAS)) try { await subirSalones(cola); } catch (e) { console.warn('Quedaron salones sin subir', cola.tabla, e); }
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
    viviendas = datos.hospedajes.map(aPunto).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
    salones = datos.kh.map(aSalon);
    deAH = new Map(datos.ah.map(deUnAH));
    Lugares.usar(datos); // los que se pueden elegir en una nota
    const repElegido = elegido?.rep && datos.representantes.find(r => r.id === elegido.rep.id);
    if (elegido?.rep) elegido = repElegido || elegido.rep.id === null ? { rep: repElegido || SIN_REP } : null;
    const puntoElegido = elegido?.punto && puntos().find(p => p.id === elegido.punto.id);
    if (elegido?.punto) elegido = puntoElegido ? { punto: puntoElegido } : null;
    // Si se corrigió el capacitador, el salón pasa al otro capacitador, y uno puede quedarse sin salones.
    if (porCapacitador() && puntoElegido) abierto.cap = capDe(puntoElegido);
    if (abierto.cap !== undefined && !salonesDe(abierto.cap).length) { abierto.cap = undefined; if (elegido?.cap !== undefined) elegido = null; }
    dibujarPuntos(); pintar(); mostrar();
    VerKH.repintar();
    pedirPegado();
  }

  let cargando = false, otraVez = false;
  async function cargar() {
    if (cargando) otraVez = true;
    if (cargando || !('entro' in document.documentElement.dataset)) return;
    cargando = true;
    try {
      await subir();
      const antes = ediciones;
      const [representantes, provincias, puntos, estados, hospedajes, diapositivas, kh, ah] = await Promise.all([
        tabla('cuba_representantes', 'orden'), tabla('cuba_provincias', 'iso'), tabla('cuba_puntos', 'nombre', 'id'), tabla('cuba_estados', 'capa', 'punto_id'), tabla('hospedajes_fichas', 'numero'), tabla('cuba_diapositivas', 'codigo'), tabla('cuba_kh', 'lr'), tabla('cuba_ah', 'punto_id')]);
      // Lo que se tocó en este equipo mientras tanto, o todavía no subió, vale más que lo que llegó.
      for (const e of estados) {
        if (ediciones !== antes) e.color = colorDe({ id: e.punto_id }, e.capa) ?? e.color;
        e.color = cambios[e.capa + '/' + e.punto_id] ?? e.color;
      }
      for (const [i, p] of puntos.entries()) {
        const local = ediciones !== antes && datos.puntos.find(o => o.id === p.id);
        if (local) Object.assign(p, { nombre: local.nombre, detalle: local.detalle });
        else if (cambiosFichas[p.id]) puntos[i] = Ficha.aplicar(p, cambiosFichas[p.id]);
      }
      const claves = new Set(estados.map(e => e.capa + '/' + e.punto_id));
      for (const clave of Object.keys(cambios)) if (!claves.has(clave)) delete cambios[clave];
      guardarCambios();
      usar({ puntos, estados, hospedajes, diapositivas, ...(ediciones !== antes ? { kh: datos.kh, ah: datos.ah } : { kh: KH.aplicar(kh, COLAS.kh.van, 'lr'), ah: KH.aplicar(ah, COLAS.ah.van, 'punto_id') }), ...(ediciones !== antes && datos.provincias.length ? { representantes: datos.representantes, provincias: datos.provincias }
        : FR.aplicar({ representantes, provincias }, cambiosFR)) });
      if (!repAbierto()) elegir(null);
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

  for (const id of ['v-ah', 'v-verdes', 'v-rojos', 'v-otros', 'v-hospedajes', 'v-kh']) $(id).onclick = e => {
    const b = e.currentTarget;
    b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
    dibujarPuntos();
  };
  $('v-zonas').onclick = e => {
    e.currentTarget.setAttribute('aria-pressed', e.currentTarget.getAttribute('aria-pressed') !== 'true');
    pintar();
  };
  function verNombres(si) {
    $('v-nombres').setAttribute('aria-pressed', si);
    nombres.prender(si);
  }
  $('v-nombres').onclick = () => {
    const si = $('v-nombres').getAttribute('aria-pressed') !== 'true';
    try { localStorage.setItem(NOMBRES, si ? 'sí' : 'no'); } catch (e) {}
    verNombres(si);
  };
  try { if (localStorage.getItem(NOMBRES) === 'no') verNombres(false); } catch (e) {}
  $('v-calles').onclick = e => {
    const si = !mapa.hasLayer(calles);
    e.currentTarget.setAttribute('aria-pressed', si);
    if (si) calles.addTo(mapa); else calles.remove();
    $('estado').textContent = si && !navigator.onLine ? 'Las calles necesitan internet.' : '';
  };
  function abrirPestana(cual) {
    if (elegido?.punto && PROPIOS[cual] !== propios()) { // ese punto no está en la otra pestaña: queda su provincia
      elegido = elegido.punto.iso ? { iso: elegido.punto.iso } : null;
      abierto.punto = null;
    }
    if (cual !== capa) { abierto.cap = undefined; if (elegido?.cap !== undefined) elegido = null; }
    capa = cual;
    marcarVerPor();
    $('buscar').placeholder = propios()?.buscar || 'Buscar un AH, lugar o provincia';
    $('buscar').setAttribute('aria-label', $('buscar').placeholder);
    try { localStorage.setItem(PESTANA, cual); } catch (e) {}
    for (const b of document.querySelectorAll('[data-capa]')) b.setAttribute('aria-selected', b.dataset.capa === cual);
    for (const e of document.querySelectorAll('[data-solo]')) e.hidden = !e.dataset.solo.split(' ').includes(cual);
    COLORES[cual]?.filtros.forEach((t, i) => { $(['v-verdes', 'v-rojos'][i]).lastChild.data = t; });
    ultimoCambio = ultimaFicha = null;
    mapa.closePopup();
    dibujarPuntos();
    pintar();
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
  document.addEventListener('visibilitychange', () => { if (!document.hidden && (Object.keys(cambios).length || FR.hay(cambiosFR) || Object.keys(cambiosFichas).length || enColas())) subir(); });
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
      zonas.set(iso, { capa, nombre, poligonos: f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates });
      capa.on('click', () => elegir({ iso }, true));
      L.tooltip(centro, { permanent: true, direction: 'center', className: 'nombre', pane: 'nombres', content: nombre }).addTo(mapa);
    } }).addTo(mapa);
    adentro = false;
    abrirPestana(capa);
    entrar();
  }).catch(() => { $('estado').textContent = 'No se pudo cargar el mapa. Conectate a internet y volvé a abrirlo.'; });
})();
