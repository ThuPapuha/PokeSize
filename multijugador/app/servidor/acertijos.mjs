// Los acertijos de los gimnasios y las cuevas: interruptores, puertas que se abren al ganar, hielo que se rompe, estatuas
// que se mueven, puertas giratorias, la oscuridad de AZULIZA... Cada jugador tiene los suyos: lo que uno mueve no se lo mueve
// a nadie más. Como en el juego, al salir del mapa todo vuelve a su lugar, y quien ya le ganó al líder lo encuentra resuelto.
// Lo que el juego guarda para siempre (la puerta de CARMÍN, las de CANELA, las rejas de la MANSIÓN, las ruinas de los REGI...) va en `fijo`: números de
// banderas de la ROM, en la cuenta (`acertijosHechos`).
// Dónde están y qué casillas cambian viene en `acertijo` y `giros` del mapa (herramientas/acertijos.mjs).
//
// j.vista = { mapa, est, npcs } mientras el mapa tiene uno: `mapa` es el mapa como lo ve j (conParches de reglas.js, con
// `propios`: número de NPC -> dónde está para él) y est, lo que lleva hecho. Al navegador le llega entero en `acertijo` (al
// llegar y cada vez que cambia): { mapa, parches, npcs?: [[i, x, y, dir, quitado?]], oscuro?, giros?, suena? }.
import { DIRECCIONES, conParches, casillaDeEnfrente, giroAlEntrar, celda, cruce, pasoPosible, bucearEn, deCuadros } from '../publico/reglas.js';
import { hayRocas, rocasNuevas, verRocas, empujar, regresar } from './rocas.mjs';
import { TIPOS_TRETA } from './treta.mjs';
import { TIPOS_BASES } from './bases.mjs';
import { TIPOS_FRENTE } from './partidas/frente.mjs';
import { TIPOS_SETE } from './sete.mjs';

const ESPERA_MS = 90000; // lo que se espera a que conteste una pregunta
const RADIOS = [0, 72, 64, 56, 48, 40, 32, 24]; // cuánto se ve a cada nivel de oscuridad (sFlashLevelToRadius); 0 = todo
const OSCURO = 7; // el de AZULIZA al entrar
const CONTRARRELOJ = { 1: 4, 4: 2, 2: 3, 3: 1 };
const CERRADA = 'Parece que esta puerta está cerrada…';

const MAX_HECHOS = 400;
const VECES_PANEL = 400; // cambios de piezas que se aceptan en los paneles de las RUINAS ALFA
const PIEZAS_PANEL = 16;

const kDe = (m, x, y) => y * m.ancho + x;
const esta = (lista, x, y) => lista.some(([a, b]) => a === x && b === y);
const azar = (n) => Math.floor(Math.random() * n);
// los botes de CARMÍN van en tres filas de cinco: el segundo botón está junto al primero
function dosBotes() {
  const a = azar(15), juntos = [a % 5 > 0 && a - 1, a % 5 < 4 && a + 1, a > 4 && a - 5, a < 10 && a + 5].filter(Number.isInteger);
  return { a: a + 1, b: juntos[azar(juntos.length)] + 1 };
}

