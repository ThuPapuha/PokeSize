// Las cinemáticas de la ROM: los guiones donde los personajes caminan, saltan, sacan un ¡!, la pantalla se funde,
// cambia la música... Cada una se "traza": se recorre su guion con las variables y banderas del momento de la historia
// y se anota en orden lo que se vería (la ROM solo se lee, no se ejecuta nada). El navegador la reproduce igual
// (publico/cinematica.js) y el servidor decide cuándo toca (servidor/cinematicas.mjs y historia/<región>.json).
//
// Qué cinemáticas hay lo dice historia/<región>-cinematicas.json: { version, escenas: { <id>: { mapa, guion, en?, si?,
// pon?, g?, vars?, banderas?, respuestas?, desde?, hasta? } } }
//   guion   "npc:4", "cas" (con en: [[x, y], ...], una por casilla; si: "4057=0", la variable que pide), "cartel:3,1"
//           o "mapa:2:4057=2" (el guion del mapa de tipo 2 cuya variable vale eso)
//   en      dónde estás tú al empezar: [[x, y, dir], ...]. En un npc se calcula: las casillas de sus cuatro lados
//   pon     { "1": [x, y, dir] }: dónde está ese personaje al empezar (si el mapa lo mueve antes)
//   g       { "1": 134 }: su gráfico, si la ROM lo pone con una variable
//   vars    { "20168": 1 }: variables en hexadecimal; con un 2 delante (de 6 cifras), lo que contesta ese special
//   desde, hasta  empieza en esa op / se corta justo antes: un número o "sp 482" (la primera que empieza así)
//   barco   { pasos, a: [mapa, x, y, dir] }: la barca zarpa, se funde y apareces en `a` (en la ROM cruza varios mapas)
//   camara  [x, y]: la cámara va primero ahí (la escena se ve en otro lado del mapa, estés donde estés)
//   mas     ops de más al final (que alguien se vaya con un fundido: [["f",1],["tapar",14],["f",0]]); pre: al principio
//   no      true: a sus preguntas se les puede decir que NO (la escena se corta y se puede volver a empezar)
//   quieto  true: tú no te mueves (los pasos del jugador se quitan)
//   genero  0 | 1: siempre como chico o como chica (la casa del juego es una sola)
//   pk      { "2": 151 }: ese personaje es un POKéMON que solo se ve en la escena (los demás son los del mapa)
//   legendario [243, 40]: el que está ahí parado y su nivel (en la ROM los pone su código)
//   inicial "5147": la variable donde la ROM anota qué inicial tomó tu rival (0 fuego, 1 planta, 2 agua): sale una por cada uno
//   va      [mapa, x, y, dir]: a dónde te lleva al terminar (lo que en la ROM hace el código: el SALÓN DE LA FAMA)
// Una escena con peleas sale en partes (0 antes de la primera pelea, 1 después...). Se escriben en
// datos/cinematicas.json: sus textos y movimientos son de la ROM, así que no van con el código.
//
//   node herramientas/cinematicas.mjs <rom.gba> [--datos carpeta]            todas las de historia/
//   node herramientas/cinematicas.mjs <rom.gba> --ver mapa guion [var=valor ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rom } from './rom.mjs';
import { buscarGrupos, leerMapa } from './mapas.mjs';
import { leerTexto } from './rom.mjs';
import { ARGS, LARGO_ENTRENADOR, SIN_RETO, leerMensaje } from './guiones.mjs';
import { movimiento } from './npcs.mjs';
import { celda, prepararMapa, puedePisar, OPUESTA } from '../publico/reglas.js';
import { desplazar, JUGADOR, CAMARA } from '../publico/cinematica.js';
import { especiesPorGrafico } from './seguidores.mjs';

const MAX_PASOS = 6000, MAX_OPS = 1200;
const VAR_RESULT = 0x800D, VAR_MIRA = 0x800C, VAR_CABE = 0x8007; // (la última: si cupo en la mochila lo que te dieron)
const CONDICION = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [0, 1, 1], [1, 0, 1]];
const TIPO_TEXTO = { 2: 'npc', 3: 'cartel', 4: 'texto', 5: 'sino', 6: 'cierra', 9: 'puntos', 10: 'nav' };

// gStdStrings: los textos cortos que se meten en otros ("MEDALLA ROCA")
const TEXTOS_FIJOS = 0x120F250;
const textoFijo = (rom, k) => { const p = rom.u32(TEXTOS_FIJOS + k * 4); return k < 0x100 && rom.esPtr(p) ? leerTexto(rom, rom.off(p), 40) : ''; };

// Los pasos de un `applymovement` (bytes MOVEMENT_ACTION_* hasta 0xFE)
export function leerMovimiento(rom, ptr) {
  const l = [];
  if (!rom.esPtr(ptr)) return l;
  for (let o = rom.off(ptr), k = 0; k < 200; k++, o++) {
    const a = rom.u8(o);
    if (a === 0xFE || a === 0xFF) break;
    l.push(a);
  }
  return l;
}

