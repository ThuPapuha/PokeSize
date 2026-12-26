import { HojaNpcs } from './npcs.mjs';
import { Imagen, dibujarTile, leerPaleta } from './rom.mjs';
import { buscarGrupos, leerMapa, dibujarMapa } from './mapas.mjs';

// Interior 25.40, cajas del mapa y vehículo estacionado en Villa Raíz (objeto de 48×48).
export function mudanza(rom) {
  const hoja = new HojaNpcs(rom);
  const mapa = leerMapa(rom, buscarGrupos(rom), 25, 40);
  const { abajo, arriba } = dibujarMapa(rom, mapa, 0);
  abajo.encima(arriba);
  hoja.sprite(113);
  const caja = hoja.dibujar().img;
  for (const [x, y] of [[0, 0], [0, 3], [2, 3]]) abajo.encima(caja, x * 16, y * 16);
  const img = new Imagen(128, 80);
  img.encima(abajo);
  const o = rom.off(rom.u32(hoja.t.tabla + 94 * 4));
  const p = rom.off(rom.u32(rom.off(rom.u32(o + 0x1c))));
  const pal = leerPaleta(rom, hoja.t.paletas.get(rom.u16(o + 2)));
  for (let t = 0; t < 36; t++) dibujarTile(img, rom.b, p + t * 32, pal, 80 + t % 6 * 8, Math.floor(t / 6) * 8, 0, 0);
  return img;
}
