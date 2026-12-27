// Pruebas de la ventana de combate del navegador (publico/combate.js): qué animación del juego pide para cada
// evento del servidor. La escena del juego se reemplaza por un doble que anota lo que le piden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

globalThis.Image ??= class { }; // spriteDe crea imágenes; aquí no se cargan

const { VentanaCombate } = await import('../publico/combate.js');
const { Fuente } = await import('../publico/texto.js');

function ventana() {
  const pedidas = [];
  const v = Object.create(VentanaCombate.prototype);
  Object.assign(v, {
    lado: 0, rol: 'jugador', usaGba: true, cola: [], etapasHechas: new WeakSet(), campo: {}, sonido: { efecto() {} },
    vista: [{ p: { sp: 9, ps: 10, max: 10, est: null } }, { p: { sp: 6, ps: 10, max: 10, est: null } }],
    gba: {
      ponerMons() {},
      animaciones: (lista) => { pedidas.push(...lista); return true; },
      cambiarForma: (pant, sp, lista) => { pedidas.push({ forma: pant, sp, lista }); return true; },
    },
  });
  return { v, pedidas };
}
const mon = (sp) => ({ n: 'X', sp, nv: 50, ps: 10, max: 10 });

test('dobles: cada puesto mantiene su Pokémon, su objetivo y sus efectos al invertir la perspectiva', () => {
  const { v, pedidas } = ventana();
  v.doble = true;
  v.lado = 1;
  v.vista = Array.from({ length: 4 }, () => v.ladoVacio());
  v.turnoAnim = v.vista.map(() => ({ a: -1, n: 0 }));
  const estado = { lados: [{ pareja: [mon(6), mon(9)] }, { pareja: [mon(25), mon(3)] }] };
  v.sincronizar(estado);
  assert.deepEqual(v.monsGba().map(p => p.especie), [6, 25, 9, 3]);
  v.gba.movimiento = (id, opciones) => { pedidas.push([id, opciones.atacante, opciones.objetivo]); return true; };
  v.aplicar({ e: 'usa', l: 1, puesto: 1, objetivo: 1, a: 85 });
  v.aplicar({ e: 'ps', l: 0, puesto: 1, ps: 3, max: 10 });
  assert.equal(v.vista[2].ps, 10, 'la barra no salta al valor final');
  assert.equal(v.vista[2].p.ps, 3);
  assert.equal(v.vista[0].p.ps, 10);
  const otra = { e: 'etapa', l: 0, puesto: 1, s: 'df', n: -1 };
  v.cola = [otra];
  v.aplicar({ e: 'etapa', l: 0, puesto: 0, s: 'at', n: -1 });
  v.aplicar(otra);
  assert.deepEqual(pedidas, [[85, 3, 2], { tabla: 'general', id: 0, pant: 0, arg: 21 }, { tabla: 'general', id: 0, pant: 2, arg: 22 }]);
  estado.lados[0].pareja[0].ps = 0;
  v.aplicar({ e: 'parejas', estado });
  assert.deepEqual(v.monsGba().map(p => p?.especie), [undefined, 25, 9, 3]);
});

test('dobles: se puede tocar el rival, su caja o su nombre, y el campo vacío no confirma', () => {
  const { v } = ventana();
  const acciones = [];
  v.doble = true;
  v.raiz = { hidden: false };
  v.enviar = ({ a }) => acciones.push(a.objetivo);
  v.lienzo = { getBoundingClientRect: () => ({ left: 20, top: 10, width: 480, height: 320 }) };
  const clic = (x, y) => v.clic({ clientX: 20 + 2 * x, clientY: 10 + 2 * y });
  const pide = { movs: [{ dirigido: true }], objetivos: ['X', 'X'] };
  for (const [x, y] of [[148, 36], [205, 36], [31, 12], [31, 34], [160, 124], [160, 143]]) {
    v.menu = { modo: 'movs', cursor: 0, pide };
    v.elegir({ tipo: 'mov', i: 0 });
    clic(160, 74);
    assert.equal(v.menu.modo, 'objetivo');
    clic(x, y);
  }
  assert.deepEqual(acciones, [0, 1, 0, 1, 0, 1]);
});

