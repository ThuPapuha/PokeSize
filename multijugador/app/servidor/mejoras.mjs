// Los objetos que mejoran a un POKéMON fuera de la pelea: vitaminas, plumas y mochis (EV), los de IV y las chapas, mentas
// (naturaleza), la Cápsula y el Parche de habilidad, los caramelos y los teralitos. Lo que hace cada uno es lo que dice su
// descripción en la ROM. Los usa Mochila.usar. Se calcula sobre una copia: nada de aquí toca la cuenta.
import { BAYAS_EV, NATURALEZAS, NIVEL_MAX, MAX_EV, MAX_EV_TOTAL, MAX_IV, expParaNivel, nivelPorExp } from '../publico/crecimiento.js';
import { TIPOS } from '../publico/reglas.js';
import { curvaDe } from './combate/pokemon.mjs';

const STAT = ['los PS', 'el Ataque', 'la Defensa', 'el Ataque Especial', 'la Defensa Especial', 'la Velocidad'];
// [característica, cuántos EV]
const EVS = {
  'HP Up': [0, 10], Protein: [1, 10], Iron: [2, 10], Calcium: [3, 10], Zinc: [4, 10], Carbos: [5, 10],
  'Health Feather': [0, 1], 'Muscle Feather': [1, 1], 'Resist Feather': [2, 1], 'Genius Feather': [3, 1], 'Clever Feather': [4, 1], 'Swift Feather': [5, 1],
  'Health Mochi': [0, 10], 'Muscle Mochi': [1, 10], 'Resist Mochi': [2, 10], 'Genius Mochi': [3, 10], 'Clever Mochi': [4, 10], 'Swift Mochi': [5, 10],
};
const UN_IV = new Set(['IV Up', 'Bottle Cap']), TODOS_IV = new Set(['IV Max', 'Gold Bottle Cap']);
const EXP = { 'Exp. Candy XS': 100, 'Exp. Candy S': 800, 'Exp. Candy M': 3000, 'Exp. Candy L': 10000, 'Exp. Candy XL': 30000 };
// Las tiendas no venden niveles, experiencia ni IV. El casino y el Frente conservan sus propias restricciones.
const SIN_VENTA = new Set([...Object.keys(EXP), ...UN_IV, ...TODOS_IV, 'Rare Candy', 'Max Candy']);
export const sinVenta = (en) => SIN_VENTA.has(en);
export const PRODUCTOS_EV = [...Object.keys(EVS), 'Fresh Start Mochi', ...BAYAS_EV];
export const EQUIPO_EV = ['Macho Brace', 'Power Weight', 'Power Bracer', 'Power Belt', 'Power Lens', 'Power Band', 'Power Anklet', 'Destiny Knot'];
const RESERVADOS = new Set([
  ...PRODUCTOS_EV, ...EQUIPO_EV, ...SIN_VENTA, 'Ability Capsule', 'Ability Patch', 'Shiny Charm',
]);
export const reservado = (en) => RESERVADOS.has(en) || en?.endsWith(' Mint');

// El nivel al que llega el Maxicaramelo según tus medallas (la tabla de la ROM); con la liga ganada, 100
export const TOPES = {
  hoenn: [15, 19, 24, 29, 31, 33, 42, 46, 58], johto: [11, 16, 21, 25, 31, 36, 38, 45, 56], kanto: [14, 21, 24, 29, 43, 43, 47, 50, 63],
};
export const topeDe = (region, medallas, campeon) => (campeon ? NIVEL_MAX : (TOPES[region] ?? TOPES.hoenn)[Math.min(8, Math.max(0, medallas))]);

const menta = (nombre) => (/^Menta /.test(nombre) ? NATURALEZAS.indexOf(nombre.slice(6)) : -1);
const teralito = (nombre) => (/^Teralito /.test(nombre) ? TIPOS.indexOf(nombre.slice(9)) : -1);

// ¿Es de estos?
export function esMejora(datos, id) {
  const en = datos.enObj(id), n = datos.nombreObj(id);
  return Boolean(EVS[en] || BAYAS_EV.includes(en) || UN_IV.has(en) || TODOS_IV.has(en) || EXP[en] || ['Ability Capsule', 'Ability Patch', 'Fresh Start Mochi', 'Max Candy', 'Reset Tera Shard'].includes(en) || menta(n) >= 0 || teralito(n) >= 0);
}

