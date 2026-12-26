// La pantalla para elegir inicial de Quetzal (la de la mochila del profesor Abedul, de pokeemerald). El fondo, las
// Poké Balls, la mano que señala y el círculo salen de la ROM (datos/interfaz/iniciales*.png, del extractor) y los
// Pokémon de datos/pokemon/N.png. Las páginas (de tres en tres) las manda el servidor: la de Mayab y las de Quetzal
// por región y por tipo.
//   ← →  elige la Poké Ball      ↑ ↓  cambia de página      A  la abre y pregunta      B  vuelve (o cierra)
// Se dibuja en la pantalla del juego (pixeles del GBA), con la pantalla de 240x160 centrada.
import { cargarImagen } from './texto.js';

const ANCHO = 240, ALTO = 160;
const TINTA = [[98, 98, 98], [208, 208, 200]];
const ROJO = [[200, 72, 56], [232, 200, 184]];
const CUADRO_MS = 1000 / 60;
const FLECHA = { arriba: '', abajo: '', izq: '', der: '' }; // flechas de la fuente del juego
const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const par = (v, ax, ay) => (Array.isArray(v) && entero(v[0], 0, ax) && entero(v[1], 0, ay) ? [v[0], v[1]] : null);

// El vaivén de la Poké Ball elegida (como su animación en el juego): cuadros de 60 por segundo -> 0 quieta, 1 y 2 a los lados
const VAIVEN = [[30, 0], [4, 1], [4, 0], [4, 2], [4, 0], [4, 1], [4, 0], [4, 2], [4, 0], [32, 0]];
const TOTAL_VAIVEN = VAIVEN.reduce((a, [n]) => a + n, 0);
function cuadroVaiven(c) {
  let t = c % TOTAL_VAIVEN;
  for (const [n, f] of VAIVEN) { if (t < n) return f; t -= n; }
  return 0;
}

export class PantallaIniciales {
  // fuente, marcos: los del juego; marco(): el marco elegido; alElegir(pagina, bola); alCerrar()
  constructor({ fuente, marcos, marco, sonido, alElegir, alCerrar }) {
    Object.assign(this, { fuente, marcos, marco, sonido, alElegir, alCerrar });
    this.info = null;
    this.paginas = null; // [{ n, especies: [3] }]
    this.fotos = new Map(); // especie -> Image (o null si falló)
  }

  get disponible() { return Boolean(this.info); }
  get abierta() { return Boolean(this.paginas); }

