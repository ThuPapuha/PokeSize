// Pruebas de lo que no necesita servidor: cruces entre mapas, cuadro de texto, colores del personaje y lectura de
// guiones con una ROM inventada (no necesita la ROM de verdad).  Correr:  node --test pruebas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepararMapa, cruce, casillaDeEnfrente } from '../publico/reglas.js';
import { pantallasDe } from '../publico/dialogo.js';
import { zonasDe, limpiarColores, recolorear, principal, deHex, aHex, hsl, claveColores } from '../publico/apariencia.js';
import { recorrer, leerMensaje, banderasIniciales } from '../herramientas/guiones.mjs';
import { movimiento } from '../herramientas/npcs.mjs';
import { Rom } from '../herramientas/rom.mjs';

// ---------------------------------------------------------------- mapas conectados

const mapa = (extra) => prepararMapa({ id: '1.0', ancho: 10, alto: 8, celdas: new Array(80).fill(3), ...extra });

test('cruce: cada borde lleva a la casilla que toca del mapa de al lado', () => {
  const m = mapa({
    conexiones: [
      { dir: 4, offset: 2, a: '1.1', ancho: 6, alto: 20 }, // este, 2 casillas más abajo
      { dir: 1, offset: -3, a: '1.2', ancho: 20, alto: 5 }, // sur
      { dir: 2, offset: 0, a: '1.3', ancho: 10, alto: 7 }, // norte
      { dir: 3, offset: 0, a: '1.4', ancho: 4, alto: 8 }, // oeste
    ],
  });
  assert.deepEqual(cruce(m, 10, 5), { a: '1.1', x: 0, y: 3 });
  assert.deepEqual(cruce(m, 4, 8), { a: '1.2', x: 7, y: 0 });
  assert.deepEqual(cruce(m, 4, -1), { a: '1.3', x: 4, y: 6 });
  assert.deepEqual(cruce(m, -1, 2), { a: '1.4', x: 3, y: 2 });
  assert.equal(cruce(m, 10, 1), null, 'por encima de donde empieza el otro mapa no hay nada');
  assert.equal(cruce(m, 5, 5), null, 'dentro del mapa no es un cruce');
  assert.equal(cruce(m, 10.5, 5), null);
  assert.equal(cruce(mapa(), 10, 5), null, 'sin conexiones');
  // datos raros en la conexión: se ignora
  assert.equal(cruce(mapa({ conexiones: [{ dir: 4, offset: '0', a: '1.1', ancho: 6, alto: 6 }] }), 10, 1), null);
});

test('casillaDeEnfrente: detrás del mostrador se habla con quien atiende', () => {
  const m = mapa({ mostradores: [3 * 10 + 4] }); // mostrador en (4, 3)
  assert.deepEqual(casillaDeEnfrente(m, 4, 4, 2), [4, 2]); // mirando arriba por encima del mostrador
  assert.deepEqual(casillaDeEnfrente(m, 4, 5, 2), [4, 4]);
  assert.deepEqual(casillaDeEnfrente(m, 1, 1, 4), [2, 1]);
  assert.deepEqual(casillaDeEnfrente(m, 1, 1, 9), [1, 1], 'una dirección inválida no apunta a ningún lado');
});

// ---------------------------------------------------------------- cuadro de texto

test('pantallasDe: dos líneas por pantalla, páginas nuevas y el nombre del jugador', () => {
  const p = pantallasDe(['Hola, {JUGADOR}.\n¿Cómo estás?\fYo soy {RIVAL}.'], { jugador: 'Ana', rival: 'BRUNO' });
  assert.deepEqual(p.map((x) => x.lineas), [['Hola, Ana.', '¿Cómo estás?'], ['Yo soy BRUNO.']]);
  // \r: el cuadro sube una línea y la de arriba ya estaba escrita
  const q = pantallasDe(['uno\ndos\rtres']);
  assert.deepEqual(q.map((x) => x.lineas), [['uno', 'dos'], ['dos', 'tres']]);
  assert.equal(q[1].ya, 3);
  assert.deepEqual(pantallasDe(['a\nb\nc']).map((x) => x.lineas), [['a', 'b'], ['b', 'c']]);
  // varios textos seguidos (un NPC que dice dos cosas) y nada de pantallas vacías
  assert.equal(pantallasDe(['uno', '', 'dos']).length, 2);
  // los caracteres de control se limpian (nada raro llega al canvas)
  assert.ok(!pantallasDe(['a\u0000‮b'])[0].lineas[0].includes('‮'));
});

// ---------------------------------------------------------------- colores del personaje

// paleta de Bruno (el chico) tal como sale de la ROM
const CHICO = ['#73c6a5', '#ffd6b5', '#ffc694', '#de9473', '#7b4242', '#394a7b', '#293963', '#182952', '#102139',
  '#dee7ef', '#73ce73', '#4a9452', '#ff635a', '#c64242', '#ffffff', '#000000'].map(deHex);

test('zonasDe: la piel, la ropa y los detalles salen como partes separadas', () => {
  const zonas = zonasDe(CHICO);
  assert.deepEqual(zonas[0], [1, 2, 3, 4], 'la piel es 1-4');
  assert.deepEqual(zonas[1], [5, 6, 7, 8], 'los azules seguidos van juntos');
  assert.ok(zonas.every((z) => !z.includes(0) && !z.includes(14) && !z.includes(15)), 'ni el transparente, ni blanco, ni negro');
  assert.ok(zonas.length <= 8);
});

