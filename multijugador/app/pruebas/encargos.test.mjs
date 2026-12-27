// Quien pide algo a cambio en Kanto y Johto, por el protocolo del navegador: la MILTANK enferma, la CARTA de KENYA, los
// POKéMON que quiere ver BAOBA, el HUEVO RARO, los AYUDANTES del PROF. OAK, las máquinas de bebidas, la niña con sed…
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as espera } from 'node:timers/promises';
import { validarEquipo, curvaDe, Azar } from '../servidor/combate/pokemon.mjs';
import { Batalla } from '../servidor/combate/motor.mjs';
import { expParaNivel } from '../publico/crecimiento.js';
import { regionViva, datos, especie, fuerte } from './regionViva.mjs';

const johto = regionViva('johto'), kanto = regionViva('kanto'), sin = johto.sin || kanto.sin, opciones = { skip: sin, timeout: 30000 };
before(async () => { if (!sin) await Promise.all([johto.abrir(), kanto.abrir()]); });
after(() => { johto.s?.cerrar(); kanto.s?.cerrar(); });
afterEach(async () => { await johto.cerrarTodos(); await kanto.cerrarTodos(); });

const poke = (nombre, nivel, mas = {}) => {
  const sp = especie(nombre);
  return { ...validarEquipo(datos, [{ especie: sp, nivel, exp: expParaNivel(curvaDe(datos.especie(sp)), nivel), movimientos: [...datos.aprende[sp]].slice(0, 2), habilidad: 0, objeto: 0, tera: 0, naturaleza: 0, ivs: Array(6).fill(31), evs: Array(6).fill(0) }]).equipo[0], ...mas };
};

// Alguien que ya hizo la historia hasta ese paso (con él) y vio las escenas sueltas de su camino, menos las que se dicen
async function quien(v, nombre, hasta, menos = /$^/) {
  const c = await v.conectar(nombre), { h } = v, orden = [...h.pasos.keys()], hechos = orden.slice(0, orden.indexOf(hasta) + 1);
  await v.escenasDespues(c, { id: nombre });
  Object.assign(c.j, { cine: null, historiaEspera: null });
  for (const id of hechos) { c.j.historia.hechos.add(id); const g = h.pasos.get(id).gimnasio; if (g) { c.j.proyecto.medallas.add(v.medalla(g)); c.j.proyecto.vencidos.add(`auto-gim-${g}`); } }
  c.j.historia.cap = h.guion.capitulos.find((cap) => cap.pasos.some((p) => !c.j.historia.hechos.has(p.id)))?.n ?? h.guion.capitulos.length;
  for (const e of h.cine.escenas) if (!e.siempre && !menos.test(e.id) && !e.entrega && !e.toma && (!e.desde || h.hecho(c.j, e.desde))) c.j.historia.escenas.add(e.id);
  fuerte(c.j);
  c.j.equipo.length = 3;
  return c;
}
for (const v of [johto, kanto]) v.medalla = (g) => [...v.s.juego.mapas.values()].flatMap((m) => m.npcs ?? []).find((n) => n?.ruta === `auto-gim-${g}`).medalla;
const tengo = (c, en) => c.j.mochila.get(datos.idObj(en)) ?? 0, vio = (c, id) => c.j.historia.escenas.has(id);
// Le habla y devuelve lo que contesta
async function dice(v, c, mapa, npc) { c.cola.length = 0; await v.hablarCon(c, { mapa, npc }); return c.hasta(['dialogo', 'cinematica', 'tienda']); }
async function elige(c, opcion) { c.cola.length = 0; c.enviar({ t: 'historia_seguir', opcion }); return c.hasta('dialogo'); }
async function verla(v, c, mapa, npc, id) { await v.hablarCon(c, npc === undefined ? mapa : { mapa, npc }); return v.seguir(c, () => vio(c, id) && !c.j.cine && !c.j.pelea); }

