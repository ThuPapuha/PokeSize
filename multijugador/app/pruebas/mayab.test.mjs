// Pruebas de la historia de Mayab: que el guion y los mapas generados cuadren (cada personaje en su lugar, cada
// combate con un equipo que vale) y jugarla por WebSocket como lo haría el navegador: el inicio, el inicial, un
// combate contra un entrenador, los lugares que todavía no se abren, el colectivo, el modo cooperativo, la caja y
// que el progreso quede en la cuenta. Necesitan los datos sacados de tu ROM (datos/); si no están, se saltan.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { validarEquipo, curvaDe } from '../servidor/combate/pokemon.mjs';
import { Cuentas } from '../servidor/cuentas.mjs';
import { crearServidor, PROTOCOLO } from '../servidor/servidor.mjs';
import { Historia, cargarHistoria } from '../servidor/historia.mjs';
import { celda, puedePisar, cruce, elevacionTras, casillaDeEnfrente } from '../publico/reglas.js';
import { expParaNivel } from '../publico/crecimiento.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DATOS = path.join(AQUI, '..', 'datos');
const HISTORIA = path.join(AQUI, '..', 'historia');
const datos = cargarDatos(path.join(DATOS, 'combate'));
let indice = null;
try { indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')); } catch { /* sin datos */ }
const sin = datos && indice?.mayab ? false : 'faltan datos/ con la región de Mayab (corre el extractor con tu ROM)';
const guion = JSON.parse(fs.readFileSync(path.join(HISTORIA, 'guion.json'), 'utf8'));
const leerMapa = (id) => JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8'));

let s, puerto, cuentas, historia;
const pases = {};
before(async () => {
  if (sin) return;
  cuentas = new Cuentas({ scryptOpciones: { N: 1024, r: 8, p: 1 } });
  // las pruebas entran muchas veces seguidas desde la misma IP: sin el límite de intentos por IP
  const limites = cuentas.limites.bind(cuentas);
  cuentas.limites = (ip) => { const l = limites(ip); l.intentos.tomar = () => true; return l; };
  for (const [k, n] of ['Ana', 'Beto', 'Cata', 'Dani', 'Eli', 'Fede'].entries()) {
    const r = await cuentas.crear(n, 'secreto1', { base: 'chica', colores: {} }, `10.0.1.${k + 1}`);
    pases[n] = r.token;
  }
  const grupo = `${indice.mayab.grupo}.`;
  const mapas = Object.keys(indice.mapas).filter((id) => id.startsWith(grupo)).map(leerMapa);
  historia = cargarHistoria(HISTORIA, indice, DATOS);
  s = crearServidor({
    puerto: 0, host: '127.0.0.1', mapa: mapas.find((m) => m.id === indice.mayab.inicio), mapas, max: 8, personajes: ['chica'],
    cuentas, combate: datos, historia, log: () => {}, opcionesPelea: { encuentro: 0 },
  });
  puerto = await s.escuchar();
});
after(() => s?.cerrar());
const abiertos = new Set();
afterEach(async () => {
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
    recibir: (ms = 4000) => (cola.length ? Promise.resolve(cola.shift()) : new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error('no llegó ningún mensaje')), ms);
      esperas.push((m) => { clearTimeout(t); ok(m); });
    })),
    async hasta(tipo, ms = 4000, cumple = () => true) { for (;;) { const m = await this.recibir(ms); if (m.t === tipo && cumple(m)) return m; } },
  };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  c.enviar(invitado ? { t: 'hola', v: PROTOCOLO, nombre, personaje: 'chica' } : { t: 'hola', v: PROTOCOLO, modo: 'pase', pase: pases[nombre] });
  c.yo = await c.hasta('bienvenida');
  // las pruebas van más rápido que una persona: sin límite de acciones
  const j = s.juego.jugadores.get(c.yo.id);
  for (const k of ['acciones', 'viajes', 'pasos']) j[k].tomar = () => true;
  return c;
}
const jugador = (c) => s.juego.jugadores.get(c.yo.id);

// Dónde pararse para hablar con un personaje de la historia (enfrente y mirándolo) y su número en el mapa
function frente(actor) {
  const a = indice.mayab.actores[actor];
  const m = s.juego.mapas.get(a.mapa);
  const i = m.npcs.findIndex((n) => n?.actor === actor);
  const n = m.npcs[i];
  for (const [dir, dx, dy] of [[2, 0, 1], [1, 0, -1], [3, 1, 0], [4, -1, 0]]) {
    const x = n.x + dx, y = n.y + dy;
    if (celda(m, x, y) !== null && puedePisar(m, x, y, 0) && !s.juego.npcs.en(m, x, y)) return { mapa: a.mapa, x, y, dir, i };
  }
  throw new Error(`no hay por dónde hablarle a ${actor}`);
}

// Lleva al jugador frente al personaje y le habla
async function hablarCon(c, actor) {
  const f = frente(actor), j = jugador(c);
  if (j.mapa !== f.mapa || j.x !== f.x || j.y !== f.y) {
    s.juego.teletransportar(j, f.mapa, f.x, f.y, f.dir);
    await c.hasta('viaje');
  }
  j.dir = f.dir;
  c.enviar({ t: 'hablar', i: f.i });
}

// Un equipo que gana sin dudas (para que los combates de las pruebas no dependan del azar)
function equipoFuerte(j) {
  const h = s.juego.historia;
  j.equipo = j.equipo.map((p) => {
    const sp = p.especie, e = datos.especie(sp);
    return validarEquipo(datos, [{ ...p, nivel: 100, exp: expParaNivel(curvaDe(e), 100), movimientos: h.movsPorNivel(sp, 100) }]).equipo[0];
  });
}

// Juega un combate eligiendo siempre el primer movimiento que se pueda; devuelve el combate_fin
async function pelear(c) {
  const ini = await c.hasta('combate', 6000);
  let pide = ini.pide;
  for (let k = 0; k < 400; k++) {
    if (pide) {
      if (pide.tipo === 'cambio') c.enviar({ t: 'accion', a: { tipo: 'cambio', i: pide.equipo.findIndex((x) => x.ok) } });
      else c.enviar({ t: 'accion', a: { tipo: 'mov', i: pide.movs.findIndex((x) => x.ok) } });
      pide = null;
    }
    const m = await c.recibir(6000);
    if (m.t === 'combate_pide') pide = m.pide;
    if (m.t === 'combate_fin') return { ini, fin: m };
  }
  throw new Error('el combate no terminó');
}

