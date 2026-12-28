import { DIRECCIONES } from './reglas.js';

// Tierra removida de 16 × 16, bajo los pies de los personajes. La grieta se ilumina al mirarla.
const tierra = [
  '      oo        ',
  '    oollbo      ',
  '   olbbbslo oo  ',
  '  olbbssbbbolbo ',
  ' olbbsobblbbso  ',
  ' obbssoossbbboo ',
  'obssobbsosssbso ',
  'osssssssoobssso ',
  ' ooooooooooooo  ',
];
const color = { o: '#57372e', s: '#955036', b: '#cb7847', l: '#ffca75' };
const pixeles = tierra.flatMap((fila, y) => [...fila].flatMap((c, x) => color[c] ? [[x, y + 5, color[c]]] : []));
export function dibujarMonticulos(g, puntos, cx, cy, ahora, yo) {
  let delante = false;
  const [dx, dy] = DIRECCIONES[yo.dir] ?? [0, 0];
  for (const [a, b] of puntos) {
    const x = a * 16 - cx, y = b * 16 - cy;
    if (x < -16 || y < -16 || x > g.canvas.width || y > g.canvas.height) continue;
    for (const [i, j, tono] of pixeles) {
      g.fillStyle = tono;
      g.fillRect(x + i, y + j, 1, 1);
    }
    const mirando = !yo.mov && !yo.surf && yo.x + dx === a && yo.y + dy === b;
    if (mirando) delante = true;
    const fase = (ahora + a * 77 + b * 29) % 1800;
    if (mirando || fase < 760) {
      const r = mirando ? 3 : 1 + Math.floor(2 * Math.sin(fase * Math.PI / 760));
      const alto = y + 4 - (mirando ? Math.floor(fase / 450) % 2 : 0);
      g.fillStyle = '#ffd03a';
      g.fillRect(x + 7 - r, alto, 2 * r + 1, 1);
      g.fillRect(x + 7, alto - r, 1, r * 2 + 1);
      g.fillStyle = '#fffde0';
      g.fillRect(x + 6, alto - 1, 3, 3);
    }
  }
  return delante;
}

export function indicarExcavar(g, fuente, x, y) {
  const texto = 'Excavar', ancho = fuente.ancho(texto, 'pequena') + 10;
  const izq = x - Math.floor(ancho / 2);
  g.fillStyle = '#382332';
  g.fillRect(izq, y, ancho, 15);
  g.fillRect(x - 2, y + 15, 5, 1);
  g.fillRect(x - 1, y + 16, 3, 1);
  g.fillStyle = '#ffcb68';
  g.fillRect(izq + 1, y + 1, ancho - 2, 1);
  fuente.escribir(g, texto, x, y + 1, { fuente: 'pequena', alinear: 'centro' });
}
