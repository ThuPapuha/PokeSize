// Pruebas de las casillas que se mueven (agua, flores...): el intérprete Thumb que corre el código de la ROM
// (herramientas/thumb.mjs), lo que saca de los tilesets (herramientas/tilesAnim.mjs, si está la ROM), los datos de
// cada mapa (datos/mapas/<id>-anim.*) y cómo los pinta el navegador (publico/tilesAnimados.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Thumb } from '../herramientas/thumb.mjs';
import { TilesAnimados } from '../publico/tilesAnimados.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const MAPAS = path.join(AQUI, '..', 'datos', 'mapas');
const ROM = process.env.QUETZAL_ROM || 'PokemonQuetzalSpanishAlpha9v1.gba';

// Una "ROM" con estas medias palabras desde 0x08000000 (+ en `dir` otras)
function rom(codigo, extra = {}) {
  const b = new Uint8Array(0x400);
  const poner = (o, lista) => lista.forEach((h, i) => { b[o + i * 2] = h & 0xFF; b[o + i * 2 + 1] = h >> 8; });
  poner(0, codigo);
  for (const [o, lista] of Object.entries(extra)) poner(Number(o), lista);
  return b;
}

test('Thumb: un bucle con banderas (r0 * r1 sumando), y vuelve', () => {
  const cpu = new Thumb(rom([
    0x2200, // movs r2, #0
    0x1812, // adds r2, r2, r0
    0x3901, // subs r1, #1
    0xD1FC, // bne (adds)
    0x1C10, // adds r0, r2, #0
    0x4770, // bx lr
  ]));
  assert.equal(cpu.llamar(0x08000000, [7, 6]), 42);
  assert.equal(cpu.llamar(0x08000001, [3, 5]), 15, 'con el bit Thumb en la dirección también');
});

test('Thumb: push/pop, BL a una función que se reemplaza (gancho) y escrituras a la RAM', () => {
  const cpu = new Thumb(rom([
    0xB510, // push {r4, lr}
    0x1C04, // adds r4, r0, #0
    0xF000, 0xF87C, // bl 0x08000100
    0x1900, // adds r0, r0, r4
    0xBD10, // pop {r4, pc}
  ], { 0x20: [0x6008, 0x4770] })); // str r0, [r1]; bx lr
  const llamadas = [];
  cpu.ganchos.set(0x08000100, (c) => { llamadas.push(c.r[0]); return c.r[0] * 2; });
  assert.equal(cpu.llamar(0x08000000, [5]), 15);
  assert.deepEqual(llamadas, [5]);
  const escritas = [];
  cpu.alEscribir = (dir, v, n) => escritas.push([dir, v, n]);
  cpu.llamar(0x08000020, [0x1234, 0x02000010]);
  assert.equal(cpu.u32(0x02000010), 0x1234);
  assert.deepEqual(escritas, [[0x02000010, 0x1234, 4]]);
  assert.equal(cpu.r[13], 0x03007E00, 'la pila queda como estaba');
});

test('Thumb: una función que no termina no cuelga (avisa)', () => {
  const cpu = new Thumb(rom([0xE7FE]), { maxPasos: 1000 }); // b .
  assert.throws(() => cpu.llamar(0x08000000), /no termina/);
});

test('tilesAnimados: qué cuadro toca con cada valor del contador (antes del primer cambio, el último)', () => {
  const t = new TilesAnimados({ fondo: [1, 2, 3], pistas: [{ ciclo: 32, ev: [[1, 0], [17, 1]] }], bloques: [], celdas: [] }, null);
  const tabla = t.pistas[0];
  assert.equal(tabla.length, 32);
  assert.equal(tabla[0], 1);
  assert.equal(tabla[1], 0);
  assert.equal(tabla[16], 0);
  assert.equal(tabla[17], 1);
  assert.equal(tabla[31], 1);
  t.actualizar(1000 / 60 * 17.5); // cuadro 17
  assert.equal(t.cuadros[0], 1);
  t.actualizar(1000 / 60 * (32 + 5)); // da la vuelta: 5
  assert.equal(t.cuadros[0], 0);
});

