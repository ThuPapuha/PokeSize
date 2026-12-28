// Arte propio de Potter (id histórico 'papu'), Des y Papuha.
// - arte/<x>-mapa.png: 18 cuadros de 16x32 para caminar y correr. Potter se monta en personajes.mjs.
// - arte/<x>-espalda.png: sus cuadros de espaldas de 64x64 en el orden del personaje base (0 prepara, 1 brazo atrás,
//   2 suelta la bola, 3 de pie); se agrega como una fila más de datos/combate/interfaz/espaldas.png y usa la
//   animación de lanzar de su personaje base.
// - arte/<x>-frente.png: su dibujo de frente de 64x64; va al final de rivales.png y rivales.json lo apunta en
//   `porPersonaje` (con el chico y la chica de la ROM), para verlo de frente cuando peleas contra él.
// - Los personajes POKéMON (Snivy, Pancham y Scyther) no traen dibujo aparte: el juego usa su hoja de seguidor
//   (datos/seguidores) y su dibujo de combate; aquí se apuntan en el índice, con su especie.
// Reglas de un dibujo (como en la GBA): fondo transparente, sin semitransparencias, a lo más 15 colores.
// El extractor lo corre después de sacar espaldas y rivales; también solo: node herramientas/arte.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { Imagen } from './rom.mjs';
import { cuadroDe, columnaDe, volteado } from '../publico/seguidores.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const CARPETA_ARTE = path.join(AQUI, '..', 'arte');
const INTERFAZ = path.join(AQUI, '..', 'datos', 'combate', 'interfaz');

// id del personaje -> sus archivos en arte/ y de quién toma la animación de lanzar
export const ARTE = [
  { id: 'papu', espalda: 'potter-espalda.png', frente: 'potter-frente.png', como: 'chico' },
  {
    id: 'des', nombre: 'Des', mapa: 'des-mapa.png', espalda: 'des-espalda.png', frente: 'des-frente.png', como: 'chica',
    // Orden de las zonas de color del selector. El primer color se reserva para transparencia.
    paleta: [
      '#000000', '#ffcea9', '#f1aa89', '#dc8872', '#8b5551', '#3e3d47', '#2e2d36', '#19181e',
      '#ed318e', '#ac135f', '#ffb4c9', '#629fd5', '#dfdfdf', '#7b7b7b', '#ffffff', '#000000',
    ],
  },
  {
    id: 'papuha', nombre: 'Papuha', mapa: 'papuha-mapa.png', espalda: 'papuha-espalda.png', frente: 'papuha-frente.png', como: 'chico',
    paleta: [
      '#000000', '#ffc6a0', '#e99b79', '#b26754', '#754041', '#606372', '#424652', '#242732',
      '#e34352', '#bc2944', '#781b37', '#99e574', '#619c52', '#305544', '#ffffff', '#000000',
    ],
  },
];
// Los personajes que son un POKéMON: su especie (la de datos/combate/especies.json)
export const POKEMON = [
  { id: 'snivy', nombre: 'Snivy', especie: 495 }, { id: 'pancham', nombre: 'Pancham', especie: 674 }, { id: 'scyther', nombre: 'Scyther', especie: 123 },
];
// el dibujo de frente de la ROM de los protagonistas en rivales.png (el chico es como Brendan, la chica como May)
export const FRENTE_ROM = { chico: 71, chica: 72 };
const CUADRO = 64;
const MAX_COLORES = 15;

