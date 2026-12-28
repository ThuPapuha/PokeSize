// Entrenadores que te ven y te retan: los de los caminos (los sacbés), los de los gimnasios y los de las cuevas.
// Si pasas frente a uno (hasta `vista` casillas hacia donde mira, sin nada en medio) te ve, camina hacia ti y te
// reta; los que giran (mov 'mirar') también te ven si se voltean hacia ti, y los atentos (`alerta`) te ven por
// cualquier lado (aunque estén volteados): se giran hacia ti y te retan. Cuando le ganas queda vencido para tu
// cuenta. En la historia de Mayab (con cuenta) o en un proyecto propio (servidor/proyectos.mjs, con --proyecto):
// ahí te retan con cuenta o de invitado, los líderes dan medallas y lo que llevas se guarda en tu cuenta.
//
// Un NPC es entrenador si en el mapa trae `ruta` (su clave, la que se guarda al vencerlo). Los pone el generador
// (herramientas/mayab.mjs con historia/entrenadores.json; los de los diseños, lienzo.entrenador). Su equipo sale,
// en este orden, de: `equipo.sets` (escrito a mano), `equipo.especies` + `equipo.niveles` (una reserva de
// especies) o los Pokémon salvajes del mapa. Siempre es el mismo: se arma con una semilla de su clave.
// La guía completa está en ENTRENADORES.md.
import { Azar, puedePelear, curvaDe } from './combate/pokemon.mjs';
import { expParaNivel, NUM_NATURALEZAS } from '../publico/crecimiento.js';
import { DIRECCIONES, puedePisar } from '../publico/reglas.js';
import { movsPorNivel } from './historia.mjs';
import { TIPOS } from './combate/datos.mjs';
import { enPie } from './peleas.mjs';

const ESPERA_MS = 120000;
const QUIETO_MS = 20000; // después de verte no gira ni pasea (mientras llega, habla y empieza la pelea)
const MAX_VENCIDOS = 2000;
const MAX_MEDALLAS = 200;
const MAX_EVOLUCIONES = 3;
export const VISTA_MAX = 8;
export const CLAVE_ENTRENADOR = /^[a-z0-9-]{1,40}$/;
export const ESTILOS_ENTRENADOR = new Set(['entrenador', 'malo', 'gimnasio', 'rival', 'jefe']); // música y premio
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

// Lo que dice alguien, con su nombre delante (si el texto de la ROM ya lo trae, como los de las parejas, tal cual)
const dice = (nombre, t) => (/^[A-ZÁÉÍÓÚÜÑ. ]{2,16}: /.test(t) ? t : `${nombre}: ${t}`);

