// Las historias de las regiones de la ROM (Kanto, Johto, Hoenn) que tienen una: historia/<región>.json (por
// ejemplo historia/hoenn.json, el guion de historia/hoenn.md). Corren con el mismo motor que la de Mayab
// (servidor/historia.mjs) sobre los mapas de la ROM y el proyecto de su región: sus líderes, su liga, sus MO y sus
// transportes siguen siendo los del proyecto (servidor/entrenadores.mjs) y la historia solo escucha sus medallas.
//
// Aquí se lee y se revisa el archivo y se pone a sus personajes en los mapas (como NPCs con `actor`, al final de la
// lista de cada mapa, después de los del proyecto). Lo que no cuadra se quita con un aviso.
//
// El archivo: { version, region, nombre, primera (la página de iniciales que sale primero), regalos ({ "1":
// ["HM01"] }: lo que da cada medalla), cerrados ({ mapa: capítulo } o { mapa: { cap?, paso?, cierra?, aviso? } }: el mapa no
// se abre hasta ese capítulo y/o hasta hacer ese paso, y se cierra al hacer `cierra`; aviso es lo que se dice al querer entrar), ocultar ({ mapa: [número de NPC de la ROM] }),
// puntos ({ casa: { mapa, x, y, dir } }), fin, actores ({ id: { nombre, mapa, x, y, dir, s, mov?, charla, ver?,
// fin? } }; en vez de s: g, el sprite de la ROM por su graphicsId (el que tenga en datos/npcs.png), o pk: una especie,
// que se dibuja con su icono, como los legendarios que la ROM no trae caminando; cadena: true le pone grilletes), equipos y capitulos (como en historia/guion.json; además, un paso puede ser { gimnasio: n }: se cumple
// al tener n medallas del proyecto, y { da: ["Poké Ball", ["Potion", 3]] }: objetos que te dan al hacerlo) y climas
// ([{ lugares?: [lugar], mapas?: [id], clima: "tormenta", caps?: [desde, hasta], desde?: paso, hasta?: paso }]: el clima
// que la historia pone en esos mapas mientras toca; ver Historia.climas y publico/clima.js), paradas ({ id: { nombre,
// red, llegada: { mapa, x, y, dir }, cap, abierta? } }: un transporte como los colectivos de Mayab; quien te lleva es el
// actor "parada-<id>" y te deja en `llegada`, solo a los lugares que ya visitaste), transporte ({ red: { saludo,
// antes, nada } }: lo que dice) y viajes ([{ mapa, a, abre: paso, textos: [{ hasta?: paso, texto: [...] }] }]: el
// transporte del proyecto que está en `mapa` y lleva a `a` no te lleva hasta que hagas el paso `abre` (como el
// barquero sin sus llaves); dice el primer texto cuyo `hasta` todavía no haces). Un paso { viaje: { mapa, a } } se
// cumple al hablarle a ese transporte (darle las llaves) y luego te ofrece el viaje. Un { encuentro } con vencer: true
// se gana también debilitándolo (no solo atrapándolo); con estilo: null suena la música de los salvajes.
//
// La gente de la ROM que cambia con la historia (dónde está, qué dice, si ya se fue) viene aparte, de datos/gente.json
// (herramientas/gente.mjs): son actores como los de aquí con `gente: true`, y mandan los escritos a mano.
import fs from 'node:fs';
import path from 'node:path';
import { celda, puedePisar, esAgua, prepararMapa, DIRECCIONES } from '../publico/reglas.js';
import { casillaLibre, movimientoFijo } from './proyectos.mjs';

export const VERSION_HISTORIA_REGION = 1;
const ID = /^[a-z0-9-]{1,40}$/;
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const MAX_SPRITE = 1023; // las filas de datos/npcs.png

