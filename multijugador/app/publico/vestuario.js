// Personaje propio por capas: cuerpo, peinado, ropa y accesorios dibujados aquí (no vienen de la ROM), en el
// estilo de los sprites del GBA (16x32, el mismo orden de cuadros que el protagonista: 0-8 caminar, 9-17 correr).
// Cada pieza se pinta con los tonos del color elegido (línea, sombra, base, luz) y lleva su propio contorno
// oscuro; se apilan en orden: piernas, falda, torso, mochila, brazos, cabeza, bufanda, pelo, lentes, gorro.
// Lo usan el navegador (dibujar y elegir) y el servidor (revisar lo que llega). Sin nada del navegador.
import { hsl, rgb, deHex } from './apariencia.js';

export const PROPIO = 'propio';
const COLOR = /^#[0-9a-f]{6}$/;

// Partes que se eligen. `opciones` null = solo color.
export const CATEGORIAS = [
  { id: 'piel', nombre: 'Piel', opciones: null, color: '#f8c8a0' },
  { id: 'ojos', nombre: 'Ojos', opciones: null, color: '#403030' },
  { id: 'pelo', nombre: 'Pelo', opciones: ['Corto', 'Alborotado', 'Largo', 'Coletas', 'Cola de caballo', 'Rapado', 'Chongo', 'Afro', 'Cresta', 'Trenza'], color: '#603820' },
  { id: 'arriba', nombre: 'Arriba', opciones: ['Playera', 'Sudadera', 'Chaqueta', 'Guayabera', 'Huipil', 'Sin mangas'], color: '#d04838' },
  { id: 'abajo', nombre: 'Abajo', opciones: ['Pantalón', 'Short', 'Falda', 'Falda larga'], color: '#3858a8' },
  { id: 'zapatos', nombre: 'Zapatos', opciones: null, color: '#f0f0e8' },
  { id: 'gorro', nombre: 'Gorro', opciones: ['Ninguno', 'Gorra', 'Gorro de lana', 'Pañuelo', 'Sombrero', 'Diadema', 'Moño'], color: '#e8e8e0' },
  { id: 'lentes', nombre: 'Lentes', opciones: ['Ninguno', 'Lentes', 'Lentes de sol', 'Lentes redondos'], color: '#383840' },
  { id: 'accesorio', nombre: 'Accesorio', opciones: ['Ninguno', 'Mochila', 'Bufanda', 'Collar', 'Morral'], color: '#48a058' },
];
const POR_ID = new Map(CATEGORIAS.map((c) => [c.id, c]));

// Apariencia tal como llega de afuera -> { base: 'propio', partes: {...}, colores: {...} } completa y válida
export function limpiarPropio(a) {
  const ok = a && typeof a === 'object' && !Array.isArray(a);
  const p = ok && a.partes && typeof a.partes === 'object' ? a.partes : {};
  const c = ok && a.colores && typeof a.colores === 'object' ? a.colores : {};
  const partes = {}, colores = {};
  for (const cat of CATEGORIAS) {
    if (cat.opciones) {
      const v = Object.hasOwn(p, cat.id) ? p[cat.id] : 0;
      partes[cat.id] = Number.isInteger(v) && v >= 0 && v < cat.opciones.length ? v : 0;
    }
    const v = Object.hasOwn(c, cat.id) && typeof c[cat.id] === 'string' ? c[cat.id].toLowerCase() : '';
    colores[cat.id] = COLOR.test(v) ? v : cat.color;
  }
  return { base: PROPIO, partes, colores };
}

export const clavePropio = (a) => CATEGORIAS.map((c) => `${a.partes[c.id] ?? ''}${a.colores[c.id]}`).join('');

// ---------------------------------------------------------------- piezas
// { x, y, f: filas } en el cuadro quieto (las de arriba del cuerpo bajan 1 al dar el paso). Letras:
//   . nada   1 2 3 4 línea, sombra, base y luz del color de la pieza   a b c d lo mismo de la piel
//   n casi negro   w blanco   v cristal   e color de ojos   z Z x zapatos (base, sombra, luz)
//   en las piernas: h/H cadera, u/U muslo, l/L pierna (claro/sombra): ropa o piel según lo de abajo
// La cabeza ocupa x 3-12, y 13-21; el torso x 4-11, y 22-25; las piernas y 26-29. Simétrico en x = 7.5.

