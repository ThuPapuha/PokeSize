// Animaciones de los movimientos, sacadas de la ROM (datos/combate/anim/anims.json).
// Cada movimiento tiene un guion del juego: crear partículas, esperar, sacudir a un Pokémon,
// teñir la pantalla, cambiar el fondo y tocar sonidos. Aquí se interpreta ese guion a 60 cuadros
// por segundo como el GBA. Las partículas usan los gráficos y cuadros del juego; su movimiento es
// una aproximación del código del juego (que no se puede ejecutar aquí), según el tipo de partícula.
// Los datos solo se leen como números: nunca se ejecuta nada que venga de ellos.
import { cargarImagen } from './texto.js';

const RAIZ = '/datos/combate/anim';
const MAX_SPRITES = 64;
const MAX_CUADROS = 900; // 15 s como mucho por animación
const VIDA_MAX = 240; // ninguna partícula dura más de 4 s
const BASE = [{ x: 176, y: 40 }, { x: 72, y: 80 }]; // centro de cada Pokémon (0 = rival arriba, 1 = tuyo abajo)
const esPropio = (pant) => (pant & 1) === 1; // 0 y 2 rivales; 1 y 3 propios
const SUB = [40, 30]; // subprioridad de cada lado (más alto = más atrás)
const ATAQUE = 0, OBJETIVO = 1;
// Dónde está el número de guion en los comandos que saltan
const SALTOS = { llamar: [1], ir: [1], dosTurnos: [1, 2], siTurno: [2], siArg: [3], siTipo: [2] };

const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const s16 = (v) => ((num(v) << 16) >> 16);
const sen = (ang, amp) => Math.sin((ang & 255) / 256 * Math.PI * 2) * amp; // como Sin() del juego (256 = vuelta)
const cos = (ang, amp) => Math.cos((ang & 255) / 256 * Math.PI * 2) * amp;
const color555 = (c) => [(c & 31) * 255 / 31, ((c >> 5) & 31) * 255 / 31, ((c >> 10) & 31) * 255 / 31].map(Math.round);
const monVacio = () => ({ x2: 0, y2: 0, xs: 256, ys: 256, rot: 0, oculto: false, tinte: null });

export class Animador {
  // posicion(pantalla) -> { x, y } del centro del Pokémon (con su desfase de dibujo)
  constructor({ sonido, posicion }) {
    this.sonido = sonido;
    this.posicion = posicion || ((p) => BASE[p]);
    this.datos = null;
    this.cargando = null;
    this.imagenes = new Map();
    this.cuadros = new Map();
    this.fondos = new Map();
    this.actual = null;
    this.reiniciarEscena();
    this.lienzoTinte = null;
  }

  get ocupado() { return Boolean(this.actual); }

  reiniciarEscena() {
    this.mon = Array.from({ length: 4 }, monVacio);
    this.sprites = [];
    this.tareas = [];
    this.sonidos = [];
    this.tinteFondo = null;
    this.tintesTag = new Map();
    this.fondo = null; // { img, x, y, vx, vy, fx, fy, parar }
    this.oscuro = 0;
    this.fundido = null;
    this.fondoPendiente = null;
  }

  cargar() {
    if (!this.cargando) {
      this.cargando = fetch(`${RAIZ}/anims.json`).then((r) => {
        if (!r.ok) throw new Error('sin animaciones');
        return r.json();
      }).then((d) => {
        if (!Array.isArray(d?.movs) || !Array.isArray(d.guiones) || !Array.isArray(d.plantillas)) throw new Error('animaciones inválidas');
        this.datos = { movs: d.movs, guiones: d.guiones, plantillas: d.plantillas, fondos: d.fondos && typeof d.fondos === 'object' ? d.fondos : {} };
      }).catch((e) => { this.cargando = null; console.warn('Animaciones:', e.message); });
    }
    return this.cargando;
  }

  // ------------------------------------------------------------ recursos

  imagen(g) {
    if (typeof g !== 'string' || !/^\d{1,5}_\d{1,5}$/.test(g)) return null;
    if (!this.imagenes.has(g)) {
      const p = cargarImagen(`${RAIZ}/gfx/${g}.png`).then((i) => { this.imagenes.set(g, i); return i; }, () => null);
      this.imagenes.set(g, p);
    }
    const v = this.imagenes.get(g);
    return v instanceof HTMLImageElement ? v : null;
  }

  imagenFondo(id) {
    if (!Number.isInteger(id) || !this.datos?.fondos[id]) return null;
    if (!this.fondos.has(id)) {
      const p = cargarImagen(`${RAIZ}/fondos/${id}.png`).then((i) => { this.fondos.set(id, i); return i; }, () => null);
      this.fondos.set(id, p);
    }
    const v = this.fondos.get(id);
    return v instanceof HTMLImageElement ? v : null;
  }

  // Todo lo que usa un guion (y los que llama), para cargarlo antes de empezar
  recursos(inicio) {
    const graficos = new Set(), fondos = new Set(), sonidos = new Set(), vistos = new Set();
    const pendientes = [inicio];
    while (pendientes.length && vistos.size < 64) {
      const gi = pendientes.pop();
      if (vistos.has(gi)) continue;
      vistos.add(gi);
      for (const c of this.datos.guiones[gi] || []) {
        if (!Array.isArray(c)) continue;
        if (c[0] === 'spr') { const p = this.datos.plantillas[c[1]]; if (p?.g) graficos.add(p.g); }
        else if (c[0] === 'fondo') fondos.add(c[1]);
        else if (c[0] === 'fondoLado') { fondos.add(c[1]); fondos.add(c[2]); }
        else if (c[0] === 'se' || c[0] === 'seBucle' || c[0] === 'seRetrasado') sonidos.add(c[1]);
        else if (c[0] === 'tarea' && (c[1] === 'se' || c[1] === 'seBucle')) sonidos.add(c[2]);
        else if (c[0] === 'tarea' && c[1] === 'seDoble') { sonidos.add(c[2]); sonidos.add(c[3]); }
        for (const k of SALTOS[c[0]] || []) {
          if (Number.isInteger(c[k]) && c[k] >= 0 && c[k] < this.datos.guiones.length) pendientes.push(c[k]);
        }
      }
    }
    return { graficos, fondos, sonidos };
  }

  // ------------------------------------------------------------ empezar / terminar

  // Empieza la animación del movimiento "id". atacante/objetivo son puestos de la pantalla (0-3).
  iniciar(id, { atacante, objetivo, tipo = 0, turno = 0 }) {
    if (!this.datos || !Number.isInteger(id) || id < 0 || id >= this.datos.movs.length) return false;
    const gi = this.datos.movs[id];
    if (!Number.isInteger(gi) || !Array.isArray(this.datos.guiones[gi])) return false;
    this.reiniciarEscena();
    const A = {
      guion: gi, pc: 0, pila: [], espera: 0, esperaVisual: false, esperaFondo: false, terminando: false, listo: false,
      args: new Array(8).fill(0), atacante, objetivo, tipo, turno: turno & 1, cuadro: 0,
    };
    this.actual = A;
    const r = this.recursos(gi);
    for (const id2 of r.sonidos) this.sonido?.prepararSe?.(id2);
    const promesas = [...r.graficos].map((g) => { this.imagen(g); return this.imagenes.get(g); });
    for (const f of r.fondos) { this.imagenFondo(f); promesas.push(this.fondos.get(f)); }
    const espera = new Promise((ok) => setTimeout(ok, 1500));
    Promise.race([Promise.all(promesas.map((p) => Promise.resolve(p).catch(() => null))), espera]).then(() => { if (this.actual === A) A.listo = true; });
    return true;
  }

  terminar() {
    this.actual = null;
    this.reiniciarEscena();
  }

  // ------------------------------------------------------------ geometría

  lado(b) { const A = this.actual; return (num(b) & 1) ? A.objetivo : A.atacante; }
  centro(b) { return this.posicion(this.lado(b)); }
  // como SetAnimSpriteInitialXOffset: los desplazamientos en x se invierten si el atacante está a la derecha
  signo() { const A = this.actual; return this.posicion(A.atacante).x > this.posicion(A.objetivo).x ? -1 : 1; }
  atacanteRival() { return !esPropio(this.actual.atacante); }

  enBatallador(s, b, a) {
    const c = this.centro(b);
    s.x = c.x + this.signo() * num(a[0]);
    s.y = c.y + num(a[1]);
  }

  // ------------------------------------------------------------ cada cuadro

