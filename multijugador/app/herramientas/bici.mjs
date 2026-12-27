// La BICI del juego sin quien la lleva: datos/interfaz/bici.png, 9 cuadros de 32x32 en el orden de los que caminan
// (abajo, arriba, lado y dos pedaleos de cada uno). Encima va tu personaje de la cintura para arriba (publico/juego.js),
// así sirve para todos, también los que uno arma. Sale de los sprites del protagonista en la BICI DE CARRERAS
// (OBJ_EVENT_GFX_RIVAL_BRENDAN_MACH_BIKE): se le quita a él y se queda la bici con sus piernas. La ROM solo se lee.
//   node herramientas/bici.mjs <tu ROM .gba> [--datos carpeta]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Imagen, Rom, leerPaleta, dibujarTile } from './rom.mjs';
import { HojaNpcs } from './npcs.mjs';

const GRAFICO = 101, CUADROS = 9, LADO = 32;
// Qué pixeles de cada cuadro son de la bici (de lado también el manubrio, que va más arriba)
const esBici = (f, x, y) => ([2, 7, 8].includes(f) ? y >= 24 || (y >= 20 && x <= (y === 23 ? 11 : 10)) : y >= ([1, 5, 6].includes(f) ? 25 : 23));

export function extraerBici(rom) {
  const hoja = new HojaNpcs(rom), o = hoja.info(GRAFICO);
  if (o < 0 || rom.s16(o + 8) !== LADO || rom.s16(o + 10) !== LADO || !hoja.t.paletas.has(rom.u16(o + 2))) return null;
  const imgs = rom.off(rom.u32(o + 0x1C)), pal = leerPaleta(rom, hoja.t.paletas.get(rom.u16(o + 2))), img = new Imagen(LADO * CUADROS, LADO);
  for (let f = 0; f < CUADROS; f++) {
    const p = rom.u32(imgs + f * 8);
    if (!rom.esPtr(p) || rom.u16(imgs + f * 8 + 4) !== 512) return null;
    for (let t = 0; t < 16; t++) dibujarTile(img, rom.b, rom.off(p) + t * 32, pal, f * LADO + (t % 4) * 8, (t >> 2) * 8, 0, 0);
    for (let y = 0; y < LADO; y++) for (let x = 0; x < LADO; x++) if (!esBici(f, x, y)) img.px.fill(0, (y * LADO * CUADROS + f * LADO + x) * 4, (y * LADO * CUADROS + f * LADO + x) * 4 + 4);
  }
  return img;
}

// Escribe el dibujo y lo anota en el índice (lo guarda quien llama). true si salió
export function escribirBici(rom, indice, datos) {
  const img = extraerBici(rom), destino = path.join(datos, 'interfaz', 'bici.png');
  indice.bici = Boolean(img);
  if (!img) return false;
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(`${destino}.tmp`, img.png());
  fs.renameSync(`${destino}.tmp`, destino);
  return true;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [ruta, ...mas] = process.argv.slice(2);
  if (!ruta) { console.error('Uso: node herramientas/bici.mjs <tu ROM .gba> [--datos carpeta]'); process.exit(1); }
  const datos = mas[0] === '--datos' && mas[1] ? path.resolve(mas[1]) : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'datos');
  const rutaIndice = path.join(datos, 'indice.json'), indice = JSON.parse(fs.readFileSync(rutaIndice, 'utf8'));
  const bien = escribirBici(new Rom(fs.readFileSync(ruta)), indice, datos);
  fs.writeFileSync(`${rutaIndice}.tmp`, JSON.stringify(indice, null, 1));
  fs.renameSync(`${rutaIndice}.tmp`, rutaIndice);
  console.log(bien ? 'BICI: sprite listo' : 'BICI: el sprite no está donde se esperaba (se anda en ella sin dibujo)');
}
