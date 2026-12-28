// Lo social del MMO: la Pokédex de cada jugador, la lista de amigos (solo con cuenta) y el comercio de
// Pokémon entre jugadores conectados. Como todo lo demás: el navegador solo pide; aquí se revisa cada campo,
// y los equipos que resultan de un intercambio se vuelven a validar antes de aceptarlos.
import { isDeepStrictEqual } from 'node:util';
import { limpiarNombre } from '../publico/reglas.js';
import { validarEquipo } from './combate/pokemon.mjs';
import { porIntercambio } from './evoluciones.mjs';
import { alIrse, alVolver } from './oficios.mjs';

export const MAX_AMIGOS = 50;
export const MAX_SOLICITUDES = 20;
const BITS_DEX = 2048; // especies 0..2047 (Quetzal tiene 1529)
const TIEMPO_PEDIDO = 60000;
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const clave = (n) => n.toLocaleLowerCase('es');

export const TIPOS_SOCIAL = new Set([
  'dex', 'conectados', 'perfil', 'amigos', 'amigo_pedir', 'amigo_responder', 'amigo_quitar',
  'trato_pedir', 'trato_responder', 'trato_ofrecer', 'trato_confirmar', 'trato_cancelar',
]);

// Pokédex guardada como bits en base64 (cabe en la cuenta sin crecer con cada especie)
export function aBits(conjunto) {
  const b = Buffer.alloc(BITS_DEX / 8);
  for (const sp of conjunto) if (esEntero(sp, 1, BITS_DEX - 1)) b[sp >> 3] |= 1 << (sp & 7);
  return b.toString('base64');
}
export function deBits(texto) {
  const r = new Set();
  if (typeof texto !== 'string' || texto.length > 600 || !/^[A-Za-z0-9+/=]*$/.test(texto)) return r;
  const b = Buffer.from(texto, 'base64');
  for (let i = 0; i < Math.min(b.length, BITS_DEX / 8); i++) for (let k = 0; k < 8; k++) if (b[i] & (1 << k)) r.add(i * 8 + k);
  r.delete(0);
  return r;
}

// Lista de nombres guardada en una cuenta, limpia
const listaNombres = (l, max) => (Array.isArray(l) ? [...new Set(l.map(limpiarNombre).filter(Boolean))].slice(0, max) : []);

export class Social {
  // juego: el Juego del servidor; cuentas: Cuentas o null; datos: DatosCombate o null
  constructor(juego, cuentas, datos) {
    this.juego = juego;
    this.cuentas = cuentas;
    this.datos = datos;
    this.tratos = new Set();
  }

  mensaje(j, m) {
    switch (m.t) {
      case 'dex': return this.mandarDex(j);
      case 'conectados': return this.mandarConectados(j);
      case 'perfil': return this.perfil(j, m);
      case 'amigos': return this.mandarAmigos(j);
      case 'amigo_pedir': return this.pedirAmistad(j, m);
      case 'amigo_responder': return this.responderAmistad(j, m);
      case 'amigo_quitar': return this.quitarAmigo(j, m);
      case 'trato_pedir': return this.pedirTrato(j, m);
      case 'trato_responder': return this.responderTrato(j, m);
      case 'trato_ofrecer': return this.ofrecer(j, m);
      case 'trato_confirmar': return this.confirmar(j);
      case 'trato_cancelar': return this.cancelarTrato(m.id == null ? j.trato :
        [...this.tratos].find(t => t.a === j && t.b.id === m.id && t.estado === 'pedido'), `${j.nombre} canceló el intercambio.`);
      default: return undefined;
    }
  }

  // ------------------------------------------------------------ entrar y salir

  alEntrar(j) {
    const c = j.cuenta;
    j.dex = { vistos: deBits(c?.dex?.v), atrapados: deBits(c?.dex?.a) };
    for (const sp of j.dex.atrapados) j.dex.vistos.add(sp);
    j.trato = null;
    if (c) {
      c.amigos = listaNombres(c.amigos, MAX_AMIGOS);
      c.solicitudes = listaNombres(c.solicitudes, MAX_SOLICITUDES);
      this.avisarAmigos(j);
      if (c.solicitudes.length) this.juego.enviar(j, { t: 'aviso', texto: `Tienes ${c.solicitudes.length} solicitud(es) de amistad.` });
    }
  }

