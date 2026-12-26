// Lo que te encuentras por los mapas y te quedas una sola vez, leído de la ROM (que solo se lee):
//   bolas     las Poké Balls del suelo (OBJ_EVENT_GFX_ITEM_BALL): qué objeto traen
//   ocultos   los objetos escondidos (BG_EVENT_HIDDEN_ITEM): se encuentran mirando su casilla y pulsando A
//   arboles   los árboles de bayas: cuál, qué baya tienen al empezar y cuánto tarda y da cada baya (gBerries)
//   regalos   la gente que te da algo: lo que dice antes, si pregunta, qué da, lo que dice después y otro día
// Escribe datos/hallazgos.json (lo lee el servidor, servidor/hallazgos.mjs; no se le sirve al navegador, para no
// contar dónde están los escondidos), datos/interfaz/bayas.png (cada baya, una fila con los 9 cuadros de su planta) y,
// en cada mapa de datos/mapas/: `bolas` y `arboles` (solo dónde están) y `da` en la gente que regala.
//   node herramientas/hallazgos.mjs <rom.gba> [--datos <carpeta>] [--region hoenn]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rom, Imagen, dibujarTile, leerPaleta } from './rom.mjs';
import { buscarGrupos, leerMapa } from './mapas.mjs';
import { banderasIniciales } from './guiones.mjs';
import { HojaNpcs } from './npcs.mjs';
import { trazar } from './cinematicas.mjs';

const G_BOLA = 59, G_ARBOL = 60; // OBJ_EVENT_GFX_ITEM_BALL, OBJ_EVENT_GFX_BERRY_TREE
const OCULTO = 7; // BG_EVENT_HIDDEN_ITEM
const TAMANOS = [20, 80, 40, 32, 50, 28, 35, 47]; // en mm, de la Baya Zreza a la Caquic: así se reconoce gBerries
const BAYA = 24, MAX_BAYAS = 80;
// Las banderas que la ROM borra cada día: esos regalos se repiten al día siguiente
const DIARIAS = [2870, 2895];
// Lo que se cobra (el guion lo quita con un comando que no se traza)
const PAGAN = { '24.12#7': 200 };

// gBerries: { obj, horas (por fase), max, min }, la 1 es la primera baya de la mochila
function leerBayas(rom, primera) {
  const base = (() => {
    for (let o = 4; o + BAYA * 8 < rom.n; o += 2) {
      if (rom.b[o] === TAMANOS[0] && rom.b[o + BAYA] === TAMANOS[1] && TAMANOS.every((t, k) => rom.u16(o + k * BAYA) === t)) return o - 2;
    }
    return -1;
  })();
  const r = [null];
  for (let k = 0; base >= 0 && k < MAX_BAYAS; k++) {
    const o = base + k * BAYA, max = rom.u8(o + 4), min = rom.u8(o + 5), horas = rom.u8(o + 16);
    if (!rom.esPtr(rom.u32(o + 8)) || !rom.esPtr(rom.u32(o + 12)) || min < 1 || max < min || max > 40 || horas < 1) break;
    r.push({ obj: primera + k, horas, max, min });
  }
  return r;
}

// El guion que planta los árboles al empezar (setberrytree árbol, baya, fase, uno tras otro): árbol -> baya
function leerPlantados(rom) {
  let mejor = null;
  for (let o = 4; o + 4 < rom.n; o++) {
    if (rom.b[o] !== 0x8A || rom.b[o - 4] === 0x8A) continue;
    let n = 0;
    while (rom.b[o + n * 4] === 0x8A) n++;
    if (n > 20 && n > (mejor?.[1] ?? 0)) mejor = [o, n];
  }
  const r = new Map();
  for (let k = 0; mejor && k < mejor[1]; k++) { const q = mejor[0] + k * 4; r.set(rom.u8(q + 1), rom.u8(q + 2)); }
  return r;
}

