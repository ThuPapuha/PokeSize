// Las MO fuera de las peleas. Con FUERZA se empujan las rocas (servidor/rocas.mjs). CORTE y GOLPE ROCA quitan obstáculos
// (árboles y rocas: NPCs con `mo`, los marca el extractor): al hablarles, si puedes, el obstáculo se quita unos minutos para todos los de ese mapa (como en el
// juego, que vuelve al salir del mapa) y luego regresa. SURF y CASCADA dejan andar por el agua: las reglas del paso
// están en publico/reglas.js (pasoPosible), las mismas en el navegador, el servidor y herramientas/alcance.mjs. Con BUCEO se
// baja al fondo desde el agua honda y se vuelve a subir (A sin nada enfrente, o la tecla U).
//
// Una MO se puede usar si alguien de tu equipo sabe el movimiento y, en un proyecto de región, si ya tienes las
// medallas que pide (el `mo` del proyecto: { corte: 2, surf: 5, ... }). En la historia de Mayab no hay MO.
// La BICI va con ellas: con cualquiera en la mochila te montas (tecla U) y vas más rápido, y te subes solo donde solo se
// pasa en bici (`bici` del mapa), así que con llevarla nunca te quedas sin paso.
import { MOS, DIRECCIONES, casillaDeEnfrente, pideBici, conBici, biciTras, celda, cruce, warpEn, pasoPosible, bucearEn, cabeBuceando } from '../publico/reglas.js';
import { esRoca } from './rocas.mjs';

