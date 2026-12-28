// Pruebas del crecimiento (naturalezas, IV/EV, fórmula de características, experiencia) y de la mochila
// contra salvajes (captura, medicinas, experiencia, niveles y evolución al ganar).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  NATURALEZAS, efectoNaturaleza, describirNaturaleza, calcularStats, expParaNivel, nivelPorExp, expValida,
  expGanada, sumarEvs, ivsValidos, evsValidos,
} from '../publico/crecimiento.js';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { Batalla } from '../servidor/combate/motor.mjs';
import { Azar } from '../servidor/combate/pokemon.mjs';
import { listaMochila, tiradaCaptura } from '../servidor/combate/objetos.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const datos = cargarDatos(path.join(AQUI, '..', 'datos', 'combate'));
const sin = datos ? false : 'faltan datos/combate (corre el extractor con tu ROM)';
const sp = (n) => datos.especies.findIndex((e) => e?.n === n && e.sel);
const mv = (n) => datos.idMov(n);
const ob = (n) => datos.idObj(n);
const set = (especie, movs, extra = {}) => ({ especie: sp(especie), nivel: 50, movimientos: movs.map(mv), habilidad: 0, objeto: 0, ...extra });

function salvaje(a, b, semilla = 1) {
  const bt = new Batalla({
    datos, azar: new Azar(semilla), tipo: 'salvaje',
    lados: [{ nombre: 'Ana', equipo: a }, { nombre: 'Beto', equipo: b, ia: true, salvaje: true }],
  });
  bt.iniciar();
  return bt;
}
const textos = (ev) => ev.filter((e) => e.e === 'txt').map((e) => e.t);

// ------------------------------------------------------------------ fórmulas puras

test('naturalezas: 25, cinco neutras, y la Firme sube Ataque y baja Ataque Especial', () => {
  assert.equal(NATURALEZAS.length, 25);
  assert.equal(NATURALEZAS.filter((_, n) => efectoNaturaleza(n) === null).length, 5);
  assert.deepEqual(efectoNaturaleza(3), { sube: 1, baja: 3 }); // Firme
  assert.deepEqual(efectoNaturaleza(10), { sube: 5, baja: 1 }); // Miedosa: +Vel −Ata
  assert.equal(describirNaturaleza(15), 'Modesta (+AtE −Ata)');
  assert.equal(describirNaturaleza(12), 'Seria (neutra)');
  assert.equal(efectoNaturaleza(25), null);
});

test('características: fórmula del juego con IV, EV y naturaleza', () => {
  // Garchomp 108/130/95/80/85/102, nivel 100, Firme, 31 IV, 252 EV en Ataque
  const g = calcularStats([108, 130, 95, 80, 85, 102], 100, [31, 31, 31, 31, 31, 31], [0, 252, 0, 0, 4, 252], 3);
  assert.equal(g.ps, 357);
  assert.equal(g.at, 394);
  assert.equal(g.ae, 176); // 196 × 0,9
  assert.equal(g.ve, 303);
  // Shedinja siempre tiene 1 PS
  assert.equal(calcularStats([1, 90, 45, 30, 30, 40], 50).ps, 1);
  // a nivel 50 sin EV ni naturaleza: Pikachu 35/55/40/50/50/90
  assert.deepEqual(calcularStats([35, 55, 40, 50, 50, 90], 50, [31, 31, 31, 31, 31, 31], [0, 0, 0, 0, 0, 0], 12),
    { ps: 110, at: 75, df: 60, ae: 70, de: 70, ve: 110 });
});

