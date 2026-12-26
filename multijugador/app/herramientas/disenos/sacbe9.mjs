// Sacbé 9: al sur de Esperanza, entre cerros y aguadas; se abre a Cuzamá (este) y a la Ruta Puuc (sur).
export default {
  n: 21, clave: 'sacbe-9', lugar: 'sacbe-9', nombre: 'Sacbé 9', base: '0.26', ancho: 36, alto: 44, musica: 360,
  dibujar(L) {
    L.bordes(2);
    L.tierra(16, 0, 4, 12); L.tierra(8, 10, 12, 4); L.tierra(8, 10, 4, 14); L.tierra(8, 20, 28, 2); L.tierra(22, 20, 4, 24);
    L.salida('norte', 16, 4, 'esperanza');
    L.salida('este', 20, 2, 'cuzama');
    L.salida('sur', 22, 4, 'sacbe-10');
    L.hierba(22, 4, 10, 12); L.hierba(2, 26, 12, 8); L.hierba(28, 26, 6, 12); L.hierba(12, 36, 8, 6);
    L.arboles(2, 2, 10, 6); L.arboles(14, 24, 6, 8); L.arboles(2, 36, 8, 6);
    L.cenote(2, 14, 5, 5); L.cenote(28, 10, 4, 4);
    L.escalon(12, 18, 6);
    L.cartel(21, 23, 'SACBÉ 9\nEste: Cuzamá. Sur: Ruta Puuc y Uxmal. Norte: Esperanza.');
    L.npc(14, 12, 33, ['Por aquí pasan los truckitos de Cuzamá... los de verdad, los que llevan turistas a los cenotes. Creo.']);
    L.npc(26, 30, 32, ['¡Los cerros del Puuc ya se ven desde aquí! Uxmal está detrás.'], { mov: 'pasear', rx: 0, ry: 3 });
    // entrenadores del camino (te ven y te retan; su equipo sale de los Pokémon de la zona)
    L.entrenador(19, 5, 15, "NIÑO RICO Iván", ["¡Mis Pokémon son más caros que los tuyos!"], ["¡Mi papá me va a comprar otros!"], { dir: 3, vista: 3, n: 2 });
    L.entrenador(30, 19, 45, "DAMA Xóchitl", ["¿Un duelo? Encantada."], ["Qué falta de elegancia... la mía."], { dir: 1, vista: 2, n: 2 });
    L.entrenador(25, 32, 37, "PSÍQUICO Kukul", ["Ya sabía que vendrías. Y sé que perderás."], ["Eso no lo vi venir."], { dir: 3, vista: 3, n: 3 });
  },
};
