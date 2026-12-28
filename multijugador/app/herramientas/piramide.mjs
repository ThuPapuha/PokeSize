// Los pisos que se arman al momento: la PIRÁMIDE BATALLA (dieciséis cuadros de 8x8 revueltos en cada piso) y la COLINA
// DESAFÍO (cuatro desafíos de cuatro pisos, con sus entrenadores), leídos de la ROM (que solo se lee). Los llama frente.mjs:
//   leerPiramide -> datos/frente.json `piramide`:
//     plantillas  [[objetos, entrenadores, dónde los objetos, dónde los entrenadores, [cuadros posibles]]...]
//     pisos       por piso: [[% acumulado, plantilla]...]; cuadros: { sale: [x, y], gente: [[x, y, [hacia dónde mira...], vista]...], cosas: [[x, y]...] }
//     salvajes    por desafío: [[especie, nivel, [movimientos]]...]; objetos: { 50, libre }: por desafío, los diez que salen; suerte: por piso, [[% acumulado, cuál]...]
//   leerColina -> `colina`: [{ premio, pisos: [[{ nombre, clase, s, foto, x, y, dir, vista, sets }...]...] }...]; premios: los del tiempo
// ponerPisos deja en los mapas `acertijo.cuadros` { ancho, lista: [[pieza, celda, pieza, celda...]...], empujes: { pieza: hacia dónde te lleva }, saltos: { pieza: hacia dónde se salta } } y sus dibujos
// (<id>-acertijo.png); los arma deCuadros (publico/reglas.js), en el servidor y en el navegador.
import fs from 'node:fs';
import path from 'node:path';
import { leerTexto } from './rom.mjs';
import { leerMapa, dibujarMapa, metatile } from './mapas.mjs';
import { Piezas, MB_EMPUJES } from './acertijos.mjs';

const GBA = 0x8000000;
const PIRAMIDE = '26.26', COLINA = ['26.61', '26.62', '26.63', '26.64'];
const CUADROS = 16, LADO = 8, MARGEN = 24;
const DIR = {
  salvajes: 0x12CA064, plantillas: 0x12CAAB4, opciones: 0x12CABB4, desde: 0x12CABF8, objetos50: 0x12CABFE, objetosLibre: 0x12CAD8E, suerte: 0x12CAF20, suerteDesde: 0x12CAF9E,
  capas: 0x93DAE4, eventos: [25, 44], // las capas de los cuadros van seguidas de la de 26.26; su gente, en 25.44 a 25.59
  desafios: 0x1300AA0, premios: 0x1300934,
};
const MB_SALTO = { 0x38: 4, 0x39: 3, 0x3A: 2, 0x3B: 1 }; // los bordillos: hacia el este, el oeste, el norte y el sur
const DESAFIOS = 20, POR_DESAFIO = 8, PISOS = 7, OBJETOS = 10, PLANTILLAS = 16, POR_PISO = 9;
const PRIMARIO = 512, FILAS_FIJAS = 5, ANCHO_COLINA = 16, PREMIOS = 10;
// Los movimientos de la gente de la ROM: hacia dónde miran (1 abajo, 2 arriba, 3 izquierda, 4 derecha)
const MIRA = { 7: [2], 8: [1], 9: [3], 10: [4], 13: [1, 2], 14: [3, 4], 15: [2, 3], 16: [2, 4], 17: [1, 3], 18: [1, 4] };
const MIRA_COLINA = [2, 1, 3, 4]; // en el orden de la ROM: arriba, abajo, izquierda, derecha

const pares = (rom, o, n) => Array.from({ length: n }, (_, i) => [rom.u8(o + 2 * i), rom.u8(o + 2 * i + 1)]);
const cabecera = (rom, grupos, g, n) => rom.off(rom.u32(rom.off(grupos.tablas[g]) + n * 4));

