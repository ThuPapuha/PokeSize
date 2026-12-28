// Los legendarios parados en los mapas de las tres regiones: lo que pide cada uno (servidor/legendarios.mjs) y que estén
// completos
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { MAX_DINERO } from '../servidor/mochila.mjs';
import { casa, cumple, LISTAS } from '../servidor/legendarios.mjs';
import { Historia } from '../servidor/historia.mjs';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (...p) => { try { return JSON.parse(fs.readFileSync(path.join(APP, ...p), 'utf8')); } catch { return null; } };
const REGIONES = { hoenn: { h: leer('historia', 'hoenn.json'), pre: '', son: 90 }, kanto: { h: leer('historia', 'kanto.json'), pre: 'k-', son: 60 }, johto: { h: leer('historia', 'johto.json'), pre: 'j-', son: 100 } };
const cine = leer('datos', 'cinematicas.json')?.escenas;
const datos = fs.existsSync(path.join(APP, 'datos', 'combate')) ? cargarDatos(path.join(APP, 'datos', 'combate')) : null;
const sin = datos && cine ? false : 'faltan los datos de la ROM';
const esp = (n) => datos.especies.findIndex((e) => e?.sel && e.n === n);
const con = (nombres, extra = {}) => ({ dinero: 0, equipo: nombres.map((n) => ({ especie: typeof n === 'number' ? n : esp(n), nivel: 50, movimientos: [], habilidad: 0, objeto: 0, ...extra })) });
const pide = (id, region = 'hoenn') => Object.entries(REGIONES[region].h.actores).find(([k]) => k === `legendario-${id}` || k.startsWith(`legendario-${id}-24-`))[1].pide;
const sale = (id, j, vistos = [], region) => cumple(j, pide(id, region), datos, (k) => vistos.includes(k));
const enKanto = (id, j, ...vistos) => sale(id, j, vistos, 'kanto');
// el mismo equipo con el de la casilla k cambiado
const cambia = (j, k, extra) => ({ ...j, equipo: j.equipo.map((p, i) => (i === k ? { ...p, ...extra } : p)) });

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

