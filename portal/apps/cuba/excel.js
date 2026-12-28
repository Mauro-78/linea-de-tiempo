// Arma el Excel de la pestaña «Evaluaciones (LCA)»: las evaluaciones de los Salones de Asambleas, dividido por zona (FR). Se hace en el equipo.
// Devuelve el archivo listo para bajar. La librería pesa casi 1 MB, por eso se carga recién al usarla.
window.excelDeEvaluaciones = async ({ representantes, provincias, puntos }, colorDe, nombreProvincia, fecha) => {
  if (!window.ExcelJS) await new Promise((bien, mal) => {
    const s = Portal.crear('script', { src: Portal.RAIZ + 'librerias/exceljs/exceljs.min.js', onload: bien, onerror: () => { s.remove(); mal(new Error('exceljs')); } });
    document.head.append(s);
  });
  const PETROLEO = 'FF0F5E6B', CLARO = 'FFDCEBED', GRIS = 'FF4C6468';
  const SI = 'Enviada', NO = 'Falta';
  const letra = (o = {}) => ({ name: 'Arial', size: 10, ...o });
  const relleno = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const linea = { bottom: { style: 'thin', color: { argb: 'FFC9D8DA' } } };
  const centro = { horizontal: 'center', vertical: 'middle' }, normal = { vertical: 'middle', wrapText: true };
  const poner = (hoja, donde, valor, { font, alignment = normal, fill, border, numFmt } = {}) => {
    const c = hoja.getCell(donde);
    c.value = valor; c.font = letra(font); c.alignment = alignment;
    if (fill) c.fill = relleno(fill);
    if (border) c.border = border;
    if (numFmt) c.numFmt = numFmt;
  };
  const cabecera = (hoja, titulos, centradas) => {
    titulos.forEach((t, i) => poner(hoja, 'ABCDEF'[i] + 4, t, { font: { bold: true, color: { argb: 'FFFFFFFF' } }, alignment: centradas.includes(i) ? centro : normal, fill: PETROLEO }));
    hoja.getRow(4).height = 22;
  };
  const titulo = { font: { size: 14, bold: true, color: { argb: PETROLEO } }, alignment: { vertical: 'middle' } };
  const chico = { font: { size: 9, color: { argb: GRIS } }, alignment: { vertical: 'middle' } };

  // «CUB0000 Lugar» se separa en código y nombre. Sin código, queda lo que sigue a «(AH)».
  const partes = nombre => {
    const m = nombre.match(/^([A-Z]{3}\d{4})[\s-]+(.+)$/);
    if (m) return [m[1], m[2]];
    const suelto = nombre.replace(/^.*\(AH\)\s*/, '').split(',')[0].trim();
    return ['Sin código', suelto === suelto.toUpperCase() ? suelto.toLowerCase().replace(/(^|\s)\S/g, l => l.toUpperCase()) : suelto];
  };
  const grupos = representantes.map(r => ({ zona: 'FR' + r.orden, nombre: r.nombre, id: r.id }));
  grupos.push({ zona: 'Sin FR', nombre: 'Sin representante', id: null });
  for (const g of grupos) {
    const isos = provincias.filter(p => p.representante_id === g.id).map(p => p.iso);
    g.filas = puntos.filter(p => p.tipo === 'ah' && isos.includes(p.iso)).map(p => {
      const [codigo, nombre] = partes(p.nombre);
      return { codigo, nombre, provincia: nombreProvincia(p.iso), estado: colorDe(p) === 'verde' ? SI : NO };
    }).sort((a, b) => a.estado.localeCompare(b.estado) || a.provincia.localeCompare(b.provincia, 'es') || a.nombre.localeCompare(b.nombre, 'es'));
    g.si = g.filas.filter(f => f.estado === SI).length;
    g.no = g.filas.length - g.si;
  }
  if (!grupos.at(-1).filas.length) grupos.pop();
  const cuando = fecha.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

  const libro = new ExcelJS.Workbook();
  libro.created = fecha;
  const pagina = { paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 1, horizontalCentered: true, margins: { left: .5, right: .5, top: .4, bottom: .4, header: .2, footer: .2 } };
  const resumen = libro.addWorksheet('Resumen', { views: [{ showGridLines: false }], pageSetup: pagina });
  const simples = [
    { estado: SI, hoja: 'Enviaron', titulo: 'AH que ya enviaron la evaluación', color: 'FF14633A', fondo: 'FFCDEBD8' },
    { estado: NO, hoja: 'Faltan', titulo: 'AH que todavía no enviaron la evaluación', color: 'FF9A1B38', fondo: 'FFF8D3DB' }
  ];
  // Dos hojas cortas, solo con el código y el nombre, para leer enseguida en el celular.
  for (const s of simples) {
    const hoja = libro.addWorksheet(s.hoja, { views: [{ showGridLines: false, state: 'frozen', ySplit: 4 }], pageSetup: pagina, properties: { tabColor: { argb: s.color } } });
    s.total = grupos.reduce((t, g) => t + g.filas.filter(f => f.estado === s.estado).length, 0);
    poner(hoja, 'A1', `${s.titulo}: ${s.total}`, { ...titulo, font: { ...titulo.font, color: { argb: s.color } } });
    poner(hoja, 'A2', `Datos del mapa al ${cuando}`, chico);
    cabecera(hoja, ['Código WHQ', 'Salón de Asambleas'], []);
    let q = 5;
    for (const g of grupos) {
      const filas = g.filas.filter(f => f.estado === s.estado);
      if (!filas.length) continue;
      for (const c of 'AB') poner(hoja, c + q, null, { fill: s.fondo });
      poner(hoja, 'A' + q, `${g.zona} · ${g.nombre} (${filas.length})`, { font: { bold: true, color: { argb: s.color } }, alignment: { vertical: 'middle' }, fill: s.fondo });
      hoja.getRow(q++).height = 22;
      for (const f of filas) {
        poner(hoja, 'A' + q, f.codigo, { border: linea });
        poner(hoja, 'B' + q, f.nombre, { border: linea });
        hoja.getRow(q++).height = 18;
      }
    }
    hoja.getColumn(1).width = 14;
    hoja.getColumn(2).width = 42;
  }
  const lista = libro.addWorksheet('Listado', { views: [{ showGridLines: false, state: 'frozen', ySplit: 4 }], pageSetup: pagina });

  poner(lista, 'A1', 'Evaluaciones de los Salones de Asambleas (AH), por zona', titulo);
  poner(lista, 'A2', `Datos del mapa al ${cuando}. Para cambiar un estado, hacelo en el Mapa de Cuba, pestaña Evaluaciones (LCA), y volvé a bajar el Excel.`, chico);
  cabecera(lista, ['FR', 'Código WHQ', 'Salón de Asambleas', 'Provincia', 'Evaluación'], [0, 4]);
  let n = 5;
  for (const g of grupos) {
    for (const c of 'ABCDE') poner(lista, c + n, null, { fill: CLARO });
    poner(lista, 'A' + n, `${g.zona} · ${g.nombre}: ${g.si} ${g.si === 1 ? 'enviada' : 'enviadas'}, ${g.no} ${g.no === 1 ? 'falta' : 'faltan'}`,
      { font: { size: 11, bold: true, color: { argb: PETROLEO } }, alignment: { vertical: 'middle' }, fill: CLARO });
    lista.getRow(n++).height = 24;
    for (const f of g.filas) {
      [g.zona, f.codigo, f.nombre, f.provincia].forEach((v, i) => poner(lista, 'ABCD'[i] + n, v, { alignment: i ? normal : centro, border: linea }));
      const si = f.estado === SI;
      poner(lista, 'E' + n, f.estado, { font: { bold: true, color: { argb: si ? 'FF14633A' : 'FF9A1B38' } }, alignment: centro, fill: si ? 'FFCDEBD8' : 'FFF8D3DB', border: linea });
      lista.getRow(n++).height = 18;
    }
  }
  [9, 14, 42, 22, 14].forEach((w, i) => { lista.getColumn(i + 1).width = w; });

  poner(resumen, 'A1', 'Resumen por zona', titulo);
  poner(resumen, 'A2', `Evaluaciones de los Salones de Asambleas (AH), datos del mapa al ${cuando}`, chico);
  cabecera(resumen, ['FR', 'Representante', 'Enviaron', 'Faltan', 'Total', '% enviado'], [0, 2, 3, 4, 5]);
  const fila = (q, g, formulas, extra) => {
    const total = g.si + g.no;
    poner(resumen, 'A' + q, g.zona, { alignment: centro, ...extra });
    poner(resumen, 'B' + q, g.nombre, extra);
    [formulas[0], formulas[1], `C${q}+D${q}`].forEach((formula, i) =>
      poner(resumen, 'CDE'[i] + q, { formula, result: [g.si, g.no, total][i] }, { alignment: centro, numFmt: '0', ...extra }));
    poner(resumen, 'F' + q, { formula: `IF(E${q}=0,0,C${q}/E${q})`, result: total ? g.si / total : 0 }, { alignment: centro, numFmt: '0%', ...extra });
    resumen.getRow(q).height = 20;
  };
  grupos.forEach((g, i) => fila(5 + i, g, [SI, NO].map(e => `COUNTIFS(Listado!$A$5:$A$${n - 1},$A${5 + i},Listado!$E$5:$E$${n - 1},"${e}")`), { border: linea }));
  const ultima = 4 + grupos.length;
  fila(ultima + 1, { zona: 'Total', nombre: null, si: grupos.reduce((s, g) => s + g.si, 0), no: grupos.reduce((s, g) => s + g.no, 0) },
    [`SUM(C5:C${ultima})`, `SUM(D5:D${ultima})`], { font: { bold: true }, fill: CLARO });
  [9, 28, 12, 12, 12, 13].forEach((w, i) => { resumen.getColumn(i + 1).width = w; });

  // Accesos a las hojas, porque en el celular las pestañas de abajo no se ven enseguida.
  [...simples.map(s => [s.hoja, `Ver los que ${s.estado === SI ? 'enviaron' : 'faltan'} (${s.total})`, s.color]), ['Listado', 'Ver el listado completo', PETROLEO]].forEach(([hoja, text, color], i) => {
    const q = ultima + 3 + i;
    poner(resumen, 'B' + q, { text, hyperlink: `#'${hoja}'!A1` }, { font: { size: 11, bold: true, underline: true, color: { argb: color } }, alignment: { vertical: 'middle' } });
    resumen.getRow(q).height = 26;
  });

  return new Blob([await libro.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
};
