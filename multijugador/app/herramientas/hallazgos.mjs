// Lo que te encuentras por los mapas y te quedas una sola vez, leído de la ROM (que solo se lee):
//   bolas     las Poké Balls del suelo (OBJ_EVENT_GFX_ITEM_BALL y las de Kanto y Johto): qué objeto traen
//   ocultos   los objetos escondidos (BG_EVENT_HIDDEN_ITEM): se encuentran mirando su casilla y pulsando A
//   arboles   los árboles de bayas: cuál, qué baya tienen al empezar y cuánto tarda y da cada baya (gBerries)
//   regalos   la gente que te da algo: lo que dice antes, si pregunta, qué da, lo que dice después y otro día
//             y lo que piden a cambio: especies registradas, un objeto, acertar una pregunta (ver PIDEN)
//   vende     lo que vende quien tiene su propia lista (gemas, piedras, inciensos, flautas...); las tiendas de siempre no.
//             También las máquinas de bebidas, que en la ROM son un cartel: aquí, alguien que no se ve en su casilla
// Escribe datos/hallazgos.json (lo lee el servidor, servidor/hallazgos.mjs; no se le sirve al navegador, para no
// contar dónde están los escondidos), datos/interfaz/bayas.png (cada baya, una fila con los 9 cuadros de su planta) y,
// en cada mapa de datos/mapas/: `bolas` y `arboles` (solo dónde están) y `da` en la gente que regala.
// En Kanto y Johto lo que regala la gente viene de datos/gente.json (herramientas/gente.mjs, que va antes: sabe en qué
// momento de la historia está cada quien) y las banderas del principio, de la línea del tiempo (herramientas/linea.mjs).
//   node herramientas/hallazgos.mjs <rom.gba> [--datos <carpeta>] [--region hoenn]     (con --region, solo esa: las demás se quedan)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rom, Imagen, dibujarTile, leerPaleta } from './rom.mjs';
import { buscarGrupos, leerMapa } from './mapas.mjs';
import { banderasIniciales, ARGS } from './guiones.mjs';
import { Linea } from './linea.mjs';
import { HojaNpcs } from './npcs.mjs';
import { leerOficio } from './oficios.mjs';
import { leerPartidas } from './partidas.mjs';
import { trazar, conNombres, nombrar, avisaDe, RECIBES, GUARDAS, MOTE } from './cinematicas.mjs';

export const REGIONES = ['hoenn', 'kanto', 'johto'];
export const G_BOLAS = new Set([59, 15006, 16142]), G_ARBOL = 60; // OBJ_EVENT_GFX_ITEM_BALL (y las de Johto y Kanto), OBJ_EVENT_GFX_BERRY_TREE
const OCULTO = 7; // BG_EVENT_HIDDEN_ITEM
const TAMANOS = [20, 80, 40, 32, 50, 28, 35, 47]; // en mm, de la Baya Zreza a la Caquic: así se reconoce gBerries
const BAYA = 24, MAX_BAYAS = 80;
// Las banderas que la ROM borra cada día: esos regalos se repiten al día siguiente
const DIARIAS = [2870, 2895];
// Los que además piden algo para darte lo suyo. vistos: haber registrado tantas especies de KANTO; toma: ese objeto, que te
// quitan; menu y buena: acertar la respuesta; banderas: las de ese momento; respuestas: lo que contestas para que te lo den.
// Una lista: varios cambios de la misma persona, cada uno con su guion.
const DIAS = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO']; // el menú 74
const dia = (buena) => ({ menu: DIAS, buena });
const PIDEN = {
  '38.87#1': { vistos: 10 }, '38.96#5': { vistos: 20 }, '38.99#2': { vistos: 30 }, '38.107#3': { vistos: 40 }, '38.104#1': { vistos: 50 }, // los AYUDANTES del PROF. OAK
  '38.62#1': { toma: 749, banderas: [8627] }, // el GUARDA y su DENTADURA DE ORO
  '38.17#1': { toma: 748, banderas: [8514] }, // el BONO BICI
  '38.40#2': [{ toma: 35, guion: 0x8427464 }, { toma: 36, guion: 0x8427485 }, { toma: 37, guion: 0x84274A6 }], // la niña con sed de CIUDAD AZULONA
  '35.36#1': { toma: 888 }, '35.36#2': { toma: 888 }, // el SR. POKéMON y la ESCAMA ROJA
  '35.45#4': dia(0), '35.50#11': dia(1), '35.33#4': dia(2), '34.97#6': dia(3), '35.44#2': dia(4), '35.38#17': dia(5), '34.7#3': dia(6), // la FAMILIA DE LOS DÍAS
  '35.49#1': { respuestas: [1, 0] }, // la LECHE MU-MU («¿Quieres otra?»: no)
};
// Los fósiles de la TORRE ESPEJISMO (los elige una rutina del juego): RAÍZ y GARRA, como en el original
const TORRE = { 559: 168, 560: 169 }, G_FOSIL = 0xC7;

