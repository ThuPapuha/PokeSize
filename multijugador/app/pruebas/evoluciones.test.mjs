// Las evoluciones por nivel se preguntan (servidor/evoluciones.mjs) y su ventana (publico/evolucion.js): se aceptan, se
// cancelan y se vuelven a preguntar al subir otro nivel. Usan datos/combate (si no están, se saltan).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { validarEquipo, curvaDe } from '../servidor/combate/pokemon.mjs';
import { movsPorNivel } from '../servidor/historia.mjs';
import { Mochila } from '../servidor/mochila.mjs';
import { Evoluciones, evolucionPorNivel } from '../servidor/evoluciones.mjs';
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