test('limpiarColores: solo zonas 0-7 con #rrggbb', () => {
  const sucio = JSON.parse('{"0":"#ABCDEF","1":"rojo","2":"#12345","7":"#000000","8":"#111111","__proto__":{"x":1},"3":{"a":1}}');
  assert.deepEqual(limpiarColores(sucio), { 0: '#abcdef', 7: '#000000' });
  assert.deepEqual(limpiarColores(null), {});
  assert.deepEqual(limpiarColores(['#000000']), {});
  assert.deepEqual(limpiarColores('#000000'), {});
  assert.equal(claveColores({ 1: '#000000', 0: '#ffffff' }), '0#ffffff1#000000');
});

test('recolorear: el color principal de la zona queda como el elegido y lo demás no cambia', () => {
  const zonas = zonasDe(CHICO);
  const nueva = recolorear(CHICO, zonas, { 1: '#c03030' });
  const pr = principal(CHICO, zonas[1]);
  const [r, g, b] = nueva[pr], [r2, g2, b2] = deHex('#c03030');
  assert.ok(Math.abs(r - r2) <= 1 && Math.abs(g - g2) <= 1 && Math.abs(b - b2) <= 1, `quedó ${aHex(nueva[pr])}`);
  // los demás tonos de la zona siguen siendo más claros u oscuros en el mismo orden
  const luz = (i) => hsl(nueva[i])[2], luzAntes = (i) => hsl(CHICO[i])[2];
  for (const i of zonas[1]) for (const k of zonas[1]) if (luzAntes(i) < luzAntes(k)) assert.ok(luz(i) <= luz(k));
  // lo que no es de esa zona queda igual
  for (let i = 0; i < 16; i++) if (!zonas[1].includes(i)) assert.deepEqual(nueva[i], CHICO[i]);
  assert.deepEqual(recolorear(CHICO, zonas, {}), CHICO);
});

// ---------------------------------------------------------------- guiones con una ROM inventada

// letras del juego: A-Z desde 0xBB, a-z desde 0xD5, espacio 0
const letras = (t) => [...t].map((c) => (c === ' ' ? 0 : c === '\n' ? 0xFE : c >= 'a' ? 0xD5 + c.charCodeAt(0) - 97 : 0xBB + c.charCodeAt(0) - 65));
function romDe(trozos, largo = 0x400) {
  const b = Buffer.alloc(largo, 0xFF);
  for (const [o, bytes] of trozos) Buffer.from(bytes).copy(b, o);
  return new Rom(b);
}
const P = (o) => { const v = 0x08000000 + o; return [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24]; };

test('leerMensaje: saltos, nombre del jugador y fin del texto', () => {
  const rom = romDe([[0x10, [...letras('Hola'), 0xFE, 0xFD, 0x01, 0xFA, ...letras('Ya'), 0xFF]]]);
  assert.equal(leerMensaje(rom, 0x08000010), 'Hola\n{JUGADOR}\rYa');
  assert.equal(leerMensaje(rom, 0x12345), '', 'un puntero fuera de la ROM no da nada');
});

test('recorrer: msgbox, condiciones con banderas y entrenadores', () => {
  const rom = romDe([
    // guion 1: si la bandera 0x50 está puesta salta al guion 2; si no, msgbox con el texto A
    [0x100, [0x2B, 0x50, 0x00, 0x06, 0x01, ...P(0x140), 0x0F, 0x00, ...P(0x200), 0x09, 0x02, 0x02]],
    // guion 2: message con el texto B y fin
    [0x140, [0x67, ...P(0x220), 0x02]],
    // guion 3: trainerbattle tipo 0 (entrenador 5, NPC 1, texto de reto A, de derrota B)
    [0x160, [0x5C, 0x00, 0x05, 0x00, 0x01, 0x00, ...P(0x200), ...P(0x220), 0x02]],
    // guion 4: tienda
    [0x180, [0x86, ...P(0x300), 0x02]],
    // guion 5: un bucle infinito no cuelga
    [0x1A0, [0x05, ...P(0x1A0)]],
    // guion 6: comando desconocido: se para ahí
    [0x1C0, [0xF5, 0x02]],
    [0x200, [...letras('A'), 0xFF]],
    [0x220, [...letras('B'), 0xFF]],
  ]);
  const t = (ps) => ps.map((p) => leerMensaje(rom, p));
  assert.deepEqual(t(recorrer(rom, 0x08000100).textos), ['A']);
  assert.deepEqual(t(recorrer(rom, 0x08000100, new Set([0x50])).textos), ['B']);
  const e = recorrer(rom, 0x08000160);
  assert.equal(leerMensaje(rom, e.entrenador), 'A');
  assert.equal(recorrer(rom, 0x08000180).tienda, true);
  assert.deepEqual(recorrer(rom, 0x080001A0).textos, []);
  assert.deepEqual(recorrer(rom, 0x080001C0).textos, []);
  assert.deepEqual(recorrer(rom, 0x12).textos, [], 'puntero que no es de la ROM');
});

test('banderasIniciales: la tira más larga de setflag', () => {
  const tira = [];
  for (let f = 0x20; f < 0x20 + 40; f++) tira.push(0x29, f & 255, f >> 8);
  tira.push(0x02);
  const rom = romDe([[0x10, [0x29, 0x99, 0x00, 0x02]], [0x40, tira]]);
  const b = banderasIniciales(rom);
  assert.equal(b.size, 40);
  assert.ok(b.has(0x20) && b.has(0x47) && !b.has(0x99));
});

test('movimiento: quietos, los que miran, los que pasean y los que no se ven', () => {
  assert.deepEqual(movimiento(0x08), { mov: 'quieto', dir: 1 });
  assert.equal(movimiento(0x02).mov, 'pasear');
  assert.deepEqual(movimiento(0x03).dirs, [1, 2]);
  assert.equal(movimiento(0x0D).mov, 'mirar');
  assert.equal(movimiento(0x0B), null, 'árbol de bayas');
  assert.equal(movimiento(0xFF), null);
});
