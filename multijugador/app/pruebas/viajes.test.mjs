// Pruebas de puertas y salidas (warps) con mapas inventados: un pueblo con una puerta, una casa con alfombra de
// salida y escalera, y un segundo piso. No necesita la ROM.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor, PROTOCOLO } from '../servidor/servidor.mjs';
import { prepararMapa, warpEn } from '../publico/reglas.js';

// celdas a partir de dibujos: '#' pared, '3' suelo de elevación 3, '0' suelo comodín
function mapa(id, filas, extra) {
  const alto = filas.length, ancho = filas[0].length, celdas = [];
  for (const f of filas) for (const c of f) celdas.push(c === '#' ? (1 << 4) | 3 : Number(c));
  return { id, nombre: `Mapa ${id}`, ancho, alto, margen: 8, celdas, puertas: [], ...extra };
}
// Pueblo: un pasillo; la puerta (1,0) está en la pared de arriba y lleva a la casa
const pueblo = () => mapa('7.0', ['#.#', '#3#', '#3#', '#3#', '###'].map((f) => f.replace('.', '#')), {
  inicio: [1, 2], puertas: [[1, 0]],
  warps: [{ x: 1, y: 0, e: 0, a: '7.1', w: 0, tipo: 'puerta', dir: 2, mira: 1, sale: true }],
});
// Casa: alfombra de salida en (1,3) y (2,3); escalera en (3,1) que sube al segundo piso
const casa = () => mapa('7.1', ['####', '3330', '3333', '3333'], {
  inicio: [1, 2], interior: true, correr: false,
  warps: [
    { x: 1, y: 3, e: 0, a: '7.0', w: 0, tipo: 'flecha', dir: 1, mira: 2 },
    { x: 2, y: 3, e: 0, a: '7.0', w: 0, tipo: 'flecha', dir: 1, mira: 2 },
    { x: 3, y: 1, e: 0, a: '7.2', w: 0, tipo: 'pisar' },
  ],
});
// Segundo piso: escalera en (1,1); al llegar se baja un paso
const piso = () => mapa('7.2', ['###', '303', '333'], {
  inicio: [1, 2], interior: true,
  warps: [{ x: 1, y: 1, e: 0, a: '7.1', w: 2, tipo: 'pisar', mira: 1, sale: true }],
});

let s, puerto;
before(async () => {
  s = crearServidor({ puerto: 0, host: '127.0.0.1', mapa: pueblo(), mapas: [pueblo(), casa(), piso()], max: 6, log: () => {} });
  puerto = await s.escuchar();
});
after(() => s.cerrar());

const abiertos = new Set();
afterEach(async () => {
  for (const c of [...abiertos]) { c.ws.close(); await c.cerrado; }
  await new Promise((ok) => setTimeout(ok, 30));
});
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function entrar(nombre) {
  const ws = new WebSocket(`ws://127.0.0.1:${puerto}/ws`);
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
    // camina en esas direcciones (1 abajo, 2 arriba, 3 izq, 4 der) sin pasar el límite de pasos por segundo
    async caminar(...dirs) {
      for (const d of dirs) {
        const [dx, dy] = { 1: [0, 1], 2: [0, -1], 3: [-1, 0], 4: [1, 0] }[d];
        c.x += dx; c.y += dy;
        c.enviar({ t: 'paso', x: c.x, y: c.y, dir: d });
        await esperar(130);
      }
    },
  };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  c.enviar({ t: 'hola', v: PROTOCOLO, nombre, personaje: 'chico' });
  c.yo = await c.hasta('bienvenida');
  c.x = c.yo.x; c.y = c.yo.y;
  return c;
}

// Pone a c debajo de la puerta del pueblo (1,1)
async function alaPuerta(c) {
  while (c.y > 1) await c.caminar(2);
}

async function nada(c, ms = 200) {
  await esperar(ms);
  assert.deepEqual(c.cola.filter((m) => m.t !== 'chat'), [], 'no debía llegar nada');
}

test('warpEn: busca por casilla, elevación (0 = cualquiera) y filtro', () => {
  const m = prepararMapa({ ...casa(), warps: [...casa().warps, { x: 0, y: 1, e: 4, a: '7.2', w: 0, tipo: 'pisar' }] });
  assert.equal(warpEn(m, 1, 3, 3, (w) => w.tipo === 'flecha'), 0);
  assert.equal(warpEn(m, 1, 3, 3, (w) => w.tipo === 'puerta'), -1);
  assert.equal(warpEn(m, 0, 1, 3), -1); // otra elevación
  assert.equal(warpEn(m, 0, 1, 4), 3);
  assert.equal(warpEn({ ancho: 1, alto: 1 }, 0, 0, 0), -1); // mapa sin warps
});

test('/info avisa que se puede pasar a otros mapas', async () => {
  const info = await (await fetch(`http://127.0.0.1:${puerto}/info`)).json();
  assert.equal(info.viajes, true);
  assert.equal(info.mapas, 3);
  assert.equal(info.mapa, '7.0');
});