test('la MILTANK enferma come cinco BAYAS ARANJA; entonces el granjero regala unos RESTOS y vende LECHE MU-MU', opciones, async () => {
  const c = await quien(johto, 'Lola', 'medalla-3'), aranja = datos.idObj('Oran Berry'), { mochila } = johto.s.juego;
  assert.match((await dice(johto, c, '35.48', 1)).textos.at(-1), /no tiene BAYAS ARANJA/);
  await dice(johto, c, '35.49', 2);
  assert.equal(tengo(c, 'Leftovers'), 0, 'todavía no');
  mochila.sumar(c.j, aranja, 6);
  for (let k = 1; k <= 5; k++) {
    await verla(johto, c, '35.48', 1, `j-miltank-${k}`);
    assert.equal(tengo(c, 'Oran Berry'), 6 - k);
  }
  assert.ok(!(await dice(johto, c, '35.48', 1)).id?.startsWith('j-miltank'), 'ya está sana');
  await dice(johto, c, '35.49', 2);
  assert.equal(tengo(c, 'Leftovers'), 1);
  await dice(johto, c, '35.49', 2);
  assert.equal(tengo(c, 'Leftovers'), 1, 'una sola vez');
  c.j.dinero = 1200;
  for (const [quedan, leches] of [[700, 1], [200, 2], [200, 2]]) { // $500 cada una, las veces que quiera
    assert.deepEqual((await dice(johto, c, '35.49', 1)).opciones, ['SÍ', 'NO']);
    await elige(c, 0);
    assert.deepEqual([c.j.dinero, tengo(c, 'Moomoo Milk')], [quedan, leches]);
  }
});

test('KENYA: el SPEAROW con la CARTA se entrega al amigo dormilón, y nunca uno que valga más que el encargo', opciones, async () => {
  const c = await quien(johto, 'Kenia', 'medalla-3', /^j-kenya/), sp = especie('Spearow'), suyo = () => c.j.equipo.find((p) => p.especie === sp);
  await verla(johto, c, '34.49', 1, 'j-kenya');
  assert.equal(suyo()?.nivel, 20);
  suyo().shiny = true;
  assert.equal((await dice(johto, c, '35.37', 3)).t, 'dialogo', 'uno de otros colores no se lo lleva');
  delete suyo().shiny;
  await dice(johto, c, '35.37', 3);
  assert.ok(c.j.cine?.id === 'j-kenya-entrega');
  c.enviar({ t: 'cine_fin' });
  await johto.seguir(c, () => vio(c, 'j-kenya-entrega') && !c.j.cine);
  assert.deepEqual([suyo(), c.j.equipo.length, tengo(c, 'Eviolite')], [undefined, 3, 1]);
  await verla(johto, c, '34.49', 1, 'j-kenya-premio');
  assert.equal(tengo(c, 'HP Up'), 1);
});

test('BAOBA paga por ver cuatro POKéMON raros, de uno en uno', opciones, async () => {
  const c = await quien(johto, 'Bao', 'amphi', /^j-baoba-/);
  assert.match((await dice(johto, c, '35.69', 1)).textos.at(-1), /no puede ser/);
  for (const [k, nombre, paga] of [[1, 'Trapinch', 200000], [2, 'Tropius', 300000], [3, 'Meditite', 400000], [4, 'Bagon', 400000]]) {
    c.j.equipo[2] = poke(nombre, 30);
    c.j.dinero = 5;
    await verla(johto, c, '35.69', 1, `j-baoba-${k}`);
    assert.deepEqual([c.j.dinero, c.j.equipo[2].especie], [5 + paga, especie(nombre)], 'solo lo mira');
  }
});

test('el HUEVO RARO se abre en uno de los siete, y el SHUCKLE trae su BAYA', opciones, async () => {
  const c = await quien(johto, 'Gema', 'medalla-6', /^j-(huevo-raro|shuckle)$/), RAROS = ['Pichu', 'Cleffa', 'Igglybuff', 'Tyrogue', 'Smoochum', 'Elekid', 'Magby'].map(especie);
  const m = await dice(johto, c, '35.42', 2);
  assert.ok(m.t === 'cinematica' && !JSON.stringify(m).includes('{NACE}'));
  c.enviar({ t: 'cine_fin' });
  await johto.seguir(c, () => vio(c, 'j-huevo-raro') && !c.j.cine);
  const nacio = c.j.equipo[3];
  assert.ok(RAROS.includes(nacio.especie) && nacio.nivel === 5, `${nacio.especie}`);
  assert.ok(JSON.stringify(m).includes(datos.especie(nacio.especie).n), 'la escena dice quién nació');
  await verla(johto, c, '34.26', 1, 'j-shuckle');
  assert.deepEqual([c.j.equipo[4].especie, c.j.equipo[4].nivel, c.j.equipo[4].objeto > 0], [especie('Shuckle'), 20, true]);
});