  alSalir(j) {
    this.cancelarTrato(j.trato, `${j.nombre} se desconectó.`);
    for (const t of [...this.tratos]) if (t.a === j || t.b === j) this.cancelarTrato(t, `${j.nombre} se desconectó.`);
    if (j.cuenta) this.avisarAmigos(j, true);
  }

  // ------------------------------------------------------------ Pokédex

  guardarDex(j) {
    if (!j.cuenta) return;
    j.cuenta.dex = { v: aBits(j.dex.vistos), a: aBits(j.dex.atrapados) };
    this.cuentas?.guardar();
  }

  verEspecies(j, lista) {
    if (!j.dex) return;
    let nuevas = 0;
    for (const sp of lista) if (esEntero(sp, 1, BITS_DEX - 1) && !j.dex.vistos.has(sp)) { j.dex.vistos.add(sp); nuevas++; }
    if (nuevas) this.guardarDex(j);
  }

  atrapar(j, lista) {
    if (!j.dex) return;
    for (const sp of lista) if (esEntero(sp, 1, BITS_DEX - 1)) { j.dex.vistos.add(sp); j.dex.atrapados.add(sp); }
    this.guardarDex(j);
  }

  mandarDex(j) {
    const orden = (s) => [...s].sort((a, b) => a - b);
    this.juego.enviar(j, { t: 'dex', vistos: orden(j.dex.vistos), atrapados: orden(j.dex.atrapados) });
  }

  // ------------------------------------------------------------ conectados

  lugarDe(o) { return this.juego.mapas.get(o.mapa)?.nombre || ''; }
  // el lugar de la historia (para el mapa de la región): "chenku", "sacbe-7"...

  mandarConectados(j) {
    const lista = [...this.juego.jugadores.values()].filter((o) => o !== j)
      .map((o) => ({ id: o.id, nombre: o.nombre, lugar: this.lugarDe(o), cuenta: Boolean(o.cuenta), pelea: Boolean(o.pelea) }))
      .slice(0, 100);
    this.juego.enviar(j, { t: 'conectados', lista });
  }

  // ------------------------------------------------------------ amigos (solo cuentas)

  conectadoComo(nombre) {
    const k = clave(nombre);
    for (const o of this.juego.jugadores.values()) if (o.cuenta && clave(o.cuenta.nombre) === k) return o;
    return null;
  }

  // Los perfiles muestran el progreso y la alineación. La caja, los movimientos
  // y los datos privados de la cuenta nunca viajan en este mensaje.
  perfil(j, m) {
    if (!j.cuenta) return this.juego.error(j, 'invitado', 'Entra con una cuenta para ver perfiles.');
    const nombre = limpiarNombre(m.nombre);
    const o = m.yo === true ? j : nombre && this.conectadoComo(nombre);
    const amigo = nombre && j.cuenta.amigos.some(n => clave(n) === clave(nombre));
    const c = o?.cuenta ?? (amigo ? this.cuentaDe(nombre) : null);
    if (!c) return this.juego.error(j, 'amigo', 'Ese jugador ya no está disponible.');
    const jugador = o || { region: c.region };
    const proyecto = this.juego.proyectoDe(jugador);
    const historia = this.juego.historiaDe(jugador);
    const h = o?.historia ?? c.proyectos?.[proyecto?.id]?.historia ?? c.historia;
    const cap = h?.cap ?? 0;
    const dex = o?.dex ?? { vistos: deBits(c.dex?.v), atrapados: deBits(c.dex?.a) };
    const especies = lista => new Set([...lista].map(sp => this.datos?.especie(sp)?.num ?? sp)).size;
    const equipo = (o?.equipo ?? c.equipo ?? []).slice(0, 6)
      .map(({ especie, nivel, shiny }) => ({ especie, nivel, shiny: shiny === true }));
    this.juego.enviar(j, {
      t: 'perfil', nombre: c.nombre, conectado: Boolean(o), region: proyecto?.nombreRegion ?? jugador.region ?? '',
      cap, completa: Boolean(historia && cap >= historia.ultimo),
      titulo: historia?.capitulo(cap)?.titulo ?? historia?.guion.fin?.titulo ?? '',
      medallas: h?.medallas?.length ?? 0, vistos: especies(dex.vistos), atrapados: especies(dex.atrapados), equipo,
    });
  }