test('ventana: cambios de características, una sola animación si suben varias juntas', () => {
  const { v, pedidas } = ventana();
  // Danza Dragón del lado 0 (abajo en la pantalla): Ataque y Velocidad +1, con sus textos en medio
  const otra = { e: 'etapa', l: 0, s: 've', n: 1 };
  v.cola = [{ e: 'txt', t: 'a' }, otra, { e: 'txt', t: 'b' }];
  v.aplicar({ e: 'etapa', l: 0, s: 'at', n: 1 });
  v.aplicar(otra);
  assert.deepEqual(pedidas, [{ tabla: 'general', id: 0, pant: 1, arg: 55 }]);
  // una sola: Velocidad -2 del rival = STAT_ANIM_MINUS2 (42) + STAT_SPEED (3)
  pedidas.length = 0;
  v.cola = [{ e: 'etapa', l: 1, s: 'at', n: 1 }]; // sube otra cosa: no se junta
  v.aplicar({ e: 'etapa', l: 1, s: 've', n: -2 });
  assert.deepEqual(pedidas, [{ tabla: 'general', id: 0, pant: 0, arg: 45 }]);
});

test('ventana: estados, Drenadoras, clima y cambios de forma', () => {
  const { v, pedidas } = ventana();
  v.aplicar({ e: 'est', l: 1, est: 'que' });
  v.aplicar({ e: 'est', l: 1, est: null }); // curarse no tiene animación
  v.aplicar({ e: 'residual', l: 0, k: 'dor' });
  v.aplicar({ e: 'residual', l: 0, k: 'drenadoras' });
  v.aplicar({ e: 'clima', c: 'lluvia', anim: true });
  v.aplicar({ e: 'clima', c: null });
  v.aplicar({ e: 'sale', l: 1 });
  v.aplicar({ e: 'residual', l: 1, k: 'objeto' }); // Restos, bayas...
  v.aplicar({ e: 'residual', l: 0, k: 'maldito' });
  v.aplicar({ e: 'z', l: 0 });
  assert.deepEqual(pedidas, [
    { tabla: 'estado', id: 2, pant: 0 },
    { tabla: 'estado', id: 4, pant: 1 },
    { tabla: 'general', id: 13, pant: 0, objetivo: 1, batalladoresEnArg: true },
    { tabla: 'general', id: 9, pant: 1 },
    { tabla: 'especial', id: 2, pant: 0 },
    { tabla: 'general', id: 6, pant: 0 },
    { tabla: 'estado', id: 7, pant: 1 },
    { tabla: 'general', id: 34, pant: 1 },
  ]);
  assert.equal(v.vista[0].ef?.tipo, 'sale'); // y al terminar queda escondido
  assert.equal(v.vista[0].p.est, null);
  pedidas.length = 0;
  v.aplicar({ e: 'forma', l: 0, p: mon(1200), tipo: 'tera' });
  v.aplicar({ e: 'forma', l: 1, p: mon(9), tipo: 'fin_dinamax' }); // misma especie: sin animación del juego
  assert.deepEqual(pedidas, [{ forma: 1, sp: 1200, lista: [{ tabla: 'general', id: 50 }, { tabla: 'general', id: 51 }] }]);
  assert.equal(v.vista[1].p.sp, 1200);
  assert.equal(v.vista[0].ef?.tipo, 'forma'); // el destello de siempre
});

test('ventana: claves raras del servidor no piden nada', () => {
  const { v, pedidas } = ventana();
  for (const ev of [
    { e: 'etapa', l: 0, s: 'constructor', n: 1 }, { e: 'etapa', l: 0, s: 'at', n: 99 }, { e: 'etapa', l: 5, s: 'at', n: 1 },
    { e: 'residual', l: 0, k: '__proto__' }, { e: 'residual', l: 0, k: 'toString' }, { e: 'est', l: 0, est: 'constructor' },
    { e: 'clima', c: 'hasOwnProperty', anim: true }, { e: 'forma', l: 0, p: mon(3), tipo: 'valueOf' },
  ]) v.aplicar(ev);
  assert.deepEqual(pedidas, []);
  assert.equal(v.vista[1].p.est, null);
});

