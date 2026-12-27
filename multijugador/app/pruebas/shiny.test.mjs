// Pruebas de los shiny (servidor/shiny.mjs), el Amuleto Iris (se usa: shiny ×3 por 30 minutos) y el panel de admin (servidor/admin.mjs): la
// probabilidad, que el shiny se guarde y no se pueda inventar desde el navegador, la tienda, las estrellas del brillo
// y que solo un admin pueda usar el panel. Las de la mochila y la historia usan datos/combate (si no están, se saltan).
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { validarEquipo, curvaDe } from '../servidor/combate/pokemon.mjs';
import { Historia, movsPorNivel } from '../servidor/historia.mjs';
import { Mochila, TIENDA_ESPECIAL } from '../servidor/mochila.mjs';
import { Peleas } from '../servidor/peleas.mjs';
import { Admin } from '../servidor/admin.mjs';
import { TASA_SHINY, TASA_MAX, AMULETO, DURACION_AMULETO, MAX_AMULETO, probShiny, amuletoActivo, restanteAmuleto, activarAmuleto, minutos, unoDe } from '../servidor/shiny.mjs';
import { Cuentas } from '../servidor/cuentas.mjs';
import { crearServidor, Juego, PROTOCOLO } from '../servidor/servidor.mjs';
import { expParaNivel } from '../publico/crecimiento.js';
import { estrellasBrillo } from '../publico/combate.js';
import { idDeTexto, limpiarAdmin } from '../publico/admin.js';
import { PantallaMochila, minutos as minutosNavegador } from '../publico/mochila.js';
import { paletaIconoShiny } from '../herramientas/pokemon.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(AQUI, '..', 'datos', 'combate');
const datos = fs.existsSync(path.join(DIR, 'especies.json')) ? cargarDatos(DIR) : null;
const sin = datos ? false : 'faltan los datos de combate (corre el extractor)';
const especie = (n) => datos.especies.findIndex((e) => e?.sel && e.n === n);
const obj = (en) => datos.idObj(en);

function pk(nombre, nivel, extra = {}) {
  const sp = especie(nombre);
  return validarEquipo(datos, [{
    especie: sp, nivel, exp: expParaNivel(curvaDe(datos.especie(sp)), nivel), movimientos: movsPorNivel(datos, sp, nivel),
    habilidad: 0, objeto: 0, tera: 0, naturaleza: 0, ivs: Array(6).fill(10), evs: Array(6).fill(0), ...extra,
  }]).equipo[0];
}

// Un juego de mentira con la mochila, la historia y el panel de admin de verdad
function armar({ admins = ['Jefa'], archivo = null, tasaShiny } = {}) {
  const juego = {
    jugadores: new Map(), logs: [],
    enviar: (j, m) => j.recibidos.push(m),
    error: (j, codigo, texto) => j.recibidos.push({ t: 'error', codigo, texto }),
    difundir: (m) => { for (const j of juego.jugadores.values()) j.recibidos.push(m); },
    log: (t) => juego.logs.push(t),
    mapaDe: (j) => ({ nombre: `Mapa ${j.mapa}` }),
    teletransportar: (j, mapa, x, y) => { if (j.pelea) return false; Object.assign(j, { mapa, x, y }); return true; },
    rechazar: (j, codigo, texto) => { j.recibidos.push({ t: 'error', codigo, texto, fatal: true }); j.fuera = true; },
    salir: (j) => juego.jugadores.delete(j.id),
  };
  const historia = new Historia(juego, { guion: { capitulos: [] } }, datos);
  juego.historiaDe = (j) => (j.cuenta ? historia : null);
  juego.enHistoria = (j) => historia.activa(j);
  juego.peleas = { datos };
  juego.mochila = new Mochila(juego, datos);
  juego.admin = new Admin(juego, { archivo, admins, ...(tasaShiny ? { tasaShiny } : {}) });
  juego.probShiny = (j) => probShiny(juego.admin.tasaShiny, amuletoActivo(j));
  let id = 1;
  juego.entra = (nombre, { cuenta = true, equipo = [pk('Zigzagoon', 5)], caja = [], mochila = {}, dinero = 3000, medallas = 0 } = {}) => {
    const j = {
      id: id++, nombre, equipo, caja, dinero, recibidos: [], mapa: '1.1', x: 3, y: 4, dir: 1,
      ...(cuenta ? { cuenta: { nombre }, historia: { medallas: Array.from({ length: medallas }, (_, k) => k + 1) } } : {}),
      mochila: new Map(Object.entries(mochila).map(([en, n]) => [obj(en), n])),
    };
    juego.jugadores.set(j.id, j);
    return j;
  };
  return { juego, historia };
}

