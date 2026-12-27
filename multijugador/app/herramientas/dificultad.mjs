// Piensa los equipos de los líderes y de la liga de los proyectos de región (proyectos/<región>.json) para que den
// pelea: a cada Pokémon le elige 4 movimientos que sabría a su nivel (los que aprende subiendo de nivel y las MT,
// con un tope de potencia en los primeros gimnasios), su naturaleza, su objeto y, al as, su mecánica:
//   - ataques de su tipo (el mejor de cada uno, por su lado: físico o especial),
//   - cobertura: el que más pega a los tipos que le resisten (y a los que no alcanza con lo demás),
//   - uno de apoyo si lo tiene: subirse el ataque (los que pegan fuerte), dormir o paralizar, o curarse,
//   - y lo que falte, otro de cobertura o uno con prioridad para rematar.
// El as (el de más nivel) usa la mecánica que el jugador desbloquea con esa medalla (Z en el 5.º gimnasio, Tera en el
// 6.º, Dinamax en el 7.º y megaevolución en el 8.º, si puede) y en la liga cada uno la suya. Además, todos los líderes
// megaevolucionan a uno de los suyos (MEGAS). Las IVs, EVs y medicinas salen de su fuerza (servidor/entrenadores.mjs).
// A algunos líderes les suma un Pokémon de su tipo (SUMAR).
//   node herramientas/dificultad.mjs [kanto johto hoenn]   (sin región: las tres; --ver solo imprime)
//   node herramientas/dificultad.mjs --megas [región]      (solo pone las Megas de los líderes: lo demás se queda igual)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos, eficacia, T, TIPOS, Z_TIPO, Z_PRIMERO } from '../servidor/combate/datos.mjs';
import { CURATIVOS, PROPIO, DOS_TURNOS } from '../servidor/combate/efectos.mjs';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const datos = cargarDatos(path.join(APP, 'datos', 'combate'));
if (!datos) { console.error('faltan los datos de combate (datos/combate)'); process.exit(1); }
const ver = process.argv.includes('--ver'), soloMegas = process.argv.includes('--megas');
const regiones = process.argv.slice(2).filter((a) => !a.startsWith('--'));

// Un Pokémon más para los líderes que tienen pocos (de su tipo), al nivel que se indica
export const SUMAR = {
  kanto: { 'auto-gim-1': [['Drilbur', 13]], 'auto-gim-3': [['Electrike', 22]], 'auto-gim-5': [['Skuntank', 41]] },
  johto: {
    'auto-gim-1': [['Rookidee', 9]], 'auto-gim-3': [['Linoone', 20]], 'auto-gim-5': [['Hitmontop', 29]],
    'auto-gim-7': [['Piloswine', 32]], 'auto-gim-8': [['Fraxure', 38], ['Dragonair', 39]],
  },
};

// Los que no son del tipo de su gimnasio, por uno que sí (también los entrenadores del gimnasio)
export const CAMBIAR = {
  kanto: { 'auto-gim-5-1': { Bellossom: 'Arbok' } },
  johto: { 'auto-gim-3-2': { Azumarill: 'Furret' } },
};

