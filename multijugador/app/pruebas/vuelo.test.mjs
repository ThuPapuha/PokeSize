// VUELO y los pasos de BICI, con el servidor de verdad (sin navegador): a dónde se puede volar en cada región, qué hace
// falta, y que por los pasos de bici no se pasa a pie. Usan datos/ (si no están, se saltan).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { regionViva, datos, fuerte } from './regionViva.mjs';
import { pasoPosible, pideBici, puedePisar, DIRECCIONES } from '../publico/reglas.js';

const id = (en) => datos.idObj(en);
const mov = (en) => datos.idMov(en);
const MEDALLAS = { hoenn: 6, johto: 5, kanto: 3 };

for (const region of ['hoenn', 'kanto', 'johto']) {
  const v = regionViva(region);
  test(`VUELO y BICI en ${region}`, { skip: v.sin }, async (t) => {
    await v.abrir();
    after(async () => { await v.cerrarTodos?.(); await v.s.cerrar?.(); });
    const { s, h } = v, { juego } = s, sitios = juego.vuelo.sitios(region);

    await t.test('cada pueblo con Centro POKéMON tiene dónde aterrizar, al aire libre y en suelo firme', () => {
      assert.ok(sitios.size >= 11, `${sitios.size} pueblos`);
      for (const q of sitios.values()) {
        const m = juego.mapas.get(q.mapa);
        assert.ok(puedePisar(m, q.x, q.y, 0) && juego.vuelo.alAire(m), `${q.nombre} ${q.mapa} ${q.x},${q.y}`);
        assert.equal(m.lugar, q.lugar);
      }
    });

    const c = await v.conectar('Vera'), pide = MEDALLAS[region], pueblos = [...sitios.values()];
    const [aqui, alla] = [pueblos[0], pueblos.find((q) => q.mapa !== pueblos[0].mapa)];
    const preguntar = async () => { c.enviar({ t: 'vuelo' }); return c.hasta('vuelo'); };
    const libre = () => { c.j.historiaEspera = null; c.j.cine = null; c.j.escena = null; };

    await t.test('la medalla que toca da la MO02 (también a quien ya la tenía ganada)', () => {
      assert.ok(h.regalosDe(pide).includes(id('HM02')));
      assert.equal(juego.proyectoDe(c.j).resumen.mo.vuelo, pide);
    });

    await t.test('sin el movimiento o sin las medallas dice qué falta', async () => {
      libre();
      const r = await preguntar();
      assert.equal(r.puede, false);
      assert.match(r.motivo, /POKéMON que sepa VUELO/);
      c.enviar({ t: 'volar', lugar: alla.lugar });
      assert.equal((await c.hasta('error')).codigo, 'vuelo');
    });

    await t.test('con todo, se vuela a los pueblos que ya conoces (y solo a esos)', async () => {
      fuerte(c.j);
      c.j.equipo[0].movimientos[0] = mov('Fly');
      juego.entrenadores.medallas = () => Array.from({ length: 8 }, (_, k) => `M${k}`);
      h.puedeEntrar = () => true;
      h.conectado = () => true;
      h.eventos && (h.eventos.enEscena = () => false, h.eventos.rescate = () => false);
      juego.teletransportar(c.j, aqui.mapa, aqui.x, aqui.y, 1);
      await c.hasta('viaje');
      c.j.historia.visitados.delete(alla.lugar);
      libre();
      let r = await preguntar();
      assert.equal(r.puede, true, r.motivo);
      assert.ok(!r.lugares.some((l) => l.lugar === alla.lugar));
      c.enviar({ t: 'volar', lugar: alla.lugar });
      assert.match((await c.hasta('error')).texto, /Todavía no/);
      c.j.historia.visitados.add(alla.lugar);
      libre();
      r = await preguntar();
      assert.ok(r.lugares.some((l) => l.lugar === alla.lugar && l.mapa === alla.mapa));
      c.enviar({ t: 'volar', lugar: alla.lugar });
      const w = await c.hasta('viaje');
      assert.deepEqual([w.mapa, w.x, w.y], [alla.mapa, alla.x, alla.y]);
      assert.match((await c.hasta('aviso')).texto, /usó VUELO/);
    });

    await t.test('dentro de un edificio o en una cueva no se vuela', async () => {
      const dentro = [...juego.mapas.values()].find((m) => m.region === region && m.interior);
      const antes = c.j.mapa;
      c.j.mapa = dentro.id;
      libre();
      const r = await preguntar();
      assert.equal(r.puede, false);
      assert.match(r.motivo, /aire libre/);
      c.j.mapa = antes;
    });

    await t.test('por los pasos de BICI no se pasa a pie; con una en la mochila, sí', () => {
      let vistos = 0;
      for (const m of juego.mapas.values()) for (const [k] of m.biciMap ?? []) for (const dir of [1, 2, 3, 4]) {
        const x = k % m.ancho, y = Math.floor(k / m.ancho), [dx, dy] = DIRECCIONES[dir];
        if (!pideBici(m, x, y, dir) || !puedePisar(m, x - dx, y - dy, 0)) continue;
        const desde = { elev: (m.celdas[(y - dy) * m.ancho + x - dx] ?? 0) & 15 };
        assert.equal(pasoPosible(m, x - dx, y - dy, x, y, dir, desde, { bici: false }), null, `${m.id} ${x},${y}`);
        if (pasoPosible(m, x - dx, y - dy, x, y, dir, desde, { bici: true })) vistos++;
      }
      if (region !== 'johto') assert.ok(vistos > 0, 'hay pasos de bici que se abren al llevarla');
      const [mapa] = juego.mapas.values();
      c.j.mochila.delete(id('Bicycle')); c.j.mochila.delete(id('Mach Bike')); c.j.mochila.delete(id('Acro Bike'));
      assert.equal(juego.mo.puede(c.j).bici, false, mapa.id);
      c.j.mochila.set(id('Acro Bike'), 1);
      assert.equal(juego.mo.puede(c.j).bici, true);
    });
  });
}
