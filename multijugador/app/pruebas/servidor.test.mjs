// Pruebas del servidor con un mapa inventado (no necesita la ROM).  Correr:  node --test pruebas/
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { crearServidor, PROTOCOLO } from '../servidor/servidor.mjs';
import { prepararMapa, puedePisar, limpiarNombre, limpiarTexto, DIRECCIONES } from '../publico/reglas.js';

// 10x10: paredes alrededor, suelo elevación 3, agua (elevación 1) en (5,5), puerta en (2,2)
function mapaDePrueba() {
  const ancho = 10, alto = 10, celdas = [];
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    if (x === 0 || y === 0 || x === 9 || y === 9) celdas.push((1 << 4) | 3);
    else if (x === 5 && y === 5) celdas.push(1);
    else celdas.push(3);
  }
  return { id: '9.9', nombre: 'Pueblo Prueba', ancho, alto, margen: 8, celdas, puertas: [[2, 2]], inicio: [4, 4] };
}

let s, puerto;
const CLAVE = 'secreto';
before(async () => {
  s = crearServidor({ puerto: 0, host: '127.0.0.1', mapa: mapaDePrueba(), clave: CLAVE, max: 4, personajes: ['chico', 'chica', 'p007'], log: () => {} });
  puerto = await s.escuchar();
});
after(() => s.cerrar());

// Cada prueba deja el servidor vacío aunque falle
const abiertos = new Set();
afterEach(async () => {
  for (const c of [...abiertos]) { c.ws.close(); await c.cerrado; }
  await new Promise((ok) => setTimeout(ok, 30));
});

const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function cliente() {
  const ws = new WebSocket(`ws://127.0.0.1:${puerto}/ws`);
  const cola = [], esperas = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    const w = esperas.shift();
    if (w) w(m); else cola.push(m);
  };
  const cerrado = new Promise((ok) => ws.addEventListener('close', (e) => ok(e)));
  await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
  const c = {
    ws,
    cerrado,
    cola,
    enviar: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)),
    recibir: (ms = 1500) => (cola.length ? Promise.resolve(cola.shift()) : new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error('no llegó ningún mensaje')), ms);
      esperas.push((m) => { clearTimeout(t); ok(m); });
    })),
    // espera hasta un mensaje de cierto tipo (descarta los demás)
    async hasta(tipo, ms = 1500) {
      for (;;) { const m = await this.recibir(ms); if (m.t === tipo) return m; }
    },
  };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  return c;
}

async function entrar(nombre, extra = {}) {
  const c = await cliente();
  c.enviar({ t: 'hola', v: PROTOCOLO, nombre, clave: CLAVE, personaje: 'chica', ...extra });
  c.yo = await c.hasta('bienvenida');
  return c;
}

async function salir(...cs) {
  for (const c of cs) { c.ws.close(); await c.cerrado; }
  await esperar(30);
}

async function nada(c, ms = 150) {
  await esperar(ms);
  assert.equal(c.cola.length, 0, `llegó algo inesperado: ${JSON.stringify(c.cola)}`);
}

function vecinoPisable(c, mapa = prepararMapa(mapaDePrueba())) {
  for (const d of [1, 2, 3, 4]) {
    const [dx, dy] = DIRECCIONES[d];
    const x = c.yo.x + dx, y = c.yo.y + dy;
    if (puedePisar(mapa, x, y, 3)) return { x, y, dir: d };
  }
  throw new Error('sin vecino pisable');
}

function pedirCrudo(ruta, opciones = {}) {
  return new Promise((ok, mal) => {
    const req = http.request({ host: '127.0.0.1', port: puerto, path: ruta, ...opciones }, (res) => {
      let cuerpo = '';
      res.on('data', (d) => { cuerpo += d; });
      res.on('end', () => ok({ estado: res.statusCode, cab: res.headers, cuerpo }));
    });
    req.on('upgrade', (res, socket) => { socket.destroy(); ok({ estado: 101 }); });
    req.on('error', mal);
    req.end();
  });
}

