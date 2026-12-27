// Los CONCURSOS POKéMON de CIUDAD CALAGUA: la recepcionista te apunta (nivel, categoría y POKéMON), compites contra tres
// concursantes de la ROM, o con tus amigos en el otro mostrador, y ganas CINTAS. También el pintor que retrata a los que ganan en
// nivel EXPERTO, el museo donde se cuelgan, el PRESIDENTE del CLUB de FANS (los PAÑUELOS) y los POKéCUBOS del TUBO.
// Las reglas de la función: concursos/exhibicion.mjs. La LICUABAYAS: licuadora.mjs. Los datos: herramientas/concursos.mjs.
//   cuenta.concursos = { tubo, fue, cubos: [{ f, t }], fans (cuáles PAÑUELOS ya te dio), cuadros: [categoría: { sp, n, ent, shiny } | null], smeargle, debe }
//   navegador -> servidor   { t: 'concurso', accion: 'cubos' | 'elige' (m, turno) | 'cerrar' | 'salir' | 'ya' | 'dar' (i, c) | 'tirar' (c) }
//   servidor -> navegador   { t: 'concurso', fase: 'sala' | 'empieza' | 'turno' | 'fin' | 'cuadro' | 'nada', ... }  y  { t: 'cubos', cubos, i?, dice? }
import crypto from 'node:crypto';
import { ATIENDEN, CATEGORIAS, RANGOS, TURNOS, MAX_CUBOS, condicion, cintas, comer, colorCubo, cuboValido, marcoEn } from '../publico/concursoReglas.js';
import { DIRECCIONES } from '../publico/reglas.js';
import { Exhibicion, primeraVotacion } from './concursos/exhibicion.mjs';
import { Salas } from './concursos/salas.mjs';

const PANUELOS = ['Red Scarf', 'Blue Scarf', 'Pink Scarf', 'Green Scarf', 'Yellow Scarf'];
const CRISTAL = 44; // el ADORNO CRISTAL (datos/bases.json)
const PREMIO = 'Luxury Ball', SMEARGLE = [235, 30]; // lo que da el nivel EXPERTO; y el DIRECTOR del museo con los cinco cuadros
const PARA_EL_PANUELO = 200, PARA_EL_RETRATO = 800;
const PIENSA_MS = 45000, PASO_MS = 1500, SOLO_MS = 600000; // lo que se espera a cada quien (con amigos y a solas)
const FANFARRIA = 370;
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

export class Concursos {
  // reglas: datos/concursos.json (sin él, no hay concursos)
  constructor(juego, datos, reglas, { azar = (n) => crypto.randomInt(n) } = {}) {
    Object.assign(this, { juego, datos, reglas: reglas ?? null, azar });
    this.vivos = new Set();
    this.panuelos = PANUELOS.map((o) => datos?.idObj(o) ?? -1);
    this.salas = new Salas({
      cambia: (s) => { for (const { j } of s.gente) this.enviar(j, { fase: 'sala', k: s.k, gente: s.gente.map((q) => q.j.nombre), mia: s.gente[0].j === j, ms: Math.max(0, s.hasta - Date.now()) }); },
      empieza: (s) => this.conAmigos(s),
    });
  }

  activa(j) { return Boolean(this.reglas && this.juego.mochila.activa(j) && j.cuenta); }
  enviar(j, m) { this.juego.enviar(j, { t: 'concurso', ...m }); }
  decir(j, textos, extra) { this.juego.entrenadores.dialogo(j, textos, extra); }
  contar(j, textos, luego, extra) { this.juego.acertijos.contar(j, textos, luego, extra); }
  elegir(j, textos, opciones, eligio) { this.juego.acertijos.elegir(j, textos, opciones, eligio); }
  preguntar(j, textos, si, no) { this.juego.acertijos.preguntar(j, textos, si, no); }
  nombre(s) { return s.mote || this.datos.nombreEspecie(s.especie); }

