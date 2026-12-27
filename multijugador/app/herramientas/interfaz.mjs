// Interfaz de combate de la ROM de Pokémon Quetzal (Alpha 9 en español): fondos de combate,
// caja de texto con sus menús, cajas de PS, barra de PS, iconos de estado, botones de Mega/Z/
// Dinamax/Tera y las tres fuentes de letras del juego. Todo se dibuja tal cual está en la ROM.
// Las direcciones se comprueban antes de usarlas; si no cuadran se avisa y no se saca nada.
import fs from 'node:fs';
import path from 'node:path';
import { BASE, Imagen, lz77, color555, dibujarTile } from './rom.mjs';
import { hacerTtf } from './fuenteWeb.mjs';

const DIR = {
  terrenos: 0x853E668, // 10 x { tiles*, mapa*, tilesEntrada*, mapaEntrada*, paleta* } (todo LZ77)
  cajaTiles: 0x9A9A7BC, cajaMapa: 0x9A9ACE0, cajaPaleta: 0x9A9AC9C, // caja de texto (LZ77)
  hojasPs: 0x85D8D94, // { ptr, u16 tamaño, u16 tag } de las cajas de PS
  paletaPs: 0x9ABCD64, paletaBarra: 0x9ABCD84, elementos: 0x9ABCDA4, // sin comprimir
  fuenteNormal: 0x931A58C, anchosNormal: 0x932258C, // 512 glifos de 64 bytes (2 bits por píxel)
  fuentePequena: 0x9301F8C, anchosPequena: 0x9309F8C,
  fuenteEstrecha: 0x9332B8C, anchosEstrecha: 0x933AB8C, // la de los nombres que no caben en la caja de PS
  // botones (32x32, apagado arriba y encendido abajo) y sus paletas, sin comprimir
  botones: { mega: [0x85D9004, 0x85D9404], z: [0x85D946C, 0x85D986C], dinamax: [0x99875EC, 0x99879EC], tera: [0x9987A7C, 0x9987E7C] },
  iconoMega: [0x85D9AB4, 0x85D9B34], iconoDinamax: [0x85D9C74, 0x85D9CF4],
  iconosTera: 0x9987F9C, paletaIconosTera: 0x9987F7C, // 16x16 por tipo (sin el tipo ???)
};
export const TERRENOS = ['hierba_alta', 'hierba_larga', 'arena', 'bajo_agua', 'agua', 'estanque', 'roca', 'cueva', 'edificio', 'llano'];
// Colores de los iconos de estado (el juego los pone en tiempo de ejecución)
const COLOR_ESTADO = { ven: [[198, 99, 214], [148, 66, 165]], par: [[222, 189, 41], [173, 140, 16]], dor: [[156, 156, 156], [107, 107, 107]],
  con: [[99, 189, 255], [57, 140, 214]], que: [[247, 115, 57], [198, 74, 33]], hel: [[148, 222, 239], [99, 173, 206]] };

const o = (d) => d - BASE;

function paleta(rom, dir, n = 16) {
  const p = [];
  for (let i = 0; i < n; i++) p.push(color555(rom.u16(o(dir) + i * 2)));
  return p;
}
function paletaLZ(rom, dir) {
  const d = lz77(rom, o(dir));
  return Array.from({ length: d.length >> 1 }, (_, i) => color555(d[i * 2] | (d[i * 2 + 1] << 8)));
}

// Dibuja un mapa de tiles de fondo (u16: tile 0-9, volteos 10-11, paleta 12-15)
function dibujarMapaBg(tiles, mapa, pal, anchoT, altoT, { base = 0, opaco = true } = {}) {
  const img = new Imagen(anchoT * 8, altoT * 8);
  for (let i = 0; i < anchoT * altoT && i * 2 + 1 < mapa.length; i++) {
    const v = mapa[i * 2] | (mapa[i * 2 + 1] << 8);
    const np = Math.max(0, (v >> 12) - base);
    const pp = pal.slice(np * 16, np * 16 + 16);
    if (pp.length < 16) continue;
    const x = (i % anchoT) * 8, y = Math.floor(i / anchoT) * 8;
    if (opaco) for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 8; xx++) img.pon(x + xx, y + yy, pal[0]);
    dibujarTile(img, tiles, (v & 0x3FF) * 32, pp, x, y, v & 0x400, v & 0x800);
  }
  return img;
}

