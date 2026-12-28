// Pruebas del motor de animaciones traducido (publico/gba). Las que necesitan datos/anim (salen de la ROM)
// se saltan si no están.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { armarRom, expandirRom, TAM_ROM } from '../publico/gba/romDispersa.js';
import { crearNucleo } from '../publico/gba/nucleo.js';

const DATOS = new URL('../datos/anim/', import.meta.url);
const hayMotor = fs.existsSync(new URL('motor.js', DATOS)) && fs.existsSync(new URL('rom.bin', DATOS));

test('rom.bin: los tramos marcados vuelven igual y lo demás queda en cero', () => {
  const rom = new Uint8Array(TAM_ROM);
  for (let i = 0; i < 4096; i++) rom[0x100000 + i] = (i * 7) & 255;
  rom[0x1FFFFFF] = 0xAB;
  const marcas = new Uint8Array(TAM_ROM);
  marcas.fill(1, 0x100010, 0x100020);
  marcas.fill(1, 0x100030, 0x100040); // a menos de 32 bytes: se junta con el anterior
  marcas[0x1FFFFFF] = 1;
  const { bin, tramos } = armarRom(rom, marcas);
  assert.equal(tramos, 2);
  const vuelta = expandirRom(bin);
  for (let i = 0x100010; i < 0x100040; i++) assert.equal(vuelta[i], rom[i]);
  assert.equal(vuelta[0x100000], 0);
  assert.equal(vuelta[0x100050], 0);
  assert.equal(vuelta[0x1FFFFFF], 0xAB);
});

test('rom.bin: rechaza archivos que no son o tramos fuera de la ROM', () => {
  assert.throws(() => expandirRom(new Uint8Array(16)), /no es una imagen dispersa/);
  const malo = new Uint8Array(28);
  const dv = new DataView(malo.buffer);
  dv.setUint32(0, 0x42525A51, true); dv.setUint32(4, 1, true); dv.setUint32(8, 1, true);
  dv.setUint32(12, TAM_ROM - 2, true); dv.setUint32(16, 8, true);
  assert.throws(() => expandirRom(malo), /fuera de rango/);
});

test('núcleo: la ROM no se escribe y la traza marca solo lo leído', () => {
  const traza = new Uint8Array(TAM_ROM);
  const n = crearNucleo({ traza });
  n.rom.u8[0x10] = 0x34; n.rom.u8[0x11] = 0x12;
  assert.equal(n.$r16(0x08000010), 0x1234);
  n.$w16(0x08000010, 0xFFFF);
  assert.equal(n.$r16(0x08000010), 0x1234);
  assert.deepEqual([...traza.subarray(0x0E, 0x14)], [0, 0, 1, 1, 0, 0]);
  n.$w32(0x02000000, 0xDEADBEEF);
  assert.equal(n.$r32(0x02000000), 0xDEADBEEF);
  assert.equal(traza[0], 0);
});

test('dobles en el GBA: cuatro sprites, ataque cruzado y un puesto libre sin mover al compañero', { skip: !hayMotor && 'falta datos/anim' }, async () => {
  const modulo = await import(new URL('motor.js', DATOS).href);
  const { EscenaGba } = await import('../publico/gba/escena.js');
  const { EscenaCombate } = await import('../publico/escenaCombate.js');
  const rom = expandirRom(new Uint8Array(fs.readFileSync(new URL('rom.bin', DATOS))));
  const escena = Object.create(EscenaCombate.prototype); // sin el lienzo del navegador
  const esc = escena.esc = new EscenaGba(modulo, rom);
  escena.empezar(8, true);
  const mons = [9, 6, 3, 25].map(especie => ({ especie }));
  escena.ponerMons(mons);
  escena.paso([], true);
  assert.deepEqual(esc.batalladores.map(b => b.mon.especie), [6, 3, 25, 9]);
  assert.ok(escena.movimiento(85, { atacante: 3, objetivo: 0 }));
  assert.equal(esc.n.$r8(esc.p.sim('gBattlerAttacker')), 2);
  assert.equal(esc.n.$r8(esc.p.sim('gBattlerTarget')), 3);
  for (let k = 0; escena.animando && k < 900; k++) escena.paso([], false);
  assert.equal(escena.animando, false);
  mons[1] = null;
  escena.ponerMons(mons);
  escena.paso([], true);
  assert.deepEqual(esc.batalladores.map(b => b.mon?.especie), [undefined, 3, 25, 9]);
  escena.empezar(0);
  escena.ponerMons(mons.slice(2));
  assert.deepEqual(esc.batalladores.map(b => b.mon.especie), [25, 3]);
});

