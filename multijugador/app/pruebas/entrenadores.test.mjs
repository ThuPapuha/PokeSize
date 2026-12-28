// Pruebas de los entrenadores que te ven y te retan (los de los sacbés, los gimnasios y las cuevas):
// el armador que los prepara al generar Mayab (herramientas/entrenadores.mjs con historia/entrenadores.json),
// su equipo, el revisor y, jugando por WebSocket como el navegador, que uno de un gimnasio de la ROM te vea desde
// lejos y pelee, y que uno que gira te vea cuando se voltea. Las primeras no necesitan nada; las demás usan los
// datos sacados de tu ROM (datos/) y, si no están, se saltan. La guía está en ENTRENADORES.md.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { validarEquipo, curvaDe } from '../servidor/combate/pokemon.mjs';
import { Cuentas } from '../servidor/cuentas.mjs';
import { crearServidor, PROTOCOLO } from '../servidor/servidor.mjs';
import { cargarHistoria } from '../servidor/historia.mjs';
import { Entrenadores, equipoDe, evolucionar, casillasQueVe, CLAVE_ENTRENADOR, VISTA_MAX } from '../servidor/entrenadores.mjs';
import { claveDe, crearArmador, leerReglas, revisarEntrenadores, dibujarEnTexto } from '../herramientas/entrenadores.mjs';
import { DIRECCIONES, OPUESTA, celda, puedePisar } from '../publico/reglas.js';
import { expParaNivel } from '../publico/crecimiento.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DATOS = path.join(AQUI, '..', 'datos');
const HISTORIA = path.join(AQUI, '..', 'historia');
const datos = cargarDatos(path.join(DATOS, 'combate'));
let indice = null;
try { indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')); } catch { /* sin datos */ }
const sin = datos && indice?.mayab ? false : 'faltan datos/ con la región de Mayab (corre el extractor con tu ROM)';
const leerMapa = (id) => JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8'));
const mapasDeMayab = () => Object.keys(indice.mapas).filter((id) => id.startsWith(`${indice.mayab.grupo}.`)).map(leerMapa);

// ------------------------------------------------------------ el armador (con una región inventada)

const ESPECIES = [null,
  { sel: true, n: 'Uno', t: [0] }, // Normal
  { sel: true, n: 'Dos', t: [11] }, // Agua
  { sel: true, n: 'Tres', t: [6, 2] }, // Bicho y Volador
  { sel: true, n: 'Cuatro', t: [11, 16] }, // Agua y Dragón
];
const MUNDO = { niveles: { campo: [10, 12], playa: [30, 33] } };
const MAYAB = {
  zonasSalvajes: { campo: ['Uno', 'Tres'], playa: ['Dos', 'Cuatro'] },
  gimnasios: [{ n: 1, tipo: 'Agua', equipo: [{ especie: 'Cuatro', nivel: 20 }, { especie: 'Dos', nivel: 18 }] }],
};
const SPRITES = [{ g: 35 }, { g: 45 }];
const CONF = {
  porDefecto: { vista: 3, vistaMinima: 4, cuantos: 2 },
  clases: { 35: 'JOVEN', 45: 'BELLEZA' }, ellas: [45], nombres: { el: ['Pacal', 'Kabil'], ella: ['Sasil'] },
};
const npc = (i, mas = {}) => ({ i, x: i, y: 1, e: 3, s: 0, mov: 'quieto', dir: 1, textos: ['¡A pelear!'], entrenador: true, ...mas });
const armador = (conf = CONF) => crearArmador({ conf, mundo: MUNDO, mayab: MAYAB, especies: ESPECIES, sprites: SPRITES });

test('Algaria conserva la vista y dirección propias de cada entrenador desplazado', () => {
  const entrenadores = new Entrenadores({}, null);
  const mapa = { ancho: 5, alto: 5, celdas: Array(25).fill(3), puertasSet: new Set() };
  const base = { n: { vista: 2, e: 3, alerta: true }, x: 0, y: 0, dir: 1 };
  const movido = Object.assign(Object.create(base), { x: 2, y: 2, dir: 4 });
  const ver = (x, y) => entrenadores.teVe(mapa, [movido], movido, { x, y });
  assert.deepEqual(ver(4, 2), [1, 4]);
  assert.deepEqual(ver(2, 1), [0, 2]);
  assert.deepEqual([movido.dir, base.dir], [4, 1]);
  base.n.alerta = false;
  assert.deepEqual(ver(2, 1), [-1]);
  assert.deepEqual(entrenadores.teVe(mapa, [base], base, { x: 0, y: 1 }), [0, 1]);
});

test('la clave de un entrenador de la ROM sale de su instancia y su número', () => {
  assert.equal(claveDe('15.1@gym-progreso', 2), '15-1-gym-progreso-2');
  assert.equal(claveDe('24.11', 10), '24-11-10');
  const larga = claveDe('15.1@un-nombre-de-instancia-larguisimo-que-no-cabe-en-la-clave', 12);
  assert.ok(larga.length <= 40 && larga.endsWith('-12') && CLAVE_ENTRENADOR.test(larga));
});

test('el armador deja a cada NPC marcado como entrenador con clave, nombre, vista y de dónde sacar su equipo', () => {
  const a = armador();
  const vecino = { i: 3, x: 3, y: 1, s: 0, mov: 'quieto', dir: 1, textos: ['Hola.'] };
  const d = { nombre: 'Campo', npcs: [
    npc(1), npc(2, { s: 1, vista: 6 }), vecino, npc(4, { textos: ['DULCE: ¡Hola!', 'Otra cosa.'] }),
    npc(5), npc(6, { ruta: 'sacbe-1-2', nombre: 'JOVEN Beto', vista: 2, cuantos: 3 }),
  ] };
  a.aplicar({ clave: '15.1@campo', lugar: 'campo' }, d);
  const [uno, dos, tres, cuatro, cinco, seis] = d.npcs;
  // de la ROM: clave de su instancia, "CLASE Nombre" según su sprite, y pelea con los salvajes de su lugar
  assert.equal(uno.ruta, '15-1-campo-1');
  assert.match(uno.nombre, /^JOVEN (Pacal|Kabil)$/);
  assert.equal(uno.vista, 4, 'el mínimo para todos');
  assert.equal(uno.cuantos, 2);
  assert.deepEqual(uno.equipo, { especies: [1, 3], niveles: [11, 13] });
  // a las de sprite de mujer les tocan los nombres de "ella"; la vista de la ROM se respeta si es mayor
  assert.equal(dos.nombre, 'BELLEZA Sasil');
  assert.equal(dos.vista, 6);
  // quien no está marcado no se toca
  assert.equal(tres, vecino);
  // "NOMBRE: " al principio de lo que dice es su nombre (y se le quita, el servidor lo vuelve a poner)
  assert.equal(cuatro.nombre, 'DULCE');
  assert.deepEqual(cuatro.textos, ['¡Hola!', 'Otra cosa.']);
  // no hay dos con el mismo nombre mientras alcancen
  assert.match(cinco.nombre, /^JOVEN (Pacal|Kabil)$/);
  assert.notEqual(cinco.nombre, uno.nombre);
  // los de los diseños conservan su clave, su nombre y cuántos llevan
  assert.deepEqual([seis.ruta, seis.nombre, seis.cuantos, seis.vista], ['sacbe-1-2', 'JOVEN Beto', 3, 4]);
  assert.equal(a.total, 5);
  assert.deepEqual(a.avisos, []);
  // el mismo mapa da siempre lo mismo (los nombres salen de la clave)
  const otra = armador();
  const d2 = { nombre: 'Campo', npcs: [npc(1), npc(5)] };
  otra.aplicar({ clave: '15.1@campo', lugar: 'campo' }, d2);
  assert.equal(d2.npcs[0].nombre, uno.nombre);
});

test('las reglas se aplican en orden: gana la de más abajo, y lo propio de cada entrenador gana a todas', () => {
  const a = armador({ ...CONF,
    reglas: [
      { tipo: 'Agua' },
      { lugar: 'campo', cuantos: 3, estilo: 'malo', vencido: 'Bah.' },
      { en: '15.1@campo', gimnasio: 1, vista: 2 },
    ],
    entrenadores: {
      '15-1-campo-2': { equipo: [{ especie: 'Tres', nivel: 40, movs: ['Tackle'] }], nombre: 'JEFA Ix', dir: 3, mov: 'mirar', reto: ['¡Alto ahí!'] },
      '15-1-campo-3': { quitar: true },
      '15-1-campo-4': { especies: ['Uno'], niveles: [50, 52], cuantos: 1 },
    } });
  const campo = { nombre: 'Campo', npcs: [npc(1), npc(2), npc(3), npc(4)] };
  a.aplicar({ clave: '15.1@campo', lugar: 'campo' }, campo);
  const [uno, dos, tres, cuatro] = campo.npcs;
  // del gimnasio 1: su tipo, un poco abajo del líder; lo demás, de las otras reglas
  assert.deepEqual(uno.equipo, { especies: [2, 4], niveles: [14, 16] });
  assert.deepEqual([uno.vista, uno.cuantos, uno.estilo], [2, 3, 'malo']);
  assert.deepEqual(uno.vencido, ['Bah.']);
  // escrito a mano
  assert.deepEqual(dos.equipo, { sets: [{ especie: 3, nivel: 40, movs: ['Tackle'] }] });
  assert.deepEqual([dos.nombre, dos.dir, dos.mov, dos.dirs], ['JEFA Ix', 3, 'mirar', [1, 2, 3, 4]]);
  assert.deepEqual(dos.textos, ['¡Alto ahí!']);
  // quitado: vuelve a ser alguien que solo habla
  assert.ok(!tres.ruta && !tres.entrenador && !tres.equipo);
  // sus especies y niveles, no los del gimnasio
  assert.deepEqual(cuatro.equipo, { especies: [1], niveles: [50, 52] });
  assert.equal(cuatro.cuantos, 1);
  // en otro lugar solo le toca la regla general: los de tipo Agua de las zonas de su altura
  const playa = { nombre: 'Playa', npcs: [npc(1)] };
  a.aplicar({ clave: '15.1@playa', lugar: 'playa' }, playa);
  assert.equal(playa.npcs[0].ruta, '15-1-playa-1');
  assert.deepEqual(playa.npcs[0].equipo, { especies: [2, 4], niveles: [32, 34] });
  assert.equal(playa.npcs[0].estilo, undefined);
  assert.equal(a.total, 4);
  assert.deepEqual(a.avisos, []);
});

test('lo que no cuadra en las reglas se avisa, y quien no tiene con qué pelear se queda como NPC', () => {
  const a = armador({ ...CONF,
    reglas: [{ lugar: 'campo', gimnasio: 9, estilo: 'raro' }, { lugar: 'nada', especies: ['Uno', 'Nadie'] }],
  });
  // un gimnasio que no existe: avisa y pelea con los salvajes de su lugar
  const campo = { nombre: 'Campo', npcs: [npc(1)] };
  a.aplicar({ clave: 'campo', lugar: 'campo' }, campo);
  assert.deepEqual(campo.npcs[0].equipo, { especies: [1, 3], niveles: [11, 13] });
  assert.equal(campo.npcs[0].estilo, undefined);
  // una especie que no existe: avisa y usa las que sí
  const nada = { nombre: 'Nada', npcs: [npc(1)] };
  a.aplicar({ clave: 'nada', lugar: 'nada' }, nada);
  assert.deepEqual(nada.npcs[0].equipo.especies, [1]);
  // sin regla ni zona: solo habla... a menos que su mapa tenga Pokémon salvajes (los usa el servidor)
  const vacio = { nombre: 'Vacío', npcs: [npc(1)] };
  a.aplicar({ clave: 'vacio', lugar: 'otro' }, vacio);
  assert.ok(!vacio.npcs[0].ruta && vacio.npcs[0].entrenador);
  const monte = { nombre: 'Monte', npcs: [npc(1)], encuentros: { ranuras: [[10, 12, 1]] } };
  a.aplicar({ clave: 'monte', lugar: 'otro' }, monte);
  assert.equal(monte.npcs[0].ruta, 'monte-1');
  assert.equal(monte.npcs[0].equipo, undefined);
  // dos con la misma clave: el segundo se queda sin reto
  const repetido = { nombre: 'Repetido', npcs: [npc(7, { ruta: 'monte-1' })], encuentros: { ranuras: [[10, 12, 1]] } };
  a.aplicar({ clave: 'repetido', lugar: 'campo' }, repetido);
  assert.ok(!repetido.npcs[0].ruta);
  const avisos = a.avisos.join('\n');
  for (const esperado of ['no existe el gimnasio 9', 'no existe el estilo raro', 'no conozco a Nadie', 'no tiene con qué pelear', 'clave repetida']) {
    assert.ok(avisos.includes(esperado), `falta el aviso "${esperado}" en:\n${avisos}`);
  }
  assert.equal(a.total, 3);
});

// ------------------------------------------------------------ el equipo (con los datos de tu ROM)

test('el equipo de un entrenador: escrito a mano, de su reserva (evoluciona con el nivel) o de los salvajes; siempre el mismo', { skip: sin }, () => {
  const valido = (r) => assert.equal(validarEquipo(datos, r.sets).error, undefined);
  // una especie que evoluciona por nivel
  let base = -1, nivelEvo = 0;
  for (const [sp, e] of datos.especies.entries()) {
    const evo = e?.sel ? (e.ev || []).find(([m, nv, destino]) => m === 4 && nv >= 5 && nv <= 60 && datos.especie(destino)?.sel) : null;
    if (evo) { base = sp; nivelEvo = evo[1]; break; }
  }
  assert.ok(base > 0, 'hay una especie que evoluciona por nivel');
  // escrito a mano
  const fijo = equipoDe(datos, { ruta: 'prueba-1', nombre: 'JOVEN Pacal', estilo: 'malo', equipo: { sets: [{ especie: base, nivel: 30 }, { especie: base, nivel: 31, movs: ['Nada Que Exista'] }] } }, null);
  assert.deepEqual(fijo.sets.map((s) => [s.especie, s.nivel]), [[base, 30], [base, 31]], 'tal cual, sin evolucionar');
  assert.deepEqual([fijo.nombre, fijo.estilo], ['JOVEN Pacal', 'malo']);
  valido(fijo);
  // de una reserva: ya evolucionado si le toca, y todavía no un nivel antes
  const reserva = (nivel) => equipoDe(datos, { ruta: 'prueba-2', cuantos: 3, equipo: { especies: [base], niveles: [nivel, nivel] } }, null);
  const grande = reserva(nivelEvo + 5), chico = reserva(nivelEvo - 1);
  assert.equal(grande.sets.length, 3);
  for (const s of grande.sets) assert.deepEqual([s.especie, s.nivel], [evolucionar(datos, base, nivelEvo + 5), nivelEvo + 5]);
  assert.notEqual(grande.sets[0].especie, base);
  for (const s of chico.sets) assert.equal(s.especie, base);
  valido(grande); valido(chico);
  assert.equal(grande.estilo, 'entrenador');
  // de los salvajes de su mapa, alrededor del nivel más alto
  const salvajes = equipoDe(datos, { ruta: 'prueba-3' }, { encuentros: { ranuras: [[10, 12, base], [8, 9, base]] } });
  assert.equal(salvajes.sets.length, 2);
  for (const s of salvajes.sets) assert.ok(s.nivel >= 11 && s.nivel <= 13);
  valido(salvajes);
  // siempre el mismo, y distinto de una clave a otra solo por el azar de su semilla
  assert.deepEqual(reserva(nivelEvo + 5), grande);
  // sin de dónde sacarlo (o sin clave) no hay equipo
  assert.equal(equipoDe(datos, { ruta: 'prueba-4' }, { encuentros: null }), null);
  assert.equal(equipoDe(datos, { equipo: { especies: [base], niveles: [5, 5] } }, null), null);
});

test('los entrenadores de Mayab ya generados: todos con clave única, equipo válido y a la vista de alguien', { skip: sin }, () => {
  const mapas = mapasDeMayab();
  const r = revisarEntrenadores({ mapas, datos });
  assert.deepEqual(r.problemas, [], 'corre: node herramientas/entrenadores.mjs --problemas');
  assert.deepEqual(r.mudos, [], 'hay NPCs marcados como entrenador que solo hablan');
  assert.ok(r.entrenadores.length >= 70, `solo hay ${r.entrenadores.length}`);
  assert.equal(new Set(r.entrenadores.map((e) => e.clave)).size, r.entrenadores.length);
  const minimo = leerReglas(HISTORIA).porDefecto?.vistaMinima ?? 1;
  let deDisenos = 0, deLaRom = 0;
  for (const m of mapas) {
    for (const n of m.npcs || []) {
      if (!n?.ruta) continue;
      if (m.diseno) deDisenos++; else deLaRom++;
      assert.ok(n.entrenador && typeof n.nombre === 'string' && n.nombre, `${n.ruta} tiene nombre`);
      assert.ok(n.vista >= 1 && n.vista <= VISTA_MAX, `${n.ruta}: vista ${n.vista}`);
      const equipo = equipoDe(datos, n, m);
      assert.ok(equipo?.sets.length >= 1 && equipo.sets.length <= 6, `${n.ruta} tiene equipo`);
      assert.equal(validarEquipo(datos, equipo.sets).error, undefined, n.ruta);
    }
  }
  assert.ok(deDisenos >= 20, `en los sacbés hay ${deDisenos}`);
  assert.ok(deLaRom >= 30, `en gimnasios y cuevas hay ${deLaRom}`);
  assert.ok(r.entrenadores.filter((e) => e.vista >= minimo).length >= r.entrenadores.length * 0.9, 'casi todos ven al menos el mínimo');
  // el dibujo en texto de un mapa con entrenadores: ellos (T) y lo que ven (!)
  const conEntrenador = mapas.find((m) => m.npcs?.some((n) => n?.ruta));
  const dibujo = dibujarEnTexto(conEntrenador).split('\n');
  assert.equal(dibujo.length, conEntrenador.alto + 3);
  assert.ok(dibujo.slice(3).some((f) => f.includes('T')) && dibujo.slice(3).some((f) => f.includes('!')));
});

test('desde el capítulo 0 hay entrenadores en las rutas del inicio, con el nivel de su ruta', { skip: sin }, () => {
  const mundo = JSON.parse(fs.readFileSync(path.join(HISTORIA, 'mundo.json'), 'utf8'));
  const mapas = mapasDeMayab();
  const niveles = (n, m) => equipoDe(datos, n, m).sets.map((x) => x.nivel);
  const delInicio = [], despues = [];
  for (const m of mapas) {
    for (const n of m.npcs || []) {
      if (!n?.ruta || !m.diseno) continue;
      ((mundo.capitulos[m.lugar] ?? 0) === 0 ? delInicio : despues).push(...niveles(n, m).map((nv) => [m.lugar, nv]));
    }
  }
  const lugares = new Set(delInicio.map(([l]) => l));
  for (const l of ['circuito-colonias', 'periferico', 'chenku']) assert.ok(lugares.has(l), `hay entrenadores en ${l}`);
  for (const [l, nv] of delInicio) assert.ok(nv >= 3 && nv <= 7, `${l}: nivel ${nv}, para empezar con el inicial`);
  // escalan por ruta: los del inicio son más débiles que los de cualquier sacbé
  assert.ok(Math.max(...delInicio.map(([, nv]) => nv)) < Math.min(...despues.map(([, nv]) => nv)));
});

// ------------------------------------------------------------ jugando (un servidor de prueba)

let s, puerto, cuentas;
const pases = {};
before(async () => {
  if (sin) return;
  cuentas = new Cuentas({ scryptOpciones: { N: 1024, r: 8, p: 1 } });
  const limites = cuentas.limites.bind(cuentas);
  cuentas.limites = (ip) => { const l = limites(ip); l.intentos.tomar = () => true; return l; };
  for (const [k, n] of ['Gina', 'Hugo'].entries()) {
    const r = await cuentas.crear(n, 'secreto1', { base: 'chica', colores: {} }, `10.0.2.${k + 1}`);
    pases[n] = r.token;
  }
  const mapas = mapasDeMayab();
  s = crearServidor({
    puerto: 0, host: '127.0.0.1', mapa: mapas.find((m) => m.id === indice.mayab.inicio), mapas, max: 8, personajes: ['chica'],
    cuentas, combate: datos, historia: cargarHistoria(HISTORIA, indice, DATOS), log: () => {}, opcionesPelea: { encuentro: 0 },
  });
  puerto = await s.escuchar();
});
after(() => s?.cerrar());
const abiertos = new Set();
afterEach(async () => {
  for (const c of [...abiertos]) { c.ws.close(); await c.cerrado; }
  await new Promise((ok) => setTimeout(ok, 30));
});
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function entrar(nombre, { invitado = false } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${puerto}/ws`);
  const cola = [], esperas = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const w = esperas.shift(); if (w) w(m); else cola.push(m); };
  const cerrado = new Promise((ok) => ws.addEventListener('close', ok));
  await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
  const c = {
    ws, cerrado, cola,
    enviar: (m) => ws.send(JSON.stringify(m)),
    recibir: (ms = 4000) => (cola.length ? Promise.resolve(cola.shift()) : new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error('no llegó ningún mensaje')), ms);
      esperas.push((m) => { clearTimeout(t); ok(m); });
    })),
    // el siguiente mensaje de ese tipo; lo que llegue antes se descarta. Si en `ms` no llega, falla (aunque sigan
    // llegando otros, como los pasos de los NPCs de los mapas de al lado)
    async hasta(tipo, ms = 4000, cumple = () => true) {
      const fin = Date.now() + ms;
      for (;;) {
        if (Date.now() > fin) throw new Error(`no llegó ningún "${tipo}"`);
        const m = await this.recibir(Math.max(1, fin - Date.now()));
        if (m.t === tipo && cumple(m)) return m;
      }
    },
  };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  c.enviar(invitado ? { t: 'hola', v: PROTOCOLO, nombre, personaje: 'chica' } : { t: 'hola', v: PROTOCOLO, modo: 'pase', pase: pases[nombre] });
  c.yo = await c.hasta('bienvenida');
  const j = s.juego.jugadores.get(c.yo.id);
  for (const k of ['acciones', 'viajes', 'pasos']) j[k].tomar = () => true;
  return c;
}
const jugador = (c) => s.juego.jugadores.get(c.yo.id);

// Deja la cuenta ya con la historia empezada y un equipo que gana sin dudas
async function conAventura(c) {
  const h = s.juego.historia, j = jugador(c);
  const paso = h.pasos.get('c2-mecenas');
  j.historia.cap = paso.cap;
  for (const cap of h.capitulos) for (const p of cap.pasos) {
    if (cap.n < paso.cap || (cap.n === paso.cap && cap.pasos.indexOf(p) < cap.pasos.findIndex((q) => q.id === paso.id))) j.historia.hechos.add(p.id);
  }
  j.historia.inicial ??= 'Treecko';
  h.darPokemon(j, 'Treecko', 10);
  await c.hasta('equipo_ok');
  j.equipo = j.equipo.map((p) => {
    const sp = p.especie, e = datos.especie(sp);
    return validarEquipo(datos, [{ ...p, nivel: 100, exp: expParaNivel(curvaDe(e), 100), movimientos: h.movsPorNivel(sp, 100) }]).equipo[0];
  });
  return j;
}

// Juega un combate eligiendo siempre el primer movimiento que se pueda; devuelve el combate_fin
async function pelear(c) {
  const ini = await c.hasta('combate', 6000);
  let pide = ini.pide;
  for (let k = 0; k < 400; k++) {
    if (pide) {
      if (pide.tipo === 'cambio') c.enviar({ t: 'accion', a: { tipo: 'cambio', i: pide.equipo.findIndex((x) => x.ok) } });
      else c.enviar({ t: 'accion', a: { tipo: 'mov', i: pide.movs.findIndex((x) => x.ok) } });
      pide = null;
    }
    const m = await c.recibir(6000);
    if (m.t === 'combate_pide') pide = m.pide;
    if (m.t === 'combate_fin') return { ini, fin: m };
  }
  throw new Error('el combate no terminó');
}

// Que nadie del mapa se mueva ni gire por su cuenta mientras dura la prueba, y todos mirando como al empezar
function congelar(m) {
  for (const o of s.juego.npcs.de(m)) if (o) { o.pausa = performance.now() + 600000; o.dir = o.n.dir; o.x = o.x0; o.y = o.y0; }
}

// Un entrenador (que cumpla) y una casilla (tx, ty) que ve hacia `dir` lo más lejos que alcanza, a la que no ve
// ningún otro. Con `deLado`, además la casilla de al lado (px, py) desde donde se entra a su vista de un paso.
// Con `atras`, la casilla está a su espalda (hacia donde no mira).
function buscarCaso(cumple, { deLado = false, atras = false } = {}) {
  const e = s.juego.entrenadores;
  for (const m of s.juego.mapas.values()) {
    const lista = s.juego.npcs.de(m);
    const ocupada = (x, y) => lista.some((o) => o && o.x === x && o.y === y);
    for (const [i, st] of lista.entries()) {
      const n = st?.n;
      if (!n?.ruta || !cumple(m, n)) continue;
      const dirs = atras ? [OPUESTA[n.dir]] : n.mov === 'mirar' ? (n.dirs || [1, 2, 3, 4]).filter((d) => d !== n.dir) : [n.dir];
      for (const dir of dirs) {
        const ve = casillasQueVe(m, n, st.x, st.y, dir, ocupada);
        for (let k = ve.length - 1; k >= 0; k--) {
          const [tx, ty] = ve[k];
          if (lista.some((o) => o && o !== st && o.n.ruta && [1, 2, 3, 4].some((d) => e.pasosHasta(m, lista, o, { x: tx, y: ty }, d) >= 0))) continue;
          if (!deLado) return { m, i, n, st, dir, tx, ty, pasos: k };
          const [dx, dy] = DIRECCIONES[dir];
          for (const [px, py] of [[tx + dy, ty + dx], [tx - dy, ty - dx]]) {
            if (celda(m, px, py) === null) continue;
            const elev = celda(m, px, py) & 15;
            if (!puedePisar(m, px, py, elev) || !puedePisar(m, tx, ty, elev) || ocupada(px, py)) continue;
            return { m, i, n, st, dir, tx, ty, px, py, pasos: k, paso: tx > px ? 4 : tx < px ? 3 : ty > py ? 1 : 2 };
          }
        }
      }
    }
  }
  return null;
}

test('un entrenador de un gimnasio o una cueva de la ROM te ve desde lejos, te reta y pelea con su equipo', { skip: sin }, async () => {
  const caso = buscarCaso((m, n) => !m.diseno && n.mov === 'quieto', { deLado: true });
  assert.ok(caso, 'hay un entrenador de la ROM al que se le puede entrar a la vista');
  const { m, i, n } = caso;
  assert.ok(caso.pasos >= 2, `ve lejos (a ${caso.pasos + 1} casillas)`);
  const a = await entrar('Gina');
  const j = await conAventura(a);
  congelar(m);
  s.juego.teletransportar(j, m.id, caso.px, caso.py, caso.paso);
  await a.hasta('viaje');
  j.historiaEspera = null;
  a.enviar({ t: 'paso', x: caso.tx, y: caso.ty, dir: caso.paso });
  const v = await a.hasta('te_vio');
  assert.deepEqual([v.i, v.pasos, v.dir], [i, caso.pasos, n.dir], 'quién, cuántos pasos da y hacia dónde mira');
  const d = await a.hasta('dialogo');
  assert.ok(d.seguir && d.textos[0].startsWith(`${n.nombre}: `), d.textos[0]);
  assert.ok(!d.textos[0].startsWith(`${n.nombre}: ${n.nombre}:`), 'su nombre no sale dos veces');
  a.enviar({ t: 'historia_seguir' });
  const { ini, fin } = await pelear(a);
  assert.equal(ini.lados?.[1]?.nombre ?? n.nombre, n.nombre);
  assert.deepEqual(ini.npc, { s: n.s }, 'el navegador sabe su sprite (para su dibujo de frente en la pelea)');
  assert.equal(fin.ganador, 0);
  await esperar(100);
  assert.ok(j.historia.entrenadores.has(n.ruta));
  assert.ok(cuentas.cuenta('Gina').historia.entrenadores.includes(n.ruta), 'queda en tu cuenta');
  // ya vencido no te vuelve a ver, y si le hablas ya no te reta
  s.juego.teletransportar(j, m.id, caso.px, caso.py, caso.paso);
  await a.hasta('viaje');
  j.historiaEspera = null;
  a.cola.length = 0;
  a.enviar({ t: 'paso', x: caso.tx, y: caso.ty, dir: caso.paso });
  await esperar(150);
  assert.deepEqual([j.x, j.y], [caso.tx, caso.ty]);
  assert.ok(!a.cola.some((x) => x.t === 'te_vio'));
});

test('un entrenador que mira a los lados gira en el servidor y te ve aunque estés parado', { skip: sin }, async () => {
  const caso = buscarCaso((m, n) => n.mov === 'mirar');
  assert.ok(caso, 'hay un entrenador que gira');
  const { m, i, n, st } = caso;
  const a = await entrar('Hugo');
  const j = await conAventura(a);
  congelar(m);
  // te paras donde vería si se volteara: mientras mira hacia otro lado no pasa nada
  s.juego.teletransportar(j, m.id, caso.tx, caso.ty, 1);
  await a.hasta('viaje');
  j.historiaEspera = null;
  await esperar(250);
  assert.ok(!a.cola.some((x) => x.t === 'te_vio' || x.t === 'npc'), 'quieto y sin verte');
  assert.equal(st.dir, n.dir);
  const npcs = s.juego.npcs, azar = npcs.azar;
  const otras = n.dirs.filter((d) => d !== n.dir);
  npcs.azar = () => (otras.indexOf(caso.dir) + 0.5) / otras.length; // que al girar escoja justo hacia ti
  try {
    st.pausa = 0; st.proximo = 0;
    npcs.tick();
    const giro = await a.hasta('npc', 4000, (x) => x.i === i && x.mapa === m.id);
    assert.equal(giro.dir, caso.dir, 'todos lo ven girar hacia el mismo lado');
    const v = await a.hasta('te_vio');
    assert.deepEqual([v.i, v.pasos, v.dir], [i, caso.pasos, caso.dir]);
    assert.ok((await a.hasta('dialogo')).seguir);
    assert.ok(st.pausa > performance.now(), 'mientras te reta ya no gira');
    // viene caminando: no te puedes ir
    const [dx, dy] = DIRECCIONES[caso.dir];
    a.enviar({ t: 'paso', x: j.x + dx, y: j.y + dy, dir: caso.dir });
    await a.hasta('corrige');
    assert.deepEqual([j.x, j.y], [caso.tx, caso.ty]);
    a.enviar({ t: 'historia_seguir' });
    assert.equal((await pelear(a)).fin.ganador, 0);
    await esperar(100);
    assert.ok(j.historia.entrenadores.has(n.ruta));
    // vencido: aunque vuelva a girar hacia ti ya no te reta
    assert.ok(s.juego.entrenadores.libre(j) && !s.juego.entrenadores.pendiente(j, n));
    j.historiaEspera = null; j.visto = null;
    a.cola.length = 0;
    st.dir = n.dir; st.pausa = 0; st.proximo = 0;
    npcs.tick();
    assert.equal((await a.hasta('npc', 4000, (x) => x.i === i && x.mapa === m.id)).dir, caso.dir);
    await esperar(150);
    assert.ok(!a.cola.some((x) => x.t === 'te_vio'));
  } finally {
    npcs.azar = azar;
  }
});

test('uno atento te ve aunque le pases por la espalda: se voltea hacia ti y te reta (uno normal no)', { skip: sin }, async () => {
  const caso = buscarCaso((m, n) => n.mov === 'quieto' && !n.alerta, { deLado: true, atras: true });
  assert.ok(caso, 'hay un entrenador con espacio a su espalda');
  const { m, i, n, st } = caso;
  const a = await entrar('Gina');
  const j = await conAventura(a);
  congelar(m);
  const entrar1 = async () => {
    s.juego.teletransportar(j, m.id, caso.px, caso.py, caso.paso);
    await a.hasta('viaje');
    j.historiaEspera = null; j.visto = null;
    a.cola.length = 0;
    a.enviar({ t: 'paso', x: caso.tx, y: caso.ty, dir: caso.paso });
  };
  try {
    // uno normal no ve a su espalda
    await entrar1();
    await esperar(200);
    assert.deepEqual([j.x, j.y], [caso.tx, caso.ty]);
    assert.ok(!a.cola.some((x) => x.t === 'te_vio'), 'de espaldas no te ve');
    // atento: se voltea (todos lo ven voltearse) y te reta
    n.alerta = true;
    await entrar1();
    const giro = await a.hasta('npc', 4000, (x) => x.i === i && x.mapa === m.id);
    assert.equal(giro.dir, OPUESTA[n.dir], 'todos lo ven voltearse hacia ti');
    const v = await a.hasta('te_vio');
    assert.deepEqual([v.i, v.pasos, v.dir], [i, caso.pasos, OPUESTA[n.dir]], 'se voltea hacia ti y camina');
    assert.equal(st.dir, OPUESTA[n.dir]);
    assert.ok((await a.hasta('dialogo')).seguir);
  } finally {
    delete n.alerta;
    j.historiaEspera = null; j.visto = null;
    congelar(m);
  }
});

test('sin cuenta (de invitado) los entrenadores no te retan: solo te dicen que vuelvas con tu aventura', { skip: sin }, async () => {
  const caso = buscarCaso((m, n) => n.mov === 'quieto');
  const { m, i, n } = caso;
  const a = await entrar('Visita', { invitado: true });
  const j = jugador(a);
  congelar(m);
  assert.equal(s.juego.entrenadores.activa(j), false);
  // parado justo enfrente y mirándolo
  const [dx, dy] = DIRECCIONES[n.dir];
  const enfrente = [n.x + dx, n.y + dy];
  assert.ok(puedePisar(m, ...enfrente, celda(m, ...enfrente) & 15), 'se puede uno parar enfrente');
  s.juego.teletransportar(j, m.id, ...enfrente, [0, 2, 1, 4, 3][n.dir]);
  await a.hasta('viaje');
  assert.equal(s.juego.entrenadores.alPisar(j), false);
  a.enviar({ t: 'hablar', i });
  const d = await a.hasta('dialogo');
  assert.ok(!d.seguir && d.textos[0].startsWith(`${n.nombre}: `), d.textos[0]);
  await esperar(100);
  assert.ok(!j.pelea && !j.historiaEspera);
});