const ultimo = (j, t) => j.recibidos.filter((m) => m.t === t).at(-1);

// ---------------------------------------------------------------- probabilidad

test('shiny: 1 de 4096 y el Amuleto Iris lo hace 3 veces más probable', () => {
  assert.equal(TASA_SHINY, 4096);
  assert.equal(probShiny(), 1 / 4096);
  assert.equal(probShiny(4096, true), 3 / 4096);
  assert.equal(unoDe(probShiny()), '1 de 4096');
  assert.equal(unoDe(probShiny(4096, true)), '1 de 1365');
  assert.equal(probShiny(1), 1, '1 de 1: todos');
  assert.equal(probShiny(1, true), 1, 'nunca más de 1');
  // lo que no vale vuelve a la normal
  for (const malo of [0, -5, 1.5, TASA_MAX + 1, '10', null]) assert.equal(probShiny(malo), 1 / 4096, String(malo));
});

test('Amuleto Iris: dura 30 minutos de reloj, usar otro suma 30 (hasta 4 horas)', () => {
  const t = 1_000_000_000;
  const j = { cuenta: {} };
  assert.equal(amuletoActivo(j, t), false, 'tenerlo no basta: hay que usarlo');
  assert.equal(activarAmuleto(j, t), t + DURACION_AMULETO);
  assert.equal(restanteAmuleto(j, t + 60000), DURACION_AMULETO - 60000);
  assert.equal(amuletoActivo(j, t + DURACION_AMULETO - 1), true);
  assert.equal(amuletoActivo(j, t + DURACION_AMULETO), false, 'a los 30 minutos se acaba');
  assert.equal(activarAmuleto(j, t + 10 * 60000), t + 2 * DURACION_AMULETO, 'el segundo se suma a lo que quedaba');
  while (activarAmuleto(j, t + 10 * 60000)); // hasta el tope
  const tope = restanteAmuleto(j, t + 10 * 60000);
  assert.ok(tope <= MAX_AMULETO && tope > MAX_AMULETO - DURACION_AMULETO, `cerca de 4 horas: ${tope}`);
  assert.equal(activarAmuleto(j, t + 10 * 60000), null, 'más de 4 horas no (y no se gasta)');
  // lo que no es un número (cuentas viejas, invitados) no cuenta
  for (const raro of [{}, { cuenta: { amuleto: 'mucho' } }, { cuenta: { amuleto: Infinity } }, null]) assert.equal(amuletoActivo(raro, t), false);
  assert.equal(minutos(DURACION_AMULETO), '30 min');
  assert.equal(minutos(90 * 60000), '1 h 30 min');
  assert.equal(minutos(1), '1 min');
  assert.equal(minutosNavegador(120 * 60000), '2 h');
});

// ---------------------------------------------------------------- el shiny se guarda y no se inventa

