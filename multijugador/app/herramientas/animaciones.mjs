// Animaciones de los movimientos de la ROM de Pokémon Quetzal (motor de pokeemerald-expansion):
// los guiones de cada movimiento (qué partículas salen, cuándo suena cada efecto, sacudidas,
// destellos y fondos), las plantillas de sprites con sus cuadros y los gráficos de cada partícula.
// Los guiones se traducen a una lista de comandos que reproduce publico/animacion.js; el código
// del juego (las funciones que mueven cada partícula) no se copia: se reconoce por su dirección y
// se le asigna un comportamiento parecido escrito en JavaScript.
import fs from 'node:fs';
import path from 'node:path';
import { BASE, Imagen, lz77, color555, dibujarTile } from './rom.mjs';
import { descomprimir, esSmol } from './smol.mjs';

const DIR = {
  movimientos: 0x847F940, // punteros a guiones, uno por movimiento (con Z y Maximovimientos)
  graficos: 0x913C9BC, // { ptr, u16 tamaño, u16 tag } por tag (desde 10000)
  paletas: 0x913D6AC, // { ptr, u16 tag, u16 0 }
  fondos: 0x913E39C, // { tiles*, paleta*, mapa* }
};
const N_GUIONES = 1015, N_GRAFICOS = 414, N_FONDOS = 83, TAG0 = 10000;

