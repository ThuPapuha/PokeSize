// Pruebas de los gritos de los Pokémon: la tabla de la ROM (con una ROM inventada), a quién le toca cada muestra,
// los que se bajan de internet (nombres de archivo, .wav, juntarlos) y, si están, los datos sacados de tu ROM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Rom } from '../herramientas/rom.mjs';
import { buscarTablaGritos, extraerGritos } from '../herramientas/gritos.mjs';
import { archivoDe, leerWav, juntarGritosRed } from '../herramientas/gritosRed.mjs';
import { MODOS_GRITO } from '../publico/sonido.js';

const B = 0x08000000;

// Una ROM con n muestras PCM (la i-ésima de largo 100 + i, llena con el valor i) y la tabla de gritos: `apunta[k]` =
// la muestra de la entrada k; las primeras `sinComprimir` entradas son 0x00 (como Kanto y Johto en Quetzal), las
// demás 0x20, y detrás la misma tabla al revés (0x30). Delante va un instrumento cualquiera que no es de grito.
function romInventada(apunta, { sinComprimir = 0, muestras = 8, vacia = -1 } = {}) {
  const b = Buffer.alloc(0x20000);
  const dir = [];
  let o = 0x100;
  for (let i = 0; i < muestras; i++) {
    const tam = i === vacia ? 1 : 100 + i;
    b.writeUInt16LE(0, o); b.writeUInt32LE(8000 * 1024, o + 4); b.writeUInt32LE(tam, o + 12);
    b.fill(i, o + 16, o + 16 + tam);
    dir.push(o);
    o += (16 + tam + 3) & ~3;
  }
  const instrumento = (p, tipo, destino, release = 0) => {
    b[p] = tipo; b[p + 1] = 60; b.writeUInt32LE(B + destino, p + 4);
    b[p + 8] = 0xFF; b[p + 9] = 0; b[p + 10] = 0xFF; b[p + 11] = release;
  };
  const tabla = (o + 0x40) & ~3;
  instrumento(tabla - 12, 0x00, dir[0], 0xA5); // otro instrumento justo antes: no es parte de la tabla
  apunta.forEach((m, k) => instrumento(tabla + k * 12, k < sinComprimir ? 0x00 : 0x20, dir[m]));
  apunta.forEach((m, k) => instrumento(tabla + (apunta.length + k) * 12, 0x30, dir[m]));
  return { rom: new Rom(b), tabla };
}

test('la tabla de gritos empieza en su primera entrada aunque las primeras sean 0x00 (sin comprimir)', () => {
  const apunta = Array.from({ length: 450 }, (_, k) => k % 8);
  const { rom, tabla } = romInventada(apunta, { sinComprimir: 251 });
  // antes se buscaba la corrida de 0x20 y la tabla quedaba corrida 251 lugares (Bulbasaur sonaba como Treecko)
  assert.deepEqual(buscarTablaGritos(rom), { o: tabla, n: 450 });
});

test('cada especie usa su muestra, la de su forma base si la suya es de otro, y si no hay queda en "faltan"', () => {
  // especies: 1 A (num 1), 2 B (num 2), 3 C (num 3), 4 forma de A con muestra propia, 5 forma de B que apunta a
  // la muestra de C (relleno), 6 forma de C; la muestra 0 está vacía (como las de Kanto y Johto)
  const especies = [null, { n: 'A', num: 1 }, { n: 'B', num: 2 }, { n: 'C', num: 3 }, { n: 'A mega', num: 1 }, { n: 'B forma', num: 2 }, { n: 'C forma', num: 3 }];
  const apunta = Array(450).fill(7);
  Object.assign(apunta, [0, 2, 3, 4, 3, 3]); // entrada k = especie k + 1
  const { rom } = romInventada(apunta, { vacia: 0 });
  const r = extraerGritos(rom, especies);
  assert.equal(r.de[1], 0, 'A: su muestra está vacía');
  assert.equal(r.de[2], 2, 'B: la suya');
  assert.equal(r.de[3], 3, 'C: la suya');
  assert.equal(r.de[4], 4, 'la mega de A: la suya propia');
  assert.equal(r.de[5], 2, 'la forma de B apunta a la de C: usa la de B');
  assert.equal(r.de[6], 3, 'la forma de C comparte la de C');
  assert.deepEqual([...r.faltan], [[1, 1]]);
  assert.deepEqual([...r.gritos.keys()].sort(), [2, 3, 4]);
  assert.equal(r.gritos.get(3).pcm.length, 103);
  assert.equal(r.gritos.get(3).hz, 8000);
});

