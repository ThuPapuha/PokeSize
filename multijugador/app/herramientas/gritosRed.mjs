// Los gritos que la ROM no trae (en Quetzal alpha 9: casi todo Kanto y Johto, y Rowlet, Sobble y Yamper), bajados
// de internet: los .wav de pokeemerald-expansion (github.com/rh-hideout/pokeemerald-expansion,
// sound/direct_sound_samples/cries/). Son los mismos gritos de GBA (PCM de 8 bits a 10512 o 13379 Hz) de los que
// salen los de Quetzal, que los pasó a 8000 Hz.
// Se guardan en datos/audio/gritos-red/<número nacional>.wav (no se borran al volver a extraer la ROM) y se juntan
// con los de la ROM en datos/audio/gritos/ y gritos.json. extraer.mjs --solo-gritos ya los junta solo si están.
// Uso:  node herramientas/gritosRed.mjs     baja los que falten (la lista "faltan" de datos/audio/gritos.json) y los junta
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const DIR_AUDIO = path.join(AQUI, '..', 'datos', 'audio');
const REPO = 'rh-hideout/pokeemerald-expansion';
const CARPETA = 'sound/direct_sound_samples/cries';
const AGENTE = { 'User-Agent': 'quetzal-online-herramientas' };

// El nombre del archivo de un Pokémon: "Farfetch’d" -> farfetchd, "Nidoran♀" -> nidoran_f, "Mr. Mime" -> mr_mime,
// "Ho-Oh" -> ho_oh. Si no está tal cual, el primero de sus formas (shaymin -> shaymin_land).
export function archivoDe(nombre, archivos) {
  const n = nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/♀/g, '_f').replace(/♂/g, '_m')
    .toLowerCase().replace(/['’.:]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  if (archivos.includes(n)) return n;
  return [...archivos].sort().find((a) => a.startsWith(`${n}_`)) ?? null;
}

// Un .wav (RIFF) de PCM mono u estéreo de 8 o 16 bits a PCM de 8 bits con signo: { pcm (Buffer), hz }
export function leerWav(b) {
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error('no es un .wav');
  let o = 12, fmt = null, datos = null;
  while (o + 8 <= b.length) {
    const id = b.toString('ascii', o, o + 4), n = b.readUInt32LE(o + 4);
    if (id === 'fmt ') fmt = { tipo: b.readUInt16LE(o + 8), canales: b.readUInt16LE(o + 10), hz: b.readUInt32LE(o + 12), bits: b.readUInt16LE(o + 22) };
    if (id === 'data') datos = b.subarray(o + 8, Math.min(b.length, o + 8 + n));
    o += 8 + n + (n & 1);
  }
  if (!fmt || !datos || fmt.tipo !== 1 || ![8, 16].includes(fmt.bits) || fmt.canales < 1) throw new Error('.wav que no es PCM de 8 o 16 bits');
  const paso = fmt.canales * fmt.bits / 8, n = Math.floor(datos.length / paso), pcm = Buffer.alloc(n);
  for (let i = 0; i < n; i++) {
    const v = fmt.bits === 8 ? datos[i * paso] - 128 : datos.readInt16LE(i * paso) >> 8; // el primer canal
    pcm[i] = v & 0xFF;
  }
  return { pcm, hz: fmt.hz };
}

const leerIndice = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'gritos.json'), 'utf8'));
function escribirIndice(dir, ind) {
  const destino = path.join(dir, 'gritos.json');
  fs.writeFileSync(`${destino}.tmp`, JSON.stringify(ind));
  fs.renameSync(`${destino}.tmp`, destino);
}

