// Crecimiento de los Pokémon (lo usan el servidor y el navegador): naturalezas, IV, EV, la fórmula de las
// características, las curvas de experiencia y cuánto se gana al vencer. Todo como en los juegos de la
// generación 5 en adelante (la base de Quetzal es pokeemerald-expansion).

// Las 25 naturalezas en el orden del juego. Cada una sube un 10 % una característica y baja otra un 10 %
// (las 5 de la diagonal no cambian nada).
export const NATURALEZAS = [
  'Fuerte', 'Huraña', 'Audaz', 'Firme', 'Pícara',
  'Osada', 'Dócil', 'Plácida', 'Agitada', 'Floja',
  'Miedosa', 'Activa', 'Seria', 'Alegre', 'Ingenua',
  'Modesta', 'Afable', 'Mansa', 'Tímida', 'Alocada',
  'Serena', 'Amable', 'Grosera', 'Cauta', 'Rara',
];
export const NUM_NATURALEZAS = NATURALEZAS.length;
// En el mismo orden que los EV del equipo.
export const BAYAS_EV = ['Pomeg Berry', 'Kelpsy Berry', 'Qualot Berry', 'Hondew Berry', 'Grepa Berry', 'Tamato Berry'];
// Características en el orden de este proyecto: PS, Ataque, Defensa, Ataque Especial, Defensa Especial, Velocidad
export const STATS = ['ps', 'at', 'df', 'ae', 'de', 've'];
export const NOMBRE_CORTO = ['PS', 'Ata', 'Def', 'AtE', 'DfE', 'Vel'];
// El juego ordena las naturalezas por Ataque, Defensa, Velocidad, Ataque Especial y Defensa Especial
const ORDEN_JUEGO = [1, 2, 5, 3, 4];

export const MAX_IV = 31;
export const MAX_EV = 252;
export const MAX_EV_TOTAL = 510;
export const NIVEL_MAX = 100;

const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
export const esNaturaleza = (n) => entero(n, 0, NUM_NATURALEZAS - 1);

// { sube, baja } con índices de STATS, o null si la naturaleza es neutra
export function efectoNaturaleza(n) {
  if (!esNaturaleza(n)) return null;
  const sube = ORDEN_JUEGO[Math.floor(n / 5)], baja = ORDEN_JUEGO[n % 5];
  return sube === baja ? null : { sube, baja };
}

// "Firme (+Ata −AtE)"
export function describirNaturaleza(n) {
  const e = efectoNaturaleza(n);
  const nombre = NATURALEZAS[n] ?? '?';
  return e ? `${nombre} (+${NOMBRE_CORTO[e.sube]} −${NOMBRE_CORTO[e.baja]})` : `${nombre} (neutra)`;
}

export const ivsValidos = (v) => Array.isArray(v) && v.length === 6 && v.every((x) => entero(x, 0, MAX_IV));
export const evsValidos = (v) => Array.isArray(v) && v.length === 6 && v.every((x) => entero(x, 0, MAX_EV))
  && v.reduce((a, b) => a + b, 0) <= MAX_EV_TOTAL;

// Características reales. base, ivs y evs en el orden de STATS.
export function calcularStats(base, nivel, ivs = [31, 31, 31, 31, 31, 31], evs = [0, 0, 0, 0, 0, 0], naturaleza = 0) {
  const e = efectoNaturaleza(naturaleza);
  const st = base.map((b, i) => {
    const x = Math.floor(((2 * b + ivs[i] + Math.floor(evs[i] / 4)) * nivel) / 100);
    if (i === 0) return x + nivel + 10;
    let v = x + 5;
    if (e?.sube === i) v = Math.floor((v * 110) / 100);
    if (e?.baja === i) v = Math.floor((v * 90) / 100);
    return v;
  });
  if (base[0] === 1) st[0] = 1; // Shedinja
  return { ps: st[0], at: st[1], df: st[2], ae: st[3], de: st[4], ve: st[5] };
}

// ---------------------------------------------------------------- experiencia

