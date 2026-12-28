// La SIERPE BATALLA: catorce salas, con lo que te pase sin que nadie te cure. En las impares hay tres caminos y se elige uno; en
// las pares te espera lo que hubiera detrás: un combate, uno muy duro (y luego te curan), dos rivales a la vez, POKéMON
// salvajes, alguien que te cura del todo, a uno o a dos, alguien que no hace nada… o un POKéMON que ataca a los tuyos.
// La señora de la sala de los caminos te dice qué siente en uno de ellos.
import { T } from '../combate/datos.mjs';

const CAMINOS = '26.36', SALA = '26.37', SALVAJES = '26.39';
const PUERTAS = [2, 6, 10], FILA_PUERTAS = 3, SALE = [4, 3], ADIVINA = 2; // la señora es el NPC 2 de la ROM
const TOTAL = 14, POR_SALA = 2, SALE_SALVAJE = 14; // % por paso
const PESOS = { combate: 22, duro: 9, doble: 9, salvaje: 14, nada: 12, estado: 14, medio: 12, cura: 8 };
const PRESAGIO = { combate: 'gente', doble: 'gente', cura: 'nostalgia', estado: 'nostalgia', nada: 'susurro', duro: 'susurro', medio: 'aroma', salvaje: 'aroma', as: 'as' };
const PREMIADAS = ['Seviper', 'Milotic', 'Dusclops', 'Electrode', 'Breloom', 'Wobbuffet'];
const TRAVESURAS = [['kirlia', 'toxico', 'tox'], ['kirlia', 'quemado', 'que'], ['kirlia', 'paralizado', 'par'], ['kirlia', 'dormido', 'dor'], ['dusclops', 'hielo', 'con'], ['dusclops', 'fuego', 'que']];
const INMUNE = { tox: [T.VENENO, T.ACERO], que: [T.FUEGO], par: [T.ELECTRICO], con: [T.HIELO], dor: [] };

export class Sierpe {
  constructor(frente) { Object.assign(this, { frente, juego: frente.juego, datos: frente.datos, rivales: frente.rivales }); }

  get t() { return this.frente.d.textos.sierpe; }
  esperar(j, p, textos, extra) { this.frente.partidas.esperar(j, textos.flat().filter(Boolean), { partida: 'frente', fase: p.fase }, extra); }
  decir(j, textos) { this.frente.partidas.decir(j, textos.flat().filter(Boolean)); }

  empezar(j, p) { return this.cruce(j, p, true); }

  // Una sala con tres caminos
  cruce(j, p, ya = false) {
    p.evento = null;
    p.fase = 'camino';
    p.caminos = this.frente.tocaAs(j, p) ? ['as', 'as', 'as'] : this.tres(p);
    p.pista = this.rivales.n(3);
    p.avisado = false;
    if (!ya) this.frente.llevar(j, CAMINOS);
    this.juego.acertijos.refrescar(j);
    this.frente.partidas.enviar(j);
    return this.decir(j, [p.dice.splice(0), this.t.salas[p.n / POR_SALA]]);
  }

  // Lo que hay detrás de cada camino: tres cosas distintas
  tres(p) {
    const r = [], sano = p.equipo.every((s) => s.ps === undefined && !s.estado && !s.pp), pie = p.equipo.filter((s) => s.ps !== 0).length;
    const vale = Object.entries(PESOS).filter(([k]) => (k !== 'doble' || pie >= 2) && (!sano || (k !== 'cura' && k !== 'medio')));
    while (r.length < 3) {
      const quedan = vale.filter(([k]) => !r.includes(k));
      let n = this.rivales.n(quedan.reduce((a, [, v]) => a + v, 0));
      r.push(quedan.find(([, v]) => (n -= v) < 0)[0]);
    }
    return r;
  }

  alPisar(j, p) {
    if (j.mapa === CAMINOS && p.fase === 'camino' && j.y === FILA_PUERTAS && PUERTAS.includes(j.x)) return this.entrar(j, p, p.caminos[PUERTAS.indexOf(j.x)]);
    if ((j.mapa === SALA || j.mapa === SALVAJES) && p.fase === 'libre' && j.x === SALE[0] && j.y === SALE[1]) return this.pasa(j, p);
    if (j.mapa !== SALVAJES || p.fase !== 'libre' || this.rivales.azar() * 100 >= SALE_SALVAJE) return false;
    const sp = this.rivales.uno(PREMIADAS.slice(0, this.frente.desafio(p) ? 6 : 3).map((n) => this.porNombre(n)).filter(Boolean)), nivel = p.libre ? p.nivel : 50;
    if (!sp) return false;
    this.juego.peleas.empezarSalvaje(j, { tasa: 20, ranuras: [[Math.max(5, nivel - 6), Math.max(5, nivel - 3), sp]], pesos: [100] });
    return Boolean(j.pelea);
  }

