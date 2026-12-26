// Pruebas de Kanto, Johto y Hoenn sacadas de la ROM (herramientas/regiones.mjs): que estén completas, que cada mapa
// diga su región, que los nombres de Johto salgan de su propia tabla, que las puertas de los tilesets de Rojo Fuego
// se reconozcan y que ninguna puerta ni borde lleve de una región a otra. Necesitan datos/ sacados de tu ROM con
// el extractor nuevo; si no están, se saltan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REGIONES, regionDeGrupo, nombreLugar } from '../herramientas/regiones.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DATOS = path.join(AQUI, '..', 'datos');
let indice = null;
try { indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')); } catch { /* sin datos */ }
const sin = indice?.regiones?.kanto && indice.regiones.johto && indice.regiones.hoenn
  ? false : 'faltan datos/ con las regiones (corre el extractor con tu ROM)';
const memo = new Map();
const mapa = (id) => {
  if (!memo.has(id)) memo.set(id, JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8')));
  return memo.get(id);
};
const deRegion = (clave) => Object.entries(indice.mapas).filter(([, m]) => m.region === clave).map(([id]) => id);

test('cada grupo de mapas es de una sola región y los nombres salen de la tabla de su región', () => {
  assert.equal(regionDeGrupo(0), 'hoenn');
  assert.equal(regionDeGrupo(33), 'hoenn');
  assert.equal(regionDeGrupo(34), 'johto');
  assert.equal(regionDeGrupo(35), 'johto');
  assert.equal(regionDeGrupo(37), 'kanto');
  assert.equal(regionDeGrupo(100), null); // Mayab no es de la ROM
  const vistos = new Set();
  for (const r of Object.values(REGIONES)) for (const g of r.grupos) { assert.ok(!vistos.has(g), `grupo ${g} repetido`); vistos.add(g); }
  const secciones = { principal: ['VILLA RAÍZ'], johto: ['PUEBLO PRIMAVERA'] };
  assert.equal(nombreLugar(secciones, { g: 0, seccion: 0 }), 'VILLA RAÍZ');
  assert.equal(nombreLugar(secciones, { g: 34, seccion: 0 }), 'PUEBLO PRIMAVERA');
  assert.equal(nombreLugar(secciones, { g: 37, seccion: 5 }), null);
});

test('las tres regiones completas, cada una desde su pueblo', { skip: sin }, () => {
  const esperado = { kanto: 'Pueblo Paleta', johto: 'Pueblo Primavera', hoenn: 'Villa Raíz' };
  for (const [clave, nombre] of Object.entries(esperado)) {
    const r = indice.regiones[clave];
    assert.equal(mapa(r.inicio).nombre, nombre);
    assert.equal(mapa(r.inicio).region, clave);
    const ids = deRegion(clave);
    assert.equal(ids.length, r.mapas, `${clave}: el índice y los mapas no cuadran`);
    assert.ok(ids.length > 200, `${clave}: solo ${ids.length} mapas`);
  }
  // lugares que no pueden faltar
  const nombres = (clave) => new Set(deRegion(clave).map((id) => indice.mapas[id].nombre));
  const kanto = nombres('kanto'), johto = nombres('johto'), hoenn = nombres('hoenn');
  for (const n of ['Ciudad Plateada', 'Ciudad Celeste', 'Ciudad Carmín', 'Ciudad Azulona', 'Ciudad Fucsia', 'Isla Canela',
    'Ciudad Azafrán', 'Ciudad Verde', 'Meseta Añil', 'Mt. Moon', 'Torre Pokémon', 'Ruta 25']) assert.ok(kanto.has(n), `Kanto sin ${n}`);
  for (const n of ['Ciudad Malva', 'Pueblo Azalea', 'Ciudad Trigal', 'Ciudad Iris', 'Ciudad Olivo', 'Ciudad Orquídea',
    'Pueblo Caoba', 'Ciudad Endrino', 'Meseta Añil', 'Torre Bellsprout', 'Faro De Olivo', 'Ruta 29']) assert.ok(johto.has(n), `Johto sin ${n}`);
  for (const n of ['Ciudad Petalia', 'Arrecípolis', 'Ciudad Colosalia']) assert.ok(hoenn.has(n), `Hoenn sin ${n}`);
});

test('las puertas de los tilesets de Rojo Fuego se reconocen', { skip: sin }, () => {
  const puertas = (id) => mapa(id).warps.filter((w) => w.tipo === 'puerta').length;
  assert.equal(puertas(indice.regiones.kanto.inicio), 3); // casa, casa del rival y laboratorio
  assert.equal(puertas(indice.regiones.johto.inicio), 4);
  assert.equal(puertas(indice.regiones.hoenn.inicio), 3);
  // y se puede salir de la casa del inicio
  const casa = mapa(indice.regiones.kanto.inicio).warps.find((w) => w.tipo === 'puerta').a;
  assert.ok(mapa(casa).warps.some((w) => w.tipo && w.a === indice.regiones.kanto.inicio), 'no se sale de la casa de Pueblo Paleta');
});

test('ninguna puerta ni borde lleva a otra región', { skip: sin }, () => {
  for (const [id, info] of Object.entries(indice.mapas)) {
    if (!info.region) continue;
    const m = mapa(id);
    assert.equal(m.region, info.region, id);
    for (const w of m.warps) {
      if (!w.tipo || w.a === '*') continue;
      const destino = indice.mapas[w.a.split('@')[0]];
      assert.ok(destino, `${id}: la puerta lleva a ${w.a}, que no se sacó`);
      assert.equal(destino.region, info.region, `${id}: la puerta en ${w.x},${w.y} lleva a ${w.a} (${destino.region})`);
    }
    for (const c of m.conexiones) assert.equal(indice.mapas[c.a]?.region, info.region, `${id}: el borde lleva a ${c.a}`);
  }
});

test('los mapas de Mayab son de Mayab aunque salgan de mapas de Hoenn', { skip: sin || (!indice.mayab && 'sin Mayab') }, () => {
  const mayab = Object.keys(indice.mapas).filter((id) => id.startsWith(`${indice.mayab.grupo}.`));
  assert.ok(mayab.length > 0);
  for (const id of mayab) {
    assert.equal(indice.mapas[id].region, 'mayab', id);
    assert.equal(mapa(id).region, 'mayab', id);
  }
});
