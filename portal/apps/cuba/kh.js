// Los Salones del Reino (KH): cómo se leen del PDF de inspección (formulario DC-96) y cómo se guardan.
// Cada uno se reconoce por su número de Local de Reunión (LR), que no se repite. Sus datos son { campo: texto }.
// El PDF se lee en el equipo y no se sube a ningún lado: solo se guardan los datos.
const KH = (() => {
  const { crear } = Portal;
  const $ = id => document.getElementById(id);
  // Los campos, en el orden en que se muestran. Los de «PREGUNTAS» van en el orden del formulario, de la 5 a la 19.
  const PREGUNTAS = ['Seguimiento de la inspección anterior', 'Mantenimiento con programa', 'Voluntarios locales', 'Hace falta más formación', 'Revisada con la superintendencia',
    'Ficha de Historial y DC-97', 'Propiedad descrita y actualizada', 'Aprobación de la Sucursal', 'Ubicación segura', 'Instalaciones cómodas', 'Asientos aceptables',
    'Iluminación adecuada', 'Se escucha sin ruidos', 'Acorde con los alrededores', 'Da buena imagen'];
  const CAMPOS = [['nombre', 'Nombre'], ['whq', 'Código WHQ'], ['capacitador', 'Capacitador'], ['direccion', 'Dirección'], ['coordenadas', 'Coordenadas'], ['uso', 'Uso principal'],
    ['capacidad', 'Capacidad'], ['asistencia', 'Asistencia promedio'], ['congregaciones', 'Congregaciones'], ['auditorio', 'Capacidad y asistencia, como figura'],
    ['descripcion', 'Propiedad'], ['estado', 'Estado general'], ['intensivo', 'Necesita mantenimiento intensivo'],
    ['fecha', 'Fecha de inspección'], ['evaluado', 'Evaluado por'], ['seguimiento', 'Puntos para seguimiento'], ['seguridad', 'Puntos de seguridad sin marcar'],
    ...PREGUNTAS.map((t, i) => ['p' + (i + 5), t])];
  // Quién atiende hoy el salón. Mientras no se elija uno a mano, es el que hizo la evaluación; '' es que quedó sin nadie.
  // El PDF no lo trae: volver a cargarlo no cambia al que se eligió.
  const capacitador = d => d.capacitador ?? d.evaluado ?? '';
  const VARIOS = ['seguimiento', 'seguridad']; // un punto por renglón
  // La lista de control de seguridad, en el orden del formulario.
  const SEGURIDAD = ['Extintores en su lugar y con la revisión al día', 'Cocinas, electricidad y gas seguros', 'Salidas libres de obstáculos', 'Puertas de salida que abren fácil y hacia afuera',
    'Pinturas e inflamables al mínimo y en sus envases', 'Aire acondicionado y ventilación en buen estado y con mantenimiento', 'Bomba, turbina y calentador de agua en buen estado',
    'Escaleras y rampas antideslizantes y con barandillas', 'Suministros a mano para limpiar derrames', 'Alfombras en buen estado', 'Zonas exteriores de paso sin peligros', 'Superficies irregulares marcadas', 'Luz exterior adecuada',
    'Formularios DC-82 y DC-85 usados y bien llenados', 'Equipo necesario para las próximas tareas', 'Productos químicos guardados y lejos de los niños', 'Terreno libre de agujeros y cables',
    'Techos, desagües y canales en buen estado', 'Sin manchas de humedad', 'Inspección anual de termitas', 'Botiquín completo y sin vencer', 'Ventanas y puertas con cristal en buen estado', 'Puertas y cerraduras que funcionan', 'Medidas contra el vandalismo'];

  const limpio = t => String(t ?? '').replace(/\s+/g, ' ').trim();
  const codigoWHQ = t => String(t ?? '').match(/\b[A-Z]{3}\d{4}\b/)?.[0] || '';

  // Las coordenadas como las escriben: con punto o coma decimal, en grados y minutos, o sin el menos de la longitud
  // (Cuba está toda al oeste). Devuelve «22.742239, -82.961763», o lo mismo que vino si no se entienden.
  function coordenadas(texto) {
    const t = limpio(texto), grados = [...t.matchAll(/(\d+)\s*°\s*(\d+)\s*['′’]\s*(?:([\d.,]+)\s*(?:["″”]|''))?\s*([NSOWE])?/gi)];
    let n = grados.length === 2 ? grados.map(([, g, m, s]) => +g + m / 60 + (s || '0').replace(',', '.') / 3600)
      : (t.replace(/^(\D*\d{2}),(\d+\D+\d{2}),(\d+)\D*$/, '$1.$2.$3').replace(/(\d),(?=\d{4,}(?!\.))/g, '$1.').match(/\d+\.\d+/g) || []).map(Number);
    if (n.length !== 2) return t;
    if (n[0] > n[1]) n.reverse();
    const bien = [n[0], -n[1]].map(x => +x.toFixed(6)).join(', ');
    return Hospedaje.coordenadas(bien) ? bien : t;
  }
  // «21/5/2026» → un número que se puede comparar. 0 si no es una fecha.
  function dia(t) {
    const [, d, m, a] = String(t ?? '').match(/(\d{1,2})\s*[\/.-]\s*(\d{1,2})\s*[\/.-]\s*(\d{2,4})/) || [];
    return a ? (a.length === 2 ? 2000 + +a : +a) * 10000 + m * 100 + +d : 0;
  }

  /* ---------- leer el PDF ---------- */
  let lector;
  const conLector = () => lector ||= new Promise((bien, mal) => document.head.append(crear('script', { src: '../../librerias/pdfjs/pdf.min.js', onload: () => {
    pdfjsLib.GlobalWorkerOptions.workerSrc = '../../librerias/pdfjs/pdf.worker.min.js';
    bien();
  }, onerror: () => { lector = null; mal(new Error('no se pudo abrir el lector de PDF')); } })));

  // Los casilleros se reconocen por su lugar en la hoja, que es siempre el mismo; sus nombres internos no dicen nada.
  async function leer(archivo) {
    await conLector();
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()), isEvalSupported: false }).promise, hojas = [];
    try {
      for (let i = 1; i <= doc.numPages; i++) hojas.push((await (await doc.getPage(i)).getAnnotations()).filter(a => a.subtype === 'Widget')
        .map(a => ({ x: a.rect[0], y: (a.rect[1] + a.rect[3]) / 2, tilde: a.fieldType === 'Btn', marcado: !!a.fieldValue && a.fieldValue !== 'Off', texto: limpio(a.fieldValue) })));
    } finally { await doc.destroy(); }
    const delNombre = archivo.name.match(/LR[\s_-]*0*(\d+)/i)?.[1];
    return { archivo: archivo.name, ...interpretar(hojas, delNombre) };
  }

  function interpretar(hojas, delNombre) {
    const deArriba = l => l.sort((a, b) => b.y - a.y || a.x - b.x), textos = i => (hojas[i] || []).filter(c => !c.tilde);
    const cabeza = deArriba(textos(0).filter(c => c.y > 400)), respuestas = [...deArriba(textos(0).filter(c => c.y < 400)), ...deArriba(textos(1))].map(c => c.texto);
    if (cabeza.length !== 6 || respuestas.length !== 19) return { lr: +delNombre || null, datos: {}, avisos: ['No tiene los casilleros del formulario DC-96, así que no se pudo leer. Tocá «Corregir» y completalo a mano.'] };
    // La cabeza: dirección; uso, coordenadas y número; evaluado por y fecha.
    const [direccion, uso, coord, numero, evaluado, fecha] = [cabeza[0], ...cabeza.slice(1, 4).sort((a, b) => a.x - b.x), ...cabeza.slice(4).sort((a, b) => a.x - b.x)].map(c => c.texto);
    const [descripcion, intensivo, estado, auditorio, ...demas] = respuestas, avisos = [];
    const whq = codigoWHQ(numero), lr = +(numero.replace(whq, '').match(/\d+/)?.[0] || delNombre) || null;
    if (lr && delNombre && +delNombre !== lr) avisos.push(`El PDF dice LR${lr} y el nombre del archivo, LR${delNombre}. Se usa el del PDF.`);

    const dato = r => auditorio.match(new RegExp(r + '\\D*(\\d+)', 'i'))?.[1], sueltos = auditorio.match(/\d+/g) || [];
    let [capacidad, asistencia, congregaciones] = [dato('capacidad'), dato('asistencia'), dato('congregaci')];
    if (!capacidad && !asistencia && !congregaciones && sueltos.length === 3) [capacidad, asistencia, congregaciones] = sueltos;

    const tildes = deArriba((hojas[2] || []).filter(c => c.tilde));
    const seguridad = tildes.length === SEGURIDAD.length ? SEGURIDAD.filter((_, i) => !tildes[i].marcado) : [];
    if (tildes.length !== SEGURIDAD.length) avisos.push('No se pudo leer la lista de control de seguridad.');

    // La tabla de seguimiento: cada problema con lo que tiene en su mismo renglón.
    const tabla = hojas[3] || [], seguimiento = deArriba(tabla.filter(c => !c.tilde && c.x < 200)).map(p => {
      const suyos = tabla.filter(c => c !== p && Math.abs(c.y - p.y) < 8), en = (a, b) => suyos.filter(c => !c.tilde && c.x >= a && c.x < b).map(c => c.texto).join(' ');
      const quien = [suyos.some(c => c.tilde && c.marcado && c.x < 500) && 'Usuario', suyos.some(c => c.tilde && c.marcado && c.x >= 500) && 'LDC'].filter(Boolean).join(' y ');
      const mas = [en(380, 480), quien].filter(Boolean).join(', '), que = [p.texto, en(200, 380)].filter(Boolean).join(' → ');
      return que && que + (mas ? ` (${mas})` : '');
    }).filter(Boolean);

    const datos = { whq, direccion, uso, coordenadas: coordenadas(coord), evaluado, fecha, descripcion, intensivo, estado, capacidad, asistencia, congregaciones,
      auditorio: capacidad && asistencia && congregaciones ? '' : auditorio, ...Object.fromEntries(demas.map((t, i) => ['p' + (i + 5), t])) };
    for (const k of Object.keys(datos)) if (!datos[k]) delete datos[k]; // lo que viene vacío no borra lo que ya estaba
    if (capacidad && asistencia && congregaciones) datos.auditorio = '';
    datos.seguimiento = seguimiento.join('\n'); // estos dos sí: si vienen vacíos es que no quedó nada pendiente
    if (tildes.length === SEGURIDAD.length) datos.seguridad = seguridad.join('\n');
    return { lr, datos, avisos };
  }

  /* ---------- los cambios que esperan para subir: { lr: { borrar, datos } } ---------- */
  const juntar = (antes, c) => c.borrar ? { borrar: true } : { ...antes, datos: { ...antes?.datos, ...c.datos } };
  function aplicar(lista, cambios) {
    const van = new Map(lista.map(k => [k.lr, k]));
    for (const [lr, c] of Object.entries(cambios)) {
      const antes = c.borrar ? null : van.get(+lr);
      if (c.borrar) van.delete(+lr);
      if (c.datos) van.set(+lr, { ...antes, lr: +lr, datos: { ...antes?.datos, ...c.datos } });
    }
    return [...van.values()].sort((a, b) => a.lr - b.lr);
  }

  /* ---------- corregir uno ---------- */
  const campos = datos => CAMPOS.filter(([c]) => c !== 'auditorio' || datos.auditorio).map(([clave, rotulo]) => ({ clave, rotulo, valor: datos[clave] || '', varios: VARIOS.includes(clave) }));
  const revisar = c => { if (c.coordenadas) c.coordenadas = coordenadas(c.coordenadas); return c; };
  function editar(k, guardar, quitar) {
    Ficha.formulario({ titulo: 'Datos del LR' + k.lr, campos: campos({ ...k.datos, capacitador: capacitador(k.datos) }), guardar: c => guardar(revisar(c)) ? '' : 'No se pudo guardar en este equipo. Liberá espacio y probá de nuevo.',
      quitar: { pregunta: `¿Quitar el LR${k.lr} del mapa, con todos sus datos? Tocá otra vez «Quitar» para confirmarlo.`, hacer: quitar } });
  }

  /* ---------- el cuadro para cargar PDF ---------- */
  // hay: función que devuelve los ya cargados. donde: provincia de unos datos, o ''. alGuardar recibe { lr: { datos } }.
  let leidos = [], hay, donde, alGuardar, tanda = 0;
  const decir = t => { $('cargar-aviso').textContent = t; };
  async function cargar(archivos, opciones) {
    ({ hay, donde, alGuardar } = opciones);
    const esta = ++tanda;
    leidos = [];
    $('cargar-lista').replaceChildren();
    $('cargar-guardar').disabled = true;
    $('cargar').showModal();
    for (const [i, f] of archivos.entries()) {
      decir(archivos.length > 1 ? `Leyendo ${i + 1} de ${archivos.length}…` : 'Leyendo…');
      let k;
      try { k = await leer(f); } catch (e) {
        console.warn('PDF', f.name, e);
        k = { archivo: f.name, mal: e.name === 'PasswordException' ? 'Tiene clave. Abrilo, guardalo sin clave y volvé a cargarlo.' : e.name === 'InvalidPDFException' ? 'No es un PDF, o está dañado.' : 'No se pudo leer. Probá de nuevo.' };
      }
      if (esta !== tanda) return;
      leidos.push(k);
    }
    // Si hay dos del mismo salón, el más nuevo se guarda último y es el que queda.
    leidos.sort((a, b) => (a.lr || 0) - (b.lr || 0) || dia(a.datos?.fecha) - dia(b.datos?.fecha));
    decir('');
    pintar();
  }
  function avisosDe(k) {
    if (k.mal) return [k.mal];
    const antes = hay().find(o => o.lr === k.lr), todo = { ...antes?.datos, ...k.datos };
    return [...k.avisos, ...(k.lr ? [] : ['No dice su número LR. Tocá «Corregir» y escribilo.']),
      ...(Hospedaje.coordenadas(todo.coordenadas) ? [] : [todo.coordenadas ? `Las coordenadas («${todo.coordenadas}») no son de Cuba o están incompletas: no se va a ver en el mapa hasta corregirlas.` : 'No trae coordenadas: no se va a ver en el mapa hasta que se las pongas.']),
      ...(donde(todo) ? [] : ['No se sabe en qué provincia está. Corregí las coordenadas, o escribí la provincia al final de la dirección.']),
      ...(antes && dia(k.datos.fecha) && dia(k.datos.fecha) < dia(antes.datos.fecha) ? [`Es más viejo que el que ya está cargado (${antes.datos.fecha}).`] : []),
      ...(leidos.some(o => o !== k && o.lr && o.lr === k.lr) ? ['Hay dos PDF de este salón: quedan los datos del más nuevo.'] : [])];
  }
  function pintar() {
    $('cargar-lista').replaceChildren(...leidos.map(k => {
      const antes = hay().find(o => o.lr === k.lr), d = k.datos || {};
      const cuantos = (d.seguimiento || '').split('\n').filter(Boolean).length;
      const renglones = k.mal ? [] : [d.direccion, donde({ ...antes?.datos, ...d }),
        [d.capacidad && 'Capacidad ' + d.capacidad, d.asistencia && 'asistencia ' + d.asistencia, d.congregaciones && d.congregaciones + (d.congregaciones === '1' ? ' congregación' : ' congregaciones')].filter(Boolean).join(' · '),
        d.fecha && 'Inspección del ' + d.fecha, cuantos ? cuantos + (cuantos === 1 ? ' punto' : ' puntos') + ' para seguimiento' : ''].filter(Boolean);
      const sacar = crear('button', { type: 'button', className: 'p-ico', textContent: '×', onclick: () => { leidos = leidos.filter(o => o !== k); pintar(); } });
      sacar.setAttribute('aria-label', 'No cargar ' + k.archivo);
      return crear('li', {}, crear('div', {}, crear('b', { textContent: k.lr ? 'LR' + k.lr : k.mal ? k.archivo : 'Sin número LR' }),
        ...(k.mal || !k.lr ? [] : [crear('small', { textContent: antes ? 'Ya estaba: se actualiza' + (antes.datos.fecha ? ` (tenía la inspección del ${antes.datos.fecha})` : '') : 'Nuevo' })]),
        ...renglones.map(t => crear('p', { textContent: t })), ...avisosDe(k).map(t => crear('p', { className: 'ojo', textContent: t })),
        ...(k.mal ? [] : [crear('button', { type: 'button', className: 'volver', textContent: 'Corregir', onclick: () => corregir(k) })])), sacar);
    }));
    const van = leidos.filter(k => k.lr && !k.mal), n = new Set(van.map(k => k.lr)).size;
    $('cargar-guardar').disabled = !n;
    $('cargar-guardar').textContent = n > 1 ? `Guardar los ${n}` : 'Guardar';
    if (!leidos.length) decir('No queda ningún PDF para cargar.');
  }
  function corregir(k) {
    Ficha.formulario({ titulo: k.archivo, campos: [{ clave: 'lr', rotulo: 'Número LR', valor: k.lr ? String(k.lr) : '' }, ...campos(k.datos).filter(c => c.clave !== 'capacitador')], guardar: c => {
      if ('lr' in c) {
        const lr = +c.lr.replace(/^LR[\s-]*/i, '');
        if (!Number.isInteger(lr) || lr <= 0 || lr > 2147483647) return 'Escribí solo el número del LR, por ejemplo 1234.';
        k.lr = lr;
        delete c.lr;
      }
      Object.assign(k.datos, revisar(c));
      pintar();
      return '';
    } });
  }
  $('cargar-guardar').onclick = () => {
    const c = {};
    for (const k of leidos) if (k.lr && !k.mal) c[k.lr] = juntar(c[k.lr], { datos: k.datos });
    if (!alGuardar(c)) return decir('No se pudo guardar en este equipo. Liberá espacio y probá de nuevo.');
    leidos = [];
    $('cargar').close();
  };
  $('cargar-cancelar').onclick = () => $('cargar').close();
  // El aviso de cierre puede llegar cuando ya se abrió de nuevo con otros PDF: ahí no hay que tocar nada.
  $('cargar').onclose = () => { if (!$('cargar').open) { tanda++; leidos = []; } };
  // Con «Atrás» en el celular o Escape no se pierde lo leído.
  $('cargar').oncancel = e => { if (leidos.length) { e.preventDefault(); decir('Todavía no se guardó. Tocá «Guardar», o «Cancelar» para no cargar nada.'); } };
  return { CAMPOS, capacitador, coordenadas, interpretar, juntar, aplicar, editar, cargar };
})();