// Los dibujos de las plantas (gBerryTreePicTablePointers y, detrás de cada una, la paleta de sus cinco fases)
function dibujarBayas(rom, cuantas, archivo) {
  const { infos, paletas } = new HojaNpcs(rom).t;
  const mia = rom.u32(infos[G_ARBOL] + 0x1C); // la del árbol de la tabla (Baya Meloc, la tercera)
  let tabla = -1;
  for (let o = 8; o + cuantas * 4 < rom.n && tabla < 0; o += 4) {
    if (rom.u32(o) === mia && Array.from({ length: cuantas }, (_, k) => rom.u32(o - 8 + k * 4)).every((p) => rom.esPtr(p))) tabla = o - 8;
  }
  if (tabla < 0) return 0;
  const img = new Imagen(9 * 16, cuantas * 32), FASE = [0, 1, 1, 2, 2, 3, 3, 4, 4];
  for (let k = 0; k < cuantas; k++) {
    const t = rom.off(rom.u32(tabla + k * 4));
    FASE.forEach((fase, f) => {
      const p = rom.off(rom.u32(t + f * 8)), filas = rom.u16(t + f * 8 + 4) / 64; // 2 (16x16) o 4 (16x32)
      const pal = paletas.get(rom.u16(t + 72 + fase * 2));
      if (pal === undefined || ![2, 4].includes(filas)) return;
      const colores = leerPaleta(rom, pal);
      for (let i = 0; i < filas * 2; i++) dibujarTile(img, rom.b, p + i * 32, colores, f * 16 + (i % 2) * 8, k * 32 + (4 - filas + Math.floor(i / 2)) * 8, 0, 0);
    });
  }
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
  fs.writeFileSync(`${archivo}.tmp`, img.png());
  fs.renameSync(`${archivo}.tmp`, archivo);
  return cuantas;
}

// Lo que da alguien, si da algo: { antes, pregunta?, da: [[obj, n]], luego, ya, no?, diario?, paga? }
function leerRegalo(rom, guion, clave, nombre) {
  const seguir = (banderas, respuestas = []) => trazar(rom, guion, { banderas: new Set(banderas), respuestas: [...respuestas] }).ops;
  const ops = seguir([]);
  if (ops.some((o) => ['pelea', 'poke', 'salvaje', 'huevo'].includes(o[0]))) return null;
  const i = ops.findIndex((o) => o[0] === 'obj'), da = ops.filter((o) => o[0] === 'obj').map((o) => [o[1], o[2]]);
  if (i < 0 || da.some(([id, n]) => !(id > 0) || !(n > 0))) return null;
  const textos = (l) => l.filter((o) => o[0] === 't').map((o) => o[1].replace(/\{([EO]):(\d+)\}/g, (_, k, n) => nombre(k, Number(n))));
  const cambia = ops.filter((o) => o[0] === 'ban' && o[2] === 1).map((o) => o[1]);
  const pregunta = ops.slice(0, i).some((o) => o[0] === 'r');
  const p = ops.findIndex((o) => o[0] === 'r');
  const otra = seguir(cambia), corte = otra.findIndex((o) => o[0] === 'obj' || o[0] === 'r');
  const luego = textos(ops.slice(i)), ya = corte >= 0 ? [] : textos(otra);
  return {
    antes: textos(ops.slice(0, pregunta ? p : i)), ...(pregunta ? { pregunta: true, si: textos(ops.slice(p, i)), no: textos(seguir([], [0, 0, 0])).slice(textos(ops.slice(0, p)).length) } : {}),
    da, luego, ya: ya.length ? ya : luego.slice(-1),
    ...(cambia.some((b) => b >= DIARIAS[0] && b <= DIARIAS[1]) ? { diario: true } : {}), ...(PAGAN[clave] ? { paga: PAGAN[clave], siempre: true } : {}),
  };
}

