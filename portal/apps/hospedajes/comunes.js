// Lo que comparten Hospedajes y el Mapa de Cuba para ubicar cada vivienda y encontrar su presentación.
const Hospedaje = {
  provincias: ['Pinar del Río', 'Artemisa', 'La Habana', 'Mayabeque', 'Matanzas', 'Cienfuegos', 'Villa Clara', 'Sancti Spíritus', 'Ciego de Ávila',
    'Camagüey', 'Las Tunas', 'Granma', 'Holguín', 'Santiago de Cuba', 'Guantánamo', 'Isla de la Juventud'],
  llano: t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(),
  // Dónde están sus dos imágenes. «S/N0001» no puede ir tal cual en una dirección.
  rutas: numero => [1, 2].map(n => encodeURIComponent(numero).replace(/%/g, '_') + '/' + n),
  // «22.14, -80.43» → [22.14, -80.43]. null si no son dos números con punto, o si no caen en Cuba.
  coordenadas(texto) {
    const m = String(texto ?? '').match(/^\s*(-?\d+\.\d+)\s*[,;\s]\s*(-?\d+\.\d+)\s*$/), [lat, lng] = m ? [+m[1], +m[2]] : [];
    return lat > 19.5 && lat < 23.6 && lng > -85.2 && lng < -74 ? [lat, lng] : null;
  }
};
