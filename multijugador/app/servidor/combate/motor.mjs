// Motor de combate individual (1 contra 1) de Quetzal Online. Lo controla el servidor:
// los clientes solo eligen acciones (que se validan aquí) y reciben eventos con el texto ya escrito.
//
// Incluye: fórmula de daño de la 9.ª generación, tipos, estados, cambios de características,
// clima, campos, pantallas, trampas, objetos y habilidades más comunes, y las mecánicas especiales
// de Quetzal: megaevolución (y regresión primigenia / Ultraexplosión), movimientos Z, Dinamax/Gigamax
// y teracristalización. Cada lado puede usar cada mecánica una vez por combate.
import {
  TIPOS, T, eficacia, NOMBRE_STAT, BANDERA, OBJETIVO, Z_TIPO, Z_PRIMERO, Z_EXCLUSIVOS, potenciaZ, potenciaMax,
  MAX_POR_TIPO, GIGAMAX, OBJETO_TIPO, GEMA, BAYA_RESISTE, esTipo,
} from './datos.mjs';
import { expParaNivel } from '../../publico/crecimiento.js';
import { Azar, crearPokemon, aplicarEspecie, curvaDe, generoDe } from './pokemon.mjs';
import { listaMochila, validarObjeto, usarObjeto, repartirExp, setDe, MEDICINAS } from './objetos.mjs';
import { efectoDeEstado, efectoTrasGolpe, poderVariable, antesDeGolpear, CURATIVOS, efectoMax, DOS_TURNOS, PROPIO, RIVAL } from './efectos.mjs';

const ESTADOS = { par: 'paralizado', que: 'quemado', ven: 'envenenado', tox: 'gravemente envenenado', dor: 'dormido', con: 'congelado' };
// Los movimientos de estado que pone cada uno (para la IA: no repetirlos ni usarlos contra quien es inmune)
const ESTADO_IA = {
  'Thunder Wave': 'par', 'Stun Spore': 'par', Glare: 'par', 'Will-O-Wisp': 'que', 'Will-o-Wisp': 'que', Toxic: 'tox',
  'Poison Powder': 'ven', 'Poison Gas': 'ven', Spore: 'dor', 'Sleep Powder': 'dor', Hypnosis: 'dor', Sing: 'dor',
  'Lovely Kiss': 'dor', 'Grass Whistle': 'dor', 'Dark Void': 'dor', Yawn: 'dor', 'Confuse Ray': 'con', Supersonic: 'con',
  'Sweet Kiss': 'con', 'Teeter Dance': 'con',
};
const POLVOS = new Set(['Stun Spore', 'Poison Powder', 'Sleep Powder', 'Spore']);
// Los que Amor Filial no repite (tampoco los de varios golpes, los de dos turnos, los de K.O. ni los que hacen caer a quien los usa)
const SIN_FILIAL = new Set(['Final Gambit', 'Fling', 'Endeavor', 'Ice Ball', 'Rollout', 'Uproar']);
const CLIMAS = { lluvia: 'Está lloviendo.', sol: 'El sol pega fuerte.', arena: 'Hay una tormenta de arena.', granizo: 'Está granizando.', nieve: 'Está nevando.' };
const TERRENOS = { electrico: 'eléctrico', hierba: 'de hierba', niebla: 'de niebla', psiquico: 'psíquico' };
// Índices en la tabla de animaciones del juego: tras los movimientos normales van los Z y luego los Max
const ANIM_Z = 849, ANIM_MAX = 884;
const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const etapaMult = (s) => (s >= 0 ? (2 + s) / 2 : 2 / (2 - s));
const etapaPrec = (s) => (s >= 0 ? (3 + s) / 3 : 3 / (3 - s));

function volatiles() {
  return {
    etapas: { at: 0, df: 0, ae: 0, de: 0, ve: 0, pr: 0, ev: 0 }, critico: 0, confusion: 0, retroceso: false,
    protegido: null, protegerSeguidos: 0, drenadoras: false, atrapado: 0, sustituto: 0, cargando: null, semi: null,
    recarga: false, bloqueado: null, eleccion: null, mofa: 0, otraVez: null, anulado: null, ultimoMov: 0, fallo: false,
    entro: 0, golpeado: false, danoTurno: null, bajaron: false, carga: false, raiz: false, anillo: false, bostezo: 0,
    maldito: false, absorbeFuego: false, focoLaser: false, salCura: false, levita: 0, perdioObjeto: false, tiposExtra: null,
    acumula: 0, primero: false, sinHabilidad: false, enfocado: false, tarShot: false, cambio: false,
  };
}

export class Batalla {
  // lados: [{ nombre, equipo: [sets], ia, salvaje, ivs?, entrenador?, trucos?, intro?, trucosPermitidos?, jefe? }]
  // jefe (con salvaje): un legendario de la historia que no se atrapa ni deja huir; { grillete: true } además empieza
  // con +1 en todo y dinamaximizado (los tres primeros turnos), como en historia/hoenn.md (sección 7)
  // trucosPermitidos: las mecánicas que ese lado ya desbloqueó (['mega', 'z', 'dinamax', 'tera']); sin ella, todas
  // entrenador: la IA piensa (busca el mejor golpe) y usa su mecánica (trucos: { índice: 'mega'|'z'|'dinamax'|'tera' })
  // lugar: dónde es, para las Poké Balls (ver multiplicador en objetos.mjs)
  constructor({ datos, lados, azar = new Azar(), tipo = 'salvaje', lugar = null }) {
    this.lugar = lugar;
    this.datos = datos;
    this.azar = azar;
    this.tipo = tipo;
    this.lados = lados.map((l, i) => ({
      i, nombre: l.nombre, ia: Boolean(l.ia), salvaje: Boolean(l.salvaje), entrenador: Boolean(l.entrenador && l.ia),
      jefe: l.salvaje && l.jefe && typeof l.jefe === 'object' ? { grillete: l.jefe.grillete === true } : null,
      trucos: l.trucos && typeof l.trucos === 'object' ? { ...l.trucos } : {}, intro: typeof l.intro === 'string' ? l.intro : '',
      equipo: l.equipo.map((s, k) => crearPokemon(datos, s, l.ivs?.[k] ? { ivs: l.ivs[k] } : {})),
      activo: 0, cond: {}, usados: {}, eleccion: null, participantes: new Set(), capturado: null,
      mochila: l.mochila instanceof Map ? l.mochila : null, caja: Boolean(l.caja), gasto: false, deJuego: l.deJuego === true, uno: l.uno === true,
      permitidos: Array.isArray(l.trucosPermitidos) ? new Set(l.trucosPermitidos) : null,
    }));
    // sale el primero que pueda pelear (en la historia los PS se guardan entre peleas)
    for (const l of this.lados) l.activo = Math.max(0, l.equipo.findIndex((p) => p.ps > 0));
    for (const l of this.lados) l.equipo.forEach((p) => { p.lado = l.i; });
    this.campo = { clima: null, climaT: 0, terreno: null, terrenoT: 0, espacioRaro: 0, gravedad: 0, deseo: [], futuro: [] };
    this.turno = 0;
    this.fase = 'inicio';
    this.espera = [];
    this.cola = [];
    this.ev = [];
    this.ganador = null;
    this.resultado = null;
    this.porCaer = [];
    this.enAccion = false;
  }

  // ------------------------------------------------------------ utilidades

  activo(l) { const lado = this.lados[l]; return lado.equipo[lado.activo] || null; }
  rival(p) { return this.activo(1 - p.lado); }
  enfrente(p) { return [this.rival(p)]; } // todos los que tiene enfrente (en dobles, los dos)
  enPie(lado) { return [lado.activo]; } // los que están peleando (en dobles, dos)
  lado(p) { return this.lados[p.lado]; }
  // ¿Ese lado ya desbloqueó esa mecánica? (ver servidor/trucos.mjs)
  permite(lado, k) { return !lado.permitidos || lado.permitidos.has(k); }
  esp(p) { return this.datos.especie(p.especie); }
  hab(p) {
    if (!p || p.v?.sinHabilidad) return '';
    return this.datos.enHab(p.habilidad);
  }
  // habilidad del defensor, ignorada por Rompemoldes y similares del atacante
  habDef(def, atk) {
    const h = this.hab(atk);
    if (atk && atk !== def && (h === 'Mold Breaker' || h === 'Teravolt' || h === 'Turboblaze')) return '';
    return this.hab(def);
  }
  obj(p) {
    if (!p?.objeto || this.hab(p) === 'Klutz') return '';
    return this.datos.enObj(p.objeto);
  }
  // Los cristales Z, y su megapiedra a quien puede usarla, no se los quita ni se los cambia nadie (Desarme, Truco, Ladrón...)
  objetoFijo(p) {
    return this.datos.esCristalZ(p.objeto) || (this.datos.especie(p.original)?.fc || []).some((f) => [11, 13, 16].includes(f[0]) && f[2] === p.objeto);
  }
  quitarObjeto(p) {
    if (!p.objeto) return;
    p.objeto = 0;
    if (p.v) p.v.perdioObjeto = true;
  }
  tiposDe(p) {
    if (p.tera) return [p.teraTipo];
    const t = [...p.tipos];
    if (p.v?.tiposExtra) for (const x of p.v.tiposExtra) if (!t.includes(x)) t.push(x);
    return t.length ? t : [T.MISTERIO];
  }
  tieneTipo(p, t) { return this.tiposDe(p).includes(t); }
  enSuelo(p) {
    if (this.campo.gravedad) return true;
    if (this.tieneTipo(p, T.VOLADOR) || this.hab(p) === 'Levitate' || this.obj(p) === 'Air Balloon' || p.v?.levita) return false;
    return true;
  }
  climaActivo() {
    for (const p of this.enCampo()) {
      if (p && p.ps > 0 && ['Cloud Nine', 'Air Lock'].includes(this.hab(p))) return null;
    }
    return this.campo.clima;
  }

  // Su mote o, si no tiene, el nombre de su especie
  llama(p) { return p.mote || this.datos.nombreEspecie(p.especie); }

  nombre(p) {
    const lado = this.lado(p), n = this.llama(p);
    if (lado.jefe) return `${lado.jefe.grillete ? 'el' : ''} ${n}${lado.jefe.grillete ? ' encadenado' : ''}`.trim();
    if (lado.salvaje) return `el ${n} salvaje`;
    if (lado.entrenador) return `el ${n} enemigo`;
    if (this.tipo === 'jugadores') return `${n} de ${lado.nombre}`;
    return n;
  }
  Nombre(p) { return mayus(this.nombre(p)); }
  // "del Pikachu salvaje" / "de Pikachu", "al Pikachu salvaje" / "a Pikachu"
  de(p) { const n = this.nombre(p); return n.startsWith('el ') ? `del ${n.slice(3)}` : `de ${n}`; }
  a(p) { const n = this.nombre(p); return n.startsWith('el ') ? `al ${n.slice(3)}` : `a ${n}`; }
  nObj(p) { return this.datos.nombreObj(p.objeto) || 'su objeto'; }
  t(texto) { if (texto) this.ev.push({ e: 'txt', t: texto }); }
  // Daño base de la fórmula con un 85-100 % al azar (para la confusión)
  formula(p, poder, A, D) {
    const base = Math.floor(Math.floor((Math.floor((2 * p.nivel) / 5 + 2) * poder * A) / D) / 50) + 2;
    return Math.max(1, Math.floor((base * (85 + this.azar.entero(16))) / 100));
  }

  datosVisibles(p) {
    const especie = this.datos.especie(p.original), curva = curvaDe(especie);
    return { genero: generoDe(especie, p), xp: p.exp, inicioXp: expParaNivel(curva,p.nivel), siguienteXp: p.nivel < 100 ? expParaNivel(curva,p.nivel+1) : null };
  }

  eficaciaVista(p, r, d) {
    if (d.c === 2 || !r) return null;
    return this.eficaciaContra(p, r, { tipo: this.tipoMov(p,d), base: d });
  }

  publico(p) {
    if (!p) return null;
    return {
      ...this.datosVisibles(p), n: this.llama(p), sp: p.especie, nv: p.nivel, ps: p.ps, max: p.stats.ps, est: p.estado,
      tipos: this.tiposDe(p), tera: p.tera ? p.teraTipo : null, dmax: p.dmax > 0, gmax: p.gmax, mega: p.mega,
      ...(p.shiny ? { shiny: true } : {}),
    };
  }
  // En dobles un efecto puede afectar al compañero o a varios Pokémon del mismo lado.
  // Guardar el puesto al emitirlo, antes de que un cambio o el siguiente ataque mueva el foco.
  posicion(p) {
    const l = this.lado(p);
    return l.puestos ? { l: p.lado, puesto: l.puestos.indexOf(l.equipo.indexOf(p)) } : { l: p.lado };
  }
  evPs(p, extra = {}) { this.ev.push({ e: 'ps', ...this.posicion(p), ps: p.ps, max: p.stats.ps, ...extra }); }

  estado() {
    return {
      turno: this.turno, fase: this.fase, tipo: this.tipo,
      lados: this.lados.map((l) => ({
        nombre: l.nombre, salvaje: l.salvaje, activo: this.publico(this.activo(l.i)),
        equipo: l.equipo.map((p) => (p.ps > 0 ? (p.estado ? 2 : 1) : 0)),
      })),
      clima: this.climaActivo(), terreno: this.campo.terreno,
    };
  }

  // ------------------------------------------------------------ inicio y flujo

  iniciar() {
    this.ev = [];
    const [a, b] = this.lados;
    const pb = this.activo(1), pa = this.activo(0);
    if (b.jefe) { this.t(b.intro || `¡${this.datos.nombreEspecie(pb.especie)} te ataca!`); }
    else if (b.salvaje) this.t(`¡Un ${this.datos.nombreEspecie(pb.especie)} salvaje apareció!`);
    else { this.t(`¡${b.nombre} quiere pelear!`); this.t(b.intro); }
    this.entrar(1, b.activo);
    this.entrar(0, a.activo);
    if (b.jefe?.grillete) this.grillete(pb);
    this.alEntrar([pa, pb].sort((x, y) => this.velocidad(y) - this.velocidad(x)));
    this.ev = this.ev.filter((e) => e.e !== 'txt' || e.t);
    this.nuevoTurno();
    return this.sacarEventos();
  }

  sacarEventos() { this.procesarDebilitados(); const r = this.ev; this.ev = []; return r; }

  nuevoTurno() {
    this.turno++;
    this.fase = 'elegir';
    for (const l of this.lados) l.eleccion = null;
    this.espera = this.lados.filter((l) => !l.ia).map((l) => l.i);
    for (const p of this.enCampo()) {
      if (p?.v) {
        Object.assign(p.v, { retroceso: false, golpeado: false, danoTurno: null, bajaron: false, protegido: null, protegidoTipo: null, primero: false, enfocado: false, aguante: false });
      }
    }
  }

