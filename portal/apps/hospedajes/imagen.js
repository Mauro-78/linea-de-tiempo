// Dibuja una diapositiva como imagen liviana, con lo mismo que usan la vista previa y el PPT.
// Necesita diapositivas.js y los dibujitos de ICONS.
const IMAGEN = { w: 1600, h: 900, calidad: 0.82 };

async function dibujarDiapositiva(els) {
  const cv = document.createElement('canvas'); cv.width = IMAGEN.w; cv.height = IMAGEN.h;
  const g = cv.getContext('2d'), k = IMAGEN.w / SLIDE_W;
  const letra = (sz, b) => { g.font = `${b ? 700 : 400} ${sz / 100 * PT * k}px Consolas, "Cascadia Mono", monospace`; };
  const recorte = el => { g.beginPath(); g.roundRect(el.x * k, el.y * k, el.w * k, el.h * k, Math.min(el.w, el.h) * (el.adj || 0) / 100000 * k); };
  // Escribe un renglón centrado en el alto que le toca.
  const renglon = (trozos, sz, x, y, alto) => {
    for (const r of trozos) {
      letra(sz, r.b); g.fillStyle = '#' + r.c;
      const m = g.measureText(r.t);
      g.fillText(r.t, x, y + (alto - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent);
      x += m.width;
    }
  };
  const ancho = (trozos, sz) => trozos.reduce((a, r) => { letra(sz, r.b); return a + g.measureText(r.t).width; }, 0);
  function partir(runs, sz, max) {
    const renglones = [[]]; let usado = 0;
    for (const r of runs) for (const t of r.t.split(/(\s+)/).filter(Boolean)) {
      letra(sz, r.b);
      const w = g.measureText(t).width;
      if (usado && usado + w > max + 0.5) {
        renglones.push([]); usado = 0;
        if (/^\s+$/.test(t)) continue;
      }
      let resto = t;
      while (g.measureText(resto).width > max && resto.length > 1) { // una palabra más larga que el renglón se corta
        let n = resto.length - 1;
        while (n > 1 && g.measureText(resto.slice(0, n)).width > max) n--;
        renglones.at(-1).push({ ...r, t: resto.slice(0, n) }); renglones.push([]); resto = resto.slice(n);
      }
      renglones.at(-1).push({ ...r, t: resto }); usado += g.measureText(resto).width;
    }
    return renglones;
  }

  g.fillStyle = '#' + C.bg; g.fillRect(0, 0, cv.width, cv.height);
  g.imageSmoothingQuality = 'high';
  for (const el of els) {
    if (el.k === 'card') {
      recorte(el); g.fillStyle = '#' + el.fill; g.fill();
      if (el.line) { g.strokeStyle = '#' + el.line; g.lineWidth = 9525 * k; g.stroke(); }
    } else if (el.k === 'text') {
      const alto = (el.lnSpc ? el.lnSpc / 100 : el.sz / 100 * 1.2) * PT * k, x = (el.x + el.lIns) * k, w = (el.w - el.lIns) * k;
      let y = el.y * k;
      for (const p of el.paras) for (const linea of el.wrap === 'none' ? [p.runs] : partir(p.runs, el.sz, w)) {
        const sobra = w - ancho(linea, el.sz), lado = p.algn || el.algn;
        renglon(linea, el.sz, x + (lado === 'r' ? sobra : lado === 'ctr' ? sobra / 2 : 0), y, alto);
        y += alto;
      }
    } else if (el.k === 'table') {
      let y = el.y * k;
      const margen = 63500 * k;
      for (const r of el.rows) {
        renglon([R(r.l, false, '64748B')], 1350, el.x * k + margen, y, r.h * k);
        const lineas = partir([R(r.v, true, '1E293B')], r.sz, el.colW[1] * k - 2 * margen), alto = r.sz / 100 * PT * 1.2 * k;
        lineas.forEach((l, i) => renglon(l, r.sz, (el.x + el.colW[0]) * k + margen, y + (r.h * k - alto * lineas.length) / 2 + i * alto, alto));
        y += r.h * k;
      }
    } else if (el.k === 'icon') {
      g.drawImage(await loadImg(ICONS[el.icon]), el.x * k, el.y * k, el.w * k, el.h * k);
    } else if (el.k === 'pic') {
      const img = await loadImg(el.photo.dataUrl), c = el.crop, iw = img.naturalWidth, ih = img.naturalHeight;
      g.save(); recorte(el); g.clip();
      g.drawImage(img, c.l * iw, c.t * ih, (1 - c.l - c.r) * iw, (1 - c.t - c.b) * ih, el.x * k, el.y * k, el.w * k, el.h * k);
      g.restore();
    } else if (el.k === 'slot' && !el.overlay) {
      const t = [R(el.label + ' (sin fotos)', false, C.empty)];
      renglon(t, 1000, (el.x + el.w / 2) * k - ancho(t, 1000) / 2, (el.y + el.h / 2 - 120000) * k, 240000 * k);
    }
  }
  const aBlob = tipo => new Promise(ok => cv.toBlob(ok, tipo, IMAGEN.calidad));
  let b = await aBlob('image/webp');
  if (b?.type !== 'image/webp') b = await aBlob('image/jpeg'); // algún navegador no sabe hacer WebP
  if (!b) throw new Error('No se pudo armar la imagen de la diapositiva');
  return b;
}
