// Pruebas del comercio (servidor/mercado.mjs) con un juego de mentira: se desbloquea con la 1.ª medalla y no se
// vuelve a cerrar, publicar saca lo ofrecido de tu cuenta, aceptar cambia todo de una vez (y el pago espera al que
// publicó hasta que entra), retirar devuelve, lo que no cabe espera, las trampas no pasan y todo se guarda con las
// cuentas. Usan datos/combate (si no están, se saltan).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { validarEquipo, curvaDe } from '../servidor/combate/pokemon.mjs';
import { movsPorNivel, MAX_CAJA } from '../servidor/historia.mjs';
import { Mochila } from '../servidor/mochila.mjs';
import { Social } from '../servidor/social.mjs';
import { Cuentas } from '../servidor/cuentas.mjs';
import { Mercado, mejorMedallas, MAX_OFERTAS_CUENTA } from '../servidor/mercado.mjs';
import { esLegendario, ESPERA_MS } from '../servidor/tiendaPk.mjs';
import { expParaNivel } from '../publico/crecimiento.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(AQUI, '..', 'datos', 'combate');
const datos = fs.existsSync(path.join(DIR, 'especies.json')) ? cargarDatos(DIR) : null;
const sin = datos ? false : 'faltan los datos de combate (corre el extractor)';
const especie = (n) => datos.especies.findIndex((e) => e?.sel && e.n === n);
const obj = (en) => datos.idObj(en);

function pk(nombre, nivel) {
  const sp = especie(nombre);
  return validarEquipo(datos, [{
    especie: sp, nivel, exp: expParaNivel(curvaDe(datos.especie(sp)), nivel), movimientos: movsPorNivel(datos, sp, nivel),
    habilidad: 0, objeto: 0, tera: 0, naturaleza: 0, ivs: Array(6).fill(10), evs: Array(6).fill(0),
  }]).equipo[0];
}

// Un juego de mentira con lo que usa el comercio (la mochila y el intercambio de verdad)
function armar(cuentas = null) {
  const juego = {
    jugadores: new Map(),
    enviar: (j, m) => j.recibidos.push(m),
    error: (j, codigo, texto) => j.recibidos.push({ t: 'error', codigo, texto }),
    log: () => {},
    enHistoria: (j) => Boolean(j.cuenta && j.enHistoria !== false),
    historiaDe: (j) => (j.cuenta ? { activa: () => true, guardarEquipo: (x) => { x.cuenta.equipo = x.equipo; x.cuenta.caja = x.caja; } } : null),
    cuentas,
  };
  juego.mochila = new Mochila(juego, datos);
  juego.social = new Social(juego, cuentas, datos);
  juego.mercado = new Mercado(juego, cuentas, datos);
  let id = 1;
  juego.entra = (nombre, { equipo = [], caja = [], mochila = {}, dinero = 3000, medallas = 3 } = {}) => {
    const cuenta = { nombre, proyectos: { hoenn: { medallas: Array.from({ length: medallas }, (_, k) => `M${k}`) } } };
    const j = {
      id: id++, nombre, cuenta, equipo, caja, dinero, recibidos: [], dex: { vistos: new Set(), atrapados: new Set() },
      mochila: new Map(Object.entries(mochila).map(([en, n]) => [obj(en), n])),
    };
    juego.jugadores.set(j.id, j);
    juego.mercado.alEntrar(j);
    return j;
  };
  juego.sale = (j) => { juego.mercado.alSalir(j); juego.jugadores.delete(j.id); };
  return juego;
}

const ultimo = (j, t) => j.recibidos.filter((m) => m.t === t).at(-1);
const ultimoError = (j) => ultimo(j, 'error')?.texto ?? '';

