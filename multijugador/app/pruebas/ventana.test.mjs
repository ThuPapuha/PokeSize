// Pruebas de la ventana de combate del navegador (publico/combate.js): qué animación del juego pide para cada
// evento del servidor. La escena del juego se reemplaza por un doble que anota lo que le piden.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.Image ??= class { }; // spriteDe crea imágenes; aquí no se cargan

const { VentanaCombate } = await import('../publico/combate.js');

function ventana() {
  const pedidas = [];
  const v = Object.create(VentanaCombate.prototype);
  Object.assign(v, {
    lado: 0, rol: 'jugador', usaGba: true, cola: [], etapasHechas: new WeakSet(), campo: {}, sonido: { efecto() {} },
    vista: [{ p: { sp: 9, ps: 10, max: 10, est: null } }, { p: { sp: 6, ps: 10, max: 10, est: null } }],
    gba: {
      ponerMons() {},
      animaciones: (lista) => { pedidas.push(...lista); return true; },
      cambiarForma: (pant, sp, lista) => { pedidas.push({ forma: pant, sp, lista }); return true; },
    },
  });
  return { v, pedidas };
}
const mon = (sp) => ({ n: 'X', sp, nv: 50, ps: 10, max: 10 });

test('ventana: cambios de características, una sola animación si suben varias juntas', () => {
  const { v, pedidas } = ventana();
  // Danza Dragón del lado 0 (abajo en la pantalla): Ataque y Velocidad +1, con sus textos en medio
  const otra = { e: 'etapa', l: 0, s: 've', n: 1 };
  v.cola = [{ e: 'txt', t: 'a' }, otra, { e: 'txt', t: 'b' }];
  v.aplicar({ e: 'etapa', l: 0, s: 'at', n: 1 });
  v.aplicar(otra);
  assert.deepEqual(pedidas, [{ tabla: 'general', id: 0, pant: 1, arg: 55 }]);
  // una sola: Velocidad -2 del rival = STAT_ANIM_MINUS2 (42) + STAT_SPEED (3)
  pedidas.length = 0;
  v.cola = [{ e: 'etapa', l: 1, s: 'at', n: 1 }]; // sube otra cosa: no se junta
  v.aplicar({ e: 'etapa', l: 1, s: 've', n: -2 });
  assert.deepEqual(pedidas, [{ tabla: 'general', id: 0, pant: 0, arg: 45 }]);
});

test('ventana: estados, Drenadoras, clima y cambios de forma', () => {
  const { v, pedidas } = ventana();
  v.aplicar({ e: 'est', l: 1, est: 'que' });
  v.aplicar({ e: 'est', l: 1, est: null }); // curarse no tiene animación
  v.aplicar({ e: 'residual', l: 0, k: 'dor' });
  v.aplicar({ e: 'residual', l: 0, k: 'drenadoras' });
  v.aplicar({ e: 'clima', c: 'lluvia', anim: true });
  v.aplicar({ e: 'clima', c: null });
  v.aplicar({ e: 'sale', l: 1 });
  v.aplicar({ e: 'residual', l: 1, k: 'objeto' }); // Restos, bayas...
  v.aplicar({ e: 'residual', l: 0, k: 'maldito' });
  v.aplicar({ e: 'z', l: 0 });
  assert.deepEqual(pedidas, [
    { tabla: 'estado', id: 2, pant: 0 },
    { tabla: 'estado', id: 4, pant: 1 },
    { tabla: 'general', id: 13, pant: 0, objetivo: 1, batalladoresEnArg: true },
    { tabla: 'general', id: 9, pant: 1 },
    { tabla: 'especial', id: 2, pant: 0 },
    { tabla: 'general', id: 6, pant: 0 },
    { tabla: 'estado', id: 7, pant: 1 },
    { tabla: 'general', id: 34, pant: 1 },
  ]);
  assert.equal(v.vista[0].ef?.tipo, 'sale'); // y al terminar queda escondido
  assert.equal(v.vista[0].p.est, null);
  pedidas.length = 0;
  v.aplicar({ e: 'forma', l: 0, p: mon(1200), tipo: 'tera' });
  v.aplicar({ e: 'forma', l: 1, p: mon(9), tipo: 'fin_dinamax' }); // misma especie: sin animación del juego
  assert.deepEqual(pedidas, [{ forma: 1, sp: 1200, lista: [{ tabla: 'general', id: 50 }, { tabla: 'general', id: 51 }] }]);
  assert.equal(v.vista[1].p.sp, 1200);
  assert.equal(v.vista[0].ef?.tipo, 'forma'); // el destello de siempre
});

test('ventana: claves raras del servidor no piden nada', () => {
  const { v, pedidas } = ventana();
  for (const ev of [
    { e: 'etapa', l: 0, s: 'constructor', n: 1 }, { e: 'etapa', l: 0, s: 'at', n: 99 }, { e: 'etapa', l: 5, s: 'at', n: 1 },
    { e: 'residual', l: 0, k: '__proto__' }, { e: 'residual', l: 0, k: 'toString' }, { e: 'est', l: 0, est: 'constructor' },
    { e: 'clima', c: 'hasOwnProperty', anim: true }, { e: 'forma', l: 0, p: mon(3), tipo: 'valueOf' },
  ]) v.aplicar(ev);
  assert.deepEqual(pedidas, []);
  assert.equal(v.vista[1].p.est, null);
});
