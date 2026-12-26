// Cuadro de texto: los mensajes del juego partidos en pantallas de dos líneas (sin nada del navegador, para probarlo).
import { limpiarTexto } from './reglas.js';

// Arma las pantallas del cuadro de texto (2 líneas cada una, como en el juego): '\n' baja de línea, '\r' sigue
// abajo después de un botón (el cuadro sube una línea) y '\f' empieza otra página. ya = letras que ya se veían.
export function pantallasDe(textos, { jugador = '', rival = '' } = {}) {
  const pantallas = [];
  for (const t of textos) {
    for (const pagina of t.split('\f')) {
      let lineas = [];
      for (const [k, trozo] of pagina.split(/(\r)/).entries()) {
        if (trozo === '\r') continue;
        trozo.split('\n').forEach((l, j) => {
          const linea = limpiarTexto(l.replaceAll('{JUGADOR}', jugador).replaceAll('{RIVAL}', rival), 60);
          const sube = k > 0 && j === 0; // después de \r: queda la línea de antes arriba
          if (lineas.length === 2 || (sube && lineas.length)) {
            pantallas.push({ lineas, ya: 0 });
            lineas = sube || lineas.length === 2 ? [lineas[lineas.length - 1]] : [];
          }
          lineas.push(linea);
        });
      }
      if (lineas.length) pantallas.push({ lineas, ya: 0 });
    }
  }
  // en las que suben, la primera línea ya estaba escrita
  for (let i = 1; i < pantallas.length; i++) {
    const p = pantallas[i], antes = pantallas[i - 1];
    if (p.lineas.length === 2 && antes.lineas[antes.lineas.length - 1] === p.lineas[0]) p.ya = [...p.lineas[0]].length;
  }
  return pantallas.filter((p) => p.lineas.some(Boolean)).slice(0, 40);
}