const P = (x, y, f, extra = {}) => ({ x, y, f, ...extra });
const espejo = (p) => ({ ...p, x: 16 - p.x - p.f[0].length, f: p.f.map((r) => [...r].reverse().join('')) });

const CABEZA = {
  frente: P(3, 13, ['..cccccc..', '.cccccccc.', 'bccccccccb', 'bccccccccb', 'bccdccdccb', 'bcnccccncb', 'bceccccecb', '.bccccccb.', '..bbccbb..']),
  espalda: P(3, 13, ['..cccccc..', '.cccccccc.', 'bccccccccb', 'bccccccccb', 'bccccccccb', 'bccccccccb', 'bccccccccb', '.bccccccb.', '..bbbbbb..']),
  lado: P(3, 13, ['..cccccc..', '.cccccccc.', 'ccccccccbb', 'ccccccccbb', 'cdccccccbb', 'ccncccccbb', 'ccecccccb.', '.ccccccbb.', '..cccbb...']),
};

// Torso según lo de arriba
const TORSO = [
  { // playera
    frente: P(4, 22, ['23333332', '23344332', '23333332', '22333322']),
    espalda: P(4, 22, ['23333332', '23333332', '23333332', '22333322']),
    lado: P(5, 22, ['233332', '234332', '233332', '223322']),
  },
  { // sudadera
    frente: P(4, 22, ['23333332', '23w33w32', '23333332', '22222222']),
    espalda: P(4, 22, ['21111112', '22333322', '23333332', '22222222']),
    lado: P(5, 22, ['333112', '334322', '333332', '222222']),
  },
  { // chaqueta abierta con camisa blanca
    frente: P(4, 22, ['233ww332', '243ww342', '233ww332', '223ww322']),
    espalda: P(4, 22, ['23333332', '23344332', '23333332', '22333322']),
    lado: P(5, 22, ['w33332', 'w43332', 'w33332', 'w23322']),
  },
  { // guayabera: alforzas (las rayas de arriba abajo) y cuatro bolsas
    frente: P(4, 22, ['23344332', '24233242', '23233232', '24233242']),
    espalda: P(4, 22, ['23333332', '23233232', '23233232', '22333322']),
    lado: P(5, 22, ['233332', '242332', '232332', '242322']),
  },
  { // huipil: blanco, con el bordado del color elegido en el cuello y la orilla (más largo: tapa la cadera)
    frente: P(4, 22, ['w343343w', 'ww3443ww', 'wwwwwwww', 'wwwwwwww', '34344343']),
    espalda: P(4, 22, ['w333333w', 'wwwwwwww', 'wwwwwwww', 'wwwwwwww', '34344343']),
    lado: P(5, 22, ['w3443w', 'ww44ww', 'wwwwww', 'wwwwww', '343434']),
  },
  { // sin mangas: los hombros quedan al aire
    frente: P(4, 22, ['c233332c', '23333332', '24444442', '22333322']),
    espalda: P(4, 22, ['c233332c', '23333332', '23333332', '22333322']),
    lado: P(5, 22, ['cc3332', '234332', '244442', '223322']),
  },
];
// Brazos: el izquierdo de frente (el derecho es su espejo) y el de adelante de lado. Manga corta o larga.
const BRAZO = {
  corta: { frente: P(2, 23, ['34', 'cb', 'cb', 'cc']), lado: P(7, 23, ['33', 'cc', 'cb', 'cc']) },
  larga: { frente: P(2, 23, ['34', '33', '23', 'cc']), lado: P(7, 23, ['33', '33', '32', 'cc']) },
  nada: { frente: P(2, 23, ['cb', 'cb', 'cb', 'cc']), lado: P(7, 23, ['cc', 'cc', 'cb', 'cc']) },
};
const MANGAS = ['corta', 'larga', 'larga', 'corta', 'corta', 'nada'];

