// Proyectos propios: entrenadores de ruta y líderes de gimnasio que pones tú (con el editor, herramientas/editor/)
// sobre los mapas de Kanto, Johto o Hoenn. Un proyecto es un archivo proyectos/<nombre>.json; el editor lo guarda y
// el servidor lo carga al arrancar (node servidor/servidor.mjs --mapa 0.9 --proyecto proyectos/hoenn.json).
//
// Aquí se revisa un proyecto (lo que no cuadra se quita con un aviso, para que el juego nunca tenga a alguien
// dentro de una pared o sin equipo) y se aplica a los mapas: cada entrenador es un NPC más con `ruta` (su clave), así
// que te ve, te reta y pelea igual que los de Mayab (servidor/entrenadores.mjs). Los NPCs de la ROM que ocultas se
// quitan del mapa (quedan como null para que los demás no cambien de número).
import { celda, prepararMapa, puedePisar, limpiarTexto, esAgua, MOS } from '../publico/reglas.js';
import { TIPOS, T } from './combate/datos.mjs';

export const VERSION_PROYECTO = 1;
export const NOMBRE_PROYECTO = /^[a-z0-9][a-z0-9-]{0,31}$/;
export const CLAVE_PROYECTO = /^[a-z0-9-]{1,40}$/;
export const ESTILOS_PROYECTO = ['entrenador', 'malo', 'gimnasio', 'rival', 'jefe']; // música y premio
export const MAX_ENTRENADORES = 800;
export const VISTA_MAX = 8;
const MAX_EQUIPO = 6;
const TRUCOS_SET = ['mega', 'z', 'dinamax', 'tera'];
const MAX_TEXTOS = 6;
const MOMENTO = /^[a-z0-9:|&-]{1,160}$/;
const LARGO_TEXTO = 300;
const LARGO_NOMBRE = 24;
const LARGO_MEDALLA = 30;
const MAX_NPCS = 256; // el navegador le habla al NPC por su número (0-255)
const MAX_TRANSPORTES = 100;
const MAX_ANTES = 8;
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

export function proyectoVacio(nombre, region = null) {
  return { version: VERSION_PROYECTO, nombre, region, entrenadores: [], ocultos: {} };
}

// Un barco con varios puertos (el SURCAMAR VELOCE de las ISLAS SETE): en cada uno hay un marinero que te lleva a los demás.
// barcos: { nombre, g (sprite), textos, puertos: [{ clave, mapa, x, y, dir, llega: [x, y, dir], opcion, requiere?, abre?,
// cierre?, solo? }] }. abre: hasta ese momento de la historia no se va ahí (cierre: lo que te dicen si no hay a dónde ir);
// solo: las claves de los únicos puertos que conecta. Devuelve los transportes: el primero de cada puerto y los demás `con` él.
export function deBarcos(b, sprites) {
  const puertos = (Array.isArray(b?.puertos) ? b.puertos : []).filter((p) => p && typeof p === 'object' && typeof p.clave === 'string' && Array.isArray(p.llega));
  const s = sprites.findIndex((q) => q?.g === b?.g), une = (p, q) => p !== q && (!p.solo || p.solo.includes(q.clave)) && (!q.solo || q.solo.includes(p.clave));
  return puertos.flatMap((p) => puertos.filter((q) => une(p, q)).map((q, k) => ({
    clave: `barco-${p.clave}${k ? `-${q.clave}` : ''}`, ...(k ? { con: `barco-${p.clave}` } : {}),
    mapa: p.mapa, x: p.x, y: p.y, s, dir: p.dir, nombre: b.nombre, textos: b.textos, eventoRom: p.eventoRom, opcion: q.opcion,
    destino: { mapa: q.mapa, x: q.llega[0], y: q.llega[1], dir: q.llega[2] }, requiere: q.requiere, abre: q.abre, cierre: p.cierre,
  })));
}

