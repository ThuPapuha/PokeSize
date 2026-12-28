// El CASINO (Malvalona, Azulona y Trigal): quién vende las FICHAS, quién cambia los premios y las reglas de las máquinas.
// Lo usan el servidor (servidor/casino.mjs, que es quien sortea) y el navegador (publico/casino.js, que lo dibuja).
import { casillaDeEnfrente } from './reglas.js';

export const MAX_FICHAS = 9999;
export const PAGO_FICHA = 10; // dinero recibido en caja por una ficha
export const VENTA_FICHAS = [[50, 1000], [500, 10000]]; // [fichas, dinero], como en la ROM

// Por mapa: el número (en la ROM) de quien vende fichas, de los mostradores de premios y de quien te regala unas pocas
export const CASINOS = {
  '10.3': { fichas: 3, premios: { 4: 'malvalona' } },
  '38.49': { fichas: 2, regalan: { 5: 10, 9: 20, 10: 20 } },
  '38.50': { premios: { 3: 'azulonaPokemon', 4: 'azulonaMt', 5: 'azulonaObjetos' } },
  '34.73': { fichas: 1, premios: { 2: 'trigalMt', 3: 'trigalPokemon' } },
};
export const esDelCasino = (mapa, i) => {
  const c = CASINOS[mapa];
  return Boolean(c && (c.fichas === i || c.premios?.[i] || c.regalan?.[i]));
};

// La máquina que tienes enfrente: las tragaperras se miran de lado y la mesa de la ruleta, desde cualquiera. null si no hay
export function maquinaDe(mapa, x, y, dir) {
  if (!CASINOS[mapa?.id]?.fichas) return null;
  const [tx, ty] = casillaDeEnfrente(mapa, x, y, dir);
  const c = (mapa.carteles ?? []).find((k) => k.x === tx && k.y === ty && (k.dir === 0 || k.dir === dir) && /MONEDERO/.test(k.textos?.[0] ?? ''));
  return c ? { juego: c.dir === 0 ? 'ruleta' : 'tragaperras', textos: c.textos } : null;
}

// ---- Tragaperras: tres rodillos de 21 figuras. Con 1 ficha juega la línea del medio; con 2, las tres; con 3, también
// las diagonales. Tres iguales en una línea pagan. Lo que devuelven a la larga: 56 %, 84 % y 94 % (casino.test.mjs).
export const FIGURAS = ['siete', 'pikachu', 'staryu', 'magikarp', 'baya', 'ficha'];
export const PAGOS = [300, 90, 30, 15, 9, 6];
export const RODILLOS = [
  [0, 5, 4, 3, 5, 2, 4, 5, 1, 3, 4, 5, 2, 3, 5, 4, 1, 5, 2, 4, 3],
  [0, 4, 5, 2, 3, 5, 4, 1, 5, 3, 4, 5, 2, 4, 3, 5, 1, 4, 2, 5, 3],
  [0, 3, 5, 4, 2, 5, 3, 4, 5, 1, 4, 3, 5, 2, 4, 5, 3, 1, 5, 4, 2],
];
export const LINEAS = [[0, 0, 0], [-1, -1, -1], [1, 1, 1], [-1, 0, 1], [1, 0, -1]];
const LINEAS_POR_FICHA = [0, 1, 3, 5];
export const figuraEn = (r, parada, fila) => RODILLOS[r][(parada + fila + RODILLOS[r].length) % RODILLOS[r].length];

// paradas: dónde quedó cada rodillo. { gana, lineas: [las que pagaron] }
export function pagoTragaperras(paradas, apuesta) {
  let gana = 0;
  const lineas = [];
  LINEAS.slice(0, LINEAS_POR_FICHA[apuesta] ?? 0).forEach((filas, k) => {
    const [a, b, c] = filas.map((f, r) => figuraEn(r, paradas[r], f));
    if (a === b && b === c) { gana += PAGOS[a]; lineas.push(k); }
  });
  return { gana, lineas };
}

// ---- Ruleta: 12 casillas (4 POKéMON por 3 colores). A una casilla paga 12 veces; a un POKéMON, 4; a un color, 3.
export const RULETA_POKEMON = [360, 298, 300, 296]; // Wynaut, Azurill, Skitty y Makuhita
export const RULETA_COLORES = ['naranja', 'verde', 'morado'];
export const RULETA_CASILLAS = RULETA_POKEMON.length * RULETA_COLORES.length;
export const APUESTAS_RULETA = [1, 3, 10, 50];
// a qué se puede apostar: { a: 'casilla' | 'pokemon' | 'color', k }; casilla = color * 4 + pokemon
const CUANTAS = { casilla: RULETA_CASILLAS, pokemon: RULETA_POKEMON.length, color: RULETA_COLORES.length };
export const apuestaValida = (a, k) => Object.hasOwn(CUANTAS, a) && Number.isInteger(k) && k >= 0 && k < CUANTAS[a];
export function pagoRuleta(sale, a, k, apuesta) {
  const pokemon = sale % RULETA_POKEMON.length, color = Math.floor(sale / RULETA_POKEMON.length);
  const acierta = { casilla: sale === k, pokemon: pokemon === k, color: color === k }[a];
  return acierta ? apuesta * { casilla: 12, pokemon: 4, color: 3 }[a] : 0;
}
