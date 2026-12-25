# Librerías incluidas

Van copiadas acá para que el portal ande sin internet.

| Carpeta | Qué es | Versión | Licencia |
|---|---|---|---|
| `pdfjs/` | pdf.js, para leer PDF | 3.11.174 | Apache 2.0 |
| `pdflib/` | pdf-lib, para armar y modificar PDF | 1.17.1 | MIT |
| `jszip/` | JSZip, para armar ZIP | 3.10.1 | MIT o GPLv3 |
| `supabase/` | supabase-js, para el ingreso y los datos | 2.121.0 | MIT |
| `recorte/ort*` | ONNX Runtime Web, para usar el modelo en el navegador | 1.31.1 | MIT |
| `recorte/isnet-general-use-q8.onnx` | IS-Net (proyecto DIS), el modelo que separa personas y objetos del fondo | general-use | Apache 2.0 |
| `recorte/mobile-sam-*-q8.onnx` | MobileSAM, el modelo que reconoce la persona u objeto que se toca | ViT-Tiny | Apache 2.0 |

El modelo sale de `isnet-general-use.onnx`, publicado por el proyecto rembg. Para que pese 47 MB en lugar de 179 MB, los pesos se guardaron en 8 bits; los cálculos se siguen haciendo con la precisión original. MobileSAM se achicó igual (de 45 a 16 MB); los archivos de partida son los del paquete `liyu_sam` 1.0.0 de npm.
