// Los acertijos de Kanto, Johto y las cuevas (servidor/acertijos.mjs y rocas.mjs): que se puedan resolver con las reglas de
// verdad, que nadie se quede encerrado y que lo hecho se quede hecho. Necesita datos/.
import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { regionViva, leerJson, fuerte } from './regionViva.mjs';
import { DIRECCIONES, prepararMapa, conParches, pasoPosible, puedePisar, warpEn, celda } from '../publico/reglas.js';
import { recorrerRegion } from '../herramientas/alcance.mjs';

const PASOS = Object.entries(DIRECCIONES).map(([d, [dx, dy]]) => [Number(d), dx, dy]);
const viva = regionViva('kanto'), { sin } = viva;
const mapas = new Map();
const mapa = (id) => { if (!mapas.has(id)) mapas.set(id, prepararMapa(leerJson('datos', 'mapas', `${id}.json`))); return mapas.get(id); };
const proyectos = {};
const gente = (region, id) => (proyectos[region] ??= sin ? [] : leerJson('proyectos', `${region}.json`).entrenadores).filter((e) => e.mapa === id);
const ocupadas = (region, id) => new Set([...mapa(id).npcs.filter((n) => n && !n.entrenador && !n.mo && !n.pk && !n.actor), ...gente(region, id)].map((n) => `${n.x},${n.y}`));

// Camina por todos los estados de un acertijo de uno o varios pisos. est: lo que cambia; ver(id, est) -> parches;
// toca(id, x, y, est) -> otros estados posibles. Devuelve Map clave -> { id, x, y, elev, est }
function caminar({ ids, inicio, est, ver, toca, hay = () => false, puede = {} }) {
  const vistas = new Map(), vista = (id, e) => { const k = `${id}|${JSON.stringify(e)}`; if (!vistas.has(k)) vistas.set(k, conParches(mapa(id), ver(id, e))); return vistas.get(k); };
  const clave = (q) => `${q.id},${q.x},${q.y},${q.elev},${JSON.stringify(q.est)}`, visto = new Map(), cola = [];
  const pon = (q) => { const k = clave(q); if (!visto.has(k)) { visto.set(k, q); cola.push(q); } };
  pon({ ...inicio, est });
  for (let i = 0; i < cola.length; i++) {
    const q = cola[i], m = vista(q.id, q.est);
    const irA = (w) => { const d = mapa(w.a).warps[w.w]; pon({ id: w.a, x: d.x, y: d.y, elev: celda(mapa(w.a), d.x, d.y) & 15, est: q.est }); };
    for (const [dir, dx, dy] of PASOS) {
      const f = warpEn(m, q.x, q.y, q.elev, (v) => v.tipo === 'flecha' && v.dir === dir);
      if (f >= 0) { if (ids.includes(m.warps[f].a)) irA(m.warps[f]); continue; }
      const r = pasoPosible(m, q.x, q.y, q.x + dx, q.y + dy, dir, { elev: q.elev, surf: false }, puede);
      if (!r || hay(q.id, r.x, r.y)) continue;
      const w = warpEn(m, r.x, r.y, r.elev, (v) => v.tipo === 'pisar'), a = w >= 0 ? m.warps[w] : null;
      if (a && ids.includes(a.a)) { irA(a); continue; }
      for (const e of toca(q.id, r.x, r.y, q.est)) pon({ id: q.id, x: r.x, y: r.y, elev: r.elev, est: e });
    }
  }
  return visto;
}
const entrada = (id, desde) => { const w = mapa(id).warps.find((q) => q && !desde.includes(q.a)); return { id, x: w.x, y: w.y, elev: celda(mapa(id), w.x, w.y) & 15 }; };
const junto = (q, x, y) => Math.abs(q.x - x) + Math.abs(q.y - y) === 1;