  mandarAmigos(j) {
    if (!j.cuenta) return this.juego.enviar(j, { t: 'amigos', invitado: true, amigos: [], solicitudes: [], enviadas: [] });
    const c = j.cuenta;
    const amigos = c.amigos.map((nombre) => {
      const o = this.conectadoComo(nombre);
      return { nombre, conectado: Boolean(o), id: o ? o.id : 0, lugar: o ? this.lugarDe(o) : '' };
    });
    const enviadas = [];
    for (const otra of this.cuentas?.lista.values() ?? []) {
      if (Array.isArray(otra.solicitudes) && otra.solicitudes.some((n) => clave(n) === clave(c.nombre))) enviadas.push(otra.nombre);
      if (enviadas.length >= MAX_SOLICITUDES) break;
    }
    const otros = [...this.juego.jugadores.values()].filter(o => o.cuenta && o !== j &&
      !c.amigos.some(n => clave(n) === clave(o.cuenta.nombre))).slice(0, 100).map(o => o.cuenta.nombre);
    this.juego.enviar(j, { t: 'amigos', invitado: false, amigos, solicitudes: [...c.solicitudes], enviadas, otros });
  }

  // Al conectarse o irse, sus amigos conectados ven la lista al día
  avisarAmigos(j, seVa = false) {
    for (const nombre of j.cuenta.amigos) {
      const o = this.conectadoComo(nombre);
      if (!o || o === j) continue;
      this.juego.enviar(o, { t: 'aviso', texto: seVa ? `Tu amigo ${j.nombre} se desconectó.` : `Tu amigo ${j.nombre} se conectó.` });
      this.mandarAmigos(o);
    }
  }

  cuentaDe(nombreCrudo) {
    const nombre = limpiarNombre(nombreCrudo);
    return nombre ? this.cuentas?.cuenta(nombre) ?? null : null;
  }

  pedirAmistad(j, m) {
    if (!j.cuenta) return this.juego.error(j, 'invitado', 'Los invitados no tienen amigos: crea una cuenta.');
    const otra = this.cuentaDe(m.nombre), c = j.cuenta;
    if (!otra) return this.juego.error(j, 'amigo', 'No hay ninguna cuenta con ese nombre.');
    if (otra === c) return this.juego.error(j, 'amigo', 'No puedes agregarte a ti mismo.');
    const yaAmigos = c.amigos.some((n) => clave(n) === clave(otra.nombre));
    if (yaAmigos) return this.juego.error(j, 'amigo', `${otra.nombre} ya es tu amigo.`);
    // si el otro ya te lo había pedido, se acepta directo
    if (c.solicitudes.some((n) => clave(n) === clave(otra.nombre))) return this.responderAmistad(j, { nombre: otra.nombre, si: true });
    otra.solicitudes = listaNombres(otra.solicitudes, MAX_SOLICITUDES);
    if (otra.solicitudes.some((n) => clave(n) === clave(c.nombre))) return this.juego.error(j, 'amigo', `Ya le pediste amistad a ${otra.nombre}.`);
    if (otra.solicitudes.length >= MAX_SOLICITUDES) return this.juego.error(j, 'amigo', `${otra.nombre} tiene demasiadas solicitudes pendientes.`);
    if (c.amigos.length >= MAX_AMIGOS) return this.juego.error(j, 'amigo', `Ya tienes ${MAX_AMIGOS} amigos.`);
    otra.solicitudes.push(c.nombre);
    this.cuentas.guardar();
    this.juego.enviar(j, { t: 'aviso', texto: `Le pediste amistad a ${otra.nombre}.` });
    this.mandarAmigos(j);
    const o = this.conectadoComo(otra.nombre);
    if (o) {
      this.juego.enviar(o, { t: 'aviso', texto: `${c.nombre} quiere ser tu amigo (mira tu lista de amigos).` });
      this.mandarAmigos(o);
    }
    return undefined;
  }

