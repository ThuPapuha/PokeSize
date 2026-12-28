// Los acertijos de los gimnasios (servidor/acertijos.mjs): que se puedan resolver (se camina por todos sus estados con las
// reglas de verdad), que cada jugador tenga los suyos y que quien ya ganó los encuentre resueltos. Necesita datos/.
import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { regionViva, leerJson, fuerte } from './regionViva.mjs';
import { DIRECCIONES, prepararMapa, conParches, pasoPosible, warpEn, celda, empujon, empujeEn, giroAlEntrar, girosDe } from '../publico/reglas.js';

const PASOS = Object.entries(DIRECCIONES).map(([d, [dx, dy]]) => [Number(d), dx, dy]);
const mapa = (id) => prepararMapa(leerJson('datos', 'mapas', `${id}.json`));
const viva = regionViva('hoenn'), { sin } = viva;
const gente = sin ? [] : leerJson('proyectos', 'hoenn.json').entrenadores;
const enMapa = (id) => gente.filter((e) => e.mapa === id);

// Camina por todos los estados: inicio y pasos(estado) -> estados; meta(estado). Devuelve el que llega o null
function buscar(inicio, clave, pasos, meta) {
  const visto = new Set([clave(inicio)]), cola = [inicio];
  for (let i = 0; i < cola.length; i++) {
    if (meta(cola[i])) return cola[i];
    for (const q of pasos(cola[i])) { const k = clave(q); if (!visto.has(k)) { visto.add(k); cola.push(q); } }
  }
  return null;
}
const junto = (q, x, y) => Math.abs(q.x - x) + Math.abs(q.y - y) === 1;

test('MALVALONA: los rayos se cruzan con los interruptores, y cada entrenador se alcanza', { skip: sin }, () => {
  const base = mapa('10.0'), c = base.acertijo, ocupadas = new Set([...base.npcs.filter((n) => n && !n.entrenador), ...enMapa('10.0')].map((n) => `${n.x},${n.y}`));
  const vistas = new Map(Object.entries(c.estados).map(([k, p]) => [k, conParches(base, p)]));
  const pasos = (q) => PASOS.flatMap(([dir, dx, dy]) => {
    const r = pasoPosible(vistas.get(`${q.n}-${q.alt}`), q.x, q.y, q.x + dx, q.y + dy, dir, { elev: q.elev });
    if (!r || ocupadas.has(`${r.x},${r.y}`)) return [];
    const b = c.botones.findIndex(([x, y]) => x === r.x && y === r.y);
    return [{ x: r.x, y: r.y, elev: r.elev, ...(b >= 0 && b + 1 !== q.n ? { n: b + 1, alt: q.alt ^ 1 } : { n: q.n, alt: q.alt }) }];
  });
  const [x, y] = [base.warps[0].x, base.warps[0].y], inicio = { x, y, elev: celda(base, x, y) & 15, n: 0, alt: 0 };
  const clave = (q) => `${q.x},${q.y},${q.elev},${q.n},${q.alt}`;
  for (const e of enMapa('10.0')) assert.ok(buscar(inicio, clave, pasos, (q) => junto(q, e.x, e.y)), `no se llega a ${e.nombre}`);
  const lider = enMapa('10.0').find((e) => e.tipo === 'lider');
  const sinPisar = (q) => pasos(q).filter((r) => r.n === 0);
  assert.equal(buscar(inicio, clave, sinPisar, (q) => junto(q, lider.x, lider.y)), null, 'sin pisar interruptores no se llega a ERICO');
  const listo = conParches(base, c.apagado);
  assert.ok(buscar(inicio, clave, (q) => PASOS.flatMap(([dir, dx, dy]) => { const r = pasoPosible(listo, q.x, q.y, q.x + dx, q.y + dy, dir, { elev: q.elev }); return r && !ocupadas.has(`${r.x},${r.y}`) ? [{ ...q, ...r }] : []; }), (q) => junto(q, lider.x, lider.y)), 'con los rayos apagados se pasa derecho');
});

