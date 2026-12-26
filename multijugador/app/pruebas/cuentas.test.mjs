// Pruebas de las cuentas: contraseñas con huella, pases, límites de intentos y el saludo con cuenta en el servidor.
// Usa scrypt con un costo bajo para que sea rápido.  Correr:  node --test pruebas/
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Cuentas, limpiarApariencia } from '../servidor/cuentas.mjs';
import { limpiarPropio } from '../publico/vestuario.js';
import { crearServidor, PROTOCOLO } from '../servidor/servidor.mjs';

const RAPIDO = { N: 1024, r: 8, p: 1 };
const PERSONAJES = new Set(['chico', 'chica', 'p007', 'des', 'papuha']);
const nuevas = (extra = {}) => new Cuentas({ scryptOpciones: RAPIDO, ...extra });
const esPase = (t) => typeof t === 'string' && /^[0-9a-f]{64}$/.test(t);

// ---------------------------------------------------------------- Cuentas (sin red)

test('cuentas: crear, entrar y pase', async () => {
  const c = nuevas();
  const r = await c.crear('Ana', 'clave-segura', { base: 'chica', colores: {} }, '1.1.1.1');
  assert.equal(r.error, undefined);
  assert.ok(esPase(r.token));
  assert.equal(r.cuenta.nombre, 'Ana');
  assert.notEqual(r.cuenta.huella, 'clave-segura');
  assert.ok(!JSON.stringify(r.cuenta).includes('clave-segura'), 'la contraseña no queda en ningún lado');
  assert.ok(!JSON.stringify(r.cuenta).includes(r.token), 'el pase tampoco (solo su huella)');

  assert.equal((await c.crear('ANA', 'otra-clave', null, '1.1.1.2')).codigo, 'cuenta_existe', 'sin importar mayúsculas');
  assert.equal((await c.crear('Beto', '123', null, '1.1.1.3')).codigo, 'contrasena', 'muy corta');
  assert.equal((await c.crear('Beto', 'x'.repeat(65), null, '1.1.1.3')).codigo, 'contrasena', 'muy larga');
  assert.equal((await c.crear('Beto', { $ne: 1 }, null, '1.1.1.3')).codigo, 'contrasena');
  assert.equal((await c.crear('<b>', 'clave-segura', null, '1.1.1.3')).codigo, 'nombre');

  const e = await c.entrar('ana', 'clave-segura', '2.2.2.2');
  assert.equal(e.cuenta, r.cuenta);
  assert.ok(esPase(e.token) && e.token !== r.token);
  const mal = await c.entrar('Ana', 'clave-mala', '2.2.2.3');
  const nadie = await c.entrar('Nadie', 'clave-segura', '2.2.2.4');
  assert.equal(mal.codigo, 'contrasena');
  assert.deepEqual(nadie, mal, 'no se nota si la cuenta existe');
  assert.equal((await c.entrar('Ana', ['clave-segura'], '2.2.2.5')).codigo, 'contrasena');

  assert.equal(c.conPase(r.token, '3.3.3.3').cuenta, r.cuenta);
  assert.equal(c.conPase('0'.repeat(64), '3.3.3.3').codigo, 'pase');
  assert.equal(c.conPase('nada', '3.3.3.3').codigo, 'pase');
  assert.equal(c.conPase({ length: 64 }, '3.3.3.3').codigo, 'pase');
});

test('cuentas: los pases caducan y no se juntan sin límite', async () => {
  const c = nuevas();
  const { cuenta, token } = await c.crear('Ana', 'clave-segura', null, '1.1.1.1');
  cuenta.pases[0].vence = Date.now() - 1;
  assert.equal(c.conPase(token, '1.1.1.1').codigo, 'pase');
  for (let i = 0; i < 9; i++) c.pase(cuenta);
  assert.ok(cuenta.pases.length <= 5);
});