// Cada tipo: nuevo(c) lo que lleva hecho al llegar; alLlegar(q) antes de verlo por primera vez; ver(q) llena q.r ({ parches, npcs, oscuro, giros }); pisar(q, k) al
// pisar la casilla k (true: ya no pasa nada más en este paso); frente(q, x, y) al apretar A mirando a (x, y) (true: ya contestó);
// hablar(q, i) al hablarle al NPC i (ídem); roca(q, { x, y }) al dejar ahí una roca de FUERZA (el sonido de lo que pasó, si pasó algo).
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

  // CARMÍN: el primer botón está en un bote al azar y el segundo en uno de los de al lado. Si fallas el segundo, otra vez
  basura: {
    nuevo: () => ({ ...dosBotes(), n: 0 }),
    abierta: ({ a, j, c, listo }) => listo || a.fijo(j).has(c.hecho),
    ver(q) { if (!TIPOS.basura.abierta(q)) q.r.parches = q.e.n ? q.c.media : q.c.cerrada; },
    frente(q, x, y) {
      const { a, j, c, e } = q, i = c.botes.findIndex(([bx, by]) => bx === x && by === y) + 1;
      if (!i) return false;
      if (TIPOS.basura.abierta(q) || (!e.n && i !== e.a)) a.decir(j, [c.textos.nada]);
      else if (!e.n) { e.n = 1; a.refrescar(j, 'interruptor'); a.decir(j, [c.textos.uno]); }
      else if (i === e.b) { a.fijar(j, c.hecho); a.refrescar(j, 'interruptor'); a.decir(j, [c.textos.dos]); }
      else { Object.assign(e, dosBotes(), { n: 0 }); a.refrescar(j); a.decir(j, [c.textos.reinicia]); }
      return true;
    },
  },

  // CANELA: los POKéACERTIJOS. Si contestas mal peleas con quien cuida esa puerta; ganándole también se abre
  preguntas: {
    cuida: ({ base }, p) => base.npcs.findIndex((n) => n?.tr === p.tr),
    abierta(q, p) {
      const i = TIPOS.preguntas.cuida(q, p);
      return q.listo || q.a.fijo(q.j).has(p.hecho) || (i >= 0 && q.a.vencio(q.j, q.base.npcs[i]));
    },
    ver(q) { q.r.parches = q.c.puertas.flatMap((p) => (TIPOS.preguntas.abierta(q, p) ? [] : p.cerrada)); },
    frente(q, x, y) {
      const { a, j, c } = q, p = c.puertas.find((o) => esta(o.en, x, y));
      if (!p) return false;
      if (TIPOS.preguntas.abierta(q, p)) { a.decir(j, ['¡La puerta ya está abierta!']); return true; }
      const contesta = (dijo) => () => {
        if (dijo === p.si) { a.fijar(j, p.hecho); a.refrescar(j, 'interruptor'); a.decir(j, [c.textos.bien]); return; }
        const i = TIPOS.preguntas.cuida(q, p), t = a.juego.entrenadores;
        if (i >= 0 && t.libre(j)) t.retar(j, i, a.juego.npcs.de(q.base)[i], [c.textos.mal]); else a.decir(j, [c.textos.mal]);
      };
      a.preguntar(j, [c.textos.hola, p.pregunta], contesta(true), contesta(false));
      return true;
    },
  },

  // ENDRINO: cada plataforma sale al llegar a su orilla, y se queda
  plataformas: {
    van: ({ a, j, c }) => Math.max(0, ...c.grupos.map((g) => (a.fijo(j).has(c.hecho + g.n) ? g.n : 0))),
    ver(q) { const van = q.listo ? 99 : TIPOS.plataformas.van(q); q.r.parches = q.c.grupos.flatMap((g) => (g.n > van ? g.faltan : [])); },
    pisar(q, k) {
      const g = q.listo ? null : q.c.grupos.find((o) => o.pisa.some(([x, y]) => kDe(q.base, x, y) === k));
      if (!g || g.n <= TIPOS.plataformas.van(q)) return false;
      q.a.fijar(q.j, q.c.hecho + g.n);
      q.a.refrescar(q.j, 'plataforma');
      return false;
    },
  },

  // MANSIÓN POKéMON: el botón de cualquier estatua cambia las rejas de los cuatro pisos
  estatuas: {
    ver({ a, j, c, listo, r }) { if (!listo) r.parches = a.fijo(j).has(c.hecho) ? c.si : c.no; },
    frente({ a, j, c }, x, y) {
      if (!esta(c.mira, x, y)) return false;
      a.preguntar(j, [c.textos.pregunta], () => {
        if (a.fijo(j).has(c.hecho)) a.soltar(j, c.hecho); else a.fijar(j, c.hecho);
        a.refrescar(j, 'interruptor');
        a.decir(j, [c.textos.si]);
      }, () => a.decir(j, [c.textos.no]));
      return true;
    },
  },

  // MALVALANOVA: los botones de una clase bajan unas barreras y suben las otras; y el del generador, que apaga la historia
  interruptores: {
    nuevo: () => ({ n: 0 }),
    ver({ a, j, c, e, listo, r }) {
      r.parches = [...(listo ? [] : c.estados[e.n] ?? []), ...(a.hecho(j, c.generador.cuando) ? c.generador.parches : [])];
    },
    pisar({ a, j, base, c, e }, k) {
      const n = c.botones.findIndex((l) => l.some(([x, y]) => kDe(base, x, y) === k)) + 1;
      if (!n || n === e.n) return false;
      e.n = n;
      a.refrescar(j, 'interruptor');
      return false;
    },
  },

  // Puertas que abre la historia (la LLAVE SÓTANO de MALVALANOVA, los sensores de las RUINAS ALFA)
  historia: { ver({ a, j, c, r }) { r.parches = c.partes.flatMap((p) => (a.hecho(j, p.hasta) ? [] : p.parches)); } },

  // CÁMARA SELLADA y las ruinas de los REGI: placas en BRAILLE. Cada puerta se abre haciendo ahí lo que dice la suya: usar un
  // movimiento en su sitio o dar la vuelta pegado al muro. La del fondo de la cámara abre las tres ruinas
  braille: {
    nuevo: () => ({ leyo: 0, v: [] }),
    abierta: ({ a, j, c, listo }) => listo || !c.puerta || a.fijo(j).has(c.puerta.hecho),
    ver(q) { if (!TIPOS.braille.abierta(q)) q.r.parches = q.c.puerta.cerrada; },
    aqui: ({ j, c }) => c.puerta?.mov && esta(c.puerta.en, j.x, j.y),
    abre(q, dice) {
      q.a.fijar(q.j, q.c.puerta.hecho);
      q.a.refrescar(q.j, 'derrumbe');
      q.a.decir(q.j, [dice, '¡Se abrió un gran agujero en la pared!'].filter(Boolean));
    },
    usar(q) {
      const { a, j, c } = q, d = a.juego.mo.datos, id = d?.idMov(c.puerta.mov), mov = d?.nombreMov(id)?.toUpperCase();
      const p = id > 0 ? j.equipo.find((s) => s?.movimientos?.includes(id)) : null, mo = a.juego.mo, k = Object.keys(mo.movs).find((q2) => mo.movs[q2] === id);
      const conMedalla = Boolean(k) && mo.puede(j)[k] === true, quien = p ? d.nombreEspecie(p.especie).toUpperCase() : j.nombre; // una MO solo pide su medalla
      if (!p && !conMedalla) a.decir(j, [`Quizá un POKéMON que sepa ${mov} podría hacer algo aquí…`]);
      else a.preguntar(j, [p ? `${quien} sabe ${mov}. ¿Quieres que lo use aquí?` : `¿Quieres usar ${mov} aquí?`], () => { if (!TIPOS.braille.abierta(q) && TIPOS.braille.aqui(q)) TIPOS.braille.abre(q, `¡${quien} usó ${mov}!`); });
    },
    frente(q, x, y) {
      const { a, j, c, e } = q, placa = c.placas.find((o) => esta(o.en, x, y)), cerrada = !TIPOS.braille.abierta(q), usa = cerrada && TIPOS.braille.aqui(q);
      if (!placa) { if (usa) TIPOS.braille.usar(q); return Boolean(usa); }
      if (!cerrada && c.puerta && celda(j.vista.mapa, x, y) >> 4 === 0) { a.decir(j, ['Hay un gran agujero en la pared.']); return true; }
      a.leer(j, placa.texto, () => {
        if (usa) TIPOS.braille.usar(q);
        else if (cerrada && c.puerta.vuelta) Object.assign(e, { leyo: 1, v: [kDe(q.base, j.x, j.y)] });
        else if (placa.sella && !a.fijo(j).has(placa.sella.hecho)) {
          const { primero, ultimo, hecho, texto } = placa.sella;
          if (j.equipo[0]?.especie !== primero || j.equipo.at(-1)?.especie !== ultimo) return;
          a.fijar(j, hecho);
          a.refrescar(j, 'terremoto');
          a.decir(j, [texto]);
          a.juego.log?.(`${j.nombre} abrió las ruinas de los REGI`);
        }
      });
      return true;
    },
    pisar(q, k) { // la de REGICE: después de leerla, una vuelta completa sin separarse del muro
      const { c, e } = q, vuelta = c.puerta?.vuelta;
      if (!vuelta || !e.leyo || TIPOS.braille.abierta(q)) return false;
      if (!vuelta.includes(k)) { Object.assign(e, { leyo: 0, v: [] }); return false; }
      if (!e.v.includes(k)) e.v.push(k);
      if (vuelta.every((n) => e.v.includes(n))) TIPOS.braille.abre(q);
      return false;
    },
  },

  // CALLE VICTORIA: cada barrera, con una roca encima de su botón (rocas.mjs)
  barreras: { ver({ a, j, c, listo, r }) { r.parches = listo ? [] : c.botones.flatMap((b) => (a.fijo(j).has(b.hecho) ? [] : b.cerrada)); } },

  // ISLAS ESPUMA: con sus dos rocas en el agua, la corriente se calma
  corrientes: {
    calmada: ({ a, j, c, listo }) => listo || c.pide.every((n) => a.fijo(j).has(n)),
    ver(q) { if (TIPOS.corrientes.calmada(q)) q.r.parches = q.c.calma; },
    pisar(q, k) { // por la cascada, al piso de abajo
      const { a, j, base, c } = q;
      if (!c.cae || TIPOS.corrientes.calmada(q) || !c.cae.en.some(([x, y]) => kDe(base, x, y) === k)) return false;
      const [mapa, x, y] = c.cae.a;
      return a.juego.teletransportar(j, mapa, x, y, 2);
    },
  },

  ...TIPOS_TRETA, // la CASA TRETA
  ...TIPOS_BASES, // las BASES SECRETAS
  ...TIPOS_FRENTE, // las salas del FRENTE BATALLA y las TIENDAS
  ...TIPOS_SETE, // las ISLAS SETE
};
// Estos cierran el paso: a quien aparece adentro sin haberlo resuelto (una partida de antes) se le abren
const CIERRAN = new Set(['basura', 'preguntas', 'plataformas', 'estatuas', 'interruptores', 'barreras', 'braille']);