// La Mega de cada líder: la que lleva en la ROM. Los dos primeros de cada región ahí van sin piedra: PETRA, BROCK, MISTY y
// ANTÓN usan la de su equipo del modo difícil; MARCIAL, la de su revancha, y PEGASO, la de su Skarmory. (DÉBORA lleva la
// Garchompita y no la Garchompita Z de la ROM: va con sus ataques físicos.)
//   de, piedra   quién megaevoluciona y con qué
//   pasa         quién se queda la mecánica de ese gimnasio si la tenía él (y su cristal, si es un movimiento Z)
//   movs         sus ataques, si los que tenía no aprovechan la forma nueva (el Gengar de MORTI pegaba por lo físico)
//   suma         no está en su equipo normal y ninguno de los suyos puede: se le añade, con este nivel y estos ataques
export const MEGAS = {
  hoenn: {
    'auto-gim-1': { de: 'Aerodactyl', piedra: 'Aerodactylite' },
    'auto-gim-2': { de: 'Lucario', piedra: 'Lucarionite' },
    'auto-gim-3': { de: 'Raichu', piedra: 'Raichunite Y' },
    'auto-gim-4': { de: 'Scovillain', piedra: 'Scovillainite' },
    'auto-gim-5': { de: 'Kangaskhan', piedra: 'Kangaskhanite', pasa: ['Obstagoon', 'Normalium Z'], movs: ['Body Slam', 'Crunch', 'Earthquake', 'Power-Up Punch'] },
    'auto-gim-6': { de: 'Hawlucha', piedra: 'Hawluchanite', pasa: ['Corviknight'] },
    'auto-gim-7': { de: 'Gardevoir', piedra: 'Gardevoirite' },
    'auto-gim-8': { de: 'Feraligatr', piedra: 'Feraligite' },
  },
  kanto: {
    'auto-gim-1': { de: 'Barbaracle', piedra: 'Barbaracite', suma: { nivel: 12, movs: ['Rock Throw', 'Water Gun', 'Fury Cutter', 'Screech'] } },
    'auto-gim-2': { de: 'Starmie', piedra: 'Starminite' },
    'auto-gim-3': { de: 'Raichu', piedra: 'Raichunite X', movs: ['Thunder Punch', 'Brick Break', 'Nuzzle', 'Quick Attack'] },
    'auto-gim-4': { de: 'Victreebel', piedra: 'Victreebelite' },
    'auto-gim-5': { de: 'Scolipede', piedra: 'Scolipite', pasa: ['Crobat', 'Flyinium Z'] },
    'auto-gim-6': { de: 'Alakazam', piedra: 'Alakazite', pasa: ['Hatterene'] },
    'auto-gim-7': { de: 'Chandelure', piedra: 'Chandelurite', pasa: ['Arcanine'] },
    'auto-gim-8': { de: 'Excadrill', piedra: 'Excadrite' },
  },
  johto: {
    'auto-gim-1': { de: 'Skarmory', piedra: 'Skarmorite' },
    'auto-gim-2': { de: 'Scizor', piedra: 'Scizorite' },
    'auto-gim-3': { de: 'Kangaskhan', piedra: 'Kangaskhanite' },
    'auto-gim-4': { de: 'Gengar', piedra: 'Gengarite', movs: ['Hex', 'Venoshock', 'Giga Drain', 'Hypnosis'] },
    'auto-gim-5': { de: 'Lucario', piedra: 'Lucarionite Z' },
    'auto-gim-6': { de: 'Steelix', piedra: 'Steelixite', pasa: ['Magnezone'] },
    'auto-gim-7': { de: 'Froslass', piedra: 'Froslassite' },
    'auto-gim-8': { de: 'Garchomp', piedra: 'Garchompite' },
  },
};

// Lo que no conviene darle a la IA: se debilita sola, carga dos turnos, depende de algo que no controla o casi no hace nada
const EVITAR = new Set(['Explosion', 'Self-Destruct', 'Misty Explosion', 'Memento', 'Final Gambit', 'Hyper Beam', 'Giga Impact',
  'Blast Burn', 'Hydro Cannon', 'Frenzy Plant', 'Rock Wrecker', 'Roar of Time', 'Prismatic Laser', 'Eternabeam', 'Focus Punch',
  'Last Resort', 'Dream Eater', 'Belch', 'Snore', 'Fake Out', 'Synchronoise', 'Natural Gift', 'Fling', 'Spit Up', 'Steel Beam',
  'Counter', 'Mirror Coat', 'Metal Burst', 'Bide', 'Hidden Power', 'Rage', 'Present', 'Future Sight', 'Doom Desire', 'Struggle',
  'Self-Destruct', 'Shell Trap', 'Beak Blast', 'Sky Drop', 'Round', 'Echoed Voice', 'Ice Ball',
  'Uproar', 'Trump Card', 'Punishment', 'Burn Up', 'Double Shock', 'Steel Roller', 'Ice Spinner', 'Rising Voltage',
  'Expanding Force', 'Misty Explosion', 'Grav Apple', 'Poltergeist', 'Hyperspace Fury', 'Dragon Rage', 'Sonic Boom',
  'False Swipe', 'Hold Back', 'Thief', 'Covet', 'Cut', 'Infestation', 'Facade', 'Pay Day', 'Feint', 'Spite', 'Splash']);
