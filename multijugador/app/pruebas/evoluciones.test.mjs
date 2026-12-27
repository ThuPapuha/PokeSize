// Las evoluciones por nivel se preguntan (servidor/evoluciones.mjs) y su ventana (publico/evolucion.js): se aceptan, se
// cancelan y se vuelven a preguntar al subir otro nivel. Usan datos/combate (si no están, se saltan).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { validarEquipo, curvaDe, generoDe } from '../servidor/combate/pokemon.mjs';
import { movsPorNivel } from '../servidor/historia.mjs';
import { Mochila } from '../servidor/mochila.mjs';
import { Evoluciones, evolucionPorNivel, evolutivos, porIntercambio, porObjeto } from '../servidor/evoluciones.mjs';
import { expParaNivel } from '../publico/crecimiento.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'datos', 'combate');
const datos = fs.existsSync(path.join(DIR, 'especies.json')) ? cargarDatos(DIR) : null;
const sin = datos ? false : 'faltan los datos de combate (corre el extractor)';
const especie = (n) => datos.especies.findIndex((e) => e?.sel && e.n === n);
const obj = (en) => datos.idObj(en);
const pk = (nombre, nivel, extra = {}) => validarEquipo(datos, [{
  especie: especie(nombre), nivel, exp: expParaNivel(curvaDe(datos.especie(especie(nombre))), nivel), movimientos: movsPorNivel(datos, especie(nombre), nivel),
  habilidad: 0, objeto: 0, tera: 0, naturaleza: 3, ivs: [1, 2, 3, 4, 5, 6], evs: Array(6).fill(0), ...extra,
}]).equipo[0];

function armar(equipo, mochila = {}) {
  const juego = {
    enviar: (j, m) => j.recibidos.push(m), error: (j, codigo, texto) => j.recibidos.push({ t: 'error', codigo, texto }), log() {},
    enHistoria: () => true, historiaDe: () => ({ activa: () => true, guardarEquipo() {} }), social: { atrapar: (j, l) => j.dex.push(...l) },
  };
  juego.mochila = new Mochila(juego, datos);
  juego.evoluciones = new Evoluciones(juego, datos);
  const j = { cuenta: {}, equipo, caja: [], dinero: 0, recibidos: [], dex: [], mochila: new Map(Object.entries(mochila).map(([en, n]) => [obj(en), n])) };
  const ultimo = (t) => j.recibidos.filter((m) => m.t === t).at(-1);
  return { juego, j, ultimo, contesta: (si, clave = ultimo('evolucion').clave) => juego.evoluciones.mensaje(j, { t: 'evolucionar', clave, si }) };
}

