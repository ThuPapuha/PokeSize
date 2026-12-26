// Empareja los guiones de animación de la ROM con los del código fuente de pokeemerald-expansion
// para saber qué plantilla, rutina de sprite y tarea es cada dirección de la ROM.
// Uso: node mapear.mjs <rom.gba> <carpeta-fuente> <salida.json>
import fs from 'node:fs';
import path from 'node:path';
import { Rom, BASE } from '../rom.mjs';

const [rutaRom, FUENTE, salida] = process.argv.slice(2);
const rom = new Rom(fs.readFileSync(rutaRom));
const o = (d) => d - BASE;
// tablas de LaunchBattleAnimation de Quetzal (0x80F40C0): movimientos (937: hasta los Dinamax), estados,
// generales y especiales. Quetzal tiene 10 estados y 60 generales; 1.13.2, 9 y 54.
const TABLA_ROM = 0x847F940, N_ROM = 937;
const TABLAS_EXTRA = [
  { clave: 'estado', dir: 0x84807E4, n: 10, tabla: 'sBattleAnims_StatusConditions' },
  { clave: 'general', dir: 0x848080C, n: 60, tabla: 'sBattleAnims_General' },
  { clave: 'especial', dir: 0x84808FC, n: 8, tabla: 'sBattleAnims_Special' },
];

// ------------------------------------------------------------------ macros
const inc = fs.readFileSync(path.join(FUENTE, 'asm/macros/battle_anim_script.inc'), 'utf8');
const macros = new Map(); // nombre -> { params, cuerpo: [líneas] }
{
  let actual = null;
  for (const linea0 of inc.split('\n')) {
    const linea = linea0.replace(/(^|\s)@.*$/, '').trim();
    let m;
    if ((m = linea.match(/^\.macro\s+(\w+)\s*(.*)$/))) {
      const params = m[2].split(',').map((p) => p.trim().split(':')[0]).filter(Boolean);
      actual = { nombre: m[1], params, cuerpo: [] };
      macros.set(m[1], actual);
    } else if (linea === '.endm') actual = null;
    else if (actual && linea) actual.cuerpo.push(linea);
  }
}
// forma en bytes de cada macro básica: opcode + campos
const formas = new Map(); // nombre -> { op, campos: [{ tam, param, vararg }] }
const porOp = new Map();
for (const [nombre, m] of macros) {
  if (!m.cuerpo[0]?.startsWith('.byte')) continue;
  const campos = [];
  let op = null, enElse = false, enIf = false;
  for (const l of m.cuerpo) {
    if (l.startsWith('.if')) { enIf = true; continue; }
    if (l.startsWith('.else')) { enElse = true; continue; }
    if (l.startsWith('.endif')) { enIf = enElse = false; continue; }
    if (enElse) continue;
    const d = l.match(/^\.(byte|2byte|4byte)\s+(.*)$/);
    if (!d) continue;
    const tam = d[1] === 'byte' ? 1 : d[1] === '2byte' ? 2 : 4;
    if (op === null) { op = Number(d[2]); continue; }
    if (/\.L[\w\\@]+_2\s*-\s*\.L/.test(d[2])) { campos.push({ tam, cuenta: true }); continue; }
    if (/\\argv/.test(d[2])) { campos.push({ tam: 2, vararg: true }); continue; }
    const p = d[2].match(/\\(\w+)/);
    campos.push({ tam, param: p ? p[1] : null });
  }
  formas.set(nombre, { op, campos, params: m.params });
  porOp.set(op, nombre);
}

