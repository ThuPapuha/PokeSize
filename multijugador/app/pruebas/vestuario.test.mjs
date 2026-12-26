// Pruebas del personaje propio por capas (publico/vestuario.js): lo que llega se limpia y todas las partes se
// dibujan bien en los 18 cuadros.  Correr:  node --test pruebas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROPIO, CATEGORIAS, NUM_CUADROS, limpiarPropio, dibujarPropio, propioAlAzar, clavePropio } from '../publico/vestuario.js';
import { limpiarApariencia } from '../servidor/cuentas.mjs';

const conPixel = (h, f) => {
  for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++) if (h.px[(y * h.ancho + f * 16 + x) * 4 + 3]) return true;
  return false;
};
const pixel = (h, f, x, y) => { const o = (y * h.ancho + f * 16 + x) * 4; return [...h.px.slice(o, o + 4)].join(','); };

test('limpiarPropio: todo lo que falta o no vale queda en su valor por defecto', () => {
  const a = limpiarPropio(JSON.parse('{"partes":{"pelo":2,"arriba":99,"abajo":-1,"gorro":1.5,"lentes":"1","__proto__":{"x":1}},"colores":{"pelo":"#ABCDEF","piel":"rojo","ojos":"#12345","zapatos":{"a":1}}}'));
  assert.equal(a.base, PROPIO);
  assert.deepEqual(a.partes, { pelo: 2, arriba: 0, abajo: 0, gorro: 0, lentes: 0, accesorio: 0 });
  assert.equal(a.colores.pelo, '#abcdef');
  for (const c of CATEGORIAS) assert.match(a.colores[c.id], /^#[0-9a-f]{6}$/);
  assert.equal(a.colores.piel, CATEGORIAS.find((c) => c.id === 'piel').color);
  assert.deepEqual(limpiarPropio(null), limpiarPropio({}));
  assert.deepEqual(limpiarPropio({ partes: [1, 2], colores: ['#000000'] }), limpiarPropio({}));
  assert.deepEqual(Object.keys(limpiarPropio({ partes: { otra: 1 }, colores: { otra: '#000000' } }).colores), CATEGORIAS.map((c) => c.id));
});

test('limpiarApariencia del servidor acepta el propio y lo deja limpio', () => {
  const personajes = new Set(['chico']);
  assert.deepEqual(limpiarApariencia({ base: PROPIO, partes: { pelo: 3 }, colores: { pelo: '#FF0000' } }, personajes),
    limpiarPropio({ partes: { pelo: 3 }, colores: { pelo: '#ff0000' } }));
  assert.equal(limpiarApariencia({ base: 'PROPIO' }, personajes), null);
});

test('dibujarPropio: 18 cuadros de 16x32, todos con algo, y siempre igual', () => {
  const h = dibujarPropio({});
  assert.equal(NUM_CUADROS, 18);
  assert.equal(h.ancho, 16 * 18);
  assert.equal(h.alto, 32);
  assert.equal(h.px.length, 16 * 18 * 32 * 4);
  for (let f = 0; f < 18; f++) assert.ok(conPixel(h, f), `el cuadro ${f} está vacío`);
  assert.deepEqual(dibujarPropio({}).px, h.px);
  // los pies llegan abajo y nada se sale por arriba
  assert.ok([29, 30].some((y) => pixel(h, 0, 5, y).endsWith(',255')));
  for (let f = 0; f < 18; f++) for (let x = 0; x < 16; x++) assert.ok(pixel(h, f, x, 0).endsWith(',0'));
});

test('dibujarPropio: de frente, lo simétrico queda simétrico (cabeza, ojos, ropa, piernas)', () => {
  const h = dibujarPropio({});
  for (const f of [0, 1]) for (let y = 0; y < 32; y++) for (let x = 0; x < 8; x++) {
    assert.equal(pixel(h, f, x, y), pixel(h, f, 15 - x, y), `cuadro ${f} en (${x},${y})`);
  }
});

test('dibujarPropio: cada opción de cada parte se dibuja y cambia algo', () => {
  const base = dibujarPropio({});
  for (const cat of CATEGORIAS) {
    if (!cat.opciones) continue;
    for (let i = 1; i < cat.opciones.length; i++) {
      const h = dibujarPropio({ partes: { [cat.id]: i } });
      for (let f = 0; f < 18; f++) assert.ok(conPixel(h, f));
      assert.notDeepEqual(h.px, base.px, `${cat.id} = ${cat.opciones[i]} no cambia nada`);
    }
  }
  // y cada color también (con lentes claros, que dejan ver los ojos)
  for (const cat of CATEGORIAS) {
    const h = dibujarPropio({ colores: { [cat.id]: '#12ab34' }, partes: { gorro: 1, lentes: 1, accesorio: 1 } });
    assert.notDeepEqual(h.px, dibujarPropio({ partes: { gorro: 1, lentes: 1, accesorio: 1 } }).px, `el color de ${cat.id} no se ve`);
  }
});

test('propioAlAzar: siempre da algo válido que se puede dibujar', () => {
  let semilla = 1;
  const azar = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };
  const vistos = new Set();
  for (let i = 0; i < 60; i++) {
    const a = propioAlAzar(azar);
    assert.deepEqual(limpiarPropio(a), a);
    vistos.add(clavePropio(a));
    assert.equal(dibujarPropio(a).px.length, 16 * 18 * 32 * 4);
  }
  assert.ok(vistos.size > 50);
});
