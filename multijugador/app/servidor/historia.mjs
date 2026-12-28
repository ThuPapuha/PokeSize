// La historia de Mayab del lado del servidor: el progreso de cada cuenta (capítulo, pasos hechos, medallas, lugares
// visitados), lo que dicen los personajes de la historia, los combates contra entrenadores con equipo fijo, los
// transportes (colectivos y lanchas), los pasos cooperativos y qué lugares se abren en cada capítulo.
// El mismo motor corre la historia de una región de la ROM (Hoenn, historia/hoenn.json): una instancia por región,
// con `region` (ver servidor/historias.mjs); el servidor le da a cada jugador la suya (Juego.historiaDe).
//
// Los textos y pasos están en historia/guion.json; los equipos de líderes, Alto Mando y combates clave en
// historia/mayab.json; dónde está cada personaje lo escribe el generador de mapas en datos/indice.json (mayab).
// El navegador solo manda "hablé con el NPC n" y "seguir" (con la opción elegida): todo lo demás se decide aquí.
import fs from 'node:fs';
import path from 'node:path';
import { hablarPapu, responderPapu } from './jefePapu.mjs';
import { Azar, validarEquipo, sanearMovimientos, curvaDe, conservarPP, sinSalud, puedePelear, MAX_EQUIPO } from './combate/pokemon.mjs';
import { T } from './combate/datos.mjs';
import { expParaNivel, NUM_NATURALEZAS } from '../publico/crecimiento.js';
import { rivalEsBruno, casillaDeEnfrente, celda, puedePisar } from '../publico/reglas.js';

export const ANCHO_TEXTO = 34; // letras por línea del cuadro de texto
export const MAX_CAJA = 120;
const ID = /^[a-z0-9-]{1,40}$/;
const ESPERA_MS = 5 * 60 * 1000; // lo que se espera a que cierres el texto para empezar un combate o elegir
const NIVEL_INICIAL = 5;
const BOLSILLO_CLAVE = 11; // objetos clave (MEGAARO, SUPERPULSERA Z, ...)
export const RADIO_VISTO = 5; // a cuántos pasos te ve el personaje del paso que toca (y viene hacia ti)
const QUIETO_MS = 20000; // mientras viene y habla no pasea
const SE_ASCENSOR = 89; // SE_ELEVATOR
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

// Parte un texto en líneas de `ancho` letras (por palabras) para el cuadro de texto
export function envolver(texto, ancho = ANCHO_TEXTO) {
  const lineas = [];
  let linea = '';
  for (const palabra of String(texto).split(/\s+/).filter(Boolean)) {
    if (!linea) linea = palabra;
    else if ([...linea].length + 1 + [...palabra].length <= ancho) linea += ` ${palabra}`;
    else { lineas.push(linea); linea = palabra; }
    while ([...linea].length > ancho) { lineas.push([...linea].slice(0, ancho).join('')); linea = [...linea].slice(ancho).join(''); }
  }
  if (linea) lineas.push(linea);
  return lineas.join('\n');
}

// Carga guion, mayab.json y lo que escribió el generador (indice.mayab). null si falta algo. Con dirDatos, también
// las listas de iniciales de Quetzal (datos/interfaz/iniciales.json, del extractor).
export function cargarHistoria(dirHistoria, indice, dirDatos = null) {
  if (!indice?.mayab) return null;
  const leer = (f) => JSON.parse(fs.readFileSync(path.join(dirHistoria, f), 'utf8'));
  let iniciales = [];
  if (dirDatos && indice.iniciales) {
    try { iniciales = JSON.parse(fs.readFileSync(path.join(dirDatos, 'interfaz', 'iniciales.json'), 'utf8')).grupos ?? []; } catch { /* sin la pantalla */ }
  }
  return { guion: leer('guion.json'), mayab: leer('mayab.json'), sitios: indice.mayab, iniciales };
}

const sinAcentos = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

// Los 4 últimos movimientos que una especie aprende por nivel hasta `nivel` (también lo usan los entrenadores)
export function movsPorNivel(datos, sp, nivel) {
  const e = datos.especie(sp);
  const l = [];
  const sabe = datos.aprende[sp];
  for (const [m, nv] of e?.nv || []) if (nv <= nivel && m > 0 && datos.mov(m) && sabe?.has(m) && !l.includes(m)) l.push(m);
  const r = l.slice(-4);
  if (!r.length) r.push(datos.idMov('Tackle'));
  return r;
}

// ¿El personaje de este paso viene solo a buscarte? (no los líderes, los legendarios, las escenas ni las paradas)
const vieneSolo = (p) => typeof p.actor === 'string' && !p.actor.startsWith('parada-') && !p.medalla && !p.encuentro && !p.jefe
  && !p.llegar && !p.gimnasio && !p.escena && !p.quieto;

// Camino más corto de s (un NPC) a una casilla junto a j, por donde se puede pisar y sin nadie en medio, de hasta
// RADIO_VISTO pasos: [[x, y], ...] (vacío si ya está junto a j) o null si está más lejos
export function rutaHacia(mapa, s, j, ocupada = () => false, radio = RADIO_VISTO) {
  if (Math.abs(s.x - j.x) + Math.abs(s.y - j.y) > radio + 1) return null;
  const elev = Number.isInteger(s.n?.e) ? s.n.e : 0;
  const clave = (x, y) => y * mapa.ancho + x;
  const junto = (x, y) => Math.abs(x - j.x) + Math.abs(y - j.y) === 1;
  if (junto(s.x, s.y)) return [];
  const previo = new Map([[clave(s.x, s.y), null]]);
  let capa = [[s.x, s.y]];
  for (let d = 1; d <= radio && capa.length; d++) {
    const siguiente = [];
    for (const [x, y] of capa) {
      for (const [dx, dy] of [[0, 1], [0, -1], [-1, 0], [1, 0]]) {
        const nx = x + dx, ny = y + dy, k = clave(nx, ny);
        if (nx < 0 || ny < 0 || nx >= mapa.ancho || ny >= mapa.alto || previo.has(k) || (nx === j.x && ny === j.y)) continue;
        if (!puedePisar(mapa, nx, ny, elev) || ocupada(nx, ny)) continue;
        previo.set(k, clave(x, y));
        if (junto(nx, ny)) {
          const ruta = [];
          for (let c = k; c !== clave(s.x, s.y); c = previo.get(c)) ruta.unshift([c % mapa.ancho, Math.floor(c / mapa.ancho)]);
          return ruta;
        }
        siguiente.push([nx, ny]);
      }
    }
    capa = siguiente;
  }
  return null;
}

import { EventosHoenn } from './hoenn.mjs';
import { EventosRegion } from './eventos.mjs';
import { Cinematicas } from './cinematicas.mjs';
import { Legendarios } from './legendarios.mjs';

export class Historia {
  // juego: el Juego del servidor; datos: DatosCombate (o null).
  // region: null en Mayab; en una región con proyecto (servidor/historias.mjs) { proyecto, nombre, primera, regalos,
  // cerrados }: el progreso se guarda en cuenta.proyectos[proyecto].historia, los líderes y sus medallas son los del
  // proyecto (servidor/entrenadores.mjs) y donde te quedaste lo guarda el servidor (guardarLugar).
  constructor(juego, { guion, mayab = {}, sitios, iniciales = [], region = null }, datos) {
    this.juego = juego;
    this.datos = datos;
    this.guion = guion;
    this.mayab = mayab;
    this.sitios = sitios;
    this.region = region;
    if (region?.id === 'hoenn' && region.campana === 'quetzal-a9') this.hoenn = new EventosHoenn(this);
    this.eventos = this.hoenn ?? (region?.campana ? new EventosRegion(this) : null); // lo que cuida cada región
    this.actores = guion.actores || {};
    // los pasos con `cine` y las escenas sueltas que se ven como en la ROM (sin datos/cinematicas.json, null)
    this.legendarios = new Legendarios(this); // los que esperan en los mapas
    this.cine = region?.cinematicas ? new Cinematicas(this, region.cinematicas, region.escenas) : null;
    this.capitulos = [...(guion.capitulos || [])].sort((a, b) => a.n - b.n);
    this.pasos = new Map();
    for (const c of this.capitulos) for (const p of c.pasos) this.pasos.set(p.id, { ...p, cap: c.n });
    // los mapas que la historia cierra: { cap?, paso?, cierra?, aviso? } (un número es el capítulo)
    this.cerrados = new Map();
    for (const [id, c] of Object.entries(region?.cerrados ?? {})) {
      const r = esEntero(c, 0, 99) ? { cap: c } : c && typeof c === 'object' ? {
        ...(esEntero(c.cap, 0, 99) ? { cap: c.cap } : {}), ...(this.pasos.has(c.paso) || /^a:\d+$/.test(c.paso) ? { paso: c.paso } : {}),
        ...(typeof c.cierra === 'string' ? { cierra: c.cierra } : {}), ...(typeof c.aviso === 'string' ? { aviso: c.aviso } : {}),
      } : null;
      if (r && (r.cap !== undefined || r.paso || r.cierra)) this.cerrados.set(id, r);
    }
    this.conLlave = new Set([...this.cerrados.keys()].filter((k) => k.includes('#')).map((k) => k.split('#')[0])); // mapas con una puerta cerrada
    // los transportes del proyecto que la historia cierra hasta cierto paso (ver servidor/historias.mjs)
    this.viajes = (Array.isArray(region?.viajes) ? region.viajes : []).filter((v) => this.pasos.has(v.abre) || v.abre.includes(':'));
    this.ultimo = this.capitulos.length ? this.capitulos[this.capitulos.length - 1].n + 1 : 0;
    this.rivales = this.armarRivales();
    this.porNombre = new Map();
    this.reglasClima = (Array.isArray(guion.climas) ? guion.climas : []).filter((r) => r && typeof r === 'object' && typeof r.clima === 'string');
    if (datos) datos.especies.forEach((e, sp) => { if (e?.sel && e.n && !this.porNombre.has(e.n)) this.porNombre.set(e.n, sp); });
    this.iniciales = this.armarIniciales(iniciales);
  }

