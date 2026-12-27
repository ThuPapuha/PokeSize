// Pruebas de las regiones juntas (v0.6): las reglas del paso (SURF, CASCADA, bordillos) en un mapa de prueba, el
// recorrido de herramientas/alcance.mjs, que los proyectos generados (proyectos/*.json) se jueguen en orden y, con un
// servidor de prueba con las tres regiones: elegir región, no salir de ella, el guardia y las salas de la liga,
// perder, ser campeón, salir a media liga, los transportes, CORTE y SURF. Lo que usa datos/ o proyectos/ se salta si
// no están.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { validarEquipo, curvaDe } from '../servidor/combate/pokemon.mjs';
import { Cuentas } from '../servidor/cuentas.mjs';
import { crearServidor, PROTOCOLO } from '../servidor/servidor.mjs';
import { movsPorNivel } from '../servidor/historia.mjs';
import { cargarProyecto } from '../servidor/proyectos.mjs';
import { DIRECCIONES, OPUESTA, prepararMapa, pasoPosible, esAgua, esCascada, celda, puedePisar, warpEn } from '../publico/reglas.js';
import { expParaNivel } from '../publico/crecimiento.js';
import { recorrerRegion, caminoMasBarato, viajesDeCarros } from '../herramientas/alcance.mjs';
import { revisarOrden } from '../herramientas/liga.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(AQUI, '..');
const DATOS = path.join(APP, 'datos');
let indice = null;
try { indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')); } catch { /* sin datos */ }
const leerMapa = (id) => JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8'));
const leerProyecto = (r) => JSON.parse(fs.readFileSync(path.join(APP, 'proyectos', `${r}.json`), 'utf8'));
const REGIONES = ['hoenn', 'kanto', 'johto'];
const hayProyectos = REGIONES.every((r) => fs.existsSync(path.join(APP, 'proyectos', `${r}.json`)));
const sinDatos = indice?.regiones?.hoenn && indice.regiones.kanto && indice.regiones.johto && hayProyectos
  ? false : 'faltan datos/ con las tres regiones o proyectos/ (corre el extractor y herramientas/poblar.mjs)';

// ------------------------------------------------------------ las reglas del paso (sin datos)

// 6x7: tierra (elevación 3) arriba con un bordillo hacia abajo en (1,1) (con colisión, como en la ROM), agua
// (elevación 1) en las filas 3 a 5 con suelo seco en (0,3) y una cascada en (4,4), y tierra alta (4) en la fila 6
function mapaDePrueba({ bordillo = true } = {}) {
  const ancho = 6, alto = 7, celdas = [];
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) celdas.push(y <= 2 ? 3 : y <= 5 ? 1 : 4);
  if (bordillo) celdas[1 * ancho + 1] = (1 << 4) | 3;
  return prepararMapa({
    id: 't', nombre: 'Prueba', ancho, alto, celdas, puertas: [], warps: [],
    saltos: bordillo ? { 1: [1 * ancho + 1] } : {}, secos: [3 * ancho], cascadas: [4 * ancho + 4],
  });
}

test('los bordillos se saltan solo hacia su lado y se cae dos casillas más allá', () => {
  const m = mapaDePrueba();
  const a = { elev: 3, surf: false };
  assert.deepEqual(pasoPosible(m, 1, 0, 1, 1, 1, a), { x: 1, y: 2, elev: 3, surf: false, salto: true });
  assert.equal(pasoPosible(m, 1, 2, 1, 1, 2, a), null, 'de abajo no se sube');
  assert.equal(pasoPosible(m, 0, 1, 1, 1, 4, a), null, 'ni se entra de lado');
  assert.deepEqual(pasoPosible(m, 0, 0, 1, 0, 4, a), { x: 1, y: 0, elev: 3, surf: false }, 'lo demás, como siempre');
});

