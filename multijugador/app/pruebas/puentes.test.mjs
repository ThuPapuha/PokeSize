import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepararMapa, pasoPosible, sobrePuente } from '../publico/reglas.js';
import { Seguidor } from '../publico/seguidores.js';
import { sin, prender, apagar, entrar, cuenta, s } from './navegadorFalso.mjs';

test('el puente se cruza por arriba a pie y por debajo con SURF o por tierra', () => {
  for (const elev of [1, 3]) {
    const m = prepararMapa({ ancho: 3, alto: 3, celdas: [16, elev, 16, 4, 15, 4, 16, elev, 16] });
    const alto = pasoPosible(m, 0, 1, 1, 1, 4, { elev: 4, surf: false });
    const bajo = pasoPosible(m, 1, 0, 1, 1, 1, { elev, surf: elev === 1 });
    const centro = { px: 16, py: 16 };
    assert.ok(sobrePuente(m, { ...centro, ...alto }));
    assert.ok(!sobrePuente(m, { ...centro, ...bajo }));
    assert.ok(!pasoPosible(m, 1, 1, 1, 2, 1, alto, { surf: true }));
    assert.ok(!pasoPosible(m, 1, 1, 2, 1, 4, bajo));
    const yo = { ...alto, dir: 4 }, pokemon = new Seguidor(yo, 25);
    yo.elev = 3;
    assert.ok(sobrePuente(m, pokemon));
  }
});

test('Ruta 120: el tablero queda detrás del jugador, salvo al surfear, incluso al guardar', { skip: sin }, async () => {
  await prender();
  try {
    const { estado, cuadros, j, jugar, libre } = await entrar();
    await jugar(libre, 'terminar la mudanza');
    j.cineViaje = true;
    assert.ok(s.juego.teletransportar(j, '0.35', 12, 15, 4));
    await jugar(() => libre() && estado.mundo.mapa.id === '0.35', 'llegar al puente');
    const orden = [], yo = estado.yo, cuadro = yo.cuadro.bind(yo);
    cuenta.alDibujar = img => { if (img === estado.mundo.arriba) orden.push('puente'); };
    yo.cuadro = () => { orden.push('jugador'); return cuadro(); };
    for (const surf of [false, true]) {
      const elev = surf ? 1 : 4;
      Object.assign(j, { elev, surf });
      Object.assign(yo, { elev, surf });
      s.juego.guardarLugar(j);
      const lugar = s.juego.lugarGuardado(j);
      assert.equal(lugar.elev, elev);
      assert.equal(lugar.surf, surf);
      orden.length = 0;
      cuadros(1);
      assert.deepEqual(orden, surf ? ['jugador', 'puente'] : ['puente', 'jugador']);
    }
  } finally {
    delete cuenta.alDibujar;
    await apagar();
  }
});
