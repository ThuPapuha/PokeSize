// Descompresores que usa el juego, leyendo directo de la memoria del GBA (direcciones de 32 bits):
// LZ77 del BIOS (cabecera 0x10) y "smol" de pokeemerald-expansion (sprites de Pokémon en Quetzal).
// `m` es el núcleo (publico/gba/nucleo.js): se usan $r8, $r16 y $r32.

const LZ77 = 0, SOLO_BASE = 1, SIMBOLOS = 2, SIMBOLOS_DELTA = 3, LO = 4, AMBOS = 5, AMBOS_DELTA = 6;
const TAM_TABLA = 64;
const MAX_SALIDA = 0x40000;

// Tamaño de lo que sale al descomprimir (o -1 si no es un formato conocido)
export function tamDescomprimido(m, src) {
  const b0 = m.$r8(src);
  if (b0 === 0x10) return m.$r32(src) >>> 8;
  const modo = b0 & 15;
  if (modo >= SOLO_BASE && modo <= AMBOS_DELTA) return ((m.$r32(src) >>> 4) & 0x3FFF) * 4;
  return -1;
}

export function lz77(m, src) {
  const tam = m.$r32(src) >>> 8;
  if (tam > MAX_SALIDA) throw new Error(`LZ77 demasiado grande en 0x${src.toString(16)}`);
  const out = new Uint8Array(tam);
  let i = src + 4, j = 0;
  while (j < tam) {
    const banderas = m.$r8(i++);
    for (let bit = 7; bit >= 0 && j < tam; bit--) {
      if (banderas & (1 << bit)) {
        const x = m.$r8(i++), y = m.$r8(i++);
        const largo = (x >> 4) + 3, dist = (((x & 0xF) << 8) | y) + 1;
        if (dist > j) throw new Error(`LZ77 inválido en 0x${src.toString(16)}`);
        for (let k = 0; k < largo && j < tam; k++, j++) out[j] = out[j - dist];
      } else out[j++] = m.$r8(i++);
    }
  }
  return out;
}

// ---- smol: tANS con dos alfabetos de 16 símbolos e instrucciones tipo LZ sobre valores u16
const PLANTILLA = new Uint32Array(128);
for (let x = 1; x < 128; x++) {
  const k = 6 - Math.floor(Math.log2(x));
  PLANTILLA[x] = (k & 7) | ((((x << k) - TAM_TABLA) & 0xFF) << 8) | (((1 << k) - 1) << 16);
}

function frecuencias(m, a) {
  const f = new Array(16).fill(0);
  for (let i = 0; i < 3; i++) {
    const w = m.$r32(a + i * 4);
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

function crearFlujo(m, a, estadoInicial) {
  let pos = a, bits = m.$r32(pos), indice = 0, estado = estadoInicial;
  pos += 4;
  return (t) => {
    const v = t[estado];
    const s = (v & 0xFF) >> 3, k = v & 7, y = (v >>> 8) & 0xFF, mascara = v >>> 16;
    estado = y + ((bits >>> indice) & mascara);
    indice += k;
    if (indice >= 32) {
      bits = m.$r32(pos); pos += 4;
      indice -= 32;
      if (indice !== 0) estado += (bits & ((1 << indice) - 1)) << (k - indice);
    }
    return s;
  };
}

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
  return new Uint8Array(out.buffer);
}

const bytes = (m, a, n) => { const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = m.$r8(a + i); return b; };

export function smol(m, src) {
  const w0 = m.$r32(src), w1 = m.$r32(src + 4);
  const modo = w0 & 15;
  const total = ((w0 >>> 4) & 0x3FFF) * 2;
  const nSim = w0 >>> 18;
  const estado = w1 & 63, tamFlujo = (w1 >>> 6) & 0x1FFF, nLo = w1 >>> 19;
  if (modo < SOLO_BASE || modo > AMBOS_DELTA) throw new Error(`smol: modo ${modo} en 0x${src.toString(16)}`);
  if (!nLo || !nSim) return new Uint8Array(total * 2);
  const d = src + 8;
  const conLo = modo >= LO;
  const conSim = modo === SIMBOLOS || modo === SIMBOLOS_DELTA || modo >= AMBOS;
  const delta = modo === SIMBOLOS_DELTA || modo === AMBOS_DELTA;
  let lo, sim;
  if (modo === SOLO_BASE) {
    sim = new Uint16Array(nSim);
    for (let k = 0; k < nSim; k++) sim[k] = m.$r16(d + k * 2);
    return instrucciones(bytes(m, d + nSim * 2, nLo), sim, total);
  }
  let pFrecLo = 0, pFrecSim = 0, pFlujo;
  if (modo === LO) { pFrecLo = d; pFlujo = d + 12; }
  else if (modo === SIMBOLOS || modo === SIMBOLOS_DELTA) { pFrecSim = d; pFlujo = d + 12; }
  else { pFrecLo = d; pFrecSim = d + 12; pFlujo = d + 24; }
  const simbolo = crearFlujo(m, pFlujo, estado);
  if (conLo) {
    const t = tabla(frecuencias(m, pFrecLo));
    lo = new Uint8Array(nLo);
    for (let n = 0; n < nLo * 2; n++) lo[n >> 1] |= simbolo(t) << ((n & 1) * 4);
  }
  if (conSim) {
    const t = tabla(frecuencias(m, pFrecSim));
    sim = new Uint16Array(nSim);
    let acum = 0;
    for (let n = 0; n < nSim * 4; n++) {
      let v = simbolo(t);
      if (delta) { acum = (acum + v) & 15; v = acum; }
      sim[n >> 2] |= v << ((n & 3) * 4);
    }
  }
  let resto = d + (conLo ? 12 : 0) + (conSim ? 12 : 0) + 4 * tamFlujo;
  if (!conSim) {
    sim = new Uint16Array(nSim);
    for (let k = 0; k < nSim; k++) sim[k] = m.$r16(resto + k * 2);
    resto += nSim * 2;
  }
  if (!conLo) lo = bytes(m, resto, nLo);
  return instrucciones(lo, sim, total);
}

// Lo que hace DecompressDataWithHeaderWram/Vram: elige el formato por la cabecera
export function descomprimir(m, src) {
  const b0 = m.$r8(src);
  if (b0 === 0x10) return lz77(m, src);
  const modo = b0 & 15;
  if (modo >= SOLO_BASE && modo <= AMBOS_DELTA) return smol(m, src);
  throw new Error(`formato comprimido desconocido (0x${b0.toString(16)}) en 0x${(src >>> 0).toString(16)}`);
}
