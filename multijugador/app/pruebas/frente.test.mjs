// El FRENTE BATALLA y las TIENDAS DE BATALLA: los datos de la ROM, las reglas del DOJO y del PALACIO, y los desafíos enteros
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { regionViva, datos, leerJson, especie, DATOS } from './regionViva.mjs';
import { Batalla } from '../servidor/combate/motor.mjs';
import { BatallaDoble } from '../servidor/combate/dobles.mjs';
import { Azar, crearPokemon } from '../servidor/combate/pokemon.mjs';
import { conJuez, sinTutela } from '../servidor/combate/reglas.mjs';
import { Rivales } from '../servidor/frente/rivales.mjs';
import { nuevoCuadro, rivalDeRonda, pasaRonda, vistaCuadro } from '../servidor/frente/cupula.mjs';
import { limpiarFrente, SITIOS } from '../servidor/partidas/frente.mjs';

const v = regionViva('hoenn'), hay = fs.existsSync(path.join(DATOS, 'frente.json')), sin = v.sin || (hay ? false : 'falta datos/frente.json');
test.after(() => v.s?.cerrar?.());
const d = sin ? null : leerJson('datos', 'frente.json'), T = d?.textos;
const semilla = (n) => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };
const rivales = (n = 7) => new Rivales(datos, d, semilla(n));
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

