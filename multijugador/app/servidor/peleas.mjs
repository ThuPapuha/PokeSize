// Peleas de Quetzal Online: encuentros en la hierba alta, retos entre jugadores, espectadores y los combates de la
// historia (entrenadores con equipo fijo y encuentros con legendarios; los arma servidor/historia.mjs).
// El motor (combate/motor.mjs) decide todo; los navegadores solo mandan qué quieren hacer
// y aquí se limpia cada acción antes de pasársela. Nada de lo que llega se ejecuta.
import { finPapu } from './jefePapu.mjs';
import { Batalla } from './combate/motor.mjs';
import { Azar, validarEquipo, revisarMovimientos, equipoInicial, salvaje, sinSalud, puedePelear, MAX_EQUIPO } from './combate/pokemon.mjs';
import { salvajesEn, probEncuentro, pesosDe } from '../publico/reglas.js';
import { BatallaDoble } from './combate/dobles.mjs';
import { trucosDe } from './trucos.mjs';

export const MAX_ESPECTADORES = 8;
export const NIVEL_INICIAL = 50;
const TIEMPO_TURNO = 120000; // 2 min para elegir en peleas entre jugadores
const TIEMPO_RETO = 30000;
const PASOS_DE_CALMA = 4; // tras una pelea, unos pasos sin encuentros
export const enPie = (equipo) => (equipo ?? []).filter((s) => s && s.ps !== 0).length; // cuántos pueden pelear
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

// Tabla de encuentros del mapa: { tasa, ranuras: [[min, max, especie] x 12] } (5 en el agua y bajo las rocas)
function tablaValida(t, datos) {
  if (!t || !esEntero(t.tasa, 1, 255) || !Array.isArray(t.ranuras) || !pesosDe(t)) return false;
  return t.ranuras.every((r) => Array.isArray(r) && esEntero(r[0], 1, 100) && esEntero(r[1], r[0], 100) && datos.especie(r[2]));
}

// Copia limpia de lo que manda el navegador: solo campos conocidos y del tipo correcto
export function limpiarAccion(a) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
  if (!['mov', 'cambio', 'huir', 'rendirse', 'objeto'].includes(a.tipo)) return null;
  const r = { tipo: a.tipo };
  if (a.tipo === 'mov' && a.objetivo !== undefined) {
    if (!esEntero(a.objetivo,0,1)) return null;
    r.objetivo = a.objetivo;
  }
  if (a.tipo === 'mov' || a.tipo === 'cambio') {
    if (!esEntero(a.i, -1, 5)) return null;
    r.i = a.i;
  }
  if (a.tipo === 'objeto') { // Poké Ball o medicina; i = a quién (las medicinas)
    if (!esEntero(a.obj, 1, 4095) || (a.i !== undefined && !esEntero(a.i, 0, 5))) return null;
    r.obj = a.obj;
    if (a.i !== undefined) r.i = a.i;
  }
  if (a.tipo === 'mov') for (const k of ['mega', 'z', 'dinamax', 'tera']) r[k] = a[k] === true;
  return r;
}

// Lo que se elige solo si un jugador no contesta a tiempo
function accionPorDefecto(b, lado) {
  const pide = b.peticion(lado);
  if (!pide) return null;
  if (pide.tipo === 'cambio') return { tipo: 'cambio', i: pide.equipo.findIndex((x) => x.ok) };
  const i = pide.movs.findIndex((m) => m.ok);
  return { tipo: 'mov', i };
}

export class Peleas {
  // juego: el Juego del servidor (enviar, difundir, jugadores, mapa, log). datos: DatosCombate o null.
  constructor(juego, datos, { encuentro = null, tiempoTurno = TIEMPO_TURNO } = {}) {
    this.juego = juego;
    this.datos = datos;
    this.lista = new Map();
    this.retos = new Map();
    this.siguiente = 1;
    this.tiempoTurno = tiempoTurno;
    this.probEncuentro = encuentro; // para pruebas: probabilidad fija por paso en hierba
    this.tablas = new Map(); // tabla de encuentros -> si sirve
  }

