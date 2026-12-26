// Chenkú: el barrio de los viveros, con el Gimnasio Vivero (tipo planta). Sale al Circuito Colonias (este) y al
// Sacbé 5 (oeste). Tileset de Ciudad Petalia.
export default {
  n: 2, clave: 'chenku', lugar: 'chenku', nombre: 'Chenkú', base: '0.0', ancho: 36, alto: 30, musica: 363,
  dibujar(L) {
    L.bordes(2);
    L.tierra(0, 16, 36, 2);
    L.salida('este', 16, 2, 'circuito-colonias');
    L.salida('oeste', 16, 2, 'sacbe-5');
    // el gimnasio con su explanada
    L.edificio('0.0', 12, 4, 7, 5, 15, 4, { a: '11.3@gym-chenku', w: 0 });
    L.tierra(17, 9, 3, 7);
    L.flores(15, 10, 2); L.flores(20, 10, 2);
    // casas, Centro Pokémon y tienda con la puerta a la calle
    L.centro(4, 12, 'chenku');
    L.edificio('0.0', 9, 16, 4, 4, 10, 12);
    L.edificio('0.0', 19, 21, 4, 4, 22, 12);
    L.tienda(28, 12, 'chenku');
    // el vivero (flores y arbolitos) y el cenote del barrio
    L.flores(4, 4, 10); L.arboles(4, 6, 2, 2); L.arboles(8, 6, 2, 2); L.flores(4, 9, 10);
    L.cenote(24, 4, 6, 5);
    L.flores(23, 10, 8);
    // al sur: plaza con árboles y el paradero
    L.tierra(17, 18, 3, 6);
    L.arboles(4, 20, 2, 2); L.arboles(8, 22, 2, 2); L.arboles(26, 20, 2, 2); L.arboles(30, 22, 2, 2);
    L.flores(10, 20, 6); L.flores(22, 24, 6); L.hierba(4, 25, 6, 3);
    L.cartel(15, 19, 'PARADERO DE COLECTIVOS · Chenkú');
    L.cartel(21, 9, 'GIMNASIO DE CHENKÚ · EL VIVERO\nLíder: [LÍDER 1]. ¡Las raíces más fuertes crecen en tierra caliza!');
    L.cartel(13, 18, 'CHENKÚ\nEl barrio de los viveros.');
    L.npc(6, 10, 24, ['Riego las plantas del vivero desde las cinco de la mañana. ¡Con este calor se secan en un rato!']);
    L.npc(30, 19, 21, ['Antes Chenkú era puro monte. Ahora es barrio, pero los Pokémon planta siguen viniendo al vivero.']);
    L.npc(12, 24, 11, ['¿Ya viste a los señores de traje blanco? Le preguntaron a mi papá cuántos Pokémon hay en el vivero.'], { mov: 'pasear', rx: 2, ry: 1 });
    // entrenadores (desde el capítulo 0; niveles de aquí en historia/entrenadores.json)
    L.entrenador(10, 27, 32, 'CAMPISTA Flor', ['¡En la hierba del vivero salen Pokémon planta! Los míos ya están listos.'], ['Mis plantitas se marchitaron...'], { dir: 3, vista: 4, n: 2 });
    L.entrenador(12, 7, 29, 'ANCIANO Don Goyo', ['¡En mis tiempos esto era puro monte! A ver si tus Pokémon tienen raíces.'], ['¡Je! Tus Pokémon tienen buena raíz.'], { dir: 1, vista: 4, n: 2 });
  },
};
