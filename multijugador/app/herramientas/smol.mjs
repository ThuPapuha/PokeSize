// Descompresor "smol" de pokeemerald-expansion (lo usa Quetzal para los sprites de Pokémon).
// Formato: cabecera de 8 bytes, frecuencias empaquetadas, un flujo de bits tANS con dos alfabetos
// de 16 símbolos (instrucciones "lo" y símbolos de 4 bits) e instrucciones tipo LZ sobre valores u16.
//
// Cabecera (palabra 0): modo:4, tamañoImagen:14 (en palabras de 4 bytes), tamañoSímbolos:14
//          (palabra 1): estadoInicial:6, tamañoFlujo:13 (en palabras), tamañoLo:13 (en bytes)
import { lz77 } from './rom.mjs';

const MODO = { LZ77: 0, SOLO_BASE: 1, SIMBOLOS: 2, SIMBOLOS_DELTA: 3, LO: 4, AMBOS: 5, AMBOS_DELTA: 6 };
const TAM_TABLA = 64;

// Plantilla de la tabla de decodificación: para el estado x (frecuencia f <= x < 2f):
// k bits a leer, y = (x << k) - 64 y máscara (1 << k) - 1.
const PLANTILLA = new Uint32Array(128);
for (let x = 1; x < 128; x++) {
  const k = 6 - Math.floor(Math.log2(x));
  PLANTILLA[x] = (k & 7) | ((((x << k) - TAM_TABLA) & 0xFF) << 8) | (((1 << k) - 1) << 16);
}

function frecuencias(rom, o) {
  const f = new Array(16).fill(0);
  for (let i = 0; i < 3; i++) {
    const w = rom.u32(o + i * 4);
    for (let j = 0; j < 5; j++) f[i * 5 + j] = (w >>> (6 * j)) & 0x3F;
    f[15] += ((w & 0xC0000000) >>> 0) >>> (30 - 2 * i);
  }
  return f;
}

function tabla(frec) {
  const t = new Uint32Array(TAM_TABLA);
  let n = 0;
  for (let s = 0; s < 16; s++) {
    for (let j = 0; j < frec[s]; j++) {
      if (n >= TAM_TABLA) throw new Error('smol: frecuencias inválidas');
      t[n++] = PLANTILLA[frec[s] + j] | (s << 3);
    }
  }
  if (n !== TAM_TABLA) throw new Error('smol: las frecuencias no suman 64');
  return t;
}

// Lector del flujo de bits compartido por los dos alfabetos (el estado tANS también se comparte)
class Flujo {
  constructor(rom, o, estado) {
    this.rom = rom; this.pos = o; this.estado = estado;
    this.bits = rom.u32(this.pos); this.pos += 4;
    this.indice = 0;
  }

  simbolo(t) {
    const v = t[this.estado];
    const s = (v & 0xFF) >> 3, k = v & 7, y = (v >>> 8) & 0xFF, mascara = v >>> 16;
    this.estado = y + ((this.bits >>> this.indice) & mascara);
    this.indice += k;
    if (this.indice >= 32) {
      this.bits = this.rom.u32(this.pos); this.pos += 4;
      this.indice -= 32;
      if (this.indice !== 0) this.estado += (this.bits & ((1 << this.indice) - 1)) << (k - this.indice);
    }
    return s;
  }
}

// Ejecuta las instrucciones: literales sueltos, rellenos y copias hacia atrás (en valores u16)
function instrucciones(lo, sim, total) {
  const out = new Uint16Array(total);
  let i = 0, j = 0, s = 0;
  while (i < lo.length && j < total) {
    let largo, dist;
    if (lo[i] & 0x80) {
      largo = (lo[i] & 0x7F) | (lo[i + 1] << 7);
      dist = lo[i + 2] & 0x7F;
      if (lo[i + 2] & 0x80) { dist |= lo[i + 3] << 7; i += 4; } else i += 3;
    } else {
      largo = lo[i] & 0x7F;
      dist = lo[i + 1] & 0x7F;
      if (lo[i + 1] & 0x80) { dist |= lo[i + 2] << 7; i += 3; } else i += 2;
    }
    if (largo !== 0) {
      out[j++] = sim[s++];
      for (let k = 0; k < largo && j < total; k++, j++) out[j] = out[j - dist];
    } else {
      for (let k = 0; k < dist && j < total; k++) out[j++] = sim[s++];
    }
  }
  return out;
}

