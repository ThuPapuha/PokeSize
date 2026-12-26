// Sacbé 5: de Chenkú hacia el poniente, entre plantíos de henequén (el "oro verde" de las haciendas).
export default {
  n: 18, clave: 'sacbe-5', lugar: 'sacbe-5', nombre: 'Sacbé 5', base: '0.17', ancho: 50, alto: 22, musica: 359,
  dibujar(L) {
    L.bordes(2);
    L.tierra(36, 10, 14, 2); L.tierra(36, 4, 2, 8); L.tierra(14, 4, 24, 2); L.tierra(14, 4, 2, 12); L.tierra(0, 14, 16, 2);
    L.salida('este', 10, 2, 'chenku');
    L.salida('oeste', 14, 2, 'sacbe-6');
    // plantíos de henequén
    L.hierba(18, 7, 16, 4); L.hierba(18, 12, 16, 4); L.hierba(40, 13, 8, 6); L.hierba(2, 4, 10, 8);
    L.arboles(18, 16, 6, 4); L.arboles(28, 16, 6, 4); L.arboles(40, 2, 6, 4); L.arboles(2, 18, 8, 2);
    L.escalon(4, 12, 8);
    L.cartel(16, 6, 'PLANTÍO DE HENEQUÉN\nPropiedad de la Hacienda Yaxché (Fundación Sac-Nicté).');
    L.cartel(46, 9, 'SACBÉ 5\nOeste: Hacienda Yaxché y Celestún. Este: Chenkú.');
    L.npc(26, 11, 30, ['Las pacas de henequén de la hacienda pesan muchísimo... y algunas hacen ruido, como si respiraran.']);
    L.npc(8, 15, 31, ['¡Cuidado con las espinas del henequén! Los Cacnea se esconden entre las pencas.'], { mov: 'pasear', rx: 3, ry: 0 });
    // entrenadores del camino (te ven y te retan; su equipo sale de los Pokémon de la zona)
    L.entrenador(44, 12, 56, "CICLISTA Mau", ["¡Voy tan rápido que ni me ves! ...Bueno, sí me viste."], ["¡Se me cayó la cadena!"], { dir: 2, vista: 2, n: 2 });
    L.entrenador(24, 6, 25, "POKéFAN Don Chema", ["¡Mis Pokémon son los más bonitos de la hacienda!"], ["¡Pero siguen siendo los más bonitos!"], { dir: 2, vista: 2, n: 3 });
    L.entrenador(8, 13, 38, "COLEGIAL Canek", ["¡Estudié todas las tablas de tipos! ¡A ver!"], ["Me faltó estudiar..."], { dir: 1, vista: 2, n: 2 });
  },
};