test('cuentas: límite de intentos por cuenta, por IP y de cuentas nuevas', async () => {
  const c = nuevas();
  await c.crear('Ana', 'clave-segura', null, '9.9.9.9');
  const porCuenta = [];
  for (let i = 0; i < 6; i++) porCuenta.push((await c.entrar('Ana', 'mala', `4.4.4.${i}`)).codigo);
  assert.deepEqual(porCuenta, ['contrasena', 'contrasena', 'contrasena', 'contrasena', 'contrasena', 'rapido']);
  assert.equal((await c.entrar('Ana', 'clave-segura', '4.4.4.99')).codigo, 'rapido', 'ni con la buena hasta que pase un rato');

  const porIp = [];
  for (let i = 0; i < 9; i++) porIp.push((await c.entrar(`Otro${i}`, 'mala', '5.5.5.5')).codigo);
  assert.equal(porIp.at(-1), 'rapido');
  assert.equal(porIp.filter((x) => x === 'rapido').length, 1);

  const creadas = [];
  for (let i = 0; i < 4; i++) creadas.push((await c.crear(`Nueva${i}`, 'clave-segura', null, '6.6.6.6')).codigo);
  assert.deepEqual(creadas, [undefined, undefined, undefined, 'rapido']);
});

test('cuentas: se guardan en disco sin contraseñas y se vuelven a leer', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quetzal-cuentas-'));
  const archivo = path.join(dir, 'cuentas', 'cuentas.json');
  try {
    const c = nuevas({ archivo });
    const { token } = await c.crear('Ana', 'clave-segura', { base: 'p007', colores: { 0: '#112233' } }, '1.1.1.1');
    c.cerrar(); // escribe lo pendiente
    const texto = fs.readFileSync(archivo, 'utf8');
    assert.ok(!texto.includes('clave-segura') && !texto.includes(token));
    const otra = nuevas({ archivo });
    assert.equal(otra.cantidad, 1);
    assert.equal((await otra.entrar('Ana', 'clave-segura', '1.1.1.1')).cuenta.apariencia.base, 'p007');
    assert.equal(otra.conPase(token, '1.1.1.1').cuenta.nombre, 'Ana');
    otra.cerrar();
    // un archivo con cuentas rotas: se ignoran las que no tienen sentido
    fs.writeFileSync(archivo, JSON.stringify({ cuentas: { x: { nombre: '<b>', sal: 'a', huella: 'b' }, y: null, z: { nombre: 'Zoe' } } }));
    assert.equal(nuevas({ archivo }).cantidad, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('limpiarApariencia: personaje que exista y colores válidos', () => {
  assert.deepEqual(limpiarApariencia({ base: 'p007', colores: { 0: '#ABCDEF', 1: 'x', 9: '#000000' } }, PERSONAJES), { base: 'p007', colores: { 0: '#abcdef' } });
  assert.equal(limpiarApariencia({ base: 'p999' }, PERSONAJES), null);
  assert.equal(limpiarApariencia({ base: '../x' }, PERSONAJES), null);
  assert.equal(limpiarApariencia('chico', PERSONAJES), null);
  assert.equal(limpiarApariencia(null, PERSONAJES), null);
  assert.deepEqual(limpiarApariencia({ base: 'chico' }, PERSONAJES), { base: 'chico', colores: {} });
});

// ---------------------------------------------------------------- saludo con cuenta en el servidor

function mapaDePrueba() {
  const ancho = 10, alto = 10, celdas = [];
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) celdas.push(x === 0 || y === 0 || x === 9 || y === 9 ? (1 << 4) | 3 : 3);
  return { id: '9.9', nombre: 'Pueblo Prueba', ancho, alto, margen: 8, celdas, puertas: [], inicio: [4, 4] };
}

let s, puerto, cuentas;
before(async () => {
  cuentas = nuevas();
  s = crearServidor({ puerto: 0, host: '127.0.0.1', mapa: mapaDePrueba(), max: 6, personajes: [...PERSONAJES], cuentas, log: () => {} });
  puerto = await s.escuchar();
});
after(() => s.cerrar());

const abiertos = new Set();
afterEach(async () => {
  for (const c of [...abiertos]) { c.ws.close(); await c.cerrado; }
  await new Promise((ok) => setTimeout(ok, 30));
});

async function cliente(p = puerto) {
  const ws = new WebSocket(`ws://127.0.0.1:${p}/ws`);
  const cola = [], esperas = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const w = esperas.shift(); if (w) w(m); else cola.push(m); };
  const cerrado = new Promise((ok) => ws.addEventListener('close', ok));
  await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
  const c = {
    ws, cerrado, cola,
    enviar: (m) => ws.send(JSON.stringify(m)),
    recibir: (ms = 3000) => (cola.length ? Promise.resolve(cola.shift()) : new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error('no llegó ningún mensaje')), ms);
      esperas.push((m) => { clearTimeout(t); ok(m); });
    })),
    async hasta(tipo, ms = 3000) { for (;;) { const m = await this.recibir(ms); if (m.t === tipo) return m; } },
  };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  return c;
}

