// Pruebas de sacar un Pokémon (publico/lanzamiento.js, herramientas/espaldas.mjs y rivales.mjs): el protagonista de la
// ROM de espaldas con su animación de lanzar tal cual la ROM, los tiempos del juego (entrar, lanzar, soltar la Poké Ball,
// el arco), el entrenador rival de frente (su dibujo según su sprite o su clase) y el camino con el que un personaje de
// la historia viene hacia ti (servidor/historia.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANZAR, cuadroAnim, duracionAnim, xEntrando, xLanzando, xRivalEntrando, xRivalSaliendo, fotoDe, tieneFoto, vueloBola } from '../publico/lanzamiento.js';
import { ARTE } from '../herramientas/arte.mjs';
import { prepararMapa } from '../publico/reglas.js';
import { rutaHacia } from '../servidor/historia.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const INTERFAZ = path.join(AQUI, '..', 'datos', 'combate', 'interfaz');
const hayEspaldas = fs.existsSync(path.join(INTERFAZ, 'espaldas.json'));
const hayRivales = fs.existsSync(path.join(INTERFAZ, 'rivales.json'));
const DATOS = path.join(AQUI, '..', 'datos');

test('el chico y la chica de espaldas, con su animación de lanzar de la ROM (y el arte propio después)', { skip: hayEspaldas ? false : 'falta datos/combate/interfaz/espaldas.* (corre el extractor)' }, () => {
  const info = JSON.parse(fs.readFileSync(path.join(INTERFAZ, 'espaldas.json'), 'utf8'));
  assert.deepEqual(info.ids.slice(0, 2), ['chico', 'chica']);
  assert.ok(info.ids.slice(2).every((id) => ARTE.some((a) => a.id === id)), 'después solo va el arte propio (arte/)');
  assert.ok(info.cuadros.every((n) => n === 4));
  const png = fs.readFileSync(path.join(INTERFAZ, 'espaldas.png'));
  assert.equal(png.readUInt32BE(16), 256); // 4 cuadros de 64
  assert.equal(png.readUInt32BE(20), 64 * info.ids.length); // una fila por personaje
  for (const a of info.anims) {
    // espera en el cuadro 3 (de pie) y lanza: 0 (prepara), 1 (atrás), 2 (suelta), 0, 3 (como en la ROM)
    assert.equal(a.quieto, 3);
    assert.deepEqual(a.lanzar, [[0, 24], [1, 9], [2, 24], [0, 9], [3, 50]]);
    assert.equal(duracionAnim(a.lanzar), 116);
    // la Poké Ball sale de su mano justo antes de que el brazo llegue adelante
    assert.equal(cuadroAnim(a.lanzar, LANZAR.suelta), 1);
    assert.equal(cuadroAnim(a.lanzar, LANZAR.suelta + 2), 2);
  }
});

test('cuadro de la animación en cada momento (y se queda en el último)', () => {
  const anim = [[0, 24], [1, 9], [2, 24], [0, 9], [3, 50]];
  assert.equal(cuadroAnim(anim, 0), 0);
  assert.equal(cuadroAnim(anim, 23), 0);
  assert.equal(cuadroAnim(anim, 24), 1);
  assert.equal(cuadroAnim(anim, 33), 2);
  assert.equal(cuadroAnim(anim, 57), 0);
  assert.equal(cuadroAnim(anim, 66), 3);
  assert.equal(cuadroAnim(anim, 500), 3);
  assert.equal(cuadroAnim([[2, 0]], 0), 2, 'duración 0 cuenta como un cuadro');
});

