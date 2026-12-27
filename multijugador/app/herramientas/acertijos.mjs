// Los acertijos de la ROM (interruptores, puertas, hielo que se rompe, estatuas que se mueven...) y el suelo que te mueve
// solo. La ROM solo se lee: aquí se anota dónde están y qué casillas cambian; la lógica es de servidor/acertijos.mjs (cada
// jugador tiene los suyos) y publico/acertijos.js los dibuja. Añade a los mapas ya sacados:
//   empujes   { tipo: [[casilla, cuántas seguidas]...] }  hielo, flechas, corrientes y los que te hacen girar (reglas.js)
//   acertijo  { tipo, ... }  lo del mapa. Un parche es [casilla, pieza, celda, uso?, empuje?]: pieza = columna de
//             <id>-acertijo.png (arriba la capa de abajo y debajo la de arriba), celda = (colisión << 4) | elevación, uso =
//             cómo se usa el warp de esa casilla mientras está así ('pisar', 'puerta' o hacia dónde se empuja: 1 a 4) y
//             empuje = si el suelo te mueve (una clave de `empujes`)
//   giros     las puertas giratorias (publico/reglas.js)
//
//   node herramientas/acertijos.mjs <rom.gba> [--datos <carpeta>]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rom, Imagen, dibujarTile, leerPaleta } from './rom.mjs';
import { buscarGrupos, leerMapa, comportamiento, metatile, bloqueEn, dibujarMapa, usoWarp } from './mapas.mjs';
import { ARGS, LARGO_ENTRENADOR, leerMensaje } from './guiones.mjs';
import { Thumb } from './thumb.mjs';
import { animarMapa, escribirIndiceAnimados } from './animMapas.mjs';
import { buscarTablaGraficos } from './npcs.mjs';

export const REGIONES_ACERTIJOS = ['hoenn', 'kanto', 'johto'];
const SOLIDO = 0xC00;
// MB_* -> tipo de `empujes`. 1 abajo, 2 arriba, 3 izquierda, 4 derecha
const MB_EMPUJES = new Map([[0x20, 'h'], [0x40, 'v4'], [0x41, 'v3'], [0x42, 'v2'], [0x43, 'v1'], [0x44, 'v4'], [0x45, 'v3'], [0x46, 'v2'], [0x47, 'v1'],
  [0x50, 'v4'], [0x51, 'v3'], [0x52, 'v2'], [0x53, 'v1'], [0x54, 'g4'], [0x55, 'g3'], [0x56, 'g2'], [0x57, 'g1'], [0x58, 'a']]);
export const MB_HIELO_FINO = 0x26;

export function empujesDe(rom, m) {
  const r = {};
  for (let i = 0; i < m.ancho * m.alto; i++) {
    const t = MB_EMPUJES.get(comportamiento(rom, m, i % m.ancho, Math.floor(i / m.ancho)));
    if (!t) continue;
    const u = (r[t] ??= []).at(-1);
    if (u && u[0] + u[1] === i) u[1]++; else r[t].push([i, 1]);
  }
  return r;
}

// ---------------------------------------------------------------- leer guiones y funciones de la ROM

// Cada instrucción de un guion desde ptr hasta que acaba: f(op, lee8, lee16, lee32) (los desvíos no se siguen)
export function recorrer(rom, ptr, f) {
  for (let pc = ptr, n = 0; n < 400 && rom.esPtr(pc); n++) {
    const o = rom.off(pc), op = rom.u8(o), l = op === 0x5C ? 5 + (LARGO_ENTRENADOR[rom.u8(o + 1)] ?? -99) : ARGS[op];
    if (l === undefined || l === null || l < 0) return;
    f(op, (k) => rom.u8(o + 1 + k), (k) => rom.u16(o + 1 + k), (k) => rom.u32(o + 1 + k));
    if (op === 2 || op === 3 || op === 5) return;
    pc += 1 + l;
  }
}
// Los setmetatile de un guion: [[x, y, metatile | SOLIDO]]
export const tilesDe = (rom, ptr) => { const r = []; recorrer(rom, ptr, (op, l8, l16) => { if (op === 0xA2) r.push([l16(0), l16(2), l16(4) | (l16(6) ? SOLIDO : 0)]); }); return r; };

