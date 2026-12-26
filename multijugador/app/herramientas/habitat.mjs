// Dónde sale cada Pokémon salvaje, para la Pokédex: junta las tablas de encuentros de todos los mapas extraídos
// (datos/mapas/*.json: la hierba alta, las cuevas, el agua y las rocas de cada lugar, de la ROM; los de Mayab, de historia/mayab.json) y escribe
// datos/habitat.json:
//   { lugares: [[nombre, región], ...], especies: { "<especie>": [[lugar, prob %, nivel mín, nivel máx], ...] } }
// Los mapas con el mismo nombre y región (los pisos de una cueva, las partes de una ruta) cuentan como un lugar:
// la probabilidad más alta y todos sus niveles. Cada especie va de su lugar más fácil al más difícil.
// Lo corren el extractor y mayab.mjs al terminar; también solo:  node herramientas/habitat.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resumenSalvajes } from '../publico/reglas.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DATOS = path.join(AQUI, '..', 'datos');
export const ORDEN_REGIONES = ['mayab', 'hoenn', 'johto', 'kanto'];

// mapas: los JSON de los mapas ({ nombre, region, encuentros })
export function armarHabitat(mapas) {
  const lugares = [], porClave = new Map(), especies = new Map();
  for (const m of mapas) {
    // caminando, con SURF y bajo las rocas
    const lista = [m?.encuentros, m?.encuentrosAgua, m?.encuentrosRoca].flatMap((t) => resumenSalvajes(t));
    if (!lista.length) continue;
    const nombre = typeof m.nombre === 'string' && m.nombre.trim() ? m.nombre.trim() : '¿?';
    const region = typeof m.region === 'string' ? m.region : '';
    const clave = `${region}|${nombre}`;
    if (!porClave.has(clave)) { porClave.set(clave, lugares.length); lugares.push([nombre, region]); }
    const lugar = porClave.get(clave);
    for (const { especie, prob, min, max } of lista) {
      if (!especies.has(especie)) especies.set(especie, new Map());
      const aqui = especies.get(especie), antes = aqui.get(lugar);
      if (antes) { antes[1] = Math.max(antes[1], prob); antes[2] = Math.min(antes[2], min); antes[3] = Math.max(antes[3], max); }
      else aqui.set(lugar, [lugar, prob, min, max]);
    }
  }
  const region = (i) => { const k = ORDEN_REGIONES.indexOf(lugares[i][1]); return k < 0 ? ORDEN_REGIONES.length : k; };
  const salida = {};
  for (const [especie, aqui] of [...especies].sort((a, b) => a[0] - b[0])) {
    salida[especie] = [...aqui.values()].sort((a, b) => region(a[0]) - region(b[0]) || a[2] - b[2] || b[1] - a[1] || lugares[a[0]][0].localeCompare(lugares[b[0]][0], 'es'));
  }
  return { lugares, especies: salida };
}

export function leerMapas(carpeta = path.join(DATOS, 'mapas')) {
  return fs.readdirSync(carpeta).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(carpeta, f), 'utf8')));
}

// Escribe datos/habitat.json (a un temporal y luego se reemplaza). Devuelve cuántas especies y lugares.
export function escribirHabitat(datos = DATOS) {
  const h = armarHabitat(leerMapas(path.join(datos, 'mapas')));
  const destino = path.join(datos, 'habitat.json');
  fs.writeFileSync(`${destino}.tmp`, JSON.stringify(h));
  fs.renameSync(`${destino}.tmp`, destino);
  return { especies: Object.keys(h.especies).length, lugares: h.lugares.length };
}

if (process.argv[1]?.endsWith('habitat.mjs')) {
  const r = escribirHabitat();
  console.log(`habitat.json: ${r.especies} especies en ${r.lugares} lugares`);
}