export class Acertijos {
  constructor(juego) { this.juego = juego; }

  // ¿j ya le ganó a este NPC? Donde no hay a quién ganarle (sin proyecto ni historia), todo está resuelto
  vencio(j, n) { const { entrenadores: t } = this.juego; return !t.activa(j) || t.vencidos(j).has(n.ruta); }

  listo(j, base) {
    if (!this.juego.entrenadores.activa(j)) return true;
    return base.npcs.some((n) => n?.lider && this.vencio(j, n));
  }

  // Lo que ya quedó hecho para siempre: un Set con los números de sus banderas
  fijo(j) { return (j.acertijosHechos ??= new Set((Array.isArray(j.cuenta?.acertijosHechos) ? j.cuenta.acertijosHechos : []).filter((n) => Number.isInteger(n) && n > 0 && n < 0x100000).slice(0, MAX_HECHOS))); }
  fijar(j, ...cuales) { for (const n of cuales) this.fijo(j).add(n); this.guardarFijo(j); }
  soltar(j, n) { this.fijo(j).delete(n); this.guardarFijo(j); }
  guardarFijo(j) {
    if (!j.cuenta) return;
    j.cuenta.acertijosHechos = [...this.fijo(j)];
    this.juego.cuentas?.guardar();
  }

  // ¿Ya pasó eso en su historia? (sin historia, todo pasó)
  hecho(j, paso) { const h = this.juego.historiaDe(j); return !h?.activa(j) || h.hecho(j, paso); }