  // Lo que tiene que decidir un lado ahora mismo (para el menú del cliente)
  peticion(li) {
    const lado = this.lados[li], p = this.activo(li);
    if (!this.espera.includes(li) || !p) return null;
    const equipo = lado.equipo.map((x, i) => ({
      ...this.datosVisibles(x), n: this.llama(x), sp: x.especie, nv: x.nivel, ps: x.ps, max: x.stats.ps, est: x.estado,
      activo: i === lado.activo && this.fase !== 'reemplazo', ok: x.ps > 0 && i !== lado.activo,
      objeto: this.datos.nombreObj(x.objeto), hab: this.datos.nombreHab(x.habilidad), tipos: this.tiposDe(x),
      ...(x.shiny ? { shiny: true } : {}),
    }));
    if (this.fase === 'reemplazo' || this.fase === 'pivote') return { tipo: 'cambio', equipo, turno: this.turno };
    const forzado = this.movForzado(p);
    const movs = p.movs.map((m, i) => {
      const d = this.datos.mov(m.id);
      return {
        id: m.id, n: d.n, eficacia: this.eficaciaVista(p,this.rival(p),d), t: this.tipoMov(p, d), pp: m.pp, max: m.max, c: d.c, p: d.p, a: d.a,
        ok: forzado === null ? this.movUsable(p, i) === null : forzado.i === i,
        z: this.nombreZDe(p, i), dmax: this.nombreMaxDe(p, i),
      };
    });
    return {
      tipo: 'turno', turno: this.turno, movs, equipo, forzado: forzado !== null,
      puedeCambiar: this.puedeCambiar(p), noCambia: this.noCambia(p), huir: this.lados[1 - li].salvaje && !this.lados[1 - li].jefe,
      ...(lado.multa > 0 ? { multa: lado.multa } : {}), // lo que cuesta rendirse (Mochila.multa)
      mochila: this.lados[1 - li].salvaje || this.lados[1 - li].entrenador
        ? listaMochila(this.datos, lado.mochila, this.lados[1 - li].salvaje && !this.lados[1 - li].jefe, lado.deJuego).map(({ id, n, clase, c }) => ({ id, n, clase, c })) : null,
      mega: this.puedeMega(p), z: this.permite(lado, 'z') && movs.some((m) => m.z && m.ok) && !lado.usados.z && !p.dmax,
      dinamax: this.puedeDinamax(p), gigamax: Boolean(this.puedeDinamax(p) && this.formaGigamax(p)),
      tera: this.puedeTera(p) ? p.teraTipo : null,
    };
  }

  // Un jugador elige. Devuelve { error } o { eventos } (null si aún falta el otro lado).
  elegir(li, a) {
    if (this.fase === 'fin') return { error: 'La pelea ya terminó.' };
    if (!this.espera.includes(li)) return { error: 'Ahora no te toca elegir.' };
    const error = this.validar(li, a);
    if (error) return { error };
    this.lados[li].eleccion = a;
    this.espera = this.espera.filter((x) => x !== li);
    if (this.espera.length) return { eventos: null };
    return { eventos: this.avanzar() };
  }

  validar(li, a) {
    const lado = this.lados[li], p = this.activo(li);
    if (!a || typeof a !== 'object') return 'Acción inválida.';
    if (this.fase === 'reemplazo' || this.fase === 'pivote') {
      if (a.tipo !== 'cambio') return 'Tienes que elegir un Pokémon.';
      const x = lado.equipo[a.i];
      if (!Number.isInteger(a.i) || !x || x.ps <= 0 || a.i === lado.activo) return 'Ese Pokémon no puede salir.';
      return null;
    }
    if (a.tipo === 'huir') {
      if (this.lados[1 - li].jefe) return '¡No puedes huir!';
      return this.lados[1 - li].salvaje ? null : 'No puedes huir de un combate contra otro jugador.';
    }
    if (a.tipo === 'rendirse') return null;
    if (a.tipo === 'objeto') return validarObjeto(this, li, a);
    if (a.tipo === 'cambio') {
      const x = lado.equipo[a.i];
      if (!Number.isInteger(a.i) || !x || x.ps <= 0 || a.i === lado.activo) return 'Ese Pokémon no puede salir.';
      return this.noCambia(p);
    }
    if (a.tipo !== 'mov') return 'Acción inválida.';
    const forzado = this.movForzado(p);
    if (forzado) { a.i = forzado.i; a.mega = a.z = a.dinamax = a.tera = false; return null; }
    if (!Number.isInteger(a.i) || a.i < -1 || a.i >= p.movs.length) return 'Movimiento inválido.';
    if (a.i === -1) { // Forcejeo
      if (p.movs.some((_, i) => this.movUsable(p, i) === null)) return 'Todavía tienes movimientos.';
      a.mega = a.z = a.dinamax = a.tera = false;
      return null;
    }
    const motivo = this.movUsable(p, a.i);
    if (motivo) return motivo;
    for (const k of ['mega', 'z', 'dinamax', 'tera']) a[k] = a[k] === true;
    if (a.mega && !this.puedeMega(p)) return 'No puede megaevolucionar.';
    if (a.z && (!this.permite(lado, 'z') || lado.usados.z || !this.nombreZDe(p, a.i) || p.dmax)) return 'No puede usar un movimiento Z.';
    if (a.dinamax && !this.puedeDinamax(p)) return 'No puede dinamaximizarse.';
    if (a.tera && !this.puedeTera(p)) return 'No puede teracristalizarse.';
    if ((a.mega ? 1 : 0) + (a.z ? 1 : 0) + (a.dinamax ? 1 : 0) > 1) return 'Solo una mecánica especial por turno.';
    if (a.dinamax && a.tera) return 'No se puede dinamaximizar y teracristalizar a la vez.';
    return null;
  }

  // La IA. Los salvajes eligen un movimiento al azar; los entrenadores buscan el que más daño hace (tipo, STAB,
  // precisión), usan los de estado cuando sirven (subirse las características con la vida alta, curarse con la vida
  // baja, dormir o paralizar a quien no tiene problemas de estado ni es inmune), rematan con prioridad a quien le
  // queda poca vida, se curan con su mochila (los líderes y la liga), sacan al que mejor le va al rival y usan su
  // mecánica (mega, Z, Dinamax o Tera) con su as, que guardan para el final. Solo con lo que se ve en el combate:
  // nunca mira lo que eligió el jugador en ese turno.
  decidirIA(li) {
    const lado = this.lados[li], p = this.activo(li);
    if (this.fase === 'reemplazo' || this.fase === 'pivote') {
      const vivos = lado.equipo.map((x, i) => (x.ps > 0 && i !== lado.activo ? i : -1)).filter((i) => i >= 0);
      lado.eleccion = { tipo: 'cambio', i: lado.entrenador ? this.mejorReemplazo(li, vivos) : vivos[0] };
      return;
    }
    const forzado = this.movForzado(p);
    if (forzado) { lado.eleccion = { tipo: 'mov', i: forzado.i }; return; }
    const usables = p.movs.map((_, i) => i).filter((i) => this.movUsable(p, i) === null);
    if (!lado.entrenador || !usables.length) {
      lado.eleccion = { tipo: 'mov', i: usables.length ? this.azar.elegir(usables) : -1 };
      return;
    }
    const medicina = this.medicinaIA(lado, p);
    if (medicina) { lado.eleccion = medicina; return; }
    const r = this.rival(p);
    const notas = usables.map((i) => [i, r ? this.notaMov(p, r, i, true) : 1]);
    if (r) {
      const mejor = Math.max(0, ...notas.filter(([i]) => this.datos.mov(p.movs[i].id)?.c !== 2).map(([, n]) => n));
      const poca = r.ps / r.stats.ps <= 0.3;
      for (const x of notas) {
        const d = this.datos.mov(p.movs[x[0]].id);
        if (d?.c === 2) x[1] = this.notaEstado(p, r, d, mejor) * (0.85 + this.azar.siguiente() * 0.3);
        else if (poca && d?.pr > 0 && x[1] > 0) x[1] *= 1.8; // rematar antes de que le peguen
      }
    }
    notas.sort((a, b) => b[1] - a[1]);
    const a = { tipo: 'mov', i: notas[0][0] };
    const truco = lado.trucos[lado.activo];
    if (truco === 'mega' && this.puedeMega(p)) a.mega = true;
    else if (truco === 'dinamax' && this.puedeDinamax(p)) a.dinamax = true;
    else if (truco === 'tera' && this.puedeTera(p)) a.tera = true;
    else if (truco === 'z' && !lado.usados.z && !p.dmax) {
      const z = notas.find(([i]) => this.nombreZDe(p, i) && this.datos.mov(p.movs[i].id)?.c !== 2);
      if (z) { a.i = z[0]; a.z = true; }
    }
    lado.eleccion = a;
  }

  // Un entrenador con mochila (líderes y liga) se cura cuando a su Pokémon le queda poca vida (no siempre)
  medicinaIA(lado, p) {
    if (!lado.mochila?.size || p.ps <= 0 || p.ps > p.stats.ps * 0.25 || this.azar.siguiente() > 0.7) return null;
    for (const [obj, n] of lado.mochila) {
      const med = MEDICINAS[this.datos.enObj(obj)];
      if (n > 0 && med?.ps) return { tipo: 'objeto', obj, i: lado.activo };
    }
    return null;
  }

  // Qué tan buena idea es un movimiento de estado d de p contra r, al lado del mejor golpe que tiene (mejor)
  notaEstado(p, r, d, mejor) {
    const vida = p.ps / p.stats.ps;
    if (CURATIVOS.has(d.en)) return vida < 0.4 ? Math.max(90, mejor * 1.2) : vida < 0.6 ? 30 : 0;
    const sube = d.o === OBJETIVO.USUARIO ? PROPIO[d.ef] : null;
    if (sube) {
      const ya = Object.keys(sube).reduce((a, k) => a + Math.max(0, p.v?.etapas?.[k] ?? 0), 0);
      return vida >= 0.7 && ya < 2 ? Math.max(40, mejor * 0.9) : 3;
    }
    const est = ESTADO_IA[d.en];
    if (est) {
      if (est === 'con') return r.v?.confusion ? 0 : 20;
      if (r.estado || this.inmuneIA(r, est, d)) return 0;
      return est === 'dor' ? Math.max(50, mejor * 0.8) : Math.max(35, mejor * 0.6);
    }
    if (RIVAL[d.ef]) return 10;
    return 15;
  }

  // ¿r es inmune al problema de estado est que pone el movimiento d? (por sus tipos)
  inmuneIA(r, est, d) {
    const tipos = this.tiposDe(r);
    if (POLVOS.has(d.en) && tipos.includes(T.PLANTA)) return true;
    if (d.en === 'Thunder Wave' && tipos.some((t) => eficacia(T.ELECTRICO, t) === 0)) return true;
    if (est === 'par') return tipos.includes(T.ELECTRICO);
    if (est === 'que') return tipos.includes(T.FUEGO);
    if (est === 'ven' || est === 'tox') return tipos.includes(T.VENENO) || tipos.includes(T.ACERO);
    return false;
  }

  // Qué tan bueno es el movimiento i de p contra r (con algo de azar si se pide)
  notaMov(p, r, i, azar = false) {
    const d = this.datos.mov(p.movs[i]?.id);
    if (!d) return 0;
    const ruido = azar ? 0.85 + this.azar.siguiente() * 0.3 : 1;
    if (d.c === 2) return (r.estado ? 8 : 30) * ruido; // de estado: a veces vale la pena
    const tipo = this.tipoMov(p, d);
    let ef = 1;
    for (const t of this.tiposDe(r)) ef *= eficacia(tipo, t);
    const stab = this.tieneTipo(p, tipo) ? 1.5 : 1;
    const prec = d.a > 0 && d.a <= 100 ? d.a / 100 : 1;
    const poder = d.p > 1 ? d.p : 60; // los de daño fijo o variable valen como uno mediano
    return poder * ef * stab * prec * ruido;
  }

  // El que entra cuando cae uno: el que mejor golpea al de enfrente. Los que tienen mecánica van al final, y el último
  // de todos el que megaevoluciona
  mejorReemplazo(li, vivos) {
    if (!vivos.length) return undefined;
    const lado = this.lados[li], r = this.activo(1 - li);
    const lista = [vivos.filter((i) => !lado.trucos[i]), vivos.filter((i) => lado.trucos[i] !== 'mega'), vivos].find((l) => l.length);
    if (!r || r.ps <= 0) return lista[0];
    let mejor = lista[0], nota = -1;
    for (const i of lista) {
      const x = lado.equipo[i];
      const n = Math.max(0, ...x.movs.map((_, k) => this.notaMov(x, r, k)));
      if (n > nota) { nota = n; mejor = i; }
    }
    return mejor;
  }

  avanzar() {
    this.ev = [];
    if (this.fase === 'reemplazo') this.hacerReemplazos();
    else if (this.fase === 'pivote') this.terminarPivote();
    else this.resolverTurno();
    return this.sacarEventos();
  }

  // ------------------------------------------------------------ turno

  resolverTurno() {
    for (const l of this.lados) if (l.ia) this.decidirIA(l.i);
    // rendirse y huir van primero
    for (const l of this.lados) {
      const a = l.eleccion;
      if (a.tipo === 'rendirse') { this.t(`${l.nombre} se rindió.`); return this.terminar(1 - l.i, 'rendicion'); }
      if (a.tipo === 'huir') {
        this.ev.push({ e: 'huye', l: l.i });
        this.t('¡Escapaste sin problemas!');
        return this.terminar(null, 'huida');
      }
    }
    // objetos de la mochila (antes que todo lo demás, como en el juego)
    for (const l of this.lados) {
      if (l.eleccion.tipo !== 'objeto') continue;
      usarObjeto(this, l.i, l.eleccion);
      if (this.fase === 'fin') return;
    }
    // cambios (el más rápido primero)
    const cambios = this.lados.filter((l) => l.eleccion.tipo === 'cambio').sort((a, b) => this.velocidad(this.activo(b.i)) - this.velocidad(this.activo(a.i)));
    for (const l of cambios) this.cambiar(l.i, l.eleccion.i);
    if (this.fase === 'fin') return;
    // mecánicas especiales antes de moverse
    const movs = this.lados.filter((l) => l.eleccion.tipo === 'mov');
    movs.sort((a, b) => this.velocidad(this.activo(b.i)) - this.velocidad(this.activo(a.i)));
    for (const l of movs) {
      const p = this.activo(l.i), a = l.eleccion;
      if (a.tera) this.teracristalizar(p);
      if (a.mega) this.megaevolucionar(p);
      if (a.dinamax) this.dinamaximizar(p);
    }
    // orden de los movimientos: prioridad, velocidad (Espacio Raro la invierte) y azar
    const acciones = movs.map((l) => {
      const p = this.activo(l.i), a = l.eleccion;
      const uso = this.usoMax(p, this.prepararUso(p, a));
      return { l: l.i, p, a, uso, prioridad: this.prioridad(p, uso), vel: this.velocidad(p), azar: this.azar.siguiente() };
    });
    for (const x of acciones) if (this.obj(x.p) === 'Quick Claw' && this.azar.prob(20)) { x.garra = true; }
    acciones.sort((a, b) => b.prioridad - a.prioridad || (b.garra ? 1 : 0) - (a.garra ? 1 : 0)
      || (this.campo.espacioRaro ? a.vel - b.vel : b.vel - a.vel) || a.azar - b.azar);
    if (acciones[0]) acciones[0].p.v.primero = true;
    for (const x of acciones) if (x.uso.base.en === 'Focus Punch' && !x.uso.z && !x.uso.max) {
      x.p.v.enfocado = true;
      this.t(`¡${this.Nombre(x.p)} se está concentrando!`);
    }
    this.cola = [...acciones.map((x) => ({ tipo: 'mov', ...x })), { tipo: 'fin' }];
    this.procesarCola();
  }

  procesarCola() {
    while (this.cola.length) {
      const x = this.cola.shift();
      if (x.tipo === 'fin') { this.finDeTurno(); break; }
      if (x.p.ps <= 0 || this.activo(x.l) !== x.p) continue;
      if (x.garra) this.t(`¡${mayus(this.nObj(x.p))} ${this.de(x.p)} le permitió moverse primero!`);
      x.p.v.movio = this.turno;
      this.enAccion = true;
      try { this.ejecutar(x.p, x.uso, x.a); } finally { this.enAccion = false; }
      this.procesarDebilitados();
      if (this.fase === 'fin') return;
      if (this.revisarFin()) return;
      if (this.fase !== 'pivote') continue;
      const l = this.lados[this.pivoteLado], sigue = this.activo(l.i).ps > 0; // (la Vidasfera o un Casco Dentado lo pudo tumbar)
      if (sigue && !l.ia) return; // espera a que el jugador elija quién entra
      if (sigue) { this.decidirIA(l.i); this.cambiar(l.i, l.eleccion.i); }
      this.fase = 'elegir';
      this.espera = [];
    }
    if (this.fase === 'fin' || this.revisarFin()) return;
    this.pedirReemplazos();
  }

