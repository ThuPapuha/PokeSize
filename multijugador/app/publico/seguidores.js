// El POKéMON de tu equipo que te sigue al caminar (como en HeartGold): va por donde pasaste, al mismo paso que tú, a
// una casilla (o a dos, los grandes: sus sprites de 64x64 se te encimaban). Da un saltito en cada paso, como si
// caminara. Sus sprites son los de la ROM (datos/seguidores, ver herramientas/seguidores.mjs): 6 cuadros en fila,
// 0/1 abajo, 2/3 de lado (mirando a la izquierda; a la derecha, en espejo) y 4/5 arriba.
// Aquí solo está lo que hace (sin dibujar), para poder probarlo; lo dibuja juego.js.
export const CUADROS = 6;
// Como en la ROM: quieto cambia de cuadro cada 32 ticks (de 60 por segundo); caminando, uno por paso
export const QUIETO_MS = 533;
export const SALTITO = 3; // pixeles que se levanta en cada paso
export const SALTO_BORDILLO = 10;
const PRIMER_CUADRO = [0, 0, 4, 2, 2]; // por dirección: 1 abajo, 2 arriba, 3 izquierda, 4 derecha

// El cuadro (0-5) de quien mira hacia dir, con un pie o con el otro, y si va en espejo
export const cuadroDe = (dir, pie) => ({ f: PRIMER_CUADRO[dir] + pie, espejo: dir === 4 });

// La ROM anima a todos en ese orden, pero estos gráficos traen la hoja con las espaldas antes que el lado (vistos uno por
// uno): sin cambiarlos, al ir a la derecha miraban hacia arriba, y hacia arriba, de lado. [del, al] o uno solo
const VOLTEADOS = new Set([
  397, 615, 664, 666, [750, 754], [757, 759], [762, 763], 767, [773, 774], 776, 783, 785, 792, 798, 800, 803, 810, 813, [818, 819],
  [821, 823], 828, 830, [833, 834], 838, 840, 842, 846, 850, [853, 854], 858, [861, 862], 869, 871, 874, 890, [910, 911], 914, 920, 922,
  928, [930, 932], 934, 936, 938, [940, 941], [943, 944], [946, 948], [950, 951], [954, 955], 958, [962, 963], 968, 970, 973, 975, 977,
  988, 999, 1005, [1009, 1011], 1013, 1016, 1033, 1035, [1039, 1040], 1052, 1056, [1066, 1067], [1070, 1073], 1079, [1082, 1083], 1087,
  1096, 1100, 1102, 1107, 1110, [1112, 1114], [1120, 1123], 1131, 1133, [1136, 1139], 1141, 1143, [1155, 1160], [1169, 1170], 1174,
  [1177, 1179], 1184, 1188, 1192, [1194, 1197], [1201, 1204], [1208, 1209], [1212, 1214], [1216, 1218], 1221, 1224, [1226, 1227],
  [1229, 1231], 1233, 1237, 1239, 1242, [1245, 1246], 1248, [1251, 1252], 1254, 1258, 1260, [1262, 1263], [1267, 1268], 1270,
  [1273, 1276], [1280, 1285], 1287, [1289, 1293], 1329, [1331, 1334], [1444, 1446], [3064, 3065], [3079, 3097], 3110, [3112, 3121],
  3509, 3514, 3524, 3527,
].flatMap((r) => (Array.isArray(r) ? Array.from({ length: r[1] - r[0] + 1 }, (_, k) => r[0] + k) : r)));
export const volteado = (grafico) => VOLTEADOS.has(grafico);
// En qué columna de la hoja está el cuadro f
export const columnaDe = (f, volteada) => (volteada && f > 1 ? (f < 4 ? f + 2 : f - 2) : f);

const dirDe = (dx, dy) => (dy > 0 ? 1 : dy < 0 ? 2 : dx < 0 ? 3 : 4);
const misma = (a, b) => a.x === b.x && a.y === b.y;