// El lugar de un mapa de la ROM por su nombre ("Ciudad Petalia" -> "ciudad-petalia"): los interiores se llaman como
// su pueblo, así que un Centro Pokémon es del pueblo donde está
export function lugarDe(nombre) {
  const l = String(nombre ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return l || null;
}

// La gente de la ROM de esa región (datos/gente.json): los que dependen de pasos o escenas que ya no existen (datos de otra
// versión) se quedan fuera
function genteDe(crudo, dirDatos) {
  let l = null;
  if (dirDatos) try { l = JSON.parse(fs.readFileSync(path.join(dirDatos, 'gente.json'), 'utf8')).regiones?.[crudo.region]?.actores; } catch { /* no se ha sacado */ }
  if (!l || typeof l !== 'object') return {};
  const hay = new Set([...crudo.capitulos.flatMap((c) => (c?.pasos ?? []).map((p) => p?.id)), ...(crudo.escenas ?? []).flatMap((e) => (e?.id ? [`e:${e.id}`, `e:${e.grupo ?? e.id}`] : []))]);
  const bien = (v) => typeof v !== 'string' || v.split('|').some((k) => hay.has(k));
  return Object.fromEntries(Object.entries(l).filter(([id, a]) => a && !crudo.actores?.[id] && bien(a.desde) && bien(a.fin)).map(([id, a]) => [id, { ...a, gente: true }]));
}

// La historia de una región para el motor (new Historia(juego, esto, datos)): { guion, mayab, sitios, iniciales,
// region, actores, ocultar }. crudo: el JSON de historia/<región>.json; proyecto: el id del proyecto de la región;
// dirDatos: datos/ (para las páginas de iniciales de Quetzal, si están).
export function cargarHistoriaRegion(crudo, { proyecto, dirDatos = null, datos = null }) {
  if (!crudo || typeof crudo !== 'object' || !Array.isArray(crudo.capitulos)) throw new Error('no tiene capítulos');
  if (crudo.version !== VERSION_HISTORIA_REGION) throw new Error(`es de otra versión (${crudo.version})`);
  let iniciales = [];
  if (dirDatos) {
    try { iniciales = JSON.parse(fs.readFileSync(path.join(dirDatos, 'interfaz', 'iniciales.json'), 'utf8')).grupos ?? []; } catch { /* sin la pantalla */ }
  }
  // los sprites de datos/npcs.png por su graphicsId de la ROM (indice.json): así un actor no depende del orden de la hoja
  const porG = new Map();
  if (dirDatos) {
    try { (JSON.parse(fs.readFileSync(path.join(dirDatos, 'indice.json'), 'utf8')).npcs ?? []).forEach((s, k) => { if (Number.isInteger(s?.g) && !porG.has(s.g)) porG.set(s.g, k); }); } catch { /* sin índice */ }
  }
  const especie = (n) => (datos && typeof n === 'string' ? datos.especies.findIndex((e) => e?.sel && e.n === n) : -1);
  // Pausar un evento regional también retira sus actores y colisiones, sin tocar las partidas.
  const pausados = new Set(Array.isArray(crudo.gruposPausados) ? crudo.gruposPausados : []);
  const escenas = Array.isArray(crudo.escenas) ? crudo.escenas : [];
  const apartados = new Set(escenas.filter(e => pausados.has(e?.grupo)).map(e => e.actor));
  const actores = {};
  for (const [id, a0] of Object.entries({ ...crudo.actores, ...genteDe(crudo, dirDatos) })) {
    if (apartados.has(id) || !ID.test(id) || !a0 || typeof a0 !== 'object') continue;
    const a = { ...a0 };
    if (esEntero(a.g, 0, 0xFFFF) && porG.has(a.g)) a.s = porG.get(a.g);
    if (typeof a.pk === 'string') { const sp = especie(a.pk); a.pk = sp > 0 ? sp : null; }
    if (a.pk && !esEntero(a.s, 0, MAX_SPRITE)) a.s = 0;
    if (a.invisible === true && !esEntero(a.s, 0, MAX_SPRITE)) a.s = 0; // no se dibuja
    actores[id] = a;
  }
  const regalos = {};
  for (const [n, l] of Object.entries(crudo.regalos ?? {})) if (esEntero(Number(n), 1, 8) && Array.isArray(l)) regalos[Number(n)] = l.filter((o) => typeof o === 'string');
  const cerrados = {};
  for (const [m, c] of Object.entries(crudo.cerrados ?? {})) {
    if (esEntero(c, 0, 99)) cerrados[m] = { cap: c };
    else if (c && typeof c === 'object' && (esEntero(c.cap, 0, 99) || typeof c.paso === 'string' || typeof c.cierra === 'string')) {
      cerrados[m] = {
        ...(esEntero(c.cap, 0, 99) ? { cap: c.cap } : {}), ...(typeof c.paso === 'string' ? { paso: c.paso } : {}),
        ...(typeof c.cierra === 'string' ? { cierra: c.cierra } : {}), ...(typeof c.aviso === 'string' && c.aviso ? { aviso: c.aviso.slice(0, 300) } : {}),
      };
    }
  }
  const viajes = (Array.isArray(crudo.viajes) ? crudo.viajes : [])
    .filter((v) => v && typeof v.mapa === 'string' && typeof v.a === 'string' && typeof v.abre === 'string')
    .map((v) => ({
      mapa: v.mapa, a: v.a, abre: v.abre,
      textos: (Array.isArray(v.textos) ? v.textos : []).filter((t) => t && Array.isArray(t.texto))
        .map((t) => ({ hasta: typeof t.hasta === 'string' ? t.hasta : null, texto: t.texto.filter((x) => typeof x === 'string') })),
    }));
  let cinematicas = null; // las escenas de la ROM (herramientas/cinematicas.mjs); sin ellas, todo es texto
  if (dirDatos) {
    try { cinematicas = JSON.parse(fs.readFileSync(path.join(dirDatos, 'cinematicas.json'), 'utf8')); } catch { /* no se han sacado */ }
  }
  return {
    guion: { variantesLiga: crudo.variantesLiga ?? {}, fin: crudo.fin ?? {}, aparte: (Array.isArray(crudo.aparte) ? crudo.aparte : []).filter((a) => typeof a?.desde === 'string' && typeof a.hasta === 'string' && typeof a.objetivo === 'string'), transporte: crudo.transporte && typeof crudo.transporte === 'object' ? crudo.transporte : {}, actores, equipos: crudo.equipos ?? {}, capitulos: crudo.capitulos, climas: Array.isArray(crudo.climas) ? crudo.climas : [] },
    mayab: {},
    sitios: { actores: {}, paradas: {}, puntos: {} },
    iniciales,
    region: { proyecto, campana: crudo.campana, equivalencias: crudo.equivalencias, id: typeof crudo.region === 'string' ? crudo.region : null, nombre: typeof crudo.nombre === 'string' ? crudo.nombre : proyecto, primera: crudo.primera ?? null, regalos, cerrados, viajes, cinematicas, escenas: escenas.filter(e => !pausados.has(e?.grupo)), viajesCine: crudo.viajesCine ?? {} },
    puntos: crudo.puntos ?? {},
    turnos: crudo.turnos && typeof crudo.turnos === 'object' ? crudo.turnos : {},
    paradas: crudo.paradas && typeof crudo.paradas === 'object' ? crudo.paradas : {},
    ocultar: crudo.ocultar ?? {},
    retiradas: crudo.retiradas ?? {},
    propios: crudo.propios && typeof crudo.propios === 'object' ? crudo.propios : {},
  };
}

// Pone a los personajes de la historia h (cargarHistoriaRegion) en los mapas tal como se leyeron del disco (ya con los
// del proyecto) y llena h.sitios (dónde quedó cada uno y los puntos a donde te lleva la historia). Oculta los NPCs de
// la ROM de `ocultar` (los que dirían otra historia). Devuelve { cambiados: Set de ids de mapa, avisos }.
export function ponerActores(mapas, h) {
  const porId = mapas instanceof Map ? mapas : new Map(mapas.map((m) => [m.id, m]));
  const cambiados = new Set(), avisos = [];
  const preparados = new Map();
  const preparado = (id) => {
    if (!porId.has(id)) return null;
    if (!preparados.has(id)) preparados.set(id, prepararMapa(structuredClone(porId.get(id))));
    return preparados.get(id);
  };
  for (const [id, lista] of Object.entries(h.ocultar)) {
    const m = porId.get(id);
    if (!m || !Array.isArray(lista)) { avisos.push(`ocultar: no hay mapa ${id}`); continue; }
    for (const i of lista) {
      if (!Number.isInteger(i) || !m.npcs?.[i]) { avisos.push(`ocultar: en ${id} no hay NPC ${i}`); continue; }
      if (m.npcs[i].ruta || m.npcs[i].transporte) { avisos.push(`ocultar: ${id} #${i} es del proyecto`); continue; }
      m.npcs[i] = null;
      cambiados.add(id);
    }
  }
  // un NPC del proyecto (por su `ruta` o `clave`) que solo está en cierta parte de la historia: { "auto-gim-5": { desde, fin } }
  for (const m of porId.values()) {
    for (const n of m.npcs ?? []) {
      const id = n?.ruta ?? n?.clave, t = id && !n.actor ? h.turnos?.[id] ?? (n.desde || n.fin ? n : null) : null;
      if (!t || typeof t !== 'object') continue;
      n.actor = `turno-${id}`;
      h.guion.actores[n.actor] = { mapa: m.id, x: n.x, y: n.y, ...(typeof t.desde === 'string' ? { desde: t.desde } : {}), ...(typeof t.fin === 'string' ? { fin: t.fin } : {}), entrenador: true };
      h.sitios.actores[n.actor] = { mapa: m.id, x: n.x, y: n.y };
      cambiados.add(m.id);
    }
  }
  // Gente (o rocas) del mapa que sale o se va según tu historia: propios { "<mapa>#<su número en la ROM>": { desde?, fin? } }
  for (const [k, t] of Object.entries(h.propios ?? {})) {
    const [id, i] = k.split('#'), m = porId.get(id), n = (m?.npcs ?? []).find((q) => q?.i === Number(i) && !q.actor);
    if (!n) { avisos.push(`propio ${k}: no está en el mapa`); continue; }
    n.actor = `propio-${id.replace('.', '-')}-${i}`;
    h.guion.actores[n.actor] = { mapa: id, x: n.x, y: n.y, eventoRom: Number(i), propio: true, ...(t.releva ? { releva: t.releva } : {}), ...(t.barrera === true ? { barrera: true } : {}), ...(typeof t.desde === 'string' ? { desde: t.desde } : {}), ...(typeof t.fin === 'string' ? { fin: t.fin } : {}) };
    h.sitios.actores[n.actor] = { mapa: id, x: n.x, y: n.y };
    cambiados.add(id);
  }
  // (en la casilla de uno que se va cuando este sale, o que sale cuando este se va, sí cabe; `releva`: la de esos otros, sale cuando no están)
  const alguno = (a, b) => typeof a === 'string' && typeof b === 'string' && a.split('|').some((x) => b.split('|').includes(x));
  const seTurnan = (a, b) => Boolean(a && b && (alguno(a.fin, b.desde) || alguno(b.fin, a.desde)));
  const ocupada = (m, a) => (x, y) => (m.npcs ?? []).some((n) => n && n.x === x && n.y === y && !seTurnan(a, h.guion.actores[n.actor]) && !(a?.releva && [a.releva].flat().includes(n.actor)));
  for (const [id, a] of Object.entries(h.guion.actores)) {
    if ((a.entrenador || a.propio) && h.sitios.actores[id]) continue; // ya está: es del proyecto (o de la ROM)
    if (a.soloTexto && h.region?.cinematicas) continue; // sale en su escena
    const m = porId.get(a.mapa), pm = preparado(a.mapa);
    if (!m) { avisos.push(`${id}: no hay mapa ${a.mapa}`); continue; }
    if (!esEntero(a.s, 0, MAX_SPRITE)) { avisos.push(`${id}: le falta su sprite (s)`); continue; }
    const gente = a.gente === true; // de la ROM: está donde ella lo pone (puede ser la casilla de otro que se turna con él)
    if (!esEntero(a.x, 0, m.ancho - 1) || !esEntero(a.y, 0, m.alto - 1) || (!gente && ((a.agua || a.mesa || a.invisible || a.fondo ? celda(pm, a.x, a.y) === null || ocupada(m, a)(a.x, a.y) : !casillaLibre(pm, a.x, a.y, ocupada(m, a)) || esAgua(pm, a.x, a.y))))) { // agua: puede flotar (o estar en un hueco); mesa: una carta o una POKé BALL encima; fondo: detrás de otros (el globo del Team Rocket), no se le habla
      avisos.push(`${id}: (${a.x},${a.y}) en ${m.nombre} (${m.id}) no es suelo libre`);
      continue;
    }
    // que se le pueda hablar: una casilla de al lado donde pararse
    if (!gente && !a.agua && !a.invisible && !a.fondo && !Object.values(DIRECCIONES).some(([dx, dy]) => puedePisar(pm, a.x + dx, a.y + dy, 0) && !ocupada(m)(a.x + dx, a.y + dy))) {
      avisos.push(`${id}: en (${a.x},${a.y}) de ${m.id} no hay por dónde hablarle`);
      continue;
    }
    const e = gente && esEntero(a.e, 0, 15) ? a.e : celda(pm, a.x, a.y) & 15;
    const mirar = a.mov === 'mirar', pasear = a.mov === 'pasear';
    if (!Array.isArray(m.npcs)) m.npcs = [];
    m.npcs.push({
      x: a.x, y: a.y, e: e === 15 ? 0 : e, s: a.s, mov: mirar ? 'mirar' : pasear ? 'pasear' : 'quieto', dir: esEntero(a.dir, 1, 4) ? a.dir : 1,
      ...(mirar || pasear ? { dirs: Array.isArray(a.dirs) ? a.dirs : [1, 2, 3, 4] } : {}), ...(pasear ? { rx: a.rx ?? 1, ry: a.ry ?? 1 } : {}), ...movimientoFijo(a, a.mov ?? 'quieto'), textos: [`${typeof a.nombre === 'string' ? a.nombre : '…'}: …`], actor: id, ...(a.rival ? { rival: true } : {}),
      ...(a.animacion ? { animacion: a.animacion, shiny: a.shiny === true } : {}),
      ...(esEntero(a.pk, 1, 4095) ? { pk: a.pk } : {}), ...(a.grito ? { grito: 1 } : {}), ...(a.cadena === true ? { cadena: true } : {}), ...(a.invisible === true ? { invisible: true } : {}), ...(esEntero(a.regalo, 1, 255) ? { regalo: a.regalo } : {}),
    });
    h.sitios.actores[id] = { mapa: m.id, x: a.x, y: a.y };
    cambiados.add(m.id);
  }
  // Los soldados ya son entrenadores del proyecto. Darles visibilidad por jugador
  // en su misma fila evita crear un segundo NPC y conserva las victorias guardadas.
  for (const [id, fin] of Object.entries(h.retiradas ?? {})) {
    const m = porId.get(id);
    if (!m) continue;
    for (const n of m.npcs ?? []) {
      if (!n?.ruta || !/^EQUIPO (AQUA|MAGMA) /.test(n.nombre)) continue;
      n.actor = 'soldado-' + n.ruta;
      h.guion.actores[n.actor] = { mapa:id, x:n.x, y:n.y, fin, entrenador:true };
      h.sitios.actores[n.actor] = { mapa:id, x:n.x, y:n.y };
      cambiados.add(id);
    }
  }
  for (const [id, p] of Object.entries(h.puntos)) {
    const pm = p && typeof p.mapa === 'string' ? preparado(p.mapa) : null;
    if (!pm || !esEntero(p.x, 0, pm.ancho - 1) || !esEntero(p.y, 0, pm.alto - 1) || !puedePisar(pm, p.x, p.y, 0)
      || (porId.get(p.mapa).npcs ?? []).some((n) => n && n.x === p.x && n.y === p.y)) {
      avisos.push(`punto ${id}: no es suelo libre`);
      continue;
    }
    h.sitios.puntos[id] = { mapa: p.mapa, x: p.x, y: p.y, dir: esEntero(p.dir, 1, 4) ? p.dir : 1 };
  }
  for (const [id, p] of Object.entries(h.paradas ?? {})) {
    const l = p?.llegada, pm = l && typeof l.mapa === 'string' ? preparado(l.mapa) : null;
    if (!ID.test(id) || !h.guion.actores[`parada-${id}`]) { avisos.push(`parada ${id}: falta su actor parada-${id}`); continue; }
    if (!pm || !esEntero(l.x, 0, pm.ancho - 1) || !esEntero(l.y, 0, pm.alto - 1) || !puedePisar(pm, l.x, l.y, 0)
      || (porId.get(l.mapa).npcs ?? []).some((n) => n && n.x === l.x && n.y === l.y)) {
      avisos.push(`parada ${id}: la llegada no es suelo libre`);
      continue;
    }
    const m = porId.get(l.mapa);
    h.sitios.paradas[id] = {
      nombre: typeof p.nombre === 'string' ? p.nombre.slice(0, 30) : m.nombre, red: typeof p.red === 'string' ? p.red : 'vuelo', lugar: lugarDe(m.nombre),
      mapa: l.mapa, x: l.x, y: l.y, dir: esEntero(l.dir, 1, 4) ? l.dir : 1, cap: esEntero(p.cap, 0, 99) ? p.cap : 0, abierta: p.abierta === true,
    };
  }
  return { cambiados, avisos };
}
