// La línea del tiempo de una región: recorre en orden la historia (historia/<región>.json) corriendo en la ROM los
// guiones de sus escenas (historia/<región>-cinematicas.json) con las variables y banderas que cada una va dejando,
// como si alguien la jugara de principio a fin. Así se sabe, en cada momento, quién está en cada mapa, dónde y qué
// dice (lo usa herramientas/gente.mjs), y de paso se comprueba que las escenas van en el orden de la ROM.
// La ROM solo se lee: los guiones se trazan (trazar, en cinematicas.mjs), no se ejecuta nada.
//
// Una escena suelta va detrás de su `desde`; con `linea: "liga"` va detrás de ese paso aunque se pueda ver antes (las ISLAS
// SETE: se puede ir al ganar la séptima medalla, pero quien no va tiene que verlas como siempre).
//
// Lo que la ROM hace en un paso que aquí es solo texto se dice en `momentos` de historia/<región>-cinematicas.json:
//   { "<paso>" (o "e:<escena suelta>"): [ { mapa, guion, en?, respuestas?, vars? }, { pon: { "511a": 5 }, banderas: [8611], quita: [8610] } ] }
//
//   node herramientas/linea.mjs <rom.gba> <región> [--mapa 37.58]     lo que cambia en cada paso (o quién hay en un mapa)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rom } from './rom.mjs';
import { buscarGrupos, leerMapa } from './mapas.mjs';
import { banderasIniciales } from './guiones.mjs';
import { trazar, buscarGuion } from './cinematicas.mjs';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// La gente escondida al empezar en Kanto y Johto no la pone un guion, sino una función del juego (0x082B4744): estas son
// sus banderas y variables.
const EMPIEZA = {
  kanto: {
    vars: { 0x513D: 500 },
    banderas: [8610, 8611, 8570, 8614, 8616, 8591, 8651, 8574, 8653, 8663, 8629, 8625, 8609, 8579, 8578, 8575, 8577, 8576, 8600, 8631, 8632, 8633,
      8630, 8660, 8659, 8662, 8658, 8661, 8602, 8655, 8587, 8582, 8622, 8621, 8649, 8580, 8599, 8597, 8594, 8598, 8595, 8592, 8596, 8593, 8618,
      8583, 8584, 8585, 8628, 8773,
      11837, 11838], // (MAGNO y AQUILES: hasta que eres campeón)
  },
  johto: {
    vars: { 0x502D: 1, 0x500E: 1, 0x5010: 1 },
    banderas: [4213, 4219, 4221, 4223, 4308, 4193, 4119, 4121, 4124, 4126, 4128, 4199, 4455, 4453, 4452, 4454, 4134, 4225, 4235, 4229, 4230, 4233,
      4243, 4244, 4239, 4240, 4241, 4242, 4145, 4146, 4237, 4149, 4150, 4151, 4247, 4154, 4251, 4252, 4261, 4263, 4264, 4280, 4116, 4115, 4269,
      4276, 4309, 4278, 4277, 4285, 4173, 4175, 4176, 4287, 4295, 4299, 4302, 4303, 4304, 4305, 4182, 4183, 4184, 4185, 4313, 4314, 4315, 4538,
      4884, 4885], // (MAGNO y AQUILES, aquí también)
  },
};

const VAR_GRAFICO = { kanto: 0x513E }; // los gráficos 240 a 255 los dice una variable: en Hoenn y Johto desde VAR_OBJ_GFX_ID_0 (0x4010)
const ENTRENADOR = 0x500; // las banderas de a quién le ganaste

// Los object events de un mapa tal como vienen: [{ i, g, x, y, e, mov, rangos, tipo, vista, guion, bandera }]
export function leerEventos(rom, m) {
  const o = m.eventos, n = rom.u8(o), p = n ? rom.u32(o + 4) : 0, r = [];
  for (let k = 0; k < n && rom.esPtr(p); k++) {
    const q = rom.off(p) + k * 24;
    r.push({
      k, i: rom.u8(q), g: rom.u16(q + 2), x: rom.s16(q + 4), y: rom.s16(q + 6), e: rom.u8(q + 8), mov: rom.u8(q + 9), rangos: rom.u8(q + 10),
      tipo: rom.u16(q + 12), vista: rom.u16(q + 14), guion: rom.u32(q + 16), bandera: rom.u16(q + 20),
    });
  }
  return r;
}

