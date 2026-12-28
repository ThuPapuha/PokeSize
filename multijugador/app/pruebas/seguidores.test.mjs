// Pruebas del POKéMON que te sigue al caminar: cómo camina detrás (publico/seguidores.js), cómo se leen sus sprites
// de la ROM (herramientas/seguidores.mjs, con datos inventados) y cómo lo elige y lo reparte el servidor.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Seguidor, HojasSeguidores, CUADROS, SALTITO, distanciaPara, cuadroDe, columnaDe, volteado } from '../publico/seguidores.js';
import { graficoDe, especiesPorGrafico, cuadrosFFP2 } from '../herramientas/seguidores.mjs';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { Cuentas } from '../servidor/cuentas.mjs';
import { crearServidor, PROTOCOLO } from '../servidor/servidor.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DATOS = path.join(AQUI, '..', 'datos');

// ---------------------------------------------------------------- cómo camina

// Un dueño que camina como Personaje: el seguidor va a la casilla que deja
function dueno(x = 5, y = 5, distancia = 1) {
  const d = { x, y, dir: 1, surf: false };
  d.seg = new Seguidor(d, 25);
  d.seg.distancia = distancia;
  d.paso = (dx, dy, total = 16, n = 1) => {
    d.x += dx * n; d.y += dy * n;
    d.dir = dy > 0 ? 1 : dy < 0 ? 2 : dx < 0 ? 3 : 4;
    d.seg.seguir(d.x - dx * n, d.y - dy * n, total);
    d.seg.avanzar(total);
  };
  return d;
}

test('seguidor: sale de su ball al primer paso y camina detrás, mirando a donde va', () => {
  const d = dueno();
  assert.equal(d.seg.visible, false); // en tu casilla: guardado
  d.paso(1, 0);
  assert.deepEqual([d.seg.x, d.seg.y, d.seg.visible], [5, 5, true]); // quedó donde estabas
  d.paso(1, 0);
  assert.deepEqual([d.seg.x, d.seg.y, d.seg.dir], [6, 5, 4]);
  d.paso(0, 1);
  assert.deepEqual([d.seg.x, d.seg.y, d.seg.dir], [7, 5, 4]); // (giró en la esquina detrás de ti)
  d.paso(0, 1);
  assert.deepEqual([d.seg.x, d.seg.y, d.seg.dir], [7, 6, 1]);
  assert.deepEqual([d.seg.px, d.seg.py], [7 * 16, 6 * 16]);
});

test('seguidor: se desliza al mismo paso que tú (caminar o correr)', () => {
  const d = { x: 5, y: 5, dir: 1, surf: false }, s = new Seguidor(d, 1);
  d.x = 6; s.seguir(5, 5, 16); // primer paso: sale ahí
  d.x = 7; s.seguir(6, 5, 8); // corriendo: 8 ticks
  s.avanzar(4);
  assert.equal(s.px, 5.5 * 16);
  s.avanzar(4);
  assert.equal(s.px, 6 * 16);
  assert.equal(s.mov, null);
  // un paso nuevo antes de terminar el otro: el de antes se completa
  d.x = 8; s.seguir(7, 5, 16); s.avanzar(3);
  d.x = 9; s.seguir(8, 5, 16);
  assert.deepEqual([s.x, s.px], [8, 7 * 16]);
});

test('seguidor: al darte la vuelta cambian de lugar; el bordillo lo brinca; de lejos aparece', () => {
  const d = dueno();
  d.paso(0, 1); d.paso(0, 1); // tú en (5,7), él en (5,6)
  d.paso(0, -1); // te regresas a su casilla
  assert.deepEqual([d.x, d.y, d.seg.x, d.seg.y, d.seg.dir], [5, 6, 5, 7, 1]);
  // bajas un bordillo (dos casillas): él llega a la orilla y al siguiente paso lo brinca
  const b = dueno(3, 3);
  b.paso(0, 1); // tú (3,4), él (3,3)
  b.paso(0, 1, 32, 2); // salto a (3,6)
  assert.deepEqual([b.seg.x, b.seg.y], [3, 4]);
  b.y = 7; b.seg.seguir(3, 6, 16); // el siguiente paso, a (3,7)
  assert.equal(b.seg.mov.salto, true);
  b.seg.avanzar(8);
  assert.ok(b.seg.brinco > 0);
  b.seg.avanzar(8);
  assert.deepEqual([b.seg.y, b.seg.brinco], [6, 0]);
  // muy lejos (te movió el servidor): aparece donde dejaste
  b.x = 10; b.y = 11; b.seg.seguir(10, 10, 16);
  assert.deepEqual([b.seg.x, b.seg.y, b.seg.mov], [10, 10, null]);
});

