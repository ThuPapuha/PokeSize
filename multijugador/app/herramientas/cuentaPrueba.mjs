// Una cuenta de PRUEBA con todo hecho y desbloqueado, para probar el juego sin jugarlo entero:
// - en Kanto, Johto y Hoenn: la historia terminada, las 8 medallas, la LIGA ganada (es CAMPEÓN), todos los
//   entrenadores vencidos, todos los lugares visitados (colectivos y paradas) y aparece junto al MARINERO del barco
//   a la ISLA COLISEO;
// - equipo de 6 a nivel 100 (Mega, Z, Dinamax y Tera, y entre todos CORTE, GOLPE ROCA, FUERZA, SURF, CASCADA y VUELO) y una
//   caja con más POKéMON fuertes, un DITTO para la GUARDERÍA y dos a punto de evolucionar;
// - la Pokédex completa, 999 999 de dinero y la mochila con todas las MT y MO, medicinas, POKé BALLS, megapiedras,
//   cristales Z, piedras evolutivas, objetos para llevar, los objetos clave de las mecánicas y 3 AMULETOS IRIS;
// - con --admin, también es admin (panel K).
// Sin región: la eliges al entrar (las tres están completas). Con --region queda puesta (y se puede cambiar
// volviendo a correr esto).
//
// Uso (con el SERVIDOR APAGADO: el servidor tiene las cuentas en memoria y al guardar pisaría este cambio):
//   node herramientas/cuentaPrueba.mjs <archivo de cuentas> <Nombre> [--region hoenn|kanto|johto] [--admin <admin.json>]
//     [--nueva-contrasena]
// Si la cuenta no existe se crea con una contraseña al azar; si ya existe se pone al día y conserva la suya (salvo
// con --nueva-contrasena). El nombre y la contraseña quedan en <carpeta del archivo>/prueba-<nombre>.txt.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { validarEquipo, curvaDe } from '../servidor/combate/pokemon.mjs';
import { Cuentas } from '../servidor/cuentas.mjs';
import { movsPorNivel } from '../servidor/historia.mjs';
import { lugarDe } from '../servidor/historias.mjs';
import { aBits } from '../servidor/social.mjs';
import { MAX_DINERO } from '../servidor/mochila.mjs';
import { CLAVE_ENTRENADOR } from '../servidor/entrenadores.mjs';
import { DIRECCIONES, OPUESTA } from '../publico/reglas.js';
import { expParaNivel } from '../publico/crecimiento.js';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REGIONES = ['hoenn', 'kanto', 'johto'];
const MO = ['Cut', 'Rock Smash', 'Strength', 'Surf', 'Waterfall', 'Fly'];

// El equipo: [especie, objeto, naturaleza, EV (ps, at, df, ae, de, ve), shiny, movimientos en orden de preferencia].
// Si alguno no se puede (su especie no lo aprende), se usa el siguiente de la lista; luego los de su nivel.
// Naturalezas: 3 Firme, 10 Miedosa, 13 Alegre, 15 Modesta.
const EQUIPO = [
  ['Charizard', 'Charizardite Y', 10, [4, 0, 0, 252, 0, 252], true, ['Flamethrower', 'Fly', 'Solar Beam', 'Focus Blast', 'Dragon Pulse', 'Earthquake']],
  ['Garchomp', 'Dragonium Z', 13, [4, 252, 0, 0, 0, 252], false, ['Dragon Claw', 'Earthquake', 'Stone Edge', 'Swords Dance', 'Dragon Rush', 'Crunch', 'Fire Blast']],
  ['Lapras', 'Leftovers', 15, [252, 0, 0, 252, 4, 0], false, ['Surf', 'Waterfall', 'Ice Beam', 'Thunderbolt', 'Body Slam']],
  ['Venusaur', 'Venusaurite', 15, [252, 0, 4, 252, 0, 0], false, ['Giga Drain', 'Sludge Bomb', 'Cut', 'Synthesis', 'Earthquake']],
  ['Lucario', 'Focus Sash', 10, [4, 0, 0, 252, 0, 252], false, ['Close Combat', 'Aura Sphere', 'Flash Cannon', 'Rock Smash', 'Extreme Speed', 'Nasty Plot', 'Swords Dance']],
  ['Tyranitar', 'Choice Band', 3, [4, 252, 0, 0, 0, 252], false, ['Stone Edge', 'Crunch', 'Strength', 'Earthquake', 'Rock Smash']],
];
// La caja: más POKéMON fuertes (nivel 100, movimientos de su nivel)
const CAJA = ['Mewtwo', 'Rayquaza', 'Kyogre', 'Groudon', 'Lugia', 'Ho-Oh', 'Metagross', 'Salamence', 'Dragonite', 'Gengar', 'Gyarados', 'Pikachu',
  'Ditto', 'Blaziken', 'Swampert', 'Sceptile', 'Typhlosion', 'Feraligatr', 'Meganium', 'Blastoise', 'Snorlax', 'Alakazam', 'Scizor', 'Lucario', 'Togekiss'];