  // Las páginas de la pantalla de iniciales, de tres en tres (planta, fuego y agua; o tres de un tipo): primero la
  // de Mayab (la del guion) y luego las de Quetzal, por región y por tipo. Por número de especie (hay formas, como
  // el Sneasel de Hisui).
  armarIniciales(grupos) {
    const r = [];
    const valida = (sp) => Number.isInteger(sp) && Boolean(this.datos?.especie(sp));
    const mayab = (this.mayab.iniciales || []).map((i) => this.especieDe(i.especie));
    if (mayab.length === 3 && mayab.every(valida)) r.push({ n: 'Mayab', region: true, especies: mayab });
    for (const g of Array.isArray(grupos) ? grupos.slice(0, 60) : []) {
      const especies = Array.isArray(g?.especies) ? g.especies : [];
      if (typeof g?.n !== 'string' || especies.length !== 3 || !especies.every(valida)) continue;
      const region = typeof g.region === 'boolean' ? g.region : !g.n.startsWith('Tipo '); // las de región: planta, fuego y agua
      r.push({ n: g.n.slice(0, 24), region, especies: [...especies] });
    }
    // en una región, su página va primero (la de Hoenn en Hoenn)
    const k = this.region?.primera ? r.findIndex((g) => g.n === this.region.primera) : -1;
    if (k > 0) r.unshift(...r.splice(k, 1));
    return r;
  }

  // ------------------------------------------------------------ equipos de los entrenadores

  // id -> { nombre, equipo: [{ especie, nivel, as?, objeto?, tera?, gigamax?, mega?, movs? }], intro? }
  armarRivales() {
    const r = new Map();
    const nombreDe = (id) => this.mayab.personajes?.find((p) => p.id === id)?.placeholder ?? id;
    for (const g of this.mayab.gimnasios || []) r.set(`gym-${g.n}`, { nombre: nombreDe(g.lider), equipo: g.equipo });
    (this.mayab.liga?.altoMando || []).forEach((a, k) => r.set(`am-${k + 1}`, { nombre: nombreDe(a.id), equipo: a.equipo }));
    const c = this.mayab.liga?.campeon;
    if (c) {
      r.set('campeon', { nombre: nombreDe(c.id), equipo: c.equipo });
      r.set('campeon-revancha', { nombre: nombreDe(c.id), equipo: c.equipo.map((s) => ({ ...s, nivel: Math.min(100, s.nivel + 6) })) });
    }
    for (const k of this.mayab.combatesClave || []) {
      const nombre = k.contra2 ? `${nombreDe(k.contra)} y ${nombreDe(k.contra2)}` : nombreDe(k.contra);
      const extra = k.id === 'mega-rayquaza' // lo controla la máquina de Xtabay: ella es la que "pelea"
        ? {
          nombre: 'El Resonador de Xtabay', intro: '¡Rayquaza, enloquecido por el Resonador, ruge con furia!',
          equipo: k.equipo.map((s) => ({ ...s, movs: ['Dragon Ascent', 'Extreme Speed', 'Dragon Claw', 'Earthquake'] })),
        }
        : {};
      r.set(k.id, { nombre, equipo: k.equipo, ...extra });
    }
    for (const [id, e] of Object.entries(this.guion.equipos || {})) r.set(id, e);
    return r;
  }

  especieDe(nombre) { return this.porNombre.get(nombre); }

  // El inicial del rival: si elegiste de una página de región, el de la Poké Ball siguiente (el que le gana al tuyo);
  // si elegiste de un trío de un tipo, un inicial de región cualquiera (no un counter), que no sea el tuyo.
  rivalPara(g, bola) {
    if (g.region) return g.especies[(bola + 1) % 3];
    const mio = g.especies[bola];
    const todos = [...new Set(this.iniciales.filter((p) => p.region).flatMap((p) => p.especies))].filter((sp) => sp !== mio);
    return todos.length ? todos[new Azar().entero(todos.length)] : g.especies[(bola + 1) % 3];
  }

  // La especie del inicial del rival, evolucionada según el nivel (método 4: por nivel)
  // (al elegir el tuyo se guarda cuál le toca al rival: ver rivalPara)
  inicialRival(j, nivel) {
    const h = j.historia;
    let sp = Number.isInteger(h?.rival) && this.datos?.especie(h.rival) ? h.rival
      : this.especieDe(this.mayab.inicialRival?.[h?.inicial] ?? this.mayab.iniciales?.[1]?.especie ?? 'Fuecoco');
    for (let i = 0; i < 3 && sp !== undefined; i++) {
      const evo = (this.datos.especie(sp)?.ev || []).find(([m, nv, destino]) => m === 4 && nv <= nivel && this.datos.especie(destino));
      if (!evo) break;
      sp = evo[2];
    }
    return sp;
  }

  // El tipo del inicial de tu rival, para lo que cambia en la ROM según cuál tomó: 0 fuego, 1 planta, 2 agua
  tipoRival(j) {
    const t = this.datos?.especie(j?.historia?.rival)?.t?.[0];
    return t === T.PLANTA ? 1 : t === T.AGUA ? 2 : 0;
  }

  // Los 4 últimos movimientos que aprende por nivel hasta `nivel`
  movsPorNivel(sp, nivel) { return movsPorNivel(this.datos, sp, nivel); }

  // El equipo de un entrenador como lo trae la ROM ({ especie (número), nivel, movs? }), listo para el motor
  setsDeRom(equipo) {
    return equipo.flatMap(({ especie, nivel, movs }) => {
      let e = this.datos.especie(especie), sp = especie;
      if (e && !e.sel) { sp = this.especieDe(e.n) ?? 0; e = this.datos.especie(sp); }
      if (!e?.sel) return [];
      const m = (movs ?? []).filter((k) => this.datos.aprende[sp]?.has(k));
      return [{
        especie: sp, nivel, movimientos: m.length ? m : this.movsPorNivel(sp, nivel), habilidad: 0, objeto: 0, tera: e.t[0], naturaleza: 0,
        ivs: Array(6).fill(15), evs: [0, 0, 0, 0, 0, 0], exp: expParaNivel(curvaDe(e), nivel),
      }];
    });
  }

  idObjeto(nombre) {
    if (!nombre) return 0;
    let id = this.datos.idObj(nombre);
    if (id < 0) id = this.datos.objetos.findIndex((o) => o?.n === nombre);
    return id > 0 && this.datos.equipablesSet.has(id) ? id : 0;
  }

  // Qué música lleva cada combate de la historia (los nombres de indice.audio.combate)
  static estilo(id) {
    if (/^gym-/.test(id)) return 'gimnasio';
    if (/^am-/.test(id)) return 'altoMando';
    if (/^campeon/.test(id)) return 'campeon';
    if (/^rival-/.test(id)) return 'rival';
    if (id === 'mega-rayquaza') return 'legendario';
    if (/^(admin|jefe)/.test(id)) return 'jefe';
    if (/^(recluta|nodo|estibador|capataz|furtivo|topografo)/.test(id)) return 'malo';
    return 'entrenador';
  }

  // Sets listos para el motor y qué mecánica usa el as ({ indice: 'mega'|'z'|'dinamax'|'tera' })
  equipoRival(id, j) {
    const def = this.rivales.get(id);
    if (!def || !this.datos) return null;
    const gimnasio = /^gym-(\d)$/.exec(id);
    const truco = gimnasio ? this.mayab.gimnasios.find((g) => String(g.n) === gimnasio[1])?.truco : null;
    const sets = [], trucos = {};
    const ivs = id.startsWith('am-') || id.startsWith('campeon') || id === 'jefe-final' ? 31 : gimnasio ? 24 : 15;
    const nombre = def.nombre === '{RIVAL}' ? (rivalEsBruno(j.personaje) ? 'BRUNO' : 'AURA') : def.nombre;
    const inicial = def.variantes && this.datos.especie(j.historia?.rival)?.n;
    const variante = def.variantes?.[nombre]?.[inicial];
    for (const s of variante?.equipo ?? def.equipo) {
      const sp = s.especie === 'INICIAL_RIVAL' ? this.inicialRival(j, s.nivel) : this.especieDe(s.especie);
      const e = sp !== undefined ? this.datos.especie(sp) : null;
      if (!e) continue;
      let movimientos = Array.isArray(s.movs) ? s.movs.map((n) => this.datos.idMov(n)).filter((m) => m > 0 && this.datos.aprende[sp]?.has(m)) : [];
      if (!movimientos.length) movimientos = this.movsPorNivel(sp, s.nivel);
      const tera = s.tera ? T[sinAcentos(s.tera)] ?? e.t[0] : e.t[0];
      sets.push({
        especie: sp, nivel: s.nivel, movimientos, habilidad: 0, objeto: this.idObjeto(s.objeto), tera, naturaleza: 0,
        ivs: Array(6).fill(ivs), evs: [0, 0, 0, 0, 0, 0], exp: expParaNivel(curvaDe(e), s.nivel),
      });
      const k = sets.length - 1;
      if (s.mega) trucos[k] = 'mega';
      else if (s.gigamax) trucos[k] = 'dinamax';
      else if (s.tera) trucos[k] = 'tera';
      else if (s.as && truco) trucos[k] = truco;
      else if (s.as && s.objeto && this.datos.especie(sp)?.fc?.some((f) => f[0] === 11 && f[2] === sets[k].objeto)) trucos[k] = 'mega';
      else if (s.as && this.datos.esCristalZ(sets[k].objeto)) trucos[k] = 'z';
    }
    const estilo = typeof def.estilo === 'string' && /^[a-zA-Z]{1,20}$/.test(def.estilo) ? def.estilo : Historia.estilo(id);
    return sets.length ? { nombre, foto: def.fotos?.[nombre] ?? def.foto, sets, trucos, intro: def.intro, estilo } : null;
  }

  // ------------------------------------------------------------ estado de cada cuenta