// Deja a j justo antes del paso `id` (todo lo anterior hecho) con un inicial
function ponerEn(j, id) {
  const h = s.juego.historia;
  const paso = h.pasos.get(id);
  j.historia.cap = paso.cap;
  for (const c of h.capitulos) for (const p of c.pasos) {
    if (c.n < paso.cap || (c.n === paso.cap && c.pasos.indexOf(p) < c.pasos.findIndex((q) => q.id === id))) j.historia.hechos.add(p.id);
  }
  if (!j.equipo.length) h.darPokemon(j, 'Treecko', 5);
  j.historia.inicial ??= 'Treecko';
}

// ------------------------------------------------------------ el guion y los mapas cuadran

test('cada combate del guion se arma con un equipo válido para los tres iniciales', { skip: sin }, () => {
  const h = new Historia({ log() {}, enviar() {} }, historia, datos);
  const peleas = [...h.pasos.values()].filter((p) => p.pelea);
  assert.ok(peleas.length >= 40);
  for (const ini of datos ? ['Treecko', 'Fuecoco', 'Quaxly'] : []) {
    assert.notEqual(h.especieDe(ini), undefined, ini);
    for (const p of peleas) {
      const r = h.equipoRival(p.pelea, { historia: { inicial: ini } });
      assert.ok(r, `falta el equipo de ${p.pelea}`);
      assert.equal(r.sets.length, h.rivales.get(p.pelea).equipo.length, `${p.pelea}: faltan Pokémon`);
      assert.equal(validarEquipo(datos, r.sets).error, undefined, p.pelea);
    }
  }
  // el rival lleva el inicial que le gana al tuyo, y evoluciona con el nivel
  const rival = (ini, id) => h.equipoRival(id, { historia: { inicial: ini } }).sets.map((x) => datos.nombreEspecie(x.especie));
  assert.ok(rival('Treecko', 'rival-1').includes('Fuecoco'));
  assert.ok(rival('Quaxly', 'rival-4').includes('Sceptile'));
  // los líderes 5 a 8 y el campeón usan su mecánica con el as; Rayquaza megaevoluciona con Ascenso Draco
  for (const [id, truco] of [['gym-5', 'z'], ['gym-6', 'tera'], ['gym-7', 'dinamax'], ['gym-8', 'mega'], ['campeon', 'mega'], ['mega-rayquaza', 'mega']]) {
    assert.ok(Object.values(h.equipoRival(id, { historia: { inicial: 'Treecko' } }).trucos).includes(truco), id);
  }
  for (const p of h.pasos.values()) if (p.encuentro) assert.notEqual(h.especieDe(p.encuentro.especie), undefined, p.id);
});

test('cada personaje del guion está en su mapa y cada lugar del guion existe', { skip: sin }, () => {
  const lugares = new Set();
  const conActor = new Map();
  for (const id of Object.keys(indice.mapas).filter((k) => k.startsWith(`${indice.mayab.grupo}.`))) {
    const m = leerMapa(id);
    if (m.lugar) lugares.add(m.lugar);
    for (const n of m.npcs) if (n?.actor) conActor.set(n.actor, id);
  }
  for (const a of Object.keys(guion.actores)) {
    assert.ok(indice.mayab.actores[a], `${a} no está en ningún mapa`);
    assert.equal(conActor.get(a), indice.mayab.actores[a].mapa, `${a} no está donde dice el índice`);
  }
  for (const c of guion.capitulos) for (const p of c.pasos) {
    if (p.actor) assert.ok(guion.actores[p.actor], `${p.id}: actor desconocido`);
    if (p.llegar) assert.ok(lugares.has(p.llegar), `${p.id}: no hay mapas de ${p.llegar}`);
    if (p.lleva) assert.ok(indice.mayab.puntos[p.lleva], `${p.id}: no está el punto ${p.lleva}`);
  }
  for (const [id, p] of Object.entries(indice.mayab.paradas)) {
    assert.ok(conActor.has(`parada-${id}`), `no está el chofer de ${id}`);
    assert.ok(fs.existsSync(path.join(DATOS, 'mapas', `${p.mapa}.json`)), `${id}: no está su mapa`);
  }
  assert.ok(guion.capitulos.length >= 16, 'del inicio al postjuego');
});

// La pantalla de iniciales: la página de Mayab y las de Quetzal (por región y por tipo), y para cada inicial el
// rival se lleva el siguiente de su página si es de región (el counter) o un inicial de región cualquiera si es de un
// tipo; todos sus combates se arman con equipos que valen
test('las páginas de iniciales de Quetzal y el rival de cada una', { skip: sin }, () => {
  const h = new Historia({ log() {}, enviar() {} }, historia, datos);
  assert.equal(h.iniciales[0].n, 'Mayab');
  assert.deepEqual(h.iniciales[0].especies.map((sp) => datos.nombreEspecie(sp)), ['Treecko', 'Fuecoco', 'Quaxly']);
  if (!indice.iniciales) return; // el extractor no sacó la pantalla: solo queda la de Mayab
  assert.equal(h.iniciales.length, 1 + 10 + 18, 'Mayab, 10 regiones y 18 tipos');
  assert.deepEqual(h.iniciales[1].especies.map((sp) => datos.nombreEspecie(sp)), ['Bulbasaur', 'Charmander', 'Squirtle']);
  assert.deepEqual(h.iniciales.map((g) => g.region), [...Array(11).fill(true), ...Array(18).fill(false)]);
  assert.equal(datos.nombreEspecie(h.rivalPara(h.iniciales[1], 0)), 'Charmander', 'Kanto: Bulbasaur → Charmander');
  assert.equal(datos.nombreEspecie(h.rivalPara(h.iniciales[0], 2)), 'Treecko', 'Mayab: Quaxly → Treecko');
  const regionales = new Set(h.iniciales.filter((g) => g.region).flatMap((g) => g.especies));
  const goomy = h.iniciales.find((g) => g.n === 'Tipo Dragón');
  for (let i = 0; i < 40; i++) {
    const r = h.rivalPara(goomy, 0);
    assert.ok(regionales.has(r) && r !== goomy.especies[0], 'de un tipo: un inicial de región, no un counter');
  }
  const peleas = [...h.pasos.values()].filter((p) => p.pelea && h.rivales.get(p.pelea)?.equipo.some((x) => x.especie === 'INICIAL_RIVAL'));
  assert.ok(peleas.length >= 3, 'el rival pelea varias veces con su inicial');
  for (const g of h.iniciales) {
    g.especies.forEach((sp, b) => {
      const historiaRival = { inicial: datos.nombreEspecie(sp), rival: h.rivalPara(g, b) };
      for (const p of peleas) {
        const r = h.equipoRival(p.pelea, { historia: historiaRival });
        assert.equal(validarEquipo(datos, r.sets).error, undefined, `${g.n} ${b} ${p.pelea}`);
      }
    });
  }
});