  paso() {
    const A = this.actual;
    if (!A || !A.listo) return;
    A.cuadro++;
    this.ejecutar();
    for (const t of this.tareas) if (t.vivo && t.upd() === false) t.vivo = false;
    this.tareas = this.tareas.filter((t) => t.vivo);
    for (const s of this.sprites) {
      if (!s.vivo) continue;
      if (++s.edad > VIDA_MAX || s.upd() === false) { s.vivo = false; continue; }
      pasoCuadros(s);
      pasoAfin(s);
    }
    this.sprites = this.sprites.filter((s) => s.vivo);
    this.pasoSonidos();
    this.pasoFondo();
    if (A.terminando && !this.hayVisual() && !this.sonidos.length && !this.fundido) this.terminar();
    else if (A.cuadro > MAX_CUADROS) this.terminar();
  }

  hayVisual() { return this.sprites.length > 0 || this.tareas.some((t) => t.bloquea); }

  ejecutar() {
    const A = this.actual;
    if (A.terminando) return;
    if (A.espera > 0) { A.espera--; return; }
    for (let n = 0; n < 200; n++) {
      if (A.esperaVisual) { if (this.hayVisual()) return; A.esperaVisual = false; }
      if (A.esperaFondo) { if (this.fundido) return; A.esperaFondo = false; }
      const c = this.datos.guiones[A.guion]?.[A.pc];
      if (!Array.isArray(c)) { A.terminando = true; return; }
      A.pc++;
      if (this.comando(c) === 'parar') return;
    }
    A.terminando = true; // demasiados comandos sin esperar: se corta
  }

  saltar(r) {
    const A = this.actual;
    if (!Number.isInteger(r) || r < 0 || r >= this.datos.guiones.length) return;
    A.guion = r;
    A.pc = 0;
  }

  comando(c) {
    const A = this.actual;
    switch (c[0]) {
      case 'spr': this.crearSprite(c); return null;
      case 'tarea': this.crearTarea(c); return null;
      case 'espera': A.espera = Math.max(0, Math.min(255, num(c[1]))); return A.espera > 0 ? 'parar' : null;
      case 'visual': if (this.hayVisual()) { A.esperaVisual = true; return 'parar'; } return null;
      case 'fin': A.terminando = true; return 'parar';
      case 'se': this.tocar(c[1], c[2]); return null;
      case 'seRetrasado': this.sonidos.push({ en: A.cuadro + Math.max(0, num(c[3])), id: c[1], pan: c[2] }); return null;
      case 'seBucle': {
        const cada = Math.max(1, num(c[3], 8)), veces = Math.min(16, Math.max(1, num(c[4], 1)));
        for (let k = 0; k < veces; k++) this.sonidos.push({ en: A.cuadro + k * cada, id: c[1], pan: c[2] });
        return null;
      }
      case 'llamar': if (A.pila.length < 8) { A.pila.push([A.guion, A.pc]); this.saltar(c[1]); } return null;
      case 'volver': { const r = A.pila.pop(); if (r) [A.guion, A.pc] = r; else A.terminando = true; return r ? null : 'parar'; }
      case 'ir': this.saltar(c[1]); return null;
      case 'dosTurnos': this.saltar(A.turno ? c[2] : c[1]); return null;
      case 'siTurno': if (num(c[1]) === A.turno) this.saltar(c[2]); return null;
      case 'siArg': if (A.args[num(c[1]) & 7] === s16(c[2])) this.saltar(c[3]); return null;
      case 'ponArg': A.args[num(c[1]) & 7] = s16(c[2]); return null;
      case 'siTipo': if (num(c[1]) === A.tipo) this.saltar(c[2]); return null;
      case 'fondo': this.cambiarFondo(c[1]); return null;
      case 'fondoLado': this.cambiarFondo(esPropio(A.objetivo) ? c[2] : c[1]); return null;
      case 'quitarFondo': this.cambiarFondo(null); return null;
      case 'esperaFondo': if (this.fundido) { A.esperaFondo = true; return 'parar'; } return null;
      case 'invisible': this.mon[this.lado(c[1])].oculto = true; return null;
      case 'visible': this.mon[this.lado(c[1])].oculto = false; return null;
      default: return null;
    }
  }

  // ------------------------------------------------------------ sonidos

  tocar(id, pan) {
    if (!Number.isInteger(id) || id <= 0) return;
    let p = Math.max(-64, Math.min(63, num(pan)));
    if (this.atacanteRival()) p = -p; // como BattleAnimAdjustPanning: el atacante de la derecha invierte
    this.sonido?.se?.(id, p / 64);
  }

  pasoSonidos() {
    const A = this.actual;
    if (!A) return;
    const quedan = [];
    for (const s of this.sonidos) if (s.en <= A.cuadro) this.tocar(s.id, s.pan); else quedan.push(s);
    this.sonidos = quedan;
  }

  // ------------------------------------------------------------ fondos

  cambiarFondo(id) {
    this.fundido = { t: 0, nuevo: id === null ? null : num(id, -1) };
  }

  pasoFondo() {
    const f = this.fundido;
    if (f) {
      f.t++;
      if (f.t <= 16) this.oscuro = f.t / 16;
      else if (f.t === 17) {
        const img = f.nuevo === null ? null : this.imagenFondo(f.nuevo);
        this.fondo = img ? { img, x: 0, y: 0, vx: 0, vy: 0, fx: 0, fy: 0, parar: null } : null;
        if (this.fondo && this.fondoPendiente) { TAREAS.deslizarFondo.call(this, this.fondoPendiente); }
        this.fondoPendiente = null;
      } else if (f.t <= 33) this.oscuro = 1 - (f.t - 17) / 16;
      else { this.oscuro = 0; this.fundido = null; }
    }
    const b = this.fondo;
    if (b && (b.vx || b.vy)) {
      if (b.parar !== null && this.actual?.args[7] === b.parar) { b.vx = 0; b.vy = 0; b.x = 0; b.y = 0; return; }
      b.fx += b.vx; b.fy += b.vy;
      b.x += b.fx >> 8; b.y += b.fy >> 8;
      b.fx &= 255; b.fy &= 255;
    }
  }

  // ------------------------------------------------------------ partículas

  crearSprite(c) {
    const A = this.actual;
    const p = this.datos.plantillas[c[1]];
    if (!p || this.sprites.length >= MAX_SPRITES) return;
    const byte = num(c[2]);
    const args = c.slice(3, 11).map(s16);
    args.forEach((v, i) => { A.args[i] = v; });
    const a = A.args.slice();
    const lado = (byte & 0x80) ? A.objetivo : A.atacante;
    const c0 = this.posicion(A.objetivo);
    const s = {
      p, x: c0.x, y: c0.y, x2: 0, y2: 0, sub: SUB[lado & 1] + (byte & 0x7F), orden: this.sprites.length,
      oculto: false, vivo: true, edad: 0, extra: 0, hf: 0, vf: 0, img: 0, d: {}, upd: () => true,
    };
    iniciarCuadros(s, 0);
    if (Array.isArray(p.afines) && p.afines.length) iniciarAfin(s, 0);
    const comp = COMPORTAMIENTOS[p.m] || generico;
    comp.call(this, s, a);
    this.sprites.push(s);
    if (s.upd() === false) s.vivo = false;
  }

  crearTarea(c) {
    const nombre = c[1];
    const a = c.slice(2, 10).map(s16);
    const f = TAREAS[nombre];
    if (!f) return;
    const t = f.call(this, a);
    if (t) { t.vivo = true; this.tareas.push(t); if (t.upd() === false) t.vivo = false; }
  }

  // Mueve a un Pokémon en línea recta (x2/y2) hasta (dx, dy) en "dur" cuadros
  moverMon(m, dx, dy, dur) {
    const desde = { x: m.x2, y: m.y2 };
    let k = 0;
    dur = Math.max(1, dur);
    return () => {
      k++;
      m.x2 = Math.round(desde.x + (dx - desde.x) * k / dur);
      m.y2 = Math.round(desde.y + (dy - desde.y) * k / dur);
      return k < dur;
    };
  }

  // Tintes: selector de paletas del juego (bit 0 fondo, 1 atacante, 2 objetivo; 3 y 4 compañeros)
  aplicarTinte(selector, color, coef) {
    const t = coef > 0 ? { color, a: Math.min(16, coef) / 16 } : null;
    if (selector & 1) this.tinteFondo = t;
    if (selector & 2) this.mon[this.actual.atacante].tinte = t;
    if (selector & 4) this.mon[this.actual.objetivo].tinte = t;
  }

  // ------------------------------------------------------------ dibujo

