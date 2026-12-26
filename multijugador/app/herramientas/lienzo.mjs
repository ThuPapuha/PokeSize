// Lienzo para armar los mapas nuevos de Mayab con los metatiles de TU ROM (los diseños están en herramientas/disenos/).
// Un diseño solo tiene números de metatile y coordenadas; los valores completos de cada bloque (colisión y
// elevación), los dibujos y los edificios copiados salen de la ROM al extraer, y todo eso se escribe en datos/.
//
// Lo que se puede poner:
//   pon / llenar / piezas      metatiles sueltos (número < 0x400) o bloques completos
//   arboles / tierra / adoquin zonas que se arman solas al final (árboles en pares, caminos con orillas)
//   hierba / flores / cenote / escalon / bordes / salida
//   edificio(fuente, x, y, w, h, dx, dy, { a, w, de, cerrar })  copia un pedazo de un mapa de la ROM con sus puertas:
//       cada warp de la ROM que cae dentro se vuelve una puerta del diseño a donde llevaba (o a `a`/`w`). Con `de`
//       ("mapa#warp") se dice qué puerta de la ROM reemplaza: las salidas de ese interior vuelven aquí.
//   puerta(x, y, a, w, de?)    un warp a mano;  centro(x, y, etiqueta) / tienda(x, y, etiqueta)  con su interior
//       Entre diseños, `a` puede ser la clave de otro diseño y `w` el nombre de una de sus puertas (op.etiqueta)
// Interiores propios: el diseño lleva interior: true, suelo (el metatile del piso) y base (un interior de la ROM con
// el tileset); las colisiones de sus metatiles se toman de los interiores de la ROM con ese tileset.
//   cartel(x, y, texto) / npc(x, y, grafico, textos, { mov, dir, rx, ry })
import { leerMapa, leerWarps, MAPA_DINAMICO } from './mapas.mjs';

export const MT = {
  PASTO: 0x001, BUZON: 0x003, FLORES: 0x004, HIERBA: 0x00d, LETRERO: 0x01b, AGUA: 0x170,
};
const PC = [[0x048, 0x049, 0x04a, 0x04b], [0x050, 0x051, 0x052, 0x053], [0x058, 0x059, 0x05a, 0x05b], [0x060, 0x061, 0x062, 0x063]];
const TIENDA = [[0x028, 0x029, 0x029, 0x029], [0x030, 0x031, 0x032, 0x033], [0x038, 0x039, 0x03a, 0x03b], [0x060, 0x041, 0x042, 0x043]];
// interiores de la ROM para los Centros Pokémon y las tiendas (los de Pueblo Escaso): cada lugar tiene su copia
export const INTERIOR_CENTRO = '2.2';
export const INTERIOR_TIENDA = '2.4';
// textos partidos en líneas de 34 letras como los del juego ('\n' baja de línea, '\f' empieza otra página)
export const ANCHO_TEXTO = 34;
export function envolver(texto) {
  return String(texto).split('\f').map((pagina) => pagina.split('\n').map((parrafo) => {
    const lineas = [];
    let actual = '';
    for (const p of parrafo.split(/\s+/).filter(Boolean)) {
      if (actual && actual.length + 1 + p.length > ANCHO_TEXTO) { lineas.push(actual); actual = p; } else actual = actual ? `${actual} ${p}` : p;
    }
    if (actual) lineas.push(actual);
    return lineas.join('\n');
  }).join('\n')).join('\f');
}
const LIBRE = 0, ARBOL = 1, TIERRA = 2, ADOQUIN = 3, ARENA = 4, MAR = 5, FIJO = 9;
const LADOS = { sur: 1, norte: 2, oeste: 3, este: 4 };
const PRIMARIO = 0x200;

