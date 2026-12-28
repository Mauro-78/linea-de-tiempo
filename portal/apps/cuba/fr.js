// Los representantes (FR) y las provincias que atiende cada uno: el cuadro para cambiarlos y lo que falta subir.
// Un cambio es { nombres: { número: nombre }, provincias: { iso: número o null }, quitar: [números] }: solo lo que
// se tocó, para no pisar lo demás si se cambió algo en otro equipo.
const FR = (() => {
  const { crear } = Portal;
  const $ = id => document.getElementById(id);
  const VACIO = { nombres: {}, provincias: {}, quitar: [] };
  const hay = c => !!(Object.keys(c.nombres).length || Object.keys(c.provincias).length || c.quitar.length);

  // Suma un cambio nuevo a los que esperaban.
  function juntar(a, b) {
    const nombres = { ...a.nombres, ...b.nombres };
    for (const id of b.quitar) delete nombres[id];
    return { nombres, provincias: { ...a.provincias, ...b.provincias }, quitar: [...new Set([...a.quitar.filter(id => !(id in b.nombres)), ...b.quitar])] };
  }
  // Cómo quedan los representantes y las provincias con un cambio. El número de cada uno no se mueve.
  function aplicar({ representantes, provincias }, c) {
    const reps = new Map(representantes.map(r => [r.id, r]));
    for (const [id, nombre] of Object.entries(c.nombres)) reps.set(+id, { id: +id, orden: +id, ...reps.get(+id), nombre });
    for (const id of c.quitar) reps.delete(id);
    return {
      representantes: [...reps.values()].sort((a, b) => a.orden - b.orden),
      provincias: provincias.map(p => {
        const id = p.iso in c.provincias ? c.provincias[p.iso] : p.representante_id;
        return { ...p, representante_id: reps.has(id) ? id : null };
      })
    };
  }

  /* ---------- el cuadro ---------- */
  // provincias: [{ iso, nombre }] en el orden en que se muestran. Nada cambia hasta tocar «Guardar».
  let antes, reps, reparto, lista, color, alGuardar;
  function abrir(datos, provincias, colorDe, guardar) {
    antes = datos; lista = provincias; color = colorDe; alGuardar = guardar;
    reps = datos.representantes.map(r => ({ id: r.id, nombre: r.nombre }));
    reparto = Object.fromEntries(lista.map(({ iso }) => [iso, datos.provincias.find(p => p.iso === iso)?.representante_id ?? null]));
    decir('');
    pintar();
    $('fr').showModal();
    $('fr').querySelector('.cuerpo').scrollTop = 0;
  }
  function decir(t) { $('fr-aviso').textContent = t; }
  const suyas = id => lista.filter(p => reparto[p.iso] === id);

  function pintar() {
    $('fr-lista').replaceChildren(...reps.map(r => {
      const muestra = crear('i', { className: 'color' }), campo = crear('input', { type: 'text', value: r.nombre, maxLength: 80, autocomplete: 'off', oninput: () => { r.nombre = campo.value; nombresEnListas(); decir(''); } });
      muestra.style.background = color(r.id);
      campo.setAttribute('aria-label', 'Nombre del FR' + r.id);
      const quitar = crear('button', { type: 'button', className: 'p-ico', textContent: '×', onclick: () => sacar(r) });
      quitar.setAttribute('aria-label', `Quitar el FR${r.id}, ${r.nombre || 'sin nombre'}`);
      return crear('li', {}, muestra, crear('b', { textContent: 'FR' + r.id }), campo, quitar);
    }));
    $('fr-provincias').replaceChildren(...lista.map(p => {
      const muestra = crear('i', { className: 'color' });
      const elegir = crear('select', { onchange: () => { reparto[p.iso] = elegir.value ? +elegir.value : null; muestra.style.background = color(reparto[p.iso]); decir(''); contar(); } },
        crear('option', { value: '', textContent: 'Sin FR' }), ...reps.map(r => crear('option', { value: r.id })));
      elegir.value = reparto[p.iso] ?? '';
      muestra.style.background = color(reparto[p.iso]);
      return crear('li', {}, muestra, crear('label', {}, crear('span', { textContent: p.nombre }), elegir));
    }));
    nombresEnListas(); contar();
  }
  function nombresEnListas() {
    for (const o of $('fr-provincias').querySelectorAll('option[value]:not([value=""])')) {
      const r = reps.find(r => r.id === +o.value);
      o.textContent = 'FR' + r.id + (r.nombre.trim() ? ' · ' + r.nombre.trim() : '');
    }
  }
  function contar() {
    const n = suyas(null).length;
    $('fr-sueltas').textContent = !n ? '' : n === 1 ? 'Hay 1 provincia sin FR.' : `Hay ${n} provincias sin FR.`;
  }
  function sacar(r) {
    const n = suyas(r.id);
    for (const p of n) reparto[p.iso] = null;
    reps = reps.filter(o => o !== r);
    pintar();
    decir(`${r.nombre.trim() || 'El FR' + r.id} se quita al guardar.` + (n.length ? ` Elegí abajo quién atiende ahora ${n.map(p => p.nombre).join(', ')}.` : ''));
  }
  function sumar() {
    let id = 1;
    while (reps.some(r => r.id === id)) id++; // el primer número libre
    reps.push({ id, nombre: '' });
    reps.sort((a, b) => a.id - b.id);
    decir('');
    pintar();
    $('fr-lista').querySelector(`[aria-label="Nombre del FR${id}"]`).focus();
  }
  function cambio() {
    const c = { nombres: {}, provincias: {}, quitar: antes.representantes.filter(a => !reps.some(r => r.id === a.id)).map(a => a.id) };
    for (const r of reps) if (r.nombre.trim() !== antes.representantes.find(a => a.id === r.id)?.nombre) c.nombres[r.id] = r.nombre.trim();
    for (const p of antes.provincias) if (p.iso in reparto && reparto[p.iso] !== (p.representante_id ?? null)) c.provincias[p.iso] = reparto[p.iso];
    return c;
  }
  function guardar() {
    const llano = t => t.trim().toLowerCase(), mal = reps.find((r, i) => !r.nombre.trim() || reps.findIndex(o => llano(o.nombre) === llano(r.nombre)) !== i);
    if (mal) {
      decir(mal.nombre.trim() ? `«${mal.nombre.trim()}» está dos veces.` : `Escribí el nombre del FR${mal.id}, o quitalo.`);
      return $('fr-lista').querySelector(`[aria-label="Nombre del FR${mal.id}"]`).focus();
    }
    const c = cambio();
    if (hay(c) && !alGuardar(c)) return decir('No se pudo guardar en este equipo. Liberá espacio y probá de nuevo.');
    $('fr').close();
  }
  $('fr-sumar').onclick = sumar;
  $('fr-guardar').onclick = guardar;
  $('fr-cancelar').onclick = () => $('fr').close();
  // Con «Atrás» en el celular o Escape no se pierde lo que se estaba cambiando.
  $('fr').oncancel = e => { if (hay(cambio())) { e.preventDefault(); decir('Hay cambios sin guardar. Tocá «Guardar», o «Cancelar» para dejar todo como estaba.'); } };
  return { VACIO, hay, juntar, aplicar, abrir };
})();