async function saludar(hola, p) {
  const c = await cliente(p);
  c.enviar({ t: 'hola', v: PROTOCOLO, ...hola });
  const m = await c.recibir();
  return { c, m };
}

test('servidor: /info dice que hay cuentas', async () => {
  const r = await fetch(`http://127.0.0.1:${puerto}/info`);
  const info = await r.json();
  assert.equal(info.cuentas, true);
  assert.ok(info.personajes.includes('des'));
  assert.ok(info.personajes.includes('papuha'));
});

test('servidor: crear cuenta, volver con el pase y cambiar de personaje', async () => {
  const ap = { base: 'p007', colores: { 0: '#112233', 3: '#ABCDEF' } };
  const { c, m } = await saludar({ modo: 'crear', nombre: 'Lia', contrasena: 'secreto1', apariencia: ap });
  assert.equal(m.t, 'bienvenida');
  assert.equal(m.cuenta.nombre, 'Lia');
  assert.ok(esPase(m.cuenta.pase));
  assert.deepEqual(m.apariencia, { base: 'p007', colores: { 0: '#112233', 3: '#abcdef' } });
  const pase = m.cuenta.pase;
  c.ws.close(); await c.cerrado;

  // con el pase: entra con lo guardado, y el pase no se vuelve a mandar
  const { c: c2, m: m2 } = await saludar({ modo: 'pase', pase, nombre: 'Cualquiera', apariencia: { base: 'chico' } });
  assert.equal(m2.t, 'bienvenida');
  assert.equal(m2.cuenta.nombre, 'Lia');
  assert.equal(m2.cuenta.pase, undefined);
  assert.equal(m2.apariencia.base, 'p007', 'sin cambiar: true no se toca lo guardado');
  c2.ws.close(); await c2.cerrado;

  // cambiar: true guarda el personaje nuevo, y los demás lo ven con sus colores
  const { c: otro } = await saludar({ nombre: 'Mirón' });
  const { c: activa, m: m3 } = await saludar({ modo: 'pase', pase, apariencia: { base: 'chica', colores: { 1: '#00ff00' } }, cambiar: true });
  assert.deepEqual(m3.apariencia, { base: 'chica', colores: { 1: '#00ff00' } });
  const entra = await otro.hasta('entra');
  assert.equal(entra.jugador.personaje, 'chica');
  assert.deepEqual(entra.jugador.colores, { 1: '#00ff00' });
  assert.equal(cuentas.lista.get('lia').apariencia.base, 'chica');
  activa.ws.close(); await activa.cerrado;
  const des = { base: 'des', colores: { 2: '#bb2277' } };
  const cambio = await saludar({ modo: 'pase', pase, apariencia: des, cambiar: true });
  assert.deepEqual(cambio.m.apariencia, des);
  const vista = (await otro.hasta('entra')).jugador;
  assert.equal(vista.personaje, 'des');
  assert.deepEqual(vista.colores, des.colores);
  cambio.c.ws.close(); await cambio.c.cerrado;
  const vuelta = await saludar({ modo: 'pase', pase });
  assert.deepEqual(vuelta.m.apariencia, des);
});