  datos(j, r = null) {
    const base = this.juego.mapas.get(j.mapa), c = base?.acertijo ?? null;
    return { a: this, j, base, c, e: j.vista?.est ?? {}, listo: j.vista?.est.libre === 1 || this.listo(j, base), r, tipo: TIPOS[c?.tipo] ?? null, tipos: TIPOS };
  }

  // j acaba de llegar a j.mapa: sus acertijos, como nuevos (guardado: los que dejó a medias al desconectarse ahí; los
  // teletransportadores de un mismo gimnasio los dejan como están). Devuelve lo que va en el mensaje de llegada: { acertijo } o nada
  llegar(j, guardado = null) {
    const base = this.juego.mapas.get(j.mapa);
    if (!guardado && j.vista && j.vista.mapa.id === j.mapa) guardado = { mapa: j.mapa, est: j.vista.est };
    j.vista = null;
    j.giro = 0;
    if (!base || (!base.acertijo && !base.giros && !hayRocas(base))) return {};
    const tipo = TIPOS[base.acertijo?.tipo], est = tipo?.nuevo?.(base.acertijo, TIPOS) ?? {};
    if (hayRocas(base)) Object.assign(est, rocasNuevas());
    if (CIERRAN.has(base.acertijo?.tipo)) est.libre = 0;
    if (base.giros) est.o = base.giros.puertas.map((p) => p[3]);
    const antes = guardado?.mapa === base.id && guardado.est && typeof guardado.est === 'object' ? guardado.est : null;
    if (antes) for (const [k, v] of Object.entries(est)) if (igualForma(v, antes[k])) est[k] = structuredClone(antes[k]);
    j.vista = { est, mapa: base };
    tipo?.alLlegar?.(this.datos(j));
    let acertijo = this.montar(j);
    if (est.libre === 0 && this.encerrado(j)) { est.libre = 1; acertijo = this.montar(j); }
    return { acertijo };
  }

