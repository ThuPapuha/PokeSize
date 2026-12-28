// El FRENTE BATALLA de HOENN y las tres TIENDAS DE BATALLA. En cada sitio te retan siete entrenadores seguidos (tres en las
// TIENDAS) con unas reglas propias, y solo te curan entre combate y combate:
//   TORRE    tres contra tres (o cuatro, en dobles)
//   CÚPULA   un torneo de dieciséis: ves lo que lleva tu rival y dejas uno de tus tres fuera
//   PALACIO  tus POKéMON eligen solos qué usar, según su naturaleza          (la TIENDA de VERDEGAL)
//   DOJO     sin cambios: a los tres turnos deciden los JUECES                (la TIENDA de PARDAL)
//   FÁBRICA  con POKéMON prestados; al ganar puedes cambiar uno por uno suyo  (la TIENDA de PORTUAL)
//   SIERPE   tres caminos, y no se sabe qué hay detrás de cada uno (servidor/frente/sierpe.mjs)
//   PIRÁMIDE siete pisos a oscuras, sin objetos puestos y sin que nadie te cure (servidor/frente/piramide.mjs)
// También la COLINA DESAFÍO, una carrera contra el reloj (servidor/frente/colina.mjs), y la TORRE DESAFÍO de ISLA SÉTIMA (servidor/frente/desafio.mjs).
// Los rivales, sus equipos, los siete ases, los textos y el canje salen de la ROM (datos/frente.json, herramientas/frente.mjs).
// Es una partida (servidor/partidas.mjs): se pelea con copias, así que a tu equipo no le pasa nada, y cada quien está solo en su sala.
//
// En la cuenta: `frente` = { pb: PUNTOS de BATALLA, rachas: { clave: { r: victorias seguidas, m: su récord } }, simbolos: { sitio: 1 plata, 2 oro },
//   escudos: [los que ya le dieron], bolsa: [[objeto, cuántos]...] la de la PIRÁMIDE, tiempos y colina (los de la COLINA), tiemposTorre y torreDesafio (los de la TORRE DESAFÍO), abierto: la clave del desafío a medias }. La clave es el sitio, y luego D (dobles) y L (nivel libre).
//   navegador -> servidor   { t: 'frente', n, elige: [[números]...] } | { t: 'frente', n, no: true } | { t: 'frente', n, compra: k }
//   servidor -> navegador   { t: 'frente', n, modo: 'elegir' | 'canje' | 'records', ... } (publico/frente.js) | { t: 'frente' } se cierra
import { reservado } from '../mejoras.mjs';
import { Batalla } from '../combate/motor.mjs';
import { BatallaDoble } from '../combate/dobles.mjs';
import { conJuez, sinTutela } from '../combate/reglas.mjs';
import { Azar, puedePelear } from '../combate/pokemon.mjs';
import { Rivales, POR_DESAFIO } from '../frente/rivales.mjs';
import { nuevoCuadro, rivalDeRonda, pasaRonda, vistaCuadro, RONDAS_CUPULA } from '../frente/cupula.mjs';
import { Sierpe } from '../frente/sierpe.mjs';
import { Piramide, BOLSA_MAX, POR_OBJETO } from '../frente/piramide.mjs';
import { Colina, MODOS, RECEPCION, TIEMPO_MAX, enReloj } from '../frente/colina.mjs';
import { TorreDesafio, MODOS_TORRE, RECEPCION_TORRE } from '../frente/desafio.mjs';
import { NATURALEZAS, calcularStats } from '../../publico/crecimiento.js';

const MAX_PB = 9999, PB_AS = 30, MAX_RACHA = 9999;
const NIVEL_LIBRE = 60, NIVEL_TIENDA = 30, NIVEL_FABRICA = 100; // en NIVEL LIBRE y en las TIENDAS, los rivales van al nivel del más alto de los tuyos (de aquí para arriba)
// bono: cuánto se le suma a la racha para ver si toca el as (él es el séptimo). pb: los PUNTOS de cada desafío seguido (el triple que en la ROM)
export const SITIOS = {
  torre: { nombre: 'TORRE BATALLA', sala: '26.8', bono: 1, pb: [3, 6, 9, 12, 15, 15, 18, 18, 21, 21, 24, 24, 27, 27, 30] },
  cupula: { nombre: 'CÚPULA BATALLA', sala: '26.21', bono: 0, pb: [3, 3, 6, 6, 9, 9, 12, 12, 15, 15, 18, 18, 21, 21, 30] },
  palacio: { nombre: 'PALACIO BATALLA', sala: '26.24', bono: 1, pb: [12, 12, 15, 15, 18, 18, 21, 21, 24, 24, 27, 27, 30] },
  dojo: { nombre: 'DOJO BATALLA', sala: '26.30', bono: 1, pb: [3, 3, 6, 6, 9, 9, 12, 12, 15, 15, 18, 18, 21, 21, 30] },
  fabrica: { nombre: 'FÁBRICA BATALLA', sala: '26.33', bono: 1, pb: [9, 9, 12, 12, 15, 15, 18, 18, 21, 21, 24, 24, 27, 27, 30] },
  sierpe: { nombre: 'SIERPE BATALLA', sala: '26.36', bono: 2, pb: [3, 3, 6, 6, 12, 12, 24, 24, 27, 27, 30] },
  piramide: { nombre: 'PIRÁMIDE BATALLA', sala: '26.26', bono: 0, pb: [15, 15, 18, 18, 21, 21, 24, 24, 27, 27, 30] },
  colina: { nombre: 'COLINA DESAFÍO', sala: '26.61', carrera: true },
  desafio: { nombre: 'TORRE DESAFÍO', sala: '36.124', carrera: true },
  tiendaPalacio: { nombre: 'TIENDA DE VERDEGAL', sala: '6.2', tienda: 'palacio', premio: 'Nest Ball' },
  tiendaDojo: { nombre: 'TIENDA DE PARDAL', sala: '5.3', tienda: 'dojo', premio: 'Hyper Potion' },
  tiendaFabrica: { nombre: 'TIENDA DE PORTUAL', sala: '9.4', tienda: 'fabrica', premio: 'Full Heal' },
};
const TOTAL_TIENDA = 3, TOTAL_SIERPE = 14;
const RECORDS = ['torre', 'torreD', 'cupula', 'cupulaD', 'palacio', 'palacioD', 'dojo', 'fabrica', 'fabricaD', 'sierpe', 'piramide'];
const SIMBOLO = { torre: 'DESTREZA', cupula: 'TÁCTICA', palacio: 'ÁNIMO', dojo: 'CORAJE', fabrica: 'SABER', sierpe: 'FORTUNA', piramide: 'VALENTÍA' };
const ESCUDOS = [[50, 42], [100, 43]]; // por la racha de la TORRE: el ESCUDO PLATA y el ESCUDO DE ORO (decoraciones)
// Lo que cuesta cada premio: los que suben un tipo, los de campo y clima, y los de combate; los más buscados, aparte
const PRECIO = { 1: 16, 6: 24, 7: 48, 8: 48 }, CAROS = new Set(['Choice Band', 'Choice Specs', 'Choice Scarf', 'Leftovers', 'Life Orb', 'Focus Sash']), CARO = 64;
const MUESTRA = 5; // cuántos se ven de cada récord
const ESTILO_AS = 'altoMando';