// Recorre el guion `ptr` como el juego. e: { vars: Map, banderas: Set, respuestas: [..] (a cada sí/no o menú, por
// orden; sin respuesta, sí), genero (0 chico, 1 chica), jugador: { x, y, dir } }. Devuelve { ops, avisos, jugador (dónde
// queda) }; ops: [op, ...datos] en orden:
//   t texto,tipo · m quién,[pasos] · w quién (espera su movimiento; 0 = todos) · d cuadros · se/fan/mus n · wse/wfan
//   musfin (vuelve la del mapa) · musfuera/musdentro v · f modo (0 aclara, 1 a negro, 2 aclara del blanco, 3 a blanco),v
//   + quién · - quién · xy quién,x,y · dir quién,dir · ver/tapar quién · puerta x,y,abre · tile x,y,metatile,solido
//   grito especie · fx n · sp n · nativo ptr · obj id,n · poke especie,nivel,{objeto, naturaleza, mov} · huevo · pelea id,tipo
//   salvaje sp,nv,obj · toma obj,n (te lo quita) · recoge n (te quita ese POKéMON) · dinero n · cobra n
//   viaje mapa,warp,x,y · clima n · var v,n · ban n,1|0 · cierra
// special(id, vars, huecos): contesta por la rutina del juego que se llama así (lo que devuelva es su resultado)
// tiene: Set de los objetos que llevas (y 'pk' si llevas el POKéMON que piden); sin él, los que contesten `respuestas`
export function trazar(rom, ptr, { vars = new Map(), banderas = new Set(), respuestas = [], genero = 0, jugador = null, tiene = null, special = null } = {}) {
  const ops = [], pila = [], resp = [...respuestas];
  if (!vars.has(VAR_MIRA)) vars.set(VAR_MIRA, jugador?.dir ?? 2); // hacia dónde miras al hablar (VAR_FACING): arriba
  let pc = ptr, cmp = 0, cargado = 0, pasos = 0;
  const avisos = [], huecos = {}, yo = jugador ? { ...jugador } : null;
  const val = (v) => (v < 0x4000 ? v : vars.get(v) ?? 0);
  const poner = (...o) => { if (ops.length < MAX_OPS) ops.push(o); };
  const texto = (p, tipo) => { const s = rom.esPtr(p) ? leerMensaje(rom, p, huecos) : ''; if (s) poner('t', s, tipo); };
  const responder = () => (resp.length ? resp.shift() : 1);
  while (pasos++ < MAX_PASOS && rom.esPtr(pc)) {
    const o = rom.off(pc), op = rom.u8(o);
    const n = op === 0x5C ? 5 + (LARGO_ENTRENADOR[rom.u8(o + 1)] ?? -1000) : ARGS[op];
    if (n === undefined || n === null || n < 0) { avisos.push(`0x${op.toString(16)}@${pc.toString(16)}`); break; }
    const sig = pc + 1 + n;
    const a8 = (k) => rom.u8(o + 1 + k), a16 = (k) => rom.u16(o + 1 + k), a32 = (k) => rom.u32(o + 1 + k);
    switch (op) {
      case 0x02: return { ops, avisos, jugador: yo };
      case 0x03: if (!pila.length) return { ops, avisos, jugador: yo }; pc = pila.pop(); continue;
      case 0x04: pila.push(sig); pc = a32(0); continue;
      case 0x05: pc = a32(0); continue;
      case 0x06: case 0x07: if (a8(0) < 6 && CONDICION[a8(0)][cmp]) { if (op === 0x07) pila.push(sig); pc = a32(1); continue; } break;
      case 0x08: case 0x09: case 0x0A: case 0x0B: {
        const cond = op >= 0x0A;
        if (cond && !(a8(0) < 6 && CONDICION[a8(0)][cmp])) break;
        const std = cond ? a8(1) : a8(0);
        if (TIPO_TEXTO[std]) texto(cargado, TIPO_TEXTO[std]);
        if (std === 5) { const r = responder(); poner('r', r); vars.set(VAR_RESULT, r); }
        if (std === 0 || std === 1 || std === 7) { poner('obj', val(0x8000), val(0x8001) || 1, std); vars.set(VAR_RESULT, 1); vars.set(VAR_CABE, 1); }
        if (op === 0x08 || op === 0x0A) return { ops, avisos, jugador: yo };
        break;
      }
      case 0x0F: if (a8(0) === 0) cargado = a32(1); break;
      case 0x16: vars.set(a16(0), a16(2)); if (a16(0) >= 0x4010 && a16(0) < 0x8000) poner('var', a16(0), a16(2)); break;
      case 0x17: vars.set(a16(0), (val(a16(0)) + val(a16(2))) & 0xFFFF); break;
      case 0x18: vars.set(a16(0), (val(a16(0)) - val(a16(2))) & 0xFFFF); break;
      case 0x19: vars.set(a16(0), val(a16(2))); break;
      case 0x1A: vars.set(a16(0), val(a16(2))); break;
      case 0x21: case 0x22: { const x = val(a16(0)), y = op === 0x22 ? val(a16(2)) : a16(2); cmp = x < y ? 0 : x === y ? 1 : 2; break; }
      case 0x23: poner('nativo', a32(0)); break;
      case 0x24: poner('nativo', a32(0)); break; // espera a que esa función termine y sigue
      case 0x25:
        poner('sp', a16(0), val(0x8004), val(0x8005), val(0x8006), val(0x8007));
        if (vars.has(0x20000 + a16(0))) vars.set(VAR_RESULT, vars.get(0x20000 + a16(0)));
        { const r = special?.(a16(0), vars, huecos); if (r !== undefined) vars.set(VAR_RESULT, r); }
        break;
      case 0x26: {
        poner('sp', a16(2), a16(0));
        const r = special?.(a16(2), vars, huecos);
        if (r !== undefined) vars.set(a16(0), r); else if (!vars.has(a16(0) | 0x10000)) vars.set(a16(0), vars.get(0x20000 + a16(2)) ?? 0);
        break;
      }
      case 0x28: poner('d', a16(0)); break;
      case 0x29: banderas.add(a16(0)); poner('ban', a16(0), 1); break;
      case 0x2A: banderas.delete(a16(0)); poner('ban', a16(0), 0); break;
      case 0x2B: cmp = banderas.has(a16(0)) ? 1 : 0; break;
      case 0x2F: poner('se', a16(0)); break;
      case 0x30: poner('wse'); break;
      case 0x31: poner('fan', a16(0)); break;
      case 0x32: poner('wfan'); break;
      case 0x33: poner('mus', a16(0)); break;
      case 0x35: poner('musfin'); break;
      case 0x36: poner('mus', a16(0)); break;
      case 0x37: poner('musfuera', a8(0)); break;
      case 0x38: poner('musdentro', a8(0)); break;
      case 0x39: case 0x3A: case 0x3B: case 0x3C: case 0x3D: case 0x3E: case 0x3F:
        if (op === 0x3C) poner('viaje', `${a8(0)}.${a8(1)}`, 255, yo?.x ?? 0, yo?.y ?? 0); // un agujero: caes en la misma casilla del piso de abajo
        else if (op !== 0x3E && op !== 0x3F) { const [x, y] = [val(a16(3)), val(a16(5))]; poner('viaje', `${a8(0)}.${a8(1)}`, a8(2), x, y); }
        break;
      case 0x42: vars.set(a16(0), yo?.x ?? 0); vars.set(a16(2), yo?.y ?? 0); break;
      case 0x44: poner('obj', val(a16(0)), val(a16(2)), 2); vars.set(VAR_RESULT, 1); vars.set(VAR_CABE, 1); break;
      case 0x45: poner('toma', val(a16(0)), val(a16(2)) || 1); vars.set(VAR_RESULT, 1); break;
      case 0x46: case 0x47: vars.set(VAR_RESULT, op === 0x46 ? 1 : tiene ? Number(tiene.has(val(a16(0)))) : resp.length ? resp.shift() : 0); break;
      case 0x4F: case 0x50: {
        const quien = val(a16(0)), l = leerMovimiento(rom, a32(2));
        poner('m', quien, l);
        if (quien === JUGADOR && yo) { desplazar(yo, l); vars.set(VAR_MIRA, yo.dir); }
        break;
      }
      case 0x51: case 0x52: poner('w', val(a16(0))); break;
      case 0x53: case 0x54: poner('-', val(a16(0))); break;
      case 0x55: case 0x56: poner('+', val(a16(0))); break;
      case 0x57: case 0x63: poner(op === 0x57 ? 'xy' : 'fija', val(a16(0)), val(a16(2)), val(a16(4))); break;
      case 0x58: poner('ver', val(a16(0))); break;
      case 0x59: poner('tapar', val(a16(0))); break;
      case 0x5A: poner('mira'); break;
      case 0x5B: poner('dir', val(a16(0)), a8(2)); break;
      case 0x5C: {
        const tipo = a8(0), id = a16(1);
        if (banderas.has(0x500 + id)) break; // ya le ganaste: sigue lo que dice después
        if (!SIN_RETO.has(tipo)) texto(a32(5), 'npc');
        poner('pelea', id, tipo, a32(SIN_RETO.has(tipo) ? 5 : 9), [4, 6, 7, 8].includes(tipo) ? a32(13) : 0); // (el último, si no traes dos)
        // tipos con guion para después de ganar: 1, 2 (con y sin música), 6 y 8 (dobles)
        const tras = { 1: 13, 2: 13, 6: 17, 8: 17 }[tipo];
        if (tras) { pc = a32(tras); continue; }
        break;
      }
      case 0x60: cmp = banderas.has(0x500 + a16(0)) ? 1 : 0; break;
      case 0x65: poner('mov', val(a16(0)), a8(2)); break;
      case 0x67: case 0xDB: case 0x9B: texto(a32(0) || cargado, 'abierto'); break;
      case 0x68: case 0x66: case 0x6D: break;
      case 0x69: case 0x6A: poner('mira0'); break;
      case 0x6E: { const r = responder(); poner('r', r); vars.set(VAR_RESULT, r); break; }
      case 0x6F: case 0x70: case 0x71: { const r = resp.length ? resp.shift() : 0; poner('menu', a8(2), r); vars.set(VAR_RESULT, r); break; }
      case 0x79: poner('poke', val(a16(0)), a8(2)); vars.set(VAR_RESULT, 0); break;
      case 0x7A: poner('huevo', val(a16(0))); break;
      case 0x7C: vars.set(VAR_RESULT, 6); break;
      case 0x7D: huecos[a8(0) + 2] = `{E:${val(a16(1))}}`; break;
      case 0x80: huecos[a8(0) + 2] = `{O:${val(a16(1))}}`; break;
      case 0x82: huecos[a8(0) + 2] = `{M:${val(a16(1))}}`; break;
      case 0x83: huecos[a8(0) + 2] = String(val(a16(1))); break;
      case 0x84: huecos[a8(0) + 2] = textoFijo(rom, val(a16(1))); break;
      case 0x85: huecos[a8(0) + 2] = rom.esPtr(a32(1)) ? leerMensaje(rom, a32(1), huecos) : ''; break;
      case 0xA0: vars.set(VAR_RESULT, genero); break;
      case 0x8F: vars.set(VAR_RESULT, 0); break;
      case 0x90: poner('dinero', a32(0)); break;
      case 0x91: poner('cobra', a32(0)); break;
      case 0x92: vars.set(VAR_RESULT, 1); break; // te alcanza
      case 0x43: vars.set(VAR_RESULT, 5); break; // cuántos llevas
      case 0x97: poner('f', a8(0)); break;
      case 0x98: poner('f', a8(0), a8(1)); break;
      case 0x9C: poner('fx', a16(0)); break;
      case 0x9D: vars.set(0x30000 + a8(0), val(a16(1))); poner('fxarg', a8(0), val(a16(1))); break;
      case 0x9E: poner('wfx', a16(0)); break;
      case 0xA1: poner('grito', val(a16(0)), a16(2)); break;
      case 0xA2: poner('tile', val(a16(0)), val(a16(2)), a16(4), a16(6)); break;
      case 0xA4: poner('clima', a16(0)); break;
      case 0xA5: poner('climaya'); break;
      case 0xAC: case 0xAF: poner('puerta', val(a16(0)), val(a16(2)), 1); break;
      case 0xAD: case 0xB0: poner('puerta', val(a16(0)), val(a16(2)), 0); break;
      case 0xAE: poner('wpuerta'); break;
      case 0xB6: poner('salvaje', a16(0), a8(2), a16(3)); break;
      case 0xEC: poner('salvaje', a16(0), a8(2), a16(3), 1); break; // (de Quetzal: de otros colores, como el GYARADOS rojo)
      case 0xB7: poner('peleasalvaje'); vars.set(VAR_RESULT, 1); break;
      // de Quetzal: 0xE9 te da un POKéMON especial y 0xEA lo recoge (2: no lo llevas); 0xED y 0xEE miran el que eliges
      case 0xE9: {
        const e = ESPECIALES[a16(0)];
        if (e) { poner('poke', ...e); for (const k of [2, 3, 4]) huecos[k] = `{E:${e[0]}}`; }
        vars.set(VAR_RESULT, 0);
        break;
      }
      case 0xEA: poner('recoge', a16(0)); vars.set(VAR_RESULT, tiene?.has('pk') ? 0 : 2); break;
      case 0xED: vars.set(VAR_RESULT, tiene?.has('nv100') ? 1 : tiene?.has('pk') ? 2 : 0); break;
      case 0xEE: vars.set(VAR_RESULT, tiene?.has('pk') ? 1 : 0); break;
      case 0xEF: poner('huevo', RAROS); vars.set(VAR_RESULT, 0); break; // el HUEVO RARO: uno de esos, al azar
      case 0xC5: poner('wgrito'); break;
      case 0xDA: poner('cierra'); break;
      case 0x27: poner('wsp'); break;
      default:
    }
    pc = sig;
  }
  return { ops, avisos, jugador: yo };
}