test('los nombres de archivo de los gritos de internet', () => {
  const archivos = ['bulbasaur', 'farfetchd', 'nidoran_f', 'nidoran_m', 'mr_mime', 'ho_oh', 'porygon_z', 'type_null', 'flabebe', 'shaymin_sky', 'shaymin_land', 'mime_jr', 'sirfetchd', 'jangmo_o'];
  const casos = {
    Bulbasaur: 'bulbasaur', 'Farfetch’d': 'farfetchd', "Farfetch'd": 'farfetchd', 'Nidoran♀': 'nidoran_f', 'Nidoran♂': 'nidoran_m',
    'Mr. Mime': 'mr_mime', 'Ho-Oh': 'ho_oh', 'Porygon-Z': 'porygon_z', 'Type: Null': 'type_null', 'Flabébé': 'flabebe',
    Shaymin: 'shaymin_land', 'Mime Jr.': 'mime_jr', 'Sirfetch’d': 'sirfetchd', 'Jangmo-o': 'jangmo_o', Browt: null,
  };
  for (const [n, a] of Object.entries(casos)) assert.equal(archivoDe(n, archivos), a, n);
});

function wav({ hz, bits, canales = 1, muestras }) {
  const datos = Buffer.alloc(muestras.length * canales * bits / 8);
  muestras.forEach((v, i) => {
    for (let c = 0; c < canales; c++) {
      const o = (i * canales + c) * bits / 8;
      if (bits === 8) datos[o] = v + 128; else datos.writeInt16LE(v * 256, o);
    }
  });
  const fmt = Buffer.alloc(24);
  fmt.write('fmt ', 0); fmt.writeUInt32LE(16, 4); fmt.writeUInt16LE(1, 8); fmt.writeUInt16LE(canales, 10);
  fmt.writeUInt32LE(hz, 12); fmt.writeUInt32LE(hz * canales * bits / 8, 16); fmt.writeUInt16LE(canales * bits / 8, 20); fmt.writeUInt16LE(bits, 22);
  const cab = Buffer.alloc(8); cab.write('data', 0); cab.writeUInt32LE(datos.length, 4);
  const riff = Buffer.alloc(12); riff.write('RIFF', 0); riff.writeUInt32LE(4 + fmt.length + cab.length + datos.length, 4); riff.write('WAVE', 8);
  return Buffer.concat([riff, fmt, cab, datos]);
}

test('un .wav de 8 o 16 bits pasa a PCM de 8 bits con signo', () => {
  const m = [0, 10, -10, 127, -128];
  for (const [bits, canales] of [[8, 1], [16, 1], [16, 2]]) {
    const g = leerWav(wav({ hz: 10512, bits, canales, muestras: m }));
    assert.equal(g.hz, 10512);
    assert.deepEqual([...new Int8Array(g.pcm.buffer, g.pcm.byteOffset, g.pcm.length)], m, `${bits} bits, ${canales} canales`);
  }
  assert.throws(() => leerWav(Buffer.from('no es un wav')));
});

