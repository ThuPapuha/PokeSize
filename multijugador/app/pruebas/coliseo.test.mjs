// Pruebas de la ISLA COLISEO (servidor/coliseo.mjs): la llave (semillas, pases libres, rondas), las reglas (todos al
// mismo nivel, límite de POKéMON), el mapa de la isla (rings y muelle), el barco que solo lleva a los campeones de la
// liga (y de vuelta), y con un servidor de prueba: un torneo de 4 completo (rings, gradas, anuncios a todo el
// servidor, la entrada de los finalistas, el campeón y su salón), la inscripción, quien no se presenta (W.O.) y las
// gradas grandes de las peleas del torneo. Lo que usa datos/ o proyectos/ se salta si no están.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { validarEquipo, curvaDe } from '../servidor/combate/pokemon.mjs';
import { Cuentas } from '../servidor/cuentas.mjs';
import { crearServidor, PROTOCOLO } from '../servidor/servidor.mjs';
import { movsPorNivel } from '../servidor/historia.mjs';
import { cargarProyecto } from '../servidor/proyectos.mjs';
import { Peleas, MAX_ESPECTADORES } from '../servidor/peleas.mjs';
import {
  Coliseo, armarLlave, ordenSemillas, nombreRonda, limpiarReglas, equipoTorneo, RINGS, MAPA_ISLA, REGION_ISLA, MAX_PUBLICO, TIPOS_COLISEO,
} from '../servidor/coliseo.mjs';
import { leerPng } from '../herramientas/arte.mjs';
import coliseo, { CAMPO, RINGS_DISENO, LLEGADA } from '../herramientas/disenos/coliseo.mjs';
import { revisarIsla, nombreNpc } from '../herramientas/editor/publico/revisarIsla.js';
import { DIRECCIONES, OPUESTA, prepararMapa, puedePisar, celda, esAgua } from '../publico/reglas.js';
import { expParaNivel } from '../publico/crecimiento.js';
import { limpiarColiseo, limpiarTorneo, limpiarFicha, dibujarTrofeo, NOMBRES_RINGS } from '../publico/coliseo.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(AQUI, '..');
const DATOS = path.join(APP, 'datos');
let indice = null;
try { indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')); } catch { /* sin datos */ }
const leerMapa = (id) => JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8'));
const leerProyecto = (r) => JSON.parse(fs.readFileSync(path.join(APP, 'proyectos', `${r}.json`), 'utf8'));
const REGIONES = ['hoenn', 'kanto', 'johto'];
const PUERTOS = { hoenn: '0.1', kanto: '37.62', johto: '35.3' };
const hayIsla = Boolean(indice?.mapas?.[MAPA_ISLA]) && fs.existsSync(path.join(DATOS, 'mapas', `${MAPA_ISLA}.json`));
const hayProyectos = REGIONES.every((r) => fs.existsSync(path.join(APP, 'proyectos', `${r}.json`)));
const sinIsla = hayIsla ? false : 'falta la isla (node herramientas/extraer.mjs <rom> --solo-coliseo)';
const datos = indice && fs.existsSync(path.join(DATOS, 'combate')) ? cargarDatos(path.join(DATOS, 'combate')) : null;
const sinDatos = datos ? false : 'faltan los datos de combate';
const sin = sinIsla || sinDatos || (hayProyectos && REGIONES.every((r) => indice?.regiones?.[r]) ? false : 'faltan las regiones o proyectos/');
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ------------------------------------------------------------ la llave (sin datos)

test('las semillas: 1 contra la última y las mejores no se cruzan hasta el final', () => {
  assert.deepEqual(ordenSemillas(2), [1, 2]);
  assert.deepEqual(ordenSemillas(4), [1, 4, 2, 3]);
  assert.deepEqual(ordenSemillas(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  const o = ordenSemillas(16);
  assert.equal(new Set(o).size, 16);
  for (let k = 0; k < 16; k += 2) assert.equal(o[k] + o[k + 1], 17, 'cada pareja suma n+1');
  assert.ok(o.indexOf(1) < 8 && o.indexOf(2) >= 8, 'la 1 y la 2 van en mitades distintas');
});

test('la llave: todos una vez, rondas que se van partiendo y los huecos son pases libres de las mejores semillas', () => {
  for (let n = 2; n <= 16; n++) {
    let x = 7;
    const azar = () => { x = (x * 1103515245 + 12345) % 2 ** 31; return x / 2 ** 31; };
    const rondas = armarLlave(n, azar);
    const S = 2 ** Math.ceil(Math.log2(n));
    assert.equal(rondas.length, Math.log2(S), `n=${n}: rondas`);
    assert.equal(rondas[0].length, S / 2);
    rondas.forEach((ro, r) => assert.equal(ro.length, S / 2 ** (r + 1)));
    const vistos = rondas[0].flatMap((p) => [p.a, p.b]).filter((i) => i !== null);
    assert.deepEqual([...vistos].sort((a, b) => a - b), [...Array(n).keys()], `n=${n}: cada inscrito una vez`);
    assert.equal(rondas[0].filter((p) => p.b === null).length, S - n, `n=${n}: pases libres`);
    assert.ok(rondas[0].every((p) => p.a !== null), `n=${n}: nunca un pase contra un pase`);
    assert.ok(rondas.slice(1).every((ro) => ro.every((p) => p.a === null && p.b === null && p.estado === 'espera')));
  }
  assert.equal(nombreRonda(3, 4), 'FINAL');
  assert.equal(nombreRonda(2, 4), 'SEMIFINAL');
  assert.equal(nombreRonda(1, 4), 'CUARTOS DE FINAL');
  assert.equal(nombreRonda(0, 4), 'OCTAVOS DE FINAL');
  assert.equal(nombreRonda(0, 1), 'FINAL');
});

test('las reglas: solo 4, 8 o 16 jugadores, nivel 50 o 100 y 3, 4 o 6 POKéMON; los mensajes del coliseo son estos', () => {
  assert.deepEqual(limpiarReglas({ tam: 8, nivel: 50, limite: 3, x: 1 }), { tam: 8, nivel: 50, limite: 3 });
  for (const malo of [{ tam: 5, nivel: 50, limite: 3 }, { tam: 8, nivel: 51, limite: 3 }, { tam: 8, nivel: 50, limite: 7 }, null, { tam: '8', nivel: 50, limite: 3 }]) {
    assert.equal(limpiarReglas(malo), null, JSON.stringify(malo));
  }
  assert.deepEqual([...TIPOS_COLISEO].sort(), ['coliseo', 'coliseo_cancelar', 'coliseo_crear', 'coliseo_empezar', 'coliseo_inscribir', 'coliseo_mirar', 'coliseo_salir']);
});

test('los rings: cinco (el GRAN RING primero), dentro del campo, frente a frente y mirándose', () => {
  assert.equal(RINGS.length, 5);
  assert.equal(RINGS[0].nombre, 'GRAN RING');
  RINGS.forEach((r, i) => {
    const d = RINGS_DISENO[i];
    for (const lado of [r.a, r.b]) {
      assert.ok(lado.x > d.x - 1 && lado.x < d.x + d.w && lado.y >= d.y && lado.y < d.y + d.h, `${r.nombre}: dentro de su ring`);
      assert.ok(lado.x >= CAMPO.x && lado.x < CAMPO.x + CAMPO.w && lado.y >= CAMPO.y && lado.y < CAMPO.y + CAMPO.h, `${r.nombre}: dentro del campo`);
    }
    assert.equal(r.a.y, r.b.y);
    assert.ok(r.a.x < r.b.x);
    assert.equal(r.a.dir, 4);
    assert.equal(r.b.dir, 3);
  });
});

// ------------------------------------------------------------ el mapa de la isla

// la isla de antes (islaAnterior en herramientas/disenos/coliseo.mjs): ahora la pinta el usuario en el editor
const sinIslaAnterior = coliseo.adornos ? false : 'la isla de antes ya no se dibuja (la pinta el usuario en el editor, /isla)';
test('los cinco rings y el paseo conservan los mosaicos originales por debajo del jugador', { skip: sinIsla || sinIslaAnterior }, () => {
  const capa = (id, nombre) => leerPng(fs.readFileSync(path.join(DATOS, 'mapas', id + '-' + nombre + '.png')));
  const isla = capa(MAPA_ISLA, 'abajo'), frente = capa(MAPA_ISLA, 'arriba');
  const margen = leerMapa(MAPA_ISLA).margen;
  // Comparamos las piezas con las del juego ya extraído, sin necesitar la ROM.
  for (const [id, x, y, a, b, w, h] of [
    ['36.75',11,20.5,4,4,5,6], ['36.77',43,20.5,4,4,5,6],
    ['36.78',11,31.5,4,7,5,6], ['36.76',43,31.5,4,4,5,6],
    ['36.79',28,25,5,7,3,4], ['16.9',27,32,3,6,5,1], ['10.3',28,38,1,3,3,1],
  ]) {
    const fuente = capa(id, 'abajo');
    fuente.encima(capa(id, 'arriba'));
    const borde = leerMapa(id).margen;
    for (let j = 0; j < h * 16; j++) {
      const fila = ((y + margen) * 16 + j) * isla.w + (x + margen) * 16;
      const origen = ((b + borde) * 16 + j) * fuente.w + (a + borde) * 16;
      const linea = (img, inicio) => img.px.subarray(inicio * 4, (inicio + w * 16) * 4);
      assert.deepEqual(linea(isla, fila), linea(fuente, origen), id + ' fila ' + j);
      assert.ok(linea(frente, fila).every((v,i) => i % 4 !== 3 || !v), id + ' tapa al jugador');
    }
  }
});

test('la isla: de la región coliseo, solo en barco y con la gente del torneo', { skip: sinIsla }, () => {
  const m = prepararMapa(leerMapa(MAPA_ISLA));
  assert.equal(m.region, REGION_ISLA);
  assert.equal(indice.mapas[MAPA_ISLA].region, REGION_ISLA);
  assert.equal(m.lugar, 'isla-coliseo');
  assert.equal(m.warps.length, 0, 'a la isla solo se llega en barco');
  assert.equal(m.conexiones.length, 0);
  const quien = (k) => m.npcs.find((n) => n?.coliseo === k);
  for (const k of ['recepcion', 'arbitro', 'barco']) assert.ok(quien(k), `falta ${k}`);
  assert.ok(m.npcs.some((n) => n?.enfermera), 'falta la enfermera');
  for (const r of REGIONES) {
    const { mapa, x, y } = leerProyecto(r).transportes.find((t) => t.clave === 'coliseo-barco').destino;
    assert.deepEqual({ mapa, x, y }, { mapa: MAPA_ISLA, ...LLEGADA }, `${r}: el barco deja donde el editor marca la llegada`);
  }
});

// La isla la pinta el usuario en el editor (/isla): mientras le falte lo mínimo (lo mismo que avisa el editor), esta
// queda pendiente; cuando ya se pueda jugar, revisa que se pise donde se pelea y donde se llega, y que se hable con todos
const islaReal = hayIsla ? prepararMapa(leerMapa(MAPA_ISLA)) : null;
const pisaIsla = (x, y) => !esAgua(islaReal, x, y) && puedePisar(islaReal, x, y, celda(islaReal, x, y) & 15); // a pie
const problemasIsla = islaReal ? revisarIsla({
  ancho: islaReal.ancho, alto: islaReal.alto, pisable: pisaIsla, llegada: LLEGADA,
  peleadores: RINGS.flatMap((r) => [r.a, r.b].map(({ x, y }) => ({ nombre: r.nombre, x, y }))),
  npcs: islaReal.npcs.filter(Boolean).map((n) => ({ nombre: nombreNpc(n), x: n.x, y: n.y })),
}) : [];
test('la isla pintada se juega: se pisa donde se pelea y donde se llega, y se habla con todos', { skip: sinIsla || (problemasIsla.length ? `la isla está en obras: ${problemasIsla[0]}` : false) }, () => {
  assert.deepEqual(problemasIsla, []);
});

test('la isla de antes: el recorrido, el muelle y los letreros', { skip: sinIsla || sinIslaAnterior }, () => {
  const m = prepararMapa(leerMapa(MAPA_ISLA));
  const pisa = (x, y) => puedePisar(m, x, y, celda(m, x, y) & 15);
  const quien = (k) => m.npcs.find((n) => n?.coliseo === k);
  // Recorrido real desde la llegada, sin atravesar agentes ni mostradores.
  const ocupadas = new Set(m.npcs.filter(Boolean).map(n => n.y * m.ancho + n.x));
  const vistas = new Set([50 * m.ancho + 29]);
  const lados = [-1, 1, -m.ancho, m.ancho];
  for (const i of vistas) for (const d of lados) {
    const j = i + d;
    if (!ocupadas.has(j) && puedePisar(m, j % m.ancho, Math.floor(j / m.ancho), 3)) vistas.add(j);
  }
  for (const r of RINGS) for (const l of [r.a, r.b]) assert.ok(vistas.has(l.y * m.ancho + l.x), r.nombre);
  for (const i of ocupadas) assert.ok(lados.some(d => vistas.has(i + d)), 'se puede hablar con NPC ' + i);
  assert.ok(!pisa(28, 12) && !pisa(31, 50), 'mar y borde del muelle cerrados');
  // al MARINERO se le habla desde el muelle
  const b = quien('barco');
  assert.ok(pisa(b.x, b.y - 1));
  // los letreros hablan de la tecla J (la T es el chat)
  const textos = JSON.stringify(m);
  assert.ok(textos.includes('tecla J') && !textos.includes('tecla T'));
});

test('cada región tiene su barco a la isla: 8 medallas, solo campeones, en un muelle que se pisa', { skip: sinIsla || (hayProyectos ? false : 'faltan proyectos/') }, () => {
  for (const r of REGIONES) {
    const t = leerProyecto(r).transportes.filter((x) => x.clave === 'coliseo-barco');
    assert.equal(t.length, 1, r);
    assert.equal(t[0].mapa, PUERTOS[r]);
    assert.equal(t[0].requiere, 8);
    assert.equal(t[0].soloCampeones, true);
    assert.equal(t[0].destino.mapa, MAPA_ISLA);
    const m = prepararMapa(leerMapa(t[0].mapa));
    assert.equal(m.region, r);
    const [dx, dy] = DIRECCIONES[t[0].dir];
    assert.ok(puedePisar(m, t[0].x + dx, t[0].y + dy, celda(m, t[0].x + dx, t[0].y + dy) & 15), `${r}: delante del MARINERO se pisa`);
  }
});

// ------------------------------------------------------------ las reglas del equipo (con datos)

const especie = (n) => datos.especies.findIndex((e) => e?.sel && e.n === n);
function setDe(nombre, nivel) {
  const sp = especie(nombre);
  return {
    especie: sp, nivel, exp: expParaNivel(curvaDe(datos.especie(sp)), nivel), movimientos: movsPorNivel(datos, sp, nivel),
    habilidad: 0, objeto: 0, tera: datos.especie(sp).t[0], naturaleza: 0, ivs: Array(6).fill(31), evs: [0, 0, 0, 0, 0, 0],
  };
}
function equipo(...lista) {
  const r = validarEquipo(datos, lista.map(([n, nv]) => setDe(n, nv)));
  assert.equal(r.error, undefined);
  return r.equipo;
}

test('el navegador revisa los mensajes del coliseo: lo raro se tira o se arregla', () => {
  assert.equal(limpiarTorneo(null), null);
  assert.equal(limpiarTorneo({ estado: 'otro' }), null);
  assert.equal(limpiarTorneo({ estado: 'fin', inscritos: [{ nombre: '' }] }), null, 'un inscrito sin nombre: no se enseña nada');
  const t = limpiarTorneo({
    estado: 'jugando', tam: 99, nivel: 7, limite: 9, campeon: 4,
    inscritos: [{ nombre: 'A<b>', region: 'marte', equipo: [{ especie: 25, shiny: 1 }, { especie: -1 }, { especie: 'x' }] }, { nombre: 'B', conectado: false }],
    rondas: [[{ a: 0, b: 7, ganador: 5, estado: 'raro', ring: 9, mirando: -3, wo: 'trampa' }]],
  });
  assert.deepEqual([t.tam, t.nivel, t.limite, t.campeon], [8, 50, 3, null]);
  assert.equal(t.inscritos[0].nombre, 'Ab');
  assert.equal(t.inscritos[0].region, null);
  assert.deepEqual(t.inscritos[0].equipo, [{ especie: 25, shiny: false }]);
  assert.equal(t.inscritos[1].conectado, false);
  assert.deepEqual(t.rondas[0][0], { a: 0, b: null, ganador: null, estado: 'espera', ring: null, wo: null, mirando: 0 });
  assert.equal(t.nombresRondas[0], 'RONDA 1');
  const v = limpiarColiseo({ yo: { inscrito: 3, admin: 'si' }, salon: [{ nombre: 'Cora', fecha: 1, jugadores: 4, nivel: 100, equipo: [] }, { nada: 1 }] });
  assert.equal(v.torneo, null);
  assert.deepEqual(v.yo, { inscrito: 3, organiza: false, enIsla: false, admin: false });
  assert.equal(v.salon.length, 1);
  assert.equal(v.salon[0].nivel, 100);
  assert.equal(NOMBRES_RINGS.length, RINGS.length);
  assert.deepEqual(NOMBRES_RINGS, RINGS.map((r) => r.nombre));
});

test('el trofeo se dibuja pixel por pixel, parejo y dentro de su cuadro', () => {
  const puntos = new Map();
  let color = null;
  const lienzo = { width: 0, height: 0, getContext: () => ({ clearRect() {}, set fillStyle(c) { color = c; }, fillRect(x, y) { puntos.set(`${x},${y}`, color); } }) };
  dibujarTrofeo(lienzo);
  assert.deepEqual([lienzo.width, lienzo.height], [32, 40]);
  assert.ok(puntos.size > 400, 'tiene cuerpo');
  for (const k of puntos.keys()) { const [x, y] = k.split(',').map(Number); assert.ok(x >= 0 && x < 32 && y >= 0 && y < 40); }
  // la silueta es simétrica (el centro es la columna 16: x y 31 - x)
  let iguales = 0, total = 0;
  for (const k of puntos.keys()) { const [x, y] = k.split(',').map(Number); total++; if (puntos.has(`${31 - x},${y}`)) iguales++; }
  assert.ok(iguales / total > 0.9, `simétrica: ${iguales}/${total}`);
});

test('el equipo del torneo: una copia de los elegidos, todos al nivel de la regla, sin PS ni estado', { skip: sinDatos }, () => {
  const mio = equipo(['Pikachu', 12], ['Bulbasaur', 88], ['Charmander', 50]);
  mio[0].ps = 3; mio[0].estado = 'par'; mio[1].shiny = true;
  const r = equipoTorneo(datos, mio, [1, 0], { nivel: 50, limite: 3 });
  assert.equal(r.error, undefined);
  assert.deepEqual(r.equipo.map((s) => s.especie), [especie('Bulbasaur'), especie('Pikachu')]);
  for (const s of r.equipo) {
    assert.equal(s.nivel, 50);
    assert.equal(s.exp, expParaNivel(curvaDe(datos.especie(s.especie)), 50));
    assert.equal(s.ps, undefined);
    assert.equal(s.estado, undefined);
  }
  assert.equal(r.equipo[0].shiny, true, 'shiny sigue siendo shiny');
  assert.equal(mio[0].nivel, 12, 'tu equipo no se toca');
  assert.equal(mio[0].ps, 3);
  assert.equal(equipoTorneo(datos, mio, [0, 1, 2], { nivel: 100, limite: 6 }).equipo.every((s) => s.nivel === 100), true);
  assert.match(equipoTorneo(datos, mio, [0, 1, 2], { nivel: 50, limite: 2 }).error, /de 1 a 2/);
  assert.match(equipoTorneo(datos, mio, [0, 0], { nivel: 50, limite: 3 }).error, /no están/);
  assert.match(equipoTorneo(datos, mio, [5], { nivel: 50, limite: 3 }).error, /no están/);
  assert.match(equipoTorneo(datos, mio, [], { nivel: 50, limite: 3 }).error, /de 1 a 3/);
  assert.match(equipoTorneo(datos, [], [0], { nivel: 50, limite: 3 }).error, /Necesitas/);
});

test('las peleas del torneo tienen gradas grandes; las demás, las de siempre (y cada cambio llega a las gradas)', { skip: sinDatos }, () => {
  const enviados = [];
  const jugadores = new Map();
  const jugador = (id) => {
    const j = { id, nombre: `J${id}`, personaje: 'chica', colores: {}, pelea: null, mira: null, con: { enviar: (t) => enviados.push([id, JSON.parse(t)]) } };
    jugadores.set(id, j);
    return j;
  };
  const juego = {
    jugadores, log: () => {}, mapaDe: () => null,
    enviar: (j, m) => j.con.enviar(JSON.stringify(m)), error: (j, codigo, texto) => j.con.enviar(JSON.stringify({ t: 'error', codigo, texto })),
  };
  juego.coliseo = new Coliseo(juego, datos);
  const peleas = new Peleas(juego, datos);
  const b = { lados: [{ nombre: 'J1' }, { nombre: 'J2' }], estado: () => ({}) };
  const armar = (id, torneo) => {
    const [x, y] = [jugador(id), jugador(id + 1)];
    const pelea = { id, b, jugadores: [x, y], tipo: 'jugadores', espectadores: new Set(), ...(torneo ? { torneo } : {}) };
    x.pelea = pelea; y.pelea = pelea;
    peleas.lista.set(id, pelea);
    return pelea;
  };
  const normal = armar(1, null), torneo = armar(3, { id: 1, ronda: 0, k: 0, publico: MAX_PUBLICO });
  for (let k = 0; k < 12; k++) peleas.espectar(jugador(100 + k), { id: 1 });
  assert.equal(normal.espectadores.size, MAX_ESPECTADORES);
  for (let k = 0; k < MAX_PUBLICO + 3; k++) peleas.espectar(jugador(200 + k), { id: 3 });
  assert.equal(torneo.espectadores.size, MAX_PUBLICO);
  assert.ok(MAX_PUBLICO > MAX_ESPECTADORES);
  const gradas = enviados.filter(([id, m]) => id === 3 && m.t === 'coliseo_gradas');
  assert.equal(gradas.length, MAX_PUBLICO, 'cada uno que llega a las gradas se avisa');
  assert.equal(gradas.at(-1)[1].total, MAX_PUBLICO);
  assert.ok(gradas.at(-1)[1].publico.length <= 24 && gradas.at(-1)[1].publico[0].nombre === 'J200');
  // el espectador de una pelea del torneo sabe que es del torneo
  assert.deepEqual(enviados.find(([id, m]) => id === 200 && m.t === 'combate')[1].torneo, torneo.torneo);
  peleas.dejarDeMirar(jugadores.get(200), true);
  assert.equal(enviados.filter(([id, m]) => id === 3 && m.t === 'coliseo_gradas').at(-1)[1].total, MAX_PUBLICO - 1);
  juego.coliseo.cerrar();
});

test('el salón de campeones se guarda y se vuelve a leer; las cuentas llevan sus números', { skip: sinDatos }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coliseo-'));
  const archivo = path.join(dir, 'coliseo.json');
  const juego = { jugadores: new Map(), log: () => {}, mapaDe: () => null, enviar: () => {}, difundir: () => {}, peleas: { lista: new Map() } };
  try {
    const c = new Coliseo(juego, datos, { archivo });
    assert.deepEqual(c.salon, []);
    const eq = equipo(['Pikachu', 50]);
    const cuenta = {};
    c.torneo = {
      id: 1, estado: 'jugando', tam: 4, nivel: 50, limite: 3, organiza: 0, ronda: 0, creado: 1,
      inscritos: [{ nombre: 'Ana', cuenta, equipo: eq, victorias: 0, personaje: 'chica', colores: {} }, { nombre: 'Beto', equipo: eq, victorias: 0 }],
      rondas: armarLlave(2, () => 0),
    };
    c.ganar(0, 0, c.torneo.rondas[0][0].a === 0 ? 0 : 1, null, true);
    const campeon = c.torneo.inscritos[c.torneo.campeon].nombre;
    assert.equal(c.torneo.estado, 'fin');
    const otra = new Coliseo(juego, datos, { archivo });
    assert.equal(otra.salon.length, 1);
    assert.equal(otra.salon[0].nombre, campeon);
    assert.equal(otra.salon[0].jugadores, 2);
    assert.deepEqual(otra.ranking(), [{ nombre: campeon, titulos: 1 }]);
    juego.cuentas = { lista: new Map([[campeon.toLowerCase(), { nombre: campeon, coliseo: { campeon: 9 } }]]) };
    assert.deepEqual(otra.ranking(), [{ nombre: campeon, titulos: 9 }], 'no suma dos veces los títulos del salón');
    delete juego.cuentas;
    assert.deepEqual(otra.salon[0].equipo, [{ especie: especie('Pikachu') }]);
    assert.equal(otra.siguiente, c.siguiente);
    if (campeon === 'Ana') assert.equal(cuenta.coliseo.campeon, 1);
    assert.equal(cuenta.coliseo.torneos, 1);
    c.cerrar(); otra.cerrar();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ------------------------------------------------------------ con un servidor de prueba

let s, puerto, cuentas, archivoSalon, dirSalon;
let pase = null;
const MAPAS = [MAPA_ISLA, ...Object.values(PUERTOS), ...REGIONES.map((r) => indice?.regiones?.[r]?.inicio).filter(Boolean)];

before(async () => {
  if (sin) return;
  cuentas = new Cuentas({ scryptOpciones: { N: 1024, r: 8, p: 1 } });
  pase = (await cuentas.crear('Capitana', 'secreto1', { base: 'chica', colores: {} }, '10.0.9.1')).token;
  // la isla de verdad la pinta el usuario (puede estar en obras): el barco y los torneos se prueban en una isla toda de
  // suelo, con su gente en su lugar
  const crudos = [...new Set(MAPAS)].map(leerMapa).map((m) => (m.id === MAPA_ISLA ? { ...m, celdas: m.celdas.map(() => 3), secos: [] } : m));
  const proyectos = REGIONES.map((region) => {
    const r = cargarProyecto(leerProyecto(region), { mapas: crudos, datos, sprites: indice.npcs ?? [] });
    return {
      id: region, nombre: r.proyecto.nombre, mapasJson: r.mapasJson, resumen: r.proyecto, region,
      nombreRegion: indice.regiones[region].nombre, inicio: indice.regiones[region].inicio,
    };
  });
  dirSalon = fs.mkdtempSync(path.join(os.tmpdir(), 'coliseo-salon-'));
  archivoSalon = path.join(dirSalon, 'coliseo.json');
  s = crearServidor({
    puerto: 0, host: '127.0.0.1', mapa: crudos.find((m) => m.id === indice.regiones.hoenn.inicio), mapas: crudos, max: 14, personajes: ['chica'],
    cuentas, combate: datos, log: () => {}, opcionesPelea: { encuentro: 0 }, proyectos,
    coliseo: { archivo: archivoSalon, tiempos: { llamado: 40, final: 300, ausente: 500, ronda: 40, reintento: 40, siguiente: 40 } },
  });
  puerto = await s.escuchar();
  for (const m of s.juego.mapas.values()) for (const o of s.juego.npcs.de(m)) if (o) o.pausa = performance.now() + 600000; // nadie se mueve solo
});
after(() => { s?.cerrar(); if (dirSalon) fs.rmSync(dirSalon, { recursive: true, force: true }); });
const abiertos = new Set();
afterEach(async () => {
  for (const c of [...abiertos]) { c.ws.close(); await c.cerrado; }
  await esperar(40);
  if (s) { s.juego.coliseo.cerrar(); s.juego.coliseo.torneo = null; }
});

// Un navegador de prueba: los mensajes en cola; recibir(ms) espera el siguiente (sin perder ninguno)
async function conectar(nombre, { region = 'hoenn', cuenta = false } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${puerto}/ws`);
  const cola = [], esperas = [], vistos = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    vistos.push(m.t);
    if (vistos.length > 16) vistos.shift();
    const w = esperas.shift();
    if (w) w(m); else cola.push(m);
  };
  const cerrado = new Promise((ok) => ws.addEventListener('close', ok));
  await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
  const c = {
    ws, cerrado, vistos, nombre,
    enviar: (m) => ws.send(JSON.stringify(m)),
    recibir(ms = 4000) {
      if (cola.length) return Promise.resolve(cola.shift());
      return new Promise((ok) => {
        const w = (m) => { clearTimeout(t); ok(m); };
        const t = setTimeout(() => { const i = esperas.indexOf(w); if (i >= 0) esperas.splice(i, 1); ok(null); }, ms);
        esperas.push(w);
      });
    },
    async hasta(tipos, ms = 4000, cumple = () => true) {
      const lista = [tipos].flat(), fin = Date.now() + ms;
      while (Date.now() < fin) {
        const m = await this.recibir(Math.max(1, fin - Date.now()));
        if (m && lista.includes(m.t) && cumple(m)) return m;
      }
      throw new Error(`${nombre}: no llegó "${lista.join('/')}" (llegó: ${vistos.join(', ')})`);
    },
  };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  c.enviar(cuenta ? { t: 'hola', v: PROTOCOLO, modo: 'pase', pase } : { t: 'hola', v: PROTOCOLO, nombre, personaje: 'chica' });
  let m = await c.hasta(['elige_region', 'bienvenida']);
  if (m.t === 'elige_region') { c.enviar({ t: 'region', region }); m = await c.hasta('bienvenida'); }
  c.yo = m;
  c.j = s.juego.jugadores.get(m.id);
  for (const k of ['mensajes', 'acciones', 'viajes', 'pasos', 'charla']) if (c.j[k]) c.j[k].tomar = () => true;
  return c;
}

// A la isla (como si hubiera llegado en el barco)
async function aLaIsla(c, x = 30, y = 29) {
  assert.equal(s.juego.teletransportar(c.j, MAPA_ISLA, x, y, 2), true);
  await c.hasta('viaje');
}

const accion = (pide) => (pide.tipo === 'cambio'
  ? { t: 'accion', a: { tipo: 'cambio', i: pide.equipo.findIndex((x) => x.ok) } }
  : { t: 'accion', a: { tipo: 'mov', i: pide.movs.findIndex((x) => x.ok) } });

// Juega lo que le toque (contesta cada pelea) hasta que llegue `hasta`; en la final espera a tener público.
// Devuelve todo lo que le llegó.
async function jugar(c, { hasta = 'coliseo_campeon', ms = 40000, alMensaje = () => {} } = {}) {
  const log = [];
  let pide = null, final = false, gradas = 0, desde = 0;
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    if (pide && (!final || gradas > 0 || Date.now() - desde > 3000)) { c.enviar(accion(pide)); pide = null; }
    const m = await c.recibir(pide ? 60 : Math.max(1, fin - Date.now()));
    if (!m) continue;
    log.push(m);
    alMensaje(m);
    if (m.t === 'combate' && m.rol === 'jugador') { pide = m.pide; final = m.torneo?.final === true; gradas = 0; desde = Date.now(); }
    if (m.t === 'combate_pide') pide = m.pide;
    if (m.t === 'combate_fin') pide = null;
    if (m.t === 'coliseo_gradas') gradas = m.total;
    if (m.t === hasta) return log;
  }
  throw new Error(`${c.nombre}: el torneo no terminó (llegó: ${c.vistos.join(', ')})`);
}

test('el barco a la isla solo lleva a los campeones de la liga; en la isla te quedas y el MARINERO te regresa', { skip: sin }, async () => {
  const c = await conectar('Capitana', { cuenta: true, region: 'hoenn' });
  const j = c.j;
  const mapaPuerto = s.juego.mapas.get(PUERTOS.hoenn);
  const i = s.juego.npcs.de(mapaPuerto).findIndex((o) => o?.n?.clave === 'coliseo-barco');
  assert.ok(i >= 0, 'el MARINERO está en Ciudad Portual');
  const o = s.juego.npcs.de(mapaPuerto)[i];
  assert.equal(o.n.soloCampeones, true);
  const [dx, dy] = DIRECCIONES[o.n.dir];
  const hablar = async () => {
    s.juego.teletransportar(j, PUERTOS.hoenn, o.x + dx, o.y + dy, OPUESTA[o.n.dir]);
    await c.hasta('viaje');
    c.enviar({ t: 'hablar', i });
    return c.hasta('dialogo');
  };
  const progreso = s.juego.entrenadores.progreso(j);
  progreso.medallas.clear();
  assert.match((await hablar()).textos.join(' '), /Tienes 0 de 8/);
  for (let k = 1; k <= 8; k++) progreso.medallas.add(`MEDALLA ${k}`);
  progreso.liga = false;
  const d = await hablar();
  assert.match(d.textos.join(' '), /CAMPEONES de la LIGA/);
  assert.match(d.textos.join(' '), /Te falta ganarle al CAMPEÓN/);
  assert.notEqual(d.seguir, true);
  progreso.liga = true;
  const si = await hablar();
  assert.equal(si.seguir, true);
  assert.match(si.textos[0], /ISLA COLISEO/);
  c.enviar({ t: 'historia_seguir' });
  const v = await c.hasta('viaje');
  assert.deepEqual([v.mapa, v.x, v.y], [MAPA_ISLA, 29, 50]);
  // la isla no es tu Centro (aunque ahí te curen) y si te vas, vuelves a ella
  c.ws.close();
  await c.cerrado;
  await esperar(60);
  const otra = await conectar('Capitana', { cuenta: true });
  assert.equal(otra.yo.mapa, MAPA_ISLA, 'apareces donde te quedaste: en la isla');
  // el MARINERO de la isla te regresa a tu muelle
  const isla = s.juego.mapas.get(MAPA_ISLA);
  const k = s.juego.npcs.de(isla).findIndex((x) => x?.n?.coliseo === 'barco');
  const b = s.juego.npcs.de(isla)[k];
  s.juego.teletransportar(otra.j, MAPA_ISLA, b.x, b.y - 1, 1);
  await otra.hasta('viaje');
  otra.enviar({ t: 'hablar', i: k });
  const dv = await otra.hasta('dialogo');
  assert.match(dv.textos[0], /Volvemos a HOENN/);
  otra.enviar({ t: 'historia_seguir' });
  const vuelta = await otra.hasta('viaje');
  assert.deepEqual([vuelta.mapa, vuelta.x, vuelta.y, vuelta.dir], [PUERTOS.hoenn, o.x + dx, o.y + dy, OPUESTA[o.n.dir]]);
  // y a otra región, como siempre, no
  assert.equal(s.juego.teletransportar(otra.j, indice.regiones.kanto.inicio, 5, 5, 1), false);
});

test('inscripción: solo en la isla, una vez, con tu equipo al nivel de la regla; quien organiza puede irse y lo hereda otro', { skip: sin }, async () => {
  const a = await conectar('Alba'), b = await conectar('Bruno', { region: 'kanto' }), f = await conectar('Fuera', { region: 'johto' });
  a.j.equipo = equipo(['Pikachu', 20], ['Bulbasaur', 70]);
  b.j.equipo = equipo(['Charmander', 33]);
  // fuera de la isla no se organiza
  a.enviar({ t: 'coliseo_crear', tam: 4, nivel: 50, limite: 3, elegidos: [0] });
  assert.match((await a.hasta('error', 4000, (m) => m.codigo === 'coliseo')).texto, /ISLA COLISEO/);
  await aLaIsla(a); await aLaIsla(b);
  a.enviar({ t: 'coliseo_crear', tam: 4, nivel: 100, limite: 3, elegidos: [0, 1] });
  const anuncio = await f.hasta('coliseo_anuncio');
  assert.match(anuncio.texto, /Alba abrió un TORNEO/, 'todo el servidor se entera (también en otra región)');
  const t = s.juego.coliseo.torneo;
  assert.equal(t.estado, 'inscripcion');
  assert.deepEqual(t.inscritos[0].equipo.map((x) => x.nivel), [100, 100]);
  assert.equal(a.j.equipo[0].nivel, 20, 'tu equipo de la historia no se toca');
  a.enviar({ t: 'coliseo_inscribir', elegidos: [0] });
  assert.match((await a.hasta('error', 4000, (m) => m.codigo === 'coliseo')).texto, /Ya estás inscrito/);
  b.enviar({ t: 'coliseo_crear', tam: 8, nivel: 50, limite: 3, elegidos: [0] });
  assert.match((await b.hasta('error', 4000, (m) => m.codigo === 'coliseo')).texto, /Ya hay un torneo/);
  b.enviar({ t: 'coliseo_inscribir', elegidos: [0, 1] });
  assert.match((await b.hasta('error', 4000, (m) => m.codigo === 'coliseo')).texto, /no están/);
  f.enviar({ t: 'coliseo_inscribir', elegidos: [0] });
  assert.match((await f.hasta('error', 4000, (m) => m.codigo === 'coliseo')).texto, /ISLA COLISEO/);
  b.enviar({ t: 'coliseo_inscribir', elegidos: [0] });
  const est = await b.hasta('coliseo', 4000, (m) => m.torneo?.inscritos.length === 2);
  assert.equal(est.yo.inscrito, 1);
  assert.equal(est.torneo.inscritos[1].nombre, 'Bruno');
  assert.equal(est.torneo.inscritos[1].region, 'kanto');
  assert.deepEqual(est.torneo.inscritos[1].equipo, [{ especie: especie('Charmander') }]);
  // solo quien organiza lo empieza
  b.enviar({ t: 'coliseo_empezar' });
  assert.match((await b.hasta('error', 4000, (m) => m.codigo === 'coliseo')).texto, /Solo quien organiza/);
  // quien organiza se sale: lo hereda Bruno
  a.enviar({ t: 'coliseo_salir' });
  const est2 = await b.hasta('coliseo', 4000, (m) => m.torneo?.inscritos.length === 1);
  assert.equal(est2.torneo.organiza, 'Bruno');
  assert.equal(est2.yo.organiza, true);
  // y si se van todos, se cancela
  b.ws.close();
  assert.match((await f.hasta('coliseo_anuncio', 4000, (m) => /cancel/.test(m.texto))).texto, /Se fueron todos/);
  assert.equal(s.juego.coliseo.torneo, null);
});

test('un torneo de 4 completo: rings, gradas, anuncios a todos, la entrada de los finalistas y el campeón', { skip: sin }, async () => {
  const nombres = ['Uno', 'Dos', 'Tres', 'Cuatro'];
  const especies = ['Pikachu', 'Bulbasaur', 'Charmander', 'Squirtle'];
  const cs = [];
  for (const [k, n] of nombres.entries()) {
    const c = await conectar(n, { region: REGIONES[k % 3] });
    c.j.equipo = equipo([especies[k], 30 + k]);
    await aLaIsla(c, 26 + k, 30);
    cs.push(c);
  }
  const mira = await conectar('Mirona');
  await aLaIsla(mira, 30, 31);
  const lejos = await conectar('Lejos', { region: 'kanto' }); // en su región: solo le llegan los anuncios
  cs[0].enviar({ t: 'coliseo_crear', tam: 4, nivel: 50, limite: 3, elegidos: [0] });
  await cs[0].hasta('coliseo', 4000, (m) => m.torneo?.inscritos.length === 1);
  for (const c of cs.slice(1)) c.enviar({ t: 'coliseo_inscribir', elegidos: [0] });
  // la que mira: en cuanto empieza la final, a las gradas
  let pidio = false;
  const vistoPorMirona = jugar(mira, {
    alMensaje: (m) => {
      if (!pidio && m.t === 'coliseo' && m.torneo?.rondas?.[1]?.[0]?.estado === 'peleando') { pidio = true; mira.enviar({ t: 'coliseo_mirar', ronda: 1, k: 0 }); }
    },
  });
  const logs = await Promise.all(cs.map((c) => jugar(c)));
  const deMirona = await vistoPorMirona;
  const t = s.juego.coliseo.torneo;
  assert.equal(t.estado, 'fin');
  assert.equal(t.rondas.length, 2);
  assert.ok(t.rondas.flat().every((p) => p.estado === 'hecho' && p.ganador !== null && !p.wo));
  const campeon = t.inscritos[t.campeon].nombre;
  const final = t.rondas[1][0];
  const logDe = new Map(cs.map((c, k) => [c.nombre, logs[k]])); // (se inscribieron a la vez: el orden lo puso el servidor)
  const nombreDe = (i) => t.inscritos[i].nombre;
  assert.ok([t.rondas[0][0].ganador, t.rondas[0][1].ganador].includes(t.campeon));
  // cada quien peleó en un ring: lo pusieron en su lugar, frente al otro
  for (const [k, log] of logs.entries()) {
    const peleas = log.filter((m) => m.t === 'combate' && m.rol === 'jugador');
    assert.ok(peleas.length >= 1, `${nombres[k]} peleó`);
    for (const p of peleas) {
      assert.equal(p.tipo, 'jugadores');
      assert.ok(p.torneo && Number.isInteger(p.torneo.ring), 'la pelea sabe que es del torneo');
      const ring = RINGS[p.torneo.ring];
      const viajes = log.slice(0, log.indexOf(p)).filter((m) => m.t === 'viaje');
      const v = viajes.at(-1);
      assert.ok(v && v.mapa === MAPA_ISLA && [ring.a, ring.b].some((l) => l.x === v.x && l.y === v.y && l.dir === v.dir), `${nombres[k]}: en su lugar del ${ring.nombre}`);
    }
    // la final, en el GRAN RING y con su entrada
    assert.ok(log.some((m) => m.t === 'coliseo_final'), `${nombres[k]} vio la entrada de los finalistas`);
    assert.equal(log.find((m) => m.t === 'coliseo_campeon').campeon.nombre, campeon);
  }
  const pf = logDe.get(nombreDe(final.a)).find((m) => m.t === 'combate' && m.torneo?.final);
  assert.equal(pf.torneo.ring, 0);
  assert.equal(pf.estilo, 'campeon');
  const entrada = logs[0].find((m) => m.t === 'coliseo_final');
  assert.deepEqual([entrada.a.nombre, entrada.b.nombre], [t.inscritos[final.a].nombre, t.inscritos[final.b].nombre]);
  assert.equal(entrada.a.equipo.length, 1);
  // las gradas: Mirona miró la final y los finalistas la vieron llegar
  const vio = deMirona.find((m) => m.t === 'combate' && m.rol === 'espectador');
  assert.ok(vio, 'Mirona entró a mirar');
  assert.equal(vio.torneo.final, true);
  assert.ok(deMirona.some((m) => m.t === 'combate_fin'));
  assert.ok(logDe.get(nombreDe(final.a)).some((m) => m.t === 'coliseo_gradas' && m.total >= 1 && m.publico.some((p) => p.nombre === 'Mirona')));
  assert.ok(deMirona.some(m => m.t === 'coliseo_inicio'), 'llega la apertura del torneo');
  assert.ok(deMirona.some((m) => m.t === 'coliseo_final'), 'los de la isla ven la entrada');
  assert.equal(deMirona.find((m) => m.t === 'coliseo_campeon').campeon.nombre, campeon);
  // los anuncios llegan a todo el servidor; las pantallas grandes, solo a la isla
  const anuncios = [];
  for (let m; (m = await lejos.recibir(50));) anuncios.push(m);
  const textos = anuncios.filter((m) => m.t === 'coliseo_anuncio').map((m) => m.texto).join('\n');
  for (const re of [/abrió un TORNEO/, /Empieza el TORNEO/, /SEMIFINALES/, /GRAN FINAL/, new RegExp(`${campeon} es CAMPEÓN`)]) assert.match(textos, re);
  assert.ok(!anuncios.some((m) => m.t === 'coliseo_final' || m.t === 'coliseo_campeon'));
  assert.ok(anuncios.some((m) => m.t === 'coliseo_anuncio' && Number.isInteger(m.mirar)), 'los anuncios de las peleas traen a quién mirar');
  // el salón
  assert.equal(s.juego.coliseo.salon[0].nombre, campeon);
  assert.equal(s.juego.coliseo.salon[0].jugadores, 4);
  assert.equal(JSON.parse(fs.readFileSync(archivoSalon, 'utf8')).salon[0].nombre, campeon);
  // y el siguiente que entra ya lo ve
  const nuevo = await conectar('Nueva');
  const est = await nuevo.hasta('coliseo');
  assert.equal(est.salon[0].nombre, campeon);
  assert.equal(est.torneo.estado, 'fin');
  // y el navegador entiende todo lo que mandó el servidor (publico/coliseo.js revisa cada mensaje)
  const vista = limpiarColiseo(est);
  assert.equal(vista.torneo.estado, 'fin');
  assert.equal(vista.torneo.inscritos[vista.torneo.campeon].nombre, campeon);
  assert.deepEqual(vista.torneo.rondas.map((r) => r.length), [2, 1]);
  assert.ok(vista.torneo.rondas.flat().every((p) => p.estado === 'hecho' && p.ganador !== null && p.ring !== null));
  assert.deepEqual(vista.torneo.nombresRondas, ['SEMIFINAL', 'FINAL']);
  assert.equal(vista.salon[0].nombre, campeon);
  assert.equal(vista.salon[0].equipo.length, 1);
  for (const lado of [entrada.a, entrada.b]) assert.equal(limpiarFicha(lado).nombre, lado.nombre);
  const gradas = logDe.get(nombreDe(final.a)).find((m) => m.t === 'coliseo_gradas' && m.total >= 1);
  assert.ok(gradas.publico.map(limpiarFicha).every(Boolean), 'las gradas se pueden dibujar');
});

test('quien no se presenta pierde (W.O.); con 2 jugadores es directo la final', { skip: sin }, async () => {
  const a = await conectar('Ada'), b = await conectar('Beto');
  a.j.equipo = equipo(['Pikachu', 40]);
  b.j.equipo = equipo(['Squirtle', 40]);
  await aLaIsla(a); await aLaIsla(b);
  a.enviar({ t: 'coliseo_crear', tam: 8, nivel: 50, limite: 4, elegidos: [0] });
  await a.hasta('coliseo', 4000, (m) => m.torneo?.inscritos.length === 1);
  b.enviar({ t: 'coliseo_inscribir', elegidos: [0] });
  await b.hasta('coliseo', 4000, (m) => m.torneo?.inscritos.length === 2);
  a.enviar({ t: 'coliseo_empezar' });
  await a.hasta('coliseo_anuncio', 4000, (m) => /GRAN FINAL/.test(m.texto));
  b.ws.close(); // se va antes de pelear
  const fin = await a.hasta('coliseo_campeon', 6000);
  assert.equal(fin.campeon.nombre, 'Ada');
  const t = s.juego.coliseo.torneo;
  assert.equal(t.rondas.length, 1);
  assert.equal(t.rondas[0][0].wo, 'ausente');
});