// Los de HOENN que dan un POKéMON o un HUEVO sin escena de por medio. desde: el paso que tiene que haber pasado, y lo que dicen
// mientras; huevo: de quién es (en la ROM lo pone el special 551) y lo que dice al dártelo (su guion no llega: cuenta tu equipo)
const DAN_POKE = {
  '32.1#5': { desde: 'admin-silvina', todavia: ['¡El EQUIPO AQUA se ha apoderado\ndel INSTITUTO! ¡Ayúdanos!'] }, // el GOOMY del INSTITUTO METEOROLÓGICO
  '0.12#9': { huevo: 610, si: ['¡Bien! ¡Espero que corras muchas\naventuras junto a mi HUEVO!'] }, // la abuela de los baños de LAVACALDA (AXEW)
};
// Las MASTER BALL solo las da la historia (el PRESIDENTE de SILPH, el PROF. ELM): ni en el suelo ni en las tiendas
const MASTER_BALL = 4;
// Regalos que la ROM da mal (el número del objeto es el de Esmeralda, y aquí es otro): la MT de DAÑO SECRETO, en la RUTA 111
const EQUIVOCADOS = { '0.26#33': [[624, 1]] };
const HUEVO_DADO = 266; // la bandera de que ya te dio el suyo
const VISTOS = 0x8006, MUCHOS = 9999; // dónde dice el guion cuántas llevas
export const pideAlgo = (clave) => Object.hasOwn(PIDEN, clave);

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

// Lo que vende alguien con su propia lista (pokemart 0x86–0x88 <lista>), en cualquiera de las secciones de su menú: recorre
// todos los caminos del guion. Las tiendas de siempre no traen lista (la pone el juego según tus medallas).
const MAQUINA = 200; // el número de las máquinas (las personas de un mapa no pasan de 64)
const DECORACION = 0x88, GOTO = 0x05, CALL = 0x04, GOTO_SI = 0x06, CALL_SI = 0x07, FIN = new Set([0x02, 0x03, 0x05]), COMBATE = 0x5C;
export function loQueVende(rom, guion) {
  const vistos = new Set(), cola = [guion], listas = new Set();
  for (let pasos = 0; cola.length && pasos < 4000;) {
    const ptr = cola.pop();
    if (!rom.esPtr(ptr)) continue;
    for (let o = rom.off(ptr); o < rom.n && !vistos.has(o) && pasos++ < 4000;) {
      vistos.add(o);
      const op = rom.u8(o);
      if (op >= 0x86 && op <= DECORACION) { if (op < DECORACION && rom.esPtr(rom.u32(o + 1))) listas.add(rom.u32(o + 1)); break; }
      if (op === GOTO || op === CALL) cola.push(rom.u32(o + 1));
      if (op === GOTO_SI || op === CALL_SI) cola.push(rom.u32(o + 2));
      if (FIN.has(op) || op === COMBATE || ARGS[op] == null) break;
      o += 1 + ARGS[op];
    }
  }
  const r = new Set();
  for (const p of listas) for (let o = rom.off(p), n = 0; rom.u16(o) && n < 90; o += 2, n++) r.add(rom.u16(o));
  return [...r];
}

