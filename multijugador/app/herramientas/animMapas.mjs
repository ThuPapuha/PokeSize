// Las casillas que se mueven de cada mapa (el agua, las flores, las cascadas, la lava, los molinos...): lo que el
// juego anima cambiando tiles de la VRAM cada tantos cuadros (herramientas/tilesAnim.mjs lo saca corriendo su
// código). Los dibujos del mapa (<id>-abajo.png y -arriba.png) quedan quietos; el navegador vuelve a pintar
// encima solo esas casillas con el cuadro que toca (publico/tilesAnimados.js).
//
// Por mapa escribe datos/mapas/<id>-anim.png (los tiles de 8x8 ya con su paleta y su volteo, 16 por fila) y
// <id>-anim.json:
//   fondo: [r, g, b]     el color de fondo del mapa (debajo de todo, como en abajo.png)
//   pistas: [{ ciclo, ev: [[t, cuadro]...] }]   el contador sube 1 por cuadro (60 por segundo) y vuelve a 0 en
//                        `ciclo`; al llegar a t la pista pasa a ese cuadro (y se queda en él hasta el siguiente)
//   bloques: [{ a: [[t, i, p?]...], r: [...]? }]   cómo se pinta una casilla: a = lo de abajo (con el fondo),
//                        r = lo de arriba (solo si ahí también se mueve algo). t: cuarto de la casilla (0-3);
//                        i: el tile del atlas (si es de la pista p, el del cuadro k es i + k)
//   celdas: [x, y, bloque, ...]   en casillas del dibujo (con el margen)
//   suelo: { arena, charcos, larga?, honda?, ceniza?, termas?: [i...] }   casillas del mapa (y * ancho + x) donde se dejan huellas y donde se
//                        salpica al pisar (los efectos del campo, ver herramientas/efectosCampo.mjs)
// datos/mapas/animados.json: la lista de mapas que tienen (el navegador no pide lo que no existe).
//
//   node herramientas/animMapas.mjs <rom.gba>   (vuelve a sacarlo para los mapas de la ROM ya extraídos)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rom, Imagen, dibujarTile } from './rom.mjs';
import { buscarGrupos, leerMapa, leerConexiones, metatile, paleta, bloqueVisto, comportamiento } from './mapas.mjs';
import { programaDe } from './tilesAnim.mjs';

const POR_FILA = 16;
const MB_ARENA = new Set([0x21, 0x25]); // MB_SAND, MB_FOOTPRINTS: dejan huellas
const MB_MAS = { larga: 0x03, honda: 0x06, ceniza: 0x24, termas: 0x28 }; // MB_LONG_GRASS, MB_DEEP_SAND, MB_ASHGRASS, MB_HOT_SPRINGS
const MB_CHARCO = 0x16; // MB_PUDDLE: salpica

// Las casillas de arena y de charcos del mapa (sin el margen)
export function sueloDe(rom, m) {
  const arena = [], charcos = [], mas = {};
  for (let y = 0; y < m.alto; y++) for (let x = 0; x < m.ancho; x++) {
    const mb = comportamiento(rom, m, x, y);
    if (MB_ARENA.has(mb)) arena.push(y * m.ancho + x);
    else if (mb === MB_CHARCO) charcos.push(y * m.ancho + x);
    else for (const [k, v] of Object.entries(MB_MAS)) if (mb === v) (mas[k] ??= []).push(y * m.ancho + x);
  }
  return arena.length || charcos.length || Object.keys(mas).length ? { arena, charcos, ...mas } : null;
}
const memo = new WeakMap(); // rom -> Map("prim,sec" -> programa)

function programa(rom, mm) {
  if (!mm.pPrim) return null;
  if (!memo.has(rom)) memo.set(rom, new Map());
  const cache = memo.get(rom), k = `${mm.pPrim},${mm.pSec}`;
  if (!cache.has(k)) {
    const { anims, avisos } = programaDe(rom, mm.pPrim, mm.pSec);
    for (const a of avisos) console.warn(`  Aviso (animaciones de tiles): ${a}`);
    cache.set(k, anims);
  }
  return cache.get(k);
}