test('ventana: un nombre largo va con la letra estrecha, y el icono de la Mega en el lugar del «Nv»', () => {
  const F = new Fuente();
  F.letras = new Map([...'BarclePidgy12'].map((c, k) => [c, k + 1]));
  F.anchos = { normal: [], pequena: Array(512).fill(5), estrecha: Array(512).fill(4) };
  assert.deepEqual(F.ajustar('Pidgey', 47), { texto: 'Pidgey', fuente: 'pequena' });
  assert.deepEqual(F.ajustar('Barbaracle', 47), { texto: 'Barbaracle', fuente: 'estrecha' });
  assert.deepEqual(F.ajustar('Barbaracle', 30), { texto: 'Barbara', fuente: 'estrecha' }, 'si ni así cabe, se recorta');
  F.anchos.estrecha = [];
  assert.deepEqual(F.ajustar('Barbaracle', 47), { texto: 'Barbaracl', fuente: 'pequena' }, 'con los datos de antes, como antes');
  F.anchos.estrecha = Array(512).fill(4);
  // la caja del rival, sin Mega y con ella
  const caja = (extra) => {
    const { v } = ventana(), escrito = [], puesto = [], ps = {}, botones = {};
    F.escribir = (g, t, x, y, o) => escrito.push([t, x, o.fuente]);
    Object.assign(v, { fuente: F, colores: { menu: [] }, img: { ps, botones }, vista: [{ p: { ...mon(689), n: 'Barbaracle', nv: 12, genero: '♀', tera: null, ...extra }, ps: 10 }, { p: null }] });
    v.pintarCaja({ drawImage: (im, ...r) => { if (im === botones || r[1] === 120) puesto.push([im === ps ? 'ps' : 'botones', r[0], r[4]]); }, fillRect() {} }, 0);
    return { nombre: escrito[0], nivel: escrito[1], puesto };
  };
  const sin = caja({}), con = caja({ mega: true }), tera = caja({ tera: 10 });
  assert.deepEqual(sin.nombre, ['Barbaracle', 20, 'estrecha']);
  assert.deepEqual([sin.nivel[0].slice(1), sin.nivel[0].length, sin.puesto], ['12', 3, []]);
  assert.deepEqual([con.nombre, con.nivel[0]], [sin.nombre, '12']);
  assert.deepEqual(con.puesto, [['ps', 0, sin.nivel[1]]]);
  assert.equal(con.nivel[1], sin.nivel[1] + 5, 'el número no se mueve (aquí el «Nv» mide 5)');
  assert.equal(tera.puesto[0][0], 'botones');
  // y con las letras de la ROM caben todos los nombres enteros
  const datos = new URL('../datos/combate/', import.meta.url), lee = (n) => { try { return JSON.parse(fs.readFileSync(new URL(n, datos), 'utf8')); } catch { return null; } };
  const info = lee('interfaz/interfaz.json'), especies = lee('especies.json');
  if (!info?.anchos?.estrecha || !especies) return;
  const R = new Fuente(); R.letras = new Map(Object.entries(info.letras)); R.anchos = info.anchos;
  for (const e of especies) if (e?.n) { const n = e.n.replace(/[♀♂]$/, ''); assert.equal(R.ajustar(n, 47).texto, n); }
});

test('ventana: si no puedes cambiar de Pokémon, dice por qué y vuelve al menú sin gastar el turno', () => {
  const { v } = ventana(), elegido = [];
  const pide = { equipo: [{ ok: false }, { ok: true }], puedeCambiar: false, noCambia: '¡Sombra Trampa del Gengar enemigo impide el cambio!' };
  Object.assign(v, { menu: { modo: 'equipo', pide, cursor: 1, obligado: false }, elegir: (a) => elegido.push(a) });
  v.aceptar();
  assert.deepEqual(v.cola, [{ e: 'txt', t: pide.noCambia }]);
  assert.deepEqual([v.menu, v.pide, elegido], [null, pide, []]);
  // si sí puede, o si hay que sacar a otro, cambia
  for (const m of [{ pide: { ...pide, puedeCambiar: true, noCambia: null }, obligado: false }, { pide, obligado: true }]) { v.menu = { modo: 'equipo', cursor: 1, ...m }; v.aceptar(); }
  assert.deepEqual(elegido, [{ tipo: 'cambio', i: 1 }, { tipo: 'cambio', i: 1 }]);
});

test('ventana: tu pelea no se cierra ni se minimiza hasta ver cómo acabó; la que solo miras, sí', () => {
  const boton = () => ({ hidden: true, setAttribute() {}, textContent: '', title: '', className: '' });
  const abrir = (rol) => {
    const { v } = ventana(), hecho = [];
    Object.assign(v, { rol, pelea: 4, terminada: null, menu: { modo: 'accion' }, nombres: ['Ana', 'Beto'], botonSalir: boton(), enviar: (m) => hecho.push(m.t), cerrar: () => hecho.push('cerrada'), decir() {} });
    return { v, hecho };
  };
  for (const menu of [{ modo: 'accion' }, { modo: 'movs' }, null]) { // eligiendo o viendo el turno
    const { v, hecho } = abrir('jugador');
    v.menu = menu;
    v.salir();
    assert.deepEqual(hecho, []);
  }
  const { v, hecho } = abrir('jugador');
  v.fin({ pelea: 4, ganador: 0, motivo: 'debilitados' });
  assert.equal(v.botonSalir.hidden, true, 'todavía faltan los últimos textos');
  v.salir();
  assert.deepEqual(hecho, []);
  v.mostrarFin();
  assert.equal(v.botonSalir.hidden, false);
  v.salir();
  assert.deepEqual(hecho, ['cerrada']);
  const mirando = abrir('espectador');
  mirando.v.salir();
  assert.deepEqual(mirando.hecho, ['dejar', 'cerrada']);
});
