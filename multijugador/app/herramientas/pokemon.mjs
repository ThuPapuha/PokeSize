// Datos de combate de la ROM de Pokémon Quetzal (Alpha 9, base pokeemerald-expansion):
// especies, movimientos, habilidades, objetos, encuentros salvajes, sprites e iconos.
// Las direcciones son las de Quetzal Alpha 9 en español; se comprueban con datos conocidos
// (Bulbasaur, Destructor, Espesura...) y si no cuadran se avisa en vez de sacar basura.
import fs from 'node:fs';
import path from 'node:path';
import { BASE, Imagen, color555, leerTexto, TEXTO } from './rom.mjs';
import { descomprimir } from './smol.mjs';

export const DIR = {
  especies: 0x855DA18, // 36 bytes por especie
  nombresEspecies: 0x8523BFC, // 13 bytes por nombre
  nacional: 0x8555F08, // u16 por especie
  aprende: 0x85C9398, // punteros a {u16 movimiento, u16 nivel}, fin 0xFFFF
  ensenables: 0x85CAB7C, // punteros a listas u16 (MT y tutores) por especie (0 = ninguna), fin 0xFFFF
  evoluciones: 0x85A8600, // 11 x {u16 método, u16 parámetro, u16 especie, u16 relleno}
  formas: 0x85CFAB0, // punteros a {u16 método, u16 especie, u16 p1, u16 p2, u16 p3, u16 relleno}
  movimientos: 0x854FB48, // 24 bytes por movimiento
  concurso: 0x920FF9C, // gContestMoves: 8 bytes por movimiento
  descMov: 0x92F0A58, // gMoveDescriptionPointers: un puntero por movimiento desde el 1 (el texto del resumen)
  movEN: 0x852D746, movES: 0x853156E, // 17 bytes por nombre
  habEN: 0x8546B1C, habES: 0x854804B, // 17 bytes por nombre
  objEN: 0x91F2E08, objES: 0x91F7390, // 20 bytes por nombre
  zES: 0x853D29F, zEN: 0x853D557, // nombres seguidos, separados por 0xFF
  maxES: 0x8535022, // 17 bytes por nombre (Maxibarrera, Maxiataque...)
  pesos: 0x91C9164, // 12 bytes por número nacional: u16 altura, u16 peso (en hectogramos)
  espaldas: 0x84F3F88, frentes: 0x850CE34, paletas: 0x84F8440, // {ptr, u16 tamaño, u16 especie}
  paletasShiny: 0x84FC8F8, // igual que paletas: los colores de cada especie cuando sale shiny
  iconos: 0x91DC870, iconoPaleta: 0x91DEACC, iconoPaletas: 0x91DF364,
  encuentros: 0x9196024,
};

export const N_ESPECIES = 1529; // 0..1528
export const N_MOVIMIENTOS = 849; // 0..848
const N_HABILIDADES = 319;
const N_OBJETOS = 890;
const N_MAX = 52; // Maxibarrera + 18 Maximovimientos + 33 Gigamax

const o = (dir) => dir - BASE;

function comprobar(cond, texto) {
  if (!cond) throw new Error(`los datos de combate no cuadran (${texto}); ¿es Quetzal Alpha 9 en español?`);
}

function cadenasSeguidas(rom, dir, n) {
  const r = [];
  let p = o(dir);
  for (let i = 0; i < n; i++) {
    r.push(leerTexto(rom, p, 40));
    while (rom.u8(p) !== 0xFF) p++;
    p++;
  }
  return r;
}

function listaU16(rom, ptr, max = 600) {
  if (!rom.esPtr(ptr)) return [];
  const r = [];
  for (let k = 0, p = o(ptr); k < max; k++, p += 2) {
    const v = rom.u16(p);
    if (v === 0xFFFF) break;
    r.push(v);
  }
  return r;
}

