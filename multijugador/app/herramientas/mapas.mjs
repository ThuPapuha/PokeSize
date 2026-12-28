// Mapas de la ROM: tabla de grupos, layouts, tilesets y dibujo en dos capas
// ("abajo" va debajo de los personajes y "arriba" los tapa, como copas de árboles y techos).
import { lz77, leerPaleta, Imagen, dibujarTile, leerTexto } from './rom.mjs';

const TILES_PRIMARIO = 512;
// Dónde empieza el tileset secundario. Hoenn usa el reparto de Esmeralda (512 tiles, 512 metatiles, 6 paletas en
// el primario); Kanto y Johto vienen con tilesets de Rojo Fuego (640, 640 y 7): se reconocen por los 640 tiles
// de su tileset primario.
export const CORTE_ESMERALDA = { tiles: 512, metatiles: 512, paletas: 6 };
export const CORTE_RF = { tiles: 640, metatiles: 640, paletas: 7 };
const corteDe = (prim) => (prim.tiles.length >= CORTE_RF.tiles * 32 ? CORTE_RF : CORTE_ESMERALDA);

// --- Búsqueda de tablas (la ROM es un hack: las tablas no están en las direcciones de Esmeralda) ---

function esTileset(rom, p, secundario) {
  if (!rom.esPtr(p) || (p & 3)) return false;
  const o = p - 0x08000000;
  if (o + 0x18 > rom.n) return false;
  if (rom.b[o] > 1 || rom.b[o + 1] !== (secundario ? 1 : 0)) return false;
  for (const k of [4, 8, 12, 16]) if (!rom.esPtr(rom.u32(o + k))) return false;
  const cb = rom.u32(o + 20);
  return cb === 0 || rom.esPtr(cb & ~1);
}

function esLayout(rom, p) {
  if (!rom.esPtr(p) || (p & 3) || p - 0x08000000 + 0x18 > rom.n) return false;
  const o = p - 0x08000000, w = rom.u32(o), h = rom.u32(o + 4);
  return w >= 1 && w <= 1024 && h >= 1 && h <= 1024 && rom.esPtr(rom.u32(o + 8)) && rom.esPtr(rom.u32(o + 12))
    && esTileset(rom, rom.u32(o + 16), false) && esTileset(rom, rom.u32(o + 20), true);
}

// Devuelve { gMapGroups, tablas[], tamanos[] }
export function buscarGrupos(rom) {
  const memo = new Map();
  const esHeader = (p) => {
    if (memo.has(p)) return memo.get(p);
    let r = false;
    if (rom.esPtr(p) && !(p & 3) && p - 0x08000000 + 0x1C <= rom.n) {
      const o = p - 0x08000000, con = rom.u32(o + 12);
      r = esLayout(rom, rom.u32(o)) && rom.esPtr(rom.u32(o + 4)) && rom.esPtr(rom.u32(o + 8))
        && (con === 0 || rom.esPtr(con));
    }
    memo.set(p, r);
    return r;
  };
  const ranura = new Uint8Array(rom.n >> 2);
  for (let o = 0; o + 4 <= rom.n; o += 4) if (esHeader(rom.u32(o))) ranura[o >> 2] = 1;
  const apunta = (v) => rom.esPtr(v) && !(v & 3) && ranura[(v - 0x08000000) >> 2] === 1;
  let mejor = null;
  for (let o = 0; o + 4 <= rom.n; o += 4) {
    if (!apunta(rom.u32(o)) || (o >= 4 && apunta(rom.u32(o - 4)))) continue;
    let k = 0;
    while (o + k * 4 + 4 <= rom.n && apunta(rom.u32(o + k * 4))) k++;
    if (!mejor || k > mejor.k) mejor = { o, k };
  }
  if (!mejor || mejor.k < 10) throw new Error('no encontré la tabla de mapas (¿es la ROM correcta?)');
  const tablas = [];
  for (let g = 0; g < mejor.k; g++) tablas.push(rom.u32(mejor.o + g * 4));
  const tamanos = tablas.map((t) => {
    const limite = tablas.filter((x) => x > t).reduce((a, b) => Math.min(a, b), Infinity);
    let n = 0;
    while (ranura[((t - 0x08000000) >> 2) + n] && t + n * 4 < limite) n++;
    return n;
  });
  return { gMapGroups: 0x08000000 + mejor.o, tablas, tamanos };
}