test('en Kanto son seis, y algunos se fijan en la naturaleza, los movimientos, el sexo o quién va delante', { skip: sin }, () => {
  const rayo = con(['Pikachu', 'Raichu', 'Jolteon', 'Electabuzz', 'Magnemite', 'Voltorb']);
  assert.equal(enKanto('raikou', rayo), true);
  assert.equal(enKanto('raikou', { equipo: rayo.equipo.slice(1) }), false, 'con cinco no');
  // sin repetir especie, y el primero con DESEO
  const mente = cambia(con(['Abra', 'Slowpoke', 'Drowzee', 'Starmie', 'Espeon', 'Natu']), 0, { movimientos: [273] });
  assert.equal(enKanto('jirachi', mente), true);
  assert.equal(enKanto('jirachi', cambia(mente, 5, { especie: esp('Espeon') })), false, 'dos iguales');
  assert.equal(enKanto('jirachi', cambia(mente, 0, { movimientos: [1] })), false);
  // MESPRIT quiere un primero neutro; AZELF, uno que suba un ataque y baje una defensa (Huraña: +Ata −Def)
  const nat = (n) => cambia(mente, 0, { naturaleza: n });
  assert.deepEqual([0, 1, 3].map((n) => [enKanto('mesprit', nat(n)), enKanto('azelf', nat(n))]), [[true, false], [false, true], [false, false]]);
  // las seis hembras (o los seis machos) y la POKéFLAUTA
  const damas = { ...con(['Chansey', 'Jynx', 'Kangaskhan', 'Miltank', 'Blissey', 'Chansey']), mochila: new Map([[724, 1]]) };
  assert.equal(enKanto('latias', damas), true);
  assert.equal(enKanto('latias', { ...damas, mochila: new Map() }), false, 'sin la flauta');
  assert.equal(enKanto('latios', damas), false);
  assert.equal(enKanto('latios', { ...damas, equipo: con(['Hitmonlee', 'Hitmonchan', 'Tauros', 'Tyrogue', 'Hitmontop', 'Tauros']).equipo }), true);
  // tras vencer a su dueño
  assert.equal(enKanto('groudon', con(['Eevee'])), false);
  assert.equal(enKanto('groudon', con(['Eevee']), 't:rom-39-35-1'), true);
  // un ataque de su tipo; entre todos, uno de cada tipo
  const golpe = con(['Geodude', 'Onix', 'Sudowoodo', 'Larvitar', 'Nosepass', 'Aron'], { movimientos: [249] }); // GOLPE ROCA
  assert.equal(enKanto('terrakion', golpe), true);
  assert.equal(enKanto('terrakion', cambia(golpe, 2, { movimientos: [33] })), false);
  const uno = (t) => datos.movs.findIndex((m, i) => i && m?.t === t && m.p > 0), todos = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18].map(uno);
  const surtido = { equipo: con(['Mew', 'Mew', 'Mew', 'Mew', 'Mew', 'Mew']).equipo.map((p, k) => ({ ...p, movimientos: todos.slice(k * 3, k * 3 + 3) })) };
  assert.equal(enKanto('type-null', surtido), true);
  assert.equal(enKanto('type-null', cambia(surtido, 5, { movimientos: [] })), false);
  // los ULTRAENTES: delante, la familia de COSMOG; los demás de sus tipos, y uno con los dos
  const plaga = con([789, 'Nihilego', 'Geodude', 'Grimer', 'Onix', 'Ekans']);
  assert.equal(enKanto('nihilego', plaga, 'k-cosmog'), true);
  assert.equal(enKanto('nihilego', plaga), false, 'sin haber visto a COSMOG');
  assert.equal(enKanto('nihilego', cambia(plaga, 1, { especie: esp('Ekans') }), 'k-cosmog'), false, 'ninguno es de los dos tipos');
  assert.equal(enKanto('nihilego', cambia(plaga, 0, { especie: esp('Onix') }), 'k-cosmog'), false);
  // bebés sin evolucionar; una pareja en cualquier orden; la característica más alta
  const veneno = con(['Ekans', 'Grimer', 'Koffing', 'Zubat', 'Gulpin', 'Stunky']);
  assert.equal(enKanto('poipole', veneno), true);
  assert.equal(enKanto('poipole', cambia(veneno, 1, { especie: esp('Muk') })), false);
  const perro = con(['Zacian', 'Zamazenta', 'Dratini', 'Ekans', 'Bagon', 'Grimer']), vistos = ['k-zacian', 'k-zamazenta'];
  assert.equal(enKanto('eternatus', perro, ...vistos), true);
  assert.equal(enKanto('eternatus', { equipo: [perro.equipo[1], perro.equipo[0], ...perro.equipo.slice(2)] }, ...vistos), true);
  assert.equal(enKanto('eternatus', { equipo: [...perro.equipo.slice(2), perro.equipo[0], perro.equipo[1]] }, ...vistos), false);
  assert.equal(casa({ especie: esp('Rampardos'), nivel: 50, movimientos: [] }, { destaca: 'at' }, datos), true);
  assert.equal(casa({ especie: esp('Chansey'), nivel: 50, movimientos: [] }, { destaca: 'at' }, datos), false);
});

