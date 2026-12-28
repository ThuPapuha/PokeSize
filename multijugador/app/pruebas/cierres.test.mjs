// Los cierres de la historia en Kanto, Johto y Hoenn (historia/<región>.json: cerrados y viajes): paso por paso, con
// las medallas, los personajes que se ven y los mapas y transportes que la historia todavía cierra, siempre se llega a
// lo que toca (el personaje, el lugar, el líder o el barquero del paso) y no se llega antes a lo que sigue.
//   node --test pruebas/cierres.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { Historia } from '../servidor/historia.mjs';
import { cargarHistoriaRegion, ponerActores, lugarDe } from '../servidor/historias.mjs';
import { cargarProyecto } from '../servidor/proyectos.mjs';
import { DIRECCIONES, prepararMapa } from '../publico/reglas.js';
import { recorrerRegion, viajesDeAscensores, viajesDeCarros } from '../herramientas/alcance.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(AQUI, '..');
const DATOS = path.join(APP, 'datos');
const leerJson = (...p) => JSON.parse(fs.readFileSync(path.join(APP, ...p), 'utf8'));
const indice = fs.existsSync(path.join(DATOS, 'indice.json')) ? leerJson('datos', 'indice.json') : null;
const leerMapa = (id) => JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8'));
const hay = (r) => indice?.regiones?.[r] && fs.existsSync(path.join(APP, 'proyectos', `${r}.json`));
const datos = indice && fs.existsSync(path.join(DATOS, 'combate')) ? cargarDatos(path.join(DATOS, 'combate')) : null;

function armar(region) {
  const crudos = Object.entries(indice.mapas).filter(([, m]) => m.region === region).map(([id]) => leerMapa(id));
  const r = cargarProyecto(leerJson('proyectos', `${region}.json`), { mapas: crudos, datos, sprites: indice.npcs ?? [] });
  const h = cargarHistoriaRegion(leerJson('historia', `${region}.json`), { proyecto: region, dirDatos: DATOS, datos });
  ponerActores(crudos, h);
  const porId = new Map(crudos.map((m) => [m.id, prepararMapa(m)]));
  const vencidos = new Set(), placas = new Set(); // los entrenadores a los que ya se les ganó y lo que abrió la CÁMARA SELLADA
  const juego = { mapas: porId, proyectoDe: () => ({ id: region, inicio: indice.regiones[region].inicio }), entrenadores: { vencidos: () => vencidos }, acertijos: { fijo: () => placas } };
  return { r, h, porId, historia: new Historia(juego, h, datos), vencidos, placas };
}

// Donde te dan la BICI: desde que se llega ahí, se lleva
const BICI = { hoenn: '10.1', kanto: '38.17', johto: '34.60' };