// PNG de 8 bits (RGBA, RGB, gris o con paleta de 1-8 bits) -> Imagen
export function leerPng(buf) {
  if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504E47) throw new Error('no es PNG');
  let p = 8, w = 0, h = 0, prof = 0, tipo = 0, entrelazado = 0, paleta = null, trns = null;
  const datos = [];
  while (p + 8 <= buf.length) {
    const largo = buf.readUInt32BE(p), nombre = buf.toString('ascii', p + 4, p + 8), c = buf.subarray(p + 8, p + 8 + largo);
    if (nombre === 'IHDR') { w = c.readUInt32BE(0); h = c.readUInt32BE(4); prof = c[8]; tipo = c[9]; entrelazado = c[12]; }
    else if (nombre === 'PLTE') paleta = c;
    else if (nombre === 'tRNS') trns = c;
    else if (nombre === 'IDAT') datos.push(c);
    p += 12 + largo;
  }
  const canales = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[tipo];
  if (!w || !h || !canales || entrelazado || (tipo === 3 ? ![1, 2, 4, 8].includes(prof) : prof !== 8)) throw new Error(`PNG no soportado (tipo ${tipo}, ${prof} bits${entrelazado ? ', entrelazado' : ''})`);
  if (tipo === 3 && !paleta) throw new Error('PNG con paleta sin PLTE');
  const crudo = zlib.inflateSync(Buffer.concat(datos));
  const bpp = Math.max(1, (canales * prof) >> 3), fila = Math.ceil((w * canales * prof) / 8);
  const linea = Buffer.alloc(h * fila);
  for (let y = 0; y < h; y++) {
    const f = crudo[y * (fila + 1)], o = y * (fila + 1) + 1;
    for (let x = 0; x < fila; x++) {
      const a = x >= bpp ? linea[y * fila + x - bpp] : 0, b = y ? linea[(y - 1) * fila + x] : 0, c = x >= bpp && y ? linea[(y - 1) * fila + x - bpp] : 0;
      let v = crudo[o + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      linea[y * fila + x] = v & 255;
    }
  }
  const img = new Imagen(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * fila;
    if (tipo === 3) {
      const bit = x * prof, i = (linea[o + (bit >> 3)] >> (8 - prof - (bit & 7))) & ((1 << prof) - 1);
      img.pon(x, y, [paleta[i * 3], paleta[i * 3 + 1], paleta[i * 3 + 2]], trns && i < trns.length ? trns[i] : 255);
    } else {
      const q = o + x * canales, gris = tipo === 0 || tipo === 4;
      const rgb = gris ? [linea[q], linea[q], linea[q]] : [linea[q], linea[q + 1], linea[q + 2]];
      img.pon(x, y, rgb, tipo === 4 ? linea[q + 1] : tipo === 6 ? linea[q + 3] : 255);
    }
  }
  return img;
}

const hex = (px, i) => `#${[0, 1, 2].map((k) => px[i + k].toString(16).padStart(2, '0')).join('')}`;

// Los colores (#rrggbb) de un dibujo; error si no cumple las reglas de la GBA
export function revisarDibujo(img, { ancho, alto }) {
  if (img.w !== ancho || img.h !== alto) throw new Error(`mide ${img.w}x${img.h} y debe medir ${ancho}x${alto}`);
  const colores = new Set();
  for (let i = 0; i < img.px.length; i += 4) {
    const a = img.px[i + 3];
    if (a !== 0 && a !== 255) throw new Error('tiene pixeles semitransparentes (deben ser llenos o vacíos)');
    if (a) colores.add(hex(img.px, i));
  }
  if (colores.size > MAX_COLORES) throw new Error(`tiene ${colores.size} colores y el máximo es ${MAX_COLORES} (más el transparente)`);
  if (!colores.size) throw new Error('está vacío');
  return [...colores].sort();
}

const leerJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const copiar = (de, a, sx, sy, w, h, dx, dy) => {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((sy + y) * de.w + sx + x) * 4;
    a.pon(dx + x, dy + y, [de.px[i], de.px[i + 1], de.px[i + 2]], de.px[i + 3]);
  }
};

function dibujoDe(carpeta, archivo, medidas, avisos) {
  const f = path.join(carpeta, archivo);
  if (!fs.existsSync(f)) return null;
  try {
    const img = leerPng(fs.readFileSync(f));
    return { img, colores: revisarDibujo(img, typeof medidas === 'function' ? medidas(img) : medidas) };
  } catch (e) { avisos.push(`${archivo}: ${e.message}`); return null; }
}

