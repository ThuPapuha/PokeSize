// Gritos de los Pokémon (cries) de la ROM. La tabla de gritos (gCryTable, 0x938461c en Quetzal alpha 9) son
// instrumentos de 12 bytes (ToneData) uno por especie (especie 1 = entrada 0), seguida de la misma tabla "al revés"
// (tipo 0x30, gCryTable_Reverse). Ojo: en Quetzal las 251 primeras (Kanto y Johto) son instrumentos sin comprimir
// (tipo 0x00) que apuntan a una muestra vacía: la ROM no trae esos gritos (salen de internet, ver gritosRed.mjs).
// Cada muestra lleva la cabecera WaveData de 16 bytes; el tipo de la cabecera dice cómo está guardada:
//   0 = PCM de 8 bits; 1 = DPCM de pokeemerald (bloques de 33 bytes = 64 muestras);
//   4 = la compresión propia de Quetzal (la leímos de su decodificador en Thumb): DPCM por bloques de 64 muestras
//       en "superbloques" de 16, y cada bloque elige cómo guarda sus saltos (ver bloque()).
// Se sacan a PCM de 8 bits con signo; el navegador los reproduce como el juego.
import { leerMuestra } from './musica.mjs';

const B = 0x08000000;
// Los saltos del DPCM (gDeltaEncodingTable)
const SALTOS = [0, 1, 4, 9, 16, 25, 36, 49, -64, -49, -36, -25, -16, -9, -4, -1];
const COMB7 = 11440; // C(16, 7): combinaciones de 7 saltos distintos de los 16

const binomial = (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };

// Las 7 claves de salto de la combinación número v (orden lexicográfico), empaquetadas de 4 en 4 bits
function combinacion(v) {
  let paleta = 0, quedan = 7, k = 0;
  for (let i = 0; i < 16 && quedan; i++) {
    const c = binomial(15 - i, quedan - 1);
    if (v < c) { paleta |= i << (4 * k++); quedan--; } else v -= c;
  }
  return quedan ? 0 : paleta >>> 0;
}

// Lector de bits (de los bits bajos a los altos de cada byte)
class Bits {
  constructor(b, o) { this.b = b; this.o = o; this.buf = 0; this.n = 0; }
  leer(k) {
    while (this.n < k) { this.buf |= this.b[this.o++] << this.n; this.n += 8; }
    const v = this.buf & ((1 << k) - 1);
    this.buf >>>= k; this.n -= k;
    return v;
  }
}

// Tamaño en bytes de un bloque de tipo t que empieza en o
function largoBloque(b, o, t) {
  switch (t) {
    case 0: return 33;
    case 1: return (b[o + 1] & 15) === b[o + 1] >> 4 ? 2 : 10;
    case 2: return 19;
    case 3: return 27;
    case 4: return 28 + Math.min(4, Math.floor((b[o + 1] | (b[o + 2] << 8)) / COMB7));
    case 5: return 29;
    case 6: return 31;
    default: return 0;
  }
}