// Un lugar al que te llevan: { mapa, x, y, dir } en suelo de un mapa que existe, o null
function limpiarLugar(l, mapa) {
  if (!l || typeof l !== 'object') return null;
  const m = typeof l.mapa === 'string' ? mapa(l.mapa) : null;
  if (!m || !esEntero(l.x, 0, m.ancho - 1) || !esEntero(l.y, 0, m.alto - 1) || !puedePisar(m, l.x, l.y, 0) || esAgua(m, l.x, l.y)) return null;
  return { mapa: m.id, x: l.x, y: l.y, dir: esEntero(l.dir, 1, 4) ? l.dir : 1 };
}

// Textos de lo que dice: una lista de páginas (se parten solas al ancho del cuadro de texto)
function textos(lista, porDefecto) {
  const r = (Array.isArray(lista) ? lista : typeof lista === 'string' ? [lista] : [])
    .map((t) => (typeof t === 'string' ? t.replace(/\r\n?/g, '\n').replace(/[\0-\x09\x0b-\x1f\x7f]/g, '').trim().slice(0, LARGO_TEXTO) : ''))
    .filter(Boolean).slice(0, MAX_TEXTOS);
  return r.length ? r : porDefecto;
}

// ¿Se puede parar alguien en (x, y)? (suelo, no una puerta ni una salida, y sin nadie más)
// (enPuerta: también vale la casilla de una escalera o una puerta, para el que tapa el paso hasta que le ganas; enPared:
// sobre una tarima a la que tú no subes, como VITO y LETI)
export function casillaLibre(m, x, y, ocupada = () => false, enPuerta = false, enPared = false) {
  if (enPared) return celda(m, x, y) !== null && !ocupada(x, y);
  if (!esEntero(x, 0, m.ancho - 1) || !esEntero(y, 0, m.alto - 1)) return false;
  if (!puedePisar(m, x, y, 0)) return false;
  if (!enPuerta && (m.warps || []).some((w) => w && w.x === x && w.y === y)) return false;
  return !ocupada(x, y);
}