test('el SWINUB de la RUTA HELADA se vuelve MAMOSWINE, pelea y deja su CRISTAL Z', opciones, async () => {
  const c = await quien(johto, 'Nieves', 'archer', /^j-swinub$/);
  assert.match((await dice(johto, c, '34.92', 1)).textos.at(-1), /hambre/);
  johto.s.juego.mochila.sumar(c.j, datos.idObj('Aspear Berry'), 1);
  const antes = new Map(c.j.mochila), visto = await verla(johto, c, '34.92', 1, 'j-swinub');
  assert.ok(visto.includes('pelea'), visto.join(' '));
  assert.equal(tengo(c, 'Aspear Berry'), 0);
  const nuevo = [...c.j.mochila].filter(([id, n]) => n > (antes.get(id) ?? 0)).map(([id]) => datos.enObj(id));
  assert.deepEqual(nuevo, ['Icium Z']);
});

test('ANÍBAL rompe sus rocas antes de pelear', opciones, async () => {
  const c = await quien(johto, 'Fuerza', 'farmacia');
  fuerte(c.j);
  await johto.hablarCon(c, 'auto-gim-5');
  const visto = await johto.seguir(c, () => c.j.proyecto.medallas.has(johto.medalla(5)) && !c.j.pelea);
  assert.ok(visto[0] === 'j-anibal#0' && visto.indexOf('pelea') > 0, visto.join(' '));
});

test('la FAMILIA DE LOS DÍAS solo da lo suyo a quien adivina, y el SR. POKéMON cambia la ESCAMA ROJA', opciones, async () => {
  const c = await quien(johto, 'Semana', 'medalla-7');
  let d = await dice(johto, c, '34.7', 3); // SANTOS
  assert.equal(d.opciones.length, 7);
  assert.match((await elige(c, 0)).textos.at(-1), /No\./);
  assert.equal(tengo(c, 'Spell Tag'), 0);
  await dice(johto, c, '34.7', 3);
  await elige(c, 6);
  assert.equal(tengo(c, 'Spell Tag'), 1);
  d = await dice(johto, c, '34.7', 3);
  assert.ok(!d.opciones?.length && /Nos veremos/.test(d.textos.at(-1)));
  d = await dice(johto, c, '35.36', 1);
  assert.ok(!d.opciones?.length, 'sin la ESCAMA no hay trato');
  c.j.mochila.set(888, 1);
  assert.match((await dice(johto, c, '35.36', 1)).textos[0], /ESCAMA/);
  await elige(c, 0);
  assert.deepEqual([c.j.mochila.get(888) ?? 0, c.j.mochila.get(234)], [0, 1]);
});

test('quien compra MAGIKARP paga más por uno de nivel 100, y no se queda con el último que puede pelear', opciones, async () => {
  const c = await quien(johto, 'Pesca', 'generador'), { dinero } = c.j;
  c.j.equipo = [poke('Magikarp', 9)];
  assert.match((await dice(johto, c, '34.100', 1)).textos.at(-1), /Solo compro MAGIKARP/);
  c.j.equipo.push(poke('Pidgey', 9), poke('Magikarp', 100));
  for (const paga of [100000, 102000]) {
    await johto.hablarCon(c, { mapa: '34.100', npc: 1 });
    await johto.seguir(c, () => c.j.dinero === dinero + paga && !c.j.cine);
  }
  assert.deepEqual(c.j.equipo.map((p) => p.especie), [especie('Pidgey')]);
});