// Piernas (posición final, sin sumar nada). De frente y de espaldas son iguales; el paso B es el A en espejo.
const PIERNAS_FRENTE = {
  quieto: P(4, 26, ['hhhhhhhh', '.uU..Uu.', '.lL..Ll.', '.zZ..Zz.']),
  pasoA: P(4, 27, ['hhhhhhhh', '.uU..Uu.', '.zZ..Ll.', '.....Zz.']),
  correr: P(4, 27, ['hhhhhhhh', '.uU..Uu.', '.zZ..Zz.']),
  correrA: P(4, 27, ['hhhhhhhh', '.zZ..Uu.', '.....Ll.', '.....Zz.']),
};
PIERNAS_FRENTE.pasoB = espejo(PIERNAS_FRENTE.pasoA);
PIERNAS_FRENTE.correrB = espejo(PIERNAS_FRENTE.correrA);
const PIERNAS_LADO = {
  quieto: P(5, 26, ['hhhhhh', '.uuUU.', '.llLL.', 'zzzzZ.']),
  pasoA: P(3, 27, ['..hhhhhh.', '.uuU..UU.', 'zzz...LL.', '......zZ.']),
  pasoB: P(3, 27, ['..hhhhhh.', '.uU...UU.', '.Ll...zZ.', 'zzZ......']),
  correr: P(5, 27, ['hhhhhh', '.uuUU.', 'zzzzZ.']),
  correrA: P(2, 27, ['...hhhhhh.', '..uuU..UUU', '.zzZ....LL', '........zZ']),
  correrB: P(2, 27, ['...hhhhhh.', '..uU...zzZ', '.Ll.......', 'zzZ.......']),
};
// Falda: encima de las piernas (que van con piel)
const FALDA = {
  frente: P(3, 26, ['2333333332', '2343333432']),
  espalda: P(3, 26, ['2333333332', '2333333332']),
  lado: P(4, 26, ['23333332', '22333322']),
};
const FALDA_LARGA = {
  frente: P(3, 26, ['2333333332', '2343333432', '2333333332']),
  espalda: P(3, 26, ['2333333332', '2333333332', '2333333332']),
  lado: P(4, 26, ['23333332', '23333332', '22333322']),
};
const FALDAS = { 2: FALDA, 3: FALDA_LARGA };

