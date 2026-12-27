// Un CONCURSO POKéMON por dentro, con las reglas de Esmeralda (contest.c y contest_effect.c): la primera votación (la condición),
// cinco turnos de exhibiciones con sus efectos, los combos, el público y los nervios, y la cuenta final. No sabe de jugadores ni
// de conexiones: eso es de servidor/concursos.mjs. Los números y las frases salen de datos/concursos.json.
import { TURNOS } from '../../publico/concursoReglas.js';

const AUXILIAR = [[4, 1], [0, 2], [1, 3], [2, 4], [3, 0]]; // qué más mira el público en cada categoría
// Lo que le parece al público un movimiento de otra categoría: [la del concurso][la del movimiento]
const PUBLICO = [[1, 0, -1, -1, 0], [0, 1, 0, -1, -1], [-1, 0, 1, 0, -1], [-1, -1, 0, 1, 0], [0, -1, -1, 0, 1]];
const PLENO = 5, EXTRA_PLENO = 60, EXTRA = 10, FORMA_MAX = 30;
const PANUELOS = 20; // lo que suma el PAÑUELO de su color
const FALLOS_IA = [45, 30, 15, 5]; // cuánto se equivocan al elegir los de cada nivel

// Lo que saca un POKéMON en la primera votación
export function primeraVotacion(k, c, l, panuelo = -1) {
  const v = c.map((n, i) => Math.min(255, n + (i === panuelo ? PANUELOS : 0))), [a, b] = AUXILIAR[k];
  return v[k] + Math.floor((v[a] + v[b] + l) / 2);
}

export class Exhibicion {
  // participantes: [{ n (cómo se llama), movs, c: [5], l, panuelo?, nivel? (de la IA) }]; reglas: datos/concursos.json; nombreMov(id); azar(n): de 0 a n - 1
  constructor({ k, participantes, reglas, nombreMov, azar }) {
    Object.assign(this, { k, reglas, nombreMov, azar, turno: 0, publico: 0 });
    this.p = participantes.map((q, i) => ({
      ...q, i, r1: primeraVotacion(k, q.c, q.l, q.panuelo), total: 0, ap: 0, forma: 0, atento: false, previo: 0, repite: 0, salta: 0, fuera: false,
    }));
    this.orden = this.barajar(this.p.map((q) => q.i)).sort((a, b) => this.p[b].r1 - this.p[a].r1);
  }

  get acabo() { return this.turno >= TURNOS; }

  barajar(l) { for (let i = l.length - 1; i > 0; i--) { const j = this.azar(i + 1); [l[i], l[j]] = [l[j], l[i]]; } return l; }

  efecto(mov) { return this.reglas.movs[mov]?.[0] ?? 0; }
  categoria(mov) { return this.reglas.movs[mov]?.[1] ?? 0; }
  empieza(mov) { return this.reglas.movs[mov]?.[2] ?? 0; } // el combo que empieza
  combina(antes, mov) { const q = this.empieza(antes); return q > 0 && (this.reglas.movs[mov] ?? []).slice(3).includes(q); }

  // ¿Puede exhibirse en este turno?
  puede(i) { return !this.p[i].fuera && !this.p[i].salta; }

  // Lo que elige un concursante de la casa: lo que más parece que le va a dar, con más o menos tino según su nivel
  elige(i) {
    const q = this.p[i], puesto = this.orden.indexOf(i), ultimo = this.turno === TURNOS - 1, ruido = FALLOS_IA[q.nivel ?? 0];
    let mejor = 0, nota = -Infinity;
    q.movs.forEach((mov, m) => {
      const e = this.efecto(mov), { a, s } = this.reglas.efectos[e], gusta = PUBLICO[this.k][this.categoria(mov)];
      let v = a + s * puesto * 0.4 + (gusta > 0 ? (this.publico >= PLENO - 1 ? EXTRA_PLENO : EXTRA) : gusta * 10);
      if (q.previo && this.combina(q.previo, mov) && q.atento) v += a;
      else if (this.empieza(mov) && !ultimo) v += 8;
      if (mov === q.previo && e !== 3) v -= (q.repite + 2) * 10;
      if (e === 2) v += ultimo ? 20 : -120;
      if (e === 18) v += ultimo ? 0 : -25;
      if (e === 29) v += puesto === 0 ? 2 * a : 0;
      if (e === 30) v += puesto === this.p.length - 1 ? 2 * a : 0;
      if (e === 33) v += 20 * puesto - a;
      if (e === 38) v += !ultimo && q.forma < FORMA_MAX ? 15 : -10;
      if (e === 39) v += q.forma * 2;
      if (e === 46) v += [0, 10, 20, 40, 50][this.publico] ?? 0;
      v += this.azar(2 * ruido + 1) - ruido;
      if (v > nota) { nota = v; mejor = m; }
    });
    return mejor;
  }

