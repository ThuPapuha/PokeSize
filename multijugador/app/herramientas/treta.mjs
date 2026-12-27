// La CASA TRETA (RUTA 110) de la ROM: dónde se esconde el MAESTRO, sus ocho habitaciones (el pergamino, la puerta del código y
// el truco de cada una) y lo que regala al final. Todo sale de los guiones de sus mapas; la lógica es de servidor/treta.mjs.
//   29.0  { tipo: 'tretaEntrada', escondites: [[x, y]...], observa: [[x, y]...], abierta (parches de la cortina), textos }
//   29.3 a 29.10  { tipo: 'treta', n (0 a 7), rollo: [x, y], puerta (parches), textos, dentro?: { tipo, ... } }  dentro: el truco,
//             si hace falta uno (los árboles, las rocas, el hielo y las puertas giratorias ya los pone el mapa)
//   29.1  { tipo: 'tretaFinal', premios: [[objeto, textos]...], ignora: [x, y], textos }
// `hablan`: los NPC (número de la ROM) a los que contesta el servidor; `mira`: lo que se examina (lo primero, la cortina o la puerta).
import { leerMensaje } from './guiones.mjs';
import { recorrer, seguir, tilesDe } from './acertijos.mjs';

const TEXTO = 0x0F, TEXTO2 = 0x67, PON = 0x16, PON2 = 0x1A, COMPARA = 0x21, SALTA = 6, LLAMA = 7, COLOCA = 0x57, MENU = 0x6F, GIRA = 0xD3;
const VUELTAS = 0x4044; // cuántos desafíos lleva
const PUERTA = [13, 1], ABIERTA = 523, CORTINA = [5, 1], AGUJERO = 537;
const GUION_PUERTA = [0x35C200, 0x35C3FA]; // los de la puerta, uno por habitación, y lo que dice cerrada
const MENUS = 0x120E598; // las listas de opciones: { textos, cuántos }
const FLECHAS = 0x298; // como las de ALGARIA, cuatro filas de ocho
const SIN_SITIO = 0x0835D017, BAJO_LA_MANGA = 0x0835BABE; // lo que dice si no te cabe el premio; y al encontrarlo

const xy = (k) => k.split(',').map(Number);
const textos = (rom, ptr) => seguir(rom, ptr).filter(([op, , l8]) => (op === TEXTO && !l8(0)) || op === TEXTO2).map(([op, , , , l32]) => leerMensaje(rom, l32(op === TEXTO ? 1 : 0)));
const tiles = (rom, ptr) => seguir(rom, ptr).filter(([op]) => op === 0xA2).map(([, , , l16]) => [l16(0), l16(2), l16(4) | (l16(6) ? 0xC00 : 0)]);

// Los `si variable == valor, ve a` de un pedazo de guion: Map(valor -> puntero). variable: null = cualquiera
function casos(rom, ptr, variable = null) {
  const r = new Map();
  let v = -1;
  recorrer(rom, ptr, (op, l8, l16, l32) => {
    if (op === COMPARA) v = variable === null || l16(0) === variable ? l16(2) : -1;
    if ((op === SALTA || op === LLAMA) && v >= 0) r.set(v, l32(1));
  });
  return r;
}
// Los guiones de una tabla { variable, valor, guion }...
function tabla(rom, ptr) { const r = []; for (let o = rom.off(ptr); rom.u16(o); o += 8) r.push(rom.u32(o + 4)); return r; }
const ultimoSalto = (rom, ptr) => { let r = 0; recorrer(rom, ptr, (op, l8, l16, l32) => { if (op === 5) r = l32(0); }); return r; };

function menu(rom, k) {
  const o = rom.off(rom.u32(MENUS + k * 8));
  return Array.from({ length: rom.u32(MENUS + k * 8 + 4) }, (_, i) => leerMensaje(rom, rom.u32(o + i * 8)));
}

function entrada({ rom, p, g }) {
  const maestro = g.npcs.get(1), porEstado = casos(rom, maestro.ptr), hallado = casos(rom, porEstado.get(0), VUELTAS), escondites = [], cortina = casos(rom, g.carteles.get(CORTINA.join(',')));
  // dónde se pone según lo que llevas (el guion de al llegar)
  for (const [n, ptr] of tabla(rom, g.mapa.get(4)).flatMap((q) => [...casos(rom, q)])) if (!escondites[n]) recorrer(rom, ptr, (op, l8, l16) => { if (op === COLOCA) escondites[n] = [l16(2), l16(4)]; });
  const observa = [...g.casillas.keys()].map(xy), [hola, reto] = [textos(rom, casos(rom, BAJO_LA_MANGA, VUELTAS).get(0)), textos(rom, BAJO_LA_MANGA).at(-1)];
  return {
    tipo: 'tretaEntrada', mira: [CORTINA, ...escondites], escondites, observa, abierta: p.parches([[...CORTINA, AGUJERO]]), hablan: [1],
    npcs: [{ i: 1, x: CORTINA[0], y: CORTINA[1] + 1, e: maestro.e, g: maestro.g }],
    textos: {
      observa: textos(rom, g.casillas.values().next().value)[0], hallado: [...hallado].sort((a, b) => a[0] - b[0]).map(([, q]) => textos(rom, q)[0]), hola, reto,
      cortina: textos(rom, cortina.get(0))[0], entra: textos(rom, cortina.get(1))[0], idea: textos(rom, porEstado.get(3)), premio: textos(rom, porEstado.get(2))[0],
    },
  };
}

