// Entrenadores de Mayab: (1) el armador, que al generar la región convierte en entrenador de verdad a cada NPC
// marcado `entrenador` (los de los diseños y los que vienen en los gimnasios y cuevas de la ROM) siguiendo
// historia/entrenadores.json, y (2) el revisor, que dice de cada uno qué ve, con qué pelea y qué le falta.
//
// Uso:  node herramientas/entrenadores.mjs                 revisa a todos (sale con error si hay problemas)
//       node herramientas/entrenadores.mjs --problemas     solo los que tienen algo mal
//       node herramientas/entrenadores.mjs --mapa sacbe-1  dibuja en texto los mapas de ese lugar (o un id: 100.8)
//
// historia/entrenadores.json:
//   porDefecto    { vista, vistaMinima, cuantos }: casillas que ve quien no lo dice, el mínimo para todos y
//                 cuántos Pokémon lleva
//   clases        { graphicsId del sprite: "CLASE" } para nombrar a los que vienen de la ROM ("CLASE Nombre")
//   ellas         graphicsId de los sprites de mujer (les tocan los nombres de "ella")
//   nombres       { el: [...], ella: [...] } nombres de pila que se reparten (siempre el mismo para cada entrenador)
//   reglas        [{ en? (instancia de mundo.json: "15.1@gym-progreso"), lugar?, ... }] se aplican en orden a los
//                 entrenadores de esos mapas (sin `en` ni `lugar`: a todos); la de más abajo gana. Cada una puede traer:
//                   gimnasio: n        del tipo del gimnasio n, un poco abajo del nivel de su líder
//                   tipo: "Agua"       especies de ese tipo de las zonas salvajes de su altura
//                   especies: [...]    nombres en inglés (como en mayab.json)
//                   zona: lugar        los salvajes de ese lugar
//                   niveles: [a, b]    cuantos, vista, estilo ("entrenador", "malo", "gimnasio", "rival", "jefe"),
//                   nombre (fijo para todos), clase, vencido: [textos]
//                 Sin nada de eso, pelean con los salvajes de su lugar (zonasSalvajes de mayab.json).
//   entrenadores  { clave: lo mismo que una regla, y además equipo: [{ especie, nivel, movs? }] (escrito a mano),
//                 dir, mov ("quieto" o "mirar"), reto: [textos], quitar: true (deja de ser entrenador) }
// La clave de cada uno sale en el revisor: la de un diseño es "<diseño>-<número>" y la de uno de la ROM,
// "<instancia>-<número del NPC>" con guiones ("15-1-gym-progreso-2"). Es lo que se guarda al vencerlo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TIPOS, DIRECCIONES, prepararMapa, puedePisar, celda } from '../publico/reglas.js';
import { equipoDe, casillasQueVe, CLAVE_ENTRENADOR, ESTILOS_ENTRENADOR, VISTA_MAX } from '../servidor/entrenadores.mjs';

const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const lista = (v) => (v === undefined || v === null ? [] : [].concat(v));
const NOMBRE_EN_TEXTO = /^(\p{Lu}{2,12}): /u; // "DULCE: ¡Hola!" -> se llama DULCE

