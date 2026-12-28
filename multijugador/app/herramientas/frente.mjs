// El FRENTE BATALLA y las TIENDAS DE BATALLA, leídos de la ROM (que solo se lee) -> datos/frente.json:
//   listas        los equipos posibles: [[números de `pokes`]...] (muchos entrenadores comparten la suya)
//   entrenadores  300: [nombre, clase, sprite del mapa (fila de npcs.png), dibujo de la pelea, lista]
//   pokes         [especie, mov, mov, mov, mov, objeto, en qué lleva los EV (bits PS ATQ DEF VEL ATE DFE), naturaleza]
//   tiendas       { dojo, palacio, fabrica }: lo mismo, con 30 entrenadores cada una
//   ases          los siete que mandan: { nombre, s, foto, rachas: [plata, oro, cada cuánto], plata, oro: [[especie, objeto, IV, naturaleza, EVs, movs]] }
//   palacio       por naturaleza: [% atacar, % hasta defender] con más de la mitad de los PS, y con menos
//   puestos       quién atiende: { 'mapa#número': [sitio, 'doble'?, desde dónde se le habla ([x, y, dir], si no es de frente)] }; salas: dónde se pelea { mapa: { yo: [x, y, dir], npcs: [[x, y, dir, sprite?]...] } }
//   piramide, colina   sus pisos (herramientas/piramide.mjs); bola: el sprite de los objetos del suelo
//   prohibidos    los que no entran; canje: lo que da cada mostrador; textos: lo que dice cada quien
// En esos mapas deja su `acertijo` (tipo 'frente': cada quien ve a su rival) y a la gente que falta, con los números de GENTE.
// Lo atiende servidor/partidas/frente.mjs. Las direcciones se comprueban: si la ROM no cuadra, no se escribe nada.
//   node herramientas/frente.mjs <tu ROM .gba>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rom, leerTexto } from './rom.mjs';
import { leerMensaje } from './guiones.mjs';
import { seguir, guionesDe } from './acertijos.mjs';
import { buscarGrupos, leerMapa } from './mapas.mjs';
import { leerPiramide, leerColina, ponerPisos } from './piramide.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const GBA = 0x8000000, MARTE = 0x86;
const DIR = {
  entrenadores: 0x1272550, pokes: 0x1276240, objetos: 0x126A840, // gBattleFrontierTrainers (52 bytes), gBattleFrontierMons (16), gBattleFrontierHeldItems
  clases: 0x127A640, graficos: 0x127A672, dibujos: 0x55CBF8, nombresClase: 0x55CCB7, tablaClases: 0x51BE44,
  naturalezas: 0x54E4D8, rachas: 0x12C8E34, ases: 0x12C8E50, fotosAses: 0x51C240 + 32 * 805 + 18, prohibidos: 0x1288E31,
};
const TIENDAS = { fabrica: [0x127B184, 0x127B79C], palacio: [0x127BD80, 0x127C398], dojo: [0x127C7F4, 0x127CE0C] };
const HOMBRES = 30, MUJERES = 20, TAM = 52, DE_TIENDA = 30, CUANTOS = 300;
export const SITIOS = ['torre', 'cupula', 'palacio', 'dojo', 'fabrica', 'sierpe', 'piramide'];
const G_ASES = [70, 71, 73, 72, 74, 75, 234]; // sus sprites, en el orden de SITIOS
const TIENDA_CANJE = '26.42', MOSTRADORES = [1, 6, 7, 8], GENTE = 90;
// Los de la recepción. Los que faltan (26.5#7 y #8, 26.18...) son para jugar en pareja por cable
const PUESTOS = {
  '26.5#1': ['torre'], '26.5#6': ['torre', 'doble'], '26.18#1': ['cupula'], '26.18#6': ['cupula', 'doble'], '26.22#1': ['palacio'], '26.22#6': ['palacio', 'doble'],
  '26.28#1': ['dojo'], '26.31#1': ['fabrica'], '26.31#6': ['fabrica', 'doble'], '26.34#1': ['sierpe'], '26.25#1': ['piramide'], '26.60#1': ['colina'],
  '37.7#3': ['desafio', null, [9, 7, 4]],
  '6.0#1': ['tiendaPalacio'], '9.2#1': ['tiendaFabrica'], '5.1#1': ['tiendaDojo'], '26.40#1': ['records'], ...Object.fromEntries(MOSTRADORES.map((i) => [`${TIENDA_CANJE}#${i}`, ['canje', i]])),
};
const PANEL = { '26.60': [[8, 10]], '37.7': [[8, 10]] }; // el de los TIEMPOS de la COLINA y el de la TORRE DESAFÍO
const TORRE = ['36.124', '36.125', '37.0', '37.1', '37.2', '37.3', '37.4', '37.5']; // los pisos de la TORRE DESAFÍO
const SIN_HACER = /^Esta interacción de Kanto/; // lo que dice quien en esta ROM no hace nada todavía
// Dónde te pones tú, dónde sale tu rival y dónde está quien te guía (con el sprite de su recepción, o de quien se diga)
const SALAS = {
  '26.8': { yo: [1, 5, 4], npcs: [[8, 5, 3], [5, 7, 1, '26.5#1']] },
  '26.21': { yo: [4, 6, 4], npcs: [[13, 6, 3], [9, 4, 1, '26.18#1']] },
  '26.24': { yo: [1, 5, 4], npcs: [[13, 5, 3], [1, 7, 1, '26.22#1']] },
  '26.30': { yo: [3, 6, 4], npcs: [[12, 6, 3]] },
  '26.33': { yo: [2, 6, 4], npcs: [[10, 6, 3], [6, 10, 1, '26.31#1']] },
  '26.36': { yo: [6, 9, 2], npcs: [[4, 10, 4, '26.34#1']] },
  '26.37': { yo: [4, 6, 2], npcs: [[4, 4, 1], [3, 4, 1]] },
  '26.39': { yo: [4, 18, 2], npcs: [] },
  '26.26': { yo: [3, 4, 1], huecos: 16 },
  '26.27': { yo: [17, 13, 2], npcs: [[17, 7, 1], [15, 11, 4, '26.25#1']], sin: [1] }, // (el de la ROM se quita: en medio no deja pasar)
  ...Object.fromEntries(['26.61', '26.62', '26.63', '26.64'].map((id) => [id, { yo: [2, 2, 1], huecos: 2 }])),
  '26.65': { yo: [9, 6, 1], npcs: [], lleva: { '26.88': ['26.60', 0] } }, // (el ascensor baja a la recepción)
  ...Object.fromEntries(TORRE.map((id) => [id, { yo: [4, 7, 1], npcs: [[10, 12, 1]], sin: [1] }])),
  '37.6': { yo: [4, 7, 1], npcs: [], lleva: { '37.8': ['37.7', 2] } },
  '6.2': { yo: [2, 5, 4], npcs: [[11, 5, 3], [2, 7, 1, '6.0#1']] },
  '9.4': { yo: [1, 5, 4], npcs: [[8, 5, 3], [5, 7, 1, '9.2#1']] },
  '5.3': { yo: [1, 5, 4], npcs: [[8, 5, 3], [5, 7, 1, '5.1#1']] },
};
export const GRAFICOS_FRENTE = [70, 71, 72, 73, 74, 75, 234, 28, 85, 44, 46, 21, 7, 5, 6, 8, 9, 10, 20, 34, 35, 36];
const G_BOLA = 59;

