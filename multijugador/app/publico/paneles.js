// Los paneles deslizantes de las RUINAS ALFA: la imagen de un POKéMON en piedra, en 16 piezas revueltas. Se cambian de dos en
// dos; al quedar completa se manda la lista de cambios y el servidor sigue la escena (servidor/acertijos.mjs, panel).
import { el, boton } from './piezas.js';

const LADO = 4, PIEZAS = LADO * LADO, TAM = 32, MARCO = 5, ESTIRA = 1.5;
const PIEDRA = [[72, 56, 40], [120, 96, 64], [168, 136, 96], [208, 176, 128], [232, 208, 168]]; // de la sombra a la luz

export class PanelPiezas {
  constructor({ enviar, sonido, repintar, cerrar }) {
    Object.assign(this, { enviar, sonido, repintar, cerrar, orden: [], cambios: [], elegida: -1, img: null, lista: false });
  }

  // true si hay que abrir la ventana
  recibir(m) {
    const orden = Array.isArray(m.orden) ? m.orden : [];
    if (orden.length !== PIEZAS || new Set(orden).size !== PIEZAS || !orden.every((v) => Number.isInteger(v) && v >= 0 && v < PIEZAS)) return false;
    if (!Number.isInteger(m.especie) || m.especie < 1 || m.especie > 4095) return false;
    Object.assign(this, { orden: orden.slice(), cambios: [], elegida: -1, img: null, lista: false });
    const img = new Image();
    img.onload = () => { this.img = enPiedra(img); this.repintar(); };
    img.src = `/datos/pokemon/${m.especie}.png`;
    return true;
  }

  tocar(i) {
    if (this.lista) return;
    if (this.elegida < 0 || this.elegida === i) { this.elegida = this.elegida === i ? -1 : i; this.sonido.efecto('seleccion'); this.repintar(); return; }
    const a = this.elegida;
    [this.orden[a], this.orden[i]] = [this.orden[i], this.orden[a]];
    this.cambios.push([a, i]);
    this.elegida = -1;
    this.lista = this.orden.every((v, k) => v === k);
    this.sonido.efecto(this.lista ? 'interruptor' : 'giratoria');
    this.repintar();
    if (this.lista) setTimeout(() => { this.enviar({ t: 'panel', cambios: this.cambios }); this.cerrar(); }, 900);
  }

  pintar(c) {
    const mesa = el('div', `mesa-paneles${this.lista ? ' completa' : ''}`);
    this.orden.forEach((pieza, i) => {
      const b = boton('', () => this.tocar(i), `pieza${this.elegida === i ? ' elegida' : ''}${pieza === i ? ' bien' : ''}`), q = el('canvas');
      q.width = q.height = TAM;
      if (this.img) q.getContext('2d').drawImage(this.img, (pieza % LADO) * TAM, Math.floor(pieza / LADO) * TAM, TAM, TAM, 0, 0, TAM, TAM);
      b.append(q);
      b.setAttribute('aria-label', `Pieza ${pieza + 1} en el lugar ${i + 1}${pieza === i ? ', ya está bien' : ''}`);
      b.setAttribute('aria-pressed', String(this.elegida === i));
      mesa.append(b);
    });
    c.append(el('p', 'nota', this.lista ? '¡La imagen está completa!' : 'Toca una pieza y luego otra para cambiarlas de lugar, hasta formar el dibujo. Las que ya están en su lugar se ven más claras.'), mesa);
  }
}

// Dónde empieza y acaba el dibujo dentro de su cuadro: { x, y, w, h }
function orillas(img) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, 64, 64, 0, 0, 64, 64);
  const p = g.getImageData(0, 0, 64, 64).data;
  let [x0, y0, x1, y1] = [64, 64, -1, -1];
  for (let i = 0; i < 4096; i++) if (p[i * 4 + 3] >= 128) { const x = i % 64, y = i >> 6; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return x1 < 0 ? { x: 0, y: 0, w: 64, h: 64 } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// El dibujo de frente, grabado en piedra: llena el cuadro (los chiquitos se agrandan) y lleva un marco, para que ninguna
// pieza quede lisa como otra
function enPiedra(img) {
  const c = document.createElement('canvas'), n = LADO * TAM;
  c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true });
  const o = orillas(img), cabe = n - MARCO * 2 - 2, sx = cabe / o.w, sy = cabe / o.h, s = Math.min(sx, sy) * ESTIRA;
  const w = Math.round(o.w * Math.min(sx, s)), h = Math.round(o.h * Math.min(sy, s));
  g.imageSmoothingEnabled = false;
  g.drawImage(img, o.x, o.y, o.w, o.h, Math.round((n - w) / 2), Math.round((n - h) / 2), w, h);
  const d = g.getImageData(0, 0, n, n), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const x = (i / 4) % n, y = Math.floor(i / 4 / n), fondo = p[i + 3] < 128;
    const luz = (p[i] * 3 + p[i + 1] * 6 + p[i + 2]) / 2550;
    const t = fondo ? ((x * 7 + y * 13 + ((x * y) % 5)) % 11 === 0 ? 2 : 3) : [0, 1, 2, 4][Math.min(3, Math.floor(luz * 4))];
    const borde = Math.min(x, y, n - 1 - x, n - 1 - y), raya = borde === MARCO - 1 ? 0 : borde === MARCO - 2 ? 4 : borde < MARCO ? ((x + y) % 8 < 2 ? 1 : 2) : -1;
    [p[i], p[i + 1], p[i + 2]] = PIEDRA[raya < 0 ? t : raya];
    p[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  return c;
}