// ------------------------------------------------------------ jugarla

test('la primera vez despiertas en tu cuarto y [FAMILIA] sube a hablarte', { skip: sin }, async () => {
  const a = await entrar('Cata');
  assert.equal(a.yo.mapa, indice.mayab.puntos.casa.mapa);
  assert.equal(s.juego.mapas.get(a.yo.mapa).nombre, 'Tu cuarto');
  assert.equal(a.yo.escena?.id, 'despertar', 'el navegador hace la escena');
  assert.ok(Number.isInteger(a.yo.escena.s), 'con el sprite de [FAMILIA]');
  a.enviar({ t: 'historia_escena' });
  const d = await a.hasta('dialogo');
  assert.match(d.textos[0], /despertaste/);
  const h = await a.hasta('historia');
  assert.match(h.objetivo, /Museo/);
  a.enviar({ t: 'historia_escena' }); // otra vez: ya no pasa nada
  // al volver a entrar ya no hay escena
  a.ws.close(); await a.cerrado;
  await new Promise((ok) => setTimeout(ok, 50));
  const a2 = await entrar('Cata');
  assert.equal(a2.yo.escena, undefined);
});

test('en la pantalla de iniciales se elige de cualquier página y el rival lleva un inicial de región', { skip: sin || !indice?.iniciales }, async () => {
  const a = await entrar('Dani');
  await hablarCon(a, 'familia');
  await a.hasta('dialogo');
  await hablarCon(a, 'profesor');
  const d = await a.hasta('dialogo');
  assert.equal(d.iniciales.length, 29);
  const k = d.iniciales.findIndex(([n]) => n === 'Tipo Lucha');
  assert.ok(k > 0);
  a.enviar({ t: 'historia_seguir', pagina: 99, bola: 0 }); // página que no existe: no pasa nada
  await new Promise((ok) => setTimeout(ok, 100));
  assert.equal(jugador(a).equipo.length, 0);
  await hablarCon(a, 'profesor');
  await a.hasta('dialogo');
  a.enviar({ t: 'historia_seguir', pagina: k, bola: 1 });
  const eq = await a.hasta('equipo_ok');
  assert.equal(datos.nombreEspecie(eq.equipo[0].especie), 'Riolu');
  assert.equal(jugador(a).historia.inicial, 'Riolu');
  assert.deepEqual(datos.especie(d.iniciales[k][1][2]).t, [1, 3], 'en la página va el Sneasel de Hisui (lucha y veneno)');
  const rival = jugador(a).historia.rival;
  const regionales = new Set(d.iniciales.slice(0, 11).flatMap(([, e]) => e));
  assert.ok(regionales.has(rival), 'el rival no se lleva un counter del trío: un inicial de región');
  await a.hasta('historia');
  assert.equal(cuentas.cuenta('Dani').historia.rival, rival);
});

test('el inicio: despiertas en tu casa, eliges inicial, le ganas al rival y queda guardado en tu cuenta', { skip: sin }, async () => {
  const a = await entrar('Ana');
  assert.equal(a.yo.historia.activa, true);
  assert.equal(a.yo.historia.cap, 0);
  assert.match(a.yo.historia.objetivo, /FAMILIA/);
  assert.equal(a.yo.mapa, indice.mayab.puntos.casa.mapa, 'la primera vez se aparece en casa');
  assert.deepEqual(a.yo.combate.equipo, [], 'sin Pokémon hasta elegir inicial');
  assert.ok(a.yo.historia.ocultos.includes('rival-chenku') || a.yo.historia.ocultos.length > 0, 'los que no te tocan no se ven');

  // [FAMILIA] te manda al museo
  await hablarCon(a, 'familia');
  const d1 = await a.hasta('dialogo');
  assert.match(d1.textos[0], /despertaste/);
  const h1 = await a.hasta('historia');
  assert.match(h1.objetivo, /Museo/);

  // el inicial: el texto termina en un menú con los tres y al elegir llega al equipo
  await hablarCon(a, 'profesor');
  const d2 = await a.hasta('dialogo');
  assert.equal(d2.seguir, true);
  assert.equal(d2.opciones.length, 3);
  a.enviar({ t: 'historia_seguir', opcion: 9 }); // opción que no existe: no pasa nada
  a.enviar({ t: 'historia_seguir', opcion: 0 }); // (la espera ya se gastó con la mala)
  await new Promise((ok) => setTimeout(ok, 100));
  assert.equal(jugador(a).equipo.length, 0);
  await hablarCon(a, 'profesor');
  await a.hasta('dialogo');
  a.enviar({ t: 'historia_seguir', opcion: 0 });
  const eq = await a.hasta('equipo_ok');
  assert.equal(eq.desde, 'historia');
  assert.equal(datos.nombreEspecie(eq.equipo[0].especie), 'Treecko');
  assert.equal(eq.equipo[0].nivel, 5);
  await a.hasta('historia', 4000, (m) => /RIVAL/.test(m.objetivo));

  // el rival: hablar, cerrar el texto y pelear (con un equipo que gana seguro)
  equipoFuerte(jugador(a));
  await hablarCon(a, 'rival-periferico');
  const d3 = await a.hasta('dialogo');
  assert.equal(d3.seguir, true);
  a.enviar({ t: 'historia_seguir' });
  const { ini, fin } = await pelear(a);
  assert.equal(ini.tipo, 'entrenador');
  assert.equal(ini.estilo, 'rival'); // con su propia música
  assert.equal(ini.nombres[1], '[RIVAL]');
  assert.equal(fin.ganador, 0);
  const h3 = await a.hasta('historia');
  assert.notEqual(h3.objetivo, h1.objetivo);
  const c = cuentas.cuenta('Ana');
  assert.ok(c.historia.hechos.includes('c0-rival'));
  assert.equal(c.historia.inicial, 'Treecko');
  assert.equal(c.equipo.length, 1);

  // al volver a entrar sigue donde se quedó, con su equipo
  const donde = { mapa: jugador(a).mapa, x: jugador(a).x, y: jugador(a).y };
  a.ws.close(); await a.cerrado;
  await new Promise((ok) => setTimeout(ok, 50));
  const a2 = await entrar('Ana');
  assert.equal(a2.yo.historia.cap, 0);
  assert.equal(a2.yo.combate.equipo.length, 1);
  assert.deepEqual({ mapa: a2.yo.mapa, x: a2.yo.x, y: a2.yo.y }, donde);
});