test('entrar por la puerta y salir por la alfombra; los demás ven irse y llegar', async () => {
  const ana = await entrar('Ana'), beto = await entrar('Beto');
  await ana.hasta('entra'); // Beto
  await alaPuerta(ana);
  ana.enviar({ t: 'pasar', dir: 2 });
  const v = await ana.hasta('viaje');
  assert.deepEqual(v, { t: 'viaje', mapa: '7.1', x: 1, y: 3, dir: 2, warp: 0, jugadores: [], npcs: [], npcsVecinos: {} }); // en la alfombra, mirando arriba
  const sv = await beto.hasta('se_va');
  assert.deepEqual(sv, { t: 'se_va', id: ana.yo.id, como: 'puerta' });
  // dentro de la casa sus pasos ya no le llegan a Beto, pero el chat sí
  Object.assign(ana, { x: 1, y: 3 });
  await ana.caminar(2);
  ana.enviar({ t: 'chat', texto: 'hola desde la casa' });
  assert.equal((await beto.hasta('chat')).texto, 'hola desde la casa');
  await nada(beto);
  // vuelve a la alfombra y empuja hacia abajo: sale por la puerta y da un paso afuera
  await ana.caminar(1);
  ana.enviar({ t: 'pasar', dir: 1 });
  const v2 = await ana.hasta('viaje');
  assert.equal(v2.mapa, '7.0');
  assert.deepEqual([v2.x, v2.y, v2.dir, v2.warp], [1, 1, 1, 0]);
  assert.deepEqual(v2.jugadores.map((j) => j.nombre), ['Beto']);
  const ll = await beto.hasta('llega');
  assert.equal(ll.jugador.id, ana.yo.id);
  assert.deepEqual([ll.jugador.mapa, ll.jugador.x, ll.jugador.y, ll.warp], ['7.0', 1, 1, 0]);
});

test('escaleras: se suben con solo pisarlas y al llegar se baja un paso', async () => {
  const ana = await entrar('Ana');
  await alaPuerta(ana);
  ana.enviar({ t: 'pasar', dir: 2 });
  await ana.hasta('viaje');
  Object.assign(ana, { x: 1, y: 3 });
  await ana.caminar(2, 4, 4, 2); // (1,3) -> (1,2) -> (2,2) -> (3,2) -> escalera (3,1)
  const v = await ana.hasta('viaje');
  assert.deepEqual([v.mapa, v.x, v.y, v.dir], ['7.2', 1, 2, 1]);
  // y de vuelta: queda sobre la escalera de la casa, mirando como venía (arriba)
  Object.assign(ana, { x: 1, y: 2 });
  await ana.caminar(2);
  const v2 = await ana.hasta('viaje');
  assert.deepEqual([v2.mapa, v2.x, v2.y, v2.dir], ['7.1', 3, 1, 2]);
  // estar parado encima no vuelve a mandarte; hay que bajar y volver a pisarla
  await nada(ana);
});

test('no se pasa desde otro lugar, hacia otro lado ni con datos raros', async () => {
  const ana = await entrar('Ana');
  while (ana.y < 3) await ana.caminar(1); // lejos de la puerta
  for (const m of [{ t: 'pasar', dir: 2 }, { t: 'pasar', dir: 1 }]) {
    ana.enviar(m);
    assert.equal((await ana.hasta('error')).codigo, 'viaje');
  }
  for (const dir of [0, 5, '2', null, 2.5]) {
    ana.enviar({ t: 'pasar', dir });
    assert.equal((await ana.hasta('error')).codigo, 'mensaje_malo');
  }
  // junto a la puerta pero empujando hacia un lado: tampoco
  await esperar(1100); // el límite de viajes por segundo
  await alaPuerta(ana);
  ana.enviar({ t: 'pasar', dir: 3 });
  assert.equal((await ana.hasta('error')).codigo, 'viaje');
});

test('quien entra al servidor desde otro mapa: los del mapa lo ven, los demás solo el aviso', async () => {
  const ana = await entrar('Ana');
  await alaPuerta(ana);
  ana.enviar({ t: 'pasar', dir: 2 });
  await ana.hasta('viaje');
  const beto = await entrar('Beto'); // aparece en el pueblo
  const e = await ana.hasta('entra');
  assert.deepEqual(e.jugador, { id: beto.yo.id, nombre: 'Beto', mapa: '7.0' }); // sin posición
  assert.equal(e.total, 2);
  assert.deepEqual(beto.yo.jugadores, []); // Ana está en la casa
  assert.equal(beto.yo.total, 2);
  await beto.caminar(1);
  await nada(ana);
  beto.ws.close();
  await beto.cerrado;
  const sa = await ana.hasta('sale');
  assert.deepEqual([sa.id, sa.nombre, sa.total], [beto.yo.id, 'Beto', 1]);
});

test('dentro de los edificios no se corre (los demás te ven caminar)', async () => {
  const ana = await entrar('Ana'), beto = await entrar('Beto');
  await ana.hasta('entra');
  for (const c of [ana, beto]) {
    await alaPuerta(c);
    c.enviar({ t: 'pasar', dir: 2 });
    await c.hasta('viaje');
    Object.assign(c, { x: 1, y: 3 });
  }
  await ana.hasta('llega');
  ana.enviar({ t: 'paso', x: 1, y: 2, dir: 2, correr: true });
  const p = await beto.hasta('paso');
  assert.equal(p.correr, false);
});
