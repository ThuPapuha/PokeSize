// Gimnasios, Alto Mando, transportes y MO de un proyecto de región (Kanto, Johto o Hoenn), de relleno por ahora:
// líderes y entrenadores genéricos (nombre, equipo y textos los inventa este script; no son los de la ROM) que se
// cambian luego en el editor. Lo llama herramientas/poblar.mjs con lo que trae la receta de la región
// (herramientas/poblar/<región>.json): `gimnasios`, `liga`, `transportes` y `mo`.
//
// Dónde los pone:
// - Gimnasios: en los lugares de los entrenadores de la ROM (que se ocultan); el líder, en el más lejano de la
//   entrada. Si el gimnasio no trae entrenadores (Kanto), el líder va a la casilla más lejana de la entrada y los
//   demás repartidos por el camino, sin tapar el paso.
// - Alto Mando: cada uno en su sala (receta); al ganarle te lleva a la siguiente y al perder, al vestíbulo. Unos
//   guardias en el vestíbulo te llevan a la primera sala si tienes todas las medallas.
// - Transportes: barqueros, teleférico... (receta): se les habla y te llevan a otro lado.
//
// Luego revisa que se pueda jugar en orden: con k medallas (y las MO que ya dejan usar) se debe llegar desde el
// inicio de la región al líder k+1, y con todas a los guardias de la liga. Si un NPC de la historia de la ROM tapa
// el camino (los que en el juego se quitan con un evento), se oculta en el proyecto.
import { DIRECCIONES, TIPOS, prepararMapa, celda, puedePisar } from '../publico/reglas.js';
import { Azar } from '../servidor/combate/pokemon.mjs';
import { recorrerRegion, caminoMasBarato } from './alcance.mjs';
import { catalogo, armarEquipo, semilla, suelo } from './poblar.mjs';

export const PREFIJOS_LIGA = ['auto-gim-', 'auto-liga-', 'auto-guardia-', 'auto-viaje-'];
const esAuto = (clave) => typeof clave === 'string' && clave.startsWith('auto-');
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const lista = (v) => (v === undefined || v === null ? [] : [].concat(v));
const PASOS = Object.entries(DIRECCIONES).map(([d, [dx, dy]]) => [Number(d), dx, dy]);
const MAYUS = (t) => String(t).toLocaleUpperCase('es');
const CLASES_LIDER = ['EXPERTO', 'EXPERTA', 'CABALLERO', 'DAMA', 'KARATECA', 'PSÍQUICO', 'MÍSTICA', 'DOMADRAGÓN', 'CIENTÍFICO', 'BELLEZA'];
const CLASES_GIMNASIO = ['JOVEN', 'CHICA', 'EXPERTO', 'EXPERTA', 'KARATECA', 'PSÍQUICO', 'MÍSTICA', 'CAMPISTA', 'ATLETA', 'BELLEZA', 'CABALLERO', 'DAMA'];

// Qué se puede usar con k medallas (si alguien del equipo sabe la MO)
function puedeCon(mo, k) {
  return { surf: (mo.surf ?? 0) <= k, cascada: (mo.cascada ?? 0) <= k };
}

