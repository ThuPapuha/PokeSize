// Peleas con reglas aparte (las del FRENTE BATALLA y las TIENDAS DE BATALLA), encima de la Batalla de siempre:
//   conJuez      TORNEO con JUEZ (DOJO BATALLA, PARDAL): nadie cambia de POKéMON y salen en orden; a los tres turnos de un
//                duelo los JUECES miran iniciativa, técnica y PS, y quien quede peor se retira
//   sinTutela    COMBATE sin TUTELA (PALACIO BATALLA, VERDEGAL): cada POKéMON elige qué usar según su naturaleza

const TURNOS_DUELO = 3;
const SE_CUBREN = new Set(['Protect', 'Detect', 'Endure', 'Fake Out']); // restan iniciativa
const USUARIO = 16, ALIADO = 32; // a quién va un movimiento de estado (o: MoveTarget)

export const conJuez = (Base) => class extends Base {
  noCambia(p) { return super.noCambia(p) ?? (p?.ps > 0 ? 'En un TORNEO con JUEZ no se cambia de POKéMON.' : null); }
  pivotar() {} // Ida y Vuelta y compañía pegan, pero nadie sale

  cambiar(li, i) {
    if (this.activo(li)?.ps > 0) { this.t('¡Pero falló!'); return; }
    super.cambiar(li, i);
  }

  // Salen en el orden en que los elegiste
  pedirReemplazos() {
    const faltan = this.lados.filter((l) => this.activo(l.i).ps <= 0);
    if (!faltan.length) return this.nuevoTurno();
    this.fase = 'reemplazo';
    this.espera = [];
    for (const l of faltan) l.eleccion = { tipo: 'cambio', i: l.equipo.findIndex((p) => p.ps > 0) };
    return this.hacerReemplazos();
  }

  nuevoTurno() {
    super.nuevoTurno();
    const [a, b] = [this.activo(0), this.activo(1)];
    if (this.duelo?.a !== a || this.duelo?.b !== b) this.duelo = { a, b, turnos: 0, iniciativa: [0, 0], tecnica: [0, 0], ps: [a.ps, b.ps] };
  }

  ejecutar(p, usoBase, a) {
    const r = this.rival(p), d = usoBase.base, l = p.lado, D = this.duelo, cubierto = Boolean(r?.v?.protegido), antes = r?.ps;
    if (D) D.iniciativa[l] += SE_CUBREN.has(d.en) ? -1 : d.c !== 2 ? 1 : 0;
    super.ejecutar(p, usoBase, a);
    if (!D || !p.v || p.v.cargando) return;
    if (p.v.fallo) { if (!cubierto) D.tecnica[l] -= 2; return; }
    if (cubierto && r.ps === antes) return;
    const ef = d.c === 2 || !r ? 1 : this.eficaciaContra(p, r, usoBase);
    D.tecnica[l] += ef > 1 ? 2 : ef < 1 ? -1 : 1;
  }

  finDeTurno() {
    super.finDeTurno();
    const D = this.duelo;
    if (this.fase === 'fin' || !D || D.a !== this.activo(0) || D.b !== this.activo(1) || D.a.ps <= 0 || D.b.ps <= 0) return;
    if (++D.turnos >= TURNOS_DUELO) this.juzgar(D);
  }

  // Cada categoría: 2 puntos para el mejor, 1 a cada uno si van igual. El que tenga menos se retira (si empatan, los dos)
  juzgar(D) {
    const pct = [D.a, D.b].map((p, i) => Math.floor((p.ps * 100) / D.ps[i])), notas = [D.iniciativa, D.tecnica, pct];
    const total = [0, 1].map((i) => notas.reduce((n, v) => n + (v[i] > v[1 - i] ? 2 : v[i] === v[1 - i] ? 1 : 0), 0));
    const marca = (v) => (v[0] > v[1] ? 'O - X' : v[0] < v[1] ? 'X - O' : '△ - △');
    this.t('JUEZ: ¡Tiempo! Se acabaron los tres turnos.');
    this.t(`INICIATIVA  ${marca(notas[0])}\nTÉCNICA  ${marca(notas[1])}   PS  ${marca(notas[2])}`);
    this.t(total[0] === total[1] ? 'JUEZ: ¡Empate! ¡Los dos se retiran!' : `JUEZ: ¡Gana ${this.nombre(total[0] > total[1] ? D.a : D.b)}, ${Math.max(...total)} a ${Math.min(...total)}!`);
    for (const [i, p] of [D.a, D.b].entries()) {
      if (total[i] > total[1 - i]) continue;
      p.ps = 0;
      this.evPs(p);
      this.debilitar(p);
    }
    this.duelo = null;
  }
};

// tabla: por naturaleza, [% de atacar, % hasta defenderse] con más de la mitad de los PS y con menos (datos/frente.json)
export const sinTutela = (Base, tabla) => class extends Base {
  peticion(li) {
    const r = super.peticion(li);
    return r?.tipo === 'turno' ? { ...r, sinTutela: true, mega: false, z: false, dinamax: false, tera: null } : r;
  }

  elegir(li, a) {
    if (a?.tipo === 'mov' && this.fase === 'elegir' && this.espera.includes(li)) {
      const { objetivos } = this.peticion(li); // (en dobles, pone delante al que le toca)
      a = this.instinto(this.activo(li));
      if (objetivos) a.objetivo = this.azar.elegir([0, 1].filter((k) => objetivos[k]));
    }
    return super.elegir(li, a);
  }

  decidirIA(li) {
    super.decidirIA(li);
    const l = this.lados[li];
    if (l.eleccion?.tipo === 'mov' && this.fase !== 'reemplazo' && this.fase !== 'pivote') l.eleccion = this.instinto(this.activo(li));
  }

  // De qué grupo es un movimiento: 0 ataca, 1 se protege o se ayuda, 2 molesta al rival
  grupo(d) { return d.c !== 2 ? 0 : d.o & (USUARIO | ALIADO) ? 1 : 2; }

  instinto(p) {
    const usables = p.movs.map((_, i) => i).filter((i) => this.movUsable(p, i) === null);
    if (!usables.length) return { tipo: 'mov', i: -1 };
    if (this.movForzado(p)) return { tipo: 'mov', i: usables[0] };
    const poca = p.ps * 2 <= p.stats.ps, [ataca, defiende] = (tabla[p.naturaleza] ?? [61, 68, 61, 68]).slice(poca ? 2 : 0), n = this.azar.entero(100);
    const quiere = n < ataca ? 0 : n < defiende ? 1 : 2, suyos = usables.filter((i) => this.grupo(this.datos.mov(p.movs[i].id)) === quiere);
    if (poca && !p.arisco) { p.arisco = true; this.avisos = [...(this.avisos ?? []), p]; }
    if (suyos.length) return { tipo: 'mov', i: this.azar.elegir(suyos) };
    p.v.noSabe = this.azar.prob(50); // no tiene nada de lo que le pide el cuerpo
    return { tipo: 'mov', i: this.azar.elegir(usables) };
  }

  anunciar() {
    for (const p of this.avisos ?? []) if (p.ps > 0 && p.v) this.t(`¡Los ojos de ${this.nombre(p)} brillan con fuerza!`);
    this.avisos = [];
  }
  resolverTurno() { this.anunciar(); super.resolverTurno(); }
  resolverDobles() { this.anunciar(); super.resolverDobles(); }

  puedeMoverse(p, uso) {
    if (p.v.noSabe) {
      p.v.noSabe = false;
      this.t(`¡${this.Nombre(p)} no parece capaz de usar su poder!`);
      return false;
    }
    return super.puedeMoverse(p, uso);
  }
};

