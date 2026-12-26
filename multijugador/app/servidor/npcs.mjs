// NPCs del lado del servidor: dónde está cada uno. Los que pasean dan pasos al azar dentro de su rango (como
// MOVEMENT_TYPE_WANDER_AROUND del juego) sin pisar paredes, jugadores ni otros NPCs; así todos los ven igual.
// Lo que dicen lo tiene el navegador (viene en el mapa): aquí solo se sabe que alguien les habla, para que se
// giren hacia él y se queden quietos un rato.
import { DIRECCIONES, OPUESTA, puedePisar, casillaDeEnfrente } from '../publico/reglas.js';

const ESPERA = [700, 2800]; // ms entre un paso y otro de quien pasea
const GIRO = [1800, 4200]; // ms entre un giro y otro de los entrenadores que miran a los lados
const CHARLA_MS = 6000; // se quedan quietos mirándote mientras hablan
const TICK_MS = 100;
const esEntero = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

export class Npcs {
  constructor(juego, { azar = Math.random } = {}) {
    this.juego = juego;
    this.azar = azar;
    this.estados = new Map(); // id del mapa -> [{ x, y, dir, x0, y0, n (datos), proximo, pausa }]
    this.reloj = setInterval(() => this.tick(), TICK_MS);
    this.reloj.unref();
  }

  // Estado de los NPCs de un mapa (se crea la primera vez, en su lugar de inicio)
  de(mapa) {
    let lista = this.estados.get(mapa.id);
    if (!lista) {
      lista = mapa.npcs.map((n) => (n && esEntero(n.x, 0, mapa.ancho - 1) && esEntero(n.y, 0, mapa.alto - 1)
        ? { x: n.x, y: n.y, dir: esEntero(n.dir, 1, 4) ? n.dir : 1, x0: n.x, y0: n.y, n, proximo: 0, pausa: 0 }
        : null));
      this.estados.set(mapa.id, lista);
    }
    return lista;
  }

  // ¿Hay un NPC parado en (x, y)? Con j: los personajes de la historia que j no ve (todavía no salen o ya se
  // fueron) no cuentan
  en(mapa, x, y, j = null) {
    const h = j ? this.juego.historiaDe(j) : null;
    return this.de(mapa).some((s) => s && !s.quitado && s.x === x && s.y === y && !(h && s.n.actor && !h.visible(j, s.n.actor)));
  }

  // Para mandar al navegador: [[número, x, y, dir]] de los que se mueven o giran, y [número, x, y, dir, 1] de los
  // obstáculos que alguien quitó con una MO (servidor/mo.mjs)
  lista(mapa) {
    const r = [];
    this.de(mapa).forEach((s, i) => {
      if (s?.quitado) r.push([i, s.x, s.y, s.dir, 1]);
      else if (s && s.n.mov !== 'quieto') r.push([i, s.x, s.y, s.dir]);
    });
    return r;
  }

  // Los de los mapas pegados a este (las rutas de al lado), que también se ven desde aquí cerca del borde:
  // { id del mapa: [[número, x, y, dir]] }. Solo los mapas donde alguien se mueve.
  vecinos(mapa) {
    const r = {};
    for (const c of mapa?.conexiones ?? []) {
      const otro = this.juego.mapas.get(c.a);
      if (!otro || otro === mapa || r[otro.id]) continue;
      const lista = this.lista(otro);
      if (lista.length) r[otro.id] = lista;
    }
    return r;
  }

  // ¿Desde el mapa `desde` se ve el mapa `id` (están pegados)?
  seVe(desde, id) {
    return (this.juego.mapas.get(desde)?.conexiones ?? []).some((c) => c.a === id);
  }

  // Un NPC se movió o se giró: lo saben los de su mapa y los de los mapas pegados (lo ven desde el borde)
  avisar(mapa, i, s) {
    const m = { t: 'npc', mapa: mapa.id, i, x: s.x, y: s.y, dir: s.dir, ...(s.n.mo ? { quitado: Boolean(s.quitado) } : {}) };
    this.juego.difundirEn(mapa.id, m);
    for (const j of this.juego.jugadores.values()) if (j.mapa && j.mapa !== mapa.id && this.seVe(j.mapa, mapa.id)) this.juego.enviar(j, m);
  }

