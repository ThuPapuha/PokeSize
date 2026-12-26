// Mapas regionales de la edición española Alpha 9v1. Los gráficos se quedan en datos/interfaz.
import fs from 'node:fs';
import path from 'node:path';
import { Imagen, lz77, color555 } from './rom.mjs';
import { buscarGrupos, nombreBonito } from './mapas.mjs';
import { leerSecciones, REGIONES } from './regiones.mjs';

const graficos = {
  hoenn: [0x122a360, 0x122b0c4, 0x122a320],
  johto: [0x122b450, 0x122beec, 0x122b410],
  kanto: [0x122c2a8, 0x122cd68, 0x122c268],
};

function fondo(rom, [tiles, tabla, paleta]) {
  const pixeles = lz77(rom, tiles), mapa = lz77(rom, tabla);
  const colores = Array.from({ length: 32 }, (_, i) => color555(rom.u16(paleta + 2 * i)));
  const img = new Imagen(240, 160);
  for (let y = 0; y < 160; y++) for (let x = 0; x < 240; x++) {
    // El lienzo de Kanto termina en 24×18. Completar el margen con su propia baldosa de mar.
    const tile = tabla === graficos.kanto[1] && (x >= 192 || y >= 144) ? mapa[23] : mapa[(y >> 3) * 64 + (x >> 3)];
    const color = colores[pixeles[tile * 64 + (y % 8) * 8 + x % 8] - 112];
    if (!color) throw Error('Paleta del mapa regional incompatible');
    img.pon(x, y, color);
  }
  return img.png();
}

export function escribirAtlas(rom, carpeta) {
  if (!Object.values(graficos).every(([g, t]) => t < rom.n && rom.u8(g) === 16 && rom.u8(t) === 16)) return;
  const grupos = buscarGrupos(rom), posiciones = {}, nombres = leerSecciones(rom, posiciones);
  const atlas = {};
  for (const [region, gfx] of Object.entries(graficos)) {
    const { tabla, grupos: gruposRegion } = REGIONES[region];
    if (!nombres[tabla]) continue;
    const zonas = {}, mapas = {};
    for (const g of gruposRegion) for (let i = 0; i < grupos.tamanos[g]; i++) {
      // La cabecera conserva la sección incluso dentro de una casa. Hay nombres repetidos.
      const cabecera = rom.off(rom.u32(rom.off(grupos.tablas[g]) + i * 4));
      const id = rom.u8(cabecera + 0x14), n = nombres[tabla][id];
      if (!n || (region === 'kanto' && (id < 88 || id > 142))) continue;
      const [x, y, w, h] = posiciones[tabla][id];
      if (!w || !h || x + w > 30 || y + h > 20 || (x === 1 && y === 2)) continue;
      mapas[g + '.' + i] = id;
      zonas[id] ??= { n: nombreBonito(n), x, y, w, h };
    }
    atlas[region] = { mapas, zonas };
    fs.writeFileSync(path.join(carpeta, 'atlas-' + region + '.png'), fondo(rom, gfx));
  }
  fs.writeFileSync(path.join(carpeta, 'atlas.json'), JSON.stringify(atlas));
}
