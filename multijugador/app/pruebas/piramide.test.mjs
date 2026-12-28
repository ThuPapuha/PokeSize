// La PIRÁMIDE BATALLA y la COLINA DESAFÍO: que cada piso se pueda pasar, y los desafíos enteros por el protocolo
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { desafiar } from './frenteVivo.mjs';
import { regionViva, datos, leerJson, DATOS } from './regionViva.mjs';
import { recorrerRegion } from '../herramientas/alcance.mjs';
import { conParches, deCuadros, prepararMapa } from '../publico/reglas.js';
import { crearPokemon } from '../servidor/combate/pokemon.mjs';
import { limpiarFrente } from '../servidor/partidas/frente.mjs';
import { MODOS } from '../servidor/frente/colina.mjs';

const v = regionViva('hoenn'), d = !v.sin && fs.existsSync(path.join(DATOS, 'frente.json')) ? leerJson('datos', 'frente.json') : null, sin = v.sin || (d?.piramide ? false : 'falta datos/frente.json');
test.after(() => v.s?.cerrar?.());
const { preparar, hablar, contestar, acabar, elige, siguiente } = desafiar(v);
const mapaDe = (id) => prepararMapa(leerJson('datos', 'mapas', `${id}.json`));
// ¿Se llega de un lugar a otro en ese mapa, con esos cuadros y esa gente parada?
function llega(base, cuadros, de, a, gente = []) {
  const m = conParches(base, deCuadros(base, cuadros)), tapa = new Set(gente.map(([x, y]) => `${x},${y}`));
  m.warps = [];
  const r = recorrerRegion(new Map([[m.id, m]]), [m.id, ...de], (_, x, y) => tapa.has(`${x},${y}`));
  return r.get(m.id).has(a[1] * m.ancho + a[0]);
}

test('PIRÁMIDE: siete pisos que siempre se pueden pasar, con su gente y sus objetos en su lugar', { skip: sin }, async () => {
  await v.abrir();
  const f = v.s.juego.partidas.tipos.frente, base = mapaDe('26.26');
  assert.deepEqual([d.piramide.plantillas.length, d.piramide.cuadros.length, d.piramide.salvajes.length, base.ancho, base.alto], [16, 16, 20, 32, 32]);
  for (const l of d.piramide.salvajes.flat()) assert.ok(datos.especie(l[0]) && l[2].length && l[2].every((m) => datos.mov(m)), JSON.stringify(l));
  for (let k = 0; k < 140; k++) {
    const p = { sitio: 'piramide', n: k % 7, r0: 7 * (k % 23), nivel: 50, libre: k % 2 === 0, vistos: [] }, piso = f.aparte.piramide.nuevo(p);
    const m = conParches(base, deCuadros(base, piso.cuadros)), libre = ([x, y]) => m.celdas[y * 32 + x] >> 4 === 0, lugares = [...piso.gente, ...piso.cosas].map((q) => [q.x, q.y]);
    assert.ok(libre(piso.sale) && libre(piso.entra) && lugares.every(libre), 'algo quedó en una pared');
    assert.equal(new Set([...lugares, piso.sale, piso.entra].map(String)).size, lugares.length + 2, 'dos en el mismo sitio');
    assert.ok(piso.gente.length >= 3 && piso.gente.length <= 8 && piso.cosas.length >= 2);
    assert.ok(piso.cosas.every((c) => datos.enObj(c.obj)) && piso.gente.every((g) => g.rival.sets.length === 3 && g.vista > 0));
    assert.ok(llega(base, piso.cuadros, piso.entra, piso.sale, piso.gente.map((g) => [g.x, g.y])), `piso ${k}: no se llega a la salida`);
  }
});

test('COLINA: cada piso de los cuatro desafíos se puede subir, y sus equipos se pueden pelear', { skip: sin }, async () => {
  assert.equal(d.colina.modos.length, MODOS.length);
  for (const [k, m] of d.colina.modos.entries()) {
    assert.ok(datos.enObj(m.premio));
    for (const [n, gente] of m.pisos.entries()) {
      const base = mapaDe(['26.61', '26.62', '26.63', '26.64'][n]);
      assert.ok(llega(base, [[k, 0, 5]], [2, 2], [12, 2], gente.map((g) => [g.x, g.y])), `${MODOS[k]}, piso ${n + 1}: no se llega`);
      for (const g of gente) { assert.ok(g.nombre && g.clase && g.s >= 0 && g.vista > 0 && g.sets.length === 3, JSON.stringify(g)); for (const s of v.s.juego.partidas.tipos.frente.rivales.fijos(g.sets, 60)) assert.ok(crearPokemon(datos, s).movs.length); }
    }
  }
});

