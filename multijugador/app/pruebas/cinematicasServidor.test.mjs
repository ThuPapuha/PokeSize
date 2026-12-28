// La historia de Hoenn con las cinemáticas de la ROM, por el protocolo del navegador: qué escena sale, cuándo, qué
// deja y con qué sigue. El navegador de aquí no las dibuja: en cuanto llegan contesta que terminaron (regionViva.mjs).
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { validarEquipo, curvaDe } from '../servidor/combate/pokemon.mjs';
import { DIRECCIONES, OPUESTA, puedePisar } from '../publico/reglas.js';
import { expParaNivel } from '../publico/crecimiento.js';
import { regionViva, leerJson, datos, especie, fuerte, pelear } from './regionViva.mjs';

const v = regionViva('hoenn'), { sin, conectar, seguir, pararse, hablarCon, embarcar, escenasDespues, hacerPaso } = v;
let s, hoenn;

before(async () => { ({ s, h: hoenn } = await v.abrir()); });
after(() => s?.cerrar());
afterEach(() => v.cerrarTodos());

test('todos los personajes caben en su mapa con las cinemáticas puestas', { skip: sin }, () => {
  assert.deepEqual(v.avisos, []);
  assert.ok(hoenn.cine.escenas.length >= 30);
  for (const p of hoenn.pasos.values()) if (p.cine) assert.ok(hoenn.cine.dePaso(p), p.id);
});

test('Hoenn con cinemáticas, de la mudanza al Salón de la Fama', { skip: sin, timeout: 120000 }, async () => {
  const c = await conectar('Ana'), visto = {};
  assert.deepEqual(c.yo.escena?.id, 'camioneta');
  for (const paso of [...hoenn.pasos.values()]) {
    assert.equal(hoenn.actuales(c.j)[0]?.id, paso.id);
    if (paso.campeon) break;
    visto[paso.id] = await hacerPaso(c, paso);
    if (paso.viaje) { await c.hasta('cinematica'); c.enviar({ t: 'cine_fin' }); assert.equal((await c.hasta('viaje')).mapa, paso.viaje.a); }
    for (const [k, v] of Object.entries(await escenasDespues(c, paso))) visto[k] = v;
  }
  assert.deepEqual(visto.mudanza.slice(0, 3), ['llegada-villa#0', 'viaje 1.0', 'casa-nueva#0']);
  assert.ok(visto.norman.includes('norman#0'));
  assert.deepEqual(visto.ralts.filter((x) => x !== 'viaje 0.0'), ['ralts#0', 'demo', 'ralts#1', 'viaje 8.1', 'ralts-vuelta#0']);
  assert.deepEqual(visto['recluta-museo'], ['museo#0', 'pelea']);
  assert.ok(visto['recluta-museo-dos'].includes('museo#1') && visto['recluta-museo-dos'].includes('pelea'));
  assert.equal(hoenn.actuales(c.j)[0].id, 'liga');
  assert.ok(c.j.mochila.has(datos.idObj('HM01')));

  // los viajes del SR. ARENQUE y del teleférico: se ven y llegan a donde deben
  for (const [clave, opcion, mapa] of [['auto-viaje-1', 'SÍ', '0.11'], ['auto-viaje-2', 'PETALIA', '0.19'], ['auto-viaje-4', 'SÍ', '0.11'], ['auto-viaje-5', 'SÍ', '19.1'], ['auto-viaje-6', 'SÍ', '19.0']]) {
    await escenasDespues(c, { id: clave });
    c.cola.length = 0;
    await embarcar(c, clave, opcion);
    const t = s.juego.proyectoDe(c.j).resumen.transportes.find((q) => q.clave === clave), v = [];
    for (const refs = hoenn.region.viajesCine[clave]; v.length < refs.length;) { v.push((await c.hasta('cinematica')).id.split('#')[0]); c.enviar({ t: 'cine_fin' }); if (v.length === refs.length) assert.deepEqual(v, refs); }
    await c.hasta(['viaje', 'cine_cierra', 'corrige']);
    await new Promise((ok) => setTimeout(ok, 30));
    assert.deepEqual([c.j.mapa, c.j.x, c.j.y], [mapa, t.destino.x, t.destino.y], clave);
    assert.equal(c.j.cine, null);
  }
  // y al ganarle al campeón: el SALÓN DE LA FAMA y de vuelta al vestíbulo
  const liga = s.juego.proyectoDe(c.j).resumen.entrenadores.filter((e) => e.tipo === 'liga');
  for (const e of liga.filter((x) => !x.campeon)) c.j.proyecto.vencidos.add(e.clave);
  fuerte(c.j);
  await hablarCon(c, liga.find((e) => e.campeon).clave);
  const final = await seguir(c, () => c.j.mapa === '16.10');
  assert.ok(final.indexOf('pelea') >= 0 && final.indexOf('salon-fama#0') > final.indexOf('pelea'), final.join(' '));
  assert.ok(hoenn.pasos.get('liga') && c.j.historia.hechos.has('liga'));
});

