// Los entrenadores de Kanto y Johto como los trae la ROM (que solo se lee): dónde están, qué ven, con qué equipo pelean y qué
// dicen al retarte, al perder y si les vuelves a hablar. Los escribe en proyectos/<región>.json en lugar de los de rutas y
// gimnasios que hubiera (herramientas/poblar.mjs los inventaba): quien ya estaba con el mismo entrenador de la ROM conserva su
// clave, así que quien ya le ganó lo sigue teniendo vencido. Los líderes y la liga se quedan con su equipo (herramientas/
// dificultad.mjs), en su sitio de la ROM y con sus palabras.
// Los que solo están en una parte de la historia (el TEAM ROCKET) llevan `desde` y `fin`, de la línea del tiempo (linea.mjs).
//
// Va después de herramientas/gente.mjs (que saca de los mapas a los que pelean):
//   node herramientas/entrenadoresRom.mjs <rom.gba> [--region kanto] [--datos <carpeta>] [--proyectos <carpeta>] [--ver]
// Hoenn se quedó con los suyos; para agregarle los de unos mapas nuevos (los demás no se tocan):
//   node herramientas/entrenadoresRom.mjs <rom.gba> --region hoenn --mapas 29.3,29.4
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rom } from './rom.mjs';
import { leerMensaje } from './guiones.mjs';
import { detalleMovimiento } from './npcs.mjs';
import { trazar, leerEntrenador, avisaDe, nombrar } from './cinematicas.mjs';
import { textosLimpios } from './hallazgos.mjs';
import { buscarGrupos, leerMapa } from './mapas.mjs';
import { recorrer } from './acertijos.mjs';
import { gentedeRegion, comoSeMueve, REGIONES_GENTE } from './gente.mjs';

const PELEA = 0x5C, VENCIDO = 0x500, ANTES_DE_PASAR = 285; // lo que cabe en una página del proyecto (servidor/proyectos.mjs)
const DOBLES = new Set([4, 6, 7, 8]);
const MALOS = /ROCKET/;
const MEDALLA = /¡?\{JUGADOR\}\s+(obtuvo|recibió|ha\s+ganado)\s+la\s+MEDALLA\s+[^!.]+[!.]\s*/; // (la medalla la anuncia el servidor)
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

// Los textos de la ROM en páginas: los párrafos juntos mientras quepan
export function paginas(textos) {
  const r = [];
  const partes = textos.flatMap((t) => t.split('\f')).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean)
    .flatMap((t) => (t.length <= ANTES_DE_PASAR ? [t] : t.split(/(?<=[.!?…]) /)));
  for (const p of partes) {
    if (r.length && r.at(-1).length + 1 + p.length <= ANTES_DE_PASAR) r[r.length - 1] += ` ${p}`; else r.push(p);
  }
  return r.slice(0, 6);
}

// Lo que dice: { reto, vencido, despues, faltan?, seVa (después de perder se marcha), premio? (lo que da al perder: { antes, da, luego }) }
function palabras(rom, p, t, momento, nombre) {
  const l = momento.linea.copia();
  l.entrar(p.mapa);
  const q = l.gente(p.mapa).find((x) => x.i === p.i), jugador = { x: t.x, y: t.y + 1, dir: 2 };
  const correr = (mas, pon = []) => trazar(rom, p.guion, { vars: new Map([...q.estado.vars, ...pon]), banderas: new Set([...q.estado.banderas, ...mas]), respuestas: [], jugador }).ops;
  const ops = correr([]), k = ops.findIndex((o) => o[0] === 'pelea'), [, , , pierde, faltan] = ops[k], tras = ops.slice(k + 1);
  const texto = (ptr) => (rom.esPtr(ptr) ? textosLimpios([['t', leerMensaje(rom, ptr)]], nombre) : []);
  // si le vuelves a hablar: con lo que su guion dejó apuntado
  const luego = correr([VENCIDO + t.id, ...tras.filter((o) => o[0] === 'ban' && o[2] === 1).map((o) => o[1])], tras.filter((o) => o[0] === 'var').map((o) => [o[1], o[2]]));
  const i = tras.findIndex((o) => o[0] === 'obj'), da = tras.filter((o) => o[0] === 'obj').map((o) => [o[1], o[2] || 1]);
  const sin = (l) => textosLimpios(l, nombre).filter((x) => !MEDALLA.test(x) && !da.some(([id]) => avisaDe(x, nombre('O', id))));
  return {
    reto: paginas(textosLimpios(ops.slice(0, k), nombre)), vencido: paginas(texto(pierde).map((x) => x.replace(MEDALLA, ''))), despues: paginas(textosLimpios(luego, nombre)),
    ...(faltan ? { faltan: paginas(texto(faltan))[0] } : {}), seVa: tras.some((o) => o[0] === '-' && o[1] === p.i),
    ...(i >= 0 ? { premio: { antes: paginas(sin(tras.slice(0, i))), da, luego: paginas(sin(tras.slice(i))) } } : {}),
  };
}

