// NPCs del lado del servidor: dónde está cada uno. Los que pasean dan pasos al azar dentro de su rango (como
// MOVEMENT_TYPE_WANDER_AROUND del juego) sin pisar paredes, jugadores ni otros NPCs; así todos los ven igual.
// Lo que dicen lo tiene el navegador (viene en el mapa): aquí solo se sabe que alguien les habla, para que se
// giren hacia él y se queden quietos un rato.
// Los que en la ROM tienen un recorrido fijo (herramientas/npcs.mjs, detalleMovimiento) lo hacen igual aquí: ida y
// vuelta o por cuatro lados (`recorrido`), girar siempre hacia el mismo lado (`vueltas`) y los que copian tus pasos
// (`imita`, los de la hierba alta de la RUTA 119).
import { DIRECCIONES, OPUESTA, puedePisar, casillaDeEnfrente, esHierba } from '../publico/reglas.js';

const ESPERA = [700, 2800]; // ms entre un paso y otro de quien pasea
const GIRO = [1800, 4200]; // ms entre un giro y otro de los entrenadores que miran a los lados
const PASO_MS = 1000 * 16 / 60; // los recorridos fijos no paran: un paso cada 16 cuadros
const VUELTA_MS = 800; // y los que giran en redondo, cada 48
const RELOJ = [2, 4, 1, 3]; // arriba, derecha, abajo, izquierda
const IMITA = { igual: 0, derecha: 1, contra: 2, izquierda: 3 };
const CERCA = [8, 6]; // lo que cabe en la pantalla del juego: hasta ahí te imitan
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
    // el mapa como lo ve alguien (servidor/acertijos.mjs): los que para él están en otro lado
    return mapa.propios?.size ? lista.map((s, i) => mapa.propios.get(i) ?? s) : lista;
  }

  // ¿Hay un NPC parado en (x, y)? Con j: los personajes de la historia que j no ve (todavía no salen o ya se
  // fueron) no cuentan
  en(mapa, x, y, j = null) {
    if (this.juego.hallazgos?.en(mapa, x, y, j)) return true; // una Poké Ball del suelo o un árbol de bayas
    const h = j ? this.juego.historiaDe(j) : null;
    return this.de(mapa).some((s) => s && !s.quitado && s.x === x && s.y === y && !(h && s.n.actor && !h.visible(j, s.n.actor)));
  }

  // Para mandar al navegador: [[número, x, y, dir]] de los que se mueven o giran, y [número, x, y, dir, 1] de los
  // obstáculos que alguien quitó con una MO (servidor/mo.mjs)
  lista(mapa) {
    const r = [];
    this.de(mapa).forEach((s, i) => {
      if (s?.quitado) r.push([i, s.x, s.y, s.dir, 1]);
      else if (s && (s.n.mov !== 'quieto' || s.n.imita)) r.push([i, s.x, s.y, s.dir]);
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
    if (mapa.dueno && mapa.propios?.get(i) === s) { this.juego.enviar(mapa.dueno, m); return; } // solo él lo ve ahí
    // (quien lo tiene en otro lado por su acertijo no se entera)
    if (mapa.acertijo) { for (const j of this.juego.jugadores.values()) if (j.mapa === mapa.id && !j.vista?.mapa.propios?.has(i)) this.juego.enviar(j, m); } else this.juego.difundirEn(mapa.id, m);
    for (const j of this.juego.jugadores.values()) if (j.mapa && j.mapa !== mapa.id && this.seVe(j.mapa, mapa.id)) this.juego.enviar(j, m);
  }

  // Alguien le habla al NPC número i: tiene que estar enfrente (o detrás de un mostrador) y mirándolo
  hablar(j, i) {
    const mapa = this.juego.mapaDe(j);
    const s = esEntero(i, 0, 255) ? this.de(mapa)[i] : null;
    if (!s || s.quitado) return false;
    const [tx, ty] = casillaDeEnfrente(mapa, j.x, j.y, j.dir);
    if (s.x !== tx || s.y !== ty) return false; // se movió justo antes: no pasa nada
    if (s.n.mov === 'quieto' && !s.n.imita) return true;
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
        if (s?.n.imita) return this.soltar(mapa, i, s, ahora);
        if (s?.n.recorrido && s.n.mov === 'pasear') return this.seguirRecorrido(mapa, lista, i, s, ahora);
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

  // El siguiente paso de un recorrido fijo (MovementType_WalkBackAndForth y MovementType_WalkSequence* de la ROM): sigue
  // hacia un lado hasta el límite de su rango, y entonces toma el siguiente; el que lo devuelve a su fila o columna
  // acaba al llegar a ella, y en su casilla vuelve a empezar. Si algo le estorba, espera.
  seguirRecorrido(mapa, lista, i, s, ahora) {
    if (ahora < s.proximo || ahora < s.pausa) return;
    s.proximo = ahora - s.proximo > PASO_MS ? ahora + PASO_MS : s.proximo + PASO_MS;
    const r = s.n.recorrido, rx = Math.max(1, s.n.rx ?? 1), ry = Math.max(1, s.n.ry ?? 1);
    s.tramo ??= 0;
    if (s.tramo === r.length - 1 && s.x === s.x0 && s.y === s.y0) s.tramo = 0;
    const vuelve = r.length === 4 ? (r[1] === OPUESTA[r[0]] ? 1 : 2) : 0;
    if (vuelve && s.tramo === vuelve && (r[vuelve] > 2 ? s.x === s.x0 : s.y === s.y0)) s.tramo++;
    const fuera = (d) => Math.abs(s.x + DIRECCIONES[d][0] - s.x0) > rx || Math.abs(s.y + DIRECCIONES[d][1] - s.y0) > ry;
    if (fuera(r[s.tramo]) && s.tramo < r.length - 1) s.tramo++;
    const dir = r[s.tramo], x = s.x + DIRECCIONES[dir][0], y = s.y + DIRECCIONES[dir][1];
    const pasa = !fuera(dir) && this.libre(mapa, lista, s, x, y);
    if (!pasa && dir === s.dir) return;
    s.dir = dir;
    if (pasa) { s.x = x; s.y = y; }
    this.avisar(mapa, i, s);
    if (s.n.ruta) this.juego.entrenadores?.alGirar(mapa, i, s);
  }

  // j dio un paso hacia `dir`: los que copian a quien tienen cerca dan el suyo a la vez (MovementType_CopyPlayer). Lo
  // copian según hacia dónde mirabas cuando te vieron llegar, y solo por la hierba alta si son de los que se esconden en ella.
  imitar(j, dir) {
    const mapa = this.juego.mapaDe(j), lista = this.de(mapa);
    lista.forEach((s, i) => {
      if (!s?.n.imita || s.quitado || performance.now() < s.pausa) return;
      const cerca = Math.abs(j.x - s.x) <= CERCA[0] && Math.abs(j.y - s.y) <= CERCA[1];
      if (!cerca || (s.n.actor && !this.juego.historiaDe(j)?.visible(j, s.n.actor))) return;
      s.sigue ??= { id: j.id, frente: dir };
      if (s.sigue.id !== j.id) return;
      const giro = RELOJ.indexOf(dir) - RELOJ.indexOf(s.sigue.frente) + IMITA[s.n.imita];
      const d = RELOJ[(giro + 4) % 4], x = s.x + DIRECCIONES[d][0], y = s.y + DIRECCIONES[d][1];
      const pasa = (!s.n.hierba || esHierba(mapa, x, y)) && this.libre(mapa, lista, s, x, y);
      if (!pasa && d === s.dir) return;
      s.dir = d;
      if (pasa) { s.x = x; s.y = y; }
      this.avisar(mapa, i, s);
      if (s.n.ruta) this.juego.entrenadores?.alGirar(mapa, i, s);
    });
  }

  // Quien lo guiaba ya no está cerca: vuelve a su lugar (como cuando sale de la pantalla)
  soltar(mapa, i, s, ahora) {
    if (!s.sigue || ahora < s.pausa) return;
    const j = this.juego.jugadores.get(s.sigue.id);
    if (j?.mapa === mapa.id && Math.abs(j.x - s.x) <= CERCA[0] + 1 && Math.abs(j.y - s.y) <= CERCA[1] + 1) return;
    s.sigue = null;
    const dir = esEntero(s.n.dir, 1, 4) ? s.n.dir : 1;
    if (s.x === s.x0 && s.y === s.y0 && s.dir === dir) return;
    Object.assign(s, { x: s.x0, y: s.y0, dir });
    this.avisar(mapa, i, s);
  }

  // Los entrenadores que miran a los lados giran aquí (no en cada navegador): así todos los ven mirar hacia el mismo
  // lado y, si al girar ven a alguien, lo retan (entrenadores.mjs)
  girar(mapa, i, s, ahora) {
    if (ahora < s.proximo || ahora < s.pausa) return;
    if (s.n.vueltas) { // en redondo, siempre hacia el mismo lado
      s.proximo = ahora + VUELTA_MS;
      s.dir = RELOJ[(RELOJ.indexOf(s.dir) + s.n.vueltas + 4) % 4];
      this.avisar(mapa, i, s);
      this.juego.entrenadores?.alGirar(mapa, i, s);
      return;
    }
    s.proximo = ahora + GIRO[0] + this.azar() * (GIRO[1] - GIRO[0]);
    const dirs = (Array.isArray(s.n.dirs) && s.n.dirs.length ? s.n.dirs : [1, 2, 3, 4]).filter((d) => esEntero(d, 1, 4));
    const otras = dirs.filter((d) => d !== s.dir);
    if (!otras.length) return;
    s.dir = otras[Math.floor(this.azar() * otras.length)] ?? otras[0];
    this.avisar(mapa, i, s);
    this.juego.entrenadores?.alGirar(mapa, i, s);
  }

  libre(mapa, lista, s, x, y) {
    const minimo = s.n.recorrido || s.n.imita ? 1 : 0; // (en la ROM, un rango de 0 en ellos es 1)
    const rx = Math.max(minimo, esEntero(s.n.rx, 0, 15) ? s.n.rx : 0), ry = Math.max(minimo, esEntero(s.n.ry, 0, 15) ? s.n.ry : 0);
    if (Math.abs(x - s.x0) > rx || Math.abs(y - s.y0) > ry) return false;
    if (s.n.ruta && mapa.warps?.some(w => w?.x === x && w.y === y)) return false;
    if (!puedePisar(mapa, x, y, s.n.e ?? 0) || mapa.mostradoresSet.has(y * mapa.ancho + x)) return false;
    if (lista.some((o) => o && o !== s && !o.quitado && o.x === x && o.y === y)) return false;
    for (const j of this.juego.jugadores.values()) if (j.mapa === mapa.id && j.x === x && j.y === y) return false;
    return true;
  }

  cerrar() { clearInterval(this.reloj); }
}