  activa(j) { return Boolean(j?.cuenta && j.historia); }

  nuevo() { return { cap: 0, hechos: [], medallas: [], visitados: [], inicial: null, rival: null, entrenadores: [], escenas: [] }; }

  limpiar(h) {
    const n = this.nuevo();
    if (!h || typeof h !== 'object') return n;
    if (esEntero(h.cap, 0, this.ultimo)) n.cap = h.cap;
    if (Array.isArray(h.hechos)) n.hechos = [...new Set(h.hechos.filter((p) => typeof p === 'string' && this.pasos.has(p)))];
    if (Array.isArray(h.medallas)) n.medallas = [...new Set(h.medallas.filter((m) => esEntero(m, 1, 8)))].sort();
    if (Array.isArray(h.visitados)) n.visitados = [...new Set(h.visitados.filter((l) => typeof l === 'string' && ID.test(l)))];
    if (typeof h.inicial === 'string' && (this.porNombre.has(h.inicial) || (this.mayab.iniciales || []).some((i) => i.especie === h.inicial))) n.inicial = h.inicial;
    if (esEntero(h.rival, 1, 4095) && this.datos?.especie(h.rival)) n.rival = h.rival;
    // los entrenadores de los caminos que ya venciste (ver entrenadores.mjs)
    if (Array.isArray(h.entrenadores)) n.entrenadores = [...new Set(h.entrenadores.filter((k) => typeof k === 'string' && /^[a-z0-9-]{1,40}$/.test(k)))].slice(0, 2000);
    // las escenas sueltas que ya viste (ver cinematicas.mjs)
    if (Array.isArray(h.escenas)) n.escenas = [...new Set(h.escenas.filter((k) => typeof k === 'string' && ID.test(k)))].slice(0, 500);
    return n;
  }

  // Lo que la cuenta tiene guardado de esta historia (en una región, dentro de su proyecto)
  guardado(j) { return this.region ? j.cuenta?.proyectos?.[this.region.proyecto]?.historia : j.cuenta?.historia; }

  // Al entrar con cuenta: su progreso, su equipo y su caja (los de la historia viven en el servidor)
  cargar(j) {
    if (!j.cuenta) return;
    const anterior = this.guardado(j);
    const h = this.limpiar(anterior);
    if (this.region?.campana && !anterior?.campana) {
      // Reconstruir el prefijo completo mantiene coherentes las puertas, viajes y actores con «desde».
      // Un capítulo de la campaña anterior no significa lo mismo que uno de la nueva.
      const medallas = this.juego.entrenadores?.medallas(j).length ?? 0;
      const viejos = new Set(Array.isArray(anterior?.hechos) ? anterior.hechos : []);
      const meta = this.esCampeon(j) ? 'liga' : medallas ? 'medalla-' + Math.min(medallas, 8)
        : viejos.has('p0-volver') || anterior?.cap > 0 ? 'pokedex'
        : viejos.has('p0-rival') ? (this.region.id === 'hoenn' ? 'rival-103' : 'primer-duelo') : h.inicial || viejos.has('p0-inicial') ? 'bolsa'
        : viejos.has('p0-despertar') ? 'mudanza' : null;
      h.cap = 0;
      h.hechos = [];
      if (meta && this.pasos.has(meta)) {
        for (const id of this.pasos.keys()) {
          h.hechos.push(id);
          if (id === meta) break;
        }
        h.cap = [...this.pasos.values()].find((p) => !h.hechos.includes(p.id))?.cap ?? this.ultimo;
      }
    }
    // El primer guion Alpha 9 ya incluía la televisión en el diálogo de mudanza.
    if (this.region?.campana === 'quetzal-a9' && h.hechos.includes('mudanza') && !h.hechos.includes('television')
      && ((anterior?.versionEscenas ?? 0) < 2 || h.cap > 0 || h.hechos.includes('vecino'))) h.hechos.push('television');
    if (this.hoenn) {
      if (h.hechos.includes('television') && !h.hechos.includes('reloj')) h.hechos.push('reloj');
      if (h.cap > 0 && !h.hechos.includes('deportivas')) h.hechos.push('deportivas');
    }
    if (this.region?.campana) {
      // Un paso que se agregó después no hace retroceder a quien ya pasó de ahí. Las medallas no cuentan: se pueden
      // haber ganado antes de que tocaran.
      const c = this.capitulo(h.cap), hasta = c ? c.pasos.findLastIndex((p) => h.hechos.includes(p.id) && !p.gimnasio) : -1;
      for (const p of c?.pasos.slice(0, Math.max(0, hasta)) ?? []) if (!p.gimnasio && !h.hechos.includes(p.id)) h.hechos.push(p.id);
    }
    j.historia = { ...h, hechos: new Set(h.hechos), visitados: new Set(h.visitados), entrenadores: new Set(h.entrenadores), escenas: new Set(h.escenas) };
    j.historiaEspera = null;
    if (this.region) this.contarMedallas(j);
    if (!this.datos) return;
    const eq = Array.isArray(j.cuenta.equipo) && j.cuenta.equipo.length ? validarEquipo(this.datos, j.cuenta.equipo) : null;
    j.equipo = eq?.equipo ?? [];
    j.caja = (Array.isArray(j.cuenta.caja) ? j.cuenta.caja : []).slice(0, MAX_CAJA)
      .map((s) => validarEquipo(this.datos, [s]).equipo?.[0]).filter(Boolean);
    this.revisarMovimientosGuardados(j);
  }

  // Una sola vez por cuenta: el editor de antes dejaba poner cualquier movimiento. Los que su Pokémon no pudo
  // haber aprendido (ni por nivel ni con una MT de su mochila) se cambian por los últimos de su nivel.
  revisarMovimientosGuardados(j) {
    const c = j.cuenta;
    if (c.movs === 1 || !this.datos.reglas?.conMT) return; // sin saber qué enseña cada MT no se toca nada
    const mts = new Set(Object.keys(c.mochila && typeof c.mochila === 'object' ? c.mochila : {}).map(Number));
    const antes = JSON.stringify([j.equipo, j.caja]);
    j.equipo = j.equipo.map((s) => sanearMovimientos(this.datos, s, mts));
    j.caja = j.caja.map((s) => sanearMovimientos(this.datos, s, mts));
    c.movs = 1;
    if (JSON.stringify([j.equipo, j.caja]) !== antes) { c.equipo = j.equipo; c.caja = j.caja; }
    this.juego.cuentas?.guardar();
  }

  guardar(j) {
    if (!this.activa(j)) return;
    const h = j.historia;
    const g = {
      cap: h.cap, hechos: [...h.hechos], medallas: [...h.medallas], visitados: [...h.visitados], inicial: h.inicial, rival: h.rival ?? null,
      entrenadores: [...(h.entrenadores ?? [])], ...(h.escenas?.size ? { escenas: [...h.escenas] } : {}),
    };
    if (this.region) {
      const id = this.region.proyecto;
      const previo = j.cuenta.proyectos?.[id] ?? {};
      const proyecto = { ...previo, historia: g };
      if (this.region.campana) {
        g.campana = this.region.campana;
        if (g.campana === 'quetzal-a9') g.versionEscenas = this.hoenn ? 3 : 2;
        if (previo.historia && !previo.historia.campana && !previo.historiaAnterior) {
          proyecto.historiaAnterior = previo.historia;
        }
      }
      j.cuenta.proyectos = { ...(j.cuenta.proyectos || {}), [id]: proyecto };
    } else j.cuenta.historia = g;
    this.juego.cuentas?.guardar();
  }

  // ------------------------------------------------------------ medallas de una región (las da el proyecto)

  // En una región los líderes son los del proyecto: las medallas de la historia son 1..n (n = cuántas tienes)
  contarMedallas(j) {
    const n = Math.min(8, this.juego.entrenadores?.medallas(j).length ?? 0);
    j.historia.medallas = Array.from({ length: n }, (_, k) => k + 1);
  }

  // Los objetos que regala cada medalla de la región (las MO para llegar al siguiente gimnasio): ids
  regalosDe(n) {
    const lista = this.region?.regalos?.[n];
    return (Array.isArray(lista) ? lista : []).map((en) => this.datos?.idObj(en) ?? -1).filter((id) => id > 0);
  }

  // Todos los de las medallas que ya tienes y los objetos clave de los pasos que ya hiciste (al entrar se revisa que
  // estén en la mochila: así les llegan a las cuentas que pasaron por ahí antes de que se regalaran, como el MEGAARO)
  regalos(j) {
    if (!this.activa(j)) return [];
    const clave = [...this.pasos.values()].filter((p) => j.historia.hechos.has(p.id))
      .flatMap((p) => this.objetosDe(p).map(([en]) => [this.datos?.idObj(en) ?? -1, en]))
      .filter(([id, en]) => id > 0 && (this.datos?.bolsillo(id) === BOLSILLO_CLAVE || /^HM\d/.test(en))).map(([id]) => id); // (y las MO)
    return [...j.historia.medallas.flatMap((n) => this.regalosDe(n)), ...clave];
  }

  // Ganaste una medalla del proyecto (lo llama Entrenadores): su MT, sus regalos y los pasos que esperaban esa medalla
  alGanarMedalla(j) {
    if (!this.region || !this.activa(j)) return;
    const antes = j.historia.medallas.length;
    this.contarMedallas(j);
    for (let n = antes + 1; n <= j.historia.medallas.length; n++) {
      this.juego.mochila?.alGanarMedalla(j, n); // la MT que regala el líder
      for (const id of this.regalosDe(n)) this.juego.mochila?.regalar(j, id, 1);
    }
    this.guardar(j);
    this.enviarEstado(j);
    this.revisarSolos(j);
  }

