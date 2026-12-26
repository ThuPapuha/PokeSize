// Pintar la Isla Coliseo a mano (herramientas/disenos/pintado.mjs y el editor en /isla): lo que se guarda, cómo se pone
// sobre el diseño y lo que deja hacer el servidor del editor. Lo de la ROM (rehacer la isla) no se prueba aquí: el
// extractor lo corre el editor con tu ROM; aquí se cambia por uno de mentiras.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { limpiarPintado, leerPintado, aplicarPiezas, aplicarParedes, archivoPintado, MAX_CASILLAS } from '../herramientas/disenos/pintado.mjs';
import coliseo, { GUIAS, RINGS_DISENO, LLEGADA } from '../herramientas/disenos/coliseo.mjs';
import { revisarIsla, nombreNpc } from '../herramientas/editor/publico/revisarIsla.js';
import { ISLAS } from '../herramientas/disenos/index.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hayDatos = fs.existsSync(path.join(APP, 'datos', 'indice.json')) && fs.existsSync(path.join(APP, 'datos', 'combate'));
const temporal = (n) => fs.mkdtempSync(path.join(os.tmpdir(), `quetzal-${n}-`));

test('limpiarPintado: solo casillas del mapa, metatiles de 0 a 1023 y paredes 0 o 1', () => {
  const { pintado, avisos } = limpiarPintado({
    piezas: { '0,0': 0x124, '59,57': 0x3ff, '60,0': 1, '3,99': 1, 'a,b': 1, '4,4': 0x400, '5,5': -1, '6,6': 1.5, '07,8': 2 },
    paredes: { '1,1': 1, '2,2': 0, '3,3': 2, '4,4': true, '70,1': 1 },
    otra: { '1,1': 1 },
  }, 60, 58);
  assert.deepEqual(pintado, { piezas: { '0,0': 0x124, '59,57': 0x3ff, '7,8': 2 }, paredes: { '1,1': 1, '2,2': 0 } });
  assert.ok(avisos.some((a) => /fuera del mapa/.test(a)) && avisos.some((a) => /no existe/.test(a)) && avisos.some((a) => /no son 0 ni 1/.test(a)));
  for (const malo of [null, 7, 'x', [], { piezas: [1, 2], paredes: 'no' }]) assert.deepEqual(limpiarPintado(malo, 60, 58).pintado, { piezas: {}, paredes: {} });
  const muchas = {};
  for (let k = 0; k < MAX_CASILLAS + 50; k++) muchas[`${k % 200},${Math.floor(k / 200)}`] = 1;
  const r = limpiarPintado({ piezas: muchas }, 200, 200);
  assert.equal(Object.keys(r.pintado.piezas).length, MAX_CASILLAS);
  assert.ok(r.avisos.some((a) => /más de/.test(a)));
});

test('leerPintado: null si no hay archivo, si está roto o si no trae nada', () => {
  const carpeta = temporal('pintado');
  try {
    assert.equal(leerPintado('isla', 10, 10, carpeta), null);
    fs.writeFileSync(archivoPintado('isla', carpeta), '{roto');
    assert.equal(leerPintado('isla', 10, 10, carpeta), null);
    fs.writeFileSync(archivoPintado('isla', carpeta), JSON.stringify({ piezas: {}, paredes: {} }));
    assert.equal(leerPintado('isla', 10, 10, carpeta), null);
    fs.writeFileSync(archivoPintado('isla', carpeta), JSON.stringify({ piezas: { '2,3': 0x170 }, paredes: { '1,1': 1 } }));
    assert.deepEqual(leerPintado('isla', 10, 10, carpeta), { piezas: { '2,3': 0x170 }, paredes: { '1,1': 1 } });
  } finally { fs.rmSync(carpeta, { recursive: true, force: true }); }
});

