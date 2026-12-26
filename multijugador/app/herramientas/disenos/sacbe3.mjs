// Sacbé 3 (Costera): la playa de Progreso a Chicxulub, con la casa de playa y rocas en el mar. Tileset de la Ruta 109.
export default {
  n: 12, clave: 'sacbe-3', lugar: 'sacbe-3', nombre: 'Sacbé 3 (Costera)', base: '0.24', ancho: 50, alto: 24, musica: 401,
  dibujar(L) {
    const W = 50, H = 24;
    L.arena(0, 0, W, H);
    L.mar(0, 17, W, 7);
    L.mar(30, 15, 8, 2); L.mar(31, 14, 6, 1);
    L.arboles(0, 0, W, 2);
    L.salida('oeste', 6, 2, 'progreso');
    L.salida('este', 6, 2, 'chicxulub');
    L.edificio('0.24', 10, 2, 5, 4, 20, 2);
    for (const [x, y] of [[6, 19], [16, 20], [40, 19], [26, 21], [46, 21]]) L.piezas(x, y, [[0x175, 0x176], [0x17d, 0x17e]]);
    L.hierba(4, 10, 8, 4); L.hierba(40, 9, 6, 5);
    L.cartel(3, 5, 'SACBÉ 3 (COSTERA)\nOeste: Progreso. Este: Chicxulub.');
    L.cartel(26, 6, 'CASA DE PLAYA\nRefrescos y descanso para entrenadores.');
    L.npc(14, 12, 42, ['¡Desde aquí se ve el borde del cráter de Chicxulub! Bueno, se vería si fuera de día... y si supiera dónde.']);
    L.npc(34, 10, 34, ['Dicen que el meteorito cayó justo aquí enfrente. Los cenotes de la península forman un anillo alrededor.']);
    L.npc(44, 13, 11, ['¡Un Wingull se llevó mi torta de cochinita!'], { mov: 'pasear', rx: 2, ry: 1 });
    // entrenadores del camino (te ven y te retan; su equipo sale de los Pokémon de la zona)
    L.entrenador(19, 4, 54, "FLOTADOR Pepe", ["¡Con mi flotador soy invencible!"], ["¡Se me ponchó el flotador!"], { dir: 1, vista: 4, n: 2 });
    L.entrenador(30, 10, 43, "NADADORA Zazil", ["¡Nado del Progreso a Chicxulub todos los días! Y peleo."], ["Necesito nadar más..."], { dir: 2, vista: 4, n: 2 });
    L.entrenador(40, 5, 49, "MARINERO Tavo", ["¡Ahoy! ¡Un marinero nunca rechaza una pelea!"], ["¡Hombre al agua!"], { dir: 1, vista: 4, n: 3 });
  },
};
