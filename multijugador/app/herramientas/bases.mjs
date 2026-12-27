// Las BASES SECRETAS de Hoenn: los 75 lugares donde se pueden hacer (BG_EVENT_SECRET_BASE), los 24 interiores y las 120
// decoraciones, con las reglas de la ROM (decoration.c). La ROM solo se lee. Lo usa acertijos.mjs:
//   rutas (0.25...)   acertijo { tipo: 'bases', mira: [[x, y]...], sitios: [[x, y, número, parche con la entrada abierta]...] }
//   25.0 a 25.23      acertijo { tipo: 'base', mira: [PC], pc: [x, y], suelo: 'una letra por casilla' }  s: se puede decorar,
//                     m: la pared del fondo (pósteres), h: agujero (la TABLA), n: nada. Sus piezas, las mismas y en el mismo orden en los 24
// y escribe datos/bases.json: { deco: [null, { n, p, w, h, c, v, t, m? }...], piezas: [[comportamiento, colisión, elevación | -1, empuje?]...],
//   sitios: { número: [mapa, x, y] }, interiores: [[mapa, x, y]...], tiendas: { mapa: { NPC: [números que vende] } } }  y datos/interfaz/munecos.png
//   p: dónde va (0 suelo y estorba, 1 suelo y se pisa, 2 la fila de arriba tapa, 3 pared, 4 muñeco: sobre una mesa o un tapete),
//   c: categoría, v: precio, t: sus piezas de izquierda a derecha y de arriba abajo, m: [fila, ancho, alto] en munecos.png
import fs from 'node:fs';
import path from 'node:path';
import { leerTexto } from './rom.mjs';
import { leerMapa, metatile, comportamiento, bloqueEn } from './mapas.mjs';
import { HojaNpcs } from './npcs.mjs';
import { guionesDe, seguir } from './acertijos.mjs';

const DECO = 0x123C9F0, LARGO = 32, CUANTAS = 121, FORMAS = [[1, 1], [2, 1], [3, 1], [4, 2], [2, 2], [1, 2], [1, 3], [2, 4], [3, 3], [3, 2]];
const LLEGADAS = 0x1211C00, TAPAS = 0x1211BE4, NUM_TAPAS = 7; // [mapa, warp, x, y] de cada interior; [cerrada, abierta]
const ALTURAS = { 38: 0x123E0CC, 34: 0x123E0D4 }; // la elevación de cada pieza del PODIO y del TOBOGÁN
const GRUPO = 25, INTERIORES = 24, BG_BASE = 8, SECUNDARIOS = 0x200;
const MB = { NORMAL: 0, PC: 0xB0, DUENO: 0xB3, IMPASABLE: 0xB9, PARED: 0xB7, AGUJERO: 0xC2, BAJA: 0x47 };
const GFX_DUENO = 9; // OBJ_EVENT_GFX_YOUNGSTER

// Quien vende decoraciones (pokemartdecoration): en la ROM, solo los dos de la tienda de CIUDAD ARBORADA
const TIENDA = [12, 9], VENDE = 0x87;
function tiendas(rom, grupos) {
  const r = {};
  for (const [i, { ptr }] of guionesDe(rom, grupos, leerMapa(rom, grupos, ...TIENDA)).npcs) {
    const op = rom.esPtr(ptr) && seguir(rom, ptr).find(([o]) => o === VENDE);
    if (!op) continue;
    const l = [];
    for (let q = rom.off(op[4](0)); rom.u16(q); q += 2) l.push(rom.u16(q));
    r[i] = l;
  }
  return { [TIENDA.join('.')]: r };
}

export const esInterior = (id) => { const [g, n] = id.split('.').map(Number); return g === GRUPO && n < INTERIORES; };

function lugares(rom, m) {
  const o = m.eventos, p = rom.u32(o + 16), r = [];
  for (let i = 0; rom.esPtr(p) && i < rom.u8(o + 3); i++) { const q = rom.off(p) + 12 * i; if (rom.u8(q + 5) === BG_BASE) r.push([rom.u16(q), rom.u16(q + 2), rom.u32(q + 8)]); }
  return r;
}