test('comercio: se abre con la 1.ª medalla de cualquier región y ya no se cierra', { skip: sin }, () => {
  const g = armar();
  const j = g.entra('Ana', { equipo: [pk('Zigzagoon', 5)], medallas: 0 });
  g.mercado.mensaje(j, { t: 'mercado' });
  const m = ultimo(j, 'mercado');
  assert.equal(m.abierto, false);
  assert.equal(m.medallas, 0);
  assert.equal(m.ofertas, undefined, 'cerrado no se ven las ofertas');
  g.mercado.mensaje(j, { t: 'mercado_publicar', da: { pk: [{ de: 'equipo', i: 0 }] }, pide: { dinero: 100 } });
  assert.match(ultimoError(j), /1\.ª medalla.*llevas 0/);
  // Mayab (historia.medallas) o cualquier proyecto cuentan; la mejor región manda
  assert.equal(mejorMedallas({ historia: { medallas: [1, 2, 3] }, proyectos: { kanto: { medallas: ['a'] } } }), 3);
  j.cuenta.proyectos.johto = { medallas: ['a'] };
  g.mercado.alGanarMedalla(j);
  assert.equal(j.cuenta.mercado, true);
  assert.match(ultimo(j, 'aviso').texto, /se abrió el COMERCIO/);
  j.cuenta.proyectos = {}; // aunque ya no las tuviera (otra región), sigue abierto
  g.mercado.mensaje(j, { t: 'mercado' });
  assert.equal(ultimo(j, 'mercado').abierto, true);
  assert.equal(ultimo(j, 'mercado').activo, true);
  // sin la historia (invitado o región sin historia) se ve, pero no se comercia
  j.enHistoria = false;
  g.mercado.mensaje(j, { t: 'mercado' });
  assert.equal(ultimo(j, 'mercado').activo, false);
  assert.equal(ultimo(j, 'mercado').tuyo, undefined);
});

