// Circuito Colonias: el camino entre Las Américas y Chenkú, entre baldíos con hierba alta y un cenote.
export default {
  n: 1, clave: 'circuito-colonias', lugar: 'circuito-colonias', nombre: 'Circuito Colonias', base: '0.16', ancho: 40, alto: 22, musica: 359,
  dibujar(L) {
    L.bordes(2);
    L.salida('este', 10, 2, 'las-americas');
    L.salida('oeste', 12, 2, 'chenku');
    L.tierra(30, 10, 10, 2); L.tierra(30, 4, 2, 8); L.tierra(14, 4, 18, 2); L.tierra(14, 4, 2, 10); L.tierra(0, 12, 16, 2);
    L.hierba(18, 7, 10, 6); L.hierba(4, 4, 8, 6); L.hierba(17, 15, 8, 4);
    L.arboles(34, 2, 4, 6); L.arboles(34, 14, 4, 6); L.arboles(4, 16, 8, 4);
    L.cenote(27, 14, 5, 4);
    L.escalon(20, 14, 4);
    L.flores(32, 8, 2); L.flores(12, 14, 2);
    L.cartel(36, 9, 'CIRCUITO COLONIAS\nOeste: Chenkú. Este: Las Américas.');
    L.cartel(2, 11, 'CIRCUITO COLONIAS\nEste: Las Américas.');
    L.npc(22, 6, 35, ['¡Los baldíos de la colonia están llenos de Pokémon! Mi mamá dice que no me meta a la hierba sin uno.'], { mov: 'pasear', rx: 3, ry: 0 });
    L.npc(26, 13, 34, ['Este cenote es nuevo... bueno, tiene millones de años, pero lo encontraron cuando construyeron el Circuito.']);
    L.npc(8, 11, 30, ['Chenkú es el barrio de los viveros. Su líder de gimnasio cuida las plantas de todo Mérida.']);
    // entrenadores del camino (desde el capítulo 0; niveles de esta ruta en historia/entrenadores.json)
    L.entrenador(33, 14, 7, 'NIÑO Beto', ['¡Mi mamá ya me deja entrenar en los baldíos! ¡Pelea conmigo!'], ['¡Le voy a decir a mi mamá que me ganaste!'], { dir: 2, vista: 5, n: 1 });
    L.entrenador(13, 9, 36, 'CAZABICHOS Ulises', ['¡Atrapé estos bichos en los baldíos de la colonia! ¿Quieres verlos pelear?'], ['Mis bichos necesitan más sol...'], { dir: 1, vista: 4, n: 2 });
  },
};
