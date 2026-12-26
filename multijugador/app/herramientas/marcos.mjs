// Los 20 marcos de ventana del juego (los que se eligen en Opciones > Marco). En la ROM hay una tabla de
// { tiles*, paleta* }: cada marco son 9 tiles de 8x8 (esquinas, bordes y centro) seguidos uno tras otro, así que
// los punteros a tiles van de 0x120 en 0x120. Se busca la tabla por esa forma (no por su dirección) y se dibujan
// todos en una tira: el marco k ocupa x = 24k, de 24x24.
import { BASE, Imagen, leerPaleta, dibujarTile } from './rom.mjs';

export const NUM_MARCOS = 20;
const TAM_TILES = 0x120;

export function buscarMarcos(rom) {
  for (let o = 0; o + NUM_MARCOS * 8 <= rom.n; o += 4) {
    let ok = true;
    for (let i = 0; i < NUM_MARCOS && ok; i++) {
      const t = rom.u32(o + i * 8), p = rom.u32(o + i * 8 + 4);
      if (!rom.esPtr(t) || !rom.esPtr(p) || (p & 1)) ok = false;
      else if (i && (t - rom.u32(o + i * 8 - 8) !== TAM_TILES || p <= rom.u32(o + i * 8 - 4))) ok = false;
    }
    if (ok) return o;
  }
  return -1;
}

export function extraerMarcos(rom) {
  const tabla = buscarMarcos(rom);
  if (tabla < 0) return null;
  const img = new Imagen(24 * NUM_MARCOS, 24);
  for (let k = 0; k < NUM_MARCOS; k++) {
    const tiles = rom.u32(tabla + k * 8) - BASE, pal = leerPaleta(rom, rom.u32(tabla + k * 8 + 4) - BASE);
    for (let n = 0; n < 9; n++) dibujarTile(img, rom.b, tiles + n * 32, pal, k * 24 + (n % 3) * 8, Math.floor(n / 3) * 8, false, false);
  }
  return { img, tabla: tabla + BASE };
}

// Un marco solo, ampliado sin suavizar (para el border-image de la página: la política de seguridad de la página
// solo deja usar imágenes del mismo servidor, así que no se pueden armar en el navegador como data:)
export function marcoAmpliado(img, k, escala) {
  const out = new Imagen(24 * escala, 24 * escala);
  for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) {
    const i = ((Math.floor(y / escala)) * img.w + k * 24 + Math.floor(x / escala)) * 4;
    if (img.px[i + 3]) out.pon(x, y, [img.px[i], img.px[i + 1], img.px[i + 2]]);
  }
  return out;
}
