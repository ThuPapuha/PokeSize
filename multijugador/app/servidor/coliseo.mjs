// La ISLA COLISEO: torneos entre amigos. Solo llegan los CAMPEONES de la LIGA de Kanto, Johto o Hoenn (el barco de cada
// región: el transporte `coliseo-barco` de su proyecto, con `soloCampeones`). En la isla, la RECEPCIONISTA abre la ventana
// del torneo (tecla J en cualquier lado): se arma un torneo a la vez, de 4, 8 o 16 jugadores, con reglas (todos al
// mismo nivel y un límite de POKéMON). Se inscribe uno con una copia de su equipo (lo de la historia no se toca: ni
// experiencia, ni PS). Cuando se llena (o quien lo organizó lo empieza), se sortea la llave de eliminación directa y
// el servidor llama a cada pareja a un ring del coliseo: los pone frente a frente y empieza la pelea (tipo 'jugadores',
// sin mochila, con el motor de siempre). Quien gana pasa a la siguiente ronda; quien no se presenta en 90 s, pierde.
// Todo se puede mirar (las gradas: hasta MAX_PUBLICO por pelea), todo el servidor se entera (anuncios), los finalistas
// tienen su entrada y el campeón su trofeo. Los campeones quedan en el SALÓN (cuentas/coliseo.json).
import fs from 'node:fs';
import { Batalla } from './combate/motor.mjs';
import { validarEquipo, sinSalud, MAX_EQUIPO } from './combate/pokemon.mjs';
import { RINGS_DISENO } from '../herramientas/disenos/coliseo.mjs';
import { DIRECCIONES, celda } from '../publico/reglas.js';

export const REGION_ISLA = 'coliseo';
export const MAPA_ISLA = '91.0';
export const TAMANOS = [4, 8, 16];
export const NIVELES = [50, 100];
export const LIMITES = [3, 4, 6];
export const MAX_PUBLICO = 40; // espectadores de una pelea del torneo (las demás: MAX_ESPECTADORES)
export const MAX_SALON = 30;
export const TIPOS_COLISEO = new Set(['coliseo', 'coliseo_crear', 'coliseo_inscribir', 'coliseo_salir', 'coliseo_empezar', 'coliseo_cancelar', 'coliseo_mirar']);
const MAX_GRADAS = 24; // cuántos del público se dibujan en las gradas (el total se dice aparte)
const MAX_REPETIR = 2; // empates seguidos antes de decidir por la semilla
const OPUESTA = { 1: 2, 2: 1, 3: 4, 4: 3 };
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const minus = (s) => String(s).toLocaleLowerCase('es');

// Dónde se para cada uno en cada ring: a la izquierda mirando a la derecha y al revés (el 0 es el GRAN RING)
export const RINGS = RINGS_DISENO.map((r, i) => {
  const y = r.y + Math.floor(r.h / 2);
  return { i, nombre: ['GRAN RING', 'RING ZAFIRO', 'RING AMATISTA', 'RING JADE', 'RING ÁMBAR'][i], a: { x: r.x + 1, y, dir: 4 }, b: { x: r.x + r.w - 2, y, dir: 3 } };
});

// El orden de las semillas en una llave de n (potencia de 2): 1 contra n, y los mejores no se ven hasta el final
export function ordenSemillas(n) {
  let o = [1];
  while (o.length < n) { const m = o.length * 2 + 1; o = o.flatMap((s) => [s, m - s]); }
  return o;
}

// Nombre de la ronda r de R (la última es la final)
export function nombreRonda(r, R) {
  const faltan = R - 1 - r;
  return ['FINAL', 'SEMIFINAL', 'CUARTOS DE FINAL', 'OCTAVOS DE FINAL'][faltan] ?? `RONDA ${r + 1}`;
}

const partida = (a, b) => ({ a, b, ganador: null, estado: 'espera', ring: null, pelea: 0, wo: null, repetir: 0 });

// La llave para n inscritos (2..16): las rondas con sus partidas { a, b } (índices de los inscritos; null = libre o
// por definir). La primera ronda sale de un sorteo; los huecos (si no se llenó) son pases libres de las primeras semillas.
export function armarLlave(n, azar = Math.random) {
  const S = Math.max(2, 2 ** Math.ceil(Math.log2(Math.max(2, n))));
  const semillas = [...Array(n).keys()];
  for (let i = semillas.length - 1; i > 0; i--) { const k = Math.floor(azar() * (i + 1)); [semillas[i], semillas[k]] = [semillas[k], semillas[i]]; }
  const orden = ordenSemillas(S), rondas = [];
  const primera = [];
  for (let k = 0; k < S / 2; k++) {
    const sa = orden[2 * k], sb = orden[2 * k + 1];
    primera.push(partida(sa <= n ? semillas[sa - 1] : null, sb <= n ? semillas[sb - 1] : null));
  }
  rondas.push(primera);
  for (let c = S / 4; c >= 1; c /= 2) rondas.push(Array.from({ length: c }, () => partida(null, null)));
  return rondas;
}

