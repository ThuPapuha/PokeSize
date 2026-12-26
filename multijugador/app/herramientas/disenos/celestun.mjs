// Celestún: el pueblo de la ría, con casas en los árboles del manglar (las de Ciudad Arborada), la playa y el Gimnasio
// Torre del manglar. Sale al Sacbé 6 (este). Tileset de Ciudad Arborada.
export default {
  n: 20, clave: 'celestun', lugar: 'celestun', nombre: 'Celestún', base: '0.4', ancho: 44, alto: 30, musica: 382,
  dibujar(L) {
    const W = 44, H = 30;
    L.arena(0, 0, 12, H);
    L.mar(0, 0, 6, H);
    L.arboles(12, 0, W - 12, 2); L.arboles(12, H - 2, W - 12, 2); L.arboles(W - 2, 0, 2, H);
    L.tierra(10, 14, 34, 2);
    L.salida('este', 14, 2, 'sacbe-6');
    // casas del manglar y el gimnasio
    L.edificio('0.4', 8, 0, 6, 6, 14, 3);
    L.edificio('0.4', 23, 0, 6, 6, 28, 3);
    L.edificio('0.4', 35, 10, 5, 6, 34, 18);
    L.edificio('0.4', 19, 7, 6, 5, 21, 19);
    L.tierra(23, 16, 2, 3);
    L.centro(14, 18, 'celestun');
    L.tienda(15, 24, 'celestun');
    L.tierra(15, 22, 2, 2);
    L.hierba(36, 2, 6, 10); L.hierba(28, 24, 4, 4);
    L.flores(20, 10, 6);
    L.cartel(12, 13, 'CELESTÚN\nTierra de flamencos. Este: Sacbé 6.');
    L.cartel(26, 17, 'GIMNASIO DE CELESTÚN · TORRE DEL MANGLAR\nLíder: [LÍDER 5].');
    L.cartel(9, 18, 'PARADERO DE COLECTIVOS · Celestún');
    L.npc(8, 10, 42, ['¡En la ría hay miles de flamencos rosas! Son rosas por lo que comen, ¿sabías?'], { mov: 'pasear', rx: 1, ry: 3 });
    L.npc(30, 12, 21, ['Los lancheros dicen que vieron un barco sin luces saliendo de la ría. Rumbo a Progreso.']);
    L.npc(38, 22, 12, ['¡Mi casa está en un árbol! Cuando sube la marea parece que flota.']);
  },
};