test('comercio: publicar saca lo ofrecido, aceptar cambia todo y el pago espera al que publicó', { skip: sin }, () => {
  const g = armar();
  const ana = g.entra('Ana', { equipo: [pk('Zigzagoon', 5), pk('Wurmple', 4)], mochila: { Potion: 5, 'Super Potion': 2 }, dinero: 2000 });
  // trampas: dejar el equipo vacío, objetos clave o MT, más de lo que tienes, dinero por dinero, nada a cambio
  const intentos = [
    [{ pk: [{ de: 'equipo', i: 0 }, { de: 'equipo', i: 1 }] }, { dinero: 10 }, /al menos uno/],
    [{ pk: [{ de: 'equipo', i: 0 }, { de: 'equipo', i: 0 }] }, { dinero: 10 }, /no están/],
    [{ pk: [{ de: 'caja', i: 0 }] }, { dinero: 10 }, /no están/],
    [{ obj: [[obj('Potion'), 6]] }, { dinero: 10 }, /tantos/],
    [{ obj: [[obj('Mega Ring'), 1]] }, { dinero: 10 }, /no se puede ofrecer/],
    [{ obj: [[obj('TM01'), 1]] }, { dinero: 10 }, /no se puede ofrecer/],
    [{ dinero: 5000 }, { obj: [[obj('Potion'), 1]] }, /tanto dinero/],
    [{ dinero: 100 }, { dinero: 200 }, /Dinero por dinero/],
    [{ obj: [[obj('Potion'), 1]] }, {}, /a cambio/],
    [{ obj: [[obj('Potion'), 1]] }, { pk: [{ sp: 99999, nv: 5 }] }, /no vale/],
  ];
  for (const [da, pide, error] of intentos) {
    g.mercado.mensaje(ana, { t: 'mercado_publicar', da, pide });
    assert.match(ultimoError(ana), error, JSON.stringify(da));
  }
  assert.equal(g.mercado.ofertas.size, 0);
  // Ana ofrece su Wurmple, 3 Pociones y 500 $ por un Pikachu de nivel 10 o más y 1000 $
  g.mercado.mensaje(ana, {
    t: 'mercado_publicar',
    da: { pk: [{ de: 'equipo', i: 1 }], obj: [[obj('Potion'), 3]], dinero: 500 },
    pide: { pk: [{ sp: especie('Pikachu'), nv: 10 }], dinero: 1000 },
  });
  assert.equal(g.mercado.ofertas.size, 1, ultimoError(ana));
  assert.deepEqual(ana.equipo.map((s) => datos.nombreEspecie(s.especie)), ['Zigzagoon']);
  assert.equal(ana.mochila.get(obj('Potion')), 2);
  assert.equal(ana.dinero, 1500);
  assert.equal(ana.cuenta.dinero, 1500, 'se guarda en la cuenta');
  const [oferta] = g.mercado.ofertas.values();
  g.sale(ana); // Ana se va: el pago la esperará

  const beto = g.entra('Beto', { equipo: [pk('Torchic', 8)], caja: [pk('Pikachu', 9), pk('Pikachu', 12), pk('Raichu', 30)], dinero: 1200 });
  g.mercado.mensaje(beto, { t: 'mercado' });
  const visto = ultimo(beto, 'mercado');
  assert.equal(visto.ofertas.length, 1);
  assert.equal(visto.ofertas[0].mia, false);
  assert.equal(visto.tuyo.caja.length, 3);
  // no pasa: otra especie, nivel bajo, sin elegir
  g.mercado.mensaje(beto, { t: 'mercado_aceptar', id: oferta.id, pk: [{ de: 'caja', i: 2 }] });
  assert.match(ultimoError(beto), /Piden Pikachu, no Raichu/);
  g.mercado.mensaje(beto, { t: 'mercado_aceptar', id: oferta.id, pk: [{ de: 'caja', i: 0 }] });
  assert.match(ultimoError(beto), /nivel 10 o más/);
  g.mercado.mensaje(beto, { t: 'mercado_aceptar', id: oferta.id, pk: [] });
  assert.match(ultimoError(beto), /tuyo por cada uno/);
  g.mercado.mensaje(beto, { t: 'mercado_aceptar', id: 'ffffffffffff', pk: [] });
  assert.match(ultimoError(beto), /ya no está/);
  // sí: el Pikachu de nivel 12 de su caja
  g.mercado.mensaje(beto, { t: 'mercado_aceptar', id: oferta.id, pk: [{ de: 'caja', i: 1 }] });
  assert.equal(g.mercado.ofertas.size, 0, ultimoError(beto));
  assert.deepEqual(beto.equipo.map((s) => datos.nombreEspecie(s.especie)), ['Torchic', 'Wurmple']);
  assert.deepEqual(beto.caja.map((s) => s.nivel), [9, 30]);
  assert.equal(beto.mochila.get(obj('Potion')), 3);
  assert.equal(beto.dinero, 1200 - 1000 + 500);
  assert.ok(beto.dex.atrapados.has(especie('Wurmple')));
  assert.match(ultimo(beto, 'aviso').texto, /Trato hecho con Ana/);
  // a Ana le espera el pago: al entrar lo recibe
  assert.equal(g.mercado.entregas.get('ana').length, 2);
  const ana2 = g.entra('Ana', { equipo: ana.equipo, caja: [], mochila: { Potion: 2 }, dinero: 1500 });
  assert.equal(g.mercado.entregas.has('ana'), false);
  assert.deepEqual(ana2.equipo.map((s) => [datos.nombreEspecie(s.especie), s.nivel]), [['Zigzagoon', 5], ['Pikachu', 12]]);
  assert.equal(ana2.dinero, 2500);
  assert.match(ultimo(ana2, 'aviso').texto, /recibiste Pikachu de Beto, 1000\$/);
  g.mercado.mensaje(ana2, { t: 'mercado' });
  assert.match(ultimo(ana2, 'mercado').historial[0].texto, /Beto aceptó tu oferta/);
});

