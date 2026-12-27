// Los acertijos de los gimnasios y las cuevas: interruptores, puertas que se abren al ganar, hielo que se rompe, estatuas
// que se mueven, puertas giratorias, la oscuridad de AZULIZA... Cada jugador tiene los suyos: lo que uno mueve no se lo mueve
// a nadie más. Como en el juego, al salir del mapa todo vuelve a su lugar, y quien ya le ganó al líder lo encuentra resuelto.
// Dónde están y qué casillas cambian viene en `acertijo` y `giros` del mapa (herramientas/acertijos.mjs).
//
// j.vista = { mapa, est, npcs } mientras el mapa tiene uno: `mapa` es el mapa como lo ve j (conParches de reglas.js, con
// `propios`: número de NPC -> dónde está para él) y est, lo que lleva hecho. Al navegador le llega entero en `acertijo` (al
// llegar y cada vez que cambia): { mapa, parches, npcs?: [[i, x, y, dir, quitado?]], oscuro?, giros?, suena? }.
import { DIRECCIONES, conParches, casillaDeEnfrente, giroAlEntrar } from '../publico/reglas.js';

const ESPERA_MS = 90000; // lo que se espera a que conteste una pregunta
const RADIOS = [0, 72, 64, 56, 48, 40, 32, 24]; // cuánto se ve a cada nivel de oscuridad (sFlashLevelToRadius); 0 = todo
const OSCURO = 7; // el de AZULIZA al entrar
const CONTRARRELOJ = { 1: 4, 4: 2, 2: 3, 3: 1 };
const CERRADA = 'Parece que esta puerta está cerrada…';

const kDe = (m, x, y) => y * m.ancho + x;

