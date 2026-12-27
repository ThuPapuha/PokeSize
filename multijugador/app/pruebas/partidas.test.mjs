// Los juegos con sus reglas aparte: la PARTIDA SAFARI y el CONCURSO DE CAPTURA DE BICHOS
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionViva, datos, leerJson, especie } from './regionViva.mjs';
import { puntosDe } from '../servidor/partidas/bichos.mjs';
import { esHierba } from '../publico/reglas.js';

const hoenn = regionViva('hoenn'), johto = regionViva('johto');
test.after(() => { hoenn.s?.cerrar?.(); johto.s?.cerrar?.(); });
const partidas = hoenn.sin ? {} : leerJson('datos', 'hallazgos.json').partidas, SAFARI = datos?.idObj('Safari Ball');
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Le habla a la persona i del mapa donde está y contesta; devuelve el último cuadro
async function hablar(v, c, mapa, i, ...opciones) {
  const { s } = v, { j } = c, m = s.juego.mapas.get(mapa), k = s.juego.npcs.de(m).findIndex((o) => o?.n?.i === i && !o.n.actor);
  assert.ok(k >= 0, `${mapa}#${i} no está`);
  j.cine = null; j.escena = null; v.h.visible = () => true;
  if (j.mapa !== mapa) j.mapa = mapa;
  assert.equal(s.juego.hallazgos.hablar(j, k), true);
  let d = await c.hasta('dialogo');
  for (const o of opciones) d = await contestar(v, c, o);
  return d;
}
async function contestar({ s }, c, opcion) {
  s.juego.hallazgos.seguir(c.j, { opcion }, c.j.historiaEspera);
  return c.hasta('dialogo');
}

// Lanza BALLS hasta que se acaba la pelea; probabilidad: 1 siempre atrapa, 0 nunca
async function lanzar(v, c, atrapa) {
  const { s } = v, { j } = c;
  s.juego.peleas.probEncuentro = 1;
  s.juego.peleas.empezarSalvaje(j, s.juego.partidas.tabla(j, { tasa: 20, ranuras: [[5, 5, especie('Caterpie')]], pesos: [100] }));
  const b = j.pelea.b, p = b.lados[1].equipo[0];
  assert.deepEqual([...b.lados[0].mochila.keys()], [SAFARI]);
  if (atrapa) b.azar.entero = () => 0; else { p.movs = p.movs.slice(0, 1); b.azar.entero = (n) => n - 1; }
  s.juego.peleas.accion(j, { a: { tipo: 'objeto', obj: SAFARI } });
}

