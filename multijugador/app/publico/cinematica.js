// Las cinemáticas del juego: los personajes caminan, saltan, sacan un ¡!, la cámara se va a otro lado, la pantalla se
// funde... Cada escena la sacó herramientas/cinematicas.mjs de la ROM (datos/cinematicas.json) y el servidor manda la
// que toca ({ t: 'cinematica' }). Aquí solo se reproduce, un cuadro a la vez (60 por segundo), sin tocar el mapa ni a
// los demás: los actores son copias que viven lo que dura la escena. Funciona sin navegador (ver pruebas).
//
// escena: { ops, actores: { id: [sprite, x, y, dir, seVe, especie?] }, inicio: [x, y, dir] }. (con especie, es un POKéMON) Los ids son los de la ROM: 255 eres
// tú y 127 la cámara. ops: [qué, ...datos] en orden:
//   t texto,pregunta · m quién,[pasos] · w quién (espera; 0 = el último que se movió) · d cuadros · se/fan/mus n
//   musfin (vuelve la del mapa) · musfuera/musdentro · f modo (0 aclara, 1 a negro, 2 aclara del blanco, 3 a blanco)
//   + quién,x,y,dir · - quién · xy quién,x,y · dir quién,dir · ver/tapar quién · puerta x,y,abre · grito especie
//   clima nombre · tiembla v,h,veces,cada · cam 1|0 · orbe 1|0 · destello x,y · pajaro quién · obj nombre,cuántos

export const JUGADOR = 255, CAMARA = 127;
const D4 = [[0, 0], [0, 1], [0, -1], [-1, 0], [1, 0]]; // 1 abajo, 2 arriba, 3 izquierda, 4 derecha
const DIAGONAL = [[-1, -1, 2], [1, -1, 2], [-1, 1, 1], [1, 1, 1]]; // arriba-izq, arriba-der, abajo-izq, abajo-der

// Los MOVEMENT_ACTION_* del juego que se repiten en las cuatro direcciones: desde, casillas, cuadros que duran y cómo
const CUATRO = [
  [0x00, 0, 1, { giro: true }], [0x04, 1, 32], [0x08, 1, 16], [0x0C, 2, 32, { alto: 12 }], [0x15, 1, 8],
  [0x19, 0, 32], [0x1D, 0, 16], [0x21, 0, 8], [0x25, 0, 4], [0x29, 1, 6], [0x2D, 1, 4], [0x31, 1, 2, { desliza: true }],
  [0x35, 1, 8, { correr: true }], [0x3A, 1, 32, { alto: 6 }], [0x42, 1, 16, { alto: 10 }], [0x46, 0, 16, { alto: 12 }],
  [0xA2, 1, 11, { correr: true }], [0xA6, 1, 32],
];
const GESTOS = { 0x56: 'admiracion', 0x57: 'pregunta', 0x58: 'corazon', 0x9E: 'equis', 0x9F: 'doble' };
const ESPERAS = { 0x10: 1, 0x11: 2, 0x12: 4, 0x13: 8, 0x14: 16, 0x4F: 32, 0x59: 32, 0x5A: 32, 0x5B: 32 };

// Un paso de la ROM: { dx, dy, dir, t, ... } (sin dx ni dy no cambia de casilla)
const memo = new Map();
export function pasoDe(a) {
  if (!memo.has(a)) memo.set(a, leerPaso(a));
  return memo.get(a);
}
function leerPaso(a) {
  for (const [de, n, t, mas] of CUATRO) {
    if (a < de || a > de + 3) continue;
    const dir = a - de + 1;
    return { dx: D4[dir][0] * n, dy: D4[dir][1] * n, dir, t, ...mas };
  }
  for (const [de, t] of [[0x8C, 16], [0x90, 32], [0xAE, 8]]) {
    if (a < de || a > de + 3) continue;
    const [dx, dy, dir] = DIAGONAL[a - de];
    return { dx, dy, dir, t };
  }
  if (a >= 0x4A && a <= 0x4D) return { dx: 0, dy: 0, dir: a - 0x4A + 1, t: 16, alto: 12, acaba: [2, 1, 4, 3][a - 0x4A] }; // salta y se voltea
  if (a === 0x62 || a === 0x63) return { dx: 0, dy: 1, dir: 1, t: 16 };
  if (a === 0x96 || a === 0x97) return { dx: a === 0x96 ? -1 : 1, dy: 0, dir: a === 0x96 ? 3 : 4, t: 16 };
  if (GESTOS[a]) return { gesto: GESTOS[a], t: 0 };
  if (ESPERAS[a]) return { t: ESPERAS[a] };
  if (a === 0x3E || a === 0x3F) return { hacia: a === 0x3E ? 1 : -1, t: 1 }; // mira al jugador (o al revés)
  if (a === 0x4E) return { original: true, t: 1 };
  if (a === 0x40 || a === 0x41) return { fijo: a === 0x40, t: 0 };
  if (a === 0x52 || a === 0x53 || a === 0x94 || a === 0x95) return { sinAnimar: a === 0x52 || a === 0x94, t: 0 };
  if (a === 0x54 || a === 0x55) return { seVe: a === 0x55, t: 0 };
  if (a === 0x9C || a === 0x9D) return { vuela: a === 0x9C ? 1 : -1, t: 32 };
  return { t: 0 };
}