  pedirReemplazos() {
    const faltan = this.lados.filter((l) => this.activo(l.i).ps <= 0);
    if (!faltan.length) return this.nuevoTurno();
    this.fase = 'reemplazo';
    this.espera = [];
    for (const l of faltan) {
      if (l.ia) this.decidirIA(l.i);
      else { l.eleccion = null; this.espera.push(l.i); }
    }
    if (!this.espera.length) this.hacerReemplazos();
  }

  hacerReemplazos() {
    const entran = [];
    for (const l of this.lados) {
      if (this.activo(l.i).ps > 0 || !l.eleccion) continue;
      this.entrar(l.i, l.eleccion.i);
      entran.push(this.activo(l.i));
    }
    this.alEntrar(entran);
    if (this.revisarFin()) return;
    this.pedirReemplazos(); // (al que cae por las púas nada más entrar también hay que reemplazarlo)
  }

  // Ida y Vuelta, Voltiocambio...: el atacante vuelve y entra otro (el jugador elige). El cambio espera a que acabe el
  // golpe (procesarCola): todavía le faltan efectos, y quien ya salió no tiene dónde apuntarlos
  pivotar(p) {
    const lado = this.lado(p);
    if (!lado.equipo.some((x, i) => x.ps > 0 && i !== lado.activo)) return;
    this.fase = 'pivote';
    this.espera = lado.ia ? [] : [lado.i];
    this.pivoteLado = lado.i;
    lado.eleccion = null;
  }

  terminarPivote() {
    const li = this.pivoteLado;
    if (this.lados[li]?.eleccion?.tipo === 'cambio') this.cambiar(li, this.lados[li].eleccion.i);
    this.fase = 'elegir';
    this.espera = [];
    this.procesarCola();
  }

  revisarFin() {
    const vivos = this.lados.map((l) => l.equipo.some((p) => p.ps > 0));
    if (vivos[0] && vivos[1]) return false;
    if (!vivos[0] && !vivos[1]) this.terminar(-1, 'empate');
    else this.terminar(vivos[0] ? 0 : 1, 'debilitados');
    return true;
  }

  terminar(ganador, motivo) {
    this.procesarDebilitados();
    this.fase = 'fin';
    this.espera = [];
    this.ganador = ganador;
    this.resultado = motivo;
    if (motivo === 'debilitados' || motivo === 'rendicion') {
      const g = this.lados[ganador], p = this.lados[1 - ganador];
      if (p.jefe) {
        this.t(`¡${mayus(this.nombre(this.activo(p.i)))} ya no puede más!`);
        if (motivo === 'debilitados') repartirExp(this, g.i);
      } else if (p.salvaje) {
        this.t(`¡Derrotaste al ${this.datos.nombreEspecie(this.activo(p.i).especie)} salvaje!`);
        if (motivo === 'debilitados') repartirExp(this, g.i);
      } else if (g.salvaje) { if (motivo === 'debilitados') this.t(`¡A ${p.nombre} no le quedan Pokémon!`); }
      else this.t(`¡${g.nombre} ganó el combate!`);
    } else if (motivo === 'empate') this.t('¡El combate terminó en empate!');
    // al terminar se deshacen el Dinamax y las formas de combate
    for (const l of this.lados) for (const p of l.equipo) if (p.dmax) this.finDinamax(p, true);
    this.ev.push({ e: 'fin', g: ganador, motivo });
  }

  // El equipo de un lado tal como queda tras la pelea (para guardarlo): niveles, EVs, experiencia, movimientos
  // aprendidos y evoluciones. Las megas, formas de combate y objetos gastados vuelven a como estaban.
  equipoFinal(li) { return this.lados[li].equipo.map((p) => setDe(this, p)); }

  // Especies que un lado vio del otro (las que salieron a pelear)
  vistas(li) { return this.lados[1 - li].equipo.filter((p) => p.visto).map((p) => p.original); }

  // ------------------------------------------------------------ entrar y salir

  cambiar(li, i) {
    const lado = this.lados[li], sale = this.activo(li);
    if (sale && sale.ps > 0) {
      const n = this.llama(sale);
      this.t(lado.salvaje ? '' : this.tipo === 'jugadores' || lado.entrenador ? `¡${lado.nombre} retiró a ${n}!` : `¡${n}, vuelve!`);
      this.salir(sale);
      this.ev.push({ e: 'sale', ...this.posicion(sale) });
    }
    this.entrar(li, i);
    this.alEntrar([this.activo(li)]);
  }

  salir(p) {
    const h = this.hab(p);
    if (h === 'Regenerator' && p.ps > 0 && p.ps < p.stats.ps) p.ps = Math.min(p.stats.ps, p.ps + Math.floor(p.stats.ps / 3));
    if (h === 'Natural Cure' && p.estado) p.estado = null;
    if (p.dmax) this.finDinamax(p, true);
    if (p.estado === 'tox') p.toxico = 1;
    p.habilidad = p.habilidadOriginal;
    p.v = null;
  }

  entrar(li, i) {
    const lado = this.lados[li];
    lado.activo = i;
    const p = lado.equipo[i];
    lado.participantes.add(i);
    p.visto = true;
    p.v = volatiles();
    p.v.entro = this.turno;
    if (p.estado === 'tox') p.toxico = 1;
    const n = this.llama(p);
    if (!lado.salvaje) this.t(this.tipo === 'jugadores' || lado.entrenador ? `¡${lado.nombre} sacó a ${n}!` : `¡Adelante, ${n}!`);
    this.ev.push({ e: 'entra', ...this.posicion(p), p: this.publico(p) });
    if (lado.cond.deseoCuracion) {
      lado.cond.deseoCuracion = false;
      p.ps = p.stats.ps;
      p.estado = null;
      this.t(`¡${this.Nombre(p)} recibió los buenos deseos y se curó por completo!`);
      this.evPs(p);
      this.ev.push({ e: 'est', ...this.posicion(p), est: null });
    }
  }

  // Efectos al entrar: trampas, habilidades y regresión primigenia
  alEntrar(lista) {
    for (const p of lista) {
      if (!p || p.ps <= 0) continue;
      this.trampas(p);
      if (p.ps <= 0) { this.debilitar(p); continue; }
      this.primigenia(p);
    }
    for (const p of lista) if (p && p.ps > 0) this.habilidadAlEntrar(p);
    for (const p of lista) if (p && p.ps > 0) this.revisarBayas(p);
  }

  trampas(p) {
    const c = this.lado(p).cond;
    if (this.obj(p) === 'Heavy-Duty Boots') return;
    if (c.rocas) {
      const ef = eficacia(T.ROCA, this.tiposDe(p)[0]) * (this.tiposDe(p)[1] !== undefined ? eficacia(T.ROCA, this.tiposDe(p)[1]) : 1);
      this.danoIndirecto(p, Math.floor((p.stats.ps * ef) / 8), `¡Las piedras puntiagudas dañaron ${this.a(p)}!`);
    }
    if (!this.enSuelo(p)) return;
    if (c.puas) this.danoIndirecto(p, Math.floor(p.stats.ps / [0, 8, 6, 4][c.puas]), `¡Las púas dañaron ${this.a(p)}!`);
    if (c.puasToxicas) {
      if (this.tieneTipo(p, T.VENENO)) { c.puasToxicas = 0; this.t('¡Las púas tóxicas desaparecieron!'); }
      else this.ponerEstado(p, c.puasToxicas > 1 ? 'tox' : 'ven', null);
    }
    if (c.red) { this.t(`¡${this.Nombre(p)} quedó atrapado en una red viscosa!`); this.etapas(p, { ve: -1 }, null); }
  }

  habilidadAlEntrar(p) {
    const r = this.rival(p), h = this.hab(p);
    switch (h) {
      case 'Intimidate':
        if (r && r.ps > 0) {
          this.t(`¡Intimidación ${this.de(p)}!`);
          const hr = this.hab(r);
          if (['Inner Focus', 'Own Tempo', 'Oblivious', 'Scrappy', 'Clear Body', 'White Smoke', 'Full Metal Body', 'Hyper Cutter'].includes(hr)) {
            this.t(`¡${this.Nombre(r)} no se dejó intimidar!`);
          } else this.etapas(r, { at: -1 }, p);
          if (hr === 'Rattled') this.etapas(r, { ve: 1 }, r);
        }
        break;
      case 'Drizzle': this.ponerClima('lluvia', p, undefined, true); break;
      case 'Drought': case 'Orichalcum Pulse': this.ponerClima('sol', p, undefined, true); break;
      case 'Sand Stream': this.ponerClima('arena', p, undefined, true); break;
      case 'Snow Warning': this.ponerClima('nieve', p, undefined, true); break;
      case 'Electric Surge': case 'Hadron Engine': this.ponerTerreno('electrico', p); break;
      case 'Grassy Surge': this.ponerTerreno('hierba', p); break;
      case 'Misty Surge': this.ponerTerreno('niebla', p); break;
      case 'Psychic Surge': this.ponerTerreno('psiquico', p); break;
      case 'Download':
        if (r) this.etapas(p, r.stats.df * etapaMult(r.v.etapas.df) < r.stats.de * etapaMult(r.v.etapas.de) ? { at: 1 } : { ae: 1 }, p);
        break;
      case 'Intrepid Sword': this.etapas(p, { at: 1 }, p); break;
      case 'Dauntless Shield': this.etapas(p, { df: 1 }, p); break;
      case 'Pressure': this.t(`¡${this.Nombre(p)} ejerce presión!`); break;
      case 'Mold Breaker': this.t(`¡${this.Nombre(p)} rompe los moldes!`); break;
      case 'Trace':
        if (r && !['Trace', 'Multitype', 'Stance Change', 'Imposter'].includes(this.hab(r))) {
          p.habilidad = r.habilidad;
          this.t(`¡${this.Nombre(p)} copió ${this.datos.nombreHab(r.habilidad)} ${this.de(r)}!`);
          this.habilidadAlEntrar(p);
        }
        break;
      case 'Screen Cleaner':
        for (const l of this.lados) { l.cond.reflejo = 0; l.cond.pantallaLuz = 0; l.cond.veloAurora = 0; }
        break;
      case 'Supersweet Syrup': if (r) this.etapas(r, { ev: -1 }, p); break;
      case 'Air Lock': case 'Cloud Nine': this.t('Los efectos del tiempo desaparecieron.'); break;
      default:
    }
    if (this.obj(p) === 'Booster Energy' && ['Protosynthesis', 'Quark Drive'].includes(h)) {
      this.t(`¡${this.Nombre(p)} usó su ${this.nObj(p)}!`);
      p.v.potenciado = true;
      this.quitarObjeto(p);
    }
  }

  // ------------------------------------------------------------ mecánicas especiales

  forma(p, metodo) { return (this.esp(p).fc || []).find((f) => f[0] === metodo) || null; }

  puedeMega(p) {
    const lado = this.lado(p);
    if (!this.permite(lado, 'mega') || lado.usados.mega || p.mega || p.dmax) return null;
    const e = this.esp(p);
    for (const f of e.fc || []) {
      if (f[0] === 11 && p.objeto === f[2]) return { especie: f[1], texto: 'Megaevolución', piedra: true };
      if (f[0] === 12 && p.movs.some((m) => m.id === f[2]) && !this.datos.esCristalZ(p.objeto)) return { especie: f[1], texto: 'Megaevolución' };
      if (f[0] === 16 && p.objeto === f[2]) return { especie: f[1], texto: 'Ultraexplosión' };
    }
    return null;
  }

  megaevolucionar(p) {
    const m = this.puedeMega(p);
    if (!m) return;
    this.lado(p).usados.mega = true;
    const antes = this.llama(p), era = this.datos.nombreEspecie(p.especie);
    if (m.texto === 'Ultraexplosión') this.t(`¡${this.Nombre(p)} emite una luz cegadora!`);
    else if (m.piedra) this.t(`¡La ${this.nObj(p)} ${this.de(p)} reacciona al Megaaro!`);
    else this.t(`¡${this.Nombre(p)} siente la energía del Megaaro!`);
    aplicarEspecie(this.datos, p, m.especie);
    p.mega = true;
    const e = this.esp(p);
    if (e.h[0]) p.habilidad = p.habilidadOriginal = e.h[0];
    this.ev.push({ e: 'forma', ...this.posicion(p), p: this.publico(p), tipo: m.texto === 'Ultraexplosión' ? 'ultra' : 'mega' });
    this.t(m.texto === 'Ultraexplosión' ? `¡${mayus(antes)} se transformó en ${this.datos.nombreEspecie(p.especie)}!`
      : `¡${mayus(antes)} ha megaevolucionado en Mega-${era}!`);
    this.habilidadAlEntrar(p);
  }

  primigenia(p) {
    const f = this.forma(p, 13);
    if (!f || p.objeto !== f[2] || p.mega) return;
    aplicarEspecie(this.datos, p, f[1]);
    p.mega = true;
    const e = this.esp(p);
    if (e.h[0]) p.habilidad = p.habilidadOriginal = e.h[0];
    this.ev.push({ e: 'forma', ...this.posicion(p), p: this.publico(p), tipo: 'primal' });
    this.t(`¡Regresión primigenia ${this.de(p)}! ¡Recuperó su forma original!`);
    const h = this.hab(p);
    if (h === 'Primordial Sea') this.ponerClima('lluvia', p, 0);
    if (h === 'Desolate Land') this.ponerClima('sol', p, 0);
  }

  formaGigamax(p) {
    const f = this.forma(p, 17);
    return f ? f[1] : 0;
  }

  puedeDinamax(p) {
    const lado = this.lado(p);
    if (!this.permite(lado, 'dinamax') || lado.usados.dinamax || p.dmax || p.mega || p.tera) return false;
    const n = this.esp(p).n;
    if (['Zacian', 'Zamazenta', 'Eternatus'].includes(n)) return false;
    return true;
  }

  dinamaximizar(p) {
    if (!this.puedeDinamax(p)) return;
    this.lado(p).usados.dinamax = true;
    const g = this.formaGigamax(p);
    p.antesDmax = p.especie;
    if (g) { p.gmax = true; p.especie = g; }
    p.dmax = 3;
    p.ps = p.ps * 2;
    p.stats = { ...p.stats, ps: p.stats.ps * 2 };
    p.v.eleccion = null;
    this.ev.push({ e: 'forma', ...this.posicion(p), p: this.publico(p), tipo: g ? 'gigamax' : 'dinamax' });
    this.t(`¡${this.Nombre(p)} ${g ? 'se gigamaximizó' : 'se dinamaximizó'}!`);
  }

  // El GRILLETE de un jefe de la historia: +1 en todo y dinamaximizado sus tres primeros turnos
  grillete(p) {
    this.t(`¡El GRILLETE DE RESONANCIA vibra! ${this.Nombre(p)} brilla con una fuerza que no es suya...`);
    this.etapas(p, { at: 1, df: 1, ae: 1, de: 1, ve: 1 }, p);
    if (p.dmax || ['Zacian', 'Zamazenta', 'Eternatus'].includes(this.esp(p).n)) return;
    this.lado(p).usados.dinamax = true;
    p.antesDmax = p.especie;
    p.dmax = 3;
    p.ps *= 2;
    p.stats = { ...p.stats, ps: p.stats.ps * 2 };
    this.ev.push({ e: 'forma', ...this.posicion(p), p: this.publico(p), tipo: 'dinamax' });
    this.t(`¡${this.Nombre(p)} se dinamaximizó!`);
  }

  finDinamax(p, silencioso = false) {
    if (!p.dmax) return;
    p.dmax = 0;
    p.stats = { ...p.stats, ps: p.stats.ps / 2 };
    p.ps = Math.ceil(p.ps / 2);
    if (p.gmax) { p.especie = p.antesDmax; p.gmax = false; }
    if (!silencioso) {
      this.ev.push({ e: 'forma', ...this.posicion(p), p: this.publico(p), tipo: 'fin_dinamax' });
      this.t(`¡${this.Nombre(p)} recuperó su tamaño normal!`);
    }
  }

