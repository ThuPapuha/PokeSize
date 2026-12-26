// Pruebas del sintetizador MP2K (publico/audio/mp2k.js) con canciones inventadas: que imite al motor de la GBA
// (altura de la onda del Game Boy, eco del mezclador, eco de las notas, límite y prioridad de voces, muestras
// fijas) y la búsqueda del modo de sonido del juego en una ROM inventada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Reproductor, renderizar, CUADROS_POR_SEGUNDO } from '../publico/audio/mp2k.js';
import { Rom } from '../herramientas/rom.mjs';
import { buscarModoSonido, MODO_ESMERALDA, EV } from '../herramientas/musica.mjs';

const HZ = 26758;
const QUETZAL = { hz: 13379, canales: 12, volumen: 12 };
const cuadro = (n) => Math.round((n * HZ) / CUADROS_POR_SEGUNDO); // muestra de salida donde empieza el cuadro n

// Una canción: pistas = listas de eventos [tick, código, ...]; a 150 de tempo, 1 tick = 1 cuadro
function cancion(pistas, instrumentos, { muestras = {}, reverb = 0, modo = QUETZAL } = {}) {
  return { id: 0, reverb, modo, pistas: pistas.map((ev) => ({ ev, bucle: null })), instrumentos, muestras };
}
const inicio = (voz, vol = 127) => [[0, EV.TEMPO, 150], [0, EV.VOZ, voz], [0, EV.VOL, vol]];

// cruces por cero hacia arriba entre dos tiempos (en segundos): la frecuencia de un tono simple
function frecuencia(L, desde, hasta) {
  let n = 0;
  for (let i = Math.round(desde * HZ) + 1; i < Math.round(hasta * HZ); i++) if (L[i - 1] < 0 && L[i] >= 0) n++;
  return n / (hasta - desde);
}
const pico = (L, a, b) => { let m = 0; for (let i = a; i < b; i++) m = Math.max(m, Math.abs(L[i])); return m; };

test('la onda del Game Boy suena una octava abajo de la cuadrada con la misma nota (como el hardware)', () => {
  const onda = [...Array(16).fill(15), ...Array(16).fill(0)];
  const inst = {
    0: { t: 'cuadrada', hw: 2, ciclo: 2, clave: 60, env: [0, 0, 15, 0] },
    1: { t: 'onda', hw: 3, onda, clave: 60, env: [0, 0, 15, 0] },
  };
  for (const [voz, esperada] of [[0, 439.8], [1, 219.9]]) { // La4 (69): registro 1750 -> 131072/298 y 65536/298 Hz
    const c = cancion([[...inicio(voz), [0, EV.NOTA, 69, 127, 0]]], inst);
    const L = new Float32Array(HZ), R = new Float32Array(HZ);
    new Reproductor(c, new Int8Array(0), HZ).render(L, R);
    const f = frecuencia(L, 0.2, 0.9);
    assert.ok(Math.abs(f - esperada) < 4, `voz ${voz}: ${f.toFixed(1)} Hz, esperaba ${esperada}`);
  }
});

test('el eco del mezclador repite lo que sonó hace 6 y 7 cuadros (no 1 y 2)', () => {
  // una muestra fija cortita (un golpe) que se suelta enseguida
  const s8 = new Int8Array(64);
  s8.fill(127, 0, 8);
  const inst = { 0: { t: 'muestra', m: 0, fija: true, inversa: false, clave: 60, env: [255, 0, 255, 0] } };
  const c = cancion([[...inicio(0), [0, EV.NOTA, 60, 127, 1]]], inst, { muestras: { 0: { inicio: 0, largo: 8, hz: 13379, bucle: null } }, reverb: 127 });
  const r = renderizar(c, s8, HZ, { maxSinBucle: 2 });
  assert.ok(r.L.length > cuadro(14), `el efecto incluye la cola del eco: ${r.L.length} muestras`);
  const golpe = pico(r.L, 0, cuadro(1));
  const entre = pico(r.L, cuadro(1) + 40, cuadro(6) - 40);
  const eco = pico(r.L, cuadro(6) - 40, cuadro(8) + 40);
  assert.ok(golpe > 0.2, `golpe ${golpe}`);
  assert.ok(entre < 0.05, `entre el golpe y el eco no debería sonar nada: ${entre}`);
  assert.ok(eco > 0.08 && eco < golpe, `eco ${eco}`);
});

test('una nota soltada con eco (xIECV/xIECL) se queda sonando bajito esos cuadros', () => {
  const inst = { 0: { t: 'cuadrada', hw: 2, ciclo: 2, clave: 60, env: [0, 0, 15, 0] } };
  const nivelEn = (eco) => {
    const ev = [...inicio(0), ...(eco ? [[0, EV.ECO_VOL, 128], [0, EV.ECO_LARGO, 40]] : []), [0, EV.NOTA, 69, 127, 10]];
    const L = new Float32Array(cuadro(60)), R = new Float32Array(cuadro(60));
    new Reproductor(cancion([ev], inst), new Int8Array(0), HZ).render(L, R);
    return [pico(L, cuadro(2), cuadro(8)), pico(L, cuadro(20), cuadro(35)), pico(L, cuadro(55), cuadro(60))];
  };
  const [sinAntes, sinDespues] = nivelEn(false);
  const [conAntes, conDespues, conFin] = nivelEn(true);
  assert.ok(sinAntes > 0.1 && conAntes > 0.1);
  assert.ok(sinDespues < 0.01, `sin eco la nota se corta al soltarse: ${sinDespues}`);
  assert.ok(conDespues > 0.03 && conDespues < conAntes, `con eco sigue más bajito: ${conDespues}`);
  assert.ok(conFin < 0.01, `y luego se apaga: ${conFin}`);
});

