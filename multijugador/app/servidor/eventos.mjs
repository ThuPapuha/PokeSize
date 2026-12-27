// Lo que cada región cuida mientras corre su historia: que nadie se mueva en plena escena ni aparezca en un lugar que la
// historia todavía (o ya) no abre. Hoenn agrega lo suyo (servidor/hoenn.mjs); en Kanto y Johto basta con esto.
export class EventosRegion {
  constructor(historia) { this.h = historia; }

  // ¿Está encerrado en un rescate? (solo el de la RUTA 101 de Hoenn)
  rescate() { return false; }

  // Llegó a un mapa y ahí no empieza ninguna escena
  llegada() {}

  // ¿Algo le impide pisar (x, y)? (ya se lo dijo)
  bloquea() { return false; }

  // Le habló al reloj de su cuarto
  reloj() {}

  // En una escena, o a punto de empezar la pelea de una: no se mueve ni habla con nadie más
  enEscena(j) {
    if (!this.h.activa(j)) return false;
    const espera = j.historiaEspera;
    return j.escena?.mapa === j.mapa || this.h.cine?.activa(j) === true || Boolean(j.pelea?.historia)
      || (espera?.mapa === j.mapa && espera.hasta > Date.now() && espera.tipo === 'pelea');
  }

  // Al entrar al juego: si donde se quedó ahora está cerrado (o ya no tiene salida), aparece en su último Centro POKéMON o,
  // si no ha ido a ninguno, en su casa. null: donde estaba.
  reanudar(j) {
    const h = this.h, m = h.juego.mapaDe(j);
    if (!h.activa(j) || !m || m.region !== h.region.id || h.conectado(j, m)) return null;
    const c = h.juego.mochila?.ultimoCentro(j) ?? h.sitios.puntos?.casa, mc = c && h.juego.mapas.get(c.mapa);
    return mc ? { mapa: mc, x: c.x, y: c.y, dir: c.dir ?? 2 } : null;
  }
}