// Las reglas pedidas, revisadas (o null)
export function limpiarReglas(m) {
  if (!TAMANOS.includes(m?.tam) || !NIVELES.includes(m?.nivel) || !LIMITES.includes(m?.limite)) return null;
  return { tam: m.tam, nivel: m.nivel, limite: m.limite };
}

// La copia del equipo para el torneo: los elegidos (lugares en tu equipo), todos al nivel de la regla, sin PS ni estado
export function equipoTorneo(datos, equipo, elegidos, { nivel, limite }) {
  if (!Array.isArray(equipo) || !equipo.length) return { error: 'Necesitas POKéMON en tu equipo.' };
  if (!Array.isArray(elegidos) || !elegidos.length || elegidos.length > Math.min(limite, MAX_EQUIPO)) {
    return { error: `Elige de 1 a ${limite} POKéMON de tu equipo.` };
  }
  if (!elegidos.every((i) => esEntero(i, 0, equipo.length - 1)) || new Set(elegidos).size !== elegidos.length) {
    return { error: 'Esos POKéMON no están en tu equipo.' };
  }
  const sets = elegidos.map((i) => { const { ps, estado, exp, ...s } = equipo[i]; return { ...structuredClone(s), nivel }; });
  const r = validarEquipo(datos, sets);
  return r.error ? { error: `Tu equipo no vale para el torneo: ${r.error}` } : { equipo: sinSalud(r.equipo) };
}

export class Coliseo {
  // juego: el Juego del servidor; datos: DatosCombate; archivo: donde se guarda el SALÓN de campeones (null = en memoria)
  // tiempos (para las pruebas): llamado y final (ms entre llamar y pelear), ausente (W.O.), ronda (pausa entre rondas),
  // inscripcion (cuánto puede estar abierta), reintento (cada cuánto se revisa a quien falta), siguiente (tras cada pelea)
  constructor(juego, datos, { archivo = null, tiempos = {}, azar = Math.random } = {}) {
    this.juego = juego;
    this.datos = datos;
    this.archivo = archivo;
    this.azar = azar;
    this.t = {
      llamado: 6000, final: 12000, ausente: 90000, ronda: 5000, inscripcion: 15 * 60000, reintento: 3000, siguiente: 1500, ...tiempos,
    };
    this.torneo = null;
    this.siguiente = 1;
    this.salon = [];
    this.relojes = new Set();
    this.prontoReloj = null;
    this.leer();
  }

  // ------------------------------------------------------------ el salón de campeones (archivo)

  leer() {
    if (!this.archivo) return;
    try {
      const d = JSON.parse(fs.readFileSync(this.archivo, 'utf8'));
      this.salon = (Array.isArray(d?.salon) ? d.salon : []).filter((e) => e && typeof e.nombre === 'string').slice(0, MAX_SALON);
      if (esEntero(d?.siguiente, 1, 2 ** 31)) this.siguiente = d.siguiente;
    } catch (e) {
      if (e.code !== 'ENOENT') this.juego.log?.(`Aviso: no pude leer ${this.archivo} (${e.message}); el salón empieza vacío.`);
    }
  }

  escribir() {
    if (!this.archivo) return;
    try {
      fs.writeFileSync(`${this.archivo}.tmp`, `${JSON.stringify({ salon: this.salon, siguiente: this.siguiente }, null, 1)}\n`);
      fs.renameSync(`${this.archivo}.tmp`, this.archivo);
    } catch (e) { this.juego.log?.(`Aviso: no pude guardar ${this.archivo}: ${e.message}`); }
  }

  // ------------------------------------------------------------ relojes

  despues(ms, fn) {
    const r = setTimeout(() => { this.relojes.delete(r); fn(); }, ms);
    r.unref?.();
    this.relojes.add(r);
    return r;
  }

  quitarReloj(r) { if (r) { clearTimeout(r); this.relojes.delete(r); } }

  cerrar() { for (const r of this.relojes) clearTimeout(r); this.relojes.clear(); clearTimeout(this.prontoReloj); }

  // ------------------------------------------------------------ quién es quién

  enIsla(j) { return this.juego.mapaDe(j)?.region === REGION_ISLA; }

  claveDe(j) { return j.cuenta ? `c:${minus(j.cuenta.origen ?? j.cuenta.nombre)}` : `i:${minus(j.nombre)}`; }

  // El jugador conectado de un inscrito (o null)
  vivo(ins) {
    const j = ins?.j;
    return j && this.juego.jugadores.get(j.id) === j ? j : null;
  }

  inscritoDe(j) {
    const t = this.torneo, k = this.claveDe(j);
    return t ? t.inscritos.findIndex((x) => x.clave === k) : -1;
  }

