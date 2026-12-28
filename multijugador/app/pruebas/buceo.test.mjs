// BUCEO (publico/reglas.js, servidor/mo.mjs, herramientas/buceo.mjs) y las placas en BRAILLE de la CÁMARA SELLADA y las
// ruinas de los REGI (servidor/acertijos.mjs). Necesita datos/.
import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { regionViva, leerJson, fuerte, especie, datos } from './regionViva.mjs';
import { prepararMapa, bucearEn, cabeBuceando, conBici, salvajesEn, puedePisar, DIRECCIONES, MOS } from '../publico/reglas.js';
import { recorrerRegion } from '../herramientas/alcance.mjs';
import { LETRAS_BRAILLE } from '../publico/braille.js';
import { validarEquipo } from '../servidor/combate/pokemon.mjs';

const viva = regionViva('hoenn'), { sin } = viva;
const MARES = { '0.20': '0.55', '0.39': '0.50', '0.40': '0.56', '0.41': '0.51', '0.42': '0.52', '0.43': '0.53', '0.44': '0.54' };
const SIN_HONDAS = new Set(['0.20', '0.40', '0.44']);
const mapa = (id) => prepararMapa(leerJson('datos', 'mapas', `${id}.json`));
const celdas = (m) => Array.from({ length: m.ancho * m.alto }, (_, k) => [k % m.ancho, Math.floor(k / m.ancho)]);

test('los mares de Hoenn van uno encima del otro, y de todo lo que se baja se vuelve a subir', { skip: sin }, () => {
  assert.ok(MOS.includes('buceo'));
  for (const [arriba, abajo] of Object.entries(MARES)) {
    const a = mapa(arriba), b = mapa(abajo);
    assert.ok(b.sumergido && !conBici(b) && b.sube.a === arriba, abajo);
    if (SIN_HONDAS.has(arriba)) { assert.ok(!a.bucea, `${arriba}: ahí no hay agua honda (solo sale con KYOGRE)`); continue; }
    assert.equal(a.bucea.a, abajo);
    const bajan = celdas(a).filter(([x, y]) => bucearEn(a, x, y)), caben = bajan.filter(([x, y]) => cabeBuceando(b, x, y));
    assert.ok(bajan.length > 20 && caben.length / bajan.length > 0.9, `${arriba}: ${caben.length} de ${bajan.length}`);
    for (const [x, y] of caben) if (bucearEn(b, x, y)) assert.ok(cabeBuceando(a, x, y), `${abajo} ${x},${y}: sale donde bajó`);
  }
  for (const [id, a, x, y] of [['0.7', '24.5', 9, 6], ['0.49', '24.69', 8, 6], ['24.27', '24.26', 6, 5], ['24.58', '24.64', 17, 4], ['24.71', '24.70', 12, 44]]) {
    const m = mapa(id), k = celdas(m).find(([p, q]) => bucearEn(m, p, q));
    assert.deepEqual(bucearEn(m, ...k), { a, x, y }, id);
    assert.ok(cabeBuceando(mapa(a), x, y), `${id} -> ${a}`);
  }
  const m = mapa('24.70'); // en la entrada se sale a la CÁMARA SELLADA; en lo demás, a la RUTA 134
  assert.deepEqual(bucearEn(m, 12, 44), { a: '24.71', x: 10, y: 19 });
  assert.deepEqual(bucearEn(m, 10, 37), { a: '0.49', x: 60, y: 31 });
  assert.ok(cabeBuceando(mapa('24.71'), 10, 19) && cabeBuceando(mapa('0.49'), 60, 31));
});

test('en el fondo los salvajes salen en las algas', { skip: sin }, () => {
  for (const id of ['0.50', '0.51']) {
    const m = mapa(id), con = celdas(m).filter(([x, y]) => salvajesEn(m, x, y)), libres = celdas(m).filter(([x, y]) => cabeBuceando(m, x, y));
    assert.ok(con.length > 50 && con.length < libres.length, `${id}: ${con.length} de ${libres.length}`);
  }
});

test('con SURF, CASCADA y BUCEO se llega a la CÁMARA SELLADA y a la bodega de la NAO ABANDONADA', { skip: sin }, () => {
  const { mapas: total } = leerJson('datos', 'indice.json'), mapas = new Map(Object.keys(total).filter((id) => total[id].region === 'hoenn').map((id) => [id, mapa(id)]));
  const inicio = ['0.9', ...celdas(mapas.get('0.9')).find(([x, y]) => (mapas.get('0.9').celdas[y * mapas.get('0.9').ancho + x] ?? 99) === 3)];
  const con = (buceo) => recorrerRegion(mapas, inicio, () => false, { surf: true, cascada: true, bici: true, buceo });
  const llega = con(true), sinel = con(false);
  for (const id of ['24.69', '24.70', '24.71', '24.72', '24.60', '24.64', ...Object.keys(MARES).filter((a) => !SIN_HONDAS.has(a)).map((a) => MARES[a])]) {
    assert.ok(llega.get(id)?.size > 0, `no se llega a ${id}`);
    assert.ok(!sinel.get(id)?.size, `a ${id} se llega sin BUCEO`);
  }
});

