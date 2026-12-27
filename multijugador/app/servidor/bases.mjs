// Las BASES SECRETAS de Hoenn: con un POKéMON que sepa DAÑO SECRETO abres un hueco en una pared, un árbol o un arbusto y adentro
// tienes tu cuartel. Una por cuenta y cada lugar de quien llegó primero; los demás la ven abierta, entran a verla y pueden pelear
// una vez al día con el equipo de su dueño (lo lleva la IA). Hay 24 interiores para 75 lugares: varias bases usan el mismo mapa,
// así que dentro solo ves a quien está en la misma que tú (`j.base` = la cuenta del dueño).
//
// Lo de cada quien va en su cuenta:  base { s: lugar, deco: [[decoración, x, y]...] }  y  decoraciones { número: cuántas tiene }
//   (contando las que están puestas). Los datos, de herramientas/bases.mjs (datos/bases.json); dónde cabe cada cosa, publico/baseReglas.js
//   navegador -> servidor   { t: 'base', accion: 'poner', n, x, y } | 'guardar', lugar | 'comprar', n, cuantas | 'irse'
//   servidor -> navegador   { t: 'base', modo: 'base' | 'tienda', mapa, deco, cosas: { n: cuántas sin poner }, venta: [n...], dinero, nota?, abre? }
import { sinSalud } from './combate/pokemon.mjs';
import { celda } from '../publico/reglas.js';
import { componer, parchesDe, porQueNo, sinDecoracion, notaDe, MAX_DECO, MB_DECO } from '../publico/baseReglas.js';

const MOVIMIENTO = 'Secret Power', TIENE_TOPE = 99, COMPRA_TOPE = 20;
const DUENO = 0; // el NPC de cada interior
const GLOBOS = { 28: 'globoRojo', 29: 'globoAzul', 30: 'globoAmarillo', 39: 'lodo' };
const REGALA = { mapa: '0.26', i: 33, mt: 'TM43' }; // quien te da la MT de DAÑO SECRETO
const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
// Qué hay ahí, por el número del lugar (de diez en diez: cuatro interiores de cada cueva, de árbol y de arbusto)
const claseDe = (s) => { const g = Math.floor(s / 10); return g >= 20 ? 'arbusto' : g >= 16 ? 'arbol' : 'pared'; };
const HUECO = { pared: 'Hay una muesca en la pared.', arbol: 'Es un árbol enorme: arriba cabría alguien.', arbusto: 'Entre los arbustos parece que hay un hueco.' };
const ABRE = { pared: '¡Se abrió la entrada de una cueva!', arbol: '¡Cayó una liana: ya se puede trepar!', arbusto: '¡Se abrió un paso entre los arbustos!' };

export class Bases {
  constructor(juego, combate, datos) {
    this.juego = juego;
    this.combate = combate;
    this.datos = datos?.version === 1 && Array.isArray(datos.deco) ? datos : null;
    this.interiores = new Set((this.datos?.interiores ?? []).map(([m]) => m).filter((m) => juego.mapas.get(m)?.acertijo?.tipo === 'base'));
    this.porSitio = new Map(); // lugar -> cuenta
    if (this.datos) for (const c of juego.cuentas?.lista?.values() ?? []) this.revisar(c);
  }

  es(idMapa) { return this.interiores.has(idMapa); }
  // ¿Se ven estos dos? (en el mismo mapa ya están)
  juntos(j, o) { return !this.es(j.mapa) || j.base === o.base; }
  interior(s) { return this.datos.interiores[Math.floor(s / 10)]; }

  // Lo guardado en una cuenta, como debe estar (al cargar: quizá cambió algo de los datos)
  revisar(c) {
    if (c.decoraciones) c.decoraciones = Object.fromEntries(Object.entries(c.decoraciones).filter(([n, k]) => this.datos.deco[n] && entero(k, 1, TIENE_TOPE)));
    if (!c.base) return;
    const s = c.base.s, mapa = this.datos.sitios[s] && this.juego.mapas.get(this.interior(s)?.[0]);
    if (!mapa || !this.es(mapa.id) || this.porSitio.has(s)) { delete c.base; return; }
    const deco = [], cuantas = {};
    for (const d of Array.isArray(c.base.deco) ? c.base.deco.slice(0, MAX_DECO) : []) {
      if (!Array.isArray(d) || d.length !== 3 || !d.every(Number.isInteger) || (cuantas[d[0]] ?? 0) >= (c.decoraciones?.[d[0]] ?? 0) || porQueNo(this.datos, mapa, deco, ...d)) continue;
      cuantas[d[0]] = (cuantas[d[0]] ?? 0) + 1;
      deco.push(d);
    }
    c.base = { s, deco };
    this.porSitio.set(s, c);
  }

