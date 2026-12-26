// Pruebas de NPCs y de pasar a la ruta de al lado por el borde, con mapas inventados (no necesita la ROM).
// Correr:  node --test pruebas/
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor, PROTOCOLO } from '../servidor/servidor.mjs';
import { prepararMapa, puedePisar } from '../publico/reglas.js';
import { Npcs } from '../servidor/npcs.mjs';

// '#' pared, '3' suelo de elevación 3
function mapa(id, filas, extra) {
  const alto = filas.length, ancho = filas[0].length, celdas = [];
  for (const f of filas) for (const c of f) celdas.push(c === '#' ? (1 << 4) | 3 : Number(c));
  return { id, nombre: `Mapa ${id}`, ancho, alto, margen: 8, celdas, puertas: [], ...extra };
}
// A: el pueblo; su borde este da a la ruta B (a la misma altura)
const A = () => mapa('5.0', ['######', '333333', '333333', '333333', '######'], {
  inicio: [3, 2],
  conexiones: [{ dir: 4, offset: 0, a: '5.1', ancho: 6, alto: 5 }],
  npcs: [
    { i: 1, x: 1, y: 2, e: 3, s: 0, mov: 'quieto', dir: 2, textos: ['Hola.'] },
    { i: 2, x: 0, y: 1, e: 3, s: 0, mov: 'mirar', dir: 3, dirs: [1, 2, 3, 4], textos: ['¿Qué miras?'] },
  ],
});
// B: la ruta; en (0, 2) hay alguien parado justo en la entrada y (0, 3) es pared
const B = () => mapa('5.1', ['######', '333333', '333333', '#33333', '######'], {
  inicio: [3, 2],
  conexiones: [{ dir: 3, offset: 0, a: '5.0', ancho: 6, alto: 5 }],
  npcs: [{ i: 1, x: 0, y: 2, e: 3, s: 0, mov: 'quieto', dir: 4, textos: ['¡Esta es la ruta!'] }],
});

let s, puerto;
before(async () => {
  s = crearServidor({ puerto: 0, host: '127.0.0.1', mapa: A(), mapas: [A(), B()], max: 6, log: () => {} });
  puerto = await s.escuchar();
});
after(() => s.cerrar());

const abiertos = new Set();
afterEach(async () => {
  for (const c of [...abiertos]) { c.ws.close(); await c.cerrado; }
  await new Promise((ok) => setTimeout(ok, 30));
});
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function entrar(nombre, alPuerto = puerto) {
  const ws = new WebSocket(`ws://127.0.0.1:${alPuerto}/ws`);
  const cola = [], esperas = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const w = esperas.shift(); if (w) w(m); else cola.push(m); };
  const cerrado = new Promise((ok) => ws.addEventListener('close', ok));
  await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
  const c = {
    ws, cerrado, cola,
    enviar: (m) => ws.send(JSON.stringify(m)),
    recibir: (ms = 1500) => (cola.length ? Promise.resolve(cola.shift()) : new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error('no llegó ningún mensaje')), ms);
      esperas.push((m) => { clearTimeout(t); ok(m); });
    })),
    async hasta(tipo, ms = 1500) { for (;;) { const m = await this.recibir(ms); if (m.t === tipo) return m; } },
  };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  c.enviar({ t: 'hola', v: PROTOCOLO, nombre, personaje: 'chico' });
  c.yo = await c.hasta('bienvenida');
  return c;
}

// Pone al jugador de c en (x, y) del mapa (como si hubiera caminado hasta ahí)
function poner(c, x, y, dir, idMapa = '5.0') {
  const j = s.juego.jugadores.get(c.yo.id);
  Object.assign(j, { mapa: idMapa, x, y, dir, elev: 3 });
}
const jugador = (c) => s.juego.jugadores.get(c.yo.id);

async function nada(c, ms = 150) {
  await esperar(ms);
  assert.equal(c.cola.length, 0, `llegó algo inesperado: ${JSON.stringify(c.cola)}`);
}

