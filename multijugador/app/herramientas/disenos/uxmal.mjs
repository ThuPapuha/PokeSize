// Uxmal: la ciudad del Puuc, con el Gimnasio Casa del Adivino (por dentro, el de la ROM de Ciudad Algaria). Sale al
// Sacbé 10 (norte). Tileset de Pueblo Pardal.
export default {
  n: 24, clave: 'uxmal', lugar: 'uxmal', nombre: 'Uxmal', base: '0.13', ancho: 40, alto: 32, musica: 437,
  dibujar(L) {
    const W = 40, H = 32, SUELO = L.muestra('0.13', 10, 9), CAMINO = L.muestra('0.13', 8, 9);
    L.llenar(0, 0, W, H, SUELO);
    L.bordes(2);
    L.salida('norte', 18, 4, 'sacbe-10');
    L.llenar(18, 0, 4, 18, CAMINO, 9); L.llenar(4, 16, 32, 2, CAMINO, 9);
    // la Casa del Adivino (gimnasio), casas, Centro Pokémon y tienda
    L.edificio('0.13', 5, 3, 6, 5, 25, 4, { a: '14.0@gym-uxmal', w: 0 });
    L.llenar(27, 9, 2, 7, CAMINO, 9);
    L.edificio('0.13', 0, 2, 4, 5, 5, 4);
    L.llenar(5, 9, 2, 7, CAMINO, 9);
    L.edificio('0.13', 5, 13, 4, 5, 11, 4);
    L.llenar(12, 9, 2, 7, CAMINO, 9);
    L.centro(8, 20, 'uxmal');
    L.tienda(28, 20, 'uxmal');
    L.llenar(9, 18, 2, 2, CAMINO, 9); L.llenar(29, 18, 2, 2, CAMINO, 9);
    // el cuadrángulo de las monjas: explanada con su aljibe
    L.cenote(16, 21, 8, 6);
    L.arboles(2, 24, 4, 4); L.arboles(34, 24, 4, 4); L.arboles(14, 2, 2, 2); L.arboles(34, 2, 4, 2);
    L.cartel(24, 10, 'GIMNASIO DE UXMAL · CASA DEL ADIVINO\nLíder: [LÍDER 7]. Dicen que la levantó un enano en una sola noche.');
    L.cartel(17, 15, 'UXMAL\n"Construida tres veces". Norte: Ruta Puuc.');
    L.cartel(14, 19, 'PARADERO DE COLECTIVOS · Uxmal');
    L.npc(20, 28, 21, ['El Cuadrángulo de las Monjas tiene serpientes talladas que se muerden la cola. Como un anillo...']);
    L.npc(31, 13, 22, ['Esa gente de blanco se metió a la Casa del Adivino de noche. El líder del gimnasio los sacó a escobazos.']);
    L.npc(16, 10, 9, ['¡Llueve poquito en el Puuc! Por eso los mayas hacían aljibes para guardar el agua.'], { mov: 'pasear', rx: 1, ry: 2 });
  },
};