export class Linea {
  constructor(rom, grupos, region) {
    this.rom = rom;
    this.grupos = grupos;
    this.region = region;
    const e = EMPIEZA[region];
    this.vars = new Map(Object.entries(e?.vars ?? {}).map(([k, v]) => [Number(k), v]));
    this.banderas = new Set(e?.banderas ?? banderasIniciales(rom));
    this.mapas = new Map();
  }

  copia() {
    const c = Object.create(Linea.prototype);
    return Object.assign(c, this, { vars: new Map(this.vars), banderas: new Set(this.banderas) });
  }

  mapa(id) {
    if (!this.mapas.has(id)) {
      const m = leerMapa(this.rom, this.grupos, ...id.split('.').map(Number));
      this.mapas.set(id, { m, eventos: leerEventos(this.rom, m) });
    }
    return this.mapas.get(id);
  }

  // Al entrar a un mapa: se olvida lo temporal y corren su guion de entrada (tipo 3) y el de cargarlo (1). Devuelve dónde deja a cada quien:
  // Map(número -> { x?, y?, mov? })
  entrar(id) {
    for (const k of [...this.vars.keys()]) if ((k >= 0x4000 && k < 0x4010) || k >= 0x8000) this.vars.delete(k);
    for (const b of [...this.banderas]) if (b < 0x20) this.banderas.delete(b);
    const donde = new Map(), de = (n) => { if (!donde.has(n)) donde.set(n, {}); return donde.get(n); };
    for (const tipo of [3, 1]) {
      const p = buscarGuion(this.rom, this.grupos, id, `mapa:${tipo}`);
      if (p) for (const [op, a, b, c] of trazar(this.rom, p, { vars: this.vars, banderas: this.banderas }).ops) {
        if (op === 'fija') Object.assign(de(a), { x: b, y: c });
        else if (op === 'mov') de(a).mov = b;
        else if (op === '-') this.esconder(id, a);
      }
    }
    return donde;
  }

  // removeobject deja puesta la bandera de ese personaje: ya no vuelve
  esconder(id, i) {
    const b = this.mapa(id).eventos.find((q) => q.i === i)?.bandera;
    if (b) this.banderas.add(b);
  }

  // Corre un guion del mapa y deja las variables y banderas como quedan. Devuelve sus ops.
  correr(id, guion, { jugador = null, respuestas = [], vars = {}, genero = 0, entrar = true, tiene = null } = {}) {
    if (entrar) this.entrar(id);
    const p = typeof guion === 'number' ? guion : buscarGuion(this.rom, this.grupos, id, guion);
    if (!p) return { ops: [], avisos: [`no encontré ${guion} en ${id}`] };
    for (const [k, v] of Object.entries(vars)) this.vars.set(parseInt(k, 16), v);
    const r = trazar(this.rom, p, { vars: this.vars, banderas: this.banderas, respuestas, genero, jugador, tiene });
    for (const [op, a, b] of r.ops) { // en su orden: quien se va puede volver después en el mismo guion
      if (op === '-') this.esconder(id, a);
      if (op === 'ban') { if (b) this.banderas.add(a); else this.banderas.delete(a); }
      if (op === 'pelea') this.banderas.add(ENTRENADOR + a); // le ganaste
    }
    return r;
  }