// Lo que se dice en un guion, sin lo que aquí no viene a cuento: a qué bolsillo va cada cosa y las cuentas de la POKéDEX y las
// fichas, que el guion lee del juego
const SOBRAN = /\s0\s+especies\s|^Fichas:\s+0/;
export const textosLimpios = (ops, nombre) => ops.filter((o) => o[0] === 't' && !GUARDAS.test(o[1]) && !MOTE.test(o[1])).map((o) => conNombres(o[1], nombre)).filter((t) => t.trim() && !SOBRAN.test(t));

// Lo que da alguien, si da algo: { antes, pregunta?, menu?, da: [[obj, n]], dice?: [cómo lo dice, si lo dice a su manera], luego, ya,
// si?, no?, diario?, paga?, toma?: [[obj, n]], sin? (si no lo traes), vistos?, faltan? }; o, si cambia varias cosas, { antes, varios:
// [eso mismo], sin, ya }. estado: las variables y banderas de ese momento de la historia
export function leerRegalo(rom, guion, clave, nombre, estado = {}) {
  const pide = PIDEN[clave];
  if (!Array.isArray(pide)) return leerUno(rom, guion, nombre, estado, pide);
  const varios = pide.map((p) => { const r = leerUno(rom, p.guion, nombre, estado, p); if (r) for (const k of ['sin', 'ya']) delete r[k]; return r; }), todas = new Set(pide.map((p) => p.toma));
  if (varios.some((r) => !r)) return null;
  const decir = (tiene, banderas = []) => trazar(rom, guion, { vars: new Map(estado.vars), banderas: new Set([...(estado.banderas ?? []), ...banderas]), tiene }).ops;
  const ops = decir(todas), p = ops.findIndex((o) => o[0] === 'r');
  return {
    antes: textosLimpios(ops.slice(0, p), nombre), varios, sin: textosLimpios(decir(new Set()), nombre),
    ya: textosLimpios(decir(todas, pide.flatMap((q) => trazar(rom, q.guion, { tiene: todas }).ops.filter((o) => o[0] === 'ban' && o[2] === 1).map((o) => o[1]))), nombre).slice(-1),
  };
}

// Lo que da uno de DAN_POKE: { antes, poke: [especie, nivel], dice, luego, ya, desde, todavia } o { antes, pregunta, si, no, huevo, ya }
export function leerPoke(rom, guion, clave, nombre, estado = {}) {
  const pide = DAN_POKE[clave];
  if (!pide) return null;
  const seguir = (r, mas = []) => trazar(rom, guion, { vars: new Map(estado.vars), banderas: new Set([...(estado.banderas ?? []), ...mas]), respuestas: [r] }).ops;
  const ops = seguir(1), i = ops.findIndex((o) => o[0] === (pide.huevo ? 'r' : 'poke')), textos = (l) => textosLimpios(l, nombre);
  if (i < 0) return null;
  const antes = textos(ops.slice(0, i));
  if (pide.huevo) return { antes, pregunta: true, si: pide.si, no: textos(seguir(0)).slice(antes.length), da: [], huevo: pide.huevo, luego: [], ya: textos(seguir(1, [HUEVO_DADO])) };
  const luego = textos(ops.slice(i)), dice = luego.findIndex((t) => RECIBES.test(t)), pone = ops.filter((o) => o[0] === 'ban' && o[2] === 1).map((o) => o[1]);
  return { antes, da: [], poke: ops[i].slice(1, 3), dice: luego.splice(Math.max(0, dice), 1), luego, ya: textos(seguir(1, pone)), desde: pide.desde, todavia: pide.todavia };
}