  dueno(s) {
    const c = this.porSitio.get(s);
    if (c && (c.base?.s !== s || this.juego.cuentas?.cuenta(c.nombre) !== c)) { this.porSitio.delete(s); return null; } // borraron su cuenta
    return c ?? null;
  }

  guardar() { this.juego.cuentas?.guardar(); }
  decir(j, textos, extra) { this.juego.acertijos.decir(j, textos, extra); }
  preguntar(j, textos, si) { this.juego.acertijos.preguntar(j, textos, si); }
  lugarDe(s) { return this.juego.mapas.get(this.datos.sitios[s][0])?.nombre ?? 'algún lado'; }

  // ------------------------------------------------------------ desde afuera

  // Los parches de las entradas que ya están abiertas (acertijo 'bases')
  verEntradas({ c, r }) { r.parches = c.sitios.filter(([, , s]) => this.dueno(s)).map((q) => q[3]); }

  // A mirando un lugar de esos
  frente(j, s) {
    const c = this.dueno(s), mia = j.cuenta?.base, clase = claseDe(s), datos = this.combate;
    if (c === j.cuenta && c) { this.entrar(j, c); return; }
    if (c) { this.preguntar(j, [`Es la BASE SECRETA de ${c.nombre}.`, '¿Quieres entrar?'], () => { if (this.dueno(s) === c) this.entrar(j, c); }); return; }
    const id = datos?.idMov(MOVIMIENTO) ?? -1, p = id > 0 ? j.equipo?.find((q) => q?.movimientos?.includes(id)) : null, mov = id > 0 ? datos.nombreMov(id).toUpperCase() : '';
    if (!p) { this.decir(j, [HUECO[clase], `Quizá un POKéMON que sepa ${mov} podría hacer algo aquí…`]); return; }
    if (!j.cuenta) { this.decir(j, [HUECO[clase], 'Para tener una BASE SECRETA necesitas entrar con tu cuenta.']); return; }
    const quien = datos.nombreEspecie(p.especie).toUpperCase(), abre = () => { if (!this.dueno(s) && !j.pelea) this.abrir(j, s, `¡${quien} usó ${mov}!`); };
    const pide = `${quien} sabe ${mov}. ¿Quieres hacer aquí tu BASE SECRETA?`;
    if (mia) this.preguntar(j, [`Ya tienes una BASE SECRETA en ${this.lugarDe(mia.s)}. Solo se puede tener una.`, `¿Quieres dejarla y mudarte aquí? Tus decoraciones se guardan en tu PC.`], abre);
    else this.preguntar(j, [HUECO[clase], pide], abre);
  }

  abrir(j, s, dice) {
    const c = j.cuenta;
    if (c.base) this.cerrar(c);
    c.base = { s, deco: [] };
    this.porSitio.set(s, c);
    this.guardar();
    this.refrescarEntrada(s, 'derrumbe');
    this.juego.log?.(`${j.nombre} hizo su BASE SECRETA en ${this.lugarDe(s)} (${s})`);
    this.juego.acertijos.contar(j, [dice, ABRE[claseDe(s)]], () => {
      if (c.base?.s === s && this.entrar(j, c)) this.decir(j, ['¡Esta es tu BASE SECRETA!', 'Enciende el PC para poner tus decoraciones. Las venden en la tienda de CIUDAD ARBORADA y, por correo, en tu propio PC.']);
    });
  }

  // Deja de haber base ahí: quien esté adentro sale
  cerrar(c) {
    const s = c.base?.s;
    if (!s) return;
    for (const o of [...this.juego.jugadores.values()]) if (this.es(o.mapa) && o.base === c) this.salir(o);
    this.porSitio.delete(s);
    delete c.base;
    this.guardar();
    this.refrescarEntrada(s);
  }

  refrescarEntrada(s, suena = null) {
    const [mapa] = this.datos.sitios[s];
    for (const o of this.juego.jugadores.values()) if (o.mapa === mapa) this.juego.acertijos.refrescar(o, suena);
  }

  // ------------------------------------------------------------ entrar y salir

