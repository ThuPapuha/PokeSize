// Vitaminas, mentas, chapas, caramelos y teralitos fuera de la pelea, y lo que hace cada Poké Ball
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionViva, datos, especie } from './regionViva.mjs';
import { esMejora, mejorar, topeDe } from '../servidor/mejoras.mjs';
import { validarEquipo, curvaDe, generoDe } from '../servidor/combate/pokemon.mjs';
import { Batalla } from '../servidor/combate/motor.mjs';
import { multiplicador, listaMochila } from '../servidor/combate/objetos.mjs';
import { expParaNivel, NATURALEZAS } from '../publico/crecimiento.js';
import { TIPOS } from '../publico/reglas.js';

const sin = datos ? false : 'faltan datos/', id = (en) => datos.idObj(en), porNombre = (n) => datos.nombresObj?.indexOf?.(n) ?? -1;
const uno = (nombre, nivel, mas = {}) => {
  const sp = especie(nombre), e = datos.especie(sp);
  const r = validarEquipo(datos, [{ especie: sp, nivel, exp: expParaNivel(curvaDe(e), nivel), movimientos: [[...datos.aprende[sp]][0]], habilidad: 0, objeto: 0, tera: e.t[0], naturaleza: 0, ivs: [10, 31, 31, 31, 31, 31], evs: [0, 0, 0, 0, 0, 0], ...mas }]);
  assert.equal(r.error, undefined);
  return r.equipo[0];
};
const usar = (s, en, op = {}) => mejorar(datos, s, typeof en === 'number' ? en : id(en), { quien: 'X', azar: () => 0, ...op });

test('EV, IV y habilidad', { skip: sin }, () => {
  const s = uno('Pikachu', 20);
  assert.deepEqual(usar(s, 'Protein').set.evs, [0, 10, 0, 0, 0, 0]);
  assert.equal(usar(s, 'Kelpsy Berry'), null);
  assert.deepEqual(usar({ ...s, evs: [5, 7, 0, 0, 0, 0] }, 'Kelpsy Berry').set.evs, [5, 0, 0, 0, 0, 0]);
  assert.deepEqual(usar({ ...s, evs: [0, 0, 0, 0, 0, 250] }, 'Carbos').set.evs[5] <= 255, true);
  assert.equal(usar({ ...s, evs: [255, 255, 0, 0, 0, 0] }, 'Iron'), null); // ya no caben más
  assert.deepEqual(usar({ ...s, evs: [9, 8, 7, 6, 5, 4] }, 'Fresh Start Mochi').set.evs, [0, 0, 0, 0, 0, 0]);
  for (const en of ['IV Up', 'IV Max', 'Bottle Cap', 'Gold Bottle Cap']) assert.deepEqual(usar(s, en).set.ivs, [31, 31, 31, 31, 31, 31], en);
  assert.deepEqual(usar({ ...s, ivs: [1, 2, 3, 4, 5, 6] }, 'IV Up').set.ivs, [31, 2, 3, 4, 5, 6]);
  assert.equal(usar({ ...s, ivs: [31, 31, 31, 31, 31, 31] }, 'IV Max'), null);
  assert.equal(usar(s, 'Ability Patch').set.habilidad, 2);
  const a = usar(uno('Machop', 20), 'Ability Capsule'); // dos habilidades normales
  assert.equal(a.set.habilidad, 1);
  assert.match(a.texto, /habilidad de X ahora es/);
  assert.equal(usar(s, 'Ability Capsule'), null); // PIKACHU solo tiene una (y la oculta)
});

