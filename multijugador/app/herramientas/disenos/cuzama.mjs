// Cuzamá: el pueblo de los tres cenotes y los truckitos (carritos sobre rieles). La cueva del cerro es la entrada al
// Anillo de Cenotes. Sale al Sacbé 9 (oeste). Tileset de Pueblo Lavacalda.
export default {
  n: 22, clave: 'cuzama', lugar: 'cuzama', nombre: 'Cuzamá', base: '0.12', ancho: 40, alto: 30, musica: 363,
  dibujar(L) {
    L.bordes(2);
    L.tierra(0, 14, 38, 2);
    L.salida('oeste', 14, 2, 'sacbe-9');
    // la poza (el baño de vapor de Lavacalda) y la cueva del Anillo de Cenotes
    L.edificio('0.12', 2, 1, 6, 6, 3, 3, { cerrar: true });
    L.edificio('0.27', 9, 33, 5, 4, 28, 3, { a: '24.0@anillo', w: 1 });
    L.tierra(29, 7, 3, 7);
    // casas, Centro Pokémon y tienda
    L.edificio('0.12', 11, 12, 4, 4, 10, 9);
    L.edificio('0.12', 15, 12, 4, 4, 15, 9);
    L.centro(20, 9, 'cuzama');
    L.tienda(33, 9, 'cuzama');
    // los tres cenotes, con los rieles de los truckitos
    L.tierra(6, 16, 2, 4); L.tierra(6, 20, 26, 1); L.tierra(16, 16, 2, 4); L.tierra(26, 16, 2, 4);
    L.cenote(3, 21, 7, 6); L.cenote(14, 22, 7, 5); L.cenote(25, 21, 7, 6);
    L.arboles(34, 18, 4, 10); L.flores(10, 26, 4);
    L.leyenda(6, 21, 'CENOTE CHELENTÚN\nAgua azul turquesa, raíces que bajan del techo.');
    L.leyenda(17, 22, 'CENOTE CHACSINIC-CHÉ\n"Árbol de piel roja".');
    L.leyenda(28, 21, 'CENOTE BOLONCHOOJOL\n"Nueve agujeros de luz".');
    L.cartel(26, 8, 'CUEVA DEL CERRO\n¡Peligro! Galerías del Anillo de Cenotes. Prohibido el paso.');
    L.cartel(3, 13, 'CUZAMÁ\nTres cenotes, un pueblo. Oeste: Sacbé 9.');
    L.cartel(23, 16, 'PARADERO DE COLECTIVOS · Cuzamá');
    L.npc(12, 17, 19, ['¡Súbase al truckito! Lo jala un caballo por los rieles, de cenote en cenote.']);
    L.npc(33, 16, 24, ['Los truckitos de la Fundación no llevan turistas. Entran a la cueva del cerro... y salen pesados.']);
  },
};
