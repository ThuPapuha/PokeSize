// Sacbé 2: de Dzibilchaltún a la costa de Progreso, entre aguadas donde llegan Pokémon de agua. Tileset de la Ruta 110.
export default {
  n: 10, clave: 'sacbe-2', lugar: 'sacbe-2', nombre: 'Sacbé 2', base: '0.25', ancho: 28, alto: 48, musica: 360,
  dibujar(L) {
    L.bordes(2);
    L.tierra(12, 38, 4, 10); L.tierra(4, 34, 12, 4); L.tierra(4, 14, 4, 20); L.tierra(4, 10, 20, 4); L.tierra(20, 2, 4, 8); L.tierra(12, 0, 12, 4);
    L.salida('sur', 12, 4, 'dzibilchaltun');
    L.salida('norte', 12, 4, 'progreso');
    L.cenote(16, 16, 8, 8);
    L.cenote(18, 38, 6, 5);
    L.hierba(10, 24, 10, 8); L.hierba(10, 15, 4, 8); L.hierba(2, 40, 8, 6); L.hierba(10, 4, 8, 4);
    L.arboles(24, 26, 2, 10); L.arboles(2, 2, 2, 8); L.arboles(16, 34, 2, 2);
    L.escalon(8, 32, 6);
    L.cartel(17, 44, 'SACBÉ 2\nNorte: Puerto Progreso. Sur: Dzibilchaltún.');
    L.npc(15, 20, 33, ['En esta aguada pican los Barboach. Aunque últimamente pican menos... alguien se los está llevando.']);
    L.npc(10, 12, 9, ['¡Huele a mar! Ya casi llegas a Progreso.'], { mov: 'pasear', rx: 3, ry: 0 });
    // entrenadores del camino (te ven y te retan; su equipo sale de los Pokémon de la zona)
    L.entrenador(15, 42, 36, "CAZABICHOS Memo", ["¡Mira mi red! ¡Y mira mis Pokémon!"], ["¡Se me escaparon todos de la red!"], { dir: 3, vista: 3, n: 2 });
    L.entrenador(4, 24, 47, "CHICA Itzel", ["¡No me mires así y pelea!"], ["¡Bueno, bueno, ganaste!"], { dir: 4, vista: 3, n: 2 });
    L.entrenador(16, 10, 31, "CAMPISTA Kin", ["¡Huele a mar, huele a pelea!"], ["Mejor me voy a la playa..."], { dir: 1, vista: 3, n: 3 });
  },
};