  // Una escena del archivo de cinemáticas: { mapa, guion, en, si, vars, banderas, respuestas }
  escena(esc) {
    const avisos = [], en = esc.en?.[0], quien = /^npc:(\d+)$/.exec(esc.guion)?.[1];
    this.entrar(esc.mapa);
    const pide = /^mapa:2:([0-9a-f]+)=(\d+)$/.exec(esc.guion) ?? /^([0-9a-f]+)=(\d+)$/.exec(esc.si ?? '');
    if (pide) {
      const k = parseInt(pide[1], 16), v = Number(pide[2]), tengo = this.vars.get(k) ?? 0;
      if (tengo !== v && !(k >= 0x4000 && k < 0x4010)) { avisos.push(`pide ${pide[1]}=${v} y vale ${tengo}`); this.vars.set(k, v); }
    }
    for (const b of esc.banderas ?? []) this.banderas.add(b);
    const ev = quien && this.mapa(esc.mapa).eventos.find((q) => q.i === Number(quien));
    if (ev?.bandera && this.banderas.has(ev.bandera) && !esc.pon?.[quien]) avisos.push(`el personaje ${quien} todavía no está (bandera ${ev.bandera})`);
    const guion = esc.guion === 'cas' ? `cas:${en[0]},${en[1]}${esc.si ? `:${esc.si}` : ''}` : esc.guion;
    const jugador = en ? { x: en[0], y: en[1], dir: en[2] ?? 2 } : ev ? { x: ev.x, y: ev.y + 1, dir: 2 } : null;
    const r = this.correr(esc.mapa, guion, { jugador, respuestas: esc.respuestas, vars: esc.vars, genero: esc.genero ?? 0, entrar: false, tiene: esc.tiene ? new Set(esc.tiene) : null });
    return { ...r, avisos: [...avisos, ...r.avisos] };
  }

  // Quién hay en un mapa ahora mismo: cada object event con dónde está, su gráfico y si se ve
  gente(id) {
    const c = this.copia(), donde = c.entrar(id);
    return this.mapa(id).eventos.map((q) => ({
      ...q, ...donde.get(q.i), g: q.g >= 240 && q.g < 256 ? c.vars.get((VAR_GRAFICO[this.region] ?? 0x4010) + q.g - 240) ?? q.g : q.g,
      seVe: !(q.bandera && c.banderas.has(q.bandera)), estado: c,
    }));
  }
}

const lista = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []);

// Las escenas sueltas que se pueden ver antes de su sitio en la línea, con todo lo que les sigue: "e:<id>" -> ese paso
export function adelantables(escenas = []) {
  const r = new Map(), id = (e) => `e:${e.grupo ?? e.id}`, de = (e) => e.linea ?? e.desde ?? '';
  for (const e of escenas) if (e.linea && !e.linea.includes(':')) r.set(id(e), e.linea);
  for (let hay = r.size; hay;) {
    const antes = r.size;
    for (const e of escenas) if (!r.has(id(e)) && r.has(de(e))) r.set(id(e), r.get(de(e)));
    hay = r.size > antes;
  }
  return r;
}
const base = (ref) => ref.split('#')[0];