  responderAmistad(j, m) {
    if (!j.cuenta) return this.juego.error(j, 'invitado', 'Los invitados no tienen amigos: crea una cuenta.');
    const c = j.cuenta, otra = this.cuentaDe(m.nombre);
    const i = otra ? c.solicitudes.findIndex((n) => clave(n) === clave(otra.nombre)) : -1;
    if (i < 0) return this.juego.error(j, 'amigo', 'Esa solicitud ya no está.');
    c.solicitudes.splice(i, 1);
    if (m.si === true) {
      otra.amigos = listaNombres(otra.amigos, MAX_AMIGOS);
      if (c.amigos.length >= MAX_AMIGOS || otra.amigos.length >= MAX_AMIGOS) {
        this.cuentas.guardar();
        this.mandarAmigos(j);
        return this.juego.error(j, 'amigo', `Alguno de los dos ya tiene ${MAX_AMIGOS} amigos.`);
      }
      if (!c.amigos.some((n) => clave(n) === clave(otra.nombre))) c.amigos.push(otra.nombre);
      if (!otra.amigos.some((n) => clave(n) === clave(c.nombre))) otra.amigos.push(c.nombre);
      otra.solicitudes = listaNombres(otra.solicitudes, MAX_SOLICITUDES).filter((n) => clave(n) !== clave(c.nombre));
      this.juego.enviar(j, { t: 'aviso', texto: `¡Ahora ${otra.nombre} y tú son amigos!` });
      const o = this.conectadoComo(otra.nombre);
      if (o) { this.juego.enviar(o, { t: 'aviso', texto: `¡${c.nombre} aceptó tu amistad!` }); this.mandarAmigos(o); }
    }
    this.cuentas.guardar();
    this.mandarAmigos(j);
    return undefined;
  }

  quitarAmigo(j, m) {
    if (!j.cuenta) return this.juego.error(j, 'invitado', 'Los invitados no tienen amigos: crea una cuenta.');
    const c = j.cuenta, otra = this.cuentaDe(m.nombre);
    if (!otra) return this.juego.error(j, 'amigo', 'No hay ninguna cuenta con ese nombre.');
    const fuera = (l, n) => (Array.isArray(l) ? l.filter((x) => clave(x) !== clave(n)) : []);
    c.amigos = fuera(c.amigos, otra.nombre);
    c.solicitudes = fuera(c.solicitudes, otra.nombre);
    otra.amigos = fuera(otra.amigos, c.nombre);
    otra.solicitudes = fuera(otra.solicitudes, c.nombre);
    this.cuentas.guardar();
    this.mandarAmigos(j);
    const o = this.conectadoComo(otra.nombre);
    if (o) this.mandarAmigos(o);
    return undefined;
  }

  // ------------------------------------------------------------ comercio

  ocupado(o) { return o.pelea || o.mira || o.trato || o.concurso; }

