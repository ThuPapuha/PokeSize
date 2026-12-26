// Efectos del campo, con los sprites y los tiempos de la ROM (datos/interfaz/efectos.*, los saca
// herramientas/efectosCampo.mjs): la hierba alta que se mueve al entrar en ella, el polvo al caer de un bordillo
// (o la hierba que salta si caes en ella), las huellas en la arena que parpadean y se borran, la salpicadura al
// pisar un charco y la sombra mientras saltas. El juego avanza en "ticks" de 60 por segundo.
//
// Las posiciones son pixeles del mapa actual (casilla * 16). Los que van en el suelo (huellas) se pintan debajo de
// la gente; los demás, en el orden de las filas (lo de una fila tapa a quien está en ella y queda detrás de quien
// está más abajo).
const HUELLAS_QUIETAS = 40; // FadeFootprintsTireTracks_Step0: 40 ticks y luego parpadea
const HUELLAS_FIN = 57; // ... hasta los 56
const HUELLAS = new Set(['huellas', 'huellasHondas']);
const TAPAN = { larga: ['hierbaLarga', 0], honda: ['monton', 8], termas: ['termas', 0] }; // lo que tapa a quien está ahí, y cuánto más abajo

export class EfectosCampo {
  constructor() {
    this.img = null;
    this.info = null;
    this.vivos = [];
  }

  async cargar() {
    try {
      const [info, img] = await Promise.all([
        fetch('/datos/interfaz/efectos.json').then((r) => (r.ok ? r.json() : null)),
        new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = '/datos/interfaz/efectos.png'; }),
      ]);
      if (info && typeof info === 'object') { this.info = info; this.img = img; }
    } catch { /* sin ellos el mapa se ve igual, sin efectos */ }
  }

  get listo() { return Boolean(this.img && this.info); }

  // Cuánto dura un efecto (la suma de su animación; la hierba sin su último cuadro, que se queda mientras estás en
  // ella y eso ya lo hace taparConHierba)
  duracion(tipo) {
    const e = this.info?.[tipo];
    if (!e) return 0;
    if (HUELLAS.has(tipo)) return HUELLAS_FIN;
    const anim = tipo === 'hierba' ? e.anim.slice(0, -1) : e.anim;
    return anim.reduce((s, [, d]) => s + Math.max(1, d), 0);
  }

  // tipo: hierba, polvo, saltoHierba, huellas, salpicar. (x, y): la casilla; dir (huellas): 1-4 como DIRECCIONES.
  // sigue: un personaje (la salpicadura va con él)
  poner(tipo, x, y, { dir = 1, sigue = null } = {}) {
    if (!this.listo || !this.info[tipo]) return;
    // la misma casilla y el mismo efecto: vuelve a empezar (no se apilan)
    this.vivos = this.vivos.filter((v) => !(v.tipo === tipo && v.x === x && v.y === y && !v.sigue));
    this.vivos.push({ tipo, x, y, dir, sigue, t: 0, fin: this.duracion(tipo) });
    if (this.vivos.length > 96) this.vivos.shift();
  }

  avanzar(veces = 1) {
    if (!this.vivos.length) return;
    for (const v of this.vivos) v.t += veces;
    this.vivos = this.vivos.filter((v) => v.t < v.fin);
  }

  limpiar() { this.vivos = []; }

  cuadro(v) {
    const e = this.info[v.tipo];
    if (HUELLAS.has(v.tipo)) return v.dir >= 3 ? 1 : 0;
    const anim = v.tipo === 'hierba' ? e.anim.slice(0, -1) : e.anim;
    let t = v.t;
    for (const [c, d] of anim) { if (t < Math.max(1, d)) return c; t -= Math.max(1, d); }
    return anim.length ? anim[anim.length - 1][0] : 0;
  }

  pintar(g, v, cx, cy) {
    const e = this.info[v.tipo];
    const tx = v.sigue ? Math.round(v.sigue.px) : v.x * 16, ty = v.sigue ? Math.round(v.sigue.py) : v.y * 16;
    // 16x16 sobre la casilla; los de 16x8, en su mitad de abajo (el juego los pone en x+8, y+12)
    const x = tx + 8 - e.w / 2 - cx, y = ty + (e.h >= 16 ? 8 : 12) - e.h / 2 - cy;
    if (x < -e.w || y < -e.h || x > g.canvas.width || y > g.canvas.height) return;
    const c = this.cuadro(v);
    // huellas: hacia abajo van volteadas de arriba abajo, hacia la derecha en espejo (sAnimTable_SandFootprints)
    const hf = HUELLAS.has(v.tipo) && v.dir === 4, vf = HUELLAS.has(v.tipo) && v.dir === 1;
    if (hf || vf) {
      g.save();
      g.translate(x + (hf ? e.w : 0), y + (vf ? e.h : 0));
      g.scale(hf ? -1 : 1, vf ? -1 : 1);
      g.drawImage(this.img, c * e.w, e.y, e.w, e.h, 0, 0, e.w, e.h);
      g.restore();
    } else g.drawImage(this.img, c * e.w, e.y, e.w, e.h, x, y, e.w, e.h);
  }

  // Lo que va en el suelo, debajo de todos (las huellas, que al final parpadean)
  dibujarSuelo(g, cx, cy) {
    if (!this.listo) return;
    for (const v of this.vivos) {
      if (!HUELLAS.has(v.tipo)) continue;
      if (v.t > HUELLAS_QUIETAS && (v.t & 1)) continue;
      this.pintar(g, v, cx, cy);
    }
  }

  // Lo de arriba de las filas menores que `fila` (pixeles) que falte por pintar en este cuadro; sin fila, todo lo que
  // falte. `vuelta` distingue un cuadro del siguiente.
  dibujarHasta(g, cx, cy, vuelta, fila = Infinity) {
    if (!this.listo) return;
    for (const v of this.vivos) {
      if (HUELLAS.has(v.tipo) || v.vuelta === vuelta) continue;
      const fy = v.sigue ? v.sigue.py : v.y * 16;
      if (fy >= fila) continue;
      v.vuelta = vuelta;
      this.pintar(g, v, cx, cy);
    }
  }

  // La hierba muy alta, el montón de arena o el agua termal que tapan las piernas de quien está en la casilla (x, y pixeles)
  tapar(g, suelo, x, y) {
    const e = this.info?.[TAPAN[suelo]?.[0]];
    if (e && this.img) g.drawImage(this.img, 0, e.y, e.w, e.h, x + 8 - e.w / 2, y + TAPAN[suelo][1], e.w, e.h);
  }

  // Alguien disfrazado de árbol o de roca (16x32, con los pies en su casilla). t: -1 quieto; desde 0, cayéndose
  disfraz(g, tipo, x, y, t) {
    const e = this.info?.[tipo];
    if (!e || !this.img) return false;
    let c = 0, k = t;
    for (const [q, d] of t >= 0 ? e.alzar ?? [] : []) { c = q; if (k < d) break; k -= d; }
    g.drawImage(this.img, c * e.w, e.y, e.w, e.h, x + 8 - e.w / 2, y + 16 - e.h, e.w, e.h);
    return true;
  }

  // La sombra en el suelo de quien salta un bordillo: (px, py) es su casilla en pixeles del mapa
  sombra(g, px, py, cx, cy) {
    const e = this.info?.sombra;
    if (!e || !this.img) return false;
    g.drawImage(this.img, 0, e.y, e.w, e.h, Math.round(px) + 8 - e.w / 2 - cx, Math.round(py) + 12 - e.h / 2 - cy, e.w, e.h);
    return true;
  }
}