export function leerReglas(dirHistoria) {
  const f = path.join(dirHistoria, 'entrenadores.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
}

// "15.1@gym-progreso" + 2 -> "15-1-gym-progreso-2"
export function claveDe(instancia, numero) {
  const base = String(instancia).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${base.slice(0, 40 - String(numero).length - 1)}-${numero}`;
}

function numeroDe(texto) {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

// ---------------------------------------------------------------------------------------------- el armador
// conf: historia/entrenadores.json; mundo y mayab: los de historia/; especies: datos/combate/especies.json (o []);
// sprites: indice.npcs (fila de la hoja -> { g: graphicsId }).
export function crearArmador({ conf = {}, mundo = {}, mayab = {}, especies = [], sprites = [] }) {
  const avisos = [];
  const usadas = new Set();
  const llamados = new Set(); // "CLASE Nombre" ya repartidos (que no haya dos iguales)
  const porDefecto = conf.porDefecto ?? {};
  const ellas = new Set(lista(conf.ellas));
  // nombres de pila para ese sprite: { el: [...], ella: [...] } según `ellas`, o una sola lista para todos
  const nombresPara = (g) => lista(Array.isArray(conf.nombres) ? conf.nombres : conf.nombres?.[ellas.has(g) ? 'ella' : 'el'])
    .filter((x) => typeof x === 'string' && x);
  const porNombre = new Map();
  especies.forEach((e, sp) => { if (e?.sel && e.n && !porNombre.has(e.n)) porNombre.set(e.n, sp); });
  const zonas = mayab.zonasSalvajes ?? {};
  const nivelesDe = (lugar) => {
    const n = mundo.niveles?.[lugar];
    if (Array.isArray(n) && esEntero(n[0], 1, 100) && esEntero(n[1], n[0], 100)) return n;
    const cap = Number.isInteger(mundo.capitulos?.[lugar]) ? mundo.capitulos[lugar] : 0;
    return [3 + cap * 4, 6 + cap * 4]; // lo mismo que usa mayab.mjs para los salvajes
  };
  const ids = (nombres) => [...new Set(lista(nombres).map((n) => porNombre.get(n)).filter(Number.isInteger))];
  // especies de un tipo: las de las zonas salvajes de esa altura (o, si no hay, las de cualquier zona)
  const deTipo = (tipo, tope) => {
    const t = TIPOS.indexOf(tipo);
    if (t < 0) return [];
    const de = (cumple) => ids(Object.entries(zonas).filter(([lugar]) => cumple(lugar)).flatMap(([, l]) => l)).filter((sp) => especies[sp]?.t?.includes(t));
    const cerca = de((lugar) => nivelesDe(lugar)[1] <= tope + 6);
    return cerca.length ? cerca : de(() => true);
  };

  // La reserva de especies y los niveles que le tocan con esa regla en ese lugar: { especies, niveles } o null
  function reserva(r, lugar, quien) {
    const [, tope] = nivelesDe(lugar);
    let niveles = [Math.max(1, tope - 1), Math.min(100, tope + 1)], sps = [];
    const gim = r.gimnasio !== undefined ? (mayab.gimnasios || []).find((g) => g.n === r.gimnasio) : null;
    if (r.gimnasio !== undefined && !gim) avisos.push(`${quien}: no existe el gimnasio ${r.gimnasio}`);
    if (gim) {
      const lider = Math.min(...gim.equipo.map((s) => s.nivel));
      niveles = [Math.max(1, lider - 4), Math.max(1, lider - 2)];
      sps = deTipo(gim.tipo, niveles[1]);
      if (!sps.length) sps = ids(gim.equipo.map((s) => s.especie));
    }
    if (Array.isArray(r.niveles) && esEntero(r.niveles[0], 1, 100) && esEntero(r.niveles[1], r.niveles[0], 100)) niveles = [r.niveles[0], r.niveles[1]];
    else if (r.niveles !== undefined) avisos.push(`${quien}: niveles debe ser [mínimo, máximo]`);
    if (r.especies !== undefined) {
      sps = ids(r.especies);
      const faltan = lista(r.especies).filter((n) => !porNombre.has(n));
      if (faltan.length && porNombre.size) avisos.push(`${quien}: no conozco a ${faltan.join(', ')}`);
    } else if (r.tipo !== undefined && !gim) {
      sps = deTipo(r.tipo, niveles[1]);
      if (!TIPOS.includes(r.tipo)) avisos.push(`${quien}: no existe el tipo ${r.tipo}`);
    } else if (r.zona !== undefined && !gim) sps = ids(zonas[r.zona]);
    if (!sps.length && !gim && r.especies === undefined && r.tipo === undefined && r.zona === undefined) sps = ids(zonas[lugar]);
    return sps.length ? { especies: sps, niveles } : null;
  }

  // i: { clave (instancia), lugar }; d: el mapa ya armado (sus NPCs se cambian aquí mismo)
  function aplicar(i, d) {
    const reglas = lista(conf.reglas).filter((r) => r && typeof r === 'object'
      && (r.en === undefined || lista(r.en).includes(i.clave)) && (r.lugar === undefined || lista(r.lugar).includes(i.lugar)));
    const salida = [];
    for (const n of d.npcs || []) {
      if (!n?.entrenador) { salida.push(n); continue; }
      const clave = typeof n.ruta === 'string' && CLAVE_ENTRENADOR.test(n.ruta) ? n.ruta : claveDe(i.clave, n.i);
      const propio = conf.entrenadores?.[clave] ?? {};
      const r = Object.assign({}, ...reglas, propio);
      const quien = `entrenador ${clave} (${d.nombre})`;
      if (usadas.has(clave)) { avisos.push(`${quien}: clave repetida; se queda como NPC normal`); salida.push({ ...n, ruta: undefined }); continue; }
      const t = { ...n };
      delete t.ruta; delete t.equipo;
      if (r.quitar === true) { delete t.entrenador; salida.push(t); continue; }
      // lo que dice
      if (r.reto !== undefined) t.textos = lista(r.reto).map(String);
      // cómo se llama: el que ya trae (los de los diseños), el de la regla, el que dice su propio texto o clase + nombre
      let nombre = propio.nombre ?? n.nombre ?? r.nombre;
      const dicho = NOMBRE_EN_TEXTO.exec(t.textos?.[0] ?? '');
      if (dicho) { // el servidor le pone "NOMBRE: " a lo que dice: aquí se le quita para que no salga dos veces
        t.textos = [t.textos[0].slice(dicho[0].length), ...t.textos.slice(1)];
        nombre ??= dicho[1];
      }
      if (!nombre) {
        const g = sprites[n.s]?.g;
        const clase = r.clase ?? conf.clases?.[g] ?? 'ENTRENADOR';
        const nombres = nombresPara(g);
        // el suyo sale de su clave (siempre el mismo); si ya hay otro igual, el siguiente de la lista
        let pila = '';
        for (let k = 0, h = numeroDe(clave); k < nombres.length && (!pila || llamados.has(`${clase} ${pila}`)); k++) pila = nombres[(h + k) % nombres.length];
        nombre = pila ? `${clase} ${pila}` : clase;
        llamados.add(nombre);
      }
      t.nombre = String(nombre).slice(0, 30);
      // qué tan lejos ve
      const minimo = esEntero(porDefecto.vistaMinima, 1, VISTA_MAX) ? porDefecto.vistaMinima : 1;
      const base = esEntero(n.vista, 1, VISTA_MAX) ? n.vista : esEntero(porDefecto.vista, 1, VISTA_MAX) ? porDefecto.vista : 3;
      t.vista = esEntero(r.vista, 1, VISTA_MAX) ? r.vista : Math.max(base, minimo);
      t.cuantos = [propio.cuantos, n.cuantos, r.cuantos, porDefecto.cuantos, 2].find((v) => esEntero(v, 1, 6));
      if ([1, 2, 3, 4].includes(r.dir)) t.dir = r.dir;
      if (r.mov === 'quieto' || r.mov === 'mirar') { t.mov = r.mov; if (r.mov === 'mirar' && !Array.isArray(t.dirs)) t.dirs = [1, 2, 3, 4]; }
      if (r.vencido !== undefined) t.vencido = lista(r.vencido).map(String);
      if (r.estilo !== undefined) { if (ESTILOS_ENTRENADOR.has(r.estilo)) t.estilo = r.estilo; else avisos.push(`${quien}: no existe el estilo ${r.estilo}`); }
      // con qué pelea
      if (Array.isArray(r.equipo)) {
        const sets = r.equipo.map((s) => ({ especie: porNombre.get(s?.especie), nivel: s?.nivel, ...(Array.isArray(s?.movs) ? { movs: s.movs.map(String) } : {}) }))
          .filter((s) => Number.isInteger(s.especie) && esEntero(s.nivel, 1, 100));
        if (sets.length !== r.equipo.length && porNombre.size) avisos.push(`${quien}: en su equipo hay especies o niveles que no valen`);
        if (sets.length) t.equipo = { sets };
      }
      if (!t.equipo) {
        const res = reserva(r, i.lugar, quien);
        if (res) t.equipo = res;
      }
      if (!t.equipo && !d.encuentros?.ranuras?.length) { // ni regla, ni zona, ni salvajes en su mapa: solo habla
        if (porNombre.size) avisos.push(`${quien}: no tiene con qué pelear (ponle una regla en historia/entrenadores.json); se queda como NPC normal`);
        salida.push(t);
        continue;
      }
      t.ruta = clave;
      usadas.add(clave);
      salida.push(t);
    }
    d.npcs = salida;
  }
  return { aplicar, avisos, get total() { return usadas.size; } };
}

// ---------------------------------------------------------------------------------------------- el revisor
// mapas: [mapa] (los de la región, como salen de datos/mapas); datos: DatosCombate o null.
// Devuelve { entrenadores: [{ clave, mapa, lugar, nombre, x, y, dir, mov, vista, ve, alcanzables, equipo, estilo, problemas }], mudos, problemas }
export function revisarEntrenadores({ mapas, datos = null }) {
  const entrenadores = [], mudos = [], problemas = [], claves = new Map();
  for (const crudo of mapas) {
    const m = crudo.puertasSet ? crudo : prepararMapa(structuredClone(crudo));
    const gente = new Set(m.npcs.filter(Boolean).map((n) => `${n.x},${n.y}`));
    const libre = (x, y) => celda(m, x, y) !== null && puedePisar(m, x, y, 0) && !gente.has(`${x},${y}`);
    // por dónde se entra al mapa: sus bordes conectados y lo que rodea a sus puertas
    const entradas = [];
    for (const c of m.conexiones) {
      if (c.dir === 1 || c.dir === 2) { const y = c.dir === 1 ? m.alto - 1 : 0; for (let x = 0; x < m.ancho; x++) if (libre(x, y)) entradas.push([x, y]); }
      else { const x = c.dir === 4 ? m.ancho - 1 : 0; for (let y = 0; y < m.alto; y++) if (libre(x, y)) entradas.push([x, y]); }
    }
    for (const w of m.warps || []) {
      if (!w || w.a === '0.0') continue;
      for (const [x, y] of [[w.x, w.y], [w.x, w.y + 1], [w.x, w.y - 1], [w.x + 1, w.y], [w.x - 1, w.y]]) if (libre(x, y)) entradas.push([x, y]);
    }
    if (Array.isArray(m.inicio)) entradas.push(m.inicio);
    const llega = new Set(entradas.map(([x, y]) => `${x},${y}`));
    const cola = [...entradas];
    for (let k = 0; k < cola.length; k++) {
      const [x, y] = cola[k];
      for (const [dx, dy] of Object.values(DIRECCIONES)) {
        const c = `${x + dx},${y + dy}`;
        if (!llega.has(c) && libre(x + dx, y + dy)) { llega.add(c); cola.push([x + dx, y + dy]); }
      }
    }
    for (const n of m.npcs) {
      if (!n?.entrenador) continue;
      if (!n.ruta) { mudos.push({ mapa: m.id, nombre: m.nombre, i: n.i, x: n.x, y: n.y }); continue; }
      const mal = [];
      if (!CLAVE_ENTRENADOR.test(n.ruta)) mal.push('su clave no vale (solo minúsculas, números y guiones, hasta 40)');
      if (claves.has(n.ruta)) mal.push(`su clave se repite en ${claves.get(n.ruta)}`);
      claves.set(n.ruta, m.id);
      const ocupada = (x, y) => gente.has(`${x},${y}`);
      const dirs = n.mov === 'mirar' && Array.isArray(n.dirs) && n.dirs.length ? n.dirs : [n.dir];
      const ve = casillasQueVe(m, n, n.x, n.y, n.dir, ocupada);
      const todo = dirs.flatMap((d) => casillasQueVe(m, n, n.x, n.y, d, ocupada));
      const alcanzables = todo.filter(([x, y]) => llega.has(`${x},${y}`)).length;
      if (!todo.length) mal.push('no ve ninguna casilla: tiene una pared o a alguien enfrente (cámbiale dir)');
      else if (!alcanzables) mal.push('nadie puede llegar a las casillas que ve');
      let equipo = null;
      if (datos) {
        const r = equipoDe(datos, n, m);
        if (!r) mal.push('no tiene con qué pelear (ni equipo, ni reserva, ni salvajes en su mapa)');
        else equipo = r.sets.map((s) => ({ especie: datos.nombreEspecie(s.especie), nivel: s.nivel }));
      }
      if (!n.textos?.length) mal.push('no dice nada al retarte');
      const e = {
        clave: n.ruta, mapa: m.id, mapaNombre: m.nombre, lugar: m.lugar ?? null, nombre: n.nombre ?? 'ENTRENADOR', i: n.i, x: n.x, y: n.y,
        dir: n.dir, mov: n.mov, vista: n.vista ?? 3, ve: ve.length, alcanzables, equipo, estilo: n.estilo ?? 'entrenador', problemas: mal,
      };
      entrenadores.push(e);
      for (const p of mal) problemas.push(`${e.clave} (${e.nombre}, ${m.nombre} ${m.id}): ${p}`);
    }
  }
  return { entrenadores, mudos, problemas };
}

// El mapa en texto: # pared, . suelo, " hierba, W puerta, N alguien, T entrenador y ! lo que ve
export function dibujarEnTexto(crudo) {
  const m = crudo.puertasSet ? crudo : prepararMapa(structuredClone(crudo));
  const gente = new Map(m.npcs.filter(Boolean).map((n) => [`${n.x},${n.y}`, n]));
  const ve = new Set();
  for (const n of m.npcs) {
    if (!n?.ruta) continue;
    const dirs = n.mov === 'mirar' && Array.isArray(n.dirs) && n.dirs.length ? n.dirs : [n.dir];
    for (const d of dirs) for (const [x, y] of casillasQueVe(m, n, n.x, n.y, d, (cx, cy) => gente.has(`${cx},${cy}`))) ve.add(`${x},${y}`);
  }
  const puertas = new Set((m.warps || []).filter(Boolean).map((w) => `${w.x},${w.y}`));
  const filas = [`${m.id} ${m.nombre} (${m.ancho}x${m.alto})`,
    `    ${Array.from({ length: m.ancho }, (_, x) => (x % 10 === 0 ? (x / 10) % 10 : ' ')).join('')}`,
    `    ${Array.from({ length: m.ancho }, (_, x) => x % 10).join('')}`];
  for (let y = 0; y < m.alto; y++) {
    let s = '';
    for (let x = 0; x < m.ancho; x++) {
      const k = `${x},${y}`, n = gente.get(k);
      if (n) s += n.ruta ? 'T' : 'N';
      else if (puertas.has(k)) s += 'W';
      else if (ve.has(k)) s += '!';
      else if (!puedePisar(m, x, y, 0)) s += '#';
      else s += m.hierbaSet.has(y * m.ancho + x) ? '"' : '.';
    }
    filas.push(`${String(y).padStart(3)} ${s}`);
  }
  return filas.join('\n');
}

async function main() {
  const AQUI = path.dirname(fileURLToPath(import.meta.url));
  const DATOS = path.join(AQUI, '..', 'datos');
  const args = process.argv.slice(2);
  let indice;
  try { indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')); } catch { /* sin datos */ }
  if (!indice?.mayab) { console.error('Faltan los datos de Mayab: corre primero el extractor con tu ROM.'); process.exit(1); }
  const grupo = `${indice.mayab.grupo}.`;
  const mapas = Object.keys(indice.mapas).filter((id) => id.startsWith(grupo))
    .map((id) => JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8')));
  const { cargarDatos } = await import('../servidor/combate/datos.mjs');
  const datos = cargarDatos(path.join(DATOS, 'combate'));
  if (!datos) console.warn('Aviso: sin datos de combate no se pueden revisar los equipos.');
  const pedido = args.includes('--mapa') ? args[args.indexOf('--mapa') + 1] : null;
  if (pedido) {
    const elegidos = mapas.filter((m) => m.id === pedido || m.lugar === pedido || m.diseno === pedido);
    if (!elegidos.length) { console.error(`No hay mapas de Mayab con id, lugar o diseño "${pedido}".`); process.exit(1); }
    for (const m of elegidos) console.log(`${dibujarEnTexto(m)}\n`);
  }
  const r = revisarEntrenadores({ mapas: pedido ? mapas.filter((m) => m.id === pedido || m.lugar === pedido || m.diseno === pedido) : mapas, datos });
  const soloMalos = args.includes('--problemas');
  let antes = '';
  for (const e of r.entrenadores) {
    if (soloMalos && !e.problemas.length) continue;
    if (e.mapa !== antes) { console.log(`\n${e.mapa}  ${e.mapaNombre}  (${e.lugar})`); antes = e.mapa; }
    const equipo = e.equipo ? e.equipo.map((s) => `${s.especie} ${s.nivel}`).join(', ') : '?';
    console.log(`  ${e.clave.padEnd(24)} ${e.nombre.padEnd(26)} (${e.x},${e.y}) ${'_↓↑←→'[e.dir]}${e.mov === 'mirar' ? ' gira' : e.mov === 'pasear' ? ' pasea' : ''} `
      + `vista ${e.vista}, ve ${e.ve}${e.estilo !== 'entrenador' ? `, ${e.estilo}` : ''}: ${equipo}`);
    for (const p of e.problemas) console.log(`      PROBLEMA: ${p}`);
  }
  if (r.mudos.length) {
    console.log('\nMarcados como entrenador pero sin reto (solo hablan):');
    for (const x of r.mudos) console.log(`  ${x.mapa} ${x.nombre}: NPC ${x.i} en (${x.x},${x.y})`);
  }
  console.log(`\n${r.entrenadores.length} entrenadores, ${r.problemas.length} problemas, ${r.mudos.length} que solo hablan.`);
  if (r.problemas.length || r.mudos.length) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