function pedirBytes(ruta, opciones = {}) {
  return new Promise((ok, mal) => {
    const req = http.request({ host: '127.0.0.1', port: puerto, path: ruta, ...opciones }, (res) => {
      const partes = [];
      res.on('data', (d) => partes.push(d));
      res.on('end', () => ok({ estado: res.statusCode, cab: res.headers, cuerpo: Buffer.concat(partes) }));
    });
    req.on('error', mal);
    req.end();
  });
}

// ------------------------------------------------------------ reglas compartidas

test('limpiarTexto quita controles, bidi e invisibles y corta por largo', () => {
  assert.equal(limpiarTexto('ho\u0000la‮ mun​do\n\n!', 50), 'hola mundo !');
  assert.equal(limpiarTexto('uno\tdos\r\ntres', 50), 'uno dos tres');
  assert.equal(limpiarTexto('a'.repeat(300), 120).length, 120);
  assert.equal([...limpiarTexto('😀'.repeat(200), 120)].length, 120);
  assert.equal(limpiarTexto(42, 10), '');
  assert.equal(limpiarTexto('¡hola, ñandú! ¿qué tal?', 50), '¡hola, ñandú! ¿qué tal?');
});

test('limpiarNombre acepta letras con tildes y rechaza símbolos', () => {
  assert.equal(limpiarNombre('  Ñandú_2 '), 'Ñandú_2');
  assert.equal(limpiarNombre('Ash‮\u0000'), 'Ash');
  for (const malo of ['<script>', '😀', '', '   ', '-guion', 'Ana<']) assert.equal(limpiarNombre(malo), '', malo);
  // primero se corta a 16 y luego se valida: lo que sobra no importa
  assert.equal(limpiarNombre('a'.repeat(40) + '<'), 'a'.repeat(16));
});

// ------------------------------------------------------------ HTTP

test('sirve la página con cabeceras de seguridad', async () => {
  const r = await pedirCrudo('/');
  assert.equal(r.estado, 200);
  assert.match(r.cab['content-type'], /text\/html/);
  assert.match(r.cab['content-security-policy'], /script-src 'self'/);
  assert.equal(r.cab['x-content-type-options'], 'nosniff');
  assert.equal((await pedirCrudo('/reglas.js')).estado, 200);
});

test('archivos grandes: gzip si el navegador lo acepta, ETag y 304 si no cambiaron', async () => {
  const ruta = '/animacion.js'; // más de 32 KB
  const original = fs.readFileSync(new URL('../publico/animacion.js', import.meta.url));
  const comprimido = await pedirBytes(ruta, { headers: { 'Accept-Encoding': 'gzip, deflate' } });
  assert.equal(comprimido.estado, 200);
  assert.equal(comprimido.cab['content-encoding'], 'gzip');
  assert.ok(comprimido.cuerpo.length < original.length);
  assert.deepEqual(zlib.gunzipSync(comprimido.cuerpo), original);
  const etiqueta = comprimido.cab.etag;
  assert.ok(etiqueta);
  const igual = await pedirBytes(ruta, { headers: { 'If-None-Match': etiqueta } });
  assert.equal(igual.estado, 304);
  assert.equal(igual.cuerpo.length, 0);
  const plano = await pedirBytes(ruta);
  assert.equal(plano.cab['content-encoding'], undefined);
  assert.deepEqual(plano.cuerpo, original);
  // los chicos van sin comprimir
  assert.equal((await pedirBytes('/reglas.js', { headers: { 'Accept-Encoding': 'gzip' } })).cab['content-encoding'], undefined);
});

test('los gritos (.pcm de datos/audio/gritos) se sirven tal cual', { skip: !fs.existsSync(new URL('../datos/audio/gritos.json', import.meta.url)) }, async () => {
  const { de } = JSON.parse(fs.readFileSync(new URL('../datos/audio/gritos.json', import.meta.url), 'utf8'));
  const sp = de.find((v) => v > 0);
  const original = fs.readFileSync(new URL(`../datos/audio/gritos/${sp}.pcm`, import.meta.url));
  const r = await pedirBytes(`/datos/audio/gritos/${sp}.pcm`);
  assert.equal(r.estado, 200);
  assert.equal(r.cab['content-type'], 'application/octet-stream');
  assert.deepEqual(r.cuerpo, original);
});