  puedeTera(p) {
    const lado = this.lado(p);
    return this.permite(lado, 'tera') && !lado.usados.tera && !p.tera && !p.dmax;
  }

  teracristalizar(p) {
    const lado = this.lado(p);
    if (lado.usados.tera || p.tera) return;
    lado.usados.tera = true;
    p.tera = true;
    const f = this.forma(p, 20);
    if (f) aplicarEspecie(this.datos, p, f[1]);
    this.ev.push({ e: 'forma', ...this.posicion(p), p: this.publico(p), tipo: 'tera' });
    this.t(`¡${this.Nombre(p)} se teracristalizó! ¡Ahora es de tipo ${TIPOS[p.teraTipo]}!`);
  }

  // Movimiento Z disponible para el movimiento i (nombre) o null
  nombreZDe(p, i) {
    const z = this.infoZ(p, i);
    return z ? z.nombre : null;
  }

  infoZ(p, i) {
    const lado = this.lado(p);
    if (!this.datos.esCristalZ(p.objeto) || lado.usados.z || p.dmax || !p.movs[i]) return null;
    const d = this.datos.mov(p.movs[i].id);
    const cristal = this.datos.enObj(p.objeto);
    const ex = Z_EXCLUSIVOS[cristal];
    if (ex) {
      if (d.en !== ex.base || !ex.especies.includes(this.datos.especie(p.original)?.n) && !ex.especies.includes(this.esp(p).n)) return null;
      return { nombre: this.datos.nombreZ(ex.i), zi: ex.i, poder: ex.p, efecto: ex.efecto || null, tipo: d.t, cat: d.c };
    }
    const tipo = Z_TIPO[p.objeto - Z_PRIMERO];
    if (this.tipoMov(p, d) !== tipo && d.t !== tipo) return null;
    if (d.c === 2) return { nombre: `Z-${d.n}`, estado: true, tipo: d.t, cat: 2 };
    return { nombre: this.datos.nombreZ(tipo < 9 ? tipo : tipo - 1), zi: tipo < 9 ? tipo : tipo - 1, poder: potenciaZ(d.p), tipo, cat: d.c };
  }

  // Nombre del Maximovimiento que tendría el movimiento i
  nombreMaxDe(p, i) {
    const d = this.datos.mov(p.movs[i]?.id);
    if (!d) return null;
    if (d.c === 2) return this.datos.nombreMax(0);
    const tipo = this.tipoMov(p, d);
    const g = this.gigamaxDe(p, tipo);
    return this.datos.nombreMax(g ?? MAX_POR_TIPO[tipo] ?? 1);
  }

  gigamaxDe(p, tipo) {
    const base = this.datos.especie(p.gmax ? p.antesDmax : p.especie);
    if (!base || (!p.gmax && !this.formaGigamax(p))) return null;
    let g = GIGAMAX[base.n];
    if (base.n === 'Urshifu' && base.t.includes(T.AGUA)) g = [T.AGUA, 51];
    return g && g[0] === tipo ? g[1] : null;
  }

  // ------------------------------------------------------------ movimientos

  movForzado(p) {
    if (!p?.v) return null;
    if (p.v.recarga || p.v.cargando || p.v.bloqueado) {
      const id = p.v.recarga ? p.v.ultimoMov : p.v.cargando || p.v.bloqueado.id;
      const i = p.movs.findIndex((m) => m.id === id);
      return { i: i >= 0 ? i : 0 };
    }
    if (p.v.otraVez && !p.dmax) {
      const i = p.movs.findIndex((m) => m.id === p.v.otraVez.id);
      if (i >= 0 && p.movs[i].pp > 0) return { i };
    }
    return null;
  }

  // null si se puede usar; si no, el motivo
  movUsable(p, i) {
    const m = p.movs[i];
    if (!m) return 'Movimiento inválido.';
    if (m.pp <= 0) return '¡No quedan PP para ese movimiento!';
    const d = this.datos.mov(m.id);
    if (p.dmax) return null;
    if (p.v.anulado && p.v.anulado.id === m.id) return 'Ese movimiento está anulado.';
    if (p.v.mofa && d.c === 2) return `¡${this.Nombre(p)} no puede usar movimientos de estado por la Mofa!`;
    if (p.v.eleccion && p.v.eleccion !== m.id && ['Choice Band', 'Choice Specs', 'Choice Scarf'].includes(this.obj(p))) {
      return 'El objeto elegido solo deja usar un movimiento.';
    }
    if (d.c === 2 && this.obj(p) === 'Assault Vest') return 'El Chaleco Asalto no deja usar movimientos de estado.';
    return null;
  }

  puedeCambiar(p) { return !this.noCambia(p); }

  // Por qué no puede volver a su Ball (null: sí puede). Sombra Trampa retiene al de enfrente, menos a otro que la tenga
  noCambia(p) {
    if (!p || p.ps <= 0 || this.tieneTipo(p, T.FANTASMA) || this.obj(p) === 'Shed Shell') return null;
    if (p.v.atrapado > 0 || p.v.raiz || p.v.sinSalida) return `¡${this.Nombre(p)} no puede escapar!`;
    const r = this.hab(p) !== 'Shadow Tag' && this.enfrente(p).find((x) => x?.ps > 0 && this.hab(x) === 'Shadow Tag');
    return r ? `¡${this.datos.nombreHab(r.habilidad)} ${this.de(r)} impide el cambio!` : null;
  }

  tipoMov(p, d) {
    let tipo = d.t;
    const h = this.hab(p);
    if (d.en === 'Struggle') return T.MISTERIO; // le pega a todos, también a los Fantasma
    if (d.en === 'Tera Blast' && p.tera) tipo = p.teraTipo;
    if (d.en === 'Weather Ball') tipo = { lluvia: T.AGUA, sol: T.FUEGO, arena: T.ROCA, granizo: T.HIELO, nieve: T.HIELO }[this.climaActivo()] ?? T.NORMAL;
    if (d.en === 'Terrain Pulse' && this.enSuelo(p)) tipo = { electrico: T.ELECTRICO, hierba: T.PLANTA, niebla: T.HADA, psiquico: T.PSIQUICO }[this.campo.terreno] ?? T.NORMAL;
    if (d.en === 'Revelation Dance') tipo = this.tiposDe(p)[0];
    if (d.en === 'Hidden Power') tipo = T.SINIESTRO;
    if (d.en === 'Judgment' && OBJETO_TIPO[this.obj(p)] !== undefined) tipo = OBJETO_TIPO[this.obj(p)];
    if (tipo === T.NORMAL && d.c !== 2) {
      const cambio = { Aerilate: T.VOLADOR, Pixilate: T.HADA, Refrigerate: T.HIELO, Galvanize: T.ELECTRICO, Dragonize: T.DRAGON }[h];
      if (cambio !== undefined) tipo = cambio;
    }
    if (h === 'Normalize' && d.c !== 2) tipo = T.NORMAL;
    if (h === 'Liquid Voice' && d.f & BANDERA.SONIDO) tipo = T.AGUA;
    return tipo;
  }

  // Arma el "uso" de un movimiento: nombre, tipo, potencia, categoría (con Z y Max ya aplicados)
  prepararUso(p, a) {
    let id = a.i === -1 ? this.datos.idMov('Struggle') : p.movs[a.i]?.id;
    if (!id || id < 0) id = 1;
    const d = this.datos.mov(id);
    const uso = {
      id, i: a.i, base: d, nombre: d.n, tipo: this.tipoMov(p, d), cat: d.c, poder: d.p, prec: d.a, prioridad: d.pr,
      banderas: d.f, ef: d.ef, sec: d.s, ar: d.ar, golpes: d.g || 1, objetivo: d.o, z: false, max: false,
    };
    if (a.z) {
      const z = this.infoZ(p, a.i);
      if (z) {
        uso.z = true;
        if (z.estado) { uso.zEfecto = d.z; uso.nombre = z.nombre; }
        else {
          uso.anim = ANIM_Z + z.zi;
          Object.assign(uso, { nombre: z.nombre, poder: z.poder, prec: 0, ef: 0, sec: 0, golpes: 1, zEspecial: z.efecto, banderas: d.f & ~BANDERA.CONTACTO });
          if (z.tipo !== undefined) uso.tipo = z.tipo;
          if (z.efecto === 'evoboost') { uso.cat = 2; uso.poder = 0; }
          if (z.efecto === 'tres_cuartos') uso.fijo = 'tres_cuartos';
        }
      }
    }
    return uso;
  }

  // Convierte el uso en Maximovimiento (se decide al momento de moverse: puede haberse dinamaximizado este turno)
  usoMax(p, uso) {
    if (!p.dmax || uso.z || uso.base.en === 'Struggle') return uso;
    if (uso.cat === 2) return { ...uso, nombre: this.datos.nombreMax(0), anim: ANIM_MAX, max: true, maxGuardia: true, prec: 0, prioridad: 4, ef: -1, poder: 0, objetivo: OBJETIVO.USUARIO };
    const g = this.gigamaxDe(p, uso.tipo);
    const fijo = g !== null && [33, 34, 35].includes(g);
    return {
      ...uso, max: true, gmax: g, nombre: this.datos.nombreMax(g ?? MAX_POR_TIPO[uso.tipo] ?? 1), anim: ANIM_MAX + (g ?? MAX_POR_TIPO[uso.tipo] ?? 1), prec: 0, sec: 0, golpes: 1,
      poder: fijo ? 160 : potenciaMax(uso.base.p, uso.tipo), ef: -2, banderas: uso.banderas & ~BANDERA.CONTACTO, prioridad: 0, objetivo: OBJETIVO.ELEGIDO,
    };
  }

  prioridad(p, uso) {
    let pr = uso.max && !uso.maxGuardia ? 0 : uso.prioridad;
    const h = this.hab(p);
    if (h === 'Prankster' && uso.cat === 2) pr += 1;
    if (h === 'Gale Wings' && uso.tipo === T.VOLADOR && p.ps === p.stats.ps) pr += 1;
    if (h === 'Triage' && CURATIVOS.has(uso.base.en)) pr += 3;
    if (uso.base.en === 'Grassy Glide' && this.campo.terreno === 'hierba' && this.enSuelo(p)) pr += 1;
    return pr;
  }

  // Estadística efectiva (con etapas, objetos, habilidades y clima)
  stat(p, s, { ignorarEtapas = false, critico = false } = {}) {
    let v = p.stats[s];
    let etapa = ignorarEtapas ? 0 : p.v?.etapas[s] || 0;
    if (critico && ((s === 'at' || s === 'ae') && etapa < 0)) etapa = 0;
    if (critico && ((s === 'df' || s === 'de') && etapa > 0)) etapa = 0;
    v = Math.floor(v * etapaMult(etapa));
    const h = this.hab(p), o = this.obj(p), clima = this.climaActivo();
    const n = this.esp(p)?.n;
    if (s === 'at') {
      if (h === 'Huge Power' || h === 'Pure Power') v *= 2;
      if (h === 'Hustle' || (h === 'Guts' && p.estado) || h === 'Gorilla Tactics') v *= 1.5;
      if (o === 'Choice Band') v *= 1.5;
      if ((n === 'Pikachu' && o === 'Light Ball') || (['Cubone', 'Marowak'].includes(n) && o === 'Thick Club')) v *= 2;
      if (h === 'Orichalcum Pulse' && clima === 'sol') v *= 4 / 3;
    }
    if (s === 'ae') {
      if (o === 'Choice Specs') v *= 1.5;
      if (n === 'Pikachu' && o === 'Light Ball') v *= 2;
      if (h === 'Solar Power' && clima === 'sol') v *= 1.5;
      if (h === 'Hadron Engine' && this.campo.terreno === 'electrico') v *= 4 / 3;
    }
    if (s === 'df') {
      if (h === 'Marvel Scale' && p.estado) v *= 1.5;
      if (h === 'Fur Coat') v *= 2;
      if (clima === 'nieve' && this.tieneTipo(p, T.HIELO)) v *= 1.5;
      if (o === 'Eviolite' && this.esp(p)?.evo) v *= 1.5;
    }
    if (s === 'de') {
      if (o === 'Assault Vest') v *= 1.5;
      if (clima === 'arena' && this.tieneTipo(p, T.ROCA)) v *= 1.5;
      if (o === 'Eviolite' && this.esp(p)?.evo) v *= 1.5;
    }
    if (s === 've') {
      if (o === 'Choice Scarf') v *= 1.5;
      if ((h === 'Swift Swim' && clima === 'lluvia') || (h === 'Chlorophyll' && clima === 'sol') || (h === 'Sand Rush' && clima === 'arena')
        || (h === 'Slush Rush' && (clima === 'granizo' || clima === 'nieve')) || (h === 'Surge Surfer' && this.campo.terreno === 'electrico')) v *= 2;
      if (h === 'Unburden' && p.v?.perdioObjeto) v *= 2;
      if (h === 'Quick Feet' && p.estado) v *= 1.5;
      else if (p.estado === 'par') v *= 0.5;
      if (this.lado(p).cond.vientoAfin) v *= 2;
    }
    // Paleosíntesis / Carga Cuark: sube la mejor característica
    if ((h === 'Protosynthesis' && (clima === 'sol' || p.v?.potenciado)) || (h === 'Quark Drive' && (this.campo.terreno === 'electrico' || p.v?.potenciado))) {
      const mejor = ['at', 'df', 'ae', 'de', 've'].reduce((a, b) => (p.stats[b] > p.stats[a] ? b : a));
      if (mejor === s) v *= s === 've' ? 1.5 : 1.3;
    }
    return Math.max(1, Math.floor(v));
  }

  velocidad(p) { return p ? this.stat(p, 've') : 0; }

  // ------------------------------------------------------------ ejecutar un movimiento

  ejecutar(p, usoBase, a) {
    const v = p.v;
    // ¿puede moverse?
    if (v.recarga) {
      v.recarga = false;
      this.t(`¡${this.Nombre(p)} necesita recuperarse!`);
      return;
    }
    let uso = usoBase.max ? usoBase : this.usoMax(p, usoBase);
    if (!this.puedeMoverse(p, uso)) { v.cargando = null; v.semi = null; v.bloqueado = null; v.fallo = true; return; }
    const d = uso.base;
    const enCarga = v.cargando === uso.id;
    const bloqueado = v.bloqueado?.id === uso.id;
    // PP (Presión gasta 2)
    if (uso.i >= 0 && !enCarga && !bloqueado) {
      const m = p.movs[uso.i];
      const r = this.rival(p);
      m.pp = Math.max(0, m.pp - (r && this.hab(r) === 'Pressure' ? 2 : 1));
    }
    if (uso.z) {
      this.lado(p).usados.z = true;
      this.t(`¡${this.Nombre(p)} libera todo su poder Z!`);
      this.ev.push({ e: 'z', ...this.posicion(p) });
      if (uso.zEfecto) this.efectoZ(p, uso.zEfecto);
    }
    // movimientos de dos turnos: primer turno
    if (DOS_TURNOS[d.en] && !enCarga && !uso.max && !uso.z) {
      const info = DOS_TURNOS[d.en];
      const instantaneo = (info.sol && this.climaActivo() === 'sol') || (info.lluvia && this.climaActivo() === 'lluvia');
      this.t(`¡${this.Nombre(p)} usó ${uso.nombre}!`);
      if (!instantaneo) {
        this.t(info.texto.replace('{}', this.Nombre(p)));
        if (info.sube) this.etapas(p, info.sube, p);
        if (this.obj(p) === 'Power Herb') {
          this.t(`¡${this.Nombre(p)} usó su ${this.nObj(p)} y está listo!`);
          this.quitarObjeto(p);
        } else {
          v.cargando = uso.id;
          v.semi = info.semi || null;
          v.ultimoMov = uso.id;
          return;
        }
      }
    } else if (!enCarga) {
      this.t(`¡${this.Nombre(p)} usó ${uso.nombre}!`);
    }
    v.cargando = null;
    v.semi = null;
    if (!uso.z && !uso.max) { v.ultimoMovAnterior = v.ultimoMov; v.ultimoMov = uso.id; }
    if (['Choice Band', 'Choice Specs', 'Choice Scarf'].includes(this.obj(p)) && !p.dmax) v.eleccion = uso.id;
    if (this.hab(p) === 'Protean' || this.hab(p) === 'Libero') {
      if (!p.tera && (p.tipos.length !== 1 || p.tipos[0] !== uso.tipo)) {
        p.tipos = [uso.tipo];
        this.t(`¡${this.Nombre(p)} ahora es de tipo ${TIPOS[uso.tipo]}!`);
      }
    }
    const exito = this.resolverConAnimacion(p, uso);
    v.fallo = !exito;
    if (bloqueado) {
      v.bloqueado.turnos--;
      if (v.bloqueado.turnos <= 0) { v.bloqueado = null; this.confundir(p, p, '¡{} está muy cansado y se confundió!'); }
    }
    if (uso.max && exito && p.ps > 0) efectoMax(this, p, uso);
  }