// Recorre la historia de la región paso por paso: para cada uno, fn({ paso, cap, j, k, llega, lugares }) con lo que se
// alcanza desde el inicio de la región justo antes de hacerlo (j: un jugador con ese progreso; k: sus medallas), ganándole a
// los entrenadores que quedan de paso y viendo las escenas sueltas que tocan. Con `partida` ({ hechos, cap, medallas }) no
// empieza de cero: sigue una guardada así, sin haber visto ninguna escena suelta
function porPaso(region, fn, partida = null, armada = armar(region)) {
  const { r, h, porId, historia, vencidos, placas } = armada;
  vencidos.clear();
  placas.clear();
  const mo = r.proyecto.mo ?? {};
  const m0 = porId.get(indice.regiones[region].inicio);
  const transportes = r.proyecto.transportes ?? [], pisos = [...viajesDeAscensores(porId, h.guion.actores), ...viajesDeCarros(h.region.escenas, historia.cine?.datos)];
  const cache = armada.cache ??= new Map(); // (varias partidas pasan por lo mismo)
  let bici = false;
  const alcance = (j, k) => {
    const llega = segun(j, k);
    if (bici || !llega.has(BICI[region])) return llega;
    bici = true;
    return segun(j, k);
  };
  const segun = (j, k) => {
    const abiertos = new Map([...porId].filter(([, m]) => historia.puedeEntrar(j, m)));
    const viajes = transportes.filter((t) => (t.requiere ?? 0) <= k && abiertos.has(t.mapa) && abiertos.has(t.destino.mapa)
      && !historia.viajeCerrado(j, t.mapa, t.destino.mapa, t)).concat(pisos.filter((v) => (!v.abre || historia.hecho(j, v.abre)) && abiertos.has(v.destino.mapa)));
    const ocultos = historia.ocultos(j);
    const buceo = (mo.buceo ?? 99) <= k && historia.hecho(j, 'buceo'), clave = [k, bici, buceo, abiertos.size, ...[...porId.keys()].filter((id) => !abiertos.has(id)), '|', ...viajes.map((t) => t.clave ?? `${t.mapa}>${t.destino.mapa}`), '|', ...ocultos].join(',');
    if (!cache.has(clave)) {
      const tapada = (id, x, y) => porId.get(id).npcs.some((n) => n && n.x === x && n.y === y && n.mov !== 'pasear'
        && !(n.mo && (mo[n.mo] ?? 0) <= k) && !(n.actor && (!historia.visible(j, n.actor) || h.guion.actores[n.actor].si)));
      cache.set(clave, recorrerRegion(abiertos, [m0.id, ...m0.inicio], tapada,
        { surf: (mo.surf ?? 0) <= k, cascada: (mo.cascada ?? 0) <= k, bici, buceo }, viajes));
    }
    return cache.get(clave);
  };
  const j = { cuenta: {}, historia: { cap: 0, hechos: new Set(), medallas: [], visitados: new Set(), escenas: new Set() } };
  // un legendario espera a quien lleve el equipo que pide (se prueba en legendarios.test.mjs): aquí, a los que van antes
  historia.legendarios.deja = (_, pide) => (pide.tras ?? []).every((id) => historia.hecho(j, id.startsWith('t:') ? id : `e:${id}`));
  historia.legendarios.esta = (_, actor) => historia.legendarios.deja(j, historia.actores[actor].pide);
  if (historia.cine) historia.cine.trae = () => true; // lleva lo que le piden (la BAYA de la MILTANK, el SPEAROW de la CARTA…)
  j.mochila = new Map([[729, 1], [730, 1]]); // el MISTI-TICKET y el ORI-TICKET, que se compran en ISLA SECUNDA
  historia.marcado = () => true; // los que cambian de sitio (los FARFETCH'D del ENCINAR): en cualquiera de ellos
  if (partida) {
    for (let n = 1; n <= partida.medallas; n++) vencidos.add(`auto-gim-${n}`);
    Object.assign(historia.juego.entrenadores, { medallas: () => Array(partida.medallas).fill(''), progreso: () => ({}) });
    j.cuenta = { proyectos: { [region]: { historia: { campana: h.region.campana, versionEscenas: 2, cap: partida.cap, hechos: partida.hechos } } } };
    historia.cargar(j);
  }
  // Las escenas sueltas que ya te tocan y a las que llegas con los suyos todavía ahí: se dan por vistas
  const verEscenas = (llega) => {
    const antes = j.historia.escenas.size + vencidos.size + placas.size, nuevas = [];
    for (const [id] of llega) for (const o of porId.get(id).acertijo?.placas ?? []) if (o.sella && junto(porId, llega, id, ...o.en[0])) placas.add(o.sella.hecho);
    for (const [id] of llega) { const c = porId.get(id).acertijo; if (c?.hecho) placas.add(c.hecho); } // (que de verdad se puedan resolver: acertijos.test.mjs y sete.test.mjs)
    for (const [id] of llega) for (const n of porId.get(id).npcs) if (n?.ruta && !n.lider && !n.liga && !vencidos.has(n.ruta) && (!n.actor || historia.visible(j, n.actor)) && junto(porId, llega, id, n.x, n.y)) vencidos.add(n.ruta);
    for (const e of historia.cine?.escenas ?? []) {
      if (!historia.cine.toca(j, { ...e, dir: undefined }) || vistas.has(e.id)) continue;
      const d = historia.cine.datos[e.cine[0].split('#')[0]], quien = Number.isInteger(e.npc) ? porId.get(d.mapa).npcs.find((n) => n && historia.cine.numero(n) === e.npc && (!n.actor || historia.visible(j, n.actor))) : null;
      if (Number.isInteger(e.npc) && !quien) continue;
      const a = h.sitios.actores[e.actor] ?? (quien ? { mapa: d.mapa, x: quien.x, y: quien.y } : null);
      const ya = a ? historia.visible(j, e.actor ?? quien.actor ?? '') && junto(porId, llega, a.mapa, a.x, a.y) : d.tipo === 'mapa' ? llega.has(d.mapa)
        : Object.keys(d.claves).map((c) => c.split('|')[0].split(',').map(Number)).some(([x, y]) => llega.get(d.mapa)?.has(y * porId.get(d.mapa).ancho + x));
      if (ya) { vistas.add(e.id); if (!e.siempre) nuevas.push(e.id); }
    }
    for (const id of nuevas) { j.historia.escenas.add(id); const g = historia.cine.escenas.find((e) => e.id === id).grupo; if (g) j.historia.escenas.add(g); } // todas a la vez: de las tres POKé BALL de Johto se elige una
    return j.historia.escenas.size + vencidos.size + placas.size > antes;
  };
  let k = partida?.medallas ?? 0;
  const vistas = new Set(), tratados = new Set();
  // con quién se puede hablar ya: "actor" o "mapa#n" (también del otro lado de un mostrador)
  const hablables = (llega) => {
    for (const [id, ya] of llega) {
      const m = porId.get(id);
      for (const [n, q] of m.npcs.entries()) {
        if (!q || (q.actor && !historia.visible(j, q.actor)) || tratados.has(q.actor ?? `${id}#${n}`)) continue;
        if (Object.values(DIRECCIONES).some(([dx, dy]) => ya.has((q.y + dy) * m.ancho + q.x + dx) || (m.mostradoresSet?.has((q.y + dy) * m.ancho + q.x + dx) && ya.has((q.y + 2 * dy) * m.ancho + q.x + 2 * dx)))) tratados.add(q.actor ?? `${id}#${n}`);
      }
    }
  };
  for (const c of h.guion.capitulos) {
    if (c.n < j.historia.cap) continue;
    j.historia.cap = c.n;
    for (const paso of c.pasos) {
      if (j.historia.hechos.has(paso.id)) continue;
      let llega = alcance(j, k);
      while (verEscenas(llega)) llega = alcance(j, k); // las que salen de camino (y dejan pasar)
      hablables(llega);
      const lugares = new Set([...llega.keys()].map((id) => lugarDe(porId.get(id).nombre)));
      if (fn({ paso, cap: c.n, j, k, llega, lugares, porId, h, r, historia, vencidos }) === false) return {}; // no hace falta seguir
      const lider = paso.gimnasio && r.proyecto.entrenadores.find((t) => t.clave === `auto-gim-${paso.gimnasio}`);
      if (lider?.medallaTras) { // le ganas y todavía no te da la medalla: con lo que pasa después
        vencidos.add(lider.clave);
        while (!historia.hecho(j, lider.medallaTras) && verEscenas(llega = alcance(j, k)));
        assert.ok(historia.hecho(j, lider.medallaTras), `${paso.id}: ${lider.medallaTras} pasa después de ganarle`);
      }
      j.historia.hechos.add(paso.id);
      if (paso.gimnasio) k = paso.gimnasio;
    }
  }
  let llega = alcance(j, k);
  while (verEscenas(llega)) llega = alcance(j, k); // y siendo campeón
  hablables(llega);
  const lejos = [];
  for (const m of porId.values()) for (const [n, q] of m.npcs.entries()) if (q && !tratados.has(q.actor ?? `${m.id}#${n}`)) lejos.push(`${m.id} ${m.nombre} #${q.i ?? ''} ${q.actor ?? q.ruta ?? ''} (${q.x},${q.y})${llega.has(m.id) ? '' : ' [no se entra]'}`);
  const salas = new Set((r.proyecto.entrenadores ?? []).filter((t) => t.tipo === 'liga').map((t) => t.mapa)); // a las de la liga se llega ganando
  const sinVer = (historia.cine?.escenas ?? []).filter((e) => !vistas.has(e.id) && !e.liga && !salas.has(e.mapa) && !(e.grupo && j.historia.escenas.has(e.grupo))).map((e) => e.id);
  return { sinVer, lejos: lejos.filter((l) => !salas.has(l.split(' ')[0])) };
}

