// La pantalla de la app Notas: la lista, los filtros y los pendientes. Cada nota se abre con editor.js.
(() => {
  const { crear } = Portal;
  const $ = id => document.getElementById(id);
  const VISTAS = ['notas', 'pendientes', 'archivo', 'papelera'];
  let vista = 'notas', lugar = null, cuantas = 60;
  const recien = new Set(); // las tareas que se acaban de tildar siguen a la vista, por si fue sin querer

  const deVista = (n, v) => v === 'papelera' ? !!n.borrada : !n.borrada && (v === 'archivo') === n.archivada;
  const sinTildes = Hospedaje.llano;

  function filtros() {
    return { palabras: Lugares.palabras($('buscar').value), fr: $('f-fr').value, iso: $('f-provincia').value, etiqueta: $('f-etiqueta').value, fecha: $('f-fecha').value, lugar: lugar?.c };
  }
  const hayFiltros = f => !!(f.fr || f.iso || f.etiqueta || f.fecha || f.lugar);
  function desdeHasta(cual) {
    if (cual === 'elegir') return [$('f-desde').value, $('f-hasta').value];
    const d = new Date();
    d.setDate(d.getDate() - (cual === 'semana' ? 6 : cual === 'mes' ? 29 : 0));
    return [d.toLocaleDateString('sv'), ''];
  }
  function pasa(n, f) {
    if (f.lugar && !n.lugares.some(l => l.c === f.lugar)) return false;
    if (f.fr && !Lugares.deFR(n, f.fr)) return false;
    if (f.iso && !Lugares.enProvincia(n, f.iso)) return false;
    if (f.etiqueta && !n.etiquetas.includes(f.etiqueta)) return false;
    if (f.fecha) {
      const [desde, hasta] = desdeHasta(f.fecha), dia = new Date(n.modificada).toLocaleDateString('sv');
      if ((desde && dia < desde) || (hasta && dia > hasta)) return false;
    }
    if (!f.palabras.length) return true;
    const todo = sinTildes([n.titulo, Nota.llano(n.texto), ...n.tareas.map(t => t.texto), ...n.adjuntos.map(a => a.nombre), ...n.lugares.map(Lugares.nombre),
      ...Nota.etiquetas().filter(e => n.etiquetas.includes(e.id)).map(e => e.nombre), n.otra?.titulo, Nota.llano(n.otra?.texto)].join(' '));
    return f.palabras.every(b => todo.includes(b));
  }

  function tarjeta(n) {
    const texto = Nota.llano(n.texto), titulo = Nota.tituloDe(n), hechas = n.tareas.filter(t => t.hecha).length;
    const proxima = n.tareas.filter(t => !t.hecha && t.vence).sort((a, b) => a.vence.localeCompare(b.vence))[0], v = proxima && Nota.vence(proxima);
    const resumen = (n.titulo ? texto : texto.split('\n').slice(1).join('\n')).slice(0, 240);
    const datos = [Nota.fecha(n.modificada), n.tareas.length ? `${hechas} de ${n.tareas.length} ${n.tareas.length === 1 ? 'tarea' : 'tareas'}` : '', n.adjuntos.length ? n.adjuntos.length + (n.adjuntos.length === 1 ? ' adjunto' : ' adjuntos') : '', n.pendiente ? 'Sin subir' : ''];
    const b = crear('button', { type: 'button', className: 'nota', onclick: () => Nota.abrir(n.id) },
      crear('b', {}, ...(n.fijada ? [Nota.dibujo('fijar')] : []), titulo),
      ...(resumen ? [crear('span', { className: 'resumen', textContent: resumen })] : []),
      ...(n.otra ? [crear('span', { className: 'n-aviso', textContent: 'Se cambió en dos equipos: abrila para elegir.' })] : []),
      ...(v ? [crear('span', { className: 'n-vence' }, crear('span', { className: v.dias < 0 ? 'vencida' : v.dias === 0 ? 'hoy' : '', textContent: v.texto }))] : []),
      crear('span', { className: 'n-fichas' }, ...n.lugares.map(l => { const f = Nota.ficha(Lugares.nombre(l)); f.prepend(Nota.dibujo('lugar')); return f; }),
        ...Nota.etiquetas().filter(e => n.etiquetas.includes(e.id)).map(e => Nota.ficha(e.nombre, e.color))),
      crear('small', { textContent: datos.filter(Boolean).join(' · ') }));
    b.dataset.clave = n.id;
    return crear('li', {}, b);
  }

  function pendientes(notas) {
    const todas = notas.flatMap(n => n.tareas.filter(t => t.texto.trim() && (!t.hecha || recien.has(t.id))).map(t => ({ n, t, dias: t.vence ? Nota.vence(t).dias : null })));
    const grupos = [['Vencidas', d => d < 0], ['Hoy', d => d === 0], ['Próximos 7 días', d => d > 0 && d <= 7], ['Más adelante', d => d > 7], ['Sin fecha', null]];
    return grupos.flatMap(([nombre, va]) => {
      const suyas = todas.filter(o => va ? o.dias !== null && va(o.dias) : o.dias === null).sort((a, b) => (a.t.vence || '').localeCompare(b.t.vence || ''));
      return suyas.length ? [crear('h2', { textContent: `${nombre} (${suyas.filter(o => !o.t.hecha).length})` }), crear('ul', { className: 'pendientes' }, ...suyas.map(({ n, t, dias }) => {
        const tilde = crear('input', { type: 'checkbox', checked: t.hecha, onchange: () => {
          recien.add(t.id);
          Notas.guardar(n.id, { tareas: Notas.una(n.id).tareas.map(o => o.id === t.id ? { ...o, hecha: tilde.checked } : o) });
        } });
        tilde.setAttribute('aria-label', 'Hecha: ' + t.texto);
        tilde.dataset.clave = 'tarea/' + t.id;
        const b = crear('button', { type: 'button', className: 'n-item', onclick: () => Nota.abrir(n.id) }, t.texto,
          ...(t.vence && !t.hecha ? [crear('span', { className: 'n-vence' }, crear('span', { className: dias < 0 ? 'vencida' : dias === 0 ? 'hoy' : '', textContent: Nota.vence(t).texto }))] : []),
          crear('small', { textContent: [Nota.tituloDe(n) !== t.texto && Nota.tituloDe(n), ...n.lugares.map(Lugares.nombre)].filter(Boolean).join(' · ') }));
        b.dataset.clave = 'ver/' + t.id;
        return crear('li', { className: t.hecha ? 'hecha' : '' }, crear('label', { className: 'n-tilde' }, tilde), b);
      }))] : [];
    });
  }

  function opciones(select, primera, lista) {
    const era = select.value, van = [['', primera], ...lista];
    if (JSON.stringify(van) === select.dataset.van) return;
    select.dataset.van = JSON.stringify(van);
    select.replaceChildren(...van.map(([value, textContent]) => crear('option', { value, textContent })));
    select.value = van.some(([v]) => v === era) ? era : '';
  }

  function pintar() {
    opciones($('f-fr'), 'Todos los FR', Lugares.representantes().map(r => [String(r.id), r.nombre]));
    opciones($('f-provincia'), 'Todas las provincias', Lugares.provincias().map(p => [p.iso, p.nombre]));
    opciones($('f-etiqueta'), 'Todas las etiquetas', Nota.etiquetas().map(e => [e.id, e.nombre]));
    const todas = Notas.todas(), f = filtros(), abiertas = todas.filter(n => deVista(n, 'notas'));
    const cuentan = { pendientes: abiertas.flatMap(n => n.tareas).filter(t => !t.hecha && t.texto.trim()).length, papelera: todas.filter(n => n.borrada).length };
    for (const b of document.querySelectorAll('[data-vista]')) {
      b.setAttribute('aria-selected', b.dataset.vista === vista);
      b.querySelector('span').textContent = cuentan[b.dataset.vista] ? ` (${cuentan[b.dataset.vista]})` : '';
    }
    const n = [f.fr, f.iso, f.etiqueta, f.fecha, f.lugar].filter(Boolean).length;
    $('ver-filtros').textContent = n ? `Filtros (${n})` : 'Filtros';
    $('f-lugar').textContent = lugar ? Lugares.nombre(lugar) : 'Cualquier lugar';
    $('f-fechas').hidden = f.fecha !== 'elegir';
    $('quitar-filtros').hidden = !hayFiltros(f);
    $('nueva').hidden = vista === 'archivo' || vista === 'papelera';

    const van = todas.filter(x => deVista(x, vista === 'pendientes' ? 'notas' : vista) && pasa(x, f))
      .sort((a, b) => b.fijada - a.fijada || (vista === 'papelera' ? b.borrada.localeCompare(a.borrada) : b.modificada.localeCompare(a.modificada)));
    $('vaciar').hidden = vista !== 'papelera' || !cuentan.papelera;
    const clave = $('lista').contains(document.activeElement) && document.activeElement.dataset.clave;
    const cosas = vista === 'pendientes' ? pendientes(van) : van.length ? [crear('ul', { className: 'notas' }, ...van.slice(0, cuantas).map(tarjeta))] : [];
    const busca = f.palabras.length || hayFiltros(f);
    const VACIO = { notas: 'Todavía no hay notas. Tocá «Nueva nota» para escribir la primera.', pendientes: 'No hay nada pendiente.', archivo: 'No hay notas archivadas.', papelera: 'La papelera está vacía.' };
    const nueva = crear('div', {}, ...cosas, ...(van.length > cuantas && vista !== 'pendientes' ? [crear('button', { type: 'button', className: 'n-btn', textContent: `Ver más (${van.length - cuantas})`, onclick: () => { cuantas += 60; pintar(); } })] : []),
      ...(cosas.length || !Notas.listo ? [] : [crear('p', { className: 'vacia', textContent: busca ? 'No hay nada que coincida con lo que buscás.' : VACIO[vista] })]));
    if (nueva.innerHTML !== $('lista').innerHTML) $('lista').replaceChildren(...nueva.childNodes); // si no cambió nada queda como está, para no perder un toque
    if (clave) [...$('lista').querySelectorAll('[data-clave]')].find(e => e.dataset.clave === clave)?.focus({ preventScroll: true });

    const sin = Notas.pendientes();
    $('estado').textContent = Notas.falla ? 'No se pudo leer o guardar en este equipo. Liberá espacio y volvé a abrir la app.'
      : sin && (!navigator.onLine || Notas.conProblemas) ? (sin === 1 ? 'Hay 1 cambio guardado en este equipo, sin subir.' : `Hay ${sin} cambios guardados en este equipo, sin subir.`) + ' Suben solos cuando haya conexión.'
      : navigator.onLine && Notas.conProblemas ? 'No se pudo conectar con tus notas: se ve lo último de este equipo.' : '';
  }

  function abrirVista(cual) { vista = cual; cuantas = 60; recien.clear(); pintar(); scrollTo(0, 0); }
  for (const b of document.querySelectorAll('[data-vista]')) b.onclick = () => abrirVista(b.dataset.vista);
  $('buscar').oninput = () => { cuantas = 60; pintar(); };
  for (const id of ['f-fr', 'f-provincia', 'f-etiqueta', 'f-fecha', 'f-desde', 'f-hasta']) $(id).onchange = () => { cuantas = 60; pintar(); };
  $('ver-filtros').onclick = () => {
    const si = $('filtros').hidden;
    $('filtros').hidden = !si;
    $('ver-filtros').setAttribute('aria-expanded', si);
  };
  $('f-lugar').onclick = async () => { const l = await Nota.elegirLugar('Ver las notas de un lugar'); if (l) { lugar = { c: l.c, n: l.nombre }; pintar(); } };
  $('quitar-filtros').onclick = () => { for (const id of ['f-fr', 'f-provincia', 'f-etiqueta', 'f-fecha', 'f-desde', 'f-hasta']) $(id).value = ''; lugar = null; pintar(); };
  $('etiquetas').onclick = () => Nota.cuadroEtiquetas();
  $('vaciar').onclick = () => Nota.borrarSiempre(Notas.todas().filter(n => n.borrada));
  // Si se está mirando una etiqueta o un lugar, la nota nueva ya nace con eso.
  $('nueva').onclick = () => Nota.abrir(null, { ...(lugar ? { lugares: [lugar] } : {}), ...($('f-etiqueta').value ? { etiquetas: [$('f-etiqueta').value] } : {}) });

  // El Mapa de Cuba abre esta app en las notas de un lugar: #lugar=provincia/CU-04
  function desdeEnlace() {
    const c = new URLSearchParams(location.hash.slice(1)).get('lugar');
    if (!c) return;
    const l = Lugares.hay(c);
    lugar = { c, n: l?.nombre || Notas.todas().flatMap(n => n.lugares).find(o => o.c === c)?.n || 'Lugar elegido' };
    $('filtros').hidden = false;
    $('ver-filtros').setAttribute('aria-expanded', true);
    vista = 'notas';
    pintar();
  }
  addEventListener('hashchange', desdeEnlace);
  addEventListener('online', pintar);
  addEventListener('offline', pintar);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pintar(); }); // por si cambió el día
  Notas.alCambiar(pintar);

  let adentro = false;
  function entrar() {
    const entro = 'entro' in document.documentElement.dataset;
    if (entro === adentro) return;
    adentro = entro;
    if (entro) Lugares.cargar(() => { if (lugar && Lugares.hay(lugar.c)) lugar.n = Lugares.hay(lugar.c).nombre; pintar(); });
  }
  new MutationObserver(entrar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-entro'] });
  addEventListener('online', () => { if (adentro) Lugares.cargar(pintar); });
  entrar();
  desdeEnlace();
  pintar();
})();
