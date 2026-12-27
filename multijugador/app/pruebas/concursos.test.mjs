// Los CONCURSOS POKéMON y la LICUABAYAS: lo que sale de la ROM, las reglas de la función y todo jugado con el servidor
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionViva, datos, especie } from './regionViva.mjs';
import { leerHallazgos } from '../servidor/servidor.mjs';
import { Exhibicion, primeraVotacion } from '../servidor/concursos/exhibicion.mjs';
import { validarEquipo, Azar } from '../servidor/combate/pokemon.mjs';
import { Licuadora, licuar, mezclar, comer, gustos, colorCubo, LICUA, CATEGORIAS } from '../publico/concursoReglas.js';
import { NATURALEZAS } from '../publico/crecimiento.js';

const hoenn = regionViva('hoenn'), sin = hoenn.sin;
test.after(() => hoenn.s?.cerrar?.());
const R = sin ? null : leerHallazgos(new URL('../datos/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')).concursos;
const mov = (n) => datos.idMov(n), azarFijo = (n) => n - 1;

test('de la ROM: concursantes, efectos, combos, BAYAS y lo que dice cada quien', { skip: sin }, () => {
  assert.equal(R.rivales.length, 96);
  for (const r of R.rivales) assert.ok(datos.especie(r.sp) && r.movs.every((m) => datos.mov(m)) && r.c.length === 5, r.n);
  assert.equal(R.efectos.length, 48);
  assert.ok(R.efectos.every((e) => e.a > 0 && e.d.length > 10));
  assert.deepEqual(R.movs[mov('Surf')].slice(0, 2).at(1), 1, 'SURF es de BELLEZA');
  const [, , danza] = R.movs[mov('Rain Dance')];
  assert.ok(danza && R.movs[mov('Thunder')].slice(3).includes(danza), 'DANZA LLUVIA y TRUENO son un combo');
  assert.equal(R.sabores.length - 1, 67);
  const textos = JSON.stringify([R.recepcion, R.pintor, R.museo, R.marcos, R.fans, R.licuan, R.presenta]);
  assert.doesNotMatch(textos, /\?\?\?|\[\]|\bcable|""/);
  assert.equal(R.recepcion.info.length, 3);
});

test('la primera votación, los combos, repetir y el público', { skip: sin }, () => {
  assert.equal(primeraVotacion(0, [100, 40, 0, 0, 20], 10), 135);
  assert.equal(primeraVotacion(0, [100, 40, 0, 0, 20], 10, 0), 155, 'con el PAÑUELO de su color');
  const nada = [0, 0, 0, 0, 0], q = (...m) => ({ n: 'A', movs: m.map(mov), c: nada, l: 0 });
  // DANZA LLUVIA y luego TRUENO: el JUEZ se fija y el combo vale doble
  const nueva = (k, ...p) => new Exhibicion({ k, participantes: p, reglas: R, nombreMov: (m) => datos.nombreMov(m), azar: azarFijo });
  const e = nueva(1, q('Rain Dance', 'Thunder'), q('Splash'), q('Splash'), q('Splash'));
  e.orden = [0, 1, 2, 3];
  let pasos = e.jugar([0, 0, 0, 0]);
  assert.equal(e.p[0].atento, true);
  assert.ok(pasos.every((p) => p.t && p.ap.length === 4), 'cada paso trae la foto de todos');
  const [ef, cat] = R.movs[mov('Thunder')], base = R.efectos[ef].a;
  e.orden = [0, 1, 2, 3];
  e.publico = 0;
  pasos = e.jugar([1, 0, 0, 0]);
  assert.ok(e.p[0].ap >= base * 2 + (cat === 1 ? 0 : -20), `${e.p[0].ap}`);
  assert.match(pasos.map((p) => p.t).join(' '), /combo/i);
  // repetir cansa al JUEZ, cada vez más
  const r = nueva(2, q('Tackle'), q('Splash'), q('Splash'), q('Splash')), saca = [];
  for (let t = 0; t < 3; t++) { r.orden = [0, 1, 2, 3]; r.jugar([0, 0, 0, 0]); saca.push(r.p[0].ap); }
  assert.ok(saca[0] > saca[1] && saca[1] > saca[2], saca.join());
  // el público: a los cinco de su categoría, se entrega (+60) y vuelve a empezar
  const liso = R.movs.findIndex((m, id) => id && m[0] === 0 && m[1] === 1 && !m[2]);
  assert.ok(liso > 0);
  const l = { n: 'A', movs: [liso], c: nada, l: 0 }, s = nueva(1, l, l, l, l);
  s.publico = 4; s.orden = [0, 1, 2, 3];
  s.jugar([0, 0, 0, 0]);
  assert.equal(s.p[0].ap - s.p[1].ap, 50);
  assert.equal(s.publico, 3);
});