test('seguidor: los grandes (sprite de 64) van a dos casillas, por donde pasaste', () => {
  assert.equal(distanciaPara(32), 1);
  assert.equal(distanciaPara(64), 2);
  const d = dueno(5, 5, 2);
  d.paso(1, 0); // sale donde estabas, a una casilla
  assert.deepEqual([d.seg.x, d.seg.y, d.seg.visible], [5, 5, true]);
  d.paso(1, 0); // tú en (7,5): él espera en (5,5), a dos
  assert.deepEqual([d.seg.x, d.seg.y, d.seg.mov], [5, 5, null]);
  d.paso(0, 1); // tú en (7,6): él avanza a (6,5), por tu camino (no en diagonal)
  assert.deepEqual([d.seg.x, d.seg.y, d.seg.dir], [6, 5, 4]);
  d.paso(0, 1); // tú en (7,7): él dobla la esquina en (7,5)
  assert.deepEqual([d.seg.x, d.seg.y], [7, 5]);
  // te regresas un paso: te espera (queda a una)
  d.paso(0, -1);
  assert.deepEqual([d.x, d.y, d.seg.x, d.seg.y], [7, 6, 7, 5]);
  // y si te paras en su casilla, se pasa a la que dejaste
  d.paso(0, -1);
  assert.deepEqual([d.x, d.y, d.seg.x, d.seg.y], [7, 5, 7, 6]);
  d.paso(0, -1); d.paso(0, -1); // sigues hacia arriba: vuelve a quedar a dos
  assert.deepEqual([d.x, d.y, d.seg.x, d.seg.y], [7, 3, 7, 5]);
  // si cambia a uno chico, se acerca a una casilla
  d.seg.distancia = 1;
  d.paso(0, -1);
  assert.deepEqual([d.x, d.y, d.seg.x, d.seg.y], [7, 2, 7, 3]);
  // y de chico a grande, se queda esperando hasta estar a dos
  d.seg.distancia = 2;
  d.paso(0, -1);
  assert.deepEqual([d.seg.x, d.seg.y], [7, 3]);
  d.paso(0, -1);
  assert.deepEqual([d.seg.x, d.seg.y], [7, 2]);
});

test('seguidor: da un saltito en cada paso (más alto el del bordillo)', () => {
  const d = dueno();
  d.paso(1, 0);
  d.x = 7; d.seg.seguir(6, 5, 16);
  d.seg.avanzar(8);
  assert.equal(d.seg.brinco, SALTITO, 'a medio paso, arriba');
  d.seg.avanzar(4);
  assert.ok(d.seg.brinco > 0 && d.seg.brinco <= SALTITO);
  d.seg.avanzar(4);
  assert.equal(d.seg.brinco, 0, 'al llegar, en el suelo');
  assert.ok(SALTITO > 0 && SALTITO < 10);
});

test('seguidor: en el agua va guardado (surfeas, o la casilla que dejaste era agua)', () => {
  const d = dueno();
  d.paso(1, 0); d.paso(1, 0); // en tierra
  d.surf = true; d.paso(1, 0); // te metes al agua: él queda en la orilla (tierra), pero ya no se ve
  assert.equal(d.seg.agua, false);
  assert.equal(d.seg.visible, false);
  d.paso(1, 0);
  assert.equal(d.seg.agua, true);
  d.surf = false; d.paso(1, 0); // sales a tierra: él está en el agua que dejaste
  assert.equal(d.seg.visible, false);
  d.paso(1, 0); // ahora sí, en la orilla
  assert.equal(d.seg.visible, true);
});

test('seguidor: guardar y trasladar (puertas y la ruta de al lado)', () => {
  const d = dueno();
  d.paso(1, 0); d.paso(1, 0);
  d.seg.trasladar(-20, 3); // cruzaste el borde: todo corrido
  assert.deepEqual([d.seg.x, d.seg.y], [6 - 20, 8]);
  d.x = 2; d.y = 2; d.seg.guardar(); // entraste por una puerta
  assert.deepEqual([d.seg.x, d.seg.y, d.seg.visible], [2, 2, false]);
});