  // ¿Desde donde está no se llega a ninguna salida? (sin contar a la gente ni las rocas)
  encerrado(j) {
    const m = j.vista.mapa, puede = this.juego.mo.puede(j), visto = new Set(), cola = [];
    const pon = (x, y, elev, surf) => { const k = `${x},${y},${elev},${surf}`; if (!visto.has(k)) { visto.add(k); cola.push([x, y, elev, surf]); } };
    pon(j.x, j.y, j.elev ?? celda(m, j.x, j.y) & 15, Boolean(j.surf));
    for (let i = 0; i < cola.length; i++) {
      const [x, y, elev, surf] = cola[i];
      if (bucearEn(m, x, y)) return false;
      if (m.warps?.some((w) => w?.tipo && Math.abs(w.x - x) + Math.abs(w.y - y) <= (w.tipo === 'puerta' ? 1 : 0))) return false;
      for (const [d, [dx, dy]] of Object.entries(DIRECCIONES)) {
        if (cruce(m, x + dx, y + dy)) return false;
        const r = pasoPosible(m, x, y, x + dx, y + dy, Number(d), { elev, surf }, puede);
        if (r) pon(r.x, r.y, r.elev, r.surf);
      }
    }
    return true;
  }

  // Lo que se guarda en la cuenta si se desconecta aquí
  paraGuardar(j) { return j.vista && j.vista.mapa.id === j.mapa ? { mapa: j.mapa, est: j.vista.est } : null; }

