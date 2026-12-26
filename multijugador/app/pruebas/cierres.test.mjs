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
import { recorrerRegion } from '../herramientas/alcance.mjs';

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
  const juego = { mapas: porId, proyectoDe: () => ({ id: region, inicio: indice.regiones[region].inicio }) };
  return { r, h, porId, historia: new Historia(juego, h, datos) };
}

// Recorre la historia de la región paso por paso: para cada uno, fn({ paso, cap, j, k, llega, lugares }) con lo que se
// alcanza desde el inicio de la región justo antes de hacerlo (j: un jugador con ese progreso; k: sus medallas)
function porPaso(region, fn) {
  const { r, h, porId, historia } = armar(region);
  const mo = r.proyecto.mo ?? {};
  const m0 = porId.get(indice.regiones[region].inicio);
  const transportes = r.proyecto.transportes ?? [];
  const cache = new Map();
  const alcance = (j, k) => {
    const abiertos = new Map([...porId].filter(([, m]) => historia.puedeEntrar(j, m)));
    const viajes = transportes.filter((t) => (t.requiere ?? 0) <= k && abiertos.has(t.mapa) && abiertos.has(t.destino.mapa)
      && !historia.viajeCerrado(j, t.mapa, t.destino.mapa));
    const ocultos = historia.ocultos(j);
    const clave = [k, abiertos.size, ...[...porId.keys()].filter((id) => !abiertos.has(id)), '|', ...viajes.map((t) => t.clave), '|', ...ocultos].join(',');
    if (!cache.has(clave)) {
      const tapada = (id, x, y) => porId.get(id).npcs.some((n) => n && n.x === x && n.y === y && n.mov !== 'pasear'
        && !(n.mo && (mo[n.mo] ?? 0) <= k) && !(n.actor && !historia.visible(j, n.actor)));
      cache.set(clave, recorrerRegion(abiertos, [m0.id, ...m0.inicio], tapada,
        { surf: (mo.surf ?? 0) <= k, cascada: (mo.cascada ?? 0) <= k }, viajes));
    }
    return cache.get(clave);
  };
  const j = { cuenta: {}, historia: { cap: 0, hechos: new Set(), medallas: [], visitados: new Set() } };
  let k = 0;
  for (const c of h.guion.capitulos) {
    j.historia.cap = c.n;
    for (const paso of c.pasos) {
      const llega = alcance(j, k);
      const lugares = new Set([...llega.keys()].map((id) => lugarDe(porId.get(id).nombre)));
      fn({ paso, cap: c.n, j, k, llega, lugares, porId, h, r, historia });
      j.historia.hechos.add(paso.id);
      if (paso.gimnasio) k = paso.gimnasio;
    }
  }
}

const junto = (porId, llega, mapa, x, y) => {
  const m = porId.get(mapa), ya = llega.get(mapa);
  return Boolean(ya) && Object.values(DIRECCIONES).some(([dx, dy]) => ya.has((y + dy) * m.ancho + x + dx));
};

// a qué hay que llegar en el paso: junto al personaje, al lugar, junto al líder o junto al transporte
function llegaA({ paso, llega, lugares, porId, h, r }) {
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

  test(`${region}: los cierres de la historia apuntan a mapas y pasos que existen`, { skip: sin }, () => {
    const crudo = leerJson('historia', `${region}.json`);
    const pasos = new Set(crudo.capitulos.flatMap((c) => c.pasos.map((p) => p.id)));
    for (const [id, c] of Object.entries(crudo.cerrados ?? {})) {
      assert.equal(indice.mapas[id]?.region, region, `cerrados: ${id} es un mapa de ${region}`);
      if (typeof c === 'object') {
        assert.ok(c.cap !== undefined || c.paso, `cerrados ${id}: tiene capítulo o paso`);
        if (c.paso) assert.ok(pasos.has(c.paso), `cerrados ${id}: el paso ${c.paso} existe`);
        assert.ok(typeof c.aviso === 'string' && c.aviso.length > 10, `cerrados ${id}: dice por qué está cerrado`);
      }
    }
    for (const v of crudo.viajes ?? []) {
      assert.ok(pasos.has(v.abre), `viajes: el paso ${v.abre} existe`);
      for (const t of v.textos ?? []) if (t.hasta) assert.ok(pasos.has(t.hasta), `viajes: el paso ${t.hasta} existe`);
    }
  });

  test(`${region}: paso por paso, con lo que la historia cierra, se llega a lo que toca`, { skip: sin }, () => {
    porPaso(region, (e) => {
      if (e.paso.actor) assert.ok(e.historia.visible(e.j, e.paso.actor), e.paso.id);
      assert.ok(llegaA(e), `capítulo ${e.cap}, ${e.paso.id} (con ${e.k} medallas): no se llega a lo que toca`);
    });
  });
}

for (const region of ['kanto', 'johto', 'hoenn']) {
  test(`${region}: a donde se llega siempre hay regreso (ahí se puede volver a aparecer)`, { skip: hay(region) && datos ? false : 'faltan datos' }, () => {
    porPaso(region, (e) => {
      for (const id of e.llega.keys()) assert.ok(e.historia.conectado(e.j, e.porId.get(id)), `${e.paso.id}: ${e.porId.get(id).nombre} (${id}) quedaría sin salida`);
    });
  });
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
for (const [region, reglas] of Object.entries(nunca)) {
  test(`${region}: no se llega antes de tiempo a las ciudades que siguen`, { skip: hay(region) && datos ? false : 'faltan datos' }, () => {
    porPaso(region, (e) => {
      for (const [cuando, lugares] of reglas) {
        if (!cuando(e)) continue;
        for (const l of lugares) assert.ok(!e.lugares.has(l), `capítulo ${e.cap}, ${e.paso.id}: ya se llega a ${l}`);
      }
    });
  });
}