// Los de la región: { rutas: [entrenador], jefes: Map(entrenadorRom -> { mapa, x, y, dir, eventoRom, reto, vencido, despues, foto }), dudas }
export function leerEntrenadoresRom(rom, { personas, momentos, usados, historia, datos, nombre, fila, claves = new Map(), jefes = new Set(), enPuerta = () => false }) {
  const rutas = [], dudas = [], deJefes = new Map(), porId = new Map(), fin = momentos.length;
  const nombreDe = (k) => momentos[k].id;
  for (const p of personas) {
    const peleas = p.tramos.filter((t) => t.tipo === 'pelea' && (!usados.has(t.id) || jefes.has(t.id)));
    // el mismo entrenador en trechos seguidos es uno solo
    const l = [];
    for (const t of peleas) { const u = l.at(-1); if (u && u.b === t.a && u.id === t.id && u.x === t.x && u.y === t.y) u.b = t.b; else l.push({ ...t }); }
    for (const t of l) {
      const k = `${p.mapa}#${t.id}#${t.a}`;
      porId.set(k, [...(porId.get(k) ?? []), { p, t }]);
    }
  }
  const nombreEntero = (e) => { const n = e.nombre.replace('-', ' y '); return `${e.clase} ${n}`.trim().slice(0, 24); };
  for (const grupo of porId.values()) {
    const [{ p, t }, otro] = grupo, quien = `${p.mapa}#${p.i} (#${t.id})`, e = leerEntrenador(rom, t.id);
    if (!e) { dudas.push(`${quien}: no está en la tabla de entrenadores`); continue; }
    const d = palabras(rom, p, t, momentos[t.a], nombre);
    if (jefes.has(t.id)) {
      if (!deJefes.has(t.id)) deJefes.set(t.id, { mapa: p.mapa, x: t.x, y: t.y, dir: comoSeMueve(t.mov, p.rangos).dir, eventoRom: p.i, g: t.g, foto: e.foto, reto: d.reto, vencido: d.vencido, despues: d.despues, premio: d.premio });
      continue;
    }
    const equipo = e.equipo.filter((x) => datos.especie(x.especie)?.sel).map((x) => ({
      especie: x.especie, nivel: Math.max(1, Math.min(100, x.nivel)), movs: (x.movs ?? []).filter((m) => datos.mov(m) && datos.aprende[x.especie]?.has(m)),
    }));
    if (equipo.length < e.equipo.length) dudas.push(`${quien}: ${e.equipo.length - equipo.length} de su equipo no se pueden usar`);
    if (!equipo.length || fila(t.g) < 0) { dudas.push(`${quien}: sin equipo o sin sprite (gráfico ${t.g})`); continue; }
    const clave = claves.get(t.id) ?? `rom-${p.mapa.replace('.', '-')}-${p.i}`, mueve = { ...comoSeMueve(t.mov, p.rangos), ...detalleMovimiento(t.mov) };
    const doble = DOBLES.has(t.clase) && equipo.length > 1, pareja = doble && otro && otro.p.i !== p.i ? otro : null;
    if (grupo.length > 1 && !pareja) dudas.push(`${quien}: hay ${grupo.length} con el mismo entrenador y no es una pareja`);
    const dp = pareja ? palabras(rom, pareja.p, pareja.t, momentos[pareja.t.a], nombre) : null;
    rutas.push({
      clave, tipo: 'ruta', mapa: p.mapa, x: t.x, y: t.y, s: fila(t.g), g: t.g, ...mueve,
      ...(p.tipoE === 2 ? { alerta: true } : {}), vista: p.tipoE === 0 ? 0 : Math.min(8, Math.max(0, p.vista)),
      nombre: nombreEntero(e), estilo: MALOS.test(e.clase) ? 'malo' : 'entrenador', reto: d.reto, vencido: d.vencido, ...(d.despues.length ? { despues: d.despues } : {}),
      equipo, entrenadorRom: t.id, foto: e.foto, eventoRom: p.i,
      ...(t.a > 0 ? { desde: nombreDe(t.a) } : {}), ...(d.seVa ? { fin: `t:${clave}` } : t.b < fin ? { fin: nombreDe(t.b) } : {}),
      ...(d.premio && !pareja ? { premio: { ...d.premio, da: d.premio.da.map(([id, n]) => [datos.objetos[id].en, n]) } } : {}),
      ...(enPuerta(p.mapa, t.x, t.y) ? { enPuerta: true } : {}), // (el que tapa una escalera hasta que le ganas)
      ...(doble ? { doble: true, ...(d.faltan ? { faltan: d.faltan } : {}) } : {}),
      ...(pareja ? { pareja: { x: pareja.t.x, y: pareja.t.y, s: fila(pareja.t.g), g: pareja.t.g, dir: comoSeMueve(pareja.t.mov, pareja.p.rangos).dir, reto: dp.reto, vencido: dp.vencido, eventoRom: pareja.p.i } } : {}),
    });
  }
  return { rutas, jefes: deJefes, dudas };
}