// { datos, atlas } de un mapa dibujado con `margen` casillas alrededor y sus vecinos (como dibujarMapa), o null si
// en él no se mueve nada
export function animarMapa(rom, m, margen, vecinos = []) {
  const pistas = [], pistaDe = new Map(); // "tile,n,ciclo,eventos" -> índice en pistas
  const tiles = [], tileDe = new Map(); // atlas: [datos, offset, paleta, hflip, vflip]
  const bloques = [], bloqueDe = new Map();
  const celdas = [];
  const ponerTile = (k, datos, o, pal, hf, vf) => {
    if (!tileDe.has(k)) { tileDe.set(k, tiles.length); tiles.push([datos, o, pal, hf, vf]); }
    return tileDe.get(k);
  };
  for (let my = -margen; my < m.alto + margen; my++) {
    for (let mx = -margen; mx < m.ancho + margen; mx++) {
      const [mm, bloque] = bloqueVisto(m, vecinos, mx, my);
      const anims = programa(rom, mm);
      if (!anims?.length) continue;
      const id = bloque & 0x3FF, kb = `${mm.pPrim},${mm.pSec},${id}`;
      if (!bloqueDe.has(kb)) bloqueDe.set(kb, armarBloque());
      const b = bloqueDe.get(kb);
      if (b >= 0) celdas.push(mx + margen, my + margen, b);

      function armarBloque() {
        const mt = metatile(rom, mm, id);
        const capaTipo = (mt.atributo >> 12) & 0xF, hierbaAlta = (mt.atributo & 0xFF) === 2;
        const a = [], r = [];
        let mueve = false, mueveArriba = false;
        for (let capa = 0; capa < 2; capa++) {
          const abajo = capa === 0 || capaTipo === 1 || hierbaAlta;
          for (let t = 0; t < 4; t++) {
            const e = rom.u16(mt.o + (capa * 4 + t) * 2);
            const tile = e & 0x3FF, np = e >> 12, hf = e & 0x400 ? 1 : 0, vf = e & 0x800 ? 1 : 0;
            const pal = paleta(mm, np);
            const an = anims.find((x) => tile >= x.tile && tile < x.tile + x.n);
            let entrada;
            if (an) {
              const cuadros = [...new Set(an.eventos.map(([, src]) => src))];
              const kp = `${an.tile},${an.n},${an.ciclo},${an.eventos.map(([t2, s]) => `${t2}:${s}`).join(' ')}`;
              if (!pistaDe.has(kp)) {
                pistaDe.set(kp, pistas.length);
                pistas.push({ ciclo: an.ciclo, ev: an.eventos.map(([t2, s]) => [t2, cuadros.indexOf(s)]) });
              }
              const p = pistaDe.get(kp), off = tile - an.tile;
              // los cuadros de una pista, uno tras otro en el atlas
              const k0 = `p${p},${off},${mm.pPrim},${mm.pSec},${np},${hf},${vf}`;
              if (!tileDe.has(`${k0}#0`)) cuadros.forEach((src, k) => ponerTile(`${k0}#${k}`, rom.b, src - 0x08000000 + off * 32, pal, hf, vf));
              entrada = [t, tileDe.get(`${k0}#0`), p];
              mueve = true;
              if (!abajo) mueveArriba = true;
            } else {
              const corte = mm.corte.tiles;
              const [datos, o] = tile < corte ? [mm.prim.tiles, tile * 32] : [mm.sec.tiles, (tile - corte) * 32];
              entrada = [t, ponerTile(`${mm.pPrim},${mm.pSec},${tile},${np},${hf},${vf}`, datos, o, pal, hf, vf)];
            }
            (abajo ? a : r).push(entrada);
          }
        }
        if (!mueve) return -1;
        bloques.push(mueveArriba ? { a, r } : { a });
        return bloques.length - 1;
      }
    }
  }
  const suelo = sueloDe(rom, m);
  if (!celdas.length && !suelo) return null;
  const atlas = new Imagen(POR_FILA * 8, Math.max(1, Math.ceil(tiles.length / POR_FILA)) * 8);
  tiles.forEach(([datos, o, pal, hf, vf], i) => dibujarTile(atlas, datos, o, pal, (i % POR_FILA) * 8, Math.floor(i / POR_FILA) * 8, hf, vf));
  const fondo = paleta(m, 0)[0];
  return { datos: { fondo: [...fondo], pistas, bloques, celdas, ...(suelo ? { suelo } : {}) }, atlas };
}

function escribir(carpeta, nombre, datos) {
  const destino = path.join(carpeta, nombre);
  fs.writeFileSync(`${destino}.tmp`, datos);
  fs.renameSync(`${destino}.tmp`, destino);
}

// Escribe (o borra, si ya no se mueve nada ni hay arena o charcos) las animaciones de un mapa. Devuelve cuántas
// casillas se mueven (o true si solo tiene arena o charcos).
export function escribirAnimMapa(carpeta, rom, m, id, margen, vecinos) {
  const r = animarMapa(rom, m, margen, vecinos);
  if (!r) {
    for (const f of [`${id}-anim.json`, `${id}-anim.png`]) fs.rmSync(path.join(carpeta, f), { force: true });
    return 0;
  }
  escribir(carpeta, `${id}-anim.png`, r.atlas.png());
  escribir(carpeta, `${id}-anim.json`, JSON.stringify(r.datos));
  return r.datos.celdas.length / 3 || true;
}

// datos/mapas/animados.json con los mapas que tienen <id>-anim.json
export function escribirIndiceAnimados(carpeta) {
  const ids = fs.readdirSync(carpeta).filter((f) => f.endsWith('-anim.json')).map((f) => f.slice(0, -'-anim.json'.length)).sort();
  escribir(carpeta, 'animados.json', JSON.stringify(ids));
  return ids.length;
}

// --- desde la consola: los mapas de la ROM que ya están en datos/mapas ----------------------------------------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ruta = process.argv[2];
  if (!ruta) { console.error('uso: node herramientas/animMapas.mjs <rom.gba>'); process.exit(1); }
  const rom = new Rom(fs.readFileSync(ruta));
  const carpeta = fileURLToPath(new URL('../datos/mapas/', import.meta.url));
  const MARGEN = 24;
  const grupos = buscarGrupos(rom);
  const ids = fs.readdirSync(carpeta).filter((f) => /^\d+\.\d+\.json$/.test(f)).map((f) => f.slice(0, -5));
  let con = 0, casillas = 0;
  const t0 = Date.now();
  for (const id of ids) {
    const json = JSON.parse(fs.readFileSync(path.join(carpeta, `${id}.json`), 'utf8'));
    if (json.diseno) continue; // los mapas diseñados (lienzo.mjs) se hacen al sacarlos
    const [g, n] = id.split('.').map(Number);
    let m;
    try { m = leerMapa(rom, grupos, g, n); } catch { continue; }
    const k = escribirAnimMapa(carpeta, rom, m, id, json.margen ?? MARGEN, leerConexiones(rom, grupos, m));
    if (k) { con++; casillas += k === true ? 0 : k; }
  }
  const total = escribirIndiceAnimados(carpeta);
  console.log(`animaciones de tiles y suelo: ${con} mapas de la ROM (${casillas} casillas que se mueven), ${total} en el índice, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
