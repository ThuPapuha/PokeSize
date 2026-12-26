// Kanasín: el pueblo de los panuchos, al este del Periférico. Al sur lo cierra el Monte de Kanasín (el bosque de la
// ROM): para llegar al Sacbé 7 (Izamal) hay que cruzarlo. Tileset de la Ruta 104 (las entradas del bosque son suyas).
export default {
  n: 4, clave: 'kanasin', lugar: 'kanasin', nombre: 'Kanasín', base: '0.19', ancho: 40, alto: 44, musica: 362,
  dibujar(L) {
    const W = 40, H = 44;
    L.bordes(2);
    L.tierra(0, 8, 34, 2);
    L.salida('oeste', 8, 2, 'periferico');
    // la cocina económica (la florería de la ROM por fuera), el Centro Pokémon, la tienda y una casa
    L.edificio('0.19', 3, 15, 6, 4, 4, 3);
    L.tierra(5, 7, 3, 1);
    L.centro(12, 4, 'kanasin');
    L.tienda(17, 4, 'kanasin');
    L.edificio('0.3', 28, 24, 5, 5, 26, 3);
    // plaza
    L.cenote(4, 12, 5, 4);
    L.arboles(26, 12, 2, 2); L.arboles(32, 12, 2, 2); L.flores(24, 11, 12); L.flores(24, 15, 12);
    L.tierra(18, 10, 2, 10);
    L.hierba(10, 14, 6, 4);
    // el Monte de Kanasín: la entrada norte y las dos del sur llevan al bosque de la ROM
    L.arboles(0, 20, W, 12);
    L.edificio('0.19', 10, 30, 2, 1, 18, 20);
    L.edificio('0.19', 10, 38, 2, 1, 8, 31);
    L.edificio('0.19', 32, 42, 2, 1, 30, 31);
    // al sur del monte: el camino al Sacbé 7
    L.tierra(8, 32, 2, 4); L.tierra(30, 32, 2, 2); L.tierra(8, 34, 32, 2);
    L.salida('este', 34, 2, 'sacbe-7');
    L.hierba(12, 36, 10, 4); L.hierba(24, 37, 8, 3);
    L.arboles(2, 32, 4, 8); L.arboles(34, 38, 4, 2);
    L.cartel(17, 18, 'MONTE DE KANASÍN\nCuidado: es fácil perderse entre los árboles.');
    L.cartel(36, 33, 'SACBÉ 7\nEste: Izamal, la ciudad amarilla.');
    L.cartel(22, 10, 'KANASÍN\nLos mejores panuchos de Yucatán.');
    L.npc(9, 7, 27, ['¡Pásele, pásele! Panuchos, salbutes, codzitos... En la cocina económica le damos de comer hasta a su Pokémon.']);
    L.npc(30, 14, 22, ['Mi abuelo decía que en el monte vive un Pokémon que te hace perder el camino... Ve con cuidado.']);
    L.npc(20, 36, 9, ['¡Crucé el Monte de Kanasín yo solito! Bueno, con mi Pokémon.'], { mov: 'pasear', rx: 3, ry: 0 });
  },
};
