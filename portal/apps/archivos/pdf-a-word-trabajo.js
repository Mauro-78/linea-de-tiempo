// Pasa un PDF a Word (.docx) en segundo plano, con pdf2docx.
import { loadPyodide } from '../../librerias/apdf/pyodide.js';

const DIR = new URL('../../librerias/apdf/', import.meta.url).href;
const PAQUETES = [
  'numpy-2.2.5-cp313-cp313-pyodide_2025_0_wasm32.whl',
  'typing_extensions-4.12.2-py3-none-any.whl',
  'lxml-5.4.0-cp313-cp313-pyodide_2025_0_wasm32.whl',
  'fonttools-4.56.0-py3-none-any.whl',
  'python_docx-1.2.0-py3-none-any.whl',
  'pymupdf-1.26.3-cp313-none-pyodide_2025_0_wasm32.whl',
  'opencv_python-4.11.0.86-cp313-cp313-pyodide_2025_0_wasm32.whl',
  'pdf2docx-0.5.8-py3-none-any.whl'
];

const PROGRAMA = String.raw`
import copy, json, logging, re
import docx, pymupdf
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from pdf2docx import Converter
from pdf2docx.image.ImagesExtractor import ImagesExtractor

# Las fotos en CMYK (de imprenta) hay que pasarlas a RGB para poder guardarlas.
_original = ImagesExtractor._to_raw_dict
def _en_rgb(image, bbox):
    cs = getattr(image, 'colorspace', None)
    if cs and cs.n > 3:
        image = pymupdf.Pixmap(pymupdf.csRGB, image)
    return _original(image, bbox)
ImagesExtractor._to_raw_dict = staticmethod(_en_rgb)

class Fallas(logging.Handler):
    def __init__(self):
        super().__init__(logging.ERROR); self.paginas = set()
    def emit(self, r):
        m = re.match(r'Ignore page (\d+)', r.getMessage())
        if m: self.paginas.add(int(m.group(1)))
fallas = Fallas()
logging.getLogger().addHandler(fallas)

# Nombre de la letra en el PDF -> nombre con que la conoce Word.
LETRAS = {'carlito': 'Calibri', 'caladea': 'Cambria', 'liberationsans': 'Arial', 'liberationserif': 'Times New Roman',
          'liberationmono': 'Courier New', 'arial': 'Arial', 'helvetica': 'Arial', 'timesnewroman': 'Times New Roman',
          'times': 'Times New Roman', 'courier': 'Courier New', 'couriernew': 'Courier New'}
def letra(n):
    base = re.sub(r'(PS)?(MT)?([-,]?(Bold|Italic|Oblique|Regular|Roman))*(PS)?(MT)?$', '', n) or n
    return LETRAS.get(base.replace(' ', '').lower(), base)

# Las viñetas vienen como símbolos propios de cada letra.
SIMBOLOS = {'\uf0b7': '•', '\uf0a7': '▪', '\uf0a8': '▫', '\uf0d8': '➢', '\uf0fc': '✓', '\uf076': '❖', '\uf0e0': '→', '\uf02d': '-'}
MARCA = re.compile(r'^([•▪▫➢✓❖◦○●■·*–-]|o|\(?\d{1,3}[.)]|\(?[a-zA-Z][.)])$')

def texto(partes): return ''.join(t.text or '' for r in partes for t in r.iter(qn('w:t'))).strip()

def renglones(celda):
    """Los renglones de una celda, cada uno como lista de tramos. Los saltos de línea también separan."""
    salida = []
    for p in celda.findall(qn('w:p')):
        actual = []
        for r in p:
            if r.tag == qn('w:pPr'): continue
            tramo = copy.deepcopy(r)
            for br in list(tramo.iter(qn('w:br'))):
                # lo que está antes del salto queda en este renglón; lo de después, en el siguiente
                if br.getparent() is not tramo: continue
                antes = copy.deepcopy(tramo); i = tramo.index(br)
                for x in list(antes)[i:]: antes.remove(x)
                for x in list(tramo)[:i + 1]:
                    if x.tag != qn('w:rPr'): tramo.remove(x)
                actual.append(antes); salida.append(actual); actual = []
            actual.append(tramo)
        salida.append(actual)
    return [x for x in salida if texto(x)]

def en_renglones(tabla):
    """Una lista suele leerse como una tabla sin bordes de dos columnas. Si es eso, la pasa a renglones comunes."""
    pares = []
    for tr in tabla.findall(qn('w:tr')):
        celdas = tr.findall(qn('w:tc'))
        if len(celdas) != 2 or next(tr.iter(qn('w:tbl')), None) is not None: return
        a, b = map(renglones, celdas)
        if not a or len(a) != len(b) or not all(MARCA.match(texto(x)) for x in a): return
        pares += zip(a, b)
    for marca, resto in pares:
        p = OxmlElement('w:p'); pr = OxmlElement('w:pPr'); s = OxmlElement('w:spacing'); i = OxmlElement('w:ind')
        s.set(qn('w:before'), '0'); s.set(qn('w:after'), '40')
        i.set(qn('w:left'), '720'); i.set(qn('w:hanging'), '360')
        pr.append(s); pr.append(i); p.append(pr)
        tab = OxmlElement('w:r'); tab.append(OxmlElement('w:tab'))
        for x in [*marca, tab, *resto]: p.append(x)
        tabla.addprevious(p)
    if pares: tabla.getparent().remove(tabla)

def arreglar(ruta):
    d = docx.Document(ruta)
    raiz = d.element.body
    for r in raiz.iter(qn('w:r')):
        simbolo = False
        for t in r.findall(qn('w:t')):
            nuevo = ''.join(SIMBOLOS.get(c, c) for c in t.text or '')
            if nuevo != t.text: t.text = nuevo; simbolo = True
        for f in r.iter(qn('w:rFonts')):
            for k, v in list(f.attrib.items()):
                if k != qn('w:hint'): f.set(k, 'Arial' if simbolo else letra(v))
    for t in list(raiz.iter(qn('w:tbl'))): en_renglones(t)
    d.save(ruta)

def convertir():
    with pymupdf.open('/entrada.pdf') as p:
        if p.needs_pass: return json.dumps({'error': 'tiene contraseña'})
        sin_texto = [i + 1 for i, h in enumerate(p) if len(h.get_text().strip()) < 8 and h.get_images()]
        total = len(p)
    fallas.paginas.clear()
    c = Converter('/entrada.pdf')
    try: c.convert('/salida.docx')
    finally: c.close()
    arreglar('/salida.docx')
    return json.dumps({'total': total, 'sinTexto': sin_texto, 'fallaron': sorted(fallas.paginas)})
`;

let motor;
async function preparar() {
  const py = await loadPyodide({ indexURL: DIR, stdout() {}, stderr() {} });
  for (const p of PAQUETES) await py.loadPackage(DIR + p, { messageCallback() {} });
  py.runPython(PROGRAMA);
  return py;
}

self.onmessage = async e => {
  const { id, datos } = e.data;
  try {
    const py = await (motor ||= preparar());
    py.FS.writeFile('/entrada.pdf', datos);
    const r = JSON.parse(py.runPython('convertir()'));
    if (r.error) return postMessage({ id, error: r.error });
    const salida = py.FS.readFile('/salida.docx');
    py.FS.unlink('/entrada.pdf'); py.FS.unlink('/salida.docx');
    postMessage({ id, salida, ...r }, [salida.buffer]);
  } catch (x) { console.error(x); postMessage({ id, error: 'no se pudo leer o convertir' }); }
};
