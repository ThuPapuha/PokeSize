// Imagen dispersa de la ROM: solo los tramos que leen las animaciones (la arma herramientas/romDispersa.mjs
// y queda en datos/anim/rom.bin, que no se sube a git). Así el navegador no necesita la ROM completa.
//
// Formato (little endian): "QZRB", u32 versión (1), u32 número de tramos,
// luego por tramo u32 desplazamiento en la ROM y u32 largo, y al final los bytes de todos los tramos seguidos.

const MAGIA = 0x4252_5A51; // "QZRB"
export const TAM_ROM = 0x2000000;

export function expandirRom(bin) {
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  if (dv.getUint32(0, true) !== MAGIA) throw new Error('rom.bin: no es una imagen dispersa');
  if (dv.getUint32(4, true) !== 1) throw new Error('rom.bin: versión desconocida');
  const n = dv.getUint32(8, true);
  const rom = new Uint8Array(TAM_ROM);
  let datos = 12 + n * 8;
  for (let i = 0; i < n; i++) {
    const off = dv.getUint32(12 + i * 8, true), largo = dv.getUint32(16 + i * 8, true);
    if (off + largo > TAM_ROM || datos + largo > bin.length) throw new Error('rom.bin: tramo fuera de rango');
    rom.set(bin.subarray(datos, datos + largo), off);
    datos += largo;
  }
  return rom;
}

// marcas: Uint8Array(TAM_ROM) con 1 en cada byte usado; hueco: tramos separados por menos que esto se juntan
export function armarRom(rom, marcas, hueco = 32) {
  const tramos = [];
  for (let i = 0; i < marcas.length;) {
    if (!marcas[i]) { i++; continue; }
    let j = i;
    for (;;) {
      while (j < marcas.length && marcas[j]) j++;
      let k = j;
      while (k < marcas.length && k - j < hueco && !marcas[k]) k++;
      if (k < marcas.length && marcas[k] && k - j < hueco) { j = k; continue; }
      break;
    }
    tramos.push([i, j - i]);
    i = j;
  }
  const total = tramos.reduce((s, t) => s + t[1], 0);
  const bin = new Uint8Array(12 + tramos.length * 8 + total);
  const dv = new DataView(bin.buffer);
  dv.setUint32(0, MAGIA, true); dv.setUint32(4, 1, true); dv.setUint32(8, tramos.length, true);
  let datos = 12 + tramos.length * 8;
  tramos.forEach(([off, largo], i) => {
    dv.setUint32(12 + i * 8, off, true); dv.setUint32(16 + i * 8, largo, true);
    bin.set(rom.subarray(off, off + largo), datos);
    datos += largo;
  });
  return { bin, tramos: tramos.length, bytes: total };
}
