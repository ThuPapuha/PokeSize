import test from 'node:test';
import assert from 'node:assert/strict';
import { regionViva, datos, fuerte } from './regionViva.mjs';

for (const [region, mapa, npc] of [['hoenn', '16.10', 2], ['kanto', '38.73', 1], ['johto', '34.96', 3]]) {
  const v = regionViva(region);
  test('Comprar y usar Revivir Máximo en la Liga de ' + region, { skip: v.sin }, async t => {
    await v.abrir();
    t.after(async () => { await v.cerrarTodos(); v.s.cerrar(); });
    const c = await v.conectar('Comprador'), j = c.j;
    const mo = v.s.juego.mochila, id = datos.idObj('Max Revive');
    assert.ok(!mo.listaTienda(j).some(([x]) => x === id));
    fuerte(j);
    j.equipo[0].ps = 0;
    j.dinero = 10000;
    await v.hablarCon(c, { mapa, npc });
    const { venta } = await c.hasta('tienda');
    assert.deepEqual(venta.filter(([x]) => x === id), [[id, 4000]]);
    const antes = j.mochila.get(id) ?? 0;
    c.enviar({ t: 'mochila', accion: 'comprar', obj: id, n: 2 });
    await c.hasta('mochila', 3000, m => m.dinero === 2000);
    assert.equal(j.mochila.get(id), antes + 2);
    c.enviar({ t: 'mochila', accion: 'usar', obj: id, i: 0 });
    await c.hasta('equipo_ok');
    assert.equal(j.equipo[0].ps ?? mo.psMax(j.equipo[0]), mo.psMax(j.equipo[0]));
    assert.equal(j.mochila.get(id), antes + 1);
  });
}
