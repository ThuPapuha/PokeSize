// Pruebas del motor de combate y de las peleas en el servidor.
// Usan datos/combate (los saca el extractor de tu ROM); si no están, se saltan.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos, T } from '../servidor/combate/datos.mjs';
import { BatallaDoble } from '../servidor/combate/dobles.mjs';
import { Historia } from '../servidor/historia.mjs';
import { Mochila } from '../servidor/mochila.mjs';
import { repartirExp } from '../servidor/combate/objetos.mjs';
import { Batalla } from '../servidor/combate/motor.mjs';
import { Azar, validarEquipo, revisarMovimientos, sanearMovimientos, equipoInicial, crearPokemon } from '../servidor/combate/pokemon.mjs';
import { limpiarAccion, MAX_ESPECTADORES } from '../servidor/peleas.mjs';
import { crearServidor, PROTOCOLO } from '../servidor/servidor.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const datos = cargarDatos(path.join(AQUI, '..', 'datos', 'combate'));
const sin = datos ? false : 'faltan datos/combate (corre el extractor con tu ROM)';

const sp = (n) => datos.especies.findIndex((e) => e?.n === n && e.sel);
const mv = (n) => datos.idMov(n);
const ob = (n) => datos.idObj(n);
const set = (especie, movs, extra = {}) => ({ especie: sp(especie), nivel: 50, movimientos: movs.map(mv), habilidad: 0, objeto: 0, ...extra });

function pelea(a, b, { semilla = 1, tipo = 'jugadores', salvaje = false } = {}) {
  const bt = new Batalla({
    datos, azar: new Azar(semilla), tipo,
    lados: [{ nombre: 'Ana', equipo: a }, { nombre: 'Beto', equipo: b, ia: salvaje, salvaje }],
  });
  const ev = bt.iniciar();
  return { bt, ev };
}
const textos = (ev) => ev.filter((e) => e.e === 'txt').map((e) => e.t);
// los dos eligen y se devuelven los eventos del turno
function turno(bt, a0, a1) {
  const r0 = bt.elegir(0, a0);
  assert.ok(!r0.error, r0.error);
  if (a1 === undefined) return r0.eventos;
  const r1 = bt.elegir(1, a1);
  assert.ok(!r1.error, r1.error);
  return r1.eventos;
}

// ---------------------------------------------------------------- motor

test('datos: nombres en español y aprendizajes por especie sin desfase', { skip: sin }, () => {
  assert.equal(datos.nombreMov(mv('Dragon Pulse')), 'Pulso Dragón');
  assert.equal(datos.nombreMov(mv('Giga Drain')), 'Gigadrenado');
  assert.equal(datos.nombreObj(ob('Venusaurite')), 'Venusaurita');
  assert.equal(datos.nombreObj(0), '', 'sin objeto no sale «????????» en el menú de equipo');
  assert.ok(datos.aprende[sp('Lapras')].has(mv('Surf')));
  assert.deepEqual([...datos.aprende[sp('Ditto')]], [mv('Transform')]);
});

test('validarEquipo: solo acepta especies, niveles, movimientos y objetos válidos', { skip: sin }, () => {
  const bien = validarEquipo(datos, [set('Pikachu', ['Thunderbolt', 'Quick Attack'], { objeto: ob('Light Ball'), basura: '<script>' })]);
  assert.ok(bien.equipo, bien.error);
  assert.deepEqual(Object.keys(bien.equipo[0]).sort(), ['especie', 'evs', 'exp', 'habilidad', 'ivs', 'movimientos', 'naturaleza', 'nivel', 'objeto', 'tera']);
  const malos = [
    [], 'hola', null, Array(7).fill(set('Pikachu', ['Thunderbolt'])),
    [set('Pikachu', ['Thunderbolt'], { nivel: 0 })],
    [set('Pikachu', ['Thunderbolt'], { nivel: 101 })],
    [set('Pikachu', ['Thunderbolt'], { nivel: '50' })],
    [set('Pikachu', [])],
    [set('Pikachu', ['Thunderbolt', 'Thunderbolt'])],
    [set('Pikachu', ['Thunderbolt', 'Quick Attack', 'Tail Whip', 'Growl', 'Thunder Shock'])],
    [set('Pikachu', ['Spore'])], // Pikachu no aprende Espora
    [set('Pikachu', ['Thunderbolt'], { objeto: ob('Master Ball') })],
    [set('Pikachu', ['Thunderbolt'], { habilidad: 5 })],
    [set('Pikachu', ['Thunderbolt'], { tera: 99 })],
    [{ ...set('Pikachu', ['Thunderbolt']), especie: 0 }],
    [{ ...set('Pikachu', ['Thunderbolt']), especie: 'Pikachu' }],
    [{ ...set('Pikachu', ['Thunderbolt']), movimientos: [{ toString: 'x' }] }],
    [set('Pikachu', ['Thunderbolt'], { naturaleza: 25 })],
    [set('Pikachu', ['Thunderbolt'], { naturaleza: '3' })],
    [set('Pikachu', ['Thunderbolt'], { ivs: [31, 31, 31, 31, 31, 32] })],
    [set('Pikachu', ['Thunderbolt'], { ivs: [31, 31, 31] })],
    [set('Pikachu', ['Thunderbolt'], { evs: [252, 252, 252, 0, 0, 0] })], // 756 > 510
    [set('Pikachu', ['Thunderbolt'], { evs: [253, 0, 0, 0, 0, 0] })],
    [set('Pikachu', ['Thunderbolt'], { evs: [-4, 0, 0, 0, 0, 0] })],
    [set('Pikachu', ['Thunderbolt'], { exp: 5 })], // no es de nivel 50
    [set('Pikachu', ['Thunderbolt'], { exp: 1.5 })],
  ];
  for (const m of malos) assert.ok(validarEquipo(datos, m).error, JSON.stringify(m));
  // las megaformas no se eligen directamente
  const mega = datos.especies.findIndex((e) => e?.n === 'Venusaur' && !e.sel);
  if (mega > 0) assert.ok(validarEquipo(datos, [{ ...set('Venusaur', ['Giga Drain']), especie: mega }]).error);
});