// Tiles de un sprite en orden 1D (anchoT x altoT tiles desde el tile t0)
function dibujarSprite(img, datos, t0, anchoT, altoT, pal, x0, y0) {
  for (let t = 0; t < anchoT * altoT; t++) dibujarTile(img, datos, (t0 + t) * 32, pal, x0 + (t % anchoT) * 8, y0 + Math.floor(t / anchoT) * 8, false, false);
}

function comprobar(rom) {
  const e = o(DIR.hojasPs);
  const ok = rom.u16(e + 6) === 0xD6FF && rom.u16(e + 4) === 0x1000 && rom.u32(e) === 0x9ACA8E0
    && rom.u8(o(DIR.cajaTiles)) === 0x10 && rom.u8(o(DIR.cajaMapa)) === 0x10 && rom.u8(o(DIR.cajaPaleta)) === 0x10
    && rom.u8(o(rom.u32(o(DIR.terrenos)))) === 0x10;
  const anchos = rom.b.subarray(o(DIR.anchosNormal) + 0xA1, o(DIR.anchosNormal) + 0xAB);
  return ok && anchos.every((w) => w === 6);
}

// Fuente: 512 glifos de 16x16 en 4 tiles de 2 bits (orden: arriba-izq, arriba-der, abajo-izq, abajo-der).
// En el PNG: rojo = letra, verde = sombra, transparente = fondo. 32 glifos por fila.
function dibujarFuente(rom, dir, img, y0) {
  for (let g = 0; g < 512; g++) {
    const gx = (g % 32) * 16, gy = y0 + Math.floor(g / 32) * 16;
    for (let t = 0; t < 4; t++) for (let y = 0; y < 8; y++) {
      const p = o(dir) + g * 64 + t * 16 + y * 2;
      const v = rom.b[p] | (rom.b[p + 1] << 8);
      for (let x = 0; x < 8; x++) {
        const c = (v >> (14 - 2 * x)) & 3;
        if (c === 1) img.pon(gx + (t & 1) * 8 + x, gy + (t >> 1) * 8 + y, [255, 0, 0]);
        else if (c === 2) img.pon(gx + (t & 1) * 8 + x, gy + (t >> 1) * 8 + y, [0, 255, 0]);
      }
    }
  }
}

// Unicode -> código del juego (para escribir los textos con la fuente de la ROM)
function mapaDeLetras() {
  const m = {};
  ' ÀÁÂÇÈÉÊËÌ ÎÏÒÓÔŒÙÚÛÑßàá çèéêëì îïòóôœùúûñºª'.split('').forEach((c, i) => { if (c !== ' ' || i === 0) m[c] = i; });
  '0123456789!?.-·…“”‘’♂♀$,×/ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz▶:ÄÖÜäöü'.split('')
    .forEach((c, i) => { m[c] = 0xA1 + i; });
  Object.assign(m, { '&': 0x2D, '+': 0x2E, '=': 0x35, ';': 0x36, '¿': 0x51, '¡': 0x52, 'Í': 0x5A, '%': 0x5B, '(': 0x5C, ')': 0x5D,
    'â': 0x68, 'í': 0x6F, '<': 0x85, '>': 0x86, "'": 0xB4, '"': 0xB2, '«': 0xB1, '»': 0xB2, '–': 0xAE, '—': 0xAE, '•': 0xAF });
  return m;
}