  // La tabla con la que salen Pokémon donde está j (la hierba, la cueva o el agua), si es válida
  tablaDe(j) {
    const mapa = this.juego.mapaDe(j);
    const tabla = mapa ? salvajesEn(mapa, j.x, j.y, Boolean(j.surf))?.tabla : null;
    return this.siSirve(this.juego.partidas?.tabla(j, tabla) ?? tabla);
  }

  siSirve(tabla) {
    if (!tabla) return null;
    if (!this.tablas.has(tabla)) this.tablas.set(tabla, Boolean(this.datos && tablaValida(tabla, this.datos)));
    return this.tablas.get(tabla) ? tabla : null;
  }

  // Rompió una roca: a veces había un POKéMON debajo (RockSmashWildEncounter)
  bajoLaRoca(j) {
    const tabla = this.siSirve(this.juego.mapaDe(j)?.encuentrosRoca);
    return tabla && !j.pelea && puedePelear(j.equipo) && Math.random() < (this.probEncuentro ?? probEncuentro(tabla.tasa)) ? tabla : null;
  }

  get activas() { return Boolean(this.datos); }

  // Al entrar un jugador
  preparar(j) {
    j.equipo = this.datos ? equipoInicial(this.datos, NIVEL_INICIAL) : [];
    j.pelea = null;
    j.mira = null;
    j.calma = 0;
  }

  infoBienvenida(j) {
    if (!this.datos) return { activo: false };
    const hierba = [...this.juego.mapas.values()].some((m) => this.siSirve(m.encuentros));
    return { activo: true, equipo: j.equipo, equipables: this.datos.equipables, hierba, espectadores: MAX_ESPECTADORES };
  }

  idPelea(j) { return j.pelea ? j.pelea.id : 0; }

  // ------------------------------------------------------------ mensajes

  mensaje(j, m) {
    if (!this.datos) return this.juego.error(j, 'sin_combate', 'Este servidor no tiene datos de combate (falta extraerlos de la ROM).');
    switch (m.t) {
      case 'equipo': return this.cambiarEquipo(j, m);
      case 'accion': return this.accion(j, m);
      case 'espectar': return this.espectar(j, m);
      case 'dejar': return this.dejarDeMirar(j, true);
      case 'retar': return this.retar(j, m);
      case 'reto_cancelar': {
        const r = this.retos.get(`${m.id}:${j.id}`);
        if (r?.de === j) this.retirar(r);
        return;
      }
      case 'responder': return this.responder(j, m);
      default: return this.juego.error(j, 'tipo_desconocido', 'No conozco ese mensaje.');
    }
  }

