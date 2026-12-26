// "Potter": el personaje de la foto, hecho sobre el protagonista chico de Quetzal (sus 18 cuadros, su contorno y
// sus poses). La gorra pasa a pelo largo oscuro, la bandana verde a bandana ninja azul con placa de metal, la ropa
// a una sudadera con estampado manga en blanco y negro, pantalón oscuro y tenis; lleva lentes redondos.
// Sale de la ROM como los demás personajes (por eso va a datos/, que no se sube); aquí solo está la receta.

// colores del chico (paleta 0x1100 de Quetzal Alpha 9) -> letra
export const LETRA = {
  '#000000': 'a', '#102139': 'b', '#293963': 'c', '#394a7b': 'd', '#7b4242': 'e', '#c64242': 'f', '#4a9452': 'g',
  '#ff635a': 'h', '#de9473': 'i', '#73ce73': 'j', '#ffc694': 'k', '#ffd6b5': 'l', '#dee7ef': 'm', '#ffffff': 'n',
};

// Paleta de 16 (el 0 es transparente). El navegador arma las partes que se pueden recolorear juntando colores
// seguidos de tono parecido: piel 1-4, bandana (y pantalón) 5-6, pelo 8-10, sudadera (placa, lentes y tenis)
// 11-14. El negro del 7 las separa: sin él el pelo gris azulado y la bandana azul quedan en una sola parte.
export const PALETA = [
  '#73c6a5',
  '#ffd6b5', '#ffc694', '#de9473', '#7b4242',
  '#3c4a9a', '#262e66',
  '#000000',
  '#6e6e8a', '#4d4d66', '#33334a',
  '#f8f8f8', '#c8c8d0', '#7a7a86', '#26262e',
  '#000000',
];
// tono de la receta -> número de color
const INDICE = {
  a: 15, b: 15, HO: 15, BO: 15, SY: 15,
  l: 1, k: 2, i: 3, e: 4,
  B2: 5, P1: 5, B1: 6, P0: 6,
  H3: 8, H2: 9, H1: 10,
  S0: 11, PL: 11, LE: 11,
  S1: 12, PM: 12, LW: 12, T2: 12,
  S2: 13, PS: 13, T1: 13,
  S3: 14, T0: 14,
};

// por cuadro: dirección, fila de abajo de la bandana (B), primera fila del cuerpo (N), de la cintura (W),
// de los tenis (S) y los pixeles de las manos (eran guantes rojos)
const F = [
  ['f', 17, 22, 27, 29, [[2, 24], [2, 25], [3, 25], [13, 24], [12, 25], [13, 25]]],
  ['b', 17, 22, 28, 29, [[2, 24], [2, 25], [3, 25], [13, 24], [12, 25], [13, 25]]],
  ['s', 17, 22, 27, 29, [[7, 25], [8, 25], [7, 26], [8, 26]]],
  ['f', 18, 23, 27, 29, [[3, 26], [4, 26], [3, 27], [4, 27]]],
  ['f', 18, 23, 27, 29, [[11, 26], [12, 26], [11, 27], [12, 27]]],
  ['b', 18, 23, 29, 30, [[12, 26], [12, 27]]],
  ['b', 18, 23, 29, 30, [[3, 26], [3, 27]]],
  ['s', 18, 23, 28, 29, [[6, 26], [7, 26], [6, 27], [7, 27]]],
  ['s', 18, 23, 28, 28, [[8, 26], [9, 26], [8, 27], [9, 27]]],
  ['f', 19, 23, 27, 28, [[2, 23], [3, 23], [2, 24], [3, 24], [12, 23], [13, 23], [12, 24], [13, 24]]],
  ['b', 18, 22, 27, 28, [[2, 23], [3, 23], [2, 24], [12, 23], [13, 23], [13, 24]]],
  ['s', 18, 23, 27, 29, [[6, 25], [7, 25], [6, 26], [7, 26]]],
  ['f', 20, 24, 27, 28, [[5, 26], [6, 26], [5, 27], [6, 27]]],
  ['f', 20, 24, 27, 28, [[9, 26], [10, 26], [9, 27], [10, 27]]],
  ['b', 19, 23, 27, 29, [[11, 25], [12, 25], [11, 26], [12, 26]]],
  ['b', 19, 23, 27, 29, [[3, 25], [4, 25], [3, 26], [4, 26]]],
  ['s', 19, 24, 28, 29, [[2, 25], [3, 25], [2, 26], [3, 26]]],
  ['s', 19, 24, 27, 28, [[11, 25], [12, 25], [11, 26], [12, 26]]],
];
export const NUM_CUADROS = F.length;