test('CANELA: sin contestar no se llega a BLAINE, y cada puerta se abre desde donde se llega', { skip: sin }, () => {
  const id = '38.65', c = mapa(id).acertijo, gentes = ocupadas('kanto', id), lider = gente('kanto', id).find((e) => e.tipo === 'lider');
  assert.equal(c.puertas.length, 6);
  for (const p of c.puertas) { assert.ok(p.pregunta && p.cerrada.length && p.en.length === 2, JSON.stringify(p)); assert.ok(gente('kanto', id).some((e) => e.entrenadorRom === p.tr), `nadie cuida la puerta ${p.hecho}`); }
  assert.deepEqual(c.puertas.map((p) => p.si), [true, false, false, false, true, false]);
  const anda = (abiertas) => [...caminar({ ids: [id], inicio: entrada(id, [id]), est: 0, ver: () => c.puertas.flatMap((p) => (abiertas.has(p) ? [] : p.cerrada)), toca: (_, x, y, e) => [e], hay: (_, x, y) => gentes.has(`${x},${y}`) }).values()];
  const abiertas = new Set();
  for (let k = 0; k < 6; k++) {
    const llega = anda(abiertas);
    assert.ok(!llega.some((q) => junto(q, lider.x, lider.y)), `con ${k} puertas ya se llega a BLAINE`);
    const p = c.puertas.find((o) => !abiertas.has(o) && llega.some((q) => o.en.some(([x, y]) => q.x === x && q.y === y + 1)));
    assert.ok(p, `con ${k} puertas no hay otra pregunta a mano`);
    abiertas.add(p);
  }
  assert.ok(anda(abiertas).some((q) => junto(q, lider.x, lider.y)));
});

test('ENDRINO: las plataformas van saliendo hasta DÉBORA', { skip: sin }, () => {
  const id = '34.8', c = mapa(id).acertijo, gentes = ocupadas('johto', id), lider = gente('johto', id).find((e) => e.tipo === 'lider');
  assert.deepEqual(c.grupos.map((g) => g.n), [1, 2, 3, 4]);
  const opciones = { ids: [id], inicio: entrada(id, [id]), est: 0, ver: (_, n) => c.grupos.flatMap((g) => (g.n > n ? g.faltan : [])), hay: (_, x, y) => gentes.has(`${x},${y}`) };
  const llega = [...caminar({ ...opciones, toca: (_, x, y, n) => [Math.max(n, c.grupos.find((g) => g.pisa.some(([a, b]) => a === x && b === y))?.n ?? 0)] }).values()];
  assert.ok(llega.some((q) => junto(q, lider.x, lider.y)), 'no se llega a DÉBORA');
  assert.ok(![...caminar({ ...opciones, toca: () => [0] }).values()].some((q) => junto(q, lider.x, lider.y)), 'sin plataformas no se pasa');
});

test('MANSIÓN POKéMON: con sus estatuas se llega a todo, y siempre se puede salir', { skip: sin }, () => {
  const ids = ['36.59', '36.60', '36.61', '36.62'], inicio = entrada('36.59', ids);
  const opciones = { ids, ver: (id, e) => (e ? mapa(id).acertijo.si : mapa(id).acertijo.no), toca: (id, x, y, e) => (mapa(id).acertijo.mira.some(([a, b]) => a === x && b === y - 1) ? [e, e ^ 1] : [e]) };
  const llega = [...caminar({ ...opciones, inicio, est: 0 }).values()];
  for (const id of ids) for (const b of mapa(id).bolas ?? []) { const [, x, y] = b; assert.ok(llega.some((q) => q.id === id && (junto(q, x, y) || (q.x === x && q.y === y))), `${id}: no se llega a ${x},${y}`); }
  const vuelve = new Map();
  for (const q of llega.filter((_, i) => i % 40 === 0)) {
    const k = `${q.id},${q.x},${q.y},${q.est}`;
    if (!vuelve.has(k)) vuelve.set(k, [...caminar({ ...opciones, inicio: q, est: q.est }).values()].some((r) => r.id === '36.59' && r.y === 33 && (r.x === 8 || r.x === 34)));
    assert.ok(vuelve.get(k), `encerrado en ${k}`);
  }
});

test('MALVALANOVA: con los botones se llega al generador, y siempre se puede salir', { skip: sin }, () => {
  const id = '24.53', c = mapa(id).acertijo, inicio = entrada(id, [id]);
  const opciones = { ids: [id], ver: (_, n) => c.estados[n], toca: (_, x, y, n) => { const b = c.botones.findIndex((l) => l.some(([a, k]) => a === x && k === y)); return [b < 0 ? n : b + 1]; } };
  const llega = [...caminar({ ...opciones, inicio, est: 0 }).values()], [gx, gy] = c.generador.en;
  assert.ok(llega.some((q) => q.x === gx && q.y === gy), 'no se llega al generador');
  assert.ok(![...caminar({ ...opciones, inicio, est: 0, toca: (_, x, y, n) => [n] }).values()].some((q) => q.x === gx && q.y === gy), 'hay que usar los botones');
  for (const q of llega.filter((_, i) => i % 40 === 0)) assert.ok([...caminar({ ...opciones, inicio: q, est: q.est }).values()].some((r) => r.x === inicio.x && r.y === inicio.y), `encerrado en ${q.x},${q.y} (${q.est})`);
});