test('equipo inicial válido y con las cuatro mecánicas', { skip: sin }, () => {
  const eq = equipoInicial(datos);
  assert.equal(eq.length, 6);
  assert.ok(validarEquipo(datos, eq).equipo);
  const objetos = eq.map((s) => datos.enObj(s.objeto));
  assert.ok(objetos.includes('Venusaurite') && objetos.includes('Dragonium Z'));
});

test('movimientos como en el juego: por nivel, con sus MT o los que ya sabia', { skip: sin }, () => {
  const treecko = sp('Treecko'), e = datos.especie(treecko), reglas = datos.reglas;
  const hacer = (movs, especie = treecko, nivel = 10) => {
    const r = validarEquipo(datos, [{ especie, nivel, movimientos: movs, habilidad: 0, objeto: 0 }]);
    assert.ok(r.equipo, r.error);
    return r.equipo;
  };
  // por nivel: solo hasta el nivel que tiene
  const bajos = e.nv.filter(([, nv]) => nv <= 10).map(([m]) => m), alto = e.nv.find(([m, nv]) => nv > 10 && !reglas.mtDeMov.has(m));
  assert.ok(bajos.length >= 2 && alto);
  assert.equal(revisarMovimientos(datos, hacer(bajos.slice(0, 2))), null);
  assert.match(revisarMovimientos(datos, hacer([alto[0]])), new RegExp(`nivel ${alto[1]}`));
  assert.equal(revisarMovimientos(datos, hacer([alto[0]], treecko, alto[1])), null);
  // con MT: de invitado valen todas; en la historia, solo las de tu mochila
  assert.equal(datos.nombreMov(reglas.movDeMT.get(ob('TM24'))), 'Rayo');
  const proteccion = mv('Protect'), mt = reglas.mtDeMov.get(proteccion);
  assert.ok(mt > 0 && /^TM\d\d$/.test(datos.enObj(mt)));
  assert.ok(reglas.aprende(treecko).has(proteccion) && reglas.nivelDe(treecko, proteccion) === null);
  assert.equal(revisarMovimientos(datos, hacer([proteccion])), null);
  assert.match(revisarMovimientos(datos, hacer([proteccion]), { mochila: new Map() }), /MT/);
  assert.equal(revisarMovimientos(datos, hacer([proteccion]), { mochila: new Map([[mt, 1]]) }), null);
  // lo que la especie aprende de otras formas (tutores, crianza) no se puede elegir...
  const tutor = [...reglas.aprende(treecko)].find((m) => !reglas.mtDeMov.has(m) && reglas.nivelDe(treecko, m) === null);
  assert.ok(tutor > 0);
  assert.match(revisarMovimientos(datos, hacer([tutor])), /quien se lo ense/);
  // ...salvo que ese mismo Pokemon ya lo supiera (lo guardado en el servidor)
  const sabia = hacer([tutor, bajos[0]]);
  assert.equal(revisarMovimientos(datos, hacer([bajos[0], tutor]), { mochila: new Map(), anteriores: sabia }), null);
  assert.ok(revisarMovimientos(datos, hacer([bajos[0], tutor], treecko, 11), { mochila: new Map(), anteriores: sabia })); // otro Pokemon
  // al evolucionar recuerda lo que aprendio antes
  const grovyle = sp('Grovyle');
  assert.deepEqual(reglas.linea(grovyle), [grovyle, treecko]);
  assert.equal(revisarMovimientos(datos, hacer(bajos.slice(0, 2), grovyle, 16)), null);
  // sanear: se quedan los que valen y los huecos se llenan con los ultimos de su nivel
  const [sucio] = hacer([alto[0], bajos[0], tutor]);
  const limpio = sanearMovimientos(datos, sucio, new Map());
  assert.ok(limpio.movimientos.includes(bajos[0]) && !limpio.movimientos.includes(tutor) && !limpio.movimientos.includes(alto[0]));
  assert.equal(revisarMovimientos(datos, [limpio], { mochila: new Map() }), null);
  assert.equal(limpio.movimientos.length, Math.min(4, new Set(bajos).size));
  const [bien] = hacer(bajos.slice(0, 2));
  assert.equal(sanearMovimientos(datos, bien, new Map()), bien); // si no cambia nada, el mismo
  // el equipo inicial de los invitados cumple la regla
  assert.equal(revisarMovimientos(datos, validarEquipo(datos, equipoInicial(datos)).equipo), null);
});

