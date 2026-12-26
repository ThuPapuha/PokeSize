// Ubica en la ROM de Quetzal los datos binarios (gráficos, paletas, mapas) que el código traducido usa
// por nombre pero cuyo contenido no está en la fuente (INCBIN). Para cada función cuya dirección en la ROM
// se conoce, lee su "pozo de literales" (las constantes de 32 bits que carga con ldr) y empareja, en orden,
// los punteros a datos de la ROM con los símbolos que la función nombra.
//
//   node herramientas/traductor/simbolosRom.mjs <fuente> <mapa.json> <rom> <simbolos-rom.json>
//
// El archivo de salida se completa (no se borran entradas puestas a mano).
import fs from 'node:fs';
import { traducir } from './traducir.mjs';

const BASE = 0x08000000;

// Recorre el código Thumb de una función: literales (en orden) y destinos de "bl"
export function analizarFuncion(rom, dir) {
  const u16 = (a) => rom.readUInt16LE(a - BASE), u32 = (a) => rom.readUInt32LE(a - BASE);
  dir &= ~1;
  const pozos = new Set(), lits = [], bls = [];
  let pc = dir, trasFin = false;
  for (let n = 0; n < 6000; n++) {
    if (pc - BASE + 4 > rom.length) break;
    if (pozos.has(pc)) { pc += 4; trasFin = true; continue; }
    const h = u16(pc);
    if (pc !== dir && trasFin && (h & 0xFE00) === 0xB400) break; // push tras un retorno: otra función
    if (h === 0 && trasFin) { pc += 2; continue; }
    trasFin = (h & 0xFF00) === 0xBD00 || (h & 0xFF80) === 0x4700 || (h & 0xF800) === 0xE000;
    if ((h & 0xF800) === 0x4800) {
      const a = ((pc + 4) & ~3) + (h & 0xFF) * 4;
      if (!pozos.has(a)) { pozos.add(a); lits.push([a, u32(a)]); }
    }
    if ((h & 0xF800) === 0xF000 && (u16(pc + 2) & 0xF800) === 0xF800) {
      const off = (((h & 0x7FF) << 21) >> 9) | ((u16(pc + 2) & 0x7FF) << 1);
      bls.push((pc + 4 + off) >>> 0);
      pc += 4;
      continue;
    }
    pc += 2;
  }
  lits.sort((a, b) => a[0] - b[0]);
  return { fin: pc, lits: lits.map((l) => l[1]), bls };
}