const UNIDAD = { cupula: ['torneo', 'torneos'], sierpe: ['sala', 'salas'], piramide: ['piso', 'pisos'] };
const ESTADO = { tox: 'ENV', ven: 'ENV', que: 'QUE', par: 'PAR', dor: 'DOR', con: 'CON' };

const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const claveDe = (p) => `${p.sitio}${p.doble ? 'D' : ''}${p.libre ? 'L' : ''}`;
const nombreDe = (r) => (r.clase ? `${r.clase} ${r.nombre}` : r.nombre);

export function limpiarFrente(c) {
  const f = { pb: entero(c?.pb, 0, MAX_PB) ? c.pb : 0, rachas: {}, simbolos: {}, escudos: ESCUDOS.map(([, n]) => n).filter((n) => c?.escudos?.includes?.(n)) };
  for (const k of [...RECORDS, ...RECORDS.map((x) => `${x}L`)]) {
    const v = c?.rachas?.[k];
    if (entero(v?.r, 0, MAX_RACHA) && entero(v?.m, 1, MAX_RACHA)) f.rachas[k] = { r: Math.min(v.r, v.m), m: v.m };
  }
  for (const k of Object.keys(SIMBOLO)) if (entero(c?.simbolos?.[k], 1, 2)) f.simbolos[k] = c.simbolos[k];
  f.bolsa = (Array.isArray(c?.bolsa) ? c.bolsa : []).filter((q) => Array.isArray(q) && entero(q[0], 1, 65535) && entero(q[1], 1, POR_OBJETO)).slice(0, BOLSA_MAX).map(([o, n]) => [o, n]);
  for (const [tiempos, regalos, modos] of [['tiempos', 'colina', MODOS], ['tiemposTorre', 'torreDesafio', MODOS_TORRE]]) {
    const t = c?.[tiempos], g = c?.[regalos];
    f[tiempos] = Object.fromEntries(modos.flatMap((_, k) => (entero(t?.[k], 1000, TIEMPO_MAX) ? [[k, t[k]]] : [])));
    f[regalos] = typeof g?.dia === 'string' && Array.isArray(g.dados) ? { dia: g.dia.slice(0, 10), dados: modos.map((_, k) => k).filter((k) => g.dados.includes(k)) } : { dia: '', dados: [] };
  }
  if (typeof c?.abierto === 'string' && (f.rachas[c.abierto] || /^[a-z]+D?L?$/.test(c.abierto))) f.abierto = c.abierto.slice(0, 20);
  return f;
}

export class Frente {
  constructor(partidas, d, azar = Math.random) {
    Object.assign(this, { partidas, juego: partidas.juego, datos: partidas.datos, d, azar });
    this.mapas = new Set(Object.keys(d.salas));
    this.rivales = new Rivales(this.datos, d, azar);
    this.prohibidos = new Set(d.prohibidos);
    this.aparte = { sierpe: new Sierpe(this), ...(d.piramide ? { piramide: new Piramide(this) } : {}), ...(d.colina ? { colina: new Colina(this), desafio: new TorreDesafio(this) } : {}) }; // los que no son una sala de combates seguidos
    this.numero = 0;
  }

  // ------------------------------------------------------------ lo de cada quien

  de(j) { return (j.frente ??= limpiarFrente(j.cuenta?.frente)); }
  guardar(j) {
    if (!j.cuenta) return;
    j.cuenta.frente = structuredClone(this.de(j));
    this.juego.cuentas?.guardar();
  }

  suyo(p) { return this.aparte[p.sitio] ?? null; }

  racha(j, p) { return this.de(j).rachas[claveDe(p)]?.r ?? 0; }
  sumarRacha(j, p, n = 1) {
    if (p.tienda) return;
    const f = this.de(j), v = (f.rachas[claveDe(p)] ??= { r: 0, m: 0 });
    v.r = Math.min(MAX_RACHA, v.r + n);
    v.m = Math.max(v.m, v.r);
    this.guardar(j);
  }

  textos(sitio, doble = false) {
    const t = SITIOS[sitio]?.carrera ? this.aparte[sitio].t : this.d.textos[sitio];
    return doble ? { ...t, ...Object.fromEntries(Object.entries(t.dobles ?? {}).filter(([, v]) => v)) } : t;
  }

  // Los de una TIENDA dicen lo suyo, y lo demás como en el edificio que imita
  deSala(p) { return p.tienda ? { ...this.d.textos[p.tienda], ...this.sinVacios(this.d.textos[p.sitio]) } : this.textos(p.sitio, p.doble); }
  sinVacios(t) { return Object.fromEntries(Object.entries(t).filter(([, v]) => v)); }