// Tabla de secciones del mapa de región. En Quetzal cada entrada es { nombre*, x, y, ancho, alto (u8) }
// y `nombre` apunta a 4 punteros de texto, uno por idioma (inglés, español, español, italiano).
// Devuelve los nombres en español, indexados por número de sección.
const IDIOMA_ESPANOL = 1;

export function buscarNombres(rom) {
  const esNombre = (p) => {
    if (!rom.esPtr(p)) return false;
    const t = leerTexto(rom, p - 0x08000000, 24);
    return t.length >= 3 && /^[A-ZÁÉÍÓÚÑÜ0-9 .\-'’]+$/.test(t);
  };
  const valida = (o) => {
    const p = rom.u32(o);
    if (!rom.esPtr(p) || (p & 3) || p - 0x08000000 + 16 > rom.n) return false;
    if (rom.b[o + 4] > 40 || rom.b[o + 5] > 30 || !rom.b[o + 6] || !rom.b[o + 7] || rom.b[o + 6] > 40 || rom.b[o + 7] > 30) return false;
    const a = p - 0x08000000;
    return [0, 4, 8, 12].every((k) => esNombre(rom.u32(a + k)));
  };
  let mejor = null;
  for (let o = 0; o + 8 <= rom.n; o += 4) {
    if (!valida(o) || (o >= 8 && valida(o - 8))) continue;
    let k = 0;
    while (o + k * 8 + 8 <= rom.n && valida(o + k * 8)) k++;
    if (!mejor || k > mejor.k) mejor = { o, k };
  }
  if (!mejor || mejor.k < 50) return [];
  const nombres = [];
  for (let i = 0; i < mejor.k; i++) {
    const lista = rom.u32(mejor.o + i * 8) - 0x08000000;
    nombres.push(leerTexto(rom, rom.u32(lista + IDIOMA_ESPANOL * 4) - 0x08000000, 24));
  }
  return nombres;
}

// "CIUDAD PETALIA" -> "Ciudad Petalia" (para mostrarlo en pantalla)
export function nombreBonito(s) {
  return s.toLowerCase().replace(/(^|[\s\-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
}

// --- Lectura de un mapa ---

function leerTileset(rom, p) {
  const o = rom.off(p);
  const comprimido = rom.u8(o) !== 0;
  const pTiles = rom.u32(o + 4);
  const tiles = comprimido
    ? lz77(rom, rom.off(pTiles))
    : rom.b.subarray(rom.off(pTiles), Math.min(rom.n, rom.off(pTiles) + TILES_PRIMARIO * 32));
  const pPal = rom.off(rom.u32(o + 8));
  const paletas = [];
  for (let i = 0; i < 16; i++) paletas.push(leerPaleta(rom, pPal + i * 32));
  return { tiles, paletas, metatiles: rom.off(rom.u32(o + 12)), atributos: rom.off(rom.u32(o + 16)) };
}

// Mapas que un guion de la ROM cambia cuando avanza la historia y que aquí se sacan ya cambiados (la historia cierra el
// paso hasta entonces): el PILAR CELESTE en medio de la RUTA 131, su puerta abierta y sus pisos todavía sin grietas.
// { disposicion: número de layout } y { tiles: [[x, y, metatile]] } (setmaplayoutindex y setmetatile en sus guiones).
// agujeros: el suelo agrietado (MB_CRACKED_FLOOR) te tira a ese mapa, a la misma casilla (setholewarp); caen: de cuál se cae.
const porton = (x, y) => [0, 1, 2].flatMap((k) => [[x, y + k, 642], [x + 1, y + k, 641]]); // una puerta de la GUARIDA ROCKET, abierta
const reja = (x, y, mas = 0) => [0, 1].flatMap((k) => [[x, y + k, 645 + mas], [x + 1, y + k, 644 + mas], [x + 2, y + k, 644 + mas]]); // una de la MANSIÓN
// las plataformas del gimnasio de ENDRINO, de (x1, y1) a (x2, y2); con borde, las que se ven de frente
const suelo = (x1, y1, x2, y2, borde = false) => Array.from({ length: x2 - x1 + 1 }, (_, i) => x1 + i).flatMap((x) => [
  ...Array.from({ length: y2 - y1 + 1 }, (_, k) => [x, y1 + k, borde && !k ? 857 : 858]), ...(borde ? [[x, y2 + 1, 865 | 0xC00]] : [])]);
// El túnel de la VÍA ISLA TERA: en esta ROM solo está dibujada la entrada, y al otro lado (la repisa de ISLA TERA) no se llega
const tunel = () => {
  const r = [], pon = (y, t, x1, x2 = x1) => { for (let x = x1; x <= x2; x++) r.push([x, y, t === 641 || t === 647 ? t : t | 0xC00]); };
  pon(1, 710, 7); pon(1, 657, 8, 9); pon(2, 665, 7, 20); pon(3, 641, 6, 21); pon(4, 649, 6, 20); pon(5, 676, 6, 20); pon(6, 657, 5, 8);
  pon(1, 667, 21); pon(1, 665, 22, 27); pon(1, 668, 28); pon(2, 666, 21); pon(4, 650, 21); pon(5, 658, 21);
  for (const y of [2, 3, 4, 5]) { pon(y, 641, 22, 27); pon(y, 710, 28); }
  pon(5, 647, 25); pon(6, 649, 22, 27); pon(6, 711, 21); pon(6, 712, 24); pon(6, 713, 25); pon(6, 714, 26); pon(6, 676, 28);
  return r;
};
const HUECO = 646; // los de la CUEVA PUNTEADA: por todos se cae (en esta ROM llevan colisión, y del tercer piso no se pasaba)
export const CAMBIADOS = {
  '0.46': { disposicion: 319 }, '24.78': { tiles: [[14, 4, 0x2AA], [14, 5, 0x2B2]] },
  '24.79': { disposicion: 433 }, '24.80': { disposicion: 434 }, '24.81': { disposicion: 435, caen: '24.82' },
  '24.82': { disposicion: 436, agujeros: '24.81' },
  '24.84': { disposicion: 437 }, '24.85': { disposicion: 438 },
  // la CUEVA CAMBIANTE en la RUTA 103 (delante duerme un SNORLAX)
  '0.18': { tiles: [[45, 5, 0x9F | 0xC00], [45, 6, 0xA7]] },
  // la cueva de MÁXIMO en la CASCADA METEORO (se abre siendo campeón: la cierra la historia) y las barreras de MALVALANOVA,
  // que sus interruptores suben y bajan (cómo las ve cada quien: herramientas/acertijos.mjs)
  '24.0': { tiles: [[4, 1, 0xE46], [3, 2, 0xE4D], [4, 2, 0x24E], [5, 2, 0xE4F]] },
  '24.53': { tiles: [[23, 34], [10, 16], [10, 0], [37, 33], [28, 22], [10, 24], [21, 2]].flatMap(([x, y]) => [617 | 0xC00, 625 | 0xC00, 621, 641].map((t, k) => [x, y + k, t])) },
  // KANTO: la escalera de detrás del cartel del CASINO ROCKET (la cierra la historia), las puertas de la GUARIDA que abren sus
  // soldados, los rayos de LT. SURGE y las puertas de los acertijos de BLAINE
  '38.49': { tiles: [[15, 2, 669], [16, 2, 670 | 0xC00], [17, 2, 671 | 0xC00], [16, 3, 678 | 0xC00], [17, 3, 679 | 0xC00]] },
  '36.42': { tiles: porton(20, 19) }, '36.45': { tiles: porton(17, 12) },
  '38.33': { tiles: [[3, 6, 0x293 | 0xC00], [4, 6, 0x294], [5, 6, 0x281], [6, 6, 0x295], [7, 6, 0x296 | 0xC00], [3, 7, 0x29B | 0xC00], [4, 7, 0x29C], [5, 7, 0x281], [6, 7, 0x29D], [7, 7, 0x29E | 0xC00]] },
  '38.65': { tiles: [...[[26, 8], [17, 8], [17, 15], [5, 16], [5, 8]].flatMap(([x, y]) => [[x, y, 711], [x + 1, y, 710], [x, y + 1, 719], [x + 1, y + 1, 718], [x, y + 2, 649], [x + 1, y + 2, 641], [x + 2, y + 2, 642]]), [11, 21, 721 | 0xC00], [11, 22, 649], [11, 23, 641]] },
  // las rejas de la MANSIÓN POKéMON, abiertas todas: cuáles cierran sus estatuas lo dice herramientas/acertijos.mjs
  '36.59': { tiles: [[22, 10], [27, 25], [32, 25]].flatMap(([x, y]) => reja(x, y)) },
  '36.60': { tiles: [...reja(24, 14), [10, 28, 677 | 0xC00], [10, 29, 685 | 0xC00], [10, 30, 645], [10, 31, 644], [10, 32, 693]] },
  '36.61': { tiles: reja(17, 11) },
  // JOHTO: la escalera que descubre DRAGONITE en la tienda de CAOBA, la puerta del SUBTERRÁNEO, la de la contraseña de la
  // GUARIDA ROCKET, las cuatro puertas secretas de las RUINAS ALFA (todas las cierra la historia) y el suelo del gimnasio
  // de DÉBORA, que aparece según avanzas
  '34.104': { tiles: [[8, 4, 653]] }, '34.88': { tiles: [[12, 10, 733]] },
  '35.22': { tiles: [[14, 19, 888], [15, 19, 889], [16, 19, 889], [14, 20, 896], [15, 20, 889], [16, 20, 889]] },
  '35.62': { tiles: [[5, 1], [21, 1], [5, 18], [21, 18]].map(([x, y]) => [x, y, 776]) },
  '34.8': { tiles: [...suelo(19, 47, 21, 54), ...suelo(17, 35, 19, 40), ...suelo(20, 32, 22, 34, true), ...suelo(17, 26, 23, 28, true), ...suelo(19, 11, 21, 15)] },
  // ISLAS SETE: la puerta de la SALA RUBÍ, la del ALMACÉN (dos contraseñas), la CUEVA PUNTEADA y las flechas del fondo del ALMACÉN
  '36.97': { tiles: [[42, 39, 838]] }, '37.109': { tiles: [[12, 21, 687 | 0xC00]] }, '37.114': { tiles: [[24, 24, 856]] }, '36.114': { tiles: [[26, 20, 672], [27, 20, 672]] },
  // (en la recepción de la TORRE DESAFÍO, la barrera del ascensor: en la ROM la abre una escena)
  '37.7': { tiles: [[17, 10, 647]] }, '37.31': { tiles: tunel() }, '36.115': { tiles: [[6, 5, HUECO]] },
  ...Object.fromEntries([116, 117, 118, 119].map((n) => [`36.${n}`, { tiles: [[6, 1], [1, 5], [11, 5], [6, 9]].map(([x, y]) => [x, y, HUECO]) }])),
  '36.62': { tiles: [[12, 8, 677 | 0xC00], [12, 9, 685 | 0xC00], [12, 10, 647], [12, 11, 646], [12, 12, 688], ...reja(20, 22, 2)] },
};
const otras = new WeakMap(); // rom -> Map(mapa -> su otra disposición)
function otraDisposicion(rom, clave, ho, numero) {
  if (!otras.has(rom)) otras.set(rom, new Map());
  const memo = otras.get(rom);
  if (memo.has(clave)) return memo.get(clave);
  const suya = rom.u32(ho), salto = (numero - rom.u16(ho + 0x12)) * 4;
  let r = 0;
  for (let o = 0; o + 4 <= rom.n && !r; o += 4) { // la tabla de layouts: la que tiene la suya en su lugar y otra igual en el pedido
    if (rom.u32(o) !== suya || o + salto < 0 || o + salto + 4 > rom.n) continue;
    const p = rom.u32(o + salto);
    if (p !== suya && esLayout(rom, p) && [0, 4, 16, 20].every((k) => rom.u32(rom.off(p) + k) === rom.u32(rom.off(suya) + k))) r = p;
  }
  memo.set(clave, r);
  return r;
}

// cambio: lo que la historia le cambia; {} para el mapa como viene en la ROM
export function leerMapa(rom, grupos, g, n, cambio = CAMBIADOS[`${g}.${n}`]) {
  if (g < 0 || g >= grupos.tablas.length || n < 0 || n >= grupos.tamanos[g]) throw new Error(`no existe el mapa ${g}.${n}`);
  const ho = rom.off(rom.u32(rom.off(grupos.tablas[g]) + n * 4));
  const lo = rom.off((cambio?.disposicion && otraDisposicion(rom, `${g}.${n}`, ho, cambio.disposicion)) || rom.u32(ho));
  const ancho = rom.u32(lo), alto = rom.u32(lo + 4);
  const pBorde = rom.off(rom.u32(lo + 8)), pDatos = rom.off(rom.u32(lo + 12));
  const bloques = new Uint16Array(ancho * alto);
  for (let i = 0; i < bloques.length; i++) bloques[i] = rom.u16(pDatos + i * 2);
  for (const [x, y, metatile] of cambio?.tiles ?? []) if (x < ancho && y < alto) bloques[y * ancho + x] = (bloques[y * ancho + x] & 0xF000) | metatile;
  const bordes = [0, 1, 2, 3].map((i) => rom.u16(pBorde + i * 2));
  const prim = leerTileset(rom, rom.u32(lo + 16));
  return {
    g, n, ancho, alto, bloques, bordes,
    prim, corte: corteDe(prim),
    pPrim: rom.u32(lo + 16), pSec: rom.u32(lo + 20), // los tilesets (sus animaciones: herramientas/animMapas.mjs)
    sec: leerTileset(rom, rom.u32(lo + 20)),
    musica: rom.u16(ho + 0x10),
    seccion: rom.u8(ho + 0x14),
    tipo: rom.u8(ho + 0x17),
    eventos: rom.off(rom.u32(ho + 4)),
    conexiones: rom.u32(ho + 0x0C), // struct MapConnections *
  };
}

// Mapas conectados por los bordes (struct MapConnections { s32 count; struct MapConnection *connections; },
// MapConnection = { u8 direction; s32 offset; u8 mapGroup; u8 mapNum; } de 12 bytes). Solo norte, sur, este y oeste.
export const CONEXION = { SUR: 1, NORTE: 2, OESTE: 3, ESTE: 4 };
export function leerConexiones(rom, grupos, m) {
  if (!m.conexiones) return [];
  const o = rom.off(m.conexiones);
  const n = rom.b.readInt32LE(o), lista = rom.off(rom.u32(o + 4));
  const vecinos = [];
  for (let i = 0; i < Math.min(n, 16); i++) {
    const e = lista + i * 12;
    const dir = rom.u8(e), offset = rom.b.readInt32LE(e + 4), g = rom.u8(e + 8), num = rom.u8(e + 9);
    if (dir < CONEXION.SUR || dir > CONEXION.ESTE) continue; // buceo y emerger no se ven
    try { vecinos.push({ dir, offset, mapa: leerMapa(rom, grupos, g, num) }); } catch { /* conexión rota */ }
  }
  return vecinos;
}

export function metatile(rom, m, id) {
  const corte = m.corte.metatiles;
  const ts = id < corte ? m.prim : m.sec;
  const i = id < corte ? id : id - corte;
  return { o: ts.metatiles + i * 16, atributo: rom.u16(ts.atributos + i * 2) };
}

export const paleta = (m, p) => (p < m.corte.paletas ? m.prim.paletas[p] : m.sec.paletas[p]);

// Bloque en coordenadas del mapa (fuera del mapa se repite el borde 2x2, que no se puede pisar)
export function bloqueEn(m, x, y) {
  if (x >= 0 && y >= 0 && x < m.ancho && y < m.alto) return m.bloques[y * m.ancho + x];
  return m.bordes[(y & 1) * 2 + (x & 1)] | 0x0C00;
}

export function comportamiento(rom, m, x, y) {
  return metatile(rom, m, bloqueEn(m, x, y) & 0x3FF).atributo & 0xFF;
}

// Qué se ve en (mx, my): el mapa, un mapa conectado (puesto donde lo pone fieldmap.c) o el borde 2x2.
// Devuelve [mapa del bloque, bloque].
export function bloqueVisto(m, vecinos, mx, my) {
  if (mx >= 0 && my >= 0 && mx < m.ancho && my < m.alto) return [m, m.bloques[my * m.ancho + mx]];
  for (const { dir, offset, mapa: v } of vecinos) {
    let lx, ly;
    if (dir === CONEXION.SUR && my >= m.alto) { lx = mx - offset; ly = my - m.alto; }
    else if (dir === CONEXION.NORTE && my < 0) { lx = mx - offset; ly = my + v.alto; }
    else if (dir === CONEXION.OESTE && mx < 0) { lx = mx + v.ancho; ly = my - offset; }
    else if (dir === CONEXION.ESTE && mx >= m.ancho) { lx = mx - m.ancho; ly = my - offset; }
    else continue;
    if (lx >= 0 && ly >= 0 && lx < v.ancho && ly < v.alto) return [v, v.bloques[ly * v.ancho + lx]];
  }
  return [m, bloqueEn(m, mx, my)];
}

// Dibuja el mapa con `margen` casillas alrededor: los mapas conectados (vecinos, de leerConexiones) donde los
// hay y el borde del mapa en lo demás, como se ve en el juego. Devuelve { abajo, arriba }.
export function dibujarMapa(rom, m, margen, vecinos = []) {
  const W = (m.ancho + 2 * margen) * 16, H = (m.alto + 2 * margen) * 16;
  const abajo = new Imagen(W, H), arriba = new Imagen(W, H);
  const fondo = paleta(m, 0)[0];
  abajo.llenar(fondo);
  // soloAbajo: la casilla otra vez encima de lo que ya hay en la capa de abajo (sin tocar la de arriba)
  const celda = (mx, my, soloAbajo = false) => {
    const [mm, bloque] = bloqueVisto(m, vecinos, mx, my); // cada mapa con sus propios tilesets
    const mt = metatile(rom, mm, bloque & 0x3FF);
    const capaTipo = (mt.atributo >> 12) & 0xF; // 0 normal, 1 cubierto, 2 dividido
    // la hierba alta va completa abajo: el navegador solo tapa los pies de quien la pisa (como en el juego)
    const hierbaAlta = (mt.atributo & 0xFF) === 2;
    const px = (mx + margen) * 16, py = (my + margen) * 16;
    if (soloAbajo) for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) abajo.pon(px + i, py + j, fondo);
    for (let capa = 0; capa < 2; capa++) {
      const destino = capa === 0 || capaTipo === 1 || hierbaAlta ? abajo : arriba;
      if (soloAbajo && destino !== abajo) continue;
      for (let t = 0; t < 4; t++) {
        const e = rom.u16(mt.o + (capa * 4 + t) * 2);
        const tile = e & 0x3FF;
        const corte = mm.corte.tiles;
        const [datos, o] = tile < corte ? [mm.prim.tiles, tile * 32] : [mm.sec.tiles, (tile - corte) * 32];
        dibujarTile(destino, datos, o, paleta(mm, e >> 12), px + (t & 1) * 8, py + (t >> 1) * 8, e & 0x400, e & 0x800);
      }
    }
  };
  for (let my = -margen; my < m.alto + margen; my++) {
    for (let mx = -margen; mx < m.ancho + margen; mx++) celda(mx, my);
  }
  // Los pavimentos sólo afectan al suelo, por debajo del jugador.
  for (const { x, y, mapa } of m.pavimentos ?? []) {
    const piso = dibujarMapa(rom, mapa, 0);
    for (const capa of [piso.abajo, piso.arriba]) abajo.encima(capa, (x + margen) * 16, (y + margen) * 16);
  }
  // lo pintado a mano en el editor (herramientas/disenos/pintado.mjs) queda encima de los pavimentos
  for (const k of m.repintar ?? []) celda(k % m.ancho, Math.floor(k / m.ancho), true);
  return { abajo, arriba };
}

// --- Warps: puertas, alfombras de salida y escaleras ---------------------------------------------------------
// struct MapEvents { u8 objectEventCount, warpCount, coordEventCount, bgEventCount; *objectEvents; *warps; ... }
// struct WarpEvent { s16 x, y; u8 elevation; u8 warpId; u8 mapNum; u8 mapGroup; } (8 bytes). El número de cada
// warp es su posición en la lista: otros mapas llegan a "el warp 2 de tal mapa".
export const MAPA_DINAMICO = 0x7F; // MAP_DYNAMIC: vuelve a donde estabas antes

export function leerWarps(rom, m) {
  const o = m.eventos, n = rom.u8(o + 1), p = rom.u32(o + 8);
  if (!n || !rom.esPtr(p)) return [];
  const w = rom.off(p), lista = [];
  for (let i = 0; i < Math.min(n, 64); i++) {
    const e = w + i * 8;
    lista.push({ x: rom.s16(e), y: rom.s16(e + 2), e: rom.u8(e + 4), warp: rom.u8(e + 5), num: rom.u8(e + 6), g: rom.u8(e + 7) });
  }
  return lista;
}

// Comportamientos de casilla que usan los warps (MB_* de include/constants/metatile_behaviors.h)
export const MB = {
  PUERTA: 0x69, // MB_ANIMATED_DOOR: se entra empujando hacia arriba
  PUERTA_SIN_ANIM: 0x60, PUERTA_AGUA: 0x6C, SUR_PROFUNDO: 0x6E, ESCALERA_MANO: 0x61,
  FLECHA_ESTE: 0x62, FLECHA_OESTE: 0x63, FLECHA_NORTE: 0x64, FLECHA_SUR: 0x65, FLECHA_SUR_AGUA: 0x6D,
  ESCALERAS_BARCO: 0x1B, CUEVA_CARDUMEN: 0x1C,
  ESCALERA_ARRIBA_DER: 0xEB, ESCALERA_ARRIBA_IZQ: 0xEC, ESCALERA_ABAJO_DER: 0xED, ESCALERA_ABAJO_IZQ: 0xEE,
};
// Los que mandan con solo pisarlos (IsWarpMetatileBehavior de field_control_avatar.c, sin la puerta animada):
// escaleras de casa, escalera de mano, escaleras eléctricas, agujeros y teletransportes
const AL_PISAR = new Set([0x60, 0x6C, 0x6E, 0x61, 0x6A, 0x6B, 0x29, 0x68, 0x67, 0x0F, 0x0E, 0x70]);
const FLECHAS = new Map([
  [0x62, 4], [0x63, 3], [0x64, 2], [0x1B, 2], [0x65, 1], [0x6D, 1], [0x1C, 1], // flechas (TryArrowWarp)
  [0xEB, 4], [0xED, 4], [0xEC, 3], [0xEE, 3], // escaleras de lado (IsDirectionalStairWarpMetatileBehavior)
]);

// Cómo se usa un warp según la casilla donde está:
// 'puerta' = empujar hacia arriba desde la casilla de abajo; 'flecha' = estar encima y empujar hacia `dir`;
// 'pisar' = terminar un paso encima. null = esa casilla no manda a ningún lado (el juego tampoco lo haría).
export function usoWarp(mb) {
  if (mb === MB.PUERTA) return { tipo: 'puerta', dir: 2 };
  if (FLECHAS.has(mb)) return { tipo: 'flecha', dir: FLECHAS.get(mb) };
  if (AL_PISAR.has(mb)) return { tipo: 'pisar', dir: 0 };
  return { tipo: null, dir: 0 };
}

// Cómo se llega a un warp (GetAdjustedInitialDirection de overworld.c y SetUpWarpExitTask de field_screen_effect.c):
// hacia dónde se mira (0 = como venías) y si se da un paso al salir (puertas y escaleras de casa)
export function llegadaWarp(mb) {
  if (mb === MB.SUR_PROFUNDO) return { mira: 2, sale: true };
  if (mb === MB.PUERTA || mb === 0x8D || mb === MB.PUERTA_SIN_ANIM || mb === MB.PUERTA_AGUA) return { mira: 1, sale: true };
  const flecha = FLECHAS.get(mb);
  if (flecha) return { mira: { 1: 2, 2: 1, 3: 4, 4: 3 }[flecha], sale: false }; // de espaldas a la salida
  return { mira: 0, sale: false };
}

// Tabla de animaciones de puertas (sDoorAnimGraphicsTable de field_door.c):
// { u16 metatileNum; u8 sound; u8 size; const u8 *tiles; const u8 *palettes } de 12 bytes, termina en metatile 0.
// No está donde en Esmeralda: se busca la tira más larga de entradas válidas que termine en 0.
const memoPuertas = new WeakMap();
export function buscarTablaPuertas(rom) {
  if (memoPuertas.has(rom)) return memoPuertas.get(rom);
  const valida = (o) => {
    const id = rom.u16(o), sonido = rom.u8(o + 2), tam = rom.u8(o + 3);
    return id > 0 && id < 0x400 && sonido <= 2 && (tam === 1 || tam === 2) && rom.esPtr(rom.u32(o + 4)) && rom.esPtr(rom.u32(o + 8));
  };
  let mejor = null;
  for (let o = 0; o + 12 <= rom.n; o += 4) {
    if (!valida(o) || (o >= 12 && valida(o - 12))) continue;
    let k = 0;
    while (o + (k + 1) * 12 <= rom.n && valida(o + k * 12)) k++;
    if (k >= 16 && rom.u16(o + k * 12) === 0 && (!mejor || k > mejor.k)) mejor = { o, k };
  }
  const tabla = new Map(); // metatile -> { sonido, tam, tiles, paletas }
  if (mejor) {
    for (let i = 0; i < mejor.k; i++) {
      const e = mejor.o + i * 12, id = rom.u16(e);
      if (!tabla.has(id)) tabla.set(id, { sonido: rom.u8(e + 2), tam: rom.u8(e + 3), tiles: rom.off(rom.u32(e + 4)), paletas: rom.off(rom.u32(e + 8)) });
    }
  }
  memoPuertas.set(rom, tabla);
  return tabla;
}

export const CUADROS_PUERTA = 3;
// Dibuja los 3 cuadros de una puerta abriéndose, uno al lado del otro (16*tam x 32 cada uno), con las paletas del
// mapa. Cada cuadro reemplaza la casilla de la puerta y la de arriba: la capa de abajo son los tiles de la puerta
// (los transparentes dejan ver el color de fondo) y las de encima quedan vacías, como hace DrawCurrentDoorAnimFrame.
export function dibujarPuerta(rom, m, p) {
  const ancho = 16 * p.tam, img = new Imagen(ancho * CUADROS_PUERTA, 32);
  img.llenar(paleta(m, 0)[0]);
  const pal = [...rom.b.subarray(p.paletas, p.paletas + 8)];
  for (let c = 0; c < CUADROS_PUERTA; c++) {
    const base = p.tiles + c * 0x100 * p.tam;
    for (let t = 0; t < 8 * p.tam; t++) {
      const bloque = t >> 2, i = t & 3; // bloques: arriba-izq, abajo-izq, arriba-der, abajo-der
      const bx = (bloque >> 1) * 16, by = (bloque & 1) * 16;
      const p4 = pal[(bloque & 1) * 4 + i] & 15;
      dibujarTile(img, rom.b, base + t * 32, paleta(m, p4), c * ancho + bx + (i & 1) * 8, by + (i >> 1) * 8, 0, 0);
    }
  }
  return img;
}

// Bandera de la cabecera del mapa (0x1A): bit 2 se puede correr, bit 3 se muestra el nombre al llegar
export function banderasMapa(rom, grupos, g, n) {
  const ho = rom.off(rom.u32(rom.off(grupos.tablas[g]) + n * 4));
  const b = rom.u8(ho + 0x1A);
  const clima = rom.u8(ho + 0x16); // WEATHER_*: lluvia, nieve, niebla... (lo pinta publico/clima.js)
  return { correr: Boolean(b & 4), mostrarNombre: Boolean(b & 8), ...(clima ? { clima } : {}) };
}
