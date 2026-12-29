// «Ver»: la ficha de un Salón del Reino en toda la pantalla, para leerla sin editarla, con todas sus inspecciones.
const VerKH = (() => {
  const { crear } = Portal;
  const $ = id => document.getElementById(id);
  const SI_NO = KH.CAMPOS.filter(([c]) => /^p\d/.test(c));
  const PARTES = [['El salón', ['whq', 'capacitador', 'direccion', 'provincia', 'coordenadas', 'uso', 'descripcion']],
    ['La inspección', ['fecha', 'evaluado', 'capacidad', 'asistencia', 'congregaciones', 'auditorio', 'estado', 'intensivo']],
    ['Puntos para seguimiento', ['seguimiento']], ['Puntos de seguridad sin marcar', ['seguridad']], ['Respuestas', SI_NO.map(([c]) => c)]];
  const ROTULO = { ...Object.fromEntries(KH.CAMPOS), provincia: 'Provincia' };
  const decir = t => { $('ver-aviso').textContent = t; };
  // salon: función que devuelve el salón como está ahora, { lr, nombre, provincia, datos }, o undefined si se quitó.
  let salon, alEditar, alQuitar, clave;

  function abrir(cual, { editar, quitar }) {
    salon = cual; alEditar = editar; alQuitar = quitar; clave = null;
    pintar();
    $('ver').showModal();
    $('ver-cuerpo').scrollTop = 0;
  }
  const esta = lista => lista.find(i => i.clave === clave) || lista[0];
  function pintar() {
    const k = salon();
    if (!k) return $('ver').close();
    const lista = KH.inspecciones(k.datos), i = esta(lista), ultima = i === lista[0];
    // El nombre y el capacitador son del salón, no de cada inspección.
    const d = ultima ? KH.actual(k.datos) : i.datos, todo = { ...d, capacitador: KH.capacitador(KH.actual(k.datos)), provincia: k.provincia };
    $('ver-titulo').textContent = k.nombre;
    $('ver-inspecciones').hidden = lista.length < 2;
    $('ver-inspecciones').replaceChildren(...lista.map((o, n) => {
      const b = crear('button', { type: 'button', textContent: (o.datos.fecha || 'Sin fecha') + (n ? '' : ' (la última)'), onclick: () => { clave = o.clave; pintar(); $('ver-cuerpo').scrollTop = 0; $('ver-inspecciones').children[n].focus(); } });
      b.setAttribute('aria-pressed', o === i);
      return b;
    }));
    $('ver-cuerpo').replaceChildren(crear('div', {}, ...PARTES.map(([titulo, campos]) => {
      const van = campos.filter(c => todo[c]), parte = crear('section', { className: van.length > 8 ? 'larga' : '' }, crear('h3', { textContent: titulo }));
      if (campos.length === 1) parte.append(van.length ? crear('ul', {}, ...todo[campos[0]].split('\n').map(t => crear('li', { textContent: t }))) : crear('p', { textContent: 'Ninguno.' }));
      else parte.append(van.length ? crear('dl', {}, ...van.map(c => crear('div', {}, crear('dt', { textContent: ROTULO[c] }), crear('dd', { textContent: todo[c] })))) : crear('p', { textContent: 'Sin datos.' }));
      return parte;
    })));
    $('ver-quitar').hidden = lista.length < 2;
    decir('');
  }
  $('ver-editar').onclick = () => { const k = salon(), i = esta(KH.inspecciones(k.datos)); alEditar(k, i, nueva => { clave = nueva; }); };
  $('ver-quitar').onclick = () => {
    const k = salon(), i = esta(KH.inspecciones(k.datos)), pregunta = `¿Quitar la inspección ${i.datos.fecha ? 'del ' + i.datos.fecha : 'sin fecha'}? Las otras quedan. Tocá otra vez «Quitar esta inspección» para confirmarlo.`;
    if ($('ver-aviso').textContent !== pregunta) return decir(pregunta);
    clave = null;
    if (!alQuitar(k, i)) decir('No se pudo quitar. Liberá espacio en este equipo y probá de nuevo.');
  };
  $('ver-cerrar').onclick = $('ver-listo').onclick = () => $('ver').close();
  return { abrir, repintar: () => { if ($('ver').open) pintar(); } };
})();
