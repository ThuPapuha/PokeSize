// Los mapas de afuera de Mayab, diseñados casilla por casilla con los metatiles de la ROM (ver herramientas/lienzo.mjs).
// Cada diseño es un módulo con: { n (número: el mapa queda como "90.n"), clave, lugar (de historia/mayab.json),
// nombre, base (mapa de la ROM del que se toma el tileset), ancho, alto, musica (canción de la ROM), dibujar(L) }.
// Las salidas por el borde se unen solas: la salida de A hacia B se pega a la de B hacia A (lados opuestos).
// Aquí solo hay números de metatile y coordenadas; nada de pixeles ni datos de la ROM.
import { Lienzo } from '../lienzo.mjs';
import { leerPintado, aplicarPiezas, aplicarParedes } from './pintado.mjs';
import americas from './americas.mjs';
import colonias from './colonias.mjs';
import chenku from './chenku.mjs';
import periferico from './periferico.mjs';
import kanasin from './kanasin.mjs';
import centro from './centro.mjs';
import montejo from './montejo.mjs';
import esperanza from './esperanza.mjs';
import sacbe1 from './sacbe1.mjs';
import dzibilchaltun from './dzibilchaltun.mjs';
import sacbe2 from './sacbe2.mjs';
import progreso from './progreso.mjs';
import sacbe3 from './sacbe3.mjs';
import chicxulub from './chicxulub.mjs';
import sacbe12 from './sacbe12.mjs';
import sacbe7 from './sacbe7.mjs';
import izamal from './izamal.mjs';
import sacbe8 from './sacbe8.mjs';
import sacbe5 from './sacbe5.mjs';
import sacbe6 from './sacbe6.mjs';
import celestun from './celestun.mjs';
import sacbe9 from './sacbe9.mjs';
import cuzama from './cuzama.mjs';
import sacbe10 from './sacbe10.mjs';
import uxmal from './uxmal.mjs';
import palacio from './palacio.mjs';
import casamontejo from './casamontejo.mjs';
import coliseo from './coliseo.mjs';

export const GRUPO_DISENOS = 90;
export const DISENOS = [
  americas, colonias, chenku, periferico, kanasin, centro, montejo, esperanza,
  sacbe1, dzibilchaltun, sacbe2, progreso, sacbe3, chicxulub, sacbe12,
  sacbe7, izamal, sacbe8, sacbe5, sacbe6, celestun, sacbe9, cuzama, sacbe10, uxmal,
  palacio, casamontejo, // interiores propios
];

// Las islas fuera de las regiones (grupo 91): la Isla Coliseo de los torneos. No son de Mayab ni de ninguna región
// (cada mapa dice `region`); se llega en barco desde Kanto, Johto y Hoenn (proyectos/<región>.json).
export const GRUPO_ISLAS = 91;
export const ISLAS = [coliseo];

const OPUESTO = { 1: 2, 2: 1, 3: 4, 4: 3 };

// Lo que el editor necesita para pintar un diseño: diseno (sus bloques sin lo pintado), paleta y lo pintado
function pintable(ctx, d, L, m, pintado) {
  let diseno = m.bloques;
  if (pintado) { const L2 = new Lienzo(ctx, d); d.dibujar(L2); diseno = L2.terminar().m.bloques; }
  const ids = new Set([...L.dic.keys(), ...(d.piezasExtra ?? [])]);
  for (const b of [...m.bloques, ...diseno]) ids.add(b & 0x3FF);
  const paleta = [...ids].filter((id) => id < 0x400).sort((a, b) => a - b).map((id) => [id, L.v(id)]);
  return { paleta, diseno: [...diseno], pintado: pintado ?? { piezas: {}, paredes: {} } };
}

// ctx: { rom, grupos }. Devuelve { hechos: [{ id, clave, lugar, nombre, musica, m, warps, carteles, npcs, salidas,
// conexiones }], avisos }
export function armarDisenos(ctx, lista = DISENOS, grupo = GRUPO_DISENOS) {
  const avisos = [];
  const numeros = new Set();
  const hechos = [];
  for (const d of lista) {
    if (!Number.isInteger(d.n) || numeros.has(d.n)) throw new Error(`diseño ${d.clave}: número repetido o inválido`);
    numeros.add(d.n);
    const L = new Lienzo(ctx, d);
    d.dibujar(L);
    // lo pintado a mano en el editor (herramientas/disenos/<clave>.pintado.json, ver pintado.mjs)
    const pintado = d.pintable ? leerPintado(d.clave, d.ancho, d.alto, ctx.pintados) : null;
    const repintar = pintado ? aplicarPiezas(L, pintado) : [];
    const hecho = L.terminar();
    if (pintado) aplicarParedes(hecho.m, pintado);
    if (repintar.length) hecho.m.repintar = repintar;
    hechos.push({
      ...hecho, id: `${grupo}.${d.n}`,
      // los que se pintan en el editor: las piezas que se pueden usar (las de su tileset que salen en algún mapa de
      // la ROM, más las del diseño), con el bloque completo que ponen (colisión y elevación)
      ...(d.pintable ? pintable(ctx, d, L, hecho.m, pintado) : {}), clave: d.clave, lugar: d.lugar, nombre: d.nombre, musica: d.musica, interior: d.interior === true,
      ...(typeof d.region === 'string' ? { region: d.region } : {}), ...(d.adornos ? { adornos: true } : {}),
    });
  }
  const porClave = new Map(hechos.map((h) => [h.clave, h]));
  // puertas entre diseños: a = la clave del otro diseño, w = el nombre (etiqueta) de una de sus puertas
  for (const h of hechos) {
    for (const w of h.warps) {
      const o = typeof w.a === 'string' ? porClave.get(w.a) : null;
      if (!o) continue;
      if (typeof w.w === 'string') {
        const k = o.warps.findIndex((x) => x.etiqueta === w.w);
        if (k < 0) { avisos.push(`${h.clave}: ${o.clave} no tiene la puerta ${w.w}`); continue; }
        w.w = k;
      }
      w.a = o.id;
    }
  }
  for (const h of hechos) {
    h.conexiones = [];
    for (const s of h.salidas) {
      const o = porClave.get(s.a);
      if (!o) { avisos.push(`${h.clave}: la salida ${s.lado} va a ${s.a}, que no existe`); continue; }
      const t = o.salidas.find((x) => x.a === h.clave && x.dir === OPUESTO[s.dir]);
      if (!t) { avisos.push(`${h.clave}: ${s.a} no tiene salida de vuelta (${s.lado})`); continue; }
      if (t.ancho !== s.ancho) avisos.push(`${h.clave} -> ${s.a}: las salidas no miden lo mismo (${s.ancho} y ${t.ancho})`);
      // la casilla `desde` de un lado queda junto a la `desde` del otro
      h.conexiones.push({ dir: s.dir, offset: s.desde - t.desde, a: o.id, ancho: o.m.ancho, alto: o.m.alto, m: o.m, clave: o.clave, desde: s.desde, anchoSalida: s.ancho });
    }
  }
  return { hechos, avisos };
}