// La hoja de mapa usa 18 poses de 16x32. Conserva las filas anteriores al actualizar un dibujo.
export function conArteMapa({ atlas, personajes }, carpeta = CARPETA_ARTE, arte = ARTE) {
  if (atlas.w !== 288 || atlas.h !== personajes.length * 32) throw new Error('Atlas de personajes incompatible con el índice');
  const lista = [...personajes];
  const hojas = [];
  for (const { id, nombre, mapa, paleta } of arte) {
    if (!mapa) continue;
    const img = leerPng(fs.readFileSync(path.join(carpeta, mapa)));
    const colores = revisarDibujo(img, { ancho: 288, alto: 32 });
    if (paleta.length !== 16 || colores.some((c) => !paleta.includes(c, 1))) throw new Error('Paleta incompatible con ' + mapa);
    const anterior = lista.findIndex((p) => p.id === id);
    const fila = anterior < 0 ? lista.length : anterior;
    lista[fila] = { id, cuadros: 18, nombre, paleta };
    hojas.push({ img, fila });
  }
  const salida = new Imagen(atlas.w, lista.length * 32);
  atlas.px.copy(salida.px);
  for (const { img, fila } of hojas) img.px.copy(salida.px, fila * 32 * salida.w * 4);
  return { atlas: salida, personajes: lista };
}

// Agrega (o rehace en su lugar) los personajes POKéMON. En su fila del atlas va lo que cabe en 16x32 de su hoja de seguidor,
// en el orden de los demás (de pie abajo, arriba y de lado, y dos pasos de cada uno): con eso se hacen los retratos chiquitos.
// carpeta: datos/seguidores; al que le falte su hoja no se agrega
export function conPokemon({ atlas, personajes }, carpeta, lista = POKEMON) {
  const f = path.join(carpeta, 'indice.json');
  if (!fs.existsSync(f)) return { atlas, personajes };
  const { especies } = leerJson(f), nuevos = [...personajes], hojas = [];
  for (const { id, nombre, especie } of lista) {
    const g = especies[especie], archivo = path.join(carpeta, `${g}.png`);
    if (!g || !fs.existsSync(archivo)) continue;
    const img = leerPng(fs.readFileSync(archivo)), lado = img.w / 6;
    const anterior = nuevos.findIndex((p) => p.id === id), fila = anterior < 0 ? nuevos.length : anterior;
    nuevos[fila] = { id, cuadros: 9, nombre, especie };
    hojas.push({ img, lado, fila, volteada: volteado(g) });
  }
  const salida = new Imagen(atlas.w, nuevos.length * 32);
  atlas.px.copy(salida.px);
  for (const { img, lado, fila, volteada } of hojas) {
    [[1, 0], [2, 0], [3, 0], [1, 0], [1, 1], [2, 0], [2, 1], [3, 0], [3, 1]].forEach(([dir, pie], k) => {
      copiar(img, salida, columnaDe(cuadroDe(dir, pie).f, volteada) * lado + lado / 2 - 8, img.h - 32, 16, 32, k * 16, fila * 32);
    });
  }
  return { atlas: salida, personajes: nuevos };
}

// Pone el arte de mapa y los personajes POKéMON en datos/personajes.png y datos/indice.json
export function agregarPersonajes(datos) {
  const rutaIndice = path.join(datos, 'indice.json'), rutaAtlas = path.join(datos, 'personajes.png');
  if (!fs.existsSync(rutaIndice) || !fs.existsSync(rutaAtlas)) return;
  const indice = leerJson(rutaIndice);
  const { atlas, personajes } = conPokemon(conArteMapa({ atlas: leerPng(fs.readFileSync(rutaAtlas)), personajes: indice.personajes }), path.join(datos, 'seguidores'));
  fs.writeFileSync(rutaAtlas, atlas.png());
  fs.writeFileSync(rutaIndice, JSON.stringify({ ...indice, personajes }, null, 1));
}

