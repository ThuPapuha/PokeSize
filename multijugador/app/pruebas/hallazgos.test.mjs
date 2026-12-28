// Lo que se encuentra por los mapas de Hoenn, por el protocolo del navegador: Poké Balls del suelo, objetos escondidos,
// regalos de la gente, árboles de bayas y la caña.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { Cuentas } from '../servidor/cuentas.mjs';
import { crearServidor, leerHallazgos, PROTOCOLO } from '../servidor/servidor.mjs';
import { ubicaciones } from '../servidor/excavar.mjs';
import { cosecha, CANAS } from '../servidor/hallazgos.mjs';
import { cargarHistoriaRegion, ponerActores } from '../servidor/historias.mjs';
import { cargarProyecto } from '../servidor/proyectos.mjs';
import { DIRECCIONES, OPUESTA, puedePisar, esAgua, casillaDeEnfrente } from '../publico/reglas.js';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), DATOS = path.join(APP, 'datos');
const leerJson = (...p) => JSON.parse(fs.readFileSync(path.join(APP, ...p), 'utf8'));
const hay = ['indice.json', 'hallazgos.json', 'combate'].every((f) => fs.existsSync(path.join(DATOS, f)));
const indice = hay ? leerJson('datos', 'indice.json') : null, datos = hay ? cargarDatos(path.join(DATOS, 'combate')) : null;
const sin = hay && indice.regiones?.hoenn && datos ? false : 'faltan datos/ (con los hallazgos)';
const HORA = 3600e3;
let s, puerto, cuentas, h;
const abiertos = new Set(), pases = {};

before(async () => {
  if (sin) return;
  cuentas = new Cuentas({ scryptOpciones: { N: 1024, r: 8, p: 1 } });
  const crudos = Object.entries(indice.mapas).filter(([, m]) => m.region === 'hoenn').map(([id]) => leerJson('datos', 'mapas', `${id}.json`));
  const r = cargarProyecto(leerJson('proyectos', 'hoenn.json'), { mapas: crudos, datos, sprites: indice.npcs ?? [] });
  const hist = cargarHistoriaRegion(leerJson('historia', 'hoenn.json'), { proyecto: 'hoenn', dirDatos: DATOS, datos });
  hist.region.cinematicas = null;
  ponerActores(crudos, hist);
  s = crearServidor({
    puerto: 0, host: '127.0.0.1', mapa: crudos.find((m) => m.id === indice.regiones.hoenn.inicio), mapas: crudos, max: 8, personajes: ['chica'], cuentas, combate: datos,
    log: () => {}, opcionesPelea: { encuentro: 0 }, hallazgos: leerHallazgos(DATOS),
    proyectos: [{ id: 'hoenn', nombre: 'Hoenn', mapasJson: r.mapasJson, resumen: r.proyecto, region: 'hoenn', nombreRegion: 'Hoenn', inicio: indice.regiones.hoenn.inicio, historia: hist }],
  });
  puerto = await s.escuchar();
  h = s.juego.hallazgos;
  for (const m of s.juego.mapas.values()) for (const o of s.juego.npcs.de(m)) if (o) o.pausa = performance.now() + 600000;
});
after(() => s?.cerrar());
afterEach(async () => { for (const c of [...abiertos]) await cerrar(c); });
async function cerrar(c) { c.ws.close(); await c.cerrado; await new Promise((ok) => setTimeout(ok, 50)); }

async function conectar(nombre) {
  cuentas.porIp.clear(); // (todas las pruebas entran desde aquí)
  pases[nombre] ??= (await cuentas.crear(nombre, 'secreto1', { base: 'chica', colores: {} }, `10.3.${Object.keys(pases).length}.1`)).token;
  const ws = new WebSocket(`ws://127.0.0.1:${puerto}/ws`), cola = [], esperas = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data), w = esperas.shift(); if (w) w(m); else cola.push(m); };
  const cerrado = new Promise((ok) => ws.addEventListener('close', ok));
  await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
  const c = { ws, cerrado, cola, enviar: (m) => ws.send(JSON.stringify(m)),
    async hasta(t, ms = 3000) {
      const fin = Date.now() + ms, vistos = [];
      for (;;) {
        const m = cola.length ? cola.shift() : await new Promise((ok) => { const f = (x) => { clearTimeout(r); ok(x); }, r = setTimeout(() => { esperas.splice(esperas.indexOf(f), 1); ok(null); }, Math.max(1, fin - Date.now())); esperas.push(f); });
        if (!m) throw new Error(`no llegó "${t}" (llegó: ${vistos.join(', ')})`);
        if (m.t === t) return m;
        vistos.push(m.t);
      }
    } };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  c.enviar({ t: 'hola', v: PROTOCOLO, modo: 'pase', pase: pases[nombre] });
  c.yo = await c.hasta('bienvenida');
  c.j = s.juego.jugadores.get(c.yo.id);
  for (const k of ['mensajes', 'acciones', 'viajes', 'pasos']) if (c.j[k]) c.j[k].tomar = () => true;
  c.cola.length = 0;
  return c;
}

