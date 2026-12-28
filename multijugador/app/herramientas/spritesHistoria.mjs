// Pone al final de datos/npcs.png los sprites de la ROM que piden los personajes de las historias de las regiones
// (historia/<región>.json, actores con g: el graphicsId de la ROM, como los legendarios encadenados), sin mover las
// filas que ya estaban: la hoja se vuelve a dibujar con los mismos sprites en el mismo orden y los nuevos al final.
// herramientas/extraer.mjs hace lo mismo al sacar los mapas (graficosHistorias), así que no se pierden al volver a
// extraer. Lee la ROM en su lugar (no se copia).
//   node herramientas/spritesHistoria.mjs <tu ROM .gba>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rom } from './rom.mjs';
import { HojaNpcs } from './npcs.mjs';
import { GRAFICOS_FRENTE } from './frente.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(AQUI, '..');

// Los que ponen los acertijos (herramientas/acertijos.mjs): las estatuas de ALGARIA
export const GRAFICOS_ACERTIJOS = [224, ...GRAFICOS_FRENTE];

// Los graphicsId que usan los actores de historia/*.json (menos guion.json, que es Mayab)
export function graficosHistorias(carpeta = path.join(APP, 'historia')) {
  const g = new Set(GRAFICOS_ACERTIJOS);
  let archivos = [];
  try { archivos = fs.readdirSync(carpeta).filter((f) => f.endsWith('.json') && !['guion.json', 'mundo.json'].includes(f)); } catch { return []; }
  for (const f of archivos.sort()) {
    try {
      const h = JSON.parse(fs.readFileSync(path.join(carpeta, f), 'utf8'));
      for (const id of h.graficos ?? []) if (Number.isInteger(id)) g.add(id);
      for (const a of Object.values(h.actores ?? {})) if (Number.isInteger(a?.g) && a.g >= 0 && a.g <= 0xFFFF) g.add(a.g);
    } catch { /* uno roto no tapa a los demás */ }
  }
  return [...g].sort((a, b) => a - b);
}

// La hoja de antes (sus graphicsId en orden) con los nuevos al final: { img, sprites, nuevos }
export function hojaConHistorias(rom, antes, extra) {
  const hoja = new HojaNpcs(rom);
  antes.forEach((s, k) => {
    if (hoja.sprite(s.g) !== k) throw new Error(`el sprite ${k} (g${s.g}) ya no sale en su fila: vuelve a extraer los mapas`);
  });
  const nuevos = [];
  for (const g of extra) {
    const ya = hoja.lista.length;
    const i = hoja.sprite(g);
    if (i >= ya) nuevos.push(g);
    else if (i < 0) console.warn(`  Aviso: la ROM no tiene un sprite que se pueda dibujar con el graphicsId ${g}`);
  }
  const { img, sprites } = hoja.dibujar();
  return { img, sprites, nuevos };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rutaRom = process.argv[2];
  if (!rutaRom) { console.error('Uso: node herramientas/spritesHistoria.mjs <tu ROM .gba>'); process.exit(1); }
  const DATOS = path.join(APP, 'datos');
  const indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8'));
  const antes = Array.isArray(indice.npcs) ? indice.npcs : [];
  if (antes.some((s) => !Number.isInteger(s?.g))) { console.error('La hoja de NPCs es vieja (sin graphicsId): vuelve a extraer los mapas.'); process.exit(1); }
  const rom = new Rom(fs.readFileSync(rutaRom));
  const { img, sprites, nuevos } = hojaConHistorias(rom, antes, graficosHistorias());
  if (!nuevos.length) { console.log('La hoja de NPCs ya tiene los sprites de las historias.'); process.exit(0); }
  const png = path.join(DATOS, 'npcs.png');
  fs.writeFileSync(`${png}.tmp`, img.png());
  fs.renameSync(`${png}.tmp`, png);
  indice.npcs = sprites;
  const ruta = path.join(DATOS, 'indice.json');
  fs.writeFileSync(`${ruta}.tmp`, JSON.stringify(indice, null, 1));
  fs.renameSync(`${ruta}.tmp`, ruta);
  console.log(`Hoja de NPCs: ${nuevos.length} sprites nuevos al final (${nuevos.map((g) => `g${g}`).join(', ')}); ahora son ${sprites.length}.`);
}
