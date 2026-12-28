// Qué va en cada diapositiva y dónde. Lo usan la vista previa y el PPT, así los dos salen iguales.

const SLIDE_W = 12192000, SLIDE_H = 6858000;
const PT = 12700;            // EMU por punto
const CW = 0.60;             // Consolas mide 0,55 em; con 0,60 nada se sale si el equipo usa otra letra parecida
const C = {                  // colores del modelo «Integrado»
  bg: 'F8FAFC', card: 'FFFFFF', cardLine: 'E2E8F0', orange: 'C2410C', ink: '0F172A',
  text: '1E293B', muted: '475569', label: '64748B', green: '15803D', red: 'B91C1C',
  obsFill: 'FFF7ED', obsText: '9A3412', planBg: 'F1F5F9', empty: '94A3B8'
};

// ---- medida del texto (en Consolas todas las letras miden igual) ----
function charsPerLine(widthEmu, szHund) {
  const cw = (szHund / 100) * CW * PT;
  return Math.max(1, Math.floor((widthEmu * 0.97) / cw));
}
// cuántos renglones ocupa un párrafo
function countLines(text, widthEmu, szHund, firstLineReserve = 0) {
  const max = charsPerLine(widthEmu, szHund);
  const words = String(text).split(/\s+/).filter(Boolean);
  if (!words.length) return 1;
  let lines = 1, cur = firstLineReserve;
  for (const w of words) {
    let len = w.length;
    const need = cur === 0 ? len : cur + 1 + len;
    if (need <= max) { cur = need; continue; }
    if (cur === 0) { // palabra más larga que el renglón
      lines += Math.ceil(len / max) - 1; cur = len % max || max; continue;
    }
    lines++; cur = len;
    if (len > max) { lines += Math.ceil(len / max) - 1; cur = len % max || max; }
  }
  return lines;
}
function runsText(runs) { return runs.map(r => r.t).join(''); }
function textWidthEmu(text, szHund) { return String(text).length * (szHund / 100) * CW * PT; }

// el tamaño más grande, entre `start` y `min` (centésimos de punto), que deja el texto en un renglón
function fitOneLine(text, widthEmu, start, min) {
  for (let s = start; s >= min; s -= 25) if (textWidthEmu(text, s) <= widthEmu * 0.97) return s;
  return min;
}

// ---- grilla de fotos: elige las filas y columnas que dan las fotos más grandes ----
function gridCells(n, x, y, w, h, gap, aspect = 4 / 3) {
  if (n <= 0) return [];
  let best = null;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const cw = (w - gap * (cols - 1)) / cols, ch = (h - gap * (rows - 1)) / rows;
    if (cw <= 0 || ch <= 0) continue;
    const fw = Math.min(cw, ch * aspect), fh = fw / aspect;
    // mejor si no quedan muchos lugares vacíos
    const score = fw * fh * n * (1 - 0.15 * ((rows * cols - n) / (rows * cols)));
    if (!best || score > best.score) best = { cols, rows, cw, ch, score };
  }
  const cells = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / best.cols), c = i % best.cols;
    cells.push({ x: Math.round(x + c * (best.cw + gap)), y: Math.round(y + r * (best.ch + gap)), w: Math.round(best.cw), h: Math.round(best.ch) });
  }
  return cells;
}

// Dónde va una foto dentro de su lugar: cover lo llena (recorta) y contain muestra la foto entera.
// photo.fit = { z, ox, oy } es el encuadre elegido: zoom sobre esa escala y corrimiento del centro
// (en fracciones del lugar). Se ve solo lo que queda adentro.
function baseScale(p, c, mode) { const sx = c.w / p.w, sy = c.h / p.h; return mode === 'contain' ? Math.min(sx, sy) : Math.max(sx, sy); }
function placePhoto(p, c, mode) {
  const f = p.fit || { z: 1, ox: 0, oy: 0 };
  const s = baseScale(p, c, mode) * f.z;
  const iw = p.w * s, ih = p.h * s;
  const ix = c.x + c.w / 2 + f.ox * c.w - iw / 2, iy = c.y + c.h / 2 + f.oy * c.h - ih / 2;
  const x0 = Math.max(c.x, ix), y0 = Math.max(c.y, iy), x1 = Math.min(c.x + c.w, ix + iw), y1 = Math.min(c.y + c.h, iy + ih);
  if (x1 <= x0 || y1 <= y0) return { x: c.x, y: c.y, w: 1, h: 1, crop: { l: 0, t: 0, r: 0.999, b: 0.999 } };
  const crop = { l: (x0 - ix) / iw, t: (y0 - iy) / ih, r: (ix + iw - x1) / iw, b: (iy + ih - y1) / ih };
  const tiny = v => v < 0.0005 ? 0 : v;
  for (const k in crop) crop[k] = tiny(crop[k]);
  return { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0), crop };
}

