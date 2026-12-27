// La gente que hace algo más que regalar: quien te CAMBIA un POKéMON por otro, quien REVIVE los FÓSILES, la LOTERÍA POKéMON
// y el INSPECTOR de los MOTES. Lo que dicen y sus tablas salen de la ROM (herramientas/oficios.mjs -> datos/hallazgos.json,
// como un regalo más: hallazgos.mjs te lleva hasta aquí). También los MOTES y el EO (entrenador original) de los POKéMON:
//   set.mote  cómo lo llamas (sin él, el nombre de su especie). Nadie te lo pregunta: se cambia en la ventana del equipo
//   set.eo    quién lo tenía antes de llegar a ti por un intercambio. A esos no se les cambia el mote y ganan 1,5 veces la experiencia
//   navegador -> servidor   { t: 'mote', i, mote } ('' se lo quita)
//   servidor -> navegador   { t: 'mote_pide', i } abre la ventana del equipo en ese POKéMON
import { MAX_EQUIPO, validarEquipo, curvaDe } from './combate/pokemon.mjs';
import { expParaNivel } from '../publico/crecimiento.js';
import { limpiarMote } from '../publico/reglas.js';
import { movsPorNivel, MAX_CAJA } from './historia.mjs';
import { AMULETO } from './shiny.mjs';

const FANFARRIA = { objeto: 370, poke: 370, cambio: 370 };
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const llano = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
const CIFRAS = 5;

// ---------------------------------------------------------------- de quién es cada POKéMON

const esSuyo = (eo, j) => [j.nombre, j.cuenta?.nombre, j.cuenta?.origen].some((n) => n && llano(n) === llano(eo));

// Un POKéMON de `de` que se va por un intercambio, y uno que le llega a `a` (si era suyo, vuelve a serlo del todo)
export const alIrse = (s, de) => (s.eo ? { ...s } : { ...s, eo: de.nombre });
export function alVolver(s, a) {
  const n = { ...s };
  if (n.eo && esSuyo(n.eo, a)) delete n.eo;
  return n;
}

