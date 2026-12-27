// El BRAILLE de la CÁMARA SELLADA y las ruinas de los REGI. Cada letra son 6 puntos en dos columnas; aquí, como en la
// ROM, el bit 0 es el de arriba a la izquierda, el 1 el de arriba a la derecha, y así hacia abajo. herramientas/acertijos.mjs
// lee con esta tabla lo que dicen las placas, y publico/juego.js las dibuja en el cuadro de texto.
const PUNTOS = {
  A: 0x01, B: 0x05, C: 0x03, D: 0x0B, E: 0x09, F: 0x07, G: 0x0F, H: 0x0D, I: 0x06, J: 0x0E, K: 0x11, L: 0x15, M: 0x13, N: 0x1B, O: 0x19,
  P: 0x17, Q: 0x1F, R: 0x1D, S: 0x16, T: 0x1E, U: 0x31, V: 0x35, W: 0x2E, X: 0x33, Y: 0x3B, Z: 0x39, ',': 0x04, '.': 0x2C, ' ': 0,
};
export const LETRAS_BRAILLE = new Map(Object.entries(PUNTOS).map(([letra, bits]) => [bits, letra]));
export const ANCHO_BRAILLE = 8;

// Una línea en (x, y): cada letra ocupa 8x12 y sus puntos son de 2x2; los que no van se ven apenas
export function dibujarBraille(g, linea, x, y, [color, hueco]) {
  [...linea].forEach((letra, i) => {
    const bits = PUNTOS[letra];
    if (!bits) return;
    for (let k = 0; k < 6; k++) {
      g.fillStyle = bits >> k & 1 ? color : hueco;
      g.fillRect(x + i * ANCHO_BRAILLE + (k & 1) * 3, y + (k >> 1) * 4, 2, 2);
    }
  });
}
