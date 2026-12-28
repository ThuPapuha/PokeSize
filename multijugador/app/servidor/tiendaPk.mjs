// La TIENDA DE POKéMON y el GTS, dos pestañas del comercio (servidor/mercado.mjs):
// - La tienda tiene 5 Pokémon al azar (nunca legendarios), los mismos para todos y uno solo de cada uno: el primero que lo
//   paga se lo lleva. Cada hora llegan otros 5. Cada uno puede ser shiny. Va guardada en cuentas.mercado.tienda.
// - En el GTS das uno de los tuyos y te llega otro al azar que vale más o menos lo mismo: se mira qué tan fuerte es su
//   especie, sus IV y si es shiny; a veces hay suerte y llega uno mejor. Cada cuenta espera una hora entre uno y otro:
//   cuenta.gts = { hasta, dio, recibio }.
//   navegador -> servidor   { t: 'mercado_comprar', lote, i }   { t: 'mercado_gts', de: 'equipo' | 'caja', i, sp, nv }
import { Azar, validarEquipo, curvaDe, MAX_EQUIPO } from './combate/pokemon.mjs';
import { movsPorNivel } from './historia.mjs';
import { previas } from './crianza.mjs';
import { MAX_DINERO } from './mochila.mjs';
import { NUM_NATURALEZAS, expParaNivel } from '../publico/crecimiento.js';

export const ESPERA_MS = 60 * 60 * 1000;
export const CUANTOS = 5;
export const SHINY_TIENDA = 64, SHINY_GTS = 128, SHINY_POR_SHINY = 4; // 1 de cada tantos
const SUERTE = 12; // % de que en el GTS llegue uno mejor
const NIVEL_SIN_NIVEL = 25; // el mínimo de los que evolucionan de otra forma (piedras, amistad…)

// Legendarios, singulares y ultraentes, por su número nacional
const LEGENDARIOS = [[144, 146], [150, 151], [243, 245], [249, 251], [377, 386], [480, 494], [638, 649], [716, 721], [772, 773], [785, 809], [888, 898], [905], [1001, 1004], [1007, 1010], [1014, 1017], [1020, 1025]];
export const esLegendario = (num) => LEGENDARIOS.some(([a, b = a]) => num >= a && num <= b);
// Formas que solo existen a media pelea o de evento: Greninja-Ash, Floette eterna, Aegislash filo, Mimikyu descubierto, Eiscue sin hielo y Palafin heroico
const RARAS = new Set([1086, 1114, 1129, 1179, 1197, 1345]);
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

export class TiendaPk {
  constructor(mercado, datos, guardado = null, { azar = new Azar() } = {}) {
    Object.assign(this, { mercado, juego: mercado.juego, datos, azar, hasta: 0, lista: [] });
    this.candidatos = [];
    if (!datos) return;
    this.previa = previas(datos);
    datos.especies.forEach((e, sp) => {
      if (e?.sel && !RARAS.has(sp) && !esLegendario(e.num)) this.candidatos.push({ sp, num: e.num, vale: this.vale(sp), min: this.nivelMinimo(sp) });
    });
    const lista = (Array.isArray(guardado?.lista) ? guardado.lista : []).slice(0, CUANTOS).map((x) => {
      const set = mercado.limpiarSet(x?.set);
      return set && esEntero(x.precio, 1, MAX_DINERO) ? { set, precio: x.precio, vendido: typeof x.vendido === 'string' ? x.vendido.slice(0, 20) : '' } : null;
    });
    if (lista.length === CUANTOS && lista.every(Boolean) && Number.isFinite(guardado.hasta) && guardado.hasta <= Date.now() + ESPERA_MS) Object.assign(this, { hasta: guardado.hasta, lista });
  }

  paraGuardar() { return { hasta: this.hasta, lista: this.lista }; }

  vale(sp) { return this.datos.especie(sp).b.reduce((a, b) => a + b, 0); }

  // El nivel más bajo al que puede existir (un CHARIZARD de nivel 5 no)
  nivelMinimo(sp) {
    const p = this.previa.get(sp);
    if (p === undefined) return 1;
    const [metodo, nivel] = this.datos.especie(p).ev.find(([, , a]) => a === sp), antes = this.nivelMinimo(p);
    return Math.max(metodo === 4 ? nivel : NIVEL_SIN_NIVEL, antes > 1 ? antes + 5 : 1);
  }

