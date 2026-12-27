// Detalles de la ROM que se añaden a los mapas ya sacados, sin rehacer sus dibujos ni su gente:
//   salvajes: [[casilla, cuántas seguidas]...]  dónde más salen Pokémon salvajes además de la hierba alta (`hierba`): el
//             suelo de las cuevas, la hierba muy alta, la de ceniza, el desierto (las casillas con TILE_FLAG_HAS_ENCOUNTERS)
//   encuentros, encuentrosAgua, encuentrosRoca, encuentrosPesca  sus tablas: caminando, con SURF, al romper una roca
//             con GOLPE ROCA y pescando (10 ranuras: 2 de la CAÑA VIEJA, 3 de la BUENA y 5 de la SUPERCAÑA)
//   celdas    los agujeros del suelo (el MONTE PÍRICO) se pueden pisar: caes al piso de abajo
//   hondas, bucea, sumergido, sube, tapadas  por dónde se BUCEA (herramientas/buceo.mjs)
//   cielo     true al aire libre (pueblos, rutas y el mar, por su tipo en la ROM): desde ahí se puede usar VUELO
//   bici      por dónde solo se pasa en BICI: { lado: [casillas] } (ver pideBici en publico/reglas.js)
//   npcs[]: recorrido, vueltas, trote  los que caminan siempre por el mismo lado (detalleMovimiento en npcs.mjs) y, en
//             Hoenn, los POKéMON que están en el mapa (en Kanto y Johto toda la gente la pone gente.mjs)
// La ROM solo se lee. Se usa al sacar todos los mapas (extraer.mjs) o, con los que ya están:
//   node herramientas/detalles.mjs <rom.gba> [--datos <carpeta>] [--region hoenn]   (sin --region, las tres)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rom } from './rom.mjs';
import { buscarGrupos, leerMapa, comportamiento } from './mapas.mjs';
import { leerTablasSalvajes } from './pokemon.mjs';
import { detalleMovimiento, leerPokemon } from './npcs.mjs';
import { especiesPorGrafico } from './seguidores.mjs';
import { banderasIniciales } from './guiones.mjs';
import { escribirHabitat } from './habitat.mjs';
import { buceoDe, tramosDe, ALGAS } from './buceo.mjs';

// MB_LONG_GRASS, MB_DEEP_SAND, MB_CAVE, MB_INDOOR_ENCOUNTER, MB_ASHGRASS, MB_FOOTPRINTS (la hierba alta va en `hierba`)
const MB_SALVAJES = new Set([0x03, 0x06, 0x08, 0x0B, 0x24, 0x25]);
const MB_AGUJERO = 0x0F;
const AL_AIRE = new Set([1, 2, 3, 6]); // MAP_TYPE_TOWN, CITY, ROUTE y OCEAN_ROUTE (Overworld_MapTypeAllowsTeleportAndFly)
// MB_MUDDY_SLOPE se sube en bici (bajarla se puede a pie); MB_BUMPY_SLOPE y los cuatro raíles, por ningún lado
const MB_BICI = new Map([[0xD0, 2], [0xD1, 0], [0xD3, 0], [0xD4, 0], [0xD5, 0], [0xD6, 0]]);
// Las casetas de los CARRILES DE BICIS: ahí un guion mira si llevas la BICI y si no, te regresa. Se sale sin ella.
// { mapa: [hacia dónde se entra, x, y, y final] } (sus coord events)
const CASETAS = { '29.11': [4, 7, 4, 4], '29.12': [4, 7, 4, 4], '38.106': [3, 6, 10, 14], '38.108': [3, 6, 4, 8] };
// En Hoenn la ROM deja cerrado el carril para todos; aquí se abre con la BICI, y su guarda lo dice
const GUARDA = ['Éste es el CAMINO de BICIS.\fSin BICI no se puede pasar: sigue\npor el camino inferior.', 'En CIUDAD MALVALONA, ANACLETO\nregala una BICI a quien la necesite.'];
const GUARDAS_BICI = new Set(['29.11', '29.12']);
export const REGIONES_DETALLES = ['hoenn', 'kanto', 'johto'];

const CLAVES_BUCEO = ['hondas', 'bucea', 'sumergido', 'sube', 'tapadas'];

function pasosBici(rom, m, id) {
  const r = {}, pon = (dir, x, y) => (r[dir] ??= []).push(y * m.ancho + x);
  for (let y = 0; y < m.alto; y++) for (let x = 0; x < m.ancho; x++) { const dir = MB_BICI.get(comportamiento(rom, m, x, y)); if (dir !== undefined) pon(dir, x, y); }
  const c = CASETAS[id];
  if (c) for (let y = c[2]; y <= c[3]; y++) pon(c[0], c[1], y);
  return r;
}

