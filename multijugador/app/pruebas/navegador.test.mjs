// El juego del navegador (publico/juego.js) de verdad, pero con una pantalla de mentiras y contra un servidor de prueba:
// entra con una cuenta y ve TODAS las cinemáticas de Hoenn, dibujando cada tanto. No mira si se ve bonito (eso, en el
// navegador): cuida que ninguna truene ni se quede atorada, y que al terminar vuelvas a poder caminar.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { Cuentas } from '../servidor/cuentas.mjs';
import { crearServidor } from '../servidor/servidor.mjs';
import { cargarHistoriaRegion, ponerActores } from '../servidor/historias.mjs';
import { cargarProyecto } from '../servidor/proyectos.mjs';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), DATOS = path.join(APP, 'datos');
const leerJson = (...p) => JSON.parse(fs.readFileSync(path.join(APP, ...p), 'utf8'));
const hay = ['indice.json', 'cinematicas.json', 'combate'].every((f) => fs.existsSync(path.join(DATOS, f)));
const sin = hay && leerJson('datos', 'indice.json').regiones?.hoenn ? false : 'faltan datos/ (con las cinemáticas)';

let s, hoenn, base, pase;
before(async () => {
  if (sin) return;
  const indice = leerJson('datos', 'indice.json'), datos = cargarDatos(path.join(DATOS, 'combate'));
  const cuentas = new Cuentas({ scryptOpciones: { N: 1024, r: 8, p: 1 } });
  const crudos = Object.entries(indice.mapas).filter(([, m]) => m.region === 'hoenn').map(([id]) => leerJson('datos', 'mapas', `${id}.json`));
  const r = cargarProyecto(leerJson('proyectos', 'hoenn.json'), { mapas: crudos, datos, sprites: indice.npcs ?? [] });
  const h = cargarHistoriaRegion(leerJson('historia', 'hoenn.json'), { proyecto: 'hoenn', dirDatos: DATOS, datos });
  for (const id of ponerActores(crudos, h).cambiados) r.mapasJson.set(id, JSON.stringify(crudos.find((m) => m.id === id)));
  s = crearServidor({
    puerto: 0, host: '127.0.0.1', mapa: crudos.find((m) => m.id === indice.regiones.hoenn.inicio), mapas: crudos, max: 8,
    personajes: ['chica', 'chico'], cuentas, combate: datos, log: () => {}, opcionesPelea: { encuentro: 0 },
    proyectos: [{ id: 'hoenn', nombre: r.proyecto.nombre, mapasJson: r.mapasJson, resumen: r.proyecto, region: 'hoenn', nombreRegion: 'Hoenn', inicio: indice.regiones.hoenn.inicio, historia: h }],
  });
  base = `127.0.0.1:${await s.escuchar()}`;
  hoenn = s.juego.historias.get('hoenn');
  pase = (await cuentas.crear('Ana', 'secreto1', { base: 'chica', colores: {} }, '10.2.0.1')).token;
});
after(async () => {
  const ws = globalThis.quetzal?.estado.ws;
  if (ws) { ws.onclose = null; ws.close(); }
  await s?.cerrar();
});