// Cada tipo: nuevo(c) lo que lleva hecho al llegar; ver(q) llena q.r ({ parches, npcs, oscuro, giros }); pisar(q, k) al
// pisar la casilla k (true: ya no pasa nada más en este paso); frente(q, x, y) al apretar A mirando a (x, y) (true: ya contestó).
// q = { a (Acertijos), j, base, c (lo del mapa), e (lo que lleva), listo (ya le ganó al líder), r }
const TIPOS = {
  // AZULIZA: cada entrenador vencido da más luz, y MARCIAL la prende toda
  oscuro: {
    ver({ a, j, base, listo, r }) {
      if (!listo) r.oscuro = RADIOS[Math.max(1, OSCURO - base.npcs.filter((n) => n?.ruta && !n.lider && a.vencio(j, n)).length)];
    },
  },

  // MALVALONA: pisar un interruptor que no está hundido cambia los rayos encendidos por los apagados
  rayos: {
    nuevo: () => ({ n: 0, alt: 0 }),
    ver({ c, e, listo, r }) { r.parches = listo ? c.apagado : c.estados[`${e.n}-${e.alt}`] ?? []; },
    pisar({ a, j, base, c, e, listo }, k) {
      const i = listo ? -1 : c.botones.findIndex(([x, y]) => kDe(base, x, y) === k);
      if (i < 0 || e.n === i + 1) return false;
      e.n = i + 1;
      e.alt ^= 1;
      a.refrescar(j, 'interruptor');
      return false;
    },
  },

  // PETALIA: cada sala se abre al ganarle a quien espera en la anterior; el cartel pregunta y te pasa
  salas: {
    ver({ a, j, c, r, listo }) { r.parches = c.abre.flatMap((s) => (listo || TIPOS.salas.abierta(a, j, s) ? s.parches : [])); },
    abierta(a, j, s) {
      const n = a.juego.mapaDe(j).npcs;
      if (s.pide) return n.some((o) => o?.tr === s.pide && a.vencio(j, o));
      const lider = n.find((o) => o?.lider);
      return a.juego.entrenadores.medallas(j).length >= (lider?.requiere ?? 0); // las dos primeras: cuando NORMAN ya te acepta
    },
    frente({ a, j, base, c, listo }, x, y) {
      const s = c.salas.find((o) => o.en[0] === x && o.en[1] === y);
      if (!s) return false;
      if (!listo && !TIPOS.salas.abierta(a, j, s)) a.decir(j, [CERRADA]);
      else a.preguntar(j, s.texto, () => a.juego.teletransportar(j, base.id, s.a[0], s.a[1], 2));
      return true;
    },
  },

  // ALGARIA: cada botón mueve una casilla, por su flecha, a quien esté sobre las de su color (dan vueltas de cuatro) y lo
  // voltea hacia la izquierda; la última casilla te devuelve cerca de la entrada
  baldosas: {
    nuevo: () => ({ v: [0, 0, 0, 0, 0] }),
    ver({ base, c, e, r }) {
      const flechas = new Map(c.flechas.map(([k, color, dir]) => [k, [color, dir]]));
      for (const [i, n] of base.npcs.entries()) {
        const f = n && flechas.get(kDe(base, n.x, n.y));
        if (!f || !e.v[f[0]]) continue;
        let { x, y } = n, dir = n.dir ?? 1;
        for (let v = 0; v < e.v[f[0]]; v++) {
          const [dx, dy] = DIRECCIONES[flechas.get(kDe(base, x, y))?.[1]] ?? [0, 0];
          x += dx; y += dy;
          dir = CONTRARRELOJ[dir];
        }
        r.npcs.set(i, { x, y, dir });
      }
    },
    pisar({ a, j, base, c, e }, k) {
      const b = c.botones.find(([x, y]) => kDe(base, x, y) === k);
      if (b) { e.v[b[2]] = (e.v[b[2]] + 1) % 4; a.refrescar(j, 'interruptor'); return false; }
      if (!c.sale || kDe(base, c.sale[0], c.sale[1]) !== k) return false;
      a.juego.teletransportar(j, base.id, c.sale[2], c.sale[3], j.dir);
      return true;
    },
  },

  // ARRECÍPOLIS: el hielo se agrieta al pisarlo; la segunda vez se rompe y caes al sótano. Con todo el de una parte agrietado
  // sale su escalera
  hielo: {
    nuevo: () => ({ g: [], r: [] }),
    ver({ base, c, e, listo, r }) {
      if (listo) { r.parches = c.partes.flatMap((p) => p.escalera); return; }
      const deja = (k, pieza) => [k, pieza, base.celdas[k]];
      r.parches = [...e.g.map((k) => deja(k, c.grieta)), ...e.r.map((k) => deja(k, c.roto)),
        ...c.partes.filter((p) => p.hielo.every((k) => e.g.includes(k) || e.r.includes(k))).flatMap((p) => p.escalera)];
    },
    pisar({ a, j, base, c, e, listo }, k) {
      const parte = listo ? null : c.partes.find((p) => p.hielo.includes(k));
      if (!parte) return false;
      if (!e.g.includes(k) && !e.r.includes(k)) {
        e.g.push(k);
        a.refrescar(j, parte.hielo.every((q) => e.g.includes(q) || e.r.includes(q)) ? 'escalera' : 'grieta');
        return false;
      }
      e.g = e.g.filter((q) => q !== k);
      if (!e.r.includes(k)) e.r.push(k);
      a.refrescar(j, 'roto');
      a.juego.teletransportar(j, c.cae, k % base.ancho, Math.floor(k / base.ancho), j.dir);
      return true;
    },
  },
};

export class Acertijos {
  constructor(juego) { this.juego = juego; }

  // ¿j ya le ganó a este NPC? Donde no hay a quién ganarle (sin proyecto ni historia), todo está resuelto
  vencio(j, n) { const { entrenadores: t } = this.juego; return !t.activa(j) || t.vencidos(j).has(n.ruta); }

  listo(j, base) {
    if (!this.juego.entrenadores.activa(j)) return true;
    return base.npcs.some((n) => n?.lider && this.vencio(j, n));
  }

  datos(j, r = null) {
    const base = this.juego.mapas.get(j.mapa), c = base?.acertijo ?? null;
    return { a: this, j, base, c, e: j.vista?.est ?? {}, listo: this.listo(j, base), r, tipo: TIPOS[c?.tipo] ?? null };
  }

