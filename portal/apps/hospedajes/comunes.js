// Lo que comparten Hospedajes, el Mapa de Cuba y Notas para ubicar cada lugar y encontrar su presentación.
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
  },
  // En qué provincia cae un punto, según los límites del mapa. En la costa puede quedar apenas afuera.
  // zonas: iso → { nombre, poligonos }.
  provinciaEn([lat, lng], zonas) {
    const adentro = anillo => anillo.reduce((si, [x, y], i) => {
      const [x2, y2] = anillo.at(i - 1);
      return (y > lat) !== (y2 > lat) && lng < (x2 - x) * (lat - y) / (y2 - y) + x ? !si : si;
    }, false);
    return [...zonas].find(([, z]) => z.poligonos.some(([borde, ...huecos]) => adentro(borde) && !huecos.some(adentro)))?.[0];
  },
  // La de un Salón del Reino: por sus coordenadas y, si no alcanza, la última que nombre su dirección.
  provinciaDe(d, zonas) {
    const punto = Hospedaje.coordenadas(d.coordenadas), direccion = Hospedaje.llano(d.direccion);
    return (punto && Hospedaje.provinciaEn(punto, zonas)) || [...zonas].map(([iso, z]) => ({ iso, donde: direccion.lastIndexOf(Hospedaje.llano(z.nombre)) })).filter(o => o.donde >= 0).sort((a, b) => b.donde - a.donde)[0]?.iso;
  }
};
