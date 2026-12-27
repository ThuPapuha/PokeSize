// El juego del navegador (publico/juego.js) de verdad, pero con una pantalla de mentiras y contra un servidor de prueba,
// en una región: ve todas sus cinemáticas y se para en cada mapa con gente o cosas. No mira si se ve bonito (eso, en el
// navegador): cuida que nada truene ni se quede atorado. Un archivo de prueba por región y por cosa: corren a la vez.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { leerHallazgos } from '../servidor/servidor.mjs';
import { sin, s, historia, prender, apagar, entrar, cuenta, DATOS } from './navegadorFalso.mjs';

const callar = (j, estado) => {
  j.cine = null; j.escena = null; j.historiaEspera = null;
  estado.cine = null; estado.escena = null; estado.colaCine.length = 0; estado.colaDialogos.length = 0; estado.dialogo = null; estado.opciones = null;
};

export function probarEscenas(region, minimo) {
  before(async () => { if (!sin) await prender(region); });
  after(apagar);
  test(`el navegador reproduce todas las cinemáticas de ${region} sin tronar ni atorarse, y al terminar puedes caminar`, { skip: sin, timeout: 110000 }, async () => {
    const { estado, j, jugar, errores } = await entrar();
    cuenta.dibujos = 0;
    const vistas = [];
    for (const [id, d] of Object.entries(historia.cine.datos)) {
      if (!s.juego.mapas.has(d.mapa)) continue; // de otra región
      callar(j, estado);
      const [x, y, dir] = d.guiones[0][0].inicio;
      j.cineViaje = true; // que al llegar no salga otra
      assert.ok(s.juego.teletransportar(j, d.mapa, x, y, dir), id);
      await jugar(() => estado.mundo.mapa.id === d.mapa && !estado.viaje && estado.yo.x === j.x && estado.yo.y === j.y, `${id}: llegar a ${d.mapa}`, 1500);
      for (let n = 0; n < d.guiones[0].length; n++) {
        if (j.mapa !== d.mapa) break;
        j.cineViaje = true;
        assert.ok(historia.cine.lanzar(j, [`${id}#${n}`], {}), id);
        await jugar(() => !j.cine && !estado.colaCine.length && (!estado.cine || estado.cine.fija) && !estado.viaje, `${id}#${n}`);
        vistas.push(`${id}#${n}`);
      }
      await jugar(() => !estado.cine && !estado.viaje, `${id}: soltarte`, 1500);
    }
    j.cineViaje = false;
    assert.ok(vistas.length >= minimo, `${vistas.length} partes`);
    assert.ok(cuenta.dibujos > 10000, `${cuenta.dibujos} dibujos`);
    assert.deepEqual(errores, []);
  });
}

// Fuera de las cinemáticas: que el cuadro se dibuje completo, con los nombres, la gente, las Poké Balls y las bayas.
// (Una Poké Ball a la vista llegó a congelar la pantalla: solo se había probado el dibujo durante las escenas.)
// ademas(…): lo que haya que probar además en esa región, ya dentro del juego.
export function probarMapas(region, { mapas: cuantos, cosas: minimo, ademas }) {
  before(async () => { if (!sin) await prender(region); });
  after(apagar);
  test(`cada mapa de ${region} se dibuja sin tronar, con lo que hay en el suelo a la vista`, { skip: sin, timeout: 110000 }, async () => {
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
        callar(j, estado);
        j.cineViaje = true; // aquí no se ven escenas
        assert.ok(s.juego.teletransportar(j, m.id, x, y, 1), m.id);
        await jugar(() => estado.mundo.mapa.id === m.id && !estado.viaje && estado.yo.x === j.x && estado.yo.y === j.y, `llegar a ${m.id}`, 1500);
        callar(j, estado);
        cuadros(1); // si algo no se puede dibujar, truena aquí
        cosas += estado.mundo.cosas.filter((c) => c.visible).length;
        vistos++;
      }
    }
    assert.ok(mapas.length > cuantos, `${mapas.length} mapas`);
    assert.ok(cosas > minimo, `${cosas} cosas en el suelo`);
    assert.ok(cuenta.dibujos > 10000 && vistos >= mapas.length);
    j.cineViaje = false;
    await ademas?.({ estado, j, jugar, libre, callar: () => callar(j, estado) });
    assert.deepEqual(errores, []);
  });
}