  // Los pasos que se cumplen solos: "gana la medalla n" (aunque la hayas ganado antes de que te tocara) y "gana la
  // liga" ({ campeon: true }: el campeón del proyecto de la región; se revisa al llegar al siguiente mapa); y { cuando:
  // "e:<escena>" | "t:<entrenador>" }: al ver esa escena suelta o ganarle a ese entrenador
  revisarSolos(j) {
    if (!this.region || !this.activa(j)) return;
    const n = j.historia.medallas.length;
    const paso = this.actuales(j).find((p) => (esEntero(p.gimnasio, 1, 8) && p.gimnasio <= n) || (p.campeon === true && this.esCampeon(j)) || (typeof p.cuando === 'string' && this.hecho(j, p.cuando)));
    if (!paso) return;
    this.dialogo(j, paso.gana);
    this.completar(j, paso);
    if (paso.lleva) this.llevar(j, paso.lleva);
  }

  // ¿Ya ganó la liga del proyecto de esta región?
  esCampeon(j) {
    if (!this.region || this.juego.proyectoDe?.(j)?.id !== this.region.proyecto) return false;
    return this.juego.entrenadores?.progreso(j)?.liga === true;
  }

  guardarEquipo(j) {
    if (!this.activa(j)) return;
    j.cuenta.equipo = j.equipo;
    j.cuenta.caja = j.caja ?? [];
    this.juego.cuentas?.guardar();
  }

  // Dónde aparece: donde se quedó (si sigue siendo válido); la primera vez, en su casa. Lo guardado trae el lugar:
  // si los mapas se vuelven a armar y el id ya es de otro lugar, no vale (aparece en el inicio).
  // En una región, donde te quedaste lo pone el servidor (guardarLugar): aquí solo la primera vez, en tu casa.
  aparicion(j) {
    if (!this.activa(j)) return null;
    const reanudar = this.eventos?.reanudar(j);
    if (reanudar) return reanudar;
    const guardada = this.region ? null : j.cuenta.pos;
    const nueva = j.historia.cap === 0 && !j.historia.hechos.size && !(this.region && j.cuenta.proyectos?.[this.region.proyecto]?.lugar);
    const p = guardada ?? (nueva ? this.sitios.puntos?.casa : null);
    const m = p && typeof p.mapa === 'string' ? this.juego.mapas.get(p.mapa) : null;
    if (m && (!guardada || p.lugar === m.lugar) && esEntero(p.x, 0, m.ancho - 1) && esEntero(p.y, 0, m.alto - 1) && this.puedeEntrar(j, m)
      && puedePisar(m, p.x, p.y, 0) && !this.juego.npcs.en(m, p.x, p.y, j)) {
      const escena = this.actuales(j).find(q => q.escena)?.escena;
      if (!guardada && escena) j.escena = { id: escena, mapa: m.id };
      return { mapa: m, x: p.x, y: p.y, dir: esEntero(p.dir, 1, 4) ? p.dir : 1 };
    }
    return null;
  }

  // Lo que el navegador necesita para la escena del despertar: el sprite de quien sube (el del actor del paso)
  escenaDe(j) {
    if (!j.escena || j.escena.mapa !== j.mapa) return null;
    const paso = this.actuales(j).find((q) => q.escena === j.escena.id);
    const a = paso && this.sitios.actores?.[paso.actor];
    const n = a ? this.juego.mapas.get(a.mapa)?.npcs?.find((x) => x?.actor === paso.actor) : null;
    return n && Number.isInteger(n.s) ? { id: j.escena.id, s: n.s, ...(this.cine?.dePaso(paso) ? { cine: true } : {}) } : null;
  }

  // Terminó la escena del despertar: habla [FAMILIA] (como si le hablaras en la casa)
  escena(j) {
    const e = j.escena;
    j.escena = null;
    if (!e || e.mapa !== j.mapa || j.pelea || !this.activa(j)) return;
    const paso = this.actuales(j).find((q) => q.escena === e.id);
    if (paso) this.empezarPaso(j, paso);
  }

  alSalir(j) {
    if (!this.activa(j)) return;
    if (!this.region) j.cuenta.pos = { mapa: j.mapa, x: j.x, y: j.y, dir: j.dir, lugar: this.juego.mapas.get(j.mapa)?.lugar ?? null };
    this.guardar(j);
  }

  // ------------------------------------------------------------ pasos

  capitulo(n) { return this.capitulos.find((c) => c.n === n) ?? null; }

  // Los pasos que tocan ahora: el primero que falta del capítulo (o todos los de su grupo, en cualquier orden)
  actuales(j) {
    if (!this.activa(j)) return [];
    const c = this.capitulo(j.historia.cap);
    if (!c) return [];
    const faltan = c.pasos.filter((p) => !j.historia.hechos.has(p.id));
    if (!faltan.length) return [];
    const g = faltan[0].grupo;
    return (g ? faltan.filter((p) => p.grupo === g) : [faltan[0]]).map((p) => this.pasos.get(p.id));
  }

  // ¿Ya pasó por el paso `id`? Hecho, o de un capítulo que ya terminó (así cuentan las cuentas que pasaron por ahí
  // antes de que el paso existiera)
  // ("e:a|e:b": cualquiera de los dos)
  hecho(j, id) {
    if (id.includes('|')) return id.split('|').some((k) => this.hecho(j, k));
    if (id.includes('&')) return id.split('&').every((k) => this.hecho(j, k));
    if (id.startsWith('e:')) { // una escena suelta que ya viste (sin cinemáticas, en cuanto te tocaría)
      if (!this.activa(j)) return false;
      const e = this.cine ? null : (this.region?.escenas ?? []).find((x) => x?.id === id.slice(2));
      return this.cine ? j.historia.escenas?.has(id.slice(2)) === true || this.cine.caduca(j, id.slice(2)) : Boolean(e && (!e.desde || this.hecho(j, e.desde)));
    }
    if (id.startsWith('a:')) return this.juego.acertijos?.fijo(j).has(Number(id.slice(2))) === true; // lo que dejó hecho en un acertijo (servidor/acertijos.mjs)
    if (id.startsWith('o:')) return j.mochila instanceof Map && j.mochila.has(Number(id.slice(2))); // llevas ese objeto (su número)
    if (id.startsWith('t:')) return this.juego.entrenadores?.vencidos(j).has(id.slice(2)) === true; // le ganaste a ese entrenador
    const p = this.pasos.get(id);
    return Boolean(p && this.activa(j)) && (j.historia.hechos.has(id) || p.cap < j.historia.cap);
  }

  completar(j, paso) {
    const h = j.historia;
    if (h.hechos.has(paso.id)) return;
    h.hechos.add(paso.id);
    if (esEntero(paso.medalla, 1, 8) && !h.medallas.includes(paso.medalla)) {
      h.medallas = [...h.medallas, paso.medalla].sort();
      this.juego.mochila?.alGanarMedalla(j, paso.medalla); // el líder regala su MT
      this.juego.mercado?.alGanarMedalla(j); // con la 3.ª se abre el comercio
    }
    for (const [en, n] of this.objetosDe(paso)) this.juego.mochila?.regalar(j, this.datos?.idObj(en) ?? -1, n);
    let nuevo = false;
    for (let c = this.capitulo(h.cap); c && c.pasos.every((p) => h.hechos.has(p.id)); c = this.capitulo(h.cap)) { h.cap++; nuevo = true; }
    if (!this.capitulo(h.cap) && h.cap < this.ultimo) h.cap = this.ultimo;
    this.guardar(j);
    this.juego.log(`historia: ${j.nombre} completó ${paso.id}${nuevo ? ` (capítulo ${h.cap})` : ''}`);
    this.enviarEstado(j, nuevo);
    this.revisarSolos(j);
    this.juego.entrenadores?.alPasar(j, paso.id); // la medalla que esperaba esto
  }

  // Lo que te dan al hacer un paso: da: ["Poké Ball", ["Potion", 3]] -> [[nombre, cantidad]]
  objetosDe(paso) {
    return (Array.isArray(paso.da) ? paso.da : []).slice(0, 10)
      .map((o) => (typeof o === 'string' ? [o, 1] : Array.isArray(o) && typeof o[0] === 'string' && esEntero(o[1], 1, 99) ? [o[0], o[1]] : null))
      .filter(Boolean);
  }

  // Lo que se le manda al navegador
  estado(j) {
    if (!this.activa(j)) return { activa: false, ocultos: this.ocultos(j) };
    const h = j.historia, c = this.capitulo(h.cap);
    const pasos = this.actuales(j);
    const objetivo = pasos.length
      ? pasos[0].objetivo.replace('{HECHOS}', String(c.pasos.filter((p) => p.grupo === pasos[0].grupo && h.hechos.has(p.id)).length))
      : this.guion.fin?.objetivo ?? '';
    // lo que hay además de los capítulos (`aparte`: [{ titulo, desde, hasta, objetivo }]): por dónde vas en las ISLAS SETE
    const aparte = (this.guion.aparte ?? []).find((a) => this.hecho(j, a.desde) && !this.hecho(j, a.hasta));
    return {
      activa: true, cap: h.cap, titulo: c?.titulo ?? this.guion.fin?.titulo ?? '', objetivo, medallas: h.medallas,
      total: this.ultimo, ocultos: this.ocultos(j), ...(aparte ? { aparte: `${aparte.titulo}: ${aparte.objetivo}` } : {}),
      // con quién hay que hablar (o pelear) ahora: el navegador le pone una marca encima y una flecha si no se ve
      actores: [...new Set(pasos.flatMap((p) => [p.actor, ...(p.actores ?? [])]).filter((a) => typeof a === 'string' && !a.startsWith('parada-') && this.visible(j, a)))],
      claves: this.ayudantes(j, pasos),
      // o a dónde: donde empieza la escena del paso, si ahí no te espera nadie
      ...(this.cine ? { lugares: pasos.map((p) => this.cine.lugar(j, p)).filter(Boolean) } : {}),
      climas: this.climas(j),
    };
  }