  nivelLibre(equipo, minimo) { return Math.max(minimo, ...equipo.map((s) => s.nivel)); }
  desafio(p) { return p.tienda ? 0 : Math.floor(p.r0 / (p.sitio === 'cupula' ? 1 : p.sitio === 'sierpe' ? TOTAL_SIERPE : POR_DESAFIO)); }

  // ------------------------------------------------------------ la recepción

  alHablar(j, mapa, i) {
    const puesto = this.d.puestos[`${mapa.id}#${i}`], p = this.partida(j);
    if (p) return this.sigue(j, p, i);
    if (!puesto) return this.d.salas[mapa.id] ? this.sacar(j, mapa.id) : false;
    if (j.pelea) return true;
    const [que, extra] = puesto;
    if (que === 'records') return this.verRecords(j);
    if (que === 'canje') return this.verCanje(j, extra);
    const t = this.textos(que, extra === 'doble');
    if (!this.juego.hallazgos.activa(j)) { this.partidas.decir(j, [t.hola, 'Para participar necesitas tu propia aventura: entra con tu cuenta.']); return true; }
    if (!SITIOS[que].carrera) this.revisarAbierto(j);
    this.menu(j, { sitio: que, doble: extra === 'doble' }, [t.hola]);
    return true;
  }

  // Se fue a medias y no volvió a tiempo: esa racha se acabó
  revisarAbierto(j) {
    const f = this.de(j);
    if (!f.abierto) return;
    const v = f.rachas[f.abierto];
    if (v?.r) { v.r = 0; this.juego.enviar(j, { t: 'aviso', texto: 'Dejaste un desafío a medias: esa racha vuelve a empezar.' }); }
    delete f.abierto;
    this.guardar(j);
  }

  menu(j, e, antes = []) { this.partidas.preguntar(j, [...antes, this.textos(e.sitio, e.doble).pregunta], { partida: 'frente', ...e, fase: 'menu' }, ['DESAFÍO', 'INFORMACIÓN', 'SALIR']); }

  seguir(j, m, e) {
    const p = this.partida(j);
    if (p) return e.fase === p.fase || e.fase === 'retira' ? this.contesta(j, p, m, e) : undefined;
    const s = SITIOS[e.sitio];
    if (!s || !this.esSuPuesto(j, e)) return undefined;
    const t = this.textos(e.sitio, e.doble), adios = () => this.partidas.decir(j, [t.adios]);
    if (e.fase === 'menu') {
      if (m.opcion === 1) return this.menu(j, { sitio: e.sitio, doble: e.doble }, [t.reglas, `Si se te va la conexión, tu desafío te espera diez minutos.${s.tienda || s.carrera ? '' : ' Si te retiras, tu racha vuelve a empezar.'}`]);
      if (m.opcion !== 0) return adios();
      if (s.tienda) return this.inscribir(j, { ...e, libre: true });
      if (s.carrera) return this.partidas.preguntar(j, ['¿Qué desafío?'], { ...e, fase: 'nivel' }, [...this.aparte[e.sitio].modos, 'SALIR']);
      return this.partidas.preguntar(j, [t.nivel], { ...e, fase: 'nivel' }, ['NIVEL 50', 'NIVEL LIBRE', 'SALIR']);
    }
    if (e.fase === 'nivel' && s.carrera) return entero(m.opcion, 0, this.aparte[e.sitio].modos.length - 1) ? this.entrarCarrera(j, e.sitio, m.opcion) : adios();
    if (e.fase === 'nivel') return m.opcion === 0 || m.opcion === 1 ? this.inscribir(j, { ...e, libre: m.opcion === 1 }) : adios();
    return undefined;
  }

  esSuPuesto(j, e) { return Object.entries(this.d.puestos).some(([k, [que, extra]]) => k.startsWith(`${j.mapa}#`) && que === e.sitio && (extra === 'doble') === Boolean(e.doble)); }

  cuantos(e) { return e.sitio === 'torre' && e.doble ? 4 : 3; }

  // Eliges con quién entras (en la FÁBRICA, entre los que te prestan)
  inscribir(j, { sitio, doble = false, libre }) {
    const s = SITIOS[sitio], cuantos = this.cuantos({ sitio, doble }), e = { sitio, doble, libre };
    if (sitio === 'fabrica' || s.tienda === 'fabrica') {
      const r = this.de(j).rachas[claveDe(e)]?.r ?? 0, nivel = s.tienda ? NIVEL_TIENDA : libre ? NIVEL_FABRICA : 50;
      const prestados = this.rivales.prestados({ desafio: Math.floor(r / POR_DESAFIO), nivel, tienda: s.tienda ?? null });
      return this.elegir(j, { fase: 'inscribir', ...e, prestados }, { titulo: s.nombre, texto: [this.d.textos.fabrica.presta], grupos: [{ titulo: `Elige ${cuantos}, en orden`, elige: cuantos, lista: prestados.map((q) => this.tarjeta(q)) }], ok: 'Con estos', no: 'Salir' });
    }
    const porque = this.revisar(j.equipo), sinObjetos = sitio === 'piramide';
    if (this.distintos(j.equipo.filter((_, i) => !porque[i])) < cuantos) return this.partidas.decir(j, [`Necesitas ${cuantos} POKéMON distintos que puedan participar${sinObjetos ? '' : ', cada uno con un objeto diferente'}.`, 'No se admiten los legendarios más poderosos.']);
    return this.elegir(j, { fase: 'inscribir', ...e }, {
      titulo: s.nombre, texto: [`${libre ? 'Pelean a su nivel' : 'Todos pelean al nivel 50'}. Tu equipo no cambia: es una copia.${sinObjetos ? ' Entran sin objetos puestos.' : ''}`], ok: 'Con estos', no: 'Salir',
      grupos: [{ titulo: `Elige ${cuantos}, en orden`, elige: cuantos, lista: j.equipo.map((q, i) => ({ ...this.tarjeta(q), ...(porque[i] ? { no: porque[i] } : {}) })) }],
    });
  }

