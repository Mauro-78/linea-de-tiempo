// Separa del fondo a personas y objetos de una foto. Todo pasa en este equipo: la foto no se sube.
const Recorte = (() => {
  const CACHE = 'portal-modelo-1'; // el mismo nombre que en sw.js
  const DIR = new URL('../../librerias/recorte/', location.href).href;
  const MOTOR = [['ort-wasm-simd-threaded.wasm', 14848852], ['ort-wasm-simd-threaded.mjs', 24738], ['ort.wasm.min.js', 53796]];
  const PARTES = {
    auto: [['isnet-general-use-q8.onnx', 46711286], ...MOTOR],
    toques: [['mobile-sam-encoder-q8.onnx', 11240388], ['mobile-sam-decoder-q8.onnx', 4449727], ...MOTOR]
  };
  const TODAS = [...new Map([...PARTES.auto, ...PARTES.toques])];
  const LADO = 1024;

  async function faltantes(lista) {
    const c = await caches.open(CACHE), faltan = [];
    for (const p of lista) if (!(await c.match(DIR + p[0]))) faltan.push(p);
    return faltan;
  }

  // Qué se puede usar ya en este equipo, y cuántos MB faltan bajar para tener todo.
  async function estado() {
    const faltan = await faltantes(TODAS), esta = l => !l.some(p => faltan.some(f => f[0] === p[0]));
    return { auto: esta(PARTES.auto), toques: esta(PARTES.toques), mb: Math.ceil(faltan.reduce((s, p) => s + p[1], 0) / 1e6) };
  }

  async function descargar(avance) {
    const c = await caches.open(CACHE), faltan = await faltantes(TODAS);
    const total = faltan.reduce((s, p) => s + p[1], 0);
    let hecho = 0;
    for (const [n, peso] of faltan) {
      const r = await fetch(DIR + n);
      if (!r.ok) throw new Error('la descarga falló (' + r.status + ')');
      const lector = r.body.getReader(), trozos = [];
      let van = 0;
      for (;;) {
        const { done, value } = await lector.read();
        if (done) break;
        trozos.push(value); van += value.length;
        avance(Math.min(99, Math.floor((hecho + van) / total * 100)));
      }
      if (van !== peso) throw new Error('la descarga quedó incompleta');
      await c.put(DIR + n, new Response(new Blob(trozos), { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } }));
      hecho += peso;
    }
  }

  // Un programa aparte al que se le hacen pedidos de a uno o varios.
  function ayudante(archivo) {
    let trabajo = null, numero = 0;
    const esperando = new Map();
    function cortar(motivo) {
      trabajo?.terminate(); trabajo = null;
      for (const p of esperando.values()) p.mal(new Error(motivo));
      esperando.clear();
    }
    function pedir(datos, mover = []) {
      if (!trabajo) {
        trabajo = new Worker(archivo);
        trabajo.onmessage = e => {
          const p = esperando.get(e.data.id); esperando.delete(e.data.id);
          if (e.data.error) { p.mal(new Error(e.data.error)); cortar(e.data.error); } else p.bien(e.data);
        };
        trabajo.onerror = e => cortar(e.message || 'este equipo no pudo hacer el recorte');
      }
      return new Promise((bien, mal) => {
        const id = ++numero; esperando.set(id, { bien, mal });
        trabajo.postMessage({ id, ...datos }, mover);
      });
    }
    return { pedir, cortar };
  }

  function achicar(lienzo, w, h) {
    const chico = document.createElement('canvas'); chico.width = w; chico.height = h;
    const c = chico.getContext('2d', { willReadFrequently: true });
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
    c.imageSmoothingQuality = 'high'; c.drawImage(lienzo, 0, 0, w, h);
    return c.getImageData(0, 0, w, h).data;
  }

  // Lleva una máscara chica al tamaño original de la foto.
  function agrandar(m, w, h, W, H) {
    const chico = document.createElement('canvas'); chico.width = w; chico.height = h;
    const im = new ImageData(w, h);
    for (let i = 0; i < m.length; i++) { im.data[i * 4] = m[i]; im.data[i * 4 + 3] = 255; }
    chico.getContext('2d').putImageData(im, 0, 0);
    const g = document.createElement('canvas'); g.width = W; g.height = H;
    const gc = g.getContext('2d', { willReadFrequently: true });
    gc.imageSmoothingQuality = 'high'; gc.drawImage(chico, 0, 0, W, H);
    const d = gc.getImageData(0, 0, W, H).data, sale = new Uint8ClampedArray(W * H);
    for (let i = 0; i < sale.length; i++) sale[i] = d[i * 4];
    return sale;
  }

  const automatico = ayudante('recorte-trabajo.js'), porToques = ayudante('toques-trabajo.js');

  // Reconoce solo lo principal. Devuelve cuánto se ve cada punto de la foto (0 a 255), en su tamaño original.
  async function mascara(lienzo) {
    const pixeles = achicar(lienzo, LADO, LADO);
    const r = await automatico.pedir({ pixeles, lado: LADO }, [pixeles.buffer]);
    automatico.cortar('terminado'); // libera la memoria, que en un celular es poca
    return agrandar(r.mascara, LADO, LADO, lienzo.width, lienzo.height);
  }

  let mirada = null, listo = null;
  function mirar(lienzo) {
    if (mirada === lienzo) return listo;
    mirada = lienzo;
    const e = LADO / Math.max(lienzo.width, lienzo.height);
    const w = Math.max(1, Math.round(lienzo.width * e)), h = Math.max(1, Math.round(lienzo.height * e));
    const pixeles = achicar(lienzo, w, h);
    listo = porToques.pedir({ pixeles, w, h }, [pixeles.buffer]);
    listo.catch(() => { mirada = null; });
    return listo;
  }

  // Dibuja un contorno cerrado y devuelve sus puntos: 255 adentro, 0 afuera.
  function rellenar(contorno, w, h, e = 1) {
    const g = document.createElement('canvas'); g.width = w; g.height = h;
    const c = g.getContext('2d', { willReadFrequently: true });
    c.beginPath(); contorno.forEach(([x, y]) => c.lineTo(x * e, y * e)); c.closePath(); c.fill();
    const d = c.getImageData(0, 0, w, h).data, sale = new Uint8ClampedArray(w * h);
    for (let i = 0; i < sale.length; i++) sale[i] = d[i * 4 + 3];
    return sale;
  }

  // Lo que hay en un punto {x, y}, en un recuadro {x, y, x2, y2}, debajo de una raya {raya} o adentro de un contorno {lazo}.
  // ancho: toma también un borde de unos puntos, para que al borrar no quede un halo.
  async function elegir(lienzo, z, entero, ancho) {
    await mirar(lienzo);
    const e = LADO / Math.max(lienzo.width, lienzo.height);
    let lazo = null;
    if (z.lazo) {
      const w = Math.max(1, Math.round(lienzo.width * e)), h = Math.max(1, Math.round(lienzo.height * e));
      lazo = Uint8Array.from(rellenar(z.lazo, w, h, e), v => v > 127 ? 1 : 0);
      const xs = z.lazo.map(p => p[0]), ys = z.lazo.map(p => p[1]);
      z = { x: Math.min(...xs), y: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
    }
    const puntos = z.raya ? z.raya.map(p => [p[0] * e, p[1] * e, 1]) : 'x2' in z ? [[z.x * e, z.y * e, 2], [z.x2 * e, z.y2 * e, 3]] : [[z.x * e, z.y * e, 1]];
    let r;
    try { r = await porToques.pedir({ puntos, entero, ancho, lazo }); } catch (err) { mirada = null; throw err; }
    return { m: agrandar(r.mascara, r.w, r.h, lienzo.width, lienzo.height), toda: r.toda };
  }

  return { estado, descargar, mascara, mirar, elegir, rellenar };
})();
