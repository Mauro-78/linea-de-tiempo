// El cuadro para escribir una nota. Lo usan la app Notas y el Mapa de Cuba, así que se arma solo, sin nada en la página.
// Guarda mientras se escribe: no hay botón de guardar.
const Nota = (() => {
  const { crear } = Portal;
  const DIBUJOS = {
    fijar: '<path d="M9 3h6l-1 6 4 4v2H6v-2l4-4zM12 15v6"/>', archivar: '<path d="M4 4h16v5H4zM6 9v11h12V9M10 13h4"/>', desarchivar: '<path d="M4 4h16v5H4zM6 9v11h12V9M12 18v-6M9.500 14.500 12 12l2.500 2.500"/>',
    borrar: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>', cerrar: '<path d="M6 6l12 12M18 6 6 18"/>', clip: '<path d="M20 11l-8.500 8.500a5 5 0 0 1-7-7L13 4a3.500 3.500 0 0 1 5 5l-8.500 8.500a2 2 0 0 1-3-3L14 7"/>',
    foto: '<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13.500" r="3.500"/>', lista: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.500" cy="6" r=".8"/><circle cx="4.500" cy="12" r=".8"/><circle cx="4.500" cy="18" r=".8"/>',
    numeros: '<path d="M10 6h10M10 12h10M10 18h10M3.500 5 5 4v5M3.500 14.500c0-2 3-2 3 0 0 1.500-3 2.500-3 4.500h3"/>', deshacer: '<path d="M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3"/>', rehacer: '<path d="m16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h3"/>',
    tarea: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>', lugar: '<path d="M12 21s7-6.500 7-12a7 7 0 0 0-14 0c0 5.500 7 12 7 12z"/><circle cx="12" cy="9" r="2.500"/>'
  };
  const dibujo = d => { const s = crear('span', { className: 'n-dibujo', innerHTML: `<svg viewBox="0 0 24 24">${DIBUJOS[d]}</svg>` }); s.setAttribute('aria-hidden', 'true'); return s; };
  const boton = (texto, alTocar, className = 'n-btn') => crear('button', { type: 'button', className, textContent: texto, onclick: alTocar });
  function icono(d, texto, alTocar, className = 'n-ico') {
    const b = crear('button', { type: 'button', className, title: texto, onclick: alTocar }, dibujo(d));
    b.setAttribute('aria-label', texto);
    return b;
  }
  const nombrar = (e, texto) => { e.setAttribute('aria-label', texto); return e; };
  const hoy = () => new Date().toLocaleDateString('sv');
  const COLORES = { ambar: 'Ámbar', verde: 'Verde', azul: 'Azul', rojo: 'Rojo', naranja: 'Naranja', rosa: 'Rosa', turquesa: 'Turquesa', marron: 'Marrón', gris: 'Gris' };

  /* ---------- texto con formato ---------- */
  // De lo que se escribe o se pega solo quedan estas etiquetas, sin ningún atributo.
  const VALEN = { P: 'p', DIV: 'p', B: 'b', STRONG: 'b', I: 'i', EM: 'i', H1: 'h3', H2: 'h3', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', UL: 'ul', OL: 'ol', LI: 'li', BR: 'br' };
  const NADA = ['SCRIPT', 'STYLE', 'TITLE', 'HEAD', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'SVG', 'MATH'];
  function limpio(html) {
    const queda = document.createDocumentFragment();
    const pasar = (de, a) => {
      for (const n of de.childNodes) {
        if (n.nodeType === 3) a.append(n.data);
        if (n.nodeType !== 1 || NADA.includes(n.tagName.toUpperCase())) continue;
        const va = VALEN[n.tagName];
        if (!va) { pasar(n, a); continue; }
        const e = document.createElement(va);
        pasar(n, e);
        if (va === 'br' || e.hasChildNodes()) a.append(e);
      }
    };
    pasar(new DOMParser().parseFromString(html || '', 'text/html').body, queda);
    return queda;
  }
  const aTexto = html => crear('div', {}, limpio(html)).innerHTML;
  // Sin formato, para buscar y para mostrar el comienzo.
  function llano(html) {
    const e = crear('div', {}, limpio(html));
    for (const x of e.querySelectorAll('p,h3,li,br')) { x.before('\n'); x.after('\n'); }
    return e.textContent.replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  }
  const tituloDe = n => n.titulo || llano(n.texto).split('\n')[0].slice(0, 80) || n.tareas.find(t => t.texto)?.texto || n.adjuntos[0]?.nombre || 'Nota sin título';

  const fecha = f => new Date(f.length === 10 ? f + 'T00:00' : f).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', ...(f.slice(0, 4) === hoy().slice(0, 4) ? {} : { year: 'numeric' }) });
  function vence(t) {
    const dias = Math.round((new Date(t.vence + 'T00:00') - new Date(hoy() + 'T00:00')) / 864e5);
    return { dias, texto: dias < 0 ? `Venció el ${fecha(t.vence)}` : dias === 0 ? 'Vence hoy' : dias === 1 ? 'Vence mañana' : `Vence el ${fecha(t.vence)}` };
  }

  /* ---------- cuadros chicos ---------- */
  function cuadro(titulo, className = '') {
    const d = crear('dialog', { className: 'n-cuadro ' + className }), cuerpo = crear('div', { className: 'n-cuerpo' });
    const encabezado = crear('h2', { textContent: titulo });
    d.append(crear('header', {}, encabezado, icono('cerrar', 'Cerrar', () => d.close())), cuerpo);
    d.setAttribute('aria-label', titulo);
    d.onclick = e => { if (e.target === d) d.close(); };
    d.addEventListener('close', e => { if (e.target === d) d.remove(); });
    document.body.append(d);
    d.showModal();
    return { d, cuerpo };
  }
  function preguntar(pregunta, si) {
    return new Promise(bien => {
      const { d, cuerpo } = cuadro('Confirmar', 'chico');
      let va = false;
      cuerpo.append(crear('p', { textContent: pregunta }), crear('div', { className: 'n-fila' },
        boton('Cancelar', () => d.close()), boton(si, () => { va = true; d.close(); }, 'p-btn')));
      d.addEventListener('close', () => bien(va));
    });
  }
  // Devuelve el lugar elegido, o null.
  function elegirLugar(titulo, yaEstan = []) {
    return new Promise(bien => {
      const { d, cuerpo } = cuadro(titulo), lista = crear('ul', { className: 'n-lista' });
      let elegido = null;
      const texto = nombrar(crear('input', { type: 'search', className: 'n-campo', placeholder: 'AH, KH, hospedaje, provincia o FR', autocomplete: 'off' }), 'Buscar un lugar');
      const pintar = () => {
        const hay = Lugares.buscar(texto.value).filter(l => !yaEstan.includes(l.c));
        lista.replaceChildren(...hay.slice(0, 60).map(l => crear('li', {}, crear('button', { type: 'button', className: 'n-item', onclick: () => { elegido = l; d.close(); } },
          l.nombre, crear('small', { textContent: Lugares.detalle(l) })))));
        if (!hay.length) lista.append(crear('li', { textContent: Lugares.provincias().length ? 'No hay ningún lugar con ese nombre.' : 'Todavía no se cargaron los lugares. Conectate a internet una vez.' }));
        else if (!texto.value) lista.append(crear('li', { className: 'n-chico', textContent: 'Para encontrar un AH, un KH o un hospedaje, escribí parte de su nombre o su código.' }));
      };
      texto.oninput = pintar;
      cuerpo.append(texto, lista);
      pintar();
      texto.focus();
      d.addEventListener('close', () => bien(elegido));
    });
  }

  /* ---------- etiquetas ---------- */
  const etiquetas = () => Notas.todas('etiqueta').sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  function ficha(nombre, color, ...mas) {
    const c = crear('span', { className: 'n-ficha' }, ...(color ? [crear('i', { className: 'n-color' })] : []), nombre, ...mas);
    if (color) c.firstChild.dataset.color = color;
    return c;
  }
  // elegidas: función con las de la nota, o null si se abre solo para ordenarlas. alTocar(id) pone o saca una.
  function cuadroEtiquetas(elegidas, alTocar) {
    const { d, cuerpo } = cuadro('Etiquetas');
    const lista = crear('ul', { className: 'n-lista' }), aviso = crear('p', { className: 'n-aviso' });
    aviso.setAttribute('role', 'status');
    let editando = null;
    const repetida = (nombre, id) => etiquetas().some(e => e.id !== id && Hospedaje.llano(e.nombre) === Hospedaje.llano(nombre));
    function formulario(e, alListo) {
      let color = e?.color || Object.keys(COLORES).find(c => !etiquetas().some(x => x.color === c)) || 'ambar';
      const nombre = nombrar(crear('input', { className: 'n-campo', value: e?.nombre || '', placeholder: 'Nombre de la etiqueta', maxLength: 40, autocomplete: 'off' }), 'Nombre de la etiqueta');
      const colores = crear('div', { className: 'n-colores' }, ...Object.entries(COLORES).map(([c, t]) => {
        const b = nombrar(crear('button', { type: 'button', title: t, onclick: () => { color = c; for (const o of colores.children) o.setAttribute('aria-pressed', o === b); } }, crear('i', { className: 'n-color' })), t);
        b.firstChild.dataset.color = c;
        b.setAttribute('aria-pressed', c === color);
        return b;
      }));
      const f = crear('form', { className: 'n-etiqueta' }, nombre, colores, crear('div', { className: 'n-fila' },
        ...(e ? [boton('Borrar', async () => {
          if (!await preguntar(`¿Borrar la etiqueta «${e.nombre}»? Las notas que la tienen no se borran: solo la pierden.`, 'Borrar')) return;
          await Notas.borrar(e.id);
          alListo();
        }), boton('Cancelar', () => alListo())] : []), crear('button', { className: 'p-btn', textContent: e ? 'Guardar' : 'Crear' })));
      f.onsubmit = ev => {
        ev.preventDefault();
        const t = nombre.value.trim().replace(/\s+/g, ' ');
        aviso.textContent = !t ? 'Escribí un nombre.' : repetida(t, e?.id) ? 'Ya hay una etiqueta con ese nombre.' : '';
        if (aviso.textContent) return;
        const id = e?.id || crypto.randomUUID();
        Notas.guardar(id, { nombre: t, color }, 'etiqueta');
        if (!e && alTocar) alTocar(id);
        alListo();
      };
      return f;
    }
    function pintar() {
      lista.replaceChildren(...etiquetas().map(e => {
        if (editando === e.id) return crear('li', {}, formulario(e, () => { editando = null; pintar(); }));
        const cambiar = nombrar(boton('Cambiar', () => { editando = e.id; pintar(); lista.querySelector('input').focus(); }), 'Cambiar la etiqueta ' + e.nombre);
        if (!alTocar) return crear('li', { className: 'n-renglon' }, ficha(e.nombre, e.color), cambiar);
        const b = crear('button', { type: 'button', className: 'n-item tilde', onclick: () => { alTocar(e.id); pintar(); } }, ficha(e.nombre, e.color));
        b.setAttribute('aria-pressed', elegidas().includes(e.id));
        return crear('li', { className: 'n-renglon' }, b, cambiar);
      }));
      nueva.replaceChildren(crear('h3', { textContent: 'Nueva etiqueta' }), formulario(null, pintar));
      nueva.hidden = !!editando;
    }
    const nueva = crear('div');
    cuerpo.append(lista, aviso, nueva);
    pintar();
    return d;
  }

  /* ---------- adjuntos ---------- */
  const peso = n => n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1024 / 1024).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' MB';
  // Las fotos se achican a 1800 puntos de lado. Si no se puede abrir o no conviene, va el archivo como está.
  async function achicar(archivo) {
    if (!/^image\/(jpeg|png|webp|bmp|heic|heif|avif)$/.test(archivo.type)) return archivo;
    let img;
    try { img = await createImageBitmap(archivo, { imageOrientation: 'from-image' }); } catch (e) { return archivo; }
    const escala = Math.min(1, 1800 / Math.max(img.width, img.height));
    const c = crear('canvas', { width: Math.round(img.width * escala), height: Math.round(img.height * escala) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    img.close();
    const chica = await new Promise(r => c.toBlob(r, 'image/webp', .82));
    return chica?.type === 'image/webp' && chica.size < archivo.size ? chica : archivo;
  }
  const esImagen = a => /^image\//.test(a.tipo);
  function bajar(blob, nombre) {
    const a = crear('a', { href: URL.createObjectURL(blob), download: nombre });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  /* ---------- la nota abierta ---------- */
  let abierta = null; // { id, inicial, d, … }
  function abrir(id, inicial = {}) {
    if (abierta) abierta.d.close();
    id ||= crypto.randomUUID();
    const vacia = { titulo: '', texto: '', tareas: [], adjuntos: [], lugares: [], etiquetas: [], fijada: false, archivada: false, borrada: null, otra: null, ...inicial };
    const nota = () => Notas.una(id) || vacia;
    const d = crear('dialog', { className: 'n-nota' });
    d.setAttribute('aria-label', 'Nota');
    let existia = !!Notas.una(id), urls = [], cerrada = false;

    const estado = crear('p', { className: 'n-estado' }), aviso = crear('p', { className: 'n-aviso' });
    estado.setAttribute('role', 'status');
    aviso.setAttribute('role', 'alert');
    const poner = cambios => {
      existia = true;
      return Notas.guardar(id, Notas.una(id) ? cambios : { ...inicial, ...cambios });
    };

    // Título y texto
    const titulo = nombrar(crear('textarea', { className: 'n-titulo', rows: 1, placeholder: 'Título', maxLength: 300 }), 'Título');
    titulo.oninput = () => { if (titulo.value.includes('\n')) titulo.value = titulo.value.replace(/\n+/g, ' '); alto(titulo); poner({ titulo: titulo.value.trim() }); };
    titulo.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); texto.focus(); } };
    const alto = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };
    const texto = nombrar(crear('div', { className: 'n-texto', contentEditable: 'true' }), 'Texto de la nota');
    texto.setAttribute('role', 'textbox');
    texto.setAttribute('aria-multiline', 'true');
    texto.dataset.vacio = 'Escribí acá…';
    const vacio = () => texto.classList.toggle('vacio', !texto.textContent.trim() && !texto.querySelector('ul,ol,h3'));
    const leerTexto = () => { const t = aTexto(texto.innerHTML); return llano(t) ? t : ''; };
    texto.oninput = () => { vacio(); poner({ texto: leerTexto() }); };
    const orden = (cual, valor) => { texto.focus(); document.execCommand(cual, false, valor); marcar(); };
    texto.onpaste = e => {
      e.preventDefault();
      const c = e.clipboardData;
      const html = c.getData('text/html'), plano = c.getData('text/plain');
      if (!html && !plano && c.files.length) return sumarArchivos([...c.files]);
      if (html) document.execCommand('insertHTML', false, aTexto(html)); else document.execCommand('insertText', false, plano);
    };
    const enTitulo = () => /^h/i.test(document.queryCommandValue('formatBlock'));
    const herramientas = [
      ['Título', () => orden('formatBlock', enTitulo() ? 'p' : 'h3'), enTitulo, 'T'],
      ['Negrita', () => orden('bold'), () => document.queryCommandState('bold'), 'N'],
      ['Cursiva', () => orden('italic'), () => document.queryCommandState('italic'), 'C'],
      ['Lista', () => orden('insertUnorderedList'), () => document.queryCommandState('insertUnorderedList'), 'lista'],
      ['Lista con números', () => orden('insertOrderedList'), () => document.queryCommandState('insertOrderedList'), 'numeros'],
      ['Deshacer', () => orden('undo'), null, 'deshacer'], ['Rehacer', () => orden('redo'), null, 'rehacer']
    ].map(([t, hacer, activo, cara]) => {
      const b = DIBUJOS[cara] ? icono(cara, t, hacer) : nombrar(crear('button', { type: 'button', className: 'n-ico letra ' + cara, title: t, textContent: cara, onclick: hacer }), t);
      b.onpointerdown = b.onmousedown = e => e.preventDefault(); // no se pierde lo que está elegido en el texto
      return { b, activo };
    });
    const marcar = () => {
      const aca = texto.contains(document.getSelection()?.anchorNode);
      for (const h of herramientas) if (h.activo) h.b.setAttribute('aria-pressed', aca && !!h.activo());
    };
    document.addEventListener('selectionchange', marcar);
    const barra = nombrar(crear('div', { className: 'n-barra' }, ...herramientas.map(h => h.b)), 'Formato del texto');
    barra.setAttribute('role', 'toolbar');

    // Lugares y etiquetas
    const fichas = crear('div', { className: 'n-fichas' });
    const sacar = (que, alTocar) => icono('cerrar', 'Sacar ' + que, alTocar, 'n-sacar');
    function pintarFichas() {
      const n = nota();
      fichas.replaceChildren(
        ...n.lugares.map(l => { const f = ficha(Lugares.nombre(l), '', sacar(Lugares.nombre(l), () => poner({ lugares: nota().lugares.filter(o => o.c !== l.c) }))); f.prepend(dibujo('lugar')); return f; }),
        ...etiquetas().filter(e => n.etiquetas.includes(e.id)).map(e => ficha(e.nombre, e.color, sacar(e.nombre, () => poner({ etiquetas: nota().etiquetas.filter(o => o !== e.id) })))),
        boton('+ Lugar', async () => {
          const l = await elegirLugar('Unir la nota a un lugar', nota().lugares.map(o => o.c));
          if (l) poner({ lugares: [...nota().lugares, { c: l.c, n: l.nombre }] });
        }, 'n-mas'),
        boton('+ Etiqueta', () => cuadroEtiquetas(() => nota().etiquetas, e => {
          const van = nota().etiquetas;
          poner({ etiquetas: van.includes(e) ? van.filter(o => o !== e) : [...van, e] });
        }), 'n-mas'));
    }

    // Tareas
    const tareas = crear('ul', { className: 'n-tareas' });
    const cambiarTarea = (t, c) => poner({ tareas: nota().tareas.map(o => o.id === t.id ? { ...o, ...c } : o) });
    function sumarTarea(despuesDe) {
      const van = [...nota().tareas], nueva = { id: crypto.randomUUID(), texto: '', hecha: false, vence: '' };
      van.splice(despuesDe ? van.findIndex(t => t.id === despuesDe) + 1 : van.length, 0, nueva);
      poner({ tareas: van });
      pintarTareas();
      tareas.querySelector(`[data-id="${nueva.id}"] textarea`).focus();
    }
    function quitarTarea(t, irA) {
      poner({ tareas: nota().tareas.filter(o => o.id !== t.id) });
      pintarTareas();
      (irA && tareas.querySelector(`[data-id="${irA}"] textarea`) || masTarea).focus();
    }
    let tareasEran = '';
    function pintarTareas() {
      const van = nota().tareas;
      tareasEran = JSON.stringify(van);
      tareas.replaceChildren(...van.map((t, i) => {
        const tilde = nombrar(crear('input', { type: 'checkbox', checked: t.hecha, onchange: () => { cambiarTarea(t, { hecha: tilde.checked }); li.classList.toggle('hecha', tilde.checked); decir(); } }), 'Hecha: ' + (t.texto || 'tarea sin escribir'));
        const que = nombrar(crear('textarea', { rows: 1, value: t.texto, placeholder: 'Qué hay que hacer' }), 'Tarea');
        que.oninput = () => { if (que.value.includes('\n')) que.value = que.value.replace(/\n+/g, ' '); alto(que); cambiarTarea(t, { texto: que.value }); tilde.setAttribute('aria-label', 'Hecha: ' + que.value); };
        que.onkeydown = e => {
          if (e.isComposing) return;
          if (e.key === 'Enter') { e.preventDefault(); sumarTarea(t.id); }
          if (e.key === 'Backspace' && !que.value) { e.preventDefault(); quitarTarea(t, van[i - 1]?.id); }
        };
        const cuando = nombrar(crear('input', { type: 'date', value: t.vence, min: '2000-01-01', max: '2099-12-31' }), 'Fecha límite');
        cuando.onchange = () => { cambiarTarea(t, { vence: cuando.value }); decir(); };
        const dice = crear('span');
        const decir = () => {
          const o = nota().tareas.find(x => x.id === t.id), v = o?.vence && !o.hecha ? vence(o) : null;
          dice.textContent = v?.texto || (o?.vence ? '' : 'Sin fecha límite');
          dice.className = v?.dias < 0 ? 'vencida' : v?.dias === 0 ? 'hoy' : '';
        };
        const li = crear('li', { className: t.hecha ? 'hecha' : '' }, crear('label', { className: 'n-tilde' }, tilde), que, icono('cerrar', 'Quitar la tarea', () => quitarTarea(t), 'n-ico plano'), crear('div', { className: 'n-vence' }, cuando, dice));
        li.dataset.id = t.id;
        decir();
        return li;
      }));
      if (d.open) tareas.querySelectorAll('textarea').forEach(alto);
    }
    const masTarea = boton('+ Tarea', () => sumarTarea(), 'n-mas');

    // Adjuntos
    const adjuntos = crear('ul', { className: 'n-adjuntos' });
    let adjuntosEran = null;
    function pintarAdjuntos() {
      const van = nota().adjuntos, clave = van.map(a => a.id).join();
      if (clave === adjuntosEran) return;
      adjuntosEran = clave;
      urls.forEach(URL.revokeObjectURL);
      urls = [];
      adjuntos.replaceChildren(...van.map(a => {
        const cara = crear('span', { className: 'n-cara' }, esImagen(a) ? '' : dibujo('clip'));
        if (esImagen(a)) Notas.archivo(id, a.id).then(b => {
          if (cerrada || !cara.isConnected) return;
          const u = URL.createObjectURL(b);
          urls.push(u);
          const img = crear('img', { src: u, alt: '', onerror: () => img.replaceWith(dibujo('clip')) });
          cara.append(img);
        }).catch(() => cara.append(dibujo('foto')));
        const b = crear('button', { type: 'button', className: 'n-adjunto', onclick: () => verAdjunto(a) }, cara, crear('span', { className: 'n-nombre' }, a.nombre, crear('small', { textContent: peso(a.peso) })));
        return crear('li', {}, b, icono('cerrar', 'Quitar ' + a.nombre, async () => {
          if (await preguntar(`¿Quitar «${a.nombre}» de esta nota? No se puede recuperar.`, 'Quitar')) poner({ adjuntos: nota().adjuntos.filter(o => o.id !== a.id) });
        }, 'n-ico plano'));
      }));
    }
    async function verAdjunto(a) {
      aviso.textContent = '';
      let blob;
      try { blob = await Notas.archivo(id, a.id); } catch (e) {
        console.warn('Adjunto', e);
        aviso.textContent = navigator.onLine ? `No se pudo abrir «${a.nombre}». Probá de nuevo en un momento.` : `«${a.nombre}» todavía no está en este equipo. Conectate a internet para abrirlo.`;
        return;
      }
      // Solo las imágenes y los PDF se abren acá. Lo demás se descarga: una página web adjunta no tiene que correr adentro del portal.
      if (a.tipo === 'application/pdf') {
        const u = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
        if (window.open(u, '_blank')) setTimeout(() => URL.revokeObjectURL(u), 600000); else bajar(blob, a.nombre);
      } else if (esImagen(a)) {
        const { d: v, cuerpo } = cuadro(a.nombre, 'grande'), u = URL.createObjectURL(blob);
        const img = crear('img', { src: u, alt: a.nombre }), grande = crear('button', { type: 'button', className: 'n-ver', title: 'Tocá para agrandar o achicar', onclick: () => grande.classList.toggle('cerca') }, img);
        cuerpo.append(crear('div', { className: 'n-visor' }, grande), crear('div', { className: 'n-fila' }, boton('Descargar', () => bajar(blob, a.nombre))));
        v.addEventListener('close', () => URL.revokeObjectURL(u));
      } else bajar(blob, a.nombre);
    }
    async function sumarArchivos(archivos) {
      const malos = [], nuevos = [];
      aviso.textContent = archivos.length > 1 ? 'Guardando los adjuntos…' : 'Guardando el adjunto…';
      for (const f of archivos) {
        try {
          const blob = await achicar(f);
          if (blob.size > Notas.TOPE) { malos.push(`«${f.name}» pesa ${peso(blob.size)}: el máximo es 20 MB.`); continue; }
          const a = { id: crypto.randomUUID(), nombre: blob === f ? f.name || 'archivo' : (f.name || 'foto').replace(/\.[^.]*$/, '') + '.webp', tipo: blob.type || 'application/octet-stream', peso: blob.size };
          await Notas.adjuntar(id, a.id, blob);
          nuevos.push(a);
        } catch (e) { console.warn('Adjuntar', e); malos.push(`No se pudo guardar «${f.name}» en este equipo. Liberá espacio y probá de nuevo.`); }
      }
      if (nuevos.length) poner({ adjuntos: [...nota().adjuntos, ...nuevos] });
      aviso.textContent = malos.join(' ');
    }
    const elegir = (mas = {}) => crear('input', { type: 'file', hidden: true, onchange: e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) sumarArchivos(f); }, ...mas });
    const deArchivos = elegir({ multiple: true }), deCamara = elegir({ accept: 'image/*' });
    deCamara.setAttribute('capture', 'environment');
    const camara = crear('button', { type: 'button', className: 'n-mas', onclick: () => deCamara.click() }, dibujo('foto'), 'Sacar foto');
    camara.hidden = !matchMedia('(any-pointer: coarse)').matches;
    d.ondragover = e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); };
    d.ondrop = e => { if (e.dataTransfer.files.length) { e.preventDefault(); sumarArchivos([...e.dataTransfer.files]); } };

    // Si se cambió en dos equipos a la vez, acá se elige.
    const otra = crear('section', { className: 'n-otra' });
    function pintarOtra() {
      const o = nota().otra;
      otra.hidden = !o;
      if (!o) return otra.replaceChildren();
      otra.replaceChildren(crear('h3', { textContent: 'Esta nota se cambió en dos equipos' }), crear('p', { textContent: 'Arriba quedó una versión y esta es la otra:' }),
        crear('div', { className: 'n-version' }, ...(o.titulo ? [crear('b', { textContent: o.titulo })] : []), limpio(o.texto)), crear('div', { className: 'n-fila' },
          boton('Dejar la de arriba', () => poner({ otra: null })),
          boton('Usar esta', () => poner({ titulo: o.titulo || nota().titulo, texto: o.texto || nota().texto, otra: null })),
          boton('Juntar las dos', () => poner({ texto: nota().texto + (o.titulo ? crear('h3', { textContent: o.titulo }).outerHTML : '') + o.texto, otra: null }), 'p-btn')));
    }

    // Encabezado
    const listo = boton('Listo', () => d.close(), 'p-btn');
    const fijar = icono('fijar', '', () => poner({ fijada: !nota().fijada }));
    const archivar = icono('archivar', '', () => { const si = !nota().archivada; poner({ archivada: si, ...(si ? { fijada: false } : {}) }); if (si) d.close(); });
    const tirar = icono('borrar', 'Mandar a la papelera', () => { if (Notas.una(id)) poner({ borrada: new Date().toISOString(), fijada: false }); d.close(); });
    const enPapelera = crear('div', { className: 'n-otra' }, crear('p', { textContent: 'Está en la papelera. Para cambiarla, recuperala.' }), crear('div', { className: 'n-fila' },
      boton('Borrar para siempre', async () => { if (await borrarSiempre([nota()])) d.close(); }), boton('Recuperar', () => poner({ borrada: null }), 'p-btn')));
    const cuerpo = crear('div', { className: 'n-hoja' }, titulo, fichas, barra, texto, otra,
      crear('h3', { textContent: 'Tareas' }), tareas, masTarea,
      crear('h3', { textContent: 'Fotos y archivos' }), adjuntos, crear('div', { className: 'n-fichas' }, camara, crear('button', { type: 'button', className: 'n-mas', onclick: () => deArchivos.click() }, dibujo('clip'), 'Adjuntar'), deArchivos, deCamara));

    // Pone en pantalla lo que haya cambiado, sin tocar lo que ya está igual, para no perder el cursor.
    function pintar() {
      if (existia && !Notas.una(id)) return d.close(); // la borraron para siempre, o se cerró la sesión
      const n = nota();
      if (titulo.value.trim() !== n.titulo) { titulo.value = n.titulo; if (d.open) alto(titulo); }
      if (leerTexto() !== n.texto) texto.replaceChildren(limpio(n.texto));
      vacio();
      pintarFichas();
      if (JSON.stringify(n.tareas) !== tareasEran) {
        const enPantalla = [...tareas.children].map(li => [li.dataset.id, li.querySelector('textarea').value, li.querySelector('[type=checkbox]').checked, li.querySelector('[type=date]').value]);
        if (JSON.stringify(enPantalla) !== JSON.stringify(n.tareas.map(t => [t.id, t.texto, t.hecha, t.vence]))) pintarTareas(); else tareasEran = JSON.stringify(n.tareas);
      }
      pintarAdjuntos();
      pintarOtra();
      for (const [b, si, t] of [[fijar, n.fijada, n.fijada ? 'Dejar de fijar' : 'Fijar arriba'], [archivar, n.archivada, n.archivada ? 'Sacar del archivo' : 'Archivar']]) { b.setAttribute('aria-pressed', si); b.title = t; nombrar(b, t); }
      cuerpo.inert = !!n.borrada;
      enPapelera.hidden = !n.borrada;
      fijar.hidden = archivar.hidden = tirar.hidden = !!n.borrada;
      estado.textContent = Notas.falla ? 'No se pudo guardar en este equipo. Liberá espacio y no cierres la nota.' : !Notas.una(id) ? '' : n.pendiente ? (navigator.onLine ? 'Guardado en este equipo. Subiendo…' : 'Guardado en este equipo. Sube al volver internet.') : 'Guardado';
      estado.classList.toggle('mal', Notas.falla);
    }

    d.append(crear('header', {}, listo, estado, fijar, archivar, tirar), aviso, enPapelera, cuerpo);
    d.addEventListener('close', e => {
      if (e.target !== d) return;
      cerrada = true;
      abierta = null;
      urls.forEach(URL.revokeObjectURL);
      document.removeEventListener('selectionchange', marcar);
      d.remove();
      const n = Notas.una(id); // las tareas que quedaron sin escribir se quitan
      if (n?.tareas.some(t => !t.texto.trim()) && !n.borrada) poner({ tareas: n.tareas.filter(t => t.texto.trim()) });
    });
    abierta = { id, d, pintar };
    document.body.append(d);
    document.execCommand('defaultParagraphSeparator', false, 'p');
    pintar();
    d.showModal();
    alto(titulo);
    tareas.querySelectorAll('textarea').forEach(alto);
    if (existia) listo.focus(); else titulo.focus();
  }
  Notas.alCambiar(() => abierta?.pintar());

  async function borrarSiempre(notas) {
    const varias = notas.length > 1;
    if (!notas.length || !await preguntar(varias ? `¿Borrar para siempre las ${notas.length} notas de la papelera, con sus adjuntos? No se pueden recuperar.` : `¿Borrar para siempre «${tituloDe(notas[0])}», con sus adjuntos? No se puede recuperar.`, 'Borrar para siempre')) return false;
    for (const n of notas) Notas.borrar(n.id);
    return true;
  }

  return { abrir, tituloDe, llano, fecha, vence, ficha, dibujo, etiquetas, cuadroEtiquetas, elegirLugar, borrarSiempre, hoy };
})();
