// NPCs de los mapas (object events): dónde están, cómo se mueven, qué dicen y su sprite.
// struct ObjectEventTemplate de Quetzal (24 bytes): u8 localId, u8 kind, u16 graphicsId, s16 x, y, u8 elevation,
// u8 movementType, u8 rangos (x en los 4 bits bajos, y en los altos), u8 relleno, u16 trainerType,
// u16 trainerRange, u32 script, u16 flagId, u16 relleno.
// Carteles (bg events, 12 bytes): u16 x, y, u8 elevation, u8 kind, u16 relleno, u32 script.
import { Imagen, dibujarTile, leerPaleta } from './rom.mjs';
import { buscarPaletas } from './personajes.mjs';
import { recorrer, leerMensaje } from './guiones.mjs';

const B = 0x08000000;
const MAX_GRAFICOS = 257; // después vienen los Pokémon que siguen al jugador (no son personas)
// La gente de los mapas de Kanto (los que Quetzal trajo de otro juego) está en la misma tabla mucho más adelante:
// graphicsId 0x3EE4 (16100) en adelante, con sus propias paletas (tags 0xB1xx)
export const KANTO_GFX = 0x3EE4;
const MAX_KANTO = 160;
const MAX_NPCS = 64;

function esInfo(rom, p) {
  if (!rom.esPtr(p) || (p & 3)) return false;
  const o = p - B;
  if (o + 0x24 > rom.n || rom.u16(o) !== 0xFFFF) return false;
  const w = rom.s16(o + 8), h = rom.s16(o + 10);
  if (![16, 32, 64].includes(w) || ![16, 32, 64].includes(h)) return false;
  return [0x10, 0x18, 0x1C].every((k) => rom.esPtr(rom.u32(o + k)));
}