test('servidor: Papuha conserva su apariencia al volver y los demás jugadores la ven', async () => {
  const temporal = crearServidor({ puerto: 0, host: '127.0.0.1', mapa: mapaDePrueba(), personajes: [...PERSONAJES], cuentas: nuevas(), log: () => {} });
  const p = await temporal.escuchar();
  try {
    const apariencia = { base: 'papuha', colores: { 3: '#008855' } };
    const { c, m } = await saludar({ modo: 'crear', nombre: 'Prueba', contrasena: 'secreto1', apariencia }, p);
    assert.deepEqual(m.apariencia, apariencia);
    c.ws.close(); await c.cerrado;
    const { c: otro } = await saludar({ nombre: 'Rival' }, p);
    const vuelta = await saludar({ modo: 'pase', pase: m.cuenta.pase }, p);
    assert.deepEqual(vuelta.m.apariencia, apariencia);
    const vista = (await otro.hasta('entra')).jugador;
    assert.equal(vista.personaje, apariencia.base);
    assert.deepEqual(vista.colores, apariencia.colores);
  } finally {
    await temporal.cerrar();
  }
});

// (cada IP crea 3 cuentas seguidas como mucho: estas pruebas crean justo 3)
test('servidor: errores al entrar con cuenta', async () => {
  await saludar({ modo: 'crear', nombre: 'Rosa', contrasena: 'secreto1' }).then(({ c }) => { c.ws.close(); return c.cerrado; });
  const casos = [
    [{ modo: 'entrar', nombre: 'Rosa', contrasena: 'malísima' }, 'contrasena'],
    [{ modo: 'crear', nombre: 'rosa', contrasena: 'secreto1' }, 'cuenta_existe'],
    [{ modo: 'pase', pase: 'f'.repeat(64) }, 'pase'],
    [{ modo: 'pase', pase: { $gt: '' } }, 'pase'],
    [{ nombre: 'ROSA' }, 'nombre_cuenta'], // de invitado no se puede usar el nombre de una cuenta
    [{ modo: 'admin', nombre: 'Rosa' }, 'mensaje_malo'],
  ];
  for (const [hola, codigo] of casos) {
    const { c, m } = await saludar(hola);
    assert.equal(m.t, 'error', JSON.stringify(hola));
    assert.equal(m.codigo, codigo, JSON.stringify(hola));
    assert.equal(m.fatal, true);
    await c.cerrado;
  }
});

test('servidor: la misma cuenta desde otra ventana reemplaza a la anterior', async () => {
  const { c, m } = await saludar({ modo: 'crear', nombre: 'Doble', contrasena: 'secreto1' });
  const { m: m2 } = await saludar({ modo: 'pase', pase: m.cuenta.pase });
  assert.equal(m2.t, 'bienvenida');
  const aviso = await c.hasta('error');
  assert.equal(aviso.codigo, 'reemplazado');
  await c.cerrado;
});

test('servidor: personaje propio por capas (y los demás lo ven igual)', async () => {
  const { c: otro } = await saludar({ nombre: 'Vecina' });
  const pedido = { base: 'propio', partes: { pelo: 3, arriba: 9, gorro: 2 }, colores: { pelo: '#FF0000', ojos: 'azul' } };
  const { m } = await saludar({ nombre: 'Disena', apariencia: pedido });
  assert.equal(m.t, 'bienvenida');
  assert.deepEqual(m.apariencia, limpiarPropio(pedido));
  assert.equal(m.apariencia.partes.arriba, 0, 'una opción que no existe queda en la primera');
  const entra = await otro.hasta('entra');
  assert.equal(entra.jugador.personaje, 'propio');
  assert.deepEqual(entra.jugador.partes, m.apariencia.partes);
  assert.deepEqual(entra.jugador.colores, m.apariencia.colores);
});

