// El CASINO (servidor/casino.mjs, publico/casinoReglas.js): el MONEDERO, comprar fichas, las máquinas y los premios. Lo que
// devuelven las máquinas se cuenta entero (todas las paradas). Lo demás se juega en los mapas de la ROM (si no están datos/, se salta).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CASINOS, MAX_FICHAS, RODILLOS, FIGURAS, PAGOS, RULETA_CASILLAS, maquinaDe, pagoTragaperras, pagoRuleta, apuestaValida, figuraEn,
} from '../publico/casinoReglas.js';
import { Casino, PREMIOS } from '../servidor/casino.mjs';
import { MAX_DINERO, Mochila } from '../servidor/mochila.mjs';
import { esLegendario } from '../servidor/tiendaPk.mjs';
import { PAGO_FICHA, VENTA_FICHAS } from '../publico/casinoReglas.js';
import { DIRECCIONES, puedePisar } from '../publico/reglas.js';
import { regionViva, datos } from './regionViva.mjs';

test('tragaperras: más fichas, más líneas, y premios triples', () => {
  assert.equal(PAGOS.length, FIGURAS.length);
  const vuelve = [1, 2, 3].map((apuesta) => {
    let total = 0, n = 0;
    for (let a = 0; a < RODILLOS[0].length; a++) for (let b = 0; b < RODILLOS[1].length; b++) for (let c = 0; c < RODILLOS[2].length; c++) { total += pagoTragaperras([a, b, c], apuesta).gana; n++; }
    return total / n / apuesta;
  });
  assert.ok(vuelve[0] < vuelve[1] && vuelve[1] < vuelve[2], vuelve.join(' '));
  assert.ok(vuelve[2] > 2.8 && vuelve[2] < 2.85, `con 3 fichas devuelve ${vuelve[2]}`);
  const sietes = RODILLOS.map((r) => r.indexOf(0));
  assert.deepEqual([0, 1, 2].map((r) => figuraEn(r, sietes[r], 0)), [0, 0, 0]);
  assert.ok(pagoTragaperras(sietes, 1).gana >= PAGOS[0]);
  assert.equal(pagoTragaperras(sietes, 0).gana, 0);
});

test('ruleta: las tres apuestas valen lo mismo a la larga y solo se apuesta a lo que hay', () => {
  for (const [a, n] of [['casilla', 12], ['pokemon', 4], ['color', 3]]) for (let k = 0; k < n; k++) {
    let total = 0;
    for (let sale = 0; sale < RULETA_CASILLAS; sale++) total += pagoRuleta(sale, a, k, 1);
    assert.equal(total, 2 * RULETA_CASILLAS, `${a} ${k}`);
  }
  assert.equal(pagoRuleta(6, 'pokemon', 2, 10), 80); // 6 = verde (1) y SKITTY (2)
  assert.equal(pagoRuleta(6, 'color', 1, 10), 60);
  assert.equal(pagoRuleta(6, 'casilla', 5, 10), 0);
  for (const [a, k] of [['casilla', 12], ['color', 3], ['pokemon', -1], ['constructor', 0], ['casilla', 1.5]]) assert.equal(apuestaValida(a, k), false);
});

