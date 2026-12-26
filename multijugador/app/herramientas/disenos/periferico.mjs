// Periférico: el anillo que rodea Mérida; de él salen el Sacbé 1 (norte) y la avenida a Montejo (sur), y sigue a
// Kanasín (este). Tileset de Ciudad Calagua, con el adoquín de sus calles.
export default {
  n: 3, clave: 'periferico', lugar: 'periferico', nombre: 'Periférico', base: '0.5', ancho: 64, alto: 24, musica: 401,
  dibujar(L) {
    const W = 64, H = 24;
    L.arboles(0, 0, W, 2); L.arboles(0, H - 2, W, 2);
    L.hierba(4, 3, 12, 6); L.hierba(18, 14, 10, 6); L.hierba(36, 3, 12, 6); L.hierba(38, 15, 8, 5); L.hierba(56, 3, 6, 5);
    L.arboles(16, 2, 4, 4); L.arboles(24, 4, 4, 4); L.arboles(48, 2, 4, 6);
    L.arboles(0, 14, 6, 8); L.arboles(10, 18, 6, 4); L.arboles(30, 16, 6, 6); L.arboles(46, 16, 4, 6); L.arboles(58, 16, 6, 6);
    L.arboles(60, 2, 4, 8); L.arboles(0, 2, 2, 8);
    // el anillo y sus ramales
    L.adoquin(0, 11, W, 2);
    L.adoquin(30, 0, 4, 11);
    L.adoquin(50, 13, 4, 11);
    L.salida('oeste', 11, 2, 'las-americas');
    L.salida('este', 11, 2, 'kanasin');
    L.salida('norte', 30, 4, 'sacbe-1');
    L.salida('sur', 50, 4, 'montejo');
    L.escalon(6, 15, 11);
    L.cenote(54, 15, 3, 3);
    L.cartel(29, 9, 'PERIFÉRICO · SALIDA NORTE\nSacbé 1 a Dzibilchaltún y Progreso.');
    L.cartel(54, 14, 'PERIFÉRICO · SALIDA SUR\nAvenida a Paseo de Montejo.');
    L.cartel(2, 10, 'PERIFÉRICO DE MÉRIDA\nEste: Kanasín. Oeste: Las Américas.');
    L.flores(18, 9, 4); L.flores(40, 13, 4);
    L.npc(42, 10, 33, ['Por el Periférico pasan tráileres a todas horas... Anoche uno iba lleno de pacas de henequén, ¡y las pacas se MOVÍAN!']);
    L.npc(22, 13, 36, ['¡Atrapé un Pokémon en la hierba del Periférico! Bueno, casi... se me escapó.'], { mov: 'pasear', rx: 3, ry: 0 });
    // entrenadores del camino (desde el capítulo 0; niveles de esta ruta en historia/entrenadores.json)
    L.entrenador(8, 14, 35, 'JOVEN Chucho', ['¡Ey! ¡En el Periférico se pelea antes de pasar!'], ['Ya, ya, pásale.'], { dir: 2, vista: 4, n: 1 });
    L.entrenador(34, 9, 10, 'CHICA Sayil', ['¡Llevo una hora esperando el camión! Mientras llega, ¿una pelea?'], ['Ni el camión ni la victoria llegan...'], { dir: 1, vista: 4, n: 2 });
    L.entrenador(46, 9, 56, 'CICLISTA Lalo', ['¡Le doy la vuelta entera al Periférico en bici! ¿Me sigues el paso?'], ['¡Se me ponchó la llanta... y el orgullo!'], { dir: 1, vista: 4, n: 2 });
  },
};
