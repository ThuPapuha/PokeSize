// El POKéMON que te lleva cuando usas SURF (el "surf blob" del juego): 3 cuadros de 32x32 (abajo, arriba,
// izquierda; la derecha es la izquierda en espejo) con la paleta del protagonista (tag 0x1100).
// Está en gFieldEffectObjectTemplatePointers[FLDEFFOBJ_SURF_BLOB] (el número 7): una tabla de punteros a
// SpriteTemplate { u16 tileTag; u16 paletteTag; oam*; anims*; images*; affineAnims*; callback* } de efectos del
// campo, que no usan tiles fijos (tileTag 0xFFFF). La ROM solo se lee.
import { Imagen, leerPaleta, dibujarTile, BASE } from './rom.mjs';
import { buscarPaletas } from './personajes.mjs';

const SURF = 7; // FLDEFFOBJ_SURF_BLOB
const CUADRO = 0x200; // 32x32 a 4 bits

// Una plantilla de efecto con sus cuadros, o null
function plantilla(rom, p) {
  if (!rom.esPtr(p) || (p & 3)) return null;
  const o = p - BASE;
  if (o + 24 > rom.n || rom.u16(o) !== 0xFFFF) return null;
  const imgs = rom.u32(o + 12), cb = rom.u32(o + 20);
  if (![rom.u32(o + 4), rom.u32(o + 8), imgs].every((q) => rom.esPtr(q)) || !(cb & 1) || !rom.esPtr(cb & ~1)) return null;
  const cuadros = [];
  for (let f = 0; f < 4; f++) {
    const d = rom.u32(imgs - BASE + f * 8);
    if (!rom.esPtr(d) || rom.u16(imgs - BASE + f * 8 + 4) !== CUADRO) break;
    cuadros.push(d - BASE);
  }
  return { tag: rom.u16(o + 2), cuadros };
}

// La tabla: al menos 30 punteros seguidos; los primeros cinco (sombras y hierba) son plantillas sin tiles fijos
export function buscarSurf(rom) {
  for (let o = 0; o + 30 * 4 <= rom.n; o += 4) {
    const p = plantilla(rom, rom.u32(o + SURF * 4));
    if (!p || p.cuadros.length !== 3 || p.cuadros[1] !== p.cuadros[0] + CUADRO || p.cuadros[2] !== p.cuadros[0] + 2 * CUADRO) continue;
    let n = 0;
    while (n < 30 && rom.esPtr(rom.u32(o + n * 4))) n++;
    if (n >= 30 && [0, 1, 2, 3, 4].every((k) => plantilla(rom, rom.u32(o + k * 4)))) return { tabla: o, ...p };
  }
  return null;
}

// Imagen de 96x32 (abajo, arriba, izquierda), o null si esta ROM no lo tiene donde se espera
export function extraerSurf(rom) {
  const s = buscarSurf(rom);
  if (!s) return null;
  const paletas = buscarPaletas(rom);
  const tag = paletas.has(s.tag) ? s.tag : 0x1100;
  if (!paletas.has(tag)) return null;
  const pal = leerPaleta(rom, paletas.get(tag));
  const img = new Imagen(96, 32);
  s.cuadros.forEach((fo, f) => {
    for (let t = 0; t < 16; t++) dibujarTile(img, rom.b, fo + t * 32, pal, f * 32 + (t & 3) * 8, (t >> 2) * 8, 0, 0);
  });
  return img;
}