test('seguidor: cuadros de la ROM (abajo 0/1, lado 2/3 y en espejo a la derecha, arriba 4/5)', () => {
  const d = { x: 0, y: 0, dir: 1, surf: false }, s = new Seguidor(d, 1);
  assert.equal(CUADROS, 6);
  s.dir = 1; assert.deepEqual(s.cuadro(0), { f: 0, espejo: false });
  assert.equal(s.cuadro(600).f, 1); // quieto también se mueve, cada medio segundo
  s.dir = 2; assert.equal(s.cuadro(0).f, 4);
  s.dir = 3; assert.deepEqual(s.cuadro(0), { f: 2, espejo: false });
  s.dir = 4; assert.deepEqual(s.cuadro(0), { f: 2, espejo: true });
  d.x = 1; s.seguir(0, 0, 16); d.x = 2; s.seguir(1, 0, 16); // caminando: un cuadro por paso
  const a = s.cuadro(0).f; s.avanzar(16); d.x = 3; s.seguir(2, 0, 16);
  assert.notEqual(s.cuadro(0).f, a);
});

test('seguidor: las imágenes se piden una vez, según el índice', async () => {
  const pedidas = [];
  const h = new HojasSeguidores(async (url) => { pedidas.push(url); return { url }; }, async () => ({ especies: [0, 257, 257, 0] }));
  assert.equal(h.imagen(1), null); // el índice todavía no llega
  await new Promise((ok) => setTimeout(ok, 0));
  assert.equal(h.imagen(1), null); // la imagen todavía no llega
  await new Promise((ok) => setTimeout(ok, 0));
  assert.equal(h.imagen(2).url, '/datos/seguidores/257.png'); // la misma para las dos especies
  assert.equal(h.imagen(3), null); // sin gráfico
  assert.deepEqual(pedidas, ['/datos/seguidores/257.png']);
});

test('seguidor: los que traen la hoja con las espaldas antes que el lado miran hacia donde van', async () => {
  assert.deepEqual([1, 2, 3, 4].map((dir) => columnaDe(cuadroDe(dir, 1).f, false)), [1, 5, 3, 3]);
  assert.deepEqual([1, 2, 3, 4].map((dir) => columnaDe(cuadroDe(dir, 1).f, true)), [1, 3, 5, 5]);
  assert.ok(volteado(1184) && volteado(751) && !volteado(961) && !volteado(379)); // SLIGGOO de Hisui y SNIVY; no SLIGGOO ni SCYTHER
  const h = new HojasSeguidores(async (url) => ({ url }), async () => ({ especies: [0, 1184, 961], shiny: [1184] }));
  await h.precargar([1, 2]);
  assert.deepEqual([h.imagen(1).volteada, h.imagen(2).volteada], [true, false]);
  h.imagen(1, true);
  await new Promise((ok) => setTimeout(ok, 0));
  assert.deepEqual({ ...h.imagen(1, true) }, { url: '/datos/seguidores/1184s.png', volteada: true }); // y los shiny
});

// ---------------------------------------------------------------- la ROM

test('seguidores de la ROM: qué gráfico usa cada especie', () => {
  assert.equal(graficoDe(1, 1), 257); // Bulbasaur: 256 + su número
  assert.equal(graficoDe(1217, 909), 1165); // Fuecoco (en la ROM va después de las formas)
  assert.equal(graficoDe(949, 19), 3500); // Rattata de Alola
  assert.equal(graficoDe(983, 555), 3534); // Darmanitan de Galar
  assert.equal(graficoDe(985, 618), 3537); // Stunfisk de Galar
  assert.equal(graficoDe(1520, 1026), 1453); // Browt
  assert.equal(graficoDe(1528, 1034), 1461); // Gecqua 3
  assert.equal(graficoDe(899, 3), 259); // una mega: el de su especie normal
  assert.equal(graficoDe(5, 0), 0);
  // de la novena generación en adelante las formas de Hisui van en medio
  assert.equal(graficoDe(1222, 914), 1170); // Quaquaval
  assert.equal(graficoDe(1244, 915), 1192); // Lechonk
  assert.equal(graficoDe(1336, 1007), 1284); // Koraidon
  assert.equal(graficoDe(1354, 1011), 1302); // Dipplin
  assert.equal(graficoDe(1378, 1025), 1335); // Pecharunt
  // las formas con su propio sprite
  assert.equal(graficoDe(1001, 201), 3000); // Unown B
  assert.equal(graficoDe(1045, 479), 3040); // Rotom corte
  assert.equal(graficoDe(1053, 493), 3048); // Arceus de tipo bicho
  assert.equal(graficoDe(1183, 801), 3161); // Magearna de color vetusto
  assert.equal(graficoDe(1223, 58), 1171); // Growlithe de Hisui
  assert.equal(graficoDe(1365, 1017), 1311); // Ogerpon con la máscara horno
  const por = especiesPorGrafico([null, { num: 1 }, { num: 2 }, { num: 1 }]);
  assert.deepEqual([...por], [[257, 1], [258, 2]]); // la primera que lo usa
});

