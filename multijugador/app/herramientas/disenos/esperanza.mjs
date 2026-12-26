// Esperanza: el barrio del mercado (los puestos de Ciudad Portual) y de la Arena del barrio (gimnasio de lucha). Del
// Centro (norte) baja al Sacbé 9 (sur). Tileset de Ciudad Portual.
export default {
  n: 7, clave: 'esperanza', lugar: 'esperanza', nombre: 'Esperanza', base: '0.1', ancho: 40, alto: 40, musica: 408,
  dibujar(L) {
    const W = 40, H = 40;
    L.llenar(0, 0, W, H, L.muestra('0.1', 20, 13));
    L.bordes(2);
    L.salida('norte', 19, 2, 'centro');
    L.salida('sur', 18, 4, 'sacbe-9');
    L.llenar(19, 0, 2, 2, L.muestra('0.1', 20, 13)); L.llenar(18, H - 2, 4, 2, L.muestra('0.1', 20, 13));
    // la Arena del barrio (gimnasio), casas, Centro Pokémon y tienda
    L.edificio('0.1', 7, 8, 7, 5, 26, 3, { a: '3.3@gym-esperanza', w: 0 });
    L.edificio('0.1', 4, 16, 4, 4, 4, 4);
    L.edificio('0.1', 2, 22, 5, 5, 10, 3);
    L.centro(30, 12, 'esperanza');
    L.tienda(24, 12, 'esperanza');
    // el mercado: los puestos y la nave (por dentro, el mercado de la historia)
    L.edificio('0.1', 2, 39, 13, 13, 3, 22);
    L.edificio('0.1', 20, 41, 10, 4, 24, 24, { a: '11.0', w: 0, de: ['0.3#5', '0.3#6'] });
    // jardines
    L.libre(4, 12, 6, 6); L.arboles(4, 12, 2, 2); L.arboles(8, 14, 2, 2); L.flores(6, 12, 2);
    L.libre(26, 30, 10, 6); L.arboles(26, 30, 2, 2); L.arboles(32, 32, 2, 2); L.flores(28, 34, 6); L.cenote(29, 30, 3, 3);
    L.cartel(16, 9, 'ESPERANZA\nNorte: Centro. Sur: Sacbé 9 a Cuzamá y Uxmal.');
    L.cartel(22, 20, 'PARADERO DE COLECTIVOS · Esperanza');
    L.cartel(33, 8, 'GIMNASIO DE ESPERANZA · ARENA DEL BARRIO\nLíder: [LÍDER 3]. ¡Aquí se pelea con el corazón!');
    L.cartel(23, 27, 'MERCADO DE ESPERANZA\nFrutas, cochinita y de todo un poco.');
    L.npc(9, 26, 24, ['¡Lleve su naranja agria, su achiote, su chile habanero! ...¿No? ¿Y un Pokémon? No, eso no vendemos. Ya no.']);
    L.npc(14, 31, 17, ['Desde que la Fundación "ayuda" al mercado, cada semana hay menos Pokémon en el barrio.']);
    L.npc(36, 22, 31, ['En la Arena del barrio se pelea a puño limpio... bueno, a puño de Pokémon.'], { mov: 'pasear', rx: 1, ry: 2 });
  },
};