test('shiny: el equipo lo guarda (solo true) y la historia no deja inventarlo desde el navegador', { skip: sin }, () => {
  const brilla = pk('Zigzagoon', 5, { shiny: true });
  assert.equal(brilla.shiny, true);
  assert.equal(pk('Zigzagoon', 5, { shiny: 'si' }).shiny, undefined);
  assert.equal(pk('Zigzagoon', 5, { shiny: 1 }).shiny, undefined);
  const { juego, historia } = armar();
  const j = juego.entra('Ana', { equipo: [pk('Zigzagoon', 5), { ...pk('Wurmple', 4, { shiny: true }), ps: 3 }] });
  // el navegador dice que el Zigzagoon es shiny y no manda que el Wurmple lo es
  const nuevo = [{ ...j.equipo[1], shiny: undefined }, { ...j.equipo[0], shiny: true }].map((s) => { const x = { ...s }; delete x.ps; if (x.shiny === undefined) delete x.shiny; return x; });
  const r = historia.conSalud(j, nuevo);
  assert.equal(r[0].especie, especie('Wurmple'));
  assert.equal(r[0].shiny, true, 'el que era shiny lo sigue siendo');
  assert.equal(r[0].ps, 3, 'y conserva sus PS');
  assert.equal(r[1].shiny, undefined, 'el que no era no se vuelve shiny');
});

test('shiny: Peleas.tirarShiny usa la probabilidad del juego (y la del admin)', () => {
  const p = new Peleas({ probShiny: () => 1 }, null);
  const set = {};
  p.tirarShiny({}, set);
  assert.equal(set.shiny, true);
  const nunca = new Peleas({ probShiny: () => 0 }, null);
  const otro = {};
  nunca.tirarShiny({}, otro);
  assert.equal(otro.shiny, undefined);
  const sinFuncion = new Peleas({}, null);
  sinFuncion.tirarShiny({}, otro);
  assert.equal(otro.shiny, undefined);
});

test('shiny: el seguidor sale shiny si el Pokémon lo es', () => {
  const seguidor = (j) => Juego.prototype.seguidorDe.call({}, j);
  assert.deepEqual(seguidor({ sigue: 0, equipo: [{ especie: 25, shiny: true }] }), { especie: 25, shiny: true });
  assert.deepEqual(seguidor({ sigue: 0, equipo: [{ especie: 25 }] }), { especie: 25 });
  assert.equal(seguidor({ sigue: 0, equipo: [{ especie: 25, shiny: true, ps: 0 }] }), null, 'debilitado no sigue');
});

test('shiny: las estrellas del brillo siguen los tiempos de la ROM', () => {
  assert.deepEqual(estrellasBrillo(0), [], 'espera 60 cuadros');
  assert.deepEqual(estrellasBrillo(59), []);
  assert.deepEqual(estrellasBrillo(60), [{ x: 0, y: 24, t: 0 }], 'la primera, grande, arriba del círculo');
  // cada 4 cuadros sale otra, y cada una tiene su gemela que cruza en diagonal (invisible sus primeros 4 cuadros)
  assert.equal(estrellasBrillo(63).length, 1);
  const k64 = estrellasBrillo(64);
  assert.equal(k64.length, 3);
  assert.ok(k64.some((e) => e.t === 1 && e.x === 0 && e.y === 24), 'la segunda es mediana');
  assert.ok(k64.some((e) => e.t === 0 && e.x === -27 && e.y === 27), 'la diagonal de la primera');
  assert.ok(estrellasBrillo(65).some((e) => e.x === -22 && e.y === 22), '5 pixeles por cuadro');
  assert.ok(estrellasBrillo(76).some((e) => e.t === 2), 'la quinta es chica');
  assert.deepEqual(estrellasBrillo(200), [], 'y se acaba');
});

