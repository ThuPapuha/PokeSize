// Los desafíos del FRENTE BATALLA por el protocolo: alguien con equipo, hablarle a quien atiende, contestar y terminar las peleas
import assert from 'node:assert/strict';
import { datos } from './regionViva.mjs';

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const EQUIPO = ['Garchomp', 'Pikachu', 'Snorlax', 'Milotic', 'Gengar', 'Mewtwo'];

export function desafiar(v) {
  async function preparar(nombre, equipo = EQUIPO, nivel = 70) {
    if (!v.s) await v.abrir();
    const c = await v.conectar(nombre), { j } = c, { h, s } = v;
    h.eventos.rescate = () => false; h.puedeEntrar = () => true; h.visible = () => true;
    j.equipo = [];
    for (const n of equipo) h.darPokemon(j, n, nivel);
    j.equipo.forEach((p, i) => { p.objeto = i < 2 ? datos.idObj('Oran Berry') : 0; });
    s.juego.partidas.tipos.frente.azar = Math.random;
    return Object.assign(c, { f: s.juego.partidas.tipos.frente });
  }
  async function ir(c, mapa, i) {
    const m = v.s.juego.mapas.get(mapa), n = m.npcs.find((x) => x?.i === i);
    c.j.cine = null; c.j.escena = null; c.j.pelea = null;
    assert.ok(v.s.juego.teletransportar(c.j, mapa, n.x, n.y + 2 < m.alto ? n.y + 2 : n.y + 1, 2));
    return v.s.juego.npcs.de(m).findIndex((o) => o?.n?.i === i);
  }
  async function hablar(c, mapa, i, ...opciones) {
    const k = await ir(c, mapa, i);
    await espera(30); // lo que quedara por llegar
    c.cola.length = 0;
    assert.equal(v.s.juego.hallazgos.hablar(c.j, k) || v.s.juego.acertijos.hablar(c.j, k), true);
    let m = await c.hasta(['dialogo', 'frente']);
    for (const o of opciones) m = await contestar(c, o);
    return m;
  }
  async function contestar(c, opcion) {
    v.s.juego.hallazgos.seguir(c.j, { opcion }, c.j.historiaEspera);
    return c.hasta(['dialogo', 'frente', 'combate'], 3000, (m) => m.t !== 'frente' || m.modo);
  }
  function acabar(c, gana = true) { // (así, sin jugarla)
    const p = c.j.pelea;
    assert.ok(p, 'no hay pelea');
    p.b.terminar(gana ? 0 : 1, 'debilitados');
    v.s.juego.peleas.difundir(p, p.b.sacarEventos());
  }
  const elige = (c, m, ...listas) => { v.s.juego.partidas.tipos.frente.mensaje(c.j, { n: m.n, elige: listas }); };
  const siguiente = (c) => c.hasta(['dialogo', 'frente'], 3000, (m) => m.t !== 'frente' || m.modo);
  return { preparar, ir, hablar, contestar, acabar, elige, siguiente };
}
