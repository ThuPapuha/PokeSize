// De donde se entra se sale: por cada puerta, cueva o escalera a la que se llega hay camino hasta otra salida, con las mismas
// reglas que usa la página (salidaHacia, pasoPosible). Un amigo se quedó encerrado en la GRUTA SOLAR, que tiene la salida sobre el agua.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { regionViva, leerJson, APP } from './regionViva.mjs';
import { prepararMapa, celda, esAgua, salidaHacia, warpEn, pasoPosible, cruce, DIRECCIONES } from '../publico/reglas.js';

const v = regionViva('hoenn');
test.after(() => v.s?.cerrar?.());
// Se abren al ganarle al del ALTO MANDO, y al piso de arriba de ese Centro no se sube
const SE_ABREN = /^(16\.[0-4]|36\.(75|78|80)|14\.11)$/;

test('de todos los sitios a los que se llega se puede salir, también surfeando', { skip: v.sin }, () => {
  const mapas = new Map(fs.readdirSync(path.join(APP, 'datos', 'mapas')).filter((f) => /^\d+\.\d+\.json$/.test(f) && !f.startsWith('100.')).map((f) => [f.slice(0, -5), prepararMapa(leerJson('datos', 'mapas', f))]));
  const llegan = new Set([...mapas.values()].flatMap((m) => (m.warps ?? []).filter((w) => w?.tipo).map((w) => `${w.a}#${w.w}`))), puede = { surf: true, cascada: true, bici: true }, mal = [];
  for (const [id, m] of mapas) for (const [k, w] of (m.warps ?? []).entries()) {
    if (!w || !llegan.has(`${id}#${k}`) || m.sumergido || SE_ABREN.test(id)) continue;
    const [sx, sy] = w.sale ? DIRECCIONES[w.mira ?? 1] : [0, 0], [x, y] = celda(m, w.x + sx, w.y + sy) === null ? [w.x, w.y] : [w.x + sx, w.y + sy];
    const cola = [{ x, y, elev: celda(m, x, y) & 15, surf: esAgua(m, x, y) }], visto = new Set([JSON.stringify(cola[0])]);
    let sale = false;
    for (let i = 0; i < cola.length && !sale; i++) {
      const q = cola[i];
      for (const dir of [1, 2, 3, 4]) {
        const [dx, dy] = DIRECCIONES[dir];
        if (salidaHacia(m, q.x, q.y, q.elev, dir) || cruce(m, q.x + dx, q.y + dy)) { sale = true; break; }
        const r = pasoPosible(m, q.x, q.y, q.x + dx, q.y + dy, dir, q, puede);
        if (!r) continue;
        if (warpEn(m, r.x, r.y, r.elev, (o) => o.tipo === 'pisar') >= 0) { sale = true; break; }
        const s = { x: r.x, y: r.y, elev: r.elev, surf: r.surf }, clave = JSON.stringify(s);
        if (!visto.has(clave)) { visto.add(clave); cola.push(s); }
      }
    }
    if (!sale) mal.push(`${m.nombre} (${id}), entrada ${k}`);
  }
  assert.deepEqual(mal, []);
});

test('la página usa la misma regla que el servidor, sin preguntar si surfeas', () => {
  const juego = fs.readFileSync(path.join(APP, 'publico', 'juego.js'), 'utf8');
  assert.match(juego, /const salida = !enPelea && viajesActivos\(\) && !empuje \? salidaHacia\(/);
});

test('GRUTA SOLAR y GUARIDA AQUA: surfeando hasta la salida y empujando hacia abajo, se sale', { skip: v.sin }, async () => {
  await v.abrir();
  const { s, h } = v, c = await v.conectar('Marea'), j = c.j;
  h.eventos.rescate = () => false; h.puedeEntrar = () => true;
  for (const [mapa, x, y, a] of [['24.73', 7, 16, '0.35'], ['24.23', 13, 27, '0.5']]) {
    j.cine = null; j.escena = null; j.historiaEspera = null;
    s.juego.teletransportar(j, mapa, x, y, 1);
    await c.hasta('viaje', 4000, (m) => m.mapa === mapa);
    assert.equal(j.surf, true);
    assert.deepEqual(salidaHacia(s.juego.mapas.get(mapa), j.x, j.y, j.elev, 1)?.tipo, 'flecha');
    c.enviar({ t: 'pasar', dir: 1 });
    assert.equal((await c.hasta('viaje', 4000)).mapa, a);
  }
});