test('al subir de nivel se pregunta: aceptar lo evoluciona, cancelar lo deja igual y se repite al siguiente nivel', { skip: sin }, () => {
  const { juego, j, ultimo, contesta } = armar([pk('Pikachu', 20), pk('Charmander', 15)], { 'Rare Candy': 5 });
  juego.mochila.usar(j, obj('Rare Candy'), 1);
  assert.equal(j.equipo[1].nivel, 16);
  assert.equal(j.equipo[1].especie, especie('Charmander'), 'todavía no');
  assert.deepEqual([ultimo('evolucion').de, ultimo('evolucion').a], [especie('Charmander'), especie('Charmeleon')]);
  contesta(false);
  assert.equal(j.equipo[1].especie, especie('Charmander'));
  contesta(true); // ya la canceló: esa pregunta no vale
  assert.equal(j.equipo[1].especie, especie('Charmander'));
  juego.mochila.usar(j, obj('Rare Candy'), 1);
  j.equipo.reverse(); // lo cambias de lugar antes de contestar
  j.pelea = {};
  contesta(true);
  assert.equal(ultimo('error').codigo, 'evolucion', 'en plena pelea no');
  j.pelea = null;
  contesta(true);
  assert.equal(j.equipo[0].especie, especie('Charmeleon'));
  assert.equal(j.equipo[0].nivel, 17);
  assert.deepEqual(j.equipo[0].ivs, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(j.dex, [especie('Charmeleon')]);
  assert.equal(ultimo('evoluciono').nuevo, 'Charmeleon');
});

test('la PIEDRA ETERNA la evita, y al nivel 100 un CARAMELO RARO vuelve a preguntar', { skip: sin }, () => {
  assert.equal(evolucionPorNivel(datos, pk('Charmander', 30, { objeto: obj('Everstone') })), 0);
  assert.equal(evolucionPorNivel(datos, pk('Charmander', 15)), 0);
  const { juego, j, ultimo, contesta } = armar([pk('Magikarp', 100), pk('Pikachu', 100)], { 'Rare Candy': 2 });
  juego.mochila.usar(j, obj('Rare Candy'), 1);
  assert.equal(ultimo('evolucion'), undefined, 'PIKACHU no evoluciona por nivel');
  juego.mochila.usar(j, obj('Rare Candy'), 0);
  assert.equal(j.mochila.get(obj('Rare Candy')), 2, 'no se gasta');
  contesta(true);
  assert.equal(j.equipo[0].especie, especie('Gyarados'));
});

// El mismo Pokémon con los rasgos (IVs y naturaleza) que cumplan algo: el sexo y las características salen de ahí
function conRasgos(s, vale) {
  for (let n = 0; n < 25; n++) for (let a = 0; a < 32; a++) for (const [b, c] of [[0, 31], [15, 15], [31, 0]]) {
    const x = { ...s, naturaleza: n, ivs: [a, b, c, 1, 2, 3] };
    if (vale(x)) return x;
  }
  return null;
}

test('toda evolución de la ROM se puede conseguir: por nivel, con un objeto o por intercambio', { skip: sin }, () => {
  const DE_PROTAGONISTA = new Set([45, 46]); // GRENINJA con Fuerte Afecto y FLOETTE eterna: según el personaje elegido en el original
  const imposibles = [];
  const llega = (sp, [metodo, x, destino]) => {
    const e = datos.especie(sp), base = { especie: sp, nivel: 100, movimientos: [], habilidad: 0, objeto: 0, naturaleza: 0, ivs: [1, 2, 3, 4, 5, 6], evs: Array(6).fill(0) };
    if (metodo === 14) return true; // SHEDINJA sale al evolucionar NINCADA (abajo)
    const otros = [{ especie: x }, { especie: especie('Umbreon') }];
    for (const s of [base, { ...base, objeto: x }, { ...base, movimientos: [x] }]) {
      for (const [clima, suerte] of [[null, 0], [null, 0.9], ['lluvia', 0], ['niebla', 0]]) {
        const va = conRasgos(s, (t) => evolucionPorNivel(datos, t, { equipo: [t, ...otros], clima, azar: () => suerte }) === destino);
        if (va) return true;
      }
      if (conRasgos(s, (t) => porObjeto(datos, t, x) === destino)) return true;
      if (porIntercambio(datos, s, { especie: x })?.a === destino) return true;
    }
    return !e.sel;
  };
  const destinos = new Map();
  datos.especies.forEach((e, sp) => (e?.ev ?? []).forEach((v) => { if (datos.especie(v[2])?.sel && !DE_PROTAGONISTA.has(v[0])) destinos.set(v[2], (destinos.get(v[2]) ?? false) || llega(sp, v)); }));
  for (const [d, ok] of destinos) if (!ok) imposibles.push(datos.nombreEspecie(d));
  assert.ok(destinos.size > 400);
  assert.deepEqual(imposibles, []);
});

test('lo que hace falta para evolucionar se consigue: los movimientos se enseñan y los objetos se venden o se regalan', { skip: sin }, () => {
  const ruta = path.join(DIR, '..', 'hallazgos.json');
  if (!fs.existsSync(ruta)) return;
  const juego = armar([]).juego, crudo = fs.readFileSync(ruta, 'utf8'), vende = new Set();
  for (const m of Object.values(JSON.parse(crudo).mapas)) for (const l of Object.values(m.vende ?? {})) l.forEach((v) => vende.add(Array.isArray(v) ? v[0] : v));
  const cine = path.join(DIR, '..', 'cinematicas.json'), escenas = fs.existsSync(cine) ? fs.readFileSync(cine, 'utf8') : null;
  for (const id of evolutivos(datos)) {
    if (/^Scroll of/.test(datos.enObj(id))) { assert.ok(!escenas || escenas.includes(`[${id},1]`), `${datos.nombreObj(id)}: lo da el REY DEL KÁRATE`); continue; }
    assert.ok(vende.has(id) && juego.mochila.sirve(id), `${datos.nombreObj(id)} se vende`);
  }
});

test('GOODRA evoluciona al nivel 45 donde llueve o hay niebla, y no con el cielo despejado', { skip: sin }, () => {
  const { juego, j, ultimo, contesta } = armar([pk('Sliggoo', 44)], { 'Rare Candy': 9 });
  juego.mapaDe = () => ({ id: 'x', clima: 2 });
  juego.mochila.usar(j, obj('Rare Candy'), 0);
  assert.equal(j.equipo[0].nivel, 45);
  assert.equal(ultimo('evolucion'), undefined, 'despejado');
  juego.mapaDe = () => ({ id: 'x', clima: 3 });
  juego.mochila.usar(j, obj('Rare Candy'), 0);
  assert.equal(ultimo('evolucion').a, especie('Goodra'));
  juego.mapaDe = () => ({ id: 'x', clima: 2 }); // contestas ya en otro lado: vale lo que se preguntó
  contesta(true);
  assert.equal(j.equipo[0].especie, especie('Goodra'));
  assert.equal(evolucionPorNivel(datos, pk('Sliggoo', 44), { clima: 'lluvia' }), 0, 'antes del 45 no');
  assert.equal(evolucionPorNivel(datos, pk('Sliggoo', 60), { clima: 'niebla' }), especie('Goodra'));
});

test('las que piden sexo, un movimiento, un compañero, un objeto o ciertas características', { skip: sin }, () => {
  const con = (n, nivel, vale) => conRasgos(pk(n, nivel), vale), sexo = (g) => (t) => generoDe(datos.especie(t.especie), t) === g;
  assert.equal(evolucionPorNivel(datos, con('Combee', 21, sexo('♀'))), especie('Vespiquen'));
  assert.equal(evolucionPorNivel(datos, con('Combee', 60, sexo('♂'))), 0);
  assert.equal(porObjeto(datos, con('Kirlia', 20, sexo('♂')), obj('Dawn Stone')), especie('Gallade'));
  assert.equal(porObjeto(datos, con('Kirlia', 20, sexo('♀')), obj('Dawn Stone')), 0);
  const pilo = pk('Piloswine', 40), poder = datos.movPorNombre.get('Ancient Power');
  assert.equal(evolucionPorNivel(datos, { ...pilo, movimientos: [poder] }), especie('Mamoswine'));
  assert.equal(evolucionPorNivel(datos, { ...pilo, movimientos: [1] }), 0);
  const pancham = pk('Pancham', 32);
  assert.equal(evolucionPorNivel(datos, pancham, { equipo: [pancham, pk('Umbreon', 5)] }), especie('Pangoro'));
  assert.equal(evolucionPorNivel(datos, pancham, { equipo: [pancham, pk('Pikachu', 5)] }), 0);
  // Weavile: con la GARRA AFILADA puesta (se gasta) o usándola desde la mochila
  const { juego, j, ultimo, contesta } = armar([pk('Sneasel', 20, { objeto: obj('Razor Claw') }), pk('Rhydon', 50)], { 'Rare Candy': 1, Protector: 1 });
  juego.mochila.usar(j, obj('Rare Candy'), 0);
  assert.equal(ultimo('evolucion').a, especie('Weavile'));
  contesta(true);
  assert.deepEqual([j.equipo[0].especie, j.equipo[0].objeto], [especie('Weavile'), 0]);
  juego.mochila.usar(j, obj('Protector'), 1);
  assert.equal(j.equipo[1].especie, especie('Rhyperior'));
  assert.equal(j.mochila.get(obj('Protector')) ?? 0, 0, 'se gasta');
  assert.ok(j.dex.includes(especie('Rhyperior')));
  // Karrablast y Shelmet, uno por el otro
  assert.equal(porIntercambio(datos, pk('Karrablast', 10), pk('Shelmet', 10)).a, especie('Escavalier'));
  assert.equal(porIntercambio(datos, pk('Karrablast', 10), pk('Pikachu', 10)), null);
});

test('NINCADA evoluciona a NINJASK y deja un SHEDINJA: en el equipo o, si está lleno, en la caja', { skip: sin }, () => {
  for (const lleno of [false, true]) {
    const { juego, j, ultimo, contesta } = armar([pk('Nincada', 19), ...(lleno ? Array.from({ length: 5 }, () => pk('Pikachu', 5)) : [])], { 'Rare Candy': 1 });
    juego.mochila.usar(j, obj('Rare Candy'), 0);
    assert.equal(ultimo('evolucion').a, especie('Ninjask'));
    contesta(true);
    assert.equal(j.equipo[0].especie, especie('Ninjask'));
    const muda = (lleno ? j.caja : j.equipo).at(-1);
    assert.deepEqual([muda.especie, muda.nivel, j.equipo.length], [especie('Shedinja'), 20, lleno ? 6 : 2]);
    assert.ok(j.dex.includes(especie('Shedinja')));
  }
});

test('KUBFU elige su pergamino, que no se gasta', { skip: sin }, () => {
  const { juego, j } = armar([pk('Kubfu', 40)], { 'Scroll of Waters': 1 });
  juego.mochila.usar(j, obj('Scroll of Waters'), 0);
  assert.equal(j.equipo[0].especie, 1203);
  assert.equal(j.mochila.get(obj('Scroll of Waters')), 1);
});

test('la ventana pregunta de una en una, y Z o X contestan', async () => {
  const nodo = () => ({
    hidden: true, hijos: [], className: '', style: {}, classList: { add() {}, remove() {} }, append(...x) { this.hijos.push(...x); }, replaceChildren(...x) { this.hijos = x; },
    querySelectorAll() { return []; }, setAttribute() {}, addEventListener() {}, focus() {}, getContext: () => ({ drawImage() {} }),
  });
  globalThis.document ??= { createElement: nodo };
  globalThis.Image ??= class { };
  const { PantallaEvolucion } = await import('../publico/evolucion.js');
  const enviados = [], p = new PantallaEvolucion({ raiz: nodo(), enviar: (m) => enviados.push(m), sonido: { efecto() {} } });
  p.recibir({ t: 'evolucion', clave: 1, de: 4, a: 5, nombre: 'Charmander', nuevo: 'Charmeleon' });
  p.recibir({ t: 'evolucion', clave: 2, de: 129, a: 130, nombre: 'Magikarp', nuevo: 'Gyarados' });
  p.recibir({ t: 'evolucion', clave: 'x', de: 4, a: 5 }); // rara: nada
  assert.equal(p.abierta, false);
  p.siguiente(); p.siguiente();
  assert.equal(p.actual.clave, 1);
  assert.equal(p.tecla({ code: 'KeyW' }), true, 'mientras está abierta no se camina');
  p.tecla({ code: 'KeyX' });
  assert.deepEqual(enviados, [{ t: 'evolucionar', clave: 1, si: false }]);
  assert.equal(p.actual.fase, 'fin');
  p.tecla({ code: 'KeyZ' });
  assert.equal(p.abierta, false);
  p.siguiente();
  p.tecla({ code: 'KeyZ' });
  assert.deepEqual(enviados[1], { t: 'evolucionar', clave: 2, si: true });
  p.recibir({ t: 'evoluciono', clave: 2, de: 129, a: 130, nombre: 'Magikarp', nuevo: 'Gyarados' });
  assert.equal(p.actual.fase, 'cambia');
  p.vaciar();
  assert.equal(p.tecla({ code: 'KeyZ' }), false);
});
