// La GUARDERÍA (servidor/crianza.mjs): quién se lleva con quién, qué hereda la cría, los pasos de los huevos y que no se pierda
// ni se duplique ningún Pokémon. Usan datos/combate con los grupos huevo (si no están, se saltan).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { Azar, validarEquipo, curvaDe, generoDe } from '../servidor/combate/pokemon.mjs';
import { movsPorNivel, MAX_CAJA } from '../servidor/historia.mjs';
import { Crianza, MAX_HUEVOS, PASOS_INTENTO, PASOS_CICLO } from '../servidor/crianza.mjs';
import { expParaNivel } from '../publico/crecimiento.js';
import { comoVa } from '../publico/crianza.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'datos', 'combate');
const datos = fs.existsSync(path.join(DIR, 'especies.json')) ? cargarDatos(DIR) : null;
const sin = datos?.especie(1)?.hu ? false : 'faltan los grupos huevo (corre herramientas/extraer.mjs --solo-combate)';
const especie = (n) => datos.especies.findIndex((e) => e?.sel && e.n === n);
// genero: busca unos IV que den ese género
function pk(nombre, genero = '', extra = {}) {
  const sp = especie(nombre), e = datos.especie(sp);
  for (let k = 0; k < 400; k++) {
    const set = { especie: sp, nivel: 30, exp: expParaNivel(curvaDe(e), 30), movimientos: movsPorNivel(datos, sp, 30), habilidad: 0, objeto: 0, tera: e.t[0], naturaleza: 3, ivs: [k % 32, k >> 4, 7, 9, 11, 13], evs: Array(6).fill(0), ...extra };
    if (!genero || generoDe(e, set) === genero) { const r = validarEquipo(datos, [set]); assert.equal(r.error, undefined, `${nombre}: ${r.error}`); return r.equipo[0]; }
  }
  throw new Error(`${nombre} no puede ser ${genero}`);
}
const siempre = () => { const a = new Azar(); a.prob = () => true; return a; };

function armar(equipo, { caja = [], azar = siempre(), objetos = [], shiny = 0 } = {}) {
  const h = { activa: () => true, guardarEquipo(j) { j.cuenta.equipo = j.equipo; j.cuenta.caja = j.caja; } };
  const juego = { enviar: (j, m) => j.recibidos.push(m), error: (j, codigo, texto) => j.recibidos.push({ t: 'error', codigo, texto }), difundir() {}, historiaDe: () => h, probShiny: () => shiny, social: { atrapar: (j, l) => j.dex.push(...l) } };
  const c = new Crianza(juego, datos, { azar }), j = { nombre: 'Ana', cuenta: {}, equipo, caja, recibidos: [], dex: [], mochila: new Map(objetos.map((en) => [datos.idObj(en), 1])) };
  return { c, j, ultimo: (t) => j.recibidos.filter((m) => m.t === t).at(-1), pide: (m) => c.mensaje(j, { t: 'guarderia', ...m }), camina: (n) => { for (let k = 0; k < n; k++) c.alPisar(j); } };
}

test('quién se lleva con quién', { skip: sin }, () => {
  const { c } = armar([]), si = (a, b) => c.afinidad(a, b);
  assert.equal(si(pk('Pikachu', '♂'), pk('Pikachu', '♀')), 50);
  assert.equal(si(pk('Pikachu', '♂'), pk('Pikachu', '♂')), 0, 'dos machos');
  assert.equal(si(pk('Pikachu', '♂'), pk('Eevee', '♀')), 20, 'del mismo grupo (campo)');
  assert.equal(si(pk('Pikachu', '♂'), pk('Gyarados', '♀')), 0, 'de otro grupo');
  assert.equal(si(pk('Ditto'), pk('Pikachu', '♂')), 20);
  assert.equal(si(pk('Ditto'), pk('Magnemite')), 20, 'los que no tienen género, con DITTO');
  assert.equal(si(pk('Ditto'), pk('Ditto')), 0);
  for (const raro of ['Mewtwo', 'Rayquaza', 'Pichu', 'Togepi']) assert.equal(si(pk('Ditto'), pk(raro)), 0, `${raro} no cría`);
});

test('la cría: la primera de la línea de la madre, nivel 1, con lo que hereda', { skip: sin }, () => {
  const { c, j } = armar([]);
  const cria = (a, b) => c.cria(j, a, b);
  assert.equal(cria(pk('Charizard', '♀'), pk('Dragonite', '♂')).especie, especie('Charmander'));
  assert.equal(cria(pk('Dragonite', '♂'), pk('Charizard', '♀')).especie, especie('Charmander'));
  assert.equal(cria(pk('Ditto'), pk('Raichu', '♂')).especie, especie('Pichu'));
  const nidos = new Set(Array.from({ length: 60 }, () => armar([], { azar: new Azar() }).c.cria(j, pk('Nidoran♀'), pk('Ditto')).especie));
  assert.deepEqual([...nidos].map((x) => datos.especie(x).num).sort(), [29, 32], 'un NIDORAN de cualquiera de los dos');
  const madre = pk('Pikachu', '♀', { naturaleza: 7, objeto: datos.idObj('Everstone') }), padre = pk('Pikachu', '♂', { objeto: datos.idObj('Destiny Knot') });
  for (let k = 0; k < 30; k++) {
    const s = cria(madre, padre);
    assert.deepEqual([s.nivel, s.naturaleza, s.objeto, s.evs.join('')], [1, 7, 0, '000000']);
    assert.ok(s.movimientos.length >= 1 && s.movimientos.every((m) => datos.aprende[s.especie].has(m)));
    assert.ok(s.ivs.filter((iv, i) => iv === madre.ivs[i] || iv === padre.ivs[i]).length >= 5, 'LAZO DESTINO: cinco IV');
    assert.equal(s.shiny, undefined);
  }
  assert.equal(armar([], { shiny: 1 }).c.cria(j, madre, padre).shiny, true);
});

