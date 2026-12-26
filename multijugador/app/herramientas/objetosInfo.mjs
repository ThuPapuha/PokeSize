// La tabla de objetos de la ROM (la de Quetzal: 28 bytes por objeto, los nombres van en otra tabla):
//   +0 u16 número del objeto, +4 u32 precio, +8 efecto al llevarlo, +9 su fuerza, +12 puntero a la descripción,
//   +16 importancia (1 = objeto clave), +18 bolsillo, +24 uso en combate (1 PS, 2 estado, 3 los dos, 8 Poké Ball,
//   9 revivir, 10 PP...).
// Sale datos/combate/objetos-info.json: por número de objeto { p: precio, b: bolsillo, u: uso en combate,
// d: descripción } (o null si la ROM no lo trae). Solo números y el texto del juego: va a datos/ (no se sube).
import { TEXTO } from './rom.mjs';

const TABLA = 0x11eccb0; // el objeto 0 (el de la Poción, el 28, empieza en 0x11ecfc0)
const PASO = 28;

// La descripción con sus saltos de línea como espacios (los cuadros del juego son más angostos)
function descripcion(rom, ptr) {
  if (!rom.esPtr(ptr)) return '';
  let o = rom.off(ptr), s = '';
  for (let i = 0; i < 160; i++, o++) {
    const c = rom.u8(o);
    if (c === 0xFF) break;
    if (c === 0xFE || c === 0xFA || c === 0xFB) { s += ' '; continue; }
    if (c === 0xFC) { o++; continue; } // código de control con un argumento (colores...)
    if (c === 0xFD) continue;
    s += TEXTO[c] ?? '';
  }
  return s.replace(/\s+/g, ' ').trim();
}

// Las MT y MO: la ROM guarda en una lista de u16 el movimiento de cada una (MT01..MT50 y luego MO01..MO08), como
// Esmeralda. No tiene dirección fija aquí: se busca por cómo empieza (Puño Certero, Garra Dragón, Hidropulso,
// Paz Mental, Rugido) y se acepta si todo lo que sigue son movimientos de verdad.
// Devuelve Map número de objeto -> movimiento (vacío si no la encuentra).
const PRIMERAS_MT = ['Focus Punch', 'Dragon Claw', 'Water Pulse', 'Calm Mind', 'Roar'];
export function movimientosDeMT(rom, objetos, movimientos) {
  const r = new Map();
  const ids = PRIMERAS_MT.map((en) => movimientos.findIndex((m) => m?.en === en));
  const numero = (o, letra) => { const m = new RegExp(`^${letra}(\\d\\d)$`).exec(o?.en ?? ''); return m ? Number(m[1]) : 0; };
  const mt = [], mo = [];
  objetos.forEach((o, id) => { const a = numero(o, 'TM'), b = numero(o, 'HM'); if (a) mt[a - 1] = id; else if (b) mo[b - 1] = id; });
  if (ids.some((i) => i < 1) || !mt.length) return r;
  const total = mt.length + mo.length;
  for (let p = 0; p + total * 2 <= rom.b.length; p += 2) {
    if (rom.u16(p) !== ids[0] || ids.some((id, k) => rom.u16(p + k * 2) !== id)) continue;
    const lista = Array.from({ length: total }, (_, k) => rom.u16(p + k * 2));
    if (lista.some((m) => m < 1 || !movimientos[m]?.en)) continue;
    lista.forEach((m, k) => { const obj = k < mt.length ? mt[k] : mo[k - mt.length]; if (obj) r.set(obj, m); });
    break;
  }
  return r;
}

// objetos: los de datos/combate/objetos.json ({ n, en }). null si la tabla no cuadra.
// Con `movimientos` (movimientos.json), las MT y MO llevan además m: el movimiento que enseñan.
export function extraerInfoObjetos(rom, objetos, movimientos = null) {
  const r = [];
  let cuadran = 0;
  for (let i = 0; i < objetos.length; i++) {
    const e = TABLA + i * PASO;
    if (e + PASO > rom.b.length || rom.u16(e) !== i) { r.push(null); continue; }
    cuadran++;
    const p = rom.u32(e + 4);
    r.push({ p: p <= 999999 ? p : 0, b: rom.u8(e + 18) !== 100 && rom.u8(e + 16) ? 11 : rom.u8(e + 18), u: rom.u8(e + 24), d: descripcion(rom, rom.u32(e + 12)) });
  }
  const pocion = objetos.findIndex((o) => o?.en === 'Potion'), ball = objetos.findIndex((o) => o?.en === 'Poké Ball');
  if (cuadran < objetos.length * 0.8 || r[pocion]?.p !== 200 || r[pocion]?.b !== 2 || r[ball]?.b !== 3) return null;
  if (movimientos) for (const [obj, m] of movimientosDeMT(rom, objetos, movimientos)) if (r[obj]) r[obj].m = m;
  return r;
}