// ---------------------------------------------------------------- una pantalla que se traga todo
const oyentes = []; // [de quién, evento, función]
const escuchar = (de) => (ev, f) => { oyentes.push([de, ev, f]); };
const disparar = (de, ev, datos = {}) => { for (const [d, e, f] of oyentes) if (d === de && e === ev) f({ type: ev, target: de, currentTarget: de, repeat: false, preventDefault() {}, stopPropagation() {}, ...datos }); };
const estilo = () => new Proxy({ setProperty() {}, removeProperty() {} }, { get: (o, k) => o[k] ?? '', set: (o, k, v) => { o[k] = v; return true; } });
let dibujos = 0;
function lienzo(el) {
  return new Proxy({ canvas: el }, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'measureText') return (t) => ({ width: String(t).length * 6 });
      if (k === 'getImageData' || k === 'createImageData') return (a, b, w, h) => { const [an, al] = w === undefined ? [a, b] : [w, h]; return { width: an, height: al, data: new Uint8ClampedArray(Math.max(4, an * al * 4)) }; };
      return (...a) => { dibujos++; for (const x of a) if (typeof x === 'number' && !Number.isFinite(x)) throw new Error(`${String(k)}(${a.join(', ')})`); return { addColorStop() {} }; };
    },
    set(o, k, v) { o[k] = v; return true; },
  });
}
class Elemento {
  constructor(tag = 'div', id = '') {
    Object.assign(this, { tagName: tag.toUpperCase(), id, children: [], dataset: {}, style: estilo(), hidden: false, value: '', textContent: '', innerHTML: '', checked: false, disabled: false, width: 300, height: 150, clientWidth: 960, clientHeight: 640, offsetWidth: 100, offsetHeight: 40, scrollTop: 0, options: [], naturalWidth: 0, complete: false });
    const clases = new Set();
    this.classList = { add: (...c) => c.forEach((x) => clases.add(x)), remove: (...c) => c.forEach((x) => clases.delete(x)), toggle: (c, si = !clases.has(c)) => { if (si) clases.add(c); else clases.delete(c); return si; }, contains: (c) => clases.has(c) };
    this.addEventListener = escuchar(this);
  }
  removeEventListener() {} append(...x) { this.children.push(...x); } prepend(...x) { this.children.unshift(...x); } appendChild(x) { this.children.push(x); return x; } replaceChildren(...x) { this.children = x; } insertBefore(x) { this.children.push(x); return x; } remove() {} before() {} after() {}
  setAttribute(k, v) { this[k] = v; } getAttribute(k) { return this[k] ?? null; } removeAttribute() {} hasAttribute() { return false; } toggleAttribute(k, si) { this[k] = si; return si; }
  querySelector() { return new Elemento(); } querySelectorAll() { return []; } closest() { return null; } matches() { return false; } contains() { return false; }
  getContext() { return (this.ctx ??= lienzo(this)); } getBoundingClientRect() { return { x: 0, y: 0, left: 0, top: 0, right: 960, bottom: 640, width: 960, height: 640 }; }
  focus() {} blur() {} click() {} select() {} scrollIntoView() {} setPointerCapture() {} releasePointerCapture() {} animate() { return { finished: Promise.resolve(), cancel() {} }; } toDataURL() { return ''; } showModal() {} close() {}
  get firstChild() { return this.children[0] ?? null; } get lastChild() { return this.children.at(-1) ?? null; } get firstElementChild() { return this.children[0] ?? null; } get childElementCount() { return this.children.length; } get parentElement() { return null; } get isConnected() { return true; }
}
class Foto extends Elemento {
  constructor() { super('img'); }
  set src(u) { this.url = u; queueMicrotask(() => { Object.assign(this, { width: 2048, height: 2048, naturalWidth: 2048, naturalHeight: 2048, complete: true }); this.onload?.({}); disparar(this, 'load'); }); }
  get src() { return this.url; }
  decode() { return Promise.resolve(); }
}

function ponerNavegador() {
  const porId = new Map(), guardado = new Map([['quetzal-cuenta', JSON.stringify({ nombre: 'Ana', pase })]]), body = new Elemento('body'), html = new Elemento('html'), pedir = globalThis.fetch;
  const document = {
    body, documentElement: html, activeElement: body, hidden: false, visibilityState: 'visible', fonts: { load: async () => [], ready: Promise.resolve(), add() {} }, title: '',
    getElementById(id) { if (!porId.has(id)) porId.set(id, new Elemento(id === 'pantalla' ? 'canvas' : 'div', id)); return porId.get(id); },
    createElement: (t) => (t === 'img' ? new Foto() : new Elemento(t)), createTextNode: (t) => ({ textContent: t }), createDocumentFragment: () => new Elemento('fragment'),
    querySelector: () => new Elemento(), querySelectorAll: () => [], addEventListener: escuchar('document'), removeEventListener() {},
  };
  Object.assign(globalThis, {
    document, window: globalThis, Image: Foto, HTMLImageElement: Foto, HTMLElement: Elemento, HTMLButtonElement: Elemento, HTMLInputElement: Elemento, HTMLCanvasElement: Elemento, Element: Elemento,
    ImageData: class { constructor(a, b, c) { if (typeof a === 'number') Object.assign(this, { width: a, height: b, data: new Uint8ClampedArray(a * b * 4) }); else Object.assign(this, { data: a, width: b, height: c }); } },
    addEventListener: escuchar('window'), removeEventListener() {}, innerWidth: 960, innerHeight: 640, devicePixelRatio: 1, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    Worker: class { postMessage() {} terminate() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }), getComputedStyle: () => estilo(), ResizeObserver: class { observe() {} disconnect() {} },
    location: { protocol: 'http:', host: base, hash: '#depurar', href: `http://${base}/`, search: '', pathname: '/' },
    localStorage: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)), removeItem: (k) => guardado.delete(k) },
    fetch: (u, o) => pedir(new URL(u, `http://${base}/`), o),
  });
}

