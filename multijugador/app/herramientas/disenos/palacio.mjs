// Interior propio · Palacio de Gobierno (Centro): el salón de los murales, con el tileset de las casas de la ROM (las
// piezas se copian de sus interiores: paredes, ventanas, librero y alfombra de 2.0, y el cuadro de 3.4).
// Cada mural se lee: cuenta la historia de Mayab.
const CASA = '2.0';

export default {
  n: 26, clave: 'palacio-gobierno', lugar: 'centro', nombre: 'Palacio de Gobierno · Salón de los murales', base: CASA,
  ancho: 18, alto: 11, musica: 399, interior: true, suelo: 0x223,
  dibujar(L) {
    const W = 18, H = 11;
    const pieza = (x, y) => L.muestra(CASA, x, y);
    L.llenar(0, 0, W, H, pieza(8, 7)); // piso de madera
    for (let x = 0; x < W; x++) { L.pon(x, 0, pieza(4, 0), 9); L.pon(x, 1, pieza(4, 1), 9); L.pon(x, 2, pieza(4, 2)); }
    for (let y = 3; y < H; y++) L.pon(0, y, pieza(0, 3));
    L.edificio(CASA, 3, 8, 2, 1, 8, H - 1, { a: 'centro', w: 'palacio', etiqueta: 'entrada' });
    // ventanas en las orillas, el archivo (librero) al centro y los cuatro murales
    L.edificio(CASA, 0, 0, 2, 3, 1, 0);
    L.edificio(CASA, 0, 0, 2, 3, W - 3, 0);
    L.edificio(CASA, 2, 0, 2, 3, 8, 0);
    L.leyenda(8, 1, 'ARCHIVO DEL PALACIO\nLibros, mapas y cartas de Mayab. Hay hasta un mapa viejo de los cenotes... ¡con un Pokémon dibujado!');
    L.leyenda(9, 1, 'ARCHIVO DEL PALACIO\nLibros, mapas y cartas de Mayab. Hay hasta un mapa viejo de los cenotes... ¡con un Pokémon dibujado!');
    const murales = [
      [4, 'MURAL I · EL MAÍZ\nLos abuelos contaban que los dioses hicieron a la gente de masa de maíz amarillo y blanco.'],
      [6, 'MURAL II · EL SACBÉ\nLos caminos blancos unían las ciudades. Por ellos viajaban la sal, el cacao... y los Pokémon.'],
      [11, 'MURAL III · LOS CENOTES\nEl agua de Mayab vive bajo la tierra. Los cenotes eran puertas al inframundo, Xibalbá.'],
      [13, 'MURAL IV · EL HENEQUÉN\nEl "oro verde" llenó de casonas el Paseo de Montejo. Lo trabajaron las manos del pueblo maya.'],
    ];
    for (const [x, texto] of murales) { L.edificio('3.4', 7, 0, 1, 2, x, 0); L.leyenda(x, 1, texto); }
    // la mesa del salón sobre la alfombra, y plantas
    L.edificio(CASA, 1, 3, 7, 4, 5, 4);
    for (const [x, y] of [[2, 3], [W - 2, 3], [2, H - 3], [W - 2, H - 3]]) L.edificio(CASA, 9, 7, 1, 2, x, y);
    L.npc(3, 5, 21, ['Bienvenido al Palacio de Gobierno. Los murales cuentan la historia de Mayab, de los abuelos mayas a nuestros días.', 'Acércate a cada cuadro para leerlo.'], { mov: 'quieto', dir: 4 });
    L.npc(12, 3, 16, ['Vengo cada domingo. Siempre encuentro algo nuevo en los murales.'], { mov: 'quieto', dir: 2 });
    L.npc(14, 8, 45, ['Dicen que el pintor tardó veinticinco años en terminarlos todos. ¡Veinticinco!'], { mov: 'pasear', rx: 1, ry: 1 });
  },
};