// Los de unos mapas sueltos, sin línea del tiempo: siempre están y siempre dicen lo mismo. { rutas, ocultos: { mapa: [quien hacía de él] } }
export function deMapas(rom, ids, { mapa, datos, nombre, fila }) {
  const grupos = buscarGrupos(rom), rutas = [], ocultos = {};
  const dice = (ptr) => (rom.esPtr(ptr) ? paginas(textosLimpios([['t', leerMensaje(rom, ptr)]], nombre)) : []);
  for (const id of ids) {
    const m = leerMapa(rom, grupos, ...id.split('.').map(Number)), o = m.eventos, p = rom.off(rom.u32(o + 4));
    for (let k = 0; k < rom.u8(o); k++) {
      const q = p + k * 24, guion = rom.esPtr(rom.u32(q + 16)) ? rom.off(rom.u32(q + 16)) : 0, i = rom.u8(q);
      if (!guion || rom.u8(guion) !== PELEA || rom.u8(guion + 1) !== 0) continue;
      const t = rom.u16(guion + 2), e = leerEntrenador(rom, t), mov = rom.u8(q + 9), g = rom.u16(q + 2), despues = [];
      recorrer(rom, rom.u32(q + 16), (op, l8, l16, l32) => { if (op === 0x0F && !l8(0)) despues.push(...dice(l32(1))); });
      const equipo = (e?.equipo ?? []).filter((x) => datos.especie(x.especie)?.sel).map((x) => ({ especie: x.especie, nivel: x.nivel, movs: (x.movs ?? []).filter((v) => datos.mov(v) && datos.aprende[x.especie]?.has(v)) }));
      if (!equipo.length || fila(g) < 0) { console.log(`  ? ${id}#${i} (#${t}): sin equipo o sin sprite (gráfico ${g})`); continue; }
      rutas.push({
        clave: `rom-${id.replace('.', '-')}-${i}`, tipo: 'ruta', mapa: id, x: rom.s16(q + 4), y: rom.s16(q + 6), s: fila(g), ...comoSeMueve(mov, rom.u8(q + 10)), vista: rom.u16(q + 12) ? Math.min(8, rom.u16(q + 14)) : 0,
        nombre: `${e.clase} ${e.nombre}`.trim().slice(0, 24), estilo: 'entrenador', reto: dice(rom.u32(guion + 6)), vencido: dice(rom.u32(guion + 10)), ...(despues.length ? { despues } : {}),
        equipo, entrenadorRom: t, foto: e.foto, eventoRom: i,
      });
      const n = mapa(id).npcs.findIndex((v) => v?.i === i);
      if (n >= 0) (ocultos[id] ??= []).push(n);
    }
  }
  return { rutas, ocultos };
}

async function sueltos(rom, region, ids, DATOS, PROYECTOS) {
  const { cargarDatos } = await import('../servidor/combate/datos.mjs'), leer = (a) => JSON.parse(fs.readFileSync(a, 'utf8'));
  const datos = cargarDatos(path.join(DATOS, 'combate')), { npcs } = leer(path.join(DATOS, 'indice.json')), archivo = path.join(PROYECTOS, `${region}.json`), proyecto = leer(archivo);
  const { rutas, ocultos } = deMapas(rom, ids, { mapa: (id) => leer(path.join(DATOS, 'mapas', `${id}.json`)), datos, nombre: nombrar(datos), fila: (g) => npcs.findIndex((s) => s?.g === g) });
  proyecto.entrenadores = [...proyecto.entrenadores.filter((t) => t.tipo !== 'ruta' || !ids.includes(t.mapa)), ...rutas];
  Object.assign(proyecto.ocultos ??= {}, ocultos);
  fs.writeFileSync(`${archivo}.tmp`, `${JSON.stringify(proyecto, null, 1)}\n`);
  fs.renameSync(`${archivo}.tmp`, archivo);
  console.log(`${region}: ${rutas.length} en ${ids.join(', ')}`);
}

