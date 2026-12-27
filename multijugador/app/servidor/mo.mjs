// Las MO fuera de las peleas. CORTE, GOLPE ROCA y FUERZA quitan obstáculos (árboles y rocas: NPCs con `mo`, los marca
// el extractor): al hablarles, si puedes, el obstáculo se quita unos minutos para todos los de ese mapa (como en el
// juego, que vuelve al salir del mapa) y luego regresa. SURF y CASCADA dejan andar por el agua: las reglas del paso
// están en publico/reglas.js (pasoPosible), las mismas en el navegador, el servidor y herramientas/alcance.mjs.
//
// Una MO se puede usar si alguien de tu equipo sabe el movimiento y, en un proyecto de región, si ya tienes las
// medallas que pide (el `mo` del proyecto: { corte: 2, surf: 5, ... }). En la historia de Mayab no hay MO.
// La BICI va con ellas: con cualquiera en la mochila se pasa por donde solo se puede en bici (`bici` del mapa).
import { MOS, casillaDeEnfrente, pideBici } from '../publico/reglas.js';

export const MOVIMIENTO_MO = { corte: 'Cut', golpe: 'Rock Smash', fuerza: 'Strength', surf: 'Surf', cascada: 'Waterfall', vuelo: 'Fly' };
export const NOMBRE_MO = { corte: 'CORTE', golpe: 'GOLPE ROCA', fuerza: 'FUERZA', surf: 'SURF', cascada: 'CASCADA', vuelo: 'VUELO' };
export const BICIS = ['Bicycle', 'Mach Bike', 'Acro Bike'];
const OBSTACULOS = new Set(['corte', 'golpe', 'fuerza']);
export const QUITADO_MS = 150000; // lo que dura quitado un obstáculo
const REINTENTO_MS = 5000; // si alguien está parado donde iba a volver, se espera
const HECHO = {
  corte: (p) => `¡${p} usó CORTE y cortó el árbol!`,
  golpe: (p) => `¡${p} usó GOLPE ROCA y rompió la roca!`,
  fuerza: (p) => `¡${p} usó FUERZA y apartó la roca!`,
};

export class Mo {
  constructor(juego, datos) {
    this.juego = juego;
    this.datos = datos;
    this.movs = Object.fromEntries(MOS.map((k) => [k, datos ? datos.idMov(MOVIMIENTO_MO[k]) : -1]));
    this.bicis = datos ? BICIS.map((en) => datos.idObj(en)).filter((id) => id > 0) : [];
    this.relojes = new Set();
  }

  activas() { return Boolean(this.datos) && !this.juego.historia; }

  // Cuántas medallas pide esa MO en el proyecto de la región donde está j (0 sin proyecto)
  pide(j, k) { return this.juego.proyectoDe(j)?.resumen?.mo?.[k] ?? 0; }

  // El Pokémon de tu equipo que sabe ese movimiento (para decir quién lo usó), o null
  quien(j, k) {
    const id = this.movs[k];
    return id > 0 ? (j.equipo || []).find((s) => s?.movimientos?.includes(id)) ?? null : null;
  }

  // ¿Lleva una BICI? (de invitado no hay mochila: se tiene de todo)
  tieneBici(j) { return !(j.mochila instanceof Map) || this.bicis.some((id) => j.mochila.has(id)); }

  // Lo que j puede usar ahora: { corte, golpe, fuerza, surf, cascada, vuelo, bici } (true/false)
  puede(j) {
    if (!this.activas()) return {};
    const medallas = this.juego.entrenadores.medallas(j).length;
    return { ...Object.fromEntries(MOS.map((k) => [k, Boolean(this.quien(j, k)) && medallas >= this.pide(j, k)])), bici: this.tieneBici(j) };
  }

  // Al navegador (para que camine igual que el servidor): al entrar, al cambiar el equipo o la mochila y al ganar una medalla
  enviar(j) {
    if (!this.activas()) return;
    const puede = this.puede(j), texto = JSON.stringify(puede);
    if (j.moEnviado === texto) return;
    j.moEnviado = texto;
    this.juego.enviar(j, { t: 'mo', puede });
  }