// los de estado que vale la pena llevar (Tóxico solo los que aguantan); cada uno una vez por equipo
const ESTADOS = { Spore: 3, 'Sleep Powder': 3, Hypnosis: 2, Yawn: 2, 'Thunder Wave': 2, Glare: 2, 'Will-O-Wisp': 2, 'Will-o-Wisp': 2, 'Stun Spore': 1, Toxic: 1 };
const aguanta = (e) => e.b[0] + e.b[2] + e.b[4] >= 270;
const NATURALEZA = { fisico: [3, 13], especial: [15, 10], mixto: [14, 14] }; // [lento, rápido]: Firme/Alegre, Modesta/Tímida, Ingenua
const capTM = (f) => (f <= 2 ? 60 : f <= 4 ? 75 : f <= 6 ? 90 : f <= 8 ? 100 : 999);
const TIPOS_DEF = Array.from({ length: 19 }, (_, t) => t).filter((t) => t !== T.MISTERIO);

function lado(e) {
  const [, at, , ae] = e.b;
  return at >= ae * 1.1 ? 'fisico' : ae >= at * 1.1 ? 'especial' : 'mixto';
}

// Los movimientos que sabría a su nivel: los de subir de nivel hasta ahí y las MT (con tope de potencia)
function posibles(sp, nivel, fuerza) {
  const e = datos.especie(sp), sabe = datos.aprende[sp] ?? new Set(), r = new Set();
  for (const [m, nv] of e.nv || []) if (nv <= nivel && sabe.has(m)) r.add(m);
  for (const m of sabe) if (datos.reglas.mtDeMov.has(m) && (datos.mov(m).p ?? 0) <= capTM(fuerza)) r.add(m);
  return [...r].filter((m) => { const d = datos.mov(m); return d && !EVITAR.has(d.en) && !(d.en in DOS_TURNOS); });
}

const daña = (d) => d.c !== 2 && d.p > 1;
function nota(e, d) {
  const l = lado(e), cat = d.c === 0 ? 'fisico' : 'especial';
  const stab = e.t.includes(d.t) ? 1.5 : 1;
  const prec = d.a > 0 && d.a <= 100 ? d.a / 100 : 1;
  return d.p * (d.g > 1 ? d.g * 0.8 : 1) * prec * stab * (l === 'mixto' || l === cat ? 1 : 0.55);
}