const pisar = (c, x, y) => { Object.assign(c.j, { x, y }); return v.s.juego.partidas.alPisar(c.j); };

test('PIRÁMIDE: a oscuras, con la BOLSA, hasta la cima; tu equipo no cambia', { skip: sin }, async () => {
  const c = await preparar('Faraona'), { j, f } = c, antes = structuredClone(j.equipo);
  assert.match((await hablar(c, '26.25', 1)).textos[0], /PIRÁMIDE BATALLA/);
  let m = await hablar(c, '26.25', 1, 0, 0);
  assert.equal(m.modo, 'elegir');
  elige(c, m, [0, 1, 2]); // (con objetos iguales: aquí entran sin ellos)
  const viaje = await c.hasta('viaje');
  assert.equal(viaje.mapa, '26.26');
  m = await siguiente(c);
  assert.match(m.textos.join(' '), /BOLSA PIRÁMIDE/);
  const p = j.partida, vista = j.vista.mapa;
  assert.deepEqual(p.equipo.map((s) => [s.nivel, s.objeto]), [[50, 0], [50, 0], [50, 0]]);
  assert.deepEqual([...p.bolsa].map(([o, n]) => [datos.enObj(o), n]), [['Hyper Potion', 1], ['Ether', 1]]);
  assert.deepEqual([j.x, j.y], p.piso.entra);
  assert.equal(vista.celdas[p.piso.sale[1] * 32 + p.piso.sale[0]], v.s.juego.mapas.get('26.26').acertijo.salida[1]);
  const manda = v.s.juego.acertijos.montar(j);
  assert.ok(manda.oscuro > 0 && manda.cuadros.length === 16 && manda.parches.length === 1);
  // un objeto del suelo
  const cosa = p.piso.cosas[0], hay = p.bolsa.get(cosa.obj) ?? 0;
  c.cola.length = 0;
  assert.equal(f.alHablar(j, v.s.juego.mapas.get('26.26'), 98), true);
  assert.match((await c.hasta('dialogo')).textos[0], /encontró/);
  assert.equal(p.bolsa.get(cosa.obj), hay + 1);
  assert.equal(v.s.juego.npcs.de(j.vista.mapa).find((o) => o?.n?.i === 98).quitado, true);
  // alguien te ve al pasar: le ganas, ves más lejos y te da una pista
  const g = p.piso.gente[0], [dx, dy] = [[0, 0], [0, 1], [0, -1], [-1, 0], [1, 0]][g.dir], luz = p.piso.luz;
  p.piso.gente = [g]; p.pasos = 0; g.mira = [g.dir];
  c.cola.length = 0;
  assert.equal(pisar(c, g.x + dx, g.y + dy), true);
  assert.equal((await c.hasta('te_vio')).pasos, 0);
  assert.match((await c.hasta('dialogo')).textos[0], new RegExp(g.rival.nombre));
  m = await contestar(c, undefined);
  assert.equal(m.t, 'combate');
  j.pelea.b.lados[0].equipo[0].ps = 40;
  j.pelea.b.lados[0].equipo[1].ps = 0;
  acabar(c);
  assert.equal((await siguiente(c)).textos.length, 2);
  assert.ok(p.piso.luz > luz && g.fuera && p.fase === 'libre');
  assert.deepEqual(p.equipo.map((s) => s.ps), [40, 0, undefined]); // (nadie los cura)
  // la BOLSA: la HIPERPOCIÓN al primero, un revivir al segundo, y algo para que lo lleve
  p.bolsa = new Map([['Hyper Potion', 1], ['Max Revive', 2], ['Leftovers', 1], ['Max Elixir', 1]].map(([n, k]) => [datos.idObj(n), k]));
  p.equipo[0].pp = { [p.equipo[0].movimientos[0]]: 1 };
  assert.equal(f.alBuscar(j, v.s.juego.mapas.get('26.26'), 0, 0), true);
  assert.deepEqual((await c.hasta('dialogo')).opciones, ['SEGUIR', 'BOLSA PIRÁMIDE', 'RETIRARME']);
  m = await contestar(c, 1);
  const usa = async (en, quien) => { const n = m.grupos[0].lista.findIndex((o) => o.obj === datos.idObj(en)); elige(c, m, [n], [quien]); m = await c.hasta('frente', 3000, (x) => x.modo); return m; };
  assert.match((await usa('Hyper Potion', 0)).nota, /recuperó 120 PS/);
  assert.match((await usa('Max Revive', 0)).nota, /ningún efecto/);
  assert.match((await usa('Max Revive', 1)).nota, /recuperó/);
  assert.match((await usa('Leftovers', 2)).nota, /ahora lleva/);
  assert.match((await usa('Max Elixir', 0)).nota, /PP/);
  assert.deepEqual([p.equipo[0].ps, p.equipo[0].pp, p.equipo[1].ps, p.equipo[2].objeto], [160, undefined, undefined, datos.idObj('Leftovers')]);
  assert.deepEqual([...p.bolsa], [[datos.idObj('Max Revive'), 1]]);
  f.mensaje(j, { n: m.n, no: true });
  // un salvaje, con los movimientos de la ROM y la BOLSA
  p.piso.gente = [];
  const lista = d.piramide.salvajes[0], donde = p.piso.entra;
  for (let k = 0; k < 400 && !j.pelea; k++) pisar(c, ...donde);
  const q = j.pelea.b.lados[1].equipo[0], suyo = lista.find((s) => s[0] === q.especie);
  assert.deepEqual(q.movs.map((x) => x.id), suyo[2]);
  assert.ok(Math.abs(q.nivel - suyo[1]) <= 3, `${q.nivel} y ${suyo[1]}`);
  assert.equal(j.pelea.b.lados[0].mochila, p.bolsa);
  acabar(c);
  // los siete pisos
  for (let n = 0; n < 7; n++) { assert.equal(p.n, n); p.piso.gente = []; c.cola.length = 0; assert.equal(pisar(c, ...p.piso.sale), true); assert.equal(f.de(j).rachas.piramide.r, n + 1); }
  assert.equal(j.mapa, '26.27');
  assert.match((await siguiente(c)).textos.join(' '), /ha conquistado la PIRÁMIDE/);
  m = await contestar(c, undefined);
  assert.match(m.textos.join(' '), /obtuvo 15 PUNTOS de BATALLA[^]*7 pisos/);
  assert.deepEqual([j.mapa, j.partida, f.de(j).bolsa], ['26.25', null, [[datos.idObj('Max Revive'), 1]]]);
  assert.deepEqual(j.equipo, antes);
  await v.cerrar(c);
});

