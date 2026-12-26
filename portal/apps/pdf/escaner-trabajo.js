// La parte pesada del escáner, aparte para que la pantalla no se trabe: encuentra la hoja en la foto, la endereza y la limpia.
let foto = null; // { d: puntos RGBA, w, h }

onmessage = ({ data: m }) => {
  try {
    if (m.pedido === 'cargar') { foto = { d: new Uint8ClampedArray(m.puntos), w: m.w, h: m.h }; postMessage({ id: m.id, ...buscarHoja(foto) }); }
    else { const r = armar(foto, m.esquinas, m.lado, m.filtro, m.fina); postMessage({ id: m.id, ...r, datos: r.datos.buffer }, [r.datos.buffer]); }
  } catch (e) { postMessage({ id: m.id, error: e.message || 'Algo falló' }); }
};

/* ---------- encontrar la hoja ---------- */
function achicada({ d, w, h }, lado) {
  const k = Math.max(1, Math.max(w, h) / lado), W = Math.max(8, Math.floor(w / k)), H = Math.max(8, Math.floor(h / k)), s = new Float32Array(W * H * 3);
  const paso = Math.max(1, Math.floor(k / 4));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let j = Math.floor(y * k); j < Math.min(h, (y + 1) * k); j += paso) for (let i = Math.floor(x * k); i < Math.min(w, (x + 1) * k); i += paso) { const p = (j * w + i) * 4; r += d[p]; g += d[p + 1]; b += d[p + 2]; n++; }
    const q = (y * W + x) * 3; s[q] = r / n; s[q + 1] = g / n; s[q + 2] = b / n;
  }
  return { s, W, H, k };
}
function suavizar(s, W, H) {
  const t = new Float32Array(s.length);
  for (const [de, a, dx, dy] of [[s, t, 1, 0], [t, s, 0, 1]]) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
    let v = 0;
    for (let i = -2; i <= 2; i++) v += [6, 4, 1][Math.abs(i)] * de[(Math.min(H - 1, Math.max(0, y + i * dy)) * W + Math.min(W - 1, Math.max(0, x + i * dx))) * 3 + c];
    a[(y * W + x) * 3 + c] = v / 16;
  }
}
// Busca los cuatro lados derechos que mejor siguen un borde y encierran la zona más clara y más grande.
function buscarHoja(f) {
  const { s, W, H, k } = achicada(f, 400), n = W * H;
  suavizar(s, W, H);
  const fuerza = new Float32Array(n), gx = new Float32Array(n), gy = new Float32Array(n), luz = i => s[i * 3] * 0.3 + s[i * 3 + 1] * 0.59 + s[i * 3 + 2] * 0.11;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    for (let c = 0; c < 3; c++) {
      const v = (dx, dy) => s[((y + dy) * W + x + dx) * 3 + c];
      const a = v(1, -1) + 2 * v(1, 0) + v(1, 1) - v(-1, -1) - 2 * v(-1, 0) - v(-1, 1), b = v(-1, 1) + 2 * v(0, 1) + v(1, 1) - v(-1, -1) - 2 * v(0, -1) - v(1, -1), m = Math.hypot(a, b);
      if (m > fuerza[i]) { fuerza[i] = m; gx[i] = a; gy[i] = b; }
    }
  }
  const orden = Float32Array.from(fuerza).sort(), corte = Math.max(16, orden[Math.floor(n * 0.86)]);
  // Votan solo las crestas de cada borde.
  const largo = Math.ceil(Math.hypot(W, H)), votos = new Float32Array(180 * (2 * largo + 1)), COS = [], SEN = [];
  for (let a = 0; a < 180; a++) { COS.push(Math.cos(a * Math.PI / 180)); SEN.push(Math.sin(a * Math.PI / 180)); }
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const i = y * W + x, m = fuerza[i]; if (m < corte) continue;
    const ux = Math.round(gx[i] / m), uy = Math.round(gy[i] / m);
    if (fuerza[i + ux + uy * W] > m || fuerza[i - ux - uy * W] > m) continue;
    const a0 = Math.round(Math.atan2(gy[i], gx[i]) * 180 / Math.PI), peso = Math.min(m, corte * 3) / corte;
    for (let da = -4; da <= 4; da++) { const a = (a0 + da + 360) % 180; votos[a * (2 * largo + 1) + Math.round(x * COS[a] + y * SEN[a]) + largo] += peso; }
  }
  const rectas = [], ancho = 2 * largo + 1;
  while (rectas.length < 18) {
    let mejor = 0, donde = -1; for (let i = 0; i < votos.length; i++) if (votos[i] > mejor) { mejor = votos[i]; donde = i; }
    if (mejor < Math.min(W, H) * 0.12) break;
    const a = Math.floor(donde / ancho), r = donde % ancho - largo; rectas.push({ a, r });
    for (let da = -7; da <= 7; da++) { let b = a + da, q = r; if (b < 0) { b += 180; q = -r; } else if (b >= 180) { b -= 180; q = -r; } for (let dr = -8; dr <= 8; dr++) { const j = q + dr + largo; if (j >= 0 && j < ancho) votos[b * ancho + j] = 0; } }
  }
  // La hoja puede seguir hasta el borde de la foto.
  rectas.push({ a: 0, r: 1, orilla: true }, { a: 0, r: W - 2, orilla: true }, { a: 90, r: 1, orilla: true }, { a: 90, r: H - 2, orilla: true });
  const giro = (a, b) => { const d = Math.abs(a - b) % 180; return Math.min(d, 180 - d); };
  const cruce = (p, q) => { const d = COS[p.a] * SEN[q.a] - SEN[p.a] * COS[q.a]; return [(p.r * SEN[q.a] - q.r * SEN[p.a]) / d, (COS[p.a] * q.r - COS[q.a] * p.r) / d]; };
  const memoria = new Map();
  // Cuánto del lado tiene un borde debajo, y cuánto es más claro del lado de adentro.
  function lado(p, q, recta, cx, cy) {
    const clave = [p[0] | 0, p[1] | 0, q[0] | 0, q[1] | 0].join(); if (memoria.has(clave)) return memoria.get(clave);
    const nx = COS[recta.a], ny = SEN[recta.a], adentro = Math.sign((cx - p[0]) * nx + (cy - p[1]) * ny) || 1, N = 48; let hay = 0, claro = 0;
    for (let t = 0; t < N; t++) {
      const x = p[0] + (q[0] - p[0]) * (t + 0.5) / N, y = p[1] + (q[1] - p[1]) * (t + 0.5) / N; let v = 0;
      for (let d = -2; d <= 2; d++) { const X = Math.round(x + nx * d), Y = Math.round(y + ny * d); if (X < 1 || Y < 1 || X >= W - 1 || Y >= H - 1) continue; const i = Y * W + X; if (fuerza[i] >= corte * 0.7 && Math.abs(gx[i] * nx + gy[i] * ny) > fuerza[i] * 0.85) v = 1; }
      hay += v;
      const en = d => { const X = Math.round(x + nx * d * adentro), Y = Math.round(y + ny * d * adentro); return X < 0 || Y < 0 || X >= W || Y >= H ? null : luz(Y * W + X); }, a = en(5), b = en(-5);
      if (a !== null && b !== null && a > b + 4) claro++;
    }
    const r = { hay: recta.orilla ? 0.45 : hay / N, claro: recta.orilla ? 0.3 : claro / N }; memoria.set(clave, r); return r;
  }
  const pares = []; for (let i = 0; i < rectas.length; i++) for (let j = i + 1; j < rectas.length; j++) if (giro(rectas[i].a, rectas[j].a) < 32) pares.push([rectas[i], rectas[j]]);
  let mejor = null;
  for (const [a, b] of pares) for (const [c, d] of pares) {
    if (a === c || giro(a.a, c.a) < 50 || giro(b.a, d.a) < 50 || giro(a.a, d.a) < 50 || giro(b.a, c.a) < 50) continue;
    if ([a, b, c, d].filter(r => r.orilla).length > 2) continue;
    const q = [cruce(a, c), cruce(a, d), cruce(b, d), cruce(b, c)];
    if (q.some(([x, y]) => x < -W * 0.04 || y < -H * 0.04 || x > W * 1.04 || y > H * 1.04)) continue;
    let area = 0, signo = 0, mal = false;
    for (let i = 0; i < 4; i++) { const [x, y] = q[i], [X, Y] = q[(i + 1) % 4], [z, t] = q[(i + 2) % 4], g = Math.sign((X - x) * (t - Y) - (Y - y) * (z - X)); if (signo && g !== signo) mal = true; signo = g; area += x * Y - X * y; }
    area = Math.abs(area) / 2 / n;
    if (mal || area < ([a, b, c, d].some(r => r.orilla) ? 0.4 : 0.12)) continue; // si toca la orilla de la foto, tiene que ser una hoja grande
    const cx = q.reduce((v, p) => v + p[0], 0) / 4, cy = q.reduce((v, p) => v + p[1], 0) / 4;
    const L = [lado(q[0], q[1], a, cx, cy), lado(q[1], q[2], d, cx, cy), lado(q[2], q[3], b, cx, cy), lado(q[3], q[0], c, cx, cy)];
    const medio = L.reduce((v, l) => v + l.hay, 0) / 4, peor = Math.min(...L.map(l => l.hay)), claro = L.reduce((v, l) => v + l.claro, 0) / 4;
    if (peor < 0.4 || medio < 0.58) continue;
    const puntaje = (0.6 * medio + 0.4 * peor + 0.35 * claro) * (0.55 + 0.45 * Math.sqrt(area));
    if (!mejor || puntaje > mejor.puntaje) mejor = { puntaje, q };
  }
  if (!mejor) { const m = 0.04; return { hallada: false, esquinas: [[f.w * m, f.h * m], [f.w * (1 - m), f.h * m], [f.w * (1 - m), f.h * (1 - m)], [f.w * m, f.h * (1 - m)]] }; }
  // Un pelo hacia adentro, para que no asome la mesa.
  const cx = mejor.q.reduce((v, p) => v + p[0], 0) / 4, cy = mejor.q.reduce((v, p) => v + p[1], 0) / 4, dentro = 0.992;
  return { hallada: true, esquinas: enOrden(mejor.q.map(([x, y]) => [Math.max(0, Math.min(f.w, (cx + (x - cx) * dentro + 0.5) * k)), Math.max(0, Math.min(f.h, (cy + (y - cy) * dentro + 0.5) * k))])) };
}
// Arriba a la izquierda, arriba a la derecha, abajo a la derecha, abajo a la izquierda.
function enOrden(q) {
  const cx = q.reduce((v, p) => v + p[0], 0) / 4, cy = q.reduce((v, p) => v + p[1], 0) / 4;
  const l = [...q].sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  let i = 0; l.forEach((p, j) => { if (p[0] + p[1] < l[i][0] + l[i][1]) i = j; });
  return [...l.slice(i), ...l.slice(0, i)];
}

