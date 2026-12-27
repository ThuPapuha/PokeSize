// Las BASES SECRETAS: lo que sale de la ROM, dónde cabe cada decoración y todo jugado con el servidor
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionViva, datos, especie, pelear, fuerte, leerJson } from './regionViva.mjs';
import { validarEquipo } from '../servidor/combate/pokemon.mjs';
import { prepararMapa, puedePisar, celda } from '../publico/reglas.js';
import { componer, porQueNo, sinDecoracion, parchesDe, MAX_DECO } from '../publico/baseReglas.js';

const hoenn = regionViva('hoenn'), sin = hoenn.sin;
test.after(() => hoenn.s?.cerrar?.());
const B = sin ? null : leerJson('datos', 'bases.json'), mapa = (id) => prepararMapa(leerJson('datos', 'mapas', `${id}.json`));
const DE = sin ? null : (n) => B.deco.findIndex((d) => d?.n === n);

test('de la ROM: 75 lugares, 24 interiores y 120 decoraciones', { skip: sin }, () => {
  assert.equal(Object.keys(B.sitios).length, 75);
  assert.equal(B.interiores.length, 24);
  assert.equal(B.deco.length, 121);
  for (const d of B.deco.slice(1)) assert.ok(d.n && (d.p === 4 ? d.m.length === 3 : d.t.length === d.w * d.h && d.t.every((k) => B.piezas[k])), JSON.stringify(d));
  assert.deepEqual(Object.keys(B.tiendas['12.9']), ['3', '4']);
  for (const [s, [id, x, y]] of Object.entries(B.sitios)) {
    const m = mapa(id);
    assert.ok(m.acertijo.sitios.some(([a, b, n, p]) => a === x && b === y && n === Number(s) && p[0] === y * m.ancho + x), `${id} ${s}`);
    assert.ok(!puedePisar(m, x, y, 0), `el hueco ${s} es pared`);
    assert.ok((celda(m, x, y + 1) >> 4) === 0, `delante de ${s} (${id} ${x},${y + 1}) se puede estar`);
  }
  for (const [id, x, y] of B.interiores) {
    const m = mapa(id);
    assert.equal(m.acertijo.piezas, B.piezas.length, id);
    assert.deepEqual(m.acertijo.pc, [x, y - 1], id);
    assert.equal(m.acertijo.suelo.length, m.ancho * m.alto);
  }
  assert.deepEqual(leerJson('datos', 'hallazgos.json').mapas['0.26'].regalos[33].da, [[624, 1]], 'la MT de DAÑO SECRETO');
});

test('dónde cabe cada cosa', { skip: sin }, () => {
  const m = mapa('25.0'), no = (deco, ...q) => porQueNo(B, m, deco, ...q), { suelo } = m.acertijo;
  const donde = (n, deco = []) => { for (let y = 0; y < m.alto; y++) for (let x = 0; x < m.ancho; x++) if (!no(deco, n, x, y)) return [n, x, y]; return null; };
  const mesa = donde(DE('MESA PESADA')), chica = donde(DE('MESA PEQUEÑA')), poster = donde(DE('PÓSTER ROJO'));
  assert.ok(mesa && chica && poster);
  assert.equal(suelo[poster[2] * m.ancho + poster[1]], 'm', 'los PÓSTERES, en la pared');
  assert.match(no([], DE('MUÑECO PICHU'), mesa[1], mesa[2]), /encima de una mesa/);
  assert.equal(donde(DE('MUÑECO PICHU')), null, 'sin mesa no hay dónde');
  const pichu = donde(DE('MUÑECO PICHU'), [mesa]), grande = donde(DE('MUÑECO SNORLAX'), [mesa]);
  assert.ok(pichu && grande);
  assert.equal(grande[2], mesa[2] - 1);
  assert.equal(grande[1], mesa[1] + 1, 'el grande, en el centro');
  assert.match(no([mesa, pichu], DE('MUÑECO MARILL'), pichu[1], pichu[2]), /ya hay algo/);
  assert.match(no([mesa], DE('SILLA PEQUEÑA'), mesa[1], mesa[2]), /ya hay algo/);
  assert.deepEqual(sinDecoracion(B, m, [mesa, pichu, poster], 0), [poster], 'con la mesa se guarda lo que tiene encima');
  assert.match(no(Array(MAX_DECO).fill(chica), DE('SILLA PEQUEÑA'), 0, 0), /solo caben/);
  // la mesa estorba, el tapete se pisa y nada tapa la puerta ni el PC
  assert.ok(parchesDe(componer(B, m, [mesa])).every(([, , c]) => c >> 4));
  const tapete = donde(DE('TAPETE SURF'));
  assert.ok(parchesDe(componer(B, m, [tapete])).every(([, , c]) => !(c >> 4)));
  const [px, py] = m.acertijo.pc, puerta = m.warps.find(Boolean);
  for (const [x, y] of [[px, py + 1], [puerta.x, puerta.y], [puerta.x, puerta.y - 1]]) assert.notEqual(no([], DE('MESA PEQUEÑA'), x, y), '', `${x},${y}`);
  // la TABLA, en un interior con agujeros
  const h = mapa(B.interiores.map(([id]) => id).find((id) => mapa(id).acertijo.suelo.includes('h')));
  let cabe = 0;
  const enHueco = (a, b) => h.acertijo.suelo[b * h.ancho + a] === 'h';
  for (let y = 0; y < h.alto; y++) for (let x = 0; x < h.ancho; x++) if (!porQueNo(B, h, [], DE('TABLA'), x, y) && (enHueco(x, y) || enHueco(x, y - 1))) cabe++;
  assert.ok(cabe > 0);
});