// Decodifica un bloque (64 muestras) de tipo t en out[d..d+64)
function bloque(b, o, t, out, d) {
  const sal = (acc, idx) => ((acc + SALTOS[idx & 15]) << 24) >> 24;
  if (t === 0) { // DPCM normal: muestra inicial y 63 saltos de 4 bits (alto primero, menos el primero)
    let acc = (b[o] << 24) >> 24;
    out[d] = acc;
    acc = sal(acc, b[o + 1]); out[d + 1] = acc;
    for (let k = 2, i = o + 2; k < 64; k += 2, i++) { acc = sal(acc, b[i] >> 4); out[d + k] = acc; acc = sal(acc, b[i]); out[d + k + 1] = acc; }
    return;
  }
  let acc = (b[o] << 24) >> 24;
  if (t >= 1 && t <= 3) {
    out[d] = acc;
    let bits, cuantos, paleta, pos;
    if (t === 1) {
      const v = b[o + 1];
      if ((v & 15) === v >> 4) { for (let k = 1; k < 64; k++) { acc = sal(acc, v); out[d + k] = acc; } return; }
      bits = 1; cuantos = 2; paleta = v; pos = o + 2;
    } else if (t === 2) {
      bits = 2; cuantos = 4; paleta = b[o + 1] | (b[o + 2] << 8); pos = o + 3;
    } else {
      const m = b[o + 1] | (b[o + 2] << 8);
      bits = 3; cuantos = 0; paleta = 0; pos = o + 3;
      for (let i = 0; i < 16; i++) if (m & (1 << i)) paleta |= i << (4 * cuantos++);
    }
    const r = new Bits(b, pos);
    for (let k = 1; k < 64; k++) {
      let c = r.leer(bits);
      if (c >= cuantos) c = 0;
      acc = sal(acc, paleta >>> (4 * c)); out[d + k] = acc;
    }
    return;
  }
  if (t === 4) { // 7 saltos elegidos (combinación) en 3 bits; el código 7 saca el salto de 4 bits de la cola
    out[d] = acc;
    const paleta = combinacion((b[o + 1] | (b[o + 2] << 8)) % COMB7);
    if (!paleta) { out.fill(0, d, d + 64); return; }
    const r = new Bits(b, o + 3);
    let e = 0;
    for (let k = 1; k < 64; k++) {
      const c = r.leer(3);
      const idx = c === 7 ? b[o + 27 + (e >> 1)] >> ((e++ & 1) * 4) : paleta >>> (4 * c);
      acc = sal(acc, idx); out[d + k] = acc;
    }
    return;
  }
  if (t === 5 || t === 6) { // cada 16 (u 8) muestras una muestra completa; las demás con 8 saltos en 3 bits
    const paso = t === 5 ? 4 : 3, mascara = (1 << paso) - 1, m = b[o] | (b[o + 1] << 8), crudas = o + 2;
    let paleta = 0, cuantos = 0;
    for (let i = 0; i < 16; i++) if (m & (1 << i)) paleta |= i << (4 * cuantos++);
    if (cuantos !== 8) { out.fill(0, d, d + 64); return; }
    const r = new Bits(b, crudas + (64 >> paso));
    acc = 0;
    for (let k = 0; k < 64; k++) {
      if (!(k & mascara)) acc = (b[crudas + (k >> paso)] << 24) >> 24;
      else acc = sal(acc, paleta >>> (4 * r.leer(3)));
      out[d + k] = acc;
    }
    return;
  }
  out.fill(0, d, d + 64);
}

// Muestra de tipo 4 (la de Quetzal) a PCM de 8 bits con signo
export function descomprimirQuetzal(b, o, tam) {
  const bloques = Math.ceil(tam / 64), superbloques = (bloques + 15) >> 4;
  const out = new Int8Array(bloques * 64);
  const inicio = o + superbloques * 8;
  for (let s = 0; s < superbloques; s++) {
    let p = inicio + (b[o + superbloques * 6 + 2 * s] | (b[o + superbloques * 6 + 2 * s + 1] << 8));
    for (let k = 0; k < 16 && s * 16 + k < bloques; k++) {
      const bit = 3 * k, q = o + 6 * s + (bit >> 3);
      const t = ((b[q] | (b[q + 1] << 8)) >> (bit & 7)) & 7;
      bloque(b, p, t, out, (s * 16 + k) * 64);
      p += largoBloque(b, p, t);
    }
  }
  return Buffer.from(out.buffer, 0, tam);
}