export function leerMovimientos(rom) {
  const lista = [];
  for (let id = 0; id < N_MOVIMIENTOS; id++) {
    const p = o(DIR.movimientos) + id * 24;
    lista.push({
      n: leerTexto(rom, o(DIR.movES) + id * 17, 17) || leerTexto(rom, o(DIR.movEN) + id * 17, 17),
      en: leerTexto(rom, o(DIR.movEN) + id * 17, 17),
      ef: rom.u16(p), // efecto (números propios de Quetzal)
      p: rom.u8(p + 2), // potencia
      t: rom.u8(p + 3), // tipo
      a: rom.u8(p + 4), // precisión (0 = nunca falla)
      pp: rom.u8(p + 5),
      s: rom.u8(p + 6), // probabilidad del efecto secundario
      o: rom.u16(p + 8), // objetivo
      pr: rom.b.readInt8(p + 10), // prioridad
      c: rom.u8(p + 11), // 0 físico, 1 especial, 2 estado
      ar: rom.u8(p + 12), // argumento (estado, % de drenaje...)
      z: rom.u8(p + 14), // efecto Z de los movimientos de estado
      f: rom.u32(p + 15), // banderas (contacto, sonido, puño, mordisco...)
      g: (rom.u8(p + 18) >> 5) & 7, // golpes (Doble Patada = 2)
      k: rom.u8(o(DIR.concurso) + id * 8 + 1) & 7, // concurso: 0 estilo, 1 belleza, 2 dulzura, 3 ingenio, 4 dureza
    });
  }
  comprobar(lista[1].en === 'Pound' && lista[1].p === 40, 'movimiento 1');
  comprobar(lista[1].k === 4 && lista[45].k === 2 && lista[57].k === 1, 'categorías de concurso'); // Destructor, Gruñido, Surf
  const descripciones = leerDescripcionesMovimientos(rom);
  if (descripciones) lista.forEach((m, id) => { if (descripciones[id]) m.d = descripciones[id]; });
  else console.warn('  movimientos: no cuadró la tabla de descripciones; van sin ellas');
  return lista;
}