// Las dos fuentes del juego como letras web (letras.ttf y letras-chicas.ttf en `carpeta`), para los menús de la
// página. Solo los puntos de la letra (la sombra la pone el estilo de la página). Además de las letras normales,
// cada glifo del juego queda en U+E000 + su código (flechas y símbolos). Devuelve cuántas letras, o 0.
export function escribirFuentesWeb(rom, carpeta) {
  if (!comprobar(rom)) return 0;
  const letras = { ...mapaDeLetras(), ' ': 0, ' ': 0 };
  for (const [c, igual] of [['[', '('], [']', ')'], ['−', '-'], ['*', '×']]) if (letras[igual] !== undefined) letras[c] = letras[igual];
  const filasDe = (dir, g) => {
    const filas = Array.from({ length: 16 }, () => new Uint8Array(16));
    for (let t = 0; t < 4; t++) for (let y = 0; y < 8; y++) {
      const p = o(dir) + g * 64 + t * 16 + y * 2;
      const v = rom.b[p] | (rom.b[p + 1] << 8);
      for (let x = 0; x < 8; x++) if (((v >> (14 - 2 * x)) & 3) === 1) filas[(t >> 1) * 8 + y][(t & 1) * 8 + x] = 1;
    }
    return filas;
  };
  fs.mkdirSync(carpeta, { recursive: true });
  let total = 0;
  for (const [archivo, nombre, dir, dirAnchos] of [['letras.ttf', 'Quetzal', DIR.fuenteNormal, DIR.anchosNormal], ['letras-chicas.ttf', 'Quetzal Chica', DIR.fuentePequena, DIR.anchosPequena]]) {
    // el espacio del juego mide 3: en renglones largos (el chat, las notas) se lee mejor con 4
    const ancho = (g) => { const w = rom.b[o(dirAnchos) + g]; return g === 0 ? 4 : w > 0 && w <= 16 ? w : 6; };
    // la línea de base: la última fila con puntos de la A
    const a = filasDe(dir, letras.A);
    let base = 15;
    while (base > 0 && !a[base].some(Boolean)) base--;
    // Algunas letras (los dos puntos de la fuente pequeña) están dibujadas más a la derecha de lo que dice su
    // ancho y quedarían pegadas a la letra siguiente: esas se centran en su ancho.
    const centrada = (g) => {
      const filas = filasDe(dir, g), w = ancho(g);
      let x0 = 16, x1 = -1;
      for (const f of filas) f.forEach((v, x) => { if (v) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); } });
      const corre = x1 >= w ? x0 - Math.max(0, Math.floor((w - (x1 - x0 + 1)) / 2)) : 0;
      return corre > 0 ? filas.map((f) => Uint8Array.from({ length: 16 }, (_, x) => f[x + corre] ?? 0)) : filas;
    };
    const lista = [];
    for (const [c, g] of Object.entries(letras)) lista.push({ cp: c.codePointAt(0), ancho: ancho(g), filas: centrada(g) });
    for (let g = 0; g < 512; g++) lista.push({ cp: 0xE000 + g, ancho: ancho(g), filas: filasDe(dir, g) });
    fs.writeFileSync(path.join(carpeta, archivo), hacerTtf({ nombre, letras: lista, celda: 16, base }));
    total += lista.length;
  }
  return total;
}