  // Alguien le habla al NPC número i: tiene que estar enfrente (o detrás de un mostrador) y mirándolo
  hablar(j, i) {
    const mapa = this.juego.mapaDe(j);
    const s = esEntero(i, 0, 255) ? this.de(mapa)[i] : null;
    if (!s || s.quitado) return false;
    const [tx, ty] = casillaDeEnfrente(mapa, j.x, j.y, j.dir);
    if (s.x !== tx || s.y !== ty) return false; // se movió justo antes: no pasa nada
    if (s.n.mov === 'quieto') return true;
    s.pausa = performance.now() + CHARLA_MS;
    if (s.dir !== OPUESTA[j.dir]) { s.dir = OPUESTA[j.dir]; this.avisar(mapa, i, s); }
    return true;
  }

  // Solo se mueven los de los mapas donde hay alguien y los de los mapas pegados a esos (se ven desde el borde)
  tick(ahora = performance.now()) {
    const conGente = new Set();
    for (const j of this.juego.jugadores.values()) if (j.mapa) conGente.add(j.mapa);
    for (const id of [...conGente]) for (const c of this.juego.mapas.get(id)?.conexiones ?? []) conGente.add(c.a);
    for (const id of conGente) {
      const mapa = this.juego.mapas.get(id);
      if (!mapa) continue;
      const lista = this.de(mapa);
      lista.forEach((s, i) => {
        if (s && s.n.mov === 'mirar' && s.n.ruta) return this.girar(mapa, i, s, ahora);
        if (!s || s.n.mov !== 'pasear' || ahora < s.proximo || ahora < s.pausa) return;
        s.proximo = ahora + ESPERA[0] + this.azar() * (ESPERA[1] - ESPERA[0]);
        const dirs = Array.isArray(s.n.dirs) && s.n.dirs.length ? s.n.dirs : [1, 2, 3, 4];
        const dir = dirs[Math.floor(this.azar() * dirs.length)] ?? 1;
        const [dx, dy] = DIRECCIONES[dir];
        const x = s.x + dx, y = s.y + dy;
        s.dir = dir;
        if (this.libre(mapa, lista, s, x, y)) { s.x = x; s.y = y; }
        this.avisar(mapa, i, s);
        if (s.n.ruta) this.juego.entrenadores?.alGirar(mapa, i, s);
      });
    }
  }

  // Los entrenadores que miran a los lados giran aquí (no en cada navegador): así todos los ven mirar hacia el mismo
  // lado y, si al girar ven a alguien, lo retan (entrenadores.mjs)
  girar(mapa, i, s, ahora) {
    if (ahora < s.proximo || ahora < s.pausa) return;
    s.proximo = ahora + GIRO[0] + this.azar() * (GIRO[1] - GIRO[0]);
    const dirs = (Array.isArray(s.n.dirs) && s.n.dirs.length ? s.n.dirs : [1, 2, 3, 4]).filter((d) => esEntero(d, 1, 4));
    const otras = dirs.filter((d) => d !== s.dir);
    if (!otras.length) return;
    s.dir = otras[Math.floor(this.azar() * otras.length)] ?? otras[0];
    this.avisar(mapa, i, s);
    this.juego.entrenadores?.alGirar(mapa, i, s);
  }

  libre(mapa, lista, s, x, y) {
    const rx = esEntero(s.n.rx, 0, 15) ? s.n.rx : 0, ry = esEntero(s.n.ry, 0, 15) ? s.n.ry : 0;
    if (Math.abs(x - s.x0) > rx || Math.abs(y - s.y0) > ry) return false;
    if (s.n.ruta && mapa.warps?.some(w => w?.x === x && w.y === y)) return false;
    if (!puedePisar(mapa, x, y, s.n.e ?? 0) || mapa.mostradoresSet.has(y * mapa.ancho + x)) return false;
    if (lista.some((o) => o && o !== s && !o.quitado && o.x === x && o.y === y)) return false;
    for (const j of this.juego.jugadores.values()) if (j.mapa === mapa.id && j.x === x && j.y === y) return false;
    return true;
  }

  cerrar() { clearInterval(this.reloj); }
}
