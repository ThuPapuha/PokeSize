// Pruebas de los Pokémon de la zona: el resumen que enseña el panel (publico/reglas.js resumenSalvajes) con una
// tabla inventada, y que cuadre con lo que de verdad sacan el servidor (salvaje) y los mapas extraídos de tu ROM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resumenSalvajes, probEncuentro, rangoNivel, NIVELES_SALVAJE, PESOS_RANURA } from '../publico/reglas.js';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { Azar, salvaje } from '../servidor/combate/pokemon.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DATOS = path.join(AQUI, '..', 'datos');
const datos = cargarDatos(path.join(DATOS, 'combate'));
const sin = datos ? false : 'faltan datos/combate (corre el extractor con tu ROM)';
const mapa = (id) => JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8'));

// 12 ranuras: la especie 5 en dos (20 + 1 %), la 7 en las demás
const TABLA = { tasa: 20, ranuras: [[2, 3, 5], [4, 4, 7], [2, 2, 7], [3, 5, 7], [2, 2, 7], [2, 2, 7], [6, 6, 7], [2, 2, 7], [2, 2, 7], [2, 2, 7], [9, 9, 5], [2, 2, 8]] };

test('el resumen junta las ranuras de cada especie, de la más común a la más rara, con sus niveles', () => {
  assert.deepEqual(PESOS_RANURA.reduce((a, b) => a + b, 0), 100);
  assert.deepEqual(resumenSalvajes(TABLA), [
    { especie: 7, prob: 78, min: 1, max: 8 },
    { especie: 5, prob: 21, min: 1, max: 11 },
    { especie: 8, prob: 1, min: 1, max: 5 },
  ]);
  // fuera de la historia: los que saldrían por debajo de tu primer Pokémon salen a su nivel ±2
  assert.deepEqual(resumenSalvajes(TABLA, 20).map((s) => [s.especie, s.min, s.max]), [[7, 18, 22], [5, 18, 22], [8, 18, 22]]);
  assert.deepEqual(resumenSalvajes(TABLA, 4).find((s) => s.especie === 5), { especie: 5, prob: 21, min: 2, max: 11 });
  assert.equal(Math.round(probEncuentro(20) * 1000) / 10, 11.1);
  // tablas que no sirven: sin nada
  for (const mala of [null, { tasa: 20, ranuras: [] }, { tasa: 20, ranuras: [...TABLA.ranuras.slice(1), [0, 2, 5]] }, { tasa: 20, ranuras: [...TABLA.ranuras.slice(1), [3, 2, 5]] }]) {
    assert.deepEqual(resumenSalvajes(mala), []);
  }
});

test('los salvajes varían de nivel: cada ranura, al menos 5 niveles alrededor del suyo', () => {
  assert.deepEqual([[2, 2], [3, 3], [2, 3], [7, 9], [20, 20], [5, 9], [25, 30], [100, 100], [1, 1]].map(([a, b]) => rangoNivel(a, b)),
    [[1, 5], [1, 5], [1, 5], [6, 10], [18, 22], [5, 9], [25, 30], [96, 100], [1, 5]]);
  for (let min = 1; min <= 100; min++) for (let max = min; max <= 100; max++) {
    const [lo, hi] = rangoNivel(min, max);
    assert.ok(lo >= 1 && hi <= 100 && lo <= min && hi >= max && hi - lo + 1 >= NIVELES_SALVAJE, `${min}-${max}: ${lo}-${hi}`);
  }
});

test('el panel dice lo mismo que sale en la hierba: probabilidades y niveles del servidor', { skip: sin }, () => {
  const tabla = mapa('0.16').encuentros; // Ruta 101
  for (const guia of [0, 3, 30]) {
    const resumen = resumenSalvajes(tabla, guia);
    const azar = new Azar(1234 + guia), visto = new Map(), N = 20000;
    for (let k = 0; k < N; k++) {
      const s = salvaje(datos, tabla, azar, guia).set;
      const v = visto.get(s.especie) ?? { n: 0, min: 100, max: 0 };
      v.n++; v.min = Math.min(v.min, s.nivel); v.max = Math.max(v.max, s.nivel);
      visto.set(s.especie, v);
    }
    assert.deepEqual([...visto.keys()].sort((a, b) => a - b), resumen.map((s) => s.especie).sort((a, b) => a - b), `guía ${guia}: las mismas especies`);
    for (const s of resumen) {
      const v = visto.get(s.especie);
      assert.ok(Math.abs((100 * v.n) / N - s.prob) < 1.2, `guía ${guia}, especie ${s.especie}: ${(100 * v.n) / N} % y el panel dice ${s.prob} %`);
      assert.ok(v.min >= s.min && v.max <= s.max, `guía ${guia}, especie ${s.especie}: niveles ${v.min}-${v.max} fuera de ${s.min}-${s.max}`);
      if (s.prob >= 10) assert.deepEqual([v.min, v.max], [s.min, s.max], `guía ${guia}, especie ${s.especie}: salen todos los niveles que dice`);
    }
  }
});

test('cada mapa con hierba y Pokémon tiene un resumen que suma 100 % y especies que existen', { skip: sin }, () => {
  const carpeta = path.join(DATOS, 'mapas');
  let conPokemon = 0;
  for (const f of fs.readdirSync(carpeta).filter((x) => x.endsWith('.json'))) {
    const m = JSON.parse(fs.readFileSync(path.join(carpeta, f), 'utf8'));
    if (!m.encuentros?.ranuras?.length) continue;
    const r = resumenSalvajes(m.encuentros);
    assert.ok(r.length, `${f} (${m.nombre}): su tabla no sirve`);
    assert.equal(r.reduce((a, s) => a + s.prob, 0), 100, f);
    for (const s of r) assert.ok(datos.especie(s.especie), `${f}: la especie ${s.especie} no existe`);
    conPokemon++;
  }
  assert.ok(conPokemon > 50, `solo ${conPokemon} mapas con Pokémon`);
});

test('UNOWN sale con cualquiera de sus 28 letras', { skip: sin }, () => {
  const tabla = { tasa: 20, ranuras: Array.from({ length: 12 }, () => [5, 5, 201]) }, azar = new Azar(7), letras = new Set();
  for (let k = 0; k < 1500; k++) letras.add(salvaje(datos, tabla, azar).set.especie);
  assert.equal(letras.size, 28);
  assert.ok(letras.has(201) && [...letras].every((sp) => datos.especie(sp).num === 201));
});