test('comercio: retirar devuelve, no aceptas lo tuyo, el límite de ofertas, los que evolucionan y lo que no cabe', { skip: sin }, () => {
  const g = armar();
  const caro = g.entra('Caro', { equipo: [pk('Zigzagoon', 5), pk('Kadabra', 20)], mochila: { Potion: 9 }, dinero: 900 });
  g.mercado.mensaje(caro, { t: 'mercado_publicar', da: { pk: [{ de: 'equipo', i: 1 }] }, pide: { obj: [[obj('Potion'), 1]] } });
  const [kadabra] = g.mercado.ofertas.values();
  g.mercado.mensaje(caro, { t: 'mercado_aceptar', id: kadabra.id, pk: [] });
  assert.match(ultimoError(caro), /tu propia oferta/);
  // el límite por cuenta
  for (let i = 1; i < MAX_OFERTAS_CUENTA; i++) g.mercado.mensaje(caro, { t: 'mercado_publicar', da: { obj: [[obj('Potion'), 1]] }, pide: { dinero: 50 } });
  assert.equal(g.mercado.ofertas.size, MAX_OFERTAS_CUENTA);
  g.mercado.mensaje(caro, { t: 'mercado_publicar', da: { obj: [[obj('Potion'), 1]] }, pide: { dinero: 50 } });
  assert.match(ultimoError(caro), /Ya tienes/);
  // retirar: vuelve en el acto (está conectada)
  const unaPocion = [...g.mercado.ofertas.values()].find((o) => o.da.obj.length);
  const antes = caro.mochila.get(obj('Potion'));
  g.mercado.mensaje(caro, { t: 'mercado_retirar', id: unaPocion.id });
  assert.equal(caro.mochila.get(obj('Potion')), antes + 1);
  g.mercado.mensaje(caro, { t: 'mercado_retirar', id: unaPocion.id });
  assert.match(ultimoError(caro), /ya no está/);
  // a Dani, con el equipo y la caja llenos, no le cabe el Kadabra
  const llena = Array.from({ length: MAX_CAJA }, () => pk('Zigzagoon', 2));
  const dani = g.entra('Dani', { equipo: Array.from({ length: 6 }, () => pk('Zigzagoon', 3)), caja: llena, mochila: { Potion: 1 } });
  g.mercado.mensaje(dani, { t: 'mercado_aceptar', id: kadabra.id, pk: [] });
  assert.match(ultimoError(dani), /No te caben más Pokémon/);
  assert.equal(dani.mochila.get(obj('Potion')), 1, 'no se tocó nada');
  // con lugar: el Kadabra llega... y evoluciona por el intercambio
  dani.caja = [];
  g.mercado.mensaje(dani, { t: 'mercado_aceptar', id: kadabra.id, pk: [] });
  assert.equal(datos.nombreEspecie(dani.caja.at(-1).especie), 'Alakazam', ultimoError(dani));
  assert.match(ultimo(dani, 'aviso').texto, /evolucionó a Alakazam/);
  assert.equal(dani.mochila.has(obj('Potion')), false);
  // la Poción de pago le llega a Caro (conectada) en el acto
  assert.equal(caro.mochila.get(obj('Potion')), antes + 2);
  // un pago que no cabe se queda por recoger hasta que haya lugar
  caro.dinero = 999990;
  g.mercado.porRecoger('caro', { dinero: 100 }, 'Prueba');
  assert.equal(caro.dinero, 999999);
  assert.equal(g.mercado.entregas.get('caro')[0].dinero, 91);
});