// ------------------------------------------------------------------ guiones de la fuente
const s = fs.readFileSync(path.join(FUENTE, 'data/battle_anim_scripts.s'), 'utf8');
const cmds = []; // { macro, args: [] , linea }
const etiquetas = new Map();
const tablaFuente = [];
{
  let enTabla = false, saltando = false;
  const lineas = s.split('\n');
  for (let n = 0; n < lineas.length; n++) {
    const linea = lineas[n].replace(/(^|\s)@.*$/, '').replace(/\/\/.*$/, '').trim();
    if (!linea || linea.startsWith('#')) continue;
    if (/^\.if\b/.test(linea)) continue; // se toma la rama del .if (configuración moderna)
    if (/^\.else\b/.test(linea)) { saltando = true; continue; }
    if (/^\.endif\b/.test(linea)) { saltando = false; continue; }
    if (saltando) continue;
    const et = linea.match(/^(\w+)::?$/);
    if (et) { etiquetas.set(et[1], cmds.length); enTabla = et[1] === 'gBattleAnims_Moves'; continue; }
    if (enTabla) { const t = linea.match(/^\.4byte\s+(\w+)/); if (t) { tablaFuente.push(t[1]); continue; } }
    if (linea.startsWith('.')) { enTabla = enTabla && linea.startsWith('.4byte'); continue; }
    const m = linea.match(/^(\w+)\s*(.*)$/);
    if (!m || !macros.has(m[1])) continue;
    const args = m[2] ? m[2].split(',').map((a) => a.trim()) : [];
    expandir(m[1], args, n + 1);
  }
}
// versiones nuevas: ya no hay tabla en el .s; se arma con los números de include/constants/moves.h
if (!tablaFuente.length) {
  const h = fs.readFileSync(path.join(FUENTE, 'include/constants/moves.h'), 'utf8');
  const defs = new Map();
  for (const m of h.matchAll(/^#define\s+(\w+)\s+(.+?)\s*(?:\/\/.*)?$/gm)) defs.set(m[1], m[2]);
  const valor = (nombre, prof = 0) => {
    if (prof > 20 || !defs.has(nombre)) return NaN;
    const expr = defs.get(nombre).replace(/[A-Za-z_]\w*/g, (k) => String(valor(k, prof + 1)));
    if (!/^[\d\s+\-()]+$/.test(expr)) return NaN;
    return Function(`return (${expr})`)();
  };
  const porValor = new Map();
  for (const k of defs.keys()) {
    if (!k.startsWith('MOVE_') || /^MOVES?_COUNT|^MOVE_UNAVAILABLE|^MOVE_DEFAULT/.test(k)) continue;
    const v = valor(k);
    if (Number.isInteger(v) && !porValor.has(v)) porValor.set(v, k);
  }
  // 1.10+: cada movimiento dice su guion en src/data/moves_info.h (.battleAnimScript)
  const info = path.join(FUENTE, 'src/data/moves_info.h');
  const guionDe = new Map();
  if (fs.existsSync(info)) {
    let actual = null;
    for (const linea of fs.readFileSync(info, 'utf8').split('\n')) {
      const m = linea.match(/^\s*\[(MOVE_\w+)\]\s*=/);
      if (m) actual = m[1];
      const g = linea.match(/\.battleAnimScript\s*=\s*(\w+)/);
      if (g && actual) guionDe.set(actual, g[1]);
    }
  }
  for (let i = 0; i < 936; i++) {
    const k = porValor.get(i);
    tablaFuente.push(k && guionDe.has(k) ? guionDe.get(k) : k ? `Move_${k.slice(5)}` : 'Move_NONE');
  }
}
function expandir(nombre, args, linea) {
  if (formas.has(nombre)) { cmds.push({ macro: nombre, args, linea }); return; }
  const m = macros.get(nombre);
  const sust = (t) => t.replace(/\\(\w+)/g, (_, p) => {
    const i = m.params.indexOf(p);
    if (p === 'argv') return args.slice(m.params.length - 1).join(', ');
    return i >= 0 ? (args[i] ?? '') : '';
  });
  for (const l of m.cuerpo) {
    const x = sust(l).match(/^(\w+)\s*(.*)$/);
    if (x && macros.has(x[1])) expandir(x[1], x[2] ? x[2].split(',').map((a) => a.trim()) : [], linea);
  }
}

// ------------------------------------------------------------------ guiones de la ROM
function leerRom(dir) {
  let p = o(dir);
  const op = rom.u8(p);
  const nombre = porOp.get(op);
  if (!nombre) return null;
  const f = formas.get(nombre);
  p++;
  const valores = {};
  let cuenta = 0;
  const va = [];
  for (const c of f.campos) {
    if (c.cuenta) { cuenta = rom.u8(p); p += 1; continue; }
    if (c.vararg) { for (let i = 0; i < cuenta; i++) va.push(rom.s16(p + i * 2)); p += cuenta * 2; continue; }
    const v = c.tam === 1 ? rom.u8(p) : c.tam === 2 ? rom.u16(p) : rom.u32(p);
    p += c.tam;
    if (c.param) valores[c.param] = v;
  }
  return { nombre, valores, va, sig: p - o(dir) };
}

// ------------------------------------------------------------------ emparejar
const PLANTILLA = new Set(['createsprite', 'createspriteontargets', 'createspriteontargets_onpos']);
const TAREA = new Set(['createvisualtask', 'createvisualtaskontargets', 'createsoundtask']);
const SALTOS = { call: ['ptr'], goto: ['ptr'], choosetwoturnanim: ['ptr1', 'ptr2'], jumpifmoveturn: ['ptr'], jumpargeq: ['ptr'], jumpifcontest: ['ptr'], jumpifmovetypeequal: ['jumpInstr'] };
const FIN = new Set(['end', 'return', 'goto', 'choosetwoturnanim']);
const votos = { plantillas: new Map(), tareas: new Map(), rutinas: new Map() };
const votar = (mapa, k, v) => { if (!mapa.has(k)) mapa.set(k, new Map()); const m = mapa.get(k); m.set(v, (m.get(v) || 0) + 1); };
const hechos = new Set();
const desajustes = [];
// constantes de la fuente (etiquetas de gráficos y sonidos) para comparar números
const defs = new Map();
for (const f of ['include/constants/battle_anim.h', 'include/constants/songs.h', 'include/constants/battle_anim.h']) {
  const ruta = path.join(FUENTE, f);
  if (!fs.existsSync(ruta)) continue;
  const t = fs.readFileSync(ruta, 'utf8');
  for (const m of t.matchAll(/^#define\s+(\w+)\s+(.+?)\s*(?:\/\/.*)?$/gm)) defs.set(m[1], m[2]);
  // enums simples: NOMBRE = valor, o consecutivos
  for (const e of t.matchAll(/enum\s*\w*\s*\{([\s\S]*?)\}/g)) {
    let sig = 0;
    for (const parte of e[1].replace(/\/\/.*$/gm, '').split(',')) {
      const m = parte.trim().match(/^(\w+)(?:\s*=\s*(.+))?$/);
      if (!m) continue;
      if (m[2] !== undefined) { defs.set(m[1], m[2]); sig = null; } else defs.set(m[1], sig === null ? `(${[...defs.keys()].at(-2)}) + 1` : String(sig));
      if (sig !== null) sig++;
    }
  }
}
const cacheConst = new Map();
function constante(expr, prof = 0) {
  if (prof > 30) return NaN;
  expr = String(expr).trim();
  if (/^-?(0x[\da-f]+|\d+)$/i.test(expr)) return Number(expr);
  if (cacheConst.has(expr)) return cacheConst.get(expr);
  const t = expr.replace(/[A-Za-z_]\w*/g, (k) => (defs.has(k) ? `(${constante(defs.get(k), prof + 1)})` : 'NaN'));
  let v = NaN;
  if (/^[\d\s+\-*()<>|&xa-fA-FNa]+$/.test(t)) { try { v = Function(`return (${t})`)(); } catch { v = NaN; } }
  cacheConst.set(expr, v);
  return v;
}
const NUMERICOS = { loadspritegfx: 'tag', unloadspritegfx: 'tag', playsewithpan: 'se', playse: 'se', loopsewithpan: 'se', panse: 'se', delay: 'frames', waitplaysewithpan: 'se' };
function linealRom(dir) {
  const l = [];
  for (let n = 0; n < 400; n++) {
    const r = leerRom(dir);
    if (!r) break;
    const k = NUMERICOS[r.nombre];
    l.push({ r, dir, tok: r.nombre, num: k ? r.valores[k] : undefined });
    if (FIN.has(r.nombre)) break;
    dir += r.sig;
  }
  return l;
}
const cacheFuente = new Map();
function linealFuente(idx) {
  if (cacheFuente.has(idx)) return cacheFuente.get(idx);
  const l = [];
  for (let n = 0; n < 400 && cmds[idx + n]; n++) {
    const c = cmds[idx + n];
    const f = formas.get(c.macro);
    const k = NUMERICOS[c.macro];
    l.push({ c, tok: c.macro, num: k ? constante(c.args[f.params.indexOf(k)]) : undefined });
    if (FIN.has(c.macro)) break;
  }
  cacheFuente.set(idx, l);
  return l;
}
// alineación tipo "diff" (LCS): igual macro = 1 punto, igual número también = 2
function alinear(a, b) {
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  const peso = (x, y) => (x.tok !== y.tok ? 0 : x.num !== undefined && x.num === y.num ? 2 : 1);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    const w = peso(a[i], b[j]);
    dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1], w ? dp[i + 1][j + 1] + w : 0);
  }
  const pares = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    const w = peso(a[i], b[j]);
    if (w && dp[i][j] === dp[i + 1][j + 1] + w) { pares.push([a[i], b[j]]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  const tope = (l) => l.reduce((s, x) => s + (x.num !== undefined ? 2 : 1), 0);
  return { pares, parecido: dp[0][0] / Math.max(tope(a), tope(b), 1) };
}
const parecidos = new Map();
function emparejar(dir, idx, origen) {
  const clave = `${dir}|${idx}`;
  if (hechos.has(clave)) return 1;
  hechos.add(clave);
  const { pares, parecido } = alinear(linealRom(dir), linealFuente(idx));
  if (parecido < 1) desajustes.push({ origen, dir: dir.toString(16), parecido: +parecido.toFixed(2) });
  if (parecido < 0.6) return parecido; // muy distinto: no se fía de este emparejamiento
  for (const [x, y] of pares) {
    const r = x.r, c = y.c, f = formas.get(c.macro);
    const arg = (param) => c.args[f.params.indexOf(param)];
    if (PLANTILLA.has(c.macro)) votar(votos.plantillas, r.valores.template, arg('template'));
    if (TAREA.has(c.macro)) votar(votos.tareas, r.valores.addr, arg('addr'));
    for (const p of SALTOS[c.macro] || []) {
      const destino = r.valores[p], et = arg(p);
      if (etiquetas.has(et) && rom.esPtr(destino)) { votar(votos.rutinas, destino, et); emparejar(destino, etiquetas.get(et), origen); }
    }
  }
  return parecido;
}
const N = Math.min(N_ROM, tablaFuente.length);
const reasignados = [];
// todos los guiones de movimientos de la fuente (algunos no están en la tabla porque su .battleAnimScript es una expresión)
const inicios = [...new Set([...tablaFuente, ...[...etiquetas.keys()].filter((e) => /^(gBattleAnimMove_|Move_)/.test(e))])].filter((e) => etiquetas.has(e));
for (let i = 0; i < N_ROM; i++) {
  const dir = rom.u32(o(TABLA_ROM) + i * 4);
  const et = i < N ? tablaFuente[i] : null;
  let p = 0;
  if (et && etiquetas.has(et)) {
    const { parecido } = alinear(linealRom(dir), linealFuente(etiquetas.get(et)));
    p = parecido;
  }
  let mejor = et;
  if (p < 0.8) {
    // buscar el guion más parecido de toda la fuente
    const a = linealRom(dir);
    let q0 = p, e0 = et;
    for (const e of inicios) {
      const q = alinear(a, linealFuente(etiquetas.get(e))).parecido;
      if (q > q0) { q0 = q; e0 = e; }
    }
    if (e0 !== et && q0 >= 0.7 && q0 > p + 0.1) { reasignados.push({ i, antes: et, ahora: e0, parecido: +q0.toFixed(2), tenia: +p.toFixed(2) }); p = q0; mejor = e0; }
  }
  parecidos.set(i, p);
  if (mejor && p >= 0.6) { votar(votos.rutinas, dir, mejor); emparejar(dir, etiquetas.get(mejor), mejor); }
}

// animaciones de estado, generales y especiales: primero el guion del mismo índice en la fuente; si no se
// parece, el más parecido de todos (Quetzal agrega y reordena algunos)
const generales = {};
{
  const fuenteC = fs.readFileSync(path.join(FUENTE, 'src/battle_anim.c'), 'utf8');
  const candidatos = [...etiquetas.keys()].filter((e) => /^(gBattleAnim(General|Status|Special|Move)_|Move_)/.test(e));
  for (const t of TABLAS_EXTRA) {
    const cuerpo = fuenteC.match(new RegExp(`${t.tabla}\\[\\w+\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`))?.[1] ?? '';
    const orden = [...cuerpo.matchAll(/=\s*(\w+)/g)].map((m) => m[1]);
    generales[t.clave] = [];
    for (let i = 0; i < t.n; i++) {
      const dir = rom.u32(o(t.dir) + i * 4);
      const a = linealRom(dir);
      let mejor = etiquetas.has(orden[i]) ? orden[i] : null;
      let p = mejor ? alinear(a, linealFuente(etiquetas.get(mejor))).parecido : 0;
      if (p < 0.95) {
        for (const e of candidatos) {
          const q = alinear(a, linealFuente(etiquetas.get(e))).parecido;
          if (q > p + 0.02) { p = q; mejor = e; }
        }
      }
      generales[t.clave].push({ dir: dir.toString(16), guion: p >= 0.6 ? mejor : null, parecido: +p.toFixed(2) });
      if (mejor && p >= 0.6) { votar(votos.rutinas, dir, mejor); emparejar(dir, etiquetas.get(mejor), mejor); }
    }
  }
}

// ------------------------------------------------------------------ plantillas -> rutina (del C)
const plantillasC = new Map();
const tareasC = new Set();
for (const f of fs.readdirSync(path.join(FUENTE, 'src'))) {
  if (!f.endsWith('.c')) continue;
  const t = fs.readFileSync(path.join(FUENTE, 'src', f), 'utf8');
  for (const m of t.matchAll(/const\s+struct\s+SpriteTemplate\s+(\w+)\s*=\s*\{([\s\S]*?)\};/g)) {
    const cb = m[2].match(/\.callback\s*=\s*(\w+)/);
    plantillasC.set(m[1], { cb: cb?.[1] ?? null, archivo: f });
  }
}
const elegido = (m) => [...m].sort((a, b) => b[1] - a[1])[0][0];
const resultado = { plantillas: {}, callbacks: {}, tareas: {}, rutinas: {}, generales, conflictos: [], desajustes, reasignados, parecidos: Object.fromEntries(parecidos) };
const votosCb = new Map();
for (const [ptr, m] of votos.plantillas) {
  const nombre = elegido(m);
  if (m.size > 1) resultado.conflictos.push({ plantilla: ptr.toString(16), opciones: Object.fromEntries(m) });
  resultado.plantillas[ptr.toString(16)] = nombre;
  if (!rom.esPtr(ptr)) continue;
  const cbRom = rom.u32(o(ptr) + 20);
  const cbFuente = plantillasC.get(nombre)?.cb;
  if (cbFuente) votar(votosCb, cbRom, cbFuente);
}
for (const [dir, m] of votosCb) {
  if (m.size > 1) resultado.conflictos.push({ callback: dir.toString(16), opciones: Object.fromEntries(m) });
  resultado.callbacks[dir.toString(16)] = elegido(m);
}
for (const [dir, m] of votos.tareas) {
  if (m.size > 1) resultado.conflictos.push({ tarea: dir.toString(16), opciones: Object.fromEntries(m) });
  resultado.tareas[dir.toString(16)] = elegido(m);
}
for (const [dir, m] of votos.rutinas) resultado.rutinas[dir.toString(16)] = elegido(m);
// identificaciones hechas a mano (ver mapa-manual.json)
{
  const manual = JSON.parse(fs.readFileSync(new URL('./mapa-manual.json', import.meta.url), 'utf8'));
  for (const k of ['callbacks', 'tareas']) Object.assign(resultado[k], manual[k] ?? {});
}
fs.writeFileSync(salida, JSON.stringify(resultado, null, 1));

// resumen: qué tanto de lo que usa la ROM quedó identificado
const usadasPlantillas = new Set(), usadasTareas = new Set();
{
  const vistos = new Set();
  const pend = [];
  for (let i = 0; i < N_ROM; i++) pend.push(rom.u32(o(TABLA_ROM) + i * 4));
  for (const t of TABLAS_EXTRA) for (let i = 0; i < t.n; i++) pend.push(rom.u32(o(t.dir) + i * 4));
  while (pend.length) {
    let dir = pend.pop();
    if (!rom.esPtr(dir) || vistos.has(dir)) continue;
    vistos.add(dir);
    for (let n = 0; n < 800; n++) {
      const r = leerRom(dir);
      if (!r) break;
      if (PLANTILLA.has(r.nombre)) usadasPlantillas.add(r.valores.template);
      if (TAREA.has(r.nombre)) usadasTareas.add(r.valores.addr);
      for (const p of SALTOS[r.nombre] || []) pend.push(r.valores[p]);
      if (FIN.has(r.nombre)) break;
      dir += r.sig;
    }
  }
}
const cbsUsados = new Set([...usadasPlantillas].filter((p) => rom.esPtr(p)).map((p) => rom.u32(o(p) + 20)));
const cuenta = (set, mapa) => [...set].filter((k) => mapa[k.toString(16)]).length;
console.log(`tabla fuente: ${tablaFuente.length} entradas; comandos fuente: ${cmds.length}; macros con forma: ${formas.size}`);
console.log(`plantillas: ${cuenta(usadasPlantillas, resultado.plantillas)}/${usadasPlantillas.size}`);
console.log(`rutinas de sprite: ${cuenta(cbsUsados, resultado.callbacks)}/${cbsUsados.size}`);
console.log(`tareas: ${cuenta(usadasTareas, resultado.tareas)}/${usadasTareas.size}`);
console.log(`conflictos: ${resultado.conflictos.length}; desajustes: ${desajustes.length}`);

if (process.env.DEPURAR) {
  // DEPURAR=<nombre del guion> o DEPURAR=<número de movimiento en la ROM>
  const numerico = /^\d+$/.test(process.env.DEPURAR);
  const i = numerico ? Number(process.env.DEPURAR) : tablaFuente.indexOf(process.env.DEPURAR);
  let dir = rom.u32(o(TABLA_ROM) + i * 4), idx = etiquetas.get(numerico ? tablaFuente[i] : process.env.DEPURAR);
  console.log(`movimiento ${i}: ROM 0x${dir.toString(16)}, fuente ${tablaFuente[i]}`);
  console.log('formas createsprite', JSON.stringify(formas.get('createsprite')), JSON.stringify(formas.get('loadspritegfx')));
  for (let n = 0; n < 40; n++) {
    const r = leerRom(dir);
    console.log(dir.toString(16), r?.nombre, JSON.stringify(r?.valores), r?.va?.join(','), ' | ', cmds[idx + n]?.macro, cmds[idx + n]?.args.join(','));
    if (!r) break;
    dir += r.sig;
  }
}
{
  const ps = [...parecidos.values()];
  const tramo = (a, b) => ps.filter((p) => p >= a && p < b).length;
  console.log(`guiones de la ROM por parecido con la fuente: idénticos ${ps.filter((p) => p >= 1).length}, 0.9+ ${tramo(0.9, 1)}, 0.7-0.9 ${tramo(0.7, 0.9)}, 0.5-0.7 ${tramo(0.5, 0.7)}, <0.5 ${tramo(0, 0.5)}`);
  for (const [k, l] of Object.entries(generales)) console.log(`${k}: ${l.map((g, i) => `${i}:${g.guion?.replace(/^gBattleAnim(General|Status|Special)_/, '') ?? '?'}(${g.parecido})`).join(' ')}`);
  console.log(`reasignados a otro guion: ${reasignados.length}`, reasignados.slice(0, 12).map((r) => `${r.i}:${r.antes}->${r.ahora}(${r.parecido})`).join(' '));
}