  async cargar() {
    const [info, fondo, sprites] = await Promise.all([
      fetch('/datos/interfaz/iniciales.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error('sin pantalla de iniciales')))),
      cargarImagen('/datos/interfaz/iniciales.png'), cargarImagen('/datos/interfaz/iniciales-sprites.png'),
    ]);
    const tres = (v, ax, ay) => (Array.isArray(v) && v.length === 3 ? v.map((p) => par(p, ax, ay)) : []);
    const bolas = tres(info?.bolas, ANCHO, ALTO), mano = tres(info?.mano, ANCHO, ALTO), etiquetas = tres(info?.etiquetas, 29, 19);
    if (![bolas, mano, etiquetas].every((l) => l.length === 3 && l.every(Boolean)) || fondo.width !== ANCHO || fondo.height !== ALTO) {
      throw new Error('la pantalla de iniciales no tiene la forma esperada');
    }
    const categorias = new Map();
    for (const [k, v] of Object.entries(info.categorias ?? {}).slice(0, 400)) {
      const sp = Number(k);
      if (entero(sp, 1, 4095) && typeof v === 'string') categorias.set(sp, v.slice(0, 16));
    }
    this.info = { bolas, mano, etiquetas, categorias, fondo, sprites };
    return this;
  }

  // paginas: [[nombre, [sp, sp, sp]]] como llega del servidor (se revisa aquí). nombres: especie -> nombre
  abrir(paginas, nombres) {
    const lista = (Array.isArray(paginas) ? paginas : []).slice(0, 60)
      .map((p) => (Array.isArray(p) && typeof p[0] === 'string' && Array.isArray(p[1]) && p[1].length === 3 && p[1].every((sp) => entero(sp, 1, 4095))
        ? { n: p[0].slice(0, 24), especies: [...p[1]] } : null))
      .filter(Boolean);
    if (!lista.length || !this.info) return false;
    this.paginas = lista;
    this.nombres = nombres;
    this.pagina = 0;
    this.sel = 0;
    this.si = true;
    this.fase = 'elegir'; // elegir -> circulo (sale el Pokémon) -> pregunta
    this.desde = performance.now();
    for (const sp of lista[0].especies) this.foto(sp);
    return true;
  }

  cerrar() {
    if (!this.paginas) return;
    this.paginas = null;
    this.alCerrar?.();
  }

  foto(sp) {
    if (!this.fotos.has(sp)) {
      this.fotos.set(sp, null);
      cargarImagen(`/datos/pokemon/${sp}.png`).then((i) => this.fotos.set(sp, i)).catch(() => {});
    }
    return this.fotos.get(sp);
  }

  especie() { return this.paginas[this.pagina].especies[this.sel]; }
  nombre(sp) { return this.nombres?.(sp) || `#${sp}`; }

  cambiarPagina(d) {
    const n = this.paginas.length;
    this.pagina = (this.pagina + d + n) % n;
    for (const sp of this.paginas[this.pagina].especies) this.foto(sp);
    this.sonido?.efecto('seleccion');
  }

  elegirBola(i) {
    if (i === this.sel || !entero(i, 0, 2)) return;
    this.sel = i;
    this.desde = performance.now();
    this.sonido?.efecto('seleccion');
  }

  abrirBola() {
    this.fase = 'circulo';
    this.desde = performance.now();
    this.si = true;
    this.sonido?.efecto('ventana');
  }

  responder(si) {
    if (si) {
      const pagina = this.pagina, bola = this.sel;
      this.paginas = null;
      this.alElegir?.(pagina, bola);
      return;
    }
    this.fase = 'elegir';
    this.desde = performance.now();
    this.sonido?.efecto('seleccion');
  }

  // Tecla (devuelve true si la usó). dir: 1 abajo, 2 arriba, 3 izquierda, 4 derecha; a/b: los botones
  tecla({ dir = 0, a = false, b = false, repetida = false }) {
    if (!this.paginas) return false;
    if (this.fase === 'elegir') {
      if (dir === 3) this.elegirBola(Math.max(0, this.sel - 1));
      else if (dir === 4) this.elegirBola(Math.min(2, this.sel + 1));
      else if (dir === 2) this.cambiarPagina(-1);
      else if (dir === 1) this.cambiarPagina(1);
      else if (a && !repetida) this.abrirBola();
      else if (b && !repetida) this.cerrar();
    } else if (this.fase === 'pregunta') {
      if (dir === 1 || dir === 2) { this.si = !this.si; this.sonido?.efecto('seleccion'); }
      else if (a && !repetida) this.responder(this.si);
      else if (b && !repetida) this.responder(false);
    }
    return true;
  }

  // Clic en (x, y) de la pantalla del juego; VW, VH: su tamaño
  clic(x, y, VW, VH) {
    if (!this.paginas) return false;
    const ox = Math.floor((VW - ANCHO) / 2), oy = Math.floor((VH - ALTO) / 2);
    const px = x - ox, py = y - oy;
    if (this.fase === 'pregunta') {
      const v = this.cajaSiNo();
      if (px >= v.x && px < v.x + v.w && py >= v.y && py < v.y + v.h) this.responder(py < v.y + v.h / 2);
      else this.responder(false);
      return true;
    }
    if (this.fase !== 'elegir') return true;
    const p = this.cajaPagina();
    if (py >= p.y && py < p.y + p.h && px >= p.x && px < p.x + p.w) { this.cambiarPagina(px < p.x + p.w / 2 ? -1 : 1); return true; }
    const i = this.info.bolas.findIndex(([bx, by]) => Math.abs(px - bx) <= 16 && Math.abs(py - by) <= 16);
    if (i >= 0) { if (i === this.sel) this.abrirBola(); else this.elegirBola(i); }
    return true;
  }

  cajaPagina() { return { x: 64, y: 0, w: 112, h: 24 }; }
  cajaSiNo() { return { x: 184, y: 64, w: 56, h: 48 }; } // la ventana de SÍ / NO del juego (casillas 24,9 de 5x4)

  dibujar(g, VW, VH, ahora) {
    if (!this.paginas) return;
    const { fondo, sprites, bolas, mano, etiquetas } = this.info;
    const ox = Math.floor((VW - ANCHO) / 2), oy = Math.floor((VH - ALTO) / 2);
    const c = Math.floor((ahora - this.desde) / CUADRO_MS);
    g.fillStyle = '#000';
    g.fillRect(0, 0, VW, VH);
    g.drawImage(fondo, ox, oy);
    const pregunta = this.fase !== 'elegir';
    const [ex, ey] = etiquetas[this.sel], lx = ox + ex * 8 - 4, ly = oy + ey * 8, lw = 13 * 8 + 8, lh = 4 * 8;
    if (pregunta) { // como el juego: se oscurece el fondo menos la etiqueta
      g.fillStyle = 'rgba(0, 0, 0, 0.45)';
      g.fillRect(ox, oy, ANCHO, ly - oy);
      g.fillRect(ox, ly + lh, ANCHO, oy + ALTO - ly - lh);
      g.fillRect(ox, ly, Math.max(0, lx - ox), lh);
      g.fillRect(lx + lw, ly, Math.max(0, ox + ANCHO - lx - lw), lh);
    }
    // las tres Poké Balls (la elegida se mece) y la mano que la señala
    bolas.forEach(([bx, by], i) => {
      const f = i === this.sel && !pregunta ? cuadroVaiven(c) : 0;
      g.drawImage(sprites, f * 32, 0, 32, 32, ox + bx - 16, oy + by - 16, 32, 32);
    });
    if (!pregunta) {
      const [hx, hy] = mano[this.sel];
      g.drawImage(sprites, 96, 0, 32, 32, ox + hx - 16, oy + hy - 16 + Math.round(Math.sin(c * Math.PI / 32) * 4), 32, 32);
    }
    // el círculo sale de la Poké Ball y crece hasta el centro; ahí está el Pokémon
    if (pregunta) {
      const [bx, by] = bolas[this.sel], k = Math.min(1, c / 20);
      const cx = bx + (120 - bx) * k, cy = by + (64 - by) * k, t = Math.round(64 * (0.25 + 0.75 * k));
      g.drawImage(sprites, 128, 0, 64, 64, Math.round(ox + cx - t / 2), Math.round(oy + cy - t / 2), t, t);
      if (k >= 1) {
        if (this.fase === 'circulo') { this.fase = 'pregunta'; this.sonido?.efecto('seleccion'); this.sonido?.grito?.(this.especie()); }
        const foto = this.foto(this.especie());
        if (foto) g.drawImage(foto, 0, 0, 64, 64, ox + 88, oy + 32, 64, 64);
      }
    }
    const f = this.fuente;
    if (!f?.listo || !this.marcos?.listo) return;
    const marco = this.marco();
    const sp = this.especie(), cat = this.info.categorias.get(sp);
    if (pregunta) { // la etiqueta: la categoría de la Pokédex y el nombre (centrados, como en el juego)
      this.marcos.dibujar(g, marco, lx, ly - 4, lw, lh + 8);
      f.escribir(g, cat ? `Pokémon ${cat}` : 'Pokémon', lx + lw / 2, ly + 1, { fuente: 'pequena', colores: TINTA, alinear: 'centro' });
      f.escribir(g, this.nombre(sp), lx + lw / 2, ly + 14, { colores: TINTA, alinear: 'centro' });
    }
    // la página, arriba: ◀ Kanto ▶ (con ↑ ↓ o con clic en las flechas)
    const p = this.cajaPagina(), pg = this.paginas[this.pagina];
    this.marcos.dibujar(g, marco, ox + p.x, oy + p.y, p.w, p.h);
    f.escribir(g, FLECHA.izq, ox + p.x + 7, oy + p.y + 4, { colores: ROJO });
    f.escribir(g, FLECHA.der, ox + p.x + p.w - 15, oy + p.y + 4, { colores: ROJO });
    f.escribir(g, pg.n, ox + p.x + p.w / 2, oy + p.y + 4, { colores: TINTA, alinear: 'centro' });
    // el cuadro de texto de abajo
    const tx = ox + 16, ty = oy + 112;
    this.marcos.dibujar(g, marco, tx, ty, 208, 48);
    if (this.fase === 'elegir') {
      f.escribir(g, cat ? `${this.nombre(sp)}, Pokémon ${cat}` : this.nombre(sp), tx + 8, ty + 7, { colores: TINTA });
      f.escribir(g, `${FLECHA.arriba}${FLECHA.abajo} otra página (${this.pagina + 1}/${this.paginas.length})   A: abrir`, tx + 8, ty + 25, { colores: TINTA, fuente: 'pequena' });
    } else {
      f.escribir(g, '¿Quieres este Pokémon?', tx + 8, ty + 7, { colores: TINTA });
      if (this.fase === 'pregunta') {
        const v = this.cajaSiNo();
        this.marcos.dibujar(g, marco, ox + v.x, oy + v.y, v.w, v.h);
        f.escribir(g, 'SÍ', ox + v.x + 18, oy + v.y + 8, { colores: TINTA });
        f.escribir(g, 'NO', ox + v.x + 18, oy + v.y + 24, { colores: TINTA });
        f.escribir(g, '▶', ox + v.x + 8, oy + v.y + (this.si ? 8 : 24), { colores: TINTA });
      }
    }
  }
}