test('/info dice el mapa y que hay contraseña (sin revelarla)', async () => {
  const r = await pedirCrudo('/info');
  const info = JSON.parse(r.cuerpo);
  assert.equal(info.mapa, '9.9');
  assert.equal(info.clave, true);
  assert.ok(!r.cuerpo.includes(CLAVE));
});

test('no deja salir de las carpetas públicas', async () => {
  for (const ruta of [
    '/../servidor/servidor.mjs', '/%2e%2e/servidor/servidor.mjs', '/datos/../../package.json',
    '/datos/..%2f..%2fpackage.json', '/..%5c..%5cpackage.json', '/datos/%2e%2e/servidor/ws.mjs',
    '/servidor/servidor.mjs', '/juego.js%00.png', '/%E0%A4%A',
  ]) {
    const r = await pedirCrudo(ruta);
    assert.ok([400, 404].includes(r.estado), `${ruta} -> ${r.estado}`);
  }
  assert.equal((await pedirCrudo('/', { method: 'POST' })).estado, 405);
});

test('rechaza WebSocket desde otra página (Origin distinto)', async () => {
  const cab = {
    Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13',
    'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
  };
  const malo = await pedirCrudo('/ws', { headers: { ...cab, Origin: 'http://pagina-mala.com' } });
  assert.equal(malo.estado, 403);
  const bueno = await pedirCrudo('/ws', { headers: { ...cab, Origin: `http://127.0.0.1:${puerto}` } });
  assert.equal(bueno.estado, 101);
  const otraRuta = await pedirCrudo('/otra', { headers: cab }).catch(() => ({ estado: 'cortado' }));
  assert.equal(otraRuta.estado, 'cortado');
});

// ------------------------------------------------------------ entrada

test('contraseña incorrecta o versión vieja: error y desconecta', async () => {
  for (const [hola, codigo] of [
    [{ t: 'hola', v: PROTOCOLO, nombre: 'Ana', clave: 'mal' }, 'clave'],
    [{ t: 'hola', v: PROTOCOLO, nombre: 'Ana' }, 'clave'],
    [{ t: 'hola', v: PROTOCOLO, nombre: 'Ana', clave: { $ne: 1 } }, 'clave'],
    [{ t: 'hola', v: 0, nombre: 'Ana', clave: CLAVE }, 'version'],
    [{ t: 'hola', v: PROTOCOLO, nombre: '<b>', clave: CLAVE }, 'nombre'],
  ]) {
    const c = await cliente();
    c.enviar(hola);
    const m = await c.recibir();
    assert.equal(m.t, 'error');
    assert.equal(m.codigo, codigo);
    assert.equal(m.fatal, true);
    await c.cerrado;
  }
});

test('antes de saludar no acepta nada; JSON roto no desconecta', async () => {
  const c = await cliente();
  c.enviar({ t: 'paso', x: 1, y: 1, dir: 1 });
  assert.equal((await c.recibir()).codigo, 'primero_hola');
  for (const basura of ['{', 'null', '[]', '"hola"', '{"t":5}', '{"__proto__":{"t":"hola"}}']) {
    c.enviar(basura);
    assert.equal((await c.recibir()).t, 'error', basura);
  }
  c.enviar({ t: 'hola', v: PROTOCOLO, nombre: 'Basura', clave: CLAVE });
  assert.equal((await c.hasta('bienvenida')).t, 'bienvenida');
  await salir(c);
});

test('dos jugadores se ven: bienvenida con la lista y aviso de entrada', async () => {
  const a = await entrar('Ana');
  assert.deepEqual(a.yo.jugadores, []);
  assert.equal(a.yo.mapa, '9.9');
  const b = await entrar('Beto');
  assert.equal(b.yo.jugadores.length, 1);
  assert.equal(b.yo.jugadores[0].nombre, 'Ana');
  assert.equal(b.yo.jugadores[0].personaje, 'chica');
  const e = await a.hasta('entra');
  assert.equal(e.jugador.nombre, 'Beto');
  assert.deepEqual(Object.keys(e.jugador).sort(), ['colores', 'dir', 'id', 'mapa', 'nombre', 'pelea', 'personaje', 'x', 'y']); // nada de IP ni datos internos
  await salir(b);
  const s2 = await a.hasta('sale');
  assert.equal(s2.id, b.yo.id);
  await salir(a);
});

