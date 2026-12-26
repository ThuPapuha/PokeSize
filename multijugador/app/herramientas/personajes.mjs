// Sprites de personajes del mundo (ObjectEventGraphicsInfo de 16x32) y sus paletas.
// Se juntan todos en una sola imagen (atlas): una fila de 32 px por personaje.
import { Imagen, leerPaleta, dibujarTile } from './rom.mjs';
import { aHex, deHex } from '../publico/apariencia.js';
import { conArteMapa } from './arte.mjs';
import { hacerFoto } from './foto.mjs';

const B = 0x08000000;
// 0x11xx: las de Hoenn y Johto; 0xB1xx: las de la gente de Kanto (vienen aparte, ver KANTO_GFX en npcs.mjs)
const esTag = (t) => (t >= 0x1100 && t <= 0x11FF) || (t >= 0xB100 && t <= 0xB1FF);

// Tabla de paletas de personajes: entradas { u16 *datos; u16 tag; u16 relleno } con tags 0x11xx.
export function buscarPaletas(rom) {
  const paletas = new Map();
  for (let o = 0; o + 16 <= rom.n; o += 4) {
    const p = rom.u32(o), tag = rom.u16(o + 4);
    if (!rom.esPtr(p) || !esTag(tag) || rom.u16(o + 6) !== 0) continue;
    const vecino = (esTag(rom.u16(o + 12)) && rom.esPtr(rom.u32(o + 8)))
      || (o >= 8 && esTag(rom.u16(o - 4)) && rom.esPtr(rom.u32(o - 8)));
    if (vecino && !paletas.has(tag)) paletas.set(tag, p - B);
  }
  return paletas;
}

// Todos los personajes de 16x32: { en, tag, anims, cuadros[] (hasta `max`) }
function buscarInfos(rom, max) {
  const infos = [];
  for (let o = 0; o + 0x24 <= rom.n; o += 4) {
    if (rom.u16(o) !== 0xFFFF) continue;
    if (rom.u16(o + 6) !== 256 || rom.s16(o + 8) !== 16 || rom.s16(o + 10) !== 32) continue;
    if (![0x10, 0x14, 0x18, 0x1C].every((k) => rom.esPtr(rom.u32(o + k)))) continue;
    const io = rom.u32(o + 0x1C) - B;
    const cuadros = [];
    for (let f = 0; f < max; f++) {
      const dp = rom.u32(io + f * 8);
      if (!rom.esPtr(dp) || rom.u16(io + f * 8 + 4) !== 256) break;
      cuadros.push(dp - B);
    }
    infos.push({ en: o, tag: rom.u16(o + 2), anims: rom.u32(o + 0x18), cuadros });
  }
  return infos;
}