test('PIRÁMIDE: VALENTE te espera al llegar a 21 pisos; y si pierdes, adiós BOLSA', { skip: sin }, async () => {
  const c = await preparar('Exploradora'), { j, f } = c;
  f.de(j).rachas.piramide = { r: 20, m: 20 };
  f.de(j).bolsa = [[datos.idObj('Max Revive'), 3]];
  elige(c, await hablar(c, '26.25', 1, 0, 0), [0, 1, 2]);
  await c.hasta('viaje');
  const p = j.partida;
  assert.equal(p.bolsa.get(datos.idObj('Max Revive')), 3);
  p.n = 6; p.piso.gente = [];
  c.cola.length = 0;
  pisar(c, ...p.piso.sale);
  assert.match((await c.hasta('dialogo')).textos.join(' '), /segundo lugar/);
  assert.equal(pisar(c, 17, 11), false);
  assert.equal(pisar(c, 17, 9), true);
  assert.match((await c.hasta('dialogo')).textos.join(' '), /VALENTE/);
  assert.equal((await contestar(c, undefined)).t, 'combate');
  acabar(c);
  assert.match((await siguiente(c)).textos.join(' '), /SÍMBOLO de la VALENTÍA/);
  assert.deepEqual([j.mapa, f.de(j).simbolos.piramide, f.de(j).pb, f.de(j).rachas.piramide.r], ['26.25', 1, 48, 21]);
  // otra vez, y se corta la conexión a medio piso: sigue ahí; luego pierde
  elige(c, await hablar(c, '26.25', 1, 0, 0), [0, 1, 2]);
  await c.hasta('viaje');
  const q = j.partida, { sale } = q.piso;
  await v.cerrar(c);
  const e = await v.conectar('Exploradora');
  assert.equal(e.j.partida, q);
  assert.deepEqual([e.j.mapa, q.piso.sale], ['26.26', sale]);
  assert.ok(e.j.vista.mapa.celdas[sale[1] * 32 + sale[0]] >> 4 === 0);
  f.alHablar(e.j, v.s.juego.mapas.get('26.26'), 90);
  await e.hasta('dialogo');
  await contestar(e, undefined);
  acabar(e, false);
  assert.match((await siguiente(e)).textos.join(' '), /recuperó su BOLSA/);
  assert.deepEqual([e.j.mapa, e.j.partida, f.de(e.j).bolsa, f.de(e.j).rachas.piramide], ['26.25', null, [], { r: 0, m: 21 }]);
  await v.cerrar(e);
});