export function esSmol(rom, o) {
  const m = rom.u8(o) & 15;
  return m >= MODO.SOLO_BASE && m <= MODO.AMBOS_DELTA;
}

export function smol(rom, o) {
  const w0 = rom.u32(o), w1 = rom.u32(o + 4);
  const modo = w0 & 15;
  const total = ((w0 >>> 4) & 0x3FFF) * 2; // valores u16
  const nSim = w0 >>> 18;
  const estado = w1 & 63, tamFlujo = (w1 >>> 6) & 0x1FFF, nLo = w1 >>> 19;
  if (modo < MODO.SOLO_BASE || modo > MODO.AMBOS_DELTA) throw new Error(`smol: modo ${modo} no soportado`);
  if (!nLo || !nSim) return new Uint8Array(total * 2);
  const d = o + 8;
  const conLo = modo >= MODO.LO;
  const conSim = modo === MODO.SIMBOLOS || modo === MODO.SIMBOLOS_DELTA || modo >= MODO.AMBOS;
  const delta = modo === MODO.SIMBOLOS_DELTA || modo === MODO.AMBOS_DELTA;
  let lo, sim;
  if (modo === MODO.SOLO_BASE) {
    sim = new Uint16Array(nSim);
    for (let k = 0; k < nSim; k++) sim[k] = rom.u16(d + k * 2);
    lo = rom.b.subarray(d + nSim * 2, d + nSim * 2 + nLo);
    return new Uint8Array(instrucciones(lo, sim, total).buffer);
  }
  let pFrecLo = null, pFrecSim = null, pFlujo;
  if (modo === MODO.LO) { pFrecLo = d; pFlujo = d + 12; }
  else if (modo === MODO.SIMBOLOS || modo === MODO.SIMBOLOS_DELTA) { pFrecSim = d; pFlujo = d + 12; }
  else { pFrecLo = d; pFrecSim = d + 12; pFlujo = d + 24; }

  const flujo = new Flujo(rom, pFlujo, estado);
  if (conLo) {
    const t = tabla(frecuencias(rom, pFrecLo));
    lo = new Uint8Array(nLo);
    for (let n = 0; n < nLo * 2; n++) lo[n >> 1] |= flujo.simbolo(t) << ((n & 1) * 4);
  }
  if (conSim) {
    const t = tabla(frecuencias(rom, pFrecSim));
    sim = new Uint16Array(nSim);
    let acum = 0;
    for (let n = 0; n < nSim * 4; n++) {
      let v = flujo.simbolo(t);
      if (delta) { acum = (acum + v) & 15; v = acum; }
      sim[n >> 2] |= v << ((n & 3) * 4);
    }
  }
  let resto = d + (conLo ? 12 : 0) + (conSim ? 12 : 0) + 4 * tamFlujo;
  if (!conSim) {
    sim = new Uint16Array(nSim);
    for (let k = 0; k < nSim; k++) sim[k] = rom.u16(resto + k * 2);
    resto += nSim * 2;
  }
  if (!conLo) lo = rom.b.subarray(resto, resto + nLo);
  return new Uint8Array(instrucciones(lo, sim, total).buffer);
}

// LZ77 del BIOS, smol o datos sin comprimir (se devuelven `crudo` bytes)
export function descomprimir(rom, o, crudo = 0) {
  if (rom.u8(o) === 0x10) return lz77(rom, o);
  if (esSmol(rom, o)) return smol(rom, o);
  return rom.b.slice(o, o + crudo);
}