test('de la ROM: 300 entrenadores, sus equipos, los siete ases, los prohibidos y el canje', { skip: sin }, () => {
  assert.deepEqual([d.entrenadores.length, d.ases.length, d.prohibidos.length, Object.values(d.canje).flat().length], [300, 7, 112, 87]);
  assert.deepEqual(d.ases.map((a) => a.nombre), ['DESTRA', 'TACTIO', 'ANICETO', 'CORO', 'SABINO', 'FORTUNIA', 'VALENTE']);
  const revisa = (k, x) => { if (typeof x === 'string') assert.ok(!/\?\?\?|\{(?!JUGADOR)/.test(x), `${k}: ${x}`); else if (x && typeof x === 'object') for (const [q, y] of Object.entries(x)) revisa(`${k}.${q}`, y); };
  revisa('textos', T);
  for (const [k, t] of Object.entries(T)) if (t.reglas) assert.doesNotMatch(t.reglas, /descalific|guardar antes/, k);
  for (const n of ['Mewtwo', 'Rayquaza', 'Kyogre']) assert.ok(d.prohibidos.includes(especie(n)), n);
  for (const l of Object.values(d.canje)) for (const o of l) assert.ok(datos.enObj(o), String(o));
  for (const [id, s] of Object.entries(d.salas)) { const m = leerJson('datos', 'mapas', `${id}.json`), [x, y] = s.yo; assert.equal(m.celdas[y * m.ancho + x] >> 4 & 3, 0, `${id}: no se puede estar en ${x},${y}`); assert.equal(m.acertijo.tipo, 'frente'); }
  for (const k of Object.keys(d.puestos)) { const [id, i] = k.split('#'), m = leerJson('datos', 'mapas', `${id}.json`); assert.ok(m.npcs.some((n) => n?.i === Number(i)) && m.acertijo.hablan.includes(Number(i)), k); }
});

test('los rivales suben con la racha, sin repetir especie ni objeto, y todos se pueden pelear', { skip: sin }, () => {
  const r = rivales();
  for (let des = 0; des < 9; des++) for (let i = 0; i < 7; i++) for (const cuantos of [3, 4]) {
    const q = r.nuevo({ desafio: des, i, nivel: 50, cuantos }), [a, b] = r.rango(des, i);
    assert.ok(q.id >= a && q.id <= b && q.sets.length === cuantos);
    assert.equal(new Set(q.sets.map((s) => r.numero(s))).size, cuantos);
    const obj = q.sets.map((s) => s.objeto).filter(Boolean);
    assert.equal(new Set(obj).size, obj.length);
    for (const s of q.sets) { const p = crearPokemon(datos, s); assert.ok(p.ps > 0 && p.movs.length && s.evs.reduce((x, y) => x + y, 0) <= 510 && s.nivel === 50); }
  }
  for (const t of ['fabrica', 'palacio', 'dojo']) { const q = r.nuevo({ desafio: 0, i: 0, nivel: 30, tienda: t }); assert.equal(q.sets.length, 3); assert.ok(q.sets.every((s) => s.nivel === 30)); }
  assert.equal(new Set(r.prestados({ desafio: 0, nivel: 50 }).map((s) => r.numero(s))).size, 6);
  for (const a of d.ases) for (const cual of ['plata', 'oro']) { const q = r.as(a.sitio, cual, 50); assert.equal(q.sets.length, 3); for (const s of q.sets) assert.ok(crearPokemon(datos, s).movs.length, a.nombre); }
  assert.equal(r.as('fabrica', 'plata', 50, 3).sets.length, 3);
});

// Una pelea entera, sola: el lado 0 escoge al azar
function pelea(Motor, a, b, n) {
  const azar = new Azar(n), m = new Motor({ datos, azar, tipo: 'entrenador', lados: [{ nombre: 'YO', equipo: a, mochila: new Map() }, { nombre: 'RIVAL', equipo: b, ia: true, entrenador: true, uno: true }] }), textos = [], suma = (l) => { for (const e of l ?? []) if (e.e === 'txt') textos.push(e.t); };
  m.sinExp = true;
  suma(m.iniciar());
  for (let k = 0; k < 900 && m.fase !== 'fin'; k++) {
    const p = m.peticion(0);
    assert.ok(p, `sin petición en ${m.fase}`);
    const libres = p.equipo.map((x, i) => (x.ok ? i : -1)).filter((i) => i >= 0), movs = (p.movs ?? []).map((x, i) => (x.ok ? i : -1)).filter((i) => i >= 0);
    const r = m.elegir(0, p.tipo === 'cambio' ? { tipo: 'cambio', i: libres[0] } : { tipo: 'mov', i: movs.length ? movs[k % movs.length] : -1 });
    assert.ok(!r.error, r.error);
    suma(r.eventos);
  }
  assert.equal(m.fase, 'fin');
  return { m, textos };
}

test('DOJO: nadie cambia y a los tres turnos deciden los JUECES', { skip: sin }, () => {
  const r = rivales(3), Motor = conJuez(Batalla);
  let juicios = 0;
  for (let n = 1; n < 40; n++) {
    const { textos } = pelea(Motor, r.nuevo({ desafio: 1, i: 0, nivel: 50 }).sets, r.nuevo({ desafio: 1, i: 0, nivel: 50 }).sets, n);
    juicios += textos.filter((t) => /Se acabaron los tres turnos/.test(t)).length;
  }
  assert.ok(juicios > 10, `${juicios} juicios`);
  const b = new Motor({ datos, azar: new Azar(5), tipo: 'entrenador', lados: [{ nombre: 'A', equipo: r.nuevo({ desafio: 0, i: 0, nivel: 50 }).sets }, { nombre: 'B', equipo: r.nuevo({ desafio: 0, i: 0, nivel: 50 }).sets, ia: true, entrenador: true }] });
  b.iniciar();
  assert.match(b.elegir(0, { tipo: 'cambio', i: 1 }).error, /no se cambia/);
});

test('PALACIO: cada uno usa lo que le pide su naturaleza, en individuales y en dobles', { skip: sin }, () => {
  const r = rivales(9);
  for (const Base of [Batalla, BatallaDoble]) for (let n = 1; n < 25; n++) pelea(sinTutela(Base, d.palacio), r.nuevo({ desafio: 2, i: 0, nivel: 50 }).sets, r.nuevo({ desafio: 2, i: 0, nivel: 50 }).sets, n);
  // una naturaleza que casi siempre ataca, contra una que casi nunca
  const mide = (nat) => {
    const set = { ...r.aNivel(r.nuevo({ desafio: 0, i: 0, nivel: 50 }).sets[0], 50), especie: especie('Umbreon'), naturaleza: nat, movimientos: ['Bite', 'Protect', 'Toxic'].map((x) => datos.movs.findIndex((m) => m?.en === x)) };
    const b = new (sinTutela(Batalla, d.palacio))({ datos, azar: new Azar(8), tipo: 'entrenador', lados: [{ nombre: 'A', equipo: [set] }, { nombre: 'B', equipo: [set], ia: true, entrenador: true }] });
    b.iniciar();
    const c = [0, 0, 0];
    for (let k = 0; k < 2000; k++) c[b.instinto(b.activo(0)).i]++;
    return c.map((x) => Math.round(x / 20));
  };
  d.palacio.forEach(([ataca, hasta], nat) => { if (nat % 6 === 0 || nat === 3) { const [a, b, c] = mide(nat); assert.ok(Math.abs(a - ataca) < 5 && Math.abs(b - (hasta - ataca)) < 5 && Math.abs(c - (100 - hasta)) < 5, `${nat}: ${a}/${b}/${c}`); } });
});

test('CÚPULA: dieciséis, cuatro rondas, y el ASTRO siempre está en la final', { skip: sin }, () => {
  for (let n = 1; n < 30; n++) {
    const r = rivales(n), c = nuevoCuadro(r, { desafio: 0, nivel: 50, as: n % 2 ? 'plata' : null });
    assert.equal(c.gente.length, 16);
    for (let k = 0; k < 4; k++) {
      const q = rivalDeRonda(c);
      assert.ok(q?.sets, `ronda ${k}`);
      if (n % 2) assert.equal(Boolean(q.as), k === 3);
      pasaRonda(c, r);
      assert.equal(c.fuera.filter((f) => f < 0).length, 16 >> (k + 1));
    }
    const [gana] = vistaCuadro(c, 'YO').filter((q) => q.cae < 0);
    assert.ok(gana.yo);
  }
});

test('lo guardado en la cuenta se revisa', () => {
  assert.deepEqual(limpiarFrente(null), { pb: 0, rachas: {}, simbolos: {}, escudos: [] });
  assert.deepEqual(limpiarFrente({ pb: -3, rachas: { torre: { r: 9, m: 7 }, nada: { r: 1, m: 1 }, dojoL: { r: 'x', m: 2 } }, simbolos: { torre: 2, dojo: 7 }, escudos: [42, 5], abierto: 'torre' }), { pb: 0, rachas: { torre: { r: 7, m: 7 } }, simbolos: { torre: 2 }, escudos: [42], abierto: 'torre' });
});

// ------------------------------------------------------------ los desafíos, por el protocolo

const EQUIPO = ['Garchomp', 'Pikachu', 'Snorlax', 'Milotic', 'Gengar', 'Mewtwo'];
async function preparar(nombre, equipo = EQUIPO, nivel = 70) {
  if (!v.s) await v.abrir();
  const c = await v.conectar(nombre), { j } = c, { h, s } = v;
  h.eventos.rescate = () => false; h.puedeEntrar = () => true; h.visible = () => true;
  j.equipo = [];
  for (const n of equipo) h.darPokemon(j, n, nivel);
  j.equipo.forEach((p, i) => { p.objeto = i < 2 ? datos.idObj('Oran Berry') : 0; });
  s.juego.partidas.tipos.frente.azar = Math.random;
  return Object.assign(c, { f: s.juego.partidas.tipos.frente });
}
async function ir(c, mapa, i) {
  const m = v.s.juego.mapas.get(mapa), n = m.npcs.find((x) => x?.i === i);
  c.j.cine = null; c.j.escena = null; c.j.pelea = null;
  assert.ok(v.s.juego.teletransportar(c.j, mapa, n.x, n.y + 2 < m.alto ? n.y + 2 : n.y + 1, 2));
  return v.s.juego.npcs.de(m).findIndex((o) => o?.n?.i === i);
}
async function hablar(c, mapa, i, ...opciones) {
  const k = await ir(c, mapa, i);
  await espera(30); // lo que quedara por llegar
  c.cola.length = 0;
  assert.equal(v.s.juego.hallazgos.hablar(c.j, k) || v.s.juego.acertijos.hablar(c.j, k), true);
  let m = await c.hasta(['dialogo', 'frente']);
  for (const o of opciones) m = await contestar(c, o);
  return m;
}
async function contestar(c, opcion) {
  v.s.juego.hallazgos.seguir(c.j, { opcion }, c.j.historiaEspera);
  return c.hasta(['dialogo', 'frente', 'combate'], 3000, (m) => m.t !== 'frente' || m.modo);
}
function acabar(c, gana = true) { // (así, sin jugarla)
  const p = c.j.pelea;
  assert.ok(p, 'no hay pelea');
  p.b.terminar(gana ? 0 : 1, 'debilitados');
  v.s.juego.peleas.difundir(p, p.b.sacarEventos());
}
const elige = (c, m, ...listas) => { v.s.juego.partidas.tipos.frente.mensaje(c.j, { n: m.n, elige: listas }); };
const siguiente = (c) => c.hasta(['dialogo', 'frente'], 3000, (m) => m.t !== 'frente' || m.modo);

// Juega hasta que se acaba, siempre diciendo que sí. Devuelve el último cuadro
async function jugar(c, m, alPelear = () => true) {
  for (let k = 0; k < 90; k++) {
    if (!c.j.partida) return m;
    const { fase } = c.j.partida;
    if (m.t === 'frente') { elige(c, m, ...m.grupos.map((g) => g.lista.slice(0, g.elige).map((_, i) => i))); m = await c.hasta(['dialogo', 'combate', 'frente'], 3000, (x) => x.t !== 'frente' || x.modo); continue; }
    if (m.t === 'combate') { acabar(c, alPelear(c.j.partida, c.j.pelea)); m = await siguiente(c); continue; }
    assert.ok(['pregunta', 'reta', 'cambio'].includes(fase), fase);
    m = await contestar(c, 0);
  }
  throw new Error('no se acaba');
}

test('TORRE: eliges tres al nivel 50, siete combates, PUNTOS y racha; tu equipo no cambia', { skip: sin }, async () => {
  const c = await preparar('Torrera'), { j, f } = c;
  assert.match((await hablar(c, '26.5', 1)).textos[0], /TORRE BATALLA/);
  assert.deepEqual((await hablar(c, '26.5', 1, 1)).opciones, ['DESAFÍO', 'INFORMACIÓN', 'SALIR']);
  let m = await hablar(c, '26.5', 1, 0, 0);
  assert.equal(m.modo, 'elegir');
  assert.match(m.grupos[0].lista[5].no, /No se admite/); // Mewtwo
  // con dos objetos iguales no
  elige(c, m, [0, 1, 2]);
  assert.match((await c.hasta('frente', 3000, (x) => x.nota)).nota, /mismo objeto/);
  j.equipo[1].objeto = 0;
  const antes = structuredClone(j.equipo);
  m = await hablar(c, '26.5', 1, 0, 0);
  elige(c, m, [2, 0, 5]);
  assert.match((await c.hasta('frente', 3000, (x) => x.nota)).nota, /Elige/);
  elige(c, m, [2, 0, 1]);
  assert.equal((await c.hasta('viaje')).mapa, '26.8');
  assert.deepEqual((await c.hasta('marcador', 3000, (x) => x.titulo)).lineas, ['Combate 1 de 7', 'NIVEL 50', 'Racha: 0']);
  assert.equal(j.cuenta.frente.abierto, 'torre');
  m = await siguiente(c);
  const niveles = [];
  m = await jugar(c, m, (p, q) => { niveles.push(q.b.lados[0].equipo.map((x) => x.nivel).join(), q.b.lados[1].equipo.length); return true; });
  assert.deepEqual([...new Set(niveles)], ['50,50,50', 3]);
  assert.equal(niveles.length, 14);
  assert.match(m.textos.join(' '), /obtuvo 3 PUNTOS de BATALLA/);
  assert.deepEqual([j.mapa, j.partida, f.de(j).pb, f.de(j).rachas.torre, j.cuenta.frente.abierto], ['26.5', null, 3, { r: 7, m: 7 }, undefined]);
  assert.deepEqual(j.equipo, antes);
  // perder termina la racha
  m = await hablar(c, '26.5', 1, 0, 0);
  elige(c, m, [0, 1, 2]);
  await c.hasta('viaje');
  m = await jugar(c, await siguiente(c), (p) => p.n < 2);
  assert.match(m.textos.join(' '), /racha terminó en 9/);
  assert.deepEqual([j.cuenta.frente.rachas.torre, j.mapa], [{ r: 0, m: 9 }, '26.5']);
  await v.cerrar(c);
});

test('el as de la TORRE: al llegar a 35, y su SÍMBOLO de PLATA', { skip: sin }, async () => {
  const c = await preparar('Asera'), { j, f } = c;
  j.equipo[1].objeto = 0;
  f.de(j).rachas.torre = { r: 28, m: 28 };
  let m = await hablar(c, '26.5', 1, 0, 0);
  elige(c, m, [0, 1, 2]);
  await c.hasta('viaje');
  const rivalesVistos = [];
  m = await jugar(c, await siguiente(c), (p, q) => { rivalesVistos.push(q.b.lados[1].nombre); return true; });
  assert.equal(rivalesVistos.at(-1), 'DESTRA');
  assert.match(m.textos.join(' '), /SÍMBOLO/);
  assert.deepEqual([f.de(j).simbolos, f.de(j).pb, f.de(j).rachas.torre.r], [{ torre: 1 }, 45, 35]);
  assert.equal(f.tocaAs(j, { sitio: 'torre' }), null);
  f.de(j).rachas.torre.r = 69;
  assert.equal(f.tocaAs(j, { sitio: 'torre' }), 'oro');
  // el escudo de las 50
  f.de(j).rachas.torre = { r: 49, m: 49 };
  m = await hablar(c, '26.5', 1, 0, 0);
  elige(c, m, [0, 1, 2]);
  await c.hasta('viaje');
  m = await jugar(c, await siguiente(c));
  assert.match(m.textos.join(' '), /50 victorias/);
  assert.equal(j.cuenta.decoraciones[42], 1);
  await v.cerrar(c);
});

test('dobles, CÚPULA, PALACIO, DOJO, FÁBRICA y las tres TIENDAS, enteros', { skip: sin }, async () => {
  const c = await preparar('Todera', ['Garchomp', 'Pikachu', 'Snorlax', 'Milotic', 'Gengar'], 45), { j, f } = c;
  j.equipo[1].objeto = 0;
  const de = Object.entries(d.puestos).filter(([, [q]]) => SITIOS[q] && q !== 'sierpe');
  for (const [k, [sitio, extra]] of de) for (const libre of SITIOS[sitio].tienda ? [true] : [false, true]) {
    const [mapa, i] = k.split('#'), doble = extra === 'doble';
    let m = await hablar(c, mapa, Number(i), ...(SITIOS[sitio].tienda ? [0] : [0, libre ? 1 : 0]));
    assert.equal(m.modo, 'elegir', k);
    const cuantos = m.grupos[0].elige;
    assert.equal(cuantos, sitio === 'torre' && doble ? 4 : 3);
    const antes = f.de(j).pb;
    elige(c, m, [...Array(cuantos).keys()]);
    assert.equal((await c.hasta('viaje')).mapa, SITIOS[sitio].sala, k);
    let peleas = 0;
    const p = j.partida;
    m = await jugar(c, await siguiente(c), (_, q) => {
      peleas++;
      assert.equal(q.b instanceof BatallaDoble, doble, k);
      assert.equal(q.b.lados[0].equipo.length, sitio === 'cupula' ? 2 : cuantos);
      assert.equal(typeof q.b.juzgar === 'function', /dojo/i.test(sitio), k);
      assert.equal(typeof q.b.instinto === 'function', /palacio/i.test(sitio), k);
      const nivel = q.b.lados[1].equipo[0].nivel;
      assert.equal(nivel, SITIOS[sitio].tienda ? (sitio === 'tiendaFabrica' ? 30 : 45) : !libre ? 50 : sitio === 'fabrica' ? 100 : 60, k);
      return true;
    });
    assert.equal(peleas, p.total, k);
    assert.equal(j.mapa, mapa);
    if (SITIOS[sitio].tienda) assert.match(m.textos.join(' '), /obtuvo/); else assert.ok(f.de(j).pb > antes, k);
  }
  assert.ok(['Nest Ball', 'Hyper Potion', 'Full Heal'].every((n) => j.mochila.get(datos.idObj(n)) === 1));
  await v.cerrar(c);
});

test('SIERPE: siete cruces y siete salas, sin que nadie te cure', { skip: sin }, async () => {
  const c = await preparar('Sierpera'), { j, f } = c;
  j.equipo[1].objeto = 0;
  const vistos = new Set();
  for (let vez = 0; vez < 7; vez++) {
    let m = await hablar(c, '26.34', 1, 0, vez % 2);
    elige(c, m, [0, 1, 2]);
    assert.equal((await c.hasta('viaje')).mapa, '26.36');
    const p = j.partida, racha = f.racha(j, p);
    for (let k = 0; k < 7 && j.partida; k++) {
      assert.deepEqual([j.mapa, p.fase, p.caminos.length], ['26.36', 'camino', 3]);
      assert.ok(v.s.juego.acertijos.hablar(j, v.s.juego.npcs.de(v.s.juego.mapas.get('26.36')).findIndex((o) => o?.n?.i === 2)));
      const cual = Math.max(0, p.caminos.findIndex((t) => !vistos.has(t)));
      vistos.add(p.caminos[cual]);
      Object.assign(j, { x: [2, 6, 10][cual], y: 3 });
      await espera(30); // (lo que dijo la señora, y la sala)
      c.cola.length = 0;
      assert.equal(f.alPisar(j, p), true);
      const tipo = p.evento.tipo;
      if (['combate', 'duro', 'doble', 'as'].includes(tipo)) {
        await c.hasta('dialogo');
        Object.assign(p.equipo[0], { ps: 20, objeto: 0 });
        assert.equal((await contestar(c, undefined)).t, 'combate');
        assert.equal(j.pelea.b instanceof BatallaDoble, tipo === 'doble');
        acabar(c);
        if (tipo === 'as') continue;
        if (tipo === 'duro') assert.ok(p.equipo.every((s) => s.ps === undefined && !s.estado));
        else assert.equal(p.equipo[0].ps, 20); // nadie te cura
      } else if (tipo === 'salvaje') {
        assert.equal(j.mapa, '26.39');
        f.sierpe.rivales.azar = () => 0;
        Object.assign(j, { x: 4, y: 17 });
        assert.equal(f.alPisar(j, p), true);
        f.sierpe.rivales.azar = Math.random;
        assert.ok(j.pelea.b.lados[1].salvaje);
        acabar(c);
        assert.ok(j.partida, 'sigue');
      } else { if (tipo === 'estado') assert.ok(p.equipo.some((s) => s.estado), 'a alguien le hace algo'); if (tipo === 'cura') assert.ok(p.equipo.every((s) => !s.estado && s.ps === undefined)); }
      assert.equal(p.fase, 'libre', tipo);
      for (const s of p.equipo) { delete s.estado; if (s.ps === 0) delete s.ps; }
      Object.assign(j, { x: 4, y: 3 });
      assert.equal(f.alPisar(j, p), true);
    }
    assert.deepEqual([j.partida, j.mapa, f.racha(j, p)], [null, '26.34', racha + 14]);
  }
  assert.ok(vistos.size >= 8, [...vistos].join());
  assert.ok(vistos.has('as'));
  await v.cerrar(c);
});

test('si se va la conexión sigues donde ibas; si no vuelves, la racha empieza de nuevo', { skip: sin }, async () => {
  const c = await preparar('Cortada'), { j, f } = c;
  j.equipo[1].objeto = 0;
  f.de(j).rachas.torre = { r: 14, m: 14 };
  let m = await hablar(c, '26.5', 1, 0, 0);
  elige(c, m, [0, 1, 2]);
  await c.hasta('viaje');
  m = await siguiente(c);
  if (j.partida.fase === 'pregunta') await contestar(c, 0);
  assert.equal((await contestar(c, undefined)).t, 'combate');
  const rival = j.partida.rival;
  await v.cerrar(c);
  const e = await v.conectar('Cortada');
  assert.equal(e.j.mapa, '26.8');
  assert.equal(e.j.partida.rival, rival);
  assert.match((await e.hasta('dialogo')).textos.join(' '), new RegExp(rival.nombre)); // el mismo te vuelve a retar
  await contestar(e, undefined);
  await v.cerrar(e); // a la segunda se da por perdida
  const g = await v.conectar('Cortada');
  assert.match((await g.hasta('dialogo')).textos.join(' '), /racha terminó en 14/);
  assert.equal(g.j.mapa, '26.5');
  // se va y no vuelve a tiempo
  f.de(g.j).rachas.torre = { r: 7, m: 14 };
  f.de(g.j).abierto = 'torre';
  f.guardar(g.j);
  await hablar(g, '26.5', 1);
  assert.equal(g.j.cuenta.frente.rachas.torre.r, 0);
  await v.cerrar(g);
});

test('el canje, los récords, y cada quien solo en su sala', { skip: sin }, async () => {
  const c = await preparar('Canjera'), o = await preparar('Otra'), { j, f } = c, { s } = v;
  let m = await hablar(c, '26.42', 6);
  assert.deepEqual([m.modo, m.pb], ['canje', 0]);
  f.mensaje(j, { n: m.n, compra: 0 });
  assert.match((await c.hasta('frente', 3000, (x) => x.nota)).nota, /No te alcanzan/);
  f.de(j).pb = 100;
  m = await hablar(c, '26.42', 6);
  const k = m.lista.findIndex((x) => x.n.length), antes = j.mochila.get(m.lista[k].obj) ?? 0;
  f.mensaje(j, { n: m.n, compra: k });
  await c.hasta('frente', 3000, (x) => /Aquí tienes/.test(x.nota ?? ''));
  assert.deepEqual([j.mochila.get(m.lista[k].obj), f.de(j).pb], [antes + 1, 100 - m.lista[k].v]);
  for (const i of [1, 6, 7, 8]) for (const x of d.canje[i]) assert.ok(f.precio(i, x) >= 16);
  o.j.cuenta.frente = limpiarFrente({ rachas: { torre: { r: 0, m: 12 } } });
  m = await hablar(c, '26.40', 1);
  assert.equal(m.modo, 'records');
  assert.ok(m.tablas.some((t) => t.titulo === 'TORRE BATALLA' && t.filas.some((x) => x.n === 'Otra' && x.m === 12)));
  assert.equal(m.simbolos.length, 7);
  s.juego.teletransportar(j, '26.8', 1, 5, 4);
  s.juego.teletransportar(o.j, '26.8', 2, 5, 4);
  assert.equal(s.juego.vecinos(j).includes(o.j), false);
  assert.equal(f.alBuscar(j, s.juego.mapas.get('26.8')), true); // sin desafío no te quedas ahí
  assert.equal(j.mapa, '26.5');
  await v.cerrar(c); await v.cerrar(o);
});

test('el FERRY: solo los CAMPEONES, y de vuelta a PORTUAL o a CALAGUA', { skip: sin }, () => {
  const p = leerJson('proyectos', 'hoenn.json'), t = p.transportes.filter((x) => x.clave.startsWith('frente-'));
  assert.equal(t.length, 4);
  for (const x of t.filter((q) => q.mapa !== '26.4')) assert.ok(x.soloCampeones && x.destino.mapa === '26.4');
  assert.deepEqual(t.filter((q) => q.mapa === '26.4').map((q) => q.destino.mapa), ['9.9', '13.10']);
  assert.ok(p.ocultos['26.4'].includes(1));
  assert.deepEqual(v.avisos, []);
  const m = v.s.juego.proyectos.find((q) => q.region === 'hoenn').mapasJson.get('26.4');
  const marineros = JSON.parse(m).npcs.filter((n) => n?.x === 19 && n.y === 68 && n.transporte);
  assert.deepEqual(marineros.length, 1);
});
