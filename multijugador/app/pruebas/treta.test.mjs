// La CASA TRETA de la RUTA 110: que las ocho habitaciones se puedan resolver (caminando con las reglas de verdad) y la partida
// entera con el servidor: encontrar al MAESTRO, el pergamino, la puerta, el premio y el siguiente desafío. Necesita datos/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionViva, datos, leerJson, fuerte } from './regionViva.mjs';
import { limpiarTreta } from '../servidor/treta.mjs';
import { DIRECCIONES, prepararMapa, conParches, pasoPosible, puedePisar, warpEn, celda, empujon, giroAlEntrar } from '../publico/reglas.js';

const hoenn = regionViva('hoenn'), { sin } = hoenn;
test.after(() => hoenn.s?.cerrar?.());
const PASOS = Object.entries(DIRECCIONES).map(([d, [dx, dy]]) => [Number(d), dx, dy]);
const mapa = (id) => prepararMapa(leerJson('datos', 'mapas', `${id}.json`));
const gente = sin ? [] : leerJson('proyectos', 'hoenn.json').entrenadores;

// ¿Desde la entrada se llega al pergamino y luego a la puerta? e: lo que lleva hecho; ver(e) -> { parches, giros, movidos };
// pisa(e, q) -> e nuevo. Los árboles y las rocas de GOLPE ROCA se quitan; las de FUERZA van en su prueba
function resuelve(id, { e = {}, ver = () => ({}), pisa = (v) => v } = {}, limite = 400000) {
  const base = mapa(id), c = base.acertijo, [px, py] = c.mira[0], [rx, ry] = c.rollo, todos = [...gente.filter((t) => t.mapa === id), ...base.npcs.filter((n) => n && !n.mo && !gente.some((t) => t.mapa === id && t.eventoRom === n.i))];
  const memo = new Map(), como = (v) => {
    const k = JSON.stringify(v);
    if (!memo.has(k)) { const { parches = [], giros, movidos } = ver(v); memo.set(k, { m: conParches(base, parches, giros), ocupadas: new Set(todos.map((n) => (movidos?.(n) ?? [n.x, n.y]).join())) }); }
    return memo.get(k);
  };
  const inicio = { x: 0, y: 21, elev: celda(base, 0, 21) & 15, e, r: 0 }, clave = (q) => `${q.x},${q.y},${q.elev},${q.r},${JSON.stringify(q.e)}`;
  const visto = new Set([clave(inicio)]), cola = [inicio];
  for (let i = 0; i < cola.length && i < limite; i++) {
    const q = cola[i], { m, ocupadas } = como(q.e);
    if (q.r && q.x === px && q.y === py + 1) return { q, vistas: i, sinPisar: cola.slice(0, i).some((o) => o.r && o.e === e) };
    for (const [dir, dx, dy] of PASOS) {
      let p = pasoPosible(m, q.x, q.y, q.x + dx, q.y + dy, dir, { elev: q.elev });
      if (!p || ocupadas.has(`${p.x},${p.y}`)) continue;
      const g = giroAlEntrar(m, p.x, p.y, dir);
      if (g?.choca) continue;
      let v = g ? { o: q.e.o.map((n, k) => (k === g.i ? g.orientacion : n)) } : q.e, d = dir;
      for (let k = 0; k < 40; k++) { // el hielo
        const z = empujon(m, { ...p, dir: d }, {}, (x, y) => ocupadas.has(`${x},${y}`));
        if (!z) break;
        d = z.dir;
        p = pasoPosible(m, p.x, p.y, p.x + DIRECCIONES[d][0], p.y + DIRECCIONES[d][1], d, { elev: p.elev });
      }
      v = pisa(v, p);
      const w = warpEn(m, p.x, p.y, p.elev, (o) => o.tipo === 'pisar');
      if (w >= 0 && base.warps[w].a === id) { const a = base.warps[base.warps[w].w]; p = { x: a.x, y: a.y, elev: celda(base, a.x, a.y) & 15 || p.elev }; }
      const n = { x: p.x, y: p.y, elev: p.elev, e: v, r: q.r || (Math.abs(p.x - rx) + Math.abs(p.y - ry) <= 1 ? 1 : 0) }, k = clave(n);
      if (!visto.has(k)) { visto.add(k); cola.push(n); }
    }
  }
  return null;
}

