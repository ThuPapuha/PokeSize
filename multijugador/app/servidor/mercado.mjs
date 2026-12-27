// El comercio (mercado) de Pokémon, objetos y dinero del juego entre cuentas, como un tablón: publicas una oferta
// (lo que das: hasta 3 Pokémon de tu equipo o tu caja, hasta 4 objetos y dinero) y lo que pides a cambio (hasta 3
// Pokémon por especie y nivel mínimo, hasta 4 objetos y dinero); cualquiera que lo tenga la acepta, aunque tú no estés
// conectado.
// - Se desbloquea con la 1.ª medalla de cualquier región y desde entonces queda abierto para siempre (cuenta.mercado).
// - Usa lo que es tuyo de verdad: el equipo, la caja, la mochila y el dinero de la historia (no los de invitado).
// - Lo que ofreces sale de tu cuenta al publicar (queda guardado en la oferta) y vuelve si la retiras. Lo que te pagan
//   (y lo que retiras) te espera «por recoger» hasta que te quepa: se entrega solo al entrar o al abrir el comercio.
// - Todo se guarda junto con las cuentas (cuentas.mercado, en el mismo archivo y en la misma escritura): nada se
//   duplica ni se pierde si el servidor se cae a la mitad.
// - También tiene la tienda de 5 Pokémon y el GTS (servidor/tiendaPk.mjs).
// - Nada de lo que llega se cree: cada índice, especie, objeto y cantidad se revisa contra lo que el servidor sabe.
import crypto from 'node:crypto';
import { validarEquipo, MAX_EQUIPO } from './combate/pokemon.mjs';
import { MAX_CAJA } from './historia.mjs';
import { MAX_DINERO } from './mochila.mjs';
import { TiendaPk } from './tiendaPk.mjs';
import { alIrse, alVolver } from './oficios.mjs';

export const MEDALLAS_MERCADO = 1;
export const MAX_OFERTAS_CUENTA = 6;
export const MAX_OFERTAS = 600;
export const MAX_PK = 3;
export const MAX_OBJ = 4;
const MAX_CANTIDAD = 999;
const MAX_HISTORIAL = 20;
const BOLSILLO_CLAVE = 11, BOLSILLO_MT = 100;
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const clave = (n) => String(n).toLocaleLowerCase('es');

export const TIPOS_MERCADO = new Set(['mercado', 'mercado_cerrar', 'mercado_publicar', 'mercado_aceptar', 'mercado_retirar', 'mercado_recoger', 'mercado_comprar', 'mercado_gts']);

// Cuántas medallas tiene la cuenta en su mejor región: Mayab (historia.medallas) y cada proyecto de Kanto, Johto y
// Hoenn (proyectos[id].medallas, también las que lleva en memoria si aún no se guardan)
export function mejorMedallas(cuenta, j = null) {
  let n = Array.isArray(cuenta?.historia?.medallas) ? cuenta.historia.medallas.length : 0;
  for (const p of Object.values(cuenta?.proyectos ?? {})) if (Array.isArray(p?.medallas)) n = Math.max(n, p.medallas.length);
  for (const p of Object.values(j?.progresos ?? {})) if (p?.medallas instanceof Set) n = Math.max(n, p.medallas.size);
  if (j?.historia?.medallas) n = Math.max(n, j.historia.medallas.length);
  return n;
}

export class Mercado {
  // juego: el Juego; cuentas: Cuentas (donde se guarda); datos: DatosCombate
  constructor(juego, cuentas, datos, opciones = {}) {
    this.juego = juego;
    this.cuentas = cuentas;
    this.datos = datos;
    const g = cuentas?.mercado && typeof cuentas.mercado === 'object' ? cuentas.mercado : {};
    this.ofertas = new Map();
    for (const o of Array.isArray(g.ofertas) ? g.ofertas : []) {
      const l = this.limpiarGuardada(o);
      if (l) this.ofertas.set(l.id, l);
    }
    this.entregas = new Map(); // cuenta (minúsculas) -> [{ pk?, obj?, dinero?, de }]
    for (const [k, lista] of Object.entries(g.entregas ?? {})) {
      const l = (Array.isArray(lista) ? lista : []).map((e) => this.limpiarEntrega(e)).filter(Boolean);
      if (l.length) this.entregas.set(k, l);
    }
    this.historial = new Map(); // cuenta -> [{ texto, fecha }]
    for (const [k, lista] of Object.entries(g.historial ?? {})) {
      if (Array.isArray(lista)) this.historial.set(k, lista.filter((h) => typeof h?.texto === 'string' && Number.isFinite(h.fecha)).slice(-MAX_HISTORIAL));
    }
    this.tienda = new TiendaPk(this, datos, g.tienda, opciones);
    this.guardarEnCuentas();
  }