test('iconos shiny: cada color del icono toma el tono shiny del color de su sprite que más se le parece', () => {
  // un icono naranja con contorno gris y blanco; el sprite: naranja que en shiny es negro, y un azul que no cambia
  const icono = [[0, 0, 0], [66, 66, 66], [255, 255, 255], [240, 128, 48], [200, 80, 16], [140, 123, 255]];
  const normal = [[0, 0, 0], [232, 120, 40], [24, 24, 24], [41, 181, 231], ...Array(12).fill([24, 24, 24])];
  const shiny = [[0, 0, 0], [64, 64, 72], [24, 24, 24], [41, 181, 231], ...Array(12).fill([24, 24, 24])];
  const r = paletaIconoShiny(icono, normal, shiny);
  assert.deepEqual(r.slice(0, 3), icono.slice(0, 3), 'el transparente, el contorno y el blanco no cambian');
  for (const k of [3, 4]) assert.ok(Math.max(...r[k]) < 110, `el naranja ${k} se vuelve oscuro: ${r[k]}`);
  assert.ok(r[3][0] + r[3][1] + r[3][2] > r[4][0] + r[4][1] + r[4][2], 'y conserva su sombra (claro y oscuro)');
  assert.deepEqual(r[5], icono[5], 'el azul que no cambia en el sprite tampoco en el icono');
  // si el sprite no cambia nada, el icono tampoco
  assert.deepEqual(paletaIconoShiny(icono, normal, normal), icono);
});

test('mochila: los objetos que no son MT llevan su cantidad (el movimiento 0 se llama «-»)', () => {
  const movDe = (info, id) => PantallaMochila.prototype.movDe.call({ info, movs: [{ n: '-' }, { n: 'Destructor' }] }, id);
  assert.equal(movDe([null, { m: 0 }], 1), '', 'una Poké Ball no es MT');
  assert.equal(movDe([null, { m: 1 }], 1), 'Destructor');
  assert.equal(movDe([], 5), '');
});

// ---------------------------------------------------------------- tienda

test('Amuleto Iris: se vende desde la 3.ª medalla a 10000$, se compran varios y se gastan al usarlos', { skip: sin }, () => {
  assert.ok(obj(AMULETO) > 0, 'el Amuleto Iris existe en la ROM');
  assert.equal(datos.bolsillo(obj(AMULETO)), 11, 'está con los objetos clave');
  assert.deepEqual(TIENDA_ESPECIAL, [[3, 'Shiny Charm', 10000]]);
  const { juego } = armar();
  const am = obj(AMULETO);
  const con2 = juego.entra('Ana', { medallas: 2 });
  assert.ok(!juego.mochila.listaTienda(con2).some(([id]) => id === am), 'con 2 medallas no');
  const j = juego.entra('Beto', { medallas: 3, dinero: 70000 });
  assert.deepEqual(juego.mochila.listaTienda(j).find(([id]) => id === am), [am, 10000]);
  assert.ok(!juego.mochila.listaTienda(j, true).some(([id]) => id === am), 'el herbolario no lo vende');
  j.tienda = { mapa: j.mapa, ids: new Map([[am, 10000]]), hasta: Date.now() + 60000 };
  juego.mochila.comprar(j, am, 3);
  assert.equal(j.mochila.get(am), 3, 'se compran varios');
  assert.equal(j.dinero, 40000);
  assert.equal(juego.mochila.vendible(am), false, 'no se vende de vuelta');
  // tenerlo en la mochila no hace nada: hay que usarlo
  assert.equal(juego.probShiny(j), 1 / 4096);
  delete j.tienda;
  juego.mochila.mensaje(j, { t: 'mochila', accion: 'usar', obj: am });
  assert.equal(j.mochila.get(am), 2, 'se gastó uno');
  assert.match(ultimo(j, 'mochila').texto, /30 min.*3 veces más.*1 de 1365/);
  assert.ok(ultimo(j, 'mochila').amuleto > 29 * 60, 'el navegador sabe cuánto le queda (segundos)');
  assert.equal(juego.probShiny(j), 3 / 4096);
  assert.ok(Math.abs(j.cuenta.amuleto - (Date.now() + DURACION_AMULETO)) < 2000, 'se guarda en la cuenta');
  juego.mochila.mensaje(j, { t: 'mochila', accion: 'usar', obj: am });
  assert.equal(j.mochila.get(am), 1);
  assert.match(ultimo(j, 'mochila').texto, /1 h/);
  // no se tira (es de los clave) y no hace falta elegir POKéMON
  juego.mochila.mensaje(j, { t: 'mochila', accion: 'tirar', obj: am, n: 1 });
  assert.equal(j.mochila.get(am), 1);
  // al salir se guarda y deja de avisar; al acabarse avisa
  assert.ok(j.relojAmuleto, 'avisará cuando se acabe');
  juego.mochila.alSalir(j);
  j.cuenta.amuleto = Date.now() + 20;
  juego.mochila.programarAmuleto(j);
  return new Promise((ok) => setTimeout(ok, 120)).then(() => {
    assert.match(ultimo(j, 'aviso').texto, /Se acabó el efecto del Amuleto Iris/);
    assert.equal(ultimo(j, 'mochila').amuleto, 0);
    assert.equal(juego.probShiny(j), 1 / 4096);
  });
});