// La descripción de cada movimiento (la de la pantalla de resumen), con su salto de línea: "Golpea al rival con\npatas
// delanteras o cola." null si la tabla no cuadra (todos los punteros deben llevar a un texto corto).
export function leerDescripcionesMovimientos(rom) {
  const r = [''];
  for (let id = 1; id < N_MOVIMIENTOS; id++) {
    const ptr = rom.u32(o(DIR.descMov) + (id - 1) * 4);
    if (!rom.esPtr(ptr)) return null;
    let s = '', p = o(ptr), fin = false;
    for (let i = 0; i < 120; i++, p++) {
      const c = rom.u8(p);
      if (c === 0xFF) { fin = true; break; }
      if (c === 0xFE) { s += '\n'; continue; }
      if (c === 0xFC) { p++; continue; } // código de control con un argumento
      s += TEXTO[c] ?? '';
    }
    if (!fin) return null;
    r.push(s.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n'));
  }
  return r[1].startsWith('Golpea') ? r : null; // Destructor
}

export function leerEspecies(rom) {
  const especies = [];
  for (let sp = 0; sp < N_ESPECIES; sp++) {
    const p = o(DIR.especies) + sp * 36;
    const nombre = leerTexto(rom, o(DIR.nombresEspecies) + sp * 13, 13);
    if (!sp || !nombre || nombre.startsWith('?')) { especies.push(null); continue; }
    const num = rom.u16(o(DIR.nacional) + sp * 2);
    const aprende = [];
    const pa = rom.u32(o(DIR.aprende) + sp * 4);
    if (rom.esPtr(pa)) {
      for (let k = 0, q = o(pa); k < 200; k++, q += 4) {
        const m = rom.u16(q);
        if (m === 0xFFFF || m >= N_MOVIMIENTOS) break;
        aprende.push([m, rom.u16(q + 2)]);
      }
    }
    const ensenables = sp <= 1528 ? listaU16(rom, rom.u32(o(DIR.ensenables) + sp * 4)).filter((m) => m && m < N_MOVIMIENTOS) : [];
    const evoluciones = [];
    for (let k = 0; k < 11; k++) {
      const q = o(DIR.evoluciones) + sp * 88 + k * 8;
      const metodo = rom.u16(q);
      if (!metodo || metodo === 0xFFFF) break;
      evoluciones.push([metodo, rom.u16(q + 2), rom.u16(q + 4)]);
    }
    const formas = [];
    const pf = rom.u32(o(DIR.formas) + sp * 4);
    if (rom.esPtr(pf)) {
      for (let k = 0, q = o(pf); k < 24; k++, q += 12) {
        const metodo = rom.u16(q);
        if (!metodo || metodo === 0xFFFF) break;
        formas.push([metodo, rom.u16(q + 2), rom.u16(q + 4), rom.u16(q + 6)]);
      }
    }
    let peso = 0;
    if (num > 0 && num < 1100) {
      const w = rom.u16(o(DIR.pesos) + num * 12 + 2);
      if (w > 0 && w <= 9999) peso = w;
    }
    const b = [0, 1, 2, 3, 4, 5].map((i) => rom.u8(p + i)); // PS, Ata, Def, Vel, AtE, DfE
    // EVs que da al vencerlo: u16 en 0x0C, 2 bits por característica (PS, Ata, Def, Vel, AtE, DfE)
    const r = rom.u16(p + 0x0C), y = [0, 2, 4, 6, 8, 10].map((k) => (r >> k) & 3);
    especies.push({
      n: nombre,
      num,
      t: [rom.u8(p + 6), rom.u8(p + 7)],
      b: [b[0], b[1], b[2], b[4], b[5], b[3]], // PS, Ata, Def, AtE, DfE, Vel
      h: [rom.u16(p + 0x18), rom.u16(p + 0x1A), rom.u16(p + 0x1C)],
      c: rom.u8(p + 8),
      x: rom.u16(p + 0x0A),
      g: rom.u8(p + 0x12),
      y: [y[0], y[1], y[2], y[4], y[5], y[3]], // PS, Ata, Def, AtE, DfE, Vel
      cr: rom.u8(p + 0x15), // curva de experiencia (GROWTH_*)
      hu: [rom.u8(p + 0x13), rom.u8(p + 0x16), rom.u8(p + 0x17)], // huevos: ciclos y grupos (EGG_GROUP_*)
      f: rom.u16(p + 0x20),
      co: rom.u8(p + 0x1F) & 0x7F, // color: 0 rojo, 1 azul, 2 amarillo, 3 verde, 4 negro, 5 marrón, 6 morado, 7 gris, 8 blanco, 9 rosa
      p: peso || 500,
      a: aprende,
      e: [...new Set(ensenables)],
      ev: evoluciones,
      fc: formas,
    });
  }
  const bulba = especies[1];
  comprobar(bulba?.n === 'Bulbasaur' && bulba.b[0] === 45 && bulba.t[0] === 12 && bulba.t[1] === 3, 'Bulbasaur');
  // Bulbasaur da 1 EV de Ataque Especial; Blissey, 3 de PS
  comprobar(bulba.y.join() === '0,0,0,1,0,0' && especies[242]?.y[0] === 3, 'EVs que dan');
  comprobar(bulba.hu.join() === '20,1,7' && especies[132]?.hu.join() === '20,13,13', 'grupos huevo');
  comprobar(bulba.p === 69, 'peso de Bulbasaur');
  comprobar(bulba.co === 3 && especies[25].co === 2, 'colores');
  // Ditto solo aprende Transformación; Lapras aprende muchas MT (la tabla va por especie, sin desfase)
  comprobar(especies[132]?.n === 'Ditto' && especies[132].e.length <= 1 && especies[131].e.length > 30, 'MT por especie');
  return especies;
}

// Formas que solo existen en combate (megas, primigenias, Gigamax, Ultra, formas Tera...)
const METODOS_DE_COMBATE = new Set([10, 11, 12, 13, 14, 15, 16, 17, 19, 20]);
export function marcarElegibles(especies) {
  // una forma es "solo de combate" si otra especie de número menor cambia a ella en combate
  // (las formas que vuelven a la base apuntan a un número menor y no cuentan)
  const soloCombate = new Set();
  especies.forEach((e, sp) => {
    for (const [m, destino] of e?.fc || []) if (METODOS_DE_COMBATE.has(m) && destino > sp) soloCombate.add(destino);
  });
  especies.forEach((e, sp) => {
    if (!e) return;
    const banderasCombate = e.f & (0x4 | 0x8 | 0x800 | 0x2000 | 0x8000);
    e.sel = soloCombate.has(sp) || banderasCombate ? 0 : 1;
  });
}

function leerNombres(rom, en, es, n, paso) {
  const r = [];
  for (let i = 0; i < n; i++) {
    const ingles = leerTexto(rom, o(en) + i * paso, paso);
    const espanol = leerTexto(rom, o(es) + i * paso, paso);
    r.push({ n: espanol || ingles, en: ingles });
  }
  return r;
}

export function leerTablas(rom) {
  const habilidades = leerNombres(rom, DIR.habEN, DIR.habES, N_HABILIDADES, 17);
  comprobar(habilidades[65].en === 'Overgrow' && habilidades[65].n === 'Espesura', 'habilidad 65');
  const objetos = leerNombres(rom, DIR.objEN, DIR.objES, N_OBJETOS, 20);
  comprobar(objetos[292].en === 'Venusaurite', 'objeto 292');
  const zEN = cadenasSeguidas(rom, DIR.zEN, 35), zES = cadenasSeguidas(rom, DIR.zES, 35);
  comprobar(zEN[0] === 'Breakneck Blitz' && zES[0] === 'Carrera Arrolladora', 'nombres Z');
  const maxEN = [], maxES = [];
  for (let i = 0; i < N_MAX; i++) {
    maxEN.push(leerTexto(rom, o(DIR.movEN) + (884 + i) * 17, 17).replace(/^Gmax /, 'G-Max '));
    maxES.push(leerTexto(rom, o(DIR.movES) + (884 + i) * 17, 17));
  }
  comprobar(maxEN[0] === 'Max Guard' && maxES[0] === 'Maxibarrera', 'nombres Max');
  return { habilidades, objetos, zmax: { z: { en: zEN, es: zES }, max: { en: maxEN, es: maxES } } };
}

// Tablas de encuentros en hierba: { "g.n": { tasa, ranuras: [[nivelMin, nivelMax, especie] x 12] } }
// Las cuatro de cada mapa, { "<mapa>": { tierra?, agua?, roca?, pesca? } }: caminando (12 ranuras), con SURF (5), al
// romper una roca (5) y pescando (10); cada una { tasa, ranuras: [[mín, máx, especie]...] }
const TABLAS_SALVAJES = { tierra: [4, 12], agua: [8, 5], roca: [16, 5], pesca: [20, 10] };
export function leerTablasSalvajes(rom) {
  const valido = (q) => {
    if (q < 0 || rom.u8(q) === 0xFF || rom.u8(q) > 63) return false;
    for (let k = 4; k < 28; k += 4) { const v = rom.u32(q + k); if (v !== 0 && !rom.esPtr(v)) return false; }
    return true;
  };
  let q = o(DIR.encuentros);
  comprobar(valido(q), 'tabla de encuentros');
  while (valido(q - 28)) q -= 28;
  const r = {};
  for (; valido(q); q += 28) {
    const id = `${rom.u8(q)}.${rom.u8(q + 1)}`;
    for (const [tipo, [donde, cuantas]] of Object.entries(TABLAS_SALVAJES)) {
      const p = rom.u32(q + donde);
      if (!p || r[id]?.[tipo]) continue;
      const t = o(p), lista = rom.u32(t + 4);
      if (!rom.esPtr(lista)) continue;
      const ranuras = Array.from({ length: cuantas }, (_, i) => { const s = o(lista) + i * 4; return [rom.u8(s), rom.u8(s + 1), rom.u16(s + 2)]; });
      if (ranuras.every(([a, b, sp]) => a >= 1 && b >= a && b <= 100 && sp > 0 && sp < N_ESPECIES)) (r[id] ??= {})[tipo] = { tasa: rom.u8(t), ranuras };
    }
  }
  return r;
}

export const leerEncuentros = (rom) => Object.fromEntries(Object.entries(leerTablasSalvajes(rom)).filter(([, t]) => t.tierra).map(([id, t]) => [id, t.tierra]));

export function paletaEspecie(rom, sp, shiny = false) {
  const datos = descomprimir(rom, o(rom.u32(o(shiny ? DIR.paletasShiny : DIR.paletas) + sp * 8)), 32);
  const r = [];
  for (let i = 0; i < 16; i++) r.push(color555(datos[i * 2] | (datos[i * 2 + 1] << 8)));
  return r;
}

function dibujar4bpp(img, datos, pal, x0, y0, anchoTiles, nTiles) {
  for (let tile = 0; tile < nTiles; tile++) {
    const tx = (tile % anchoTiles) * 8, ty = Math.floor(tile / anchoTiles) * 8;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const byte = datos[tile * 32 + y * 4 + (x >> 1)];
      const c = x & 1 ? byte >> 4 : byte & 15;
      if (c) img.pon(x0 + tx + x, y0 + ty + y, pal[c]);
    }
  }
}

