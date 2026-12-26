// Pruebas de los proyectos propios (entrenadores de ruta y líderes que pones tú sobre Kanto, Johto o Hoenn):
// la revisión del archivo (servidor/proyectos.mjs), el servidor del juego con --proyecto (te ven, te retan, los líderes
// piden y dan medallas, se guarda en tu cuenta) y el servidor del editor (herramientas/editor/servidor.mjs).
// Usan los datos sacados de tu ROM (datos/, la Ruta 101 de Hoenn); si no están, se saltan.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { validarEquipo, curvaDe } from '../servidor/combate/pokemon.mjs';
import { Cuentas } from '../servidor/cuentas.mjs';
import { crearServidor, PROTOCOLO } from '../servidor/servidor.mjs';
import { movsPorNivel } from '../servidor/historia.mjs';
import { limpiarProyecto, aplicarProyecto, cargarProyecto, casillaLibre } from '../servidor/proyectos.mjs';
import { crearEditor } from '../herramientas/editor/servidor.mjs';
import { DIRECCIONES, celda, prepararMapa, puedePisar } from '../publico/reglas.js';
import { expParaNivel } from '../publico/crecimiento.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DATOS = path.join(AQUI, '..', 'datos');
const datos = cargarDatos(path.join(DATOS, 'combate'));
let indice = null;
try { indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')); } catch { /* sin datos */ }
const RUTA = '0.16'; // Ruta 101 de Hoenn
const sin = datos && indice?.regiones?.hoenn && indice.mapas?.[RUTA] ? false : 'faltan datos/ con los mapas de Hoenn (corre el extractor con tu ROM)';
const leerMapa = (id) => JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8'));
const sprites = indice?.npcs ?? [];
const especie = (n) => datos.especies.findIndex((e) => e?.sel && e.n === n);

// Casillas de la Ruta 101 para la prueba: un entrenador que mira abajo y ve 2 o más casillas, la casilla de al lado
// de su vista (desde donde se entra de un paso) y dos líderes con una casilla libre enfrente (abajo)
function casillas(m) {
  const libres = new Set();
  const usar = (x, y) => libres.add(`${x},${y}`);
  const usada = (x, y) => libres.has(`${x},${y}`) || m.npcs.some((n) => n && Math.abs(n.x - x) + Math.abs(n.y - y) <= 2);
  const ok = (x, y, e) => casillaLibre(m, x, y) && (celda(m, x, y) & 15) === e && !usada(x, y);
  let ruta = null;
  for (let y = 1; y < m.alto - 4 && !ruta; y++) for (let x = 1; x < m.ancho - 1 && !ruta; x++) {
    const e = celda(m, x, y) & 15;
    if (!ok(x, y, e) || !ok(x, y + 1, e) || !ok(x, y + 2, e) || !ok(x, y + 3, e)) continue;
    for (const px of [x - 1, x + 1]) if (!ruta && ok(px, y + 2, e)) ruta = { x, y, px, py: y + 2, tx: x, ty: y + 2, paso: px < x ? 4 : 3 };
  }
  if (!ruta) return null;
  for (let k = 0; k <= 4; k++) usar(ruta.x, ruta.y + k);
  usar(ruta.px, ruta.py);
  const lideres = []; // dos líderes y un lugar más (para uno que todavía no tiene equipo)
  for (let y = 1; y < m.alto - 1 && lideres.length < 3; y++) for (let x = 1; x < m.ancho - 1 && lideres.length < 3; x++) {
    const e = celda(m, x, y) & 15;
    if (Math.abs(x - ruta.x) <= 2 || !ok(x, y, e) || !ok(x, y + 1, e)) continue;
    lideres.push({ x, y });
    usar(x, y); usar(x, y + 1);
  }
  let pared = null;
  for (let y = 0; y < m.alto && !pared; y++) for (let x = 0; x < m.ancho && !pared; x++) if (!puedePisar(m, x, y, 0)) pared = { x, y };
  return lideres.length === 3 && pared ? { ruta, lideres: lideres.slice(0, 2), extra: lideres[2], pared } : null;
}

function proyectoDePrueba(m, c) {
  const zig = especie('Zigzagoon'), wur = especie('Wurmple');
  return {
    nombre: 'hoenn', region: 'hoenn',
    ocultos: { [RUTA]: [0, 99] },
    entrenadores: [
      { clave: 'ent-1', tipo: 'ruta', mapa: RUTA, x: c.ruta.x, y: c.ruta.y, s: 1, dir: 1, vista: 4, nombre: 'JOVEN Beto',
        reto: ['¡Te vi!', 'Segunda página.'], vencido: ['Uf.'], equipo: [{ especie: zig, nivel: 3, movs: [datos.idMov('Tackle'), datos.idMov('Hydro Pump')] }] },
      { clave: 'lider-1', tipo: 'lider', mapa: RUTA, x: c.lideres[0].x, y: c.lideres[0].y, s: 2, dir: 1, nombre: 'LÍDER Uno',
        medalla: 'MEDALLA PIEDRA', equipo: [{ especie: zig, nivel: 5 }] },
      { clave: 'lider-2', tipo: 'lider', mapa: RUTA, x: c.lideres[1].x, y: c.lideres[1].y, s: 2, dir: 1, nombre: 'LÍDER Dos',
        medalla: 'MEDALLA NUDILLO', requiere: 1, equipo: [{ especie: wur, nivel: 6 }] },
      // los que no cuadran
      { clave: 'pared', tipo: 'ruta', mapa: RUTA, x: c.pared.x, y: c.pared.y, s: 1, equipo: [{ especie: zig, nivel: 3 }] },
      { clave: 'sin-equipo', tipo: 'ruta', mapa: RUTA, x: c.extra.x, y: c.extra.y, s: 1, equipo: [{ especie: 99999, nivel: 3 }] },
      { clave: 'ent-1', tipo: 'ruta', mapa: RUTA, x: 1, y: 1, s: 1, equipo: [{ especie: zig, nivel: 3 }] },
      { clave: 'otro', tipo: 'ruta', mapa: '100.0', x: 1, y: 1, s: 1, equipo: [{ especie: zig, nivel: 3 }] },
    ],
  };
}

// ------------------------------------------------------------ la revisión del archivo

test('un proyecto se revisa: lo que no cuadra se quita con un aviso y lo demás queda listo para el juego', { skip: sin }, () => {
  const crudo = leerMapa(RUTA);
  const m = prepararMapa(structuredClone(crudo));
  const c = casillas(m);
  assert.ok(c, 'hay lugar en la Ruta 101 para la prueba');
  const mapa = (id) => (id === RUTA ? m : null);
  const p = proyectoDePrueba(m, c);
  const r = limpiarProyecto(p, { mapa, datos, sprites });
  assert.deepEqual(r.proyecto.entrenadores.map((e) => e.clave), ['ent-1', 'lider-1', 'lider-2']);
  const texto = r.avisos.join('\n');
  assert.match(texto, /ahí no se puede parar/);
  assert.match(texto, /no existe; se quitó/);
  assert.match(texto, /no tiene equipo/);
  assert.match(texto, /repetida/);
  assert.match(texto, /100\.0 no existe/);
  assert.match(texto, /no aprende/, 'Zigzagoon no aprende Hidrobomba');
  const [ent, l1, l2] = r.proyecto.entrenadores;
  assert.deepEqual(ent.equipo[0].movs, [datos.idMov('Tackle')]);
  assert.equal(ent.vista, 4);
  assert.deepEqual(ent.reto, ['¡Te vi!', 'Segunda página.']);
  assert.deepEqual([l1.vista, l1.estilo, l1.requiere, l1.medalla], [0, 'gimnasio', 0, 'MEDALLA PIEDRA'], 'los líderes solo pelean si les hablas');
  assert.equal(l2.requiere, 1);
  assert.deepEqual(r.proyecto.ocultos, { [RUTA]: [0] }, 'el 99 no existe');
  // en el editor se guarda también el que todavía no tiene equipo; el juego no lo pone
  const editor = limpiarProyecto(p, { mapa, datos, sprites, estricto: false });
  assert.ok(editor.proyecto.entrenadores.some((e) => e.clave === 'sin-equipo' && e.equipo.length === 0));
  // y aplicado a los mapas: los entrenadores al final, el NPC oculto como null (los demás no cambian de número)
  const porId = new Map([[RUTA, structuredClone(crudo)]]);
  const cambiados = aplicarProyecto(porId, editor.proyecto);
  assert.deepEqual([...cambiados], [RUTA]);
  const npcs = porId.get(RUTA).npcs;
  assert.equal(npcs[0], null);
  assert.equal(npcs.length, crudo.npcs.length + 3, 'el que no tiene equipo no sale');
  const n = npcs.find((x) => x?.ruta === 'ent-1');
  assert.deepEqual([n.x, n.y, n.textos[0], n.equipo.sets[0].especie, n.proyecto], [c.ruta.x, c.ruta.y, '¡Te vi!', especie('Zigzagoon'), true]);
  assert.ok(npcs.find((x) => x?.ruta === 'lider-2').lider);
});

// ------------------------------------------------------------ jugando (servidor de prueba con el proyecto)

let s, puerto, cuentas, caso, mapaRuta;
const pases = {};
before(async () => {
  if (sin) return;
  cuentas = new Cuentas({ scryptOpciones: { N: 1024, r: 8, p: 1 } });
  const limites = cuentas.limites.bind(cuentas);
  cuentas.limites = (ip) => { const l = limites(ip); l.intentos.tomar = () => true; return l; };
  const r0 = await cuentas.crear('Ana', 'secreto1', { base: 'chica', colores: {} }, '10.0.3.1');
  pases.Ana = r0.token;
  const crudo = leerMapa(RUTA);
  caso = casillas(prepararMapa(structuredClone(crudo)));
  const r = cargarProyecto(proyectoDePrueba(null, caso), { mapas: [crudo], datos, sprites });
  s = crearServidor({
    puerto: 0, host: '127.0.0.1', mapa: crudo, mapas: [crudo], max: 8, personajes: ['chica'], cuentas, combate: datos,
    log: () => {}, opcionesPelea: { encuentro: 0 }, proyecto: { id: 'hoenn', nombre: 'hoenn', mapasJson: r.mapasJson, resumen: r.proyecto },
  });
  puerto = await s.escuchar();
  mapaRuta = s.juego.mapas.get(RUTA);
  for (const o of s.juego.npcs.de(mapaRuta)) if (o) o.pausa = performance.now() + 600000; // nadie se mueve solo
});
after(() => s?.cerrar());
const abiertos = new Set();
afterEach(async () => {
  for (const c of [...abiertos]) { c.ws.close(); await c.cerrado; }
  await new Promise((ok) => setTimeout(ok, 30));
});
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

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
    async hasta(tipo, ms = 4000, cumple = () => true) {
      const fin = Date.now() + ms;
      for (;;) {
        if (Date.now() > fin) throw new Error(`no llegó ningún "${tipo}"`);
        const m = await this.recibir(Math.max(1, fin - Date.now()));
        if (m.t === tipo && cumple(m)) return m;
      }
    },
  };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  c.enviar(invitado ? { t: 'hola', v: PROTOCOLO, nombre, personaje: 'chica' } : { t: 'hola', v: PROTOCOLO, modo: 'pase', pase: pases[nombre] });
  c.yo = await c.hasta('bienvenida');
  const j = s.juego.jugadores.get(c.yo.id);
  for (const k of ['acciones', 'viajes', 'pasos', 'charla']) if (j[k]) j[k].tomar = () => true;
  // un equipo que gana sin dudas
  const sp = especie('Rayquaza');
  const r = validarEquipo(datos, [{
    especie: sp, nivel: 100, exp: expParaNivel(curvaDe(datos.especie(sp)), 100), movimientos: movsPorNivel(datos, sp, 100),
    habilidad: 0, objeto: 0, tera: datos.especie(sp).t[0], naturaleza: 0, ivs: Array(6).fill(31), evs: [0, 0, 0, 0, 0, 0],
  }]);
  assert.equal(r.error, undefined);
  j.equipo = r.equipo;
  return { c, j };
}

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

