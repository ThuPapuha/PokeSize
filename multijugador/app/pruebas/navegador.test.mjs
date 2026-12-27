// El juego del navegador (publico/juego.js) de verdad, pero con una pantalla de mentiras y contra un servidor de prueba:
// entra con una cuenta y ve TODAS las cinemáticas de Hoenn, dibujando cada tanto. No mira si se ve bonito (eso, en el
// navegador): cuida que ninguna truene ni se quede atorada, y que al terminar vuelvas a poder caminar.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { sin, s, hoenn, prender, apagar, entrar, cuenta } from './navegadorFalso.mjs';

before(async () => { if (!sin) await prender(); });
after(apagar);

test('el navegador reproduce todas las cinemáticas de Hoenn sin tronar ni atorarse', { skip: sin, timeout: 110000 }, async () => {
  const { estado, j, jugar, errores } = await entrar();
  cuenta.dibujos = 0;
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
  assert.ok(cuenta.dibujos > 10000, `${cuenta.dibujos} dibujos`);
  assert.deepEqual(errores, []);
});