// Peinados. `atras`: se dibuja antes que la cabeza (queda detrás). La mitad de arriba se tapa con un gorro.
const PELO = [
  { // corto
    frente: [P(2, 11, ['...333333...', '.3333443333.', '333344443333', '333333333333', '3333.33.3333', '33........33', '3..........3'])],
    espalda: [P(2, 11, ['...333333...', '.3333443333.', '333344443333', '333333333333', '333333333333', '333333333333', '233333333332', '.2333333332.', '..22222222..'])],
    lado: [P(2, 11, ['....333333..', '..3334433333', '.33344333333', '.33333333333', '..3.33333333', '......333333', '.......33333', '........3333', '........3332', '.........22.'])],
  },
  { // alborotado
    frente: [P(1, 9, ['..3...33...3..', '..33.3333.33..', '..3333443333..', '.333344443333.', '33333333333333', '.333333333333.', '.33333.33.3333', '.333.....3333.', '.3..........3.'])],
    espalda: [P(1, 9, ['..3...33...3..', '..33.3333.33..', '..3333443333..', '.333344443333.', '33333333333333', '.333333333333.', '33333333333333', '.333333333333.', '.233333333332.', '..2333333332..', '...22222222...'])],
    lado: [P(1, 9, ['......3...3...', '.....33.3333..', '...33334433333', '..333344333333', '.3333333333333', '..333333333333', '...3.333333333', '.......3333333', '........333333', '.........33333', '.........3332.', '..........22..'])],
  },
  { // largo
    frente: [P(1, 11, ['....333333....', '..3333443333..', '.333344443333.', '.333333333333.', '.3333.33.3333.', '.333......333.', '.33........33.', '.33........33.', '.33........33.', '.33........33.', '.33........33.', '.33........33.', '.22........22.'])],
    espalda: [P(1, 11, ['....333333....', '..3333443333..', '.333344443333.', '.333333333333.', '.333333333333.', '.333333333333.', '.333333333333.', '.333333333333.', '.333333333333.', '.333333333333.', '.333333333333.', '.333333333333.', '.233333333332.', '..2222222222..'])],
    lado: [P(2, 11, ['....333333..', '..3334433333', '.33344333333', '.33333333333', '..3333333333', '......333333', '.......33333', '.......33333', '.......33333', '.......33333', '.......33333', '.......33333', '........3332', '.........22.'])],
  },
  { // coletas
    frente: [
      P(2, 11, ['...333333...', '.3333443333.', '333344443333', '333333333333', '3333.33.3333', '33........33']),
      P(1, 15, ['3.', '43', '33', '33', '33', '32', '22']),
      P(13, 15, ['.3', '34', '33', '33', '33', '23', '22']),
    ],
    espalda: [
      P(2, 11, ['...333333...', '.3333443333.', '333344443333', '333333333333', '333333333333', '333333333333', '233333333332', '.2333333332.', '..22222222..']),
      P(1, 15, ['3.', '34', '33', '33', '33', '32', '22']),
      P(13, 15, ['.3', '43', '33', '33', '33', '23', '22']),
    ],
    lado: [
      P(12, 15, ['33.', '343', '333', '333', '332', '.22']),
      P(2, 11, ['....333333..', '..3334433333', '.33344333333', '.33333333333', '..3.33333333', '......333333', '.......33333', '........3333', '........3332', '.........22.']),
    ],
  },
  { // cola de caballo
    frente: [P(2, 11, ['...333333...', '.3333443333.', '333344443333', '333333333333', '3333.33.3333', '33........33', '3..........3'])],
    espalda: [
      P(2, 11, ['...333333...', '.3333443333.', '333344443333', '333333333333', '333333333333', '333333333333', '233333333332', '.2333333332.', '..22222222..']),
      P(6, 18, ['3443', '.33.', '.33.', '.33.', '.32.', '.22.']),
    ],
    lado: [
      P(2, 11, ['....333333..', '..3334433333', '.33344333333', '.33333333333', '..3.33333333', '......333333', '.......33333', '........3333', '........3332', '.........22.']),
      P(12, 13, ['33..', '3333', '.333', '..33', '..33', '..32', '...2']),
    ],
  },
  { // rapado
    frente: [P(3, 12, ['..344443..', '.33333333.', '3.333333.3'])],
    espalda: [P(3, 12, ['..344443..', '.33333333.', '3333333333', '3333333333', '3333333333', '2333333332', '.22222222.'])],
    lado: [P(3, 12, ['..344443..', '.333333333', '...3333333', '.....33333', '......3333', '.......332', '........2.'])],
  },
  { // chongo: todo hacia atrás y amarrado arriba
    frente: [P(6, 8, ['.33.', '3443', '3333', '.22.']), P(2, 11, ['...333333...', '.3333443333.', '333344443333', '333333333333', '33........33', '3..........3'])],
    espalda: [P(6, 8, ['.33.', '3443', '3333', '.22.']), P(2, 11, ['...333333...', '.3333333333.', '333333333333', '333333333333', '333344443333', '333333333333', '233333333332', '.2333333332.', '..22222222..'])],
    lado: [P(9, 8, ['.33.', '3443', '3333', '.22.']), P(2, 11, ['....333333..', '..3334433333', '.33344333333', '.33333333333', '..3333333333', '......333333', '.......33333', '........3333', '........3332', '.........22.'])],
  },
  { // afro
    frente: [P(1, 8, ['....333333....', '..3333443333..', '.333334433333.', '33333333333333', '33333333333333', '33333333333333', '3333.3333.3333', '333........333', '33..........33', '33..........33', '.2..........2.'])],
    espalda: [P(1, 8, ['....333333....', '..3333443333..', '.333334433333.', '33333333333333', '33333333333333', '33333333333333', '33333333333333', '33333333333333', '33333333333333', '.333333333333.', '..2222222222..'])],
    lado: [P(1, 8, ['....333333....', '..333344333333', '.3333443333333', '33333333333333', '.3333333333333', '....3333333333', '.....333333333', '......33333333', '......33333333', '.......333333.', '.........22...'])],
  },
  { // cresta: rapado a los lados y una cresta en medio
    frente: [P(6, 8, ['.33.', '3443', '3443', '3333']), P(3, 12, ['..344443..', '.33333333.', '3.333333.3'])],
    espalda: [P(6, 8, ['.33.', '3333', '3333', '3333']), P(3, 12, ['..344443..', '.33333333.', '3333333333', '3333333333', '3333333333', '2333333332', '.22222222.'])],
    lado: [P(4, 9, ['..3..3..3.', '.33.33.333', '3333443333']), P(3, 12, ['..344443..', '.333333333', '...3333333', '.....33333', '......3333', '.......332', '........2.'])],
  },
  { // trenza: una sola, que cae por la espalda (de frente se asoma por el hombro)
    frente: [P(2, 11, ['...333333...', '.3333443333.', '333344443333', '333333333333', '3333.33.3333', '33........33', '3..........3']), P(12, 18, ['3.', '43', '34', '43', '34', '22'])],
    espalda: [P(2, 11, ['...333333...', '.3333443333.', '333344443333', '333333333333', '333333333333', '333333333333', '233333333332', '.2333333332.', '..22222222..']), P(7, 20, ['34', '43', '34', '43', '34', '22'])],
    lado: [P(2, 11, ['....333333..', '..3334433333', '.33344333333', '.33333333333', '..3.33333333', '......333333', '.......33333', '........3333', '........3332', '.........22.']), P(12, 18, ['33', '43', '34', '43', '22'])],
  },
];

