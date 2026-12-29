// Los lugares a los que se puede unir una nota: representantes (FR), provincias, AH, KH, hospedajes y los demás puntos
// del Mapa de Cuba. Una nota guarda { c: clave, n: nombre que tenía }, por ejemplo { c: 'kh/1234', n: 'LR1234' }.
const Lugares = (() => {
  const { sb } = Portal;
  const TIPOS = { fr: 'Representante (FR)', provincia: 'Provincia', ah: 'Salón de Asambleas (AH)', kh: 'Salón del Reino (KH)', hospedaje: 'Hospedaje', otro: 'Otro punto', rep: 'Otro punto' };
  const TABLAS = { representantes: ['cuba_representantes', 'orden'], provincias: ['cuba_provincias', 'iso'], puntos: ['cuba_puntos', 'nombre', 'id'], hospedajes: ['hospedajes_fichas', 'numero'], kh: ['cuba_kh', 'lr'] };
  const palabras = t => Hospedaje.llano(t).split(/[^a-z0-9]+/).filter(Boolean);
  let datos = null, zonas = new Map(), lista = new Map();

  function armar() {
    if (!datos || !zonas.size) return;
    const nueva = new Map(), poner = (c, tipo, nombre, iso, busca = '') => nueva.set(c, { c, tipo, nombre, iso, busca: palabras(nombre + ' ' + busca) });
    for (const r of datos.representantes) poner('fr/' + r.id, 'fr', r.nombre);
    for (const [iso, z] of [...zonas].sort((a, b) => orden(a[1]) - orden(b[1]))) poner('provincia/' + iso, 'provincia', z.nombre, iso);
    for (const p of [...datos.puntos].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))) poner('punto/' + p.id, p.tipo, p.nombre, p.iso, p.otros_nombres);
    for (const { numero, datos: d } of datos.hospedajes) poner('hospedaje/' + numero, 'hospedaje', [numero, d.circuito].filter(Boolean).join(' · '),
      [...zonas].find(([, z]) => Hospedaje.llano(z.nombre) === Hospedaje.llano(d.provincia))?.[0], [d.zona, d.direccion, d.congregacion].join(' '));
    for (const { lr, datos: d } of datos.kh) poner('kh/' + lr, 'kh', ['LR' + lr, d.nombre].filter(Boolean).join(' · '), Hospedaje.provinciaDe(d, zonas), [d.direccion, d.whq].join(' '));
    lista = nueva;
  }
  const orden = z => Hospedaje.provincias.indexOf(z.nombre); // de oeste a este
  // En el mapa los pasa el mismo mapa; en la app Notas salen de cargar().
  function usar(d) { datos = d; armar(); }

  const limites = fetch('../cuba/provincias.json').then(r => r.json()).then(geo => {
    zonas = new Map(geo.features.map(f => [f.properties.iso, { nombre: f.properties.nombre, poligonos: f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates }]));
    armar();
  }).catch(e => console.warn('No se pudieron leer las provincias', e));

  async function tabla(nombre, ...ordenes) {
    const filas = [];
    for (;;) { // Supabase entrega de a 1000
      const { data, error } = await ordenes.reduce((q, o) => q.order(o), sb.from(nombre).select('*')).range(filas.length, filas.length + 999).abortSignal(AbortSignal.timeout(15000));
      if (error) throw error;
      filas.push(...data);
      if (data.length < 1000) return filas;
    }
  }
  // Primero lo último que se vio en este equipo (acá o en el mapa) y después lo de Supabase.
  async function cargar(alCambiar) {
    let copia = await Notas.varios.leer('lugares').catch(() => null);
    try { copia ||= JSON.parse(localStorage.getItem('portal_cuba')); } catch (e) {}
    await limites;
    if (copia?.kh) { usar(copia); alCambiar(); }
    if (!navigator.onLine) return;
    try {
      const claves = Object.keys(TABLAS), todo = await Promise.all(claves.map(k => tabla(...TABLAS[k])));
      usar(Object.fromEntries(claves.map((k, i) => [k, todo[i]])));
      alCambiar();
      await Notas.varios.guardar('lugares', datos);
    } catch (e) { console.warn('Lugares del mapa', e); }
  }

  const frDe = iso => datos?.provincias.find(p => p.iso === iso)?.representante_id ?? null;
  // Un FR conserva su número cuando se lo cambia por otro: la nota sigue siendo de la persona con la que se escribió.
  function nombre({ c, n }) {
    const l = lista.get(c);
    if (!l) return n + (lista.size ? ' (ya no está en el mapa)' : '');
    return l.tipo === 'fr' && l.nombre !== n ? `${n} (ahora: ${l.nombre})` : l.nombre;
  }
  // Si una nota es de una provincia o de un FR, por cualquiera de sus lugares.
  const enProvincia = (nota, iso) => nota.lugares.some(l => lista.get(l.c)?.iso === iso);
  const deFR = (nota, id) => nota.lugares.some(l => l.c === 'fr/' + id || (lista.get(l.c)?.iso && String(frDe(lista.get(l.c).iso)) === String(id)));
  // Los números valen en cualquier parte, para encontrar un código sin «CUB».
  function buscar(texto) {
    const van = palabras(texto), todos = [...lista.values()].filter(l => l.tipo !== 'rep');
    if (!van.length) return todos.filter(l => l.tipo === 'fr' || l.tipo === 'provincia');
    return todos.filter(l => van.every(b => l.busca.some(w => /^\d+$/.test(b) ? w.includes(b) : w.startsWith(b))));
  }
  const detalle = l => [TIPOS[l.tipo], l.tipo !== 'provincia' && zonas.get(l.iso)?.nombre].filter(Boolean).join(' · ');
  return { usar, cargar, nombre, enProvincia, deFR, buscar, detalle, palabras, hay: c => lista.get(c),
    representantes: () => datos?.representantes || [], provincias: () => [...lista.values()].filter(l => l.tipo === 'provincia') };
})();