const indiceDe = (clave) => mapaRuta.npcs.findIndex((n) => n?.ruta === clave);

// Pararse frente a un líder (abajo de él, mirándolo) y hablarle
async function hablarConLider(c, j, k) {
  const l = caso.lideres[k];
  s.juego.teletransportar(j, RUTA, l.x, l.y + 1, 2);
  await c.hasta('viaje');
  c.enviar({ t: 'hablar', i: indiceDe(`lider-${k + 1}`) });
  return c.hasta('dialogo');
}

test('el servidor manda el mapa ya con tus entrenadores, y sin los NPCs que ocultaste', { skip: sin }, async () => {
  const r = await fetch(`http://127.0.0.1:${puerto}/datos/mapas/${RUTA}.json`);
  assert.equal(r.status, 200);
  const m = await r.json();
  assert.equal(m.npcs[0], null);
  assert.ok(m.npcs.some((n) => n?.ruta === 'ent-1' && n.nombre === 'JOVEN Beto'));
  const etiqueta = r.headers.get('etag');
  assert.equal((await fetch(`http://127.0.0.1:${puerto}/datos/mapas/${RUTA}.json`, { headers: { 'If-None-Match': etiqueta } })).status, 304);
  const info = await (await fetch(`http://127.0.0.1:${puerto}/info`)).json();
  assert.equal(info.proyecto, 'hoenn');
  assert.equal(info.historia, false);
});

