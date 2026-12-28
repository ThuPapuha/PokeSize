// La gente de Kanto y Johto, como la pone la ROM: quién está en cada mapa, dónde, qué dice y qué da en cada momento de la
// historia (la línea del tiempo de linea.mjs). La ROM solo se lee. Escribe:
//   datos/mapas/<id>.json  npcs: los que están siempre igual (y las enfermeras, las tiendas y los obstáculos de las MO)
//   datos/gente.json       los que cambian con la historia, como personajes de historia/<región>.json (servidor/historias.mjs
//                          los junta con los escritos a mano, que mandan: mientras se ve uno con el mismo mapa y eventoRom,
//                          el de aquí no sale)
//   datos/npcs.png         los sprites que hagan falta, al final de la hoja
// Los que pelean no van aquí: son del proyecto (herramientas/entrenadoresRom.mjs).
//   node herramientas/gente.mjs <rom.gba> [--region kanto] [--datos <carpeta>] [--ver 37.58]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rom } from './rom.mjs';
import { buscarGrupos } from './mapas.mjs';
import { recorrer, leerMensaje } from './guiones.mjs';
import { movimiento, detalleMovimiento, OBSTACULOS, GFX_ENFERMERA, esPokemon, caraPokemon } from './npcs.mjs';
import { especiesPorGrafico } from './seguidores.mjs';
import { trazar, nombrar } from './cinematicas.mjs';
import { leerOficio } from './oficios.mjs';
import { cargarLinea, adelantables } from './linea.mjs';
import { leerRegalo, pideAlgo, textosLimpios as textosDe } from './hallazgos.mjs';
import { hojaConHistorias, graficosHistorias } from './spritesHistoria.mjs';

export const REGIONES_GENTE = ['kanto', 'johto'];
const BOLAS = new Set([59, 15006, 16142]), ARBOL = 60;
const VENCIDO = 0x500; // las banderas de a quién le ganaste
// Las banderas de quien no se ve nunca en el camino normal, que las lleva el código del juego y no los guiones: la gente que
// visita la región después de la Liga (`sp 773`), la del viaje en el tiempo de Johto, el triángulo de DEOXYS y el trío del
// TEAM ROCKET que aparece en una ciudad al azar (ese lo pone historia/johto.json)
const OCULTAS = new Set([11947, 4893, 4894, 4895, 4897, 5155, 5264, 5281, 5282, 5283, 5284, 5289, 5300]);
const LEGENDARIO = new Set([705, 709, 758]); // el special con que te hablan los legendarios (los pone historia/<región>.json)
const TENDEROS = new Set(['37.70#1']); // el de los billetes de barco: qué vende depende de una variable (servidor/mochila.mjs, BILLETES)
const TORRE = new Set(['36.124', '36.125', '37.0', '37.1', '37.2', '37.3', '37.4', '37.5']); // los pisos de la TORRE DESAFÍO: sus rivales los pone servidor/frente/desafio.mjs
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

// Un Map o un Set que apuntan lo que se les pregunta: así se sabe de qué depende un guion
class Mapa extends Map {
  constructor(de, leidas) { super(de); this.leidas = leidas; }
  get(k) { this.leidas?.add(k); return super.get(k); }
  has(k) { this.leidas?.add(k); return super.has(k); }
}
class Conjunto extends Set {
  constructor(de, leidas) { super(de); this.leidas = leidas; }
  has(k) { this.leidas?.add(k); return super.has(k); }
}