test('limpiarAccion copia solo lo conocido', () => {
  assert.deepEqual(limpiarAccion({ tipo: 'mov', i: 2, mega: true, z: 'si', otra: 1 }), { tipo: 'mov', i: 2, mega: true, z: false, dinamax: false, tera: false });
  assert.deepEqual(limpiarAccion({ tipo: 'cambio', i: 3, mega: true }), { tipo: 'cambio', i: 3 });
  assert.deepEqual(limpiarAccion({ tipo: 'huir', i: 'x' }), { tipo: 'huir' });
  for (const malo of [null, 3, [], { tipo: 'eval' }, { tipo: 'mov', i: 9 }, { tipo: 'mov', i: 1.5 }, { tipo: 'mov' }, { tipo: '__proto__' }]) {
    assert.equal(limpiarAccion(malo), null);
  }
});

test('eficacia, STAB y daño razonable; el "se debilitó" va después de "¡Es muy eficaz!"', { skip: sin }, () => {
  const { bt } = pelea([set('Garchomp', ['Earthquake'])], [set('Pikachu', ['Thunderbolt'])]);
  const ev = turno(bt, { tipo: 'mov', i: 0 }, { tipo: 'mov', i: 0 });
  const t = textos(ev);
  const muy = t.indexOf('¡Es muy eficaz!'), cae = t.findIndex((x) => x.includes('se debilitó'));
  assert.ok(muy >= 0 && cae > muy, t.join(' | '));
  assert.equal(bt.fase, 'fin');
  assert.equal(bt.ganador, 0);
  // inmunidad: lo Eléctrico no afecta a los de tipo Tierra
  const otra = pelea([set('Garchomp', ['Swords Dance'])], [set('Pikachu', ['Thunderbolt'])]);
  const t2 = textos(turno(otra.bt, { tipo: 'mov', i: 0 }, { tipo: 'mov', i: 0 }));
  assert.ok(t2.some((x) => x.startsWith('No afecta')), t2.join(' | '));
});

test('megaevolución: cambia la especie una vez por combate', { skip: sin }, () => {
  const { bt } = pelea([set('Venusaur', ['Giga Drain', 'Synthesis'], { objeto: ob('Venusaurite') })], [set('Blissey', ['Soft-Boiled'])]);
  const antes = bt.activo(0).especie;
  assert.ok(bt.peticion(0).mega);
  const ev = turno(bt, { tipo: 'mov', i: 1, mega: true }, { tipo: 'mov', i: 0 });
  assert.ok(ev.some((e) => e.e === 'forma' && e.tipo === 'mega' && e.l === 0));
  assert.notEqual(bt.activo(0).especie, antes);
  assert.match(textos(ev).join(' '), /Venusaurita .* reacciona al Megaaro/);
  assert.equal(bt.peticion(0).mega, null);
  assert.ok(bt.elegir(0, { tipo: 'mov', i: 1, mega: true }).error);
});

test('movimiento Z: una sola vez y con su nombre', { skip: sin }, () => {
  const { bt } = pelea([set('Garchomp', ['Dragon Claw', 'Swords Dance'], { objeto: ob('Dragonium Z') })], [set('Blissey', ['Soft-Boiled'], { nivel: 100 })]);
  const p = bt.peticion(0);
  assert.ok(p.z && p.movs[0].z);
  assert.equal(p.movs[1].z, null); // Danza Espada es Normal: el Dracostal Z no le sirve
  const ev = turno(bt, { tipo: 'mov', i: 0, z: true }, { tipo: 'mov', i: 0 });
  assert.ok(ev.some((e) => e.e === 'z' && e.l === 0));
  assert.ok(ev.some((e) => e.e === 'usa' && e.l === 0 && e.m === datos.nombreZ(15)), JSON.stringify(ev.filter((e) => e.e === 'usa')));
  assert.equal(bt.lados[0].usados.z, true);
  if (bt.fase !== 'fin') assert.equal(bt.peticion(0).z, false);
});

test('Dinamax: PS al doble, Maximovimientos y vuelve a la normalidad a los 3 turnos', { skip: sin }, () => {
  const { bt } = pelea([set('Lapras', ['Surf', 'Body Slam'])], [set('Blissey', ['Soft-Boiled', 'Protect'], { nivel: 100 })]);
  const p = bt.activo(0), max = p.stats.ps;
  let ev = turno(bt, { tipo: 'mov', i: 0, dinamax: true }, { tipo: 'mov', i: 0 });
  assert.ok(ev.some((e) => e.e === 'forma' && (e.tipo === 'dinamax' || e.tipo === 'gigamax')));
  assert.equal(p.stats.ps, max * 2);
  assert.ok(ev.some((e) => e.e === 'usa' && e.l === 0 && /^(Maxi|Giga)/.test(e.m)), 'usa un Maximovimiento');
  ev = turno(bt, { tipo: 'mov', i: 0 }, { tipo: 'mov', i: 0 });
  ev = turno(bt, { tipo: 'mov', i: 0 }, { tipo: 'mov', i: 0 });
  assert.ok(ev.some((e) => e.e === 'forma' && e.tipo === 'fin_dinamax'));
  assert.equal(p.stats.ps, max);
  assert.equal(bt.peticion(0).dinamax, false);
});