function leerUno(rom, guion, nombre, estado, pide = {}) {
  const tiene = pide.toma ? new Set([pide.toma]) : null, contesta = pide.respuestas ?? (pide.menu ? [pide.buena] : []);
  const seguir = (banderas, respuestas = [], trae = true) => trazar(rom, guion, {
    vars: new Map([...(estado.vars ?? []), ...(pide.vistos && trae ? [[VISTOS, MUCHOS]] : [])]),
    banderas: new Set([...(estado.banderas ?? []), ...(trae ? pide.banderas ?? [] : []), ...banderas]), respuestas: [...respuestas], ...(tiene ? { tiene: trae ? tiene : new Set() } : {}),
  }).ops;
  const ops = seguir([], contesta);
  if (ops.some((o) => ['pelea', 'poke', 'salvaje', 'huevo'].includes(o[0]))) return null;
  const i = ops.findIndex((o) => o[0] === 'obj'), da = ops.filter((o) => o[0] === 'obj').map((o) => [o[1], o[2]]);
  if (i < 0 || da.some(([id, n]) => !(id > 0) || !(n > 0))) return null;
  const dice = da.map(() => null);
  const textos = (l) => textosLimpios(l, nombre).map((t) => t.replace(` ${MUCHOS} `, ' {VISTOS} ')).filter((t) => {
    if (!RECIBES.test(t)) return true;
    const k = pide.vistos && da.length === 1 ? 0 : da.findIndex(([id]) => avisaDe(t, nombre('O', id))); // («obtuvo MON. AMULETO»: los AYUDANTES abrevian)
    if (k >= 0) dice[k] ??= t;
    return k < 0 && !t.includes('…');
  });
  const cambia = ops.filter((o) => o[0] === 'ban' && o[2] === 1).map((o) => o[1]);
  const pregunta = ops.slice(0, i).some((o) => o[0] === (pide.menu ? 'menu' : 'r'));
  // (el guion guarda el objeto antes de decir «¡Toma esto!»: lo que va antes del aviso es de antes)
  const avisa = ops.findIndex((o, k) => k > i && o[0] === 't' && RECIBES.test(o[1]) && da.some(([id]) => avisaDe(conNombres(o[1], nombre), nombre('O', id)))), toma = avisa > i ? avisa : i;
  const p = ops.findIndex((o) => o[0] === (pide.menu ? 'menu' : 'r')), dichos = pregunta ? textos(ops.slice(0, p)).length : 0;
  const otra = seguir(cambia, [], !pide.toma), corte = otra.findIndex((o) => o[0] === 'obj' || o[0] === 'r');
  const mal = pide.menu ? [(pide.buena + 1) % pide.menu.length] : [0, 0, 0];
  // (lo que pregunta después de dártelo, «¿Quieres otra?», ya no viene a cuento)
  const antes = textos(ops.slice(0, pregunta ? p : toma)), luego = textos(ops.slice(toma).filter((o, k, l) => l[k + 1]?.[0] !== 'r')), ya = corte >= 0 ? [] : textos(otra);
  const quitan = pide.toma ? [[pide.toma, ops.find((o) => o[0] === 'toma' && o[1] === pide.toma)?.[2] ?? 1]] : [], cobra = ops.find((o) => o[0] === 'cobra')?.[1];
  const faltan = pide.vistos ? seguir([], [], false).filter((o) => o[0] === 't').map((o) => conNombres(o[1], nombre).replace(/(\s)0(\s+especies)/, '$1{VISTOS}$2')).slice(dichos) : null;
  return {
    antes, ...(pregunta ? { pregunta: true, si: textos(ops.slice(p, toma)), no: textos(seguir([], mal)).slice(dichos) } : {}), ...(pide.menu ? { menu: pide.menu, buena: pide.buena } : {}),
    da, ...(dice.some(Boolean) ? { dice } : {}), luego, ya: ya.length ? ya : luego.slice(-1),
    ...(cambia.some((b) => b >= DIARIAS[0] && b <= DIARIAS[1]) ? { diario: true } : {}), ...(cobra ? { paga: cobra, siempre: true } : {}),
    ...(pide.vistos ? { vistos: pide.vistos, faltan } : {}), ...(quitan.length ? { toma: quitan, sin: textos(seguir([], [], false)) } : {}),
  };
}

// Una máquina de bebidas: [[objeto, precio]] de cada opción de su menú, o [] si ese cartel no lo es
function maquina(rom, guion) {
  const r = [];
  for (let k = 0; k < 6; k++) {
    const ops = trazar(rom, guion, { respuestas: [k] }).ops;
    if (!ops.some((o) => o[0] === 'menu')) return [];
    const cobra = ops.findIndex((o) => o[0] === 'cobra'), obj = cobra < 0 ? null : ops.slice(cobra).find((o) => o[0] === 'obj');
    if (!obj) break;
    r.push([obj[1], ops[cobra][1]]);
  }
  return r;
}