  // Uno al azar: primero la especie y luego cuál de sus formas (si no, UNOWN y sus 28 letras saldrían siempre)
  alguno(lista) {
    const nums = [...new Set(lista.map((c) => c.num))], num = nums[this.azar.entero(nums.length)], formas = lista.filter((c) => c.num === num);
    return formas[this.azar.entero(formas.length)];
  }

  // tiradas: de cuántas se queda la mejor en cada IV; perfectos: cuántos IV de 31 trae seguros
  crear(sp, nivel, { shiny = false, tiradas = 1, perfectos = 0 } = {}) {
    const { azar } = this, e = this.datos.especie(sp);
    const ivs = Array.from({ length: 6 }, () => Math.max(...Array.from({ length: tiradas }, () => azar.entero(32)))), cuales = [0, 1, 2, 3, 4, 5];
    for (let k = 0; k < perfectos; k++) ivs[cuales.splice(azar.entero(cuales.length), 1)[0]] = 31;
    return validarEquipo(this.datos, [{
      especie: sp, nivel, exp: expParaNivel(curvaDe(e), nivel), movimientos: movsPorNivel(this.datos, sp, nivel), habilidad: e.h[1] && azar.prob(50) ? 1 : 0, objeto: 0, tera: e.t[0],
      naturaleza: azar.entero(NUM_NATURALEZAS), ivs, evs: [0, 0, 0, 0, 0, 0], ...(shiny ? { shiny: true } : {}),
    }]).equipo?.[0] ?? null;
  }

  // ------------------------------------------------------------ la tienda

  // De unos 2000$ (MAGIKARP) a unos 100000$ (los más fuertes); un shiny, cinco veces más
  precio(set) {
    const base = 2000 * 2 ** ((this.vale(set.especie) - 200) / 78) * (1 + set.nivel / 100);
    return Math.min(MAX_DINERO, Math.max(500, Math.round(base / 100) * 100) * (set.shiny ? 5 : 1));
  }

  // Si ya pasó una hora, llegan otros
  alDia(ahora = Date.now()) {
    if (!this.candidatos.length || (this.lista.length && ahora < this.hasta)) return;
    const lista = [], nums = new Set();
    for (let k = 0; lista.length < CUANTOS && k < 200; k++) {
      const c = this.alguno(this.candidatos);
      if (nums.has(c.num)) continue;
      const set = this.crear(c.sp, Math.min(100, Math.max(5, c.min) + this.azar.entero(16)), { shiny: this.azar.entero(SHINY_TIENDA) === 0 });
      if (!set) continue;
      nums.add(c.num);
      lista.push({ set, precio: this.precio(set), vendido: '' });
    }
    this.lista = lista;
    this.hasta = ahora + ESPERA_MS;
    this.mercado.guardar();
  }

  comprar(j, m) {
    const no = this.mercado.impedimento(j), error = (t) => this.mercado.error(j, t);
    if (no) return error(no);
    this.alDia();
    const x = m.lote === this.hasta && esEntero(m.i, 0, this.lista.length - 1) ? this.lista[m.i] : null;
    if (!x) { this.mercado.mandar(j); return error('Ese Pokémon ya no está en la tienda: llegaron otros.'); }
    const nombre = this.datos.nombreEspecie(x.set.especie);
    if (x.vendido) { this.mercado.mandar(j); return error(`${nombre} ya lo compró ${x.vendido}.`); }
    if (j.dinero < x.precio) return error(`No te alcanza: ${nombre} cuesta ${x.precio}$.`);
    const lleno = this.mercado.cabe(j, { pk: 1 });
    if (lleno) return error(lleno);
    x.vendido = j.cuenta.nombre;
    j.dinero -= x.precio;
    const set = { ...x.set, ivs: [...x.set.ivs], evs: [...x.set.evs], movimientos: [...x.set.movimientos] }, aCaja = j.equipo.length >= MAX_EQUIPO;
    if (aCaja) j.caja = [...(j.caja ?? []), set]; else j.equipo = [...j.equipo, set];
    this.hecho(j, [set.especie], `Compraste a ${nombre}${set.shiny ? ' shiny' : ''} por ${x.precio}$.`, `¡${nombre}${set.shiny ? ' shiny' : ''} es tuyo! Está en tu ${aCaja ? 'caja' : 'equipo'}.`);
    return undefined;
  }

  // ------------------------------------------------------------ el GTS