test('cada "usa" dice qué animación del juego poner (normal, Z o Max)', { skip: sin }, () => {
  const usa = (ev) => ev.find((e) => e.e === 'usa' && e.l === 0);
  let { bt } = pelea([set('Lapras', ['Surf', 'Body Slam'])], [set('Blissey', ['Soft-Boiled', 'Protect'], { nivel: 100 })]);
  let u = usa(turno(bt, { tipo: 'mov', i: 1 }, { tipo: 'mov', i: 0 }));
  assert.equal(u.a, mv('Body Slam'));
  u = usa(turno(bt, { tipo: 'mov', i: 0, dinamax: true }, { tipo: 'mov', i: 0 }));
  assert.ok(u.a > 884 && u.a < 1015, `Maximovimiento: ${u.a}`);
  u = usa(turno(bt, { tipo: 'mov', i: 1 }, { tipo: 'mov', i: 1 }));
  assert.ok(u.a > 884 && u.a < 1015);
  ({ bt } = pelea([set('Garchomp', ['Dragon Claw', 'Swords Dance'], { objeto: ob('Dragonium Z') })], [set('Blissey', ['Soft-Boiled'], { nivel: 100 })]));
  u = usa(turno(bt, { tipo: 'mov', i: 0, z: true }, { tipo: 'mov', i: 0 }));
  assert.ok(u.a >= 849 && u.a < 884, `movimiento Z: ${u.a}`);
});

test('teracristalización: cambia el tipo y no deja Dinamax el mismo lado', { skip: sin }, () => {
  const { bt } = pelea([set('Pikachu', ['Thunderbolt'], { tera: T.AGUA })], [set('Blissey', ['Soft-Boiled'], { nivel: 100 })]);
  const ev = turno(bt, { tipo: 'mov', i: 0, tera: true }, { tipo: 'mov', i: 0 });
  assert.ok(ev.some((e) => e.e === 'forma' && e.tipo === 'tera'));
  assert.deepEqual(bt.tiposDe(bt.activo(0)), [T.AGUA]);
  assert.equal(bt.peticion(0).tera, null);
  assert.equal(bt.peticion(0).dinamax, false);
});

test('salvaje: huir termina; contra jugadores no se puede huir', { skip: sin }, () => {
  const s = pelea([set('Pikachu', ['Thunderbolt'])], [set('Zigzagoon', ['Tackle'])], { tipo: 'salvaje', salvaje: true });
  assert.ok(textos(s.ev)[0].includes('salvaje apareció'));
  const ev = turno(s.bt, { tipo: 'huir' });
  assert.ok(ev.some((e) => e.e === 'fin' && e.motivo === 'huida'));
  const j = pelea([set('Pikachu', ['Thunderbolt'])], [set('Zigzagoon', ['Tackle'])]);
  assert.ok(j.bt.elegir(0, { tipo: 'huir' }).error);
});

test('cambios, reemplazo tras debilitarse y fin de la pelea', { skip: sin }, () => {
  const { bt } = pelea([set('Magikarp', ['Splash']), set('Garchomp', ['Earthquake'])], [set('Pikachu', ['Thunderbolt'])]);
  let ev = turno(bt, { tipo: 'mov', i: 0 }, { tipo: 'mov', i: 0 });
  assert.equal(bt.fase, 'reemplazo');
  assert.equal(bt.peticion(0).tipo, 'cambio');
  assert.ok(bt.elegir(0, { tipo: 'cambio', i: 0 }).error, 'no puede salir el debilitado');
  ev = bt.elegir(0, { tipo: 'cambio', i: 1 }).eventos;
  assert.ok(ev.some((e) => e.e === 'entra' && e.l === 0));
  ev = turno(bt, { tipo: 'mov', i: 0 }, { tipo: 'mov', i: 0 });
  assert.equal(bt.fase, 'fin');
  assert.ok(ev.some((e) => e.e === 'fin' && e.g === 0));
});

test('nadie elige dos veces ni fuera de turno', { skip: sin }, () => {
  const { bt } = pelea([set('Pikachu', ['Thunderbolt'])], [set('Pikachu', ['Thunderbolt'])]);
  assert.deepEqual(bt.elegir(0, { tipo: 'mov', i: 0 }), { eventos: null });
  assert.ok(bt.elegir(0, { tipo: 'mov', i: 0 }).error);
  assert.ok(bt.elegir(1, { tipo: 'mov', i: 3 }).error);
  assert.ok(bt.elegir(1, { tipo: 'cambio', i: 0 }).error);
});

for (const Motor of [Batalla, BatallaDoble]) test('mil peleas al azar sin errores en ' + Motor.name, { skip: sin }, () => {
  const azar = new Azar(7);
  const elegibles = datos.especies.map((e, i) => (e?.sel && datos.aprendizaje[i]?.length ? i : -1)).filter((i) => i > 0);
  const objetos = datos.equipables;
  const equipoAzar = () => Array.from({ length: Motor === Batalla ? 1 + azar.entero(3) : 2 + azar.entero(5) }, () => {
    const especie = azar.elegir(elegibles);
    const lista = [...datos.aprendizaje[especie]];
    const movimientos = [];
    while (movimientos.length < Math.min(4, lista.length)) { const m = azar.elegir(lista); if (!movimientos.includes(m)) movimientos.push(m); }
    return { especie, nivel: 1 + azar.entero(100), movimientos, habilidad: azar.entero(3), objeto: azar.prob(70) ? azar.elegir(objetos) : 0, tera: azar.entero(19) };
  });
  for (let n = 0; n < 1000; n++) {
    const valido = () => { for (;;) { const r = validarEquipo(datos, equipoAzar()); if (r.equipo) return r.equipo; } };
    const a = valido(), b = valido();
    const bt = new Motor({ datos, azar: new Azar(n), tipo: 'jugadores', lados: [{ nombre: 'A', equipo: a }, { nombre: 'B', equipo: b }] });
    bt.iniciar();
    for (let paso = 0; paso < 600 && bt.fase !== 'fin'; paso++) {
      for (const li of [...bt.espera]) {
        const p = bt.peticion(li);
        let acc;
        if (p.tipo === 'cambio') acc = { tipo: 'cambio', i: p.equipo.findIndex((x) => x.ok) };
        else {
          const ok = p.movs.map((m, i) => (m.ok ? i : -1)).filter((i) => i >= 0);
          acc = { tipo: 'mov', i: ok.length ? azar.elegir(ok) : -1, mega: Boolean(p.mega) && azar.prob(50), tera: Number.isInteger(p.tera) && azar.prob(20) };
          if (!acc.mega && !acc.tera && p.dinamax && azar.prob(20)) acc.dinamax = true;
          if (acc.i >= 0 && p.movs[acc.i].z && p.z && azar.prob(40) && !acc.mega && !acc.dinamax) acc.z = true;
        }
        const r = bt.elegir(li, acc);
        assert.ok(!r.error, `${r.error} ${JSON.stringify(acc)}`);
      }
    }
    for (const l of bt.lados) for (const p of l.equipo) assert.ok(p.ps >= 0 && p.ps <= p.stats.ps && Number.isInteger(p.ps), `PS raros: ${p.ps}/${p.stats.ps}`);
  }
});