test('CÉSAR vende sus BALLS, pero con la GS BALL en la mano primero habla de ella', opciones, async () => {
  const c = await quien(johto, 'Gs', 'medalla-3', /^j-(gs-ball|ruinas-ho-oh)$/);
  assert.equal((await dice(johto, c, '34.3', 3)).t, 'tienda');
  c.j.historia.escenas.add('j-ruinas-ho-oh');
  await verla(johto, c, '34.3', 3, 'j-gs-ball');
  assert.equal((await dice(johto, c, '34.3', 3)).t, 'tienda');
});

test('los AYUDANTES del PROF. OAK cuentan las especies de KANTO que tienes', opciones, async () => {
  const c = await quien(kanto, 'Ayu', 'medalla-3');
  c.j.dex.atrapados.clear();
  for (const n of ['Mew', 'Bulbasaur', 'Ivysaur', 'Chikorita', 'Treecko']) c.j.dex.atrapados.add(especie(n)); // de KANTO, tres
  assert.deepEqual((await dice(kanto, c, '38.87', 1)).opciones, ['SÍ', 'NO']);
  assert.match((await elige(c, 0)).textos[0], /registrado\s3 especies/);
  assert.equal(c.j.mochila.get(225) ?? 0, 0);
  for (const n of ['Charmander', 'Squirtle', 'Caterpie', 'Weedle', 'Pidgey', 'Rattata', 'Ekans']) c.j.dex.atrapados.add(especie(n));
  await dice(kanto, c, '38.87', 1);
  const d = await elige(c, 0);
  assert.match(d.textos[0], /10 tipos/);
  assert.equal(c.j.mochila.get(225), 1);
  assert.ok(!(await dice(kanto, c, '38.87', 1)).opciones?.length, 'una sola vez');
});

test('las bebidas de la azotea salen de la máquina, y la niña con sed cambia cada una por algo distinto', opciones, async () => {
  const c = await quien(kanto, 'Sed', 'medalla-3');
  assert.ok(!(await dice(kanto, c, '38.40', 2)).opciones?.length, 'sin bebidas');
  c.j.dinero = 900;
  const t = await dice(kanto, c, '38.40', 201);
  assert.deepEqual([t.t, t.venta.map(([id, p]) => [datos.enObj(id), p])], ['tienda', [['Fresh Water', 200], ['Soda Pop', 300], ['Lemonade', 350]]]);
  for (const en of ['Fresh Water', 'Soda Pop', 'Lemonade']) { c.enviar({ t: 'mochila', accion: 'comprar', obj: datos.idObj(en), n: 1 }); await c.hasta('mochila'); }
  assert.deepEqual([c.j.dinero, tengo(c, 'Fresh Water'), tengo(c, 'Soda Pop'), tengo(c, 'Lemonade')], [50, 1, 1, 1]);
  const antes = c.j.mochila.size, dados = new Set();
  for (let quedan = 3; quedan > 0; quedan--) {
    const d = await dice(kanto, c, '38.40', 2);
    assert.equal(d.opciones.length, quedan + 1);
    const tenia = new Set(c.j.mochila.keys());
    await elige(c, 0);
    for (const id of c.j.mochila.keys()) if (!tenia.has(id)) dados.add(id);
  }
  assert.deepEqual([dados.size, c.j.mochila.size, tengo(c, 'Lemonade')], [3, antes, 0]);
  const d = await dice(kanto, c, '38.40', 2);
  assert.ok(!d.opciones?.length && /Ya no tengo tanta sed/.test(d.textos.at(-1)));
});

test('el GUARDA sin dientes y el BONO de la BICI cambian lo que les llevas', opciones, async () => {
  const c = await quien(kanto, 'Cambia', 'medalla-6');
  for (const [mapa, npc, pide, da] of [['38.62', 1, 749, 795], ['38.17', 1, 748, 706]]) {
    c.j.mochila.delete(pide); c.j.mochila.delete(da); c.j.hallazgos.delete(`r:${mapa}#${npc}`);
    await dice(kanto, c, mapa, npc);
    assert.equal(c.j.mochila.get(da) ?? 0, 0, `${mapa}: sin nada a cambio`);
    c.j.mochila.set(pide, 1);
    await dice(kanto, c, mapa, npc);
    assert.deepEqual([c.j.mochila.get(pide) ?? 0, c.j.mochila.get(da)], [0, 1], mapa);
  }
});