for (const [region, sala, medallasDe] of [['hoenn', '10.3', '10.4'], ['kanto', '38.49', '38.52'], ['johto', '34.73', null]]) {
  const v = regionViva(region);
  test(`casino de ${region}`, { skip: v.sin }, async (t) => {
    await v.abrir();
    t.after(async () => { await v.cerrarTodos?.(); await v.s?.cerrar?.(); });
    const { s, h } = v, c = await v.conectar(`Fichas${region}`), { j } = c, casino = s.juego.casino, mapa = s.juego.mapas.get(sala);
    const quien = (m, npc) => v.hablarCon(c, { mapa: m, npc });
    if (h.eventos) { h.eventos.enEscena = () => false; h.eventos.rescate = () => false; } // (sin la escena del principio)
    h.puedeEntrar = () => true;
    Object.assign(j, { historiaEspera: null, cine: null, escena: null });
    c.enviar({ t: 'casino', accion: 'fichas', k: 0 });
    assert.equal((await c.hasta('error')).codigo, 'casino', 'fuera del casino no');

    // Sin MONEDERO, lo que dice la ROM; el MONEDERO te lo dan ahí al lado
    await quien(sala, CASINOS[sala].fichas);
    assert.match((await c.hasta('dialogo')).textos.join(' '), /MONEDERO/);
    if (medallasDe) {
      await quien(medallasDe, medallasDe === '10.4' ? 1 : 4);
      await v.seguir(c, () => casino.tieneMonedero(j));
    } else s.juego.mochila.regalar(j, casino.monedero, 1);
    assert.ok(casino.tieneMonedero(j));

    // Comprar
    j.dinero = 11500;
    await quien(sala, CASINOS[sala].fichas);
    assert.equal((await c.hasta('casino')).abrir, 'fichas');
    c.enviar({ t: 'casino', accion: 'fichas', k: 1 });
    assert.equal((await c.hasta('casino')).fichas, 500);
    assert.equal(j.dinero, 1500);
    c.enviar({ t: 'casino', accion: 'fichas', k: 1 });
    assert.match((await c.hasta('casino')).nota, /dinero/);
    assert.equal(casino.cuenta(j).fichas, 500);

    c.enviar({ t: 'casino', accion: 'cobrar', n: 50 });
    assert.equal((await c.hasta('casino')).fichas, 450);
    assert.equal(j.cuenta.dinero, 1500 + 50 * PAGO_FICHA);
    c.enviar({ t: 'casino', accion: 'fichas', k: 0 });
    assert.equal((await c.hasta('casino')).fichas, 500);

    // Las máquinas: cada una desde donde se mira
    const vistas = new Set();
    for (const k of mapa.carteles) for (const dir of [1, 2, 3, 4]) {
      const x = k.x - DIRECCIONES[dir][0], y = k.y - DIRECCIONES[dir][1];
      if (!puedePisar(mapa, x, y, 0) || s.juego.npcs.en(mapa, x, y, j)) continue;
      const q = maquinaDe(mapa, x, y, dir);
      if (!q || vistas.has(q.juego)) continue;
      vistas.add(q.juego);
      await v.pararse(c, sala, x, y, dir);
      c.enviar({ t: 'casino', accion: 'maquina' });
      assert.equal((await c.hasta('casino')).abrir, q.juego);
    }
    assert.deepEqual([...vistas].sort(), region === 'kanto' ? ['tragaperras'] : ['ruleta', 'tragaperras']);

    // Jugar: lo que sale lo dice el servidor
    const sietes = RODILLOS.map((r) => r.indexOf(0)), cola = [...sietes];
    casino.azar = () => cola.shift();
    c.enviar({ t: 'casino', accion: 'tragaperras', apuesta: 1 });
    let m = await c.hasta('casino');
    assert.deepEqual(m.giro.paradas, sietes);
    assert.equal(m.fichas, 499 + m.giro.gana);
    c.enviar({ t: 'casino', accion: 'tragaperras', apuesta: 1 }); // seguido: no cuenta
    c.enviar({ t: 'casino', accion: 'tragaperras', apuesta: 7 });
    assert.equal((await c.hasta('error')).codigo, 'mensaje_malo');
    assert.equal(casino.cuenta(j).fichas, m.fichas);
    j.casinoListo = 0;
    casino.azar = () => 6;
    c.enviar({ t: 'casino', accion: 'ruleta', apuesta: 10, a: 'color', k: 1 });
    const antes = m.fichas;
    m = await c.hasta('casino');
    assert.deepEqual([m.ruleta, m.fichas], [{ sale: 6, gana: 60 }, antes + 50]);
    j.casinoListo = 0;
    casino.cuenta(j).fichas = 2;
    c.enviar({ t: 'casino', accion: 'tragaperras', apuesta: 3 });
    assert.match((await c.hasta('casino')).nota, /alcanzan/);

    // El primer turno de cada mostrador incluye su primer premio clásico.
    let ahora = 0;
    casino.ahora = () => ahora;
    // Los premios: existen, se pagan y no se repiten las MT
    casino.cuenta(j).fichas = MAX_FICHAS;
    const donde = region === 'kanto' ? '38.50' : sala;
    for (const [npc, cual] of Object.entries(CASINOS[donde].premios)) {
      await quien(donde, Number(npc));
      m = await c.hasta('casino');
      assert.equal(m.abrir, 'premios');
      assert.equal(m.premios.length, 8);
      for (const [k, nivel] of [18, 25, 35].entries()) {
        const set = m.premios[k].set;
        assert.equal(set.nivel, nivel);
        assert.ok(set.ivs.filter(v => v === 31).length >= 1 + k);
      }
      assert.ok(m.lote.startsWith(cual + '-'));
      assert.ok(m.restante > 0 && m.restante <= 3600000);
      for (const p of m.premios) assert.ok(p.poke ? datos.especie(p.poke)?.sel : datos.objetos[p.obj], JSON.stringify(p));
      casino.cuenta(j).fichas = MAX_FICHAS;
      const i = 6, teniaObj = j.mochila.get(m.premios[i].obj) ?? 0, eran = j.equipo.length;
      c.enviar({ t: 'casino', accion: 'premio', i, lote: m.lote });
      const tras = await c.hasta('casino');
      assert.equal(tras.fichas, MAX_FICHAS - m.premios[i].precio);
      if (m.premios[i].poke) assert.deepEqual([j.equipo.length, j.equipo.at(-1).especie, j.equipo.at(-1).nivel], [eran + 1, m.premios[i].poke, m.premios[i].nivel]);
      else assert.equal(j.mochila.get(m.premios[i].obj), teniaObj + 1);
      if (/^MT/.test(m.premios[i].nombre)) {
        c.enviar({ t: 'casino', accion: 'premio', i, lote: m.lote });
        assert.match((await c.hasta('casino')).nota, /ya la tienes/);
      }
      c.enviar({ t: 'casino', accion: 'premio', i: 99, lote: m.lote });
      assert.equal((await c.hasta('error')).codigo, 'mensaje_malo');
    }

    const anterior = casino.cuenta(j).fichas;
    ahora = 3600000;
    c.enviar({ t: 'casino', accion: 'premio', i: 0, lote: m.lote });
    const nuevo = await c.hasta('casino');
    assert.notEqual(nuevo.lote, m.lote);
    assert.notEqual(nuevo.premios[0].poke, m.premios[0].poke);
    assert.equal(nuevo.fichas, anterior);
    c.enviar({ t: 'casino', accion: 'actualizar' });
    const actualizado = await c.hasta('casino');
    assert.deepEqual(actualizado.premios, nuevo.premios);
    assert.equal(actualizado.lote, nuevo.lote);
    const tesoro = nuevo.premios[3], cuantos = j.mochila.get(tesoro.obj) ?? 0;
    c.enviar({ t: 'casino', accion: 'premio', i: 3, lote: nuevo.lote });
    assert.equal((await c.hasta('casino')).fichas, anterior - tesoro.precio);
    assert.equal(j.mochila.get(tesoro.obj), cuantos + 1);
    const saldo = j.dinero;
    j.tienda = { mapa: j.mapa, hasta: Date.now() + 60000 };
    s.juego.mochila.vender(j, tesoro.obj, 1);
    j.tienda = null;
    assert.equal(j.dinero, saldo + tesoro.venta);
    assert.equal(j.mochila.get(tesoro.obj) ?? 0, cuantos);
    const equipo = j.equipo.length;
    c.enviar({ t: 'casino', accion: 'premio', i: 0, lote: nuevo.lote });
    assert.equal((await c.hasta('casino')).fichas, anterior - tesoro.precio - nuevo.premios[0].precio);
    assert.equal(j.equipo.length, equipo + 1);
    assert.deepEqual(j.equipo.at(-1), nuevo.premios[0].set);
    j.tienda = { mapa: j.mapa, hasta: Date.now() + 60000 };
    for (const [moneda, valor] of [['Relic Copper', 1000], ['Relic Silver', 5000], ['Relic Gold', 10000]]) {
      const id = datos.idObj(moneda), antes = j.dinero;
      j.mochila.set(id, 2);
      s.juego.mochila.vender(j, id, 2);
      assert.equal(j.dinero, antes + valor * 2);
      assert.equal(j.mochila.get(id) ?? 0, 0);
    }
    j.tienda = null;

    // Quien te regala unas fichas, una sola vez
    for (const [npc, n] of Object.entries(CASINOS[sala].regalan ?? {})) {
      casino.cuenta(j).fichas = 0;
      for (const total of [n, n]) { await quien(sala, Number(npc)); await c.hasta('dialogo'); assert.equal(casino.cuenta(j).fichas, total); }
    }
    assert.equal(j.cuenta.casino.fichas, casino.cuenta(j).fichas, 'se guarda en la cuenta');
  });
}