  entrar(j, c) {
    const [id] = this.interior(c.base.s), mapa = this.juego.mapas.get(id), w = mapa?.warps?.find(Boolean);
    if (!w || j.pelea) return false;
    const de = { mapa: j.mapa, x: j.x, y: j.y }, antes = [j.base, j.entrada];
    j.base = c;
    j.entrada = de;
    if (this.juego.teletransportar(j, id, w.x, w.y, 2)) return true;
    [j.base, j.entrada] = antes;
    return false;
  }

  // Dónde queda quien sale (o quien se desconecta adentro)
  lugar(j) {
    if (!this.es(j.mapa)) return null;
    if (j.entrada && this.juego.mapas.has(j.entrada.mapa)) return { ...j.entrada, dir: 1 };
    const n = this.datos.interiores.findIndex(([m]) => m === j.mapa), s = j.base?.base?.s ?? Object.keys(this.datos.sitios).find((k) => Math.floor(k / 10) === n), [mapa, x, y] = this.datos.sitios[s];
    return { mapa, x, y: y + 1, dir: 1 };
  }

  // Salió por la puerta. true si estaba en una base
  salir(j) {
    const l = this.lugar(j);
    if (!l || !this.juego.teletransportar(j, l.mapa, l.x, l.y, 1)) return false;
    j.base = j.entrada = null;
    this.juego.enviar(j, { t: 'base' }); // se cierra su ventana
    return true;
  }

  // ------------------------------------------------------------ adentro (acertijo 'base')

  // Llegó sin haber entrado por la puerta (lo trajo un admin): a la base de quien ya está ahí
  alLlegar({ j }) {
    if (j.base?.base && this.interior(j.base.base.s)?.[0] === j.mapa) return;
    j.base = [...this.juego.jugadores.values()].find((o) => o !== j && o.mapa === j.mapa && o.base?.base)?.base ?? null;
    j.entrada = null;
  }

  presente(c) { return [...this.juego.jugadores.values()].some((o) => o.cuenta === c && o.base === c && this.es(o.mapa)); }

  ver({ j, base, e, r }) {
    const c = j.base, n = base.npcs[DUENO], fuera = !c?.base || c === j.cuenta || this.presente(c);
    if (n) r.npcs.set(DUENO, { x: n.x, y: n.y, dir: n.dir, ...(fuera ? { quitado: true } : {}) });
    if (!c?.base) return;
    const q = componer(this.datos, base, c.base.deco, e.rotas);
    r.parches = parchesDe(q);
    r.extra = { munecos: q.munecos.map(([x, y, d]) => [x, y, d]), dueno: { nombre: c.nombre, ...(c.apariencia ?? {}) } };
  }

  // Los globos se revientan (vuelven al entrar otra vez) y los tapetes de nota suenan
  pisar({ a, j, base, e }, k) {
    const c = j.base?.base && componer(this.datos, base, j.base.base.deco, e.rotas).piso.get(k);
    if (!c) return false;
    if (GLOBOS[c.n]) { e.rotas.push(c.lugar); a.refrescar(j, GLOBOS[c.n]); }
    else if (c.mb === MB_DECO.nota) a.refrescar(j, `nota${notaDe(c.n)}`);
    return false;
  }

  // El PC
  usarPC(j) {
    const c = j.base;
    if (!c?.base) return true;
    if (c === j.cuenta) { this.enviar(j, { abre: true }); return true; }
    this.decir(j, [`Es el PC de ${c.nombre}.`, `En su BASE hay ${c.base.deco.length} de ${MAX_DECO} decoraciones.`]);
    return true;
  }

  // Le hablas al dueño (que no está: es su sitio en la base)
  hablarDueno(j) {
    const c = j.base;
    if (!c?.base || c === j.cuenta) return true;
    const ya = this.yaHoy(j, c), equipo = this.equipoDe(c);
    if (ya || !equipo.length || !j.cuenta) { this.decir(j, [`${c.nombre}: ¡Hola, ${j.nombre}! Estás en tu casa.`, ...(ya ? [`${c.nombre}: Ya peleamos hoy. ¡Vuelve mañana!`] : [])]); return true; }
    const nivel = Math.max(...equipo.map((s) => s.nivel));
    this.preguntar(j, [`${c.nombre}: ¡Hola, ${j.nombre}! Bienvenido a mi BASE SECRETA.`, `${c.nombre}: ¿Quieres pelear contra mis POKéMON? (Son ${equipo.length} y el más fuerte es de NV. ${nivel}.)`], () => {
      if (j.base !== c || this.yaHoy(j, c)) return;
      const dia = hoy(), v = j.cuenta.basesHoy;
      j.cuenta.basesHoy = { dia, con: [...(v?.dia === dia ? v.con : []), c.nombre].slice(-100) };
      this.guardar();
      this.juego.peleas.empezarEntrenador(j, { nombre: c.nombre, sets: this.equipoDe(c), trucos: {}, intro: `${c.nombre}: ¡A ver qué tal lo haces en mi BASE!` }, null, {
        enBase: c.nombre, npc: { s: this.juego.mapas.get(j.mapa).npcs[DUENO].s, personaje: c.apariencia?.base ?? null } });
    });
    return true;
  }