// Revisa un proyecto tal como llega (del archivo o del editor).
// mapa(id): el mapa ya preparado (prepararMapa) o null; datos: los de combate (servidor/combate/datos.mjs);
// sprites: indice.npcs (la hoja de los NPCs). Devuelve { proyecto, avisos }.
// estricto: false en el editor (guarda también a los que todavía no tienen equipo); el juego no los pone.
export function limpiarProyecto(crudo, { mapa, datos, sprites = [], estricto = true }) {
  const avisos = [];
  const p = crudo && typeof crudo === 'object' && !Array.isArray(crudo) ? crudo : {};
  const nombre = typeof p.nombre === 'string' && NOMBRE_PROYECTO.test(p.nombre) ? p.nombre : 'proyecto';
  const region = typeof p.region === 'string' && /^[a-z]{1,20}$/.test(p.region) ? p.region : null;
  const r = proyectoVacio(nombre, region);
  // NPCs de la ROM que no quieres en tu proyecto
  const ocultos = p.ocultos && typeof p.ocultos === 'object' && !Array.isArray(p.ocultos) ? p.ocultos : {};
  for (const [id, lista] of Object.entries(ocultos)) {
    const m = mapa(id);
    if (!m || !Array.isArray(lista)) { avisos.push(`Ocultos: el mapa ${id} no existe.`); continue; }
    const buenos = [...new Set(lista.filter((i) => esEntero(i, 0, m.npcs.length - 1) && m.npcs[i]))].sort((a, b) => a - b);
    if (buenos.length) r.ocultos[id] = buenos;
  }
  const claves = new Set();
  const lista = Array.isArray(p.entrenadores) ? p.entrenadores : [];
  if (lista.length > MAX_ENTRENADORES) avisos.push(`Hay ${lista.length} entrenadores; solo caben ${MAX_ENTRENADORES}.`);
  const puestos = new Map(); // id del mapa -> Set de "x,y" ya ocupados por otros del proyecto
  for (const t of lista.slice(0, MAX_ENTRENADORES)) {
    if (!t || typeof t !== 'object') continue;
    const quien = typeof t.nombre === 'string' && t.nombre.trim() ? `"${t.nombre.trim().slice(0, LARGO_NOMBRE)}"` : 'Un entrenador';
    const m = typeof t.mapa === 'string' ? mapa(t.mapa) : null;
    if (!m) { avisos.push(`${quien}: el mapa ${t.mapa} no existe; se quitó.`); continue; }
    const enMapa = `${quien} (${m.nombre}, ${t.x},${t.y})`;
    if (typeof t.clave !== 'string' || !CLAVE_PROYECTO.test(t.clave) || claves.has(t.clave)) {
      avisos.push(`${enMapa}: clave inválida o repetida; se quitó.`); continue;
    }
    const ocultosAqui = new Set(r.ocultos[m.id] || []);
    const ya = puestos.get(m.id) ?? new Set();
    // releva: comparte casilla con ese otro ("<clave>" o "#<número en la ROM>"), nunca a la vez (turnos en la historia)
    const releva = [t.releva].flat().filter((k) => typeof k === 'string' && /^(#\d{1,3}|[\w-]{1,64})$/.test(k)).slice(0, 4);
    const suyos = r.entrenadores.filter((o) => o.mapa === m.id && releva.includes(o.clave));
    const ocupada = (x, y) => (ya.has(`${x},${y}`) && !suyos.some((o) => [o, o.pareja].some((q) => q?.x === x && q.y === y)))
      || m.npcs.some((n, i) => n && !ocultosAqui.has(i) && n.x === x && n.y === y && !releva.includes(`#${n.i}`));
    if (!casillaLibre(m, t.x, t.y, ocupada, t.enPuerta === true, t.enPared === true)) { avisos.push(`${enMapa}: ahí no se puede parar nadie (pared, agua, puerta u otro NPC); se quitó.`); continue; }
    // g: el sprite por su graphicsId de la ROM, que no depende del orden de la hoja (s: su fila)
    const g = esEntero(t.g, 0, 0xFFFF) ? t.g : null, fila = filaDe(sprites, g, t.s);
    const s = fila >= 0 ? fila : esEntero(t.s, 0, sprites.length - 1) ? t.s : null;
    if (s === null) { avisos.push(`${enMapa}: sprite inválido; se quitó.`); continue; }
    const equipo = [];
    for (const x of (Array.isArray(t.equipo) ? t.equipo : []).slice(0, MAX_EQUIPO)) {
      if (!x || typeof x !== 'object' || !datos?.especie(x.especie)?.sel) { avisos.push(`${enMapa}: un Pokémon de su equipo no existe; se quitó.`); continue; }
      if (!esEntero(x.nivel, 1, 100)) { avisos.push(`${enMapa}: ${datos.nombreEspecie(x.especie)} con nivel inválido; se quitó.`); continue; }
      const movs = [];
      for (const mv of (Array.isArray(x.movs) ? x.movs : []).slice(0, 4)) {
        if (Number.isInteger(mv) && datos.mov(mv) && datos.aprende[x.especie]?.has(mv)) { if (!movs.includes(mv)) movs.push(mv); }
        else avisos.push(`${enMapa}: ${datos.nombreEspecie(x.especie)} no aprende ${datos.mov(mv)?.n ?? `el movimiento ${mv}`}; se quitó ese movimiento.`);
      }
      // lo que se piensa para los líderes y la liga (herramientas/dificultad.mjs): objeto, naturaleza, habilidad y su
      // mecánica (el as que megaevoluciona, usa su Z, se dinamaximiza o teracristaliza)
      const extra = {};
      if (typeof x.objeto === 'string' && x.objeto) {
        const obj = datos.idObj(x.objeto);
        if (obj > 0 && datos.equipablesSet?.has(obj)) extra.objeto = x.objeto;
        else avisos.push(`${enMapa}: ${datos.nombreEspecie(x.especie)} no puede llevar ${x.objeto}; se quitó.`);
      }
      if (esEntero(x.naturaleza, 0, 24)) extra.naturaleza = x.naturaleza;
      if (esEntero(x.habilidad, 0, 2) && datos.especie(x.especie).h?.[x.habilidad] > 0) extra.habilidad = x.habilidad;
      if (TRUCOS_SET.includes(x.truco)) extra.truco = x.truco;
      if (typeof x.tera === 'string' && TIPOS.indexOf(x.tera) >= 0 && TIPOS.indexOf(x.tera) !== T.MISTERIO) extra.tera = x.tera; // "Volador"
      equipo.push({ especie: x.especie, nivel: x.nivel, ...(movs.length ? { movs } : {}), ...extra });
    }
    if (!equipo.length) {
      avisos.push(estricto ? `${enMapa}: no tiene equipo; no sale en el juego.` : `${enMapa}: todavía no tiene equipo (no sale en el juego hasta que tenga).`);
      if (estricto) continue;
    }
    const lider = t.tipo === 'lider', liga = t.tipo === 'liga';
    const mov = t.mov === 'mirar' || (t.mov === 'pasear' && !lider && !liga) ? t.mov : 'quieto';
    const dir = esEntero(t.dir, 1, 4) ? t.dir : 1;
    const dirs = mov !== 'quieto' ? [...new Set((Array.isArray(t.dirs) ? t.dirs : []).filter((d) => esEntero(d, 1, 4)))] : [];
    const e = {
      ...(esEntero(t.foto, 0, 1023) ? { foto: t.foto } : {}),
      ...(esEntero(t.entrenadorRom, 1, 65535) ? { entrenadorRom: t.entrenadorRom } : {}),
      clave: t.clave, tipo: lider ? 'lider' : liga ? 'liga' : 'ruta', mapa: m.id, x: t.x, y: t.y, s, ...(fila >= 0 ? { g } : {}), dir, mov,
      ...(mov !== 'quieto' ? { dirs: dirs.length >= 2 ? dirs : [1, 2, 3, 4] } : {}),
      ...(mov === 'pasear' ? { rx: esEntero(t.rx,0,15) ? t.rx : 0, ry: esEntero(t.ry,0,15) ? t.ry : 0 } : {}),
      ...movimientoFijo(t, mov),
      ...parejaDe(t, m, sprites),
      ...(releva.length ? { releva } : {}),
      // en qué parte de la historia de la región está (pasos, "e:<escena>" o "t:<clave>"; ver servidor/historias.mjs)
      ...Object.fromEntries(['desde', 'fin'].filter((k) => typeof t[k] === 'string' && MOMENTO.test(t[k])).map((k) => [k, t[k]])),
      ...(esEntero(t.eventoRom, 0, 255) ? { eventoRom: t.eventoRom } : {}), ...(t.enPuerta === true ? { enPuerta: true } : {}), ...(t.enPared === true ? { enPared: true } : {}),
      ...(t.alerta === true && !lider && !liga ? { alerta: true } : {}), // te ve por cualquier lado y se voltea
      vista: esEntero(t.vista, 0, VISTA_MAX) ? t.vista : lider || liga ? 0 : 4,
      nombre: limpiarTexto(typeof t.nombre === 'string' ? t.nombre : '', LARGO_NOMBRE) || (lider ? 'LÍDER' : liga ? 'ALTO MANDO' : 'ENTRENADOR'),
      estilo: ESTILOS_PROYECTO.includes(t.estilo) ? t.estilo : lider || liga ? 'gimnasio' : 'entrenador',
      reto: textos(t.reto, ['¡A pelear!']),
      vencido: textos(t.vencido, ['¡Qué fuerte eres!']),
      ...(textos(t.despues, null) ? { despues: textos(t.despues, null) } : {}), // si le vuelves a hablar
      equipo,
    };
    if (lider) {
      e.medalla = limpiarTexto(typeof t.medalla === 'string' ? t.medalla : '', LARGO_MEDALLA) || 'MEDALLA';
      e.requiere = esEntero(t.requiere, 0, 50) ? t.requiere : 0;
      if (typeof t.medallaTras === 'string' && MOMENTO.test(t.medallaTras)) e.medallaTras = t.medallaTras; // no la da al ganarle, sino después de eso (BLANCA, que llora; DÉBORA, que no lo acepta)
    }
    // lo que te da al ganarle (un líder, además de la medalla): { antes: [textos], da: [["Assault Vest", 1]], luego: [textos] }
    const da = (Array.isArray(t.premio?.da) ? t.premio.da : []).filter((q) => Array.isArray(q) && datos?.idObj?.(q[0]) > 0 && esEntero(q[1], 1, 99)).slice(0, 5);
    if (da.length && e.eventoRom !== undefined) e.premio = { antes: textos(t.premio.antes, []), da: da.map(([n, k]) => [n, k]), luego: textos(t.premio.luego, []) };
    if (liga) { // Alto Mando y campeón: piden medallas y a los de antes; al ganarles te llevan a la sala siguiente
      e.requiere = esEntero(t.requiere, 0, 50) ? t.requiere : 0;
      const antes = (Array.isArray(t.antes) ? t.antes : []).filter((k) => typeof k === 'string' && CLAVE_PROYECTO.test(k)).slice(0, MAX_ANTES);
      if (antes.length) e.antes = [...new Set(antes)];
      for (const k of ['luego', 'salida']) {
        if (t[k] === undefined) continue;
        const l = limpiarLugar(t[k], mapa);
        if (l) e[k] = l; else avisos.push(`${enMapa}: el lugar "${k}" no es suelo de un mapa que exista; se quitó.`);
      }
      if (t.campeon === true) e.campeon = true;
    }
    claves.add(e.clave);
    ya.add(`${e.x},${e.y}`);
    puestos.set(m.id, ya);
    r.entrenadores.push(e);
  }
  // que no pase del límite de NPCs por mapa (los transportes también cuentan; ver abajo)
  const porMapa = new Map();
  r.entrenadores = r.entrenadores.filter((e) => {
    const k = (porMapa.get(e.mapa) ?? mapa(e.mapa).npcs.length) + 1;
    if (k > MAX_NPCS) { avisos.push(`"${e.nombre}": ya no caben más NPCs en ${mapa(e.mapa).nombre}; se quitó.`); return false; }
    porMapa.set(e.mapa, k);
    return true;
  });
  const medallas = r.entrenadores.filter((e) => e.tipo === 'lider').map((e) => e.medalla);
  if (new Set(medallas).size !== medallas.length) avisos.push('Hay líderes que dan la misma medalla: cuenta como una sola.');
  // a quién hay que ganarle antes: solo claves que existen
  for (const e of r.entrenadores) {
    if (!e.antes) continue;
    const buenas = e.antes.filter((k) => k !== e.clave && claves.has(k));
    if (buenas.length < e.antes.length) avisos.push(`"${e.nombre}": pide ganarle antes a alguien que no está en el proyecto; se quitó eso.`);
    if (buenas.length) e.antes = buenas; else delete e.antes;
  }
  // las MO: cuántas medallas pide cada una (sin número, ninguna)
  if (p.mo && typeof p.mo === 'object' && !Array.isArray(p.mo)) {
    const mo = {};
    for (const k of MOS) if (esEntero(p.mo[k], 0, 50)) mo[k] = p.mo[k];
    r.mo = mo;
  }
  // quien te lleva a otro lado (barquero, teleférico, el guardia de la liga): se le habla y, si tienes las medallas,
  // te lleva a `destino`
  const transportes = [...(Array.isArray(p.transportes) ? p.transportes : []), ...deBarcos(p.barcos, sprites)];
  for (const t of transportes.slice(0, MAX_TRANSPORTES)) {
    if (!t || typeof t !== 'object') continue;
    const m = typeof t.mapa === 'string' ? mapa(t.mapa) : null;
    const quien = `${typeof t.nombre === 'string' && t.nombre.trim() ? `"${t.nombre.trim().slice(0, LARGO_NOMBRE)}"` : 'Un transporte'}${m ? ` (${m.nombre}, ${t.x},${t.y})` : ''}`;
    if (!m) { avisos.push(`${quien}: el mapa ${t.mapa} no existe; se quitó.`); continue; }
    if (typeof t.clave !== 'string' || !CLAVE_PROYECTO.test(t.clave) || claves.has(t.clave)) { avisos.push(`${quien}: clave inválida o repetida; se quitó.`); continue; }
    const ocultosAqui = new Set(r.ocultos[m.id] || []);
    const ya = puestos.get(m.id) ?? new Set();
    const ocupada = (x, y) => ya.has(`${x},${y}`) || m.npcs.some((n, i) => n && !ocultosAqui.has(i) && n.x === x && n.y === y);
    // con: es otro destino de ese transporte (el mismo barquero pregunta a dónde); no pone a nadie más en el mapa
    const con = typeof t.con === 'string' ? (r.transportes ?? []).find((q) => q.clave === t.con && q.mapa === m.id && !q.con) : null;
    if (t.con !== undefined && !con) { avisos.push(`${quien}: no está el transporte ${t.con}; se quitó.`); continue; }
    if (!con && !casillaLibre(m, t.x, t.y, ocupada)) { avisos.push(`${quien}: ahí no se puede parar nadie; se quitó.`); continue; }
    if (!esEntero(t.s, 0, sprites.length - 1)) { avisos.push(`${quien}: sprite inválido; se quitó.`); continue; }
    const destino = limpiarLugar(t.destino, mapa);
    if (!destino) { avisos.push(`${quien}: su destino no es suelo de un mapa que exista; se quitó.`); continue; }
    const k = (porMapa.get(m.id) ?? m.npcs.length) + (con ? 0 : 1);
    if (k > MAX_NPCS) { avisos.push(`${quien}: ya no caben más NPCs en ${m.nombre}; se quitó.`); continue; }
    porMapa.set(m.id, k);
    claves.add(t.clave);
    ya.add(`${t.x},${t.y}`);
    puestos.set(m.id, ya);
    (r.transportes ??= []).push({
      clave: t.clave, mapa: m.id, x: con ? con.x : t.x, y: con ? con.y : t.y, s: t.s, dir: esEntero(t.dir, 1, 4) ? t.dir : 1,
      nombre: limpiarTexto(typeof t.nombre === 'string' ? t.nombre : '', LARGO_NOMBRE) || 'GUÍA',
      textos: textos(t.textos, ['¿Te llevo?']), destino, requiere: esEntero(t.requiere, 0, 50) ? t.requiere : 0,
      ...(typeof t.falta === 'string' && t.falta.trim() ? { falta: limpiarTexto(t.falta, LARGO_TEXTO) } : {}),
      ...(con ? { con: con.clave } : {}), ...(typeof t.opcion === 'string' && t.opcion.trim() ? { opcion: limpiarTexto(t.opcion, LARGO_NOMBRE) } : {}),
      ...(esEntero(t.eventoRom, 0, 255) ? { eventoRom: t.eventoRom } : {}), // (quien hace de él en la ROM: no se pone dos veces)
      ...(t.soloCampeones === true ? { soloCampeones: true } : {}), // (el barco a la Isla Coliseo: solo quien ganó la liga)
      // (hasta ese momento de la historia no te lleva, y lo que dice mientras; ver Historia.viajeCerrado)
      ...(typeof t.abre === 'string' && MOMENTO.test(t.abre) ? { abre: t.abre, ...(t.cierre ? { cierre: textos(t.cierre, []) } : {}) } : {}),
    });
  }
  // la liga: sus salas (si te desconectas ahí, vuelves a `salida`)
  if (p.liga && typeof p.liga === 'object') {
    const salas = (Array.isArray(p.liga.salas) ? p.liga.salas : []).filter((id) => typeof id === 'string' && mapa(id));
    const salida = limpiarLugar(p.liga.salida, mapa);
    if (salas.length && salida) r.liga = { salas: [...new Set(salas)], salida };
    else avisos.push('La liga necesita sus salas y una salida que sea suelo; se quitó.');
  }
  return { proyecto: r, avisos };
}

// La fila de la hoja de un sprite por su graphicsId (la que ya decía, si es la suya)
const filaDe = (sprites, g, s) => (g === null ? -1 : sprites[s]?.g === g ? s : sprites.findIndex((q) => q?.g === g));

// Una pareja que pelea en dobles (trainerbattle_double): los dos retan con el mismo equipo y se les gana a la vez.
// doble: true, faltan: lo que dicen si no traes dos Pokémon, pareja: { x, y, s, dir, reto, vencido } el otro
function parejaDe(t, m, sprites) {
  if (t.doble !== true || !Array.isArray(t.equipo) || t.equipo.length < 2) return {};
  const p = t.pareja, dicen = (v) => (Array.isArray(v) ? v.map((x) => limpiarTexto(String(x), 400)).filter(Boolean).slice(0, 12) : []);
  const g = esEntero(p?.g, 0, 0xFFFF) ? p.g : null, fila = filaDe(sprites, g, p?.s);
  const otro = p && esEntero(p.x, 0, m.ancho - 1) && esEntero(p.y, 0, m.alto - 1) && (fila >= 0 || esEntero(p.s, 0, 4095))
    ? { x: p.x, y: p.y, s: fila >= 0 ? fila : p.s, ...(fila >= 0 ? { g } : {}), dir: esEntero(p.dir, 1, 4) ? p.dir : 1, reto: dicen(p.reto), vencido: dicen(p.vencido) } : null;
  return { doble: true, ...(typeof t.faltan === 'string' && t.faltan ? { faltan: limpiarTexto(t.faltan, 400) } : {}), ...(otro?.reto.length && otro.vencido.length ? { pareja: otro } : {}) };
}

// Lo que la ROM hace con algunos (ver detalleMovimiento en herramientas/npcs.mjs y servidor/npcs.mjs): recorrido fijo,
// girar en redondo, copiar tus pasos, trotar en su sitio o esconderse disfrazado
const FIJOS = ['recorrido', 'vueltas', 'imita', 'hierba', 'trote', 'disfraz'];
export function movimientoFijo(t, mov) {
  const r = {};
  if (mov === 'pasear' && Array.isArray(t.recorrido) && [2, 4].includes(t.recorrido.length) && t.recorrido.every((d) => esEntero(d, 1, 4))) r.recorrido = [...t.recorrido];
  if (mov === 'mirar' && [1, -1].includes(t.vueltas)) r.vueltas = t.vueltas;
  if (mov === 'quieto') {
    if (['igual', 'contra', 'izquierda', 'derecha'].includes(t.imita)) { r.imita = t.imita; if (t.hierba === true) r.hierba = true; }
    if ([4, 8, 16, 32].includes(t.trote)) r.trote = t.trote;
    if (['arbol', 'monte', 'ceniza'].includes(t.disfraz)) r.disfraz = t.disfraz;
  }
  return r;
}

// El NPC del mapa para un entrenador del proyecto (lo que usan servidor/npcs.mjs, entrenadores.mjs y el navegador)
export function npcDe(m, e) {
  const el = celda(m, e.x, e.y) & 15;
  return {
    x: e.x, y: e.y, e: el === 15 ? 0 : el, s: e.s, mov: e.mov, dir: e.dir, ...(e.dirs ? { dirs: e.dirs } : {}),
    ...(e.mov === 'pasear' ? { rx: e.rx, ry: e.ry } : {}),
    ...(e.alerta ? { alerta: true } : {}),
    ...Object.fromEntries(FIJOS.filter((k) => e[k] !== undefined).map((k) => [k, e[k]])),
    ...(Number.isInteger(e.foto) ? { foto: e.foto } : {}),
    textos: e.reto, ruta: e.clave, ...(e.entrenadorRom ? { tr: e.entrenadorRom } : {}), entrenador: true, nombre: e.nombre, vista: e.vista, estilo: e.estilo, vencido: e.vencido, ...(e.despues ? { despues: e.despues } : {}),
    ...(e.desde ? { desde: e.desde } : {}), ...(e.fin ? { fin: e.fin } : {}), ...(e.eventoRom !== undefined ? { rom: e.eventoRom } : {}),
    equipo: { sets: e.equipo.map((s) => ({ ...s })) },
    cuantos: e.equipo.length, proyecto: true, ...(e.doble ? { doble: true, ...(e.faltan ? { faltan: e.faltan } : {}) } : {}),
    // qué tan fuerte es (IVs, EVs y mochila): los líderes por su gimnasio, la liga y su campeón más
    ...(e.tipo === 'lider' ? { fuerza: Math.min(8, e.requiere + 1) } : e.tipo === 'liga' ? { fuerza: e.campeon ? 10 : 9 } : {}),
    ...(e.premio ? { premio: { ...e.premio, i: e.eventoRom } } : {}),
    ...(e.tipo === 'lider' ? { lider: true, medalla: e.medalla, requiere: e.requiere, ...(e.medallaTras ? { medallaTras: e.medallaTras } : {}) } : {}),
    ...(e.tipo === 'liga' ? {
      liga: true, requiere: e.requiere, ...(e.antes ? { antes: e.antes } : {}), ...(e.luego ? { luego: e.luego } : {}),
      ...(e.salida ? { salida: e.salida } : {}), ...(e.campeon ? { campeon: true } : {}),
    } : {}),
  };
}

// El NPC de quien te lleva a otro lado
export function npcTransporte(m, t, otros = []) {
  const el = celda(m, t.x, t.y) & 15;
  return {
    x: t.x, y: t.y, e: el === 15 ? 0 : el, s: t.s, mov: 'quieto', dir: t.dir, textos: t.textos, nombre: t.nombre,
    transporte: t.destino, requiere: t.requiere, ...(t.falta ? { falta: t.falta } : {}), ...(t.soloCampeones ? { soloCampeones: true } : {}),
    clave: t.clave, proyecto: true, ...(t.opcion ? { opcion: t.opcion } : {}), ...(t.abre ? { abre: t.abre, ...(t.cierre ? { cierre: t.cierre } : {}) } : {}),
    ...(otros.length ? { destinos: otros.map((o) => npcTransporte(m, o)) } : {}), // a dónde más te lleva (los que dicen `con`)
  };
}

// Aplica un proyecto (ya revisado) a los mapas tal como se leyeron del disco: oculta NPCs de la ROM y añade los
// entrenadores al final de cada mapa. Devuelve los ids de los mapas que cambiaron.
export function aplicarProyecto(porId, proyecto) {
  const cambiados = new Set();
  for (const [id, lista] of Object.entries(proyecto.ocultos || {})) {
    const m = porId.get(id);
    if (!m) continue;
    for (const i of lista) if (m.npcs?.[i]) { m.npcs[i] = null; cambiados.add(id); }
  }
  for (const e of proyecto.entrenadores || []) {
    const m = porId.get(e.mapa);
    if (!m || !e.equipo?.length) continue;
    if (!Array.isArray(m.npcs)) m.npcs = [];
    m.npcs.push(npcDe(m, e));
    if (e.pareja) m.npcs.push(npcDe(m, { ...e, ...e.pareja }));
    cambiados.add(e.mapa);
  }
  for (const t of proyecto.transportes || []) {
    const m = porId.get(t.mapa);
    if (!m || t.con) continue;
    if (!Array.isArray(m.npcs)) m.npcs = [];
    m.npcs.push(npcTransporte(m, t, proyecto.transportes.filter((o) => o.con === t.clave)));
    cambiados.add(t.mapa);
  }
  return cambiados;
}

// Para el servidor: lee y revisa un proyecto contra los mapas (crudos, como se leyeron del disco) y lo aplica.
// Devuelve { proyecto, avisos, mapasJson: Map(id -> texto del mapa ya cambiado, para mandarlo al navegador) }
export function cargarProyecto(crudo, { mapas, datos, sprites }) {
  const porId = new Map(mapas.map((m) => [m.id, m]));
  const preparados = new Map();
  const mapa = (id) => {
    const m = porId.get(id);
    if (!m) return null;
    if (!preparados.has(id)) preparados.set(id, prepararMapa(structuredClone(m)));
    return preparados.get(id);
  };
  const { proyecto, avisos } = limpiarProyecto(crudo, { mapa, datos, sprites });
  const cambiados = aplicarProyecto(porId, proyecto);
  const mapasJson = new Map([...cambiados].map((id) => [id, JSON.stringify(porId.get(id))]));
  return { proyecto, avisos, mapasJson };
}