// Los bloques de los dieciséis cuadros, y dónde tiene cada uno la baldosa de salida (la que solo está una vez en todos)
function cuadrosDe(rom, grupos, m) {
  const id = rom.u16(cabecera(rom, grupos, ...PIRAMIDE.split('.').map(Number)) + 0x12);
  const capas = Array.from({ length: CUADROS }, (_, k) => {
    const o = rom.off(rom.u32(DIR.capas + 4 * (id + k))); // (la tabla cuenta desde 1: esta es la siguiente a la de 26.26)
    if (rom.u32(o) !== LADO || rom.u32(o + 4) !== LADO || rom.u32(o + 16) !== m.punteros[0] || rom.u32(o + 20) !== m.punteros[1]) throw new Error(`el cuadro ${k} de la PIRÁMIDE no es de 8x8`);
    const b = rom.off(rom.u32(o + 12));
    return Array.from({ length: LADO * LADO }, (_, i) => rom.u16(b + 2 * i));
  });
  const veces = (t) => capas.map((c) => c.filter((b) => (b & 0x3FF) === t).length);
  const sale = [...new Set(capas[0].map((b) => b & 0x3FF))].filter((t) => veces(t).every((n) => n === 1));
  if (sale.length !== 1) throw new Error(`la baldosa de salida de la PIRÁMIDE no está clara (${sale.map((t) => t.toString(16))})`);
  return { capas, baldosa: sale[0] };
}

// El piso liso: el bloque sin chocar que más se repite
function lisoDe(capas, baldosa) {
  const c = new Map();
  for (const b of capas.flat()) if (!(b >> 10 & 3) && (b & 0x3FF) !== baldosa) c.set(b, (c.get(b) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1])[0][0];
}

function genteDe(rom, grupos, k) {
  const e = rom.off(rom.u32(cabecera(rom, grupos, DIR.eventos[0], DIR.eventos[1] + k) + 4)), gente = [], cosas = [];
  for (let i = 0; i < rom.u8(e); i++) {
    const q = rom.off(rom.u32(e + 4)) + 24 * i, x = rom.u16(q + 4), y = rom.u16(q + 6), mov = rom.u8(q + 9);
    if (x >= LADO || y >= LADO) throw new Error(`alguien del cuadro ${k} está fuera`);
    if (!rom.u16(q + 12)) cosas.push([x, y]);
    else if (MIRA[mov]) gente.push([x, y, MIRA[mov], rom.u16(q + 14)]); else throw new Error(`no se conoce el movimiento ${mov}`);
  }
  return { gente, cosas };
}

export function leerPiramide(rom, grupos) {
  const m = mapaDe(rom, grupos, PIRAMIDE), { capas, baldosa } = cuadrosDe(rom, grupos, m);
  const plantillas = Array.from({ length: PLANTILLAS }, (_, i) => {
    const o = DIR.plantillas + 16 * i;
    return [rom.u8(o), rom.u8(o + 1), rom.u8(o + 2), rom.u8(o + 3), [...Array(8)].map((_, k) => rom.u8(o + 5 + k))];
  });
  const desde = [...Array(PISOS)].map((_, i) => rom.u8(DIR.desde + i)), pisos = desde.map((a) => {
    const r = [];
    for (let i = a; ; i++) { r.push([rom.u8(DIR.opciones + 2 * i), rom.u8(DIR.opciones + 2 * i + 1)]); if (r.at(-1)[0] >= 100) return r; }
  });
  if (plantillas.some((p) => p[4].some((c) => c >= CUADROS) || p[2] > 4 || p[3] > 4) || pisos.flat().some(([, p]) => p >= PLANTILLAS)) throw new Error('las plantillas de la PIRÁMIDE no cuadran');
  return {
    plantillas, pisos,
    cuadros: capas.map((c, k) => { const i = c.findIndex((b) => (b & 0x3FF) === baldosa); return { sale: [i % LADO, Math.floor(i / LADO)], ...genteDe(rom, grupos, k) }; }),
    salvajes: Array.from({ length: DESAFIOS }, (_, r) => Array.from({ length: POR_DESAFIO }, (_, i) => {
      const o = DIR.salvajes + 16 * (POR_DESAFIO * r + i);
      return [rom.u16(o), rom.u8(o + 2), [0, 1, 2, 3].map((k) => rom.u16(o + 6 + 2 * k)).filter((v) => v > 0)];
    })),
    objetos: Object.fromEntries([['50', DIR.objetos50], ['libre', DIR.objetosLibre]].map(([k, o]) => [k, Array.from({ length: DESAFIOS }, (_, r) => [...Array(OBJETOS)].map((_, i) => rom.u16(o + 2 * (OBJETOS * r + i))))])),
    suerte: [...Array(PISOS)].map((_, i) => pares(rom, DIR.suerte + 2 * rom.u8(DIR.suerteDesde + i), POR_PISO)),
  };
}