// Dónde queda alguien después de esos pasos (para el extractor y el servidor): cambia p { x, y, dir }
export function desplazar(p, pasos) {
  let fijo = false;
  for (const a of pasos) {
    const q = pasoDe(a);
    if (q.fijo !== undefined) fijo = q.fijo;
    p.x += q.dx ?? 0; p.y += q.dy ?? 0;
    if (q.dir && !fijo) p.dir = q.acaba ?? q.dir;
  }
  return p;
}

export const mirarHacia = (a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 4 : 3) : (dy > 0 ? 1 : 2);
};

const FUNDIDO = 24; // cuadros
const DURA_GESTO = 60;

export class Cinematica {
  // teatro: lo que pone el navegador (o la prueba): { yo, crear(id, sprite, x, y, dir), texto(texto, pregunta),
  // efecto(n), fanfarria(n), musica(n | null), grito(especie), puerta(x, y, abre), clima(nombre), alPaso(p, x0, y0, dx,
  // dy), objeto(nombre, cuántos, lo que dicen al dártelo o undefined) }. texto y objeto se cierran llamando a seguir(respuesta).
  constructor(escena, teatro) {
    this.ops = escena.ops;
    this.teatro = teatro;
    this.i = 0;
    this.pausa = 0;
    this.espera = null; // por qué no avanza: 'texto' | id del actor
    this.ultimo = JUGADOR;
    this.gente = new Map();
    this.velo = { v: 0, meta: 0, blanco: false };
    this.temblor = null;
    this.orbe = false;
    this.destello = null;
    this.pajaro = null;
    this.camara = null;
    this.vuelveCamara = false;
    this.terminada = false;
    const [x, y, dir] = escena.inicio;
    this.poner(JUGADOR, teatro.yo, x, y, dir, true);
    for (const [id, [s, ax, ay, adir, seVe, pk]] of Object.entries(escena.actores ?? {})) {
      this.poner(Number(id), teatro.crear(Number(id), s, ax, ay, adir, pk), ax, ay, adir, seVe !== 0);
    }
  }

  poner(id, p, x, y, dir, seVe) {
    const a = { id, p, cola: [], quieto: 0, original: dir, fijo: false, sinAnimar: false, seVe, gesto: null, alto: 0, vuela: 0 };
    this.situar(a, x, y, dir);
    this.gente.set(id, a);
    return a;
  }

  situar(a, x, y, dir) {
    const p = a.p;
    p.x = x; p.y = y; p.px = x * 16; p.py = y * 16;
    if (dir) p.dir = dir;
    p.mov = null;
    p.brinco = 0;
  }

  // El actor `id` (la cámara nace donde estás tú la primera vez que se mueve)
  actor(id) {
    if (!this.gente.has(id) && id === CAMARA) {
      const yo = this.teatro.yo;
      this.camara = this.poner(CAMARA, { x: yo.x, y: yo.y, dir: 1, px: 0, py: 0, mov: null, brinco: 0, pie: 0 }, yo.x, yo.y, 1, false).p;
    }
    return this.gente.get(id) ?? null;
  }

  get actores() { return [...this.gente.values()].filter((a) => a.id !== JUGADOR && a.id !== CAMARA && a.seVe); }
  get yoSeVe() { return this.gente.get(JUGADOR).seVe; }

