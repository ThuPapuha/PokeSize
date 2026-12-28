// Lo que hay por los mapas para quien lo encuentre, cada quien lo suyo: las Poké Balls del suelo y los objetos
// escondidos (una sola vez por cuenta), lo que te regala la gente, los árboles de bayas (los recoges, y en el suelo
// blando que queda plantas otra baya, que crece con el reloj aunque no estés) y la pesca con caña.
// Los datos salen de la ROM: herramientas/hallazgos.mjs -> datos/hallazgos.json (sin él, no hay nada de esto).
// En la cuenta: `hallazgos` (["0.19#21", "0.19@44" escondido, "r:0.19#16" regalo]), `regalosHoy` { clave: día } y
// `arboles` { árbol: [baya, cuándo se plantó, fases regadas (bits)] }, con baya 0 si no hay nada plantado.
import { desenterrar, ubicaciones } from './excavar.mjs';
import { DIRECCIONES, casillaDeEnfrente, esAgua } from '../publico/reglas.js';
import { puedePelear, MAX_EQUIPO } from './combate/pokemon.mjs';
import { MAX_CAJA } from './historia.mjs';

const ESPERA_MS = 120000;
export const FASE_MADURA = 5; // plantada, brotó, crece, en flor y con bayas (BERRY_STAGE_*)
const HORA = 3600e3;
const PROB_FOSIL = 0.08; // de que haya un fósil debajo de una piedra
const FANFARRIA = { objeto: 370, mt: 372, baya: 387 }; // MUS_OBTAIN_ITEM, MUS_OBTAIN_TMHM, MUS_OBTAIN_BERRY
const MAX_BAYAS_MENU = 18;
// La tabla de pesca de un mapa trae 10 ranuras: cada caña usa las suyas [desde, pesos] (ChooseWildMonIndex_Fishing)
export const CANAS = { 'Old Rod': [0, [70, 30]], 'Good Rod': [2, [60, 20, 20]], 'Super Rod': [5, [40, 40, 15, 4, 1]] };
const CLAVE = /^(r:)?\d{1,3}\.\d{1,3}[#@]\d{1,5}$/;
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

// Cuántas bayas da una planta según las fases que se regó (CalcBerryYieldInternal)
export function cosecha({ max, min }, regadas, azar = Math.random) {
  if (!regadas) return min;
  const desde = (max - min) * (regadas - 1), r = desde + Math.floor(azar() * (max - min + 1));
  return min + Math.round(r / 4 + 1e-9);
}

// Lo que dice quien te da la BICI: aquí se maneja con otra tecla que en el juego
const CAMBIA_BICI = /^Esta BICI tiene dos modos/;
const SOBRE_BICI = 'Pulsa U, o el botón de la BICI,\npara montarte o bajarte.\fEn ella vas más rápido.\fDonde solo se pasa en BICI,\nte subes en automático.';
const conTecla = (textos) => textos?.flatMap?.((t) => (CAMBIA_BICI.test(t) ? [SOBRE_BICI] : [t.replace(/\fEsta BICI tiene dos modos[^]*$/, `\f${SOBRE_BICI}`)]));
const alDia = (regalos) => Object.fromEntries(Object.entries(regalos ?? {}).map(([k, r]) => [k, r?.da ? { ...r, ...(r.luego ? { luego: conTecla(r.luego) } : {}), ...(r.ya ? { ya: conTecla(r.ya) } : {}) } : r]));

export class Hallazgos {
  constructor(juego, datos, crudo) {
    this.juego = juego;
    this.datos = datos;
    this.sitios = new Map();
    this.mapas = new Map(); // mapa -> { bolas, ocultos, arboles: Map(casilla -> ...), regalos }
    this.arboles = new Map(); // árbol -> la baya que tenía al empezar
    this.bayas = Array.isArray(crudo?.bayas) ? crudo.bayas : [];
    this.fosiles = []; // los que se pueden revivir: también salen al romper piedras
    if (!datos || crudo?.version !== 1) return;
    for (const [id, s] of Object.entries(crudo.mapas ?? {})) {
      const m = juego.mapas.get(id);
      if (!m) continue;
      const lugar = (x, y) => y * m.ancho + x, r = { bolas: new Map(), ocultos: new Map(), arboles: new Map(), regalos: alDia(s.regalos), vende: s.vende ?? {} };
      for (const [i, x, y, obj, n] of s.bolas ?? []) if (this.sirve(obj)) r.bolas.set(lugar(x, y), { clave: `${id}#${i}`, obj, n });
      for (const [k, x, y, obj, n] of s.ocultos ?? []) if (this.sirve(obj)) r.ocultos.set(lugar(x, y), { clave: `${id}@${k}`, obj, n });
      for (const [a, x, y, baya] of s.arboles ?? []) { r.arboles.set(lugar(x, y), a); this.arboles.set(a, this.bayas[baya] ? baya : 0); }
      this.mapas.set(id, r);
      for (const { fosiles: f } of Object.values(r.regalos)) if (f && !this.fosiles.length) this.fosiles = [...new Set([...f.sueltos.map(([o]) => o), ...f.pares.flatMap((p) => p.slice(0, 2))])].filter((o) => this.sirve(o));
    }
  }

  get activos() { return this.mapas.size > 0; }

  // La lista de quien vende lo suyo (los números de sus objetos, o [número, precio]), o null si es una tienda de las de siempre
  loQueVende(mapa, i) { const l = this.mapas.get(mapa)?.vende[i]; return Array.isArray(l) ? l : null; }

  sirve(obj) { return this.juego.mochila.existe(obj); }

  // Con cuenta y su historia (la mochila es de ahí)
  activa(j) { return this.activos && j.hallazgos instanceof Set && this.juego.mochila.activa(j); }

  // ------------------------------------------------------------ cargar, guardar y contar

  cargar(j) { // después de Mochila.cargar
    j.hallazgos = null;
    if (!this.activos || !this.juego.mochila.activa(j)) return;
    const c = j.cuenta;
    j.hallazgos = new Set((Array.isArray(c.hallazgos) ? c.hallazgos : []).filter((k) => typeof k === 'string' && CLAVE.test(k)).slice(0, 2000));
    j.regalosHoy = {};
    for (const [k, v] of Object.entries(c.regalosHoy ?? {}).slice(0, 100)) if (CLAVE.test(k) && typeof v === 'string' && v === hoy()) j.regalosHoy[k] = v;
    j.arboles = new Map();
    for (const [k, v] of Object.entries(c.arboles ?? {}).slice(0, 300)) {
      const a = Number(k);
      if (!this.arboles.has(a) || !Array.isArray(v) || !esEntero(v[0], 0, this.bayas.length - 1) || !Number.isFinite(v[1]) || !esEntero(v[2], 0, 15)) continue;
      j.arboles.set(a, [v[0], Math.min(v[1], Date.now()), v[2]]);
    }
  }

  guardar(j) {
    j.cuenta.hallazgos = [...j.hallazgos];
    j.cuenta.regalosHoy = { ...j.regalosHoy };
    j.cuenta.arboles = Object.fromEntries(j.arboles);
    this.juego.mochila.guardar(j);
  }

  // Cómo está un árbol para j: { baya (0 = suelo vacío), fase (1 a 5), regadas (cuántas), regada (ya en esta fase) }
  planta(j, a, ahora = Date.now()) {
    const v = j.arboles.get(a);
    if (!v) { const baya = this.arboles.get(a) ?? 0; return { baya, fase: baya ? FASE_MADURA : 0, regadas: 0, regada: true }; }
    if (!v[0]) return { baya: 0, fase: 0, regadas: 0, regada: true };
    const fase = Math.min(FASE_MADURA, 1 + Math.floor((ahora - v[1]) / (this.bayas[v[0]].horas * HORA)));
    return { baya: v[0], fase, regadas: [1, 2, 4, 8].filter((b) => v[2] & b).length, regada: fase >= FASE_MADURA || Boolean(v[2] & (1 << (fase - 1))) };
  }

  // Lo que se le manda al navegador: qué bolas ya recogió y cómo van sus árboles { árbol: [baya, fase] }
  estado(j) {
    if (!this.activa(j)) return null;
    return {
      bolas: [...j.hallazgos].filter((k) => !k.startsWith('r:') && k.includes('#')),
      arboles: Object.fromEntries([...this.arboles.keys()].map((a) => { const p = this.planta(j, a); return [a, [p.baya, p.fase]]; })),
    };
  }

  enviar(j) {
    const e = this.estado(j);
    if (!e) return;
    const texto = JSON.stringify(e);
    if (j.hallazgosVisto === texto) return;
    j.hallazgosVisto = texto;
    this.juego.enviar(j, { t: 'hallazgos', ...e });
  }

  // Al llegar a un mapa: por si alguna planta creció
  alLlegar(j) { if (this.activa(j)) this.enviar(j); }

  // ------------------------------------------------------------ estorban el paso

  // ¿Hay algo ahí? Una Poké Ball que j no ha recogido o un árbol. Sin j: donde puede haberlo (la gente que camina
  // no pasa por encima)
  en(mapa, x, y, j = null) {
    const s = this.mapas.get(mapa?.id);
    if (!s) return false;
    const k = y * mapa.ancho + x, b = s.bolas.get(k);
    if (j && !this.activa(j)) return false;
    return s.arboles.has(k) || Boolean(b && !(j && j.hallazgos.has(b.clave)));
  }

  // ------------------------------------------------------------ recoger

  dialogo(j, textos, extra) { this.juego.entrenadores.dialogo(j, textos, extra); }

  esperar(j, e) { j.historiaEspera = { ...e, mapa: j.mapa, hasta: Date.now() + ESPERA_MS }; }

  // A la mochila, sin avisos. Las MT no se repiten (no se gastan). false si no cabe
  meter(j, obj, n) {
    const mo = this.juego.mochila, mt = this.datos.reglas?.movDeMT?.has(obj);
    if (mt && j.mochila.has(obj)) return true;
    if (!mo.cabe(j, obj, mt ? 1 : n)) return false;
    mo.sumar(j, obj, mt ? 1 : n);
    return true;
  }

  // "2 × Poción", "MT39 (Tumba Rocas)"
  llama(obj, n = 1) {
    const mov = this.datos.reglas?.movDeMT?.get(obj), nombre = this.juego.mochila.nombre(obj);
    return `${n > 1 ? `${n} × ` : ''}${nombre}${mov ? ` (${this.datos.nombreMov(mov)})` : ''}`;
  }

  fanfarria(obj) { return this.datos.reglas?.movDeMT?.has(obj) ? FANFARRIA.mt : FANFARRIA.objeto; }

  // Un registro por día y cuenta. Cero indica recogido, un id positivo queda pendiente si la mochila se llenó.
  monticulos(j) {
    if (!this.activa(j)) return [];
    const dia = hoy();
    const registro = j.cuenta.excavaciones;
    if (registro?.dia !== dia || !registro.puntos || typeof registro.puntos !== 'object' || Array.isArray(registro.puntos))
      j.cuenta.excavaciones = { dia, puntos: {} };
    if (!this.sitios.has(j.mapa)) {
      this.sitios.set(j.mapa, ubicaciones(this.juego.mapas.get(j.mapa), this.mapas.get(j.mapa)));
    }
    return this.sitios.get(j.mapa).filter(([x, y]) => j.cuenta.excavaciones.puntos[`${j.mapa}:${x},${y}`] !== 0);
  }

  actualizarTierra(j) {
    this.juego.enviar(j, { t: 'monticulos', mapa: j.mapa, monticulos: this.monticulos(j) });
  }

  nuevoDia(j) {
    if (this.activa(j) && j.cuenta.excavaciones?.dia !== hoy()) this.actualizarTierra(j);
  }

  puntoDelante(j) {
    if (j.surf || j.trato || j.pelea || !DIRECCIONES[j.dir]) return null;
    const [dx, dy] = DIRECCIONES[j.dir], x = j.x + dx, y = j.y + dy;
    if (!this.monticulos(j).some(([a, b]) => a === x && b === y)) return null;
    const mapa = this.juego.mapaDe(j);
    if (mapa.celdas[y * mapa.ancho + x] !== mapa.celdas[j.y * mapa.ancho + j.x] || this.juego.npcs.en(mapa, x, y, j)) return null;
    return `${j.mapa}:${x},${y}`;
  }

  puedeExcavar(j) {
    const mov = this.datos.idMov('Dig');
    return j.mochila.has(this.juego.mochila.mtDe('Dig')) || j.equipo.some(p => p.movimientos.includes(mov));
  }

  excavar(j, e) {
    if (e.dia !== hoy() || this.puntoDelante(j) !== e.clave || !this.puedeExcavar(j)) return this.actualizarTierra(j);
    const puntos = j.cuenta.excavaciones.puntos;
    const pendiente = puntos[e.clave];
    const obj = this.sirve(pendiente) ? pendiente : this.datos.idObj(desenterrar());
    if (!this.sirve(obj)) return this.dialogo(j, ['No se pudo sacar el objeto. Vuelve a intentarlo.']);
    if (!this.meter(j, obj, 1)) {
      puntos[e.clave] = obj;
      this.guardar(j);
      return this.dialogo(j, ['No cabe en la MOCHILA. Haz espacio y vuelve a excavar aquí.']);
    }
    puntos[e.clave] = 0;
    this.guardar(j);
    this.actualizarTierra(j);
    this.juego.mochila.enviar(j, '');
    return this.dialogo(j, [`¡Desenterraste ${this.llama(obj)}!`], { fan: [0, this.fanfarria(obj)] });
  }

  // Pulsaste A sin nadie enfrente: ¿una Poké Ball, un árbol de bayas o algo escondido? true si había algo
  buscar(j) {
    const mapa = this.juego.mapaDe(j), s = this.mapas.get(mapa?.id);
    if (!this.activa(j) || j.pelea) return false;
    const clave = this.puntoDelante(j);
    if (clave) {
      if (!this.puedeExcavar(j)) {
        this.dialogo(j, ['Hay tierra removida. Necesitas la MT28 o un Pokémon que sepa EXCAVAR.']);
      } else {
        this.dialogo(j, ['Algo brilla bajo la tierra.\n¿Quieres usar EXCAVAR?'], { opciones: ['SÍ', 'NO'], seguir: true });
        this.esperar(j, { tipo: 'excavar', clave, dia: hoy() });
      }
      return true;
    }
    if (!s) return false;
    const [ex, ey] = casillaDeEnfrente(mapa, j.x, j.y, j.dir), [dx, dy] = DIRECCIONES[j.dir];
    const bola = s.bolas.get(ey * mapa.ancho + ex), aqui = (j.y + dy) * mapa.ancho + j.x + dx;
    if (bola && !j.hallazgos.has(bola.clave)) return this.recoger(j, bola);
    if (j.x + dx < 0 || j.x + dx >= mapa.ancho) return false;
    if (s.arboles.has(aqui)) return this.arbol(j, s.arboles.get(aqui));
    const oculto = s.ocultos.get(aqui);
    if (oculto && !j.hallazgos.has(oculto.clave)) return this.recoger(j, oculto);
    return false;
  }

  recoger(j, { clave, obj, n }) {
    if (!this.meter(j, obj, n)) {
      this.dialogo(j, [`¡${j.nombre} encontró ${this.llama(obj, n)}!`, 'Pero no te cabe en la MOCHILA…']);
      return true;
    }
    j.hallazgos.add(clave);
    this.guardar(j);
    this.enviar(j);
    this.juego.mochila.enviar(j, '');
    this.dialogo(j, [`¡${j.nombre} encontró ${this.llama(obj, n)}!`, `${j.nombre} lo guardó en la MOCHILA.`], { fan: [0, this.fanfarria(obj)] });
    this.juego.log?.(`${j.nombre} encontró ${this.llama(obj, n)} (${clave})`);
    return true;
  }

  // Rompió una piedra con GOLPE ROCA: a veces hay un FÓSIL debajo. Lo que se dice, o nada
  bajoRoca(j) {
    if (!this.activa(j) || !this.fosiles.length || Math.random() >= (this.probFosil ?? PROB_FOSIL)) return [];
    const obj = this.fosiles[Math.floor(Math.random() * this.fosiles.length)];
    if (!this.meter(j, obj, 1)) return [];
    this.guardar(j);
    this.juego.mochila.enviar(j, '');
    this.juego.log?.(`${j.nombre} encontró ${this.llama(obj)} bajo una piedra`);
    return [`¡Había algo debajo!\f¡${j.nombre} encontró ${this.llama(obj)}!`];
  }

  // ------------------------------------------------------------ lo que te regala la gente

  // j le habla al NPC i (ya se revisó que está enfrente). true si es de los que regalan algo
  hablar(j, i) {
    const mapa = this.juego.mapaDe(j), n = this.juego.npcs.de(mapa)[i]?.n, id = n?.regalo ?? n?.i;
    const r = id === undefined || (!n.regalo && (!n.da || (n.actor && !n.actor.startsWith('propio-')))) ? null : this.mapas.get(mapa.id)?.regalos[id];
    if (!r || (n.actor && this.juego.historiaDe(j)?.visible(j, n.actor) === false)) return false;
    const clave = `r:${mapa.id}#${id}`, ya = r.ya.length ? r.ya : r.antes.slice(0, 1);
    if (!this.activa(j) || j.pelea) { this.dialogo(j, r.sin ?? ya); return true; }
    if (r.desde && !this.juego.historiaDe(j)?.hecho(j, r.desde)) { this.dialogo(j, r.todavia); return true; }
    if (!r.siempre && (r.diario ? j.regalosHoy[clave] === hoy() : j.hallazgos.has(clave))) { this.dialogo(j, ya); return true; }
    if (r.varios) { this.cambiar(j, clave, r); return true; }
    if (this.juego.partidas?.tiene(r)) { this.juego.partidas.hablar(j, clave, r); return true; }
    if (this.juego.oficios?.tiene(r)) { this.juego.oficios.hablar(j, clave, r); return true; }
    if (!this.trae(j, r)) { this.dialogo(j, r.sin); return true; }
    if (!r.pregunta) { this.dar(j, clave, r, r.antes); return true; }
    this.dialogo(j, r.antes, { opciones: r.menu ?? ['SÍ', 'NO'], seguir: true });
    this.esperar(j, { tipo: 'regalo', clave, r });
    return true;
  }

  yaHoy(j, clave) { return j.regalosHoy[clave] === hoy(); }
  marcarHoy(j, clave) { j.regalosHoy[clave] = hoy(); }

  // ¿Llevas lo que te pide a cambio?
  trae(j, r) { return (r.toma ?? []).every(([obj, n]) => (j.mochila.get(obj) ?? 0) >= n); }

  // Quien te cambia varias cosas, una vez cada una (la niña con sed de CIUDAD AZULONA): eliges cuál le das de las que llevas
  cambiar(j, clave, r) {
    const [mapa, i] = clave.split('#'), quedan = r.varios.map((v, k) => ({ r: v, clave: `${mapa}#${Number(i) + 1000 * (k + 1)}` })).filter((v) => !j.hallazgos.has(v.clave));
    const lleva = quedan.filter((v) => this.trae(j, v.r));
    if (!lleva.length) return this.dialogo(j, quedan.length ? r.sin : r.ya);
    this.dialogo(j, r.antes, { opciones: [...lleva.map((v) => this.juego.mochila.nombre(v.r.toma[0][0]).toUpperCase()), 'NO'], seguir: true });
    return this.esperar(j, { tipo: 'regalo', cambios: lleva });
  }

  // Cuántas especies de KANTO tiene registradas (las cuentan los AYUDANTES del PROF. OAK)
  registradas(j) { return new Set([...(j.dex?.atrapados ?? [])].map((sp) => this.datos.especie(sp)?.num).filter((n) => esEntero(n, 1, 151))).size; }

  // Te da un POKéMON (o un HUEVO, que se abre caminando como los de la GUARDERÍA)
  darPoke(j, clave, r, antes) {
    const h = this.juego.historiaDe(j), lleno = j.equipo.length >= MAX_EQUIPO && (j.caja ?? []).length >= MAX_CAJA;
    if (r.poke ? lleno : !this.juego.crianza.regalar(j, r.huevo)) {
      return this.dialogo(j, r.poke ? ['¡No queda sitio para más POKéMON!\f¡Las CAJAS POKéMON están llenas!'] : ['Oooh… Tienes demasiados HUEVOS.\nNo te queda sitio para éste…']);
    }
    if (r.poke && !h?.darPokemon(j, ...r.poke)) return undefined;
    j.hallazgos.add(clave);
    this.guardar(j);
    this.dialogo(j, [...antes, ...(r.poke ? r.dice : [`¡${j.nombre} recibió un HUEVO!\fCamina con él para que se abra.`]), ...r.luego], { fan: [antes.length, 370] });
    return this.juego.log?.(`a ${j.nombre} le dieron ${r.poke ? this.datos.nombreEspecie(r.poke[0]) : 'un HUEVO'} (${clave})`);
  }

  dar(j, clave, r, antes) {
    if (r.poke || r.huevo) return this.darPoke(j, clave, r, antes);
    if (r.paga && j.dinero < r.paga) return this.dialogo(j, ['No te alcanza el dinero…']);
    if (!this.trae(j, r)) return undefined;
    const falta = r.da.find(([obj, n]) => !this.juego.mochila.cabe(j, obj, n));
    if (falta) return this.dialogo(j, [...antes, `¡Pero no te cabe ${this.llama(...falta)} en la MOCHILA!`]);
    for (const [obj, n] of r.toma ?? []) this.juego.mochila.quitar(j, obj, n);
    for (const [obj, n] of r.da) this.meter(j, obj, n);
    if (r.paga) j.dinero -= r.paga;
    if (r.diario) j.regalosHoy[clave] = hoy(); else if (!r.siempre) j.hallazgos.add(clave);
    this.guardar(j);
    this.juego.mochila.enviar(j, '');
    this.dialogo(j, [...antes, ...r.da.map(([obj, n], k) => r.dice?.[k] ?? `¡${j.nombre} obtuvo ${this.llama(obj, n)}!`), ...r.luego], { fan: [antes.length, this.fanfarria(r.da[0][0])] });
    this.juego.log?.(`a ${j.nombre} le dieron ${r.da.map(([obj, n]) => this.llama(obj, n)).join(' y ')} (${clave})`);
  }

  // Lo que da un líder (o MAGNO y AQUILES, sus PRISMAS) al ganarle (n.premio, del proyecto): lo mete en la mochila y devuelve lo que dice; null si no da nada o
  // ya lo tienes
  premio(j, n) {
    const p = n?.premio, clave = `r:${j.mapa}#${p?.i}`;
    if (!p || !this.activa(j) || j.hallazgos.has(clave)) return null;
    const da = p.da.map(([en, k]) => [this.datos.idObj(en), k]).filter(([obj]) => this.sirve(obj)), falta = da.find(([obj, k]) => !this.juego.mochila.cabe(j, obj, k));
    if (!da.length) return null;
    if (falta) return [...p.antes, `¡Pero no te cabe ${this.llama(...falta)} en la MOCHILA! Vuelve cuando tengas sitio.`];
    for (const [obj, k] of da) this.meter(j, obj, k);
    j.hallazgos.add(clave);
    this.guardar(j);
    this.juego.mochila.enviar(j, '');
    return [...p.antes, ...da.map(([obj, k]) => `¡${j.nombre} obtuvo ${this.llama(obj, k)}!`), ...p.luego];
  }

  // ------------------------------------------------------------ los árboles de bayas (con los textos del juego)

  arbol(j, a) {
    const p = this.planta(j, a), b = this.bayas[p.baya], nombre = b ? this.juego.mochila.nombre(b.obj) : '';
    if (!p.baya) {
      const tengo = this.bayas.flatMap((x, k) => (x && j.mochila.get(x.obj) > 0 ? [k] : [])).slice(0, MAX_BAYAS_MENU);
      if (!tengo.length) { this.dialogo(j, ['Es un suelo blando y fértil.']); return true; }
      this.dialogo(j, ['Es un suelo blando y fértil.\n¿Quieres plantar una BAYA?'], { opciones: [...tengo.map((k) => this.juego.mochila.nombre(this.bayas[k].obj)), 'NO'], seguir: true });
      this.esperar(j, { tipo: 'arbol', a, plantar: tengo });
      return true;
    }
    if (p.fase >= FASE_MADURA) {
      const n = cosecha(b, p.regadas);
      this.dialogo(j, [`¡Una planta de ${nombre}!\n¡Hay ${n}!`, `¿Quieres recoger ${n > 1 ? 'las bayas' : 'la baya'}?`], { opciones: ['SÍ', 'NO'], seguir: true });
      this.esperar(j, { tipo: 'arbol', a, recoger: n });
      return true;
    }
    const como = [`Aquí se ha plantado\nuna ${nombre}.`, `${nombre} ha brotado.`, `El brote de ${nombre} está creciendo.`, `Las flores de ${nombre} están floreciendo.`][p.fase - 1];
    const cubo = this.datos.idObj('Wailmer Pail');
    if (p.regada || !(j.mochila.get(cubo) > 0)) { this.dialogo(j, [como, this.falta(j, a)]); return true; }
    this.dialogo(j, [como, `¿Quieres regar la planta de ${nombre}\ncon la ${this.juego.mochila.nombre(cubo).toUpperCase()}?`], { opciones: ['SÍ', 'NO'], seguir: true });
    this.esperar(j, { tipo: 'arbol', a, regar: p.fase });
    return true;
  }

  // Cuánto le falta para dar bayas (el juego no lo dice, pero aquí el reloj es el de verdad)
  falta(j, a) {
    const [baya, desde] = j.arboles.get(a), min = Math.max(1, Math.ceil((desde + this.bayas[baya].horas * HORA * (FASE_MADURA - 1) - Date.now()) / 60000));
    return `Dará bayas en ${min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`}.`;
  }

  // Contestaste a un regalo o a un árbol (lo llama Historia.seguir: ya revisó el mapa y la hora)
  seguir(j, m, e) {
    if (!this.activa(j)) return undefined;
    if (e.tipo === 'excavar') return m.opcion === 0 ? this.excavar(j, e) : undefined;
    if (e.oficio) return this.juego.oficios.seguir(j, m, e);
    if (e.partida) return this.juego.partidas.seguir(j, m, e);
    if (e.tipo === 'regalo') {
      const { clave, r } = e.cambios ? e.cambios[m.opcion] ?? {} : e;
      if (!r) return undefined;
      if (!e.cambios && m.opcion !== (r.buena ?? 0)) return this.dialogo(j, r.no ?? []);
      if (!r.siempre && (j.hallazgos.has(clave) || j.regalosHoy[clave] === hoy())) return undefined;
      const n = r.vistos ? this.registradas(j) : 0, con = (l) => l.map((t) => t.replaceAll('{VISTOS}', n));
      if (n < (r.vistos ?? 0)) return this.dialogo(j, con(r.faltan));
      return this.dar(j, clave, r, e.cambios ? r.antes : con(r.si ?? []));
    }
    const p = this.planta(j, e.a);
    if (e.plantar) {
      const baya = e.plantar[m.opcion], b = this.bayas[baya];
      if (!b || p.baya || !(j.mochila.get(b.obj) > 0)) return;
      this.juego.mochila.quitar(j, b.obj, 1);
      j.arboles.set(e.a, [baya, Date.now(), 0]);
      this.listo(j, [`${j.nombre} plantó una ${this.juego.mochila.nombre(b.obj)}\nen el suelo.`, this.falta(j, e.a)]);
      return;
    }
    if (m.opcion !== 0) return e.recoger ? this.dialogo(j, [`${j.nombre} no recogió las bayas.`]) : undefined;
    const b = this.bayas[p.baya];
    if (e.recoger && b && p.fase >= FASE_MADURA) {
      if (!this.meter(j, b.obj, e.recoger)) return this.dialogo(j, ['El BOLSILLO de BAYAS\nde la BOLSA está lleno.', 'No puedes recoger más BAYAS.']);
      j.arboles.set(e.a, [0, 0, 0]);
      this.listo(j, [`¡${j.nombre} recogió ${this.llama(b.obj, e.recoger)}!`, 'El suelo se ha vuelto blando\ny fértil de nuevo.'], { fan: [0, FANFARRIA.baya] });
    } else if (e.regar === p.fase && b && !p.regada) {
      j.arboles.get(e.a)[2] |= 1 << (p.fase - 1);
      this.listo(j, [`${j.nombre} regó la planta de ${this.juego.mochila.nombre(b.obj)}.`, 'Parece sentarle muy bien a la planta.', this.falta(j, e.a)]);
    }
  }

  listo(j, textos, extra) {
    this.guardar(j);
    this.enviar(j);
    this.juego.mochila.enviar(j, '');
    this.dialogo(j, textos, extra);
  }

  // ------------------------------------------------------------ pescar

  // Usó una caña desde la mochila: hay que estar mirando el agua. Devuelve lo que se dice en la mochila, o '' si ya
  // salió un texto en el mapa
  pescar(j, en) {
    const mapa = this.juego.mapaDe(j), [x, y] = casillaDeEnfrente(mapa, j.x, j.y, j.dir), [desde, pesos] = CANAS[en];
    if (!esAgua(mapa, x, y)) return 'Ponte frente al agua para lanzar la caña.';
    if (!puedePelear(j.equipo)) return 'Tus POKéMON están muy cansados para pelear.';
    const t = mapa.encuentrosPesca;
    if (!mapa.canas) mapa.canas = {};
    const tabla = t && (mapa.canas[en] ??= { tasa: t.tasa, ranuras: t.ranuras.slice(desde, desde + pesos.length), pesos });
    if (!this.juego.peleas.siSirve(tabla) || this.azar() < 0.5) { this.dialogo(j, ['. . .   . . .', 'No ha picado nada…']); return ''; }
    this.dialogo(j, ['. . .   . . .', '¡Eh! ¡Algo ha picado!', '¡Has pescado un POKéMON!'], { seguir: true });
    this.esperar(j, { tipo: 'salvaje', tabla, pesca: true });
    return '';
  }

  azar() { return Math.random(); }
}