// Recorre la historia de una región. Devuelve [{ id, cap, linea (cómo queda todo), cambios, avisos }]: el primero ('') es
// el principio y luego uno por paso y, detrás del suyo (`desde`), uno por cada escena suelta que se ve una vez ("e:<id>", o
// "e:<grupo>" si son varias que valen por una). historia, cine: los JSON; lideres: { n: [mapa, entrenador] }
export function recorrerHistoria(rom, grupos, region, historia, cine, lideres = {}) {
  const linea = new Linea(rom, grupos, region), momentos = [{ id: '', cap: -1, linea: linea.copia(), cambios: [], avisos: [] }];
  let avisos = [], cambios = [];
  const correr = (id, r) => {
    for (const o of r.ops) if (o[0] === 'var' || o[0] === 'ban') cambios.push(o[0] === 'var' ? `${o[1].toString(16)}=${o[2]}` : `${o[2] ? '+' : '-'}${o[1]}`);
    for (const a of r.avisos) avisos.push(`${id}: ${a}`);
  };
  const escenas = (refs) => {
    for (const id of new Set(refs.map(base))) {
      const esc = cine.escenas[id];
      if (esc) correr(id, linea.escena(esc)); else avisos.push(`no hay escena ${id}`);
    }
  };
  // lo que la ROM hace ahí y aquí no es una escena (`momentos`)
  const ademas = (id) => {
    for (const m of cine.momentos?.[id] ?? []) {
      if (m.guion) correr(m.guion, linea.escena(m));
      for (const [k, v] of Object.entries(m.pon ?? {})) { linea.vars.set(parseInt(k, 16), v); cambios.push(`${k}=${v}`); }
      for (const b of m.banderas ?? []) if (!m.guion) { linea.banderas.add(b); cambios.push(`+${b}`); }
      for (const b of m.quita ?? []) { linea.banderas.delete(b); cambios.push(`-${b}`); }
    }
  };
  const anotar = (id, cap) => { momentos.push({ id, cap, linea: linea.copia(), cambios, avisos }); avisos = []; cambios = []; };
  const vistas = new Set(), sueltas = (desde, cap) => {
    for (const e of historia.escenas ?? []) {
      const id = `e:${e.grupo ?? e.id}`;
      if (e.siempre || (e.linea ?? e.desde ?? '') !== desde || vistas.has(id)) continue;
      if (e.pide || lista(e.cine ?? e.id).some((k) => cine.escenas[base(k)]?.legendario)) continue; // un legendario no cambia la historia
      vistas.add(id);
      escenas(lista(e.cine ?? e.id));
      ademas(id);
      anotar(id, cap);
      sueltas(id, cap);
    }
  };
  sueltas('', -1);
  for (const cap of historia.capitulos) {
    for (const paso of cap.pasos) {
      escenas([...lista(paso.cine), ...lista(paso.tras)]);
      ademas(paso.id);
      const l = Number.isInteger(paso.gimnasio) ? lideres[paso.gimnasio] : null;
      if (l) {
        const [mapa, k] = l, quien = linea.gente(mapa).find((q) => rom.esPtr(q.guion) && trazar(rom, q.guion, { vars: new Map(linea.vars), banderas: new Set(linea.banderas) }).ops.some((o) => o[0] === 'pelea' && o[1] === k));
        if (quien) correr(`líder ${k}`, linea.correr(mapa, quien.guion)); else if (!linea.banderas.has(ENTRENADOR + k)) avisos.push(`no encontré al líder ${k} en ${mapa}`);
      }
      anotar(paso.id, cap.n);
      sueltas(paso.id, cap.n);
    }
  }
  return momentos;
}

export function cargarLinea(rom, grupos, region, dir = APP) {
  const leer = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const historia = leer(`historia/${region}.json`), cine = leer(`historia/${region}-cinematicas.json`), proyecto = leer(`proyectos/${region}.json`);
  const lideres = {};
  for (const e of proyecto.entrenadores) if (e.tipo === 'lider' && e.entrenadorRom) lideres[(e.requiere ?? 0) + 1] = [e.mapa, e.entrenadorRom];
  return { historia, cine, proyecto, momentos: recorrerHistoria(rom, grupos, region, historia, cine, lideres) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [ruta, region, op, mapa] = process.argv.slice(2);
  if (!ruta || !region) { console.error('uso: node herramientas/linea.mjs <rom.gba> <región> [--mapa 37.58]'); process.exit(1); }
  const rom = new Rom(fs.readFileSync(ruta)), { momentos } = cargarLinea(rom, buscarGrupos(rom), region);
  if (op === '--mapa') {
    let antes = '';
    for (const m of momentos) {
      const t = m.linea.gente(mapa).filter((q) => q.seVe).map((q) => `#${q.i} g${q.g} (${q.x},${q.y}) m${q.mov.toString(16)}`).join('  ');
      if (t !== antes) console.log(`${(m.id || 'al empezar').padEnd(16)} ${t}`);
      antes = t;
    }
  } else for (const m of momentos) if (m.id) console.log(`${String(m.cap).padStart(2)} ${m.id.padEnd(16)} ${m.cambios.join(' ')}${m.avisos.map((a) => `\n      !! ${a}`).join('')}`);
}
