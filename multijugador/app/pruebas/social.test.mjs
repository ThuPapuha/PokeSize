// Pruebas de lo social del MMO: amigos (solo cuentas), la Pokédex que se guarda en la cuenta y el comercio
// de Pokémon entre dos jugadores (con las evoluciones por intercambio de la ROM).
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { Cuentas } from '../servidor/cuentas.mjs';
import { crearServidor, PROTOCOLO } from '../servidor/servidor.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const datos = cargarDatos(path.join(AQUI, '..', 'datos', 'combate'));
const sin = datos ? false : 'faltan datos/combate (corre el extractor con tu ROM)';
const sp = (n) => datos.especies.findIndex((e) => e?.n === n && e.sel);
const ob = (n) => datos.idObj(n);
const set = (especie, extra = {}) => ({ especie: sp(especie), nivel: 40, movimientos: datos.reglas.ultimos(sp(especie), 40).slice(0, 1), habilidad: 0, objeto: 0, ...extra });

function mapaDePrueba() {
  const ancho = 10, alto = 10, celdas = [];
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) celdas.push(x === 0 || y === 0 || x === 9 || y === 9 ? (1 << 4) | 3 : 3);
  return { id: '9.7', nombre: 'Plaza Prueba', ancho, alto, margen: 8, celdas, puertas: [], inicio: [4, 4] };
}

let s, puerto, cuentas;
const pases = {};
before(async () => {
  if (sin) return;
  cuentas = new Cuentas({ scryptOpciones: { N: 1024, r: 8, p: 1 } });
  for (const [k, n] of ['Ana', 'Beto', 'Caro'].entries()) {
    const r = await cuentas.crear(n, 'secreto1', { base: 'chica', colores: {} }, `10.0.0.${k + 1}`);
    pases[n] = r.token;
  }
  s = crearServidor({ puerto: 0, host: '127.0.0.1', mapa: mapaDePrueba(), max: 8, personajes: ['chica'], cuentas, combate: datos, log: () => {} });
  puerto = await s.escuchar();
});
after(() => s?.cerrar());
const abiertos = new Set();
afterEach(async () => {
  cuentas?.porIp.clear(); // Cada caso usa la misma IP local y prueba un flujo independiente.
  for (const c of [...abiertos]) { c.ws.close(); await c.cerrado; }
  await new Promise((ok) => setTimeout(ok, 30));
});