/* ---------- enderezar ---------- */
// La proporción real de la hoja, descontando que la foto se sacó de costado.
function proporcion([a, b, c, d], w, h) {
  const largo = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), simple = (largo(a, b) + largo(d, c)) / (largo(a, d) + largo(b, c));
  const m = p => [p[0] - w / 2, p[1] - h / 2, 1], X = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], P = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const [m1, m2, m3, m4] = [m(a), m(b), m(d), m(c)], k2 = P(X(m1, m4), m3) / P(X(m2, m4), m3), k3 = P(X(m1, m4), m2) / P(X(m3, m4), m2);
  const n2 = m2.map((v, i) => k2 * v - m1[i]), n3 = m3.map((v, i) => k3 * v - m1[i]), f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]), L = Math.max(w, h);
  if (!(f2 > (0.5 * L) ** 2 && f2 < (3 * L) ** 2)) return simple;
  const r = Math.sqrt(((n2[0] ** 2 + n2[1] ** 2) / f2 + n2[2] ** 2) / ((n3[0] ** 2 + n3[1] ** 2) / f2 + n3[2] ** 2));
  return r > simple * 0.6 && r < simple * 1.7 ? r : simple;
}
const HOJAS = [[210, 297], [215.9, 279.4], [215.9, 355.6]]; // A4, carta y oficio
function armar(f, q, lado, filtro, fina) {
  const largo = (p, r) => Math.hypot(p[0] - r[0], p[1] - r[1]);
  let r = proporcion(q, f.w, f.h), mm = null;
  for (const [a, b] of HOJAS) for (const [x, y] of [[a, b], [b, a]]) { const dif = Math.abs(Math.log(r / (x / y))); if (dif < 0.05 && (!mm || dif < mm.dif)) mm = { dif, x, y }; }
  if (mm) r = mm.x / mm.y;
  // Tantos puntos como tiene la foto, sin inventar.
  const an = Math.max(largo(q[0], q[1]), largo(q[3], q[2])), al = Math.max(largo(q[0], q[3]), largo(q[1], q[2]));
  const max = Math.min(lado, Math.max(an, al, an / r, al * r)), W = Math.max(8, Math.round(r >= 1 ? max : max * r)), H = Math.max(8, Math.round(r >= 1 ? max / r : max));
  // De la hoja derecha a la foto.
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, z = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / z, h = (dx1 * sy - sx * dy1) / z, a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
  const s = f.d, w = f.w, o = new Uint8ClampedArray(W * H * 4), veces = !fina && Math.max(an / W, al / H) > 1.6 ? 2 : 1;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
    let R = 0, G = 0, B = 0;
    for (let j = 0; j < veces; j++) for (let l = 0; l < veces; l++) {
      const u = (x + (l + 0.5) / veces) / W, v = (y + (j + 0.5) / veces) / H, t = g * u + h * v + 1;
      let X = (a * u + b * v + x0) / t - 0.5, Y = (d * u + e * v + y0) / t - 0.5;
      X = X < 0 ? 0 : X > w - 1.001 ? w - 1.001 : X; Y = Y < 0 ? 0 : Y > f.h - 1.001 ? f.h - 1.001 : Y;
      const xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi, p = (yi * w + xi) * 4, p2 = p + w * 4, A = (1 - fx) * (1 - fy), C = fx * (1 - fy), D = (1 - fx) * fy, E = fx * fy;
      R += s[p] * A + s[p + 4] * C + s[p2] * D + s[p2 + 4] * E; G += s[p + 1] * A + s[p + 5] * C + s[p2 + 1] * D + s[p2 + 5] * E; B += s[p + 2] * A + s[p + 6] * C + s[p2 + 2] * D + s[p2 + 6] * E;
    }
    const n = veces * veces; o[i] = R / n; o[i + 1] = G / n; o[i + 2] = B / n; o[i + 3] = 255;
  }
  if (filtro !== 'foto') limpiar(o, W, H, filtro);
  const papel = mm ? [mm.x, mm.y] : r >= 1 ? [297, 297 / r] : r > 210 / 297 ? [210, 210 / r] : [297 * r, 297];
  return { datos: o, w: W, h: H, papel };
}