// ---------------------------------------------------------------- panel de admin

test('admin: solo cuentas de la lista (nunca invitados), sin importar mayúsculas', { skip: sin }, () => {
  const { juego } = armar({ admins: ['Jefa'] });
  const jefa = juego.entra('jefa');
  const ana = juego.entra('Ana');
  const invitada = juego.entra('Jefa', { cuenta: false });
  assert.equal(juego.admin.esAdmin(jefa), true);
  assert.equal(juego.admin.esAdmin(ana), false);
  assert.equal(juego.admin.esAdmin(invitada), false);
  for (const j of [ana, invitada]) {
    juego.admin.mensaje(j, { t: 'admin', accion: 'dinero', id: ana.id, n: 5000 });
    assert.equal(ultimo(j, 'error').codigo, 'admin');
    assert.equal(ultimo(j, 'admin'), undefined);
  }
  assert.equal(ana.dinero, 3000);
});

test('admin: ver, regalar objetos, dinero y Pokémon shiny', { skip: sin }, () => {
  const { juego } = armar();
  const jefa = juego.entra('Jefa');
  const ana = juego.entra('Ana', { equipo: [pk('Zigzagoon', 5)] });
  const invitado = juego.entra('Paco', { cuenta: false });
  const A = juego.admin;
  A.mensaje(jefa, { t: 'admin', accion: 'ver' });
  const v = ultimo(jefa, 'admin');
  assert.equal(v.jugadores.length, 3);
  assert.equal(v.tasaShiny, 4096);
  assert.equal(v.prob, '1 de 4096');
  assert.equal(v.probAmuleto, '1 de 1365');
  assert.deepEqual(v.jugadores.find((o) => o.id === ana.id).equipo, [[especie('Zigzagoon'), 5, 0]]);
  assert.equal(v.jugadores.find((o) => o.id === jefa.id).admin, true);
  // objetos: los clave solo una vez (menos el amuleto, que se gasta); los demás, los que digas
  A.mensaje(jefa, { t: 'admin', accion: 'objeto', id: ana.id, obj: obj(AMULETO), n: 7 });
  assert.equal(ana.mochila.get(obj(AMULETO)), 7);
  assert.equal(datos.bolsillo(obj('Mega Ring')), 11);
  A.mensaje(jefa, { t: 'admin', accion: 'objeto', id: ana.id, obj: obj('Mega Ring'), n: 3 });
  assert.equal(ana.mochila.get(obj('Mega Ring')), 1);
  A.mensaje(jefa, { t: 'admin', accion: 'objeto', id: ana.id, obj: obj('Mega Ring'), n: 1 });
  assert.match(ultimo(jefa, 'admin').texto, /ya tiene/);
  assert.equal(ultimo(jefa, 'admin').error, true);
  A.mensaje(jefa, { t: 'admin', accion: 'objeto', obj: obj('Rare Candy'), n: 10 });
  assert.equal(jefa.mochila.get(obj('Rare Candy')), 10, 'sin id: a ti');
  A.mensaje(jefa, { t: 'admin', accion: 'objeto', id: ana.id, obj: 999999, n: 1 });
  assert.match(ultimo(jefa, 'admin').texto, /no existe/);
  A.mensaje(jefa, { t: 'admin', accion: 'objeto', id: invitado.id, obj: obj('Potion'), n: 1 });
  assert.match(ultimo(jefa, 'admin').texto, /no tiene mochila/);
  // dinero: se suma y se quita sin bajar de 0
  A.mensaje(jefa, { t: 'admin', accion: 'dinero', id: ana.id, n: 2000 });
  assert.equal(ana.dinero, 5000);
  assert.equal(ana.cuenta.dinero, 5000, 'se guarda');
  A.mensaje(jefa, { t: 'admin', accion: 'dinero', id: ana.id, n: -99999 });
  assert.equal(ana.dinero, 0);
  A.mensaje(jefa, { t: 'admin', accion: 'dinero', id: ana.id, n: 1.5 });
  assert.equal(ultimo(jefa, 'admin').error, true);
  // Pokémon: shiny si se pide, al equipo y luego a la caja
  A.mensaje(jefa, { t: 'admin', accion: 'pokemon', id: ana.id, especie: especie('Pikachu'), nivel: 30, shiny: true });
  const nuevo = ana.equipo.at(-1);
  assert.equal(nuevo.especie, especie('Pikachu'));
  assert.equal(nuevo.nivel, 30);
  assert.equal(nuevo.shiny, true);
  assert.equal(ana.cuenta.equipo.at(-1).shiny, true, 'se guarda en la cuenta');
  assert.match(ultimo(ana, 'aviso').texto, /Pikachu shiny de nivel 30/);
  A.mensaje(jefa, { t: 'admin', accion: 'pokemon', id: ana.id, especie: especie('Pikachu'), nivel: 101 });
  assert.match(ultimo(jefa, 'admin').texto, /nivel/);
  A.mensaje(jefa, { t: 'admin', accion: 'pokemon', id: ana.id, especie: 99999, nivel: 5 });
  assert.match(ultimo(jefa, 'admin').texto, /no existe/);
  ana.pelea = {};
  A.mensaje(jefa, { t: 'admin', accion: 'pokemon', id: ana.id, especie: especie('Pikachu'), nivel: 5 });
  assert.match(ultimo(jefa, 'admin').texto, /ocupad/);
  delete ana.pelea;
  A.mensaje(jefa, { t: 'admin', accion: 'pokemon', id: invitado.id, especie: especie('Pikachu'), nivel: 5 });
  assert.match(ultimo(jefa, 'admin').texto, /no juega la historia/);
  A.mensaje(jefa, { t: 'admin', accion: 'pokemon', id: 424242, especie: especie('Pikachu'), nivel: 5 });
  assert.match(ultimo(jefa, 'admin').texto, /ya no está/);
  assert.ok(juego.logs.some((l) => /^\[admin\] Jefa: dio Pikachu shiny nv\. 30 a Ana$/.test(l)), 'queda anotado');
});

