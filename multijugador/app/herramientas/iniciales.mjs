// La pantalla para elegir inicial de Quetzal (la de la mochila del profesor Abedul, de pokeemerald): su fondo (el
// pasto y la mochila), las Poké Balls (quieta, meciéndose a un lado y al otro), la mano que señala y el círculo
// donde sale el Pokémon. Y las listas de iniciales de Quetzal: los de planta, fuego y agua de cada región (Kanto a
// Paldea, más los de Quetzal) y sus 18 tríos de un solo tipo. Con la categoría de la Pokédex de cada uno, para la
// etiqueta ("Pokémon Geco Bosque").
// Sale datos/interfaz/iniciales.png (240x160), iniciales-sprites.png (las 4 de 32x32 y el círculo de 64x64) e
// iniciales.json.
import { lz77, leerPaleta, leerTexto, Imagen, dibujarTile } from './rom.mjs';

// direcciones (Quetzal Alpha 9 en español)
const ROM_INICIALES = {
  paletaFondo: 0x12478d8, // 2 paletas: la del pasto y la de la mochila
  paletaBola: 0x1247918, paletaCirculo: 0x1247938,
  mapaMochila: 0x1247958, mapaPasto: 0x1247ae4, gfx: 0x1247cdc, // LZ77
  bola: 0x1248784, circulo: 0x1248aa4, // LZ77, 64 tiles cada uno
  porTipo: 0x1248cd6, // planta, fuego y agua: 10 de cada uno (u16)
  trios: 0x1248d12, // 18 tríos de un tipo (u16)
  categorias: 0x11c9160, // 12 bytes por especie (el número de especie, no el nacional): puntero a la categoría, altura y peso
};
const TAM = { gfx: 0x2000, mapaMochila: 0x500, mapaPasto: 0x800, bola: 0x800, circulo: 0x800 };
const REGIONES = ['Kanto', 'Johto', 'Hoenn', 'Sinnoh', 'Teselia', 'Kalos', 'Alola', 'Galar', 'Paldea', 'Quetzal'];
const TIPOS = ['Normal', 'Lucha', 'Volador', 'Veneno', 'Tierra', 'Roca', 'Bicho', 'Fantasma', 'Acero', 'Fuego', 'Agua',
  'Planta', 'Eléctrico', 'Psíquico', 'Hielo', 'Dragón', 'Siniestro', 'Hada'];
// lo que el juego usa en la pantalla (sPokeballCoords, sCursorCoords, sStarterLabelCoords en casillas de 8)
const BOLAS = [[60, 64], [120, 88], [180, 64]];
const MANO = [[60, 32], [120, 56], [180, 32]];
const ETIQUETAS = [[0, 9], [16, 10], [8, 4]];

const lista = (rom, o, n) => Array.from({ length: n }, (_, i) => rom.u16(o + i * 2));

// especies: el arreglo de datos/combate/especies.json (para el número nacional y para comprobar)
export function extraerIniciales(rom, especies) {
  const D = ROM_INICIALES;
  const sin = (o, tam) => rom.u8(o) !== 0x10 || (rom.u8(o + 1) | (rom.u8(o + 2) << 8) | (rom.u8(o + 3) << 16)) !== tam;
  if (sin(D.gfx, TAM.gfx) || sin(D.mapaMochila, TAM.mapaMochila) || sin(D.mapaPasto, TAM.mapaPasto) || sin(D.bola, TAM.bola) || sin(D.circulo, TAM.circulo)) return null;
  const nombre = (sp) => especies?.[sp]?.n;
  // que las listas sean las de siempre: Bulbasaur, Charmander y Squirtle primero
  const tipo = [0, 1, 2].map((k) => lista(rom, D.porTipo + k * 20, 10));
  if (nombre(tipo[0][0]) !== 'Bulbasaur' || nombre(tipo[1][0]) !== 'Charmander' || nombre(tipo[2][0]) !== 'Squirtle') return null;
  const grupos = [];
  REGIONES.forEach((n, i) => grupos.push({ n, region: true, especies: [tipo[0][i], tipo[1][i], tipo[2][i]] }));
  TIPOS.forEach((t, i) => grupos.push({ n: `Tipo ${t}`, region: false, especies: lista(rom, D.trios + i * 6, 3) }));
  for (const g of grupos) if (!g.especies.every((sp) => nombre(sp))) return null;

  // fondo: el pasto (bg2) y encima la mochila (bg3), con las 2 paletas
  const gfx = lz77(rom, D.gfx), pals = [leerPaleta(rom, D.paletaFondo), leerPaleta(rom, D.paletaFondo + 32)];
  const fondo = new Imagen(240, 160);
  fondo.llenar(pals[0][0]);
  for (const mapa of [lz77(rom, D.mapaPasto), lz77(rom, D.mapaMochila)]) {
    for (let ty = 0; ty < 20; ty++) for (let tx = 0; tx < 30; tx++) {
      const e = mapa[(ty * 32 + tx) * 2] | (mapa[(ty * 32 + tx) * 2 + 1] << 8);
      dibujarTile(fondo, gfx, (e & 0x3ff) * 32, pals[e >> 12] ?? pals[0], tx * 8, ty * 8, (e >> 10) & 1, (e >> 11) & 1);
    }
  }
  // sprites: bola quieta, a la izquierda, a la derecha, la mano (32x32) y el círculo (64x64)
  const sprites = new Imagen(192, 64);
  const bola = lz77(rom, D.bola), palBola = leerPaleta(rom, D.paletaBola);
  for (let k = 0; k < 4; k++) for (let t = 0; t < 16; t++) dibujarTile(sprites, bola, (k * 16 + t) * 32, palBola, k * 32 + (t % 4) * 8, (t >> 2) * 8);
  const circulo = lz77(rom, D.circulo), palCirculo = leerPaleta(rom, D.paletaCirculo);
  for (let t = 0; t < 64; t++) dibujarTile(sprites, circulo, t * 32, palCirculo, 128 + (t % 8) * 8, (t >> 3) * 8);

  // la categoría de la Pokédex de cada uno
  const categorias = {};
  for (const g of grupos) for (const sp of g.especies) {
    const p = rom.u32(D.categorias + sp * 12);
    if (rom.esPtr(p)) categorias[sp] = leerTexto(rom, rom.off(p), 16);
  }
  return {
    fondo, sprites,
    info: { grupos, categorias, bolas: BOLAS, mano: MANO, etiquetas: ETIQUETAS, sprites: { bola: 32, circulo: [128, 0, 64] } },
  };
}