export function extraerInterfaz(rom, carpeta) {
  if (!comprobar(rom)) {
    console.warn('  Aviso: la interfaz de combate no está donde se esperaba; se usará la de respaldo.');
    return null;
  }
  fs.rmSync(carpeta, { recursive: true, force: true });
  fs.mkdirSync(carpeta, { recursive: true });

  // Fondos de combate: 240x160 cada uno, uno debajo de otro
  const fondos = new Imagen(240, 160 * TERRENOS.length);
  TERRENOS.forEach((_, i) => {
    const e = o(DIR.terrenos) + i * 20;
    const tiles = lz77(rom, o(rom.u32(e))), mapa = lz77(rom, o(rom.u32(e + 4))), pal = paletaLZ(rom, rom.u32(e + 16));
    const img = dibujarMapaBg(tiles, mapa, pal, 32, 20, { base: 2 });
    for (let y = 0; y < 160; y++) img.px.copy(fondos.px, (i * 160 + y) * 240 * 4, y * 256 * 4, y * 256 * 4 + 240 * 4);
  });
  fs.writeFileSync(path.join(carpeta, 'fondos.png'), fondos.png());

  // Caja de texto: mapa de 32x64 tiles (mensajes en y=0, "¿Qué hará?" en y=160, movimientos en y=320)
  const cajaPal = paletaLZ(rom, DIR.cajaPaleta);
  const caja = dibujarMapaBg(lz77(rom, o(DIR.cajaTiles)), lz77(rom, o(DIR.cajaMapa)), cajaPal, 32, 64);
  fs.writeFileSync(path.join(carpeta, 'caja.png'), caja.png());

  // Cajas de PS (jugador 128x64 arriba, rival 128x32 debajo) y piezas de la barra
  const palPs = paleta(rom, DIR.paletaPs), palBarra = paleta(rom, DIR.paletaBarra);
  const hojaJugador = lz77(rom, o(rom.u32(o(DIR.hojasPs)))), hojaRival = lz77(rom, o(rom.u32(o(DIR.hojasPs) + 8)));
  const elem = rom.b.subarray(o(DIR.elementos), o(DIR.elementos) + 96 * 32);
  const ps = new Imagen(128, 160);
  dibujarSprite(ps, hojaJugador, 0, 8, 8, palPs, 0, 0);
  dibujarSprite(ps, hojaJugador, 64, 8, 8, palPs, 64, 0);
  dibujarSprite(ps, hojaRival, 0, 8, 4, palPs, 0, 64);
  dibujarSprite(ps, hojaRival, 32, 8, 4, palPs, 64, 64);
  // fila y=96: etiqueta PS (2 tiles), barra vacía y llena en verde, amarillo y rojo
  dibujarSprite(ps, elem, 1, 2, 1, palBarra, 0, 96);
  [[3, 11], [50, 58], [59, 67]].forEach(([vacia, llena], k) => {
    dibujarSprite(ps, elem, vacia, 1, 1, palBarra, 16 + k * 16, 96);
    dibujarSprite(ps, elem, llena, 1, 1, palBarra, 24 + k * 16, 96);
  });
  // fila y=104: iconos de estado (24x8): ven, par, dor, con, que, hel
  Object.values(COLOR_ESTADO).forEach(([c1, c2], k) => {
    const pal = palBarra.slice();
    pal[12] = c1; pal[3] = c2;
    dibujarSprite(ps, elem, 21 + k * 3, 3, 1, pal, (k % 5) * 24, 104 + Math.floor(k / 5) * 8);
  });
  // y=120: icono Mega (16x16), Dinamax (16x16)
  const raw = (dir, n) => rom.b.subarray(o(dir), o(dir) + n);
  dibujarSprite(ps, raw(DIR.iconoMega[0], 128), 0, 2, 2, paleta(rom, DIR.iconoMega[1]), 0, 120);
  dibujarSprite(ps, raw(DIR.iconoDinamax[0], 128), 0, 2, 2, paleta(rom, DIR.iconoDinamax[1]), 16, 120);
  fs.writeFileSync(path.join(carpeta, 'ps.png'), ps.png());

  // Botones: 4 columnas de 32x64 (apagado arriba, encendido abajo); debajo, iconos de teratipo 16x16
  const botones = new Imagen(128, 64 + 48);
  Object.values(DIR.botones).forEach(([g, p], k) => dibujarSprite(botones, raw(g, 0x400), 0, 4, 8, paleta(rom, p), k * 32, 0));
  const palTera = paleta(rom, DIR.paletaIconosTera);
  for (let t = 0, k = 0; t < 19; t++) {
    if (t === 9) continue; // tipo ???
    dibujarSprite(botones, raw(DIR.iconosTera + k * 0x80, 0x80), 0, 2, 2, palTera, (t % 8) * 16, 64 + Math.floor(t / 8) * 16);
    k++;
  }
  fs.writeFileSync(path.join(carpeta, 'botones.png'), botones.png());

  // Fuentes: normal (y 0-255), pequeña (y 256-511) y estrecha (y 512-767)
  const fuentes = new Imagen(512, 768), anchosDe = (d) => [...rom.b.subarray(o(d), o(d) + 512)];
  dibujarFuente(rom, DIR.fuenteNormal, fuentes, 0);
  dibujarFuente(rom, DIR.fuentePequena, fuentes, 256);
  dibujarFuente(rom, DIR.fuenteEstrecha, fuentes, 512);
  fs.writeFileSync(path.join(carpeta, 'fuentes.png'), fuentes.png());

  const info = {
    terrenos: TERRENOS,
    anchos: { normal: anchosDe(DIR.anchosNormal), pequena: anchosDe(DIR.anchosPequena), estrecha: anchosDe(DIR.anchosEstrecha) },
    letras: mapaDeLetras(),
    // colores de la caja de texto (índices de su paleta): mensajes y menús
    colores: { mensaje: [cajaPal[1], cajaPal[6]], menu: [cajaPal[20], cajaPal[25]], fondoMenu: cajaPal[21] },
    estados: Object.keys(COLOR_ESTADO),
  };
  fs.writeFileSync(path.join(carpeta, 'interfaz.json'), JSON.stringify(info));
  return info;
}
