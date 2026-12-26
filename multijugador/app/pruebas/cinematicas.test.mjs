// Las cinemáticas de la ROM (datos/cinematicas.json): cada una se puede reproducir hasta el final y acaba donde dice.
// El servidor y las historias, con escenas de mentira, en cinematicasServidor.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Cinematica, JUGADOR } from '../publico/cinematica.js';

const leer = (r) => { try { return JSON.parse(fs.readFileSync(new URL(`../${r}`, import.meta.url), 'utf8')); } catch { return null; } };
const datos = leer('datos/cinematicas.json'), hoenn = leer('historia/hoenn.json');
const persona = (x, y, dir) => ({ x, y, dir, px: 0, py: 0, mov: null, brinco: 0, pie: 0 });
const refs = (v) => (Array.isArray(v) ? v : v ? [v] : []);

function teatro(yo) {
  const visto = { textos: 0, objetos: 0 };
  const nada = () => {};
  return {
    yo, visto, crear: (id, s, x, y, dir) => persona(x, y, dir), texto(t) { assert.equal(typeof t, 'string'); visto.textos++; visto.espera = true; },
    objeto() { visto.objetos++; visto.espera = true; }, efecto: nada, fanfarria: nada, musica: nada, grito: nada, puerta: nada, clima: nada, alPaso: nada,
  };
}

function reproducir(p) {
  const [x, y, dir] = p.inicio, t = teatro(persona(x, y, dir)), c = new Cinematica(p, t);
  let n = 0;
  while (!c.tick()) {
    if (t.visto.espera) { t.visto.espera = false; c.seguir(1); }
    assert.ok(++n < 60 * 240, 'no termina');
  }
  return { c, t, n };
}

test('todas las escenas se reproducen hasta el final y te dejan donde dicen', { skip: !datos && 'faltan los datos de la ROM' }, () => {
  let partes = 0;
  for (const [id, e] of Object.entries(datos.escenas)) {
    e.guiones.forEach((g, k) => g.forEach((p, n) => {
      const que = `${id} ${k}#${n}`;
      let r;
      try { r = reproducir(p); } catch (err) { err.message = `${que}: ${err.message}`; throw err; }
      const yo = r.c.gente.get(JUGADOR).p;
      if (!p.viaje) assert.deepEqual([yo.x, yo.y], p.fin.slice(0, 2), que);
      assert.equal(r.c.camara, null, `${que}: la cámara vuelve contigo`);
      partes++;
    }));
    for (const k of Object.values(e.claves)) assert.ok(e.guiones[k], id);
  }
  assert.ok(partes >= 76);
});

test('la historia de Hoenn usa escenas que existen, con su pelea en el equipo de la ROM', { skip: !datos && 'faltan los datos de la ROM' }, () => {
  const usadas = new Set(), otros = [], pasos = hoenn.capitulos.flatMap((c) => c.pasos), ids = new Set(pasos.map((p) => p.id));
  const parte = (ref) => { const [id, n = 0] = ref.split('#'); assert.ok(datos.escenas[id], `no existe la escena ${id}`); usadas.add(id); const p = datos.escenas[id].guiones[0][n]; assert.ok(p, ref); return p; };
  for (const p of pasos) {
    const partes = refs(p.cine).map(parte);
    refs(p.tras).forEach(parte);
    const pelea = partes.at(-1)?.pelea;
    if (!pelea) continue;
    const e = hoenn.equipos[p.pelea];
    assert.ok(e, `${p.id}: la escena acaba en pelea`);
    const suyos = e.variantes ? Object.values(e.variantes).flatMap((v) => Object.values(v)).map((v) => v.entrenador) : [e.entrenador];
    if (!suyos.includes(pelea)) otros.push(`${p.id}: ${pelea} (${suyos})`);
  }
  assert.deepEqual(otros, []);
  const sueltas = new Set(), grupos = new Set(); // (grupo: la misma escena en varios mapas)
  for (const e of hoenn.escenas) {
    refs(e.cine ?? e.id).forEach(parte);
    assert.ok(!sueltas.has(e.id), e.id);
    sueltas.add(e.id);
    if (e.grupo) grupos.add(e.grupo);
    if (e.actor) assert.ok(hoenn.actores[e.actor], `${e.id}: ${e.actor}`);
  }
  const entrenadores = new Set(JSON.parse(fs.readFileSync(new URL('../proyectos/hoenn.json', import.meta.url), 'utf8')).entrenadores.map((t) => `t:${t.clave}`));
  const existe = (v) => !v || entrenadores.has(v) || (v.includes('|') ? v.split('|').every(existe) : v.startsWith('e:') ? sueltas.has(v.slice(2)) || grupos.has(v.slice(2)) : ids.has(v));
  for (const [id, a] of [...Object.entries(hoenn.actores), ...hoenn.escenas.map((e) => [e.id, { ...e, fin: e.hasta }]), ...Object.entries(hoenn.turnos)]) {
    assert.ok(existe(a.desde) && existe(a.fin), `${id}: ${a.desde} ${a.fin}`);
  }
  const proyecto = JSON.parse(fs.readFileSync(new URL('../proyectos/hoenn.json', import.meta.url), 'utf8'));
  for (const [clave, refs] of Object.entries(hoenn.viajesCine)) { // los barcos y el teleférico: empiezan donde está quien te lleva y acaban donde dice el proyecto
    const t = proyecto.transportes.find((q) => q.clave === clave), partes = refs.map((r) => datos.escenas[r]);
    assert.ok(t && partes.every(Boolean), clave);
    refs.forEach((r) => usadas.add(r));
    assert.equal(partes[0].mapa, t.mapa, clave);
    const p = partes.at(-1).guiones[0][0];
    assert.deepEqual(p.viaje ?? [partes.at(-1).mapa, ...p.fin.slice(0, 2)], [t.destino.mapa, t.destino.x, t.destino.y], `${clave}: llega a donde dice el proyecto`);
  }
  const sin = Object.keys(datos.escenas).filter((id) => !usadas.has(id));
  assert.deepEqual(sin, [], 'escenas sin usar');
});
