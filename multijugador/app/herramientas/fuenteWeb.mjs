// Hace una fuente TrueType (.ttf) con las letras de la ROM, para que los menús de la página se escriban con las
// letras del juego (y no con las del sistema). Cada píxel de una letra es un cuadrito del contorno: a un tamaño
// múltiplo de la celda (16 px, 32 px...) queda nítida, como en la GBA.
// Solo lleva lo que un navegador exige: cmap, glyf, head, hhea, hmtx, loca, maxp, name, OS/2 y post.
const UNIDAD = 64; // unidades de la fuente por píxel de la letra

// Contornos de un dibujo de puntos. filas[y] = Uint8Array o lista de 0/1 (y hacia abajo); base = fila que
// se apoya en la línea de base. Devuelve [[ [x, y], ... ], ...] en coordenadas de fuente (y hacia arriba),
// con lo lleno a la derecha del recorrido (por fuera en el sentido del reloj; los huecos, al revés).
export function contornos(filas, base) {
  const alto = filas.length, ancho = filas[0]?.length ?? 0;
  const lleno = (x, y) => x >= 0 && y >= 0 && x < ancho && y < alto && Boolean(filas[y][x]);
  const salidas = new Map(); // "x,y" -> lista de aristas que salen de ahí
  const arista = (x0, y0, x1, y1) => {
    const k = `${x0},${y0}`;
    if (!salidas.has(k)) salidas.set(k, []);
    salidas.get(k).push({ x0, y0, x1, y1, usada: false });
  };
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      if (!lleno(x, y)) continue;
      const abajo = base - y, arriba = abajo + 1; // el píxel ocupa [x, x+1] x [abajo, arriba]
      if (!lleno(x - 1, y)) arista(x, abajo, x, arriba);
      if (!lleno(x, y - 1)) arista(x, arriba, x + 1, arriba);
      if (!lleno(x + 1, y)) arista(x + 1, arriba, x + 1, abajo);
      if (!lleno(x, y + 1)) arista(x + 1, abajo, x, abajo);
    }
  }
  const lazos = [];
  for (const lista of salidas.values()) {
    for (const inicio of lista) {
      if (inicio.usada) continue;
      const puntos = [];
      let a = inicio;
      while (a && !a.usada) {
        a.usada = true;
        puntos.push([a.x0, a.y0]);
        const dx = a.x1 - a.x0, dy = a.y1 - a.y0;
        const siguientes = (salidas.get(`${a.x1},${a.y1}`) || []).filter((s) => !s.usada);
        // donde se tocan dos píxeles por la esquina, se gira a la derecha: cada píxel queda con su propio lazo
        a = siguientes.find((s) => s.x1 - s.x0 === dy && s.y1 - s.y0 === -dx) ?? siguientes[0];
      }
      // sin los puntos que van en línea recta
      const limpio = puntos.filter((p, i) => {
        const q = puntos[(i + puntos.length - 1) % puntos.length], r = puntos[(i + 1) % puntos.length];
        return (p[0] - q[0]) * (r[1] - p[1]) !== (p[1] - q[1]) * (r[0] - p[0]);
      });
      if (limpio.length >= 4) lazos.push(limpio);
    }
  }
  return lazos;
}

class Bytes {
  constructor() { this.b = []; }
  u8(v) { this.b.push(v & 0xFF); return this; }
  u16(v) { this.b.push((v >> 8) & 0xFF, v & 0xFF); return this; }
  i16(v) { return this.u16(v < 0 ? v + 0x10000 : v); }
  u32(v) { this.b.push((v >>> 24) & 0xFF, (v >>> 16) & 0xFF, (v >>> 8) & 0xFF, v & 0xFF); return this; }
  texto(t) { for (const c of t) this.u8(c.charCodeAt(0)); return this; }
  ceros(n) { for (let i = 0; i < n; i++) this.b.push(0); return this; }
  alinear() { while (this.b.length % 4) this.b.push(0); return this; }
  get largo() { return this.b.length; }
  buffer() { return Buffer.from(this.b); }
}

