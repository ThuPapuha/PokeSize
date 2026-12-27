// A qué partes de una región se llega desde su inicio: camina como el juego (colisión, elevación, puertas, salidas,
// bordes con otros mapas y bordillos) con las mismas reglas que el servidor (pasoPosible de publico/reglas.js: SURF y
// CASCADA si se pueden usar), sin pasar por donde hay alguien parado. Lo usan herramientas/liga.mjs (que se llegue a
// cada gimnasio en orden) y las pruebas.
import { DIRECCIONES, celda, cruce, warpEn, pasoPosible, esAgua, puedePisar } from '../publico/reglas.js';

const PASOS = Object.entries(DIRECCIONES).map(([d, [dx, dy]]) => [Number(d), dx, dy]);
const USABLES = new Set(['pisar', 'flecha', 'puerta']); // las de tipo null son de llegada o las abre un script
const ESTADOS = 32; // elevación (0-15) + 16 si surfea

// Llegar por el warp w (de otro mapa): a la casilla de su warp de llegada o, si es una puerta, a las de al lado
function llegadas(mapas, w, f) {
  const m = mapas.get(w.a);
  const d = m?.warps?.[w.w];
  if (!d) return;
  for (const [, dx, dy] of [[0, 0, 0], ...PASOS]) {
    const x = d.x + dx, y = d.y + dy;
    if (celda(m, x, y) !== null && puedePisar(m, x, y, 0)) f(m.id, x, y, celda(m, x, y) & 15, esAgua(m, x, y));
  }
}

// Cada casilla a la que se llega de un paso desde (id, x, y) a elevación e (surfeando o no): f(id, x, y, e, surf).
// Escaleras, alfombras y entradas de cueva (el warp donde estás), puertas delante, el mapa de al lado en los bordes.
function vecinos(mapas, id, x, y, e, surf, puede, f) {
  const m = mapas.get(id);
  const i = warpEn(m, x, y, e, (w) => USABLES.has(w.tipo));
  if (i >= 0) llegadas(mapas, m.warps[i], f);
  for (const [dir, dx, dy] of PASOS) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= m.ancho || ny >= m.alto) { // al borde: el mapa de al lado
      const c = cruce(m, nx, ny);
      const v = c && mapas.get(c.a);
      const r = v && pasoPosible(v, c.x, c.y, c.x, c.y, dir, { elev: e, surf }, puede);
      if (r && !r.salto) f(c.a, c.x, c.y, r.elev, r.surf);
      continue;
    }
    if (m.puertasSet.has(ny * m.ancho + nx)) {
      const j = surf ? -1 : warpEn(m, nx, ny, e, (w) => USABLES.has(w.tipo));
      if (j >= 0) llegadas(mapas, m.warps[j], f);
      continue;
    }
    const r = pasoPosible(m, x, y, nx, ny, dir, { elev: e, surf }, puede);
    if (r) f(id, r.x, r.y, r.elev, r.surf);
  }
}

// ¿Se llega a una casilla junto a (x, y) de ese mapa? ya: Set de casillas a las que se llega
const junto = (m, ya, x, y) => Boolean(m && ya) && PASOS.some(([, dx, dy]) => celda(m, x + dx, y + dy) !== null && ya.has((y + dy) * m.ancho + x + dx));

// mapas: Map id -> mapa ya preparado (prepararMapa); inicio: [id, x, y] o varios [[id, x, y], ...];
// tapada(id, x, y): si ahí hay alguien que no deja pasar; puede: { surf, cascada } (las MO que ya se pueden usar);
// viajes: [{ mapa, x, y, destino: { mapa, x, y } }] (quien te lleva a otro lado: barquero, teleférico...), se usan
// si se llega junto a ellos. distancias: un Map vacío para llenarlo con id -> Int32Array (pasos hasta cada casilla,
// -1 si no se llega; una salida o un viaje cuenta como un paso).
// Devuelve Map id -> Set de casillas (y*ancho+x) a las que se llega.
export function recorrerRegion(mapas, inicio, tapada = () => false, puede = {}, viajes = [], distancias = null) {
  const llega = new Map();
  const visto = new Map();
  const cola = [];
  let d = 0; // pasos de lo que se está sacando de la cola
  const poner = (id, x, y, e, surf) => {
    const m = mapas.get(id);
    if (!m || x < 0 || y < 0 || x >= m.ancho || y >= m.alto || tapada(id, x, y)) return;
    const k = y * m.ancho + x, s = e + (surf ? 16 : 0);
    if (!visto.has(id)) {
      visto.set(id, new Uint8Array(m.ancho * m.alto * ESTADOS));
      llega.set(id, new Set());
      distancias?.set(id, new Int32Array(m.ancho * m.alto).fill(-1));
    }
    const v = visto.get(id);
    if (v[k * ESTADOS + s]) return;
    v[k * ESTADOS + s] = 1;
    llega.get(id).add(k);
    const dist = distancias?.get(id);
    if (dist && dist[k] < 0) dist[k] = d;
    cola.push(id, x, y, s, d);
  };
  for (const [id, x, y] of Array.isArray(inicio[0]) ? inicio : [inicio]) {
    const m = mapas.get(id);
    if (m) poner(id, x, y, celda(m, x, y) & 15, false);
  }
  const usados = new Set();
  for (let i = 0; ; i += 5) {
    if (i >= cola.length) { // ¿alguien que te lleve a otro lado, ahora que se llega a su lado?
      for (const [n, v] of viajes.entries()) {
        if (usados.has(n) || !junto(mapas.get(v.mapa), llega.get(v.mapa), v.x, v.y)) continue;
        usados.add(n);
        const m = mapas.get(v.destino?.mapa);
        if (m) poner(m.id, v.destino.x, v.destino.y, celda(m, v.destino.x, v.destino.y) & 15, esAgua(m, v.destino.x, v.destino.y));
      }
      if (i >= cola.length) break;
    }
    d = cola[i + 4] + 1;
    vecinos(mapas, cola[i], cola[i + 1], cola[i + 2], cola[i + 3] & 15, cola[i + 3] >= 16, puede, poner);
  }
  return llega;
}

