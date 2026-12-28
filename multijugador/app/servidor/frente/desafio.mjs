// La TORRE DESAFÍO de ISLA SÉTIMA. En la ROM de Quetzal está «en construcción» (sus guiones son un aviso y no se puede entrar):
// aquí es otra carrera como la de la COLINA, con lo que tenía en los juegos de siempre: ocho pisos, un entrenador en cada uno,
// combates individuales, dobles o de los dos. Los rivales salen de las listas del FRENTE BATALLA (cada vez son otros, y cada piso
// aprieta más) y van al nivel del más alto de los tuyos. En la cuenta (`frente`): tiemposTorre { modo: ms }, torreDesafio { dia, dados }.
import { Colina } from './colina.mjs';
import { puedePelear } from '../combate/pokemon.mjs';

export const MODOS_TORRE = ['INDIVIDUAL', 'DOBLE', 'VARIADO'];
export const RECEPCION_TORRE = '37.7';
const PISOS = ['36.124', '36.125', '37.0', '37.1', '37.2', '37.3', '37.4', '37.5'], AZOTEA = '37.6';
const EN = [10, 12, 1], VISTA = 3; // junto al único paso entre las dos mitades de cada piso
const GRANDES = ['Quick Claw', 'Bright Powder', "King's Rock"], PREMIOS = ['Rare Candy', 'PP Up', 'Max Revive', 'Ultra Ball']; // en INDIVIDUAL, DOBLE y VARIADO; y los de llegar más tarde

export class TorreDesafio extends Colina {
  sitio = 'desafio';
  titulo = 'TORRE DESAFÍO';
  modos = MODOS_TORRE;
  pisos = PISOS;
  azotea = AZOTEA;
  minutos = [14, 17, 20, 24];
  guarda = ['tiemposTorre', 'torreDesafio'];

  get t() { return this.suyos ??= Object.fromEntries(Object.entries(super.t).map(([k, x]) => [k, typeof x === 'string' ? x.replaceAll('COLINA DESAFÍO', 'TORRE DESAFÍO') : x])); }

  gentePorPiso(p) {
    const vistos = [];
    return PISOS.map((_, f) => {
      const doble = p.modo === 1 || (p.modo === 2 && f % 2 === 1), rival = this.rivales.nuevo({ desafio: Math.min(7, f), i: 0, nivel: p.nivel, cuantos: 2, vistos });
      vistos.push(rival.id);
      return [{ x: EN[0], y: EN[1], dir: EN[2], vista: VISTA, fuera: false, doble, rival }];
    });
  }

  // A una pelea doble hay que ir con dos en pie; si solo te queda uno, es individual
  acepta(j, p) {
    if (p.doble && p.equipo.filter((s) => puedePelear([s])).length < 2) p.doble = false;
    super.acepta(j, p);
  }

  ver() {}
  premio(p) {
    const k = this.minutos.findIndex((m) => p.tiempo < m * 60000);
    return this.datos.idObj(k === 0 ? GRANDES[p.modo] : PREMIOS[k < 0 ? PREMIOS.length - 1 : k - 1]);
  }
}