// Lo que ya es de la historia de una región (los personajes escritos a mano): "mapa#número en la ROM"
function deLaHistoria(region) {
  try {
    const h = JSON.parse(fs.readFileSync(fileURLToPath(new URL(`../historia/${region}.json`, import.meta.url)), 'utf8'));
    return new Set(Object.values(h.actores ?? {}).filter((a) => Number.isInteger(a.eventoRom)).map((a) => `${a.mapa}#${a.eventoRom}`));
  } catch { return new Set(); }
}

export function hallarMapas(rom, DATOS, { region = null, nombre = () => '???', primeraBaya = 0 } = {}) {
  const regiones = region ? [region] : REGIONES, grupos = buscarGrupos(rom), carpeta = path.join(DATOS, 'mapas'), ruta = path.join(DATOS, 'hallazgos.json');
  const leer = (f) => { try { return JSON.parse(fs.readFileSync(path.join(DATOS, f), 'utf8')); } catch { return null; } };
  const gente = leer('gente.json')?.regiones ?? {}, previos = region ? leer('hallazgos.json')?.mapas ?? {} : {};
  // cómo empieza cada región: las banderas que esconden cosas (y, en Kanto y Johto, las variables)
  const empieza = new Map(regiones.map((q) => {
    if (q === 'hoenn') return [q, { banderas: banderasIniciales(rom), vars: new Map(), suyos: new Set() }];
    const l = new Linea(rom, grupos, q);
    return [q, { banderas: l.banderas, vars: l.vars, suyos: deLaHistoria(q), regalos: gente[q]?.regalos ?? {} }];
  }));
  const bayas = leerBayas(rom, primeraBaya), plantados = leerPlantados(rom), { npcs: juegos, partidas } = leerPartidas(rom, nombre);
  const r = { version: 1, bayas, partidas, mapas: {} }, n = { bolas: 0, ocultos: 0, arboles: 0, regalos: 0, vende: 0, maquinas: 0 }, despues = [];
  for (const f of fs.readdirSync(carpeta).sort()) {
    const id = /^(\d+\.\d+)\.json$/.exec(f)?.[1];
    if (!id) continue;
    const archivo = path.join(carpeta, f), antes = fs.readFileSync(archivo, 'utf8'), datos = JSON.parse(antes);
    if (previos[id] && !regiones.includes(datos.region)) r.mapas[id] = previos[id];
    if (!regiones.includes(datos.region) || datos.diseno) continue;
    const e0 = empieza.get(datos.region), estado = { vars: e0.vars, banderas: e0.banderas };
    let m;
    try { m = leerMapa(rom, grupos, ...id.split('.').map(Number)); } catch { continue; }
    if (m.ancho !== datos.ancho || m.alto !== datos.alto) continue;
    const s = { bolas: [], ocultos: [], arboles: [], regalos: {}, vende: {} }, dentro = (x, y) => x >= 0 && y >= 0 && x < m.ancho && y < m.alto;
    const cuantos = rom.u8(m.eventos), p = cuantos ? rom.u32(m.eventos + 4) : 0;
    if (e0.regalos) s.regalos = e0.regalos[id] ?? {};
    else for (const q of datos.npcs ?? []) if (q) delete q.da;
    for (let k = 0; k < cuantos && rom.esPtr(p); k++) {
      const e = rom.off(p) + k * 24, i = rom.u8(e), g = rom.u16(e + 2), x = rom.s16(e + 4), y = rom.s16(e + 6), guion = rom.u32(e + 16);
      if (!dentro(x, y)) continue;
      if (g === G_ARBOL) { const a = rom.u16(e + 14); if (a > 0) s.arboles.push([a, x, y, plantados.get(a) ?? 0]); continue; }
      if (!rom.esPtr(guion)) continue;
      if (G_BOLAS.has(g) || g === G_FOSIL) {
        const ops = trazar(rom, guion, { vars: new Map(estado.vars), banderas: new Set(estado.banderas), special: (id, vars) => { if (TORRE[id]) vars.set(0x8000, TORRE[id]); } }).ops, obj = ops.find((o) => o[0] === 'obj');
        if (e0.suyos.has(`${id}#${i}`)) continue;
        if (estado.banderas.has(rom.u16(e + 20)) || (e0.regalos && ops.some((o) => ['salvaje', 'poke', 'pelea', 'huevo'].includes(o[0])))) { despues.push(`${id}#${i}`); continue; }
        if (obj?.[1] > 0 && obj[1] !== MASTER_BALL) s.bolas.push([i, x, y, obj[1], obj[2] || 1]);
        continue;
      }
      const vende = loQueVende(rom, guion).filter((v) => v !== MASTER_BALL), quien = (datos.npcs ?? []).find((q) => q?.i === i);
      if (vende.length && quien) { s.vende[i] = vende; quien.tienda = true; n.vende++; continue; }
      if (e0.regalos) continue; // ya los sacó gente.mjs
      const regalo = leerPoke(rom, guion, `${id}#${i}`, nombre, estado) ?? leerOficio(rom, guion, nombre, estado) ?? leerRegalo(rom, guion, `${id}#${i}`, nombre);
      if (!regalo) continue;
      if (EQUIVOCADOS[`${id}#${i}`]) regalo.da = EQUIVOCADOS[`${id}#${i}`];
      s.regalos[i] = regalo;
      if (quien) quien.da = 1;
    }
    // los que te apuntan a una partida (el SAFARI, el concurso): también son un regalo
    if (juegos[id]) s.regalos = { ...s.regalos, ...juegos[id] };
    for (const i of Object.keys(juegos[id] ?? {})) { const q = (datos.npcs ?? []).find((v) => v?.i === Number(i)); if (q) q.da = 1; }
    const maquinas = [], carteles = rom.u8(m.eventos + 3), c = carteles ? rom.u32(m.eventos + 16) : 0;
    for (let k = 0; k < carteles && rom.esPtr(c); k++) {
      const e = rom.off(c) + k * 12, x = rom.u16(e), y = rom.u16(e + 2);
      if (rom.u8(e + 5) === OCULTO && dentro(x, y) && rom.u16(e + 8) > 0 && rom.u16(e + 8) !== MASTER_BALL) s.ocultos.push([rom.u16(e + 10), x, y, rom.u16(e + 8), 1]);
      const guion = rom.u8(e + 5) < 5 && dentro(x, y) ? rom.u32(e + 8) : 0, vende = rom.esPtr(guion) ? maquina(rom, guion) : [];
      if (vende.length) maquinas.push([x, y, vende]);
    }
    if (maquinas.length || (datos.npcs ?? []).some((q) => q?.maquina)) datos.npcs = (datos.npcs ?? []).filter((q) => !q?.maquina);
    for (const [k, [x, y, vende]] of maquinas.entries()) {
      datos.npcs.push({ i: MAQUINA + k, x, y, e: 0, s: 0, mov: 'quieto', dir: 1, textos: ['Es una MÁQUINA EXPENDEDORA.'], tienda: true, maquina: true, invisible: true });
      s.vende[MAQUINA + k] = vende;
      n.maquinas++;
    }
    for (const k of ['bolas', 'arboles']) { delete datos[k]; if (s[k].length) datos[k] = s[k].map((v) => v.slice(0, 3)); }
    const lleno = Object.entries(s).filter(([, v]) => (Array.isArray(v) ? v.length : Object.keys(v).length));
    if (lleno.length) {
      r.mapas[id] = Object.fromEntries(lleno);
      n.bolas += s.bolas.length; n.ocultos += s.ocultos.length; n.arboles += s.arboles.length; n.regalos += Object.keys(s.regalos).length;
    }
    const texto = JSON.stringify(datos);
    if (texto === antes) continue;
    fs.writeFileSync(`${archivo}.tmp`, texto);
    fs.renameSync(`${archivo}.tmp`, archivo);
  }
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
    region: opcion('--region'), primeraBaya: datos.idObj('Cheri Berry'), nombre: nombrar(datos),
  });
  console.log(`Hallazgos: ${r.bolas} Poké Balls en el suelo, ${r.ocultos} objetos escondidos, ${r.arboles} árboles de bayas (${r.bayas} bayas, ${r.plantas} dibujadas), ${r.regalos} personas que regalan algo, ${r.vende} vendedores con su propia lista, ${r.maquinas} máquinas de bebidas.`);
  if (r.despues.length) console.log(`Poké Balls que salen más adelante (no se pusieron): ${r.despues.join(', ')}`);
}
