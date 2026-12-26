// Abrir un PDF con contraseña sabiendo la clave, y guardar el trabajo con una.
// Las claves quedan solo en la memoria mientras la app está abierta: nunca se guardan en el equipo.
const Clave = (() => {
  const secretos = new Map(); // id → { abrir, duena }
  let obrero = null, pedidosClave = new Map(), nro = 0, descanso;
  function pedirle(m) {
    clearTimeout(descanso);
    if (!obrero) {
      obrero = new Worker('clave-trabajo.js');
      obrero.onmessage = ({ data }) => { const p = pedidosClave.get(data.id); pedidosClave.delete(data.id); soltar(); if (data.error) { console.warn(data.error); p?.[1](new Error('No se pudo trabajar con la contraseña de este PDF.')); } else p?.[0](data); };
      obrero.onerror = () => { for (const p of pedidosClave.values()) p[1](new Error('No se pudo trabajar con la contraseña de este PDF. Puede ser demasiado grande para este equipo.')); pedidosClave.clear(); obrero = null; };
    }
    return new Promise((ok, mal) => { const id = ++nro; pedidosClave.set(id, [ok, mal]); obrero.postMessage({ ...m, id }); });
  }
  const soltar = () => { if (!pedidosClave.size) { clearTimeout(descanso); descanso = setTimeout(() => { if (!pedidosClave.size) { obrero?.terminate(); obrero = null; } }, 15000); } };
  const emparejar = t => t.normalize('NFC');

  function preguntarClave(nombre, limitado, mala) {
    const d = $('pideclave'), c = $('pc-clave');
    d.querySelector('p').textContent = limitado ? '«' + nombre + '» se puede mirar, pero quien lo hizo no permite cambiarlo. Para trabajar con él hace falta la clave de permisos.' : 'Escribí la contraseña de «' + nombre + '».';
    $('pc-mal').hidden = !mala; c.value = ''; $('pc-ver').checked = false; c.type = 'password';
    d.returnValue = 'no'; d.showModal(); c.focus();
    return new Promise(ok => d.addEventListener('close', () => { const v = c.value; c.value = ''; ok(d.returnValue === 'si' ? emparejar(v) : null); }, { once: true }));
  }
  // Devuelve { bytes, clave } ya sin contraseña, o null si la persona no la sabe.
  async function abrir(bytes, nombre) {
    const probar = clave => pedirle({ pedido: 'sacar', bytes, clave });
    const listo = (r, clave) => {
      const id = D.nuevoId(); secretos.set(id, { abrir: r.sola ? '' : clave, duena: clave });
      return { bytes: new Uint8Array(r.bytes), clave: clave ? { id, limites: r.sola ? r.limites : null, sola: r.sola } : null };
    };
    let r = await probar('');
    if (r.estado === 'abierto') return listo(r, '');
    const limitado = r.estado === 'limitado';
    if (!limitado && r.estado !== 'mala') throw new Error('tiene una protección que esta app no conoce');
    // Si se abren varios con la misma clave, alcanza con escribirla una vez.
    for (const k of new Set([...secretos.values()].map(s => s.duena).filter(Boolean))) { r = await probar(k); if (r.estado === 'abierto') return listo(r, k); }
    for (let mala = false; ; mala = true) {
      const k = await preguntarClave(nombre, limitado, mala);
      if (k === null) return null;
      if (!k) continue;
      avisar('Abriendo «' + nombre + '»…', true);
      r = await probar(k);
      if (r.estado === 'abierto') return listo(r, k);
      if (r.estado === 'raro') throw new Error('tiene una protección que esta app no conoce');
    }
  }
  $('pc-ver').onchange = () => { $('pc-clave').type = $('pc-ver').checked ? 'text' : 'password'; };
  $('pc-clave').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('pideclave').querySelector('.main').click(); } };

  // Todo PDF que se guarda o se comparte pasa por acá.
  async function aplicar(blob) {
    const c = D.estado.clave; if (!c) return blob;
    const s = secretos.get(c.id);
    if (!s) { verTab('partes'); $('t-clave').scrollIntoView({ block: 'center' }); throw new Error('Este trabajo tenía contraseña, y la clave no queda guardada en el equipo. Escribila de nuevo, o tocá «Sacar la contraseña».'); }
    const r = await pedirle({ pedido: 'poner', bytes: await blob.arrayBuffer(), ...s, limites: c.limites });
    return new Blob([r.bytes], { type: 'application/pdf' });
  }

  /* ---------- la tarjeta ---------- */
  const campos = ['cl-abrir', 'cl-otra', 'cl-duena'], topes = ['imprimir', 'copiar', 'cambiar'];
  function mostrar() {
    const c = D.estado.clave, falta = c && !secretos.has(c.id);
    const l = c?.limites ? topes.filter(t => c.limites[t]) : [];
    $('cl-msg').textContent = !c ? 'Ahora se guarda sin contraseña.' : falta ? 'Este trabajo tenía contraseña. Escribila de nuevo para seguir usándola.'
      : (c.sola ? 'Se guarda para que cualquiera lo pueda abrir' : 'Se guarda con contraseña para abrirlo') + (l.length ? ', sin permiso para ' + (l.length > 1 ? l.slice(0, -1).join(', ') + ' ni ' : '') + l[l.length - 1] : '') + '.';
    $('cl-poner').textContent = c && !falta ? 'Cambiar la contraseña' : 'Poner contraseña'; $('cl-sacar').hidden = !c;
  }
  const verLimites = () => { $('cl-caja').hidden = !$('cl-limitar').checked; };
  $('cl-limitar').onchange = verLimites;
  $('cl-ver').onchange = () => campos.forEach(k => { $(k).type = $('cl-ver').checked ? 'text' : 'password'; });
  function limpiar() { campos.forEach(k => { $(k).value = ''; $(k).type = 'password'; }); $('cl-ver').checked = $('cl-limitar').checked = false; topes.forEach(t => { $('cl-' + t).checked = false; }); verLimites(); }
  $('cl-poner').onclick = () => {
    if (P.trabajando) return;
    const [k, otra, duena] = campos.map(x => emparejar($(x).value)), limita = $('cl-limitar').checked, limites = limita ? Object.fromEntries(topes.map(t => [t, $('cl-' + t).checked])) : null;
    const mal = !k && !limita ? 'Escribí la clave.' : k !== otra ? 'Las dos claves no son iguales. Escribilas de nuevo.'
      : limita && !topes.some(t => limites[t]) ? 'Elegí al menos un límite, o destildá los límites.' : limita && !duena ? 'Escribí una clave tuya para poder sacar los límites.'
      : limita && duena === k ? 'La clave tuya tiene que ser distinta de la que sirve para abrirlo.' : '';
    if (mal) { avisar(mal); return; }
    const id = D.nuevoId(); secretos.set(id, { abrir: k, duena: limita ? duena : k });
    D.cambiar(e => { e.clave = { id, limites, sola: !k }; }); limpiar(); mostrar();
    avisar('Listo. Cuando guardes el PDF va a quedar ' + (k ? 'con contraseña.' : 'con esos límites.') + (k && k.length < 8 ? ' La clave es corta: con 8 letras o más es mucho más difícil de adivinar.' : ''));
  };
  $('cl-sacar').onclick = () => { if (P.trabajando) return; D.cambiar(e => { e.clave = null; }); mostrar(); avisar('Listo. Cuando guardes el PDF va a quedar sin contraseña.'); };
  return { abrir, aplicar, mostrar, olvidar: () => { secretos.clear(); limpiar(); } };
})();
