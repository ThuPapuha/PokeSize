// Las casillas del mapa que se mueven: el agua, las flores, las cascadas, la lava... (los datos los saca
// herramientas/animMapas.mjs de la ROM: <id>-anim.json y <id>-anim.png). Los dibujos del mapa están quietos; esto
// vuelve a pintar encima, cada cuadro, las casillas que se ven con el cuadro de animación que toca.
const POR_FILA = 16;

export class TilesAnimados {
  constructor(datos, atlas) {
    this.atlas = atlas;
    this.fondo = `rgb(${datos.fondo.map((v) => v | 0).join(',')})`;
    // por pista, qué cuadro se ve con cada valor de su contador (antes de su primer cambio sigue el último)
    this.pistas = datos.pistas.map(({ ciclo, ev }) => {
      const tabla = new Uint8Array(Math.max(1, ciclo | 0));
      const orden = [...ev].sort((a, b) => a[0] - b[0]);
      let k = orden.length ? orden[orden.length - 1][1] : 0, j = 0;
      for (let t = 0; t < tabla.length; t++) {
        while (j < orden.length && orden[j][0] <= t) k = orden[j++][1];
        tabla[t] = k;
      }
      return tabla;
    });
    this.cuadros = new Int32Array(this.pistas.length);
    this.bloques = datos.bloques.map((b) => ({
      a: b.a, r: b.r ?? null,
      pistas: [...new Set([...b.a, ...(b.r ?? [])].filter((e) => e.length > 2).map((e) => e[2]))],
    }));
    // las celdas por fila (y -> [x, bloque, x, bloque...] de izquierda a derecha)
    this.filas = new Map();
    const c = datos.celdas;
    for (let i = 0; i + 2 < c.length; i += 3) {
      if (!this.filas.has(c[i + 1])) this.filas.set(c[i + 1], []);
      this.filas.get(c[i + 1]).push(c[i], c[i + 2]);
    }
    for (const f of this.filas.values()) {
      const pares = [];
      for (let i = 0; i < f.length; i += 2) pares.push([f[i], f[i + 1]]);
      pares.sort((p, q) => p[0] - q[0]);
      f.length = 0;
      for (const [x, b] of pares) f.push(x, b);
    }
    this.conArriba = this.bloques.some((b) => b.r);
    this.cache = new Map(); // "bloque,capa,cuadros" -> casilla de 16x16 ya pintada
  }

  // El cuadro de cada pista en este momento: el contador del juego sube 1 por cuadro (60 por segundo)
  actualizar(ahora) {
    const f = Math.floor(ahora * 0.06);
    for (let i = 0; i < this.pistas.length; i++) this.cuadros[i] = this.pistas[i][f % this.pistas[i].length];
  }

  // El bloque de la casilla (x, y) del dibujo, o null si ahí no se mueve nada
  bloqueEn(x, y) {
    const f = this.filas.get(y);
    for (let i = 0; f && i < f.length; i += 2) if (f[i] === x) return f[i + 1];
    return null;
  }

  casilla(b, capa) {
    const bl = this.bloques[b];
    let k = `${b},${capa}`;
    for (const p of bl.pistas) k += `,${this.cuadros[p]}`;
    let c = this.cache.get(k);
    if (c) return c;
    if (this.cache.size > 4000) this.cache.clear();
    c = document.createElement('canvas');
    c.width = c.height = 16;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (capa === 0) { g.fillStyle = this.fondo; g.fillRect(0, 0, 16, 16); }
    for (const [t, i0, p] of capa === 0 ? bl.a : bl.r) {
      const i = p === undefined ? i0 : i0 + this.cuadros[p];
      g.drawImage(this.atlas, (i % POR_FILA) * 8, Math.floor(i / POR_FILA) * 8, 8, 8, (t & 1) * 8, (t >> 1) * 8, 8, 8);
    }
    this.cache.set(k, c);
    return c;
  }

  // Pinta en g las casillas que se mueven de la capa (0 abajo, 1 arriba) que caen en la pantalla. (ox, oy): dónde
  // queda en g la esquina del dibujo del mapa; (w, h): el tamaño de lo que se ve.
  // tapadas: Map o Set de casillas (y * ancho + x de `mapa`, sin el margen) que ya no son esas (publico/acertijos.js)
  dibujar(g, capa, ox, oy, w, h, tapadas = null, mapa = null) {
    if (capa === 1 && !this.conArriba) return;
    const x0 = Math.floor(-ox / 16), x1 = Math.floor((w - 1 - ox) / 16);
    const y0 = Math.floor(-oy / 16), y1 = Math.floor((h - 1 - oy) / 16);
    for (let y = y0; y <= y1; y++) {
      const f = this.filas.get(y);
      if (!f) continue;
      for (let i = 0; i < f.length; i += 2) {
        const x = f[i];
        if (x < x0) continue;
        if (x > x1) break;
        const b = f[i + 1];
        if (capa === 1 && !this.bloques[b].r) continue;
        if (tapadas?.size && x >= mapa.margen && x < mapa.margen + mapa.ancho && tapadas.has((y - mapa.margen) * mapa.ancho + x - mapa.margen)) continue;
        g.drawImage(this.casilla(b, capa), ox + x * 16, oy + y * 16);
      }
    }
  }

  // Lo de arriba que se mueve no puede quedar también quieto en el dibujo: se borra de él una vez (devuelve un
  // lienzo con esas casillas vacías)
  arribaSinAnimadas(arriba) {
    const c = document.createElement('canvas');
    c.width = arriba.width;
    c.height = arriba.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(arriba, 0, 0);
    for (const [y, f] of this.filas) {
      for (let i = 0; i < f.length; i += 2) if (this.bloques[f[i + 1]].r) g.clearRect(f[i] * 16, y * 16, 16, 16);
    }
    return c;
  }
}