  // ¿Puede pelear ya? (conectado, en la isla y sin otra pelea)
  listo(ins) {
    const j = this.vivo(ins);
    return j && this.enIsla(j) && !j.pelea ? j : null;
  }

  // ------------------------------------------------------------ lo que ven los navegadores

  vista() {
    const t = this.torneo;
    if (!t) return null;
    const R = t.rondas?.length ?? 0;
    return {
      id: t.id, estado: t.estado, tam: t.tam, nivel: t.nivel, limite: t.limite, ronda: t.ronda,
      organiza: t.inscritos[t.organiza]?.nombre ?? null, campeon: t.campeon ?? null, creado: t.creado,
      inscritos: t.inscritos.map((x) => ({
        nombre: x.nombre, personaje: x.personaje, colores: x.colores, partes: x.partes, region: x.region,
        equipo: x.equipo.map((s) => ({ especie: s.especie, ...(s.shiny ? { shiny: true } : {}) })),
        conectado: Boolean(this.vivo(x)), victorias: x.victorias,
      })),
      rondas: (t.rondas ?? []).map((ro, r) => ro.map((p) => ({
        a: p.a, b: p.b, ganador: p.ganador, estado: p.estado, ring: p.ring, wo: p.wo,
        mirando: p.pelea ? this.juego.peleas.lista.get(p.pelea)?.espectadores.size ?? 0 : 0,
      }))),
      nombresRondas: Array.from({ length: R }, (_, r) => nombreRonda(r, R)),
    };
  }

  // Los acumulados de las cuentas sobreviven a la rotación del salón.
  // Los invitados sólo tienen los títulos documentados en las últimas 30 finales.
  ranking() {
    const tabla = new Map();
    for (const e of this.salon) {
      const id = e.nombre.toLowerCase();
      const fila = tabla.get(id) ?? { nombre: e.nombre, titulos: 0 };
      fila.titulos++;
      tabla.set(id, fila);
    }
    for (const c of this.juego.cuentas?.lista?.values() ?? []) {
      const a = c.coliseo;
      if (!esEntero(a?.campeon, 1, 1e9)) continue;
      const id = c.nombre.toLowerCase();
      tabla.set(id, { nombre: c.nombre, titulos: Math.max(a.campeon, tabla.get(id)?.titulos ?? 0) });
    }
    return [...tabla.values()].sort((a, b) => b.titulos - a.titulos || a.nombre.localeCompare(b.nombre)).slice(0, 30);
  }

  estadoPara(j, extra = {}, vista = this.vista(), ranking = this.ranking()) {
    const t = this.torneo, i = this.inscritoDe(j);
    return {
      t: 'coliseo', torneo: vista, ranking, salon: this.salon.slice(0, MAX_SALON),
      yo: { inscrito: i, organiza: Boolean(t && i >= 0 && t.organiza === i), enIsla: this.enIsla(j), admin: Boolean(this.juego.admin?.esAdmin(j)) },
      reglas: { tamanos: TAMANOS, niveles: NIVELES, limites: LIMITES },
      ...extra,
    };
  }

  // A todos (cada uno con lo suyo)
  emitir() {
    clearTimeout(this.prontoReloj);
    this.prontoReloj = null;
    const vista = this.vista(), ranking = this.ranking();
    for (const j of this.juego.jugadores.values()) this.juego.enviar(j, this.estadoPara(j, {}, vista, ranking));
  }

  // Lo mismo, pero sin prisa (cuando entra o sale alguien de las gradas)
  emitirPronto() {
    if (this.prontoReloj) return;
    this.prontoReloj = setTimeout(() => this.emitir(), 800);
    this.prontoReloj.unref?.();
  }

  // Un anuncio para todo el servidor (el navegador lo enseña arriba, en grande). mirar: id de alguien que pelea.
  anunciar(texto, extra = {}) {
    this.juego.difundir({ t: 'coliseo_anuncio', texto, ...extra });
    this.juego.log(`[coliseo] ${texto}`);
  }

  // A los de la isla y a quienes estén en el torneo (o lo miren)
  aLaIsla(msg, tambien = []) {
    const s = JSON.stringify(msg), ya = new Set();
    for (const j of this.juego.jugadores.values()) if (this.enIsla(j)) { j.con.enviar(s); ya.add(j); }
    for (const x of this.torneo?.inscritos ?? []) { const j = this.vivo(x); if (j && !ya.has(j)) { j.con.enviar(s); ya.add(j); } }
    for (const j of tambien) if (j && !ya.has(j) && this.juego.jugadores.get(j.id) === j) { j.con.enviar(s); ya.add(j); }
  }

  publicoDe(x) { return { nombre: x.nombre, personaje: x.personaje, colores: x.colores, partes: x.partes }; }

  // ------------------------------------------------------------ mensajes

