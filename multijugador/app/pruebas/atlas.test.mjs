import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const archivo = new URL('../datos/interfaz/atlas.json', import.meta.url);
test('mapas regionales de 240×160, ciudades de inicio, rutas e interiores', { skip: !fs.existsSync(archivo) && 'sin atlas privado' }, () => {
  const atlas = JSON.parse(fs.readFileSync(archivo));
  const fondos = new Set();
  for (const [k, inicio, casa, ruta, nombre, x, y] of [
    ['hoenn', '0.9', '1.0', '0.16', 'Villa Raíz', 5, 13],
    ['kanto', '37.57', '37.119', null, 'Pueblo Paleta', 5, 13],
    ['johto', '34.123', '35.0', '34.53', 'Pueblo Primavera', 20, 12],
  ]) {
    const { mapas, zonas } = atlas[k];
    const fondo = fs.readFileSync(new URL('atlas-' + k + '.png', archivo));
    assert.equal(fondo.readUInt32BE(16), 240);
    assert.equal(fondo.readUInt32BE(20), 160);
    fondos.add(fondo.toString('base64'));
    assert.deepEqual(zonas[mapas[inicio]], { n: nombre, x, y, w: 1, h: 1 });
    assert.equal(mapas[casa], mapas[inicio]);
    if (ruta) assert.match(zonas[mapas[ruta]].n, /^Ruta /);
    for (const z of Object.values(zonas)) {
      assert.ok(z.x >= 0 && z.y >= 0 && z.w > 0 && z.h > 0 && z.x + z.w <= 30 && z.y + z.h <= 20);
    }
  }
  assert.equal(fondos.size, 3);
});
