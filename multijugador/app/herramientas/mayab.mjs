// Arma la región de Mayab con los mapas que el extractor ya sacó de TU ROM (datos/mapas): copia cada mapa con
// un número nuevo (grupo 100), le pone el nombre del lugar de Mayab, reconecta puertas y salidas (los gimnasios,
// el Anillo de Cenotes, el Camino de la Luz y la Liga), cambia los nombres de Hoenn en lo que dicen los NPCs y
// los carteles, pone a los Pokémon salvajes de cada zona y agrega a los personajes de la historia.
// Todo lo que sale de aquí viene de pixeles y datos de la ROM, así que se escribe en datos/ (que no se sube).
//
// Uso:  node herramientas/mayab.mjs        (también lo corre el extractor al terminar)
//
// historia/mundo.json:
//   grupo        número de grupo de los mapas nuevos (100 -> "100.0", "100.1"...)
//   inicio       { lugar, x, y } dónde se aparece la primera vez
//   mapas        [{ rom, lugar, nombre? }] los mapas de afuera (y cuevas) que se usan, conectados como en la ROM.
//                Los de Mayab son diseños (grupo 90, herramientas/disenos/): sus puertas llevan a interiores de la
//                ROM; con etiqueta ("2.2@pc-chenku") a una copia aparte que sale por esa puerta, y sin etiqueta el
//                warp dice qué puerta de la ROM reemplaza (de: "0.9#1"): las salidas de ese interior vuelven aquí.
//   interiores   { "rom", "rom@etiqueta" o "rom@*" (todas sus copias): { lugar?, nombre? } } nombres de interiores
//                y cuevas; en el nombre, {lugar} es el nombre del lugar
//   enlaces      [{ en, warp, a, w }] warps que llevan a otro lado: de la instancia `en`, su warp número `warp`
//                va a la instancia `a` (rom o rom@etiqueta: una copia aparte), a su warp `w`; con a: null se cierra
//   tipos        [{ en, warp, tipo, dir? }] cómo se usa un warp que en la ROM no se usaba
//   extra        [instancia] copias a las que no se llega por puertas (solo por la historia)
//   cortes       [[rom, rom]] conexiones de la ROM que no se usan
//   capitulos    { lugar: capítulo desde el que se puede entrar }
//   reemplazos   [[de, a]] nombres de Hoenn que se cambian en los textos; prohibidas: los NPCs que aún los digan se van
//   quitar       { instancia: [x, y], [[x, y], ...] o 'todos' } NPCs de la ROM que se quitan
//   actores      [{ id, en, x, y, dir, sprite (graphicsId), mov? }] personajes de la historia
//   niveles      { lugar: [min, max] } de los Pokémon salvajes (zonasSalvajes de historia/mayab.json)
//   paradas      [{ id, nombre, red, en, chofer: [x, y, dir], sprite, llegada: [x, y, dir], cap, abierta? }] transporte:
//                quien maneja es un actor "parada-<id>"; se llega a `llegada`
//   puntos       { id: { en, x, y, dir } } a donde te lleva la historia
// Si una casilla está ocupada (pared, agua, warp, cartel u otro NPC) se usa la libre más cercana (con aviso).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leerReglas, crearArmador } from './entrenadores.mjs';
import { escribirHabitat } from './habitat.mjs';

const ID_MAPA = /^\d{1,3}\.\d{1,3}$/;
const ID_ACTOR = /^[a-z0-9-]{1,40}$/;
const leerJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const grupoDe = (id) => Number(String(id).split('.')[0]);
const romDe = (clave) => clave.split('@')[0];
const etiquetaDe = (clave) => clave.split('@')[1] ?? '';

// Cambia los nombres de Hoenn por los de Mayab en un texto (sin importar mayúsculas: se respeta la forma de `a`)
function reemplazar(texto, reemplazos) {
  let t = texto;
  for (const [de, a] of reemplazos) t = t.split(de).join(a);
  return t;
}