test('SURF: sin la MO el agua es pared; con ella se entra, se baja solo a tierra de elevación 3 y el suelo seco no es agua', () => {
  const m = mapaDePrueba();
  assert.equal(pasoPosible(m, 2, 2, 2, 3, 1, { elev: 3, surf: false }, {}), null);
  assert.deepEqual(pasoPosible(m, 2, 2, 2, 3, 1, { elev: 3, surf: false }, { surf: true }), { x: 2, y: 3, elev: 1, surf: true });
  assert.deepEqual(pasoPosible(m, 2, 3, 2, 2, 2, { elev: 1, surf: true }), { x: 2, y: 2, elev: 3, surf: false }, 'a tierra');
  assert.equal(pasoPosible(m, 2, 5, 2, 6, 1, { elev: 1, surf: true }), null, 'a tierra alta no');
  assert.ok(esAgua(m, 1, 3));
  assert.ok(!esAgua(m, 0, 3), 'el suelo seco de elevación 1 no es agua');
  assert.equal(pasoPosible(m, 0, 2, 0, 3, 1, { elev: 3, surf: false }, { surf: true }), null, 'ni se empieza a surfear en él');
  assert.deepEqual(pasoPosible(m, 1, 3, 0, 3, 3, { elev: 1, surf: true }), { x: 0, y: 3, elev: 1, surf: true },
    'surfeando se pasa (como el motor del juego, que solo mira la elevación)');
});

test('CASCADA: se baja sola, se sube con la MO y no se entra de lado', () => {
  const m = mapaDePrueba();
  const s = { elev: 1, surf: true };
  assert.ok(esCascada(m, 4, 4));
  assert.equal(pasoPosible(m, 4, 5, 4, 4, 2, s, { surf: true }), null);
  assert.deepEqual(pasoPosible(m, 4, 5, 4, 4, 2, s, { surf: true, cascada: true }), { x: 4, y: 4, elev: 1, surf: true });
  assert.deepEqual(pasoPosible(m, 4, 3, 4, 4, 1, s, { surf: true }), { x: 4, y: 4, elev: 1, surf: true }, 'bajarla no pide nada');
  assert.equal(pasoPosible(m, 3, 4, 4, 4, 4, s, { surf: true, cascada: true }), null);
});

test('alcance: el recorrido salta bordillos, surfea con la MO y el camino más barato quita a los menos', () => {
  const mapas = new Map([['t', mapaDePrueba()]]);
  const sin = recorrerRegion(mapas, ['t', 0, 0]).get('t');
  assert.ok(sin.has(2 * 6 + 1), 'saltando el bordillo');
  assert.ok(!sin.has(1 * 6 + 1), 'el bordillo mismo no se pisa');
  assert.ok(!sin.has(3 * 6 + 2), 'sin SURF no se llega al agua');
  const con = recorrerRegion(mapas, ['t', 0, 0], () => false, { surf: true }).get('t');
  assert.ok(con.has(5 * 6 + 2) && con.has(4 * 6 + 4) && con.has(3 * 6), 'el agua, la cascada (de bajada) y el suelo seco');
  assert.ok(!con.has(6 * 6 + 2), 'la tierra alta no');
  // la fila 1 está tapada salvo (3,1), donde hay alguien que se puede quitar
  const costo = (id, x, y) => (y !== 1 ? 0 : x === 3 ? 1 : Infinity);
  const meta = (id, x, y) => y === 2;
  const llano = new Map([['t', mapaDePrueba({ bordillo: false })]]);
  assert.deepEqual(caminoMasBarato(llano, ['t', 0, 0], costo, meta), [['t', 3, 1]]);
  assert.deepEqual(caminoMasBarato(mapas, ['t', 0, 0], costo, meta), [], 'con el bordillo no hay que quitar a nadie');
  const cerrado = (id, x, y) => (y === 1 ? Infinity : 0);
  assert.equal(caminoMasBarato(llano, ['t', 0, 0], cerrado, meta), null);
  const viajes = [{ mapa: 't', x: 5, y: 0, destino: { mapa: 't', x: 5, y: 2 } }];
  assert.deepEqual(caminoMasBarato(llano, ['t', 0, 0], cerrado, meta, {}, viajes), [], 'o con alguien que te lleve');
});

