// Los acertijos del mapa tal como los ve este jugador (servidor/acertijos.mjs): las casillas cambiadas, las puertas
// giratorias y la oscuridad de AZULIZA. El servidor manda siempre el estado entero: { mapa, parches, npcs, oscuro, giros }.
import { conParches, deCuadros, girosDe } from './reglas.js';

const GIRO = 14; // cuadros que tarda en girar una puerta
const entero = (v) => Number.isInteger(v) && v >= 0 && v < 65536;
const parcheValido = (p) => Array.isArray(p) && entero(p[0]) && entero(p[1]) && entero(p[2]);

export class VistaAcertijo {
  // mundo: el de juego.js; piezas: { img, anim } (<id>-acertijo.png) o null; giros: la hoja de las puertas giratorias
  constructor(mundo, piezas, giros) {
    Object.assign(this, { mundo, piezas, hojaGiros: giros, base: mundo.mapa, abajo: mundo.abajo, arriba: mundo.arriba });
    this.parches = new Map(); // casilla -> pieza
    this.radio = null; // cuánto se ve (null = todo)
    this.oscuro = 0;
    this.giran = new Map(); // puerta -> { de, t }: la que está girando
  }

  // El estado que mandó el servidor (null: como recién hecho). Cambia mundo.mapa, mundo.abajo y mundo.arriba
  poner(m, recienLlegado = false) {
    const { mundo, base } = this, parches = [...deCuadros(base, m?.cuadros), ...(Array.isArray(m?.parches) ? m.parches : []).filter(parcheValido).slice(0, 4000)];
    const giros = Array.isArray(m?.giros) && m.giros.every(Number.isInteger) ? m.giros : null;
    const antes = girosDe(mundo.mapa);
    mundo.mapa = conParches(base, parches, giros);
    if (m?.duerme) mundo.mapa.encuentros = null; // las CÁMARAS TANOBY, sin abrir: no sale nada
    if (!recienLlegado) girosDe(mundo.mapa).forEach((o, i) => { if (o !== antes[i] && !this.giran.has(i)) this.giran.set(i, { de: antes[i], t: 0 }); });
    this.oscuro = entero(m?.oscuro) ? m.oscuro : 0;
    if (recienLlegado) this.radio = this.oscuro || null;
    this.pintar(new Map(parches.map(([k, p]) => [k, p])));
  }

  // Las capas del mapa con las piezas puestas: solo se repintan las casillas que cambiaron
  pintar(nuevos) {
    const { mundo, piezas, base } = this;
    const cambian = [...new Set([...this.parches.keys(), ...nuevos.keys()])].filter((k) => this.parches.get(k) !== nuevos.get(k));
    this.parches = nuevos;
    if (!cambian.length || !piezas) return;
    if (mundo.abajo === this.abajo) for (const c of ['abajo', 'arriba']) mundo[c] = lienzoDe(this[c]);
    for (const [capa, i] of [['abajo', 0], ['arriba', 1]]) {
      const g = mundo[capa].getContext('2d');
      for (const k of cambian) {
        const x = (k % base.ancho + base.margen) * 16, y = (Math.floor(k / base.ancho) + base.margen) * 16, p = nuevos.get(k);
        g.clearRect(x, y, 16, 16);
        if (p === undefined) g.drawImage(this[capa], x, y, 16, 16, x, y, 16, 16);
        else g.drawImage(piezas.img, p * 16, i * 16, 16, 16, x, y, 16, 16);
      }
    }
  }

  // Las piezas que se mueven (los rayos de MALVALONA). capa: 0 abajo, 1 arriba
  dibujarPiezas(g, capa, cx, cy, ahora) {
    const anim = this.piezas?.anim;
    if (!anim || !this.parches.size) return;
    anim.actualizar(ahora);
    for (const [k, p] of this.parches) {
      const b = anim.bloqueEn(p, 0);
      if (b === null || (capa === 1 && !anim.bloques[b].r)) continue;
      const x = k % this.base.ancho * 16, y = Math.floor(k / this.base.ancho) * 16;
      if (capa === 1) g.drawImage(anim.casilla(b, 1), x - cx, y - cy);
      else g.drawImage(anim.casilla(b, 0), x - cx, y - cy);
    }
  }

  // Empujaste la puerta i: gira hasta `orientacion`
  girar(i, orientacion) {
    const g = this.mundo.mapa.giros;
    this.giran.set(i, { de: g.ahora[i], t: 0 });
    g.ahora[i] = orientacion;
  }

  avanzar() {
    for (const [i, a] of this.giran) if (++a.t >= GIRO) this.giran.delete(i);
    if (this.oscuro) this.radio = this.radio === null ? this.oscuro : this.radio + Math.sign(this.oscuro - this.radio);
    else if (this.radio !== null && (this.radio += 6) > 400) this.radio = null; // se hace la luz
  }

  dibujarGiros(g, cx, cy) {
    const { giros } = this.mundo.mapa;
    if (!giros || !this.hojaGiros) return;
    giros.puertas.forEach(([x, y, forma], i) => {
      const a = this.giran.get(i), hasta = giros.ahora[i];
      let vueltas = hasta;
      if (a) vueltas = a.de + (((hasta - a.de + 5) % 4) - 1) * (a.t / GIRO); // el camino corto: un cuarto a un lado o al otro
      g.save();
      g.translate(x * 16 - cx, y * 16 - cy);
      g.rotate(vueltas * Math.PI / 2);
      g.drawImage(this.hojaGiros, forma * 64, 0, 64, 64, -32, -32, 64, 64);
      g.restore();
    });
  }

  // Todo negro menos un círculo alrededor de (x, y), en pixeles de la pantalla
  dibujarOscuro(g, x, y, w, h) {
    if (this.radio === null) return;
    const r = Math.round(this.radio);
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, Math.max(0, y - r));
    g.fillRect(0, y + r, w, Math.max(0, h - y - r));
    for (let f = Math.max(0, y - r); f < Math.min(h, y + r); f++) {
      const d = Math.floor(Math.sqrt(Math.max(0, r * r - (f - y + 0.5) ** 2)));
      g.fillRect(0, f, Math.max(0, x - d), 1);
      g.fillRect(x + d, f, Math.max(0, w - x - d), 1);
    }
  }

  // ¿Se ve ese lugar (en pixeles del mapa) desde (x, y)?
  seVe(px, py, x, y) { return this.radio === null || Math.hypot(px - x, py - y) < this.radio + 8; }
}

function lienzoDe(img) {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  c.getContext('2d').drawImage(img, 0, 0);
  return c;
}