  // j acaba de llegar a j.mapa: sus acertijos, como nuevos (guardado: los que dejó a medias al desconectarse ahí; los
  // teletransportadores de un mismo gimnasio los dejan como están). Devuelve lo que va en el mensaje de llegada: { acertijo } o nada
  llegar(j, guardado = null) {
    const base = this.juego.mapas.get(j.mapa);
    if (!guardado && j.vista && j.vista.mapa.id === j.mapa) guardado = { mapa: j.mapa, est: j.vista.est };
    j.vista = null;
    j.giro = 0;
    if (!base || (!base.acertijo && !base.giros)) return {};
    const est = TIPOS[base.acertijo?.tipo]?.nuevo?.() ?? {};
    if (base.giros) est.o = base.giros.puertas.map((p) => p[3]);
    const antes = guardado?.mapa === base.id && guardado.est && typeof guardado.est === 'object' ? guardado.est : null;
    if (antes) for (const [k, v] of Object.entries(est)) if (igualForma(v, antes[k])) est[k] = structuredClone(antes[k]);
    j.vista = { est, mapa: base };
    return { acertijo: this.montar(j) };
  }

  // Lo que se guarda en la cuenta si se desconecta aquí
  paraGuardar(j) { return j.vista && j.vista.mapa.id === j.mapa ? { mapa: j.mapa, est: j.vista.est } : null; }

  // Rehace el mapa como lo ve j y devuelve lo que hay que contarle al navegador
  montar(j, suena = null) {
    const r = { parches: [], npcs: new Map() }, q = this.datos(j, r), { base, e } = q;
    q.tipo?.ver?.(q);
    const mapa = conParches(base, r.parches, e.o ?? null), todos = this.juego.npcs.de(base), antes = j.vista.mapa.propios;
    mapa.propios = new Map();
    for (const [i, p] of r.npcs) if (todos[i]) mapa.propios.set(i, Object.assign(Object.create(todos[i]), { pausa: antes?.get(i)?.pausa ?? 0 }, p));
    mapa.dueno = j;
    j.vista.mapa = mapa;
    return {
      mapa: base.id, parches: r.parches, ...(r.npcs.size ? { npcs: [...r.npcs].map(([i, p]) => [i, p.x, p.y, p.dir, ...(p.quitado ? [1] : [])]) } : {}),
      ...(r.oscuro ? { oscuro: r.oscuro } : {}), ...(e.o ? { giros: e.o } : {}), ...(suena ? { suena } : {}),
    };
  }

  refrescar(j, suena = null) {
    if (j.vista) this.juego.enviar(j, { t: 'acertijo', ...this.montar(j, suena) });
  }

  // ¿Puede entrar a (x, y) por las puertas giratorias? Si empuja una, gira
  girar(j, x, y, dir) {
    const m = j.vista?.mapa, g = m?.giros && m.id === j.mapa ? giroAlEntrar(m, x, y, dir) : null;
    if (!g) return true;
    if (g.choca) return false;
    m.giros.ahora[g.i] = j.vista.est.o[g.i] = g.orientacion;
    return true;
  }

  // Después de cada paso. true: ya no pasa nada más (te llevó a otro lado)
  alPisar(j) {
    if (!j.vista || j.pelea) return false;
    const q = this.datos(j);
    return q.tipo?.pisar?.(q, kDe(q.base, j.x, j.y)) === true;
  }

  // Apretaste A sin nadie enfrente. true si era algo de aquí
  buscar(j) {
    if (!j.vista || j.pelea) return false;
    const q = this.datos(j);
    return q.tipo?.frente?.(q, ...casillaDeEnfrente(j.vista.mapa, j.x, j.y, j.dir)) === true;
  }

  // Le ganaste a alguien: quizá se abre algo
  alVencer(j) { this.refrescar(j); }

  decir(j, textos, extra) { this.juego.entrenadores.dialogo(j, textos, extra); }

  // Una pregunta de SÍ o NO
  preguntar(j, texto, si) {
    this.decir(j, [texto], { seguir: true, opciones: ['SÍ', 'NO'] });
    j.historiaEspera = { tipo: 'acertijo', si, mapa: j.mapa, hasta: Date.now() + ESPERA_MS };
  }

  // Contestó (lo llaman Historia.seguir y Entrenadores.seguir)
  seguir(j, e, m = {}) { if (m.opcion === 0 && e.hasta >= Date.now() && e.mapa === j.mapa && !j.pelea) e.si(); }
}

// Lo guardado tiene la misma forma que lo nuevo: números y listas de números cortas
const igualForma = (a, b) => (Array.isArray(a)
  ? Array.isArray(b) && b.length <= 400 && b.every((v) => Number.isInteger(v) && v >= 0 && v < 65536) && (!a.length || a.length === b.length)
  : Number.isInteger(a) && Number.isInteger(b) && b >= 0 && b < 65536);