  mensaje(j, m) {
    if (!this.datos) return this.juego.error(j, 'sin_combate', 'Este servidor no tiene datos de combate.');
    switch (m.t) {
      case 'coliseo': return this.juego.enviar(j, this.estadoPara(j));
      case 'coliseo_crear': return this.crear(j, m);
      case 'coliseo_inscribir': return this.inscribir(j, m);
      case 'coliseo_salir': return this.salirDe(j);
      case 'coliseo_empezar': return this.empezarPor(j);
      case 'coliseo_cancelar': return this.cancelarPor(j);
      case 'coliseo_mirar': return this.mirar(j, m);
      default: return this.juego.error(j, 'tipo_desconocido', 'No conozco ese mensaje.');
    }
  }

  error(j, texto) { this.juego.enviar(j, { t: 'error', codigo: 'coliseo', texto }); }

  activo() { return this.torneo && this.torneo.estado !== 'fin' ? this.torneo : null; }

  crear(j, m) {
    if (!this.enIsla(j)) return this.error(j, 'Los torneos se organizan en la ISLA COLISEO, con la RECEPCIONISTA.');
    if (this.activo()) return this.error(j, 'Ya hay un torneo en marcha: inscríbete en ese o espera a que termine.');
    const reglas = limpiarReglas(m);
    if (!reglas) return this.error(j, 'Reglas inválidas.');
    const eq = equipoTorneo(this.datos, j.equipo, m.elegidos, reglas);
    if (eq.error) return this.error(j, eq.error);
    this.quitarRelojes();
    this.torneo = {
      id: this.siguiente++, estado: 'inscripcion', ...reglas, inscritos: [], organiza: 0, rondas: null, ronda: -1,
      campeon: null, creado: Date.now(),
    };
    this.agregar(j, eq.equipo);
    this.torneo.vence = this.despues(this.t.inscripcion, () => this.vencerInscripcion());
    this.anunciar(`¡${j.nombre} abrió un TORNEO en la ISLA COLISEO! ${reglas.tam} jugadores, nivel ${reglas.nivel}, hasta ${reglas.limite} POKéMON. ¡Inscríbete con la RECEPCIONISTA!`);
    this.emitir();
  }

  agregar(j, equipo) {
    const t = this.torneo;
    t.inscritos.push({
      clave: this.claveDe(j), nombre: j.nombre, j, cuenta: j.cuenta ?? null, personaje: j.personaje, colores: j.colores, partes: j.partes,
      region: j.region ?? null, equipo, victorias: 0,
    });
  }

  inscribir(j, m) {
    const t = this.torneo;
    if (!t || t.estado !== 'inscripcion') return this.error(j, 'No hay inscripciones abiertas. ¡Organiza tú un torneo!');
    if (!this.enIsla(j)) return this.error(j, 'Para inscribirte tienes que estar en la ISLA COLISEO.');
    if (this.inscritoDe(j) >= 0) return this.error(j, 'Ya estás inscrito.');
    if (t.inscritos.length >= t.tam) return this.error(j, 'El torneo ya está lleno.');
    const eq = equipoTorneo(this.datos, j.equipo, m.elegidos, t);
    if (eq.error) return this.error(j, eq.error);
    this.agregar(j, eq.equipo);
    this.juego.enviar(j, { t: 'aviso', texto: `¡Te inscribiste en el torneo! (${t.inscritos.length} de ${t.tam})` });
    if (t.inscritos.length >= t.tam) return this.empezar();
    this.emitir();
  }

  salirDe(j) {
    const t = this.torneo, i = this.inscritoDe(j);
    if (!t || t.estado !== 'inscripcion' || i < 0) return this.error(j, 'No estás inscrito en un torneo que no haya empezado.');
    this.quitarInscrito(i);
    this.juego.enviar(j, { t: 'aviso', texto: 'Saliste del torneo.' });
  }

  // Quita a alguien antes de empezar (si era quien organiza, lo hereda el siguiente; sin nadie, se cancela)
  quitarInscrito(i) {
    const t = this.torneo;
    t.inscritos.splice(i, 1);
    if (!t.inscritos.length) return this.cancelar('Se fueron todos los inscritos: el torneo se canceló.');
    if (t.organiza === i) t.organiza = 0;
    else if (t.organiza > i) t.organiza--;
    this.emitir();
    return undefined;
  }

  empezarPor(j) {
    const t = this.torneo;
    if (!t || t.estado !== 'inscripcion') return this.error(j, 'No hay un torneo esperando para empezar.');
    if (this.inscritoDe(j) !== t.organiza && !this.juego.admin?.esAdmin(j)) return this.error(j, 'Solo quien organiza el torneo lo puede empezar.');
    if (t.inscritos.length < 2) return this.error(j, 'Hacen falta al menos 2 jugadores.');
    return this.empezar();
  }

  cancelarPor(j) {
    const t = this.activo();
    if (!t) return this.error(j, 'No hay un torneo que cancelar.');
    const admin = this.juego.admin?.esAdmin(j);
    if (!admin && (t.estado !== 'inscripcion' || this.inscritoDe(j) !== t.organiza)) {
      return this.error(j, 'Solo quien lo organiza lo puede cancelar (y solo antes de empezar).');
    }
    return this.cancelar(`${j.nombre} canceló el torneo.`);
  }