// Funciones del juego que mueven las partículas -> comportamiento en publico/animacion.js
const MOVIMIENTO = {
  0x80F9709: 'enMon', 0x8186699: 'golpe', 0x818061D: 'vortice', 0x816E661: 'converger', 0x8179119: 'orbita',
  0x8177999: 'espiral', 0x8179255: 'electricidad', 0x8178DED: 'orbita2', 0x8177E4D: 'rueda', 0x816C1AD: 'absorber',
  0x817A7F9: 'enMonInv', 0x8185AC5: 'punoPatada', 0x816FF55: 'energia', 0x81762A5: 'enMonB3', 0x8141B6D: 'volverMon',
  0x816BF89: 'convergerAtk', 0x81E60B5: 'linealAbs', 0x817CFED: 'enMonInv', 0x8141D59: 'moverMon', 0x8178F51: 'linealD3',
  0x81853D5: 'tierra', 0x8180591: 'fragmento', 0x81868B5: 'golpe', 0x81804CD: 'roca', 0x8180961: 'arena',
  0x8141A65: 'embestida', 0x816BEE9: 'polvo', 0x80F9771: 'lineal', 0x817D34D: 'lineal', 0x818160D: 'linealLento',
  0x8177C3D: 'lineal', 0x8175FBD: 'llamarada', 0x80F9805: 'arco', 0x8176269: 'chorro', 0x81790A1: 'enMon',
  0x8178C7D: 'rayoArriba', 0x817BEF1: 'aleatorio', 0x8183BFD: 'mordisco', 0x817BEA1: 'golpe', 0x8185B6D: 'mezclaCompleja',
  // Reconocidas emparejando cada plantilla con la de pokeemerald-expansion que ocupa su lugar en el guion del
  // mismo movimiento (o por su gráfico, si su nombre no sale en los guiones): la función del juego, al lado.
  0x81888F5: 'enMon', 0x81896FD: 'enMon', // SpriteCB_AnimSpriteOnSelectedMonPos
  0x8175F45: 'subeObjetivo', // AnimFlyUpTarget
  0x8189235: 'golpeAzar', // SpriteCB_RandomCentredHits
  0x817CEED: 'salpicar', // AnimSludgeBombHitParticle
  0x816CFFD: 'tornado', // AnimMoveTwisterParticle
  0x817C345: 'pato', 0x81749B5: 'estallido', // AnimDizzyPunchDuck, AnimParticleBurst
  0x81832B9: 'llamaSitio', // AnimDragonRageFirePlume
  0x81750A9: 'dispersar', // AnimOrbitScatter
  0x816F155: 'estrellas', // AnimGrantingStars
  0x81836F5: 'sobrecalor', // AnimOverheatFlame
  0x81E1941: 'humo', // AnimBlackSmoke
  0x8173CC5: 'anillo', // AnimUproarRing
  0x817BE75: 'pataDiagonal', // AnimJumpKick
  0x81899E1: 'geiser', 0x8189A35: 'geiser', // SpriteCB_Geyser
  0x8184DB5: 'barro', // AnimMudSportDirt
  0x8176A15: 'burbujas', // AnimSmallDriftingBubbles
  0x81700E5: 'conversion', // AnimConversion
  0x8183359: 'danzaDragon', // AnimDragonDanceOrb
  0x816E415: 'volando', // AnimFlyingParticle
  0x81E1AC1: 'alerta', // AnimTealAlert
  0x8183CB1: 'lagrima', // AnimTearDrop
  0x817CF6D: 'gotaAcida', // AnimAcidPoisonDroplet
  0x81779DD: 'llamaGrande', 0x8177A55: 'llamaGrandeObj', // AnimFirePlume, AnimLargeFlame
  0x817AB39: 'masAlla', // AnimMoveParticleBeyondTarget
  0x8177E0D: 'cruzFuego', // AnimFireCross
  0x8175639: 'nota', 0x8171175: 'nota', 0x81714D1: 'nota', // AnimJaggedMusicNote, AnimWavyMusicNotes, AnimSlowFlyingMusicNotes
  0x81E427D: 'petalo', // AnimSweetScentPetal
  0x8174F6D: 'orbitaRapida', // AnimOrbitFast
  0x817982D: 'orbeCrece', 0x8179E15: 'orbeCrece', // AnimGrowingChargeOrb, AnimGrowingShockWaveOrb
  0x816F795: 'reverencia', // AnimBowMon
  0x816CA75: 'flor', 0x816CB41: 'flor', // AnimPetalDanceBigFlower, AnimPetalDanceSmallFlower
  0x817195D: 'piquete', // AnimPoisonJabProjectile
  0x8189751: 'anilloSube', // SpriteCB_SurroundingRing
  0x816E909: 'corte', // AnimCuttingSlice
  0x8183161: 'llamaFuera', // AnimOutrageFlame
  0x81775D5: 'burbujaPulso', // AnimWaterPulseBubble
  0x816C219: 'rafaga', // AnimHyperBeamOrb
  0x817D44D: 'subirVolar', 0x817D4D9: 'caerVolar', // AnimFlyBallUp, AnimFlyBallAttack
  0x8179885: 'puff', // AnimElectricPuff
  0x8188DDD: 'caer', // SpriteCB_FallingObject
  0x81837F1: 'meteoro', // AnimDracoMeteorRock
  0x816CE79: 'arco', 0x8180231: 'arco', // AnimTranslateLinearSingleSineWave, AnimMissileArc
  0x8180A45: 'elevar', // AnimRaiseSprite
  0x816C925: 'espora', // AnimSporeParticle
  0x817C2AD: 'pisoton', // AnimStompFoot
  0x8173A79: 'anilloViaje', // AnimHyperVoiceRing
  0x8184D25: 'tierraDispersa', // AnimDirtScatter
  0x8183329: 'lineal', 0x817B1BD: 'lineal', // AnimDragonFireToTarget, AnimThrowMistBall
  0x80FAD19: 'bolaClima', // AnimWeatherBallDown
  0x818686D: 'esperar', // AnimCrossImpact
  0x8188A39: 'enMonDura', // SpriteCB_SpriteOnMonForDuration
  0x8180FB1: 'tumba', // AnimRockTomb
};
// Tareas visuales y de sonido -> comportamiento
const TAREA = {
  0x818692D: 'mezcla', 0x8141391: 'sacudir', 0x81414B5: 'sacudir2', 0x8141669: 'sacudirSitio', 0x8185CCD: 'mezclaCiclo',
  0x8186B55: 'mezclaTag', 0x8187961: 'deslizarFondo', 0x8185511: 'temblor', 0x81E0E4D: 'se', 0x81E0E81: 'se',
  0x8141A2D: 'elipse', 0x8141929: 'elipse', 0x814257D: 'aplastar', 0x81423B5: 'mecer', 0x8186971: 'mezcla',
  0x80F9B01: 'destelloMon', 0x81429FD: 'sacudirSitio', 0x81E0A71: 'grito', 0x81E0CED: 'grito', 0x81E0C59: 'esperaGrito',
  0x81E07A9: 'seBucle', 0x81E0681: 'seDoble', 0x81E0FA5: 'se', 0x8141FCD: 'moverYVolver',
};