export const MOVIMIENTO_MO = { corte: 'Cut', golpe: 'Rock Smash', fuerza: 'Strength', surf: 'Surf', cascada: 'Waterfall', vuelo: 'Fly', buceo: 'Dive' };
export const NOMBRE_MO = { corte: 'CORTE', golpe: 'GOLPE ROCA', fuerza: 'FUERZA', surf: 'SURF', cascada: 'CASCADA', vuelo: 'VUELO', buceo: 'BUCEO' };
export const BICIS = ['Bicycle', 'Mach Bike', 'Acro Bike'];
const OBSTACULOS = new Set(['corte', 'golpe', 'fuerza']);
export const QUITADO_MS = 150000; // lo que dura quitado un obstáculo
const REINTENTO_MS = 5000; // si alguien está parado donde iba a volver, se espera
const DONDE_BICI = {
  hoenn: 'ANACLETO regala una en su tienda de CIUDAD MALVALONA.',
  kanto: 'El presidente del CLUB DE FANS de CIUDAD CARMÍN te da un BONO: cámbialo en la TIENDA de BICIS de CIUDAD CELESTE.',
  johto: 'En la TIENDA de BICIS de CIUDAD TRIGAL te prestan una.',
};
const HECHO = {
  corte: (p) => `¡${p} usó CORTE y cortó el árbol!`,
  golpe: (p) => `¡${p} usó GOLPE ROCA y rompió la roca!`,
  fuerza: (p) => `¡${p} usó FUERZA y apartó la roca!`,
};
const EMPUJA = (p) => [`¡${p} usó FUERZA!`, '¡Ahora puedes empujar las rocas! Camina hacia una para moverla.'];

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
  tieneBici(j) { return !(j.mochila instanceof Map) || this.bicis.some((id) => j.mochila.has(id)) || Boolean(j.biciPrestada && j.biciPrestada === j.mapa); }

  // Cambiaste de casilla o de mapa: ¿sigues en la BICI?
  alMover(j, mapa) {
    if (j.biciPrestada && j.biciPrestada !== j.mapa) { j.biciPrestada = null; this.enviar(j); }
    j.bici = this.activas() && biciTras(mapa, j.x, j.y, Boolean(j.bici), Boolean(j.surf), this.tieneBici(j));
  }

  // Te montas o te bajas (tecla U o su botón)
  montar(j, si) {
    const mapa = this.juego.mapaDe(j), no = (texto) => { this.juego.enviar(j, { t: 'bici', id: j.id, montado: Boolean(j.bici) }); this.juego.enviar(j, { t: 'aviso', texto }); };
    if (!this.activas()) return no('Aquí no se usa la BICI.');
    if (si && !this.tieneBici(j)) return no(this.dondeBici(j));
    if (si && j.surf) return no('En el agua no se puede usar la BICI.');
    if (si && !conBici(mapa)) return no('Aquí adentro no se puede usar la BICI.');
    if (!si && conBici(mapa) && mapa.biciMap?.has(j.y * mapa.ancho + j.x)) return no('Aquí no te puedes bajar de la BICI.');
    j.bici = si;
    this.juego.difundirEn(j.mapa, { t: 'bici', id: j.id, montado: si });
    return undefined;
  }

  dondeBici(j) { return `Todavía no tienes una BICI. ${DONDE_BICI[this.juego.mapaDe(j)?.region ?? j.region] ?? ''}`.trim(); }

  // ¿No hay por dónde salir de aquí a pie? (quien pasó sin BICI antes de que hiciera falta, o se echó al agua desde un borde
  // alto). Solo mira el suelo: la gente, los árboles y las rocas no cuentan, y basta con llegar a cualquier salida del mapa.
  atrapado(j, mapa, desde = j) {
    if (!mapa || (!desde.surf && !mapa.biciMap?.size) || !((mapa.warps ?? []).some(Boolean) || mapa.conexiones?.length)) return false;
    const puede = { surf: true, cascada: true, bici: false }, visto = new Set(), cola = [];
    const pon = (x, y, elev, surf) => { const k = `${x},${y},${elev},${surf}`; if (!visto.has(k)) { visto.add(k); cola.push([x, y, elev, surf]); } };
    pon(desde.x, desde.y, desde.elev, Boolean(desde.surf));
    for (let i = 0; i < cola.length && i < 60000; i++) {
      const [x, y, elev, surf] = cola[i];
      if (warpEn(mapa, x, y, elev) >= 0) return false;
      for (const [dir, [dx, dy]] of Object.entries(DIRECCIONES)) {
        const nx = x + dx, ny = y + dy;
        if (celda(mapa, nx, ny) === null) { if (cruce(mapa, nx, ny)) return false; continue; }
        if (mapa.puertasSet.has(ny * mapa.ancho + nx)) return false;
        const r = pasoPosible(mapa, x, y, nx, ny, Number(dir), { elev, surf }, puede);
        if (r) pon(r.x, r.y, r.elev, r.surf);
      }
    }
    return true;
  }

  // BUCEO: baja al fondo desde el agua honda, o sale. Primero pregunta, como en el juego. false si aquí no se bucea
  bucear(j) {
    const mapa = this.juego.mapaDe(j), a = bucearEn(mapa, j.x, j.y), t = this.juego.entrenadores;
    if (!this.activas() || j.pelea || j.visto) return false;
    if (!a) {
      if (!mapa.sumergido) return false;
      t.dialogo(j, ['Aquí arriba hay un techo de roca: no se puede salir. Busca una parte más clara.']);
      return true;
    }
    if (!mapa.sumergido && !this.puede(j).buceo) { t.dialogo(j, ['El mar es muy profundo aquí…', this.falta(j, 'buceo')]); return true; }
    const p = this.quien(j, 'buceo'), nombre = p ? this.datos.nombreEspecie(p.especie).toUpperCase() : null;
    const pregunta = mapa.sumergido ? ['La luz se cuela desde arriba. ¿Quieres salir a la superficie?'] : ['El mar es muy profundo aquí. ¿Quieres usar BUCEO?'];
    this.juego.acertijos.preguntar(j, pregunta, () => this.alFondo(j, mapa, a, nombre));
    return true;
  }

  alFondo(j, mapa, a, nombre) {
    const destino = this.juego.mapas.get(a.a), sigue = bucearEn(this.juego.mapaDe(j), j.x, j.y), historia = this.juego.historiaDe(j);
    if (j.mapa !== mapa.id || sigue?.a !== a.a || sigue.x !== a.x || sigue.y !== a.y || j.visto) return; // se movió mientras contestaba
    if (!destino || !cabeBuceando(destino, a.x, a.y)) return this.juego.aviso(j, mapa.sumergido ? 'Justo arriba hay tierra: por aquí no se sale.' : 'Justo abajo hay rocas: por aquí no se baja.');
    if (historia && !historia.puedeEntrar(j, destino)) return this.juego.aviso(j, historia.avisoCerrado(destino));
    if (this.juego.npcs.en(destino, a.x, a.y, j)) return this.juego.aviso(j, 'Hay alguien justo ahí. Muévete un poco.');
    if (!this.juego.teletransportar(j, a.a, a.x, a.y, j.dir)) return undefined;
    if (nombre && !mapa.sumergido) this.juego.log(`${j.nombre} usó BUCEO con ${nombre} en ${mapa.nombre} (${mapa.id})`);
    return undefined;
  }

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
    if (k === 'fuerza' && esRoca(mapa, i) && this.juego.acertijos.fuerza(j, EMPUJA(this.datos.nombreEspecie(p.especie).toUpperCase()))) return true;
    this.quitar(mapa, i, s);
    const salvaje = k === 'golpe' ? this.juego.peleas.bajoLaRoca(j) : null; // al cerrar el texto, a pelear
    const hallado = k === 'golpe' && !salvaje ? this.juego.hallazgos?.bajoRoca(j) ?? [] : [];
    this.juego.entrenadores.dialogo(j, [HECHO[k](this.datos.nombreEspecie(p.especie).toUpperCase()), ...hallado], salvaje ? { seguir: true } : hallado.length ? { fan: [1, 370] } : {});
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
    if (pideBici(mapa, x, y, j.dir)) {
      if (!this.activas() || this.tieneBici(j)) return;
      if (!this.atrapado(j, mapa)) { this.juego.aviso(j, `Por aquí solo se pasa en BICI. ${this.dondeBici(j)}`); return; }
      j.biciPrestada = j.mapa; // hasta que salga de este mapa
      this.enviar(j);
      this.juego.aviso(j, 'Sin BICI no podrías salir de aquí: te prestamos una hasta que salgas de este lugar.');
    }
    else if (esCascada(mapa, x, y)) this.avisarAgua(j, 'cascada');
    else if (esAgua(mapa, x, y)) this.avisarAgua(j, 'surf');
  }

  cerrar() { for (const r of this.relojes) clearTimeout(r); this.relojes.clear(); }
}
