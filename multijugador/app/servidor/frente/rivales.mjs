// Los rivales del FRENTE BATALLA y las TIENDAS: quién te toca según cuántos desafíos seguidos llevas, y con qué equipo
// (las listas de la ROM: datos/frente.json, de herramientas/frente.mjs). Aquí también se arman los POKéMON prestados.
import { expParaNivel } from '../../publico/crecimiento.js';
import { curvaDe, sinSalud } from '../combate/pokemon.mjs';
import { eficacia } from '../combate/datos.mjs';

export const POR_DESAFIO = 7;
// Qué entrenadores salen en el primer desafío, el segundo...; y entre cuáles se escoge al séptimo (en la ROM, un poco más fuerte)
const RONDAS = [[0, 99], [80, 119], [100, 139], [120, 159], [140, 179], [160, 199], [180, 219], [200, 299]];
const SEPTIMOS = [[100, 119], [120, 139], [140, 159], [160, 179], [180, 199], [200, 219], [200, 229], [200, 299]];
const IVS = [[100, 3], [120, 6], [140, 9], [160, 12], [180, 15], [200, 18], [220, 21], [Infinity, 31]]; // los IV, según qué tan arriba está
const EV_TOTAL = 510, EV_MAX = 252, ORDEN_EV = [0, 1, 2, 5, 3, 4]; // la ROM cuenta PS, ATQ, DEF, VEL, ATE, DFE

const FRASES = [
  '¡Llevo semanas entrenando para esto!', '¡No pienso ser quien rompa tu racha… o sí!', '¡Vamos a ver de qué están hechos tu equipo y tú!', '¡A mí nadie me gana sin sudar!',
  '¡Mis POKéMON están en plena forma!', '¿Listo o lista? ¡Porque yo sí!', '¡Hoy es mi día de suerte!', '¡Que gane quien mejor conozca a sus POKéMON!', '¡Tengo una táctica que no te esperas!',
  '¡He estudiado cada tipo de memoria!', '¡Ni un paso atrás!', '¡Uf, qué nervios! Pero no voy a perder.', '¡Vine de muy lejos por este combate!', '¡Te lo advierto: no me contengo!', '¡Prepárate para lo que viene!',
  '¡Me encantan los combates difíciles!', '¡Que empiece la función!', '¡Mi equipo está sediento de victorias!',
];
const PIERDE = ['¡Vaya! No me lo esperaba.', '¡Qué equipo tan fuerte!', '¡Otra vez será!', 'Uf… me quedé sin ideas.', '¡Bien jugado!', '¡Y yo que lo tenía todo planeado!', '¡Mucha suerte en el siguiente!', 'Tengo que volver a entrenar…', '¡Eso sí que fue un combate!', '¡Me rindo ante tu talento!'];

const suma = (l) => l.reduce((a, b) => a + b, 0);

export class Rivales {
  constructor(datos, d, azar = Math.random) { Object.assign(this, { datos, d, azar }); }

  n(tope) { return Math.floor(this.azar() * tope); }
  uno(lista) { return lista[this.n(lista.length)]; }
  mezcla(lista) {
    const r = [...lista];
    for (let i = r.length - 1; i > 0; i--) { const k = this.n(i + 1); [r[i], r[k]] = [r[k], r[i]]; }
    return r;
  }

  frase() { return this.uno(FRASES); }
  lamento() { return this.uno(PIERDE); }

  // De una ficha de la ROM ([especie, 4 movimientos, objeto, en qué lleva los EV, naturaleza]) a un POKéMON para pelear
  set([especie, a, b, c, e, objeto, ev, naturaleza], nivel, iv) {
    const de = this.datos.especie(especie), cuantas = [0, 1, 2, 3, 4, 5].filter((k) => ev >> k & 1).length, evs = [0, 0, 0, 0, 0, 0];
    for (const [k, i] of ORDEN_EV.entries()) if (ev >> k & 1) evs[i] = Math.min(EV_MAX, Math.floor(EV_TOTAL / cuantas));
    const habilidades = [0, 1].filter((k) => de.h[k]), movimientos = [...new Set([a, b, c, e].filter((m) => m > 0))];
    return this.aNivel({ especie, movimientos, habilidad: habilidades.length ? this.uno(habilidades) : 0, objeto, tera: de.t[0], naturaleza, ivs: Array(6).fill(iv), evs }, nivel);
  }

  // El mismo, sano y a ese nivel (en NIVEL 50 todos pelean así; no cambia el tuyo)
  aNivel(set, nivel) { return { ...sinSalud([set])[0], nivel, exp: expParaNivel(curvaDe(this.datos.especie(set.especie)), nivel) }; }

  numero(set) { return this.datos.especie(set.especie)?.num ?? set.especie; }

  // `cuantos` distintos (ni especies ni objetos repetidos) de esas fichas
  elegir(fichas, cuantos, nivel, iv, quitar = []) {
    const r = [], usados = new Set(quitar), objetos = new Set();
    for (const f of this.mezcla(fichas)) {
      if (r.length >= cuantos) break;
      const num = this.datos.especie(f[0])?.num;
      if (!num || usados.has(num) || (f[5] && objetos.has(f[5]))) continue;
      usados.add(num);
      objetos.add(f[5]);
      r.push(this.set(f, nivel, iv));
    }
    return r;
  }

  tabla(tienda) { return tienda ? this.d.tiendas[tienda] : this.d; }
  iv(id, tienda) { return tienda ? 3 : IVS.find(([tope]) => id < tope)[1]; }

