// Reconoce la persona u objeto que se toca en la foto. Corre aparte de la pantalla, para que la página no se trabe.
const DIR = new URL('../../librerias/recorte/', self.location.href).href;
importScripts(DIR + 'ort.wasm.min.js');
ort.env.wasm.wasmPaths = DIR;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

const abrir = nombre => ort.InferenceSession.create(DIR + nombre, { executionProviders: ['wasm'] });
let sesiones = null, foto = null; // foto: { w, h, gris, rasgos }

async function mirar({ pixeles, w, h }) {
  sesiones ||= Promise.all([abrir('mobile-sam-encoder-q8.onnx'), abrir('mobile-sam-decoder-q8.onnx')]);
  const [codificador] = await sesiones;
  const n = w * h, x = new Float32Array(n * 3), gris = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = pixeles[i * 4], g = pixeles[i * 4 + 1], b = pixeles[i * 4 + 2];
    x[i * 3] = r; x[i * 3 + 1] = g; x[i * 3 + 2] = b;
    gris[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }
  const s = await codificador.run({ input_image: new ort.Tensor('float32', x, [h, w, 3]) });
  foto = { w, h, gris, rasgos: s.image_embeddings };
}

// Promedio de cada punto con sus vecinos.
function promedio(a, w, h, r) {
  const t = new Float32Array(a.length), sale = new Float32Array(a.length);
  for (let y = 0; y < h; y++) {
    let s = 0, n = 0;
    for (let x = -r; x < w; x++) {
      if (x + r < w) { s += a[y * w + x + r]; n++; }
      if (x - r - 1 >= 0) { s -= a[y * w + x - r - 1]; n--; }
      if (x >= 0) t[y * w + x] = s / n;
    }
  }
  const suma = new Float64Array(w); let n = 0;
  for (let y = -r; y < h; y++) {
    if (y + r < h) { for (let x = 0; x < w; x++) suma[x] += t[(y + r) * w + x]; n++; }
    if (y - r - 1 >= 0) { for (let x = 0; x < w; x++) suma[x] -= t[(y - r - 1) * w + x]; n--; }
    if (y >= 0) for (let x = 0; x < w; x++) sale[y * w + x] = suma[x] / n;
  }
  return sale;
}

// Acomoda el borde del recorte a los bordes que tiene la foto (filtro guiado).
function afinar(p, { w, h, gris }) {
  const R = 6, EPS = 4e-4, n = w * h, por = (a, b) => { const c = new Float32Array(n); for (let i = 0; i < n; i++) c[i] = a[i] * b[i]; return c; };
  const mg = promedio(gris, w, h, R), mp = promedio(p, w, h, R);
  const gg = promedio(por(gris, gris), w, h, R), gp = promedio(por(gris, p), w, h, R);
  const a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { a[i] = (gp[i] - mg[i] * mp[i]) / (gg[i] - mg[i] * mg[i] + EPS); b[i] = mp[i] - a[i] * mg[i]; }
  const ma = promedio(a, w, h, R), mb = promedio(b, w, h, R), sale = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) sale[i] = ((ma[i] * gris[i] + mb[i]) - 0.15) / 0.7 * 255;
  return sale;
}

// Zonas unidas entre sí: { cual: número de zona de cada punto, area: tamaño de cada zona }.
function zonas(m, w, h, valor) {
  const cual = new Int32Array(m.length), area = [0], pila = [];
  for (let i = 0; i < m.length; i++) {
    if (m[i] !== valor || cual[i]) continue;
    const z = area.length; let n = 0; cual[i] = z; pila.push(i);
    const ver = j => { if (m[j] === valor && !cual[j]) { cual[j] = z; pila.push(j); } };
    while (pila.length) {
      const j = pila.pop(), x = j % w; n++;
      if (x) ver(j - 1); if (x < w - 1) ver(j + 1); if (j >= w) ver(j - w); if (j < m.length - w) ver(j + w);
    }
    area.push(n);
  }
  return { cual, area };
}

// Saca manchitas sueltas y tapa agujeritos. punto es el lugar tocado, si hubo uno.
function limpiar(m, w, h, punto) {
  const f = zonas(m, w, h, 1), mayor = Math.max(...f.area), tocada = punto >= 0 ? f.cual[punto] : 0;
  const base = tocada ? f.area[tocada] : mayor;
  for (let i = 0; i < m.length; i++) if (m[i] && f.cual[i] !== tocada && f.area[f.cual[i]] < base * 0.15) m[i] = 0;
  const v = zonas(m, w, h, 0);
  for (let i = 0; i < m.length; i++) if (!m[i] && v.area[v.cual[i]] < base * 0.003) m[i] = 1;
}

