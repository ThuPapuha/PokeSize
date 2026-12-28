import test from 'node:test';
import assert from 'node:assert/strict';
import { regionViva, datos, fuerte } from './regionViva.mjs';
import { PantallaMochila } from '../publico/mochila.js';

const puestos = {
  hoenn: [['0.1', 43], ['0.1', 6]],
  kanto: [['37.62', 17], ['37.62', 9]],
  johto: [['34.65', 3], ['34.68', 5]],
};

test('La mochila permite usar teralitos y bayas de EV y equipar megapiedras y objetos recios', { skip: !datos }, () => {
  const pantalla = Object.assign(Object.create(PantallaMochila.prototype), {
    info: datos.infoObj, datos: () => datos, equipables: () => datos.equipables,
  });
  for (const en of ['Dragon Tera Shard', 'Reset Tera Shard', 'Pomeg Berry']) assert.ok(pantalla.accionesDe(datos.idObj(en)).includes('USAR'), en);
  for (const en of ['Power Bracer', 'Macho Brace', 'Garchompite']) assert.ok(pantalla.accionesDe(datos.idObj(en)).includes('DAR'), en);
});

for (const [region, mapa, npc] of [['hoenn', '16.10', 2], ['kanto', '38.73', 1], ['johto', '34.96', 3]]) {
  const v = regionViva(region);
  test('Comprar y usar Revivir Máximo en la Liga de ' + region, { skip: v.sin }, async t => {
    await v.abrir();
    t.after(async () => { await v.cerrarTodos(); v.s.cerrar(); });
    const c = await v.conectar('Comprador'), j = c.j;
    const mo = v.s.juego.mochila, id = datos.idObj('Max Revive');
    assert.equal(new Map(mo.listaTienda(j)).get(id), 4000);
    fuerte(j);
    j.equipo[0].ps = 0;
    j.dinero = 10000;
    await v.hablarCon(c, { mapa, npc });
    const { venta } = await c.hasta('tienda');
    assert.deepEqual(venta.filter(([x]) => x === id), [[id, 4000]]);
    assert.deepEqual(venta.filter(([x]) => x === datos.idObj('Max Potion')), [[datos.idObj('Max Potion'), 2500]]);
    const antes = j.mochila.get(id) ?? 0;
    c.enviar({ t: 'mochila', accion: 'comprar', obj: id, n: 2 });
    await c.hasta('mochila', 3000, m => m.dinero === 2000);
    assert.equal(j.mochila.get(id), antes + 2);
    c.enviar({ t: 'mochila', accion: 'usar', obj: id, i: 0 });
    await c.hasta('equipo_ok');
    assert.equal(j.equipo[0].ps ?? mo.psMax(j.equipo[0]), mo.psMax(j.equipo[0]));
    assert.equal(j.mochila.get(id), antes + 1);
    const [[mega, vendedor], [tera, chef]] = puestos[region];
    await v.hablarCon(c, { mapa: mega, npc: vendedor });
    const piedras = await c.hasta('tienda');
    assert.equal(piedras.nombre, 'MEGAPIEDRAS');
    const precios = new Map(piedras.venta);
    for (const piedra of datos.megapiedras) assert.equal(precios.get(piedra), datos.precio(piedra));
    assert.equal(precios.size, datos.megapiedras.size + 2);
    await v.hablarCon(c, { mapa: tera, npc: chef });
    const teralitos = await c.hasta('tienda');
    assert.equal(teralitos.nombre, 'TERALITOS');
    const dragon = datos.idObj('Dragon Tera Shard');
    assert.equal(new Map(teralitos.venta).get(dragon), 10000);
    j.dinero = 10000;
    c.enviar({ t: 'mochila', accion: 'comprar', obj: dragon, n: 1 });
    await c.hasta('mochila', 3000, m => m.dinero === 0);
    c.enviar({ t: 'mochila', accion: 'usar', obj: dragon, i: 0 });
    await c.hasta('equipo_ok');
    assert.equal(j.equipo[0].tera, 16);
  });
}
