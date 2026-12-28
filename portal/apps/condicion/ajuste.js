// Acomodar una foto dentro de su recuadro: mover, zoom y girar.
// Todo se mide tomando el ancho del recuadro como 1; así no importa el tamaño de la pantalla.
const Ajuste = (() => {
  const $ = id => document.getElementById(id);
  const MAYOR = 3200; // lado más largo, en píxeles, de las fotos que hay que volver a armar
  const E = {};       // img, blob, tipo, prop (alto del recuadro), k (escala), x, y (centro de la foto), giro
  let terminar = null;

  function cargar(blob) {
    return new Promise((ok, mal) => {
      const i = new Image(), u = URL.createObjectURL(blob);
      i.onload = () => { ok(i); }; i.onerror = () => { URL.revokeObjectURL(u); mal(new Error('No se pudo leer esa imagen. Probá con una foto JPG o PNG.')); };
      i.src = u;
    });
  }
  const aBlob = (c, tipo) => new Promise((ok, mal) => c.toBlob(b => b ? ok(b) : mal(new Error('No alcanzó la memoria para armar la foto.')), tipo, 0.92));

  // PowerPoint entiende JPG y PNG, y no endereza solo las fotos de celular sacadas de costado: esas se rearman.
  async function preparar(archivo) {
    const v = new DataView(await archivo.slice(0, 131072).arrayBuffer()), n = v.byteLength;
    const png = n > 8 && v.getUint32(0) === 0x89504E47, jpg = n > 4 && v.getUint16(0) === 0xFFD8;
    if (png || (jpg && derecha(v))) return new Blob([archivo], { type: png ? 'image/png' : 'image/jpeg' });
    const i = await cargar(archivo), w = i.naturalWidth || 1000, h = i.naturalHeight || 1000, s = Math.min(1, MAYOR / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    URL.revokeObjectURL(i.src);
    return aBlob(c, jpg ? 'image/jpeg' : 'image/png');
  }
  // Lee en la foto si la cámara anotó que hay que girarla.
  function derecha(v) {
    for (let p = 2; p + 10 < v.byteLength && v.getUint8(p) === 0xFF;) {
      const m = v.getUint8(p + 1), l = v.getUint16(p + 2);
      if (m === 0xDA) break;
      if (m === 0xE1 && v.getUint32(p + 4) === 0x45786966) {
        const t = p + 10;
        if (t + 8 > v.byteLength) break;
        const le = v.getUint16(t) === 0x4949, d = t + v.getUint32(t + 4, le);
        if (d + 2 > v.byteLength) break;
        for (let i = 0, c = v.getUint16(d, le); i < c && d + 14 + i * 12 <= v.byteLength; i++) if (v.getUint16(d + 2 + i * 12, le) === 0x112) return v.getUint16(d + 10 + i * 12, le) <= 1;
        break;
      }
      p += 2 + l;
    }
    return true;
  }

  const girada = () => {
    const a = E.giro * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), w = E.img.naturalWidth, h = E.img.naturalHeight;
    return { w: w * c + h * s, h: w * s + h * c };
  };
  const llena = () => { const b = girada(); return Math.max(1 / b.w, E.prop / b.h); };
  const entera = () => { const b = girada(); return Math.min(1 / b.w, E.prop / b.h); };
  const centrar = k => { E.k = k; E.x = E.y = 0; };

  function pintar() {
    const c = $('a-lienzo'), r = devicePixelRatio || 1, W = E.W, g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#0f172a'; g.fillRect(0, 0, c.width, c.height);
    g.scale(r * W, r * W); g.translate(0.5 + E.x, E.prop / 2 + E.y); g.rotate(E.giro * Math.PI / 180); g.scale(E.k, E.k);
    g.imageSmoothingQuality = 'high'; g.drawImage(E.img, -E.img.naturalWidth / 2, -E.img.naturalHeight / 2);
    const z = E.k / llena();
    $('a-zoom').value = Math.round(Math.log(z) / Math.log(8) * 500 + 500); $('a-zoom-v').textContent = Math.round(z * 100) + '%';
    $('a-giro').value = E.giro; $('a-giro-v').textContent = String(E.giro).replace('.', ',') + '°';
  }
  function medir() {
    if (!$('ajuste').open) return;
    const c = $('a-lienzo'), r = devicePixelRatio || 1, W = Math.min($('a-zona').clientWidth, Math.max(120, innerHeight * 0.52) / E.prop);
    E.W = W; c.width = Math.round(W * r); c.height = Math.round(W * E.prop * r);
    c.style.width = W + 'px'; c.style.height = W * E.prop + 'px';
    pintar();
  }
  addEventListener('resize', medir);

  async function poner(blob) {
    const img = await cargar(blob);
    if (E.img) URL.revokeObjectURL(E.img.src);
    Object.assign(E, { img, blob, giro: 0 });
    centrar(llena());
  }

  // foto: { blob, estado (cómo había quedado) o recorte (lo que dice el ppt) }. w y h: el recuadro.
  // Cuando ya se ve, devuelve { listo }: una promesa con null si se canceló, o { blob, original, estado, recorte, cambio } con lo que hay que guardar.
  async function abrir({ titulo, w, h, blob, estado, recorte, nueva }) {
    E.prop = h / w; E.cambio = !!nueva;
    await poner(blob);
    let aviso = '';
    if (estado) Object.assign(E, estado);
    else if (recorte) {
      const iw = E.img.naturalWidth, ih = E.img.naturalHeight, vw = (1 - recorte.l - recorte.r) * iw, vh = (1 - recorte.t - recorte.b) * ih;
      const kx = 1 / vw, ky = E.prop / vh;
      if (Math.abs(kx / ky - 1) > 0.03) aviso = 'Esta foto estaba estirada en el ppt. Acá se ve con sus proporciones reales.';
      else { E.k = (kx + ky) / 2; E.x = (iw / 2 - recorte.l * iw - vw / 2) * E.k; E.y = (ih / 2 - recorte.t * ih - vh / 2) * E.k; }
    }
    $('a-titulo').textContent = titulo; $('a-aviso').textContent = aviso;
    $('ajuste').showModal(); medir();
    const listo = new Promise(ok => { terminar = ok; }).then(async si => {
      try { return si ? await armar() : null; }
      finally { URL.revokeObjectURL(E.img.src); E.img = E.blob = null; }
    });
    return { listo };
  }

  async function armar() {
    let blob = E.blob, iw = E.img.naturalWidth, ih = E.img.naturalHeight;
    if (E.giro) { // PowerPoint no gira una foto dentro de un recuadro fijo: se guarda ya girada
      const b = girada(), s = Math.min(1, MAYOR / Math.max(b.w, b.h)), c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = Math.round(b.w * s); c.height = Math.round(b.h * s);
      if (E.blob.type !== 'image/png') { g.fillStyle = '#0f172a'; g.fillRect(0, 0, c.width, c.height); }
      g.translate(c.width / 2, c.height / 2); g.rotate(E.giro * Math.PI / 180); g.scale(s, s); g.imageSmoothingQuality = 'high';
      g.drawImage(E.img, -iw / 2, -ih / 2);
      blob = await aBlob(c, E.blob.type); iw = b.w; ih = b.h;
    }
    const l = (iw * E.k / 2 - 0.5 - E.x) / (iw * E.k), t = (ih * E.k / 2 - E.prop / 2 - E.y) / (ih * E.k);
    const { k, x, y, giro } = E;
    return { blob, original: E.blob, estado: { k, x, y, giro }, cambio: E.cambio, recorte: { l, t, r: 1 - l - 1 / (iw * k), b: 1 - t - E.prop / (ih * k) } };
  }

  /* ---------- controles ---------- */
  const zoom = (k, px = 0, py = 0) => { k = Math.max(llena() / 8, Math.min(llena() * 8, k)); const f = k / E.k; E.x = px - (px - E.x) * f; E.y = py - (py - E.y) * f; E.k = k; };
  const control = (id, ev, fn) => { $(id)['on' + ev] = e => { fn(e); pintar(); }; };
  control('a-zoom', 'input', e => zoom(llena() * 8 ** ((e.target.value - 500) / 500)));
  control('a-giro', 'input', e => { E.giro = +e.target.value; });
  const cuarto = g => { let a = (E.giro + g) % 360; if (a > 180) a -= 360; if (a <= -180) a += 360; E.giro = a; };
  control('a-izq', 'click', () => cuarto(-90));
  control('a-der', 'click', () => cuarto(90));
  control('a-llenar', 'click', () => centrar(llena()));
  control('a-entera', 'click', () => centrar(entera()));
  control('a-centrar', 'click', () => { E.x = E.y = 0; });
  $('a-otra').onclick = () => $('a-archivo').click();
  $('a-archivo').onchange = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { await poner(await preparar(f)); E.cambio = true; $('a-aviso').textContent = ''; pintar(); }
    catch (err) { $('a-aviso').textContent = err.message; }
  };
  $('a-aplicar').onclick = () => { $('ajuste').returnValue = ''; $('ajuste').close('si'); };
  $('a-cancelar').onclick = () => $('ajuste').close('no');
  $('ajuste').addEventListener('cancel', () => { $('ajuste').returnValue = 'no'; });
  $('ajuste').addEventListener('close', () => { terminar?.($('ajuste').returnValue === 'si'); terminar = null; });

  // Un dedo o el mouse mueve; dos dedos agrandan o achican.
  const dedos = new Map(), lienzo = $('a-lienzo');
  const punto = e => { const r = lienzo.getBoundingClientRect(); return { x: (e.clientX - r.left) / E.W - 0.5, y: (e.clientY - r.top) / E.W - E.prop / 2 }; };
  const resumen = () => { const p = [...dedos.values()], n = p.length; return { x: p.reduce((s, q) => s + q.x, 0) / n, y: p.reduce((s, q) => s + q.y, 0) / n, d: n > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 }; };
  lienzo.onpointerdown = e => { lienzo.setPointerCapture(e.pointerId); dedos.set(e.pointerId, punto(e)); };
  lienzo.onpointermove = e => {
    if (!dedos.has(e.pointerId)) return;
    const a = resumen(); dedos.set(e.pointerId, punto(e)); const b = resumen();
    E.x += b.x - a.x; E.y += b.y - a.y;
    if (a.d && b.d) zoom(E.k * b.d / a.d, b.x, b.y);
    pintar();
  };
  lienzo.onpointerup = lienzo.onpointercancel = e => dedos.delete(e.pointerId);
  lienzo.addEventListener('wheel', e => { e.preventDefault(); const p = punto(e); zoom(E.k * Math.exp(-e.deltaY * 0.0015), p.x, p.y); pintar(); }, { passive: false });
  lienzo.onkeydown = e => {
    const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (m) { e.preventDefault(); E.x += m[0] * 0.01; E.y += m[1] * 0.01; pintar(); }
  };

  return { abrir, preparar };
})();