  yaHoy(j, c) { const v = j.cuenta?.basesHoy; return v?.dia === hoy() && Array.isArray(v.con) && v.con.includes(c.nombre); }
  equipoDe(c) { return Array.isArray(c.equipo) ? sinSalud(c.equipo).slice(0, 6) : []; }

  alTerminar(j, pelea, lado) {
    if (pelea.b.ganador !== lado || pelea.b.resultado !== 'debilitados') return;
    this.decir(j, [`${pelea.enBase}: ¡Qué bien peleas! Vuelve mañana y me das la revancha.`]);
  }

  // ------------------------------------------------------------ las decoraciones

  puestas(c) { const r = {}; for (const [n] of c.base?.deco ?? []) r[n] = (r[n] ?? 0) + 1; return r; }
  sinPoner(c) { const p = this.puestas(c); return Object.fromEntries(Object.entries(c.decoraciones ?? {}).map(([n, k]) => [n, k - (p[n] ?? 0)]).filter(([, k]) => k > 0)); }

  // Te dan n (premios). true si cupo
  dar(j, n, cuantas = 1) {
    const c = j.cuenta;
    if (!c || !this.datos?.deco[n] || (c.decoraciones?.[n] ?? 0) + cuantas > TIENE_TOPE) return false;
    c.decoraciones = { ...(c.decoraciones ?? {}), [n]: (c.decoraciones?.[n] ?? 0) + cuantas };
    this.guardar();
    return true;
  }

  nombre(n) { return this.datos.deco[n].n; }
  conPrecio() { return (this.todas ??= this.datos.deco.map((d, n) => (d?.v ? n : 0)).filter(Boolean)); }

  // Los de la tienda de decoraciones, y quien regala la MT (la ROM da otro objeto por error: a quien ya le tocó ese, se la da)
  hablar(j, i) {
    if (!this.datos) return false;
    const mapa = this.juego.mapaDe(j), n = this.juego.npcs.de(mapa)[i]?.n, venta = this.datos.tiendas?.[mapa.id]?.[n?.i];
    if (venta) {
      if (!j.cuenta) { this.decir(j, ['Para comprar necesitas entrar con tu cuenta.']); return true; }
      j.tiendaDeco = { mapa: mapa.id, venta };
      this.enviar(j, { abre: true });
      return true;
    }
    if (mapa.id !== REGALA.mapa || n?.i !== REGALA.i || !j.hallazgos?.has(`r:${mapa.id}#${n.i}`) || !(j.mochila instanceof Map)) return false;
    const h = this.juego.hallazgos, mt = [...(this.combate?.reglas?.movDeMT ?? [])].find(([, m]) => m === this.combate.idMov(MOVIMIENTO))?.[0];
    if (!mt || j.mochila.has(mt) || !h.meter(j, mt, 1)) return false;
    this.juego.mochila.guardar(j);
    this.juego.mochila.enviar(j, '');
    this.decir(j, ['¡Oye! La otra vez me equivoqué de objeto. ¡Esto era lo que te quería dar!', `¡${j.nombre} obtuvo ${h.llama(mt, 1)}!`], { fan: [1, h.fanfarria(mt)] });
    return true;
  }

  enSuBase(j) { return Boolean(j.cuenta?.base && j.base === j.cuenta && this.es(j.mapa)); }

  enviar(j, extra = {}) {
    const casa = this.enSuBase(j), c = j.cuenta;
    if (!c) return;
    const venta = casa ? this.conPrecio() : j.tiendaDeco?.mapa === j.mapa ? j.tiendaDeco.venta : [];
    this.juego.enviar(j, { t: 'base', modo: casa ? 'base' : 'tienda', mapa: j.mapa, deco: casa ? c.base.deco : [], cosas: this.sinPoner(c), venta, dinero: j.dinero ?? 0, ...extra });
  }

  nota(j, nota, mal = true) { this.enviar(j, { nota, ...(mal ? { mal: true } : {}) }); }

