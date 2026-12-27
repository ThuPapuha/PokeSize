// Las Megas de los líderes: cada uno de las tres regiones lleva una y la usa (herramientas/dificultad.mjs, MEGAS), las
// habilidades de esas formas hacen lo de la ROM, y lo que salió al probarlas: Ida y Vuelta de la IA, las púas que tumban
// a quien entra, Forcejeo contra los Fantasma y subir de nivel dinamaximizado.
//   node --test pruebas/megas.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos, T } from '../servidor/combate/datos.mjs';
import { Batalla } from '../servidor/combate/motor.mjs';
import { BatallaDoble } from '../servidor/combate/dobles.mjs';
import { Azar } from '../servidor/combate/pokemon.mjs';
import { equipoDe } from '../servidor/entrenadores.mjs';
import { MEGAS } from '../herramientas/dificultad.mjs';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATOS = path.join(APP, 'datos');
const datos = cargarDatos(path.join(DATOS, 'combate'));
const sin = datos ? false : 'faltan datos/combate (corre el extractor con tu ROM)';
const sp = (n) => datos.especies.findIndex((e) => e?.n === n && e.sel);
const mv = (n) => datos.idMov(n), ob = (n) => datos.idObj(n);
const hab = (en) => datos.habilidades.findIndex((h) => h?.en === en);
const set = (especie, movs, extra = {}) => ({ especie: sp(especie), nivel: 50, movimientos: movs.map(mv), habilidad: 0, objeto: 0, ...extra });
const usa = (i, extra = {}) => ({ tipo: 'mov', i, ...extra });
const textos = (ev) => ev.filter((e) => e.e === 'txt').map((e) => e.t);
const dice = (ev, r) => textos(ev).some((t) => r.test(t));

// Ana contra Beto. habs: la habilidad de cada uno (las de las formas Mega no se pueden elegir de salida)
function duelo(a, b, { semilla = 1, habs = [], ia = false, trucos } = {}) {
  const bt = new Batalla({
    datos, azar: new Azar(semilla), tipo: ia ? 'entrenador' : 'jugadores',
    lados: [{ nombre: 'Ana', equipo: [a].flat() }, { nombre: 'Beto', equipo: [b].flat(), ...(ia ? { ia: true, entrenador: true, trucos } : {}) }],
  });
  bt.iniciar();
  habs.forEach((h, li) => { if (h) bt.activo(li).habilidad = hab(h); });
  return bt;
}
function turno(bt, a0, a1) {
  let r = bt.elegir(0, a0);
  assert.ok(!r.error, r.error);
  if (a1) { r = bt.elegir(1, a1); assert.ok(!r.error, r.error); }
  return r.eventos;
}
// lo que perdió el de un lado con cada golpe del turno
function perdio(ev, li, tenia) {
  return ev.filter((e) => e.e === 'ps' && e.l === li).map((e) => { const d = tenia - e.ps; tenia = e.ps; return d; }).filter((d) => d > 0);
}

// ------------------------------------------------------------ los líderes

