// Los CONCURSOS POKéMON de CIUDAD CALAGUA y la LICUABAYAS, leídos de la ROM (que solo se lee): los 48 efectos de las
// exhibiciones con lo que dicen, la categoría y los combos de cada movimiento, los 96 concursantes, el sabor de las BAYAS y lo
// que dicen la recepcionista, la presentadora, el pintor, el DIRECTOR del museo, el PRESIDENTE del CLUB de FANS y los que licúan.
// Escribe datos/concursos.json. Lo juega servidor/concursos.mjs.
//   node herramientas/concursos.mjs <rom.gba> [--datos <carpeta>]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rom, leerTexto } from './rom.mjs';
import { leerMensaje } from './guiones.mjs';
import { recorrer } from './acertijos.mjs';
import { DIR, N_MOVIMIENTOS } from './pokemon.mjs';

const GBA = 0x8000000;
const EFECTOS = 0x1211A24, N_EFECTOS = 48, DESCRIPCIONES = 0x1206154, MENSAJES = 0x1206260, N_MENSAJES = 107, FRASES = 0x120640C;
const RIVALES = 0x12065A8, N_RIVALES = 96, LARGO_RIVAL = 68;
const N_BAYAS = 67, BAYA = 24, TAMANOS = [20, 80, 40, 32, 50, 28, 35, 47]; // como en hallazgos.mjs
const TEXTO = 0x0F, TEXTO2 = 0x67;

// Los guiones de cada quien, por pedazos
const RECEPCION = {
  hola: 0x36CF37, tubo: 0x36CF40, quieres: 0x36CF9B, que: 0x36CFD9, info: [0x36D022, 0x36D030, 0x36D03E], nivel: 0x36D0A5, cual: 0x36D104, adios: 0x36D04C,
  quien: 0x36D056, noPuede: 0x36D136, otraVez: 0x36D169, huevo: 0x36D18D, debil: 0x36D19C, listo: 0x36D1AB, premio: 0x36CF54, lleno: 0x36CF8C,
  amigos: 0x302C17, entrar: 0x302C2A, espera: 0x302E2A,
};
const PRESENTA = { entrada: 0x36EA93, votar: 0x36EABE, votando: 0x36EB89, exhibir: 0x36EBA9, acaba: 0x36ECE3, gracias: 0x36ED0C, gana: 0x36EE08 };
const PINTOR = { retrato: 0x302679, si: 0x3026BF, cinta: 0x302729, no: 0x3026F9 };
const MUSEO = { nada: 0x301CEA, uno: 0x301D3E, todos: 0x301D47, regalo: 0x301D6E, ya: 0x301DA2 };
const MARCOS = [[0x301DD2, 0x301E26], [0x301DE5, 0x301E34], [0x301DAC, 0x301E42], [0x301DF8, 0x301E50], [0x301DBF, 0x301E5E]]; // carisma, belleza, dulzura, ingenio, dureza
const FANS = { antes: 0x2F122E, espera: 0x2F1244, hola: 0x2F0FAE, mira: 0x2F1021, mal: 0x2F10B2, da: [0x2F10BC, 0x2F10ED, 0x2F111E, 0x2F114F, 0x2F1180], lleno: 0x2F11B1, otra: 0x2F0FC1, nada: 0x2F1017 };
const LICUAN = {
  tres: { pide: 0x3870F9, no: 0x387135, si: 0x38717E, sin: 0x38713F, sabes: 0x387149, vamos: 0x387162, explica: 0x387170 },
  dos: { pide: 0x38704E, no: 0x38707E, si: 0x3870C7, sin: 0x387088, sabes: 0x387092, vamos: 0x3870AB, explica: 0x3870B9 },
  uno: { pide: 0x386F54, no: 0x386F86, si: 0x38700F, sin: 0x386F90, sabes: 0x386FDA, vamos: 0x386FF3, explica: 0x387001 },
  maestro: { pide: 0x3871B0, sin: 0x3871D3, sabes: 0x3871F3, explica: 0x387214 },
  amigos: { pide: 0x3872E6, sin: 0x387305 },
};

