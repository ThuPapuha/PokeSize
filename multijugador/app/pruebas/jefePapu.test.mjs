import test from 'node:test';
import assert from 'node:assert/strict';
import { datos, fuerte, regionViva } from './regionViva.mjs';
import { premioPapu, ESPERA_PAPU } from '../servidor/jefePapu.mjs';
import { validarEquipo } from '../servidor/combate/pokemon.mjs';

const v = regionViva('hoenn');
test('Jefe Papu: medallas, derrota, victoria, ticket, captura y revancha', { skip: v.sin }, async t => {
  await v.abrir();
  t.after(async () => { await v.cerrarTodos(); v.s.cerrar(); });
  const c = await v.conectar('Retadora'), j = c.j, juego = v.s.juego;
  fuerte(j);
  const i = await v.irCon(c, 'jefe-papu');
  assert.equal(j.mapa, '24.10');
  const hablar = () => { c.enviar({ t: 'hablar', i }); return c.hasta('dialogo'); };
  const confirmar = () => { c.enviar({ t: 'historia_seguir', opcion: 0 }); return c.hasta('combate'); };
  const acabar = ganador => {
    const p = j.pelea;
    p.b.terminar(ganador, 'debilitados');
    juego.peleas.difundir(p, p.b.sacarEventos());
  };
  const medallas = juego.entrenadores.progreso(j).medallas;
  for (let k = 0; k < 7; k++) medallas.add('Medalla ' + k);
  assert.match((await hablar()).textos.join(' '), /ocho medallas/);
  medallas.add('Medalla 7');
  assert.equal((await hablar()).opciones[0], 'COMBATIR');
  const inicio = await confirmar();
  assert.equal(inicio.npc.personaje, 'papuha');
  const b = j.pelea.b, rival = b.lados[1];
  assert.deepEqual(rival.equipo.map(p => p.especie), [1237,445,321,635,598,149]);
  for (const p of rival.equipo) {
    assert.equal(p.nivel, 100);
    assert.deepEqual(p.ivs, [31, 31, 31, 31, 31, 31]);
    assert.deepEqual([...p.evs].sort((a, b) => b - a), [252, 252, 4, 0, 0, 0]);
  }
  assert.ok(rival.equipo[2].shiny);
  assert.equal(b.puedeMega(rival.equipo[1]).especie, 940);
  assert.equal(rival.trucos[1], 'mega');
  b.cambiar(1, 1);
  b.decidirIA(1);
  assert.equal(rival.eleccion.mega, true);
  b.megaevolucionar(rival.equipo[1]);
  assert.equal(rival.equipo[1].especie, 940);
  assert.equal(rival.equipo[1].nivel, 100);
  assert.ok(validarEquipo(datos, [{ ...j.equipo[0], nivel: 120 }]).error);
  acabar(1);
  assert.ok(!j.cuenta.jefePapu);
  await hablar();
  await confirmar();
  const antes = j.dinero, ahora = Date.now();
  acabar(0);
  assert.match((await c.hasta('dialogo')).textos.join(' '), /evento/);
  const r = j.cuenta.jefePapu, ticket = r.ticket;
  assert.ok(r.hasta >= ahora + ESPERA_PAPU && r.hasta <= Date.now() + ESPERA_PAPU);
  assert.equal(j.dinero, antes + 20000);
  assert.equal(j.mochila.get(ticket.obj), 1);
  assert.equal(juego.mochila.estado(j).ticketPapu.nombre, datos.nombreEspecie(ticket.sp));
  assert.deepEqual((await hablar()).opciones, ['CANJEAR TICKET', 'SALIR']);
  await confirmar();
  assert.equal(j.pelea.b.activo(1).especie, ticket.sp);
  acabar(0);
  assert.ok(r.ticket);
  const master = datos.idObj('Master Ball');
  j.mochila.set(master, 1);
  await hablar();
  await confirmar();
  c.enviar({ t: 'accion', a: { tipo: 'objeto', obj: master } });
  assert.equal((await c.hasta('combate_fin')).motivo, 'captura');
  assert.equal(j.caja.at(-1).especie, ticket.sp);
  assert.ok(!r.ticket && !j.mochila.has(ticket.obj));
  assert.ok(!(await hablar()).opciones);
  r.hasta = Date.now() - 1;
  assert.equal((await hablar()).opciones[0], 'COMBATIR');
  await confirmar();
  acabar(0);
  await c.hasta('dialogo');
  assert.equal(j.dinero, antes + 40000);
  assert.ok(!j.cuenta.jefePapu.ticket);
  const estado = j.cuenta.jefePapu;
  const obj = datos.idObj('Big Nugget');
  j.mochila.set(obj, 999);
  j.dinero = 999998;
  estado.premio = { obj, n: 10 };
  estado.dinero = 20000;
  await hablar();
  assert.ok(estado.premio);
  assert.equal(estado.dinero, 19999);
  j.mochila.delete(obj);
  j.dinero = 0;
  await hablar();
  assert.equal(j.mochila.get(obj), 10);
  assert.equal(j.dinero, 19999);
  assert.equal(estado.premio, undefined);
  estado.premio = premioPapu(v.h, j, false, () => 0);
  const dragon = estado.premio.set;
  j.caja = Array(120).fill(ticket.set);
  await hablar();
  assert.equal(estado.premio.set, dragon);
  j.caja.pop();
  await hablar();
  assert.equal(j.caja.length, 120);
  assert.deepEqual(j.caja.at(-1), dragon);
  assert.ok(!estado.premio);
  for (let i = 0; i < 5; i++) {
    const premio = premioPapu(v.h, { mochila: new Map() }, true, () => i);
    assert.equal(premio.sp, [249, 250, 386, 380, 381][i]);
    const set = v.h.prepararPokemon(premio.sp, 70);
    assert.ok(set && !validarEquipo(datos, [set]).error);
  }
  const piedras = new Set();
  let total;
  for (let i = 0; i === 0 || i < total; i++) {
    const p = premioPapu(v.h, j, false, n => {
      if (n === 4) return 3;
      total = n;
      return i;
    });
    assert.equal(p.n, 1);
    assert.ok(datos.equipablesSet.has(p.obj));
    assert.ok(datos.especies.some(e => e?.sel && e.t.includes(16) && e.fc?.some(([modo,,obj]) => modo === 11 && obj === p.obj)));
    piedras.add(p.obj);
  }
  assert.equal(piedras.size, total);
  assert.ok(piedras.has(datos.idObj('Garchompite')));
  for (const k of [0,1,2]) for (const max of [true,false]) {
    const p = premioPapu(v.h, j, false, n => n === 4 ? k : max ? n - 1 : 0);
    if (!k) {
      assert.ok(datos.especie(p.set.especie).t.includes(16));
      assert.ok(p.set.ivs.filter(x => x === 31).length >= 3);
    } else {
      assert.equal(p.obj, datos.idObj(k === 1 ? 'Rare Candy' : 'Big Nugget'));
      assert.equal(p.n, k === 1 ? max ? 9 : 5 : max ? 10 : 2);
    }
  }
});
