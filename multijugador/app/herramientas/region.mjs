// Mapa de la región de Mayab, armado con las piezas del mapa de la región de la ROM (el del PokéNav): sus tiles de
// 8bpp y su paleta (mar a rayas, los verdes de la tierra, las celdas naranjas de las rutas, el agua de las rutas
// marinas y los iconos de los pueblos) y el cursor. La forma es de Mayab: la costa de Yucatán, la ría de Celestún,
// el Arrecife Alacranes, el Anillo de Cenotes alrededor de Chicxulub y los sacbés que unen los mapas del juego.
// Sale datos/interfaz/region.png (240x160, como en el juego), region-cursor.png (16x16) y region.json: en qué casilla
// de 8x8 está cada lugar de la historia (para el cursor y los amigos) y el nombre de cada pueblo del mapa.
import { lz77, color555, Imagen } from './rom.mjs';

// direcciones (Quetzal Alpha 9 en español): paleta del cursor, cursor chico, paleta y tiles del mapa
const ROM_REGION = { paletaCursor: 0x122a1d0, cursor: 0x122a1f0, paleta: 0x122a320, gfx: 0x122a360 };
const W = 240, H = 160;
const C = (i) => 112 + i; // los 32 colores del mapa empiezan en el 112

// ruido suave y determinista (la misma imagen cada vez)
function ruido(semilla) {
  const r = (x, y) => {
    let h = (x * 374761393 + y * 668265263 + semilla * 982451653) | 0;
    h = (h ^ (h >>> 13)) * 1274126177 | 0; // (con la precisión de un double: así salió la propuesta)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const s = (t) => t * t * (3 - 2 * t);
  return (x, y, escala) => {
    const fx = x / escala, fy = y / escala, ix = Math.floor(fx), iy = Math.floor(fy), tx = s(fx - ix), ty = s(fy - iy);
    const a = r(ix, iy), b = r(ix + 1, iy), c = r(ix, iy + 1), d = r(ix + 1, iy + 1);
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  };
}

// La costa (tierra al sur de la línea), de oeste a este
const COSTA = [[0, 999], [10, 160], [12, 120], [14, 96], [18, 74], [26, 60], [40, 48], [62, 38], [90, 31], [120, 28], [150, 28], [180, 30], [205, 33], [225, 37], [240, 41]];
function costaY(x) {
  for (let i = 1; i < COSTA.length; i++) {
    if (x <= COSTA[i][0]) { const [x0, y0] = COSTA[i - 1], [x1, y1] = COSTA[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  }
  return COSTA.at(-1)[1];
}

// Sacbés en celdas de 8x8: [x0, y0, x1, y1] va en horizontal y luego en vertical
const RUTAS = [
  [12, 9, 12, 6], // Sacbé 1: Mérida - Dzibilchaltún
  [12, 6, 12, 4], // Sacbé 2: Dzibilchaltún - Progreso
  [12, 4, 17, 4], [17, 4, 17, 6], // Sacbé 3: la costa a Chicxulub
  [17, 6, 20, 6], // Sacbé 12: Tierra del Impacto (de ahí, bajo tierra, el Anillo de Cenotes)
  [12, 9, 20, 9], // Sacbé 7: Kanasín - Izamal
  [20, 9, 24, 9], [24, 9, 24, 11], // Sacbé 8: la selva a Chichén Itzá
  [3, 9, 12, 9], // Sacbé 5 y 6: Hacienda Yaxché y el manglar de Celestún
  [12, 9, 12, 12], [12, 12, 16, 12], // Sacbé 9: a Cuzamá
  [12, 12, 12, 16], // Sacbé 10: Ruta Puuc a Uxmal
];
const RUTAS_AGUA = [[12, 1], [12, 2], [12, 3]]; // la lancha de Progreso al Arrecife Alacranes

// Pueblos del mapa con sus iconos de la ROM (tile, x, y)
export const PUEBLOS = [
  { n: 'Mérida', t: [[0x4b, 11, 9], [0x4c, 12, 9]] },
  { n: 'Dzibilchaltún · Liga Pokémon', t: [[0x66, 12, 6], [0x78, 12, 7]] },
  { n: 'Puerto Progreso', t: [[0x14, 12, 4]] },
  { n: 'Chicxulub', t: [[0x14, 17, 6]] },
  { n: 'Izamal', t: [[0x14, 20, 9]] },
  { n: 'Chichén Itzá', t: [[0x0d, 24, 11]] },
  { n: 'Hacienda Yaxché', t: [[0x0d, 8, 9]] },
  { n: 'Celestún', t: [[0x14, 3, 9]] },
  { n: 'Cuzamá', t: [[0x14, 16, 12]] },
  { n: 'Uxmal', t: [[0x14, 12, 16]] },
  { n: 'Arrecife Alacranes', t: [[0x0d, 12, 1]] },
];

// En qué casilla está cada lugar de la historia (los barrios de Mérida, en la ciudad)
export const CASILLAS = {
  'las-americas': [11, 9], 'gran-museo': [11, 9], 'circuito-colonias': [11, 9], chenku: [11, 9], centro: [11, 9], esperanza: [11, 9],
  montejo: [12, 9], periferico: [12, 9], kanasin: [12, 9],
  'sacbe-1': [12, 8], dzibilchaltun: [12, 7], 'camino-de-la-luz': [12, 6], 'sacbe-2': [12, 5], progreso: [12, 4],
  'sacbe-3': [15, 4], chicxulub: [17, 6], crater: [17, 6], 'corazon-chicxulub': [17, 6], 'sacbe-12': [19, 6],
  'sacbe-7': [16, 9], izamal: [20, 9], 'sacbe-8': [22, 9], 'chichen-itza': [24, 11],
  'sacbe-5': [10, 9], 'hacienda-yaxche': [8, 9], 'sacbe-6': [6, 9], celestun: [3, 9],
  'sacbe-9': [12, 11], cuzama: [16, 12], 'anillo-cenotes': [18, 10], 'sacbe-10': [12, 14], uxmal: [12, 16],
  alacranes: [12, 1], xibalba: [17, 12],
};

function leerLz(rom, o, tam) {
  const d = lz77(rom, o);
  if (d.length !== tam) throw new Error(`el mapa de la región no está donde se esperaba (0x${o.toString(16)}: ${d.length} bytes)`);
  return d;
}

// { mapa: Imagen 240x160, cursor: Imagen 16x16, info } o null si la ROM no tiene el mapa donde se espera
export function extraerRegion(rom) {
  let G, cur;
  try {
    G = leerLz(rom, ROM_REGION.gfx, 14912);
    cur = leerLz(rom, ROM_REGION.cursor, 256);
  } catch (e) {
    console.warn(`  región: ${e.message}; el menú usará el dibujo de la página`);
    return null;
  }
  const pal = Array.from({ length: 256 }, (_, i) => (i >= 112 && i < 144 ? color555(rom.u16(ROM_REGION.paleta + (i - 112) * 2)) : [0, 0, 0]));
  const deTile = (t, x, y) => G[t * 64 + (y & 7) * 8 + (x & 7)];
  const n1 = ruido(7), n2 = ruido(13);

  const tierra = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const borde = costaY(x) + (n1(x, y, 9) - 0.5) * 7 + (n2(x, y, 4) - 0.5) * 3;
    let t = y > borde && x > 6 + (n2(x, y, 6) - 0.5) * 6;
    if (x >= 21 && x <= 24 + (n1(x, y, 5) > 0.5 ? 1 : 0) && y >= 64 && y <= 96) t = false; // ría de Celestún
    for (const [cx, cy, r] of [[100, 9, 3.2], [106, 11, 2.2], [95, 12, 1.6], [111, 8, 1.4]]) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) t = true; // Alacranes
    tierra[y * W + x] = t ? 1 : 0;
  }
  // distancia al mar: la costa verde oscuro, tierra adentro más claro (como el mapa original)
  const dist = new Float32Array(W * H).fill(1e9);
  const cola = [];
  for (let i = 0; i < W * H; i++) if (!tierra[i]) { dist[i] = 0; cola.push(i); }
  for (let k = 0; k < cola.length; k++) {
    const i = cola[k], x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (dist[j] > dist[i] + 1) { dist[j] = dist[i] + 1; cola.push(j); }
    }
  }
  const VERDES = [14, 13, 12, 11, 10].map(C), NARANJAS = [22, 21, 20, 19, 18].map(C);
  const nivel = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!tierra[i]) continue;
    let h = Math.min(dist[i] / 7, 2.2) + (n1(x, y, 14) - 0.4) * 2.6 + (n2(x, y, 5) - 0.5) * 0.7;
    h += 1.1 * Math.max(0, 1 - Math.hypot((x - 95) / 45, (y - 140) / 22)); // los cerros del Puuc
    nivel[i] = dist[i] <= 2 ? 0 : Math.max(0, Math.min(4, Math.floor(h)));
  }
  const px = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; px[i] = tierra[i] ? VERDES[nivel[i]] : deTile(0x00, x, y); }
  // el Anillo de Cenotes: el borde del cráter (arco con centro en Chicxulub) con ojitos de agua
  const [ccx, ccy, cr] = [129, 32, 58];
  for (let a = 0.15; a < Math.PI - 0.1; a += 0.17) {
    const x = Math.round(ccx + Math.cos(a) * cr), y = Math.round(ccy + Math.sin(a) * cr * 0.95);
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = (y + dy) * W + x + dx; if (tierra[i]) px[i] = C(5); }
    for (const [dx, dy] of [[-1, 0], [2, 0], [0, -1], [1, -1], [-1, 1], [2, 1], [0, 2], [1, 2]]) { const i = (y + dy) * W + x + dx; if (tierra[i]) px[i] = C(14); }
  }
  // sacbés, la ruta de la lancha y los pueblos
  const rutas = new Set();
  for (const [x0, y0, x1, y1] of RUTAS) {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) rutas.add(`${x},${y0}`);
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) rutas.add(`${x1},${y}`);
  }
  const celda = (tx, ty, f) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) f(tx * 8 + x, ty * 8 + y, x, y); };
  for (const k of rutas) {
    const [tx, ty] = k.split(',').map(Number);
    celda(tx, ty, (gx, gy) => { const i = gy * W + gx; px[i] = tierra[i] ? NARANJAS[nivel[i]] : deTile(0x4d, gx, gy); });
  }
  for (const [tx, ty] of RUTAS_AGUA) celda(tx, ty, (gx, gy) => { px[gy * W + gx] = deTile(0x4d, gx, gy); });
  for (const p of PUEBLOS) for (const [t, tx, ty] of p.t) celda(tx, ty, (gx, gy, x, y) => { px[gy * W + gx] = deTile(t, x, y); });

  const mapa = new Imagen(W, H);
  for (let i = 0; i < W * H; i++) mapa.pon(i % W, (i / W) | 0, pal[px[i]]);
  // el cursor chico (16x16, 4bpp en 2x2 tiles); color 0 transparente
  const pc = Array.from({ length: 16 }, (_, i) => color555(rom.u16(ROM_REGION.paletaCursor + i * 2)));
  const cursor = new Imagen(16, 16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const b = cur[((y >> 3) * 2 + (x >> 3)) * 32 + (y & 7) * 4 + ((x & 7) >> 1)];
    const v = (b >> ((x & 1) * 4)) & 15;
    if (v) cursor.pon(x, y, pc[v]);
  }
  const info = {
    ancho: W, alto: H, celda: 8, casillas: CASILLAS,
    pueblos: PUEBLOS.map((p) => ({ n: p.n, celdas: p.t.map(([, x, y]) => [x, y]) })),
  };
  return { mapa, cursor, info };
}
