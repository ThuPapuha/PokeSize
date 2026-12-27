// VUELO fuera de las peleas: desde el mapa de la región (tecla G) vuelas a un pueblo que ya conoces y caes frente a su
// Centro Pokémon, como en el juego. Hace falta lo de cualquier MO (servidor/mo.mjs): un POKéMON de tu equipo que sepa
// VUELO y las medallas que pide la región (el `mo` del proyecto).
//   navegador -> servidor   { t: 'vuelo' }  pregunta a dónde se puede;  { t: 'volar', lugar }  vuela
//   servidor -> navegador   { t: 'vuelo', puede, motivo?, lugares: [{ lugar, nombre, mapa }] }
import { DIRECCIONES, celda, esAgua, puedePisar } from '../publico/reglas.js';
import { REGION_ISLA } from './coliseo.mjs';

export const TIPOS_VUELO = new Set(['vuelo', 'volar']);

export class Vuelo {
  constructor(juego, datos) {
    this.juego = juego;
    this.datos = datos;
    this.porRegion = new Map();
  }

  // Dónde se cae en cada pueblo de una región: Map lugar -> { lugar, nombre, mapa, x, y }
  sitios(region) {
    if (this.porRegion.has(region)) return this.porRegion.get(region);
    const r = new Map(), mapas = this.juego.mapas;
    for (const m of mapas.values()) {
      if (m.region !== region || !m.lugar || !(m.npcs ?? []).some((n) => n?.enfermera)) continue;
      for (const w of m.warps ?? []) {
        const fuera = mapas.get(w?.a), p = fuera?.warps?.[w.w];
        if (!p || fuera.interior || fuera.lugar !== m.lugar) continue;
        const suelo = this.suelo(fuera, p.x, p.y);
        // con dos Centros (COLOSALIA), el de más abajo: al otro se llega por la CALLE VICTORIA
        if (suelo && !(r.get(m.lugar)?.y >= suelo[1])) r.set(m.lugar, { lugar: m.lugar, nombre: fuera.nombre, mapa: fuera.id, x: suelo[0], y: suelo[1] });
        break;
      }
    }
    // el pueblo donde empieza la historia no tiene Centro: se cae cerca de su entrada
    const inicio = mapas.get(this.juego.porRegion.get(region)?.inicio ?? this.juego.proyecto?.inicio);
    const pueblo = inicio?.region === region && inicio.lugar ? [...mapas.values()].find((m) => !m.interior && m.region === region && m.lugar === inicio.lugar) : null;
    if (pueblo && !r.has(pueblo.lugar)) {
      const puerta = (pueblo.warps ?? []).find((w) => w?.tipo === 'puerta'), suelo = puerta && this.suelo(pueblo, puerta.x, puerta.y);
      if (suelo) r.set(pueblo.lugar, { lugar: pueblo.lugar, nombre: pueblo.nombre, mapa: pueblo.id, x: suelo[0], y: suelo[1] });
    }
    this.porRegion.set(region, r);
    return r;
  }

  // La casilla libre más cercana delante de esa puerta
  suelo(m, x, y) {
    const libre = (a, b) => celda(m, a, b) !== null && puedePisar(m, a, b, 0) && !esAgua(m, a, b) && !this.juego.npcs.en(m, a, b);
    const [, dy] = DIRECCIONES[1];
    return [[x, y + dy], [x, y + 2 * dy], [x - 1, y + dy], [x + 1, y + dy]].find(([a, b]) => libre(a, b)) ?? null;
  }

  // A dónde puede volar j: los pueblos que ya conoce y que la historia no le cierra (sin cuenta, todos)
  lugares(j) {
    const region = this.juego.mapaDe(j)?.region, h = this.juego.historiaDe(j), activa = Boolean(h?.activa(j));
    return [...this.sitios(region).values()].filter((s) => {
      const m = this.juego.mapas.get(s.mapa);
      return !this.juego.otraRegion(j, m) && (!activa || (j.historia.visitados.has(s.lugar) && h.puedeEntrar(j, m) && h.conectado(j, m)));
    });
  }

  // Por qué no puede volar ahora mismo ('' si puede)
  motivo(j) {
    const { mo } = this.juego, mapa = this.juego.mapaDe(j), h = this.juego.historiaDe(j);
    if (!mo.activas() || !this.juego.proyectoDe(j)) return 'Aquí no se puede usar VUELO.';
    if (mapa.region === REGION_ISLA) return 'De la ISLA COLISEO se sale en barco.';
    if (!mo.puede(j).vuelo) return mo.falta(j, 'vuelo');
    if (j.pelea) return 'No puedes irte en plena pelea.';
    if (j.trato) return 'Termina el intercambio antes de volar.';
    if (h?.eventos?.enEscena(j) || h?.eventos?.rescate(j) || (j.historiaEspera && j.historiaEspera.hasta > Date.now())) return 'Termina lo que estás haciendo antes de volar.';
    return this.alAire(mapa) ? '' : 'Desde aquí no se puede volar: sal al aire libre.';
  }

  // Pueblos, rutas y el mar (`cielo`, del tipo de mapa de la ROM). Con datos de antes, que no lo traen: lo que no es un interior
  alAire(mapa) {
    this.conCielo ??= [...this.juego.mapas.values()].some((m) => m.cielo === true);
    return this.conCielo ? mapa.cielo === true : !mapa.interior;
  }

  enviar(j) {
    const motivo = this.motivo(j);
    this.juego.enviar(j, {
      t: 'vuelo', puede: !motivo, ...(motivo ? { motivo } : {}),
      lugares: this.lugares(j).map(({ lugar, nombre, mapa }) => ({ lugar, nombre, mapa })),
    });
  }

  mensaje(j, m) {
    if (m.t === 'vuelo') return this.enviar(j);
    const motivo = this.motivo(j);
    if (motivo) return this.juego.error(j, 'vuelo', motivo);
    const s = this.lugares(j).find((q) => q.lugar === m.lugar);
    if (!s) return this.juego.error(j, 'vuelo', 'Todavía no puedes volar a ese lugar.');
    const p = this.juego.mo.quien(j, 'vuelo');
    if (!this.juego.teletransportar(j, s.mapa, s.x, s.y, 1)) return this.juego.error(j, 'vuelo', 'Ahora no puedes volar a ese lugar.');
    this.juego.enviar(j, { t: 'aviso', texto: `¡${this.datos.nombreEspecie(p.especie).toUpperCase()} usó VUELO!` });
    return undefined;
  }
}