test('entra desde la derecha, lanza mientras se va a la izquierda y la Poké Ball vuela en arco', () => {
  assert.equal(xEntrando(0), LANZAR.x + 240);
  assert.equal(xEntrando(60), LANZAR.x + 120);
  assert.equal(xEntrando(120), LANZAR.x);
  assert.equal(xEntrando(999), LANZAR.x, 'se queda en su sitio');
  assert.equal(xLanzando(0), 80);
  assert.equal(xLanzando(25), 20);
  assert.equal(xLanzando(50), -40);
  assert.equal(xLanzando(80), -40, 'ya fuera');
  // de la mano (24, 68) al Pokémon, en 25 cuadros, 30 píxeles de alto
  const r = { x0: LANZAR.bola.x, y0: LANZAR.bola.y, x1: 72, y1: 104 };
  assert.deepEqual([vueloBola(0, r).x, vueloBola(0, r).y], [24, 68]);
  const fin = vueloBola(LANZAR.bola.cuadros, r);
  assert.ok(Math.abs(fin.x - 72) < 1e-9 && Math.abs(fin.y - 104) < 1e-9);
  const mitad = vueloBola(Math.round(LANZAR.bola.cuadros / 2), r);
  assert.ok(mitad.y < 68 - 10, 'sube a la mitad');
  assert.equal(vueloBola(LANZAR.bola.cuadros + 1, r), null);
  assert.equal(vueloBola(-1, r), null);
});

test('el entrenador rival entra de frente desde la izquierda y se va por la derecha', () => {
  assert.equal(xRivalEntrando(0), 176 - 240);
  assert.equal(xRivalEntrando(60), 176 - 120);
  assert.equal(xRivalEntrando(120), 176);
  assert.equal(xRivalEntrando(999), 176, 'se queda en su sitio');
  assert.equal(xRivalSaliendo(0), 176);
  assert.equal(xRivalSaliendo(35), 280);
  assert.equal(xRivalSaliendo(99), 280);
  assert.equal(LANZAR.rival.abre, 15);
});

test('el dibujo de quien te reta: por su sprite, por su clase o el genérico', () => {
  const info = { cuantos: 10, porGrafico: { 55: 4, 36: 7, 90: 99 }, porClase: { MONTAÑERO: { el: 4 }, 'NIÑA': { ella: 6 }, 'NIÑO RICO': { el: 8 }, 'NIÑO': { el: 2 } }, generico: 3 };
  assert.equal(fotoDe(info, { g: 36, nombre: 'MONTAÑERO Paco' }), 7, 'el sprite manda');
  assert.equal(fotoDe(info, { g: 12, nombre: 'NIÑA Lupe' }), 6, 'sprite sin entrenadores en la ROM: su clase');
  assert.equal(fotoDe(info, { g: null, nombre: 'NIÑO RICO Beto' }), 8, 'la clase más larga que cuadra');
  assert.equal(fotoDe(info, { g: null, nombre: 'NIÑO Beto' }), 2);
  assert.equal(fotoDe(info, { g: 90, nombre: 'COCINERO Ugo' }), 3, 'un dibujo que no existe no vale: el genérico');
  assert.equal(fotoDe(info, { g: null, nombre: 'NIÑOS' }), 3, 'NIÑO no es el principio de NIÑOS');
  assert.equal(fotoDe(info, {}), 3);
  assert.equal(fotoDe({ cuantos: 0 }, { g: 1 }), 0);
});

test('otro jugador que te reta: su dibujo de frente si su personaje tiene uno', () => {
  const info = { cuantos: 10, porGrafico: { 36: 7 }, porClase: {}, generico: 3, porPersonaje: { chico: 1, papu: 9, roto: 12 } };
  assert.equal(fotoDe(info, { personaje: 'papu', g: 36 }), 9, 'el personaje manda');
  assert.equal(fotoDe(info, { personaje: 'chico' }), 1);
  assert.equal(fotoDe(info, { personaje: 'p001', g: 36 }), 7, 'sin dibujo propio: como antes');
  assert.equal(tieneFoto(info, 'papu'), true);
  assert.equal(tieneFoto(info, 'p001'), false);
  assert.equal(tieneFoto(info, 'roto'), false, 'un número fuera de la hoja no vale');
  assert.equal(tieneFoto(info, 'toString'), false, 'solo sus propias claves');
  assert.equal(tieneFoto(info, null), false);
  assert.equal(tieneFoto(null, 'papu'), false);
  assert.equal(tieneFoto({ cuantos: 10 }, 'papu'), false, 'rivales.json viejo, sin porPersonaje');
});