// Lo que se ve y se oye de alguien en un momento: { x, y, mov, g, tipo: 'gente' | 'pelea', textos, … }
function mirar(rom, linea, q, { nombre, clave, conEscena }) {
  const base = { x: q.x, y: q.y, mov: q.mov, g: q.g };
  if (!rom.esPtr(q.guion)) return { ...base, tipo: 'gente', textos: [] };
  const { vars, banderas } = q.estado, jugador = { x: q.x, y: q.y + 1, dir: 2 };
  const { ops } = trazar(rom, q.guion, { vars: new Map(vars), banderas: new Set(banderas), respuestas: [], jugador });
  const pelea = ops.find((o) => o[0] === 'pelea');
  if (pelea) return { ...base, tipo: 'pelea', id: pelea[1], clase: pelea[2], textos: textosDe(ops.slice(0, ops.indexOf(pelea)), nombre) };
  const pregunta = ops.some((o) => o[0] === 'r');
  const no = pregunta ? trazar(rom, q.guion, { vars: new Map(vars), banderas: new Set(banderas), respuestas: [0, 0, 0, 0], jugador }).ops : ops;
  const hace = ops.find((o) => ['poke', 'huevo', 'salvaje', 'viaje'].includes(o[0])), grito = esPokemon(q.g) && !conEscena && ops.some((o) => o[0] === 'grito');
  // (a quien da algo en su escena, mientras no le toca, se le oye lo de después)
  const corte = conEscena ? no.findLastIndex((o) => ['obj', 'poke'].includes(o[0])) + 1 : 0, sigue = textosDe(no.slice(corte), nombre);
  const regalo = hace ? null : leerOficio(rom, q.guion, nombre, { vars, banderas }) ?? (ops.some((o) => o[0] === 'obj') || pideAlgo(clave) ? leerRegalo(rom, q.guion, clave, nombre, { vars, banderas }) : null);
  return { ...base, tipo: 'gente', ...(grito ? { grito } : {}), textos: corte && sigue.length ? sigue : textosDe(no, nombre), ...(regalo ? { regalo } : {}), ...(hace ? { hace: hace[0] } : {}), ...(TENDEROS.has(clave) || recorrer(rom, q.guion, new Set(banderas)).tienda ? { tienda: true } : {}) };
}

const legendario = (rom, q) => rom.esPtr(q.guion) && trazar(rom, q.guion, { vars: new Map(), banderas: new Set(), jugador: { x: q.x, y: q.y + 1, dir: 2 } }).ops.some((o) => o[0] === 'sp' && LEGENDARIO.has(o[1]));

// Todas las personas de la región: [{ mapa, i, e, rangos, vista, conEscena, tramos: [{ a, b, ...mirar }] }]; cada tramo va
// del momento a (incluido) al b (sin incluir). momentos: los de recorrerHistoria
export function leerGente(rom, momentos, mapas, { nombre, conEscena = new Set() }) {
  const r = [];
  for (const id of mapas) {
    const { m: { ancho, alto }, eventos } = momentos[0].linea.mapa(id);
    const personas = eventos.filter((q) => !BOLAS.has(q.g) && q.g !== ARBOL && !OCULTAS.has(q.bandera) && !(TORRE.has(id) && q.i > 1) && !(esPokemon(q.g) && legendario(rom, q)));
    if (!personas.length) continue;
    const memo = new Map(); // persona -> [{ leidas: Map(k -> valor), ...lo que se vio }]
    const tramos = new Map(personas.map((q) => [q.i, []]));
    for (const [k, m] of momentos.entries()) {
      for (const q of m.linea.gente(id)) {
        const l = tramos.get(q.i);
        if (!l || !q.seVe || q.x < 0 || q.y < 0 || q.x >= ancho || q.y >= alto) continue; // (más allá del borde: es el de un mapa vecino, o espera su escena)
        const v = ver(rom, m.linea, q, memo, { nombre, clave: `${id}#${q.i}`, conEscena: conEscena.has(`${id}#${q.i}`) }), u = l.at(-1);
        if (u && u.b === k && u.clave === v.clave) u.b = k + 1; else l.push({ a: k, b: k + 1, ...v });
      }
    }
    for (const q of personas) {
      if (tramos.get(q.i).length) r.push({ mapa: id, i: q.i, e: q.e, rangos: q.rangos, tipoE: q.tipo, vista: q.vista, guion: q.guion, conEscena: conEscena.has(`${id}#${q.i}`), tramos: tramos.get(q.i) });
    }
  }
  return r;
}