test('admin: ir, traer, curar, sacar y aviso para todos', { skip: sin }, () => {
  const { juego } = armar();
  const jefa = juego.entra('Jefa');
  const ana = juego.entra('Ana', { equipo: [{ ...pk('Zigzagoon', 5), ps: 1 }] });
  Object.assign(ana, { mapa: '2.3', x: 7, y: 8 });
  const A = juego.admin;
  A.mensaje(jefa, { t: 'admin', accion: 'ir', id: ana.id });
  assert.deepEqual([jefa.mapa, jefa.x, jefa.y], ['2.3', 7, 8]);
  Object.assign(jefa, { mapa: '5.5', x: 1, y: 2 });
  A.mensaje(jefa, { t: 'admin', accion: 'traer', id: ana.id });
  assert.deepEqual([ana.mapa, ana.x, ana.y], ['5.5', 1, 2]);
  assert.match(ultimo(ana, 'aviso').texto, /te llevó/);
  A.mensaje(jefa, { t: 'admin', accion: 'curar', id: ana.id });
  assert.equal(ana.equipo[0].ps, undefined, 'curado: sin PS guardados = llenos');
  A.mensaje(jefa, { t: 'admin', accion: 'anuncio', texto: '  Evento <b>shiny</b> a las 8  ' });
  assert.match(ultimo(ana, 'aviso').texto, /^ADMIN: Evento/);
  A.mensaje(jefa, { t: 'admin', accion: 'expulsar', id: jefa.id });
  assert.match(ultimo(jefa, 'admin').texto, /a ti mismo/);
  A.mensaje(jefa, { t: 'admin', accion: 'expulsar', id: ana.id });
  assert.equal(ana.fuera, true);
  assert.equal(juego.jugadores.has(ana.id), false);
  A.mensaje(jefa, { t: 'admin', accion: 'volar' });
  assert.match(ultimo(jefa, 'admin').texto, /No conozco/);
});

