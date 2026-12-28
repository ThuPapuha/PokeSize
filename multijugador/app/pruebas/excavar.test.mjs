import test from 'node:test';
import assert from 'node:assert/strict';
import { regionViva, datos } from './regionViva.mjs';
import { desenterrar, ubicaciones } from '../servidor/excavar.mjs';
import { DIRECCIONES, puedePisar, esAgua } from '../publico/reglas.js';

test('excavar: reparto exacto por cada mil tiradas', () => {
  const cuenta = {};
  for (let i = 0; i < 1000; i++) {
    const en = desenterrar(n => i % n);
    if (datos) assert.ok(datos.idObj(en) > 0, en);
    const clase = en.startsWith('Exp. Candy') ? 'exp' : ['Nugget', 'Stardust', 'Rare Candy'].includes(en) ? en : 'combate';
    cuenta[clase] = (cuenta[clase] ?? 0) + 1;
  }
  assert.deepEqual(cuenta, { Stardust: 400, Nugget: 200, combate: 250, exp: 120, 'Rare Candy': 30 });
});

for (const region of ['hoenn', 'kanto', 'johto']) {
  const v = regionViva(region);
  test('excavar: montículos accesibles en ' + region, { skip: v.sin }, async t => {
    await v.abrir();
    t.after(() => v.s.cerrar());
    const juego = v.s.juego;
    let mapas = 0, total = 0;
    for (const m of juego.mapas.values()) {
      const objetos = juego.hallazgos.mapas.get(m.id);
      const puntos = ubicaciones(m, objetos);
      if (!puntos.length) continue;
      mapas++;
      total += puntos.length;
      assert.deepEqual(puntos, ubicaciones(m, objetos));
      for (const [x, y] of puntos) {
        const k = y * m.ancho + x;
        assert.ok(!m.interior && puedePisar(m, x, y, 0) && !esAgua(m, x, y) && !m.hierbaSet.has(k));
        assert.ok(!juego.npcs.en(m, x, y) && !objetos?.ocultos.has(k));
        assert.ok(![...m.carteles, ...m.warps ?? []].some(n => n?.x === x && n.y === y));
        assert.ok(Object.values(DIRECCIONES).some(([dx,dy]) => puedePisar(m, x+dx, y+dy, m.celdas[k])
          && !juego.npcs.en(m, x+dx, y+dy) && !esAgua(m, x+dx, y+dy)));
      }
    }
    t.diagnostic(region + ' · ' + total + ' montículos en ' + mapas + ' mapas');
    assert.ok(mapas >= 20 && total >= 40);
  });
}