test('todos los efectos se juegan sin romperse y nadie se queda sin turno', { skip: sin }, () => {
  const suerte = new Azar(7), azar = (n) => suerte.entero(n);
  const vistos = new Set();
  for (let v = 0; v < 400; v++) {
    const k = v % 5, participantes = Array.from({ length: 4 }, (_, i) => {
      const movs = Array.from({ length: 4 }, () => 1 + azar(R.movs.length - 1));
      return { n: `P${i}`, movs, c: [1, 2, 3, 4, 5].map(() => azar(256)), l: azar(256), nivel: azar(4) };
    });
    const e = new Exhibicion({ k, participantes, reglas: R, nombreMov: String, azar });
    while (!e.acabo) {
      const el = e.p.map((q) => (azar(2) ? e.elige(q.i) : azar(4)));
      e.p.forEach((q, i) => { if (e.puede(i)) vistos.add(e.efecto(q.movs[el[i]])); });
      const pasos = e.jugar(el);
      assert.ok(pasos.length >= 4 && pasos.every((p) => typeof p.t === 'string' && p.t && !/\{|undefined/.test(p.t) && p.ap.every(Number.isInteger) && p.p >= 0 && p.p <= 5), JSON.stringify(pasos.find((p) => /\{|undefined/.test(p.t))));
      assert.deepEqual([...e.orden].sort(), [0, 1, 2, 3]);
    }
    const f = e.resultado();
    assert.ok(f[0].total >= f[3].total && f.every((q) => Number.isInteger(q.total)));
  }
  assert.equal(vistos.size, new Set(R.movs.slice(1).map((m) => m[0])).size, 'salieron todos los que tiene algún movimiento');
});

test('los POKéCUBOS: la mezcla, los gustos y el brillo', { skip: sin }, () => {
  const [zreza, atania, meloc] = [R.sabores[1], R.sabores[2], R.sabores[3]];
  const c = mezclar([zreza, meloc], false, 100, azarFijo);
  assert.ok(c.f[0] > 0 && c.f[2] > 0 && !c.f[1], JSON.stringify(c));
  assert.ok(mezclar([zreza, meloc], false, 110, azarFijo).f[0] >= c.f[0]);
  const n = mezclar([atania, atania], true, 50, azarFijo);
  assert.equal(colorCubo(n).nombre, 'NEGRO');
  assert.deepEqual(gustos(NATURALEZAS.indexOf('Firme')), { gusta: 0, disgusta: 1 });
  assert.deepEqual(gustos(NATURALEZAS.indexOf('Seria')), { gusta: -1, disgusta: -1 });
  const come = comer([0, 0, 0, 0, 0, 0], NATURALEZAS.indexOf('Firme'), { f: [20, 20, 0, 0, 0], t: 15 });
  assert.deepEqual(come, [22, 18, 0, 0, 0, 15]);
  assert.equal(comer([0, 0, 0, 0, 0, 255], 0, { f: [20, 0, 0, 0, 0], t: 1 }), null);
  // la condición se guarda con el POKéMON, y lo que no tiene forma, no
  const set = { especie: especie('Pikachu'), nivel: 20, movimientos: [mov('Thunder Shock')], habilidad: 0 };
  assert.deepEqual(validarEquipo(datos, [{ ...set, cc: come, ci: [1, 0, 0, 0, 0, 0] }]).equipo[0].cc, come);
  assert.equal(validarEquipo(datos, [{ ...set, cc: [999, 0, 0, 0, 0, 0], ci: 'x' }]).equipo[0].cc, undefined);
});

test('la LICUABAYAS: quien le atina llega a más vueltas, y aquí y allá sale lo mismo', () => {
  const suertes = [Array(50).fill([1, 0, 1, 2]).flat(), Array(50).fill([0, 1]).flat()];
  const juega = (tino) => { // toca cuando la flecha está cerca
    const l = new Licuadora(suertes), toques = [];
    let antes = -1000;
    while (!l.acabo) {
      const ms = l.ms + LICUA.paso, d = Math.min(l.ang, 360 - l.ang);
      if (tino && d <= LICUA.perfecto && ms - antes >= 200) { toques.push(ms); antes = ms; l.tocar(ms); } else l.avanzar(ms);
    }
    return { toques, max: l.max, ms: l.ms };
  };
  const bien = juega(true), nada = juega(false), otra = licuar(suertes, bien.toques);
  assert.ok(bien.max > nada.max + 15, `${bien.max} ${nada.max}`);
  assert.ok(bien.ms < nada.ms && bien.ms > 5000);
  assert.equal(otra.rpm, Math.round(bien.max * 100) / 100);
  assert.equal(otra.golpes[2], bien.toques.length);
  assert.ok(licuar(suertes, Array.from({ length: 600 }, (_, k) => k * 85)).rpm < bien.max, 'a lo loco no conviene');
});

// Contesta lo que siga: cada opción es el número de la respuesta; lo que no pregunta se cierra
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
async function juega(c) {
  const m = await c.hasta('concurso', 5000, (x) => x.fase === 'empieza');
  assert.equal(m.p.length, 4);
  assert.equal(m.movs.length, c.j.concurso.ex.p[m.yo].movs.length);
  for (let t = 0; ; t++) {
    c.enviar({ t: 'concurso', accion: 'elige', m: t % m.movs.length, turno: t });
    const r = await c.hasta('concurso', 5000, (x) => x.fase === 'turno' || x.fase === 'fin');
    assert.ok(r.pasos.length >= 4);
    if (r.fase === 'fin') { assert.equal(t, 4); return { ...r, yo: m.yo }; }
    assert.equal(r.turno, t + 1);
  }
}

test('un concurso de principio a fin: TUBO, nivel, categoría, CINTA, EXPERTO, retrato y museo', { skip: sin }, async () => {
  const v = hoenn; if (!v.s) await v.abrir();
  const c = await v.conectar('Concursante'), { j } = c, { s, h } = v;
  libre(v, c);
  j.equipo = []; h.darPokemon(j, 'Milotic', 50);
  j.equipo[0] = { ...j.equipo[0], cc: [255, 255, 255, 255, 255, 255], movimientos: [mov('Surf'), mov('Ice Beam')].filter((m) => datos.aprende[especie('Milotic')].has(m)) };
  const recepcion = async (...o) => { await new Promise((ok) => setTimeout(ok, 60)); await v.pararse(c, '13.4', 14, 4, 2); assert.equal(s.juego.concursos.hablar(j, 1), true); return habla(c, ...o); };
  // el nivel ALTO pide haber ganado el NORMAL
  let d = await recepcion(0, 1, 1, 0, -1);
  assert.match(d.join(' '), /TUBO/);
  assert.match(d.join(' '), /no está cualificado/);
  assert.equal(j.cuenta.concursos.tubo, true);
  c.enviar({ t: 'historia_seguir', opcion: 1 });
  c.cola.length = 0;
  const gana = async (rango) => {
    d = await recepcion(0, rango, 1, 0);
    c.enviar({ t: 'historia_seguir' });
    for (let k = 0; k < 40 && !j.concurso; k++) await new Promise((ok) => setTimeout(ok, 20));
    assert.ok(j.concurso, d.join(' '));
    j.concurso.ex.p[3].r1 = 5000; // seguro que gana
    c.enviar({ t: 'paso', x: j.x + 1, y: j.y, dir: 4 });
    const r = await juega(c);
    assert.equal(r.resultado[0].i, r.yo);
    assert.match(r.gana, /CONCURSO|entrada n\.º 4/);
    c.enviar({ t: 'concurso', accion: 'cerrar' });
    await c.hasta('concurso', 3000, (x) => x.fase === 'nada');
    return c.hasta('dialogo');
  };
  const x = j.x;
  let fin = await gana(0);
  assert.equal(j.x, x, 'en plena función no se camina');
  assert.match(fin.textos.join(' '), /CINTA de BELLEZA/);
  assert.deepEqual(j.equipo[0].ci, [0, 1, 0, 0, 0, 0]);
  c.enviar({ t: 'historia_seguir' });
  await gana(1); c.enviar({ t: 'historia_seguir' });
  await gana(2); c.enviar({ t: 'historia_seguir' });
  fin = await gana(3);
  assert.equal(j.equipo[0].ci[1], 4);
  assert.match(fin.textos.join(' '), /Lujo Ball/i);
  assert.equal(j.mochila.get(datos.idObj('Luxury Ball')), 1);
  // el pintor: ¿lo lleva al museo?
  c.enviar({ t: 'historia_seguir' });
  d = await habla(c, 0);
  assert.match(d.join(' '), /retrato/);
  const toma = await c.hasta('dialogo');
  assert.match(toma.textos.join(' '), /CINTA/);
  assert.equal(j.equipo[0].ci[5], 1);
  assert.equal(j.cuenta.concursos.cuadros[1].ent, 'Concursante');
  // el museo: el marco azul ya tiene su cuadro y el rojo no; con los cinco, SMEARGLE
  await v.pararse(c, '13.3', 19, 7, 2);
  c.enviar({ t: 'buscar' });
  assert.match((await c.hasta('dialogo')).textos[0], /cuadro/);
  c.enviar({ t: 'historia_seguir' });
  assert.equal((await c.hasta('concurso')).sp, especie('Milotic'));
  await v.pararse(c, '13.3', 10, 7, 2);
  c.enviar({ t: 'buscar' });
  assert.match((await c.hasta('dialogo')).textos[0], /marco con motivos rojos/);
  j.cuenta.concursos.cuadros = CATEGORIAS.map(() => ({ sp: especie('Milotic'), n: 'M', ent: 'C' }));
  s.juego.concursos.hablar(j, 1);
  await habla(c);
  assert.equal(j.equipo[1].especie, especie('Smeargle'));
  // el PRESIDENTE del CLUB de FANS da un PAÑUELO por cada categoría que brilla
  await v.pararse(c, '9.6', 4, 5, 2);
  s.juego.concursos.hablar(j, 5);
  assert.match((await habla(c)).join(' '), /PAÑUELO ROJO|Pañuelo Rojo/);
  assert.equal(j.mochila.get(datos.idObj('Red Scarf')), 1);
});

test('con amigos: se esperan en el mostrador, eligen a la vez y uno que se va no deja colgados a los demás', { skip: sin }, async () => {
  const v = hoenn; if (!v.s) await v.abrir();
  const [a, b] = [await v.conectar('Amiga'), await v.conectar('Amigo')], { s, h } = v;
  for (const c of [a, b]) { libre(v, c); c.j.equipo = []; h.darPokemon(c.j, 'Pikachu', 30); c.j.cuenta.concursos = { tubo: true }; await v.pararse(c, '13.4', c === a ? 15 : 16, 4, 2); }
  for (const c of [a, b]) { s.juego.concursos.hablar(c.j, 2); await habla(c, 0, 3, 0); }
  const sala = await b.hasta('concurso', 3000, (m) => m.fase === 'sala' && m.gente.length === 2);
  assert.deepEqual([sala.gente, sala.mia], [['Amiga', 'Amigo'], false]);
  a.enviar({ t: 'concurso', accion: 'ya' });
  const [ma, mb] = [await a.hasta('concurso', 3000, (m) => m.fase === 'empieza'), await b.hasta('concurso', 3000, (m) => m.fase === 'empieza')];
  assert.deepEqual([ma.yo, mb.yo, ma.p[3].ent], [2, 3, 'Amigo']);
  a.enviar({ t: 'concurso', accion: 'elige', m: 0, turno: 0 });
  await new Promise((ok) => setTimeout(ok, 150));
  assert.equal(a.j.concurso.ex.turno, 0, 'espera al otro');
  b.enviar({ t: 'concurso', accion: 'elige', m: 0, turno: 0 });
  await a.hasta('concurso', 3000, (m) => m.fase === 'turno');
  a.enviar({ t: 'concurso', accion: 'elige', m: 0, turno: 1 });
  b.enviar({ t: 'concurso', accion: 'salir' });
  assert.equal((await a.hasta('concurso', 3000, (m) => m.fase === 'turno')).turno, 2);
  assert.equal(b.j.concurso, null);
  a.enviar({ t: 'concurso', accion: 'salir' });
  await a.hasta('concurso', 3000, (m) => m.fase === 'nada');
  assert.equal(s.juego.concursos.vivos.size, 0);
});

test('licuar: la BAYA se gasta, sale un POKéCUBO y se le da a un POKéMON', { skip: sin }, async () => {
  const v = hoenn; if (!v.s) await v.abrir();
  const c = await v.conectar('Licuadora'), { j } = c, { s, h } = v;
  libre(v, c);
  j.equipo = []; h.darPokemon(j, 'Pikachu', 30);
  const baya = datos.idObj('Cheri Berry');
  await v.pararse(c, '13.4', 23, 10, 2);
  c.enviar({ t: 'buscar' });
  assert.match((await c.hasta('dialogo')).textos[0], /hace falta un TUBO/);
  j.cuenta.concursos = { tubo: true };
  c.enviar({ t: 'buscar' });
  assert.match((await habla(c, 0)).join(' '), /licuar/);
  assert.match((await c.hasta('dialogo')).textos[0], /no tienes ninguna BAYA/);
  j.mochila.set(baya, 2);
  c.enviar({ t: 'buscar' });
  await habla(c, 0, 1);
  c.enviar({ t: 'historia_seguir' });
  await c.hasta('dialogo').then(() => c.enviar({ t: 'historia_seguir' })).catch(() => {});
  const m = await c.hasta('licua', 3000, (x) => x.fase === 'elige');
  assert.deepEqual([m.con, m.bayas[0].slice(0, 2)], ['tres', [baya, 2]]);
  c.enviar({ t: 'licua', accion: 'baya', obj: baya });
  const g = await c.hasta('licua', 3000, (x) => x.fase === 'gira');
  assert.equal(g.otros.length, 3);
  assert.ok(new Set([baya, ...g.otros.map((o) => o.obj)]).size === 4, 'ninguna repetida');
  assert.equal(j.mochila.get(baya), 1);
  j.licua.juego.desde -= 60000;
  c.enviar({ t: 'licua', accion: 'fin', toques: [] });
  const f = await c.hasta('licua', 3000, (x) => x.fase === 'cubo');
  assert.ok(f.cubo.f.some(Boolean));
  assert.equal(j.cuenta.concursos.cubos.length, 1);
  c.enviar({ t: 'concurso', accion: 'dar', i: 0, c: 0 });
  assert.match((await c.hasta('cubos', 3000, (x) => x.dice)).dice, /se comió/);
  assert.ok(j.equipo[0].cc.some(Boolean));
  assert.equal(j.cuenta.concursos.cubos.length, 0);
});
