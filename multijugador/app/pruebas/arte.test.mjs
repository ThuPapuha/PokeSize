// Pruebas del arte propio (herramientas/arte.mjs): el dibujo grande de Potter se agrega como una fila más de
// espaldas.png (con la animación de lanzar del chico) y al final de rivales.png (rivales.json porPersonaje), sin
// tocar lo de la ROM, igual si se corre dos veces; los dibujos que no cumplen las reglas de la GBA no entran.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { Imagen } from '../herramientas/rom.mjs';
import { ARTE, CARPETA_ARTE, FRENTE_ROM, agregarArte, conArteMapa, conPokemon, leerPng, revisarDibujo } from '../herramientas/arte.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const INTERFAZ = path.join(AQUI, '..', 'datos', 'combate', 'interfaz');
const ANIM = { quieto: 3, lanzar: [[0, 24], [1, 9], [2, 24], [0, 9], [3, 50]] };
const ARTE_PRUEBA = [{ id: 'papu', espalda: 'e.png', frente: 'f.png', como: 'chico' }];

// una imagen w x h pintada con color(x, y) -> [r, g, b, a] o null (transparente)
function pintar(w, h, color) {
  const img = new Imagen(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = color(x, y);
    if (c) img.pon(x, y, c.slice(0, 3), c[3] ?? 255);
  }
  return img;
}
const pixel = (img, x, y) => [...img.px.subarray((y * img.w + x) * 4, (y * img.w + x) * 4 + 4)];

function preparar({ espalda, frente } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arte-'));
  const interfaz = path.join(dir, 'interfaz'), arte = path.join(dir, 'arte');
  fs.mkdirSync(interfaz); fs.mkdirSync(arte);
  // espaldas de la ROM: chico (fila 0, rojo) y chica (fila 1, azul), 4 cuadros
  fs.writeFileSync(path.join(interfaz, 'espaldas.png'), pintar(256, 128, (x, y) => (x % 64 < 32 ? (y < 64 ? [200, 0, 0] : [0, 0, 200]) : null)).png());
  fs.writeFileSync(path.join(interfaz, 'espaldas.json'), JSON.stringify({ ids: ['chico', 'chica'], cuadros: [4, 4], paletas: [['#c80000'], ['#0000c8']], anims: [ANIM, { ...ANIM, quieto: 2 }] }));
  // rivales de la ROM: 4 dibujos, 2 por fila
  fs.writeFileSync(path.join(interfaz, 'rivales.png'), pintar(128, 128, () => [0, 150, 0]).png());
  fs.writeFileSync(path.join(interfaz, 'rivales.json'), JSON.stringify({ cuantos: 4, porFila: 2, porGrafico: { 5: 1 }, porClase: {}, generico: 0 }));
  if (espalda) fs.writeFileSync(path.join(arte, 'e.png'), espalda.png());
  if (frente) fs.writeFileSync(path.join(arte, 'f.png'), frente.png());
  return { dir, interfaz, arte };
}
const leer = (dir, f) => (f.endsWith('.json') ? JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) : leerPng(fs.readFileSync(path.join(dir, f))));

const ESPALDA = pintar(256, 64, (x, y) => (y < 8 ? null : x % 64 < 10 ? [10, 20, 30] : [250, 240, 230]));
const FRENTE = pintar(64, 64, (x) => (x < 16 ? null : [90, 90, 90]));