// ¿Se puede llevar la roca i hasta (x, y)? Las demás no se mueven (movidas: las que ya se quitaron de en medio, i -> [x, y]). desde: por dónde se entra ([x, y]...). Devuelve si sí
function empujable(id, i, [mx, my], { m = mapa(id), escondidas = new Set(), hay = new Set(), puede = {}, movidas = {} } = {}) {
  const n = m.npcs[i], fijas = new Set([...m.npcs.flatMap((o, k) => (o && k !== i && o.mo && !escondidas.has(k) ? [(movidas[k] ?? [o.x, o.y]).join()] : [])), ...hay]);
  const inicios = m.warps.filter((w) => w?.tipo).flatMap((w) => [[w.x, w.y], ...PASOS.map(([, dx, dy]) => [w.x + dx, w.y + dy])]).filter(([x, y]) => puedePisar(m, x, y, 0) && !fijas.has(`${x},${y}`));
  const visto = new Set(), cola = [];
  const pon = (x, y, e, rx, ry) => { const k = `${x},${y},${e},${rx},${ry}`; if (!visto.has(k)) { visto.add(k); cola.push([x, y, e, rx, ry]); } };
  for (const [x, y] of inicios) pon(x, y, celda(m, x, y) & 15, n.x, n.y);
  for (let k = 0; k < cola.length; k++) {
    const [x, y, e, rx, ry] = cola[k];
    for (const [dir, dx, dy] of PASOS) {
      if (x + dx === rx && y + dy === ry) {
        const nx = rx + dx, ny = ry + dy, c = celda(m, rx, ry) & 15;
        if (nx === mx && ny === my) return true; // (el hueco es pared para quien camina, no para la roca)
        if (!puedePisar(m, nx, ny, c === 15 ? n.e : c) || fijas.has(`${nx},${ny}`)) continue;
        if (m.warps.some((w) => w?.tipo && w.x === nx && w.y === ny)) continue;
        pon(x, y, e, nx, ny);
        continue;
      }
      const r = pasoPosible(m, x, y, x + dx, y + dy, dir, { elev: e, surf: false }, puede);
      if (r && !fijas.has(`${r.x},${r.y}`) && !(r.x === rx && r.y === ry)) pon(r.x, r.y, r.elev, rx, ry);
    }
  }
  return false;
}

test('CALLE VICTORIA: sus rocas llegan a los botones y al hueco', { skip: sin }, () => {
  const alguna = (id, [x, y], cuales, op) => cuales.some((i) => empujable(id, i, [x, y], op));
  const hay = (id) => ocupadas('kanto', id);
  for (const id of ['36.39', '36.40', '36.41']) {
    const m = mapa(id), libres = m.rocas.r.filter(([, , , escondida]) => !escondida).map(([i]) => i), escondidas = new Set(m.rocas.r.filter(([, , , e]) => e).map(([i]) => i));
    const [b] = m.acertijo.botones;
    assert.ok(alguna(id, b.en, libres, { hay: hay(id), escondidas }), `${id}: ninguna roca llega al botón ${b.en}`);
  }
  const [hueco] = mapa('36.41').rocas.huecos, ancho = mapa('36.41').ancho;
  assert.ok(alguna('36.41', [hueco % ancho, Math.floor(hueco / ancho)], [1], { hay: hay('36.41') }), 'la del piso 3 no llega al hueco');
  assert.ok(alguna('36.40', mapa('36.40').acertijo.botones[1].en, [2], { hay: hay('36.40') }), 'la que cae no llega al segundo botón');
});