// Agrega las espaldas del arte propio a espaldas.png/json (rehace sus filas si ya estaban)
function agregarEspaldas(interfaz, carpeta, arte, avisos) {
  const fj = path.join(interfaz, 'espaldas.json'), fp = path.join(interfaz, 'espaldas.png');
  if (!fs.existsSync(fj) || !fs.existsSync(fp)) return [];
  const info = leerJson(fj), hoja = leerPng(fs.readFileSync(fp));
  const propios = new Set(arte.map((a) => a.id));
  const filas = info.ids.map((id, i) => ({ id, i, cuadros: info.cuadros[i], paleta: info.paletas?.[i] ?? [], anim: info.anims[i] }))
    .filter((f) => !propios.has(f.id));
  const nuevas = [];
  for (const a of arte) {
    if (!a.espalda) continue;
    const base = filas.find((f) => f.id === a.como);
    if (!base) { avisos.push(`${a.espalda}: no hay espalda de '${a.como}' para copiar su animación`); continue; }
    const d = dibujoDe(carpeta, a.espalda, { ancho: base.cuadros * CUADRO, alto: CUADRO }, avisos);
    if (d) nuevas.push({ id: a.id, cuadros: base.cuadros, paleta: d.colores, anim: base.anim, img: d.img });
  }
  const todas = [...filas, ...nuevas];
  const salida = new Imagen(Math.max(...todas.map((f) => f.cuadros)) * CUADRO, todas.length * CUADRO);
  todas.forEach((f, k) => {
    if (f.img) copiar(f.img, salida, 0, 0, f.cuadros * CUADRO, CUADRO, 0, k * CUADRO);
    else copiar(hoja, salida, 0, f.i * CUADRO, f.cuadros * CUADRO, CUADRO, 0, k * CUADRO);
  });
  fs.writeFileSync(fp, salida.png());
  fs.writeFileSync(fj, JSON.stringify({ ids: todas.map((f) => f.id), cuadros: todas.map((f) => f.cuadros), paletas: todas.map((f) => f.paleta), anims: todas.map((f) => f.anim) }));
  return nuevas.map((f) => f.id);
}

// Agrega los dibujos de frente del arte propio al final de rivales.png y los apunta en rivales.json `porPersonaje`
function agregarFrentes(interfaz, carpeta, arte, avisos) {
  const fj = path.join(interfaz, 'rivales.json'), fp = path.join(interfaz, 'rivales.png');
  if (!fs.existsSync(fj) || !fs.existsSync(fp)) return [];
  const info = leerJson(fj), hoja = leerPng(fs.readFileSync(fp));
  const propios = { ...(info.propios ?? {}) }; // de una vuelta anterior: se reusa su lugar
  const rom = Math.min(info.cuantos, ...Object.values(propios)); // los primeros son de la ROM
  let cuantos = info.cuantos;
  const hechos = [];
  for (const a of arte) {
    if (!a.frente) continue;
    const d = dibujoDe(carpeta, a.frente, { ancho: CUADRO, alto: CUADRO }, avisos);
    if (!d) continue;
    if (!Number.isInteger(propios[a.id])) propios[a.id] = cuantos++;
    hechos.push({ n: propios[a.id], img: d.img, id: a.id });
  }
  const por = info.porFila, filas = Math.ceil(cuantos / por);
  const salida = new Imagen(Math.max(hoja.w, por * CUADRO), Math.max(hoja.h, filas * CUADRO));
  copiar(hoja, salida, 0, 0, hoja.w, hoja.h, 0, 0);
  for (const { n, img } of hechos) {
    const x = (n % por) * CUADRO, y = Math.floor(n / por) * CUADRO;
    for (let i = 0; i < CUADRO * CUADRO; i++) salida.pon(x + (i % CUADRO), y + Math.floor(i / CUADRO), [0, 0, 0], 0); // borra el anterior
    copiar(img, salida, 0, 0, CUADRO, CUADRO, x, y);
  }
  const porPersonaje = {};
  for (const [id, n] of Object.entries(FRENTE_ROM)) if (n < rom) porPersonaje[id] = n;
  Object.assign(porPersonaje, propios);
  fs.writeFileSync(fp, salida.png());
  fs.writeFileSync(fj, JSON.stringify({ ...info, cuantos, propios, porPersonaje }));
  return hechos.map((h) => h.id);
}

// { espaldas: [ids], frentes: [ids], avisos: [textos] }
export function agregarArte(interfaz = INTERFAZ, carpeta = CARPETA_ARTE, arte = ARTE) {
  const avisos = [];
  const espaldas = agregarEspaldas(interfaz, carpeta, arte, avisos);
  const frentes = agregarFrentes(interfaz, carpeta, arte, avisos);
  for (const a of avisos) console.warn(`  arte: ${a}`);
  return { espaldas, frentes, avisos };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  agregarPersonajes(path.join(AQUI, '..', 'datos'));
  const r = agregarArte();
  console.log(`arte propio: espaldas [${r.espaldas.join(', ')}], frentes [${r.frentes.join(', ')}]${r.avisos.length ? ` (${r.avisos.length} avisos)` : ''}`);
  if (r.avisos.length) process.exitCode = 1;
}