// Los guiones de un mapa: { casillas: Map('x,y' -> ptr), carteles: Map, npcs: Map(número -> { ptr, x, y }), mapa: Map(tipo -> ptr) }
export function guionesDe(rom, grupos, m) {
  const o = m.eventos, lista = (k, n, largo) => { const p = rom.u32(o + 4 + 4 * k); return rom.esPtr(p) ? Array.from({ length: n }, (_, i) => rom.off(p) + i * largo) : []; };
  const r = { casillas: new Map(), carteles: new Map(), npcs: new Map(), mapa: new Map() };
  for (const q of lista(0, rom.u8(o), 24)) r.npcs.set(rom.u8(q), { ptr: rom.u32(q + 16), x: rom.s16(q + 4), y: rom.s16(q + 6), g: rom.u16(q + 2), e: rom.u8(q + 8) });
  for (const q of lista(2, rom.u8(o + 2), 16)) r.casillas.set(`${rom.s16(q)},${rom.s16(q + 2)}`, rom.u32(q + 12));
  for (const q of lista(3, rom.u8(o + 3), 12)) if (rom.u8(q + 5) <= 4) r.carteles.set(`${rom.u16(q)},${rom.u16(q + 2)}`, rom.u32(q + 8));
  const p = rom.u32(rom.off(rom.u32(rom.off(grupos.tablas[m.g]) + m.n * 4)) + 8);
  if (rom.esPtr(p)) for (let q = rom.off(p), k = 0; rom.u8(q) && k < 16; q += 5, k++) r.mapa.set(rom.u8(q), rom.u32(q + 1));
  return r;
}

// Las funciones de la ROM que cambian casillas (los `special` de los gimnasios) corren en el intérprete con un mapa de mentira:
// estado: Map(casilla -> metatile | SOLIDO); devuelve cómo queda
const ESPECIALES = 0x082BF354, PON = 0x080C7920, LEE = 0x080C77B4, BORDE = 7, VAR_8004 = 0x020390BC;
export function correrEspecial(rom, m, numero, estado, parametro = 0) {
  const cpu = new Thumb(rom.b), r = new Map(estado), k = (c) => (c.r[1] - BORDE) * m.ancho + c.r[0] - BORDE;
  cpu.ganchos.set(LEE, (c) => { const i = k(c); return (r.get(i) ?? m.bloques[i] ?? 0) & 0x3FF; });
  cpu.ganchos.set(PON, (c) => { r.set(k(c), c.r[2] & 0xFFF); return 0; });
  cpu.escribir(VAR_8004, parametro, 2);
  cpu.llamar(rom.u32(ESPECIALES + numero * 4 - 0x08000000), [0, 0, 0, 0]);
  return r;
}

// ---------------------------------------------------------------- las piezas de un mapa

export class Piezas {
  constructor(rom, m) { Object.assign(this, { rom, m, ids: [] }); }

  pieza(id) { const k = this.ids.indexOf(id & 0x3FF); return k >= 0 ? k : this.ids.push(id & 0x3FF) - 1; }

  // Una casilla cambiada. t: metatile, con su colisión en los bits 10-11; la elevación es la que tenía
  parche(x, y, t) {
    const { rom, m } = this, b = bloqueEn(m, x, y), uso = usoWarp(metatile(rom, m, t & 0x3FF).atributo & 0xFF);
    const r = [y * m.ancho + x, this.pieza(t), (((t >> 10) & 3) << 4) | (b >> 12)];
    const empuje = MB_EMPUJES.get(metatile(rom, m, t & 0x3FF).atributo & 0xFF);
    if (uso.tipo || empuje) r.push(uso.tipo === 'flecha' ? uso.dir : uso.tipo ?? 0);
    if (empuje) r.push(empuje);
    return r;
  }

  parches(tiles) { return tiles.map(([x, y, t]) => this.parche(x, y, t)); }

  // Lo que cambió en un estado (Map de correrEspecial), sin lo que quedó como en el mapa
  deEstado(estado) {
    const { m } = this;
    return [...estado].filter(([i, t]) => (m.bloques[i] & 0xFFF) !== t).sort((a, b) => a[0] - b[0]).map(([i, t]) => this.parche(i % m.ancho, Math.floor(i / m.ancho), t));
  }

  // Las piezas como un mapa de una sola fila: { dibujo (Imagen), anim ({ datos, atlas }, si alguna se mueve) }
  dibujar() {
    const n = this.ids.length, fila = { ...this.m, ancho: n, alto: 1, bloques: Uint16Array.from(this.ids), pavimentos: undefined, repintar: undefined };
    const hoja = dibujarMapa(this.rom, fila, 0), dibujo = new Imagen(n * 16, 32), anim = animarMapa(this.rom, fila, 0);
    dibujo.encima(hoja.abajo, 0, 0);
    dibujo.encima(hoja.arriba, 0, 16);
    return { dibujo, anim: anim?.datos.celdas.length ? anim : null };
  }
}