// La tabla: la parte "al revés" es la corrida más larga de instrumentos de grito 0x30/0x10 (tecla 60, envolvente
// FF 00 FF 00); la normal son las mismas n entradas justo antes (0x20, o 0x00 sin comprimir), con los mismos punteros.
// (Antes se buscaba la corrida de 0x20 y se perdían las 251 primeras, que son 0x00: todo quedaba corrido 251 lugares.)
export function buscarTablaGritos(rom) {
  const b = rom.b;
  const es = (o, tipos) => tipos.includes(b[o]) && b[o + 1] === 60 && b[o + 2] === 0 && b[o + 3] === 0
    && rom.esPtr(rom.u32(o + 4)) && b[o + 8] === 0xFF && b[o + 9] === 0 && b[o + 10] === 0xFF;
  let mejor = null;
  for (let o = 0; o + 12 <= rom.n; o += 4) {
    if (!es(o, [0x30, 0x10])) continue;
    let n = 0;
    while (es(o + n * 12, [0x30, 0x10])) n++;
    if (!mejor || n > mejor.n) mejor = { reversa: o, n };
    o += n * 12 - 4;
  }
  if (!mejor || mejor.n < 400) throw new Error('no encontré la tabla de gritos');
  const { reversa, n } = mejor, o = reversa - n * 12;
  let iguales = 0;
  for (let i = 0; i < n; i++) {
    if (!es(o + i * 12, [0x20, 0x00])) throw new Error(`la tabla de gritos no cuadra (entrada ${i})`);
    if (rom.u32(o + i * 12 + 4) === rom.u32(reversa + i * 12 + 4)) iguales++;
  }
  if (iguales < n * 0.95) throw new Error('la tabla de gritos no es igual a su parte al revés');
  return { o, n };
}

// Un grito a PCM: { pcm (Buffer de int8), hz }
export function leerGrito(rom, o) {
  const tipo = rom.u16(o);
  if (tipo === 4) {
    const tam = rom.u32(o + 12);
    if (tam <= 0 || tam > 0x100000) return null;
    return { pcm: descomprimirQuetzal(rom.b, o + 16, tam), hz: rom.u32(o + 4) / 1024 };
  }
  const m = leerMuestra(rom, o);
  return m && { pcm: m.pcm, hz: m.hz };
}

// Todos los gritos. Cada especie usa su propia muestra (las megas y otras formas con grito propio, también) y, si no
// tiene, la de su especie base. Una muestra es "suya" si la primera especie de la tabla que la usa es del mismo
// número nacional: Quetzal rellena con el grito de Treecko (y otros) los huecos de muchas formas y especies nuevas, y
// eso no es su grito. Las muestras vacías (las de Kanto y Johto) tampoco cuentan.
// Devuelve { gritos: Map(especie -> { pcm, hz }), de: [especie -> especie cuyo grito usa, o 0],
//            faltan: Map(número nacional -> su especie base) para los que la ROM no trae grito }
export function extraerGritos(rom, especies) {
  const t = buscarTablaGritos(rom);
  const base = new Map();
  especies.forEach((e, sp) => { if (sp && e && !base.has(e.num)) base.set(e.num, sp); });
  const dir = (sp) => (sp >= 1 && sp <= t.n ? rom.u32(t.o + (sp - 1) * 12 + 4) - B : null);
  const duenio = new Map();
  for (let sp = 1; sp < especies.length; sp++) { const d = dir(sp); if (especies[sp] && d !== null && !duenio.has(d)) duenio.set(d, sp); }
  const leidos = new Map(), gritos = new Map(), de = especies.map(() => 0), faltan = new Map();
  const propio = (sp) => {
    const d = dir(sp);
    if (d === null || especies[duenio.get(d)]?.num !== especies[sp].num) return 0;
    if (!leidos.has(d)) {
      let g = null;
      try { g = leerGrito(rom, d); } catch { g = null; }
      const k = duenio.get(d);
      leidos.set(d, g?.pcm.length >= 64 ? k : 0);
      if (g?.pcm.length >= 64) gritos.set(k, g);
    }
    return leidos.get(d);
  };
  for (let sp = 1; sp < especies.length; sp++) {
    if (!especies[sp]) continue;
    const b = base.get(especies[sp].num);
    de[sp] = propio(sp) || propio(b);
    if (!de[sp]) faltan.set(especies[sp].num, b);
  }
  return { tabla: t.o + B, gritos, de, faltan };
}