  revisar(equipo) { return equipo.map((s) => (this.prohibidos.has(s.especie) ? 'No se admite' : '')); }
  distintos(equipo) { return new Set(equipo.map((s) => this.rivales.numero(s))).size; }
  repetidos(equipo, conObjetos = true) {
    if (this.distintos(equipo) < equipo.length) return 'No puede haber dos POKéMON iguales.';
    const objetos = conObjetos ? equipo.map((s) => s.objeto).filter(Boolean) : [];
    return new Set(objetos).size < objetos.length ? 'No puede haber dos con el mismo objeto.' : '';
  }

  // Lo que se ve de un POKéMON al elegir
  tarjeta(s) {
    return {
      sp: s.especie, n: s.mote || this.datos.nombreEspecie(s.especie), nv: s.nivel, ...(s.shiny ? { shiny: true } : {}), ...(s.objeto ? { obj: s.objeto, objN: this.datos.nombreObj(s.objeto) } : {}),
      nat: NATURALEZAS[s.naturaleza] ?? '', movs: s.movimientos.map((m) => this.datos.nombreMov(m)),
    };
  }

  // ------------------------------------------------------------ el panel (publico/frente.js)

  elegir(j, e, m) {
    j.panelFrente = { ...e, n: ++this.numero, mapa: j.mapa, grupos: m.grupos };
    this.juego.enviar(j, { t: 'frente', modo: 'elegir', n: this.numero, ...m });
  }

  mensaje(j, m) {
    const q = j.panelFrente;
    if (!q || m.n !== q.n || j.mapa !== q.mapa || j.pelea) return undefined;
    if (q.fase === 'canje') return entero(m.compra, 0, q.lista.length - 1) ? this.comprar(j, q, m.compra) : undefined;
    const p = this.partida(j), no = m.no === true;
    if (q.fase === 'bolsa' && (p?.sitio !== 'piramide' || p.fase === 'sala')) return undefined;
    if (q.fase !== 'inscribir' && q.fase !== 'bolsa' && q.fase !== p?.fase) return undefined;
    if (!no) {
      const mal = this.mal(q, m.elige);
      if (mal) return this.juego.enviar(j, { t: 'frente', n: q.n, nota: mal });
    }
    j.panelFrente = null;
    this.juego.enviar(j, { t: 'frente' });
    if (q.fase === 'inscribir') return no ? this.partidas.decir(j, [this.textos(q.sitio, q.doble).adios]) : this.entrar(j, q, m.elige[0]);
    if (q.fase === 'bolsa') return this.suyo(p).usar(j, p, q, no ? null : m.elige);
    return this.elegido(j, p, no ? null : m.elige);
  }

  // Qué tiene de malo lo que eligió ('' = nada)
  mal(q, elige) {
    if (!Array.isArray(elige) || elige.length !== q.grupos.length) return 'Elige otra vez.';
    for (const [k, g] of q.grupos.entries()) {
      const l = elige[k];
      if (!Array.isArray(l) || l.length !== g.elige || new Set(l).size !== l.length || l.some((i) => !entero(i, 0, g.lista.length - 1) || g.lista[i].no)) return g.elige === 1 ? 'Elige uno.' : `Elige ${g.elige}.`;
    }
    return '';
  }

  // ------------------------------------------------------------ entrar, ganar, perder

  partida(j) { return j.partida?.tipo === 'frente' ? j.partida : null; }

  entrar(j, q, cuales) {
    const s = SITIOS[q.sitio], fuente = q.prestados ?? j.equipo, elegidos = cuales.map((i) => fuente[i]);
    if (elegidos.some((x) => !x)) return undefined;
    const mal = q.prestados ? '' : elegidos.some((x) => this.prohibidos.has(x.especie)) ? 'Uno de esos no puede participar.' : this.repetidos(elegidos, q.sitio !== 'piramide');
    if (mal) { this.inscribir(j, q); return this.juego.enviar(j, { t: 'frente', n: this.numero, nota: mal }); }
    const nivel = q.prestados ? elegidos[0].nivel : q.libre ? this.nivelLibre(elegidos, s.tienda ? NIVEL_TIENDA : NIVEL_LIBRE) : 50;
    const p = {
      tipo: 'frente', sitio: q.sitio, doble: q.doble === true, libre: q.libre === true, tienda: s.tienda ?? null, nivel, n: 0, vistos: [], dice: [], fase: 'nada', cortes: 0,
      equipo: elegidos.map((x) => this.rivales.aNivel(x, q.prestados || q.libre ? x.nivel : 50)), de: { mapa: j.mapa, x: j.x, y: j.y, dir: j.dir },
      total: s.tienda ? TOTAL_TIENDA : q.sitio === 'cupula' ? RONDAS_CUPULA : q.sitio === 'sierpe' ? TOTAL_SIERPE : POR_DESAFIO,
    };
    p.r0 = p.tienda ? 0 : this.racha(j, p);
    p.reglas = p.tienda ?? p.sitio;
    if (!p.tienda) { this.de(j).abierto = claveDe(p); this.guardar(j); }
    this.partidas.empezar(j, p);
    if (!this.llevar(j, s.sala)) { this.partidas.terminar(j); return undefined; }
    this.juego.log?.(`${j.nombre} empieza un desafío: ${s.nombre} (${claveDe(p)}), racha ${p.r0}`);
    if (this.suyo(p)) return this.suyo(p).empezar(j, p);
    if (p.sitio === 'cupula') p.cuadro = nuevoCuadro(this.rivales, { desafio: this.desafio(p), nivel: p.nivel, as: this.tocaAs(j, p) });
    return this.proximo(j, p);
  }

  // La COLINA y la TORRE DESAFÍO: con todo tu equipo, a su nivel
  entrarCarrera(j, sitio, modo) {
    if (!puedePelear(j.equipo)) return this.partidas.decir(j, ['Tus POKéMON están muy cansados. ¡Cúralos antes de empezar!']);
    const equipo = j.equipo.map((x) => this.rivales.aNivel(x, x.nivel));
    const p = { tipo: 'frente', sitio, modo, reglas: sitio, tienda: null, doble: false, libre: true, n: 0, cortes: 0, dice: [], nivel: this.nivelLibre(equipo, 1), equipo, de: { mapa: j.mapa, x: j.x, y: j.y, dir: j.dir } };
    this.partidas.empezar(j, p);
    if (!this.llevar(j, SITIOS[sitio].sala)) { this.partidas.terminar(j); return undefined; }
    this.juego.log?.(`${j.nombre} empieza la ${SITIOS[sitio].nombre} (${this.suyo(p).modos[modo]})`);
    return this.suyo(p).empezar(j, p);
  }