  cancelar(texto) {
    this.quitarRelojes();
    this.torneo = null;
    this.anunciar(texto);
    this.emitir();
  }

  quitarRelojes() {
    const t = this.torneo;
    if (!t) return;
    this.quitarReloj(t.vence);
    this.quitarReloj(t.relojRonda);
    for (const ro of t.rondas ?? []) for (const p of ro) this.quitarReloj(p.reloj);
  }

  // La inscripción no se queda abierta para siempre: con 2 o más empieza; si no, se cancela
  vencerInscripcion() {
    const t = this.torneo;
    if (!t || t.estado !== 'inscripcion') return;
    if (t.inscritos.length >= 2) this.empezar();
    else this.cancelar('Nadie más se inscribió a tiempo: el torneo se canceló.');
  }

  mirar(j, m) {
    const t = this.torneo;
    const p = t?.rondas?.[m.ronda]?.[m.k];
    if (!esEntero(m.ronda, 0, 9) || !esEntero(m.k, 0, 15) || !p || p.estado !== 'peleando') return this.error(j, 'Esa pelea no se está jugando ahora.');
    const pelea = this.juego.peleas.lista.get(p.pelea);
    const quien = pelea?.jugadores.find(Boolean);
    if (!quien) return this.error(j, 'Esa pelea ya terminó.');
    return this.juego.peleas.espectar(j, { id: quien.id });
  }

  // ------------------------------------------------------------ la llave

  empezar() {
    const t = this.torneo;
    this.quitarReloj(t.vence);
    t.estado = 'jugando';
    this.aLaIsla({ t: 'coliseo_inicio', id: t.id });
    t.rondas = armarLlave(t.inscritos.length, this.azar);
    t.ronda = -1;
    // los pases libres de la primera ronda
    t.rondas[0].forEach((p, k) => { if (p.b === null) this.ganar(0, k, p.a, 'libre', false); });
    const nombres = t.inscritos.map((x) => x.nombre).join(', ');
    this.anunciar(`¡Empieza el TORNEO del COLISEO! ${t.inscritos.length} jugadores: ${nombres}.`);
    this.emitir();
    this.programar();
  }

  // Llama a las parejas que ya pueden pelear (una ronda a la vez; cada una en un ring libre)
  programar() {
    const t = this.torneo;
    if (!t || t.estado !== 'jugando') return;
    const r = t.rondas.findIndex((ro) => ro.some((p) => p.estado !== 'hecho'));
    if (r < 0) return this.terminarTorneo();
    const R = t.rondas.length;
    if (r !== t.ronda) { // ronda nueva: se anuncia y, tras una pausa, se llama a las parejas
      t.ronda = r;
      const n = nombreRonda(r, R);
      if (r === R - 1) {
        const [a, b] = [t.rondas[r][0].a, t.rondas[r][0].b].map((i) => t.inscritos[i]?.nombre ?? '?');
        this.anunciar(`¡LA GRAN FINAL del COLISEO: ${a} contra ${b}! ¡Todos al GRAN RING!`);
      } else this.anunciar(n === 'SEMIFINAL' ? '¡Empiezan las SEMIFINALES del torneo del COLISEO!' : `¡Empiezan los ${n} del torneo del COLISEO!`);
      this.emitir();
      t.relojRonda = this.despues(this.t.ronda, () => this.programar());
      return;
    }
    const ocupados = new Set(t.rondas[r].filter((p) => p.ring !== null && p.estado !== 'hecho').map((p) => p.ring));
    const preferencia = r >= R - 2 ? [0, 1, 2, 3, 4] : [1, 2, 3, 4, 0]; // semifinales y final, al GRAN RING
    t.rondas[r].forEach((p, k) => {
      if (p.estado !== 'espera' || p.a === null || p.b === null) return;
      if (r === R - 1 && ocupados.has(0)) return; // la final, solo en el GRAN RING
      const ring = (r === R - 1 ? [0] : preferencia).find((i) => i < RINGS.length && !ocupados.has(i));
      if (ring === undefined) return;
      ocupados.add(ring);
      this.llamar(r, k, ring);
    });
  }