test('un entrenador de tu proyecto te ve, camina hacia ti, te reta y, ganado, queda en tu cuenta', { skip: sin }, async () => {
  const { c, j } = await entrar('Ana');
  const { ruta } = caso;
  s.juego.teletransportar(j, RUTA, ruta.px, ruta.py, ruta.paso);
  await c.hasta('viaje');
  c.enviar({ t: 'paso', x: ruta.tx, y: ruta.ty, dir: ruta.paso });
  const v = await c.hasta('te_vio');
  assert.deepEqual([v.i, v.pasos, v.dir], [indiceDe('ent-1'), 1, 1]);
  const d = await c.hasta('dialogo');
  assert.deepEqual(d.textos, ['JOVEN Beto: ¡Te vi!', 'Segunda página.']);
  assert.ok(d.seguir);
  c.enviar({ t: 'historia_seguir' });
  const { fin } = await pelear(c);
  assert.equal(fin.ganador, 0);
  assert.deepEqual((await c.hasta('dialogo')).textos, ['JOVEN Beto: Uf.']);
  assert.ok(j.proyecto.vencidos.has('ent-1'));
  assert.deepEqual(cuentas.cuenta('Ana').proyectos.hoenn.vencidos, ['ent-1'], 'queda en tu cuenta');
  // ya no te ve
  s.juego.teletransportar(j, RUTA, ruta.px, ruta.py, ruta.paso);
  await c.hasta('viaje');
  c.cola.length = 0;
  c.enviar({ t: 'paso', x: ruta.tx, y: ruta.ty, dir: ruta.paso });
  await esperar(150);
  assert.deepEqual([j.x, j.y], [ruta.tx, ruta.ty]);
  assert.ok(!c.cola.some((x) => x.t === 'te_vio'));
});