// las fotos en sus lugares, con el encuadre elegido
function photoEls(photos, region, opts) {
  const els = [];
  const { section, gap = 38100, mode = 'cover', adj = 5000, aspect = 4 / 3, bg = null, pad = 0, emptyLabel } = opts;
  if (bg) els.push({ k: 'card', x: region.x, y: region.y, w: region.w, h: region.h, adj: 3000, fill: bg, line: null });
  if (!photos.length) {
    if (!bg) els.push({ k: 'card', x: region.x, y: region.y, w: region.w, h: region.h, adj: 3000, fill: C.planBg, line: null });
    els.push({ k: 'slot', x: region.x, y: region.y, w: region.w, h: region.h, section, label: emptyLabel || 'Sin fotos' });
    return els;
  }
  const inner = { x: region.x + pad, y: region.y + pad, w: region.w - 2 * pad, h: region.h - 2 * pad };
  const cells = gridCells(photos.length, inner.x, inner.y, inner.w, inner.h, gap, aspect);
  photos.forEach((p, i) => {
    const c = cells[i];
    const pl = placePhoto(p, c, mode);
    els.push({ k: 'pic', ...pl, cell: c, mode, photo: p, adj: mode === 'contain' ? 1500 : adj, section, idx: i });
  });
  els.push({ k: 'slot', x: region.x, y: region.y, w: region.w, h: region.h, section, label: '', overlay: true });
  return els;
}

function T(x, y, w, h, paras, sz, extra = {}) {
  return Object.assign({ k: 'text', x, y, w, h, paras, sz, lnSpc: null, wrap: 'square', lIns: 0, algn: 'l' }, extra);
}
const R = (t, b, c) => ({ t: String(t), b: !!b, c });

// renglones «Dato: valor» dentro de un recuadro; achica la letra hasta que entren
function labelStack(items, x, y0, w, maxBottom, sz0, minSz, color, gapRatio = 0.25) {
  items = items.filter(it => it && String(it.v || '').trim() !== '');
  for (let sz = sz0; sz >= minSz; sz -= 25) {
    const ln = Math.round(sz * 1.45);           // interlineado en centésimos de punto (en el modelo, 13,5 -> 19,57)
    const lineEmu = ln / 100 * PT;
    let y = y0; const els = [];
    for (const it of items) {
      const lines = countLines(it.l + ' ' + it.v, w, sz);
      const h = Math.round(lines * lineEmu);
      els.push(T(x, y, w, h, [{ runs: [R(it.l, true, color), R(' ' + it.v, false, color)] }], sz, { lnSpc: ln }));
      y += h + Math.round(lineEmu * gapRatio);
    }
    if (y <= maxBottom || sz - 25 < minSz) return els;
  }
  return [];
}