test('seguidores de la ROM: el formato FFP2 (cuadros completos y parches al de antes)', () => {
  const tam = 64; // 2 tiles
  const b = Buffer.alloc(200);
  b.writeUInt32LE(0x32504646, 0); b.writeUInt32LE(0xCDAFB9B9, 4); b.writeUInt32LE(200, 8);
  b.writeUInt16LE(tam, 12); b[14] = 2; b[15] = 2;
  b.writeUInt32LE(24, 16); // cuadro 0, tal cual
  b.writeUInt32LE((0x80000000 | 88) >>> 0, 20); // cuadro 1: parche
  b.fill(0x11, 24, 24 + tam);
  b.writeUInt16LE(1, 88); // un cambio: el tile 1, uno solo
  b[92] = 1; b[93] = 1;
  b.fill(0x22, 96, 128); // (2 * 1 + 7) & ~3 = 8 -> 88 + 8
  const d = cuadrosFFP2(b, 0);
  assert.equal(d.tam, tam);
  assert.deepEqual([...d.cuadros[0]], Array(tam).fill(0x11));
  assert.deepEqual([...d.cuadros[1]], [...Array(32).fill(0x11), ...Array(32).fill(0x22)]);
  assert.equal(cuadrosFFP2(Buffer.alloc(40), 0), null); // sin firma
});

const indice = path.join(DATOS, 'seguidores', 'indice.json');
const sinSprites = fs.existsSync(indice) ? false : 'faltan datos/seguidores (corre el extractor con tu ROM)';
test('seguidores de la ROM: hay uno para cada especie que se puede tener', { skip: sinSprites }, () => {
  const { cuadros, especies } = JSON.parse(fs.readFileSync(indice, 'utf8'));
  const lista = JSON.parse(fs.readFileSync(path.join(DATOS, 'combate', 'especies.json'), 'utf8'));
  assert.equal(cuadros, CUADROS);
  assert.equal(especies.length, lista.length);
  const vistos = new Set();
  lista.forEach((e, sp) => {
    if (!e?.sel) return;
    const g = especies[sp];
    assert.ok(g > 0, `${e.n} (${sp}) no tiene seguidor`);
    if (vistos.has(g)) return;
    vistos.add(g);
    const png = fs.readFileSync(path.join(DATOS, 'seguidores', `${g}.png`));
    const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
    assert.ok((w === 6 * 32 && h === 32) || (w === 6 * 64 && h === 64), `${g}.png mide ${w}x${h}`);
  });
  assert.equal(especies[25], 256 + 25); // Pikachu
  assert.equal(especies[954], 3505); // Vulpix de Alola
});

// ---------------------------------------------------------------- el servidor

const datos = cargarDatos(path.join(DATOS, 'combate'));
const sin = datos ? false : 'faltan datos/combate (corre el extractor con tu ROM)';

function mapaDePrueba() {
  const ancho = 10, alto = 10, celdas = [];
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) celdas.push(x === 0 || y === 0 || x === 9 || y === 9 ? (1 << 4) | 3 : 3);
  return { id: '9.6', nombre: 'Prado Prueba', ancho, alto, margen: 8, celdas, puertas: [], inicio: [4, 4] };
}

let s, puerto, cuentas;
const pases = {};
before(async () => {
  if (sin) return;
  cuentas = new Cuentas({ scryptOpciones: { N: 1024, r: 8, p: 1 } });
  for (const [k, n] of ['Ana', 'Beto'].entries()) pases[n] = (await cuentas.crear(n, 'secreto1', { base: 'chica', colores: {} }, `10.0.1.${k + 1}`)).token;
  s = crearServidor({ puerto: 0, host: '127.0.0.1', mapa: mapaDePrueba(), max: 8, personajes: ['chica'], cuentas, combate: datos, log: () => {} });
  puerto = await s.escuchar();
});
after(() => s?.cerrar());
const abiertos = new Set();
afterEach(async () => {
  for (const c of [...abiertos]) { c.ws.close(); await c.cerrado; }
  await new Promise((ok) => setTimeout(ok, 30));
});