test('lugares cerrados hasta su capítulo; los invitados pasean libres', { skip: sin }, async () => {
  const a = await entrar('Beto');
  const j = jugador(a);
  assert.equal(j.historia.cap, 0);
  // por una puerta o una salida a un lugar de un capítulo que no toca
  let porWarp = null;
  for (const m of s.juego.mapas.values()) {
    if (m.capitulo !== 0 || porWarp) continue;
    m.warps.forEach((w, i) => {
      const d = s.juego.mapas.get(w?.a);
      if (!porWarp && d && d.capitulo > 0 && d.warps?.[w.w]) porWarp = [m, i];
    });
  }
  // o caminando por el borde a la ruta de al lado
  let porBorde = null;
  for (const m of s.juego.mapas.values()) {
    if (m.capitulo !== 0 || porBorde) continue;
    for (const [dir, dx, dy] of [[1, 0, 1], [2, 0, -1], [3, -1, 0], [4, 1, 0]]) {
      const bordes = [];
      if (dir <= 2) for (let x = 0; x < m.ancho; x++) bordes.push([x, dir === 1 ? m.alto - 1 : 0]);
      else for (let y = 0; y < m.alto; y++) bordes.push([dir === 3 ? 0 : m.ancho - 1, y]);
      for (const [x, y] of bordes) {
        const c = cruce(m, x + dx, y + dy), d = c && s.juego.mapas.get(c.a);
        const e = celda(m, x, y) & 15;
        if (d && d.capitulo > 0 && puedePisar(m, x, y, 0) && !s.juego.npcs.en(m, x, y, j) && puedePisar(d, c.x, c.y, e)
          && !s.juego.npcs.en(d, c.x, c.y, j)) { porBorde = { m, x, y, dir, dx, dy }; break; }
      }
      if (porBorde) break;
    }
  }
  assert.ok(porWarp || porBorde, 'Mayab debería tener algún lugar cerrado al principio');
  if (porWarp) {
    const [m, i] = porWarp;
    s.juego.teletransportar(j, m.id, m.warps[i].x, m.warps[i].y, 1);
    await a.hasta('viaje');
    s.juego.viajar(j, m, i);
    const e = await a.hasta('error');
    assert.equal(e.codigo, 'viaje');
    assert.match(e.texto, /Todavía no/);
    assert.equal(j.mapa, m.id);
  }
  if (porBorde) {
    const { m, x, y, dir, dx, dy } = porBorde;
    s.juego.teletransportar(j, m.id, x, y, dir);
    await a.hasta('viaje');
    j.elev = celda(m, x, y) & 15;
    a.enviar({ t: 'paso', x: x + dx, y: y + dy, dir });
    await a.hasta('corrige');
    assert.match((await a.hasta('aviso')).texto, /Todavía no/);
    assert.equal(j.mapa, m.id);
  }
  // un invitado no tiene historia: no hay nada cerrado ni personajes que dependan del capítulo
  const g = await entrar('Gus', { invitado: true });
  assert.equal(g.yo.historia.activa, false);
  assert.equal(g.yo.mapa, indice.mayab.inicio);
  const jg = jugador(g);
  for (const m of s.juego.mapas.values()) assert.equal(s.juego.historia.puedeEntrar(jg, m), true);
  // y los de la historia no intercambian con invitados
  a.enviar({ t: 'trato_pedir', id: g.yo.id });
  assert.match((await a.hasta('error', 4000, (m) => m.codigo === 'trato')).texto, /historia/);
});

test('el colectivo te lleva a donde ya fuiste (y antes de su capítulo no hay corridas)', { skip: sin }, async () => {
  const a = await entrar('Beto');
  const j = jugador(a);
  j.historia.cap = 0;
  await hablarCon(a, 'parada-las-americas');
  const antes = await a.hasta('dialogo');
  assert.equal(antes.opciones, undefined);
  ponerEn(j, 'c4-liga'); // capítulo 4: ya hay colectivos
  j.historia.visitados.add('chenku');
  await hablarCon(a, 'parada-las-americas');
  const d = await a.hasta('dialogo');
  assert.equal(d.seguir, true);
  const destinos = d.opciones;
  assert.equal(destinos[destinos.length - 1], 'Mejor no');
  const i = destinos.indexOf(indice.mayab.paradas.chenku.nombre);
  assert.ok(i >= 0, `Chenkú debería estar entre ${destinos.join(', ')}`);
  assert.ok(!destinos.includes(indice.mayab.paradas.uxmal.nombre), 'Uxmal todavía no');
  a.enviar({ t: 'historia_seguir', opcion: i });
  const v = await a.hasta('viaje');
  assert.equal(v.mapa, indice.mayab.paradas.chenku.mapa);
  assert.equal(j.mapa, indice.mayab.paradas.chenku.mapa);
  // "Mejor no": no pasa nada
  await hablarCon(a, 'parada-chenku');
  const d2 = await a.hasta('dialogo');
  a.enviar({ t: 'historia_seguir', opcion: d2.opciones.length - 1 });
  await new Promise((ok) => setTimeout(ok, 100));
  assert.equal(j.mapa, frente('parada-chenku').mapa);
});

test('cooperativo: si un amigo gana el combate a tu lado, el paso cuenta para los dos', { skip: sin }, async () => {
  const a = await entrar('Ana'), b = await entrar('Beto');
  const ja = jugador(a), jb = jugador(b);
  for (const j of [ja, jb]) { j.historia.hechos.clear(); ponerEn(j, 'c1-guarderia'); equipoFuerte(j); }
  await hablarCon(a, 'recluta-chenku');
  await a.hasta('dialogo');
  const f = frente('recluta-chenku');
  s.juego.teletransportar(jb, f.mapa, f.x, f.y, 1); // Beto está ahí mismo (en otra casilla vale igual)
  await b.hasta('viaje');
  a.enviar({ t: 'historia_seguir' });
  const { fin } = await pelear(a);
  assert.equal(fin.ganador, 0);
  const db = await b.hasta('dialogo', 4000, (m) => /Ana/.test(m.textos[0]));
  assert.match(db.textos[0], /cuenta para ti/);
  assert.ok(jb.historia.hechos.has('c1-guarderia'));
  assert.ok(ja.historia.hechos.has('c1-guarderia'));
  // la experiencia de un entrenador llega con cada Pokémon que cae y se guarda en la cuenta
  assert.ok(cuentas.cuenta('Ana').equipo.length >= 1);
});

