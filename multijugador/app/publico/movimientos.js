// Qué movimientos puede tener un Pokémon, como en los juegos. Lo comparten el servidor y el navegador.
//   - los que su especie (y las anteriores de su línea evolutiva) aprende por nivel, hasta el nivel que tiene:
//     se pueden recordar cuando quieras, como con el recordador de movimientos;
//   - los de las MT y MO que tienes en la mochila, si su especie es compatible (de invitado: todas las MT);
//   - los que ya sabía (llegó por intercambio, tiraste la MT...): eso lo revisa el servidor contra el equipo
//     guardado (ver revisarMovimientos en servidor/combate/pokemon.mjs).
// Lo demás que la ROM dice que una especie puede aprender (tutores, crianza, MT de otras generaciones) no se
// puede elegir: todavía no hay quien lo enseñe.
export const MAX_MOVS = 4;
const MAX_LINEA = 4; // cuántas especies anteriores se miran

const esId = (v) => Number.isInteger(v) && v > 0 && v < 4096;

export class Aprendizaje {
  // especies: datos/combate/especies.json (nv = [[movimiento, nivel]], ev = evoluciones, num);
  // aprendizaje: aprendizaje.json (por especie, todo lo que puede llegar a aprender, también con MT);
  // infoObj: objetos-info.json (m = el movimiento que enseña cada MT o MO)
  constructor({ especies, aprendizaje = [], infoObj = [] }) {
    this.especies = Array.isArray(especies) ? especies : [];
    this.previa = new Map(); // de quién evoluciona cada especie
    this.porNumero = new Map(); // la primera especie de cada número (las formas sin lista usan la suya)
    this.especies.forEach((e, sp) => {
      if (!e) return;
      if (Number.isInteger(e.num) && !this.porNumero.has(e.num)) this.porNumero.set(e.num, sp);
      for (const ev of Array.isArray(e.ev) ? e.ev : []) if (esId(ev?.[2]) && !this.previa.has(ev[2])) this.previa.set(ev[2], sp);
    });
    this.listas = (Array.isArray(aprendizaje) ? aprendizaje : []).map((l) => (Array.isArray(l) ? new Set(l.filter(esId)) : null));
    this.movDeMT = new Map(); // objeto -> movimiento
    this.mtDeMov = new Map(); // movimiento -> objeto (la primera que lo enseña)
    (Array.isArray(infoObj) ? infoObj : []).forEach((o, id) => {
      if (!o || !esId(o.m)) return;
      this.movDeMT.set(id, o.m);
      if (!this.mtDeMov.has(o.m)) this.mtDeMov.set(o.m, id);
    });
  }

  // ¿Se sabe qué enseña cada MT? (los datos sacados con un extractor viejo no lo traen)
  get conMT() { return this.movDeMT.size > 0; }

  // La especie y las anteriores de su línea (la propia primero)
  linea(sp) {
    const r = [sp];
    for (let p = this.previa.get(sp); p !== undefined && r.length <= MAX_LINEA && !r.includes(p); p = this.previa.get(p)) r.push(p);
    return r;
  }

  // [[movimiento, nivel]] de una especie (las formas sin lista propia usan la de su número)
  porNivel(sp) {
    const e = this.especies[sp];
    if (!e) return [];
    if (Array.isArray(e.nv) && e.nv.length) return e.nv;
    const base = this.especies[this.porNumero.get(e.num)];
    return Array.isArray(base?.nv) ? base.nv : [];
  }

  // Todo lo que la especie puede llegar a aprender (un Set; vacío si no hay datos)
  aprende(sp) { return this.listas[sp] || new Set(); }

  // Lo que ya aprendió por nivel: Map movimiento -> nivel (el más bajo de su línea). Nivel 0 = al evolucionar.
  recordables(sp, nivel) {
    const r = new Map();
    for (const x of this.linea(sp)) {
      for (const par of this.porNivel(x)) {
        const [m, nv] = Array.isArray(par) ? par : [];
        if (!esId(m) || !Number.isInteger(nv) || nv > nivel) continue;
        if (!r.has(m) || nv < r.get(m)) r.set(m, nv);
      }
    }
    return r;
  }