// Se para al lado de (x, y) mirándolo
async function frente(c, mapa, x, y) {
  const m = s.juego.mapas.get(mapa), ls = [1, 2, 3, 4].map((d) => [OPUESTA[d], x + DIRECCIONES[d][0], y + DIRECCIONES[d][1]]);
  const [dir, px, py] = ls.find(([, a, b]) => puedePisar(m, a, b, 0) && !esAgua(m, a, b) && !s.juego.npcs.en(m, a, b, c.j)) ?? [];
  if (!dir) throw new Error(`no hay por dónde llegar a ${mapa} ${x},${y}`);
  s.juego.historias.get('hoenn').alPisar = () => false;
  assert.ok(s.juego.teletransportar(c.j, mapa, px, py, dir));
  await c.hasta('viaje');
  c.cola.length = 0;
}
const tengo = (c, en) => c.j.mochila.get(datos.idObj(en)) ?? 0;
const sitio = (tipo, mapa, k) => [...h.mapas.get(mapa)[tipo]].map(([l, v]) => ({ x: l % s.juego.mapas.get(mapa).ancho, y: Math.floor(l / s.juego.mapas.get(mapa).ancho), v })).find((q) => (q.v.clave ?? q.v) === k);

test('de la ROM salieron las Poké Balls, los escondidos, los árboles y los regalos, en su lugar', { skip: sin }, () => {
  let bolas = 0, ocultos = 0, arboles = 0, regalos = 0;
  for (const [id, r] of h.mapas) {
    const m = s.juego.mapas.get(id);
    bolas += r.bolas.size; ocultos += r.ocultos.size; arboles += r.arboles.size; regalos += Object.keys(r.regalos).length;
    for (const k of r.bolas.keys()) assert.ok(!(m.npcs ?? []).some((n) => n && !n.actor && n.x === k % m.ancho && n.y === Math.floor(k / m.ancho)), `${id}: ${k} tiene a alguien encima`);
    for (const [i, g] of Object.entries(r.regalos)) for (const [obj, n] of g.da) assert.ok(n > 0 && s.juego.mochila.existe(obj), `${id}#${i}: ${obj}`);
  }
  assert.ok(bolas >= 140 && ocultos >= 90 && arboles === 88 && regalos >= 45, [bolas, ocultos, arboles, regalos].join(' '));
  assert.equal(h.bayas[1].obj, datos.idObj('Cheri Berry'));
  assert.ok(h.bayas.slice(1).every((b) => b.max >= b.min && b.horas >= 1));
});

test('Excavar: MT o movimiento, confirmación, mochila llena, persistencia y renovación diaria', { skip: sin }, async () => {
  const c = await conectar('Tierra'), otro = await conectar('Piedra'), mapa = '0.16';
  const j = c.j, mt = s.juego.mochila.mtDe('Dig');
  const [p] = ubicaciones(s.juego.mapas.get(mapa), h.mapas.get(mapa));
  await frente(c, mapa, ...p);
  await frente(otro, mapa, ...p);
  assert.deepEqual(h.monticulos(j)[0], p);
  c.enviar({ t: 'buscar' });
  assert.match((await c.hasta('dialogo')).textos[0], /MT28/);
  j.mochila.set(mt, 1);
  const pedir = async () => {
    c.enviar({ t: 'buscar' });
    assert.deepEqual((await c.hasta('dialogo')).opciones, ['SÍ', 'NO']);
  };
  await pedir();
  c.enviar({ t: 'historia_seguir', opcion: 1 });
  await pedir();
  const clave = j.historiaEspera.clave;
  const dir = j.dir;
  j.dir = OPUESTA[dir];
  c.enviar({ t: 'historia_seguir', opcion: 0 });
  assert.deepEqual((await c.hasta('monticulos')).monticulos[0], p);
  j.dir = dir;
  const cabe = s.juego.mochila.cabe;
  try {
    s.juego.mochila.cabe = () => false;
    await pedir();
    c.enviar({ t: 'historia_seguir', opcion: 0 });
    assert.match((await c.hasta('dialogo')).textos[0], /espacio/);
  } finally { s.juego.mochila.cabe = cabe; }
  const obj = j.cuenta.excavaciones.puntos[clave], antes = j.mochila.get(obj) ?? 0;
  assert.ok(obj > 0);
  await pedir();
  c.enviar({ t: 'historia_seguir', opcion: 0 });
  assert.equal((await c.hasta('monticulos')).monticulos.length, 0);
  assert.match((await c.hasta('dialogo')).textos[0], /Desenterraste/);
  assert.equal(j.mochila.get(obj), antes + 1);
  assert.equal(j.mochila.get(mt), 1);
  assert.deepEqual(h.monticulos(otro.j)[0], p);
  otro.j.equipo = [{ movimientos: [datos.idMov('Dig')] }];
  assert.ok(h.puedeExcavar(otro.j));
  otro.j.equipo = [];
  await cerrar(c);
  const vuelta = await conectar('Tierra');
  await frente(vuelta, mapa, ...p);
  assert.equal(h.monticulos(vuelta.j).length, 0);
  vuelta.j.cuenta.excavaciones.dia = 'ayer';
  h.nuevoDia(vuelta.j);
  assert.deepEqual(h.monticulos(vuelta.j)[0], p);
});