const junto = (porId, llega, mapa, x, y) => {
  const m = porId.get(mapa), ya = llega.get(mapa);
  return Boolean(ya) && Object.values(DIRECCIONES).some(([dx, dy]) => ya.has((y + dy) * m.ancho + x + dx)
    || (m.mostradoresSet?.has((y + dy) * m.ancho + x + dx) && ya.has((y + 2 * dy) * m.ancho + x + 2 * dx))); // o del otro lado de un mostrador
};

// a qué hay que llegar en el paso: junto al personaje, al lugar, junto al líder o junto al transporte
function llegaA({ paso, llega, lugares, porId, h, r, historia, j }) {
  const d = historia.cine?.dePaso(paso); // su cinemática empieza al pisar (o llegar a) alguna de estas casillas
  if (d && d.tipo !== 'npc') {
    return Object.keys(d.claves).map((c) => c.split('|')[0].split(',').map(Number))
      .some(([x, y]) => llega.get(d.mapa)?.has(y * porId.get(d.mapa).ancho + x) || junto(porId, llega, d.mapa, x, y));
  }
  if (paso.interaccion === 'reloj') return llega.get('1.1')?.has(2 * porId.get('1.1').ancho + 5);
  if (paso.actor) {
    const a = h.sitios.actores[paso.actor];
    return a ? junto(porId, llega, a.mapa, a.x, a.y) : true; // las paradas
  }
  if (paso.llegar) return lugares.has(paso.llegar);
  if (paso.gimnasio) {
    for (const [id, m] of porId) {
      const n = m.npcs.find((q) => q?.lider && q.ruta === `auto-gim-${paso.gimnasio}`);
      if (n) return junto(porId, llega, id, n.x, n.y);
    }
    return false;
  }
  if (paso.viaje) {
    const t = (r.proyecto.transportes ?? []).find((q) => q.mapa === paso.viaje.mapa && q.destino.mapa === paso.viaje.a);
    return Boolean(t) && junto(porId, llega, t.mapa, t.x, t.y);
  }
  return true; // la liga (campeon) se revisa en las pruebas de cada región
}