  // El clima que la historia le pone ahora a los mapas (las reglas `climas` del guion; la primera que toca gana):
  // { id de mapa: nombre } (ver publico/clima.js). Solo afuera: dentro de las casas no llueve.
  climas(j) {
    if (!this.reglasClima.length || !this.activa(j)) return {};
    const h = j.historia, r = {};
    for (const regla of this.reglasClima) {
      if (Array.isArray(regla.caps) && !(h.cap >= regla.caps[0] && h.cap <= regla.caps[1])) continue;
      if (typeof regla.desde === 'string' && !h.hechos.has(regla.desde)) continue;
      if (typeof regla.hasta === 'string' && h.hechos.has(regla.hasta)) continue;
      for (const id of this.mapasDeRegla(regla)) if (!(id in r)) r[id] = regla.clima;
    }
    return r;
  }

  mapasDeRegla(regla) {
    if (!regla.ids) {
      const lugares = new Set(Array.isArray(regla.lugares) ? regla.lugares : []);
      const ids = new Set((Array.isArray(regla.mapas) ? regla.mapas : []).filter((id) => this.juego.mapas.has(id)));
      if (lugares.size) {
        for (const m of this.juego.mapas.values()) {
          if (lugares.has(m.lugar) && !m.interior && (!this.region?.id || m.region === this.region.id)) ids.add(m.id);
        }
      }
      Object.defineProperty(regla, 'ids', { value: [...ids], enumerable: false });
    }
    return regla.ids;
  }

  // En una región, los NPCs de su proyecto que hacen falta para el paso que toca (sus claves, para la misma marca):
  // «gana la medalla n» -> los líderes a los que ya puedes retar y cuya medalla te falta; «llega a X» -> quien te
  // lleva ahí (un barquero cuyo destino es de X o un mapa pegado a X) si ya te deja subir
  ayudantes(j, pasos) {
    if (!this.region) return [];
    const gimnasio = pasos.some((p) => esEntero(p.gimnasio, 1, 8));
    const llegar = new Set(pasos.map((p) => p.llegar).filter((l) => typeof l === 'string'));
    const viajes = pasos.map((p) => p.viaje).filter((v) => typeof v?.mapa === 'string' && typeof v.a === 'string');
    const guias = pasos.map(p => p.guia).filter(Boolean);
    const rivales = pasos.filter((p) => p.cuando?.startsWith('t:')).map((p) => p.cuando.slice(2)); // a quién hay que ganarle
    if (!gimnasio && !llegar.size && !viajes.length && !guias.length && !rivales.length) return [];
    const region = this.juego.mapaDe(j)?.region;
    const tengo = new Set(this.juego.entrenadores?.medallas(j) ?? []);
    const deAhi = (id) => {
      const m = this.juego.mapas.get(id);
      return Boolean(m && (llegar.has(m.lugar) || (m.conexiones ?? []).some((c) => llegar.has(this.juego.mapas.get(c?.a)?.lugar))));
    };
    const r = new Set(rivales);
    for (const m of this.juego.mapas.values()) {
      if (!region || m.region !== region) continue;
      for (const n of m.npcs ?? []) {
        if (!n?.proyecto) continue;
        if (gimnasio && n.lider && n.medalla && !tengo.has(n.medalla) && (n.requiere ?? 0) <= tengo.size && n.ruta) r.add(n.ruta);
        if (!n.transporte || !n.clave) continue;
        if (guias.includes(n.clave) && !this.viajeCerrado(j, m.id, n.transporte.mapa, n)) r.add(n.clave);
        // El viaje que completa un paso al hablar con el barquero.
        if (viajes.some((v) => v.mapa === m.id && [n, ...(n.destinos ?? [])].some((d) => d.transporte.mapa === v.a))) r.add(n.clave);
        if (llegar.size && (n.requiere ?? 0) <= tengo.size && deAhi(n.transporte.mapa) && !this.viajeCerrado(j, m.id, n.transporte.mapa, n)
          && this.puedeEntrar(j, this.juego.mapas?.get(n.transporte.mapa))) r.add(n.clave);
      }
    }
    return [...r].sort();
  }

  // ¿La historia cierra el transporte del proyecto que está en el mapa `mapa` y lleva a `destino`? Su cierre o null. n: el
  // transporte, por si trae el suyo (`abre`: los barcos de las ISLAS SETE)
  viajeCerrado(j, mapa, destino, n = null) {
    if (!this.activa(j)) return null;
    return this.viajes.find((v) => v.mapa === mapa && v.a === destino && !this.hecho(j, v.abre))
      ?? (n?.abre && !this.hecho(j, n.abre) ? { mapa, a: destino, abre: n.abre, textos: n.cierre ? [{ texto: n.cierre.map((t) => `${n.nombre}: ${t}`) }] : [] } : null);
  }

  // Le hablas a un transporte del proyecto n (lo llama Entrenadores.transporte antes de las medallas). Si el paso que
  // toca se cumple con él ({ viaje: { mapa, a } }), dice lo suyo y se cumple. Si la historia todavía lo cierra, dice
  // por qué y no te lleva: true. false: que siga como siempre (te ofrece el viaje).
  antesDeViajar(j, mapa, n) {
    if (!this.activa(j) || !mapa || !n?.transporte) return false;
    const destino = n.transporte.mapa;
    const paso = this.actuales(j).find((p) => p.viaje?.mapa === mapa.id && p.viaje?.a === destino);
    if (paso) {
      if (!this.cine?.conViaje(j, n.clave)) this.dialogo(j, paso.texto); // en su cinemática ya lo dicen
      this.completar(j, paso);
    }
    const v = this.viajeCerrado(j, mapa.id, destino, n);
    if (!v) {
      // tampoco te lleva a un lugar que la historia todavía cierra
      const m = this.juego.mapas?.get(destino);
      if (m && !this.puedeEntrar(j, m)) { this.dialogo(j, [this.avisoCerrado(m)]); return true; }
      return false;
    }
    const t = v.textos.find((x) => !x.hasta || !this.hecho(j, x.hasta));
    this.dialogo(j, t?.texto?.length ? t.texto : [`${n.nombre ?? 'GUÍA'}: Hoy no hay viajes.`]);
    return true;
  }

  enviarEstado(j, nuevo = false) {
    this.juego.enviar(j, { t: 'historia', ...this.estado(j), nuevo });
    this.juego.revisarCierres?.(j);
  }

  // ------------------------------------------------------------ quién se ve

  visible(j, actor) {
    const a = this.actores[actor];
    if (!a) return true; // las paradas y los que no están en el guion se ven siempre
    if (a.soloTexto && this.cine) return false; // sale en su escena
    if (!this.activa(j)) return !a.ver && !(a.gente && a.desde) && a.rivalTipo === undefined;
    const cap = j.historia.cap;
    if (Array.isArray(a.ver) && !a.ver.some(([d, h]) => cap >= d && cap <= h)) return false;
    if (a.fin && this.hecho(j,a.fin)) return false;
    if (typeof a.desde === 'string' && !this.hecho(j,a.desde)) return false; // aparece después de ese paso
    if (a.pide && !this.legendarios.esta(j, actor)) return false; // un legendario: según el equipo con el que entraste
    if (a.si && !this.marcado(j, a.si)) return false;
    if (esEntero(a.rivalTipo, 0, 2) && a.rivalTipo !== this.tipoRival(j)) return false; // junto a la POKé BALL que tomó tu rival
    if (a.releva && [a.releva].flat().some((o) => this.visible(j, o))) return false; // su sitio lo ocupan otros
    return true;
  }

  ocultos(j) { return Object.keys(this.actores).filter((a) => !this.visible(j, a)); }

  // Marcas: lo que cambia mientras juegas y no se guarda (por dónde anda el FARFETCH’D del ENCINAR). Empiezan en 0; `si` de
  // un personaje o de una escena: { marca: valor }
  marcado(j, si) { return !si || Object.entries(si).every(([k, v]) => (j.marcas?.[k] ?? 0) === v); }

  marcar(j, pone) {
    j.marcas = { ...j.marcas, ...pone };
    this.enviarEstado(j);
  }

  // ------------------------------------------------------------ lugares

  // Los mapas de Mayab traen su capítulo; en una región, los que la historia cierra (cerrados: { mapa: { cap?, paso?
  // } }): hasta ese capítulo y/o hasta hacer ese paso (la ciudad que sigue, el gimnasio antes de su parte de la historia);
  // con `cierra`, al revés: desde que se hace ese (el S.S. ANNE, que zarpa)
  abierto(j, c) {
    return !c || ((c.cap === undefined || c.cap <= j.historia.cap) && (!c.paso || this.hecho(j, c.paso)) && !(c.cierra && this.hecho(j, c.cierra)));
  }

  // Una sola puerta cerrada (cerrados: { "mapa#número de warp": … }): su aviso, o null si está abierta
  puertaCerrada(j, mapa, i) {
    const c = this.conLlave.has(mapa?.id) && this.activa(j) ? this.cerrados.get(`${mapa.id}#${i}`) : null;
    return this.abierto(j, c) ? null : c.aviso ?? 'La puerta está cerrada.';
  }

  puedeEntrar(j, mapa) {
    if (!this.activa(j) || !mapa) return true;
    if (Number.isInteger(mapa.capitulo)) return mapa.capitulo <= j.historia.cap;
    return this.abierto(j, this.cerrados.get(mapa.id));
  }