// ---------- diapositiva 1: FICHA DE PROPIEDAD · REGISTRO MAESTRO ----------
function layoutSlide1(v) {
  const els = [];
  const RIGHT = 11696699, LEFT = 495300;
  const ocup = /desocup/i.test(v.estadoOcup) ? 'DESOCUPADO' : (v.estadoOcup ? v.estadoOcup.toUpperCase() : '');
  const estadoColor = /desocup/i.test(v.estadoOcup) ? C.red : C.green;
  const rightA = 'ESTADO: ' + ocup;
  const rightB = 'Congregación: ' + (v.congregacion || '');
  const rightW = Math.max(textWidthEmu(rightA, 1350), textWidthEmu(rightB, 1350));
  els.push(T(LEFT, 381000, 6000000, 173124, [{ runs: [R('FICHA DE PROPIEDAD · REGISTRO MAESTRO', true, C.orange)] }], 1125, { wrap: 'none' }));
  const title = `WHQ: ${v.whq} — Circuito ${v.circuito}`;
  const titleW = RIGHT - LEFT - rightW - 250000;
  const tsz = fitOneLine(title, titleW, 2850, 1600);
  els.push(T(LEFT, 628650 + Math.round((2850 - tsz) / 100 * PT * 0.5), titleW, 397545, [{ runs: [R(title, true, C.ink)] }], tsz, { wrap: 'none', lnSpc: Math.round(tsz * 1.1) }));
  const rsz = Math.min(fitOneLine(rightA, 4600000, 1350, 1000), fitOneLine(rightB, 4600000, 1350, 1000));
  els.push(T(RIGHT - 4700000, 531465, 4700000, 207749, [{ runs: [R(rightA, true, estadoColor)], algn: 'r' }], rsz, { wrap: 'none', algn: 'r' }));
  els.push(T(RIGHT - 4700000, 798165, 4700000, 207749, [{ runs: [R(rightB, false, C.muted)], algn: 'r' }], rsz, { wrap: 'none', algn: 'r' }));

  // tarjetas
  els.push({ k: 'card', x: 495300, y: 1369665, w: 6858000, h: 1990725, adj: 4784, fill: C.card, line: C.cardLine });
  els.push({ k: 'card', x: 7620000, y: 1369665, w: 4076700, h: 1990725, adj: 4784, fill: C.card, line: C.cardLine });
  els.push({ k: 'card', x: 495300, y: 3531840, w: 5467350, h: 2945159, adj: 3234, fill: C.card, line: C.cardLine });
  els.push({ k: 'card', x: 6229350, y: 3531840, w: 5467350, h: 2945159, adj: 3234, fill: C.card, line: C.cardLine });

  // Ubicación y Coordenadas
  els.push({ k: 'icon', icon: 'pin', x: 733425, y: 1683990, w: 142875, h: 190500 });
  els.push(T(733425, 1655415, 3500000, 230832, [{ runs: [R('Ubicación y Coordenadas', true, C.orange)] }], 1500, { wrap: 'none', lIns: 219075 }));
  const rows = [
    ['Provincia / Zona', [v.provincia, v.zona].filter(Boolean).join(' · ')],
    ['Dirección', v.direccion || ''],
    ['Coordenadas', v.coordenadas || '']
  ];
  const colW = [2042070, 4339679];
  const valW = colW[1] - 127000;
  // achica lo que no entra en un renglón (hasta 11 puntos) y después lo deja seguir abajo
  const tRows = rows.map(([l, val]) => {
    const sz = fitOneLine(val, valW, 1350, 1100);
    const lines = countLines(val, valW, sz);
    return { l, v: val, sz, h: Math.max(352425, Math.round(lines * sz / 100 * PT * 1.2 + 50800)) };
  });
  els.push({ k: 'table', x: 733425, y: 2017365, colW, rows: tRows });

  // Imagen satelital
  els.push(...photoEls(v.photos.sat, { x: 7743825, y: 1493490, w: 3829050, h: 1476375 }, { section: 'sat', adj: 3000, aspect: 3829050 / 1476375, emptyLabel: 'Imagen satelital' }));
  const cap = v.satCaption || 'Imagen Satelital';
  els.push(T(7743825, 3046065, 3829050, 173124, [{ runs: [R(cap, true, C.muted)] }], fitOneLine(cap, 3829050, 1125, 800), { wrap: 'none' }));

  // Ocupación y Asignación
  els.push({ k: 'icon', icon: 'people', x: 733425, y: 4307234, w: 238125, h: 190500 });
  els.push(T(733425, 4278659, 4800000, 230832, [{ runs: [R('Ocupación y Asignación', true, C.ink)] }], 1500, { wrap: 'none', lIns: 314325 }));
  els.push(...labelStack([
    { l: 'Estado:', v: v.estadoOcup }, { l: 'Ocupantes:', v: v.ocupantes }, { l: 'Asignación:', v: v.asignacion }
  ], 733425, 4621559, 5086350, 6380000, 1350, 900, C.text));

  // Capacitadores y Otros Datos
  els.push({ k: 'icon', icon: 'cap', x: 6467475, y: 4307234, w: 238125, h: 190500 });
  els.push(T(6467475, 4278659, 4800000, 230832, [{ runs: [R('Capacitadores y Otros Datos', true, C.ink)] }], 1500, { wrap: 'none', lIns: 314325 }));
  els.push(...labelStack([
    { l: 'Capacitadores:', v: v.capacitadores }, { l: 'Circuito:', v: v.circuito }, { l: 'Congregación / Salón:', v: v.congregacion }
  ], 6467475, 4621559, 5086350, 6380000, 1350, 900, C.text));
  return els;
}