test('ISLAS ESPUMA: las rocas caen piso por piso, se calma la corriente y se llega al fondo', { skip: sin }, () => {
  for (const id of ['36.83', '36.84', '36.85', '36.86']) {
    const m = mapa(id), huecos = m.rocas.huecos.map((k) => [k % m.ancho, Math.floor(k / m.ancho)]);
    assert.equal(huecos.length, 2, id);
    const caen = m.rocas.r.filter(([, , muestra]) => muestra);
    assert.equal(caen.length, 2, id);
    const movidas = id === '36.86' ? { 4: [10, 16], 3: [13, 14] } : {}; // aquí dos estorban: primero se empujan a un lado
    for (const [i, xy] of Object.entries(movidas)) assert.ok(empujable(id, Number(i), xy, { puede: { surf: true } }));
    for (const [i] of caen) assert.ok(huecos.some((h) => empujable(id, i, h, { movidas, puede: { surf: true }, hay: ocupadas('kanto', id) })), `${id}: la roca ${i} no llega a ningún hueco`);
  }
  for (const id of ['36.86', '36.87']) assert.ok(mapa(id).acertijo.pide.length === 2 && mapa(id).acertijo.calma.length > 20 && mapa(id).empujes, id);
  const ids = ['36.83', '36.84', '36.85', '36.86', '36.87'], w = mapa('36.83').warps.find((q) => q && !ids.includes(q.a));
  const llega = recorrerRegion(new Map(ids.map((id) => [id, mapa(id)])), ['36.83', w.x, w.y], () => false, { surf: true, fuerza: true });
  const fondo = mapa('36.87'), hasta = (x, y) => PASOS.some(([, dx, dy]) => llega.get('36.87')?.has((y + dy) * fondo.ancho + x + dx));
  assert.ok(hasta(9, 2), 'no se llega a donde duerme ARTICUNO');
});