// Lo que dice cada quien (dónde está en la ROM). `seguir`: del segundo rival al último
const TEXTOS = {
  comun: { elige: 0x32E404, pocos: 0x1288DCF },
  torre: {
    hola: 0x32E1B3, pregunta: 0x32E253, nivel: 0x32D85F, adios: 0x32D838, reglas: 0x32E27F, cura: 0x32FF36, retira: 0x33014F, gracias: 0x32D1E7,
    seguir: [0x32FF93, 0x32FFBA, 0x32FFE0, 0x330006, 0x33002C, 0x330051], logro: 0x32D0FA, asLogro: 0x32F159, premio: 0x32F1B4, asViene: 0x3301C6, asPregunta: 0x330235,
    plata: { antes: 0x330261, reto: 0x33034B, pierde: 0x33037A, simbolo: 0x3303DC, adios: 0x33041E }, oro: { antes: 0x3304B6, reto: 0x3305A1, pierde: 0x3305C6, simbolo: 0x330602, adios: 0x33063C },
    dobles: { hola: 0x32E43E, pregunta: 0x32E4D8, reglas: 0x32E4FF },
  },
  cupula: {
    hola: 0x33908D, pregunta: 0x339131, nivel: 0x33942D, adios: 0x339177, reglas: 0x339194, vamos: 0x3396A0, cura: 0x33AB73, retira: 0x33AEA6, gracias: 0x33982A,
    rondas: [0x33A9AD, 0x33AA0C, 0x33AA6B, 0x33AACA], fines: [0x33ABBD, 0x33AC09, 0x33AC55], dos: 0x33AB26, pasa: 0x33AB5E, logro: 0x339755, asLogro: 0x33A080, premio: 0x33A0D8, asPregunta: 0x33AF51,
    plata: { antes: [0x33CAF4, 0x33CC07], reto: 0x33CD3D, pierde: 0x33CDEE, simbolo: 0x33CE2F, adios: 0x33CE70 }, oro: { antes: 0x33CAF4, reto: 0x33D0F4, pierde: 0x33D123, simbolo: 0x33D1CD, adios: 0x33D206 },
    dobles: { hola: 0x3398DC, pregunta: 0x33997A, reglas: 0x3399BA },
  },
  palacio: {
    hola: 0x33DB02, pregunta: 0x33DB9F, nivel: 0x33DE8D, adios: 0x33DE56, reglas: 0x33DBD6, vamos: 0x33E17D, cura: 0x3406A9, retira: 0x3407DB,
    seguir: [0x3406DB, 0x3406FE, 0x340721, 0x340744, 0x340767, 0x34078A], logro: 0x33E1FA, asLogro: 0x33EBF6, premio: 0x33EC3F, asViene: 0x34086E, asPregunta: 0x3408EA,
    plata: { antes: 0x340963, reto: 0x340A73, pierde: 0x340ABF, simbolo: 0x340BB1, adios: 0x340BEE }, oro: { antes: 0x340C59, reto: 0, pierde: 0x340D71, simbolo: 0x340E89, adios: 0x340EBE },
    dobles: { hola: 0x33E8B2, pregunta: 0x33E94A },
  },
  dojo: {
    hola: 0x346930, pregunta: 0x3469AF, nivel: 0x346C82, adios: 0x3469D5, reglas: 0x3469F9, vamos: 0x346F26, cura: 0x348B96, retira: 0x348CFA, empieza: 0x348B21, gana: 0x348B58,
    seguir: [0x348BB8, 0x348BE6, 0x348C13, 0x348C40, 0x348C6D, 0x348C99], logro: 0x346FFF, asLogro: 0x347A13, premio: 0x347A87, asViene: 0x348D94, asPregunta: 0x348E06,
    plata: { antes: 0x348EC5, reto: 0x348F56, pierde: 0x348F7E, simbolo: 0x348FD9, adios: 0x349017 }, oro: { antes: 0x34905D, reto: 0x3490D1, pierde: 0x34913C, simbolo: 0x349179, adios: 0x3491AF },
  },
  fabrica: {
    hola: 0x3496DF, pregunta: 0x34978D, nivel: 0x349A36, adios: 0x349A0F, reglas: 0x3497CC, vamos: 0x349AEA, cura: 0x34B0DF, retira: 0x34B237, presta: 0x34B081, cambia: 0x34B9D6, cambiado: 0x34BA0F, pasa: 0x34BA3E,
    seguir: [0x34B126, 0x34B14B, 0x34B170, 0x34B195, 0x34B1BA, 0x34B1DF], pista: 0x34B272, sinPista: 0x34BC15,
    tipos: [0x34B2B6, 0x34B459, 0x34B52A, 0x34B49E, 0x34B4E4, 0x34B5FE, 0x34B5B9, 0x34B642, 0x34B719, 0x34B2FC, 0x34B341, 0x34B3CE, 0x34B385, 0x34B571, 0x34B414, 0x34B68A, 0x34B6D0], ningunTipo: 0x34B75E,
    logro: 0x349BCF, asLogro: 0x34A0D6, premio: 0x34A136, asViene: 0x34BB2F, asPregunta: 0x34BBCD,
    plata: { antes: 0x34C818, reto: 0x34CA14, pierde: 0x34CA4A, simbolo: 0x34CA7A, adios: 0x34CAB7 }, oro: { antes: 0x34CB40, reto: 0x34CBF5, pierde: 0x34CC1E, simbolo: 0x34CC72, adios: 0x34CCA7 },
    dobles: { hola: 0x349DBD, pregunta: 0x349E65, reglas: 0x349E9E },
  },
  sierpe: {
    hola: 0x34D1AB, pregunta: 0x34D256, nivel: 0x34D4E4, adios: 0x34D4BD, reglas: 0x34D292, vamos: 0x34D7FA, retira: 0x34E418, logro: 0x34D857, asLogro: 0x34DA25, premio: 0x34DA7C, final: 0x34FAFE,
    salas: [0x34E2B1, 0x34E2D9, 0x34E301, 0x34E329, 0x34E351, 0x34E379, 0x34E3A2], duda: 0x34E555, siente: [0x34E61B, 0x34E5E7, 0x34E5B0], bloqueado: 0x34E523,
    presagios: { as: 0x34E7F7, gente: 0x34E698, nostalgia: 0x34E721, susurro: 0x34E6D7, aroma: 0x34E654 },
    cura: [0x34F098, 0x34F0FA], una: 0x34F8ED, dos: 0x34F940, nadie: 0x34F863, duro: [0x34F4C1, 0x34F501, 0x34F54D],
    travesura: { grito: 0x34F2B2, kirlia: 0x34F2C9, dusclops: 0x34F2E9, toxico: 0x34F306, quemado: 0x34F349, paralizado: 0x34F330, dormido: 0x34F31A, hielo: 0x34F37D, fuego: 0x34F362, susto: 0x34F4BC, basta: 0x34F397, perdonKirlia: 0x34F3B4, perdonDusclops: 0x34F3EA, sin: 0x34F422, siento: 0x34F47A },
    plata: { antes: 0x34F582, reto: 0x34F63B, pierde: 0x34F673, simbolo: 0x34F6A0, adios: 0x34F6E1 }, oro: { antes: 0x34F708, reto: 0x34F7CC, pierde: 0x34F7E1, simbolo: 0x34F80F, adios: 0x34F848 },
  },
  piramide: {
    hola: 0x341757, pregunta: 0x3417EC, nivel: 0x341AED, adios: 0x341829, reglas: 0x341850, vamos: 0x341DF7, bolsa: [0x341E40, 0x341EBA, 0x341EDE], baldosa: 0x341F08, logro: 0x34205D, asLogro: 0x342F55, premio: 0x342FE1, pierde: 0x34246F,
    cima: 0x345B4C, conquista: 0x345C2E, segundo: 0x345C72, animo: 0x3463DF,
    plata: { antes: [0x345DC8, 0x345ECD], reto: 0x345FEF, pierde: 0x346027, simbolo: 0x3460B0, adios: 0x3460F2 }, oro: { antes: 0x34611D, reto: 0x346253, pierde: 0x34628D, simbolo: 0x34631F, adios: 0x346359 },
  },
  colina: { hola: 0x35A133, pregunta: 0x35A2A9, adios: 0x35A30C, reglas: 0x35A432, vamos: 0x35A2C7, pierde: 0x35A324, gracias: 0x35A419, dueno: 0x35A66F, regalo: 0x35A7BA, rapido: 0x35A83A, lento: 0x35A929, despide: 0x35A958, volver: 0x35AC78 },
  tiendaPalacio: { hola: 0x3BB8BD, pregunta: 0x3BB92F, adios: 0x3BBB8E, reglas: 0x3BB970, vamos: 0x3BBEE5, logro: 0x3BBF7D, premio: 0x3BC028 },
  tiendaFabrica: { hola: 0x3BC06E, pregunta: 0x3BC0DE, adios: 0x3BC367, reglas: 0x3BC120, vamos: 0x3BC44E, logro: 0, premio: 0x3BC5D9 },
  tiendaDojo: { hola: 0x3BB00D, pregunta: 0x3BB073, adios: 0x3BB0A3, reglas: 0x3BB0C1, vamos: 0x3BB5D0, logro: 0x3BB69E, premio: 0x3BB708 },
};