// A cuántas casillas va: los de sprite grande (más de 32 pixeles de alto), a dos
export const distanciaPara = (alto) => (alto > 32 ? 2 : 1);

export class Seguidor {
  // dueno: el personaje al que sigue ({ x, y, dir, surf }); shiny: con sus colores shiny
  constructor(dueno, especie, shiny = false) {
    this.dueno = dueno;
    this.especie = especie;
    this.shiny = shiny === true;
    this.distancia = 1; // juego.js la pone según el tamaño de su sprite (distanciaPara)
    this.guardar();
  }

  // Vuelve a su POKé BALL: queda en tu casilla sin verse y sale al dar el siguiente paso (al entrar, tras una
  // puerta, si el servidor te corrige...)
  guardar() {
    const d = this.dueno;
    this.x = d.x; this.y = d.y; this.dir = d.dir;
    this.px = d.x * 16; this.py = d.y * 16;
    this.mov = null;
    this.brinco = 0;
    this.pie = 0;
    this.elev = d.elev;
    this.agua = d.surf === true; // (en el agua no se ve: va en su POKé BALL)
    // por dónde pasaste: de su casilla (la primera) a la tuya (la última), y si ibas surfeando en cada una
    this.camino = [{ x: d.x, y: d.y, elev: this.elev, agua: this.agua }];
  }

  // Pasaste a la ruta de al lado (otras coordenadas): todo corrido lo mismo
  trasladar(dx, dy) {
    this.x += dx; this.y += dy;
    this.px += dx * 16; this.py += dy * 16;
    for (const c of this.camino) { c.x += dx; c.y += dy; }
  }

  // Diste un paso desde (x, y) que dura `total` ticks (ya estás en la casilla nueva). Si se quedó a más de su
  // distancia, avanza una casilla por tu camino en el mismo tiempo (si está a dos en línea, bajaste un bordillo: lo
  // brinca; si está más lejos, aparece ahí).
  seguir(x, y, total) {
    if (this.mov) this.terminar();
    const d = this.dueno, aqui = { x: d.x, y: d.y, elev: d.elev, agua: d.surf === true };
    const fin = this.camino.at(-1);
    if (!fin || fin.x !== x || fin.y !== y) { // el camino no cuadra (te movieron): de él a la casilla que dejaste
      const dejada = { x, y, elev: fin?.elev ?? this.elev, agua: fin?.agua ?? this.agua };
      this.camino = misma(this, dejada) ? [dejada] : [{ x: this.x, y: this.y, agua: this.agua }, dejada];
    }
    const i = this.camino.findIndex((c) => misma(c, aqui));
    if (i === 0) { // te paraste donde está él: se pasa a la casilla que dejaste
      const dejada = this.camino.at(-1);
      this.camino = [dejada, aqui];
      this.irA(dejada, total);
      return;
    }
    if (i > 0) { this.camino = this.camino.slice(0, i + 1); return; } // volviste sobre tus pasos: te espera
    this.camino.push(aqui);
    const sobra = this.camino.length - 1 - this.distancia;
    if (sobra <= 0) return;
    if (sobra > 1) { // quedó más atrás de lo que toca (le cambió la distancia): aparece más cerca
      this.camino = this.camino.slice(sobra - 1);
      const c = this.camino[0];
      this.ponerEn(c.x, c.y);
      this.elev = c.elev;
      this.agua = c.agua;
    }
    this.camino.shift();
    this.irA(this.camino[0], total);
  }

  irA(c, total) {
    this.elev = c.elev;
    this.agua = c.agua;
    const dx = c.x - this.x, dy = c.y - this.y, d = Math.abs(dx) + Math.abs(dy);
    if (!d) return;
    if (d > 2 || (dx && dy)) { this.ponerEn(c.x, c.y); return; }
    this.dir = dirDe(dx, dy);
    this.mov = { dx, dy, t: 0, total: Math.max(1, total), salto: d === 2 };
    this.x = c.x; this.y = c.y;
    this.pie ^= 1;
  }