test('con el servidor: Kanto', { skip: sin }, async (t) => {
  await viva.abrir();
  after(async () => { await viva.cerrarTodos?.(); await viva.s.cerrar?.(); });
  const { s, h } = viva, { juego } = s;
  h.puedeEntrar = () => true;
  h.puertaCerrada = () => null;
  if (h.eventos) h.eventos.enEscena = () => false;
  const a = await viva.conectar('Ana'), b = await viva.conectar('Beto', 'chico');
  const libre = (c) => { c.j.historiaEspera = null; c.j.cine = null; c.j.escena = null; c.cola.length = 0; };
  const ir = async (c, id, x, y, dir = 2) => { libre(c); assert.ok(juego.teletransportar(c.j, id, x, y, dir), `${id} ${x},${y}`); return c.hasta('viaje'); };
  const dice = async (c) => (await c.hasta('dialogo')).textos.join(' ');

  await t.test('CARMÍN: dos botones en botes de al lado; fallar el segundo revuelve todo, y la puerta se queda abierta', async () => {
    const c = juego.mapas.get('38.33').acertijo, revisar = async (n) => { const [x, y] = c.botes[n - 1]; await ir(a, '38.33', x, y + 1); const v = a.j.vista.est; Object.assign(v, a.guardado ?? {}); a.enviar({ t: 'buscar' }); const d = await dice(a); a.guardado = { ...a.j.vista.est }; return d; };
    const m = await ir(a, '38.33', 5, 18);
    assert.deepEqual(m.acertijo.parches, c.cerrada);
    a.guardado = { a: 7, b: 8, n: 0 };
    assert.match(await revisar(1), /sólo hay basura/);
    assert.match(await revisar(7), /Abierto primer/);
    assert.equal(a.guardado.n, 1);
    assert.match(await revisar(1), /reajustadas/);
    assert.equal(a.guardado.n, 0);
    for (let k = 0; k < 60; k++) {
      const { a: p, b: q } = juego.acertijos.llegar(a.j) && a.j.vista.est, [px, py, qx, qy] = [(p - 1) % 5, Math.floor((p - 1) / 5), (q - 1) % 5, Math.floor((q - 1) / 5)];
      assert.equal(Math.abs(px - qx) + Math.abs(py - qy), 1, `${p} ${q}`);
    }
    a.guardado = { a: 7, b: 12, n: 1 };
    assert.match(await revisar(12), /puerta mecánica/);
    assert.deepEqual((await ir(a, '38.33', 5, 18)).acertijo.parches, []);
    assert.deepEqual(a.j.cuenta.acertijosHechos, [c.hecho]);
    assert.deepEqual((await ir(b, '38.33', 5, 18)).acertijo.parches, c.cerrada, 'al otro no se le abrió');
  });

  await t.test('quien ya estaba del otro lado de una puerta cerrada no se queda encerrado', async () => {
    assert.deepEqual((await ir(b, '38.33', 5, 4)).acertijo.parches, []);
  });

  await t.test('CANELA: bien se abre; mal, te reta quien cuida la puerta', async () => {
    const c = juego.mapas.get('38.65').acertijo, [p, q] = c.puertas;
    fuerte(a.j);
    await ir(a, '38.65', p.en[0][0], p.en[0][1] + 1);
    a.enviar({ t: 'buscar' });
    assert.deepEqual((await a.hasta('dialogo')).opciones, ['SÍ', 'NO']);
    a.enviar({ t: 'historia_seguir', opcion: p.si ? 0 : 1 });
    assert.equal((await a.hasta('acertijo')).parches.length, c.puertas.slice(1).flatMap((o) => o.cerrada).length);
    assert.match(await dice(a), /Respuesta correcta/);
    await ir(a, '38.65', q.en[0][0], q.en[0][1] + 1);
    a.enviar({ t: 'buscar' });
    await a.hasta('dialogo');
    a.enviar({ t: 'historia_seguir', opcion: q.si ? 1 : 0 });
    assert.match(await dice(a), /¡Mal!/);
    a.enviar({ t: 'historia_seguir' });
    assert.ok(await a.hasta('combate'));
  });

  await t.test('FUERZA: se empuja de una en una, cae por el hueco y aparece abajo, solo para quien la empujó', async () => {
    const m = juego.mapas.get('36.83'), [i] = m.rocas.r[0], n = m.npcs[i];
    juego.mo.puede = () => ({ fuerza: true, surf: true });
    juego.mo.quien = () => ({ especie: 68 });
    const abajo = await ir(b, '36.84', 20, 8);
    assert.ok(abajo.acertijo.npcs.every((x) => x[4] === 1), 'abajo todavía no hay rocas');
    await ir(b, '36.83', n.x, n.y + 1);
    b.enviar({ t: 'empujar', dir: 2 });
    assert.equal((await b.hasta('roca')).i, undefined, 'sin usar FUERZA no se mueve');
    b.enviar({ t: 'hablar', i });
    assert.match(await dice(b), /FUERZA/);
    b.enviar({ t: 'empujar', dir: 2 });
    const r = await b.hasta('roca');
    assert.deepEqual([r.i, r.x, r.y], [i, n.x, n.y - 1]);
    assert.ok(juego.npcs.en(juego.mapaDe(b.j), n.x, n.y - 1, b.j) && !juego.npcs.en(juego.mapaDe(b.j), n.x, n.y, b.j));
    const [hx, hy] = [m.rocas.huecos[0] % m.ancho, Math.floor(m.rocas.huecos[0] / m.ancho)];
    b.j.vista.est.m = [i, hx + 1, hy];
    juego.acertijos.montar(b.j);
    Object.assign(b.j, { x: hx + 2, y: hy, dir: 3 });
    b.enviar({ t: 'empujar', dir: 3 });
    assert.equal((await b.hasta('roca')).cae, true);
    const luego = await ir(b, '36.84', 20, 8);
    assert.equal(luego.acertijo.npcs.filter((x) => x[4] === 1).length, 1, 'ya apareció una abajo');
    assert.ok((await ir(b, '36.83', n.x, n.y + 1)).acertijo.npcs.some((x) => x[0] === i && x[4] === 1), 'y arriba ya no está');
  });

  await t.test('CALLE VICTORIA: la roca en el botón abre la barrera para siempre', async () => {
    const m = juego.mapas.get('36.39'), [bo] = m.acertijo.botones, [x, y] = bo.en, [i] = m.rocas.r[0];
    const [dir, dx, dy] = PASOS.find(([, ax, ay]) => puedePisar(m, x - ax, y - ay, 0) && puedePisar(m, x - 2 * ax, y - 2 * ay, 0));
    const v = await ir(b, '36.39', x - 2 * dx, y - 2 * dy, dir);
    assert.deepEqual(v.acertijo.parches, bo.cerrada);
    Object.assign(b.j.vista.est, { f: 1, m: [i, x - dx, y - dy] });
    juego.acertijos.montar(b.j);
    b.enviar({ t: 'empujar', dir });
    assert.deepEqual((await b.hasta('acertijo')).parches, []);
    assert.deepEqual((await ir(b, '36.39', x - 2 * dx, y - 2 * dy, dir)).acertijo.parches, []);
  });

  await t.test('ISLAS ESPUMA: la corriente te lleva por la cascada al último piso, y con las dos rocas se calma', async () => {
    const m = juego.mapas.get('36.86'), k = 5 * m.ancho + 17;
    assert.ok(m.empujeMap.has(k));
    assert.deepEqual((await ir(b, '36.86', 17, 5)).acertijo.parches, []);
    Object.assign(b.j, { x: 26, y: 17, dir: 1, surf: true, elev: 1 });
    b.enviar({ t: 'paso', x: 26, y: 18, dir: 1 });
    const v = await b.hasta('viaje');
    assert.deepEqual([v.mapa, v.x, v.y, v.surf], ['36.87', 27, 18, true]);
    for (const n of m.acertijo.pide) juego.acertijos.fijar(b.j, n);
    assert.ok((await ir(b, '36.86', 17, 5)).acertijo.parches.length > 20);
    const calmo = juego.mapaDe(b.j);
    assert.deepEqual([...calmo.empujeMap.keys()].filter((q) => calmo.celdas[q] < 16), [], 'ya no arrastra: lo que queda corriendo está detrás de las rocas');
  });

  await t.test('las rocas regresan a su lugar si se lo pides', async () => {
    const m = juego.mapas.get('36.39'), [i] = m.rocas.r[1], n = m.npcs[i], [dir, dx, dy] = PASOS.find(([, ax, ay]) => puedePisar(m, n.x - ax, n.y - ay, 0) && puedePisar(m, n.x + ax, n.y + ay, 0) && !juego.npcs.en(m, n.x - ax, n.y - ay));
    await ir(b, '36.39', n.x - dx, n.y - dy, dir);
    b.enviar({ t: 'hablar', i });
    await dice(b);
    b.enviar({ t: 'empujar', dir });
    await b.hasta('roca');
    b.enviar({ t: 'paso', x: n.x, y: n.y, dir });
    await new Promise((ok) => setTimeout(ok, 40));
    b.enviar({ t: 'paso', x: n.x - dx, y: n.y - dy, dir: { 1: 2, 2: 1, 3: 4, 4: 3 }[dir] });
    await new Promise((ok) => setTimeout(ok, 40));
    Object.assign(b.j, { x: n.x, y: n.y, dir });
    b.enviar({ t: 'hablar', i });
    assert.match(await dice(b), /vuelvan/);
    Object.assign(b.j, { x: n.x - dx, y: n.y - dy });
    b.enviar({ t: 'historia_seguir', opcion: 0 });
    assert.ok(!((await b.hasta('acertijo')).npcs ?? []).some((q) => q[0] === i), 'está donde siempre');
  });
});

