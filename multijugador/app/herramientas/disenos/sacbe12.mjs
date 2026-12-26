// Sacbé 12 (Tierra del Impacto): tierra quemada al este de Chicxulub. Aquí sale el Anillo de Cenotes (la cueva de la
// ROM) y se estacionan los truckitos de la Xtabay. Tileset de la Ruta 114.
export default {
  n: 14, clave: 'sacbe-12', lugar: 'sacbe-12', nombre: 'Sacbé 12 (Tierra del Impacto)', base: '0.29', ancho: 40, alto: 30, musica: 418,
  dibujar(L) {
    L.bordes(2);
    L.salida('oeste', 14, 2, 'chicxulub');
    L.tierra(0, 14, 32, 2); L.tierra(30, 10, 2, 4);
    // la boca del Anillo de Cenotes
    L.edificio('0.29', 5, 60, 7, 5, 28, 6, { a: '24.0@anillo', w: 0 });
    L.hierba(4, 4, 10, 8); L.hierba(16, 18, 14, 8); L.hierba(32, 18, 6, 8);
    L.arboles(16, 4, 6, 6); L.arboles(2, 20, 10, 8);
    L.cenote(22, 6, 4, 4);
    L.cartel(6, 13, 'SACBÉ 12 · TIERRA DEL IMPACTO\nAquí cayó el cielo hace 66 millones de años.');
    L.npc(24, 16, 40, ['Los truckitos entran y salen de esa cueva toda la noche. Dicen que por dentro llega hasta Cuzamá.']);
    L.npc(12, 17, 25, ['Esta tierra no es como la de Mérida: es roca que se derritió con el impacto.'], { mov: 'pasear', rx: 2, ry: 0 });
    // entrenadores del camino (te ven y te retan; su equipo sale de los Pokémon de la zona)
    L.entrenador(10, 13, 52, "ATLETA Nayeli", ["¡Corro sobre la tierra del impacto todos los días!"], ["¡Me quedé sin aire!"], { dir: 1, vista: 2, n: 3 });
    L.entrenador(20, 16, 40, "MÍSTICA Sac Nicté", ["La roca derretida guarda energía... ¡siéntela!"], ["La energía no estaba de mi lado."], { dir: 2, vista: 2, n: 3 });
    L.entrenador(28, 13, 44, "KARATECA Balam", ["¡Rompo rocas del cráter con las manos!"], ["¡Esta no la pude romper!"], { dir: 1, vista: 2, n: 3 });
  },
};
