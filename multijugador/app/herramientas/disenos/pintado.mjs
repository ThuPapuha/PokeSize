// Lo que pintas a mano encima de un diseño (por ahora la Isla Coliseo) con el editor (herramientas/editor, /isla).
// Se guarda aparte del diseño, en herramientas/disenos/<clave>.pintado.json:
//   { "piezas":  { "x,y": metatile },   el metatile (0 a 1023) que va en esa casilla, en vez del del diseño
//     "paredes": { "x,y": 1 | 0 } }     1: ahí no se camina; 0: sí se camina (cambia solo la colisión)
// Al extraer (herramientas/extraer.mjs --solo-coliseo) las piezas se ponen después de dibujar el diseño y antes de
// terminarlo (no las tocan los caminos ni la arena automáticos) y las paredes al final, sobre lo que quedó.
// Este módulo no lee la ROM: el editor lo usa para revisar lo que guarda.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CARPETA_PINTADOS = path.dirname(fileURLToPath(import.meta.url));
export const MAX_CASILLAS = 20000;
const CASILLA = /^(\d{1,3}),(\d{1,3})$/;

export const archivoPintado = (clave, carpeta = CARPETA_PINTADOS) => path.join(carpeta, `${clave}.pintado.json`);

// Lo deja limpio: solo casillas dentro del mapa, metatiles de 0 a 1023 y paredes 0 o 1. Devuelve { pintado, avisos }.
export function limpiarPintado(crudo, ancho, alto) {
  const avisos = [];
  const pintado = { piezas: {}, paredes: {} };
  const fuente = crudo && typeof crudo === 'object' ? crudo : {};
  let cuenta = 0;
  for (const [campo, valido] of [['piezas', (v) => Number.isInteger(v) && v >= 0 && v < 0x400], ['paredes', (v) => v === 0 || v === 1]]) {
    const datos = fuente[campo] && typeof fuente[campo] === 'object' && !Array.isArray(fuente[campo]) ? fuente[campo] : {};
    let fuera = 0, malos = 0;
    for (const [k, v] of Object.entries(datos)) {
      const m = CASILLA.exec(k);
      if (!m || Number(m[1]) >= ancho || Number(m[2]) >= alto) { fuera++; continue; }
      if (!valido(v)) { malos++; continue; }
      if (++cuenta > MAX_CASILLAS) break;
      pintado[campo][`${Number(m[1])},${Number(m[2])}`] = v;
    }
    if (fuera) avisos.push(`${fuera} ${campo === 'piezas' ? 'piezas' : 'paredes'} fuera del mapa (no se guardan)`);
    if (malos) avisos.push(`${malos} ${campo === 'piezas' ? 'piezas con un número que no existe' : 'paredes que no son 0 ni 1'} (no se guardan)`);
  }
  if (cuenta > MAX_CASILLAS) avisos.push(`más de ${MAX_CASILLAS} casillas: lo demás no se guarda`);
  return { pintado, avisos };
}

// El de un diseño, ya limpio (null si no hay o no se puede leer)
export function leerPintado(clave, ancho, alto, carpeta = CARPETA_PINTADOS) {
  let crudo;
  try { crudo = JSON.parse(fs.readFileSync(archivoPintado(clave, carpeta), 'utf8')); } catch { return null; }
  const { pintado, avisos } = limpiarPintado(crudo, ancho, alto);
  for (const a of avisos) console.warn(`  Aviso (${clave}.pintado.json): ${a}`);
  return Object.keys(pintado.piezas).length || Object.keys(pintado.paredes).length ? pintado : null;
}

const casillas = (obj) => Object.entries(obj).map(([k, v]) => { const [x, y] = k.split(',').map(Number); return { x, y, v }; });

// Las piezas, con el lienzo del diseño ya dibujado (antes de L.terminar()). Devuelve las casillas pintadas (índices),
// que el dibujo vuelve a poner encima de los pisos prestados (los pavimentos).
export function aplicarPiezas(L, pintado) {
  const hechas = [];
  for (const { x, y, v } of casillas(pintado.piezas)) {
    if (x >= L.ancho || y >= L.alto) continue;
    L.piezas(x, y, [[v]]);
    hechas.push(y * L.ancho + x);
  }
  return hechas;
}

// Las paredes, sobre los bloques del mapa ya terminado (m.bloques: metatile, colisión en los bits 10-11, elevación)
export function aplicarParedes(m, pintado) {
  for (const { x, y, v } of casillas(pintado.paredes)) {
    if (x >= m.ancho || y >= m.alto) continue;
    const k = y * m.ancho + x;
    m.bloques[k] = (m.bloques[k] & ~0x0C00) | (v ? 0x0400 : 0);
  }
}