  llevar(j, mapa, en = this.d.salas[mapa].yo) { return this.juego.teletransportar(j, mapa, ...en); }

  // ¿Le toca pelear contra el as del sitio? 'plata', 'oro' o null (solo en individuales)
  tocaAs(j, p) {
    const a = this.d.ases.find((x) => x.sitio === p.sitio);
    if (!a || p.doble || p.tienda) return null;
    const r = this.racha(j, p) + SITIOS[p.sitio].bono, tiene = this.de(j).simbolos[p.sitio] ?? 0, [plata, oro, cada] = a.rachas;
    if (tiene < 2) return r === [plata, oro][tiene] ? ['plata', 'oro'][tiene] : null;
    return r === plata ? 'plata' : r >= oro && (r - oro) % cada === 0 ? 'oro' : null;
  }

  // Ya se sabe quién sigue: te curan y te preguntan si continúas
  proximo(j, p) {
    const as = p.cuadro ? null : this.tocaAs(j, p);
    if (p.cuadro) p.rival = rivalDeRonda(p.cuadro);
    else if (as) p.rival = this.rivales.as(p.sitio, as, p.nivel, p.sitio === 'fabrica' ? 3 : 0);
    else p.rival = this.rivales.nuevo({ desafio: this.desafio(p), i: p.n, nivel: p.nivel, cuantos: this.cuantos(p), tienda: p.tienda, vistos: p.vistos, quitar: p.reglas === 'fabrica' ? p.equipo.map((s) => this.rivales.numero(s)) : [] });
    if (p.rival.id !== undefined) p.vistos.push(p.rival.id);
    p.fase = p.n || p.rival.as || p.reglas === 'fabrica' || p.cuadro ? 'pregunta' : 'reta';
    return this.pedir(j, p);
  }

  // Lo que toca ahora (también al volver, o al apretar A si cerraste el cuadro)
  pedir(j, p) {
    const t = this.deSala(p), dice = p.dice, espera = (textos, extra) => this.partidas.esperar(j, textos.flat().filter(Boolean), { partida: 'frente', fase: p.fase }, extra);
    this.partidas.enviar(j);
    this.juego.acertijos.refrescar(j);
    if (p.fase === 'perdida') return this.acabar(j, p, false);
    if (p.fase === 'pregunta') {
      const r = p.rival, cura = p.n ? [t.cura] : [], textos = p.cuadro ? [r.as ? t.asPregunta : t.rondas[p.n]] : r.as ? [t.asViene, ...(p.reglas === 'fabrica' ? [t.sinPista] : []), t.asPregunta] : [...(p.reglas === 'fabrica' ? this.pista(t, r) : []), p.n ? t.seguir[p.n - 1] : t.vamos];
      return espera([dice, cura, textos], { opciones: ['SEGUIR', 'RETIRARSE'] });
    }
    if (p.fase === 'reta') {
      const r = p.rival;
      r.frase ??= r.as ? null : this.rivales.frase();
      return espera([dice, r.as ? [t[r.as].antes, t[r.as].reto].flat() : [`${nombreDe(r)}: ${r.frase}`], p.reglas === 'dojo' ? [t.empieza] : []]);
    }
    if (p.fase === 'cambio') return this.pedirCambio(j, p, t);
    if (p.fase === 'dos') return this.pedirDos(j, p, t);
    return this.suyo(p)?.pedir(j, p);
  }

  pista(t, r) { const k = this.rivales.tipoFavorito(r.sets); return [t.pista, t.tipos[k] ?? t.ningunTipo]; }

  contesta(j, p, m, e) {
    if (e.fase === 'retira') return m.opcion === 0 ? this.acabar(j, p, false, [], true) : this.pedir(j, p);
    if (this.suyo(p)?.contesta(j, p, m, e)) return undefined;
    if (p.fase === 'pregunta') {
      if (m.opcion !== 0) return this.retirarse(j, p);
      p.dice = [];
      p.fase = p.cuadro ? 'dos' : 'reta';
      return this.pedir(j, p);
    }
    if (p.fase === 'reta') { p.dice = []; return this.pelear(j, p); }
    if (p.fase === 'cambio') { p.dice = []; return this.pedir(j, p); }
    return undefined;
  }

  retirarse(j, p) { return this.partidas.preguntar(j, [this.deSala(p).retira || '¿Quieres retirarte del desafío?', ...(p.tienda ? [] : ['(Si te retiras, tu racha vuelve a empezar.)'])], { partida: 'frente', fase: 'retira' }); }

  // Le hablas a alguien de la sala, o aprietas A: sigue donde iba
  sigue(j, p, i = 0) {
    if (j.pelea) return true;
    if (this.suyo(p)?.alHablar(j, p, i)) return true;
    this.pedir(j, p);
    return true;
  }

  alBuscar(j, mapa, x, y) {
    const p = this.partida(j);
    if (p) return this.suyo(p) ? this.suyo(p).alBuscar(j, p) : this.sigue(j, p);
    if (mapa.id === RECEPCION || mapa.id === RECEPCION_TORRE) return mapa.acertijo.mira?.some(([a, b]) => a === x && b === y) ? this.verTiempos(j, mapa.id === RECEPCION ? 'colina' : 'desafio') : false;
    return this.d.salas[mapa.id] ? this.sacar(j, mapa.id) : false;
  }