test('COLINA: cuatro pisos contra el reloj, el regalo del dueño una vez al día y el PANEL de TIEMPOS', { skip: sin }, async () => {
  const c = await preparar('Corredora'), { j, f } = c, antes = structuredClone(j.equipo), sube = async (modo) => {
    assert.deepEqual((await hablar(c, '26.60', 1, 0)).opciones, [...MODOS, 'SALIR']);
    assert.match((await contestar(c, modo)).textos.join(' '), /Cronometraré/);
    assert.deepEqual([j.mapa, j.partida.t0], ['26.61', 0]);
    v.s.juego.hallazgos.seguir(j, {}, j.historiaEspera);
    assert.ok(j.partida.t0 > 0);
  };
  await sube(0);
  const p = j.partida;
  assert.equal(p.equipo.length, 6);
  assert.deepEqual(v.s.juego.acertijos.montar(j).cuadros, [[0, 0, 5]]);
  const gente = v.s.juego.npcs.de(j.vista.mapa).filter((o) => o?.n?.i >= 90);
  assert.deepEqual(gente.map((o) => [o.x, o.y]), [[11, 6], [13, 7]]);
  // ALAINA mira hacia abajo y ve a un paso
  c.cola.length = 0;
  assert.equal(pisar(c, 11, 7), true);
  assert.match((await c.hasta('dialogo')).textos[0], /ALAINA/);
  assert.equal((await contestar(c, undefined)).t, 'combate');
  assert.deepEqual(j.pelea.b.lados[1].equipo.map((x) => x.nivel), [70, 70, 70]);
  acabar(c);
  assert.match((await siguiente(c)).textos[0], /ALAINA/);
  c.cola.length = 0;
  assert.equal(pisar(c, 11, 7), true); // (y ALFONSI, que mira de lado)
  assert.match((await c.hasta('dialogo')).textos[0], /ALFONSI/);
  await contestar(c, undefined);
  acabar(c);
  await siguiente(c);
  assert.equal(pisar(c, 11, 7), false);
  for (const id of ['26.62', '26.63', '26.64', '26.65']) { v.s.juego.teletransportar(j, id, id === '26.65' ? 12 : 2, id === '26.65' ? 8 : 2, 2); assert.equal(j.partida, p, id); }
  p.t0 = Date.now() - 11 * 60000;
  const premio = d.colina.modos[0].premio, tenia = j.mochila.get(premio) ?? 0;
  c.cola.length = 0;
  f.alHablar(j, v.s.juego.mapas.get('26.65'), 1);
  assert.match((await c.hasta('dialogo')).textos.join(' '), /Tu tiempo: 11:0\d[^]*regalo/);
  assert.deepEqual([j.mochila.get(premio), Math.floor(f.de(j).tiempos[0] / 60000)], [tenia + 1, 11]);
  v.s.juego.teletransportar(j, '26.60', 9, 15, 1); // el ascensor
  assert.equal(j.partida, null);
  assert.deepEqual(j.equipo, antes);
  // hoy ya no hay otro; y perder te regresa
  await sube(0);
  j.partida.t0 = Date.now() - 15 * 60000;
  v.s.juego.teletransportar(j, '26.65', 12, 8, 2);
  c.cola.length = 0;
  f.alHablar(j, v.s.juego.mapas.get('26.65'), 1);
  assert.match((await c.hasta('dialogo')).textos.join(' '), /ya te lo llevaste hoy/);
  assert.equal(Math.floor(f.de(j).tiempos[0] / 60000), 11);
  await sube(2);
  f.alHablar(j, v.s.juego.mapas.get('26.61'), 90);
  await c.hasta('dialogo');
  await contestar(c, undefined);
  acabar(c, false);
  assert.match((await siguiente(c)).textos.join(' '), /otra vez será/);
  assert.deepEqual([j.mapa, j.partida], ['26.60', null]);
  assert.equal(f.alBuscar(j, v.s.juego.mapas.get('26.60'), 8, 10), true);
  const m = await c.hasta('frente', 3000, (x) => x.modo === 'records');
  assert.match(m.tablas[0].filas[0].t, /^11:0\d$/);
  assert.equal(m.tablas[0].titulo, 'NORMAL');
  assert.deepEqual(limpiarFrente(JSON.parse(JSON.stringify(j.cuenta.frente))).tiempos, f.de(j).tiempos);
  await v.cerrar(c);
});
