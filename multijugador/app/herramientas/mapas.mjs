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
export const CAMBIADOS = {
  '0.46': { disposicion: 319 }, '24.78': { tiles: [[14, 4, 0x2AA], [14, 5, 0x2B2]] },
  '24.79': { disposicion: 433 }, '24.80': { disposicion: 434 }, '24.81': { disposicion: 435, caen: '24.82' },
  '24.82': { disposicion: 436, agujeros: '24.81' },
  '24.84': { disposicion: 437 }, '24.85': { disposicion: 438 },
  // la CUEVA CAMBIANTE en la RUTA 103 (delante duerme un SNORLAX)
  '0.18': { tiles: [[45, 5, 0x9F | 0xC00], [45, 6, 0xA7]] },
  // la cueva de MÁXIMO en la CASCADA METEORO (se abre siendo campeón: la cierra la historia) y las barreras de MALVALANOVA,
  // que sus interruptores suben y bajan: aquí el mapa es de todos, así que se quedan abajo
  '24.0': { tiles: [[4, 1, 0xE46], [3, 2, 0xE4D], [4, 2, 0x24E], [5, 2, 0xE4F]] },
  '24.53': { tiles: [[23, 34], [10, 16], [10, 0], [37, 33], [28, 22], [10, 24], [21, 2]].flatMap(([x, y]) => [617 | 0xC00, 625 | 0xC00, 621, 641].map((t, k) => [x, y + k, t])) },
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

export function leerMapa(rom, grupos, g, n) {
  if (g < 0 || g >= grupos.tablas.length || n < 0 || n >= grupos.tamanos[g]) throw new Error(`no existe el mapa ${g}.${n}`);
  const ho = rom.off(rom.u32(rom.off(grupos.tablas[g]) + n * 4));
  const cambio = CAMBIADOS[`${g}.${n}`];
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
