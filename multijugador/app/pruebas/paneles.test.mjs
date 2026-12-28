// Las ventanas del CASINO, la GUARDERÍA, la TIENDA de 5 Pokémon y el GTS, con un documento de mentira: se arman, sus botones
// mandan lo que toca y lo raro que llegue no las rompe. No usan la ROM.
import { test } from 'node:test';
import assert from 'node:assert/strict';

class Nodo {
  constructor(tag) { Object.assign(this, { tag, hijos: [], className: '', texto: '', oyentes: {}, atributos: {}, disabled: false, style: { setProperty() {} } }); }
  set textContent(t) { this.texto = String(t); this.hijos = []; }
  get textContent() { return this.texto + this.hijos.map((h) => h.textContent).join(' '); }
  get classList() { return { add: (c) => { this.className += ` ${c}`; }, remove() {}, toggle() {}, contains: (c) => this.className.split(' ').includes(c) }; }
  append(...x) { for (const h of x) { assert.notEqual(h, undefined); this.hijos.push(typeof h === 'string' ? Object.assign(new Nodo('#'), { texto: h }) : h); } }
  replaceChildren(...x) { this.hijos = []; this.append(...x); }
  setAttribute(k, v) { this.atributos[k] = v; }
  addEventListener(e, f) { this.oyentes[e] = f; }
  getContext() { return new Proxy({}, { get: () => () => {}, set: () => true }); }
  todos(f, r = []) { if (f(this)) r.push(this); for (const h of this.hijos) h.todos(f, r); return r; }
  boton(t) { const b = this.todos((n) => n.tag === 'button' && (n.textContent.includes(t) || n.title?.includes(t)))[0]; assert.ok(b, `no hay botón «${t}»`); return b; }
  clic(t) { const b = this.boton(t); assert.equal(b.disabled, false, `«${t}» está apagado`); b.oyentes.click(); }
}
globalThis.document = { createElement: (t) => new Nodo(t) };
globalThis.Image = class { addEventListener() {} };
const { PanelCasino } = await import('../publico/casino.js');
const { PanelGuarderia } = await import('../publico/crianza.js');
const { PanelMercado, cuantoFalta } = await import('../publico/mercado.js');

const sonido = { efecto() {} }, ESPECIES = Array.from({ length: 1200 }, (_, k) => ({ n: `PK${k}`, num: k, t: [0], h: [0] }));
const set = (especie, nivel = 20, extra = {}) => ({ especie, nivel, naturaleza: 3, habilidad: 0, ivs: Array(6).fill(5), movimientos: [], objeto: 0, ...extra });
const pinta = (p) => { const c = new Nodo('div'); p.pintar(c); return c; };

test('casino: abre lo que dice el servidor, juega y se para donde él dijo', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  let ahora = 0;
  t.mock.method(performance, 'now', () => ahora);
  const pasar = (ms) => { for (let k = 0; k < ms; k += 70) { ahora += 70; t.mock.timers.tick(70); } };
  const enviados = [], p = new PanelCasino({ enviar: (m) => enviados.push(m), sonido, repintar() {} });
  assert.equal(p.recibir({ fichas: 60, abrir: 'fichas' }), true);
  pinta(p).clic('500 FICHAS');
  assert.deepEqual(enviados.pop(), { t: 'casino', accion: 'fichas', k: 1 });
  const caja = pinta(p);
  caja.clic('Todas');
  caja.clic('Cobrar 600$');
  assert.deepEqual(enviados.pop(), { t: 'casino', accion: 'cobrar', n: 60 });
  assert.equal(p.recibir({ fichas: 60, abrir: 'constructor' }), false);
  p.recibir({ fichas: 60, abrir: 'tragaperras' });
  let c = pinta(p);
  c.clic('3 FICHAS');
  assert.deepEqual(enviados.pop(), { t: 'casino', accion: 'tragaperras', apuesta: 3 });
  assert.equal(pinta(p).boton('1 FICHA').disabled, true, 'mientras gira no se puede volver a jugar');
  p.recibir({ fichas: 357, giro: { paradas: [4, 5, 6], gana: 300, lineas: [0, 99] } });
  assert.equal(p.fichas, 60, 'no se cuenta lo ganado hasta que se para');
  pasar(1600);
  assert.deepEqual([p.paradas, p.fichas, p.girando, p.brillan], [[4, 5, 6], 357, false, [0]]);
  assert.match(pinta(p).textContent, /Ganaste 300 FICHAS/);
  p.recibir({ fichas: 357, giro: { paradas: [4, 5, 600], gana: 1 } }); // raro: no gira
  assert.equal(p.girando, false);
  p.recibir({ fichas: 357, abrir: 'ruleta' });
  assert.equal(pinta(p).boton('Apostar 10').disabled, true, 'falta elegir a qué');
  pinta(p).clic('SKITTY verde');
  c = pinta(p);
  c.clic('Apostar 10');
  assert.deepEqual(enviados.pop(), { t: 'casino', accion: 'ruleta', apuesta: 10, a: 'casilla', k: 6 });
  p.recibir({ fichas: 347, ruleta: { sale: 2, gana: 0 } });
  pasar(2500);
  assert.deepEqual([p.bola, p.fichas, p.girando], [2, 347, false]);
  pinta(p).clic('Apostar 1');
  pasar(4500);
  assert.equal(p.girando, false, 'si el servidor no contesta, se puede volver a jugar');
  p.recibir({ fichas: 347, abrir: 'premios', lote: 'hora-1', restante: 1500, premios: [{ poke: 63, nombre: 'Abra', nivel: 9, precio: 180 }, { obj: 5, nombre: 'Caro', precio: 5000 }, { precio: 1 }, null] });
  c = pinta(p);
  assert.equal(c.todos((n) => n.tag === 'li').length, 2);
  assert.equal(c.todos((n) => n.tag === 'button')[1].disabled, true);
  c.clic('Cambiar');
  assert.deepEqual(enviados.pop(), { t: 'casino', accion: 'premio', i: 0, lote: 'hora-1' });
  pasar(2200);
  assert.deepEqual(enviados.pop(), { t: 'casino', accion: 'actualizar' });
});