// Gorros. `corte`: el pelo más arriba de esa fila queda tapado.
const GORRO = [
  null,
  { // gorra
    corte: 14,
    frente: P(2, 10, ['....3333....', '..33344333..', '.3333443333.', '.3333333333.', '122222222221']),
    espalda: P(2, 10, ['....3333....', '..33333333..', '.3333333333.', '.3333333333.', '.3332..2333.']),
    lado: P(0, 10, ['......3333....', '....33344333..', '...3333333333.', '...3333333333.', '2222222222222.']),
  },
  { // gorro de lana con pompón
    corte: 15,
    frente: P(2, 8, ['.....ww.....', '....3333....', '..33344333..', '.3333443333.', '.3333333333.', '.3333333333.', '434343434343']),
    espalda: P(2, 8, ['.....ww.....', '....3333....', '..33333333..', '.3333333333.', '.3333333333.', '.3333333333.', '434343434343']),
    lado: P(2, 8, ['......ww....', '.....3333...', '...333443333', '..3333333333', '..3333333333', '..3333333333', '.43434343434']),
  },
  { // pañuelo
    corte: 0,
    frente: P(2, 13, ['333344443333', '222222222222']),
    espalda: P(2, 13, ['333333333333', '22222.222222', '.....33.....', '....3..3....']),
    lado: P(2, 13, ['.33333333333', '.22222222222', '..........33', '.........3.3']),
  },
  { // sombrero
    corte: 13,
    frente: P(1, 9, ['....333333....', '...33344333...', '...33333333...', '...22222222...', '44444444444444', '.222222222222.']),
    espalda: P(1, 9, ['....333333....', '...33333333...', '...33333333...', '...22222222...', '44444444444444', '.222222222222.']),
    lado: P(0, 9, ['.....333333.....', '....33344333....', '....33333333....', '....22222222....', '4444444444444444', '.22222222222222.']),
  },
  { // diadema: no tapa nada del pelo
    corte: 0,
    frente: P(3, 12, ['.34444443.', '3........3']),
    espalda: P(3, 12, ['.33333333.', '3........3']),
    lado: P(4, 11, ['..3333..', '.3......', '3.......']),
  },
  { // moño arriba de la cabeza
    corte: 0,
    frente: P(5, 9, ['33..33', '334433', '33..33']),
    espalda: P(5, 9, ['33..33', '332233', '33..33']),
    lado: P(7, 9, ['33', '43', '33']),
  },
];