const CRECEN = [['Charmander', 15], ['Magikarp', 19]]; // evolucionan al subir un nivel (con un CARAMELO RARO)
// La mochila: bolsillos enteros (b de objetos-info.json) y cuántos de cada uno
const BOLSILLOS = { 100: 1, 2: 99, 3: 99, 8: 1, 9: 1, 6: 5 }; // MT y MO, medicinas, balls, megapiedras, cristales Z, evolutivos
const SUELTOS = {
  'Mega Ring': 1, 'Z-Power Ring': 1, 'Dynamax Band': 1, 'Tera Orb': 1, 'Shiny Charm': 3, 'Exp. Share': 1, 'Max Repel': 99, 'Escape Rope': 20,
  'Coin Case': 1, 'Mach Bike': 1, 'Rare Candy': 20, Everstone: 2, 'Destiny Knot': 2,
  Leftovers: 3, 'Life Orb': 3, 'Focus Sash': 3, 'Choice Band': 3, 'Choice Specs': 3, 'Choice Scarf': 3, 'Light Ball': 1, 'Assault Vest': 2,
  'Rocky Helmet': 2, 'Eviolite': 2, 'Black Sludge': 2, 'Expert Belt': 2, 'Weakness Policy': 2, 'Heavy-Duty Boots': 2, 'Lum Berry': 10, 'Sitrus Berry': 10,
};

const leerJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