// El guion de un sitio de un mapa: "npc:4", "cas:17,42", "cartel:3,1", "mapa:2:4057=2" (o "0x8123456" tal cual)
export function buscarGuion(rom, grupos, id, donde) {
  if (/^0x[0-9a-f]+$/i.test(donde)) return parseInt(donde, 16);
  const [g, k] = id.split('.').map(Number), m = leerMapa(rom, grupos, g, k), o = m.eventos;
  const [tipo, a, b] = donde.split(':');
  if (tipo === 'npc') {
    for (let i = 0; i < rom.u8(o); i++) { const e = rom.off(rom.u32(o + 4)) + 24 * i; if (rom.u8(e) === Number(a)) return rom.u32(e + 16); }
  } else if (tipo === 'cas') {
    const [x, y] = a.split(',').map(Number);
    for (let i = 0; i < rom.u8(o + 2); i++) {
      const e = rom.off(rom.u32(o + 12)) + 16 * i;
      if (rom.u16(e) !== x || rom.u16(e + 2) !== y || !rom.esPtr(rom.u32(e + 12))) continue;
      if (b && `${rom.u16(e + 6).toString(16)}=${rom.u16(e + 8)}` !== b) continue;
      return rom.u32(e + 12);
    }
  } else if (tipo === 'cartel') {
    const [x, y] = a.split(',').map(Number);
    for (let i = 0; i < rom.u8(o + 3); i++) { const e = rom.off(rom.u32(o + 16)) + 12 * i; if (rom.u16(e) === x && rom.u16(e + 2) === y && rom.u8(e + 5) <= 4) return rom.u32(e + 8); }
  } else if (tipo === 'mapa') {
    const ho = rom.off(rom.u32(rom.off(grupos.tablas[g]) + k * 4)), ms = rom.u32(ho + 8);
    if (rom.esPtr(ms)) for (let e = rom.off(ms), q = 0; rom.u8(e) && q < 16; e += 5, q++) {
      if (rom.u8(e) !== Number(a)) continue;
      const p = rom.u32(e + 1);
      if (!b) return p;
      for (let c = rom.off(p), z = 0; rom.u16(c) && z < 30; c += 8, z++) if (`${rom.u16(c).toString(16)}=${rom.u16(c + 2)}` === b) return rom.u32(c + 4);
    }
  }
  return 0;
}

