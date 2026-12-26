// Las historias de las regiones de la ROM (Kanto, Johto, Hoenn) que tienen una: historia/<región>.json (por
// ejemplo historia/hoenn.json, el guion de historia/hoenn.md). Corren con el mismo motor que la de Mayab
// (servidor/historia.mjs) sobre los mapas de la ROM y el proyecto de su región: sus líderes, su liga, sus MO y sus
// transportes siguen siendo los del proyecto (servidor/entrenadores.mjs) y la historia solo escucha sus medallas.
//
// Aquí se lee y se revisa el archivo y se pone a sus personajes en los mapas (como NPCs con `actor`, al final de la
// lista de cada mapa, después de los del proyecto). Lo que no cuadra se quita con un aviso.
//
// El archivo: { version, region, nombre, primera (la página de iniciales que sale primero), regalos ({ "1":
// ["HM01"] }: lo que da cada medalla), cerrados ({ mapa: capítulo } o { mapa: { cap?, paso?, aviso? } }: el mapa no
// se abre hasta ese capítulo y/o hasta hacer ese paso; aviso es lo que se dice al querer entrar), ocultar ({ mapa: [número de NPC de la ROM] }),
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
import fs from 'node:fs';
import path from 'node:path';
import { celda, puedePisar, esAgua, prepararMapa, DIRECCIONES } from '../publico/reglas.js';
import { casillaLibre } from './proyectos.mjs';

export const VERSION_HISTORIA_REGION = 1;
const ID = /^[a-z0-9-]{1,40}$/;
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

// El lugar de un mapa de la ROM por su nombre ("Ciudad Petalia" -> "ciudad-petalia"): los interiores se llaman como
// su pueblo, así que un Centro Pokémon es del pueblo donde está
export function lugarDe(nombre) {
  const l = String(nombre ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return l || null;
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
  const actores = {};
  for (const [id, a0] of Object.entries(crudo.actores ?? {})) {
    if (!ID.test(id) || !a0 || typeof a0 !== 'object') continue;
    const a = { ...a0 };
    if (esEntero(a.g, 0, 0xFFFF) && porG.has(a.g)) a.s = porG.get(a.g);
    if (typeof a.pk === 'string') { const sp = especie(a.pk); a.pk = sp > 0 ? sp : null; if (a.pk && !esEntero(a.s, 0, 255)) a.s = 0; }
    actores[id] = a;
  }
  const regalos = {};
  for (const [n, l] of Object.entries(crudo.regalos ?? {})) if (esEntero(Number(n), 1, 8) && Array.isArray(l)) regalos[Number(n)] = l.filter((o) => typeof o === 'string');
  const cerrados = {};
  for (const [m, c] of Object.entries(crudo.cerrados ?? {})) {
    if (esEntero(c, 0, 99)) cerrados[m] = { cap: c };
    else if (c && typeof c === 'object' && (esEntero(c.cap, 0, 99) || typeof c.paso === 'string')) {
      cerrados[m] = {
        ...(esEntero(c.cap, 0, 99) ? { cap: c.cap } : {}), ...(typeof c.paso === 'string' ? { paso: c.paso } : {}),
        ...(typeof c.aviso === 'string' && c.aviso ? { aviso: c.aviso.slice(0, 300) } : {}),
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
  return {
    guion: { variantesLiga: crudo.variantesLiga ?? {}, fin: crudo.fin ?? {}, transporte: crudo.transporte && typeof crudo.transporte === 'object' ? crudo.transporte : {}, actores, equipos: crudo.equipos ?? {}, capitulos: crudo.capitulos, climas: Array.isArray(crudo.climas) ? crudo.climas : [] },
    mayab: {},
    sitios: { actores: {}, paradas: {}, puntos: {} },
    iniciales,
    region: { proyecto, campana: crudo.campana, equivalencias: crudo.equivalencias, id: typeof crudo.region === 'string' ? crudo.region : null, nombre: typeof crudo.nombre === 'string' ? crudo.nombre : proyecto, primera: crudo.primera ?? null, regalos, cerrados, viajes },
    puntos: crudo.puntos ?? {},
    paradas: crudo.paradas && typeof crudo.paradas === 'object' ? crudo.paradas : {},
    ocultar: crudo.ocultar ?? {},
    retiradas: crudo.retiradas ?? {},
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
  const ocupada = (m) => (x, y) => (m.npcs ?? []).some((n) => n && n.x === x && n.y === y);
  for (const [id, a] of Object.entries(h.guion.actores)) {
    const m = porId.get(a.mapa), pm = preparado(a.mapa);
    if (!m) { avisos.push(`${id}: no hay mapa ${a.mapa}`); continue; }
    if (!esEntero(a.s, 0, 255)) { avisos.push(`${id}: le falta su sprite (s)`); continue; }
    if (!esEntero(a.x, 0, m.ancho - 1) || !esEntero(a.y, 0, m.alto - 1) || !casillaLibre(pm, a.x, a.y, ocupada(m)) || esAgua(pm, a.x, a.y)) {
      avisos.push(`${id}: (${a.x},${a.y}) en ${m.nombre} (${m.id}) no es suelo libre`);
      continue;
    }
    // que se le pueda hablar: una casilla de al lado donde pararse
    if (!Object.values(DIRECCIONES).some(([dx, dy]) => puedePisar(pm, a.x + dx, a.y + dy, 0) && !ocupada(m)(a.x + dx, a.y + dy))) {
      avisos.push(`${id}: en (${a.x},${a.y}) de ${m.id} no hay por dónde hablarle`);
      continue;
    }
    const e = celda(pm, a.x, a.y) & 15;
    const mirar = a.mov === 'mirar';
    if (!Array.isArray(m.npcs)) m.npcs = [];
    m.npcs.push({
      x: a.x, y: a.y, e: e === 15 ? 0 : e, s: a.s, mov: mirar ? 'mirar' : 'quieto', dir: esEntero(a.dir, 1, 4) ? a.dir : 1,
      ...(mirar ? { dirs: [1, 2, 3, 4] } : {}), textos: [`${typeof a.nombre === 'string' ? a.nombre : '…'}: …`], actor: id, ...(a.rival ? { rival: true } : {}),
      ...(a.animacion ? { animacion: a.animacion, shiny: a.shiny === true } : {}),
      ...(esEntero(a.pk, 1, 4095) ? { pk: a.pk } : {}), ...(a.cadena === true ? { cadena: true } : {}),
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
