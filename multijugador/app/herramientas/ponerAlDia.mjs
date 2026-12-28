// Pone al día datos/ con todo lo que piden las historias de Hoenn, Kanto y Johto, en el orden que toca. Va después del
// extractor completo (extraer.mjs, la primera vez) o solo, cuando la app cambia y datos/ ya está hecho: tarda un minuto y
// no vuelve a sacar los mapas ni la música de siempre. La ROM solo se lee.
//   node herramientas/ponerAlDia.mjs <rom.gba>
//
// El orden importa: las escenas necesitan los sprites y los mapas ya completos, y la gente, saber quién pelea en las escenas.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const PASOS = [
  ['extraer.mjs', '--solo-nuevos'], // los mapas que se agregaron a las regiones
  ['spritesHistoria.mjs'], // los sprites que piden las historias, al final de datos/npcs.png
  ['extraer.mjs', '--solo-combate'], // especies, movimientos, objetos, la ventana de pelea y los entrenadores de frente
  ['extraer.mjs', '--solo-seguidores'], // los POKéMON chiquitos
  ['extraer.mjs', '--solo-cambiados'], // los mapas que la ROM cambia con la historia
  ['detalles.mjs'], // salvajes de cuevas y agua, recorridos, agujeros
  ['acertijos.mjs'], // interruptores, hielo, flechas, puertas giratorias... de los gimnasios y las cuevas
  ['cinematicas.mjs'], // las escenas
  ['gente.mjs'], // la gente de Kanto y Johto en cada momento
  ['entrenadoresRom.mjs'], // sus entrenadores (los escribe en proyectos/)
  ['hallazgos.mjs'], // objetos, bayas, regalos y tiendas
  ['concursos.mjs'], // los CONCURSOS POKéMON y la LICUABAYAS
  ['frente.mjs'], // el FRENTE BATALLA y las TIENDAS DE BATALLA
  ['extraer.mjs', '--solo-audio'], // lo que suena en las escenas
];

function main() {
  const rom = process.argv[2];
  if (!rom || !fs.existsSync(rom)) { console.error('Uso: node herramientas/ponerAlDia.mjs "C:\\ruta\\a\\PokemonQuetzal.gba"'); process.exit(1); }
  for (const [i, [guion, ...mas]] of PASOS.entries()) {
    console.log(`\n[${i + 1}/${PASOS.length}] ${guion} ${mas.join(' ')}`);
    const r = spawnSync(process.execPath, [path.join(AQUI, guion), rom, ...mas], { stdio: 'inherit' });
    if (r.status !== 0) { console.error(`Se detuvo en ${guion}: corrige eso y vuelve a correrlo.`); process.exit(1); }
  }
  console.log('\nListo: datos/ al día. Reinicia el servidor para que los use.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
