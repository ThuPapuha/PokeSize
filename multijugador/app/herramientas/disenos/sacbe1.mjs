// Sacbé 1: el camino blanco del Periférico a Dzibilchaltún, entre cerros con las dos bocas del Túnel del Sacbé 1
// (el túnel de la ROM: su otra salida está en Dzibilchaltún). Tileset de la Ruta 116.
export default {
  n: 8, clave: 'sacbe-1', lugar: 'sacbe-1', nombre: 'Sacbé 1', base: '0.31', ancho: 32, alto: 50, musica: 401,
  dibujar(L) {
    L.bordes(2);
    L.tierra(14, 42, 4, 8); L.tierra(6, 38, 12, 4); L.tierra(6, 24, 4, 14); L.tierra(6, 20, 20, 4); L.tierra(22, 6, 4, 14);
    L.tierra(14, 2, 12, 4); L.tierra(14, 0, 4, 2);
    L.salida('sur', 14, 4, 'periferico');
    L.salida('norte', 14, 4, 'dzibilchaltun');
    // las bocas del túnel, en los cerros
    L.edificio('0.31', 44, 4, 8, 6, 9, 7);
    L.tierra(10, 13, 12, 2);
    L.edificio('0.31', 62, 7, 7, 5, 20, 29);
    L.tierra(22, 34, 2, 4); L.tierra(18, 38, 8, 2);
    // la casa del que cuida el túnel
    L.edificio('0.31', 36, 5, 5, 4, 24, 42);
    L.tierra(18, 46, 10, 2);
    L.hierba(10, 24, 10, 6); L.hierba(26, 8, 4, 10); L.hierba(2, 26, 4, 10); L.hierba(26, 22, 4, 6);
    L.arboles(2, 42, 10, 6); L.arboles(10, 30, 8, 6); L.arboles(2, 2, 6, 4); L.arboles(26, 30, 4, 6);
    L.escalon(10, 22, 4);
    L.cartel(12, 46, 'SACBÉ 1\nNorte: Dzibilchaltún. Sur: Periférico de Mérida.');
    L.cartel(9, 15, 'TÚNEL DEL SACBÉ 1\nLo cavaron para llevar piedra blanca a Mérida. Sale cerca de Dzibilchaltún.');
    L.npc(12, 16, 25, ['Por este túnel pasaban carretas con piedra para los sacbés, los caminos blancos de los mayas.']);
    L.npc(16, 26, 32, ['¡Esta hierba está llena de Pokémon que nunca había visto en Mérida!'], { mov: 'pasear', rx: 2, ry: 1 });
    L.npc(20, 21, 31, ['Hay gente rara de traje blanco revisando las cuevas. Dicen que buscan "cenotes que conecten".']);
    // entrenadores del camino (te ven y te retan; su equipo sale de los Pokémon de la zona)
    L.entrenador(6, 30, 35, "JOVEN Balam", ["¡Eh, tú! ¡Los que caminan por el sacbé tienen que pelear conmigo!"], ["¡Uf! El sacbé es tuyo."], { dir: 4, vista: 3, n: 2 });
    L.entrenador(25, 14, 55, "MONTAÑERO Chuy", ["¡Subí estos cerros mil veces! ¿Tus Pokémon aguantan una pelea?"], ["Me cansé más que subiendo el cerro..."], { dir: 3, vista: 3, n: 3 });
    L.entrenador(16, 20, 32, "CAMPISTA Nicté", ["¡Acampé aquí para entrenar! Prueba qué tan fuerte me puse."], ["¡Ay! Tendré que acampar otra semana."], { dir: 1, vista: 3, n: 2 });
  },
};
