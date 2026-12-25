// Corre el modelo aparte de la pantalla, para que la página no se trabe.
const DIR = new URL('../../librerias/recorte/', self.location.href).href;
importScripts(DIR + 'ort.wasm.min.js');
ort.env.wasm.wasmPaths = DIR;
// Usar varios núcleos solo es posible cuando la página la entrega el service worker (ver sw.js).
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
let sesion = null;

self.onmessage = async e => {
  const { id, pixeles, lado } = e.data;
  try {
    sesion ||= ort.InferenceSession.create(DIR + 'isnet-general-use-q8.onnx', { executionProviders: ['wasm'] });
    const s = await sesion;
    const n = lado * lado, x = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) x[k * n + i] = pixeles[i * 4 + k] / 255 - 0.5;
    const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, lado, lado]) });
    const y = r[s.outputNames[0]].data;
    let min = Infinity, max = -Infinity;
    for (const v of y) { if (v < min) min = v; if (v > max) max = v; }
    const mascara = new Uint8ClampedArray(n), rango = max - min || 1;
    for (let i = 0; i < n; i++) mascara[i] = (y[i] - min) / rango * 255;
    self.postMessage({ id, mascara }, [mascara.buffer]);
  } catch (err) {
    sesion = null;
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