test('admin: la probabilidad de los shiny se guarda en el archivo y se vuelve a leer', { skip: sin }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quetzal-admin-'));
  try {
    const archivo = path.join(dir, 'admin.json');
    const { juego } = armar({ archivo, admins: [] });
    assert.deepEqual(JSON.parse(fs.readFileSync(archivo, 'utf8')), { admins: [], tasaShiny: 4096 }, 'lo crea vacío');
    const jefa = juego.entra('Jefa');
    assert.equal(juego.admin.esAdmin(jefa), false);
    // escribir tu nombre en el archivo basta (se vuelve a leer al cambiar)
    fs.writeFileSync(archivo, JSON.stringify({ admins: ['Jefa'], tasaShiny: 4096 }));
    const t = new Date(Date.now() + 5000);
    fs.utimesSync(archivo, t, t);
    assert.equal(juego.admin.esAdmin(jefa), true);
    juego.admin.mensaje(jefa, { t: 'admin', accion: 'shiny', tasa: 100 });
    assert.equal(juego.admin.tasaShiny, 100);
    assert.equal(juego.probShiny(jefa), 1 / 100);
    assert.match(ultimo(jefa, 'admin').texto, /1 de cada 100.*1 de 33/);
    assert.deepEqual(JSON.parse(fs.readFileSync(archivo, 'utf8')), { admins: ['Jefa'], tasaShiny: 100 });
    for (const mala of [0, 65537, 2.5, '50']) {
      juego.admin.mensaje(jefa, { t: 'admin', accion: 'shiny', tasa: mala });
      assert.equal(ultimo(jefa, 'admin').error, true, String(mala));
    }
    assert.equal(juego.admin.tasaShiny, 100);
    // otro servidor con el mismo archivo arranca con lo guardado
    assert.equal(armar({ archivo }).juego.admin.tasaShiny, 100);
    // un archivo roto no borra a los admins
    fs.writeFileSync(archivo, '{ roto');
    const t2 = new Date(Date.now() + 10000);
    fs.utimesSync(archivo, t2, t2);
    assert.equal(juego.admin.esAdmin(jefa), true);
    assert.ok(juego.logs.some((l) => /no pude leer/.test(l)));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- navegador

test('admin (navegador): elegir de la lista y limpiar lo que llega', () => {
  const nombres = ['', 'Pikachu', 'Raichu', 'Pikachu'];
  assert.equal(idDeTexto('Raichu (2)', nombres), 2);
  assert.equal(idDeTexto('pikachu', nombres), 1, 'el primero con ese nombre');
  assert.equal(idDeTexto('Pikachu (3)', nombres), 3);
  assert.equal(idDeTexto('Nada (9)', nombres), 0);
  assert.equal(idDeTexto('', nombres), 0);
  const m = limpiarAdmin({
    jugadores: [
      { id: 4, nombre: 'Ana', cuenta: true, equipo: [[25, 30, 1], [9999, 5, 0], 'x'], dinero: 50, x: 3, y: 'a' },
      { id: 'mal', nombre: 'Beto' }, { id: 5, nombre: '' },
    ],
    tasaShiny: 0, prob: 7,
  });
  assert.equal(m.jugadores.length, 1);
  assert.deepEqual(m.jugadores[0].equipo, [{ especie: 25, nivel: 30, shiny: true }]);
  assert.equal(m.jugadores[0].y, 0);
  assert.equal(m.tasaShiny, 4096);
  assert.equal(m.prob, '');
});

// ---------------------------------------------------------------- en el servidor de verdad (sin ROM)

function mapaDePrueba() {
  const ancho = 10, alto = 10, celdas = [];
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) celdas.push(x === 0 || y === 0 || x === 9 || y === 9 ? (1 << 4) | 3 : 3);
  return { id: '9.9', nombre: 'Pueblo Prueba', ancho, alto, margen: 8, celdas, puertas: [], inicio: [4, 4] };
}

let s, puerto;
before(async () => {
  const cuentas = new Cuentas({ scryptOpciones: { N: 1024, r: 8, p: 1 } });
  s = crearServidor({ puerto: 0, host: '127.0.0.1', mapa: mapaDePrueba(), max: 6, personajes: ['chico', 'chica'], cuentas, admin: { admins: ['Jefa'] }, log: () => {} });
  puerto = await s.escuchar();
});
after(() => s.cerrar());

const abiertos = new Set();
afterEach(async () => {
  for (const c of [...abiertos]) { c.ws.close(); await c.cerrado; }
  await new Promise((ok) => setTimeout(ok, 30));
});

async function saludar(hola) {
  const ws = new WebSocket(`ws://127.0.0.1:${puerto}/ws`);
  const cola = [], esperas = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const w = esperas.shift(); if (w) w(m); else cola.push(m); };
  const cerrado = new Promise((ok) => ws.addEventListener('close', ok));
  await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
  const c = {
    ws, cerrado,
    enviar: (m) => ws.send(JSON.stringify(m)),
    recibir: (ms = 3000) => (cola.length ? Promise.resolve(cola.shift()) : new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error('no llegó ningún mensaje')), ms);
      esperas.push((m) => { clearTimeout(t); ok(m); });
    })),
    async hasta(tipo, ms = 3000) { for (;;) { const m = await this.recibir(ms); if (m.t === tipo) return m; } },
  };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  c.enviar({ t: 'hola', v: PROTOCOLO, personaje: 'chica', ...hola });
  c.yo = await c.hasta('bienvenida');
  return c;
}

