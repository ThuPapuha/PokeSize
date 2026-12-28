// Servidor de Quetzal Online: sirve la página y los datos extraídos, y mueve a los jugadores.
// El servidor manda: valida cada paso contra el mapa y limpia todo lo que llega del navegador.
// Nunca ejecuta nada que venga de un cliente (solo JSON.parse de mensajes pequeños).
//
// Uso:  node servidor/servidor.mjs [--puerto 7380] [--mapa 0.0] [--clave secreto] [--max 10] [--host 127.0.0.1]
//       (--host 127.0.0.1 = solo esta PC; por defecto también tus amigos)
//
// Se entra con una cuenta (nombre reservado con contraseña y tu personaje guardado; ver cuentas.mjs) o como invitado.
//
// Se aparece en --mapa y se puede pasar a los demás mapas extraídos por sus puertas (warps) y por los bordes (de un
// pueblo a su ruta). Cada jugador está en un mapa y solo ve a los de ese mapa (y a sus NPCs); el chat y los avisos
// de entrada y salida llegan a todos.
//
// Las peleas (hierba alta, retos y espectadores) están en peleas.mjs y el motor en combate/.
import http from 'node:http';
import { isIP } from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { aceptar } from './ws.mjs';
import { Social, TIPOS_SOCIAL } from './social.mjs';
import { Mercado, TIPOS_MERCADO } from './mercado.mjs';
import { Peleas } from './peleas.mjs';
import { Npcs } from './npcs.mjs';
import { Cuentas, limpiarApariencia } from './cuentas.mjs';
import { Historia, cargarHistoria, TIPOS_HISTORIA } from './historia.mjs';
import { cargarHistoriaRegion, ponerActores, lugarDe } from './historias.mjs';
import { Mochila, TIPOS_MOCHILA } from './mochila.mjs';
import { Hallazgos } from './hallazgos.mjs';
import { Entrenadores } from './entrenadores.mjs';
import { Mo } from './mo.mjs';
import { Acertijos } from './acertijos.mjs';
import { Partidas } from './partidas.mjs';
import { Concursos } from './concursos.mjs';
import { Licuadoras } from './licuadora.mjs';
import { Bases } from './bases.mjs';
import { Vuelo, TIPOS_VUELO } from './vuelo.mjs';
import { Evoluciones } from './evoluciones.mjs';
import { Casino } from './casino.mjs';
import { Crianza } from './crianza.mjs';
import { Oficios } from './oficios.mjs';
import { Admin } from './admin.mjs';
import { Coliseo, TIPOS_COLISEO, REGION_ISLA } from './coliseo.mjs';
import { probShiny, amuletoActivo, unoDe } from './shiny.mjs';
import { cargarProyecto, NOMBRE_PROYECTO } from './proyectos.mjs';
import { cargarDatos } from './combate/datos.mjs';
import {
  DIRECCIONES, CHAT_MAX, PERSONAJE_INICIAL, esIdPersonaje, prepararMapa, puedePisar, celda, esHierba, warpEn, salidaHacia, cruce,
  limpiarNombre, limpiarTexto, pasoPosible, esAgua, esCascada, empujon,
} from '../publico/reglas.js';

export const VERSION = '0.6.0';
export const PROTOCOLO = 6;

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const PUBLICO = path.resolve(AQUI, '..', 'publico');
const DATOS = path.resolve(AQUI, '..', 'datos');
const CUENTAS = path.resolve(AQUI, '..', 'cuentas', 'cuentas.json'); // fuera de publico/ y datos/: no se sirve
const NOMBRE_ADMIN = 'admin.json'; // quién es admin y la probabilidad de los shiny (junto a las cuentas; ver admin.mjs)
const NOMBRE_COLISEO = 'coliseo.json'; // el salón de campeones de la Isla Coliseo (junto a las cuentas; ver coliseo.mjs)
const HISTORIA = path.resolve(AQUI, '..', 'historia');
const MAX_MENSAJE = 2048;
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.bin': 'application/octet-stream',
  '.pcm': 'application/octet-stream', // los gritos de los Pokémon (datos/audio/gritos/)
  '.ttf': 'font/ttf', // las letras del juego para los menús (datos/interfaz/letras.ttf)
};
const CSP = "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; "
  + "base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'";

class Cubeta {
  constructor(capacidad, porSegundo) {
    this.capacidad = capacidad; this.ritmo = porSegundo; this.fichas = capacidad; this.t = performance.now();
  }
  tomar(costo = 1) {
    const ahora = performance.now();
    this.fichas = Math.min(this.capacidad, this.fichas + ((ahora - this.t) / 1000) * this.ritmo);
    this.t = ahora;
    if (this.fichas < costo) return false;
    this.fichas -= costo;
    return true;
  }
}