export function hallarMapas(rom, DATOS, { region = 'hoenn', nombre = () => '???', primeraBaya = 0 } = {}) {
  const grupos = buscarGrupos(rom), escondidas = banderasIniciales(rom), carpeta = path.join(DATOS, 'mapas');
  const bayas = leerBayas(rom, primeraBaya), plantados = leerPlantados(rom);
  const r = { version: 1, region, bayas, mapas: {} }, n = { bolas: 0, ocultos: 0, arboles: 0, regalos: 0 }, despues = [];
  for (const f of fs.readdirSync(carpeta).sort()) {
    const id = /^(\d+\.\d+)\.json$/.exec(f)?.[1];
    if (!id) continue;
    const archivo = path.join(carpeta, f), antes = fs.readFileSync(archivo, 'utf8'), datos = JSON.parse(antes);
    if (datos.region !== region || datos.diseno) continue;
    let m;
    try { m = leerMapa(rom, grupos, ...id.split('.').map(Number)); } catch { continue; }
    if (m.ancho !== datos.ancho || m.alto !== datos.alto) continue;
    const s = { bolas: [], ocultos: [], arboles: [], regalos: {} }, dentro = (x, y) => x >= 0 && y >= 0 && x < m.ancho && y < m.alto;
    const cuantos = rom.u8(m.eventos), p = cuantos ? rom.u32(m.eventos + 4) : 0;
    for (const q of datos.npcs ?? []) if (q) delete q.da;
    for (let k = 0; k < cuantos && rom.esPtr(p); k++) {
      const e = rom.off(p) + k * 24, i = rom.u8(e), g = rom.u16(e + 2), x = rom.s16(e + 4), y = rom.s16(e + 6), guion = rom.u32(e + 16);
      if (!dentro(x, y)) continue;
      if (g === G_ARBOL) { const a = rom.u16(e + 14); if (a > 0) s.arboles.push([a, x, y, plantados.get(a) ?? 0]); continue; }
      if (!rom.esPtr(guion)) continue;
      if (g === G_BOLA) {
        const obj = trazar(rom, guion).ops.find((o) => o[0] === 'obj');
        if (escondidas.has(rom.u16(e + 20))) { despues.push(`${id}#${i}`); continue; }
        if (obj?.[1] > 0) s.bolas.push([i, x, y, obj[1], obj[2] || 1]);
        continue;
      }
      const regalo = leerRegalo(rom, guion, `${id}#${i}`, nombre);
      if (!regalo) continue;
      s.regalos[i] = regalo;
      const quien = (datos.npcs ?? []).find((q) => q?.i === i);
      if (quien) quien.da = 1;
    }
    const carteles = rom.u8(m.eventos + 3), c = carteles ? rom.u32(m.eventos + 16) : 0;
    for (let k = 0; k < carteles && rom.esPtr(c); k++) {
      const e = rom.off(c) + k * 12, x = rom.u16(e), y = rom.u16(e + 2);
      if (rom.u8(e + 5) === OCULTO && dentro(x, y) && rom.u16(e + 8) > 0) s.ocultos.push([rom.u16(e + 10), x, y, rom.u16(e + 8), 1]);
    }
    for (const k of ['bolas', 'arboles']) { delete datos[k]; if (s[k].length) datos[k] = s[k].map((v) => v.slice(0, 3)); }
    if (s.bolas.length || s.ocultos.length || s.arboles.length || Object.keys(s.regalos).length) {
      r.mapas[id] = Object.fromEntries(Object.entries(s).filter(([, v]) => (Array.isArray(v) ? v.length : Object.keys(v).length)));
      n.bolas += s.bolas.length; n.ocultos += s.ocultos.length; n.arboles += s.arboles.length; n.regalos += Object.keys(s.regalos).length;
    }
    const texto = JSON.stringify(datos);
    if (texto === antes) continue;
    fs.writeFileSync(`${archivo}.tmp`, texto);
    fs.renameSync(`${archivo}.tmp`, archivo);
  }
  const ruta = path.join(DATOS, 'hallazgos.json');
  fs.writeFileSync(`${ruta}.tmp`, JSON.stringify(r));
  fs.renameSync(`${ruta}.tmp`, ruta);
  const plantas = dibujarBayas(rom, bayas.length - 1, path.join(DATOS, 'interfaz', 'bayas.png'));
  return { ...n, bayas: bayas.length - 1, plantas, despues };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [ruta] = process.argv.slice(2), opcion = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  if (!ruta || ruta.startsWith('--')) { console.error('uso: node herramientas/hallazgos.mjs <rom.gba> [--datos <carpeta>] [--region hoenn]'); process.exit(1); }
  const DATOS = path.resolve(opcion('--datos') ?? fileURLToPath(new URL('../datos/', import.meta.url)));
  const { cargarDatos } = await import('../servidor/combate/datos.mjs');
  const datos = cargarDatos(path.join(DATOS, 'combate'));
  const r = hallarMapas(new Rom(fs.readFileSync(ruta)), DATOS, {
    region: opcion('--region'), primeraBaya: datos.idObj('Cheri Berry'), nombre: (t, n) => (t === 'E' ? datos.nombreEspecie(n) : datos.nombreObj(n)) || '???',
  });
  console.log(`Hallazgos: ${r.bolas} Poké Balls en el suelo, ${r.ocultos} objetos escondidos, ${r.arboles} árboles de bayas (${r.bayas} bayas, ${r.plantas} dibujadas), ${r.regalos} personas que regalan algo.`);
  if (r.despues.length) console.log(`Poké Balls que salen más adelante (no se pusieron): ${r.despues.join(', ')}`);
}
