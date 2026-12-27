// El CONCURSO DE CAPTURA DE BICHOS del PARQUE NACIONAL (JOHTO), con las reglas de QUETZAL: solo el primer POKéMON de tu equipo,
// 8 minutos, 30 SAFARI BALLS y cinco capturas como mucho. Todas se van a tu caja; puntúa la mejor contra las de otros tres
// concursantes, y hay premio hasta para el cuarto. Al salir tu equipo queda como estaba (sin la experiencia ganada).
import { validarEquipo, sinSalud, puedePelear } from '../combate/pokemon.mjs';
import { MAX_CAJA } from '../historia.mjs';

const TIEMPO = 480000, BALLS = 30, CAPTURAS = 5;
const PARQUE = '34.121', FUERA = '34.52', JUECES = [20, 28, 1];
// Por qué lado entras: dónde apareces dentro, y a dónde sales
const LADOS = [{ entra: [13, 49, 2], sale: [7, 2, 1] }, { entra: [40, 19, 3], sale: [35, 7, 4] }];
const RIVALES = ['ED', 'SHAUN', 'BARRY', 'BELINDA'];
const SHINY = 1500;
const SE_ACABO = '¡Ding, dong! ¡Se acabó el tiempo!\nEl concurso ha terminado.';

// Los puntos de una captura: nivel, IV, puntos base, lo difícil que es de atrapar, lo rara que es y si es shiny
export function puntosDe(datos, set, extra = 0) {
  const e = datos.especie(set.especie), suma = (l) => l.reduce((a, b) => a + b, 0);
  return set.nivel * 20 + suma(set.ivs) * 3 + suma(e.b) + (255 - (e.c ?? 45)) * 2 + extra + (set.shiny ? SHINY : 0);
}

export class Bichos {
  constructor(partidas, d) {
    this.partidas = partidas;
    this.juego = partidas.juego;
    this.datos = partidas.datos;
    this.d = d;
    this.mapas = new Set([PARQUE]);
    this.ball = this.datos.idObj('Safari Ball');
    this.especies = d.tabla.filter(([sp]) => this.datos.especie(sp));
    this.extra = new Map(this.especies.map(([sp, , , , x]) => [sp, x]));
    this.tablas = this.especies.map(([sp, min, max]) => ({ tasa: 20, ranuras: [[min, max, sp]], pesos: [100] }));
    this.total = this.especies.reduce((n, v) => n + v[3], 0);
  }

  azar(n) { return Math.floor(Math.random() * n); }

  // Una de las 41 especies, según su peso
  cual() {
    let r = this.azar(this.total);
    return this.especies.findIndex((v) => (r -= v[3]) < 0);
  }

  hablar(j, clave, r) {
    if (r.fin && !j.partida) return this.salir(j, 0); // (se quedó aquí sin concurso)
    return this.partidas.preguntar(j, r.antes, r.fin ? { partida: 'bichos', fase: 'fin', no: r.no } : { partida: 'bichos', fase: 'apunta', lado: r.lado, no: r.no });
  }

  seguir(j, m, e) {
    const { d, partidas } = this, p = j.partida, si = m.opcion === 0;
    if (e.fase === 'sale') return this.salir(j, e.lado);
    if (e.fase === 'fin') return !p ? undefined : si ? this.acabar(j, p, d.retirado) : partidas.decir(j, e.no);
    if (p || j.mapa !== FUERA) return undefined;
    if (e.fase !== 'entra' && !si) return partidas.decir(j, e.no);
    if (e.fase === 'apunta') return partidas.preguntar(j, d.primero, { ...e, fase: 'primero' });
    if (!puedePelear(j.equipo.slice(0, 1))) return partidas.decir(j, d.debil);
    if (MAX_CAJA - (j.caja ?? []).length < CAPTURAS) return partidas.decir(j, d.sinSitio);
    if (e.fase === 'primero') return partidas.esperar(j, d.reglas, { ...e, fase: 'entra' });
    this.juego.log?.(`${j.nombre} entra al concurso de bichos con ${this.datos.nombreEspecie(j.equipo[0].especie)}`);
    if (!this.juego.teletransportar(j, PARQUE, ...LADOS[e.lado].entra)) return undefined;
    return partidas.empezar(j, { tipo: 'bichos', lado: e.lado, mochila: new Map([[this.ball, BALLS]]), equipo: [{ ...j.equipo[0] }], capturas: [], hasta: Date.now() + TIEMPO });
  }

  mejor(p) { return p.capturas.map((s) => ({ s, puntos: this.puntos(s) })).sort((a, b) => b.puntos - a.puntos)[0] ?? null; }
  puntos(s) { return puntosDe(this.datos, s, this.extra.get(s.especie) ?? 0); }

  lado(j, p) { return { nombre: j.nombre, equipo: p.equipo, mochila: p.mochila, caja: true, deJuego: true }; }
  tabla(j, p) { return p.fin ? false : this.tablas[this.cual()]; }

  marcador(j, p) {
    if (p.fin) return null;
    const m = this.mejor(p);
    return { titulo: 'CONCURSO DE BICHOS', lineas: [`SAFARI BALLS: ${p.mochila.get(this.ball) ?? 0}`, `Capturas: ${p.capturas.length}/${CAPTURAS}`, ...(m ? [`${this.datos.nombreEspecie(m.s.especie)}: ${m.puntos} puntos`] : [])] };
  }