test('las placas usan letras que se pueden dibujar', { skip: sin }, () => {
  const letras = new Set(LETRAS_BRAILLE.values()), textos = ['24.71', '24.72', '24.6', '24.67', '24.68'].flatMap((id) => mapa(id).acertijo.placas.map((p) => p.texto));
  assert.equal(textos.length, 11 + 7 + 3);
  for (const t of textos) for (const c of t.replaceAll('\n', '')) assert.ok(letras.has(c), `${c} en ${t}`);
  assert.ok(textos.every((t) => t.split('\n').every((l) => l.length <= 24)));
});

const espera = (ms = 60) => new Promise((ok) => setTimeout(ok, ms));
const miembro = (nombre, movs = []) => {
  const sp = especie(nombre), ids = movs.map((m) => datos.idMov(m));
  const p = validarEquipo(datos, [{ especie: sp, nivel: 60, movimientos: [...datos.aprende[sp]].slice(0, 1), habilidad: 0, objeto: 0, tera: 0, naturaleza: 0, ivs: Array(6).fill(31), evs: Array(6).fill(0) }]).equipo[0];
  return Object.assign(p, ids.length ? { movimientos: ids } : {});
};
async function jugador(nombre) {
  const c = await viva.conectar(nombre), { j } = c;
  viva.h.puedeEntrar = () => true;
  if (viva.h.eventos) viva.h.eventos.enEscena = () => false;
  Object.assign(j, { cine: null, historiaEspera: null });
  fuerte(j);
  viva.s.juego.entrenadores.medallas = () => [1, 2, 3, 4, 5, 6, 7, 8];
  const dice = async () => (await c.hasta('dialogo')).textos.join(' ');
  const lleva = async (id, x, y, dir = 2) => { assert.ok(viva.s.juego.teletransportar(j, id, x, y, dir), `${id} ${x},${y}`); Object.assign(j, { cine: null, historiaEspera: null }); await c.hasta('viaje'); };
  return { c, j, dice, lleva };
}
const abre = !sin;
if (abre) after(async () => { await viva.cerrarTodos?.(); await viva.s?.cerrar?.(); });

test('con el servidor: se baja y se sube', { skip: sin }, async () => {
  await viva.abrir();
  const { c, j, dice, lleva } = await jugador('Marina'), m = viva.s.juego.mapas.get('0.42');
  const [x, y] = celdas(m).find(([a, b]) => bucearEn(m, a, b) && cabeBuceando(viva.s.juego.mapas.get('0.52'), a, b) && bucearEn(viva.s.juego.mapas.get('0.52'), a, b) && !viva.s.juego.npcs.en(m, a, b));
  await lleva('0.42', x, y);
  assert.equal(j.surf, true);
  const { entrenadores } = viva.s.juego, conTodas = entrenadores.medallas;
  entrenadores.medallas = () => [1, 2, 3, 4, 5, 6];
  c.enviar({ t: 'bucear' });
  assert.match(await dice(), /necesitas 7 medallas \(tienes 6\)/);
  entrenadores.medallas = conTodas; // con la medalla basta: nadie del equipo sabe BUCEO
  assert.equal(viva.s.juego.mo.quien(j, 'buceo'), null);
  c.enviar({ t: 'bucear' });
  assert.match(await dice(), /usar BUCEO/);
  c.enviar({ t: 'historia_seguir', opcion: 1 });
  await espera();
  assert.equal(j.mapa, '0.42', 'dijo que no');
  c.enviar({ t: 'buscar' }); // con A sin nada enfrente también
  assert.match(await dice(), /usar BUCEO/);
  c.enviar({ t: 'historia_seguir', opcion: 0 });
  const v = await c.hasta('viaje');
  assert.deepEqual([v.mapa, v.x, v.y, v.surf], ['0.52', x, y, undefined]);
  c.enviar({ t: 'bici', montar: true });
  assert.equal((await c.hasta('bici')).montado, false);
  const b = viva.s.juego.mapas.get('0.52'), [tx, ty] = celdas(b).find(([p, q]) => cabeBuceando(b, p, q) && b.tapadasSet.has(q * b.ancho + p));
  await lleva('0.52', tx, ty);
  c.enviar({ t: 'bucear' });
  assert.match(await dice(), /techo de roca/);
  await lleva('0.52', x, y);
  j.equipo[0] = miembro('Pikachu'); // sin BUCEO no te quedas abajo
  c.enviar({ t: 'bucear' });
  assert.match(await dice(), /salir a la superficie/);
  c.enviar({ t: 'historia_seguir', opcion: 0 });
  assert.equal((await c.hasta('viaje')).mapa, '0.42');
  assert.equal(j.surf, true);
  await lleva('0.9', ...celdas(viva.s.juego.mapas.get('0.9')).find(([p, q]) => (viva.s.juego.mapas.get('0.9').celdas[q * viva.s.juego.mapas.get('0.9').ancho + p] ?? 99) === 3));
  c.enviar({ t: 'bucear' });
  assert.match((await c.hasta('aviso')).texto, /no se puede bucear/);
});

