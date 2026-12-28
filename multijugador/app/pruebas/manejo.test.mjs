// Cómo se maneja el juego del navegador de verdad (con una pantalla de mentiras): las teclas van a la pelea, la tienda y la
// mochila igual con WASD que con las flechas, peleando no se camina, y en el agua, en BICI o de POKéMON se te ve como toca.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { validarEquipo, curvaDe } from '../servidor/combate/pokemon.mjs';
import { pasoPosible, DIRECCIONES } from '../publico/reglas.js';
import { expParaNivel } from '../publico/crecimiento.js';
import { sin, s, historia, prender, apagar, entrar, disparar, tecla, cuenta } from './navegadorFalso.mjs';

let n, q;
const FLECHA = [null, 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'];
before(async () => {
  if (sin) return;
  await prender('hoenn');
  n = await entrar();
  await n.jugar(n.libre, 'terminar la mudanza', 6000);
  q = globalThis.quetzal;
  const { datos } = historia, especie = datos.especies.findIndex((e) => e?.n === 'Rayquaza');
  n.j.equipo = validarEquipo(datos, [{ especie, nivel: 80, exp: expParaNivel(curvaDe(datos.especie(especie)), 80), habilidad: 0, objeto: 0, tera: 0, naturaleza: 0,
    movimientos: ['Flamethrower', 'Earthquake', 'Dragon Claw', 'Crunch'].map((m) => datos.idMov(m)), ivs: Array(6).fill(31), evs: Array(6).fill(0) }]).equipo;
});
after(apagar);

const apretar = (code) => disparar('window', 'keydown', { code, key: code }), soltar = (code) => disparar('window', 'keyup', { code, key: code });
const toca = (code) => { apretar(code); soltar(code); };
async function llevar(mapa, x, y, dir) {
  n.j.cineViaje = true;
  assert.ok(s.juego.teletransportar(n.j, mapa, x, y, dir), mapa);
  await n.jugar(() => n.libre() && n.estado.mundo.mapa.id === mapa && n.estado.yo.x === x && n.estado.yo.y === y, `llegar a ${mapa}`, 1500);
  n.j.cineViaje = false;
}
// Una casilla del mapa de donde se pueden dar `pasos` pasos seguidos hacia una dirección (por agua o por tierra), sin nadie
function carril(id, surf, pasos = 4) {
  const m = s.juego.mapas.get(id);
  for (let y = 1; y < m.alto - 1; y++) for (let x = 1; x < m.ancho - 1; x++) for (const dir of [1, 2, 3, 4]) {
    let e = { x, y, elev: m.celdas[y * m.ancho + x] & 15, surf };
    if (surf !== (e.elev === 1)) continue;
    for (let k = 0; k < pasos && e; k++) {
      const [dx, dy] = DIRECCIONES[dir], r = pasoPosible(m, e.x, e.y, e.x + dx, e.y + dy, dir, e, { surf });
      e = r && !r.salto && r.surf === surf && !s.juego.npcs.en(m, r.x, r.y, n.j) ? r : null;
    }
    if (e) return { x, y, dir };
  }
  return assert.fail(`${id}: no hay por dónde`);
}
// Lo que se dibuja en un cuadro: [archivo o 'atlas', columna]
function dibujado() {
  const vistos = [];
  cuenta.alDibujar = (img, a) => { if (img === n.estado.atlas) vistos.push('atlas'); else if (/seguidores/.test(img?.url)) vistos.push(`${img.url.split('/').pop()} ${Math.round(a[1] / Math.floor(img.width / 6))}`); };
  try { n.cuadros(1); } finally { delete cuenta.alDibujar; }
  return vistos;
}

test('Jefe Papu se ve con el personaje Papuha en la sala de Máximo', { skip: sin }, async () => {
  await llevar('24.10', 9, 9, 2);
  const papu = n.estado.mundo.npcs.find(p => p?.n.actor === 'jefe-papu');
  assert.deepEqual([papu.x, papu.y, papu.personaje, papu.nombre], [9, 8, 'papuha', 'Jefe Papu']);
  assert.ok(!n.estado.historia.ocultos.has(papu.n.actor));
  n.cuadros(2);
  tecla('KeyZ');
  await n.jugar(() => n.estado.dialogo || n.estado.colaDialogos.length, 'hablar con Papu', 200);
  await n.jugar(n.libre, 'cerrar el diálogo de las medallas');
});

test('el botón A abre EXCAVAR y el montículo desaparece al confirmar', { skip: sin }, async () => {
  const ruta = '0.16', m = s.juego.mapas.get(ruta);
  await llevar(ruta, ...m.inicio, 1);
  const [[x, y]] = n.estado.excavacion.puntos;
  const dir = [1, 2, 3, 4].find(d => {
    const [dx, dy] = DIRECCIONES[d], k = (y - dy) * m.ancho + x - dx;
    return m.celdas[k] === m.celdas[y * m.ancho + x] && !s.juego.npcs.en(m, x - dx, y - dy, n.j);
  });
  const [dx, dy] = DIRECCIONES[dir];
  await llevar(ruta, x - dx, y - dy, dir);
  const mt = s.juego.mochila.mtDe('Dig');
  n.j.mochila.set(mt, 1);
  const cantidad = () => [...n.j.mochila.values()].reduce((a, b) => a + b, 0);
  const antes = cantidad();
  tecla('KeyZ');
  await n.jugar(() => n.libre() && !n.estado.excavacion.puntos.length, 'excavar en la Ruta 101', 1200);
  assert.equal(cantidad(), antes + 1);
  assert.equal(n.j.mochila.get(mt), 1);
});

test('en tu pelea mueven WASD y las flechas, también si tocaste el mapa, y no caminas', { skip: sin, timeout: 60000 }, async () => {
  const { j, jugar } = n, ruta = '0.16';
  const { x, y, dir } = carril(ruta, false);
  await llevar(ruta, x, y, dir);
  s.juego.peleas.empezarSalvaje(j, s.juego.mapas.get(ruta).encuentros);
  await jugar(() => q.ventana.menu?.modo === 'accion', 'que toque elegir', 3000);
  const cursor = () => q.ventana.menu.cursor;
  for (const [der, izq, abajo, arriba] of [['KeyD', 'KeyA', 'KeyS', 'KeyW'], ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp']]) {
    for (const foco of [q.ventana.raiz, null]) { // con la pelea delante, y después de tocar el mapa
      q.ventanas.foco = foco;
      const va = [cursor()];
      for (const t of [der, abajo, izq, arriba]) { tecla(t); va.push(cursor()); }
      assert.deepEqual(va, [0, 1, 3, 2, 0], `${der} ${foco ? 'con' : 'sin'} la pelea delante`);
    }
  }
  q.ventanas.foco = null;
  apretar(FLECHA[dir]);
  n.cuadros(80);
  soltar(FLECHA[dir]);
  assert.deepEqual([n.estado.yo.x, n.estado.yo.y, j.x, j.y], [x, y, x, y]);
  q.ventana.menu.cursor = 0; // LUCHAR (la tecla de caminar movió el cursor)
  await jugar(() => { if (q.ventana.abierta) { q.ventanas.foco = q.ventana.raiz; tecla('KeyZ'); } return n.libre() && !q.ventana.abierta; }, 'acabar la pelea', 9000);
});

test('en la mochila y en la tienda mueven WASD y las flechas sin que camines; al tocar el mapa, caminas', { skip: sin, timeout: 60000 }, async () => {
  const { j, jugar } = n, { x, y, dir } = carril('0.16', false);
  await llevar('0.16', x, y, dir);
  for (const cual of ['mochila', 'tienda']) {
    if (cual === 'mochila') q.menus.abrir('mochila');
    else { q.menus.cerrar('mochila'); q.menus.abrirTienda({ nombre: 'TIENDA', venta: [[1, 100], [2, 200], [3, 300]] }); }
    const pantalla = cual === 'mochila' ? q.menus.pantallaMochila : q.menus.tienda;
    if (cual === 'mochila') pantalla.lista = () => [1, 2, 3].map((id) => ({ id, n: 1 }));
    pantalla.cursor = 0;
    const va = [];
    for (const c of ['KeyS', 'ArrowDown', 'KeyW', 'ArrowUp']) { tecla(c); va.push(pantalla.cursor); }
    assert.deepEqual(va, [1, 2, 1, 0], cual);
    if (cual === 'tienda') {
      const venta = s.juego.mochila.catalogoTienda(j, s.juego.hallazgos.loQueVende('0.1', 43));
      pantalla.abrirTienda({ nombre: 'MEGAPIEDRAS', venta });
      assert.ok(venta.length > 90);
      assert.equal(pantalla.lista().length, venta.length);
      for (let i = 0; i < 10; i++) tecla('PageDown');
      assert.equal(pantalla.cursor, 60);
      tecla('PageUp');
      assert.equal(pantalla.lista()[pantalla.cursor].id, venta[54][0]);
      pantalla.abrirTienda({ nombre: 'MT Y COMBATE', venta: [...s.juego.mochila.almacen({ desfase: 0 }, [], 1)], minutosMT: 28 });
      assert.match(pantalla.mensaje, /6 MT por hora.*28 min/);
    }
  }
  n.cuadros(20);
  assert.deepEqual([n.estado.yo.x, n.estado.yo.y], [x, y]);
  q.ventanas.foco = null; // tocaste el mapa: la ventana sigue ahí, pero las teclas ya son tuyas
  apretar(FLECHA[dir]);
  try { await jugar(() => j.x !== x || j.y !== y, 'caminar con la ventana abierta', 600); } finally { soltar(FLECHA[dir]); }
  q.menus.cerrar('tienda');
  await jugar(n.libre, 'parar');
});

test('en el agua solo se ve un WAILMER, y corriendo va el doble de rápido', { skip: sin, timeout: 60000 }, async () => {
  const { j, estado, jugar } = n, mapa = '0.23'; // la Ruta 108: puro mar
  s.juego.mo.puede = () => ({ surf: true, bici: true });
  const { x, y, dir } = carril(mapa, true, 8);
  await llevar(mapa, x, y, dir);
  assert.equal(estado.yo.surf, true);
  await jugar(() => dibujado().some((d) => d.startsWith('576.png')), 'que llegue su hoja');
  assert.deepEqual(dibujado().filter((d) => !d.startsWith('576.png')), []);
  const dura = [];
  for (const corre of [false, true]) {
    if (corre) toca('ShiftLeft'); // un toque basta: no hay que mantenerlo
    apretar(FLECHA[dir]);
    const antes = [j.x, j.y].join();
    await jugar(() => { if (estado.yo.mov && dura.length < (corre ? 2 : 1)) dura.push(estado.yo.mov.total); return dura.length === (corre ? 2 : 1) && [j.x, j.y].join() !== antes; }, 'nadar', 600);
    soltar(FLECHA[dir]);
    await jugar(() => !estado.yo.mov, 'parar');
  }
  assert.deepEqual(dura, [16, 8]);
  toca('ShiftLeft');
});

test('correr se prende y se apaga con un toque de Shift o X, o con el botón del celular', { skip: sin, timeout: 60000 }, async () => {
  const { estado, jugar } = n, { x, y, dir } = carril('0.23', true, 12);
  await llevar('0.23', x, y, dir);
  const boton = document.getElementById('correr');
  let hacia = dir;
  const da = async () => { // un paso (ida y vuelta por el carril): cuánto dura
    apretar(FLECHA[hacia]);
    let dura = 0;
    await jugar(() => { dura ||= estado.yo.mov?.quieto === false ? estado.yo.mov.total : 0; return dura > 0; }, 'dar un paso', 600);
    soltar(FLECHA[hacia]);
    await jugar(() => !estado.yo.mov, 'parar');
    hacia = { 1: 2, 2: 1, 3: 4, 4: 3 }[hacia];
    return dura;
  };
  assert.equal(await da(), 16);
  toca('KeyX');
  assert.match(estado.aviso?.texto ?? '', /Correr activado/);
  assert.deepEqual([await da(), await da()], [8, 8], 'sigue corriendo sin tener nada apretado');
  assert.equal(boton.getAttribute('aria-pressed'), 'true', 'el botón del celular dice lo mismo');
  for (let i = 0; i < 3; i++) disparar('window', 'keydown', { code: 'ShiftLeft', key: 'Shift', repeat: true });
  assert.equal(await da(), 8, 'mantenerla no lo cambia a cada rato');
  toca('ShiftRight');
  assert.equal(await da(), 16);
  disparar(boton, 'click');
  assert.equal(await da(), 8);
  disparar(boton, 'click');
  assert.equal(await da(), 16);
});

test('los demás también te ven nadar rápido', { skip: sin }, () => {
  const { j } = n, vistos = [], difundir = s.juego.difundirEn;
  s.juego.difundirEn = function (id, m, menos) { vistos.push(m); return difundir.call(this, id, m, menos); };
  try {
    const { x, y, dir } = carril('0.23', true);
    Object.assign(j, { x, y, dir, surf: true, elev: 1 });
    s.juego.paso(j, { x: x + DIRECCIONES[dir][0], y: y + DIRECCIONES[dir][1], dir, correr: true });
  } finally { s.juego.difundirEn = difundir; }
  const paso = vistos.find((m) => m.t === 'paso');
  assert.deepEqual([paso?.surf, paso?.correr], [true, true]);
});

test('en BICI solo se ve un SUICUNE, y de SNIVY, PANCHAM o SCYTHER, ellos', { skip: sin, timeout: 60000 }, async (t) => {
  const { estado, jugar } = n, { x, y } = carril('0.16', false);
  await llevar('0.16', x, y, 1);
  const yo = estado.yo, base = yo.personaje;
  assert.ok(dibujado().includes('atlas'), 'a pie, tu personaje');
  yo.bici = true;
  await jugar(() => dibujado().some((d) => d.startsWith('501.png')), 'que llegue su hoja');
  assert.ok(!dibujado().includes('atlas'));
  yo.bici = false;
  if (!estado.personajes.has('snivy')) { t.diagnostic('corre node herramientas/arte.mjs para tener a los personajes POKéMON'); return; }
  for (const [id, hoja, arriba, lado] of [['snivy', 751, 2, 4], ['pancham', 930, 2, 4], ['scyther', 379, 4, 2]]) {
    assert.ok(s.juego.personajes.has(id));
    yo.personaje = id;
    for (const [dir, col] of [[1, 0], [2, arriba], [3, lado], [4, lado]]) {
      yo.dir = dir;
      const mio = dibujado();
      assert.ok(mio.includes(`${hoja}.png ${col}`) || mio.includes(`${hoja}.png ${col + 1}`), `${id} hacia ${dir}: ${mio}`);
      assert.ok(!mio.includes('atlas'));
    }
    yo.surf = true;
    assert.ok(dibujado().some((d) => d.startsWith('576.png')) && !dibujado().some((d) => d.startsWith(`${hoja}.png`)), `${id} en el agua también va de WAILMER`);
    yo.surf = false;
  }
  yo.personaje = base;
  assert.deepEqual(n.errores, []);
});