  // ---------------------------------------------------------------- un turno

  // elecciones[i]: el lugar del movimiento de cada quien. Devuelve los pasos para verlo: [{ t (texto), i (de quién), ... foto }]
  jugar(elecciones) {
    this.pasos = [];
    for (const q of this.p) Object.assign(q, { ap: 0, nervioso: false, inmune: false, resiste: false, reduce: 0, seguro: 0, facil: false, siguiente: null, subio: false, cat: null, hizo: this.puede(q.i) });
    this.quieto = false; // nadie más anima al público en este turno
    this.revuelto = false;
    this.orden.forEach((i, puesto) => this.exhibir(this.p[i], puesto, elecciones[i]));
    for (const i of this.orden) {
      const q = this.p[i];
      if (q.hizo && !q.nervioso) this.di(q.ap <= 0 ? 13 : q.ap < 20 ? 14 : q.ap < 40 ? 15 : q.ap < 60 ? 16 : 17, q);
      q.total += q.ap;
      if (!q.hizo && q.salta) q.salta--;
    }
    this.turno++;
    this.ordenar();
    return this.pasos;
  }

  ordenar() {
    if (this.revuelto) { this.barajar(this.orden); return; }
    const al = new Map(this.p.map((q) => [q.i, this.azar(1000)]));
    this.orden.sort((a, b) => this.p[b].ap - this.p[a].ap || al.get(a) - al.get(b));
    const de = (v) => this.orden.filter((i) => this.p[i].siguiente === v);
    this.orden = [...de(0), ...de(null), ...de(3)];
  }

  // Un paso con la foto de cómo van todos: lo que llevan en el turno, su forma, a quién mira el JUEZ y el público
  paso(t, q, extra = {}) {
    this.pasos.push({ t, i: q?.i ?? -1, ap: this.p.map((x) => x.ap), f: this.p.map((x) => x.forma / 10), j: this.p.map((x) => (x.atento ? 1 : 0)), n: this.p.map((x) => (x.nervioso ? 1 : 0)), p: this.publico, ...extra });
  }

  frase(k, a, b) { return (this.reglas.mensajes[k] ?? '').replaceAll('{A}', a?.n ?? '').replaceAll('{B}', b?.n ?? a?.n ?? '').replaceAll('{C}', a?.mov ? this.nombreMov(a.mov) : ''); }
  di(k, q, extra) { const t = this.frase(k, q); if (t) this.paso(t, q, extra); }

