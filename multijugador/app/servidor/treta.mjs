// La CASA TRETA de la RUTA 110: el MAESTRO TRETA se esconde en la entrada (cada vez en un sitio); si lo encuentras te abre la
// cortina de su siguiente desafío. En cada habitación hay un pergamino con el código que abre la puerta del fondo, y detrás te
// espera el MAESTRO con un premio. Son ocho, y como en el juego los de en medio piden medallas y el último, ser CAMPEÓN. Con los
// ocho hechos eliges cuál repetir. Los trucos de cada habitación son acertijos normales (servidor/acertijos.mjs).
//
// Lo de cada quien va en la cuenta, `treta`: { n: cuántos lleva, v: 1 si ya lo encontró, c: 0, 1 (leyó el pergamino) o 2 (abrió la
// puerta), p: premio pendiente (1 a 8; 0 = ninguno), d: 1 si acaba de terminar uno (hasta que vuelva a entrar), r: el que repite }
const HABITACIONES = 8, SALAS = '29.', PRIMERA = 3; // 29.3 a 29.10
const ENTRADA_SALA = [0, 21, 2]; // por donde entras: x, y, hacia dónde miras
const DETRAS = 3; // el segundo pide 3 medallas, el tercero 4...
const TOPES = { n: HABITACIONES, v: 1, c: 2, p: HABITACIONES, d: 1, r: HABITACIONES - 1 };
const HACIA = { 1: 2, 2: 1, 3: 4, 4: 3 };

export function limpiarTreta(t) {
  const r = {};
  for (const [k, tope] of Object.entries(TOPES)) { const v = t?.[k]; r[k] = Number.isInteger(v) && v >= 0 && v <= tope ? v : 0; }
  return r;
}
const deTreta = (j) => (j.treta ??= limpiarTreta(j.cuenta?.treta));
function anota(a, j, cambios) {
  Object.assign(deTreta(j), cambios);
  if (!j.cuenta) return;
  j.cuenta.treta = { ...j.treta };
  a.juego.cuentas?.guardar();
}
const actual = (t) => (t.n < HABITACIONES ? t.n : t.r);
const es = (en, x, y) => en[0] === x && en[1] === y;
const conNombre = (j, textos) => [textos].flat().filter(Boolean).map((t) => t.replaceAll('{JUGADOR}', j.nombre));

// Lo que le falta para su siguiente desafío ('' = nada)
function falta({ a, j }) {
  const { n } = deTreta(j);
  if (!n || n >= HABITACIONES) return '';
  if (n === HABITACIONES - 1) return a.juego.historiaDe(j)?.esCampeon(j) ? '' : 'Vuelve cuando seas CAMPEÓN de la LIGA.';
  const pide = n + DETRAS - 1;
  return a.juego.entrenadores.medallas(j).length >= pide ? '' : `Vuelve cuando tengas ${pide} MEDALLAS.`;
}

// Le das su premio (el k, desde 0). true si cupo
function premiar({ a, j }, k, antes, luego, alTerminar) {
  const { hallazgos: h, mochila } = a.juego, [obj] = a.juego.mapas.get(`${SALAS}1`).acertijo.premios[k];
  if (!mochila.cabe(j, obj, 1)) return false;
  h.meter(j, obj, 1);
  mochila.enviar(j, '');
  a.contar(j, [...antes, `¡${j.nombre} obtuvo ${h.llama(obj, 1)}!`, ...luego], alTerminar, { fan: [antes.length, h.fanfarria(obj)] });
  a.juego.log?.(`a ${j.nombre} el MAESTRO TRETA le dio ${h.llama(obj, 1)}`);
  return true;
}