test('los líderes no te ven: pelean si les hablas, piden medallas y dan la suya', { skip: sin }, async () => {
  const { c, j } = await entrar('Ana');
  // el segundo pide una medalla
  const no = await hablarConLider(c, j, 1);
  assert.match(no.textos[0], /^LÍDER Dos: Vuelve cuando tengas 1 medalla/);
  assert.ok(!no.seguir);
  // el primero, sí
  const d = await hablarConLider(c, j, 0);
  assert.ok(d.seguir);
  assert.equal(d.textos[0], 'LÍDER Uno: ¡A pelear!');
  c.enviar({ t: 'historia_seguir' });
  const { ini, fin } = await pelear(c);
  assert.equal(fin.ganador, 0);
  assert.equal(ini.estilo ?? 'gimnasio', 'gimnasio');
  const dm = await c.hasta('dialogo');
  assert.deepEqual(dm.textos, ['LÍDER Uno: ¡Qué fuerte eres!', '¡Ana recibió la MEDALLA PIEDRA! (Llevas 1 medalla.)']);
  assert.deepEqual(cuentas.cuenta('Ana').proyectos.hoenn.medallas, ['MEDALLA PIEDRA']);
  // ya vencido: lo dice y te recuerda la medalla
  const ya = await hablarConLider(c, j, 0);
  assert.deepEqual(ya.textos, ['LÍDER Uno: ¡Qué fuerte eres!', 'Ya tienes la MEDALLA PIEDRA.']);
  // /medallas en el chat (solo te llega a ti)
  c.enviar({ t: 'chat', texto: '/medallas' });
  assert.equal((await c.hasta('aviso')).texto, 'Tus medallas (1): MEDALLA PIEDRA.');
  // con la medalla, el segundo ya pelea
  const si = await hablarConLider(c, j, 1);
  assert.ok(si.seguir);
  // al volver a entrar, tu cuenta trae lo que llevabas
  c.ws.close();
  await c.cerrado;
  const otra = await entrar('Ana');
  assert.ok(s.juego.entrenadores.progreso(otra.j).medallas.has('MEDALLA PIEDRA'));
  assert.ok(s.juego.entrenadores.progreso(otra.j).vencidos.has('lider-1'));
});