for (const region of ['hoenn', 'kanto', 'johto']) {
  const archivo = path.join(APP, 'proyectos', `${region}.json`);
  test(`${region}: los ocho líderes megaevolucionan a uno de los suyos, y además usan la mecánica de su gimnasio`, { skip: sin || (fs.existsSync(archivo) ? false : `falta proyectos/${region}.json`) }, () => {
    const lideres = JSON.parse(fs.readFileSync(archivo, 'utf8')).entrenadores.filter((t) => t.tipo === 'lider').sort((a, b) => a.requiere - b.requiere);
    assert.deepEqual(lideres.map((t) => t.requiere), [0, 1, 2, 3, 4, 5, 6, 7]);
    for (const t of lideres) {
      const m = MEGAS[region][t.clave], suya = t.equipo.filter((s) => s.truco === 'mega');
      assert.deepEqual(suya.map((s) => [datos.especie(s.especie).n, s.objeto]), [[m.de, m.piedra]], `${t.nombre}: su Mega`);
      const forma = datos.especie(suya[0].especie).fc.find((f) => f[0] === 11 && f[2] === ob(m.piedra))?.[1];
      assert.ok(forma, `${t.nombre}: ${m.piedra} es la piedra de ${m.de}`);
      for (const c of ['pokemon', 'pokemon-shiny']) assert.ok(fs.existsSync(path.join(DATOS, c, `${forma}.png`)), `${t.nombre}: la Mega tiene su dibujo (${c})`);
      // en la pelea, tal como la arma el servidor
      const esperadas = new Set(['mega', { 4: 'z', 5: 'tera', 6: 'dinamax' }[t.requiere]].filter(Boolean)), vistas = new Set();
      for (let s = 1; s <= 12 && vistas.size < esperadas.size; s++) {
        const r = equipoDe(datos, { ruta: t.clave, nombre: t.nombre, fuerza: t.requiere + 1, equipo: { sets: t.equipo } }, null);
        const nivel = Math.min(100, t.equipo.at(-1).nivel + 25);
        const mio = ['Snorlax', 'Blissey', 'Swampert', 'Snorlax', 'Blissey', 'Swampert'].map((n) => set(n, n === 'Swampert' ? ['Surf', 'Earthquake'] : ['Body Slam', 'Ice Beam'], { nivel }));
        const bt = new Batalla({ datos, azar: new Azar(s), tipo: 'entrenador', lados: [{ nombre: 'Ana', equipo: mio }, { nombre: t.nombre, equipo: r.sets, ia: true, entrenador: true, trucos: r.trucos, mochila: new Map(r.mochila ?? []) }] });
        let ev = bt.iniciar();
        for (let k = 0; k < 300 && bt.fase !== 'fin'; k++) {
          const q = bt.peticion(0);
          const res = bt.elegir(0, q.tipo === 'cambio' ? { tipo: 'cambio', i: q.equipo.findIndex((x) => x.ok) } : usa(q.movs.findIndex((x) => x.ok)));
          assert.ok(!res.error, res.error);
          ev = res.eventos;
          for (const e of ev) if (e.e === 'forma' && e.l === 1 && e.tipo === 'mega') { assert.equal(e.p.sp, forma); assert.ok(e.p.mega); }
        }
        assert.equal(bt.fase, 'fin', `${t.nombre}: la pelea termina`);
        for (const [k, v] of Object.entries(bt.lados[1].usados)) if (v) vistas.add(k);
      }
      assert.deepEqual([...vistas].sort(), [...esperadas].sort(), `${t.nombre}: lo que llega a usar`);
    }
  });
}

test('la Mega del líder es la última en salir, y antes el que lleva la otra mecánica', { skip: sin }, () => {
  const suyo = [set('Pidgey', ['Tackle']), set('Kangaskhan', ['Body Slam'], { objeto: ob('Kangaskhanite') }), set('Obstagoon', ['Body Slam'], { objeto: ob('Normalium Z') }), set('Meowth', ['Tackle'])];
  const bt = duelo(set('Machamp', ['Low Kick'], { nivel: 100 }), suyo, { ia: true, trucos: { 1: 'mega', 2: 'z' } });
  const salen = [0];
  for (let k = 0; k < 20 && bt.fase !== 'fin'; k++) { turno(bt, usa(0)); if (salen.at(-1) !== bt.lados[1].activo) salen.push(bt.lados[1].activo); }
  assert.deepEqual(salen, [0, 3, 2, 1]);
});

// ------------------------------------------------------------ las habilidades de esas formas

test('Amor Filial: la cría pega después con un cuarto de la fuerza; no con los que ya pegan varias veces ni a varios a la vez', { skip: sin }, () => {
  const bt = duelo(set('Kangaskhan', ['Body Slam', 'Double Hit', 'Seismic Toss'], { objeto: ob('Kangaskhanite') }), set('Snorlax', ['Splash', 'Rest'], { nivel: 100 }), { habs: [null, 'Shell Armor'] });
  const tenia = bt.activo(1).ps, ev = turno(bt, usa(0, { mega: true }), usa(0));
  assert.equal(datos.enHab(bt.activo(0).habilidad), 'Parental Bond');
  assert.ok(dice(ev, /¡Golpeó 2 veces!/));
  const [uno, dos, ...mas] = perdio(ev, 1, tenia);
  assert.equal(mas.length, 0);
  assert.ok(dos / uno > 0.18 && dos / uno < 0.33, `${dos} de ${uno}`);
  const antes = bt.activo(1).ps, doble = turno(bt, usa(1), usa(0));
  assert.equal(perdio(doble, 1, antes).length, 2, 'Doble Golpe sigue pegando dos veces, no cuatro');
  // en dobles, un ataque a los dos de enfrente no se repite; si va a uno solo, sí
  const cuatro = () => new BatallaDoble({ datos, azar: new Azar(3), tipo: 'jugadores', lados: [
    { nombre: 'Ana', equipo: [set('Kangaskhan', ['Rock Slide', 'Body Slam'], { objeto: ob('Kangaskhanite'), nivel: 60 }), set('Snorlax', ['Splash'])] },
    { nombre: 'Beto', equipo: [set('Snorlax', ['Splash'], { nivel: 100 }), set('Snorlax', ['Splash'], { nivel: 100 })] }] });
  for (const [i, veces] of [[0, false], [1, true]]) {
    const bd = cuatro(); bd.iniciar();
    let r = null;
    for (const [li, a] of [[0, usa(i, { mega: true, objetivo: 0 })], [0, usa(0, { objetivo: 0 })], [1, usa(0, { objetivo: 0 })], [1, usa(0, { objetivo: 0 })]]) { r = bd.elegir(li, a); assert.ok(!r.error, r.error); }
    assert.equal(dice(r.eventos, /¡Golpeó 2 veces!/), veces, i ? 'a uno solo' : 'a los dos');
  }
});

