// BUCEO: dónde se puede bajar y subir, y a dónde se sale. Lo usan detalles.mjs (al preparar los mapas) y las pruebas.
//   hondas      [[casilla, cuántas seguidas]...]  el agua honda, donde se puede bucear (MB_DEEP_WATER y las de interior)
//   bucea       { a, x?, y? }  a qué mapa se baja; sin x, y, a la misma casilla (los mares van uno encima del otro)
//   sumergido   true: es el fondo del mar
//   sube        { a, x?, y?, en? }  a dónde se sale; en: [{ x, y, a, ax, ay }] las casillas que salen a otro lado
//   tapadas     [[casilla, cuántas seguidas]...]  donde hay un techo de roca y no se puede subir (MB_NO_SURFACING)
// Como TrySetDiveWarp del juego: primero el mapa conectado (conexiones 5 y 6) y, si no hay, el que diga su guion
// (setdivewarp, en el guion 5 de la cabecera del mapa).
import { comportamiento } from './mapas.mjs';

const HONDAS = new Set([0x11, 0x12, 0x14]); // MB_INTERIOR_DEEP_WATER, MB_DEEP_WATER, MB_SOOTOPOLIS_DEEP_WATER
const TECHO = new Set([0x19, 0x2A]); // MB_NO_SURFACING, MB_SEAWEED_NO_SURFACING
export const ALGAS = new Set([0x22, 0x2A]); // MB_SEAWEED: ahí salen los salvajes del fondo
const TIPO_SUBMARINO = 5; // MAP_TYPE_UNDERWATER
const CON_BUCEAR = 5, CON_EMERGER = 6;
const SETDIVEWARP = 0x40, GUION_BUCEO = 5;
// La entrada a la CÁMARA SELLADA: su guion mira en qué casilla estás para saber a dónde sales
const SEGUN_CASILLA = { '24.70': { a: '0.49', x: 60, y: 31, en: [{ x: 12, y: 44, a: '24.71', ax: 10, ay: 19 }] } };

export function tramosDe(rom, m, cuales) {
  const r = [];
  for (let i = 0; i < m.ancho * m.alto; i++) {
    if (!cuales.has(comportamiento(rom, m, i % m.ancho, Math.floor(i / m.ancho)))) continue;
    const u = r.at(-1);
    if (u && u[0] + u[1] === i) u[1]++; else r.push([i, 1]);
  }
  return r;
}

function porConexion(rom, m, tipo) {
  if (!m.conexiones || !rom.esPtr(m.conexiones)) return null;
  const o = rom.off(m.conexiones), n = rom.b.readInt32LE(o), lista = rom.u32(o + 4);
  if (!rom.esPtr(lista)) return null;
  for (let i = 0; i < Math.min(n, 16); i++) {
    const e = rom.off(lista) + i * 12;
    if (rom.u8(e) === tipo) return { a: `${rom.u8(e + 8)}.${rom.u8(e + 9)}` };
  }
  return null;
}

function porGuion(rom, grupos, m) {
  const cabecera = rom.off(rom.u32(rom.off(grupos.tablas[m.g]) + m.n * 4)), guiones = rom.u32(cabecera + 8);
  if (!rom.esPtr(guiones)) return null;
  for (let q = rom.off(guiones), k = 0; rom.u8(q) && k < 16; q += 5, k++) {
    if (rom.u8(q) !== GUION_BUCEO || !rom.esPtr(rom.u32(q + 1))) continue;
    const o = rom.off(rom.u32(q + 1));
    if (rom.u8(o) === SETDIVEWARP) return { a: `${rom.u8(o + 1)}.${rom.u8(o + 2)}`, x: rom.u16(o + 4), y: rom.u16(o + 6) };
  }
  return null;
}

// Lo que se le añade al mapa (vacío si ahí no se bucea). hay(id): si ese mapa se sacó
export function buceoDe(rom, grupos, m, hay = () => true) {
  const id = `${m.g}.${m.n}`, abajo = m.tipo === TIPO_SUBMARINO, r = {};
  if (abajo) r.sumergido = true;
  const a = abajo ? SEGUN_CASILLA[id] ?? porConexion(rom, m, CON_EMERGER) ?? porGuion(rom, grupos, m) : porConexion(rom, m, CON_BUCEAR) ?? porGuion(rom, grupos, m);
  if (!a || !hay(a.a)) return r;
  if (abajo) {
    r.sube = { ...a };
    const tapadas = tramosDe(rom, m, TECHO);
    if (tapadas.length) r.tapadas = tapadas;
    return r;
  }
  const hondas = tramosDe(rom, m, HONDAS);
  return hondas.length ? { hondas, bucea: a } : r;
}