// Lentes (sin contorno: son líneas finas)
const LENTES = [
  null,
  { frente: P(4, 18, ['vnv33vnv', '3e3..3e3']), lado: P(4, 18, ['vnv333', '3e3...']) },
  { frente: P(4, 18, ['11111111', '13311331']), lado: P(4, 18, ['111111', '1331..']) },
  { frente: P(4, 17, ['.3....3.', '3n3333n3', '3e3..3e3', '.3....3.']), lado: P(4, 17, ['.3....', '3n3333', '3e3...', '.3....']) },
];

// Accesorios: mochila (correas de frente, bulto atrás) y bufanda
const ACCESORIO = [
  null,
  {
    frente: [P(5, 22, ['2', '2', '2', '2'], { borde: false }), P(10, 22, ['2', '2', '2', '2'], { borde: false })],
    espalda: [P(4, 21, ['.333333.', '34444443', '33333333', '32222223', '33333333', '.333333.'])],
    lado: [P(10, 21, ['333.', '3443', '3333', '3223', '3333', '333.'])],
    orden: { frente: 'brazos', espalda: 'pelo', lado: 'brazos' },
  },
  {
    frente: [P(4, 22, ['33333333', '23444432', '.....33.', '.....32.', '.....22.'])],
    espalda: [P(4, 22, ['33333333', '23333332'])],
    lado: [P(5, 22, ['333333', '234432', '....33', '....32', '....22'])],
    orden: { frente: 'cabeza', espalda: 'cabeza', lado: 'cabeza' },
  },
  { // collar
    frente: [P(5, 22, ['3....3', '.3..3.', '..44..'], { borde: false })],
    espalda: [P(5, 22, ['3....3'], { borde: false })],
    lado: [P(5, 22, ['3...', '43..'], { borde: false })],
    orden: { frente: 'brazos', espalda: 'brazos', lado: 'brazos' },
  },
  { // morral cruzado: la correa en diagonal y la bolsa en la cadera
    frente: [P(4, 22, ['......22', '....22..', '..22....', '22......'], { borde: false }), P(1, 25, ['3333', '3443', '3333', '2222'])],
    espalda: [P(4, 22, ['22......', '..22....', '....22..', '......22'], { borde: false }), P(11, 25, ['3333', '3443', '3333', '2222'])],
    lado: [P(6, 22, ['..2.', '.2..', '2...'], { borde: false }), P(6, 25, ['3333', '3443', '3333', '2222'])],
    orden: { frente: 'cabeza', espalda: 'cabeza', lado: 'cabeza' },
  },
];

// Los 18 cuadros: vista, cuánto baja lo de arriba, piernas y brazos ([izq, der] de frente; [dx, dy] de lado)
const CUADROS = [
  ['frente', 0, 'quieto', [0, 0]], ['espalda', 0, 'quieto', [0, 0]], ['lado', 0, 'quieto', [0, 0]],
  ['frente', 1, 'pasoA', [0, 1]], ['frente', 1, 'pasoB', [1, 0]],
  ['espalda', 1, 'pasoA', [0, 1]], ['espalda', 1, 'pasoB', [1, 0]],
  ['lado', 1, 'pasoA', [-1, 0]], ['lado', 1, 'pasoB', [1, 0]],
  ['frente', 1, 'correr', [-1, -1]], ['espalda', 1, 'correr', [-1, -1]], ['lado', 1, 'correr', [-1, -1]],
  ['frente', 1, 'correrA', [-1, 1]], ['frente', 1, 'correrB', [1, -1]],
  ['espalda', 1, 'correrA', [-1, 1]], ['espalda', 1, 'correrB', [1, -1]],
  ['lado', 1, 'correrA', [-2, -1]], ['lado', 1, 'correrB', [1, -1]],
];
export const NUM_CUADROS = CUADROS.length;

// ---------------------------------------------------------------- color