async function entrar(nombre, { invitado = false } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${puerto}/ws`);
  const cola = [], esperas = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const w = esperas.shift(); if (w) w(m); else cola.push(m); };
  const cerrado = new Promise((ok) => ws.addEventListener('close', ok));
  await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
  const c = {
    ws, cerrado, cola,
    enviar: (m) => ws.send(JSON.stringify(m)),
    recibir: (ms = 3000) => (cola.length ? Promise.resolve(cola.shift()) : new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error('no llegó ningún mensaje')), ms);
      esperas.push((m) => { clearTimeout(t); ok(m); });
    })),
    async hasta(tipo, ms = 3000, cumple = () => true) { for (;;) { const m = await this.recibir(ms); if (m.t === tipo && cumple(m)) return m; } },
  };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  c.enviar(invitado ? { t: 'hola', v: PROTOCOLO, nombre, personaje: 'chica' } : { t: 'hola', v: PROTOCOLO, modo: 'pase', pase: pases[nombre] });
  c.yo = await c.hasta('bienvenida');
  return c;
}

test('amigos: pedir, aceptar, ver conectado y quitar; los invitados no tienen', { skip: sin }, async () => {
  const a = await entrar('Ana'), b = await entrar('Beto');
  a.enviar({ t: 'amigo_pedir', nombre: 'beto' }); // sin importar mayúsculas
  const pide = await b.hasta('amigos');
  assert.deepEqual(pide.solicitudes, ['Ana']);
  b.enviar({ t: 'amigo_responder', nombre: 'Ana', si: true });
  const lb = await b.hasta('amigos', 3000, (m) => m.amigos.length === 1);
  assert.equal(lb.amigos[0].nombre, 'Ana');
  assert.equal(lb.amigos[0].conectado, true);
  assert.equal(lb.amigos[0].id, a.yo.id);
  assert.deepEqual(lb.solicitudes, []);
  a.enviar({ t: 'amigos' });
  const la = await a.hasta('amigos', 3000, (m) => m.amigos.length === 1);
  assert.equal(la.amigos[0].nombre, 'Beto');
  assert.deepEqual(cuentas.cuenta('Ana').amigos, ['Beto']);
  // errores
  a.enviar({ t: 'amigo_pedir', nombre: 'Ana' });
  assert.match((await a.hasta('error')).texto, /a ti mismo/);
  a.enviar({ t: 'amigo_pedir', nombre: 'Nadie' });
  assert.match((await a.hasta('error')).texto, /ninguna cuenta/);
  a.enviar({ t: 'amigo_pedir', nombre: { $ne: 1 } });
  assert.equal((await a.hasta('error')).codigo, 'amigo');
  const inv = await entrar('Mirón', { invitado: true });
  inv.enviar({ t: 'amigos' });
  assert.equal((await inv.hasta('amigos')).invitado, true);
  inv.enviar({ t: 'amigo_pedir', nombre: 'Ana' });
  assert.equal((await inv.hasta('error')).codigo, 'invitado');
  // quitar
  a.enviar({ t: 'amigo_quitar', nombre: 'Beto' });
  assert.deepEqual((await a.hasta('amigos', 3000, (m) => m.amigos.length === 0)).amigos, []);
  assert.deepEqual(cuentas.cuenta('Beto').amigos, []);
});

test('perfiles: equipo público sin datos privados, propio y de otros jugadores', { skip: sin }, async () => {
  const a = await entrar('Ana'), b = await entrar('Beto');
  const otro = s.juego.jugadores.get(b.yo.id);
  otro.equipo = [set('Pikachu', { shiny: true, objeto: ob('Leftovers') })];
  otro.historia = { cap: 2, medallas: [1, 2] };
  a.enviar({ t: 'amigos' });
  assert.ok((await a.hasta('amigos')).otros.includes('Beto'));
  a.enviar({ t: 'perfil', nombre: 'Beto' });
  const perfil = await a.hasta('perfil');
  assert.equal(perfil.medallas, 2);
  assert.deepEqual(perfil.equipo, [{ especie: sp('Pikachu'), nivel: 40, shiny: true }]);
  assert.ok(!('cuenta' in perfil || 'caja' in perfil || 'dinero' in perfil));
  a.enviar({ t: 'perfil', yo: true });
  assert.equal((await a.hasta('perfil')).nombre, 'Ana');
  a.enviar({ t: 'perfil', nombre: 'Caro' });
  assert.equal((await a.hasta('error')).codigo, 'amigo');
  otro.historia = null;
  const cuenta = cuentas.cuenta('Ana');
  cuenta.amigos.push('Caro');
  try {
    a.enviar({ t: 'perfil', nombre: 'Caro' });
    const sinConexion = await a.hasta('perfil');
    assert.equal(sinConexion.nombre, 'Caro');
    assert.equal(sinConexion.conectado, false);
  } finally { cuenta.amigos.pop(); }
});

test('conectados: la lista para comerciar no te incluye', { skip: sin }, async () => {
  const a = await entrar('Ana'), b = await entrar('Beto');
  a.enviar({ t: 'conectados' });
  const l = await a.hasta('conectados');
  assert.deepEqual(l.lista.map((o) => o.nombre), ['Beto']);
  assert.equal(l.lista[0].id, b.yo.id);
  assert.equal(l.lista[0].cuenta, true);
  assert.equal(l.lista[0].lugar, 'Plaza Prueba');
});

for (const destino of ['equipo', 'caja', 'cambio']) {
  test(`intercambio desde la PC con ${destino}`, { skip: sin }, async () => {
    const a = await entrar('Ana'), b = await entrar('Beto');
    const ja = s.juego.jugadores.get(a.yo.id), jb = s.juego.jugadores.get(b.yo.id);
    ja.equipo = Array.from({ length: 6 }, () => set('Pikachu'));
    ja.caja = [...ja.equipo, set('Machoke')];
    jb.equipo = [set('Lapras')];
    jb.caja = [set('Pikachu')];
    a.enviar({ t: 'trato_pedir', id: b.yo.id });
    await b.hasta('trato_pide');
    b.enviar({ t: 'trato_responder', id: a.yo.id, si: true });
    await a.hasta('trato');
    a.enviar({ t: 'trato_ofrecer', de: 'caja', i: 7 });
    await a.hasta('error');
    a.enviar({ t: 'trato_ofrecer', de: 'caja', i: 6 });
    const de = destino === 'caja' ? 'caja' : 'equipo';
    b.enviar({ t: 'trato_ofrecer', de, i: 0 });
    const m = await a.hasta('trato', 3000, m => m.ofertas.every(Boolean));
    assert.equal(m.ofertas[0].de, 'caja');
    a.enviar({ t: 'trato_confirmar' });
    await b.hasta('trato', 3000, m => m.ok[0]);
    if (destino === 'cambio') ja.caja[6].nivel++;
    b.enviar({ t: 'trato_confirmar' });
    if (destino === 'cambio') {
      await a.hasta('trato', 3000, m => m.estado === 'cerrado');
      assert.equal(ja.caja[6].especie, sp('Machoke'));
      assert.equal(jb.equipo[0].especie, sp('Lapras'));
      return;
    }
    const ea = await a.hasta('equipo_ok'), eb = await b.hasta('equipo_ok');
    assert.equal(ea.equipo.length, 6);
    assert.equal(ea.caja.length, 7);
    assert.equal(ea.caja[6].especie, sp(de === 'caja' ? 'Pikachu' : 'Lapras'));
    assert.equal(eb[de][0].especie, sp('Machamp'));
  });
}

test('comercio: ofrecer, confirmar los dos, evolución por intercambio y Pokédex en la cuenta', { skip: sin }, async () => {
  const a = await entrar('Ana'), b = await entrar('Beto');
  a.enviar({ t: 'equipo', equipo: [set('Machoke'), set('Pikachu')] });
  await a.hasta('equipo_ok');
  b.enviar({ t: 'equipo', equipo: [set('Lapras', { naturaleza: 15, evs: [0, 0, 0, 252, 0, 4] })] });
  await b.hasta('equipo_ok');
  // pedir y aceptar
  a.enviar({ t: 'trato_pedir', id: b.yo.id });
  const pide = await b.hasta('trato_pide');
  assert.equal(pide.nombre, 'Ana');
  b.enviar({ t: 'trato_responder', id: a.yo.id, si: true });
  const abierto = await a.hasta('trato');
  assert.equal(abierto.estado, 'abierto');
  assert.equal(abierto.con.nombre, 'Beto');
  // mientras comercian no se cambia el equipo
  a.enviar({ t: 'equipo', equipo: [set('Pikachu')] });
  await a.hasta('error');
  // confirmar sin las dos ofertas no sirve
  a.enviar({ t: 'trato_confirmar' });
  assert.match((await a.hasta('error')).texto, /Los dos/);
  a.enviar({ t: 'trato_ofrecer', i: 0 });
  b.enviar({ t: 'trato_ofrecer', i: 0 });
  const ofertas = await a.hasta('trato', 3000, (m) => m.ofertas[0] && m.ofertas[1]);
  assert.equal(ofertas.ofertas[1].set.especie, sp('Lapras'));
  a.enviar({ t: 'trato_confirmar' });
  await b.hasta('trato', 3000, (m) => m.ok[0] === true);
  b.enviar({ t: 'trato_confirmar' });
  const ea = await a.hasta('equipo_ok'), eb = await b.hasta('equipo_ok');
  assert.equal(ea.desde, 'comercio');
  assert.equal(ea.equipo[0].especie, sp('Lapras'));
  assert.equal(ea.equipo[0].naturaleza, 15, 'el Pokémon llega con su naturaleza y EV');
  assert.deepEqual(ea.equipo[0].evs, [0, 0, 0, 252, 0, 4]);
  assert.equal(ea.equipo[1].especie, sp('Pikachu'));
  assert.equal(eb.equipo[0].especie, sp('Machamp'), 'Machoke evoluciona al intercambiarlo');
  assert.equal((await b.hasta('trato')).estado, 'hecho');
  // la Pokédex: Beto vio a Machoke y atrapó a Machamp; queda guardada en la cuenta
  b.enviar({ t: 'dex' });
  const dex = await b.hasta('dex');
  assert.ok(dex.atrapados.includes(sp('Machamp')));
  assert.ok(dex.vistos.includes(sp('Machoke')) || dex.atrapados.includes(sp('Machoke')));
  assert.equal(typeof cuentas.cuenta('Beto').dex?.a, 'string');
  b.ws.close(); await b.cerrado;
  const b2 = await entrar('Beto');
  b2.enviar({ t: 'dex' });
  assert.ok((await b2.hasta('dex')).atrapados.includes(sp('Machamp')), 'al volver a entrar sigue ahí');
});

test('comercio: rechazar, cancelar y nadie ofrece lo que no tiene', { skip: sin }, async () => {
  // como invitados (con cuenta, la misma IP tiene un límite de entradas por minuto)
  const a = await entrar('Dani', { invitado: true }), b = await entrar('Eva', { invitado: true });
  a.enviar({ t: 'trato_pedir', id: b.yo.id });
  await b.hasta('trato_pide');
  b.enviar({ t: 'trato_responder', id: a.yo.id, si: false });
  assert.match((await a.hasta('aviso', 3000, (m) => /no quiso/.test(m.texto))).texto, /Eva/);
  // pedir otra vez, abrir y cancelar
  a.enviar({ t: 'trato_pedir', id: b.yo.id });
  await b.hasta('trato_pide');
  b.enviar({ t: 'trato_responder', id: a.yo.id, si: true });
  await a.hasta('trato');
  a.enviar({ t: 'trato_ofrecer', i: 6 });
  assert.match((await a.hasta('error')).texto, /no está en tu equipo/);
  a.enviar({ t: 'trato_ofrecer', i: '0' });
  await a.hasta('error');
  b.enviar({ t: 'trato_cancelar' });
  const fin = await a.hasta('trato', 3000, (m) => m.estado === 'cerrado');
  assert.match(fin.texto, /canceló/);
  // a uno mismo o a alguien que no está
  a.enviar({ t: 'trato_pedir', id: a.yo.id });
  await a.hasta('error');
  a.enviar({ t: 'trato_pedir', id: 99999 });
  await a.hasta('error');
});

test('comercio: si uno se desconecta a media negociación, se cierra', { skip: sin }, async () => {
  const a = await entrar('Fede', { invitado: true }), b = await entrar('Gina', { invitado: true });
  a.enviar({ t: 'trato_pedir', id: b.yo.id });
  await b.hasta('trato_pide');
  b.enviar({ t: 'trato_responder', id: a.yo.id, si: true });
  await a.hasta('trato');
  b.ws.close(); await b.cerrado;
  assert.equal((await a.hasta('trato', 3000, (m) => m.estado === 'cerrado')).estado, 'cerrado');
  // y Ana puede volver a cambiar su equipo
  a.enviar({ t: 'equipo', equipo: [set('Pikachu')] });
  assert.equal((await a.hasta('equipo_ok')).equipo.length, 1);
});

test('intercambio de historia desde una medalla de ambos, cancelable antes de aceptar', {skip:sin}, async t => {
  const a = await entrar('Ana'), b = await entrar('Beto');
  const juego = s.juego, anterior = juego.enHistoria;
  juego.enHistoria = () => true;
  t.after(() => {
    juego.enHistoria = anterior;
    for (const n of ['Ana','Beto']) { delete cuentas.cuenta(n).mercado; delete cuentas.cuenta(n).proyectos; }
  });
  cuentas.cuenta('Ana').proyectos = {hoenn:{medallas:[1]}};
  a.enviar({t:'trato_pedir',id:b.yo.id});
  assert.match((await a.hasta('error')).texto,/primera medalla/);
  cuentas.cuenta('Beto').proyectos = {kanto:{medallas:[1]}};
  a.enviar({t:'trato_pedir',id:b.yo.id});
  await b.hasta('trato_pide');
  a.enviar({t:'trato_cancelar',id:b.yo.id});
  assert.equal((await b.hasta('trato_retirado')).id,a.yo.id);
  b.enviar({t:'trato_responder',id:a.yo.id,si:true});
  assert.equal((await b.hasta('error')).codigo,'trato');
  assert.equal(juego.social.tratos.size,0);
});
