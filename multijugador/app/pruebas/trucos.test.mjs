// Pruebas de las mecánicas especiales que se desbloquean jugando (servidor/trucos.mjs): el motor solo ofrece y acepta
// las que tiene cada lado, la historia regala sus objetos clave y las regiones sin historia las dan con medallas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos, T } from '../servidor/combate/datos.mjs';
import { Batalla } from '../servidor/combate/motor.mjs';
import { Azar } from '../servidor/combate/pokemon.mjs';
import { Historia, cargarHistoria } from '../servidor/historia.mjs';
import { trucosDe, TRUCOS, OBJETO_TRUCO, MEDALLAS_TRUCO } from '../servidor/trucos.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DATOS = path.join(AQUI, '..', 'datos');
const HISTORIA = path.join(AQUI, '..', 'historia');
const datos = cargarDatos(path.join(DATOS, 'combate'));
const sin = datos ? false : 'faltan datos/combate (corre el extractor con tu ROM)';
let indice = null;
try { indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')); } catch { /* sin datos */ }
const leer = (f) => JSON.parse(fs.readFileSync(path.join(HISTORIA, f), 'utf8'));

const sp = (n) => datos.especies.findIndex((e) => e?.n === n && e.sel);
const set = (especie, movs, extra = {}) => ({ especie: sp(especie), nivel: 50, movimientos: movs.map((m) => datos.idMov(m)), habilidad: 0, objeto: 0, ...extra });

// Un Venusaur con su megapiedra, un cristal Z y teratipo: puede todo si lo tiene desbloqueado
function pelea(permitidos) {
  const yo = [set('Venusaur', ['Giga Drain', 'Synthesis'], { objeto: datos.idObj('Venusaurite'), tera: T.AGUA })];
  const bt = new Batalla({
    datos, azar: new Azar(3), tipo: 'jugadores',
    lados: [
      { nombre: 'Ana', equipo: yo, ...(permitidos ? { trucosPermitidos: permitidos } : {}) },
      { nombre: 'Beto', equipo: [set('Blissey', ['Soft-Boiled'])] },
    ],
  });
  bt.iniciar();
  return bt;
}

test('motor: sin desbloquear no se ofrece ni se acepta ninguna mecánica', { skip: sin }, () => {
  const bt = pelea([]);
  const p = bt.peticion(0);
  assert.equal(p.mega, null);
  assert.equal(p.z, false);
  assert.equal(p.dinamax, false);
  assert.equal(p.tera, null);
  for (const k of TRUCOS) assert.ok(bt.elegir(0, { tipo: 'mov', i: 0, [k]: true }).error, k);
  // el otro lado (sin lista) sigue pudiendo todo
  assert.equal(bt.peticion(1).dinamax, true);
});

test('motor: solo las desbloqueadas', { skip: sin }, () => {
  const bt = pelea(['tera']);
  const p = bt.peticion(0);
  assert.equal(p.mega, null);
  assert.equal(p.dinamax, false);
  assert.equal(p.tera, T.AGUA);
  assert.ok(bt.elegir(0, { tipo: 'mov', i: 0, mega: true }).error);
  assert.ok(!bt.elegir(0, { tipo: 'mov', i: 0, tera: true }).error);
  // sin lista: todas (de invitado)
  const libre = pelea(null).peticion(0);
  assert.ok(libre.mega && libre.dinamax && libre.tera === T.AGUA);
});

test('trucosDe: en la historia por objetos clave, en una región por medallas y de invitado todas', { skip: sin }, () => {
  const megaaro = datos.idObj(OBJETO_TRUCO.mega), orbe = datos.idObj(OBJETO_TRUCO.tera);
  const historia = { activa: (j) => Boolean(j.cuenta) };
  const conHistoria = { historiaDe: () => historia, proyectoDe: () => null };
  const j = { cuenta: {}, mochila: new Map([[megaaro, 1], [orbe, 1]]) };
  assert.deepEqual(trucosDe(conHistoria, datos, j), ['mega', 'tera']);
  assert.deepEqual(trucosDe(conHistoria, datos, { cuenta: {}, mochila: new Map() }), []);
  // en una región sin historia: Z con 5 medallas, Tera con 6, Dinamax con 7 y mega con 8
  let medallas = 5;
  const region = { historiaDe: () => null, proyectoDe: () => ({ id: 'kanto' }), entrenadores: { medallas: () => Array(medallas).fill('m') } };
  assert.deepEqual(trucosDe(region, datos, {}), ['z']);
  medallas = 8;
  assert.deepEqual(trucosDe(region, datos, {}), TRUCOS);
  medallas = 0;
  assert.deepEqual(trucosDe(region, datos, {}), []);
  // invitado (sin historia ni proyecto)
  assert.equal(trucosDe({ historiaDe: () => null, proyectoDe: () => null }, datos, {}), null);
  assert.deepEqual(Object.values(MEDALLAS_TRUCO).sort(), [5, 6, 7, 8]);
});

test('los objetos clave existen y los regalan Mayab (líderes 5 a 8) y Hoenn (medallas 5 a 8)', { skip: sin }, () => {
  for (const k of TRUCOS) {
    const id = datos.idObj(OBJETO_TRUCO[k]);
    assert.ok(id > 0, OBJETO_TRUCO[k]);
    assert.equal(datos.bolsillo(id), 11, `${OBJETO_TRUCO[k]} es objeto clave`);
  }
  const guion = leer('guion.json');
  const pasos = new Map(guion.capitulos.flatMap((c) => c.pasos).map((p) => [p.id, p]));
  const da = { 'c6-lider': 'z', 'c7-lider': 'tera', 'c9-lider': 'dinamax', 'c10-lider': 'mega' };
  for (const [id, k] of Object.entries(da)) {
    const p = pasos.get(id);
    assert.deepEqual(p.da, [OBJETO_TRUCO[k]], id);
    assert.equal(p.medalla, MEDALLAS_TRUCO[k], id);
    assert.ok(p.gana.some((l) => /pulsa E/i.test(l)), `${id} explica la tecla`);
  }
  const hoenn = leer('hoenn.json');
  for (const k of TRUCOS) assert.ok(hoenn.regalos[MEDALLAS_TRUCO[k]].includes(OBJETO_TRUCO[k]), k);
});

test('historia: las cuentas que ya pasaron por un líder reciben su objeto clave al entrar', { skip: sin || !indice?.mayab ? 'faltan datos de Mayab' : false }, () => {
  const h = new Historia({ log() {}, enviar() {} }, cargarHistoria(HISTORIA, indice, DATOS), datos);
  const j = { cuenta: {}, historia: { ...h.nuevo(), hechos: new Set(['c6-lider', 'c7-lider']) } };
  const ids = h.regalos(j);
  assert.ok(ids.includes(datos.idObj('Z-Power Ring')));
  assert.ok(ids.includes(datos.idObj('Tera Orb')));
  assert.ok(!ids.includes(datos.idObj('Mega Ring')));
  // las Poké Ball del prólogo no se vuelven a dar (no son objeto clave)
  j.historia.hechos.add('c0-pokedex');
  assert.ok(!h.regalos(j).includes(datos.idObj('Poké Ball')));
});
