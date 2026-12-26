// Personaje personalizable: un sprite de la ROM con los colores que elijas para cada parte (piel, ropa, pelo...).
// Las partes ("zonas") salen de la paleta del sprite: en las paletas de personajes del juego los colores de una
// misma prenda van seguidos y son tonos de un mismo color (la piel en 1-4, cada prenda en 1-4 seguidos). Al
// recolorear se conservan las sombras: cada tono se mueve igual que el color principal de su zona.
// Lo usan el navegador (dibujar y elegir) y el extractor/servidor (revisar lo que llega).

export const MAX_ZONAS = 8;
const COLOR = /^#[0-9a-f]{6}$/;

export const deHex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const aHex = (c) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

export function hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function rgb([h, s, l]) {
  h = ((h % 360) + 360) % 360 / 360;
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => {
    t = (t + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

const GRIS = 0.25; // menos saturado que esto cuenta como gris (contornos, blancos, telas grises)
const distanciaTono = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

// Zonas de una paleta de 16 colores [[r,g,b]...]: listas de números de color. El 0 es transparente; el blanco
// y el negro puros (contorno y brillos) no se cambian. Se juntan colores seguidos de tono parecido.
export function zonasDe(paleta) {
  const zonas = [];
  let actual = [];
  const cerrar = () => { if (actual.length) zonas.push(actual); actual = []; };
  for (let i = 1; i < Math.min(16, paleta.length); i++) {
    if (i === 5) cerrar(); // la piel siempre va en 1-4
    const c = paleta[i];
    const [h, s, l] = hsl(c);
    if (l >= 0.99 || l <= 0.01) { cerrar(); continue; } // blanco y negro puros
    if (actual.length) {
      const [h0, s0, l0] = hsl(paleta[actual[actual.length - 1]]);
      const grises = s < GRIS && s0 < GRIS;
      const parecidos = grises || (s >= GRIS * 0.8 && s0 >= GRIS * 0.8 && distanciaTono(h, h0) <= 30) || (distanciaTono(h, h0) <= 20 && Math.abs(s - s0) < 0.4);
      if (!parecidos || Math.abs(l - l0) > 0.45) cerrar();
    }
    actual.push(i);
  }
  cerrar();
  // si son demasiadas, quedan las más grandes (en el orden de la paleta)
  if (zonas.length > MAX_ZONAS) {
    const grandes = new Set([...zonas].sort((a, b) => b.length - a.length).slice(0, MAX_ZONAS));
    return zonas.filter((z) => grandes.has(z));
  }
  return zonas;
}

// Color principal de una zona: el tono de en medio (por claridad)
export function principal(paleta, zona) {
  const orden = [...zona].sort((a, b) => hsl(paleta[a])[2] - hsl(paleta[b])[2]);
  return orden[Math.floor((orden.length - 1) / 2)];
}

// Colores elegidos tal como llegan de afuera: { "0": "#rrggbb", ... } con zonas 0 a 7
export function limpiarColores(c) {
  const r = {};
  if (!c || typeof c !== 'object' || Array.isArray(c)) return r;
  for (let z = 0; z < MAX_ZONAS; z++) {
    const v = Object.hasOwn(c, String(z)) ? c[String(z)] : undefined;
    if (typeof v === 'string' && COLOR.test(v.toLowerCase())) r[String(z)] = v.toLowerCase();
  }
  return r;
}

// La paleta con los colores elegidos: cada tono de la zona se mueve como su color principal (mismo cambio de
// tono y claridad, saturación proporcional).
export function recolorear(paleta, zonas, colores) {
  const nueva = paleta.map((c) => [...c]);
  zonas.forEach((zona, z) => {
    const elegido = colores[String(z)];
    if (!elegido) return;
    const [ht, st, lt] = hsl(deHex(elegido));
    const [hm, sm, lm] = hsl(paleta[principal(paleta, zona)]);
    for (const i of zona) {
      const [h, s, l] = hsl(paleta[i]);
      const s2 = sm > 0.05 ? Math.min(1, s * (st / sm)) : st;
      const l2 = Math.max(0.03, Math.min(0.97, l + (lt - lm)));
      nueva[i] = rgb([ht + (sm > 0.05 ? h - hm : 0), s2, l2]).map((v) => Math.max(0, Math.min(255, Math.round(v))));
    }
  });
  return nueva;
}

// Clave para guardar en caché un sprite ya recoloreado
export const claveColores = (colores) => Object.keys(colores).sort().map((k) => `${k}${colores[k]}`).join('');
export const esColor = (v) => typeof v === 'string' && COLOR.test(v);