test('caja: cantidades inválidas, saldo insuficiente y tope de dinero no consumen fichas', () => {
  const j = { cuenta: { casino: { fichas: 51 } }, dinero: MAX_DINERO - PAGO_FICHA };
  const casino = new Casino({ enviar() {}, mochila: { pagar(o, n) { o.dinero += n; } } });
  for (const n of [0, -1, 1.1, '1', 52, 2, Infinity, null]) casino.cobrar(j, n);
  assert.deepEqual([j.dinero, casino.cuenta(j).fichas], [MAX_DINERO - PAGO_FICHA, 51]);
  casino.cobrar(j, 1);
  assert.deepEqual([j.dinero, casino.cuenta(j).fichas], [MAX_DINERO, 50]);
});

test('cada hora, Pokémon sin legendarios y tesoros vendibles sin arbitraje', { skip: !datos }, () => {
  const mochila = new Mochila({}, datos), casino = new Casino({ mochila }, datos);
  const compra = Math.min(...VENTA_FICHAS.map(([n, precio]) => precio / n));
  for (const cual of Object.keys(PREMIOS)) for (let hora = 0; hora < 48; hora++) {
    const lista = casino.lista(cual, hora);
    assert.equal(lista.length, 8);
    for (const p of lista) if (p.obj) assert.ok(!['Rare Candy', 'Bottle Cap', 'Destiny Knot'].includes(datos.enObj(p.obj)));
    assert.deepEqual(lista.slice(0, 3).map(p => p.perfectos), [1, 2, 3]);
    assert.ok(lista.slice(3, 6).every(p => p.venta > 0 && p.venta <= 12500));
    assert.ok(lista.every(p => p.precio <= MAX_FICHAS));
    assert.deepEqual(lista, casino.lista(cual, hora));
    assert.equal(lista.filter(p => p.venta).length, 3);
    assert.ok(lista.filter(p => p.poke).length >= 3);
    for (const p of lista) {
      if (p.poke) assert.ok(!esLegendario(datos.especie(p.poke).num));
      if (p.venta) {
        assert.ok(mochila.vendible(p.obj));
        assert.equal(p.venta, Math.floor(datos.precio(p.obj) / 2));
        assert.ok(p.venta > p.precio * PAGO_FICHA && p.venta < p.precio * compra);
      }
    }
    const otros = casino.lista(cual, hora + 1);
    assert.ok(lista.every(p => !otros.some(q => q.nombre === p.nombre)));
  }
});