for (const region of ['kanto', 'johto', 'hoenn']) {
  const sin = hay(region) && datos ? false : `faltan datos/ (con ${region}) o proyectos/${region}.json`;

  const porMapa = (r) => Object.fromEntries(Object.keys(indice.mapas).filter((id) => indice.mapas[id].region === r).map((id) => [id, leerJson('datos', 'mapas', `${id}.json`).acertijo ?? {}]));
  test(`${region}: los cierres de la historia apuntan a mapas y pasos que existen`, { skip: sin }, () => {
    const crudo = leerJson('historia', `${region}.json`);
    const pasos = new Set(crudo.capitulos.flatMap((c) => c.pasos.map((p) => p.id)));
    for (const [id, c] of Object.entries(crudo.cerrados ?? {})) {
      assert.equal(indice.mapas[id.split('#')[0]]?.region, region, `cerrados: ${id} es un mapa de ${region}`);
      if (typeof c === 'object') {
        assert.ok(c.cap !== undefined || c.paso || c.cierra, `cerrados ${id}: tiene capítulo o paso`);
        const escenas = new Set((crudo.escenas ?? []).map((e) => `e:${e.id}`));
        // ("a:228": lo que se deja hecho en un acertijo)
        const hechos = new Set(Object.values(porMapa(region)).flatMap((a) => a.placas?.flatMap((o) => (o.sella ? [`a:${o.sella.hecho}`] : [])) ?? []));
        for (const p of [c.paso, c.cierra].filter(Boolean)) assert.ok(pasos.has(p) || escenas.has(p) || hechos.has(p), `cerrados ${id}: el paso ${p} existe`);
        assert.ok(typeof c.aviso === 'string' && c.aviso.length > 10, `cerrados ${id}: dice por qué está cerrado`);
      }
    }
    for (const v of crudo.viajes ?? []) {
      assert.ok(pasos.has(v.abre), `viajes: el paso ${v.abre} existe`);
      for (const t of v.textos ?? []) if (t.hasta) assert.ok(pasos.has(t.hasta), `viajes: el paso ${t.hasta} existe`);
    }
  });

  test(`${region}: paso por paso, con lo que la historia cierra, se llega a lo que toca`, { skip: sin }, () => {
    const q = recorrido(region);
    assert.deepEqual(q.noLlega, []);
    assert.deepEqual(q.sinVer, [], 'cinemáticas sueltas que nunca se pueden ver');
  });

  test(`${region}: a donde se llega siempre hay regreso (ahí se puede volver a aparecer)`, { skip: sin }, () => assert.deepEqual(recorrido(region).sinSalida, []));

  test(`${region}: no se llega antes de tiempo a las ciudades que siguen`, { skip: sin }, () => assert.deepEqual(recorrido(region).pronto, []));
}