// ---------------------------------------------------------------- servidor

// 10x10: se aparece arriba (filas 1 a 5) y la hierba alta ocupa las filas 6 a 8
function mapaConHierba() {
  const ancho = 10, alto = 10, celdas = [], hierba = [];
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    celdas.push(x === 0 || y === 0 || x === 9 || y === 9 ? (1 << 4) | 3 : 3);
    if (y >= 6 && y <= 8 && x >= 1 && x <= 8) hierba.push(y * ancho + x);
  }
  const ranuras = Array.from({ length: 12 }, () => [3, 5, sp('Zigzagoon')]);
  return { id: '9.8', nombre: 'Ruta Prueba', ancho, alto, margen: 8, celdas, puertas: [], inicio: [4, 2], hierba, encuentros: { tasa: 20, ranuras } };
}

let s, puerto;
before(async () => {
  if (sin) return;
  s = crearServidor({
    puerto: 0, host: '127.0.0.1', mapa: mapaConHierba(), max: 12, personajes: ['chica'], log: () => {},
    combate: datos, opcionesPelea: { encuentro: 1, tiempoTurno: 400 },
  });
  puerto = await s.escuchar();
});
after(() => s?.cerrar());
const abiertos = new Set();
afterEach(async () => {
  for (const c of [...abiertos]) { c.ws.close(); await c.cerrado; }
  await new Promise((ok) => setTimeout(ok, 30));
});

async function entrar(nombre) {
  const ws = new WebSocket(`ws://127.0.0.1:${puerto}/ws`);
  const cola = [], esperas = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const w = esperas.shift(); if (w) w(m); else cola.push(m); };
  const cerrado = new Promise((ok) => ws.addEventListener('close', ok));
  await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
  const c = {
    ws, cerrado, cola,
    enviar: (m) => ws.send(JSON.stringify(m)),
    recibir: (ms = 2000) => (cola.length ? Promise.resolve(cola.shift()) : new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error('no llegó ningún mensaje')), ms);
      esperas.push((m) => { clearTimeout(t); ok(m); });
    })),
    async hasta(tipo, ms = 2000) { for (;;) { const m = await this.recibir(ms); if (m.t === tipo) return m; } },
  };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  c.enviar({ t: 'hola', v: PROTOCOLO, nombre, personaje: 'chica' });
  c.yo = await c.hasta('bienvenida');
  return c;
}

// Camina hasta la hierba (fila 6) desde donde apareció
async function irAHierba(c) {
  let { x, y } = c.yo;
  while (y < 6) {
    y++;
    c.enviar({ t: 'paso', x, y, dir: 1 });
    await new Promise((ok) => setTimeout(ok, 130));
  }
}

test('bienvenida con equipo inicial y objetos equipables', { skip: sin }, async () => {
  const a = await entrar('Ana');
  assert.equal(a.yo.combate.activo, true);
  assert.equal(a.yo.combate.equipo.length, 6);
  assert.ok(a.yo.combate.equipables.includes(ob('Venusaurite')));
  a.enviar({ t: 'equipo', equipo: [set('Pikachu', ['Thunderbolt'])] });
  assert.equal((await a.hasta('equipo_ok')).equipo.length, 1);
  a.enviar({ t: 'equipo', equipo: [set('Pikachu', ['Spore'])] });
  assert.match((await a.hasta('equipo_error')).texto, /no puede aprender/);
  // ni un movimiento que su especie aprende mas adelante
  const [tarde, nv] = datos.especie(sp('Treecko')).nv.find(([m, n]) => n > 20 && !datos.reglas.mtDeMov.has(m));
  a.enviar({ t: 'equipo', equipo: [{ especie: sp('Treecko'), nivel: 20, movimientos: [tarde], habilidad: 0, objeto: 0 }] });
  assert.match((await a.hasta('equipo_error')).texto, new RegExp(`no puede usar .* nivel ${nv}`));
});