function suma(buf) {
  let s = 0;
  for (let i = 0; i < buf.length; i += 4) s = (s + (((buf[i] << 24) | ((buf[i + 1] ?? 0) << 16) | ((buf[i + 2] ?? 0) << 8) | (buf[i + 3] ?? 0)) >>> 0)) >>> 0;
  return s;
}

// letras: [{ cp: punto de código, ancho: px, filas: 16 filas de 0/1 }] (sin repetir cp; todos por debajo de 0xFFFF)
// celda: alto de la celda en px (el tamaño de la letra: font-size = celda da 1 px por píxel); base: la fila
// que se apoya en la línea de base. Devuelve el .ttf (Buffer).
export function hacerTtf({ nombre, letras, celda = 16, base = 12 }) {
  const orden = [...letras].filter((l) => Number.isInteger(l.cp) && l.cp > 0 && l.cp < 0xFFFF).sort((a, b) => a.cp - b.cp);
  const glifos = [{ ancho: 6, lazos: [] }, ...orden.map((l) => ({ ancho: l.ancho, lazos: contornos(l.filas, base) }))];
  // una fila de más arriba de la base: así las mayúsculas quedan centradas en el renglón (los acentos van arriba)
  const em = celda * UNIDAD, sube = (base + 2) * UNIDAD, baja = (celda - base - 2) * UNIDAD;

  // glyf y loca
  const glyf = new Bytes(), loca = [];
  let maxPuntos = 0, maxLazos = 0;
  const caja = { x0: 0, y0: 0, x1: 0, y1: 0 };
  for (const g of glifos) {
    loca.push(glyf.largo);
    if (!g.lazos.length) { g.x0 = 0; continue; }
    const pts = g.lazos.flat().map(([x, y]) => [x * UNIDAD, y * UNIDAD]);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    g.x0 = x0;
    caja.x0 = Math.min(caja.x0, x0); caja.y0 = Math.min(caja.y0, y0); caja.x1 = Math.max(caja.x1, x1); caja.y1 = Math.max(caja.y1, y1);
    maxPuntos = Math.max(maxPuntos, pts.length); maxLazos = Math.max(maxLazos, g.lazos.length);
    glyf.i16(g.lazos.length).i16(x0).i16(y0).i16(x1).i16(y1);
    let fin = -1;
    for (const l of g.lazos) { fin += l.length; glyf.u16(fin); }
    glyf.u16(0); // sin instrucciones
    for (let i = 0; i < pts.length; i++) glyf.u8(0x01); // todos sobre la curva, deltas de 16 bits
    let px = 0, py = 0;
    for (const p of pts) { glyf.i16(p[0] - px); px = p[0]; }
    for (const p of pts) { glyf.i16(p[1] - py); py = p[1]; }
    glyf.alinear();
  }
  loca.push(glyf.largo);

  const anchoMax = Math.max(...glifos.map((g) => g.ancho)) * UNIDAD;
  const head = new Bytes().u32(0x00010000).u32(0x00010000).u32(0).u32(0x5F0F3CF5).u16(0x000B).u16(em)
    .u32(0).u32(0xD0000000).u32(0).u32(0xD0000000) // creada y modificada (da igual cuándo)
    .i16(caja.x0).i16(caja.y0).i16(caja.x1).i16(caja.y1).u16(0).u16(8).i16(2).i16(1).i16(0);
  const hhea = new Bytes().u32(0x00010000).i16(sube).i16(-baja).i16(0).u16(anchoMax).i16(0).i16(0).i16(caja.x1)
    .i16(1).i16(0).i16(0).ceros(8).i16(0).u16(glifos.length);
  const maxp = new Bytes().u32(0x00010000).u16(glifos.length).u16(maxPuntos).u16(maxLazos).u16(0).u16(0).u16(2).u16(0).u16(0)
    .u16(0).u16(0).u16(0).u16(0).u16(0).u16(0);
  const hmtx = new Bytes();
  for (const g of glifos) hmtx.u16(g.ancho * UNIDAD).i16(g.x0 ?? 0);
  const locaT = new Bytes();
  for (const v of loca) locaT.u32(v);

  // cmap (formato 4): un tramo por cada serie de letras seguidas; los glifos van en el mismo orden
  const tramos = [];
  orden.forEach((l, i) => {
    const u = tramos[tramos.length - 1];
    if (u && u.fin + 1 === l.cp) u.fin = l.cp;
    else tramos.push({ ini: l.cp, fin: l.cp, glifo: i + 1 });
  });
  tramos.push({ ini: 0xFFFF, fin: 0xFFFF, glifo: 0, ultimo: true });
  const n = tramos.length, pot = 2 ** Math.floor(Math.log2(n));
  const sub = new Bytes().u16(4).u16(16 + n * 8).u16(0).u16(n * 2).u16(pot * 2).u16(Math.log2(pot)).u16(n * 2 - pot * 2);
  for (const t of tramos) sub.u16(t.fin);
  sub.u16(0);
  for (const t of tramos) sub.u16(t.ini);
  for (const t of tramos) sub.u16(t.ultimo ? 1 : (t.glifo - t.ini) & 0xFFFF);
  for (let i = 0; i < n; i++) sub.u16(0);
  const cmap = new Bytes().u16(0).u16(1).u16(3).u16(1).u32(12);
  cmap.b.push(...sub.b);

  // name: familia, estilo, nombre único, nombre completo, versión y nombre PostScript
  const sinEspacios = nombre.replace(/[^A-Za-z0-9]/g, '');
  const textos = [[1, nombre], [2, 'Regular'], [3, `${sinEspacios}-1`], [4, nombre], [5, 'Version 1.0'], [6, sinEspacios]];
  const cadenas = new Bytes(), name = new Bytes().u16(0).u16(textos.length).u16(6 + textos.length * 12);
  for (const [id, t] of textos) {
    name.u16(3).u16(1).u16(0x409).u16(id).u16(t.length * 2).u16(cadenas.largo);
    for (const c of t) cadenas.u16(c.charCodeAt(0));
  }
  name.b.push(...cadenas.b);

  const medio = Math.round(glifos.reduce((s, g) => s + g.ancho, 0) / glifos.length) * UNIDAD;
  const os2 = new Bytes().u16(4).i16(medio).u16(400).u16(5).u16(0)
    .i16(em >> 1).i16(em >> 1).i16(0).i16(0).i16(em >> 1).i16(em >> 1).i16(0).i16(em >> 1).i16(UNIDAD).i16(4 * UNIDAD)
    .i16(0).ceros(10).u32(1).u32(0).u32(0).u32(0).texto('QZAL').u16(0x40).u16(orden[0]?.cp ?? 32).u16(orden[orden.length - 1]?.cp ?? 32)
    .i16(sube).i16(-baja).i16(0).u16(sube).u16(baja).u32(1).u32(0).i16(6 * UNIDAD).i16(9 * UNIDAD).u16(0).u16(32).u16(1);
  const post = new Bytes().u32(0x00030000).u32(0).i16(-UNIDAD).i16(UNIDAD).u32(0).u32(0).u32(0).u32(0).u32(0);

  const tablas = [['OS/2', os2], ['cmap', cmap], ['glyf', glyf], ['head', head], ['hhea', hhea], ['hmtx', hmtx], ['loca', locaT],
    ['maxp', maxp], ['name', name], ['post', post]].map(([tag, t]) => ({ tag, datos: t.buffer() }));
  const nt = tablas.length, potT = 2 ** Math.floor(Math.log2(nt));
  const cab = new Bytes().u32(0x00010000).u16(nt).u16(potT * 16).u16(Math.log2(potT)).u16(nt * 16 - potT * 16);
  let pos = 12 + nt * 16;
  const cuerpo = [];
  for (const t of tablas) {
    const relleno = Buffer.alloc((4 - (t.datos.length % 4)) % 4);
    const completo = Buffer.concat([t.datos, relleno]);
    cab.texto(t.tag).u32(suma(completo)).u32(pos).u32(t.datos.length);
    if (t.tag === 'head') t.posHead = pos;
    cuerpo.push(completo);
    pos += completo.length;
  }
  const archivo = Buffer.concat([cab.buffer(), ...cuerpo]);
  const posHead = tablas.find((t) => t.tag === 'head').posHead;
  archivo.writeUInt32BE((0xB1B0AFBA - suma(archivo)) >>> 0, posHead + 8);
  return archivo;
}