  // La pareja va a su ring; la pelea empieza en un momento (la final, después de la entrada de los finalistas)
  llamar(r, k, ring) {
    const t = this.torneo, p = t.rondas[r][k], R = t.rondas.length, final = r === R - 1;
    Object.assign(p, { estado: 'llamado', ring, llamado: Date.now(), puestos: [false, false] });
    const [A, B] = [t.inscritos[p.a], t.inscritos[p.b]];
    if (!final) this.anunciar(`${nombreRonda(r, R)}: ${A.nombre} contra ${B.nombre} en el ${RINGS[ring].nombre}.`, { menor: true });
    this.ponerEnRing(r, k);
    for (const x of [A, B]) {
      const j = this.vivo(x);
      if (j && !this.enIsla(j)) this.juego.enviar(j, { t: 'aviso', texto: `¡Te toca pelear en el COLISEO! Vuelve a la isla: tienes ${Math.round(this.t.ausente / 1000)} s.` });
    }
    if (final) {
      const ficha = (x) => ({ ...this.publicoDe(x), region: x.region, equipo: x.equipo.map((s) => ({ especie: s.especie, ...(s.shiny ? { shiny: true } : {}) })), victorias: x.victorias });
      this.aLaIsla({ t: 'coliseo_final', a: ficha(A), b: ficha(B), ms: this.t.final });
    }
    this.emitir();
    p.reloj = this.despues(final ? this.t.final : this.t.llamado, () => this.empezarPartida(r, k));
  }

  // Los que ya están en la isla y libres, a su lugar del ring
  ponerEnRing(r, k) {
    const t = this.torneo, p = t.rondas[r][k], ring = RINGS[p.ring];
    [p.a, p.b].forEach((i, lado) => {
      if (p.puestos[lado]) return;
      const j = this.listo(t.inscritos[i]);
      if (!j) return;
      const lugar = lado === 0 ? ring.a : ring.b;
      p.puestos[lado] = this.juego.teletransportar(j, MAPA_ISLA, lugar.x, lugar.y, lugar.dir);
    });
  }

  empezarPartida(r, k) {
    const t = this.torneo;
    if (!t || t.estado !== 'jugando') return;
    const p = t.rondas[r][k];
    if (p.estado !== 'llamado') return;
    p.reloj = null;
    const A = t.inscritos[p.a], B = t.inscritos[p.b];
    const ja = this.listo(A), jb = this.listo(B);
    if (!ja || !jb) {
      if (Date.now() - p.llamado >= this.t.ausente) { // no llegó: pierde (si no llega ninguno, pasa la mejor semilla)
        const gana = ja ? p.a : jb ? p.b : p.a;
        const falta = [ja ? null : A.nombre, jb ? null : B.nombre].filter(Boolean).join(' y ');
        this.anunciar(`${falta} no se presentó: ${t.inscritos[gana].nombre} pasa sin pelear.`, { menor: true });
        return this.ganar(r, k, gana, 'ausente');
      }
      this.ponerEnRing(r, k);
      p.reloj = this.despues(this.t.reintento, () => this.empezarPartida(r, k));
      return undefined;
    }
    const R = t.rondas.length, final = r === R - 1;
    const peleas = this.juego.peleas;
    let b;
    try {
      b = new Batalla({
        datos: this.datos, tipo: 'jugadores',
        lados: [
          { nombre: ja.nombre, equipo: structuredClone(A.equipo), ...peleas.trucos(ja) },
          { nombre: jb.nombre, equipo: structuredClone(B.equipo), ...peleas.trucos(jb) },
        ],
      });
    } catch (e) {
      this.juego.log(`[coliseo] no pude armar la pelea: ${e.stack || e}`);
      return this.repetir(r, k, 'error');
    }
    const torneo = { id: t.id, ronda: r, k, ring: p.ring, nombreRing: RINGS[p.ring].nombre, nombreRonda: nombreRonda(r, R), final, publico: MAX_PUBLICO };
    peleas.crear(b, [ja, jb], 'jugadores', { torneo, estilo: final ? 'campeon' : r === R - 2 ? 'jefe' : 'gimnasio' });
    if (ja.pelea?.b !== b) return this.repetir(r, k, 'error'); // no empezó (el motor no pudo)
    p.estado = 'peleando';
    p.pelea = ja.pelea.id;
    this.anunciar(final
      ? `¡Empieza la GRAN FINAL: ${ja.nombre} contra ${jb.nombre}!`
      : `¡${ja.nombre} y ${jb.nombre} pelean en el ${RINGS[p.ring].nombre}!`, { mirar: ja.id, menor: !final });
    this.emitir();
    return undefined;
  }

  // Empate o error: se vuelve a pelear (tras dos, pasa la mejor semilla)
  repetir(r, k, motivo) {
    const t = this.torneo, p = t.rondas[r][k];
    p.repetir++;
    p.pelea = 0;
    if (p.repetir > MAX_REPETIR) return this.ganar(r, k, p.a, 'empate');
    p.estado = 'llamado';
    p.llamado = Date.now();
    p.puestos = [false, false];
    this.anunciar(motivo === 'empate' ? '¡EMPATE! La pelea se repite.' : 'La pelea no pudo empezar: se intenta otra vez.', { menor: true });
    this.emitir();
    p.reloj = this.despues(this.t.llamado, () => this.empezarPartida(r, k));
    return undefined;
  }