  // Se quedó en una sala sin desafío: a su recepción
  sacar(j, mapa) {
    const s = Object.entries(SITIOS).find(([, x]) => x.sala === mapa)?.[0] ?? (mapa === '26.27' ? 'piramide' : /^26\.6/.test(mapa) ? 'colina' : /^3[67]\./.test(mapa) ? 'desafio' : 'sierpe'), k = Object.keys(this.d.puestos).find((q) => this.d.puestos[q][0] === s), [id, i] = k.split('#');
    const n = this.juego.mapas.get(id)?.npcs.find((x) => x?.i === Number(i)), en = this.d.puestos[k][2]; // (en la TORRE DESAFÍO se le habla de lado)
    if (en) return this.juego.teletransportar(j, id, ...en) || true;
    return n ? this.juego.teletransportar(j, id, n.x, n.y + 1, 2) || true : true;
  }

  pelear(j, p, { sets = null, rival = p.rival, doble = p.doble } = {}) {
    if (j.pelea) return undefined;
    const Base = doble ? BatallaDoble : Batalla, Motor = p.reglas === 'dojo' ? conJuez(Base) : p.reglas === 'palacio' ? sinTutela(Base, this.d.palacio) : Base, trucos = this.juego.peleas.trucos(j);
    const mios = sets ?? (p.dos ? p.dos.map((i) => p.equipo[i]) : p.equipo);
    const b = new Motor({
      datos: this.datos, azar: new Azar(), tipo: 'entrenador',
      lados: [
        { nombre: j.nombre, equipo: mios, mochila: p.bolsa ?? new Map(), ...trucos },
        { nombre: nombreDe(rival), equipo: rival.sets, ia: true, entrenador: true, uno: rival.s2 === undefined, trucos: this.rivales.trucos(rival.sets, trucos.trucosPermitidos) },
      ],
    });
    b.sinExp = true;
    return this.juego.peleas.crear(b, [j, null], 'entrenador', { partida: 'frente', aparte: true, estilo: rival.as ? ESTILO_AS : 'entrenador', npc: { s: rival.s, foto: rival.foto } });
  }

  // En la SIERPE y la PIRÁMIDE también salen salvajes: con qué peleas contra ellos
  lado(j, p) { return { nombre: j.nombre, equipo: p.equipo, mochila: p.bolsa ?? new Map() }; }

  alTerminar(j, p, pelea, lado) {
    const b = pelea.b, gano = b.ganador === lado;
    if (b.fase !== 'fin') { // se le fue la conexión en plena pelea: se repite una vez; a la segunda, la pierde
      if (++p.cortes > 1) p.fase = 'perdida';
      return true;
    }
    p.cortes = 0;
    if (this.suyo(p)) { this.suyo(p).trasPelea(j, p, b, lado, gano); return true; }
    if (gano) this.gano(j, p); else this.acabar(j, p, false, [`${nombreDe(p.rival)}: ¡Buen combate!`]);
    return true;
  }

  gano(j, p) {
    const r = p.rival, t = this.deSala(p);
    p.dice = [...(p.reglas === 'dojo' ? [t.gana] : []), ...(r.as ? this.simbolo(j, p, r) : [`${nombreDe(r)}: ${this.rivales.lamento()}`])];
    p.n++;
    if (p.cuadro) {
      pasaRonda(p.cuadro, this.rivales);
      p.dos = null;
      if (p.n < p.total) p.dice.push(t.fines[p.n - 1]);
      else this.sumarRacha(j, p); // (en la CÚPULA cuentan los torneos)
    } else this.sumarRacha(j, p);
    if (p.n >= p.total) return this.acabar(j, p, true, p.dice, false, Boolean(r.as));
    if (p.reglas !== 'fabrica') return this.proximo(j, p);
    p.fase = 'cambio';
    p.suyos = r.sets;
    return this.pedir(j, p);
  }

  // Le ganaste al as: su SÍMBOLO, si era el que te tocaba
  simbolo(j, p, r) {
    const t = this.deSala(p)[r.as], f = this.de(j), k = r.as === 'oro' ? 2 : 1, nuevo = (f.simbolos[p.sitio] ?? 0) < k;
    if (nuevo) {
      f.simbolos[p.sitio] = k;
      this.guardar(j);
      const texto = `¡${j.nombre} venció a ${r.nombre} y ganó el SÍMBOLO de ${SIMBOLO[p.sitio]} de ${r.as.toUpperCase()}!`;
      this.juego.difundir({ t: 'aviso', texto });
      this.juego.log?.(texto);
    }
    return [t.pierde, ...(nuevo ? [t.simbolo] : []), t.adios].flat().filter(Boolean);
  }

  // Se acabó el desafío: a la recepción, con lo que ganó
  acabar(j, p, gano, dice = p.dice, seRetira = false, conAs = false) {
    if (SITIOS[p.sitio].carrera) return this.suyo(p).salir(j, p, [this.textos(p.sitio).pierde]);
    const t = this.deSala(p), f = this.de(j), textos = [...dice], s = SITIOS[p.sitio];
    let fan = -1;
    if (gano) {
      textos.push(conAs && t.asLogro ? t.asLogro : t.logro, t.premio);
      if (p.tienda) { fan = textos.filter(Boolean).length; textos.push(...this.partidas.premio(j, this.datos.idObj(s.premio))); } else {
        const pb = s.pb[Math.min(this.desafio(p), s.pb.length - 1)] + (conAs ? PB_AS : 0), r = this.racha(j, p);
        f.pb = Math.min(MAX_PB, f.pb + pb);
        fan = textos.filter(Boolean).length;
        textos.push(`¡${j.nombre} obtuvo ${pb} PUNTOS de BATALLA!\n(Tienes ${f.pb}.)`, `Tu racha: ${r} ${(UNIDAD[p.sitio] ?? ['victoria', 'victorias'])[r === 1 ? 0 : 1]}. ¡Vuelve cuando quieras para seguirla!`);
        if (p.sitio === 'torre') for (const [pide, n] of ESCUDOS) if (r >= pide && !f.escudos.includes(n) && this.juego.bases?.dar(j, n)) { f.escudos.push(n); textos.push(`¡${j.nombre} obtuvo ${this.juego.bases.nombre(n)} por ${pide} victorias seguidas!\nTe espera en el PC de tu BASE SECRETA.`); }
      }
    } else {
      const v = f.rachas[claveDe(p)];
      if (v && !p.tienda) { if (v.r > 0) textos.push(`Tu racha terminó en ${v.r}. (Récord: ${v.m}.)`); v.r = 0; }
      textos.push(p.sitio === 'piramide' ? t.pierde : t.gracias || (seRetira ? t.adios : '¡Gracias por participar!'));
    }
    this.suyo(p)?.alAcabar?.(j, p, gano);
    delete f.abierto;
    this.guardar(j);
    p.fin = true;
    j.panelFrente = null;
    this.juego.log?.(`${j.nombre} ${gano ? 'completa' : seRetira ? 'deja' : 'pierde'} el desafío: ${s.nombre} (${claveDe(p)}), ${p.n} de ${p.total}`);
    this.partidas.terminar(j);
    this.juego.teletransportar(j, p.de.mapa, p.de.x, p.de.y, p.de.dir);
    this.partidas.decir(j, textos.filter(Boolean), fan >= 0 ? { fan: [fan, 370] } : {});
  }

