// Las tres regiones clásicas que trae Quetzal (Kanto, Johto y Hoenn): qué mapas de la ROM son de cada una y cómo
// se llaman sus lugares.
//
// Cada región se recorre desde su pueblo de inicio por los bordes (también bucear y emerger) y por todos sus warps,
// sin salir de sus grupos de mapas. Así queda fuera lo que el juego une con guiones, como el tren magnético
// entre Kanto y Johto, salvo lo que se diga en `porGuion` (se llega en barco). Se siguen hasta los warps que el juego abre con un guion
// (las salas del Alto Mando): son de la región aunque al principio no se pueda pasar. Las ISLAS SETE van en `porGuion`.
//
// Nombres de lugares: la ROM tiene dos tablas de secciones (struct { u8 x, y, ancho, alto; *nombres }, con los
// nombres en 4 idiomas). Hoenn y Kanto usan la principal; los mapas de Johto usan los mismos números de sección
// contra su propia tabla (la 0 es Pueblo Primavera, no Villa Raíz).
import { leerTexto } from './rom.mjs';
import { leerMapa, leerWarps, MAPA_DINAMICO } from './mapas.mjs';

export const SECCIONES = 213; // MAPSEC_COUNT: las dos tablas tienen el mismo largo
const IDIOMA_ESPANOL = 1;
const TIPO_PUEBLO = 1, TIPO_CIUDAD = 2;

const rango = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// pueblo: dónde se empieza (se busca un pueblo o ciudad de sus grupos con ese nombre). sueltos: lugares a los que en
// esta ROM no llega ningún borde ni puerta (a Arrecípolis se entra con un guion); se recorren aparte.
export const REGIONES = {
  kanto: { nombre: 'Kanto', pueblo: 'PUEBLO PALETA', grupos: [36, 37, 38, 39], tabla: 'principal',
    porGuion: [...rango(69, 75).map((n) => `37.${n}`), '36.123', '37.53', '37.6'] }, // ISLAS SETE, ROCA OMBLIGO, ISLA ORIGEN y la TORRE DESAFÍO
  johto: { nombre: 'Johto', pueblo: 'PUEBLO PRIMAVERA', grupos: [34, 35], tabla: 'johto' },
  hoenn: { nombre: 'Hoenn', pueblo: 'VILLA RAÍZ', grupos: rango(0, 33), tabla: 'principal', sueltos: ['ARRECÍPOLIS'], porGuion: ['24.36', '24.60', '24.64', '24.69', '24.71', '29.4', '29.5', '29.6', '29.7', '29.8', '29.9', '29.10', ...rango(0, 23).map((n) => `25.${n}`),
    '5.2', '5.3', '6.1', '6.2', '9.3', '9.4', ...[...rango(4, 8), ...rango(18, 39)].map((n) => `26.${n}`)] }, // TIENDAS DE BATALLA; FRENTE BATALLA; CASA TRETA; BASES SECRETAS; BUCEO: Caverna Abisal, la bodega hundida de la Nao Abandonada y la Cámara Sellada
};

// La primera entrada de cada tabla: el nombre de las secciones 0 y 1
const TABLAS = { principal: ['VILLA RAÍZ', 'PUEBLO ESCASO'], johto: ['PUEBLO PRIMAVERA', 'CIUDAD CEREZO'] };

// Nombre en español de un bloque de 4 punteros (uno por idioma), o null
function nombreEs(rom, p) {
  if (!rom.esPtr(p) || (p & 3)) return null;
  const o = p - 0x08000000;
  if (o + 16 > rom.n) return null;
  const es = rom.u32(o + IDIOMA_ESPANOL * 4);
  return rom.esPtr(es) ? leerTexto(rom, es - 0x08000000, 30) : null;
}

// Dónde está el puntero al nombre de la sección 0 (las demás van cada 8 bytes), o -1
function buscarTabla(rom, [primero, segundo]) {
  for (let o = 0; o + 12 <= rom.n; o += 4) {
    const p = rom.u32(o);
    if (!rom.esPtr(p) || (p & 3)) continue;
    if (nombreEs(rom, p) === primero && nombreEs(rom, rom.u32(o + 8)) === segundo) return o;
  }
  return -1;
}

