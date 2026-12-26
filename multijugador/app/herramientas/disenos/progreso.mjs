// Puerto Progreso: playa, el muelle más largo del Golfo y la terminal del barco La Ceiba (donde la Xtabay embarca lo
// que roba). El Gimnasio El Faro está junto a la playa. Tileset de Ciudad Portual.
export default {
  n: 11, clave: 'progreso', lugar: 'progreso', nombre: 'Puerto Progreso', base: '0.1', ancho: 48, alto: 40, musica: 433,
  dibujar(L) {
    const W = 48, H = 40, PISO = L.muestra('0.1', 20, 13);
    L.llenar(0, 0, W, H, PISO);
    L.mar(0, 0, W, 8);
    L.arena(0, 8, W, 4);
    // el muelle (se mete al mar) y la terminal del barco
    L.llenar(22, 1, 2, 7, PISO, 9); L.arena(22, 8, 2, 4); L.llenar(22, 8, 2, 4, PISO, 9);
    L.edificio('0.1', 25, 7, 7, 6, 30, 12);
    L.arboles(0, 12, 2, H - 12); L.arboles(W - 2, 12, 2, H - 12); L.arboles(0, H - 2, W, 2);
    L.salida('sur', 10, 4, 'sacbe-2');
    L.salida('este', 22, 2, 'sacbe-3');
    L.llenar(10, H - 2, 4, 2, PISO, 9); L.llenar(W - 2, 22, 2, 2, PISO, 9);
    // el Gimnasio El Faro, el astillero, Centro Pokémon y tienda
    L.edificio('0.1', 27, 22, 8, 5, 4, 13, { a: '15.0@gym-progreso', w: 0 });
    L.edificio('0.1', 24, 32, 8, 7, 36, 26);
    L.centro(16, 14, 'progreso');
    L.tienda(21, 14, 'progreso');
    // jardines del malecón
    L.libre(2, 26, 10, 10); L.arboles(2, 26, 2, 2); L.arboles(6, 30, 2, 2); L.arboles(2, 34, 4, 2); L.flores(8, 26, 4); L.cenote(8, 32, 4, 3);
    L.libre(20, 26, 12, 4); L.flores(20, 26, 12); L.arboles(22, 28, 2, 2); L.arboles(28, 28, 2, 2);
    L.cartel(20, 12, 'MALECÓN DE PROGRESO\nEl muelle más largo del Golfo: ¡casi siete kilómetros mar adentro!');
    L.cartel(29, 18, 'TERMINAL MARÍTIMA\nBarco La Ceiba. Carga y pasaje.');
    L.cartel(12, 19, 'GIMNASIO DE PROGRESO · EL FARO\nLíder: [LÍDER 4].');
    L.cartel(15, 36, 'PARADERO DE COLECTIVOS · Puerto Progreso');
    L.npc(10, 9, 42, ['¡El agua está tibiecita! Pero no te metas sin un Pokémon que nade.'], { mov: 'pasear', rx: 3, ry: 0 });
    L.npc(26, 10, 21, ['Llevo cuarenta años pescando en el muelle. Nunca había visto tantas cajas subir al La Ceiba de noche...']);
    L.npc(40, 20, 48, ['Los astilleros arreglan lanchas para ir al Arrecife Alacranes. Pero hoy no sale nadie: hay mal tiempo.']);
    L.npc(26, 31, 34, ['¡Una marquesita y un refresco de cola frente al mar! Así se vive en Progreso.']);
  },
};