// ------------------------------------------------------------ los proyectos generados

for (const region of REGIONES) {
  test(`${region}: los 8 gimnasios y la liga se juegan en orden, con sus MO y transportes`, { skip: sinDatos }, () => {
    const p = leerProyecto(region);
    const lideres = p.entrenadores.filter((e) => e.tipo === 'lider').sort((a, b) => a.requiere - b.requiere);
    assert.deepEqual(lideres.map((l) => l.requiere), [0, 1, 2, 3, 4, 5, 6, 7]);
    assert.equal(new Set(lideres.map((l) => l.medalla)).size, 8, 'ocho medallas distintas');
    // la liga: uno tras otro, todos piden las 8 medallas, el campeón al final te regresa al vestíbulo
    const liga = p.entrenadores.filter((e) => e.tipo === 'liga');
    assert.equal(liga.length, 5);
    assert.deepEqual(liga.map((e) => e.mapa), p.liga.salas);
    liga.forEach((e, i) => {
      assert.equal(e.requiere, 8);
      assert.deepEqual(e.antes ?? [], i ? [liga[i - 1].clave] : []);
      assert.deepEqual(e.salida, p.liga.salida);
      if (i < liga.length - 1) assert.equal(e.luego.mapa, liga[i + 1].mapa);
    });
    assert.deepEqual(liga.map((e) => Boolean(e.campeon)), [false, false, false, false, true]);
    assert.deepEqual(liga.at(-1).luego, p.liga.salida);
    const guardias = p.transportes.filter((t) => t.clave.startsWith('auto-guardia-'));
    assert.ok(guardias.length >= 1 && guardias.every((g) => g.requiere === 8 && g.destino.mapa === p.liga.salas[0]));
    // y se llega a cada uno con lo que ya tienes (sin ocultar a nadie más)
    const porId = new Map(Object.entries(indice.mapas).filter(([, m]) => m.region === region).map(([id]) => [id, prepararMapa(leerMapa(id))]));
    const ocultos = new Map(Object.entries(p.ocultos ?? {}).map(([id, l]) => [id, new Set(l)]));
    const m0 = porId.get(indice.regiones[region].inicio);
    const quitar = [];
    // (los ARIADOS del gimnasio de AZALEA te llevan por su telaraña: servidor/cinematicas.mjs)
    const carros = viajesDeCarros(JSON.parse(fs.readFileSync(path.join(APP, 'historia', `${region}.json`), 'utf8')).escenas?.filter((e) => !e.desde), JSON.parse(fs.readFileSync(path.join(DATOS, 'cinematicas.json'), 'utf8')).escenas);
    const r = revisarOrden({
      porId, p, carros, mo: p.mo, inicio: [m0.id, ...m0.inicio], guardias, total: 8,
      lideres: lideres.map((e) => ({ k: e.requiere + 1, ciudad: e.nombre, mapa: e.mapa, x: e.x, y: e.y })),
      oculto: (id, i) => ocultos.get(id)?.has(i) ?? false, ocultar: (id, i) => quitar.push(`${id}#${i}`),
    });
    assert.deepEqual(r.avisos, []);
    assert.deepEqual(quitar, []);
  });
}

// ------------------------------------------------------------ jugando (servidor con las tres regiones)

const datos = sinDatos ? null : cargarDatos(path.join(DATOS, 'combate'));
const sin = sinDatos || (datos ? false : 'faltan los datos de combate');
const especie = (n) => datos.especies.findIndex((e) => e?.sel && e.n === n);
const MAPAS = { hoenn: ['0.9', '16.10', '16.0', '16.1', '16.2', '16.3', '16.4', '19.0', '19.1', '0.6', '0.7', '0.19'], kanto: ['37.57'], johto: ['34.123'] };
let s, puerto, cuentas, hoenn;
const pases = {};