test('Potter entra como una fila más de espaldas, con la animación del chico, sin tocar la ROM', () => {
  const { dir, interfaz, arte } = preparar({ espalda: ESPALDA, frente: FRENTE });
  try {
    const r = agregarArte(interfaz, arte, ARTE_PRUEBA);
    assert.deepEqual(r, { espaldas: ['papu'], frentes: ['papu'], avisos: [] });
    const info = leer(interfaz, 'espaldas.json'), hoja = leer(interfaz, 'espaldas.png');
    assert.deepEqual(info.ids, ['chico', 'chica', 'papu']);
    assert.deepEqual(info.cuadros, [4, 4, 4]);
    assert.deepEqual(info.anims[2], ANIM, 'la del chico');
    assert.deepEqual(info.paletas[2], ['#0a141e', '#faf0e6']);
    assert.deepEqual([hoja.w, hoja.h], [256, 192]);
    assert.deepEqual(pixel(hoja, 5, 10), [200, 0, 0, 255], 'el chico sigue igual');
    assert.deepEqual(pixel(hoja, 5, 70), [0, 0, 200, 255], 'la chica sigue igual');
    assert.deepEqual(pixel(hoja, 40, 10)[3], 0);
    assert.deepEqual(pixel(hoja, 5, 128 + 10), [10, 20, 30, 255], 'Potter en la fila 2');
    assert.deepEqual(pixel(hoja, 200, 128 + 3)[3], 0, 'con su transparente');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Potter de frente va al final de rivales.png y rivales.json dice de quién es cada uno', () => {
  const { dir, interfaz, arte } = preparar({ espalda: ESPALDA, frente: FRENTE });
  try {
    agregarArte(interfaz, arte, ARTE_PRUEBA);
    const info = leer(interfaz, 'rivales.json'), hoja = leer(interfaz, 'rivales.png');
    assert.equal(info.cuantos, 5);
    assert.deepEqual(info.propios, { papu: 4 });
    // en esta ROM de mentira (4 dibujos) no existen el 71 ni el 72 del chico y la chica
    assert.deepEqual(info.porPersonaje, { papu: 4 });
    assert.deepEqual(info.porGrafico, { 5: 1 }, 'lo de la ROM queda igual');
    assert.deepEqual([hoja.w, hoja.h], [128, 192], 'crece una fila');
    assert.deepEqual(pixel(hoja, 70, 70), [0, 150, 0, 255]);
    assert.deepEqual(pixel(hoja, 20, 128 + 5), [90, 90, 90, 255], 'el dibujo 4: fila 2, columna 0');
    assert.equal(pixel(hoja, 5, 128 + 5)[3], 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('correrlo otra vez deja lo mismo, y un dibujo nuevo reemplaza al anterior en su lugar', () => {
  const { dir, interfaz, arte } = preparar({ espalda: ESPALDA, frente: FRENTE });
  try {
    agregarArte(interfaz, arte, ARTE_PRUEBA);
    const antes = ['espaldas.png', 'espaldas.json', 'rivales.png', 'rivales.json'].map((f) => fs.readFileSync(path.join(interfaz, f)));
    agregarArte(interfaz, arte, ARTE_PRUEBA);
    ['espaldas.png', 'espaldas.json', 'rivales.png', 'rivales.json'].forEach((f, i) => assert.ok(fs.readFileSync(path.join(interfaz, f)).equals(antes[i]), `${f} igual`));
    // otro dibujo de frente (más angosto): borra el anterior
    fs.writeFileSync(path.join(arte, 'f.png'), pintar(64, 64, (x) => (x >= 32 ? [1, 2, 3] : null)).png());
    agregarArte(interfaz, arte, ARTE_PRUEBA);
    const info = leer(interfaz, 'rivales.json'), hoja = leer(interfaz, 'rivales.png');
    assert.equal(info.cuantos, 5);
    assert.deepEqual(info.propios, { papu: 4 });
    assert.equal(pixel(hoja, 20, 128 + 5)[3], 0, 'no quedan restos del anterior');
    assert.deepEqual(pixel(hoja, 40, 128 + 5), [1, 2, 3, 255]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('los dibujos que no cumplen las reglas de la GBA no entran (y avisa por qué)', () => {
  const muchos = pintar(256, 64, (x) => [x % 16 * 10, 0, 0]); // 16 colores
  const medio = pintar(64, 64, (x) => (x < 4 ? [0, 0, 0, 128] : [0, 0, 0]));
  const { dir, interfaz, arte } = preparar({ espalda: muchos, frente: medio });
  try {
    const r = agregarArte(interfaz, arte, ARTE_PRUEBA);
    assert.deepEqual([r.espaldas, r.frentes], [[], []]);
    assert.equal(r.avisos.length, 2);
    assert.match(r.avisos[0], /e\.png: tiene 16 colores y el máximo es 15/);
    assert.match(r.avisos[1], /f\.png: .*semitransparentes/);
    assert.deepEqual(leer(interfaz, 'espaldas.json').ids, ['chico', 'chica']);
    assert.equal(leer(interfaz, 'rivales.json').cuantos, 4);
    assert.throws(() => revisarDibujo(pintar(64, 32, () => [0, 0, 0]), { ancho: 64, alto: 64 }), /mide 64x32 y debe medir 64x64/);
    assert.throws(() => revisarDibujo(pintar(64, 64, () => null), { ancho: 64, alto: 64 }), /vacío/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('sin archivos de arte no cambia nada', () => {
  const { dir, interfaz, arte } = preparar();
  try {
    assert.deepEqual(agregarArte(interfaz, arte, ARTE_PRUEBA), { espaldas: [], frentes: [], avisos: [] });
    assert.deepEqual(leer(interfaz, 'espaldas.json').ids, ['chico', 'chica']);
    assert.deepEqual(leer(interfaz, 'rivales.json').porPersonaje, {});
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// PNG con paleta de 4 bits y transparente (como los guarda un editor de pixel art)
function pngConPaleta(w, h, indices, paleta, trns) {
  const trozo = (tipo, d) => {
    const t = Buffer.from(tipo, 'ascii'), l = Buffer.alloc(4), c = Buffer.alloc(4);
    l.writeUInt32BE(d.length); c.writeUInt32BE(zlib.crc32(Buffer.concat([t, d])) >>> 0);
    return Buffer.concat([l, t, d, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 4; ihdr[9] = 3;
  const fila = Math.ceil(w / 2), crudo = Buffer.alloc(h * (fila + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) crudo[y * (fila + 1) + 1 + (x >> 1)] |= indices[y * w + x] << (x & 1 ? 0 : 4);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), trozo('IHDR', ihdr), trozo('PLTE', Buffer.from(paleta.flat())),
    trozo('tRNS', Buffer.from(trns)), trozo('IDAT', zlib.deflateSync(crudo)), trozo('IEND', Buffer.alloc(0))]);
}

test('lee PNG con paleta (4 bits, con transparente) además de RGBA', () => {
  const img = leerPng(pngConPaleta(3, 2, [0, 1, 2, 2, 1, 0], [[9, 9, 9], [255, 0, 0], [0, 0, 255]], [0]));
  assert.deepEqual([img.w, img.h], [3, 2]);
  assert.equal(pixel(img, 0, 0)[3], 0);
  assert.deepEqual(pixel(img, 1, 0), [255, 0, 0, 255]);
  assert.deepEqual(pixel(img, 2, 0), [0, 0, 255, 255]);
  assert.deepEqual(pixel(img, 0, 1), [0, 0, 255, 255]);
  assert.equal(pixel(img, 2, 1)[3], 0);
  const rgba = pintar(5, 3, (x, y) => (x === y ? null : [x * 40, y * 80, 7]));
  assert.ok(leerPng(rgba.png()).px.equals(rgba.px), 'RGBA de ida y vuelta');
  assert.throws(() => leerPng(Buffer.from('hola')), /no es PNG/);
});

test('el dibujo de Potter que hizo el usuario cumple las reglas', () => {
  const potter = ARTE.find((a) => a.id === 'papu');
  assert.ok(potter, 'Potter sigue siendo el id papu (las apariencias guardadas lo usan)');
  const espalda = leerPng(fs.readFileSync(path.join(CARPETA_ARTE, potter.espalda)));
  const frente = leerPng(fs.readFileSync(path.join(CARPETA_ARTE, potter.frente)));
  assert.ok(revisarDibujo(espalda, { ancho: 256, alto: 64 }).length <= 15);
  assert.ok(revisarDibujo(frente, { ancho: 64, alto: 64 }).length <= 15);
  assert.deepEqual(FRENTE_ROM, { chico: 71, chica: 72 });
});

const hayDatos = fs.existsSync(path.join(INTERFAZ, 'espaldas.json')) && fs.existsSync(path.join(INTERFAZ, 'rivales.json'));
test('los datos del juego ya traen a Potter grande', { skip: hayDatos ? false : 'falta datos/combate/interfaz (corre el extractor)' }, () => {
  const esp = leer(INTERFAZ, 'espaldas.json'), riv = leer(INTERFAZ, 'rivales.json');
  const fila = esp.ids.indexOf('papu');
  assert.ok(fila >= 2, 'corre node herramientas/arte.mjs');
  const hoja = leer(INTERFAZ, 'espaldas.png'), dibujo = leerPng(fs.readFileSync(path.join(CARPETA_ARTE, 'potter-espalda.png')));
  for (let y = 0; y < 64; y++) for (let x = 0; x < 256; x += 3) assert.deepEqual(pixel(hoja, x, fila * 64 + y), pixel(dibujo, x, y));
  assert.equal(riv.porPersonaje.papu, riv.propios.papu);
  assert.equal(riv.porPersonaje.chico, 71);
  assert.equal(riv.porPersonaje.chica, 72);
});

test('los personajes POKéMON van al final del atlas con su especie, cada quien mirando a donde toca', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pokemon-')), base = { atlas: pintar(288, 32, () => [99, 50, 1]), personajes: [{ id: 'papu' }] };
  // cada cuadro de un color: [abajo, abajo, 2, 2, 4, 4] y la fila de arriba vacía
  const hoja = (v) => pintar(192, 32, (x, y) => (y ? [Math.floor(x / 32) * 40, v, 0] : null));
  const lista = [{ id: 'uno', nombre: 'Uno', especie: 1 }, { id: 'dos', nombre: 'Dos', especie: 2 }, { id: 'nada', nombre: 'Nada', especie: 3 }];
  try {
    assert.deepEqual(conPokemon(base, dir, lista), base, 'sin los seguidores no cambia nada');
    fs.writeFileSync(path.join(dir, 'indice.json'), JSON.stringify({ especies: [0, 379, 751, 0] }));
    fs.writeFileSync(path.join(dir, '379.png'), hoja(1).png());
    fs.writeFileSync(path.join(dir, '751.png'), hoja(2).png());
    const una = conPokemon(base, dir, lista), dos = conPokemon(una, dir, lista);
    assert.deepEqual(una.personajes.slice(1), [{ id: 'uno', cuadros: 9, nombre: 'Uno', especie: 1 }, { id: 'dos', cuadros: 9, nombre: 'Dos', especie: 2 }]);
    assert.deepEqual(dos, una, 'otra vez deja lo mismo');
    const columnas = (fila) => Array.from({ length: 9 }, (_, k) => pixel(una.atlas, k * 16 + 8, fila * 32 + 9)[0] / 40);
    assert.deepEqual(columnas(1), [0, 4, 2, 0, 1, 4, 5, 2, 3]);
    assert.deepEqual(columnas(2), [0, 2, 4, 0, 1, 2, 3, 4, 5], 'el de la hoja volteada');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Des y Papuha conservan las 18 poses, sus paletas y la fila de Potter al regenerar', () => {
  const base = { atlas: pintar(288, 32, () => [99, 50, 1]), personajes: [{ id: 'papu' }] };
  const una = conArteMapa(base), dos = conArteMapa(una);
  assert.deepEqual(dos.personajes.map((p) => p.id), ['papu', 'des', 'papuha']);
  assert.deepEqual(dos, una);
  assert.ok(dos.atlas.px.subarray(0, base.atlas.px.length).equals(base.atlas.px));
  for (const [fila, personaje] of dos.personajes.entries()) {
    if (!fila) continue;
    assert.equal(personaje.cuadros, 18);
    assert.equal(personaje.nombre, fila === 1 ? 'Des' : 'Papuha');
    const hoja = leer(CARPETA_ARTE, personaje.id + '-mapa.png');
    const inicio = fila * hoja.px.length;
    assert.ok(dos.atlas.px.subarray(inicio, inicio + hoja.px.length).equals(hoja.px));
    assert.equal(personaje.paleta.length, 16);
    for (let n = 0; n < personaje.cuadros; n++) {
      const pose = new Set();
      for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++) pose.add(pixel(hoja, n * 16 + x, y)[3]);
      assert.deepEqual(pose, new Set([0, 255]));
    }
  }
});

for (const [id, base] of [['des', 'chica'], ['papuha', 'chico']]) {
  test(id + ' muestra su frente en duelos y sus cuatro poses de lanzamiento', { skip: !hayDatos }, () => {
    const esp = leer(INTERFAZ, 'espaldas.json'), riv = leer(INTERFAZ, 'rivales.json');
    const fila = esp.ids.indexOf(id), n = riv.porPersonaje[id];
    assert.equal(esp.cuadros[fila], 4);
    assert.deepEqual(esp.anims[fila], esp.anims[esp.ids.indexOf(base)]);
    assert.ok(n >= 0 && n < riv.cuantos && n !== riv.porPersonaje.papu);
    for (const [archivo, hoja, sx, sy, ancho] of [
      [id + '-frente.png', 'rivales.png', n % riv.porFila * 64, Math.floor(n / riv.porFila) * 64, 64],
      [id + '-espalda.png', 'espaldas.png', 0, fila * 64, 256],
    ]) {
      const dibujo = leer(CARPETA_ARTE, archivo), atlas = leer(INTERFAZ, hoja);
      revisarDibujo(dibujo, { ancho, alto: 64 });
      for (let y = 0; y < 64; y++) {
        const start = ((sy + y) * atlas.w + sx) * 4;
        assert.deepEqual(atlas.px.subarray(start, start + ancho * 4), dibujo.px.subarray(y * ancho * 4, (y + 1) * ancho * 4));
      }
    }
  });
}
