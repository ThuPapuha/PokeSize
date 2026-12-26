// Los legendarios parados en los mapas de Hoenn: lo que pide cada uno (servidor/legendarios.mjs) y que estén completos
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { MAX_DINERO } from '../servidor/mochila.mjs';
import { cumple, LISTAS } from '../servidor/legendarios.mjs';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (...p) => { try { return JSON.parse(fs.readFileSync(path.join(APP, ...p), 'utf8')); } catch { return null; } };
const hoenn = leer('historia', 'hoenn.json'), cine = leer('datos', 'cinematicas.json')?.escenas;
const datos = fs.existsSync(path.join(APP, 'datos', 'combate')) ? cargarDatos(path.join(APP, 'datos', 'combate')) : null;
const sin = datos && cine ? false : 'faltan los datos de la ROM';
const esp = (n) => datos.especies.findIndex((e) => e?.sel && e.n === n);
const con = (nombres, extra = {}) => ({ dinero: 0, equipo: nombres.map((n) => ({ especie: typeof n === 'number' ? n : esp(n), nivel: 50, movimientos: [], habilidad: 0, objeto: 0, ...extra })) });
const pide = (id) => Object.entries(hoenn.actores).find(([k]) => k === `legendario-${id}` || k.startsWith(`legendario-${id}-24-`))[1].pide;
const sale = (id, j, vistos = []) => cumple(j, pide(id), datos, (k) => vistos.includes(k));

test('cada uno mira tu equipo como en la ROM', { skip: sin }, () => {
  const hielo = ['Lapras', 'Glalie', 'Walrein', 'Regice', 'Jynx'];
  assert.equal(sale('articuno', con(hielo)), true);
  assert.equal(sale('articuno', con(hielo.slice(1))), false, 'hacen falta cinco');
  assert.equal(sale('articuno', con([...hielo, 'Pikachu'])), false, 'todos de hielo');
  // tras otro, y ese va el primero
  const rayo = ['Zapdos', 'Pikachu', 'Raichu', 'Jolteon', 'Electabuzz'];
  assert.equal(sale('raikou', con(rayo)), false);
  assert.equal(sale('raikou', con(rayo), ['zapdos']), true);
  assert.equal(sale('raikou', con([...rayo.slice(1), 'Zapdos']), ['zapdos']), false);
  // toda una generación, y un tipo
  assert.equal(sale('kyurem', con(['Snivy', 'Tepig', 'Oshawott', 'Zorua', 'Victini']), ['reshiram', 'zekrom']), true);
  assert.equal(sale('kyurem', con(['Snivy', 'Tepig', 'Oshawott', 'Zorua', 'Pikachu']), ['reshiram', 'zekrom']), false);
  // el tipo puro
  assert.equal(sale('regidrago', con([377, 378, 379, 'Goomy', 'Axew']), ['regirock', 'regice', 'registeel']), true);
  assert.equal(sale('regidrago', con([377, 378, 379, 'Goomy', 'Dragonite']), ['regirock', 'regice', 'registeel']), false);
  // un movimiento, el dinero y uno solo
  const canta = con(['Jigglypuff', 'Clefairy', 'Lapras', 'Igglybuff', 'Cleffa'], { movimientos: [{ id: 47 }] });
  assert.equal(sale('meloetta', canta), true);
  canta.equipo[4].movimientos = [{ id: 1 }];
  assert.equal(sale('meloetta', canta), false);
  const fuego = con(['Vulpix', 'Growlithe', 'Ponyta', 'Magmar', 'Torkoal']);
  assert.equal(sale('victini', fuego), false);
  assert.equal(sale('victini', { ...fuego, dinero: MAX_DINERO }), true, 'con el monedero lleno');
  assert.equal(sale('arceus', con(['Bidoof'], { nivel: 100 })), true);
  assert.equal(sale('arceus', con(['Bidoof'], { nivel: 99 })), false);
  assert.equal(sale('arceus', con(['Bidoof', 'Bidoof'], { nivel: 100 })), false);
  // los fósiles y la CADENA TÓXICA con sus mochis
  assert.equal(sale('genesect', con(['Omanyte', 'Kabuto', 'Lileep', 'Anorith', 'Tyrunt'])), true);
  assert.equal(sale('genesect', con(['Omanyte', 'Kabuto', 'Lileep', 'Anorith', 'Eevee'])), false);
  const perros = ['okidogi', 'munkidori', 'fezandipiti'], h = datos.especie(1357).h.indexOf(302);
  assert.ok(h >= 0);
  assert.equal(sale('pecharunt', con([1357, 1357, 1357, 1357, 1357], { habilidad: h, objeto: 811 }), perros), true);
  assert.equal(sale('pecharunt', con([1357, 1357, 1357, 1357, 1357], { habilidad: h }), perros), false);
});

test('todos tienen su escena, su Pokémon y su dibujo, y se puede cumplir lo que piden', { skip: sin }, () => {
  const seguidores = leer('datos', 'seguidores', 'indice.json'), escenas = new Map(hoenn.escenas.map((e) => [e.actor, e])), ids = new Set(hoenn.escenas.flatMap((e) => [e.id, e.grupo]));
  const legendarios = Object.entries(hoenn.actores).filter(([k]) => k.startsWith('legendario-'));
  assert.ok(legendarios.length >= 90, `${legendarios.length}`);
  for (const [k, a] of legendarios) {
    const e = escenas.get(k);
    assert.ok(e && cine[e.id], `${k}: su escena`);
    assert.equal(a.fin, `e:${e.grupo ?? e.id}`, k);
    for (const partes of cine[e.id].guiones) assert.equal(partes.find((p) => p.salvaje)?.salvaje[0], a.pk, `${k}: sale él`);
    assert.ok(datos.especie(a.pk)?.sel, `${k}: está en el juego`);
    assert.ok(seguidores.especies[a.pk], `${k}: tiene dibujo`);
    if (!a.pide) continue;
    for (const t of a.pide.tras ?? []) assert.ok(ids.has(t), `${k}: ${t}`);
    // hay Pokémon de sobra que lo cumplen
    const p = a.pide, solo = { ...p, tras: [], delante: [], dinero: 0, mov: 0, habilidad: 0, objetos: null, solo: 0 };
    const sirven = datos.especies.map((x, sp) => sp).filter((sp) => datos.especie(sp)?.sel && cumple({ equipo: Array(5).fill({ especie: sp, movimientos: [] }) }, solo, datos));
    assert.ok(sirven.length >= 1, `${k}: ${JSON.stringify(p)}`);
    if (p.mov) assert.ok(sirven.some((sp) => datos.aprende[sp]?.has(p.mov)), `${k}: alguien aprende ${datos.mov(p.mov)?.n}`);
    if (p.lista) assert.ok(LISTAS[p.lista], k);
  }
});