test('en la historia el equipo no se inventa: solo se ordena, se cambian movimientos y objetos, y la caja', { skip: sin }, async () => {
  const a = await entrar('Beto');
  const j = jugador(a);
  ponerEn(j, 'c2-mecenas');
  s.juego.historia.darPokemon(j, 'Hoppip', 10);
  await a.hasta('equipo_ok');
  const actual = j.equipo.map((p) => ({ ...p }));
  // otra especie: no
  const otro = datos.especies.findIndex((e) => e?.n === 'Mewtwo' && e.sel);
  a.enviar({ t: 'equipo', equipo: [{ ...actual[0], especie: otro, movimientos: s.juego.historia.movsPorNivel(otro, actual[0].nivel), exp: undefined }, actual[1]] });
  const no = await a.hasta('equipo_error');
  assert.match(no.texto, /historia/);
  assert.equal(no.equipo.length, 2);
  // un objeto que no tienes en la mochila: no
  const obj = datos.equipables.find((o) => o > 0 && !j.mochila.has(o));
  a.enviar({ t: 'equipo', equipo: [actual[1], { ...actual[0], objeto: obj }] });
  assert.match((await a.hasta('equipo_error')).texto, /mochila/);
  // reordenar y cambiar el objeto (sale de la mochila): sí
  j.mochila.set(obj, 1);
  a.enviar({ t: 'equipo', equipo: [actual[1], { ...actual[0], objeto: obj, ps: 1 }] });
  const si = await a.hasta('equipo_ok');
  assert.equal(si.equipo[0].especie, actual[1].especie);
  assert.equal(si.equipo[1].objeto, obj);
  assert.equal(si.equipo[1].ps, undefined, 'los PS no los pone el navegador');
  assert.equal(j.mochila.has(obj), false, 'se lo diste: ya no está en la mochila');
  // a la caja y de vuelta
  a.enviar({ t: 'caja', guardar: true, i: 1 });
  const c1 = await a.hasta('equipo_ok', 4000, (m) => m.desde === 'caja');
  assert.equal(c1.equipo.length, 1);
  assert.equal(c1.caja.length, 1);
  a.enviar({ t: 'caja', guardar: true, i: 0 }); // el último no se va
  assert.equal((await a.hasta('error')).codigo, 'caja');
  a.enviar({ t: 'caja', i: 0, por: -1 });
  const c2 = await a.hasta('equipo_ok', 4000, (m) => m.desde === 'caja');
  assert.equal(c2.equipo.length, 2);
  assert.equal(c2.caja.length, 0);
  assert.equal(cuentas.cuenta('Beto').equipo.length, 2);
  // cosas raras: se ignoran o dan error, nunca truenan
  for (const m of [{ t: 'caja', i: 99, por: 0 }, { t: 'caja', i: -1, por: -1 }, { t: 'caja', i: '0', por: 0 }, { t: 'historia_seguir', opcion: 'x' }, { t: 'historia_seguir', opcion: 1e9 }]) a.enviar(m);
  a.enviar({ t: 'dex' });
  await a.hasta('dex');
});

// Dónde pararse para hablarle al NPC i del mapa (también por encima de un mostrador)
function frenteA(idMapa, i) {
  const m = s.juego.mapas.get(idMapa), n = m.npcs[i];
  for (let y = n.y - 2; y <= n.y + 2; y++) for (let x = n.x - 2; x <= n.x + 2; x++) for (const dir of [1, 2, 3, 4]) {
    if (celda(m, x, y) === null || !puedePisar(m, x, y, 0) || s.juego.npcs.en(m, x, y)) continue;
    const [tx, ty] = casillaDeEnfrente(m, x, y, dir);
    if (tx === n.x && ty === n.y) return { x, y, dir };
  }
  throw new Error(`no hay por dónde hablarle al ${i} de ${idMapa}`);
}
async function hablarConNpc(c, idMapa, cumple) {
  const m = s.juego.mapas.get(idMapa), i = m.npcs.findIndex(cumple), f = frenteA(idMapa, i), j = jugador(c);
  if (j.mapa !== idMapa || j.x !== f.x || j.y !== f.y) { s.juego.teletransportar(j, idMapa, f.x, f.y, f.dir); await c.hasta('viaje'); }
  j.dir = f.dir;
  c.enviar({ t: 'hablar', i });
}