const textos = (rom, v) => (Array.isArray(v) ? v.map((x) => textos(rom, x)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, textos(rom, x)])) : v ? String(leerMensaje(rom, v + GBA)) : '');

// Las reglas, sin lo de guardar la partida antes de salir (aquí, si se va la conexión, el desafío te espera)
const SOBRA = /guardar? antes|guardas[ ,]|descalificará|DESCANSO|guardarás|^Si quieres (interrumpir|tomarte)|^Si no guardas|^Si salieras/;
const sinGuardar = (t) => t.split('\f').filter((p) => !SOBRA.test(p.replaceAll(/[\n\r]/g, ' '))).join('\f');
const limpias = (v) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'reglas' ? sinGuardar(x) : x && typeof x === 'object' && !Array.isArray(x) ? limpias(x) : x]));

function comprobar(rom) {
  const o = DIR.entrenadores, n = DIR.naturalezas;
  return leerTexto(rom, o + 4, 8) === 'BRADI' && rom.u32(o + 48) > GBA && [61, 68, 61, 68].every((v, i) => rom.u8(n + i) === v)
    && [35, 70, 35, 1, 4, 9, 5, 0].every((v, i) => rom.u8(DIR.rachas + i) === v) && rom.u16(DIR.ases) === 65;
}

// Por clase de entrenador: el sprite de su mapa
function clasesDe(rom) {
  const clases = new Map();
  for (let i = 0; i < HOMBRES + MUJERES; i++) clases.set(rom.u8(DIR.clases + i), rom.u8(DIR.graficos + i));
  return clases;
}
const deClase = (rom, clases, fila, c) => ({ clase: leerTexto(rom, DIR.tablaClases + 13 * rom.u8(DIR.nombresClase + c), 13), s: fila(clases.get(c)), foto: rom.u8(DIR.dibujos + c) });