test('las habitaciones se pueden resolver: pergamino y puerta', { skip: sin }, async (t) => {
  for (const id of ['29.3', '29.7', '29.10']) await t.test(id, () => assert.ok(resuelve(id)));
  await t.test('29.4: los interruptores abren las suyas', () => {
    const { botones } = mapa('29.4').acertijo.dentro;
    assert.equal(botones.length, 4);
    const r = resuelve('29.4', { e: { b: [0, 0, 0, 0] }, ver: (e) => ({ parches: botones.flatMap((b, i) => (e.b[i] ? b.parches : [])) }),
      pisa: (e, q) => { const i = botones.findIndex((b) => b.en[0] === q.x && b.en[1] === q.y); return i < 0 || e.b[i] ? e : { b: e.b.map((v, k) => (k === i ? 1 : v)) }; } });
    assert.ok(r && r.q.e.b.some(Boolean));
  });
  await t.test('29.5: las puertas correderas', () => {
    const { botones, estados } = mapa('29.5').acertijo.dentro;
    const r = resuelve('29.5', { e: { n: 0, alt: 0 }, ver: (e) => ({ parches: estados[`${e.n}-${e.alt}`] }), pisa: (e, q) => { const i = botones.findIndex(([x, y]) => x === q.x && y === q.y); return i < 0 || e.n === i + 1 ? e : { n: i + 1, alt: e.alt ^ 1 }; } });
    assert.ok(r && r.q.e.n > 0);
  });
  await t.test('29.8: las puertas giratorias', () => assert.ok(resuelve('29.8', { e: { o: mapa('29.8').giros.puertas.map((p) => p[3]) }, ver: (e) => ({ giros: e.o }) })));
  await t.test('29.9: las flechas mueven a los ENTRENADORES', () => {
    const base = mapa('29.9'), c = base.acertijo.dentro, flechas = new Map(c.flechas.map(([k, color, dir]) => [k, [color, dir]]));
    assert.deepEqual([c.botones.length, c.flechas.length], [4, 20]);
    const movidos = (v) => (n) => { let { x, y } = n; const f = flechas.get(y * base.ancho + x); for (let i = 0; f && i < v[f[0]]; i++) { const [dx, dy] = DIRECCIONES[flechas.get(y * base.ancho + x)[1]]; x += dx; y += dy; } return [x, y]; };
    const r = resuelve('29.9', { e: { v: [0, 0, 0, 0] }, ver: (e) => ({ movidos: movidos(e.v) }), pisa: (e, q) => { const b = c.botones.find(([x, y]) => x === q.x && y === q.y); return b ? { v: e.v.map((n, k) => (k === b[2] ? (n + 1) % 4 : n)) } : e; } });
    assert.ok(r);
  });
});