// gObjectEventGraphicsInfoPointers: la primera tira larga de punteros a GraphicsInfo. En Quetzal los primeros
// (los del protagonista) están en 0, así que la tabla empieza en los ceros de justo antes.
const memoTabla = new WeakMap();
export function buscarTablaGraficos(rom) {
  if (memoTabla.has(rom)) return memoTabla.get(rom);
  let tabla = null;
  for (let o = 0; o + 4 <= rom.n && !tabla; o += 4) {
    if (!esInfo(rom, rom.u32(o)) || (o >= 4 && esInfo(rom, rom.u32(o - 4)))) continue;
    let k = 0;
    while (esInfo(rom, rom.u32(o + k * 4))) k++;
    if (k < 40) continue;
    let inicio = o;
    while (inicio >= 4 && o - inicio < 32 && rom.u32(inicio - 4) === 0) inicio -= 4;
    tabla = inicio;
  }
  // la animación de las personas que caminan es la más usada en la tabla
  const usos = new Map();
  const infos = [];
  for (let i = 0; tabla !== null && i < MAX_GRAFICOS; i++) {
    const p = rom.u32(tabla + i * 4);
    infos.push(esInfo(rom, p) ? p - B : -1);
    if (infos[i] >= 0) usos.set(rom.u32(infos[i] + 0x18), (usos.get(rom.u32(infos[i] + 0x18)) || 0) + 1);
  }
  // Los gráficos regionales de Johto y Kanto tienen sus propias paletas.
  for (let i = 16000; tabla !== null && i < KANTO_GFX + MAX_KANTO; i++) {
    const o = tabla + i * 4;
    if (o + 4 > rom.n) break;
    if (esInfo(rom, rom.u32(o))) infos[i] = rom.u32(o) - B;
  }
  const animCaminar = [...usos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  const paletas = buscarPaletas(rom);
  const deMapa = new Set([...paletas.keys()]);
  // Paletas B0xx de Johto, en una serie contigua en Alpha 9.
  for (let o = 0x111149c, tag = 0xb000; o + 8 <= rom.n && rom.u16(o + 4) === tag && rom.esPtr(rom.u32(o)); o += 8, tag++) {
    paletas.set(tag, rom.off(rom.u32(o)));
    deMapa.add(tag);
  }
  // Las de los personajes que Quetzal añadió (el Team Rocket, los entrenadores del anime): una tira aparte y larga
  for (const [tag, o] of buscarPaletasExtra(rom)) if (!paletas.has(tag)) paletas.set(tag, o);
  const r = { tabla, infos, animCaminar, paletas, deMapa };
  memoTabla.set(rom, r);
  return r;
}

// La tira de paletas más larga de la ROM: { puntero a 16 colores, u16 etiqueta, u16 0 } una tras otra
const TIRA_PALETAS = 0x110b2dc;
function buscarPaletasExtra(rom) {
  const r = new Map(), vale = (o) => o + 8 <= rom.n && rom.esPtr(rom.u32(o)) && rom.u16(o + 6) === 0;
  let o = TIRA_PALETAS;
  while (vale(o)) { if (!r.has(rom.u16(o + 4))) r.set(rom.u16(o + 4), rom.off(rom.u32(o))); o += 8; }
  return r.size > 1000 ? r : new Map(); // en otra ROM no está ahí
}

// Movimiento de un NPC (MOVEMENT_TYPE_* de include/constants/event_object_movement.h), simplificado:
// quieto (mira a un lado), mirar (gira entre `dirs`), pasear (camina dentro de su rango por `dirs`). null = no se ve.
const TODAS = [1, 2, 3, 4];
const MIRAR = {
  0x01: TODAS, 0x0D: [1, 2], 0x0E: [3, 4], 0x0F: [2, 3], 0x10: [2, 4], 0x11: [1, 3], 0x12: [1, 4],
  0x13: [1, 2, 3], 0x14: [1, 2, 4], 0x15: [2, 3, 4], 0x16: [1, 3, 4], 0x17: TODAS, 0x18: TODAS,
};
const FIJO = { 0x07: 2, 0x08: 1, 0x09: 3, 0x0A: 4, 0x00: 1 };
// Los recorridos fijos (MOVEMENT_TYPE_WALK_UP_AND_DOWN... y MOVEMENT_TYPE_WALK_SEQUENCE_*, 0x19 a 0x34): los lados en
// orden; con dos va y vuelve, con cuatro da la vuelta (cómo se recorren: seguirRecorrido en servidor/npcs.mjs)
const [AB, AR, IZ, DE] = [1, 2, 3, 4];
const RECORRIDOS = [
  [AR, AB], [AB, AR], [IZ, DE], [DE, IZ],
  [AR, DE, IZ, AB], [DE, IZ, AB, AR], [AB, AR, DE, IZ], [IZ, AB, AR, DE], [AR, IZ, DE, AB], [IZ, DE, AB, AR],
  [AB, AR, IZ, DE], [DE, AB, AR, IZ], [IZ, AR, AB, DE], [AR, AB, DE, IZ], [DE, IZ, AR, AB], [AB, DE, IZ, AR],
  [DE, AR, AB, IZ], [AR, AB, IZ, DE], [IZ, DE, AR, AB], [AB, IZ, DE, AR], [AR, IZ, AB, DE], [AB, DE, AR, IZ],
  [IZ, AB, DE, AR], [DE, AR, IZ, AB], [AR, DE, AB, IZ], [AB, IZ, AR, DE], [IZ, AR, DE, AB], [DE, AB, IZ, AR],
];
const IMITA = ['igual', 'contra', 'izquierda', 'derecha']; // MOVEMENT_TYPE_COPY_PLAYER, _OPPOSITE, _COUNTERCLOCKWISE, _CLOCKWISE
const TROTE = [[0x40, 16], [0x44, 8], [0x48, 4], [0x4D, 32]]; // caminar, trotar, correr y caminar despacio en su sitio

// Lo que movimiento() no dice de esos tipos (campos del NPC): recorrido [lados], vueltas (1 como el reloj, -1 al revés),
// imita (copia tus pasos; hierba: solo por la hierba alta), trote (cuadros de cada paso en su sitio), disfraz
export function detalleMovimiento(tipo) {
  if (tipo === 0x17 || tipo === 0x18) return { vueltas: tipo === 0x18 ? 1 : -1 };
  if (tipo >= 0x19 && tipo <= 0x34) return { recorrido: RECORRIDOS[tipo - 0x19] };
  if (tipo >= 0x35 && tipo <= 0x38) return { imita: IMITA[tipo - 0x35] };
  if (tipo >= 0x3B && tipo <= 0x3E) return { imita: IMITA[tipo - 0x3B], hierba: true };
  if (tipo === 0x39 || tipo === 0x3A || tipo === 0x3F) return { disfraz: { 0x39: 'arbol', 0x3A: 'monte', 0x3F: 'ceniza' }[tipo] };
  const t = TROTE.find(([a]) => tipo >= a && tipo < a + 4);
  return t ? { trote: t[1] } : {};
}

export function movimiento(tipo) {
  if (FIJO[tipo]) return { mov: 'quieto', dir: FIJO[tipo] };
  if (MIRAR[tipo]) return { mov: 'mirar', dir: MIRAR[tipo][0], dirs: MIRAR[tipo] };
  if (tipo === 0x02) return { mov: 'pasear', dir: 1, dirs: TODAS };
  if (tipo === 0x03 || tipo === 0x04 || tipo === 0x19 || tipo === 0x1A) return { mov: 'pasear', dir: tipo === 0x03 || tipo === 0x19 ? 2 : 1, dirs: [1, 2] };
  if (tipo === 0x05 || tipo === 0x06 || tipo === 0x1B || tipo === 0x1C) return { mov: 'pasear', dir: tipo === 0x05 || tipo === 0x1B ? 3 : 4, dirs: [3, 4] };
  if (tipo >= 0x1D && tipo <= 0x34) return { mov: 'pasear', dir: RECORRIDOS[tipo - 0x19][0], dirs: TODAS };
  if ((tipo >= 0x40 && tipo <= 0x4B) || (tipo >= 0x4D && tipo <= 0x50)) return { mov: 'quieto', dir: [1, 2, 3, 4][(tipo - (tipo >= 0x4D ? 0x4D : 0x40)) % 4] };
  if (tipo >= 0x35 && tipo <= 0x38) return { mov: 'quieto', dir: 1 }; // copian al jugador: aquí solo miran
  if (tipo >= 0x54 && tipo <= 0x57) return { mov: 'quieto', dir: tipo - 0x53 }; // los POKéMON, dando pasitos en su sitio
  return null; // árboles de bayas, disfraces, enterrados, invisibles...
}

// Los barcos (el S.S. TIDAL, el SUBMARINO y el S.S. ANNE) no caben en un sprite del GBA: van en varias piezas
const BARCOS = new Set([140, 141, 16202]);
const PIEZAS = [[[8, 8], [16, 16], [32, 32], [64, 64]], [[16, 8], [32, 8], [32, 16], [64, 32]], [[8, 16], [8, 32], [16, 32], [32, 64]]]; // [forma][tamaño]
function piezasDe(rom, o) { // struct SubspriteTable { u8 n; struct Subsprite { s8 x, y; u16 forma:2, tamaño:2, tile:10, prioridad:2 } * }
  const t = rom.off(rom.u32(o + 0x14)), n = rom.u8(t), l = rom.u32(t + 4), r = [];
  for (let k = 0; k < Math.min(n, 32) && rom.esPtr(l); k++) {
    const q = rom.off(l) + k * 4, v = rom.u16(q + 2), [w, h] = PIEZAS[v & 3]?.[(v >> 2) & 3] ?? [0, 0];
    r.push({ x: (rom.u8(q) << 24) >> 24, y: (rom.u8(q + 1) << 24) >> 24, w, h, tile: (v >> 4) & 0x3FF });
  }
  const x0 = Math.min(...r.map((p) => p.x)), y0 = Math.min(...r.map((p) => p.y));
  return r.map((p) => ({ ...p, x: p.x - x0, y: p.y - y0 }));
}

// Hoja de sprites de los NPCs: cada gráfico usado es una fila con sus cuadros (9 si camina, 1 si no).
export class HojaNpcs {
  constructor(rom) {
    this.rom = rom;
    this.t = buscarTablaGraficos(rom);
    this.usados = new Map(); // graphicsId -> índice
    this.lista = [];
  }

  // El ObjectEventGraphicsInfo de cualquier graphicsId, o -1
  info(gfx) {
    if (BARCOS.has(gfx) && this.t.tabla !== null && this.rom.esPtr(this.rom.u32(this.t.tabla + gfx * 4))) return this.rom.u32(this.t.tabla + gfx * 4) - B;
    if (this.t.infos[gfx] >= 0 || !Number.isInteger(gfx) || gfx < MAX_GRAFICOS || gfx > 0xFFFF || this.t.tabla === null) return this.t.infos[gfx] ?? -1;
    const o = this.t.tabla + gfx * 4;
    return o + 4 <= this.rom.n && esInfo(this.rom, this.rom.u32(o)) ? this.rom.u32(o) - B : -1;
  }

  // Los que ya salían al leer los NPC de los mapas (los demás los pide la historia de cada región, ver spritesHistoria)
  deMapa(gfx) {
    const o = this.t.infos[gfx] ?? -1;
    return o >= 0 && this.t.deMapa.has(this.rom.u16(o + 2));
  }

  // Camina: su tabla de animaciones empieza igual que la de la gente (o es la del protagonista, que añade correr)
  camina(o) {
    const { rom } = this, a = rom.u32(o + 0x18);
    if (a === this.t.animCaminar) return true;
    const cuadros = (t, k) => { const p = rom.u32(rom.off(t) + k * 4); return rom.esPtr(p) ? [0, 4, 8, 12].map((d) => rom.u16(rom.off(p) + d)).join() : null; };
    return rom.esPtr(a) && [0, 1, 2, 4, 5, 6].every((k) => cuadros(a, k) !== null && cuadros(a, k) === cuadros(this.t.animCaminar, k));
  }

  // índice del sprite para ese graphicsId, o -1 si no hay uno que se pueda dibujar
  sprite(gfx) {
    if (this.usados.has(gfx)) return this.usados.get(gfx);
    const o = this.info(gfx);
    let i = -1;
    if (o >= 0 && this.t.paletas.has(this.rom.u16(o + 2))) {
      const rom = this.rom, w = rom.s16(o + 8), h = rom.s16(o + 10), tam = (w * h) / 2; // (el protagonista dice más en +6)
      const camina = !BARCOS.has(gfx) && this.camina(o);
      const imgs = rom.off(rom.u32(o + 0x1C)), cuadros = [];
      for (let f = 0; f < (camina ? 9 : 1); f++) {
        const p = rom.u32(imgs + f * 8);
        if (!rom.esPtr(p) || rom.u16(imgs + f * 8 + 4) !== tam) break;
        cuadros.push(p - B);
      }
      if (cuadros.length === (camina ? 9 : 1)) {
        i = this.lista.length;
        this.lista.push({ gfx, w, h, cuadros, paleta: rom.u16(o + 2), ...(BARCOS.has(gfx) ? { piezas: piezasDe(rom, o) } : {}) });
      }
    }
    this.usados.set(gfx, i);
    return i;
  }

  // { img, sprites: [{ y, w, h, n }] }
  dibujar() {
    const ancho = Math.max(16, ...this.lista.map((s) => s.w * s.cuadros.length));
    const alto = Math.max(1, this.lista.reduce((a, s) => a + s.h, 0));
    const img = new Imagen(ancho, alto);
    const sprites = [];
    let y = 0;
    for (const s of this.lista) {
      const pal = leerPaleta(this.rom, this.t.paletas.get(s.paleta));
      const porFila = s.w / 8;
      if (s.piezas) for (const p of s.piezas) for (let t = 0; t < (p.w * p.h) / 64; t++) {
        dibujarTile(img, this.rom.b, s.cuadros[0] + (p.tile + t) * 32, pal, p.x + (t % (p.w / 8)) * 8, y + p.y + Math.floor(t / (p.w / 8)) * 8, 0, 0);
      }
      else s.cuadros.forEach((fo, f) => {
        for (let t = 0; t < (s.w * s.h) / 64; t++) {
          dibujarTile(img, this.rom.b, fo + t * 32, pal, f * s.w + (t % porFila) * 8, y + Math.floor(t / porFila) * 8, 0, 0);
        }
      });
      sprites.push({ y, w: s.w, h: s.h, n: s.cuadros.length, g: s.gfx }); // g: graphicsId de la ROM (para la historia)
      y += s.h;
    }
    return { img, sprites };
  }
}

export const GFX_ENFERMERA = new Set([58, 0x3F2A]); // OBJ_EVENT_GFX_NURSE y la de los Centros de Kanto
// Obstáculos que se quitan con una MO (servidor/mo.mjs): árbol de CORTE, roca de GOLPE ROCA y roca de FUERZA
// (OBJ_EVENT_GFX_CUTTABLE_TREE, BREAKABLE_ROCK, PUSHABLE_BOULDER, y los de Kanto)
export const OBSTACULOS = { 82: 'corte', 86: 'golpe', 87: 'fuerza', 16127: 'corte', 16190: 'golpe', 16186: 'fuerza' };

// NPCs visibles al empezar una partida nueva, con lo que dicen. banderas: las de banderasIniciales().
// De la gente de Kanto (graphicsId desde KANTO_GFX) solo quedan los de los Centros Pokémon y las tiendas (la enfermera,
// el dependiente y quienes están con ellos): los de afuera tapan el paso donde las rutas de los proyectos no los
// esperan (y sus árboles de CORTE son NPCs que nadie quita).
export function leerNpcs(rom, m, banderas, hoja) {
  const o = m.eventos, n = Math.min(rom.u8(o), MAX_NPCS), p = rom.u32(o + 4);
  const lista = [], deKanto = new Map(); // npc -> graphicsId (su sprite se pide solo si se queda)
  if (!n || !rom.esPtr(p)) return lista;
  for (let k = 0; k < n; k++) {
    const e = rom.off(p) + k * 24;
    const flag = rom.u16(e + 20), script = rom.u32(e + 16);
    if (flag && banderas.has(flag)) continue; // escondido al empezar (aparece más adelante en la historia)
    const mv = movimiento(rom.u8(e + 9));
    if (!mv || !rom.esPtr(script)) continue;
    const g = recorrer(rom, script, new Set(banderas));
    const textos = (g.entrenador ? [g.entrenador] : g.textos).map((t) => leerMensaje(rom, t)).filter(Boolean);
    if (!textos.length) continue; // objetos en el suelo, actores de escenas...
    const gfx = rom.u16(e + 2), kanto = gfx >= KANTO_GFX;
    if (gfx >= 16000 && gfx < KANTO_GFX) continue; // Los añade la campaña sin alterar índices de los mapas.
    const s = kanto || !hoja.deMapa(gfx) ? -1 : hoja.sprite(gfx);
    if (s < 0 && !kanto) continue;
    const x = rom.s16(e + 4), y = rom.s16(e + 6);
    if (x < 0 || y < 0 || x >= m.ancho || y >= m.alto) continue;
    const rangos = rom.u8(e + 10);
    const npc = { i: rom.u8(e), x, y, e: rom.u8(e + 8), s, mov: mv.mov, dir: mv.dir, textos };
    if (mv.dirs) npc.dirs = mv.dirs;
    if (mv.mov === 'pasear') { npc.rx = rangos & 15; npc.ry = rangos >> 4; }
    const detalle = detalleMovimiento(rom.u8(e + 9));
    if (detalle.recorrido || detalle.vueltas || detalle.trote) Object.assign(npc, detalle);
    if (g.entrenador) {
      npc.entrenador = true;
      const alcance = rom.u16(e + 14); // trainerRange: a cuántas casillas te ve
      if (alcance >= 1 && alcance <= 8) npc.vista = alcance;
    }
    if (g.tienda) npc.tienda = true;
    if (GFX_ENFERMERA.has(rom.u16(e + 2))) npc.enfermera = true; // la del Centro Pokémon: cura (lo hace el servidor)
    const mo = OBSTACULOS[rom.u16(e + 2)];
    if (mo) { npc.mo = mo; npc.mov = 'quieto'; npc.dir = 1; delete npc.dirs; }
    if (kanto) deKanto.set(npc, gfx);
    lista.push(npc);
  }
  if (!deKanto.size) return lista;
  const servicio = [...deKanto.keys()].some((q) => q.enfermera || q.tienda);
  return lista.filter((q) => {
    if (!deKanto.has(q)) return true;
    if (!servicio || q.entrenador) return false;
    q.s = hoja.sprite(deKanto.get(q));
    return q.s >= 0;
  });
}

// Los gráficos de los POKéMON (los mismos que te siguen: herramientas/seguidores.mjs)
export const esPokemon = (g) => g >= MAX_GRAFICOS && g < 10000;
// Cómo se dibuja uno que está en el mapa: { s, pk, animacion }
export const caraPokemon = (sp, mov) => ({ s: 0, pk: sp, animacion: mov >= 0x54 && mov <= 0x57 ? 'marcha' : 'quieto' });

// Los POKéMON que están siempre en el mapa y solo dicen lo suyo (los legendarios y los de una escena no: son de la
// historia). pokemon: gráfico -> especie
export function leerPokemon(rom, m, banderas, pokemon) {
  const o = m.eventos, n = Math.min(rom.u8(o), MAX_NPCS), p = rom.u32(o + 4), lista = [];
  for (let k = 0; k < n && rom.esPtr(p); k++) {
    const e = rom.off(p) + k * 24, g = rom.u16(e + 2), flag = rom.u16(e + 20), guion = rom.u32(e + 16), mv = movimiento(rom.u8(e + 9));
    if (!esPokemon(g) || flag || !mv || !rom.esPtr(guion) || !pokemon.has(g)) continue;
    const textos = recorrer(rom, guion, new Set(banderas)).textos.map((t) => leerMensaje(rom, t)).filter(Boolean);
    if (!textos.length || textos.some((t) => /[?]\s*$/.test(t)) || textos.every((t) => /^En construcci/.test(t))) continue; // (los que tapan lo que la ROM no ha terminado, no)
    lista.push({ i: rom.u8(e), x: rom.s16(e + 4), y: rom.s16(e + 6), e: rom.u8(e + 8), ...caraPokemon(pokemon.get(g), rom.u8(e + 9)), mov: mv.mov, dir: mv.dir, textos });
  }
  return lista;
}

// Carteles y letreros que se leen: { x, y, e, dir (0 = de cualquier lado, si no hay que mirar hacia allá), textos }
const MIRA_CARTEL = [0, 2, 1, 4, 3]; // BG_EVENT_PLAYER_FACING_NORTH = mirando hacia arriba...
export function leerCarteles(rom, m, banderas) {
  const o = m.eventos, n = Math.min(rom.u8(o + 3), 64), p = rom.u32(o + 16);
  const lista = [];
  if (!n || !rom.esPtr(p)) return lista;
  for (let k = 0; k < n; k++) {
    const e = rom.off(p) + k * 12, tipo = rom.u8(e + 5), script = rom.u32(e + 8);
    if (tipo > 4 || !rom.esPtr(script)) continue; // objetos escondidos y bases secretas
    const x = rom.u16(e), y = rom.u16(e + 2);
    if (x >= m.ancho || y >= m.alto) continue;
    const textos = recorrer(rom, script, new Set(banderas)).textos.map((t) => leerMensaje(rom, t)).filter(Boolean);
    if (textos.length) lista.push({ x, y, e: rom.u8(e + 4), dir: MIRA_CARTEL[tipo], textos });
  }
  return lista;
}