const o = (d) => d - BASE;

function leerPaleta(rom, ptr) {
  const p = o(ptr);
  if (rom.u8(p) === 0x10) {
    const d = lz77(rom, p);
    return Array.from({ length: d.length >> 1 }, (_, i) => color555(d[i * 2] | (d[i * 2 + 1] << 8)));
  }
  return Array.from({ length: 16 }, (_, i) => color555(rom.u16(p + i * 2)));
}

// ----------------------------------------------------------------------------- guiones

function comando(rom, p) {
  const u8 = (k) => rom.u8(p + k), s8 = (k) => rom.b.readInt8(p + k), u16 = (k) => rom.u16(p + k), u32 = (k) => rom.u32(p + k);
  const args = (k, n) => Array.from({ length: n }, (_, i) => rom.s16(p + k + i * 2));
  const op = u8(0);
  switch (op) {
    case 0x00: return { c: ['cargar', u16(1)], sig: 3 };
    case 0x01: return { c: null, sig: 3 };
    case 0x02: return { c: ['spr', u32(1), u8(5), ...args(7, u8(6))], sig: 7 + u8(6) * 2 };
    case 0x03: return { c: ['tarea', u32(1), ...args(7, u8(6))], sig: 7 + u8(6) * 2 };
    case 0x04: return { c: ['espera', u8(1)], sig: 2 };
    case 0x05: return { c: ['visual'], sig: 1 };
    case 0x06: case 0x07: return { c: null, sig: 1 };
    case 0x08: return { c: ['fin'], sig: 0 };
    case 0x09: return { c: ['se', u16(1), 0], sig: 3 };
    case 0x0A: case 0x0B: case 0x22: case 0x23: case 0x28: case 0x2A: case 0x2D: case 0x2E: return { c: null, sig: 2 };
    case 0x0C: return { c: null, sig: 3 };
    case 0x0D: case 0x16: case 0x20: case 0x29: case 0x2F: return { c: null, sig: 1 };
    case 0x0E: return { c: ['llamar', u32(1)], sig: 5, salto: u32(1) };
    case 0x0F: return { c: ['volver'], sig: 0 };
    case 0x10: return { c: ['ponArg', u8(1), rom.s16(p + 2)], sig: 4 };
    case 0x11: return { c: ['dosTurnos', u32(1), u32(5)], sig: 0, saltos: [u32(1), u32(5)] };
    case 0x12: return { c: ['siTurno', u8(1), u32(2)], sig: 6, saltos: [u32(2)] };
    case 0x13: return { c: ['ir', u32(1)], sig: 0, saltos: [u32(1)] };
    case 0x14: return { c: ['fondo', u8(1)], sig: 2 };
    case 0x15: return { c: ['quitarFondo'], sig: 1 };
    case 0x17: return { c: ['esperaFondo'], sig: 1 };
    case 0x18: return { c: ['fondo', u8(1)], sig: 2 };
    case 0x19: return { c: ['se', u16(1), s8(3)], sig: 4 };
    case 0x1A: return { c: null, sig: 2 };
    case 0x1B: case 0x26: case 0x27: return { c: ['se', u16(1), s8(3)], sig: 7 };
    case 0x1C: return { c: ['seBucle', u16(1), s8(3), u8(4), u8(5)], sig: 6 };
    case 0x1D: return { c: ['seRetrasado', u16(1), s8(3), u8(4)], sig: 5 };
    case 0x1E: return { c: null, sig: 3 };
    case 0x1F: return { c: ['tarea', u32(1), ...args(6, u8(5))], sig: 6 + u8(5) * 2 };
    case 0x21: return { c: ['siArg', u8(1), rom.s16(p + 2), u32(4)], sig: 8, saltos: [u32(4)] };
    case 0x24: return { c: null, sig: 5 }; // solo en concursos
    case 0x25: return { c: ['fondoLado', u8(1), u8(2)], sig: 4 };
    case 0x2B: return { c: ['invisible', u8(1)], sig: 2 };
    case 0x2C: return { c: ['visible', u8(1)], sig: 2 };
    case 0x30: return { c: ['tarea', u32(1), ...args(8, u8(7))], sig: 8 + u8(7) * 2 };
    case 0x31: case 0x32: return { c: ['spr', u32(1), u8(5), ...args(8, u8(7))], sig: 8 + u8(7) * 2 };
    case 0x33: return { c: ['siTipo', u8(1), u32(2)], sig: 6, saltos: [u32(2)] };
    case 0x34: return { c: null, sig: 3 + u8(2) * 2 };
    default: return null;
  }
}