test('hierba alta: encuentro, "peleando" para los demás, espectador y huida', { skip: sin }, async () => {
  const a = await entrar('Ana'), b = await entrar('Beto');
  await a.hasta('entra');
  await irAHierba(a);
  const c = await a.hasta('combate');
  assert.equal(c.rol, 'jugador');
  assert.equal(c.lado, 0);
  assert.equal(c.tipo, 'salvaje');
  assert.ok(c.eventos.some((e) => e.e === 'txt' && /salvaje apareció/.test(e.t)));
  assert.equal(c.pide.tipo, 'turno');
  assert.equal(c.pide.huir, true);
  const p = await b.hasta('peleando');
  assert.equal(p.id, a.yo.id);
  assert.equal(p.pelea, c.pelea);
  // peleando no se camina, tampoco con una página de antes (mandaba el número de la pelea)
  for (const extra of [{}, { pelea: c.pelea }]) {
    a.enviar({ t: 'paso', x: a.yo.x, y: 7, dir: 1, ...extra });
    assert.equal((await a.hasta('corrige')).y, 6);
  }
  // Beto mira la pelea
  b.enviar({ t: 'espectar', id: a.yo.id });
  const vista = await b.hasta('combate');
  assert.equal(vista.rol, 'espectador');
  assert.equal(vista.pide, null);
  assert.equal(vista.estado.lados[1].salvaje, true);
  // acción tramposa: se rechaza sin romper nada
  a.enviar({ t: 'accion', a: { tipo: 'mov', i: 99 } });
  assert.ok((await a.hasta('combate_error')).pide);
  a.enviar({ t: 'accion', a: { tipo: 'mov', i: 0 } });
  const ev = await b.hasta('combate_ev');
  assert.ok(ev.eventos.some((e) => e.e === 'usa'));
  // huir
  const sigue = await a.hasta('combate_ev');
  if (sigue.estado.fase !== 'fin') {
    a.enviar({ t: 'accion', a: { tipo: 'huir' } });
    assert.ok((await a.hasta('combate_ev')).eventos.some((e) => e.e === 'fin'));
  }
  assert.equal((await a.hasta('combate_fin')).pelea, c.pelea);
  assert.equal((await b.hasta('combate_fin')).pelea, c.pelea);
  assert.equal((await b.hasta('peleando')).pelea, 0);
});

test('reto entre jugadores, rendirse y espectadores con límite', { skip: sin }, async () => {
  const a = await entrar('Ana'), b = await entrar('Beto');
  b.enviar({ t: 'retar', id: a.yo.id });
  const reto = await a.hasta('reto');
  assert.equal(reto.nombre, 'Beto');
  a.enviar({ t: 'responder', id: reto.id, si: true });
  const ca = await a.hasta('combate'), cb = await b.hasta('combate');
  assert.equal(ca.tipo, 'jugadores');
  assert.deepEqual([ca.lado, cb.lado], [1, 0]);
  assert.deepEqual(ca.nombres, ['Beto', 'Ana']);
  // los movimientos del rival no se filtran en el estado
  assert.equal(JSON.stringify(ca.estado).includes('movs'), false);
  // espectadores hasta el límite
  const mirones = [];
  for (let i = 0; i < MAX_ESPECTADORES + 1; i++) mirones.push(await entrar(`Mirón${i}`));
  for (const m of mirones) m.enviar({ t: 'espectar', id: b.yo.id });
  for (const m of mirones.slice(0, MAX_ESPECTADORES)) assert.equal((await m.hasta('combate')).rol, 'espectador');
  assert.equal((await mirones.at(-1).hasta('error')).codigo, 'lleno');
  // un jugador elige y el otro aún no: espera
  a.enviar({ t: 'accion', a: { tipo: 'mov', i: 0 } });
  assert.equal((await a.hasta('combate_espera')).t, 'combate_espera');
  b.enviar({ t: 'accion', a: { tipo: 'rendirse' } });
  const fin = await mirones[0].hasta('combate_ev');
  assert.ok(fin.eventos.some((e) => e.e === 'fin' && e.g === 1));
  assert.equal((await a.hasta('combate_fin')).ganador, 1);
});

test('si un jugador se va a media pelea, gana el otro', { skip: sin }, async () => {
  const a = await entrar('Ana'), b = await entrar('Beto');
  a.enviar({ t: 'retar', id: b.yo.id });
  b.enviar({ t: 'responder', id: (await b.hasta('reto')).id, si: true });
  await a.hasta('combate');
  b.ws.close();
  await b.cerrado;
  const ev = await a.hasta('combate_ev');
  assert.ok(ev.eventos.some((e) => e.e === 'txt' && /se desconectó/.test(e.t)));
  assert.equal((await a.hasta('combate_fin')).ganador, 0);
});

test('si nadie elige a tiempo, el servidor elige solo', { skip: sin }, async () => {
  const a = await entrar('Ana'), b = await entrar('Beto');
  a.enviar({ t: 'retar', id: b.yo.id });
  b.enviar({ t: 'responder', id: (await b.hasta('reto')).id, si: true });
  await a.hasta('combate');
  const ev = await a.hasta('combate_ev', 3000); // tiempoTurno de prueba: 0.4 s
  assert.ok(ev.eventos.some((e) => e.e === 'txt' && /Se acabó el tiempo/.test(e.t)));
});

test('rechazar un reto avisa y no empieza nada', { skip: sin }, async () => {
  const a = await entrar('Ana'), b = await entrar('Beto');
  a.enviar({ t: 'retar', id: b.yo.id });
  b.enviar({ t: 'responder', id: (await b.hasta('reto')).id, si: false });
  let aviso;
  do aviso = await a.hasta('aviso'); while (/Retaste/.test(aviso.texto));
  assert.match(aviso.texto, /no aceptó/);
  b.enviar({ t: 'responder', id: a.yo.id, si: true });
  assert.equal((await b.hasta('error')).codigo, 'reto_vencido');
});