test('los gritos bajados se juntan con los de la ROM y salen de "faltan"', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gritos-'));
  try {
    fs.mkdirSync(path.join(dir, 'gritos'));
    fs.mkdirSync(path.join(dir, 'gritos-red'));
    fs.writeFileSync(path.join(dir, 'gritos', '252.pcm'), Buffer.alloc(10));
    const de = Array(10).fill(0);
    fs.writeFileSync(path.join(dir, 'gritos.json'), JSON.stringify({ hz: { 252: 8000 }, de, faltan: [[1, 'Bulbasaur', [1, 7]], [2, 'Ivysaur', [2]]] }));
    fs.writeFileSync(path.join(dir, 'gritos-red', '1.wav'), wav({ hz: 10512, bits: 8, muestras: [1, 2, 3] }));
    assert.equal(juntarGritosRed(dir), 1);
    const ind = JSON.parse(fs.readFileSync(path.join(dir, 'gritos.json'), 'utf8'));
    assert.equal(ind.de[1], 1);
    assert.equal(ind.de[7], 1, 'sus formas sin grito también');
    assert.equal(ind.hz[1], 10512);
    assert.deepEqual(ind.faltan, [[2, 'Ivysaur', [2]]]);
    assert.deepEqual([...fs.readFileSync(path.join(dir, 'gritos', '1.pcm'))], [1, 2, 3]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('los modos de grito son los de la ROM (CRY_MODE_*)', () => {
  assert.equal(MODOS_GRITO.length, 13);
  assert.deepEqual(MODOS_GRITO[0], { l: 140, r: 0, t: 15360, c: 0, v: 120 }); // normal: tal cual, se corta a los 140 cuadros
  assert.equal(MODOS_GRITO[2].t, 15600); // al aparecer: un poco más agudo, con coro
  assert.equal(MODOS_GRITO[5].t, 14440); // al debilitarse: más grave
  assert.ok(MODOS_GRITO[9].rev && MODOS_GRITO[4].rev); // Gruñido y el eco empiezan al revés
});

// ------------------------------------------------------------ con los datos de tu ROM (si ya se sacaron)

const DATOS = new URL('../datos/', import.meta.url);
const hay = fs.existsSync(new URL('audio/gritos.json', DATOS)) && fs.existsSync(new URL('combate/especies.json', DATOS));

test('cada Pokémon tiene su propio grito (ninguno usa el de otro) y Bulbasaur no suena como Treecko', { skip: !hay && 'faltan datos/' }, () => {
  const ind = JSON.parse(fs.readFileSync(new URL('audio/gritos.json', DATOS), 'utf8'));
  const especies = JSON.parse(fs.readFileSync(new URL('combate/especies.json', DATOS), 'utf8'));
  const lista = Array.isArray(especies) ? especies : especies.especies;
  const num = (sp) => lista[sp]?.num;
  // el archivo que usa una especie es de una especie de su mismo número nacional
  const ajenos = [];
  ind.de.forEach((k, sp) => { if (k && num(k) !== num(sp)) ajenos.push(`${lista[sp].n} -> ${lista[k]?.n}`); });
  assert.deepEqual(ajenos, []);
  // todos los del 1 al 1025 tienen grito (los de Kanto y Johto, de internet)
  const conGrito = new Set(), todos = new Set();
  lista.forEach((e, sp) => { if (e && e.num <= 1025) { todos.add(e.num); if (ind.de[sp]) conGrito.add(e.num); } });
  const sin = [...todos].filter((n) => !conGrito.has(n));
  assert.deepEqual(sin, [], 'sin grito (¿falta correr node herramientas/gritosRed.mjs?)');
  const bulba = lista.findIndex((e) => e?.n === 'Bulbasaur'), treecko = lista.findIndex((e) => e?.n === 'Treecko');
  assert.notEqual(ind.de[bulba], ind.de[treecko]);
  // el de Treecko es el de la ROM: 4380 muestras a 8000 Hz (0,55 s, como el original)
  assert.equal(ind.hz[ind.de[treecko]], 8000);
  assert.equal(fs.statSync(new URL(`audio/gritos/${ind.de[treecko]}.pcm`, DATOS)).size, 4380);
});