export const TIPOS_TRETA = {
  tretaEntrada: {
    nuevo: () => ({ d: 0, s: 0, o: 0 }), // d: aquí no está (acabas de terminar uno); s: está hablando contigo; o: ya dijo que te observa
    alLlegar({ a, j, e }) {
      e.s = 0;
      if (!deTreta(j).d) return;
      e.d = 1;
      anota(a, j, { d: 0 });
    },
    // 'premio' (te lo debe), 'idea' (te falta algo), 'oculto' (hay que buscarlo) o 'nada'
    como(q) {
      const t = deTreta(q.j);
      if (q.e.d || q.listo) return 'nada';
      if (t.p) return 'premio';
      if (t.v || t.n >= HABITACIONES) return 'nada';
      return falta(q) ? 'idea' : 'oculto';
    },
    ver(q) {
      const { j, base, c, e, r } = q, como = TIPOS_TRETA.tretaEntrada.como(q), seVe = e.s || como === 'premio' || como === 'idea';
      const i = base.npcs.findIndex((n) => n?.i === c.hablan[0]), n = base.npcs[i];
      if (n) r.npcs.set(i, { x: n.x, y: n.y, dir: e.s ? 1 : 2, ...(seVe ? {} : { quitado: true }) });
      if (deTreta(j).v && !e.s) r.parches = c.abierta;
    },
    frente(q, x, y) {
      const { a, j, c, e } = q, t = deTreta(j), cortina = es(c.mira[0], x, y);
      if (cortina && t.n >= HABITACIONES) {
        const cuales = Array.from({ length: HABITACIONES }, (_, k) => `DESAFÍO ${k + 1}`);
        a.elegir(j, [c.textos.entra, '¿Qué desafío quieres repetir?'], [...cuales, 'SALIR'], (k) => {
          if (k < 0 || k >= HABITACIONES) return;
          anota(a, j, { r: k, c: 0 });
          a.juego.teletransportar(j, `${SALAS}${PRIMERA + k}`, ...ENTRADA_SALA);
        });
        return true;
      }
      if (cortina) {
        if (!t.v) { a.decir(j, [c.textos.cortina]); return true; }
        if (e.s) { e.s = 0; a.refrescar(j); }
        a.preguntar(j, c.textos.entra, () => a.juego.teletransportar(j, `${SALAS}${PRIMERA + actual(deTreta(j))}`, ...ENTRADA_SALA));
        return true;
      }
      if (TIPOS_TRETA.tretaEntrada.como(q) !== 'oculto' || !es(c.escondites[t.n] ?? [], x, y)) return false;
      anota(a, j, { v: 1, c: 0 });
      e.s = 1;
      a.refrescar(j, 'interruptor');
      a.contar(j, [c.textos.hallado[t.n], ...(t.n ? [] : c.textos.hola), c.textos.reto], () => { if (j.vista?.est === e) { e.s = 0; a.refrescar(j, 'escalera'); } });
      return true;
    },
    pisar(q) {
      const { a, j, c, e } = q;
      if (e.o || !c.observa.some((en) => es(en, j.x, j.y)) || TIPOS_TRETA.tretaEntrada.como(q) !== 'oculto') return false;
      e.o = 1;
      a.decir(j, [c.textos.observa]);
      return true;
    },
    hablar(q, i) {
      const { a, j, base, c, e } = q, t = deTreta(j), como = TIPOS_TRETA.tretaEntrada.como(q);
      if (base.npcs[i]?.i !== c.hablan[0] || e.s) return false;
      if (como === 'premio') {
        if (premiar(q, t.p - 1, [c.textos.premio], [], () => a.refrescar(j))) anota(a, j, { p: 0 });
        else a.decir(j, [c.textos.premio, '¡Pero no te cabe en la MOCHILA! Vuelve cuando tengas sitio.']);
      } else if (como === 'idea') a.decir(j, [...c.textos.idea, falta(q)]);
      return true;
    },
  },

  treta: {
    nuevo: (c, tipos) => tipos[c.dentro?.tipo]?.nuevo?.(c.dentro) ?? {},
    // Las de otro desafío (un administrador, o quien se quedó dentro de antes) están abiertas
    abierta({ j, c, listo }) { const t = deTreta(j); return listo || actual(t) !== c.n || t.c === 2; },
    dentro: (q) => ({ ...q, c: q.c.dentro }),
    ver(q) {
      const { c, r } = q;
      if (c.dentro) q.tipos[c.dentro.tipo].ver?.(TIPOS_TRETA.treta.dentro(q));
      if (TIPOS_TRETA.treta.abierta(q)) r.parches = [...r.parches, ...c.puerta];
    },
    frente(q, x, y) {
      const { a, j, c } = q, t = deTreta(j), puerta = es(c.mira[0], x, y), suya = actual(t) === c.n && !q.listo;
      if (!puerta && !es(c.rollo, x, y)) return c.dentro ? q.tipos[c.dentro.tipo].frente?.(TIPOS_TRETA.treta.dentro(q), x, y) === true : false;
      if (puerta) {
        if (TIPOS_TRETA.treta.abierta(q)) return false;
        if (!t.c) { a.decir(j, [c.textos.cerrada]); return true; }
        anota(a, j, { c: 2 });
        a.refrescar(j, 'derrumbe');
        a.decir(j, conNombre(j, c.textos.abre));
      } else if (suya && !t.c) {
        anota(a, j, { c: 1 });
        a.decir(j, conNombre(j, c.textos.rollo), { fan: [0, 370] });
      } else a.decir(j, [c.textos.leido]);
      return true;
    },
    pisar(q, k) { return q.c.dentro ? q.tipos[q.c.dentro.tipo].pisar?.(TIPOS_TRETA.treta.dentro(q), k) === true : false; },
    hablar(q, i) { return q.c.dentro ? q.tipos[q.c.dentro.tipo].hablar?.(TIPOS_TRETA.treta.dentro(q), i) === true : false; },
  },

  // Cada interruptor abre su puerta, y ya no se levanta
  botones: {
    nuevo: (c) => ({ b: c.botones.map(() => 0) }),
    ver({ c, e, r }) { r.parches = c.botones.flatMap((b, i) => (e.b[i] ? b.parches : [])); },
    pisar({ a, j, c, e }) {
      const i = c.botones.findIndex((b) => es(b.en, j.x, j.y));
      if (i < 0 || e.b[i]) return false;
      e.b[i] = 1;
      a.refrescar(j, 'interruptor');
      return false;
    },
  },

  // Los MECAÑECOS: al pasar por delante de uno (o al hablarle) te hace una pregunta; si fallas, desde la entrada
  mecas: {
    nuevo: (c) => ({ m: c.mecas.map(() => 0) }),
    ver({ base, r, c, e, j }) { // el que ya contestaste te sigue mirando
      for (const [k, meca] of c.mecas.entries()) {
        const i = base.npcs.findIndex((n) => n?.i === meca.i), n = base.npcs[i];
        if (n && e.m[k]) r.npcs.set(i, { x: n.x, y: n.y, dir: n.x === j.x ? (j.y > n.y ? 1 : 2) : j.x > n.x ? 4 : 3 });
      }
    },
    pregunta(q, k) {
      const { a, j, base, c, e } = q, meca = c.mecas[k], p = meca.preguntas[Math.floor(Math.random() * meca.preguntas.length)];
      a.elegir(j, [meca.hola, p.texto], p.opciones, (dijo) => {
        if (dijo < 0) { TIPOS_TRETA.mecas.pregunta(q, k); return; } // (no se puede dejar sin contestar)
        if (dijo === p.si) { e.m[k] = 1; a.refrescar(j, 'interruptor'); a.decir(j, [c.bien]); return; }
        a.contar(j, c.mal, () => {
          if (j.vista?.est !== e) return;
          e.m.fill(0);
          a.juego.teletransportar(j, base.id, ...ENTRADA_SALA);
        });
      });
      return true;
    },
    pisar(q) {
      const k = q.listo ? -1 : q.c.mecas.findIndex((m) => m.ve.some((en) => es(en, q.j.x, q.j.y)));
      return k >= 0 && !q.e.m[k] ? TIPOS_TRETA.mecas.pregunta(q, k) : false;
    },
    hablar(q, i) {
      const k = q.c.mecas.findIndex((m) => m.i === q.base.npcs[i]?.i);
      if (k < 0) return false;
      if (!q.e.m[k] && !q.listo) return TIPOS_TRETA.mecas.pregunta(q, k);
      q.a.decir(q.j, [q.c.bien]);
      return true;
    },
  },

  // El fondo: ahí está el MAESTRO si acabas de abrir su puerta
  tretaFinal: {
    nuevo: () => ({ s: 0, o: 0 }), // s: ya te dio el premio y se está despidiendo
    alLlegar({ e }) { e.s = 0; },
    esta: ({ j, e, listo }) => { const t = deTreta(j); return e.s === 1 || (!listo && t.n < HABITACIONES && t.c === 2); },
    ver(q) {
      const { base, c, r, j, e } = q, i = base.npcs.findIndex((n) => n?.i === c.hablan[0]), n = base.npcs[i];
      if (n) r.npcs.set(i, { x: n.x, y: n.y, dir: e.s ? HACIA[j.dir] : n.dir ?? 4, ...(TIPOS_TRETA.tretaFinal.esta(q) ? {} : { quitado: true }) });
    },
    pisar(q) {
      const { a, j, c, e } = q;
      if (e.o || e.s || !es(c.ignora, j.x, j.y) || !TIPOS_TRETA.tretaFinal.esta(q)) return false;
      e.o = 1;
      a.decir(j, [c.textos.ignora]);
      return true;
    },
    hablar(q, i) {
      const { a, j, base, c, e } = q, t = deTreta(j);
      if (base.npcs[i]?.i !== c.hablan[0]) return false;
      if (e.s || !TIPOS_TRETA.tretaFinal.esta(q)) return true;
      const k = t.n, dice = c.premios[k][1], antes = [c.textos.hola, ...dice.slice(0, -1)], adios = dice.slice(-1);
      const seVa = () => { if (j.vista?.est === e) { e.s = 0; a.refrescar(j, 'derrumbe'); } };
      e.s = 1;
      anota(a, j, { n: k + 1, v: 0, c: 0, d: 1 });
      if (!premiar(q, k, antes, adios, seVa)) { anota(a, j, { p: k + 1 }); a.contar(j, [...antes, ...c.textos.noCabe, ...adios], seVa); }
      a.refrescar(j);
      return true;
    },
  },
};
