// Marcos de ventana del juego (datos/interfaz/marcos.png, sacados de la ROM por el extractor): una tira de
// cuadros de 24x24, cada uno con sus 9 tiles de 8x8 (esquinas, bordes y centro), como en Opciones > Marco.
// Se usan en el canvas (carteles y avisos, a la escala del juego) y en la página como border-image.
import { cargarImagen } from './texto.js';

export const TAM = 24;

export class Marcos {
  constructor() {
    this.img = null;
    this.n = 0;
    this.centros = new Map();
  }

  get listo() { return Boolean(this.img); }

  async cargar(ruta = '/datos/interfaz/marcos.png') {
    const img = await cargarImagen(ruta);
    if (img.height !== TAM || img.width < TAM) throw new Error('marcos.png no tiene la forma esperada');
    this.img = img;
    this.n = Math.floor(img.width / TAM);
    return this;
  }

  valido(k) { return Number.isInteger(k) && k >= 0 && k < this.n ? k : 0; }

  // El marco k en (x, y), de w x h: esquinas fijas; bordes y centro repetidos tile a tile, como el GBA
  dibujar(g, k, x, y, w, h) {
    if (!this.img || w < 16 || h < 16) return false;
    const sx = this.valido(k) * TAM;
    const pieza = (tx, ty, dx, dy, dw, dh) => {
      for (let yy = 0; yy < dh; yy += 8) for (let xx = 0; xx < dw; xx += 8) {
        const ww = Math.min(8, dw - xx), hh = Math.min(8, dh - yy);
        g.drawImage(this.img, sx + tx * 8, ty * 8, ww, hh, dx + xx, dy + yy, ww, hh);
      }
    };
    const iw = w - 16, ih = h - 16;
    pieza(1, 1, x + 8, y + 8, iw, ih);
    pieza(1, 0, x + 8, y, iw, 8);
    pieza(1, 2, x + 8, y + h - 8, iw, 8);
    pieza(0, 1, x, y + 8, 8, ih);
    pieza(2, 1, x + w - 8, y + 8, 8, ih);
    pieza(0, 0, x, y, 8, 8);
    pieza(2, 0, x + w - 8, y, 8, 8);
    pieza(0, 2, x, y + h - 8, 8, 8);
    pieza(2, 2, x + w - 8, y + h - 8, 8, 8);
    return true;
  }

  // El marco k ampliado sin suavizar (2 o 3 veces), como imagen para "border-image": la saca el extractor ya
  // ampliada porque la página solo puede usar imágenes del servidor (nada de data: ni blob:)
  url(k, escala) {
    return `/datos/interfaz/marco-x${escala === 2 ? 2 : 3}-${this.valido(k)}.png`;
  }

  // Color del centro del marco (el fondo de lo que va adentro), como "#rrggbb"
  centro(k) {
    if (!this.img) return '#f8f8f8';
    const i = this.valido(k);
    let c = this.centros.get(i);
    if (c) return c;
    const lienzo = document.createElement('canvas');
    lienzo.width = lienzo.height = 1;
    const g = lienzo.getContext('2d', { willReadFrequently: true });
    g.drawImage(this.img, i * TAM + 12, 12, 1, 1, 0, 0, 1, 1);
    const [r, v, a, al] = g.getImageData(0, 0, 1, 1).data;
    c = al ? `#${[r, v, a].map((x) => x.toString(16).padStart(2, '0')).join('')}` : '#f8f8f8';
    this.centros.set(i, c);
    return c;
  }
}
