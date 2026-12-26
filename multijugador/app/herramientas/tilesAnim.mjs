// Qué tiles se animan en cada par de tilesets (el agua, las flores, las cascadas, la lava...), sacado corriendo el
// código de la ROM con herramientas/thumb.mjs, como lo hace el juego (src/tileset_anims.c):
//   1. el `callback` del tileset primario y luego el del secundario (struct Tileset +0x14) dejan en la RAM su
//      contador máximo y la función que anima (sPrimaryTilesetAnimCallback...);
//   2. cada cuadro el juego le pasa a esa función su contador (0..máximo-1) y ella pide copiar a la VRAM uno de sus
//      cuadros (AppendTilesetAnimToBuffer(src, dest, size): queda en un búfer { src, dest, size } en la RAM).
// Aquí se corre la función con cada valor del contador y se leen esos pedidos del búfer.
//
// programaDe(rom, primario, secundario) -> { anims: [{ tile, n, ciclo, eventos: [[t, src]] }], avisos }
//   tile: el primer tile de la VRAM que cambia (el número de tile de los metatiles); n: cuántos tiles;
//   ciclo: el contador máximo (el contador avanza uno por cuadro, a 60 por segundo); eventos: en qué valor del
//   contador se copia qué cuadro (dirección en la ROM de n tiles de 32 bytes).
import { Thumb } from './thumb.mjs';

const VRAM = 0x06000000, VRAM_BG = 0x06010000;
const esRom = (v) => v >= 0x08000000 && v < 0x0A000000;

// Los callbacks: { cb (función que anima, o 0), max (contador máximo) } de un init, sobre la CPU que ya corrió el del
// primario (el secundario copia su máximo)
function correrInit(cpu, init) {
  if (!init || !esRom(init & ~1)) return { cb: 0, max: 0 };
  let cb = 0, max = 0;
  cpu.alEscribir = (dir, v, bytes) => {
    if (dir < 0x02000000 || dir >= 0x04000000) return;
    if (bytes === 4 && esRom(v) && (v & 1)) cb = v;
    if (bytes === 4 && v === 0) cb = cb || 0;
    if (bytes === 2 && v > max) max = v;
  };
  cpu.llamar(init, []);
  cpu.alEscribir = null;
  return { cb, max };
}

const copiarRam = (cpu) => cpu.ram.map((m) => m.b.slice());
const ponerRam = (cpu, copia) => cpu.ram.forEach((m, i) => m.b.set(copia[i]));

// Los pedidos { src, dest, size } que deja la función de animación con el contador t
function pedidos(cpu, cb, t, base) {
  ponerRam(cpu, base);
  const escritos = new Map(); // dir -> [valor, bytes]
  cpu.alEscribir = (dir, v, bytes) => { if (dir >= 0x02000000 && dir < 0x04000000) escritos.set(dir, [v, bytes]); };
  cpu.llamar(cb, [t]);
  cpu.alEscribir = null;
  const r = [];
  for (const [dir, [v, bytes]] of escritos) {
    if (bytes !== 4 || !esRom(v)) continue;
    const d = escritos.get(dir + 4), s = escritos.get(dir + 8);
    if (!d || d[1] !== 4 || d[0] < VRAM || d[0] >= VRAM_BG || !s) continue;
    const size = s[1] === 2 ? s[0] : s[0] & 0xFFFF;
    if (!size || size % 32 || size > 0x4000) continue;
    r.push({ src: v, tile: (d[0] - VRAM) / 32, n: size / 32 });
  }
  return r;
}

export function programaDe(rom, primario, secundario) {
  const avisos = [];
  const cpu = new Thumb(rom.b ?? rom);
  const init = (ts) => (ts ? cpu.u32(ts + 0x14) : 0);
  let p = { cb: 0, max: 0 }, s = { cb: 0, max: 0 };
  try { p = correrInit(cpu, init(primario)); } catch (e) { avisos.push(`init del primario ${primario.toString(16)}: ${e.message}`); }
  try { s = correrInit(cpu, init(secundario)); } catch (e) { avisos.push(`init del secundario ${secundario.toString(16)}: ${e.message}`); }
  const base = copiarRam(cpu);
  const porDestino = new Map(); // "tile,n" -> anim
  for (const { cb, max } of [p, s]) {
    if (!cb || !max) continue;
    for (let t = 0; t < max; t++) {
      let lista;
      try { lista = pedidos(cpu, cb, t, base); } catch (e) { avisos.push(`animación ${cb.toString(16)} con ${t}: ${e.message}`); break; }
      for (const { src, tile, n } of lista) {
        const k = `${tile},${n}`;
        if (!porDestino.has(k)) porDestino.set(k, { tile, n, ciclo: max, eventos: [] });
        porDestino.get(k).eventos.push([t, src]);
      }
    }
  }
  return { anims: [...porDestino.values()].sort((a, b) => a.tile - b.tile), avisos };
}