// Como mirar(), pero sin volver a recorrer el guion si nada de lo que pregunta ha cambiado
function ver(rom, linea, q, memo, extra) {
  const { vars, banderas } = q.estado, l = memo.get(q.i) ?? [];
  memo.set(q.i, l);
  const sitio = `${q.x},${q.y},${q.mov},${q.g}`;
  const ya = l.find((v) => v.sitio === sitio && [...v.v].every(([k, x]) => vars.get(k) === x) && [...v.b].every(([k, x]) => banderas.has(k) === x));
  if (ya) return ya.r;
  const lv = new Set(), lb = new Set();
  const r = mirar(rom, linea, { ...q, estado: { vars: new Mapa(vars, lv), banderas: new Conjunto(banderas, lb) } }, extra);
  r.clave = JSON.stringify(r);
  // (los guiones se recorren sobre una copia: hay que apuntar lo que pregunta la copia)
  trazar(rom, rom.esPtr(q.guion) ? q.guion : 0, { vars: new Mapa(vars, lv), banderas: new Conjunto(banderas, lb), respuestas: [], jugador: { x: q.x, y: q.y + 1, dir: 2 } });
  trazar(rom, rom.esPtr(q.guion) ? q.guion : 0, { vars: new Mapa(vars, lv), banderas: new Conjunto(banderas, lb), respuestas: [0, 0, 0, 0], jugador: { x: q.x, y: q.y + 1, dir: 2 } });
  l.push({ sitio, v: new Map([...lv].map((k) => [k, vars.get(k)])), b: new Map([...lb].map((k) => [k, banderas.has(k)])), r });
  return r;
}

// Cómo se mueve (los campos de un NPC, como leerNpcs)
export function comoSeMueve(mov, rangos) {
  const mv = movimiento(mov) ?? { mov: 'quieto', dir: 1 }, d = detalleMovimiento(mov);
  return {
    mov: mv.mov, dir: d.recorrido ? d.recorrido[0] : mv.dir, ...(mv.dirs ? { dirs: mv.dirs } : {}), ...(mv.mov === 'pasear' ? { rx: rangos & 15, ry: rangos >> 4 } : {}),
    ...(d.recorrido || d.vueltas || d.trote ? d : {}),
  };
}

const lista = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []);

// Los trechos de la historia en que alguien escrito a mano ocupa el sitio de una persona de la ROM: "mapa#i" -> [[a, b], …]
function aMano(historia, momentos) {
  const lugar = new Map(momentos.map((m, k) => [m.id, k])), r = new Map();
  const donde = (v, sin) => (typeof v === 'string' ? Math.min(...v.split('|').map((x) => lugar.get(x) ?? Infinity)) : sin);
  for (const a of Object.values(historia.actores ?? {})) {
    if (!Number.isInteger(a.eventoRom)) continue;
    const k = `${a.mapa}#${a.eventoRom}`;
    r.set(k, [...(r.get(k) ?? []), [donde(a.desde, 0), Math.min(donde(a.fin, momentos.length), momentos.length)]]);
  }
  return r;
}

// Quita de los tramos los trechos ocupados
function menos(tramos, ocupados = []) {
  let l = tramos;
  for (const [a, b] of ocupados) l = l.flatMap((t) => [{ ...t, b: Math.min(t.b, a) }, { ...t, a: Math.max(t.a, b) }].filter((x) => x.a < x.b));
  return l.sort((x, y) => x.a - y.a);
}