// { principal: [nombre o null por sección], johto: [...] } (en mayúsculas, como en la ROM; null si no está la tabla)
export function leerSecciones(rom, posiciones = null) {
  const r = {};
  for (const [clave, primeros] of Object.entries(TABLAS)) {
    const o = buscarTabla(rom, primeros);
    if (posiciones && o >= 4) posiciones[clave] = Array.from({ length: SECCIONES }, (_, k) => {
      const a = o - 4 + k * 8;
      return [rom.u8(a) + 1, rom.u8(a + 1) + 2, rom.u8(a + 2), rom.u8(a + 3)];
    });
    r[clave] = o < 0 ? null : Array.from({ length: SECCIONES }, (_, k) => nombreEs(rom, rom.u32(o + k * 8)));
  }
  return r;
}

// La región (su clave) a la que pertenece un grupo de mapas, o null
export function regionDeGrupo(g) {
  for (const [clave, r] of Object.entries(REGIONES)) if (r.grupos.includes(g)) return clave;
  return null;
}

// Nombre del lugar de un mapa (de leerMapa), con la tabla de su región; null si no tiene
export function nombreLugar(secciones, m) {
  const tabla = secciones[REGIONES[regionDeGrupo(m.g)]?.tabla ?? 'principal'] ?? secciones.principal;
  return tabla?.[m.seccion] ?? null;
}

const existe = (grupos, g, n) => g >= 0 && g < grupos.tamanos.length && n >= 0 && n < grupos.tamanos[g];

// Los mapas a los que se pasa desde m: bordes (struct MapConnection de 12 bytes; 5 y 6 son bucear y emerger) y warps
function vecinos(rom, grupos, m) {
  const r = [];
  if (m.conexiones && rom.esPtr(m.conexiones)) {
    const o = rom.off(m.conexiones), n = rom.b.readInt32LE(o), p = rom.u32(o + 4);
    if (rom.esPtr(p)) {
      for (let i = 0; i < Math.min(n, 16); i++) {
        const e = rom.off(p) + i * 12, dir = rom.u8(e);
        if (dir >= 1 && dir <= 6) r.push([rom.u8(e + 8), rom.u8(e + 9)]);
      }
    }
  }
  for (const w of leerWarps(rom, m)) if (w.g !== MAPA_DINAMICO) r.push([w.g, w.num]);
  return r.filter(([g, n]) => existe(grupos, g, n));
}

const porId = (a, b) => { const [ga, na] = a.split('.').map(Number), [gb, nb] = b.split('.').map(Number); return ga - gb || na - nb; };

// Los mapas de una región, desde `inicio` (un id "grupo.número" o varios); ordenados
export function recorrerRegion(rom, grupos, region, inicio) {
  const dentro = new Set(region.grupos);
  const vistos = new Set([].concat(inicio)), cola = [...vistos], buenos = [];
  for (let i = 0; i < cola.length; i++) {
    const [g, n] = cola[i].split('.').map(Number);
    let m;
    try { m = leerMapa(rom, grupos, g, n); } catch { continue; } // mapa roto: no se saca
    buenos.push(cola[i]);
    for (const [vg, vn] of vecinos(rom, grupos, m)) {
      const id = `${vg}.${vn}`;
      if (!dentro.has(vg) || vistos.has(id)) continue;
      vistos.add(id);
      cola.push(id);
    }
  }
  return buenos.sort(porId);
}

// El primer pueblo o ciudad de los grupos de la región con ese nombre (el de inicio, o uno suelto)
function buscarPueblo(rom, grupos, secciones, region, nombre = region.pueblo) {
  for (const g of region.grupos) {
    for (let n = 0; n < (grupos.tamanos[g] ?? 0); n++) {
      let m;
      try { m = leerMapa(rom, grupos, g, n); } catch { continue; }
      if ((m.tipo === TIPO_PUEBLO || m.tipo === TIPO_CIUDAD) && nombreLugar(secciones, m) === nombre) return `${g}.${n}`;
    }
  }
  return null;
}

// { clave: { nombre, inicio, mapas: [ids] } } de las regiones que se encuentran en la ROM
export function catalogoRegiones(rom, grupos, secciones) {
  const r = {};
  for (const [clave, region] of Object.entries(REGIONES)) {
    if (!secciones[region.tabla]) continue;
    const inicio = buscarPueblo(rom, grupos, secciones, region);
    if (!inicio) continue;
    const sueltos = (region.sueltos ?? []).map((n) => buscarPueblo(rom, grupos, secciones, region, n)).filter(Boolean);
    r[clave] = { nombre: region.nombre, inicio, mapas: recorrerRegion(rom, grupos, region, [inicio, ...sueltos, ...(region.porGuion ?? [])]) };
  }
  return r;
}