// datos: el JSON del mapa (se cambia ahí mismo); tablas: leerTablasSalvajes(rom)[id]
export function detallarMapa(rom, m, datos, tablas = {}, { banderas = null, pokemon = null, grupos = null, hay = undefined } = {}) {
  for (const k of ['salvajes', 'encuentrosAgua', 'encuentrosRoca', 'encuentrosPesca', 'bici', 'cielo', ...CLAVES_BUCEO]) delete datos[k];
  if (grupos) Object.assign(datos, buceoDe(rom, grupos, m, hay));
  if (AL_AIRE.has(m.tipo)) datos.cielo = true;
  const bici = pasosBici(rom, m, datos.id);
  if (Object.keys(bici).length) datos.bici = bici;
  if (GUARDAS_BICI.has(datos.id) && datos.npcs?.[0]) datos.npcs[0].textos = GUARDA;
  // en el fondo del mar se camina, y los salvajes (la tabla del agua) salen en las algas
  if (datos.sumergido) tablas = { tierra: tablas.agua };
  const mas = tablas.tierra ? tramosDe(rom, m, datos.sumergido ? ALGAS : MB_SALVAJES) : [];
  if (mas.length) datos.salvajes = mas;
  // los agujeros llevan colisión en la ROM, pero son para caerse (MB_MT_PYRE_HOLE)
  for (const w of datos.warps ?? []) if (w.tipo === 'pisar' && comportamiento(rom, m, w.x, w.y) === MB_AGUJERO) datos.celdas[w.y * m.ancho + w.x] &= 15;
  datos.encuentros = datos.hierba?.length || mas.length ? tablas.tierra ?? null : null;
  if (tablas.agua) datos.encuentrosAgua = tablas.agua;
  if (tablas.roca) datos.encuentrosRoca = tablas.roca;
  if (tablas.pesca) datos.encuentrosPesca = tablas.pesca;
  const n = rom.u8(m.eventos), p = n ? rom.u32(m.eventos + 4) : 0, tipos = new Map();
  for (let k = 0; k < n && rom.esPtr(p); k++) { const e = rom.off(p) + k * 24; tipos.set(rom.u8(e), rom.u8(e + 9)); }
  for (const q of datos.npcs ?? []) {
    if (!q || !tipos.has(q.i) || q.mo) continue;
    const { recorrido, vueltas, trote } = detalleMovimiento(tipos.get(q.i));
    for (const [k, v] of Object.entries({ recorrido, vueltas, trote })) if (v === undefined) delete q[k]; else q[k] = v;
    if (recorrido) q.dir = recorrido[0];
  }
  if (datos.region === 'hoenn' && banderas && pokemon) { // al final, para que los demás no cambien de lugar en la lista
    const ya = (datos.npcs ?? []).filter((q) => !q?.pk);
    datos.npcs = [...ya, ...leerPokemon(rom, m, banderas, pokemon).filter((q) => !ya.some((n) => n?.i === q.i))];
  }
  return datos;
}

export function detallarMapas(rom, carpeta, regiones = REGIONES_DETALLES) {
  const banderas = banderasIniciales(rom);
  let pokemon = null;
  try { pokemon = especiesPorGrafico(JSON.parse(fs.readFileSync(path.join(carpeta, '..', 'combate', 'especies.json'), 'utf8'))); } catch { /* sin combate no hay cómo dibujarlos */ }
  const grupos = buscarGrupos(rom), tablas = leerTablasSalvajes(rom), hay = (id) => fs.existsSync(path.join(carpeta, `${id}.json`)), r = { mapas: 0, tierra: 0, agua: 0, roca: 0, fijos: 0, buceo: 0 };
  for (const f of fs.readdirSync(carpeta)) {
    const id = /^(\d+\.\d+)\.json$/.exec(f)?.[1];
    if (!id) continue;
    const archivo = path.join(carpeta, f), antes = fs.readFileSync(archivo, 'utf8'), datos = JSON.parse(antes);
    if (!regiones.includes(datos.region) || datos.diseno) continue;
    let m;
    try { m = leerMapa(rom, grupos, ...id.split('.').map(Number)); } catch { continue; }
    if (m.ancho !== datos.ancho || m.alto !== datos.alto) continue;
    detallarMapa(rom, m, datos, tablas[id], { banderas, pokemon, grupos, hay });
    r.mapas++; r.tierra += Boolean(datos.salvajes); r.agua += Boolean(datos.encuentrosAgua); r.roca += Boolean(datos.encuentrosRoca); r.buceo += Boolean(datos.bucea || datos.sube);
    r.fijos += (datos.npcs ?? []).filter((q) => q?.recorrido || q?.vueltas || q?.trote).length;
    const texto = JSON.stringify(datos);
    if (texto === antes) continue;
    fs.writeFileSync(`${archivo}.tmp`, texto);
    fs.renameSync(`${archivo}.tmp`, archivo);
  }
  return r;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [ruta] = process.argv.slice(2), opcion = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  if (!ruta || ruta.startsWith('--')) { console.error('uso: node herramientas/detalles.mjs <rom.gba> [--datos <carpeta>] [--region hoenn]'); process.exit(1); }
  const datos = opcion('--datos') ?? fileURLToPath(new URL('../datos/', import.meta.url));
  const r = detallarMapas(new Rom(fs.readFileSync(ruta)), path.join(datos, 'mapas'), opcion('--region') ? [opcion('--region')] : REGIONES_DETALLES);
  const h = escribirHabitat(datos);
  console.log(`Detalles: ${r.mapas} mapas; salvajes fuera de la hierba en ${r.tierra}, con SURF en ${r.agua}, bajo las rocas en ${r.roca}; ${r.fijos} personajes con recorrido fijo; se bucea en ${r.buceo}. Pokédex: ${h.especies} especies en ${h.lugares} lugares.`);
}