// Subirle la experiencia: { set, textos }. Aprende lo de cada nivel si le cabe
export function conExp(datos, s, exp, quien) {
  const e = datos.especie(s.especie), curva = curvaDe(e), n = { ...s, movimientos: [...s.movimientos], exp: Math.min(exp, expParaNivel(curva, NIVEL_MAX)) }, textos = [];
  n.nivel = nivelPorExp(curva, n.exp);
  if (n.nivel > s.nivel) textos.push(`¡${quien} subió al nivel ${n.nivel}!`);
  const quiere = [];
  for (let nivel = s.nivel + 1; nivel <= n.nivel; nivel++) {
    for (const [m, nv] of e.nv || []) {
      if (nv !== nivel || !(m > 0) || n.movimientos.includes(m) || !datos.aprende[n.especie]?.has(m)) continue;
      if (n.movimientos.length < 4) { n.movimientos.push(m); textos.push(`¡Aprendió ${datos.nombreMov(m)}!`); } else quiere.push(datos.nombreMov(m));
    }
  }
  if (quiere.length) textos.push(`Ya puede aprender ${quiere.slice(-4).join(', ')} (cámbialo en tu equipo, E).`);
  return { set: n, textos };
}

// Usar uno: { set, texto, sube? } (sube: cambió de nivel) o null si no tendría efecto. azar(n): entero de 0 a n-1; tope: ver topeDe
export function mejorar(datos, s, id, { quien, azar = (n) => Math.floor(Math.random() * n), tope = NIVEL_MAX }) {
  const en = datos.enObj(id), n = datos.nombreObj(id), e = datos.especie(s.especie);
  const baja = BAYAS_EV.indexOf(en);
  if (baja >= 0) {
    if (!s.evs[baja]) return null;
    const evs = [...s.evs];
    evs[baja] = Math.max(0, evs[baja] - 10);
    return { set: { ...s, evs }, texto: `Disminuyeron los puntos base de ${STAT[baja]} de ${quien}.` };
  }
  if (EVS[en]) {
    const [k, cuantos] = EVS[en], total = s.evs.reduce((a, b) => a + b, 0), cabe = Math.min(cuantos, MAX_EV - s.evs[k], MAX_EV_TOTAL - total);
    return cabe > 0 ? { set: { ...s, evs: s.evs.map((v, i) => (i === k ? v + cabe : v)) }, texto: `¡Aumentó ${STAT[k]} de ${quien}!` } : null;
  }
  if (en === 'Fresh Start Mochi') return s.evs.some(Boolean) ? { set: { ...s, evs: [0, 0, 0, 0, 0, 0] }, texto: `Los puntos base de ${quien} volvieron a cero.` } : null;
  if (UN_IV.has(en) || TODOS_IV.has(en)) {
    const faltan = [0, 1, 2, 3, 4, 5].filter((i) => s.ivs[i] < MAX_IV), sube = TODOS_IV.has(en) ? faltan : faltan.length ? [faltan[azar(faltan.length)]] : [];
    if (!sube.length) return null;
    return { set: { ...s, ivs: s.ivs.map((v, i) => (sube.includes(i) ? MAX_IV : v)) }, texto: sube.length > 1 ? `¡El potencial de ${quien} llegó al máximo!` : `¡El potencial de ${STAT[sube[0]]} de ${quien} llegó al máximo!` };
  }
  if (en === 'Ability Capsule' || en === 'Ability Patch') {
    const oculta = 2, otra = en === 'Ability Patch' ? (s.habilidad === oculta ? 0 : oculta) : s.habilidad === oculta ? -1 : 1 - s.habilidad;
    if (!e.h[otra] || e.h[otra] === (e.h[s.habilidad] || e.h[0])) return null;
    return { set: { ...s, habilidad: otra }, texto: `¡La habilidad de ${quien} ahora es ${datos.nombreHab(e.h[otra])}!` };
  }
  const naturaleza = menta(n), tipo = teralito(n);
  if (naturaleza >= 0) return naturaleza === s.naturaleza ? null : { set: { ...s, naturaleza }, texto: `¡${quien} olió la menta y ahora es de naturaleza ${NATURALEZAS[naturaleza]}!` };
  if (tipo >= 0 || en === 'Reset Tera Shard') {
    const tera = tipo >= 0 ? tipo : e.t[0];
    return tera === s.tera ? null : { set: { ...s, tera }, texto: `¡El Teratipo de ${quien} ahora es ${TIPOS[tera]}!` };
  }
  if (EXP[en] || en === 'Max Candy') {
    if (s.nivel >= (EXP[en] ? NIVEL_MAX : tope)) return null;
    const r = conExp(datos, s, EXP[en] ? s.exp + EXP[en] : expParaNivel(curvaDe(e), tope), quien);
    return { set: r.set, texto: r.textos.join(' ') || `¡${quien} ganó ${r.set.exp - s.exp} puntos de experiencia!`, sube: r.set.nivel > s.nivel };
  }
  return null;
}