test('animaciones del juego: Surf, Puño Fuego y Destructor terminan con la ROM dispersa', { skip: !hayMotor && 'falta datos/anim (correr el extractor)' }, async () => {
  const modulo = await import(new URL('motor.js', DATOS).href);
  const { EscenaGba } = await import('../publico/gba/escena.js');
  const rom = expandirRom(new Uint8Array(fs.readFileSync(new URL('rom.bin', DATOS))));
  const sonidos = [];
  const esc = new EscenaGba(modulo, rom, { se: (id) => sonidos.push(id) });
  for (const [mov, sonido] of [[57, 163], [7, null], [1, 134]]) {
    esc.preparar({ jugador: [{ especie: 6 }], rival: [{ especie: 9 }], terreno: 9 });
    sonidos.length = 0;
    assert.ok(esc.lanzarMovimiento(mov, 0, 1));
    let cuadros = 0;
    while (esc.animando && cuadros < 900) { esc.paso({ dibujar: cuadros % 10 === 0 }); cuadros++; }
    assert.ok(!esc.animando, `el movimiento ${mov} no termina`);
    assert.ok(cuadros > 10);
    if (sonido) assert.ok(sonidos.includes(sonido), `el movimiento ${mov} no tocó el efecto ${sonido}`);
  }
  // algo se dibujó: la pantalla no queda toda de un color
  assert.ok(new Set(esc.pantalla).size > 8);
});

test('animaciones del juego: estadísticas, estados, clima y megaevolución (cambia el sprite a mitad)', { skip: !hayMotor && 'falta datos/anim (correr el extractor)' }, async () => {
  const modulo = await import(new URL('motor.js', DATOS).href);
  const { EscenaGba } = await import('../publico/gba/escena.js');
  const rom = expandirRom(new Uint8Array(fs.readFileSync(new URL('rom.bin', DATOS))));
  const cambios = [];
  const esc = new EscenaGba(modulo, rom, { alTransformar: (b, sp) => cambios.push([b, sp]) });
  const terminar = (nombre) => {
    let cuadros = 0;
    while (esc.animando && cuadros < 900) { esc.paso({ dibujar: cuadros % 10 === 0 }); cuadros++; }
    assert.ok(!esc.animando, `${nombre} no termina`);
    assert.ok(cuadros > 10, `${nombre} terminó enseguida`);
  };
  const combate = { jugador: [{ especie: 6 }], rival: [{ especie: 9 }], terreno: 9 };
  // Ataque +1 (STAT_ANIM_PLUS1 + STAT_ATK), varias a la vez, Velocidad -2; veneno; lluvia
  for (const [tabla, id, b, arg] of [['general', 0, 0, 14], ['general', 0, 1, 55], ['general', 0, 1, 45], ['estado', 0, 1, 0], ['general', 9, 0, 0]]) {
    esc.preparar(combate);
    assert.ok(esc.lanzarAnimacion(tabla, id, b, b, { arg }), `${tabla} ${id}`);
    terminar(`${tabla} ${id} (arg ${arg})`);
  }
  // megaevolución: el Pokémon ya tiene la especie nueva y la animación cambia su sprite
  esc.preparar(combate);
  esc.batalladores[0].mon.especie = 3;
  assert.ok(esc.lanzarAnimacion('general', 22, 0, 0));
  terminar('megaevolución');
  assert.deepEqual(cambios, [[0, 3]]);
  // lo que no corresponde no se lanza
  esc.preparar(combate);
  assert.equal(esc.lanzarAnimacion('general', 60, 0, 0), false);
  assert.equal(esc.lanzarAnimacion('general', -1, 0, 0), false);
  assert.equal(esc.lanzarAnimacion('constructor', 0, 0, 0), false);
  assert.equal(esc.lanzarAnimacion('estado', 0, 2, 2), false); // batallador que no está en un combate individual
  assert.equal(esc.lanzarAnimacion('general', 1.5, 0, 0), false);
});