  // Por qué no se puede (lo que se dice al hablarle a un obstáculo o al empujar contra el agua)
  falta(j, k) {
    const pide = this.pide(j, k), tiene = this.juego.entrenadores.medallas(j).length;
    const partes = [];
    if (!this.quien(j, k)) partes.push(`un POKéMON que sepa ${NOMBRE_MO[k]}`);
    if (tiene < pide) partes.push(`${pide} ${pide === 1 ? 'medalla' : 'medallas'} (tienes ${tiene})`);
    return partes.length ? `Para usar ${NOMBRE_MO[k]} necesitas ${partes.join(' y ')}.` : '';
  }

  // Le hablas a un obstáculo (ya se revisó que está enfrente). true si era uno.
  hablar(j, i) {
    const mapa = this.juego.mapaDe(j);
    const s = this.juego.npcs.de(mapa)[i], k = s?.n?.mo;
    if (!OBSTACULOS.has(k)) return false;
    if (s.quitado || j.pelea) return true;
    const textos = Array.isArray(s.n.textos) ? s.n.textos.slice(0, 2) : [];
    if (!this.activas()) { this.juego.entrenadores.dialogo(j, textos); return true; }
    if (!this.puede(j)[k]) { this.juego.entrenadores.dialogo(j, [...textos, this.falta(j, k)]); return true; }
    const p = this.quien(j, k);
    this.quitar(mapa, i, s);
    const salvaje = k === 'golpe' ? this.juego.peleas.bajoLaRoca(j) : null; // al cerrar el texto, a pelear
    this.juego.entrenadores.dialogo(j, [HECHO[k](this.datos.nombreEspecie(p.especie).toUpperCase())], salvaje ? { seguir: true } : {});
    if (salvaje) j.historiaEspera = { tipo: 'salvaje', tabla: salvaje, mapa: j.mapa, hasta: Date.now() + 60000 };
    this.juego.log(`${j.nombre} usó ${NOMBRE_MO[k]} en ${mapa.nombre} (${mapa.id})`);
    this.juego.historiaDe(j)?.cine?.alRomper(j, s.x, s.y); // la que cerraba el TÚNEL FERVERGAL
    return true;
  }

  quitar(mapa, i, s) {
    s.quitado = true;
    this.juego.npcs.avisar(mapa, i, s);
    this.volver(mapa, i, s, QUITADO_MS);
  }

  // Regresa a su lugar cuando pasa el tiempo y no hay nadie parado ahí
  volver(mapa, i, s, ms) {
    const reloj = setTimeout(() => {
      this.relojes.delete(reloj);
      const ocupado = [...this.juego.jugadores.values()].some((j) => j.mapa === mapa.id && j.x === s.x && j.y === s.y)
        || this.juego.npcs.de(mapa).some((o) => o && o !== s && !o.quitado && o.x === s.x && o.y === s.y);
      if (ocupado) { this.volver(mapa, i, s, REINTENTO_MS); return; }
      s.quitado = false;
      this.juego.npcs.avisar(mapa, i, s);
    }, ms);
    reloj.unref?.();
    this.relojes.add(reloj);
  }

  // Empujaste contra el agua o una cascada sin poder usarla: por qué (como mucho un aviso cada 3 s)
  avisarAgua(j, k) {
    if (!this.activas()) return;
    const texto = this.falta(j, k);
    if (texto) this.juego.aviso(j, texto);
  }

  // Quien está mirando el agua y le habla: lo mismo que empujar contra ella (o contra un paso de BICI)
  mirarAgua(j, mapa, esAgua, esCascada) {
    const [x, y] = casillaDeEnfrente(mapa, j.x, j.y, j.dir);
    if (pideBici(mapa, x, y, j.dir)) { if (this.activas() && !this.tieneBici(j)) this.juego.aviso(j, 'Por aquí solo se pasa en BICI. Consigue una y llévala en la mochila.'); }
    else if (esCascada(mapa, x, y)) this.avisarAgua(j, 'cascada');
    else if (esAgua(mapa, x, y)) this.avisarAgua(j, 'surf');
  }

  cerrar() { for (const r of this.relojes) clearTimeout(r); this.relojes.clear(); }
}