test('con el servidor: el evento de los REGI, de la CÁMARA SELLADA a las tres ruinas', { skip: sin }, async () => {
  const { c, j, dice, lleva } = await jugador('Regina'), a = viva.s.juego.acertijos, { h } = viva, hecho = Object.getPrototypeOf(h).hecho.bind(h);
  const sigue = (opcion = 0) => c.enviar({ t: 'historia_seguir', opcion });
  const lee = async () => { c.enviar({ t: 'buscar' }); const m = await c.hasta('dialogo'); assert.equal(m.braille, true); sigue(); return m.textos[0]; };
  assert.equal(h.cerrados.get('24.6').paso, 'a:228');
  // la pared del fondo se abre con EXCAVAR
  await lleva('24.71', 10, 3);
  assert.ok(viva.s.juego.mapaDe(j).celdas[2 * 21 + 10] >> 4, 'está cerrada');
  assert.equal(await lee(), 'CAVA AHORA.');
  assert.match(await dice(), /Quizá un POKéMON que sepa/);
  j.equipo[0] = miembro('Sandslash', ['Dig', 'Rock Smash', 'Flash']);
  await lee();
  assert.match(await dice(), /SANDSLASH sabe EXCAVAR/);
  sigue();
  assert.match(await dice(), /usó EXCAVAR/);
  assert.equal(viva.s.juego.mapaDe(j).celdas[2 * 21 + 10] >> 4, 0, 'se abrió');
  assert.ok(j.cuenta.acertijosHechos.includes(0xAC7));
  // WAILORD el primero y RELICANTH el último
  await lleva('24.72', 10, 5);
  j.equipo = [miembro('Relicanth'), miembro('Sandslash', ['Dig', 'Rock Smash', 'Flash']), miembro('Wailord')];
  assert.match(await lee(), /PRIMERO/);
  await espera();
  assert.equal(hecho(j, 'a:228'), false);
  j.equipo.reverse();
  await lee();
  assert.match(await dice(), /una puerta se hubiera\s+abierto/);
  assert.equal(hecho(j, 'a:228'), true);
  // REGIROCK: dos a la izquierda, dos abajo y GOLPE ROCA
  const cerrada = () => viva.s.juego.mapaDe(j).celdas[20 * 17 + 8] >> 4 !== 0;
  await lleva('24.6', 8, 21);
  assert.ok(cerrada());
  assert.match(await lee(), /GOLPE ROCA/);
  await lleva('24.6', 6, 23, 1);
  c.enviar({ t: 'buscar' });
  assert.match(await dice(), /GOLPE ROCA/);
  sigue();
  assert.match(await dice(), /usó/);
  assert.ok(!cerrada());
  // REGICE: la vuelta completa, pegado al muro
  const c67 = viva.s.juego.mapas.get('24.67').acertijo.puerta.vuelta, xy = (k) => [k % 17, Math.floor(k / 17)];
  const camina = async (lista) => {
    for (const k of lista) {
      const [x, y] = xy(k), dir = x > j.x ? 4 : x < j.x ? 3 : y > j.y ? 1 : 2;
      j.pasos = { tomar: () => true };
      c.enviar({ t: 'paso', x, y, dir });
      for (let n = 0; n < 40 && (j.x !== x || j.y !== y); n++) await espera(5);
      assert.deepEqual([j.x, j.y], [x, y], `paso a ${x},${y}`);
    }
  };
  // el orden en que se recorre: de (8,21) a la derecha y así hasta volver
  const orden = (desde) => { const van = [desde], quedan = new Set(c67); quedan.delete(desde); while (quedan.size) { const [x, y] = xy(van.at(-1)); const n = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([dx, dy]) => (y + dy) * 17 + x + dx).find((k) => quedan.has(k)); if (n === undefined) return null; quedan.delete(n); van.push(n); } return van; };
  const vuelta = orden(21 * 17 + 8);
  assert.ok(vuelta, 'el camino es una vuelta de casillas seguidas');
  await lleva('24.67', 8, 21);
  await camina(vuelta.slice(1, 4)); // sin leer la placa no cuenta
  await lleva('24.67', 8, 21);
  assert.match(await lee(), /VUELTA/);
  await espera();
  await camina([...vuelta.slice(1, 3), vuelta[2] + 17, vuelta[2]]); // se separó del muro: hay que volver a leerla
  assert.equal(j.vista.est.leyo, 0);
  await lleva('24.67', 8, 21);
  await lee();
  await espera();
  await camina(vuelta.slice(1));
  assert.match(await dice(), /agujero/);
  assert.ok(!cerrada());
  // REGISTEEL: DESTELLO en el centro
  await lleva('24.68', 8, 25);
  assert.ok(cerrada());
  c.enviar({ t: 'buscar' });
  assert.match(await dice(), /DESTELLO/);
  sigue();
  await dice();
  assert.ok(!cerrada());
  assert.deepEqual([...a.fijo(j)].sort((p, q) => p - q), [228, 0xAC7, 0xAC8, 0xAC9, 0xACA]);
  // quien ya estaba adentro cuando se sellaron sale sin problema
  const { c: d, j: b, lleva: llevaB } = await jugador('Ada');
  await llevaB('24.68', 8, 11, 1);
  d.enviar({ t: 'pasar', dir: 1 });
  await d.hasta('viaje');
  assert.deepEqual([b.mapa, b.x, b.y], ['24.68', 8, 21]);
});

