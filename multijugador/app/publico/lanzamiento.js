// Sacar un Pokémon como en Quetzal (battle_controller_player.c y pokeball.c de pokeemerald-expansion, su base):
// - al empezar la pelea, tu personaje de espaldas entra desde la derecha, 2 píxeles por cuadro (SpriteCB_TrainerSlideIn);
// - al sacar a tu Pokémon hace su animación de lanzar de la ROM (gTrainerBackAnimsPtrTable, en espaldas.json)
//   mientras se va a la izquierda, de x 80 a -40 en 50 cuadros (StartAnimLinearTranslation);
// - a los 31 cuadros sale la Poké Ball de su mano, en (24, 68), y vuela en arco hasta el Pokémon: 25 cuadros y
//   30 píxeles de alto, a 24 por debajo de su centro (POKEBALL_PLAYER_SENDOUT, SpriteCB_PlayerMonSendOut_1);
// - el entrenador rival entra de frente desde la izquierda, 2 píxeles por cuadro, hasta x 176 (OpponentHandleDrawTrainerPic);
//   al sacar a su Pokémon se va a la derecha, hasta x 280 en 35 cuadros, y su Poké Ball aparece donde va su Pokémon y se
//   abre a los 15 cuadros (POKEBALL_OPPONENT_SENDOUT). Su dibujo sale de rivales.json (herramientas/rivales.mjs).
// Todo en cuadros del GBA (60 por segundo) y en píxeles de su pantalla de 240x160.
export const LANZAR = {
  x: 80, y: 80, // centro del sprite de espaldas (64x64)
  entra: 2, desde: 240, // al empezar: viene desde 240 píxeles a la derecha, 2 por cuadro
  sale: { cuadros: 50, x: -40 }, // al lanzar se va hasta x -40 en 50 cuadros
  suelta: 31, // cuadros desde que empieza a lanzar hasta que sale la Poké Ball
  bola: { x: 24, y: 68, cuadros: 25, alto: 30, abajo: 24 },
  rival: { x: 176, y: 40, desde: -240, entra: 2, sale: { cuadros: 35, x: 280 }, abre: 15 },
};

// El cuadro del sprite que toca k cuadros después de empezar una animación [[cuadro, duración], ...]
// (al terminar se queda en el último, como ANIMCMD_END)
export function cuadroAnim(anim, k) {
  let t = 0;
  for (const [c, d] of anim) {
    t += Math.max(1, d);
    if (k < t) return c;
  }
  return anim.at(-1)[0];
}

// Cuánto dura una animación, en cuadros
export const duracionAnim = (anim) => anim.reduce((s, [, d]) => s + Math.max(1, d), 0);

// x del centro de tu personaje: entrando (k cuadros desde que se abrió la pelea, aún sin lanzar) o lanzando
export function xEntrando(k) { return LANZAR.x + Math.max(0, LANZAR.desde - k * LANZAR.entra); }
export function xLanzando(k) {
  const { cuadros, x } = LANZAR.sale;
  return LANZAR.x + (x - LANZAR.x) * Math.min(1, Math.max(0, k) / cuadros);
}

// x del centro del entrenador rival: entrando (k cuadros desde que se abrió la pelea) o yéndose (k desde que empezó)
export function xRivalEntrando(k) { const R = LANZAR.rival; return R.x + Math.min(0, R.desde + k * R.entra); }
export function xRivalSaliendo(k) {
  const R = LANZAR.rival;
  return R.x + (R.sale.x - R.x) * Math.min(1, Math.max(0, k) / R.sale.cuadros);
}

// ¿El personaje (id de datos/indice.json) tiene dibujo de frente en rivales.png? (el chico, la chica, Potter...)
export function tieneFoto(info, personaje) {
  if (typeof personaje !== 'string' || !info?.porPersonaje || !Object.hasOwn(info.porPersonaje, personaje)) return false;
  const f = info.porPersonaje[personaje];
  return Number.isInteger(f) && f >= 0 && f < (info.cuantos ?? 0);
}

// El dibujo de frente de quien te reta (número en rivales.png): el de su personaje si es otro jugador y tiene uno
// (personaje: su id), si no el de los entrenadores de la ROM con el mismo sprite (g: su graphicsId), si no el de su
// clase (el principio de su nombre: «MONTAÑERO Paco»), si no el genérico
export function fotoDe(info, { foto = null, personaje = null, g = null, nombre = '' } = {}) {
  const vale = (f) => Number.isInteger(f) && f >= 0 && f < (info?.cuantos ?? 0);
  if (tieneFoto(info, personaje)) return info.porPersonaje[personaje];
  if (vale(foto)) return foto;
  if (g !== null && vale(info.porGrafico?.[g])) return info.porGrafico[g];
  const texto = typeof nombre === 'string' ? nombre : '';
  const clase = Object.keys(info?.porClase ?? {}).filter((c) => texto.startsWith(`${c} `) || texto === c).sort((a, b) => b.length - a.length)[0];
  const f = clase ? info.porClase[clase].el ?? info.porClase[clase].ella : null;
  if (vale(f)) return f;
  return vale(info?.generico) ? info.generico : 0;
}

const arco = (f) => Math.sin(Math.PI * Math.max(0, Math.min(1, f))); // 0 -> 1 -> 0

// La Poké Ball en el aire: de (x0, y0) a (x1, y1) en 'dur' cuadros, subiendo 'alto' píxeles a la mitad.
// Devuelve { x, y, giro } (giro: un cuarto de vuelta cada 3 cuadros) o null fuera del vuelo.
export function vueloBola(k, { x0, y0, x1, y1, dur = LANZAR.bola.cuadros, alto = LANZAR.bola.alto }) {
  if (k < 0 || k > dur) return null;
  const f = k / dur;
  return { x: x0 + (x1 - x0) * f, y: y0 + (y1 - y0) * f - alto * arco(f), giro: Math.floor(k / 3) % 4 };
}