test('mensajes de pelea sin pelea o con basura no rompen el servidor', { skip: sin }, async () => {
  const a = await entrar('Ana');
  for (const m of [{ t: 'accion' }, { t: 'accion', a: 'x' }, { t: 'espectar', id: 'x' }, { t: 'espectar', id: 999 }, { t: 'retar', id: a.yo.id }, { t: 'responder', id: -1 }, { t: 'equipo', equipo: 'x' }, { t: 'dejar' }]) {
    a.enviar(m);
  }
  await new Promise((ok) => setTimeout(ok, 200));
  a.enviar({ t: 'chat', texto: 'sigo vivo' });
  assert.equal((await a.hasta('chat')).texto, 'sigo vivo');
});

test('XP, género de la especie, inmunidad, eficacia y movimientos de estado', {skip:sin}, () => {
  const {bt} = pelea([set('Pikachu',['Thunderbolt','Growl'])],[set('Gyarados',['Tackle'])]);
  const pk = bt.estado().lados[0].activo;
  assert.equal(pk.xp,pk.inicioXp);
  assert.ok(pk.siguienteXp > pk.xp);
  assert.equal(bt.peticion(0).movs[0].eficacia,4);
  assert.equal(bt.peticion(0).movs[1].eficacia,null);
  const otro = pelea([set('Chansey',['Earthquake'])],[set('Ditto',['Transform'])]).bt;
  assert.equal(otro.estado().lados[0].activo.genero,'♀');
  assert.equal(otro.estado().lados[1].activo.genero,'');
  assert.equal(pelea([set('Pikachu',['Thunderbolt'])],[set('Diglett',['Scratch'])]).bt.peticion(0).movs[0].eficacia,0);
});

function dobles(a,b,n=1) {
  const bt = new BatallaDoble({datos,tipo:'jugadores',azar:new Azar(n),lados:[{nombre:'Ana',equipo:a},{nombre:'Luis',equipo:b}]});
  bt.iniciar(); return bt;
}
test('dobles: dos órdenes, blanco elegido, reserva única y rendición', {skip:sin}, () => {
  const eq = ['Pikachu','Chansey','Ditto'].map(n=>set(n,['Tackle','Growl']));
  const b = dobles(eq,eq);
  assert.equal(b.estado().lados[0].pareja.length,2);
  assert.ok(b.elegir(0,{tipo:'cambio',i:1}).error);
  assert.ok(b.elegir(0,{tipo:'cambio',i:2}).siguiente);
  assert.ok(b.elegir(0,{tipo:'cambio',i:2}).error);
  assert.ok(b.elegir(0,{tipo:'mov',i:0,objetivo:1}).eventos === null);
  b.elegir(1,{tipo:'mov',i:1});
  const r = b.elegir(1,{tipo:'mov',i:1});
  assert.ok(r.eventos);
  assert.deepEqual(r.eventos.filter(e => e.e === 'sale' || e.e === 'entra').map(e => [e.e, e.l, e.puesto]),
    [['sale', 0, 0], ['entra', 0, 0]]);
  const golpe = r.eventos.find(e => e.e === 'usa' && e.l === 0);
  assert.deepEqual([golpe.puesto, golpe.objetivo], [1, 1]);
  assert.deepEqual(r.eventos.filter(e => e.e === 'ps').map(e => [e.l, e.puesto]), [[1, 1]]);
  assert.equal(b.pareja(1)[0].ps,b.pareja(1)[0].stats.ps);
  assert.ok(b.pareja(1)[1].ps < b.pareja(1)[1].stats.ps);
  assert.deepEqual(b.lados[0].puestos,[2,1]);
  b.elegir(1,{tipo:'rendirse'});
  assert.equal(b.ganador,0);
});

test('dobles: área, PP y una pelea completa de seis por lado con relevos', {skip:sin}, () => {
  const eq = Array.from({length:6},()=>set('Snorlax',['Earthquake','Tackle']));
  const b = dobles(eq,eq,18);
  for (let n=0;n<400 && b.fase!=='fin';n++) {
    const i = b.espera[0], pide = b.peticion(i);
    const a = pide.tipo==='cambio' ? {tipo:'cambio',i:pide.equipo.findIndex(p=>p.ok)}
      : {tipo:'mov',i:pide.movs.findIndex(m=>m.ok),objetivo:pide.objetivos.findIndex(Boolean)};
    const r = b.elegir(i,a);
    assert.ifError(r.error);
    if (n===3) {
      const receptores = r.eventos.filter(e => e.e === 'ps').map(e => 2 * e.l + e.puesto);
      assert.deepEqual(new Set(receptores), new Set([0, 1, 2, 3]));
      assert.ok(b.enCampo().every(p=>p.ps<p.stats.ps));
      assert.ok(b.enCampo().every(p=>p.movs[0].pp>=p.movs[0].max-1));
    }
    for(const l of b.lados) assert.equal(new Set(l.puestos).size,2);
  }
  assert.equal(b.fase,'fin');
  assert.ok(b.lados.some(l=>l.equipo.every(p=>!p.ps)));
  assert.ok(b.lados.every(l=>l.participantes.size>2));
});