test('una Poké Ball del suelo estorba, se recoge una sola vez y cada quien tiene la suya', { skip: sin }, async () => {
  const a = await conectar('Lola'), b = await conectar('Pepe'), m = s.juego.mapas.get('0.19'), q = sitio('bolas', '0.19', '0.19#21');
  assert.ok(!a.yo.hallazgos.bolas.length && a.yo.hallazgos.arboles[8][1] === 5);
  await frente(a, '0.19', q.x, q.y);
  assert.ok(s.juego.npcs.en(m, q.x, q.y, a.j), 'no se puede pasar por encima');
  const antes = a.j.mochila.get(q.v.obj) ?? 0;
  a.enviar({ t: 'buscar' });
  assert.deepEqual((await a.hasta('hallazgos')).bolas, ['0.19#21']);
  const d = await a.hasta('dialogo');
  assert.match(d.textos[0], /Lola encontró/);
  assert.deepEqual(d.fan, [0, 370]);
  assert.equal(a.j.mochila.get(q.v.obj), antes + q.v.n);
  assert.ok(!s.juego.npcs.en(m, q.x, q.y, a.j) && s.juego.npcs.en(m, q.x, q.y, b.j), 'a Pepe le sigue faltando');
  a.enviar({ t: 'buscar' });
  await new Promise((ok) => setTimeout(ok, 60));
  assert.equal(a.j.mochila.get(q.v.obj), antes + q.v.n);
  await cerrar(a);
  const otra = await conectar('Lola');
  assert.deepEqual(otra.yo.hallazgos.bolas, ['0.19#21'], 'queda en la cuenta');
});

test('lo escondido se encuentra mirando su casilla, y el navegador no sabe dónde está', { skip: sin }, async () => {
  const c = await conectar('Nora'), q = sitio('ocultos', '0.25', '0.25@55') ?? sitio('ocultos', '0.19', '0.19@44');
  const mapa = q.v.clave.split('@')[0];
  assert.ok(!JSON.stringify(s.juego.mapas.get(mapa)).includes('ocultos'));
  assert.equal((await fetch(`http://127.0.0.1:${puerto}/datos/hallazgos.json`)).status, 404);
  await frente(c, mapa, q.x, q.y);
  const antes = c.j.mochila.get(q.v.obj) ?? 0;
  c.enviar({ t: 'buscar' });
  assert.match((await c.hasta('dialogo')).textos[0], /encontró/);
  assert.equal(c.j.mochila.get(q.v.obj), antes + 1);
  assert.ok(c.j.cuenta.hallazgos.includes(q.v.clave));
});