// estampado de la sudadera (0 blanco … 3 casi negro), fijo en pantalla
const PAT = ['0103', '3010', '0130', '1003'];
const sud = (x, y, sombra) => ['S0', 'S1', 'S2', 'S3'][Math.min(3, Number(PAT[y & 3][x & 3]) + (sombra ? 1 : 0))];
const PIEL = new Set(['i', 'k', 'l']);

// letras[f][y][x]: los 18 cuadros del chico en letras ('.' transparente)
function convertir(letras) {
  return F.map(([dir, B, N, Wc, S, manos], f) => {
    const L = letras[f];
    const op = (x, y) => x >= 0 && x < 16 && y >= 0 && y < 32 && L[y][x] !== '.';
    const borde = (x, y) => !op(x - 1, y) || !op(x + 1, y) || !op(x, y - 1) || !op(x, y + 1);
    const out = Array.from({ length: 32 }, () => Array(16).fill(null));
    // la gorra: lo que se llega desde la punta por colores de gorra
    const gorra = new Set();
    let ini = null;
    for (let y = 0; y < 32 && !ini; y++) for (let x = 0; x < 16; x++) if ('dn'.includes(L[y][x])) { ini = [x, y]; break; }
    const pila = ini ? [ini] : [];
    while (pila.length) {
      const [x, y] = pila.pop();
      const k = `${x},${y}`;
      if (gorra.has(k) || !op(x, y) || !'dnmgj'.includes(L[y][x]) || y >= N) continue;
      gorra.add(k);
      pila.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    const esMano = new Set(manos.map(([x, y]) => `${x},${y}`));
    const ojos = [];
    for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++) {
      const c = L[y][x];
      if (c === '.') continue;
      const k = `${x},${y}`;
      let v;
      if (gorra.has(k)) {
        const banda = y >= B - 2 && y <= B && dir !== 'b';
        if (banda) v = c === 'd' ? 'BO' : c === 'g' ? 'B1' : 'B2';
        else v = c === 'd' ? 'HO' : c === 'n' ? 'H2' : c === 'g' ? 'B1' : c === 'j' ? 'B2' : 'H1';
      } else if (y < N && !esMano.has(k)) { // cabeza (cara, pelo de abajo de la gorra) y lo que asome a su lado
        if (c === 'b' && PIEL.has(L[y][x - 1]) && PIEL.has(L[y][x + 1])) { v = 'b'; ojos.push([x, y]); }
        else if (c === 'b' || (c === 'a' && !borde(x, y))) v = 'H1';
        else if (c === 'a') v = 'a';
        else if (PIEL.has(c) || c === 'e') v = c;
        else if (c === 'c' || c === 'd') v = 'a';
        else v = sud(x, y, 'gm'.includes(c));
      } else if (esMano.has(k)) v = c === 'h' ? 'l' : 'k';
      else {
        const juntoMano = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => esMano.has(`${x + dx},${y + dy}`));
        if (borde(x, y) || c === 'a') v = c === 'e' && juntoMano ? 'e' : 'a';
        else if (y >= Wc) { // pantalón y tenis
          if (y >= S) v = c === 'f' || c === 'g' || c === 'm' ? 'T1' : c === 'h' || c === 'j' || c === 'n' ? 'T2' : 'T0';
          else v = 'P1';
        } else if (c === 'e') v = juntoMano ? 'e' : 'S2';
        else if (PIEL.has(c) && y === N) v = c; // cuello
        else v = sud(x, y, 'bcgm'.includes(c) || PIEL.has(c));
      }
      out[y][x] = v;
    }
    // pantalón: lo negro de adentro de las piernas
    for (let y = Wc; y < 32; y++) for (let x = 0; x < 16; x++) {
      if (L[y][x] === 'a' && !borde(x, y) && !esMano.has(`${x},${y}`) && y < S) out[y][x] = 'P0';
    }
    return { dir, B, N, out, ojos, gorra, esMano };
  });
}