async function entrar(nombre) {
  const ws = new WebSocket(`ws://127.0.0.1:${puerto}/ws`);
  const cola = [], esperas = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const w = esperas.shift(); if (w) w(m); else cola.push(m); };
  const cerrado = new Promise((ok) => ws.addEventListener('close', ok));
  await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
  const c = {
    ws, cerrado, cola,
    enviar: (m) => ws.send(JSON.stringify(m)),
    recibir: (ms = 3000) => (cola.length ? Promise.resolve(cola.shift()) : new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error('no llegó ningún mensaje')), ms);
      esperas.push((m) => { clearTimeout(t); ok(m); });
    })),
    async hasta(tipo, ms = 3000, cumple = () => true) { for (;;) { const m = await this.recibir(ms); if (m.t === tipo && cumple(m)) return m; } },
  };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  c.enviar({ t: 'hola', v: PROTOCOLO, modo: 'pase', pase: pases[nombre] });
  c.yo = await c.hasta('bienvenida');
  return c;
}

test('servidor: te sigue el primero de tu equipo; eliges otro o nadie, los demás lo ven y queda en tu cuenta', { skip: sin }, async () => {
  const ana = await entrar('Ana');
  const equipo = ana.yo.combate.equipo;
  assert.ok(equipo.length >= 2);
  assert.deepEqual(ana.yo.seguidor, { especie: equipo[0].especie });
  assert.equal(ana.yo.sigue, 0);
  const beto = await entrar('Beto');
  assert.deepEqual(beto.yo.jugadores.find((j) => j.nombre === 'Ana').seguidor, { especie: equipo[0].especie });

  ana.enviar({ t: 'sigue', i: 1 });
  const visto = await beto.hasta('seguidor');
  assert.deepEqual(visto, { t: 'seguidor', id: ana.yo.id, seguidor: { especie: equipo[1].especie } });
  const mio = await ana.hasta('seguidor');
  assert.equal(mio.sigue, 1);

  ana.enviar({ t: 'sigue', i: -1 });
  assert.equal((await beto.hasta('seguidor')).seguidor, null);
  assert.equal((await ana.hasta('seguidor')).sigue, -1);
  ana.enviar({ t: 'sigue', i: 9 });
  assert.equal((await ana.hasta('error')).codigo, 'mensaje_malo');
  assert.equal(cuentas.cuenta('Ana').sigue, -1);

  // al volver a entrar sigue sin nadie; y Beto la ve llegar así
  ana.ws.close(); await ana.cerrado;
  const otra = await entrar('Ana');
  assert.equal(otra.yo.sigue, -1);
  assert.equal(otra.yo.seguidor, null);
  const llega = await beto.hasta('entra');
  assert.equal(llega.jugador.seguidor, undefined);
});

test('servidor: al reordenar el equipo te sigue el mismo; si cambia la especie, los demás lo ven', { skip: sin }, async () => {
  const ana = await entrar('Ana');
  ana.enviar({ t: 'sigue', i: 0 });
  await ana.hasta('seguidor');
  const beto = await entrar('Beto');
  const equipo = ana.yo.combate.equipo;
  // la ventana del equipo pasa al primero al segundo lugar y dice que te sigue el del lugar 1 (el mismo)
  const nuevo = [equipo[1], equipo[0], ...equipo.slice(2)];
  ana.enviar({ t: 'equipo', equipo: nuevo, sigue: 1 });
  await ana.hasta('equipo_ok');
  assert.equal((await ana.hasta('seguidor')).sigue, 1);
  // a Beto no le llega nada: sigue siendo el mismo POKéMON
  await new Promise((ok) => setTimeout(ok, 150));
  assert.equal(beto.cola.filter((m) => m.t === 'seguidor').length, 0);
  // si el equipo cambia sin decir quién (el que te seguía ya no está ahí), te sigue el de ese lugar
  ana.enviar({ t: 'equipo', equipo });
  await ana.hasta('equipo_ok');
  assert.deepEqual((await beto.hasta('seguidor')).seguidor, { especie: equipo[1].especie });
});