test('ARBORADA: las puertas giratorias giran y se llega a ALANA', { skip: sin }, () => {
  const base = mapa('12.1'), ocupadas = new Set(enMapa('12.1').map((n) => `${n.x},${n.y}`));
  const vista = (o) => { const m = conParches(base, [], o); return m; };
  const pasos = (q) => { const m = vista(q.o); return PASOS.flatMap(([dir, dx, dy]) => {
    const r = pasoPosible(m, q.x, q.y, q.x + dx, q.y + dy, dir, { elev: q.elev });
    if (!r || ocupadas.has(`${r.x},${r.y}`)) return [];
    const g = giroAlEntrar(m, r.x, r.y, dir);
    if (g?.choca) return [];
    return [{ x: r.x, y: r.y, elev: r.elev, o: g ? q.o.map((v, i) => (i === g.i ? g.orientacion : v)) : q.o }];
  }); };
  const w = base.warps[0], inicio = { x: w.x, y: w.y, elev: celda(base, w.x, w.y) & 15, o: base.giros.puertas.map((p) => p[3]) };
  const clave = (q) => `${q.x},${q.y},${q.elev},${q.o.join('')}`;
  for (const e of enMapa('12.1')) assert.ok(buscar(inicio, clave, pasos, (q) => junto(q, e.x, e.y)), `no se llega a ${e.nombre}`);
  // y siempre se puede volver a la entrada, estén como estén
  const lider = enMapa('12.1').find((e) => e.tipo === 'lider'), alla = buscar(inicio, clave, pasos, (q) => junto(q, lider.x, lider.y));
  assert.ok(buscar(alla, clave, pasos, (q) => q.x === w.x && q.y === w.y), 'de vuelta a la puerta');
});

test('ALGARIA: los botones quitan a quien estorba y se llega a VITO y LETI', { skip: sin }, () => {
  const base = mapa('14.0'), c = base.acertijo, flechas = new Map(c.flechas.map(([k, color, dir]) => [k, [color, dir]]));
  const todos = [...base.npcs.filter((n) => n && !n.entrenador), ...enMapa('14.0')];
  const memo = new Map();
  const donde = (v) => { const k = v.join(''); if (!memo.has(k)) memo.set(k, new Set(todos.map((n) => { let { x, y } = n; const f = flechas.get(y * base.ancho + x); for (let i = 0; f && i < v[f[0]]; i++) { const [dx, dy] = DIRECCIONES[flechas.get(y * base.ancho + x)[1]]; x += dx; y += dy; } return `${x},${y}`; }))); return memo.get(k); };
  const pasos = (q) => {
    const r = [], hay = donde(q.v), i = warpEn(base, q.x, q.y, q.elev, (w) => w.tipo === 'pisar');
    if (i >= 0 && base.warps[i].a === '14.0' && !q.llego) { const d = base.warps[base.warps[i].w]; return [{ x: d.x, y: d.y, elev: celda(base, d.x, d.y) & 15 || q.elev, v: q.v, llego: true }]; }
    for (const [dir, dx, dy] of PASOS) {
      const p = pasoPosible(base, q.x, q.y, q.x + dx, q.y + dy, dir, { elev: q.elev });
      if (!p || hay.has(`${p.x},${p.y}`)) continue;
      const b = c.botones.find(([x, y]) => x === p.x && y === p.y);
      r.push({ x: p.x, y: p.y, elev: p.elev, v: b ? q.v.map((n, k) => (k === b[2] ? (n + 1) % 4 : n)) : q.v });
    }
    return r;
  };
  const w = base.warps[0], inicio = { x: w.x, y: w.y, elev: celda(base, w.x, w.y) & 15, v: [0, 0, 0, 0, 0] }, clave = (q) => `${q.x},${q.y},${q.elev},${q.v.join('')},${Boolean(q.llego)}`;
  const lider = enMapa('14.0').find((e) => e.tipo === 'lider');
  assert.ok(buscar(inicio, clave, pasos, (q) => junto(q, lider.x, lider.y)), 'no se llega al LÍDER');
});