// Pelo como el de la foto: largo, lacio, oscuro, raya de lado y fleco abierto en cortina, cae por los lados de la
// cara hasta pasar la quijada. Plantillas sobre el cuadro de pie (bandana abajo en la fila 17); en los demás
// cuadros se recorren con su B (y de lado con lo que se movió el ojo). O contorno, 1 pelo, 2 claro, 3 brillo;
// '.' deja lo que había.
export const PELO = {
  f: [11, [
    '.....OOOOOO.....',
    '....O112211O....',
    '...O1233O211O...',
    '..O1233O33221O..',
    '.O1..........1O.',
    '.O1..........1O.',
    '.O1..........1O.',
    '.O21........12O.',
    '.O11........11O.',
    '.O11........11O.',
    '.O11........11O.',
    '..O11......11O..',
    '...OO......OO...',
  ]],
  b: [11, [
    '.....OOOOOO.....',
    '....O112211O....',
    '...O12222221O...',
    '..O1222112221O..',
    '.O112212212211O.',
    '.O121121121121O.',
    '.O121121121121O.',
    '.O121121121121O.',
    '.O121121121121O.',
    '.O111211112111O.',
    '.O111211112111O.',
    '..O1121111211O..',
    '...OOOOOOOOOO...',
  ]],
  s: [11, [
    '......OOOOO.....',
    '....OO22211OO...',
    '...O2333221111O.',
    '..O12332211111O.',
    '................',
    '................',
    '................',
    '........111112O.',
    '........211111O.',
    '........111111O.',
    '........111111O.',
    '.........1111O..',
    '.........O11O...',
    '..........OO....',
  ]],
};
const TONO = { O: 'HO', 1: 'H1', 2: 'H2', 3: 'H3' };