// lo que no se puede adelantar
const nunca = {
  hoenn: [[(e) => e.cap === 1 && !e.j.historia.hechos.has('carta'), ['pueblo-azuliza', 'ciudad-malvalona', 'ciudad-portual']],
    [(e) => e.cap === 2 && !e.j.historia.hechos.has('maximo-carta'), ['ciudad-portual', 'ciudad-malvalona']]],
  kanto: [[(e) => e.cap <= 1, ['ciudad-celeste', 'ciudad-carmin', 'ciudad-azulona', 'ciudad-fucsia', 'ciudad-azafran', 'isla-canela']],
    [(e) => e.cap <= 3, ['ciudad-azulona', 'ciudad-fucsia']], [(e) => e.cap <= 5, ['ciudad-azafran', 'isla-canela']]],
  johto: [[(e) => e.cap <= 1, ['pueblo-azalea', 'ciudad-trigal', 'ciudad-iris', 'ciudad-olivo', 'pueblo-caoba', 'ciudad-endrino']],
    [(e) => e.cap <= 4, ['ciudad-olivo', 'ciudad-orquidea', 'pueblo-caoba', 'ciudad-endrino']], [(e) => e.cap <= 6, ['pueblo-caoba', 'ciudad-endrino']]],
};

// Una sola vuelta por la historia de la región para las tres pruebas: { noLlega, sinVer, sinSalida, pronto }
const hechos = new Map();
function recorrido(region) {
  if (hechos.has(region)) return hechos.get(region);
  const q = { noLlega: [], sinSalida: [], pronto: [] };
  Object.assign(q, porPaso(region, (e) => {
    const donde = `capítulo ${e.cap}, ${e.paso.id} (con ${e.k} medallas)`;
    if (e.paso.actor && !e.historia.cine?.lugar(e.j, e.paso) && !(e.paso.actores ?? [e.paso.actor]).some((a) => e.historia.visible(e.j, a))) q.noLlega.push(`${donde}: ${e.paso.actor} no se ve`);
    if (!llegaA(e)) q.noLlega.push(`${donde}: no se llega a lo que toca`);
    for (const id of e.llega.keys()) if (!e.historia.conectado(e.j, e.porId.get(id))) q.sinSalida.push(`${e.paso.id}: ${e.porId.get(id).nombre} (${id}) quedaría sin salida`);
    for (const [cuando, lugares] of nunca[region]) if (cuando(e)) for (const l of lugares) if (e.lugares.has(l)) q.pronto.push(`${donde}: ya se llega a ${l}`);
  }));
  if (process.env.LEJOS) console.log(`${region}: ${q.lejos.length} con quien nunca se puede hablar\n${q.lejos.join('\n')}`);
  hechos.set(region, q);
  return q;
}