// Curvas (GROWTH_* de la expansión): 0 media rápida, 1 errática, 2 fluctuante, 3 media lenta, 4 rápida, 5 lenta.
// Quetzal Alpha 9 pone a casi todas las especies en la media lenta.
export const CURVAS = ['Media rápida', 'Errática', 'Fluctuante', 'Media lenta', 'Rápida', 'Lenta'];
export const curvaValida = (c) => (entero(c, 0, 5) ? c : 0);

// Experiencia total que hace falta para estar en el nivel n
export function expParaNivel(curva, n) {
  if (!entero(n, 1, NIVEL_MAX) || n === 1) return 0;
  const c = n ** 3;
  switch (curvaValida(curva)) {
    case 1: // errática
      if (n < 50) return Math.floor((c * (100 - n)) / 50);
      if (n < 68) return Math.floor((c * (150 - n)) / 100);
      if (n < 98) return Math.floor((c * Math.floor((1911 - 10 * n) / 3)) / 500);
      return Math.floor((c * (160 - n)) / 100);
    case 2: // fluctuante
      if (n < 15) return Math.floor((c * (Math.floor((n + 1) / 3) + 24)) / 50);
      if (n < 36) return Math.floor((c * (n + 14)) / 50);
      return Math.floor((c * (Math.floor(n / 2) + 32)) / 50);
    case 3: return Math.max(0, Math.floor((6 * c) / 5 - 15 * n * n + 100 * n - 140)); // media lenta
    case 4: return Math.floor((4 * c) / 5); // rápida
    case 5: return Math.floor((5 * c) / 4); // lenta
    default: return c; // media rápida
  }
}

// Nivel que corresponde a una cantidad de experiencia
export function nivelPorExp(curva, exp) {
  let n = 1;
  while (n < NIVEL_MAX && exp >= expParaNivel(curva, n + 1)) n++;
  return n;
}

// La experiencia de un Pokémon vale si cae dentro de su nivel
export function expValida(curva, nivel, exp) {
  if (!entero(exp, 0, 2 ** 31) || !entero(nivel, 1, NIVEL_MAX)) return false;
  if (exp < expParaNivel(curva, nivel)) return false;
  return nivel === NIVEL_MAX ? exp === expParaNivel(curva, NIVEL_MAX) : exp < expParaNivel(curva, nivel + 1);
}

// Experiencia por vencer a un Pokémon (fórmula escalada de la 5.ª generación en adelante).
// base: la experiencia base del vencido; entrenador: si era de un entrenador (x1,5);
// participo: si peleó (los que no, la mitad, como con el Repartir Experiencia).
export function expGanada({ base, nivelRival, nivel, entrenador = false, participo = true, ajeno = false }) {
  if (!entero(base, 0, 65535) || !entero(nivelRival, 1, NIVEL_MAX) || !entero(nivel, 1, NIVEL_MAX)) return 0;
  const a = Math.floor((base * nivelRival) / 5);
  const escala = ((2 * nivelRival + 10) / (nivelRival + nivel + 10)) ** 2.5;
  let exp = Math.floor(a * escala) + 1;
  if (entrenador) exp = Math.floor((exp * 3) / 2);
  if (!participo) exp = Math.max(1, Math.floor(exp / 2));
  if (ajeno) exp = Math.floor((exp * 3) / 2); // los que llegaron por un intercambio
  return exp;
}

// Suma los EVs que da el vencido sin pasarse de 252 por característica ni de 510 en total.
// Devuelve los EVs nuevos (no toca los de entrada).
export function sumarEvs(evs, rendimiento) {
  const r = [...evs];
  let total = r.reduce((a, b) => a + b, 0);
  for (let i = 0; i < 6; i++) {
    const quiere = Math.max(0, rendimiento?.[i] | 0);
    const cabe = Math.min(quiere, MAX_EV - r[i], MAX_EV_TOTAL - total);
    if (cabe > 0) { r[i] += cabe; total += cabe; }
  }
  return r;
}