test('los entrenadores de frente de la ROM y a quién le toca cada uno', { skip: hayRivales ? false : 'falta datos/combate/interfaz/rivales.* (corre el extractor)' }, () => {
  const info = JSON.parse(fs.readFileSync(path.join(INTERFAZ, 'rivales.json'), 'utf8'));
  assert.equal(info.cuantos, 255 + Object.keys(info.propios ?? {}).length, '255 posiciones de la ROM y luego el arte propio');
  const png = fs.readFileSync(path.join(INTERFAZ, 'rivales.png'));
  assert.equal(png.readUInt32BE(16), info.porFila * 64);
  assert.equal(png.readUInt32BE(20), Math.ceil(info.cuantos / info.porFila) * 64);
  const vale = (f) => Number.isInteger(f) && f >= 0 && f < info.cuantos;
  assert.ok(Object.values(info.porGrafico).every(vale) && vale(info.generico));
  assert.ok(Object.values(info.porClase).every((c) => Object.values(c).every(vale)));
  // sprites y clases de la ROM (Esmeralda): el montañero (55) y el cazabichos (36) usan el dibujo de su clase
  assert.equal(info.porGrafico[55], info.porClase['MONTAÑERO'].el);
  assert.equal(info.porGrafico[36], info.porClase.CAZABICHOS.el);
  assert.notEqual(info.porClase['LÍDER'].el, info.porClase['LÍDER'].ella);
  // los entrenadores de los proyectos: casi todos con un dibujo propio (por su sprite o su clase)
  const sprites = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')).npcs;
  for (const r of ['hoenn', 'kanto', 'johto']) {
    const archivo = path.join(AQUI, '..', 'proyectos', `${r}.json`);
    if (!fs.existsSync(archivo)) continue;
    const lista = JSON.parse(fs.readFileSync(archivo, 'utf8')).entrenadores;
    const genericos = lista.filter((e) => fotoDe(info, { foto: e.foto, g: sprites[e.s]?.g ?? null, nombre: e.nombre }) === info.generico && sprites[e.s]?.g !== 33);
    assert.ok(genericos.length <= lista.length * 0.05, `${r}: ${genericos.length} con el dibujo genérico`);
  }
});

test('el camino de un personaje de la historia hacia ti: el más corto, sin atravesar paredes ni gente, hasta 5 pasos', () => {
  // 9x5, una pared en la columna 4 con un hueco abajo
  const celdas = new Array(45).fill(0);
  for (let y = 0; y < 4; y++) celdas[y * 9 + 4] = 1 << 4;
  const mapa = prepararMapa({ ancho: 9, alto: 5, celdas });
  const s = { x: 2, y: 1, n: {} };
  assert.deepEqual(rutaHacia(mapa, s, { x: 2, y: 3 }), [[2, 2]]); // ya cerca: un paso
  assert.deepEqual(rutaHacia(mapa, s, { x: 3, y: 1 }), []); // junto a ti: nada
  // del otro lado de la pared: rodea por abajo
  const r = rutaHacia(mapa, s, { x: 5, y: 2 }, () => false, 8);
  assert.deepEqual(r.at(-1), [5, 3]);
  assert.ok(r.every(([x, y]) => celdas[y * 9 + x] === 0));
  assert.equal(rutaHacia(mapa, s, { x: 5, y: 2 }), null, 'más de 5 pasos: no te ve');
  assert.equal(rutaHacia(mapa, s, { x: 8, y: 1 }), null, 'lejos');
  // alguien en medio: lo rodea
  const r2 = rutaHacia(mapa, s, { x: 2, y: 4 }, (x, y) => x === 2 && y === 2);
  assert.ok(r2 && !r2.some(([x, y]) => x === 2 && y === 2));
});