// El punto más metido adentro de una zona marcada.
function centro(m, w, h) {
  const d = new Uint16Array(m.length); let mejor = 0, donde = 0;
  for (let i = 0; i < m.length; i++) if (m[i]) d[i] = 1 + Math.min(i % w ? d[i - 1] : 0, i >= w ? d[i - w] : 0);
  for (let i = m.length - 1; i >= 0; i--) if (m[i]) {
    d[i] = Math.min(d[i], 1 + (i % w < w - 1 ? d[i + 1] : 0), 1 + (i + w < m.length ? d[i + w] : 0));
    if (d[i] > mejor) { mejor = d[i]; donde = i; }
  }
  return [donde % w, Math.floor(donde / w)];
}

// puntos: [[x, y, clase]] en el tamaño reducido. clase: 1 toque; 2 y 3, las dos puntas de un recuadro.
// lazo: la zona que se rodeó a mano (1 adentro, 0 afuera). El recuadro que la contiene ya viene en puntos.
async function elegir({ puntos, entero, ancho, lazo }) {
  const [, lector] = await sesiones, { w, h, rasgos } = foto, n = w * h, recuadro = puntos[0][2] === 2;
  // Con el recuadro va también un toque en su centro: así el modelo no confunde a la persona con su pelo.
  const adentro = lazo ? [...centro(lazo, w, h), 1] : recuadro && [(puntos[0][0] + puntos[1][0]) / 2, (puntos[0][1] + puntos[1][1]) / 2, 1];
  // Al rodear algo se prueba también solo con el punto de adentro: a veces reconoce mejor.
  const pedidos = lazo ? [[...puntos, adentro], [adentro, [0, 0, -1]]] : [recuadro ? [...puntos, adentro] : [...puntos, [0, 0, -1]]];
  let enLazo = 0;
  if (lazo) for (const v of lazo) enLazo += v;
  const opciones = [];
  for (const ps of pedidos) {
    const s = await lector.run({
      image_embeddings: rasgos,
      point_coords: new ort.Tensor('float32', Float32Array.from(ps.flatMap(p => [p[0], p[1]])), [1, ps.length, 2]),
      point_labels: new ort.Tensor('float32', Float32Array.from(ps.map(p => p[2])), [1, ps.length]),
      mask_input: new ort.Tensor('float32', new Float32Array(65536), [1, 1, 256, 256]),
      has_mask_input: new ort.Tensor('float32', new Float32Array(1), [1]),
      orig_im_size: new ort.Tensor('float32', Float32Array.from([h, w]), [2])
    });
    for (let k = 0; k < 4; k++) {
      const y = s.masks.data.subarray(k * n, (k + 1) * n);
      let area = 0, firme = 0, dudoso = 0, comun = 0;
      for (let i = 0; i < n; i++) {
        if (y[i] > 0) { area++; if (lazo && lazo[i]) comun++; }
        if (y[i] > 1) firme++;
        if (y[i] > -1) dudoso++;
      }
      // firmeza: cuánto se parece el recorte exigente al permisivo; si es baja, el borde es confuso.
      opciones.push({ y, area, comun, nota: s.iou_predictions.data[k], firmeza: firme / (dudoso || 1), parecido: lazo ? comun / (area + enLazo - comun) : 0 });
    }
  }
  const mejor = o => o.nota + o.firmeza + 3 * o.parecido;
  let buenas = recuadro ? opciones : opciones.filter(o => o.area && o.nota > 0.8 && o.firmeza > 0.76);
  if (!buenas.length) buenas = [opciones.reduce((a, b) => mejor(b) > mejor(a) ? b : a)];
  const { y, comun } = recuadro ? buenas.reduce((a, b) => mejor(b) > mejor(a) ? b : a)
    : buenas.reduce((a, b) => (entero ? b.area > a.area : b.area < a.area) ? b : a);
  const m = new Uint8Array(n);
  for (let i = 0; i < n; i++) m[i] = y[i] > 0 ? 1 : 0;
  limpiar(m, w, h, recuadro ? -1 : Math.min(h - 1, Math.floor(puntos[0][1])) * w + Math.min(w - 1, Math.floor(puntos[0][0])));
  let toda = false;
  if (lazo) {
    // Nunca se sale de lo que se rodeó. Si adentro no hay un objeto claro, se toma toda la zona;
    // al sacar (ancho) alcanza con que el objeto no la llene bastante, por ejemplo si hay varias personas.
    toda = comun < enLazo * (ancho ? 0.6 : 0.4);
    for (let i = 0; i < n; i++) m[i] = lazo[i] && (toda || m[i]) ? 1 : 0;
  }
  let p = Float32Array.from(m);
  if (ancho) p = promedio(p, w, h, 5).map(v => v > 0.02 ? 1 : 0);
  return { mascara: afinar(p, foto), w, h, toda };
}

self.onmessage = async ({ data }) => {
  try {
    if (data.pixeles) { await mirar(data); self.postMessage({ id: data.id }); return; }
    const r = await elegir(data);
    self.postMessage({ id: data.id, ...r }, [r.mascara.buffer]);
  } catch (e) {
    self.postMessage({ id: data.id, error: String(e && e.message || e) });
  }
};