test('las piezas se ponen fijas en el lienzo y las paredes cambian solo la colisión', () => {
  const puestas = [];
  const L = { ancho: 4, alto: 3, piezas: (x, y, filas) => puestas.push([x, y, filas]) };
  const hechas = aplicarPiezas(L, { piezas: { '1,2': 0x170, '3,0': 5, '9,9': 1 }, paredes: {} });
  assert.deepEqual(puestas, [[1, 2, [[0x170]]], [3, 0, [[5]]]]);
  assert.deepEqual(hechas, [9, 3], 'las casillas pintadas, para dibujarlas encima de los pisos prestados');
  const m = { ancho: 4, alto: 3, bloques: Uint16Array.from({ length: 12 }, (_, k) => 0x3000 | k) };
  m.bloques[5] |= 0x0400;
  aplicarParedes(m, { piezas: {}, paredes: { '0,0': 1, '1,1': 0, '3,2': 1, '8,8': 1 } });
  assert.equal(m.bloques[0], 0x3400);
  assert.equal(m.bloques[5], 0x3005, 'quitar la pared deja el metatile y la altura');
  assert.equal(m.bloques[11], 0x340b);
  assert.equal(m.bloques[1], 0x3001, 'lo demás no cambia');
});

test('la Isla Coliseo se pinta y sus guías son los lugares donde el servidor pone a los peleadores', async () => {
  assert.ok(coliseo.pintable && ISLAS.includes(coliseo));
  assert.equal(GUIAS.length, RINGS_DISENO.length);
  const { RINGS } = await import('../servidor/coliseo.mjs');
  GUIAS.forEach((g, i) => {
    assert.equal(g.nombre, RINGS[i].nombre);
    assert.deepEqual(g.peleadores, [[RINGS[i].a.x, RINGS[i].a.y], [RINGS[i].b.x, RINGS[i].b.y]]);
  });
});

// una isla de mentiras: '#' suelo, '.' agua; N un NPC (parado en su casilla)
function islaDe(filas) {
  const ancho = filas[0].length, alto = filas.length;
  const npcs = [];
  filas.forEach((f, y) => [...f].forEach((c, x) => { if (c === 'N') npcs.push({ nombre: 'MARINERO', x, y }); }));
  return { ancho, alto, npcs, pisable: (x, y) => filas[y][x] === '#' };
}

test('revisarIsla: la llegada, los peleadores y los NPCs, y que se llegue a pie desde el barco', () => {
  const base = islaDe([
    '..........',
    '.####.##..',
    '.#N##.##..',
    '.####.....',
    '..##......',
  ]);
  const peleadores = [{ nombre: 'GRAN RING', x: 1, y: 1 }, { nombre: 'GRAN RING', x: 4, y: 3 }];
  assert.deepEqual(revisarIsla({ ...base, llegada: { x: 2, y: 4 }, peleadores }), [], 'todo se pisa y se llega');
  // la llegada en el agua: se dice eso y nada de caminos (no hay desde dónde)
  const enAgua = revisarIsla({ ...base, llegada: { x: 0, y: 0 }, peleadores });
  assert.equal(enAgua.length, 1);
  assert.match(enAgua[0], /barco \(0,0\) no se pisa.*MARINERO de los puertos no sale/);
  // un peleador en el agua, otro en una isla aparte y un NPC sin dónde pararse para hablarle
  const r = revisarIsla({
    ...base, llegada: { x: 2, y: 4 },
    peleadores: [{ nombre: 'RING JADE', x: 0, y: 3 }, { nombre: 'RING ÁMBAR', x: 6, y: 1 }],
    npcs: [...base.npcs, { nombre: 'ENFERMERA', x: 9, y: 4 }, { nombre: 'ÁRBITRO', x: 7, y: 3 }],
  });
  assert.deepEqual(r, [
    'RING JADE: donde se para un peleador (0,3) no se pisa.',
    'RING ÁMBAR: no se llega caminando desde el barco a (6,1).',
    'A la ENFERMERA (9,4) no se le puede hablar: ninguna casilla a su lado se pisa.',
    'Al ÁRBITRO (7,3) no se llega caminando desde el barco.',
  ]);
  // un NPC tapa su casilla: no se pasa por encima de él
  const pasillo = islaDe(['#N#']);
  assert.deepEqual(revisarIsla({ ...pasillo, llegada: { x: 0, y: 0 }, peleadores: [{ nombre: 'RING', x: 2, y: 0 }] }), ['RING: no se llega caminando desde el barco a (2,0).']);
  assert.deepEqual(['ENFERMERA', 'RECEPCIONISTA', 'ÁRBITRO', 'MARINERO', 'NPC'], [{ enfermera: true }, { coliseo: 'recepcion' }, { coliseo: 'arbitro' }, { coliseo: 'barco' }, {}].map(nombreNpc));
});