test('REGIGIGAS pide a los cinco REGI y nivel 100; las MO llegan a quien ya pasó por ahí', { skip: sin }, () => {
  const { guion } = viva.h, pide = viva.h.actores['legendario-regigigas'].pide;
  assert.deepEqual(pide.delante.map((s) => datos.especie(s).n), ['Regirock', 'Regice', 'Registeel', 'Regieleki', 'Regidrago']);
  assert.deepEqual(guion.capitulos.flatMap((p) => p.pasos).find((p) => p.id === 'buceo').da, ['HM08']);
  const j = { historia: { medallas: [1, 2], hechos: new Set(['buceo']), cap: 9 }, cuenta: {} }, antes = viva.h.activa;
  viva.h.activa = () => true;
  const lista = viva.h.regalos(j).map((i) => datos.nombreMov?.(datos.movDeMT?.(i)) ?? i);
  viva.h.activa = antes;
  for (const en of ['HM05', 'HM08']) assert.ok(viva.h.regalos.call(Object.assign(Object.create(viva.h), { activa: () => true }), j).includes(datos.idObj(en)), `${en}: ${lista}`);
});

test('todos los árboles y rocas de las MO están marcados en las tres regiones, y las de FUERZA se empujan', { skip: sin }, async () => {
  const { OBSTACULOS } = await import('../herramientas/npcs.mjs'), { indice, leerJson } = await import('./regionViva.mjs'), faltan = [];
  for (const id of Object.keys(indice.mapas)) {
    if (!['hoenn', 'kanto', 'johto'].includes(indice.mapas[id].region)) continue;
    const { npcs = [], rocas } = leerJson('datos', 'mapas', `${id}.json`);
    npcs.forEach((n, i) => {
      const mo = n?.textos?.length ? OBSTACULOS[indice.npcs[n.s]?.g] : null;
      if (mo && (n.mo !== mo || (mo === 'fuerza' && !rocas?.r.some(([k]) => k === i)))) faltan.push(`${id}#${i}`);
    });
  }
  assert.deepEqual(faltan, []);
});

test('CAVERNA ABISAL: con las medallas se rompen y se empujan sus rocas', { skip: sin }, async () => {
  const { c, j, dice, lleva } = await jugador('Coral'), { juego } = viva.s;
  for (const [id, i, k] of [['24.28', 2, 'golpe'], ['24.28', 1, 'fuerza'], ['24.29', 0, 'fuerza'], ['24.30', 0, 'fuerza'], ['24.32', 0, 'fuerza'], ['24.35', 0, 'fuerza']]) {
    const m = juego.mapas.get(id), n = m.npcs[i];
    assert.equal(n.mo, k, `${id}#${i}`);
    const lado = Object.entries(DIRECCIONES).map(([d, [dx, dy]]) => [Number(d), n.x - dx, n.y - dy]).find(([, x, y]) => puedePisar(m, x, y, n.e) && !juego.npcs.en(m, x, y));
    await lleva(id, lado[1], lado[2], lado[0]);
    c.enviar({ t: 'hablar', i });
    assert.match(await dice(), k === 'golpe' ? /^¡Coral usó GOLPE ROCA/ : /^¡Coral usó FUERZA/, `${id}#${i}`);
    assert.equal(k === 'golpe' ? juego.npcs.de(m)[i].quitado : j.vista.est.f, k === 'golpe' ? true : 1);
    c.enviar({ t: 'historia_seguir' });
    Object.assign(j, { visto: null, historiaEspera: null });
    await espera();
  }
});