// Los cuatro movimientos de sp a ese nivel (ver arriba)
export function pensarMovs(sp, nivel, fuerza, as = false, usados = new Set(), tipoGym = null) {
  const e = datos.especie(sp), movs = posibles(sp, nivel, fuerza).map((m) => [m, datos.mov(m)]);
  const elegidos = [];
  const golpes = movs.filter(([, d]) => daña(d) && d.pr <= 0).sort((a, b) => nota(e, b[1]) - nota(e, a[1]));
  // primero, el mejor del tipo de su gimnasio (o de su sala de la liga): lo que lo hace "de ese gimnasio"
  // (si a su nivel no tiene ninguno, uno de los que puede aprender por tutor o crianza, con el mismo tope de potencia)
  let delGym = tipoGym !== null ? golpes.find(([, d]) => d.t === tipoGym) : null;
  if (tipoGym !== null && !delGym) {
    const otros = [...(datos.aprende[sp] ?? [])].map((m) => [m, datos.mov(m)])
      .filter(([, d]) => d && daña(d) && d.pr <= 0 && d.t === tipoGym && !EVITAR.has(d.en) && !(d.en in DOS_TURNOS));
    delGym = otros.filter(([, d]) => d.p <= capTM(fuerza)).sort((a, b) => nota(e, b[1]) - nota(e, a[1]))[0]
      ?? otros.sort((a, b) => a[1].p - b[1].p)[0] ?? null;
  }
  if (delGym) elegidos.push(delGym[0]);
  for (const t of new Set(e.t)) { // el mejor de cada tipo propio
    if (elegidos.some((x) => datos.mov(x).t === t)) continue;
    const m = golpes.find(([, d]) => d.t === t);
    if (m) elegidos.push(m[0]);
  }
  const alcance = (def) => Math.max(0.25, ...elegidos.map((m) => datos.mov(m)).filter(daña).map((d) => eficacia(d.t, def)));
  const cobertura = () => {
    let mejor = null, valor = 0;
    for (const [m, d] of golpes) {
      if (elegidos.includes(m) || elegidos.some((x) => datos.mov(x).t === d.t) || (d.p < 55 && fuerza > 2)) continue;
      const v = TIPOS_DEF.reduce((a, def) => a + Math.max(0, eficacia(d.t, def) - alcance(def)), 0) * nota(e, d) / 100;
      if (v > valor) { valor = v; mejor = m; }
    }
    return mejor;
  };
  if (!elegidos.length && golpes.length) elegidos.push(golpes[0][0]); // no tiene de su tipo: el que más pega
  const c1 = cobertura();
  if (c1 !== null) elegidos.push(c1);
  // apoyo: subirse el ataque (si pega fuerte o es el as), dormir/paralizar/quemar, o curarse
  const l = lado(e), sube = l === 'fisico' ? 'at' : 'ae';
  const apoyo = movs.filter(([, d]) => d.c === 2);
  const setup = apoyo.find(([, d]) => PROPIO[d.ef] && d.o === 16 && (PROPIO[d.ef][sube] > 0 || (l === 'mixto' && (PROPIO[d.ef].at > 0 || PROPIO[d.ef].ae > 0))));
  const estado = apoyo.filter(([m, d]) => ESTADOS[d.en] && !usados.has(m) && (d.en !== 'Toxic' || aguanta(e)))
    .sort((a, b) => ESTADOS[b[1].en] - ESTADOS[a[1].en])[0];
  const cura = apoyo.find(([, d]) => CURATIVOS.has(d.en) && d.p === 0 && !['Rest', 'Wish', 'Healing Wish', 'Lunar Dance', 'Heal Pulse', 'Swallow', 'Purify'].includes(d.en));
  const fuerte = e.b[1] + e.b[3] >= 180;
  for (const x of (as || fuerte ? [setup, estado, cura] : [estado, cura, setup])) {
    if (!x || elegidos.length >= 4) continue;
    elegidos.push(x[0]);
    if (x === estado) usados.add(x[0]);
    break;
  }
  // lo que falte: prioridad para rematar, más cobertura o el segundo mejor golpe
  const prioridad = movs.find(([m, d]) => daña(d) && d.pr > 0 && d.p >= 40 && !elegidos.includes(m) && e.t.includes(d.t))
    ?? movs.find(([m, d]) => daña(d) && d.pr > 0 && d.p >= 40 && !elegidos.includes(m));
  if (prioridad && elegidos.length < 4) elegidos.push(prioridad[0]);
  while (elegidos.length < 4) {
    const c = cobertura() ?? golpes.find(([m]) => !elegidos.includes(m))?.[0];
    if (c === undefined || c === null) break;
    elegidos.push(c);
  }
  // si todavía faltan (los de nivel bajo saben poco): los de apoyo que queden (Malicioso, Protección...)
  for (const [m, d] of apoyo) if (elegidos.length < 4 && !elegidos.includes(m) && !usados.has(m) && (d.en !== 'Toxic' || aguanta(e))) elegidos.push(m);
  return elegidos.slice(0, 4);
}

const megapiedra = (sp) => (datos.especie(sp).fc || []).find((f) => f[0] === 11 && datos.equipablesSet.has(f[2]))?.[2] ?? 0;
const cristalZ = (tipo) => { const k = Z_TIPO.indexOf(tipo); return k >= 0 ? Z_PRIMERO + k : 0; };