test('dejar, caminar, nacer y sacar: nadie se pierde ni se duplica', { skip: sin }, () => {
  const a = pk('Pikachu', '♂'), b = pk('Pikachu', '♀'), otro = pk('Mudkip');
  const { c, j, ultimo, pide, camina } = armar([a, b, otro]);
  pide({ accion: 'abrir' });
  assert.equal(ultimo('guarderia').abrir, true);
  camina(PASOS_INTENTO * 2);
  pide({ accion: 'dejar', de: 'equipo', i: 0 });
  pide({ accion: 'dejar', de: 'equipo', i: 0 });
  assert.deepEqual(j.equipo, [otro]);
  assert.equal(ultimo('guarderia').texto, 'Los dos parecen llevarse muy bien.');
  pide({ accion: 'dejar', de: 'equipo', i: 0 });
  assert.equal(ultimo('error').codigo, 'guarderia', 'ya hay dos');
  camina(PASOS_INTENTO - 1);
  assert.equal(ultimo('guarderia').huevos.length, 0);
  camina(1);
  const total = 10 * PASOS_CICLO; // PICHU: 10 ciclos
  assert.deepEqual(ultimo('guarderia').huevos.map((x) => x.total), [total]);
  assert.equal(JSON.stringify(ultimo('guarderia')).includes('set'), false, 'no se dice qué trae');
  j.pelea = {};
  camina(total);
  assert.equal(j.equipo.length, 1, 'en plena pelea no nace');
  j.pelea = null;
  camina(1);
  assert.equal(j.equipo.at(-1).especie, especie('Pichu'));
  assert.equal(ultimo('huevo').a, especie('Pichu'));
  assert.ok(j.dex.includes(especie('Pichu')));
  assert.ok(j.cuenta.guarderia.huevos.length <= MAX_HUEVOS);
  pide({ accion: 'sacar', k: 0 });
  pide({ accion: 'sacar', k: 0 });
  assert.equal(ultimo('error').texto, 'Ahí no hay nadie.');
  pide({ accion: 'sacar', k: 1 });
  assert.equal([...j.equipo, ...j.caja].filter((s) => s.especie === especie('Pikachu')).length, 2);
  assert.deepEqual(j.cuenta.guarderia.padres, [null, null]);
  // con el equipo y la caja llenos, el huevo espera
  j.equipo = Array(6).fill(otro); j.caja = Array(MAX_CAJA).fill(otro);
  c.de(j).huevos = [{ set: c.cria(j, a, b), faltan: 1, total }];
  camina(5);
  assert.equal(c.de(j).huevos.length, 1);
  j.caja = [];
  camina(1);
  assert.equal(j.caja.length, 1);
  assert.equal(ultimo('huevo').caja, true);
});

test('lo que no se puede, y las cuentas viejas o rotas', { skip: sin }, () => {
  const solo = armar([pk('Pikachu')], { caja: [pk('Eevee')] });
  solo.pide({ accion: 'dejar', de: 'equipo', i: 0 });
  assert.equal(solo.ultimo('error').codigo, 'guarderia', 'te quedarías sin nadie');
  solo.pide({ accion: 'dejar', de: 'caja', i: 0 });
  assert.equal(solo.j.caja.length, 0);
  for (const m of [{ accion: 'dejar', de: 'caja', i: 5 }, { accion: 'dejar', de: 'equipo', i: '0' }, { accion: 'sacar', k: 7 }, { accion: 'x' }]) {
    const n = solo.j.recibidos.length;
    solo.pide(m);
    assert.equal(solo.j.recibidos[n].t, 'error', JSON.stringify(m));
  }
  const debil = armar([pk('Pikachu'), { ...pk('Eevee'), ps: 0 }]);
  debil.pide({ accion: 'dejar', de: 'equipo', i: 0 });
  assert.equal(debil.ultimo('error').codigo, 'guarderia', 'solo quedaría uno debilitado');
  const rota = armar([pk('Pikachu')]);
  rota.j.cuenta.guarderia = { padres: [{ especie: 99999 }, 3], pasos: 'x', huevos: [null, { set: {}, faltan: 1, total: 2 }] };
  assert.deepEqual(rota.c.de(rota.j), { padres: [null, null], pasos: 0, huevos: [] });
  const calor = armar([pk('Magmar', '', { habilidad: 0 })]);
  calor.c.de(calor.j).huevos = [{ set: pk('Mudkip'), faltan: 100, total: 100 }];
  calor.camina(10);
  assert.equal(calor.c.de(calor.j).huevos[0].faltan, datos.enHab(datos.especie(especie('Magmar')).h[0]) === 'Flame Body' ? 80 : 90);
  assert.match(comoVa(100), /a punto/);
  assert.match(comoVa(9000), /tardará/);
});