// ------------------------------------------------------------ de la ROM a algo que se puede reproducir

const D4 = [[0, 0], [0, 1], [0, -1], [-1, 0], [1, 0]];
const CLIMA = { 0: 'despejado', 1: 'despejado', 2: 'despejado', 3: 'lluvia', 4: 'nieve', 5: 'tormenta', 6: 'niebla', 7: 'ceniza', 8: 'arena', 9: 'niebla', 11: 'sombra', 12: 'sequia', 13: 'diluvio', 15: 'diluvio' };
const RIVAL = new Set([240, 241, 242, 243, 244, 100, 105]); // OBJ_EVENT_GFX_VAR_0..., Bruno y Aura: el rival (a pie, en bici)
const SP = { AGITAR: 322, CAMARA: 288, SIN_CAMARA: 289, ORBE: 294, SIN_ORBE: 295, BLASCO: 170, LEGENDARIO: 494, PELEAS: [324, 325], FANTASMA: 753, CURAR: 0 };
// Los de 0xE9 (0x082A0AC0): KENYA, el SHUCKLE de ORQUÍDEA, el ROTOM de BILL y el DRATINI del MAESTRO DRAGÓN; y las crías del HUEVO RARO (0x09992E06)
const ESPECIALES = { 1: [21, 20], 2: [213, 20, { objeto: 53 }], 3: [479, 20], 4: [147, 35, { naturaleza: 3, mov: 245 }] };
const RAROS = [172, 173, 174, 236, 238, 239, 240];
const HAY_LEGENDARIO = [705, 709, 755, 758, 829]; // los que dicen si está el de esa casilla, y ponen cuál es y su nivel en 8004 y 8005
const FX = { VOLAR: 30, DESTELLO: 54 };
// lo que no se ve en el navegador (o lo lleva el servidor)
const CALLADAS = new Set(['wse', 'wfan', 'var', 'ban', 'wsp', 'nativo', 'cierra', 'mira0', 'climaya', 'wgrito', 'wpuerta', 'fxarg', 'wfx', 'pos', 'huevo', 'menu', 'toma', 'recoge', 'cobra']);

// Los avisos de un objeto que te dan (en Kanto y Johto los dice cada guion) y a qué bolsillo de la mochila va
export const RECIBES = /^¡?\{JUGADOR\}\s+(obtuvo|recibió|recuperó|ha\s+recibido|consiguió)\s|^¡?(Obtuviste|Obtuvo|Recibiste)\s/;
// «¿Quieres darle un mote a tu EEVEE?»: aquí no se puede, así que ni se pregunta (y decir que no cortaba la escena sin dártelo)
export const MOTE = /¿Quieres\s+darle\s+un\s+mote/i;
export const GUARDAS = /^\{JUGADOR\}\s+(guardó|puso|metió)\s.*bolsillo/is;
const llano = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const avisaDe = (t, objeto) => RECIBES.test(t) && llano(objeto).split(' ').every((w) => llano(t).includes(w));

// Un texto de `trazar` con sus nombres puestos. nombre(t, n): t es 'E' (especie), 'O' (objeto) o 'M' (movimiento)
export const conNombres = (t, nombre) => t.replace(/\{([EOM]):(\d+)\}/g, (_, k, n) => nombre(k, Number(n))).replace(/ +(?=[!?])/g, '');
export const nombrar = (datos) => (t, n) => (t === 'E' ? datos?.nombreEspecie(n) : t === 'M' ? datos?.nombreMov(n) : datos?.nombreObj(n)) || '???';

// Los object events de un mapa: id de la ROM -> { g, x, y, dir }
export function leerActores(rom, m) {
  const o = m.eventos, p = rom.u32(o + 4), r = new Map();
  for (let k = 0; k < rom.u8(o) && rom.esPtr(p); k++) {
    const e = rom.off(p) + 24 * k;
    r.set(rom.u8(e), { g: rom.u16(e + 2), x: rom.s16(e + 4), y: rom.s16(e + 6), dir: movimiento(rom.u8(e + 9))?.dir ?? 1 });
  }
  return r;
}

