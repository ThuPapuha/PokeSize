// La TORRE DESAFÍO de ISLA SÉTIMA (servidor/frente/desafio.mjs): los ocho pisos se pueden subir, el reloj, el regalo y el panel.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { regionViva, leerJson, DATOS, datos } from './regionViva.mjs';
import { desafiar } from './frenteVivo.mjs';
import { MODOS_TORRE, RECEPCION_TORRE } from '../servidor/frente/desafio.mjs';
import { recorrerRegion } from '../herramientas/alcance.mjs';
import { prepararMapa } from '../publico/reglas.js';

const v = regionViva('kanto'), d = !v.sin && fs.existsSync(path.join(DATOS, 'frente.json')) ? leerJson('datos', 'frente.json') : null;
const sin = v.sin || (d?.puestos['37.7#3'] ? false : 'falta la TORRE DESAFÍO en datos/frente.json');
test.after(() => v.s?.cerrar?.());
const { preparar, contestar, acabar, siguiente } = desafiar(v);
const mapaDe = (id) => prepararMapa(leerJson('datos', 'mapas', `${id}.json`));
const PISOS = ['36.124', '36.125', '37.0', '37.1', '37.2', '37.3', '37.4', '37.5'], AZOTEA = '37.6';

test('se entra desde ISLA SÉTIMA, y de cada piso se sube al siguiente pasando delante de su entrenador', { skip: sin }, () => {
  const fuera = mapaDe('37.115'), puerta = fuera.warps.find((w) => w?.a === RECEPCION_TORRE);
  assert.ok(puerta?.tipo === 'pisar' && !fuera.npcs.some((n) => n && n.x === puerta.x && n.y === puerta.y + 1), 'la puerta está abierta y nadie la tapa');
  for (const [k, id] of PISOS.entries()) {
    const m = mapaDe(id), sube = m.warps.find((w) => w?.a === (PISOS[k + 1] ?? AZOTEA)), entra = m.warps.find((w) => w?.a === (PISOS[k - 1] ?? RECEPCION_TORRE));
    assert.ok(sube?.tipo && entra, id);
    const solo = structuredClone(m); solo.warps = [];
    const mapas = new Map([[id, prepararMapa(solo)]]), llega = (tapa) => recorrerRegion(mapas, [id, entra.x, entra.y], tapa).get(id).has(sube.y * m.ancho + sube.x);
    assert.ok(llega((_, x, y) => x === 10 && y === 12), `${id}: con el entrenador en su sitio`);
    assert.ok(!llega((_, x, y) => x === 10 && y >= 12 && y <= 15), `${id}: no se le puede dar la vuelta`);
    assert.ok(!m.npcs.some((n) => n && !n.hueco && /adaptador/.test(n.textos?.join(' ') ?? '')), id);
  }
});