async function main() {
  const [ruta] = process.argv.slice(2), opcion = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  if (!ruta || ruta.startsWith('--')) { console.error('uso: node herramientas/entrenadoresRom.mjs <rom.gba> [--region kanto] [--datos <carpeta>] [--proyectos <carpeta>] [--ver]'); process.exit(1); }
  const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), rom = new Rom(fs.readFileSync(ruta));
  const DATOS = path.resolve(opcion('--datos') ?? path.join(APP, 'datos')), PROYECTOS = path.resolve(opcion('--proyectos') ?? path.join(APP, 'proyectos'));
  if (opcion('--mapas')) return sueltos(rom, opcion('--region') ?? 'hoenn', opcion('--mapas').split(','), DATOS, PROYECTOS);
  for (const region of opcion('--region') ? [opcion('--region')] : REGIONES_GENTE) {
    const r = await gentedeRegion(rom, region, DATOS), archivo = path.join(PROYECTOS, `${region}.json`), proyecto = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    const mapas = new Map(), enPuerta = (id, x, y) => { if (!mapas.has(id)) mapas.set(id, JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8')).warps ?? []); return mapas.get(id).some((w) => w && w.x === x && w.y === y); };
    const porG = new Map(); r.indice.npcs.forEach((s, k) => { if (!porG.has(s.g)) porG.set(s.g, k); });
    const fijos = proyecto.entrenadores.filter((t) => t.tipo !== 'ruta'), claves = new Map(proyecto.entrenadores.filter((t) => t.tipo === 'ruta' && t.entrenadorRom).map((t) => [t.entrenadorRom, t.clave]));
    const { rutas, jefes, dudas } = leerEntrenadoresRom(rom, { ...r, fila: (g) => porG.get(g) ?? -1, claves, jefes: new Set(fijos.map((t) => t.entrenadorRom)), enPuerta });
    for (const t of fijos) {
      const j = jefes.get(t.entrenadorRom);
      if (!j) { dudas.push(`${t.clave} (${t.nombre}, #${t.entrenadorRom}): no está en ningún mapa`); t.foto = leerEntrenador(rom, t.entrenadorRom)?.foto ?? t.foto; continue; }
      if (j.mapa !== t.mapa) { dudas.push(`${t.clave}: en la ROM está en ${j.mapa}, no en ${t.mapa}`); continue; }
      Object.assign(t, { x: j.x, y: j.y, s: porG.get(j.g) ?? t.s, dir: j.dir, foto: j.foto, eventoRom: j.eventoRom, reto: j.reto, vencido: j.vencido, ...(j.despues.length ? { despues: j.despues } : {}) });
      if (j.premio && t.tipo === 'lider') t.premio = { ...j.premio, da: j.premio.da.map(([id, n]) => [r.datos.objetos[id].en, n]) };
      if (porG.has(j.g)) t.g = j.g;
    }
    const orden = (t) => { const [a, b] = t.mapa.split('.').map(Number); return a * 1000 + b; };
    proyecto.entrenadores = [...rutas.sort((a, b) => orden(a) - orden(b) || a.eventoRom - b.eventoRom), ...fijos];
    proyecto.ocultos = {}; // iban por el número de la lista de antes
    console.log(`${region}: ${rutas.length} de rutas, cuevas y gimnasios (${rutas.filter((t) => !t.clave.startsWith('rom-')).length} ya estaban, ${rutas.filter((t) => t.pareja).length} parejas, ${rutas.filter((t) => t.desde || t.fin).length} solo una parte de la historia) y ${fijos.length} líderes y de la liga.`);
    for (const d of dudas) console.log(`  ? ${d}`);
    if (process.argv.includes('--ver')) { for (const t of proyecto.entrenadores) console.log(JSON.stringify(t)); continue; }
    fs.writeFileSync(`${archivo}.tmp`, `${JSON.stringify(proyecto, null, 1)}\n`);
    fs.renameSync(`${archivo}.tmp`, archivo);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