// conf: la receta (leerReceta); mapas: los de la región (crudos); datos: los de combate; sprites: indice.npcs;
// clases/ellas: historia/entrenadores.json; proyecto: el que ya tiene las rutas (poblar); inicio: [mapa, x, y] de la
// región; quitar: solo quita lo automático de aquí. Devuelve { proyecto, resumen (líneas), avisos }.
export function armarLiga({ conf, mapas, datos, sprites, clases = {}, ellas = [], proyecto, inicio, quitar = false }) {
  const avisos = [], resumen = [];
  const p = structuredClone(proyecto);
  p.entrenadores = (p.entrenadores || []).filter((e) => !PREFIJOS_LIGA.some((x) => e.clave?.startsWith(x)));
  p.transportes = (p.transportes || []).filter((t) => !esAuto(t.clave));
  p.ocultos ??= {};
  const porId = new Map(mapas.map((m) => [m.id, prepararMapa(structuredClone(m))]));
  const ocultar = (id, i) => {
    const m = porId.get(id);
    if (!m?.npcs?.[i]) return;
    p.ocultos[id] = [...new Set([...(p.ocultos[id] || []), i])].sort((a, b) => a - b);
  };
  const oculto = (id, i) => (p.ocultos[id] || []).includes(i);
  // en los gimnasios, los entrenadores de la ROM vuelven a verse al quitar (como hace poblar con las rutas)
  if (quitar) {
    for (const g of lista(conf.gimnasios)) {
      for (const id of lista(g.mapas ?? g.mapa)) {
        const m = porId.get(id);
        if (!m || !p.ocultos[id]) continue;
        p.ocultos[id] = p.ocultos[id].filter((i) => !m.npcs[i]?.entrenador);
        if (!p.ocultos[id].length) delete p.ocultos[id];
      }
    }
    delete p.liga;
    if (!p.transportes.length) delete p.transportes;
    return { proyecto: p, resumen, avisos };
  }
  if (conf.mo && typeof conf.mo === 'object') p.mo = { ...conf.mo };
  const mo = p.mo ?? {};

  // sprites por clase y nombres (como poblar)
  const filas = new Map();
  sprites.forEach((s, fila) => {
    const clase = clases[s?.g];
    if (!clase) return;
    if (!filas.has(clase)) filas.set(clase, []);
    filas.get(clase).push(fila);
  });
  const deEllas = new Set(lista(ellas));
  const llamados = new Set(p.entrenadores.map((e) => e.nombre));
  const cat = catalogo(datos);
  const tiposDe = (l) => lista(l).map((t) => TIPOS.indexOf(t)).filter((t) => t >= 0);
  const region = conf.nombre ?? conf.region;
  const elegirClase = (opciones, azar) => {
    const buenas = opciones.filter((c) => filas.has(c));
    return buenas.length ? buenas[azar.entero(buenas.length)] : [...filas.keys()][0];
  };
  const spriteDe = (clase, azar) => { const f = filas.get(clase) ?? [0]; return f[azar.entero(f.length)]; };
  const nombrePara = (clase, fila, clave) => {
    const nombres = lista(conf.nombres?.[deEllas.has(sprites[fila]?.g) ? 'ella' : 'el']).filter((x) => typeof x === 'string' && x);
    for (let i = 0, h = semilla(clave); i < nombres.length; i++) {
      const prueba = `${clase} ${nombres[(h + i) % nombres.length]}`.slice(0, 24);
      if (!llamados.has(prueba)) { llamados.add(prueba); return prueba; }
    }
    return clase;
  };
  const frase = (clase, tipo, azar) => {
    const propias = lista(conf.clases?.[clase]?.[tipo]), generales = lista(conf.generico?.[tipo]);
    const bolsa = propias.length && (!generales.length || azar.prob(60)) ? propias : generales;
    return bolsa.length ? [String(bolsa[azar.entero(bolsa.length)]).replaceAll('{region}', region)] : undefined;
  };
  // quién está parado dónde (para no encimar a nadie): NPCs de la ROM que se ven y los del proyecto
  const npcEn = (m, x, y) => m.npcs.some((n, i) => n && !oculto(m.id, i) && n.x === x && n.y === y)
    || p.entrenadores.some((e) => e.mapa === m.id && e.x === x && e.y === y)
    || p.transportes.some((t) => t.mapa === m.id && t.x === x && t.y === y);

  // ------------------------------------------------------------------------------------------- los gimnasios
  const gimnasios = lista(conf.gimnasios);
  const lideres = [];
  gimnasios.forEach((g, n) => {
    const k = n + 1;
    const ids = lista(g.mapas ?? g.mapa).filter((id) => porId.has(id));
    const ciudad = typeof g.ciudad === 'string' && g.ciudad ? g.ciudad : `Gimnasio ${k}`;
    if (!ids.length) { avisos.push(`Gimnasio ${k} (${ciudad}): el mapa ${lista(g.mapas ?? g.mapa).join(', ')} no existe; no se puso.`); return; }
    const sub = new Map(ids.map((id) => [id, porId.get(id)]));
    const m0 = sub.get(ids[0]);
    // la entrada: las salidas del primer mapa que llevan fuera del gimnasio
    const entrada = (m0.warps || []).filter((w) => w && !sub.has(w.a)).map((w) => [m0.id, w.x, w.y]);
    if (!entrada.length) { avisos.push(`Gimnasio ${k} (${ciudad}): no encuentro su entrada; no se puso.`); return; }
    // los entrenadores de la ROM se ocultan (sus lugares sirven para los nuevos)
    const rom = [];
    for (const [id, m] of sub) {
      m.npcs.forEach((x, i) => { if (x?.entrenador) { rom.push({ id, i, x: x.x, y: x.y, dir: x.dir, vista: x.vista }); ocultar(id, i); } });
    }
    const puestos = []; // { id, x, y, dir, vista, lider }
    const puede = puedeCon(mo, k - 1);
    const tapada = (id, x, y) => npcEn(sub.get(id), x, y) || puestos.some((o) => o.id === id && o.x === x && o.y === y);
    const medir = () => {
      const dist = new Map();
      const llega = recorrerRegion(sub, entrada, tapada, puede, [], dist);
      let total = 0;
      for (const s of llega.values()) total += s.size;
      return { dist, llega, total };
    };
    let r = medir();
    const d = (id, x, y) => r.dist.get(id)?.[y * sub.get(id).ancho + x] ?? -1;
    const cercaDeSalida = (m, x, y) => (m.warps || []).some((w) => w && Math.abs(w.x - x) <= 1 && Math.abs(w.y - y) <= 1)
      || (m.carteles || []).some((c) => Math.abs(c.x - x) <= 1 && Math.abs(c.y - y) <= 1);
    // el líder: el de la ROM que no te ve (los líderes esperan a que les hables), el más lejano; si no, el más lejano
    const romLlega = rom.filter((o) => d(o.id, o.x, o.y) >= 0);
    let lider = [...romLlega].sort((a, b) => (a.vista === undefined) - (b.vista === undefined) || d(a.id, a.x, a.y) - d(b.id, b.x, b.y)).pop();
    if (lider) lider = { ...lider, dir: lider.dir ?? 1 };
    else { // la casilla más lejana de la entrada, mirando hacia por donde se llega
      let mejor = null;
      for (const [id, m] of sub) {
        for (let y = 0; y < m.alto; y++) for (let x = 0; x < m.ancho; x++) {
          const v = d(id, x, y);
          if (v < 0 || !suelo(m, x, y) || cercaDeSalida(m, x, y) || npcEn(m, x, y)) continue;
          // de lo más lejano (a 2 pasos o menos), lo más al centro: como en el juego, al fondo y en medio
          const puntos = v * 4 - Math.abs(x - (m.ancho - 1) / 2);
          if (!mejor || puntos > mejor.puntos) mejor = { id, x, y, v, puntos };
        }
      }
      if (!mejor) { avisos.push(`Gimnasio ${k} (${ciudad}): no hay dónde poner al líder; no se puso.`); return; }
      const [dir] = PASOS.filter(([, dx, dy]) => d(mejor.id, mejor.x + dx, mejor.y + dy) >= 0)
        .sort((a, b) => d(mejor.id, mejor.x + a[1], mejor.y + a[2]) - d(mejor.id, mejor.x + b[1], mejor.y + b[2]))[0] ?? [1];
      lider = { id: mejor.id, x: mejor.x, y: mejor.y, dir };
    }
    puestos.push({ ...lider, lider: true });
    const D = Math.max(1, d(lider.id, lider.x, lider.y));
    // ¿se sigue llegando junto al líder?
    const llegaAlLider = () => PASOS.some(([, dx, dy]) => r.llega.get(lider.id)?.has((lider.y + dy) * sub.get(lider.id).ancho + lider.x + dx));
    r = medir();
    // los demás: donde estaban los de la ROM; si no había, repartidos entre la entrada y el líder
    const quiere = esEntero(g.entrenadores, 0, 8) ? g.entrenadores : 3;
    const azarG = new Azar(semilla(`${conf.region}:gim:${k}`));
    for (const o of romLlega) {
      if (o === lider || (o.id === lider.id && o.x === lider.x && o.y === lider.y)) continue;
      const antes = r.total;
      puestos.push({ id: o.id, x: o.x, y: o.y, dir: o.dir ?? 1, vista: esEntero(o.vista, 1, 8) ? o.vista : 2 });
      r = medir();
      if (r.total < antes - 1 || !llegaAlLider()) { puestos.pop(); r = medir(); }
    }
    if (puestos.length === 1 && quiere > 0) {
      const candidatos = [];
      for (const [id, m] of sub) {
        for (let y = 1; y < m.alto - 1; y++) for (let x = 1; x < m.ancho - 1; x++) {
          const v = d(id, x, y);
          if (v < D * 0.2 || v > D * 0.85 || !suelo(m, x, y) || cercaDeSalida(m, x, y) || npcEn(m, x, y)) continue;
          if (id === lider.id && Math.max(Math.abs(x - lider.x), Math.abs(y - lider.y)) <= 2) continue;
          // hacia dónde mira: a donde ve más casillas a las que se llega (al menos 2)
          const e = celda(m, x, y) & 15;
          const dirs = PASOS.map(([dir, dx, dy]) => {
            let ve = 0;
            for (let s = 1; s <= 3; s++) {
              const cx = x + dx * s, cy = y + dy * s;
              if (!puedePisar(m, cx, cy, e) || d(id, cx, cy) < 0) break;
              ve++;
            }
            return { dir, ve };
          }).filter((o) => o.ve >= 2).sort((a, b) => b.ve - a.ve);
          if (dirs.length) candidatos.push({ id, x, y, v, dir: dirs[0].dir, orden: azarG.siguiente() });
        }
      }
      for (let i = 0; i < quiere; i++) {
        const meta = (D * (i + 1)) / (quiere + 1);
        const libres = candidatos.filter((c) => !puestos.some((o) => o.id === c.id && Math.max(Math.abs(o.x - c.x), Math.abs(o.y - c.y)) < 3))
          .sort((a, b) => Math.abs(a.v - meta) - Math.abs(b.v - meta) || a.orden - b.orden);
        for (const c of libres.slice(0, 30)) {
          const antes = r.total;
          puestos.push({ id: c.id, x: c.x, y: c.y, dir: c.dir, vista: 3 });
          r = medir();
          if (r.total >= antes - 1 && llegaAlLider()) break;
          puestos.pop();
          r = medir();
        }
      }
    }
    // quiénes son
    const [min, max] = Array.isArray(g.niveles) && esEntero(g.niveles[0], 1, 100) && esEntero(g.niveles[1], g.niveles[0], 100) ? g.niveles : [10 + k * 5, 13 + k * 5];
    const tipos = tiposDe(g.tipos);
    const medalla = (typeof g.medalla === 'string' && g.medalla ? g.medalla : `MEDALLA ${MAYUS(ciudad)}`).slice(0, 30);
    puestos.forEach((o, j) => {
      const clave = o.lider ? `auto-gim-${k}` : `auto-gim-${k}-${j}`;
      const azar = new Azar(semilla(`${conf.region}:${clave}`));
      if (o.lider) {
        const clase = typeof g.clase === 'string' && filas.has(g.clase) ? g.clase : elegirClase(CLASES_LIDER, azar);
        const s = spriteDe(clase, azar);
        const nombre = (typeof g.lider === 'string' && g.lider ? g.lider : `LÍDER ${MAYUS(ciudad)}`).slice(0, 24);
        const equipo = armarEquipo(cat, { tipos, niveles: [min, max], azar, n: Math.min(6, 2 + Math.floor(k / 2)) });
        p.entrenadores.push({
          clave, tipo: 'lider', mapa: o.id, x: o.x, y: o.y, s, dir: o.dir, mov: 'quieto', vista: 0, nombre, estilo: 'gimnasio',
          medalla, requiere: k - 1,
          reto: [`Soy ${nombre}. Si quieres la ${medalla}, ¡tendrás que ganármela!`],
          vencido: [`¡Bien hecho! La ${medalla} es tuya.`],
          equipo,
        });
        lideres.push({ k, ciudad, clave, mapa: o.id, x: o.x, y: o.y, entrenadores: puestos.length - 1 });
        return;
      }
      const clase = elegirClase(lista(conf.ambientes?.gimnasio).length ? lista(conf.ambientes.gimnasio) : CLASES_GIMNASIO, azar);
      const s = spriteDe(clase, azar);
      const equipo = armarEquipo(cat, { tipos, niveles: [Math.max(2, min - 4), Math.max(2, max - 3)], azar });
      p.entrenadores.push({
        clave, tipo: 'ruta', mapa: o.id, x: o.x, y: o.y, s, dir: o.dir, mov: 'quieto', vista: o.vista ?? 3,
        nombre: nombrePara(clase, s, clave), estilo: 'entrenador',
        reto: frase(clase, 'reto', azar) ?? ['¡Para llegar al LÍDER tendrás que pasar por mí!'],
        vencido: frase(clase, 'vencido', azar) ?? ['¡El LÍDER es mucho más fuerte que yo!'], equipo,
      });
    });
  });

  // ------------------------------------------------------------------------------------------- la liga
  const liga = conf.liga;
  const guardias = [];
  if (liga && typeof liga === 'object') {
    const vest = porId.get(liga.vestibulo);
    const salas = lista(liga.salas).filter((s) => porId.has(s?.mapa));
    const [sx, sy, sd] = lista(liga.salida);
    const salida = vest && esEntero(sx, 0, vest.ancho - 1) && esEntero(sy, 0, vest.alto - 1) ? { mapa: vest.id, x: sx, y: sy, dir: esEntero(sd, 1, 4) ? sd : 2 } : null;
    if (!vest || !salida || salas.length !== lista(liga.salas).length || !salas.length) avisos.push('La liga de la receta tiene un mapa que no existe o le falta la salida; no se puso.');
    else {
      for (const i of lista(liga.ocultar)) ocultar(vest.id, i);
      const total = gimnasios.length;
      const claves = salas.map((_, i) => `auto-liga-${i + 1}`);
      const llegada = (s) => ({ mapa: s.mapa, x: s.llegada[0], y: s.llegada[1], dir: 2 });
      salas.forEach((s, i) => {
        const m = porId.get(s.mapa);
        m.npcs.forEach((x, j) => { if (x) ocultar(m.id, j); }); // en las salas solo está el nuevo
        const campeon = s.campeon === true || i === salas.length - 1;
        const azar = new Azar(semilla(`${conf.region}:${claves[i]}`));
        const niveles = lista(liga.niveles)[i];
        const [min, max] = Array.isArray(niveles) && esEntero(niveles[0], 1, 100) && esEntero(niveles[1], niveles[0], 100) ? niveles : [50 + i * 2, 54 + i * 2];
        const clase = elegirClase(lista(conf.ambientes?.final).length ? lista(conf.ambientes.final) : CLASES_LIDER, azar);
        const nombre = s.nombre || (campeon ? 'CAMPEÓN' : `ALTO MANDO ${i + 1}`);
        p.entrenadores.push({
          clave: claves[i], tipo: 'liga', mapa: m.id, x: s.en[0], y: s.en[1], s: spriteDe(clase, azar), dir: 1, mov: 'quieto', vista: 0,
          nombre, estilo: campeon ? 'jefe' : 'gimnasio', requiere: total, ...(i ? { antes: [claves[i - 1]] } : {}),
          luego: campeon ? salida : llegada(salas[i + 1]), salida, ...(campeon ? { campeon: true } : {}),
          reto: campeon ? [`Así que llegaste hasta aquí. Soy el CAMPEÓN de ${region}. ¡Veamos de qué estás hecho!`]
            : [`Soy ${nombre} de la LIGA de ${region}. ¡Nadie pasa sin ganarme!`],
          vencido: campeon ? [`¡Increíble! Desde hoy eres CAMPEÓN de ${region}.`] : ['¡Sigue adelante! Lo que viene es más difícil.'],
          equipo: armarEquipo(cat, { tipos: tiposDe(lista(liga.tipos)[i]), niveles: [min, max], azar, n: campeon ? 6 : 5 }),
        });
      });
      lista(liga.guardias).forEach(([x, y, dir], i) => {
        const t = {
          clave: `auto-guardia-${i + 1}`, mapa: vest.id, x, y, s: esEntero(liga.sprite, 0, sprites.length - 1) ? liga.sprite : 0,
          dir: esEntero(dir, 1, 4) ? dir : 1, nombre: 'GUARDIA', requiere: total, destino: llegada(salas[0]),
          textos: [`¡Tienes las ${total} MEDALLAS! El ALTO MANDO te espera. ¡Mucha suerte!`],
          falta: `Solo pasan quienes tienen las ${total} MEDALLAS de ${region}.`,
        };
        p.transportes.push(t);
        guardias.push(t);
      });
      p.liga = { salas: salas.map((s) => s.mapa), salida };
    }
  }

  // ------------------------------------------------------------------------------------------- transportes
  lista(conf.transportes).forEach((t, i) => {
    const m = porId.get(t?.mapa), [x, y, dir] = lista(t?.en), [a, ax, ay, adir] = lista(t?.a);
    if (!m || !porId.has(a)) { avisos.push(`Transporte ${i + 1} (${t?.nombre ?? '?'}): un mapa no existe; no se puso.`); return; }
    for (const j of lista(t.ocultar)) ocultar(m.id, j);
    p.transportes.push({
      clave: `auto-viaje-${i + 1}`, mapa: m.id, x, y, s: esEntero(t.s, 0, sprites.length - 1) ? t.s : 0, dir: esEntero(dir, 1, 4) ? dir : 1,
      nombre: typeof t.nombre === 'string' ? t.nombre : 'GUÍA', requiere: esEntero(t.requiere, 0, 50) ? t.requiere : 0,
      destino: { mapa: a, x: ax, y: ay, dir: esEntero(adir, 1, 4) ? adir : 1 },
      textos: lista(t.textos).length ? lista(t.textos) : ['¿Te llevo?'], ...(t.con ? { con: t.con } : {}), ...(t.opcion ? { opcion: t.opcion } : {}), ...(typeof t.falta === 'string' ? { falta: t.falta } : {}),
    });
  });
  if (!p.transportes.length) delete p.transportes;

  // ------------------------------------------------------------------------------------------- ¿se puede jugar?
  if (Array.isArray(inicio) && porId.has(inicio[0])) {
    const r = revisarOrden({ porId, p, mo, inicio, lideres, guardias, total: gimnasios.length, oculto, ocultar });
    resumen.push(...r.lineas);
    avisos.push(...r.avisos);
  }
  resumen.unshift(...lideres.map((l) => `  Gimnasio ${l.k}: ${l.ciudad.padEnd(14)} líder en ${l.mapa} (${l.x},${l.y}) y ${l.entrenadores} entrenadores`));
  return { proyecto: p, resumen, avisos };
}

