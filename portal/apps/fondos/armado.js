// Lo que se hace sobre la misma foto: aplicar giros y recortes sin perder lo hecho, y ponerle un fondo nuevo.
// Trabaja sobre las variables de fondos.js.
const Armado = (() => {
  const tela = $('tela');
  let previos = [], molde = null; // molde: la forma del recorte, para que el fondo nuevo no se salga de ella
  let fondo = '', imagen = null;  // fondo: '' transparente, 'imagen' o un color

  const lienzo = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

  /* ---------- Fondo nuevo ---------- */
  function pintarFondo(c, x, y, w, h) {
    if (fondo === 'imagen') {
      const s = Math.max(w / imagen.width, h / imagen.height), iw = w / s, ih = h / s;
      c.imageSmoothingQuality = 'high';
      c.drawImage(imagen, (imagen.width - iw) / 2, (imagen.height - ih) / 2, iw, ih, x, y, w, h);
    } else if (fondo) { c.fillStyle = fondo; c.fillRect(x, y, w, h); }
  }
  function conFondo(cv, forma) {
    if (!fondo) return cv;
    const s = lienzo(cv.width, cv.height), c = s.getContext('2d');
    pintarFondo(c, 0, 0, s.width, s.height);
    if (forma) { c.globalCompositeOperation = 'destination-in'; c.drawImage(forma, 0, 0, s.width, s.height); c.globalCompositeOperation = 'source-over'; }
    c.drawImage(cv, 0, 0);
    return s;
  }
  const componer = () => conFondo(view, molde);

  function verTela() {
    tela.hidden = S.tab !== 'poner' || !fondo;
    if (tela.hidden) return;
    // Para la vista alcanza con un tamaño chico.
    const e = Math.min(1, 1400 / Math.max(src.w, src.h));
    tela.width = Math.max(1, Math.round(src.w * e)); tela.height = Math.max(1, Math.round(src.h * e));
    const c = tela.getContext('2d');
    pintarFondo(c, 0, 0, tela.width, tela.height);
    if (molde) { c.globalCompositeOperation = 'destination-in'; c.drawImage(molde, 0, 0, tela.width, tela.height); }
    ubicarTela();
  }
  function ubicarTela() {
    if (!tela.hidden) tela.style.cssText = `left:${view.offsetLeft}px;top:${view.offsetTop}px;width:${view.offsetWidth}px;height:${view.offsetHeight}px`;
  }
  function elegirFondo(f) { fondo = f; refrescar(); $('ponermsg').textContent = f ? 'Listo. Sale así en la descarga.' : 'Sin fondo: queda transparente.'; }

  /* ---------- Giro y recorte sobre la misma foto ---------- */
  function girada(img, w, h, k, borde) {
    const s = lienzo(w, h);
    paintCrop(s.getContext('2d'), img, { x: 0, y: 0, w, h }, k, borde);
    return s;
  }
  // La máscara se gira igual que la foto, pasándola por un dibujo blanco con esa transparencia.
  function girarMascara(m, w, h, k) {
    const im = new ImageData(src.w, src.h), d = im.data;
    for (let i = 0; i < m.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = m[i]; }
    const a = lienzo(src.w, src.h); a.getContext('2d').putImageData(im, 0, 0);
    const r = girada(a, w, h, k, '#fff').getContext('2d').getImageData(0, 0, w, h).data, sale = new Uint8ClampedArray(w * h);
    for (let i = 0; i < sale.length; i++) sale[i] = r[i * 4 + 3];
    return sale;
  }
  function usarFoto(cv) {
    srcCv = cv;
    src = { w: cv.width, h: cv.height, d: cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height).data };
  }
  function mostrar() {
    clearTimeout(timer);
    out = S.tipo === 'color' ? processImage(src, autoBg, extra) : S.tipo === 'foto' && maskOf === srcCv ? applyMask(src, mask) : new ImageData(new Uint8ClampedArray(src.d), src.w, src.h);
    sinRecorte(); syncCrop(); renderChips(); show();
    msg.textContent = src.w + ' × ' + src.h + ' px';
    if (S.tipo === 'foto') runPhoto();
    Retoque.refrescar(); refrescar();
  }
  // Deja la foto como se ve en el marco. Devuelve false si no había nada para aplicar.
  function aplicar() {
    const info = S.tab === 'crop' && C.toco && drawCrop();
    if (!info) return false;
    const { ow: w, oh: h } = info, k = w / info.f.w, vale = maskOf === srcCv;
    const antes = { srcCv, src, mask: vale ? mask : null, auto: vale ? auto : null, autoBg, extra, molde, pasos: Retoque.pasos() };
    const cv = girada(srcCv, w, h, k, C.bc);
    const m = antes.mask && girarMascara(antes.mask, w, h, k), a = antes.auto && girarMascara(antes.auto, w, h, k);
    if (molde) molde = girada(molde, w, h, k, '#fff');
    else if (C.shape !== 'rect') {
      molde = lienzo(w, h); const c = molde.getContext('2d');
      shapePath(c, 0, 0, w, h, C.shape, amtOf(C.shape)); c.fill();
    }
    previos.push(antes);
    // Cada foto guardada ocupa memoria: siempre queda la última, y hasta tres si son chicas.
    while (previos.length > 3 || previos.length > 1 && previos.reduce((s, p) => s + p.src.w * p.src.h, 0) > 16e6) previos.shift();
    usarFoto(cv); extra = [...extra]; mask = m; auto = a; maskOf = m ? cv : null;
    if (m) Retoque.empezar();
    mostrar();
    avisar('Aplicado. Podés seguir con la misma foto. Si no era lo que querías, deshacelo.');
    return true;
  }
  function volver() {
    const p = previos.pop();
    if (!p) return;
    srcCv = p.srcCv; src = p.src; mask = p.mask; auto = p.auto; maskOf = p.mask ? p.srcCv : null;
    autoBg = p.autoBg; extra = p.extra; molde = p.molde;
    Retoque.empezar(); Retoque.reponer(p.pasos);
    mostrar(); avisar('Volviste a la foto de antes del recorte.');
  }
  function avisar(t) { $('giromsg').textContent = t; Retoque.decir(t); }

  function refrescar() {
    $('giro').hidden = S.tab !== 'crop'; $('poner').hidden = S.tab !== 'poner';
    $('volver').disabled = !previos.length;
    document.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === fondo));
    $('conimagen').setAttribute('aria-pressed', fondo === 'imagen');
    if (src) verTela();
  }
  // Con cada imagen nueva. El fondo elegido se conserva, por si hay que hacer varias iguales.
  function empezar() { previos = []; molde = null; $('giromsg').textContent = ''; }

  $('aplicar').onclick = aplicar; $('volver').onclick = volver;
  document.querySelectorAll('[data-f]').forEach(b => { b.onclick = () => elegirFondo(b.dataset.f); });
  $('otro').oninput = e => elegirFondo(e.target.value);
  $('conimagen').onclick = () => $('fondoarch').click();
  $('fondoarch').onchange = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const b = await createImageBitmap(f), s = Math.min(1, 4000 / Math.max(b.width, b.height));
      imagen = lienzo(Math.round(b.width * s), Math.round(b.height * s));
      imagen.getContext('2d').drawImage(b, 0, 0, imagen.width, imagen.height); b.close();
      elegirFondo('imagen');
    } catch (err) { $('ponermsg').textContent = 'No se pudo abrir esa imagen.'; }
  };
  new ResizeObserver(ubicarTela).observe(stage);

  return { aplicar, volver, puedeVolver: () => previos.length > 0, componer, conFondo, pintarFondo, hayFondo: () => !!fondo, refrescar, empezar };
})();