test('con el servidor: los paneles de las RUINAS ALFA', { skip: sin }, async () => {
  const j = regionViva('johto');
  await j.abrir();
  after(async () => { await j.cerrarTodos?.(); await j.s.cerrar?.(); });
  const c = await j.conectar('Cora'), { h } = j;
  h.puedeEntrar = () => true;
  h.puertaCerrada = () => null;
  if (h.eventos) h.eventos.enEscena = () => false;
  const hecho = h.hecho.bind(h);
  h.hecho = (q, p) => p === 'pokedex' || hecho(q, p);
  c.j.cine = null; c.j.historiaEspera = null;
  await j.hablarCon(c, 'panel-kabuto');
  const m = await c.hasta('paneles'), orden = m.orden.slice(), cambios = [];
  assert.equal(m.especie, 140);
  c.enviar({ t: 'panel', cambios: [] });
  await new Promise((ok) => setTimeout(ok, 60));
  assert.ok(!c.j.cine, 'sin armarla no sigue');
  await j.hablarCon(c, 'panel-kabuto');
  const m2 = await c.hasta('paneles');
  orden.splice(0, 16, ...m2.orden);
  for (let i = 0; i < 16; i++) { const k = orden.indexOf(i); if (k !== i) { [orden[i], orden[k]] = [orden[k], orden[i]]; cambios.push([i, k]); } }
  c.enviar({ t: 'panel', cambios });
  assert.equal((await c.hasta('cinematica')).id, 'j-panel-kabuto#0');
});

test('ningún entrenador de las regiones se queda fuera por estar donde está', { skip: sin }, async () => {
  const { cargarProyecto } = await import('../servidor/proyectos.mjs'), { indice, datos } = await import('./regionViva.mjs');
  for (const region of ['hoenn', 'kanto', 'johto']) {
    const mapas = Object.entries(indice.mapas).filter(([, m]) => m.region === region).map(([id]) => leerJson('datos', 'mapas', `${id}.json`));
    const { avisos } = cargarProyecto(leerJson('proyectos', `${region}.json`), { mapas, datos, sprites: indice.npcs });
    assert.deepEqual(avisos.filter((a) => /no se puede parar|sprite inválido|no existe/.test(a)), [], region);
  }
});
