// Las Américas: colonia del norte de Mérida donde empieza todo. Tu casa, la de [RIVAL] y el Gran Museo del Mundo Maya
// (con el laboratorio de [PROFESOR/A]). Calles de adoquín al Circuito Colonias (oeste), al Periférico (este) y al
// Centro (sur). Tileset de Ciudad Calagua (0.5).
export default {
  n: 0, clave: 'las-americas', lugar: 'las-americas', nombre: 'Las Américas', base: '0.5', ancho: 44, alto: 34, musica: 405,
  dibujar(L) {
    const W = 44, H = 34;
    L.arboles(0, 0, W, 2); L.arboles(0, 0, 4, H); L.arboles(W - 4, 0, 4, H); L.arboles(0, H - 2, W, 2);
    // el Gran Museo (sus dos puertas llevan al museo de la ROM con el laboratorio) sobre su explanada
    L.arboles(4, 2, 12, 6); L.arboles(30, 2, 10, 6);
    L.edificio('0.5', 5, 0, 14, 9, 15, 1, { a: '1.4', w: 0, de: '0.9#2' });
    // avenidas
    L.adoquin(0, 18, W, 2);
    L.adoquin(20, 10, 4, H - 10);
    L.adoquin(8, 12, 2, 6); L.adoquin(34, 12, 2, 6);
    L.salida('oeste', 18, 2, 'circuito-colonias');
    L.salida('este', 18, 2, 'periferico');
    L.salida('sur', 20, 4, 'centro');
    // tu casa y la de [RIVAL] (por dentro, las de la ROM), y dos de vecinos
    L.edificio('0.5', 35, 3, 4, 4, 7, 8, { a: '1.0', w: 1, de: '0.9#1' });
    L.edificio('0.5', 41, 3, 4, 4, 33, 8, { a: '1.2', w: 1, de: '0.9#0' });
    L.edificio('0.5', 11, 11, 4, 4, 7, 22);
    L.edificio('0.5', 37, 11, 5, 4, 33, 22, { saltar: [0x001] });
    L.pon(11, 11, 0x003, 9); L.pon(32, 11, 0x003, 9); // buzones
    L.centro(25, 13, 'americas');
    L.tienda(15, 13, 'americas');
    // parque con su cenote
    L.flores(26, 23, 6); L.flores(26, 27, 6);
    L.arboles(26, 24, 2, 2); L.arboles(30, 24, 2, 2);
    L.cenote(11, 25, 5, 4);
    L.flores(5, 28, 4); L.flores(5, 14, 2); L.flores(38, 14, 2);
    // paradero de colectivos (el chofer lo pone historia/mundo.json)
    L.cartel(11, 16, 'PARADERO DE COLECTIVOS · Las Américas\nRutas a Chenkú, Montejo, Esperanza y más allá.');
    L.cartel(24, 20, 'LAS AMÉRICAS\nAl norte: Gran Museo del Mundo Maya. Oeste: Circuito Colonias. Este: Periférico. Sur: Centro.');
    L.cartel(19, 9, 'GRAN MUSEO DEL MUNDO MAYA\nExposición especial: el meteorito de Chicxulub. Donativo de la Fundación Sac-Nicté.');
    L.npc(18, 23, 8, ['¡El Gran Museo tiene laboratorio Pokémon! Ahí empiezan todos los entrenadores de Mérida.'], { mov: 'pasear', rx: 2, ry: 1 });
    L.npc(30, 21, 21, ['En mis tiempos el colectivo costaba un peso... Ahora con la Liga de Dzibilchaltún todo mundo quiere viajar.']);
    L.npc(16, 28, 11, ['¡El cenote del parque es chiquito, pero dicen que está conectado con TODOS los cenotes de Yucatán!']);
    L.npc(37, 15, 16, ['Anoche vi camionetas negras con una flor blanca pintada... Iban rumbo al Periférico.', 'Dicen que donde aparece una flor blanca, desaparece un Pokémon.']);
  },
};