/* ---------- limpiar sombras ----------
   Mira de qué color es el papel en cada zona y lo lleva a blanco. */
function limpiar(o, W, H, filtro) {
  const t = Math.max(8, Math.round(Math.max(W, H) / 70)), C = Math.ceil(W / t), F = Math.ceil(H / t), papel = new Float32Array(C * F * 3), hist = new Uint32Array(256);
  const paso = Math.max(1, t >> 4);
  for (let c = 0; c < 3; c++) for (let j = 0; j < F; j++) for (let i = 0; i < C; i++) {
    hist.fill(0); let n = 0;
    for (let y = j * t; y < Math.min(H, (j + 1) * t); y += paso) for (let x = i * t; x < Math.min(W, (i + 1) * t); x += paso) { hist[o[(y * W + x) * 4 + c]]++; n++; }
    let v = 255, q = n * 0.15; while (v > 0 && (q -= hist[v]) > 0) v--;
    papel[(j * C + i) * 3 + c] = v;
  }
  // Una zona muy oscura al lado del papel es un dibujo o una foto, no una sombra: toma el color de sus vecinas.
  const total = Float32Array.from(papel).sort()[Math.floor(papel.length * 0.8)];
  let a = papel;
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    const b = new Float32Array(a.length);
    for (let j = 0; j < F; j++) for (let i = 0; i < C; i++) for (let c = 0; c < 3; c++) {
      let s = 0, n = 0, m = 0;
      for (let y = Math.max(0, j - 1); y <= Math.min(F - 1, j + 1); y++) for (let x = Math.max(0, i - 1); x <= Math.min(C - 1, i + 1); x++) { const v = a[(y * C + x) * 3 + c]; s += v; n++; if (v > m) m = v; }
      b[(j * C + i) * 3 + c] = vuelta < 2 ? Math.max(m * 0.97, total * 0.4) : s / n;
    }
    a = b;
  }
  const NEGRO = 0.1, BLANCO = 0.9;
  for (let y = 0; y < H; y++) {
    const fy = Math.max(0, Math.min(F - 1.001, (y + 0.5) / t - 0.5)), j = fy | 0, v = fy - j, j2 = Math.min(F - 1, j + 1);
    for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(C - 1.001, (x + 0.5) / t - 0.5)), i = fx | 0, u = fx - i, i2 = Math.min(C - 1, i + 1), p = (y * W + x) * 4; let gris = 0;
      for (let c = 0; c < 3; c++) {
        const P = (a[(j * C + i) * 3 + c] * (1 - u) + a[(j * C + i2) * 3 + c] * u) * (1 - v) + (a[(j2 * C + i) * 3 + c] * (1 - u) + a[(j2 * C + i2) * 3 + c] * u) * v;
        const r = o[p + c] / P; gris += r * [0.3, 0.59, 0.11][c];
        o[p + c] = (r - NEGRO) / (BLANCO - NEGRO) * 255;
      }
      if (filtro === 'grises') o[p] = o[p + 1] = o[p + 2] = (gris - NEGRO) / (BLANCO - NEGRO) * 255;
      else if (filtro === 'bn') o[p] = o[p + 1] = o[p + 2] = gris > 0.74 ? 255 : 0;
    }
  }
}