  ocupado(a) { return Boolean(a && (a.p.mov || a.cola.length || a.quieto > 0)); }

  // Un cuadro. true: la escena terminó.
  tick() {
    if (this.terminada) return true;
    for (const a of this.gente.values()) this.mover(a);
    if (this.vuelveCamara && !this.camara?.mov) { this.gente.delete(CAMARA); this.camara = null; this.vuelveCamara = false; }
    const v = this.velo;
    if (v.v !== v.meta) v.v = v.meta > v.v ? Math.min(1, v.v + 1 / FUNDIDO) : Math.max(0, v.v - 1 / FUNDIDO);
    if (this.temblor && ++this.temblor.t >= this.temblor.n * this.temblor.cada) this.temblor = null;
    if (this.destello && ++this.destello.t > 40) this.destello = null;
    if (this.pajaro) { // un ave se lo lleva volando
      const a = this.gente.get(this.pajaro.quien);
      if (a) a.p.brinco = Math.max(0, this.pajaro.t - 16) * 4;
      if (++this.pajaro.t > 70) { if (a) { a.seVe = false; a.p.brinco = 0; } this.pajaro = null; }
    }
    if (this.pausa > 0) { this.pausa--; return false; }
    if (this.espera === 'texto' || v.v !== v.meta || this.temblor) return false;
    if (this.espera !== null) {
      if (this.ocupado(this.gente.get(this.espera))) return false;
      this.espera = null;
    }
    while (this.i < this.ops.length) if (this.hacer(this.ops[this.i++])) return false;
    if ([...this.gente.values()].some((a) => this.ocupado(a)) || this.pajaro || this.destello) return false;
    if (this.camara) { if (!this.vuelveCamara) this.hacer(['cam', 0]); return false; } // la cámara siempre vuelve contigo
    this.terminada = true;
    return true;
  }

  // Se cerró el texto (con la respuesta de una pregunta): no en una pregunta, se vuelve a hacer; y si a esa sí se le
  // puede decir que no (2), la escena se corta ahí
  seguir(respuesta = 1) {
    if (this.espera !== 'texto') return;
    this.espera = null;
    const pregunta = respuesta === 0 && this.ops[this.i - 1]?.[0] === 't' ? this.ops[this.i - 1][2] : 0;
    if (pregunta === 2) { this.no = true; this.i = this.ops.length; } else if (pregunta) this.i--;
  }

  // Hace una op; true si después hay que esperar
  hacer([op, a, b, c, d, e]) {
    const { teatro } = this;
    switch (op) {
      case 't': this.espera = 'texto'; teatro.texto(a, Boolean(b)); return true;
      case 'obj': this.espera = 'texto'; teatro.objeto(a, b, c); return true;
      case 'm': {
        const x = this.actor(a);
        if (!x) return false;
        x.cola.push(...b);
        this.ultimo = a;
        return false;
      }
      case 'w': this.espera = a || this.ultimo; return true;
      case 'd': this.pausa = a; return true;
      case 'se': teatro.efecto(a); return false;
      case 'fan': teatro.fanfarria(a); return false;
      case 'mus': teatro.musica(a); return false;
      case 'musfin': case 'musdentro': teatro.musica(undefined); return false; // la del mapa
      case 'musfuera': teatro.musica(null); return false;
      case 'f': this.velo.blanco = a >= 2; this.velo.meta = a % 2; if (this.velo.v === this.velo.meta) this.velo.v = 1 - this.velo.meta; return true;
      case '+': {
        const x = this.gente.get(a);
        if (!x) return false;
        this.situar(x, b, c, d);
        Object.assign(x, { seVe: true, original: d, cola: [], fijo: false, sinAnimar: false, vuela: 0 });
        return false;
      }
      case '-': case 'tapar': { const x = this.gente.get(a); if (x) x.seVe = false; return false; }
      case 'ver': { const x = this.gente.get(a); if (x) x.seVe = true; return false; }
      case 'xy': { const x = this.actor(a); if (x) this.situar(x, b, c, 0); return false; }
      case 'dir': { const x = this.gente.get(a); if (x) x.p.dir = b; return false; }
      case 'puerta': teatro.puerta(a, b, Boolean(c)); return false;
      case 'grito': teatro.grito(a); return false;
      case 'clima': teatro.clima(a); return false;
      case 'tiembla': this.temblor = { v: a, h: b, n: c, cada: d, t: 0 }; teatro.efecto(e ?? 207); return true;
      case 'cam': { // la cámara se separa de ti (y va a [b, c]), o vuelve contigo
        if (!a && !this.camara) return false;
        const x = this.actor(CAMARA), yo = this.teatro.yo;
        this.vuelveCamara = !a;
        return this.encuadrar(x, a ? b : yo.x, a ? c : yo.y);
      }
      case 'orbe': this.orbe = Boolean(a); return false;
      case 'destello': this.destello = { x: a, y: b, t: 0 }; this.pausa = 40; return true;
      case 'pajaro': this.pajaro = { quien: a, t: 0 }; return false;
      default: return false;
    }
  }