// ------------------------------------------------------------ lo que Quetzal añade (con la historia terminada)
async function campeona(nombre) {
  const c = await conectar(nombre), h = c.j.historia;
  await escenasDespues(c, { id: nombre });
  c.j.cine = null; c.j.historiaEspera = null;
  h.cap = hoenn.guion.capitulos.length;
  for (const id of hoenn.pasos.keys()) h.hechos.add(id);
  for (const e of hoenn.cine.escenas) if (!/^(anime|rocket|trampa)-/.test(e.id) && !hoenn.actores[e.actor]?.pide) h.escenas.add(e.id);
  fuerte(c.j);
  hoenn.enviarEstado(c.j);
  return c;
}
const seVe = (c, actor) => hoenn.visible(c.j, actor);

test('una escena que acaba donde empieza (una puerta cerrada) no se repite sola: hay que volver a pisar ahí', { skip: sin, timeout: 30000 }, async () => {
  const c = await campeona('Puerta'), d = hoenn.cine.datos['malvalanova-cerrada'], [x, y] = Object.keys(d.claves)[0].split(',').map(Number), pie = [x, y + 1];
  c.j.historia.escenas.delete('erico-llave');
  c.j.historia.hechos.delete('erico-llave');
  assert.ok(puedePisar(s.juego.mapas.get(d.mapa), ...pie, 0));
  await pararse(c, d.mapa, ...pie, 2);
  for (let k = 0; k < 2; k++) {
    c.cola.length = 0;
    c.enviar({ t: 'paso', x, y, dir: 2 });
    assert.equal((await c.hasta('cinematica')).id, 'malvalanova-cerrada#0');
    c.enviar({ t: 'cine_fin' });
    await c.hasta('cine_cierra');
    await new Promise((ok) => setTimeout(ok, 60));
    assert.equal(c.j.cine, null, 'ya se puede caminar');
    assert.deepEqual([c.j.x, c.j.y], [x, y]);
    c.enviar({ t: 'paso', x: pie[0], y: pie[1], dir: 1 });
    await new Promise((ok) => setTimeout(ok, 60));
    assert.deepEqual([c.j.x, c.j.y], pie);
  }
});

const rocketPausado = leerJson('historia', 'hoenn.json').gruposPausados?.includes('team-rocket');
test('Hoenn sin el evento de las ciudades: no hay actores, colisiones ni combates del Team Rocket', { skip: sin || !rocketPausado }, () => {
  assert.ok(!Object.keys(hoenn.actores).some(id => id.startsWith('rocket-')));
  assert.ok(!hoenn.cine.escenas.some(e => e.grupo === 'team-rocket'));
  for (const m of s.juego.mapas.values()) assert.ok(!m.npcs.some(n => n?.actor?.startsWith('rocket-')), m.id);
});