test('ARRECÍPOLIS: se puede agrietar todo el hielo de cada parte sin caer', { skip: sin }, () => {
  const base = mapa('15.0'), c = base.acertijo;
  let quien = { x: 8, y: 24 };
  for (const [n, parte] of c.partes.entries()) {
    const hielo = new Set(parte.hielo), m = conParches(base, c.partes.slice(0, n).flatMap((p) => p.escalera));
    // camino que pasa una sola vez por cada casilla de hielo (a lo hondo, primero por donde hay menos salidas)
    const lados = (k) => PASOS.map(([, dx, dy]) => k + dx + dy * base.ancho).filter((q) => hielo.has(q));
    const sigue = (k, ya) => {
      if (ya.size === hielo.size) return true;
      for (const q of lados(k).filter((v) => !ya.has(v)).sort((a, b) => lados(a).filter((v) => !ya.has(v)).length - lados(b).filter((v) => !ya.has(v)).length)) { ya.add(q); if (sigue(q, ya)) return true; ya.delete(q); }
      return false;
    };
    const libre = (x, y) => { const v = celda(m, x, y); return v !== null && !(v >> 4) && !hielo.has(y * base.ancho + x); };
    const llega = new Set();
    buscar(quien, (q) => `${q.x},${q.y}`, (q) => PASOS.flatMap(([, dx, dy]) => { const [x, y] = [q.x + dx, q.y + dy], k = y * base.ancho + x; if (hielo.has(k)) { llega.add(k); return []; } return libre(x, y) ? [{ x, y }] : []; }), () => false);
    assert.ok([...llega].some((k) => sigue(k, new Set([k]))), `la parte ${n + 1} no se puede`);
    const [k] = parte.escalera[0];
    quien = { x: k % base.ancho, y: Math.floor(k / base.ancho) - 1 };
  }
});

test('el suelo que te lleva: el hielo sigue derecho, las flechas te dirigen y los que giran no paran hasta el alto', () => {
  const m = prepararMapa({ id: 't', ancho: 6, alto: 3, celdas: Array(18).fill(0x30 >> 4), empujes: { h: [[7, 2]], v2: [[10, 1]], g4: [[12, 1]], a: [[16, 1]] }, warps: [] });
  assert.deepEqual(empujeEn(m, 1, 1, 4), { dir: 4, giro: 0 });
  assert.deepEqual(empujeEn(m, 4, 1, 4), { dir: 2, giro: 0 });
  assert.deepEqual(empujeEn(m, 0, 2, 1), { dir: 4, giro: 4 });
  assert.deepEqual(empujeEn(m, 2, 2, 4, 4), { dir: 4, giro: 4 }, 'sigue girando por suelo normal');
  assert.equal(empujeEn(m, 4, 2, 4, 4), null, 'el alto lo para');
  assert.equal(empujon(m, { x: 1, y: 1, dir: 4, elev: 3 }, {}, (x) => x === 2), null, 'alguien estorba: se queda ahí');
  assert.equal(empujon(m, { x: 1, y: 1, dir: 4, elev: 3 }).dir, 4);
});

test('una puerta de Lavacalda cuya casilla no tiene altura también te lleva', () => {
  const m = prepararMapa({ id: 't', ancho: 2, alto: 1, celdas: [3, 0], warps: [{ x: 1, y: 0, e: 3, a: 't', w: 0, tipo: 'pisar' }] });
  assert.equal(warpEn(m, 1, 0, 0), 0);
  assert.equal(warpEn(m, 1, 0, 4), -1);
});

