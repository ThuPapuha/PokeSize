// Centro · Plaza Grande (tileset de Ciudad Férrica): la plaza con su fuente, la Catedral, el Palacio de Gobierno, el
// Palacio Municipal y la Casa de Montejo, con calles en cuadrícula. Sale a Las Américas (norte), a Montejo (este) y a
// Esperanza (sur).
export default {
  n: 5, clave: 'centro', lugar: 'centro', nombre: 'Centro · Plaza Grande', base: '0.3', ancho: 52, alto: 40, musica: 399,
  dibujar(L) {
    const W = 52, H = 40;
    L.llenar(0, 0, W, H, 0x2bb);
    L.arboles(0, 0, W, 2); L.arboles(0, H - 2, W, 2); L.arboles(0, 0, 2, H); L.arboles(W - 2, 0, 2, H);
    // calles: el cuadro alrededor de la plaza y las salidas
    const calles = new Set();
    const calleV = (x, y0, y1) => { for (let y = y0; y <= y1; y++) { L.pon(x, y, 0x300, 9); L.pon(x + 1, y, 0x302, 9); calles.add(`${x},${y}`); calles.add(`${x + 1},${y}`); } };
    const calleH = (y, x0, x1) => {
      for (let x = x0; x <= x1; x++) {
        const cruce = calles.has(`${x},${y}`);
        L.pon(x, y, cruce ? 0x05e : x === x0 && x0 > 0 ? 0x2f8 : x === x1 && x1 < W - 1 ? 0x2fa : 0x2f9, 9);
        L.pon(x, y + 1, cruce ? 0x05e : x === x0 && x0 > 0 ? 0x308 : x === x1 && x1 < W - 1 ? 0x30a : 0x309, 9);
      }
    };
    L.salida('norte', 10, 4, 'las-americas');
    L.salida('este', 8, 2, 'montejo');
    L.salida('sur', 36, 2, 'esperanza');
    L.llenar(10, 0, 4, 2, 0x2bb, 9); L.llenar(W - 2, 8, 2, 2, 0x2bb, 9); L.llenar(36, H - 2, 2, 2, 0x2bb, 9);
    calleV(10, 0, 31); calleV(36, 8, H - 1);
    calleH(8, 10, W - 1); calleH(30, 2, 37);
    // la Plaza Grande: jardines, laureles, flores, la fuente y faroles
    L.llenar(13, 11, 22, 18, 0x001);
    L.llenar(22, 11, 3, 18, 0x2bb); L.llenar(13, 18, 22, 3, 0x2bb);
    L.llenar(20, 16, 7, 7, 0x2bb);
    L.edificio('0.3', 27, 38, 3, 3, 22, 18);
    for (const [x, y] of [[14, 12], [18, 12], [26, 12], [30, 12], [14, 24], [18, 24], [26, 24], [30, 24]]) L.arboles(x, y, 2, 2);
    L.flores(14, 15, 6); L.flores(27, 15, 6); L.flores(14, 22, 6); L.flores(27, 22, 6);
    for (const x of [13, 21, 25, 33]) { L.pon(x, 10, 0x212, 9); L.pon(x, 11, 0x21a, 9); L.pon(x, 28, 0x212, 9); L.pon(x, 29, 0x21a, 9); }
    // Palacio de Gobierno (norte), Palacio Municipal (oeste), Catedral (este, cerrada) y Casa de Montejo (sur)
    L.edificio('0.3', 9, 25, 9, 6, 19, 2, { a: 'palacio-gobierno', w: 'entrada', etiqueta: 'palacio' }); // interior propio (palacio.mjs)
    L.edificio('0.3', 24, 30, 7, 5, 2, 11);
    L.edificio('0.3', 7, 7, 10, 9, 39, 11, { cerrar: true });
    L.edificio('0.3', 24, 42, 6, 5, 20, 33, { a: 'casa-montejo', w: 'entrada', etiqueta: 'montejo' }); // interior propio (casamontejo.mjs)
    // Centro Pokémon y tienda de la ciudad, y casonas
    L.edificio('0.3', 15, 35, 4, 4, 4, 19);
    L.edificio('0.3', 15, 42, 4, 4, 13, 33);
    L.edificio('0.3', 7, 34, 5, 5, 3, 24);
    L.edificio('0.3', 31, 15, 5, 5, 30, 2);
    L.edificio('0.3', 3, 43, 7, 9, 42, 1, { cerrar: true });
    L.edificio('0.3', 31, 39, 4, 8, 42, 22);
    L.llenar(2, 2, 8, 6, 0x001); L.arboles(2, 2, 4, 2); L.arboles(6, 4, 2, 2); L.flores(2, 6, 4);
    L.edificio('0.3', 7, 34, 5, 5, 28, 33, { cerrar: true });
    L.llenar(40, 32, 10, 6, 0x001); L.arboles(46, 32, 4, 4); L.flores(40, 36, 6);
    for (const [x, y] of [[9, 12], [9, 20], [9, 26], [38, 22], [38, 32], [16, 32], [27, 32]]) { L.pon(x, y, 0x212, 9); L.pon(x, y + 1, 0x21a, 9); }
    L.leyenda(43, 19, 'CATEDRAL DE SAN ILDEFONSO\nLa más antigua de tierra firme en América. Cerrada por restauración (obra de la Fundación Sac-Nicté).');
    L.leyenda(44, 19, 'CATEDRAL DE SAN ILDEFONSO\nCerrada por restauración.');
    L.cartel(12, 9, 'PLAZA GRANDE\nNorte: Las Américas. Este: Paseo de Montejo. Sur: Esperanza.');
    L.npc(17, 19, 16, ['Los domingos la Plaza Grande se llena: trova, marquesitas y combates Pokémon frente a la Catedral.']);
    L.npc(30, 20, 21, ['La Fundación Sac-Nicté pagó la restauración de la Catedral... ¿De dónde sacarán tanto dinero?']);
    L.npc(24, 26, 7, ['¡Una marquesita de queso de bola, por favor! ...Ah, perdón, creí que vendías.'], { mov: 'pasear', rx: 2, ry: 1 });
    L.npc(46, 26, 29, ['Dicen que en los túneles bajo el Centro corrían los cenotes... Yo nomás he visto Zubat.']);
  },
};