// Todo lo de la cuenta menos nombre, contraseña y pases. regionesListas: [{ id, proyecto, historia }] (los JSON)
export function armarProgreso({ datos, indice, regiones }) {
  const especie = (n) => {
    const sp = datos.especies.findIndex((e) => e?.sel && e.n === n);
    if (sp < 0) throw new Error(`No existe la especie ${n}.`);
    return sp;
  };
  const obj = (en) => {
    const id = datos.idObj(en);
    if (id < 0) throw new Error(`No existe el objeto ${en}.`);
    return id;
  };
  // la mochila
  const mochila = new Map();
  datos.infoObj.forEach((o, id) => { if (o && Object.hasOwn(BOLSILLOS, o.b) && datos.objetos[id]?.n && !/^\?+$/.test(datos.objetos[id].n)) mochila.set(id, BOLSILLOS[o.b]); });
  for (const [en, n] of Object.entries(SUELTOS)) { const id = datos.idObj(en); if (id > 0) mochila.set(id, Math.max(n, mochila.get(id) ?? 0)); }
  for (const en of ['Mega Ring', 'Z-Power Ring', 'Dynamax Band', 'Tera Orb', 'Shiny Charm']) obj(en);
  if (mochila.size > 400) throw new Error(`La mochila tiene ${mochila.size} objetos distintos (máximo 400).`);
  // el equipo: movimientos que su especie puede tener con esa mochila (las MT y MO que trae)
  const set = (nombre, nivel, extra = {}) => {
    const sp = especie(nombre);
    return {
      especie: sp, nivel, exp: expParaNivel(curvaDe(datos.especie(sp)), nivel), movimientos: movsPorNivel(datos, sp, nivel),
      habilidad: 0, objeto: 0, tera: datos.especie(sp).t[0], naturaleza: 0, ivs: Array(6).fill(31), evs: [0, 0, 0, 0, 0, 0], ...extra,
    };
  };
  const equipo = EQUIPO.map(([nombre, objeto, naturaleza, evs, shiny, quiere]) => {
    const s = set(nombre, 100, { objeto: obj(objeto), naturaleza, evs, ...(shiny ? { shiny: true } : {}) });
    const legales = datos.reglas.legales(s, mochila);
    const movs = [];
    for (const en of quiere) { const m = datos.idMov(en); if (m > 0 && legales.has(m) && movs.length < 4 && !movs.includes(m)) movs.push(m); }
    for (const m of s.movimientos) if (movs.length < 4 && !movs.includes(m)) movs.push(m);
    return { ...s, movimientos: movs };
  });
  const listo = validarEquipo(datos, equipo);
  if (listo.error) throw new Error(`El equipo no vale: ${listo.error}`);
  const faltanMO = MO.filter((en) => !listo.equipo.some((s) => s.movimientos.includes(datos.idMov(en))));
  if (faltanMO.length) throw new Error(`Nadie del equipo sabe ${faltanMO.join(', ')}.`);
  const caja = [...CRECEN, ...CAJA.map((n) => [n, 100])].map(([n, nivel]) => validarEquipo(datos, [set(n, nivel)])).map((r) => {
    if (r.error) throw new Error(r.error);
    return r.equipo[0];
  });
  // la Pokédex: todas las especies que se pueden tener
  const todas = new Set();
  datos.especies.forEach((e, sp) => { if (e?.sel) todas.add(sp); });
  const dex = aBits(todas);
  // cada región: todo hecho, y en el muelle junto al MARINERO del Coliseo
  const proyectos = {};
  for (const { id, proyecto, historia } of regiones) {
    const entrenadores = proyecto.entrenadores ?? [];
    const medallas = entrenadores.filter((e) => e.tipo === 'lider' && e.medalla).map((e) => e.medalla);
    if (medallas.length < 8) throw new Error(`${id}: el proyecto tiene ${medallas.length} medallas.`);
    if (!entrenadores.some((e) => e.tipo === 'liga' && e.campeon)) throw new Error(`${id}: el proyecto no tiene CAMPEÓN.`);
    const vencidos = [...new Set(entrenadores.map((e) => e.clave).filter((k) => typeof k === 'string' && CLAVE_ENTRENADOR.test(k)))].slice(0, 2000);
    const capitulos = historia?.capitulos ?? [];
    const ultimo = capitulos.length ? capitulos[capitulos.length - 1].n + 1 : 0;
    const visitados = [...new Set(Object.values(indice.mapas).filter((m) => m?.region === id).map((m) => lugarDe(m.nombre)).filter((l) => /^[a-z0-9-]{1,64}$/.test(l)))];
    const barco = (proyecto.transportes ?? []).find((t) => t.clave === 'coliseo-barco');
    if (!barco) throw new Error(`${id}: no tiene el barco a la ISLA COLISEO.`);
    const [dx, dy] = DIRECCIONES[barco.dir];
    proyectos[id] = {
      vencidos, medallas: medallas.slice(0, 8), liga: true,
      lugar: { mapa: barco.mapa, x: barco.x + dx, y: barco.y + dy, dir: OPUESTA[barco.dir] },
      ...(historia ? {
        historia: {
          cap: ultimo, hechos: capitulos.flatMap((c) => c.pasos.map((p) => p.id)), medallas: [1, 2, 3, 4, 5, 6, 7, 8], visitados,
          inicial: null, rival: null, entrenadores: [],
        },
      } : {}),
    };
  }
  return {
    proyectos, equipo: listo.equipo, caja, movs: 1, sigue: 0, dinero: MAX_DINERO, dex: { v: dex, a: dex },
    mochila: Object.fromEntries([...mochila].map(([id, n]) => [String(id), n])),
  };
}