// ---------- diapositiva 2: INFRAESTRUCTURA, PLANOS Y EQUIPAMIENTO ----------
function layoutSlide2(v) {
  const els = [];
  const RIGHT = 11696699, LEFT = 495300;
  const m2 = v.m2 ? v.m2 : '';
  const rightA = [m2, v.ambientes ? v.ambientes + ' Ambientes' : ''].filter(Boolean).join(' · ');
  const rightB = 'Estado General: ' + (v.estadoGeneral || '-') + ' / 4';
  const rightW = Math.max(textWidthEmu(rightA, 1350), textWidthEmu(rightB, 1350));
  els.push(T(LEFT, 381000, 6000000, 173124, [{ runs: [R('INFRAESTRUCTURA, PLANOS Y EQUIPAMIENTO', true, C.orange)] }], 1125, { wrap: 'none' }));
  const title = `WHQ: ${v.whq} — ${[v.provincia, v.zona].filter(Boolean).join(' · ')}`;
  const titleW = RIGHT - LEFT - rightW - 250000;
  const tsz = fitOneLine(title, titleW, 2850, 1600);
  els.push(T(LEFT, 628650 + Math.round((2850 - tsz) / 100 * PT * 0.5), titleW, 397545, [{ runs: [R(title, true, C.ink)] }], tsz, { wrap: 'none', lnSpc: Math.round(tsz * 1.1) }));
  els.push(T(RIGHT - 4700000, 531465, 4700000, 207749, [{ runs: [R(rightA, true, C.ink)], algn: 'r' }], 1350, { wrap: 'none', algn: 'r' }));
  els.push(T(RIGHT - 4700000, 798165, 4700000, 207749, [{ runs: [R(rightB, true, C.orange)], algn: 'r' }], 1350, { wrap: 'none', algn: 'r' }));

  els.push({ k: 'card', x: 495300, y: 1350615, w: 4035474, h: 2952750, adj: 3225, fill: C.card, line: C.cardLine });
  els.push({ k: 'card', x: 4759374, y: 1350615, w: 3354437, h: 2952750, adj: 3225, fill: C.card, line: C.cardLine });
  els.push({ k: 'card', x: 8342411, y: 1350615, w: 3354437, h: 2952750, adj: 3225, fill: C.card, line: C.cardLine });
  els.push({ k: 'card', x: 495300, y: 4474815, w: 6353175, h: 2002184, adj: 4757, fill: C.card, line: C.cardLine });
  els.push({ k: 'card', x: 7077075, y: 4474815, w: 4619625, h: 2002184, adj: 4757, fill: C.card, line: C.cardLine });

  // Edificación y Estado (a la izquierda): los renglones y el recuadro de observaciones
  els.push(T(714375, 1531590, 3600000, 230832, [{ runs: [R('Edificación y Estado', true, C.ink)] }], 1500, { wrap: 'none' }));
  const X = 714375, W = 3597324, TOP = 1874490, BOTTOM = 4303365 - 160000;
  const obs = (v.observaciones || '').trim();
  let done = null;
  for (let sz = 1350; sz >= 850 && !done; sz -= 25) {
    const ln = Math.round(sz * 1.4), lineEmu = ln / 100 * PT, gap = Math.round(lineEmu * 0.12);
    const parts = [];
    const supRuns = [];
    if (v.m2) supRuns.push(R('Superficie:', true, C.text), R(' ' + v.m2 + (v.ambientes ? ' · ' : ''), false, C.text));
    if (v.ambientes) supRuns.push(R('Ambientes:', true, C.text), R(' ' + v.ambientes, false, C.text));
    if (supRuns.length) parts.push(supRuns);
    if (v.estadoGeneral) parts.push([R('Estado (1 al 4):', true, C.text), R(' Nivel ' + v.estadoGeneral, false, C.text)]);
    if ((v.distribucion || '').trim()) parts.push([R('Distribución:', true, C.text), R(' ' + v.distribucion.trim(), false, C.text)]);
    let y = TOP; const tmp = [];
    for (const runs of parts) {
      const h = Math.round(countLines(runsText(runs), W, sz) * lineEmu);
      tmp.push(T(X, y, W, h, [{ runs }], sz, { lnSpc: ln }));
      y += h + gap;
    }
    let obsEls = [];
    if (obs) {
      const osz = Math.round(sz * 1200 / 1350 / 25) * 25, oln = Math.round(osz * 1.35), oLine = oln / 100 * PT;
      const tw = W - 2 * 133350;
      const oh = Math.round(countLines('Observaciones: ' + obs, tw, osz) * oLine);
      const boxH = oh + 2 * 95250;
      const boxY = BOTTOM - boxH;
      if (boxY < y + gap) continue;
      obsEls = [
        { k: 'card', x: X, y: boxY, w: W, h: boxH, adj: 9436, fill: C.obsFill, line: null },
        T(X + 133350, boxY + 95250, tw, oh, [{ runs: [R('Observaciones:', true, C.obsText), R(' ' + obs, false, C.obsText)] }], osz, { lnSpc: oln })
      ];
    } else if (y > BOTTOM) continue;
    done = tmp.concat(obsEls);
  }
  if (done) els.push(...done);

  // Plano
  els.push(...photoEls(v.photos.plano, { x: 4883199, y: 1474440, w: 3106787, h: 2247900 }, { section: 'plano', mode: 'contain', bg: C.planBg, pad: 38100, aspect: 3 / 4, emptyLabel: 'Plano de la vivienda' }));
  const pcap = v.planoCaption || 'Plano de la Vivienda';
  const pcs = countLines(pcap, 3106787, 1125) > 2 ? 900 : 1125;
  els.push(T(4883199, 3798540, 3106787, 346249, [{ runs: [R(pcap, true, C.ink)] }], pcs));

  // Exterior + Ambientes
  const amb = v.photos.ext.concat(v.photos.amb);
  els.push(...photoEls(amb, { x: 8466236, y: 1474440, w: 3106787, h: 2438548 }, { section: 'extamb', emptyLabel: 'Exterior y ambientes' }));
  const acap = v.extCaption || 'Exterior y Ambientes Interiores';
  els.push(T(8466236, 3989040, 3179713, 173124, [{ runs: [R(acap, true, C.ink)] }], fitOneLine(acap, 3179713, 1125, 800), { wrap: 'none' }));

  // Listado de equipos
  const items = (v.equipos || '').split(/\n/).map(s => s.trim()).filter(Boolean);
  els.push({ k: 'icon', icon: 'list', x: 714375, y: 4877841, w: 200025, h: 180975 });
  els.push(T(714375, 4849266, 5900000, 219291, [{ runs: [R(`Listado de Equipos y Muebles (${items.length} ítem${items.length === 1 ? '' : 's'})`, true, C.orange)] }], 1425, { wrap: 'none', lIns: 276225 }));
  if (items.length) {
    const LX = 714375, LY = 5163591, LB = 6400000, step = 2028825, colW = 1950000;
    // si se puede, un tamaño en el que nada ocupe dos renglones; si no, 12,75 puntos
    let startSz = 1275, bestWraps = Infinity;
    for (let s = 1275; s >= 1050; s -= 25) {
      const wraps = items.filter(t => countLines('• ' + t, colW, s) > 1).length;
      if (wraps < bestWraps) { bestWraps = wraps; startSz = s; }
    }
    for (let sz = startSz; sz >= 800; sz -= 25) {
      const ln = Math.round(sz * 1.45), lineEmu = ln / 100 * PT;
      const maxLines = Math.floor((LB - LY) / lineEmu);
      const itemLines = items.map(t => countLines('• ' + t, colW, sz));
      // llena 3 columnas de arriba abajo, lo más parejas posible
      let cols = null;
      const total = itemLines.reduce((a, b) => a + b, 0);
      for (let H = Math.max(1, Math.ceil(total / 3)); H <= maxLines; H++) {
        const cs = [[]]; let used = 0, ok = true;
        items.forEach((t, i) => {
          if (used + itemLines[i] > H) { cs.push([]); used = 0; }
          if (itemLines[i] > H) ok = false;
          cs[cs.length - 1].push(t); used += itemLines[i];
        });
        if (ok && cs.length <= 3) { cols = cs; break; }
      }
      if (!cols && sz - 25 >= 800) continue;
      if (!cols) { const per = Math.ceil(items.length / 3); cols = [items.slice(0, per), items.slice(per, 2 * per), items.slice(2 * per)]; }
      cols.forEach((list, ci) => {
        if (!list.length) return;
        els.push(T(LX + ci * step, LY, colW, LB - LY, list.map(t => ({ runs: [R('• ' + t, false, C.text)] })), sz, { lnSpc: ln }));
      });
      break;
    }
  }

  // Fotos de equipos y muebles
  els.push(...photoEls(v.photos.eq, { x: 7200900, y: 4598640, w: 4371975, h: 1487685 }, { section: 'eq', emptyLabel: 'Fotos de equipos y muebles' }));
  const ecap = v.eqCaption || 'Fotos de Equipos y Muebles';
  els.push(T(7200900, 6162675, 4371975, 173124, [{ runs: [R(ecap, true, C.ink)] }], fitOneLine(ecap, 4371975, 1125, 800), { wrap: 'none' }));
  return els;
}