test('tilesAnimados: pinta solo las casillas que se ven, con el cuadro que toca, y lo de arriba aparte', () => {
  const lienzos = [];
  globalThis.document = {
    createElement: () => {
      const dibujos = [];
      const c = { width: 0, height: 0, dibujos, getContext: () => ({ fillRect() {}, clearRect: (...a) => dibujos.push(['borra', ...a]), drawImage: (...a) => dibujos.push(a), set fillStyle(v) {} }) };
      lienzos.push(c);
      return c;
    },
  };
  try {
    const atlas = { nombre: 'atlas' };
    const t = new TilesAnimados({
      fondo: [0, 0, 0],
      pistas: [{ ciclo: 16, ev: [[0, 0], [8, 1]] }],
      bloques: [
        { a: [[0, 5], [1, 10, 0], [2, 5], [3, 5]] }, // agua: el cuarto 1 se mueve (tiles 10 y 11 del atlas)
        { a: [[0, 5]], r: [[0, 20, 0]] }, // algo que se mueve arriba
      ],
      celdas: [30, 30, 0, 2, 2, 0, 3, 2, 0, 3, 3, 1],
    }, atlas);
    const g = { hechos: [], drawImage(...a) { this.hechos.push(a); } };
    t.actualizar(0);
    t.dibujar(g, 0, 0, 0, 64, 64); // se ven las casillas 0-3
    assert.equal(g.hechos.length, 3, 'la casilla (30,30) no se ve');
    assert.deepEqual(g.hechos.map((h) => [h[1], h[2]]), [[32, 32], [48, 32], [48, 48]]);
    const agua = g.hechos[0][0];
    assert.ok(agua.dibujos.some((d) => d[0] === atlas && d[1] === 10 * 8 % 128 && d[5] === 8), 'el cuadro 0: tile 10');
    t.actualizar(1000 / 60 * 9);
    g.hechos = [];
    t.dibujar(g, 0, 0, 0, 64, 64);
    assert.notEqual(g.hechos[0][0], agua, 'otro cuadro: otra casilla pintada');
    assert.ok(g.hechos[0][0].dibujos.some((d) => d[0] === atlas && d[1] === 11 * 8 % 128), 'el cuadro 1: tile 11');
    g.hechos = [];
    t.dibujar(g, 1, 0, 0, 64, 64);
    assert.deepEqual(g.hechos.map((h) => [h[1], h[2]]), [[48, 48]], 'arriba solo la que se mueve arriba');
    assert.ok(t.conArriba);
    const limpio = t.arribaSinAnimadas({ width: 64, height: 64 });
    assert.deepEqual(limpio.dibujos.filter((d) => d[0] === 'borra'), [['borra', 48, 48, 16, 16]]);
  } finally {
    delete globalThis.document;
  }
});

const hayDatos = fs.existsSync(path.join(MAPAS, 'animados.json'));
const tamPng = (f) => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test('datos de los mapas: cada <id>-anim.json cabe en su mapa y en su atlas', { skip: !hayDatos && 'sin datos/mapas' }, () => {
  const ids = JSON.parse(fs.readFileSync(path.join(MAPAS, 'animados.json'), 'utf8'));
  assert.ok(ids.length > 100, `pocos mapas con animaciones: ${ids.length}`);
  for (const id of ids) {
    const d = JSON.parse(fs.readFileSync(path.join(MAPAS, `${id}-anim.json`), 'utf8'));
    const m = JSON.parse(fs.readFileSync(path.join(MAPAS, `${id.replace('-acertijo', '')}.json`), 'utf8')); // (las piezas de un acertijo)
    const [w, h] = tamPng(path.join(MAPAS, `${id}-anim.png`));
    const tiles = (w / 8) * (h / 8);
    const cuadros = d.pistas.map((p) => Math.max(...p.ev.map((e) => e[1])) + 1);
    assert.equal(d.celdas.length % 3, 0, id);
    for (let i = 0; i < d.celdas.length; i += 3) {
      const [x, y, b] = d.celdas.slice(i, i + 3);
      assert.ok(x >= 0 && y >= 0 && x < m.ancho + 2 * m.margen && y < m.alto + 2 * m.margen, `${id}: (${x},${y}) fuera`);
      assert.ok(b >= 0 && b < d.bloques.length, `${id}: bloque ${b}`);
    }
    for (const b of d.bloques) {
      assert.ok([...b.a, ...(b.r ?? [])].some((e) => e.length > 2), `${id}: un bloque que no se mueve`);
      for (const [t, i, p] of [...b.a, ...(b.r ?? [])]) {
        assert.ok(t >= 0 && t < 4);
        const ultimo = p === undefined ? i : i + cuadros[p] - 1;
        assert.ok(i >= 0 && ultimo < tiles, `${id}: tile ${ultimo} fuera del atlas (${tiles})`);
      }
    }
    for (const p of d.pistas) assert.ok(p.ciclo > 0 && p.ev.every(([t]) => t >= 0 && t < p.ciclo), `${id}: pista`);
  }
});

test('ROM: el tileset general de Hoenn anima el agua, la orilla, la cascada y las flores como el juego', { skip: !fs.existsSync(ROM) && 'sin la ROM' }, async () => {
  const { Rom } = await import('../herramientas/rom.mjs');
  const { buscarGrupos, leerMapa } = await import('../herramientas/mapas.mjs');
  const { programaDe } = await import('../herramientas/tilesAnim.mjs');
  const r = new Rom(fs.readFileSync(ROM));
  const m = leerMapa(r, buscarGrupos(r), 0, 9); // Villa Raíz: tileset general
  const { anims, avisos } = programaDe(r, m.pPrim, m.pSec);
  assert.deepEqual(avisos, []);
  const de = (tile) => anims.find((a) => a.tile === tile);
  // src/tileset_anims.c: cada 16 cuadros, flores en 0, agua en 1, orilla de arena en 2, cascada en 3, orilla en 4
  for (const [tile, n, fase] of [[508, 4, 0], [432, 30, 1], [464, 10, 2], [496, 6, 3], [480, 10, 4]]) {
    const a = de(tile);
    assert.ok(a, `falta la animación del tile ${tile}`);
    assert.equal(a.n, n);
    assert.equal(a.ciclo, 256);
    assert.deepEqual(a.eventos.map(([t]) => t), [...Array(16)].map((_, k) => k * 16 + fase));
  }
  assert.equal(new Set(de(432).eventos.map((e) => e[1])).size, 8, 'el agua tiene 8 cuadros');
});