// Lo que trazó `trazar` -> partes: [{ ops, actores: { id: [g, x, y, dir, seVe] }, inicio, fin, viaje?, da?, poke?,
// pelea?, salvaje? }]. eventos: leerActores() del mapa; quien: el id del npc al que le hablas (se voltea a verte).
export function armarPartes(ops, { eventos, inicio, quien = 0, pon = {}, camara = null, quieto = false, legendario = null, nombre = (x) => x, warp = () => null, avisar = () => {} }) {
  const plantilla = new Map(), gente = new Map();
  for (const [id, a] of eventos) {
    const p = pon[id];
    plantilla.set(id, { ...a, ...(p ? { x: p[0], y: p[1], dir: p[2] ?? a.dir } : {}) });
  }
  // quién sale y si ya se veía: quien aparece por primera vez con «+» no estaba
  for (const [op, q] of ops) {
    if (!['m', '+', '-', 'xy', 'ver', 'tapar', 'dir'].includes(op) || q === JUGADOR || q === CAMARA || gente.has(q)) continue;
    const p = plantilla.get(q);
    if (!p) { if (q) avisar(`no hay un personaje ${q}`); continue; }
    gente.set(q, { ...p, seVe: op !== '+' && op !== 'ver' });
  }
  if (quien && plantilla.has(quien) && !gente.has(quien)) gente.set(quien, { ...plantilla.get(quien), seVe: true });
  const yo = { x: inicio[0], y: inicio[1], dir: inicio[2] ?? 2 };
  const foto = () => Object.fromEntries([...gente].map(([id, a]) => [id, [a.g, a.x, a.y, a.dir, a.seVe ? 1 : 0]]));
  const partes = [];
  let p = null, args = [], callada = false; // callada: su respuesta tampoco va
  const abrir = () => { p = { ops: [], actores: foto(), inicio: [yo.x, yo.y, yo.dir] }; };
  const cerrar = () => {
    p.fin = [yo.x, yo.y, yo.dir];
    const salen = new Set(p.ops.filter((o) => typeof o[1] === 'number').map((o) => o[1]));
    for (const [id, a] of Object.entries(p.actores)) if (!a[4] && !salen.has(Number(id))) delete p.actores[id];
    partes.push(p);
    p = null;
  };
  abrir();
  for (const o of ops) {
    const [op, a, b, c, d, e] = o;
    if (!p) abrir();
    const q = gente.get(a);
    switch (op) {
      case 't': {
        if (GUARDAS.test(a)) break; // a qué bolsillo va: el aviso del objeto ya lo dice
        callada = MOTE.test(a);
        if (callada) break;
        const t = conNombres(a, nombre), u = p.ops.findLast((x) => x[0] !== 'fan');
        if (u?.[0] === 'obj' && RECIBES.test(t) && (t.includes('…') || avisaDe(t, u[1]))) { if (!t.includes('…')) u[3] ??= t; break; }
        p.ops.push(['t', t, ...(b === 'sino' ? [1] : [])]);
        break;
      }
      case 'r': { // la respuesta ya va incluida: solo se pregunta cuando la que sigue es que sí
        if (callada) { callada = false; break; }
        const t = p.ops.at(-1);
        if (t?.[0] === 't') { if (a === 1) t[2] = 1; else t.length = 2; }
        break;
      }
      case 'm':
        if (a === JUGADOR && quieto) break;
        if (a === JUGADOR) desplazar(yo, b);
        else if (q) desplazar(q, b);
        else if (a !== CAMARA) break;
        if (b.length) p.ops.push(['m', a, b]);
        break;
      case 'w': case 'd': case 'se': case 'fan': case 'mus': case 'musfin': case 'musfuera': case 'musdentro': p.ops.push(o.slice(0, op.startsWith('musf') || op === 'musdentro' ? 1 : 2)); break;
      case 'f': p.ops.push(['f', a & 3]); break;
      case '+': {
        const t = plantilla.get(a);
        if (!q || !t) break;
        if (!q.seVe) { Object.assign(q, { x: t.x, y: t.y, dir: t.dir, seVe: true }); p.ops.push(['+', a, t.x, t.y, t.dir]); }
        break;
      }
      case '-': case 'tapar': if (a === JUGADOR || q) { if (q) q.seVe = false; p.ops.push([op, a]); } break;
      case 'ver': if (a === JUGADOR || q) { if (q) q.seVe = true; p.ops.push([op, a]); } break;
      case 'xy': if (a === JUGADOR) Object.assign(yo, { x: b, y: c }); else if (q) Object.assign(q, { x: b, y: c }); else break; p.ops.push(['xy', a, b, c]); break;
      case 'fija': if (plantilla.has(a)) Object.assign(plantilla.get(a), { x: b, y: c }); break;
      case 'mov': if (plantilla.has(a)) plantilla.get(a).dir = movimiento(b)?.dir ?? 1; break;
      case 'dir': if (q) { q.dir = b; p.ops.push(['dir', a, b]); } break;
      case 'mira': if (quien && gente.has(quien)) { gente.get(quien).dir = OPUESTA[yo.dir]; p.ops.push(['dir', quien, OPUESTA[yo.dir]]); } break;
      case 'puerta': p.ops.push(['puerta', a, b, c]); if (c || p.ops.length) p.ops.push(['d', 16]); break;
      case 'grito': p.ops.push(['grito', a]); break;
      case 'clima': if (CLIMA[a]) p.ops.push(['clima', CLIMA[a]]); break;
      case 'obj': { // lo que dice quien te lo da (antes o después) en vez del aviso de siempre
        const u = p.ops.at(-1), cual = nombre('O', a), antes = u?.[0] === 't' && avisaDe(u[1], cual) ? p.ops.pop() : null;
        p.ops.push(['obj', cual, b, ...(antes ? [antes[1]] : [])]);
        (p.da ??= []).push([a, b]);
        break;
      }
      case 'poke': (p.pokes ??= []).push([a, b, ...(c ? [c] : [])]); break;
      case 'dinero': p.dinero = (p.dinero ?? 0) + a; break;
      case 'sp':
        if (a === SP.AGITAR) p.ops.push(['tiembla', b, c, d, e]);
        else if (a === SP.CAMARA || a === SP.SIN_CAMARA) p.ops.push(a === SP.CAMARA ? ['cam', 1, ...(camara ?? [])] : ['cam', 0]);
        else if (a === SP.ORBE || a === SP.SIN_ORBE) p.ops.push(['orbe', a === SP.ORBE ? 1 : 0]);
        else if (a === SP.BLASCO) { p.demo = 'blasco'; cerrar(); } else if (a === SP.LEGENDARIO) p.salvaje = legendario ?? [b, c];
        else if ((SP.PELEAS.includes(a) || a === SP.FANTASMA) && (p.salvaje || legendario)) { p.salvaje ??= legendario; cerrar(); }
        else if (a === SP.CURAR) p.cura = 1; // te curan al equipo (lo hace el servidor)
        break;
      case 'fx':
        if (a === FX.VOLAR) p.ops.push(['pajaro', p.ops.findLast((x) => x[0] === 'm' && x[1] !== JUGADOR)?.[1] ?? 0]);
        else if (a === FX.DESTELLO) p.ops.push(['destello', args[0] ?? yo.x, args[1] ?? yo.y]);
        else avisar(`efecto ${a}`);
        break;
      case 'tile': break; // lo que cambia del suelo: el mapa ya está pintado
      case 'pelea': p.pelea = a; cerrar(); break;
      case 'salvaje': p.salvaje = d ? [a, b, 1] : [a, b]; break;
      case 'peleasalvaje': cerrar(); break;
      case 'viaje': {
        const w = b === 255 || b === 127 ? null : warp(a, b);
        p.viaje = w ? [a, w[0], w[1]] : [a, c, d];
        cerrar();
        return partes;
      }
      default: if (!CALLADAS.has(op)) avisar(`op ${op}`);
    }
    if (op === 'fxarg') args[a] = b;
  }
  if (p) cerrar();
  // una última parte donde no pasa nada no hace falta
  while (partes.length > 1 && !partes.at(-1).ops.length) partes.pop();
  return partes;
}