// Las decoraciones con sus piezas (ids de metatile) y la lista de piezas de todas
const memo = new WeakMap();
function decoraciones(rom) {
  if (memo.has(rom)) return memo.get(rom);
  const deco = [null], ids = [], alturas = [], pieza = (id, e = -1) => { let k = ids.findIndex((v, i) => v === id && alturas[i] === e); if (k < 0) { k = ids.push(id) - 1; alturas.push(e); } return k; };
  for (let i = 1; i < CUANTAS; i++) {
    const q = DECO + LARGO * i, [w, h] = FORMAS[rom.u8(q + 18)], p = rom.u8(q + 17), t = rom.off(rom.u32(q + 28));
    if (rom.u8(q) !== i) throw new Error(`la decoración ${i} no está donde se esperaba`);
    const d = { n: leerTexto(rom, q + 1, 16), p, w, h, c: rom.u8(q + 19), v: rom.u16(q + 20) };
    if (p === 4) d.g = rom.u16(t);
    else {
      d.t = Array.from({ length: w * h }, (_, k) => pieza(SECUNDARIOS + rom.u16(t + 2 * k), ALTURAS[i] ? rom.u8(ALTURAS[i] + k) : -1));
      if (p === 2) for (let k = 0; k < w; k++) (d.s ??= []).push(pieza((SECUNDARIOS + rom.u16(t + 2 * k)) | 1)); // la fila de arriba, delante de la pared
    }
    deco.push(d);
  }
  const r = { deco, ids, alturas };
  memo.set(rom, r);
  return r;
}

// El acertijo de un mapa, si tiene que ver con las bases. p: sus Piezas
export function basesDe(rom, m, id, p) {
  if (esInterior(id)) {
    let pc = null, suelo = '';
    for (let y = 0; y < m.alto; y++) for (let x = 0; x < m.ancho; x++) {
      const b = comportamiento(rom, m, x, y), solida = (bloqueEn(m, x, y) >> 10) & 3;
      if (b === MB.PC) pc = [x, y];
      suelo += b === MB.NORMAL && !solida ? 's' : b === MB.PARED ? 'm' : b === MB.AGUJERO ? 'h' : 'n';
    }
    const { ids } = decoraciones(rom);
    p.ids.push(...ids); // en su orden: la misma lista para los 24
    return { tipo: 'base', mira: [pc], pc, suelo, hablan: [1] };
  }
  const l = lugares(rom, m);
  if (!l.length) return null;
  const tapa = new Map(Array.from({ length: NUM_TAPAS }, (_, k) => [rom.u16(TAPAS + 4 * k), rom.u16(TAPAS + 4 * k + 2)]));
  return {
    tipo: 'bases', mira: l.map(([x, y]) => [x, y]),
    sitios: l.map(([x, y, n]) => {
      const abierta = tapa.get(bloqueEn(m, x, y) & 0x3FF);
      if (!abierta) throw new Error(`${id}: no sé cómo se abre la base de (${x}, ${y})`);
      return [x, y, n, p.parche(x, y, abierta | (bloqueEn(m, x, y) & 0xC00)).slice(0, 3)];
    }),
  };
}

// El interior ya sacado: sin los muñecos de adorno de la ROM, y su dueño donde se para
export function prepararInterior(rom, m, datos, fila) {
  let x = 0, y = 0;
  for (let i = 0; i < m.ancho * m.alto; i++) if (comportamiento(rom, m, i % m.ancho, Math.floor(i / m.ancho)) === MB.DUENO) [x, y] = [i % m.ancho, Math.floor(i / m.ancho)];
  datos.npcs = [{ i: 1, x, y, e: bloqueEn(m, x, y) >> 12, s: Math.max(0, fila(GFX_DUENO)), mov: 'quieto', dir: 1, textos: ['…'] }];
}

export function escribirBases(rom, grupos, datos) {
  const { deco, ids, alturas } = decoraciones(rom), base = leerMapa(rom, grupos, GRUPO, 0), hoja = new HojaNpcs(rom), sitios = {};
  const lista = deco.map((d) => { if (!d) return null; const { g, ...r } = d; if (g !== undefined) r.m = hoja.sprite(g); return r; });
  const { img, sprites } = hoja.dibujar();
  for (const d of lista) if (d?.m !== undefined) { if (d.m < 0) throw new Error(`sin dibujo: ${d.n}`); const s = sprites[d.m]; d.m = [s.y, s.w, s.h]; }
  for (const f of fs.readdirSync(path.join(datos, 'mapas'))) {
    const id = /^(0\.\d+)\.json$/.exec(f)?.[1];
    if (!id) continue;
    for (const [x, y, n] of lugares(rom, leerMapa(rom, grupos, ...id.split('.').map(Number)))) sitios[n] = [id, x, y];
  }
  const piezas = ids.map((t, k) => {
    const a = metatile(rom, base, t).atributo, b = a & 0xFF;
    return [b, a >> 12 ? 1 : 0, alturas[k], ...(b === MB.BAJA ? ['v1'] : [])];
  });
  const interiores = Array.from({ length: INTERIORES }, (_, k) => { const o = LLEGADAS + 4 * k; return [`${GRUPO}.${rom.u8(o)}`, rom.u8(o + 2), rom.u8(o + 3)]; });
  fs.writeFileSync(path.join(datos, 'interfaz', 'munecos.png'), img.png());
  fs.writeFileSync(path.join(datos, 'bases.json'), JSON.stringify({ version: 1, deco: lista, piezas, sitios, interiores, tiendas: tiendas(rom, grupos) }));
  return { deco: lista.length - 1, sitios: Object.keys(sitios).length };
}