test('la mochila: dinero, tienda, Centro Pokémon, medicinas, premio y quedarse sin Pokémon', { skip: sin }, async () => {
  const inv = await entrar('Paseante', { invitado: true });
  assert.equal(inv.yo.mochila, undefined, 'de invitado no hay mochila propia');
  inv.ws.close(); await inv.cerrado;
  const a = await entrar('Eli');
  const j = jugador(a), id = (en) => datos.idObj(en);
  assert.equal(a.yo.mochila.dinero, 3000);
  assert.deepEqual(new Map(a.yo.mochila.objetos).get(id('Potion')), 3);
  ponerEn(j, 'c2-mecenas');
  s.juego.historia.darPokemon(j, 'Treecko', 10);
  await a.hasta('equipo_ok');
  // una Poción fuera de pelea
  j.equipo = [{ ...j.equipo[0], ps: 3 }];
  a.enviar({ t: 'mochila', accion: 'usar', obj: id('Potion'), i: 0 });
  const eq = await a.hasta('equipo_ok', 4000, (m) => m.desde === 'mochila');
  assert.ok(eq.equipo[0].ps === undefined || eq.equipo[0].ps === 23, 'recuperó 20 PS');
  assert.match((await a.hasta('mochila')).texto, /recuperó/);
  assert.equal(j.mochila.get(id('Potion')), 2);
  a.enviar({ t: 'mochila', accion: 'usar', obj: id('Fire Stone'), i: 0 }); // no la tiene
  assert.match((await a.hasta('mochila')).texto, /No te queda/);
  // la tienda de Las Américas
  const tienda = [...s.juego.mapas.values()].find((m) => m.lugar === 'las-americas' && m.npcs.some((n) => n?.tienda));
  await hablarConNpc(a, tienda.id, (n) => n?.tienda);
  const t = await a.hasta('tienda');
  assert.ok(t.venta.some(([o, p]) => o === id('Poké Ball') && p === 200));
  assert.ok(!t.venta.some(([o]) => o === id('Ultra Ball')), 'sin medallas no hay Ultra Balls');
  a.enviar({ t: 'mochila', accion: 'comprar', obj: id('Poké Ball'), n: 10 });
  assert.match((await a.hasta('mochila')).texto, /regalo/);
  assert.equal(j.dinero, 1000);
  assert.equal(j.mochila.get(id('Poké Ball')), 15);
  assert.equal(j.mochila.get(id('Premier Ball')), 1);
  a.enviar({ t: 'mochila', accion: 'comprar', obj: id('Poké Ball'), n: 99 });
  assert.match((await a.hasta('mochila')).texto, /alcanza/);
  a.enviar({ t: 'mochila', accion: 'comprar', obj: id('Master Ball'), n: 1 });
  assert.match((await a.hasta('mochila')).texto, /no se vende/);
  a.enviar({ t: 'mochila', accion: 'vender', obj: id('Potion'), n: 1 });
  assert.match((await a.hasta('mochila')).texto, /por 100\$/);
  assert.equal(j.dinero, 1100);
  // el Centro Pokémon: la enfermera cura y ahí vuelves si te quedas sin Pokémon
  j.equipo = [{ ...j.equipo[0], ps: 1, estado: 'ven' }];
  const centro = [...s.juego.mapas.values()].find((m) => m.lugar === 'las-americas' && m.npcs.some((n) => n?.enfermera));
  await hablarConNpc(a, centro.id, (n) => n?.enfermera);
  const d = await a.hasta('dialogo');
  assert.deepEqual(d.opciones, ['SÍ', 'NO']);
  a.enviar({ t: 'historia_seguir', opcion: 0 });
  await a.hasta('curados');
  assert.equal(j.equipo[0].ps, undefined);
  assert.equal(j.equipo[0].estado, undefined);
  assert.equal(cuentas.cuenta('Eli').centro.mapa, centro.id);
  // el premio por ganarle a un entrenador
  const pelea = { tipo: 'entrenador', estilo: 'gimnasio', jugadores: [j, null], b: { ganador: 0, resultado: 'debilitados', lados: [{ equipo: [{ ps: 9, nivel: 10 }] }, { equipo: [{ nivel: 12 }, { nivel: 15 }] }] } };
  assert.match(s.juego.mochila.textosFin(pelea).map((e) => e.t).join(' '), /recibió 1500\$/);
  s.juego.mochila.alTerminar(j, pelea, 0);
  assert.equal(j.dinero, 2600);
  // rendirse contra un entrenador: cuesta el 10 % del dinero (la pregunta lo avisa) y te quedas donde estás
  const aqui = [j.mapa, j.x, j.y];
  s.juego.peleas.empezarEntrenador(j, { nombre: 'PRUEBA', sets: j.equipo.map((q) => ({ ...q })), estilo: 'entrenador' }, null);
  const con = await a.hasta('combate');
  assert.equal(con.pide.multa, 260);
  a.enviar({ t: 'accion', a: { tipo: 'rendirse' } });
  const ev = await a.hasta('combate_ev');
  assert.ok(ev.eventos.some((e) => /perdió 260\$ por rendirse/.test(e.t ?? '')));
  assert.equal((await a.hasta('combate_fin')).motivo, 'rendicion');
  assert.equal(j.dinero, 2340);
  assert.equal(cuentas.cuenta('Eli').dinero, 2340, 'guardado');
  assert.deepEqual([j.mapa, j.x, j.y], aqui);
  // sin Pokémon: pierdes el 10 % del dinero y apareces en el Centro, curado
  s.juego.teletransportar(j, indice.mayab.puntos.casa.mapa, indice.mayab.puntos.casa.x, indice.mayab.puntos.casa.y, 1);
  await a.hasta('viaje');
  j.equipo = [{ ...j.equipo[0], ps: 1 }];
  const mew = datos.especies.findIndex((e) => e?.n === 'Mewtwo' && e.sel);
  s.juego.peleas.empezarFijo(j, { especie: mew, nivel: 100, movimientos: s.juego.historia.movsPorNivel(mew, 100), habilidad: 0, objeto: 0, tera: 13, naturaleza: 0, ivs: [31, 31, 31, 31, 31, 31], evs: [0, 0, 0, 0, 0, 0] }, 'prueba');
  const { fin } = await pelear(a);
  assert.equal(fin.ganador, 1);
  const v = await a.hasta('viaje');
  assert.equal(v.mapa, centro.id, 'al último Centro donde curaste');
  assert.match((await a.hasta('dialogo')).textos.join(' '), /cuidado/);
  assert.equal(j.dinero, 2106);
  assert.equal(j.equipo[0].ps, undefined, 'curado');
  assert.equal(cuentas.cuenta('Eli').dinero, 2106);

  // sin hablar con la enfermera: con solo llegar a otro pueblo que tiene Centro, ahí vuelves si pierdes
  j.historia.cap = s.juego.historia.ultimo; // con todo abierto
  const todos = [...s.juego.mapas.values()];
  const centro2 = todos.find((m) => m.lugar && m.lugar !== 'las-americas' && m.npcs.some((n) => n?.enfermera));
  const pueblo = todos.find((m) => m.lugar === centro2.lugar && !m.interior);
  const libre = (m) => { for (let y = 0; y < m.alto; y++) for (let x = 0; x < m.ancho; x++) if (puedePisar(m, x, y, 0) && !s.juego.npcs.en(m, x, y)) return [x, y]; throw new Error('sin lugar'); };
  s.juego.teletransportar(j, pueblo.id, ...libre(pueblo), 1);
  await a.hasta('viaje');
  assert.equal(cuentas.cuenta('Eli').centro.mapa, centro2.id, 'el Centro del pueblo al que llegaste');
  // un camino sin Centro no lo cambia
  const camino = todos.find((m) => m.lugar && !m.interior && !todos.some((o) => o.lugar === m.lugar && o.npcs.some((n) => n?.enfermera)));
  s.juego.teletransportar(j, camino.id, ...libre(camino), 1);
  await a.hasta('viaje');
  assert.equal(cuentas.cuenta('Eli').centro.mapa, centro2.id);
  s.juego.mochila.apagon(j);
  const v2 = await a.hasta('viaje');
  assert.equal(v2.mapa, centro2.id, 'al Centro del último pueblo');
  const enfermera = centro2.npcs.find((n) => n?.enfermera);
  assert.deepEqual(casillaDeEnfrente(centro2, v2.x, v2.y, v2.dir), [enfermera.x, enfermera.y], 'frente a la enfermera');
  assert.match((await a.hasta('dialogo')).textos.join(' '), /cuidado/);
  // entrar a un Centro (aunque no cures) también cuenta
  s.juego.teletransportar(j, centro.id, v.x, v.y, 2);
  await a.hasta('viaje');
  assert.equal(cuentas.cuenta('Eli').centro.mapa, centro.id);
  // una cuenta de antes, sin Centro anotado: el del último pueblo con Centro que conoció
  s.juego.teletransportar(j, camino.id, ...libre(camino), 1);
  await a.hasta('viaje');
  delete cuentas.cuenta('Eli').centro;
  s.juego.mochila.apagon(j);
  assert.equal((await a.hasta('viaje')).mapa, centro2.id);
});