// Los ascensores (un actor con `ascensor.pisos` en la historia) como viajes: del panel a la puerta de cada piso
export function viajesDeAscensores(mapas, actores = {}) {
  return Object.values(actores).filter((a) => Array.isArray(a?.ascensor?.pisos)).flatMap((a) => a.ascensor.pisos.map(([, id]) => {
    const w = mapas.get(id)?.warps.find((q) => q?.a === a.mapa);
    return w ? { mapa: a.mapa, x: a.x, y: a.y, destino: { mapa: id, x: w.x, y: w.y }, ...(a.ascensor.abre ? { abre: a.ascensor.abre } : {}) } : null;
  }).filter(Boolean));
}

// Las escenas sueltas que te mueven por el mismo mapa (`para`: los carros del gimnasio de AZALEA, los remolinos), como viajes.
// escenas: las de la historia; cine: datos/cinematicas.json (escenas)
export function viajesDeCarros(escenas = [], cine = {}) {
  return escenas.filter((e) => e?.para === true).flatMap((e) => {
    const d = cine[[e.cine ?? e.id].flat()[0].split('#')[0]];
    return Object.entries(d?.claves ?? {}).map(([k, v]) => {
      const [x, y] = k.split(',').map(Number), [fx, fy] = d.guiones[v].at(-1).fin;
      return { mapa: d.mapa, x, y, destino: { mapa: d.mapa, x: fx, y: fy }, ...(e.desde ? { abre: e.desde } : {}) };
    });
  });
}

// El camino que pide quitar menos gente: costo(id, x, y) es 0 (libre), 1 (alguien que se puede quitar) o Infinity
// (no se pasa); meta(id, x, y): si ahí ya se llegó. Devuelve las casillas de costo 1 del camino ([[id, x, y], ...];
// vacío si no hace falta quitar a nadie) o null si no se llega ni quitando a todos.
export function caminoMasBarato(mapas, inicio, costo, meta, puede = {}, viajes = []) {
  const base = new Map(); // id -> dónde empiezan sus estados en la numeración de todos
  let total = 0;
  for (const m of mapas.values()) { base.set(m.id, total); total += m.ancho * m.alto * ESTADOS; }
  const dist = new Map(), padre = new Map(), datos = new Map(); // estado -> ...
  let nivel = [], siguiente = [], actual = 0;
  const llegados = new Map(); // id -> Map casilla -> estado con que se llegó (para los viajes)
  const usados = new Set();
  const relajar = (de, id, x, y, e, surf) => {
    const m = mapas.get(id);
    if (!m || x < 0 || y < 0 || x >= m.ancho || y >= m.alto) return;
    const c = costo(id, x, y);
    if (!Number.isFinite(c)) return;
    const st = base.get(id) + (y * m.ancho + x) * ESTADOS + e + (surf ? 16 : 0);
    const nd = actual + c;
    if (dist.has(st) && dist.get(st) <= nd) return;
    dist.set(st, nd);
    padre.set(st, de);
    datos.set(st, [id, x, y, e, surf, c]);
    (c ? siguiente : nivel).push(st);
  };
  for (const [id, x, y] of Array.isArray(inicio[0]) ? inicio : [inicio]) {
    const m = mapas.get(id);
    if (m) relajar(-1, id, x, y, celda(m, x, y) & 15, false);
  }
  for (;;) {
    if (!nivel.length) { // sin más de este costo: los viajes a los que ya se llega, y luego el costo siguiente
      for (const [n, v] of viajes.entries()) {
        const mv = mapas.get(v.mapa), ya = llegados.get(v.mapa);
        if (usados.has(n) || !junto(mv, ya, v.x, v.y)) continue;
        usados.add(n);
        const m = mapas.get(v.destino?.mapa);
        const lado = PASOS.map(([, dx, dy]) => ya.get((v.y + dy) * mv.ancho + v.x + dx)).find((st) => st !== undefined);
        if (m) relajar(lado ?? -1, m.id, v.destino.x, v.destino.y, celda(m, v.destino.x, v.destino.y) & 15, esAgua(m, v.destino.x, v.destino.y));
      }
      if (!nivel.length) {
        if (!siguiente.length) break; // ni viajes ni nadie más que quitar
        nivel = siguiente; siguiente = []; actual++; continue;
      }
    }
    const st = nivel.pop();
    if (dist.get(st) !== actual) continue; // ya se llegó más barato
    const [id, x, y, e, surf] = datos.get(st);
    if (!llegados.has(id)) llegados.set(id, new Map());
    if (!llegados.get(id).has(y * mapas.get(id).ancho + x)) llegados.get(id).set(y * mapas.get(id).ancho + x, st);
    if (meta(id, x, y)) { // de vuelta por el camino: a quién hay que quitar
      const quitar = [];
      for (let s = st; s >= 0; s = padre.get(s)) {
        const [i2, x2, y2, , , c] = datos.get(s);
        if (c) quitar.push([i2, x2, y2]);
      }
      return quitar.reverse();
    }
    vecinos(mapas, id, x, y, e, surf, puede, (i2, x2, y2, e2, s2) => relajar(st, i2, x2, y2, e2, s2));
  }
  return null;
}