  // Entre quiénes se escoge al rival número i (desde 0) de ese desafío (desde 0)
  rango(desafio, i, tienda) {
    if (tienda) return [0, this.d.tiendas[tienda].entrenadores.length - 1];
    return (i % POR_DESAFIO === POR_DESAFIO - 1 ? SEPTIMOS : RONDAS)[Math.min(desafio, RONDAS.length - 1)];
  }

  // { id, clase, nombre, s, foto, sets }: uno que no haya salido ya
  nuevo({ desafio, i, nivel, cuantos = 3, tienda = null, vistos = [], quitar = [] }) {
    const t = this.tabla(tienda), [a, b] = this.rango(desafio, i, tienda);
    for (let intento = 0; ; intento++) {
      const id = a + this.n(b - a + 1);
      if (intento < 60 && vistos.includes(id)) continue;
      const [nombre, clase, s, foto, lista] = t.entrenadores[id], sets = this.elegir(t.listas[lista].map((k) => t.pokes[k]), cuantos, nivel, this.iv(id, tienda), quitar);
      if (sets.length < cuantos && intento < 90) continue;
      if (sets.length < cuantos) sets.push(...this.elegir(t.pokes, cuantos - sets.length, nivel, this.iv(id, tienda), sets.map((q) => this.numero(q))));
      return { id, clase, nombre, s, foto, sets };
    }
  }

  // Los que prestan en la FÁBRICA: de los mismos que llevan los rivales de ese desafío
  prestados({ desafio, nivel, cuantos = 6, tienda = null }) {
    const t = this.tabla(tienda), [a, b] = this.rango(desafio, 0, tienda), fichas = new Set();
    for (let id = a; id <= b; id++) for (const k of t.listas[t.entrenadores[id][4]]) fichas.add(k);
    return this.elegir([...fichas].map((k) => t.pokes[k]), cuantos, nivel, this.iv(a, tienda));
  }

  // El que manda en ese sitio. cual: 'plata' u 'oro'. prestados: los del JEFE de la FÁBRICA son de alquiler
  as(sitio, cual, nivel, prestados = 0) {
    const a = this.d.ases.find((x) => x.sitio === sitio);
    const sets = prestados ? this.prestados({ desafio: cual === 'oro' ? 7 : 3, nivel, cuantos: prestados }) : this.fijos(a[cual], nivel);
    return { as: cual, clase: '', nombre: a.nombre, s: a.s, foto: a.foto, sets };
  }

  // POKéMON que la ROM trae enteros: [especie, objeto, IV (uno para todos, o los seis), naturaleza, EVs, movimientos]
  fijos(lista, nivel) {
    const orden = ([ps, at, df, ve, ae, de]) => [ps, at, df, ae, de, ve]; // (la ROM pone la VELOCIDAD antes)
    return lista.map(([especie, objeto, iv, naturaleza, evs, movs]) => this.aNivel({
      especie, movimientos: movs.filter((m) => m > 0), habilidad: 0, objeto, tera: this.datos.especie(especie).t[0], naturaleza,
      ivs: Array.isArray(iv) ? orden(iv) : Array(6).fill(Math.min(31, iv)), evs: this.sinPasarse(orden(evs)),
    }, nivel));
  }

  sinPasarse(evs) {
    let queda = EV_TOTAL;
    return evs.map((v) => { const x = Math.min(v, EV_MAX, queda); queda -= x; return x; });
  }

  // Qué mecánica usa cada uno: el que lleva su megapiedra o un cristal Z (si tú también puedes usarlas)
  trucos(sets, permitidos) {
    const r = {}, vale = (k) => !permitidos || permitidos.includes(k);
    for (const [i, s] of sets.entries()) {
      if (vale('z') && this.datos.esCristalZ(s.objeto)) r[i] = 'z';
      else if (vale('mega') && s.objeto && (this.datos.especie(s.especie).fc ?? []).some((f) => f[0] === 11 && f[2] === s.objeto)) r[i] = 'mega';
    }
    return r;
  }

  // De qué tipo tiene más (la pista de la FÁBRICA); -1 si no hay uno que gane
  tipoFavorito(sets) {
    const c = {};
    for (const s of sets) for (const t of new Set(this.datos.especie(s.especie).t)) c[t] = (c[t] ?? 0) + 1;
    const [a, b] = Object.entries(c).sort((x, y) => y[1] - x[1]);
    return a && a[1] > 1 && a[1] !== b?.[1] ? Number(a[0]) : -1;
  }

  // Los `cuantos` de `sets` que mejor le van a ese equipo (la CÚPULA: cada quien deja uno fuera)
  mejores(sets, contra, cuantos = 2) {
    const pega = (a, b) => Math.max(0, ...a.movimientos.map((m) => { const d = this.datos.mov(m); return !d || d.c === 2 ? 0 : (d.p > 1 ? d.p : 60) * this.datos.especie(b.especie).t.filter((t, i, l) => l.indexOf(t) === i).reduce((n, t) => n * eficacia(d.t, t), 1); }));
    const nota = (s) => suma(contra.map((c) => pega(s, c) - pega(c, s) * 0.7));
    return sets.map((s, i) => [i, nota(s)]).sort((x, y) => y[1] - x[1]).slice(0, cuantos).map(([i]) => sets[i]);
  }

  fuerza(q) { return suma(q.sets.map((s) => suma(this.datos.especie(s.especie).b) + suma(s.ivs))) * (q.as ? 100 : 1); }
}
