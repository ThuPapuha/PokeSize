// Sacbé 10 (Ruta Puuc): entre los cerros del Puuc, del Sacbé 9 a Uxmal. Tileset de la Ruta 113.
export default {
  n: 23, clave: 'sacbe-10', lugar: 'sacbe-10', nombre: 'Sacbé 10 (Ruta Puuc)', base: '0.28', ancho: 32, alto: 46, musica: 418,
  dibujar(L) {
    L.bordes(2);
    L.tierra(14, 0, 4, 10); L.tierra(6, 8, 12, 4); L.tierra(6, 8, 4, 16); L.tierra(6, 22, 18, 4); L.tierra(20, 22, 4, 14); L.tierra(14, 34, 10, 4); L.tierra(14, 34, 4, 12);
    L.salida('norte', 14, 4, 'sacbe-9');
    L.salida('sur', 14, 4, 'uxmal');
    L.hierba(20, 4, 10, 14); L.hierba(12, 14, 6, 6); L.hierba(2, 28, 10, 10); L.hierba(26, 26, 4, 12);
    L.arboles(2, 2, 4, 4); L.arboles(12, 26, 6, 6); L.arboles(2, 40, 10, 4); L.arboles(24, 40, 6, 4);
    L.escalon(10, 20, 8); L.escalon(2, 26, 4);
    L.cartel(18, 3, 'SACBÉ 10 · RUTA PUUC\nSur: Uxmal. Norte: Sacbé 9.');
    L.npc(16, 24, 25, ['"Puuc" quiere decir cerro. Aquí los mayas construyeron palacios con piedra labrada como encaje.']);
    L.npc(22, 38, 36, ['¡Encontré una piedra con un mascarón de Chaac! ...No, era una piedra.'], { mov: 'pasear', rx: 2, ry: 0 });
    // entrenadores del camino (te ven y te retan; su equipo sale de los Pokémon de la zona)
    L.entrenador(6, 16, 55, "MONTAÑERO Fermín", ["¡Los cerros del Puuc son mi casa!"], ["¡Me rodé cerro abajo!"], { dir: 4, vista: 3, n: 3 });
    L.entrenador(23, 29, 48, "CABALLERO Don Ramiro", ["Permítame un combate, joven."], ["Muy bien jugado."], { dir: 3, vista: 3, n: 2 });
    L.entrenador(17, 41, 5, "NINJA Tun", ["¡Estaba escondido en la piedra! ¿No me viste?"], ["¡Me descubriste... y me ganaste!"], { dir: 3, vista: 3, n: 3 });
  },
};