// ---------------------------------------------------------------- lo de cada mapa

const FORMAS_GIRO = 0x1216C90, PUERTAS_GIRO = { '12.1': [0x12134C8, 8] };
const GFX_ESTATUA = 224;
const TILE_FLECHAS = 0x250; // cinco filas de ocho: las cuatro primeras son las flechas (derecha, abajo, izquierda, arriba) de cada color

export const ACERTIJOS = {
  // AZULIZA: a oscuras; cada entrenador vencido da más luz
  '3.3': () => ({ tipo: 'oscuro', entrenadores: 6 }),

  // MALVALONA: cuatro interruptores; al pisar uno distinto del que está hundido, los rayos encendidos se apagan y al revés
  '10.0': ({ rom, m, p, g }) => {
    const botones = [...g.casillas.keys()].map((k) => k.split(',').map(Number));
    const orden = botones.map(([x, y]) => { let v = 0; recorrer(rom, g.casillas.get(`${x},${y}`), (op, l8, l16) => { if (op === 0x16 && l16(0) === 0x8004) v = l16(2); }); return v; });
    const lista = botones.map((b, i) => [orden[i], b]).sort((a, b) => a[0] - b[0]).map(([, b]) => b);
    const cambiados = correrEspecial(rom, m, 151, new Map()), estados = {};
    const [arriba, hundido] = [0x205, 0x206];
    for (const alt of [0, 1]) for (let n = 0; n <= lista.length; n++) {
      const e = new Map(alt ? cambiados : []);
      if (n) lista.forEach(([x, y], i) => e.set(y * m.ancho + x, i === n - 1 ? hundido : arriba));
      estados[`${n}-${alt}`] = p.deEstado(e);
    }
    return { tipo: 'rayos', botones: lista, estados, apagado: p.deEstado(correrEspecial(rom, m, 156, new Map())) };
  },

  // PETALIA: las salas; la puerta de cada una se abre al ganarle a quien espera en la anterior
  '8.1': ({ rom, p, g }) => {
    const salas = [], porBandera = new Map();
    for (const [k, ptr] of g.carteles) {
      let id = 0, x = -1, y = -1, texto = '', medallas = false;
      recorrer(rom, ptr, (op, l8, l16, l32) => {
        if (op === 0x60) id = l16(0);
        if (op === 0x21 && l16(0) === 0x4085) medallas = true;
        if (op === 0x16 && l16(0) === 0x8008) x = l16(2);
        if (op === 0x16 && l16(0) === 0x8009) y = l16(2);
        if (op === 0x0F && !l8(0)) texto = leerMensaje(rom, l32(1));
      });
      if (x >= 0 && (id || medallas)) salas.push({ en: k.split(',').map(Number), a: [x, y], texto, ...(id ? { pide: id } : {}) });
    }
    // qué salidas se abren: al entrar (call_if por bandera de entrenador)
    recorrer(rom, g.mapa.get(1), (op, l8, l16, l32) => { if (op === 6) porBandera.set('todo', l32(1)); });
    const abre = [];
    let pide = 0;
    recorrer(rom, porBandera.get('todo'), (op, l8, l16, l32) => {
      if (op === 0x60) pide = l16(0);
      const ptr = op === 4 ? l32(0) : op === 7 ? l32(1) : 0;
      if (!ptr) return;
      let tiles = [];
      recorrer(rom, ptr, (op2, a8, a16, a32) => { if (op2 === 4) tiles.push(...tilesDe(rom, a32(0))); });
      abre.push({ ...(pide ? { pide } : {}), parches: p.parches(tiles) });
    });
    return { tipo: 'salas', salas, abre };
  },

  // ARBORADA: las puertas giratorias (van en `giros`)
  '12.1': () => ({ tipo: 'giros' }),

  // ALGARIA: cada botón mueve una casilla, por su flecha, a quien esté sobre las flechas de su color
  '14.0': ({ rom, m, g }) => {
    const botones = [], flechas = [];
    let sale = null;
    for (const [k, ptr] of g.casillas) recorrer(rom, ptr, (op, l8, l16) => {
      const [x, y] = k.split(',').map(Number);
      if (op === 0xD3) botones.push([x, y, l16(0)]);
      if (op === 0xD7) sale = [x, y, l16(3), l16(5)];
    });
    for (let i = 0; i < m.bloques.length; i++) {
      const t = (m.bloques[i] & 0x3FF) - TILE_FLECHAS;
      if (t >= 0 && t < 40 && t % 8 < 4) flechas.push([i, t >> 3, [4, 1, 3, 2][t % 8]]);
    }
    return { tipo: 'baldosas', botones, flechas, sale, npcs: [...g.npcs].filter(([, q]) => q.g === GFX_ESTATUA).map(([i, q]) => ({ i, x: q.x, y: q.y, e: q.e, g: q.g })) };
  },

  // ARRECÍPOLIS: el hielo se agrieta al pisarlo y la segunda vez se rompe y caes; con todo el de una parte, sale su escalera
  '15.0': ({ rom, m, p, g }) => {
    const hielo = [];
    for (let i = 0; i < m.bloques.length; i++) if (comportamiento(rom, m, i % m.ancho, Math.floor(i / m.ancho)) === MB_HIELO_FINO) hielo.push(i);
    const escalera = p.parches(tilesDe(rom, guionEscaleras(rom, g))); // de dos en dos, de arriba abajo
    const filas = escalera.map(([k]) => Math.floor(k / m.ancho)), cortes = [filas[4], filas[2], filas[0]];
    const partes = cortes.map((y, i) => ({ hielo: hielo.filter((k) => { const f = Math.floor(k / m.ancho); return f > y && (i === 0 || f < cortes[i - 1]); }), escalera: escalera.slice(4 - 2 * i, 6 - 2 * i) }));
    return { tipo: 'hielo', partes, grieta: p.pieza(0x20E), roto: p.pieza(0x206), cae: '15.1' };
  },
};
// el guion que las pone todas: la rama por defecto del que mira cuánto hielo llevas (subrutina del tipo 1, al cargar el mapa)
function guionEscaleras(rom, g) {
  let ptr = 0;
  recorrer(rom, g.mapa.get(1), (op, l8, l16, l32) => { if (op === 4 && !ptr) ptr = l32(0); });
  return ptr;
}

