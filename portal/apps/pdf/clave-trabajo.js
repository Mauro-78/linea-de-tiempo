// Pone y saca la contraseña de un PDF con QPDF, aparte de la pantalla para que no se trabe.
importScripts('../../librerias/qpdf/qpdf.js');
let dicho = [], modulo = null;
console.log = console.error = t => { dicho.push(String(t)); };
const abrirModulo = () => modulo ||= Module({ locateFile: () => '../../librerias/qpdf/qpdf.wasm' }).catch(e => { modulo = null; throw e; });
const borrar = (m, ...n) => n.forEach(x => { try { m.FS.unlink(x); } catch (e) {} });
function correr(m, ...args) { dicho = []; const r = m.callMain(args); return { r, t: dicho.join('\n') }; }

// Los PDF viejos guardan la eñe y los acentos de otra manera: se prueban las dos.
function escrituras(clave) {
  const nueva = new TextEncoder().encode(clave), vieja = Uint8Array.from(clave, c => c.charCodeAt(0));
  return [...clave].some(c => c > '\x7f') && [...clave].every(c => c <= '\xff') ? [nueva, vieja] : [nueva];
}
async function sacar(m, { bytes, clave }) {
  m.FS.writeFile('/e.pdf', new Uint8Array(bytes));
  let t = '';
  for (const k of escrituras(clave)) {
    m.FS.writeFile('/k', k);
    const v = correr(m, '--show-encryption', '--password-file=/k', '/e.pdf');
    if (v.r === 2) { t = v.t; if (/invalid password/.test(t)) continue; break; }
    t = v.t;
    const duena = /is owner password/.test(t), no = q => new RegExp(q + ': not allowed').test(t);
    if (!clave && !duena) return { estado: 'limitado' };
    const limites = { imprimir: no('print high resolution'), copiar: no('extract for any purpose'), cambiar: no('modify other') };
    const d = correr(m, '--decrypt', '--password-file=/k', '/e.pdf', '/s.pdf');
    if (d.r === 2) { t = d.t; break; }
    const sola = !!clave && correr(m, '--show-encryption', '/e.pdf').r !== 2; // sin clave también se deja ver
    return { estado: 'abierto', bytes: m.FS.readFile('/s.pdf').buffer, limites, sola };
  }
  return { estado: /invalid password/.test(t) ? 'mala' : 'raro', t };
}
async function poner(m, { bytes, abrir, duena, limites }) {
  m.FS.writeFile('/e.pdf', new Uint8Array(bytes));
  const l = limites || {}, x = correr(m, '--encrypt', '--user-password=' + abrir, '--owner-password=' + duena, '--bits=256',
    ...(l.imprimir ? ['--print=none'] : []), ...(l.copiar ? ['--extract=n'] : []), ...(l.cambiar ? ['--modify=none'] : []), '--', '/e.pdf', '/s.pdf');
  if (x.r === 2) throw new Error(x.t);
  return { bytes: m.FS.readFile('/s.pdf').buffer };
}
let fila = Promise.resolve();
onmessage = ({ data }) => { fila = fila.then(async () => {
  let m;
  try { m = await abrirModulo(); const r = await (data.pedido === 'sacar' ? sacar : poner)(m, data); postMessage({ id: data.id, ...r }, r.bytes ? [r.bytes] : []); }
  catch (e) { modulo = null; postMessage({ id: data.id, error: String(e.message || e) }); }
  finally { if (m) borrar(m, '/e.pdf', '/s.pdf', '/k'); }
}); };