test('mentas, teralitos y caramelos', { skip: sin }, () => {
  const s = uno('Pikachu', 20), firme = id('Adamant Mint'), fuego = id('Fire Tera Shard');
  assert.equal(NATURALEZAS[usar(s, firme).set.naturaleza], 'Firme');
  assert.equal(TIPOS[usar(s, fuego).set.tera], 'Fuego');
  assert.equal(usar({ ...s, tera: TIPOS.indexOf('Fuego') }, 'Reset Tera Shard').set.tera, datos.especie(s.especie).t[0]);
  // todas las mentas y los teralitos de los tipos hacen algo
  for (let k = 81; k <= 101; k++) assert.ok(esMejora(datos, k), datos.nombreObj(k));
  for (let k = 776; k <= 793; k++) assert.ok(esMejora(datos, k), datos.nombreObj(k));
  const xl = usar(s, 'Exp. Candy XL');
  assert.ok(xl.set.nivel > 25 && xl.set.exp === s.exp + 30000 && xl.sube);
  assert.equal(usar(uno('Pikachu', 100), 'Exp. Candy XS'), null);
  // el MAXICARAMELO, hasta donde dejan tus medallas
  assert.equal(usar(s, 'Max Candy', { tope: topeDe('hoenn', 2, false) }).set.nivel, 24);
  assert.equal(usar(s, 'Max Candy', { tope: topeDe('hoenn', 0, false) }), null);
  assert.equal(usar(s, 'Max Candy', { tope: topeDe('kanto', 8, true) }).set.nivel, 100);
});

test('desde la mochila: se gasta, y el sexo no cambia con los IV ni la naturaleza', { skip: sin }, async () => {
  const v = regionViva('hoenn');
  if (v.sin) return;
  await v.abrir();
  try {
    const c = await v.conectar('Gimnasta'), { j } = c, m = v.s.juego.mochila;
    const macho = Array.from({ length: 25 }, (_, n) => uno('Pikachu', 20, { ivs: [10, 9, 8, 7, 6, 5], naturaleza: n })).find((s) => generoDe(datos.especie(s.especie), s) !== generoDe(datos.especie(s.especie), { ...s, ivs: [31, 31, 31, 31, 31, 31] }));
    j.equipo = [macho];
    m.sumar(j, id('IV Max'), 1);
    const era = generoDe(datos.especie(macho.especie), macho);
    m.mensaje(j, { t: 'mochila', accion: 'usar', obj: id('IV Max'), i: 0 });
    assert.deepEqual([j.equipo[0].ivs[0], j.mochila.get(id('IV Max')) ?? 0, generoDe(datos.especie(macho.especie), j.equipo[0]), j.equipo[0].genero], [31, 0, era, era]);
    assert.equal(j.cuenta.equipo[0].genero, era);
  } finally { v.s.cerrar(); }
});

test('cada Poké Ball con lo suyo', { skip: sin }, () => {
  const b = (yo, el, lugar) => new Batalla({ datos, lugar, lados: [{ nombre: 'A', equipo: [yo], mochila: new Map([[id('Safari Ball'), 2], [id('Ultra Ball'), 1]]) }, { nombre: 'S', equipo: [el], ia: true, salvaje: true }] });
  const x = (en, yo, el, lugar) => { const q = b(yo, el, lugar); return multiplicador(q, en, q.lados[1].equipo[0]); };
  const pika = uno('Pikachu', 50), oruga = uno('Caterpie', 5), pez = uno('Magikarp', 10);
  assert.equal(x('Level Ball', pika, oruga), 8);
  assert.equal(x('Level Ball', oruga, pika), 1);
  assert.equal(x('Nest Ball', pika, oruga), 3.6);
  assert.deepEqual([x('Dive Ball', pika, pez, { agua: true }), x('Dive Ball', pika, pez)], [3.5, 1]);
  assert.deepEqual([x('Lure Ball', pika, pez, { pesca: true }), x('Lure Ball', pika, pez)], [4, 1]);
  assert.deepEqual([x('Dusk Ball', pika, pez, { oscuro: true }), x('Dusk Ball', pika, pez)], [3, 1]);
  assert.equal(x('Repeat Ball', pika, pez, { atrapados: new Set([pez.especie]) }), 3.5);
  assert.equal(x('Moon Ball', pika, uno('Clefairy', 10)), 4);
  assert.equal(x('Fast Ball', pika, uno('Electrode', 30)), 4);
  assert.deepEqual([x('Beast Ball', pika, uno('Nihilego', 50)), x('Beast Ball', pika, pez)], [5, 0.1]);
  assert.equal(x('Safari Ball', pika, pez), 1.5);
  // las del SAFARI no salen en una pelea normal
  const q = b(pika, pez), lista = (dj) => listaMochila(datos, q.lados[0].mochila, true, dj).map((o) => o.id);
  assert.deepEqual([lista(false).includes(id('Safari Ball')), lista(true).includes(id('Safari Ball')), lista(false).includes(id('Ultra Ball'))], [false, true, true]);
});