const corte = (ops, v, sin) => {
  if (typeof v !== 'string') return v ?? sin;
  const [op, a] = v.split(' '), i = ops.findIndex((o) => o[0] === op && (a === undefined || String(o[1]) === a));
  return i < 0 ? sin : i;
};

// Un entrenador de la ROM (gTrainers, como en rivales.mjs): { nombre, foto, equipo: [{ especie, nivel, movs? }] }. Cada
// región tiene su tabla: los de Hoenn desde 0, los de Johto desde 0x1000 y los de Kanto desde 0x2000 (cuyas fotos van
// después de las otras 223)
const ENTRENADORES = [[0x2000, 0x19A1770, 223], [0x1000, 0x199621C, 0], [0, 0x51C240, 0]];
const CLASES = 0x51BE44; // gTrainerClasses: 13 bytes cada una
export function leerEntrenador(rom, k) {
  const [desde, tabla, fotos] = ENTRENADORES.find(([n]) => k >= n), t = tabla + (k - desde) * 32, formato = rom.u8(t + 26) >> 1, n = rom.u8(t + 27), ancho = [8, 16, 8, 16, 28][formato], equipo = [];
  if (!ancho || n < 1 || n > 6) return null;
  for (let i = 0; i < n; i++) {
    const o = rom.off(rom.u32(t)) + i * ancho, q = o + (formato === 4 ? 8 : 2), movs = [];
    if (formato === 1 || formato === 3) for (let z = 0; z < 4; z++) { const m = rom.u16(o + (formato === 3 ? 8 : 6) + z * 2); if (m) movs.push(m); }
    equipo.push({ especie: rom.u16(q + 2), nivel: rom.u16(q), ...(movs.length ? { movs } : {}) });
  }
  return { nombre: leerTexto(rom, t + 15, 11), clase: leerTexto(rom, CLASES + 13 * rom.u8(t + 12), 13), foto: rom.u8(t + 14) + fotos, equipo };
}

// Un viaje en barca cruza varios mapas: se ve zarpar, se funde y apareces al llegar. { pasos, a: [mapa, x, y, dir] }
function navegar(partes, { pasos = 10, a }) {
  const p = partes.at(-1), largo = (o) => o[0] === 'm' && o[2].length > pasos + 8, i = p.ops.findIndex(largo);
  if (i >= 0) {
    const w = p.ops.findIndex((o, k) => k > i && o[0] === 'w'), fin = w < 0 ? p.ops.length : w;
    const alLlegar = p.ops.slice(fin).filter((o) => o[0] === 't'); // "¡Hemos arribado a…!"
    p.ops = [...p.ops.slice(0, fin).map((o) => (largo(o) ? ['m', o[1], o[2].slice(0, pasos)] : o)), ['w', 0], ['f', 1], ['musfin'], ...alLlegar];
  } else p.ops.push(['f', 1]);
  p.viaje = a.slice(0, 3);
  if (a[3]) p.fin = [p.fin[0], p.fin[1], a[3]];
}