  puedeMoverse(p, uso) {
    const v = p.v;
    if (p.estado === 'dor') {
      p.sueno--;
      if (p.sueno <= 0) { p.estado = null; this.t(`¡${this.Nombre(p)} se despertó!`); this.ev.push({ e: 'est', ...this.posicion(p), est: null }); }
      else if (!['Sleep Talk', 'Snore'].includes(uso.base.en)) { this.t(`${this.Nombre(p)} está dormido como un tronco.`); this.ev.push({ e: 'residual', ...this.posicion(p), k: 'dor' }); return false; }
    } else if (uso.base.en === 'Sleep Talk' || uso.base.en === 'Snore') {
      this.t(`¡${this.Nombre(p)} usó ${uso.nombre}!`);
      this.t('¡Pero falló!');
      return false;
    }
    if (p.estado === 'con') {
      if (this.azar.prob(20) || (uso.tipo === T.FUEGO && uso.cat !== 2)) {
        p.estado = null;
        this.t(`¡${this.Nombre(p)} se descongeló!`);
        this.ev.push({ e: 'est', ...this.posicion(p), est: null });
      } else { this.t(`¡${this.Nombre(p)} está congelado!`); this.ev.push({ e: 'residual', ...this.posicion(p), k: 'con' }); return false; }
    }
    if (this.hab(p) === 'Truant') {
      v.vago = !v.vago;
      if (!v.vago) { this.t(`${this.Nombre(p)} está haciendo el vago.`); return false; }
    }
    if (v.retroceso) { this.t(`¡${this.Nombre(p)} retrocedió!`); return false; }
    if (v.confusion > 0) {
      v.confusion--;
      if (!v.confusion) this.t(`¡${this.Nombre(p)} ya no está confuso!`);
      else {
        this.t(`¡${this.Nombre(p)} está confuso!`);
        this.ev.push({ e: 'residual', ...this.posicion(p), k: 'confuso' });
        if (this.azar.prob(33)) {
          const dano = this.formula(p, 40, p.stats.at * etapaMult(v.etapas.at), p.stats.df * etapaMult(v.etapas.df));
          this.t('¡Está tan confuso que se hirió a sí mismo!');
          this.quitarPs(p, dano);
          return false;
        }
      }
    }
    if (p.estado === 'par' && this.azar.prob(25)) { this.t(`¡${this.Nombre(p)} está paralizado! ¡No se puede mover!`); this.ev.push({ e: 'residual', ...this.posicion(p), k: 'par' }); return false; }
    if (v.enfocado && v.golpeado) { this.t(`¡${this.Nombre(p)} perdió la concentración y no se pudo mover!`); return false; }
    return true;
  }

  efectoZ(p, z) {
    const sube = {
      2: { at: 1, df: 1, ae: 1, de: 1, ve: 1 }, 8: { at: 1 }, 9: { df: 1 }, 10: { ve: 1 }, 11: { ae: 1 }, 12: { de: 1 }, 13: { pr: 1 }, 14: { ev: 1 },
      15: { at: 2 }, 16: { df: 2 }, 17: { ve: 2 }, 18: { ae: 2 }, 19: { de: 2 }, 20: { pr: 2 }, 21: { ev: 2 },
      22: { at: 3 }, 23: { df: 3 }, 24: { ve: 3 }, 25: { ae: 3 }, 26: { de: 3 },
    }[z];
    if (sube) this.etapas(p, sube, p);
    else if (z === 1) {
      let bajadas = false;
      for (const s in p.v.etapas) if (p.v.etapas[s] < 0) { p.v.etapas[s] = 0; bajadas = true; }
      if (bajadas) this.t(`¡Las características ${this.de(p)} volvieron a la normalidad!`);
    } else if (z === 3) { p.v.critico += 2; this.t(`¡${this.Nombre(p)} se está concentrando!`); }
    else if (z === 6) this.curar(p, p.stats.ps);
  }

  // Devuelve true si el movimiento "funcionó" (para Puño Furia y Pataleta)
  resolverConAnimacion(p, uso) {
    // Resolver una sola vez y anteponer la animación a sus efectos solo si acertó.
    const inicio = this.ev.length, origen = this.posicion(p);
    if (origen.puesto != null) {
      const rival = this.lados[1 - p.lado];
      origen.objetivo = rival.puestos.indexOf(rival.activo);
      if (uso.objetivo & OBJETIVO.USUARIO) origen.propio = true;
    }
    const exito = this.resolverMovimiento(p, uso);
    if (exito) this.ev.splice(inicio, 0, { e: 'usa', ...origen, m: uso.nombre, t: uso.tipo, c: uso.cat, a: uso.anim ?? uso.id });
    return exito;
  }

  resolverMovimiento(p, uso, r = this.rival(p)) {
    const d = uso.base;
    const autoObjetivo = uso.objetivo & OBJETIVO.USUARIO || [0x1, 0x40, 0x80, 0x100].includes(uso.objetivo);
    if (uso.maxGuardia) {
      p.v.protegido = 'maxibarrera';
      this.t(`¡${this.Nombre(p)} se está protegiendo!`);
      return true;
    }
    if (uso.cat === 2 && (autoObjetivo || uso.zEspecial === 'evoboost')) return efectoDeEstado(this, p, r || p, uso);
    if (!r || r.ps <= 0) { this.t('¡Pero no había objetivo!'); return false; }
    // protección (Vasta Guardia, Anticipo y Truco Defensa solo paran algunos movimientos)
    const tipoProt = r.v.protegido;
    const bloquea = tipoProt === 'rapida' ? this.prioridad(p, uso) > 0
      : tipoProt === 'amplia' ? Boolean(uso.objetivo & (OBJETIVO.AMBOS | OBJETIVO.TODOS))
        : tipoProt === 'artera' ? uso.cat === 2 : Boolean(tipoProt);
    if (bloquea && !autoObjetivo) {
      const rompe = ['Feint', 'Hyperspace Fury', 'Hyperspace Hole', 'Phantom Force', 'Shadow Force'].includes(d.en) || [50, 51].includes(uso.gmax);
      if (!rompe) {
        // (Turbotaladro y Puño Invisible atraviesan la protección con los de contacto: un cuarto del daño)
        const atraviesa = uso.z || uso.max || (uso.cat !== 2 && uso.banderas & BANDERA.CONTACTO && ['Piercing Drill', 'Unseen Fist'].includes(this.hab(p)));
        if (atraviesa && r.v.protegido !== 'maxibarrera') {
          uso = { ...uso, atraviesa: true };
          this.t(`¡${this.Nombre(r)} no pudo protegerse del todo!`);
        } else {
          this.t(`¡${this.Nombre(r)} se protegió!`);
          this.contactoProteccion(p, r, uso);
          if (d.ef === 44 || d.ef === 402) this.choque(p);
          return false;
        }
      } else if (rompe) { r.v.protegido = null; this.t(`¡${this.Nombre(r)} ya no está protegido!`); }
    }
    // semiinvulnerable (Vuelo, Excavar...)
    if (r.v.semi && !this.alcanzaSemi(uso, r.v.semi) && this.hab(p) !== 'No Guard' && this.hab(r) !== 'No Guard') {
      this.t(`¡${this.Nombre(r)} esquivó el ataque!`);
      return false;
    }
    if (!antesDeGolpear(this, p, r, uso)) return false;
    // precisión
    if (!this.acierta(p, r, uso)) {
      this.t(`¡${this.Nombre(p)} falló!`);
      if (d.ef === 44 || d.ef === 402) this.choque(p);
      if (this.obj(p) === 'Blunder Policy') { this.t(`¡${this.Nombre(p)} usó su ${this.nObj(p)}!`); this.quitarObjeto(p); this.etapas(p, { ve: 2 }, p); }
      return false;
    }
    if (uso.cat === 2) {
      if (this.inmuneEstado(p, r, uso)) return false;
      return efectoDeEstado(this, p, r, uso);
    }
    return this.golpear(p, r, uso);
  }

  alcanzaSemi(uso, semi) {
    const n = uso.base.en;
    if (semi === 'vuela') return ['Gust', 'Twister', 'Thunder', 'Hurricane', 'Sky Uppercut', 'Smack Down', 'Thousand Arrows'].includes(n);
    if (semi === 'excava') return Boolean(uso.banderas & BANDERA.EXCAVAR) || ['Earthquake', 'Magnitude', 'Fissure'].includes(n);
    if (semi === 'bucea') return Boolean(uso.banderas & BANDERA.BUCEO) || ['Surf', 'Whirlpool'].includes(n);
    return false;
  }

  acierta(p, r, uso) {
    if (!uso.prec || uso.z || uso.max) return true;
    if (p.v.apuntado) { p.v.apuntado = false; return true; }
    const hp = this.hab(p), hr = this.habDef(r, p), clima = this.climaActivo();
    if (hp === 'No Guard' || hr === 'No Guard') return true;
    if (uso.base.en === 'Toxic' && this.tieneTipo(p, T.VENENO)) return true;
    if (['Thunder', 'Hurricane', 'Bleakwind Storm', 'Wildbolt Storm', 'Sandsear Storm'].includes(uso.base.en) && clima === 'lluvia') return true;
    if (uso.base.en === 'Blizzard' && (clima === 'granizo' || clima === 'nieve')) return true;
    if (uso.ef === 38) { // OHKO
      if (r.nivel > p.nivel || r.dmax) return false;
      return this.azar.prob(uso.prec + p.nivel - r.nivel);
    }
    let prec = uso.prec;
    if (['Thunder', 'Hurricane'].includes(uso.base.en) && clima === 'sol') prec = 50;
    const etapa = Math.max(-6, Math.min(6, p.v.etapas.pr - (hp === 'Keen Eye' || hp === 'Unaware' ? 0 : r.v.etapas.ev)));
    prec *= etapaPrec(etapa);
    if (hp === 'Compound Eyes') prec *= 1.3;
    if (hp === 'Hustle' && uso.cat === 0) prec *= 0.8;
    if (this.obj(p) === 'Wide Lens') prec *= 1.1;
    if (this.obj(p) === 'Zoom Lens' && !p.v.primero) prec *= 1.2;
    if (this.obj(r) === 'Bright Powder') prec *= 0.9;
    if ((hr === 'Sand Veil' && clima === 'arena') || (hr === 'Snow Cloak' && (clima === 'granizo' || clima === 'nieve'))) prec *= 0.8;
    if (this.campo.gravedad) prec *= 5 / 3;
    return this.azar.siguiente() * 100 < prec;
  }

  // Inmunidades a movimientos de estado dirigidos al rival
  inmuneEstado(p, r, uso) {
    const hr = this.habDef(r, p);
    if (uso.banderas & BANDERA.POLVO && (this.tieneTipo(r, T.PLANTA) || hr === 'Overcoat' || this.obj(r) === 'Safety Goggles')) {
      this.t(`No afecta ${this.a(r)}...`);
      return true;
    }
    if (this.hab(p) === 'Prankster' && this.tieneTipo(r, T.SINIESTRO)) { this.t(`No afecta ${this.a(r)}...`); return true; }
    if (hr === 'Good as Gold' || hr === 'Magic Bounce') { this.t(`¡${this.Nombre(r)} no se ve afectado gracias a ${this.datos.nombreHab(r.habilidad)}!`); return true; }
    if (r.v.sustituto && ![28, 291].includes(uso.ef) && !(uso.banderas & BANDERA.SONIDO)) { this.t('¡Pero falló!'); return true; }
    if (uso.ef === 66 && uso.tipo === T.ELECTRICO && this.eficaciaContra(p, r, uso) === 0) { this.t(`No afecta ${this.a(r)}...`); return true; }
    return false;
  }

  contactoProteccion(p, r, uso) {
    if (!(uso.banderas & BANDERA.CONTACTO) || this.obj(p) === 'Protective Pads') return;
    const tipo = r.v.protegidoTipo;
    if (tipo === 'escudo_real') this.etapas(p, { at: -1 }, r);
    else if (tipo === 'barrera_espinosa') this.danoIndirecto(p, Math.floor(p.stats.ps / 8), `¡${this.Nombre(p)} se hirió con las púas!`);
    else if (tipo === 'bunker') this.ponerEstado(p, 'ven', r);
    else if (tipo === 'obstruccion') this.etapas(p, { df: -2 }, r);
    else if (tipo === 'telatrampa') this.etapas(p, { ve: -1 }, r);
    else if (tipo === 'llama') this.ponerEstado(p, 'que', r);
  }

  choque(p) {
    if (this.hab(p) === 'Magic Guard') return;
    this.t(`¡${this.Nombre(p)} se cayó y se hizo daño!`);
    this.quitarPs(p, Math.floor(p.stats.ps / 2));
  }

  // Eficacia total de un tipo de ataque contra el defensor (con inmunidades de habilidad aparte)
  eficaciaContra(p, r, uso) {
    let ef = 1;
    for (const t of this.tiposDe(r)) {
      let x = eficacia(uso.tipo, t);
      if (x === 0 && t === T.FANTASMA && (this.hab(p) === 'Scrappy' || this.hab(p) === 'Mind’s Eye') && (uso.tipo === T.NORMAL || uso.tipo === T.LUCHA)) x = 1;
      if (uso.base.en === 'Freeze-Dry' && t === T.AGUA) x = 2;
      if (uso.base.en === 'Flying Press') x *= eficacia(T.VOLADOR, t);
      ef *= x;
    }
    if (uso.tipo === T.TIERRA && !this.enSuelo(r) && uso.base.en !== 'Thousand Arrows') ef = 0;
    if (uso.tipo === T.TIERRA && r.v?.semi === 'vuela') ef = 0;
    if (r.v?.tarShot && uso.tipo === T.FUEGO) ef *= 2;
    return ef;
  }