// Cuadros: 0 abajo, 1 arriba, 2 izquierda, 3-4 pasos abajo, 5-6 pasos arriba, 7-8 pasos izquierda
// (derecha = izquierda en espejo). Los protagonistas traen además 9-17 para correr.
export function extraerPersonajes(rom) {
  const paletas = buscarPaletas(rom);
  const infos = buscarInfos(rom, 18);
  const lista = [];

  // 1) Protagonistas de Esmeralda: tag 0x1100 (chico) y 0x1110 (chica), con 18 cuadros
  for (const [id, tag] of [['chico', 0x1100], ['chica', 0x1110]]) {
    const info = infos.find((x) => x.tag === tag && x.cuadros.length === 18);
    if (!info || !paletas.has(tag)) throw new Error(`no encontré el sprite "${id}" en la ROM`);
    lista.push({ id, tag, cuadros: info.cuadros });
  }

  // 2) Personajes que caminan: los que usan la tabla de animaciones más común (la de NPCs),
  //    tienen 9 cuadros y una paleta conocida. Sin repetir (mismo dibujo y misma paleta).
  const conteo = new Map();
  for (const x of infos) conteo.set(x.anims, (conteo.get(x.anims) || 0) + 1);
  const animNpc = [...conteo.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const vistos = new Set(lista.map((p) => `${p.cuadros[0]}:${p.tag}`));
  let n = 0;
  const agregar = (x) => {
    const clave = `${x.cuadros[0]}:${x.tag}`;
    if (vistos.has(clave)) return;
    vistos.add(clave);
    n++;
    lista.push({ id: `p${String(n).padStart(3, '0')}`, tag: x.tag, cuadros: x.cuadros.slice(0, 9) });
  };
  for (const x of infos) if (x.anims === animNpc && x.cuadros.length >= 9 && paletas.has(x.tag)) agregar(x);

  // 3) Los que caminan igual que un NPC pero tienen animaciones de más (la enfermera hace una reverencia): su tabla
  //    de animaciones empieza con las mismas 20 (mirar y caminar hacia los 4 lados). Van al final para no mover
  //    los números de los de arriba (las apariencias guardadas los usan).
  const animProta = rom.u32(infos.find((x) => x.tag === 0x1100 && x.cuadros.length === 18).en + 0x18);
  const empiezaComoNpc = (an) => Array.from({ length: 20 }, (_, k) => k).every((k) => rom.u32(an - B + k * 4) === rom.u32(animNpc - B + k * 4));
  for (const x of infos) {
    if (x.anims === animNpc || x.anims === animProta || x.cuadros.length < 9 || !paletas.has(x.tag)) continue;
    if (empiezaComoNpc(x.anims)) agregar(x);
  }

  // 4) Potter, el de la foto: se pinta con la receta de foto.mjs sobre los 18 cuadros del chico. Va al final.
  const chico = lista[0];
  const palChico = leerPaleta(rom, paletas.get(chico.tag)).map(aHex);
  const papu = hacerFoto(chico.cuadros.map((fo) => leerCuadro(rom.b, fo, palChico)));
  if (!papu) console.warn('  aviso: sin Potter (el chico de esta ROM trae colores que herramientas/foto.mjs no conoce)');

  const atlas = new Imagen(16 * 18, 32 * (lista.length + (papu ? 1 : 0)));
  lista.forEach((p, fila) => {
    const pal = leerPaleta(rom, paletas.get(p.tag));
    p.cuadros.forEach((fo, f) => {
      for (let t = 0; t < 8; t++) dibujarTile(atlas, rom.b, fo + t * 32, pal, f * 16 + (t & 1) * 8, fila * 32 + (t >> 1) * 8, 0, 0);
    });
  });
  if (papu) {
    const pal = papu.paleta.map(deHex), y0 = lista.length * 32;
    papu.cuadros.forEach((cuadro, f) => cuadro.forEach((fila, y) => fila.forEach((ci, x) => {
      if (ci) atlas.pon(f * 16 + x, y0 + y, pal[ci]);
    })));
  }
  // la paleta va en el índice: el navegador la usa para cambiarle los colores al personaje; y el nombre, si es uno
  // conocido (se reconoce por su dibujo: si la ROM cambia y ya no coincide, simplemente se queda sin nombre)
  return conArteMapa({
    atlas,
    personajes: lista.map((p) => {
      const nombre = NOMBRES[`${p.tag.toString(16)}:${huella(rom.b.subarray(p.cuadros[0], p.cuadros[0] + 256))}`];
      return { id: p.id, cuadros: p.cuadros.length, paleta: leerPaleta(rom, paletas.get(p.tag)).map(aHex), ...(nombre ? { nombre } : {}) };
    }).concat(papu ? [{ id: 'papu', cuadros: papu.cuadros.length, paleta: papu.paleta, nombre: 'Potter' }] : []),
  });
}

// Un cuadro de 16x32 (8 tiles de 4 bits, de dos en dos) como colores '#rrggbb' (null = transparente)
function leerCuadro(datos, fo, pal) {
  const c = Array.from({ length: 32 }, () => Array(16).fill(null));
  for (let t = 0; t < 8; t++) for (let ty = 0; ty < 8; ty++) for (let tx = 0; tx < 8; tx++) {
    const byte = datos[fo + t * 32 + ty * 4 + (tx >> 1)];
    const ci = tx & 1 ? byte >> 4 : byte & 15;
    if (ci) c[(t >> 1) * 8 + ty][(t & 1) * 8 + tx] = pal[ci];
  }
  return c;
}

// FNV-1a del primer cuadro
function huella(bytes) {
  let h = 0x811c9dc5;
  for (const x of bytes) h = Math.imul(h ^ x, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

// Personajes con nombre (Quetzal Alpha 9): "tag de paleta:huella del primer cuadro" -> nombre
const NOMBRES = {
  '111d:32bc258a': 'Red (Kanto)',
  '111d:575a0a99': 'Leaf (Kanto)',
  '1122:2f8b9b84': 'Brendan (Hoenn)',
  '1123:ef1ac6fc': 'May (Hoenn)',
  '1103:4cda76c5': 'Enfermera Joy',
  '1121:48f8f1e1': 'Enfermera Joy 2',
};