for (const [region, { h, pre, son }] of Object.entries(REGIONES)) {
  test(`todos los de ${region} tienen su escena, su Pokémon y su dibujo, y se puede cumplir lo que piden`, { skip: sin }, () => {
    const seguidores = leer('datos', 'seguidores', 'indice.json'), escenas = new Map(h.escenas.map((e) => [e.actor, e])), ids = new Set(h.escenas.flatMap((e) => [e.id, e.grupo]));
    const legendarios = Object.entries(h.actores).filter(([k]) => k.startsWith('legendario-'));
    assert.ok(legendarios.length >= son, `${legendarios.length}`);
    const especies = datos.especies.map((x, sp) => sp).filter((sp) => datos.especie(sp)?.sel);
    // ¿algún Pokémon puede ser así? (con los movimientos que aprende, y el objeto, la naturaleza y el sexo que haga falta)
    const alguien = (f) => especies.some((sp) => {
      const sabe = [...(datos.aprende[sp] ?? [])], suyos = datos.especie(sp).t, movs = [f.mov, ...(f.cruce ? [sabe.find((m) => datos.mov(m)?.t === f.cruce[suyos.includes(f.cruce[0]) ? 1 : 0])] : []), ...(f.algunMov ?? []).filter((m) => sabe.includes(m)).slice(0, 1), ...(f.ataques ?? []).map((t) => sabe.find((m) => datos.mov(m)?.t === t && (f.clase === undefined || datos.mov(m).c === f.clase))),
        ...(f.bandera ? [sabe.find((m) => datos.mov(m).f & f.bandera)] : []), ...(f.concurso !== undefined ? sabe.filter((m) => datos.mov(m).k === f.concurso).slice(0, 4) : [])].filter(Boolean);
      if (!movs.every((m) => sabe.includes(m))) return false;
      const objeto = f.objetos?.[0] ?? (f.bolsillo ? datos.equipables.find((o) => datos.bolsillo(o) === f.bolsillo) : 0);
      return [0, 1, 2].some((habilidad) => [0, 1, 2, 5].some((naturaleza) => [0, 31].some((iv) => casa({ especie: sp, nivel: 100, movimientos: movs, habilidad, naturaleza, objeto, ivs: Array(6).fill(iv) }, f, datos))));
    });
    for (const [k, a] of legendarios) {
      const e = escenas.get(k);
      assert.ok(e && cine[e.id], `${k}: su escena`);
      assert.ok(e.id.startsWith(pre), k);
      assert.equal(a.fin, `e:${e.grupo ?? e.id}`, k);
      for (const partes of cine[e.id].guiones) assert.equal(partes.find((p) => p.salvaje)?.salvaje[0], a.pk, `${k}: sale él`);
      assert.ok(datos.especie(a.pk)?.sel, `${k}: está en el juego`);
      assert.ok(seguidores.especies[a.pk], `${k}: tiene dibujo`);
      if (!a.pide) continue;
      const p = a.pide;
      for (const t of p.tras ?? []) assert.ok(ids.has(t) || t.startsWith('t:'), `${k}: ${t}`);
      for (const f of [p, p.primero, p.primeros?.[1], p.ultimo]) if (f) {
        if (f.lista) assert.ok(LISTAS[f.lista], `${k}: ${f.lista}`);
        assert.ok(alguien(f), `${k}: ${JSON.stringify(f)}`);
      }
      for (const o of [p.lleva, ...(p.objetos ?? [])]) if (o) assert.ok(datos.nombreObj(o) && (o === p.lleva || datos.equipablesSet.has(o)), `${k}: ${datos.nombreObj(o)}`);
    }
  });
}

// En la ROM empiezan ocultos y salen con tu equipo (`pide`); los que no, están tras una puerta o un paso de la historia
test('ninguno está suelto antes de tiempo: o pide un equipo, o espera a su paso', () => {
  // en la ROM también: basta con llegar con SURF, subir al MT. ASCUAS o comprar el ticket de su barco
  const libres = ['articuno', 'zapdos', 'moltres', 'lugia', 'ho-oh'].map((k) => `kanto:legendario-${k}`);
  for (const [region, { h }] of Object.entries(REGIONES)) {
    for (const [id, a] of Object.entries(h.actores)) {
      if (id.startsWith('legendario-') && !a.pide && !a.desde) assert.ok(libres.includes(`${region}:${id}`), `${region}: ${id} sale desde el principio`);
    }
  }
});

test('REGIROCK, REGICE y REGISTEEL: sus ruinas están selladas hasta abrirlas desde la CÁMARA SELLADA, como en la ROM', () => {
  const { h } = REGIONES.hoenn, pasos = h.capitulos.flatMap((c) => c.pasos.map((p) => p.id)), porId = new Map([['24.6', 'regirock'], ['24.67', 'regice'], ['24.68', 'registeel']]);
  const paso = pasos.indexOf('buceo'), hechos = new Set();
  const historia = Object.assign(Object.create(Historia.prototype), { actores: h.actores, cerrados: new Map(Object.entries(h.cerrados)), activa: () => true, hecho: (j, p) => hechos.has(p),
    legendarios: { esta: () => false } }); // (REGIELEKI y REGIDRAGO salen en el mismo sitio)
  const j = { historia: { cap: 0 } }, mira = () => [...porId].map(([mapa, id]) => [historia.puedeEntrar(j, { id: mapa }), historia.visible(j, `legendario-${id}`)]);
  assert.ok(paso > pasos.indexOf('medalla-7'));
  for (const p of pasos.slice(0, paso)) { hechos.add(p); assert.deepEqual(mira(), Array(3).fill([false, false]), p); }
  assert.match(historia.avisoCerrado({ id: '24.6' }), /sellada/);
  hechos.add('buceo');
  assert.deepEqual(mira(), Array(3).fill([false, true]), 'con BUCEO se puede ir a la cámara');
  hechos.add('a:228'); // la del fondo de la cámara (acertijos.mjs, braille)
  assert.deepEqual(mira(), Array(3).fill([true, true]));
  hechos.add('e:regirock'); // el que ya atrapaste no vuelve
  assert.deepEqual(mira()[0], [true, false]);
});
