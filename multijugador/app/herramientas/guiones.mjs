// Guiones (scripts) de los NPCs y carteles: se "ejecutan" a medias para sacar lo que dicen.
// El juego guarda cada guion como bytecode (data/script_cmd_table.inc de pokeemerald). Aquí se recorre con
// todas las banderas como al empezar una partida nueva (más las que pone el guion de inicio del juego), las
// variables en 0 y las preguntas respondidas "no", y se juntan los textos que se mostrarían. Nada de esto se
// ejecuta de verdad: solo se leen bytes de la ROM.
import { leerTexto } from './rom.mjs';

// Bytes de argumentos de cada comando (los de Esmeralda; Quetzal usa los mismos números).
// null = comando que cambia de tamaño o que no conocemos: ahí se deja de leer.
export const ARGS = [
  /* 00 */ 0, 0, 0, 0, 4, 4, 5, 5, 1, 1, 2, 2, 0, 0, 1, 5,
  /* 10 */ 2, 5, 5, 5, 2, 8, 4, 4, 4, 4, 4, 2, 2, 5, 5, 5,
  /* 20 */ 8, 4, 4, 4, 4, 2, 4, 0, 2, 2, 2, 2, 4, 0, 0, 2,
  /* 30 */ 0, 2, 0, 3, 2, 0, 2, 1, 1, 7, 7, 7, 2, 7, 7, 7,
  /* 40 */ 7, 7, 4, 0, 4, 4, 4, 4, 2, 4, 4, 2, 2, 2, 2, 6,
  /* 50 */ 8, 2, 4, 2, 4, 2, 4, 6, 4, 4, 0, 3, null, 0, 0, 0,
  /* 60 */ 2, 2, 2, 6, 2, 3, 0, 4, 0, 0, 0, 0, 0, 0, 2, 4,
  /* 70 */ 5, 5, 0, 4, 4, 4, 0, 1, 4, 14, 2, 4, 2, 3, 1, 3,
  /* 80 */ 3, 3, 3, 3, 3, 5, 4, 4, 4, 2, 3, 0, 0, 0, 0, 2,
  /* 90 */ 5, 5, 5, 3, 0, 3, 2, 1, 2, 2, 1, 4, 2, 3, 2, 2,
  /* A0 */ 0, 4, 8, 0, 2, 0, 1, 2, 4, 3, 8, 2, 4, 4, 0, 4,
  /* B0 */ 4, 7, 0, 2, 2, 2, 5, 0, 4, 4, 4, 5, 5, 4, 4, 5,
  /* C0 */ 2, 2, 2, 1, 7, 0, 3, 1, 4, 0, 0, 0, 5, 2, 2, 0,
  /* D0 */ 2, 7, 3, 2, 0, 2, 0, 7, 0, 0, 0, 4, 1, 3, 3, 4,
  /* E0 */ 7, 3, 5, , 0, , , , , 2, 2, 0, 5, 2, 1, 2, // (de Quetzal: 0xE9 da uno especial y 0xEA lo recoge, 0xEC setwildbattle de un shiny, 0xED y 0xEE miran el que eliges, 0xEF el HUEVO RARO)
];
const OP = {
  END: 0x02, RETURN: 0x03, CALL: 0x04, GOTO: 0x05, GOTO_IF: 0x06, CALL_IF: 0x07, GOTO_STD: 0x08, CALL_STD: 0x09,
  GOTO_STD_IF: 0x0A, CALL_STD_IF: 0x0B, LOADWORD: 0x0F, SETVAR: 0x16, ADDVAR: 0x17, SUBVAR: 0x18, COPYVAR: 0x19,
  SETORCOPYVAR: 0x1A, COMPARE_VAR_VALUE: 0x21, COMPARE_VAR_VAR: 0x22, SPECIALVAR: 0x26, SETFLAG: 0x29,
  CLEARFLAG: 0x2A, CHECKFLAG: 0x2B, TRAINERBATTLE: 0x5C, CHECKTRAINERFLAG: 0x60, MESSAGE: 0x67, YESNO: 0x6E,
  MULTICHOICE: 0x6F, MULTICHOICE_DEF: 0x70, MULTICHOICE_GRID: 0x71, POKEMART: 0x86, MESSAGE_INSTANT: 0xDB,
  MESSAGE_AUTOSCROLL: 0x9B, CHECKITEM: 0x47, CHECKITEMSPACE: 0x46, CHECKPARTYMOVE: 0x7C, RANDOM: 0x8F,
  GOTONATIVE: 0x24,
};
// callstd que muestran el texto cargado con loadword 0 (MSGBOX_NPC, SIGN, DEFAULT, YESNO, AUTOCLOSE, GETPOINTS, POKENAV)
const STD_MENSAJE = new Set([2, 3, 4, 5, 6, 9, 10]);
const STD_OBJETO = new Set([0, 1, 7]); // dar o encontrar un objeto: se dice que sí cabía en la mochila
const STD_SI_NO = 5;
const VAR_RESULT = 0x800D;
// tabla de condiciones de goto_if (<, =, >, <=, >=, !=) contra el resultado de la última comparación (0 <, 1 =, 2 >)
const CONDICION = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [0, 1, 1], [1, 0, 1]];
// tamaño de trainerbattle según su tipo (después de tipo, entrenador y número de objeto): de Esmeralda
// (el 13 es de Kanto, trainerbattle_earlyrival: no reta con texto; trae lo que dice al perder y al ganar)
export const LARGO_ENTRENADOR = [8, 12, 12, 4, 12, 8, 16, 12, 16, 8, 8, 8, 8, 8];
export const SIN_RETO = new Set([3, 13]);

