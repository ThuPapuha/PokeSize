// Los POKéMON que te siguen al caminar: Quetzal trae uno chiquito para cada especie (como los de HeartGold), con
// 6 cuadros: 0/1 abajo, 2/3 de lado (mirando a la izquierda; a la derecha es el mismo en espejo), 4/5 arriba.
// Salen a datos/seguidores/<gráfico>.png (los 6 cuadros en fila, de 32x32 o 64x64), su versión shiny a <gráfico>s.png
// y datos/seguidores/indice.json ({ especies: [gráfico de cada especie, 0 = ninguno], shiny: [gráficos con shiny] }).
// La ROM solo se lee.
//
// Dónde están (Pokémon Quetzal, la ROM en español):
// - gObjectEventGraphicsInfoPointers (TABLA): un puntero por gráfico. Los seguidores van del 257 en adelante:
//   256 + número nacional hasta el 914 (Quaquaval); de ahí sigue el orden de las especies de la ROM, con las formas de
//   Hisui y de Paldea en medio (1171-1337), Alcremie (1338-1399), las Gigamax (1400-1433), formas sueltas (1434-1452, 1462) y los iniciales de Quetzal
//   (1453-1461). Las demás formas van aparte (3000-3175, 3500-3537 Alola y Galar, 4000-4097 megas). +5000 es su versión
//   shiny (con su propia paleta): sale a <gráfico>s.png.
//   De cada ObjectEventGraphicsInfo se usa: +2 la etiqueta de su paleta, +8/+10 ancho y alto, +0x1C sus imágenes.
// - Sus paletas (PALETAS): { puntero a 16 colores, u16 etiqueta, u16 0 } hasta que se acaban.
// - Las imágenes vienen en un formato propio de Quetzal, "FFP2": cabecera { "FFP2", 0xCDAFB9B9, u32 tamaño,
//   u16 bytes por cuadro, u8 2, u8 cuadros } y un u32 por cuadro: con el bit 31 apagado es el desplazamiento del
//   cuadro tal cual; prendido, el de un "parche" al cuadro anterior: { u16 n, u16 ?, n x (u8 tile, u8 cuántos) } y,
//   desde (2n + 7) & ~3, los tiles nuevos seguidos (el juego lo hace en 0x8007f18 y 0x8007f48).
// - Qué gráfico usa cada especie no está en una tabla (lo arma el código); se sacó mirando los sprites uno por uno y
//   con los legendarios, que en los mapas llevan el suyo: ver graficoDe.
import fs from 'node:fs';
import path from 'node:path';
import { Imagen, dibujarTile, color555, BASE } from './rom.mjs';

export const TABLA = 0x90f7a40;
export const PALETAS = 0x910b3fc;
const FFP2 = 0x32504646, FIRMA = 0xCDAFB9B9;
export const CUADROS = 6;
export const MAS_SHINY = 5000; // el gráfico shiny de cada seguidor está 5000 más adelante

// La forma normal de cada número nacional: [del, al, cuánto se le suma]
const NORMALES = [[1, 914, 256], [915, 1010, 277], [1011, 1017, 291], [1018, 1025, 310]];
// Las especies que son otra forma y traen su propio gráfico, igual. Las que no están (megas, Castform…) usan la normal
const FORMAS = [
  [949, 983, 2551], [984, 985, 2552], // Alola y Galar (en medio va Darmanitan de Galar en modo daruma)
  [986, 1000, 327], // Pikachu con traje o con gorra y Pichu Picoreja
  [1001, 1027, 1999], // las letras de Unown
  [1031, 1037, 1996], [1039, 1065, 1995], [1068, 1084, 1993], [1086, 1105, 1992], [1106, 1129, 1993], // Deoxys … Aegislash
  [1137, 1138, 1986], [1140, 1144, 1985], [1146, 1165, 1984], [1172, 1183, 1978], [1186, 1186, 1976], // Zygarde … Toxtricity
  [1028, 1030, 416], [1038, 1038, 409], [1066, 1066, 382], [1136, 1136, 299], [1184, 1185, 265], [1202, 1202, 232], [1204, 1204, 258], // Castform, Cherrim, Darmanitan, Xerneas, Cramorant, Eternatus y Zarude, al final de la tabla
  [1189, 1196, 149], [1381, 1434, -35], // Alcremie
  [1197, 1201, 1966], [1203, 1203, 1965], [1205, 1206, 1964], // Eiscue … Calyrex
  [1223, 1243, -52], [1340, 1353, -52], [1361, 1361, -52], // Hisui, Paldea y las formas de la novena generación
  [1364, 1366, -54], [1367, 1370, 69], [1379, 1380, -43], // las máscaras de Ogerpon y Terapagos
  [1435, 1468, -35], [1469, 1470, -18], // Gigamax, y Pikachu y Eevee con gorra
  [1520, 1528, -67], // Browt, Pombon y Gecqua con sus evoluciones
];

// El gráfico de seguidor de la especie sp (con su número nacional), o 0
export function graficoDe(sp, num) {
  const de = (l, n) => { const r = l.find(([a, b]) => n >= a && n <= b); return r ? n + r[2] : 0; };
  return de(FORMAS, sp) || (Number.isInteger(num) ? de(NORMALES, num) : 0);
}

// Al revés: qué especie es cada gráfico (la primera que lo usa). especies: la lista de datos/combate/especies.json
export function especiesPorGrafico(especies) {
  const r = new Map();
  especies.forEach((e, sp) => { const g = e && sp ? graficoDe(sp, e.num) : 0; if (g && !r.has(g)) r.set(g, sp); });
  return r;
}