// { entrenadores, pokes } con sus listas de equipos en `listas` (cada una, una sola vez)
function leerTabla(rom, entrenadores, pokes, cuantos, fila, listas) {
  const clases = clasesDe(rom), r = [];
  let ultimo = 0;
  for (let i = 0; i < cuantos; i++) {
    const o = entrenadores + i * TAM, c = rom.u8(o), l = [];
    for (let p = rom.off(rom.u32(o + 48)); rom.u16(p) !== 0xFFFF; p += 2) l.push(rom.u16(p));
    ultimo = Math.max(ultimo, ...l);
    const clave = l.join();
    let k = listas.findIndex((x) => x.clave === clave);
    if (k < 0) k = listas.push({ clave, l }) - 1;
    const { clase, s, foto } = deClase(rom, clases, fila, c);
    r.push([leerTexto(rom, o + 4, 8), clase, s, foto, k]);
  }
  const q = Array.from({ length: ultimo + 1 }, (_, i) => {
    const o = pokes + i * 16;
    return [rom.u16(o), ...[1, 2, 3, 4].map((k) => rom.u16(o + 2 * k)), rom.u16(DIR.objetos + 2 * rom.u8(o + 10)), rom.u8(o + 11), rom.u8(o + 12)];
  });
  return { entrenadores: r, pokes: q };
}