// Traduce los guiones. Cada dirección de inicio (movimiento o destino de un salto) es una rutina.
function leerGuiones(rom) {
  const rutinas = new Map(); // dirección -> índice
  const lista = [];
  const plantillas = new Map();
  const pendientes = [];
  const rutina = (dir) => {
    if (!rom.esPtr(dir)) return -1;
    if (!rutinas.has(dir)) { rutinas.set(dir, lista.length); lista.push(null); pendientes.push(dir); }
    return rutinas.get(dir);
  };
  const movs = [];
  for (let i = 0; i < N_GUIONES; i++) movs.push(rutina(rom.u32(o(DIR.movimientos) + i * 4)));
  while (pendientes.length) {
    const dir = pendientes.pop();
    const cmds = [];
    let p = o(dir);
    for (let n = 0; n < 600; n++) {
      const r = comando(rom, p);
      if (!r) { cmds.push(['fin']); break; }
      const c = r.c;
      if (c) {
        if (c[0] === 'spr') { if (!plantillas.has(c[1])) plantillas.set(c[1], plantillas.size); c[1] = plantillas.get(c[1]); }
        if (c[0] === 'tarea') c[1] = TAREA[c[1]] || '?';
        if (c[0] === 'llamar' || c[0] === 'ir') c[1] = rutina(c[1]);
        if (c[0] === 'dosTurnos') { c[1] = rutina(c[1]); c[2] = rutina(c[2]); }
        if (c[0] === 'siTurno' || c[0] === 'siTipo') c[2] = rutina(c[2]);
        if (c[0] === 'siArg') c[3] = rutina(c[3]);
        cmds.push(c);
      }
      if (r.sig === 0) break;
      p += r.sig;
    }
    lista[rutinas.get(dir)] = cmds;
  }
  return { movs, guiones: lista, plantillas };
}

// ----------------------------------------------------------------------------- plantillas

const TAMANOS = [[[8, 8], [16, 16], [32, 32], [64, 64]], [[16, 8], [32, 8], [32, 16], [64, 32]], [[8, 16], [8, 32], [16, 32], [32, 64]]];

function leerCuadros(rom, ptr) {
  const lista = [];
  if (!rom.esPtr(ptr)) return lista;
  for (let s = 0; s < 8; s++) {
    const q = rom.u32(o(ptr) + s * 4);
    if (!rom.esPtr(q)) break;
    const sec = [];
    let ok = true;
    for (let k = 0, p = o(q); k < 64; k++, p += 4) {
      const tipo = rom.s16(p), w = rom.u32(p);
      if (tipo === -1) { sec.push(['E']); break; }
      if (tipo === -2) { sec.push(['J', (w >>> 16) & 63]); break; }
      if (tipo === -3) { sec.push(['L', (w >>> 16) & 63]); continue; }
      if (tipo < 0 || tipo > 1023) { ok = false; break; }
      sec.push([tipo, (w >>> 16) & 63, (w >>> 22) & 1, (w >>> 23) & 1]);
    }
    if (!ok || !sec.length) break;
    lista.push(sec);
  }
  return lista;
}

