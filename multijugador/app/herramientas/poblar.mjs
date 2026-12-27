// Entrenadores de ruta automáticos para un proyecto propio (Kanto, Johto o Hoenn): llena las rutas y cuevas de una
// región con entrenadores nuevos (nombre, equipo, textos y lugar los inventa este script, no son los de la ROM), con
// el nivel que diga herramientas/poblar/<región>.json para cada lugar. Los guarda en proyectos/<proyecto>.json junto
// a los que pusiste tú con el editor (esos no se tocan); en el editor se pueden mover, cambiar o borrar.
//
// Uso:  node herramientas/poblar.mjs hoenn            (re)hace los automáticos de proyectos/hoenn.json (y, si la receta
//                                                    trae `gimnasios`, `liga` y `transportes`, eso también: liga.mjs)
//       node herramientas/poblar.mjs hoenn --quitar   quita los automáticos (deja los tuyos)
//       node herramientas/poblar.mjs hoenn --proyecto proyectos/otro.json
// Los proyectos principales de las tres regiones ya llevan a los entrenadores de la ROM: ahí no corre (usa otro nombre).
//
// Dónde los pone: en suelo al que se llega caminando desde las entradas del mapa (los bordes con otros mapas y las
// puertas), mirando hacia el camino entre esas entradas, separados entre sí, lejos de puertas, carteles y otros
// NPCs, y nunca donde taparían el paso (se revisa que desde cada entrada se siga llegando a todo lo de antes).
// Salen siempre iguales (el azar sale de la clave de cada uno, "auto-<mapa>-<n>").
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TIPOS, DIRECCIONES, prepararMapa, puedePisar, celda, elevacionTras, cruce } from '../publico/reglas.js';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { Azar } from '../servidor/combate/pokemon.mjs';
import { limpiarProyecto, proyectoVacio, NOMBRE_PROYECTO, VISTA_MAX } from '../servidor/proyectos.mjs';
import { armarLiga } from './liga.mjs';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PREFIJO = 'auto-';
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const lista = (v) => (v === undefined || v === null ? [] : [].concat(v));
const esAuto = (e) => typeof e?.clave === 'string' && e.clave.startsWith(PREFIJO);
const PASOS = Object.values(DIRECCIONES);

export function semilla(texto) {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

// ------------------------------------------------------------------------------------------------- el terreno
// Suelo para pararse: sin colisión, ni puerta, ni agua (elevación 1) ni comodín (0 y 15: puentes y escaleras)
export function suelo(m, x, y) {
  const c = celda(m, x, y);
  if (c === null || c >> 4 || m.puertasSet.has(y * m.ancho + x)) return false;
  const e = c & 15;
  return e !== 0 && e !== 1 && e !== 15;
}

// Distancia caminando (como en el juego: colisión, elevación y puertas) desde `semillas` ([[x, y]]) a cada casilla,
// sin pisar `tapadas` (Set de y*ancho+x) ni `extra`. -1: no se llega.
function recorrer(m, semillas, tapadas, extra = -1) {
  const W = m.ancho, N = W * m.alto;
  const dist = new Int32Array(N).fill(-1);
  const visto = new Uint8Array(N * 16);
  const cola = [];
  for (const [x, y] of semillas) {
    const k = y * W + x;
    if (k === extra || tapadas.has(k) || !suelo(m, x, y)) continue;
    const e = celda(m, x, y) & 15;
    if (visto[k * 16 + e]) continue;
    visto[k * 16 + e] = 1;
    dist[k] = 0;
    cola.push(x, y, e, 0);
  }
  for (let i = 0; i < cola.length; i += 4) {
    const x = cola[i], y = cola[i + 1], e = cola[i + 2], d = cola[i + 3];
    for (const [dx, dy] of PASOS) {
      const nx = x + dx, ny = y + dy;
      if (!puedePisar(m, nx, ny, e)) continue;
      const k = ny * W + nx;
      if (k === extra || tapadas.has(k)) continue;
      const ne = elevacionTras(m, x, y, nx, ny, e);
      if (visto[k * 16 + ne]) continue;
      visto[k * 16 + ne] = 1;
      if (dist[k] < 0) dist[k] = d + 1;
      cola.push(nx, ny, ne, d + 1);
    }
  }
  return dist;
}

const cuantasLlega = (dist) => { let n = 0; for (const d of dist) if (d >= 0) n++; return n; };

// Por dónde se entra al mapa: [[x, y], ...] por cada borde con otro mapa y por cada grupo de puertas/salidas
export function entradas(m) {
  const grupos = [];
  for (const c of m.conexiones) {
    const g = [];
    const horizontal = c.dir === 1 || c.dir === 2;
    const largo = horizontal ? m.ancho : m.alto;
    for (let i = 0; i < largo; i++) {
      const [x, y, fx, fy] = c.dir === 1 ? [i, m.alto - 1, i, m.alto] : c.dir === 2 ? [i, 0, i, -1]
        : c.dir === 3 ? [0, i, -1, i] : [m.ancho - 1, i, m.ancho, i];
      if (cruce(m, fx, fy)?.a === c.a && suelo(m, x, y)) g.push([x, y]);
    }
    if (g.length) grupos.push(g);
  }
  const puertas = [];
  for (const w of m.warps || []) {
    if (!w) continue;
    const g = [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]].map(([dx, dy]) => [w.x + dx, w.y + dy]).filter(([x, y]) => suelo(m, x, y));
    if (!g.length) continue;
    const junto = puertas.find((p) => p.ws.some((o) => Math.max(Math.abs(o.x - w.x), Math.abs(o.y - w.y)) <= 3));
    if (junto) { junto.ws.push(w); junto.g.push(...g); } else puertas.push({ ws: [w], g });
  }
  grupos.push(...puertas.map((p) => p.g));
  if (!grupos.length && Array.isArray(m.inicio) && suelo(m, m.inicio[0], m.inicio[1])) grupos.push([m.inicio]);
  return grupos;
}

