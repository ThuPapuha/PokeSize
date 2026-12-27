// La dificultad: los equipos pensados de los líderes y la liga (herramientas/dificultad.mjs, en proyectos/<región>.json),
// su fuerza (IVs, EVs, medicinas y mecánica del as, servidor/entrenadores.mjs) y la IA de los entrenadores
// (combate/motor.mjs: usa los movimientos de estado cuando sirven, se cura, remata con prioridad; nunca mira lo que
// eligió el jugador).
//   node --test pruebas/dificultad.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos, Z_TIPO, Z_PRIMERO, TIPOS } from '../servidor/combate/datos.mjs';
import { Batalla } from '../servidor/combate/motor.mjs';
import { Azar } from '../servidor/combate/pokemon.mjs';
import { cargarProyecto, npcDe } from '../servidor/proyectos.mjs';
import { equipoDe } from '../servidor/entrenadores.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(AQUI, '..');
const DATOS = path.join(APP, 'datos');
const datos = cargarDatos(path.join(DATOS, 'combate'));
const sin = datos ? false : 'faltan datos/combate (corre el extractor con tu ROM)';
let indice = null;
try { indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')); } catch { /* sin datos */ }
const sp = (n) => datos.especies.findIndex((e) => e?.n === n && e.sel);
const set = (especie, movs, extra = {}) => ({ especie: sp(especie), nivel: 50, movimientos: movs.map((m) => datos.idMov(m)), habilidad: 0, objeto: 0, ...extra });

// Ana (jugador) contra un entrenador de la IA
function pelea(mio, suyo, extra = {}, semilla = 1) {
  const bt = new Batalla({
    datos, azar: new Azar(semilla), tipo: 'entrenador',
    lados: [{ nombre: 'Ana', equipo: mio }, { nombre: 'LÍDER', equipo: suyo, ia: true, entrenador: true, ...extra }],
  });
  bt.iniciar();
  return bt;
}
const elige = (bt) => { bt.decidirIA(1); return bt.lados[1].eleccion; };
const semillas = Array.from({ length: 20 }, (_, k) => k + 1);

// ------------------------------------------------------------ la IA

test('IA: no paraliza a quien ya tiene un problema de estado ni a quien es inmune', { skip: sin }, () => {
  for (const s of semillas) {
    let bt = pelea([set('Sandslash', ['Scratch'])], [set('Pikachu', ['Thunder Wave', 'Tackle'])], {}, s);
    assert.equal(elige(bt).i, 1, 'contra uno de tierra, Onda Trueno no sirve');
    bt = pelea([set('Snorlax', ['Tackle'])], [set('Pikachu', ['Thunder Wave', 'Tackle'])], {}, s);
    bt.activo(0).estado = 'par';
    assert.equal(elige(bt).i, 1, 'ya está paralizado');
  }
});

test('IA: se cura con la vida baja y no con la vida llena; deja de subirse el ataque cuando ya lo subió', { skip: sin }, () => {
  for (const s of semillas) {
    let bt = pelea([set('Snorlax', ['Tackle'])], [set('Blissey', ['Soft-Boiled', 'Tackle'])], {}, s);
    assert.equal(elige(bt).i, 1, 'con la vida llena, ataca');
    bt.activo(1).ps = Math.floor(bt.activo(1).stats.ps * 0.3);
    assert.equal(elige(bt).i, 0, 'con poca vida, se cura');
    bt = pelea([set('Snorlax', ['Tackle'])], [set('Lucario', ['Swords Dance', 'Aura Sphere'])], {}, s);
    bt.activo(1).v.etapas.at = 2;
    assert.equal(elige(bt).i, 1, 'ya subió su ataque: ahora pega');
  }
});

test('IA: remata con prioridad a quien le queda poca vida', { skip: sin }, () => {
  for (const s of semillas) {
    const bt = pelea([set('Snorlax', ['Tackle'])], [set('Rattata', ['Tackle', 'Quick Attack'])], {}, s);
    bt.activo(0).ps = Math.floor(bt.activo(0).stats.ps * 0.2);
    assert.equal(elige(bt).i, 1);
  }
});

test('IA: con su mochila se cura cuando le queda poca vida (no siempre), y no la gasta con la vida llena', { skip: sin }, () => {
  const pocion = datos.idObj('Hyper Potion');
  let usadas = 0;
  for (const s of semillas) {
    const bt = pelea([set('Snorlax', ['Tackle'])], [set('Pikachu', ['Thunderbolt'])], { mochila: new Map([[pocion, 1]]) }, s);
    assert.notEqual(elige(bt).tipo, 'objeto', 'con la vida llena no');
    bt.activo(1).ps = Math.floor(bt.activo(1).stats.ps * 0.2);
    const e = elige(bt);
    if (e.tipo === 'objeto') { usadas++; assert.deepEqual([e.obj, e.i], [pocion, 0]); }
  }
  assert.ok(usadas > 5 && usadas < 20, `se cura casi siempre, no siempre (${usadas} de 20)`);
});

test('IA: una pelea entera contra un líder con su mochila y su as llega al final', { skip: sin }, () => {
  const p = JSON.parse(fs.readFileSync(path.join(APP, 'proyectos', 'hoenn.json'), 'utf8'));
  const lider = p.entrenadores.find((t) => t.clave === 'auto-gim-8');
  const r = equipoDe(datos, { ruta: 'auto-gim-8', nombre: 'LÍDER', fuerza: 8, equipo: { sets: lider.equipo } }, null);
  for (const s of [1, 2, 3]) {
    const mio = ['Blaziken', 'Sceptile', 'Swampert', 'Gardevoir', 'Aggron', 'Salamence'].map((n) => ({ ...set(n, []), nivel: 50 }))
      .map((x) => ({ ...x, movimientos: [...datos.aprende[x.especie]].filter((m) => datos.mov(m)?.p >= 70).slice(0, 4) }));
    const bt = pelea(mio, r.sets, { trucos: r.trucos, mochila: new Map(r.mochila) }, s);
    for (let k = 0; k < 600 && bt.fase !== 'fin'; k++) {
      const q = bt.peticion(0);
      if (!q) break;
      const a = q.tipo === 'cambio' ? { tipo: 'cambio', i: q.equipo.findIndex((x) => x.ok) } : { tipo: 'mov', i: Math.max(0, q.movs.findIndex((x) => x.ok)) };
      const res = bt.elegir(0, a);
      assert.ok(!res.error, res.error);
    }
    assert.equal(bt.fase, 'fin', 'la pelea termina');
  }
});

// ------------------------------------------------------------ los equipos pensados

for (const region of ['hoenn', 'kanto', 'johto']) {
  const archivo = path.join(APP, 'proyectos', `${region}.json`);
  const falta = sin || (!indice?.regiones?.[region] || !fs.existsSync(archivo) ? `falta proyectos/${region}.json` : false);

  test(`${region}: los líderes y la liga tienen equipos pensados, legales y con sus ases`, { skip: falta }, () => {
    const crudo = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    const mapas = Object.entries(indice.mapas).filter(([, m]) => m.region === region).map(([id]) => JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8')));
    const { proyecto, avisos } = cargarProyecto(crudo, { mapas, datos, sprites: indice.npcs ?? [] });
    assert.deepEqual(avisos.filter((a) => /aprende|llevar|equipo/.test(a)), [], 'nada de su equipo se quitó');
    const fuertes = proyecto.entrenadores.filter((t) => t.tipo === 'lider' || t.tipo === 'liga');
    assert.ok(fuertes.length >= 13, 'los 8 líderes y la liga');
    for (const t of fuertes) {
      const fuerza = t.tipo === 'lider' ? t.requiere + 1 : 9;
      if (['LÍDER MISTY', 'LÍDER PEGASO'].includes(t.nombre)) assert.equal(t.equipo.length, 2);
      else assert.ok(t.equipo.length >= 3, `${t.nombre}: al menos 3 Pokémon`);
      for (const s of t.equipo) {
        const quien = `${t.nombre}: ${datos.nombreEspecie(s.especie)}`;
        assert.ok(s.movs?.length >= 2, `${quien} lleva movimientos pensados`);
        assert.ok(s.movs.every((m) => datos.aprende[s.especie].has(m)), `${quien} solo sabe lo que aprende`);
        assert.ok(s.movs.some((m) => datos.mov(m).c !== 2 && datos.mov(m).p > 1), `${quien} puede pegar`);
        assert.ok(Number.isInteger(s.naturaleza), `${quien} tiene naturaleza`);
        if (fuerza >= 5) assert.ok(s.objeto, `${quien} lleva objeto`);
      }
      // todos los líderes, una Mega (MEGAS); los de los gimnasios 5, 6 y 7, además la mecánica de su medalla; la liga, una cada quien
      const ases = t.equipo.filter((s) => s.truco), otra = { 5: 'z', 6: 'tera', 7: 'dinamax' }[fuerza];
      if (t.tipo === 'lider') assert.deepEqual(ases.map((s) => s.truco).sort(), ['mega', ...(otra ? [otra] : [])].sort(), `${t.nombre}: sus mecánicas`);
      else assert.equal(ases.length, 1, `${t.nombre}: su as usa una mecánica`);
      for (const s of ases) {
        const obj = s.objeto ? datos.idObj(s.objeto) : 0;
        if (s.truco === 'z') assert.ok(s.movs.some((m) => datos.mov(m).t === Z_TIPO[obj - Z_PRIMERO]), `${t.nombre}: su cristal Z va con uno de sus movimientos`);
        if (s.truco === 'mega') assert.ok(datos.especie(s.especie).fc.some((f) => f[0] === 11 && f[2] === obj), `${t.nombre}: su megapiedra es la suya`);
      }
    }
    // en el juego: IVs, EVs y medicinas por su fuerza, y la mecánica del as
    const m = mapas.find((x) => x.id === fuertes.find((t) => t.tipo === 'lider' && t.requiere === 7).mapa);
    const ocho = fuertes.find((t) => t.tipo === 'lider' && t.requiere === 7);
    const r = equipoDe(datos, npcDe(m, ocho), m);
    assert.deepEqual(r.sets[0].ivs, Array(6).fill(30));
    assert.deepEqual(r.sets[0].evs, Array(6).fill(80));
    assert.deepEqual(r.mochila, [[datos.idObj('Hyper Potion'), 2]]);
    assert.equal(Object.keys(r.trucos).length, 1);
    assert.equal(r.sets[0].naturaleza, ocho.equipo[0].naturaleza);
    assert.equal(r.sets.at(-1).objeto > 0, true);
  });
}

// cada gimnasio y cada sala de la liga es de su tipo (herramientas/poblar/<región>.json): sus Pokémon, al menos un
// ataque de ese tipo en los líderes y la liga, y la Tera del as
const sinAcentos = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
for (const region of ['hoenn', 'kanto', 'johto']) {
  const archivo = path.join(APP, 'proyectos', `${region}.json`), receta = path.join(APP, 'herramientas', 'poblar', `${region}.json`);
  test(`${region}: los gimnasios y el Alto Mando llevan Pokémon, ataques y Tera de su tipo`, { skip: sin || (!fs.existsSync(archivo) || !fs.existsSync(receta) ? 'falta el proyecto' : false) }, () => {
    const p = JSON.parse(fs.readFileSync(archivo, 'utf8')), c = JSON.parse(fs.readFileSync(receta, 'utf8'));
    const liga = p.entrenadores.filter((t) => t.tipo === 'liga').sort((a, b) => a.clave.localeCompare(b.clave));
    let revisados = 0;
    for (const t of p.entrenadores) {
      const nombres = t.tipo === 'liga' ? c.liga?.tipos?.[liga.indexOf(t)] : c.gimnasios.find((g) => g.mapas.includes(t.mapa))?.tipos;
      if (!nombres?.length) continue; // el campeón lleva de todo
      const tipos = nombres.map((n) => TIPOS.findIndex((x) => sinAcentos(x) === sinAcentos(n)));
      for (const s of t.equipo) {
        const quien = `${t.nombre} (${nombres.join('/')}): ${datos.nombreEspecie(s.especie)}`;
        // Quetzal incluye Illumise y Volbeat en Malvalona, Rolycoly, Cubone y Clobbopus en Lavacalda.
        const excepcion = region === 'hoenn' && [802, 201, 648, 650].includes(t.entrenadorRom);
        if (excepcion) {
          assert.deepEqual(t.equipo.map(s => s.especie), { 802: [314,313], 201: [837], 648: [104], 650: [852] }[t.entrenadorRom]);
        } else assert.ok(datos.especie(s.especie).t.some((x) => tipos.includes(x)), `${quien} es de su tipo`);
        if (t.tipo === 'lider' || t.tipo === 'liga') {
          if (region === 'hoenn' && t.entrenadorRom === 265 && s.especie === 142) {
            assert.deepEqual(s.movs, [44,17,523,422], 'el Aerodactyl de Petra no trae ataques de roca');
          } else assert.ok(s.movs.some((m) => tipos.includes(datos.mov(m).t)), `${quien} lleva un ataque de su tipo`);
          if (s.truco === 'tera') assert.equal(s.tera, TIPOS[tipos[0]], `${quien} teracristaliza a su tipo`);
        }
        revisados++;
      }
    }
    assert.ok(revisados > 60, `se revisaron los gimnasios y la liga (${revisados})`);
  });
}

test('los de los caminos siguen como antes: IVs de 12, sin EVs ni mochila', { skip: sin }, () => {
  const r = equipoDe(datos, { ruta: 'auto-0-16-1', equipo: { sets: [{ especie: sp('Zigzagoon'), nivel: 5 }] } }, null);
  assert.deepEqual(r.sets[0].ivs, Array(6).fill(12));
  assert.deepEqual(r.sets[0].evs, Array(6).fill(0));
  assert.equal(r.mochila, undefined);
  assert.deepEqual(r.trucos, {});
});