  // Rehace el mapa como lo ve j y devuelve lo que hay que contarle al navegador
  montar(j, suena = null) {
    const r = { parches: [], npcs: new Map() }, q = this.datos(j, r), { base, e } = q;
    q.tipo?.ver?.(q);
    if (hayRocas(base)) verRocas(q);
    const mapa = conParches(base, r.extra?.cuadros ? [...deCuadros(base, r.extra.cuadros), ...r.parches] : r.parches, e.o ?? null), todos = this.juego.npcs.de(base), antes = j.vista.mapa.propios;
    mapa.propios = new Map();
    for (const [i, p] of r.npcs) if (todos[i]) mapa.propios.set(i, Object.assign(Object.create(todos[i]), { pausa: antes?.get(i)?.pausa ?? 0 }, p));
    mapa.dueno = j;
    if (r.extra?.duerme) mapa.encuentros = null; // (ahí todavía no sale nada)
    j.vista.mapa = mapa;
    return {
      mapa: base.id, parches: r.parches, ...(r.npcs.size ? { npcs: [...r.npcs].map(([i, p]) => [i, p.x, p.y, p.dir, ...(p.quitado ? [1] : p.s !== undefined ? [0, p.s] : [])]) } : {}),
      ...(r.oscuro ? { oscuro: r.oscuro } : {}), ...(e.o ? { giros: e.o } : {}), ...(e.f ? { fuerza: 1 } : {}), ...(r.extra ?? {}), ...(suena ? { suena } : {}),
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

  // Le hablaste al NPC i (ya se revisó que está enfrente). true si le contestó un acertijo
  hablar(j, i) {
    if (!j.vista || j.pelea) return false;
    const q = this.datos(j);
    return q.tipo?.hablar?.(q, i) === true;
  }

  // Le ganaste a alguien: quizá se abre algo
  alVencer(j) { this.refrescar(j); }

  // Avanzó su historia: ídem, si aquí hay algo que dependa de ella
  alAvanzar(j) {
    const c = j.vista && j.vista.mapa.id === j.mapa ? this.juego.mapas.get(j.mapa)?.acertijo : null;
    if (c?.tipo === 'historia' || c?.generador) this.refrescar(j, 'interruptor');
  }

  // Le hablaste a una roca y puedes usar FUERZA: desde ahora las empujas (y si ya podías, ¿las regreso?). dice: lo que hizo el POKéMON
  fuerza(j, dice) {
    const e = j.vista?.est;
    if (!e || e.f === undefined) return false;
    if (e.f) this.preguntar(j, ['Con la FUERZA de tu POKéMON puedes empujar las rocas.', '¿Quieres que vuelvan a donde estaban?'], () => { regresar(this, j); this.refrescar(j); });
    else { e.f = 1; this.refrescar(j); this.decir(j, dice); }
    return true;
  }

  // Empuja la roca que tiene enfrente (la mueve su navegador; los demás ven las suyas)
  empujar(j, dir) {
    if (!j.vista || j.pelea || j.visto || j.vista.mapa.id !== j.mapa) return;
    j.dir = dir;
    const r = empujar(this, j, dir);
    if (!r) { this.juego.enviar(j, { t: 'roca', mapa: j.mapa }); return; }
    const q = this.datos(j), pasa = r.cae ? null : q.tipo?.roca?.(q, r);
    if (r.boton || pasa) this.refrescar(j, pasa || 'interruptor'); else this.montar(j);
    this.juego.enviar(j, { t: 'roca', mapa: j.mapa, i: r.i, x: r.x, y: r.y, dir, ...(r.cae ? { cae: true } : {}) });
  }

  // Los paneles de las RUINAS ALFA: 16 piezas revueltas que se cambian de dos en dos. luego(): cuando queda la imagen
  panel(j, especie, luego) {
    const orden = Array.from({ length: PIEZAS_PANEL }, (_, i) => i);
    for (let i = PIEZAS_PANEL - 1; i > 0; i--) { const k = azar(i + 1); [orden[i], orden[k]] = [orden[k], orden[i]]; }
    if (orden.every((v, i) => v === i)) [orden[0], orden[1]] = [orden[1], orden[0]];
    j.panel = { mapa: j.mapa, x: j.x, y: j.y, orden, luego };
    this.juego.enviar(j, { t: 'paneles', especie, orden });
  }

  // El navegador dice los cambios que hizo: si con ellos queda la imagen, sigue la escena
  contestarPanel(j, m) {
    const p = j.panel;
    j.panel = null;
    if (!p || p.mapa !== j.mapa || p.x !== j.x || p.y !== j.y || j.pelea || !Array.isArray(m.cambios) || m.cambios.length > VECES_PANEL) return;
    const orden = p.orden.slice();
    for (const q of m.cambios) {
      const [a, b] = Array.isArray(q) ? q : [];
      if (![a, b].every((v) => Number.isInteger(v) && v >= 0 && v < PIEZAS_PANEL)) return;
      [orden[a], orden[b]] = [orden[b], orden[a]];
    }
    if (orden.every((v, i) => v === i)) p.luego();
  }

  decir(j, textos, extra) { this.juego.entrenadores.dialogo(j, textos, extra); }

  // Una placa en BRAILLE (texto: una página o varias); al cerrarla, luego()
  leer(j, texto, luego) {
    this.decir(j, [texto].flat(), { braille: true, seguir: true });
    j.historiaEspera = { tipo: 'acertijo', si: luego, no: luego, mapa: j.mapa, hasta: Date.now() + ESPERA_MS };
  }

  // Una pregunta de SÍ o NO (textos: uno o varios; la pregunta es el último)
  preguntar(j, textos, si, no = null) {
    this.decir(j, [textos].flat(), { seguir: true, opciones: ['SÍ', 'NO'] });
    j.historiaEspera = { tipo: 'acertijo', si, no, mapa: j.mapa, hasta: Date.now() + ESPERA_MS };
  }

  // Lo que dice alguien y, al cerrarlo, luego()
  contar(j, textos, luego, extra = {}) {
    this.decir(j, textos, { ...extra, seguir: true });
    j.historiaEspera = { tipo: 'acertijo', si: luego, no: luego, mapa: j.mapa, hasta: Date.now() + 4 * ESPERA_MS };
  }

  // Una pregunta con varias respuestas: eligio(cuál), -1 si la dejó sin contestar
  elegir(j, textos, opciones, eligio) {
    this.decir(j, textos, { seguir: true, opciones });
    j.historiaEspera = { tipo: 'acertijo', eligio: (k) => eligio(Number.isInteger(k) && k >= 0 && k < opciones.length ? k : -1), mapa: j.mapa, hasta: Date.now() + ESPERA_MS };
  }

  // Contestó (lo llaman Historia.seguir y Entrenadores.seguir)
  seguir(j, e, m = {}) {
    j.historiaEspera = null;
    if (e.hasta < Date.now() || e.mapa !== j.mapa || j.pelea) return;
    if (e.eligio) e.eligio(m.opcion); else (m.opcion === 0 ? e.si : e.no)?.();
  }
}

// Lo guardado tiene la misma forma que lo nuevo: números y listas de números cortas
const igualForma = (a, b) => (Array.isArray(a)
  ? Array.isArray(b) && b.length <= 400 && b.every((v) => Number.isInteger(v) && v >= 0 && v < 65536) && (!a.length || a.length === b.length)
  : Number.isInteger(a) && Number.isInteger(b) && b >= 0 && b < 65536);