// Lo que ve alguien parado en k mirando hacia dir (igual que casillasQueVe del servidor): [k, ...]
function vistaDesde(m, k, e, dir, vista, ocupadas) {
  const [dx, dy] = DIRECCIONES[dir];
  const W = m.ancho, r = [];
  let x = k % W, y = (k - x) / W;
  for (let s = 1; s <= vista; s++) {
    x += dx; y += dy;
    if (!puedePisar(m, x, y, e) || ocupadas.has(y * W + x)) break;
    r.push(y * W + x);
  }
  return r;
}

// Después de ponerlos a todos (así no cambia dónde quedó cada uno ni su equipo): más que miran a los lados, como en
// los juegos, y algunos atentos (`alerta`) que te ven por cualquier lado y se voltean a retarte. Solo si lo que ven
// de más no se encima con lo que ven los demás (que no te reten dos a la vez). Con su propia semilla.
export const PARTE_MIRAR = 50, PARTE_ALERTA = 30; // % de los que todavía no miran a los lados / de todos
function mirarMas(m, puestos, ocupadas, vistas, camino, base) {
  for (const [n, c] of puestos.entries()) {
    const azar = new Azar(semilla(`${base}:${n + 1}:mira`));
    const propias = new Set(c.usadas.flatMap((o) => o.ve));
    const ajenas = (ve) => ve.some((q) => vistas.has(q) && !propias.has(q));
    const ve = (d) => vistaDesde(m, c.k, c.e, d, c.vista, ocupadas);
    if (!c.gira && azar.prob(PARTE_MIRAR)) {
      const mas = [1, 2, 3, 4].filter((d) => d !== c.usadas[0].d).map((d) => ({ d, ve: ve(d) }))
        .filter((o) => o.ve.length >= 2 && !ajenas(o.ve)) // como en los juegos: a veces miran a donde no hay camino
        .sort((x, y) => y.ve.filter((q) => camino[q]).length - x.ve.filter((q) => camino[q]).length).slice(0, 2);
      if (mas.length) {
        c.gira = true;
        c.usadas = [c.usadas[0], ...mas];
        for (const o of mas) for (const q of o.ve) { vistas.add(q); propias.add(q); }
      }
    }
    if (azar.prob(PARTE_ALERTA)) {
      const todas = [1, 2, 3, 4].map((d) => ve(d));
      if (!todas.some(ajenas)) {
        c.alerta = true;
        for (const l of todas) for (const q of l) vistas.add(q);
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------- los equipos
// Especies "de entrenador": las normales (no formas ni legendarias) y la primera de su familia; luego evolucionan
// según el nivel. Las que no evolucionan por nivel (piedras, intercambio...) lo hacen desde el nivel 32.
const LEGENDARIAS = new Set([132, 144, 145, 146, 150, 151, 201, 235, 243, 244, 245, 249, 250, 251, 292, 377, 378, 379, 380,
  381, 382, 383, 384, 385, 386, ...rango(480, 494), ...rango(638, 649), ...rango(716, 721), 772, 773, ...rango(785, 809),
  ...rango(888, 898)]);
function rango(a, b) { return Array.from({ length: b - a + 1 }, (_, i) => a + i); }
const POR_NIVEL = new Set([4, 8, 9, 10, 11, 12, 13, 14, 16, 17]); // EVO_LEVEL y sus variantes (el número es el nivel)
const NIVEL_OTRAS = 32;

export function catalogo(datos) {
  const es = datos.especies;
  const normal = (sp) => Boolean(es[sp]?.sel) && es[sp].num === sp && !LEGENDARIAS.has(sp);
  const evos = (sp) => (es[sp]?.ev || []).filter(([, , d]) => normal(d));
  const destinos = new Set();
  es.forEach((_, sp) => { if (normal(sp)) for (const [, , d] of evos(sp)) destinos.add(d); });
  const total = (sp) => es[sp].b.reduce((a, b) => a + b, 0);
  const ultima = (sp) => { let a = sp; for (let k = 0; k < 3; k++) { const v = evos(a)[0]; if (!v) break; a = v[2]; } return a; };
  const bases = [];
  es.forEach((_, sp) => {
    if (normal(sp) && !destinos.has(sp)) bases.push({ sp, total: total(sp), final: total(ultima(sp)), tipos: es[sp].t });
  });
  function evolucionar(sp, nivel, azar) {
    for (let k = 0; k < 3; k++) {
      const ops = evos(sp).filter(([m, p]) => (POR_NIVEL.has(m) ? esEntero(p, 1, 100) && p <= nivel : nivel >= NIVEL_OTRAS));
      if (!ops.length) break;
      sp = ops[azar.entero(ops.length)][2];
    }
    return sp;
  }
  return { bases, evolucionar, total, normal, tipos: (sp) => es[sp]?.t ?? [] };
}

// Qué tan fuerte puede ser la especie base para ese nivel, y qué tan débil la que queda ya evolucionada
const topeBase = (n) => (n <= 10 ? 320 : n <= 18 ? 350 : n <= 26 ? 390 : n <= 34 ? 430 : n <= 42 ? 480 : 520);
const minimoFinal = (n) => (n < 20 ? 0 : n < 30 ? 300 : n < 40 ? 380 : 430);
const cuantosPk = (n, azar) => (n <= 7 ? 1 : n <= 12 ? azar.rango(1, 2) : n <= 20 ? 2 : n <= 28 ? azar.rango(2, 3) : n <= 36 ? 3 : n <= 44 ? azar.rango(3, 4) : azar.rango(4, 5));

// n: cuántos (si no, según el nivel)
export function armarEquipo(cat, { tipos, salvajes = [], niveles, azar, n: cuantos = 0 }) {
  const [min, max] = niveles;
  const tope = topeBase(max);
  const conTipo = (lista) => (tipos.length ? lista.filter((b) => b.tipos.some((t) => tipos.includes(t))) : lista);
  const enRango = cat.bases.filter((b) => b.total <= tope && (b.final < 600 || max >= 40));
  const tematicos = conTipo(enRango);
  const generales = enRango;
  const suyos = salvajes.filter((sp) => cat.normal(sp) && (!tipos.length || cat.tipos(sp).some((t) => tipos.includes(t))));
  const n = esEntero(cuantos, 1, 6) ? cuantos : cuantosPk(max, azar);
  const equipo = [];
  const usadas = new Set();
  for (let k = 0; k < n; k++) {
    const nivel = k === n - 1 ? max : min === max ? min : azar.rango(min, max - 1);
    let elegida = null;
    for (let intento = 0; intento < 12 && elegida === null; intento++) {
      let sp;
      if (suyos.length && azar.prob(tipos.length ? 30 : 60)) sp = suyos[azar.entero(suyos.length)];
      else {
        const bolsa = tematicos.length ? tematicos : generales;
        sp = bolsa[azar.entero(bolsa.length)].sp;
      }
      const ya = cat.evolucionar(sp, nivel, azar);
      if (usadas.has(ya) || cat.total(ya) < minimoFinal(nivel)) continue;
      elegida = ya;
    }
    if (elegida === null) continue;
    usadas.add(elegida);
    equipo.push({ especie: elegida, nivel });
  }
  return equipo;
}

// ------------------------------------------------------------------------------------------------- el script
// La receta de una región: herramientas/poblar/comun.json y encima la de la región (<región>.json); lo que trae la
// de la región gana (en `ambientes` y `clases`, clase por clase). null si no existe <región>.json.
export function leerReceta(region, dir = path.join(APP, 'herramientas', 'poblar')) {
  const leer = (nombre) => { const f = path.join(dir, `${nombre}.json`); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; };
  const propia = leer(region);
  if (!propia) return null;
  const comun = leer('comun') ?? {};
  return {
    ...comun, ...propia,
    porMapa: { ...comun.porMapa, ...propia.porMapa },
    ambientes: { ...comun.ambientes, ...propia.ambientes },
    clases: { ...comun.clases, ...propia.clases },
  };
}

// conf: la receta (leerReceta); mapas: los de datos/mapas (crudos); datos: los de combate;
// sprites: indice.npcs; clases/ellas: los de historia/entrenadores.json (graphicsId -> "CLASE"); proyecto: el que ya
// existe (o null). quitar: solo quita los automáticos. Devuelve { proyecto, resumen, avisos }.
export function poblar({ conf, mapas, datos, sprites, clases = {}, ellas = [], proyecto = null, quitar = false }) {
  const avisos = [];
  const region = conf.region;
  const p = proyecto ? structuredClone(proyecto) : proyectoVacio(conf.proyecto, region);
  p.entrenadores = (Array.isArray(p.entrenadores) ? p.entrenadores : []).filter((e) => !esAuto(e));
  p.ocultos = p.ocultos && typeof p.ocultos === 'object' && !Array.isArray(p.ocultos) ? p.ocultos : {};
  const tuyos = p.entrenadores;

  // los mapas de cada lugar (por nombre) de la región
  const porNombre = new Map();
  for (const m of mapas) {
    if (m.region !== region || m.interior) continue;
    if (!porNombre.has(m.nombre)) porNombre.set(m.nombre, []);
    porNombre.get(m.nombre).push(m);
  }
  const lugares = [];
  for (const l of lista(conf.lugares)) {
    const nombres = lista(l.lugar);
    const niveles = Array.isArray(l.niveles) && esEntero(l.niveles[0], 1, 100) && esEntero(l.niveles[1], l.niveles[0], 100) ? l.niveles : null;
    if (!niveles) { avisos.push(`${nombres.join(', ')}: niveles debe ser [mínimo, máximo] (de 1 a 100)`); continue; }
    if (!conf.ambientes?.[l.ambiente]) avisos.push(`${nombres.join(', ')}: no existe el ambiente "${l.ambiente}" (uso "ruta")`);
    for (const nombre of nombres) {
      let ms = porNombre.get(nombre);
      if (!ms) { avisos.push(`No hay ningún mapa "${nombre}" en ${region}`); continue; }
      if (Array.isArray(l.mapas)) { // solo esos mapas del lugar (por ejemplo, la parte de afuera de unas ruinas)
        for (const id of l.mapas) if (!ms.some((m) => m.id === id)) avisos.push(`${nombre}: el mapa ${id} no es de ese lugar`);
        ms = ms.filter((m) => l.mapas.includes(m.id));
        if (!ms.length) continue;
      }
      lugares.push({ nombre, niveles, ambiente: conf.ambientes?.[l.ambiente] ? l.ambiente : 'ruta', cuantos: l.cuantos, mapas: ms });
    }
  }

  // los NPCs de la ROM marcados como entrenador en esos mapas se ocultan (en el proyecto; se pueden volver a ver)
  for (const { mapas: ms } of lugares) {
    for (const m of ms) {
      const suyos = m.npcs.map((n, i) => (n?.entrenador ? i : -1)).filter((i) => i >= 0);
      const antes = new Set(p.ocultos[m.id] || []);
      const despues = quitar ? [...antes].filter((i) => !suyos.includes(i))
        : conf.ocultarOriginales === false ? [...antes] : [...new Set([...antes, ...suyos])];
      if (despues.length) p.ocultos[m.id] = despues.sort((a, b) => a - b); else delete p.ocultos[m.id];
    }
  }
  if (quitar) return { proyecto: p, resumen: [], avisos };

  // sprites de cada clase: "CLASE" -> [fila de npcs.png]
  const filas = new Map();
  sprites.forEach((s, fila) => {
    const clase = clases[s?.g];
    if (!clase) return;
    if (!filas.has(clase)) filas.set(clase, []);
    filas.get(clase).push(fila);
  });
  const deEllas = new Set(lista(ellas));
  const cat = catalogo(datos);
  const tiposDe = (clase) => lista(conf.clases?.[clase]?.tipos).map((t) => TIPOS.indexOf(t)).filter((t) => t >= 0);
  const llamados = new Set(tuyos.map((e) => e.nombre));
  const pm = conf.porMapa ?? {};
  const cada = esEntero(pm.cada, 20, 10000) ? pm.cada : 150;
  const maxMapa = esEntero(pm.max, 0, 30) ? pm.max : 6;
  const minimo = esEntero(pm.minimo, 0, 10000) ? pm.minimo : 50;
  const espacio = esEntero(pm.espacio, 1, 30) ? pm.espacio : 6;
  const [vMin, vMax] = Array.isArray(conf.vista) && esEntero(conf.vista[0], 1, VISTA_MAX) && esEntero(conf.vista[1], conf.vista[0], VISTA_MAX) ? conf.vista : [3, 5];
  const resumen = [];

  for (const lugar of lugares) {
    const salvajes = [...new Set(lugar.mapas.flatMap((m) => (m.encuentros?.ranuras ?? []).map((r) => r[2])))];
    const clasesAqui = lista(conf.ambientes[lugar.ambiente]).filter((c) => filas.has(c));
    if (!clasesAqui.length) { avisos.push(`${lugar.nombre}: ninguna clase de "${lugar.ambiente}" tiene sprite`); continue; }
    for (const crudo of lugar.mapas) {
      const m = prepararMapa(structuredClone(crudo));
      const W = m.ancho;
      const ocultosAqui = new Set(p.ocultos[m.id] || []);
      const npcs = m.npcs.map((n, i) => (n && !ocultosAqui.has(i) ? n : null)).filter(Boolean);
      const propios = tuyos.filter((e) => e.mapa === m.id);
      // dónde no se puede parar nadie: alrededor de puertas, carteles, mostradores y NPCs (y por donde pasean)
      const ocupadas = new Set([...npcs, ...propios].map((n) => n.y * W + n.x));
      const lejos = new Set();
      const marcar = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x >= 0 && y >= 0 && x < W && y < m.alto) lejos.add(y * W + x); };
      for (const w of m.warps || []) if (w) marcar(w.x - 2, w.y - 2, w.x + 2, w.y + 2);
      for (const c of m.carteles) marcar(c.x - 1, c.y - 1, c.x + 1, c.y + 1);
      for (const k of m.mostradoresSet) marcar(k % W - 1, Math.floor(k / W) - 1, k % W + 1, Math.floor(k / W) + 1);
      for (const n of npcs) {
        const rx = n.mov === 'pasear' ? (n.rx ?? 1) + 1 : 1, ry = n.mov === 'pasear' ? (n.ry ?? 1) + 1 : 1;
        marcar(n.x - rx, n.y - ry, n.x + rx, n.y + ry);
      }
      // lo que ya ven los tuyos (que no se encimen)
      const vistas = new Set();
      for (const e of propios) {
        const el = celda(m, e.x, e.y) & 15;
        for (const d of e.mov === 'mirar' ? lista(e.dirs) : [e.dir]) {
          if (DIRECCIONES[d]) for (const k of vistaDesde(m, e.y * W + e.x, el, d, e.vista ?? 4, ocupadas)) vistas.add(k);
        }
      }
      const grupos = entradas(m);
      if (!grupos.length) continue;
      let dists = grupos.map((g) => recorrer(m, g, ocupadas));
      let alcances = dists.map(cuantasLlega);
      // el camino: casillas en (casi) el más corto entre dos entradas; para una entrada que no lleva a ninguna otra
      // (un callejón, o un lado del mapa separado por agua), todo lo que se alcanza desde ella
      const camino = new Uint8Array(W * m.alto);
      const unida = grupos.map(() => false);
      for (let i = 0; i < grupos.length; i++) {
        for (let j = i + 1; j < grupos.length; j++) {
          const di = dists[i], dj = dists[j];
          let D = Infinity;
          for (const [x, y] of grupos[j]) { const v = di[y * W + x]; if (v >= 0 && v < D) D = v; }
          if (D === Infinity) continue;
          unida[i] = unida[j] = true;
          for (let k = 0; k < di.length; k++) if (di[k] >= 0 && dj[k] >= 0 && di[k] + dj[k] <= D + 2) camino[k] = 1;
        }
      }
      unida.forEach((u, i) => { if (!u) dists[i].forEach((d, k) => { if (d >= 0) camino[k] = 1; }); });
      // cuántos le tocan: según el suelo al que se llega
      let suelos = 0;
      const alcanzable = new Uint8Array(W * m.alto);
      for (const d of dists) d.forEach((v, k) => { if (v >= 0) alcanzable[k] = 1; });
      alcanzable.forEach((a, k) => { if (a && suelo(m, k % W, Math.floor(k / W))) suelos++; });
      const tope = esEntero(lugar.cuantos, 0, 30) ? lugar.cuantos : maxMapa;
      const objetivo = suelos < minimo ? 0 : Math.max(0, Math.min(tope, Math.floor(suelos / cada) || 1) - propios.length);
      const puestos = [];
      if (objetivo > 0) {
        const azarMapa = new Azar(semilla(`${region}:${m.id}`));
        // candidatos: casilla, hacia dónde mira y lo que ve
        const candidatos = [];
        for (let k = 0; k < alcanzable.length; k++) {
          const x = k % W, y = (k - x) / W;
          if (!alcanzable[k] || !suelo(m, x, y) || lejos.has(k) || ocupadas.has(k) || vistas.has(k)) continue;
          if (x < 2 || y < 2 || x > W - 3 || y > m.alto - 3) continue;
          const e = celda(m, x, y) & 15;
          const vista = azarMapa.rango(vMin, vMax);
          const dirs = [1, 2, 3, 4].map((d) => ({ d, ve: vistaDesde(m, k, e, d, vista, ocupadas) }))
            .map((o) => ({ ...o, toca: o.ve.filter((q) => camino[q]).length })).filter((o) => o.ve.length >= 2 && o.toca >= 1);
          if (!dirs.length) continue;
          dirs.sort((a, b) => b.toca - a.toca || b.ve.length - a.ve.length);
          candidatos.push({ k, x, y, e, vista, dirs, hierba: m.hierbaSet.has(k), enCamino: Boolean(camino[k]), orden: azarMapa.siguiente() });
        }
        // Cada uno, lo más lejos posible de los que ya hay (que se repartan por todo el mapa); a igual distancia,
        // mejor a un lado del camino que encima y fuera de la hierba
        const cerca = (c) => Math.min(30, ...[...puestos, ...propios].map((o) => Math.max(Math.abs(o.x - c.x), Math.abs(o.y - c.y))));
        const puntos = (c) => cerca(c) - (c.hierba ? 8 : 0) - (c.enCamino ? 3 : 0) + c.orden * 2;
        let quedan = candidatos;
        while (puestos.length < objetivo && quedan.length) {
          quedan = quedan.filter((c) => !ocupadas.has(c.k) && !vistas.has(c.k) && cerca(c) >= espacio);
          if (!quedan.length) break;
          let c = quedan[0];
          for (const o of quedan) if (puntos(o) > puntos(c)) c = o;
          quedan = quedan.filter((o) => o !== c);
          // lo que ve ahora (con los ya puestos) y que no se encime con lo que ven otros
          const libres = c.dirs.map((o) => ({ ...o, ve: vistaDesde(m, c.k, c.e, o.d, c.vista, ocupadas) }))
            .filter((o) => o.ve.length >= 2 && o.ve.some((q) => camino[q]) && !o.ve.some((q) => vistas.has(q)));
          if (!libres.length) continue;
          // ¿tapa el paso? desde cada entrada se debe seguir llegando a lo mismo (menos su casilla)
          if (dists.some((d, i) => cuantasLlega(recorrer(m, grupos[i], ocupadas, c.k)) < alcances[i] - (d[c.k] >= 0 ? 1 : 0))) continue;
          const azar = new Azar(semilla(`${region}:${m.id}:${puestos.length + 1}`));
          const gira = libres.length >= 2 && azar.prob(25);
          const usadas = gira ? libres.slice(0, Math.min(libres.length, 3)) : [libres[0]];
          puestos.push({ ...c, usadas, gira, azar });
          ocupadas.add(c.k);
          for (const o of usadas) for (const q of o.ve) vistas.add(q);
          dists = grupos.map((g) => recorrer(m, g, ocupadas));
          alcances = dists.map(cuantasLlega);
        }
        mirarMas(m, puestos, ocupadas, vistas, camino, `${region}:${m.id}`);
      }
      // quién es cada uno
      const clasesUsadas = new Set();
      for (const [n, c] of puestos.entries()) {
        const clave = `${PREFIJO}${m.id.replace(/\./g, '-')}-${n + 1}`;
        const azar = c.azar;
        const libresClase = clasesAqui.filter((x) => !clasesUsadas.has(x));
        const clase = (libresClase.length ? libresClase : clasesAqui)[azar.entero((libresClase.length ? libresClase : clasesAqui).length)];
        clasesUsadas.add(clase);
        const fila = filas.get(clase)[azar.entero(filas.get(clase).length)];
        const ella = deEllas.has(sprites[fila].g);
        const nombres = lista(conf.nombres?.[ella ? 'ella' : 'el']).filter((x) => typeof x === 'string' && x);
        let nombre = clase;
        for (let i = 0, h = semilla(clave); i < nombres.length; i++) {
          const prueba = `${clase} ${nombres[(h + i) % nombres.length]}`.slice(0, 24);
          if (!llamados.has(prueba)) { nombre = prueba; break; }
        }
        llamados.add(nombre);
        const dichos = conf.clases?.[clase] ?? {};
        const gen = conf.generico ?? {};
        const frase = (tipo) => {
          const propias = lista(dichos[tipo]), generales = lista(gen[tipo]);
          const bolsa = propias.length && (!generales.length || azar.prob(60)) ? propias : generales;
          return bolsa.length ? [String(bolsa[azar.entero(bolsa.length)]).replaceAll('{region}', conf.nombre ?? region)] : undefined;
        };
        const equipo = armarEquipo(cat, { tipos: tiposDe(clase), salvajes, niveles: lugar.niveles, azar });
        if (!equipo.length) { avisos.push(`${m.nombre} (${m.id}): no salió equipo para ${nombre}`); continue; }
        const dir = c.usadas[0].d;
        p.entrenadores.push({
          clave, tipo: 'ruta', mapa: m.id, x: c.x, y: c.y, s: fila, dir,
          mov: c.gira ? 'mirar' : 'quieto', ...(c.gira ? { dirs: c.usadas.map((o) => o.d) } : {}),
          ...(c.alerta ? { alerta: true } : {}), vista: c.vista, nombre, estilo: 'entrenador', reto: frase('reto'), vencido: frase('vencido'), equipo,
        });
      }
      resumen.push({ lugar: lugar.nombre, mapa: m.id, objetivo, puestos: puestos.length, niveles: lugar.niveles });
    }
  }
  return { proyecto: p, resumen, avisos };
}

// ------------------------------------------------------------------------------------------------- desde la consola
function main() {
  const args = process.argv.slice(2);
  const op = { region: null, proyecto: null, quitar: false };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--quitar') op.quitar = true;
    else if (args[i] === '--proyecto') op.proyecto = args[++i];
    else if (!args[i].startsWith('-') && !op.region) op.region = args[i];
    else { console.log('Uso: node herramientas/poblar.mjs <región> [--proyecto proyectos/x.json] [--quitar]'); process.exit(args[i] === '--ayuda' ? 0 : 1); }
  }
  if (!op.region || !/^[a-z]{1,20}$/.test(op.region)) { console.error('Dime la región: node herramientas/poblar.mjs hoenn'); process.exit(1); }
  const conf = leerReceta(op.region);
  if (!conf) { console.error(`No existe herramientas/poblar/${op.region}.json (cópialo de hoenn.json y ajústalo).`); process.exit(1); }
  const datos = cargarDatos(path.join(APP, 'datos', 'combate'));
  if (!datos) { console.error('Faltan datos/combate (corre el extractor con tu ROM).'); process.exit(1); }
  const indice = JSON.parse(fs.readFileSync(path.join(APP, 'datos', 'indice.json'), 'utf8'));
  const dirMapas = path.join(APP, 'datos', 'mapas');
  const mapas = fs.readdirSync(dirMapas).filter((f) => /^\d+\.\d+\.json$/.test(f))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dirMapas, f), 'utf8'))).filter((m) => m.region === conf.region);
  if (!mapas.length) { console.error(`No hay mapas de ${conf.region} en datos/ (corre el extractor con tu ROM).`); process.exit(1); }
  const reglas = JSON.parse(fs.readFileSync(path.join(APP, 'historia', 'entrenadores.json'), 'utf8'));
  const archivo = op.proyecto ? path.resolve(op.proyecto) : path.join(APP, 'proyectos', `${conf.proyecto}.json`);
  const nombre = path.basename(archivo, '.json');
  if (!NOMBRE_PROYECTO.test(nombre)) { console.error(`El nombre del proyecto (${nombre}) solo puede llevar minúsculas, números y guiones.`); process.exit(1); }
  let proyecto = null;
  if (fs.existsSync(archivo)) {
    proyecto = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    if (proyecto.region && proyecto.region !== conf.region) { console.error(`${nombre}.json es de ${proyecto.region}, no de ${conf.region}.`); process.exit(1); }
    if (proyecto.entrenadores?.some((e) => e.entrenadorRom !== undefined)) {
      console.error(`${nombre}.json lleva los entrenadores de la ROM y esto los reemplazaría por inventados. Usa otro archivo: --proyecto proyectos/otro.json`);
      process.exit(1);
    }
  }
  const t0 = Date.now();
  const r = poblar({ conf, mapas, datos, sprites: indice.npcs, clases: reglas.clases, ellas: reglas.ellas, proyecto, quitar: op.quitar });
  r.proyecto.nombre = nombre;
  r.proyecto.region ??= conf.region;
  // gimnasios, Alto Mando, transportes y MO (si la receta los trae); revisa que se llegue a cada gimnasio
  let liga = null;
  if (conf.gimnasios || conf.liga || conf.transportes || op.quitar) {
    const ini = indice.regiones?.[conf.region]?.inicio;
    const m0 = mapas.find((m) => m.id === ini);
    liga = armarLiga({
      conf, mapas, datos, sprites: indice.npcs, clases: reglas.clases, ellas: reglas.ellas, proyecto: r.proyecto, quitar: op.quitar,
      inicio: m0 ? [m0.id, ...m0.inicio] : null,
    });
    r.proyecto = liga.proyecto;
    r.avisos.push(...liga.avisos);
  }
  // la misma revisión que hace el juego al cargarlo
  const porId = new Map(mapas.map((m) => [m.id, prepararMapa(structuredClone(m))]));
  const revision = limpiarProyecto(r.proyecto, { mapa: (id) => porId.get(id) ?? null, datos, sprites: indice.npcs });
  for (const a of [...r.avisos, ...revision.avisos]) console.warn(`Aviso: ${a}`);
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
  fs.writeFileSync(`${archivo}.tmp`, `${JSON.stringify(r.proyecto, null, 1)}\n`);
  fs.renameSync(`${archivo}.tmp`, archivo);
  const autos = r.proyecto.entrenadores.filter(esAuto).length;
  const tuyos = r.proyecto.entrenadores.length - autos;
  if (op.quitar) { console.log(`Listo: quité los automáticos de ${path.relative(process.cwd(), archivo)} (quedan ${tuyos} tuyos).`); return; }
  const porLugar = new Map();
  for (const x of r.resumen) {
    const a = porLugar.get(x.lugar) ?? { n: 0, niveles: x.niveles };
    a.n += x.puestos;
    porLugar.set(x.lugar, a);
  }
  for (const [lugar, a] of porLugar) console.log(`  ${lugar.padEnd(18)} ${String(a.n).padStart(3)}  (nivel ${a.niveles[0]}-${a.niveles[1]})`);
  for (const linea of liga?.resumen ?? []) console.log(linea);
  console.log(`Listo en ${((Date.now() - t0) / 1000).toFixed(1)} s: ${autos} entrenadores automáticos y ${tuyos} tuyos en ${path.relative(process.cwd(), archivo)}.`);
  console.log('Reinicia el servidor de la región para verlos; en el editor recarga la página.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