test('la llegada del editor es donde deja el barco de cada región', () => {
  assert.deepEqual(coliseo.llegada, LLEGADA);
  for (const r of ['hoenn', 'kanto', 'johto']) {
    const archivo = path.join(APP, 'proyectos', `${r}.json`);
    if (!fs.existsSync(archivo)) continue;
    const t = JSON.parse(fs.readFileSync(archivo, 'utf8')).transportes.find((x) => x.clave === 'coliseo-barco');
    assert.deepEqual([t.destino.x, t.destino.y], [LLEGADA.x, LLEGADA.y], r);
  }
});

test('el editor: pintar la isla, guardar revisado, tu ROM y aplicar solo desde el editor', { skip: !hayDatos && 'faltan los datos (corre el extractor)' }, async () => {
  const { crearEditor } = await import('../herramientas/editor/servidor.mjs');
  const pintados = temporal('pintados'), proyectos = temporal('proyectos'), otra = temporal('local');
  const local = path.join(otra, 'local.json');
  const rom = path.join(otra, 'mi rom.gba');
  fs.writeFileSync(rom, Buffer.alloc(2 << 20));
  const llamadas = [];
  const ed = crearEditor({ proyectos, pintados, local, log: () => {}, extraer: async (r) => { llamadas.push(r); return { ok: true, salida: 'Listo (solo islas): 91.0 Isla Coliseo' }; } });
  const p = await ed.escuchar(0, '127.0.0.1');
  const url = (r) => `http://127.0.0.1:${p}${r}`;
  const cab = { 'Content-Type': 'application/json', 'X-Editor': '1' };
  try {
    const { islas, rom: sinRom } = await (await fetch(url('/api/islas'))).json();
    assert.equal(islas.length, 1);
    assert.deepEqual([islas[0].clave, islas[0].id, islas[0].ancho, islas[0].alto], ['isla-coliseo', '91.0', 60, 58]);
    assert.equal(islas[0].guias.length, 5);
    assert.deepEqual(islas[0].llegada, LLEGADA);
    assert.match(await (await fetch(url('/revisarIsla.js'))).text(), /export function revisarIsla/);
    assert.deepEqual(sinRom, { ruta: '', existe: false });
    assert.equal((await fetch(url('/isla'))).status, 200);
    assert.match(await (await fetch(url('/isla.js'))).text(), /Pintar la Isla Coliseo/);
    assert.equal((await fetch(url('/datos/mapas/91.0-abajo.png'))).status, 200, 'la isla se puede ver');
    assert.equal((await fetch(url('/datos/mapas/0.9-piezas.json'))).status, 404, 'de los mapas de las regiones no hay paleta');
    // sin pintar todavía
    assert.deepEqual(await (await fetch(url('/api/islas/isla-coliseo/pintado'))).json(), { piezas: {}, paredes: {} });
    assert.equal((await fetch(url('/api/islas/otra/pintado'))).status, 404);
    // guardar: solo desde la página del editor, y revisado
    const cuerpo = JSON.stringify({ piezas: { '29,27': 0x170, '99,1': 3 }, paredes: { '24,27': 1, '1,1': 7 } });
    assert.equal((await fetch(url('/api/islas/isla-coliseo/pintado'), { method: 'PUT', body: cuerpo, headers: { 'Content-Type': 'application/json' } })).status, 403);
    assert.equal((await fetch(url('/api/islas/isla-coliseo/pintado'), { method: 'PUT', body: cuerpo, headers: { ...cab, Origin: 'http://malo.example' } })).status, 403);
    const g = await (await fetch(url('/api/islas/isla-coliseo/pintado'), { method: 'PUT', body: cuerpo, headers: cab })).json();
    assert.deepEqual(g.pintado, { piezas: { '29,27': 0x170 }, paredes: { '24,27': 1 } });
    assert.equal(g.avisos.length, 2);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(pintados, 'isla-coliseo.pintado.json'), 'utf8')), g.pintado);
    assert.deepEqual(await (await fetch(url('/api/islas/isla-coliseo/pintado'))).json(), g.pintado);
    // aplicar: primero tu ROM
    const aplicar = () => fetch(url('/api/islas/isla-coliseo/aplicar'), { method: 'POST', body: '{}', headers: cab });
    assert.equal((await aplicar()).status, 400);
    for (const ruta of ['', 'relativa.gba', path.join(otra, 'no-existe.gba'), local, 'C:\\algo.txt']) {
      assert.equal((await fetch(url('/api/rom'), { method: 'PUT', body: JSON.stringify({ ruta }), headers: cab })).status, 400, ruta);
    }
    const chica = path.join(otra, 'chica.gba');
    fs.writeFileSync(chica, 'no es una rom');
    assert.equal((await fetch(url('/api/rom'), { method: 'PUT', body: JSON.stringify({ ruta: chica }), headers: cab })).status, 400);
    assert.equal((await fetch(url('/api/rom'), { method: 'PUT', body: JSON.stringify({ ruta: rom }), headers: { 'Content-Type': 'application/json' } })).status, 403);
    const r = await (await fetch(url('/api/rom'), { method: 'PUT', body: JSON.stringify({ ruta: `"${rom}"` }), headers: cab })).json();
    assert.deepEqual(r, { ruta: rom, existe: true });
    assert.equal(JSON.parse(fs.readFileSync(local, 'utf8')).rom, rom);
    assert.equal((await fetch(url('/api/islas/isla-coliseo/aplicar'), { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } })).status, 403);
    assert.equal((await fetch(url('/api/islas/isla-coliseo/aplicar'))).status, 405);
    const a = await aplicar();
    assert.equal(a.status, 200);
    assert.deepEqual(await a.json(), { ok: true, salida: 'Listo (solo islas): 91.0 Isla Coliseo' });
    assert.deepEqual(llamadas, [rom], 'el extractor recibe tu ROM tal cual');
  } finally {
    await ed.cerrar();
    for (const c of [pintados, proyectos, otra]) fs.rmSync(c, { recursive: true, force: true });
  }
});

