// Lo que la ROM hace con algunos personajes: recorridos fijos, girar en redondo, copiar tus pasos; dónde salen
// Pokémon salvajes además de la hierba alta; y las parejas de entrenadores (combate doble contra la IA).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepararMapa, salvajesEn, resumenSalvajes, probEncuentro } from '../publico/reglas.js';
import { Npcs } from '../servidor/npcs.mjs';
import { detalleMovimiento, movimiento } from '../herramientas/npcs.mjs';
import { movimientoFijo } from '../servidor/proyectos.mjs';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { BatallaDoble } from '../servidor/combate/dobles.mjs';
import { Azar } from '../servidor/combate/pokemon.mjs';
import { equipoDe, mochilaDe } from '../servidor/entrenadores.mjs';

const DATOS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'datos');

function campo(npc, extra = {}) {
  const m = prepararMapa({ id: 'x', ancho: 12, alto: 12, celdas: Array(144).fill(3), puertas: [], warps: [], npcs: [{ x: 5, y: 5, e: 3, s: 0, dir: 1, textos: [], ...npc }], ...extra });
  const juego = { mapas: new Map([['x', m]]), jugadores: new Map(), mapaDe: () => m, difundirEn() {}, enviar() {}, historiaDe: () => null };
  const n = new Npcs(juego);
  n.cerrar();
  return { m, n, juego, s: n.de(m)[0] };
}
const anda = ({ m, n, s }, veces) => Array.from({ length: veces }, (_, k) => { s.proximo = 0; n.seguirRecorrido(m, n.de(m), 0, s, 1000 + k * 300); return `${s.x},${s.y}`; });

test('los que van y vienen llegan a su límite y regresan a su casilla, sin parar', () => {
  assert.deepEqual(detalleMovimiento(0x19), { recorrido: [2, 1] });
  const c = campo({ mov: 'pasear', recorrido: [2, 1], rx: 1, ry: 3 });
  assert.deepEqual(anda(c, 8), ['5,4', '5,3', '5,2', '5,3', '5,4', '5,5', '5,4', '5,3']);
});

test('las rutas de cuatro lados cierran la vuelta como en la ROM', () => {
  // MOVEMENT_TYPE_WALK_SEQUENCE_UP_RIGHT_DOWN_LEFT: un cuadrado; _RIGHT_LEFT_DOWN_UP: a un lado, de regreso, y abajo
  assert.deepEqual(detalleMovimiento(0x31).recorrido, [2, 4, 1, 3]);
  assert.deepEqual(anda(campo({ mov: 'pasear', recorrido: [2, 4, 1, 3], rx: 2, ry: 2 }), 9), ['5,4', '5,3', '6,3', '7,3', '7,4', '7,5', '6,5', '5,5', '5,4']);
  assert.deepEqual(anda(campo({ mov: 'pasear', recorrido: [4, 3, 1, 2], rx: 1, ry: 1 }), 5), ['6,5', '5,5', '5,6', '5,5', '6,5']);
  for (let t = 0x1D; t <= 0x34; t++) assert.deepEqual([...detalleMovimiento(t).recorrido].sort(), [1, 2, 3, 4]);
  assert.equal(movimiento(0x31).dir, 2);
});

test('los que copian tus pasos te siguen mientras estás cerca y luego vuelven a su lugar', () => {
  const j = { id: 1, mapa: 'x', x: 5, y: 9 };
  const c = campo({ mov: 'quieto', imita: 'contra', hierba: true, dir: 1 }, { hierba: Array.from({ length: 144 }, (_, i) => i) });
  c.juego.jugadores.set(1, j);
  c.n.imitar(j, 2); // subes: él baja (MOVEMENT_TYPE_COPY_PLAYER_OPPOSITE)
  assert.deepEqual([c.s.x, c.s.y, c.s.dir], [5, 6, 1]);
  c.n.imitar(j, 2); // su rango es de una casilla
  assert.deepEqual([c.s.x, c.s.y], [5, 6]);
  c.n.imitar(j, 4);
  assert.deepEqual([c.s.x, c.s.y, c.s.dir], [4, 6, 3]);
  j.mapa = 'otro';
  c.n.soltar(c.m, 0, c.s, performance.now());
  assert.deepEqual([c.s.x, c.s.y], [5, 5]);
});