before(async () => {
  if (sin) return;
  cuentas = new Cuentas({ scryptOpciones: { N: 1024, r: 8, p: 1 } });
  const limites = cuentas.limites.bind(cuentas);
  cuentas.limites = (ip) => { const l = limites(ip); l.intentos.tomar = () => true; return l; };
  for (const [i, n] of ['Ana', 'Beto', 'Caro', 'Dani', 'Eva'].entries()) {
    pases[n] = (await cuentas.crear(n, 'secreto1', { base: 'chica', colores: {} }, `10.0.4.${i + 1}`)).token;
  }
  const crudos = Object.values(MAPAS).flat().map(leerMapa);
  const proyectos = REGIONES.map((region) => {
    const r = cargarProyecto(leerProyecto(region), { mapas: crudos, datos, sprites: indice.npcs ?? [] });
    return {
      id: region, nombre: r.proyecto.nombre, mapasJson: r.mapasJson, resumen: r.proyecto, region,
      nombreRegion: indice.regiones[region].nombre, inicio: indice.regiones[region].inicio,
    };
  });
  hoenn = proyectos[0].resumen;
  s = crearServidor({
    puerto: 0, host: '127.0.0.1', mapa: crudos[0], mapas: crudos, max: 8, personajes: ['chica'], cuentas, combate: datos,
    log: () => {}, opcionesPelea: { encuentro: 0 }, proyectos,
  });
  puerto = await s.escuchar();
  for (const m of s.juego.mapas.values()) for (const o of s.juego.npcs.de(m)) if (o) o.pausa = performance.now() + 600000; // nadie se mueve solo
});
after(() => s?.cerrar());
const abiertos = new Set();
afterEach(async () => {
  for (const c of [...abiertos]) { c.ws.close(); await c.cerrado; }
  await new Promise((ok) => setTimeout(ok, 30));
});