  // Lo de su cuenta, siempre con la forma buena
  de(j) {
    const c = j.cuenta?.concursos, r = c && typeof c === 'object' && !Array.isArray(c) ? c : {};
    r.cubos = (Array.isArray(r.cubos) ? r.cubos : []).filter(cuboValido).slice(0, MAX_CUBOS);
    r.cuadros = Array.from({ length: 5 }, (_, k) => { const q = r.cuadros?.[k]; return q && this.datos.especie(q.sp) && typeof q.n === 'string' && typeof q.ent === 'string' ? q : null; });
    if (!esEntero(r.fans, 0, 31)) r.fans = 0;
    if (!esEntero(r.debe, 0, 99)) r.debe = 0;
    if (j.cuenta) j.cuenta.concursos = r;
    return r;
  }

  guardar(j) {
    this.juego.historiaDe(j)?.guardarEquipo(j);
    this.juego.hallazgos.guardar(j);
    this.juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo, desde: 'historia', caja: j.caja });
  }

  // Le cambia algo a un POKéMON del equipo; devuelve cómo quedó
  poner(j, s, cambio) {
    const i = j.equipo.indexOf(s), n = { ...s, ...cambio };
    if (i < 0) return null; // ya no lo tiene
    j.equipo = j.equipo.map((x, k) => (k === i ? n : x));
    this.guardar(j);
    return n;
  }

  // ------------------------------------------------------------ con quién hablas

  hablar(j, i) {
    const m = ATIENDEN[j.mapa];
    if (!m || !this.activa(j) || j.pelea || j.concurso) return false;
    if (i === m.recepcion) { this.recepcion(j); return true; }
    if (i === m.amigos) { this.recepcion(j, true); return true; }
    if (i === m.director) { this.director(j); return true; }
    if (i === m.fans) { this.fans(j); return true; }
    return false;
  }

  // Lo que miras: los cuadros del museo y las licuadoras
  buscar(j) {
    if (!ATIENDEN[j.mapa] || !this.activa(j) || j.pelea || j.concurso) return false;
    const [dx, dy] = DIRECCIONES[j.dir], x = j.x + dx, y = j.y + dy, k = marcoEn(j.mapa, x, y);
    if (k < 0) return this.juego.licuadora.buscar(j, x, y);
    const c = this.de(j).cuadros[k];
    if (!c) this.decir(j, [this.reglas.marcos[k][0]]);
    else this.contar(j, [this.reglas.marcos[k][1]], () => this.enviar(j, { fase: 'cuadro', k, sp: c.sp, n: c.n, ent: c.ent, ...(c.shiny ? { shiny: true } : {}) }));
    return true;
  }

  // ------------------------------------------------------------ la recepción

  recepcion(j, amigos = false) {
    const R = this.reglas.recepcion, c = this.de(j), menu = () => this.menu(j, amigos);
    if (c.debe) return this.darPremio(j);
    if (!c.tubo) {
      c.tubo = true;
      this.juego.hallazgos.guardar(j);
      return this.contar(j, [R.tubo[0], `¡${j.nombre} obtuvo el TUBO!\nAhí se guardan los POKéCUBOS.`, R.tubo[1]], menu, { fan: [1, FANFARRIA] });
    }
    return this.contar(j, amigos ? R.amigos : R.hola, menu);
  }

  menu(j, amigos) {
    const R = this.reglas.recepcion;
    this.elegir(j, amigos ? R.entrar : R.quieres, ['PARTICIPAR', 'INFORMACIÓN', 'SALIR'], (k) => {
      if (k === 1) return this.informar(j, amigos);
      if (k !== 0) return this.decir(j, R.adios);
      return amigos ? this.categoria(j, null) : this.elegir(j, R.nivel, [...RANGOS.map((r) => `NIVEL ${r}`), 'SALIR'], (r) => (r < 0 || r >= RANGOS.length ? this.decir(j, R.adios) : this.categoria(j, r)));
    });
  }

  informar(j, amigos) {
    const R = this.reglas.recepcion;
    this.elegir(j, R.que, ['¿QUÉ SON?', 'CATEGORÍAS', 'NIVELES', 'VOLVER'], (k) => (R.info[k] ? this.contar(j, R.info[k], () => this.informar(j, amigos)) : this.menu(j, amigos)));
  }

  categoria(j, rango) {
    const R = this.reglas.recepcion;
    this.elegir(j, R.cual, [...CATEGORIAS, 'SALIR'], (k) => (k < 0 || k >= CATEGORIAS.length ? this.decir(j, R.adios) : this.conQuien(j, rango, k)));
  }

  conQuien(j, rango, k) {
    const R = this.reglas.recepcion, equipo = [...j.equipo], otro = () => this.conQuien(j, rango, k);
    this.elegir(j, R.quien, [...equipo.map((s) => `${this.nombre(s)} Nv.${s.nivel}`), 'NO'], (i) => {
      const s = equipo[i];
      if (!s) return this.decir(j, R.adios);
      if (!j.equipo.includes(s)) return undefined; // cambió su equipo mientras lo pensaba
      if (s.ps === 0) return this.contar(j, R.debil, otro);
      const gano = cintas(s)[k];
      if (rango !== null && gano < rango) return this.contar(j, R.noPuede, otro);
      if (rango !== null && gano > rango) return this.preguntar(j, R.otraVez, () => this.apuntar(j, s, rango, k), otro);
      return this.apuntar(j, s, rango, k);
    });
  }

  apuntar(j, s, rango, k) {
    if (!j.equipo.includes(s) || j.concurso) return;
    if (rango !== null) { this.contar(j, this.reglas.recepcion.listo, () => this.empezar([{ j, s }], rango, k)); return; }
    const mapa = j.mapa, abrio = this.salas.entrar(`${mapa}:${k}`, j, { s });
    const sala = this.salas.de(j);
    if (sala) { sala.k = k; this.salas.cambia(sala); }
    if (abrio) for (const o of this.juego.jugadores.values()) if (o !== j) this.juego.aviso(o, `${j.nombre} espera rivales para un CONCURSO de ${CATEGORIAS[k]} en CIUDAD CALAGUA.`);
  }

  conAmigos(sala) {
    const gente = sala.gente.filter(({ j, s }) => this.juego.jugadores.get(j.id) === j && j.equipo.includes(s) && !j.pelea && !j.concurso);
    if (!gente.length) return;
    // los que faltan los pone la casa, a la altura del mejor
    const mejor = Math.max(...gente.map(({ s }) => primeraVotacion(sala.k, condicion(s).slice(0, 5), condicion(s)[5], this.panuelos.indexOf(s.objeto))));
    this.empezar(gente, null, sala.k, mejor < 80 ? 0 : mejor < 180 ? 1 : mejor < 350 ? 2 : 3);
  }

  // ------------------------------------------------------------ la función

  empezar(gente, rango, k, nivel = rango) {
    if (gente.some(({ j, s }) => j.concurso || j.pelea || !j.equipo.includes(s))) return;
    const casa = this.reglas.rivales.filter((r) => r.r === nivel && r.k.includes(k)), rivales = [];
    while (rivales.length < 4 - gente.length) rivales.push(casa.splice(this.azar(casa.length), 1)[0]);
    const participantes = [
      ...rivales.map((r) => ({ n: r.n, ent: r.ent, sp: r.sp, movs: r.movs, c: r.c, l: r.l, nivel })),
      ...gente.map(({ j, s }) => ({ n: this.nombre(s), ent: j.nombre, sp: s.especie, shiny: s.shiny === true, movs: s.movimientos, c: condicion(s).slice(0, 5), l: condicion(s)[5], panuelo: this.panuelos.indexOf(s.objeto) })),
    ];
    const ex = new Exhibicion({ k, participantes, reglas: this.reglas, nombreMov: (m) => this.datos.nombreMov(m).toUpperCase(), azar: this.azar });
    const c = { k, rango, ex, gente: new Map(gente.map((q, n) => [rivales.length + n, q])), elige: new Map(), reloj: null, fin: null };
    this.vivos.add(c);
    const P = this.reglas.presenta, mayor = Math.max(1, ...ex.p.map((q) => q.r1));
    const entran = ex.p.map((q, i) => P.entrada.replace('{B}', String(i + 1)).replace('{C}', q.n).replace('{A}', q.ent));
    for (const [yo, { j, s }] of c.gente) {
      j.concurso = c;
      this.de(j).fue = true;
      this.enviar(j, {
        fase: 'empieza', k, rango, yo, p: ex.p.map((q) => ({ n: q.n, ent: q.ent, sp: q.sp, ...(q.shiny ? { shiny: true } : {}) })), entran, votar: P.votar, votando: P.votando, exhibir: P.exhibir,
        votos: ex.p.map((q) => Math.max(1, Math.round((q.r1 / mayor) * 8))), orden: ex.orden, turno: 0, movs: this.movsDe(s), piensa: this.programar(c, entran.length + 3),
      });
      this.juego.log?.(`${j.nombre} entra al CONCURSO de ${CATEGORIAS[k]} ${rango === null ? 'con amigos' : `nivel ${RANGOS[rango]}`}`);
    }
  }

  // Los movimientos de un POKéMON como se ven en un concurso
  movsDe(s) {
    const { movs, efectos } = this.reglas, empieza = (m) => movs[m]?.[2] ?? 0;
    return s.movimientos.map((m) => {
      const [e, k] = movs[m] ?? [0, 0], siguen = s.movimientos.filter((o) => empieza(m) && (movs[o] ?? []).slice(3).includes(empieza(m)));
      return { id: m, n: this.datos.nombreMov(m), k, a: efectos[e].a, s: efectos[e].s, d: efectos[e].d, combo: siguen.map((o) => this.datos.nombreMov(o)) };
    });
  }

  // El reloj del turno: tras ver los pasos, a pensar. Devuelve los ms que se dan para elegir
  programar(c, pasos) {
    clearTimeout(c.reloj);
    const piensa = c.gente.size > 1 ? PIENSA_MS : SOLO_MS;
    c.reloj = setTimeout(() => this.turno(c), piensa + pasos * PASO_MS);
    c.reloj.unref?.();
    return piensa;
  }

  turno(c) {
    clearTimeout(c.reloj);
    if (c.fin || !this.vivos.has(c)) return;
    const elecciones = c.ex.p.map((q, i) => (c.elige.has(i) ? c.elige.get(i) : c.ex.elige(i))), pasos = c.ex.jugar(elecciones);
    c.elige.clear();
    const comun = { pasos, totales: c.ex.p.map((q) => q.total), orden: c.ex.orden, turno: c.ex.turno };
    if (!c.ex.acabo) {
      const piensa = this.programar(c, pasos.length);
      for (const [yo, { j }] of c.gente) this.enviar(j, { fase: 'turno', ...comun, puede: c.ex.puede(yo), piensa });
      if ([...c.gente.keys()].every((yo) => !c.ex.puede(yo))) this.esperarTurno(c, pasos.length); // nadie tiene nada que elegir
      return;
    }
    const r = c.ex.resultado(), g = c.ex.p[r[0].i], P = this.reglas.presenta;
    c.fin = r;
    this.vivos.delete(c);
    const gana = P.gana.replace('{B}', String(g.i + 1)).replace('{C}', g.n).replace('{A}', g.ent);
    for (const [yo, { j, s }] of c.gente) {
      const puesto = r.findIndex((q) => q.i === yo);
      this.anotar(j, s, c, puesto, r[puesto].total);
      this.enviar(j, { fase: 'fin', ...comun, acaba: P.acaba, gracias: P.gracias, gana, resultado: r });
    }
  }

  esperarTurno(c, pasos) {
    clearTimeout(c.reloj);
    c.reloj = setTimeout(() => this.turno(c), 1000 + pasos * 900);
    c.reloj.unref?.();
  }

  // Lo que se lleva cada quien, ya guardado: la CINTA de ese nivel y, en EXPERTO, el premio que recoge al cerrar
  anotar(j, s, c, puesto, puntos) {
    j.premioConcurso = null;
    if (c.rango === null || puesto !== 0) return;
    const ci = [...cintas(s)], cinta = ci[c.k] <= c.rango, de = this.de(j);
    if (cinta) ci[c.k] = c.rango + 1;
    if (c.rango === RANGOS.length - 1) de.debe++;
    const n = cinta ? this.poner(j, s, { ci }) : s;
    this.juego.hallazgos.guardar(j);
    j.premioConcurso = { s: n, k: c.k, cinta, retrato: c.rango === RANGOS.length - 1 && puntos >= PARA_EL_RETRATO };
    if (cinta) this.juego.difundir({ t: 'aviso', texto: `¡${j.nombre} y su ${this.nombre(s)} ganaron el CONCURSO de ${CATEGORIAS[c.k]}, nivel ${RANGOS[c.rango]}!` }, j);
  }

  // Cerró la ventana al final: el premio y, quizá, el pintor
  cerrar(j) {
    const p = j.premioConcurso;
    if (j.concurso && !j.concurso.fin) return this.abandonar(j);
    j.concurso = null;
    j.premioConcurso = null;
    this.enviar(j, { fase: 'nada' });
    if (!p) return undefined;
    const R = this.reglas.recepcion, algo = p.cinta || this.de(j).debe > 0;
    const textos = [algo ? R.premio[0] : R.premio[0].split('\f')[0], ...(p.cinta && p.s ? [`¡${j.nombre} recibió la CINTA de ${CATEGORIAS[p.k]}!`, `${j.nombre} le puso la CINTA\na ${this.nombre(p.s)}.`] : [])];
    const sigue = () => (p.retrato && p.s ? this.pintor(j, p) : undefined);
    if (this.de(j).debe) return this.darPremio(j, textos, sigue);
    return this.contar(j, textos, sigue, p.cinta ? { fan: [1, FANFARRIA] } : {});
  }

  darPremio(j, antes = this.reglas.recepcion.premio, sigue = () => {}) {
    const c = this.de(j), obj = this.datos.idObj(PREMIO), cabe = this.juego.mochila.cabe(j, obj, c.debe);
    if (!cabe) return this.contar(j, [...antes, ...this.reglas.recepcion.lleno], sigue);
    const n = c.debe;
    c.debe = 0;
    this.juego.mochila.sumar(j, obj, n);
    this.juego.hallazgos.guardar(j);
    this.juego.mochila.enviar(j, '');
    return this.contar(j, [...antes, `¡${j.nombre} obtuvo ${this.juego.hallazgos.llama(obj, n)}!`], sigue, { fan: [antes.length, FANFARRIA] });
  }

  abandonar(j) {
    this.salas.salir(j);
    const c = j.concurso;
    j.concurso = null;
    if (c && !c.fin) {
      for (const [yo, q] of [...c.gente]) if (q.j === j) c.gente.delete(yo); // sigue solo: lo lleva la casa
      if (!c.gente.size) { clearTimeout(c.reloj); this.vivos.delete(c); } else this.siYa(c);
    }
    return this.enviar(j, { fase: 'nada' });
  }

  siYa(c) { if ([...c.gente.keys()].every((yo) => c.elige.has(yo) || !c.ex.puede(yo))) this.turno(c); }

  alSalir(j) { if (j.concurso || this.salas.de(j)) this.abandonar(j); }
  cerrarTodo() { this.salas.cerrar(); for (const c of this.vivos) clearTimeout(c.reloj); this.vivos.clear(); }

  // ------------------------------------------------------------ el pintor, el museo y el CLUB de FANS

  pintor(j, { s, k }) {
    const P = this.reglas.pintor, c = this.de(j);
    const lleva = () => {
      const [a, retratos] = [cintas(s), cintas(s)[5]], cinta = !retratos && j.equipo.includes(s);
      c.cuadros[k] = { sp: s.especie, n: this.nombre(s), ent: j.nombre, ...(s.shiny ? { shiny: true } : {}) };
      if (cinta) this.poner(j, s, { ci: [...a.slice(0, 5), 1] }); else this.juego.hallazgos.guardar(j);
      if (!cinta) return this.decir(j, P.si);
      return this.decir(j, [...P.si, P.cinta[0], P.cinta[1], `${j.nombre} le puso la CINTA\na ${this.nombre(s)}.`, P.cinta[3]], { fan: [P.si.length + 1, FANFARRIA] });
    };
    this.contar(j, P.retrato.slice(0, 1), () => this.preguntar(j, P.retrato.slice(1), lleva, () => this.preguntar(j, P.no.slice(0, 1), lleva, () => this.decir(j, P.no.slice(1)))));
  }

  director(j) {
    const M = this.reglas.museo, c = this.de(j), n = c.cuadros.filter(Boolean).length;
    if (c.smeargle) return this.decir(j, M.ya);
    if (n < 5) return this.decir(j, n ? M.uno : M.nada);
    return this.contar(j, [...M.todos, ...M.regalo], () => {
      if (c.smeargle || !this.juego.historiaDe(j)?.darPokemon(j, ...SMEARGLE)) return;
      c.smeargle = true;
      const adorno = this.juego.bases?.dar(j, CRISTAL); // para su BASE SECRETA, como en el juego
      this.juego.hallazgos.guardar(j);
      this.decir(j, [`¡${j.nombre} recibió un ${this.datos.nombreEspecie(SMEARGLE[0])}!`, ...(adorno ? [`Y también un ${this.juego.bases.nombre(CRISTAL)} para tu BASE SECRETA.`] : [])], { fan: [0, FANFARRIA] });
    });
  }

  fans(j) {
    const F = this.reglas.fans, c = this.de(j), s = j.equipo[0];
    if (!c.fue) { const hola = c.presi ? F.espera : F.antes; c.presi = true; this.juego.hallazgos.guardar(j); return this.decir(j, hola); }
    if (c.fans === 31) return this.decir(j, F.nada);
    const k = s ? condicion(s).slice(0, 5).findIndex((v, i) => v >= PARA_EL_PANUELO && !(c.fans & (1 << i))) : -1, antes = [...(c.miro ? F.otra : F.hola), ...F.mira];
    c.miro = true;
    if (k < 0) { this.juego.hallazgos.guardar(j); return this.decir(j, [...antes, ...F.mal]); }
    const obj = this.panuelos[k];
    if (!this.juego.mochila.cabe(j, obj, 1)) return this.decir(j, [...antes, ...F.lleno]);
    c.fans |= 1 << k;
    this.juego.mochila.sumar(j, obj, 1);
    this.juego.hallazgos.guardar(j);
    this.juego.mochila.enviar(j, '');
    const [bien, ...luego] = F.da[k];
    return this.decir(j, [...antes, bien.replace('…', this.nombre(s)), `¡${j.nombre} obtuvo ${this.juego.hallazgos.llama(obj)}!`, ...luego], { fan: [antes.length + 1, FANFARRIA] });
  }

  // ------------------------------------------------------------ los POKéCUBOS

  // Uno nuevo al TUBO (false si ya no cabe)
  guardarCubo(j, cubo) {
    const c = this.de(j);
    if (c.cubos.length >= MAX_CUBOS) return false;
    c.cubos.push(cubo);
    this.juego.hallazgos.guardar(j);
    return true;
  }

  enviarCubos(j, extra = {}) { this.juego.enviar(j, { t: 'cubos', cubos: this.activa(j) ? this.de(j).cubos : [], ...extra }); }

  dar(j, i, n) {
    const c = this.de(j), s = j.equipo[i], cubo = c.cubos[n];
    if (!s || !cubo) return this.enviarCubos(j);
    const cc = comer(condicion(s), s.naturaleza, cubo);
    if (!cc) return this.enviarCubos(j, { i, dice: `${this.nombre(s)} ya no quiere comer más POKéCUBOS: su brillo está al máximo.` });
    c.cubos.splice(n, 1);
    this.poner(j, s, { cc });
    return this.enviarCubos(j, { i, dice: `¡${this.nombre(s)} se comió el POKéCUBO ${colorCubo(cubo).nombre}!` });
  }

  // ------------------------------------------------------------ mensajes

  mensaje(j, m) {
    if (!this.activa(j)) return undefined;
    const c = j.concurso;
    if (m.accion === 'cubos') return this.enviarCubos(j);
    if (m.accion === 'cerrar') return this.cerrar(j);
    if (m.accion === 'salir') return this.abandonar(j);
    if (m.accion === 'ya') return this.salas.ya(j);
    if (m.accion === 'elige') {
      if (!c || c.fin || m.turno !== c.ex.turno || m.turno >= TURNOS) return undefined;
      const yo = [...c.gente].find(([, q]) => q.j === j)?.[0];
      if (yo === undefined || !c.ex.puede(yo) || !esEntero(m.m, 0, c.ex.p[yo].movs.length - 1)) return undefined;
      c.elige.set(yo, m.m);
      return this.siYa(c);
    }
    if (c || j.pelea || j.trato || !esEntero(m.c, 0, MAX_CUBOS - 1)) return undefined;
    if (m.accion === 'dar' && esEntero(m.i, 0, 5)) return this.dar(j, m.i, m.c);
    if (m.accion === 'tirar') { this.de(j).cubos.splice(m.c, 1); this.juego.hallazgos.guardar(j); return this.enviarCubos(j); }
    return undefined;
  }
}