  // ------------------------------------------------------------ la FÁBRICA: cambiar uno tuyo por uno de los que le ganaste

  pedirCambio(j, p, t) {
    if (p.dice.length) return this.partidas.esperar(j, p.dice, { partida: 'frente', fase: 'cambio' }); // primero lo que se dijo al ganar
    return this.elegir(j, { fase: 'cambio' }, {
      titulo: 'TRUEQUE', texto: [t.cambia], ok: 'Cambiar', no: 'Me quedo con los míos',
      grupos: [{ titulo: 'Das uno de los tuyos', elige: 1, lista: p.equipo.map((s) => this.tarjeta(s)) }, { titulo: 'Y te llevas', elige: 1, lista: p.suyos.map((s) => this.tarjeta(s)) }],
    });
  }

  elegido(j, p, elige) {
    if (p.fase === 'dos') {
      if (!elige) return this.retirarse(j, p);
      p.dos = elige[0];
      p.rival = { ...p.rival, sets: this.rivales.mejores(p.rival.sets, p.equipo) };
      p.fase = 'reta';
      return this.pedir(j, p);
    }
    if (p.fase !== 'cambio') return undefined;
    if (elige) {
      const [[mio], [suyo]] = elige, equipo = p.equipo.map((s, i) => (i === mio ? p.suyos[suyo] : s));
      if (this.distintos(equipo) < equipo.length) { this.pedir(j, p); return this.juego.enviar(j, { t: 'frente', n: this.numero, nota: 'Ya llevas uno de esa especie.' }); }
      p.equipo = equipo;
      p.dice = [this.deSala(p).cambiado];
    }
    p.suyos = null;
    return this.proximo(j, p);
  }

  // ------------------------------------------------------------ la CÚPULA: ves a tu rival y dejas uno fuera

  pedirDos(j, p, t) {
    const r = p.rival;
    return this.elegir(j, { fase: 'dos' }, {
      titulo: `CÚPULA BATALLA · ${['1.ª ronda', '2.ª ronda', 'Semifinal', 'Final'][p.n]}`, texto: [t.dos], ok: 'A combatir', no: 'Retirarme', cuadro: vistaCuadro(p.cuadro, j.nombre),
      grupos: [{ titulo: 'Tus dos, en orden', elige: 2, lista: p.equipo.map((s) => this.tarjeta(s)) }, { titulo: `Lo que lleva ${nombreDe(r)}`, elige: 0, lista: r.sets.map((s) => ({ sp: s.especie, n: this.datos.nombreEspecie(s.especie), nv: s.nivel })) }],
    });
  }

  // ------------------------------------------------------------ el CENTRO DE CANJE y el HALL de las CLASIFICACIONES

  precio(i, obj) { return CAROS.has(this.datos.enObj(obj)) ? CARO : PRECIO[i]; }

  verCanje(j, i, nota = '', mal = false) {
    if (!this.juego.hallazgos.activa(j)) { this.partidas.decir(j, ['Aquí se cambian los PUNTOS de BATALLA por premios. Para ganarlos necesitas tu propia aventura.']); return true; }
    const lista = this.d.canje[i].filter((o) => this.juego.mochila.existe(o) && !reservado(this.datos.enObj(o)));
    j.panelFrente = { fase: 'canje', n: ++this.numero, mapa: j.mapa, i, lista };
    this.juego.enviar(j, { t: 'frente', modo: 'canje', n: this.numero, pb: this.de(j).pb, lista: lista.map((o) => ({ obj: o, n: this.juego.mochila.nombre(o), v: this.precio(i, o), hay: j.mochila.get(o) ?? 0 })), ...(nota ? { nota, mal } : {}) });
    return true;
  }

  comprar(j, q, k) {
    const f = this.de(j), obj = q.lista[k], v = this.precio(q.i, obj), mo = this.juego.mochila;
    if (!j.acciones.tomar()) return undefined;
    if (reservado(this.datos.enObj(obj))) return this.verCanje(j, q.i, 'Ese premio ya no está disponible.', true);
    if (f.pb < v) return this.verCanje(j, q.i, 'No te alcanzan los PUNTOS de BATALLA.', true);
    if (!mo.cabe(j, obj, 1)) return this.verCanje(j, q.i, 'No te cabe en la MOCHILA.', true);
    f.pb -= v;
    mo.sumar(j, obj, 1);
    mo.guardar(j);
    this.guardar(j);
    mo.enviar(j, '');
    this.juego.log?.(`${j.nombre} canjea ${v} PUNTOS de BATALLA por ${mo.nombre(obj)}`);
    return this.verCanje(j, q.i, `¡Aquí tienes: ${mo.nombre(obj)}!`);
  }

