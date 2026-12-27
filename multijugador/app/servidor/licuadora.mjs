// La LICUABAYAS de la SALA de CONCURSOS (y la de JOHTO): pones una BAYA, los demás la suya, pulsas A cuando la flecha pasa por tu
// marca y sale un POKéCUBO para cada quien. Con la gente de la sala o, en la del fondo, con tus amigos. Cómo gira y qué cubo sale:
// publico/concursoReglas.js; aquí se repiten tus toques para saber a cuántas vueltas llegó.
//   navegador -> servidor   { t: 'licua', accion: 'baya' (obj) | 'fin' (toques: [ms]) | 'salir' | 'ya' }
//   servidor -> navegador   { t: 'licua', fase: 'elige' | 'sala' | 'gira' | 'espera' | 'cubo' | 'nada', ... }
import crypto from 'node:crypto';
import { licuadoraEn, licuar, mezclar, MAX_CUBOS, LICUA } from '../publico/concursoReglas.js';
import { Salas } from './concursos/salas.mjs';

const SUERTE = { normal: [15, 55], maestro: [0, 8], amigo: [12, 50] }; // de cada 100: fallan, van bien; lo demás, perfecto
const VUELTAS = 200, MAX_TOQUES = 600, HOLGURA_MS = 4000;
const NOMBRES = ['SEÑOR', 'SEÑORA', 'CHICA', 'CHICO', 'NIÑA'];
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

export class Licuadoras {
  constructor(juego, datos, reglas, bayas, { azar = (n) => crypto.randomInt(n) } = {}) {
    Object.assign(this, { juego, datos, reglas: reglas ?? null, azar });
    this.bayas = Array.isArray(bayas) ? bayas : []; // las de los árboles: la 1 es la primera
    this.deObjeto = new Map(this.bayas.map((b, k) => [b?.obj, k]).filter(([o, k]) => o && this.reglas?.sabores[k]));
    this.salas = new Salas({
      cambia: (s) => { for (const { j } of s.gente) this.enviar(j, { fase: 'sala', gente: s.gente.map((q) => q.j.nombre), mia: s.gente[0].j === j, ms: Math.max(0, s.hasta - Date.now()) }); },
      empieza: (s) => this.girar(s.gente, { con: 'amigos' }),
    });
  }

  enviar(j, m) { this.juego.enviar(j, { t: 'licua', ...m }); }
  decir(j, textos) { this.juego.entrenadores.dialogo(j, textos); }
  // Las que llevas: [objeto, cuántas, sabores y textura]
  tuyas(j) { return [...j.mochila].filter(([o]) => this.deObjeto.has(o)).map(([o, n]) => [o, n, this.reglas.sabores[this.deObjeto.get(o)]]); }

  // Miras una licuadora: los de al lado te invitan
  buscar(j, x, y) {
    const l = licuadoraEn(j.mapa, x, y), A = this.juego.acertijos, C = this.juego.concursos;
    if (!l) return false;
    const T = this.reglas.licuan[l.con], abre = () => { j.licua = { ...l, mapa: j.mapa }; this.enviar(j, { fase: 'elige', con: l.con, n: l.n, bayas: this.tuyas(j) }); };
    if (!C.de(j).tubo) { this.decir(j, ['Para guardar los POKéCUBOS hace falta un TUBO.\nLo dan en la recepción de los CONCURSOS, en CIUDAD CALAGUA.']); return true; }
    if (C.de(j).cubos.length >= MAX_CUBOS) { this.decir(j, ['Tu TUBO está lleno de POKéCUBOS.\nDales algunos a tus POKéMON (E → CONCURSO).']); return true; }
    if (l.con === 'amigos') {
      if (!this.tuyas(j).length) this.decir(j, T.sin);
      else A.preguntar(j, 'Usa las BAYAS para hacer POKéCUBOS con tus amigos en la LICUABAYAS.\n¿Quieres esperarlos aquí?', abre);
      return true;
    }
    const sabe = () => A.preguntar(j, T.sabes.at(0), () => A.contar(j, T.vamos ?? T.sabes.slice(1), abre), () => A.contar(j, [...T.explica, ...(T.vamos ?? T.sabes.slice(1))], abre));
    A.preguntar(j, T.pide[0], () => (this.tuyas(j).length ? (T.si ? A.contar(j, T.si, sabe) : sabe()) : this.decir(j, T.sin)), () => this.decir(j, T.no ?? T.pide.slice(1)));
    return true;
  }

  // La BAYA que pone cada compañero: ninguna repetida. El LICUÓLOGO trae la que mejor le va a la tuya
  companeros(mia, { n, con }) {
    const s = this.reglas.sabores, r = [], sirven = s.map((_, k) => k).filter((k) => k > 0 && k !== mia);
    const vale = (k) => { const c = mezclar([s[mia], s[k]], false, 100, () => 0); return Math.max(...c.f) * 2 - c.t; };
    if (con === 'maestro') return [sirven.reduce((a, b) => (vale(b) > vale(a) ? b : a))];
    const comunes = sirven.filter((k) => k <= 10);
    while (r.length < n) r.push(comunes.splice(this.azar(comunes.length), 1)[0]);
    return r;
  }