const lim = (v) => Math.max(0, Math.min(1, v));
function rampa(hex) {
  const [h, s, l] = hsl(deHex(hex));
  const t = (s2, l2) => rgb([h, lim(s2), lim(l2)]).map((v) => Math.round(v));
  return {
    1: t(s + 0.1, l * 0.5), 2: t(s, l - 0.13 - (l > 0.85 ? 0.08 : 0)), 3: deHex(hex), 4: t(s * 0.9, l + 0.12),
    borde: t(s + 0.15, Math.min(0.22, l * 0.32)),
  };
}
const NEGRO = [40, 40, 48], BLANCO = [248, 248, 248], CRISTAL = [200, 232, 248];

// ---------------------------------------------------------------- dibujo

// Pinta una pieza en `lienzo` (16x32, colores [r,g,b] o null), con contorno alrededor (si no dice borde: false).
// tono(letra) -> { c: [r,g,b], b: color del contorno } o null.
function pintar(lienzo, pieza, dx, dy, tono, conBorde = pieza.borde !== false) {
  const puestos = new Map();
  pieza.f.forEach((fila, j) => {
    for (let i = 0; i < fila.length; i++) {
      if (fila[i] === '.') continue;
      const x = pieza.x + i + dx, y = pieza.y + j + dy, t = tono(fila[i]);
      if (t && x >= 0 && x < 16 && y >= 0 && y < 32) puestos.set(y * 16 + x, t);
    }
  });
  if (conBorde) {
    const bordes = new Map();
    for (const k of puestos.keys()) {
      const x = k % 16, y = (k - x) / 16;
      for (const [vx, vy] of [[0, 1], [0, -1], [-1, 0], [1, 0]]) {
        const nx = x + vx, ny = y + vy, nk = ny * 16 + nx;
        if (nx < 0 || nx >= 16 || ny < 0 || ny >= 32 || puestos.has(nk) || bordes.has(nk)) continue;
        bordes.set(nk, puestos.get(k).b);
      }
    }
    for (const [k, c] of bordes) lienzo[k] = c;
  }
  for (const [k, t] of puestos) lienzo[k] = t.c;
}

