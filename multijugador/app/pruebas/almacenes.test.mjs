import test from 'node:test';
import assert from 'node:assert/strict';
import { regionViva, datos } from './regionViva.mjs';
import { Mochila } from '../servidor/mochila.mjs';
import { sinVenta } from '../servidor/mejoras.mjs';

test('Las MT rotan sin repetir el turno anterior ni sustituir la progresión por medallas', { skip: !datos }, () => {
  const mo = new Mochila({}, datos);
  const fijas = new Map(mo.listaTienda({ historia: { medallas: Array(8) } }));
  const premios = ['Giga Drain', 'Attract', 'Brick Break', 'Water Pulse', 'Aerial Ace', 'Thunderbolt', 'Rock Tomb', 'Dragon Claw'];
  for (let desfase = 0; desfase < 3; desfase++) {
    const vistas = new Set();
    let anterior = new Map();
    for (let hora = 0; hora < 18; hora++) {
      const turno = mo.almacen({ desfase }, [], hora);
      assert.equal(turno.size, 6);
      assert.deepEqual(turno, mo.almacen({ desfase }, [], hora));
      for (const [id, precio] of turno) {
        assert.match(datos.enObj(id), /^TM\d+$/);
        assert.equal(precio, datos.precio(id));
        assert.ok(!anterior.has(id) && !fijas.has(id));
        assert.ok(!premios.includes(datos.mov(datos.reglas.movDeMT.get(id)).en));
        vistas.add(id);
      }
      anterior = turno;
    }
    assert.equal(vistas.size, 17);
  }
});

for (const [region, ciudad, mapa, npc, puestos] of [
  ['hoenn', 'Calagua', '13.18', 5, [
    ['13.18', 4, 'Power Weight', 'Muscle Mochi', 'Fresh Start Mochi'],
    ['13.19', 4, 'Garchompite'], ['13.20', 3, 'Dragon Tera Shard', 'Fire Gem'],
  ]],
  ['kanto', 'Azulona', '38.37', 1, [
    ['38.38', 3, 'Ability Patch', 'Adamant Mint', 'HP Up', 'Swift Feather'],
    ['38.39', 3, 'Garchompite', 'Dragon Tera Shard', 'Prison Bottle'],
  ]],
  ['johto', 'Trigal', '34.65', 2, [
    ['34.65', 3, 'Garchompite'], ['34.66', 3, 'Ability Capsule'], ['34.68', 5, 'Dragon Tera Shard'],
  ]],
]) {
  const v = regionViva(region);
  test('Grandes almacenes de ' + ciudad, { skip: v.sin }, async t => {
    await v.abrir();
    t.after(async () => { await v.cerrarTodos(); v.s.cerrar(); });
    const c = await v.conectar('Cliente'), j = c.j;
    const abrir = async (mapa, npc, ...esperados) => {
      await v.hablarCon(c, { mapa, npc });
      const mensaje = await c.hasta('tienda');
      const lista = new Map(mensaje.venta);
      assert.equal(lista.size, mensaje.venta.length);
      assert.ok(lista.size <= 400);
      for (const id of lista.keys()) assert.ok(!sinVenta(datos.enObj(id)));
      for (const en of [...esperados, 'Max Revive', 'Max Potion']) assert.ok(lista.has(datos.idObj(en)), en);
      return mensaje;
    };
    for (const puesto of puestos) await abrir(...puesto);
    j.dinero = 20000;
    const { nombre, minutosMT, venta } = await abrir(mapa, npc, 'Life Orb', 'Focus Sash');
    assert.equal(nombre, 'MT Y COMBATE');
    assert.ok(minutosMT >= 1 && minutosMT <= 60);
    assert.ok(venta.slice(0, 6).every(([id]) => datos.reglas.movDeMT.has(id)));
    const [[obj, precio], [otra]] = venta;
    c.enviar({ t: 'mochila', accion: 'comprar', obj, n: 5 });
    await c.hasta('mochila');
    assert.equal(j.mochila.get(obj), 1);
    assert.equal(j.dinero, 20000 - precio);
    j.tienda.cambioMT = Date.now() - 1;
    c.enviar({ t: 'mochila', accion: 'comprar', obj: otra, n: 1 });
    assert.match((await c.hasta('mochila')).texto, /Cambiaron las MT/);
    assert.equal(j.dinero, 20000 - precio);
    assert.ok(!j.mochila.has(otra));
  });
}