test('guardería: dejar, sacar y los huevos', () => {
  const enviados = [], p = new PanelGuarderia({ enviar: (m) => enviados.push(m), equipo: () => [set(1), set(2)], caja: () => [set(3)], nombre: (sp) => `PK${sp}` });
  assert.match(pinta(p).textContent, /Buscando/);
  p.recibir({ padres: [set(4, 12, { genero: '♂' }), null], huevos: [{ faltan: 300, total: 2560 }, { faltan: 9, total: 3 }, null], texto: 'Falta otro', max: 5 });
  const c = pinta(p);
  assert.match(c.textContent, /PK4 ♂ Nv\. 12/);
  assert.match(c.textContent, /Huevos \(1 de 5\).*Faltan 300 pasos/s);
  c.clic('Dejar a PK3');
  c.clic('Dejar a PK2');
  c.clic('Sacar');
  assert.deepEqual(enviados, [{ t: 'guarderia', accion: 'dejar', de: 'caja', i: 0 }, { t: 'guarderia', accion: 'dejar', de: 'equipo', i: 1 }, { t: 'guarderia', accion: 'sacar', k: 0 }]);
  p.recibir({ padres: 'x', huevos: 7 });
  pinta(p);
  p.recibir({ padres: [set(4), set(5)], huevos: [] });
  assert.equal(pinta(p).todos((n) => n.className === 'celda-caja').length, 0, 'con dos ya no se elige a nadie');
});

test('comercio: la tienda y el GTS piden un segundo clic', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  assert.deepEqual([18000000, 17940000, 3600000, 720000, 5].map(cuantoFalta), ['5 h', '4 h 59 min', '1 h', '12 min', 'menos de un minuto']);
  const enviados = [], p = new PanelMercado({ enviar: (m) => enviados.push(m), sonido, datos: () => ({ especies: ESPECIES, habilidades: [{ n: 'Hab' }], objetos: [] }), repintar() {}, nota() {} });
  const llega = (gts = { faltan: 0 }) => p.recibir({
    abierto: true, activo: true, medallas: 1, ofertas: [], entregas: 0, historial: [],
    tienda: { lote: 77, faltan: 5000000, lista: [{ set: set(10), precio: 100, vendido: '' }, { set: set(11, 5, { shiny: true }), precio: 900000, vendido: '' }, { set: set(12), precio: 50, vendido: 'Beto' }] },
    gts, tuyo: { equipo: [set(1), set(2, 33)], caja: [set(3)], mochila: [], dinero: 500 },
  });
  llega();
  pinta(p).clic('Tienda');
  let c = pinta(p);
  assert.match(c.textContent, /Vendido a Beto/);
  assert.equal(c.todos((n) => n.tag === 'button' && n.textContent === 'Comprar').map((b) => b.disabled).join(), 'false,true');
  c.clic('Comprar');
  assert.equal(enviados.length, 0);
  pinta(p).clic('¿Seguro?');
  assert.deepEqual(enviados.pop(), { t: 'mercado_comprar', lote: 77, i: 0 });
  pinta(p).clic('GTS');
  pinta(p).clic('PK2');
  pinta(p).clic('Enviar al GTS');
  assert.equal(enviados.length, 0);
  pinta(p).clic('¿Seguro?');
  assert.deepEqual(enviados.pop(), { t: 'mercado_gts', de: 'equipo', i: 1, sp: 2, nv: 33 });
  llega({ faltan: 18000000, dio: { especie: 2, nivel: 33 }, recibio: { especie: 7, nivel: 33, shiny: true } });
  c = pinta(p);
  assert.match(c.textContent, /RECIBISTE.*PK7.*otra vez en (5 h|4 h 59 min)/s);
  assert.equal(c.todos((n) => n.className.startsWith('celda-caja')).length, 0);
  p.cerrar();
});