test('de invitado también te retan (lo que ganas dura mientras estás conectado)', { skip: sin }, async () => {
  const { c, j } = await entrar('Gus', { invitado: true });
  const d = await hablarConLider(c, j, 0);
  assert.ok(d.seguir, 'el invitado no lo ha vencido');
  c.enviar({ t: 'historia_seguir' });
  const { fin } = await pelear(c);
  assert.equal(fin.ganador, 0);
  assert.match((await c.hasta('dialogo')).textos.at(-1), /recibió la MEDALLA PIEDRA/);
  assert.ok(j.proyecto.medallas.has('MEDALLA PIEDRA'));
});

// ------------------------------------------------------------ el editor

test('el editor: solo desde esta PC, guarda revisado en proyectos/ y no sirve los mapas de Mayab', { skip: sin }, async () => {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'quetzal-proyectos-'));
  const ed = crearEditor({ proyectos: carpeta, log: () => {} });
  const p = await ed.escuchar(0, '127.0.0.1');
  const url = (r) => `http://127.0.0.1:${p}${r}`;
  try {
    const info = await (await fetch(url('/api/info'))).json();
    assert.ok(info.mapas.some(([id, , region]) => id === RUTA && region === 'hoenn'));
    assert.ok(!info.mapas.some(([id]) => id.startsWith('100.') || id.startsWith('90.')), 'Mayab tiene su propio sistema');
    assert.ok(info.especies.length > 1000 && info.movs.length > 800 && info.sprites.length > 50);
    assert.equal((await fetch(url(`/datos/mapas/${RUTA}.json`))).status, 200);
    assert.equal((await fetch(url(`/datos/mapas/${RUTA}-abajo.png`))).status, 200);
    assert.equal((await fetch(url('/datos/mapas/100.0.json'))).status, 404);
    assert.equal((await fetch(url('/datos/indice.json'))).status, 404);
    const html = await fetch(url('/'));
    assert.match(html.headers.get('content-security-policy'), /default-src 'self'/);
    assert.ok((await fetch(url(`/api/aprende/${especie('Zigzagoon')}`)).then((r) => r.json())).includes(datos.idMov('Tackle')));
    // guardar: solo con la cabecera del editor
    const cuerpo = JSON.stringify(proyectoDePrueba(null, casillas(prepararMapa(leerMapa(RUTA)))));
    assert.equal((await fetch(url('/api/proyectos/hoenn'), { method: 'PUT', body: cuerpo, headers: { 'Content-Type': 'application/json' } })).status, 403);
    assert.equal((await fetch(url('/api/proyectos/hoenn'), { method: 'PUT', body: cuerpo, headers: { 'Content-Type': 'application/json', 'X-Editor': '1', Origin: 'http://malo.example' } })).status, 403);
    const r = await fetch(url('/api/proyectos/hoenn'), { method: 'PUT', body: cuerpo, headers: { 'Content-Type': 'application/json', 'X-Editor': '1' } });
    assert.equal(r.status, 200);
    const g = await r.json();
    assert.ok(g.avisos.length >= 4);
    assert.ok(g.proyecto.entrenadores.some((e) => e.clave === 'sin-equipo'), 'el editor guarda al que aún no tiene equipo');
    const enDisco = JSON.parse(fs.readFileSync(path.join(carpeta, 'hoenn.json'), 'utf8'));
    assert.deepEqual(enDisco, g.proyecto);
    assert.deepEqual(await (await fetch(url('/api/proyectos'))).json(), [{ nombre: 'hoenn', region: 'hoenn', entrenadores: 2, lideres: 2 }]);
    assert.deepEqual(await (await fetch(url('/api/proyectos/hoenn'))).json(), g.proyecto);
    assert.equal((await fetch(url('/api/proyectos/..%2Fcuentas'))).status, 404);
    // desde otro nombre de host (una página de internet que apunta a tu PC), nada
    const otro = await new Promise((ok) => {
      import('node:http').then(({ request }) => {
        const q = request({ host: '127.0.0.1', port: p, path: '/api/info', headers: { Host: 'malo.example' } }, (res) => { res.resume(); ok(res.statusCode); });
        q.end();
      });
    });
    assert.equal(otro, 403);
  } finally {
    await ed.cerrar();
    fs.rmSync(carpeta, { recursive: true, force: true });
  }
});

test('las direcciones de la prueba son las del juego', () => {
  assert.deepEqual(DIRECCIONES[1], [0, 1]);
  assert.equal(typeof puedePisar, 'function');
});