  // Inmunidades por habilidad (Levitación ya está en enSuelo). Devuelve true si absorbe/bloquea.
  absorbe(p, r, uso) {
    const h = this.habDef(r, p);
    const t = uso.tipo;
    const curar = (texto) => {
      if (r.ps < r.stats.ps) this.curar(r, Math.floor(r.stats.ps / 4));
      else this.t(texto || `¡${this.Nombre(r)} no se ve afectado!`);
    };
    if (t === T.AGUA && (h === 'Water Absorb' || h === 'Dry Skin')) { curar(); return true; }
    if (t === T.AGUA && h === 'Storm Drain') { this.etapas(r, { ae: 1 }, r); return true; }
    if (t === T.ELECTRICO && h === 'Volt Absorb') { curar(); return true; }
    if (t === T.ELECTRICO && h === 'Lightning Rod') { this.etapas(r, { ae: 1 }, r); return true; }
    if (t === T.ELECTRICO && h === 'Motor Drive') { this.etapas(r, { ve: 1 }, r); return true; }
    if (t === T.PLANTA && h === 'Sap Sipper') { this.etapas(r, { at: 1 }, r); return true; }
    if (t === T.TIERRA && h === 'Earth Eater') { curar(); return true; }
    if (t === T.FUEGO && h === 'Well-Baked Body') { this.etapas(r, { df: 2 }, r); return true; }
    if (t === T.FUEGO && h === 'Flash Fire') {
      r.v.absorbeFuego = true;
      this.t(`¡${this.Nombre(r)} potenció sus ataques de tipo Fuego!`);
      return true;
    }
    if (h === 'Wonder Guard' && this.eficaciaContra(p, r, uso) <= 1) { this.t(`¡${this.Nombre(r)} no se ve afectado!`); return true; }
    if ((h === 'Bulletproof' && ['Shadow Ball', 'Sludge Bomb', 'Energy Ball', 'Focus Blast', 'Aura Sphere', 'Electro Ball', 'Gyro Ball', 'Weather Ball', 'Seed Bomb', 'Bullet Seed', 'Mud Bomb', 'Octazooka', 'Rock Wrecker', 'Pollen Puff', 'Pyro Ball', 'Zap Cannon', 'Mist Ball', 'Acid Spray', 'Egg Bomb', 'Barrage', 'Magnet Bomb', 'Beak Blast', 'Searing Shot', 'Ice Ball', 'Syrup Bomb'].includes(uso.base.en))
      || (h === 'Soundproof' && uso.banderas & BANDERA.SONIDO)) {
      this.t(`¡${this.Nombre(r)} no se ve afectado!`);
      return true;
    }
    if (['Dazzling', 'Queenly Majesty', 'Armor Tail'].includes(h) && this.prioridad(p, uso) > 0) { this.t(`¡${this.Nombre(r)} no se ve afectado!`); return true; }
    if (this.campo.terreno === 'psiquico' && this.enSuelo(r) && this.prioridad(p, uso) > 0) { this.t(`¡${this.Nombre(r)} está protegido por el campo psíquico!`); return true; }
    return false;
  }

  // Golpes de los movimientos de daño
  golpear(p, r, uso) {
    const ef0 = this.eficaciaContra(p, r, uso);
    if (ef0 === 0 && !uso.fijo) { this.t(`No afecta ${this.a(r)}...`); return false; }
    if (this.absorbe(p, r, uso)) return false;
    const fijo = poderVariable(this, p, r, uso); // también calcula daño fijo (Sismo, Tajo Umbrío...)
    if (fijo === false) return false;
    let golpes = uso.golpes;
    if (uso.ef === 29) {
      golpes = this.hab(p) === 'Skill Link' ? 5 : this.obj(p) === 'Loaded Dice' ? this.azar.rango(4, 5) : [2, 2, 2, 3, 3, 3, 4, 5][this.azar.entero(8)];
      if (uso.base.en === 'Water Shuriken' && this.esp(p).n === 'Greninja' && p.mega) golpes = 3;
    }
    if (uso.ef === 102) golpes = 3;
    if (uso.ef === 407) golpes = this.hab(p) === 'Skill Link' || this.obj(p) === 'Loaded Dice' ? 10 : 10;
    if (uso.base.en === 'Beat Up') golpes = this.lado(p).equipo.filter((x) => x.ps > 0 && !x.estado).length;
    // Amor Filial (Mega-Kangaskhan): la cría también pega, con un cuarto de la fuerza
    const filial = golpes === 1 && this.hab(p) === 'Parental Bond' && !uso.z && !uso.max && !uso.varios
      && ![7, 38].includes(uso.ef) && !SIN_FILIAL.has(uso.base.en) && !DOS_TURNOS[uso.base.en];
    if (filial) golpes = 2;
    let total = 0, n = 0, critico = false, efTexto = null;
    for (; n < golpes && r.ps > 0 && p.ps > 0; n++) {
      if (n > 0 && (uso.ef === 102 || uso.ef === 407) && !this.acierta(p, r, uso)) break;
      const res = this.danoDe(p, r, uso, fijo, n, filial && n ? 0.25 : 1), tenia = r.ps;
      critico ||= res.critico;
      efTexto = res.ef;
      total += this.aplicarDano(p, r, uso, res);
      if (res.critico) this.t('¡Un golpe crítico!');
      if (r.ps > 0) this.trasGolpeContacto(p, r, uso);
      else this.alCaerPorGolpe(p, r, uso, tenia);
    }
    if (golpes > 1) this.t(`¡Golpeó ${n} ${n === 1 ? 'vez' : 'veces'}!`);
    if (efTexto === 'muy') this.t('¡Es muy eficaz!');
    else if (efTexto === 'poco') this.t('No es muy eficaz...');
    efectoTrasGolpe(this, p, r, uso, total);
    this.despuesDeGolpe(p, r, uso, total, critico);
    return true;
  }

  // parte: qué fracción del daño hace (el segundo golpe de Amor Filial)
  danoDe(p, r, uso, fijo, golpe, parte = 1) {
    const ef = this.eficaciaContra(p, r, uso);
    if (typeof fijo === 'number') return { dano: fijo, critico: false, ef: null, efMult: 1 };
    let poder = typeof fijo === 'object' && fijo?.poder ? fijo.poder : uso.poder;
    if (uso.ef === 102) poder = uso.poder * (golpe + 1);
    poder = this.modPoder(p, r, uso, poder);
    // crítico
    let critico = false;
    const hr = this.habDef(r, p);
    if (!['Battle Armor', 'Shell Armor'].includes(hr) && !r.v.suerte) {
      let etapa = p.v.critico + (uso.banderas & BANDERA.CRITICO_ALTO ? 1 : 0) + (this.hab(p) === 'Super Luck' ? 1 : 0)
        + (['Scope Lens', 'Razor Claw'].includes(this.obj(p)) ? 1 : 0);
      if (this.esp(p).n === 'Farfetch’d' && this.obj(p) === 'Leek') etapa += 2;
      critico = uso.ef === 101 || p.v.focoLaser || (this.hab(p) === 'Merciless' && ['ven', 'tox'].includes(r.estado))
        || this.azar.siguiente() < [1 / 24, 1 / 8, 1 / 2, 1, 1][Math.min(4, etapa)];
    }
    // ataque y defensa
    let fisico = uso.cat === 0;
    if (['Photon Geyser', 'Shell Side Arm', 'Tera Blast'].includes(uso.base.en) && (uso.base.en !== 'Tera Blast' || p.tera)) {
      fisico = this.stat(p, 'at') > this.stat(p, 'ae');
    }
    const usaDefensaFisica = fisico || ['Psyshock', 'Psystrike', 'Secret Sword'].includes(uso.base.en);
    const atacante = uso.base.en === 'Foul Play' ? r : p;
    let sAt = uso.base.en === 'Body Press' ? 'df' : fisico ? 'at' : 'ae';
    const sDf = usaDefensaFisica ? 'df' : 'de';
    const ignorarAt = this.habDef(r, p) === 'Unaware';
    const ignorarDf = this.hab(p) === 'Unaware' || ['Darkest Lariat', 'Sacred Sword', 'Chip Away'].includes(uso.base.en);
    let A = this.stat(atacante, sAt, { ignorarEtapas: ignorarAt, critico });
    let D = this.stat(r, sDf, { ignorarEtapas: ignorarDf, critico });
    if (this.hab(p) === 'Defeatist' && p.ps * 2 <= p.stats.ps) A = Math.floor(A / 2);
    if (p.v.absorbeFuego && uso.tipo === T.FUEGO) A = Math.floor(A * 1.5);
    if (fisico && this.habDef(r, p) === 'Fur Coat') D *= 1;
    const nivel = p.nivel;
    let dano = Math.floor(Math.floor((Math.floor((2 * nivel) / 5 + 2) * poder * A) / D) / 50) + 2;
    // clima
    const clima = this.climaActivo();
    if (clima === 'lluvia') { if (uso.tipo === T.AGUA) dano *= 1.5; else if (uso.tipo === T.FUEGO) dano *= 0.5; }
    if (clima === 'sol') {
      if (uso.tipo === T.FUEGO || uso.base.en === 'Hydro Steam') dano *= 1.5;
      else if (uso.tipo === T.AGUA) dano *= 0.5;
    }
    dano = Math.floor(dano);
    if (critico) dano = Math.floor(dano * (this.hab(p) === 'Sniper' ? 2.25 : 1.5));
    dano = Math.floor((dano * (85 + this.azar.entero(16))) / 100);
    // STAB (con teracristalización y Adaptable)
    const propios = p.tipos.includes(uso.tipo) || (p.v.tiposExtra || []).includes(uso.tipo);
    let stab = 1;
    if (p.tera && uso.tipo === p.teraTipo) stab = propios ? 2 : 1.5;
    else if (propios) stab = 1.5;
    if (this.hab(p) === 'Adaptability' && stab > 1) stab = stab === 2 ? 2.25 : 2;
    dano = Math.floor(dano * stab);
    dano = Math.floor(dano * ef);
    if (p.estado === 'que' && fisico && this.hab(p) !== 'Guts' && uso.base.en !== 'Facade') dano = Math.floor(dano / 2);
    // pantallas
    const cond = this.lado(r).cond;
    if (!critico && this.hab(p) !== 'Infiltrator' && (cond.veloAurora || (fisico ? cond.reflejo : cond.pantallaLuz))) dano = Math.floor(dano / 2);
    // otros modificadores
    let mod = parte;
    const hp = this.hab(p);
    if (hp === 'Tinted Lens' && ef < 1) mod *= 2;
    if (hp === 'Neuroforce' && ef > 1) mod *= 1.25;
    if (['Filter', 'Solid Rock', 'Prism Armor'].includes(hr) && ef > 1) mod *= 0.75;
    if (['Multiscale', 'Shadow Shield'].includes(hr) && r.ps === r.stats.ps) mod *= 0.5;
    if (hr === 'Fluffy') { if (uso.banderas & BANDERA.CONTACTO) mod *= 0.5; if (uso.tipo === T.FUEGO) mod *= 2; }
    if (hr === 'Aura Guard' && uso.banderas & BANDERA.CONTACTO) mod *= 0.5;
    if (hr === 'Ice Scales' && !fisico) mod *= 0.5;
    if (hr === 'Punk Rock' && uso.banderas & BANDERA.SONIDO) mod *= 0.5;
    if ((hr === 'Thick Fat' && (uso.tipo === T.FUEGO || uso.tipo === T.HIELO)) || ((hr === 'Heatproof' || hr === 'Water Bubble') && uso.tipo === T.FUEGO)) mod *= 0.5;
    if (hr === 'Purifying Salt' && uso.tipo === T.FANTASMA) mod *= 0.5;
    if (hr === 'Dry Skin' && uso.tipo === T.FUEGO) mod *= 1.25;
    const op = this.obj(p);
    if (op === 'Expert Belt' && ef > 1) mod *= 1.2;
    if (op === 'Life Orb') mod *= 1.3;
    if (op === 'Metronome' && p.v.ultimoMov === uso.id) mod *= 1.2;
    if (GEMA[op] === uso.tipo) {
      mod *= 1.3;
      this.t(`¡La ${this.datos.nombreObj(p.objeto)} potenció ${uso.base.n}!`);
      this.quitarObjeto(p);
    }
    const baya = BAYA_RESISTE[this.obj(r)];
    if (baya !== undefined && baya === uso.tipo && (ef > 1 || uso.tipo === T.NORMAL)) {
      mod *= 0.5;
      this.t(`¡${this.Nombre(r)} se comió su ${this.datos.nombreObj(r.objeto)} y se debilitó el golpe!`);
      this.quitarObjeto(r);
    }
    if (uso.atraviesa) mod *= 0.25;
    if (r.dmax && ['Dynamax Cannon', 'Behemoth Blade', 'Behemoth Bash'].includes(uso.base.en)) mod *= 2;
    if (uso.base.en === 'Collision Course' || uso.base.en === 'Electro Drift') { if (ef > 1) mod *= 5461 / 4096; }
    dano = Math.max(1, Math.floor(dano * mod));
    return { dano, critico, ef: ef > 1 ? 'muy' : ef < 1 ? 'poco' : null, efMult: ef, fisico };
  }

  // Modificadores de la potencia (habilidades y objetos del atacante, campos)
  modPoder(p, r, uso, poder) {
    const hp = this.hab(p), op = this.obj(p);
    const tercio = p.ps * 3 <= p.stats.ps;
    let m = 1;
    if (hp === 'Technician' && poder <= 60) m *= 1.5;
    if (hp === 'Iron Fist' && uso.banderas & BANDERA.PUNO) m *= 1.2;
    if (hp === 'Strong Jaw' && uso.banderas & BANDERA.MORDISCO) m *= 1.5;
    if (hp === 'Mega Launcher' && uso.banderas & BANDERA.PULSO) m *= 1.5;
    if (hp === 'Tough Claws' && uso.banderas & BANDERA.CONTACTO) m *= 1.3;
    if (hp === 'Sharpness' && uso.banderas & BANDERA.CORTE) m *= 1.5;
    if (hp === 'Punk Rock' && uso.banderas & BANDERA.SONIDO) m *= 1.3;
    if (hp === 'Sheer Force' && uso.sec > 0) m *= 1.3;
    if (hp === 'Reckless' && [47, 193, 281, 283, 44].includes(uso.ef)) m *= 1.2;
    if (hp === 'Analytic' && !p.v.primero) m *= 1.3;
    if (hp === 'Sand Force' && this.climaActivo() === 'arena' && [T.ROCA, T.TIERRA, T.ACERO].includes(uso.tipo)) m *= 1.3;
    if (['Aerilate', 'Pixilate', 'Refrigerate', 'Galvanize', 'Dragonize'].includes(hp) && uso.base.t === T.NORMAL) m *= 1.2;
    if ((hp === 'Overgrow' && uso.tipo === T.PLANTA) || (hp === 'Blaze' && uso.tipo === T.FUEGO)
      || (hp === 'Torrent' && uso.tipo === T.AGUA) || (hp === 'Swarm' && uso.tipo === T.BICHO)) if (tercio) m *= 1.5;
    if ((hp === 'Steelworker' || hp === 'Steely Spirit') && uso.tipo === T.ACERO) m *= 1.5;
    if (hp === 'Dragon’s Maw' && uso.tipo === T.DRAGON) m *= 1.5;
    if (hp === 'Transistor' && uso.tipo === T.ELECTRICO) m *= 1.3;
    if (hp === 'Rocky Payload' && uso.tipo === T.ROCA) m *= 1.5;
    if (hp === 'Water Bubble' && uso.tipo === T.AGUA) m *= 2;
    if (hp === 'Toxic Boost' && ['ven', 'tox'].includes(p.estado) && uso.cat === 0) m *= 1.5;
    if (hp === 'Flare Boost' && p.estado === 'que' && uso.cat === 1) m *= 1.5;
    if (OBJETO_TIPO[op] === uso.tipo) m *= 1.2;
    if (op === 'Muscle Band' && uso.cat === 0) m *= 1.1;
    if (op === 'Wise Glasses' && uso.cat === 1) m *= 1.1;
    if (op === 'Punching Glove' && uso.banderas & BANDERA.PUNO) m *= 1.1;
    if (p.v.carga && uso.tipo === T.ELECTRICO) m *= 2;
    const t = this.campo.terreno;
    if (this.enSuelo(p)) {
      if ((t === 'electrico' && uso.tipo === T.ELECTRICO) || (t === 'hierba' && uso.tipo === T.PLANTA) || (t === 'psiquico' && uso.tipo === T.PSIQUICO)) m *= 1.3;
    }
    if (t === 'niebla' && uso.tipo === T.DRAGON && this.enSuelo(r)) m *= 0.5;
    if (t === 'hierba' && ['Earthquake', 'Bulldoze', 'Magnitude'].includes(uso.base.en) && this.enSuelo(r)) m *= 0.5;
    // Teracristalización: los movimientos del teratipo pegan al menos con 60
    if (p.tera && uso.tipo === p.teraTipo && poder < 60 && uso.prioridad <= 0 && uso.golpes <= 1 && uso.ef !== 29) poder = 60;
    return Math.max(1, Math.floor(poder * m));
  }

