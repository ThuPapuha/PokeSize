// Lo que comparten la PIRÁMIDE BATALLA y la COLINA DESAFÍO (publico/reglas.js deCuadros arma sus pisos): entrenadores que
// te ven al pasar y vienen a retarte. Cada quien tiene los suyos: son huecos del mapa (los NPC desde GENTE) que se llenan solo para él.
//   g = { x, y, dir, vista, fuera (ya le ganaste), rival: { clase, nombre, s, foto, sets } }
export const HUECO = 90;

export class Laberinto {
  constructor(frente) { Object.assign(this, { frente, juego: frente.juego, datos: frente.datos, rivales: frente.rivales, partidas: frente.partidas }); }

  esperar(j, p, textos, extra) { this.partidas.esperar(j, textos.flat().filter(Boolean), { partida: 'frente', fase: p.fase }, extra); }
  decir(j, textos, extra) { this.partidas.decir(j, textos.flat().filter(Boolean), extra); }
  refrescar(j, suena = null) { this.juego.acertijos.refrescar(j, suena); this.partidas.enviar(j); }

  // ¿Quién te ve desde donde está? [cuál, cuántos pasos da] o null
  quienVe(j, gente) {
    const mapa = this.juego.mapaDe(j), lista = this.juego.npcs.de(mapa);
    for (const [k, g] of gente.entries()) {
      const s = g.fuera ? null : lista[this.indice(mapa, k)];
      if (!s || s.quitado) continue;
      const pasos = this.juego.entrenadores.pasosHasta(mapa, lista, Object.assign(Object.create(s), { n: { ...s.n, vista: g.vista } }), j);
      if (pasos >= 0) return [k, pasos];
    }
    return null;
  }

  indice(mapa, k) { return mapa.npcs.findIndex((n) => n?.i === HUECO + k); }

  // Viene (el navegador lo hace caminar) y te dice lo suyo; al cerrarlo, a pelear
  reta(j, p, k, g, pasos = -1) {
    p.fase = 'sala';
    p.contra = k;
    p.rival = g.rival;
    p.doble = g.doble === true;
    g.frase ??= this.rivales.frase();
    if (pasos >= 0) {
      j.visto = { mapa: j.mapa, hasta: Date.now() + 1200 + pasos * 300 };
      this.juego.enviar(j, { t: 'te_vio', i: this.indice(this.juego.mapaDe(j), k), pasos, dir: g.dir });
    }
    this.esperar(j, p, [`${[g.rival.clase, g.rival.nombre].filter(Boolean).join(' ')}: ${g.frase}`]);
    return true;
  }

  // Cerraste lo que dijo
  acepta(j, p) {
    j.visto = null;
    if (!this.frente.puedePelear(p)) this.frente.acabar(j, p, false); else this.frente.pelear(j, p);
  }
}
