// Separa la persona u objeto principal de una foto. Todo pasa en este equipo: la foto no se sube.
const Recorte = (() => {
  const CACHE = 'portal-modelo-1'; // el mismo nombre que en sw.js
  const DIR = new URL('../../librerias/recorte/', location.href).href;
  const PARTES = [['isnet-general-use-q8.onnx', 46711286], ['ort-wasm-simd-threaded.wasm', 14848852], ['ort-wasm-simd-threaded.mjs', 24738], ['ort.wasm.min.js', 53796]];
  const TOTAL = PARTES.reduce((s, p) => s + p[1], 0);
  const LADO = 1024;
  let trabajo = null, numero = 0;
  const esperando = new Map();

  async function descargado() {
    const c = await caches.open(CACHE);
    for (const [n] of PARTES) if (!(await c.match(DIR + n))) return false;
    return true;
  }

  async function descargar(avance) {
    const c = await caches.open(CACHE);
    let hecho = 0;
    for (const [n, peso] of PARTES) {
      if (!(await c.match(DIR + n))) {
        const r = await fetch(DIR + n);
        if (!r.ok) throw new Error('la descarga falló (' + r.status + ')');
        const lector = r.body.getReader(), trozos = [];
        let van = 0;
        for (;;) {
          const { done, value } = await lector.read();
          if (done) break;
          trozos.push(value); van += value.length;
          avance(Math.min(99, Math.floor((hecho + van) / TOTAL * 100)));
        }
        if (van !== peso) throw new Error('la descarga quedó incompleta');
        await c.put(DIR + n, new Response(new Blob(trozos), { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } }));
      }
      hecho += peso;
    }
  }

  function cortar(motivo) {
    trabajo?.terminate(); trabajo = null;
    for (const p of esperando.values()) p.mal(new Error(motivo));
    esperando.clear();
  }

  function calcular(pixeles) {
    if (!trabajo) {
      trabajo = new Worker('recorte-trabajo.js');
      trabajo.onmessage = e => {
        const p = esperando.get(e.data.id); esperando.delete(e.data.id);
        if (e.data.error) { p.mal(new Error(e.data.error)); cortar(e.data.error); } else p.bien(e.data.mascara);
      };
      trabajo.onerror = e => cortar(e.message || 'este equipo no pudo hacer el recorte');
    }
    return new Promise((bien, mal) => {
      const id = ++numero; esperando.set(id, { bien, mal });
      trabajo.postMessage({ id, pixeles, lado: LADO }, [pixeles.buffer]);
    });
  }

  // Devuelve cuánto se ve cada punto de la imagen (0 a 255), en su tamaño original.
  async function mascara(lienzo) {
    const chico = document.createElement('canvas'); chico.width = chico.height = LADO;
    const c = chico.getContext('2d', { willReadFrequently: true });
    c.fillStyle = '#fff'; c.fillRect(0, 0, LADO, LADO);
    c.imageSmoothingQuality = 'high'; c.drawImage(lienzo, 0, 0, LADO, LADO);
    const m = await calcular(c.getImageData(0, 0, LADO, LADO).data);
    const im = new ImageData(LADO, LADO);
    for (let i = 0; i < m.length; i++) { im.data[i * 4] = m[i]; im.data[i * 4 + 3] = 255; }
    c.putImageData(im, 0, 0);
    const g = document.createElement('canvas'); g.width = lienzo.width; g.height = lienzo.height;
    const gc = g.getContext('2d', { willReadFrequently: true });
    gc.imageSmoothingQuality = 'high'; gc.drawImage(chico, 0, 0, g.width, g.height);
    const d = gc.getImageData(0, 0, g.width, g.height).data, sale = new Uint8ClampedArray(g.width * g.height);
    for (let i = 0; i < sale.length; i++) sale[i] = d[i * 4];
    return sale;
  }

  return { descargado, descargar, mascara, MB: Math.round(TOTAL / 1e6) };
})();