  ponerEn(x, y) {
    this.x = x; this.y = y;
    this.px = x * 16; this.py = y * 16;
    this.mov = null;
    this.brinco = 0;
  }

  avanzar(veces) {
    const m = this.mov;
    if (!m) return;
    m.t = Math.min(m.total, m.t + veces);
    const falta = 1 - m.t / m.total;
    this.px = (this.x - m.dx * falta) * 16;
    this.py = (this.y - m.dy * falta) * 16;
    this.brinco = Math.round(Math.sin(Math.PI * m.t / m.total) * (m.salto ? SALTO_BORDILLO : SALTITO));
    if (m.t >= m.total) this.terminar();
  }

  terminar() { this.ponerEn(this.x, this.y); }

  // Se ve si ya salió (no está en tu casilla), no está en el agua y no vas surfeando
  get visible() {
    const d = this.dueno;
    return (this.x !== d.x || this.y !== d.y || Boolean(this.mov)) && !this.agua && d.surf !== true;
  }

  // El cuadro que toca (0-5) y si va en espejo
  cuadro(ahora) {
    return cuadroDe(this.dir, this.mov ? this.pie : Math.floor(ahora / QUIETO_MS) % 2);
  }
}

// Los sprites: datos/seguidores/indice.json dice qué gráfico tiene cada especie (y cuáles tienen versión shiny,
// <gráfico>s.png); cada uno se carga la primera vez que hace falta. cargarImagen(url) -> Promise<imagen>;
// pedirJson(url) -> Promise<objeto>.
export class HojasSeguidores {
  constructor(cargarImagen, pedirJson) {
    Object.assign(this, { cargarImagen, pedirJson });
    this.indice = null;
    this.conShiny = new Set(); // gráficos que tienen versión shiny
    this.pidiendo = null; // la promesa del índice
    this.imagenes = new Map(); // gráfico -> imagen (null mientras carga o si no hay); `volteada`: ver columnaDe
    this.cargas = new Map(); // gráfico -> la promesa de su carga
  }

  grafico(especie) {
    const g = this.indice?.[especie];
    return Number.isInteger(g) && g > 0 ? g : 0;
  }

  cargarIndice() {
    this.pidiendo ??= this.pedirJson('/datos/seguidores/indice.json')
      .then((d) => {
        this.indice = Array.isArray(d?.especies) ? d.especies : [];
        this.conShiny = new Set(Array.isArray(d?.shiny) ? d.shiny.filter(Number.isInteger) : []);
      })
      .catch(() => { this.indice = []; });
    return this.pidiendo;
  }

  // Pide ya las hojas que harán falta de golpe (los que te llevan por el agua y por tierra, los personajes POKéMON) y
  // espera a que lleguen
  async precargar(especies) {
    await this.cargarIndice();
    await Promise.all(especies.map((e) => { this.imagen(e); return this.cargas.get(String(this.grafico(e))); }));
  }

  // La imagen de esa especie (shiny: la de sus colores shiny, si la hay), o null (todavía no llega, o no tiene)
  imagen(especie, shiny = false) {
    if (!this.indice) { this.cargarIndice(); return null; }
    const g = this.grafico(especie);
    if (!g) return null;
    const clave = shiny === true && this.conShiny.has(g) ? `${g}s` : String(g);
    if (!this.imagenes.has(clave)) {
      this.imagenes.set(clave, null);
      this.cargas.set(clave, this.cargarImagen(`/datos/seguidores/${clave}.png`)
        .then((i) => { i.volteada = volteado(g); this.imagenes.set(clave, i); }).catch(() => {}));
    }
    return this.imagenes.get(clave) ?? (clave !== String(g) ? this.imagen(especie) : null); // mientras carga, el normal
  }
}
