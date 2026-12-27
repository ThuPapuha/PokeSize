// Lectura de datos de una ROM de Pokémon Quetzal (formato pokeemerald / pokeemerald-expansion).
// Solo lee la ROM; nunca la copia ni la modifica.
import zlib from 'node:zlib';

export const BASE = 0x08000000;

export class Rom {
  constructor(bytes) {
    this.b = bytes;
    this.n = bytes.length;
  }
  esPtr(v) { return v >= BASE && v < BASE + this.n; }
  off(p) {
    if (!this.esPtr(p)) throw new Error('puntero fuera de la ROM: 0x' + p.toString(16));
    return p - BASE;
  }
  u8(o) { return this.b[o]; }
  u16(o) { return this.b.readUInt16LE(o); }
  s16(o) { return this.b.readInt16LE(o); }
  u32(o) { return this.b.readUInt32LE(o); }
  ptr(o) { return this.u32(o); }
}

// Descompresión LZ77 de la BIOS del GBA (tipo 0x10).
export function lz77(rom, o) {
  const b = rom.b;
  if (b[o] !== 0x10) throw new Error('no es LZ77 en 0x' + (o + BASE).toString(16));
  const tam = b[o + 1] | (b[o + 2] << 8) | (b[o + 3] << 16);
  if (tam > 0x40000) throw new Error('LZ77 demasiado grande');
  const out = new Uint8Array(tam);
  let i = o + 4, j = 0;
  while (j < tam) {
    const banderas = b[i++];
    for (let bit = 7; bit >= 0 && j < tam; bit--) {
      if (banderas & (1 << bit)) {
        const x = b[i++], y = b[i++];
        const largo = (x >> 4) + 3, dist = (((x & 0xF) << 8) | y) + 1;
        for (let k = 0; k < largo && j < tam; k++, j++) out[j] = out[j - dist];
      } else out[j++] = b[i++];
    }
  }
  return out;
}

// Colores BGR555 -> [r,g,b]
export function color555(c) {
  const r = c & 31, g = (c >> 5) & 31, bl = (c >> 10) & 31;
  return [(r << 3) | (r >> 2), (g << 3) | (g >> 2), (bl << 3) | (bl >> 2)];
}

export function leerPaleta(rom, o, colores = 16) {
  const p = [];
  for (let i = 0; i < colores; i++) p.push(color555(rom.u16(o + i * 2)));
  return p;
}

// Imagen RGBA simple
export class Imagen {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.px = Buffer.alloc(w * h * 4);
  }
  pon(x, y, [r, g, b], a = 255) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.px[i] = r; this.px[i + 1] = g; this.px[i + 2] = b; this.px[i + 3] = a;
  }
  llenar(c) { for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) this.pon(x, y, c); }
  // Copia otra imagen encima (respeta transparencia total)
  encima(otra, dx = 0, dy = 0) {
    for (let y = 0; y < otra.h; y++) for (let x = 0; x < otra.w; x++) {
      const i = (y * otra.w + x) * 4;
      if (otra.px[i + 3]) this.pon(x + dx, y + dy, [otra.px[i], otra.px[i + 1], otra.px[i + 2]]);
    }
  }
  png() {
    const fila = this.w * 4 + 1;
    const crudo = Buffer.alloc(fila * this.h);
    for (let y = 0; y < this.h; y++) this.px.copy(crudo, y * fila + 1, y * this.w * 4, (y + 1) * this.w * 4);
    const trozo = (tipo, datos) => {
      const t = Buffer.from(tipo, 'ascii');
      const largo = Buffer.alloc(4); largo.writeUInt32BE(datos.length);
      const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(Buffer.concat([t, datos])) >>> 0);
      return Buffer.concat([largo, t, datos, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.w, 0); ihdr.writeUInt32BE(this.h, 4);
    ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
      trozo('IHDR', ihdr),
      trozo('IDAT', zlib.deflateSync(crudo, { level: 9 })),
      trozo('IEND', Buffer.alloc(0)),
    ]);
  }
}

// Dibuja un tile 4bpp de 8x8 (32 bytes) con una paleta de 16 colores. El color 0 es transparente.
export function dibujarTile(img, datos, o, paleta, x, y, hflip, vflip) {
  for (let ty = 0; ty < 8; ty++) {
    for (let tx = 0; tx < 8; tx++) {
      const byte = datos[o + ty * 4 + (tx >> 1)];
      if (byte === undefined) continue;
      const ci = tx & 1 ? byte >> 4 : byte & 15;
      if (!ci) continue;
      img.pon(x + (hflip ? 7 - tx : tx), y + (vflip ? 7 - ty : ty), paleta[ci]);
    }
  }
}

// Tabla de texto del juego (subconjunto útil para nombres en español).
export const TEXTO = {};
' ÀÁÂÇÈÉÊËÌ ÎÏÒÓÔŒÙÚÛÑßàá çèéêëì îïòóôœùúûñºª'.split('').forEach((c, i) => { if (c !== ' ' || i === 0) TEXTO[i] = c; });
'0123456789!?.-·…“”‘’♂♀$,×/ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'.split('')
  .forEach((c, i) => { TEXTO[0xA1 + i] = c; });
TEXTO[0x51] = '¿'; TEXTO[0x52] = '¡'; TEXTO[0x5A] = 'Í'; TEXTO[0x5B] = '%'; TEXTO[0x5C] = '('; TEXTO[0x5D] = ')';
TEXTO[0x68] = 'â'; TEXTO[0x6F] = 'í'; TEXTO[0xF0] = ':';
TEXTO[0x2D] = '&'; TEXTO[0x2E] = '+'; TEXTO[0x35] = '='; TEXTO[0x36] = ';'; // «GEMELAS LEA&PIA»
'ÄÖÜäöü'.split('').forEach((c, k) => { TEXTO[0xF1 + k] = c; }); // «vergüenza»

export function leerTexto(rom, o, max = 40) {
  let s = '';
  for (let i = 0; i < max; i++) {
    const c = rom.u8(o + i);
    if (c === 0xFF) break;
    s += TEXTO[c] ?? '';
  }
  return s.trim();
}