// Sprites: datos/pokemon/<especie>.png de 128x64 (frente a la izquierda, espalda a la derecha)
// e iconos: datos/combate/iconos.png (32 por fila, 32x32 cada uno).
export function extraerSprites(rom, especies, carpeta, iconos) {
  fs.rmSync(carpeta, { recursive: true, force: true });
  fs.mkdirSync(carpeta, { recursive: true });
  let n = 0, fallos = 0;
  especies.forEach((e, sp) => {
    if (!e) return;
    try {
      const pal = paletaEspecie(rom, sp);
      const img = new Imagen(128, 64);
      dibujar4bpp(img, descomprimir(rom, o(rom.u32(o(DIR.frentes) + sp * 8)), 2048), pal, 0, 0, 8, 64);
      dibujar4bpp(img, descomprimir(rom, o(rom.u32(o(DIR.espaldas) + sp * 8)), 2048), pal, 64, 0, 8, 64);
      fs.writeFileSync(path.join(carpeta, `${sp}.png`), img.png());
      n++;
    } catch { fallos++; }
  });
  const paletas = [0, 1, 2, 3, 4, 5].map((i) => {
    const p = o(rom.u32(o(DIR.iconoPaletas) + i * 8));
    return Array.from({ length: 16 }, (_, c) => color555(rom.u16(p + c * 2)));
  });
  const atlas = new Imagen(32 * 32, Math.ceil(N_ESPECIES / 32) * 32);
  especies.forEach((e, sp) => {
    if (!e) return;
    const p = rom.u32(o(DIR.iconos) + sp * 4);
    if (!rom.esPtr(p)) return;
    const pal = paletas[rom.u8(o(DIR.iconoPaleta) + sp)] || paletas[0];
    dibujar4bpp(atlas, rom.b.subarray(o(p), o(p) + 512), pal, (sp % 32) * 32, Math.floor(sp / 32) * 32, 4, 16);
  });
  fs.writeFileSync(iconos, atlas.png());
  return { n, fallos };
}