// Conecta; si el servidor pide región y se da `region`, la elige. c.eligio: el elige_region que llegó (o null)
async function conectar(nombre, { invitado = false, region = null } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${puerto}/ws`);
  const cola = [], esperas = [];
  const vistos = []; // los últimos tipos que llegaron (para saber dónde se trabó una prueba)
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    vistos.push(m.t === 'dialogo' ? `dialogo(${m.textos.at(-1)})` : m.t);
    if (vistos.length > 12) vistos.shift();
    const w = esperas.shift();
    if (w) w(m); else cola.push(m);
  };
  const cerrado = new Promise((ok) => ws.addEventListener('close', ok));
  await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
  const c = {
    ws, cerrado, cola, vistos, eligio: null,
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
        if (!m) continue;
        if (lista.includes(m.t) && cumple(m)) return m;
      }
    },
  };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  c.enviar(invitado ? { t: 'hola', v: PROTOCOLO, nombre, personaje: 'chica' } : { t: 'hola', v: PROTOCOLO, modo: 'pase', pase: pases[nombre] });
  let m = await c.hasta(['elige_region', 'bienvenida']);
  if (m.t === 'elige_region') {
    c.eligio = m;
    if (!region) return c;
    c.enviar({ t: 'region', region });
    m = await c.hasta('bienvenida');
  }
  c.yo = m;
  c.j = s.juego.jugadores.get(m.id);
  for (const k of ['mensajes', 'acciones', 'viajes', 'pasos', 'charla']) if (c.j[k]) c.j[k].tomar = () => true;
  return c;
}

function equipo(nombre, nivel, extra = []) {
  const sp = especie(nombre);
  const r = validarEquipo(datos, [{
    especie: sp, nivel, exp: expParaNivel(curvaDe(datos.especie(sp)), nivel), movimientos: movsPorNivel(datos, sp, nivel),
    habilidad: 0, objeto: 0, tera: datos.especie(sp).t[0], naturaleza: 0, ivs: Array(6).fill(31), evs: [0, 0, 0, 0, 0, 0],
  }]);
  assert.equal(r.error, undefined);
  // las MO que haga falta, sin preguntar si las aprende (para probar el servidor, no la legalidad)
  for (const [i, mov] of extra.entries()) r.equipo[0].movimientos[i] = datos.idMov(mov);
  return r.equipo;
}
const fuerte = (extra) => equipo('Rayquaza', 100, extra);

async function pelear(c) {
  const ini = await c.hasta('combate', 6000);
  let pide = ini.pide, ultimo = pide;
  for (let k = 0; k < 600; k++) {
    if (pide) ultimo = pide;
    if (pide) {
      if (pide.tipo === 'cambio') c.enviar({ t: 'accion', a: { tipo: 'cambio', i: pide.equipo.findIndex((x) => x.ok) } });
      else c.enviar({ t: 'accion', a: { tipo: 'mov', i: pide.movs.findIndex((x) => x.ok) } });
      pide = null;
    }
    const m = await c.recibir(6000).catch(() => { throw new Error(`la pelea se trabó (llegó: ${c.vistos.join(', ')}; lo último que pidió: ${JSON.stringify(ultimo)})`); });
    if (m.t === 'combate_pide') pide = m.pide;
    if (m.t === 'combate_fin') return m;
  }
  throw new Error('el combate no terminó');
}

const indiceDe = (mapa, clave) => s.juego.npcs.de(s.juego.mapas.get(mapa)).findIndex((o) => o?.n?.ruta === clave || o?.n?.clave === clave);
const ponerMedallas = (j, n) => { const p = s.juego.entrenadores.progreso(j); p.medallas.clear(); for (let k = 1; k <= n; k++) p.medallas.add(`MEDALLA ${k}`); };

// Pararse frente a alguien (en la casilla a la que mira, mirándolo) y hablarle
async function hablarCon(c, mapa, clave) {
  const i = indiceDe(mapa, clave);
  assert.ok(i >= 0, `${clave} está en ${mapa}`);
  const o = s.juego.npcs.de(s.juego.mapas.get(mapa))[i];
  const [dx, dy] = DIRECCIONES[o.dir];
  s.juego.teletransportar(c.j, mapa, o.x + dx, o.y + dy, OPUESTA[o.dir]);
  await c.hasta('viaje');
  c.enviar({ t: 'hablar', i });
  return c.hasta('dialogo');
}

// Cierra lo que dijo (como el navegador) y espera a que te lleve
async function seguirViaje(c) {
  c.enviar({ t: 'historia_seguir' });
  return c.hasta('viaje');
}

test('la primera vez eliges región; con cuenta queda guardada y no se sale de ella hasta ganar su liga', { skip: sin }, async () => {
  const a = await conectar('Ana');
  assert.deepEqual(a.eligio.regiones.map((r) => r.id), ['hoenn', 'kanto', 'johto']);
  assert.deepEqual(a.eligio.regiones.map((r) => r.nombre), ['Hoenn', 'Kanto', 'Johto']);
  a.enviar({ t: 'region', region: 'mayab' });
  assert.equal((await a.hasta('error')).codigo ?? 'region', 'region');
  a.enviar({ t: 'region', region: 'kanto' });
  const b = await a.hasta('bienvenida');
  assert.equal(b.mapa, '37.57');
  assert.equal(cuentas.cuenta('Ana').region, 'kanto');
  const j = s.juego.jugadores.get(b.id);
  // a otra región no se llega (ni con un viaje del servidor)
  assert.equal(s.juego.teletransportar(j, '16.10', 9, 6, 2), false);
  assert.match((await a.hasta('aviso')).texto, /No puedes salir de Kanto hasta ganar su LIGA/);
  assert.equal(j.mapa, '37.57');
  a.ws.close();
  await a.cerrado;
  await new Promise((ok) => setTimeout(ok, 50));
  // al volver ya no se pregunta
  const otra = await conectar('Ana');
  assert.equal(otra.eligio, null);
  assert.equal(otra.yo.mapa, '37.57');
  // de invitado se elige cada vez
  const inv = await conectar('Viajero', { invitado: true, region: 'johto' });
  assert.ok(inv.eligio);
  assert.equal(inv.yo.mapa, '34.123');
  const info = await (await fetch(`http://127.0.0.1:${puerto}/info`)).json();
  assert.deepEqual(info.regiones, ['hoenn', 'kanto', 'johto']);
});