test('azar del juego: SFC32 como random.c, sembrado en cada preparar', { skip: !hayMotor && 'falta datos/anim (correr el extractor)' }, async () => {
  const modulo = await import(new URL('motor.js', DATOS).href);
  const { EscenaGba } = await import('../publico/gba/escena.js');
  const rom = expandirRom(new Uint8Array(fs.readFileSync(new URL('rom.bin', DATOS))));
  const esc = new EscenaGba(modulo, rom, {}, { semilla: 7 });
  const combate = { jugador: [{ especie: 6 }], rival: [{ especie: 9 }], terreno: 9 };
  const tres = () => [0, 1, 2].map(() => esc.n.$G.Random32());
  esc.preparar(combate);
  // SFC32_Seed(7, STREAM1) da 0xC9369CE6, 0x50D4BD24, 0xD7789F06, 0xAD459F88, 0x8CE4464A... (calculado aparte);
  // preparar corre dos cuadros y en cada VBlank el azar avanza uno, como en el juego
  const esperados = [0xD7789F06, 0xAD459F88, 0x8CE4464A];
  assert.deepEqual(tres(), esperados);
  esc.preparar(combate);
  assert.deepEqual(tres(), esperados);
  esc.semilla = 8;
  esc.preparar(combate);
  assert.notDeepEqual(tres(), esperados);
  // una animación que usa Random() lo marca
  esc.preparar(combate);
  assert.equal(esc.usoAzar, false);
  assert.ok(esc.lanzarMovimiento(788, 0, 1));
  for (let k = 0; k < 900 && esc.animando; k++) esc.paso({ dibujar: false });
  assert.equal(esc.usoAzar, true);
});

test('atrapar: la animación de la Poké Ball del juego con cada final, sus sonidos y cuándo sigue la pelea', { skip: !hayMotor && 'falta datos/anim (correr el extractor)' }, async () => {
  const modulo = await import(new URL('motor.js', DATOS).href);
  const { EscenaGba } = await import('../publico/gba/escena.js');
  const rom = expandirRom(new Uint8Array(fs.readFileSync(new URL('rom.bin', DATOS))));
  const sonidos = [];
  let paradas = 0;
  const esc = new EscenaGba(modulo, rom, { se: (id) => sonidos.push(id), idBall: (x) => x, pararMusica: () => { paradas++; } });
  const combate = { jugador: [{ especie: 6 }], rival: [{ especie: 263 }], terreno: 0 };
  // SE_BALL_THROW, SE_BALL_OPEN, SE_BALL_TRADE (entra), SE_BALL_BOUNCE_1-4, una SE_BALL por sacudida y luego
  // SE_BALL_OPEN (se escapa) o SE_RG_BALL_CLICK + la fanfarria MUS_RG_CAUGHT_INTRO (atrapado)
  const INICIO = [61, 15, 60, 56, 57, 58, 59];
  for (const ball of [1, 2, 4, 10]) {
    for (let caso = 0; caso <= 4; caso++) {
      esc.preparar(combate);
      sonidos.length = 0;
      paradas = 0;
      assert.ok(esc.lanzarAnimacion('especial', 3, 0, 1, { bola: { objeto: ball, caso } }), `ball ${ball} caso ${caso}`);
      assert.equal(esc.haciendoAnim, true);
      let cuadros = 0, sigue = null, fanfarria = null;
      while (esc.animando && cuadros < 900) {
        esc.paso({ dibujar: false });
        cuadros++;
        if (sigue === null && !esc.haciendoAnim) sigue = cuadros;
        if (fanfarria === null && sonidos.at(-1) === 531) fanfarria = cuadros;
      }
      assert.ok(!esc.animando, `ball ${ball} caso ${caso}: no termina`);
      const sacudidas = Math.min(caso, 3);
      const fin = caso === 4 ? [254, 531] : [15];
      assert.deepEqual(sonidos, [...INICIO, ...Array(sacudidas).fill(23), ...fin], `ball ${ball} caso ${caso}: sonidos`);
      assert.equal(paradas, caso === 4 ? 1 : 0, 'solo al atraparlo se para la música');
      // al atraparlo la pelea sigue con la fanfarria (la ball se queda un rato en el suelo); si se escapa, al salir
      if (caso === 4) { assert.equal(sigue, fanfarria); assert.ok(cuadros - sigue > 200, `queda ${cuadros - sigue}`); } else assert.ok(cuadros - sigue <= 2, `caso ${caso}: ${sigue} de ${cuadros}`);
    }
  }
});