test('la gente regala su objeto una vez; si pregunta, hay que decir que sí', { skip: sin }, async () => {
  const c = await conectar('Rita'), hablar = async (mapa, i) => {
    const lista = s.juego.npcs.de(s.juego.mapas.get(mapa)), k = lista.findIndex((o) => o?.n?.i === i && !o.n.actor);
    await frente(c, mapa, lista[k].x, lista[k].y);
    c.enviar({ t: 'hablar', i: k });
    return c.hasta('dialogo');
  };
  let d = await hablar('0.33', 13); // la CAÑA BUENA
  assert.deepEqual(d.opciones, ['SÍ', 'NO']);
  c.enviar({ t: 'historia_seguir', opcion: 1 });
  await c.hasta('dialogo');
  assert.equal(tengo(c, 'Good Rod'), 0);
  await hablar('0.33', 13);
  c.enviar({ t: 'historia_seguir', opcion: 0 });
  d = await c.hasta('dialogo');
  assert.ok(d.textos.some((t) => /Rita obtuvo/.test(t)));
  assert.equal(tengo(c, 'Good Rod'), 1);
  d = await hablar('0.33', 13);
  assert.ok(!d.opciones?.length);
  assert.equal(tengo(c, 'Good Rod'), 1);
  d = await hablar('0.29', 14); // una baya cada día
  assert.equal(c.j.regalosHoy['r:0.29#14'] !== undefined, true);
  const obj = h.mapas.get('0.29').regalos[14].da[0][0], n = c.j.mochila.get(obj);
  await hablar('0.29', 14);
  assert.equal(c.j.mochila.get(obj), n);
  c.j.regalosHoy['r:0.29#14'] = '2020-1-1';
  await hablar('0.29', 14);
  assert.equal(c.j.mochila.get(obj), n + 1);
});

test('los puestos especializados venden gemas, teralitos, mejoras de EV y megapiedras', { skip: sin }, async () => {
  const c = await conectar('Tendera'), moch = s.juego.mochila;
  const abre = async (mapa, i) => {
    const m = s.juego.mapas.get(mapa), k = m.npcs.findIndex((q) => q?.i === i), n = m.npcs[k], p = moch.frenteA(m, n);
    assert.ok(n.tienda, `${mapa}#${i}`);
    s.juego.teletransportar(c.j, mapa, p.x, p.y, p.dir);
    await c.hasta('viaje');
    c.enviar({ t: 'hablar', i: k });
    return (await c.hasta('tienda')).venta;
  };
  const mostrador = await abre('13.20', 3);
  assert.ok(mostrador.some(([id]) => datos.enObj(id) === 'Dragon Tera Shard'));
  const gemas = mostrador.filter(([id]) => datos.enObj(id).endsWith(' Gem'));
  assert.equal(gemas.length, 18);
  assert.ok(gemas.every(([id, precio]) => datos.equipablesSet.has(id) && precio === 25000 && / Gem$/.test(datos.enObj(id))));
  c.j.dinero = 60000;
  c.enviar({ t: 'mochila', accion: 'comprar', obj: gemas[0][0], n: 2 });
  await c.hasta('mochila');
  assert.deepEqual([tengo(c, 'Normal Gem'), c.j.dinero], [2, 10000]);
  c.enviar({ t: 'mochila', accion: 'comprar', obj: datos.idObj('Poké Ball'), n: 1 });
  assert.match((await c.hasta('mochila')).texto, /no se vende/);
  for (const [mapa, npc, ...esperados] of [
    ['0.1', 22, 'HP Up', 'Swift Feather', 'Fresh Start Mochi', 'Pomeg Berry'],
    ['13.18', 4, 'Protein'], ['0.1', 8, 'Ability Patch', 'Ability Capsule', 'Adamant Mint'],
    ['0.1', 20, 'Destiny Knot', 'Macho Brace', 'Power Bracer'], ['0.1', 43, 'Garchompite'],
  ]) {
    const lista = (await abre(mapa, npc)).map(([id]) => datos.enObj(id));
    for (const en of [...esperados, 'Max Revive', 'Max Potion']) assert.ok(lista.includes(en), en);
    assert.ok(!lista.includes('Poké Ball'));
    for (const en of lista) assert.doesNotMatch(en, /Candy|IV |Bottle Cap/);
  }
  const saldo = c.j.dinero;
  c.enviar({ t: 'mochila', accion: 'comprar', obj: datos.idObj('IV Max'), n: 1 });
  assert.match((await c.hasta('mochila')).texto, /no se vende/);
  assert.equal(c.j.dinero, saldo);
  c.enviar({ t: 'mochila', accion: 'comprar', obj: datos.idObj('Garchompite'), n: 1 });
  await c.hasta('mochila');
  assert.equal(tengo(c, 'Garchompite'), 1);
  assert.equal((await abre('0.1', 6)).filter(([id]) => datos.enObj(id).endsWith(' Tera Shard')).length, 19);
});

