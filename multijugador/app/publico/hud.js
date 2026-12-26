// Tu equipo a la vista mientras caminas, como en un MMO: a la izquierda, seis casillas chicas con el icono, el
// nombre, el nivel y la barra de PS de cada uno. Con clic se abre la ventana de equipo en ese Pokémon.
import { el, boton, iconoPk, barraPs, psDe, insigniaEstado, marcaShiny } from './piezas.js';

export class HudEquipo {
  // equipo(): tus sets; especies(): datos/combate/especies.json ya cargado (o null); alAbrir(i): clic en el i
  constructor({ raiz, equipo, especies, alAbrir }) {
    Object.assign(this, { raiz, equipo, especies, alAbrir });
    this.visible = false;
    this.firma = '';
  }

  mostrar(visible) {
    this.visible = visible === true;
    this.pintar();
  }

  // Se llama cada vez que el equipo pudo cambiar: solo se rehace si de verdad cambió lo que se ve
  pintar() {
    const equipo = this.visible ? (this.equipo() ?? []).slice(0, 6) : [], especies = this.especies();
    if (!equipo.length || !especies) {
      this.raiz.hidden = true;
      this.firma = '';
      return;
    }
    const firma = JSON.stringify(equipo.map((s) => [s.especie, s.nivel, s.ps, s.estado, s.naturaleza, s.ivs?.[0], s.evs?.[0], s.shiny]));
    if (firma !== this.firma) {
      this.firma = firma;
      this.raiz.replaceChildren(...equipo.map((s, i) => this.casilla(s, especies[s.especie], i)));
    }
    this.raiz.hidden = false;
  }

  casilla(s, e, i) {
    const b = boton('', () => { b.blur(); this.alAbrir(i); }, 'mini');
    const nombre = typeof e?.n === 'string' ? e.n.slice(0, 24) : '???', ps = psDe(s, e);
    if (ps?.[0] === 0) b.classList.add('debilitado');
    const arriba = el('span', 'arriba');
    const n = el('span', 'nombre', nombre), brilla = marcaShiny(s);
    if (brilla) n.append(brilla);
    arriba.append(n, el('span', 'nv', String(s.nivel)));
    const linea = el('span', 'linea-ps');
    const estado = insigniaEstado(s, ps?.[0]);
    if (estado) linea.append(estado);
    if (ps) linea.append(barraPs(ps[0], ps[1]));
    b.append(iconoPk(s.especie, s.shiny), arriba, linea);
    b.title = `${nombre}${s.shiny === true ? ' (shiny)' : ''} · Nv. ${s.nivel}${ps ? ` · ${ps[0]}/${ps[1]} PS` : ''} (clic o E: tu equipo)`;
    b.setAttribute('aria-label', b.title);
    return b;
  }
}
