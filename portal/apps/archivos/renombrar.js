// Renombrar muchos archivos juntos.
(() => {
  // origen: 'carpeta', 'sueltos' (elegidos de una carpeta) o 'copias' (el original no se puede tocar).
  let origen = '', raiz = null, archivos = [], usados = new Map(), apagados = new Set(), vista = [], hechos = [], modo = 'pre', nota = '';
  const PROHIBIDOS = /[\\/:*?"<>|\u0000-\u001f]/;
  const RESERVADOS = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i; // Windows no deja usarlos
  const clave = a => a.ruta + a.nombre;

  function nuevoNombre(nombre) {
    const { base, ext } = partir(nombre), texto = $('r-texto').value;
    let b = modo === 'pre' ? texto + base : modo === 'suf' ? base + texto : base.split(texto).join(modo === 'reemp' ? $('r-por').value : '');
    if ($('r-limpiar').checked) b = b.trim();
    return { nuevo: b + ext, base: b };
  }
  function yaLoTiene(nombre) {
    const t = $('r-texto').value.trim(), b = partir(nombre).base;
    return !!t && (modo === 'pre' ? b.startsWith(t) : modo === 'suf' && b.endsWith(t));
  }

  function revisar() {
    const hayTexto = !!$('r-texto').value;
    const tipos = $('r-tipos').value.replace(/\./g, '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
    const elegidos = archivos.filter(a => !tipos.length || tipos.includes(tipoDe(a.nombre)));
    const pedidos = new Map();
    vista = elegidos.map(a => {
      if (!hayTexto) return { a, nuevo: a.nombre, clase: 'igual', dice: '' };
      const { nuevo, base } = nuevoNombre(a.nombre);
      const v = { a, nuevo, clase: 'mal', dice: '' };
      if (nuevo === a.nombre) return { ...v, clase: 'igual', dice: 'Queda igual' };
      if (yaLoTiene(a.nombre)) return { ...v, nuevo: a.nombre, clase: 'igual', dice: 'Ya tiene ese texto' };
      if (!base.trim()) v.dice = 'El nombre quedaría vacío';
      else if (PROHIBIDOS.test(nuevo)) v.dice = 'No se puede usar \\ / : * ? " < > |';
      else if (RESERVADOS.test(nuevo) || /[ .]$/.test(nuevo)) v.dice = 'Windows no acepta ese nombre';
      else if (nuevo.length > 240) v.dice = 'El nombre queda demasiado largo';
      else if (igualar(nuevo) !== igualar(a.nombre) && origen !== 'copias' && usados.get(a.ruta)?.has(igualar(nuevo))) v.dice = 'Ya hay un archivo con ese nombre';
      else {
        v.clase = 'cambia';
        const k = a.ruta + igualar(nuevo);
        pedidos.set(k, [...(pedidos.get(k) || []), v]);
      }
      return v;
    });
    for (const iguales of pedidos.values()) {
      if (iguales.length > 1) iguales.forEach(v => { v.clase = 'mal'; v.dice = 'Varios archivos quedarían con este nombre'; });
    }
    dibujar();
  }

  const van = () => vista.filter(v => v.clase === 'cambia' && !apagados.has(clave(v.a)));
  function dibujar() {
    $('r-caja').hidden = $('r-pie').hidden = !origen;
    $('r-lista').replaceChildren(...vista.map((v, i) => {
      const c = crear('input', { type: 'checkbox', checked: v.clase === 'cambia' && !apagados.has(clave(v.a)), disabled: v.clase !== 'cambia' });
      c.dataset.i = i;
      const d = crear('div');
      if (v.a.ruta) d.append(crear('small', { textContent: v.a.ruta }));
      if (v.clase === 'igual') d.append(crear('span', { textContent: v.a.nombre }));
      else d.append(crear('span', { className: 'viejo', textContent: v.a.nombre }), crear('span', { className: 'nuevo', textContent: v.nuevo }));
      if (v.dice) d.append(crear('small', { textContent: v.dice }));
      return crear('li', { className: v.clase === 'cambia' ? '' : v.clase === 'mal' ? 'no mal' : 'no' }, crear('label', {}, c, d));
    }));
    contar();
  }
  function contar() {
    const n = van().length, mal = vista.filter(v => v.clase === 'mal').length, copias = origen === 'copias';
    $('r-cuenta').textContent = !vista.length ? (archivos.length ? 'No hay archivos de ese tipo.' : 'No hay archivos.')
      : !$('r-texto').value ? cuantos(vista.length) + '. Escribí el texto para ver cómo quedan.'
      : (n ? cuantos(n) + (n === 1 ? ' va' : ' van') + ' a cambiar.' : 'Ninguno va a cambiar.') + (mal ? ' ' + cuantos(mal) + (mal === 1 ? ' con problemas: no se toca.' : ' con problemas: no se tocan.') : '');
    $('r-hacer').textContent = copias ? (n > 1 ? 'Guardar ' + n + ' copias' : 'Guardar copia') : 'Renombrar' + (n ? ' ' + cuantos(n) : '');
    $('r-hacer').disabled = !n;
    $('r-deshacer').hidden = !hechos.length;
    $('r-compartir').hidden = !copias || !sePuedeCompartir(aCopiar());
    $('r-todos').disabled = $('r-ninguno').disabled = !vista.some(v => v.clase === 'cambia');
  }
  $('r-lista').onchange = e => {
    const k = clave(vista[e.target.dataset.i].a);
    if (e.target.checked) apagados.delete(k); else apagados.add(k);
    contar();
  };
  $('r-todos').onclick = () => { apagados.clear(); dibujar(); };
  $('r-ninguno').onclick = () => { vista.forEach(v => apagados.add(clave(v.a))); dibujar(); };

  /* ---------- elegir ---------- */
  function poner(que, datos) {
    ({ raiz = null, archivos, usados = new Map(), nota = '' } = datos);
    origen = que; apagados = new Set(); hechos = [];
    archivos.sort(porNombre);
    $('r-filtros').hidden = false;
    $('r-cajasub').hidden = que !== 'carpeta';
    $('r-origen').textContent = (que === 'copias' ? cuantos(archivos.length) + '. El original no cambia: se guarda una copia con el nombre nuevo.'
      : que === 'sueltos' ? cuantos(archivos.length) + ' de la carpeta «' + raiz.name + '».'
      : 'Carpeta «' + raiz.name + '»: ' + cuantos(archivos.length) + '.') + nota;
    revisar();
  }
  const abrirCarpeta = dir => tarea('Buscando archivos…', async () => {
    const r = await recorrer(dir, $('r-sub').checked);
    poner('carpeta', { raiz: dir, archivos: r.archivos, usados: r.usados, nota: notaDe(r) });
  });
  const conCopias = lista => poner('copias', { archivos: lista.map(f => ({ nombre: f.name, ruta: '', archivo: f })) });

  // El navegador solo deja renombrar con permiso sobre la carpeta, así que hay que confirmarla.
  async function abrirSueltos(manijas) {
    if (!await preguntar({ titulo: 'Falta un paso', texto: 'Ahora confirmá la carpeta donde están esos archivos. Se abre en el lugar justo: solo tocá «Seleccionar carpeta».', si: 'Seguir' })) return;
    const dir = await elegirCarpeta(manijas[0]);
    if (!dir) return;
    await tarea('Buscando archivos…', async () => {
      const lista = [], carpetas = new Map(), afuera = [];
      for (const h of manijas) {
        const camino = await dir.resolve(h);
        if (!camino) { afuera.push(h.name); continue; }
        const ruta = camino.slice(0, -1).map(x => x + '/').join('');
        if (!carpetas.has(ruta)) {
          let d = dir;
          for (const p of camino.slice(0, -1)) d = await d.getDirectoryHandle(p);
          carpetas.set(ruta, { d, usados: (await recorrer(d, false)).usados.get('') });
        }
        lista.push({ dir: carpetas.get(ruta).d, nombre: h.name, ruta });
      }
      if (!lista.length) throw new Error('Esos archivos no están en la carpeta «' + dir.name + '». Probá de nuevo y elegí la carpeta donde están.');
      poner('sueltos', { raiz: dir, archivos: lista, usados: new Map([...carpetas].map(([r, c]) => [r, c.usados])) });
      if (afuera.length) return 'No están en esa carpeta y no se van a tocar:\n' + afuera.join('\n');
    });
  }

  const conError = fn => async (...x) => { if (trabajando) return; try { await fn(...x); } catch (e) { console.error(e); avisar(e.message); } };
  $('r-carpeta').hidden = !HAY_CARPETAS;
  if (!HAY_CARPETAS) $('r-archivos').classList.add('main');
  $('r-carpeta').onclick = conError(async () => { const d = await elegirCarpeta(); if (d) await abrirCarpeta(d); });
  $('r-archivos').onclick = conError(async () => {
    if (ANDROID || !HAY_CARPETAS) return $('r-entrada').click();
    let hs;
    try { hs = await showOpenFilePicker({ multiple: true }); } catch (e) { if (e.name === 'AbortError') return; throw new Error('El navegador no dejó abrir esos archivos.'); }
    await abrirSueltos(hs);
  });
  $('r-entrada').onchange = e => { const l = [...e.target.files]; e.target.value = ''; if (l.length) conCopias(l); };
  alSoltar.renombrar = conError(async (lista, manijas) => {
    const carpeta = manijas.find(h => h.kind === 'directory');
    if (carpeta) {
      if (manijas.length > 1) avisar('Arrastrá una sola carpeta por vez.');
      else await abrirCarpeta(carpeta);
    } else if (manijas.length && HAY_CARPETAS) await abrirSueltos(manijas);
    else if (lista.length) conCopias(lista);
  });
  $('r-sub').onchange = () => { if (origen === 'carpeta') abrirCarpeta(raiz); };

  /* ---------- opciones ---------- */
  $('r-modo').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    modo = b.dataset.m; marcar(b, $('r-modo'));
    $('r-rotulo').textContent = { quitar: 'Texto para quitar', reemp: 'Texto que está ahora' }[modo] || 'Texto para agregar';
    $('r-texto').placeholder = { pre: 'OBRA 12 - ', suf: ' - revisado', quitar: 'Copia de ', reemp: '2025' }[modo];
    $('r-por').placeholder = '2026';
    $('r-cajapor').hidden = modo !== 'reemp';
    revisar();
  };
  let espera;
  for (const id of ['r-texto', 'r-por', 'r-tipos']) $(id).oninput = () => { clearTimeout(espera); espera = setTimeout(revisar, 200); };
  $('r-limpiar').onchange = revisar;

  /* ---------- hacer y deshacer ---------- */
  async function cambiarNombre(dir, viejo, nuevo) {
    const soloLetras = igualar(viejo) === igualar(nuevo);
    if (!soloLetras && await existe(dir, nuevo)) throw new Error('ya hay un archivo con ese nombre');
    const h = await dir.getFileHandle(viejo);
    if (h.move) {
      try { await h.move(nuevo); return; }
      catch (e) { if (!/^(NotSupportedError|TypeError)$/.test(e.name)) throw e; }
    }
    // Donde no se puede cambiar el nombre directo (algunos Android) se copia y recién después se borra el original.
    if (soloLetras) throw new Error('este equipo no permite cambiar solo mayúsculas');
    await escribir(dir, nuevo, await h.getFile());
    await dir.removeEntry(viejo);
  }
  const motivo = e => ({ NoModificationAllowedError: 'está abierto en otro programa', NotFoundError: 'ya no está', NotAllowedError: 'sin permiso', InvalidStateError: 'cambió mientras tanto' }[e.name]
    || (e.name === 'Error' ? e.message : 'no se pudo'));

  async function aplicar(lista) {
    const bien = [], mal = [];
    for (const { a, a: { dir, ruta }, nuevo } of lista) {
      const viejo = a.nombre;
      try {
        await cambiarNombre(dir, viejo, nuevo);
        a.nombre = nuevo;
        const u = usados.get(ruta); u.delete(igualar(viejo)); u.add(igualar(nuevo));
        bien.push({ a, nuevo: viejo });
      } catch (e) { console.warn(viejo, e); mal.push(viejo + ': ' + motivo(e)); }
      if ((bien.length + mal.length) % 20 === 0) avisar('Van ' + (bien.length + mal.length) + ' de ' + lista.length + '…', true);
    }
    return { bien, mal };
  }
  const resumen = (texto, mal) => texto + (mal.length ? '\nNo se pudo con ' + cuantos(mal.length) + ':\n' + mal.slice(0, 8).join('\n') + (mal.length > 8 ? '\ny ' + (mal.length - 8) + ' más.' : '') : '');
  const aCopiar = () => van().map(v => ({ nombre: v.nuevo, blob: v.a.archivo }));

  $('r-hacer').onclick = conError(async () => {
    clearTimeout(espera); revisar();
    const lista = van();
    if (!lista.length) return;
    if (origen === 'copias') return tarea('Guardando…', () => guardarVarios(aCopiar(), 'Renombrados'));
    if (!await preguntar({ titulo: 'Renombrar ' + cuantos(lista.length), texto: 'Por ejemplo:\n«' + lista[0].a.nombre + '»\nva a quedar\n«' + lista[0].nuevo + '»\n\nDespués lo podés deshacer.', si: 'Renombrar' })) return;
    if (!await conPermiso(raiz)) return avisar('Sin permiso para modificar la carpeta no se puede renombrar.');
    await tarea('Renombrando…', async () => {
      const { bien, mal } = await aplicar(lista);
      if (bien.length) hechos.push(bien);
      revisar();
      return resumen((bien.length === 1 ? '1 archivo renombrado.' : cuantos(bien.length) + ' renombrados.'), mal);
    });
  });
  $('r-compartir').onclick = () => tarea('Preparando…', () => compartir(aCopiar()));
  $('r-deshacer').onclick = conError(async () => {
    const lote = hechos.at(-1);
    if (!lote || !await preguntar({ titulo: 'Deshacer', texto: cuantos(lote.length) + (lote.length === 1 ? ' vuelve' : ' vuelven') + ' al nombre anterior.', si: 'Deshacer' })) return;
    await tarea('Deshaciendo…', async () => {
      const { bien, mal } = await aplicar([...lote].reverse());
      const vueltos = new Set(bien.map(x => x.a)), quedan = lote.filter(x => !vueltos.has(x.a));
      hechos.pop();
      if (quedan.length) hechos.push(quedan);
      revisar();
      return resumen((bien.length === 1 ? '1 archivo volvió' : cuantos(bien.length) + ' volvieron') + ' al nombre anterior.', mal);
    });
  });
})();
