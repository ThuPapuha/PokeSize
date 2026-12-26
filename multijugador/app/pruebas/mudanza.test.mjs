import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { temaDe, persecucion } from '../publico/mudanza.js';
import { prepararMapa, puedePisar } from '../publico/reglas.js';

const leer = ruta => JSON.parse(fs.readFileSync(new URL('../datos/' + ruta + '.json', import.meta.url)));
const existe = fs.existsSync(new URL('../datos/mapas/0.16.json', import.meta.url));
test('la música del rescate solo suena durante el evento de esa cuenta', { skip: !existe }, () => {
  const ruta = leer('mapas/0.16'), villa = leer('mapas/0.9');
  const activo = { activa: true, ocultos: new Set() };
  assert.equal(temaDe(villa, activo), villa.musica);
  assert.equal(temaDe(ruta, null), ruta.musica);
  assert.equal(temaDe(ruta, activo), 410);
  assert.ok(leer('indice').audio.canciones.includes(410));
  activo.ocultos.add('bolsa');
  assert.equal(temaDe(ruta, activo), 410);
  activo.ocultos.add('abedul-campo');
  assert.equal(temaDe(ruta, activo), ruta.musica);
});

test('Abedul y Zigzagoon recorren el claro con dos pasos de separación, sin pisar la bolsa', { skip: !existe }, () => {
  const m = prepararMapa(leer('mapas/0.16'));
  const visitadas = new Set();
  for (let k = 0; k < 28; k++) {
    const a = persecucion('abedul-campo', k*152);
    const b = persecucion('rescate', (k+2)*152);
    assert.deepEqual(a,b);
    assert.ok(puedePisar(m, a.px/16, a.py/16, 0));
    assert.notDeepEqual([a.px/16,a.py/16],[7,14]);
    visitadas.add([a.px,a.py].join(','));
  }
  assert.equal(visitadas.size,14);
});