// Una escena del archivo -> { mapa, claves: { "x,y" | "d<dir>" [+ "@1" | "@2" según `inicial`] [+ "|1" si eres chica]: guion }, guiones: [partes] }
//   cambia  [["¡Obtuvo …!", "¡Obtuvo la POKé FLAUTA!"], ["texto", null], ["~con???", "con tu POKéMON"]]: un texto que arma el código de la ROM
//           (null: se quita; con ~: solo ese pedazo)
//   donde   "0.41": pasa en otro mapa (los del fondo del mar, en la superficie), con su sitio en pon
//   nace    true: el HUEVO que te dan se abre ahí mismo (aquí no se incuban). Si puede salir uno de varios, lo elige el servidor: {NACE}
//   tiene   [520]: con esos objetos en la mochila ('pk': con el POKéMON que piden). Lo que te dicen sin ellos queda en `sin`
//   sin     ["…"]: eso mismo, escrito a mano
//   vence   true: tras cada pelea dice lo que dice al perder (las de los pasos ya lo traen en su texto)
export function compilar(rom, grupos, esc, { datosMapa, sprite, pokemon = () => 0, nombre, avisar }) {
  const [g, n] = esc.mapa.split('.').map(Number), m = leerMapa(rom, grupos, g, n), eventos = leerActores(rom, m);
  for (const [id, v] of Object.entries(esc.g ?? {})) if (eventos.has(Number(id))) eventos.get(Number(id)).g = v;
  const quien = /^npc:(\d+)$/.exec(esc.guion)?.[1];
  const mapa = datosMapa(esc.donde ?? esc.mapa);
  const fijas = new Map(Object.entries(esc.vars ?? {}).map(([k, v]) => [parseInt(k, 16), v]));
  if (esc.legendario) for (const s of HAY_LEGENDARIO) fijas.set(0x20000 + s, 1);
  const pide = /^mapa:2:([0-9a-f]+)=(\d+)$/.exec(esc.guion) ?? /^([0-9a-f]+)=(\d+)$/.exec(esc.si ?? '');
  if (pide) fijas.set(parseInt(pide[1], 16), Number(pide[2]));
  // al entrar al mapa, su guion de tipo 3 coloca a los personajes según por dónde va la historia
  const pon = { ...esc.pon }, alEntrar = buscarGuion(rom, grupos, esc.mapa, 'mapa:3');
  if (alEntrar) {
    for (const [op, a, b, c] of trazar(rom, alEntrar, { vars: new Map(fijas), banderas: new Set(esc.banderas ?? []) }).ops) {
      const t = eventos.get(a);
      if (!t || pon[a]) continue;
      if (op === 'fija') Object.assign(t, { x: b, y: c });
      else if (op === 'mov') t.dir = movimiento(b)?.dir ?? 1;
    }
  }
  const inicios = [];
  if (quien && !esc.en) {
    const [x, y] = esc.pon?.[quien] ?? [eventos.get(Number(quien))?.x, eventos.get(Number(quien))?.y];
    for (let d = 1; d <= 4; d++) {
      let px = x - D4[d][0], py = y - D4[d][1];
      // detrás de un mostrador se habla a dos casillas
      if (mapa && !puedePisar(mapa, px, py, 0) && celda(mapa, px, py) !== null) { px -= D4[d][0]; py -= D4[d][1]; }
      inicios.push({ clave: `d${d}`, inicio: [px, py, d], guion: esc.guion });
    }
  } else {
    for (const [x, y, d] of esc.en ?? []) {
      inicios.push({ clave: `${x},${y}`, inicio: [x, y, d ?? 2], guion: esc.guion === 'cas' ? `cas:${x},${y}${esc.si ? `:${esc.si}` : ''}` : esc.guion });
    }
  }
  if (!inicios.length) { avisar('no dice dónde estás (en)'); return null; }
  // solo los lados por donde de verdad se le puede hablar (ni una pared ni donde está otro de la escena)
  if (quien && !esc.en) {
    const otros = Object.keys(pon).map((id) => esc.pon?.[id]).filter(Boolean);
    const sirve = ({ inicio: [x, y] }) => mapa && puedePisar(mapa, x, y, 0) && !otros.some(([a, b]) => a === x && b === y);
    if (inicios.some(sirve)) inicios.splice(0, inicios.length, ...inicios.filter(sirve));
  }
  const claves = {}, guiones = [], vistos = new Map(), tiene = esc.tiene ? new Set(esc.tiene) : null;
  let sin = esc.sin;
  for (const s of inicios) {
    const ptr = buscarGuion(rom, grupos, esc.mapa, s.guion);
    if (!ptr) { avisar(`no encontré el guion ${s.guion}`); continue; }
    for (const [inicial, genero] of (esc.inicial ? [0, 1, 2] : [0]).flatMap((k) => [[k, 0], [k, 1]])) {
      const de = () => ({
        vars: new Map([...fijas, ...(esc.inicial ? [[parseInt(esc.inicial, 16), inicial]] : [])]), banderas: new Set(esc.banderas ?? []), respuestas: esc.respuestas ?? [], genero: esc.genero ?? genero, jugador: { x: s.inicio[0], y: s.inicio[1], dir: s.inicio[2] },
      });
      const r = trazar(rom, ptr, { ...de(), tiene });
      if (tiene && !sin) sin = trazar(rom, ptr, { ...de(), tiene: new Set() }).ops.filter((o) => o[0] === 't' && !GUARDAS.test(o[1])).map((o) => conNombres(o[1], nombre));
      const partes = armarPartes(r.ops.slice(corte(r.ops, esc.desde, 0), corte(r.ops, esc.hasta, r.ops.length)), {
        eventos, inicio: s.inicio, quien: Number(quien) || 0, pon, camara: esc.camara, quieto: esc.quieto, legendario: esc.legendario, nombre, avisar,
        warp: (id, k) => { const w = datosMapa(id)?.warps?.[k]; return w ? [w.x, w.y] : null; },
      });
      if (esc.barco) navegar(partes, esc.barco);
      if (Array.isArray(esc.mas)) partes.at(-1).ops.push(...esc.mas);
      if (Array.isArray(esc.pre)) partes[0].ops.unshift(...esc.pre);
      if (Array.isArray(esc.va)) partes.at(-1).viaje = esc.va;
      const huevo = esc.nace && r.ops.find((o) => o[0] === 'huevo');
      if (huevo) {
        const cual = Array.isArray(huevo[1]) ? '{NACE}' : nombre('E', huevo[1]);
        (partes.at(-1).pokes ??= []).push([huevo[1], 5]);
        partes.at(-1).ops.push(['t', '¿Eh? ¡El HUEVO se está abriendo!'], ['grito', Array.isArray(huevo[1]) ? 0 : huevo[1]], ['t', `¡Del HUEVO salió ${cual}!`]);
      }
      if (esc.no) for (const p of partes) for (const o of p.ops) if (o[0] === 't' && o[2]) o[2] = 2;
      if (esc.vence) for (const [i, p] of partes.entries()) {
        const o = p.pelea && r.ops.find((q) => q[0] === 'pelea' && q[1] === p.pelea), t = o && rom.esPtr(o[3]) ? leerMensaje(rom, o[3], []) : '';
        if (t) { if (partes[i + 1]) partes[i + 1].ops.unshift(['t', t]); else partes.push({ ops: [['t', t]], actores: structuredClone(p.actores), inicio: p.fin, fin: p.fin }); }
      }
      for (const [de, a] of esc.cambia ?? []) for (const p of partes) {
        const pedazo = de[0] === '~' ? de.slice(1) : null, es = (t) => (pedazo ? t.includes(pedazo) : t === de);
        p.ops = p.ops.map((o) => (o[0] === 't' && es(o[1]) ? (a === null ? null : ['t', pedazo ? o[1].replace(pedazo, a) : a, ...o.slice(2)]) : o)).filter(Boolean);
      }
      for (const p of partes) for (const [id, a] of Object.entries(p.actores)) {
        if (esc.pk?.[id]) { a.splice(0, a.length, 0, a[1], a[2], a[3], a[4], esc.pk[id]); continue; } // uno que sale en la escena
        const pk = a[0] > 256 && a[0] < 10000, sp = pk ? pokemon(a[0]) : 0; // un POKéMON
        if (sp) { a.splice(0, a.length, 0, a[1], a[2], a[3], a[4], sp); continue; }
        const k = RIVAL.has(a[0]) ? -1 : pk ? null : sprite(a[0]);
        if (k !== null) { a[0] = k; continue; }
        if (!pk) avisar(`el personaje ${id} (g${a[0]}) no tiene sprite`);
        delete p.actores[id];
        p.ops = p.ops.filter((o) => o[1] !== Number(id) || !['m', '+', '-', 'xy', 'ver', 'tapar', 'dir'].includes(o[0]));
      }
      const texto = JSON.stringify(partes);
      if (!vistos.has(texto)) { vistos.set(texto, guiones.length); guiones.push(partes); }
      const k = vistos.get(texto), c = s.clave, q = inicial ? `${c}@${inicial}` : c; // solo se anota la que cambia (ver Cinematicas.variante)
      const yaVale = genero ? claves[q] ?? claves[`${c}|1`] ?? claves[c] : claves[c];
      if (yaVale !== k) claves[genero ? `${q}|1` : q] = k;
    }
  }
  return guiones.length ? { mapa: esc.donde ?? esc.mapa, tipo: quien ? 'npc' : esc.guion.split(':')[0], ...(quien ? { npc: Number(quien) } : {}), ...(esc.camara ? { aqui: true } : {}), ...(sin?.length ? { sin } : {}), claves, guiones } : null;
}

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(AQUI, '..');