test('transportes: el teleférico te lleva y el que pide medallas dice cuántas faltan', { skip: sin }, async () => {
  const c = await conectar('Eva', { region: 'hoenn' });
  assert.equal(c.yo.mapa, '0.9');
  const tele = hoenn.transportes.find((t) => t.mapa === '19.0');
  const d = await hablarCon(c, '19.0', tele.clave);
  assert.equal(d.seguir, true);
  const v = await seguirViaje(c);
  assert.deepEqual([v.mapa, v.x, v.y], [tele.destino.mapa, tele.destino.x, tele.destino.y]);
  const barco = hoenn.transportes.find((t) => t.mapa === '0.6' && t.requiere === 7);
  assert.ok(barco, 'el de Algaria a Arrecípolis pide 7 medallas');
  const no = await hablarCon(c, '0.6', barco.clave);
  assert.match(no.textos.at(-1), /Tienes 0 de 7/);
  assert.ok(!no.seguir);
  ponerMedallas(c.j, 7);
  assert.equal((await hablarCon(c, '0.6', barco.clave)).seguir, true);
  assert.equal((await seguirViaje(c)).mapa, '0.7');
});

test('la liga: el guardia pide 8 medallas, cada sala lleva a la siguiente, perder te regresa y el campeón queda', { skip: sin }, async () => {
  const testigo = await conectar('Testigo', { invitado: true, region: 'kanto' });
  const c = await conectar('Beto', { region: 'hoenn' });
  const j = c.j;
  // Probar los traslados y el campeonato sin depender de que un solo Rayquaza sobreviva a un crítico.
  const equipoLiga = () => ['Rayquaza','Miraidon','Groudon','Kyogre','Garchomp','Mewtwo'].flatMap(n => equipo(n,100));
  j.equipo = equipoLiga();
  const [l1, l2, , , campeon] = hoenn.entrenadores.filter((e) => e.tipo === 'liga');
  const guardia = hoenn.transportes.find((t) => t.clave.startsWith('auto-guardia-'));
  // sin medallas, el guardia no deja pasar
  assert.match((await hablarCon(c, '16.10', guardia.clave)).textos.at(-1), /Tienes 0 de 8/);
  ponerMedallas(j, 8);
  await hablarCon(c, '16.10', guardia.clave);
  let v = await seguirViaje(c);
  assert.deepEqual([v.mapa, v.x, v.y], [guardia.destino.mapa, guardia.destino.x, guardia.destino.y]);
  // al segundo no se le puede retar antes que al primero
  assert.match((await hablarCon(c, l2.mapa, l2.clave)).textos[0], /Primero tienes que ganarle/);
  // primero: se gana y te lleva a la sala siguiente
  assert.equal((await hablarCon(c, l1.mapa, l1.clave)).seguir, true);
  c.enviar({ t: 'historia_seguir' });
  assert.equal((await pelear(c)).ganador, 0);
  await c.hasta('dialogo', 4000, (m) => m.seguir);
  v = await seguirViaje(c);
  assert.deepEqual([v.mapa, v.x, v.y], [l1.luego.mapa, l1.luego.x, l1.luego.y]);
  assert.ok(j.proyecto.vencidos.has(l1.clave));
  // al que ya le ganaste te deja pasar otra vez
  assert.match((await hablarCon(c, l1.mapa, l1.clave)).textos.at(-1), /Adelante/);
  assert.equal((await seguirViaje(c)).mapa, l1.luego.mapa);
  // perder contra el segundo: al vestíbulo y la liga empieza otra vez
  j.equipo = equipo('Magikarp', 5);
  await hablarCon(c, l2.mapa, l2.clave);
  c.enviar({ t: 'historia_seguir' });
  assert.equal((await pelear(c)).ganador, 1);
  assert.match((await c.hasta('dialogo', 4000, (m) => m.seguir)).textos.at(-1), /empezar desde el primero/);
  v = await seguirViaje(c);
  assert.deepEqual([v.mapa, v.x, v.y], [hoenn.liga.salida.mapa, hoenn.liga.salida.x, hoenn.liga.salida.y]);
  assert.ok(!j.proyecto.vencidos.has(l1.clave));
  assert.ok(!cuentas.cuenta('Beto').proyectos.hoenn.vencidos.includes(l1.clave), 'también en la cuenta');
  // el campeón (con los cuatro de antes ya vencidos)
  j.equipo = equipoLiga();
  for (const e of hoenn.entrenadores.filter((x) => x.tipo === 'liga' && !x.campeon)) j.proyecto.vencidos.add(e.clave);
  await hablarCon(c, campeon.mapa, campeon.clave);
  c.enviar({ t: 'historia_seguir' });
  assert.equal((await pelear(c)).ganador, 0);
  assert.match((await c.hasta('dialogo', 4000, (m) => m.seguir)).textos.join(' '), /CAMPEÓN de Hoenn/);
  assert.match((await testigo.hasta('aviso', 4000, (m) => /CAMPEÓN/.test(m.texto))).texto, /Beto es el nuevo CAMPEÓN de Hoenn/);
  v = await seguirViaje(c);
  assert.equal(v.mapa, hoenn.liga.salida.mapa);
  assert.equal(cuentas.cuenta('Beto').proyectos.hoenn.liga, true);
  // ya campeón, perder no borra la liga y salir de la región ya tiene otro aviso
  assert.match(s.juego.avisoRegion(j), /Pronto podrás viajar/);
});

