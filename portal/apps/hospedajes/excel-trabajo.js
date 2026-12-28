// Lee un Excel fuera de la página y devuelve las filas de cada hoja, como se ven en el Excel.
importScripts('../../librerias/xlsx/xlsx.full.min.js');
onmessage = e => {
  try {
    const wb = XLSX.read(e.data, { type: 'array' });
    postMessage({ hojas: wb.SheetNames.map(n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' })) });
  } catch (err) { postMessage({ error: err.message }); }
};