test('Piel Dragontina: los de tipo Normal salen de Dragón y con más fuerza', { skip: sin }, () => {
  const bt = duelo(set('Feraligatr', ['Body Slam', 'Liquidation'], { objeto: ob('Feraligite') }), [set('Altaria', ['Splash'], { nivel: 100 }), set('Clefable', ['Splash'], { nivel: 100 })], {});
  assert.ok(dice(turno(bt, usa(0, { mega: true }), usa(0)), /¡Es muy eficaz!/), 'contra un Dragón');
  assert.ok(dice(turno(bt, usa(0), { tipo: 'cambio', i: 1 }), /No afecta/), 'contra un Hada');
  assert.equal(bt.tipoMov(bt.activo(0), datos.mov(mv('Liquidation'))), T.AGUA);
});

test('Turbotaladro: los de contacto atraviesan Protección con un cuarto del daño; los demás no', { skip: sin }, () => {
  const golpe = (i, protege) => {
    const bt = duelo(set('Excadrill', ['Metal Claw', 'Earthquake'], { objeto: ob('Excadrite') }), set('Snorlax', ['Protect', 'Splash'], { nivel: 100 }), { habs: [null, 'Shell Armor'] });
    const tenia = bt.activo(1).ps, ev = turno(bt, usa(i, { mega: true }), usa(protege ? 0 : 1));
    return { ev, dano: perdio(ev, 1, tenia).reduce((a, b) => a + b, 0) };
  };
  const libre = golpe(0, false), contra = golpe(0, true);
  assert.ok(dice(contra.ev, /no pudo protegerse del todo/));
  assert.ok(contra.dano > 0 && contra.dano / libre.dano < 0.33, `${contra.dano} de ${libre.dano}`);
  assert.equal(golpe(1, true).dano, 0, 'Terremoto no es de contacto');
});

test('Aura Protectora: los golpes de contacto le hacen la mitad', { skip: sin }, () => {
  const golpe = (h, mov) => {
    const bt = duelo(set('Snorlax', [mov]), set('Blissey', ['Splash'], { nivel: 100 }), { habs: [null, h] }), tenia = bt.activo(1).ps;
    return perdio(turno(bt, usa(0), usa(0)), 1, tenia)[0];
  };
  const normal = golpe('Healer', 'Body Slam'), con = golpe('Aura Guard', 'Body Slam');
  assert.ok(Math.abs(con - normal / 2) <= 2, `${con} de ${normal}`);
  assert.equal(golpe('Aura Guard', 'Earthquake'), golpe('Healer', 'Earthquake'), 'los que no tocan, igual');
});

test('Salpicante quema a quien le pega, aunque lo debilite', { skip: sin }, () => {
  const mio = () => set('Snorlax', ['Body Slam', 'Splash'], { nivel: 60 }), suyo = (nivel) => set('Scovillain', ['Splash'], { objeto: ob('Scovillainite'), nivel });
  const vive = duelo(mio(), suyo(100));
  turno(vive, usa(1), usa(0, { mega: true }));
  assert.equal(vive.activo(0).estado, null, 'si no le pegan, no quema');
  turno(vive, usa(0), usa(0));
  assert.equal(vive.activo(0).estado, 'que');
  const cae = duelo(mio(), [suyo(5), set('Pidgey', ['Splash'])]);
  turno(cae, usa(0), usa(0, { mega: true }));
  assert.equal(cae.lados[1].equipo[0].ps, 0);
  assert.equal(cae.activo(0).estado, 'que');
});