// Reparte a la gente: { base: Map(mapa -> npcs), actores: { id: actor }, graficos, regalos: { mapa: { i: regalo } }, dudas }
// pokemon: gráfico -> especie, para los que son un POKéMON
export function repartir(personas, momentos, historia, { sprite, pokemon = new Map(), usados = new Set(), delProyecto = new Set() }) {
  const base = new Map(), actores = {}, graficos = new Set(), regalos = {}, dudas = [], fin = momentos.length;
  const ocupados = aMano(historia, momentos);
  const nombreDe = (k) => momentos[k].id;
  // cuándo deja de estar: en ese momento o, si es una escena suelta (que puede quedar para después), en el paso que sigue. Y si
  // es un paso, también al ver alguna de las que se pueden adelantar a él y que lo vuelven a cambiar (linea.mjs)
  const antes = adelantables(historia.escenas);
  const finDe = (k, resto) => {
    if (k >= fin) return null;
    const id = nombreDe(k), paso = id.startsWith('e:') ? resto.map((q) => nombreDe(q)).find((x) => !x.startsWith('e:')) : null;
    return [id, ...(paso ? [paso] : resto.map(nombreDe).filter((x) => antes.get(x) === id))].join('|');
  };
  for (const p of personas) {
    const quien = `${p.mapa}#${p.i}`, s = (g) => { graficos.add(g); return sprite(g); };
    const cara = (g, mov, grito) => { if (!esPokemon(g)) return { s: s(g) }; const sp = pokemon.get(g); return sp ? { ...caraPokemon(sp, mov), ...(grito ? { grito: 1 } : {}) } : { s: -1 }; };
    for (const t of p.tramos) if (t.tipo === 'pelea') graficos.add(t.g); // (los pone entrenadoresRom.mjs)
    if (delProyecto.has(quien)) continue; // los líderes, la liga y quien te lleva a otro lado
    const mo = p.guion ? OBSTACULOS[p.tramos[0].g] : undefined, enfermera = GFX_ENFERMERA.has(p.tramos[0].g), tienda = p.tramos.some((t) => t.tienda);
    if (mo || enfermera || tienda) { // siempre están
      const t = p.tramos[0];
      const n = { i: p.i, x: t.x, y: t.y, e: p.e, s: s(t.g), ...(mo ? { mov: 'quieto', dir: 1 } : comoSeMueve(t.mov, p.rangos)), textos: t.textos, ...(tienda ? { tienda } : {}), ...(enfermera ? { enfermera } : {}), ...(mo ? { mo } : {}) };
      if (mo && !n.textos.length) n.textos = ['…'];
      base.set(p.mapa, [...(base.get(p.mapa) ?? []), n]);
      continue;
    }
    // El que pelea en un paso o en una escena de la historia aquí solo dice su reto. Los demás son del proyecto, que ya
    // sabe lo que dicen cuando les ganas.
    const suyas = new Set(p.tramos.filter((t) => t.tipo === 'pelea' && !usados.has(t.id)).map((t) => t.id));
    const vencido = (t) => [...suyas].some((k) => momentos[t.a].linea.banderas.has(VENCIDO + k));
    const mios = menos(p.tramos, ocupados.get(quien)).filter((t) => (t.tipo === 'pelea' ? usados.has(t.id) : !vencido(t)));
    if (!mios.length) continue;
    // juntos los que solo cambian lo que dicen
    const grupos = [];
    for (const t of mios) {
      const u = grupos.at(-1), regalo = t.regalo && !p.conEscena ? t.regalo : null, sitio = JSON.stringify([t.x, t.y, t.mov, t.g, regalo]);
      if (u && u.b === t.a && u.sitio === sitio) { u.b = t.b; if (JSON.stringify(u.charlas.at(-1).textos) !== JSON.stringify(t.textos)) u.charlas.push({ a: t.a, textos: t.textos }); }
      else grupos.push({ a: t.a, b: t.b, sitio, t, regalo, charlas: [{ a: t.a, textos: t.textos }] });
      if (t.hace && !p.conEscena) dudas.push(`${quien} hace «${t.hace}» y no tiene escena: ${t.textos.join(' ').slice(0, 90)}`);
    }
    const unico = grupos.length === 1 && grupos[0].a === 0 && grupos[0].b === fin && grupos[0].charlas.length === 1;
    for (const [k, u] of grupos.entries()) {
      const { t, regalo } = u, como = cara(t.g, t.mov, t.grito);
      if (como.s < 0) { dudas.push(`${quien}: no se puede dibujar el gráfico ${t.g}`); continue; }
      if (regalo) (regalos[p.mapa] ??= {})[p.i] = regalo;
      if (unico && !p.conEscena) {
        base.set(p.mapa, [...(base.get(p.mapa) ?? []), { i: p.i, x: t.x, y: t.y, e: p.e, ...como, ...comoSeMueve(t.mov, p.rangos), textos: t.textos, ...(regalo ? { da: 1 } : {}) }]);
        continue;
      }
      const cortes = [...grupos.slice(k + 1).map((q) => q.a), ...(grupos.at(-1).b < fin ? [grupos.at(-1).b] : [])];
      const id = `evento-${p.mapa.replace('.', '-')}-${p.i}${k ? `-${k + 1}` : ''}`, f = finDe(u.b, cortes);
      const charlas = u.charlas.map((c) => ({ ...(c.a > u.a ? { desde: nombreDe(c.a) } : {}), textos: c.textos }));
      actores[id] = {
        mapa: p.mapa, x: t.x, y: t.y, e: p.e, ...(como.pk ? como : { g: t.g }), ...comoSeMueve(t.mov, p.rangos), eventoRom: p.i, gente: true, ...(u.a > 0 ? { desde: nombreDe(u.a) } : {}), ...(f ? { fin: f } : {}),
        ...(charlas.length > 1 ? { charlas } : { charla: charlas[0].textos }), ...(regalo ? { regalo: p.i } : {}),
      };
    }
  }
  return { base, actores, graficos: [...graficos].sort((a, b) => a - b), regalos, dudas };
}