test('servidor sin cuentas: solo invitados', async () => {
  const solo = crearServidor({ puerto: 0, host: '127.0.0.1', mapa: mapaDePrueba(), personajes: [...PERSONAJES], log: () => {} });
  const p = await solo.escuchar();
  try {
    const { m } = await saludar({ modo: 'crear', nombre: 'Ana', contrasena: 'secreto1' }, p);
    assert.equal(m.codigo, 'sin_cuentas');
    const { m: m2 } = await saludar({ nombre: 'Ana', apariencia: { base: 'p007', colores: { 2: '#123456' } } }, p);
    assert.equal(m2.t, 'bienvenida');
    assert.equal(m2.cuenta, null);
    assert.deepEqual(m2.apariencia, { base: 'p007', colores: { 2: '#123456' } });
  } finally {
    for (const c of [...abiertos]) { c.ws.close(); await c.cerrado; }
    solo.cerrar();
  }
});

test('actualizar cuenta exige contraseña, invalida sesiones y conserva el progreso al reiniciar', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'quetzal-login-'));
  const archivo = path.join(dir,'prueba.json'), c = nuevas({ archivo });
  t.after(() => { c.cerrar(); fs.rmSync(dir,{recursive:true,force:true}); });
  const {cuenta,token} = await c.crear('Ana','secreto1',{},'uno');
  cuenta.region = 'hoenn';
  cuenta.proyectos = {hoenn:{medallas:['piedra']}};
  const otra = (await c.crear('Juan','secreto2',{},'dos')).cuenta;
  otra.amigos = ['Ana']; otra.solicitudes = ['Ana'];
  const oferta = { de:'ana', nombre:'Ana' };
  const mercado = {ofertas:new Map([[1,oferta]]),guardarEnCuentas(){}};
  const datos = {nombre:'Ana',contrasena:'secreto1',nuevoNombre:'Nina',nuevaClave:'secreto3'};
  const actualizar = (campos,ocupado=false) => c.actualizar({...datos,...campos},'uno',()=>ocupado,mercado);
  assert.equal((await actualizar({contrasena:'mala'})).codigo,'contrasena');
  assert.ok((await actualizar({nuevoNombre:'JUAN'})).error);
  assert.ok((await actualizar({},true)).error);
  assert.equal(c.conPase(token,'dos').cuenta,cuenta);
  assert.equal((await actualizar({})).nombre,'Nina');
  c.cerrar();
  const rec = nuevas({archivo});
  assert.equal(rec.cuenta('Ana'),null);
  assert.equal(rec.conPase(token,'tres').codigo,'pase');
  assert.equal((await rec.entrar('Nina','secreto1','tres')).codigo,'contrasena');
  const nueva = (await rec.entrar('Nina','secreto3','tres')).cuenta;
  assert.deepEqual(nueva.proyectos,cuenta.proyectos);
  assert.equal(nueva.region,'hoenn');
  assert.equal(nueva.origen,'Ana');
  assert.deepEqual(rec.cuenta('Juan').amigos,['Nina']);
  assert.deepEqual(rec.cuenta('Juan').solicitudes,['Nina']);
  assert.equal(oferta.nombre,'Nina');
  assert.equal((await rec.crear('Ana','secreto4',{},'cuatro')).codigo,'cuenta_existe');
  rec.cerrar();
});

test('cambio de usuario o contraseña por separado y reversión al fallar la escritura', async () => {
  const c = nuevas(), {cuenta} = await c.crear('Luz','secreto1',{},'uno');
  const mercado = {ofertas:new Map(),guardarEnCuentas(){}};
  const editar = (n,pass,nuevoNombre,nuevaClave) => c.actualizar({nombre:n,contrasena:pass,nuevoNombre,nuevaClave},'ip',()=>false,mercado);
  assert.equal((await editar('Luz','secreto1','Sol','')).nombre,'Sol');
  assert.equal((await editar('Sol','secreto1','','secreto2')).nombre,'Sol');
  c.escribir = () => { throw Error('disco'); };
  await assert.rejects(editar('Sol','secreto2','Luna',''),/disco/);
  assert.equal(c.cuenta('Sol'),cuenta);
  assert.equal(c.cuenta('Luna'),null);
});
