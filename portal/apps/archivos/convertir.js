// Pasar de Word a PDF y de PDF a Word, sin que los archivos salgan del equipo.
(() => {
  const LIB = new URL('../../librerias/', location.href).href;
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  // Cada conversor se baja una sola vez. Los nombres de «copia» son los mismos que en sw.js.
  const MOTORES = {
    pdf: {
      copia: 'portal-a-pdf-1', carpeta: 'oficina/', tipos: ['docx', 'doc', 'docm', 'rtf', 'odt'], sale: '.pdf', mime: 'application/pdf',
      explica: 'Conserva encabezados, tablas, columnas e imágenes. Acepta .docx, .doc, .docm, .rtf y .odt.',
      partes: [['soffice.wasm.gz', 48600040], ['soffice.data.gz', 28465699], ['soffice.js', 444157], ['soffice.worker.js', 3221], ['trabajo.js', 110092]]
    },
    word: {
      copia: 'portal-a-word-1', carpeta: 'apdf/', tipos: ['pdf'], sale: '.docx', mime: DOCX,
      explica: 'Arma un Word para corregir, con párrafos, tablas e imágenes. Es aproximado: revisalo antes de usarlo. Los escaneos quedan como imagen.',
      partes: [['pymupdf-1.26.3-cp313-none-pyodide_2025_0_wasm32.whl', 17238377], ['opencv_python-4.11.0.86-cp313-cp313-pyodide_2025_0_wasm32.whl', 11775802],
        ['numpy-2.2.5-cp313-cp313-pyodide_2025_0_wasm32.whl', 11712032], ['pyodide.asm.wasm', 8632745], ['python_stdlib.zip', 2415942],
        ['lxml-5.4.0-cp313-cp313-pyodide_2025_0_wasm32.whl', 1692344], ['fonttools-4.56.0-py3-none-any.whl', 1089800], ['pyodide.asm.js', 1008996],
        ['python_docx-1.2.0-py3-none-any.whl', 252987], ['pdf2docx-0.5.8-py3-none-any.whl', 132015], ['pyodide-lock.json', 105248],
        ['typing_extensions-4.12.2-py3-none-any.whl', 37438], ['pyodide.js', 14682]]
    }
  };
  let modo = 'pdf', raiz = null, todos = [], items = [], cancelado = false;
  const M = () => MOTORES[modo];

  /* ---------- descarga del conversor ---------- */
  async function faltan(m) {
    const c = await caches.open(m.copia), r = [];
    for (const p of m.partes) if (!(await c.match(LIB + m.carpeta + p[0]))) r.push(p);
    return r;
  }
  const enMB = lista => Math.ceil(lista.reduce((s, p) => s + p[1], 0) / 1e6);
  async function bajar(m) {
    const c = await caches.open(m.copia), lista = await faltan(m), total = lista.reduce((s, p) => s + p[1], 0);
    let hecho = 0;
    for (const [nombre, peso] of lista) {
      const r = await fetch(LIB + m.carpeta + nombre).catch(() => null);
      if (!r?.ok) throw new Error('No se pudo bajar el conversor. Revisá internet y probá de nuevo.');
      const lector = r.body.getReader(), trozos = [];
      let van = 0;
      for (;;) {
        const { done, value } = await lector.read().catch(() => { throw new Error('Se cortó la descarga. Probá de nuevo: sigue desde donde quedó.'); });
        if (cancelado) { lector.cancel().catch(() => {}); throw new Error('Descarga cancelada.'); }
        if (done) break;
        trozos.push(value); van += value.length;
        avisar('Bajando el conversor, por única vez: ' + Math.min(99, Math.floor((hecho + van) / total * 100)) + ' %', true);
      }
      if (van !== peso) throw new Error('La descarga quedó incompleta. Probá de nuevo.');
      await c.put(LIB + m.carpeta + nombre, new Response(new Blob(trozos), { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } }))
        .catch(() => { throw new Error('No hay lugar en este equipo para guardar el conversor.'); });
      hecho += peso;
    }
  }
  async function verBajada() {
    const m = M(), f = await faltan(m).catch(() => []);
    if (m !== M()) return;
    $('c-bajar').hidden = !f.length;
    $('c-bajar').querySelector('p').textContent = 'La primera vez hay que bajar el conversor (' + enMB(f) + ' MB). Después anda sin internet.';
  }
  $('c-bajar').querySelector('button').onclick = () => tarea('Bajando el conversor…', async () => {
    cancelado = false;
    await bajar(M()); await verBajada();
    return 'Listo: ya podés convertir sin internet.';
  });

  /* ---------- los programas que convierten ---------- */
  function ayudante(crearTrabajo) {
    let t = null, numero = 0, pendiente = null;
    const cortar = motivo => { t?.terminate(); t = null; const p = pendiente; pendiente = null; p?.mal(new Error(motivo)); };
    return {
      cortar,
      pedir(datos, mover = [], maximo = 240000, alAvanzar = null) {
        if (!t) {
          t = crearTrabajo();
          t.onerror = e => { e.preventDefault?.(); cortar('falló el conversor'); };
          t.onmessage = ({ data }) => {
            if (!pendiente || data.id !== pendiente.id) return;
            if (data.type === 'progress') { pendiente.alAvanzar?.(data.progress); return; }
            const p = pendiente; pendiente = null;
            if (data.error || data.type === 'error') p.mal(new Error(data.error || 'no se pudo convertir')); else p.bien(data);
          };
        }
        const id = ++numero;
        return new Promise((bien, mal) => {
          const reloj = setTimeout(() => cortar('tardó demasiado'), maximo);
          pendiente = { id, alAvanzar, bien: x => { clearTimeout(reloj); bien(x); }, mal: x => { clearTimeout(reloj); mal(x); } };
          t.postMessage({ ...datos, id }, mover);
        });
      }
    };
  }
  const oficina = ayudante(() => new Worker('word-a-pdf-trabajo.js'));
  const lector = ayudante(() => new Worker('pdf-a-word-trabajo.js', { type: 'module' }));
  let oficinaLista = false;
  const apagar = motivo => { oficina.cortar(motivo); lector.cortar(motivo); oficinaLista = false; };

  // LibreOffice se queda esperando con un archivo dañado o con contraseña, así que se mira antes. Devuelve qué es de verdad.
  async function tipoReal(datos) {
    const inicio = String.fromCharCode(...datos.subarray(0, 5));
    if (inicio === '{\\rtf') return 'rtf';
    if (inicio.startsWith('\xd0\xcf\x11\xe0')) {
      const texto = new TextDecoder('utf-16le').decode(datos.subarray(0, datos.length & ~1));
      if (texto.includes('EncryptedPackage')) throw new Error('tiene contraseña');
      return 'doc';
    }
    if (inicio.startsWith('PK')) {
      const z = await JSZip.loadAsync(datos).catch(() => { throw new Error('el archivo está dañado'); });
      if (z.file('content.xml')) {
        const lista = await z.file('META-INF/manifest.xml')?.async('string') || '';
        if (lista.includes('encryption-data')) throw new Error('tiene contraseña');
        return 'odt';
      }
      if (Object.keys(z.files).some(n => n.startsWith('word/'))) return 'docx';
    }
    throw new Error('no es un documento de Word, o está dañado');
  }
  // Cada tanto LibreOffice queda trabado en el último paso del arranque. Si pasa, se empieza de nuevo, esperando más cada vez.
  async function prenderOficina() {
    const o = LIB + 'oficina/soffice.';
    for (const espera of [8000, 15000, 30000, 90000]) {
      let reloj;
      const alAvanzar = p => { if (p?.phase === 'lok-init') reloj = setTimeout(() => oficina.cortar('trabado'), espera); };
      try {
        await oficina.pedir({ type: 'init', sofficeJs: o + 'js', sofficeWasm: o + 'wasm', sofficeData: o + 'data', sofficeWorkerJs: o + 'worker.js' }, [], 180000, alAvanzar);
        oficinaLista = true;
        return;
      } catch (e) {
        oficina.cortar('');
        if (cancelado) throw e;
        if (e.message !== 'trabado') break;
        console.warn('LibreOffice no arrancó; se prueba de nuevo');
      } finally { clearTimeout(reloj); }
    }
    throw Object.assign(new Error('Este equipo no pudo abrir el conversor: puede faltarle memoria. Cerrá otras apps y probá de nuevo, o hacelo en la PC.'), { frena: true });
  }
  async function aPdf(datos) {
    const tipo = await tipoReal(datos);
    if (!oficinaLista) await prenderOficina();
    try { return { salida: (await oficina.pedir({ type: 'convert', inputData: datos, inputExt: tipo, outputFormat: 'pdf' })).data, nota: '' }; }
    catch (e) { oficina.cortar(''); oficinaLista = false; throw new Error('no se pudo abrir: puede estar dañado o tener contraseña'); }
  }
  async function aWord(datos) {
    const r = await lector.pedir({ datos }, [datos.buffer]);
    const s = r.sinTexto.length, f = r.fallaron.length;
    return { salida: r.salida, nota: (f ? 'No se pudo pasar la página ' + r.fallaron.join(', ') + '. ' : '')
      + (s === r.total ? 'Es un escaneo: quedó como imagen, el texto no se puede editar.' : s ? 'Quedaron como imagen, por ser escaneos, las páginas: ' + r.sinTexto.join(', ') + '.' : '') };
  }

  /* ---------- lista ---------- */
  function listar() {
    items = todos.filter(a => M().tipos.includes(tipoDe(a.nombre)) && !/(^|\/)Convertidos\/$/.test(a.ruta))
      .map(a => ({ a, marcado: true, clase: '', dice: '', blob: null, sale: partir(a.nombre).base + M().sale }));
    dibujar();
  }
  const hechos = () => items.filter(i => i.blob);
  function dibujar() {
    $('c-caja').hidden = $('c-pie').hidden = !todos.length;
    $('c-lista').replaceChildren(...items.map((it, i) => {
      const c = crear('input', { type: 'checkbox', checked: it.marcado, disabled: trabajando });
      c.dataset.i = i;
      it.li = crear('li', {}, crear('label', {}, c, crear('div', {},
        ...(it.a.ruta ? [crear('small', { textContent: it.a.ruta })] : []), crear('span', { textContent: it.a.nombre }), it.dicho = crear('small'))));
      decir(it, it.clase, it.dice);
      return it.li;
    }));
    contar();
  }
  function decir(it, clase, dice) {
    it.clase = clase; it.dice = dice; it.li.className = clase; it.dicho.textContent = dice; it.dicho.hidden = !dice;
  }
  function contar() {
    const n = items.filter(i => i.marcado).length, otros = todos.filter(a => !M().tipos.includes(tipoDe(a.nombre)));
    const deOtro = otros.filter(a => MOTORES[modo === 'pdf' ? 'word' : 'pdf'].tipos.includes(tipoDe(a.nombre))).length;
    const que = modo === 'pdf' ? 'de Word' : 'PDF', cambio = modo === 'pdf' ? 'PDF a Word' : 'Word a PDF';
    $('c-cuenta').textContent = (items.length ? cuantos(items.length) + ' ' + que + ', ' + n + (n === 1 ? ' elegido.' : ' elegidos.') : 'No hay archivos ' + que + '.')
      + (deOtro ? ' Hay ' + deOtro + ' para «' + cambio + '»: cambialo arriba.' : '');
    const lista = raiz ? [] : hechos();
    $('c-hacer').textContent = 'Convertir' + (n ? ' ' + cuantos(n) : '');
    $('c-hacer').disabled = !n || trabajando;
    $('c-hacer').classList.toggle('main', !lista.length);
    $('c-guardar').hidden = !lista.length || trabajando;
    $('c-guardar').textContent = 'Guardar' + (lista.length > 1 ? ' ' + cuantos(lista.length) : '');
    $('c-compartir').hidden = trabajando || !sePuedeCompartir(paraSacar());
    $('c-cancelar').hidden = !trabajando;
    $('c-todos').disabled = $('c-ninguno').disabled = !items.length || trabajando;
  }
  $('c-lista').onchange = e => { items[e.target.dataset.i].marcado = e.target.checked; contar(); };
  $('c-todos').onclick = () => { items.forEach(i => { i.marcado = true; }); dibujar(); };
  $('c-ninguno').onclick = () => { items.forEach(i => { i.marcado = false; }); dibujar(); };

  function verModo(m) {
    modo = m;
    marcar($('c-modo').querySelector('[data-m=' + m + ']'), $('c-modo'));
    $('c-explica').textContent = M().explica;
    verBajada();
  }
  $('c-modo').onclick = async e => {
    const b = e.target.closest('button');
    if (!b || trabajando || b.dataset.m === modo) return;
    if (!await perder()) return;
    verModo(b.dataset.m); listar();
  };
  // Lo convertido y sin guardar vive solo en la pantalla.
  let sinGuardar = false;
  const perder = async () => !sinGuardar || await preguntar({ titulo: 'Falta guardar', texto: 'Hay archivos convertidos sin guardar. Si seguís, se pierden y hay que convertirlos de nuevo.', si: 'Seguir igual', no: 'Volver' });
  addEventListener('beforeunload', e => { if (sinGuardar) e.preventDefault(); });

  /* ---------- elegir ---------- */
  function poner(lista, dir = null, nota = '') {
    todos = lista.sort(porNombre); raiz = dir; sinGuardar = false;
    const cuenta = m => todos.filter(a => MOTORES[m].tipos.includes(tipoDe(a.nombre))).length;
    if (cuenta(modo) === 0 && cuenta(modo === 'pdf' ? 'word' : 'pdf')) verModo(modo === 'pdf' ? 'word' : 'pdf');
    $('c-opciones').hidden = !dir;
    $('c-origen').textContent = (dir ? 'Carpeta «' + dir.name + '». Se guardan ahí mismo; los originales no se tocan.' : 'Al terminar los guardás donde quieras.') + nota;
    listar();
  }
  const abrirCarpeta = dir => tarea('Buscando archivos…', async () => {
    const r = await recorrer(dir, $('c-sub').checked);
    const sirven = [...MOTORES.pdf.tipos, ...MOTORES.word.tipos];
    // «trabajando» sigue prendido mientras se busca: se dibuja apenas termina.
    setTimeout(() => poner(r.archivos.filter(a => sirven.includes(tipoDe(a.nombre))), dir, notaDe(r)));
  });
  const conError = fn => async (...x) => { if (trabajando) return; try { await fn(...x); } catch (e) { console.error(e); avisar(e.message); } };
  $('c-carpeta').hidden = !HAY_CARPETAS;
  $('c-carpeta').onclick = conError(async () => { if (!await perder()) return; const d = await elegirCarpeta(); if (d) await abrirCarpeta(d); });
  $('c-archivos').onclick = conError(async () => { if (await perder()) $('c-entrada').click(); });
  const conArchivos = lista => { if (lista.length) poner(lista.map(f => ({ nombre: f.name, ruta: '', archivo: f }))); };
  $('c-entrada').onchange = e => { const l = [...e.target.files]; e.target.value = ''; conArchivos(l); };
  $('c-sub').onchange = () => { if (raiz) abrirCarpeta(raiz); };
  alSoltar.convertir = conError(async (lista, manijas) => {
    if (!await perder()) return;
    const carpeta = manijas.find(h => h.kind === 'directory');
    if (carpeta) await abrirCarpeta(carpeta); else conArchivos(lista);
  });

  /* ---------- convertir ---------- */
  async function convertir() {
    const lista = items.filter(i => i.marcado), m = M(), quien = modo;
    if (!lista.length) return;
    if (quien === 'pdf' && !self.crossOriginIsolated) return avisar('Falta un paso: cerrá esta herramienta, volvé a abrirla desde el portal y probá de nuevo.');
    const f = await faltan(m);
    if (f.length && !await preguntar({ titulo: 'Bajar el conversor', texto: 'Hace falta bajar ' + enMB(f) + ' MB por única vez. Si estás con los datos del celular, conviene esperar a tener wifi. Tus archivos no se suben.', si: 'Bajar y convertir' })) return;
    if (raiz && !await conPermiso(raiz)) return avisar('Sin permiso para guardar en la carpeta no se puede seguir.');
    cancelado = false;
    await tarea('Preparando…', async () => {
      dibujar();
      let bien = 0, mal = 0;
      try {
        if (f.length) { await bajar(m); verBajada(); }
        for (const it of lista) decir(it, '', 'Esperando…');
        for (const [n, it] of lista.entries()) {
          if (cancelado) break;
          decir(it, '', 'Convirtiendo…');
          avisar((lista.length > 1 ? 'Convirtiendo ' + (n + 1) + ' de ' + lista.length : 'Convirtiendo') + '… ' + (n ? '' : 'El primero tarda un poco más.'), true);
          it.blob = null;
          try {
            const archivo = it.a.archivo || await (await it.a.dir.getFileHandle(it.a.nombre)).getFile();
            const datos = new Uint8Array(await archivo.arrayBuffer().catch(() => { throw new Error('no se pudo leer'); }));
            const r = quien === 'pdf' ? await aPdf(datos) : await aWord(datos);
            const blob = new Blob([r.salida], { type: m.mime });
            let donde = 'Listo para guardar.';
            if (raiz) {
              const dir = $('c-aparte').checked ? await it.a.dir.getDirectoryHandle('Convertidos', { create: true }) : it.a.dir;
              const nombre = await nombreLibre(dir, it.sale);
              await escribir(dir, nombre, blob);
              donde = 'Guardado: ' + nombre;
            } else { it.blob = blob; sinGuardar = true; }
            decir(it, 'listo', donde + (r.nota ? ' ' + r.nota : ''));
            it.marcado = false; bien++;
          } catch (e) {
            if (cancelado) break;
            console.warn(it.a.nombre, e);
            decir(it, 'mal', 'No se convirtió: ' + (e.frena ? 'faltó memoria' : e.name === 'Error' ? e.message : 'no se pudo leer o guardar'));
            mal++;
            if (e.frena) throw e;
          }
        }
      } finally {
        apagar('cancelado'); // libera la memoria
        for (const it of lista) if (/^(Esperando|Convirtiendo)…$/.test(it.dice)) decir(it, '', '');
        setTimeout(dibujar);
      }
      return (cancelado ? 'Cancelado. ' : '') + (bien || !mal ? (bien === 1 ? '1 archivo convertido.' : cuantos(bien) + ' convertidos.') : '')
        + (bien && !raiz ? ' Ahora guardalos.' : '') + (mal ? ' No se pudo con ' + cuantos(mal) + ': fijate en la lista.' : '');
    });
  }
  $('c-hacer').onclick = conError(convertir);
  $('c-cancelar').onclick = () => { cancelado = true; apagar('cancelado'); avisar('Cancelando…', true); };
  const paraSacar = () => raiz ? [] : hechos().map(i => ({ nombre: i.sale, blob: i.blob }));
  $('c-guardar').onclick = () => tarea('Guardando…', async () => {
    const r = await guardarVarios(paraSacar(), 'Convertidos');
    if (r) sinGuardar = false;
    return r;
  });
  $('c-compartir').onclick = () => tarea('Preparando…', () => compartir(paraSacar()));

  verModo('pdf');

  // Word a PDF necesita que la página la haya entregado la copia sin internet del portal. Si se entró directo, se recarga una vez.
  if (!self.crossOriginIsolated && 'serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then(() => {
      let antes = 0;
      try { antes = +sessionStorage.getItem('portal_recarga') || 0; sessionStorage.setItem('portal_recarga', Date.now()); } catch (e) { return; }
      if (Date.now() - antes > 60000 && !todos.length && $('r-filtros').hidden && !$('pregunta').open && !trabajando) location.reload();
    });
  }
})();