test('ocho pisos contra el reloj: tus rivales a tu nivel, dobles, el regalo una vez al día y el PANEL', { skip: sin }, async () => {
  const c = await preparar('Torrera'), { j, f } = c, { s } = v, antes = structuredClone(j.equipo);
  const sube = async (modo) => {
    s.juego.teletransportar(j, RECEPCION_TORRE, 9, 7, 4);
    c.cola.length = 0;
    const i = s.juego.npcs.de(s.juego.mapas.get(RECEPCION_TORRE)).findIndex((o) => o?.n?.i === 3);
    assert.equal(s.juego.hallazgos.hablar(j, i) || s.juego.acertijos.hablar(j, i), true);
    assert.match((await c.hasta('dialogo')).textos.join(' '), /TORRE DESAFÍO/);
    assert.deepEqual((await contestar(c, 0)).opciones, [...MODOS_TORRE, 'SALIR']);
    await contestar(c, modo);
    assert.equal(j.mapa, PISOS[0]);
    s.juego.hallazgos.seguir(j, {}, j.historiaEspera);
    assert.ok(j.partida.t0 > 0);
  };
  await sube(1);
  const p = j.partida;
  assert.equal(p.equipo.length, 6);
  assert.deepEqual(p.pisos.map((g) => g.length), Array(8).fill(1));
  assert.equal(new Set(p.pisos.map(([g]) => g.rival.id)).size, 8, 'ocho rivales distintos');
  for (const [g] of p.pisos) assert.ok(g.rival.sets.length === 2 && g.rival.sets.every((q) => q.nivel === 70 && datos.especie(q.especie)), JSON.stringify(g.rival.sets.map((q) => q.nivel)));
  // a la azotea sin pelear no vale
  s.juego.teletransportar(j, AZOTEA, 9, 8, 2);
  c.cola.length = 0;
  assert.equal(f.alHablar(j, s.juego.mapas.get(AZOTEA), 1), true);
  assert.match((await c.hasta('dialogo')).textos.join(' '), /falta alguien en el piso 1/);
  assert.ok(!p.tiempo);
  for (const [k, id] of PISOS.entries()) {
    s.juego.teletransportar(j, id, 9, 13, 4);
    c.cola.length = 0;
    Object.assign(j, { x: 10, y: 13 });
    assert.equal(s.juego.partidas.alPisar(j), true, `${id}: te ve al pasar`);
    await c.hasta('dialogo');
    assert.equal((await contestar(c, undefined)).t, 'combate', id);
    assert.equal(j.pelea.b.lados[0].activos?.length ?? j.pelea.b.lados[0].en?.length ?? 2, 2, id);
    acabar(c);
    await siguiente(c);
    assert.ok(p.pisos[k][0].fuera && j.partida === p, id);
  }
  p.t0 = Date.now() - 13 * 60000;
  s.juego.teletransportar(j, AZOTEA, 9, 8, 2);
  const premio = datos.idObj('Bright Powder'), tenia = j.mochila.get(premio) ?? 0;
  c.cola.length = 0;
  f.alHablar(j, s.juego.mapas.get(AZOTEA), 1);
  assert.match((await c.hasta('dialogo')).textos.join(' '), /13:0\d[^]*regalo/);
  assert.equal(j.mochila.get(premio), tenia + 1);
  assert.deepEqual([Object.keys(f.de(j).tiempos), Object.keys(f.de(j).tiemposTorre)], [[], ['1']], 'no se mezcla con la COLINA');
  s.juego.teletransportar(j, RECEPCION_TORRE, 17, 9, 1); // el ascensor
  assert.equal(j.partida, null);
  assert.deepEqual(j.equipo, antes);
  // hoy ya no hay otro regalo en ese desafío; perder te regresa a la recepción
  await sube(1);
  for (const [g] of j.partida.pisos) g.fuera = true;
  j.partida.t0 = Date.now() - 20 * 60000;
  s.juego.teletransportar(j, AZOTEA, 9, 8, 2);
  c.cola.length = 0;
  f.alHablar(j, s.juego.mapas.get(AZOTEA), 1);
  assert.match((await c.hasta('dialogo')).textos.join(' '), /ya te lo llevaste hoy/);
  await sube(0);
  assert.ok(j.partida.pisos.every(([g]) => !g.doble));
  Object.assign(j, { x: 10, y: 13 });
  s.juego.partidas.alPisar(j);
  await c.hasta('dialogo');
  await contestar(c, undefined);
  acabar(c, false);
  await siguiente(c);
  assert.deepEqual([j.mapa, j.x, j.y, j.partida], [RECEPCION_TORRE, 9, 7, null]);
  c.cola.length = 0;
  assert.equal(f.alBuscar(j, s.juego.mapas.get(RECEPCION_TORRE), 8, 10), true);
  const m = await c.hasta('frente', 3000, (x) => x.modo === 'records');
  assert.deepEqual(m.tablas.map((t) => t.titulo), ['DOBLE']);
  assert.match(m.tablas[0].filas[0].t, /^13:0\d$/);
  await v.cerrar(c);
});