export function generarMayab({ datos, historia, escribir = true }) {
  const mundo = leerJson(path.join(historia, 'mundo.json'));
  const mayab = leerJson(path.join(historia, 'mayab.json'));
  const guion = fs.existsSync(path.join(historia, 'guion.json')) ? leerJson(path.join(historia, 'guion.json')) : { actores: {} };
  const rutaIndice = path.join(datos, 'indice.json');
  const indice = leerJson(rutaIndice);
  const carpeta = path.join(datos, 'mapas');
  const grupo = Number.isInteger(mundo.grupo) && mundo.grupo >= 100 && mundo.grupo <= 999 ? mundo.grupo : 100;
  const lugares = new Map(mayab.lugares.map((l) => [l.id, l]));
  const capitulos = mundo.capitulos || {};
  const reemplazos = (mundo.reemplazos || []).filter((r) => Array.isArray(r) && r.length === 2);
  const prohibidas = (mundo.prohibidas || []).filter((p) => typeof p === 'string' && p);

  // de los mapas sacados, solo los que el extractor apartó para Mayab (indice.mapasMayab): los demás de Hoenn son de
  // la región de Hoenn y no deben abrir puertas nuevas en Mayab
  const permitidos = Array.isArray(indice.mapasMayab) ? new Set(indice.mapasMayab) : null;
  // y para Mayab, las puertas y bordes hacia los demás quedan como si no se hubieran sacado (cerrados)
  const soloMayab = (m) => {
    if (!permitidos) return m;
    m.warps = (m.warps || []).map((w) => {
      if (!w?.tipo || w.a === '*' || String(w.a).includes('@') || permitidos.has(w.a)) return w;
      const { tipo, dir, ...c } = w;
      c.cerrado = dir ? { tipo, dir } : { tipo };
      return c;
    });
    m.conexiones = (m.conexiones || []).filter((c) => permitidos.has(c.a));
    return m;
  };
  const memo = new Map();
  const rom = (id) => {
    if (!memo.has(id)) {
      const f = path.join(carpeta, `${id}.json`);
      memo.set(id, ID_MAPA.test(id) && grupoDe(id) !== grupo && (!permitidos || permitidos.has(id)) && fs.existsSync(f) ? soloMayab(leerJson(f)) : null);
    }
    return memo.get(id);
  };
  const sembrados = new Map();
  for (const m of mundo.mapas || []) {
    if (!rom(m.rom)) throw new Error(`falta el mapa ${m.rom} de la ROM (vuelve a correr el extractor)`);
    if (!lugares.has(m.lugar)) throw new Error(`el lugar ${m.lugar} no está en historia/mayab.json`);
    sembrados.set(m.rom, m);
  }
  const enlaces = new Map(); // "instancia#warp" -> { a, w }
  const entradas = new Map(); // etiqueta -> { clave, warp } (la puerta por la que se entra; a donde se vuelve)
  for (const e of mundo.enlaces || []) {
    enlaces.set(`${e.en}#${e.warp}`, { a: e.a, w: e.w ?? 0 });
    const et = e.a ? etiquetaDe(e.a) : '';
    if (et && !entradas.has(et) && !etiquetaDe(e.en)) entradas.set(et, { clave: e.en, warp: e.warp });
  }
  // puertas de los diseños que reemplazan a una de la ROM: "mapa#warp" -> { clave, warp }
  const contrapartes = new Map();
  for (const m of mundo.mapas || []) {
    (rom(m.rom).warps || []).forEach((w, n) => {
      for (const de of [].concat(w?.de ?? []).filter((x) => typeof x === 'string')) {
        if (contrapartes.has(de)) { // una puerta doble repite; en dos diseños distintos no se puede
          if (contrapartes.get(de).clave !== m.rom) throw new Error(`la puerta ${de} de la ROM está en dos diseños (${contrapartes.get(de).clave} y ${m.rom}): ponle etiqueta a una`);
          continue;
        }
        contrapartes.set(de, { clave: m.rom, warp: n });
      }
    });
  }
  const tipos = new Map((mundo.tipos || []).filter((t) => ['flecha', 'pisar', 'puerta'].includes(t?.tipo)).map((t) => [`${t.en}#${t.warp}`, t]));
  const cortes = new Set((mundo.cortes || []).flatMap(([a, b]) => [`${a}>${b}`, `${b}>${a}`]));

  // ---- instancias: cada copia de un mapa de la ROM (las que tienen etiqueta son copias aparte)
  const inst = new Map(); // clave -> { clave, rom, id, lugar, nombre }
  const cola = [];
  const agregar = (clave, padre) => {
    if (inst.has(clave)) return inst.get(clave);
    const r = romDe(clave);
    if (!rom(r)) return null;
    const int = mundo.interiores || {};
    const conf = int[clave] ?? (etiquetaDe(clave) ? int[`${r}@*`] : int[r]) ?? {};
    const semilla = etiquetaDe(clave) ? null : sembrados.get(r);
    const lugar = semilla?.lugar ?? conf.lugar ?? padre?.lugar;
    if (!lugares.has(lugar)) throw new Error(`no sé de qué lugar es el mapa ${clave}`);
    const conNombre = typeof conf.nombre === 'string' ? conf.nombre.replaceAll('{lugar}', lugares.get(lugar).nombre) : null;
    const nombre = semilla?.nombre ?? conNombre ?? (padre && !semilla ? padre.nombreBase : lugares.get(lugar).nombre);
    const i = { clave, rom: r, id: `${grupo}.${inst.size}`, lugar, nombre, nombreBase: semilla?.nombre ?? conNombre ?? lugares.get(lugar).nombre };
    if (inst.size > 999) throw new Error('demasiados mapas');
    inst.set(clave, i);
    cola.push(i);
    return i;
  };
  for (const m of mundo.mapas || []) agregar(m.rom, null);
  for (const k of mundo.extra || []) if (!agregar(k, null)) throw new Error(`falta el mapa de ${k}`);
  // a dónde lleva cada warp (en claves de instancia), siguiendo interiores y cuevas
  const destinos = new Map(); // clave -> [{ a, w } | null | '*']
  for (let k = 0; k < cola.length; k++) {
    const i = cola[k], m = rom(i.rom), et = etiquetaDe(i.clave);
    destinos.set(i.clave, (m.warps || []).map((w, n) => {
      if (!w) return null;
      const e = enlaces.get(`${i.clave}#${n}`);
      if (e) return e.a && agregar(e.a, i) ? { a: e.a, w: e.w } : null;
      if (w.a === '*') return '*';
      if (typeof w.a === 'string' && w.a.includes('@')) { // puerta de un diseño a una copia aparte: sale por aquí
        const t = etiquetaDe(w.a);
        if (!entradas.has(t)) entradas.set(t, { clave: i.clave, warp: n });
        return agregar(w.a, i) ? { a: w.a, w: w.w } : null;
      }
      const cp = !et && contrapartes.get(`${w.a}#${w.w}`); // la puerta de la ROM a la que volvía ahora está en un diseño
      if (cp) return { a: cp.clave, w: cp.warp };
      const hay = ID_MAPA.test(String(w.a)) && rom(w.a);
      if (!hay && !et) return null;
      if (et) { // dentro de una copia: sus pisos y cuartos son de la misma copia; lo de afuera es la puerta de entrada
        if (hay && grupoDe(w.a) !== 0 && !sembrados.has(w.a)) return agregar(`${w.a}@${et}`, i) ? { a: `${w.a}@${et}`, w: w.w } : null;
        const vuelta = entradas.get(et);
        return vuelta && (hay || w.cerrado) ? { a: vuelta.clave, w: vuelta.warp } : null;
      }
      if (sembrados.has(w.a)) return { a: w.a, w: w.w };
      if (grupoDe(w.a) === 0) return null; // una ciudad o ruta que Mayab no usa
      return agregar(w.a, i) ? { a: w.a, w: w.w } : null;
    }));
  }

  // ---- hoja de sprites: graphicsId -> fila
  const hoja = new Map();
  (indice.npcs || []).forEach((s, k) => { if (Number.isInteger(s?.g) && !hoja.has(s.g)) hoja.set(s.g, k); });

  // ---- especies (para los salvajes de cada zona)
  let especies = [];
  try { especies = leerJson(path.join(datos, 'combate', 'especies.json')); } catch { /* sin combate: se quedan los de la ROM */ }
  const porNombre = new Map();
  especies.forEach((e, sp) => { if (e?.sel && e.n && !porNombre.has(e.n)) porNombre.set(e.n, sp); });
  // entrenadores: los de los diseños y los que ya venían en los gimnasios y cuevas (historia/entrenadores.json)
  const armador = crearArmador({ conf: leerReglas(historia), mundo, mayab, especies, sprites: indice.npcs || [] });

  // personajes: los de la historia más quien maneja en cada parada
  const paradas = (mundo.paradas || []).filter((p) => p && ID_ACTOR.test(p.id) && Array.isArray(p.chofer) && Array.isArray(p.llegada));
  const actores = [
    ...(mundo.actores || []).filter((a) => a && ID_ACTOR.test(a.id)),
    ...paradas.map((p) => ({ id: `parada-${p.id}`, en: p.en, x: p.chofer[0], y: p.chofer[1], dir: p.chofer[2], sprite: p.sprite, alt: p.alt })),
  ];
  const puntos = Object.entries(mundo.puntos || {}).filter(([k, p]) => ID_ACTOR.test(k) && p && typeof p.en === 'string');
  const avisos = [];
  const salida = [];
  const sitios = { actores: {}, paradas: {}, puntos: {} };
  for (const i of inst.values()) {
    const m = rom(i.rom);
    const d = structuredClone(m);
    d.id = i.id;
    d.nombre = i.nombre;
    d.lugar = i.lugar;
    d.region = 'mayab'; // el mapa de la ROM era de Hoenn; este es de Mayab
    d.capitulo = Number.isInteger(capitulos[i.lugar]) ? capitulos[i.lugar] : 0;
    d.rom = i.rom;
    d.warps = (m.warps || []).map((w, n) => {
      if (!w) return w;
      const dst = destinos.get(i.clave)[n];
      const { cerrado, de, ...c } = w;
      if (dst === '*') return c;
      if (!dst) { delete c.tipo; delete c.dir; c.a = '0.0'; return c; } // ya no lleva a ningún lado
      c.a = inst.get(dst.a).id;
      c.w = dst.w;
      if (!c.tipo && cerrado?.tipo) { c.tipo = cerrado.tipo; if (cerrado.dir) c.dir = cerrado.dir; } // en la ROM llevaba a un mapa que no se sacó
      const t = tipos.get(`${i.clave}#${n}`); // salidas que en la ROM no se usan (p. ej. volver por el pasillo de la Liga)
      if (t) { c.tipo = t.tipo; if (t.dir) c.dir = t.dir; else delete c.dir; }
      return c;
    });
    const tag = etiquetaDe(i.clave);
    d.conexiones = tag ? [] : (m.conexiones || []).filter((c) => sembrados.has(c.a) && !cortes.has(`${i.rom}>${c.a}`))
      .map((c) => ({ ...c, a: inst.get(c.a).id }));
    // textos: Hoenn -> Mayab; los que aún nombran algo de Hoenn se quitan
    const limpia = (t) => reemplazar(t, reemplazos);
    const dice = (l) => l.some((t) => prohibidas.some((p) => t.includes(p)));
    const q = (mundo.quitar || {})[i.clave] ?? [];
    const todos = q === 'todos';
    const quitar = todos ? [] : [].concat(q);
    const casillas = new Set((Array.isArray(quitar[0]) ? quitar : quitar.length ? [quitar] : []).map(([x, y]) => `${x},${y}`));
    const mios = actores.filter((a) => a.en === i.clave);
    for (const a of mios) casillas.add(`${a.x},${a.y}`);
    d.npcs = (todos ? [] : m.npcs || []).filter((n) => n && !casillas.has(`${n.x},${n.y}`))
      .map((n) => ({ ...n, textos: (n.textos || []).map(limpia) })).filter((n) => !dice(n.textos));
    d.carteles = (m.carteles || []).map((c) => ({ ...c, textos: (c.textos || []).map(limpia) })).filter((c) => !dice(c.textos));
    // casillas donde se puede poner a alguien: pisables, sin agua, sin warp, sin cartel y sin nadie más
    const ocupadas = new Set([...d.npcs.map((n) => `${n.x},${n.y}`), ...(m.warps || []).filter(Boolean).map((w) => `${w.x},${w.y}`),
      ...(m.carteles || []).map((c) => `${c.x},${c.y}`)]);
    const celdaEn = (x, y) => (x >= 0 && y >= 0 && x < m.ancho && y < m.alto ? m.celdas[y * m.ancho + x] : null);
    const sirve = (x, y) => { const c = celdaEn(x, y); return c !== null && (c >> 4) === 0 && (c & 15) !== 1 && !ocupadas.has(`${x},${y}`); };
    const libre = (quien, x, y) => {
      for (let r = 0; r <= 8; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (const dx of new Set([r - Math.abs(dy), Math.abs(dy) - r])) {
            if (!sirve(x + dx, y + dy)) continue;
            if (r) avisos.push(`${quien}: (${x},${y}) estaba ocupada en ${i.clave}; queda en (${x + dx},${y + dy})`);
            ocupadas.add(`${x + dx},${y + dy}`);
            return [x + dx, y + dy];
          }
        }
      }
      avisos.push(`${quien}: no hay lugar libre cerca de (${x},${y}) en ${i.clave}`);
      return null;
    };
    for (const a of mios) {
      const s = hoja.get(a.sprite) ?? hoja.get(a.alt);
      if (s === undefined) { avisos.push(`${a.id}: el sprite ${a.sprite} no está en la hoja`); continue; }
      const pos = libre(a.id, a.x, a.y);
      if (!pos) continue;
      const [x, y] = pos;
      const info = guion.actores?.[a.id];
      d.npcs.push({
        i: 200 + d.npcs.length, x, y, e: celdaEn(x, y) & 15, s, mov: a.mov === 'mirar' ? 'mirar' : 'quieto', dir: [1, 2, 3, 4].includes(a.dir) ? a.dir : 1,
        ...(a.mov === 'mirar' ? { dirs: [1, 2, 3, 4] } : {}),
        textos: [info?.nombre ? `${info.nombre}: …` : '…'], actor: a.id,
      });
      sitios.actores[a.id] = { mapa: i.id, x, y };
    }
    // llegadas de las paradas y puntos a donde lleva la historia
    for (const p of paradas.filter((p) => p.en === i.clave)) {
      const pos = libre(`llegada de ${p.id}`, p.llegada[0], p.llegada[1]);
      if (!pos) continue;
      sitios.paradas[p.id] = {
        nombre: String(p.nombre || lugares.get(i.lugar).nombre), red: String(p.red || 'colectivo'), lugar: i.lugar, mapa: i.id,
        x: pos[0], y: pos[1], dir: [1, 2, 3, 4].includes(p.llegada[2]) ? p.llegada[2] : 1, cap: Number.isInteger(p.cap) ? p.cap : 0, abierta: p.abierta === true,
      };
    }
    for (const [k, p] of puntos.filter(([, p]) => p.en === i.clave)) {
      const pos = libre(`punto ${k}`, p.x, p.y);
      if (pos) sitios.puntos[k] = { mapa: i.id, x: pos[0], y: pos[1], dir: [1, 2, 3, 4].includes(p.dir) ? p.dir : 1 };
    }
    // Pokémon salvajes de la zona (la tabla de la ROM se queda si la zona no tiene lista)
    const zona = mayab.zonasSalvajes?.[i.lugar];
    if (d.encuentros && Array.isArray(zona) && porNombre.size) {
      const sps = zona.map((n) => porNombre.get(n)).filter(Number.isInteger);
      const [min, max] = (mundo.niveles || {})[i.lugar] ?? [3 + d.capitulo * 4, 6 + d.capitulo * 4];
      if (sps.length) d.encuentros = { tasa: d.encuentros.tasa || 20, ranuras: Array.from({ length: 12 }, (_, k) => [min, max, sps[k % sps.length]]) };
    }
    if (d.encuentros && !d.encuentros.ranuras?.length) { // hierba de un diseño en un lugar sin lista: sin salvajes
      avisos.push(`${i.clave} (${i.lugar}) tiene hierba pero no hay Pokémon en zonasSalvajes`);
      d.encuentros = null;
    }
    armador.aplicar(i, d); // nombre, vista y equipo de cada entrenador de este mapa
    if (i.lugar === mundo.inicio?.lugar && !tag && i.rom === (mundo.mapas || []).find((x) => x.lugar === mundo.inicio.lugar)?.rom
      && Number.isInteger(mundo.inicio.x) && Number.isInteger(mundo.inicio.y)) d.inicio = [mundo.inicio.x, mundo.inicio.y];
    salida.push({ i, d });
  }
  for (const a of actores) if (!inst.has(a.en)) avisos.push(`${a.id}: no hay mapa ${a.en}`);
  for (const p of paradas) if (!inst.has(p.en)) avisos.push(`parada ${p.id}: no hay mapa ${p.en}`);
  for (const [k, p] of puntos) if (!inst.has(p.en)) avisos.push(`punto ${k}: no hay mapa ${p.en}`);
  avisos.push(...armador.avisos);

  const inicio = (mundo.mapas || []).find((x) => x.lugar === mundo.inicio?.lugar);
  const r = {
    mapas: salida.length, lugares: new Set(salida.map((s) => s.i.lugar)).size, actores: Object.keys(sitios.actores).length, sitios,
    entrenadores: armador.total,
    inicio: inicio ? inst.get(inicio.rom).id : salida[0]?.i.id, avisos, salida,
    claves: Object.fromEntries([...inst.values()].map((i) => [i.clave, i.id])),
  };
  if (!escribir) return r;

  // ---- escribir: primero se borran los de la vez pasada
  for (const f of fs.readdirSync(carpeta)) if (f.startsWith(`${grupo}.`)) fs.rmSync(path.join(carpeta, f));
  const escribirArchivo = (nombre, contenido) => {
    const destino = path.join(carpeta, nombre);
    fs.writeFileSync(`${destino}.tmp`, contenido);
    fs.renameSync(`${destino}.tmp`, destino);
  };
  for (const { i, d } of salida) {
    for (const capa of ['abajo', 'arriba', 'puertas']) {
      const f = path.join(carpeta, `${i.rom}-${capa}.png`);
      if (fs.existsSync(f)) fs.copyFileSync(f, path.join(carpeta, `${i.id}-${capa}.png`));
    }
    escribirArchivo(`${i.id}.json`, JSON.stringify(d));
  }
  for (const id of Object.keys(indice.mapas || {})) if (grupoDe(id) === grupo) delete indice.mapas[id];
  for (const { i, d } of salida) indice.mapas[i.id] = { nombre: d.nombre, ancho: d.ancho, alto: d.alto, lugar: i.lugar, region: 'mayab' };
  const porLugar = {};
  for (const { i } of salida) (porLugar[i.lugar] ??= []).push(i.id);
  indice.mayab = { grupo, inicio: r.inicio, lugares: porLugar, claves: r.claves, ...sitios };
  fs.writeFileSync(`${rutaIndice}.tmp`, JSON.stringify(indice, null, 1));
  fs.renameSync(`${rutaIndice}.tmp`, rutaIndice);
  for (const a of avisos) console.warn(`  Aviso (Mayab): ${a}`);
  return r;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const AQUI = path.dirname(fileURLToPath(import.meta.url));
  try {
    const r = generarMayab({ datos: path.join(AQUI, '..', 'datos'), historia: path.join(AQUI, '..', 'historia') });
    console.log(`Mayab: ${r.mapas} mapas, ${r.lugares} lugares, ${r.actores} personajes, ${r.entrenadores} entrenadores; se empieza en ${r.inicio}`);
    const h = escribirHabitat(path.join(AQUI, '..', 'datos')); // la Pokédex: dónde sale cada uno, con las zonas nuevas
    console.log(`habitat.json: ${h.especies} especies en ${h.lugares} lugares`);
  } catch (e) {
    console.error('Error:', e.message);
    process.exit(1);
  }
}
