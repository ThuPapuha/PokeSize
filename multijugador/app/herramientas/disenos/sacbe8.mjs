// Sacbé 8: la selva de Izamal a Chichén Itzá. Al final, el paradero de la combi y la entrada de piedra al Templo de
// los Guerreros (de ahí se sale a la Gran Explanada). Tileset de la Ruta 120.
export default {
  n: 17, clave: 'sacbe-8', lugar: 'sacbe-8', nombre: 'Sacbé 8', base: '0.35', ancho: 52, alto: 24, musica: 361,
  dibujar(L) {
    L.bordes(2);
    L.tierra(0, 10, 12, 2); L.tierra(10, 10, 2, 8); L.tierra(10, 16, 18, 2); L.tierra(26, 8, 2, 10); L.tierra(26, 8, 18, 2); L.tierra(42, 8, 3, 4);
    L.salida('oeste', 10, 2, 'izamal');
    // la entrada a Chichén Itzá: el Templo de los Guerreros (cuyas salidas en la ROM iban a la Ruta 122)
    L.edificio('0.35', 17, 20, 5, 4, 42, 4, { a: '24.15', w: 0, de: '0.37#0' });
    L.hierba(2, 2, 8, 7); L.hierba(14, 4, 10, 10); L.hierba(30, 12, 12, 8); L.hierba(2, 14, 6, 6);
    L.arboles(14, 18, 10, 4); L.arboles(30, 2, 10, 4); L.arboles(46, 12, 4, 8);
    L.cenote(38, 13, 5, 4);
    L.cartel(38, 10, 'PARADERO DE LA COMBI\nSacbé 8 · rumbo a Chichén Itzá.');
    L.cartel(41, 12, 'CHICHÉN ITZÁ\nEntrada por el Templo de los Guerreros.');
    L.cartel(2, 9, 'SACBÉ 8\nEste: Chichén Itzá. Oeste: Izamal.');
    L.npc(20, 17, 33, ['La selva se cierra cada año más sobre el sacbé. Los mayas lo hicieron tan bien que todavía se ve.']);
    L.npc(36, 9, 25, ['Unos hombres de blanco me compraron todas las fotos de Chichén Itzá. Querían ver la cima de El Castillo...']);
    // entrenadores del camino (te ven y te retan; su equipo sale de los Pokémon de la zona)
    L.entrenador(5, 12, 44, "KARATECA Bruno", ["¡Hu! ¡Ha! ¡Entreno en la selva con mis Pokémon!"], ["¡Necesito más entrenamiento!"], { dir: 2, vista: 2, n: 3 });
    L.entrenador(18, 18, 39, "MANIACO Ruy", ["¡Las ruinas esconden secretos... y Pokémon!"], ["¡Qué secreto tan doloroso!"], { dir: 2, vista: 2, n: 2 });
    L.entrenador(35, 10, 21, "EXPERTA Doña Ofe", ["¡Llevo cuarenta años en estos caminos, mijo!"], ["Ya me tocaba perder una vez."], { dir: 2, vista: 2, n: 3 });
  },
};
