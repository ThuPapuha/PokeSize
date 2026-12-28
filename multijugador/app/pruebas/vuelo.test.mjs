// VUELO y los pasos de BICI, con el servidor de verdad (sin navegador): a dónde se puede volar en cada región, qué hace
// falta, y que por los pasos de bici no se pasa a pie. Usan datos/ (si no están, se saltan).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { regionViva, datos, fuerte } from './regionViva.mjs';
import { pasoPosible, pideBici, puedePisar, esAgua, celda, warpEn, DIRECCIONES } from '../publico/reglas.js';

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

    // los 13 a los que llevaban los LATIOS de antes
    if (region === 'hoenn') await t.test('se vuela a todos los pueblos y ciudades de Hoenn', () => {
      const van = new Set([...sitios.values()].map((q) => q.mapa));
      assert.deepEqual(['0.9', '0.10', '0.0', '0.3', '0.11', '0.1', '0.2', '0.12', '0.13', '0.14', '0.4', '0.6', '0.7'].filter((id) => !van.has(id)), []);
    });

    const c = await v.conectar('Vera'), pide = MEDALLAS[region], pueblos = [...sitios.values()];
    const [aqui, alla] = [pueblos[0], pueblos.find((q) => q.mapa !== pueblos[0].mapa)];
    const preguntar = async () => { c.enviar({ t: 'vuelo' }); return c.hasta('vuelo'); };
    const libre = () => { c.j.historiaEspera = null; c.j.cine = null; c.j.escena = null; };

    await t.test('la medalla que toca da la MO02 (también a quien ya la tenía ganada)', () => {
      assert.ok(h.regalosDe(pide).includes(id('HM02')));
      assert.equal(juego.proyectoDe(c.j).resumen.mo.vuelo, pide);
    });

    await t.test('sin las medallas dice cuántas faltan', async () => {
      libre();
      const r = await preguntar();
      assert.equal(r.puede, false);
      assert.match(r.motivo, /^Para usar VUELO necesitas \d medallas \(tienes 0\)\.$/);
      c.enviar({ t: 'volar', lugar: alla.lugar });
      assert.equal((await c.hasta('error')).codigo, 'vuelo');
    });

    await t.test('con todo, se vuela a los pueblos que ya conoces (y solo a esos)', async () => {
      fuerte(c.j);
      assert.ok(!c.j.equipo.some((s) => s.movimientos.includes(mov('Fly'))), 'nadie sabe VUELO: basta la medalla');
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

    // dos casillas seguidas donde caminar: [x, y, dir]
    const pasillo = (m, vale = () => true) => {
      for (let y = 0; y < m.alto; y++) for (let x = 0; x < m.ancho - 1; x++) {
        const v = (k) => { const q = celda(m, k, y); return q !== null && !(q >> 4) && (q & 15) === 3 && warpEn(m, k, y, 3) < 0 && !juego.npcs.en(m, k, y, c.j) && !m.puertasSet.has(y * m.ancho + k); };
        if (v(x) && v(x + 1) && !m.saltosMap.has(y * m.ancho + x + 1) && vale(x + 1, y)) return [x, y, 4];
      }
      return null;
    };
    const poner = async (m, x, y, dir) => { c.j.viajes.fichas = 3; libre(); juego.teletransportar(c.j, m.id, x, y, dir); await c.hasta('viaje'); };

    await t.test('la BICI: te montas y te bajas, no dentro de los edificios, y te subes solo donde solo se pasa en ella', async () => {
      c.j.acciones.tomar = () => true;
      const afuera = juego.mapas.get(aqui.mapa), p = pasillo(afuera);
      await poner(afuera, p[0], p[1], p[2]);
      assert.equal(c.j.bici, false);
      c.enviar({ t: 'bici', montar: true });
      let r = await c.hasta('bici');
      assert.deepEqual([r.id, r.montado, c.j.bici], [c.j.id, true, true]);
      assert.equal(juego.publico(c.j).bici, true, 'los demás te ven en ella');
      const dentro = [...juego.mapas.values()].find((m) => m.region === region && m.correr === false && pasillo(m)), q = pasillo(dentro);
      await poner(dentro, q[0], q[1], q[2]);
      assert.equal(c.j.bici, false, 'adentro te bajas');
      c.enviar({ t: 'bici', montar: true });
      r = await c.hasta('bici');
      assert.equal(r.montado, false);
      assert.match((await c.hasta('aviso')).texto, /adentro/);
      const rieles = [...juego.mapas.values()].find((m) => m.region === region && m.correr !== false && m.biciMap?.size);
      if (!rieles) return;
      const [k] = rieles.biciMap.keys();
      await poner(rieles, k % rieles.ancho, Math.floor(k / rieles.ancho), 1);
      assert.equal(c.j.bici, true, 'en los raíles te subes solo');
      c.enviar({ t: 'bici', montar: false });
      r = await c.hasta('bici');
      assert.equal(r.montado, true);
      assert.match((await c.hasta('aviso')).texto, /no te puedes bajar/);
    });

    await t.test('sin BICI: dice dónde conseguirla, y a quien quedó encerrado le presta una hasta que salga', async () => {
      c.j.mochila.delete(id('Acro Bike'));
      const afuera = juego.mapas.get(aqui.mapa), p = pasillo(afuera);
      await poner(afuera, p[0], p[1], p[2]);
      c.enviar({ t: 'bici', montar: true });
      assert.equal((await c.hasta('bici')).montado, false);
      assert.match((await c.hasta('aviso')).texto, /Todavía no tienes una BICI\. .*CIUDAD/);
      if (region !== 'hoenn') return;
      const m = juego.mapas.get('24.13'); // el DESFILADERO: del otro lado de los raíles
      assert.equal(juego.mo.atrapado(c.j, m, { x: 21, y: 13, elev: 3, surf: false }), true);
      assert.equal(juego.mo.atrapado(c.j, m, { x: 14, y: 38, elev: 3, surf: false }), false);
      await poner(m, 21, 13, 1);
      const lado = [1, 2, 3, 4].flatMap((dir) => [...m.biciMap.keys()].map((k) => [k, dir])).find(([k, dir]) => { const [dx, dy] = DIRECCIONES[dir], x = k % m.ancho - dx, y = Math.floor(k / m.ancho) - dy; return pideBici(m, x + dx, y + dy, dir) && !pideBici(m, x, y, dir) && puedePisar(m, x, y, 3) && juego.mo.atrapado(c.j, m, { x, y, elev: 3, surf: false }); });
      assert.ok(lado);
      const [dx, dy] = DIRECCIONES[lado[1]];
      Object.assign(c.j, { x: lado[0] % m.ancho - dx, y: Math.floor(lado[0] / m.ancho) - dy, dir: lado[1], elev: 3, ultimoAviso: 0 });
      c.enviar({ t: 'agua' });
      assert.match((await c.hasta('aviso')).texto, /te prestamos una/);
      assert.equal(juego.mo.puede(c.j).bici, true);
      await poner(afuera, p[0], p[1], p[2]);
      assert.equal(juego.mo.puede(c.j).bici, false, 'al salir se devuelve');
    });

    await t.test('al agua solo se entra desde la orilla: nadie cae donde ya no podría subir', () => {
      for (const m of juego.mapas.values()) for (let y = 0; y < m.alto; y++) for (let x = 0; x < m.ancho; x++) {
        const q = celda(m, x, y);
        if (q === null || q >> 4 || (q & 15) < 4 || (q & 15) === 15) continue;
        for (const [dir, [dx, dy]] of Object.entries(DIRECCIONES)) {
          if (celda(m, x + dx, y + dy) === null || !esAgua(m, x + dx, y + dy)) continue;
          assert.equal(pasoPosible(m, x, y, x + dx, y + dy, Number(dir), { elev: q & 15, surf: false }, { surf: true, cascada: true }), null, `${m.id} ${x},${y}`);
        }
      }
    });
  });
}