test('personaje: solo los de la lista del servidor; lo demás cae al inicial', async () => {
  const a = await entrar('Pepe', { personaje: 'p007' });
  const b = await entrar('Rita', { personaje: 'p999' });
  const c = await entrar('Tito', { personaje: '../../etc' });
  const d = await entrar('Uma', { personaje: { id: 'chica' } });
  const lista = Object.fromEntries(d.yo.jugadores.map((j) => [j.nombre, j.personaje]));
  assert.deepEqual(lista, { Pepe: 'p007', Rita: 'chico', Tito: 'chico' });
  const e = await a.hasta('entra');
  assert.equal(e.jugador.personaje, 'chico');
  await salir(a, b, c, d);
});

test('apariciones caen en casillas pisables', async () => {
  const mapa = prepararMapa(mapaDePrueba());
  for (let i = 0; i < 6; i++) {
    const c = await entrar(`Ap${i}`);
    assert.ok(puedePisar(mapa, c.yo.x, c.yo.y, 3), `${c.yo.x},${c.yo.y}`);
    await salir(c);
  }
});

// ------------------------------------------------------------ movimiento

test('un paso válido se difunde; uno tramposo se corrige y no se difunde', async () => {
  const a = await entrar('Mira');
  const b = await entrar('Mueve');
  await a.hasta('entra');
  const v = vecinoPisable(b);
  b.enviar({ t: 'paso', ...v, correr: true });
  const p = await a.hasta('paso');
  assert.deepEqual(p, { t: 'paso', id: b.yo.id, x: v.x, y: v.y, dir: v.dir, correr: true });
  b.yo.x = v.x; b.yo.y = v.y;

  const malos = [
    { x: b.yo.x + 2, y: b.yo.y, dir: 4 }, // dos casillas
    { x: b.yo.x + 1, y: b.yo.y, dir: 1 }, // dirección no coincide
    { x: 0, y: 0, dir: 3 }, // pared lejana
    { x: 5.5, y: 3, dir: 1 }, // no entero
    { x: '3', y: 3, dir: 1 }, // texto
    { x: 3, y: 3, dir: 5 }, // dirección inválida
    { x: 3, y: 3, dir: 1, correr: 'si' },
    { x: 1e9, y: 3, dir: 1 },
  ];
  for (const m of malos) {
    b.enviar({ t: 'paso', ...m });
    const r = await b.recibir();
    assert.ok(r.t === 'corrige' || r.t === 'error', JSON.stringify(m));
    if (r.t === 'corrige') assert.deepEqual([r.x, r.y], [b.yo.x, b.yo.y]);
  }
  await nada(a);
  await salir(a, b);
});

test('paredes, agua (otra elevación) y puertas no se pisan', async () => {
  const c = await entrar('Choca');
  // forzamos la posición del jugador en el servidor para probar casillas concretas
  const j = s.juego.jugadores.get(c.yo.id);
  const probar = async (x0, y0, dir) => {
    Object.assign(j, { x: x0, y: y0, elev: 3 });
    const [dx, dy] = DIRECCIONES[dir];
    c.enviar({ t: 'paso', x: x0 + dx, y: y0 + dy, dir });
    return c.recibir();
  };
  assert.equal((await probar(1, 4, 3)).t, 'corrige'); // pared en x=0
  assert.equal((await probar(5, 4, 1)).t, 'corrige'); // agua en (5,5)
  assert.equal((await probar(2, 3, 2)).t, 'corrige'); // puerta en (2,2)
  // suelo normal: no responde nada y el servidor lo mueve
  Object.assign(j, { x: 4, y: 4, elev: 3 });
  c.enviar({ t: 'paso', x: 5, y: 4, dir: 4 });
  await nada(c);
  assert.deepEqual([j.x, j.y], [5, 4]);
  await salir(c);
});