// Las peleas que ya son de la historia (sus `equipos` y las de sus escenas)
export function peleasDeHistoria(historia, cinematicas) {
  const r = new Set();
  for (const e of Object.values(historia.equipos ?? {})) {
    if (e.entrenadorRom) r.add(e.entrenadorRom);
    for (const v of Object.values(e.variantes ?? {})) for (const x of Object.values(v)) if (x.entrenadorRom) r.add(x.entrenadorRom);
  }
  const mias = new Set([...(historia.escenas ?? []).flatMap((e) => lista(e.cine ?? e.id)), ...historia.capitulos.flatMap((c) => c.pasos).flatMap((p) => [...lista(p.cine), ...lista(p.tras)])].map((x) => x.split('#')[0]));
  for (const id of mias) for (const partes of cinematicas?.escenas?.[id]?.guiones ?? []) for (const p of partes) if (p.pelea) r.add(p.pelea);
  return r;
}

// Las personas que tienen una escena propia ("npc:N"): "mapa#N"
export function conEscenaDe(cine) {
  const r = new Set(), de = (o) => { const n = /^npc:(\d+)$/.exec(o?.guion ?? '')?.[1]; if (n) r.add(`${o.mapa}#${n}`); };
  Object.values(cine.escenas).forEach(de);
  Object.values(cine.momentos ?? {}).flat().forEach(de);
  return r;
}

const AQUI = path.dirname(fileURLToPath(import.meta.url));

// Todo junto para una región. DATOS: datos/ (los mapas ya sacados)
export async function gentedeRegion(rom, region, DATOS) {
  const grupos = buscarGrupos(rom), { historia, cine, momentos } = cargarLinea(rom, grupos, region);
  const { cargarDatos } = await import('../servidor/combate/datos.mjs');
  const datos = cargarDatos(path.join(DATOS, 'combate')), indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8'));
  const nombre = nombrar(datos);
  const mapas = Object.entries(indice.mapas).filter(([, q]) => q.region === region).map(([id]) => id);
  const personas = leerGente(rom, momentos, mapas, { nombre, conEscena: conEscenaDe(cine) });
  let cinematicas = null;
  try { cinematicas = JSON.parse(fs.readFileSync(path.join(DATOS, 'cinematicas.json'), 'utf8')); } catch { /* todavía no se han sacado */ }
  let proyecto = null;
  try { proyecto = JSON.parse(fs.readFileSync(path.join(AQUI, '..', 'proyectos', `${region}.json`), 'utf8')); } catch { /* sin proyecto */ }
  const delProyecto = new Set([...(proyecto?.entrenadores ?? []).filter((t) => t.tipo !== 'ruta'), ...(proyecto?.transportes ?? []), ...(proyecto?.barcos?.puertos ?? [])].filter((t) => Number.isInteger(t.eventoRom)).map((t) => `${t.mapa}#${t.eventoRom}`));
  return { historia, cine, momentos, personas, mapas, indice, datos, nombre, pokemon: especiesPorGrafico(datos.especies), usados: peleasDeHistoria(historia, cinematicas), delProyecto };
}