test('Revés devuelve los PS que le quedaban al caer; Detonación, un cuarto y solo si lo tocan', { skip: sin }, () => {
  const cae = (h, mov) => {
    const bt = duelo(set('Snorlax', [mov], { nivel: 100 }), [set('Victreebel', ['Splash'], { nivel: 20 }), set('Pidgey', ['Splash'])], { habs: [null, h] });
    const quedaba = bt.activo(1).ps, max = bt.activo(0).stats.ps, ev = turno(bt, usa(0), usa(0));
    assert.equal(bt.lados[1].equipo[0].ps, 0);
    return { perdido: max - bt.activo(0).ps, quedaba, max, ev };
  };
  const reves = cae('Innards Out', 'Earthquake');
  assert.equal(reves.perdido, reves.quedaba);
  assert.ok(dice(reves.ev, /Snorlax.* resultó herido!/));
  const toca = cae('Aftermath', 'Body Slam');
  assert.equal(toca.perdido, Math.floor(toca.max / 4));
  assert.equal(cae('Aftermath', 'Earthquake').perdido, 0);
});

test('Sombra Trampa no deja cambiar, y dice por qué; los Fantasma, la Muda Concha y otra Sombra Trampa se libran', { skip: sin }, () => {
  const suyo = [set('Gengar', ['Splash', 'Shadow Ball'], { objeto: ob('Gengarite') }), set('Pidgey', ['Splash'])];
  const contra = (yo) => { const bt = duelo([yo, set('Blissey', ['Splash'])], suyo); turno(bt, usa(0), usa(0, { mega: true })); return bt; };
  const bt = contra(set('Snorlax', ['Splash', 'U-turn']));
  const pide = bt.peticion(0);
  assert.equal(pide.puedeCambiar, false);
  assert.match(pide.noCambia, /^¡Sombra Trampa del? .*Gengar.* impide el cambio!$/);
  assert.equal(bt.elegir(0, { tipo: 'cambio', i: 1 }).error, pide.noCambia);
  assert.equal(bt.peticion(1).noCambia, null, 'a quien la tiene no lo retiene nadie');
  assert.equal(contra(set('Dusclops', ['Night Shade'])).peticion(0).noCambia, null);
  assert.equal(contra(set('Snorlax', ['Splash'], { objeto: ob('Shed Shell') })).peticion(0).noCambia, null);
  assert.equal(contra(set('Wobbuffet', ['Splash'])).peticion(0).noCambia, null);
  // cuando el Gengar se va, se acabó
  turno(bt, usa(0), { tipo: 'cambio', i: 1 });
  assert.equal(bt.peticion(0).noCambia, null);
  assert.ok(!bt.elegir(0, { tipo: 'cambio', i: 1 }).error);
});

test('la megapiedra de quien la usa no se la quitan ni se la cambian; a otro, sí', { skip: sin }, () => {
  const tras = (mov, especie, objeto, mio = 0) => { const bt = duelo(set('Alakazam', [mov], { objeto: mio }), set(especie, ['Splash'], { nivel: 100, objeto: ob(objeto) })); turno(bt, usa(0), usa(0)); return datos.enObj(bt.activo(1).objeto); };
  for (const m of ['Knock Off', 'Thief', 'Trick']) {
    assert.equal(tras(m, 'Kangaskhan', 'Kangaskhanite'), 'Kangaskhanite', m);
    assert.notEqual(tras(m, 'Snorlax', 'Kangaskhanite'), 'Kangaskhanite', `${m}: a un Snorlax no le sirve`);
    assert.notEqual(tras(m, 'Kangaskhan', 'Leftovers'), 'Leftovers', `${m}: los Restos sí`);
  }
  assert.equal(tras('Knock Off', 'Snorlax', 'Normalium Z'), 'Normalium Z', 'ni los cristales Z');
});

// ------------------------------------------------------------ lo que se rompía