const MAX_PASOS = 600;
const MAX_TEXTOS = 6;

// Recorre el guion en `ptr`. Devuelve { textos: [ptr...], entrenador (ptr del texto de reto o 0), idEntrenador (su número
// en gTrainers, si hay trainerbattle), tienda, banderas }.
// banderas: Set de las que están puestas (se modifica si el guion pone o quita alguna).
export function recorrer(rom, ptr, banderas = new Set()) {
  const r = { textos: [], entrenador: 0, tienda: false, banderas };
  const vars = new Map();
  const pila = [];
  let pc = ptr, cmp = 0, cargado = 0, pasos = 0;
  const vistos = new Set();
  const valorVar = (v) => (v < 0x4000 ? v : vars.get(v) ?? 0); // < 0x4000 es un número, no una variable
  const saltar = (destino) => { pc = destino; };
  const texto = (p) => { if (rom.esPtr(p) && r.textos.length < MAX_TEXTOS) r.textos.push(p); };
  while (pasos++ < MAX_PASOS && rom.esPtr(pc)) {
    const o = rom.off(pc), op = rom.u8(o);
    const n = op === OP.TRAINERBATTLE ? 5 + (LARGO_ENTRENADOR[rom.u8(o + 1)] ?? -1000) : ARGS[op];
    if (n === undefined || n === null || n < 0) break; // comando desconocido: hasta aquí se entiende
    if (r.textos.length >= MAX_TEXTOS) break;
    const sig = pc + 1 + n;
    const a8 = (k) => rom.u8(o + 1 + k), a16 = (k) => rom.u16(o + 1 + k), a32 = (k) => rom.u32(o + 1 + k);
    switch (op) {
      case OP.END: return r;
      case OP.RETURN: if (!pila.length) return r; pc = pila.pop(); continue;
      case OP.CALL: pila.push(sig); saltar(a32(0)); continue;
      case OP.GOTO: saltar(a32(0)); continue;
      case OP.GOTONATIVE: return r;
      case OP.GOTO_IF: case OP.CALL_IF: {
        const c = a8(0);
        if (c < 6 && CONDICION[c][cmp]) {
          // un bucle que vuelve a la misma condición no lleva a nada nuevo
          const clave = `${pc}:${cmp}`;
          if (vistos.has(clave)) return r;
          vistos.add(clave);
          if (op === OP.CALL_IF) pila.push(sig);
          saltar(a32(1));
          continue;
        }
        break;
      }
      case OP.CALL_STD: case OP.GOTO_STD: case OP.CALL_STD_IF: case OP.GOTO_STD_IF: {
        const conCond = op === OP.CALL_STD_IF || op === OP.GOTO_STD_IF;
        if (conCond && !(a8(0) < 6 && CONDICION[a8(0)][cmp])) break;
        const std = conCond ? a8(1) : a8(0);
        if (STD_MENSAJE.has(std)) texto(cargado);
        if (std === STD_SI_NO) vars.set(VAR_RESULT, 0); // "no"
        if (STD_OBJETO.has(std)) vars.set(VAR_RESULT, 1);
        if (op === OP.GOTO_STD || op === OP.GOTO_STD_IF) return r;
        break;
      }
      case OP.LOADWORD: if (a8(0) === 0) cargado = a32(1); break;
      case OP.SETVAR: vars.set(a16(0), a16(2)); break;
      case OP.ADDVAR: vars.set(a16(0), (valorVar(a16(0)) + a16(2)) & 0xFFFF); break;
      case OP.SUBVAR: vars.set(a16(0), (valorVar(a16(0)) - a16(2)) & 0xFFFF); break;
      case OP.COPYVAR: case OP.SETORCOPYVAR: vars.set(a16(0), valorVar(a16(2))); break;
      case OP.COMPARE_VAR_VALUE: case OP.COMPARE_VAR_VAR: {
        const x = valorVar(a16(0)), y = op === OP.COMPARE_VAR_VAR ? valorVar(a16(2)) : a16(2);
        cmp = x < y ? 0 : x === y ? 1 : 2;
        break;
      }
      case OP.SPECIALVAR: case OP.RANDOM: vars.set(op === OP.RANDOM ? VAR_RESULT : a16(0), 0); break;
      case OP.CHECKITEM: case OP.CHECKITEMSPACE: vars.set(VAR_RESULT, 0); break;
      case OP.CHECKPARTYMOVE: vars.set(VAR_RESULT, 6); break; // PARTY_SIZE: nadie lo sabe
      case OP.SETFLAG: banderas.add(a16(0)); break;
      case OP.CLEARFLAG: banderas.delete(a16(0)); break;
      case OP.CHECKFLAG: cmp = banderas.has(a16(0)) ? 1 : 0; break;
      case OP.CHECKTRAINERFLAG: cmp = 0; break;
      case OP.MESSAGE: case OP.MESSAGE_INSTANT: case OP.MESSAGE_AUTOSCROLL: texto(a32(0)); break;
      case OP.YESNO: vars.set(VAR_RESULT, 0); break;
      case OP.MULTICHOICE: case OP.MULTICHOICE_DEF: case OP.MULTICHOICE_GRID: vars.set(VAR_RESULT, 127); break; // cancelar
      case OP.POKEMART: r.tienda = true; return r;
      case OP.TRAINERBATTLE: {
        // reto de un entrenador: lo que dice al verte (el tipo 3 no tiene texto de reto)
        const tipo = a8(0);
        if (!SIN_RETO.has(tipo) && !r.entrenador) r.entrenador = a32(5);
        r.idEntrenador = a16(1);
        return r;
      }
      default:
    }
    pc = sig;
  }
  return r;
}