  // ------------------------------------------------------------ guardar

  guardarEnCuentas() {
    if (!this.cuentas) return;
    this.cuentas.mercado = {
      ofertas: [...this.ofertas.values()],
      entregas: Object.fromEntries(this.entregas),
      historial: Object.fromEntries(this.historial),
      tienda: this.tienda.paraGuardar(),
    };
  }

  guardar() {
    this.guardarEnCuentas();
    this.cuentas?.guardar();
  }

  // Un Pokémon guardado: se vuelve a validar como un equipo de uno
  limpiarSet(s) {
    if (!this.datos || !s || typeof s !== 'object') return null;
    return validarEquipo(this.datos, [s]).equipo?.[0] ?? null;
  }

  limpiarObjetos(l) {
    const r = [];
    for (const par of Array.isArray(l) ? l.slice(0, MAX_OBJ) : []) {
      const [id, n] = Array.isArray(par) ? par : [];
      if (this.comerciable(id) && esEntero(n, 1, MAX_CANTIDAD) && !r.some(([x]) => x === id)) r.push([id, n]);
    }
    return r;
  }

  limpiarGuardada(o) {
    if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !/^[0-9a-f]{12}$/.test(o.id) || typeof o.de !== 'string') return null;
    const da = { pk: (o.da?.pk ?? []).map((s) => this.limpiarSet(s)).filter(Boolean).slice(0, MAX_PK), obj: this.limpiarObjetos(o.da?.obj), dinero: esEntero(o.da?.dinero, 0, MAX_DINERO) ? o.da.dinero : 0 };
    const pide = this.limpiarPide(o.pide);
    if (!pide) return null;
    return { id: o.id, de: clave(o.de), nombre: String(o.nombre ?? o.de).slice(0, 20), fecha: Number.isFinite(o.fecha) ? o.fecha : Date.now(), da, pide };
  }

  limpiarEntrega(e) {
    if (!e || typeof e !== 'object') return null;
    const pk = e.pk ? this.limpiarSet(e.pk) : null;
    const obj = Array.isArray(e.obj) ? this.limpiarObjetos([e.obj])[0] ?? null : null;
    const dinero = esEntero(e.dinero, 1, MAX_DINERO) ? e.dinero : 0;
    if (!pk && !obj && !dinero) return null;
    return { ...(pk ? { pk } : {}), ...(obj ? { obj } : {}), ...(dinero ? { dinero } : {}), de: String(e.de ?? '').slice(0, 20) };
  }

  // ------------------------------------------------------------ qué se puede

  // Los objetos que se pueden comerciar: los que existen, menos los objetos clave y las MT/MO (esas no se gastan y
  // las medallas las vuelven a dar: se duplicarían)
  comerciable(id) {
    if (!this.datos || !esEntero(id, 1, this.datos.objetos.length - 1)) return false;
    const o = this.datos.objetos[id];
    if (!o?.en || /^\?+$/.test(o.en)) return false;
    const b = this.datos.bolsillo(id);
    return b !== BOLSILLO_CLAVE && b !== BOLSILLO_MT;
  }

  // Una especie que se puede pedir: existe y se puede elegir (no formas de pelea como las megas)
  pedible(sp) { return esEntero(sp, 1, 4095) && Boolean(this.datos?.especie(sp)?.sel); }
  numDe(sp) { return this.datos?.especie(sp)?.num ?? -1; }

  limpiarPide(p) {
    if (!p || typeof p !== 'object') return null;
    const pk = [];
    for (const x of Array.isArray(p.pk) ? p.pk.slice(0, MAX_PK) : []) {
      if (!x || !this.pedible(x.sp)) return null;
      pk.push({ sp: x.sp, nv: esEntero(x.nv, 1, 100) ? x.nv : 1 });
    }
    const obj = [];
    for (const par of Array.isArray(p.obj) ? p.obj.slice(0, MAX_OBJ) : []) {
      const [id, n] = Array.isArray(par) ? par : [];
      if (!this.comerciable(id) || !esEntero(n, 1, MAX_CANTIDAD) || obj.some(([x]) => x === id)) return null;
      obj.push([id, n]);
    }
    if (p.dinero !== undefined && p.dinero !== 0 && !esEntero(p.dinero, 1, MAX_DINERO)) return null;
    return { pk, obj, dinero: p.dinero || 0 };
  }

  // j puede comerciar: con cuenta, en una historia (lo suyo de verdad) y con la 1.ª medalla alguna vez
  abierto(j) {
    if (!j.cuenta) return false;
    if (j.cuenta.mercado === true) return true;
    if (mejorMedallas(j.cuenta, j) < MEDALLAS_MERCADO) return false;
    j.cuenta.mercado = true; // desde ahora, siempre
    this.cuentas?.guardar();
    return true;
  }

  activo(j) { return Boolean(this.datos && this.juego.enHistoria(j) && j.mochila instanceof Map && Array.isArray(j.equipo)); }

  // Por qué j no puede ahora (o null)
  impedimento(j) {
    if (!this.datos) return 'Este servidor no tiene Pokémon (faltan los datos de combate).';
    if (!j.cuenta) return 'El comercio es para jugadores con cuenta.';
    if (!this.abierto(j)) return `El comercio se abre con la ${MEDALLAS_MERCADO}.ª medalla de cualquier región (llevas ${mejorMedallas(j.cuenta, j)}).`;
    if (!this.activo(j)) return 'El comercio usa tu equipo, tu caja y tu mochila de la historia: entra a tu región con tu cuenta.';
    if (j.pelea || j.mira) return 'Termina la pelea primero.';
    if (j.trato) return 'Termina el intercambio que tienes abierto.';
    return null;
  }

  // ------------------------------------------------------------ mensajes

  mensaje(j, m) {
    switch (m.t) {
      case 'mercado': j.mercadoAbierto = true; this.entregar(j); return this.mandar(j);
      case 'mercado_cerrar': j.mercadoAbierto = false; return undefined;
      case 'mercado_publicar': return this.publicar(j, m);
      case 'mercado_aceptar': return this.aceptar(j, m);
      case 'mercado_retirar': return this.retirar(j, m);
      case 'mercado_comprar': return this.tienda.comprar(j, m);
      case 'mercado_gts': return this.tienda.gts(j, m);
      case 'mercado_recoger': this.entregar(j, true); return this.mandar(j);
      default: return undefined;
    }
  }

  error(j, texto) { this.juego.error(j, 'mercado', texto); }

  // Lo que ve j: si está abierto, las ofertas (las suyas marcadas), lo que tiene para ofrecer y lo que le espera
  mandar(j) {
    const k = j.cuenta ? clave(j.cuenta.origen ?? j.cuenta.nombre) : null;
    const abierto = this.abierto(j);
    const msg = {
      t: 'mercado', abierto, activo: abierto && this.activo(j), medallas: j.cuenta ? mejorMedallas(j.cuenta, j) : 0, necesita: MEDALLAS_MERCADO,
      limite: MAX_OFERTAS_CUENTA,
    };
    if (abierto) {
      msg.ofertas = [...this.ofertas.values()].sort((a, b) => b.fecha - a.fecha)
        .map((o) => ({ id: o.id, nombre: o.nombre, fecha: o.fecha, da: o.da, pide: o.pide, mia: o.de === k }));
      msg.entregas = (this.entregas.get(k) ?? []).length;
      msg.historial = (this.historial.get(k) ?? []).slice().reverse();
      Object.assign(msg, this.tienda.estado(j));
    }
    if (msg.activo) {
      msg.tuyo = {
        equipo: j.equipo, caja: j.caja ?? [], dinero: j.dinero,
        mochila: [...j.mochila].filter(([id]) => this.comerciable(id)),
      };
    }
    this.juego.enviar(j, msg);
    return undefined;
  }

  // A todos los que tienen el comercio abierto (algo cambió)
  avisarCambio() {
    for (const o of this.juego.jugadores.values()) if (o.mercadoAbierto) this.mandar(o);
  }

  // El jugador conectado con esa cuenta (o null)
  conectado(k) {
    for (const o of this.juego.jugadores.values()) if (o.cuenta && clave(o.cuenta.origen ?? o.cuenta.nombre) === k) return o;
    return null;
  }

  anotar(k, texto) {
    const l = this.historial.get(k) ?? [];
    l.push({ texto: texto.slice(0, 200), fecha: Date.now() });
    this.historial.set(k, l.slice(-MAX_HISTORIAL));
  }

  // ------------------------------------------------------------ sacar y dar

  // Los Pokémon elegidos [{ de: 'equipo'|'caja', i }] de j: los sets, o un error
  elegidos(j, lista) {
    if (!Array.isArray(lista) || lista.length > MAX_PK) return { error: 'Esos Pokémon no están.' };
    const vistos = new Set(), sets = [];
    for (const x of lista) {
      const de = x?.de === 'caja' ? 'caja' : x?.de === 'equipo' ? 'equipo' : null;
      const l = de === 'caja' ? j.caja ?? [] : j.equipo;
      if (!de || !esEntero(x.i, 0, l.length - 1) || vistos.has(`${de}${x.i}`)) return { error: 'Esos Pokémon no están.' };
      vistos.add(`${de}${x.i}`);
      sets.push({ de, i: x.i, set: alIrse(l[x.i], j) });
    }
    const quedan = j.equipo.length - sets.filter((s) => s.de === 'equipo').length;
    if (sets.length && quedan < 1) return { error: 'No puedes quedarte sin Pokémon en tu equipo: deja al menos uno.' };
    return { sets };
  }

  // Quita de j esos Pokémon (del equipo y de la caja, de atrás para adelante para no mover los índices)
  quitarPokemon(j, sets) {
    for (const de of ['equipo', 'caja']) {
      const fuera = new Set(sets.filter((s) => s.de === de).map((s) => s.i));
      if (!fuera.size) continue;
      const l = de === 'caja' ? j.caja ?? [] : j.equipo;
      const queda = l.filter((_, i) => !fuera.has(i));
      if (de === 'caja') j.caja = queda; else j.equipo = queda;
    }
  }

  // ¿Le caben a j n Pokémon, estos objetos y este dinero? (se revisa antes de tocar nada)
  cabe(j, { pk = 0, obj = [], dinero = 0 }) {
    if (j.equipo.length + (j.caja?.length ?? 0) + pk > MAX_EQUIPO + MAX_CAJA) return 'No te caben más Pokémon (equipo y caja llenos).';
    for (const [id, n] of obj) if (!this.juego.mochila.cabe(j, id, n)) return `No te cabe ${this.datos.nombreObj(id) || 'eso'} en la mochila.`;
    if (j.dinero + dinero > MAX_DINERO) return `No puedes llevar más de ${MAX_DINERO}$.`;
    return null;
  }

  // Un Pokémon que le llega a j por el comercio: evoluciona si es de los que evolucionan al intercambiarse, va al
  // equipo (o a la caja si está lleno) y cuenta como atrapado en su Pokédex. Devuelve el texto.
  darPokemon(j, s, de) {
    s = alVolver(s, j);
    const r = this.juego.social.alRecibir(s);
    const set = validarEquipo(this.datos, [r.set]).equipo?.[0] ?? validarEquipo(this.datos, [s]).equipo?.[0];
    if (!set) return '';
    if (j.equipo.length < MAX_EQUIPO) j.equipo = [...j.equipo, set];
    else j.caja = [...(j.caja ?? []), set];
    this.juego.social.atrapar(j, [s.especie, set.especie]);
    return `${r.nombre}${de ? ` de ${de}` : ''}${r.evoluciono ? ` (¡y evolucionó a ${this.datos.nombreEspecie(set.especie)}!)` : ''}`;
  }

  // Guarda y manda a j su equipo, su caja y su mochila después de un cambio
  actualizar(j) {
    this.juego.historiaDe(j)?.guardarEquipo(j);
    this.juego.mochila.guardar(j);
    this.juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo, desde: 'comercio', caja: j.caja });
    this.juego.mochila.enviar(j);
    this.juego.mo?.enviar?.(j);
  }

  // Entrega a j lo que le espera (lo que le pagaron o lo que retiró) hasta donde le quepa
  entregar(j, pedido = false) {
    if (!j.cuenta || !this.activo(j)) return;
    const k = clave(j.cuenta.origen ?? j.cuenta.nombre);
    const lista = this.entregas.get(k);
    if (!lista?.length) { if (pedido) this.error(j, 'No tienes nada por recoger.'); return; }
    const recibido = [], queda = [];
    for (const e of lista) {
      if (e.pk && this.cabe(j, { pk: 1 })) { queda.push(e); continue; } // cabe() dice por qué no cabe (o null)
      if (e.obj && this.cabe(j, { obj: [e.obj] })) { queda.push(e); continue; }
      if (e.dinero && j.dinero + e.dinero > MAX_DINERO) {
        const entra = MAX_DINERO - j.dinero;
        if (entra > 0) { j.dinero += entra; recibido.push(`${entra}$`); }
        queda.push({ ...e, dinero: e.dinero - entra });
        continue;
      }
      if (e.pk) recibido.push(this.darPokemon(j, e.pk, e.de));
      if (e.obj) { this.juego.mochila.sumar(j, e.obj[0], e.obj[1]); recibido.push(`${e.obj[1]} × ${this.datos.nombreObj(e.obj[0])}`); }
      if (e.dinero) { j.dinero += e.dinero; recibido.push(`${e.dinero}$`); }
    }
    if (!recibido.length) {
      if (pedido) this.error(j, 'No te cabe lo que tienes por recoger: haz lugar en tu equipo, tu caja o tu mochila.');
      return;
    }
    if (queda.length) this.entregas.set(k, queda); else this.entregas.delete(k);
    this.guardar();
    this.actualizar(j);
    const texto = `Comercio: recibiste ${recibido.filter(Boolean).join(', ')}.${queda.length ? ' Lo demás no te cupo: sigue por recoger.' : ''}`;
    this.juego.enviar(j, { t: 'aviso', texto });
    this.juego.log(`comercio: ${j.nombre} recogió ${recibido.length} cosa(s)`);
  }

  // Pone en «por recoger» de la cuenta k: Pokémon, objetos y dinero (y se los da ya si está conectada)
  porRecoger(k, { pk = [], obj = [], dinero = 0 }, de) {
    const l = this.entregas.get(k) ?? [];
    for (const s of pk) l.push({ pk: s, de });
    for (const o of obj) l.push({ obj: o, de });
    if (dinero) l.push({ dinero, de });
    if (l.length) this.entregas.set(k, l);
    const o = this.conectado(k);
    if (o) this.entregar(o);
  }

  // ------------------------------------------------------------ publicar, aceptar y retirar

  // m: { da: { pk: [{ de, i }], obj: [[id, n]], dinero }, pide: { pk: [{ sp, nv }], obj: [[id, n]], dinero } }
  publicar(j, m) {
    const no = this.impedimento(j);
    if (no) return this.error(j, no);
    const k = clave(j.cuenta.origen ?? j.cuenta.nombre);
    if ([...this.ofertas.values()].filter((o) => o.de === k).length >= MAX_OFERTAS_CUENTA) return this.error(j, `Ya tienes ${MAX_OFERTAS_CUENTA} ofertas publicadas: retira alguna primero.`);
    if (this.ofertas.size >= MAX_OFERTAS) return this.error(j, 'El tablón está lleno; prueba más tarde.');
    const da = m.da && typeof m.da === 'object' ? m.da : {};
    const pks = this.elegidos(j, da.pk ?? []);
    if (pks.error) return this.error(j, pks.error);
    const obj = [];
    for (const par of Array.isArray(da.obj) ? da.obj : []) {
      const [id, n] = Array.isArray(par) ? par : [];
      if (obj.length >= MAX_OBJ || !this.comerciable(id) || !esEntero(n, 1, MAX_CANTIDAD) || obj.some(([x]) => x === id)) return this.error(j, 'Ese objeto no se puede ofrecer.');
      if ((j.mochila.get(id) ?? 0) < n) return this.error(j, `No tienes tantos ${this.datos.nombreObj(id)}.`);
      obj.push([id, n]);
    }
    const dinero = da.dinero ?? 0;
    if (dinero !== 0 && !esEntero(dinero, 1, MAX_DINERO)) return this.error(j, 'Esa cantidad de dinero no vale.');
    if (dinero > j.dinero) return this.error(j, 'No tienes tanto dinero.');
    const pide = this.limpiarPide(m.pide);
    if (!pide) return this.error(j, 'Lo que pides no vale (revisa las especies, los objetos y las cantidades).');
    const daAlgo = pks.sets.length || obj.length || dinero, pideAlgo = pide.pk.length || pide.obj.length || pide.dinero;
    if (!daAlgo) return this.error(j, 'Pon algo que ofrecer: un Pokémon, un objeto o dinero.');
    if (!pideAlgo) return this.error(j, 'Di qué quieres a cambio.');
    if (!pks.sets.length && !obj.length && !pide.pk.length && !pide.obj.length) return this.error(j, 'Dinero por dinero no tiene sentido.');
    // sale de tu cuenta y queda en la oferta
    this.quitarPokemon(j, pks.sets);
    for (const [id, n] of obj) this.juego.mochila.quitar(j, id, n);
    j.dinero -= dinero;
    const oferta = {
      id: crypto.randomBytes(6).toString('hex'), de: k, nombre: j.cuenta.nombre, fecha: Date.now(),
      da: { pk: pks.sets.map((s) => s.set), obj, dinero }, pide,
    };
    this.ofertas.set(oferta.id, oferta);
    this.guardar();
    this.actualizar(j);
    this.juego.enviar(j, { t: 'aviso', texto: '¡Oferta publicada en el comercio! Lo que ofreces queda guardado ahí hasta que alguien la acepte o la retires.' });
    this.juego.log(`comercio: ${j.nombre} publicó ${oferta.id}`);
    this.avisarCambio();
    return undefined;
  }

  // m: { id, pk: [{ de, i }] } (un Pokémon tuyo por cada Pokémon que pide la oferta, en el mismo orden)
  aceptar(j, m) {
    const no = this.impedimento(j);
    if (no) return this.error(j, no);
    const o = typeof m.id === 'string' ? this.ofertas.get(m.id) : null;
    if (!o) { this.mandar(j); return this.error(j, 'Esa oferta ya no está (alguien la aceptó o la retiraron).'); }
    const k = clave(j.cuenta.origen ?? j.cuenta.nombre);
    if (o.de === k) return this.error(j, 'Es tu propia oferta.');
    const pks = this.elegidos(j, m.pk ?? []);
    if (pks.error) return this.error(j, pks.error);
    if (pks.sets.length !== o.pide.pk.length) return this.error(j, 'Elige un Pokémon tuyo por cada uno que piden.');
    for (const [n, p] of o.pide.pk.entries()) {
      const s = pks.sets[n].set;
      if (this.numDe(s.especie) !== this.numDe(p.sp)) return this.error(j, `Piden ${this.datos.nombreEspecie(p.sp)}, no ${this.datos.nombreEspecie(s.especie)}.`);
      if (s.nivel < p.nv) return this.error(j, `Piden ${this.datos.nombreEspecie(p.sp)} de nivel ${p.nv} o más.`);
    }
    for (const [id, n] of o.pide.obj) if ((j.mochila.get(id) ?? 0) < n) return this.error(j, `Te faltan ${this.datos.nombreObj(id)} (piden ${n}).`);
    if (j.dinero < o.pide.dinero) return this.error(j, `No te alcanza: piden ${o.pide.dinero}$.`);
    // lo que recibes tiene que caberte (con lo que das ya fuera)
    const sinLoQueDas = {
      equipo: j.equipo.filter((_, i) => !pks.sets.some((s) => s.de === 'equipo' && s.i === i)),
      caja: (j.caja ?? []).filter((_, i) => !pks.sets.some((s) => s.de === 'caja' && s.i === i)),
      dinero: j.dinero - o.pide.dinero,
      mochila: new Map(j.mochila),
    };
    for (const [id, n] of o.pide.obj) { const r = (sinLoQueDas.mochila.get(id) ?? 0) - n; if (r > 0) sinLoQueDas.mochila.set(id, r); else sinLoQueDas.mochila.delete(id); }
    const lleno = this.cabe(sinLoQueDas, { pk: o.da.pk.length, obj: o.da.obj, dinero: o.da.dinero });
    if (lleno) return this.error(j, lleno);
    // se hace: lo tuyo sale, lo de la oferta te llega y el pago espera al que publicó
    this.ofertas.delete(o.id);
    this.quitarPokemon(j, pks.sets);
    for (const [id, n] of o.pide.obj) this.juego.mochila.quitar(j, id, n);
    j.dinero -= o.pide.dinero;
    const recibes = [
      ...o.da.pk.map((s) => this.darPokemon(j, s, '')),
      ...o.da.obj.map(([id, n]) => { this.juego.mochila.sumar(j, id, n); return `${n} × ${this.datos.nombreObj(id)}`; }),
      ...(o.da.dinero ? [`${o.da.dinero}$`] : []),
    ].filter(Boolean);
    j.dinero += o.da.dinero;
    const das = [
      ...pks.sets.map((s) => this.datos.nombreEspecie(s.set.especie)),
      ...o.pide.obj.map(([id, n]) => `${n} × ${this.datos.nombreObj(id)}`),
      ...(o.pide.dinero ? [`${o.pide.dinero}$`] : []),
    ];
    this.anotar(k, `Aceptaste la oferta de ${o.nombre}: diste ${das.join(', ')} y recibiste ${recibes.join(', ')}.`);
    this.anotar(o.de, `${j.cuenta.nombre} aceptó tu oferta: te dio ${das.join(', ')}.`);
    this.porRecoger(o.de, { pk: pks.sets.map((s) => s.set), obj: o.pide.obj, dinero: o.pide.dinero }, j.cuenta.nombre);
    this.guardar();
    this.actualizar(j);
    this.juego.enviar(j, { t: 'aviso', texto: `¡Trato hecho con ${o.nombre}! Recibiste ${recibes.join(', ')}.` });
    const dueno = this.conectado(o.de);
    if (dueno) this.juego.enviar(dueno, { t: 'aviso', texto: `¡${j.cuenta.nombre} aceptó tu oferta del comercio! Te dio ${das.join(', ')}.` });
    this.juego.log(`comercio: ${j.nombre} aceptó ${o.id} de ${o.nombre}`);
    this.avisarCambio();
    return undefined;
  }

  retirar(j, m) {
    if (!j.cuenta) return this.error(j, 'El comercio es para jugadores con cuenta.');
    const o = typeof m.id === 'string' ? this.ofertas.get(m.id) : null;
    const k = clave(j.cuenta.origen ?? j.cuenta.nombre);
    if (!o || o.de !== k) { this.mandar(j); return this.error(j, 'Esa oferta ya no está.'); }
    this.ofertas.delete(o.id);
    this.anotar(k, 'Retiraste una oferta: lo que ofrecías volvió a ti.');
    this.porRecoger(k, o.da, 'tu oferta');
    this.guardar();
    this.juego.log(`comercio: ${j.nombre} retiró ${o.id}`);
    this.avisarCambio();
    return undefined;
  }

  alEntrar(j) {
    j.mercadoAbierto = false;
    if (!j.cuenta) return;
    this.abierto(j); // si ya llegó a la 1.ª medalla, queda abierto para siempre
    this.entregar(j);
    const n = (this.entregas.get(clave(j.cuenta.origen ?? j.cuenta.nombre)) ?? []).length;
    if (n) this.juego.enviar(j, { t: 'aviso', texto: `Tienes ${n} cosa(s) por recoger en el comercio (no te cupieron).` });
  }

  alSalir(j) { j.mercadoAbierto = false; }

  // Ganó una medalla (lo llaman Entrenadores e Historia): si es la 1.ª, se abre el comercio y se le avisa
  alGanarMedalla(j) {
    if (!j.cuenta || j.cuenta.mercado === true) return;
    if (this.abierto(j)) this.juego.enviar(j, { t: 'aviso', texto: '¡Con tu 1.ª medalla se abrió el COMERCIO (tecla C)! Publica Pokémon, objetos o dinero y pide lo que buscas.' });
  }
}