  // Lleva la cámara a (x, y) sin saltos (con la pantalla en negro, de golpe). true si tarda.
  encuadrar(a, x, y) {
    const p = a.p, dx = (x ?? p.x) - p.x, dy = (y ?? p.y) - p.y, n = Math.max(Math.abs(dx), Math.abs(dy));
    if (!n) return false;
    if (this.velo.v === 1) { this.situar(a, p.x + dx, p.y + dy, 0); return false; }
    p.mov = { dx, dy, t: 0, total: Math.min(150, Math.max(16, n * 4)) };
    p.x += dx; p.y += dy;
    this.espera = CAMARA;
    return true;
  }

  mover(a) {
    const p = a.p;
    if (a.gesto && ++a.gesto.t > DURA_GESTO) a.gesto = null;
    if (p.mov) {
      const m = p.mov;
      m.t++;
      const falta = 1 - m.t / m.total;
      p.px = (p.x - m.dx * falta) * 16;
      p.py = (p.y - m.dy * falta) * 16;
      p.brinco = Math.round((m.alto ? Math.sin(Math.PI * m.t / m.total) * m.alto : 0)
        + (m.vuela ? (m.vuela > 0 ? m.t / m.total : falta) * 160 : a.vuela));
      if (m.t < m.total) return;
      p.mov = null;
      if (m.vuela) a.vuela = m.vuela > 0 ? 160 : 0;
      p.brinco = a.vuela;
      if (m.acaba && !a.fijo) p.dir = m.acaba;
    }
    if (a.quieto > 0 && --a.quieto > 0) return;
    while (a.cola.length) if (this.empezar(a, pasoDe(a.cola.shift()))) return;
  }

  // Empieza un paso; true si dura algo
  empezar(a, q) {
    const p = a.p, yo = this.teatro.yo;
    if (q.fijo !== undefined) a.fijo = q.fijo;
    if (q.sinAnimar !== undefined) a.sinAnimar = q.sinAnimar;
    if (q.seVe !== undefined) a.seVe = q.seVe;
    if (q.gesto) a.gesto = { tipo: q.gesto, t: 0 };
    if (q.hacia && p !== yo) { const d = mirarHacia(p, yo); p.dir = q.hacia > 0 ? d : [0, 2, 1, 4, 3][d]; }
    if (q.original) p.dir = a.original;
    if (q.dir && !a.fijo) p.dir = q.dir;
    if (!q.t) return false;
    if ((q.dx === undefined && !q.vuela) || q.giro) { a.quieto = q.t; return true; }
    const dx = q.dx ?? 0, dy = q.dy ?? 0, x0 = p.x, y0 = p.y;
    p.mov = {
      dx, dy, t: 0, total: q.t, correr: q.correr === true, salto: Boolean(q.alto), alto: q.alto ?? 0, vuela: q.vuela ?? 0,
      acaba: q.acaba ?? 0, quieto: a.sinAnimar || q.desliza === true || Boolean(q.vuela),
    };
    p.x += dx; p.y += dy;
    p.pie = (p.pie ?? 0) ^ 1;
    if ((dx || dy) && a.seVe) this.teatro.alPaso?.(p, x0, y0, dx, dy, Boolean(q.alto));
    return true;
  }

  // Cuánto se mueve la pantalla por un temblor, en pixeles: [x, y]
  get sacudida() {
    const s = this.temblor;
    if (!s) return [0, 0];
    const signo = Math.floor(s.t / s.cada) % 2 ? 1 : -1;
    return [s.h * signo, s.v * signo];
  }
}