  exhibir(q, puesto, eleccion) {
    if (!q.hizo) { q.previo = 0; q.atento = false; return this.di(18, q); }
    const mov = q.movs[eleccion] ?? q.movs[0], e = this.efecto(mov), { a } = this.reglas.efectos[e], cat = this.categoria(mov);
    if (q.nervioso) { // no le sale nada
      Object.assign(q, { atento: false, previo: 0, repite: 0, ap: 0 });
      return this.di(55, q);
    }
    const repetido = mov === q.previo, combo = q.atento && q.previo && this.combina(q.previo, mov);
    q.repite = repetido ? q.repite + 1 : 0;
    Object.assign(q, { mov, cat, ap: a });
    this.paso(`¡${q.n} se exhibe con ${this.nombreMov(mov)}!`, q, { m: mov, c: cat });
    this.anima = PUBLICO[this.k][cat];
    this.noAburre = false;
    this.triple = false;
    this.aplicar(e, q, puesto, cat);
    // su forma: cada estrella, un corazón (o tres)
    const estrellas = q.subio ? q.forma - 10 : q.forma;
    if (estrellas > 0) q.ap += this.triple ? estrellas * 3 : estrellas;
    // los combos
    if (combo) {
      q.ap += a;
      q.atento = false;
      this.di(a >= 40 ? 88 : a >= 30 ? 87 : 86, q);
    } else {
      q.atento = this.empieza(mov) > 0;
      if (q.atento) this.di(85, q);
    }
    if (repetido && !this.noAburre) {
      q.ap -= (q.repite + 1) * 10;
      this.paso(`Pero al JUEZ no le gustó ver otra vez ${this.nombreMov(mov)}.`, q);
    }
    this.animar(q);
    q.previo = mov;
    return undefined;
  }

  // El público: sube con los movimientos de la categoría del concurso y baja con los que no pegan
  animar(q) {
    if (this.quieto && this.anima) return;
    if (this.anima > 0) {
      this.publico++;
      const lleno = this.publico >= PLENO;
      q.ap += lleno ? EXTRA_PLENO : EXTRA;
      this.di(106, q, { aplauso: lleno ? 2 : 1 });
      if (lleno) { this.publico = 0; this.paso('¡El público está entregado!', q, { aplauso: 2 }); }
    } else if (this.anima < 0) {
      this.publico = Math.max(0, this.publico - 1);
      this.paso('Al público no le dijo gran cosa.', q, { aplauso: -1 });
    }
  }

  // ---------------------------------------------------------------- los efectos

  antes(puesto) { return this.orden.slice(0, puesto).map((i) => this.p[i]).filter((o) => o.hizo && !o.nervioso); }
  despues(puesto) { return this.orden.slice(puesto + 1).map((i) => this.p[i]).filter((o) => o.hizo); }

  // Asusta a esos: jam(o) es cuánto a cada uno
  asustar(q, a, jam) {
    let hubo = false;
    if (a.length) this.di(51, q);
    for (const o of a) {
      let s = jam(o);
      if (o.inmune) { this.di(90, o); continue; }
      if (o.seguro) { o.seguro = 0; this.di(89, o); continue; }
      if (o.facil) s *= 2;
      if (o.resiste) s = Math.floor(s / 20) * 10;
      s -= o.reduce;
      if (s <= 0) { this.di(91, o); continue; }
      o.ap -= s;
      hubo = true;
      this.di(s >= 60 ? 98 : s >= 40 ? 97 : s >= 30 ? 96 : s >= 20 ? 95 : 94, o, { susto: s });
    }
    if (!hubo) this.di(99, q);
  }

