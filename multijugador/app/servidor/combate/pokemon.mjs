// Pokémon en combate: estadísticas, equipos (validación) y Pokémon salvajes.
import { ppMaximos } from '../../publico/movimientos.js';
import { limpiarConcurso } from '../../publico/concursoReglas.js';
import { T, esTipo } from './datos.mjs';
import {
  calcularStats as statsReales, esNaturaleza, ivsValidos, evsValidos, expParaNivel, expValida, curvaValida, NUM_NATURALEZAS,
} from '../../publico/crecimiento.js';
import { pesosDe, nivelSalvaje, rangoNivel, limpiarMote, limpiarTexto, NOMBRE_MAX } from '../../publico/reglas.js';

export const MAX_EQUIPO = 6;
// Problemas de estado que se quedan después de la pelea (la confusión no)
export const ESTADOS = new Set(['dor', 'con', 'par', 'que', 'ven', 'tox']);

// Generador pseudoaleatorio con semilla (mulberry32): las pruebas usan semillas fijas
export class Azar {
  constructor(semilla = (Math.random() * 2 ** 32) >>> 0) { this.s = semilla >>> 0; }
  siguiente() {
    let t = (this.s += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  entero(n) { return Math.floor(this.siguiente() * n); }
  rango(a, b) { return a + this.entero(b - a + 1); }
  prob(p) { return this.siguiente() * 100 < p; }
  elegir(lista) { return lista[this.entero(lista.length)]; }
}

// Estadísticas reales (PS, Ata, Def, AtE, DfE, Vel) con IV, EV y naturaleza (por defecto neutra)
export function calcularStats(base, nivel, ivs, evs = [0, 0, 0, 0, 0, 0], naturaleza = 0) {
  return statsReales(base, nivel, ivs, evs, naturaleza);
}

const IVS_MAX = [31, 31, 31, 31, 31, 31];
const SIN_EVS = [0, 0, 0, 0, 0, 0];
// ♀, ♂ o nada. No se guarda en el Pokémon (las partidas antiguas no traen personalidad): sale de rasgos suyos que no
// cambian al entrenar, así que siempre es el mismo.
// (genero: el que se le quedó al cambiarle los IV o la naturaleza con un objeto, o el de la Píldora Género)
export function generoDe(e, { ivs = IVS_MAX, naturaleza = 0, genero = '' } = {}) {
  if (e?.g == null || e.g === 255) return '';
  if (genero && e.g > 0 && e.g < 254) return genero;
  return e.g === 254 || ivs.reduce((n, iv) => (n * 37 + iv) & 255, naturaleza) < e.g ? '♀' : '♂';
}
// Curva de experiencia de una especie (los datos viejos no la traen: media rápida)
export const curvaDe = (e) => curvaValida(e?.cr);

// set: { especie, nivel, movimientos, habilidad, objeto, tera, naturaleza?, ivs?, evs?, exp?, ps?, pp?, estado?, shiny?, mote?, eo?, genero? } (ya
// validado). PS, PP y estado: lo que le quedó de la pelea anterior (en la historia); sin ellos, como nuevo.
// Las opciones ivs/evs son para los que no las traen en el set (los salvajes de antes).
export function crearPokemon(datos, set, { ivs = IVS_MAX, evs = SIN_EVS } = {}) {
  const e = datos.especie(set.especie);
  if (!e) throw new Error('especie inválida');
  const p = {
    especie: set.especie, original: set.especie, nivel: set.nivel, shiny: set.shiny === true, mote: set.mote ?? '', eo: set.eo ?? '', genero: set.genero ?? '', cc: set.cc ?? null, ci: set.ci ?? null, // (cc y ci: su condición y sus CINTAS de los concursos)
    ivs: ivsValidos(set.ivs) ? [...set.ivs] : [...ivs], evs: evsValidos(set.evs) ? [...set.evs] : [...evs],
    naturaleza: esNaturaleza(set.naturaleza) ? set.naturaleza : 0,
    exp: expValida(curvaDe(e), set.nivel, set.exp) ? set.exp : expParaNivel(curvaDe(e), set.nivel),
    slotHabilidad: Number.isInteger(set.habilidad) && e.h[set.habilidad] ? set.habilidad : 0,
    habilidad: e.h[set.habilidad] || e.h[0], habilidadOriginal: 0,
    objeto: set.objeto || 0, objetoOriginal: set.objeto || 0,
    movsBase: [...set.movimientos], aprendidos: [], subio: false, visto: false,
    movs: set.movimientos.map((id) => {
      const m = datos.mov(id);
      const max = ppMaximos(m);
      return { id, pp: set.pp?.[id] ?? max, max };
    }),
    teraTipo: esTipo(set.tera) ? set.tera : e.t[0],
    tera: false, mega: false, dmax: 0, gmax: false,
    estado: null, sueno: 0, toxico: 0, golpesRecibidos: 0,
    v: null,
  };
  p.habilidadOriginal = p.habilidad;
  aplicarEspecie(datos, p, set.especie, false);
  p.ps = Number.isInteger(set.ps) ? Math.max(0, Math.min(p.stats.ps, set.ps)) : p.stats.ps;
  if (p.ps > 0 && ESTADOS.has(set.estado)) {
    p.estado = set.estado;
    if (p.estado === 'dor') p.sueno = 2;
    if (p.estado === 'tox') p.toxico = 1;
  }
  return p;
}

// Cambia la especie (megaevolución, formas...). Los PS máximos no cambian salvo al crear el Pokémon.
export function aplicarEspecie(datos, p, sp, conservarPs = true) {
  const e = datos.especie(sp);
  const st = calcularStats(e.b, p.nivel, p.ivs, p.evs, p.naturaleza);
  if (conservarPs && p.stats) st.ps = p.stats.ps;
  p.especie = sp;
  p.stats = st;
  p.tipos = e.t[0] === e.t[1] ? [e.t[0]] : [e.t[0], e.t[1]];
  p.peso = e.p;
}

// ---------------------------------------------------------------- equipos

const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

// Solo se guardan movimientos gastados. Las partidas anteriores empiezan con todos los PP.
export function conservarPP(datos, set, pp) {
  if (!pp) return;
  for (const id of set.movimientos) {
    if (esEntero(pp[id], 0, ppMaximos(datos.mov(id)) - 1)) (set.pp ??= {})[id] = pp[id];
  }
}

// Valida y limpia un equipo que manda un jugador. Devuelve { equipo } o { error }.
export function validarEquipo(datos, crudo) {
  if (!Array.isArray(crudo) || !crudo.length || crudo.length > MAX_EQUIPO) return { error: 'El equipo debe tener de 1 a 6 Pokémon.' };
  const equipo = [];
  for (const [i, s] of crudo.entries()) {
    const pos = `Pokémon ${i + 1}`;
    if (!s || typeof s !== 'object' || Array.isArray(s)) return { error: `${pos}: datos inválidos.` };
    const e = datos.especie(s.especie);
    if (!e || !e.sel) return { error: `${pos}: esa especie no se puede usar.` };
    if (!esEntero(s.nivel, 1, 100)) return { error: `${pos}: el nivel va de 1 a 100.` };
    if (!Array.isArray(s.movimientos) || !s.movimientos.length || s.movimientos.length > 4) return { error: `${pos}: necesita de 1 a 4 movimientos.` };
    const movs = [];
    for (const m of s.movimientos) {
      if (!esEntero(m, 1, datos.movs.length - 1) || movs.includes(m)) return { error: `${pos}: movimiento inválido o repetido.` };
      if (!datos.aprende[s.especie]?.has(m)) return { error: `${pos}: ${e.n} no puede aprender ${datos.nombreMov(m)}.` };
      movs.push(m);
    }
    if (!esEntero(s.habilidad, 0, 2)) return { error: `${pos}: habilidad inválida.` };
    const habilidad = e.h[s.habilidad] ? s.habilidad : 0;
    const objeto = s.objeto ?? 0;
    if (objeto !== 0 && !(Number.isInteger(objeto) && datos.equipablesSet.has(objeto))) return { error: `${pos}: ese objeto no se puede equipar.` };
    const tera = s.tera ?? e.t[0];
    if (!esTipo(tera)) return { error: `${pos}: teratipo inválido.` };
    const naturaleza = s.naturaleza ?? 0;
    if (!esNaturaleza(naturaleza)) return { error: `${pos}: naturaleza inválida.` };
    const ivs = s.ivs ?? IVS_MAX;
    if (!ivsValidos(ivs)) return { error: `${pos}: los IV van de 0 a 31 (seis números).` };
    const evs = s.evs ?? SIN_EVS;
    if (!evsValidos(evs)) return { error: `${pos}: los EV van de 0 a 252 y suman 510 como mucho.` };
    const curva = curvaDe(e);
    const exp = s.exp ?? expParaNivel(curva, s.nivel);
    if (!expValida(curva, s.nivel, exp)) return { error: `${pos}: esa experiencia no es de nivel ${s.nivel}.` };
    const set = { especie: s.especie, nivel: s.nivel, movimientos: movs, habilidad, objeto, tera, naturaleza, ivs: [...ivs], evs: [...evs], exp };
    conservarPP(datos, set, s.pp);
    if (esEntero(s.ps, 0, 999)) set.ps = s.ps; // lo que le quedó (en la historia lo pone el servidor; ver sinSalud)
    if (ESTADOS.has(s.estado) && set.ps !== 0) set.estado = s.estado;
    if (s.shiny === true) set.shiny = true; // de otros colores (servidor/shiny.mjs); en la historia lo decide el servidor
    const mote = limpiarMote(s.mote), eo = limpiarTexto(s.eo, NOMBRE_MAX); // su mote y su entrenador original (servidor/oficios.mjs); igual
    if (mote) set.mote = mote;
    if (eo) set.eo = eo;
    if (['♀', '♂'].includes(s.genero)) set.genero = s.genero; // solo si ya no sale de sus IV y su naturaleza (servidor/mejoras.mjs)
    limpiarConcurso(s, set); // su condición y sus CINTAS (servidor/concursos.mjs)
    equipo.push(set);
  }
  return { equipo };
}

// ---------------------------------------------------------------- movimientos que puede tener (como en el juego)

// Lo que no cambia de un Pokémon al editarlo (para encontrar el mismo en el equipo guardado)
const mismo = (s) => [s.especie, s.nivel, s.exp, s.naturaleza, s.ivs.join('.'), s.evs.join('.')].join('|');

// ¿Puede cada Pokémon tener los movimientos que trae? Valen los que ya aprendió por nivel y los de las MT.
// mochila: la de la historia (cuentan sus MT) o null (de invitado: todas las MT). anteriores: el equipo guardado
// (los movimientos que ya sabía el mismo Pokémon se respetan: intercambios, MT que ya no tienes...).
// Devuelve el motivo, o null si todo vale.
export function revisarMovimientos(datos, equipo, { mochila = null, anteriores = null } = {}) {
  const sabian = new Map();
  for (const s of anteriores ?? []) { const k = mismo(s); sabian.set(k, new Set([...(sabian.get(k) ?? []), ...s.movimientos])); }
  for (const s of equipo) {
    const legales = datos.reglas.legales(s, mochila), ya = sabian.get(mismo(s));
    const malo = s.movimientos.find((m) => !legales.has(m) && !ya?.has(m));
    if (malo !== undefined) return `${datos.nombreEspecie(s.especie)} no puede usar ${datos.nombreMov(malo)}: ${datos.reglas.motivo(s, malo)}.`;
  }
  return null;
}

// Deja solo los movimientos que puede tener (si no queda ninguno, los últimos que aprendió por nivel).
// Devuelve el mismo set si no cambió nada.
export function sanearMovimientos(datos, s, mochila = null) {
  const legales = datos.reglas.legales(s, mochila);
  let movimientos = s.movimientos.filter((m) => legales.has(m));
  if (movimientos.length === s.movimientos.length) return s;
  for (const m of datos.reglas.ultimos(s.especie, s.nivel).reverse()) if (movimientos.length < 4 && !movimientos.includes(m) && datos.mov(m)) movimientos = [...movimientos, m];
  if (!movimientos.length) movimientos = [datos.idMov('Tackle')];
  return { ...s, movimientos };
}

// El mismo equipo como nuevo (sin PS, PP ni estado guardados): los invitados y las peleas entre jugadores
export const sinSalud = (equipo) => equipo.map(({ ps, pp, estado, ...s }) => s);
// ¿Le queda alguien que pueda pelear?
export const puedePelear = (equipo) => equipo.some((s) => s.ps !== 0);

// Equipo inicial para probar: muestra megaevolución, movimientos Z, Dinamax y teracristalización
// (naturalezas: 15 Modesta, 10 Miedosa, 13 Alegre, 3 Firme)
const INICIAL = [
  { especie: 'Venusaur', objeto: 'Venusaurite', movs: ['Giga Drain', 'Sludge Bomb', 'Earthquake', 'Synthesis'], tera: T.PLANTA, nat: 15 },
  { especie: 'Charizard', objeto: 'Life Orb', movs: ['Flamethrower', 'Air Slash', 'Dragon Pulse', 'Focus Blast'], tera: T.FUEGO, nat: 10 },
  { especie: 'Pikachu', objeto: 'Light Ball', movs: ['Thunderbolt', 'Volt Tackle', 'Iron Tail', 'Quick Attack'], tera: T.ELECTRICO, nat: 13 },
  { especie: 'Garchomp', objeto: 'Dragonium Z', movs: ['Dragon Claw', 'Earthquake', 'Stone Edge', 'Swords Dance'], tera: T.TIERRA, nat: 13 },
  { especie: 'Lapras', objeto: 'Leftovers', movs: ['Surf', 'Ice Beam', 'Thunderbolt', 'Body Slam'], tera: T.AGUA, nat: 15 },
  { especie: 'Lucario', objeto: 'Focus Sash', movs: ['Aura Sphere', 'Flash Cannon', 'Extreme Speed', 'Nasty Plot'], tera: T.LUCHA, nat: 10 },
];

export function equipoInicial(datos, nivel = 50) {
  const porNombre = new Map();
  datos.especies.forEach((e, sp) => { if (e?.sel && !porNombre.has(e.n)) porNombre.set(e.n, sp); });
  const equipo = [];
  for (const d of INICIAL) {
    const especie = porNombre.get(d.especie);
    if (especie === undefined) continue;
    // solo lo que ya puede tener a ese nivel (por nivel o con MT); lo que falte, lo último que aprendió
    const legales = datos.reglas.legales({ especie, nivel });
    const movimientos = d.movs.map((n) => datos.idMov(n)).filter((m) => m > 0 && datos.aprende[especie]?.has(m) && legales.has(m));
    for (const m of datos.reglas.ultimos(especie, nivel).reverse()) if (movimientos.length < 4 && !movimientos.includes(m) && datos.mov(m)) movimientos.push(m);
    if (!movimientos.length) movimientos.push(...(datos.aprendizaje[especie] || []).slice(0, 4));
    const objeto = datos.idObj(d.objeto);
    equipo.push({
      especie, nivel, movimientos, habilidad: 0, objeto: datos.equipablesSet.has(objeto) ? objeto : 0, tera: d.tera,
      naturaleza: d.nat, ivs: [...IVS_MAX], evs: [...SIN_EVS], exp: expParaNivel(curvaDe(datos.especie(especie)), nivel),
    });
  }
  return equipo;
}

// UNOWN sale con una letra cualquiera: la A es su especie y las demás (B … Z, ! y ?) van seguidas
const UNOWN = 201, UNOWN_B = 1001, LETRAS = 28;

// Pokémon salvaje de una tabla de encuentros ({ tasa, ranuras: [[min, max, especie] x 12] }). Las probabilidades
// y la regla del nivel son las de publico/reglas.js: las mismas que enseña el panel «Pokémon de la zona».
export function salvaje(datos, tabla, azar, nivelGuia = 0) {
  const pesos = pesosDe(tabla);
  let r = azar.entero(100), i = 0;
  while (i < pesos.length - 1 && r >= pesos[i]) { r -= pesos[i]; i++; }
  const [min, max, cual] = tabla.ranuras[i], letra = cual === UNOWN ? azar.entero(LETRAS) : 0;
  const especie = letra && datos.especie(UNOWN_B + letra - 1)?.num === UNOWN ? UNOWN_B + letra - 1 : cual;
  const e = datos.especie(especie);
  if (!e) return null;
  // para que la pelea tenga chiste, el salvaje sale a un nivel parecido al de tu primer Pokémon
  let nivel = azar.rango(...rangoNivel(min, max));
  if (nivelGuia > nivel) nivel = nivelSalvaje(nivel, nivelGuia, azar.entero(5));
  // los 4 últimos movimientos que aprende por nivel hasta su nivel (como en el juego)
  const aprendidos = [];
  for (const [m, nv] of e.nv || []) if (nv <= nivel && m > 0 && !aprendidos.includes(m)) aprendidos.push(m);
  const movimientos = aprendidos.slice(-4);
  if (!movimientos.length) movimientos.push(datos.idMov('Tackle'));
  const habilidad = e.h[1] && azar.prob(50) ? 1 : 0;
  const ivs = Array.from({ length: 6 }, () => azar.entero(32));
  return {
    set: {
      especie, nivel, movimientos, habilidad, objeto: 0, tera: e.t[0],
      naturaleza: azar.entero(NUM_NATURALEZAS), ivs, evs: [...SIN_EVS], exp: expParaNivel(curvaDe(e), nivel),
    },
    ivs,
  };
}
