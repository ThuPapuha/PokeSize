// Lo que comparten el servidor (servidor/bases.mjs) y el navegador (publico/base.js) sobre las BASES SECRETAS: dónde cabe cada
// decoración y qué casillas cambia, con las reglas de la ROM (decoration.c). `datos` es datos/bases.json (herramientas/bases.mjs).
export const MAX_DECO = 16; // las que caben en una base
export const CATEGORIAS_DECO = ['Mesas', 'Sillas', 'Plantas', 'Adornos', 'Tapetes', 'Pósteres', 'Muñecos', 'Cojines'];
// Cómo se comporta una pieza (MB_* de la ROM)
export const MB_DECO = { chico: 0xB5, grande: 0xC3, globo: 0xB8, arena: 0xBF, nota: 0xBD, agujero: 0xC2 };
const TABLA = 33, NOTA_DO = 51;
const SUELO = { pisar: new Set([1]), estorbar: new Set([0, 2]) };

// Las casillas de una decoración puesta con su esquina de abajo a la izquierda en (x, y): [[x, y, número de pieza (0...)]]
export function casillasDe(d, x, y) {
  const r = [];
  for (let k = 0; k < d.w * d.h; k++) r.push([x + k % d.w, y - d.h + 1 + Math.floor(k / d.w), k]);
  return r;
}

// Cómo quedan las casillas con esas decoraciones ([[número, x, y]...]): Map(casilla -> { pieza, celda, empuje?, mb, d }) y los muñecos encima
export function componer(datos, mapa, deco, rotas = []) {
  const suelo = mapa.acertijo.suelo, piso = new Map(), munecos = [];
  deco.forEach(([n, x, y], lugar) => {
    const d = datos.deco[n];
    if (!d || rotas.includes(lugar)) return;
    if (d.p === 4) { munecos.push([x, y, n, lugar]); return; }
    for (const [cx, cy, k] of casillasDe(d, x, y)) {
      const c = cy * mapa.ancho + cx, pared = d.p === 2 && k < d.w && suelo[c] === 'm', pieza = pared ? d.s[k] : d.t[k];
      const [mb, tapa, elev, empuje] = datos.piezas[pieza], solida = mb === 0xB9 || (!SUELO.pisar.has(d.p) && tapa) || d.p === 3 || pared;
      piso.set(c, { pieza, celda: ((solida ? 1 : 0) << 4) | (elev >= 0 ? elev : mapa.celdas[c] & 15), empuje, mb, lugar, n });
    }
  });
  for (const [x, y] of munecos) { const c = y * mapa.ancho + x, q = piso.get(c); if (q) q.celda |= 16; }
  return { piso, munecos };
}

export const parchesDe = ({ piso }) => [...piso].map(([c, q]) => (q.empuje ? [c, q.pieza, q.celda, 0, q.empuje] : [c, q.pieza, q.celda]));

// ¿Cabe la decoración n con su esquina de abajo a la izquierda en (x, y)? Devuelve '' o por qué no
export function porQueNo(datos, mapa, deco, n, x, y) {
  const d = datos.deco[n], suelo = mapa.acertijo.suelo, { piso, munecos } = componer(datos, mapa, deco);
  if (!d) return 'No conozco esa decoración.';
  if (deco.length >= MAX_DECO) return `En la BASE solo caben ${MAX_DECO} decoraciones.`;
  const hay = (c) => munecos.some(([mx, my]) => my * mapa.ancho + mx === c);
  const puerta = mapa.warps?.find(Boolean), estorba = (cx, cy) => (mapa.npcs ?? []).some((p) => p && p.x === cx && p.y === cy) || (puerta && puerta.x === cx && Math.abs(puerta.y - cy) < 2)
    || (mapa.acertijo.pc[0] === cx && mapa.acertijo.pc[1] + 1 === cy);
  const filas = d.p === 4 ? [[x, y, 0]] : casillasDe(d, x, y);
  for (const [cx, cy, k] of filas) {
    if (cx < 0 || cy < 0 || cx >= mapa.ancho || cy >= mapa.alto) return 'Ahí no cabe.';
    const c = cy * mapa.ancho + cx, q = piso.get(c), arriba = d.p === 2 && k < d.w;
    if (d.p === 4) {
      if (!q || (q.mb !== MB_DECO.grande && (d.h > 1 || q.mb !== MB_DECO.chico))) return d.h > 1 ? 'Los MUÑECOS grandes van en el centro de una mesa o de un tapete grandes.' : 'Los MUÑECOS y los COJINES van encima de una mesa o de un tapete.';
      if (hay(c)) return 'Ahí ya hay algo.';
      continue;
    }
    if (d.p === 3) { if (suelo[c] !== 'm' || q) return 'Los PÓSTERES van en la pared del fondo.'; continue; }
    if (q || hay(c)) return 'Ahí ya hay algo.';
    if (suelo[c] !== 's' && !(arriba && suelo[c] === 'm') && !(n === TABLA && suelo[c] === 'h')) return 'Ahí no cabe.';
    if (estorba(cx, cy) && !SUELO.pisar.has(d.p)) return 'Ahí taparía el paso.';
  }
  return '';
}

// Al guardar una, los muñecos que tenía encima se guardan con ella. Devuelve lo que queda
export function sinDecoracion(datos, mapa, deco, lugar) {
  const [n, x, y] = deco[lugar], d = datos.deco[n], suyas = d.p === 4 ? new Set() : new Set(casillasDe(d, x, y).map(([a, b]) => `${a},${b}`));
  return deco.filter(([m, a, b], k) => k !== lugar && !(datos.deco[m].p === 4 && suyas.has(`${a},${b}`)));
}

export const notaDe = (n) => n - NOTA_DO; // 0 a 7: la del tapete
