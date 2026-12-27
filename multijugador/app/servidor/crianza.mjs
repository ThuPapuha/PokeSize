// La GUARDERÍA: dejas dos POKéMON y, si se llevan bien, con los pasos aparecen HUEVOS que se abren caminando. Como dice
// la ROM, se gestiona desde el PC (en la página, desde la Caja de tu equipo). Va en la cuenta:
//   cuenta.guarderia = { padres: [set | null, set | null], pasos, huevos: [{ set, faltan, total }] }
// Las reglas son las de los juegos: se juntan un macho y una hembra del mismo grupo huevo (o cualquiera con DITTO); la cría
// es la primera de la línea de la madre, al nivel 1; hereda 3 IV (5 con LAZO DESTINO), la naturaleza de quien lleve una
// PIEDRA ETERNA y casi siempre la habilidad de la madre. No hereda movimientos: aquí solo se tienen los que se aprenden
// por nivel o con una MT.
//   navegador -> servidor   { t: 'guarderia', accion: 'abrir' | 'dejar' (de: 'equipo' | 'caja', i) | 'sacar' (k) }
//   servidor -> navegador   { t: 'guarderia', abrir?, padres, huevos: [{ faltan, total }], texto, max };  { t: 'huevo', a, nuevo, shiny?, caja? }
import { Azar, validarEquipo, curvaDe, generoDe, sinSalud, MAX_EQUIPO } from './combate/pokemon.mjs';
import { movsPorNivel, MAX_CAJA } from './historia.mjs';
import { PIEDRA_ETERNA } from './evoluciones.mjs';
import { NUM_NATURALEZAS, expParaNivel } from '../publico/crecimiento.js';

export const MAX_HUEVOS = 5;
export const PASOS_INTENTO = 256; // cada cuántos pasos puede aparecer un huevo
export const PASOS_CICLO = 128;
const DITTO = 13, NINGUNO = 15; // EGG_GROUP_DITTO y EGG_GROUP_NO_EGGS_DISCOVERED
const LAZO = 'Destiny Knot', AMULETO_OVAL = 'Oval Charm';
const CALOR = ['Flame Body', 'Magma Armor']; // con uno así en el equipo, se abren en la mitad de pasos
const PAREJA = { 29: 32, 32: 29, 313: 314, 314: 313 }; // NIDORAN y VOLBEAT/ILLUMISE: la cría puede ser cualquiera de los dos
const CRIA = { 490: 489 }; // de MANAPHY nace PHIONE
const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

// De quién evoluciona cada especie: Map(especie -> la anterior)
export function previas(datos) {
  const r = new Map();
  datos?.especies.forEach((e, i) => { for (const [, , a] of e?.ev ?? []) if (!r.has(a)) r.set(a, i); });
  return r;
}

export class Crianza {
  constructor(juego, datos, { azar = new Azar() } = {}) {
    Object.assign(this, { juego, datos, azar });
    this.previa = previas(datos);
    this.porNum = new Map(); // la primera especie de cada número (las formas que no traen grupo usan el suyo)
    datos?.especies.forEach((e, i) => { if (e?.hu && !this.porNum.has(e.num)) this.porNum.set(e.num, i); });
  }

  hayDatos() { return this.porNum.size > 0; }

  // Lo de la cuenta de j, revisado una vez al entrar (null de invitado)
  de(j) {
    if (!this.juego.historiaDe(j)?.activa(j)) return null;
    if (j.guarderia) return j.guarderia;
    const g = j.cuenta.guarderia ?? {}, set = (s) => (s && this.datos.especie(s.especie) ? s : null);
    j.guarderia = j.cuenta.guarderia = {
      padres: [set(g.padres?.[0]), set(g.padres?.[1])], pasos: entero(g.pasos, 0, 1e9) ? g.pasos : 0,
      huevos: (Array.isArray(g.huevos) ? g.huevos : []).filter((h) => set(h?.set) && entero(h.total, 1, 1e6) && entero(h.faltan, 0, h.total)).slice(0, MAX_HUEVOS),
    };
    return j.guarderia;
  }

  huevoDe(sp) { const e = this.datos.especie(sp); return e?.hu ?? this.datos.especie(this.porNum.get(e?.num))?.hu ?? [20, NINGUNO, NINGUNO]; }
  grupos(sp) { return this.huevoDe(sp).slice(1); }
  esDitto(sp) { return this.grupos(sp).includes(DITTO); }
  genero(s) { return generoDe(this.datos.especie(s.especie), s); }

  // Qué tan bien se llevan: 0 (nunca habrá huevo), 20 o 50 (% cada PASOS_INTENTO pasos)
  afinidad(a, b) {
    if (!a || !b || [a, b].some((s) => this.grupos(s.especie).includes(NINGUNO))) return 0;
    const da = this.esDitto(a.especie), db = this.esDitto(b.especie);
    if (da || db) return da && db ? 0 : 20;
    const g = [this.genero(a), this.genero(b)];
    if (!(g.includes('♂') && g.includes('♀')) || !this.grupos(a.especie).some((x) => this.grupos(b.especie).includes(x))) return 0;
    return this.datos.especie(a.especie).num === this.datos.especie(b.especie).num ? 50 : 20;
  }

