// Mapas y servidor de prueba con cuentas en memoria. El recorrido usa el protocolo del navegador.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { validarEquipo, curvaDe } from '../servidor/combate/pokemon.mjs';
import { Cuentas } from '../servidor/cuentas.mjs';
import { crearServidor, PROTOCOLO } from '../servidor/servidor.mjs';
import { movsPorNivel, rutaHacia, RADIO_VISTO } from '../servidor/historia.mjs';
import { cargarHistoriaRegion, ponerActores, lugarDe } from '../servidor/historias.mjs';
import { cargarProyecto } from '../servidor/proyectos.mjs';
import { DIRECCIONES, OPUESTA, prepararMapa, puedePisar, casillaDeEnfrente } from '../publico/reglas.js';
import { expParaNivel } from '../publico/crecimiento.js';
import { recorrerRegion } from '../herramientas/alcance.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(AQUI, '..');
const DATOS = path.join(APP, 'datos');
let indice = null;
try { indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')); } catch { /* sin datos */ }
const leerMapa = (id) => JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8'));
const leerJson = (...p) => JSON.parse(fs.readFileSync(path.join(APP, ...p), 'utf8'));
const hayTodo = indice?.regiones?.hoenn && indice.regiones.kanto && ['hoenn', 'kanto'].every((r) => fs.existsSync(path.join(APP, 'proyectos', `${r}.json`)));
const datos = hayTodo ? cargarDatos(path.join(DATOS, 'combate')) : null;
const sin = hayTodo && datos ? false : 'faltan datos/ (con Hoenn y Kanto), los datos de combate o proyectos/';
const crudo = leerJson('historia', 'hoenn.json');
// aquí la historia va con solo texto (así funciona si nadie ha sacado las cinemáticas); con ellas, en
// cinematicasServidor.test.mjs
const entrenador = (id) => JSON.parse(fs.readFileSync(new URL('../proyectos/hoenn.json', import.meta.url), 'utf8')).entrenadores.some((t) => t.clave === id);
const hechoOk = (ids, id) => (id.startsWith('t:') ? entrenador(id.slice(2)) : id.includes('|') ? id.split('|').every((k) => hechoOk(ids, k)) : id.startsWith('e:') ? crudo.escenas.some((e) => e.id === id.slice(2) || e.grupo === id.slice(2)) : ids.has(id));
const especie = (n) => datos.especies.findIndex((e) => e?.sel && e.n === n);
const HM = { corte: 'HM01', golpe: 'HM06', fuerza: 'HM04', surf: 'HM03', cascada: 'HM07', vuelo: 'HM02' };

// Los mapas de Hoenn tal como los arma el servidor: con su proyecto y los personajes de la historia
function armarHoenn() {
  const crudos = Object.entries(indice.mapas).filter(([, m]) => m.region === 'hoenn').map(([id]) => leerMapa(id));
  const r = cargarProyecto(leerJson('proyectos', 'hoenn.json'), { mapas: crudos, datos, sprites: indice.npcs ?? [] });
  const h = cargarHistoriaRegion(crudo, { proyecto: 'hoenn', dirDatos: DATOS, datos });
  h.region.cinematicas = null;
  const puestos = ponerActores(crudos, h);
  for (const id of puestos.cambiados) r.mapasJson.set(id, JSON.stringify(crudos.find((m) => m.id === id)));
  return { crudos, r, h, puestos };
}

// ------------------------------------------------------------ el guion contra los mapas y los datos

test('el guion de Hoenn cuadra: personajes, combates, lugares, medallas y regalos', { skip: sin }, () => {
  const { crudos, r, h, puestos } = armarHoenn();
  assert.deepEqual(puestos.avisos, []);
  const actores = h.guion.actores, pasos = h.guion.capitulos.flatMap((c) => c.pasos);
  assert.equal(Object.keys(h.sitios.actores).length, Object.keys(actores).length, 'todos quedaron en un mapa');
  assert.ok(h.sitios.puntos.casa, 'la casa (donde despiertas) es suelo libre');
  // capítulos en orden y pasos con id único
  assert.deepEqual(h.guion.capitulos.map((c) => c.n), h.guion.capitulos.map((_, k) => k));
  assert.equal(new Set(pasos.map((p) => p.id)).size, pasos.length);
  const ids = new Set(pasos.map((p) => p.id));
  const lugares = new Set(crudos.map((m) => lugarDe(m.nombre)));
  let gimnasio = 0;
  for (const p of pasos) {
    const que = ['actor', 'llegar', 'gimnasio', 'campeon', 'viaje', 'interaccion'].filter((k) => p[k] !== undefined);
    assert.equal(que.length, 1, `${p.id}: un paso es de hablar, de llegar, de ganar una medalla, de ganar la liga o de hablarle a un transporte`);
    if (p.jefe) {
      assert.ok(especie(p.jefe.especie) > 0 && Number.isInteger(p.jefe.nivel), `${p.id}: el jefe ${p.jefe.especie} está en la ROM`);
      assert.ok(!p.pelea && !p.encuentro, `${p.id}: un jefe no es también otra pelea`);
    }
    assert.ok(typeof p.objetivo === 'string' && p.objetivo.length > 10, `${p.id} dice qué hacer`);
    if (p.actor) assert.ok(actores[p.actor], `${p.id}: ${p.actor} está en el guion`);
    if (p.llegar) assert.ok(lugares.has(p.llegar), `${p.id}: ${p.llegar} es un lugar de Hoenn`);
    if (p.gimnasio) { assert.equal(p.gimnasio, gimnasio + 1, `${p.id}: las medallas van en orden`); gimnasio = p.gimnasio; }
    if (p.pelea) assert.ok(h.guion.equipos[p.pelea], `${p.id}: falta el equipo ${p.pelea}`);
    if (p.objetivo.includes('{HECHOS}')) assert.ok(p.grupo, `${p.id}: {HECHOS} solo en pasos de un grupo`);
    for (const o of p.da ?? []) assert.ok(datos.idObj([o].flat()[0]) > 0, `${p.id}: el objeto ${o} existe`);
  }
  for (const [id, a] of Object.entries(actores)) {
    if (a.fin) assert.ok(hechoOk(ids, a.fin), `${id}: se va después de ${a.fin}, que existe`);
    if (a.desde) assert.ok(hechoOk(ids, a.desde), `${id}: aparece después de ${a.desde}, que existe`);
    for (const [d, hasta] of a.ver ?? []) assert.ok(d <= hasta && hasta <= h.guion.capitulos.length, `${id}: capítulos ${d}-${hasta}`);
  }
  // Los niveles de los soldados y administradores no crecen siempre entre dos duelos.
  for (const [id, e] of Object.entries(h.guion.equipos)) {
    assert.ok(e.equipo.length >= 1 && e.equipo.length <= 6, id);
    for (const s of e.equipo) {
      if (s.especie !== 'INICIAL_RIVAL') assert.ok(especie(s.especie) > 0, `${id}: ${s.especie} está en la ROM`);
      assert.ok(Number.isInteger(s.nivel) && s.nivel >= 2 && s.nivel <= 100, `${id}: nivel ${s.nivel}`);
    }
  }
  const nivel = (id) => Math.max(...h.guion.equipos[id].equipo.map((s) => s.nivel));
  const peleas = pasos.filter((p) => p.pelea).map((p) => nivel(p.pelea));
  assert.deepEqual(peleas, [5,9,11,14,15,14,20,19,22,25,27,28,31,34,30,33,39,34,32,32,32,44,43,45]);
  assert.equal(gimnasio, 8);
  // cada MO del proyecto llega como regalo con la medalla que la pide (para no quedarse atorado en la historia)
  const mo = r.proyecto.mo ?? {};
  // (la de BUCEO la da MÁXIMO en su casa: el paso `buceo`)
  for (const [k, n] of Object.entries(mo)) if (k !== 'buceo') assert.ok(h.region.regalos[n]?.includes(HM[k]), `la medalla ${n} regala la ${HM[k]} (${k})`);
  for (const l of Object.values(h.region.regalos)) for (const o of l) assert.ok(datos.idObj(o) > 0, `${o} existe`);
  // el clima: lugares de Hoenn, climas que el navegador sabe pintar y pasos que existen
  const climas = ['lluvia', 'diluvio', 'tormenta', 'nieve', 'ceniza', 'arena', 'niebla', 'sombra', 'sequia', 'submarino', 'despejado'];
  for (const r of crudo.climas ?? []) {
    assert.ok(climas.includes(r.clima), `clima ${r.clima}`);
    for (const l of r.lugares ?? []) assert.ok(lugares.has(l), `clima: ${l} es un lugar de Hoenn`);
    for (const p of [r.desde, r.hasta].filter(Boolean)) assert.ok(ids.has(p), `clima: el paso ${p} existe`);
  }
  // entre ciudades se vuelve con VUELO (servidor/vuelo.mjs): ya no hay un LATIOS esperando en cada pueblo
  assert.deepEqual(Object.entries(crudo.actores).filter(([id, a]) => id.startsWith('parada-') || a.nombre === 'LATIOS').map(([id]) => id), []);
  assert.equal(crudo.paradas, undefined);
});

test('a cada personaje se le habla con las medallas de su capítulo y ninguno tapa el paso', { skip: sin }, () => {
  const { crudos, r, h } = armarHoenn();
  const porId = new Map(crudos.map((m) => [m.id, prepararMapa(m)]));
  const mo = r.proyecto.mo ?? {};
  const m0 = porId.get(indice.regiones.hoenn.inicio);
  const alcance = (k, conActores) => recorrerRegion(porId, [m0.id, ...m0.inicio],
    (id, x, y) => porId.get(id).npcs.some((n) => n && n.x === x && n.y === y && n.mov !== 'pasear' && !(n.mo && (mo[n.mo] ?? 0) <= k) && (!n.actor || (conActores && !h.guion.actores[n.actor]?.pide && esta(n.actor, k) && !h.guion.actores[n.actor]?.barrera && !h.guion.actores[n.actor]?.entrenador) || (h.guion.actores[n.actor]?.entrenador && esta(n.actor, k)))),
    // (la BICI la regala ANACLETO en Malvalona, con dos medallas)
    { surf: (mo.surf ?? 0) <= k, cascada: (mo.cascada ?? 0) <= k, bici: k >= 2, buceo: (mo.buceo ?? 0) <= k }, (r.proyecto.transportes || []).filter((t) => (t.requiere ?? 0) <= k));
  // las medallas que tienes al llegar a cada personaje: las del gimnasio anterior a su paso (o, si no tiene paso, las
  // que tienes al empezar el primer capítulo en el que se ve)
  const medallas = new Map(), alEmpezar = [], alHacer = new Map();
  let k = 0; // (9: ya eres campeón)
  for (const c of h.guion.capitulos) { alEmpezar[c.n] = k; for (const p of c.pasos) { if (p.actor && !medallas.has(p.actor)) medallas.set(p.actor, k); if (p.gimnasio) k = p.gimnasio; if (p.campeon) k = 9; alHacer.set(p.id, k); } }
  // (una escena suelta, "e:<id>", desde que puede salir)
  const alPaso = (id) => (!id ? undefined : id.includes('|') ? Math.min(...id.split('|').map((q) => alPaso(q) ?? 0)) : id.startsWith('e:') ? alPaso(crudo.escenas.find((e) => e.id === id.slice(2) || e.grupo === id.slice(2))?.desde) ?? 0 : alHacer.get(id));
  for (const [id, a] of Object.entries(h.guion.actores)) if (!medallas.has(id) && (a.desde || a.ver)) medallas.set(id, Math.max(alPaso(a.desde) ?? 0, alEmpezar[a.ver?.[0][0]] ?? 0));
  // con qué medallas puede estar ahí: desde que sale hasta que se va
  function esta(id, n) {
    const a = h.guion.actores[id];
    const desde = Math.max(alPaso(a?.desde) ?? 0, alEmpezar[a?.ver?.[0][0]] ?? 0);
    const hasta = Math.min((a?.fin?.startsWith('e:') ? 9 : alPaso(a?.fin)) ?? 9, alEmpezar[(a?.ver?.at(-1)[1] ?? 99) + 1] ?? 9);
    return n >= desde && n <= hasta;
  }
  // (un rincón donde no hay nada, detrás del Team Rocket, sí se puede tapar)
  const cerca = (m, o, f) => [[0, 0], ...Object.values(DIRECCIONES)].some(([dx, dy]) => f((o.y + dy) * m.ancho + o.x + dx));
  const algo = (m, q, con) => [...(m.warps ?? []), ...(m.carteles ?? []), ...m.npcs.filter((o) => o && !o.actor)].some((o) => cerca(m, o, (k) => k === q) && !cerca(m, o, (k) => con.has(k)));
  const vistos = new Map(), llega = (n, con) => { const c = `${n}${con}`; if (!vistos.has(c)) vistos.set(c, alcance(n, con)); return vistos.get(c); };
  for (const n of new Set([0, ...medallas.values(), 9])) {
    const sinEllos = llega(n, false), conEllos = llega(n, true);
    for (const [id, ya] of sinEllos) {
      const m = porId.get(id), con = conEllos.get(id) ?? new Set();
      const perdidas = [...ya].filter((q) => !con.has(q) && !m.npcs.some((o) => o?.actor && o.y * m.ancho + o.x === q) && algo(m, q, con));
      assert.deepEqual(perdidas, [], `con ${n} medallas, los personajes tapan casillas de ${m.nombre} (${id})`);
    }
  }
  for (const [id, a] of Object.entries(h.sitios.actores)) {
    if (h.guion.actores[id].entrenador || h.guion.actores[id].barrera || h.guion.actores[id].agua || h.guion.actores[id].fondo || h.guion.actores[id].propio) continue; // el alcance por etapa se comprueba en cierres.test.mjs
    const n = medallas.get(id) ?? 9, m = porId.get(a.mapa), ya = llega(n, true).get(a.mapa) ?? new Set();
    const alLado = ({ x, y }) => Object.values(DIRECCIONES).some(([dx, dy]) => ya.has((y + dy) * m.ancho + x + dx)
      || (m.mostradoresSet.has((y + dy) * m.ancho + x + dx) && ya.has((y + 2 * dy) * m.ancho + x + 2 * dx))); // o por encima del mostrador
    // (del Team Rocket basta con uno: están juntos y es la misma escena)
    const g = crudo.escenas.find((e) => e.actor === id)?.grupo, juntos = g ? crudo.escenas.filter((e) => e.grupo === g).map((e) => h.sitios.actores[e.actor]).filter((o) => o.mapa === a.mapa) : [a];
    assert.ok(juntos.some(alLado), `a ${id} (${m.nombre}) se llega con ${n} medallas`);
  }
});

// ------------------------------------------------------------ jugando (servidor con Hoenn y Kanto)

let s, puerto, cuentas, hoenn;
const pases = {};

before(async () => {
  if (sin) return;
  cuentas = new Cuentas({ scryptOpciones: { N: 1024, r: 8, p: 1 } });
  const limites = cuentas.limites.bind(cuentas);
  cuentas.limites = (ip) => { const l = limites(ip); l.intentos.tomar = () => true; return l; };
  for (const [i, n] of ['Ana', 'Beto', 'Caro', 'Dani'].entries()) {
    pases[n] = (await cuentas.crear(n, 'secreto1', { base: 'chica', colores: {} }, `10.0.5.${i + 1}`)).token;
  }
  const { crudos, r, h } = armarHoenn();
  const kanto = leerMapa(indice.regiones.kanto.inicio);
  const rk = cargarProyecto(leerJson('proyectos', 'kanto.json'), { mapas: [kanto], datos, sprites: indice.npcs ?? [] });
  const proyectos = [
    { id: 'hoenn', nombre: r.proyecto.nombre, mapasJson: r.mapasJson, resumen: r.proyecto, region: 'hoenn', nombreRegion: 'Hoenn', inicio: indice.regiones.hoenn.inicio, historia: h },
    { id: 'kanto', nombre: rk.proyecto.nombre, mapasJson: rk.mapasJson, resumen: rk.proyecto, region: 'kanto', nombreRegion: 'Kanto', inicio: kanto.id },
  ];
  s = crearServidor({
    puerto: 0, host: '127.0.0.1', mapa: crudos.find((m) => m.id === indice.regiones.hoenn.inicio), mapas: [...crudos, kanto], max: 8,
    personajes: ['chica'], cuentas, combate: datos, log: () => {}, opcionesPelea: { encuentro: 0 }, proyectos,
  });
  puerto = await s.escuchar();
  hoenn = s.juego.historias.get('hoenn');
  for (const m of s.juego.mapas.values()) for (const o of s.juego.npcs.de(m)) if (o) o.pausa = performance.now() + 600000; // nadie se mueve solo
});
after(() => s?.cerrar());
const abiertos = new Set();
afterEach(async () => {
  for (const c of [...abiertos]) { c.ws.close(); await c.cerrado; }
  await new Promise((ok) => setTimeout(ok, 50));
});

async function conectar(nombre, { invitado = false, region = 'hoenn' } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${puerto}/ws`);
  const cola = [], esperas = [], vistos = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    vistos.push(m.t === 'dialogo' ? `dialogo(${m.textos.at(-1).slice(0, 40)})` : m.t);
    if (vistos.length > 14) vistos.shift();
    const w = esperas.shift();
    if (w) w(m); else cola.push(m);
  };
  const cerrado = new Promise((ok) => ws.addEventListener('close', ok));
  await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
  const c = {
    ws, cerrado, cola, vistos,
    enviar: (m) => ws.send(JSON.stringify(m)),
    recibir: (ms = 4000) => (cola.length ? Promise.resolve(cola.shift()) : new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error('no llegó ningún mensaje')), ms);
      esperas.push((m) => { clearTimeout(t); ok(m); });
    })),
    async hasta(tipos, ms = 4000, cumple = () => true) {
      const lista = [tipos].flat(), fin = Date.now() + ms;
      for (;;) {
        if (Date.now() > fin) throw new Error(`no llegó ningún "${lista.join('/')}" (llegó: ${vistos.join(', ')})`);
        const m = await this.recibir(Math.max(1, fin - Date.now())).catch(() => null);
        if (m && lista.includes(m.t) && cumple(m)) return m;
      }
    },
  };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  c.enviar(invitado ? { t: 'hola', v: PROTOCOLO, nombre, personaje: 'chica' } : { t: 'hola', v: PROTOCOLO, modo: 'pase', pase: pases[nombre] });
  let m = await c.hasta(['elige_region', 'bienvenida']);
  if (m.t === 'elige_region') { c.enviar({ t: 'region', region }); m = await c.hasta('bienvenida'); }
  c.yo = m;
  c.j = s.juego.jugadores.get(m.id);
  for (const k of ['mensajes', 'acciones', 'viajes', 'pasos', 'charla']) if (c.j[k]) c.j[k].tomar = () => true;
  return c;
}

async function cerrar(c) { c.ws.close(); await c.cerrado; await new Promise((ok) => setTimeout(ok, 50)); }

// Pararse junto a alguien (mirándolo) y hablarle. actor: de la historia; clave: entrenador o transporte del proyecto
async function hablarCon(c, quien) {
  const esActor = Boolean(hoenn.sitios.actores[quien]);
  const mapa = esActor ? hoenn.sitios.actores[quien].mapa : [...s.juego.mapas.values()].find((m) => s.juego.npcs.de(m).some((o) => o?.n?.ruta === quien || o?.n?.clave === quien)).id;
  const m = s.juego.mapas.get(mapa), lista = s.juego.npcs.de(m);
  const i = lista.findIndex((o) => (esActor ? o?.n?.actor === quien : o?.n?.ruta === quien || o?.n?.clave === quien));
  assert.ok(i >= 0, `${quien} está en ${mapa}`);
  const o = lista[i];
  const lados = [o.dir, 1, 2, 3, 4].map((d) => [DIRECCIONES[d], d]);
  const [[dx, dy], d] = lados.find(([[ax, ay]]) => puedePisar(m, o.x + ax, o.y + ay, 0) && !s.juego.npcs.en(m, o.x + ax, o.y + ay, c.j));
  s.juego.teletransportar(c.j, mapa, o.x + dx, o.y + dy, OPUESTA[d]);
  await c.hasta('viaje');
  assert.deepEqual(casillaDeEnfrente(m, c.j.x, c.j.y, c.j.dir), [o.x, o.y]);
  c.enviar({ t: 'hablar', i });
  return c.hasta('dialogo', 4000, m => quien !== 'bolsa' || m.iniciales);
}

// Juega un combate eligiendo siempre el primer movimiento que se pueda; devuelve el combate_fin
async function pelear(c, primero = null) {
  let pide = (primero ?? await c.hasta('combate', 6000)).pide; // la primera jugada viene con el combate
  for (let k = 0; k < 600; k++) {
    if (pide) {
      c.enviar(pide.tipo === 'cambio' ? { t: 'accion', a: { tipo: 'cambio', i: pide.equipo.findIndex((x) => x.ok) } }
        : { t: 'accion', a: { tipo: 'mov', i: pide.movs.map((x, i) => x.ok ? i : -1).filter(i => i >= 0)[k % pide.movs.filter(x => x.ok).length] ?? 0 } });
      pide = null;
    }
    const m = await c.recibir(6000).catch(() => { throw new Error(`la pelea se trabó (llegó: ${c.vistos.join(', ')})`); });
    if (m.t === 'combate_pide') pide = m.pide;
    if (m.t === 'combate_fin') return m;
  }
  throw new Error('el combate no terminó');
}


// El equipo de ensayo permite probar todas las resoluciones sin depender del entrenamiento ni del azar.
function prepararCombate(j) {
  j.equipo = ['Rayquaza', 'Mewtwo', 'Groudon', 'Kyogre', 'Garchomp', 'Miraidon'].map((nombre) => {
    const sp = especie(nombre);
    const movimientos = [...datos.aprende[sp]].filter((m) => ['Dragon Claw','Earthquake','Psychic','Surf','Thunderbolt','Crunch','Ice Beam','Flamethrower','Aura Sphere'].includes(datos.mov(m)?.en)).slice(0,4);
    const r = validarEquipo(datos, [{ especie: sp, nivel: 100, exp: expParaNivel(curvaDe(datos.especie(sp)), 100),
      movimientos, habilidad: 0, objeto: 0, tera: 0, naturaleza: 0, ivs: Array(6).fill(31), evs: Array(6).fill(0) }]);
    assert.ok(!r.error, nombre + ' ' + r.error);
    return r.equipo[0];
  });
}

async function combatir(c, clave) {
  prepararCombate(c.j);
  const d = await hablarCon(c, clave);
  assert.ok(d.seguir, clave + ' ' + d.textos[0]);
  c.enviar({ t: 'historia_seguir' });
  assert.equal((await pelear(c)).ganador, 0, clave);
}

async function ponerReloj(c) {
  s.juego.teletransportar(c.j, '1.1', 5, 2, 2);
  await c.hasta('viaje');
  c.enviar({ t:'historia_reloj' });
  await c.hasta('dialogo',4000,m => m.textos[0].includes('reloj'));
  await c.hasta('historia');
}

async function navegar(c, clave, destino, opcion) {
  let d = await hablarCon(c, clave);
  if (!d.seguir) d = await c.hasta('dialogo');
  assert.equal(d.seguir, true, clave);
  c.enviar({ t: 'historia_seguir', ...(opcion ? { opcion: d.opciones.indexOf(opcion) } : {}) });
  assert.equal((await c.hasta('viaje')).mapa, destino);
}

test('Hoenn por WebSocket desde la mudanza hasta Plubio, sin conceder pasos, medallas ni la Liga', { skip: sin }, async () => {
  const a = await conectar('Ana');
  assert.deepEqual([a.yo.mapa, a.yo.x, a.yo.y], ['0.9', 4, 10]);
  assert.deepEqual(a.yo.escena, { id: 'camioneta', s: 77 });
  assert.equal(a.yo.historia.cap, 0);
  assert.match(a.yo.historia.objetivo, /MAMÁ/);
  assert.ok(a.yo.historia.ocultos.includes('rival-103'));
  assert.equal(hoenn.puedeEntrar(a.j, s.juego.mapas.get('11.3')), false);
  a.enviar({ t: 'historia_escena' });
  assert.match((await a.hasta('dialogo')).textos[0], /MAMÁ/);
  await a.hasta('historia');
  for (const paso of [...hoenn.pasos.values()].slice(1)) {
    assert.equal(hoenn.actuales(a.j)[0]?.id, paso.id);
    if (paso.guia) assert.ok(hoenn.estado(a.j).claves.includes(paso.guia), paso.guia);
    if (paso.actor) {
      assert.ok(hoenn.visible(a.j, paso.actor), paso.id);
      assert.ok(hoenn.puedeEntrar(a.j, s.juego.mapas.get(crudo.actores[paso.actor].mapa)), paso.id);
    }
    if (paso.interaccion === 'reloj') {
      await ponerReloj(a);
    } else if (paso.id === 'rescate') {
      await a.hasta('dialogo',4000,m => m.seguir);
      a.enviar({t:'historia_seguir'});
      const inicio = await a.hasta('combate');
      assert.equal(inicio.caminar, false);
      assert.equal((await pelear(a,inicio)).ganador,0);
      assert.equal((await a.hasta('viaje')).mapa,'1.4');
    } else if (paso.elegir) {
      const d = await hablarCon(a, paso.actor);
      assert.equal(d.iniciales[0][0], 'Hoenn');
      assert.deepEqual(d.opciones, ['Treecko', 'Torchic', 'Mudkip']);
      assert.ok(d.iniciales.length > 1);
      a.enviar({ t: 'historia_seguir', pagina: 0, bola: 1 });
      assert.equal((await a.hasta('equipo_ok')).equipo[0].especie, especie('Torchic'));
      assert.equal(a.j.historia.rival, especie('Mudkip'));
      const bruno = hoenn.equipoRival('rival-103', a.j);
      assert.equal(bruno.nombre, 'BRUNO');
      assert.equal(bruno.sets[0].especie, especie('Mudkip'));
      const aura = hoenn.equipoRival('rival-103', { ...a.j, personaje: 'chico' });
      assert.equal(aura.nombre, 'AURA');
      assert.equal(aura.sets[0].especie, especie('Bagon'));
      assert.notEqual(aura.foto, bruno.foto);
    } else if (paso.campeon) {
      await navegar(a, 'auto-guardia-1', '16.0');
      for (let n = 1; n <= 5; n++) {
        assert.equal(a.j.mapa, '16.' + (n - 1));
        await combatir(a, 'auto-liga-' + n);
        await a.hasta('dialogo', 4000, (m) => m.seguir);
        a.enviar({ t: 'historia_seguir' });
        assert.equal((await a.hasta('viaje')).mapa, n === 5 ? '16.10' : '16.' + n);
      }
    } else if (paso.gimnasio) {
      const id = 'auto-gim-' + paso.gimnasio;
      const lider = s.juego.proyectoDe(a.j).resumen.entrenadores.find((e) => e.clave === id);
      assert.ok(hoenn.puedeEntrar(a.j, s.juego.mapas.get(lider.mapa)), id);
      await combatir(a, id);
      assert.equal(s.juego.entrenadores.medallas(a.j).at(-1), lider.medalla);
      for (const o of hoenn.regalosDe(paso.gimnasio)) assert.ok(a.j.mochila.has(o));
    } else if (paso.viaje) {
      await navegar(a, 'auto-viaje-2', paso.viaje.a, 'C. PORTUAL');
    } else if (paso.pelea || paso.encuentro) {
      if (paso.id === 'jefe-abisal') await navegar(a, 'auto-viaje-9', '24.36');
      if (paso.id === 'admin-tatiano') await navegar(a, 'auto-viaje-5', '19.1');
      await combatir(a, paso.actor);
      if (paso.pokemon) assert.equal(a.j.caja.at(-1).especie, especie(paso.pokemon));
    } else {
      if (paso.id === 'lago') {
        await navegar(a, 'auto-viaje-10', '0.43');
        await navegar(a, 'auto-viaje-7', '0.7');
        assert.equal(hoenn.climas(a.j)['0.7'], 'tormenta');
        assert.ok(hoenn.visible(a.j, 'tierra') && hoenn.visible(a.j, 'mar'));
      }
      await hablarCon(a, paso.actor);
    }
    assert.ok(a.j.historia.hechos.has(paso.id), paso.id);
    if (paso.id === 'paz') assert.equal(hoenn.climas(a.j)['0.7'], undefined);
    if (paso.id === 'paz') assert.ok(!hoenn.visible(a.j, 'mar') && !hoenn.visible(a.j, 'cielo'));
  }
  const g = cuentas.cuenta('Ana').proyectos.hoenn;
  assert.equal(g.liga, true);
  assert.equal(g.historia.hechos.length, hoenn.pasos.size);
  assert.equal(g.medallas.length, 8);
  await cerrar(a);
  const regreso = await conectar('Ana');
  assert.equal(regreso.yo.historia.titulo, 'Hall de la Fama');
  assert.equal(regreso.yo.historia.cap, 12);
});

test('una partida de la campaña anterior conserva sus datos y reanuda después de la medalla correspondiente', { skip: sin }, async () => {
  const cuenta = cuentas.cuenta('Beto');
  const antes = { cap: 5, inicial: 'Torchic', rival: especie('Mudkip'), hechos: ['p0-inicial','c4-regirock','c5-gimnasio'], visitados: ['ciudad-petalia'] };
  const medallas = Object.keys(crudo.equivalencias).slice(0,5);
  cuenta.proyectos = { hoenn: { historia: structuredClone(antes), medallas, vencidos: medallas.map((_,k) => 'auto-gim-' + (k+1)) } };
  const prueba = {};
  prepararCombate(prueba);
  cuenta.equipo = prueba.equipo.slice(0,1);
  cuenta.caja = structuredClone(cuenta.equipo);
  const b = await conectar('Beto');
  assert.equal(hoenn.actuales(b.j)[0].id, 'rio');
  assert.equal(b.j.historia.inicial, 'Torchic');
  assert.equal(b.j.historia.rival, especie('Mudkip'));
  assert.equal(b.j.equipo.length, 1);
  assert.equal(b.j.caja.length, 1);
  assert.deepEqual(s.juego.entrenadores.medallas(b.j),Object.values(crudo.equivalencias).slice(0,5));
  assert.ok(b.j.mochila.has(datos.idObj('HM03')));
  assert.ok(!hoenn.viajeCerrado(b.j,'0.19','0.11'));
  await hablarCon(b,'rio');
  await cerrar(b);
  assert.deepEqual(cuenta.proyectos.hoenn.historiaAnterior, antes);
  const otra = await conectar('Beto');
  assert.equal(hoenn.actuales(otra.j)[0].id,'recluta-instituto');
  assert.deepEqual(cuenta.proyectos.hoenn.historiaAnterior, antes);
});

test('una región sin historia (aquí Kanto, cargada sin su guion) sigue igual en el mismo servidor; de invitado en Hoenn se pasea sin historia', { skip: sin }, async () => {
  const k = await conectar('Caro', { region: 'kanto' });
  assert.equal(k.yo.historia, null);
  assert.equal(k.yo.mochila, undefined);
  // en Kanto el equipo se arma libre; en la historia de Hoenn no se inventa
  const libre = validarEquipo(datos, [{ especie: especie('Rayquaza'), nivel: 100, exp: expParaNivel(curvaDe(datos.especie(especie('Rayquaza'))), 100), movimientos: movsPorNivel(datos, especie('Rayquaza'), 100), habilidad: 0, objeto: 0, tera: 0, naturaleza: 0, ivs: Array(6).fill(31), evs: Array(6).fill(0) }]).equipo;
  k.enviar({ t: 'equipo', equipo: libre });
  assert.equal((await k.hasta(['equipo_ok', 'equipo_error'])).t, 'equipo_ok');
  const a = await conectar('Dani');
  a.enviar({ t: 'equipo', equipo: libre });
  assert.equal((await a.hasta(['equipo_ok', 'equipo_error'])).t, 'equipo_error');
  // de invitado: sin historia, sin despertar y sin los personajes que solo salen en un capítulo
  const inv = await conectar('Paseante', { invitado: true });
  assert.equal(inv.yo.historia.activa, false);
  assert.equal(inv.yo.escena, undefined);
  assert.ok(inv.yo.historia.ocultos.includes('rival-103') && !inv.yo.historia.ocultos.includes('familia'));
  // los Centros Pokémon de Hoenn se encuentran por el nombre del pueblo (ahí vuelves si te quedas sin Pokémon)
  const c = s.juego.mochila.centroDe('ciudad-petalia');
  assert.ok(c && s.juego.mapas.get(c.mapa).npcs.some((n) => n?.enfermera));
  s.juego.teletransportar(a.j, '0.0', 10, 10, 1);
  await a.hasta('viaje');
  assert.equal(cuentas.cuenta('Dani').centro?.lugar, 'ciudad-petalia');
});

test('el personaje del paso que toca te ve al acercarte: ¡!, camina hasta ti y habla (una vez, hasta que te alejes)', { skip: sin }, async () => {
  pases.Eli = (await cuentas.crear('Eli', 'secreto1', { base: 'chica', colores: {} }, '10.0.5.9')).token;
  const e = await conectar('Eli');
  hoenn.darPokemon(e.j, 'Treecko', 5);
  e.j.historia.hechos = new Set(crudo.capitulos[0].pasos.slice(0, crudo.capitulos[0].pasos.findIndex(p => p.id === 'rival-103')).map(p => p.id));
  const m = s.juego.mapas.get('0.18'), lista = s.juego.npcs.de(m);
  const i = lista.findIndex((o) => o?.n?.actor === 'rival-103'), rival = lista[i];
  const libre = (x, y) => puedePisar(m, x, y, 0) && !s.juego.npcs.en(m, x, y, e.j);
  // una casilla lejos (no te ve) con una vecina desde donde sí: das ese paso
  let lejos = null;
  for (let y = 0; y < m.alto && !lejos; y++) {
    for (let x = 0; x < m.ancho && !lejos; x++) {
      if (!libre(x, y) || rutaHacia(m, rival, { x, y }, (a, b) => s.juego.npcs.en(m, a, b, e.j))) continue;
      for (const d of [1, 2, 3, 4]) {
        const [dx, dy] = DIRECCIONES[d];
        const r = libre(x + dx, y + dy) && rutaHacia(m, rival, { x: x + dx, y: y + dy }, (a, b) => s.juego.npcs.en(m, a, b, e.j));
        if (r && r.length >= 1) { lejos = { x, y, d, dx, dy, r }; break; }
      }
    }
  }
  assert.ok(lejos, 'hay por donde acercarse al rival');
  s.juego.teletransportar(e.j, '0.18', lejos.x, lejos.y, lejos.d);
  await e.hasta('viaje');
  e.enviar({ t: 'paso', x: lejos.x + lejos.dx, y: lejos.y + lejos.dy, dir: lejos.d });
  const visto = await e.hasta('te_vio');
  assert.equal(visto.i, i);
  assert.equal(visto.historia, true);
  assert.deepEqual(visto.ruta, lejos.r);
  assert.ok(visto.ruta.length <= RADIO_VISTO);
  // te reta (lo que dice llega luego; el navegador lo muestra cuando el rival ya llegó)
  const d = await e.hasta('dialogo');
  assert.equal(d.seguir, true);
  assert.match(d.textos[0], /BRUNO/);
  // mientras viene no te escapas
  e.enviar({ t: 'paso', x: lejos.x, y: lejos.y, dir: OPUESTA[lejos.d] });
  assert.equal((await e.hasta('corrige')).x, lejos.x + lejos.dx);
  // ya te vio: aunque sigas cerca no vuelve a ir por ti
  e.j.visto = null;
  e.j.historiaEspera = null;
  assert.equal(hoenn.alPisar(e.j), false);
  // cuando ya no le toca (otro paso), tampoco
  e.j.cercaDe.clear();
  e.j.historia.hechos.add('rival-103');
  assert.equal(hoenn.alPisar(e.j), false);
});


test('otra persona elige un inicial de otra página y no activa ni oculta la escena del vecino', { skip: sin }, async () => {
  for (const [k, n] of ['Sol', 'Luz'].entries()) {
    pases[n] = (await cuentas.crear(n, 'secreto1', { base: 'chica', colores: {} }, '10.0.6.' + (1+k))).token;
  }
  const sol = await conectar('Sol'), luz = await conectar('Luz');
  sol.enviar({ t: 'historia_escena' });
  await sol.hasta('historia');
  await ponerReloj(sol);
  await hablarCon(sol, 'familia');
  await hablarCon(sol, 'bola-rival');
  const oferta = await hablarCon(sol, 'bolsa');
  const tasa = s.juego.admin.tasaShiny;
  try {
    s.juego.admin.tasaShiny = 1;
    sol.enviar({ t: 'historia_seguir', pagina: 1, bola: 0 });
    const inicial = (await sol.hasta('equipo_ok')).equipo[0];
    assert.equal(inicial.especie, oferta.iniciales[1][1][0]);
    assert.equal(inicial.shiny, true);
  } finally {
    s.juego.admin.tasaShiny = tasa;
  }
  assert.ok(hoenn.visible(sol.j, 'rescate'));
  assert.ok(!hoenn.visible(luz.j, 'rescate'));
  assert.equal(luz.j.equipo.length, 0);
  assert.equal(s.juego.teletransportar(sol.j, '0.19', 15, 58, 2),false);
  await cerrar(sol);
  const otra = await conectar('Sol');
  assert.equal(hoenn.actuales(otra.j)[0].id, 'rescate');
  assert.equal(otra.j.equipo.length, 1);
});

test('la campaña anterior no vuelve a entregar el inicial ni revoca un campeonato', { skip: sin }, async () => {
  for (const [k, nombre] of ['Leo', 'Ivo'].entries()) {
    pases[nombre] = (await cuentas.crear(nombre, 'secreto1', { base: 'chica', colores: {} }, '10.0.6.' + (3+k))).token;
    const cuenta = cuentas.cuenta(nombre);
    const prueba = {};
    prepararCombate(prueba);
    cuenta.equipo = prueba.equipo.slice(0,1);
    const historia = { cap: k ? 12 : 0, inicial: 'Torchic', rival: especie('Mudkip'), hechos: ['p0-despertar','p0-inicial'] };
    const medallas = k ? Object.keys(crudo.equivalencias) : [];
    cuenta.proyectos = { hoenn: { historia, medallas, liga: Boolean(k) } };
    const cliente = await conectar(nombre);
    assert.equal(cliente.j.equipo.length, 1);
    assert.equal(hoenn.actuales(cliente.j)[0]?.id, k ? undefined : 'rescate');
    assert.equal(cliente.yo.historia.cap, k ? 12 : 0);
    await cerrar(cliente);
    assert.deepEqual(cuenta.proyectos.hoenn.historiaAnterior, historia);
    assert.equal(cuenta.proyectos.hoenn.liga, Boolean(k));
  }
});

test('la escena de TV respeta la mudanza ya vista y la pendiente al reconectar', { skip: sin }, async () => {
  for (const [n, nombre] of ['Elsa','Raul'].entries()) {
    pases[nombre] = (await cuentas.crear(nombre, 'secreto1', { base:'chica', colores:{} }, '10.0.8.'+(n+1))).token;
    const cuenta = cuentas.cuenta(nombre);
    if (n) cuenta.proyectos = { hoenn: { historia: { campana:'quetzal-a9', cap:0, hechos:['mudanza'] } } };
    else {
      const c = await conectar(nombre);
      c.enviar({ t:'historia_escena' });
      await c.hasta('historia');
      await cerrar(c);
    }
    const c = await conectar(nombre);
    assert.equal(c.yo.escena, undefined);
    assert.equal(hoenn.actuales(c.j)[0].id, n ? 'vecino' : 'reloj');
    await cerrar(c);
  }
});

test('una partida ya avanzada que quedó en un lugar ahora cerrado aparece en su último Centro abierto, no en Villa Raíz', { skip: sin }, async () => {
  const hasta = (id) => { const l = crudo.capitulos.flatMap((c) => c.pasos.map((p) => [p.id, c.n])); const k = l.findIndex(([p]) => p === id); return { hechos: l.slice(0, k + 1).map(([p]) => p), cap: l[k + 1][1] }; };
  const casos = [
    // paso hecho, medallas, dónde quedó, centro anotado, lugares visitados, dónde aparece
    ['norman', 0, { mapa: '0.3' }, null, ['villa-raiz', 'pueblo-escaso', 'ciudad-petalia', 'ciudad-ferrica'], 'ciudad-petalia'],
    ['norman', 0, 'centro:ciudad-ferrica', 'ciudad-ferrica', ['villa-raiz', 'pueblo-escaso', 'ciudad-petalia', 'ciudad-ferrica'], 'ciudad-petalia'],
    ['recluta-museo', 2, { mapa: '0.2' }, 'ciudad-portual', ['ciudad-petalia', 'ciudad-portual', 'ciudad-malvalona'], 'ciudad-portual'],
    ['medalla-5', 5, 'centro:ciudad-arborada', 'ciudad-arborada', ['ciudad-petalia', 'ciudad-malvalona', 'ciudad-arborada'], 'ciudad-malvalona'],
    ['maximo-carta', 2, 'centro:pueblo-azuliza', 'pueblo-azuliza', ['ciudad-petalia', 'pueblo-azuliza'], 'pueblo-azuliza'], // aquí sí se queda
  ];
  const centroDe = (l) => s.juego.mochila.centroDe(l);
  for (const [i, [paso, nMed, donde, centro, visitados, sale]] of casos.entries()) {
    const nombre = `Vieja${i}`;
    pases[nombre] = (await cuentas.crear(nombre, 'secreto1', { base: 'chica', colores: {} }, `10.0.7.${i + 1}`)).token;
    const cuenta = cuentas.cuenta(nombre), prueba = {};
    prepararCombate(prueba);
    cuenta.equipo = prueba.equipo.slice(0, 1);
    const lugar = typeof donde === 'string' ? { ...centroDe(donde.slice(7)) } : { ...donde, dir: 1 };
    if (lugar.x === undefined) { // cualquier casilla de esa ciudad
      const m = s.juego.mapas.get(lugar.mapa);
      const k = m.celdas.findIndex((c, i) => puedePisar(m, i % m.ancho, Math.floor(i / m.ancho), 0) && i > m.ancho * 10);
      Object.assign(lugar, { x: k % m.ancho, y: Math.floor(k / m.ancho) });
    }
    cuenta.centro = centro ? { ...centroDe(centro) } : null;
    const h = hasta(paso);
    cuenta.proyectos = { hoenn: {
      historia: { ...h, inicial: 'Torchic', rival: especie('Mudkip'), visitados, campana: 'quetzal-a9', versionEscenas: 2 },
      medallas: Object.values(crudo.equivalencias).slice(0, nMed), lugar,
    } };
    const c = await conectar(nombre);
    assert.equal(s.juego.mapas.get(c.j.mapa).lugar, sale, `${paso}: aparece en ${c.j.mapa}`);
    assert.ok(hoenn.conectado(c.j, s.juego.mapaDe(c.j)), paso);
    assert.equal(c.j.equipo.length, 1);
    await cerrar(c);
  }
});