  // Aplica el daño (sustituto, Banda Focus, Robustez, Aguante...). Devuelve el daño hecho.
  aplicarDano(p, r, uso, res) {
    let dano = res.dano;
    const ignoraSustituto = uso.banderas & BANDERA.SONIDO || this.hab(p) === 'Infiltrator';
    if (r.v.sustituto > 0 && !ignoraSustituto && p !== r) {
      const hecho = Math.min(dano, r.v.sustituto);
      r.v.sustituto -= hecho;
      this.t('¡El sustituto recibió el daño!');
      if (r.v.sustituto <= 0) { r.v.sustituto = 0; this.t(`¡El sustituto ${this.de(r)} se rompió!`); this.ev.push({ e: 'sustituto', ...this.posicion(r), si: false }); }
      return hecho;
    }
    if (this.habDef(r, p) === 'Disguise' && !r.v.disfrazRoto && this.esp(r).n === 'Mimikyu') {
      r.v.disfrazRoto = true;
      this.t('¡El disfraz recibió el golpe!');
      this.t(`¡El disfraz ${this.de(r)} se rompió!`);
      this.quitarPs(r, Math.floor(r.stats.ps / 8));
      return 0;
    }
    let resistio = null; // su mensaje va después de la barra de PS, como en el juego
    if (dano >= r.ps) {
      const lleno = r.ps === r.stats.ps;
      if (r.v.aguante) { dano = r.ps - 1; resistio = { texto: `¡${this.Nombre(r)} resistió el golpe!` }; }
      else if (lleno && this.habDef(r, p) === 'Sturdy') { dano = r.ps - 1; resistio = { texto: `¡${this.Nombre(r)} resistió gracias a Robustez!` }; }
      else if (lleno && this.obj(r) === 'Focus Sash') {
        dano = r.ps - 1;
        resistio = { texto: `¡${this.Nombre(r)} resistió gracias a su ${this.nObj(r)}!`, objeto: true };
        this.quitarObjeto(r);
      } else if (this.obj(r) === 'Focus Band' && this.azar.prob(10)) {
        dano = r.ps - 1;
        resistio = { texto: `¡${this.Nombre(r)} resistió gracias a su ${this.nObj(r)}!`, objeto: true };
      } else if (uso.ef === 99) dano = r.ps - 1; // Falsotortazo
    }
    dano = Math.max(0, Math.min(dano, r.ps));
    r.ps -= dano;
    r.golpesRecibidos++;
    r.v.golpeado = true;
    r.v.danoTurno = { dano, fisico: res.fisico, de: p };
    this.evPs(r, { critico: res.critico, ef: res.ef });
    if (resistio) {
      if (resistio.objeto) this.ev.push({ e: 'residual', ...this.posicion(r), k: 'aguanta' }); // B_ANIM_HANGED_ON
      this.t(resistio.texto);
    }
    if (res.efMult > 1 && this.obj(r) === 'Weakness Policy' && r.ps > 0) {
      this.ev.push({ e: 'residual', ...this.posicion(r), k: 'objeto' });
      this.t(`¡${this.Nombre(r)} usó su ${this.nObj(r)}!`);
      this.quitarObjeto(r);
      this.etapas(r, { at: 2, ae: 2 }, r);
    }
    if (r.ps <= 0) this.debilitar(r);
    else this.reaccionAlGolpe(p, r, uso, res);
    return dano;
  }

  reaccionAlGolpe(p, r, uso, res) {
    const hr = this.hab(r);
    if (hr === 'Stamina') this.etapas(r, { df: 1 }, r);
    if (hr === 'Justified' && uso.tipo === T.SINIESTRO) this.etapas(r, { at: 1 }, r);
    if (hr === 'Weak Armor' && res.fisico) this.etapas(r, { df: -1, ve: 2 }, r);
    if (hr === 'Water Compaction' && uso.tipo === T.AGUA) this.etapas(r, { df: 2 }, r);
    if (hr === 'Steam Engine' && (uso.tipo === T.AGUA || uso.tipo === T.FUEGO)) this.etapas(r, { ve: 6 }, r);
    if (hr === 'Thermal Exchange' && uso.tipo === T.FUEGO) this.etapas(r, { at: 1 }, r);
    if (hr === 'Anger Point' && res.critico) { r.v.etapas.at = 6; this.t(`¡${this.Nombre(r)} se enfureció y su Ataque subió al máximo!`); }
    if (hr === 'Berserk' && r.ps * 2 <= r.stats.ps && r.ps + res.dano > r.stats.ps / 2) this.etapas(r, { ae: 1 }, r);
    if (hr === 'Sand Spit') this.ponerClima('arena', r);
    if (hr === 'Seed Sower') this.ponerTerreno('hierba', r);
    if (hr === 'Spicy Spray') this.ponerEstado(p, 'que', r, { mostrar: false });
    const or = this.obj(r);
    if (or === 'Air Balloon') { this.t(`¡${mayus(this.nObj(r))} ${this.de(r)} explotó!`); this.quitarObjeto(r); }
    if (or === 'Kee Berry' && res.fisico) { this.quitarObjeto(r); this.etapas(r, { df: 1 }, r); }
    if (or === 'Maranga Berry' && !res.fisico) { this.quitarObjeto(r); this.etapas(r, { de: 1 }, r); }
    this.revisarBayas(r);
  }

  // Efectos de contacto (Elec. Estática, Piel Tosca, Casco Dentado...)
  trasGolpeContacto(p, r, uso) {
    if (!(uso.banderas & BANDERA.CONTACTO) || this.obj(p) === 'Protective Pads' || p.ps <= 0) return;
    if (this.obj(p) === 'Punching Glove' && uso.banderas & BANDERA.PUNO) return;
    const hr = this.hab(r);
    if (['Rough Skin', 'Iron Barbs'].includes(hr)) this.danoIndirecto(p, Math.floor(p.stats.ps / 8), `¡${this.Nombre(p)} se hirió con ${this.datos.nombreHab(r.habilidad)}!`);
    if (this.obj(r) === 'Rocky Helmet') this.danoIndirecto(p, Math.floor(p.stats.ps / 6), `¡${this.Nombre(p)} se hirió con ${this.nObj(r)} ${this.de(r)}!`);
    if (this.azar.prob(30)) {
      if (hr === 'Static') this.ponerEstado(p, 'par', r);
      if (hr === 'Flame Body') this.ponerEstado(p, 'que', r);
      if (hr === 'Poison Point') this.ponerEstado(p, 'ven', r);
      if (hr === 'Effect Spore' && !this.tieneTipo(p, T.PLANTA)) this.ponerEstado(p, this.azar.elegir(['ven', 'par', 'dor']), r);
    }
    if (hr === 'Gooey' || hr === 'Tangling Hair') this.etapas(p, { ve: -1 }, r);
    if (p.ps <= 0) this.debilitar(p);
  }

  // Lo que le hace su habilidad a quien lo acaba de debilitar; tenia: los PS que le quedaban antes del golpe
  alCaerPorGolpe(p, r, uso, tenia) {
    if (p === r || p.ps <= 0) return;
    const hr = this.hab(r), toca = uso.banderas & BANDERA.CONTACTO && this.obj(p) !== 'Protective Pads';
    if (hr === 'Spicy Spray') this.ponerEstado(p, 'que', r, { mostrar: false });
    if (hr === 'Innards Out') this.danoIndirecto(p, tenia, `¡${this.Nombre(p)} resultó herido!`); // Revés
    if (hr === 'Aftermath' && toca) this.danoIndirecto(p, Math.floor(p.stats.ps / 4), `¡${this.Nombre(p)} resultó herido!`); // Detonación
  }

  despuesDeGolpe(p, r, uso, total, critico) {
    const op = this.obj(p);
    if (total > 0 && op === 'Shell Bell' && p.ps > 0) this.curar(p, Math.floor(total / 8));
    if (total > 0 && op === 'Life Orb' && p.ps > 0 && this.hab(p) !== 'Magic Guard') {
      this.danoIndirecto(p, Math.floor(p.stats.ps / 10), `¡${this.Nombre(p)} perdió algo de vida!`);
    }
    if (total > 0 && ['King’s Rock', 'Razor Fang'].includes(op) && r.ps > 0 && r.v && this.azar.prob(10)) r.v.retroceso = true; // (sin r.v: Cola Dragón ya lo echó)
    if (op === 'Throat Spray' && uso.banderas & BANDERA.SONIDO && p.ps > 0) { this.quitarObjeto(p); this.etapas(p, { ae: 1 }, p); }
    // Autoestima y similares
    if (r.ps <= 0 && p.ps > 0) {
      const h = this.hab(p);
      if (['Moxie', 'Chilling Neigh', 'As One'].includes(h)) this.etapas(p, { at: 1 }, p);
      if (h === 'Grim Neigh') this.etapas(p, { ae: 1 }, p);
      if (h === 'Beast Boost') {
        const mejor = ['at', 'df', 'ae', 'de', 've'].reduce((a, b) => (p.stats[b] > p.stats[a] ? b : a));
        this.etapas(p, { [mejor]: 1 }, p);
      }
    }
    if (p.v.carga && uso.tipo === T.ELECTRICO) p.v.carga = false;
    if (critico) p.v.focoLaser = false;
  }

  // ------------------------------------------------------------ PS, estados y características

  quitarPs(p, n) {
    n = Math.max(0, Math.min(Math.floor(n), p.ps));
    if (!n) return 0;
    p.ps -= n;
    this.evPs(p);
    if (p.ps <= 0) this.debilitar(p);
    return n;
  }

  // Daño indirecto (Muestra Mágica lo evita)
  // anim: animación de estado que va entre el texto y la barra de PS ({ e: 'residual' })
  danoIndirecto(p, n, texto, anim = null) {
    if (p.ps <= 0 || this.hab(p) === 'Magic Guard') return 0;
    if (texto) this.t(texto);
    if (anim) {
      const efecto = { e: 'residual', ...this.posicion(p), k: anim };
      if (anim === 'drenadoras' && efecto.puesto != null) efecto.objetivo = this.posicion(this.rival(p)).puesto;
      this.ev.push(efecto);
    }
    return this.quitarPs(p, Math.max(1, n));
  }

  // anim: animación del juego que va antes (Restos, bayas, Arraigo, Acua Aro); con ella el texto sale antes de la barra
  curar(p, n, texto, anim = null) {
    if (p.ps <= 0) return 0;
    const antes = p.ps;
    const despues = Math.min(p.stats.ps, p.ps + Math.max(1, Math.floor(n)));
    if (despues === antes) { if (texto !== null && !anim) this.t(`¡Los PS ${this.de(p)} ya están al máximo!`); return 0; }
    if (anim) { this.ev.push({ e: 'residual', ...this.posicion(p), k: anim }); if (texto) this.t(texto); }
    p.ps = despues;
    this.evPs(p);
    if (!anim) {
      if (texto) this.t(texto);
      else if (texto !== null) this.t(`¡${this.Nombre(p)} recuperó PS!`);
    }
    return p.ps - antes;
  }

  // Durante un movimiento el "se debilitó" espera a que salgan sus textos (eficacia, drenaje, retroceso...)
  debilitar(p) {
    if (p.marcado) return;
    p.ps = 0;
    p.marcado = true;
    p.estado = null;
    if (p.dmax) this.finDinamax(p, true);
    this.porCaer.push(p);
    if (!this.enAccion) this.procesarDebilitados();
  }

  procesarDebilitados() {
    while (this.porCaer.length) {
      const p = this.porCaer.shift();
      this.t(`¡${this.Nombre(p)} se debilitó!`);
      this.ev.push({ e: 'cae', ...this.posicion(p) });
      // contra entrenadores la experiencia llega con cada Pokémon que cae (y cuenta para los que pelearon contra él)
      const lado = this.lados[p.lado], otro = this.lados[1 - p.lado];
      if (lado.entrenador && !otro.ia) {
        repartirExp(this, otro.i, p, true);
        otro.participantes = new Set(this.enPie(otro));
      }
    }
  }

  puedeEstado(p, est, fuente, mostrar = true) {
    const no = (t) => { if (mostrar) this.t(t || `No afecta ${this.a(p)}...`); return false; };
    if (p.ps <= 0) return false;
    if (p.estado) return no(p.estado === est ? `¡${this.Nombre(p)} ya está ${ESTADOS[est]}!` : '¡Pero falló!');
    const h = fuente && fuente !== p ? this.habDef(p, fuente) : this.hab(p);
    if (fuente && fuente !== p && p.v?.sustituto) return no('¡Pero falló!');
    if (fuente !== p && this.lado(p).cond.velo) return no(`¡${this.Nombre(p)} está protegido por Velo Sagrado!`);
    if (h === 'Comatose' || h === 'Purifying Salt' || (h === 'Leaf Guard' && this.climaActivo() === 'sol')) return no();
    if (this.campo.terreno === 'niebla' && this.enSuelo(p)) return no(`¡${this.Nombre(p)} está protegido por el campo de niebla!`);
    if (est === 'dor') {
      if (['Insomnia', 'Vital Spirit', 'Sweet Veil'].includes(h)) return no();
      if (this.campo.terreno === 'electrico' && this.enSuelo(p)) return no(`¡${this.Nombre(p)} está protegido por el campo eléctrico!`);
    }
    if (est === 'par' && (h === 'Limber' || this.tieneTipo(p, T.ELECTRICO))) return no();
    if ((est === 'ven' || est === 'tox') && (['Immunity', 'Pastel Veil'].includes(h)
      || ((this.tieneTipo(p, T.VENENO) || this.tieneTipo(p, T.ACERO)) && this.hab(fuente) !== 'Corrosion'))) return no();
    if (est === 'que' && (['Water Veil', 'Water Bubble', 'Thermal Exchange'].includes(h) || this.tieneTipo(p, T.FUEGO))) return no();
    if (est === 'con' && (h === 'Magma Armor' || this.tieneTipo(p, T.HIELO) || this.climaActivo() === 'sol')) return no();
    return true;
  }

  ponerEstado(p, est, fuente, { mostrar = true, turnos } = {}) {
    if (!this.puedeEstado(p, est, fuente, mostrar)) return false;
    p.estado = est;
    if (est === 'dor') p.sueno = turnos ?? this.azar.rango(2, 4);
    if (est === 'tox') p.toxico = 1;
    const texto = {
      par: `¡${this.Nombre(p)} está paralizado! ¡Quizás no se pueda mover!`, que: `¡${this.Nombre(p)} se ha quemado!`,
      ven: `¡${this.Nombre(p)} ha sido envenenado!`, tox: `¡${this.Nombre(p)} ha sido gravemente envenenado!`,
      dor: `¡${this.Nombre(p)} se ha dormido!`, con: `¡${this.Nombre(p)} se ha congelado!`,
    }[est];
    this.ev.push({ e: 'est', ...this.posicion(p), est }); // statusanimation y luego el mensaje, como en el juego
    this.t(texto);
    // Sincronía
    if (fuente && fuente !== p && this.hab(p) === 'Synchronize' && ['par', 'que', 'ven', 'tox'].includes(est)) this.ponerEstado(fuente, est === 'tox' ? 'tox' : est, p, { mostrar: false });
    this.revisarBayas(p);
    return true;
  }

  curarEstado(p, texto) {
    if (!p.estado) return false;
    p.estado = null;
    p.sueno = 0;
    this.ev.push({ e: 'est', ...this.posicion(p), est: null });
    if (texto) this.t(texto);
    return true;
  }

  confundir(p, fuente, texto) {
    if (p.ps <= 0 || p.v.confusion > 0) { if (!texto && fuente !== p) this.t(`¡${this.Nombre(p)} ya está confuso!`); return false; }
    if (fuente !== p && (this.habDef(p, fuente) === 'Own Tempo' || p.v.sustituto)) { this.t('¡Pero falló!'); return false; }
    if (fuente !== p && this.campo.terreno === 'niebla' && this.enSuelo(p)) { this.t(`¡${this.Nombre(p)} está protegido por el campo de niebla!`); return false; }
    p.v.confusion = this.azar.rango(2, 5);
    this.ev.push({ e: 'residual', ...this.posicion(p), k: 'confuso' });
    this.t((texto || '¡{} se encuentra confuso!').replace('{}', this.Nombre(p)));
    return true;
  }