async function main() {
  const args = process.argv.slice(2);
  if (!args[0]) { console.error('Uso: node herramientas/cinematicas.mjs <tu ROM .gba> [--datos carpeta] [--ver mapa guion]'); process.exit(1); }
  const rom = new Rom(fs.readFileSync(args[0])), grupos = buscarGrupos(rom);
  const v = args.indexOf('--ver');
  if (v >= 0) {
    const [mapa, donde, ...resto] = args.slice(v + 1), vars = new Map(), banderas = new Set(), respuestas = [];
    for (const r of resto) {
      const [a, b] = r.split('=');
      if (a === 'r') respuestas.push(Number(b)); else if (a === 'b') banderas.add(Number(b)); else vars.set(parseInt(a, 16), Number(b));
    }
    const r = trazar(rom, buscarGuion(rom, grupos, mapa, donde), { vars, banderas, respuestas });
    for (const o of r.ops) console.log(JSON.stringify(o));
    if (r.avisos.length) console.log('avisos', r.avisos);
    return;
  }
  const k = args.indexOf('--datos'), DATOS = k >= 0 ? path.resolve(args[k + 1]) : path.join(APP, 'datos');
  const { cargarDatos } = await import('../servidor/combate/datos.mjs');
  const datos = cargarDatos(path.join(DATOS, 'combate'));
  const indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8'));
  const porG = new Map((indice.npcs ?? []).map((s, i) => [s.g, i]).reverse());
  const pokemon = especiesPorGrafico(JSON.parse(fs.readFileSync(path.join(DATOS, 'combate', 'especies.json'), 'utf8')));
  const canciones = new Set(indice.audio?.canciones ?? []);
  const mapas = new Map();
  const datosMapa = (id) => {
    if (!mapas.has(id)) {
      let m = null;
      try { m = prepararMapa(JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8'))); } catch { /* no está extraído */ }
      mapas.set(id, m);
    }
    return mapas.get(id);
  };
  const salida = { version: 1, sonidos: [], escenas: {}, peleas: {} }, faltan = new Set(), sinSprite = new Set(), sonidos = new Set();
  for (const f of fs.readdirSync(path.join(APP, 'historia')).filter((x) => x.endsWith('-cinematicas.json')).sort()) {
    const archivo = JSON.parse(fs.readFileSync(path.join(APP, 'historia', f), 'utf8'));
    for (const [id, esc] of Object.entries(archivo.escenas)) {
      const avisos = new Set();
      const c = compilar(rom, grupos, esc, {
        datosMapa, sprite: (g) => { if (porG.has(g)) return porG.get(g); sinSprite.add(g); return null; },
        pokemon: (g) => pokemon.get(g) ?? 0, nombre: nombrar(datos), avisar: (t) => avisos.add(t),
      });
      if (c) salida.escenas[id] = c;
      for (const partes of c?.guiones ?? []) for (const p of partes) if (p.pelea) salida.peleas[p.pelea] ??= leerEntrenador(rom, p.pelea);
      for (const partes of c?.guiones ?? []) for (const p of partes) for (const [op, n] of p.ops) if (['se', 'fan', 'mus'].includes(op)) { sonidos.add(n); if (!canciones.has(n)) faltan.add(n); }
      if (avisos.size) console.log(`  ${id}: ${[...avisos].join('; ')}`);
    }
  }
  salida.sonidos = [...sonidos].sort((a, b) => a - b);
  const ruta = path.join(DATOS, 'cinematicas.json');
  fs.writeFileSync(`${ruta}.tmp`, JSON.stringify(salida));
  fs.renameSync(`${ruta}.tmp`, ruta);
  console.log(`Cinemáticas: ${Object.keys(salida.escenas).length} (${Math.round(fs.statSync(ruta).size / 1024)} KB)`);
  if (faltan.size) console.log(`Sonidos que no están extraídos (extraer.mjs --solo-audio los saca): ${[...faltan].sort((a, b) => a - b).join(', ')}`);
  if (sinSprite.size) console.log(`Gráficos sin sprite (van en "graficos" y los saca spritesHistoria.mjs): ${[...sinSprite].sort((a, b) => a - b).join(', ')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