  porNombre(n) { return (this.numeros ??= new Map(PREMIADAS.map((x) => [x, this.datos.especies.findIndex((e) => e?.n === x)]))).get(n) ?? 0; }

  // Detrás del camino
  entrar(j, p, tipo) {
    p.evento = { tipo };
    p.n++;
    p.fase = tipo === 'salvaje' ? 'libre' : 'sala';
    const desafio = this.frente.desafio(p), nuevo = (mas = 0) => { const r = this.rivales.nuevo({ desafio: desafio + mas, i: 0, nivel: p.nivel, vistos: p.vistos }); p.vistos.push(r.id); return r; };
    if (tipo === 'combate') p.rival = nuevo();
    else if (tipo === 'duro') p.rival = nuevo(3);
    else if (tipo === 'as') p.rival = this.rivales.as('sierpe', this.frente.tocaAs(j, p), p.nivel);
    else if (tipo === 'doble') {
      const a = nuevo(), b = nuevo(), otros = new Set(a.sets.map((s) => this.rivales.numero(s)));
      p.rival = { ...a, nombre: `${a.nombre} y ${b.nombre}`, clase: '', s2: b.s, sets: [a.sets[0], b.sets.find((s) => !otros.has(this.rivales.numero(s))) ?? b.sets[0]] };
    } else p.rival = null;
    if (tipo === 'estado') p.evento.travesura = this.rivales.uno(TRAVESURAS);
    this.frente.llevar(j, tipo === 'salvaje' ? SALVAJES : SALA);
    this.pedir(j, p);
    return true;
  }

  // Lo que pasa en la sala (o lo que toca ahora, al volver)
  pedir(j, p) {
    const { t } = this, ev = p.evento, r = p.rival;
    this.frente.partidas.enviar(j);
    this.juego.acertijos.refrescar(j);
    if (p.fase === 'camino' || p.fase === 'libre' || !ev) return undefined;
    if (ev.tipo === 'combate' || ev.tipo === 'doble') { r.frase ??= this.rivales.frase(); return this.esperar(j, p, [`${r.clase ? `${r.clase} ` : ''}${r.nombre}: ${r.frase}`]); }
    if (ev.tipo === 'duro') return this.esperar(j, p, [t.duro[0]]);
    if (ev.tipo === 'as') return this.esperar(j, p, [t[r.as].antes, t[r.as].reto]);
    this.resolver(j, p, ev);
    p.fase = 'libre';
    return undefined;
  }

  resolver(j, p, ev) {
    const { t } = this;
    if (ev.tipo === 'nada') return this.decir(j, [t.nadie]);
    if (ev.tipo === 'cura') { p.equipo = p.equipo.map((s) => this.sano(s)); this.frente.partidas.enviar(j); return this.decir(j, t.cura); }
    if (ev.tipo === 'medio') {
      const heridos = this.rivales.mezcla(p.equipo.map((s, i) => (s.ps !== undefined || s.estado || s.pp ? i : -1)).filter((i) => i >= 0)), cuantos = Math.min(heridos.length, 1 + this.rivales.n(2));
      if (!cuantos) return this.decir(j, [t.nadie]);
      for (const i of heridos.slice(0, cuantos)) p.equipo[i] = this.sano(p.equipo[i]);
      this.frente.partidas.enviar(j);
      return this.decir(j, [cuantos > 1 ? t.dos : t.una]);
    }
    // alguien se asusta y ataca a los tuyos
    const [quien, dice, estado] = ev.travesura, { travesura: x } = t, a = [1, 1, 2, 3][Math.min(3, this.frente.desafio(p) + this.rivales.n(2))], nombre = quien === 'kirlia' ? 'Kirlia' : 'Dusclops';
    let n = 0;
    for (const i of this.rivales.mezcla(p.equipo.map((_, k) => k))) {
      const s = p.equipo[i];
      if (n >= a || s.ps === 0 || s.estado || this.datos.especie(s.especie).t.some((q) => INMUNE[estado].includes(q))) continue;
      p.equipo[i] = { ...s, estado };
      n++;
    }
    this.frente.partidas.enviar(j);
    return this.decir(j, [x.grito, x[dice], x[quien] ?? `¡${nombre}!`, quien === 'kirlia' ? x.perdonKirlia : x.perdonDusclops, x.siento]);
  }

