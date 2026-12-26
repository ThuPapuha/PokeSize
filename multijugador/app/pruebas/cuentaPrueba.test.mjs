// La cuenta de prueba (herramientas/cuentaPrueba.mjs): con los datos y los proyectos de verdad, todo hecho en las tres
// regiones (historia, medallas, LIGA, junto al barco del Coliseo), un equipo válido que sabe todas las MO, la mochila
// dentro del límite y la Pokédex completa. Se salta sin datos/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { validarEquipo } from '../servidor/combate/pokemon.mjs';
import { deBits } from '../servidor/social.mjs';
import { armarProgreso, cargarRegiones, REGIONES } from '../herramientas/cuentaPrueba.mjs';
import { puedePisar, prepararMapa } from '../publico/reglas.js';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATOS = path.join(APP, 'datos');
const hay = fs.existsSync(path.join(DATOS, 'combate')) && fs.existsSync(path.join(DATOS, 'indice.json'))
  && REGIONES.every((r) => fs.existsSync(path.join(APP, 'proyectos', `${r}.json`)));

test('la cuenta de prueba: todo hecho en las tres regiones, equipo con todas las MO y mochila llena', { skip: hay ? false : 'faltan datos/ o proyectos/' }, () => {
  const datos = cargarDatos(path.join(DATOS, 'combate'));
  const indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8'));
  const regiones = cargarRegiones(APP);
  const c = armarProgreso({ datos, indice, regiones });
  for (const { id, proyecto, historia } of regiones) {
    const p = c.proyectos[id];
    assert.equal(p.liga, true, `${id}: campeón`);
    assert.equal(p.medallas.length, 8);
    for (const e of proyecto.entrenadores) assert.ok(p.vencidos.includes(e.clave), `${id}: venció a ${e.clave}`);
    if (historia) {
      const pasos = historia.capitulos.flatMap((k) => k.pasos.map((q) => q.id));
      assert.deepEqual(p.historia.hechos, pasos, `${id}: la historia completa`);
      assert.equal(p.historia.cap, historia.capitulos.at(-1).n + 1);
      assert.ok(p.historia.visitados.length > 10);
    }
    // aparece en el muelle, frente al MARINERO del Coliseo, en una casilla que se pisa
    const barco = proyecto.transportes.find((t) => t.clave === 'coliseo-barco');
    assert.equal(p.lugar.mapa, barco.mapa);
    const mapa = prepararMapa(JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${barco.mapa}.json`), 'utf8')));
    assert.ok(puedePisar(mapa, p.lugar.x, p.lugar.y, 0), `${id}: se pisa donde aparece`);
  }
  assert.equal(validarEquipo(datos, c.equipo).error, undefined);
  assert.equal(c.equipo.length, 6);
  assert.ok(c.equipo.every((s) => s.nivel === 100));
  for (const en of ['Cut', 'Rock Smash', 'Strength', 'Surf', 'Waterfall']) assert.ok(c.equipo.some((s) => s.movimientos.includes(datos.idMov(en))), `alguien sabe ${en}`);
  assert.ok(c.caja.length > 0 && c.caja.every((s) => validarEquipo(datos, [s]).error === undefined));
  const mochila = Object.keys(c.mochila).map(Number);
  assert.ok(mochila.length <= 400);
  for (const en of ['Mega Ring', 'Z-Power Ring', 'Dynamax Band', 'Tera Orb', 'Shiny Charm', 'HM01', 'Master Ball']) assert.ok(mochila.includes(datos.idObj(en)), `trae ${en}`);
  assert.equal(c.dinero, 999999);
  const vistos = deBits(c.dex.v);
  assert.ok(datos.especies.every((e, sp) => !e?.sel || vistos.has(sp)), 'la Pokédex completa');
});
