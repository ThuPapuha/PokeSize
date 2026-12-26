// Pruebas de los entrenadores automáticos (herramientas/poblar.mjs) con las recetas de Hoenn, Kanto y Johto
// (herramientas/poblar/): que todos pasen la revisión del juego, vean el camino, peleen con el nivel de su lugar y
// nunca tapen el paso, y que lo que pusiste tú en el editor no se toque.
// Usan los mapas de esas regiones sacados de tu ROM (datos/); si no están, se saltan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { limpiarProyecto, cargarProyecto, npcDe } from '../servidor/proyectos.mjs';
import { casillasQueVe, equipoDe } from '../servidor/entrenadores.mjs';
import { poblar, entradas, leerReceta, PREFIJO } from '../herramientas/poblar.mjs';
import { DIRECCIONES, prepararMapa, puedePisar, elevacionTras, celda } from '../publico/reglas.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(AQUI, '..');
const DATOS = path.join(APP, 'datos');
const datos = cargarDatos(path.join(DATOS, 'combate'));
let indice = null;
try { indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')); } catch { /* sin datos */ }
const reglas = JSON.parse(fs.readFileSync(path.join(APP, 'historia', 'entrenadores.json'), 'utf8'));
const REGIONES = ['hoenn', 'kanto', 'johto'];
const sin = (region) => (datos && indice?.regiones?.[region] ? false : `faltan datos/ con los mapas de ${region} (corre el extractor con tu ROM)`);

const cache = new Map();
function mapasDe(region) {
  if (!cache.has(region)) {
    const dir = path.join(DATOS, 'mapas');
    cache.set(region, fs.readdirSync(dir).filter((f) => /^\d+\.\d+\.json$/.test(f))
      .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))).filter((m) => m.region === region));
  }
  return cache.get(region);
}
const correr = (region, extra = {}) => poblar({
  conf: leerReceta(region), mapas: mapasDe(region), datos, sprites: indice.npcs, clases: reglas.clases, ellas: reglas.ellas, ...extra,
});
const revisar = (region, p) => {
  const porId = new Map(mapasDe(region).map((m) => [m.id, prepararMapa(structuredClone(m))]));
  return limpiarProyecto(p, { mapa: (id) => porId.get(id) ?? null, datos, sprites: indice.npcs });
};
// el nivel de cada mapa según la receta (solo los mapas que llena)
function nivelesPorMapa(region) {
  const r = new Map();
  for (const l of leerReceta(region).lugares) {
    for (const nombre of [].concat(l.lugar)) {
      for (const m of mapasDe(region)) if (m.nombre === nombre && !m.interior && (!l.mapas || l.mapas.includes(m.id))) r.set(m.id, l.niveles);
    }
  }
  return r;
}

// Hasta dónde se llega caminando desde cada entrada del mapa (hecho aparte del script, para comprobarlo)
function alcance(m, semillas, tapadas) {
  const W = m.ancho, visto = new Set(), llega = new Set(), cola = [];
  for (const [x, y] of semillas) {
    const e = celda(m, x, y) & 15;
    if (tapadas.has(y * W + x) || visto.has(`${x},${y},${e}`)) continue;
    visto.add(`${x},${y},${e}`); llega.add(y * W + x); cola.push([x, y, e]);
  }
  while (cola.length) {
    const [x, y, e] = cola.pop();
    for (const [dx, dy] of Object.values(DIRECCIONES)) {
      const nx = x + dx, ny = y + dy;
      if (!puedePisar(m, nx, ny, e) || tapadas.has(ny * W + nx)) continue;
      const ne = elevacionTras(m, x, y, nx, ny, e);
      if (visto.has(`${nx},${ny},${ne}`)) continue;
      visto.add(`${nx},${ny},${ne}`); llega.add(ny * W + nx); cola.push([nx, ny, ne]);
    }
  }
  return llega;
}

