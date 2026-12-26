// Efectos del campo de la ROM (los sprites que pone el juego al caminar): la hierba alta que se mueve al pisarla,
// el polvo al caer de un bordillo, la sombra mientras saltas, la hierba muy alta y la arena que te tapan, la ceniza
// que se levanta y los disfraces de árbol y de roca de algunos entrenadores (alzar: cómo se caen al verte). Salen de gFieldEffectObjectTemplatePointers (la
// tabla que encuentra herramientas/surf.mjs): cada SpriteTemplate { tileTag, paletteTag, oam*, anims*, images*,
// affineAnims*, callback* } trae su tamaño (OamData), sus cuadros (SpriteFrameImage { data*, size }) y su
// animación (AnimCmd: cuadro + duración en cuadros del juego). La ROM solo se lee.
//
// extraerEfectosCampo(rom) -> { img, info } o null
//   img: una fila por efecto con sus cuadros uno tras otro
//   info: { <nombre>: { w, h, y, cuadros, anim: [[cuadro, duración]...] } }
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Imagen, leerPaleta, dibujarTile, BASE } from './rom.mjs';
import { buscarSurf } from './surf.mjs';
import { buscarPaletas } from './personajes.mjs';

// FLDEFFOBJ_* de include/constants/field_effects.h
export const EFECTOS = { sombra: 1, hierba: 4, polvo: 9, saltoHierba: 10, huellas: 11, salpicar: 13, chapoteo: 14,
  ceniza: 6, hierbaLarga: 15, huellasHondas: 23, arbol: 24, monte: 25, monton: 29, termas: 31, cenizaSalta: 32 };
const DISFRACES = new Set(['arbol', 'monte']); // su segunda animación es la de cuando se descubren
const TAMANOS = [ // [forma][tamaño] de la OAM -> [ancho, alto]
  [[8, 8], [16, 16], [32, 32], [64, 64]],
  [[16, 8], [32, 8], [32, 16], [64, 32]],
  [[8, 16], [8, 32], [16, 32], [32, 64]],
];
const PALETA_GENERAL = [0x1004, 0x1005]; // FLDEFF_PAL_TAG_GENERAL_0 y _1

// gSpritePalette_GeneralFieldEffect0 y 1: dos SpritePalette { u16 *datos; u16 tag; u16 relleno } seguidas con los
// tags 0x1004 y 0x1005 (no están en la tabla de los personajes). Devuelve Map(tag -> offset de la paleta).
export function buscarPaletasEfectos(rom) {
  for (let o = 0; o + 16 <= rom.n; o += 4) {
    if (rom.u16(o + 4) !== PALETA_GENERAL[0] || rom.u16(o + 12) !== PALETA_GENERAL[1] || rom.u16(o + 6) || rom.u16(o + 14)) continue;
    const p0 = rom.u32(o), p1 = rom.u32(o + 8);
    if (rom.esPtr(p0) && rom.esPtr(p1)) return new Map([[PALETA_GENERAL[0], p0 - BASE], [PALETA_GENERAL[1], p1 - BASE]]);
  }
  return new Map();
}

function leerAnim(rom, pAnims, cual = 0) {
  if (!rom.esPtr(pAnims)) return [];
  const p = rom.u32(pAnims - BASE + cual * 4);
  if (!rom.esPtr(p)) return [];
  const anim = [];
  for (let k = 0; k < 32; k++) {
    const v = rom.u32(p - BASE + k * 4);
    const tipo = (v << 16) >> 16; // s16
    if (tipo < 0) break; // fin, salto o vuelta
    anim.push([tipo, (v >>> 16) & 0x3F]);
  }
  return anim;
}

