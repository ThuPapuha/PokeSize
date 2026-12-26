// Comportamiento de la pila independiente del tamaño de los mapas y de los datos de la ROM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ventanas, limitar } from '../publico/ventanas.js';

function panel() {
  const atributos = new Set();
  return {
    dataset: {}, style: {}, hidden: true, offsetWidth: 250, offsetHeight: 120,
    hasAttribute: k => atributos.has(k),
    setAttribute: k => atributos.add(k),
    removeAttribute: k => atributos.delete(k),
    toggleAttribute: (k, si) => si ? atributos.add(k) : atributos.delete(k),
    querySelector: () => null, classList: { contains: () => false },
  };
}

function escritorio() {
  return Object.assign(Object.create(Ventanas.prototype), {
    raiz: { clientWidth: 800, clientHeight: 600 }, medidas: { observe() {} },
    orden: [], posiciones: {}, guardar() {},
  });
}

test('al pulsar una ventana vuelve al frente sin desmontar los otros paneles', () => {
  const v = escritorio(), mapa = panel(), mochila = panel(), zona = panel();
  for (const [id, el] of Object.entries({mapa, mochila, zona})) {
    v.registrar(el, id);
    v.mostrar(el);
  }
  assert.equal(v.activa, zona);
  v.frente(mapa);
  assert.equal(v.activa, mapa);
  assert.ok(mapa.style.zIndex > zona.style.zIndex && zona.style.zIndex > mochila.style.zIndex);
  assert.ok(v.orden.every(o => !o.hidden));
  v.plegar(mapa);
  assert.equal(v.activa, zona);
  zona.hidden = true;
  assert.equal(v.activa, mochila);
  v.mostrar(mapa);
  assert.equal(v.activa, mapa);
  assert.equal(v.orden.length, 3);
});

test('la historia recupera su posición y queda plegada hasta que se restaura', () => {
  const v = escritorio(), h = panel();
  v.posiciones = { historia: { x:370, y:50 }, minimizada:true };
  v.registrar(h,'historia');
  h.hidden = false;
  v.ajustar(h);
  assert.equal(h.style.left, '370px');
  assert.equal(h.hasAttribute('data-mini'), true);
  v.plegar(h);
  assert.equal(v.posiciones.minimizada, false);
  v.raiz.clientWidth = 390;
  v.ajustar(h);
  assert.equal(h.style.left, '136px');
  assert.equal(h.style.top, '50px');
  assert.equal(v.posiciones.historia.x,370);
});

test('arrastrar respeta el borde y descarta los eventos de otro puntero', () => {
  const v = escritorio(), el = panel();
  v.registrar(el,'mapa');
  v.mostrar(el);
  v.arrastre = { v:el, id:1, dx:10, dy:5 };
  v.mover({ pointerId:2, clientX:30, clientY:20 });
  assert.equal(el.style.left, undefined);
  v.mover({ pointerId:1, clientX:801, clientY:0 });
  assert.equal(el.style.left, '546px');
  assert.equal(el.style.top, '4px');
  v.soltar({ pointerId:1 });
  assert.equal(v.arrastre, null);
  assert.deepEqual(limitar(-10,45,400,700,350,600),{x:0,y:0});
});

test('volver a una pelea apartada recupera controles sin duplicar la ventana', () => {
  const v = escritorio(), pelea = panel();
  v.registrar(pelea,'combate');
  v.mostrar(pelea);
  v.plegar(pelea,true);
  pelea.setAttribute('data-apartada','');
  assert.equal(v.activa, undefined);
  v.mostrar(pelea);
  assert.equal(v.activa, pelea);
  assert.equal(pelea.hasAttribute('data-apartada'),false);
  assert.equal(v.foco, pelea);
});

test('el jugador no puede minimizar un combate activo, el espectador sí', () => {
  const v = escritorio(), pelea = panel();
  v.registrar(pelea,'combate');
  pelea.setAttribute('data-en-juego','');
  v.mostrar(pelea);
  v.plegar(pelea,true);
  assert.equal(v.activa,pelea);
  assert.equal(pelea.hasAttribute('data-mini'),false);
  pelea.removeAttribute('data-en-juego');
  v.plegar(pelea,true);
  assert.equal(pelea.hasAttribute('data-mini'),true);
});