export function girosDeMapa(rom, id) {
  const [o, n] = PUERTAS_GIRO[id] ?? [];
  if (!o) return null;
  return {
    puertas: Array.from({ length: n }, (_, k) => [rom.s16(o + k * 8), rom.s16(o + k * 8 + 2), rom.u8(o + k * 8 + 4), rom.u8(o + k * 8 + 5)]),
    formas: Array.from({ length: 8 }, (_, f) => Array.from({ length: 8 }, (_, k) => rom.u8(FORMAS_GIRO + f * 8 + k))),
  };
}

// Los dibujos de las puertas giratorias (sin girar), una columna de 64x64 por forma con el poste en el centro
const HOJAS_GIRO = 0x1216970, PALETA_GIRO = 0x1103;
export function dibujarGiros(rom) {
  const r = new Imagen(64 * 8, 64), pal = leerPaleta(rom, buscarTablaGraficos(rom).paletas.get(PALETA_GIRO));
  for (let f = 0; f < 8; f++) {
    const o = rom.off(rom.u32(HOJAS_GIRO + f * 8)), lado = rom.u16(HOJAS_GIRO + f * 8 + 4) === 0x200 ? 4 : 8;
    for (let t = 0; t < lado * lado; t++) dibujarTile(r, rom.b, o + t * 32, pal, f * 64 + 32 - lado * 4 + (t % lado) * 8, 32 - lado * 4 + Math.floor(t / lado) * 8, 0, 0);
  }
  return r;
}

// El hielo y las corrientes que se cruzan empujando rocas: sin las rocas no se llegaría al otro lado
const CON_ROCAS = new Set(['34.89', '34.90', '34.91', '34.92', '36.86', '36.87']);

// Lo de un mapa ya leído: { empujes, acertijo, giros, dibujo (Imagen) }, lo que tenga
export function acertijoDe(rom, grupos, m, id) {
  const r = {}, empujes = CON_ROCAS.has(id) ? {} : empujesDe(rom, m), hacer = ACERTIJOS[id];
  if (Object.keys(empujes).length) r.empujes = empujes;
  const giros = girosDeMapa(rom, id);
  if (giros) r.giros = giros;
  if (!hacer) return r;
  const p = new Piezas(rom, m);
  r.acertijo = hacer({ rom, grupos, m, p, id, g: guionesDe(rom, grupos, m) });
  if (p.ids.length) { r.acertijo.piezas = p.ids.length; Object.assign(r, p.dibujar()); }
  return r;
}