  aplicar(e, q, puesto, cat) {
    const { a, s } = this.reglas.efectos[e], previos = this.antes(puesto), previo = previos.at(-1), n = this.p.length;
    const suma = (k, v) => { q.ap = v; this.di(k, q); };
    switch (e) {
      case 1: q.facil = true; this.di(45, q); break;
      case 2: q.fuera = true; this.di(46, q); break;
      case 3: this.noAburre = true; q.repite = 0; break;
      case 4: q.seguro = 1; this.di(47, q); break;
      case 5: q.inmune = true; this.di(48, q); break;
      case 6: q.reduce = 20; this.di(49, q); break;
      case 7: q.resiste = true; this.di(50, q); break;
      case 8: case 10: case 12: case 14: this.asustar(q, previos.slice(-1), () => s); break; // al de antes
      case 9: case 13: case 15: this.asustar(q, previos, () => s); break; // a todos los de antes
      case 11: this.asustar(q, previos, () => [0, 20, 20, 20, 30, 30, 40, 40, 60, 60][this.azar(10)]); break;
      case 16: { // el JUEZ deja de mirar a los demás
        const mirados = previos.filter((o) => o.atento);
        this.di(52, q);
        for (const o of mirados) { o.atento = false; this.di(53, o); }
        if (!mirados.length) this.di(99, q);
        break;
      }
      case 17: this.asustar(q, previos, (o) => (o.atento ? 50 : 10)); break;
      case 18: q.salta = 1; this.asustar(q, previos, () => 40); this.di(46, q); break;
      case 19: this.asustar(q, previos, (o) => (o.cat === cat ? 40 : 10)); break;
      case 20: case 21: case 22: case 23: case 24: this.asustar(q, previos, (o) => (o.cat === e - 20 ? 40 : 10)); break;
      case 25: this.inquietar(q, this.despues(puesto).slice(0, 1), true); break;
      case 26: this.inquietar(q, this.despues(puesto), false); break;
      case 27: { // les baja la forma
        const en = previos.filter((o) => o.forma > 0 && !o.inmune);
        this.di(59, q);
        for (const o of en) { o.forma = 0; this.di(58, o); }
        if (!en.length) this.di(102, q);
        break;
      }
      case 28: this.asustar(q, previos, (o) => (o.forma > 0 ? 40 : 10)); break;
      case 29: if (puesto === 0) suma(60, a * 3); break;
      case 30: if (puesto === n - 1) suma(61, a * 3); break;
      case 31: { const t = previos.reduce((v, o) => v + Math.max(0, o.ap), 0); if (t > 0) suma(62, a + Math.floor(t / 20) * 10); else this.di(63, q); break; }
      case 32: if (previo && previo.ap > 0) suma(64, a + previo.ap); else this.di(65, q); break;
      case 33: suma([66, 67, 68, 69][puesto] ?? 69, puesto ? 20 * puesto : 10); break;
      case 34: { const r = this.azar(10), k = r < 3 ? 0 : r < 6 ? 1 : r < 8 ? 2 : r < 9 ? 3 : 4; suma(71 + k, [10, 20, 40, 60, 80][k]); break; }
      case 35: if (previo?.cat === cat) suma(76, a * 3); break;
      case 36: if (previo && previo.cat !== cat) suma(77, a * 3); break;
      case 37: if (previo && q.ap > previo.ap) suma(78, q.ap * 2); else if (previo && q.ap < previo.ap) suma(79, 0); break;
      case 38: if (q.forma < FORMA_MAX) { q.forma += 10; q.subio = true; this.di(80, q); } else this.di(103, q); break;
      case 39: if (q.forma > 0) { this.triple = true; this.di(81, q); } else this.di(104, q); break;
      case 40: q.siguiente = 0; this.di(82, q); break;
      case 41: q.siguiente = 3; this.di(83, q); break;
      case 42: case 43: this.revuelto = true; this.di(84, q); break;
      case 44: if (this.anima <= 0) this.anima = 1; break; // anima en cualquier concurso
      case 45: this.asustar(q, previos, (o) => (o.ap > 0 ? Math.max(10, Math.ceil(o.ap / 20) * 10) : 10)); break;
      case 46: suma([70, 71, 73, 74, 75][this.publico] ?? 75, [10, 20, 30, 50, 60][this.publico] ?? 60); break;
      case 47: this.quieto = true; break; // el público se queda como está
      default: break;
    }
  }

  // Pone nerviosos a los que faltan: al siguiente, seguro; a todos, a ver a quién (con buena forma, menos)
  inquietar(q, a, seguro) {
    const libres = a.filter((o) => !o.nervioso), prob = [0, 60, 30, 20][libres.length] ?? 20;
    this.di(seguro ? 54 : 56, q);
    const caen = libres.filter((o) => !o.inmune && (seguro || this.azar(100) < prob - o.forma));
    for (const o of caen) { o.nervioso = true; this.di(55, o); }
    if (!caen.length) this.di(seguro ? 100 : 101, q);
  }

  // ---------------------------------------------------------------- el final

  // [{ i, r1, r2, total }] del primero al último
  resultado() {
    const al = this.p.map(() => this.azar(1000));
    return this.p.map((q) => ({ i: q.i, r1: q.r1, r2: q.total * 2, total: q.r1 + q.total * 2 })).sort((a, b) => b.total - a.total || b.r1 - a.r1 || al[a.i] - al[b.i]);
  }
}