async function habla(c, ...opciones) {
  const dichos = [];
  for (;;) {
    const d = await c.hasta('dialogo');
    dichos.push(...d.textos);
    if (!d.seguir) return dichos;
    c.enviar({ t: 'historia_seguir', ...(d.opciones ? { opcion: opciones.shift() } : {}) });
    if (!opciones.length && d.opciones) return dichos;
  }
}
const libre = (v, c) => { c.j.cine = null; c.j.escena = null; v.h.visible = () => true; v.h.eventos.rescate = () => false; v.h.eventos.enEscena = () => false; v.h.puedeEntrar = () => true; };
const ID = datos?.idMov('Secret Power');
function conDano(j, nombre = 'Zigzagoon', nivel = 20) {
  const sp = especie(nombre), r = validarEquipo(datos, [{ especie: sp, nivel, movimientos: [ID], habilidad: 0, objeto: 0, tera: 0, naturaleza: 0, ivs: Array(6).fill(1), evs: Array(6).fill(0) }]);
  assert.ok(!r.error, r.error);
  j.equipo = r.equipo;
}

test('abrirla, decorarla, visitarla, pelear con su dueño, mudarse y dejarla', { skip: sin }, async () => {
  const v = hoenn; if (!v.s) await v.abrir();
  const { s } = v, bases = s.juego.bases, S1 = 41, [ruta, x, y] = B.sitios[S1], c = await v.conectar('Duena'), { j } = c;
  libre(v, c);
  const mirar = async (q) => { await v.pararse(q, ruta, x, y + 1, 2); q.enviar({ t: 'buscar' }); };
  // sin quien sepa DAÑO SECRETO no pasa nada
  j.equipo = []; v.h.darPokemon(j, 'Milotic', 50);
  await mirar(c);
  assert.match((await habla(c)).join(' '), /muesca.*DAÑO SECRETO/);
  conDano(j);
  await mirar(c);
  await habla(c, 0);
  const abre = await c.hasta('acertijo');
  assert.equal(abre.parches.length, 1, 'se ve abierta');
  await habla(c); // (y ya adentro, la bienvenida)
  assert.ok(bases.es(j.mapa));
  assert.equal(j.mapa, B.interiores[Math.floor(S1 / 10)][0]);
  assert.equal(j.base, j.cuenta);
  assert.deepEqual(j.cuenta.base, { s: S1, deco: [] });
  // el PC: se compra y se pone
  const [px, py] = s.juego.mapaDe(j).acertijo.pc;
  Object.assign(j, { x: px, y: py + 1, dir: 2 });
  j.dinero = 20000;
  c.cola.length = 0;
  c.enviar({ t: 'buscar' });
  let m = await c.hasta('base');
  assert.ok(m.abre && m.modo === 'base' && m.venta.length > 100);
  const mesa = DE('MESA PESADA'), pichu = DE('MUÑECO PICHU'), globo = DE('GLOBO ROJO'), nota = DE('TAPETE NOTA MI');
  for (const n of [mesa, pichu, globo, nota]) { c.enviar({ t: 'base', accion: 'comprar', n, cuantas: 1 }); m = await c.hasta('base'); assert.match(m.nota, /Compraste/); }
  assert.equal(j.dinero, 20000 - 6000 - 3000 - 500 - 500);
  c.enviar({ t: 'base', accion: 'comprar', n: DE('MUÑECO SNORLAX'), cuantas: 20 });
  assert.match((await c.hasta('base')).nota, /No te alcanza/);
  const base = s.juego.mapas.get(j.mapa), hueco = (n) => { for (let b = 0; b < base.alto; b++) for (let a = base.ancho - 1; a >= 0; a--) if ((a !== j.x || b !== j.y) && !porQueNo(B, base, j.cuenta.base.deco, n, a, b)) return { n, x: a, y: b }; return null; };
  for (const n of [mesa, pichu, globo, nota]) {
    const q = hueco(n);
    c.enviar({ t: 'base', accion: 'poner', ...q });
    const a = await c.hasta('acertijo');
    if (n === pichu) assert.deepEqual(a.munecos, [[q.x, q.y, pichu]]);
    m = await c.hasta('base');
    assert.ok(!m.nota, m.nota);
  }
  assert.equal(m.deco.length, 4);
  assert.deepEqual(m.cosas, {});
  c.enviar({ t: 'base', accion: 'poner', ...{ n: mesa, x: 5, y: 5 } });
  assert.match((await c.hasta('base')).nota, /no te queda/);
  // el globo se revienta y el tapete suena
  const [, gx, gy] = j.cuenta.base.deco[2], [, nx, ny] = j.cuenta.base.deco[3], antes = (await (async () => { Object.assign(j, { x: gx, y: gy }); s.juego.acertijos.alPisar(j); return c.hasta('acertijo'); })());
  assert.equal(antes.suena, 'globoRojo');
  assert.ok(!antes.parches.some(([k]) => k === gy * base.ancho + gx));
  Object.assign(j, { x: nx, y: ny });
  s.juego.acertijos.alPisar(j);
  assert.equal((await c.hasta('acertijo')).suena, 'nota2');

  // una visita: la ve abierta, entra y solo ve a quien está en esa misma base
  const w = await v.conectar('Visita'), { j: k } = w;
  libre(v, w);
  k.equipo = []; fuerte(k);
  await mirar(w);
  assert.match((await habla(w, 0)).join(' '), /BASE SECRETA de Duena/);
  const llega = await w.hasta('viaje');
  assert.deepEqual(llega.jugadores.map((o) => o.nombre), ['Duena']);
  assert.equal(llega.acertijo.munecos.length, 1);
  assert.equal(llega.acertijo.dueno.nombre, 'Duena');
  assert.equal(llega.acertijo.npcs[0][4], 1, 'está ella: no sale su doble');
  assert.equal((await c.hasta('llega')).jugador.nombre, 'Visita');
  // no puede tocar nada
  w.enviar({ t: 'base', accion: 'guardar', lugar: 0 });
  assert.equal((await w.hasta('base')).modo, undefined);
  assert.equal(j.cuenta.base.deco.length, 4);
  // la dueña sale por su puerta y aparece delante de la entrada
  const sale = async (q) => { const p = s.juego.mapas.get(q.j.mapa).warps.find(Boolean); Object.assign(q.j, { x: p.x, y: p.y, dir: 1, elev: 0 }); q.cola.length = 0; q.enviar({ t: 'pasar', dir: 1 }); return q.hasta('viaje'); };
  const f = await sale(c);
  assert.deepEqual([f.mapa, f.x, f.y], [ruta, x, y + 1]);
  assert.equal(f.acertijo.parches.length, 1);
  assert.equal(j.base, null);
  // y ahora sí está su doble: pelea una vez al día
  await w.hasta('se_va');
  s.juego.acertijos.refrescar(k);
  assert.equal((await w.hasta('acertijo')).npcs[0].length, 4);
  const o = s.juego.npcs.de(s.juego.mapaDe(k))[0];
  Object.assign(k, { x: o.x, y: o.y + 1, dir: 2, elev: 0 });
  w.enviar({ t: 'hablar', i: 0 });
  assert.match((await habla(w, 0)).join(' '), /pelear contra mis POKéMON/);
  const pelea = await w.hasta('combate');
  assert.equal(pelea.npc.personaje, 'chica');
  assert.equal((await pelear(w, pelea)).ganador, 0);
  assert.match((await habla(w)).join(' '), /revancha/);
  w.enviar({ t: 'hablar', i: 0 });
  assert.match((await habla(w)).join(' '), /Vuelve mañana/);
  // si se desconecta adentro, vuelve afuera
  await v.cerrar(w);
  assert.deepEqual(k.cuenta.proyectos.hoenn.lugar, { mapa: ruta, x, y: y + 1, dir: 1 });
  const w2 = await v.conectar('Visita');
  libre(v, w2);

  // el mismo interior, otra base: no se ven
  const S2 = Number(Object.keys(B.sitios).find((n) => Math.floor(n / 10) === Math.floor(S1 / 10) && Number(n) !== S1)), [r2, x2, y2] = B.sitios[S2];
  conDano(w2.j);
  await v.pararse(w2, r2, x2, y2 + 1, 2);
  w2.enviar({ t: 'buscar' });
  await habla(w2, 0);
  await habla(w2);
  await mirar(c);
  const mia = await c.hasta('viaje');
  assert.equal(w2.j.mapa, j.mapa);
  assert.deepEqual(mia.jugadores, []);
  w2.cola.length = 0;
  c.enviar({ t: 'paso', x: j.x, y: j.y - 1, dir: 2 });
  await new Promise((ok) => setTimeout(ok, 80));
  assert.ok(!w2.cola.some((q) => ['llega', 'paso'].includes(q.t)), 'ni se entera');

  // un lugar con dueño no se le quita; al dejarla, queda libre y conserva sus decoraciones
  c.enviar({ t: 'base', accion: 'irse' });
  assert.match((await habla(c)).join(' '), /Guardaste todo/);
  assert.equal(j.mapa, ruta);
  assert.equal(j.cuenta.base, undefined);
  assert.equal(j.cuenta.decoraciones[mesa], 1);
  assert.equal(bases.dueno(S1), null);
  assert.equal(bases.dueno(S2), w2.j.cuenta);
  // y mudarse: el de la visita se queda con el primero y el suyo se libera
  await v.pararse(w2, ruta, x, y + 1, 2);
  w2.enviar({ t: 'buscar' });
  assert.match((await habla(w2, 0)).join(' '), /Solo se puede tener una/);
  await habla(w2);
  assert.equal(bases.dueno(S1), w2.j.cuenta);
  assert.equal(bases.dueno(S2), null);
});