function igualSeguro(a, b) {
  const ha = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hb = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

const esEntero = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const limpiarIp = (ip) => String(ip || '?').replace(/^::ffff:/, '');

const EN_CONCURSO = new Set(['concurso', 'chat', 'historia_seguir', 'admin']);
const ID_MAPA = /^\d{1,3}\.\d{1,3}$/;

export class Juego {
  // mapa: donde se aparece; mapas: todos los que hay (por defecto solo ese)
  // historia: { guion, mayab, sitios } (cargarHistoria) para jugar la historia de Mayab con cuenta; null = sin historia
  // proyecto: { id, nombre, mapasJson } (servidor/proyectos.mjs) con entrenadores y líderes propios; null = sin proyecto
  // proyectos: varios, uno por región ({ ..., region, nombreRegion, inicio }): al entrar por primera vez se elige la
  // región y no se sale de ella (hasta que haya cómo, después de ganar su liga)
  // admin: { archivo, admins, tasaShiny } (servidor/admin.mjs); sin archivo, solo en memoria
  constructor({ mapa, mapas = null, clave = '', max = 10, personajes = [PERSONAJE_INICIAL], log = console.log, combate = null, opcionesPelea = {}, cuentas = null, historia = null, proyecto = null, proyectos = null, admin = null, coliseo = null, hallazgos = null }) {
    this.mapas = new Map();
    for (const m of mapas || [mapa]) if (m && ID_MAPA.test(m.id)) this.mapas.set(m.id, prepararMapa(m));
    if (!this.mapas.has(mapa.id)) this.mapas.set(mapa.id, prepararMapa(mapa));
    this.mapa = this.mapas.get(mapa.id);
    this.personajes = new Set(personajes.filter(esIdPersonaje));
    this.personajeInicial = this.personajes.has(PERSONAJE_INICIAL) ? PERSONAJE_INICIAL : [...this.personajes][0] || PERSONAJE_INICIAL;
    this.clave = clave;
    this.cuentas = cuentas; // null = solo invitados
    this.max = max;
    this.log = log;
    this.jugadores = new Map();
    this.conexiones = new Set();
    this.siguienteId = 1;
    this.npcs = new Npcs(this);
    this.memoApariciones = new Map();
    this.apariciones = this._apariciones(this.mapa);
    this.peleas = new Peleas(this, combate, opcionesPelea);
    this.social = new Social(this, cuentas, combate);
    this.historia = historia ? new Historia(this, historia, combate) : null;
    this.mochila = new Mochila(this, combate); // la mochila y el dinero (con cuenta, en la historia), tiendas y Centros
    this.hallazgos = new Hallazgos(this, combate, hallazgos); // las Poké Balls del suelo, lo escondido, las bayas, los regalos y la pesca
    this.mercado = new Mercado(this, cuentas, combate); // el comercio: ofertas entre cuentas (desde la 1.ª medalla)
    // tus entrenadores y líderes, uno por región (no se mezcla con la historia de Mayab)
    this.proyectos = historia ? [] : (proyectos ?? (proyecto ? [proyecto] : [])).filter(Boolean);
    this.proyecto = this.proyectos[0] ?? null;
    this.porRegion = new Map(this.proyectos.map((p) => [p.region ?? this.mapa.region ?? '', p]));
    this.mapasProyecto = new Map(this.proyectos.flatMap((p) => [...(p.mapasJson ?? [])]));
    // con más de una región se elige al entrar (cada una empieza en su mapa de inicio)
    this.regiones = this.proyectos.length > 1
      ? this.proyectos.filter((p) => p.region && this.mapas.has(p.inicio)).map((p) => ({ id: p.region, nombre: p.nombreRegion ?? p.region, inicio: p.inicio }))
      : [];
    // la historia de cada región que tiene una (historia/<región>.json, servidor/historias.mjs): una por proyecto
    this.historias = new Map(this.proyectos.filter((p) => p.historia).map((p) => [p.id, new Historia(this, p.historia, combate)]));
    if (this.historias.size) { // sus pasos dicen "llega a ciudad-petalia": el lugar de cada mapa, por su nombre
      for (const m of this.mapas.values()) if (m.region && !m.lugar) m.lugar = lugarDe(m.nombre);
    }
    this.entrenadores = new Entrenadores(this, combate); // los de los caminos: te ven y te retan
    this.acertijos = new Acertijos(this); // los de los gimnasios y las cuevas: cada jugador los suyos
    this.mo = new Mo(this, combate); // CORTE, GOLPE ROCA, FUERZA, SURF y CASCADA fuera de las peleas
    this.evoluciones = new Evoluciones(this, combate); // las de por nivel se preguntan (se pueden cancelar)
    this.casino = new Casino(this, combate); // el MONEDERO, las fichas, las máquinas y los premios
    this.crianza = new Crianza(this, combate); // la GUARDERÍA y los HUEVOS
    this.oficios = new Oficios(this, combate); // los que cambian POKéMON, los FÓSILES, la LOTERÍA y los MOTES
    this.partidas = new Partidas(this, combate, hallazgos); // el SAFARI, el concurso de bichos: juegos con sus reglas aparte
    this.concursos = new Concursos(this, combate, hallazgos?.concursos); // los CONCURSOS POKéMON, el museo y los POKéCUBOS
    this.licuadora = new Licuadoras(this, combate, hallazgos?.concursos, hallazgos?.bayas); // la LICUABAYAS
    this.bases = new Bases(this, combate, hallazgos?.bases); // las BASES SECRETAS
    this.vuelo = new Vuelo(this, combate); // VUELO: a los pueblos que ya conoces, desde el mapa (tecla G)
    this.admin = new Admin(this, admin ?? {}); // el panel de admin (tecla K) y la probabilidad de los shiny
    // la Isla Coliseo (tecla J): torneos entre los campeones de las ligas, con gradas, anuncios y salón de campeones
    this.coliseo = new Coliseo(this, combate, coliseo ?? {});
    this.latido = setInterval(() => this._latido(), 15000);
    this.latido.unref();
  }

  // Casillas pisables cerca del inicio de un mapa, para que no aparezcan todos encimados
  _apariciones(mapa) {
    if (this.memoApariciones.has(mapa.id)) return this.memoApariciones.get(mapa.id);
    const [ix, iy] = mapa.inicio;
    const e0 = celda(mapa, ix, iy) & 15; // misma altura que el inicio (nada de aparecer en el agua ni en la hierba)
    const lista = [];
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const c = celda(mapa, ix + dx, iy + dy);
      if (c !== null && (c & 15) === e0 && puedePisar(mapa, ix + dx, iy + dy, e0) && !esHierba(mapa, ix + dx, iy + dy)
        && !esAgua(mapa, ix + dx, iy + dy) && !this.npcs.en(mapa, ix + dx, iy + dy)) lista.push([ix + dx, iy + dy]);
    }
    const r = lista.length ? lista : [[ix, iy]];
    this.memoApariciones.set(mapa.id, r);
    return r;
  }

  // El proyecto de la región donde está j (o el único que hay), o null
  proyectoDe(j) {
    if (!this.proyectos.length) return null;
    if (this.proyectos.length === 1) return this.proyecto;
    return this.porRegion.get(j?.region ?? this.mapaDe(j)?.region) ?? null;
  }

  // La historia que juega j: la de Mayab o la de su región (null si su región no tiene historia)
  historiaDe(j) {
    if (this.historia) return this.historia;
    if (!this.historias.size) return null;
    return this.historias.get(this.proyectoDe(j)?.id) ?? null;
  }

  // ¿j juega una historia (con cuenta)? Su equipo es el que atrapó (lo guarda el servidor)
  enHistoria(j) { return Boolean(this.historiaDe(j)?.activa(j)); }

  // ¿j no puede pasar a ese mapa porque es de otra región? (con varias regiones no se sale de la tuya)
  otraRegion(j, destino) {
    // (la Isla Coliseo es de todos: a ella solo se llega en el barco de los campeones)
    return this.regiones.length > 1 && Boolean(j.region && destino?.region) && destino.region !== j.region && destino.region !== REGION_ISLA;
  }

  avisoRegion(j) {
    const pr = this.proyectoDe(j);
    const nombre = pr?.nombreRegion ?? j.region;
    return this.entrenadores.progreso(j).liga ? `Pronto podrás viajar fuera de ${nombre}.` : `No puedes salir de ${nombre} hasta ganar su LIGA.`;
  }

  // Dónde se quedó j la última vez en su región (con cuenta), o null
  lugarGuardado(j) {
    const pr = this.proyectoDe(j);
    const l = pr && j.cuenta?.proyectos?.[pr.id]?.lugar;
    const m = l && this.mapas.get(l.mapa);
    if (!m || (j.region && m.region && m.region !== j.region && m.region !== REGION_ISLA) || !esEntero(l.x, 0, m.ancho - 1) || !esEntero(l.y, 0, m.alto - 1)) return null;
    const c = celda(m, l.x, l.y);
    // Posiciones del Coliseo antiguo que ahora caen en el mar o en las gradas.
    if (m.id === '91.0' && (c === null || c >> 4 || (c & 15) !== 3 || this.npcs.en(m, l.x, l.y))) {
      return { mapa: m, x: 29, y: 50, dir: 2 };
    }
    if (c === null || (c >> 4 && !(m.acertijo && j.cuenta.acertijo?.mapa === m.id))) return null; // (una pared que su acertijo había abierto)
    // en un charco sin orilla donde salir (se podía caer ahí desde un borde alto): al último Centro
    if (esAgua(m, l.x, l.y) && this.mo.atrapado(j, m, { x: l.x, y: l.y, elev: 1, surf: true })) {
      const r = j.cuenta.centro, mc = r && this.mapas.get(r.mapa), k = mc ? celda(mc, r.x, r.y) : null;
      if (k !== null && !(k >> 4)) return { mapa: mc, x: r.x, y: r.y, dir: esEntero(r.dir, 1, 4) ? r.dir : 2 };
    }
    // En un cruce la casilla por sí sola no distingue el puente del camino inferior.
    // Las partidas anteriores no guardaban la altura: 15 como altura impediría salir del puente.
    const altura = c === 15 ? { elev: esEntero(l.elev, 1, 14) ? l.elev : 4, surf: l.surf === true && l.elev === 1 } : {};
    return { ...altura, mapa: m, x: l.x, y: l.y, dir: esEntero(l.dir, 1, 4) ? l.dir : 1 };
  }

  // Guarda dónde está j (al salir y al apagar). En las salas de la liga, en su vestíbulo (y la liga empieza otra vez).
  guardarLugar(j) {
    const pr = this.proyectoDe(j);
    if (!pr || !j.cuenta || !j.id || !this.mapas.has(j.mapa)) return;
    let lugar = this.partidas.lugar(j) ?? this.bases.lugar(j) ?? { mapa: j.mapa, x: j.x, y: j.y, dir: j.dir };
    if (lugar.mapa === j.mapa && lugar.x === j.x && lugar.y === j.y && celda(this.mapaDe(j), j.x, j.y) === 15) {
      lugar = { ...lugar, elev: j.elev, surf: Boolean(j.surf) };
    }
    const liga = pr.resumen?.liga;
    if (liga?.salas?.includes(j.mapa) && liga.salida) {
      lugar = { ...liga.salida };
      this.entrenadores.reiniciarLiga(j);
    }
    j.cuenta.proyectos = { ...(j.cuenta.proyectos || {}), [pr.id]: { ...(j.cuenta.proyectos?.[pr.id] ?? {}), lugar } };
    const acertijo = lugar.mapa === j.mapa ? this.acertijos.paraGuardar(j) : null; // a medias, como lo dejó
    if (acertijo) j.cuenta.acertijo = acertijo; else delete j.cuenta.acertijo;
    this.cuentas?.guardar();
  }

  info() {
    return {
      nombre: 'Quetzal Online', version: VERSION, protocolo: PROTOCOLO, mapa: this.mapa.id, lugar: this.mapa.nombre,
      clave: Boolean(this.clave), jugadores: this.jugadores.size, personajes: [...this.personajes], max: this.max, combate: this.peleas.activas,
      viajes: true, rutas: true, npcs: true, mapas: this.mapas.size, cuentas: Boolean(this.cuentas), propio: true, social: true,
      historia: Boolean(this.historia) || this.historias.size > 0, proyecto: this.proyecto?.nombre ?? null, regiones: this.regiones.map((r) => r.id),
    };
  }

  // Solo las casillas de cruce necesitan indicar por qué nivel pasa cada jugador.
  alturaCruce(j) {
    const m = this.mapaDe(j);
    return m?.conPuentes && celda(m, j.x, j.y) === 15 ? { elev: j.elev } : {};
  }

  publico(j) {
    return {
      id: j.id, nombre: j.nombre, personaje: j.personaje, colores: j.colores, partes: j.partes, mapa: j.mapa, ...this.alturaCruce(j), x: j.x, y: j.y, dir: j.dir,
      pelea: this.peleas.idPelea(j), ...(j.surf ? { surf: true } : {}), ...(j.bici ? { bici: true } : {}), ...(this.seguidorDe(j) ? { seguidor: this.seguidorDe(j) } : {}),
    };
  }

  // El POKéMON de tu equipo que te sigue al caminar: j.sigue es su lugar en el equipo (-1 = ninguno; si ya no hay
  // nadie ahí, el primero). Debilitado se queda en su POKé BALL. { especie, shiny? } o null.
  seguidorDe(j) {
    if (!Number.isInteger(j.sigue) || j.sigue < 0 || !Array.isArray(j.equipo)) return null;
    const s = j.equipo[j.sigue] ?? j.equipo[0];
    return s && Number.isInteger(s.especie) && s.ps !== 0 ? { especie: s.especie, ...(s.shiny ? { shiny: true } : {}) } : null;
  }

  // La probabilidad de que a j le salga un salvaje shiny (la del admin; con el Amuleto Iris activo, 3 veces más)
  probShiny(j) { return probShiny(this.admin.tasaShiny, amuletoActivo(j)); }

  // Si cambió quién te sigue (o tu elección), se avisa a los de tu mapa y a ti (a ti, con el lugar elegido)
  revisarSeguidor(j, avisarle = false) {
    if (!j.id) return;
    const s = this.seguidorDe(j), visto = JSON.stringify(s);
    if (visto !== j.seguidorVisto) {
      j.seguidorVisto = visto;
      this.difundirEn(j.mapa, { t: 'seguidor', id: j.id, seguidor: s }, j);
      avisarle = true;
    }
    if (avisarle || j.sigue !== j.sigueVisto) {
      j.sigueVisto = j.sigue;
      j.con.enviar(JSON.stringify({ t: 'seguidor', id: j.id, seguidor: s, sigue: j.sigue }));
    }
  }

  // Eliges quién te sigue (i: lugar en el equipo, -1 = nadie); con cuenta queda guardado
  ponerSigue(j, i) {
    j.sigue = i;
    if (j.cuenta && j.cuenta.sigue !== i) { j.cuenta.sigue = i; this.cuentas?.guardar(); }
  }

  // Se fue del equipo el del lugar i (a la caja): el que te seguía sigue siendo el mismo (o, si era ese, el primero)
  quitadoDelEquipo(j, i) {
    if (!Number.isInteger(j.sigue) || j.sigue < 0) return;
    if (j.sigue === i) this.ponerSigue(j, 0);
    else if (j.sigue > i) this.ponerSigue(j, j.sigue - 1);
  }

  // el mapa donde está j, como lo ve él (con sus acertijos: servidor/acertijos.mjs)
  mapaDe(j) { return (j.vista?.mapa.id === j.mapa ? j.vista.mapa : this.mapas.get(j.mapa)) ?? this.mapa; }

  // los demás jugadores del mapa de j
  vecinos(j) { return [...this.jugadores.values()].filter((o) => o !== j && o.mapa === j.mapa && this.juntos(j, o)); }
  // ¿Se ven estos dos? (en el mismo mapa ya están): cada BASE SECRETA es de alguien, y en el FRENTE BATALLA cada quien está solo
  juntos(j, o) { return this.bases.juntos(j, o) && !this.partidas.aSolas(j.mapa); }

  enviar(j, msg) {
    j.con.enviar(JSON.stringify(msg));
    if (msg.t === 'equipo_ok') this.revisarSeguidor(j); // (cualquier cambio del equipo puede cambiar quién te sigue)
  }

  // te devuelve a donde el servidor cree que estás (un paso que no valió)
  corregir(j) {
    this.enviar(j, { t: 'corrige', mapa: j.mapa, ...this.alturaCruce(j), x: j.x, y: j.y, dir: j.dir, surf: Boolean(j.surf), ...(j.bici ? { bici: true } : {}), ...(j.giro ? { giro: j.giro } : {}) });
    if (j.vista) this.acertijos.refrescar(j); // quizá no veía el acertijo como está
  }

  // Lo que el navegador tiene que saber del mapa al que acaba de llegar j: sus acertijos y por dónde todavía no pasa
  llegada(j, guardado = null) {
    const cierres = this.cierres(j);
    j.cierres = JSON.stringify(cierres);
    const hay = Object.keys(cierres.warps).length + Object.keys(cierres.bordes).length;
    return { ...this.acertijos.llegar(j, guardado), ...(hay ? { cierres } : {}) };
  }

  // Las salidas del mapa de j por las que todavía no puede pasar, con lo que se le dice: { mapa, warps: { número: texto },
  // bordes: { mapa de al lado: texto } }. Así el navegador lo dice en la puerta, sin entrar y salir.
  cierres(j) {
    const m = this.mapas.get(j.mapa), h = this.historiaDe(j), r = { mapa: j.mapa, warps: {}, bordes: {} };
    const porque = (id) => {
      const d = this.mapas.get(id);
      if (!d) return 'Por ahí todavía no se puede pasar.';
      return h && !h.puedeEntrar(j, d) ? h.avisoCerrado(d) : this.otraRegion(j, d) ? this.avisoRegion(j) : null;
    };
    for (const [i, w] of (m?.warps ?? []).entries()) {
      if (!w || w.a === '*') continue;
      const texto = h?.puertaCerrada(j, m, i) ?? porque(w.a);
      if (texto) r.warps[i] = texto;
    }
    for (const c of m?.conexiones ?? []) { const texto = this.mapas.has(c.a) ? porque(c.a) : null; if (texto) r.bordes[c.a] = texto; }
    return r;
  }

  // Avanzaste en la historia o ganaste una medalla: quizá se abrió algo aquí
  revisarCierres(j) {
    if (!j.id || !j.cierres) return;
    this.acertijos.alAvanzar(j);
    const c = this.cierres(j), texto = JSON.stringify(c);
    if (texto === j.cierres) return;
    j.cierres = texto;
    this.enviar(j, { t: 'cierres', ...c });
  }

  // Hacia dónde lo lleva el suelo a j (hielo, flechas, corrientes): { dir, giro } o null si puede ir a donde quiera
  empujeDe(j, mapa) {
    const eventos = this.historiaDe(j)?.eventos, puede = this.mo.puede(j);
    return empujon(mapa, j, puede, (x, y) => this.npcs.en(mapa, x, y, j) || Boolean(eventos?.bloquea(j, x, y)), (x, y, dir) => {
      const c = cruce(mapa, x, y), destino = c && this.mapas.get(c.a), h = this.historiaDe(j);
      return Boolean(destino && pasoPosible(destino, c.x, c.y, c.x, c.y, dir, { elev: j.elev, surf: Boolean(j.surf) }, puede)
        && !this.npcs.en(destino, c.x, c.y, j) && !(h && !h.puedeEntrar(j, destino)) && !this.otraRegion(j, destino));
    });
  }

  difundir(msg, excepto) {
    const s = JSON.stringify(msg);
    for (const j of this.jugadores.values()) if (j !== excepto) j.con.enviar(s);
  }

  // solo a quienes están en ese mapa
  difundirEn(idMapa, msg, excepto) {
    const s = JSON.stringify(msg);
    for (const j of this.jugadores.values()) if (j !== excepto && j.mapa === idMapa && (!excepto || this.juntos(j, excepto))) j.con.enviar(s);
  }

  conectar(con, ip) {
    if (this.conexiones.size >= this.max * 2 + 4) { con.cerrar(1013, 'servidor ocupado'); return; }
    const j = {
      con, ip: limpiarIp(ip), id: 0, excesos: 0,
      mensajes: new Cubeta(30, 20), // cualquier mensaje
      pasos: new Cubeta(8, 8.5), // correr son 7.5 casillas por segundo (en BICI, 12: cuentan menos)
      charla: new Cubeta(4, 0.5), // ráfaga de 4, luego 1 cada 2 s
      acciones: new Cubeta(10, 3), // peleas: elegir, mirar, retar...
      viajes: new Cubeta(3, 1), // puertas y salidas
    };
    this.conexiones.add(j);
    j.espera = setTimeout(() => { if (!j.id) con.cerrar(1008, 'sin saludo'); }, 10000);
    j.espera.unref();
    con.on('mensaje', (t) => this.mensaje(j, t));
    con.on('cerrada', () => this.salir(j));
  }

  error(j, codigo, texto) { this.enviar(j, { t: 'error', codigo, texto }); }

  rechazar(j, codigo, texto) {
    this.enviar(j, { t: 'error', codigo, texto, fatal: true });
    j.con.cerrar(4001, codigo);
  }

  mensaje(j, texto) {
    if (!j.mensajes.tomar()) {
      if (++j.excesos > 100) j.con.cerrar(1008, 'demasiados mensajes');
      return;
    }
    let m;
    try { m = JSON.parse(texto); } catch { return this.error(j, 'mensaje_malo', 'Mensaje inválido.'); }
    if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.t !== 'string') {
      return this.error(j, 'mensaje_malo', 'Mensaje inválido.');
    }
    if (!j.id) {
      if (m.t === 'region' && j.eligiendo) return this.elegirRegion(j, m);
      return m.t === 'hola' && !j.eligiendo ? this.hola(j, m) : this.error(j, 'primero_hola', 'Primero hay que saludar.');
    }
    if (j.concurso && !EN_CONCURSO.has(m.t)) return m.t === 'paso' ? this.corregir(j) : undefined; // en plena función no se hace otra cosa
    if (m.t === 'paso') return this.paso(j, m);
    if (m.t === 'pasar') return this.pasar(j, m);
    if (m.t === 'hablar') {
      if (this.historiaDe(j)?.eventos?.enEscena(j)) return;
      if (!esEntero(m.i, 0, 255)) return this.error(j, 'mensaje_malo', 'NPC inválido.');
      if (!j.acciones.tomar()) return undefined;
      if (this.npcs.hablar(j, m.i) && !this.acertijos.hablar(j, m.i) && !this.bases.hablar(j, m.i) && !this.concursos.hablar(j, m.i) && !this.coliseo.hablar(j, m.i) && !this.mo.hablar(j, m.i) && !this.casino.hablar(j, m.i) && !this.mochila.hablar(j, m.i) && !this.hallazgos.hablar(j, m.i) && !this.entrenadores.hablar(j, m.i)) this.historiaDe(j)?.hablar(j, m.i);
      return undefined;
    }
    if (m.t === 'buscar') { // A sin nadie enfrente: una Poké Ball, un árbol de bayas o algo escondido
      if (!j.acciones.tomar() || this.historiaDe(j)?.eventos?.enEscena(j)) return undefined;
      if (!this.acertijos.buscar(j) && !this.concursos.buscar(j) && !this.hallazgos.buscar(j)) this.mo.bucear(j);
      return undefined;
    }
    if (m.t === 'bucear') { // bajas al fondo del mar, o sales (tecla U)
      if (!j.acciones.tomar() || this.historiaDe(j)?.eventos?.enEscena(j)) return undefined;
      if (!this.mo.bucear(j)) this.aviso(j, 'Aquí no se puede bucear: busca el agua más oscura.');
      return undefined;
    }
    if (m.t === 'empujar') { // empujas una roca con FUERZA
      if (!esEntero(m.dir, 1, 4)) return this.error(j, 'mensaje_malo', 'Dirección inválida.');
      if (!j.pasos.tomar(1) || this.historiaDe(j)?.eventos?.enEscena(j)) return undefined;
      return this.acertijos.empujar(j, m.dir);
    }
    if (m.t === 'frente') { // lo que eliges en el FRENTE BATALLA
      if (!j.acciones.tomar()) return this.error(j, 'rapido', 'Vas muy rápido; espera un momento.');
      return this.partidas.tipos.frente?.mensaje(j, m);
    }
    if (m.t === 'panel') { // los paneles de las RUINAS ALFA
      if (!j.acciones.tomar()) return undefined;
      return this.acertijos.contestarPanel(j, m);
    }
    if (m.t === 'bici') { // te montas en la BICI o te bajas
      if (!j.acciones.tomar() || j.pelea || this.historiaDe(j)?.eventos?.enEscena(j)) return undefined;
      return this.mo.montar(j, m.montar === true);
    }
    if (m.t === 'agua') { // empujaste contra el agua o una cascada sin poder usarla: por qué
      if (!j.acciones.tomar()) return undefined;
      j.moEnviado = null; // si aquí sí puede, su página no se enteró: se le dice otra vez
      this.mo.enviar(j);
      return this.mo.mirarAgua(j, this.mapaDe(j), esAgua, esCascada);
    }
    if (TIPOS_MOCHILA.has(m.t)) {
      if (!j.acciones.tomar()) return this.error(j, 'rapido', 'Vas muy rápido; espera un momento.');
      return this.mochila.mensaje(j, m);
    }
    if (TIPOS_HISTORIA.has(m.t)) {
      // en un proyecto sin historia solo hay entrenadores: cerraste lo que dijo uno, empieza la pelea
      const h = this.historiaDe(j);
      if (!h && this.proyectoDe(j) && m.t === 'historia_seguir') return j.acciones.tomar() ? this.entrenadores.seguir(j, m) : undefined;
      if (!h) return this.error(j, 'sin_historia', 'Aquí no hay historia.');
      if (!j.acciones.tomar()) return this.error(j, 'rapido', 'Vas muy rápido; espera un momento.');
      return h.mensaje(j, m);
    }
    if (m.t === 'chat') return this.charlar(j, m);
    if (m.t === 'admin') { // el panel de admin (admin.mjs revisa que lo seas)
      if (!j.acciones.tomar()) return this.error(j, 'rapido', 'Vas muy rápido; espera un momento.');
      return this.admin.mensaje(j, m);
    }
    if (m.t === 'sigue') { // quién de tu equipo te sigue al caminar (-1 = nadie)
      if (!esEntero(m.i, -1, 5)) return this.error(j, 'mensaje_malo', 'Elige a uno de tu equipo.');
      if (!j.acciones.tomar()) return this.error(j, 'rapido', 'Vas muy rápido; espera un momento.');
      this.ponerSigue(j, m.i);
      return this.revisarSeguidor(j, true);
    }
    if (m.t === 'hola') return this.error(j, 'ya_dentro', 'Ya estás dentro.');
    if (['equipo', 'accion', 'espectar', 'dejar', 'retar', 'responder', 'reto_cancelar'].includes(m.t)) {
      if (!j.acciones.tomar()) return this.error(j, 'rapido', 'Vas muy rápido; espera un momento.');
      if (m.t === 'equipo' && j.trato) return this.error(j, 'trato', 'No cambies tu equipo en pleno intercambio.');
      this.peleas.mensaje(j, m);
      return this.mo.enviar(j); // con otro equipo quizá cambian las MO que puedes usar
    }
    if (TIPOS_SOCIAL.has(m.t)) {
      if (!j.acciones.tomar()) return this.error(j, 'rapido', 'Vas muy rápido; espera un momento.');
      return this.social.mensaje(j, m);
    }
    if (TIPOS_COLISEO.has(m.t)) {
      if (!j.acciones.tomar()) return this.error(j, 'rapido', 'Vas muy rápido; espera un momento.');
      return this.coliseo.mensaje(j, m);
    }
    if (m.t === 'mote') return j.acciones.tomar() ? this.oficios.mensaje(j, m) : this.error(j, 'rapido', 'Vas muy rápido; espera un momento.');
    if (m.t === 'evolucionar') return j.acciones.tomar() ? this.evoluciones.mensaje(j, m) : this.error(j, 'rapido', 'Vas muy rápido; espera un momento.');
    if (m.t === 'base') return j.acciones.tomar() ? this.bases.mensaje(j, m) : this.error(j, 'rapido', 'Vas muy rápido; espera un momento.');
    if (m.t === 'concurso' || m.t === 'licua') return j.acciones.tomar() ? (m.t === 'licua' ? this.licuadora : this.concursos).mensaje(j, m) : this.error(j, 'rapido', 'Vas muy rápido; espera un momento.');
    if (m.t === 'casino' || m.t === 'guarderia') {
      if (!j.acciones.tomar()) return this.error(j, 'rapido', 'Vas muy rápido; espera un momento.');
      if (this.historiaDe(j)?.eventos?.enEscena(j)) return undefined;
      return (m.t === 'casino' ? this.casino : this.crianza).mensaje(j, m);
    }
    if (TIPOS_VUELO.has(m.t)) {
      if (!j.acciones.tomar()) return this.error(j, 'rapido', 'Vas muy rápido; espera un momento.');
      return this.vuelo.mensaje(j, m);
    }
    if (TIPOS_MERCADO.has(m.t)) {
      if (!j.acciones.tomar()) return this.error(j, 'rapido', 'Vas muy rápido; espera un momento.');
      return this.mercado.mensaje(j, m);
    }
    return this.error(j, 'tipo_desconocido', 'No conozco ese mensaje.');
  }

  // Saludo: como invitado (modo 'invitado', con nombre), creando una cuenta ('crear', con nombre y contraseña),
  // entrando a una ('entrar') o con el pase que se le dio a ese navegador ('pase'). apariencia: { base, colores }.
  async hola(j, m) {
    if (j.saludando) return;
    if (m.v !== PROTOCOLO) return this.rechazar(j, 'version', 'Tu página es de otra versión: recárgala (F5).');
    if (this.clave && (typeof m.clave !== 'string' || m.clave.length > 200 || !igualSeguro(m.clave, this.clave))) {
      return this.rechazar(j, 'clave', 'Contraseña del servidor incorrecta.');
    }
    const modo = m.modo === undefined ? 'invitado' : m.modo;
    const inicial = { base: this.personajeInicial, colores: {} };
    const pedida = limpiarApariencia(m.apariencia, this.personajes)
      ?? (esIdPersonaje(m.personaje) && this.personajes.has(m.personaje) ? { base: m.personaje, colores: {} } : null);
    let nombre, cuenta = null, pase = null, apariencia;
    if (modo === 'invitado') {
      nombre = limpiarNombre(m.nombre);
      if (!nombre) return this.rechazar(j, 'nombre', 'Nombre inválido: usa letras y números (máximo 16).');
      if (this.cuentas?.existe(nombre)) return this.rechazar(j, 'nombre_cuenta', 'Ese nombre es de una cuenta: entra con su contraseña.');
      apariencia = pedida ?? inicial;
    } else if (modo === 'actualizar' && this.cuentas) {
      j.saludando = true;
      const ocupado = (c, n) => !this.conexiones.has(j) || [...this.conexiones].some(o =>
        o.cuenta === c || o.eligiendo?.cuenta === c || (o.nombre ?? o.eligiendo?.nombre)?.toLocaleLowerCase('es') === n.toLocaleLowerCase('es'));
      try {
        const r = await this.cuentas.actualizar(m, j.ip, ocupado, this.mercado);
        if (r.error) return this.rechazar(j, r.codigo, r.error);
        this.enviar(j, { t: 'actualizada', nombre: r.nombre });
        for (const o of this.jugadores.values()) if (o.cuenta) this.social.mandarAmigos(o);
        this.mercado.avisarCambio();
        return j.con.cerrar(1000, 'actualizada');
      } catch { return this.rechazar(j, 'cuenta', 'No se pudieron guardar los cambios.'); }
    } else if (modo === 'crear' || modo === 'entrar' || modo === 'pase') {
      if (!this.cuentas) return this.rechazar(j, 'sin_cuentas', 'Este servidor no tiene cuentas: entra como invitado.');
      j.saludando = true;
      let r;
      try {
        if (modo === 'crear') r = await this.cuentas.crear(m.nombre, m.contrasena, pedida ?? inicial, j.ip);
        else if (modo === 'entrar') r = await this.cuentas.entrar(m.nombre, m.contrasena, j.ip);
        else r = this.cuentas.conPase(m.pase, j.ip);
      } catch (e) {
        this.log(`Aviso: error revisando una cuenta: ${e.message}`);
        r = { codigo: 'cuenta', error: 'No se pudo revisar la cuenta; inténtalo otra vez.' };
      } finally { j.saludando = false; }
      if (!this.conexiones.has(j) || j.id) return; // se fue (o ya entró) mientras se revisaba
      if (r.error) return this.rechazar(j, r.codigo, r.error);
      ({ cuenta, token: pase } = r);
      nombre = cuenta.nombre;
      // al entrar se puede cambiar cómo se ve el personaje (queda guardado en la cuenta)
      if (modo !== 'crear' && pedida && m.cambiar === true) this.cuentas.cambiarApariencia(cuenta, pedida);
      apariencia = limpiarApariencia(cuenta.apariencia, this.personajes) ?? inicial;
    } else return this.rechazar(j, 'mensaje_malo', 'Saludo inválido.');
    this.entrar(j, { nombre, cuenta, pase, apariencia, modo });
  }

  // Ya se sabe quién es: entra al juego (si hay varias regiones y no tiene una, primero la elige)
  entrar(j, datos) {
    const { nombre, cuenta, pase, apariencia, modo } = datos;
    const minus = nombre.toLocaleLowerCase('es');
    for (const otro of [...this.jugadores.values()]) {
      if (otro.nombre.toLocaleLowerCase('es') !== minus) continue;
      // con cuenta, la misma cuenta desde otro lado; de invitado, el mismo nombre desde la misma IP (recargó la página)
      if (cuenta ? otro.cuenta !== cuenta : otro.ip !== j.ip) return this.rechazar(j, 'nombre_usado', 'Ese nombre ya está conectado.');
      this.error(otro, 'reemplazado', 'Entraste desde otra ventana.');
      otro.con.cerrar(4002, 'reemplazado');
      this.salir(otro);
    }
    if (this.jugadores.size >= this.max) return this.rechazar(j, 'lleno', `El servidor está lleno (${this.max} jugadores).`);
    // la región: la de tu cuenta; si no tienes (o eres invitado), la eliges ahora
    let region = null;
    if (this.regiones.length > 1) {
      region = this.regiones.find((r) => r.id === (j.region ?? cuenta?.region)) ?? null;
      if (!region) {
        j.eligiendo = datos;
        clearTimeout(j.espera);
        j.espera = setTimeout(() => { if (!j.id) j.con.cerrar(1008, 'sin región'); }, 600000);
        j.espera.unref();
        this.enviar(j, {
          t: 'elige_region', regiones: this.regiones.map((r) => ({ id: r.id, nombre: r.nombre })),
          aviso: 'Una vez que elijas, no podrás salir de esa región hasta ganar su LIGA.',
        });
        return undefined;
      }
    }
    const inicio = region ? this.mapas.get(region.inicio) : this.mapa;
    const apariciones = this._apariciones(inicio);
    const [x, y] = apariciones[Math.floor(Math.random() * apariciones.length)];
    clearTimeout(j.espera);
    Object.assign(j, {
      id: this.siguienteId++, nombre, cuenta, personaje: apariencia.base, colores: apariencia.colores, partes: apariencia.partes,
      mapa: inicio.id, x, y, dir: 1, elev: celda(inicio, x, y) & 15, vuelta: null, surf: false, region: region?.id ?? inicio.region ?? null,
      sigue: esEntero(cuenta?.sigue, -1, 5) ? cuenta.sigue : 0,
    });
    // con cuenta, en un proyecto: donde te quedaste (en la liga, en su vestíbulo)
    const lugar = this.lugarGuardado(j);
    if (lugar) Object.assign(j, { mapa: lugar.mapa.id, x: lugar.x, y: lugar.y, dir: lugar.dir, elev: lugar.elev ?? (celda(lugar.mapa, lugar.x, lugar.y) & 15), surf: lugar.surf ?? esAgua(lugar.mapa, lugar.x, lugar.y) });
    this.peleas.preparar(j);
    // con cuenta y la historia: su equipo, su progreso y donde se quedó
    const historia = this.historiaDe(j);
    historia?.cargar(j);
    this.mochila.cargar(j);
    this.hallazgos.cargar(j);
    const ap = historia?.aparicion(j);
    if (ap) Object.assign(j, { surf: esAgua(ap.mapa, ap.x, ap.y), mapa: ap.mapa.id, x: ap.x, y: ap.y, dir: ap.dir, elev: celda(ap.mapa, ap.x, ap.y) & 15 });
    const sigue = this.partidas.alVolver(j); // se le fue la conexión en una partida: sigue donde iba
    if (sigue) Object.assign(j, sigue);
    j.bici = false;
    this.mo.alMover(j, this.mapaDe(j)); // (donde solo se está en BICI, montado)
    this.jugadores.set(j.id, j);
    this.social.alEntrar(j);
    this.enviar(j, {
      t: 'bienvenida', id: j.id, version: VERSION, mapa: j.mapa, ...this.alturaCruce(j), x: j.x, y: j.y, dir: j.dir, combate: this.peleas.infoBienvenida(j),
      jugadores: this.vecinos(j).map((o) => this.publico(o)), total: this.jugadores.size, npcs: this.npcs.lista(this.mapaDe(j)),
      npcsVecinos: this.npcs.vecinos(this.mapaDe(j)),
      apariencia, cuenta: cuenta ? { nombre, pase: modo === 'pase' ? undefined : pase } : null, seguidor: this.seguidorDe(j), sigue: j.sigue,
      historia: historia ? historia.estado(j) : null, caja: historia?.activa(j) ? j.caja : undefined,
      escena: historia?.escenaDe(j) ?? undefined, mochila: this.mochila.estado(j) ?? undefined, hallazgos: this.hallazgos.estado(j) ?? undefined,
      ...(j.surf ? { surf: true } : {}), ...(j.bici ? { bici: true } : {}), ...(this.admin.esAdmin(j) ? { admin: true } : {}), ...this.llegada(j, cuenta?.acertijo),
    });
    j.seguidorVisto = JSON.stringify(this.seguidorDe(j)); // (ya lo sabe; desde aquí se avisa si cambia)
    j.sigueVisto = j.sigue;
    // los del mismo mapa lo ven aparecer; a los demás solo les llega el aviso
    for (const o of this.jugadores.values()) {
      if (o === j) continue;
      this.enviar(o, { t: 'entra', jugador: o.mapa === j.mapa ? this.publico(j) : { id: j.id, nombre, mapa: j.mapa }, total: this.jugadores.size });
    }
    this.mo.enviar(j);
    this.mercado.alEntrar(j); // lo que le pagaron en el comercio mientras no estaba (después de la bienvenida)
    this.coliseo.alEntrar(j); // el torneo de la isla (si hay) y el salón de campeones
    this.partidas.reanudar(j);
    this.log(`entra ${nombre}${cuenta ? '' : ' (invitado)'}${this.admin.esAdmin(j) ? ' [admin]' : ''} (#${j.id}, ${apariencia.base})${j.region && this.regiones.length ? ` en ${j.region}` : ''} desde ${j.ip}; ${this.jugadores.size} conectados`);
    historia?.alLlegar(j, this.mapaDe(j));
    historia?.revisarSolos(j); // lo que se cumplió mientras no estabas (una medalla ganada antes de que tocara)
    return undefined;
  }

  // Eligió su región (la primera vez; con cuenta queda guardada y no se cambia)
  elegirRegion(j, m) {
    const d = j.eligiendo;
    const r = typeof m.region === 'string' ? this.regiones.find((x) => x.id === m.region) : null;
    if (!r) return this.error(j, 'region', 'Esa región no existe.');
    j.eligiendo = null;
    j.region = r.id;
    if (d.cuenta && !d.cuenta.region) { d.cuenta.region = r.id; this.cuentas?.guardar(); }
    this.log(`${d.nombre} eligió ${r.nombre}`);
    return this.entrar(j, d);
  }

  paso(j, m) {
    const { x, y, dir } = m;
    if (!esEntero(dir, 1, 4) || !esEntero(x, -1, 1024) || !esEntero(y, -1, 1024)
      || (m.correr !== undefined && typeof m.correr !== 'boolean')) {
      return this.error(j, 'mensaje_malo', 'Paso inválido.');
    }
    const eventos = this.historiaDe(j)?.eventos;
    if (eventos?.enEscena(j)) return this.corregir(j);
    const mapa = this.mapaDe(j), empuje = mapa.empujeMap?.size ? this.empujeDe(j, mapa) : null;
    if (empuje && dir !== empuje.dir) return this.corregir(j); // resbala, o lo lleva la corriente
    if (x === j.x && y === j.y) { // solo gira
      if (dir !== j.dir) { j.dir = dir; this.difundirEn(j.mapa, { t: 'gira', id: j.id, dir }, j); }
      return;
    }
    // Solo pasos enviados desde el mapa de la pelea vigente. Un paso en tránsito
    // de antes o después de la pelea no debe aplicar al estado siguiente.
    if ((j.pelea || m.pelea !== undefined) && (!j.pelea || j.pelea.torneo || m.pelea !== j.pelea.id)) return this.corregir(j);
    if (j.visto) { // un entrenador te vio y viene caminando: no te escapas
      if (j.visto.hasta > Date.now() && j.visto.mapa === j.mapa) return this.corregir(j);
      j.visto = null;
    }
    const [dx, dy] = DIRECCIONES[dir];
    if (x !== j.x + dx || y !== j.y + dy || !j.pasos.tomar(j.bici ? 0.6 : 1)) return this.corregir(j);
    if (celda(mapa, x, y) === null && eventos?.rescate(j) && eventos.bloquea(j, x, y)) return this.corregir(j);
    if (celda(mapa, x, y) === null) return j.pelea ? this.corregir(j) : this.cruzar(j, mapa, x, y, dir, m.correr === true, empuje);
    // las mismas reglas que el navegador: SURF, CASCADA y bordillos (en un bordillo se salta a la casilla de después)
    const r = pasoPosible(mapa, j.x, j.y, x, y, dir, { elev: j.elev, surf: Boolean(j.surf) }, this.mo.puede(j));
    if (!r || this.npcs.en(mapa, r.x, r.y, j)) return this.corregir(j);
    if (eventos?.bloquea(j, r.x, r.y)) return this.corregir(j);
    if (j.pelea && warpEn(mapa, r.x, r.y, r.elev, w => w.tipo === 'pisar') >= 0) return this.corregir(j);
    if (!this.acertijos.girar(j, r.x, r.y, dir)) return this.corregir(j); // una puerta giratoria que no puede girar
    Object.assign(j, { x: r.x, y: r.y, dir, elev: r.elev, surf: r.surf, giro: empuje?.giro ?? 0 });
    this.mo.alMover(j, mapa);
    // dentro de los edificios no se corre (como en el juego)
    this.difundirEn(j.mapa, {
      t: 'paso', id: j.id, ...this.alturaCruce(j), x: r.x, y: r.y, dir, correr: m.correr === true && mapa.correr !== false && !r.surf,
      ...(r.surf ? { surf: true } : {}), ...(r.salto ? { salto: true } : {}), ...(j.bici ? { bici: true } : {}), ...(empuje ? { desliza: empuje.giro ? 2 : 1 } : {}),
    }, j);
    if (j.pelea) return; // sin viajes, eventos ni encuentros simultáneos
    this.crianza.alPisar(j); // los pasos de la GUARDERÍA y de los HUEVOS
    this.npcs.imitar(j, dir);
    if (this.acertijos.alPisar(j)) return; // un interruptor, el hielo que se rompe...
    if (this.partidas.alPisar(j)) return; // se acabaron los pasos del SAFARI
    // escaleras y demás casillas que te llevan a otro lado con solo pisarlas
    const w = warpEn(mapa, j.x, j.y, j.elev, (v) => v.tipo === 'pisar');
    if (w >= 0) { this.viajar(j, mapa, w); return; }
    if (!this.historiaDe(j)?.alPisar(j) && !this.entrenadores.alPisar(j)) this.peleas.alPisar(j);
  }

  // Un paso fuera del borde del mapa: si ahí empieza un mapa conectado (la ruta de al lado), se pasa a él sin
  // fundido, como en el juego. (x, y) son del mapa de origen; en el otro mapa se cae en la casilla que toca.
  cruzar(j, origen, x, y, dir, correr, empuje = null) {
    const c = cruce(origen, x, y);
    const destino = c ? this.mapas.get(c.a) : null;
    const r = destino && pasoPosible(destino, c.x, c.y, c.x, c.y, dir, { elev: j.elev, surf: Boolean(j.surf) }, this.mo.puede(j));
    if (!r || r.salto || this.npcs.en(destino, c.x, c.y, j)) return this.corregir(j);
    const historia = this.historiaDe(j);
    if (historia && !historia.puedeEntrar(j, destino)) { // todavía no toca ir para allá
      this.corregir(j);
      return this.aviso(j, historia.avisoCerrado(destino));
    }
    if (this.otraRegion(j, destino)) { this.corregir(j); return this.aviso(j, this.avisoRegion(j)); }
    // los de aquí te ven dar el paso y desaparecer; los de allá, llegar caminando
    this.difundirEn(origen.id, { t: 'paso', id: j.id, x, y, dir, correr: correr && origen.correr !== false && !j.surf, ...(j.surf ? { surf: true } : {}), ...(j.bici ? { bici: true } : {}) }, j);
    this.difundirEn(origen.id, { t: 'se_va', id: j.id, como: 'borde' }, j);
    const e = celda(destino, c.x, c.y) & 15;
    Object.assign(j, { mapa: destino.id, x: c.x, y: c.y, dir, elev: r.surf ? 1 : e === 0 || e === 15 ? j.elev : e, surf: r.surf });
    this.mo.alMover(j, destino);
    this.enviar(j, { t: 'cruce', mapa: destino.id, x: c.x, y: c.y, dir, ...(r.surf ? { surf: true } : {}), ...(j.bici ? { bici: true } : {}), jugadores: this.vecinos(j).map((o) => this.publico(o)), npcs: this.npcs.lista(destino), npcsVecinos: this.npcs.vecinos(destino), ...this.llegada(j) });
    this.difundirEn(destino.id, { t: 'llega', jugador: this.publico(j), como: 'borde', correr: correr && destino.correr !== false && !r.surf }, j);
    historia?.alLlegar(j, destino);
    this.partidas.alLlegar(j, destino);
    this.dejarSalas(j);
    this.crianza.alPisar(j);
    if (this.partidas.alPisar(j)) return;
    if (!this.historiaDe(j)?.alPisar(j) && !this.entrenadores.alPisar(j)) this.peleas.alPisar(j);
  }

  // Se fue a otro mapa: ni el concurso ni la LICUABAYAS lo esperan
  dejarSalas(j) {
    if (j.licua) this.licuadora.mensaje(j, { accion: 'salir' });
    this.concursos.alSalir(j);
  }

  // Avisos que se repiten (empujar contra un lugar cerrado): uno cada 3 s como mucho
  aviso(j, texto) {
    const ahora = Date.now();
    if (j.ultimoAviso && ahora - j.ultimoAviso < 3000) return;
    j.ultimoAviso = ahora;
    this.enviar(j, { t: 'aviso', texto });
  }

  // La historia te lleva a otro lado (colectivo, lancha, el final de un capítulo): como un viaje por una puerta
  teletransportar(j, idMapa, x, y, dir = 1) {
    const destino = this.mapas.get(idMapa);
    if (!destino || j.pelea || celda(destino, x, y) === null) return false;
    const h = this.historiaDe(j);
    if (h?.eventos?.rescate(j) && destino.id !== j.mapa && j.equipo.some(s => s.ps !== 0)) return false;
    if (this.otraRegion(j, destino)) { this.aviso(j, this.avisoRegion(j)); return false; }
    this.difundirEn(j.mapa, { t: 'se_va', id: j.id, como: 'puerta' }, j);
    j.vuelta = null;
    Object.assign(j, { mapa: destino.id, x, y, dir: esEntero(dir, 1, 4) ? dir : 1, elev: celda(destino, x, y) & 15, surf: esAgua(destino, x, y) });
    this.mo.alMover(j, destino);
    this.enviar(j, { t: 'viaje', mapa: destino.id, x, y, dir: j.dir, warp: -1, ...(j.surf ? { surf: true } : {}), ...(j.bici ? { bici: true } : {}), jugadores: this.vecinos(j).map((o) => this.publico(o)), npcs: this.npcs.lista(destino), npcsVecinos: this.npcs.vecinos(destino), ...this.llegada(j) });
    this.difundirEn(destino.id, { t: 'llega', jugador: this.publico(j), warp: -1 }, j);
    this.log(`${j.nombre} viaja a ${destino.nombre} (${destino.id})`);
    this.historiaDe(j)?.alLlegar(j, destino);
    this.partidas.alLlegar(j, destino);
    this.dejarSalas(j);
    return true;
  }

  // Usar una puerta o una salida empujando hacia `dir`: una flecha (alfombra de salida, escalera de lado) donde estás
  // parado, o una puerta delante si empujas hacia arriba. Igual que TryArrowWarp y TryDoorWarp del juego.
  pasar(j, m) {
    if (!esEntero(m.dir, 1, 4)) return this.error(j, 'mensaje_malo', 'Dirección inválida.');
    if (this.historiaDe(j)?.eventos?.enEscena(j)) return this.error(j, 'viaje', 'Termina la escena antes de salir.');
    if (j.pelea) return this.error(j, 'viaje', 'No puedes irte en plena pelea.');
    if (!j.viajes.tomar()) return this.error(j, 'viaje', 'Espera un momento.');
    const mapa = this.mapaDe(j);
    const salida = salidaHacia(mapa, j.x, j.y, j.elev, m.dir);
    if (!salida) return this.error(j, 'viaje', 'Por aquí no se puede pasar.');
    j.dir = m.dir;
    if (this.partidas.puerta(j, mapa, salida.i)) return this.enviar(j, { t: 'error', codigo: 'viaje', texto: '', x: j.x, y: j.y, dir: j.dir }); // primero te preguntan
    this.viajar(j, mapa, salida.i);
  }

  // Lleva a j por el warp número `i` de `origen` al warp de llegada de su mapa destino. Ahí mira hacia donde dice
  // el warp de llegada y, si es una puerta o escalera de casa, sale un paso (como Task_ExitDoor).
  viajar(j, origen, i) {
    if (this.bases.es(origen.id) && this.bases.salir(j)) return undefined;
    const w = origen.warps[i];
    let idDestino = w.a, llegada = w.w;
    if (idDestino === '*') { // MAP_DYNAMIC: de vuelta por donde entraste
      if (!j.vuelta) return this.error(j, 'viaje', 'Por ahí todavía no se puede pasar.');
      ({ mapa: idDestino, warp: llegada } = j.vuelta);
    }
    const destino = this.mapas.get(idDestino);
    const wd = destino && Array.isArray(destino.warps) ? destino.warps[llegada] : null;
    if (!wd || !Number.isInteger(wd.x) || !Number.isInteger(wd.y)) {
      // no hay ese mapa: te quedas donde estabas (el navegador vuelve a mostrarte)
      return this.enviar(j, { t: 'error', codigo: 'viaje', texto: 'Por ahí todavía no se puede pasar.', x: j.x, y: j.y, dir: j.dir });
    }
    const historia = this.historiaDe(j), llave = historia?.puertaCerrada(j, origen, i);
    if (llave) return this.enviar(j, { t: 'error', codigo: 'viaje', texto: llave, x: j.x, y: j.y, dir: j.dir });
    if (historia && !historia.puedeEntrar(j, destino)) {
      return this.enviar(j, { t: 'error', codigo: 'viaje', texto: historia.avisoCerrado(destino), x: j.x, y: j.y, dir: j.dir });
    }
    if (this.otraRegion(j, destino)) return this.enviar(j, { t: 'error', codigo: 'viaje', texto: this.avisoRegion(j), x: j.x, y: j.y, dir: j.dir });
    const dir = esEntero(wd.mira, 1, 4) ? wd.mira : j.dir;
    let { x, y } = wd;
    if (wd.sale) {
      const [dx, dy] = DIRECCIONES[dir];
      if (celda(destino, x + dx, y + dy) !== null && !this.npcs.en(destino, x + dx, y + dy, j)) { x += dx; y += dy; }
    }
    this.difundirEn(j.mapa, { t: 'se_va', id: j.id, como: w.tipo }, j);
    j.vuelta = { mapa: origen.id, warp: i };
    Object.assign(j, { mapa: destino.id, x, y, dir, elev: celda(destino, x, y) & 15, surf: esAgua(destino, x, y) });
    this.mo.alMover(j, destino);
    this.enviar(j, { t: 'viaje', mapa: destino.id, x, y, dir, warp: llegada, ...(j.surf ? { surf: true } : {}), ...(j.bici ? { bici: true } : {}), jugadores: this.vecinos(j).map((o) => this.publico(o)), npcs: this.npcs.lista(destino), npcsVecinos: this.npcs.vecinos(destino), ...this.llegada(j) });
    this.difundirEn(destino.id, { t: 'llega', jugador: this.publico(j), warp: llegada }, j);
    this.log(`${j.nombre} pasa a ${destino.nombre}${destino.interior ? ' (interior)' : ''} (${destino.id})`);
    historia?.alLlegar(j, destino);
    this.partidas.alLlegar(j, destino);
    this.dejarSalas(j);
  }

  charlar(j, m) {
    const texto = limpiarTexto(m.texto, CHAT_MAX);
    if (!texto) return;
    if (!j.charla.tomar()) return this.error(j, 'chat_rapido', 'Vas muy rápido; espera un momento.');
    if (this.proyectoDe(j) && /^\/medallas?$/i.test(texto)) { // tus medallas del proyecto (solo te llega a ti)
      const lista = this.entrenadores.medallas(j);
      return this.enviar(j, { t: 'aviso', texto: lista.length ? `Tus medallas (${lista.length}): ${lista.join(', ')}.` : 'Todavía no tienes medallas.' });
    }
    this.difundir({ t: 'chat', id: j.id, nombre: j.nombre, texto }); // el chat llega a todos los mapas
    this.log(`[chat] ${j.nombre}: ${texto}`);
  }

  salir(j) {
    if (!this.conexiones.delete(j)) return;
    clearTimeout(j.espera);
    if (j.id && this.jugadores.get(j.id) === j) {
      this.guardarLugar(j);
      this.peleas.alSalir(j);
      this.historiaDe(j)?.alSalir(j);
      this.mochila.alSalir(j);
      this.social.alSalir(j);
      this.mercado.alSalir(j);
      this.coliseo.alSalir(j);
      this.partidas.alSalir(j);
      this.licuadora.alSalir(j);
      this.concursos.alSalir(j);
      this.jugadores.delete(j.id);
      this.difundir({ t: 'sale', id: j.id, nombre: j.nombre, total: this.jugadores.size });
      this.log(`sale ${j.nombre} (#${j.id}); ${this.jugadores.size} conectados`);
    }
  }

  _latido() {
    for (const j of this.conexiones) {
      if (!j.con.vivo) j.con.cerrar(1001, 'sin respuesta');
      else { j.con.vivo = false; j.con.ping(); }
    }
  }

  cerrar() {
    clearInterval(this.latido);
    this.npcs.cerrar();
    this.mo.cerrar();
    this.partidas.cerrar();
    this.licuadora.cerrarTodo();
    this.concursos.cerrarTodo();
    for (const j of this.jugadores.values()) { this.historiaDe(j)?.alSalir(j); this.guardarLugar(j); } // dónde se quedó cada uno, antes de escribir
    this.cuentas?.cerrar();
    this.peleas.cerrarTodo();
    this.coliseo.cerrar();
    for (const j of [...this.conexiones]) j.con.cerrar(1001, 'servidor apagado');
  }
}