// Con cada número de medallas, ¿se llega al siguiente líder (y al final, a la liga)? Si no, oculta a los NPCs de la
// historia que tapan el camino (los menos posibles: caminoMasBarato). Devuelve { lineas, avisos }.
// carros: viajes que no ocupan casilla (alcance.mjs, viajesDeCarros)
export function revisarOrden({ porId, p, mo, inicio, lideres, guardias = [], total = lideres.length, oculto, ocultar, carros = [] }) {
  const lineas = [], avisos = [];
  const proyectoEn = new Map(); // id -> Set(k) de los del proyecto (entrenadores y transportes)
  for (const e of [...(p.entrenadores || []), ...(p.transportes || [])]) {
    const m = porId.get(e.mapa);
    if (!m) continue;
    if (!proyectoEn.has(m.id)) proyectoEn.set(m.id, new Set());
    proyectoEn.get(m.id).add(e.y * m.ancho + e.x);
  }
  // quién de la ROM está parado ahí (los que pasean se apartan)
  const romEn = (m, x, y) => m.npcs.findIndex((n, i) => n && n.x === x && n.y === y && !oculto(m.id, i) && n.mov !== 'pasear');
  const objetivos = [...lideres.map((l) => ({ nombre: `el líder ${l.k} (${l.ciudad})`, mapa: l.mapa, x: l.x, y: l.y, medallas: l.k - 1 })),
    ...(guardias.length ? [{ nombre: 'la liga', mapa: guardias[0].mapa, x: guardias[0].x, y: guardias[0].y, medallas: total }] : [])];
  const quitados = [];
  for (const o of objetivos) {
    const k = o.medallas;
    // 0: se pasa; 1: alguien de la historia que se puede ocultar; Infinity: no se pasa
    const costo = (id, x, y) => {
      const m = porId.get(id);
      if (proyectoEn.get(id)?.has(y * m.ancho + x)) return Infinity;
      const i = romEn(m, x, y);
      if (i < 0) return 0;
      const n = m.npcs[i];
      if (n.mo) return (mo[n.mo] ?? 0) <= k ? 0 : Infinity; // árboles y rocas: con su MO se quitan
      return n.enfermera || n.tienda ? Infinity : 1;
    };
    const meta = (id, x, y) => id === o.mapa && Math.abs(x - o.x) + Math.abs(y - o.y) === 1;
    const viajes = (p.transportes || []).filter((t) => (t.requiere ?? 0) <= k).concat(carros);
    const camino = caminoMasBarato(porId, inicio, costo, meta, puedeCon(mo, k), viajes);
    if (!camino) {
      avisos.push(`Con ${k} ${k === 1 ? 'medalla' : 'medallas'} no se llega a ${o.nombre}: revisa el orden, las MO (mo) o pon un transporte.`);
      continue;
    }
    for (const [id, x, y] of camino) {
      const m = porId.get(id), i = romEn(m, x, y);
      if (i < 0) continue;
      ocultar(id, i);
      quitados.push(`${m.nombre} (${id}) #${i} en ${x},${y}`);
    }
  }
  if (quitados.length) lineas.push(`  Oculté ${quitados.length} NPCs de la historia que tapaban el camino: ${quitados.join('; ')}`);
  return { lineas, avisos };
}
