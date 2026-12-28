// Las partidas: juegos con sus reglas aparte del camino (la PARTIDA SAFARI, el concurso de bichos...). Mientras juegas una,
// `j.partida` = { tipo, ... } manda en tus peleas, tus pasos y tus salidas, y arriba sale un marcador con cómo vas.
// Cada una está en servidor/partidas/<tipo>.mjs y pone lo que necesita de aquí (todo es opcional):
//   mapas        Set de dónde se juega: fuera de ahí se acaba sola (alIrse)
//   hablar, seguir   quien te apunta (un regalo con `partida`: hallazgos.mjs te trae hasta aquí)
//   lado, tabla  con qué peleas contra un salvaje, y cuáles salen en la hierba
//   alPisar, puerta, alTerminar, trasPelea, alAgotar   true si ya se encargó
//   marcador     { titulo, lineas } de lo que se ve arriba; con p.hasta también corre el tiempo
//   lugar        dónde te quedas si te desconectas (y si vuelves pronto, sigues donde ibas)
//   alReanudar, alCerrar   volviste, o se apaga el servidor
//   servidor -> navegador   { t: 'marcador', titulo, lineas, ms? } | { t: 'marcador' } se quita
import { Safari } from './partidas/safari.mjs';
import { Bichos } from './partidas/bichos.mjs';
import { Frente } from './partidas/frente.mjs';

const VUELVE_MS = 600000; // cuánto se te guarda si se te va la conexión

export class Partidas {
  constructor(juego, datos, crudo) {
    this.juego = juego;
    this.datos = datos;
    this.guardadas = new Map(); // cuenta -> { partida, lugar, hasta }
    const d = { ...(crudo?.partidas ?? {}), frente: crudo?.frente };
    this.tipos = !datos ? {} : Object.fromEntries(Object.entries({ safari: Safari, bichos: Bichos, frente: Frente }).flatMap(([k, C]) => (d[k] ? [[k, new C(this, d[k])]] : [])));
  }

  tiene(r) { return Boolean(r?.partida); }
  de(j) { return j.partida ? this.tipos[j.partida.tipo] : null; }

  // ------------------------------------------------------------ para las de servidor/partidas/

  decir(j, textos, extra) { this.juego.entrenadores.dialogo(j, textos.map((t) => t.replaceAll('{JUGADOR}', j.nombre)), extra); }

  // Lo dice y espera: vuelve por seguir() con `fase`, al cerrar el diálogo o con la opción elegida
  esperar(j, textos, e, extra = {}) {
    this.decir(j, textos, { ...extra, seguir: true });
    this.juego.hallazgos.esperar(j, { tipo: 'regalo', ...e });
  }

  preguntar(j, textos, e, opciones = ['SÍ', 'NO']) { this.esperar(j, textos, e, { opciones }); }

  empezar(j, partida) {
    this.quitarReloj(j.partida);
    j.partida = partida;
    this.ponerReloj(j);
    this.enviar(j);
  }

  terminar(j) {
    if (!j.partida) return;
    this.quitarReloj(j.partida);
    j.partida = null;
    this.enviar(j);
  }

  ponerReloj(j) {
    const p = j.partida;
    if (!p?.hasta) return;
    p.reloj = setTimeout(() => { if (j.partida === p && !j.pelea) this.de(j).alAgotar?.(j, p); }, Math.max(0, p.hasta - Date.now()));
    p.reloj.unref?.();
  }

  quitarReloj(p) { if (p?.reloj) { clearTimeout(p.reloj); p.reloj = null; } }

  enviar(j) {
    const p = j.partida, m = p && this.de(j).marcador?.(j, p);
    this.juego.enviar(j, m ? { t: 'marcador', ...m, ...(p.hasta ? { ms: Math.max(0, p.hasta - Date.now()) } : {}) } : { t: 'marcador' });
  }

  // Un objeto de premio: [textos], y dónde suena la fanfarria
  premio(j, obj, n = 1) {
    const mo = this.juego.mochila, cabe = mo.cabe(j, obj, n);
    if (cabe) { mo.sumar(j, obj, n); this.juego.hallazgos.guardar(j); mo.enviar(j, ''); }
    return cabe ? [`¡${j.nombre} obtuvo ${this.juego.hallazgos.llama(obj, n)}!`] : [`¡Has ganado ${this.juego.hallazgos.llama(obj, n)}!\fPero no te cabe en la MOCHILA…`];
  }

  // ------------------------------------------------------------ lo que llama el resto del servidor

  hablar(j, clave, r) { return this.tipos[r.partida]?.hablar(j, clave, r); }
  seguir(j, m, e) { return this.tipos[e.partida]?.seguir(j, m, e); }

  // Con qué peleas contra un salvaje (null: con lo tuyo de siempre) y cuáles salen
  lado(j) { return j.partida ? this.de(j).lado?.(j, j.partida) ?? null : null; }
  tabla(j, tabla) { return j.partida && tabla ? this.de(j).tabla?.(j, j.partida) ?? tabla : tabla; }

  alPisar(j) { return Boolean(j.partida && this.de(j).alPisar?.(j, j.partida)); }
  puerta(j, origen, i) { return Boolean(j.partida && this.de(j).puerta?.(j, j.partida, origen, i)); }

  // Terminó una pelea: true si la partida se encarga de todo lo que deja
  alTerminar(j, pelea, lado) { return Boolean(j.partida && pelea.partida === j.partida.tipo && this.de(j).alTerminar?.(j, j.partida, pelea, lado)); }
  trasPelea(j) { if (j.partida) this.de(j).trasPelea?.(j, j.partida); }

  alLlegar(j, mapa) {
    const t = this.de(j), p = j.partida;
    if (!t || t.mapas.has(mapa.id)) return;
    this.terminar(j);
    t.alIrse?.(j, p, mapa);
  }

  // Se desconectó: si vuelve pronto, sigue donde iba
  alSalir(j) {
    const p = j.partida;
    if (!p) return;
    this.quitarReloj(p);
    j.partida = null;
    if (j.cuenta && !p.fin) this.guardadas.set(j.cuenta, { partida: p, lugar: { mapa: j.mapa, x: j.x, y: j.y, dir: j.dir, elev: j.elev, surf: j.surf }, hasta: Date.now() + VUELVE_MS });
  }

  // ¿En ese mapa cada quien está solo? (las salas del FRENTE BATALLA)
  aSolas(mapa) { return this.tipos.frente?.mapas.has(mapa) ?? false; }

  // Dónde se guarda que está (null: donde está)
  lugar(j) { return j.partida ? this.de(j).lugar?.(j, j.partida) ?? null : null; }

  // Volvió: su partida, y dónde iba (o null)
  alVolver(j) {
    const g = j.cuenta && this.guardadas.get(j.cuenta), ahora = Date.now();
    for (const [c, v] of this.guardadas) if (v.hasta < ahora || c === j.cuenta) this.guardadas.delete(c);
    if (!g || g.hasta < ahora || (g.partida.hasta && g.partida.hasta < ahora) || !this.juego.mapas.has(g.lugar.mapa)) return null;
    j.partida = g.partida;
    this.ponerReloj(j);
    return g.lugar;
  }

  reanudar(j) {
    if (!j.partida) return;
    this.enviar(j);
    this.de(j).alReanudar?.(j, j.partida);
  }

  cerrar() {
    for (const j of this.juego.jugadores.values()) {
      this.quitarReloj(j.partida);
      if (j.partida) this.de(j).alCerrar?.(j.cuenta, j);
    }
    for (const [c, g] of this.guardadas) this.tipos[g.partida.tipo]?.alCerrar?.(c);
  }
}