test('un entrenador usa Voltiocambio o Ida y Vuelta: acaba el golpe, se retira y sale otro, sin romper la pelea', { skip: sin }, () => {
  for (const mov of ['Volt Switch', 'U-turn']) for (const objeto of [0, ob('Life Orb')]) {
    const bt = duelo(set('Snorlax', ['Splash'], { nivel: 100 }), [set('Emolga', [mov], { objeto }), set('Pidgey', ['Tackle'])], { ia: true });
    const ev = turno(bt, usa(0));
    assert.equal(bt.lados[1].activo, 1, `${mov}: entra el otro`);
    assert.equal(bt.fase, 'elegir');
    assert.equal(bt.lados[1].equipo[0].v, null);
    const t = textos(ev), sale = t.findIndex((x) => /Beto retiró a Emolga/.test(x));
    assert.ok(sale > 0 && /Beto sacó a Pidgey/.test(t[sale + 1]), t.join(' | '));
    if (objeto) assert.ok(t.findIndex((x) => /perdió algo de vida/.test(x)) < sale && t.some((x) => /perdió algo de vida/.test(x)), 'la Vidasfera le cobra antes de irse');
    turno(bt, usa(0)); // y la pelea sigue
  }
  // si la Vidasfera lo tumba, ya no se retira: lo reemplazan al acabar el turno
  const bt = duelo(set('Snorlax', ['Splash'], { nivel: 100 }), [set('Emolga', ['U-turn'], { objeto: ob('Life Orb') }), set('Pidgey', ['Tackle'])], { ia: true });
  bt.activo(1).ps = 1;
  const t = textos(turno(bt, usa(0)));
  assert.ok(!t.some((x) => /retiró/.test(x)) && t.some((x) => /Emolga.* se debilitó/.test(x)), t.join(' | '));
  assert.equal(bt.lados[1].activo, 1);
  // y el jugador sigue eligiendo quién entra
  const mio = duelo([set('Emolga', ['U-turn']), set('Pidgey', ['Tackle']), set('Snorlax', ['Splash'])], set('Snorlax', ['Splash'], { nivel: 100 }), { ia: true });
  turno(mio, usa(0));
  assert.equal(mio.fase, 'pivote');
  assert.equal(mio.peticion(0).tipo, 'cambio');
  turno(mio, { tipo: 'cambio', i: 2 });
  assert.equal(mio.lados[0].activo, 2);
  assert.equal(mio.fase, 'elegir');
});

test('Cola Dragón echa a uno y la Roca del Rey no se queda sin a quién hacer retroceder', { skip: sin }, () => {
  for (let s = 1; s <= 30; s++) {
    const bt = duelo(set('Dragonite', ['Dragon Tail'], { objeto: ob('King’s Rock') }), [set('Snorlax', ['Splash'], { nivel: 100 }), set('Blissey', ['Splash'], { nivel: 100 })], { ia: true, semilla: s });
    turno(bt, usa(0));
    assert.equal(bt.fase, 'elegir');
  }
});

test('si las púas tumban al que entra, se pide otro', { skip: sin }, () => {
  const bt = duelo([set('Pidgey', ['Splash']), set('Snorlax', ['Splash']), set('Blissey', ['Splash'])], set('Snorlax', ['Body Slam'], { nivel: 100 }), { ia: true });
  bt.lados[0].cond.puas = 3;
  bt.lados[0].equipo[1].ps = 1;
  turno(bt, usa(0));
  assert.equal(bt.peticion(0).tipo, 'cambio');
  const ev = turno(bt, { tipo: 'cambio', i: 1 });
  assert.ok(dice(ev, /Las púas dañaron/) && dice(ev, /Snorlax.* se debilitó/));
  const q = bt.peticion(0);
  assert.equal(q.tipo, 'cambio', 'vuelve a preguntar quién sale');
  assert.deepEqual(q.equipo.map((x) => x.ok), [false, false, true]);
  turno(bt, { tipo: 'cambio', i: 2 });
  assert.equal(bt.peticion(0).tipo, 'turno');
});

test('Forcejeo les pega también a los Fantasma', { skip: sin }, () => {
  const bt = duelo(set('Snorlax', ['Splash']), set('Gengar', ['Splash'], { nivel: 100 }));
  bt.activo(0).movs[0].pp = 0;
  const tenia = bt.activo(1).ps, ev = turno(bt, usa(-1), usa(0));
  assert.ok(perdio(ev, 1, tenia)[0] > 0, textos(ev).join(' | '));
});

test('quien sube de nivel dinamaximizado sigue siéndolo y vuelve con sus PS enteros', { skip: sin }, () => {
  const bt = duelo(set('Snorlax', ['Body Slam'], { nivel: 20 }), [set('Magikarp', ['Splash'], { nivel: 60 }), set('Pidgey', ['Splash'], { nivel: 5 })], { ia: true });
  const p = bt.activo(0), antes = p.stats.ps;
  bt.lados[1].equipo[0].ps = 1;
  turno(bt, usa(0, { dinamax: true }));
  assert.ok(p.nivel > 20 && p.dmax > 0, `nivel ${p.nivel}`);
  bt.finDinamax(p);
  assert.ok(Number.isInteger(p.stats.ps) && p.stats.ps > antes && p.ps <= p.stats.ps, `${p.ps}/${p.stats.ps} (a nivel 20 tenía ${antes})`);
});