test('los árboles: recoger, plantar, regar y esperar a que crezca', { skip: sin }, async () => {
  const c = await conectar('Berta'), q = sitio('arboles', '0.17', 2), baya = h.planta(c.j, 2).baya, obj = h.bayas[baya].obj;
  const buscar = async (opcion) => {
    c.cola.length = 0;
    c.enviar({ t: 'buscar' });
    const d = await c.hasta('dialogo');
    if (opcion === undefined) return d;
    c.enviar({ t: 'historia_seguir', opcion });
    return c.hasta('dialogo');
  };
  await frente(c, '0.17', q.x, q.y);
  assert.ok(s.juego.npcs.en(s.juego.mapas.get('0.17'), q.x, q.y, c.j));
  assert.match((await buscar(0)).textos[0], /recogió/);
  const n = c.j.mochila.get(obj);
  assert.equal(n, h.bayas[baya].min);
  assert.equal(h.planta(c.j, 2).fase, 0);
  assert.match((await buscar(0)).textos[0], /plantó/);
  assert.equal(c.j.mochila.get(obj), n - 1);
  assert.deepEqual([h.planta(c.j, 2).baya, h.planta(c.j, 2).fase], [baya, 1]);
  assert.match((await buscar()).textos.at(-1), /Dará bayas en/);
  c.j.mochila.set(datos.idObj('Wailmer Pail'), 1);
  for (let f = 1; f < 5; f++) {
    assert.match((await buscar(0)).textos[0], /regó/);
    assert.match((await buscar()).textos.at(-1), /Dará bayas en/, 'una vez por fase');
    c.j.arboles.get(2)[1] -= h.bayas[baya].horas * HORA;
  }
  assert.deepEqual([h.planta(c.j, 2).fase, h.planta(c.j, 2).regadas], [5, 4]);
  await cerrar(c);
  const otra = await conectar('Berta');
  assert.deepEqual(otra.yo.hallazgos.arboles[2], [baya, 5], 'crece aunque no estés');
  assert.equal(cosecha({ max: 3, min: 2 }, 0), 2);
  assert.equal(cosecha({ max: 6, min: 2 }, 4, () => 0.999), 6);
  assert.equal(cosecha({ max: 3, min: 2 }, 4, () => 0.999), 3);
});

test('con una caña, frente al agua, sale un POKéMON de su tabla', { skip: sin }, async () => {
  const c = await conectar('Pescadora'), m = s.juego.mapas.get('0.19'), id = datos.idObj('Old Rod');
  assert.equal(m.encuentrosPesca.ranuras.length, 10);
  assert.ok(Object.values(CANAS).every(([, p]) => p.reduce((a, b) => a + b) === 100));
  c.j.equipo = [{ ...c.j.equipo[0], especie: datos.especies.findIndex((e) => e?.n === 'Pikachu'), nivel: 50, movimientos: [datos.idMov('Tackle')], habilidad: 0, objeto: 0, tera: 0, naturaleza: 0, ivs: Array(6).fill(31), evs: Array(6).fill(0) }];
  c.j.mochila.set(id, 1);
  await frente(c, '0.19', 15, 60).catch(() => {});
  c.enviar({ t: 'mochila', accion: 'usar', obj: id });
  assert.match((await c.hasta('aviso')).texto, /agua/);
  let lugar = null;
  for (let y = 0; y < m.alto && !lugar; y++) for (let x = 0; x < m.ancho && !lugar; x++) for (const d of [1, 2, 3, 4]) {
    if (!puedePisar(m, x, y, 0) || esAgua(m, x, y) || s.juego.npcs.en(m, x, y, c.j)) continue;
    const [ax, ay] = casillaDeEnfrente(m, x, y, d);
    if (esAgua(m, ax, ay)) lugar = [x, y, d];
  }
  s.juego.teletransportar(c.j, '0.19', ...lugar);
  await c.hasta('viaje');
  h.azar = () => 0.1;
  c.enviar({ t: 'mochila', accion: 'usar', obj: id });
  assert.match((await c.hasta('dialogo')).textos.at(-1), /No ha picado/);
  h.azar = () => 0.9;
  c.enviar({ t: 'mochila', accion: 'usar', obj: id });
  const d = await c.hasta('dialogo');
  assert.ok(d.seguir);
  c.enviar({ t: 'historia_seguir' });
  const p = await c.hasta('combate');
  assert.equal(p.tipo, 'salvaje');
  assert.ok(m.encuentrosPesca.ranuras.slice(0, 2).some((r) => r[2] === c.j.pelea.b.lados[1].equipo[0].original));
});