  // El primero de la línea (de los que se pueden tener)
  primero(sp) {
    let r = sp;
    for (let k = 0, p = sp; k < 4 && this.previa.has(p); k++) { p = this.previa.get(p); if (this.datos.especie(p)?.sel) r = p; }
    return r;
  }

  // La cría de esa pareja: un set al nivel 1
  cria(j, a, b) {
    const { azar, datos } = this, padres = [a, b], lleva = (en) => padres.filter((s) => s.objeto && s.objeto === datos.idObj(en));
    const madre = this.esDitto(a.especie) ? b : this.esDitto(b.especie) ? a : this.genero(a) === '♀' ? a : b;
    let sp = this.primero(madre.especie);
    const cambio = PAREJA[datos.especie(sp).num] ?? CRIA[datos.especie(sp).num];
    if (cambio && (CRIA[datos.especie(sp).num] || azar.prob(50))) sp = this.porNum.get(cambio) ?? sp;
    const e = datos.especie(sp), ivs = Array.from({ length: 6 }, () => azar.entero(32)), cuales = [0, 1, 2, 3, 4, 5];
    for (let k = lleva(LAZO).length ? 5 : 3; k > 0; k--) { const [i] = cuales.splice(azar.entero(cuales.length), 1); ivs[i] = padres[azar.entero(2)].ivs[i]; }
    const eterna = lleva(PIEDRA_ETERNA);
    const oculta = madre.habilidad === 2, hereda = azar.prob(oculta ? 60 : 80) && e.h[madre.habilidad];
    const set = {
      especie: sp, nivel: 1, exp: expParaNivel(curvaDe(e), 1), movimientos: movsPorNivel(datos, sp, 1), habilidad: hereda ? madre.habilidad : e.h[1] && azar.prob(50) ? 1 : 0,
      objeto: 0, tera: e.t[0], naturaleza: eterna.length ? eterna[azar.entero(eterna.length)].naturaleza : azar.entero(NUM_NATURALEZAS), ivs, evs: [0, 0, 0, 0, 0, 0],
    };
    if (azar.entero(1e9) < this.juego.probShiny(j) * 1e9) set.shiny = true;
    const r = validarEquipo(datos, [set]);
    return r.error ? null : r.equipo[0];
  }

  // Después de cada paso por el mapa
  alPisar(j) {
    const g = this.hayDatos() ? this.de(j) : null;
    if (!g) return;
    if (g.padres[0] && g.padres[1] && ++g.pasos % PASOS_INTENTO === 0 && g.huevos.length < MAX_HUEVOS) this.intentar(j, g);
    if (!g.huevos.length) return;
    const paso = j.equipo.some((s) => CALOR.includes(this.datos.enHab(this.datos.especie(s.especie)?.h[s.habilidad]))) ? 2 : 1;
    for (const h of g.huevos) h.faltan = Math.max(0, h.faltan - paso);
    const listo = g.huevos.find((h) => h.faltan === 0);
    if (listo && !j.pelea && !j.trato) this.nacer(j, g, listo);
  }

  intentar(j, g) {
    let p = this.afinidad(...g.padres);
    if (p && j.mochila?.has(this.datos.idObj(AMULETO_OVAL))) p = p === 50 ? 80 : 40;
    if (!p || !this.azar.prob(p)) return;
    const set = this.cria(j, ...g.padres);
    if (!set) return;
    const total = Math.max(1, this.huevoDe(set.especie)[0]) * PASOS_CICLO;
    g.huevos.push({ set, faltan: total, total });
    this.juego.cuentas?.guardar();
    this.juego.enviar(j, { t: 'aviso', texto: '¡Apareció un HUEVO en la GUARDERÍA! Camina para que se abra.' });
    this.enviar(j);
  }

  // Alguien te da un HUEVO de esa especie (con lo suyo al azar). false: ya llevas todos los que caben
  regalar(j, sp) {
    const { datos, azar } = this, g = this.hayDatos() ? this.de(j) : null, e = datos.especie(sp);
    if (!g || !e || g.huevos.length >= MAX_HUEVOS) return false;
    const set = {
      especie: sp, nivel: 1, exp: expParaNivel(curvaDe(e), 1), movimientos: movsPorNivel(datos, sp, 1), habilidad: e.h[1] && azar.prob(50) ? 1 : 0, objeto: 0, tera: e.t[0],
      naturaleza: azar.entero(NUM_NATURALEZAS), ivs: Array.from({ length: 6 }, () => azar.entero(32)), evs: [0, 0, 0, 0, 0, 0], ...(azar.entero(1e9) < this.juego.probShiny(j) * 1e9 ? { shiny: true } : {}),
    }, r = validarEquipo(datos, [set]), total = Math.max(1, this.huevoDe(sp)[0]) * PASOS_CICLO;
    if (r.error) return false;
    g.huevos.push({ set: r.equipo[0], faltan: total, total });
    this.juego.cuentas?.guardar();
    this.enviar(j);
    return true;
  }

