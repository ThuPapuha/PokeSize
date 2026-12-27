// La PARTIDA SAFARI de la RUTA 121 (HOENN): pagas 500 $ y te dan 30 SAFARI BALLS y 500 pasos. En QUETZAL la ZONA SAFARI es una
// zona más (gratis y con tus BALLS) y sigue siéndolo: la partida es para quien quiera jugarla. Se pelea con tu equipo, pero
// contra los salvajes solo valen esas BALLS. Se acaba sin BALLS, sin pasos o al salir.
import { MAX_CAJA } from '../historia.mjs';

const PRECIO = 500, BALLS = 30, PASOS = 500;
const ENTRADA = '23.0', PUERTA = 0, AL_ACABAR = [2, 5, 1]; // de la caseta, y dónde te dejan
export const ZONA_SAFARI = ['26.0', '26.1', '26.2', '26.3', '26.11', '26.12', '26.13'];

export class Safari {
  constructor(partidas, textos) {
    this.partidas = partidas;
    this.juego = partidas.juego;
    this.t = textos;
    this.mapas = new Set(ZONA_SAFARI);
    this.ball = partidas.datos.idObj('Safari Ball');
  }

  hablar(j, clave, r) { this.partidas.preguntar(j, r.antes, { partida: 'safari', fase: 'paga' }); }

  seguir(j, m, e) {
    const { t, partidas } = this;
    if (e.fase === 'paga') {
      if (m.opcion !== 0) return partidas.decir(j, t.no);
      if (j.dinero < PRECIO) return partidas.decir(j, t.pobre);
      if ((j.caja ?? []).length >= MAX_CAJA) return partidas.decir(j, t.lleno);
      return partidas.esperar(j, [...t.cobra, ...t.toma, ...t.recibe, ...t.empieza], { partida: 'safari', fase: 'entra' }, { fan: [2, 370] });
    }
    if (e.fase === 'entra') {
      if (j.dinero < PRECIO || j.mapa !== ENTRADA) return undefined;
      j.dinero -= PRECIO;
      this.juego.hallazgos.guardar(j);
      this.juego.mochila.enviar(j, '');
      this.juego.log?.(`${j.nombre} empieza una PARTIDA SAFARI`);
      this.juego.viajar(j, this.juego.mapaDe(j), PUERTA);
      return this.mapas.has(j.mapa) ? partidas.empezar(j, { tipo: 'safari', mochila: new Map([[this.ball, BALLS]]), pasos: PASOS }) : undefined;
    }
    if (e.fase !== 'sale' || j.partida?.tipo !== 'safari') return undefined;
    return m.opcion === 0 ? this.acabar(j, t.adios) : partidas.decir(j, t.sigue);
  }

  quedan(p) { return p.mochila.get(this.ball) ?? 0; }

  lado(j, p) { return { nombre: j.nombre, equipo: j.equipo, mochila: p.mochila, caja: true, deJuego: true }; }

  marcador(j, p) { return { titulo: 'PARTIDA SAFARI', lineas: [`SAFARI BALLS: ${this.quedan(p)}`, `Pasos: ${p.pasos}`] }; }

  alPisar(j, p) {
    p.pasos--;
    if (p.pasos <= 0) { this.acabar(j, this.t.pasos); return true; }
    if (p.pasos % 5 === 0 || p.pasos < 20) this.partidas.enviar(j);
    return false;
  }

  trasPelea(j, p) {
    if (this.quedan(p) <= 0) this.acabar(j, this.t.balls);
    else this.partidas.enviar(j);
  }

  puerta(j, p, origen, i) {
    if (origen.warps[i].a !== ENTRADA) return false;
    this.partidas.preguntar(j, this.t.dentro, { partida: 'safari', fase: 'sale' });
    return true;
  }

  alIrse(j) { this.juego.enviar(j, { t: 'aviso', texto: 'Saliste de la ZONA SAFARI: tu partida ha terminado.' }); }

  acabar(j, textos) {
    this.partidas.terminar(j);
    this.juego.teletransportar(j, ENTRADA, ...AL_ACABAR);
    this.partidas.decir(j, textos);
  }
}