  cambiarEquipo(j, m) {
    if (j.pelea) return this.juego.enviar(j, { t: 'equipo_error', texto: 'No puedes cambiar tu equipo en plena pelea.' });
    const r = validarEquipo(this.datos, m.equipo);
    if (r.error) return this.juego.enviar(j, { t: 'equipo_error', texto: r.error });
    const historia = this.juego.historiaDe(j);
    // en la historia: el equipo no se inventa y lo que llevan sale de la mochila (y lo que les quitas vuelve)
    // y los movimientos, como en el juego: los que ya aprendió por nivel y los de sus MT (de invitado, todas)
    const enHistoria = Boolean(historia?.activa(j));
    const no = historia?.revisarEquipo(j, r.equipo)
      ?? revisarMovimientos(this.datos, r.equipo, { mochila: enHistoria && j.mochila instanceof Map ? j.mochila : null, anteriores: enHistoria ? j.equipo : null })
      ?? this.juego.mochila?.revisarObjetos(j, r.equipo);
    if (no) return this.juego.enviar(j, { t: 'equipo_error', texto: no, equipo: j.equipo });
    // los PS y el estado los pone el servidor (en la historia, los que tenían; si no, como nuevos)
    j.equipo = historia?.activa(j) ? historia.conSalud(j, r.equipo) : sinSalud(r.equipo);
    historia?.guardarEquipo(j);
    // al reordenar, el que te sigue va con su lugar nuevo (lo manda la ventana del equipo)
    if (Number.isInteger(m.sigue) && m.sigue >= -1 && m.sigue < j.equipo.length) this.juego.ponerSigue?.(j, m.sigue);
    this.juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo });
  }

  // Lo del jugador que va a la pelea: en la historia, su mochila (se gasta) y la caja (lo que atrapa con el
  // equipo lleno se va ahí); de invitado, nada (de todo sin límite)
  // y las mecánicas especiales que ya desbloqueó (servidor/trucos.mjs)
  ladoDe(j) {
    const historia = this.juego.historiaDe(j)?.activa(j) && j.mochila instanceof Map;
    return { nombre: j.nombre, equipo: j.equipo, ...(historia ? { mochila: j.mochila, caja: true } : {}), ...this.trucos(j) };
  }

  trucos(j) {
    const t = trucosDe(this.juego, this.datos, j);
    return t ? { trucosPermitidos: t } : {};
  }

  // ------------------------------------------------------------ encuentros

  // Se llama después de cada paso válido
  alPisar(j) {
    const repelente = this.juego.mochila?.repele(j); // cuenta cada paso, como en el juego
    const tabla = this.tablaDe(j);
    if (!tabla || j.pelea || !puedePelear(j.equipo)) return;
    if (j.calma > 0) { j.calma--; return; }
    if (repelente) return;
    // como en el juego: tasa*16 de 2880 por paso (tasa 20 = 11 %)
    const p = this.probEncuentro ?? probEncuentro(tabla.tasa);
    if (Math.random() >= p) return;
    this.empezarSalvaje(j, tabla);
  }

  // Dónde es la pelea, para las Poké Balls que miran eso (combate/objetos.mjs)
  lugarDe(j, pesca = false) {
    const mapa = this.juego.mapaDe(j);
    return { agua: Boolean(j.surf || mapa?.sumergido), pesca, oscuro: Boolean(mapa && mapa.cielo !== true && mapa.encuentros), atrapados: j.dex?.atrapados };
  }

  empezarSalvaje(j, tabla, { pesca = false, movimientos = null } = {}) { // movimientos: los que lleva cada especie, si no son los de su nivel
    const azar = new Azar();
    // el salvaje sale a un nivel parecido al de tu primer Pokémon (en la historia, al nivel de la zona)
    const s = salvaje(this.datos, tabla, azar, this.juego.historiaDe(j)?.activa(j) ? 0 : j.equipo[0].nivel);
    if (!s) return;
    this.tirarShiny(j, s.set);
    if (movimientos?.get(s.set.especie)?.length) s.set.movimientos = [...movimientos.get(s.set.especie)];
    const suyo = this.juego.partidas?.lado(j); // en una partida (el SAFARI, un concurso) se pelea con lo de la partida
    const b = new Batalla({
      datos: this.datos, azar, tipo: 'salvaje', lugar: this.lugarDe(j, pesca),
      lados: [
        suyo ? { ...suyo, ...this.trucos(j) } : this.ladoDe(j),
        { nombre: 'Salvaje', equipo: [s.set], ivs: [s.ivs], ia: true, salvaje: true },
      ],
    });
    this.crear(b, [j, null], 'salvaje', suyo ? { partida: j.partida.tipo, aparte: suyo.equipo !== j.equipo } : {});
  }

  // ¿Sale shiny? (servidor/shiny.mjs: 1 de 4096, o lo que ponga el admin; con el Amuleto Iris activo, 3 veces más).
  // Se tira aparte del azar de la pelea, para que el resto salga igual.
  tirarShiny(j, set) {
    const p = this.juego.probShiny?.(j) ?? 0;
    if (p > 0 && Math.random() < p) set.shiny = true;
  }

  // ------------------------------------------------------------ combates de la historia

  // r: { nombre, sets, trucos, intro, estilo } (de Historia.equipoRival); paso: el id del paso que se cumple al ganar
  // extra: { ruta, rutaI } para los entrenadores de los caminos (ver entrenadores.mjs); npc: { s } el sprite del NPC que
  // te reta (el navegador saca de ahí su dibujo de frente en la pelea)
  empezarEntrenador(j, r, paso, extra = {}) {
    if (j.pelea || !puedePelear(j.equipo)) return;
    const v = validarEquipo(this.datos, r.sets);
    if (v.error) { this.juego.log(`Aviso: el equipo de ${r.nombre} (${paso}) no valió: ${v.error}`); return; }
    // El límite de los equipos enviados o guardados sigue siendo 100.
    if (extra.jefePapu) for (const p of v.equipo) p.nivel = 120;
    const Motor = r.doble && enPie(j.equipo) >= 2 && v.equipo.length >= 2 ? BatallaDoble : Batalla;
    const b = new Motor({
      datos: this.datos, azar: new Azar(), tipo: 'entrenador',
      lados: [
        this.ladoDe(j),
        {
          nombre: r.nombre, equipo: v.equipo, ivs: r.sets.map((s) => s.ivs), ia: true, entrenador: true, trucos: r.trucos, intro: r.intro,
          ...(Array.isArray(r.mochila) && r.mochila.length ? { mochila: new Map(r.mochila) } : {}), // sus medicinas (líderes y liga)
        },
      ],
    });
    this.crear(b, [j, null], 'entrenador', { historia: paso, estilo: r.estilo ?? null, ...extra });
  }

  // Un legendario jefe de la historia (no se atrapa ni deja huir; con grillete, empieza más fuerte): ver Batalla
  empezarJefe(j, set, paso, { grillete = false, intro = '', estilo = 'legendario' } = {}) {
    if (j.pelea || !puedePelear(j.equipo)) return;
    const v = validarEquipo(this.datos, [set]);
    if (v.error) { this.juego.log(`Aviso: el jefe de ${paso} no valió: ${v.error}`); return; }
    const b = new Batalla({
      datos: this.datos, azar: new Azar(), tipo: 'salvaje',
      lados: [this.ladoDe(j), { nombre: 'Jefe', equipo: v.equipo, ivs: [set.ivs], ia: true, salvaje: true, jefe: { grillete }, intro }],
    });
    this.crear(b, [j, null], 'salvaje', { historia: paso, estilo });
  }

  // Un Pokémon de la historia que se puede atrapar (los legendarios del final)
  empezarFijo(j, set, paso, estilo = null, { ticketPapu = null } = {}) {
    if (j.pelea || !puedePelear(j.equipo)) return;
    const v = validarEquipo(this.datos, [set]);
    if (v.error) { this.juego.log(`Aviso: el encuentro de ${paso} no valió: ${v.error}`); return; }
    if (!ticketPapu) this.tirarShiny(j, v.equipo[0]); // los que se pueden atrapar también pueden salir shiny (como en los juegos)
    const b = new Batalla({
      datos: this.datos, azar: new Azar(), tipo: 'salvaje', lugar: this.lugarDe(j),
      lados: [this.ladoDe(j), { nombre: 'Salvaje', equipo: v.equipo, ivs: [set.ivs], ia: true, salvaje: true }],
    });
    this.crear(b, [j, null], 'salvaje', { historia: paso, estilo, ticketPapu });
  }

  // ------------------------------------------------------------ retos entre jugadores

  retirar(r) {
    this.retos.delete(`${r.a.id}:${r.de.id}`);
    this.juego.enviar(r.de, { t:'pendiente', tipo:'reto', id:r.a.id, fin:true });
    this.juego.enviar(r.a, { t:'reto_retirado', id:r.de.id });
  }

  retar(j, m) {
    const o = this.juego.jugadores.get(m.id);
    if (j.pelea) return this.juego.error(j, 'peleando', 'Ya estás peleando.');
    if (!j.equipo.length) return this.juego.error(j, 'reto_malo', 'Necesitas al menos un Pokémon para retar.');
    if (!esEntero(m.id, 1, 2 ** 31) || !o || o === j) return this.juego.error(j, 'reto_malo', 'Ese jugador no está.');
    if (!o.equipo.length) return this.juego.error(j, 'reto_malo', `${o.nombre} todavía no tiene Pokémon.`);
    if (o.pelea) return this.juego.error(j, 'reto_ocupado', `${o.nombre} ya está peleando.`);
    if (o.concurso) return this.juego.error(j, 'reto_ocupado', `${o.nombre} está en un CONCURSO POKéMON.`);
    if ([j, o].some((q) => q.partida?.tipo === 'frente')) return this.juego.error(j, 'reto_ocupado', 'En pleno desafío no se puede.');
    if (o.mapa !== j.mapa) return this.juego.error(j, 'reto_malo', `${o.nombre} no está aquí.`);
    const ahora = Date.now();
    for (const [k, r] of this.retos) if (r.hasta < ahora) this.retos.delete(k);
    const doble = m.doble === true;
    if (doble && Math.min(j.equipo.length,o.equipo.length) < 2) return this.juego.error(j,'reto_malo','El combate doble requiere dos Pokémon por jugador.');
    for (const r of this.retos.values()) if (r.de === j || r.a === o) {
      return this.juego.error(j,'reto_ocupado','Hay un reto pendiente. Espera la respuesta o cancélalo.');
    }
    this.retos.set(`${o.id}:${j.id}`, { de: j, a: o, doble, hasta: ahora + TIEMPO_RETO });
    this.juego.enviar(j, { t:'pendiente', tipo:'reto', id:o.id, nombre:o.nombre, ms:TIEMPO_RETO });
    this.juego.enviar(o, { t: 'reto', id: j.id, nombre: j.nombre, doble });
    this.juego.enviar(j, { t: 'aviso', texto: `Retaste a ${o.nombre}. Esperando respuesta...` });
  }

  responder(j, m) {
    if (!esEntero(m.id, 1, 2 ** 31)) return this.juego.error(j, 'reto_malo', 'Respuesta inválida.');
    const clave = `${j.id}:${m.id}`, r = this.retos.get(clave);
    if (r) this.retirar(r);
    if (!r || r.hasta < Date.now() || this.juego.jugadores.get(r.de.id) !== r.de) return this.juego.error(j, 'reto_vencido', 'Ese reto ya no está.');
    if (m.si !== true) { this.juego.enviar(r.de, { t: 'aviso', texto: `${j.nombre} no aceptó tu reto.` }); return; }
    if (j.pelea || r.de.pelea || r.de.concurso) return this.juego.error(j, 'reto_ocupado', 'Alguno de los dos ya está peleando.');
    if (!j.equipo.length || !r.de.equipo.length) return this.juego.error(j, 'reto_malo', 'Los dos necesitan al menos un Pokémon.');
    if (r.doble && Math.min(j.equipo.length,r.de.equipo.length) < 2) return this.juego.error(j,'reto_malo','Necesitan dos Pokémon por lado.');
    const Motor = r.doble ? BatallaDoble : Batalla;
    const b = new Motor({
      datos: this.datos, tipo: 'jugadores',
      lados: [ // como nuevos
        { nombre: r.de.nombre, equipo: sinSalud(r.de.equipo), ...this.trucos(r.de) },
        { nombre: j.nombre, equipo: sinSalud(j.equipo), ...this.trucos(j) },
      ],
    });
    this.crear(b, [r.de, j], 'jugadores');
  }

  // ------------------------------------------------------------ ciclo de una pelea

  crear(b, jugadores, tipo, extra = {}) {
    const pelea = { id: this.siguiente++, b, jugadores, tipo, espectadores: new Set(), reloj: null, ...extra };
    let eventos;
    try { eventos = b.iniciar(); } catch (e) {
      this.juego.log(`error al empezar una pelea: ${e.stack || e}`);
      return;
    }
    this.lista.set(pelea.id, pelea);
    const nombres = b.lados.map((l) => l.nombre);
    jugadores.forEach((j, lado) => {
      if (!j) return;
      this.dejarDeMirar(j, false);
      if (j.trato) this.juego.social?.cancelarTrato(j.trato, `${j.nombre} entró a una pelea.`);
      j.pelea = pelea;
      if (this.juego.mochila?.apuesta(j, pelea)) b.lados[lado].multa = this.juego.mochila.multa(j); // (se lo dice la pregunta de rendirse)
      for (const [k, r] of this.retos) if (r.de === j || r.a === j) this.retirar(r);
      this.juego.enviar(j, { t: 'combate', pelea: pelea.id, rol: 'jugador', lado, tipo, estilo: pelea.estilo ?? null, npc: pelea.npc ?? null, nombres, ...(pelea.partida === 'frente' ? { techo: true } : {}), estado: b.estado(), eventos, pide: b.peticion(lado), ...(pelea.torneo ? { torneo: pelea.torneo } : {}) });
      this.juego.difundir({ t: 'peleando', id: j.id, pelea: pelea.id });
    });
    const quienes = jugadores.filter(Boolean).map((j) => j.nombre).join(' contra ');
    const contra = tipo === 'salvaje' ? ` contra ${b.activo(1) && this.datos.nombreEspecie(b.activo(1).especie)}${b.activo(1)?.shiny ? ' ✦ SHINY' : ''}`
      : tipo === 'entrenador' ? ` contra ${b.lados[1].nombre}` : '';
    this.juego.log(`pelea #${pelea.id} (${tipo}): ${quienes}${contra}${pelea.historia ? ` [historia: ${pelea.historia}]` : ''}`);
    this.programarReloj(pelea);
  }

  accion(j, m) {
    const pelea = j.pelea;
    if (!pelea) return this.juego.error(j, 'sin_pelea', 'No estás peleando.');
    const lado = pelea.jugadores.indexOf(j);
    const a = limpiarAccion(m.a);
    if (!a) return this.juego.enviar(j, { t: 'combate_error', texto: 'Acción inválida.', pide: pelea.b.peticion(lado) });
    let r;
    try { r = pelea.b.elegir(lado, a); } catch (e) {
      this.juego.log(`error en la pelea #${pelea.id}: ${e.stack || e}`);
      return this.cerrar(pelea, 'error');
    }
    if (r.error) return this.juego.enviar(j, { t: 'combate_error', texto: r.error, pide: pelea.b.peticion(lado) });
    if (r.siguiente) return this.juego.enviar(j,{ t:'combate_pide', pelea:pelea.id, pide:pelea.b.peticion(lado) });
    if (!r.eventos) return this.juego.enviar(j, { t: 'combate_espera', texto: 'Esperando al rival...' });
    this.difundir(pelea, r.eventos);
  }

  // Manda los eventos a los dos lados y a los espectadores; luego pide la siguiente decisión
  difundir(pelea, eventos) {
    const b = pelea.b;
    if (b.fase === 'fin') eventos = [...eventos, ...(this.juego.mochila?.textosFin(pelea) ?? [])]; // premio o sin Pokémon
    const s = JSON.stringify({ t: 'combate_ev', pelea: pelea.id, eventos, estado: b.estado() });
    for (const j of pelea.jugadores) if (j) j.con.enviar(s);
    for (const j of pelea.espectadores) j.con.enviar(s);
    if (b.fase === 'fin') return this.cerrar(pelea, b.resultado);
    pelea.jugadores.forEach((j, lado) => {
      const pide = j ? b.peticion(lado) : null;
      if (pide) this.juego.enviar(j, { t: 'combate_pide', pelea: pelea.id, pide });
    });
    this.programarReloj(pelea);
  }

  programarReloj(pelea) {
    clearTimeout(pelea.reloj);
    if (pelea.tipo !== 'jugadores' || pelea.b.fase === 'fin') return;
    pelea.reloj = setTimeout(() => this.tiempoAgotado(pelea), this.tiempoTurno);
    pelea.reloj.unref?.();
  }

  tiempoAgotado(pelea) {
    if (this.lista.get(pelea.id) !== pelea) return;
    const b = pelea.b;
    // En dobles aún puede faltar una segunda orden de este entrenador.
    for (const lado of [...b.espera]) for (let puesto = 0; puesto < 2 && b.espera.includes(lado); puesto++) {
      const a = accionPorDefecto(b, lado);
      let r;
      try { r = a ? b.elegir(lado, a) : { error: 'nada' }; } catch { r = { error: 'excepción' }; }
      if (r.error) {
        b.ev = [];
        b.t(`${b.lados[lado].nombre} no eligió a tiempo.`);
        b.terminar(1 - lado, 'rendicion');
        return this.difundir(pelea, b.sacarEventos());
      }
      if (r.eventos) {
        const aviso = { e: 'txt', t: `Se acabó el tiempo: se eligió solo por ${b.lados[lado].nombre}.` };
        return this.difundir(pelea, [aviso, ...r.eventos]);
      }
      if (!r.siguiente) break;
    }
  }

  // Termina la pelea y libera a todos (motivo: el de la batalla, 'desconexion' o 'error')
  cerrar(pelea, motivo) {
    if (this.lista.get(pelea.id) !== pelea) return;
    this.lista.delete(pelea.id);
    clearTimeout(pelea.reloj);
    const fin = { t: 'combate_fin', pelea: pelea.id, ganador: pelea.b.ganador, motivo };
    const publico = [...pelea.espectadores];
    for (const j of pelea.espectadores) { j.mira = null; this.juego.enviar(j, fin); }
    pelea.espectadores.clear();
    for (const j of pelea.jugadores) {
      if (!j || j.pelea !== pelea) continue;
      j.pelea = null;
      j.calma = PASOS_DE_CALMA;
      this.juego.enviar(j, fin);
      this.juego.difundir({ t: 'peleando', id: j.id, pelea: 0 });
    }
    if (motivo !== 'error') this.alTerminar(pelea);
    if (pelea.torneo) this.juego.coliseo?.alTerminar(pelea, motivo, publico); // el torneo de la Isla Coliseo sigue
  }

  // Lo que deja una pelea: la Pokédex (lo que viste), y contra salvajes la experiencia, los EVs, los niveles,
  // las evoluciones (se preguntan) y el Pokémon atrapado. Contra entrenadores (la historia) la experiencia se gana con cada Pokémon
  // que cae, así que el equipo se guarda aunque pierdas. El equipo nuevo se vuelve a validar y se le manda al jugador.
  alTerminar(pelea) {
    const b = pelea.b;
    pelea.jugadores.forEach((j, lado) => {
      if (!j || this.juego.jugadores.get(j.id) !== j) return;
      const historia = this.juego.historiaDe(j);
      this.juego.social?.verEspecies(j, b.vistas(lado));
      if (this.juego.partidas?.alTerminar(j, pelea, lado)) return;
      const gano = b.ganador === lado && ['debilitados', 'captura'].includes(b.resultado);
      // en la historia los PS se quedan: el equipo se guarda también si huyes o pierdes contra un salvaje
      if ((pelea.tipo === 'salvaje' && (gano || historia?.activa(j))) || (pelea.tipo === 'entrenador' && b.fase === 'fin')) {
        const nuevo = b.equipoFinal(lado);
        const capturado = gano ? b.lados[lado].capturado : null;
        // en la historia, lo que se atrapa con el equipo lleno se va a la caja
        const aCaja = capturado && historia?.activa(j) && nuevo.length >= MAX_EQUIPO;
        if (capturado && !aCaja) nuevo.push(capturado);
        const r = validarEquipo(this.datos, nuevo);
        if (r.error) this.juego.log(`Aviso: el equipo de ${j.nombre} tras la pelea #${pelea.id} no valió (${r.error})`);
        else {
          j.equipo = r.equipo;
          let caja;
          if (aCaja) {
            const c = validarEquipo(this.datos, [capturado]);
            if (!c.error) { historia.alCapturar(j, c.equipo[0]); caja = j.caja; }
          }
          if (capturado) this.juego.social?.atrapar(j, [capturado.especie]);
          if (capturado?.shiny) { // todo el servidor se entera (como un logro)
            const texto = `¡${j.nombre} atrapó un ${this.datos.nombreEspecie(capturado.especie)} shiny!`;
            this.juego.difundir?.({ t: 'aviso', texto });
            this.juego.log(texto);
          }
          historia?.guardarEquipo(j);
          this.juego.enviar(j, { t: 'equipo_ok', equipo: r.equipo, desde: 'pelea', caja });
          b.lados[lado].equipo.forEach((p, i) => { if (p.subio) this.juego.evoluciones?.ofrecer(j, i); });
          if (aCaja) this.juego.enviar(j, { t: 'aviso', texto: 'Tu equipo está lleno: el Pokémon que atrapaste se fue a tu caja.' });
        }
      }
      // si no te quedó nadie, lo que dice la historia al perder se dice ya en el Centro Pokémon (o en tu casa)
      const apagon = pelea.apagones?.[lado] !== undefined;
      const textos = pelea.historia && b.fase === 'fin' ? historia?.alTerminarPelea(j, pelea, lado, apagon) : null;
      if (pelea.ruta && b.fase === 'fin') this.juego.entrenadores?.alTerminar(j, pelea, lado);
      if (pelea.enBase && b.fase === 'fin') this.juego.bases?.alTerminar(j, pelea, lado);
      this.juego.mochila?.alTerminar(j, pelea, lado, textos ?? []);
      if (gano && b.fase === 'fin' && (pelea.jefePapu || pelea.ticketPapu)) finPapu(historia, j, pelea);
      this.juego.partidas?.trasPelea(j);
    });
  }

  // ------------------------------------------------------------ espectadores

  espectar(j, m) {
    const o = esEntero(m.id, 1, 2 ** 31) ? this.juego.jugadores.get(m.id) : null;
    if (!o || !o.pelea) return this.juego.error(j, 'no_pelea', 'Ese jugador no está peleando.');
    if (j.pelea) return this.juego.error(j, 'peleando', 'Termina tu pelea primero.');
    const pelea = o.pelea;
    if (j.mira === pelea) return;
    // las del torneo del Coliseo tienen gradas grandes
    if (pelea.espectadores.size >= (pelea.torneo?.publico ?? MAX_ESPECTADORES)) return this.juego.error(j, 'lleno', 'Ya hay demasiada gente mirando esa pelea.');
    this.dejarDeMirar(j, false);
    pelea.espectadores.add(j);
    j.mira = pelea;
    const b = pelea.b;
    this.juego.enviar(j, {
      t: 'combate', pelea: pelea.id, rol: 'espectador', lado: pelea.jugadores.indexOf(o), tipo: pelea.tipo, estilo: pelea.estilo ?? null, npc: pelea.npc ?? null,
      nombres: b.lados.map((l) => l.nombre), estado: b.estado(), eventos: [], pide: null, ...(pelea.torneo ? { torneo: pelea.torneo } : {}),
    });
    if (pelea.torneo) this.juego.coliseo?.cambioPublico(pelea); // las gradas
  }

  dejarDeMirar(j, avisar) {
    if (!j.mira) return;
    const pelea = j.mira;
    pelea.espectadores.delete(j);
    const id = pelea.id;
    j.mira = null;
    if (pelea.torneo && this.lista.get(id) === pelea) this.juego.coliseo?.cambioPublico(pelea);
    if (avisar) this.juego.enviar(j, { t: 'combate_fin', pelea: id, ganador: null, motivo: 'dejar' });
  }

  // ------------------------------------------------------------ desconexión

  alSalir(j) {
    this.dejarDeMirar(j, false);
    for (const [k, r] of this.retos) if (r.de === j || r.a === j) this.retirar(r);
    const pelea = j.pelea;
    if (!pelea) return;
    const b = pelea.b, lado = pelea.jugadores.indexOf(j);
    j.pelea = null;
    if (pelea.tipo === 'jugadores' && b.fase !== 'fin') {
      b.ev = [];
      b.t(`${j.nombre} se desconectó.`);
      b.terminar(1 - lado, 'rendicion');
      this.difundir(pelea, b.sacarEventos());
    } else this.cerrar(pelea, 'desconexion');
  }

  cerrarTodo() { for (const p of [...this.lista.values()]) clearTimeout(p.reloj); }
}