// ---------------------------------------------------------------- la COLINA

const LARGO_ENTRENADOR = 352, LARGO_POKE = 48, LARGO_PISO = 1000, PISOS_COLINA = 4, MODOS = 4;

// Un POKéMON guardado como en las torres: especie, objeto, movimientos, EV (en el orden de la ROM), IV y naturaleza
function pokeDe(rom, o) {
  const iv = rom.u32(o + 24);
  return [rom.u16(o), rom.u16(o + 2), Array(6).fill(0).map((_, k) => iv >> (5 * k) & 31), rom.u32(o + 28) % 25, [0, 1, 2, 3, 4, 5].map((k) => rom.u8(o + 14 + k)), [0, 1, 2, 3].map((k) => rom.u16(o + 4 + 2 * k)).filter((v) => v > 0)];
}

export function leerColina(rom, quien) {
  const modos = [];
  for (let c = 0; c < MODOS; c++) {
    const o = rom.off(rom.u32(DIR.desafios + 4 * c));
    if (rom.u8(o + 2) !== PISOS_COLINA) throw new Error(`el desafío ${c} de la COLINA no tiene cuatro pisos`);
    let mezcla = 0, suma = 0;
    const pisos = Array.from({ length: PISOS_COLINA }, (_, f) => {
      const p = o + 8 + LARGO_PISO * f, donde = p + 4 + 2 * LARGO_ENTRENADOR + 256 + 32;
      return [0, 1].map((t) => {
        const q = p + 4 + LARGO_ENTRENADOR * t, en = rom.u8(donde + t), n = rom.u8(p + t);
        mezcla ^= n & 31; suma += n;
        return {
          nombre: leerTexto(rom, q, 11), ...quien(rom.u8(q + 11)), x: en & 15, y: (en >> 4) + FILAS_FIJAS, dir: MIRA_COLINA[rom.u8(donde + 2) >> (4 * t) & 15] ?? 1, vista: rom.u8(donde + 3) >> (4 * t) & 15,
          sets: [0, 1, 2].map((k) => pokeDe(rom, q + 64 + LARGO_POKE * (3 * t + k))), // el primero saca a los tres primeros; el segundo, a los otros
        };
      });
    });
    const premio = (Math.floor(suma / 256) % 2) * PREMIOS + (mezcla % PREMIOS + (c === MODOS - 1 ? 1 : 0)) % PREMIOS;
    modos.push({ premio: rom.u16(DIR.premios + 12 * premio), pisos });
  }
  return { modos, premios: [1, 2, 3, 4, 5].map((k) => rom.u16(DIR.premios + 2 * k)) };
}

// ---------------------------------------------------------------- los mapas

function mapaDe(rom, grupos, id) {
  const m = leerMapa(rom, grupos, ...id.split('.').map(Number)), l = rom.off(rom.u32(cabecera(rom, grupos, ...id.split('.').map(Number))));
  return Object.assign(m, { punteros: [rom.u32(l + 16), rom.u32(l + 20)] });
}

const celdaDe = (b) => (b >> 10 & 3) << 4 | b >> 12;

function escribir(carpeta, nombre, datos) {
  const f = path.join(carpeta, nombre);
  fs.writeFileSync(`${f}.tmp`, datos);
  fs.renameSync(`${f}.tmp`, f);
}