  // ¿Desde ese mapa se puede volver a pie (o con un transporte) al inicio de la región con lo que la historia ya abrió?
  // Un interior abierto dentro de una ciudad cerrada no tiene salida: ahí no se aparece (ver EventosHoenn.reanudar y
  // Mochila.centroVale). Mira mapas, no casillas: los cierres son de mapas completos.
  conectado(j, mapa) {
    if (!this.region || !this.activa(j) || !mapa) return true;
    const mapas = this.juego.mapas, inicio = this.juego.proyectoDe?.(j)?.inicio;
    if (!mapas.has(inicio) || !this.cerrados.size) return true;
    if (!this.puedeEntrar(j, mapa)) return false;
    const vistos = new Set([mapa.id]), cola = [mapa];
    while (cola.length) {
      const m = cola.pop();
      if (m.id === inicio) return true;
      const salidas = [...(this.conLlave.has(m.id) ? m.warps.filter((w, i) => !this.puertaCerrada(j, m, i)) : m.warps ?? []).map((w) => w?.a), ...(m.conexiones ?? []).map((c) => c?.a),
        ...(m.npcs ?? []).filter((n) => n?.transporte).flatMap((n) => [n, ...(n.destinos ?? [])]).filter((d) => !this.viajeCerrado(j, m.id, d.transporte.mapa, d)).map((d) => d.transporte.mapa),
        ...[m.bucea, m.sube, ...(m.sube?.en ?? [])].map((b) => b?.a)]; // y por debajo del agua
      for (const a of salidas) {
        if (a === '*') return true; // un ascensor: sale al piso por donde entraste
        const v = mapas.get(a);
        if (!v || vistos.has(a) || v.region !== mapa.region || !this.puedeEntrar(j, v)) continue;
        vistos.add(a);
        cola.push(v);
      }
    }
    return false;
  }

  avisoCerrado(mapa) {
    return this.cerrados.get(mapa?.id)?.aviso
      ?? `Todavía no es momento de ir a ${mapa.nombre}. Sigue la historia (objetivo arriba a la izquierda).`;
  }

  alLlegar(j, mapa) {
    if (!this.activa(j) || !mapa?.lugar) return;
    this.legendarios.alLlegar(j);
    if (!this.cine?.alLlegar(j) && !this.cine?.en(j, j.x, j.y)) this.eventos?.llegada(j);
    this.juego.mochila?.alLlegar(j, mapa); // el Centro Pokémon al que vuelves si pierdes
    this.juego.hallazgos?.alLlegar(j); // las plantas que crecieron
    if (!j.historia.visitados.has(mapa.lugar)) { j.historia.visitados.add(mapa.lugar); this.guardar(j); }
    for (const p of this.actuales(j)) {
      if (p.llegar !== mapa.lugar) continue;
      this.dialogo(j, p.texto);
      this.completar(j, p);
    }
    if (this.actuales(j).some((p) => p.campeon === true)) this.revisarSolos(j); // al salir del Salón de la Fama
  }

  // ------------------------------------------------------------ te ven

