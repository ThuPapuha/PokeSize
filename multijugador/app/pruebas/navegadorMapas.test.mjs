// El juego del navegador de verdad (con una pantalla de mentiras) parado en cada mapa de Hoenn que tiene cosas o gente:
// que el cuadro se dibuje completo, con los nombres, las Poké Balls y las bayas, fuera de las cinemáticas.
// (Una Poké Ball a la vista llegó a congelar la pantalla: solo se había probado el dibujo durante las escenas.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { leerHallazgos } from '../servidor/servidor.mjs';
import { sin, s, prender, apagar, entrar, cuenta, DATOS } from './navegadorFalso.mjs';

before(async () => { if (!sin) await prender(); });
after(apagar);

test('cada mapa de Hoenn se dibuja sin tronar, con lo que hay en el suelo a la vista', { skip: sin, timeout: 110000 }, async () => {
  const { estado, cuadros, j, jugar, libre, errores } = await entrar();
  await jugar(libre, 'terminar la mudanza', 6000);
  const suelo = leerHallazgos(DATOS).mapas; // dónde hay Poké Balls y árboles de bayas
  const mapas = [...s.juego.mapas.values()].filter((m) => suelo[m.id]?.bolas?.length || suelo[m.id]?.arboles?.length || m.npcs?.some(Boolean));
  let cosas = 0, vistos = 0;
  for (const m of mapas) {
    // junto a cada tercera cosa del suelo (y al menos en una casilla del mapa)
    const sitios = [...(suelo[m.id]?.bolas ?? []), ...(suelo[m.id]?.arboles ?? [])].filter((_, i) => i % 3 === 0).map(([, x, y]) => [x, y]);
    if (!sitios.length) sitios.push(m.npcs.filter(Boolean).map((n) => [n.x, n.y])[0]);
    for (const [x, y] of sitios) {
      j.cine = null; j.escena = null; j.historiaEspera = null; j.cineViaje = true; // aquí no se ven escenas
      estado.cine = null; estado.escena = null; estado.colaCine.length = 0; estado.colaDialogos.length = 0; estado.dialogo = null; estado.opciones = null;
      assert.ok(s.juego.teletransportar(j, m.id, x, y, 1), m.id);
      await jugar(() => estado.mundo.mapa.id === m.id && !estado.viaje && estado.yo.x === j.x && estado.yo.y === j.y, `llegar a ${m.id}`, 1500);
      estado.cine = null; estado.colaCine.length = 0; estado.colaDialogos.length = 0; estado.dialogo = null; estado.opciones = null; estado.escena = null;
      cuadros(1); // si algo no se puede dibujar, truena aquí
      cosas += estado.mundo.cosas.filter((c) => c.visible).length;
      vistos++;
    }
  }
  assert.ok(mapas.length > 100, `${mapas.length} mapas`);
  assert.ok(cosas > 150, `${cosas} cosas en el suelo`);
  assert.ok(cuenta.dibujos > 10000 && vistos >= mapas.length);
  assert.deepEqual(errores, []);
});