  nacer(j, g, h) {
    const aCaja = j.equipo.length >= MAX_EQUIPO;
    if (aCaja && (j.caja ?? []).length >= MAX_CAJA) {
      if (!h.aviso) this.juego.enviar(j, { t: 'aviso', texto: 'Un HUEVO se quiere abrir, pero tu equipo y tu caja están llenos.' });
      Object.defineProperty(h, 'aviso', { value: true, configurable: true }); // (no se guarda)
      return;
    }
    g.huevos.splice(g.huevos.indexOf(h), 1);
    const nombre = this.datos.nombreEspecie(h.set.especie);
    if (aCaja) j.caja = [...(j.caja ?? []), h.set]; else j.equipo = [...j.equipo, h.set];
    this.juego.historiaDe(j).guardarEquipo(j);
    this.juego.social?.atrapar(j, [h.set.especie]);
    this.juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo, desde: 'guarderia', caja: j.caja });
    this.juego.enviar(j, { t: 'huevo', a: h.set.especie, nuevo: nombre, ...(h.set.shiny ? { shiny: true } : {}), ...(aCaja ? { caja: true } : {}) });
    if (h.set.shiny) this.juego.difundir?.({ t: 'aviso', texto: `¡Del HUEVO de ${j.nombre} salió un ${nombre} shiny!` });
    this.enviar(j);
  }

  mensaje(j, m) {
    const g = this.de(j), error = (texto) => this.juego.error(j, 'guarderia', texto);
    if (!g) return error('La GUARDERÍA es de la historia (entra con tu cuenta).');
    if (!this.hayDatos()) return error('La GUARDERÍA todavía está cerrada.');
    if (m.accion === 'abrir') return this.enviar(j, true);
    if (j.pelea || j.trato) return error('Ahora no puedes usar la GUARDERÍA.');
    if (m.accion === 'dejar') {
      const k = g.padres.indexOf(null), lista = m.de === 'caja' ? j.caja ?? [] : j.equipo;
      if (k < 0) return error('La GUARDERÍA solo cuida a dos. Saca a uno primero.');
      if (!entero(m.i, 0, lista.length - 1)) return error('Ese POKéMON ya no está ahí.');
      if (m.de !== 'caja' && (j.equipo.length < 2 || !j.equipo.some((s, i) => i !== m.i && s.ps !== 0))) return error('Necesitas al menos un POKéMON que pueda pelear en tu equipo.');
      const resto = lista.filter((_, i) => i !== m.i);
      [g.padres[k]] = sinSalud([lista[m.i]]);
      g.pasos = 0;
      if (m.de === 'caja') j.caja = resto; else { j.equipo = resto; this.juego.quitadoDelEquipo?.(j, m.i); }
      return this.cambio(j);
    }
    if (m.accion === 'sacar') {
      const s = entero(m.k, 0, 1) ? g.padres[m.k] : null;
      if (!s) return error('Ahí no hay nadie.');
      if (j.equipo.length < MAX_EQUIPO) j.equipo = [...j.equipo, s];
      else if ((j.caja ?? []).length < MAX_CAJA) j.caja = [...(j.caja ?? []), s];
      else return error('Tu equipo y tu caja están llenos.');
      g.padres[m.k] = null;
      return this.cambio(j);
    }
    return error('No entendí eso.');
  }

  cambio(j) {
    this.juego.historiaDe(j).guardarEquipo(j); // (guarda la cuenta entera: también la guardería)
    this.juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo, desde: 'guarderia', caja: j.caja });
    this.enviar(j);
  }

  texto(g) {
    const n = g.padres.filter(Boolean).length;
    if (n < 2) return n ? 'Falta otro POKéMON para que haga amigos.' : 'Deja dos POKéMON y nosotros los cuidamos.';
    return { 50: 'Los dos parecen llevarse muy bien.', 20: 'Los dos parecen llevarse bien.' }[this.afinidad(...g.padres)] ?? 'Los dos prefieren jugar con otros POKéMON: no habrá HUEVO.';
  }

  enviar(j, abrir = false) {
    const g = this.de(j);
    this.juego.enviar(j, {
      t: 'guarderia', ...(abrir ? { abrir: true } : {}), max: MAX_HUEVOS, texto: this.texto(g),
      padres: g.padres.map((s) => s && { ...s, genero: this.genero(s) }), huevos: g.huevos.map(({ faltan, total }) => ({ faltan, total })),
    });
  }
}
