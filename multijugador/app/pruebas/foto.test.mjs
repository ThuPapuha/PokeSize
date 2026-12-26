// Pruebas de Potter, el personaje de la foto (herramientas/foto.mjs): sale de los 18 cuadros del chico con números de
// color válidos, su paleta da las 4 partes que se pueden recolorear y un chico con colores raros no lo pinta mal.
// Sin ROM: se usa un chico de mentira con los colores del de verdad.  Correr:  node --test pruebas/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hacerFoto, PALETA, PELO, NUM_CUADROS } from '../herramientas/foto.mjs';
import { zonasDe, deHex } from '../publico/apariencia.js';

// muñeco de 10x26: contorno negro, gorra (#394a7b), cara (#ffd6b5) con dos ojos (#102139) y ropa (#c64242)
function chicoDeMentira(raro = null) {
  const cuadro = () => Array.from({ length: 32 }, (_, y) => Array.from({ length: 16 }, (_, x) => {
    if (x < 3 || x > 12 || y < 6) return null;
    if (x === 3 || x === 12 || y === 6 || y === 31) return '#000000';
    if (y <= 15) return '#394a7b';
    if (y <= 21) return y === 18 && (x === 6 || x === 9) ? '#102139' : '#ffd6b5';
    return '#c64242';
  }));
  const cuadros = Array.from({ length: NUM_CUADROS }, cuadro);
  if (raro) cuadros[5][20][7] = raro;
  return cuadros;
}

test('salen 18 cuadros de 16x32 con números de color 0-15', () => {
  const r = hacerFoto(chicoDeMentira());
  assert.ok(r);
  assert.equal(r.cuadros.length, 18);
  for (const c of r.cuadros) {
    assert.equal(c.length, 32);
    for (const fila of c) {
      assert.equal(fila.length, 16);
      for (const v of fila) assert.ok(Number.isInteger(v) && v >= 0 && v <= 15);
    }
  }
  // lleva pelo (8-10) y sudadera (11-14), y donde no había nada sigue sin haber nada
  const usados = new Set(r.cuadros[0].flat());
  assert.ok([8, 9, 10].some((v) => usados.has(v)));
  assert.ok([11, 12, 13, 14].some((v) => usados.has(v)));
  assert.equal(r.cuadros[0][31][0], 0);
});

test('la paleta da piel, bandana, pelo y sudadera como partes separadas', () => {
  assert.equal(PALETA.length, 16);
  for (const c of PALETA) assert.match(c, /^#[0-9a-f]{6}$/);
  assert.deepEqual(zonasDe(PALETA.map(deHex)), [[1, 2, 3, 4], [5, 6], [8, 9, 10], [11, 12, 13, 14]]);
  // devuelve una copia: cambiarla no cambia la de todos
  const r = hacerFoto(chicoDeMentira());
  r.paleta[1] = '#123456';
  assert.equal(PALETA[1], '#ffd6b5');
});

test('las plantillas del pelo miden 16 de ancho', () => {
  for (const [, filas] of Object.values(PELO)) for (const f of filas) assert.equal(f.length, 16);
});

test('un color que no conoce o un chico incompleto: sin personaje', () => {
  assert.equal(hacerFoto(chicoDeMentira('#123456')), null);
  assert.equal(hacerFoto(chicoDeMentira().slice(0, 9)), null);
  assert.equal(hacerFoto(null), null);
  const corto = chicoDeMentira();
  corto[3] = corto[3].slice(0, 31);
  assert.equal(hacerFoto(corto), null);
});