test('la tienda de CIUDAD ARBORADA, y lo guardado que ya no vale', { skip: sin }, async () => {
  const v = hoenn; if (!v.s) await v.abrir();
  const { s } = v, bases = s.juego.bases, c = await v.conectar('Clienta'), { j } = c;
  libre(v, c);
  await v.hablarCon(c, { mapa: '12.9', npc: 3 });
  const m = await c.hasta('base');
  assert.deepEqual(m.venta, B.tiendas['12.9'][3]);
  assert.equal(m.modo, 'tienda');
  j.dinero = 5000;
  c.enviar({ t: 'base', accion: 'comprar', n: DE('MUÑECO PICHU'), cuantas: 1 }); // aquí no la venden
  c.enviar({ t: 'base', accion: 'comprar', n: 1, cuantas: 1 });
  assert.match((await c.hasta('base')).nota, /Te espera en el PC/);
  assert.deepEqual(j.cuenta.decoraciones, { 1: 1 });
  const cuenta = { nombre: 'X', decoraciones: { 1: 1, 999: 3 }, base: { s: 62, deco: [[1, 0, 0], [1, 5, 5], 'x', [1, 5, 6]] } };
  bases.revisar(cuenta);
  assert.deepEqual(cuenta.decoraciones, { 1: 1 });
  assert.ok(cuenta.base.deco.length <= 1);
  const otra = { nombre: 'Y', base: { s: 62, deco: [] } };
  bases.revisar(otra);
  assert.equal(otra.base, undefined, 'ese lugar ya tiene dueño');
  assert.equal(bases.dueno(62), null, 'la cuenta X ya no existe');
  // a quien la ROM le dio otro objeto, su MT
  j.hallazgos.add('r:0.26#33');
  await v.hablarCon(c, { mapa: '0.26', npc: 33 });
  assert.match((await habla(c)).join(' '), /me equivoqué.*Daño Secreto/i);
  assert.ok(j.mochila.has(624));
});