test('npcs: la bienvenida trae los que se mueven o giran, y nadie aparece encima de uno', async () => {
  const c = await entrar('Ana');
  assert.deepEqual(c.yo.npcs, [[1, 0, 1, 3]]);
  assert.deepEqual(c.yo.npcsVecinos, {}, 'en la ruta de al lado solo hay uno quieto');
  assert.ok(!(c.yo.x === 1 && c.yo.y === 2) && !(c.yo.x === 0 && c.yo.y === 1));
});

test('npcs: no se puede pisar a un NPC', async () => {
  const c = await entrar('Ana');
  poner(c, 2, 2, 3);
  c.enviar({ t: 'paso', x: 1, y: 2, dir: 3 });
  const m = await c.hasta('corrige');
  assert.deepEqual([m.mapa, m.x, m.y], ['5.0', 2, 2]);
  assert.deepEqual([jugador(c).x, jugador(c).y], [2, 2]);
});

test('npcs: al hablarle se gira hacia ti (solo si estás enfrente y mirándolo)', async () => {
  const c = await entrar('Ana');
  const otro = await entrar('Beto');
  await c.hasta('entra');
  poner(c, 3, 2, 2);
  c.enviar({ t: 'hablar', i: 1 }); // lejos: no pasa nada
  await nada(c);
  poner(c, 0, 2, 2); // debajo del que mira, mirando hacia arriba
  c.enviar({ t: 'hablar', i: 1 });
  const m = await c.hasta('npc');
  assert.deepEqual(m, { t: 'npc', mapa: '5.0', i: 1, x: 0, y: 1, dir: 1 });
  assert.deepEqual(await otro.hasta('npc'), m, 'los demás del mapa también lo ven girar');
  c.enviar({ t: 'hablar', i: 'x' });
  assert.equal((await c.hasta('error')).codigo, 'mensaje_malo');
  c.enviar({ t: 'hablar', i: 99 }); // no existe: nada
  await nada(c);
});

test('rutas: pasar por el borde a la ruta y volver', async () => {
  const a = await entrar('Ana');
  const b = await entrar('Beto');
  poner(a, 5, 1, 4);
  a.enviar({ t: 'paso', x: 6, y: 1, dir: 4 });
  const cruce = await a.hasta('cruce');
  assert.deepEqual([cruce.mapa, cruce.x, cruce.y, cruce.dir], ['5.1', 0, 1, 4]);
  assert.deepEqual(cruce.jugadores, []);
  assert.deepEqual(cruce.npcs, [], 'en B solo hay uno quieto');
  // la gente del pueblo que dejaste se sigue viendo (hacia dónde mira depende de si alguien le habló antes)
  assert.deepEqual(Object.keys(cruce.npcsVecinos), ['5.0']);
  assert.deepEqual(cruce.npcsVecinos['5.0'].map((e) => e.slice(0, 3)), [[1, 0, 1]]);
  assert.equal(jugador(a).mapa, '5.1');
  // Beto (en A) lo ve dar el paso y desaparecer por el borde
  assert.equal((await b.hasta('paso')).id, a.yo.id);
  assert.deepEqual(await b.hasta('se_va'), { t: 'se_va', id: a.yo.id, como: 'borde' });

  // Beto también cruza: Ana lo ve llegar caminando
  poner(b, 5, 1, 4);
  b.enviar({ t: 'paso', x: 6, y: 1, dir: 4 });
  const cruceB = await b.hasta('cruce');
  assert.equal(cruceB.jugadores.length, 1);
  assert.equal(cruceB.jugadores[0].id, a.yo.id);
  const llega = await a.hasta('llega');
  assert.equal(llega.como, 'borde');
  assert.equal(llega.jugador.id, b.yo.id);

  // de vuelta al pueblo por el borde oeste de la ruta
  await esperar(150);
  poner(a, 0, 1, 3, '5.1');
  a.enviar({ t: 'paso', x: -1, y: 1, dir: 3 });
  const vuelta = await a.hasta('cruce');
  assert.deepEqual([vuelta.mapa, vuelta.x, vuelta.y], ['5.0', 5, 1]);
});

