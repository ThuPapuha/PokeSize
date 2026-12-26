// Paseo de Montejo: la avenida de las casonas, con la de la Fundación Sac-Nicté y el Gimnasio La Casona. Del
// Periférico (norte) baja hasta el Monumento a la Patria y da vuelta al Centro (oeste). Tileset de Ciudad Petalia.
export default {
  n: 6, clave: 'montejo', lugar: 'montejo', nombre: 'Paseo de Montejo', base: '0.0', ancho: 30, alto: 40, musica: 362,
  dibujar(L) {
    L.bordes(2);
    L.tierra(13, 0, 4, 32);
    L.salida('norte', 13, 4, 'periferico');
    L.tierra(0, 28, 13, 2);
    L.salida('oeste', 28, 2, 'centro');
    // la casona de la Fundación y el gimnasio (los de la ROM por dentro)
    L.edificio('0.0', 5, 2, 5, 4, 4, 4);
    L.tierra(6, 8, 7, 2);
    L.edificio('0.0', 12, 4, 7, 5, 20, 10);
    L.tierra(17, 15, 8, 2);
    // casas, Centro Pokémon y tienda
    L.edificio('0.10', 3, 4, 4, 4, 5, 14);
    L.tierra(7, 18, 6, 2);
    L.edificio('0.10', 14, 13, 4, 4, 21, 20);
    L.tierra(17, 24, 6, 2);
    L.centro(20, 3, 'montejo');
    L.tierra(17, 7, 5, 2);
    L.tienda(5, 22, 'montejo');
    L.tierra(6, 26, 7, 2);
    // árboles y flores a los lados de la avenida
    L.arboles(10, 12, 2, 2); L.arboles(10, 20, 2, 2); L.arboles(18, 18, 2, 2); L.arboles(18, 28, 2, 2); L.arboles(24, 28, 2, 2);
    L.flores(11, 2, 2); L.flores(17, 2, 2); L.flores(11, 16, 2); L.flores(17, 12, 2); L.flores(17, 22, 2); L.flores(11, 24, 2);
    // el Monumento a la Patria: glorieta con su estanque
    L.cenote(12, 32, 6, 4);
    L.flores(10, 32, 2, 4); L.flores(18, 32, 2, 4); L.flores(12, 36, 6);
    L.leyenda(14, 32, 'MONUMENTO A LA PATRIA\nLa historia de Mayab tallada en piedra, desde los mayas hasta hoy.');
    L.cartel(12, 26, 'PARADERO DE COLECTIVOS · Paseo de Montejo');
    L.cartel(10, 9, 'CASONA SAC-NICTÉ\nFundación Sac-Nicté: cuidamos a los Pokémon de Mayab.');
    L.cartel(25, 15, 'GIMNASIO DE MONTEJO · LA CASONA\nLíder: [LÍDER 2].');
    L.cartel(12, 1, 'PASEO DE MONTEJO\nNorte: Periférico. Oeste: Centro.');
    L.npc(8, 11, 16, ['Las casonas del Paseo se hicieron con el dinero del henequén, el oro verde. La Fundación Sac-Nicté ya compró tres.']);
    L.npc(22, 27, 15, ['¡Mi papá dice que algún día seré presidente de la Fundación! Ahí trabajan señores muy elegantes.']);
    L.npc(21, 34, 29, ['Cada vez que paso por el Monumento me acuerdo: Mayab es más vieja que cualquier ciudad.'], { mov: 'pasear', rx: 2, ry: 1 });
  },
};