  // Los mejores de cada sitio, entre todas las cuentas
  verRecords(j) {
    const cuentas = this.todas(), mio = this.de(j), tablas = [];
    for (const k of RECORDS) for (const l of ['', 'L']) {
      const clave = k + l, filas = cuentas.map((c) => ({ n: c.nombre, m: c.frente?.rachas?.[clave]?.m ?? 0 })).filter((x) => x.m > 0).sort((a, b) => b.m - a.m).slice(0, MUESTRA);
      if (filas.length) tablas.push({ titulo: `${SITIOS[k.replace(/D$/, '')].nombre}${k.endsWith('D') ? ' · dobles' : ''}`, nivel: l ? 'NIVEL LIBRE' : 'NIVEL 50', filas, yo: mio.rachas[clave]?.m ?? 0 });
    }
    j.panelFrente = null;
    this.juego.enviar(j, { t: 'frente', modo: 'records', n: ++this.numero, pb: mio.pb, simbolos: Object.entries(SIMBOLO).map(([k, n]) => ({ n, v: mio.simbolos[k] ?? 0 })), tablas });
    return true;
  }

  todas() { return [...(this.juego.cuentas?.lista?.values() ?? [])]; }

  // El PANEL de TIEMPOS de la COLINA o de la TORRE DESAFÍO
  verTiempos(j, sitio) {
    const { modos, titulo: donde, guarda: [clave] } = this.aparte[sitio], cuentas = this.todas(), mio = this.de(j)[clave];
    const tablas = modos.map((titulo, k) => ({
      titulo, nivel: '', filas: cuentas.map((c) => ({ n: c.nombre, m: c.frente?.[clave]?.[k] ?? 0 })).filter((x) => x.m > 0).sort((a, b) => a.m - b.m).slice(0, MUESTRA).map((x) => ({ n: x.n, m: 0, t: enReloj(x.m) })), yo: 0, ...(mio[k] ? { yoT: enReloj(mio[k]) } : {}),
    }));
    j.panelFrente = null;
    this.juego.enviar(j, { t: 'frente', modo: 'records', n: ++this.numero, titulo: `PANEL de TIEMPOS de la ${donde}`, simbolos: [], tablas: tablas.filter((t) => t.filas.length) });
    return true;
  }

  // ------------------------------------------------------------ lo que pide Partidas

  // Los de la sala, como los ve j: el rival (el primero), si ya salió
  ver(j, mapa, r) {
    const p = this.partida(j);
    if (!this.d.salas[mapa.id]) return;
    const suyo = p && this.suyo(p), gente = p ? (suyo ? suyo.gente(p, mapa.id) : [p.rival && ['reta', 'dos'].includes(p.fase) ? { s: p.rival.s } : null, {}]) : [];
    suyo?.ver?.(j, p, mapa.id, r);
    for (const [k, n] of mapa.npcs.entries()) {
      if (!(n?.i >= GENTE)) continue;
      const q = gente[n.i - GENTE];
      r.npcs.set(k, { x: n.x, y: n.y, dir: n.dir, ...(q ?? { quitado: true }) });
    }
  }

  marcador(j, p) {
    if (p.fin) return null;
    if (SITIOS[p.sitio].carrera) return this.suyo(p).marcador(j, p);
    const r = this.racha(j, p), que = p.cuadro ? `Ronda ${p.n + 1} de ${p.total}` : p.sitio === 'sierpe' ? `Sala ${Math.min(p.n + 1, p.total)} de ${p.total}` : p.sitio === 'piramide' ? (p.n < p.total ? `Piso ${p.n + 1} de ${p.total}` : 'La cima') : `Combate ${Math.min(p.n + 1, p.total)} de ${p.total}`;
    return { titulo: SITIOS[p.sitio].nombre, lineas: [que, ...(p.tienda ? [] : [p.libre ? 'NIVEL LIBRE' : 'NIVEL 50', `Racha: ${r}`]), ...(this.suyo(p)?.estado?.(p) ?? [])] };
  }

  lugar(j, p) { return p.de; }
  alPisar(j, p) { return this.suyo(p)?.alPisar(j, p) ?? false; }

  // La puerta de la sala: solo se sale retirándose (en la COLINA y en la TORRE DESAFÍO se sube y se baja)
  puerta(j, p) { if (SITIOS[p.sitio].carrera) return false; this.retirarse(j, p); return true; }

  // Volvió después de que se le fuera la conexión
  alReanudar(j, p) { if (this.suyo(p)) this.suyo(p).alReanudar(j, p); else this.pedir(j, p); }
  // Se apaga el servidor: nadie pierde su racha por eso
  alCerrar(cuenta, j = null) {
    delete j?.frente?.abierto;
    if (!cuenta?.frente) return;
    delete cuenta.frente.abierto;
    this.juego.cuentas?.guardar();
  }

  // Se fue de la sala sin acabar (un administrador que lo trajo): como si se retirara, pero sin perder la racha
  alIrse(j) {
    delete this.de(j).abierto;
    j.panelFrente = null;
    this.guardar(j);
    this.juego.enviar(j, { t: 'frente' });
  }

  puedePelear(p) { return puedePelear(p.equipo); }
  // «Pikachu: 80/120 PAR»
  comoVa(s, conNombre = true) {
    const max = this.psMaximos(s), ps = s.ps ?? max;
    return `${conNombre ? `${s.mote || this.datos.nombreEspecie(s.especie)}: ` : ''}${ps}/${max}${conNombre ? '' : ' PS'}${ps > 0 && s.estado ? ` ${ESTADO[s.estado] ?? ''}` : ''}`;
  }

  psMaximos(s) { return calcularStats(this.datos.especie(s.especie).b, s.nivel, s.ivs, s.evs, s.naturaleza).ps; }
}

const GENTE = 90; // desde aquí, los que pone herramientas/frente.mjs
export { GENTE as GENTE_FRENTE, claveDe, nombreDe };

const elFrente = (a) => a.juego.partidas?.tipos.frente;
export const TIPOS_FRENTE = {
  frente: {
    ver({ a, j, base, r }) { elFrente(a)?.ver(j, base, r); },
    hablar({ a, j, base }, i) { return elFrente(a)?.alHablar(j, base, base.npcs[i]?.i) === true; },
    frente({ a, j, base }, x, y) { return elFrente(a)?.alBuscar(j, base, x, y) === true; },
  },
};