for (const region of REGIONES) {
  test(`${region}: llena sus rutas con entrenadores nuevos que el juego acepta tal cual, con el nivel de su lugar`, { skip: sin(region) }, () => {
    const conf = leerReceta(region);
    const { proyecto, avisos } = correr(region);
    assert.deepEqual(avisos, []);
    const autos = proyecto.entrenadores;
    assert.ok(autos.length >= 60, `salieron ${autos.length}`);
    const r = revisar(region, proyecto);
    assert.deepEqual(r.avisos, []);
    assert.equal(r.proyecto.entrenadores.length, autos.length);
    const niveles = nivelesPorMapa(region);
    assert.equal(new Set(autos.map((e) => e.clave)).size, autos.length);
    assert.equal(new Set(autos.map((e) => e.nombre)).size, autos.length, 'no hay dos con el mismo nombre');
    for (const e of autos) {
      assert.ok(e.clave.startsWith(PREFIJO));
      assert.ok(niveles.has(e.mapa), `${e.nombre}: ${e.mapa} no es de ningún lugar de la receta`);
      const [min, max] = niveles.get(e.mapa);
      assert.ok(e.equipo.length >= 1 && e.equipo.length <= 6);
      for (const s of e.equipo) {
        assert.ok(datos.especie(s.especie)?.sel, `${e.nombre}: especie ${s.especie}`);
        assert.ok(s.nivel >= min && s.nivel <= max, `${e.nombre} (${e.mapa}): nivel ${s.nivel} fuera de ${min}-${max}`);
      }
      assert.equal(Math.max(...e.equipo.map((s) => s.nivel)), max, 'su más fuerte va al tope del lugar');
      if (max <= 12) assert.ok(e.equipo.length <= 2, `${e.nombre}: muchos Pokémon para el inicio`);
      if (max >= 45) assert.ok(e.equipo.length >= 4, `${e.nombre}: pocos Pokémon para el final`);
      assert.ok(e.reto.length && e.vencido.length && e.nombre.length <= 24);
      assert.ok(![...e.reto, ...e.vencido].some((t) => t.includes('{')), `${e.nombre}: quedó un {marcador} en lo que dice`);
    }
    // los entrenadores de la ROM de los mapas que llena quedan ocultos (los nuevos los reemplazan)
    for (const id of new Set(autos.map((e) => e.mapa))) {
      const m = mapasDe(region).find((x) => x.id === id);
      const originales = m.npcs.map((n, i) => (n?.entrenador ? i : -1)).filter((i) => i >= 0);
      for (const i of originales) assert.ok(proyecto.ocultos[id]?.includes(i), `${m.nombre} (${id}): el NPC ${i} de la ROM sigue a la vista`);
    }
    assert.equal(conf.nombre[0], conf.nombre[0].toUpperCase());
    // sale siempre igual
    assert.deepEqual(correr(region).proyecto, proyecto);
  });

  test(`${region}: cada uno ve el camino, el juego le arma su equipo y ninguno tapa el paso`, { skip: sin(region) }, () => {
    const { proyecto } = correr(region);
    const crudos = mapasDe(region).map((m) => structuredClone(m));
    const { mapasJson } = cargarProyecto(proyecto, { mapas: crudos, datos, sprites: indice.npcs });
    const porMapa = new Map();
    for (const e of proyecto.entrenadores) porMapa.set(e.mapa, [...(porMapa.get(e.mapa) ?? []), e]);
    assert.ok(porMapa.size >= 20);
    // como en los juegos: unos miran a varios lados y otros te ven aunque estén volteados (alerta)
    const cuantos = (f) => proyecto.entrenadores.filter(f).length / proyecto.entrenadores.length;
    assert.ok(cuantos((e) => e.mov === 'mirar') >= 0.25, 'muchos miran a varios lados');
    assert.ok(cuantos((e) => e.alerta) >= 0.1 && cuantos((e) => e.alerta) <= 0.4, 'algunos son atentos');
    for (const [id, lista] of porMapa) {
      const m = prepararMapa(JSON.parse(mapasJson.get(id)));
      const W = m.ancho;
      const npcs = m.npcs.filter(Boolean);
      for (const e of lista) {
        const n = npcs.find((o) => o.ruta === e.clave);
        assert.ok(n, `${e.clave} está en el mapa que manda el servidor`);
        const ocupada = (x, y) => npcs.some((o) => o !== n && o.x === x && o.y === y);
        for (const d of e.mov === 'mirar' ? e.dirs : [e.dir]) {
          assert.ok(casillasQueVe(m, n, n.x, n.y, d, ocupada).length >= 2, `${e.nombre} (${id}) mirando ${d} ve menos de 2 casillas`);
        }
        assert.equal(n.alerta === true, e.alerta === true, `${e.nombre}: el NPC del mapa sabe si es atento`);
        const equipo = equipoDe(datos, npcDe(m, e), m);
        assert.equal(equipo.sets.length, e.equipo.length);
        assert.ok(equipo.sets.every((s) => s.movimientos.length >= 1));
      }
      // con y sin los nuevos, desde cada entrada se llega a lo mismo (menos donde están parados)
      const crudo = prepararMapa(structuredClone(mapasDe(region).find((x) => x.id === id)));
      const ocultos = new Set(proyecto.ocultos[id] || []);
      const rom = new Set(crudo.npcs.map((o, i) => (o && !ocultos.has(i) ? o.y * W + o.x : -1)).filter((k) => k >= 0));
      const conNuevos = new Set([...rom, ...lista.map((e) => e.y * W + e.x)]);
      for (const g of entradas(crudo)) {
        const antes = alcance(crudo, g, rom), despues = alcance(crudo, g, conNuevos);
        const faltan = [...antes].filter((k) => !despues.has(k) && !conNuevos.has(k));
        assert.deepEqual(faltan.map((k) => [k % W, Math.floor(k / W)]), [], `${m.nombre} (${id}): alguien tapa el paso`);
      }
    }
  });
}

