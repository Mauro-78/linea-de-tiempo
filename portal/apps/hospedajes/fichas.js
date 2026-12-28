// Lo que el Mapa de Cuba muestra de cada hospedaje: sus datos, sin las fotos (tabla hospedajes_fichas), y sus dos
// diapositivas como imágenes livianas (espacio privado «hospedajes» de Supabase). Solo los ve el dueño.
// Va después de comunes.js y numeros.js: cada ficha cuelga del número de la vivienda, así que primero suben los números.
const Fichas = (() => {
  const TABLA = 'hospedajes_fichas', ESPACIO = 'hospedajes';
  // Lo que falta subir. No se borra al cerrar sesión, para no perderlo. Datos: { número: { datos, soloSiFalta } }.
  const PENDIENTES = 'portal_hospedajes_fichas_sin_subir';
  const IMAGENES = 'hospedajes-sin-subir'; // copia del navegador con las diapositivas por subir
  const CAMPOS = ['provincia', 'zona', 'direccion', 'coordenadas', 'estadoOcup', 'ocupantes', 'asignacion', 'capacitadores', 'circuito',
    'congregacion', 'm2', 'ambientes', 'estadoGeneral', 'distribucion', 'observaciones', 'equipos'];
  const leer = () => { try { return JSON.parse(localStorage.getItem(PENDIENTES)) || {}; } catch (e) { return {}; } };
  const guardar = p => localStorage.setItem(PENDIENTES, JSON.stringify(p));
  const limite = () => AbortSignal.timeout(20000);
  const { rutas } = Hospedaje;
  const clave = ruta => new URL('sin-subir/' + ruta, location.href).href;
  const ultimas = new Map(); // lo último que se anotó de cada una, para no subir lo mismo dos veces

  // Solo si el número ya es de esa vivienda: con uno repetido o a medio escribir se pisaría la ficha de otra.
  const propia = v => { const d = Numeros.duenoDe(v.whq); return !!d && Numeros.mismaCasa(d, v); };

  // soloSiFalta: al abrir un PPT, que puede ser viejo, no se pisa lo que ya está en el mapa.
  function anotar(v, soloSiFalta = false) {
    if (!propia(v)) return false;
    const numero = Numeros.normal(v.whq), datos = Object.fromEntries(CAMPOS.map(c => [c, String(v[c] ?? '').trim()])), texto = JSON.stringify(datos);
    if (ultimas.get(numero) === texto) return true;
    if (!soloSiFalta) ultimas.set(numero, texto);
    const p = leer();
    if (soloSiFalta && p[numero]) return true;
    p[numero] = { datos, soloSiFalta };
    guardar(p);
    actualizar();
    return true;
  }

  // Guarda las dos diapositivas. imagenes es una función: solo se dibujan si hacen falta.
  async function presentar(v, imagenes) {
    if (!propia(v) || !window.caches) return;
    const numero = Numeros.normal(v.whq), blobs = await imagenes(), c = await caches.open(IMAGENES);
    await Promise.all(rutas(numero).map((r, i) => c.put(clave(r), new Response(blobs[i], { headers: { 'content-type': blobs[i].type, 'x-numero': encodeURIComponent(numero) } }))));
    actualizar();
  }

  // Los números que ya tienen presentación guardada, o por subir. null si no se pudo preguntar.
  async function conPresentacion() {
    const { data, error } = await Portal.sb.from(TABLA).select('numero').not('presentacion', 'is', null).abortSignal(limite());
    return error ? null : new Set([...data.map(f => f.numero), ...await enCola()]);
  }
  async function enCola() {
    const c = await caches.open(IMAGENES), numeros = new Set();
    for (const k of await c.keys()) numeros.add(decodeURIComponent((await c.match(k)).headers.get('x-numero')));
    return [...numeros];
  }
  async function sacarDeCola(numero) { const c = await caches.open(IMAGENES); for (const r of rutas(numero)) await c.delete(clave(r)); }

  async function subirDatos() {
    for (let numero; (numero = Object.keys(leer())[0]);) {
      const { datos, soloSiFalta } = leer()[numero], texto = JSON.stringify(datos);
      const { data: hay, error } = await Portal.sb.from(TABLA).select('numero, datos').abortSignal(limite());
      if (error) throw error;
      const repetidas = hay.filter(f => f.numero !== numero && Numeros.mismaCasa(f.datos, datos) && Numeros.mismaDireccion(f.datos, datos));
      const vieja = hay.find(f => f.numero === numero);
      const duena = Numeros.duenoDe(numero);
      if (duena && Numeros.mismaCasa(duena, datos) && !(soloSiFalta && (vieja || repetidas.length))) {
        // El Excel suele venir sin estos dos, que salen de los nombres de las fotos: no se borran los que ya estaban.
        for (const c of ['equipos', 'distribucion']) datos[c] ||= vieja?.datos[c] || '';
        const r = await Portal.sb.from(TABLA).upsert({ numero, datos, actualizado: new Date().toISOString() }).abortSignal(limite());
        if (r.error && r.error.code !== '23503') throw r.error; // 23503: ese número se quitó de la lista
        // La misma vivienda con su número anterior: queda solo la nueva.
        if (!r.error) for (const f of repetidas) await borrar(f.numero);
      }
      const p = leer();
      if (JSON.stringify(p[numero]?.datos) === texto) { delete p[numero]; guardar(p); } // si cambió mientras subía, va otra vuelta
    }
  }
  async function subirImagenes() {
    const c = await caches.open(IMAGENES);
    for (const numero of await enCola()) {
      const listas = await Promise.all(rutas(numero).map(r => c.match(clave(r))));
      const { data, error } = await Portal.sb.from(TABLA).select('numero').eq('numero', numero).abortSignal(limite());
      if (error) throw error;
      if (data.length && listas.every(Boolean)) {
        const blobs = await Promise.all(listas.map(r => r.blob()));
        const subidas = await Promise.all(rutas(numero).map((r, i) => Portal.sb.storage.from(ESPACIO).upload(r, blobs[i], { upsert: true, contentType: blobs[i].type })));
        const mal = subidas.find(s => s.error); if (mal) throw mal.error;
        const r = await Portal.sb.from(TABLA).update({ presentacion: new Date().toISOString() }).eq('numero', numero).abortSignal(limite());
        if (r.error) throw r.error;
      }
      await sacarDeCola(numero);
    }
  }
  async function borrar(numero) {
    const i = await Portal.sb.storage.from(ESPACIO).remove(rutas(numero)); if (i.error) throw i.error;
    const { error } = await Portal.sb.from(TABLA).delete().eq('numero', numero).abortSignal(limite()); if (error) throw error;
  }

  let enCurso = null, otraVez = false;
  function actualizar() {
    if (enCurso) { otraVez = true; return enCurso; }
    enCurso = (async () => {
      await null;
      try {
        do {
          otraVez = false;
          if (!await Numeros.actualizar()) return false;
          await subirDatos();
          if (window.caches) await subirImagenes();
        } while (otraVez);
        return true;
      } catch (e) { console.warn('Quedaron hospedajes sin subir al mapa', e); return false; }
      finally { enCurso = null; }
    })();
    return enCurso;
  }

  // Al cambiar un número repetido, la ficha que esperaba con el viejo pasa al nuevo. Sus imágenes muestran el viejo: se descartan.
  function renumerar(viejo, nuevo) {
    const p = leer();
    if (p[viejo] && nuevo) p[nuevo] = p[viejo];
    delete p[viejo]; ultimas.delete(viejo);
    guardar(p);
    if (window.caches) sacarDeCola(viejo).catch(() => {});
  }
  async function quitar(numero) {
    if (window.caches) await sacarDeCola(numero);
    const p = leer(); delete p[numero]; guardar(p); ultimas.delete(numero);
    if (navigator.onLine) await borrar(numero);
  }

  addEventListener('online', actualizar);
  return { anotar, presentar, conPresentacion, actualizar, renumerar, quitar };
})();