test('de la ROM: los textos de las dos partidas, las 41 especies y los premios', { skip: hoenn.sin }, () => {
  const { safari: s, bichos: b } = partidas;
  for (const [k, l] of [...Object.entries(s), ...Object.entries(b).filter(([k]) => !['tabla', 'premios'].includes(k))]) assert.ok(l.length && l.every((t) => t.length > 5 && !/\?\?\?|\{(?!JUGADOR|QUIEN|CUAL|PUNTOS)/.test(t)), `${k}: ${l}`);
  assert.doesNotMatch(JSON.stringify(partidas), /Nuzlocke/i);
  assert.equal(b.tabla.length, 41);
  assert.equal(b.tabla.reduce((n, v) => n + v[3], 0), 233);
  for (const [sp, min, max] of b.tabla) assert.ok(datos.especie(sp)?.sel && min <= max && max < 20, String(sp));
  for (const l of b.premios) for (const o of l) assert.ok(datos.enObj(o), String(o));
  assert.equal(puntosDe(datos, { especie: especie('Caterpie'), nivel: 10, ivs: [10, 10, 10, 10, 10, 10] }), 200 + 180 + 195 + 0);
});

test('la PARTIDA SAFARI: 500 $, 30 BALLS aparte y 500 pasos', { skip: hoenn.sin }, async () => {
  const v = hoenn; await v.abrir();
  const c = await v.conectar('Safarista'), { j } = c, { h, s } = v;
  h.eventos.rescate = () => false; h.puedeEntrar = () => true;
  j.equipo = []; h.darPokemon(j, 'Pikachu', 60);
  await v.pararse(c, '23.0', 5, 5, 1);
  j.dinero = 499;
  assert.match((await hablar(v, c, '23.0', 2, 0)).textos[0], /no tienes bastante dinero/);
  j.dinero = 800;
  assert.match((await hablar(v, c, '23.0', 2, 1)).textos[0], /Ven cuando quieras/);
  assert.match((await hablar(v, c, '23.0', 2, 0)).textos.join(' '), /500\$[^]*30 SAFARI BALLS/);
  s.juego.hallazgos.seguir(j, {}, j.historiaEspera);
  assert.equal((await c.hasta('viaje')).mapa, '26.3');
  assert.deepEqual((await c.hasta('marcador', 3000, (m) => m.titulo)).lineas, ['SAFARI BALLS: 30', 'Pasos: 500']);
  assert.equal(j.dinero, 300);
  // atrapa uno con las de la partida, sin tocar su mochila
  j.mochila.set(datos.idObj('Ultra Ball'), 3);
  await lanzar(v, c, true);
  assert.deepEqual([j.equipo.length, j.partida.mochila.get(SAFARI), j.mochila.get(SAFARI) ?? 0], [2, 29, 0]);
  // si se le va la conexión, sigue donde iba
  j.partida.pasos = 77;
  await v.cerrar(c);
  const d = await v.conectar('Safarista');
  assert.deepEqual((await d.hasta('marcador')).lineas, ['SAFARI BALLS: 29', 'Pasos: 77']);
  assert.equal(d.j.mapa, '26.3');
  // sin pasos se acaba
  d.j.partida.pasos = 1;
  assert.equal(s.juego.partidas.alPisar(d.j), true);
  assert.equal((await d.hasta('viaje')).mapa, '23.0');
  assert.match((await d.hasta('dialogo')).textos[0], /Se acabó el tiempo/);
  assert.equal(d.j.partida, null);
  // y sin partida, la zona sigue siendo gratis y con tus cosas
  s.juego.teletransportar(d.j, '26.3', 32, 30);
  s.juego.peleas.empezarSalvaje(d.j, { tasa: 20, ranuras: [[5, 5, especie('Caterpie')]], pesos: [100] });
  assert.ok(d.j.pelea.b.lados[0].mochila === d.j.mochila);
  s.juego.peleas.cerrar(d.j.pelea, 'huida');
});

test('salir del SAFARI: te preguntan primero; volando se acaba', { skip: hoenn.sin }, async () => {
  const v = hoenn, { s } = v, c = await v.conectar('Prisas'), { j } = c;
  j.equipo = []; v.h.darPokemon(j, 'Pikachu', 60);
  const empezar = () => { s.juego.teletransportar(j, '26.3', 32, 33); s.juego.partidas.empezar(j, { tipo: 'safari', mochila: new Map([[SAFARI, 2]]), pasos: 100 }); };
  empezar();
  assert.equal(s.juego.partidas.puerta(j, s.juego.mapas.get('26.3'), 0), true);
  assert.match((await c.hasta('dialogo')).textos[0], /salir de la ZONA SAFARI/);
  assert.match((await contestar(v, c, 1)).textos[0], /Sigue disfrutando/);
  assert.ok(j.partida);
  s.juego.partidas.puerta(j, s.juego.mapas.get('26.3'), 0);
  await c.hasta('dialogo');
  assert.match((await contestar(v, c, 0)).textos[0], /BALLS\s*que te sobran/);
  assert.deepEqual([j.mapa, j.partida], ['23.0', null]);
  empezar();
  s.juego.teletransportar(j, '0.36', 20, 10);
  assert.equal(j.partida, null);
  // la última BALL
  empezar();
  j.partida.mochila.set(SAFARI, 1);
  await lanzar(v, c, true);
  await c.hasta('dialogo', 3000, (m) => /quedado sin SAFARI BALLS/.test(m.textos[0]));
  assert.equal(j.mapa, '23.0');
});

test('el concurso de bichos: solo el primero, cinco capturas a la caja, y el equipo vuelve como estaba', { skip: johto.sin }, async () => {
  const v = johto; await v.abrir();
  const c = await v.conectar('Bichero'), { j } = c, { h, s } = v;
  h.eventos.rescate = () => false; h.puedeEntrar = () => true;
  j.equipo = []; h.darPokemon(j, 'Pikachu', 30); h.darPokemon(j, 'Abra', 10); j.caja = [];
  await v.pararse(c, '34.52', 10, 7, 1);
  assert.match((await hablar(v, c, '34.52', 4, 1)).textos[0], /participes en\s*el futuro/);
  j.equipo[0].ps = 0;
  assert.match((await hablar(v, c, '34.52', 4, 0, 0)).textos[0], /no\s*puede combatir/);
  delete j.equipo[0].ps;
  assert.match((await hablar(v, c, '34.52', 4, 0, 0)).textos.join(' '), /ocho minutos y treinta/);
  const antes = structuredClone(j.equipo);
  s.juego.hallazgos.seguir(j, {}, j.historiaEspera);
  assert.equal((await c.hasta('viaje')).mapa, '34.121');
  assert.ok((await c.hasta('marcador', 3000, (m) => m.titulo)).ms > 470000);
  // si se va, se le guarda la puerta
  assert.equal(s.juego.partidas.lugar(j).mapa, '34.52');
  // las que salen son las del concurso
  const tabla = new Set(partidas.bichos.tabla.map(([sp]) => sp)), m = s.juego.mapas.get('34.121');
  let hierba = null;
  for (let k = 0; k < m.ancho * m.alto && !hierba; k++) if (esHierba(m, k % m.ancho, Math.floor(k / m.ancho))) hierba = [k % m.ancho, Math.floor(k / m.ancho)];
  const [x, y] = [j.x, j.y];
  Object.assign(j, { x: hierba[0], y: hierba[1] });
  for (let k = 0; k < 60; k++) assert.ok(tabla.has(s.juego.peleas.tablaDe(j).ranuras[0][2]));
  Object.assign(j, { x, y });
  for (let k = 0; k < 5; k++) { assert.equal(j.partida.fin, undefined); await lanzar(v, c, true); }
  assert.deepEqual([j.caja.length, j.partida.fin, j.x, j.y], [5, true, 20, 28]);
  assert.deepEqual(j.equipo.map(({ especie: e, exp }) => [e, exp]), antes.map(({ especie: e, exp }) => [e, exp]));
  const d = await c.hasta('dialogo', 3000, (q) => /evaluación/.test(q.textos[0])), todo = d.textos.join(' ');
  assert.match(todo, /Tercer puesto[^]*Segundo puesto[^]*El ganador es[^]*Tu mejor captura fue[^]*obtuvo[^]*Gracias por participar/);
  assert.doesNotMatch(todo, /\{|undefined/);
  assert.ok(partidas.bichos.premios.flat().some((o) => j.mochila.get(o) > 0));
  s.juego.hallazgos.seguir(j, {}, j.historiaEspera);
  assert.deepEqual([j.mapa, j.x, j.y, j.partida], ['34.52', 7, 2, null]);
});

test('el concurso: se acaba el tiempo, te retiras o cae tu POKéMON', { skip: johto.sin }, async () => {
  const v = johto, { s } = v, c = await v.conectar('Reloj'), { j } = c;
  j.equipo = []; v.h.darPokemon(j, 'Pikachu', 30); j.caja = [];
  const entrar = async () => { await v.pararse(c, '34.52', 10, 7, 1); await hablar(v, c, '34.52', 3, 0, 0); s.juego.hallazgos.seguir(j, {}, j.historiaEspera); await c.hasta('marcador', 3000, (m) => m.titulo); };
  await entrar();
  assert.deepEqual([j.x, j.y], [40, 19]);
  assert.match((await hablar(v, c, '34.121', 3, 1)).textos[0], /Disfruta del concurso/);
  assert.match((await hablar(v, c, '34.121', 3, 0)).textos.join(' '), /retirarte[^]*No has capturado ningún/);
  s.juego.hallazgos.seguir(j, {}, j.historiaEspera);
  assert.deepEqual([j.mapa, j.x, j.y], ['34.52', 35, 7]);
  await entrar();
  j.partida.hasta = Date.now() + 20; s.juego.partidas.quitarReloj(j.partida); s.juego.partidas.ponerReloj(j);
  await c.hasta('dialogo', 3000, (m) => /Se acabó el tiempo/.test(m.textos[0]));
  s.juego.hallazgos.seguir(j, {}, j.historiaEspera);
  await entrar();
  // pierde: no va al Centro ni pierde dinero
  j.dinero = 1000;
  await lanzar(v, c, false);
  const { b } = j.pelea;
  b.lados[0].equipo[0].ps = 1;
  for (let k = 0; k < 40 && j.pelea; k++) { b.lados[0].equipo[0].stats.ps = 1; b.lados[1].equipo[0].movs = [{ id: datos.idMov('Tackle'), pp: 30, max: 35 }]; s.juego.peleas.accion(j, { a: { tipo: 'objeto', obj: SAFARI } }); }
  assert.equal(j.pelea, null);
  await espera(20);
  assert.deepEqual([j.dinero, j.mapa, j.equipo[0].ps !== 0], [1000, '34.121', true]);
  assert.ok(j.partida?.fin);
});
