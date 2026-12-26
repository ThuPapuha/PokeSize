// Los POKéMON shiny (variocolor): salen con otros colores, los de la paleta shiny de la ROM. Cada salvaje que
// aparece (y el inicial) tiene una probabilidad de 1 entre TASA_SHINY (la de los juegos desde la 6.ª generación); el
// admin la puede cambiar (servidor/admin.mjs).
// El AMULETO IRIS se USA desde la mochila (se gasta uno): durante 30 minutos los shiny salen 3 veces más. Usar otro
// con el efecto andando le suma otros 30 minutos (hasta 4 horas). El tiempo es de reloj (corre aunque no estés
// conectado) y se guarda en la cuenta: cuenta.amuleto = hasta cuándo dura (milisegundos, Date.now()).
// Un set shiny lleva `shiny: true` (validarEquipo lo conserva); el resto del juego lo trata como cualquier otro.
export const TASA_SHINY = 4096;
export const TASA_MAX = 65536;
export const AMULETO = 'Shiny Charm'; // el Amuleto Iris de la ROM (en el bolsillo de objetos clave, pero se gasta)
export const MULT_AMULETO = 3;
export const DURACION_AMULETO = 30 * 60 * 1000;
export const MAX_AMULETO = 4 * 60 * 60 * 1000; // lo más que se puede juntar usando varios

// La probabilidad (0 a 1) de que un salvaje salga shiny
export function probShiny(tasa = TASA_SHINY, conAmuleto = false) {
  const t = Number.isInteger(tasa) && tasa >= 1 && tasa <= TASA_MAX ? tasa : TASA_SHINY;
  return Math.min(1, (conAmuleto ? MULT_AMULETO : 1) / t);
}

// Cuánto le queda al Amuleto Iris de j (milisegundos; 0 si no está activo). Solo las cuentas lo tienen.
export function restanteAmuleto(j, ahora = Date.now()) {
  const hasta = j?.cuenta?.amuleto;
  return Number.isFinite(hasta) && hasta > ahora ? Math.min(hasta - ahora, MAX_AMULETO) : 0;
}

export const amuletoActivo = (j, ahora = Date.now()) => restanteAmuleto(j, ahora) > 0;

// Usa uno: hasta cuándo dura ahora (el que quedaba + 30 minutos, sin pasar de 4 horas); null si ya está al máximo
export function activarAmuleto(j, ahora = Date.now()) {
  const queda = restanteAmuleto(j, ahora);
  if (queda + DURACION_AMULETO > MAX_AMULETO) return null;
  j.cuenta.amuleto = ahora + queda + DURACION_AMULETO;
  return j.cuenta.amuleto;
}

// "23 min" (o "1 h 5 min")
export function minutos(ms) {
  const m = Math.ceil(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
}

// "1 de 4096" (o "1 de 1365" con el amuleto): para mostrarla
export const unoDe = (p) => (p > 0 ? `1 de ${Math.round(1 / p)}` : 'nunca');
