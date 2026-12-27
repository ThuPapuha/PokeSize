// Lo que comparten el servidor (servidor/concursos.mjs, servidor/licuadora.mjs) y el navegador (publico/concurso.js) sobre los
// CONCURSOS POKéMON y la LICUABAYAS: quién atiende en cada mapa, las categorías, los POKéCUBOS y cómo gira la licuadora.
export const CATEGORIAS = ['CARISMA', 'BELLEZA', 'DULZURA', 'INGENIO', 'DUREZA'];
export const RANGOS = ['NORMAL', 'ALTO', 'AVANZADO', 'EXPERTO'];
export const SABORES = ['picante', 'seco', 'dulce', 'amargo', 'ácido'];
export const MAX_CONDICION = 255, MAX_CUBOS = 40, TURNOS = 5;

// Quién atiende (número del NPC en la ROM) y qué se mira. La LICUABAYAS: con cuántos licúas (0: con tus amigos)
export const ATIENDEN = {
  '13.4': { recepcion: 1, amigos: 2, licuadoras: [{ x: 23, y: 5, con: 'amigos', n: 0 }, { x: 23, y: 9, con: 'tres', n: 3 }, { x: 27, y: 5, con: 'uno', n: 1 }, { x: 27, y: 9, con: 'dos', n: 2 }] },
  '35.69': { licuadoras: [{ x: 13, y: 7, con: 'tres', n: 3 }, { x: 17, y: 7, con: 'maestro', n: 1 }, { x: 17, y: 11, con: 'dos', n: 2 }] },
  '13.3': { director: 1, marcos: [[[10, 6], [11, 6]], [[18, 6], [19, 6]], [[14, 10], [15, 10]], [[6, 10], [7, 10]], [[2, 6], [3, 6]]] },
  '9.6': { fans: 5 },
};
const suyos = (m) => [m.recepcion, m.amigos, m.director, m.fans].filter(Number.isInteger);
export const atiendeConcurso = (mapa, i) => Object.hasOwn(ATIENDEN, mapa) && suyos(ATIENDEN[mapa]).includes(i);
export const licuadoraEn = (mapa, x, y) => (Object.hasOwn(ATIENDEN, mapa) && ATIENDEN[mapa].licuadoras?.find((l) => l.x === x && l.y === y)) || null;
export const marcoEn = (mapa, x, y) => (Object.hasOwn(ATIENDEN, mapa) ? ATIENDEN[mapa].marcos?.findIndex((m) => m.some(([a, b]) => a === x && b === y)) ?? -1 : -1);

const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
// La condición de un POKéMON: [carisma, belleza, dulzura, ingenio, dureza, brillo], y sus CINTAS: [nivel ganado en cada categoría (0 a 4), retratos]
export const condicion = (s) => (Array.isArray(s?.cc) && s.cc.length === 6 && s.cc.every((v) => entero(v, 0, MAX_CONDICION)) ? s.cc : [0, 0, 0, 0, 0, 0]);
export const cintas = (s) => (Array.isArray(s?.ci) && s.ci.length === 6 && s.ci.every((v) => entero(v, 0, 5)) ? s.ci : [0, 0, 0, 0, 0, 0]);
export function limpiarConcurso(s, set) {
  const cc = condicion(s), ci = cintas(s);
  if (cc.some(Boolean)) set.cc = [...cc];
  if (ci.some(Boolean)) set.ci = [...ci];
}

// ---------------------------------------------------------------- los POKéCUBOS: { f: [cinco sabores], t (textura) }

// A cada naturaleza le gusta un sabor y le disgusta otro (los de la característica que sube y la que baja): +10 % o -10 %.
// El orden de las características en la naturaleza es ataque, defensa, velocidad, ataque especial y defensa especial
const SABOR_DE = [0, 4, 2, 1, 3];
export function gustos(naturaleza) {
  const sube = Math.floor(naturaleza / 5), baja = naturaleza % 5;
  return sube === baja ? { gusta: -1, disgusta: -1 } : { gusta: SABOR_DE[sube], disgusta: SABOR_DE[baja] };
}

const NOMBRE_COLOR = ['ROJO', 'AZUL', 'ROSA', 'VERDE', 'AMARILLO'];
const NOMBRE_MEZCLA = ['MORADO', 'AÑIL', 'MARRÓN', 'CELESTE', 'OLIVA'];
// El color de un POKéCUBO: el del sabor que más tiene; con dos, su mezcla; con tres, gris; con cuatro, blanco
export function colorCubo({ f }) {
  const con = [0, 1, 2, 3, 4].filter((k) => f[k] > 0).sort((a, b) => f[b] - f[a]);
  if (f.some((v) => v >= 50)) return { id: 'dorado', nombre: 'DORADO' };
  if (con.length === 1) return { id: `puro${con[0]}`, nombre: NOMBRE_COLOR[con[0]] };
  if (con.length === 2) return { id: `mezcla${con[0]}`, nombre: NOMBRE_MEZCLA[con[0]] };
  if (con.length === 3) return f.filter(Boolean).every((v) => v === 2) ? { id: 'negro', nombre: 'NEGRO' } : { id: 'gris', nombre: 'GRIS' };
  return { id: 'blanco', nombre: 'BLANCO' };
}
export const nivelCubo = ({ f }) => Math.max(...f);
export const cuboValido = (c) => Boolean(c && Array.isArray(c.f) && c.f.length === 5 && c.f.every((v) => entero(v, 0, 255)) && c.f.some(Boolean) && entero(c.t, 0, 255));