  mensaje(j, m) {
    if (!this.datos || !j.cuenta || j.pelea) return undefined;
    if (m.accion === 'comprar') return this.comprar(j, m);
    if (!this.enSuBase(j)) return this.juego.enviar(j, { t: 'base' });
    const c = j.cuenta, mapa = this.juego.mapas.get(j.mapa);
    if (m.accion === 'poner') {
      if (!entero(m.n, 1, this.datos.deco.length - 1) || !entero(m.x, 0, 99) || !entero(m.y, 0, 99)) return undefined;
      if (!this.sinPoner(c)[m.n]) return this.nota(j, 'Ya no te queda ninguna de esas.');
      const no = porQueNo(this.datos, mapa, c.base.deco, m.n, m.x, m.y);
      if (no) return this.nota(j, no);
      const deco = [...c.base.deco, [m.n, m.x, m.y]];
      if (this.estorba(c, mapa, deco)) return this.nota(j, 'Ahí hay alguien parado.');
      return this.cambiar(j, deco);
    }
    if (m.accion === 'guardar') {
      if (!entero(m.lugar, 0, c.base.deco.length - 1)) return undefined;
      return this.cambiar(j, sinDecoracion(this.datos, mapa, c.base.deco, m.lugar));
    }
    if (m.accion === 'irse') {
      this.cerrar(c);
      return this.decir(j, ['Guardaste todo y dejaste tu BASE SECRETA. Cuando quieras puedes hacer otra.']);
    }
    return undefined;
  }

  // ¿Taparía a alguien que está ahí? (con lo que ya estaba puesto se camina igual)
  estorba(c, mapa, deco) {
    const { piso } = componer(this.datos, mapa, deco);
    return [...this.juego.jugadores.values()].some((o) => o.base === c && o.mapa === mapa.id && (piso.get(o.y * mapa.ancho + o.x)?.celda ?? 0) >> 4);
  }

  cambiar(j, deco) {
    const c = j.cuenta;
    c.base.deco = deco;
    this.guardar();
    for (const o of this.juego.jugadores.values()) {
      if (o.base !== c || o.mapa !== j.mapa) continue;
      if (o.vista?.est.rotas) o.vista.est.rotas = [];
      this.juego.acertijos.refrescar(o);
      this.bajar(o); // estaba encima de algo que ya no está
    }
    this.enviar(j);
  }

  bajar(o) {
    const m = this.juego.mapaDe(o), e = celda(m, o.x, o.y) & 15;
    if (e === 0 || e === 15 || e === o.elev) return;
    o.elev = e;
    this.juego.corregir(o);
  }

  comprar(j, m) {
    const casa = this.enSuBase(j), venta = casa ? this.conPrecio() : j.tiendaDeco?.mapa === j.mapa ? j.tiendaDeco.venta : [], d = this.datos.deco[m.n];
    if (!venta.includes(m.n) || !d?.v || !entero(m.cuantas, 1, COMPRA_TOPE)) return undefined;
    const total = d.v * m.cuantas;
    if (total > (j.dinero ?? 0)) return this.nota(j, 'No te alcanza el dinero.');
    if (!this.dar(j, m.n, m.cuantas)) return this.nota(j, 'No puedes tener tantas de esa.');
    this.juego.mochila.cobrar(j, total);
    return this.nota(j, `Compraste ${m.cuantas > 1 ? `${m.cuantas} × ` : ''}${d.n} por ${total}$. ${casa ? 'Ya la puedes poner.' : 'Te espera en el PC de tu BASE SECRETA.'}`, false);
  }
}

export const TIPOS_BASES = {
  bases: {
    ver(q) { q.a.juego.bases?.verEntradas(q); },
    frente(q, x, y) {
      const s = q.c.sitios.find(([a, b]) => a === x && b === y);
      if (s && q.a.juego.bases?.datos) { q.a.juego.bases.frente(q.j, s[2]); return true; }
      return false;
    },
  },
  base: {
    nuevo: () => ({ rotas: [] }),
    alLlegar(q) { q.a.juego.bases?.alLlegar(q); },
    ver(q) { q.a.juego.bases?.ver(q); },
    pisar(q, k) { return q.a.juego.bases?.pisar(q, k) ?? false; },
    frente(q, x, y) { return x === q.c.pc[0] && y === q.c.pc[1] && q.a.juego.bases?.usarPC(q.j) === true; },
    hablar(q, i) { return i === DUENO && q.a.juego.bases?.hablarDueno(q.j) === true; },
  },
};