  // Cambios de características. cambios: { at: +1, ve: -2 ... }. fuente: quien lo causa.
  etapas(p, cambios, fuente) {
    if (!p || p.ps <= 0) return false;
    const h = this.hab(p);
    const delRival = fuente && fuente !== p;
    let algo = false, bajo = false;
    for (let [s, n] of Object.entries(cambios)) {
      if (!n) continue;
      if (h === 'Contrary') n = -n;
      if (h === 'Simple') n *= 2;
      if (n < 0 && delRival) {
        if (this.lado(p).cond.neblina) { this.t(`¡${this.Nombre(p)} está protegido por la neblina!`); continue; }
        if (['Clear Body', 'White Smoke', 'Full Metal Body'].includes(this.habDef(p, fuente)) || this.obj(p) === 'Clear Amulet'
          || (s === 'at' && this.habDef(p, fuente) === 'Hyper Cutter') || (s === 'df' && this.habDef(p, fuente) === 'Big Pecks')
          || (s === 'pr' && this.habDef(p, fuente) === 'Keen Eye')) {
          this.t(`¡${this.Nombre(p)} evitó que bajaran sus características!`);
          continue;
        }
        if (h === 'Mirror Armor' && fuente.ps > 0) { this.t(`¡${this.Nombre(p)} reflejó el cambio!`); this.etapas(fuente, { [s]: n }, null); continue; }
        if (p.v.sustituto && fuente !== p) { this.t('¡Pero falló!'); continue; }
      }
      const antes = p.v.etapas[s];
      const despues = Math.max(-6, Math.min(6, antes + n));
      const nom = `${['at', 'ae'].includes(s) ? 'El' : 'La'} ${NOMBRE_STAT[s]}`;
      if (despues === antes) {
        this.t(`¡${nom} ${this.de(p)} no puede ${n > 0 ? 'subir' : 'bajar'} más!`);
        continue;
      }
      p.v.etapas[s] = despues;
      const dif = despues - antes;
      algo = true;
      const cuanto = Math.abs(dif) === 1 ? '' : Math.abs(dif) === 2 ? ' mucho' : ' muchísimo';
      this.ev.push({ e: 'etapa', ...this.posicion(p), s, n: dif }); // en el juego la animación va antes del mensaje
      this.t(`¡${nom} ${this.de(p)} ${dif > 0 ? 'subió' : 'bajó'}${cuanto}!`);
      if (dif < 0) { bajo = true; p.v.bajaron = true; }
    }
    if (bajo && delRival) {
      if (h === 'Defiant') this.etapas(p, { at: 2 }, p);
      if (h === 'Competitive') this.etapas(p, { ae: 2 }, p);
      if (this.obj(p) === 'White Herb') {
        for (const s in p.v.etapas) if (p.v.etapas[s] < 0) p.v.etapas[s] = 0;
        this.t(`¡${this.Nombre(p)} usó su ${this.nObj(p)} y sus características volvieron a la normalidad!`);
        this.quitarObjeto(p);
      }
    }
    return algo;
  }

  // anim: el juego anima el clima (B_ANIM_RAIN_CONTINUES...) si no lo puso el movimiento del mismo nombre
  ponerClima(c, fuente, turnos, anim = false) {
    if (this.campo.clima === c) { if (!fuente) this.t('¡Pero falló!'); return false; }
    const roca = { lluvia: 'Damp Rock', sol: 'Heat Rock', arena: 'Smooth Rock', granizo: 'Icy Rock', nieve: 'Icy Rock' }[c];
    this.campo.clima = c;
    this.campo.climaT = turnos === 0 ? 0 : turnos ?? (fuente && this.obj(fuente) === roca ? 8 : 5);
    this.t({ lluvia: '¡Empezó a llover!', sol: '¡El sol empezó a brillar con fuerza!', arena: '¡Se desató una tormenta de arena!', granizo: '¡Empezó a granizar!', nieve: '¡Empezó a nevar!' }[c]);
    this.ev.push(anim ? { e: 'clima', c, anim: true } : { e: 'clima', c });
    return true;
  }

  ponerTerreno(c, fuente) {
    if (this.campo.terreno === c) return false;
    this.campo.terreno = c;
    this.campo.terrenoT = fuente && this.obj(fuente) === 'Terrain Extender' ? 8 : 5;
    this.t(`¡El terreno se convirtió en un campo ${TERRENOS[c]}!`);
    this.ev.push({ e: 'terreno', c });
    return true;
  }

  revisarBayas(p) {
    if (!p || p.ps <= 0) return;
    const o = this.obj(p);
    if (!o.endsWith('Berry') && o !== 'Berry Juice') return;
    const comer = () => {
      this.ev.push({ e: 'residual', ...this.posicion(p), k: 'objeto' }); // B_ANIM_HELD_ITEM_EFFECT
      this.t(`¡${this.Nombre(p)} se ${o === 'Berry Juice' ? 'bebió' : 'comió'} su ${this.datos.nombreObj(p.objeto)}!`);
      this.quitarObjeto(p);
    };
    const mitad = p.ps * 2 <= p.stats.ps, cuarto = p.ps * 4 <= p.stats.ps || (this.hab(p) === 'Gluttony' && mitad);
    if (o === 'Sitrus Berry' && mitad) { comer(); this.curar(p, p.stats.ps / 4, null); }
    else if (o === 'Oran Berry' && mitad) { comer(); this.curar(p, 10, null); }
    else if (o === 'Berry Juice' && mitad) { comer(); this.curar(p, 20, null); }
    else if (o === 'Lum Berry' && (p.estado || p.v?.confusion)) { comer(); this.curarEstado(p); if (p.v) p.v.confusion = 0; this.t(`¡${this.Nombre(p)} se curó!`); }
    else if ((o === 'Chesto Berry' && p.estado === 'dor') || (o === 'Cheri Berry' && p.estado === 'par') || (o === 'Rawst Berry' && p.estado === 'que')
      || (o === 'Aspear Berry' && p.estado === 'con') || (o === 'Pecha Berry' && ['ven', 'tox'].includes(p.estado))) {
      comer(); this.curarEstado(p, `¡${this.Nombre(p)} se curó!`);
    } else if (o === 'Persim Berry' && p.v?.confusion) { comer(); p.v.confusion = 0; this.t(`¡${this.Nombre(p)} ya no está confuso!`); }
    else if (cuarto && p.v) {
      const sube = { 'Liechi Berry': 'at', 'Ganlon Berry': 'df', 'Salac Berry': 've', 'Petaya Berry': 'ae', 'Apicot Berry': 'de' }[o];
      if (sube) { comer(); this.etapas(p, { [sube]: 1 }, p); }
    }
  }

  // ------------------------------------------------------------ fin del turno

  enCampo() { return this.lados.map(l => this.activo(l.i)); }

  finDeTurno() {
    const vivos = () => this.enCampo().filter((p) => p && p.ps > 0)
      .sort((a, b) => this.velocidad(b) - this.velocidad(a));
    const clima = this.climaActivo();
    // clima
    if (this.campo.clima) {
      if (this.campo.climaT > 0 && --this.campo.climaT === 0) {
        this.t({ lluvia: 'Dejó de llover.', sol: 'El sol dejó de brillar.', arena: 'La tormenta de arena amainó.', granizo: 'Dejó de granizar.', nieve: 'Dejó de nevar.' }[this.campo.clima]);
        this.campo.clima = null;
        this.ev.push({ e: 'clima', c: null });
      } else if (clima) {
        this.t(CLIMAS[clima]);
        this.ev.push({ e: 'clima', c: clima, anim: true });
        for (const p of vivos()) {
          const h = this.hab(p);
          if (clima === 'arena' && ![T.ROCA, T.TIERRA, T.ACERO].some((t) => this.tieneTipo(p, t)) && !['Sand Veil', 'Sand Rush', 'Sand Force', 'Overcoat'].includes(h) && this.obj(p) !== 'Safety Goggles') {
            this.danoIndirecto(p, Math.floor(p.stats.ps / 16), `¡La tormenta de arena golpea ${this.a(p)}!`);
          }
          if (clima === 'granizo' && !this.tieneTipo(p, T.HIELO) && !['Ice Body', 'Snow Cloak', 'Overcoat'].includes(h) && this.obj(p) !== 'Safety Goggles') {
            this.danoIndirecto(p, Math.floor(p.stats.ps / 16), `¡El granizo golpea ${this.a(p)}!`);
          }
          if ((h === 'Rain Dish' && clima === 'lluvia') || (h === 'Ice Body' && (clima === 'granizo' || clima === 'nieve'))) this.curar(p, p.stats.ps / 16, null);
          if (h === 'Dry Skin' && clima === 'lluvia') this.curar(p, p.stats.ps / 8, null);
          if ((h === 'Dry Skin' || h === 'Solar Power') && clima === 'sol') this.danoIndirecto(p, Math.floor(p.stats.ps / 8), `¡${this.Nombre(p)} sufre por el sol!`);
          if (h === 'Hydration' && clima === 'lluvia' && p.estado) this.curarEstado(p, `¡${this.Nombre(p)} se curó con Hidratación!`);
        }
      }
    }
    // Deseo y Premonición
    this.campo.deseo = this.campo.deseo.filter((d) => {
      if (d.turno > this.turno) return true;
      const p = this.activo(d.lado);
      if (p && p.ps > 0) this.curar(p, d.ps, `¡El deseo de ${d.nombre} se hizo realidad!`);
      return false;
    });
    this.campo.futuro = this.campo.futuro.filter((f) => {
      if (f.turno > this.turno) return true;
      const r = this.activo(f.contra);
      if (r && r.ps > 0) {
        this.t(`¡${this.Nombre(r)} recibió el ataque de ${f.nombre}!`);
        this.quitarPs(r, f.dano);
      }
      return false;
    });
    for (const p of vivos()) {
      if (p.ps <= 0) continue;
      const h = this.hab(p), o = this.obj(p);
      // terreno de hierba
      if (this.campo.terreno === 'hierba' && this.enSuelo(p)) this.curar(p, p.stats.ps / 16, null);
      if (p.v.raiz) this.curar(p, p.stats.ps / 16, `¡${this.Nombre(p)} absorbió nutrientes con sus raíces!`, 'raiz');
      if (p.v.anillo) this.curar(p, p.stats.ps / 16, `¡Un velo de agua restauró los PS ${this.de(p)}!`, 'anillo');
      const conObjeto = `¡${this.Nombre(p)} recuperó unos pocos PS gracias a ${this.nObj(p)}!`;
      if (o === 'Leftovers') this.curar(p, p.stats.ps / 16, conObjeto, 'objeto');
      if (o === 'Black Sludge') {
        if (this.tieneTipo(p, T.VENENO)) this.curar(p, p.stats.ps / 16, conObjeto, 'objeto');
        else this.danoIndirecto(p, Math.floor(p.stats.ps / 8), `¡${mayus(this.nObj(p))} hirió ${this.a(p)}!`);
      }
      // estados
      if (p.estado === 'que') this.danoIndirecto(p, Math.floor(p.stats.ps / 16), `¡${this.Nombre(p)} se resiente de las quemaduras!`, 'que');
      if (p.estado === 'ven' || p.estado === 'tox') {
        if (h === 'Poison Heal') this.curar(p, p.stats.ps / 8, null);
        else if (p.estado === 'ven') this.danoIndirecto(p, Math.floor(p.stats.ps / 8), `¡El veneno resta PS ${this.a(p)}!`, 'ven');
        else this.danoIndirecto(p, Math.floor((p.stats.ps * Math.min(15, p.toxico++)) / 16), `¡El veneno resta PS ${this.a(p)}!`, 'ven');
      }
      if (p.ps <= 0) continue;
      if (p.v.drenadoras) {
        const r = this.rival(p);
        if (r && r.ps > 0) {
          const n = this.danoIndirecto(p, Math.floor(p.stats.ps / 8), `¡Las drenadoras restan salud ${this.a(p)}!`, 'drenadoras');
          if (n) this.curar(r, n, null);
        }
      }
      if (p.v.maldito) this.danoIndirecto(p, Math.floor(p.stats.ps / 4), `¡${this.Nombre(p)} es víctima de una maldición!`, 'maldito');
      if (p.v.atrapado > 0) {
        p.v.atrapado--;
        if (p.v.atrapado === 0) this.t(`¡${this.Nombre(p)} se liberó de ${p.v.atrapadoPor}!`);
        else this.danoIndirecto(p, Math.floor(p.stats.ps / 8), `¡${this.Nombre(p)} sufre el daño de ${p.v.atrapadoPor}!`);
      }
      if (p.v.salCura) this.danoIndirecto(p, Math.floor(p.stats.ps / (this.tieneTipo(p, T.AGUA) || this.tieneTipo(p, T.ACERO) ? 4 : 8)), `¡La salazón daña ${this.a(p)}!`, 'salazon');
      const gm = this.lado(p).cond.gmax;
      if (gm && !this.tieneTipo(p, gm.tipo)) this.danoIndirecto(p, Math.floor(p.stats.ps / 6), `¡${this.Nombre(p)} sufre por ${gm.nombre}!`);
      if (p.v.bostezo > 0 && --p.v.bostezo === 0) this.ponerEstado(p, 'dor', null);
      if (p.ps <= 0) continue;
      // contadores
      if (p.v.mofa > 0 && --p.v.mofa === 0) this.t(`¡${this.Nombre(p)} ya no está bajo los efectos de la Mofa!`);
      if (p.v.otraVez && --p.v.otraVez.turnos <= 0) p.v.otraVez = null;
      if (p.v.anulado && --p.v.anulado.turnos <= 0) { p.v.anulado = null; this.t(`¡${this.Nombre(p)} ya puede usar todos sus movimientos!`); }
      if (p.v.levita > 0) p.v.levita--;
      if (h === 'Speed Boost' && p.v.entro < this.turno) this.etapas(p, { ve: 1 }, p);
      if (h === 'Shed Skin' && p.estado && this.azar.prob(33)) this.curarEstado(p, `¡${this.Nombre(p)} mudó la piel y se curó!`);
      if (o === 'Toxic Orb') this.ponerEstado(p, 'tox', p, { mostrar: false });
      if (o === 'Flame Orb') this.ponerEstado(p, 'que', p, { mostrar: false });
      this.revisarBayas(p);
      if (p.dmax === 1) this.finDinamax(p); // a los 3 turnos vuelve a su tamaño
      else if (p.dmax > 1) p.dmax--;
    }
    // condiciones de los lados
    for (const l of this.lados) {
      const c = l.cond;
      const bajar = (k, texto) => { if (c[k] > 0 && --c[k] === 0) this.t(texto); };
      bajar('reflejo', 'El Reflejo se desvaneció.');
      bajar('pantallaLuz', 'La Pantalla de Luz se desvaneció.');
      bajar('veloAurora', 'El Velo Aurora se desvaneció.');
      bajar('vientoAfin', 'El Viento Afín amainó.');
      bajar('velo', 'El Velo Sagrado se desvaneció.');
      bajar('neblina', 'La neblina se disipó.');
      if (c.gmax && --c.gmax.turnos <= 0) c.gmax = null;
    }
    if (this.campo.terreno && --this.campo.terrenoT <= 0) {
      this.t('El terreno volvió a la normalidad.');
      this.campo.terreno = null;
      this.ev.push({ e: 'terreno', c: null });
    }
    if (this.campo.espacioRaro > 0 && --this.campo.espacioRaro === 0) this.t('Las dimensiones volvieron a la normalidad.');
    if (this.campo.gravedad > 0 && --this.campo.gravedad === 0) this.t('La gravedad volvió a la normalidad.');
  }
}

export { mayus, ESTADOS };