test('con el servidor: cada quien ve su acertijo, y lo cerrado se dice en la puerta', { skip: sin }, async (t) => {
  await viva.abrir();
  after(async () => { await viva.cerrarTodos?.(); await viva.s.cerrar?.(); });
  const { s, h } = viva, { juego } = s;
  const libre = (c) => { c.j.historiaEspera = null; c.j.cine = null; c.j.escena = null; c.cola.length = 0; };
  const a = await viva.conectar('Ana'), b = await viva.conectar('Beto', 'chico');
  const ir = async (c, id, x, y, dir = 2) => { libre(c); assert.ok(juego.teletransportar(c.j, id, x, y, dir), `${id} ${x},${y}`); return c.hasta('viaje'); };
  const paso = (c, dir) => { const [dx, dy] = DIRECCIONES[dir]; c.enviar({ t: 'paso', x: c.j.x + dx, y: c.j.y + dy, dir }); };

  await t.test('una zona a la que todavía no te toca viene en `cierres`, con lo que se dice', async () => {
    const m = await ir(a, '0.0', 15, 20), w = juego.mapas.get('0.0').warps.findIndex((q) => q?.a === '8.1');
    assert.equal(m.cierres.mapa, '0.0');
    assert.ok(w >= 0 && m.cierres.warps[w], JSON.stringify(m.cierres));
    assert.ok(Object.values(m.cierres.warps).every((x) => typeof x === 'string' && x.length > 3));
  });
  h.puedeEntrar = () => true;
  h.puertaCerrada = () => null;
  h.eventos && (h.eventos.enEscena = () => false, h.eventos.rescate = () => false);

  await t.test('avanzar abre lo que estaba cerrado sin salir del mapa', async () => {
    juego.revisarCierres(a.j);
    assert.deepEqual((await a.hasta('cierres')).warps, {});
  });

  await t.test('AZULIZA está oscura y cada entrenador vencido da más luz', async () => {
    const m = await ir(a, '3.3', 4, 17), antes = m.acertijo.oscuro;
    assert.ok(antes > 0 && antes < 60, String(antes));
    const n = juego.mapas.get('3.3').npcs.find((o) => o?.ruta && !o.lider);
    juego.entrenadores.vencidos(a.j).add(n.ruta);
    juego.acertijos.alVencer(a.j);
    assert.ok((await a.hasta('acertijo')).oscuro > antes);
  });

  await t.test('MALVALONA: lo que pisa uno no se lo cambia al otro', async () => {
    const [x, y] = juego.mapas.get('10.0').acertijo.botones[1], dir = PASOS.find(([, dx, dy]) => { const r = pasoPosible(juego.mapas.get('10.0'), x - dx, y - dy, x, y, 1, { elev: 3 }); return r && celda(juego.mapas.get('10.0'), x - dx, y - dy) >> 4 === 0; });
    await ir(b, '10.0', x - dir[1], y - dir[2]);
    await ir(a, '10.0', x - dir[1], y - dir[2]);
    const vistaB = b.j.vista.mapa;
    paso(a, dir[0]);
    const m = await a.hasta('acertijo');
    assert.ok(m.parches.length > 5);
    assert.equal(m.suena, 'interruptor');
    assert.equal(b.j.vista.mapa, vistaB);
    assert.ok(!b.vistos.includes('acertijo'));
  });

  await t.test('ARRECÍPOLIS: la segunda pisada rompe el hielo y caes al sótano', async () => {
    const m = juego.mapas.get('15.0'), k = m.acertijo.partes[0].hielo.find((q) => m.acertijo.partes[0].hielo.includes(q + 1)), x = k % m.ancho, y = Math.floor(k / m.ancho);
    await ir(a, '15.0', x, y, 4);
    paso(a, 4);
    assert.equal((await a.hasta('acertijo')).suena, 'grieta');
    paso(a, 3);
    await a.hasta('acertijo');
    paso(a, 4);
    const v = await a.hasta('viaje');
    assert.equal(v.mapa, '15.1');
    assert.deepEqual([v.x, v.y], [x + 1, y]);
  });

  await t.test('quien ya tiene la medalla lo encuentra todo resuelto', async () => {
    const id = '10.0', lider = juego.mapas.get(id).npcs.find((n) => n?.lider);
    juego.entrenadores.vencidos(b.j).add(lider.ruta);
    const m = await ir(b, id, 5, 18);
    assert.deepEqual(m.acertijo.parches, juego.mapas.get(id).acertijo.apagado);
  });

  await t.test('ALGARIA: tras activar cada botón los entrenadores pueden seguir buscando al jugador', async () => {
    const base = juego.mapas.get('14.0');
    let revisados = 0;
    for (const [x, y] of base.acertijo.botones) {
      await ir(a, base.id, x, y);
      for (let giro = 0; giro < 4; giro++) {
        juego.acertijos.alPisar(a.j);
        const m = juego.mapaDe(a.j), lista = juego.npcs.de(m);
        for (const npc of m.propios.values()) if (npc.n.ruta) {
          juego.entrenadores.teVe(m, lista, npc, a.j);
          revisados++;
        }
      }
    }
    assert.ok(revisados > 0);
  });

  await t.test('en el hielo de una cueva sigues derecho: no se puede doblar a medio camino', async () => {
    const con = [...juego.mapas.values()].find((m) => m.empujes?.h), sueltas = con.empujes.h.flatMap(([k, n]) => Array.from({ length: n }, (_, i) => k + i));
    const libre = (q) => con.celdas[q] >> 4 === 0 && !juego.npcs.en(con, q % con.ancho, Math.floor(q / con.ancho), a.j);
    const k = sueltas.find((q) => [q, q + 1, q + 2, q + 1 + con.ancho].every(libre) && sueltas.includes(q + 1) && sueltas.includes(q + 1 + con.ancho) && sueltas.includes(q + 2)), x = k % con.ancho, y = Math.floor(k / con.ancho);
    await ir(a, con.id, x, y, 4);
    paso(a, 4);
    await new Promise((ok) => setTimeout(ok, 40));
    assert.deepEqual([a.j.x, a.j.y], [x + 1, y]);
    paso(a, 1);
    await a.hasta('corrige');
    assert.deepEqual([a.j.x, a.j.y], [x + 1, y]);
  });
});
