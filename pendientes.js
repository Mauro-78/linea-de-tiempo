// Los cambios hechos sin internet: se guardan en este equipo (IndexedDB) y se suben cuando vuelve la conexión.
// Cada cambio pendiente guarda «base» (cómo estaba el evento en la nube cuando se empezó a cambiar) y «nuevo»
// (cómo quedó; null si se borró). Comparando los dos con lo que hay en la nube se sabe si también lo cambiaron
// desde otro equipo. Lo que se cambió en un solo lado se junta solo; si es lo mismo en los dos, elige la persona.
const Pendientes = (() => {
  const TABLA = 'cambios';
  let abierta;
  function base() {
    return abierta ||= new Promise((res, rej) => {
      const p = indexedDB.open('lt-pendientes', 1);
      p.onupgradeneeded = () => p.result.createObjectStore(TABLA, { keyPath: 'clave' });
      p.onsuccess = () => { p.result.onversionchange = () => { p.result.close(); abierta = null; }; res(p.result); };
      p.onerror = () => { abierta = null; rej(p.error); };
    });
  }
  // Hace todo dentro de una sola operación: «fn» recibe la tabla y devuelve el resultado con listo().
  async function operar(modo, fn) {
    const db = await base();
    return new Promise((res, rej) => {
      const t = db.transaction(TABLA, modo, modo === 'readwrite' ? { durability: 'strict' } : undefined);
      let salida;
      fn(t.objectStore(TABLA), v => { salida = v; });
      t.oncomplete = () => res(salida);
      t.onerror = t.onabort = () => rej(new Error('No se pudo guardar el cambio en este equipo'));
    });
  }
  const clave = (uid, tipo, id) => `${uid}|${tipo}|${id}`;

  const listar = uid => operar('readonly', (t, listo) => {
    t.getAll().onsuccess = e => listo(e.target.result.filter(c => c.uid === uid).sort((a, b) => a.cuando - b.cuando));
  });

  // Si ya había un cambio pendiente de lo mismo, se junta con ese y se conserva su «base».
  function poner(c) {
    c = { fotos: {}, quitar: [], intentado: false, ...c, clave: clave(c.uid, c.tipo, c.id), marca: Math.random(), cuando: Date.now() };
    return operar('readwrite', t => {
      t.get(c.clave).onsuccess = e => {
        const antes = e.target.result;
        if (antes) {
          c.base = antes.base; c.cuando = antes.cuando; c.intentado ||= antes.intentado;
          c.fotos = { ...antes.fotos, ...c.fotos };
          c.quitar = [...new Set([...antes.quitar, ...c.quitar])];
        }
        if (c.nuevo && c.tipo === 'evento') for (const f of Object.keys(c.fotos)) if (!c.nuevo.imagenes.includes(f)) delete c.fotos[f];
        // Se creó y se borró sin llegar nunca a la nube: no queda nada para subir.
        if (!c.nuevo && !c.base && !c.intentado) t.delete(c.clave); else t.put(c);
      };
    });
  }

  // Cambia datos de un pendiente (por ejemplo, el aviso de un error) sin pisar lo que se haya editado mientras tanto.
  const anotar = (c, datos) => operar('readwrite', t => {
    t.get(c.clave).onsuccess = e => { if (e.target.result) t.put({ ...e.target.result, ...datos }); };
  });

  // Ya subió. Si mientras subía se volvió a editar, esa edición sigue pendiente y parte de lo que quedó en la nube.
  const subido = (c, enLaNube) => operar('readwrite', t => {
    t.get(c.clave).onsuccess = e => {
      const ahora = e.target.result;
      if (!ahora) return;
      if (ahora.marca === c.marca) t.delete(c.clave); else t.put({ ...ahora, base: enLaNube, error: null, conflicto: null });
    };
  });

  const quitar = claves => operar('readwrite', t => { claves.forEach(k => t.delete(k)); });

  // ── Comparar versiones de un evento ──
  const PARTES = {
    'Título': ['titulo'], 'Inicio': ['anio_inicio', 'mes_dia_inicio'], 'Fin': ['anio_fin', 'mes_dia_fin', 'en_curso'],
    'Categoría': ['categoria_id'], 'Descripción': ['descripcion'], 'Enlaces': ['enlaces'], 'Fotos': ['imagenes']
  };
  const parte = (e, campos) => JSON.stringify(campos.map(k => e[k] ?? null));
  const distintas = (a, b) => Object.keys(PARTES).filter(p => parte(a, PARTES[p]) !== parte(b, PARTES[p]));

  // Devuelve el evento con los cambios de los dos lados y las partes que se cambiaron distinto en cada uno.
  function juntar(base, mio, nube) {
    const mias = distintas(base, mio), suyas = distintas(base, nube), chocan = distintas(mio, nube).filter(p => mias.includes(p) && suyas.includes(p));
    const junto = { ...nube };
    mias.filter(p => !chocan.includes(p)).forEach(p => PARTES[p].forEach(k => { junto[k] = mio[k]; }));
    return { junto, chocan };
  }

  return { clave, listar, poner, anotar, subido, quitar, distintas, juntar };
})();