  // Lo que llega a cambio de ese Pokémon
  cambioPor(s) {
    const vale = this.vale(s.especie), prom = s.ivs.reduce((a, b) => a + b, 0) / 6, num = this.datos.especie(s.especie).num;
    const [desde, hasta] = this.azar.prob(SUERTE) ? [vale + 30, vale + 130] : [vale - 45, vale + 45];
    const pueden = this.candidatos.filter((c) => c.num !== num && c.min <= Math.max(s.nivel, 5));
    let lista = [];
    for (let mas = 0; !lista.length && mas <= 600; mas += 30) lista = pueden.filter((c) => c.vale >= desde - mas && c.vale <= hasta + mas);
    if (!lista.length) return null;
    return this.crear(this.alguno(lista).sp, s.nivel, {
      shiny: this.azar.entero(s.shiny ? SHINY_POR_SHINY : SHINY_GTS) === 0, tiradas: prom >= 24 ? 3 : prom >= 17 ? 2 : 1, perfectos: prom >= 29 ? 3 : prom >= 25 ? 2 : 0,
    });
  }

  espera(j) {
    const gts = j.cuenta?.gts;
    if (!Number.isFinite(gts?.hasta)) return 0;
    // Las partidas anteriores guardaban un vencimiento a cinco horas.
    const fin = gts.duracion === undefined ? gts.hasta - 4 * ESPERA_MS : gts.hasta;
    return Math.max(0, Math.min(ESPERA_MS, fin - Date.now()));
  }

  gts(j, m) {
    const no = this.mercado.impedimento(j), error = (t) => this.mercado.error(j, t);
    if (no) return error(no);
    if (this.espera(j) > 0) return error('Todavía no puedes usar el GTS otra vez.');
    const deCaja = m.de === 'caja', lista = deCaja ? j.caja ?? [] : j.equipo, s = esEntero(m.i, 0, lista.length - 1) ? lista[m.i] : null;
    if (!s || s.especie !== m.sp || s.nivel !== m.nv) { this.mercado.mandar(j); return error('Ese Pokémon ya no está ahí: elígelo otra vez.'); }
    const nombre = this.datos.nombreEspecie(s.especie);
    if (esLegendario(this.datos.especie(s.especie).num)) return error(`${nombre} es legendario: el GTS no los acepta.`);
    if (s.objeto && !this.juego.mochila.cabe(j, s.objeto, 1)) return error(`Quítale antes lo que lleva: no te cabe ${this.datos.nombreObj(s.objeto)} en la mochila.`);
    const nuevo = this.cambioPor(s);
    if (!nuevo) return error('Ahora no hay nadie que quiera cambiar ese Pokémon.');
    if (s.objeto) this.juego.mochila.sumar(j, s.objeto, 1); // lo que llevaba se queda contigo
    const otra = lista.map((x, i) => (i === m.i ? nuevo : x));
    if (deCaja) j.caja = otra; else j.equipo = otra;
    const corto = ({ especie, nivel, shiny, habilidad, objeto, naturaleza, ivs, evs, movimientos, tera }) =>
      ({ especie, nivel, shiny, habilidad, objeto, naturaleza, ivs: [...ivs], evs: [...evs], movimientos: [...movimientos], tera });
    j.cuenta.gts = { hasta: Date.now() + ESPERA_MS, duracion: ESPERA_MS, dio: corto(s), recibio: corto(nuevo) };
    const llega = `${this.datos.nombreEspecie(nuevo.especie)}${nuevo.shiny ? ' shiny' : ''}`;
    this.hecho(j, [nuevo.especie], `GTS: diste a ${nombre} y recibiste a ${llega} (Nv. ${nuevo.nivel}).`, `GTS: ¡adiós, ${nombre}! ¡Llegó ${llega}!`);
    return undefined;
  }

  // Guarda todo, avisa y repinta a los que tienen el comercio abierto
  hecho(j, especies, historial, aviso) {
    const k = String(j.cuenta.origen ?? j.cuenta.nombre).toLocaleLowerCase('es');
    this.mercado.anotar(k, historial);
    this.juego.social.atrapar(j, especies);
    this.mercado.guardar();
    this.mercado.actualizar(j);
    this.juego.enviar(j, { t: 'aviso', texto: aviso });
    this.juego.log(`comercio: ${j.nombre}: ${historial}`);
    this.mercado.avisarCambio();
  }

  // Lo que ve j: se mandan milisegundos que faltan (el reloj del navegador puede ir mal)
  estado(j) {
    this.alDia();
    const { dio = null, recibio = null } = j.cuenta?.gts ?? {};
    return {
      tienda: { lote: this.hasta, faltan: Math.max(0, this.hasta - Date.now()), lista: this.lista },
      gts: { faltan: this.espera(j), dio, recibio },
    };
  }
}
