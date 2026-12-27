// La ventana de tu BASE SECRETA (el PC) y la de la tienda de decoraciones: el plano de la base, donde se toca la casilla para
// poner o quitar cada cosa, y el catálogo. Lo decide todo el servidor (servidor/bases.mjs); dónde cabe cada una se ve aquí con
// las mismas reglas (publico/baseReglas.js). También los muñecos que se ven en el mapa.
import { el, boton } from './piezas.js';
import { CATEGORIAS_DECO, MAX_DECO, casillasDe, porQueNo, sinDecoracion } from './baseReglas.js';

const ID_BASE = /^25\.\d{1,2}$/;
const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const trio = (d) => Array.isArray(d) && d.length === 3 && d.every((v) => entero(v, 0, 999));
const imagen = (src) => new Promise((si, no) => { const i = new Image(); i.onload = () => si(i); i.onerror = () => no(new Error(src)); i.src = src; });

let recursos = null;
// { datos, piezas, munecos }: las decoraciones con sus dibujos (una vez)
export function cargarDecoraciones() {
  recursos ??= Promise.all([
    fetch('/datos/bases.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error('sin bases')))),
    imagen('/datos/mapas/25.0-acertijo.png'), imagen('/datos/interfaz/munecos.png'),
  ]).then(([datos, piezas, munecos]) => (cargadas = { datos, piezas, munecos })).catch((e) => { recursos = null; throw e; });
  return recursos;
}
let cargadas = null;

function dibujarMuneco(g, n, x, y) { // (x, y): la esquina de su casilla
  const d = cargadas?.datos.deco[n], [fila, w, h] = d?.m ?? [];
  if (w) g.drawImage(cargadas.munecos, 0, fila, w, h, x + 8 - w / 2, y + 16 - h, w, h);
}
function dibujarDeco(g, n, x, y) { // (x, y): su esquina de arriba a la izquierda
  const d = cargadas.datos.deco[n];
  if (d.m) { dibujarMuneco(g, n, x + (d.m[1] > 16 ? 8 : 0), y + (d.h - 1) * 16); return; }
  for (const [cx, cy, k] of casillasDe(d, 0, d.h - 1)) for (const capa of [0, 1]) g.drawImage(cargadas.piezas, d.t[k] * 16, capa * 16, 16, 16, x + cx * 16, y + cy * 16, 16, 16);
}

function iconoDeco(n) {
  const c = el('canvas', 'icono-deco'), d = cargadas.datos.deco[n], w = d.m ? Math.max(1, d.m[1] / 16) : d.w;
  c.width = w * 16; c.height = d.h * 16;
  c.setAttribute('aria-hidden', 'true');
  dibujarDeco(c.getContext('2d'), n, 0, 0);
  return c;
}

// Un muñeco sobre una mesa, en el mapa (se ordena con la gente)
export class Muneco {
  constructor([x, y, n]) { Object.assign(this, { x, y, n, px: x * 16, py: y * 16 }); }
  dibujar(g, cx, cy) { dibujarMuneco(g, this.n, this.px - cx, this.py - cy); }
}
export function munecosDe(lista) {
  const r = (Array.isArray(lista) ? lista : []).filter(trio).slice(0, MAX_DECO).map((q) => new Muneco(q));
  if (r.length) cargarDecoraciones().catch(() => {});
  return r;
}

export class PanelBase {
  constructor({ enviar, sonido, repintar, mundo }) { Object.assign(this, { enviar, sonido, repintar, mundo, m: null, vista: 'poner', cat: -1, elegida: 0, lugar: -1, nota: '', seguro: false }); }

  // true: abrir la ventana; false: cerrarla; null: solo repintar
  recibir(m) {
    if (!['base', 'tienda'].includes(m.modo)) { this.m = null; return false; }
    const antes = this.m?.modo;
    this.m = {
      modo: m.modo, mapa: ID_BASE.test(m.mapa) ? m.mapa : null, deco: (Array.isArray(m.deco) ? m.deco : []).filter(trio).slice(0, MAX_DECO),
      cosas: new Map(Object.entries(m.cosas ?? {}).map(([n, k]) => [Number(n), k]).filter(([n, k]) => entero(n, 1, 200) && entero(k, 1, 999))),
      venta: (Array.isArray(m.venta) ? m.venta : []).filter((n) => entero(n, 1, 200)).slice(0, 200), dinero: entero(m.dinero, 0, 1e9) ? m.dinero : 0,
    };
    this.nota = typeof m.nota === 'string' ? m.nota.slice(0, 200) : '';
    if (this.nota && m.mal !== true) this.sonido?.efecto('tienda');
    this.mal = m.mal === true;
    if (!this.m.cosas.has(this.elegida)) this.elegida = 0;
    if (this.lugar >= this.m.deco.length) this.lugar = -1;
    if (m.abre === true || antes !== m.modo) Object.assign(this, { vista: m.modo === 'tienda' || !(this.m.cosas.size + this.m.deco.length) ? 'comprar' : 'poner', cat: -1, elegida: 0, lugar: -1, seguro: false });
    return m.abre === true ? true : null;
  }

  pintar(c) {
    const { m } = this;
    if (!m) return;
    if (!cargadas) { c.append(el('p', 'nota', 'Cargando…')); cargarDecoraciones().then(() => this.repintar()).catch(() => { this.nota = ''; }); return; }
    const casa = m.modo === 'base';
    c.classList.add('panel-base');
    if (casa) {
      const p = el('div', 'pestanas');
      p.setAttribute('role', 'tablist');
      for (const [id, t] of [['poner', 'Decorar'], ['comprar', 'Comprar']]) {
        const b = boton(t, () => { Object.assign(this, { vista: id, cat: -1, nota: '', seguro: false }); this.repintar(); }, '');
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', String(this.vista === id));
        p.append(b);
      }
      c.append(p);
    }
    const nota = el('p', `nota nota-base${this.mal ? ' mal' : ''}`, this.nota || this.ayuda());
    nota.setAttribute('role', 'status');
    if (this.vista === 'comprar') { c.append(el('p', 'saldo-fichas', `DINERO: ${m.dinero}$`), nota); this.pintarVenta(c); } else this.pintarPlano(c, nota);
  }

  ayuda() {
    if (this.vista === 'comprar') return this.m.modo === 'tienda' ? 'Lo que compres te espera en el PC de tu BASE SECRETA.' : 'Te llega al momento. Lo que tengas sin poner sale en «Decorar».';
    if (this.elegida) return `Toca dónde poner ${cargadas.datos.deco[this.elegida].n}: cabe en las casillas verdes.`;
    if (this.lugar >= 0) return `${cargadas.datos.deco[this.m.deco[this.lugar][0]].n}: la puedes guardar en el PC.`;
    return this.m.cosas.size ? 'Elige una de tus decoraciones y toca dónde ponerla. Para quitar una puesta, tócala en el plano.' : 'Para quitar una decoración, tócala en el plano. Se compran en «Comprar».';
  }

  // Las categorías que hay en esa lista de números (y cuál se ve)
  categorias(c, numeros) {
    const deco = cargadas.datos.deco, hay = [...new Set(numeros.map((n) => deco[n]?.c))].filter((k) => k !== undefined).sort((a, b) => a - b);
    if (hay.length > 1) {
      const f = el('div', 'pestanas-mercado');
      for (const k of [-1, ...hay]) {
        const b = boton(k < 0 ? 'Todo' : CATEGORIAS_DECO[k], () => { this.cat = k; this.repintar(); }, `pestana-mercado${this.cat === k ? ' activa' : ''}`);
        b.setAttribute('aria-pressed', String(this.cat === k));
        f.append(b);
      }
      c.append(f);
    }
    if (!hay.includes(this.cat)) this.cat = -1;
    return numeros.filter((n) => deco[n] && (this.cat < 0 || deco[n].c === this.cat));
  }

  pintarVenta(c) {
    const { m } = this, ul = el('ul', 'lista-gente lista-deco');
    for (const n of this.categorias(c, m.venta)) {
      const d = cargadas.datos.deco[n], li = el('li'), quien = el('div', 'quien'), b = boton('Comprar', () => this.enviar({ t: 'base', accion: 'comprar', n, cuantas: 1 }));
      quien.append(el('b', null, d.n), el('small', null, `${d.v}$${m.cosas.get(n) ? ` · tienes ${m.cosas.get(n)} sin poner` : ''}`));
      b.disabled = d.v > m.dinero;
      b.setAttribute('aria-label', `Comprar ${d.n} por ${d.v}$`);
      li.append(iconoDeco(n), quien, b);
      ul.append(li);
    }
    c.append(ul);
  }

  pintarPlano(c, nota) {
    const { m } = this, mundo = this.mundo(), mapa = mundo?.mapa;
    if (!mapa || mapa.id !== m.mapa) { c.append(nota); return; }
    const dos = el('div', 'plano-y-cosas'), izq = el('div', 'plano'), der = el('div', 'cosas'), k = el('canvas', 'plano-base');
    k.width = mapa.ancho * 16; k.height = mapa.alto * 16;
    k.style.aspectRatio = `${mapa.ancho} / ${mapa.alto}`;
    k.style.setProperty('--ancho', String(mapa.ancho));
    k.setAttribute('role', 'img');
    k.setAttribute('aria-label', 'El plano de tu BASE SECRETA');
    k.addEventListener('click', (e) => {
      const r = k.getBoundingClientRect();
      this.tocar(mapa, Math.floor((e.clientX - r.left) / r.width * mapa.ancho), Math.floor((e.clientY - r.top) / r.height * mapa.alto));
    });
    this.dibujarPlano(k.getContext('2d'), mundo);
    izq.append(k, nota);
    const pie = el('div', 'pie-base');
    pie.append(el('span', 'dato', `${m.deco.length} de ${MAX_DECO} puestas`));
    if (this.lugar >= 0) pie.append(boton('Guardar en el PC', () => { this.enviar({ t: 'base', accion: 'guardar', lugar: this.lugar }); this.lugar = -1; }, 'boton primario'));
    if (this.elegida) pie.append(boton('Cancelar', () => { this.elegida = 0; this.repintar(); }));
    izq.append(pie);
    const ul = el('ul', 'lista-gente lista-deco'), numeros = [...m.cosas.keys()].sort((a, b) => a - b);
    for (const n of this.categorias(der, numeros)) {
      const d = cargadas.datos.deco[n], li = el('li'), b = boton('', () => { Object.assign(this, { elegida: this.elegida === n ? 0 : n, lugar: -1, nota: '', mal: false }); this.repintar(); document.querySelector('.plano-base')?.scrollIntoView({ block: 'nearest' }); }, `una-deco${this.elegida === n ? ' elegida' : ''}`);
      b.append(iconoDeco(n), el('b', null, d.n), el('small', null, `×${m.cosas.get(n)}`));
      b.setAttribute('aria-pressed', String(this.elegida === n));
      li.append(b);
      ul.append(li);
    }
    der.append(ul);
    if (!numeros.length) der.append(el('p', 'nota', m.deco.length ? 'Ya pusiste todo lo que tienes.' : 'Todavía no tienes decoraciones.'));
    const irse = boton(this.seguro ? '¿Seguro? Dejar esta BASE' : 'Dejar esta BASE', () => {
      if (!this.seguro) { this.seguro = true; this.nota = 'Tus decoraciones se guardan, pero otro podrá quedarse con este lugar.'; this.repintar(); return; }
      this.enviar({ t: 'base', accion: 'irse' });
    }, 'boton dejar-base');
    der.append(irse);
    dos.append(izq, der);
    c.append(dos);
  }

  dibujarPlano(g, mundo) {
    const { mapa } = mundo, { m } = this, M = (mapa.margen ?? 0) * 16, w = mapa.ancho * 16, h = mapa.alto * 16, { datos } = cargadas;
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    for (const capa of [mundo.abajo, mundo.arriba]) if (capa) g.drawImage(capa, M, M, w, h, 0, 0, w, h);
    for (const [n, x, y] of m.deco.filter(([q]) => datos.deco[q]?.m).sort((a, b) => a[2] - b[2])) dibujarMuneco(g, n, x * 16, y * 16);
    if (this.elegida) {
      g.fillStyle = 'rgba(70, 220, 110, 0.45)';
      for (let y = 0; y < mapa.alto; y++) for (let x = 0; x < mapa.ancho; x++) if (!porQueNo(datos, mapa, m.deco, this.elegida, x, y)) g.fillRect(x * 16 + 1, y * 16 + 1, 14, 14);
    } else if (this.lugar >= 0) {
      const [n, x, y] = m.deco[this.lugar], d = datos.deco[n], alto = d.m ? 1 : d.h;
      g.strokeStyle = '#ffe25a';
      g.lineWidth = 2;
      g.strokeRect(x * 16 + 1, (y - alto + 1) * 16 + 1, (d.m ? 1 : d.w) * 16 - 2, alto * 16 - 2);
    }
  }

  tocar(mapa, x, y) {
    const { m } = this, { datos } = cargadas;
    Object.assign(this, { nota: '', mal: false, seguro: false });
    if (this.elegida) {
      const no = porQueNo(datos, mapa, m.deco, this.elegida, x, y);
      if (no) Object.assign(this, { nota: no, mal: true }); else { this.enviar({ t: 'base', accion: 'poner', n: this.elegida, x, y }); return; }
    } else { // la de encima: primero los muñecos
      const esta = m.deco.map(([n, a, b], i) => [datos.deco[n], a, b, i]).filter(([d, a, b]) => (d?.m ? a === x && b === y : d && casillasDe(d, a, b).some(([cx, cy]) => cx === x && cy === y)));
      const [d, , , i] = esta.find(([q]) => q.m) ?? esta[0] ?? [];
      this.lugar = i === undefined || i === this.lugar ? -1 : i;
      if (d && this.lugar >= 0 && sinDecoracion(datos, mapa, m.deco, i).length < m.deco.length - 1) this.nota = `${d.n}: si la guardas, también lo que tiene encima.`;
    }
    this.repintar();
  }
}