test('rutas: no se cruza a una pared, a un NPC ni donde no hay mapa', async () => {
  const a = await entrar('Ana');
  for (const [x, y, dir, nx, ny] of [
    [5, 2, 4, 6, 2], // en B (0,2) hay alguien parado
    [5, 3, 4, 6, 3], // en B (0,3) es pared
    [0, 2, 3, -1, 2], // al oeste del pueblo no hay nada
    [5, 2, 4, 7, 2], // más de un paso
  ]) {
    poner(a, x, y, dir);
    a.enviar({ t: 'paso', x: nx, y: ny, dir });
    const m = await a.hasta('corrige');
    assert.deepEqual([m.mapa, m.x, m.y], ['5.0', x, y], `de (${x},${y}) a (${nx},${ny})`);
    assert.equal(jugador(a).mapa, '5.0');
    await esperar(130);
  }
});

test('npcs: los del mapa de al lado llegan con la bienvenida y avisan cuando se giran (se ven desde el borde)', async () => {
  // P: un pueblo sin nadie; R: la ruta pegada al este, con uno que mira y uno quieto
  const P = mapa('6.0', ['######', '333333', '333333', '333333', '######'], {
    inicio: [3, 2], npcs: [], conexiones: [{ dir: 4, offset: 0, a: '6.1', ancho: 6, alto: 5 }],
  });
  const R = mapa('6.1', ['######', '333333', '333333', '333333', '######'], {
    inicio: [3, 2], conexiones: [{ dir: 3, offset: 0, a: '6.0', ancho: 6, alto: 5 }],
    npcs: [
      { x: 2, y: 2, e: 3, s: 0, mov: 'mirar', dir: 3, dirs: [3], textos: ['a'] },
      { x: 4, y: 3, e: 3, s: 0, mov: 'quieto', dir: 1, textos: ['b'] },
    ],
  });
  const otro = crearServidor({ puerto: 0, host: '127.0.0.1', mapa: P, mapas: [P, R], max: 4, log: () => {} });
  try {
    const p = await otro.escuchar();
    const a = await entrar('Ana', p);
    assert.deepEqual(a.yo.npcs, []);
    assert.deepEqual(a.yo.npcsVecinos, { '6.1': [[0, 2, 2, 3]] }, 'solo los que se mueven o giran');
    // Beto, en la ruta, le habla al que mira: Ana lo ve girarse desde el pueblo
    const b = await entrar('Beto', p);
    Object.assign(otro.juego.jugadores.get(b.yo.id), { mapa: '6.1', x: 3, y: 2, dir: 3, elev: 3 });
    b.enviar({ t: 'hablar', i: 0 });
    const m = await b.hasta('npc');
    assert.deepEqual(m, { t: 'npc', mapa: '6.1', i: 0, x: 2, y: 2, dir: 4 });
    assert.deepEqual(await a.hasta('npc'), m);
    for (const c of [a, b]) { c.ws.close(); await c.cerrado; }
  } finally { otro.cerrar(); }
});

// ---------------------------------------------------------------- NPCs que pasean (sin red)

