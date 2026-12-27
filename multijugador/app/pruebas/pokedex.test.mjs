// Pruebas de la Pokédex y de los movimientos: dónde vive cada Pokémon (herramientas/habitat.mjs y lugaresDe de
// publico/reglas.js) y la ficha de un movimiento con su descripción de la ROM (fichaMov de publico/movimientos.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { armarHabitat, leerMapas } from '../herramientas/habitat.mjs';
import { lugaresDe } from '../publico/reglas.js';
import { fichaMov, lineaMov } from '../publico/movimientos.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DATOS = path.join(AQUI, '..', 'datos');
const hayMapas = fs.existsSync(path.join(DATOS, 'mapas')) && fs.existsSync(path.join(DATOS, 'habitat.json'));
const hayMovs = fs.existsSync(path.join(DATOS, 'combate', 'movimientos.json'));

// 12 ranuras con una especie en todas menos la última (99 %) y otra en la última (1 %)
const tabla = (sp, otra, min, max) => ({ tasa: 20, ranuras: [...Array(11).fill([min, max, sp]), [min, max, otra]] });

test('dónde vive: un lugar por nombre y región (la probabilidad más alta y todos sus niveles), de la región en orden', () => {
  const h = armarHabitat([
    { nombre: 'Cueva Prueba', region: 'hoenn', encuentros: tabla(41, 74, 6, 8) },
    { nombre: 'Cueva Prueba', region: 'hoenn', encuentros: tabla(74, 41, 10, 12) }, // otro piso de la misma cueva
    { nombre: 'Ruta 1', region: 'kanto', encuentros: tabla(16, 41, 2, 4) },
    { nombre: 'Periférico', region: 'mayab', encuentros: tabla(41, 16, 3, 5) },
    { nombre: 'Pueblo', region: 'hoenn' }, // sin hierba
    { nombre: 'Mala', region: 'hoenn', encuentros: { tasa: 20, ranuras: [[1, 2, 3]] } },
  ]);
  assert.deepEqual(h.lugares, [['Cueva Prueba', 'hoenn'], ['Ruta 1', 'kanto'], ['Periférico', 'mayab']]);
  // Zubat (41): Mayab primero, luego Hoenn (99 % en un piso, 1 % en el otro: 99 % y todos sus niveles), luego Kanto; cada ranura varía 5
  assert.deepEqual(h.especies[41], [[2, 99, 2, 6], [0, 99, 5, 13], [1, 1, 1, 5]]);
  assert.deepEqual(h.especies[74], [[0, 99, 5, 13]]);
  assert.deepEqual(Object.keys(h.especies), ['16', '41', '74']);
  // la Pokédex junta las formas de un número (aquí, 16 y 41 como si fueran formas)
  // (16 sale en Mayab al 1 % y en Kanto al 99 %; 41, en las tres): un lugar una vez, con lo mejor de las dos
  assert.deepEqual(lugaresDe(h, [16, 41]).map((l) => [l.nombre, l.region, l.prob, l.min, l.max]),
    [['Periférico', 'mayab', 99, 2, 6], ['Ruta 1', 'kanto', 99, 1, 5], ['Cueva Prueba', 'hoenn', 99, 5, 13]]);
  assert.deepEqual(lugaresDe(h, [999]), []);
  assert.deepEqual(lugaresDe(null, [41]), []);
  assert.deepEqual(lugaresDe({ lugares: [], especies: { 41: [[5, 10, 1, 2], 'x'] } }, [41]), []); // datos rotos: nada
});

test('dónde vive: datos/habitat.json está al día con los mapas extraídos', { skip: !hayMapas && 'faltan datos/mapas (corre el extractor)' }, () => {
  const guardado = JSON.parse(fs.readFileSync(path.join(DATOS, 'habitat.json'), 'utf8'));
  assert.deepEqual(guardado, armarHabitat(leerMapas()), 'corre node herramientas/habitat.mjs');
  assert.ok(Object.keys(guardado.especies).length > 300);
  const regiones = new Set(guardado.lugares.map(([, r]) => r));
  for (const r of ['hoenn', 'johto', 'kanto', 'mayab']) assert.ok(regiones.has(r), `sin lugares de ${r}`);
});

test('movimientos: su ficha (clase, potencia, precisión, prioridad, contacto) y la línea de ayuda del combate', () => {
  const placaje = { n: 'Placaje', t: 0, c: 0, p: 40, a: 100, pp: 35, pr: 0, f: 1, d: 'Carga al rival con un\nplacaje de cuerpo completo.' };
  assert.deepEqual(fichaMov(placaje), {
    nombre: 'Placaje', clase: 'Físico', potencia: '40', precision: '100 %', pp: 35, prioridad: null, contacto: true,
    descripcion: 'Carga al rival con un placaje de cuerpo completo.',
  });
  assert.equal(lineaMov(placaje), 'Placaje (Físico · Pot. 40 · Prec. 100 %): Carga al rival con un placaje de cuerpo completo.');
  const rapido = { n: 'Ataque Rápido', c: 0, p: 40, a: 100, pr: 1, f: 1, d: 'Siempre golpea primero.' };
  assert.match(lineaMov(rapido), /Prioridad \+1/);
  const danza = { n: 'Danza Espada', c: 2, p: 0, a: 0, pr: 0, f: 1 };
  assert.deepEqual([fichaMov(danza).potencia, fichaMov(danza).precision, fichaMov(danza).contacto], ['—', '—', false]);
  assert.equal(lineaMov(danza), 'Danza Espada (Estado · Pot. — · Prec. —)');
  assert.equal(fichaMov(null), null);
  assert.equal(fichaMov({ n: 'X'.repeat(40), d: 'y'.repeat(400) }).descripcion.length, 160);
});

test('movimientos: todos traen la descripción de la ROM (dos renglones a lo más)', { skip: !hayMovs && 'falta datos/combate (corre el extractor)' }, () => {
  const lista = JSON.parse(fs.readFileSync(path.join(DATOS, 'combate', 'movimientos.json'), 'utf8'));
  const sin = lista.map((m, id) => (id && !m?.d ? id : null)).filter((x) => x !== null);
  assert.deepEqual(sin, [], 'sin descripción');
  for (const m of lista.slice(1)) assert.ok(m.d.split('\n').length <= 3 && m.d.length <= 120, `${m.n}: ${m.d}`);
  assert.equal(lista[1].d, 'Golpea al rival con\npatas delanteras o cola.'); // Destructor
});