function leerAfines(rom, ptr) {
  const lista = [];
  if (!rom.esPtr(ptr)) return lista;
  for (let s = 0; s < 8; s++) {
    const q = rom.u32(o(ptr) + s * 4);
    if (!rom.esPtr(q)) break;
    const sec = [];
    for (let k = 0, p = o(q); k < 64; k++, p += 8) {
      const tipo = rom.u16(p);
      if (tipo === 0x7FFF) { sec.push(['E']); break; }
      if (tipo === 0x7FFE) { sec.push(['J', rom.u16(p + 2)]); break; }
      if (tipo === 0x7FFD) { sec.push(['L', rom.u16(p + 2)]); continue; }
      sec.push([rom.s16(p), rom.s16(p + 2), rom.b.readInt8(p + 4), rom.u8(p + 5)]);
    }
    if (!sec.length) break;
    lista.push(sec);
  }
  return lista;
}

function leerPlantilla(rom, dir) {
  const p = o(dir);
  const tag = rom.u16(p), pal = rom.u16(p + 2), oam = rom.u32(p + 4);
  let w = 16, h = 16, semi = 0, afin = 0;
  if (rom.esPtr(oam)) {
    const a = rom.u32(o(oam));
    const forma = (a >>> 14) & 3, tam = (a >>> 30) & 3;
    [w, h] = (TAMANOS[forma] || TAMANOS[0])[tam];
    semi = ((a >>> 10) & 3) === 1 ? 1 : 0;
    afin = (a >>> 8) & 3;
  }
  const cb = rom.u32(p + 20);
  return {
    tag, pal, w, h, semi, doble: afin === 3 ? 1 : 0,
    cuadros: leerCuadros(rom, rom.u32(p + 8)), afines: leerAfines(rom, rom.u32(p + 16)),
    m: MOVIMIENTO[cb] || '?',
  };
}

// ----------------------------------------------------------------------------- gráficos

function tablaPorTag(rom, dir, n, esPaleta) {
  const m = new Map();
  for (let i = 0; i < n; i++) {
    const e = o(dir) + i * 8;
    const p = rom.u32(e);
    if (!rom.esPtr(p)) continue;
    const tag = esPaleta ? rom.u16(e + 4) : rom.u16(e + 6);
    if (!m.has(tag)) m.set(tag, { p, tam: esPaleta ? 32 : rom.u16(e + 4) });
  }
  return m;
}

function guardarGrafico(rom, pics, pals, tag, pal, ruta) {
  const pic = pics.get(tag), pa = pals.get(pal) || pals.get(tag);
  if (!pic || !pa) return null;
  const q = o(pic.p);
  const datos = rom.u8(q) === 0x10 || esSmol(rom, q) ? descomprimir(rom, q) : rom.b.subarray(q, q + pic.tam);
  const paleta = leerPaleta(rom, pa.p).slice(0, 16);
  const n = Math.floor(datos.length / 32);
  if (!n) return null;
  const img = new Imagen(128, Math.ceil(n / 16) * 8);
  for (let t = 0; t < n; t++) dibujarTile(img, datos, t * 32, paleta, (t % 16) * 8, Math.floor(t / 16) * 8, false, false);
  fs.writeFileSync(ruta, img.png());
  return n;
}

function guardarFondo(rom, id, ruta) {
  const e = o(DIR.fondos) + id * 12;
  const tiles = descomprimir(rom, o(rom.u32(e))), paleta = leerPaleta(rom, rom.u32(e + 4)), mapa = descomprimir(rom, o(rom.u32(e + 8)));
  const n = mapa.length >> 1;
  const altoT = Math.min(32, Math.ceil(n / 32));
  let base = 15;
  for (let i = 0; i < n; i++) base = Math.min(base, mapa[i * 2 + 1] >> 4);
  const img = new Imagen(256, altoT * 8);
  for (let i = 0; i < 32 * altoT && i < n; i++) {
    const v = mapa[i * 2] | (mapa[i * 2 + 1] << 8);
    const np = ((v >> 12) - base) * 16;
    const pp = paleta.length >= np + 16 ? paleta.slice(np, np + 16) : paleta.slice(0, 16);
    const x = (i % 32) * 8, y = Math.floor(i / 32) * 8;
    for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 8; xx++) img.pon(x + xx, y + yy, pp[0]);
    dibujarTile(img, tiles, (v & 0x3FF) * 32, pp, x, y, v & 0x400, v & 0x800);
  }
  fs.writeFileSync(ruta, img.png());
  return { w: 256, h: altoT * 8 };
}

