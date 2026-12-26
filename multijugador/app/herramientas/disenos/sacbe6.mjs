// Sacbé 6 (Manglar): la Hacienda Yaxché (el instituto de la Ruta 119 por fuera; por dentro, la hacienda de la historia)
// entre henequenales y el manglar que baja a Celestún. Tileset de la Ruta 119.
export default {
  n: 19, clave: 'sacbe-6', lugar: 'sacbe-6', nombre: 'Sacbé 6 (Manglar)', base: '0.34', ancho: 44, alto: 36, musica: 402,
  dibujar(L) {
    L.bordes(2);
    L.tierra(0, 18, 44, 2);
    L.salida('este', 18, 2, 'sacbe-5');
    L.salida('oeste', 18, 2, 'celestun');
    L.edificio('0.34', 2, 26, 10, 8, 16, 4);
    L.tierra(19, 12, 3, 6);
    L.hierba(2, 2, 12, 14); L.hierba(28, 2, 12, 14); L.hierba(4, 22, 14, 10); L.hierba(26, 22, 14, 6);
    L.cenote(28, 29, 12, 5);
    L.arboles(20, 24, 4, 8);
    L.cartel(23, 13, 'HACIENDA YAXCHÉ\nRestaurada por la Fundación Sac-Nicté. Prohibido el paso a la bodega.');
    L.cartel(40, 17, 'SACBÉ 6 (MANGLAR)\nOeste: Celestún. Este: Sacbé 5.');
    L.npc(10, 20, 25, ['Trabajé en la hacienda veinte años. Desde que llegó la Fundación, de noche no dejan entrar a nadie.']);
    L.npc(34, 26, 34, ['En el manglar anidan los flamencos... y últimamente, gente con redes que no son de pescar.'], { mov: 'pasear', rx: 3, ry: 0 });
    // entrenadores del camino (te ven y te retan; su equipo sale de los Pokémon de la zona)
    L.entrenador(8, 17, 50, "PESCADOR Ek", ["¡Aquí en el manglar pican puros Pokémon fuertes!"], ["Se me fue el pez gordo..."], { dir: 1, vista: 2, n: 2 });
    L.entrenador(30, 20, 40, "MÍSTICA Ixchel", ["Los espíritus del manglar me dijeron que vendrías..."], ["Eso no me lo dijeron."], { dir: 2, vista: 2, n: 3 });
    L.entrenador(24, 17, 32, "CAMPISTA Lupita", ["¡Vine a ver flamencos y encontré una pelea!"], ["¡Los flamencos se espantaron!"], { dir: 1, vista: 2, n: 2 });
  },
};
