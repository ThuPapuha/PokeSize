// Sacbé 7: de Kanasín a Izamal, con la Guardería Pokémon del camino. Tileset de la Ruta 117.
export default {
  n: 15, clave: 'sacbe-7', lugar: 'sacbe-7', nombre: 'Sacbé 7', base: '0.32', ancho: 50, alto: 22, musica: 360,
  dibujar(L) {
    L.bordes(2);
    L.tierra(0, 12, 16, 2); L.tierra(14, 6, 2, 8); L.tierra(14, 6, 20, 2); L.tierra(32, 6, 2, 10); L.tierra(32, 14, 18, 2);
    L.salida('oeste', 12, 2, 'kanasin');
    L.salida('este', 14, 2, 'izamal');
    L.edificio('0.32', 50, 2, 4, 4, 22, 2);
    L.hierba(2, 2, 6, 6); L.hierba(18, 10, 12, 8); L.hierba(36, 2, 10, 10); L.hierba(2, 15, 10, 5);
    L.cenote(9, 3, 5, 4);
    L.arboles(16, 16, 2, 4); L.arboles(40, 18, 6, 2); L.arboles(26, 2, 4, 2);
    L.flores(20, 8, 4); L.flores(28, 8, 4);
    L.cartel(18, 5, 'GUARDERÍA POKÉMON\nCuidamos a su Pokémon mientras usted viaja.');
    L.cartel(3, 11, 'SACBÉ 7\nEste: Izamal. Oeste: Kanasín.');
    L.npc(24, 13, 23, ['Los de la Guardería son de confianza. No como esa "Fundación" que se ofrece a cuidar Pokémon gratis...']);
    L.npc(40, 13, 32, ['¡Allá se ven las casas amarillas de Izamal!'], { mov: 'pasear', rx: 3, ry: 0 });
    // entrenadores del camino (te ven y te retan; su equipo sale de los Pokémon de la zona)
    L.entrenador(8, 11, 35, "JOVEN Chan", ["¡Vas a Izamal? Primero pasa por mí."], ["¡Pasa, pasa!"], { dir: 1, vista: 2, n: 2 });
    L.entrenador(24, 8, 7, "NIÑO Toño", ["¡Mi papá me dijo que nunca pierda! ¡A ver!"], ["¡No le digas a mi papá!"], { dir: 2, vista: 2, n: 2 });
    L.entrenador(40, 16, 8, "NIÑA Yaretzi", ["¡Mis Pokémon y yo somos las mejores amigas!"], ["¡Seguimos siendo amigas!"], { dir: 2, vista: 2, n: 3 });
  },
};