test('límite de voces del modo de sonido: una pista más alta no le quita la voz a una más baja', () => {
  const s8 = new Int8Array(256).fill(40);
  const inst = { 0: { t: 'muestra', m: 0, fija: false, inversa: false, clave: 60, env: [255, 0, 255, 0] } };
  const muestras = { 0: { inicio: 0, largo: 256, hz: 13379, bucle: 0 } };
  const notas = (t, k) => [...inicio(0), [t, EV.NOTA, k, 100, 0]];
  const c = cancion([[...notas(0, 60), [10, EV.NOTA, 72, 100, 0]], [...notas(0, 62), [5, EV.NOTA, 64, 100, 0]], notas(3, 67)], inst,
    { muestras, modo: { hz: 13379, canales: 2, volumen: 12 } });
  const rep = new Reproductor(c, s8, HZ);
  const claves = () => rep.ds.filter((x) => x && !x.muerto).map((x) => x.clave).sort((a, b) => a - b);
  const hasta = (n) => { const L = new Float32Array(cuadro(n) - rep.n), R = new Float32Array(L.length); rep.render(L, R); };
  hasta(2);
  assert.deepEqual(claves(), [60, 62], 'dos voces');
  hasta(4);
  assert.deepEqual(claves(), [60, 62], 'la nota de la pista 2 no suena: las dos voces son de pistas más bajas');
  hasta(7);
  assert.deepEqual(claves(), [60, 64], 'la pista 1 sí puede reemplazar su propia voz');
  hasta(12);
  assert.deepEqual(claves(), [60, 72], 'la pista 0 le quita la voz a la pista más alta (la 1), no a la suya');
});

test('el canal de Game Boy se lo queda la pista más baja hasta que suelta la nota', () => {
  const inst = { 0: { t: 'cuadrada', hw: 1, ciclo: 2, clave: 60, env: [0, 0, 15, 0] } };
  const c = cancion([
    [...inicio(0), [0, EV.NOTA, 60, 127, 0], [6, EV.FIN_NOTA, 60]],
    [...inicio(0), [2, EV.NOTA, 72, 127, 0], [8, EV.NOTA, 74, 127, 0]],
  ], inst);
  const rep = new Reproductor(c, new Int8Array(0), HZ);
  const hasta = (n) => { const L = new Float32Array(cuadro(n) - rep.n), R = new Float32Array(L.length); rep.render(L, R); };
  hasta(4);
  assert.equal(rep.gb[0].clave, 60, 'la nota de la pista 1 no le quita el canal a la de la pista 0');
  hasta(10);
  assert.equal(rep.gb[0].clave, 74, 'ya soltada, la pista 1 lo toma');
  assert.equal(rep.gb[0].pista.indice, 1);
});

test('las muestras fijas van a una muestra por paso del mezclador, sea cual sea su frecuencia', () => {
  const s8 = new Int8Array(1000).fill(30);
  const inst = {
    0: { t: 'muestra', m: 0, fija: true, inversa: false, clave: 60, env: [255, 0, 255, 0] },
    1: { t: 'muestra', m: 0, fija: false, inversa: false, clave: 60, env: [255, 0, 255, 0] },
  };
  const muestras = { 0: { inicio: 0, largo: 1000, hz: 11025, bucle: null } };
  const c = cancion([[...inicio(0), [0, EV.NOTA, 72, 127, 0]], [...inicio(1), [0, EV.NOTA, 72, 127, 0]]], inst, { muestras });
  const rep = new Reproductor(c, s8, HZ);
  rep.render(new Float32Array(100), new Float32Array(100));
  const [fija, normal] = rep.ds;
  assert.equal(fija.paso, 1, 'la fija no cambia de altura ni usa su frecuencia propia');
  assert.ok(Math.abs(normal.paso - (11025 * 2) / 13379) < 1e-9, 'la normal: su frecuencia, una octava arriba (Do5)');
});

test('el modo de sonido se lee de m4aSoundInit (ldr r0 / bl / ldr r0 / bl); si no está, el de Esmeralda', () => {
  const b = Buffer.alloc(0x400);
  const pc = 0x100;
  // ldr r0,[pc,#0x10] / bl / ldr r0,[pc,#0x10] / bl ... y los literales: gCgbChans (IWRAM) y el modo
  b.writeUInt16LE(0x4804, pc); b.writeUInt16LE(0xF000, pc + 2); b.writeUInt16LE(0xF900, pc + 4);
  b.writeUInt16LE(0x4805, pc + 6); b.writeUInt16LE(0xF000, pc + 8); b.writeUInt16LE(0xF900, pc + 10);
  b.writeUInt32LE(0x03007000, ((pc + 4) & ~3) + 4 * 4);
  b.writeUInt32LE(0x0094CC00, ((pc + 6 + 4) & ~3) + 5 * 4);
  assert.deepEqual(buscarModoSonido(new Rom(b)), { hz: 13379, canales: 12, volumen: 12 });
  assert.deepEqual(buscarModoSonido(new Rom(Buffer.alloc(0x400))), MODO_ESMERALDA);
});
