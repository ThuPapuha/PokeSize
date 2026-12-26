// Pone en los mapas de Kanto que ya están en datos/mapas la gente de sus Centros Pokémon y tiendas (la enfermera
// que cura, el dependiente que vende y quienes están con ellos). Quetzal trajo esos mapas de otro juego y su gente
// usa otros graphicsId (desde KANTO_GFX, con sus paletas aparte); antes no se sacaban y Kanto se quedaba sin
// Centros ni tiendas. Los sprites nuevos van al final de datos/npcs.png: no se mueve ninguna fila. Hace lo mismo
// que extraer.mjs --solo-mapas, pero sin volver a sacar todo. Lee la ROM en su lugar (no se copia).
//   node herramientas/npcsKanto.mjs <tu ROM .gba>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rom } from './rom.mjs';
import { buscarGrupos, leerMapa } from './mapas.mjs';
import { HojaNpcs, leerNpcs, KANTO_GFX } from './npcs.mjs';
import { banderasIniciales } from './guiones.mjs';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATOS = path.join(APP, 'datos');

const rutaRom = process.argv[2];
if (!rutaRom) { console.error('Uso: node herramientas/npcsKanto.mjs <tu ROM .gba>'); process.exit(1); }
const rutaIndice = path.join(DATOS, 'indice.json');
const indice = JSON.parse(fs.readFileSync(rutaIndice, 'utf8'));
const rom = new Rom(fs.readFileSync(rutaRom));
const grupos = buscarGrupos(rom);
const banderas = banderasIniciales(rom);

// la hoja de antes, en el mismo orden
const hoja = new HojaNpcs(rom);
(indice.npcs ?? []).forEach((s, k) => {
  if (hoja.sprite(s.g) !== k) throw new Error(`el sprite ${k} (g${s.g}) ya no sale en su fila: vuelve a extraer los mapas`);
});
const antes = hoja.lista.length;

const escribir = (archivo, texto) => { fs.writeFileSync(`${archivo}.tmp`, texto); fs.renameSync(`${archivo}.tmp`, archivo); };
let cambiados = 0, gente = 0, centros = 0, tiendas = 0;
for (const [id, info] of Object.entries(indice.mapas)) {
  if (info.region !== 'kanto') continue;
  const [g, n] = id.split('.').map(Number);
  const m = leerMapa(rom, grupos, g, n);
  const nuevos = leerNpcs(rom, m, banderas, hoja);
  if (!nuevos.some((q) => q.s >= antes && hoja.lista[q.s]?.gfx >= KANTO_GFX)) continue;
  const archivo = path.join(DATOS, 'mapas', `${id}.json`);
  const datos = JSON.parse(fs.readFileSync(archivo, 'utf8'));
  if (JSON.stringify(datos.npcs) === JSON.stringify(nuevos)) continue;
  datos.npcs = nuevos;
  escribir(archivo, JSON.stringify(datos));
  cambiados++;
  gente += nuevos.length;
  if (nuevos.some((q) => q.enfermera)) centros++;
  if (nuevos.some((q) => q.tienda)) tiendas++;
  console.log(`  ${id} ${info.nombre}: ${nuevos.length} NPCs${nuevos.some((q) => q.enfermera) ? ' (Centro Pokémon)' : ''}${nuevos.some((q) => q.tienda) ? ' (tienda)' : ''}`);
}
if (hoja.lista.length > antes) {
  const { img, sprites } = hoja.dibujar();
  escribir(path.join(DATOS, 'npcs.png'), img.png());
  indice.npcs = sprites;
  escribir(rutaIndice, JSON.stringify(indice, null, 1));
}
console.log(`Listo: ${cambiados} mapas de Kanto con ${gente} NPCs (${centros} Centros Pokémon, ${tiendas} tiendas); ${hoja.lista.length - antes} sprites nuevos al final de npcs.png`);