  // Después de cada paso: si llegas cerca del personaje del paso que toca (a RADIO_VISTO pasos o menos, por donde se
  // puede caminar), te ve: saca el ¡!, camina hasta ti y habla, como los entrenadores de los caminos; así no hay que
  // buscarlo. Los líderes esperan en su gimnasio y los legendarios no caminan. No vuelve a ir por ti hasta que te
  // alejes y regreses. true si alguien te vio.
  alPisar(j) {
    if (this.cine?.alPisar(j)) return true;
    if (this.eventos?.rescate(j)) return true;
    if (!this.activa(j) || j.pelea || j.trato || j.escena?.mapa === j.mapa || (j.visto && j.visto.hasta > Date.now())) return false;
    if (j.historiaEspera && j.historiaEspera.hasta > Date.now()) return false;
    if (j.cercaMapa !== j.mapa) { j.cercaDe = new Set(); j.cercaMapa = j.mapa; }
    const pasos = this.actuales(j).filter((p) => vieneSolo(p) && !this.cine?.dePaso(p));
    if (!pasos.length) { j.cercaDe.clear(); return false; }
    const mapa = this.juego.mapaDe(j), lista = this.juego.npcs.de(mapa);
    for (const [i, s] of lista.entries()) {
      const actor = s?.n?.actor;
      const paso = actor && pasos.find((p) => p.actor === actor);
      if (!paso || s.quitado || !this.visible(j, actor)) continue;
      const d = paso.disparador;
      const activar = d && j.x >= d[0] && j.y >= d[1] && j.x <= d[2] && j.y <= d[3];
      const ruta = rutaHacia(mapa, s, j, (x, y) => lista.some((o) => o && o !== s && !o.quitado && o.x === x && o.y === y
        && !(o.n.actor && !this.visible(j, o.n.actor))), activar ? 8 : RADIO_VISTO);
      if (!ruta && !activar) { j.cercaDe.delete(actor); continue; }
      if (!ruta) { this.empezarPaso(j, paso); return true; }
      if (j.cercaDe.has(actor)) continue;
      j.cercaDe.add(actor);
      j.visto = { mapa: j.mapa, hasta: Date.now() + 1200 + ruta.length * 300 };
      s.pausa = performance.now() + QUIETO_MS;
      this.juego.enviar(j, { t: 'te_vio', i, ruta, historia: true });
      this.empezarPaso(j, paso);
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------ hablar y seguir

  dialogo(j, textos, extra = {}) {
    // el navegador los parte al ancho del cuadro de texto (con las letras del juego)
    const lista = (textos || []).filter((t) => typeof t === 'string').slice(0, 24).map((t) => t.slice(0, 600));
    if (lista.length) this.juego.enviar(j, { t: 'dialogo', textos: lista, ...extra });
  }

  // j le habla al NPC i de su mapa. true si era un personaje de la historia (ya se contestó)
  hablar(j, i) {
    const mapa = this.juego.mapaDe(j);
    const s = Number.isInteger(i) ? this.juego.npcs.de(mapa)[i] : null; // dónde está ahora (los que pasean se mueven)
    const n = s?.n;
    if (this.eventos?.enEscena(j)) return true;
    if (!n || (!n.actor && !this.cine)) return false;
    const [tx, ty] = casillaDeEnfrente(mapa, j.x, j.y, j.dir);
    if (s.x !== tx || s.y !== ty || (n.actor && !this.visible(j, n.actor)) || j.pelea) return true;
    if (n.actor === 'jefe-papu') { hablarPapu(this, j, i); return true; }
    if (this.cine?.alHablar(j, n)) return true;
    if (!n.actor) return false;
    if (n.actor.startsWith('parada-')) { this.transporte(j, n.actor.slice(7)); return true; }
    const a = this.actores[n.actor];
    const paso = this.actuales(j).find((p) => p.actor === n.actor || p.id === a?.inicia);
    if (paso) { this.empezarPaso(j, paso); return true; }
    if (Array.isArray(a?.ascensor?.pisos)) { this.ascensor(j, a.ascensor); return true; }
    const variante = a?.cambio && this.activa(j) ? this.hecho(j,a.cambio) ? a.despues : a.antes : null;
    this.dialogo(j, variante ?? this.charlaDe(j, a) ?? ['…']);
    if (n.actor === 'familia' && this.activa(j) && j.equipo.some((x) => x.ps !== undefined || x.estado || x.pp)) { // en casa se descansa
      this.juego.mochila?.curar(j);
      this.dialogo(j, ['¡Te ves cansado! Descansa un poco...', '¡Listo! Tus POKéMON están como nuevos.']);
    }
    const ll = a?.lleva;
    if (ll && this.activa(j) && j.historia.cap >= (ll.desde ?? 0)) this.llevar(j, ll.punto);
    return true;
  }

  // Lo que dice alguien según va tu historia: charlas [{ desde?, textos }] (la última que ya toca), o su charla de siempre
  charlaDe(j, a) {
    const l = Array.isArray(a?.charlas) ? a.charlas.findLast((c) => !c.desde || (this.activa(j) && this.hecho(j, c.desde))) : null;
    return l?.textos ?? a?.charla;
  }

  // El panel de un ascensor (un actor con `ascensor`: { pisos: [[nombre, mapa], …], abre?, cerrado? }): eliges el piso y su
  // puerta, que lleva «a donde estabas», te deja ahí
  ascensor(j, { pisos, abre, cerrado }) {
    if (abre && this.activa(j) && !this.hecho(j, abre)) return this.dialogo(j, cerrado ?? ['No funciona.']);
    const hay = pisos.filter(([, id]) => {
      const m = this.juego.mapas.get(id);
      return m?.warps?.some((w) => w?.a === j.mapa) && this.puedeEntrar(j, m);
    });
    if (!hay.length) return this.dialogo(j, cerrado ?? ['No funciona.']);
    this.dialogo(j, ['¿A qué piso quieres ir?'], { opciones: [...hay.map(([n]) => n), 'SALIR'], seguir: true });
    j.historiaEspera = { tipo: 'ascensor', pisos: hay.map(([, id]) => id), mapa: j.mapa, hasta: Date.now() + ESPERA_MS };
    return undefined;
  }

  subir(j, piso) {
    const warp = this.juego.mapas.get(piso)?.warps.findIndex((w) => w?.a === j.mapa) ?? -1;
    if (warp < 0) return;
    j.vuelta = { mapa: piso, warp };
    j.subiendo = true;
    this.juego.enviar(j, { t: 'cinematica', id: 'ascensor', ops: [['tiembla', 0, 1, 14, 4, SE_ASCENSOR]], actores: {}, inicio: [j.x, j.y, j.dir], ocultar: [], sigue: false });
  }

  empezarPaso(j, paso) {
    if (paso.pelea || paso.encuentro || paso.jefe) {
      if (!this.datos) return this.dialogo(j, ['(Este servidor no tiene datos de combate: vuelve a correr el extractor.)']);
      if (!j.equipo.length) return this.dialogo(j, ['Necesitas al menos un Pokémon para esto.']);
      if (!puedePelear(j.equipo)) return this.dialogo(j, ['Tus POKéMON están debilitados: cúralos en un CENTRO POKéMON (o en tu casa).']);
      if (this.cine?.empezarPaso(j, paso)) return;
      this.dialogo(j, paso.textoBruno && rivalEsBruno(j.personaje) ? paso.textoBruno : paso.texto, { seguir: true });
      j.historiaEspera = { tipo: 'pelea', paso: paso.id, mapa: j.mapa, hasta: Date.now() + ESPERA_MS };
      return;
    }
    if (this.cine?.empezarPaso(j, paso)) return;
    if (paso.elegir === 'inicial') {
      // el menú de texto con los tres de Mayab (en una región, los de su página), y las páginas para la pantalla de
      // iniciales de Quetzal
      const opciones = this.mayab.iniciales?.length ? this.mayab.iniciales.map((i) => `${i.especie} (${i.tipo})`)
        : (this.iniciales[0]?.especies ?? []).map((sp) => this.datos.especie(sp).n);
      this.dialogo(j, paso.texto, { opciones, seguir: true, iniciales: this.iniciales.map((g) => [g.n, g.especies]) });
      j.historiaEspera = { tipo: 'inicial', paso: paso.id, mapa: j.mapa, hasta: Date.now() + ESPERA_MS };
      return;
    }
    this.dialogo(j, paso.texto);
    this.completar(j, paso);
    if (paso.lleva) this.llevar(j, paso.lleva);
  }

  // El navegador cerró el texto (y quizá eligió una opción)
  seguir(j, m) {
    const e = j.historiaEspera;
    j.historiaEspera = null;
    if (!e || e.hasta < Date.now() || e.mapa !== j.mapa || j.pelea) return;
    if (e.tipo === 'papu') return responderPapu(this, j, e, m.opcion);
    if (e.tipo === 'centro') return this.juego.mochila?.seguirCentro(j, m);
    if (e.tipo === 'regalo' || e.tipo === 'arbol' || e.tipo === 'excavar') return this.juego.hallazgos?.seguir(j, m, e);
    if (e.tipo === 'ruta') return this.juego.entrenadores?.pelear(j, e);
    if (e.tipo === 'acertijo') return this.juego.acertijos.seguir(j, e, m);
    if (e.tipo === 'salvaje') return this.juego.peleas.empezarSalvaje(j, e.tabla, { pesca: e.pesca === true });
    if (e.tipo === 'ascensor') return this.subir(j, e.pisos[m.opcion]);
    if (e.tipo === 'cine') return this.cine?.lanzar(j, e.refs, { acercar: true });
    if (e.tipo === 'viaje' || e.tipo === 'destino') { j.historiaEspera = e; return this.juego.entrenadores?.seguir(j, m); } // transportes y liga del proyecto
    if (e.tipo === 'parada') {
      if (!esEntero(m.opcion, 0, e.opciones.length - 1)) return;
      const p = this.sitios.paradas?.[e.opciones[m.opcion]];
      if (p) this.juego.teletransportar(j, p.mapa, p.x, p.y, p.dir);
      return;
    }
    const paso = this.pasos.get(e.paso);
    if (!paso || !this.actuales(j).includes(paso)) return;
    if (e.tipo === 'inicial') {
      // { pagina, bola } de la pantalla de iniciales; o { opcion } del menú de texto (la página de Mayab)
      const pagina = m.pagina === undefined ? 0 : m.pagina, bola = m.bola === undefined ? m.opcion : m.bola;
      const g = esEntero(pagina, 0, this.iniciales.length - 1) ? this.iniciales[pagina] : null;
      if (!g || !esEntero(bola, 0, 2)) return;
      const sp = g.especies[bola], nombre = this.datos.especie(sp).n;
      // como en los juegos, el inicial también puede salir shiny (con la probabilidad del servidor, la del admin)
      const shiny = Math.random() < (this.juego.probShiny?.(j) ?? 0);
      if (!this.darPokemon(j, sp, NIVEL_INICIAL, { shiny })) return this.dialogo(j, ['(No se pudo crear ese Pokémon con los datos de este servidor.)']);
      j.historia.inicial = nombre;
      j.historia.rival = this.rivalPara(g, bola);
      if (shiny) this.juego.log?.(`${j.nombre} recibió a ${nombre} ✦ SHINY`);
      // la escena de después: tu rival toma el suyo (`trasInicial`: una por cada tipo que le puede tocar, ver tipoRival)
      const tras = Array.isArray(paso.trasInicial) ? paso.trasInicial[this.tipoRival(j)] : null, sigue = typeof tras === 'string' && this.cine?.tiene(tras) === true;
      this.dialogo(j, [`¡{JUGADOR} recibió a ${nombre}!`, ...(shiny ? [`¡Mira cómo brilla! ¡Tu ${nombre} es shiny!`] : []), ...(sigue ? [] : paso.gana || [])], sigue ? { seguir: true } : {});
      this.completar(j, paso);
      if (sigue) j.historiaEspera = { tipo: 'cine', refs: [tras], mapa: j.mapa, hasta: Date.now() + ESPERA_MS };
      if (this.eventos?.rescate(j)) this.eventos.llegada(j);
      return;
    }
    if (e.tipo === 'pelea') {
      if (paso.jefe) return this.empezarJefe(j, paso);
      if (paso.encuentro) return this.empezarEncuentro(j, paso);
      const r = this.equipoRival(paso.pelea, j);
      if (!r) return this.dialogo(j, ['(Falta el equipo de este combate.)']);
      // el personaje de este paso (su sprite: su dibujo de frente en la pelea)
      const quien = paso.actor ? this.juego.npcs.de(this.juego.mapaDe(j)).find((o) => o?.n?.actor === paso.actor) : null;
      this.juego.peleas.empezarEntrenador(j, r, paso.id, Number.isInteger(quien?.n?.s) ? { npc: { s: quien.n.s, foto: r.foto } } : {});
    }
  }

  empezarEncuentro(j, paso) {
    const fijo = paso.encuentro.especie, sp = typeof fijo === 'number' ? (this.datos.especie(fijo)?.sel ? fijo : undefined) : this.especieDe(fijo);
    if (sp === undefined) return this.dialogo(j, ['(Este Pokémon no está en los datos de este servidor.)']);
    const azar = new Azar();
    const nivel = paso.encuentro.nivel;
    const ivs = Array.from({ length: 6 }, () => 10 + azar.entero(22));
    const set = {
      especie: sp, nivel, movimientos: this.movsPorNivel(sp, nivel), habilidad: 0, objeto: 0, tera: this.datos.especie(sp).t[0],
      naturaleza: azar.entero(NUM_NATURALEZAS), ivs, evs: [0, 0, 0, 0, 0, 0], exp: expParaNivel(curvaDe(this.datos.especie(sp)), nivel),
    };
    if (paso.encuentro.shiny) set.shiny = true;
    // la música: la de legendario, o la que diga el paso (estilo: null = la de los salvajes)
    const estilo = 'estilo' in paso.encuentro ? (typeof paso.encuentro.estilo === 'string' ? paso.encuentro.estilo : null) : 'legendario';
    this.juego.peleas.empezarFijo(j, set, paso.id, estilo);
  }

  // Un legendario jefe (paso.jefe: { especie, nivel, grillete?, intro? }): no se atrapa ni deja huir; se gana
  // debilitándolo. Con grillete empieza con +1 en todo y dinamaximizado (ver Batalla.grillete).
  empezarJefe(j, paso) {
    const sp = this.especieDe(paso.jefe.especie);
    if (sp === undefined) return this.dialogo(j, ['(Este Pokémon no está en los datos de este servidor.)']);
    const azar = new Azar();
    const nivel = esEntero(paso.jefe.nivel, 1, 100) ? paso.jefe.nivel : 50;
    const set = {
      especie: sp, nivel, movimientos: this.movsPorNivel(sp, nivel), habilidad: 0, objeto: 0, tera: this.datos.especie(sp).t[0],
      naturaleza: azar.entero(NUM_NATURALEZAS), ivs: Array.from({ length: 6 }, () => 20 + azar.entero(12)), evs: [0, 0, 0, 0, 0, 0],
      exp: expParaNivel(curvaDe(this.datos.especie(sp)), nivel),
    };
    this.juego.peleas.empezarJefe(j, set, paso.id, { grillete: paso.jefe.grillete === true, intro: typeof paso.jefe.intro === 'string' ? paso.jefe.intro.slice(0, 200) : '' });
  }

  // Un Pokémon nuevo para j (al equipo o, si está lleno, a la caja). shiny: de otros colores (el admin lo puede dar así);
  // objeto, naturaleza y mov (su primer movimiento): los que ya traen algunos que te regalan
  darPokemon(j, nombre, nivel, opciones) {
    return this.entregarPokemon(j, this.prepararPokemon(nombre, nivel, opciones));
  }

  prepararPokemon(nombre, nivel, { shiny = false, objeto = 0, naturaleza = null, mov = 0, azar = new Azar() } = {}) {
    const sp = typeof nombre === 'number' ? nombre : this.especieDe(nombre);
    if (sp === undefined || !this.datos?.especie(sp)) return false;
    const sabe = this.movsPorNivel(sp, nivel);
    const set = {
      especie: sp, nivel, movimientos: this.datos.aprende[sp]?.has(mov) ? [mov, ...sabe.filter((m) => m !== mov)].slice(0, 4) : sabe, habilidad: 0,
      objeto: this.datos.equipablesSet?.has(objeto) ? objeto : 0, tera: this.datos.especie(sp).t[0],
      naturaleza: naturaleza ?? azar.entero(NUM_NATURALEZAS), ivs: Array.from({ length: 6 }, () => azar.entero(32)), evs: [0, 0, 0, 0, 0, 0],
      exp: expParaNivel(curvaDe(this.datos.especie(sp)), nivel), ...(shiny ? { shiny: true } : {}),
    };
    return validarEquipo(this.datos, [set]).equipo?.[0] ?? null;
  }

  entregarPokemon(j, set) {
    if (!set) return false;
    const sp = set.especie;
    const copia = structuredClone(set);
    if (j.equipo.length < MAX_EQUIPO) j.equipo = [...j.equipo, copia];
    else j.caja = [...(j.caja ?? []), copia].slice(-MAX_CAJA);
    this.guardarEquipo(j);
    this.juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo, desde: 'historia', caja: j.caja });
    this.juego.social?.atrapar(j, [sp]);
    return true;
  }