export function cargarRegiones(app = APP) {
  return REGIONES.map((id) => {
    const proyecto = leerJson(path.join(app, 'proyectos', `${id}.json`));
    const f = path.join(app, 'historia', `${id}.json`);
    return { id, proyecto, historia: fs.existsSync(f) ? leerJson(f) : null };
  });
}

const contrasenaAlAzar = () => {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.randomBytes(10), (b) => letras[b % letras.length]).join('');
};

async function main(args) {
  const [archivo, nombre] = args.filter((a, i) => !a.startsWith('--') && !['--region', '--admin'].includes(args[i - 1]));
  const opcion = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  if (!archivo || !nombre) {
    console.log('Uso: node herramientas/cuentaPrueba.mjs <archivo de cuentas> <Nombre> [--region hoenn|kanto|johto] [--admin <admin.json>] [--nueva-contrasena]');
    console.log('Con el servidor APAGADO (si está andando, al guardar pisa el archivo).');
    process.exit(1);
  }
  const region = opcion('--region');
  if (region && !REGIONES.includes(region)) throw new Error(`Región desconocida: ${region}.`);
  const datos = cargarDatos(path.join(APP, 'datos', 'combate'));
  const indice = leerJson(path.join(APP, 'datos', 'indice.json'));
  const progreso = armarProgreso({ datos, indice, regiones: cargarRegiones() });
  const cuentas = new Cuentas({ archivo: path.resolve(archivo) });
  let c = cuentas.cuenta(nombre), contrasena = null;
  if (!c) {
    contrasena = contrasenaAlAzar();
    const r = await cuentas.crear(nombre, contrasena, { base: 'chico', colores: {} }, 'local');
    if (r.error) throw new Error(r.error);
    c = r.cuenta;
    c.pases = []; // (el pase de crear no lo usa nadie)
  } else if (args.includes('--nueva-contrasena')) {
    contrasena = contrasenaAlAzar();
    c.sal = crypto.randomBytes(16).toString('hex');
    c.huella = await cuentas.huella(contrasena, c.sal);
    c.pases = [];
  }
  Object.assign(c, progreso, { proyectos: { ...(c.proyectos ?? {}), ...progreso.proyectos } });
  if (region) c.region = region;
  cuentas.escribir();
  if (contrasena) {
    const nota = path.join(path.dirname(path.resolve(archivo)), `prueba-${c.nombre.toLowerCase()}.txt`);
    fs.writeFileSync(nota, `Cuenta de prueba (herramientas/cuentaPrueba.mjs) en ${path.basename(archivo)}\nNombre: ${c.nombre}\nContraseña: ${contrasena}\n`, { mode: 0o600 });
    console.log(`Nombre y contraseña en ${nota}`);
  }
  const adminArchivo = opcion('--admin');
  if (adminArchivo) {
    const a = fs.existsSync(adminArchivo) ? leerJson(adminArchivo) : { admins: [], tasaShiny: 4096 };
    a.admins = Array.isArray(a.admins) ? a.admins : [];
    if (!a.admins.some((n) => typeof n === 'string' && n.toLowerCase() === c.nombre.toLowerCase())) a.admins.push(c.nombre);
    fs.writeFileSync(adminArchivo, `${JSON.stringify(a, null, 2)}\n`);
    console.log(`${c.nombre} es admin (${adminArchivo}).`);
  }
  const nombreDe = (sp) => datos.especie(sp)?.n;
  console.log(`Cuenta ${c.nombre}: ${region ? `región ${region}` : 'la región se elige al entrar'}; ${REGIONES.map((r) => `${r} ${c.proyectos[r].medallas.length} medallas + LIGA`).join(', ')}.`);
  console.log(`Equipo: ${c.equipo.map((s) => `${nombreDe(s.especie)}${s.shiny ? '*' : ''} [${s.movimientos.map((m) => datos.nombreMov(m)).join(', ')}]`).join('; ')}`);
  console.log(`Caja: ${c.caja.length}; mochila: ${Object.keys(c.mochila).length} objetos distintos; dinero: ${c.dinero}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => { console.error(`Error: ${e.message}`); process.exit(1); });
}