test('retirar un reto impide aceptarlo y un nuevo doble espera dos órdenes por lado', {skip:sin}, async () => {
  const a = await entrar('Ana'), b = await entrar('Beto');
  const reto = {t:'retar',id:b.yo.id,doble:true};
  a.enviar(reto);
  assert.equal((await b.hasta('reto')).doble,true);
  a.enviar({t:'reto_cancelar',id:b.yo.id});
  assert.equal((await b.hasta('reto_retirado')).id,a.yo.id);
  b.enviar({t:'responder',id:a.yo.id,si:true});
  assert.equal((await b.hasta('error')).codigo,'reto_vencido');
  a.enviar(reto);
  await b.hasta('reto');
  b.enviar({t:'responder',id:a.yo.id,si:true});
  for (const c of [a,b]) {
    const m = await c.hasta('combate');
    assert.equal(m.estado.doble,true);
    assert.equal(m.pide.puesto,0);
    c.enviar({t:'accion',a:{tipo:'mov',i:0,objetivo:1}});
    assert.equal((await c.hasta('combate_pide')).pide.puesto,1);
    c.enviar({t:'accion',a:{tipo:'mov',i:0,objetivo:0}});
  }
  for (const c of [a,b]) {
    const turno = await c.hasta('combate_ev');
    assert.equal(turno.estado.lados[0].pareja.length,2);
    assert.ok(turno.eventos.some(e=>e.e==='usa'));
  }
});

test('un fallo gasta el último PP sin animar el ataque y un acierto se anima antes del daño', { skip: sin }, () => {
  const id = mv('Quick Attack'), accion = { tipo: 'mov', i: 0 };
  const { bt } = pelea([set('Pikachu', ['Quick Attack', 'Thunderbolt'], { pp: { [id]: 1 } })], [set('Eevee', ['Tackle'])]);
  bt.acierta = p => p.lado !== 0;
  const ev = turno(bt, accion, accion);
  assert.ok(textos(ev).some(t => t.includes('falló')));
  assert.ok(!ev.some(e => e.e === 'usa' && e.l === 0));
  const acierto = ev.findIndex(e => e.e === 'usa' && e.l === 1);
  assert.ok(acierto >= 0 && acierto < ev.findIndex(e => e.e === 'ps' && e.l === 0));
  assert.equal(bt.peticion(0).movs[0].pp, 0);
  assert.ok(bt.elegir(0, accion).error);
  const guardado = validarEquipo(datos, JSON.parse(JSON.stringify(bt.equipoFinal(0)))).equipo;
  assert.equal(guardado[0].pp[id], 0);
  const editado = { ...guardado[0], pp: {}, movimientos: [...guardado[0].movimientos].reverse() };
  const equipo = Historia.prototype.conSalud.call({ datos }, { equipo: guardado }, [editado]);
  assert.equal(crearPokemon(datos, equipo[0]).movs[1].pp, 0);
  delete equipo[0].ps;
  const j = { equipo };
  let curado;
  Mochila.prototype.curar.call({ juego: { historiaDe: () => null, enviar: (_, m) => { curado = m.equipo; } } }, j);
  assert.equal(curado[0].pp, undefined);
  const mov = crearPokemon(datos, curado[0]).movs[1];
  assert.equal(mov.pp, mov.max);
});

test('solo quienes pelearon ganan EV, incluso con cambios, dobles y objetos recios', { skip: sin }, () => {
  for (const doble of [false, true]) {
    const equipo = [
      set('Pikachu', ['Thunderbolt']),
      set('Eevee', ['Tackle'], { objeto: ob('Power Bracer') }),
      set('Ditto', ['Transform'], { objeto: ob('Power Bracer'), evs: [3, 4, 0, 0, 0, 0] }),
      set('Meowth', ['Scratch']),
    ];
    const rivales = [set('Chansey', ['Pound']), set('Eevee', ['Tackle'])];
    const bt = doble ? dobles(equipo, rivales) : pelea(equipo, rivales.slice(0, 1), { salvaje: true }).bt;
    if (!doble) bt.cambiar(0, 1);
    const antes = bt.lados[0].equipo.map(p => ({ exp: p.exp, evs: [...p.evs] }));
    repartirExp(bt, 0, bt.activo(1), doble);
    const final = bt.equipoFinal(0);
    assert.ok(final[0].evs[0] > antes[0].evs[0]);
    assert.equal(final[1].evs[0], final[0].evs[0]);
    assert.equal(final[1].evs[1], antes[1].evs[1] + 8);
    for (const i of [2, 3]) {
      assert.deepEqual(final[i].evs, antes[i].evs);
      assert.ok(final[i].exp > antes[i].exp);
    }
  }
});

test('XP animada solo para el activo, un tramo por nivel y el sobrante', { skip: sin }, () => {
  const { bt } = pelea([set('Pikachu', ['Thunderbolt'], { nivel: 5 }), set('Eevee', ['Tackle'])], [set('Chansey', ['Pound'])]);
  repartirExp(bt, 0);
  const tramos = bt.ev.filter(e => e.e === 'xp');
  assert.ok(tramos.length > 2);
  assert.equal(tramos.length, bt.activo(0).nivel - 5 + 1);
  for (const [k, t] of tramos.entries()) {
    assert.equal(t.nv, k + 5);
    if (k) assert.equal(t.inicioXp, tramos[k - 1].xp);
    if (k < tramos.length - 1) assert.equal(t.siguienteXp, t.xp);
  }
  assert.equal(tramos.at(-1).xp, bt.equipoFinal(0)[0].exp);
});
