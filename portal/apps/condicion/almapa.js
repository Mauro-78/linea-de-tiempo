// Guarda la diapositiva de cada AH como una imagen liviana, para verla en el Mapa de Cuba, en «Evaluaciones (LCA)».
// Las imágenes van al espacio privado «cuba-diapositivas» de Supabase y la tabla cuba_diapositivas dice cuáles hay.
// Solo las ve el dueño. El ppt no sale del equipo. Cada diapositiva se reconoce por su código WHQ.
const AlMapa = (() => {
  const { sb } = Portal;
  const TABLA = 'cuba_diapositivas', ESPACIO = 'cuba-diapositivas';
  const COLA = 'condicion-sin-subir'; // copia del navegador con lo que falta subir; se borra al cerrar sesión, en comun/ingreso.js
  const ANCHO = 1600, CALIDAD = 0.82;
  // Los estilos de «.hoja» que hacen falta adentro de la imagen.
  const ESTILO = '*{box-sizing:border-box}.hoja{position:relative;overflow:hidden}.el,img,.hoja>svg{position:absolute}.hoja>svg{left:0;top:0}img{max-width:none}.txt{position:absolute;inset:0;display:flex;flex-direction:column;line-height:1.2}';
  const limite = () => AbortSignal.timeout(20000);
  const clave = codigo => new URL('sin-subir/' + codigo, location.href).href;
  const codigo = d => { const m = (Diapo.texto(Diapo.buscar(d, 'WHQ')) || '').match(/([A-Z]{3})\s?(\d{4})(?!\d)/i); return m && m[1].toUpperCase() + m[2]; };
  const plural = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);

  /* ---------- la imagen ---------- */
  // Resume lo que se ve. Así se sabe si cambió aunque PowerPoint haya reescrito el archivo por dentro.
  async function huella(paq, d, ancho, alto) {
    const h = document.createElement('div');
    await Diapo.dibujar(d, h, ancho, alto, ANCHO / ancho, a => 'data:,' + paq.crc(a));
    for (const e of h.querySelectorAll('[data-id]')) e.removeAttribute('data-id');
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(h.style.background + h.innerHTML));
    return [...new Uint8Array(b, 0, 16)].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  // Una foto achicada y escrita como texto, porque adentro de la imagen no se puede apuntar a otro archivo.
  async function foto(paq, archivo) {
    if (!paq.tiene(archivo)) return '';
    const datos = (await paq.blob(archivo)).slice(0, undefined, tipoDe(archivo)), c = document.createElement('canvas');
    const b = await createImageBitmap(datos).catch(() => null);
    if (!b) return ''; // un tipo de imagen que el navegador no sabe abrir: tampoco se ve en la app
    const e = Math.min(1, ANCHO / Math.max(b.width, b.height));
    c.width = Math.max(1, Math.round(b.width * e)); c.height = Math.max(1, Math.round(b.height * e));
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height); b.close();
    return c.toDataURL('image/webp', 0.92);
  }
  async function imagen(paq, d, ancho, alto) {
    const h = document.createElement('div'), c = document.createElement('canvas');
    h.className = 'hoja';
    await Diapo.dibujar(d, h, ancho, alto, ANCHO / ancho, a => foto(paq, a));
    c.width = ANCHO; c.height = Math.round(ANCHO * alto / ancho);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${c.width}" height="${c.height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml"><style>${ESTILO}</style>${new XMLSerializer().serializeToString(h)}</div></foreignObject></svg>`;
    const i = new Image();
    i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await i.decode();
    c.getContext('2d').drawImage(i, 0, 0);
    const aBlob = tipo => new Promise(ok => c.toBlob(ok, tipo, CALIDAD));
    let b = await aBlob('image/webp');
    if (b?.type !== 'image/webp') b = await aBlob('image/jpeg'); // algún navegador no sabe hacer WebP
    if (!b) throw new Error('No se pudo armar la imagen de la diapositiva');
    return b;
  }

  /* ---------- subir ---------- */
  async function mandar(cod, h, blob) {
    const s = await sb.storage.from(ESPACIO).upload(cod, blob, { upsert: true, contentType: blob.type });
    if (s.error) throw s.error;
    const { error } = await sb.from(TABLA).upsert({ codigo: cod, huella: h, actualizado: new Date().toISOString() }).abortSignal(limite());
    if (error) throw error;
    await (await caches.open(COLA)).delete(clave(cod)); // lo que esperaba de antes ya no va
  }
  async function guardadas() {
    if (!navigator.onLine) return null;
    const { data, error } = await sb.from(TABLA).select('codigo, huella').abortSignal(limite());
    if (error) { console.warn('Diapositivas del mapa', error); return null; }
    return new Map(data.map(f => [f.codigo, f.huella]));
  }
  async function quitar(codigos) {
    const s = await sb.storage.from(ESPACIO).remove(codigos); if (s.error) throw s.error;
    const { error } = await sb.from(TABLA).delete().in('codigo', codigos).abortSignal(limite()); if (error) throw error;
  }
  async function subirCola() {
    const c = await caches.open(COLA);
    for (const k of await c.keys()) {
      const r = await c.match(k);
      await mandar(k.url.split('/').pop(), r.headers.get('x-huella'), await r.blob());
    }
  }

  /* ---------- comparar el ppt con lo que ya está en el mapa ---------- */
  // Un trabajo por vez. Si se abre otro ppt o se vuelve a guardar, el anterior se corta y sigue el nuevo.
  let cola = Promise.resolve(), actual = null, contar = () => {};
  const enCola = fn => cola = cola.then(fn).catch(e => { console.warn('Diapositivas para el mapa', e); contar('No se pudieron pasar todas las diapositivas al Mapa de Cuba. Se completan la próxima vez que abras el ppt.'); });

  // cambiadas: al guardar, los códigos que se tocaron; esos pisan lo que hay. Al abrir no se sabe si el ppt es
  // el más nuevo: se suman las que faltan, y si hay distintas se pregunta.
  function revisar(blob, cambiadas) {
    const t = actual = { blob, preguntar: !cambiadas, pisar: new Set([...(cambiadas || []), ...(cambiadas && actual?.pisar || [])]), falta: true };
    return enCola(() => hacer(t));
  }
  async function hacer(t) {
    if (t !== actual || !window.caches) return;
    const paq = await Paquete.abrir(t.blob), { ancho, alto, lista } = await Diapo.presentacion(paq), suyas = new Map(), fuera = new Set();
    for (const d of lista) {
      const c = codigo(d);
      if (c && !suyas.has(c)) suyas.set(c, d);
      else if (c || Diapo.buscar(d, 'Titulo')) fuera.add(c || Diapo.titulo(d));
    }
    for (const c of fuera) suyas.delete(c); // con un código repetido no se sabe cuál es la buena
    if (!suyas.size) return;
    const huellas = new Map();
    for (const [c, d] of suyas) huellas.set(c, await huella(paq, d, ancho, alto));
    const hay = await guardadas();
    if (t !== actual) return;
    if (hay && t.preguntar) {
      const distintas = [...suyas.keys()].filter(c => hay.has(c) && hay.get(c) !== huellas.get(c)), sobran = [...hay.keys()].filter(c => !suyas.has(c) && !fuera.has(c));
      if (distintas.length || sobran.length) {
        const si = await consultar(t, distintas, sobran);
        if (t !== actual) return;
        if (si) { distintas.forEach(c => t.pisar.add(c)); if (sobran.length) await quitar(sobran); }
      }
      t.preguntar = false;
    }
    const van = [...suyas.keys()].filter(c => t.pisar.has(c) ? hay?.get(c) !== huellas.get(c) : hay && !hay.has(c));
    let esperan = 0;
    for (const [n, c] of van.entries()) {
      if (t !== actual) return;
      contar(`Pasando las diapositivas al Mapa de Cuba: ${n + 1} de ${van.length}. Podés seguir trabajando.`);
      const blob = await imagen(paq, suyas.get(c), ancho, alto);
      try { if (esperan || !hay) throw new Error('sin conexión'); await mandar(c, huellas.get(c), blob); t.pisar.delete(c); }
      catch (e) {
        if (!esperan++) console.warn('Queda para subir después', e);
        await (await caches.open(COLA)).put(clave(c), new Response(blob, { headers: { 'content-type': blob.type, 'x-huella': huellas.get(c) } }));
      }
    }
    t.falta = !hay;
    contar((esperan ? plural(esperan, 'diapositiva espera', 'diapositivas esperan') + ' internet para pasar al Mapa de Cuba. Se suben solas.'
      : !hay ? 'Sin internet: el Mapa de Cuba se revisa cuando vuelva.' : 'Las diapositivas del Mapa de Cuba están revisadas.')
      + (fuera.size ? ` No se pasaron, por no tener código WHQ o tenerlo repetido: ${[...fuera].join(', ')}.` : ''));
  }
  async function consultar(t, distintas, sobran) {
    // Espera a que se cierre lo que haya abierto, para no taparlo.
    while (t === actual && (P.trabajando || document.querySelector('dialog[open]'))) await new Promise(ok => setTimeout(ok, 300));
    if (t !== actual) return false;
    const partes = [distintas.length && plural(distintas.length, 'diapositiva es distinta', 'diapositivas son distintas') + ' de la que se ve en el mapa',
      sobran.length && plural(sobran.length, 'que está en el mapa no está', 'que están en el mapa no están') + ' en este ppt (' + sobran.join(', ') + ')'].filter(Boolean);
    return preguntar('¿Actualizar el Mapa de Cuba?', partes.join(', y ') + '. Si este es tu ppt más nuevo, actualizá. Si es uno viejo, dejalo como está.', 'Actualizar el mapa', 'Dejar como está');
  }

  // Al entrar y al volver internet: sube lo que quedó y termina lo que no se pudo revisar.
  function retomar() {
    if (!window.caches || !navigator.onLine) return cola;
    return enCola(async () => {
      const c = await caches.open(COLA), n = (await c.keys()).length;
      if (n) { await subirCola(); contar('Las diapositivas del Mapa de Cuba están revisadas.'); }
      if (actual?.falta) await hacer(actual);
    });
  }
  addEventListener('online', retomar);
  return { revisar, retomar, codigo, alContar: fn => { contar = fn; } };
})();
