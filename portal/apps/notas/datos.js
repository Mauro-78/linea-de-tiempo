// Las notas: dónde se guardan y cómo suben. Lo usan la app Notas y el Mapa de Cuba.
// Cada cambio queda primero en este equipo (IndexedDB) y después sube solo a la tabla cuba_notas de Supabase.
// Una fila es una nota o una etiqueta: { id, tipo, datos, version, pendiente, base, borrar }.
//   version: la que tenía en Supabase la última vez; 0 si todavía no subió.
//   base: cómo estaba esa versión, mientras haya cambios sin subir. Sirve para juntarlos con los de otro equipo.
const Notas = (() => {
  const { sb } = Portal;
  const TABLA = 'cuba_notas', ESPACIO = 'cuba-notas';
  const BASE = 'portal-notas';               // se borra al cerrar sesión, en comun/ingreso.js, salvo que quede algo sin subir
  const SIN_SUBIR = 'portal_notas_sin_subir'; // cuántas esperan; lo mira comun/ingreso.js
  const TOPE = 20 * 1024 * 1024;             // lo más grande que se puede adjuntar; es el mismo límite del espacio en Supabase
  const SOLOS = 5 * 1024 * 1024;             // los adjuntos hasta este peso se bajan solos, para tenerlos sin internet
  const filas = new Map(), oyentes = new Set();
  const avisar = () => { for (const f of oyentes) f(); };
  const adentro = () => 'entro' in document.documentElement.dataset;
  const limite = () => AbortSignal.timeout(15000);
  const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

  /* ---------- lo guardado en el equipo ---------- */
  let abierta = null;
  function base() {
    abierta ||= new Promise((bien, mal) => {
      const p = indexedDB.open(BASE, 1);
      p.onupgradeneeded = () => {
        p.result.createObjectStore('filas', { keyPath: 'id' });
        p.result.createObjectStore('archivos', { keyPath: 'id' }); // { id, nota, blob, subir }
        p.result.createObjectStore('varios');                      // lugares: copia de los del mapa; sobran: archivos para borrar de Supabase
      };
      p.onsuccess = () => {
        const cerrada = () => { abierta = null; };
        p.result.onclose = cerrada;
        p.result.onversionchange = () => { p.result.close(); cerrada(); };
        bien(p.result);
      };
      p.onerror = () => mal(p.error);
    }).catch(e => { abierta = null; throw e; });
    return abierta;
  }
  async function en(almacen, modo, hacer) {
    const t = (await base()).transaction(almacen, modo);
    return new Promise((bien, mal) => {
      const r = hacer(t.objectStore(almacen));
      t.oncomplete = () => bien(r?.result);
      t.onerror = t.onabort = () => mal(t.error);
    });
  }
  const varios = {
    leer: clave => en('varios', 'readonly', s => s.get(clave)),
    guardar: (clave, valor) => en('varios', 'readwrite', s => s.put(valor, clave))
  };

  // Escribe en el equipo las filas que cambiaron. Si falla quedan anotadas, y se vuelve a probar con el próximo cambio.
  const canal = window.BroadcastChannel ? new BroadcastChannel(BASE) : null;
  const sucias = new Set();
  let escribiendo = null, falla = false;
  function asentar(id) {
    sucias.add(id);
    return escribiendo ||= (async () => {
      await null;
      try {
        while (sucias.size) {
          const ids = [...sucias];
          sucias.clear();
          try {
            await en('filas', 'readwrite', s => { for (const i of ids) filas.has(i) ? s.put(filas.get(i)) : s.delete(i); });
          } catch (e) { for (const i of ids) sucias.add(i); throw e; }
          contar();
          canal?.postMessage(ids);
        }
        falla = false;
      } catch (e) { console.warn('No se pudo guardar en este equipo', e); falla = true; }
      finally { escribiendo = null; }
      avisar();
      return !falla;
    })();
  }
  const pendientes = () => [...filas.values()].filter(f => f.pendiente);
  function contar() {
    const n = pendientes().length;
    try { if (n) localStorage.setItem(SIN_SUBIR, n); else localStorage.removeItem(SIN_SUBIR); } catch (e) {}
  }
  // Otra pestaña guardó algo: se toma, salvo lo que esta tenga a medio escribir.
  if (canal) canal.onmessage = async ({ data: ids }) => {
    if (!listo) return;
    try {
      for (const id of ids) {
        const f = await en('filas', 'readonly', s => s.get(id));
        if (sucias.has(id) || !listo) continue;
        if (f) filas.set(id, f); else filas.delete(id);
      }
    } catch (e) { console.warn('Notas de otra pestaña', e); }
    avisar();
  };

  /* ---------- usar las notas ---------- */
  const CONTENIDO = ['titulo', 'texto', 'tareas', 'adjuntos', 'lugares', 'etiquetas'];
  const NOTA = { titulo: '', texto: '', tareas: [], adjuntos: [], lugares: [], etiquetas: [], fijada: false, archivada: false, borrada: null, otra: null };
  const mostrar = f => ({ ...(f.tipo === 'nota' ? NOTA : {}), ...f.datos, id: f.id, pendiente: !!f.pendiente });
  const todas = (tipo = 'nota') => [...filas.values()].filter(f => f.tipo === tipo && !f.borrar).map(mostrar);
  function una(id) { const f = filas.get(id); return f && !f.borrar ? mostrar(f) : null; }

  // Devuelve una promesa: false si no se pudo guardar en el equipo. En memoria queda siempre.
  function guardar(id, cambios, tipo = 'nota') {
    const ahora = new Date().toISOString();
    let f = filas.get(id);
    if (!f) filas.set(id, f = { id, tipo, version: 0, pendiente: true, base: null, datos: tipo === 'nota' ? { ...NOTA, creada: ahora, modificada: ahora } : {} });
    if (!f.pendiente) Object.assign(f, { pendiente: true, base: f.datos });
    f.datos = { ...f.datos, ...cambios };
    if (tipo === 'nota' && CONTENIDO.some(c => c in cambios)) f.datos.modificada = ahora;
    programar();
    avisar();
    return asentar(id);
  }
  // Para siempre, con sus adjuntos.
  function borrar(id) {
    const f = filas.get(id);
    if (!f) return Promise.resolve(true);
    Object.assign(f, { pendiente: true, borrar: true });
    programar();
    avisar();
    return asentar(id);
  }

  /* ---------- adjuntos ---------- */
  const ruta = (nota, id) => nota + '/' + id;
  const adjuntar = (nota, id, blob) => en('archivos', 'readwrite', s => s.put({ id, nota, blob, subir: true }));
  async function archivo(nota, id) {
    const hay = await en('archivos', 'readonly', s => s.get(id)).catch(() => null);
    if (hay) return hay.blob;
    const { data, error } = await sb.storage.from(ESPACIO).download(ruta(nota, id));
    if (error) throw error;
    await en('archivos', 'readwrite', s => s.put({ id, nota, blob: data, subir: false })).catch(e => console.warn('No quedó para ver sin internet', e));
    return data;
  }
  async function subirArchivos(nota, adjuntos = []) {
    for (const { id } of adjuntos) {
      const a = await en('archivos', 'readonly', s => s.get(id));
      if (!a?.subir) continue;
      const { error } = await sb.storage.from(ESPACIO).upload(ruta(nota, id), a.blob, { upsert: true, contentType: a.blob.type || 'application/octet-stream' });
      if (error) throw error;
      await en('archivos', 'readwrite', s => s.put({ ...a, subir: false }));
    }
  }
  // Los que ya no están en ninguna nota: se sacan del equipo y se anotan para sacarlos de Supabase.
  async function descartar(nota, ids) {
    if (!ids.length) return;
    await en('archivos', 'readwrite', s => { for (const id of ids) s.delete(id); });
    await varios.guardar('sobran', [...(await varios.leer('sobran') || []), ...ids.map(id => ruta(nota, id))]);
  }
  async function limpiarSobrantes() {
    const rutas = await varios.leer('sobran');
    if (!rutas?.length) return;
    const { error } = await sb.storage.from(ESPACIO).remove(rutas);
    if (error) throw error;
    await varios.guardar('sobran', []);
  }
  let trayendo = false;
  async function traerArchivos() {
    if (trayendo || navigator.connection?.saveData) return;
    trayendo = true;
    try {
      const hay = new Set(await en('archivos', 'readonly', s => s.getAllKeys()));
      for (const n of todas()) for (const a of n.borrada ? [] : n.adjuntos) {
        if (!hay.has(a.id) && a.peso <= SOLOS && navigator.onLine && listo) await archivo(n.id, a.id);
      }
    } catch (e) { console.warn('Quedaron adjuntos sin bajar a este equipo', e); }
    trayendo = false;
  }

  /* ---------- juntar lo de dos equipos ---------- */
  // Listas de cosas con nombre propio (clave). Lo que uno quitó se quita, salvo que el otro lo haya cambiado.
  function juntarLista(antes = [], mia = [], suya = [], clave) {
    const buscar = (l, x) => l.find(o => clave(o) === clave(x));
    const queda = [];
    for (const m of mia) {
      const a = buscar(antes, m), s = buscar(suya, m);
      if (!s) { if (!a || !igual(a, m)) queda.push(m); continue; }
      if (typeof m !== 'object') { queda.push(m); continue; }
      const junto = { ...s };
      for (const k of Object.keys({ ...s, ...m })) if (!igual(m[k], a?.[k])) junto[k] = m[k];
      if (m.texto && s.texto && !igual(m.texto, s.texto) && !igual(m.texto, a?.texto) && !igual(s.texto, a?.texto)) junto.texto = s.texto + ' / ' + m.texto;
      queda.push(junto);
    }
    for (const s of suya) if (!buscar(mia, s)) { const a = buscar(antes, s); if (!a || !igual(a, s)) queda.push(s); }
    return queda;
  }
  // antes: lo último que tenían los dos. Si el título o el texto cambiaron en los dos equipos, queda el que ya había
  // subido y el de este equipo va a «otra», para que la persona elija.
  function juntar(antes, mio, suyo) {
    const queda = {}, otra = { titulo: '', texto: '' };
    for (const k of Object.keys({ ...suyo, ...mio })) {
      const [a, m, s] = [antes?.[k], mio[k], suyo[k]];
      if (k === 'tareas' || k === 'adjuntos') queda[k] = juntarLista(a, m, s, o => o.id);
      else if (k === 'lugares') queda[k] = juntarLista(a, m, s, o => o.c);
      else if (k === 'etiquetas') queda[k] = juntarLista(a, m, s, o => o);
      else if (k === 'modificada') queda[k] = [m, s].filter(Boolean).sort().at(-1);
      else if (igual(m, a) || igual(m, s)) queda[k] = s;
      else if (k in otra && !igual(s, a) && s) { queda[k] = s; otra[k] = m || ''; }
      else queda[k] = m;
    }
    if (otra.titulo || otra.texto) queda.otra = { titulo: otra.titulo || queda.otra?.titulo || '', texto: (queda.otra?.texto || '') + otra.texto };
    return queda;
  }

  /* ---------- subir y bajar ---------- */
  async function traer(ids) {
    const { data, error } = await sb.from(TABLA).select('id, tipo, datos, version').in('id', ids).abortSignal(limite());
    if (error) throw error;
    return data;
  }
  const deAdjuntos = d => (d?.adjuntos || []).map(a => a.id);
  async function sacar(f) {
    filas.delete(f.id);
    await asentar(f.id);
    return descartar(f.id, [...new Set([...deAdjuntos(f.datos), ...deAdjuntos(f.base)])]);
  }
  async function borrarFila(f) {
    let q = sb.from(TABLA).delete().eq('id', f.id);
    if (f.version) q = q.eq('version', f.version);
    const { data, error } = await q.select('id').abortSignal(limite());
    if (error) throw error;
    const [s] = data.length ? [] : await traer([f.id]);
    if (!s) return sacar(f);
    // Se cambió en otro equipo después de verla acá: no se borra, vuelve como está allá.
    filas.set(f.id, { id: f.id, tipo: s.tipo, datos: s.datos, version: s.version, pendiente: false, base: null });
    await asentar(f.id);
  }
  async function subirFila(id) {
    for (let vueltas = 0; vueltas < 8; vueltas++) {
      const f = filas.get(id);
      if (!f?.pendiente) return;
      if (f.borrar) return borrarFila(f);
      const van = f.datos, antes = f.base;
      await subirArchivos(id, van.adjuntos);
      const { data, error } = await (f.version
        ? sb.from(TABLA).update({ datos: van, version: f.version + 1 }).eq('id', id).eq('version', f.version)
        : sb.from(TABLA).insert({ id, tipo: f.tipo, datos: van })).select('version').abortSignal(limite());
      if (error && error.code !== '23505') throw error; // 23505: ya había subido y no llegó la respuesta
      const g = filas.get(id); // otra pestaña pudo reemplazarla mientras tanto
      if (!g) return;
      if (!error && data.length) {
        Object.assign(g, { version: data[0].version, base: van });
        if (!g.borrar && igual(g.datos, van)) Object.assign(g, { pendiente: false, base: null });
        await asentar(id);
        const quedan = new Set([...deAdjuntos(van), ...deAdjuntos(g.datos)]);
        await descartar(id, deAdjuntos(antes).filter(a => !quedan.has(a)));
        continue;
      }
      const [s] = await traer([id]);
      if (!s) { // la borraron para siempre en otro equipo, pero acá se siguió escribiendo: vuelve a subir entera
        Object.assign(g, { version: 0, base: null });
        for (const a of deAdjuntos(g.datos)) {
          const guardado = await en('archivos', 'readonly', o => o.get(a));
          if (guardado) await en('archivos', 'readwrite', o => o.put({ ...guardado, subir: true }));
        }
      } else {
        Object.assign(g, { datos: juntar(g.base, g.datos, s.datos), base: s.datos, version: s.version });
        if (!g.borrar && igual(g.datos, s.datos)) Object.assign(g, { pendiente: false, base: null });
      }
      await asentar(id);
    }
    programar(5000); // se sigue escribiendo: va otra tanda
  }
  async function bajar() {
    const hay = new Map();
    for (;;) { // Supabase entrega de a 1000
      const { data, error } = await sb.from(TABLA).select('id, version').order('id').range(hay.size, hay.size + 999).abortSignal(limite());
      if (error) throw error;
      for (const f of data) hay.set(f.id, f.version);
      if (data.length < 1000) break;
    }
    const faltan = [...hay].filter(([id, v]) => !filas.get(id)?.pendiente && filas.get(id)?.version !== v).map(([id]) => id);
    while (faltan.length) for (const s of await traer(faltan.splice(0, 50))) {
      if (filas.get(s.id)?.pendiente || !listo) continue;
      filas.set(s.id, { ...s, pendiente: false, base: null });
      asentar(s.id);
    }
    for (const f of [...filas.values()]) if (!f.pendiente && f.version && !hay.has(f.id)) { // borrada para siempre en otro equipo
      filas.delete(f.id);
      asentar(f.id);
      await en('archivos', 'readwrite', s => { for (const id of deAdjuntos(f.datos)) s.delete(id); });
    }
    await escribiendo;
  }

  let listo = false, enCurso = null, otraVez = false, espera = 0, sinSubir = '';
  async function vuelta() {
    let mal = null;
    for (const { id } of pendientes()) {
      try { await subirFila(id); } catch (e) { mal = e; console.warn('Quedó una nota sin subir', e); if (!navigator.onLine) break; }
    }
    await limpiarSobrantes().catch(e => console.warn('Quedaron adjuntos por borrar', e));
    await bajar();
    if (mal) throw mal;
  }
  function sincronizar() {
    if (!listo || !navigator.onLine || !adentro()) return Promise.resolve();
    if (enCurso) { otraVez = true; return enCurso; }
    return enCurso = (async () => {
      await null;
      try {
        do {
          otraVez = false;
          await (navigator.locks ? navigator.locks.request(BASE, vuelta) : vuelta()); // una pestaña por vez
        } while (otraVez);
        sinSubir = '';
        traerArchivos();
      } catch (e) {
        console.warn('Notas: no se pudo sincronizar', e);
        sinSubir = 'mal';
        if (pendientes().length) programar(60000);
      } finally { enCurso = null; }
      avisar();
    })();
  }
  function programar(ms = 1500) { clearTimeout(espera); espera = setTimeout(sincronizar, ms); }

  let entro = false;
  async function iniciar() {
    if (adentro() === entro) return;
    entro = adentro();
    if (!entro) { listo = false; filas.clear(); return avisar(); }
    try {
      for (const f of await en('filas', 'readonly', s => s.getAll())) if (!filas.has(f.id)) filas.set(f.id, f);
    } catch (e) { console.warn('No se pudieron leer las notas de este equipo', e); falla = true; }
    if (!entro) return filas.clear();
    listo = true;
    contar();
    avisar();
    sincronizar();
  }
  new MutationObserver(iniciar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-entro'] });
  addEventListener('online', sincronizar);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });
  queueMicrotask(iniciar);

  return { TOPE, todas, una, guardar, borrar, adjuntar, archivo, sincronizar, juntar, varios,
    alCambiar: f => { oyentes.add(f); }, pendientes: () => pendientes().length,
    get listo() { return listo; }, get falla() { return falla; }, get conProblemas() { return !!sinSubir; } };
})();