export function leerFrente(rom, { fila, especies }) {
  if (!comprobar(rom)) return null;
  const listas = [], grande = leerTabla(rom, DIR.entrenadores, DIR.pokes, CUANTOS, fila, listas), tiendas = {};
  for (const [k, [e, p]] of Object.entries(TIENDAS)) {
    const suyas = [];
    tiendas[k] = { ...leerTabla(rom, e, p, DE_TIENDA, fila, suyas), listas: suyas.map((x) => x.l) };
  }
  const dichos = limpias(textos(rom, TEXTOS));
  const nombres = { torre: 'DESTRA', cupula: 'TACTIO', palacio: 'ANICETO', dojo: 'CORO', fabrica: 'SABINO', sierpe: 'FORTUNIA', piramide: 'VALENTE' };
  const as = (o) => [rom.u16(o), rom.u16(o + 2), rom.u8(o + 4), rom.u8(o + 5), [0, 1, 2, 3, 4, 5].map((k) => rom.u8(o + 6 + k)), [0, 1, 2, 3].map((k) => rom.u16(o + 12 + 2 * k))];
  const ases = SITIOS.map((k, i) => {
    const o = DIR.ases + i * 144;
    if (!JSON.stringify(dichos[k]).includes(nombres[k])) throw new Error(`el as de ${k} no es ${nombres[k]}`);
    return { sitio: k, nombre: nombres[k], s: fila(G_ASES[i]), foto: rom.u8(DIR.fotosAses + 32 * i), g: G_ASES[i], rachas: [0, 1, 2].map((x) => rom.u8(DIR.rachas + 4 * i + x)), plata: [0, 1, 2].map((x) => as(o + 24 * x)), oro: [3, 4, 5].map((x) => as(o + 24 * x)) };
  });
  const limpio = (t) => t.toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g, '');
  const lista = new Set(String(leerMensaje(rom, DIR.prohibidos + GBA)).replace(/GEN\. [IVX]+/g, ',').split(/[,.\n\f]/).map(limpio).filter(Boolean));
  const prohibidos = especies.map((e, i) => (e?.n && lista.has(limpio(e.n)) ? i : 0)).filter(Boolean);
  const grupos = buscarGrupos(rom), m = leerMapa(rom, grupos, ...TIENDA_CANJE.split('.').map(Number)), canje = {};
  const { npcs } = guionesDe(rom, grupos, m);
  for (const i of MOSTRADORES) {
    const { ptr } = npcs.get(i);
    for (const [op, , , , l32] of seguir(rom, ptr)) {
      if (op !== MARTE) continue;
      canje[i] = [];
      for (let q = rom.off(l32(0)); rom.u16(q); q += 2) canje[i].push(rom.u16(q));
    }
  }
  const palacio = Array.from({ length: 25 }, (_, k) => [0, 1, 2, 3].map((x) => rom.u8(DIR.naturalezas + 4 * k + x)));
  return { version: 1, puestos: PUESTOS, salas: Object.fromEntries(Object.entries(SALAS).map(([k, s]) => [k, { yo: s.yo }])), ...grande, listas: listas.map((x) => x.l), tiendas, piramide: leerPiramide(rom, grupos), colina: leerColina(rom, (c) => deClase(rom, clasesDe(rom), fila, c)), bola: fila(G_BOLA), ases, palacio, prohibidos, canje, textos: dichos };
}

