import assert from 'node:assert/strict';
import { casillaDeEnfrente } from '../publico/reglas.js';
import { probarMapas } from './navegadorRegion.mjs';
import { s, historia, tecla } from './navegadorFalso.mjs';

probarMapas('johto', {
  mapas: 100, cosas: 100,
  // Cada remolino, por cada lado, con el botón A. (En ocho casillas hay dos en el mismo lugar, el agua y quien te cruza,
  // y el navegador le hablaba al agua: no pasaba nada.)
  async ademas({ estado, j, jugar, libre, callar }) {
    for (const id of historia.pasos.keys()) { j.historia.hechos.add(id); if (id === 'medalla-7') break; }
    historia.enviarEstado(j);
    let cruces = 0;
    for (const e of historia.cine.escenas.filter((q) => q.id.startsWith('j-remolino-'))) {
      const d = historia.cine.datos[e.cine[0].split('#')[0]], m = s.juego.mapas.get(d.mapa);
      const n = s.juego.npcs.de(m).find((o) => o?.n && historia.cine.numero(o.n) === e.npc);
      for (const [clave, k] of Object.entries(d.claves)) {
        const [x, y] = clave.split(',').map(Number), fin = d.guiones[k].at(-1).fin;
        const dir = [1, 2, 3, 4].find((q) => String(casillaDeEnfrente(m, x, y, q)) === `${n.x},${n.y}`);
        callar();
        assert.ok(dir && s.juego.teletransportar(j, d.mapa, x, y, dir), `${e.id} ${clave}`);
        await jugar(() => libre() && estado.mundo.mapa.id === d.mapa && estado.yo.x === x && estado.yo.y === y && estado.yo.dir === dir, `${e.id}: llegar`, 1500);
        tecla('KeyZ');
        await jugar(() => libre() && estado.yo.x === fin[0] && estado.yo.y === fin[1] && j.x === fin[0] && j.y === fin[1], `${e.id}: cruzar desde ${clave}`, 1500);
        cruces++;
      }
    }
    assert.ok(cruces > 30, `${cruces} cruces`);
  },
});