// Semilla fija para cada entrenador (su equipo no cambia)
function semilla(texto) {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

// La especie como estaría a ese nivel: evoluciona si ya le toca (solo las evoluciones por nivel)
export function evolucionar(datos, sp, nivel) {
  let actual = sp;
  for (let k = 0; k < MAX_EVOLUCIONES; k++) {
    const evo = (datos.especie(actual)?.ev || []).find(([m, nv, destino]) => m === 4 && nv <= nivel && datos.especie(destino)?.sel);
    if (!evo) break;
    actual = evo[2];
  }
  return actual;
}

// fuerza: 0 los de los caminos; 1 a 8 los líderes (por su gimnasio); 9 la liga y 10 su campeón. Les sube los IVs y
// los EVs (todos iguales: 10 por gimnasio, hasta 85) y respeta lo que su set trae pensado (objeto, naturaleza...)
function unSet(datos, sp, nivel, azar, movs, s = {}, fuerza = 0) {
  const e = datos.especie(sp);
  let movimientos = (Array.isArray(movs) ? movs : []).map((m) => (typeof m === 'string' ? datos.idMov(m) : m))
    .filter((m) => Number.isInteger(m) && m > 0 && datos.aprende[sp]?.has(m)).slice(0, 4);
  if (!movimientos.length) movimientos = movsPorNivel(datos, sp, nivel);
  const habilidad = esEntero(s.habilidad, 0, 2) && e.h?.[s.habilidad] > 0 ? s.habilidad : e.h?.[1] && azar.prob(50) ? 1 : 0;
  const naturaleza = esEntero(s.naturaleza, 0, NUM_NATURALEZAS - 1) ? s.naturaleza : azar.entero(NUM_NATURALEZAS);
  const objeto = typeof s.objeto === 'string' && datos.idObj(s.objeto) > 0 ? datos.idObj(s.objeto) : 0;
  const iv = fuerza ? Math.min(31, 14 + 2 * fuerza) : 12, ev = Math.min(85, 10 * fuerza);
  return {
    especie: sp, nivel, movimientos, habilidad, objeto, tera: TIPOS.indexOf(s.tera) >= 0 ? TIPOS.indexOf(s.tera) : e.t[0],
    naturaleza, ivs: Array(6).fill(iv), evs: Array(6).fill(ev), exp: expParaNivel(curvaDe(e), nivel),
  };
}

// Las medicinas que lleva un líder (fuerza 1 a 8) o la liga (9 y 10): [[objeto, cuántas]]
export function mochilaDe(datos, fuerza) {
  const [nombre, n] = fuerza >= 10 ? ['Full Restore', 2] : fuerza >= 9 ? ['Full Restore', 1] : fuerza >= 7 ? ['Hyper Potion', 2]
    : fuerza >= 5 ? ['Hyper Potion', 1] : fuerza >= 3 ? ['Super Potion', 1] : ['Potion', 1];
  const id = datos.idObj(nombre);
  return id > 0 ? [[id, n]] : [];
}

// El equipo de un entrenador: { nombre, sets, trucos, estilo, mochila? } o null si no hay de dónde armarlo.
// n: el NPC como viene en el mapa; mapa: su mapa (por si se usan sus Pokémon salvajes).
export function equipoDe(datos, n, mapa) {
  if (!datos || typeof n?.ruta !== 'string') return null;
  const azar = new Azar(semilla(n.ruta));
  const vale = (sp) => Number.isInteger(sp) && Boolean(datos.especie(sp)?.sel);
  const sets = [];
  // 1) escrito a mano: [{ especie, nivel, movs? }]
  const fijos = Array.isArray(n.equipo?.sets) ? n.equipo.sets.filter((s) => vale(s?.especie) && esEntero(s.nivel, 1, 100)).slice(0, 6) : [];
  const fuerza = esEntero(n.fuerza, 1, 10) ? n.fuerza : 0, trucos = {};
  for (const s of fijos) {
    if (['mega', 'z', 'dinamax', 'tera'].includes(s.truco)) trucos[sets.length] = s.truco;
    sets.push(unSet(datos, s.especie, s.nivel, azar, s.movs, s, fuerza));
  }
  if (!sets.length) {
    // 2) una reserva de especies con sus niveles; 3) los salvajes del mapa, al nivel más alto de la zona
    let especies = [], min = 0, max = 0;
    if (Array.isArray(n.equipo?.especies) && Array.isArray(n.equipo.niveles)) {
      especies = [...new Set(n.equipo.especies.filter(vale))];
      [min, max] = n.equipo.niveles;
    }
    const ranuras = mapa?.encuentros?.ranuras;
    if (!especies.length && Array.isArray(ranuras) && ranuras.length) {
      especies = [...new Set(ranuras.map((r) => r[2]))].filter(vale);
      const tope = Math.max(...ranuras.map((r) => r[1]));
      min = tope - 1; max = tope + 1;
    }
    min = Math.max(1, Math.min(100, min)); max = Math.max(min, Math.min(100, max));
    if (!especies.length || !esEntero(min, 1, 100) || !esEntero(max, 1, 100)) return null;
    const cuantos = esEntero(n.cuantos, 1, 6) ? n.cuantos : 2;
    let bolsa = [];
    for (let k = 0; k < cuantos; k++) {
      if (!bolsa.length) bolsa = [...especies]; // sin repetir mientras alcancen
      const [base] = bolsa.splice(azar.entero(bolsa.length), 1);
      const nivel = azar.rango(min, max);
      sets.push(unSet(datos, evolucionar(datos, base, nivel), nivel, azar, null));
    }
  }
  return {
    nombre: n.nombre ?? 'ENTRENADOR', sets, trucos, estilo: ESTILOS_ENTRENADOR.has(n.estilo) ? n.estilo : 'entrenador',
    ...(fuerza ? { mochila: mochilaDe(datos, fuerza) } : {}), ...(n.doble ? { doble: true } : {}),
  };
}

// Las casillas que ve un entrenador parado en (x, y) mirando hacia `dir`: hasta `vista`, o hasta lo primero que
// estorbe (una pared, un escalón, otro NPC). ocupada(x, y): si hay alguien ahí.
export function casillasQueVe(mapa, n, x, y, dir, ocupada = () => false) {
  const [dx, dy] = DIRECCIONES[dir] ?? [0, 0];
  const vista = esEntero(n.vista, 0, VISTA_MAX) ? n.vista : 3; // 0: solo si le hablas (los líderes)
  const r = [];
  if ((!dx && !dy) || !vista) return r;
  for (let k = 1; k <= vista; k++) {
    const cx = x + dx * k, cy = y + dy * k;
    if (!puedePisar(mapa, cx, cy, n.e ?? 0) || ocupada(cx, cy)) break;
    r.push([cx, cy]);
  }
  return r;
}

export class Entrenadores {
  constructor(juego, datos) {
    this.juego = juego;
    this.datos = datos;
  }

  // En un proyecto propio retan a todos (con cuenta o de invitado); en Mayab, solo con la historia
  activa(j) { return Boolean(this.datos && (this.juego.proyectoDe(j) || this.juego.historiaDe(j)?.activa(j))); }

  vencidos(j) {
    if (this.juego.proyectoDe(j)) return this.progreso(j).vencidos;
    if (!(j.historia.entrenadores instanceof Set)) j.historia.entrenadores = new Set();
    return j.historia.entrenadores;
  }

  // En un proyecto propio (el de la región donde estás): a quién le ganaste, tus medallas y si ya eres campeón (con
  // cuenta, en cuenta.proyectos[id del proyecto]). j.proyecto es el de la región donde estás.
  progreso(j) {
    const pr = this.juego.proyectoDe(j);
    j.progresos ??= {};
    if (!j.progresos[pr.id]) {
      const g = j.cuenta?.proyectos?.[pr.id];
      const medallas = Array.isArray(g?.medallas) ? g.medallas.filter((m) => typeof m === 'string' && m.length <= 40) : [];
      // Las claves de los líderes siguen siendo las mismas. Las insignias antiguas usaban la ciudad.
      const alias = pr.historia?.region?.equivalencias;
      const normalizadas = medallas.map((m) => Object.hasOwn(alias ?? {}, m) ? alias[m] : m);
      j.progresos[pr.id] = {
        vencidos: new Set(Entrenadores.limpiar(g?.vencidos)), medallas: new Set(normalizadas.slice(0, MAX_MEDALLAS)), liga: g?.liga === true,
      };
    }
    j.proyecto = j.progresos[pr.id];
    return j.proyecto;
  }

  guardarProyecto(j) {
    const pr = this.juego.proyectoDe(j);
    if (!j.cuenta || !pr) return;
    const p = this.progreso(j), antes = j.cuenta.proyectos?.[pr.id] ?? {};
    j.cuenta.proyectos = {
      ...(j.cuenta.proyectos || {}),
      [pr.id]: { ...antes, vencidos: [...p.vencidos], medallas: [...p.medallas], ...(p.liga ? { liga: true } : {}) },
    };
    this.juego.cuentas?.guardar();
  }

  // Los del Alto Mando y el campeón del proyecto de j (sus claves)
  clavesLiga(j) {
    return (this.juego.proyectoDe(j)?.resumen?.entrenadores ?? []).filter((e) => e.tipo === 'liga').map((e) => e.clave);
  }

  // Perdiste o te fuiste a media liga: si todavía no eres campeón, se empieza otra vez desde el primero
  reiniciarLiga(j) {
    const p = this.progreso(j);
    if (p.liga) return;
    for (const k of this.clavesLiga(j)) p.vencidos.delete(k);
    this.guardarProyecto(j);
  }

  // Lo que dice alguien (igual que Historia.dialogo, que en un proyecto propio no está)
  dialogo(j, textos, extra = {}) {
    const lista = (textos || []).filter((t) => typeof t === 'string').slice(0, 24).map((t) => t.slice(0, 600));
    if (lista.length) this.juego.enviar(j, { t: 'dialogo', textos: lista, ...extra });
  }

  // Lo guardado en la cuenta: solo claves que parecen de entrenador
  static limpiar(lista) {
    return Array.isArray(lista) ? [...new Set(lista.filter((k) => typeof k === 'string' && CLAVE_ENTRENADOR.test(k)))].slice(0, MAX_VENCIDOS) : [];
  }

  // ¿A j lo puede retar alguien ahora? (en la historia, con Pokémon en pie y sin otro reto a medias)
  libre(j) {
    const espera = j.historiaEspera;
    return this.activa(j) && !j.pelea && !(espera?.tipo === 'ruta' && espera.hasta > Date.now()) && puedePelear(j.equipo);
  }

  // ¿Este NPC es un entrenador que a j todavía le falta?
  pendiente(j, n) {
    return Boolean(n?.ruta) && !this.vencidos(j).has(n.ruta) && (!n.actor || this.juego.historiaDe(j)?.visible(j, n.actor) !== false);
  }

  // Si el entrenador s, mirando hacia donde está volteado, ve a j: cuántos pasos da para llegar a su lado. Si no, -1.
  pasosHasta(mapa, lista, s, j, dir = s.dir) {
    const ve = casillasQueVe(mapa, s.n, s.x, s.y, dir, (x, y) => lista.some((o) => o && o !== s && !o.quitado && o.x === x && o.y === y
      && (!o.n.actor || this.juego.historiaDe(j)?.visible(j, o.n.actor) !== false)));
    return ve.findIndex(([x, y]) => x === j.x && y === j.y);
  }

  // ¿s ve a j? [pasos, hacia dónde tiene que mirar] o [-1]. Los atentos (alerta) también ven por los otros tres lados.
  teVe(mapa, lista, s, j) {
    if (s.n.doble && enPie(j.equipo) < 2) return [-1]; // las parejas solo retan a quien trae dos
    for (const dir of s.n.alerta ? [s.dir, ...[1, 2, 3, 4].filter((d) => d !== s.dir)] : [s.dir]) {
      // En Algaria el NPC desplazado hereda s.n del original. Copiarlo con spread pierde esos datos.
      const pasos = this.pasosHasta(mapa, lista, s, j, dir);
      if (pasos >= 0) return [pasos, dir];
    }
    return [-1];
  }

  // Después de cada paso: ¿te vio alguien? (true si sí: ya no hay encuentros salvajes en este paso)
  alPisar(j) {
    if (!this.libre(j)) return false;
    const mapa = this.juego.mapaDe(j), lista = this.juego.npcs.de(mapa);
    for (const [i, s] of lista.entries()) {
      if (!s || !this.pendiente(j, s.n)) continue;
      const [pasos, dir] = this.teVe(mapa, lista, s, j);
      if (pasos >= 0) { this.teVio(j, i, s, pasos, dir); return true; }
    }
    return false;
  }

  // Un entrenador se giró (los que miran a los lados): si ahora ve a alguien parado ahí, lo reta
  alGirar(mapa, i, s) {
    if (!s?.n?.ruta) return;
    const lista = this.juego.npcs.de(mapa);
    for (const j of this.juego.jugadores.values()) {
      // quien está leyendo algo de la historia, comprando o en un intercambio no se interrumpe
      if (j.mapa !== mapa.id || j.vista?.mapa.propios?.has(i) || j.visto || j.trato || j.escena?.mapa === j.mapa || j.cine?.hasta > Date.now() || j.historiaEspera?.hasta > Date.now()) continue;
      if (!this.libre(j) || !this.pendiente(j, s.n)) continue;
      const [pasos, dir] = this.teVe(mapa, lista, s, j);
      if (pasos >= 0) this.teVio(j, i, s, pasos, dir);
    }
  }

  // Te vio: el navegador lo hace caminar `pasos` casillas hacia ti (con el ¡!) y luego sale lo que dice. Si te vio
  // por otro lado (los atentos), primero se voltea hacia ti (y los demás lo ven voltearse)
  teVio(j, i, s, pasos, dir = s.dir) {
    j.visto = { mapa: j.mapa, hasta: Date.now() + 1200 + pasos * 300 + (s.n.disfraz ? 700 : 0) }; // (el disfraz se cae antes)
    s.pausa = performance.now() + QUIETO_MS;
    if (dir !== s.dir) { s.dir = dir; this.juego.npcs.avisar(this.juego.mapaDe(j), i, s); }
    this.juego.enviar(j, { t: 'te_vio', i, pasos, dir: s.dir });
    this.retar(j, i, s);
  }

  // antes: lo que se lee primero (¡Mal! en los acertijos de CANELA)
  retar(j, i, s, antes = []) {
    this.dialogo(j, [...antes, dice(s.n.nombre ?? 'ENTRENADOR', (s.n.textos || ['¡A pelear!'])[0]), ...(s.n.textos || []).slice(1)], { seguir: true });
    j.historiaEspera = { tipo: 'ruta', i, clave: s.n.ruta, mapa: j.mapa, hasta: Date.now() + ESPERA_MS };
  }

  // Le hablas (ya se revisó que está enfrente). true si era un entrenador.
  hablar(j, i) {
    const s = this.juego.npcs.de(this.juego.mapaDe(j))[i], n = s?.n;
    if (n?.transporte) return n.actor && this.juego.historiaDe(j)?.visible(j, n.actor) === false ? true : this.transporte(j, n);
    if (!n?.ruta) return false;
    if (n.actor && this.juego.historiaDe(j)?.visible(j, n.actor) === false) return true;
    const nombre = n.nombre ?? 'ENTRENADOR';
    if (!this.activa(j)) { this.dialogo(j, [`${nombre}: ¡Cuando tengas tu propia aventura, ven a retarme!`]); return true; }
    if (j.pelea) return true;
    if (this.vencidos(j).has(n.ruta)) {
      if (this.juego.historiaDe(j)?.cine?.alHablar(j, n)) return true; // la escena de después (BLANCA, cuando deja de llorar)
      const premio = this.juego.hallazgos?.premio(j, n); // (le ganaste antes de que diera algo, o no te cabía)
      if (premio) { this.dialogo(j, premio); return true; }
      const ya = n.lider && n.medalla && this.progreso(j).medallas.has(n.medalla) ? [`Ya tienes la ${n.medalla}.`] : [];
      const textos = [...(n.despues?.length ? n.despues : n.vencido?.length ? n.vencido : ['¡Qué fuerte eres!']).map((t) => dice(nombre, t)), ...ya];
      // al del Alto Mando que ya ganaste: te deja pasar a la sala siguiente
      if (n.liga && n.luego) { this.dialogo(j, [...textos, `${nombre}: ¡Adelante!`], { seguir: true }); this.esperarViaje(j, n.luego); return true; }
      this.dialogo(j, textos);
      return true;
    }
    if (!j.equipo?.length) { this.dialogo(j, [`${nombre}: ¿No traes POKéMON? ¡Consigue uno y ven a retarme!`]); return true; }
    if (!puedePelear(j.equipo)) { this.dialogo(j, [`${nombre}: Tus POKéMON están muy cansados. ¡Cúralos y vuelve!`]); return true; }
    const faltan = (n.requiere ?? 0) - (this.juego.proyectoDe(j) ? this.progreso(j).medallas.size : 0);
    if ((n.lider || n.liga) && faltan > 0) {
      this.dialogo(j, [`${nombre}: Vuelve cuando tengas ${n.requiere} ${n.requiere === 1 ? 'medalla' : 'medallas'}. (Te ${faltan === 1 ? 'falta 1' : `faltan ${faltan}`}.)`]);
      return true;
    }
    if (n.liga && (n.antes ?? []).some((k) => !this.vencidos(j).has(k))) {
      this.dialogo(j, [`${nombre}: Primero tienes que ganarle a los de antes.`]);
      return true;
    }
    if (n.doble && enPie(j.equipo) < 2) { this.dialogo(j, [dice(nombre, n.faltan ?? '¡Somos dos! Vuelve cuando traigas dos POKéMON.')]); return true; }
    if (this.juego.historiaDe(j)?.cine?.alHablar(j, n)) return true; // la escena de antes (ANÍBAL y sus rocas), que acaba en la pelea
    this.retar(j, i, s);
    return true;
  }

  // Quien te lleva a otro lado (barquero, teleférico, el guardia de la liga): si tienes las medallas que pide, al
  // cerrar lo que dice te lleva (como el colectivo de la historia)
  transporte(j, n, elegido = false) {
    const nombre = n.nombre ?? 'GUÍA';
    if (j.pelea) return true;
    const textos = (n.textos?.length ? n.textos : ['¿Te llevo?']).map((t) => `${nombre}: ${t}`);
    if (!this.juego.proyectoDe(j)) { this.dialogo(j, textos); return true; }
    const h = this.juego.historiaDe(j), mapa = this.juego.mapaDe(j);
    // con varios destinos (o con su cinemática) primero pregunta, como en el juego; los que la historia cierra no salen
    if (!elegido && (n.destinos || h?.cine?.conViaje(j, n.clave))) {
      const abiertos = [n, ...(n.destinos ?? [])].filter((d) => !h?.viajeCerrado(j, mapa.id, d.transporte.mapa, d));
      if (abiertos.length) {
        this.dialogo(j, textos, { seguir: true, opciones: n.destinos ? [...abiertos.map((d) => d.opcion ?? '¡Vamos!'), 'SALIR'] : ['SÍ', 'NO'] });
        j.historiaEspera = { tipo: 'destino', lista: abiertos, mapa: j.mapa, hasta: Date.now() + ESPERA_MS };
        return true;
      }
    }
    // la historia puede cerrarlo hasta cierto paso (el barquero sin sus llaves) o cumplir un paso con él
    if (h?.antesDeViajar?.(j, mapa, n)) return true;
    const tiene = this.progreso(j).medallas.size, pide = n.requiere ?? 0;
    if (tiene < pide) {
      this.dialogo(j, [`${nombre}: ${n.falta ?? `Vuelve cuando tengas ${pide} ${pide === 1 ? 'medalla' : 'medallas'}.`}`, `(Tienes ${tiene} de ${pide}.)`]);
      return true;
    }
    // el barco a la Isla Coliseo: además de las medallas, hay que haber ganado la liga de tu región
    if (n.soloCampeones && !this.progreso(j).liga) {
      this.dialogo(j, [`${nombre}: ${n.falta ?? 'Solo llevo a los CAMPEONES de la LIGA.'}`, '(Te falta ganarle al CAMPEÓN de la LIGA.)']);
      return true;
    }
    if (elegido) { // ya dijo que sí: zarpa
      if (h?.cine?.viajar(j, n.clave, n.transporte)) return true;
      this.juego.teletransportar(j, n.transporte.mapa, n.transporte.x, n.transporte.y, n.transporte.dir);
      return true;
    }
    this.dialogo(j, textos, { seguir: true });
    this.esperarViaje(j, n.transporte);
    return true;
  }

  esperarViaje(j, destino) {
    j.historiaEspera = { tipo: 'viaje', destino, mapa: j.mapa, hasta: Date.now() + ESPERA_MS };
  }

  // Terminó de leer lo que dijo: a pelear (lo llama Historia.seguir)
  pelear(j, e) {
    j.historiaEspera = null;
    j.visto = null;
    const s = this.juego.npcs.de(this.juego.mapaDe(j))[e.i];
    if (!s?.n?.ruta || s.n.ruta !== e.clave || this.vencidos(j).has(e.clave) || !puedePelear(j.equipo)) return;
    // El equipo del campeón puede depender del inicial de esta cuenta. El NPC compartido no cambia.
    const inicial = j.historia?.rival && this.datos.especie(j.historia.rival)?.n;
    const variante = inicial && this.juego.historiaDe(j)?.guion.variantesLiga?.[e.clave]?.[inicial];
    const rival = Array.isArray(variante?.sets) ? { ...s.n, equipo: variante } : s.n;
    const r = this.equipo(rival, this.juego.mapaDe(j));
    if (!r) return this.dialogo(j, [`${s.n.nombre ?? 'ENTRENADOR'}: ...Mis POKéMON no están. ¡Otro día!`]);
    this.juego.peleas.empezarEntrenador(j, r, null, { ruta: e.clave, rutaI: e.i, npc: { s: s.n.s, foto: s.n.foto } });
  }

  // En un proyecto propio no hay historia: cerraste lo que dijo el entrenador, a pelear (lo llama el servidor)
  seguir(j, m = {}) {
    const e = j.historiaEspera;
    j.historiaEspera = null;
    if (e?.tipo === 'acertijo') return this.juego.acertijos.seguir(j, e, m);
    if (e?.tipo === 'destino') { // eligió a dónde ir (o que no)
      const d = Number.isInteger(m.opcion) ? e.lista[m.opcion] : null;
      if (d && e.hasta >= Date.now() && e.mapa === j.mapa && !j.pelea) this.transporte(j, d, true);
      return;
    }
    if (e?.tipo === 'viaje') { // te llevan a otro lado (un transporte, la sala siguiente de la liga, el vestíbulo)
      if (e.destino?.liga && e.mapa === j.mapa && !j.pelea && this.juego.historiaDe(j)?.cine?.deLiga(j)) return;
      if (e.hasta >= Date.now() && e.mapa === j.mapa && !j.pelea && e.destino) this.juego.teletransportar(j, e.destino.mapa, e.destino.x, e.destino.y, e.destino.dir);
      return;
    }
    if (e?.tipo === 'salvaje' && e.hasta >= Date.now() && e.mapa === j.mapa && !j.pelea) return this.juego.peleas.empezarSalvaje(j, e.tabla);
    if (!e || e.tipo !== 'ruta' || e.hasta < Date.now() || e.mapa !== j.mapa || j.pelea) { j.visto = null; return; }
    this.pelear(j, e);
  }

  equipo(n, mapa) { return equipoDe(this.datos, n, mapa); }

  // Al terminar la pelea (la llama Peleas): si ganaste, queda vencido
  alTerminar(j, pelea, lado) {
    if (!this.activa(j)) return;
    const s = this.juego.npcs.de(this.juego.mapaDe(j))[pelea.rutaI];
    const n = s?.n?.ruta === pelea.ruta ? s.n : null;
    const pr = this.juego.proyectoDe(j);
    if (pelea.b.ganador !== lado || pelea.b.resultado !== 'debilitados') {
      // perder contra el Alto Mando: de vuelta al vestíbulo y a empezar otra vez
      if (pr && n?.liga && n.salida && pelea.b.ganador !== null && pelea.b.ganador !== undefined && pelea.b.ganador !== lado) {
        this.reiniciarLiga(j);
        this.dialogo(j, [`${n.nombre ?? 'ALTO MANDO'}: ¡Vuelve cuando seas más fuerte!`, 'Regresas a la entrada de la LIGA. Tendrás que empezar desde el primero.'], { seguir: true });
        this.esperarViaje(j, n.salida);
      }
      return;
    }
    this.vencidos(j).add(pelea.ruta);
    this.juego.acertijos?.alVencer(j); // se abre una sala, hay más luz...
    const textos = n?.vencido?.length ? n.vencido.map((t) => dice(n.nombre ?? 'ENTRENADOR', t)) : [];
    if (pr) {
      const p = this.progreso(j), historia = this.juego.historiaDe(j);
      const luego = Boolean(n?.medallaTras && historia?.activa(j) && !historia.hecho(j, n.medallaTras)); // te la da más adelante
      const suya = luego ? [] : this.darMedalla(j, n), nueva = suya.length > 0;
      textos.push(...suya, ...(n && !n.lider ? this.juego.hallazgos?.premio(j, n) ?? [] : []));
      if (n?.campeon && !p.liga) {
        p.liga = true;
        textos.push(`¡${j.nombre} es CAMPEÓN de ${pr.nombreRegion ?? pr.nombre}! Pronto podrás viajar a otras regiones.`);
        this.juego.difundir({ t: 'aviso', texto: `¡${j.nombre} es el nuevo CAMPEÓN de ${pr.nombreRegion ?? pr.nombre}!` }, j);
        this.juego.log(`${j.nombre} es campeón de ${pr.nombreRegion ?? pr.nombre}`);
      }
      this.guardarProyecto(j);
      this.juego.mo?.enviar(j); // con más medallas quizá ya puedes usar otra MO
      if (n?.liga && n.luego) { // a la sala siguiente (o, del campeón, al vestíbulo)
        this.dialogo(j, textos.length ? textos : [`${n.nombre}: ¡Adelante!`], { seguir: true });
        this.esperarViaje(j, (n.campeon && this.juego.historiaDe(j)?.cine?.trasLiga(j)) || n.luego); // el SALÓN DE LA FAMA
        return;
      }
      this.dialogo(j, textos);
      if (nueva) this.trasMedalla(j);
      else if (historia?.activa(j)) { historia.enviarEstado(j); historia.revisarSolos(j); } // el paso que era ganarle
      return;
    }
    const h = this.juego.historiaDe(j);
    h?.guardar(j);
    this.dialogo(j, textos);
    h?.enviarEstado(j); // el navegador sabe a quién ya le ganaste
    if (h?.activa(j)) h.revisarSolos(j);
  }

  // La medalla del líder n (y lo que regala): lo que se dice, o [] si ya la tenías
  darMedalla(j, n) {
    const { medallas } = this.progreso(j);
    if (!n?.lider || !n.medalla || medallas.has(n.medalla)) return [];
    medallas.add(n.medalla);
    return [`¡${j.nombre} recibió la ${n.medalla}! (Llevas ${medallas.size} ${medallas.size === 1 ? 'medalla' : 'medallas'}.)`, ...(this.juego.hallazgos?.premio(j, n) ?? [])];
  }

  trasMedalla(j) {
    this.juego.revisarCierres?.(j);
    this.juego.historiaDe(j)?.alGanarMedalla(j); // en una región con historia: lo que esperaba esa medalla
    this.juego.mercado?.alGanarMedalla(j); // con la 3.ª se abre el comercio
  }

  // Ya pasó en tu historia `momento` (un paso o "e:<escena>"): el líder al que ya le ganaste y que esperaba eso
  // (`medallaTras`) te da su medalla
  alPasar(j, momento) {
    if (!this.juego.proyectoDe(j) || !this.activa(j)) return;
    for (const m of this.juego.mapas.values()) {
      for (const n of m.npcs ?? []) {
        if (n?.medallaTras !== momento || !this.vencidos(j).has(n.ruta)) continue;
        const textos = this.darMedalla(j, n);
        if (!textos.length) continue;
        this.guardarProyecto(j);
        this.juego.mo?.enviar(j);
        this.dialogo(j, textos);
        this.trasMedalla(j);
      }
    }
  }

  // Para el navegador: a cuáles ya les ganaste (no te ven)
  estado(j) { return this.activa(j) ? [...this.vencidos(j)] : []; }

  // En un proyecto propio: tus medallas (para /medallas en el chat)
  medallas(j) { return this.juego.proyectoDe(j) ? [...this.progreso(j).medallas] : []; }
}
