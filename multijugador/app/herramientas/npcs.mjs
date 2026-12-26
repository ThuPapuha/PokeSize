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
  // Paletas B0xx de Johto, en una serie contigua en Alpha 9.
  for (let o = 0x111149c, tag = 0xb000; o + 8 <= rom.n && rom.u16(o + 4) === tag && rom.esPtr(rom.u32(o)); o += 8, tag++) {
    paletas.set(tag, rom.off(rom.u32(o)));
  }
  const r = { tabla, infos, animCaminar, paletas };
  memoTabla.set(rom, r);
  return r;
}

// Movimiento de un NPC (MOVEMENT_TYPE_* de include/constants/event_object_movement.h), simplificado:
// quieto (mira a un lado), mirar (gira entre `dirs`), pasear (camina dentro de su rango por `dirs`). null = no se ve.
const TODAS = [1, 2, 3, 4];
const MIRAR = {
  0x01: TODAS, 0x0D: [1, 2], 0x0E: [3, 4], 0x0F: [2, 3], 0x10: [2, 4], 0x11: [1, 3], 0x12: [1, 4],
  0x13: [1, 2, 3], 0x14: [1, 2, 4], 0x15: [2, 3, 4], 0x16: [1, 3, 4], 0x17: TODAS, 0x18: TODAS,
};
const FIJO = { 0x07: 2, 0x08: 1, 0x09: 3, 0x0A: 4, 0x00: 1 };
export function movimiento(tipo) {
  if (FIJO[tipo]) return { mov: 'quieto', dir: FIJO[tipo] };
  if (MIRAR[tipo]) return { mov: 'mirar', dir: MIRAR[tipo][0], dirs: MIRAR[tipo] };
  if (tipo === 0x02) return { mov: 'pasear', dir: 1, dirs: TODAS };
  if (tipo === 0x03 || tipo === 0x04 || tipo === 0x19 || tipo === 0x1A) return { mov: 'pasear', dir: tipo === 0x03 || tipo === 0x19 ? 2 : 1, dirs: [1, 2] };
  if (tipo === 0x05 || tipo === 0x06 || tipo === 0x1B || tipo === 0x1C) return { mov: 'pasear', dir: tipo === 0x05 || tipo === 0x1B ? 3 : 4, dirs: [3, 4] };
  if (tipo >= 0x1D && tipo <= 0x34) return { mov: 'pasear', dir: 1, dirs: TODAS };
  if ((tipo >= 0x40 && tipo <= 0x4B) || (tipo >= 0x4D && tipo <= 0x50)) return { mov: 'quieto', dir: [1, 2, 3, 4][(tipo - (tipo >= 0x4D ? 0x4D : 0x40)) % 4] };
  if (tipo >= 0x35 && tipo <= 0x38) return { mov: 'quieto', dir: 1 }; // copian al jugador: aquí solo miran
  return null; // árboles de bayas, disfraces, enterrados, invisibles...
}

// Hoja de sprites de los NPCs: cada gráfico usado es una fila con sus cuadros (9 si camina, 1 si no).
export class HojaNpcs {
  constructor(rom) {
    this.rom = rom;
    this.t = buscarTablaGraficos(rom);
    this.usados = new Map(); // graphicsId -> índice
    this.lista = [];
  }

  // índice del sprite para ese graphicsId, o -1 si no hay uno que se pueda dibujar
  sprite(gfx) {
    if (this.usados.has(gfx)) return this.usados.get(gfx);
    const o = (gfx >= 0 && gfx < this.t.infos.length ? this.t.infos[gfx] : -1) ?? -1;
    let i = -1;
    if (o >= 0 && this.t.paletas.has(this.rom.u16(o + 2))) {
      const rom = this.rom, w = rom.s16(o + 8), h = rom.s16(o + 10), tam = rom.u16(o + 6);
      const camina = rom.u32(o + 0x18) === this.t.animCaminar;
      const imgs = rom.off(rom.u32(o + 0x1C)), cuadros = [];
      for (let f = 0; f < (camina ? 9 : 1); f++) {
        const p = rom.u32(imgs + f * 8);
        if (!rom.esPtr(p) || rom.u16(imgs + f * 8 + 4) !== tam || tam !== (w * h) / 2) break;
        cuadros.push(p - B);
      }
      if (cuadros.length === (camina ? 9 : 1)) {
        i = this.lista.length;
        this.lista.push({ gfx, w, h, cuadros, paleta: rom.u16(o + 2) });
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
      s.cuadros.forEach((fo, f) => {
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

const GFX_ENFERMERA = new Set([58, 0x3F2A]); // OBJ_EVENT_GFX_NURSE y la de los Centros de Kanto
// Obstáculos que se quitan con una MO (servidor/mo.mjs): árbol de CORTE, roca de GOLPE ROCA y roca de FUERZA
export const OBSTACULOS = { 82: 'corte', 86: 'golpe', 87: 'fuerza' }; // OBJ_EVENT_GFX_CUTTABLE_TREE, BREAKABLE_ROCK, PUSHABLE_BOULDER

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
    const s = kanto ? -1 : hoja.sprite(gfx);
    if (s < 0 && !kanto) continue;
    const x = rom.s16(e + 4), y = rom.s16(e + 6);
    if (x < 0 || y < 0 || x >= m.ancho || y >= m.alto) continue;
    const rangos = rom.u8(e + 10);
    const npc = { i: rom.u8(e), x, y, e: rom.u8(e + 8), s, mov: mv.mov, dir: mv.dir, textos };
    if (mv.dirs) npc.dirs = mv.dirs;
    if (mv.mov === 'pasear') { npc.rx = rangos & 15; npc.ry = rangos >> 4; }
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