test('el Team Rocket: se le gana en un pueblo, da su PIKACHU y se va de todos', { skip: sin || rocketPausado, timeout: 30000 }, async () => {
  const c = await campeona('Rita'), suyos = Object.keys(hoenn.actores).filter((k) => k.startsWith('rocket-'));
  assert.equal(suyos.length, 64);
  assert.ok(suyos.every((k) => seVe(c, k)));
  const antes = c.j.equipo.length + c.j.caja.length;
  await hablarCon(c, 'rocket-0-0-10');
  const v = await seguir(c, () => c.j.historia.escenas.has('team-rocket'));
  assert.deepEqual(v.slice(0, 3), ['rocket-0-0-10#0', 'pelea', 'rocket-0-0-10#1']);
  assert.ok(suyos.every((k) => !seVe(c, k)));
  assert.equal(c.j.equipo.length + c.j.caja.length, antes + 1);
  assert.ok([...c.j.equipo, ...c.j.caja].some((p) => p.especie === especie('Pikachu') && p.nivel === 50));
});

test('un entrenador del anime: pelea una vez, da lo suyo y luego solo habla', { skip: sin, timeout: 30000 }, async () => {
  const c = await campeona('Hugo'), quien = 'anime-0-8-6'; // ALAIN: dos CHARMANDER
  const antes = c.j.equipo.length + c.j.caja.length;
  await hablarCon(c, quien);
  const v = await seguir(c, () => c.j.historia.escenas.has(quien));
  assert.ok(v.includes('pelea'), v.join(' '));
  assert.equal(c.j.equipo.length + c.j.caja.length, antes + 2);
  await escenasDespues(c, { id: quien });
  c.cola.length = 0;
  assert.ok(seVe(c, quien));
  await hablarCon(c, quien);
  assert.ok((await c.hasta(['dialogo', 'cinematica'])).textos.at(-1).includes('Ash'));
});

test('un legendario: sale según el equipo con el que entras, y si huyes hay que volver a entrar', { skip: sin, timeout: 30000 }, async () => {
  const c = await campeona('Iris'), quien = 'legendario-articuno', a = hoenn.actores[quien], m = s.juego.mapas.get(a.mapa), fuera = '0.0';
  const lado = () => { const d = [1, 2, 3, 4].find((k) => puedePisar(m, a.x + DIRECCIONES[k][0], a.y + DIRECCIONES[k][1], 0)); return [a.x + DIRECCIONES[d][0], a.y + DIRECCIONES[d][1], OPUESTA[d]]; };
  const entrar = async () => { await pararse(c, fuera, 15, 17, 1); await pararse(c, a.mapa, ...lado()); };
  await entrar();
  assert.equal(seVe(c, quien), false, 'con otro equipo no está');
  const hielo = ['Lapras', 'Glalie', 'Walrein', 'Regice', 'Jynx'].map((n) => ({ ...structuredClone(c.j.equipo[1]), especie: especie(n) }));
  c.j.equipo = validarEquipo(datos, hielo.map((p) => ({ ...p, exp: expParaNivel(curvaDe(datos.especie(p.especie)), 100), movimientos: [...datos.aprende[p.especie]].slice(0, 4), habilidad: 0, tera: 0 }))).equipo;
  assert.equal(c.j.equipo.length, 5);
  assert.equal(seVe(c, quien), false, 'se mira al entrar');
  await entrar();
  assert.equal(seVe(c, quien), true);
  const hablar = async () => {
    c.cola.length = 0;
    c.enviar({ t: 'hablar', i: s.juego.npcs.de(m).findIndex((o) => o?.n?.actor === quien) });
    assert.equal((await c.hasta('cinematica')).id, 'articuno#0');
    c.enviar({ t: 'cine_fin' });
    return c.hasta('combate');
  };
  await hablar();
  c.enviar({ t: 'accion', a: { tipo: 'huir' } });
  assert.equal((await c.hasta('combate_fin', 6000)).ganador ?? null, null);
  await new Promise((ok) => setTimeout(ok, 40));
  assert.equal(seVe(c, quien), false, 'huiste: ya no está');
  assert.equal(c.j.historia.escenas.has('articuno'), false);
  await entrar();
  assert.equal(seVe(c, quien), true, 'al volver a entrar, sí');
  assert.equal((await pelear(c, await hablar())).ganador, 0);
  await new Promise((ok) => setTimeout(ok, 40));
  await entrar();
  assert.equal(seVe(c, quien), false, 'vencido: ya no vuelve');
});
