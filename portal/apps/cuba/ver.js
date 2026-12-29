// «Ver»: un Salón del Reino o un AH en toda la pantalla, para leerlo sin editarlo, con todas sus inspecciones.
// De un AH se ve primero su ficha, y aparte lo que dice cada inspección.
const VerKH = (() => {
  const { crear } = Portal;
  const $ = id => document.getElementById(id);
  const SI_NO = KH.CAMPOS.filter(([c]) => /^p\d/.test(c));
  const PARTES = [['El salón', ['whq', 'capacitador', 'direccion', 'provincia', 'coordenadas', 'uso', 'numero', 'descripcion']],
    ['La inspección', ['fecha', 'evaluado', 'capacidad', 'asistencia', 'congregaciones', 'auditorio', 'estado', 'intensivo']],
    ['Puntos para seguimiento', ['seguimiento']], ['Puntos de seguridad sin marcar', ['seguridad']], ['Respuestas', SI_NO.map(([c]) => c)]];
  const ROTULO = { ...Object.fromEntries(KH.CAMPOS), provincia: 'Provincia' };
  const decir = t => { $('ver-aviso').textContent = t; };
  // salon: función que devuelve el salón como está ahora, { nombre, provincia, datos }, o undefined si se quitó. En un AH, también
  // esAH, capacitador, ficha (Ficha.leer) y diferencias; datos es null si no tiene inspecciones.
  let salon, alEditar, alQuitar, alEditarFicha, clave;

  function abrir(cual, { editar, quitar, editarFicha }) {
    salon = cual; alEditar = editar; alQuitar = quitar; alEditarFicha = editarFicha; clave = null;
    pintar();
    $('ver').showModal();
    $('ver-cuerpo').scrollTop = 0;
  }
  function partesAH(k) {
    const filas = [['Provincia', k.provincia], ['Capacitador', k.capacitador], ...k.ficha.map(f => [f.rotulo, f.valor])].filter(([, v]) => v);
    return [...(k.diferencias.length ? [crear('section', { className: 'ojo' }, crear('h3', { textContent: 'No coincide con la ficha' }), crear('ul', {}, ...k.diferencias.map(t => crear('li', { textContent: t }))),
      crear('p', { textContent: 'La ficha queda como está. Si hay que cambiarla, tocá «Editar la ficha».' }))] : []),
    crear('section', { className: 'larga' }, crear('h3', { textContent: 'La ficha del AH' }), crear('dl', {}, ...filas.map(([r, v]) => crear('div', {}, crear('dt', { textContent: r }), crear('dd', { textContent: v }))))),
    ...(k.datos ? [] : [crear('section', {}, crear('h3', { textContent: 'Inspecciones' }), crear('p', { textContent: 'Todavía no tiene. Se cargan con «Cargar PDF de inspección», en la pestaña «General».' }))])];
  }
  const esta = lista => lista.find(i => i.clave === clave) || lista[0];
  function pintar() {
    const k = salon();
    if (!k) return $('ver').close();
    const lista = k.datos ? KH.inspecciones(k.datos) : [], i = esta(lista), ultima = i === lista[0];
    // El nombre y el capacitador son del salón, no de cada inspección.
    const d = !i ? {} : ultima ? KH.actual(k.datos) : i.datos, todo = { ...d, ...(k.esAH ? {} : { capacitador: KH.capacitador(KH.actual(k.datos)), provincia: k.provincia }) };
    $('ver-titulo').textContent = k.nombre;
    $('ver-inspecciones').hidden = lista.length < 2;
    $('ver-inspecciones').replaceChildren(...lista.map((o, n) => {
      const b = crear('button', { type: 'button', textContent: (o.datos.fecha || 'Sin fecha') + (n ? '' : ' (la última)'), onclick: () => { clave = o.clave; pintar(); $('ver-cuerpo').scrollTop = 0; $('ver-inspecciones').children[n].focus(); } });
      b.setAttribute('aria-pressed', o === i);
      return b;
    }));
    if (k.esAH) delete todo.capacitador;
    $('ver-cuerpo').replaceChildren(crear('div', {}, ...(k.esAH ? partesAH(k) : []), ...(i ? PARTES : []).map(([titulo, campos]) => {
      const van = campos.filter(c => todo[c]), parte = crear('section', { className: van.length > 8 ? 'larga' : '' }, crear('h3', { textContent: k.esAH && titulo === 'El salón' ? 'El salón, según la inspección' : titulo }));
      if (campos.length === 1) parte.append(van.length ? crear('ul', {}, ...todo[campos[0]].split('\n').map(t => crear('li', { textContent: t }))) : crear('p', { textContent: 'Ninguno.' }));
      else parte.append(van.length ? crear('dl', {}, ...van.map(c => crear('div', {}, crear('dt', { textContent: ROTULO[c] }), crear('dd', { textContent: todo[c] })))) : crear('p', { textContent: 'Sin datos.' }));
      return parte;
    })));
    $('ver-quitar').hidden = lista.length < (k.esAH ? 1 : 2);
    $('ver-ficha').hidden = !k.esAH;
    $('ver-editar').hidden = !i;
    $('ver-editar').textContent = k.esAH ? 'Editar la inspección' : 'Editar datos';
    decir('');
  }
  $('ver-editar').onclick = () => { const k = salon(), i = esta(KH.inspecciones(k.datos)); alEditar(k, i, nueva => { clave = nueva; }); };
  $('ver-ficha').onclick = () => alEditarFicha();
  $('ver-quitar').onclick = () => {
    const k = salon(), i = esta(KH.inspecciones(k.datos)), pregunta = `¿Quitar la inspección ${i.datos.fecha ? 'del ' + i.datos.fecha : 'sin fecha'}? ${k.esAH ? 'La ficha del AH no cambia.' : 'Las otras quedan.'} Tocá otra vez «Quitar esta inspección» para confirmarlo.`;
    if ($('ver-aviso').textContent !== pregunta) return decir(pregunta);
    clave = null;
    if (!alQuitar(k, i)) decir('No se pudo quitar. Liberá espacio en este equipo y probá de nuevo.');
  };
  $('ver-cerrar').onclick = $('ver-listo').onclick = () => $('ver').close();
  return { abrir, repintar: () => { if ($('ver').open) pintar(); } };
})();
