# Librerías incluidas

Van copiadas acá para que el portal ande sin internet.

| Carpeta | Qué es | Versión | Licencia |
|---|---|---|---|
| `pdfjs/` | pdf.js, para leer PDF | 3.11.174 | Apache 2.0 |
| `pdflib/` | pdf-lib, para armar y modificar PDF | 1.17.1 | MIT |
| `jszip/` | JSZip, para armar ZIP | 3.10.1 | MIT o GPLv3 |
| `lectura/` | Tesseract.js con su motor `tesseract.js-core` y el idioma español (`@tesseract.js-data/spa`, `4.0.0_best_int`): reconoce el texto de un escaneo | 7.0.0 | Apache 2.0 |
| `qpdf/` | QPDF para el navegador, del paquete npm `@neslinesli93/qpdf-wasm`: pone y saca la contraseña de un PDF | QPDF 12.2.0 (paquete 0.3.1) | Apache 2.0 (el paquete, ISC) |
| `supabase/` | supabase-js, para el ingreso y los datos | 2.121.0 | MIT |
| `exceljs/` | ExcelJS, para armar archivos de Excel | 4.4.0 | MIT |
| `xlsx/` | SheetJS, para leer los Excel de Hospedajes (también los .xls viejos) | 0.18.5 | Apache 2.0 |
| `leaflet/` | Leaflet, para dibujar mapas | 1.9.4 | BSD 2-Clause |
| `vis/` | vis.js, para dibujar la Línea de Tiempo (la usa la app de la raíz) | 4.21.0 | MIT |
| `recorte/ort*` | ONNX Runtime Web, para usar el modelo en el navegador | 1.31.1 | MIT |
| `recorte/isnet-general-use-q8.onnx` | IS-Net (proyecto DIS), el modelo que separa personas y objetos del fondo | general-use | Apache 2.0 |
| `recorte/mobile-sam-*-q8.onnx` | MobileSAM, el modelo que reconoce la persona u objeto que se toca | ViT-Tiny | Apache 2.0 |
| `oficina/` | LibreOffice para el navegador, del paquete npm `@matbee/libreoffice-converter`: pasa Word a PDF | 2.7.2 | MPL 2.0 |
| `apdf/` | pdf2docx con PyMuPDF y Pyodide, del paquete npm `@bentopdf/pymupdf-wasm`: pasa PDF a Word | 0.11.16 | AGPL 3.0 ([código fuente](https://github.com/alam00000/bentopdf-pymupdf-wasm)) |

El modelo sale de `isnet-general-use.onnx`, publicado por el proyecto rembg. Para que pese 47 MB en lugar de 179 MB, los pesos se guardaron en 8 bits; los cálculos se siguen haciendo con la precisión original. MobileSAM se achicó igual (de 45 a 16 MB); los archivos de partida son los del paquete `liyu_sam` 1.0.0 de npm.

En `oficina/`, los dos archivos grandes van comprimidos con gzip y `soffice.js` tiene tres cambios, porque a veces quedaba trabado para siempre:

- `pthreadPoolSize` pasa de 4 a 8: si faltaba un hilo, no se podía crear con el principal ocupado.
- `__emscripten_init_main_thread_js` avisa que el hilo principal no se puede dormir: así sigue atendiendo a los otros mientras espera.
- `ENV` trae `MAX_CONCURRENCY` y `SAX_DISABLE_THREADS` en 1, para usar menos hilos.

Aun así, cada tanto se traba al arrancar; `apps/archivos/convertir.js` lo detecta y lo reinicia. Si se actualiza el paquete, hay que repetir estos cambios. Si cambia algún archivo de `oficina/` o `apdf/`, hay que corregir su peso en `convertir.js` y subir el número de su copia ahí y en `sw.js`.

Si cambia algún archivo de `lectura/`, hay que corregir su peso en `apps/pdf/lectura.js` y subir el número de su copia ahí y en `sw.js`.

Los límites de `apps/cuba/provincias.json` salen de Overture Maps (`divisions/division_area`, versión 2026-12-16.0), que los toma de OpenStreetMap: licencia ODbL, © colaboradores de OpenStreetMap. Se simplificaron juntos, para que no queden huecos entre provincias.