test('npcs: los del mapa de al lado también pasean si hay alguien que los pueda ver, y se le avisa', () => {
  const X = prepararMapa(mapa('7.0', ['#####', '33333', '#####'], { npcs: [], conexiones: [{ dir: 4, offset: 0, a: '7.1', ancho: 5, alto: 3 }] }));
  const Y = prepararMapa(mapa('7.1', ['#####', '33333', '#####'], {
    conexiones: [{ dir: 3, offset: 0, a: '7.0', ancho: 5, alto: 3 }],
    npcs: [{ x: 2, y: 1, e: 3, s: 0, mov: 'pasear', dir: 3, dirs: [3, 4], rx: 2, ry: 0, textos: ['a'] }],
  }));
  const Z = prepararMapa(mapa('7.2', ['#####', '33333', '#####'], {
    npcs: [{ x: 2, y: 1, e: 3, s: 0, mov: 'pasear', dir: 3, dirs: [3, 4], rx: 2, ry: 0, textos: ['a'] }],
  }));
  const yo = { mapa: '7.0', x: 1, y: 1, dir: 4 }, lejos = { mapa: '7.2', x: 0, y: 1, dir: 4 };
  const juego = {
    jugadores: new Map([[1, yo]]), mapas: new Map([['7.0', X], ['7.1', Y], ['7.2', Z]]), enviados: [],
    difundirEn: () => {}, enviar(j, m) { this.enviados.push([j, m]); }, mapaDe: (j) => juego.mapas.get(j.mapa),
  };
  const npcs = new Npcs(juego, { azar: azarFijo(3) });
  npcs.cerrar();
  assert.deepEqual(npcs.vecinos(X), { '7.1': [[0, 2, 1, 3]] });
  assert.deepEqual(npcs.vecinos(Z), {});
  let t = 0;
  for (let k = 0; k < 40; k++) npcs.tick(t += 3000);
  const lugares = new Set(juego.enviados.map(([, m]) => m.x));
  assert.ok(lugares.size >= 2, 'el de la ruta de al lado sí pasea');
  assert.ok(juego.enviados.every(([j, m]) => j === yo && m.t === 'npc' && m.mapa === '7.1' && m.i === 0), 'y se le avisa a quien lo ve');
  assert.deepEqual([npcs.de(Z)[0].x, npcs.de(Z)[0].y], [2, 1], 'donde no hay nadie cerca no se mueven');
  // alguien en un mapa que no está pegado no recibe nada
  juego.jugadores.set(2, lejos);
  juego.enviados.length = 0;
  for (let k = 0; k < 10; k++) npcs.tick(t += 3000);
  assert.ok(juego.enviados.length > 0 && juego.enviados.every(([j]) => j === yo));
});

// números al azar que se repiten (para que la prueba siempre haga lo mismo)
function azarFijo(semilla) {
  let a = semilla;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

test('npcs: pasean dentro de su rango sin pisar paredes ni jugadores, y se quedan quietos al hablarles', () => {
  // 7x5 con pared en (4,2) y (2,1); el NPC sale de (3,2) con rango 1 en x y en y
  const m = prepararMapa(mapa('5.9', ['#######', '33#3333', '3333#33', '3333333', '#######'], {
    npcs: [{ x: 3, y: 2, e: 3, s: 0, mov: 'pasear', dir: 1, dirs: [1, 2, 3, 4], rx: 1, ry: 1, textos: ['a'] }],
  }));
  const yo = { mapa: '5.9', x: 3, y: 3, dir: 2 };
  const avisos = [];
  const juego = { jugadores: new Map([[1, yo]]), mapas: new Map([['5.9', m]]), difundirEn: (id, msg) => avisos.push(msg), mapaDe: () => m };
  const npcs = new Npcs(juego, { azar: azarFijo(7) });
  npcs.cerrar(); // aquí el reloj lo movemos a mano
  const st = npcs.de(m)[0];
  const lugares = new Set();
  let t = 0;
  for (let k = 0; k < 400; k++) {
    npcs.tick(t += 3000);
    assert.ok(Math.abs(st.x - 3) <= 1 && Math.abs(st.y - 2) <= 1, `se salió del rango: (${st.x},${st.y})`);
    assert.ok(puedePisar(m, st.x, st.y, 3), `pisó una pared: (${st.x},${st.y})`);
    assert.ok(!(st.x === 3 && st.y === 3), 'pisó al jugador');
    lugares.add(`${st.x},${st.y}`);
  }
  assert.ok(lugares.size >= 4, 'sí se mueve');
  assert.ok(avisos.length > 0 && avisos.every((a) => a.t === 'npc' && a.mapa === '5.9' && a.i === 0));

  // hablarle: se gira hacia ti y no se mueve mientras tanto
  Object.assign(st, { x: 3, y: 2, dir: 3 });
  assert.equal(npcs.hablar(yo, 0), true);
  assert.equal(st.dir, 1, 'mira hacia abajo, al jugador');
  const ahora = performance.now();
  for (let k = 1; k <= 5; k++) npcs.tick(ahora + k * 1000);
  assert.deepEqual([st.x, st.y], [3, 2]);
  assert.equal(npcs.hablar({ ...yo, x: 0, y: 3 }, 0), false, 'de lejos no');
  assert.equal(npcs.hablar(yo, 5), false);
  assert.equal(npcs.hablar(yo, -1), false);
});
