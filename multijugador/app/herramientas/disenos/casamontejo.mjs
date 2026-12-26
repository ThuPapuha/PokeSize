// Interior propio · Casa de Montejo (Centro): ahora es museo de la vida en las casonas, con el tileset de las casas
// elegantes de la ROM (piezas copiadas del interior 7.2). Vitrinas (libreros) y una mesa con la maqueta.
const SALON = '7.2';

export default {
  n: 27, clave: 'casa-montejo', lugar: 'centro', nombre: 'Casa de Montejo · Museo', base: SALON,
  ancho: 14, alto: 10, musica: 383, interior: true, suelo: 0x3a3,
  dibujar(L) {
    const W = 14, H = 10;
    const pieza = (x, y) => L.muestra(SALON, x, y);
    L.llenar(0, 0, W, H, pieza(4, 7));
    for (let x = 0; x < W; x++) {
      const borde = x === 0 ? 0 : x === W - 1 ? 9 : 4;
      L.pon(x, 0, pieza(borde, 0), 9);
      L.pon(x, 1, pieza(borde, 1), 9);
      L.pon(x, 2, pieza(x === 0 ? 0 : x === 1 ? 1 : x === W - 2 ? 8 : x === W - 1 ? 9 : 4, 2), x === 0 || x === W - 1 ? 9 : 0);
    }
    for (let y = 3; y < H - 1; y++) L.pon(0, y, pieza(0, 3));
    L.pon(0, H - 1, pieza(0, 8), 9);
    L.pon(W - 1, H - 1, pieza(9, 8), 9);
    L.edificio(SALON, 4, 8, 2, 1, 6, H - 1, { a: 'centro', w: 'montejo', etiqueta: 'entrada' });
    // cuatro vitrinas (libreros) con su letrero
    const vitrinas = [
      [1, 'VITRINA · LA VIDA EN LA CASONA\nVajillas, abanicos y fotos de las familias que vivieron aquí. Todo se trajo en barco desde lejos.'],
      [4, 'VITRINA · LA FACHADA\nFotos de la portada de piedra de esta casa: se labró hace casi 500 años. Es de las más antiguas de Mayab.'],
      [8, 'VITRINA · EL HENEQUÉN\nCuerdas, costales y la herramienta de la raspa. La fibra salía por el puerto de Progreso.'],
      [11, 'VITRINA · LA PLAZA GRANDE\nPostales de hace cien años: tranvías de mulas y ningún Pokémon a la vista.'],
    ];
    for (const [x, texto] of vitrinas) { L.edificio(SALON, 2, 0, 2, 3, x, 0); L.leyenda(x, 1, texto); L.leyenda(x + 1, 1, texto); }
    // la maqueta del Centro sobre la mesa
    L.edificio(SALON, 1, 3, 8, 4, 3, 4);
    // (la mesa ocupa dos casillas de ancho y dos de alto: se lee desde arriba o desde abajo)
    for (const [x, y] of [[6, 5], [7, 5], [6, 6], [7, 6]]) {
      L.leyenda(x, y, 'MAQUETA DEL CENTRO\nLa Catedral, el Palacio, esta casa... y la Plaza Grande en medio. ¡Hasta tiene árboles de mentiritas!');
    }
    for (const [x, y] of [[1, 3], [W - 2, 3], [1, H - 2], [W - 2, H - 2]]) L.edificio(SALON, 5, 2, 1, 1, x, y);
    L.npc(12, 6, 48, ['Soy el guía del museo. Esta casa vio pasar casi cinco siglos de Mayab.', 'Las vitrinas y la maqueta tienen su letrero. ¡Léelos con calma!'], { mov: 'quieto', dir: 3 });
    L.npc(2, 6, 47, ['La maqueta es mi favorita. ¡Encontré mi casa!'], { mov: 'mirar' });
  },
};