  sano({ ps, pp, estado, ...s }) { return s; }

  contesta(j, p) {
    if (p.fase !== 'sala' || !p.rival) return true;
    if (!this.frente.puedePelear(p)) { this.frente.acabar(j, p, false); return true; }
    this.frente.pelear(j, p, { doble: p.evento.tipo === 'doble' && p.equipo.filter((s) => s.ps !== 0).length >= 2 });
    return true;
  }

  // Lo que quedó de los tuyos se queda así
  trasPelea(j, p, b, lado, gano) {
    p.equipo = b.equipoFinal(lado);
    if (b.lados[1 - lado].salvaje) {
      if (!this.frente.puedePelear(p)) this.frente.acabar(j, p, false); else this.frente.partidas.enviar(j);
      return;
    }
    if (!gano) { this.frente.acabar(j, p, false); return; }
    const r = p.rival, ev = p.evento;
    if (r.as) { p.fase = 'libre'; p.evento = null; p.rival = null; this.pasa(j, p, this.frente.simbolo(j, p, r), true); return; }
    const dice = [`${r.nombre}: ${this.rivales.lamento()}`];
    if (ev.tipo === 'duro') { p.equipo = p.equipo.map((s) => this.sano(s)); dice.push(this.t.duro[1], this.t.duro[2]); }
    p.fase = 'libre';
    p.rival = null;
    p.evento = null;
    this.juego.acertijos.refrescar(j);
    this.frente.partidas.enviar(j);
    this.decir(j, dice);
  }

  // Salió de la sala: al siguiente cruce, o ya acabó
  pasa(j, p, dice = [], conAs = false) {
    p.n++;
    p.dice = dice;
    this.frente.sumarRacha(j, p, POR_SALA);
    if (p.n >= TOTAL) this.frente.acabar(j, p, true, [...dice, this.t.final], false, conAs);
    else this.cruce(j, p);
    return true;
  }

  // Le hablas a alguien: quien guía (¿te retiras?), la señora que adivina, o quien está en la sala
  alHablar(j, p, i) {
    if (p.fase === 'sala') return false;
    if (p.fase === 'camino' && i === ADIVINA) {
      const k = p.pista, tipo = p.caminos[k];
      this.decir(j, tipo === 'as' ? [this.t.presagios.as] : [this.t.duda, this.t.siente[k], this.t.presagios[PRESAGIO[tipo]]]);
    } else if (p.fase === 'camino' && i) this.frente.retirarse(j, p);
    return true;
  }

  alBuscar(j, p) {
    if (p.fase === 'sala') { this.pedir(j, p); return true; }
    if (j.mapa === CAMINOS && j.y >= 9 && j.dir === 1) { this.decir(j, [this.t.bloqueado]); return true; }
    return false;
  }

  alReanudar(j, p) {
    if (p.fase === 'perdida') { this.frente.acabar(j, p, false); return; }
    if (p.fase === 'camino') this.decir(j, [this.t.salas[p.n / POR_SALA]]); else this.pedir(j, p);
  }

  // Los de la sala: [el de delante, el de al lado]
  gente(p, mapa) {
    if (mapa === CAMINOS) return [{}];
    const ev = p.evento, r = p.rival, guia = this.guia;
    if (!ev) return [];
    if (p.fase === 'libre') return [null, { s: guia }]; // (se aparta para que pases)
    if (r) return [{ s: r.s }, r.s2 !== undefined ? { s: r.s2 } : null];
    return [null, { s: guia }];
  }

  get guia() { return (this._guia ??= this.juego.mapas.get(CAMINOS)?.npcs.find((n) => n?.i === 90)?.s ?? 0); }

  // Cómo van los tuyos, para el marcador
  estado(p) {
    return p.equipo.map((s) => {
      const max = this.maximo(s), ps = s.ps ?? max;
      return `${s.mote || this.datos.nombreEspecie(s.especie)}: ${ps}/${max}${ps > 0 && s.estado ? ` ${{ tox: 'ENV', ven: 'ENV', que: 'QUE', par: 'PAR', dor: 'DOR', con: 'CON' }[s.estado] ?? ''}` : ''}`;
    });
  }

  maximo(s) { return this.frente.psMaximos(s); }
}