function retocar(cs) {
  for (const c of cs) {
    const { dir, B, N, out, ojos, gorra, esMano } = c;
    const filaOjo = ojos.length ? Math.min(...ojos.map((o) => o[1])) : B + 2;
    const xsOjo = [...new Set(ojos.filter((o) => o[1] === filaOjo).map((o) => o[0]))].sort((p, q) => p - q);
    const dx = dir === 's' && xsOjo.length ? xsOjo[0] - 5 : 0;
    // fuera la gorra de arriba de la bandana (con su pico)
    for (const k of gorra) {
      const [x, y] = k.split(',').map(Number);
      if (y <= B - 3) out[y][x] = null;
    }
    // el pelo nuevo
    const [y0, filas] = PELO[dir];
    filas.forEach((fila, i) => [...fila].forEach((t, x) => {
      const y = y0 + (B - 17) + i, xx = x + dx;
      if (t === '.' || y < 0 || y > 31 || xx < 0 || xx > 15 || esMano.has(`${xx},${y}`)) return;
      out[y][xx] = TONO[t];
    }));
    const op = (x, y) => x >= 0 && x < 16 && y >= 0 && y < 32 && Boolean(out[y][x]);
    const borde = (x, y) => !op(x - 1, y) || !op(x + 1, y) || !op(x, y - 1) || !op(x, y + 1);
    const pon = (x, y, v) => { if (op(x, y)) out[y][x] = v; };
    if (dir === 'f') {
      if (!xsOjo.length) continue;
      // placa de 6x2 entre los ojos y la bandana
      const x0 = xsOjo[0] - 1, x1 = xsOjo[xsOjo.length - 1] + 1;
      for (let x = x0; x <= x1; x++) {
        pon(x, B - 1, x === x0 || x === x1 ? 'PS' : x <= x0 + 2 ? 'PL' : 'PM');
        pon(x, B, x === x0 || x === x1 ? 'PS' : 'PM');
      }
      const cx = (x0 + x1) >> 1;
      pon(cx, B - 1, 'SY'); pon(cx + 1, B, 'SY');
      // lentes redondos de armazón negro arriba: borde arriba, cristal de 2, pupila abajo
      if (xsOjo.length === 2) {
        const [ox1, ox2] = xsOjo;
        for (const [p, q] of [[ox1 - 1, ox1], [ox2, ox2 + 1]]) {
          pon(p, filaOjo - 1, 'a'); pon(q, filaOjo - 1, 'a');
          pon(p, filaOjo, 'LE'); pon(q, filaOjo, 'LE');
        }
        for (let x = ox1 + 1; x < ox2; x++) pon(x, filaOjo, 'a');
        pon(ox1 - 1, filaOjo + 1, 'LW'); pon(ox2 + 1, filaOjo + 1, 'LW');
      }
    } else if (dir === 's') {
      if (!xsOjo.length) continue;
      const xe = xsOjo[0];
      // placa vista de lado: 2x2 al frente de la bandana
      for (const y of [B - 1, B]) {
        let xf = 0;
        while (xf < 16 && !op(xf, y)) xf++;
        pon(xf + 1, y, y === B ? 'PM' : 'PL'); pon(xf + 2, y, y === B ? 'PS' : 'PM');
      }
      // pelo sobre la oreja
      for (let y = B + 1; y <= B + 4 && y < N; y++) for (let x = xe + 3; x < 16; x++) {
        if (op(x, y) && !/^H/.test(out[y][x])) out[y][x] = borde(x, y) ? 'HO' : 'H1';
      }
      // lente y patita hasta el pelo
      pon(xe, filaOjo, 'LE');
      pon(xe - 1, filaOjo, 'a'); pon(xe + 1, filaOjo, 'a'); pon(xe + 2, filaOjo, 'a');
      pon(xe - 1, filaOjo + 1, 'a');
    } else {
      // de espaldas: la bandana rodea la cabeza y el nudo cuelga en medio
      let xi = 0, xd = 15;
      while (xi < 16 && !op(xi, B)) xi++;
      while (xd > 0 && !op(xd, B)) xd--;
      for (const y of [B - 1, B]) for (let x = 0; x < 16; x++) {
        if (!op(x, y) || !/^H/.test(out[y][x])) continue;
        out[y][x] = borde(x, y) ? 'BO' : y === B ? 'B1' : 'B2';
      }
      const cx = (xi + xd) >> 1;
      pon(cx, B - 1, 'BO'); pon(cx + 1, B - 1, 'BO'); pon(cx, B, 'B1'); pon(cx + 1, B, 'BO');
      pon(cx, B + 1, 'B1'); pon(cx + 1, B + 1, 'B2'); pon(cx, B + 2, 'B2'); pon(cx + 1, B + 2, 'BO'); pon(cx, B + 3, 'BO');
    }
  }
  return cs;
}

// cuadros[f][y][x]: los 18 cuadros del chico como colores '#rrggbb' (null = transparente).
// Devuelve { cuadros: [f][y][x] números de color 0-15, paleta } o null si el chico trae un color que la receta
// no conoce (otra ROM u otra versión): mejor sin personaje que uno mal pintado.
export function hacerFoto(cuadros) {
  if (!Array.isArray(cuadros) || cuadros.length !== NUM_CUADROS) return null;
  const letras = [];
  for (const cuadro of cuadros) {
    if (!Array.isArray(cuadro) || cuadro.length !== 32) return null;
    const filas = [];
    for (const fila of cuadro) {
      if (!Array.isArray(fila) || fila.length !== 16) return null;
      const l = fila.map((c) => (c === null ? '.' : LETRA[c]));
      if (l.includes(undefined)) return null;
      filas.push(l);
    }
    letras.push(filas);
  }
  const cs = retocar(convertir(letras));
  return { cuadros: cs.map(({ out }) => out.map((fila) => fila.map((v) => (v ? INDICE[v] : 0)))), paleta: [...PALETA] };
}