// La mecánica del as según quién es: gimnasio 5 a 8, la liga por su orden (1 a 4) y el campeón
function trucoDe(fuerza, k, sp) {
  if (fuerza === 10) return megapiedra(sp) ? 'mega' : 'dinamax';
  if (fuerza === 9) return ['tera', 'z', 'dinamax', megapiedra(sp) ? 'mega' : 'tera'][k % 4];
  return { 5: 'z', 6: 'tera', 7: 'dinamax', 8: megapiedra(sp) ? 'mega' : 'tera' }[fuerza] ?? null;
}

export function pensarEquipo(t, { fuerza, orden = 0, sumar = [], tipoGym = null }) {
  const equipo = t.equipo.map((s) => ({ especie: s.especie, nivel: s.nivel }));
  for (const [n, nivel] of sumar) {
    const sp = datos.especies.findIndex((e) => e?.sel && e.n === n);
    if (sp > 0 && !equipo.some((s) => s.especie === sp)) equipo.splice(Math.max(0, equipo.length - 1), 0, { especie: sp, nivel });
  }
  let as = equipo.reduce((a, s, i) => (s.nivel >= equipo[a].nivel ? i : a), 0);
  const usados = new Set();
  // el 8.º gimnasio y el campeón megaevolucionan si alguno de su equipo puede (aunque no sea el de más nivel)
  if ((fuerza === 8 || fuerza === 10) && !megapiedra(equipo[as].especie)) {
    const otro = equipo.findLastIndex((s) => megapiedra(s.especie));
    if (otro >= 0) as = otro;
  }
  return equipo.map((s, i) => {
    const e = datos.especie(s.especie), esAs = i === as;
    const movs = pensarMovs(s.especie, s.nivel, fuerza, esAs, usados, tipoGym);
    const r = { especie: s.especie, nivel: s.nivel, movs, naturaleza: NATURALEZA[lado(e)][e.b[5] >= 80 ? 1 : 0] };
    if (tipoGym !== null) r.tera = TIPOS[tipoGym]; // si teracristaliza, al tipo de su gimnasio
    let objeto = 0;
    if (esAs) {
      const truco = trucoDe(fuerza, orden, s.especie);
      if (truco === 'mega') objeto = megapiedra(s.especie);
      if (truco === 'z') {
        const d = movs.map((m) => datos.mov(m)).filter(daña).sort((a, b) => (b.t === tipoGym) - (a.t === tipoGym) || nota(e, b) - nota(e, a))[0];
        objeto = d ? cristalZ(d.t) : 0;
      }
      if (truco && (truco !== 'z' || objeto)) r.truco = truco;
      if (!objeto) objeto = datos.idObj(fuerza <= 2 ? 'Oran Berry' : fuerza <= 4 ? 'Sitrus Berry' : e.b[0] + e.b[2] + e.b[4] >= 270 ? 'Leftovers' : 'Life Orb');
    } else if (fuerza >= 9) {
      const fragil = e.b[0] + e.b[2] + e.b[4] < 230 && e.b[5] >= 90;
      objeto = datos.idObj(fragil ? 'Focus Sash' : e.b[0] + e.b[2] + e.b[4] >= 280 ? 'Leftovers' : i % 2 ? 'Sitrus Berry' : 'Life Orb');
    } else if (fuerza >= 5) objeto = datos.idObj('Sitrus Berry');
    else if (fuerza >= 3 && i === equipo.length - 2) objeto = datos.idObj('Oran Berry');
    if (objeto > 0) r.objeto = datos.enObj(objeto);
    return r;
  });
}