// El guion que pone las banderas de una partida nueva (EventScript_ResetAllMapFlags): la tira más larga de
// setflag seguidos. Devuelve el Set de banderas puestas al empezar.
export function banderasIniciales(rom) {
  let mejor = null;
  for (let o = 0; o + 3 <= rom.n; o++) {
    if (rom.u8(o) !== OP.SETFLAG || (o >= 3 && rom.u8(o - 3) === OP.SETFLAG)) continue;
    let k = 0;
    while (o + k * 3 + 3 <= rom.n && rom.u8(o + k * 3) === OP.SETFLAG && rom.u16(o + k * 3 + 1) < 0x1000) k++;
    if (!mejor || k > mejor.k) mejor = { o, k };
  }
  const banderas = new Set();
  if (mejor && mejor.k >= 30) recorrer(rom, 0x08000000 + mejor.o, banderas);
  return banderas;
}

// --- Textos ------------------------------------------------------------------------------------------------
// Se guardan como cadenas con: '\n' salto de línea, '\r' sigue abajo (el cuadro sube una línea), '\f' página
// nueva, '{JUGADOR}' y '{RIVAL}'. Las letras sin equivalente van como U+E000 + su número en el juego (las
// fuentes del navegador las dibujan igual).
const ESPECIAL = 0xE000;
const MAX_LETRAS = 600;
// argumentos de los códigos de control FC xx (text.c, sControlCodeLengths sin contar FC y el código)
const LARGO_FC = [0, 1, 1, 1, 3, 1, 1, 0, 1, 0, 0, 2, 1, 1, 1, 0, 2, 1, 1, 1, 1, 0, 0, 0, 0];
const MARCAS = { 0x01: '{JUGADOR}', 0x05: '', 0x06: '{RIVAL}' }; // 05: {KUN}, que en español no se lee


export function leerMensaje(rom, ptr, huecos = {}) {
  if (!rom.esPtr(ptr)) return '';
  const o = rom.off(ptr);
  let s = '';
  for (let i = 0; i < MAX_LETRAS && o + i < rom.n; i++) {
    const c = rom.u8(o + i);
    if (c === 0xFF) break;
    if (c === 0xFE) { s += '\n'; continue; }
    if (c === 0xFA) { s += '\r'; continue; }
    if (c === 0xFB) { s += '\f'; continue; }
    if (c === 0xFD) { s += huecos[rom.u8(o + i + 1)] ?? MARCAS[rom.u8(o + i + 1)] ?? '…'; i++; continue; }
    if (c === 0xFC) { i += 1 + (LARGO_FC[rom.u8(o + i + 1)] ?? 0); continue; }
    if (c === 0xF8 || c === 0xF9) { i++; continue; } // iconos de botones y símbolos extra
    const letra = leerTexto(rom, o + i, 1);
    s += c === 0 ? ' ' : letra || String.fromCodePoint(ESPECIAL + c);
  }
  return s.replace(/ +$/gm, '');
}
