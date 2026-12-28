// El cuadro de la CÚPULA BATALLA: dieciséis que se eliminan en cuatro rondas. Tú peleas las tuyas; las demás se deciden aquí,
// según lo fuerte que sea cada equipo. Si toca el ASTRO de la CÚPULA, va por el otro lado del cuadro y siempre llega a la final.
export const RONDAS_CUPULA = 4;
const CUANTOS = 2 ** RONDAS_CUPULA, YO = 'yo';

// { gente: [YO | rival] en el orden del cuadro, fuera: [en qué ronda cayó cada uno, o -1], ronda }
export function nuevoCuadro(rivales, { desafio, nivel, as = null }) {
  const vistos = [], otros = [];
  while (otros.length < CUANTOS - (as ? 2 : 1)) {
    const q = rivales.nuevo({ desafio, i: otros.length % 5 ? 0 : 6, nivel, vistos });
    vistos.push(q.id);
    otros.push(q);
  }
  const gente = rivales.mezcla([YO, ...otros]);
  if (as) {
    const lejos = gente.indexOf(YO) < CUANTOS / 2 ? CUANTOS : 0; // (al final de su mitad, o al principio)
    gente.splice(lejos ? CUANTOS - 1 : 0, 0, rivales.as('cupula', as, nivel));
  }
  return { gente, fuera: gente.map(() => -1), ronda: 0 };
}

const vivosEn = (c, a, n) => c.gente.slice(a, a + n).map((_, i) => a + i).filter((i) => c.fuera[i] < 0);

// Contra quién te toca en esta ronda: el que queda en el grupo de al lado
export function rivalDeRonda(c) {
  const n = 2 ** c.ronda, yo = c.gente.indexOf(YO), grupo = Math.floor(yo / n), [i] = vivosEn(c, (grupo ^ 1) * n, n);
  return c.gente[i];
}

// Ganaste: cae tu rival, se deciden los otros combates de la ronda y se pasa a la siguiente
export function pasaRonda(c, rivales) {
  const n = 2 ** c.ronda, mio = c.gente.indexOf(YO);
  for (let a = 0; a < CUANTOS; a += 2 * n) {
    const [x] = vivosEn(c, a, n), [y] = vivosEn(c, a + n, n);
    let cae;
    if (x === mio || y === mio) cae = x === mio ? y : x;
    else {
      const fx = rivales.fuerza(c.gente[x]) ** 4, fy = rivales.fuerza(c.gente[y]) ** 4;
      cae = c.gente[x].as || (!c.gente[y].as && rivales.azar() * (fx + fy) < fx) ? y : x;
    }
    c.fuera[cae] = c.ronda;
  }
  c.ronda++;
}

// Para enseñarlo: [{ n, yo?, as?, cae (en qué ronda, o -1) }] en su orden
export const vistaCuadro = (c, nombre) => c.gente.map((q, i) => ({ n: q === YO ? nombre : q.clase ? `${q.clase} ${q.nombre}` : q.nombre, ...(q === YO ? { yo: true } : {}), ...(q.as ? { as: true } : {}), cae: c.fuera[i] }));
