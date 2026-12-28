// La ventana del CASINO: la caja de FICHAS, los premios, las TRAGAPERRAS y la RULETA. El servidor sortea y cobra
// (servidor/casino.mjs); aquí se ven girar y se paran donde él dijo. Las reglas están en casinoReglas.js.
import { botonFicha } from './fichas.js';
import { el, boton, iconoPk, iconoObjeto } from './piezas.js';
import {
  VENTA_FICHAS, PAGO_FICHA, FIGURAS, PAGOS, PAGOS_RULETA, RODILLOS, LINEAS, RULETA_POKEMON, RULETA_COLORES, RULETA_CASILLAS, APUESTAS_RULETA, MAX_FICHAS, figuraEn,
} from './casinoReglas.js';

const VISTAS = { fichas: 'Caja del casino', premios: 'Premios de la hora', tragaperras: 'Tragaperras', ruleta: 'Ruleta' };
const NOMBRE_RULETA = ['WYNAUT', 'AZURILL', 'SKITTY', 'MAKUHITA'];
const ICONO_FIGURA = { pikachu: () => iconoPk(25), staryu: () => iconoPk(120), magikarp: () => iconoPk(129), baya: () => iconoObjeto(514), ficha: () => iconoObjeto(135) };
const PARA_MS = [600, 1000, 1400]; // cuándo se para cada rodillo
const VUELTA_MS = 70;
const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const texto = (v, n = 160) => (typeof v === 'string' ? v.slice(0, n) : '');

export class PanelCasino {
  constructor({ enviar, sonido, repintar, datos }) {
    this.datos = datos;
    Object.assign(this, { enviar, sonido, repintar, vista: 'fichas', fichas: 0, premios: [], nota: '', girando: false, paradas: [0, 0, 0], brillan: [], apuesta: 1, sobre: null, bola: null, reloj: 0 });
  }

  // true si hay que abrir la ventana
  recibir(m) {
    const fichas = entero(m.fichas, 0, MAX_FICHAS) ? m.fichas : this.fichas;
    this.nota = texto(m.nota);
    if (Array.isArray(m.premios)) {
      this.lote = texto(m.lote, 80);
      this.vence = entero(m.restante, 1, 3600000) ? performance.now() + m.restante : 0;
      this.premios = m.premios.slice(0, 20).filter((p) => (entero(p?.obj, 1, 4095) || entero(p?.poke, 1, 4095)) && entero(p.precio, 1, MAX_FICHAS))
        .map((p) => ({ obj: p.obj, poke: p.poke, set: p.set, nivel: p.nivel, precio: p.precio, venta: entero(p.venta, 1, 999999) ? p.venta : 0, nombre: texto(p.nombre, 60) }));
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
    c.append(el('h4', 'titulo-seccion', 'Comprar fichas'), fila);
    const caja = el('div', 'canje-fichas'), cantidad = el('input');
    Object.assign(cantidad, { type: 'number', min: '1', max: String(this.fichas), step: '1', inputMode: 'numeric', placeholder: 'Fichas' });
    cantidad.setAttribute('aria-label', 'Fichas para cambiar por dinero');
    const todas = boton('Todas', () => { cantidad.value = String(this.fichas); calcular(); });
    todas.disabled = cantidad.disabled = !this.fichas;
    const cobrar = boton('Cobrar', () => {
      if (cobrar.disabled) return;
      cobrar.disabled = true;
      this.enviar({ t: 'casino', accion: 'cobrar', n: Number(cantidad.value) });
    }, 'boton primario');
    const calcular = () => {
      const n = Number(cantidad.value);
      cobrar.disabled = !entero(n, 1, this.fichas);
      cobrar.textContent = cobrar.disabled ? 'Cobrar' : 'Cobrar ' + (n * PAGO_FICHA) + '$';
    };
    cantidad.addEventListener('input', calcular);
    calcular();
    caja.append(cantidad, todas, cobrar);
    c.append(el('h4', 'titulo-seccion', 'Cambiar por Pokédólares'),
      el('p', 'nota', 'Cada ficha vale ' + PAGO_FICHA + '$ en caja. También puedes cambiarla por premios en el otro mostrador.'), caja);
  }

  pintar_premios(c) {
    const lista = el('ul', 'lista-gente'), tiempo = el('p', 'reloj-premios');
    const lote = this.lote;
    clearInterval(this.reloj);
    if (this.vence) {
      const actualizar = () => {
        const segundos = Math.ceil((this.vence - performance.now()) / 1000);
        if (segundos <= 0) {
          clearInterval(this.reloj);
          tiempo.textContent = 'Actualizando premios…';
          this.enviar({ t: 'casino', accion: 'actualizar' });
          return;
        }
        tiempo.textContent = 'Nuevos premios en ' + Math.floor(segundos / 60) + ':' + String(segundos % 60).padStart(2, '0');
      };
      this.reloj = setInterval(actualizar, 1000);
      actualizar();
      c.append(tiempo);
    }
    this.premios.forEach((p, i) => {
      const li = el('li'), quien = el('div', 'quien');
      quien.append(el('b', null, p.nombre), el('small', null, `${p.poke && entero(p.nivel, 1, 100) ? `Nv. ${p.nivel} · ` : ''}${p.precio} FICHAS`));
      if (p.set?.ivs) quien.append(el('small', 'valor-premio', p.set.ivs.filter(v => v === 31).length + ' IV perfectos'));
      if (p.venta) quien.append(el('small', 'valor-premio', 'Venta en tienda · ' + p.venta + '$'));
      const b = boton('Cambiar', () => this.enviar({ t: 'casino', accion: 'premio', i, lote }));
      b.disabled = p.precio > this.fichas;
      li.append(p.poke ? iconoPk(p.poke) : iconoObjeto(p.obj), quien);
      if (p.poke && p.set) li.append(botonFicha(p.set, this.datos));
      li.append(b);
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
    RULETA_POKEMON.forEach((sp, p) => { const b = this.opcion('pokemon', p, 'cabecera', iconoPk(sp), el('small', null, `x${PAGOS_RULETA.pokemon}`)); b.title = b.ariaLabel = `${NOMBRE_RULETA[p]} de cualquier color: paga ${PAGOS_RULETA.pokemon} veces`; mesa.append(b); });
    RULETA_COLORES.forEach((color, k) => {
      const cab = this.opcion('color', k, `cabecera ${color}`, el('small', null, `x${PAGOS_RULETA.color}`));
      cab.title = cab.ariaLabel = `Todo el ${color}: paga ${PAGOS_RULETA.color} veces`;
      mesa.append(cab);
      RULETA_POKEMON.forEach((sp, p) => {
        const casilla = k * RULETA_POKEMON.length + p, b = this.opcion('casilla', casilla, color, iconoPk(sp));
        b.title = b.ariaLabel = `${NOMBRE_RULETA[p]} ${color}: paga ${PAGOS_RULETA.casilla} veces`;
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
    c.append(el('p', 'nota', this.sobre ? 'Elige cuánto apostar.' : `Elige una casilla (×${PAGOS_RULETA.casilla}), un POKéMON o un color.`), mesa, botones);
  }
}