function leerEfecto(rom, p, disfraz = false) {
  if (!rom.esPtr(p) || (p & 3)) return null;
  const o = p - BASE;
  if (rom.u16(o) !== 0xFFFF) return null;
  const pOam = rom.u32(o + 4), pAnims = rom.u32(o + 8), pImgs = rom.u32(o + 12);
  if (![pOam, pImgs].every((q) => rom.esPtr(q))) return null;
  const forma = rom.u16(pOam - BASE) >> 14, tam = rom.u16(pOam - BASE + 2) >> 14;
  if (forma > 2) return null;
  const [w, h] = TAMANOS[forma][tam];
  const cuadros = [];
  for (let f = 0; f < 16; f++) {
    const d = rom.u32(pImgs - BASE + f * 8);
    if (!rom.esPtr(d) || rom.u16(pImgs - BASE + f * 8 + 4) !== (w * h) / 2) break;
    cuadros.push(d - BASE);
  }
  if (!cuadros.length) return null;
  return { tag: rom.u16(o + 2), w, h, cuadros, anim: leerAnim(rom, pAnims), ...(disfraz ? { alzar: leerAnim(rom, pAnims, 1) } : {}) };
}

export function extraerEfectosCampo(rom) {
  const s = buscarSurf(rom);
  if (!s) return null;
  const paletas = new Map([...buscarPaletas(rom), ...buscarPaletasEfectos(rom)]);
  const efectos = [];
  for (const [nombre, i] of Object.entries(EFECTOS)) {
    const e = leerEfecto(rom, rom.u32(s.tabla + i * 4), DISFRACES.has(nombre));
    if (!e) continue;
    const tag = paletas.has(e.tag) ? e.tag : PALETA_GENERAL.find((t) => paletas.has(t));
    if (tag === undefined) continue;
    efectos.push({ nombre, ...e, pal: leerPaleta(rom, paletas.get(tag)) });
  }
  if (!efectos.length) return null;
  const ancho = Math.max(...efectos.map((e) => e.w * e.cuadros.length));
  const img = new Imagen(ancho, efectos.reduce((s2, e) => s2 + e.h, 0));
  const info = {};
  let y = 0;
  for (const e of efectos) {
    const porFila = e.w / 8;
    e.cuadros.forEach((fo, f) => {
      for (let t = 0; t < (e.w * e.h) / 64; t++) {
        dibujarTile(img, rom.b, fo + t * 32, e.pal, f * e.w + (t % porFila) * 8, y + Math.floor(t / porFila) * 8, 0, 0);
      }
    });
    info[e.nombre] = { w: e.w, h: e.h, y, cuadros: e.cuadros.length, anim: e.anim.filter(([c]) => c < e.cuadros.length), ...(e.alzar ? { alzar: e.alzar.filter(([c]) => c < e.cuadros.length) } : {}) };
    y += e.h;
  }
  return { img, info };
}

// datos/interfaz/efectos.png y efectos.json (los lee publico/efectos.js). Devuelve los nombres que se sacaron.
export function escribirEfectosCampo(rom, carpeta) {
  const r = extraerEfectosCampo(rom);
  if (!r) return [];
  fs.mkdirSync(carpeta, { recursive: true });
  for (const [nombre, datos] of [['efectos.png', r.img.png()], ['efectos.json', JSON.stringify(r.info)]]) {
    const destino = path.join(carpeta, nombre);
    fs.writeFileSync(`${destino}.tmp`, datos);
    fs.renameSync(`${destino}.tmp`, destino);
  }
  return Object.keys(r.info);
}

//   node herramientas/efectosCampo.mjs <rom.gba>
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) { console.error('uso: node herramientas/efectosCampo.mjs <rom.gba>'); process.exit(1); }
  const { Rom } = await import('./rom.mjs');
  const nombres = escribirEfectosCampo(new Rom(fs.readFileSync(process.argv[2])), fileURLToPath(new URL('../datos/interfaz/', import.meta.url)));
  console.log(nombres.length ? `efectos del campo: ${nombres.join(', ')}` : 'efectos del campo: no los encontré');
}