test('girar en el lugar se difunde como "gira"', async () => {
  const a = await entrar('Ve');
  const b = await entrar('Gira');
  await a.hasta('entra');
  const dir = b.yo.dir === 2 ? 3 : 2;
  b.enviar({ t: 'paso', x: b.yo.x, y: b.yo.y, dir });
  assert.deepEqual(await a.hasta('gira'), { t: 'gira', id: b.yo.id, dir });
  await salir(a, b);
});

test('no se puede ir más rápido que corriendo', async () => {
  const obs = await entrar('Mira2');
  const c = await entrar('Flash');
  await obs.hasta('entra');
  const v = vecinoPisable(c);
  const vuelta = { x: c.yo.x, y: c.yo.y, dir: [0, 2, 1, 4, 3][v.dir] };
  for (let i = 0; i < 30; i++) c.enviar({ t: 'paso', ...(i % 2 ? vuelta : v) });
  await esperar(200);
  const aceptados = obs.cola.filter((m) => m.t === 'paso').length;
  assert.ok(aceptados >= 8 && aceptados <= 9, `${aceptados} pasos aceptados de golpe`);
  assert.ok(c.cola.some((m) => m.t === 'corrige'));
  await salir(c, obs);
});

// ------------------------------------------------------------ chat y abuso

test('chat limpio llega a todos (también a quien lo manda)', async () => {
  const a = await entrar('Habla');
  const b = await entrar('Oye');
  await a.hasta('entra');
  a.enviar({ t: 'chat', texto: '  <img src=x onerror=alert(1)>\u0000‮ hola\n' + 'x'.repeat(300) });
  const mb = await b.hasta('chat');
  const ma = await a.hasta('chat');
  assert.deepEqual(ma, mb);
  assert.equal(mb.nombre, 'Habla');
  assert.ok(mb.texto.startsWith('<img src=x onerror=alert(1)> hola x'));
  assert.ok([...mb.texto].length <= 120);
  assert.ok(!/[\u0000-\u001F‮]/.test(mb.texto));
  a.enviar({ t: 'chat', texto: '\u0000​   ' });
  a.enviar({ t: 'chat', texto: ['no', 'es', 'texto'] });
  await nada(b);
  await salir(a, b);
});

test('chat demasiado seguido avisa sin desconectar', async () => {
  const c = await entrar('Spam');
  for (let i = 0; i < 10; i++) c.enviar({ t: 'chat', texto: `msg ${i}` });
  await esperar(200);
  assert.ok(c.cola.some((m) => m.codigo === 'chat_rapido'));
  assert.ok(c.cola.filter((m) => m.t === 'chat').length <= 4);
  assert.equal(c.ws.readyState, WebSocket.OPEN);
  await salir(c);
});

test('mensaje enorme o binario cierra la conexión', async () => {
  const c = await entrar('Enorme');
  c.enviar(JSON.stringify({ t: 'chat', texto: 'x'.repeat(5000) }));
  assert.equal((await c.cerrado).code, 1009);
  const d = await entrar('Binario');
  d.ws.send(new Uint8Array([1, 2, 3]));
  assert.equal((await d.cerrado).code, 1003);
  await esperar(30);
  assert.equal(s.juego.jugadores.size, 0);
});

test('mismo nombre desde la misma IP reemplaza la sesión vieja', async () => {
  const viejo = await entrar('Repetido');
  const otro = await entrar('Testigo');
  const nuevo = await entrar('repetido');
  const aviso = await viejo.hasta('error');
  assert.equal(aviso.codigo, 'reemplazado');
  await viejo.cerrado;
  assert.equal((await otro.hasta('sale')).id, viejo.yo.id);
  assert.equal((await otro.hasta('entra')).jugador.id, nuevo.yo.id);
  await salir(nuevo, otro);
});

test('servidor lleno', async () => {
  const cs = [];
  for (let i = 0; i < 4; i++) cs.push(await entrar(`Lleno${i}`));
  const extra = await cliente();
  extra.enviar({ t: 'hola', v: PROTOCOLO, nombre: 'Sobra', clave: CLAVE });
  assert.equal((await extra.hasta('error')).codigo, 'lleno');
  await extra.cerrado;
  await salir(...cs);
});
