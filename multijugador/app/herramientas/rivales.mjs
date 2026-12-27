// Los entrenadores rivales de frente en el combate (gTrainerFrontPicTable de Quetzal Alpha 9): sus dibujos de 64x64
// (el primer cuadro) con su paleta, y qué dibujo le toca a cada NPC:
// - porGrafico: el sprite del mapa (graphicsId) -> el dibujo que más usan los entrenadores de la ROM con ese sprite
//   (cada NPC del mapa con trainerbattle en su guion -> gTrainers[número].trainerPic);
// - porClase: la clase (MONTAÑERO, CAZABICHOS...) -> su dibujo, de ellos y de ellas (gTrainerClassNames).
// Sale a datos/combate/interfaz/rivales.png (16 por fila) y rivales.json. Las direcciones se comprueban.
import fs from 'node:fs';
import path from 'node:path';
import { BASE, Imagen, color555, dibujarTile, leerTexto } from './rom.mjs';
import { descomprimir } from './smol.mjs';
import { buscarGrupos } from './mapas.mjs';
import { recorrer, banderasIniciales } from './guiones.mjs';

const DIR = {
  fotos: 0x85019C4, // { ptr (comprimido), u16 tamaño (0x800 por cuadro), u16 tag = número } x 131
  paletas: 0x85022AC, // { ptr, u16 tag = número, u16 0 }
  entrenadores: 0x851C240, // gTrainers: 32 bytes { party*, items[4], clase u8, música|ella u8, dibujo u8, nombre[11], ... }
  clases: 0x851BE44, // gTrainerClassNames: 13 bytes cada una
};
const CUADRO = 0x800, TAM_ENTRENADOR = 32, TAM_CLASE = 13, POR_FILA = 16;
// Clases de nuestros entrenadores (herramientas/poblar/comun.json) que en la ROM se llaman distinto o no existen:
// la clase de la ROM que más se les parece (para los que tienen un sprite que la ROM no usa en entrenadores)
const PARECIDOS = {
  'NIÑO': ['JOVEN', 'el'], 'CHICO': ['JOVEN', 'el'], 'NIÑA': ['CHICA', 'ella'], 'COLEGIAL': ['ESCOLAR', 'el'],
  'ANCIANO': ['POKéABU', 'el'], 'ANCIANA': ['POKéABU', 'ella'], 'KARATECA': ['KARATEKA', 'el'], 'PSÍQUICO': ['MÉDIUM', 'el'],
  'MÍSTICA': ['MÉDIUM', 'ella'], 'NINJA': ['CHICO NINJA', 'el'], 'BELLEZA': ['BELLA', 'ella'], 'CICLISTA': ['TRIATLETA', 'el'],
  'ATLETA': ['TRIATLETA', 'el'], 'MANIACO': ['POKéMANÍACO', 'el'], 'NIÑO RICO': ['NIÑO BIEN', 'el'], 'DAMA': ['DAMISELA', 'ella'],
  'EXPERTO': ['ENTRE. GUAY', 'el'], 'EXPERTA': ['ENTRE. GUAY', 'ella'],
};
const o = (d) => d - BASE;

function contarFotos(rom) {
  let n = 0;
  while (n < 256 && rom.esPtr(rom.u32(o(DIR.fotos) + n * 8)) && rom.u16(o(DIR.fotos) + n * 8 + 6) === n) n++;
  // Alpha 9 deja libre la entrada 131. Las fichas regionales continúan a partir de 132.
  if (n === 131) {
    n++;
    while (n < 1024 && rom.esPtr(rom.u32(o(DIR.fotos) + n * 8)) && rom.u16(o(DIR.fotos) + n * 8 + 6) === n) n++;
  }
  return n;
}

function comprobar(rom, n) {
  if (n < 100) return false;
  for (let k = 0; k < n; k++) {
    if (k === 131) continue;
    const p = o(DIR.paletas) + k * 8, tam = rom.u16(o(DIR.fotos) + k * 8 + 4);
    if (!rom.esPtr(rom.u32(p)) || rom.u16(p + 4) !== k || rom.u16(p + 6) !== 0 || !tam || tam % CUADRO) return false;
  }
  // PETRA (265) y MARCIAL (266), líderes de clase LÍDER con su dibujo propio, como en Esmeralda
  const e = (id) => o(DIR.entrenadores) + id * TAM_ENTRENADOR;
  return leerTexto(rom, e(265) + 15, 11) === 'PETRA' && leerTexto(rom, e(266) + 15, 11) === 'MARCIAL'
    && leerTexto(rom, o(DIR.clases) + rom.u8(e(265) + 12) * TAM_CLASE, 13) === 'LÍDER';
}

// El dibujo más común de cada clave (en empate, el número más bajo)
const masComun = (cuenta) => Object.fromEntries([...cuenta].map(([k, c]) => [k, [...c].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]]));
const sumar = (m, k, v) => { if (!m.has(k)) m.set(k, new Map()); m.get(k).set(v, (m.get(k).get(v) ?? 0) + 1); };

