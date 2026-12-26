// Izamal, la ciudad amarilla: el Gimnasio del Convento (tipo eléctrico, el de Ciudad Malvalona por dentro) y las
// casas de colores. Del Sacbé 7 (oeste) sigue al Sacbé 8 (este). Tileset de Ciudad Malvalona.
export default {
  n: 16, clave: 'izamal', lugar: 'izamal', nombre: 'Izamal', base: '0.2', ancho: 40, alto: 30, musica: 399,
  dibujar(L) {
    L.bordes(2);
    L.tierra(0, 14, 40, 2);
    L.salida('oeste', 14, 2, 'sacbe-7');
    L.salida('este', 14, 2, 'sacbe-8');
    L.edificio('0.2', 5, 1, 6, 5, 17, 4);
    L.tierra(19, 9, 3, 5);
    L.edificio('0.2', 34, 2, 5, 4, 4, 4);
    L.edificio('0.2', 18, 11, 4, 4, 9, 10);
    L.edificio('0.2', 31, 11, 4, 4, 26, 10);
    L.centro(11, 3, 'izamal');
    L.tierra(12, 7, 2, 3);
    L.tienda(32, 10, 'izamal');
    L.tierra(5, 8, 2, 6);
    // el atrio del convento y la plaza
    L.edificio('0.2', 36, 11, 4, 4, 17, 19);
    L.flores(15, 18, 2, 6); L.flores(21, 18, 2, 6);
    L.cenote(28, 20, 6, 5);
    L.arboles(4, 18, 2, 2); L.arboles(8, 22, 2, 2); L.arboles(4, 24, 2, 2); L.arboles(34, 18, 2, 2);
    L.flores(24, 9, 6); L.flores(4, 16, 4);
    L.cartel(23, 8, 'GIMNASIO DE IZAMAL · EL CONVENTO\nLíder: [LÍDER 6]. La luz de la ciudad amarilla.');
    L.cartel(10, 16, 'PARADERO DE COLECTIVOS · Izamal');
    L.cartel(16, 24, 'IZAMAL, LA CIUDAD AMARILLA\nSus casas se pintan de amarillo para recibir al sol.');
    L.npc(12, 20, 20, ['Toda la ciudad es amarilla... menos las camionetas negras que llegaron a la central eléctrica.']);
    L.npc(31, 17, 21, ['El convento se construyó sobre una pirámide maya. Abajo todavía hay pasadizos.']);
    L.npc(24, 26, 10, ['¡Mi Pikachu brilla más aquí! Bueno, no tengo Pikachu. Pero si tuviera...'], { mov: 'pasear', rx: 2, ry: 1 });
  },
};