// ¿Qué parece haber en una dirección? (para revisar el emparejamiento)
function contenido(rom, a) {
  const o = a - BASE;
  if (o < 0 || o + 8 > rom.length) return '?';
  const b0 = rom[o];
  if (b0 === 0x10) return `lz ${rom.readUIntLE(o + 1, 3)}`;
  return `crudo ${[...rom.subarray(o, o + 4)].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

// Gráficos de las Poké Balls. La cabecera GF de la ROM (rom_header_gf.c) apunta a las tablas ballGfx y ballPalettes;
// Quetzal tiene 27 balls en el orden de 1.13.2 pero sin BALL_STRANGE, así que su índice es BALL_* - 1 (comprobado por
// los colores: la Master Ball es morada, la Safari verde). La Extraña usa la de la Poké Ball.
// gOpenPokeballGfx sale del pozo de LoadBallGfx: [tabla de balls, gOpenPokeballGfx, OBJ_VRAM0 + 0x100].
const CABECERA_BALLS = 0x080001D0;
function pokeBalls({ fuente, rom, faltan, hallados }) {
  const u32 = (a) => rom.readUInt32LE(a - BASE);
  const graficos = u32(CABECERA_BALLS), paletas = u32(CABECERA_BALLS + 4);
  if (!(graficos >= BASE && graficos < 0x0A000000 && paletas >= BASE && paletas < 0x0A000000)) return;
  const h = fs.readFileSync(`${fuente}/include/pokeball.h`, 'utf8');
  const ids = new Map([...h.matchAll(/^\s*BALL_(\w+)\s*=\s*(\d+)/gm)].map((m) => [m[1], Number(m[2])]));
  // siempre gana sobre lo que dé el pozo de literales (gBallSpriteSheets de la fuente tiene un elemento más)
  for (const [nombre, id] of ids) {
    if (id >= 28) continue;
    const sufijo = nombre[0] + nombre.slice(1).toLowerCase();
    const i = Math.max(0, id - 1);
    hallados[`gBallGfx_${sufijo}`] = u32(graficos + i * 8);
    hallados[`gBallPal_${sufijo}`] = u32(paletas + i * 8);
  }
  if (faltan.has('gOpenPokeballGfx') && !hallados.gOpenPokeballGfx) {
    for (let a = 0; a + 12 <= Math.min(rom.length, 0x01000000); a += 4) {
      if (rom.readUInt32LE(a) === graficos && rom.readUInt32LE(a + 8) === 0x06010100) { hallados.gOpenPokeballGfx = rom.readUInt32LE(a + 4); break; }
    }
  }
}

export function resolver({ fuente, mapa, rom, extras = {}, avisar = () => {} }) {
  const r = traducir({ fuente, mapa, extras, avisar: () => {} });
  const { gen, direcciones } = r;
  const faltan = new Set(r.faltanRom);
  const conocidos = new Set([...direcciones.values()].map((v) => v >>> 0));
  for (const v of Object.values(extras)) conocidos.add((typeof v === 'string' ? parseInt(v, 16) : v) >>> 0);
  const hallados = {};
  const propios = {}; // datos definidos en la fuente, ubicados en la ROM (solo para leer sus punteros)
  const conflictos = [];
  const refsCon = (clave, vistos = new Set()) => {
    // datos que nombra la función y, si no tienen dirección propia, las static que llama (GCC suele meterlas dentro)
    if (vistos.has(clave)) return [];
    vistos.add(clave);
    const u = gen.usos.get(clave);
    if (!u) return [];
    const lista = [...u.refs];
    for (const ll of u.llamadas) if (ll.includes(':') && !direcciones.has(ll)) lista.push(...refsCon(ll, vistos));
    return lista;
  };
  // funciones cuya dirección se deduce por las llamadas ("bl") de otras ya conocidas
  const fnDir = new Map([...direcciones].filter(([k]) => gen.simbolos.get(k)?.clase === 'fn'));
  const deducidas = new Map();
  for (let vuelta = 0; vuelta < 6; vuelta++) {
    let nuevos = 0;
    for (const [clave, dir] of [...fnDir]) {
      const u = gen.usos.get(clave);
      if (!u) continue;
      const cs = [...u.llamadas].filter((k) => !/\.h:/.test(k));
      const { bls, lits } = analizarFuncion(rom, dir);
      const ts = [...new Set(bls)];
      if (cs.length && cs.length === ts.length && !cs.some((k, i) => fnDir.has(k) && ((fnDir.get(k) & ~1) >>> 0) !== ts[i])) {
        cs.forEach((k, i) => { if (!fnDir.has(k)) { fnDir.set(k, ts[i] | 1); deducidas.set(k, ts[i] | 1); nuevos++; } });
      }
      // funciones usadas como valor (gTasks[id].func = Paso2, sprite->callback = ...): punteros Thumb del pozo, en orden
      const vs = [...u.punteros].filter((k) => !u.llamadas.has(k) && !/\.h:/.test(k));
      const ps = [...new Set(lits.filter((v) => (v & 1) && v >= BASE && v < 0x0A000000))];
      if (vs.length && vs.length === ps.length && !vs.some((k, i) => fnDir.has(k) && (fnDir.get(k) >>> 0) !== ps[i])) {
        vs.forEach((k, i) => { if (!fnDir.has(k)) { fnDir.set(k, ps[i]); deducidas.set(k, ps[i]); nuevos++; } });
      }
    }
    if (!nuevos) break;
  }
  for (let vuelta = 0; vuelta < 3; vuelta++) {
    for (const [clave, dir] of fnDir) {
      const s = gen.simbolos.get(clave);
      if (!s || s.clase !== 'fn' || !gen.usos.has(clave)) continue;
      const { lits, fin } = analizarFuncion(rom, dir);
      // datos constantes que también están en la ROM del juego (los define la fuente; ocupan un lugar en el pozo)
      const enRom = (k) => { const x = gen.simbolos.get(k); return x && x.clase === 'dato' && x.constante && x.def && x.fija == null; };
      for (const conInternas of [false, true]) {
        let hecho = false;
        for (const conPropios of [false, true]) {
          const refs = [...new Set(conInternas ? refsCon(clave) : [...gen.usos.get(clave).refs])];
          const sin = refs.filter((k) => (faltan.has(k) && !hallados[k]) || (conPropios && enRom(k) && !propios[k]));
          const util = (k) => faltan.has(k) || (enRom(k) && (gen.simbolos.get(k).img?.reubicar ?? []).some((rr) => faltan.has(rr.clave) && !hallados[rr.clave]));
          if (!sin.some(util)) { if (!conPropios) continue; hecho = true; break; }
          const ya = new Set(refs.filter((k) => hallados[k] || propios[k]).map((k) => hallados[k] || propios[k]));
          const cand = [...new Set(lits.filter((v) => v >= BASE && v < 0x0A000000 && !(v & 1) && !(v >= (dir & ~1) && v < fin) && !conocidos.has(v) && !ya.has(v)))];
          if (cand.length !== sin.length) continue;
          sin.forEach((k, i) => {
            const dest = faltan.has(k) ? hallados : propios;
            if (dest[k] && dest[k] !== cand[i]) conflictos.push(`${k}: 0x${dest[k].toString(16)} o 0x${cand[i].toString(16)}`);
            dest[k] = cand[i];
            // un dato propio en la ROM que apunta a gráficos sin ubicar: se leen sus punteros
            if (dest === propios) {
              const s2 = gen.simbolos.get(k);
              for (const rr of s2.img?.reubicar ?? []) if (faltan.has(rr.clave) && !hallados[rr.clave]) hallados[rr.clave] = (rom.readUInt32LE(cand[i] - BASE + rr.off) - rr.add) >>> 0;
            }
          });
          hecho = true;
          break;
        }
        if (hecho) break;
      }
    }
  }
  pokeBalls({ fuente, rom, faltan, hallados });
  const informe = Object.entries(hallados).map(([k, v]) => `${k} = 0x${v.toString(16)} (${contenido(rom, v)})`);
  const sinHallar = [...faltan].filter((k) => !hallados[k]);
  return { hallados, informe, sinHallar, conflictos, deducidas };
}

if (process.argv[1]?.endsWith('simbolosRom.mjs')) {
  const [fuente, mapaRuta, romRuta, salida] = process.argv.slice(2);
  if (!salida) { console.error('uso: node simbolosRom.mjs <fuente> <mapa.json> <rom> <simbolos-rom.json>'); process.exit(1); }
  const mapa = JSON.parse(fs.readFileSync(mapaRuta, 'utf8'));
  const rom = fs.readFileSync(romRuta);
  const extras = fs.existsSync(salida) ? JSON.parse(fs.readFileSync(salida, 'utf8')) : {};
  const r = resolver({ fuente, mapa, rom, extras });
  for (const l of r.informe) console.log(l);
  if (r.conflictos.length) console.log('conflictos:', r.conflictos);
  console.log(`funciones deducidas por sus llamadas: ${r.deducidas.size}`);
  console.log(`sin ubicar (${r.sinHallar.length}): ${r.sinHallar.join(' ')}`);
  for (const [k, v] of Object.entries(r.hallados)) extras[k] = v.toString(16).toUpperCase();
  fs.writeFileSync(salida, JSON.stringify(extras, null, 1));
}