test('comercio: las ofertas y lo por recoger se guardan con las cuentas y se revisan al leerlos', { skip: sin }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mercado-'));
  const archivo = path.join(dir, 'cuentas.json');
  try {
    const c1 = new Cuentas({ archivo });
    const g = armar(c1);
    const eva = g.entra('Eva', { equipo: [pk('Zigzagoon', 5), pk('Ralts', 7)], mochila: { Potion: 4 } });
    g.mercado.mensaje(eva, { t: 'mercado_publicar', da: { pk: [{ de: 'equipo', i: 1 }], obj: [[obj('Potion'), 2]] }, pide: { dinero: 300 } });
    g.mercado.porRecoger('nadie', { dinero: 50 }, 'Prueba');
    g.mercado.guardar();
    c1.escribir();
    const guardado = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    assert.equal(guardado.mercado.ofertas.length, 1);
    // alguien mete a mano una oferta tramposa y una entrega rota
    guardado.mercado.ofertas.push({ id: 'zzz', de: 'x', da: { dinero: 5 }, pide: { dinero: 5 } });
    guardado.mercado.ofertas.push({ id: 'aaaaaaaaaaaa', de: 'x', da: { pk: [{ especie: 99999, nivel: 500 }] }, pide: { pk: [{ sp: -1 }] } });
    guardado.mercado.entregas.nadie.push({ dinero: -5 }, { obj: [obj('Mega Ring'), 1] });
    fs.writeFileSync(archivo, JSON.stringify(guardado));
    const g2 = armar(new Cuentas({ archivo }));
    assert.equal(g2.mercado.ofertas.size, 1);
    const [o] = g2.mercado.ofertas.values();
    assert.equal(datos.nombreEspecie(o.da.pk[0].especie), 'Ralts');
    assert.deepEqual(o.da.obj, [[obj('Potion'), 2]]);
    assert.deepEqual(g2.mercado.entregas.get('nadie'), [{ dinero: 50, de: 'Prueba' }]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- la tienda de 5 Pokémon y el GTS (servidor/tiendaPk.mjs)

const num = (sp) => datos.especie(sp).num;

test('tienda: 5 distintos sin legendarios, uno solo de cada uno, y cada hora llegan otros', { skip: sin }, () => {
  const g = armar(), { tienda } = g.mercado;
  const ana = g.entra('Ana', { equipo: [pk('Mudkip', 20)], dinero: 999999 }), beto = g.entra('Beto', { equipo: [pk('Mudkip', 20)], dinero: 999999 });
  g.mercado.mensaje(ana, { t: 'mercado' });
  const e = ultimo(ana, 'mercado').tienda;
  assert.equal(e.lista.length, 5);
  assert.equal(new Set(e.lista.map((x) => num(x.set.especie))).size, 5);
  assert.equal(ESPERA_MS, 3600000);
  assert.ok(e.faltan > ESPERA_MS - 5000 && e.faltan <= ESPERA_MS);
  g.mercado.mensaje(ana, { t: 'mercado_comprar', lote: e.lote, i: 2 });
  assert.equal(ana.dinero, 999999 - e.lista[2].precio);
  assert.deepEqual(ana.equipo.at(-1), e.lista[2].set);
  assert.ok(ana.dex.atrapados.has(e.lista[2].set.especie));
  g.mercado.mensaje(beto, { t: 'mercado_comprar', lote: e.lote, i: 2 });
  assert.match(ultimoError(beto), /ya lo compró Ana/);
  assert.equal(beto.equipo.length, 1);
  beto.dinero = 10;
  g.mercado.mensaje(beto, { t: 'mercado_comprar', lote: e.lote, i: 0 });
  assert.match(ultimoError(beto), /No te alcanza/);
  beto.dinero = 999999; beto.equipo = Array(6).fill(pk('Mudkip', 20)); beto.caja = Array(MAX_CAJA).fill(pk('Mudkip', 5));
  g.mercado.mensaje(beto, { t: 'mercado_comprar', lote: e.lote, i: 0 });
  assert.match(ultimoError(beto), /No te caben/);
  for (const i of [-1, 5, '0', 1.5]) { g.mercado.mensaje(ana, { t: 'mercado_comprar', lote: e.lote, i }); assert.match(ultimoError(ana), /ya no está/); }
  // se guarda tal cual, y al pasar una hora llegan otros (lo del lote viejo ya no vale)
  const igual = new Mercado(g, { mercado: JSON.parse(JSON.stringify({ tienda: tienda.paraGuardar() })), guardar() {} }, datos).tienda;
  assert.deepEqual([igual.hasta, igual.lista], [tienda.hasta, tienda.lista]);
  tienda.hasta = Date.now() - 1;
  g.mercado.mensaje(ana, { t: 'mercado_comprar', lote: e.lote, i: 1 });
  assert.match(ultimoError(ana), /llegaron otros/);
  assert.ok(tienda.lista.every((x) => !x.vendido));
  // sin medallas no
  const novato = g.entra('Novato', { equipo: [pk('Mudkip', 5)], medallas: 0 });
  g.mercado.mensaje(novato, { t: 'mercado_comprar', lote: tienda.hasta, i: 0 });
  assert.match(ultimoError(novato), /medalla/);
});

test('tienda: en muchas tandas, ni un legendario, niveles posibles, precios sensatos y algún shiny', { skip: sin }, () => {
  const { tienda } = armar().mercado, vistos = [];
  for (let k = 0; k < 200; k++) { tienda.hasta = 0; tienda.alDia(); vistos.push(...tienda.lista); }
  for (const { set, precio } of vistos) {
    assert.equal(esLegendario(num(set.especie)), false, datos.nombreEspecie(set.especie));
    assert.ok(set.nivel >= tienda.nivelMinimo(set.especie), `${datos.nombreEspecie(set.especie)} ${set.nivel}`);
    assert.ok(precio >= 500 && precio <= 999999);
  }
  const shiny = vistos.filter((x) => x.set.shiny).length;
  assert.ok(shiny >= 1 && shiny < 60, `${shiny} shiny de ${vistos.length}`);
  assert.ok(new Set(vistos.map((x) => num(x.set.especie))).size > 400);
  assert.equal(tienda.nivelMinimo(especie('Charizard')), 36);
  assert.ok(tienda.precio(pk('Garchomp', 50)) > 5 * tienda.precio(pk('Magikarp', 50)));
  for (const n of ['Mewtwo', 'Rayquaza', 'Mew', 'Miraidon']) assert.equal(esLegendario(num(especie(n))), true, n);
});

test('GTS: das uno y llega otro parecido, una vez por hora', { skip: sin }, () => {
  const g = armar();
  const j = g.entra('Ana', { equipo: [pk('Mudkip', 20), { ...pk('Garchomp', 60), objeto: obj('Leftovers') }], caja: [pk('Mewtwo', 70), pk('Magikarp', 9)] });
  g.mercado.mensaje(j, { t: 'mercado' });
  const dar = (de, i, s = j[de][i]) => g.mercado.mensaje(j, { t: 'mercado_gts', de, i, sp: s?.especie, nv: s?.nivel });
  dar('caja', 0);
  assert.match(ultimoError(j), /legendario/);
  dar('equipo', 0, j.equipo[1]);
  assert.match(ultimoError(j), /elígelo otra vez/, 'si cambió de lugar no se da otro sin querer');
  dar('equipo', 1);
  assert.equal(j.equipo.length, 2);
  const [, llego] = j.equipo;
  assert.notEqual(num(llego.especie), num(especie('Garchomp')));
  assert.equal(llego.nivel, 60);
  assert.equal(j.mochila.get(obj('Leftovers')), 1, 'lo que llevaba vuelve a la mochila');
  assert.equal(ultimo(j, 'mercado').gts.recibio.especie, llego.especie);
  assert.ok(ultimo(j, 'mercado').gts.faltan > ESPERA_MS - 5000);
  assert.deepEqual(ultimo(j, 'mercado').gts.recibio.ivs, llego.ivs);
  const anterior = { cuenta: { gts: { hasta: Date.now() + 4.5 * ESPERA_MS } } };
  const restante = g.mercado.tienda.espera(anterior);
  assert.ok(restante <= 1800000 && restante > 1795000);
  anterior.cuenta.gts.hasta -= ESPERA_MS;
  assert.equal(g.mercado.tienda.espera(anterior), 0);
  dar('caja', 1);
  assert.match(ultimoError(j), /Todavía no/);
  assert.equal(j.caja.length, 2);
  j.cuenta.gts.hasta = Date.now() - 1;
  dar('caja', 1);
  assert.equal(j.caja.length, 2);
  assert.notEqual(j.caja[1].especie, especie('Magikarp'));
});

test('GTS: lo bueno trae bueno (especie, IV y shiny) y nunca legendarios ni niveles imposibles', { skip: sin }, () => {
  const { tienda } = armar().mercado, media = (l) => l.reduce((a, b) => a + b, 0) / l.length;
  const cien = (s) => Array.from({ length: 300 }, () => tienda.cambioPor(s));
  const flojos = cien({ ...pk('Zigzagoon', 5), ivs: Array(6).fill(4) }), buenos = cien({ ...pk('Garchomp', 70), ivs: Array(6).fill(31), shiny: true });
  const vale = (l) => media(l.map((s) => tienda.vale(s.especie))), ivs = (l) => media(l.flatMap((s) => s.ivs)), shiny = (l) => l.filter((s) => s.shiny).length;
  assert.ok(vale(flojos) < 300 && vale(buenos) > 540, `${vale(flojos)} ${vale(buenos)}`);
  assert.ok(ivs(buenos) > ivs(flojos) + 6, `${ivs(flojos)} ${ivs(buenos)}`);
  assert.ok(shiny(buenos) > 40 && shiny(flojos) < 15, `${shiny(buenos)} ${shiny(flojos)}`);
  for (const s of [...flojos, ...buenos]) assert.ok(!esLegendario(num(s.especie)) && s.nivel >= tienda.nivelMinimo(s.especie));
});
