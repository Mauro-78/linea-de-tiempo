// Un .pptx es un ZIP. Acá se lee de a pedazos y se vuelve a armar copiando tal cual lo que no cambió:
// así un ppt de 170 MB se abre y se guarda enseguida y sin llenar la memoria, también en un celular.
const Paquete = (() => {
  const TABLA = new Uint32Array(256).map((_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
  function crc32(b) { let c = ~0; for (let i = 0; i < b.length; i++) c = TABLA[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
  const leer = async (blob, desde, hasta) => new DataView(await blob.slice(desde, hasta).arrayBuffer());
  const pasar = (blob, filtro) => new Response(blob.stream().pipeThrough(filtro));
  const DANIADO = 'El archivo está dañado o no es un .pptx.';

  // partes: nombre → { metodo, crc, comprimido, tamanio, lugar }. cambios: nombre → texto, Blob o null (quitada).
  async function abrir(blob) {
    const inicio = await leer(blob, 0, 8);
    if (inicio.byteLength < 8) throw new Error(DANIADO);
    if (inicio.getUint32(0) === 0xD0CF11E0) throw new Error('Este archivo tiene contraseña o es del formato viejo (.ppt). Abrilo en PowerPoint y guardalo como .pptx sin contraseña.');
    const cola = await leer(blob, Math.max(0, blob.size - 65557), blob.size);
    let f = cola.byteLength - 22;
    while (f >= 0 && cola.getUint32(f, true) !== 0x06054b50) f--;
    if (f < 0) throw new Error(DANIADO);
    const cuantas = cola.getUint16(f + 10, true), largo = cola.getUint32(f + 12, true), donde = cola.getUint32(f + 16, true);
    if (donde === 0xFFFFFFFF) throw new Error('El archivo es demasiado grande para abrirlo acá.');
    const d = await leer(blob, donde, donde + largo), partes = new Map();
    for (let i = 0, p = 0; i < cuantas; i++) {
      if (p + 46 > d.byteLength || d.getUint32(p, true) !== 0x02014b50) throw new Error(DANIADO);
      const n = d.getUint16(p + 28, true), nombre = new TextDecoder().decode(new Uint8Array(d.buffer, p + 46, n));
      if (!nombre.endsWith('/')) partes.set(nombre, { metodo: d.getUint16(p + 10, true), crc: d.getUint32(p + 16, true), comprimido: d.getUint32(p + 20, true), tamanio: d.getUint32(p + 24, true), lugar: d.getUint32(p + 42, true) });
      p += 46 + n + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
    }
    return crear(blob, partes);
  }

  function crear(fuente, partes) {
    const cambios = new Map();
    async function crudo(p) {
      const c = await leer(fuente, p.lugar, p.lugar + 30);
      if (c.byteLength < 30 || c.getUint32(0, true) !== 0x04034b50) throw new Error(DANIADO);
      const d = p.lugar + 30 + c.getUint16(26, true) + c.getUint16(28, true);
      return fuente.slice(d, d + p.comprimido);
    }
    return {
      cambios,
      // La misma información guardada en otro lado (la copia del equipo).
      mudar(blob) { if (blob.size === fuente.size) fuente = blob; },
      get fuente() { return fuente; },
      nombres: () => [...new Set([...partes.keys(), ...cambios.keys()])].filter(n => cambios.get(n) !== null),
      crc: n => partes.get(n)?.crc,
      tiene: n => cambios.has(n) ? cambios.get(n) !== null : partes.has(n),
      async blob(n) {
        if (cambios.has(n)) return new Blob([cambios.get(n)]);
        const p = partes.get(n);
        if (!p) throw new Error('Falta una parte del ppt: ' + n);
        if (p.metodo !== 0 && p.metodo !== 8) throw new Error(DANIADO);
        const b = await crudo(p);
        return p.metodo ? pasar(b, new DecompressionStream('deflate-raw')).blob() : b;
      },
      async texto(n) { return (await this.blob(n)).text(); },
      async armar(tipo) {
        const cuerpo = [], indice = [], hoy = new Date();
        const hora = hoy.getHours() << 11 | hoy.getMinutes() << 5 | hoy.getSeconds() >> 1;
        const fecha = hoy.getFullYear() - 1980 << 9 | hoy.getMonth() + 1 << 5 | hoy.getDate();
        let lugar = 0;
        for (const n of this.nombres()) {
          let p = partes.get(n), datos;
          if (cambios.has(n)) {
            const c = cambios.get(n), entero = new Blob([c]), esTexto = typeof c === 'string';
            datos = esTexto ? await pasar(entero, new CompressionStream('deflate-raw')).blob() : entero;
            p = { metodo: esTexto ? 8 : 0, crc: crc32(new Uint8Array(await entero.arrayBuffer())), comprimido: datos.size, tamanio: entero.size };
          } else datos = await crudo(p);
          const nombre = new TextEncoder().encode(n);
          const comun = v => { // lo que se repite en el encabezado de cada parte y en el índice
            [[20, 2], [0x800, 2], [p.metodo, 2], [hora, 2], [fecha, 2], [p.crc, 4], [p.comprimido, 4], [p.tamanio, 4], [nombre.length, 2], [0, 2]]
              .reduce((o, [x, t]) => { v['setUint' + t * 8](o, x, true); return o + t; }, v.byteLength === 30 ? 4 : 6);
          };
          const local = new DataView(new ArrayBuffer(30)), ind = new DataView(new ArrayBuffer(46));
          local.setUint32(0, 0x04034b50, true); comun(local);
          ind.setUint32(0, 0x02014b50, true); ind.setUint16(4, 20, true); comun(ind); ind.setUint32(42, lugar, true);
          cuerpo.push(local, nombre, datos); indice.push(ind, nombre);
          lugar += 30 + nombre.length + datos.size;
        }
        const largo = indice.reduce((s, x) => s + x.byteLength, 0), fin = new DataView(new ArrayBuffer(22));
        if (lugar + largo > 0xFFFFFFFE) throw new Error('El ppt quedó demasiado grande para guardarlo.');
        fin.setUint32(0, 0x06054b50, true);
        fin.setUint16(8, indice.length / 2, true); fin.setUint16(10, indice.length / 2, true);
        fin.setUint32(12, largo, true); fin.setUint32(16, lugar, true);
        return new Blob([...cuerpo, ...indice, fin], { type: tipo });
      }
    };
  }

  /* ---------- copia en este equipo, por si se cierra sin guardar ---------- */
  // «partes» guarda: «base» (el ppt como se abrió), «c:ruta» (lo cambiado) y «o:…» (fotos originales, para volver a ajustarlas).
  let base = null, cola = Promise.resolve(), activa = false;
  const pedido = r => new Promise((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  function abrirBase() {
    return base ||= new Promise((ok, mal) => {
      const r = indexedDB.open('portal-condicion', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('partes');
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); base = null; }; ok(r.result); };
      r.onerror = () => { base = null; mal(r.error); };
    });
  }
  async function escribir(fn) {
    const t = (await abrirBase()).transaction('partes', 'readwrite'), s = t.objectStore('partes');
    const fin = new Promise((ok, mal) => { t.oncomplete = ok; t.onabort = () => mal(t.error); });
    fn(s); await fin;
  }
  const enCola = fn => cola = cola.then(fn, fn);
  const copia = {
    // Con dos pestañas abiertas, solo la primera guarda copia.
    async empezar() {
      activa = await new Promise(ok => navigator.locks
        ? navigator.locks.request('portal-condicion', { ifAvailable: true }, l => { ok(!!l); return l ? new Promise(() => {}) : undefined; }).catch(() => ok(false))
        : ok(true));
      if (!activa) return null;
      const s = (await abrirBase()).transaction('partes').objectStore('partes');
      const [claves, valores] = await Promise.all([pedido(s.getAllKeys()), pedido(s.getAll())]);
      const m = new Map(claves.map((k, i) => [k, valores[i]]));
      if (m.has('base') && m.has('estado')) return m;
      if (m.size) await escribir(s => s.clear());
      return null;
    },
    // Guarda el ppt entero y pasa a leer de esa copia: si el original se mueve o cambia, no afecta.
    entero: paquete => enCola(async () => {
      if (!activa) return;
      await escribir(s => { s.clear(); s.put(paquete.fuente, 'base'); });
      paquete.mudar(await pedido((await abrirBase()).transaction('partes').objectStore('partes').get('base')));
    }),
    sumar: cosas => enCola(async () => { if (activa) await escribir(s => { for (const [k, v] of cosas) s.put(v, k); }); }),
    borrar: () => enCola(async () => { if (activa) await escribir(s => s.clear()); })
  };
  return { abrir, copia };
})();