  // Lo llama Peleas al cerrar una pelea (publico: quienes la miraban)
  alTerminar(pelea, motivo, publico = []) {
    const t = this.torneo, info = pelea.torneo;
    if (!info || !t || t.id !== info.id || t.estado !== 'jugando') return;
    const p = t.rondas[info.ronda]?.[info.k];
    if (!p || p.pelea !== pelea.id || p.estado !== 'peleando') return;
    const g = pelea.b.ganador;
    if (motivo === 'error' || (g !== 0 && g !== 1)) { this.repetir(info.ronda, info.k, motivo === 'error' ? 'error' : 'empate'); return; }
    const gana = g === 0 ? p.a : p.b, pierde = g === 0 ? p.b : p.a;
    for (const [i, gano] of [[gana, true], [pierde, false]]) this.anotar(t.inscritos[i], { peleas: 1, victorias: gano ? 1 : 0 });
    this.ganar(info.ronda, info.k, gana, null, true, publico);
  }

  // Alguien gana una partida: pasa a la siguiente (o es el campeón)
  ganar(r, k, gana, wo, anunciar = true, publico = []) {
    const t = this.torneo, p = t.rondas[r][k], R = t.rondas.length;
    this.quitarReloj(p.reloj);
    Object.assign(p, { ganador: gana, estado: 'hecho', wo, reloj: null, pelea: 0 });
    if (wo !== 'libre') t.inscritos[gana].victorias++;
    const pierde = gana === p.a ? p.b : p.a;
    if (r + 1 < R) {
      const s = t.rondas[r + 1][k >> 1];
      s[k % 2 ? 'b' : 'a'] = gana;
      if (anunciar && !wo) this.anunciar(`¡${t.inscritos[gana].nombre} le ganó a ${t.inscritos[pierde]?.nombre ?? '?'} y pasa a la ${nombreRonda(r + 1, R)}!`, { menor: true });
    } else return this.terminarTorneo(gana, pierde, publico);
    if (anunciar) { this.emitir(); this.despues(this.t.siguiente, () => this.programar()); }
    return undefined;
  }

  // ------------------------------------------------------------ el campeón

  terminarTorneo(gana = null, pierde = null, publico = []) {
    const t = this.torneo;
    if (!t || t.estado !== 'jugando') return;
    if (gana === null) { const f = t.rondas.at(-1)[0]; gana = f.ganador; pierde = gana === f.a ? f.b : f.a; }
    t.estado = 'fin';
    t.campeon = gana;
    t.terminado = Date.now();
    this.quitarRelojes();
    const C = t.inscritos[gana], S = t.inscritos[pierde] ?? null;
    const entrada = {
      nombre: C.nombre, region: C.region, fecha: t.terminado, jugadores: t.inscritos.length, nivel: t.nivel, limite: t.limite,
      equipo: C.equipo.map((s) => ({ especie: s.especie, ...(s.shiny ? { shiny: true } : {}) })), subcampeon: S?.nombre ?? null,
      personaje: C.personaje, colores: C.colores, partes: C.partes,
    };
    this.salon.unshift(entrada);
    this.salon.length = Math.min(this.salon.length, MAX_SALON);
    this.escribir();
    this.anotar(C, { campeon: 1 });
    for (const x of t.inscritos) this.anotar(x, { torneos: 1 });
    this.juego.cuentas?.guardar();
    this.anunciar(`🏆 ¡${C.nombre} es CAMPEÓN del TORNEO del COLISEO!${S ? ` (le ganó la final a ${S.nombre})` : ''}`);
    this.aLaIsla({ t: 'coliseo_campeon', campeon: entrada, subcampeon: S ? this.publicoDe(S) : null }, publico);
    this.emitir();
  }

  // Lo que se lleva cada cuenta (cuenta.coliseo: torneos, peleas, victorias, campeon)
  anotar(x, suma) {
    const c = x?.cuenta;
    if (!c) return;
    const a = c.coliseo && typeof c.coliseo === 'object' ? c.coliseo : {};
    const r = {};
    for (const k of ['torneos', 'peleas', 'victorias', 'campeon']) r[k] = (esEntero(a[k], 0, 1e9) ? a[k] : 0) + (suma[k] ?? 0);
    c.coliseo = r;
  }

  // ------------------------------------------------------------ las gradas

  // Cambió quién mira una pelea del torneo: los que pelean y los que miran ven las gradas (y la llave, el número)
  cambioPublico(pelea) {
    if (!pelea?.torneo) return;
    const lista = [...pelea.espectadores];
    const msg = JSON.stringify({ t: 'coliseo_gradas', pelea: pelea.id, publico: lista.slice(0, MAX_GRADAS).map((o) => this.publicoDe(o)), total: lista.length });
    for (const j of [...pelea.jugadores, ...lista]) if (j && this.juego.jugadores.get(j.id) === j) j.con.enviar(msg);
    this.emitirPronto();
  }

  // ------------------------------------------------------------ la isla

