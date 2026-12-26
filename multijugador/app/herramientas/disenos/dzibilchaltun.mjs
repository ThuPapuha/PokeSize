// Dzibilchaltún: la ciudad de la Liga Pokémon de Mayab, junto al cenote Xlacah. La cúpula de la Liga lleva al Camino de
// la Luz; arriba a la izquierda sale el Túnel del Sacbé 1. Tileset de Pueblo Verdegal.
export default {
  n: 9, clave: 'dzibilchaltun', lugar: 'dzibilchaltun', nombre: 'Dzibilchaltún', base: '0.14', ancho: 36, alto: 32, musica: 422,
  dibujar(L) {
    L.bordes(2);
    L.tierra(16, 0, 4, 32);
    L.salida('sur', 16, 4, 'sacbe-1');
    L.salida('norte', 16, 4, 'sacbe-2');
    // la Liga (por dentro, el Camino de la Luz y las salas de la Liga)
    L.edificio('0.14', 1, 3, 6, 5, 24, 4, { a: '24.43@liga', w: 0 });
    L.tierra(20, 9, 10, 2);
    // la otra boca del Túnel del Sacbé 1
    L.edificio('0.14', 0, 0, 10, 3, 2, 2);
    L.tierra(10, 5, 6, 2);
    // casas, Centro Pokémon y tienda
    L.edificio('0.14', 0, 11, 5, 4, 3, 12);
    L.edificio('0.14', 8, 11, 5, 4, 9, 12);
    L.tierra(3, 16, 13, 2);
    L.centro(21, 14, 'dzibilchaltun');
    L.tienda(27, 14, 'dzibilchaltun');
    L.tierra(20, 18, 12, 2);
    L.edificio('0.14', 16, 12, 4, 4, 24, 22);
    L.tierra(20, 26, 6, 2);
    // el cenote Xlacah y el templo
    L.cenote(4, 20, 10, 7);
    L.flores(4, 28, 10); L.arboles(28, 24, 2, 2); L.arboles(30, 26, 4, 2); L.flores(28, 22, 4);
    L.leyenda(8, 20, 'CENOTE XLACAH\n"Pueblo viejo". Aquí bebían los mayas hace más de dos mil años.');
    L.cartel(30, 10, 'LIGA POKÉMON DE MAYAB\nSolo para quien tenga las ocho medallas. Patrocina: Fundación Sac-Nicté.');
    L.cartel(14, 28, 'PARADERO DE COLECTIVOS · Dzibilchaltún');
    L.cartel(15, 2, 'DZIBILCHALTÚN\nNorte: Sacbé 2 a Progreso. Sur: Sacbé 1 a Mérida.');
    L.npc(10, 29, 22, ['En el equinoccio el sol entra justito por la puerta del Templo de las Siete Muñecas. ¡Es mágico!']);
    L.npc(26, 20, 19, ['Todos los entrenadores de Mayab sueñan con entrar a esa cúpula. Yo nomás vengo a ver quién sale llorando.']);
    L.npc(12, 7, 36, ['¡Crucé el túnel desde el Sacbé 1! Adentro hay rocas que no dejan pasar...'], { mov: 'pasear', rx: 2, ry: 0 });
  },
};
