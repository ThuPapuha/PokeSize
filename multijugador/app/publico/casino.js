// La ventana del CASINO: la caja de FICHAS, los premios, las TRAGAPERRAS y la RULETA. El servidor sortea y cobra
// (servidor/casino.mjs); aquí se ven girar y se paran donde él dijo. Las reglas están en casinoReglas.js.
import { el, boton, iconoPk, iconoObjeto } from './piezas.js';
import {
  VENTA_FICHAS, FIGURAS, PAGOS, RODILLOS, LINEAS, RULETA_POKEMON, RULETA_COLORES, RULETA_CASILLAS, APUESTAS_RULETA, MAX_FICHAS, figuraEn,
} from './casinoReglas.js';

const VISTAS = { fichas: 'Comprar FICHAS', premios: 'Cambio de premios', tragaperras: 'Tragaperras', ruleta: 'Ruleta' };
const NOMBRE_RULETA = ['WYNAUT', 'AZURILL', 'SKITTY', 'MAKUHITA'];
const ICONO_FIGURA = { pikachu: () => iconoPk(25), staryu: () => iconoPk(120), magikarp: () => iconoPk(129), baya: () => iconoObjeto(514), ficha: () => iconoObjeto(135) };
const PARA_MS = [600, 1000, 1400]; // cuándo se para cada rodillo
const VUELTA_MS = 70;
const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const texto = (v, n = 160) => (typeof v === 'string' ? v.slice(0, n) : '');

export class PanelCasino {
  constructor({ enviar, sonido, repintar }) {
    Object.assign(this, { enviar, sonido, repintar, vista: 'fichas', fichas: 0, premios: [], nota: '', girando: false, paradas: [0, 0, 0], brillan: [], apuesta: 1, sobre: null, bola: null, reloj: 0 });
  }

  // true si hay que abrir la ventana
  recibir(m) {
    const fichas = entero(m.fichas, 0, MAX_FICHAS) ? m.fichas : this.fichas;
    this.nota = texto(m.nota);
    if (Array.isArray(m.premios)) {
      this.premios = m.premios.slice(0, 20).filter((p) => (entero(p?.obj, 1, 4095) || entero(p?.poke, 1, 4095)) && entero(p.precio, 1, MAX_FICHAS))
        .map((p) => ({ obj: p.obj, poke: p.poke, nivel: p.nivel, precio: p.precio, nombre: texto(p.nombre, 60) }));
    }
    const abre = Object.hasOwn(VISTAS, m.abrir ?? '');
    if (abre) { this.parar(); Object.assign(this, { vista: m.abrir, brillan: [], bola: null, sobre: null }); }
    if (m.giro && Array.isArray(m.giro.paradas) && m.giro.paradas.length === 3 && m.giro.paradas.every((p, r) => entero(p, 0, RODILLOS[r].length - 1))) this.girar(m.giro, fichas);
    else if (m.ruleta && entero(m.ruleta.sale, 0, RULETA_CASILLAS - 1)) this.rodar(m.ruleta, fichas);
    else { this.fichas = fichas; this.girando = false; if (m.nota) this.sonido.efecto('seleccion'); }
    return abre;
  }

  parar() { clearInterval(this.reloj); this.girando = false; }

  acabar(gana, fichas) {
    this.parar();
    this.fichas = fichas;
    this.nota = gana ? `¡Ganaste ${gana} ${gana === 1 ? 'FICHA' : 'FICHAS'}!` : 'No hubo suerte.';
    if (gana) this.sonido.efecto('objeto');
    this.repintar();
  }

  girar(giro, fichas) {
    this.parar();
    const desde = performance.now(), fin = giro.paradas, quietos = [false, false, false], lineas = (Array.isArray(giro.lineas) ? giro.lineas : []).filter((k) => entero(k, 0, LINEAS.length - 1));
    this.girando = true;
    this.brillan = [];
    this.reloj = setInterval(() => {
      const t = performance.now() - desde;
      this.paradas = this.paradas.map((p, r) => {
        if (t < PARA_MS[r]) return (p + RODILLOS[r].length - 1) % RODILLOS[r].length;
        if (!quietos[r]) { quietos[r] = true; this.sonido.efecto('seleccion'); }
        return fin[r];
      });
      if (quietos.every(Boolean)) { this.brillan = lineas; this.acabar(entero(giro.gana, 0, 1e6) ? giro.gana : 0, fichas); } else this.repintar();
    }, VUELTA_MS);
  }

  rodar(r, fichas) {
    this.parar();
    this.girando = true;
    let quedan = RULETA_CASILLAS + 6;
    const paso = 5; // la bola salta por la mesa (5 no tiene divisores con 12: pasa por todas)
    this.bola = (((r.sale - quedan * paso) % RULETA_CASILLAS) + RULETA_CASILLAS) % RULETA_CASILLAS;
    this.reloj = setInterval(() => {
      this.bola = (this.bola + paso) % RULETA_CASILLAS;
      if (--quedan > 0) this.repintar(); else { this.bola = r.sale; this.acabar(entero(r.gana, 0, 1e6) ? r.gana : 0, fichas); }
    }, VUELTA_MS + 20);
  }

  jugar(m) {
    if (this.girando) return;
    this.girando = true; // hasta que conteste el servidor
    this.nota = '';
    this.enviar({ t: 'casino', ...m });
    this.repintar();
    clearInterval(this.reloj);
    this.reloj = setInterval(() => { this.parar(); this.repintar(); }, 4000); // si no contestó
  }

