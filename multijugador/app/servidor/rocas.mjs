// Las rocas de FUERZA: se empujan de una casilla en una casilla, como en el juego. Le hablas a una y, si puedes usar FUERZA, vale
// para todas las del mapa hasta que salgas; al volver a entrar están en su lugar. Las que caen por un hueco aparecen en el
// piso de abajo, y eso (y las barreras que abren en la CALLE VICTORIA) se queda hecho para siempre: Acertijos.fijar.
// Cada quien mueve las suyas. Cuáles son viene en `rocas` del mapa (herramientas/acertijos.mjs).
//
// En lo que lleva hecho (j.vista.est): f = 1 si ya usó FUERZA aquí, m = [npc, x, y, npc, x, y...] las que movió (x = FUERA: cayó)
import { DIRECCIONES, celda, puedePisar } from '../publico/reglas.js';

const FUERA = 9999;
const deMapa = (base) => (Array.isArray(base?.rocas?.r) ? base.rocas.r : []);

export const hayRocas = (base) => deMapa(base).length > 0;
export const rocasNuevas = () => ({ f: 0, m: [] });
export const esRoca = (base, i) => deMapa(base).some(([k]) => k === i);

const movida = (e, i) => { for (let k = 0; k < e.m.length; k += 3) if (e.m[k] === i) return [e.m[k + 1], e.m[k + 2]]; return null; };
function mover(e, i, x, y) {
  for (let k = 0; k < e.m.length; k += 3) if (e.m[k] === i) { e.m[k + 1] = x; e.m[k + 2] = y; return; }
  e.m.push(i, x, y);
}

// Dónde están para j las que no están en su sitio (o no están): en r.npcs, como las estatuas de los gimnasios
export function verRocas({ a, j, base, e, r }) {
  const hechas = a.fijo(j);
  for (const [i, bandera, , escondida] of deMapa(base)) {
    const n = base.npcs[i], en = movida(e, i), falta = escondida ? !hechas.has(bandera) : Boolean(bandera) && hechas.has(bandera);
    if (!n) continue;
    if (falta || en?.[0] === FUERA) r.npcs.set(i, { x: n.x, y: n.y, dir: 1, quitado: true });
    else if (en) r.npcs.set(i, { x: en[0], y: en[1], dir: 1 });
  }
}

// La que aparece abajo cuando una cae: la suya, o la primera que falte de ese piso
function abajo(a, j, base, i) {
  const suya = deMapa(base).find(([k]) => k === i)?.[2];
  if (suya) return suya;
  const w = base.warps?.find((q) => q && base.rocas.huecos?.includes(q.y * base.ancho + q.x));
  return deMapa(a.juego.mapas.get(w?.a)).find(([, bandera, , escondida]) => escondida && !a.fijo(j).has(bandera))?.[1] ?? 0;
}

// Empuja la roca que tiene enfrente. Devuelve { i, x, y, cae, boton } o null si no se mueve
export function empujar(a, j, dir) {
  const base = a.juego.mapas.get(j.mapa), mapa = a.juego.mapaDe(j), e = j.vista?.est;
  if (!e?.f || j.surf || !hayRocas(base)) return null;
  const [dx, dy] = DIRECCIONES[dir], x = j.x + dx, y = j.y + dy, lista = a.juego.npcs.de(mapa);
  const i = lista.findIndex((s, k) => s && !s.quitado && s.x === x && s.y === y && esRoca(base, k));
  const c = celda(mapa, x, y), nx = x + dx, ny = y + dy, k = ny * base.ancho + nx;
  if (i < 0 || c === null || celda(mapa, nx, ny) === null) return null;
  const cae = base.rocas.huecos?.includes(k) === true;
  // (en la ROM el hueco es una pared para quien camina: solo las rocas caen)
  if ((!cae && !puedePisar(mapa, nx, ny, (c & 15) === 15 ? base.npcs[i].e ?? 0 : c & 15)) || a.juego.npcs.en(mapa, nx, ny, j)) return null;
  if (!cae && (mapa.warps ?? []).some((w) => w?.tipo && w.x === nx && w.y === ny)) return null; // no tapa una salida
  mover(e, i, cae ? FUERA : nx, ny);
  let boton = false;
  if (cae) {
    const [, bandera] = deMapa(base).find(([q]) => q === i), otra = abajo(a, j, base, i);
    if (bandera && otra) a.fijar(j, bandera, otra);
    else if (otra) a.fijar(j, otra);
  } else {
    const b = base.acertijo?.tipo === 'barreras' ? base.acertijo.botones.find((q) => q.en[0] === nx && q.en[1] === ny) : null;
    if (b && !a.fijo(j).has(b.hecho)) { a.fijar(j, b.hecho); boton = true; }
  }
  return { i, x: nx, y: ny, cae, boton };
}

// Regresa las de este mapa a su lugar, si no hay nadie ahí (por si se atoraron)
export function regresar(a, j) {
  const e = j.vista?.est, base = a.juego.mapas.get(j.mapa);
  if (!e) return;
  e.m = e.m.filter((_, k) => { const i = e.m[k - k % 3], n = base.npcs[i]; return n && n.x === j.x && n.y === j.y; });
}