  pedirTrato(j, m) {
    if (!this.datos) return this.juego.error(j, 'sin_combate', 'Este servidor no tiene Pokémon (faltan los datos de combate).');
    const o = esEntero(m.id, 1, 2 ** 31) ? this.juego.jugadores.get(m.id) : null;
    if (!o || o === j) return this.juego.error(j, 'trato', 'Ese jugador no está.');
    if (this.ocupado(j)) return this.juego.error(j, 'trato', 'Termina lo que estás haciendo primero.');
    if (this.ocupado(o)) return this.juego.error(j, 'trato', `${o.nombre} está ocupado.`);
    // los de la historia (de cualquier región) solo con otros de la historia: si no, se colarían equipos inventados
    if (this.juego.enHistoria(j) !== this.juego.enHistoria(o)) {
      return this.juego.error(j, 'trato', 'Los equipos de la historia solo se cambian con otros jugadores con cuenta (y los de invitado entre invitados).');
    }
    if ([j,o].some(x => this.juego.enHistoria(x) && !this.juego.mercado.abierto(x))) {
      return this.juego.error(j,'trato','Ambos necesitan la primera medalla para intercambiar.');
    }
    const ahora = Date.now();
    for (const t of [...this.tratos]) {
      if (t.estado === 'pedido' && t.hasta < ahora) this.tratos.delete(t);
      else if (t.estado === 'pedido' && t.a === j) return this.juego.error(j, 'trato', 'Ya pediste un intercambio; espera la respuesta.');
    }
    this.tratos.add({ a: j, b: o, estado: 'pedido', hasta: ahora + TIEMPO_PEDIDO, oferta: [null, null], ok: [false, false] });
    this.juego.enviar(j, { t:'pendiente', tipo:'trato', id:o.id, nombre:o.nombre, ms:TIEMPO_PEDIDO });
    this.juego.enviar(o, { t: 'trato_pide', id: j.id, nombre: j.nombre });
    this.juego.enviar(j, { t: 'aviso', texto: `Le pediste un intercambio a ${o.nombre}...` });
    return undefined;
  }

  responderTrato(j, m) {
    const t = [...this.tratos].find((x) => x.estado === 'pedido' && x.b === j && x.a.id === m.id);
    if (!t || t.hasta < Date.now() || this.juego.jugadores.get(t.a.id) !== t.a) {
      if (t) this.tratos.delete(t);
      return this.juego.error(j, 'trato', 'Esa solicitud de intercambio ya no está.');
    }
    this.finPedido(t);
    if (m.si !== true) {
      this.tratos.delete(t);
      this.juego.enviar(t.a, { t: 'aviso', texto: `${j.nombre} no quiso intercambiar.` });
      return undefined;
    }
    if (this.ocupado(t.a) || this.ocupado(j)) { this.tratos.delete(t); return this.juego.error(j, 'trato', 'Alguno de los dos está ocupado.'); }
    t.estado = 'abierto';
    t.a.trato = t; j.trato = t;
    this.mandarTrato(t);
    return undefined;
  }

  ladoEn(t, j) { return t.a === j ? 0 : t.b === j ? 1 : -1; }

  mandarTrato(t, texto = '') {
    [t.a, t.b].forEach((j, lado) => {
      const otro = lado ? t.a : t.b;
      this.juego.enviar(j, {
        t: 'trato', estado: t.estado, con: { id: otro.id, nombre: otro.nombre }, lado,
        ofertas: t.oferta, ok: [...t.ok], texto,
      });
    });
  }

  ofrecer(j, m) {
    const t = j.trato, lado = t ? this.ladoEn(t, j) : -1;
    if (lado < 0 || t.estado !== 'abierto') return this.juego.error(j, 'trato', 'No estás intercambiando.');
    const de = m.de === undefined ? 'equipo' : m.de;
    if (de !== 'equipo' && de !== 'caja') return this.juego.error(j, 'trato', 'Origen inválido.');
    const lista = j[de];
    if (!Array.isArray(lista) || !esEntero(m.i, 0, lista.length - 1) || !lista[m.i])
      return this.juego.error(j, 'trato', de === 'caja' ? 'Ese Pokémon no está en tu PC.' : 'Ese Pokémon no está en tu equipo.');
    t.oferta[lado] = { de, i: m.i, set: structuredClone(lista[m.i]) };
    t.ok = [false, false];
    this.mandarTrato(t);
    return undefined;
  }