const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));
const tecla = (code) => { for (const ev of ['keydown', 'keyup']) for (const de of ['window', 'document']) disparar(de, ev, { code, key: code }); };

test('el navegador reproduce todas las cinemáticas de Hoenn sin tronar ni atorarse', { skip: sin, timeout: 110000 }, async () => {
  ponerNavegador();
  const errores = [], hora = performance.now.bind(performance);
  let adelanto = 0;
  performance.now = () => hora() + adelanto; // las peleas van por reloj: que corra parejo con los cuadros
  process.on('unhandledRejection', (e) => errores.push(e));
  await import('../publico/juego.js');
  const { estado, cuadros } = globalThis.quetzal;
  // deja pasar el juego hasta que se cumpla, contestando los textos y las opciones
  const jugar = async (listo, que, tope = 4000) => {
    for (let k = 0; !listo(); k++) {
      if (errores.length) throw Object.assign(errores[0], { message: `${que}: ${errores[0].message}` });
      if (k > tope) assert.fail(`${que}: se quedó atorado (${JSON.stringify({ fase: estado.fase, mapa: estado.mundo?.mapa.id, dialogo: estado.dialogo?.pantallas?.[0]?.lineas, cine: estado.cine && { fija: estado.cine.fija, i: estado.cine.c?.i, espera: estado.cine.c?.espera }, cola: estado.colaCine.length, viaje: estado.viaje?.fase ?? Boolean(estado.viaje), escena: estado.escena?.fase, pelea: estado.yo?.pelea, ventana: document.body.classList.contains('en-combate'), textos: estado.colaDialogos.map((x) => x.textos[0]) })})`);
      adelanto += 200; // 12 cuadros a 60 por segundo
      try { cuadros(12); } catch (e) { e.message = `${que}: ${e.message}`; throw e; }
      if (estado.dialogo || estado.opciones) tecla('KeyZ');
      if (k % 4 === 0) await dormir(1);
    }
  };
  await jugar(() => estado.mundo && estado.atlas, 'cargar');
  estado.region = 'hoenn';
  disparar(document.getElementById('entrar'), 'submit'); // con la sesión guardada
  await jugar(() => estado.fase === 'jugando' && estado.yo, 'entrar', 1500);
  const j = [...s.juego.jugadores.values()][0];
  for (const k of ['mensajes', 'acciones', 'viajes', 'pasos', 'charla']) if (j[k]) j[k].tomar = () => true;
  const libre = () => !j.cine && !estado.cine && !estado.colaCine.length && !estado.colaDialogos.length && !estado.dialogo && !estado.viaje && !estado.escena && !j.pelea;
  await jugar(() => libre() || j.cine, 'la mudanza');
  dibujos = 0;
  const vistas = [];
  for (const [id, d] of Object.entries(hoenn.cine.datos)) {
    j.cine = null; j.escena = null; j.historiaEspera = null; estado.cine = null; estado.escena = null; estado.colaCine.length = 0; estado.colaDialogos.length = 0; estado.dialogo = null; estado.opciones = null;
    const [x, y, dir] = d.guiones[0][0].inicio;
    j.cineViaje = true; // que al llegar no salga otra
    assert.ok(s.juego.teletransportar(j, d.mapa, x, y, dir), id);
    await jugar(() => estado.mundo.mapa.id === d.mapa && !estado.viaje && estado.yo.x === j.x && estado.yo.y === j.y, `${id}: llegar a ${d.mapa}`, 1500);
    for (let n = 0; n < d.guiones[0].length; n++) {
      if (j.mapa !== d.mapa) break;
      j.cineViaje = true;
      assert.ok(hoenn.cine.lanzar(j, [`${id}#${n}`], {}), id);
      await jugar(() => !j.cine && !estado.colaCine.length && (!estado.cine || estado.cine.fija) && !estado.viaje, `${id}#${n}`);
      vistas.push(`${id}#${n}`);
    }
    await jugar(() => !estado.cine && !estado.viaje, `${id}: soltarte`, 1500);
  }
  j.cineViaje = false;
  assert.ok(vistas.length >= 85, `${vistas.length} partes`);
  assert.ok(dibujos > 10000, `${dibujos} dibujos`);
  assert.deepEqual(errores, []);
});