test('IV y EV: límites 31, 252 y 510', () => {
  assert.ok(ivsValidos([0, 31, 15, 31, 31, 31]));
  assert.ok(!ivsValidos([0, 32, 15, 31, 31, 31]));
  assert.ok(!ivsValidos([0, 31, 15]));
  assert.ok(evsValidos([252, 252, 6, 0, 0, 0]));
  assert.ok(!evsValidos([252, 252, 7, 0, 0, 0]));
  assert.ok(!evsValidos([253, 0, 0, 0, 0, 0]));
  assert.ok(!evsValidos([0, 0, 0, 0, 0, 1.5]));
  // sumar sin pasarse
  assert.deepEqual(sumarEvs([250, 0, 0, 0, 0, 0], [3, 0, 0, 0, 0, 2]), [252, 0, 0, 0, 0, 2]);
  assert.deepEqual(sumarEvs([252, 252, 5, 0, 0, 0], [0, 0, 0, 3, 0, 0]), [252, 252, 5, 1, 0, 0]);
  const entrada = [0, 0, 0, 0, 0, 0];
  sumarEvs(entrada, [1, 1, 1, 1, 1, 1]);
  assert.deepEqual(entrada, [0, 0, 0, 0, 0, 0], 'no toca la entrada');
});

test('experiencia: curvas, nivel por experiencia y la fórmula escalada', () => {
  assert.equal(expParaNivel(3, 100), 1059860); // media lenta
  assert.equal(expParaNivel(0, 100), 1000000);
  assert.equal(expParaNivel(1, 100), 600000); // errática
  assert.equal(expParaNivel(2, 100), 1640000); // fluctuante
  assert.equal(expParaNivel(4, 100), 800000);
  assert.equal(expParaNivel(5, 100), 1250000);
  assert.equal(expParaNivel(3, 1), 0);
  for (const c of [0, 1, 2, 3, 4, 5]) {
    for (let n = 2; n <= 100; n++) assert.ok(expParaNivel(c, n) > expParaNivel(c, n - 1), `curva ${c} sube en ${n}`);
    assert.equal(nivelPorExp(c, expParaNivel(c, 37)), 37);
    assert.equal(nivelPorExp(c, expParaNivel(c, 38) - 1), 37);
  }
  assert.ok(expValida(3, 5, 135));
  assert.ok(!expValida(3, 5, 134));
  assert.ok(!expValida(3, 5, 179 + 1000));
  assert.ok(expValida(3, 100, 1059860));
  assert.ok(!expValida(3, 100, 1059861));
  const igual = expGanada({ base: 100, nivelRival: 20, nivel: 20 });
  assert.ok(expGanada({ base: 100, nivelRival: 20, nivel: 10 }) > igual, 'más si el tuyo es de menos nivel');
  assert.equal(expGanada({ base: 100, nivelRival: 20, nivel: 20, participo: false }), Math.floor(igual / 2));
  assert.equal(expGanada({ base: 100, nivelRival: 20, nivel: 20, entrenador: true }), Math.floor((igual * 3) / 2));
  assert.equal(expGanada({ base: 'x', nivelRival: 20, nivel: 20 }), 0);
});

// ------------------------------------------------------------------ mochila contra salvajes

test('mochila: balls y medicinas del juego, solo contra salvajes', { skip: sin }, () => {
  const lista = listaMochila(datos);
  assert.ok(lista.some((o) => o.en === 'Poké Ball' && o.clase === 'ball'));
  assert.ok(lista.some((o) => o.en === 'Potion' && o.clase === 'medicina'));
  const bt = salvaje([set('Pikachu', ['Thunderbolt'])], [set('Zigzagoon', ['Tackle'])]);
  assert.ok(bt.peticion(0).mochila?.length > 0);
  const jug = new Batalla({
    datos, azar: new Azar(1), tipo: 'jugadores',
    lados: [{ nombre: 'Ana', equipo: [set('Pikachu', ['Thunderbolt'])] }, { nombre: 'Beto', equipo: [set('Zigzagoon', ['Tackle'])] }],
  });
  jug.iniciar();
  assert.ok(!jug.peticion(0).mochila);
  assert.ok(jug.elegir(0, { tipo: 'objeto', obj: ob('Poké Ball') }).error);
});