test('servidor: la bienvenida dice quién es admin y solo ese puede usar el panel', async () => {
  const jefa = await saludar({ modo: 'crear', nombre: 'Jefa', contrasena: 'secreto1' });
  assert.equal(jefa.yo.admin, true);
  const ana = await saludar({ modo: 'crear', nombre: 'Ana', contrasena: 'secreto1' });
  assert.equal(ana.yo.admin, undefined);
  jefa.enviar({ t: 'admin', accion: 'ver' });
  const v = await jefa.hasta('admin');
  assert.deepEqual(v.jugadores.map((o) => o.nombre).sort(), ['Ana', 'Jefa']);
  assert.equal(v.prob, '1 de 4096');
  ana.enviar({ t: 'admin', accion: 'ver' });
  const e = await ana.hasta('error');
  assert.equal(e.codigo, 'admin');
  jefa.enviar({ t: 'admin', accion: 'anuncio', texto: 'Hola a todos' });
  assert.equal((await ana.hasta('aviso')).texto, 'ADMIN: Hola a todos');
  assert.equal((await jefa.hasta('admin')).texto, 'Aviso enviado a todos.');
  jefa.enviar({ t: 'admin', accion: 'shiny', tasa: 10 });
  assert.equal((await jefa.hasta('admin')).tasaShiny, 10);
  assert.equal(s.juego.probShiny({ mochila: new Map() }), 1 / 10);
});