// Pone lo suyo en el JSON de un mapa (se cambia ahí mismo) y escribe sus dibujos. fila(g): la fila de npcs.png de ese
// graphicsId, o -1 (las estatuas y demás que no hablan van al final de `npcs`, con `mudo`)
export function acertijar(rom, grupos, m, datos, carpeta, fila = () => -1) {
  const { dibujo, anim, ...r } = acertijoDe(rom, grupos, m, datos.id);
  datos.npcs = datos.npcs.filter((n) => !n?.mudo);
  for (const { g, ...n } of r.acertijo?.npcs ?? []) if (fila(g) >= 0) datos.npcs.push({ ...n, s: fila(g), mov: 'quieto', dir: 1, textos: [], mudo: 1 });
  if (r.acertijo) delete r.acertijo.npcs;
  for (const k of ['empujes', 'acertijo', 'giros']) if (r[k]) datos[k] = r[k]; else delete datos[k];
  // PETALIA: de cada sala se regresa por su tapete, en la pared de abajo (la ROM lo tiene puesto, pero ya no lo usa)
  for (const s of r.acertijo?.salas ?? []) for (const w of datos.warps) {
    if (!w || w.a !== datos.id) continue;
    if (w.x === s.en[0] && w.y === s.en[1]) Object.assign(w, { mira: 1, sale: true });
    else if (w.y === s.a[1] && Math.abs(w.x - s.a[0]) < 2) Object.assign(w, { tipo: 'flecha', dir: 1, mira: 2 });
  }
  const archivo = (nombre, texto) => {
    const destino = path.join(carpeta, `${datos.id}-acertijo${nombre}`);
    fs.writeFileSync(`${destino}.tmp`, texto);
    fs.renameSync(`${destino}.tmp`, destino);
  };
  if (dibujo) archivo('.png', dibujo.png());
  if (anim) { archivo('-anim.png', anim.atlas.png()); archivo('-anim.json', JSON.stringify(anim.datos)); }
  return datos;
}

export function acertijarMapas(rom, carpeta) {
  const grupos = buscarGrupos(rom), hechos = [];
  const sprites = JSON.parse(fs.readFileSync(path.join(carpeta, '..', 'indice.json'), 'utf8')).npcs ?? [], fila = (g) => sprites.findIndex((q) => q?.g === g);
  for (const f of fs.readdirSync(carpeta)) {
    const id = /^(\d+\.\d+)\.json$/.exec(f)?.[1];
    if (!id) continue;
    const archivo = path.join(carpeta, f), antes = fs.readFileSync(archivo, 'utf8'), datos = JSON.parse(antes);
    if (!REGIONES_ACERTIJOS.includes(datos.region) || datos.diseno) continue;
    let m;
    try { m = leerMapa(rom, grupos, ...id.split('.').map(Number)); } catch { continue; }
    if (m.ancho !== datos.ancho || m.alto !== datos.alto) continue;
    acertijar(rom, grupos, m, datos, carpeta, fila);
    if (datos.empujes || datos.acertijo || datos.giros) hechos.push(id);
    const texto = JSON.stringify(datos);
    if (texto === antes) continue;
    fs.writeFileSync(`${archivo}.tmp`, texto);
    fs.renameSync(`${archivo}.tmp`, archivo);
  }
  escribirIndiceAnimados(carpeta); // (las piezas que se mueven también van en la lista)
  const interfaz = path.join(carpeta, '..', 'interfaz');
  fs.mkdirSync(interfaz, { recursive: true });
  fs.writeFileSync(path.join(interfaz, 'giros.png'), dibujarGiros(rom).png());
  return hechos;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [ruta] = process.argv.slice(2), i = process.argv.indexOf('--datos');
  if (!ruta || ruta.startsWith('--')) { console.error('uso: node herramientas/acertijos.mjs <rom.gba> [--datos <carpeta>]'); process.exit(1); }
  const datos = i > 0 ? process.argv[i + 1] : fileURLToPath(new URL('../datos/', import.meta.url));
  const hechos = acertijarMapas(new Rom(fs.readFileSync(ruta)), path.join(datos, 'mapas'));
  console.log(`Acertijos y suelos que te mueven: ${hechos.length} mapas (${hechos.join(', ')})`);
}