test('29.6: con FUERZA se llega al pergamino y a la puerta', { skip: sin }, () => {
  const base = mapa('29.6'), c = base.acertijo, [rx, ry] = c.rollo, [px, py] = c.mira[0], fijos = new Set(gente.filter((t) => t.mapa === '29.6').map((t) => `${t.x},${t.y}`));
  // hasta dónde se camina con las rocas como están
  const zona = (desde, rocas) => {
    const visto = new Map([[`${desde.x},${desde.y}`, desde]]), cola = [desde];
    for (let i = 0; i < cola.length; i++) for (const [dir, dx, dy] of PASOS) {
      const q = cola[i], p = pasoPosible(base, q.x, q.y, q.x + dx, q.y + dy, dir, { elev: q.elev }), k = p && `${p.x},${p.y}`;
      if (p && !visto.has(k) && !fijos.has(k) && !rocas.has(k)) { visto.set(k, p); cola.push(p); }
    }
    return visto;
  };
  const rocas = new Set(base.rocas.r.map(([i]) => `${base.npcs[i].x},${base.npcs[i].y}`));
  assert.equal(rocas.size, 10);
  let yo = { x: 0, y: 21, elev: celda(base, 0, 21) & 15 };
  const empuja = (x, y, dir, veces) => {
    const [dx, dy] = DIRECCIONES[dir];
    for (let k = 0; k < veces; k++, x += dx, y += dy) {
      yo = zona(yo, rocas).get(`${x - dx},${y - dy}`);
      const [nx, ny] = [x + dx, y + dy];
      assert.ok(yo && rocas.has(`${x},${y}`), `no se llega a la roca de ${x},${y}`);
      assert.ok(puedePisar(base, nx, ny, 3) && !rocas.has(`${nx},${ny}`) && !fijos.has(`${nx},${ny}`), `la de ${x},${y} no se mueve`);
      rocas.delete(`${x},${y}`); rocas.add(`${nx},${ny}`);
      yo = pasoPosible(base, yo.x, yo.y, x, y, dir, { elev: yo.elev });
    }
  };
  const llega = (x, y) => zona(yo, rocas).has(`${x},${y}`);
  assert.ok(!llega(13, 14) && !llega(px, py + 1));
  empuja(4, 6, 2, 2); // a la izquierda, para pasar al centro
  empuja(10, 15, 1, 1); // y por ahí, abajo: el pergamino
  assert.ok([[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => llega(rx + dx, ry + dy)), 'no se llega al pergamino');
  yo = zona(yo, rocas).get('13,14');
  empuja(9, 3, 1, 5); // de vuelta por los saltos, al otro lado
  empuja(12, 5, 2, 1); empuja(12, 4, 4, 1); empuja(13, 3, 4, 1);
  assert.ok(llega(px, py + 1), 'no se llega a la puerta');
});

test('de la ROM: escondites, textos, preguntas y premios', { skip: sin }, () => {
  const a = mapa('29.0').acertijo, f = mapa('29.1').acertijo, m = mapa('29.7').acertijo.dentro;
  assert.deepEqual([a.escondites.length, a.textos.hallado.length, f.premios.length, m.mecas.length], [8, 8, 8, 5]);
  assert.deepEqual(f.premios.map(([o]) => datos.nombreObj(o)), ['Caramelo Raro', 'Turno Ball', 'Piedra Dura', 'Bola de Humo', 'Disco Extraño', 'Imán', 'IV Máximos', 'Huevo Suerte']);
  for (const k of m.mecas) { assert.equal(k.preguntas.length, 3); assert.ok(k.ve.length); for (const p of k.preguntas) assert.ok(p.opciones[p.si] && p.opciones.length === 3 && /ACERTIJO/.test(p.texto)); }
  const textos = JSON.stringify([a, f, m, ...[3, 4, 5, 6, 7, 8, 9, 10].map((n) => mapa(`29.${n}`).acertijo.textos)]);
  assert.doesNotMatch(textos, /\?\?\?|TIENDA (ROJA|AZUL)|undefined/);
  assert.deepEqual(limpiarTreta({ n: 99, v: 1, c: 2, p: -1, d: 'x' }), { n: 0, v: 1, c: 2, p: 0, d: 0, r: 0 });
});

test('la partida: encontrarlo, el código, el premio y el siguiente', { skip: sin }, async () => {
  const v = hoenn; await v.abrir();
  const c = await v.conectar('Tretas'), { j } = c, { h, s } = v, { acertijos } = s.juego;
  h.eventos.rescate = () => false; h.puedeEntrar = () => true;
  fuerte(j);
  const maestro = (id) => s.juego.npcs.de(s.juego.mapaDe(j)).findIndex((o) => o?.n?.i === 1 && !o.n.ruta), seVe = () => !s.juego.npcs.de(s.juego.mapaDe(j))[maestro()].quitado;
  const ir = async (id, x, y, dir) => { s.juego.teletransportar(j, id, x, y, dir); await c.hasta('viaje'); Object.assign(j, { x, y, dir }); };
  const sigue = async (opcion) => { acertijos.seguir(j, j.historiaEspera, { opcion }); };
  await ir('29.0', 6, 4, 2);
  assert.equal(seVe(), false);
  // la cortina todavía no se abre, y en otro escondite no está
  assert.equal(acertijos.buscar(j), true); // (6, 3): debajo de la mesa
  assert.match((await c.hasta('dialogo')).textos.join(' '), /debajo de la mesa[^]*MAESTRO TRETA[^]*desafío/);
  assert.equal(seVe(), true);
  await sigue();
  assert.equal(seVe(), false);
  assert.deepEqual([j.cuenta.treta.n, j.cuenta.treta.v], [0, 1]);
  // por la cortina
  Object.assign(j, { x: 5, y: 2, dir: 2 });
  acertijos.buscar(j);
  assert.deepEqual((await c.hasta('dialogo')).opciones, ['SÍ', 'NO']);
  await sigue(0);
  assert.equal((await c.hasta('viaje')).mapa, '29.3');
  // la puerta pide el código; con el pergamino se abre
  Object.assign(j, { x: 13, y: 2, dir: 2 });
  acertijos.buscar(j);
  assert.match((await c.hasta('dialogo')).textos[0], /Escribe el código/);
  const puerta = () => celda(s.juego.mapaDe(j), 13, 1) >> 4;
  assert.notEqual(puerta(), 0);
  Object.assign(j, { x: 3, y: 17, dir: 2 });
  acertijos.buscar(j);
  assert.match((await c.hasta('dialogo')).textos.join(' '), /^Tretas encontró un pergamino[^]*Tretas memorizó/);
  Object.assign(j, { x: 13, y: 2, dir: 2 });
  acertijos.buscar(j);
  assert.match((await c.hasta('dialogo')).textos[0], /Tretas escribió[^]*fabuloso/);
  assert.equal(puerta(), 0);
  // al fondo, el MAESTRO y su premio
  await ir('29.1', 5, 5, 3);
  assert.equal(seVe(), true);
  assert.equal(acertijos.hablar(j, maestro()), true);
  assert.match((await c.hasta('dialogo')).textos.join(' '), /plantar esos árboles[^]*Tretas obtuvo[^]*CARAMELO RARO[^]*Vuelve pronto/i);
  assert.equal(j.mochila.get(datos.idObj('Rare Candy')), 1);
  await sigue();
  assert.equal(seVe(), false);
  assert.equal(j.cuenta.treta.n, 1);
  // al salir no está; al volver a entrar, está ideando otro hasta que tengas 3 medallas
  await ir('29.0', 5, 3, 2);
  assert.equal(seVe(), false);
  await ir('0.25', 11, 67, 1); await ir('29.0', 5, 3, 2);
  assert.equal(seVe(), true);
  acertijos.hablar(j, maestro());
  assert.match((await c.hasta('dialogo')).textos.at(-1), /3 MEDALLAS/);
  const { medallas } = s.juego.entrenadores;
  s.juego.entrenadores.medallas = () => ['1', '2', '3', '4', '5', '6', '7', '8'];
  await ir('0.25', 11, 67, 1); await ir('29.0', 10, 5, 4);
  assert.equal(seVe(), false);
  acertijos.buscar(j);
  assert.match((await c.hasta('dialogo')).textos[0], /tras esta maceta/);
  await sigue();
  // el quinto: un MECAÑECO pregunta; si fallas, a la entrada
  Object.assign(j.treta, { n: 4, v: 1, c: 0 });
  await ir('29.7', 5, 18, 2);
  const meca = s.juego.mapas.get('29.7').acertijo.dentro.mecas[0];
  j.y = 17;
  assert.equal(acertijos.alPisar(j), true);
  let d = await c.hasta('dialogo');
  let p = meca.preguntas.find((q) => q.texto === d.textos[1]);
  await sigue((p.si + 1) % 3);
  assert.match((await c.hasta('dialogo')).textos[0], /BZZZ/);
  await sigue();
  const fuera = await c.hasta('viaje');
  assert.deepEqual([fuera.mapa, j.x, j.y], ['29.7', 0, 21]);
  Object.assign(j, { x: 5, y: 17 });
  acertijos.alPisar(j);
  d = await c.hasta('dialogo'); p = meca.preguntas.find((q) => q.texto === d.textos[1]);
  await sigue(p.si);
  assert.match((await c.hasta('dialogo')).textos[0], /ENHORABUENA/);
  assert.equal(acertijos.alPisar(j), false);
  // sin sitio en la mochila, el premio te espera en la entrada
  Object.assign(j.treta, { n: 6, v: 1, c: 2 });
  const { cabe } = s.juego.mochila;
  s.juego.mochila.cabe = () => false;
  await ir('29.1', 5, 5, 3);
  acertijos.hablar(j, maestro());
  assert.match((await c.hasta('dialogo')).textos.join(' '), /te lo guardaré/);
  await sigue();
  assert.deepEqual([j.treta.n, j.treta.p], [7, 7]);
  s.juego.mochila.cabe = cabe;
  await ir('29.0', 5, 3, 2); await ir('0.25', 11, 67, 1); await ir('29.0', 5, 3, 2);
  acertijos.hablar(j, maestro());
  assert.match((await c.hasta('dialogo')).textos.join(' '), /recoger[^]*IV MÁXIMOS/i);
  assert.equal(j.treta.p, 0);
  await sigue();
  acertijos.hablar(j, maestro());
  assert.match((await c.hasta('dialogo')).textos.at(-1), /CAMPEÓN/);
  // con los ocho, eliges cuál repetir
  Object.assign(j.treta, { n: 8, v: 0, c: 0 });
  await ir('0.25', 11, 67, 1); await ir('29.0', 5, 2, 2);
  acertijos.buscar(j);
  assert.equal((await c.hasta('dialogo')).opciones.length, 9);
  await sigue(5);
  assert.equal((await c.hasta('viaje')).mapa, '29.8');
  assert.notEqual(puerta(), 0);
  s.juego.entrenadores.medallas = medallas;
  await v.cerrar(c);
});