test('Master Ball: atrapa siempre y el atrapado sale sin EV ni objeto', { skip: sin }, () => {
  const bt = salvaje([set('Pikachu', ['Thunderbolt'])], [set('Zigzagoon', ['Tackle'], { objeto: ob('Oran Berry') || 0 })]);
  const r = bt.elegir(0, { tipo: 'objeto', obj: ob('Master Ball') });
  assert.ok(!r.error, r.error);
  const ball = r.eventos.find((e) => e.e === 'ball');
  assert.deepEqual([ball.n, ball.ok], [3, true]);
  assert.ok(r.eventos.some((e) => e.e === 'fin' && e.motivo === 'captura' && e.g === 0));
  assert.ok(textos(r.eventos).some((t) => /atrapado/.test(t)));
  const c = bt.lados[0].capturado;
  assert.equal(c.especie, sp('Zigzagoon'));
  assert.equal(c.objeto, 0);
  assert.deepEqual(c.evs, [0, 0, 0, 0, 0, 0]);
  assert.ok(Number.isInteger(c.naturaleza) && c.ivs.length === 6);
});

test('captura: con poca vida y dormido es más fácil; equipo lleno no deja lanzar', { skip: sin }, () => {
  const bt = salvaje([set('Pikachu', ['Thunderbolt'])], [set('Zigzagoon', ['Tackle'])]);
  const z = bt.activo(1);
  let sano = 0, debil = 0;
  for (let k = 0; k < 400; k++) if (tiradaCaptura(bt, 'Poké Ball', z).ok) sano++;
  z.ps = 1; z.estado = 'dor';
  for (let k = 0; k < 400; k++) if (tiradaCaptura(bt, 'Poké Ball', z).ok) debil++;
  assert.ok(debil > sano, `${debil} > ${sano}`);
  const lleno = salvaje(Array.from({ length: 6 }, () => set('Pikachu', ['Thunderbolt'])), [set('Zigzagoon', ['Tackle'])]);
  assert.match(lleno.elegir(0, { tipo: 'objeto', obj: ob('Poké Ball') }).error, /lleno/);
});

test('Poción: cura al elegido; sin efecto o sin elegir no se gasta el turno', { skip: sin }, () => {
  const bt = salvaje([set('Pikachu', ['Thunderbolt']), set('Lapras', ['Surf'])], [set('Zigzagoon', ['Growl'])]);
  assert.ok(bt.elegir(0, { tipo: 'objeto', obj: ob('Potion'), i: 0 }).error, 'con la vida llena no tiene efecto');
  assert.ok(bt.elegir(0, { tipo: 'objeto', obj: ob('Potion') }).error, 'hay que decir a quién');
  assert.ok(bt.elegir(0, { tipo: 'objeto', obj: ob('Revive'), i: 0 }).error, 'no está debilitado');
  const p = bt.lados[0].equipo[0];
  p.ps = 10;
  const r = bt.elegir(0, { tipo: 'objeto', obj: ob('Potion'), i: 0 });
  assert.ok(!r.error, r.error);
  assert.equal(p.ps, 30);
  assert.ok(textos(r.eventos).some((t) => /recuperó 20 PS/.test(t)));
});