  // A qué nivel aprende `mov` (de su línea), o null si no lo aprende por nivel
  nivelDe(sp, mov) {
    let mejor = null;
    for (const x of this.linea(sp)) for (const [m, nv] of this.porNivel(x)) if (m === mov && (mejor === null || nv < mejor)) mejor = nv;
    return mejor;
  }

  // Las MT y MO que le sirven: Map movimiento -> objeto. mochila: algo con has(objeto) (las que tienes), o
  // null = todas (de invitado).
  deMT(sp, mochila = null) {
    const r = new Map(), lista = this.aprende(sp);
    for (const [obj, m] of this.movDeMT) if (lista.has(m) && !r.has(m) && (mochila === null || mochila.has(obj))) r.set(m, obj);
    return r;
  }

  // Todo lo que puede tener ahora: Map movimiento -> { nivel } o { mt: objeto } (por nivel gana si son los dos)
  opciones(set, mochila = null) {
    const r = new Map();
    for (const [m, obj] of this.deMT(set.especie, mochila)) r.set(m, { mt: obj });
    for (const [m, nivel] of this.recordables(set.especie, set.nivel)) r.set(m, { nivel });
    return r;
  }

  legales(set, mochila = null) { return new Set(this.opciones(set, mochila).keys()); }

  // Por qué no puede tener `mov` (para decírselo al jugador)
  motivo(set, mov) {
    const nv = this.nivelDe(set.especie, mov);
    if (nv !== null && nv > set.nivel) return `lo aprende al nivel ${nv}`;
    if (this.aprende(set.especie).has(mov)) return this.mtDeMov.has(mov) ? 'necesitas su MT en la mochila' : 'todavía no hay quien se lo enseñe';
    return 'su especie no lo aprende';
  }

  // Los últimos que aprendió por nivel (los que trae un Pokémon recién atrapado)
  ultimos(sp, nivel, n = MAX_MOVS) {
    const l = [];
    for (const [m, nv] of this.porNivel(sp)) if (esId(m) && nv <= nivel && !l.includes(m)) l.push(m);
    return l.slice(-n);
  }
}

// Lo que se enseña de un movimiento (el de movimientos.json: n, t, c, p, a, pp, pr, f, d): su clase, potencia,
// precisión, PP, prioridad, si hace contacto y la descripción de la ROM (sus dos renglones juntos).
const CLASES = ['Físico', 'Especial', 'Estado'];
const CONTACTO = 1; // FLAG_MAKES_CONTACT, el primer bit de las banderas
export function fichaMov(m) {
  if (!m || typeof m !== 'object') return null;
  const entre = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  return {
    nombre: typeof m.n === 'string' ? m.n.slice(0, 24) : '???',
    clase: CLASES[m.c] ?? CLASES[0],
    potencia: entre(m.p, 2, 999) ? String(m.p) : '—', // 1 = potencia variable (Patada Baja, Bomba Huevo...)
    precision: entre(m.a, 1, 100) ? `${m.a} %` : '—', // 0 = nunca falla
    pp: entre(m.pp, 1, 99) ? m.pp : null,
    prioridad: entre(m.pr, -7, 7) && m.pr !== 0 ? (m.pr > 0 ? `+${m.pr}` : String(m.pr)) : null,
    contacto: entre(m.f, 0, 0xFFFFFFFF) && (m.f & CONTACTO) !== 0 && m.c !== 2,
    descripcion: typeof m.d === 'string' ? m.d.replace(/\s+/g, ' ').trim().slice(0, 160) : '',
  };
}

// Una línea para la ayuda del combate: «Rayo (Especial · Pot. 90 · Prec. 100 %): Un ataque eléctrico fuerte...»
export function lineaMov(m) {
  const f = fichaMov(m);
  if (!f) return '';
  const datos = [f.clase, `Pot. ${f.potencia}`, `Prec. ${f.precision}`, ...(f.prioridad ? [`Prioridad ${f.prioridad}`] : [])].join(' · ');
  return `${f.nombre} (${datos})${f.descripcion ? `: ${f.descripcion}` : ''}`;
}

// El motor usa los PP máximos con los tres aumentos.
export const ppMaximos = (mov) => Math.max(1, Math.floor((mov.pp * 8) / 5));