test('un proyecto solo acepta movimientos que existen', () => {
  assert.deepEqual(movimientoFijo({ recorrido: [2, 1], vueltas: 1 }, 'pasear'), { recorrido: [2, 1] });
  assert.deepEqual(movimientoFijo({ recorrido: [2, 9], imita: 'igual', disfraz: 'arbol', trote: 7 }, 'quieto'), { imita: 'igual', disfraz: 'arbol' });
  assert.deepEqual(movimientoFijo({ vueltas: -1 }, 'mirar'), { vueltas: -1 });
});

test('salvajes en cuevas y en el agua, con su propia tabla', () => {
  const tierra = { tasa: 10, ranuras: Array(12).fill([5, 6, 41]) }, agua = { tasa: 4, ranuras: Array(5).fill([20, 30, 72]) };
  const m = prepararMapa({ ancho: 10, alto: 2, celdas: Array(20).fill(3), salvajes: [[3, 4]], encuentros: tierra, encuentrosAgua: agua, cascadas: [9] });
  assert.equal(salvajesEn(m, 2, 0), null);
  assert.equal(salvajesEn(m, 3, 0).tabla, tierra);
  assert.equal(salvajesEn(m, 6, 0).tabla, tierra);
  assert.equal(salvajesEn(m, 7, 0), null);
  assert.equal(salvajesEn(m, 0, 0, true).tabla, agua);
  assert.equal(salvajesEn(m, 9, 0, true), null); // en la cascada no
  assert.deepEqual(resumenSalvajes(agua).map((s) => s.prob), [100]);
  assert.ok(Math.abs(probEncuentro(4) - 64 / 2880) < 1e-9);
});

test('una pareja de entrenadores pelea en dobles y piensa sola', { skip: fs.existsSync(path.join(DATOS, 'combate')) ? false : 'faltan datos' }, () => {
  const datos = cargarDatos(path.join(DATOS, 'combate'));
  const set = (especie, nivel) => ({ especie, nivel });
  for (let s = 1; s <= 25; s++) {
    const rival = equipoDe(datos, { ruta: `par-${s}`, nombre: 'GEMELAS A y B', doble: true, equipo: { sets: [set(311, 22), set(312, 22), set(133, 20)] } }, null);
    const mio = equipoDe(datos, { ruta: `yo-${s}`, equipo: { sets: [set(25, 24), set(133, 24), set(1, 24)] } }, null);
    assert.equal(rival.doble, true);
    const b = new BatallaDoble({ datos, azar: new Azar(s), tipo: 'entrenador', lados: [
      { nombre: 'YO', equipo: mio.sets, mochila: new Map(mochilaDe(datos, 5)) },
      { nombre: rival.nombre, equipo: rival.sets, ia: true, entrenador: true, trucos: {} }] });
    const textos = [...b.iniciar()];
    assert.deepEqual(b.espera, [0]);
    const exp = b.lados[0].equipo.map((p) => p.exp);
    let turnos = 0;
    while (b.fase !== 'fin' && turnos++ < 400) {
      const pide = b.peticion(0);
      assert.ok(pide, `semilla ${s}: siempre hay algo que elegir (${b.fase})`);
      const herido = pide.tipo === 'turno' && pide.puesto === 0 && pide.mochila?.length ? pide.equipo.findIndex((p) => p.ps > 0 && p.ps < p.max / 2) : -1;
      const a = pide.tipo === 'cambio' ? { tipo: 'cambio', i: pide.equipo.findIndex((p) => p.ok) }
        : herido >= 0 ? { tipo: 'objeto', obj: pide.mochila[0].id, i: herido }
          : { tipo: 'mov', i: pide.movs.findIndex((m) => m.ok), objetivo: pide.objetivos.findIndex(Boolean) };
      const r = b.elegir(0, a);
      assert.ok(!r.error, `semilla ${s}: ${r.error}`);
      if (r.eventos) textos.push(...r.eventos);
    }
    assert.equal(b.fase, 'fin', `semilla ${s}: termina`);
    assert.ok(textos.some((e) => e.e === 'usa' && e.l === 1), 'la pareja ataca');
    if (b.ganador === 0) assert.ok(b.lados[0].equipo.some((p, k) => p.exp > exp[k]), 'y da experiencia');
  }
});