async function main() {
  const [ruta] = process.argv.slice(2), opcion = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  if (!ruta || ruta.startsWith('--')) { console.error('uso: node herramientas/gente.mjs <rom.gba> [--region kanto] [--datos <carpeta>] [--ver 37.58]'); process.exit(1); }
  const DATOS = path.resolve(opcion('--datos') ?? path.join(AQUI, '..', 'datos')), rom = new Rom(fs.readFileSync(ruta));
  const archivo = path.join(DATOS, 'gente.json');
  let salida = { version: 1, regiones: {} };
  try { salida = JSON.parse(fs.readFileSync(archivo, 'utf8')); } catch { /* la primera vez */ }
  for (const region of opcion('--region') ? [opcion('--region')] : REGIONES_GENTE) {
    const { historia, momentos, personas, mapas, usados, delProyecto, pokemon } = await gentedeRegion(rom, region, DATOS);
    if (opcion('--ver')) {
      for (const p of personas.filter((q) => q.mapa === opcion('--ver'))) {
        console.log(`#${p.i}${p.conEscena ? ' (con escena)' : ''}`);
        for (const t of p.tramos) console.log(`   ${momentos[t.a].id || 'al empezar'} → ${t.b < momentos.length ? momentos[t.b].id : 'el final'}  g${t.g} (${t.x},${t.y}) m${t.mov.toString(16)} ${t.tipo}${t.id ? ` #${t.id}` : ''}${t.regalo ? ` DA ${JSON.stringify(t.regalo.da)}` : ''}${t.tienda ? ' TIENDA' : ''} ${JSON.stringify(t.textos.join(' / ').replace(/\s+/g, ' ')).slice(0, 220)}`);
      }
      continue;
    }
    // los sprites, al final de la hoja
    const indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')), antes = indice.npcs;
    const hacen = repartir(personas, momentos, historia, { sprite: () => 0, pokemon, usados, delProyecto }).graficos;
    const { img, sprites, nuevos } = hojaConHistorias(rom, antes, [...new Set([...graficosHistorias(), ...hacen])]);
    if (nuevos.length) {
      fs.writeFileSync(path.join(DATOS, 'npcs.png.tmp'), img.png());
      fs.renameSync(path.join(DATOS, 'npcs.png.tmp'), path.join(DATOS, 'npcs.png'));
      indice.npcs = sprites;
      fs.writeFileSync(path.join(DATOS, 'indice.json.tmp'), JSON.stringify(indice, null, 1));
      fs.renameSync(path.join(DATOS, 'indice.json.tmp'), path.join(DATOS, 'indice.json'));
    }
    const porG = new Map(); sprites.forEach((s, k) => { if (!porG.has(s.g)) porG.set(s.g, k); });
    const { base, actores, regalos, dudas } = repartir(personas, momentos, historia, { sprite: (g) => porG.get(g) ?? -1, pokemon, usados, delProyecto });
    for (const id of mapas) {
      const f = path.join(DATOS, 'mapas', `${id}.json`), texto = fs.readFileSync(f, 'utf8'), m = JSON.parse(texto);
      const mudos = (m.npcs ?? []).filter((n) => n?.mudo); // (los de un acertijo, que puso herramientas/acertijos.mjs, van al final)
      m.npcs = [...(base.get(id) ?? []).filter((n) => esEntero(n.x, 0, m.ancho - 1) && esEntero(n.y, 0, m.alto - 1) && n.s >= 0), ...mudos];
      const nuevo = JSON.stringify(m);
      if (nuevo === texto) continue;
      fs.writeFileSync(`${f}.tmp`, nuevo);
      fs.renameSync(`${f}.tmp`, f);
    }
    for (const a of Object.values(actores)) if (a.regalo) a.regalo = a.eventoRom;
    salida.regiones[region] = { actores, regalos };
    const n = [...base.values()].reduce((x, l) => x + l.length, 0);
    console.log(`${region}: ${n} que están siempre igual, ${Object.keys(actores).length} que cambian con la historia, ${Object.values(regalos).reduce((x, l) => x + Object.keys(l).length, 0)} que regalan algo; ${nuevos.length} sprites nuevos (${sprites.length}).`);
    for (const d of dudas) console.log(`  ? ${d}`);
  }
  if (opcion('--ver')) return;
  fs.writeFileSync(`${archivo}.tmp`, JSON.stringify(salida));
  fs.renameSync(`${archivo}.tmp`, archivo);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