export function leerConcursos(rom) {
  const comprobar = (bien, que) => { if (!bien) throw new Error(`Esta ROM no tiene ${que} donde se esperaba.`); };
  const dice = (o) => { // lo que dice ese pedazo, sin seguir a donde salta
    const r = [];
    recorrer(rom, o + GBA, (op, l8, l16, l32) => { if ((op === TEXTO && !l8(0)) || (op === TEXTO2 && l32(0))) r.push(leerMensaje(rom, l32(op === TEXTO ? 1 : 0))); });
    return r;
  };
  const todos = (t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Array.isArray(v) ? v.map(dice) : dice(v)]));
  const conHuecos = (o, huecos) => leerMensaje(rom, o + GBA, huecos).replace(/…(?=$)/, '');

  comprobar(rom.u8(EFECTOS + 1) === 40 && rom.u8(EFECTOS + 9) === 80, 'los efectos de los concursos');
  const efectos = Array.from({ length: N_EFECTOS }, (_, k) => ({ a: rom.u8(EFECTOS + 4 * k + 1), s: rom.u8(EFECTOS + 4 * k + 2), d: leerMensaje(rom, rom.u32(DESCRIPCIONES + 4 * k)) }));
  // gContestMoves: efecto, categoría, con qué empieza un combo y los que lo completan
  const movs = Array.from({ length: N_MOVIMIENTOS }, (_, id) => {
    const o = rom.off(DIR.concurso) + 8 * id, e = rom.u8(o), siguen = [3, 4, 5, 6].map((k) => rom.u8(o + k)).filter(Boolean);
    return [e < N_EFECTOS ? e : 0, rom.u8(o + 1) & 7, rom.u8(o + 2), ...siguen];
  });
  const rivales = Array.from({ length: N_RIVALES }, (_, k) => {
    const o = RIVALES + LARGO_RIVAL * k, b = rom.u16(o + 32);
    return {
      sp: rom.u16(o), n: leerTexto(rom, o + 2, 11), ent: leerTexto(rom, o + 13, 8), r: b & 3, k: [0, 1, 2, 3, 4].filter((c) => b & (4 << c)),
      movs: [0, 1, 2, 3].map((i) => rom.u16(o + 34 + 2 * i)).filter(Boolean), c: [0, 1, 2, 3, 4].map((i) => rom.u8(o + 42 + i)), l: rom.u8(o + 47),
    };
  });
  comprobar(rivales.every((r) => r.sp > 0 && r.n && r.ent && r.k.length && r.movs.length === 4 && r.movs.every((m) => m < N_MOVIMIENTOS)), 'a los concursantes');
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) comprobar(rivales.filter((x) => x.r === r && x.k.includes(c)).length >= 3, `a los concursantes del nivel ${r + 1}`);

  let bayas = -1;
  for (let o = 4; bayas < 0 && o + BAYA * 8 < rom.n; o += 2) if (rom.b[o] === TAMANOS[0] && TAMANOS.every((t, k) => rom.u16(o + k * BAYA) === t)) bayas = o - 2;
  comprobar(bayas > 0, 'las BAYAS');
  // Por baya: picante, seco, dulce, amargo, ácido y su textura
  const sabores = [null, ...Array.from({ length: N_BAYAS }, (_, k) => [0, 1, 2, 3, 4, 5].map((i) => rom.u8(bayas + k * BAYA + 17 + i)))];
  while (sabores.length > 1 && !sabores.at(-1).slice(0, 5).some(Boolean)) sabores.pop();

  return {
    version: 1, efectos, movs, rivales, sabores,
    mensajes: Array.from({ length: N_MENSAJES }, (_, k) => leerMensaje(rom, rom.u32(MENSAJES + 4 * k), { 0: '{A}', 2: '{A}', 3: '{B}', 4: '{C}' })),
    lema: [0, 1, 2, 3, 4].map((k) => leerMensaje(rom, rom.u32(FRASES + 4 * k))),
    recepcion: todos(RECEPCION),
    presenta: Object.fromEntries(Object.entries(PRESENTA).map(([k, o]) => [k, conHuecos(o, { 0: '{A}', 2: '{A}', 3: '{B}', 4: '{C}' })])),
    pintor: todos(PINTOR), museo: todos(MUSEO), marcos: MARCOS.map((m) => m.map((o) => dice(o)[0])), fans: todos(FANS),
    licuan: Object.fromEntries(Object.entries(LICUAN).map(([k, t]) => [k, todos(t)])),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [ruta] = process.argv.slice(2), i = process.argv.indexOf('--datos');
  if (!ruta || ruta.startsWith('--')) { console.error('uso: node herramientas/concursos.mjs <rom.gba> [--datos <carpeta>]'); process.exit(1); }
  const DATOS = path.resolve(i > 0 ? process.argv[i + 1] : fileURLToPath(new URL('../datos/', import.meta.url)));
  const r = leerConcursos(new Rom(fs.readFileSync(ruta)));
  fs.writeFileSync(path.join(DATOS, 'concursos.json'), JSON.stringify(r));
  console.log(`Concursos: ${r.rivales.length} concursantes, ${r.efectos.length} efectos, ${r.movs.length} movimientos y ${r.sabores.length - 1} BAYAS para la LICUABAYAS.`);
}