// El Nº ID de un entrenador: siempre el mismo para el mismo nombre, de 00000 a 99999
export function numeroId(nombre) {
  let h = 2166136261;
  for (const c of llano(nombre)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
  return String((h >>> 0) % 10 ** CIFRAS).padStart(CIFRAS, '0');
}

// Cuántas cifras del final coinciden
export function aciertos(a, b) {
  let n = 0;
  while (n < CIFRAS && a[CIFRAS - 1 - n] === b[CIFRAS - 1 - n]) n++;
  return n;
}

export class Oficios {
  constructor(juego, datos) {
    this.juego = juego;
    this.datos = datos;
  }

  tiene(r) { return Boolean(r?.cambio || r?.fosiles || r?.loteria || r?.motes); }

  nombre(s) { return s.mote || this.datos.nombreEspecie(s.especie); }

  decir(j, textos, extra) { this.juego.entrenadores.dialogo(j, textos, extra); }

  // Una pregunta con sus opciones; `e` es lo que hace falta para seguir (vuelve por Hallazgos.seguir)
  preguntar(j, textos, opciones, e) {
    this.decir(j, textos, { opciones, seguir: true });
    this.juego.hallazgos.esperar(j, { tipo: 'regalo', ...e });
  }

  deEquipo(j) { return [...j.equipo.map((s) => `${this.nombre(s)} Nv.${s.nivel}${s.shiny ? ' ★' : ''}`), 'NO']; }

  // Los fósiles que llevas y sirven: { sueltos: [[objeto, especie]], mitades: [objeto] }
  fosilesDe(j, { sueltos, pares }) {
    const lleva = (o) => j.mochila.get(o) > 0;
    return { sueltos: sueltos.filter(([o]) => lleva(o)), mitades: [...new Set(pares.flatMap(([a, b]) => [a, b]))].filter(lleva) };
  }

  hablar(j, clave, r) {
    const e = { clave, r, oficio: 'empieza' };
    if (!r.fosiles) return this.preguntar(j, r.antes, ['SÍ', 'NO'], e);
    const f = this.fosilesDe(j, r.fosiles);
    if (!f.sueltos.length && !f.mitades.length) return this.decir(j, r.antes);
    return this.preguntar(j, [...r.antes, ...r.oferta], ['SÍ', 'NO'], e);
  }

  seguir(j, m, e) {
    const { r, oficio } = e, i = m.opcion;
    if (oficio === 'empieza') {
      if (i !== 0) return this.decir(j, r.no);
      if (r.cambio) return this.preguntar(j, ['¿Qué POKéMON le das?'], this.deEquipo(j), { ...e, oficio: 'cual', equipo: [...j.equipo] });
      if (r.fosiles) return this.elegirFosil(j, e);
      return r.loteria ? this.sortear(j, e) : this.preguntar(j, r.luego, this.deEquipo(j), { ...e, oficio: 'mote', equipo: [...j.equipo] });
    }
    if (oficio === 'fosil' || oficio === 'mitad') return this.conFosil(j, e, e.lista[i]);
    const s = e.equipo?.[i];
    if (!s) return this.decir(j, r.no);
    if (j.equipo[i] !== s) return undefined; // cambió el equipo mientras lo pensaba
    return oficio === 'cual' ? this.cambiar(j, e, i, s) : this.renombrar(j, i, s);
  }

  // ------------------------------------------------------------ los intercambios

  cambiar(j, { clave, r }, i, s) {
    const c = r.cambio, e = this.datos.especie(c.da);
    if (s.especie !== c.pide) return this.decir(j, r.otro);
    if (j.hallazgos.has(clave) || !e || j.pelea || j.trato) return undefined;
    if (s.objeto && !this.juego.mochila.cabe(j, s.objeto, 1)) return this.decir(j, ['Quítale antes lo que lleva: no te cabe en la MOCHILA.']);
    const [ps, at, df, ve, ae, de] = c.ivs, mote = limpiarMote(c.mote), suNombre = this.datos.nombreEspecie(c.da);
    const v = validarEquipo(this.datos, [{
      especie: c.da, nivel: s.nivel, exp: expParaNivel(curvaDe(e), s.nivel), movimientos: movsPorNivel(this.datos, c.da, s.nivel), habilidad: e.h[c.habilidad] ? c.habilidad : 0,
      objeto: this.datos.equipablesSet.has(c.objeto) ? c.objeto : 0, tera: e.t[0], naturaleza: c.naturaleza, ivs: [ps, at, df, ae, de, ve], evs: [0, 0, 0, 0, 0, 0],
      eo: c.eo, ...(mote && llano(mote) !== llano(suNombre) ? { mote } : {}),
    }]);
    if (v.error) return undefined;
    if (s.objeto) this.juego.mochila.sumar(j, s.objeto, 1); // lo que llevaba se queda contigo
    const dado = this.nombre(s), [nuevo] = v.equipo;
    j.equipo = j.equipo.map((x, k) => (k === i ? nuevo : x));
    j.hallazgos.add(clave);
    this.guardar(j, [c.da]);
    this.decir(j, [`${j.nombre} cambió a ${dado}\npor ${suNombre}.`, ...r.luego], { fan: [0, FANFARRIA.cambio] });
    return this.juego.log?.(`${j.nombre} cambió ${this.datos.nombreEspecie(s.especie)} por ${suNombre} (${clave})`);
  }

  // Guarda y le manda su equipo y su mochila
  guardar(j, especies = []) {
    this.juego.hallazgos.guardar(j);
    this.juego.historiaDe(j)?.guardarEquipo(j);
    if (especies.length) this.juego.social.atrapar(j, especies);
    this.juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo, desde: 'historia', caja: j.caja });
    this.juego.mochila.enviar(j, '');
    this.juego.mo?.enviar?.(j);
  }

  // ------------------------------------------------------------ los fósiles

  elegirFosil(j, e) {
    const f = this.fosilesDe(j, e.r.fosiles), lista = [...f.sueltos.map(([o]) => o), ...f.mitades];
    return this.preguntar(j, ['¿Qué FÓSIL le das?'], [...lista.map((o) => this.juego.mochila.nombre(o)), 'NO'], { ...e, oficio: 'fosil', lista });
  }

  conFosil(j, e, obj) {
    const { r, uno } = e, { sueltos, pares, nivel } = r.fosiles;
    if (!obj) return this.decir(j, r.no);
    const solo = sueltos.find(([o]) => o === obj);
    if (!uno && !solo) { // los de GALAR van de dos en dos: una mitad de arriba y una de abajo
      const lista = pares.filter((p) => p.slice(0, 2).includes(obj)).map(([a, b]) => (a === obj ? b : a)).filter((o) => j.mochila.get(o) > 0);
      if (!lista.length) return this.decir(j, r.otro.map((t) => t.split('\f')[0]));
      return this.preguntar(j, r.otro, [...lista.map((o) => this.juego.mochila.nombre(o)), 'NO'], { ...e, oficio: 'mitad', uno: obj, lista });
    }
    const gasta = uno ? [uno, obj] : [obj], sp = uno ? pares.find((p) => gasta.every((o) => p.slice(0, 2).includes(o)))?.[2] : solo[1];
    if (!sp || !gasta.every((o) => j.mochila.get(o) > 0)) return undefined;
    if (j.equipo.length >= MAX_EQUIPO && (j.caja ?? []).length >= MAX_CAJA) return this.decir(j, ['¡No queda sitio para más POKéMON!\f¡Las CAJAS POKéMON están llenas!']);
    if (!this.juego.historiaDe(j)?.darPokemon(j, sp, nivel)) return undefined;
    for (const o of gasta) this.juego.mochila.quitar(j, o, 1);
    this.guardar(j);
    const que = gasta.map((o) => this.juego.mochila.nombre(o)).join(' y el '), quien = this.datos.nombreEspecie(sp);
    const textos = r.luego.map((t) => t.replaceAll('{OBJETO}', que).replaceAll('{POKEMON}', quien));
    this.decir(j, textos, { fan: [textos.length - 1, FANFARRIA.poke] });
    return this.juego.log?.(`${j.nombre} revivió a ${quien} con ${que} (${e.clave})`);
  }

  // ------------------------------------------------------------ la lotería: el Nº ID de cada POKéMON es el de su EO

  sortear(j, { clave, r }) {
    const { premios, nada, adios } = r.loteria, numero = this.numero ?? String(Math.floor(Math.random() * 10 ** CIFRAS)).padStart(CIFRAS, '0');
    if (this.juego.hallazgos.yaHoy(j, clave)) return this.decir(j, r.ya);
    const ids = [...j.equipo, ...(j.caja ?? [])].map((s) => numeroId(s.eo ?? j.cuenta?.origen ?? j.nombre));
    const n = Math.max(0, ...ids.map((id) => aciertos(numero, id))), premio = premios[n - 2];
    const dichos = r.luego.map((t) => t.replaceAll('{NUMERO}', numero)), obj = premio && (premio.gordo ? this.datos.idObj(AMULETO) : premio.obj);
    const tuyo = `(Tu Nº ID es el ${numeroId(j.cuenta?.origen ?? j.nombre)}. El de un POKéMON\nintercambiado es el de su primer dueño.)`;
    this.juego.hallazgos.marcarHoy(j, clave);
    if (!obj) { this.juego.hallazgos.guardar(j); return this.decir(j, [...dichos, tuyo, ...nada]); }
    const cabe = this.juego.mochila.cabe(j, obj, 1);
    if (cabe) this.juego.mochila.sumar(j, obj, 1);
    this.juego.hallazgos.guardar(j);
    this.juego.mochila.enviar(j, '');
    const gana = premio.textos.map((t) => t.replaceAll('{PREMIO}', this.juego.mochila.nombre(obj)));
    this.decir(j, [...dichos, ...gana, ...(cabe ? [] : ['Pero no te cabe en la MOCHILA…']), ...adios], { fan: [dichos.length + gana.length - 1, FANFARRIA.objeto] });
    return this.juego.log?.(`${j.nombre} acertó ${n} cifras en la LOTERÍA: ${this.juego.mochila.nombre(obj)}`);
  }

  // ------------------------------------------------------------ los motes

  noSePuede(j, s) {
    return s.eo ? `${this.nombre(s)} es de ${s.eo}: solo su primer dueño le puede cambiar el mote.` : null;
  }

  // El INSPECTOR: ya elegiste cuál; se escribe en la ventana del equipo
  renombrar(j, i, s) {
    const no = this.noSePuede(j, s);
    if (no) return this.decir(j, [no]);
    return this.juego.enviar(j, { t: 'mote_pide', i });
  }

  mensaje(j, m) {
    const s = esEntero(m.i, 0, MAX_EQUIPO - 1) ? j.equipo[m.i] : null, mal = (texto) => this.juego.enviar(j, { t: 'equipo_error', texto, equipo: j.equipo });
    if (!this.datos || !s || typeof m.mote !== 'string') return undefined;
    if (j.pelea || j.trato) return mal('Ahora no puedes cambiarle el mote.');
    const no = this.noSePuede(j, s), mote = limpiarMote(m.mote);
    if (no) return mal(no);
    if (m.mote.trim() && !mote) return mal('Ese mote no se puede usar: letras, números y espacios, 12 como mucho.');
    const { mote: _, ...limpio } = s, suNombre = this.datos.nombreEspecie(s.especie);
    const n = mote && llano(mote) !== llano(suNombre) ? { ...limpio, mote } : limpio;
    j.equipo = j.equipo.map((x, k) => (k === m.i ? n : x));
    this.juego.historiaDe(j)?.guardarEquipo(j);
    this.juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo, desde: 'mote' });
    return this.juego.enviar(j, { t: 'aviso', texto: n.mote ? `Ahora tu ${suNombre} se llama ${n.mote}.` : `Tu ${suNombre} ya no tiene mote.` });
  }
}
