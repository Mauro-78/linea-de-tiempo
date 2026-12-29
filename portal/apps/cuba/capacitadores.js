// El cuadro para cambiar los capacitadores y elegir quién atiende cada salón, de los KH o de los AH.
// Quién lo atiende se guarda en cada salón (dato «capacitador»), aparte de quién hizo la evaluación («evaluado»).
const Capacitadores = (() => {
  const { crear } = Portal;
  const $ = id => document.getElementById(id);
  // salones: [{ id, titulo, donde, grupo }]. grupos: [{ cap, nombre }], los de ahora. Nada cambia hasta tocar «Guardar».
  let salones, gente, reparto, alGuardar, proximo;
  const decir = t => { $('caps-aviso').textContent = t; };
  const limpio = t => t.replace(/\s+/g, ' ').trim();
  const suyos = g => salones.filter(s => reparto.get(s.id) === g);
  const llamar = g => limpio(g.nombre) || 'sin nombre';

  function abrir(sigla, lista, grupos, guardar) {
    $('caps-titulo').textContent = 'Capacitadores y sus ' + sigla;
    alGuardar = guardar; salones = lista; proximo = 1;
    gente = grupos.filter(g => g.cap).map(g => ({ id: proximo++, cap: g.cap, nombre: g.nombre, antes: limpio(g.nombre) }));
    reparto = new Map(salones.map(s => [s.id, gente.find(g => g.cap === s.grupo) || null]));
    decir('');
    pintar();
    $('caps').showModal();
    $('caps').querySelector('.cuerpo').scrollTop = 0;
  }
  function pintar() {
    $('caps-lista').replaceChildren(...gente.map(g => {
      const campo = crear('input', { type: 'text', value: g.nombre, maxLength: 80, autocomplete: 'off', oninput: () => { g.nombre = campo.value; nombrar(); decir(''); } });
      campo.dataset.id = g.id;
      campo.setAttribute('aria-label', 'Nombre del capacitador ' + g.id);
      const quitar = crear('button', { type: 'button', className: 'p-ico', textContent: '×', onclick: () => sacar(g) });
      quitar.setAttribute('aria-label', 'Quitar a ' + llamar(g));
      return crear('li', {}, crear('i', { className: 'persona' }), campo, quitar);
    }));
    $('caps-salones').replaceChildren(...salones.map(s => {
      const elegir = crear('select', { onchange: () => { reparto.set(s.id, gente.find(g => g.id === +elegir.value) || null); decir(''); contar(); } },
        crear('option', { value: '', textContent: 'Sin capacitador' }), ...gente.map(g => crear('option', { value: g.id })));
      elegir.value = reparto.get(s.id)?.id ?? '';
      return crear('li', {}, crear('label', {}, crear('span', {}, s.titulo, crear('small', { textContent: s.donde })), elegir));
    }));
    nombrar(); contar();
  }
  function nombrar() {
    const nombres = new Map(gente.map(g => [String(g.id), llamar(g)]));
    for (const o of $('caps-salones').querySelectorAll('option:not([value=""])')) o.textContent = nombres.get(o.value);
  }
  function contar() {
    const n = suyos(null).length;
    $('caps-sueltos').textContent = !n ? '' : n === 1 ? 'Hay 1 salón sin capacitador.' : `Hay ${n} salones sin capacitador.`;
  }
  function sacar(g) {
    const tenia = suyos(g);
    for (const s of tenia) reparto.set(s.id, null);
    gente = gente.filter(o => o !== g);
    pintar();
    decir(limpio(g.nombre) || tenia.length ? `${llamar(g)} se quita al guardar.` + (tenia.length ? ` Elegí abajo quién atiende ahora ${tenia.map(s => s.titulo).join(', ')}.` : '') : '');
  }
  const enfocar = g => $('caps-lista').querySelector(`[data-id="${g.id}"]`).focus();
  $('caps-sumar').onclick = () => {
    const g = { id: proximo++, nombre: '' };
    gente.push(g);
    decir('');
    pintar();
    enfocar(g);
  };
  // { id: { datos: { capacitador } } }, solo los salones que cambian.
  function cambio() {
    const c = {};
    for (const s of salones) {
      const g = reparto.get(s.id);
      if ((g?.cap || '') !== s.grupo || (g && limpio(g.nombre) !== g.antes)) c[s.id] = { datos: { capacitador: g ? limpio(g.nombre) : '' } };
    }
    return c;
  }
  $('caps-guardar').onclick = () => {
    const sinNombre = gente.find(g => !limpio(g.nombre) && (g.cap || suyos(g).length)), sinSalon = gente.find(g => !g.cap && limpio(g.nombre) && !suyos(g).length);
    if (sinNombre) { decir('Escribí el nombre que falta, o quitalo con la ×.'); return enfocar(sinNombre); }
    if (sinSalon) return decir(`${llamar(sinSalon)} todavía no tiene salones. Elegile alguno abajo, o quitalo con la ×.`);
    const c = cambio();
    if (Object.keys(c).length && !alGuardar(c)) return decir('No se pudo guardar en este equipo. Liberá espacio y probá de nuevo.');
    $('caps').close();
  };
  $('caps-cancelar').onclick = () => $('caps').close();
  // Con «Atrás» en el celular o Escape no se pierde lo que se estaba cambiando.
  $('caps').oncancel = e => { if (Object.keys(cambio()).length || gente.some(g => !g.cap)) { e.preventDefault(); decir('Hay cambios sin guardar. Tocá «Guardar», o «Cancelar» para dejar todo como estaba.'); } };
  return { abrir };
})();
