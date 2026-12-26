// El protagonista de espaldas en el combate (gTrainerBackPicTable de Quetzal Alpha 9): sus cuadros de lanzar la Poké
// Ball (64x64 cada uno), su paleta y su animación (gTrainerBackAnimsPtrTable: el cuadro en el que espera y la
// secuencia de lanzar, con cuántos cuadros dura cada dibujo), para el chico y la chica, tal cual están en la ROM.
// Sale a datos/combate/interfaz/espaldas.png (una fila por personaje) y espaldas.json. Las direcciones se comprueban.
import fs from 'node:fs';
import path from 'node:path';
import { BASE, Imagen, color555, dibujarTile } from './rom.mjs';
import { descomprimir } from './smol.mjs';

const DIR = {
  espaldas: 0x8503DAC, // { ptr, u16 tamaño (0x800 por cuadro), u16 tag = número } x 113
  paletas: 0x850417C, // { ptr (LZ77), u16 tag = número, u16 0 }
  anims: 0x85039DC, // ptr -> { anim 0 (quieto), anim 1 (lanzar) }; cada anim: u32 imagen:16 | duración:6 ... END = 0xFFFF
};
export const PERSONAJES_ESPALDA = ['chico', 'chica']; // números 0 y 1 de la tabla
const CUADRO = 0x800;
const o = (d) => d - BASE;

// Una animación de sprite: [[cuadro, duración], ...] hasta ANIMCMD_END (null si no se entiende)
function leerAnim(rom, dir, cuadros) {
  if (!rom.esPtr(dir)) return null;
  const l = [];
  for (let k = 0; k < 16; k++) {
    const v = rom.u32(o(dir) + k * 4);
    if (v === 0xFFFF) return l.length ? l : null;
    const img = v & 0xFFFF, dur = (v >>> 16) & 63;
    if (img >= cuadros || v >>> 22) return null; // otro comando (saltar, repetir) o un cuadro que no existe
    l.push([img, dur]);
  }
  return null;
}

function anims(rom, k, cuadros) {
  const p = rom.u32(o(DIR.anims) + k * 4);
  if (!rom.esPtr(p)) return null;
  const quieto = leerAnim(rom, rom.u32(o(p)), cuadros), lanzar = leerAnim(rom, rom.u32(o(p) + 4), cuadros);
  return quieto?.length === 1 && lanzar?.length >= 2 ? { quieto: quieto[0][0], lanzar } : null;
}

function comprobar(rom) {
  for (let k = 0; k < 4; k++) {
    const e = o(DIR.espaldas) + k * 8, p = o(DIR.paletas) + k * 8;
    if (!rom.esPtr(rom.u32(e)) || rom.u16(e + 6) !== k || rom.u16(e + 4) % CUADRO || rom.u16(e + 4) / CUADRO < 4 || rom.u16(e + 4) / CUADRO > 5) return false;
    if (!rom.esPtr(rom.u32(p)) || rom.u16(p + 4) !== k || rom.u16(p + 6) !== 0) return false;
  }
  return true;
}

// { ids, cuadros: [n por personaje], paletas: [[16 colores #rrggbb]] } o null si la ROM no cuadra
export function extraerEspaldas(rom, carpeta) {
  if (!comprobar(rom)) { console.warn('  espaldas: la tabla de entrenadores de espaldas no cuadra; no se saca'); return null; }
  const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  const filas = PERSONAJES_ESPALDA.map((_, k) => {
    const e = o(DIR.espaldas) + k * 8, n = rom.u16(e + 4) / CUADRO;
    const datos = descomprimir(rom, o(rom.u32(e)), n * CUADRO);
    const pd = descomprimir(rom, o(rom.u32(o(DIR.paletas) + k * 8)), 32);
    const pal = Array.from({ length: 16 }, (_, c) => color555(pd[c * 2] | (pd[c * 2 + 1] << 8)));
    return { n, datos, pal, anim: anims(rom, k, n) };
  });
  if (filas.some((f) => !f.anim)) { console.warn('  espaldas: la tabla de animaciones de espaldas no cuadra; no se saca'); return null; }
  const ancho = Math.max(...filas.map((f) => f.n)) * 64;
  const img = new Imagen(ancho, 64 * filas.length);
  filas.forEach(({ n, datos, pal }, fila) => {
    for (let c = 0; c < n; c++) {
      for (let t = 0; t < 64; t++) dibujarTile(img, datos, c * CUADRO + t * 32, pal, c * 64 + (t % 8) * 8, fila * 64 + Math.floor(t / 8) * 8, false, false);
    }
  });
  fs.mkdirSync(carpeta, { recursive: true });
  fs.writeFileSync(path.join(carpeta, 'espaldas.png'), img.png());
  const info = { ids: PERSONAJES_ESPALDA, cuadros: filas.map((f) => f.n), paletas: filas.map((f) => f.pal.map(hex)), anims: filas.map((f) => f.anim) };
  fs.writeFileSync(path.join(carpeta, 'espaldas.json'), JSON.stringify(info));
  return info;
}