const PASILLOS = new Set(['37.8', '26.23', '26.6', '26.7', '26.19', '26.20', '26.29', '26.32', '26.35']); // entre la recepción y la sala
// Los mapas del FRENTE y las TIENDAS: quién atiende, y la gente de cada sala
export function ponerEnMapas(carpeta, fila) {
  const abrir = (id) => { const f = path.join(carpeta, `${id}.json`); return fs.existsSync(f) ? [f, JSON.parse(fs.readFileSync(f, 'utf8'))] : null; };
  const quien = (clave) => { const [id, i] = clave.split('#'); return abrir(id)?.[1].npcs.find((n) => n?.i === Number(i))?.s ?? 0; };
  let cuantos = 0;
  for (const id of new Set([...Object.keys(SALAS), ...Object.keys(PUESTOS).map((k) => k.split('#')[0]), ...PASILLOS])) {
    const hay = abrir(id);
    if (!hay) { console.log(`  (falta el mapa ${id})`); continue; }
    const [f, m] = hay, sala = SALAS[id];
    m.npcs = m.npcs.filter((n) => !(n?.i >= GENTE) && !sala?.sin?.includes(n?.i));
    if (!sala) for (const w of m.warps) if (w && (SALAS[w.a] || PASILLOS.has(w.a))) for (const k of ['tipo', 'dir', 'mira', 'sale', 'son', 'anim', 'tam']) delete w[k]; // (a las salas se entra con un desafío, no por la puerta)
    for (const w of m.warps) if (w && sala?.lleva?.[w.a]) [w.a, w.w] = sala.lleva[w.a];
    // los huecos que llena cada quien: donde sea que se pueda estar, y nadie los ve si no tiene un desafío
    const pisables = m.celdas.flatMap((c, k) => (c >> 4 ? [] : [[k % m.ancho, Math.floor(k / m.ancho), 1]]));
    for (const [k, [x, y, dir, s]] of (sala?.npcs ?? pisables.slice(0, sala?.huecos ?? 0)).entries()) {
      m.npcs.push({ i: GENTE + k, x, y, e: m.celdas[y * m.ancho + x] & 15, s: typeof s === 'string' ? quien(s) : Math.max(0, fila(35)), mov: 'quieto', dir, textos: ['…'] });
    }
    if (PASILLOS.has(id)) { fs.writeFileSync(f, JSON.stringify(m)); continue; }
    const hablan = sala ? m.npcs.filter((n) => n).map((n) => n.i) : Object.keys(PUESTOS).filter((k) => k.startsWith(`${id}#`)).map((k) => Number(k.split('#')[1]));
    for (const n of m.npcs) if (n && SIN_HACER.test(n.textos?.[0] ?? '')) n.textos = ['…'];
    const { piezas, cuadros, salida } = m.acertijo ?? {};
    m.acertijo = { tipo: 'frente', hablan, ...(PANEL[id] ? { mira: PANEL[id] } : {}), ...(cuadros ? { piezas, cuadros, ...(salida ? { salida } : {}) } : {}) };
    fs.writeFileSync(f, JSON.stringify(m));
    cuantos++;
  }
  abrirTorre(abrir('37.115'), abrir('37.7'));
  return cuantos;
}

