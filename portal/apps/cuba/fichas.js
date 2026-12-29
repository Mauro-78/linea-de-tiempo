// La ficha de un AH: el cuadro para corregir sus datos y cómo se guardan los cambios.
// La ficha es un texto con un dato por renglón, «Rótulo: valor». Un cambio es { clave: valor }, solo con lo que se tocó,
// para no pisar lo demás si se corrigió algo en otro equipo. La clave es el rótulo y qué número de aparición es
// («Pisos#2» es el segundo «Pisos» de la ficha), porque un salón puede tener varios edificios.
const Ficha = (() => {
  const { crear } = Portal;
  const $ = id => document.getElementById(id);
  const NOMBRE = '*nombre', VACIO = 'Sin dato', CORREGIDA = 'Última corrección a mano';
  const RENGLON = /^([^:]{3,40}): (.+)$/;
  const CONGREGACION = /^\P{Ll}+ - .+ \([A-Z]+\)$/u;
  const SIN_ROTULO = ['Dirección', 'Congregación']; // en la ficha van sin el rótulo adelante
  const NO_SE_CORRIGEN = ['Datos actualizados', CORREGIDA];
  // Los datos que se ofrecen siempre, aunque el salón todavía no los tenga, en el orden en que van.
  const SIEMPRE = ['Dirección', 'Uso principal', 'Asistencia promedio', 'Usos durante 2025', 'Recomendado por WDC', 'Propuesta', 'Eventos aprobados', 'Superintendente',
    'Auxiliar', 'Designación', 'Costo', 'Nota', 'Propiedad', 'Estado del edificio', 'Año de construcción', 'Renovación prevista', 'Superficie total', 'Asientos'];
  const largo = r => /^(Nota|Notas .+|Dirección)$/.test(r); // los que pueden tener varios renglones

  // Separa la ficha en sus datos. Un renglón sin rótulo sigue al anterior, salvo la dirección y los nombres de las congregaciones.
  function leer(detalle) {
    const datos = [];
    for (const l of detalle.split('\n').filter(Boolean)) {
      const [, rotulo, valor] = l.match(RENGLON) || [], ultimo = datos.at(-1);
      if (rotulo) datos.push({ rotulo, valor });
      else if (datos.some(d => d.rotulo === 'Congregaciones') && CONGREGACION.test(l)) datos.push({ rotulo: 'Congregación', valor: l });
      else if (ultimo && ultimo.rotulo !== 'Lugar') ultimo.valor += '\n' + l;
      else datos.push({ rotulo: 'Dirección', valor: l });
    }
    return numerar(datos);
  }
  function numerar(datos) {
    const van = {};
    for (const d of datos) d.clave = d.rotulo + '#' + (van[d.rotulo] = (van[d.rotulo] || 0) + 1);
    return datos;
  }
  const escribir = datos => datos.map(d => SIN_ROTULO.includes(d.rotulo) ? d.valor : d.rotulo + ': ' + d.valor).join('\n');

  // Pone un dato que no estaba en su lugar: después del anterior de la lista que sí esté.
  function sumar(datos, rotulo, valor) {
    const orden = SIEMPRE.indexOf(rotulo);
    let lugar = orden < 0 ? datos.length : datos[0]?.rotulo === 'Lugar' ? 1 : 0;
    for (const r of SIEMPRE.slice(0, Math.max(orden, 0))) lugar = Math.max(lugar, datos.findIndex(d => d.rotulo === r) + 1);
    datos.splice(lugar, 0, { rotulo, valor });
    return numerar(datos);
  }

  // Cómo queda el salón con un cambio. Lo que se borra queda «Sin dato», así los demás no cambian de clave.
  function aplicar(punto, cambio) {
    const datos = leer(punto.detalle || '');
    for (const [clave, valor] of Object.entries(cambio)) {
      if (clave === NOMBRE) continue;
      const d = datos.find(d => d.clave === clave);
      if (d) d.valor = valor || VACIO;
      else if (valor) sumar(datos, clave.replace(/#\d+$/, ''), valor);
    }
    // El buscador reconoce la dirección porque está antes de este renglón.
    if (datos.length && !datos.some(d => d.rotulo === 'Uso principal')) sumar(datos, 'Uso principal', 'Salón de Asambleas');
    return { ...punto, nombre: cambio[NOMBRE] || punto.nombre, detalle: escribir(datos) };
  }

  /* ---------- el cuadro, que también usan los Salones del Reino (kh.js) ---------- */
  let campos, alGuardar, alQuitar;
  const decir = t => { $('editar-aviso').textContent = t; };
  const limpio = (t, varios) => varios ? t.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n') : t.replace(/\s+/g, ' ').trim();

  function entradaDe({ clave, rotulo, valor, varios }) {
    const alto = varios || valor.length > 34, entrada = crear(alto ? 'textarea' : 'input', { value: valor, autocomplete: 'off', oninput: () => decir('') });
    if (alto) entrada.rows = Math.min(8, Math.max(2, valor.split('\n').reduce((n, l) => n + Math.ceil((l.length || 1) / 36), 0)));
    campos.push({ clave, varios, entrada, antes: limpio(valor, varios) });
    return crear('label', {}, crear('span', { textContent: rotulo }), entrada);
  }

  // campos: [{ clave, rotulo, valor, varios (de varios renglones), titulo (va arriba) }].
  // guardar recibe solo lo que cambió, y devuelve qué está mal, o '' si está bien. enfocar: la clave del que está mal.
  // quitar, si se puede: { pregunta, hacer }.
  function formulario({ titulo, campos: lista, guardar, enfocar = () => null, quitar }) {
    campos = []; alGuardar = { guardar, enfocar }; alQuitar = quitar;
    $('editar-titulo').textContent = titulo;
    $('editar-datos').replaceChildren(...lista.flatMap(c => [...(c.titulo ? [crear('h3', { textContent: c.titulo })] : []), entradaDe(c)]));
    $('editar-quitar').hidden = !quitar;
    decir('');
    $('editar').showModal();
    $('editar').querySelector('.cuerpo').scrollTop = 0;
  }
  const cambio = () => Object.fromEntries(campos.map(({ clave, varios, entrada, antes }) => [clave, limpio(entrada.value, varios), antes]).filter(([, v, antes]) => v !== antes));

  $('editar-guardar').onclick = () => {
    const c = cambio();
    if (Object.keys(c).length) {
      const mal = alGuardar.guardar(c);
      if (mal) {
        decir(mal);
        return campos.find(o => o.clave === alGuardar.enfocar())?.entrada.focus();
      }
    }
    $('editar').close();
  };
  $('editar-cancelar').onclick = () => $('editar').close();
  $('editar-quitar').onclick = () => {
    if ($('editar-aviso').textContent !== alQuitar.pregunta) return decir(alQuitar.pregunta);
    if (!alQuitar.hacer()) return decir('No se pudo quitar. Liberá espacio en este equipo y probá de nuevo.');
    $('editar').close();
  };
  // Con «Atrás» en el celular o Escape no se pierde lo que se estaba cambiando.
  $('editar').oncancel = e => { if (Object.keys(cambio()).length) { e.preventDefault(); decir('Hay cambios sin guardar. Tocá «Guardar», o «Cancelar» para dejar todo como estaba.'); } };

  // El de un AH.
  function abrir(punto, guardar) {
    const datos = leer(punto.detalle || ''), rotuloDe = clave => clave.replace(/#\d+$/, '');
    let mal = null;
    for (const r of SIEMPRE) if (!datos.some(d => d.rotulo === r)) sumar(datos, r, r === 'Uso principal' ? 'Salón de Asambleas' : '');
    formulario({
      titulo: 'Datos de ' + punto.nombre, enfocar: () => mal,
      campos: [{ clave: NOMBRE, rotulo: 'Nombre en el mapa', valor: punto.nombre }, ...datos.filter(d => !NO_SE_CORRIGEN.includes(d.rotulo)).map(d => ({ clave: d.clave, rotulo: d.rotulo, valor: d.valor,
        varios: largo(d.rotulo), titulo: ['Edificio', 'Auditorio', 'Congregación'].includes(d.rotulo) ? d.rotulo : '' }))],
      guardar: c => {
        for (const [clave, v] of Object.entries(c)) {
          const r = rotuloDe(clave);
          if (r === 'Congregación') c[clave] = v.toUpperCase();
          // Un renglón de más que parezca otro dato («Teléfono: …») no se separa.
          if (largo(r)) c[clave] = v.split('\n').map((l, i) => i || SIN_ROTULO.includes(r) ? l.replace(/^([^:]{3,40}): /, '$1:') : l).join('\n');
        }
        mal = Object.keys(c).find(clave => clave === NOMBRE ? !c[clave] : rotuloDe(clave) === 'Congregación' && !CONGREGACION.test(c[clave]));
        if (mal) return mal === NOMBRE ? 'Escribí el nombre del salón.' : 'Escribí la congregación así: NOMBRE - LUGAR, PROVINCIA (S).';
        c[CORREGIDA + '#1'] = new Date().toLocaleDateString('es-AR');
        return guardar(c) ? '' : 'No se pudo guardar en este equipo. Liberá espacio y probá de nuevo.';
      }
    });
  }
  return { leer, escribir, aplicar, abrir, formulario };
})();