// En una misma escena: reiniciarla entre animaciones ocultaría los errores de estado.
test('capturas consecutivas y Tera conservan los sprites de cada combatiente', { skip: !hayMotor }, async () => {
  const modulo = await import(new URL('motor.js', DATOS).href);
  const { EscenaGba } = await import('../publico/gba/escena.js');
  const rom = expandirRom(new Uint8Array(fs.readFileSync(new URL('rom.bin', DATOS))));
  const esc = new EscenaGba(modulo, rom, { idBall: x => x });
  const { sim, sprite, leer } = esc.p;
  const spr = b => sprite(esc.n.$r8(sim('gBattlerSpriteIds') + b));
  const matriz = b => leer(spr(b), 'OamData', 'matrixNum');
  const escala = b => esc.n.$r16(sim('gOamMatrices') + 8 * matriz(b));
  const terminar = (iniciada, verificar) => {
    assert.ok(iniciada);
    for (let k = 0; k < 900 && esc.animando; k++) {
      esc.paso({ dibujar: false });
      verificar?.();
    }
    assert.equal(esc.animando, false);
  };
  esc.preparar({ jugador: [{ especie: 6 }], rival: [{ especie: 263 }], terreno: 0 });
  const normal = escala(0);
  for (const caso of [2, 0, 4]) {
    let encoge = false;
    terminar(esc.lanzarAnimacion('especial', 3, 0, 1, { bola: { objeto: 1, caso } }), () => {
      assert.equal(escala(0), normal);
      if (escala(1) > normal) encoge = true;
    });
    assert.ok(encoge);
    if (caso !== 4) { // cuando lo captura, el motor ya liberó el sprite del rival
      assert.notEqual(matriz(0), matriz(1));
      terminar(esc.lanzarMovimiento(33, 1, 0));
    }
  }

  for (const dobles of [false, true]) {
    const equipo = (a, b) => (dobles ? [a, b] : [a]).map(especie => ({ especie }));
    esc.preparar({ dobles, jugador: equipo(6, 25), rival: equipo(263, 52), terreno: 0 });
    const estado = () => Array.from({ length: dobles ? 4 : 2 }, (_, b) =>
      ['invisible', 'callback'].map(campo => leer(spr(b), 'Sprite', campo)));
    const antes = estado();
    for (let b = 0; b < antes.length; b++) {
      for (const id of [50, 51]) terminar(esc.lanzarAnimacion('general', id, b, b));
      esc.paso({ dibujar: false });
      assert.deepEqual(estado(), antes);
      terminar(esc.lanzarMovimiento(33, b, b ^ 1));
      assert.deepEqual(estado(), antes);
    }
  }
});