  pintar(c) {
    const cabeza = el('p', 'saldo-fichas', `MONEDERO: ${this.fichas} FICHAS`);
    c.append(el('h3', 'titulo-seccion', VISTAS[this.vista]), cabeza);
    this[`pintar_${this.vista}`](c);
    const nota = el('p', 'nota-casino', this.nota);
    nota.setAttribute('role', 'status');
    c.append(nota);
  }

  pintar_fichas(c) {
    const fila = el('div', 'fila-elegir');
    VENTA_FICHAS.forEach(([n, precio], k) => fila.append(boton(`${n} FICHAS · ${precio}$`, () => this.enviar({ t: 'casino', accion: 'fichas', k }), 'boton primario')));
    c.append(el('p', 'nota', 'Las FICHAS se usan en las máquinas y se cambian por premios en el otro mostrador.'), fila);
  }

  pintar_premios(c) {
    const lista = el('ul', 'lista-gente');
    this.premios.forEach((p, i) => {
      const li = el('li'), quien = el('div', 'quien');
      quien.append(el('b', null, p.nombre), el('small', null, `${p.poke && entero(p.nivel, 1, 100) ? `Nv. ${p.nivel} · ` : ''}${p.precio} FICHAS`));
      const b = boton('Cambiar', () => this.enviar({ t: 'casino', accion: 'premio', i }));
      b.disabled = p.precio > this.fichas;
      li.append(p.poke ? iconoPk(p.poke) : iconoObjeto(p.obj), quien, b);
      lista.append(li);
    });
    c.append(lista);
  }

  figura(f) {
    const nombre = FIGURAS[f], x = el('span', `figura ${nombre}`, ICONO_FIGURA[nombre] ? '' : '7');
    if (ICONO_FIGURA[nombre]) x.append(ICONO_FIGURA[nombre]());
    return x;
  }

  pintar_tragaperras(c) {
    const maquina = el('div', 'maquina'), brilla = new Set(this.brillan.flatMap((k) => LINEAS[k].map((fila, r) => `${r},${fila}`)));
    for (const fila of [-1, 0, 1]) for (const r of [0, 1, 2]) {
      const celda = this.figura(figuraEn(r, this.paradas[r], fila));
      if (brilla.has(`${r},${fila}`)) celda.classList.add('brilla');
      maquina.append(celda);
    }
    const botones = el('div', 'fila-elegir');
    [1, 2, 3].forEach((n) => {
      const b = boton(`${n} ${n === 1 ? 'FICHA' : 'FICHAS'}`, () => this.jugar({ accion: 'tragaperras', apuesta: n }), n === 3 ? 'boton primario' : 'boton');
      b.disabled = this.girando || this.fichas < n;
      botones.append(b);
    });
    const pagos = el('div', 'pagos');
    PAGOS.forEach((p, f) => { const x = el('span', 'pago'); x.append(this.figura(f), el('span', null, `×3 = ${p}`)); pagos.append(x); });
    c.append(maquina, botones, el('p', 'nota', 'Con 1 FICHA juega la línea de en medio; con 2, las tres; con 3, también las diagonales.'), pagos);
  }

  elegida(a, k) { return this.sobre?.a === a && this.sobre.k === k; }

  opcion(a, k, clase, ...hijos) {
    const b = boton('', () => { if (!this.girando) { this.sobre = { a, k }; this.sonido.efecto('seleccion'); this.repintar(); } }, `casilla ${clase}${this.elegida(a, k) ? ' elegida' : ''}`);
    b.append(...hijos);
    b.setAttribute('aria-pressed', String(this.elegida(a, k)));
    return b;
  }

  pintar_ruleta(c) {
    const mesa = el('div', 'mesa-ruleta');
    mesa.append(el('span', 'casilla hueca'));
    RULETA_POKEMON.forEach((sp, p) => { const b = this.opcion('pokemon', p, 'cabecera', iconoPk(sp), el('small', null, 'x4')); b.title = b.ariaLabel = `${NOMBRE_RULETA[p]} de cualquier color: paga 4 veces`; mesa.append(b); });
    RULETA_COLORES.forEach((color, k) => {
      const cab = this.opcion('color', k, `cabecera ${color}`, el('small', null, 'x3'));
      cab.title = cab.ariaLabel = `Todo el ${color}: paga 3 veces`;
      mesa.append(cab);
      RULETA_POKEMON.forEach((sp, p) => {
        const casilla = k * RULETA_POKEMON.length + p, b = this.opcion('casilla', casilla, color, iconoPk(sp));
        b.title = b.ariaLabel = `${NOMBRE_RULETA[p]} ${color}: paga 12 veces`;
        if (this.bola === casilla) b.classList.add('bola-aqui');
        mesa.append(b);
      });
    });
    const botones = el('div', 'fila-elegir');
    for (const n of APUESTAS_RULETA) {
      const b = boton(`Apostar ${n}`, () => this.jugar({ accion: 'ruleta', apuesta: n, ...this.sobre }), 'boton primario');
      b.disabled = this.girando || !this.sobre || this.fichas < n;
      botones.append(b);
    }
    c.append(el('p', 'nota', this.sobre ? 'Elige cuánto apostar.' : 'Elige una casilla, un POKéMON o un color.'), mesa, botones);
  }
}
