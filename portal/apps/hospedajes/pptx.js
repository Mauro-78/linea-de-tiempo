// Escribe y lee los PPT. Si cambia el formato de lo guardado, los PPT ya hechos se tienen que seguir abriendo.
const NS_P = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const LATIN = '<a:latin typeface="Consolas" panose="020B0609020204030204" pitchFamily="49" charset="0"/>';
const ICON_FILES = { pin: 'ic_pin.png', people: 'ic_people.png', cap: 'ic_cap.png', list: 'ic_list.png' };
const TAG = 'HOSPEDAJE';

function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); }
const E = n => Math.round(n);

function runXml(r, sz) {
  return `<a:r><a:rPr lang="es-ES" sz="${sz}" b="${r.b ? 1 : 0}" i="0" u="none" dirty="0"><a:solidFill><a:srgbClr val="${r.c}"/></a:solidFill>${LATIN}</a:rPr><a:t>${esc(r.t)}</a:t></a:r>`;
}
function textXml(el, id) {
  const paras = el.paras.map(p => {
    const ln = el.lnSpc ? `<a:lnSpc><a:spcPts val="${el.lnSpc}"/></a:lnSpc>` : '';
    return `<a:p><a:pPr algn="${p.algn || el.algn || 'l'}">${ln}</a:pPr>${p.runs.map(r => runXml(r, el.sz)).join('')}</a:p>`;
  }).join('');
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="TextBox ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${E(el.x)}" y="${E(el.y)}"/><a:ext cx="${E(el.w)}" cy="${E(el.h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="${el.wrap}" lIns="${el.lIns || 0}" tIns="0" rIns="0" bIns="0" anchor="t"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`;
}
function cardXml(el, id) {
  const ln = el.line ? `<a:ln w="9525"><a:solidFill><a:srgbClr val="${el.line}"/></a:solidFill></a:ln>` : '<a:ln><a:noFill/></a:ln>';
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Rounded Rectangle ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${E(el.x)}" y="${E(el.y)}"/><a:ext cx="${E(el.w)}" cy="${E(el.h)}"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${el.adj}"/></a:avLst></a:prstGeom><a:solidFill><a:srgbClr val="${el.fill}"/></a:solidFill>${ln}<a:effectLst/></p:spPr><p:style><a:lnRef idx="1"><a:schemeClr val="accent1"/></a:lnRef><a:fillRef idx="3"><a:schemeClr val="accent1"/></a:fillRef><a:effectRef idx="2"><a:schemeClr val="accent1"/></a:effectRef><a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></p:style><p:txBody><a:bodyPr rtlCol="0" anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:endParaRPr/></a:p></p:txBody></p:sp>`;
}
function picXml(el, id, rid, descr) {
  let src = '';
  if (el.crop) {
    const f = v => Math.round(v * 100000);
    src = `<a:srcRect l="${f(el.crop.l)}" t="${f(el.crop.t)}" r="${f(el.crop.r)}" b="${f(el.crop.b)}"/>`;
  }
  const geom = el.adj ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${el.adj}"/></a:avLst></a:prstGeom>` : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
  return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id}" descr="${esc(descr)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/>${src}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${E(el.x)}" y="${E(el.y)}"/><a:ext cx="${E(el.w)}" cy="${E(el.h)}"/></a:xfrm>${geom}</p:spPr></p:pic>`;
}
function tableXml(el, id) {
  const cell = (t, sz, b, color) => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="l"/>${runXml({ t, b, c: color }, sz)}</a:p></a:txBody><a:tcPr marL="63500" marR="63500" marT="25400" marB="25400" anchor="ctr"><a:lnL><a:noFill/></a:lnL><a:lnR><a:noFill/></a:lnR><a:lnT><a:noFill/></a:lnT><a:lnB><a:noFill/></a:lnB><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:tcPr></a:tc>`;
  const totalH = el.rows.reduce((a, r) => a + r.h, 0);
  const rows = el.rows.map(r => `<a:tr h="${r.h}">${cell(r.l, 1350, false, '64748B')}${cell(r.v, r.sz, true, '1E293B')}</a:tr>`).join('');
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${el.x}" y="${el.y}"/><a:ext cx="${el.colW[0] + el.colW[1]}" cy="${totalH}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr/><a:tblGrid><a:gridCol w="${el.colW[0]}"/><a:gridCol w="${el.colW[1]}"/></a:tblGrid>${rows}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

function dataUrlToBytes(u) {
  const b = atob(u.split(',')[1]); const a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  return a;
}

// Arma el PPT de la provincia sobre plantilla.pptx. state = { provincia, viviendas: [...] }
async function buildPptx(state, plantilla) {
  const zip = await JSZip.loadAsync(plantilla);
  let ct = await zip.file('[Content_Types].xml').async('string');
  let presRels = await zip.file('ppt/_rels/presentation.xml.rels').async('string');
  let pres = await zip.file('ppt/presentation.xml').async('string');
  const sldIds = []; const ctAdd = [];
  const mediaByPhoto = new Map(); let mediaN = 0;
  let slideN = 0;

  for (let vi = 0; vi < state.viviendas.length; vi++) {
    const v = state.viviendas[vi];
    for (const layout of [layoutSlide1, layoutSlide2]) {
      slideN++;
      const els = layout(v);
      const rels = ['<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout7.xml"/>'];
      let rn = 1, id = 1; const relFor = {};
      const relTo = target => {
        if (relFor[target]) return relFor[target];
        const rid = 'rId' + (++rn); relFor[target] = rid;
        rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${target}"/>`);
        return rid;
      };
      const body = [];
      for (const el of els) {
        id++;
        if (el.k === 'card') body.push(cardXml(el, id));
        else if (el.k === 'text') body.push(textXml(el, id));
        else if (el.k === 'table') body.push(tableXml(el, id));
        else if (el.k === 'icon') body.push(picXml({ ...el, adj: 0 }, id, relTo(ICON_FILES[el.icon]), ''));
        else if (el.k === 'pic') {
          let name = mediaByPhoto.get(el.photo.id);
          if (!name) { name = `hosp_${++mediaN}.jpeg`; mediaByPhoto.set(el.photo.id, name); zip.file('ppt/media/' + name, dataUrlToBytes(el.photo.dataUrl)); }
          const sec = el.section === 'extamb' ? (el.idx < v.photos.ext.length ? 'ext' : 'amb') : el.section;
          const idx = el.section === 'extamb' && sec === 'amb' ? el.idx - v.photos.ext.length : el.idx;
          body.push(picXml(el, id, relTo(name), `${TAG}|${v.whq}|${sec}|${idx}|${el.photo.name}`));
        } else if (el.k === 'slot' && !el.overlay) {
          body.push(textXml(T(el.x, el.y + el.h / 2 - 120000, el.w, 240000, [{ runs: [R(el.label + ' (sin fotos)', false, C.empty)], algn: 'ctr' }], 1000, { algn: 'ctr' }), id));
        }
      }
      const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sld ${NS_P}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${C.bg}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${body.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
      zip.file(`ppt/slides/slide${slideN}.xml`, xml);
      zip.file(`ppt/slides/_rels/slide${slideN}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`);
      const prid = 'rId' + (1000 + slideN);
      presRels = presRels.replace('</Relationships>', `<Relationship Id="${prid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${slideN}.xml"/></Relationships>`);
      sldIds.push(`<p:sldId id="${255 + slideN}" r:id="${prid}"/>`);
      ctAdd.push(`<Override PartName="/ppt/slides/slide${slideN}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);
    }
  }

  // los datos van guardados adentro del PPT, para poder reabrirlo y seguir
  const saved = {
    app: 'armador-hospedajes', version: 1, provincia: state.provincia,
    viviendas: state.viviendas.map(v => { const c = { ...v }; delete c.photos; c._auto = v._auto; c.fits = {}; for (const k in v.photos) c.fits[k] = v.photos[k].map(ph => ph.fit || null); return c; })
  };
  const json = JSON.stringify(saved);
  zip.file('customXml/item1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<hospedajes xmlns="urn:armador-hospedajes">${esc(json)}</hospedajes>`);
  zip.file('customXml/itemProps1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<ds:datastoreItem ds:itemID="{6B1E4A57-3C2D-4C1A-9E57-0A1B2C3D4E5F}" xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml"><ds:schemaRefs><ds:schemaRef ds:uri="urn:armador-hospedajes"/></ds:schemaRefs></ds:datastoreItem>`);
  zip.file('customXml/_rels/item1.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXmlProps" Target="itemProps1.xml"/></Relationships>`);
  presRels = presRels.replace('</Relationships>', `<Relationship Id="rId999" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXml" Target="../customXml/item1.xml"/></Relationships>`);
  ctAdd.push('<Override PartName="/customXml/itemProps1.xml" ContentType="application/vnd.openxmlformats-officedocument.customXmlProperties+xml"/>');

  ct = ct.replace('</Types>', ctAdd.join('') + '</Types>');
  pres = pres.replace('<p:sldIdLst></p:sldIdLst>', `<p:sldIdLst>${sldIds.join('')}</p:sldIdLst>`);
  zip.file('[Content_Types].xml', ct);
  zip.file('ppt/_rels/presentation.xml.rels', presRels);
  zip.file('ppt/presentation.xml', pres);
  let core = await zip.file('docProps/core.xml').async('string');
  core = core.replace(/<dc:title>.*?<\/dc:title>/, '').replace('</cp:coreProperties>', `<dc:title>${esc('Hospedajes - ' + (state.provincia || ''))}</dc:title></cp:coreProperties>`);
  zip.file('docProps/core.xml', core);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', compression: 'DEFLATE' });
}

// Lee un PPT hecho con esta app: los datos guardados y las fotos (se reconocen por su texto alternativo)
async function readPptx(file) {
  const zip = await JSZip.loadAsync(file);
  let saved = null;
  for (const name of Object.keys(zip.files).filter(n => /^customXml\/item\d+\.xml$/.test(n))) {
    const x = await zip.file(name).async('string');
    const m = x.match(/<hospedajes[^>]*>([\s\S]*?)<\/hospedajes>/);
    if (m) { const d = new DOMParser().parseFromString('<x>' + m[1] + '</x>', 'text/xml'); saved = JSON.parse(d.documentElement.textContent); break; }
  }
  if (!saved) throw new Error('Este PPT no fue creado con esta herramienta (no tiene los datos guardados).');
  const photos = {}; // whq -> sec -> [{idx, name, path}]
  const slideNames = Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n));
  for (const sn of slideNames) {
    const xml = await zip.file(sn).async('string');
    const relsName = sn.replace('slides/', 'slides/_rels/') + '.rels';
    const rels = zip.file(relsName) ? await zip.file(relsName).async('string') : '';
    const relMap = {};
    rels.replace(/<Relationship [^>]*>/g, r => { const id = (r.match(/Id="([^"]+)"/) || [])[1]; const t = (r.match(/Target="([^"]+)"/) || [])[1]; if (id && t) relMap[id] = t; return r; });
    const re = /<p:pic>[\s\S]*?<\/p:pic>/g; let m;
    while ((m = re.exec(xml))) {
      const pic = m[0];
      const d = (pic.match(/descr="([^"]*)"/) || [])[1];
      if (!d) continue;
      const descr = new DOMParser().parseFromString(`<x a="${d}"/>`, 'text/xml').documentElement.getAttribute('a');
      if (!descr.startsWith(TAG + '|')) continue;
      const [, whq, sec, idx, ...nm] = descr.split('|');
      const rid = (pic.match(/r:embed="([^"]+)"/) || [])[1];
      const target = relMap[rid]; if (!target) continue;
      const path = 'ppt/' + target.replace(/^\.\.\//, '');
      ((photos[whq] = photos[whq] || {})[sec] = photos[whq][sec] || []).push({ idx: +idx, name: nm.join('|'), path });
    }
  }
  for (const v of saved.viviendas) {
    v.photos = { sat: [], plano: [], ext: [], amb: [], eq: [] };
    const ph = photos[v.whq] || {};
    for (const sec of Object.keys(v.photos)) {
      const list = (ph[sec] || []).sort((a, b) => a.idx - b.idx);
      const seen = new Set();
      for (const p of list) {
        if (seen.has(p.idx)) continue; seen.add(p.idx);
        const f = zip.file(p.path); if (!f) continue;
        const b64 = await f.async('base64');
        const mime = /\.png$/i.test(p.path) ? 'image/png' : 'image/jpeg';
        const dataUrl = `data:${mime};base64,${b64}`;
        const dim = await imageSize(dataUrl);
        const fit = v.fits && v.fits[sec] && v.fits[sec][p.idx];
        v.photos[sec].push({ id: uid(), name: p.name, dataUrl, w: dim.w, h: dim.h, ...(fit ? { fit } : {}) });
      }
    }
  }
  return saved;
}