// Un POKéMON se come un cubo: su condición nueva (null si ya no quiere más)
export function comer(cc, naturaleza, cubo) {
  if (cc[5] >= MAX_CONDICION) return null;
  const { gusta, disgusta } = gustos(naturaleza);
  const f = cubo.f.map((v, k) => (v && k === gusta ? v + Math.max(1, Math.floor(v / 10)) : v && k === disgusta ? v - Math.max(1, Math.floor(v / 10)) : v));
  return [...f.map((v, k) => Math.min(MAX_CONDICION, cc[k] + v)), Math.min(MAX_CONDICION, cc[5] + cubo.t)];
}

// El POKéCUBO que sale de unas bayas [[cinco sabores, textura], ...] a tantas vueltas por minuto. azar(n): de 0 a n - 1
export function mezclar(bayas, iguales, rpm, azar) {
  if (iguales) { // dos bayas iguales: sale NEGRO
    const f = [0, 0, 0, 0, 0], libres = [0, 1, 2, 3, 4];
    for (let k = 0; k < 3; k++) f[libres.splice(azar(libres.length), 1)[0]] = 2;
    return { f, t: 0 };
  }
  const suma = [0, 1, 2, 3, 4].map((k) => bayas.reduce((a, b) => a + b[k], 0));
  const f = suma.map((v, k) => v - suma[(k + 1) % 5]), menos = f.filter((v) => v < 0).length, mult = Math.floor(rpm / 3.33) + 100;
  const r = f.map((v) => (v > menos ? Math.min(255, Math.round((v - menos) * mult / 100)) : 0));
  const t = Math.max(0, Math.floor(bayas.reduce((a, b) => a + b[5], 0) / bayas.length) - bayas.length);
  return r.some(Boolean) ? { f: r, t } : mezclar(bayas, true, rpm, azar);
}

// ---------------------------------------------------------------- la LICUABAYAS

export const LICUA = { largo: 100, perfecto: 14, bien: 34, minRpm: 12, maxRpm: 110, frena: 0.0016, paso: 10, tope: 60000 };
const vuelta = (a) => ((a % 360) + 360) % 360;
const lejos = (a, b) => { const d = Math.abs(vuelta(a) - vuelta(b)); return Math.min(d, 360 - d); };
export const marcaDe = (k, n) => vuelta(k * (360 / n)); // dónde está la marca de cada quien; la tuya es la 0

// La licuadora girando, de 10 en 10 ms. suertes[k]: lo que hace el compañero k cada vez que le pasa la flecha (0 falla, 1 bien, 2 perfecto).
// Es la misma cuenta aquí y en el servidor: con los mismos toques sale lo mismo.
export class Licuadora {
  constructor(suertes, n = suertes.length + 1) {
    Object.assign(this, { suertes, n, ang: 180, rpm: LICUA.minRpm, max: LICUA.minRpm, lleva: 0, ms: 0, veces: suertes.map(() => 0), golpes: [0, 0, 0], ultimo: null });
  }

  get acabo() { return this.lleva >= LICUA.largo || this.ms >= LICUA.tope; }

  golpe(q) { // 2 perfecto, 1 bien, 0 falla
    this.rpm = Math.max(LICUA.minRpm, Math.min(LICUA.maxRpm, this.rpm + (q === 2 ? 8 : q === 1 ? 4 : -7) * (3 / (this.n + 1))));
    this.max = Math.max(this.max, this.rpm);
  }

  avanzar(ms) { // hasta ese momento
    while (this.ms + LICUA.paso <= ms && !this.acabo) {
      const antes = this.ang, giro = this.rpm * 0.006 * LICUA.paso; // grados por paso
      this.ang = antes + giro;
      this.suertes.forEach((s, k) => {
        const m = marcaDe(k + 1, this.n);
        if (vuelta(m - antes) <= giro && vuelta(m - antes) > 0) this.golpe(s[this.veces[k]++ % s.length]);
      });
      this.ang = vuelta(this.ang);
      this.rpm = Math.max(LICUA.minRpm, this.rpm - LICUA.frena * LICUA.paso);
      this.lleva += this.rpm * LICUA.paso / 10000; // a 60 vueltas por minuto, unos 17 segundos
      this.ms += LICUA.paso;
    }
  }

  tocar(ms) { // pulsaste A
    this.avanzar(ms);
    if (this.acabo) return 0;
    const d = lejos(this.ang, 0), q = d <= LICUA.perfecto ? 2 : d <= LICUA.bien ? 1 : 0;
    this.golpes[q]++;
    this.golpe(q);
    return q;
  }
}
// Una partida entera: { rpm (la máxima), golpes }
export function licuar(suertes, toques) {
  const l = new Licuadora(suertes);
  let ultimo = -1000;
  for (const ms of toques) if (ms - ultimo >= 80) { ultimo = ms; l.tocar(ms); }
  l.avanzar(LICUA.tope);
  return { rpm: Math.round(l.max * 100) / 100, ms: l.ms, golpes: l.golpes };
}