// Los pasos que tenía cada región antes de seguir a la ROM paso por paso. Quien tenga una partida guardada en cualquiera de ellos
// no retrocede y puede terminar la historia, aunque no haya visto ninguna de las escenas nuevas
const ANTES = {
  hoenn: ['mudanza television vecino bolsa rescate laboratorio rival-103 pokedex', 'norman ralts recluta-bosque medalla-1 robo arenque recluta-tunel carta', 'azuliza medalla-2 maximo-carta',
    'portual astillero recluta-museo recluta-museo-dos rival-110 rival-blasco medalla-3', 'cozmo admin-tatiano jefe-cenizo medalla-4', 'medalla-5',
    'rio recluta-instituto admin-silvina rival-119 detector kecleon medalla-6', 'rival-calagua recluta-pirico signo admin-guarida jefe-guarida submarino admin-tolo medalla-7',
    'jefe-espacial buceo jefe-abisal', 'lago plubio rayquaza paz medalla-8', 'rival-victoria', 'liga'],
  kanto: ['mudanza oak bolsa primer-duelo paquete pokedex', 'oeste bosque medalla-1', 'fosiles miguel pepita mezcla billete medalla-2', 'anne capitan medalla-3', 'cartel jefe medalla-4',
    'lavanda fantasma torre fuji flauta medalla-5', 'silph silph-jefe presidente medalla-6', 'diario llave medalla-7', 'verde medalla-8', 'victoria control liga'],
  johto: ['mudanza bolsa huevo primer-duelo pokedex', 'sabio medalla-1', 'cesar proton medalla-2', 'azalea pato radio medalla-3', 'regadera arbol quemada bestias medalla-4', 'faro farmacia medalla-5',
    'amphi medalla-6', 'furia lance petrel ariana generador medalla-7', 'doble subterraneo director radio-proton radio-ariana archer helada dragon medalla-8', 'kimono arcoiris victoria liga'],
};
for (const [region, capitulos] of Object.entries(ANTES)) {
  test(`${region}: una partida de antes sigue donde iba y llega hasta el final`, { skip: hay(region) && datos ? false : 'faltan datos/' }, () => {
    const pasos = capitulos.flatMap((c, cap) => c.split(' ').map((id) => ({ id, cap }))), mal = [];
    const nuevos = leerJson('historia', `${region}.json`).capitulos.flatMap((c) => c.pasos.map((p) => p.id)), armada = armar(region), ya = new Set();
    for (const [n, { id, cap }] of pasos.entries()) {
      const hechos = pasos.slice(0, n).map((p) => p.id), partida = { cap, hechos, medallas: hechos.filter((p) => p.startsWith('medalla-')).length };
      let primero = null;
      porPaso(region, (e) => {
        primero ??= e.paso.id;
        if (!llegaA(e)) mal.push(`guardada en ${id}: no se llega a ${e.paso.id}`);
        const igual = [e.paso.id, ...[...e.j.historia.hechos, ...e.j.historia.escenas, ...e.vencidos].sort()].join(); // desde aquí es como otra que ya se siguió
        return ya.has(igual) ? false : Boolean(ya.add(igual));
      }, partida, armada);
      if (nuevos.indexOf(primero) > nuevos.indexOf(id)) mal.push(`guardada en ${id}: se salta a ${primero}`);
      if (hechos.length && nuevos.indexOf(primero) < nuevos.indexOf(hechos.at(-1))) mal.push(`guardada en ${id}: retrocede a ${primero}`);
      if (process.env.PARTIDAS) console.log(`${region}: guardada en ${id} → sigue en ${primero}`);
    }
    assert.deepEqual(mal, []);
  });
}