  lugar(j, p) { const [x, y, dir] = LADOS[p.lado].sale; return { mapa: FUERA, x, y, dir }; }

  // El equipo con el que vino no cambia: lo de la pelea se queda en el concurso, y lo atrapado se va a la caja
  alTerminar(j, p, pelea, lado) {
    const b = pelea.b, r = validarEquipo(this.datos, b.equipoFinal(lado).slice(0, 1)), historia = this.juego.historiaDe(j);
    if (!r.error) p.equipo = r.equipo;
    const c = b.ganador === lado && b.lados[lado].capturado ? validarEquipo(this.datos, [b.lados[lado].capturado]) : null;
    if (c && !c.error) {
      const [set] = sinSalud(c.equipo);
      p.capturas.push(set);
      historia.alCapturar(j, set);
      this.juego.social?.atrapar(j, [set.especie]);
      historia.guardarEquipo(j);
      this.juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo, desde: 'pelea', caja: j.caja });
      if (set.shiny) this.juego.difundir({ t: 'aviso', texto: `¡${j.nombre} atrapó un ${this.datos.nombreEspecie(set.especie)} shiny!` });
    }
    const quedan = p.mochila.get(this.ball) ?? 0;
    if (p.hasta <= Date.now()) this.alAgotar(j, p);
    else if (p.capturas.length >= CAPTURAS) this.acabar(j, p, ['¡Ya tienes tus cinco capturas!\f¡Es hora de la evaluación!']);
    else if (quedan <= 0) this.acabar(j, p, ['¡No te quedan más SAFARI BALLS!\f¡Es hora de la evaluación!']);
    else if (!puedePelear(p.equipo)) this.acabar(j, p, [`${p.equipo[0].mote || this.datos.nombreEspecie(p.equipo[0].especie)} ya no puede combatir.\f¡Es hora de la evaluación!`]);
    else this.partidas.enviar(j);
    return true;
  }

  trasPelea(j, p) { if (p.hasta <= Date.now()) this.alAgotar(j, p); } // (una pelea que no era del concurso)

  alIrse(j, p) { if (!p.fin) this.juego.enviar(j, { t: 'aviso', texto: 'Dejaste el concurso de bichos. Lo que capturaste está en tu caja.' }); }

  alAgotar(j, p) { if (!p.fin) this.acabar(j, p, [SE_ACABO]); }

  // Las salidas del parque: primero te pregunta el ENCARGADO
  puerta(j, p) {
    if (p.fin) return false;
    const r = this.juego.hallazgos.mapas.get(PARQUE)?.regalos[3];
    this.partidas.preguntar(j, r.antes, { partida: 'bichos', fase: 'fin', no: r.no });
    return true;
  }

  // Los otros tres, cada uno con una especie distinta
  rivales() {
    const nombres = [...RIVALES].sort(() => Math.random() - 0.5).slice(0, 3), usadas = new Set();
    return nombres.map((quien) => {
      let k;
      do k = this.cual(); while (usadas.has(k));
      usadas.add(k);
      const [especie, min, max] = this.especies[k];
      return { quien, especie, puntos: this.puntos({ especie, nivel: min + this.azar(max - min + 1), ivs: [0, 0, 0, 0, 0, 0].map(() => this.azar(32)) }) };
    });
  }

  acabar(j, p, antes) {
    const { d, partidas } = this, mia = this.mejor(p), textos = [...antes];
    p.fin = true;
    partidas.quitarReloj(p);
    p.hasta = 0;
    this.juego.teletransportar(j, PARQUE, ...JUECES);
    partidas.enviar(j);
    if (!mia) return partidas.esperar(j, [...textos, ...d.nada], { partida: 'bichos', fase: 'sale', lado: p.lado });
    const todos = [...this.rivales(), { quien: j.nombre, especie: mia.s.especie, puntos: mia.puntos, yo: true }].sort((a, b) => b.puntos - a.puntos || (b.yo ? 1 : 0) - (a.yo ? 1 : 0));
    const con = (t, q) => t.replaceAll('{QUIEN}', q.quien).replaceAll('{CUAL}', this.datos.nombreEspecie(q.especie)).replaceAll('{PUNTOS}', q.puntos), puesto = todos.findIndex((q) => q.yo);
    textos.push(...d.evalua, ...[2, 1, 0].map((k) => con(d.puestos[k], todos[k])));
    textos.push(...(puesto === 3 ? d.cuarta : d.tuya).map((t) => con(t, todos[puesto])), ...d.guardadas);
    const premio = d.premios[puesto][this.azar(d.premios[puesto].length)], fan = textos.length;
    textos.push(...partidas.premio(j, premio), ...d.gracias);
    this.juego.log?.(`${j.nombre} quedó ${puesto + 1}.º en el concurso de bichos (${mia.puntos} puntos): ${this.juego.mochila.nombre(premio)}`);
    return partidas.esperar(j, textos, { partida: 'bichos', fase: 'sale', lado: p.lado }, { fan: [fan, 370] });
  }

  salir(j, lado) {
    this.partidas.terminar(j);
    const [x, y, dir] = LADOS[lado].sale;
    return this.juego.teletransportar(j, FUERA, x, y, dir);
  }
}
