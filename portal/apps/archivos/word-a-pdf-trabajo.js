// Pasa documentos de Word a PDF en segundo plano, con LibreOffice adentro del navegador.
// Los dos archivos grandes van comprimidos y se abren acá.
console.log = console.info = console.warn = console.error = () => {}; // LibreOffice escribe muchísimo
const pedirAfuera = self.fetch.bind(self);
self.fetch = async (que, opciones) => {
  const url = String(que.url || que);
  if (!/soffice\.(wasm|data)$/.test(url)) return pedirAfuera(que, opciones);
  const r = await pedirAfuera(url + '.gz');
  if (!r.ok) return r;
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip')), {
    headers: { 'Content-Type': url.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' }
  });
};
importScripts('../../librerias/oficina/trabajo.js');