  suertes(cual) { const [mal, bien] = SUERTE[cual]; return Array.from({ length: VUELTAS }, () => { const v = this.azar(100); return v < mal ? 0 : v < mal + bien ? 1 : 2; }); }

  poner(j, obj) {
    const l = j.licua, k = this.deObjeto.get(obj);
    if (!l || l.juego || l.mapa !== j.mapa || !k || !(j.mochila.get(obj) > 0) || this.salas.de(j)) return;
    if (l.con === 'amigos') { this.salas.entrar(`${l.mapa}:${l.x},${l.y}`, j, { obj, k }); return; }
    this.girar([{ j, obj, k }], l);
  }

  // Todos con su baya: se gastan y gira
  girar(gente, l) {
    const van = gente.filter(({ j, obj }) => this.juego.jugadores.get(j.id) === j && j.mochila.get(obj) > 0 && !j.pelea);
    if (!van.length) return;
    if (l.con === 'amigos' && van.length < 2) { for (const { j } of van) { this.enviar(j, { fase: 'nada' }); this.decir(j, ['No llegó nadie más.\nHacen falta por lo menos dos para usar esta LICUABAYAS.']); j.licua = null; } return; }
    const deCasa = l.con === 'amigos' ? [] : this.companeros(van[0].k, l);
    const g = { l, gente: van, bayas: [...van.map((q) => q.k), ...deCasa], listos: new Map(), desde: Date.now() };
    van.forEach((q, i) => {
      const { j, obj } = q, otros = [...van.filter((o) => o !== q).map((o) => ({ n: o.j.nombre, k: o.k })), ...deCasa.map((k, m) => ({ n: l.con === 'maestro' ? 'LICUÓLOGO' : NOMBRES[(i + m) % NOMBRES.length], k }))];
      q.suertes = otros.map(() => this.suertes(l.con === 'maestro' ? 'maestro' : l.con === 'amigos' ? 'amigo' : 'normal'));
      this.juego.mochila.quitar(j, obj, 1);
      this.juego.hallazgos.guardar(j);
      this.juego.mochila.enviar(j, '');
      j.licua = { ...l, mapa: j.mapa, juego: g };
      this.enviar(j, { fase: 'gira', obj, otros: otros.map((o) => ({ n: o.n, obj: this.bayas[o.k].obj })), suertes: q.suertes });
    });
    g.reloj = setTimeout(() => this.acabar(g), LICUA.tope + 15000);
    g.reloj.unref?.();
  }

  // Terminó de girar en su pantalla: con sus toques, a cuánto llegó
  fin(j, toques) {
    const g = j.licua?.juego, q = g?.gente.find((o) => o.j === j);
    if (!q || g.listos.has(j)) return;
    const bien = Array.isArray(toques) && toques.length <= MAX_TOQUES && toques.every((t, i) => esEntero(t, 0, LICUA.tope) && (!i || t >= toques[i - 1]));
    let r = licuar(q.suertes, bien ? toques : []);
    if (r.ms > Date.now() - g.desde + HOLGURA_MS) r = licuar(q.suertes, []); // más rápido que el reloj, no
    g.listos.set(j, r);
    if (g.listos.size >= g.gente.length) this.acabar(g); else this.enviar(j, { fase: 'espera' });
  }

  acabar(g) {
    clearTimeout(g.reloj);
    if (g.hecho) return;
    g.hecho = true;
    for (const q of g.gente) if (!g.listos.has(q.j)) g.listos.set(q.j, licuar(q.suertes, []));
    const r = [...g.listos.values()], rpm = r.reduce((a, v) => a + v.rpm, 0) / r.length, s = this.reglas.sabores;
    const cubo = mezclar(g.bayas.map((k) => s[k]), new Set(g.bayas).size < g.bayas.length, rpm, this.azar);
    for (const { j } of g.gente) {
      j.licua = null;
      const cupo = this.juego.concursos.guardarCubo(j, { ...cubo, f: [...cubo.f] });
      this.enviar(j, { fase: 'cubo', cubo, rpm: Math.round(rpm * 100) / 100, golpes: g.listos.get(j).golpes, ...(cupo ? {} : { lleno: true }) });
      this.juego.concursos.enviarCubos(j);
    }
  }

  salir(j) {
    this.salas.salir(j);
    if (j.licua?.juego) this.fin(j, []); // la BAYA ya se gastó: se lleva lo que salga
    j.licua = null;
  }

  alSalir(j) { this.salir(j); }
  cerrarTodo() { this.salas.cerrar(); }

  mensaje(j, m) {
    if (!this.reglas || !this.juego.concursos.activa(j) || j.pelea || j.concurso) return undefined;
    if (m.accion === 'baya') return this.poner(j, m.obj);
    if (m.accion === 'fin') return this.fin(j, m.toques);
    if (m.accion === 'ya') return this.salas.ya(j);
    if (m.accion === 'salir') { this.salir(j); return this.enviar(j, { fase: 'nada' }); }
    return undefined;
  }
}
