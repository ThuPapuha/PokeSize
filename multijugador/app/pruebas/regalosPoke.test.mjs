// La gente que da un POKéMON o un HUEVO: el de la ROM, una sola vez, y sin preguntar por un mote que aquí no se puede poner
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionViva, datos, leerJson, especie } from './regionViva.mjs';

const v = regionViva('hoenn'), REGIONES = ['hoenn', 'kanto', 'johto'];
test.after(() => v.s?.cerrar?.());

test('ninguna escena pregunta por el mote, y lo que da un paso es lo que dice su escena', { skip: v.sin }, () => {
  const cine = leerJson('datos', 'cinematicas.json').escenas;
  assert.doesNotMatch(JSON.stringify(cine), /darle\s+un\s+mote/i);
  assert.doesNotMatch(JSON.stringify(leerJson('datos', 'gente.json')), /darle\s+un\s+mote/i);
  for (const r of REGIONES) for (const p of leerJson('historia', `${r}.json`).capitulos.flatMap((c) => c.pasos)) {
    const dan = (p.cine ?? []).flatMap((c) => cine[c.split('#')[0]]?.guiones.flat().flatMap((g) => g.pokes ?? []) ?? []).map(([sp]) => sp);
    if (p.pokemon && dan.length) assert.ok(dan.includes(especie(p.pokemon)), `${r}: ${p.id} da ${p.pokemon}, y su escena, ${dan.map((s) => datos.nombreEspecie(s))}`);
  }
});

test('el científico del INSTITUTO: GOOMY una vez, también a quien le habían dado otro', { skip: v.sin }, async () => {
  await v.abrir();
  const { s, h } = v, c = await v.conectar('Lluvia'), j = c.j, goomy = especie('Goomy');
  h.eventos.rescate = () => false; h.puedeEntrar = () => true;
  j.cine = null; j.escena = null;
  const mapa = s.juego.mapas.get('32.1'), i = s.juego.npcs.de(mapa).findIndex((o) => o?.n?.i === 5), cuantos = () => [...j.equipo, ...(j.caja ?? [])].filter((p) => p.especie === goomy).length;
  const hablar = async () => { j.cine = null; s.juego.hallazgos.hablar(j, i); return (await c.hasta('dialogo')).textos.join(' '); };
  s.juego.teletransportar(j, '32.1', 18, 7, 2);
  assert.match(await hablar(), /AQUA se ha apoderado/);
  assert.equal(cuantos(), 0);
  j.historia.hechos.add('admin-silvina');
  assert.match(await hablar(), /recibió a GOOMY/);
  assert.equal(cuantos(), 1);
  assert.match(await hablar(), /He investigado la lluvia/);
  assert.equal(cuantos(), 1);
  // quien lo pasa ahora lo recibe en la escena, y ya no se lo pide a él
  const otra = await v.conectar('Bruma'), k = otra.j, paso = h.pasos.get('admin-silvina');
  assert.deepEqual([paso.pokemon, paso.regalo], ['Goomy', 'r:32.1#5']);
  for (const p of h.pasos.keys()) { if (p === 'admin-silvina') break; k.historia.hechos.add(p); }
  k.historia.cap = paso.cap; k.cine = null;
  k.equipo = []; h.darPokemon(k, 'Pikachu', 50);
  s.juego.teletransportar(k, '32.1', 5, 6, 3);
  h.alTerminarPelea(k, { historia: 'admin-silvina', b: { ganador: 0, resultado: 'debilitados' }, tipo: 'entrenador' }, 0);
  assert.ok(k.hallazgos.has('r:32.1#5'));
  assert.deepEqual(k.equipo.map((p) => p.especie), [especie('Pikachu'), goomy]);
});

test('la abuela de LAVACALDA: su HUEVO de AXEW, si dices que sí, y se abre caminando', { skip: v.sin }, async () => {
  const { s, h } = v, c = await v.conectar('Arena'), j = c.j, mapa = s.juego.mapas.get('0.12'), i = s.juego.npcs.de(mapa).findIndex((o) => o?.n?.i === 9);
  h.eventos.rescate = () => false; j.cine = null; j.escena = null;
  s.juego.teletransportar(j, '0.12', s.juego.npcs.de(mapa)[i].x, s.juego.npcs.de(mapa)[i].y + 1, 2);
  const preguntar = async (opcion) => {
    j.cine = null;
    s.juego.hallazgos.hablar(j, i);
    assert.match((await c.hasta('dialogo')).textos[0], /Tengo un HUEVO/);
    s.juego.hallazgos.seguir(j, { opcion }, j.historiaEspera);
    return (await c.hasta('dialogo')).textos.join(' ');
  };
  assert.match(await preguntar(1), /Como desees/);
  assert.equal(s.juego.crianza.de(j).huevos.length, 0);
  assert.match(await preguntar(0), /recibió un HUEVO/);
  const [huevo] = s.juego.crianza.de(j).huevos;
  assert.equal(huevo.set.especie, especie('Axew'));
  s.juego.hallazgos.hablar(j, i);
  assert.match((await c.hasta('dialogo')).textos[0], /GUARDERÍA/);
  huevo.faltan = 1;
  s.juego.crianza.alPisar(j);
  assert.ok(j.equipo.some((p) => p.especie === especie('Axew') && p.nivel === 1));
});