  // Al terminar una pelea que empezó la historia (la llama Peleas). callar: si perdiste y te quedaste sin Pokémon,
  // lo que se dice al perder se devuelve (se dice al aparecer en el Centro Pokémon)
  alTerminarPelea(j, pelea, lado, callar = false) {
    if (typeof pelea.historia === 'string' && pelea.historia.startsWith('e:')) return this.cine?.alTerminarPelea(j, pelea, lado, callar) ?? null;
    const paso = this.pasos.get(pelea.historia);
    if (!paso || !this.activa(j)) return null;
    const b = pelea.b, gano = b.ganador === lado;
    // un encuentro se gana atrapándolo; con vencer: true, también debilitándolo (el ZIGZAGOON de la ruta 101)
    const exito = paso.encuentro
      ? gano && (b.resultado === 'captura' || (paso.encuentro.vencer === true && b.resultado === 'debilitados'))
      : gano && b.resultado === 'debilitados';
    if (!exito || !this.actuales(j).includes(paso)) {
      const pierde = paso.pierde ?? ['¡Perdiste! Prepárate y vuelve a intentarlo.'];
      this.cine?.soltar(j);
      if (!exito && callar) return pierde;
      if (!exito) this.dialogo(j, pierde);
      return null;
    }
    const tras = this.cine?.trasPelea(j, paso); // lo que pasa después, como en la ROM (mejor que solo texto)
    // (con `regalo`, quien no tenga sitio, o lo pasó cuando se daba otro, se lo pide después a la misma persona)
    const ya = paso.regalo && j.hallazgos?.has(paso.regalo);
    if (paso.pokemon && !ya && j.equipo.length >= MAX_EQUIPO && j.caja.length >= MAX_CAJA) {
      this.dialogo(j, ['El equipo y la caja están llenos. Haz sitio y habla otra vez con quien te lo da.']);
    } else {
      if (paso.pokemon && !ya && this.darPokemon(j, paso.pokemon, 25) && paso.regalo && j.hallazgos) { j.hallazgos.add(paso.regalo); this.juego.hallazgos.guardar(j); }
      if (!tras) this.dialogo(j, paso.gana);
    }
    this.completar(j, paso);
    if (!tras && this.cine && paso.sigue && this.actuales(j)[0]) this.empezarPaso(j, this.actuales(j)[0]);
    else if (!tras) this.cine?.soltar(j);
    // liberar a un legendario se cuenta en todo el servidor (como el nuevo campeón)
    if (typeof paso.anuncio === 'string') this.juego.difundir({ t: 'aviso', texto: paso.anuncio.replace('{JUGADOR}', j.nombre).slice(0, 160) }, j);
    if (paso.coop) this.compartir(j, paso);
    if (paso.lleva) this.llevar(j, paso.lleva);
    return null;
  }

  // Pasos cooperativos: cuenta para los que están en el mismo mapa y van en ese paso
  compartir(j, paso) {
    for (const o of this.juego.jugadores.values()) {
      if (o === j || o.mapa !== j.mapa || !this.activa(o) || o.pelea || !this.actuales(o).includes(paso)) continue;
      this.dialogo(o, [`¡${j.nombre} lo logró! Como estabas aquí, cuenta para ti también.`, ...(paso.gana || [])]);
      this.completar(o, paso);
      if (paso.lleva) this.llevar(o, paso.lleva);
    }
  }

  llevar(j, punto) {
    const p = this.sitios.puntos?.[punto];
    if (p) this.juego.teletransportar(j, p.mapa, p.x, p.y, p.dir);
  }

  // ------------------------------------------------------------ transporte

  transporte(j, id) {
    const p = this.sitios.paradas?.[id];
    if (!p) return;
    const t = this.guion.transporte?.[p.red] ?? {};
    const cap = this.activa(j) ? j.historia.cap : this.ultimo;
    if (cap < p.cap) return this.dialogo(j, [t.antes ?? 'Todavía no hay corridas.']);
    const destinos = Object.entries(this.sitios.paradas).filter(([k, q]) => k !== id && q.red === p.red && cap >= q.cap
      && (!this.activa(j) || q.abierta || j.historia.visitados.has(q.lugar))
      && this.puedeEntrar(j, this.juego.mapas.get(q.mapa)));
    if (!destinos.length) return this.dialogo(j, [t.nada ?? 'No hay a dónde ir.']);
    const lista = destinos.slice(0, 20);
    this.dialogo(j, [t.saludo ?? '¿A dónde?'], { opciones: [...lista.map(([, q]) => q.nombre), 'Mejor no'], seguir: true });
    j.historiaEspera = { tipo: 'parada', opciones: lista.map(([k]) => k), mapa: j.mapa, hasta: Date.now() + ESPERA_MS };
  }

  // ------------------------------------------------------------ equipo y caja

  // En la historia el equipo no se inventa: solo se reordena y se cambian movimientos y objetos. null = vale.
  revisarEquipo(j, nuevo) {
    if (!this.activa(j)) return null;
    const clave = (s) => [s.especie, s.nivel, s.exp, s.habilidad, s.tera, s.naturaleza, s.ivs.join('.'), s.evs.join('.')].join('|');
    const antes = j.equipo.map(clave).sort(), ahora = nuevo.map(clave).sort();
    if (antes.length !== ahora.length || antes.some((k, i) => k !== ahora[i])) {
      return 'En la historia tu equipo es el que atrapaste: solo puedes reordenarlo y cambiar movimientos u objetos.';
    }
    return null;
  }

  // El equipo que mandó el editor con los PS y el estado que tenían (los del navegador no cuentan): cada uno se busca
  // por lo que no cambia (especie, nivel, experiencia, IV...). Si es shiny, su mote y de quién era también
  // lo dice el servidor, no el navegador.
  conSalud(j, nuevo) {
    const clave = (s) => [s.especie, s.nivel, s.exp, s.naturaleza, s.ivs.join('.'), s.evs.join('.')].join('|');
    const tenian = new Map();
    for (const s of j.equipo) { const k = clave(s); tenian.set(k, [...(tenian.get(k) ?? []), s]); }
    return sinSalud(nuevo).map((s) => {
      const antes = tenian.get(clave(s))?.shift();
      for (const k of ['shiny', 'mote', 'eo', 'genero', 'cc', 'ci']) { delete s[k]; if (antes?.[k]) s[k] = antes[k]; }
      if (antes?.ps !== undefined) s.ps = antes.ps;
      if (antes?.estado) s.estado = antes.estado;
      conservarPP(this.datos, s, antes?.pp);
      return s;
    });
  }

  // Cambia el Pokémon `i` de la caja por el `por` del equipo (o lo agrega si por = -1 y hay lugar)
  moverCaja(j, m) {
    if (!this.activa(j)) return this.juego.error(j, 'caja', 'La caja es de la historia (entra con tu cuenta).');
    if (j.pelea || j.trato) return this.juego.error(j, 'caja', 'Ahora no puedes usar la caja.');
    const caja = j.caja ?? [];
    if (!esEntero(m.i, 0, caja.length - 1) || !esEntero(m.por, -1, MAX_EQUIPO - 1)) return this.juego.error(j, 'caja', 'Eso no está en tu caja.');
    const equipo = [...j.equipo], nuevaCaja = [...caja];
    const [sale] = nuevaCaja.splice(m.i, 1);
    if (m.por === -1) {
      if (equipo.length >= MAX_EQUIPO) return this.juego.error(j, 'caja', 'Tu equipo ya tiene seis.');
      equipo.push(sale);
    } else {
      if (!equipo[m.por]) return this.juego.error(j, 'caja', 'Ese lugar del equipo está vacío.');
      nuevaCaja.splice(m.i, 0, ...sinSalud([equipo[m.por]])); // en la caja descansan
      equipo[m.por] = sale;
    }
    j.equipo = equipo;
    j.caja = nuevaCaja;
    this.guardarEquipo(j);
    this.juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo, desde: 'caja', caja: j.caja });
  }

  // Dejar un Pokémon del equipo en la caja
  guardarEnCaja(j, m) {
    if (!this.activa(j) || j.pelea || j.trato) return this.juego.error(j, 'caja', 'Ahora no puedes usar la caja.');
    if (!esEntero(m.i, 0, j.equipo.length - 1) || j.equipo.length < 2) return this.juego.error(j, 'caja', 'Necesitas al menos un Pokémon en el equipo.');
    if ((j.caja ?? []).length >= MAX_CAJA) return this.juego.error(j, 'caja', 'La caja está llena.');
    const equipo = [...j.equipo];
    const [sale] = equipo.splice(m.i, 1);
    j.equipo = equipo;
    j.caja = [...(j.caja ?? []), ...sinSalud([sale])]; // en la caja descansan
    this.juego.quitadoDelEquipo?.(j, m.i);
    this.guardarEquipo(j);
    this.juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo, desde: 'caja', caja: j.caja });
  }

  // Lo que se atrapa con el equipo lleno va a la caja
  alCapturar(j, capturado) {
    j.caja = [...(j.caja ?? []), capturado].slice(-MAX_CAJA);
  }

  // Intercambios: los de la historia solo con otros de la historia (si no, se colarían equipos inventados)
  tratoPermitido(a, b) { return this.activa(a) === this.activa(b); }

  mensaje(j, m) {
    if (m.t === 'historia_seguir') return this.seguir(j, m);
    if (m.t === 'historia_reloj') return this.eventos?.reloj(j);
    if (m.t === 'historia_escena') return this.escena(j);
    if (m.t === 'cine_fin' && j.subiendo) { j.subiendo = false; return this.juego.enviar(j, { t: 'cine_cierra' }); } // el ascensor
    if (m.t === 'cine_fin') return this.cine?.fin(j, m.no === true);
    if (m.t === 'caja') return m.guardar === true ? this.guardarEnCaja(j, m) : this.moverCaja(j, m);
    return undefined;
  }
}

export const TIPOS_HISTORIA = new Set(['historia_seguir', 'historia_escena', 'historia_reloj', 'cine_fin', 'caja']);

// La celda donde se aparece por primera vez sigue la regla del juego (para pruebas)
export const celdaValida = (m, x, y) => celda(m, x, y) !== null;