  // Los NPCs de la isla (n.coliseo): true si era uno de ellos
  hablar(j, i) {
    const n = this.juego.npcs.de(this.juego.mapaDe(j))[i]?.n;
    if (!n?.coliseo) return false;
    const t = this.torneo;
    const dialogo = (textos, extra = {}) => this.juego.enviar(j, { t: 'dialogo', textos, ...extra });
    if (n.coliseo === 'recepcion') {
      const como = !t || t.estado === 'fin' ? 'No hay torneo abierto: ¿organizas uno? Elige las reglas y tu equipo.'
        : t.estado === 'inscripcion' ? `Hay un torneo abierto (${t.inscritos.length} de ${t.tam} inscritos). ¡Inscríbete!`
          : 'El torneo ya empezó: puedes mirar las peleas desde la llave.';
      dialogo(['RECEPCIONISTA: ¡Bienvenido al COLISEO de la isla!', `RECEPCIONISTA: ${como}`], { panel: 'coliseo' });
      return true;
    }
    if (n.coliseo === 'arbitro') {
      const vivas = (t?.rondas ?? []).flatMap((ro, r) => ro.map((p) => ({ p, r }))).filter(({ p }) => p.estado === 'peleando' || p.estado === 'llamado');
      const textos = ['ÁRBITRO: En este coliseo se pelea limpio: todos al mismo nivel y sin usar la MOCHILA.'];
      if (t?.estado === 'jugando') {
        const R = t.rondas.length;
        textos.push(`ÁRBITRO: Vamos en ${nombreRonda(Math.max(0, t.ronda), R)}.`);
        for (const { p } of vivas.slice(0, 3)) textos.push(`ÁRBITRO: ${RINGS[p.ring]?.nombre}: ${t.inscritos[p.a]?.nombre} contra ${t.inscritos[p.b]?.nombre}.`);
      } else if (t?.estado === 'fin') textos.push(`ÁRBITRO: El último torneo lo ganó ${t.inscritos[t.campeon]?.nombre}. ¡Qué final!`);
      else textos.push('ÁRBITRO: Cuando haya torneo, aquí los llamo. ¡Pregunta en la RECEPCIÓN!');
      dialogo(textos);
      return true;
    }
    if (n.coliseo === 'barco') {
      const vuelta = this.puerto(j);
      if (!vuelta) { dialogo(['MARINERO: ...El mar está muy picado. ¡Otro día!']); return true; }
      const t2 = this.activo(), i2 = this.inscritoDe(j);
      const ojo = t2 && i2 >= 0 ? ['MARINERO: Ojo: si te llaman a pelear y no estás en la isla, pierdes.'] : [];
      dialogo([`MARINERO: ¿Volvemos a ${vuelta.nombre}? ¡Zarpamos!`, ...ojo], { seguir: true });
      j.historiaEspera = { tipo: 'viaje', destino: { mapa: vuelta.mapa, x: vuelta.x, y: vuelta.y, dir: vuelta.dir }, mapa: j.mapa, hasta: Date.now() + 120000 };
      return true;
    }
    return false;
  }

  // El muelle de tu región (delante del MARINERO que te trajo) o el inicio de tu región
  puerto(j) {
    const pr = this.juego.proyectoDe(j);
    const tr = (pr?.resumen?.transportes ?? []).find((x) => x.soloCampeones && x.destino?.mapa === MAPA_ISLA);
    const m = tr && this.juego.mapas.get(tr.mapa);
    if (m) {
      const [dx, dy] = DIRECCIONES[tr.dir] ?? [0, 1];
      const x = tr.x + dx, y = tr.y + dy;
      if (celda(m, x, y) !== null) return { mapa: m.id, x, y, dir: OPUESTA[tr.dir] ?? 1, nombre: (pr.nombreRegion ?? m.nombre).toLocaleUpperCase('es') };
    }
    const ini = pr?.inicio && this.juego.mapas.get(pr.inicio);
    if (!ini) return null;
    const [x, y] = ini.inicio ?? [0, 0];
    return { mapa: ini.id, x, y, dir: 1, nombre: (pr.nombreRegion ?? ini.nombre).toLocaleUpperCase('es') };
  }

  // ------------------------------------------------------------ entrar y salir

  alEntrar(j) {
    const t = this.torneo, i = this.inscritoDe(j);
    if (t && i >= 0) t.inscritos[i].j = j; // volvió (otra ventana o reconexión)
    if (t || this.salon.length) this.juego.enviar(j, this.estadoPara(j));
    if (t && i >= 0) this.emitirPronto();
  }

  alSalir(j) {
    const t = this.torneo, i = this.inscritoDe(j);
    if (!t || i < 0 || t.inscritos[i].j !== j) return;
    if (t.estado === 'inscripcion') { this.quitarInscrito(i); return; }
    t.inscritos[i].j = null; // en pleno torneo se le espera (si lo llaman y no vuelve, pierde)
    this.emitirPronto();
  }
}