function atender(req, res, juego) {
  const cab = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-cache' };
  const fin = (estado) => { res.writeHead(estado, cab); res.end(); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return fin(405);
  let ruta;
  try { ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return fin(400); }
  if (ruta.includes('\0')) return fin(400);
  if (ruta === '/info') {
    const cuerpo = JSON.stringify(juego.info());
    res.writeHead(200, { ...cab, 'Content-Type': TIPOS['.json'] });
    return res.end(req.method === 'HEAD' ? undefined : cuerpo);
  }
  if (ruta === '/') ruta = '/index.html';
  // con un proyecto propio, los mapas donde pusiste a alguien salen de memoria (ya con tus entrenadores)
  const deProyecto = juego.mapasProyecto.size && /^\/datos\/mapas\/(\d{1,3}\.\d{1,3})\.json$/.exec(ruta);
  if (deProyecto && juego.mapasProyecto.has(deProyecto[1])) {
    const texto = juego.mapasProyecto.get(deProyecto[1]);
    const etiqueta = `"p-${crypto.createHash('sha1').update(texto).digest('base64url').slice(0, 16)}"`;
    const h = { ...cab, 'Content-Type': TIPOS['.json'], ETag: etiqueta };
    if (req.headers['if-none-match'] === etiqueta) { res.writeHead(304, h); return res.end(); }
    const cuerpo = Buffer.from(texto);
    h['Content-Length'] = cuerpo.length;
    res.writeHead(200, h);
    return res.end(req.method === 'HEAD' ? undefined : cuerpo);
  }
  let raiz = PUBLICO, resto = ruta;
  if (ruta.startsWith('/datos/')) { raiz = DATOS; resto = ruta.slice('/datos'.length); }
  const archivo = path.resolve(raiz, '.' + resto);
  const ext = path.extname(archivo).toLowerCase();
  if (!archivo.startsWith(raiz + path.sep) || !TIPOS[ext] || archivo === path.join(DATOS, HALLAZGOS)) return fin(404); // (dónde están los objetos escondidos no se cuenta)
  fs.stat(archivo, (err, st) => {
    if (err || !st.isFile()) return fin(404);
    // el navegador guarda los archivos y pregunta si cambiaron (ETag): el motor de animaciones y rom.bin pesan varios MB
    const etiqueta = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    const h = { ...cab, 'Content-Type': TIPOS[ext], ETag: etiqueta };
    if (ext === '.html') { h['Content-Security-Policy'] = CSP; h['X-Frame-Options'] = 'DENY'; }
    if (ext === '.svg') h['Content-Security-Policy'] = "default-src 'none'; frame-ancestors 'none'"; // solo dibujo, nada de scripts
    if (req.headers['if-none-match'] === etiqueta) { res.writeHead(304, h); return res.end(); }
    leerArchivo(archivo, st, ext, /\bgzip\b/.test(req.headers['accept-encoding'] ?? ''), (err2, datos, gz) => {
      if (err2) return fin(404);
      if (gz) { h['Content-Encoding'] = 'gzip'; h.Vary = 'Accept-Encoding'; }
      h['Content-Length'] = datos.length;
      res.writeHead(200, h);
      res.end(req.method === 'HEAD' ? undefined : datos);
    });
  });
}

// Los archivos grandes de texto o binarios se comprimen una vez y se guardan en memoria mientras no cambien
const COMPRIMIBLE = new Set(['.js', '.json', '.bin', '.css', '.html', '.ttf']);
const MIN_GZIP = 32 * 1024;
const comprimidos = new Map(); // archivo -> { clave, datos }
function leerArchivo(archivo, st, ext, aceptaGzip, listo) {
  if (!aceptaGzip || !COMPRIMIBLE.has(ext) || st.size < MIN_GZIP) {
    fs.readFile(archivo, (err, datos) => listo(err, datos, false));
    return;
  }
  const clave = `${st.size}:${st.mtimeMs}`;
  const c = comprimidos.get(archivo);
  if (c?.clave === clave) { listo(null, c.datos, true); return; }
  fs.readFile(archivo, (err, datos) => {
    if (err) { listo(err); return; }
    zlib.gzip(datos, { level: 6 }, (err2, gz) => {
      if (err2) { listo(null, datos, false); return; }
      comprimidos.set(archivo, { clave, datos: gz });
      listo(null, gz, true);
    });
  });
}

const HALLAZGOS = 'hallazgos.json', CONCURSOS = 'concursos.json', BASES = 'bases.json', FRENTE = 'frente.json'; // de herramientas/hallazgos.mjs, concursos.mjs, bases.mjs y frente.mjs
export function leerHallazgos(carpeta) {
  const leer = (f) => { try { return JSON.parse(fs.readFileSync(path.join(carpeta, f), 'utf8')); } catch { return null; } };
  const h = leer(HALLAZGOS); // sin él, no hay objetos en el suelo
  return h && { ...h, concursos: leer(CONCURSOS), bases: leer(BASES), frente: leer(FRENTE) };
}

export function crearServidor({ puerto = 7380, host = '0.0.0.0', mapa, mapas = null, clave = '', max = 10, personajes, log = console.log, combate = null, opcionesPelea, cuentas = null, historia = null, proyecto = null, proyectos = null, admin = null, coliseo = null, hallazgos = null }) {
  const juego = new Juego({ mapa, mapas, clave, max, personajes, log, combate, opcionesPelea, cuentas, historia, proyecto, proyectos, admin, coliseo, hallazgos });
  const servidor = http.createServer((req, res) => atender(req, res, juego));
  servidor.headersTimeout = 10000;
  servidor.requestTimeout = 15000;
  servidor.on('upgrade', (req, socket, cabeza) => {
    socket.on('error', () => socket.destroy());
    let ruta = '';
    try { ruta = new URL(req.url, 'http://x').pathname; } catch { /* inválida */ }
    if (ruta !== '/ws') { socket.destroy(); return; }
    const con = aceptar(req, socket, cabeza, MAX_MENSAJE);
    // Solo el proxy local de producción sobrescribe X-Real-IP.
    const ip = req.headers['x-real-ip'];
    const proxy = process.env.QUETZAL_VPS === '1' && host === '127.0.0.1' && socket.remoteAddress === host;
    if (con) juego.conectar(con, proxy && typeof ip === 'string' && isIP(ip) ? ip : socket.remoteAddress);
  });
  return {
    servidor,
    juego,
    escuchar: () => new Promise((ok, mal) => {
      servidor.once('error', mal);
      servidor.listen(puerto, host, () => ok(servidor.address().port));
    }),
    cerrar: () => new Promise((ok) => {
      juego.cerrar();
      servidor.close(() => ok());
      servidor.closeAllConnections();
    }),
  };
}

function leerOpciones(argv) {
  const op = { puerto: 7380, host: '0.0.0.0', mapa: null, clave: process.env.QUETZAL_CLAVE || '', max: 10 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = argv[i + 1];
    if (a === '--ayuda' || a === '-h') {
      console.log('Uso: node servidor/servidor.mjs [--puerto 7380] [--mapa 0.0] [--clave secreto] [--max 10] [--host 127.0.0.1] [--cuentas otro.json]');
      console.log('  --cuentas: otro archivo de cuentas (por ejemplo, para un servidor de prueba que no toque las de verdad).');
      console.log('  Sin --mapa (o con un mapa de Mayab) se juega la región de Mayab con su historia; con otro mapa, Hoenn sin historia.');
      console.log('  --proyecto proyectos/<nombre>.json: tus entrenadores y líderes (los pones con herramientas/editor/) sobre');
      console.log('    los mapas de Kanto, Johto o Hoenn. Si el archivo todavía no existe, arranca sin ellos.');
      console.log('    Se puede poner varias veces (uno por región): al entrar por primera vez cada quien elige su región');
      console.log('    y no sale de ella hasta ganar su liga. Sin --mapa se empieza en el inicio de la región del primero.');
      console.log('  --admin otro.json: quién es admin y la probabilidad de los shiny (por defecto, admin.json junto a las cuentas).');
      process.exit(0);
    }
    if (v === undefined) throw new Error(`falta el valor de ${a}`);
    if (a === '--puerto') op.puerto = Number(v);
    else if (a === '--mapa') op.mapa = v;
    else if (a === '--clave') op.clave = v;
    else if (a === '--max') op.max = Number(v);
    else if (a === '--host') op.host = v;
    else if (a === '--cuentas') op.cuentas = v;
    else if (a === '--proyecto') (op.proyectos ??= []).push(v);
    else if (a === '--admin') op.admin = v;
    else throw new Error(`opción desconocida: ${a}`);
    i++;
  }
  if (!esEntero(op.puerto, 1, 65535)) throw new Error('--puerto debe ser un número entre 1 y 65535');
  if (!esEntero(op.max, 1, 50)) throw new Error('--max debe ser un número entre 1 y 50');
  if (op.mapa !== null && !/^\d{1,3}\.\d{1,3}$/.test(op.mapa)) throw new Error('--mapa debe ser grupo.número, por ejemplo 0.0');
  if (op.cuentas !== undefined && !op.cuentas.toLowerCase().endsWith('.json')) throw new Error('--cuentas debe ser un archivo .json');
  if (op.admin !== undefined && !op.admin.toLowerCase().endsWith('.json')) throw new Error('--admin debe ser un archivo .json');
  for (const p of op.proyectos ?? []) if (!p.toLowerCase().endsWith('.json')) throw new Error('--proyecto debe ser un archivo .json');
  if (!/^(\d{1,3}\.){3}\d{1,3}$|^::1?$/.test(op.host)) throw new Error('--host debe ser una IP, por ejemplo 127.0.0.1');
  return op;
}

function direccionesLocales() {
  const ips = [];
  for (const lista of Object.values(os.networkInterfaces())) {
    for (const d of lista || []) if (d.family === 'IPv4' && !d.internal) ips.push(d.address);
  }
  return ips;
}

async function main() {
  let op;
  try { op = leerOpciones(process.argv.slice(2)); } catch (e) { console.error('Error:', e.message); process.exit(1); }
  let indice = {};
  try { indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')); } catch {
    console.warn('Aviso: no pude leer datos/indice.json; solo estará el personaje inicial.');
  }
  // tus proyectos (uno por región): se leen primero, porque sin --mapa se empieza en la región del primero
  const crudos = [];
  for (const archivoProyecto of (op.proyectos ?? []).map((f) => path.resolve(f))) {
    const id = path.basename(archivoProyecto, path.extname(archivoProyecto)).toLowerCase();
    if (!NOMBRE_PROYECTO.test(id)) {
      console.error(`El nombre del proyecto (${id}) solo puede llevar letras minúsculas, números y guiones.`);
      process.exit(1);
    }
    let crudo = null;
    try { crudo = JSON.parse(fs.readFileSync(archivoProyecto, 'utf8')); } catch (e) {
      if (e.code === 'ENOENT') { console.warn(`Aviso: todavía no existe ${path.relative(process.cwd(), archivoProyecto)} (créalo con el editor); arranca sin él.`); continue; }
      console.error(`No pude leer el proyecto ${archivoProyecto}: ${e.message}`);
      process.exit(1);
    }
    if (crudos.some((c) => c.id === id || (crudo?.region && c.crudo.region === crudo.region))) {
      console.error(`Hay dos proyectos de la misma región (${crudo?.region ?? id}): pon uno por región.`);
      process.exit(1);
    }
    crudos.push({ id, crudo });
  }
  if (op.mapa === null && crudos.length) op.mapa = indice.regiones?.[crudos[0].crudo?.region]?.inicio ?? null;
  // la región de Mayab (la arma el extractor con historia/mundo.json) va aparte de los mapas de Hoenn
  const mayab = indice.mayab && Number.isInteger(indice.mayab.grupo)
    && (op.mapa === null || op.mapa.startsWith(`${indice.mayab.grupo}.`)) ? indice.mayab : null;
  op.mapa ??= mayab?.inicio ?? '0.0';
  const archivo = path.join(DATOS, 'mapas', `${op.mapa}.json`);
  if (!fs.existsSync(archivo)) {
    console.error(`No encuentro ${archivo}.`);
    console.error('Primero saca los mapas de tu ROM:  node herramientas/extraer.mjs "C:\\ruta\\a\\tu\\rom.gba"');
    process.exit(1);
  }
  const mapa = JSON.parse(fs.readFileSync(archivo, 'utf8'));
  // lista de personajes elegibles y de mapas (la escribe el extractor)
  let personajes = [PERSONAJE_INICIAL];
  const mapas = [mapa];
  for (const id of Object.keys(indice.mapas ?? {})) {
    if (id === mapa.id || !ID_MAPA.test(id) || (mayab ? !id.startsWith(`${mayab.grupo}.`) : id.startsWith('100.'))) continue;
    try { mapas.push(JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8'))); } catch (e) {
      console.warn(`Aviso: no pude leer el mapa ${id}: ${e.message}`);
    }
  }
  const ids = (Array.isArray(indice.personajes) ? indice.personajes : []).map((p) => (typeof p === 'string' ? p : p?.id)).filter(esIdPersonaje);
  if (ids.length) personajes = ids;
  let combate = null;
  try { combate = cargarDatos(path.join(DATOS, 'combate')); } catch (e) { console.warn('Aviso: no pude leer datos/combate:', e.message); }
  if (!combate) console.warn('Aviso: sin datos de combate; vuelve a correr el extractor para tener peleas.');
  const hora = () => new Date().toLocaleTimeString('es-MX', { hour12: false });
  const log = (t) => console.log(`[${hora()}] ${t}`);
  let cuentas = null;
  const archivoCuentas = op.cuentas ? path.resolve(op.cuentas) : CUENTAS;
  try { cuentas = new Cuentas({ archivo: archivoCuentas, log }); } catch (e) {
    console.error(`No pude leer las cuentas (${archivoCuentas}): ${e.message}`);
    process.exit(1); // mejor no arrancar que perder las cuentas al reescribir el archivo
  }
  let historia = null;
  if (mayab) {
    try { historia = cargarHistoria(HISTORIA, indice, DATOS); } catch (e) { console.warn(`Aviso: no pude leer la historia (historia/): ${e.message}`); }
  }
  // tus proyectos: entrenadores, líderes, liga y transportes propios (solo sin la historia de Mayab)
  const proyectos = [];
  if (crudos.length && mayab) console.warn('Aviso: --proyecto es para los mapas de Kanto, Johto o Hoenn (usa --mapa); en Mayab no se carga.');
  else if (crudos.length && !combate) console.warn('Aviso: sin datos de combate no se pueden cargar los proyectos.');
  else {
    for (const { id, crudo } of crudos) {
      const r = cargarProyecto(crudo, { mapas, datos: combate, sprites: Array.isArray(indice.npcs) ? indice.npcs : [] });
      for (const a of r.avisos) console.warn(`  Aviso (${id}): ${a}`);
      const region = r.proyecto.region ?? mapa.region ?? null;
      // su historia, si tiene (historia/<región>.json): sus personajes van a los mapas, después de los del proyecto
      let historiaRegion = null;
      const archivoHistoria = region ? path.join(HISTORIA, `${region}.json`) : null;
      if (archivoHistoria && fs.existsSync(archivoHistoria)) {
        try {
          historiaRegion = cargarHistoriaRegion(JSON.parse(fs.readFileSync(archivoHistoria, 'utf8')), { proyecto: id, dirDatos: DATOS, datos: combate });
          const puestos = ponerActores(mapas, historiaRegion);
          for (const a of puestos.avisos) console.warn(`  Aviso (historia de ${region}): ${a}`);
          for (const mid of puestos.cambiados) r.mapasJson.set(mid, JSON.stringify(mapas.find((m) => m.id === mid)));
        } catch (e) { console.warn(`Aviso: no pude leer la historia de ${region} (${archivoHistoria}): ${e.message}`); historiaRegion = null; }
      }
      proyectos.push({
        id, nombre: r.proyecto.nombre, mapasJson: r.mapasJson, resumen: r.proyecto, region,
        nombreRegion: indice.regiones?.[region]?.nombre ?? region, inicio: indice.regiones?.[region]?.inicio ?? mapa.id,
        historia: historiaRegion,
      });
    }
  }
  const archivoAdmin = op.admin ? path.resolve(op.admin) : path.join(path.dirname(archivoCuentas), NOMBRE_ADMIN);
  if (process.env.QUETZAL_VPS === '1') {
    const completas = ['hoenn', 'kanto', 'johto'].every((id) =>
      proyectos.some((p) => p.id === id && p.region === id && p.historia && mapas.some((m) => m.id === p.inicio)));
    if (!completas || !combate || op.host !== '127.0.0.1' || !op.cuentas) {
      throw new Error('VPS requiere las tres campañas, combate, cuentas persistentes y escucha local');
    }
  }
  const archivoColiseo = path.join(path.dirname(archivoCuentas), NOMBRE_COLISEO);
  const s = crearServidor({ ...op, mapa, mapas, personajes, combate, log, cuentas, historia, proyectos, admin: { archivo: archivoAdmin }, coliseo: { archivo: archivoColiseo }, hallazgos: leerHallazgos(DATOS) });
  try {
    await s.escuchar();
  } catch (e) {
    console.error(e.code === 'EADDRINUSE' ? `El puerto ${op.puerto} ya está en uso (¿ya hay otro servidor abierto?).` : e.message);
    process.exit(1);
  }
  const interiores = mapas.filter((m) => m.interior).length;
  console.log(`Quetzal Online ${VERSION}: se aparece en ${mapa.nombre} (mapa ${mapa.id}); ${mapas.length} mapas`
    + `${interiores ? ` (${interiores} interiores)` : ''}, hasta ${op.max} jugadores, ${personajes.length} personajes`);
  if (combate) {
    const conHierba = mapas.filter((m) => s.juego.peleas.siSirve(s.juego.mapas.get(m.id).encuentros));
    console.log(`  Peleas: ${combate.especies.filter((e) => e?.sel).length} Pokémon, ${combate.movs.length - 1} movimientos; hierba alta: ${conHierba.length ? conHierba.map((m) => `${m.nombre} (${(m.hierba || []).length} casillas)`).join(', ') : 'no'}`);
  }
  if (historia) {
    const g = historia.guion;
    console.log(`  Historia de Mayab: ${g.capitulos.length} capítulos, ${g.capitulos.reduce((n, c) => n + c.pasos.length, 0)} pasos (se juega con cuenta; los invitados pasean libres)`);
  }
  for (const proyecto of proyectos) {
    const ents = proyecto.resumen.entrenadores, lideres = ents.filter((e) => e.tipo === 'lider').length, liga = ents.filter((e) => e.tipo === 'liga').length;
    console.log(`  ${proyecto.nombreRegion}: "${proyecto.nombre}" con ${ents.length - lideres - liga} entrenadores, ${lideres} líderes, `
      + `${liga ? `liga de ${liga}` : 'sin liga'} y ${proyecto.resumen.transportes?.length ?? 0} transportes en ${proyecto.mapasJson.size} mapas (/medallas en el chat)`);
    const hr = proyecto.historia;
    if (hr) {
      console.log(`    Historia "${hr.region.nombre}": ${hr.guion.capitulos.length} capítulos, ${hr.guion.capitulos.reduce((n, c) => n + c.pasos.length, 0)} pasos, `
        + `${Object.keys(hr.sitios.actores).length} personajes (se juega con cuenta: equipo, mochila y Centros como en Mayab)`);
    }
  }
  if (s.juego.regiones.length) console.log(`  Al entrar por primera vez se elige la región: ${s.juego.regiones.map((r) => r.nombre).join(', ')}.`);
  console.log(`  Cuentas: ${cuentas.cantidad} (se guardan en ${path.relative(process.cwd(), archivoCuentas) || archivoCuentas})`);
  const admins = s.juego.admin.admins, rutaAdmin = path.relative(process.cwd(), archivoAdmin) || archivoAdmin;
  console.log(`  Admin (tecla K): ${admins.length ? admins.join(', ') : `nadie todavía (escribe el nombre de tu cuenta en ${rutaAdmin})`}`);
  console.log(`  Shiny: ${unoDe(probShiny(s.juego.admin.tasaShiny))} (con el Amuleto Iris, ${unoDe(probShiny(s.juego.admin.tasaShiny, true))})`);
  console.log(`  En esta PC:   http://localhost:${op.puerto}`);
  if (op.host === '0.0.0.0' || op.host === '::') for (const ip of direccionesLocales()) console.log(`  Tus amigos:   http://${ip}:${op.puerto}`);
  else console.log(`  Solo en ${op.host} (tus amigos no pueden entrar).`);
  const abierto = op.host === '0.0.0.0' || op.host === '::';
  console.log(op.clave ? '  Con contraseña.' : abierto ? '  Sin contraseña: cualquiera que llegue a tu IP puede entrar (usa --clave).' : '  Sin contraseña.');
  console.log('  Ctrl+C para apagar.');
  let apagando = false;
  const apagar = async () => {
    if (apagando) return;
    apagando = true;
    console.log('\nApagando...');
    await s.cerrar();
    process.exit(0);
  };
  process.on('SIGINT', apagar);
  process.on('SIGTERM', apagar);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