  confirmar(j) {
    const t = j.trato, lado = t ? this.ladoEn(t, j) : -1;
    if (lado < 0 || t.estado !== 'abierto') return this.juego.error(j, 'trato', 'No estás intercambiando.');
    if (t.oferta[0] === null || t.oferta[1] === null) return this.juego.error(j, 'trato', 'Los dos tienen que ofrecer un Pokémon.');
    t.ok[lado] = true;
    if (!t.ok[0] || !t.ok[1]) { this.mandarTrato(t); return undefined; }
    if (t.a.pelea || t.b.pelea) return this.cancelarTrato(t, 'Alguno de los dos entró a una pelea.');
    const [a, b] = t.oferta;
    const da = t.a[a.de]?.[a.i], db = t.b[b.de]?.[b.i];
    if (!isDeepStrictEqual(da, a.set) || !isDeepStrictEqual(db, b.set))
      return this.cancelarTrato(t, 'Cambió un Pokémon ofrecido. Vuelvan a empezar.');
    const recibeA = this.alRecibir(alVolver(alIrse(db, t.b), t.a), da), recibeB = this.alRecibir(alVolver(alIrse(da, t.a), t.b), db);
    // La caja puede tener más de seis. Solo se valida el que entra en ella.
    const preparar = (j, oferta, set) => {
      const lista = j[oferta.de].with(oferta.i, set);
      const r = validarEquipo(this.datos, oferta.de === 'caja' ? [set] : lista);
      if (r.error) return r;
      return { lista: oferta.de === 'caja' ? lista.with(oferta.i, r.equipo[0]) : r.equipo };
    };
    const ra = preparar(t.a, a, recibeA.set), rb = preparar(t.b, b, recibeB.set);
    if (ra.error || rb.error) return this.cancelarTrato(t, `El intercambio no se pudo hacer (${ra.error || rb.error}).`);
    t.a[a.de] = ra.lista; t.b[b.de] = rb.lista;
    this.juego.historiaDe(t.a)?.guardarEquipo(t.a);
    this.juego.historiaDe(t.b)?.guardarEquipo(t.b);
    this.atrapar(t.a, [db.especie, recibeA.set.especie]);
    this.atrapar(t.b, [da.especie, recibeB.set.especie]);
    t.estado = 'hecho';
    this.cerrarTrato(t);
    for (const [quien, recibe, de, dio] of [[t.a, recibeA, t.b, da], [t.b, recibeB, t.a, db]]) {
      this.juego.enviar(quien, { t: 'equipo_ok', equipo: quien.equipo, caja: quien.caja, desde: 'comercio' });
      const texto = `¡Intercambio hecho! Le diste ${this.datos.nombreEspecie(dio.especie)} a ${de.nombre} y recibiste ${recibe.nombre}.`
        + (recibe.evoluciono ? ` ¡Y evolucionó a ${this.datos.nombreEspecie(recibe.set.especie)}!` : '');
      this.juego.enviar(quien, { t: 'trato', estado: 'hecho', texto, ofertas: [null, null], ok: [false, false] });
      this.juego.enviar(quien, { t: 'aviso', texto });
    }
    this.juego.log(`intercambio: ${t.a.nombre} (${this.datos.nombreEspecie(da.especie)}) <-> ${t.b.nombre} (${this.datos.nombreEspecie(db.especie)})`);
    return undefined;
  }

  // Lo que pasa al recibir un Pokémon: los que evolucionan por intercambio (con o sin objeto, o por cierto POKéMON:
  // aCambio, lo que diste por él) evolucionan
  alRecibir(s, aCambio = null) {
    const nombre = this.datos.nombreEspecie(s.especie), evo = porIntercambio(this.datos, s, aCambio);
    if (!evo) return { set: { ...s }, nombre, evoluciono: false };
    return { set: { ...s, especie: evo.a, objeto: evo.objeto }, nombre, evoluciono: true };
  }

  cerrarTrato(t) {
    this.tratos.delete(t);
    if (t.a.trato === t) t.a.trato = null;
    if (t.b.trato === t) t.b.trato = null;
  }

  finPedido(t) {
    this.juego.enviar(t.a,{ t:'pendiente',tipo:'trato',id:t.b.id,fin:true });
    this.juego.enviar(t.b,{ t:'trato_retirado',id:t.a.id });
  }

  cancelarTrato(t, texto) {
    if (!t || !this.tratos.has(t)) return;
    const abierto = t.estado === 'abierto';
    this.cerrarTrato(t);
    if (!abierto) return this.finPedido(t);
    for (const j of [t.a, t.b]) {
      if (this.juego.jugadores.get(j.id) !== j) continue;
      this.juego.enviar(j, { t: 'trato', estado: 'cerrado', texto, ofertas: [null, null], ok: [false, false] });
    }
  }
}