// Le pone su Mega al equipo de un líder (ver MEGAS). Hacerlo dos veces deja lo mismo
export function conMega(equipo, m, tipoGym = null) {
  const especie = (n) => datos.especies.findIndex((e) => e?.sel && e.n === n), pos = (n) => equipo.findIndex((s) => datos.especie(s.especie)?.n === n);
  if (pos(m.de) < 0) {
    if (!m.suma) throw new Error(`no lleva a ${m.de}`);
    const sp = especie(m.de), e = datos.especie(sp);
    equipo.push({ especie: sp, nivel: m.suma.nivel, movs: m.suma.movs.map((n) => datos.idMov(n)), naturaleza: NATURALEZA[lado(e)][e.b[5] >= 80 ? 1 : 0], ...(tipoGym !== null ? { tera: TIPOS[tipoGym] } : {}) });
  }
  // (en el orden de siempre: lo suyo, su mecánica y su objeto)
  const con = (s, truco, objeto) => { const { truco: _, objeto: antes, ...r } = s; return { ...r, ...(truco ? { truco } : {}), ...(objeto ?? antes ? { objeto: objeto ?? antes } : {}) }; };
  const k = pos(m.de), suya = equipo[k].truco;
  if (suya && suya !== 'mega') {
    if (!m.pasa || pos(m.pasa[0]) < 0) throw new Error(`¿quién se queda su ${suya}?`);
    equipo[pos(m.pasa[0])] = con(equipo[pos(m.pasa[0])], suya, m.pasa[1]);
  }
  equipo[k] = con(equipo[k], 'mega', m.piedra);
  if (m.movs) equipo[k].movs = m.movs.map((n) => datos.idMov(n));
  return equipo;
}

// El tipo de cada gimnasio y de cada sala de la liga (la receta de herramientas/poblar/<región>.json)
const sinAcentos = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const idTipo = (n) => { const k = TIPOS.findIndex((t) => sinAcentos(t) === sinAcentos(n)); return k >= 0 && k !== T.MISTERIO ? k : null; };
export function tipoDe(receta, t, liga) {
  if (t.tipo === 'liga') { const l = receta.liga?.tipos?.[liga.indexOf(t)]; return l?.length ? idTipo(l[0]) : null; }
  const g = (receta.gimnasios ?? []).find((x) => x.mapas.includes(t.mapa));
  return g?.tipos?.length ? idTipo(g.tipos[0]) : null;
}

function hacer(region) {
  const f = path.join(APP, 'proyectos', `${region}.json`);
  const p = JSON.parse(fs.readFileSync(f, 'utf8'));
  const receta = JSON.parse(fs.readFileSync(path.join(APP, 'herramientas', 'poblar', `${region}.json`), 'utf8'));
  const liga = p.entrenadores.filter((t) => t.tipo === 'liga').sort((a, b) => a.clave.localeCompare(b.clave));
  for (const t of p.entrenadores) {
    if (soloMegas) {
      if (t.tipo !== 'lider') continue;
      conMega(t.equipo, MEGAS[region][t.clave], tipoDe(receta, t, liga));
      console.log(`${region} ${t.nombre}: ${t.equipo.map((s) => `${datos.nombreEspecie(s.especie)} ${s.nivel}${s.truco ? ` [${s.truco}] @${s.objeto ?? '-'}` : ''}`).join(', ')}`);
      continue;
    }
    for (const s of t.equipo ?? []) { // los que no son de su gimnasio
      const otro = CAMBIAR[region]?.[t.clave]?.[datos.nombreEspecie(s.especie)];
      const sp = otro ? datos.especies.findIndex((e) => e?.sel && e.n === otro) : -1;
      if (sp > 0) { s.especie = sp; delete s.movs; }
    }
    if (t.tipo !== 'lider' && t.tipo !== 'liga') continue;
    const fuerza = t.tipo === 'lider' ? Math.min(8, (t.requiere ?? 0) + 1) : t.campeon || t === liga[liga.length - 1] ? 10 : 9;
    const tipoGym = tipoDe(receta, t, liga);
    t.equipo = pensarEquipo(t, { fuerza, orden: liga.indexOf(t), sumar: SUMAR[region]?.[t.clave] ?? [], tipoGym });
    if (MEGAS[region]?.[t.clave]) conMega(t.equipo, MEGAS[region][t.clave], tipoGym);
    console.log(`${region} ${t.nombre} (fuerza ${fuerza})`);
    for (const s of t.equipo) {
      console.log(`  ${datos.nombreEspecie(s.especie)} ${s.nivel}${s.truco ? ` [${s.truco}]` : ''} @${s.objeto ?? '-'}: ${s.movs.map((m) => datos.mov(m).en).join(', ')}`);
    }
  }
  if (!ver) fs.writeFileSync(f, `${JSON.stringify(p, null, 1)}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  for (const r of regiones.length ? regiones : ['hoenn', 'kanto', 'johto']) hacer(r);
}