// Los iconos shiny: la ROM no los tiene (los iconos usan 6 paletas compartidas y el juego los pinta igual aunque
// sea shiny), así que se arman con los colores de su sprite. Los iconos tienen sus propios tonos (el Gyarados del
// icono es azul violeta; el del sprite, azul cielo), así que cada color del icono se busca por TONO (y luz) en la
// paleta normal de combate de su especie, y toma el tono de ese color en la shiny, con su saturación y su luz
// movidas lo mismo. Los grises, el contorno, el blanco y lo que no se parece a nada se quedan como están.
// datos/combate/iconos-shiny.png, igual que iconos.png (32 por fila, 32x32).
const TONO_MAX = 60; // grados: más lejos que eso no es "el mismo color"
const aHsl = ([r, g, b]) => {
  const R = r / 255, G = g / 255, B = b / 255, max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, s, l];
};
const deHsl = ([h, s, l]) => {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round((v + m) * 255))));
};
const conColor = ([, s, l]) => s >= 0.15 && l > 0.1 && l < 0.93;
const entre = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
export function paletaIconoShiny(icono, normal, shiny) {
  const N = normal.map(aHsl), S = shiny.map(aHsl);
  const igual = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  return icono.map((p, i) => {
    const q = aHsl(p);
    if (!i || !conColor(q)) return p;
    let k = 0, mejor = Infinity;
    for (let n = 1; n < 16; n++) {
      if (!conColor(N[n]) || entre(q[0], N[n][0]) > TONO_MAX) continue;
      const d = entre(q[0], N[n][0]) / 60 + 1.5 * Math.abs(q[2] - N[n][2]) + 0.5 * Math.abs(q[1] - N[n][1]);
      if (d < mejor) { mejor = d; k = n; }
    }
    if (!k || igual(normal[k], shiny[k])) return p;
    const [hs, ss, ls] = S[k], [, sn, ln] = N[k];
    return deHsl([hs, Math.max(0, Math.min(1, q[1] * (ss / Math.max(sn, 0.05)))), Math.max(0, Math.min(1, q[2] + ls - ln))]);
  });
}