// La TORRE DESAFÍO por fuera: en esta ROM está «en construcción» (alguien tapa la puerta y no lleva a ningún lado)
function abrirTorre(hay, sala) {
  if (!hay || !sala) return;
  Object.assign(sala[1].warps[2], { mira: 1, sale: true }); // de vuelta de la azotea, por el ascensor
  fs.writeFileSync(sala[0], JSON.stringify(sala[1]));
  const [f, m] = hay, x = 58, y = 7;
  m.npcs = m.npcs.filter((n) => !(n?.x === x && n.y === y + 1));
  if (!m.warps.some((w) => w?.a === '37.7')) m.warps.push({ x, y, e: 3, a: '37.7', w: 1, tipo: 'pisar', mira: 1, sale: true });
  fs.writeFileSync(f, JSON.stringify(m));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ruta = process.argv[2];
  if (!ruta) { console.error('Uso: node herramientas/frente.mjs <tu ROM .gba>'); process.exit(1); }
  const DATOS = path.join(AQUI, '..', 'datos'), leer = (f) => JSON.parse(fs.readFileSync(path.join(DATOS, f), 'utf8'));
  const rom = new Rom(fs.readFileSync(ruta)), indice = leer('indice.json'), filas = new Map(indice.npcs.map((s, k) => [s.g, k]));
  const d = leerFrente(rom, { fila: (g) => filas.get(g) ?? -1, especies: leer('combate/especies.json') });
  if (!d) { console.error('Las tablas del FRENTE BATALLA no están donde se esperaban en esta ROM.'); process.exit(1); }
  fs.writeFileSync(path.join(DATOS, 'frente.json'), JSON.stringify(d));
  ponerPisos(rom, buscarGrupos(rom), path.join(DATOS, 'mapas'));
  const mapas = ponerEnMapas(path.join(DATOS, 'mapas'), (g) => filas.get(g) ?? -1);
  const sin = [...d.colina.modos.flatMap((q) => q.pisos.flat()).map((e) => [e.nombre, e.clase, e.s]), ...d.entrenadores, ...Object.values(d.tiendas).flatMap((t) => t.entrenadores)].filter((e) => e[2] < 0).length;
  console.log(`FRENTE BATALLA: ${d.entrenadores.length} entrenadores, ${d.pokes.length} POKéMON, ${d.ases.length} ases, ${d.prohibidos.length} prohibidos, ${Object.values(d.canje).flat().length} premios, ${mapas} mapas${sin ? ` (${sin} sin sprite)` : ''}`);
}