  // Partículas (después de los Pokémon)
  dibujar(g) {
    const lista = this.sprites.filter((s) => !s.oculto && s.p.g).sort((a, b) => b.sub - a.sub || a.orden - b.orden);
    for (const s of lista) this.dibujarSprite(g, s);
  }

  cuadro(g, img, inicio, w, h) {
    const clave = `${g}|${inicio}|${w}|${h}`;
    let c = this.cuadros.get(clave);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = w; c.height = h;
    const cg = c.getContext('2d', { willReadFrequently: true });
    const tw = w / 8, porFila = Math.max(1, img.width / 8);
    for (let t = 0; t < tw * (h / 8); t++) {
      const i = inicio + t, sx = (i % porFila) * 8, sy = Math.floor(i / porFila) * 8;
      if (sy >= img.height) break;
      cg.drawImage(img, sx, sy, 8, 8, (t % tw) * 8, Math.floor(t / tw) * 8, 8, 8);
    }
    if (this.cuadros.size > 3000) this.cuadros.clear();
    this.cuadros.set(clave, c);
    return c;
  }

  tintar(fuente, tinte) {
    if (!tinte) return fuente;
    if (!this.lienzoTinte) this.lienzoTinte = document.createElement('canvas');
    const c = this.lienzoTinte;
    c.width = fuente.width; c.height = fuente.height;
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(fuente, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = tinte.a;
    g.fillStyle = `rgb(${tinte.color.join(',')})`;
    g.fillRect(0, 0, c.width, c.height);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    return c;
  }

  dibujarSprite(g, s) {
    const img = this.imagen(s.p.g);
    if (!img) return;
    const w = s.p.w, h = s.p.h;
    const fuente = this.tintar(this.cuadro(s.p.g, img, s.img + s.extra, w, h), this.tintesTag.get(s.p.tag));
    g.save();
    if (s.p.semi) g.globalAlpha = 0.65;
    g.translate(Math.round(s.x + s.x2), Math.round(s.y + s.y2));
    if (s.af && (s.xs !== 256 || s.ys !== 256 || s.rot)) {
      g.rotate(-(s.rot / 65536) * Math.PI * 2);
      g.scale(Math.max(-8, Math.min(8, s.xs / 256)), Math.max(-8, Math.min(8, s.ys / 256)));
    } else if (s.hf || s.vf) g.scale(s.hf ? -1 : 1, s.vf ? -1 : 1);
    g.drawImage(fuente, -w / 2, -h / 2);
    g.restore();
  }
}

// ------------------------------------------------------------ cuadros y transformaciones (como sprite.c)

function iniciarCuadros(s, n) {
  const lista = s.p.cuadros || [];
  s.an = { sec: lista[n] || lista[0] || null, i: 0, espera: 0, contador: 0, fin: false };
  aplicarCuadro(s);
}

function aplicarCuadro(s) {
  const a = s.an;
  if (!a.sec) { a.fin = true; return; }
  for (let k = 0; k < 64; k++) {
    const c = a.sec[a.i];
    if (!c || c[0] === 'E') { a.fin = true; return; }
    if (c[0] === 'J') { a.i = num(c[1]); continue; }
    if (c[0] === 'L') {
      if (a.contador) a.contador--; else a.contador = num(c[1]);
      if (a.contador) { let j = a.i; while (j > 0 && a.sec[j - 1]?.[0] !== 'L') j--; a.i = j; } else a.i++;
      continue;
    }
    s.img = num(c[0]);
    s.hf = c[2] ? 1 : 0;
    s.vf = c[3] ? 1 : 0;
    a.espera = Math.max(0, num(c[1]) - 1);
    return;
  }
  a.fin = true;
}

function pasoCuadros(s) {
  const a = s.an;
  if (!a || a.fin) return;
  if (a.espera > 0) { a.espera--; return; }
  a.i++;
  aplicarCuadro(s);
}

function iniciarAfin(s, n) {
  const lista = s.p.afines || [];
  const sec = lista[n] || lista[0];
  s.xs = 256; s.ys = 256; s.rot = 0;
  s.af = { sec, i: 0, espera: 0, contador: 0, fin: !sec, delta: null };
  if (sec) aplicarAfin(s);
}

function aplicarAfin(s) {
  const a = s.af;
  for (let k = 0; k < 64; k++) {
    const c = a.sec[a.i];
    if (!c || c[0] === 'E') { a.fin = true; return; }
    if (c[0] === 'J') { a.i = num(c[1]); continue; }
    if (c[0] === 'L') {
      if (a.contador) a.contador--; else a.contador = num(c[1]);
      if (a.contador) { let j = a.i; while (j > 0 && a.sec[j - 1]?.[0] !== 'L') j--; a.i = j; } else a.i++;
      continue;
    }
    const [xs, ys, rot, dur] = c.map((v) => num(v));
    if (dur === 0) { s.xs = xs; s.ys = ys; s.rot = (rot & 255) << 8; a.espera = 0; a.delta = null; }
    else { a.delta = [xs, ys, rot]; aplicarDelta(s); a.espera = dur - 1; }
    return;
  }
  a.fin = true;
}

function aplicarDelta(s) {
  const [xs, ys, rot] = s.af.delta;
  s.xs += xs; s.ys += ys;
  s.rot = (s.rot + (rot << 8)) & 0xFFFF;
}

function pasoAfin(s) {
  const a = s.af;
  if (!a || a.fin) return;
  if (a.espera > 0) { a.espera--; if (a.delta) aplicarDelta(s); return; }
  a.i++;
  aplicarAfin(s);
}

const animTermino = (s) => s.an.fin || (s.af && s.af.fin && s.p.afines?.length);
const durar = (s, n) => () => ++s.d.t < n;

// Movimiento en línea recta de (x0, y0) a (x1, y1) en dur cuadros, con arco opcional
function trayecto(s, x0, y0, x1, y1, dur, arco = 0) {
  s.x = x0; s.y = y0;
  dur = Math.max(1, Math.min(255, dur));
  let k = 0;
  s.upd = () => {
    k++;
    s.x2 = Math.round((x1 - x0) * k / dur);
    s.y2 = Math.round((y1 - y0) * k / dur + (arco ? Math.sin(Math.PI * k / dur) * arco : 0));
    return k < dur;
  };
}

// ------------------------------------------------------------ comportamientos de partículas
// "this" es el Animador; a = argumentos del guion (gBattleAnimArgs)

function generico(s, a) {
  // Sin el código exacto: si parece un proyectil (x0, y0, x1, y1, duración) va del atacante al objetivo;
  // si no, aparece sobre el objetivo y dura lo que duren sus cuadros.
  const dur = a[4];
  if (dur >= 4 && dur <= 80 && Math.abs(a[2]) <= 64 && Math.abs(a[3]) <= 64 && (a[2] || a[3] || a[0] || a[1])) {
    const p0 = this.centro(ATAQUE), p1 = this.centro(OBJETIVO), sg = this.signo();
    trayecto(s, p0.x + sg * a[0], p0.y + a[1], p1.x + sg * a[2], p1.y + a[3], dur);
    return;
  }
  this.enBatallador(s, OBJETIVO, Math.abs(a[0]) <= 48 && Math.abs(a[1]) <= 48 ? a : [0, 0]);
  s.d.t = 0;
  const ciclo = !s.an.sec || s.an.sec.some((c) => c[0] === 'J');
  s.upd = () => (ciclo ? ++s.d.t < 30 : !animTermino(s));
}

const COMPORTAMIENTOS = {
  enMon(s, a) { this.enBatallador(s, a[2] === 0 ? ATAQUE : OBJETIVO, a); s.upd = () => !animTermino(s); },
  enMonInv(s, a) { this.enBatallador(s, a[2] === 0 ? OBJETIVO : ATAQUE, a); s.upd = () => !animTermino(s); },
  golpe(s, a) {
    iniciarAfin(s, a[3]);
    this.enBatallador(s, a[2] === 0 ? ATAQUE : OBJETIVO, a);
    s.d.t = 0;
    s.upd = () => (s.af?.sec ? !s.af.fin : ++s.d.t < 12);
  },
  enMonB3(s, a) { this.enBatallador(s, a[3] === 0 ? ATAQUE : OBJETIVO, a); s.d.t = 0; s.upd = durar(s, Math.max(1, a[2])); },
  electricidad(s, a) {
    this.enBatallador(s, a[4] === 0 ? ATAQUE : OBJETIVO, a);
    s.extra = (a[3] & 3) * 4;
    s.d.t = 0;
    s.upd = () => { s.hf = a[3] === 1 ? 1 : 0; s.vf = a[3] === 2 ? 1 : 0; return ++s.d.t < Math.max(1, a[2]); };
  },
  rayoArriba(s, a) {
    const c = this.centro(OBJETIVO);
    s.x = c.x + (this.atacanteRival() ? -a[0] : a[0]);
    s.y = c.y + a[1];
    s.upd = () => !animTermino(s);
  },
  // Tiñe paletas con un color, de un coeficiente a otro (AnimSimplePaletteBlend)
  punoPatada(s, a) {
    s.oculto = true;
    const [sel, espera, ini, fin, col] = a;
    const color = color555(col);
    let coef = ini, k = 0;
    this.aplicarTinte(sel, color, coef);
    s.upd = () => {
      if (coef === fin) return false;
      if (k++ < espera) return true;
      k = 0;
      coef += fin > coef ? 1 : -1;
      this.aplicarTinte(sel, color, coef);
      return coef !== fin;
    };
  },
  // Destello en varios pasos (selector, espera, veces, color1, coef1, color2, coef2): pone el color 1,
  // alterna con el 2 cada "espera" cuadros tantas veces como se pida y al final quita el tinte
  mezclaCompleja(s, a) {
    s.oculto = true;
    const sel = a[0], espera = Math.max(0, Math.min(255, num(a[1])));
    const tono = [[color555(a[3]), Math.max(0, Math.min(16, num(a[4])))], [color555(a[5]), Math.max(0, Math.min(16, num(a[6])))]];
    let veces = Math.max(0, Math.min(64, num(a[2]))), cuenta = espera, cual = 1;
    this.aplicarTinte(sel, ...tono[0]);
    s.upd = () => {
      if (cuenta > 0) { cuenta--; return true; }
      if (veces === 0) { this.aplicarTinte(sel, tono[0][0], 0); return false; }
      this.aplicarTinte(sel, ...tono[cual]);
      cual ^= 1; cuenta = espera; veces--;
      return true;
    };
  },
  moverMon(s, a) {
    s.oculto = true;
    const m = this.mon[this.lado(a[0] ? OBJETIVO : ATAQUE)];
    const rival = this.atacanteRival();
    const dx = rival ? -a[1] : a[1], dy = rival && a[3] === 1 ? -a[2] : a[2];
    s.upd = this.moverMon(m, m.x2 + dx, m.y2 + dy, a[4]);
  },
  volverMon(s, a) {
    s.oculto = true;
    const m = this.mon[this.lado(a[0] ? OBJETIVO : ATAQUE)];
    s.upd = this.moverMon(m, 0, a[1] === 1 ? m.y2 : 0, a[2]);
  },
  embestida(s, a) {
    s.oculto = true;
    const m = this.mon[this.lado(ATAQUE)];
    const v = (this.atacanteRival() ? -1 : 1) * a[1], dur = Math.max(1, a[0]);
    let k = 0;
    s.upd = () => { k++; m.x2 += k <= dur ? v : -v; if (k >= dur * 2) { m.x2 = 0; return false; } return true; };
  },
  lineal(s, a) {
    const p0 = this.centro(ATAQUE), p1 = this.centro(OBJETIVO), sg = this.signo();
    trayecto(s, p0.x + sg * a[0], p0.y + a[1], p1.x + (this.atacanteRival() ? -a[2] : a[2]), p1.y + a[3], a[4]);
  },
  arco(s, a) {
    const p0 = this.centro(ATAQUE), p1 = this.centro(OBJETIVO), sg = this.signo();
    trayecto(s, p0.x + sg * a[0], p0.y + a[1], p1.x + (this.atacanteRival() ? -a[2] : a[2]), p1.y + a[3], a[4], a[5]);
  },
  linealAbs(s, a) { trayecto(s, a[0], a[1], a[2], a[3], a[4]); },
  linealLento(s, a) { this.enBatallador(s, OBJETIVO, a); s.d.t = 0; s.upd = durar(s, Math.max(8, a[2] * 2)); },
  chorro(s, a) {
    const c = this.centro(OBJETIVO), sg = this.signo();
    trayecto(s, c.x + sg * a[0], c.y + a[1], c.x + sg * (a[0] + a[2]), c.y + a[1] + a[3], Math.max(8, a[4]));
  },
  llamarada(s, a) {
    const c = this.centro(OBJETIVO), sg = this.signo();
    trayecto(s, c.x + sg * a[0], c.y + a[1], c.x + sg * (a[0] + a[2]), c.y + a[1] + a[3], 24);
  },
  fragmento(s, a) {
    iniciarCuadros(s, a[5]);
    const c = this.centro(OBJETIVO), sg = this.atacanteRival() ? -1 : 1;
    trayecto(s, c.x + sg * a[0], c.y + a[1], c.x + sg * a[0] + a[2], c.y + a[1] + a[3], Math.max(1, a[4]));
  },
  roca(s, a) {
    iniciarCuadros(s, a[1]);
    const c = this.centro(OBJETIVO);
    const x = c.x + a[0], y = c.y + 14;
    let k = 0;
    s.x = x; s.y = y;
    s.upd = () => {
      k++;
      if (k <= 16) { s.y2 = Math.round(-70 * (1 - k / 16)); return true; }
      const t = (k - 16) / 12;
      s.x2 = Math.round(a[2] * t);
      s.y2 = Math.round(-Math.sin(Math.PI * t) * 12);
      return k < 28;
    };
  },
  vortice(s, a) {
    this.enBatallador(s, a[6] === 0 ? ATAQUE : OBJETIVO, a);
    let subida = 0, fase = 0, k = 0;
    s.upd = () => {
      subida += a[2];
      s.y2 = -(subida >> 8);
      s.x2 = Math.round(sen(fase, a[5]));
      fase = (fase + a[4]) & 255;
      return k++ < Math.max(1, a[3]);
    };
  },
  tierra(s, a) {
    const c = this.posicion(this.lado(a[0] ? OBJETIVO : ATAQUE));
    const lado = a[1] === 1 ? -1 : 1;
    trayecto(s, c.x + 24 * lado, c.y + 30, c.x + 24 * lado + a[2] * lado, c.y + 30 + a[3], Math.max(1, a[5]), -Math.abs(a[4]));
  },
  arena(s, a) {
    const der = a[3] !== 0 && this.atacanteRival();
    s.x = der ? 304 : -64;
    s.y = a[0];
    const vx = der ? -a[1] : a[1];
    let fx = 0, fy = 0;
    s.upd = () => {
      fx += vx; fy += a[2];
      s.x2 = fx >> 8; s.y2 = fy >> 8;
      const x = s.x + s.x2;
      return x > -80 && x < 320;
    };
  },
  polvo(s, a) {
    this.enBatallador(s, OBJETIVO, a);
    const amp = this.atacanteRival() ? -a[4] : a[4];
    let y = 0, fase = 0, k = 0;
    s.upd = () => {
      y += a[2];
      s.y2 = y >> 8;
      fase = (fase + Math.max(1, a[5]) * 4) & 255;
      s.x2 = Math.round(sen(fase, amp));
      return k++ < Math.max(1, a[3]);
    };
  },
  mordisco(s, a) {
    iniciarAfin(s, a[2]);
    const c = this.centro(OBJETIVO);
    s.x = c.x + a[0]; s.y = c.y + a[1];
    let fx = 0, fy = 0, k = 0, vuelta = false;
    const dur = Math.max(1, a[5]);
    s.upd = () => {
      if (!vuelta) { fx += a[3]; fy += a[4]; if (++k >= dur) vuelta = true; }
      else { fx -= a[3]; fy -= a[4]; if (--k <= 0) return false; }
      s.x2 = fx >> 8; s.y2 = fy >> 8;
      return true;
    };
  },
  // Partículas que giran alrededor de un Pokémon (radio, velocidad, ángulo inicial, duración, cuadro)
  orbita(s, a) {
    const b = (a[7] & 0x8000) ? OBJETIVO : ATAQUE;
    const c = this.posicion(this.lado(b));
    s.x = c.x + a[0]; s.y = c.y + a[1];
    s.extra = Math.max(0, a[6]) * 4;
    const vel = esPropio(this.lado(b)) ? -a[3] : a[3];
    const parpadeo = Math.max(0, a[7] & 0x7FFF);
    let ang = a[4] & 255, k = 0;
    s.upd = () => {
      s.x2 = Math.round(sen(ang, a[2]));
      s.y2 = Math.round(cos(ang, a[2]));
      ang = (ang + vel) & 255;
      if (parpadeo && k % parpadeo === 0) s.oculto = !s.oculto;
      return k++ < Math.max(1, a[5]);
    };
  },
  orbita2(s, a) {
    // chispas que cruzan desde un punto de la pantalla
    s.x = a[0]; s.y = a[1];
    const ang = a[2] & 255, vel = Math.max(1, a[3]) / 4;
    let k = 0;
    s.upd = () => { k++; s.x2 = Math.round(sen(ang, vel * k)); s.y2 = Math.round(cos(ang, vel * k)); return k < 24; };
  },
  rueda(s, a) {
    const c = this.centro(OBJETIVO);
    s.x = c.x + a[0]; s.y = c.y + a[1];
    const espera = Math.max(0, a[3]), dur = Math.max(8, a[2]);
    let k = 0;
    s.oculto = espera > 0;
    s.upd = () => {
      k++;
      if (k <= espera) return true;
      s.oculto = false;
      const ang = ((k - espera) * 256 / dur) & 255;
      s.x2 = Math.round(sen(ang, 28));
      s.y2 = Math.round(cos(ang, 12));
      return k < espera + dur;
    };
  },
  // Chispas que se esparcen (x, y, velocidad x, velocidad y en 8.8, duración), como AnimFireSpread
  espiral(s, a) {
    const c = this.centro(OBJETIVO);
    s.x = c.x + this.signo() * a[0]; s.y = c.y + a[1];
    let fx = 0, fy = 0, k = 0;
    s.upd = () => { fx += a[2]; fy += a[3]; s.x2 = fx >> 8; s.y2 = fy >> 8; return ++k < Math.max(1, a[4]); };
  },
  converger(s, a) {
    const c = this.posicion(this.lado(a[0] ? OBJETIVO : ATAQUE));
    trayecto(s, c.x + a[2], c.y + a[3], c.x, c.y, Math.max(1, a[4]));
  },
  convergerAtk(s, a) {
    const c = this.centro(ATAQUE);
    trayecto(s, c.x + a[0], c.y + a[1], c.x, c.y, Math.max(1, a[2]));
  },
  absorber(s, a) {
    const p0 = this.centro(OBJETIVO), p1 = this.centro(ATAQUE), sg = this.signo();
    trayecto(s, p0.x + sg * a[0], p0.y + a[1], p1.x, p1.y, Math.max(1, a[3]), a[2]);
  },
  energia(s, a) {
    const c = this.posicion(this.lado(a[0] ? OBJETIVO : ATAQUE));
    s.x = c.x + a[1]; s.y = c.y + a[2];
    let k = 0;
    s.upd = () => { s.y2 -= Math.max(1, a[3]); return k++ < 24; };
  },
  aleatorio(s, a) {
    const c = this.posicion(this.lado(a[0] ? OBJETIVO : ATAQUE));
    const r = Math.max(4, Math.abs(a[1]));
    s.x = c.x + Math.round((Math.random() * 2 - 1) * r);
    s.y = c.y + Math.round((Math.random() * 2 - 1) * r);
    iniciarCuadros(s, a[2]);
    s.upd = () => !animTermino(s);
  },
};
COMPORTAMIENTOS.linealD3 = COMPORTAMIENTOS.orbita;

// ------------------------------------------------------------ más rutinas del juego (aproximadas)
// Reconocidas emparejando las plantillas de la ROM con las de pokeemerald-expansion por el orden en que
// aparecen en el guion de cada movimiento. En cada una va el nombre de la función del juego que imita.

const bat = (v) => (v === 0 ? ATAQUE : OBJETIVO);
const alAzar = (n) => Math.floor(Math.random() * n);

// Gira la partícula para que apunte en la dirección (dx, dy), como ArcTan2Neg + TrySetSpriteRotScale
function apuntar(s, dx, dy) {
  if (!s.af) { s.af = { sec: null, fin: true }; s.xs = 256; s.ys = 256; }
  s.rot = Math.round(-Math.atan2(dy, dx) / (2 * Math.PI) * 65536) & 0xFFFF;
}

// Se mueve (vx, vy) por cuadro durante "dur" cuadros; en 8.8 si fijo (TranslateSpriteLinear[FixedPoint])
function avanzar(s, vx, vy, dur, fijo = true) {
  let fx = 0, fy = 0, k = 0;
  s.upd = () => {
    fx += vx; fy += vy;
    s.x2 = fijo ? fx >> 8 : fx; s.y2 = fijo ? fy >> 8 : fy;
    return ++k < Math.max(1, dur);
  };
}

// Se va de lado subiendo y bajando, y parpadea al final (AnimDizzyPunchDuck, AnimParticleBurst)
function zigzag(s, vx, amp) {
  let fx = 0, ang = 0;
  s.upd = () => {
    fx += vx;
    s.x2 = fx >> 8; s.y2 = Math.round(sen(ang, amp));
    ang = (ang + 3) & 255;
    if (ang > 100) s.oculto = ang % 2 === 1;
    return ang <= 120;
  };
}

// Cae hasta su lugar y parpadea 10 cuadros (SpriteCB_FallingObject, AnimMudSportDirtFalling)
function caida(s, vel) {
  let fase = 0, k = 0;
  s.upd = () => {
    if (fase === 0) { s.y2 += vel; if (s.y2 >= 0) { s.y2 = 0; fase = 1; } return true; }
    s.oculto = !s.oculto;
    return ++k < 10;
  };
}

// Sube 4 pixeles por cuadro hasta salir por arriba (AnimMudSportDirtRising)
function subir(s, x, y, dx) {
  s.x = x; s.y = y;
  let k = 0;
  s.upd = () => {
    if (++k > 1) { k = 0; s.x += dx; }
    s.y -= 4;
    return s.y >= -4;
  };
}

// Llama que avanza unos cuadros y se queda hasta el final (AnimLargeFlame_Step)
function llamaLarga(s, a, rival) {
  s.x += rival ? -a[0] : a[0]; s.y += a[1];
  const vx = rival ? -a[4] : a[4];
  let k = 0;
  s.upd = () => {
    k++;
    if (k < a[3]) { s.x2 += vx; s.y2 += a[5]; }
    return k < Math.max(1, a[2]);
  };
}

Object.assign(COMPORTAMIENTOS, {
  // AnimGrowingChargeOrb: sobre un Pokémon hasta que acaba su animación afín
  orbeCrece(s, a) { this.enBatallador(s, bat(a[0]), [0, 0]); s.d.t = 0; s.upd = () => (s.af?.sec ? !s.af.fin : ++s.d.t < 30); },
  // AnimUproarRing: un anillo sobre el Pokémon (con su segunda animación afín)
  anillo(s, a) { iniciarAfin(s, 1); this.enBatallador(s, bat(a[2]), a); s.upd = () => !animTermino(s); },
  // AnimHyperBeamOrb: orbes que salen disparados hacia el objetivo
  rafaga(s) {
    iniciarCuadros(s, alAzar(8));
    const p0 = this.centro(ATAQUE), p1 = this.centro(OBJETIVO);
    trayecto(s, p0.x + this.signo() * 20, p0.y, p1.x, p1.y, 12 + alAzar(6));
  },
  // AnimFlyBallUp: el atacante sube y se va de la pantalla (queda oculto hasta AnimFlyBallAttack)
  subirVolar(s, a) {
    this.enBatallador(s, ATAQUE, a);
    this.mon[this.lado(ATAQUE)].oculto = true;
    let espera = a[2], vel = 0;
    s.upd = () => {
      if (espera > 0) espera--; else vel += a[3];
      s.y2 -= vel >> 8;
      return s.y + s.y2 >= -32;
    };
  },
  // AnimFlyBallAttack: baja desde la esquina contra el objetivo y el atacante vuelve a verse
  caerVolar(s, a) {
    const rival = this.atacanteRival(), p1 = this.centro(OBJETIVO), m = this.mon[this.lado(ATAQUE)];
    if (rival) iniciarAfin(s, 1);
    trayecto(s, rival ? 272 : -32, -32, p1.x, p1.y, a[0]);
    const ir = s.upd;
    s.upd = () => { if (ir()) return true; m.oculto = false; return false; };
  },
  // AnimDizzyPunchDuck y AnimParticleBurst
  pato(s, a) { this.enBatallador(s, OBJETIVO, a); zigzag(s, a[2], a[3]); },
  estallido(s, a) { zigzag(s, a[0], a[1]); },
  // AnimJumpKick / AnimSlideHandOrFootToTarget (AnimTravelDiagonally): se desliza en diagonal junto a un Pokémon
  pataDiagonal(s, a) {
    iniciarCuadros(s, a[6]);
    const b = bat(a[5]), c = this.centro(b);
    this.enBatallador(s, b, a);
    trayecto(s, s.x, s.y, c.x + (this.atacanteRival() ? -a[2] : a[2]), c.y + a[3], a[4]);
  },
  // SpriteCB_SurroundingRing: un anillo que sube por el atacante
  anilloSube(s) { const c = this.centro(ATAQUE); trayecto(s, c.x, c.y + 40, c.x, c.y - 32, 13); },
  // SpriteCB_FallingObject: cae desde arriba sobre un Pokémon y parpadea
  caer(s, a) {
    const c = this.centro(bat(a[3]));
    s.x = c.x; s.x2 = a[0]; s.y = a[1]; s.y2 = -a[1];
    if (esPropio(this.lado(OBJETIVO))) { s.y += 45; s.y2 -= 45; }
    caida(s, Math.max(1, a[2]));
  },
  // AnimMoveTwisterParticle: gira alrededor del objetivo mientras sube
  tornado(s, a) {
    const c = this.centro(OBJETIVO);
    s.x = c.x; s.y = c.y + 32;
    let sube = a[1], ang = 0, k = Math.max(1, a[0]);
    s.upd = () => {
      if (sube === 255) s.y -= 2; else if (sube > 0) { s.y -= 2; sube -= 2; }
      ang += a[2];
      if (k < a[4]) ang += a[2];
      ang &= 255;
      s.x2 = Math.round(cos(ang, a[3])); s.y2 = Math.round(sen(ang, 5));
      return --k > 0;
    };
  },
  // AnimOrbitScatter: salen del atacante hacia todos lados
  dispersar(s, a) {
    const c = this.centro(ATAQUE);
    s.x = c.x; s.y = c.y;
    const vx = Math.trunc(sen(a[0], 10)), vy = Math.trunc(cos(a[0], 7));
    s.upd = () => {
      s.x2 += vx; s.y2 += vy;
      const x = s.x + s.x2, y = s.y + s.y2;
      return x >= -16 && x <= 256 && y >= -16 && y <= 160;
    };
  },
  // AnimStompFoot: el pie espera arriba y baja sobre el objetivo
  pisoton(s, a) {
    this.enBatallador(s, OBJETIVO, a);
    const c = this.centro(OBJETIVO), x0 = s.x, y0 = s.y, espera = Math.max(0, a[2]);
    let k = 0;
    s.upd = () => {
      k++;
      if (k > espera) {
        const t = Math.min(1, (k - espera) / 6);
        s.x2 = Math.round((c.x - x0) * t); s.y2 = Math.round((c.y - y0) * t);
      }
      return k < espera + 21;
    };
  },
  // AnimGrantingStars (TranslateSpriteLinearFixedPoint)
  estrellas(s, a) { this.enBatallador(s, bat(a[2]), a); avanzar(s, a[3], a[4], a[5]); },
  // AnimMudSportDirt: el lodo sube del atacante o cae desde arriba
  barro(s, a) {
    s.extra = 1;
    if (a[0] === 0) { const c = this.centro(ATAQUE); subir(s, c.x + a[1], c.y + a[2], a[1] > 0 ? 1 : -1); return; }
    s.x = a[1]; s.y = a[2]; s.y2 = -a[2];
    caida(s, 4);
  },
  // SpriteCB_Geyser: chorros que suben desde el atacante
  geiser(s, a) { const c = this.centro(ATAQUE); subir(s, c.x + a[1], c.y + a[2], a[1] > 0 ? 1 : -1); },
  // AnimOrbitFast: giran rápido alrededor del atacante, se abren y se cierran
  orbitaRapida(s, a) {
    const c = this.centro(ATAQUE), n = Math.max(1, a[0]);
    s.x = c.x; s.y = c.y;
    let ang = a[1] & 255, k = 0;
    s.upd = () => {
      k++;
      const t = k <= n ? k : Math.max(0, 2 * n - k);
      s.x2 = Math.round(sen(ang, Math.min(40, t * 4))); s.y2 = Math.round(cos(ang, Math.min(10, t)));
      ang = (ang + 9) & 255;
      return k < 2 * n;
    };
  },
  // AnimPetalDanceBigFlower / SmallFlower: flores que bajan meciéndose junto al atacante
  flor(s, a) {
    this.enBatallador(s, ATAQUE, a);
    const c = this.centro(ATAQUE), y0 = s.y, dur = Math.max(1, a[3]);
    let k = 0;
    s.upd = () => { k++; s.y2 = Math.round((c.y + a[2] - y0) * k / dur); s.x2 = Math.round(sen(k * 4, 16)); return k < dur; };
  },
  // SpriteCB_SpriteOnMonForDuration: sobre un Pokémon un rato
  enMonDura(s, a) {
    const c = this.centro(bat(a[0]));
    s.x = c.x + a[1]; s.y = c.y + a[2];
    s.d.t = 0; s.upd = durar(s, 30);
  },
  // AnimBlackSmoke: humo que se va de lado parpadeando
  humo(s, a) {
    s.x += a[0]; s.y += a[1];
    const v = a[3] ? -a[2] : a[2];
    let f = 0, n = a[4];
    s.upd = () => {
      if (n <= 0) return false;
      s.x2 = f >> 8; f += v; s.oculto = !s.oculto; n--;
      return true;
    };
  },
  // AnimFlyingParticle: cruza la pantalla de lado a lado en onda (hojas y plumas del viento)
  volando(s, a) {
    const b = this.lado(a[6] ? OBJETIVO : ATAQUE), rival = !esPropio(b), vx = rival ? a[3] : -a[3];
    s.x = rival ? -16 : 256;
    s.y = a[5] === 2 ? this.posicion(b).y + a[0] : a[5] === 3 ? this.centro(OBJETIVO).y + a[0] : a[0];
    let k = 0, ang = a[2] & 255;
    s.upd = () => {
      s.y2 = Math.round(sen(ang, a[1])); s.x2 = vx * k;
      ang = (a[4] * k) & 255;
      k++;
      const x = s.x + s.x2;
      return rival ? x < 248 : x > -16;
    };
  },
  // AnimCuttingSlice: un corte curvo sobre el objetivo
  corte(s, a) {
    const c = this.centro(OBJETIVO), dir = a[2] === 0 ? 1 : -1;
    s.x = c.x + dir * a[0]; s.y = c.y + a[1] + (esPropio(this.lado(OBJETIVO)) ? 8 : 0);
    let vx = -0x400 * dir, vy = 0x400, fx = 0, fy = 0, k = 0;
    s.upd = () => {
      if (k < 20) {
        fx += vx; fy += vy; vx += 0x18 * dir; vy -= 0x18;
        s.x2 = fx >> 8; s.y2 = fy >> 8; s.hf = dir < 0 ? 1 : 0;
      }
      return ++k < 23;
    };
  },
  // AnimSporeParticle: esporas que caen girando sobre el objetivo
  espora(s, a) {
    this.enBatallador(s, OBJETIVO, a);
    iniciarCuadros(s, a[4]);
    let ang = a[2] & 255, fy = 0, n = a[3];
    s.upd = () => {
      s.x2 = Math.round(sen(ang, 32));
      fy += 24;
      s.y2 = Math.round(cos(ang, -3)) + (fy >> 8);
      ang = (ang + 2) & 255;
      return --n > -1;
    };
  },
  // AnimHyperVoiceRing: un anillo que va de un Pokémon al otro
  anilloViaje(s, a) {
    const p0 = this.centro(a[5] === 0 ? ATAQUE : OBJETIVO), p1 = this.centro(a[5] === 0 ? OBJETIVO : ATAQUE);
    trayecto(s, p0.x, p0.y, p1.x, p1.y, 16);
  },
  // AnimDirtScatter: tierra que vuela del atacante a un punto al azar del objetivo
  tierraDispersa(s, a) {
    this.enBatallador(s, ATAQUE, a);
    const c = this.centro(OBJETIVO);
    trayecto(s, s.x, s.y, c.x + alAzar(33) - 16, c.y + alAzar(33) - 16, 20 + alAzar(10), -12);
  },
  // AnimCrossImpact (WaitAnimForDuration): quieto sobre un Pokémon un rato
  esperar(s, a) { this.enBatallador(s, bat(a[2]), a); s.d.t = 0; s.upd = durar(s, Math.max(1, a[3])); },
  // AnimSludgeBombHitParticle: gotas que salpican desde el objetivo
  salpicar(s, a) { trayecto(s, s.x, s.y, s.x + a[0], s.y + a[1], Math.max(1, a[2]), -8); },
  // AnimConversion: sobre el atacante hasta que el guion ponga el argumento 7 en -1
  conversion(s, a) {
    const c = this.centro(ATAQUE);
    s.x = c.x + a[0]; s.y = c.y + a[1];
    s.upd = () => this.actual?.args[7] !== -1;
  },
  // AnimDragonDanceOrb: orbes que giran alrededor del atacante, cada vez más abiertos
  danzaDragon(s, a) {
    const c = this.centro(ATAQUE);
    s.x = c.x; s.y = c.y;
    let ang = a[0] & 255, k = 0;
    s.upd = () => {
      k++;
      const r = Math.min(28, k);
      s.x2 = Math.round(sen(ang, r)); s.y2 = Math.round(cos(ang, r));
      ang = (ang + 8) & 255;
      return k < 64;
    };
  },
  // AnimTealAlert: rayitas alrededor del objetivo, apuntando hacia afuera
  alerta(s, a) {
    this.enBatallador(s, OBJETIVO, a);
    const c = this.centro(OBJETIVO);
    apuntar(s, s.x - c.x, s.y - c.y);
    s.rot = (s.rot + 0x6000) & 0xFFFF;
    s.d.t = 0; s.upd = durar(s, Math.max(1, a[2]));
  },
  // AnimTearDrop: lágrimas que saltan de la cara
  lagrima(s, a) {
    const c = this.centro(bat(a[0])), lado = a[1] & 1 ? -1 : 1, alto = a[1] >= 2 ? 8 : 0;
    s.extra = 4;
    trayecto(s, c.x + lado * 8, c.y - 8 + alto, c.x + lado * 28, c.y + 16, 20, -14);
  },
  // AnimAcidPoisonDroplet: gotas que caen sobre el objetivo
  gotaAcida(s, a) {
    const sg = this.atacanteRival() ? -1 : 1, x = s.x + sg * a[0], y = s.y + a[1];
    trayecto(s, x, y, x + sg * a[2], y + a[3], Math.max(1, a[4]));
  },
  // AnimFirePlume (desde el atacante) y AnimLargeFlame (desde el objetivo)
  llamaGrande(s, a) { const c = this.centro(ATAQUE); s.x = c.x; s.y = c.y; llamaLarga(s, a, this.atacanteRival()); },
  llamaGrandeObj(s, a) { llamaLarga(s, a, this.atacanteRival()); },
  // AnimMoveParticleBeyondTarget: va hacia el objetivo y sigue de largo hasta salir de la pantalla
  masAlla(s, a) {
    this.enBatallador(s, ATAQUE, a);
    const c = this.centro(OBJETIVO), dur = Math.max(1, a[4]);
    const vx = (c.x + (this.atacanteRival() ? -a[2] : a[2]) - s.x) / dur, vy = (c.y + a[3] - s.y) / dur;
    let k = 0;
    s.upd = () => {
      k++;
      s.x2 = Math.round(vx * k); s.y2 = Math.round(vy * k);
      const x = s.x + s.x2, y = s.y + s.y2;
      return x > -32 && x < 272 && y > -32 && y < 192;
    };
  },
  // AnimFireCross (TranslateSpriteLinear): unos pixeles por cuadro
  cruzFuego(s, a) { s.x += a[0]; s.y += a[1]; avanzar(s, a[3], a[4], a[2], false); },
  // AnimWavyMusicNotes / AnimJaggedMusicNote / AnimSlowFlyingMusicNotes: notas que van al objetivo en onda
  nota(s) {
    const p0 = this.centro(ATAQUE), c = this.centro(OBJETIVO), dur = 40;
    s.x = p0.x; s.y = p0.y;
    let k = 0;
    s.upd = () => {
      k++;
      s.x2 = Math.round((c.x - p0.x) * k / dur);
      s.y2 = Math.round((c.y - p0.y) * k / dur + sen(k * 12, 8));
      return k < dur;
    };
  },
  // AnimSweetScentPetal: pétalos que cruzan la pantalla
  petalo(s, a) {
    const deTi = !this.atacanteRival();
    s.x = deTi ? 0 : 240; s.y = deTi ? a[0] : a[0] - 30;
    iniciarCuadros(s, a[1]);
    let ang = 0;
    s.upd = () => {
      ang += 3;
      s.x += deTi ? 5 : -5; s.y += deTi ? -1 : 1;
      s.y2 = Math.round((deTi ? sen : cos)(ang & 255, 16));
      return deTi ? s.x <= 240 : s.x >= 0;
    };
  },
  // AnimBowMon: el atacante se echa para atrás, luego hacia adelante y vuelve
  reverencia(s, a) {
    s.oculto = true;
    const m = this.mon[this.lado(ATAQUE)], sg = this.atacanteRival() ? 1 : -1;
    const destino = a[0] === 0 ? sg * 12 : a[0] === 1 ? -sg * 8 : a[0] === 2 ? m.x2 : 0;
    s.upd = this.moverMon(m, destino, 0, 6);
  },
  // AnimPoisonJabProjectile: un piquete que va hacia el objetivo, apuntando
  piquete(s, a) {
    this.enBatallador(s, OBJETIVO, a);
    const c = this.centro(OBJETIVO);
    apuntar(s, c.x - s.x, c.y - s.y);
    trayecto(s, s.x, s.y, c.x, c.y, Math.max(1, a[2]));
  },
  // AnimOutrageFlame: llamas que salen del atacante (8.8)
  llamaFuera(s, a) {
    const c = this.centro(ATAQUE), r = this.atacanteRival();
    s.x = c.x + (r ? -a[0] : a[0]); s.y = c.y + a[1];
    avanzar(s, r ? -a[3] : a[3], r ? -a[4] : a[4], a[2]);
  },
  // AnimWaterPulseBubble: burbujas que suben meciéndose
  burbujaPulso(s, a) {
    s.x = a[0]; s.y = a[1];
    let fy = 0, ang = 0, n = Math.max(1, a[5]);
    s.upd = () => {
      fy -= a[2]; s.y2 = Math.trunc(fy / 10);
      ang = (ang + a[3]) & 255; s.x2 = Math.round(sen(ang, a[4]));
      return --n > 0;
    };
  },
  // AnimOverheatFlame: llamas que salen del atacante en todas direcciones
  sobrecalor(s, a) {
    const c = this.centro(ATAQUE);
    const vx = Math.trunc(cos(a[1], a[2])), vy = Math.trunc(sen(a[1], Math.trunc(a[2] * 3 / 5)));
    s.x = c.x + vx * a[0]; s.y = c.y + a[4] + vy * a[0];
    let fx = 0, fy = 0, k = 0;
    s.upd = () => { fx += vx; fy += vy; s.x2 = Math.trunc(fx / 10); s.y2 = Math.trunc(fy / 10); return ++k <= Math.max(1, a[3]); };
  },
  // AnimElectricPuff: chispazo sobre un Pokémon
  puff(s, a) { const c = this.centro(bat(a[0])); s.x = c.x; s.y = c.y; s.x2 = a[1]; s.y2 = a[2]; s.upd = () => !s.an.fin; },
  // AnimDracoMeteorRock
  meteoro(s, a) {
    const sg = esPropio(this.lado(OBJETIVO)) ? -1 : 1, x = s.x, y = s.y;
    trayecto(s, x + sg * a[0], y + a[1], x + sg * a[2], y + a[3], Math.max(1, a[4]));
  },
  // AnimRaiseSprite: sube (o baja) desde el atacante
  elevar(s, a) {
    iniciarCuadros(s, a[4]);
    this.enBatallador(s, ATAQUE, a);
    trayecto(s, s.x, s.y, s.x, s.y + a[2], Math.max(1, a[3]));
  },
  // AnimRockTomb: rocas que caen y se quedan un rato
  tumba(s, a) {
    iniciarCuadros(s, a[4]);
    s.x2 = a[0];
    let y = -64, k = 0;
    s.y2 = y;
    s.upd = () => {
      if (y < a[1]) { y = Math.min(a[1], y + 8); s.y2 = y; return true; }
      return ++k < Math.max(8, a[3]);
    };
  },
  // AnimFlyUpTarget: sube desde abajo del objetivo
  subeObjetivo(s, a) {
    this.enBatallador(s, OBJETIVO, a);
    s.y2 = 16 + a[1];
    const v = Math.max(1, a[3]);
    s.upd = () => { if (s.y2 <= a[2]) return false; s.y2 -= v; return true; };
  },
  // SpriteCB_RandomCentredHits: golpes en lugares al azar del Pokémon
  golpeAzar(s, a) {
    iniciarAfin(s, a[1] === -1 ? alAzar(4) : a[1]);
    const c = this.centro(bat(a[0]));
    s.x = c.x + alAzar(33) - 16; s.y = c.y + alAzar(33) - 16;
    s.d.t = 0;
    s.upd = () => (s.af?.sec ? !s.af.fin : ++s.d.t < 12);
  },
  // AnimDragonRageFirePlume: sobre un Pokémon hasta que acaba su animación
  llamaSitio(s, a) {
    const c = this.centro(bat(a[0]));
    s.x = c.x + this.signo() * a[1]; s.y = c.y + a[2];
    s.upd = () => !s.an.fin;
  },
  // AnimSmallDriftingBubbles: burbujitas que suben meciéndose sobre el objetivo
  burbujas(s, a) {
    s.extra = 8;
    this.enBatallador(s, OBJETIVO, a);
    const amp = 4 + alAzar(8), vel = 1 + alAzar(2);
    let k = 0;
    s.upd = () => { k++; s.y2 = -Math.round(k * vel / 2); s.x2 = Math.round(sen(k * 6, amp)); return k < 40; };
  },
  // AnimWeatherBallDown: la bola cae del cielo sobre el objetivo
  bolaClima(s, a) {
    const x1 = s.x + a[4], y1 = s.y + a[5], tuyo = esPropio(this.lado(OBJETIVO));
    trayecto(s, x1 + (tuyo ? 30 : -30), a[5] - (tuyo ? 20 : 80), x1, y1, Math.max(1, a[2]));
  },
});

// ------------------------------------------------------------ tareas visuales

function sacudida(a) {
  const m = this.mon[this.lado(a[0])];
  let veces = Math.max(1, a[3]), signo = 1, k = 0;
  const espera = Math.max(0, a[4]);
  m.x2 = a[1]; m.y2 = a[2];
  return {
    bloquea: true,
    upd: () => {
      if (k++ < espera) return true;
      k = 0;
      signo = -signo;
      m.x2 = a[1] * signo; m.y2 = a[2] * signo;
      if (--veces <= 0) { m.x2 = 0; m.y2 = 0; return false; }
      return true;
    },
  };
}

// Cambia un tinte de "ini" a "fin" (en dieciseisavos), un paso cada "espera"+1 cuadros
function fundirTinte(aplicar, ini, fin, espera, idaYVuelta = 0) {
  ini = Math.max(0, Math.min(16, ini)); fin = Math.max(0, Math.min(16, fin)); // el coeficiente del GBA va de 0 a 16
  let coef = ini, k = 0, vueltas = idaYVuelta * 2, objetivo = fin;
  aplicar(coef);
  return () => {
    if (k++ < espera) return true;
    k = 0;
    if (coef !== objetivo) { coef += objetivo > coef ? 1 : -1; aplicar(coef); }
    if (coef === objetivo) {
      if (vueltas > 1) { vueltas--; objetivo = objetivo === fin ? ini : fin; return true; }
      return false;
    }
    return true;
  };
}

const TAREAS = {
  sacudir: sacudida,
  sacudir2: sacudida,
  sacudirSitio: sacudida,
  temblor(a) {
    const todos = a[0] >= 4;
    const mons = todos ? this.mon : [this.mon[this.lado(a[0])]];
    const amp = Math.max(1, Math.round(a[1] / 3));
    let k = 0;
    return {
      bloquea: true,
      upd: () => {
        k++;
        for (const m of mons) m.x2 = k % 2 ? amp : -amp;
        if (todos && this.fondo) this.fondo.x = k % 2 ? amp : -amp;
        if (k >= Math.max(1, a[2])) { for (const m of mons) m.x2 = 0; if (this.fondo && !this.fondo.vx) this.fondo.x = 0; return false; }
        return true;
      },
    };
  },
  elipse(a) {
    const m = this.mon[this.lado(a[0])];
    const paso = 1 << Math.max(0, Math.min(5, a[4]));
    let ang = 0, ciclos = Math.max(1, a[3]);
    return {
      bloquea: true,
      upd: () => {
        m.x2 = Math.round(sen(ang, a[1]));
        m.y2 = Math.round(-cos(ang, a[2]) + a[2]);
        ang += paso;
        if (ang >= 256) { ang -= 256; if (--ciclos <= 0) { m.x2 = 0; m.y2 = 0; return false; } }
        return true;
      },
    };
  },
  mecer(a) {
    const m = this.mon[this.lado(a[4])];
    let ang = 0;
    const fin = Math.max(1, a[3]) * 65536, paso = Math.max(256, Math.abs(a[2])), signo = a[2] < 0 ? -1 : 1;
    return {
      bloquea: true,
      upd: () => {
        ang += paso;
        const v = Math.round(Math.sin((ang / 65536) * Math.PI * 2) * a[1]) * signo;
        if (a[0] === 0) m.x2 = v; else m.y2 = v;
        if (ang >= fin) { m.x2 = 0; m.y2 = 0; return false; }
        return true;
      },
    };
  },
  aplastar(a) {
    const m = this.mon[this.lado(a[3])];
    const dur = Math.max(1, a[2]);
    let k = 0;
    return {
      bloquea: true,
      upd: () => {
        k++;
        const f = k <= dur ? k : dur * 2 - k;
        m.xs = 256 + a[0] * f; m.ys = 256 + a[1] * f;
        if (k >= dur * 2) { m.xs = 256; m.ys = 256; return false; }
        return true;
      },
    };
  },
  moverYVolver(a) {
    const m = this.mon[this.lado(a[0])];
    const sg = !esPropio(this.lado(a[0])) ? -1 : 1;
    const fases = [[a[1] * sg, Math.max(1, a[2])], [a[1] * sg, Math.max(0, a[3])], [a[5] * sg, Math.max(1, a[4])], [0, Math.max(1, a[6])]];
    let i = 0, k = 0, desde = 0;
    return {
      bloquea: true,
      upd: () => {
        const [x, dur] = fases[i];
        k++;
        m.x2 = dur ? Math.round(desde + (x - desde) * Math.min(1, k / dur)) : x;
        if (k >= dur) { desde = x; i++; k = 0; if (i >= fases.length) { m.x2 = 0; return false; } }
        return true;
      },
    };
  },
  mezcla(a) {
    const color = color555(a[4]);
    return { bloquea: true, upd: fundirTinte((c) => this.aplicarTinte(a[0], color, c), a[2], a[3], Math.max(0, a[1])) };
  },
  mezclaCiclo(a) {
    const color = color555(a[5]);
    return { bloquea: true, upd: fundirTinte((c) => this.aplicarTinte(a[0], color, c), a[3], a[4], Math.max(0, a[1]), Math.max(1, a[2])) };
  },
  mezclaTag(a) {
    const tag = a[0] & 0xFFFF, color = color555(a[4]);
    const aplicar = (c) => { if (c > 0) this.tintesTag.set(tag, { color, a: Math.min(16, c) / 16 }); else this.tintesTag.delete(tag); };
    return { bloquea: true, upd: fundirTinte(aplicar, a[2], a[3], Math.max(0, a[1])) };
  },
  destelloMon(a) {
    const m = this.mon[this.lado(a[0])];
    const color = color555(a[1]);
    return { bloquea: true, upd: fundirTinte((c) => { m.tinte = c > 0 ? { color, a: c / 16 } : null; }, 0, Math.max(1, a[2]), Math.max(0, a[3]), Math.max(1, a[4])) };
  },
  deslizarFondo(a) {
    if (this.fondo) {
      const inv = a[2] && this.atacanteRival();
      this.fondo.vx = inv ? -a[0] : a[0];
      this.fondo.vy = inv ? -a[1] : a[1];
      this.fondo.parar = a[3];
    } else this.fondoPendiente = a;
    return null;
  },
  se(a) { this.tocar(a[0], a[1]); return null; },
  seDoble(a) { this.tocar(a[0], 0); this.tocar(a[1], 0); return null; },
  seBucle(a) {
    const cada = Math.max(1, a[6] || 8), veces = Math.min(16, Math.max(1, a[4]));
    for (let k = 0; k < veces; k++) {
      const pan = Math.round(a[1] + (a[2] - a[1]) * (veces > 1 ? k / (veces - 1) : 0));
      this.sonidos.push({ en: this.actual.cuadro + Math.max(0, a[5]) + k * cada, id: a[0], pan });
    }
    return null;
  },
};