test('los entrenadores de los caminos: te ven, caminan hacia ti, te retan y una vez vencidos ya no', { skip: sin }, async () => {
  // uno al que se le pueda entrar a la vista dando un paso de lado (a 2 casillas de él)
  let caso = null;
  for (const m of s.juego.mapas.values()) {
    for (const [i, n] of m.npcs.entries()) {
      if (!n?.ruta || caso) continue;
      const [dx, dy] = [[0, 0], [0, 1], [0, -1], [-1, 0], [1, 0]][n.dir];
      const tx = n.x + dx * 2, ty = n.y + dy * 2;
      for (const [px, py] of [[tx + dy, ty + dx], [tx - dy, ty - dx]]) {
        const e = celda(m, px, py) & 15;
        if (caso || celda(m, px, py) === null || !puedePisar(m, px, py, e) || !puedePisar(m, tx, ty, e) || s.juego.npcs.en(m, px, py)) continue;
        const dir = tx > px ? 4 : tx < px ? 3 : ty > py ? 1 : 2;
        caso = { m, i, n, tx, ty, px, py, dir };
      }
    }
  }
  assert.ok(caso, 'hay un entrenador al que se le puede entrar a la vista');
  const { m, i, n } = caso;
  const a = await entrar('Fede');
  const j = jugador(a);
  ponerEn(j, 'c2-mecenas');
  s.juego.historia.darPokemon(j, 'Treecko', 10);
  await a.hasta('equipo_ok');
  equipoFuerte(j);
  s.juego.teletransportar(j, m.id, caso.px, caso.py, caso.dir);
  await a.hasta('viaje');
  a.enviar({ t: 'paso', x: caso.tx, y: caso.ty, dir: caso.dir });
  const v = await a.hasta('te_vio');
  assert.deepEqual([v.i, v.pasos], [i, 1]);
  const d = await a.hasta('dialogo');
  assert.ok(d.seguir && d.textos[0].startsWith(`${n.nombre}:`));
  // mientras camina hacia ti no te puedes ir
  a.enviar({ t: 'paso', x: caso.px, y: caso.py, dir: caso.dir });
  await a.hasta('corrige');
  assert.deepEqual([j.x, j.y], [caso.tx, caso.ty]);
  // terminas de leer: a pelear (su equipo, de los Pokémon de la zona)
  a.enviar({ t: 'historia_seguir' });
  const { ini, fin } = await pelear(a);
  assert.equal(ini.lados?.[1]?.nombre ?? n.nombre, n.nombre);
  assert.equal(fin.ganador, 0);
  assert.match((await a.hasta('dialogo')).textos.join(' '), new RegExp(n.nombre));
  assert.ok(j.historia.entrenadores.has(n.ruta));
  assert.ok(cuentas.cuenta('Fede').historia.entrenadores.includes(n.ruta), 'queda en tu cuenta');
  assert.ok(j.dinero > 3000, 'te pagó');
  // ya vencido: pasas frente a él y no te ve; si le hablas dice lo de vencido
  s.juego.teletransportar(j, m.id, caso.px, caso.py, caso.dir);
  await a.hasta('viaje');
  j.historiaEspera = null;
  a.enviar({ t: 'paso', x: caso.tx, y: caso.ty, dir: caso.dir });
  await new Promise((ok) => setTimeout(ok, 150));
  assert.ok(!a.cola.some((x) => x.t === 'te_vio'));
  assert.equal(s.juego.entrenadores.alPisar(j), false);
  // su equipo siempre es el mismo
  assert.deepEqual(s.juego.entrenadores.equipo(n, m), s.juego.entrenadores.equipo(n, m));
});

test('al terminar la historia queda el objetivo final; los legendarios se pueden atrapar en el postjuego', { skip: sin }, () => {
  const h = s.juego.historia;
  const j = { cuenta: { nombre: 'X' }, nombre: 'X', historia: { cap: 15, hechos: new Set(), medallas: [1, 2, 3, 4, 5, 6, 7, 8], visitados: new Set(), inicial: 'Quaxly' } };
  const yo = { ...j, con: { enviar() {} } };
  for (const c of h.capitulos) if (c.n < 15) for (const p of c.pasos) yo.historia.hechos.add(p.id);
  const actuales = h.actuales(yo).map((p) => p.id);
  assert.deepEqual(actuales.sort(), ['p-giratina', 'p-rayquaza'], 'los dos legendarios, en cualquier orden');
  for (const p of h.actuales(yo)) h.completar(yo, p);
  assert.equal(yo.historia.cap, h.ultimo);
  const e = h.estado(yo);
  assert.equal(e.titulo, guion.fin.titulo);
  assert.equal(e.objetivo, guion.fin.objetivo);
});