test('si te vas a media liga, vuelves al vestíbulo y la liga empieza otra vez', { skip: sin }, async () => {
  const c = await conectar('Caro', { region: 'hoenn' });
  const [l1] = hoenn.entrenadores.filter((e) => e.tipo === 'liga');
  ponerMedallas(c.j, 8);
  c.j.proyecto.vencidos.add(l1.clave);
  s.juego.teletransportar(c.j, l1.luego.mapa, l1.luego.x, l1.luego.y, 2);
  await c.hasta('viaje');
  c.ws.close();
  await c.cerrado;
  await new Promise((ok) => setTimeout(ok, 50));
  const g = cuentas.cuenta('Caro').proyectos.hoenn;
  assert.deepEqual(g.lugar, hoenn.liga.salida);
  assert.ok(!g.vencidos.includes(l1.clave));
  assert.equal(g.medallas.length, 8);
  const otra = await conectar('Caro');
  assert.deepEqual([otra.yo.mapa, otra.yo.x, otra.yo.y], [hoenn.liga.salida.mapa, hoenn.liga.salida.x, hoenn.liga.salida.y]);
});

test('MO: CORTE quita el árbol para todos un rato y SURF deja entrar al agua, con las medallas que pide la región', { skip: sin }, async () => {
  const c = await conectar('Dani', { region: 'hoenn' });
  const j = c.j;
  const p = s.juego.entrenadores.progreso(j);
  for (const e of hoenn.entrenadores) if (e.tipo === 'ruta') p.vencidos.add(e.clave); // que nadie te rete mientras pruebas
  j.equipo = fuerte();
  // ---- CORTE en la Ruta 104
  const m = s.juego.mapas.get('0.19');
  const lista = s.juego.npcs.de(m);
  const i = lista.findIndex((o) => o?.n?.mo === 'corte');
  assert.ok(i >= 0, 'hay un árbol en la Ruta 104');
  const arbol = lista[i];
  const lado = [1, 2, 3, 4].map((d) => [d, arbol.x - DIRECCIONES[d][0], arbol.y - DIRECCIONES[d][1]])
    .find(([, x, y]) => puedePisar(m, x, y, 0) && !s.juego.npcs.en(m, x, y));
  assert.ok(lado, 'se puede parar junto al árbol');
  const [dir, ax, ay] = lado;
  s.juego.teletransportar(j, '0.19', ax, ay, dir);
  await c.hasta('viaje');
  c.enviar({ t: 'hablar', i });
  assert.match((await c.hasta('dialogo')).textos.at(-1), /necesitas un POKéMON que sepa CORTE y 1 medalla/);
  j.equipo = fuerte(['Cut']);
  ponerMedallas(j, 1);
  c.enviar({ t: 'hablar', i });
  const npc = await c.hasta('npc', 4000, (x) => x.i === i);
  assert.equal(npc.quitado, true);
  assert.match((await c.hasta('dialogo')).textos[0], /usó CORTE y cortó el árbol/);
  c.enviar({ t: 'paso', x: arbol.x, y: arbol.y, dir });
  await new Promise((ok) => setTimeout(ok, 100));
  assert.deepEqual([j.x, j.y], [arbol.x, arbol.y], 'ya se pasa por donde estaba');
  // ---- SURF en Algaria
  const a = s.juego.mapas.get('0.6');
  let orilla = null;
  for (let y = 0; y < a.alto && !orilla; y++) for (let x = 0; x < a.ancho && !orilla; x++) {
    if ((celda(a, x, y) ?? 16) !== 3 || warpEn(a, x, y, 3) >= 0 || s.juego.npcs.en(a, x, y)) continue;
    for (const d of [1, 2, 3, 4]) {
      const [dx, dy] = DIRECCIONES[d];
      if (esAgua(a, x + dx, y + dy) && !s.juego.npcs.en(a, x + dx, y + dy)) { orilla = { x, y, d, wx: x + dx, wy: y + dy }; break; }
    }
  }
  assert.ok(orilla, 'hay orilla en Algaria');
  s.juego.teletransportar(j, '0.6', orilla.x, orilla.y, orilla.d);
  await c.hasta('viaje');
  c.enviar({ t: 'agua' });
  assert.match((await c.hasta('aviso')).texto, /SURF necesitas un POKéMON que sepa SURF y 5 medallas \(tienes 1\)/);
  c.enviar({ t: 'paso', x: orilla.wx, y: orilla.wy, dir: orilla.d });
  await c.hasta('corrige');
  assert.equal(j.surf, false);
  j.equipo = fuerte(['Cut', 'Surf']);
  ponerMedallas(j, 5);
  s.juego.mo.enviar(j);
  const mo = await c.hasta('mo');
  assert.deepEqual(mo.puede, { corte: true, golpe: false, fuerza: false, surf: true, cascada: false, vuelo: false, buceo: false, bici: true });
  c.enviar({ t: 'agua' }); // si su página no se enteró y todavía empuja contra el agua, se le dice otra vez
  assert.deepEqual((await c.hasta('mo')).puede, mo.puede);
  c.enviar({ t: 'paso', x: orilla.wx, y: orilla.wy, dir: orilla.d });
  await new Promise((ok) => setTimeout(ok, 100));
  assert.deepEqual([j.x, j.y, j.surf, j.elev], [orilla.wx, orilla.wy, true, 1]);
  c.enviar({ t: 'paso', x: orilla.x, y: orilla.y, dir: OPUESTA[orilla.d] });
  await new Promise((ok) => setTimeout(ok, 100));
  assert.deepEqual([j.x, j.y, j.surf, j.elev], [orilla.x, orilla.y, false, 3], 'de vuelta a tierra');
});