// Junta los gritos bajados (datos/audio/gritos-red/<num>.wav) con los de la ROM. faltan: [[num, nombre, [especies]]]
// (la primera es la base: su archivo es <base>.pcm). Devuelve cuántos juntó.
export function juntarGritosRed(dir = DIR_AUDIO) {
  const ind = leerIndice(dir);
  if (!Array.isArray(ind.faltan)) return 0;
  const quedan = [];
  let puestos = 0;
  for (const f of ind.faltan) {
    const [num, , especies] = f;
    const wav = path.join(dir, 'gritos-red', `${num}.wav`);
    let g = null;
    try { g = fs.existsSync(wav) ? leerWav(fs.readFileSync(wav)) : null; } catch (e) { console.warn(`  Aviso: ${wav}: ${e.message}`); }
    if (!g?.pcm.length || g.hz < 3000 || g.hz > 48000) { quedan.push(f); continue; }
    const k = especies[0];
    fs.writeFileSync(path.join(dir, 'gritos', `${k}.pcm`), g.pcm);
    ind.hz[k] = g.hz;
    for (const sp of especies) ind.de[sp] = k;
    puestos++;
  }
  ind.faltan = quedan;
  escribirIndice(dir, ind);
  return puestos;
}

// Baja los que falten (y no estén ya en datos/audio/gritos-red/). Devuelve { bajados, sinArchivo: [nombres] }
export async function bajarGritos(dir = DIR_AUDIO, { log = console.log } = {}) {
  const ind = leerIndice(dir);
  const faltan = (ind.faltan ?? []).filter(([num]) => !fs.existsSync(path.join(dir, 'gritos-red', `${num}.wav`)));
  if (!faltan.length) return { bajados: 0, sinArchivo: [] };
  const r = await fetch(`https://api.github.com/repos/${REPO}/git/trees/master:${CARPETA}`, { headers: AGENTE, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`GitHub respondió ${r.status} al pedir la lista de gritos`);
  const archivos = (await r.json()).tree.map((x) => x.path).filter((p) => p.endsWith('.wav')).map((p) => p.slice(0, -4));
  fs.mkdirSync(path.join(dir, 'gritos-red'), { recursive: true });
  const sinArchivo = [];
  let bajados = 0;
  const pendientes = faltan.map(([num, nombre]) => ({ num, nombre, archivo: archivoDe(nombre, archivos) }));
  for (const p of pendientes) if (!p.archivo) sinArchivo.push(p.nombre);
  const cola = pendientes.filter((p) => p.archivo);
  const trabajar = async () => {
    for (let p = cola.shift(); p; p = cola.shift()) {
      const url = `https://raw.githubusercontent.com/${REPO}/master/${CARPETA}/${p.archivo}.wav`;
      const resp = await fetch(url, { headers: AGENTE, signal: AbortSignal.timeout(30000) }).catch(() => null);
      if (!resp?.ok) { sinArchivo.push(p.nombre); continue; }
      const b = Buffer.from(await resp.arrayBuffer());
      try { leerWav(b); } catch { sinArchivo.push(p.nombre); continue; }
      fs.writeFileSync(path.join(dir, 'gritos-red', `${p.num}.wav`), b);
      bajados++;
    }
  };
  await Promise.all(Array.from({ length: 6 }, trabajar));
  log(`  bajados ${bajados} gritos de ${REPO}`);
  return { bajados, sinArchivo };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!fs.existsSync(path.join(DIR_AUDIO, 'gritos.json'))) {
    console.error('Primero saca los gritos de la ROM: node herramientas/extraer.mjs <rom> --solo-gritos');
    process.exit(1);
  }
  const { sinArchivo } = await bajarGritos();
  const n = juntarGritosRed();
  const quedan = leerIndice(DIR_AUDIO).faltan ?? [];
  console.log(`Listo: ${n} gritos de internet juntos con los de la ROM.`);
  if (quedan.length) console.log(`Siguen sin grito (no están en internet): ${quedan.map((f) => f[1]).join(', ')}`);
  if (sinArchivo.length) console.log(`  (no encontré archivo para: ${[...new Set(sinArchivo)].join(', ')})`);
}
