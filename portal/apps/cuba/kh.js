// Los Salones del Reino (KH): cómo se leen del PDF de inspección (formulario DC-96) y cómo se guardan. Las inspecciones de los
// Salones de Asambleas (AH) usan el mismo formulario y lo mismo de acá, con sus datos aparte de la ficha (tabla cuba_ah).
// Cada uno se reconoce por su número de Local de Reunión (LR), que no se repite. Sus datos son { campo: texto }.
// El PDF se lee en el equipo y no se sube a ningún lado: solo se guardan los datos.
const KH = (() => {
  const { crear } = Portal;
  const $ = id => document.getElementById(id);
  // Los campos, en el orden en que se muestran. Los de «PREGUNTAS» van en el orden del formulario, de la 5 a la 19.
  const PREGUNTAS = ['Seguimiento de la inspección anterior', 'Mantenimiento con programa', 'Voluntarios locales', 'Hace falta más formación', 'Revisada con la superintendencia',
    'Ficha de Historial y DC-97', 'Propiedad descrita y actualizada', 'Aprobación de la Sucursal', 'Ubicación segura', 'Instalaciones cómodas', 'Asientos aceptables',
    'Iluminación adecuada', 'Se escucha sin ruidos', 'Acorde con los alrededores', 'Da buena imagen'];
  const CAMPOS = [['nombre', 'Nombre'], ['whq', 'Código WHQ'], ['capacitador', 'Capacitador'], ['direccion', 'Dirección'], ['coordenadas', 'Coordenadas'], ['uso', 'Uso principal'], ['numero', 'Número en el formulario'],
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
  // Kilómetros entre dos puntos de Cuba, a ojo: alcanza para saber si es el mismo lugar.
  const km = ([a, b], [c, d]) => Math.hypot((a - c) * 111, (b - d) * 111 * Math.cos(a * Math.PI / 180));
  // «21/5/2026» → un número que se puede comparar. 0 si no es una fecha.
  function dia(t) {
    let [, d, m, a] = String(t ?? '').match(/(\d{1,2})\s*[\/.-]\s*(\d{1,2})\s*[\/.-]\s*(\d{2,4})/) || [];
    if (m > 12 && d <= 12) [d, m] = [m, d]; // el mes adelante
    return a && m <= 12 ? (a.length === 2 ? 2000 + +a : +a) * 10000 + m * 100 + +d : 0;
  }

  /* ---------- las inspecciones de un salón ---------- */
  // Los datos del salón traen los de su última inspección. Además, cada una que se carga queda entera en su propia clave,
  // «dc/» y la fecha, así la siguiente no la pisa. Dos del mismo día son la misma. Un null es una que se quitó.
  const DEL_SALON = ['whq', 'direccion', 'coordenadas', 'uso', 'numero', 'descripcion']; // si la nueva los trae vacíos, quedan los que estaban
  const DE_INSPECCION = CAMPOS.map(([c]) => c).filter(c => !['nombre', 'capacitador', ...DEL_SALON].includes(c));
  const claveDe = d => 'dc/' + (dia(d.fecha) || 'sin-fecha');
  const inspeccion = d => Object.fromEntries([...DEL_SALON, ...DE_INSPECCION].filter(c => d[c]).map(c => [c, d[c]]));
  const tiene = datos => Object.keys(inspecciones(datos)[0].datos).length > 0; // un AH puede tener solo el capacitador
  // Todas, de la más nueva a la más vieja: [{ clave, datos }]. La que está en los datos del salón vale más que su copia.
  function inspecciones(datos) {
    const van = new Map(Object.entries(datos).filter(([c, i]) => c.startsWith('dc/') && i));
    if (!van.size || DE_INSPECCION.some(c => datos[c])) van.set(claveDe(datos), inspeccion(datos));
    return [...van].map(([clave, i]) => ({ clave, datos: i })).sort((a, b) => dia(b.datos.fecha) - dia(a.datos.fecha));
  }
  // Lo que cambia en los datos del salón al poner una inspección como la última.
  function encima(datos, i) {
    const c = {};
    for (const k of DEL_SALON) if (i[k]) c[k] = i[k];
    for (const k of DE_INSPECCION) if (datos[k] || i[k]) c[k] = i[k] || '';
    return c;
  }
  // Los datos con la última inspección puesta. Casi siempre ya lo están; no, si desde otro equipo subió después una más vieja.
  function actual(datos) {
    const [ultima] = inspecciones(datos);
    return ultima.clave === claveDe(datos) ? datos : { ...datos, ...encima(datos, ultima.datos) };
  }
  // Las tres que siguen devuelven solo lo que cambia. Suma una inspección a un salón, o actualiza la del mismo día.
  function sumar(datos, nueva) {
    if (!datos) return { ...nueva, [claveDe(nueva)]: inspeccion(nueva) };
    const antes = actual(datos), suya = claveDe(nueva), era = claveDe(antes);
    if (suya === era) return { ...nueva, [suya]: inspeccion({ ...antes, ...nueva }) };
    if (dia(nueva.fecha) < dia(antes.fecha)) return { [suya]: inspeccion({ ...datos[suya], ...nueva }) };
    return { ...encima(antes, nueva), [suya]: inspeccion(nueva), ...(DE_INSPECCION.some(c => antes[c]) ? { [era]: inspeccion(antes) } : {}) };
  }
  // Corrige la inspección «clave». Si le cambia la fecha a la de otra, la pisaría: devuelve null.
  function corregida(datos, clave, c) {
    const lista = inspecciones(datos), era = lista.find(i => i.clave === clave), queda = { ...era.datos, ...c }, suya = claveDe(queda);
    if (suya !== clave && lista.some(i => i.clave === suya)) return null;
    const cambia = { [suya]: inspeccion(queda), ...(suya !== clave ? { [clave]: null } : {}) };
    if (clave !== lista[0].clave) return cambia;
    const antes = actual(datos);
    return { ...(antes === datos ? {} : encima(datos, lista[0].datos)), ...c, ...cambia };
  }
  function sinInspeccion(datos, clave) {
    const quedan = inspecciones(datos).filter(i => i.clave !== clave);
    return { ...(clave === claveDe(datos) ? encima(datos, quedan[0].datos) : {}), [clave]: null };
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
    if (cabeza.length !== 6 || respuestas.length !== 19) return { lr: +delNombre || null, datos: {}, numero: '', avisos: ['No tiene los casilleros del formulario DC-96, así que no se pudo leer. Tocá «Corregir» y completalo a mano.'] };
    // La cabeza: dirección; uso, coordenadas y número; evaluado por y fecha.
    const [direccion, uso, coord, numero, evaluado, fecha] = [cabeza[0], ...cabeza.slice(1, 4).sort((a, b) => a.x - b.x), ...cabeza.slice(4).sort((a, b) => a.x - b.x)].map(c => c.texto);
    const [descripcion, intensivo, estado, auditorio, ...demas] = respuestas, avisos = [];
    const whq = codigoWHQ(numero), lr = +(numero.replace(whq, '').match(/\d+/)?.[0] || delNombre) || null;
    if (lr && delNombre && +delNombre !== lr) avisos.push(`El PDF dice LR${lr} y el nombre del archivo, LR${delNombre}. Se usa el del PDF.`);

    const dato = r => auditorio.match(new RegExp(r + '\\D*(\\d+)', 'i'))?.[1], sueltos = auditorio.match(/\d+/g) || [];
    let [capacidad, asistencia, congregaciones] = [dato('capacidad'), dato('(?:asistencia|promedio)'), dato('congregaci')];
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
    return { lr, numero, datos, avisos };
  }

  /* ---------- los cambios que esperan para subir: { id: { borrar, datos } }. id es la columna «col» de la tabla ---------- */
  const juntar = (antes, c) => c.borrar ? { ...c } : { ...antes, datos: { ...antes?.datos, ...c.datos } };
  function aplicar(lista, cambios, col) {
    const van = new Map(lista.map(k => [k[col], k]));
    for (const [id, c] of Object.entries(cambios)) {
      const antes = c.borrar ? null : van.get(+id);
      if (c.borrar) van.delete(+id);
      if (c.datos) van.set(+id, { ...antes, [col]: +id, datos: { ...antes?.datos, ...c.datos } });
    }
    return [...van.values()].sort((a, b) => a[col] - b[col]);
  }

  /* ---------- corregir uno ---------- */
  const campos = datos => CAMPOS.filter(([c]) => !['auditorio', 'numero'].includes(c) || datos[c]).map(([clave, rotulo]) => ({ clave, rotulo, valor: datos[clave] || '', varios: VARIOS.includes(clave) }));
  const revisar = c => { if (c.coordenadas) c.coordenadas = coordenadas(c.coordenadas); return c; };
  // k: { nombre, datos, esAH }. En un AH se corrige solo la inspección: su ficha va por otro lado (fichas.js), y quitar va vacío.
  // i: cuál de sus inspecciones; si no se dice, la última, que se corrige junto con los datos del salón.
  // alCorregir recibe la clave con la que quedó, porque puede cambiar la fecha.
  function editar(k, guardar, quitar, i, alCorregir = () => {}) {
    const lista = inspecciones(k.datos), cual = i || lista[0], ultima = cual.clave === lista[0].clave, a = actual(k.datos);
    Ficha.formulario({ titulo: ultima && !k.esAH ? 'Datos del ' + k.nombre : `${k.nombre}: inspección ${cual.datos.fecha ? 'del ' + cual.datos.fecha : 'sin fecha'}`,
      campos: ultima ? campos({ ...a, capacitador: capacitador(a) }).filter(c => !k.esAH || c.clave !== 'nombre') : campos(cual.datos).filter(c => !['nombre', 'capacitador'].includes(c.clave)), guardar: c => {
        const cambia = corregida(k.datos, cual.clave, revisar(c));
        if (!cambia) return 'Ya hay otra inspección de este salón con esa fecha.';
        alCorregir(Object.keys(cambia).find(c => c.startsWith('dc/') && cambia[c]));
        return guardar(cambia) ? '' : 'No se pudo guardar en este equipo. Liberá espacio y probá de nuevo.';
      }, enfocar: () => 'fecha',
      quitar: ultima && quitar && { pregunta: `¿Quitar el ${k.nombre} del mapa, con todos sus datos${lista.length > 1 ? ` y sus ${lista.length} inspecciones` : ''}? Tocá otra vez «Quitar» para confirmarlo.`, hacer: quitar } });
  }

  /* ---------- el cuadro para cargar PDF ---------- */
  // hay: función que devuelve los datos ya cargados de un salón, por su id: el número LR, o el punto del mapa si es un AH.
  // donde: provincia de unos datos, o ''. alGuardar recibe { id: { datos } }. salones: los AH, [{ id, nombre, codigos, lat, lng }].
  let leidos = [], hay, donde, alGuardar, esAH, salones, tanda = 0;
  const nombreDe = k => esAH ? salones.find(p => p.id === k.id)?.nombre : k.id && 'LR' + k.id;

  // De qué salón es el PDF. Un AH se busca por su código WHQ, que suele estar en el nombre del archivo, y si no, por las coordenadas.
  function reconocer(k) {
    if (k.mal) return;
    const codigos = [...`${k.archivo} ${k.numero}`.matchAll(/CUB[\s_-]*(\d{4})(?!\d)/gi)].map(m => 'CUB' + m[1]), suyo = salones.find(p => p.codigos.some(c => codigos.includes(c)));
    if (!esAH) {
      k.id = k.lr;
      if (suyo) k.mal = `Es de un AH (${suyo.nombre}). Cargalo desde la pestaña «General».`;
      return;
    }
    if (k.numero) k.datos.numero = k.numero;
    const punto = Hospedaje.coordenadas(k.datos.coordenadas), cerca = punto && salones.map(p => ({ p, km: km(punto, [p.lat, p.lng]) })).sort((a, b) => a.km - b.km)[0];
    if (suyo) k.id = suyo.id;
    else if (cerca?.km < 2) { k.id = cerca.p.id; k.porCerca = true; }
    if (!suyo && codigos.length) k.avisos.push(`El código ${codigos[0]} no está en el mapa.`);
  }
  const decir = t => { $('cargar-aviso').textContent = t; };
  async function cargar(archivos, opciones) {
    ({ hay, donde, alGuardar, esAH = false, salones } = opciones);
    $('cargar-titulo').textContent = esAH ? 'Cargar inspecciones de AH' : 'Cargar Salones del Reino';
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
      reconocer(k);
      leidos.push(k);
    }
    // Si hay varios del mismo salón, van por fecha.
    leidos.sort((a, b) => (a.id || 0) - (b.id || 0) || dia(a.datos?.fecha) - dia(b.datos?.fecha));
    decir('');
    pintar();
  }
  const previa = k => { const d = k.id && hay(k.id); return d && actual(d); };
  // Lo que quedaría a la vista: si el PDF es de una inspección anterior, mandan los datos que ya estaban.
  const conLoDeAntes = k => { const a = previa(k); return a && dia(k.datos.fecha) < dia(a.fecha) ? { ...k.datos, ...a } : { ...a, ...k.datos }; };
  // Sin fecha no se sabe cuál es la más nueva, y dos sin fecha se pisarían.
  const faltaFecha = k => !k.mal && !!k.id && !dia(k.datos.fecha) && (!!previa(k) || leidos.some(o => o !== k && !o.mal && o.id === k.id));
  const sePuede = k => !!k.id && !k.mal && !faltaFecha(k) && (!esAH || !!Object.keys(k.datos).length);
  function comoQueda(k) {
    const antes = hay(k.id);
    if (!antes || (esAH && !tiene(antes))) return esAH ? 'Primera inspección' : 'Nuevo';
    const lista = inspecciones(antes), suya = claveDe(k.datos), de = lista[0].datos.fecha ? 'del ' + lista[0].datos.fecha : 'sin fecha';
    if (lista.some(i => i.clave === suya)) return 'Ya estaba esta inspección: se actualiza';
    return dia(k.datos.fecha) < dia(lista[0].datos.fecha) ? `Ya estaba: esta queda entre las anteriores (la última es ${de})` : `Ya estaba: se suma esta inspección (la ${de} queda guardada)`;
  }
  function avisosAH(k) {
    const p = salones.find(p => p.id === k.id), punto = Hospedaje.coordenadas(k.datos.coordenadas), lejos = p && punto && km(punto, [p.lat, p.lng]);
    return [...(p ? [] : ['No se reconoció de qué AH es. Elegilo en la lista.']), ...(k.porCerca ? ['No trae un código WHQ conocido: se reconoció por las coordenadas. Revisá que sea ese AH.'] : []),
      ...(lejos > 2 ? [`Las coordenadas del PDF quedan a ${Math.round(lejos)} km de ese AH en el mapa. Revisá que sea ese.`] : [])];
  }
  function elegirAH(k) {
    const lista = crear('select', { onchange: () => { k.id = +lista.value || null; k.porCerca = false; pintar(); } }, crear('option', { value: '', textContent: 'Elegí el AH' }), ...salones.map(p => crear('option', { value: p.id, textContent: p.nombre })));
    lista.value = k.id || '';
    lista.setAttribute('aria-label', 'De qué AH es ' + k.archivo);
    return lista;
  }
  function avisosDe(k) {
    if (k.mal) return [k.mal];
    const antes = previa(k), todo = conLoDeAntes(k), otras = leidos.filter(o => o !== k && !o.mal && o.id && o.id === k.id);
    return [...k.avisos, ...(esAH ? avisosAH(k) : [...(k.id ? [] : ['No dice su número LR. Tocá «Corregir» y escribilo.']),
      ...(Hospedaje.coordenadas(todo.coordenadas) ? [] : [todo.coordenadas ? `Las coordenadas («${todo.coordenadas}») no son de Cuba o están incompletas: no se va a ver en el mapa hasta corregirlas.` : 'No trae coordenadas: no se va a ver en el mapa hasta que se las pongas.']),
      ...(donde(todo) ? [] : ['No se sabe en qué provincia está. Corregí las coordenadas, o escribí la provincia al final de la dirección.'])]),
      ...(faltaFecha(k) ? ['Este salón tiene otra inspección y no se entiende la fecha de esta. Tocá «Corregir» y escribila, por ejemplo 21/5/2026.'] : dia(k.datos.fecha) ? [] : ['No se entiende la fecha de la inspección. Conviene escribirla con «Corregir».']),
      ...(dia(k.datos.fecha) && otras.some(o => dia(o.datos.fecha) === dia(k.datos.fecha)) ? ['Hay dos PDF de este salón con la misma fecha: se guardan como una sola inspección.'] : [])];
  }
  function pintar() {
    $('cargar-lista').replaceChildren(...leidos.map(k => {
      const d = k.datos || {};
      const cuantos = (d.seguimiento || '').split('\n').filter(Boolean).length;
      const renglones = k.mal ? [] : [d.direccion, donde(conLoDeAntes(k)),
        [d.capacidad && 'Capacidad ' + d.capacidad, d.asistencia && 'asistencia ' + d.asistencia, d.congregaciones && d.congregaciones + (d.congregaciones === '1' ? ' congregación' : ' congregaciones')].filter(Boolean).join(' · '),
        d.fecha && 'Inspección del ' + d.fecha, cuantos ? cuantos + (cuantos === 1 ? ' punto' : ' puntos') + ' para seguimiento' : ''].filter(Boolean);
      const sacar = crear('button', { type: 'button', className: 'p-ico', textContent: '×', onclick: () => { leidos = leidos.filter(o => o !== k); pintar(); } });
      sacar.setAttribute('aria-label', 'No cargar ' + k.archivo);
      return crear('li', {}, crear('div', {}, crear('b', { textContent: k.mal ? k.archivo : nombreDe(k) || (esAH ? k.archivo : 'Sin número LR') }),
        ...(k.mal || !k.id ? [] : [crear('small', { textContent: comoQueda(k) })]),
        ...(esAH && !k.mal ? [elegirAH(k)] : []), ...renglones.map(t => crear('p', { textContent: t })), ...avisosDe(k).map(t => crear('p', { className: 'ojo', textContent: t })),
        ...(k.mal ? [] : [crear('button', { type: 'button', className: 'volver', textContent: 'Corregir', onclick: () => corregir(k) })])), sacar);
    }));
    const n = new Set(leidos.filter(sePuede).map(k => k.id + claveDe(k.datos))).size;
    $('cargar-guardar').disabled = !n;
    $('cargar-guardar').textContent = n > 1 ? `Guardar los ${n}` : 'Guardar';
    if (!leidos.length) decir('No queda ningún PDF para cargar.');
  }
  function corregir(k) {
    Ficha.formulario({ titulo: k.archivo, campos: [...(esAH ? [] : [{ clave: 'lr', rotulo: 'Número LR', valor: k.id ? String(k.id) : '' }]), ...campos(k.datos).filter(c => c.clave !== 'capacitador' && !(esAH && c.clave === 'nombre'))], guardar: c => {
      if ('lr' in c) {
        const lr = +c.lr.replace(/^LR[\s-]*/i, '');
        if (!Number.isInteger(lr) || lr <= 0 || lr > 2147483647) return 'Escribí solo el número del LR, por ejemplo 1234.';
        k.id = lr;
        delete c.lr;
      }
      Object.assign(k.datos, revisar(c));
      pintar();
      return '';
    } });
  }
  $('cargar-guardar').onclick = () => {
    const c = {};
    for (const k of leidos.filter(sePuede)) {
      const antes = hay(k.id), van = c[k.id]?.datos;
      c[k.id] = juntar(c[k.id], { datos: sumar(antes || van ? { ...antes, ...van } : null, k.datos) });
    }
    if (!alGuardar(c)) return decir('No se pudo guardar en este equipo. Liberá espacio y probá de nuevo.');
    leidos = [];
    $('cargar').close();
  };
  $('cargar-cancelar').onclick = () => $('cargar').close();
  // El aviso de cierre puede llegar cuando ya se abrió de nuevo con otros PDF: ahí no hay que tocar nada.
  $('cargar').onclose = () => { if (!$('cargar').open) { tanda++; leidos = []; } };
  // Con «Atrás» en el celular o Escape no se pierde lo leído.
  $('cargar').oncancel = e => { if (leidos.length) { e.preventDefault(); decir('Todavía no se guardó. Tocá «Guardar», o «Cancelar» para no cargar nada.'); } };
  return { CAMPOS, capacitador, km, tiene, inspecciones, actual, sumar, corregida, sinInspeccion, coordenadas, interpretar, juntar, aplicar, editar, cargar };
})();