function final({ rom, g }) {
  const maestro = g.npcs.get(1), premios = [], noCabe = textos(rom, SIN_SITIO);
  for (const [n, ptr] of casos(rom, maestro.ptr)) {
    const objeto = seguir(rom, ptr).find(([op, , , l16]) => op === PON2 && l16(0) === 0x8000)[3](2);
    let dice = textos(rom, ptr).filter((t) => !noCabe.includes(t));
    // (el último regalaba una tienda para la base secreta: aquí da otra cosa y ya no pregunta de qué color)
    dice = dice.map((t) => t.split('\f').filter((s) => !/TIENDA (ROJA|AZUL)|Cuál prefieres/.test(s)).join('\f'));
    premios[n] = [objeto, dice];
  }
  const [[ignora, ptr]] = g.casillas;
  return { tipo: 'tretaFinal', hablan: [1], premios, ignora: xy(ignora), textos: { hola: textos(rom, maestro.ptr)[0], noCabe, ignora: textos(rom, ptr)[0] } };
}

// ---------------------------------------------------------------- las habitaciones

function sala(n, dentro = null) {
  return (q) => {
    const { rom, p, g } = q, [[en, ptr]] = g.carteles, [halla, aprende, leido] = textos(rom, ptr), dePuerta = [];
    for (let o = GUION_PUERTA[0]; o < GUION_PUERTA[1]; o++) if (rom.u8(o) === TEXTO && !rom.u8(o + 1) && rom.esPtr(rom.u32(o + 2))) dePuerta.push(leerMensaje(rom, rom.u32(o + 2)));
    const r = { tipo: 'treta', n, mira: [PUERTA, xy(en)], rollo: xy(en), puerta: p.parches([[...PUERTA, ABIERTA]]) };
    r.textos = { rollo: [halla, aprende], leido, cerrada: dePuerta[8], abre: dePuerta[n] };
    if (dentro) r.dentro = dentro(q);
    if (r.dentro?.mecas) r.hablan = r.dentro.mecas.map((m) => m.i);
    return r;
  };
}

// La 2: cada interruptor abre su puerta, y se queda
const botones = ({ rom, p, g }) => ({ tipo: 'botones', botones: [...g.casillas].map(([k, ptr]) => ({ en: xy(k), parches: p.cambios(tiles(rom, ptr)) })) });

// La 3: cada botón cambia todas las puertas a la vez (como los rayos de MALVALONA)
function correderas({ rom, m, p, g }) {
  const lista = [...g.casillas].map(([k, ptr]) => { let v = 0; recorrer(rom, ptr, (op, l8, l16) => { if (op === PON) v = l16(2); }); return [v, xy(k)]; }).sort((a, b) => a[0] - b[0]).map(([, b]) => b);
  const caras = [...casos(rom, g.mapa.get(5))].sort((a, b) => a[0] - b[0]).map(([, ptr]) => tilesDe(rom, ptr)), estados = {};
  for (const alt of [0, 1]) for (let n = 0; n <= lista.length; n++) {
    const e = new Map(caras[alt].map(([x, y, t]) => [y * m.ancho + x, t]));
    lista.forEach(([x, y], i) => e.set(y * m.ancho + x, i === n - 1 ? 601 : 600));
    estados[`${n}-${alt}`] = p.deEstado(e);
  }
  return { tipo: 'rayos', botones: lista, estados, apagado: [] };
}

// La 5: los MECAÑECOS preguntan a quien pasa por delante; si fallas, desde el principio
function mecas({ rom, g }) {
  const deGuion = new Map(), r = { tipo: 'mecas', mecas: [], bien: '', mal: [] };
  for (const [i, { ptr }] of g.npcs) if (ultimoSalto(rom, ptr)) deGuion.set(ultimoSalto(rom, ptr), { i, ve: [], preguntas: [] });
  for (const [k, ptr] of g.casillas) deGuion.get(ultimoSalto(rom, ptr))?.ve.push(xy(k));
  for (const [ptr, meca] of deGuion) {
    let hola = '';
    recorrer(rom, ptr, (op, l8, l16, l32) => { if (op === TEXTO && !l8(0)) hola = leerMensaje(rom, l32(1)); });
    for (const q of casos(rom, ptr, 0x8000).values()) {
      let texto = '', opciones = [], si = 0;
      recorrer(rom, q, (op, l8, l16, l32) => {
        if (op === TEXTO && !l8(0)) texto = leerMensaje(rom, l32(1));
        if (op === MENU) opciones = menu(rom, l8(2));
        if (op === COMPARA) si = l16(2);
        if (op === SALTA) r.bien = textos(rom, l32(1))[0];
        if (op === 5) r.mal = textos(rom, l32(0));
      });
      meca.preguntas.push({ texto, opciones, si });
    }
    r.mecas.push({ ...meca, hola });
  }
  r.mecas.sort((a, b) => a.i - b.i);
  return r;
}

// La 7: las flechas que mueven a los ENTRENADORES (como las de ALGARIA) y los paneles que te llevan de un lado a otro
function flechas({ rom, m, g }) {
  const lista = [], piezas = [];
  for (const [k, ptr] of g.casillas) recorrer(rom, ptr, (op, l8, l16) => { if (op === GIRA) lista.push([...xy(k), l16(0)]); });
  for (let i = 0; i < m.bloques.length; i++) {
    const t = (m.bloques[i] & 0x3FF) - FLECHAS;
    if (t >= 0 && t < 32 && t % 8 < 4) piezas.push([i, t >> 3, [4, 1, 3, 2][t % 8]]);
  }
  return { tipo: 'baldosas', botones: lista, flechas: piezas, sale: null };
}

export const treta = () => ({
  '29.0': entrada, '29.1': final,
  '29.3': sala(0), '29.4': sala(1, botones), '29.5': sala(2, correderas), '29.6': sala(3), '29.7': sala(4, mecas), '29.8': sala(5), '29.9': sala(6, flechas), '29.10': sala(7),
});
