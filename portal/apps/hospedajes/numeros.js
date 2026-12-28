// Los números de los hospedajes. Los que no tienen WHQ llevan uno propio: S/N0001, S/N0002…
// La lista está en Supabase (hospedajes_numeros), así no se repiten entre equipos, y hay una copia acá para trabajar sin internet.
const Numeros = (() => {
  const COPIA = 'portal_hospedajes_numeros'; // también se borra al cerrar sesión, en comun/ingreso.js
  // Los que faltan subir. No se borran al cerrar sesión, para no perderlos.
  const PENDIENTES = 'portal_hospedajes_sin_subir';
  const TABLA = 'hospedajes_numeros';
  const leer = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const guardar = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const pendientes = () => leer(PENDIENTES) || [];
  const limite = () => AbortSignal.timeout(10000);

  // «s/n 4» y «S/N0004» son el mismo número.
  function normal(n) {
    const t = String(n ?? '').trim().toUpperCase(), m = t.match(/^S\s*\/?\s*N\s*[°º.\-]?\s*0*(\d+)$/);
    return m ? 'S/N' + m[1].padStart(4, '0') : t;
  }
  const llano = s => String(s ?? '').normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase();
  const mismaDireccion = (a, b) => llano(a.direccion) === llano(b.direccion);
  // Una vivienda se reconoce por su circuito; si falta, por la dirección.
  const mismaCasa = (a, b) => llano(a.circuito) && llano(b.circuito) ? llano(a.circuito) === llano(b.circuito) : mismaDireccion(a, b);

  const conocidos = () => leer(COPIA) !== null;
  function todos() {
    const copia = leer(COPIA) || [], hay = new Set(copia.map(f => f.numero));
    return [...copia, ...pendientes().filter(f => !hay.has(f.numero))];
  }
  const duenoDe = numero => todos().find(f => f.numero === normal(numero));
  // El último número que se le dio a esa vivienda.
  const deLaCasa = v => todos().filter(f => mismaCasa(f, v)).pop();
  function siguiente(otros = []) {
    const usados = [...todos().map(f => f.numero), ...otros.map(normal)].map(n => +(n.match(/^S\/N(\d+)$/) || [])[1] || 0);
    return 'S/N' + String(Math.max(0, ...usados) + 1).padStart(4, '0');
  }

  // Anota el número de una vivienda. Si ya es de otra, no lo anota y devuelve cuál.
  function anotar(v) {
    const numero = normal(v.whq); if (!numero) return null;
    const otro = duenoDe(numero);
    if (otro) return mismaCasa(otro, v) ? null : otro;
    guardar(PENDIENTES, [...pendientes(), { numero, circuito: v.circuito || '', provincia: v.provincia || '', zona: v.zona || '', direccion: v.direccion || '' }]);
    actualizar();
    return null;
  }

  async function bajar() {
    const { data, error } = await Portal.sb.from(TABLA).select('*').order('creado').order('numero').limit(1000).abortSignal(limite());
    if (error) throw error;
    guardar(COPIA, data);
  }
  async function subir() {
    for (let f; (f = pendientes()[0]);) {
      const { error } = await Portal.sb.from(TABLA).insert(f).abortSignal(limite());
      if (error && error.code !== '23505') throw error;
      if (error) await bajar(); // ese número ya estaba: puede ser de la misma vivienda o de otra
      else guardar(COPIA, [...(leer(COPIA) || []), f]);
      const otro = error && (leer(COPIA) || []).find(o => o.numero === f.numero);
      const resto = pendientes().filter(p => p.numero !== f.numero);
      if (otro && !mismaCasa(otro, f)) {
        const nuevo = /^S\/N\d+$/.test(f.numero) ? siguiente() : '';
        guardar(PENDIENTES, nuevo ? [{ ...f, numero: nuevo }, ...resto] : resto);
        api.alChocar?.(f, otro, nuevo);
      } else guardar(PENDIENTES, resto);
    }
  }
  // Sube lo pendiente y baja la lista. Devuelve true si quedó al día.
  let enCurso = null, otraVez = false;
  function actualizar() {
    if (enCurso) { otraVez = true; return enCurso; }
    enCurso = (async () => {
      await null; // para que enCurso ya esté puesto cuando termine, aunque corte enseguida
      try {
        do {
          otraVez = false;
          if (!navigator.onLine || !('entro' in document.documentElement.dataset)) return false;
          await subir(); await bajar();
        } while (otraVez);
        return true;
      } catch (e) { console.warn('No se pudieron actualizar los números', e); return false; }
      finally { enCurso = null; api.alCambiar?.(); }
    })();
    return enCurso;
  }
  async function quitar(numero) {
    if (pendientes().some(f => f.numero === numero)) { guardar(PENDIENTES, pendientes().filter(f => f.numero !== numero)); return; }
    const { error } = await Portal.sb.from(TABLA).delete().eq('numero', numero).abortSignal(limite());
    if (error) throw error;
    guardar(COPIA, (leer(COPIA) || []).filter(f => f.numero !== numero));
  }

  addEventListener('online', actualizar);
  const api = { normal, mismaCasa, mismaDireccion, conocidos, todos, pendientes, duenoDe, deLaCasa, siguiente, anotar, actualizar, quitar, alChocar: null, alCambiar: null };
  return api;
})();