export function extraerIconosShiny(rom, especies, salida) {
  const paletas = [0, 1, 2, 3, 4, 5].map((i) => {
    const p = o(rom.u32(o(DIR.iconoPaletas) + i * 8));
    return Array.from({ length: 16 }, (_, c) => color555(rom.u16(p + c * 2)));
  });
  const atlas = new Imagen(32 * 32, Math.ceil(N_ESPECIES / 32) * 32);
  let n = 0;
  especies.forEach((e, sp) => {
    if (!e) return;
    const p = rom.u32(o(DIR.iconos) + sp * 4);
    if (!rom.esPtr(p)) return;
    let pal = paletas[rom.u8(o(DIR.iconoPaleta) + sp)] || paletas[0];
    try { pal = paletaIconoShiny(pal, paletaEspecie(rom, sp), paletaEspecie(rom, sp, true)); n++; } catch { /* se queda normal */ }
    dibujar4bpp(atlas, rom.b.subarray(o(p), o(p) + 512), pal, (sp % 32) * 32, Math.floor(sp / 32) * 32, 4, 16);
  });
  fs.writeFileSync(salida, atlas.png());
  return n;
}

// Los mismos sprites con la paleta shiny: datos/pokemon-shiny/<especie>.png (128x64, frente y espalda)
export function extraerSpritesShiny(rom, especies, carpeta) {
  fs.rmSync(carpeta, { recursive: true, force: true });
  fs.mkdirSync(carpeta, { recursive: true });
  let n = 0, fallos = 0;
  especies.forEach((e, sp) => {
    if (!e) return;
    try {
      const pal = paletaEspecie(rom, sp, true);
      const img = new Imagen(128, 64);
      dibujar4bpp(img, descomprimir(rom, o(rom.u32(o(DIR.frentes) + sp * 8)), 2048), pal, 0, 0, 8, 64);
      dibujar4bpp(img, descomprimir(rom, o(rom.u32(o(DIR.espaldas) + sp * 8)), 2048), pal, 64, 0, 8, 64);
      fs.writeFileSync(path.join(carpeta, `${sp}.png`), img.png());
      n++;
    } catch { fallos++; }
  });
  return { n, fallos };
}

// Busca en el tileset primario el metatile de hierba alta (comportamiento MB_TALL_GRASS = 2)
export function metatileHierba(rom, mapa) {
  for (let id = 0; id < 512; id++) {
    if ((rom.u16(mapa.prim.atributos + id * 2) & 0xFF) === 2) return id;
  }
  return -1;
}

// Iconos de los objetos (24x24): la tabla de la ROM son pares { gráfico, paleta } por objeto, con el gráfico
// comprimido de 0x120 bytes y la paleta de 0x20. Se busca por esa forma (no por su dirección) y se dibuja
// en un atlas: datos/interfaz/objetos.png, 32 por fila, en el orden de los objetos (0 = el «?»).
export const ICONO_OBJETO = 24;
export function extraerIconosObjetos(rom, salida, nObjetos = N_OBJETOS) {
  const lz = (ptr, tam) => rom.esPtr(ptr) && rom.u8(o(ptr)) === 0x10
    && (rom.u8(o(ptr) + 1) | (rom.u8(o(ptr) + 2) << 8) | (rom.u8(o(ptr) + 3) << 16)) === tam;
  const entrada = (q) => lz(rom.u32(q), 0x120) && lz(rom.u32(q + 4), 0x20);
  let tabla = -1;
  for (let q = 0; q + 8 * 300 < rom.n; q += 4) {
    if (!entrada(q)) continue;
    let n = 0;
    while (n < 300 && entrada(q + n * 8)) n++;
    if (n >= 300) { tabla = q; break; }
    q += n * 8;
  }
  if (tabla < 0) return null;
  const porFila = 32, img = new Imagen(porFila * ICONO_OBJETO, Math.ceil(nObjetos / porFila) * ICONO_OBJETO);
  let n = 0;
  for (let i = 0; i < nObjetos; i++) {
    const pic = rom.u32(tabla + i * 8), pal = rom.u32(tabla + i * 8 + 4);
    if (!rom.esPtr(pic) || !rom.esPtr(pal)) continue;
    let datos, colores;
    try { datos = descomprimir(rom, o(pic), 0x120); colores = descomprimir(rom, o(pal), 0x20); } catch { continue; }
    const paleta = [];
    for (let k = 0; k < 16; k++) paleta.push(color555(colores[k * 2] | (colores[k * 2 + 1] << 8)));
    dibujar4bpp(img, datos, paleta, (i % porFila) * ICONO_OBJETO, Math.floor(i / porFila) * ICONO_OBJETO, 3, 9);
    n++;
  }
  fs.mkdirSync(path.dirname(salida), { recursive: true });
  fs.writeFileSync(salida, img.png());
  return { tabla: tabla + BASE, n, porFila, tam: ICONO_OBJETO };
}
