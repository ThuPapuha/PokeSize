// Las mecánicas especiales del combate (megaevolución, movimientos Z, Dinamax y Teracristal) se desbloquean jugando,
// una por gimnasio a partir del quinto, como en el guion de Mayab (historia/mayab.md): Z con la 5.ª medalla, Tera con
// la 6.ª, Dinamax con la 7.ª y megaevolución con la 8.ª.
// - En una historia (la de Mayab o la de una región) hace falta su objeto clave en la mochila: SUPERPULSERA Z, ORBE
//   TERACRISTAL, MAXIMUÑEQUERA y MEGAARO. Los regala la historia (el `da` de un paso o los `regalos` de una medalla).
// - En una región sin historia (Kanto, Johto), las medallas de su proyecto (MEDALLAS_TRUCO).
// - De invitado o sin proyecto, todas (para probar).
// El motor (combate/motor.mjs) solo ofrece y acepta las que vienen en `trucosPermitidos` del lado.
export const TRUCOS = ['mega', 'z', 'dinamax', 'tera'];
export const OBJETO_TRUCO = { mega: 'Mega Ring', z: 'Z-Power Ring', dinamax: 'Dynamax Band', tera: 'Tera Orb' };
export const MEDALLAS_TRUCO = { z: 5, tera: 6, dinamax: 7, mega: 8 };

// Las que j puede usar: una lista (quizá vacía) o null si todas
export function trucosDe(juego, datos, j) {
  const historia = juego.historiaDe?.(j);
  if (historia?.activa(j)) {
    const m = j.mochila instanceof Map ? j.mochila : new Map();
    return TRUCOS.filter((k) => (m.get(datos?.idObj(OBJETO_TRUCO[k]) ?? -1) ?? 0) > 0);
  }
  if (juego.proyectoDe?.(j) && juego.entrenadores) {
    const n = juego.entrenadores.medallas(j).length;
    return TRUCOS.filter((k) => n >= MEDALLAS_TRUCO[k]);
  }
  return null;
}