// Un cuadro del personaje: [r,g,b] o null por cada pixel (16x32)
function cuadro(a, rampas, [vista, bob, pose, brazos]) {
  const lienzo = new Array(16 * 32).fill(null);
  const tonoDe = (cat) => (ch) => {
    if (ch >= '1' && ch <= '4') return { c: rampas[cat][ch], b: rampas[cat].borde };
    if (ch >= 'a' && ch <= 'd') return { c: rampas.piel[' abcd'.indexOf(ch)], b: rampas.piel.borde };
    if (ch === 'n') return { c: NEGRO, b: NEGRO };
    if (ch === 'v') return { c: CRISTAL, b: NEGRO };
    if (ch === 'w') return { c: BLANCO, b: rampas[cat].borde };
    if (ch === 'e') return { c: rampas.ojos[3], b: rampas.piel.borde };
    if (ch === 'z' || ch === 'Z' || ch === 'x') return { c: rampas.zapatos[{ z: 3, Z: 2, x: 4 }[ch]], b: rampas.zapatos.borde };
    return null;
  };
  // piernas: cada letra a ropa o piel según lo de abajo
  const abajo = a.partes.abajo, falda = FALDAS[abajo];
  const piel = { h: falda ? 'c' : '3', H: falda ? 'b' : '2', u: falda ? 'c' : '3', U: falda ? 'b' : '2', l: abajo === 0 ? '3' : 'c', L: abajo === 0 ? '2' : 'b' };
  const piernas = (vista === 'lado' ? PIERNAS_LADO : PIERNAS_FRENTE)[pose];
  const piernasColor = { ...piernas, f: piernas.f.map((r) => [...r].map((ch) => piel[ch] ?? ch).join('')) };
  pintar(lienzo, piernasColor, 0, 0, tonoDe('abajo'));
  if (falda) pintar(lienzo, falda[vista], 0, bob, tonoDe('abajo'));
  pintar(lienzo, TORSO[a.partes.arriba][vista], 0, bob, tonoDe('arriba'));
  const acc = ACCESORIO[a.partes.accesorio];
  const ponerAccesorio = () => { for (const p of acc[vista]) pintar(lienzo, p, 0, bob, tonoDe('accesorio')); };
  const accEn = acc ? acc.orden[vista] : '';
  if (accEn === 'brazos') ponerAccesorio();
  const brazo = BRAZO[MANGAS[a.partes.arriba]];
  if (vista === 'lado') pintar(lienzo, brazo.lado, brazos[0], bob + brazos[1], tonoDe('arriba'));
  else {
    pintar(lienzo, brazo.frente, 0, bob + brazos[0], tonoDe('arriba'));
    pintar(lienzo, espejo(brazo.frente), 0, bob + brazos[1], tonoDe('arriba'));
  }
  // pelo: lo de atrás va antes que la cabeza; con gorro se tapa lo de arriba
  const gorro = GORRO[a.partes.gorro];
  const pelo = new Array(16 * 32).fill(null), peloAtras = new Array(16 * 32).fill(null);
  for (const p of PELO[a.partes.pelo][vista]) pintar(p.atras ? peloAtras : pelo, p, 0, bob, tonoDe('pelo'));
  const corte = gorro ? gorro.corte + bob : 0;
  const encima = (capa) => capa.forEach((c, k) => { if (c && k >= corte * 16) lienzo[k] = c; });
  encima(peloAtras);
  pintar(lienzo, CABEZA[vista], 0, bob, tonoDe('piel'));
  if (accEn === 'cabeza') ponerAccesorio();
  encima(pelo);
  if (accEn === 'pelo') ponerAccesorio();
  const lentes = LENTES[a.partes.lentes];
  if (lentes && lentes[vista]) pintar(lienzo, lentes[vista], 0, bob, tonoDe('lentes'), false);
  if (gorro) pintar(lienzo, gorro[vista], 0, bob, tonoDe('gorro'));
  return lienzo;
}

// Hoja con los 18 cuadros en fila (288x32), en RGBA
export function dibujarPropio(apariencia) {
  const a = limpiarPropio(apariencia);
  const rampas = Object.fromEntries(CATEGORIAS.map((c) => [c.id, rampa(a.colores[c.id])]));
  const ancho = 16 * NUM_CUADROS;
  const px = new Uint8ClampedArray(ancho * 32 * 4);
  CUADROS.forEach((def, f) => {
    cuadro(a, rampas, def).forEach((c, k) => {
      if (!c) return;
      const x = k % 16, y = (k - x) / 16, o = (y * ancho + f * 16 + x) * 4;
      px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255;
    });
  });
  return { ancho, alto: 32, px };
}

// Un diseño al azar (para el botón)
const PIELES = ['#fde0c8', '#f8c8a0', '#e8a878', '#c88858', '#a06840', '#704830'];
export function propioAlAzar(azar = Math.random) {
  const uno = (lista) => lista[Math.floor(azar() * lista.length)];
  const color = (sMin, sMax, lMin, lMax) => {
    const c = rgb([azar() * 360, sMin + azar() * (sMax - sMin), lMin + azar() * (lMax - lMin)]);
    return `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  };
  const partes = {}, colores = {};
  for (const cat of CATEGORIAS) {
    if (cat.opciones) partes[cat.id] = Math.floor(azar() * cat.opciones.length);
    colores[cat.id] = color(0.4, 0.85, 0.35, 0.65);
  }
  colores.piel = uno(PIELES);
  colores.ojos = color(0.3, 0.7, 0.15, 0.35);
  colores.pelo = uno(['#281810', '#603820', '#a06030', '#e8c060', '#c84030', '#303038', color(0.5, 0.9, 0.35, 0.6)]);
  colores.lentes = color(0.1, 0.4, 0.12, 0.3);
  if (azar() < 0.6) partes.gorro = 0;
  if (azar() < 0.6) partes.lentes = 0;
  return limpiarPropio({ partes, colores });
}

export const categoria = (id) => POR_ID.get(id);