test('la historia completa se puede terminar: cada paso tiene a su personaje visible en un lugar ya abierto', { skip: sin }, () => {
  const h = s.juego.historia;
  const mensajes = [];
  const j = {
    id: 9999, nombre: 'Prueba', cuenta: { nombre: 'Prueba' }, con: { enviar: (t) => mensajes.push(JSON.parse(t)) },
    mapa: indice.mayab.puntos.casa.mapa, x: 5, y: 5, dir: 1, elev: 0, equipo: [], caja: [], pelea: null,
  };
  h.cargar(j);
  const lugares = new Map(); // lugar -> mapas
  for (const m of s.juego.mapas.values()) if (m.lugar) lugares.set(m.lugar, [...(lugares.get(m.lugar) ?? []), m]);
  let vueltas = 0;
  while (h.actuales(j).length && vueltas++ < 500) {
    const paso = h.actuales(j)[0];
    const cap = j.historia.cap;
    if (paso.llegar) {
      const m = (lugares.get(paso.llegar) ?? []).find((x) => h.puedeEntrar(j, x));
      assert.ok(m, `${paso.id}: ${paso.llegar} no se abre en el capítulo ${cap}`);
      s.juego.teletransportar(j, m.id, m.inicio?.[0] ?? 1, m.inicio?.[1] ?? 1, 1);
      assert.ok(j.historia.hechos.has(paso.id), `${paso.id}: llegar no lo completó`);
      continue;
    }
    assert.ok(paso.actor, `${paso.id}: no tiene ni actor ni lugar`);
    assert.ok(h.visible(j, paso.actor), `${paso.id}: ${paso.actor} no se ve en el capítulo ${cap}`);
    const f = frente(paso.actor);
    assert.ok(h.puedeEntrar(j, s.juego.mapas.get(f.mapa)), `${paso.id}: el mapa de ${paso.actor} sigue cerrado en el capítulo ${cap}`);
    Object.assign(j, { mapa: f.mapa, x: f.x, y: f.y, dir: f.dir });
    mensajes.length = 0;
    assert.equal(h.hablar(j, f.i), true);
    assert.ok(mensajes.some((m) => m.t === 'dialogo'), `${paso.id}: no dijo nada`);
    if (paso.elegir) h.seguir(j, { opcion: 2 });
    else if (paso.pelea || paso.encuentro) {
      assert.ok(j.historiaEspera?.paso === paso.id, `${paso.id}: no quedó esperando el combate`);
      j.historiaEspera = null;
      h.alTerminarPelea(j, { historia: paso.id, b: { ganador: 0, resultado: paso.encuentro ? 'captura' : 'debilitados' } }, 0);
    }
    assert.ok(j.historia.hechos.has(paso.id), `${paso.id}: no se completó`);
  }
  assert.equal(j.historia.cap, h.ultimo, 'se llegó al final');
  assert.deepEqual(j.historia.medallas, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(j.historia.inicial, 'Quaxly');
});

// Hasta dónde se puede llegar caminando en el capítulo `cap` (con lo de antes hecho): puertas, salidas, bordes,
// los colectivos y lanchas de ese capítulo y los lugares a donde te lleva la historia. Lo que es de un capítulo
// posterior está cerrado y los personajes que se ven estorban (los que pasean no, porque se mueven).
function alcance(h, cap) {
  const j = { cuenta: {}, historia: { cap, hechos: new Set(), medallas: [], visitados: new Set(), inicial: 'Treecko' } };
  for (const c of h.capitulos) if (c.n < cap) for (const p of c.pasos) j.historia.hechos.add(p.id);
  const M = s.juego.mapas, abierto = (m) => m && h.puedeEntrar(j, m);
  const bloquea = (m, x, y) => m.npcs.some((n) => n && n.x === x && n.y === y && n.mov !== 'pasear' && (!n.actor || h.visible(j, n.actor)));
  const vistos = new Set(), cola = [], lugares = new Set(), redes = new Set();
  const meter = (id, x, y, e) => {
    const m = M.get(id);
    if (!abierto(m)) return;
    const k = `${id}|${x}|${y}|${e}`;
    if (vistos.has(k)) return;
    vistos.add(k);
    if (m.lugar) lugares.add(m.lugar);
    cola.push([id, x, y, e]);
  };
  const viajar = (w) => {
    const d = M.get(w.a), wd = d?.warps?.[w.w];
    if (!wd) return;
    let { x, y } = wd;
    if (wd.sale && wd.mira) {
      const [dx, dy] = [[0, 0], [0, 1], [0, -1], [-1, 0], [1, 0]][wd.mira];
      if (celda(d, x + dx, y + dy) !== null && !bloquea(d, x + dx, y + dy)) { x += dx; y += dy; }
    }
    meter(d.id, x, y, celda(d, x, y) & 15);
  };
  const a = (p) => meter(p.mapa, p.x, p.y, celda(M.get(p.mapa), p.x, p.y) & 15);
  a(indice.mayab.puntos.casa);
  for (const c of h.capitulos) for (const p of c.pasos) if (p.lleva && c.n < cap) a(indice.mayab.puntos[p.lleva]);
  for (const ac of Object.values(guion.actores)) if (ac.lleva && cap >= (ac.lleva.desde ?? 0)) a(indice.mayab.puntos[ac.lleva.punto]);
  const choferes = new Map();
  for (const [id, p] of Object.entries(indice.mayab.paradas)) {
    const ac = indice.mayab.actores[`parada-${id}`];
    if (ac && cap >= p.cap) choferes.set(`${ac.mapa}|${ac.x}|${ac.y}`, p.red);
  }
  const DIRS = [null, [0, 1], [0, -1], [-1, 0], [1, 0]];
  for (let otra = true; otra;) {
    while (cola.length) {
      const [id, x, y, e] = cola.shift(), m = M.get(id);
      for (let dir = 1; dir <= 4; dir++) {
        const [dx, dy] = DIRS[dir], nx = x + dx, ny = y + dy;
        const red = choferes.get(`${id}|${nx}|${ny}`);
        if (red) redes.add(red);
        for (const w of m.warps) if (w && w.x === x && w.y === y && w.tipo === 'flecha' && w.dir === dir && (w.e === 0 || w.e === e)) viajar(w);
        if (dir === 2) for (const w of m.warps) if (w && w.x === nx && w.y === ny && w.tipo === 'puerta' && (w.e === 0 || w.e === e)) viajar(w);
        if (celda(m, nx, ny) === null) {
          const c = cruce(m, nx, ny), d = c && M.get(c.a);
          if (!d || !puedePisar(d, c.x, c.y, e) || bloquea(d, c.x, c.y)) continue;
          const ce = celda(d, c.x, c.y) & 15;
          meter(d.id, c.x, c.y, ce === 0 || ce === 15 ? e : ce);
          continue;
        }
        if (!puedePisar(m, nx, ny, e) || bloquea(m, nx, ny)) continue;
        const e2 = elevacionTras(m, x, y, nx, ny, e);
        const wp = m.warps.find((w) => w && w.x === nx && w.y === ny && w.tipo === 'pisar' && (w.e === 0 || w.e === e2));
        if (wp) viajar(wp); else meter(id, nx, ny, e2);
      }
    }
    // los transportes llevan a las paradas abiertas o a las de lugares donde ya estuviste
    const antes = vistos.size;
    for (const p of Object.values(indice.mayab.paradas)) if (redes.has(p.red) && cap >= p.cap && (p.abierta || lugares.has(p.lugar))) a(p);
    otra = vistos.size > antes;
  }
  return { pisadas: new Set([...vistos].map((k) => k.split('|').slice(0, 3).join('|'))), lugares };
}

test('en cada capítulo se llega a quien hay que hablarle sin pasar por lugares cerrados', { skip: sin }, () => {
  const h = s.juego.historia;
  const faltan = [];
  for (const c of h.capitulos) {
    const { pisadas, lugares } = alcance(h, c.n);
    for (const p of c.pasos) {
      if (p.llegar && !lugares.has(p.llegar)) faltan.push(`cap ${c.n} ${p.id}: no se llega a ${p.llegar}`);
      if (!p.actor) continue;
      const n = s.juego.mapas.get(indice.mayab.actores[p.actor].mapa).npcs.find((x) => x?.actor === p.actor);
      const mapa = indice.mayab.actores[p.actor].mapa;
      if (![[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => pisadas.has(`${mapa}|${n.x + dx}|${n.y + dy}`))) {
        faltan.push(`cap ${c.n} ${p.id}: no se llega a ${p.actor} (${s.juego.mapas.get(mapa).nombre})`);
      }
    }
  }
  assert.deepEqual(faltan, []);
});