test('el editor: si el extractor falla, lo dice y deja aplicar otra vez', { skip: !hayDatos && 'faltan los datos (corre el extractor)' }, async () => {
  const { crearEditor } = await import('../herramientas/editor/servidor.mjs');
  const otra = temporal('local');
  const rom = path.join(otra, 'rom.gba');
  fs.writeFileSync(rom, Buffer.alloc(2 << 20));
  fs.writeFileSync(path.join(otra, 'local.json'), JSON.stringify({ rom }));
  let veces = 0;
  const ed = crearEditor({ proyectos: otra, pintados: otra, local: path.join(otra, 'local.json'), log: () => {},
    extraer: async () => { veces++; return { ok: false, salida: 'La hoja de NPCs no sale igual' }; } });
  const p = await ed.escuchar(0, '127.0.0.1');
  try {
    for (let k = 0; k < 2; k++) {
      const r = await fetch(`http://127.0.0.1:${p}/api/islas/isla-coliseo/aplicar`, { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json', 'X-Editor': '1' } });
      assert.equal(r.status, 500);
      assert.match((await r.json()).salida, /hoja de NPCs/);
    }
    assert.equal(veces, 2);
  } finally {
    await ed.cerrar();
    fs.rmSync(otra, { recursive: true, force: true });
  }
});