test('el ZUMO DE BAYA se bebe a media vida y cura 20 PS', { skip: sin }, () => {
  const b = new Batalla({ datos, azar: new Azar(3), tipo: 'jugadores', lados: [
    { nombre: 'Ana', equipo: [{ ...poke('Shuckle', 20), objeto: datos.idObj('Berry Juice') }] }, { nombre: 'Luis', equipo: [poke('Pidgey', 20)] }] });
  b.iniciar();
  const p = b.activo(0), mitad = Math.floor(p.stats.ps / 2);
  p.ps = mitad + 1; b.ev.length = 0; b.revisarBayas(p);
  assert.deepEqual([p.ps, p.objeto > 0], [mitad + 1, true], 'todavía no');
  p.ps = mitad; b.revisarBayas(p);
  assert.deepEqual([p.ps, p.objeto], [Math.min(p.stats.ps, mitad + 20), 0]);
  assert.match(b.ev.find((e) => e.e === 'txt').t, /bebió/);
});

test('los carros del GIMNASIO de AZALEA te dejan del otro lado, y no te devuelven hasta que vuelves a pisar uno', opciones, async () => {
  const c = await quien(johto, 'Telma', 'proton'), carros = johto.h.cine.escenas.filter((e) => e.id.startsWith('j-carro-')), [x, y] = [6, 39];
  assert.equal(carros.length, 12);
  await johto.pararse(c, '34.1', x, y + 1, 2);
  c.cola.length = 0; c.enviar({ t: 'paso', x, y, dir: 2 });
  const m = await c.hasta('cinematica');
  c.enviar({ t: 'cine_fin' });
  await c.hasta('cine_cierra');
  const fin = johto.h.cine.datos['j-carro-6-39'].guiones[0].at(-1).fin;
  assert.deepEqual([m.id, c.j.x, c.j.y], ['j-carro-6-39#0', fin[0], fin[1]]);
  assert.notDeepEqual([c.j.x, c.j.y], [x, y]);
  await espera(60);
  assert.equal(c.j.cine, null, 'llegó a otro carro y no arranca solo');
});

test('en la CENTRAL ENERGÍA hay dos POKé BALLS que son un ELECTRODE', opciones, async () => {
  const c = await quien(kanto, 'Volta', 'medalla-8', /^k-electrode/), m = kanto.s.juego.mapas.get('36.95');
  for (const [n, x, y] of [[7, 36, 5], [8, 30, 38]]) {
    assert.ok(kanto.s.juego.npcs.en(m, x, y, c.j), `la bola ${n}`);
    const visto = await verla(kanto, c, `electrode-${n}`, undefined, `k-electrode-${n}`);
    assert.ok(visto.includes('pelea'), visto.join(' '));
    assert.ok(!kanto.s.juego.npcs.en(m, x, y, c.j), 'ya no está');
  }
});

test('el TEAM ROCKET aparece al ganar la LIGA: se le gana una vez, da su PIKACHU con gorra y se va', opciones, async () => {
  for (const [v, mapa, n, x, y, id] of [[kanto, '37.67', 17, 51, 12, 'k-trio'], [johto, '34.59', 27, 8, 22, 'j-trio']]) {
    const antes = await quien(v, `Trio${n}`, v === kanto ? 'control' : 'victoria'), m = v.s.juego.mapas.get(mapa), esta = (c) => v.s.juego.npcs.en(m, x, y, c.j);
    assert.ok(!esta(antes), `${mapa}: antes de la LIGA no`);
    const c = await quien(v, `Liga${n}`, 'liga', /-trio-/);
    assert.ok(esta(c), `${mapa}: después sí`);
    await verla(v, c, `trio-${n}`, undefined, id);
    const dado = c.j.equipo[3];
    assert.deepEqual([datos.especie(dado.especie).n, dado.especie === especie('Pikachu'), dado.nivel], ['Pikachu', false, 50]);
    assert.ok(!esta(c) && !v.s.juego.npcs.en(m, x + 1, y, c.j), `${mapa}: se fueron todos`);
  }
});