test('la experiencia de los que no pelearon llega en un solo mensaje', { skip: sin }, () => {
  const gana = (niveles) => {
    const bt = salvaje([set('Charmander', ['Scratch'], { nivel: 50 }), ...niveles.map((nivel, i) => set(['Pikachu', 'Bulbasaur', 'Squirtle'][i], ['Tackle'], { nivel }))], [set('Magikarp', ['Splash'], { nivel: 40 })]);
    bt.activo(1).ps = 1;
    const antes = bt.lados[0].equipo.map((p) => p.exp), r = bt.elegir(0, { tipo: 'mov', i: 0 });
    assert.ok(!r.error, r.error);
    return { bt, tx: textos(r.eventos), ganadas: bt.lados[0].equipo.map((p, i) => p.exp - antes[i]) };
  };
  // del mismo nivel: la misma cantidad para todos
  const a = gana([60, 60, 60]);
  assert.deepEqual(a.tx.filter((t) => /experiencia/.test(t)), [`¡Charmander ganó ${a.ganadas[0]} puntos de experiencia!`, `¡El resto del equipo ganó ${a.ganadas[1]} puntos de experiencia!`]);
  assert.ok(a.ganadas.slice(1).every((n) => n === a.ganadas[1] && n > 0));
  // de niveles distintos: de cuánto a cuánto; y los que subieron, también juntos
  const b = gana([8, 9, 90]), resto = b.ganadas.slice(1);
  assert.equal(b.tx.filter((t) => /experiencia/.test(t)).length, 2);
  assert.ok(b.tx.includes(`¡El resto del equipo ganó de ${Math.min(...resto)} a ${Math.max(...resto)} puntos de experiencia!`), b.tx.join('\n'));
  const [, pk, bu, sq] = b.bt.lados[0].equipo;
  assert.ok(pk.nivel > 8 && bu.nivel > 9 && sq.nivel === 90 && pk.subio && bu.subio);
  assert.deepEqual(b.tx.filter((t) => /subi/i.test(t)), [`¡Subieron de nivel Pikachu (${pk.nivel}) y Bulbasaur (${bu.nivel})!`]);
  // si solo queda uno, con su nombre
  const c = gana([60]);
  assert.ok(c.tx.includes(`¡Pikachu ganó ${c.ganadas[1]} puntos de experiencia!`));
});

test('ganar a un salvaje: experiencia, EV, niveles, movimiento nuevo y evolución', { skip: sin }, () => {
  // Charmander nivel 15 (curva media lenta) contra un Magikarp de nivel 40 con 1 PS
  const bt = salvaje([set('Charmander', ['Scratch'], { nivel: 15 }), set('Pikachu', ['Thunderbolt'], { nivel: 15 })], [set('Magikarp', ['Splash'], { nivel: 40 })]);
  bt.activo(1).ps = 1;
  const r = bt.elegir(0, { tipo: 'mov', i: 0 });
  assert.ok(!r.error, r.error);
  const tx = textos(r.eventos);
  assert.ok(r.eventos.some((e) => e.e === 'fin' && e.motivo === 'debilitados' && e.g === 0));
  assert.ok(tx.some((t) => /Charmander ganó \d+ puntos de experiencia/.test(t)), tx.join('\n'));
  assert.ok(tx.some((t) => /subió al nivel 16/.test(t)));
  // la evolución se pregunta al terminar (evoluciones.test.mjs): sale de la pelea siendo el mismo
  assert.ok(!tx.some((t) => /evolucion/i.test(t)));
  assert.deepEqual(bt.lados[0].equipo.map((p) => p.subio), [true, bt.lados[0].equipo[1].nivel > 15]);
  const [ch, pk] = bt.equipoFinal(0);
  assert.equal(ch.especie, sp('Charmander'));
  assert.ok(ch.nivel >= 16);
  assert.ok(expValida(3, ch.nivel, ch.exp), 'la experiencia cuadra con el nivel');
  const yMagikarp = datos.especie(sp('Magikarp')).y;
  assert.deepEqual(ch.evs, yMagikarp, 'EV de Magikarp (Velocidad)');
  assert.deepEqual(pk.evs, [0, 0, 0, 0, 0, 0], 'el que no peleó conserva sus EV');
  // el que no peleó gana la mitad
  const gCh = Number(tx.find((t) => /Charmander ganó/.test(t)).match(/ganó (\d+)/)[1]);
  const gPk = Number(tx.find((t) => /Pikachu ganó/.test(t)).match(/ganó (\d+)/)[1]);
  assert.equal(gPk, Math.floor(gCh / 2));
  // al vencer se vio al rival
  assert.deepEqual(bt.vistas(0), [sp('Magikarp')]);
});
