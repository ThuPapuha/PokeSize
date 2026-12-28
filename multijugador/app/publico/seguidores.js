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
    const paso = this.mov ? this.pie : Math.floor(ahora / QUIETO_MS) % 2;
    return { f: PRIMER_CUADRO[this.dir] + paso, espejo: this.dir === 4 };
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
    this.pidiendo = false;
    this.imagenes = new Map(); // gráfico -> imagen (null mientras carga o si no hay)
  }

  grafico(especie) {
    const g = this.indice?.[especie];
    return Number.isInteger(g) && g > 0 ? g : 0;
  }

  // La imagen de esa especie (shiny: la de sus colores shiny, si la hay), o null (todavía no llega, o no tiene)
  imagen(especie, shiny = false) {
    if (!this.indice) {
      if (!this.pidiendo) {
        this.pidiendo = true;
        this.pedirJson('/datos/seguidores/indice.json')
          .then((d) => {
            this.indice = Array.isArray(d?.especies) ? d.especies : [];
            this.conShiny = new Set(Array.isArray(d?.shiny) ? d.shiny.filter(Number.isInteger) : []);
          })
          .catch(() => { this.indice = []; });
      }
      return null;
    }
    const g = this.grafico(especie);
    if (!g) return null;
    const clave = shiny === true && this.conShiny.has(g) ? `${g}s` : String(g);
    if (!this.imagenes.has(clave)) {
      this.imagenes.set(clave, null);
      this.cargarImagen(`/datos/seguidores/${clave}.png`).then((i) => { this.imagenes.set(clave, i); }).catch(() => {});
    }
    return this.imagenes.get(clave) ?? (clave !== String(g) ? this.imagen(especie) : null); // mientras carga, el normal
  }
}