// Los cuadros de una imagen FFP2 (Uint8Array de 4 bits por pixel, en tiles de 8x8 por filas), o null
export function cuadrosFFP2(b, h) {
  if (h < 0 || h + 16 > b.length || b.readUInt32LE(h) !== FFP2 || b.readUInt32LE(h + 4) !== FIRMA) return null;
  const tam = b.readUInt16LE(h + 12), n = b[h + 15];
  if (!tam || tam > 0x800 || !n || n > 16) return null;
  const cuadros = [];
  for (let f = 0; f < n; f++) {
    const off = b.readUInt32LE(h + 16 + f * 4), rec = h + (off & 0x7FFFFFFF);
    if (rec + 4 > b.length) return null;
    if (!(off & 0x80000000)) {
      if (rec + tam > b.length) return null;
      cuadros.push(Uint8Array.from(b.subarray(rec, rec + tam)));
      continue;
    }
    if (!f) return null; // un parche necesita el cuadro de antes
    const c = Uint8Array.from(cuadros[f - 1]);
    const k = b.readUInt16LE(rec);
    let fuente = 0;
    const datos = rec + ((k * 2 + 7) & ~3);
    for (let j = 0; j < k; j++) {
      const destino = b[rec + 4 + j * 2], cuantos = b[rec + 5 + j * 2];
      if ((destino + cuantos) * 32 > tam || datos + (fuente + cuantos) * 32 > b.length) return null;
      c.set(b.subarray(datos + fuente * 32, datos + (fuente + cuantos) * 32), destino * 32);
      fuente += cuantos;
    }
    cuadros.push(c);
  }
  return { tam, cuadros };
}

// Las paletas de los objetos del mapa por etiqueta
function leerPaletas(b) {
  const paletas = new Map();
  for (let k = 0; k < 8000; k++) {
    const q = PALETAS - BASE + k * 8;
    if (q + 8 > b.length) break;
    const p = b.readUInt32LE(q);
    if (p < BASE || p + 32 > BASE + b.length) break;
    paletas.set(b.readUInt16LE(q + 4), Array.from({ length: 16 }, (_, c) => color555(b.readUInt16LE(p - BASE + c * 2))));
  }
  return paletas;
}

// Un gráfico de seguidor: Imagen con sus 6 cuadros en fila, o null
export function leerSeguidor(b, g, paletas) {
  const q = TABLA - BASE + g * 4;
  if (q + 4 > b.length) return null;
  const ptr = b.readUInt32LE(q);
  if (ptr < BASE || ptr + 0x20 > BASE + b.length) return null;
  const info = ptr - BASE;
  const w = b.readInt16LE(info + 8), h = b.readInt16LE(info + 10), pal = paletas.get(b.readUInt16LE(info + 2));
  if (!pal || ![32, 64].includes(w) || ![32, 64].includes(h)) return null;
  const imgs = b.readUInt32LE(info + 0x1C);
  if (imgs < BASE || imgs + 4 > BASE + b.length) return null;
  const datos = b.readUInt32LE(imgs - BASE);
  if (datos < BASE) return null;
  const d = cuadrosFFP2(b, datos - BASE);
  if (!d || d.cuadros.length < CUADROS || d.tam !== (w * h) / 2) return null;
  const img = new Imagen(w * CUADROS, h);
  const tw = w / 8;
  for (let f = 0; f < CUADROS; f++) {
    for (let t = 0; t < tw * (h / 8); t++) dibujarTile(img, d.cuadros[f], t * 32, pal, f * w + (t % tw) * 8, Math.floor(t / tw) * 8, false, false);
  }
  return img;
}

// Saca los seguidores de las especies (la lista de datos/combate/especies.json: { num } o null por especie).
// Devuelve { hechos, especies, fallos } o null si la tabla no está donde se espera.
export function extraerSeguidores(rom, especies, carpeta) {
  const b = rom.b;
  const paletas = leerPaletas(b);
  // revisión: Bulbasaur (257) tiene que salir bien; si no, esta no es la ROM que se conoce
  if (paletas.size < 100 || !leerSeguidor(b, 257, paletas)) return null;
  fs.rmSync(carpeta, { recursive: true, force: true });
  fs.mkdirSync(carpeta, { recursive: true });
  const hechos = new Map(); // gráfico -> true si salió
  const shiny = [];
  const indice = especies.map((e, sp) => {
    if (!e || !sp) return 0;
    for (const g of new Set([graficoDe(sp, e.num), graficoDe(0, e.num)])) {
      if (!g) continue;
      if (!hechos.has(g)) {
        const img = leerSeguidor(b, g, paletas);
        if (img) fs.writeFileSync(path.join(carpeta, `${g}.png`), img.png());
        hechos.set(g, Boolean(img));
        const brilla = img && leerSeguidor(b, g + MAS_SHINY, paletas);
        if (brilla && brilla.w === img.w && brilla.h === img.h) {
          fs.writeFileSync(path.join(carpeta, `${g}s.png`), brilla.png());
          shiny.push(g);
        }
      }
      if (hechos.get(g)) return g;
    }
    return 0;
  });
  fs.writeFileSync(path.join(carpeta, 'indice.json'), JSON.stringify({ cuadros: CUADROS, especies: indice, shiny: shiny.sort((x, y) => x - y) }));
  const fallos = [...hechos].filter(([, ok]) => !ok).map(([g]) => g);
  return { hechos: hechos.size - fallos.length, especies: indice.filter(Boolean).length, fallos, shiny: shiny.length };
}