test('las recetas de región usan lo común (clases, textos, nombres) y pueden cambiar lo suyo', { skip: sin('kanto') }, () => {
  const comun = JSON.parse(fs.readFileSync(path.join(APP, 'herramientas', 'poblar', 'comun.json'), 'utf8'));
  for (const region of REGIONES) {
    const conf = leerReceta(region);
    assert.equal(conf.region, region);
    assert.deepEqual(conf.clases, comun.clases);
    assert.deepEqual(conf.nombres, comun.nombres);
    assert.ok(conf.lugares.length >= 20);
  }
  // un texto con {region} sale con el nombre de la región
  const conf = leerReceta('kanto');
  const soloUno = { ...conf, lugares: [conf.lugares.find((l) => l.lugar === 'Ruta 3')], clases: {}, generico: { reto: ['¡Bienvenido a {region}!'], vencido: ['Adiós, {region}.'] } };
  const { proyecto } = poblar({ conf: soloUno, mapas: mapasDe('kanto'), datos, sprites: indice.npcs, clases: reglas.clases, ellas: reglas.ellas });
  assert.ok(proyecto.entrenadores.length >= 1);
  for (const e of proyecto.entrenadores) assert.deepEqual([e.reto, e.vencido], [['¡Bienvenido a Kanto!'], ['Adiós, Kanto.']]);
  assert.equal(leerReceta('atlantida'), null);
});

test('lo que pusiste tú no se toca: se vuelve a correr sin duplicar y --quitar deja solo lo tuyo', { skip: sin('hoenn') }, () => {
  const ruta = prepararMapa(structuredClone(mapasDe('hoenn').find((m) => m.id === '0.17')));
  // un entrenador tuyo en una casilla libre de la Ruta 102, y un NPC normal que ocultaste
  let x = -1, y = -1;
  for (let yy = 2; yy < ruta.alto - 2 && x < 0; yy++) {
    for (let xx = 2; xx < ruta.ancho - 2 && x < 0; xx++) {
      if (puedePisar(ruta, xx, yy, 0) && (celda(ruta, xx, yy) & 15) === 3 && !ruta.npcs.some((n) => n && Math.abs(n.x - xx) + Math.abs(n.y - yy) <= 2)) { x = xx; y = yy; }
    }
  }
  const normal = ruta.npcs.findIndex((n) => n && !n.entrenador);
  assert.ok(x >= 0 && normal >= 0);
  const mio = { clave: 'ent-mio', tipo: 'ruta', mapa: '0.17', x, y, s: 8, dir: 1, mov: 'quieto', vista: 3, nombre: 'JOVEN Mío', estilo: 'entrenador', reto: ['¡Hola!'], vencido: ['Adiós.'], equipo: [{ especie: 263, nivel: 5 }] };
  const base = { version: 1, nombre: 'hoenn', region: 'hoenn', entrenadores: [mio], ocultos: { '0.17': [normal] } };
  const una = correr('hoenn', { proyecto: base }).proyecto;
  assert.deepEqual(una.entrenadores[0], mio);
  assert.ok(una.ocultos['0.17'].includes(normal));
  const aqui = una.entrenadores.filter((e) => e.mapa === '0.17' && e.clave.startsWith(PREFIJO));
  const espacio = leerReceta('hoenn').porMapa.espacio;
  assert.ok(aqui.every((e) => Math.max(Math.abs(e.x - x), Math.abs(e.y - y)) >= espacio), 'los nuevos no se le pegan');
  assert.ok(!una.entrenadores.some((e) => e.clave.startsWith(PREFIJO) && e.nombre === mio.nombre));
  // otra vez: los mismos, sin duplicar
  assert.deepEqual(correr('hoenn', { proyecto: una }).proyecto, una);
  // --quitar: solo queda lo tuyo (y lo que ocultaste tú)
  const sinAutos = correr('hoenn', { proyecto: una, quitar: true }).proyecto;
  assert.deepEqual(sinAutos.entrenadores, [mio]);
  assert.deepEqual(sinAutos.ocultos, { '0.17': [normal] });
});