// Qué dibujo usan los NPCs de los mapas de la ROM (por graphicsId) y cada clase de entrenador
function asignar(rom, n) {
  const grupos = buscarGrupos(rom), banderas = banderasIniciales(rom);
  const porGrafico = new Map(), porClase = new Map();
  const pares = []; // [graphicsId, número de entrenador]
  const ent = (id) => o(DIR.entrenadores) + id * TAM_ENTRENADOR;
  const clase = (c) => leerTexto(rom, o(DIR.clases) + c * TAM_CLASE, 13);
  for (let g = 0; g < grupos.tablas.length; g++) {
    for (let k = 0; k < grupos.tamanos[g]; k++) {
      const cabeza = rom.u32(rom.off(grupos.tablas[g]) + k * 4); // MapHeader: { layout*, events*, ... }
      if (!rom.esPtr(cabeza) || !rom.esPtr(rom.u32(rom.off(cabeza) + 4))) continue;
      const ev = rom.off(rom.u32(rom.off(cabeza) + 4)), cuantosNpc = rom.u8(ev), p = rom.u32(ev + 4);
      if (!cuantosNpc || !rom.esPtr(p)) continue;
      for (let i = 0; i < Math.min(cuantosNpc, 64); i++) {
        const e = rom.off(p) + i * 24, script = rom.u32(e + 16);
        if (!rom.esPtr(script)) continue;
        let r;
        try { r = recorrer(rom, script, new Set(banderas)); } catch { continue; }
        const id = r.idEntrenador;
        if (!id || id > 2000 || !rom.esPtr(rom.u32(ent(id))) || rom.u8(ent(id) + 14) >= n) continue;
        pares.push([rom.u16(e + 2), id]);
      }
    }
  }
  // cada entrenador cuenta una vez por sprite; y no cuentan los de un guion que comparten NPCs de muchos sprites
  // distintos (hay mapas llenos de gente con el mismo guion de pelea)
  const sprites = new Map();
  for (const [gfx, id] of pares) { if (!sprites.has(id)) sprites.set(id, new Set()); sprites.get(id).add(gfx); }
  for (const [id, gs] of sprites) {
    if (gs.size > 2) continue;
    const foto = rom.u8(ent(id) + 14), c = clase(rom.u8(ent(id) + 12)), ella = rom.u8(ent(id) + 13) & 0x80;
    for (const gfx of gs) sumar(porGrafico, gfx, foto);
    if (c) sumar(porClase, `${c}|${ella ? 'ella' : 'el'}`, foto);
  }
  const clases = {};
  for (const [k, f] of Object.entries(masComun(porClase))) {
    const [c, quien] = k.split('|');
    (clases[c] ??= {})[quien] = f;
  }
  for (const [nuestra, [rom, quien]] of Object.entries(PARECIDOS)) {
    const f = clases[rom]?.[quien];
    if (!clases[nuestra] && Number.isInteger(f)) clases[nuestra] = { [quien]: f };
  }
  return { porGrafico: masComun(porGrafico), porClase: clases };
}

// { cuantos, porFila, porGrafico, porClase, generico } o null si la ROM no cuadra
export function extraerRivales(rom, carpeta) {
  const n = contarFotos(rom);
  if (!comprobar(rom, n)) { console.warn('  rivales: las tablas de entrenadores de frente no cuadran; no se sacan'); return null; }
  const filas = Math.ceil(n / POR_FILA);
  const img = new Imagen(POR_FILA * 64, filas * 64);
  for (let k = 0; k < n; k++) {
    if (k === 131) continue;
    const datos = descomprimir(rom, o(rom.u32(o(DIR.fotos) + k * 8)), CUADRO); // el primer cuadro
    const pd = descomprimir(rom, o(rom.u32(o(DIR.paletas) + k * 8)), 32);
    const pal = Array.from({ length: 16 }, (_, c) => color555(pd[c * 2] | (pd[c * 2 + 1] << 8)));
    const x0 = (k % POR_FILA) * 64, y0 = Math.floor(k / POR_FILA) * 64;
    for (let t = 0; t < 64; t++) dibujarTile(img, datos, t * 32, pal, x0 + (t % 8) * 8, y0 + Math.floor(t / 8) * 8, false, false);
  }
  const { porGrafico, porClase } = asignar(rom, Math.min(n, 131));
  // si un NPC no tiene con qué: el ENTRENADOR GUAY (ENTRE. GUAY), o el más usado
  const usos = new Map();
  for (const f of Object.values(porGrafico)) usos.set(f, (usos.get(f) ?? 0) + 1);
  const generico = porClase['ENTRE. GUAY']?.el ?? [...usos].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  fs.mkdirSync(carpeta, { recursive: true });
  fs.writeFileSync(path.join(carpeta, 'rivales.png'), img.png());
  const info = { cuantos: n, porFila: POR_FILA, porGrafico, porClase, generico };
  fs.writeFileSync(path.join(carpeta, 'rivales.json'), JSON.stringify(info));
  return info;
}