// Valor completo (metatile | colisión | elevación) de cada metatile: el más común en los mapas de la ROM. Los del
// tileset primario sirven en cualquier mapa; los del secundario solo se toman de mapas con el mismo tileset.
const memo = new WeakMap(), memoInteriores = new WeakMap();
function todosLosMapas(rom, grupos, interiores = false) {
  const m = interiores ? memoInteriores : memo;
  if (!m.has(rom)) {
    const lista = [];
    const hasta = interiores ? grupos.tablas.length : 1; // los de afuera (grupo 0) o los interiores (los demás)
    for (let g = interiores ? 1 : 0; g < hasta; g++) {
      for (let n = 0; n < grupos.tamanos[g]; n++) { try { lista.push(leerMapa(rom, grupos, g, n)); } catch { /* roto */ } }
    }
    m.set(rom, { lista, dic: new Map() });
  }
  return m.get(rom);
}
// propio: el mapa base cuando no es de los de afuera (grupo 0): sus bloques también cuentan (la isla usa el tileset de
// un mapa de otro grupo, que no saldría en la lista)
function diccionario(rom, grupos, base, interiores = false, propio = false) {
  const t = todosLosMapas(rom, grupos, interiores);
  const clave = base.sec.metatiles;
  if (t.dic.has(clave)) return t.dic.get(clave);
  const cuenta = new Map(); // id -> Map(valor -> veces)
  const sumar = (m, soloPrimario) => {
    for (const b of m.bloques) {
      const id = b & 0x3FF;
      if (soloPrimario && id >= PRIMARIO) continue;
      let c = cuenta.get(id);
      if (!c) cuenta.set(id, c = new Map());
      c.set(b, (c.get(b) || 0) + 1);
    }
  };
  for (const m of t.lista) {
    if (m.prim.metatiles !== base.prim.metatiles) continue;
    sumar(m, m.sec.metatiles !== clave);
  }
  if (propio) sumar(base, false);
  const d = new Map();
  for (const [id, c] of cuenta) d.set(id, [...c.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  t.dic.set(clave, d);
  return d;
}

export class Lienzo {
  // ctx: { rom, grupos }; diseno: { clave, base (mapa de la ROM con el tileset), ancho, alto }
  constructor(ctx, diseno) {
    const [g, n] = diseno.base.split('.').map(Number);
    this.ctx = ctx;
    this.clave = diseno.clave;
    this.base = leerMapa(ctx.rom, ctx.grupos, g, n);
    this.ancho = diseno.ancho;
    this.alto = diseno.alto;
    this.interior = diseno.interior === true;
    this.fuera = diseno.fuera === 'mar' ? 'mar' : 'bosque'; // lo que se ve más allá del borde (una isla: el mar)
    this.piso = diseno.suelo ?? MT.PASTO; // el metatile del suelo (su altura es la del diseño)
    this.dic = diccionario(ctx.rom, ctx.grupos, this.base, this.interior, !this.interior && g !== 0);
    this.faltan = new Set();
    this.b = new Uint16Array(this.ancho * this.alto);
    this.tipo = new Uint8Array(this.ancho * this.alto);
    this.warps = [];
    this.carteles = [];
    this.npcs = [];
    this.salidas = [];
    this.fuentes = new Map();
    this.pavimentos = [];
    this.llenar(0, 0, this.ancho, this.alto, diseno.suelo ?? MT.PASTO);
  }
  v(id) {
    if (id > 0xFFFF) return id & 0xFFFF; // bloque completo (de muestra())
    if (id > 0x3FF) return id;
    let val = this.dic.get(id);
    if (val === undefined) { // no sale en ningún mapa: colisión y elevación del vecino en la hoja de metatiles
      this.faltan.add(id);
      const otro = this.dic.get(id - 1) ?? this.dic.get(id + 1);
      val = id | (otro === undefined ? 0x3000 : otro & 0xFC00);
    }
    // un solo piso: la altura más común de un metatile en la ROM puede ser otra (la orilla del adoquín de Calagua es 5)
    const e = val >> 12, suelo = ((this.dic.get(this.piso) ?? 0x3000) >> 12) & 15;
    return [0, 1, 15].includes(e) ? val : (val & 0x0FFF) | (suelo << 12);
  }
  dentro(x, y) { return x >= 0 && y >= 0 && x < this.ancho && y < this.alto; }
  pon(x, y, id, tipo = LIBRE) { if (!this.dentro(x, y)) return; this.b[y * this.ancho + x] = this.v(id); this.tipo[y * this.ancho + x] = tipo; }
  llenar(x, y, w, h, id, tipo = LIBRE) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.pon(i, j, id, tipo); }
  piezas(dx, dy, filas, tipo = FIJO) { filas.forEach((f, j) => f.forEach((id, i) => { if (id !== null) this.pon(dx + i, dy + j, id, tipo); })); }
  t(x, y) { return this.dentro(x, y) ? this.tipo[y * this.ancho + x] : -1; }
  id(x, y) { return this.b[y * this.ancho + x] & 0x3FF; }
  marcar(x, y, w, h, tipo) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.dentro(i, j)) this.tipo[j * this.ancho + i] = tipo; }
  arboles(x, y, w, h) { this.marcar(x, y, w, h, ARBOL); }
  tierra(x, y, w, h) { this.marcar(x, y, w, h, TIERRA); }
  adoquin(x, y, w, h) { this.marcar(x, y, w, h, ADOQUIN); }
  // playa y mar: la arena hace su orilla sola donde toca el mar
  arena(x, y, w, h) { this.marcar(x, y, w, h, ARENA); }
  mar(x, y, w, h) { this.llenar(x, y, w, h, MT.AGUA, MAR); }
  libre(x, y, w, h, id = MT.PASTO) { this.llenar(x, y, w, h, id, LIBRE); }
  hierba(x, y, w, h) { this.llenar(x, y, w, h, MT.HIERBA); }
  flores(x, y, w, h = 1) { this.llenar(x, y, w, h, MT.FLORES); }
  // bloqueado (pared invisible: p. ej. una puerta que no lleva a ningún lado)
  cerrar(x, y) { if (this.dentro(x, y)) { const k = y * this.ancho + x; this.b[k] = (this.b[k] & ~0x0C00) | 0x0400; this.tipo[k] = FIJO; } }
  // cenote / estanque de orilla de piedra (mínimo 3x3)
  cenote(x, y, w, h) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const n = j === 0, s = j === h - 1, o = i === 0, e = i === w - 1;
      const id = n ? (o ? 0x188 : e ? 0x18a : 0x189) : s ? (o ? 0x198 : e ? 0x19a : 0x199) : (o ? 0x190 : e ? 0x192 : MT.AGUA);
      this.pon(x + i, y + j, id, FIJO);
    }
  }
  // escalón que se brinca hacia abajo (de x a x+w-1)
  escalon(x, y, w) { for (let i = 0; i < w; i++) this.pon(x + i, y, i === 0 ? 0x0d5 : i === w - 1 ? 0x0d6 : 0x087, FIJO); }
  // árboles en el borde, de `grosor` casillas
  bordes(grosor = 2) {
    this.arboles(0, 0, this.ancho, grosor); this.arboles(0, this.alto - grosor, this.ancho, grosor);
    this.arboles(0, 0, grosor, this.alto); this.arboles(this.ancho - grosor, 0, grosor, this.alto);
  }
  // salida por el borde hacia el diseño `a`: abre los árboles de ese tramo (desde..desde+ancho-1) hasta el primer
  // claro; las salidas de dos diseños con el mismo par de nombres se unen solas (ver disenos/index.mjs)
  salida(lado, desde, ancho, a) {
    if (!LADOS[lado]) throw new Error(`${this.clave}: lado ${lado}`);
    this.salidas.push({ lado, dir: LADOS[lado], desde, ancho, a });
    for (let k = desde; k < desde + ancho; k++) {
      for (let p = 0; p < Math.max(this.ancho, this.alto); p++) {
        const [x, y] = lado === 'norte' ? [k, p] : lado === 'sur' ? [k, this.alto - 1 - p] : lado === 'oeste' ? [p, k] : [this.ancho - 1 - p, k];
        if (!this.dentro(x, y) || this.t(x, y) !== ARBOL) break;
        this.tipo[y * this.ancho + x] = LIBRE;
        this.b[y * this.ancho + x] = this.v(MT.PASTO);
      }
    }
  }
  // Suelo estático de otro tileset con su propia paleta. Cada par es una
  // coordenada en la fuente. No se copian puertas, animaciones ni colisiones.
  pavimento(fuente, x, y, filas) {
    const { m } = this.fuente(fuente);
    const ancho = filas[0]?.length, alto = filas.length;
    if (!ancho || filas.some(f => f.length !== ancho) || x < 0 || y < 0 ||
        x + ancho > this.ancho || y + alto > this.alto ||
        !Number.isInteger(x * 16) || !Number.isInteger(y * 16)) {
      throw new Error(this.clave + ': pavimento inválido de ' + fuente);
    }
    const bloques = Uint16Array.from(filas.flat(), ([a,b]) => {
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= m.ancho || b >= m.alto)
        throw new Error(fuente + ': baldosa fuera del mapa en ' + a + ',' + b);
      return m.bloques[b * m.ancho + a];
    });
    this.pavimentos.push({ x, y, mapa: { ...m, ancho, alto, bloques } });
  }
  fuente(id) {
    if (!this.fuentes.has(id)) {
      const [g, n] = id.split('.').map(Number);
      const m = leerMapa(this.ctx.rom, this.ctx.grupos, g, n);
      this.fuentes.set(id, { m, warps: leerWarps(this.ctx.rom, m) });
    }
    return this.fuentes.get(id);
  }
  // copia (x, y, w, h) del mapa `fuente` de la ROM a (dx, dy), con los warps que caen dentro. Los diseños son de un
  // solo piso: lo copiado queda a la altura del suelo (p. ej. el museo de Ciudad Calagua está en una loma de altura 5)
  // salvo el agua (1) y lo que conecta pisos (0 y 15); `op.niveles` deja las alturas de la ROM.
  edificio(fuente, x, y, w, h, dx, dy, op = {}) {
    const { m, warps } = this.fuente(fuente);
    const saltar = op.saltar || [];
    const otroTileset = m.sec.metatiles !== this.base.sec.metatiles;
    const suelo = (this.v(this.piso) >> 12) & 15;
    const nivel = (e) => (op.niveles || [0, 1, 15].includes(e) ? e : suelo);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const val = m.bloques[(y + j) * m.ancho + x + i];
      if (saltar.includes(val & 0x3FF)) continue;
      if (otroTileset && (val & 0x3FF) >= PRIMARIO) throw new Error(`${this.clave}: ${fuente} tiene otro tileset (metatile 0x${(val & 0x3FF).toString(16)} en ${x + i},${y + j})`);
      if (!this.dentro(dx + i, dy + j)) continue;
      this.b[(dy + j) * this.ancho + dx + i] = (val & 0x0FFF) | (nivel(val >> 12) << 12);
      this.tipo[(dy + j) * this.ancho + dx + i] = FIJO;
    }
    warps.forEach((wp, k) => {
      if (wp.x < x || wp.y < y || wp.x >= x + w || wp.y >= y + h) return;
      const px = dx + wp.x - x, py = dy + wp.y - y;
      if (op.cerrar || op.a === null) { this.cerrar(px, py); return; }
      const a = op.a ?? (wp.g === MAPA_DINAMICO ? '*' : `${wp.g}.${wp.num}`);
      this.warps.push({ x: px, y: py, e: nivel(wp.e), a, w: op.w ?? wp.warp, de: op.a ? op.de ?? null : `${fuente}#${k}`, etiqueta: op.etiqueta ?? null });
    });
  }
  // el bloque completo que hay en (x, y) de un mapa de la ROM (para pisos y piezas sueltas de su tileset)
  muestra(fuente, x, y) { const { m } = this.fuente(fuente); return m.bloques[y * m.ancho + x] | 0x10000; }
  puerta(x, y, a, w = 0, de = null, etiqueta = null) { this.warps.push({ x, y, e: 0, a, w, de, etiqueta }); }
  // Centro Pokémon y tienda (4x4, del tileset primario: sirven en cualquier mapa), cada uno con su interior
  centro(x, y, etiqueta) { this.piezas(x, y, PC); this.puerta(x + 1, y + 3, `${INTERIOR_CENTRO}@pc-${etiqueta}`, 0); }
  tienda(x, y, etiqueta) { this.piezas(x, y, TIENDA); this.puerta(x + 1, y + 3, `${INTERIOR_TIENDA}@tienda-${etiqueta}`, 0); }
  cartel(x, y, texto, id = MT.LETRERO) { this.pon(x, y, id, FIJO); this.leyenda(x, y, texto); }
  // texto en algo que ya está (una fachada, una estatua): se lee de cualquier lado
  leyenda(x, y, texto, dir = 0) { this.carteles.push({ x, y, e: 0, dir, textos: [].concat(texto).map(envolver) }); }
  // Entrenador del camino: si pasas frente a él (hasta `vista` casillas hacia donde mira) te ve, camina hacia ti y te
  // reta; su equipo lo arma el servidor con los Pokémon de la zona. reto: lo que dice; vencido: lo que dice después.
  entrenador(x, y, g, nombre, reto, vencido, op = {}) {
    this.npcs.push({
      x, y, g, textos: [].concat(reto).map(envolver), mov: 'quieto', dir: op.dir ?? 1, rx: 0, ry: 0,
      entrenador: { nombre, vista: op.vista ?? 3, n: op.n ?? 2, vencido: [].concat(vencido).map(envolver) },
    });
  }
  npc(x, y, g, textos, op = {}) {
    const mov = ['quieto', 'mirar', 'pasear'].includes(op.mov) ? op.mov : 'mirar';
    // extra: marcas para el servidor ({ enfermera: true } cura; { coliseo: 'recepcion' } abre el torneo...)
    const extra = op.extra && typeof op.extra === 'object' ? { extra: { ...op.extra } } : {};
    this.npcs.push({ x, y, g, textos: [].concat(textos).map(envolver), mov, dir: op.dir ?? 1, rx: op.rx ?? 2, ry: op.ry ?? 2, ...extra });
  }

  // autotiles: árboles en pares alineados a la rejilla par (fuera del mapa cuenta como bosque); caminos con orillas
  terminar() {
    const A = this.ancho, H = this.alto;
    const es = (x, y, t) => { const k = this.t(x, y); return k === t || (k === -1 && t === ARBOL); };
    for (let y = 0; y < H; y++) for (let x = 0; x < A; x++) {
      const k = this.t(x, y);
      if (k === ARBOL) {
        const arriba = (y % 2) === 0, izq = (x % 2) === 0;
        let id;
        if (arriba) {
          id = izq ? 0x1d4 : 0x1d5;
          if (izq && !es(x - 1, y, ARBOL)) id = 0x1d6;
          if (!izq && !es(x + 1, y, ARBOL)) id = 0x1d7;
        } else if (!es(x, y + 1, ARBOL)) {
          id = izq ? 0x1e4 : 0x1e5;
          if (izq && !es(x - 1, y, ARBOL)) id = 0x1e6;
          if (!izq && !es(x + 1, y, ARBOL)) id = 0x1e7;
        } else id = izq ? 0x1dc : 0x1dd;
        this.b[y * A + x] = this.v(id);
      } else if (k === TIERRA || k === ADOQUIN) {
        const n = !es(x, y - 1, k), s = !es(x, y + 1, k), o = !es(x - 1, y, k), e = !es(x + 1, y, k);
        // en el borde del mapa el camino sigue (va hacia el mapa de al lado)
        const nn = n && y > 0, ss = s && y < H - 1, oo = o && x > 0, ee = e && x < A - 1;
        const T = k === TIERRA
          ? { c: 0x1d9, n: 0x1d1, s: 0x1e1, o: 0x1d8, e: 0x1da, no: 0x1d0, ne: 0x1d2, so: 0x1e0, se: 0x1e2 }
          : { c: 0x233, n: 0x22b, s: 0x23b, o: 0x232, e: 0x234, no: 0x22a, ne: 0x22c, so: 0x23a, se: 0x23c };
        const clave = (nn ? 'n' : ss ? 's' : '') + (oo ? 'o' : ee ? 'e' : '');
        this.b[y * A + x] = this.v(T[clave || 'c']);
      }
    }
    // orilla de la playa: arena con el mar al lado (piezas del tileset primario)
    const agua = (x, y) => this.t(x, y) === MAR;
    for (let y = 0; y < H; y++) for (let x = 0; x < A; x++) {
      if (this.t(x, y) !== ARENA) continue;
      const n = agua(x, y - 1), s = agua(x, y + 1), o = agua(x - 1, y), e = agua(x + 1, y);
      let id = 0x124;
      if (n && o) id = 0x11b; else if (n && e) id = 0x11d; else if (s && o) id = 0x12b; else if (s && e) id = 0x12d;
      else if (n) id = 0x11c; else if (s) id = 0x12c; else if (o) id = 0x123; else if (e) id = 0x125;
      else if (agua(x - 1, y - 1)) id = 0x13d; else if (agua(x + 1, y - 1)) id = 0x13e; else if (agua(x - 1, y + 1)) id = 0x145; else if (agua(x + 1, y + 1)) id = 0x146;
      this.b[y * A + x] = this.v(id);
    }
    // copas que asoman sobre el pasto (la fila de arriba de un árbol)
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < A; x++) {
      if (this.t(x, y) === LIBRE && this.t(x, y + 1) === ARBOL && (y + 1) % 2 === 0) {
        if (this.id(x, y) === MT.PASTO) this.b[y * A + x] = this.v(x % 2 === 0 ? 0x1ce : 0x1cf);
        else if (this.id(x, y) === MT.HIERBA) this.b[y * A + x] = this.v(x % 2 === 0 ? 0x1c6 : 0x1c7);
      }
    }
    // afuera del mapa: bosque (o el mar, en una isla); en un interior, el borde de su interior de la ROM (negro)
    const bordes = this.interior ? this.base.bordes
      : (this.fuera === 'mar' ? [MT.AGUA, MT.AGUA, MT.AGUA, MT.AGUA] : [0x1d4, 0x1d5, 0x1dc, 0x1dd]).map((i) => this.v(i));
    const m = { ...this.base, ancho: A, alto: H, bloques: Uint16Array.from(this.b), bordes };
    if (this.pavimentos.length) m.pavimentos = this.pavimentos;
    return { m, warps: this.warps, carteles: this.carteles, npcs: this.npcs, salidas: this.salidas, faltan: [...this.faltan] };
  }
}