function comprobar(rom) {
  const p = rom.u32(o(DIR.movimientos) + 4); // Destructor
  if (!rom.esPtr(p)) return false;
  const q = o(p);
  return rom.u8(q) === 0x00 && rom.u16(q + 1) === 10135 && rom.u16(o(DIR.graficos) + 6) === TAG0 && rom.u16(o(DIR.paletas) + 4) === TAG0;
}

export function extraerAnimaciones(rom, carpeta) {
  if (!comprobar(rom)) {
    console.warn('  Aviso: las animaciones de los movimientos no están donde se esperaba; no se sacan.');
    return null;
  }
  fs.rmSync(carpeta, { recursive: true, force: true });
  fs.mkdirSync(path.join(carpeta, 'gfx'), { recursive: true });
  fs.mkdirSync(path.join(carpeta, 'fondos'), { recursive: true });
  const { movs, guiones, plantillas } = leerGuiones(rom);
  const pics = tablaPorTag(rom, DIR.graficos, N_GRAFICOS, false), pals = tablaPorTag(rom, DIR.paletas, N_GRAFICOS, true);
  const listaPlantillas = [];
  const graficos = {};
  let fallos = 0;
  for (const [dir] of [...plantillas].sort((a, b) => a[1] - b[1])) {
    let t;
    try { t = leerPlantilla(rom, dir); } catch { t = { tag: 0, pal: 0, w: 16, h: 16, cuadros: [], afines: [], m: '?' }; fallos++; }
    const clave = `${t.tag}_${t.pal}`;
    if (t.tag >= TAG0 && !(clave in graficos)) {
      try { graficos[clave] = guardarGrafico(rom, pics, pals, t.tag, t.pal, path.join(carpeta, 'gfx', `${clave}.png`)); } catch { graficos[clave] = null; fallos++; }
    }
    t.g = t.tag >= TAG0 && graficos[clave] ? clave : null;
    listaPlantillas.push(t);
  }
  // fondos de los movimientos y sonidos que usan
  const fondos = {};
  const sonidos = new Set();
  for (const r of guiones) for (const c of r) {
    if (c[0] === 'fondo' || c[0] === 'fondoLado') for (const id of c.slice(1)) if (id < N_FONDOS && !(id in fondos)) {
      try { fondos[id] = guardarFondo(rom, id, path.join(carpeta, 'fondos', `${id}.png`)); } catch { fondos[id] = null; fallos++; }
    }
    if (c[0] === 'se' || c[0] === 'seBucle' || c[0] === 'seRetrasado') sonidos.add(c[1]);
    if (c[0] === 'tarea' && (c[1] === 'se' || c[1] === 'seBucle')) sonidos.add(c[2]);
    if (c[0] === 'tarea' && c[1] === 'seDoble') { sonidos.add(c[2]); sonidos.add(c[3]); }
  }
  for (const id of [...sonidos]) if (!(id > 0 && id < 1000)) sonidos.delete(id);
  fs.writeFileSync(path.join(carpeta, 'anims.json'), JSON.stringify({ movs, guiones, plantillas: listaPlantillas, fondos }));
  const conocidos = listaPlantillas.filter((t) => t.m !== '?').length;
  console.log(`  animaciones: ${N_GUIONES} movimientos, ${guiones.length} rutinas, ${listaPlantillas.length} plantillas`
    + ` (${conocidos} con movimiento conocido), ${Object.keys(graficos).length} gráficos, ${Object.keys(fondos).length} fondos,`
    + ` ${sonidos.size} efectos de sonido${fallos ? `, ${fallos} fallos` : ''}`);
  return { sonidos: [...sonidos].sort((a, b) => a - b) };
}
