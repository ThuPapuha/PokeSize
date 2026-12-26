// Chicxulub: el pueblo del borde del cráter, con su gran cenote. En lancha se llega a los dos islotes del otro lado:
// el del gimnasio y el de la entrada al Cráter. Las casas con cúpula (de Arrecípolis) son observatorios.
export default {
  n: 13, clave: 'chicxulub', lugar: 'chicxulub', nombre: 'Chicxulub', base: '0.7', ancho: 48, alto: 40, musica: 445,
  dibujar(L) {
    L.bordes(2);
    L.salida('oeste', 8, 2, 'sacbe-3');
    L.salida('este', 32, 2, 'sacbe-12');
    L.tierra(0, 8, 16, 2); L.tierra(14, 8, 2, 24); L.tierra(2, 30, 46, 2);
    // el gran cenote del cráter
    L.cenote(18, 4, 20, 24);
    // islote del gimnasio y de la entrada al Cráter (solo en lancha), cercados de árboles
    L.arboles(38, 2, 8, 4); L.arboles(38, 16, 8, 2); L.arboles(38, 28, 8, 2);
    L.edificio('0.7', 28, 28, 6, 5, 39, 7);
    L.edificio('0.7', 29, 14, 5, 4, 40, 19);
    L.flores(39, 14, 3); L.flores(43, 25, 3);
    // el pueblo: observatorios, Centro Pokémon y tienda
    L.centro(4, 3, 'chicxulub');
    L.tienda(9, 3, 'chicxulub');
    L.edificio('0.7', 8, 2, 3, 5, 3, 12);
    L.edificio('0.7', 8, 13, 3, 5, 8, 12);
    L.edificio('0.7', 44, 2, 3, 5, 3, 20);
    L.tierra(3, 17, 11, 1); L.tierra(3, 25, 11, 1);
    L.arboles(8, 20, 4, 4); L.flores(3, 28, 10); L.hierba(20, 33, 12, 3); L.arboles(34, 34, 8, 2);
    L.cartel(16, 10, 'CHICXULUB\n"Aquí cayó el cielo." Oeste: Sacbé 3. Este: Sacbé 12.');
    L.cartel(17, 28, 'MUELLE DEL CENOTE\nLanchas al islote del gimnasio y a la entrada del Cráter.');
    L.cartel(44, 31, 'PARADERO · Chicxulub');
    L.npc(6, 23, 37, ['Desde los observatorios se ve el borde del cráter. ¡Mide casi doscientos kilómetros!']);
    L.npc(12, 28, 22, ['Mi abuela decía que el cenote grande no tiene fondo, que llega hasta el corazón del meteorito.']);
    L.npc(28, 33, 9, ['¡Vi un Pokémon dragón volando sobre el cráter! Verde, larguísimo... ¿o lo soñé?'], { mov: 'pasear', rx: 3, ry: 1 });
  },
};