// Los cuadros como los guarda el mapa, y la hoja con sus piezas. bloques: por cuadro, sus bloques
function ponerCuadros(rom, carpeta, id, m, datos, bloques, ancho, extra = []) {
  const piezas = new Piezas(rom, m), lista = bloques.map((c) => c.flatMap((b) => [piezas.pieza(b), celdaDe(b)])), otras = extra.map((b) => [piezas.pieza(b), celdaDe(b)]);
  escribir(carpeta, `${id}-acertijo.png`, piezas.dibujar().dibujo.png());
  const que = (hay) => { const r = Object.fromEntries(piezas.ids.flatMap((t, k) => { const e = hay(metatile(rom, m, t).atributo & 0xFF); return e ? [[k, e]] : []; })); return Object.keys(r).length ? r : undefined; };
  datos.acertijo = { ...datos.acertijo, piezas: piezas.ids.length, cuadros: { ancho, lista, empujes: que((mb) => MB_EMPUJES.get(mb)), saltos: que((mb) => MB_SALTO[mb]) } };
  return otras;
}

export function ponerPisos(rom, grupos, carpeta) {
  const abrir = (id) => JSON.parse(fs.readFileSync(path.join(carpeta, `${id}.json`), 'utf8')), guardar = (id, d) => escribir(carpeta, `${id}.json`, JSON.stringify(d));
  // la PIRÁMIDE: un mapa de 32x32, que de entrada tiene los cuadros en orden
  const m = mapaDe(rom, grupos, PIRAMIDE), { capas, baldosa } = cuadrosDe(rom, grupos, m), liso = lisoDe(capas, baldosa), salida = capas.flat().find((b) => (b & 0x3FF) === baldosa);
  const lisas = capas.map((c) => c.map((b) => ((b & 0x3FF) === baldosa ? liso : b))), n = 4 * LADO, d = abrir(PIRAMIDE);
  const bloques = Uint16Array.from({ length: n * n }, (_, i) => { const x = i % n, y = Math.floor(i / n); return lisas[4 * Math.floor(y / LADO) + Math.floor(x / LADO)][(y % LADO) * LADO + x % LADO]; });
  const { abajo, arriba } = dibujarMapa(rom, { ...m, ancho: n, alto: n, bloques, pavimentos: undefined, repintar: undefined }, MARGEN, []);
  escribir(carpeta, `${PIRAMIDE}-abajo.png`, abajo.png());
  escribir(carpeta, `${PIRAMIDE}-arriba.png`, arriba.png());
  Object.assign(d, { ancho: n, alto: n, celdas: [...bloques].map(celdaDe), inicio: { ...d.inicio, x: capas[0].findIndex((b) => (b & 0x3FF) === baldosa) % LADO, y: Math.floor(capas[0].findIndex((b) => (b & 0x3FF) === baldosa) / LADO) } });
  const [baja] = ponerCuadros(rom, carpeta, PIRAMIDE, m, d, lisas, LADO, [salida]);
  d.acertijo.salida = baja;
  guardar(PIRAMIDE, d);
  // la COLINA: en cada piso, el de los cuatro desafíos (de la fila 5 para abajo)
  for (const [f, id] of COLINA.entries()) {
    const mc = mapaDe(rom, grupos, id), dc = abrir(id);
    const suyos = Array.from({ length: MODOS }, (_, c) => {
      const o = rom.off(rom.u32(DIR.desafios + 4 * c)) + 8 + LARGO_PISO * f + 4 + 2 * LARGO_ENTRENADOR;
      return Array.from({ length: ANCHO_COLINA * ANCHO_COLINA }, (_, i) => {
        const x = i % ANCHO_COLINA, y = Math.floor(i / ANCHO_COLINA), tapa = rom.u16(o + 256 + 2 * y) >> (15 - x) & 1;
        return PRIMARIO + rom.u8(o + i) | tapa << 10 | 3 << 12;
      });
    });
    ponerCuadros(rom, carpeta, id, mc, dc, suyos, ANCHO_COLINA);
    guardar(id, dc);
  }
  return [PIRAMIDE, ...COLINA];
}
