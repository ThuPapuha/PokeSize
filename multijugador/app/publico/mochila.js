// La mochila (B) y las tiendas, como pantallas del juego: marcos y letras de la ROM, los iconos de los objetos
// (datos/interfaz/objetos.png) y la descripción de cada uno (datos/combate/objetos-info.json, de la tabla de
// objetos de la ROM). Todo a 240x160 (se amplía sin suavizar).
// Lo que se hace (usar, dar, tirar, comprar, vender) lo decide el servidor: aquí solo se elige y se manda.
import { BAYAS_EV, calcularStats } from './crecimiento.js';
import { precioVenta } from './venta.js';
import { ICONOS } from './combate.js';

const W = 240, H = 160;
const TINTA = [[98, 98, 98], [208, 208, 200]];
const ROJO = [[200, 72, 56], [232, 200, 184]];
const FILAS = 6;
// Bolsillos: los números son los de la tabla de objetos de la ROM
export const BOLSILLOS = [
  ['OBJETOS', [1, 5, 6, 10]], ['MEDICINAS', [2]], ['POKé BALLS', [3]], ['MT Y MO', [100]], ['BAYAS', [4]],
  ['PARA LLEVAR', [7, 8, 9]], ['OBJ. CLAVE', [11]],
];
const USABLES = new Set([1, 2, 5, 6, 100]); // bolsillos con cosas que se usan fuera de las peleas (las MT enseñan su movimiento)
const PERGAMINO = /^Scroll of/; // los de KUBFU: objetos clave que se usan (y no se gastan)
// El Amuleto Iris: está con los objetos clave, pero se usa (se gasta) y dura 30 minutos (servidor/shiny.mjs)
export const AMULETO = 'Shiny Charm';
const TEXTO_AMULETO = 'Úsalo y durante 30 minutos los POKéMON shiny saldrán 3 veces más. Se gasta al usarlo.';
// "23 min" (o "1 h 5 min")
export function minutos(ms) {
  const m = Math.ceil(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
}
const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const texto = (v, max = 160) => (typeof v === 'string' ? v.slice(0, max) : '');

export class PantallaMochila {
  // datos(): { especies, objetos } (de MenusMMO.cargarDatos) o null; equipo(): tus sets; equipables(): ids
  constructor({ fuente, marcos, marco, sonido, enviar, datos, equipo, equipables }) {
    Object.assign(this, { fuente, marcos, marco, sonido, enviar, datos, equipo, equipables });
    this.objetos = null; // Map id -> cantidad (null: invitado, sin mochila propia)
    this.dinero = 0;
    this.amuletoFin = 0; // hasta cuándo dura el Amuleto Iris (Date.now() de este navegador)
    this.bolsillo = 1;
    this.cursor = 0;
    this.desde = 0;
    this.modo = 'mochila'; // o 'tienda'
    this.paso = 'lista'; // 'accion' | 'pokemon' | 'cantidad'
    this.mensaje = '';
    this.tienda = null; // { nombre, venta: [[id, precio]], vender: bool }
    this.info = [];
    this.movs = []; // movimientos.json: para decir qué enseña cada MT
    this.lienzo = null;
    this.iconos = new Image();
    this.iconos.src = ICONOS.ruta;
    this.iconos.onload = () => this.pintar();
  }

  cargarInfo() {
    if (!this.infoPromesa) {
      this.infoPromesa = fetch('/datos/combate/objetos-info.json').then((r) => (r.ok ? r.json() : [])).then((l) => {
        this.info = Array.isArray(l) ? l.slice(0, 4096).map((o) => (o && typeof o === 'object'
          ? { p: entero(o.p, 0, 999999) ? o.p : 0, b: entero(o.b, 0, 255) ? o.b : 1, d: texto(o.d), m: entero(o.m, 1, 4095) ? o.m : 0 } : null)) : [];
        this.pintar();
      }).catch(() => {});
      fetch('/datos/combate/movimientos.json').then((r) => (r.ok ? r.json() : [])).then((l) => {
        this.movs = Array.isArray(l) ? l : [];
        this.pintar();
      }).catch(() => {});
    }
    return this.infoPromesa;
  }

  // Lo que manda el servidor: { objetos: [[id, n]] | null, dinero, texto? }
  ponerEstado(m) {
    if (Array.isArray(m.objetos)) {
      this.objetos = new Map();
      for (const par of m.objetos.slice(0, 400)) if (Array.isArray(par) && entero(par[0], 1, 4095) && entero(par[1], 1, 999)) this.objetos.set(par[0], par[1]);
    } else if (m.objetos === null) this.objetos = null;
    if (m.objetos !== undefined) this.ticketPapu = entero(m.ticketPapu?.obj, 1, 4095)
      ? { obj: m.ticketPapu.obj, nombre: texto(m.ticketPapu.nombre) } : null;
    if (entero(m.dinero, 0, 999999)) this.dinero = m.dinero;
    if (entero(m.amuleto, 0, 4 * 3600)) this.amuletoFin = m.amuleto ? Date.now() + m.amuleto * 1000 : 0;
    const t = texto(m.texto);
    if (t) {
      this.mensaje = t;
      this.paso = 'lista';
      this.sonido.efecto(/recuperó|evolucionó|subió/.test(t) ? 'usarObjeto' : /Aquí tienes|Vendiste/.test(t) ? 'tienda' : 'seleccion');
    }
    this.ajustarCursor();
    this.pintar();
  }

  abrirTienda(m) {
    const venta = (Array.isArray(m.venta) ? m.venta : []).slice(0, 400).filter((p) => Array.isArray(p) && entero(p[0], 1, 4095) && entero(p[1], 1, 999999));
    this.tienda = { nombre: texto(m.nombre, 20) || 'TIENDA', venta, vender: false };
    this.modo = 'tienda';
    this.cursor = 0; this.desde = 0; this.paso = 'lista';
    this.mensaje = venta.length > FILAS ? `${this.tienda.nombre} · ${venta.length} artículos. AvPág y RePág para recorrer la lista.` : '¡Hola! ¿En qué puedo ayudarte?';
    if (entero(m.minutosMT, 1, 60)) this.mensaje = `MT Y COMBATE · 6 MT por hora. Nueva selección en ${m.minutosMT} min.`;
    this.ponerEstado(m);
  }

  abrirMochila() {
    this.modo = 'mochila';
    this.paso = 'lista';
    this.mensaje = '';
    this.ajustarCursor();
  }

  nombreObj(id) { return texto(this.datos()?.objetos?.[id]?.n, 20) || `Objeto ${id}`; }
  // Lo que enseña una MT o MO ('' si no es una)
  // (m = 0 es "no es MT": el movimiento 0 de la ROM se llama «-», y sin esto todo salía como «POKé BALL -» sin cantidad)
  movDe(id) { const m = this.info[id]?.m; return m ? texto(this.movs[m]?.n, 16) : ''; }
  // En la lista: las MT llevan su movimiento ("MT24 Rayo")
  nombreLista(id) { const m = this.movDe(id); return m ? `${this.nombreObj(id)} ${m}` : this.nombreObj(id); }
  enObj(id) { return texto(this.datos()?.objetos?.[id]?.en, 30); }
  esAmuleto(id) { return this.enObj(id) === AMULETO; }
  // Lo que le queda al Amuleto Iris (milisegundos)
  get amuletoQueda() { return Math.max(0, this.amuletoFin - Date.now()); }
  bolsilloDe(id) { return this.info[id]?.b ?? 1; }
  precio(id) { return this.info[id]?.p ?? 0; }

  // La lista que se ve ahora: [{ id, n (cantidad), precio? }]
  lista() {
    if (this.modo === 'tienda' && this.tienda && !this.tienda.vender) return this.tienda.venta.map(([id, precio]) => ({ id, precio }));
    const r = [];
    for (const [id, n] of this.objetos ?? []) {
      const b = this.bolsilloDe(id);
      if (this.modo === 'tienda') {
        const precio = precioVenta(id, this.precio(id));
        if (precio > 0 && b !== 11 && b !== 100) r.push({ id, n, precio });
      } else if (BOLSILLOS[this.bolsillo][1].includes(b)) r.push({ id, n });
    }
    return r.sort((a, b) => a.id - b.id);
  }

  ajustarCursor() {
    const n = this.lista().length;
    this.cursor = Math.max(0, Math.min(this.cursor, n)); // la última fila es CERRAR / SALIR
    if (this.cursor < this.desde) this.desde = this.cursor;
    if (this.cursor >= this.desde + FILAS) this.desde = this.cursor - FILAS + 1;
  }

  // ------------------------------------------------------------ teclas

  // dir: 1 abajo, 2 arriba, 3 izquierda, 4 derecha; a, b: los botones. true si la usó.
  tecla(e) {
    if (this.modo === 'tienda' && this.paso === 'lista' && ['PageDown', 'PageUp'].includes(e.code)) {
      this.cursor += e.code === 'PageDown' ? FILAS : -FILAS;
      this.ajustarCursor();
      this.mensaje = '';
      this.sonido.efecto('seleccion');
      this.pintar();
      return true;
    }
    const dir = { ArrowDown: 1, KeyS: 1, ArrowUp: 2, KeyW: 2, ArrowLeft: 3, KeyA: 3, ArrowRight: 4, KeyD: 4 }[e.code] ?? 0;
    const a = ['KeyZ', 'Space', 'Enter', 'NumpadEnter'].includes(e.code), b = ['KeyX', 'Backspace'].includes(e.code);
    if (!dir && !a && !b) return false;
    if (this.mensaje && (a || b) && this.paso === 'lista' && this.mensajeFijo) { this.mensaje = ''; this.mensajeFijo = false; this.pintar(); return true; }
    if (this.paso === 'lista') this.teclaLista(dir, a, b);
    else if (this.paso === 'accion') this.teclaAccion(dir, a, b);
    else if (this.paso === 'pokemon') this.teclaPokemon(dir, a, b);
    else if (this.paso === 'cantidad') this.teclaCantidad(dir, a, b);
    this.pintar();
    return true;
  }

  teclaLista(dir, a, b) {
    const l = this.lista();
    if (dir === 1 || dir === 2) { this.cursor = (this.cursor + (dir === 1 ? 1 : -1) + l.length + 1) % (l.length + 1); this.ajustarCursor(); this.mensaje = ''; this.sonido.efecto('seleccion'); return; }
    if (dir === 3 || dir === 4) {
      if (this.modo === 'tienda') { this.tienda.vender = !this.tienda.vender; this.mensaje = this.tienda.vender ? '¿Qué quieres vender?' : '¿Qué quieres comprar?'; }
      else { this.bolsillo = (this.bolsillo + (dir === 4 ? 1 : -1) + BOLSILLOS.length) % BOLSILLOS.length; this.mensaje = ''; }
      this.cursor = 0; this.desde = 0;
      this.sonido.efecto('seleccion');
      return;
    }
    if (b || (a && this.cursor >= l.length)) { this.alCerrar?.(); return; }
    if (!a) return;
    const o = l[this.cursor];
    this.sonido.efecto('seleccion');
    if (this.modo === 'tienda') {
      if (!this.tienda.vender && o.precio > this.dinero) { this.mensaje = 'No te alcanza el dinero.'; return; }
      const uno = !this.tienda.vender && [11, 100].includes(this.info[o.id]?.b) && !this.esAmuleto(o.id); // objetos clave y MT: con uno basta
      if (uno && this.objetos?.has(o.id)) { this.mensaje = 'Eso ya lo tienes.'; return; }
      this.cant = { id: o.id, n: 1, max: this.tienda.vender ? o.n : uno ? 1 : Math.max(1, Math.min(99, Math.floor(this.dinero / o.precio))), precio: o.precio };
      this.paso = 'cantidad';
      return;
    }
    if (!this.objetos) { this.mensaje = 'La mochila es de la historia: entra con tu cuenta.'; return; }
    this.acciones = this.accionesDe(o.id);
    this.accion = 0;
    this.paso = 'accion';
  }

  esCana(id) { return /^(Old|Good|Super) Rod$/.test(this.enObj(id)); }

  accionesDe(id) {
    const b = this.bolsilloDe(id), r = [];
    const en = this.enObj(id);
    if (USABLES.has(b) || BAYAS_EV.includes(en) || en.endsWith(' Tera Shard') || this.esAmuleto(id) || this.esCana(id) || PERGAMINO.test(en)) r.push('USAR');
    if ((this.equipables() ?? []).includes(id)) r.push('DAR');
    if (b !== 11 && b !== 100) r.push('TIRAR'); // lo importante y las MT no se tiran
    r.push('SALIR');
    return r;
  }

  teclaAccion(dir, a, b) {
    if (dir === 1 || dir === 2) { this.accion = (this.accion + (dir === 1 ? 1 : -1) + this.acciones.length) % this.acciones.length; this.sonido.efecto('seleccion'); return; }
    if (b) { this.paso = 'lista'; return; }
    if (!a) return;
    const o = this.lista()[this.cursor], que = this.acciones[this.accion];
    this.sonido.efecto('seleccion');
    if (!o || que === 'SALIR') { this.paso = 'lista'; return; }
    if (que === 'TIRAR') { this.cant = { id: o.id, n: 1, max: o.n, tirar: true }; this.paso = 'cantidad'; return; }
    if (que === 'USAR' && this.esCana(o.id)) { this.enviar({ t: 'mochila', accion: 'usar', obj: o.id }); this.paso = 'lista'; this.alCerrar?.(); return; } // a pescar: se ve en el mapa
    if (que === 'USAR' && (/Repel/.test(this.enObj(o.id)) || this.esAmuleto(o.id))) { this.enviar({ t: 'mochila', accion: 'usar', obj: o.id }); this.paso = 'lista'; return; }
    if (!this.equipo().length) { this.mensaje = 'No tienes POKéMON.'; this.paso = 'lista'; return; }
    this.uso = { id: o.id, accion: que === 'DAR' ? 'dar' : 'usar' };
    this.quien = 0;
    this.paso = 'pokemon';
  }

  teclaPokemon(dir, a, b) {
    const n = this.equipo().length;
    if (dir === 1 || dir === 2) { this.quien = (this.quien + (dir === 1 ? 1 : -1) + n) % n; this.sonido.efecto('seleccion'); return; }
    if (b) { this.paso = 'accion'; return; }
    if (!a) return;
    this.enviar({ t: 'mochila', accion: this.uso.accion, obj: this.uso.id, i: this.quien });
    this.sonido.efecto('seleccion');
    this.paso = 'lista';
  }

  teclaCantidad(dir, a, b) {
    const c = this.cant;
    if (dir) {
      const d = { 1: -1, 2: 1, 3: -10, 4: 10 }[dir];
      c.n = Math.max(1, Math.min(c.max, c.n + d));
      this.sonido.efecto('seleccion');
      return;
    }
    if (b) { this.paso = 'lista'; return; }
    if (!a) return;
    if (c.tirar) this.enviar({ t: 'mochila', accion: 'tirar', obj: c.id, n: c.n });
    else this.enviar({ t: 'mochila', accion: this.tienda?.vender ? 'vender' : 'comprar', obj: c.id, n: c.n });
    this.paso = 'lista';
  }

  // Con el ratón: clic en una fila la elige (y si ya estaba elegida, es A); arriba a la izquierda cambia de bolsillo
  clic(x, y) {
    if (this.paso === 'lista' && y < 24 && x < 104) { this.tecla({ code: x < 52 ? 'ArrowLeft' : 'ArrowRight' }); return; }
    if (this.paso === 'lista' && x >= 104 && y >= 8 && y < 8 + FILAS * 16) {
      const i = this.desde + Math.floor((y - 8) / 16);
      if (i > this.lista().length) return;
      if (i === this.cursor) this.tecla({ code: 'KeyZ' }); else { this.cursor = i; this.mensaje = ''; this.pintar(); }
      return;
    }
    if (this.paso === 'accion' || this.paso === 'pokemon') {
      const fila = Math.floor((y - (this.paso === 'accion' ? this.cajaAccion[1] + 8 : 8)) / 16);
      const n = this.paso === 'accion' ? this.acciones.length : this.equipo().length;
      if (fila < 0 || fila >= n) { this.tecla({ code: 'KeyX' }); return; }
      if (this.paso === 'accion') this.accion = fila; else this.quien = fila;
      this.tecla({ code: 'KeyZ' });
      return;
    }
    this.tecla({ code: y < this.cajaCantidad?.[1] + 16 ? 'ArrowUp' : 'ArrowDown' });
  }

  // ------------------------------------------------------------ dibujo

  crearLienzo(clase) {
    const c = document.createElement('canvas');
    c.className = clase;
    c.width = W; c.height = H;
    c.tabIndex = 0;
    c.setAttribute('role', 'application');
    c.setAttribute('aria-label', this.modo === 'tienda' ? 'Tienda: flechas para elegir, izquierda y derecha cambian entre comprar y vender, Z acepta, X vuelve' : 'Mochila: izquierda y derecha cambian de bolsillo, arriba y abajo eligen, Z acepta, X vuelve');
    c.addEventListener('click', (e) => {
      const r = c.getBoundingClientRect();
      if (r.width) this.clic((e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H);
    });
    this.lienzo = c;
    this.cargarInfo();
    this.pintar();
    return c;
  }

  ventana(g, x, y, w, h) { if (!this.marcos?.listo || !this.marcos.dibujar(g, this.marco(), x, y, w, h)) { g.fillStyle = '#f8f8f8'; g.fillRect(x, y, w, h); g.strokeStyle = '#506070'; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); } }

  escribir(g, t, x, y, colores = TINTA, alinear = 'izquierda', fuente = 'normal') {
    if (this.fuente?.listo) this.fuente.escribir(g, t, x, y, { colores, alinear, fuente });
    else { g.fillStyle = `rgb(${colores[0].join(',')})`; g.font = '10px sans-serif'; g.textBaseline = 'top'; g.textAlign = alinear === 'derecha' ? 'right' : alinear === 'centro' ? 'center' : 'left'; g.fillText(t, x, y + 2); g.textAlign = 'left'; }
  }

  ancho(t) { return this.fuente?.listo ? this.fuente.ancho(t) : t.length * 6; }

  // Parte un texto en renglones que caben en `w`
  renglones(t, w) {
    const r = [];
    let linea = '';
    for (const p of String(t).split(/\s+/)) {
      const prueba = linea ? `${linea} ${p}` : p;
      if (this.ancho(prueba) > w && linea) { r.push(linea); linea = p; } else linea = prueba;
    }
    if (linea) r.push(linea);
    return r;
  }

  icono(g, id, cx, cy, escala = 2) {
    if (!this.iconos.complete || !this.iconos.naturalWidth) return;
    const t = ICONOS.tam;
    g.drawImage(this.iconos, (id % ICONOS.porFila) * t, Math.floor(id / ICONOS.porFila) * t, t, t, cx - (t * escala) / 2, cy - (t * escala) / 2, t * escala, t * escala);
  }

  pintar() {
    const c = this.lienzo;
    if (!c?.isConnected) return;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    // el fondo de la mochila del juego: naranja con rayas
    g.fillStyle = this.modo === 'tienda' ? '#88b8e8' : '#f0b860';
    g.fillRect(0, 0, W, H);
    g.fillStyle = this.modo === 'tienda' ? '#78a8d8' : '#e0a050';
    for (let y = 0; y < H; y += 8) g.fillRect(0, y, W, 4);
    const l = this.lista(), o = l[this.cursor];
    // arriba a la izquierda: el bolsillo (o comprar / vender) con sus flechas
    this.ventana(g, 0, 0, 104, 24);
    const titulo = this.modo === 'tienda' ? (this.tienda?.vender ? 'VENDER' : 'COMPRAR') : BOLSILLOS[this.bolsillo][0];
    this.escribir(g, titulo, 52, 4, TINTA, 'centro');
    this.escribir(g, '', 4, 4, ROJO);
    this.escribir(g, '', 92, 4, ROJO);
    // el dinero
    if (this.modo === 'tienda' || this.objetos) {
      this.ventana(g, 0, 24, 104, 24);
      this.escribir(g, 'DINERO', 8, 28);
      this.escribir(g, `${this.dinero}$`, 96, 28, TINTA, 'derecha');
    }
    // el icono grande de lo elegido
    if (o) this.icono(g, o.id, 52, this.modo === 'tienda' ? 72 : 76);
    if (o && this.modo === 'tienda') this.escribir(g, `${this.cursor + 1} / ${l.length}`, 52, 96, TINTA, 'centro', 'pequena');
    // la lista
    this.ventana(g, 104, 0, 136, 112);
    const filas = [...l.map((x) => x), { cerrar: true }];
    filas.slice(this.desde, this.desde + FILAS).forEach((x, k) => {
      const y = 8 + k * 16, i = this.desde + k;
      if (i === this.cursor) this.escribir(g, '▶', 108, y, ROJO);
      if (x.cerrar) { this.escribir(g, this.modo === 'tienda' ? 'SALIR' : 'CERRAR MOCHILA', 118, y); return; }
      let n = this.nombreLista(x.id);
      const cabe = this.movDe(x.id) ? 96 : 76; // las MT no llevan cantidad que estorbe
      while (this.ancho(n) > cabe && n.length > 3) n = n.slice(0, -1);
      this.escribir(g, n, 118, y);
      const derecha = x.precio !== undefined && !(this.modo === 'tienda' && this.tienda?.vender) ? `${x.precio}$` : `×${x.n}`;
      if (x.precio !== undefined || !this.movDe(x.id)) this.escribir(g, derecha, 232, y, TINTA, 'derecha', x.precio !== undefined ? 'pequena' : 'normal');
    });
    if (this.desde > 0) this.escribir(g, '', 168, -4, ROJO);
    if (this.desde + FILAS < filas.length) this.escribir(g, '', 168, 100, ROJO);
    // abajo: la descripción o lo que contestó el servidor
    this.ventana(g, 0, 112, 240, 48);
    let t = this.mensaje;
    if (!t && this.modo === 'mochila' && !this.objetos) t = 'La mochila es de la historia: entra con tu cuenta. (De invitado tienes de todo en las peleas.)';
    if (!t && o && this.ticketPapu?.obj === o.id) t = `Evento de ${this.ticketPapu.nombre}. Canjea con el Jefe Papu en Cueva Granito.`;
    if (!t && o && this.esAmuleto(o.id)) t = this.amuletoQueda ? `Activo: le quedan ${minutos(this.amuletoQueda)} (shiny ×3). Usar otro suma 30 minutos.` : TEXTO_AMULETO;
    if (!t && o) t = this.info[o.id]?.d || this.nombreObj(o.id);
    if (!t && this.cursor >= l.length) t = this.modo === 'tienda' ? '¡Vuelve pronto!' : 'Cerrar la mochila.';
    if (!t && !l.length) t = 'No hay nada en este bolsillo.';
    if (this.modo === 'tienda' && this.tienda?.vender && o && !this.mensaje) t = `Te damos ${o.precio}$ por cada uno. Tienes ${o.n}.`;
    if (this.paso === 'pokemon') t = this.uso?.accion === 'dar' ? '¿A quién se lo das?' : this.movDe(this.uso?.id) ? `¿A quién le enseñas ${this.movDe(this.uso.id)}?` : '¿En cuál lo usas?';
    if (this.paso === 'cantidad') t = this.cant.tirar ? '¿Cuántos tiras?' : this.tienda?.vender ? '¿Cuántos vendes?' : `${this.nombreObj(this.cant.id)}: ¿cuántos quieres?`;
    this.renglones(t, 220).slice(0, 2).forEach((r, k) => this.escribir(g, r, 10, 120 + k * 16));
    // encima, lo que se está eligiendo
    if (this.paso === 'accion') this.pintarAcciones(g);
    if (this.paso === 'pokemon') this.pintarEquipo(g);
    if (this.paso === 'cantidad') this.pintarCantidad(g);
  }

  pintarAcciones(g) {
    const h = 16 + this.acciones.length * 16, x = 168, y = 112 - h;
    this.cajaAccion = [x, y];
    this.ventana(g, x, y, 72, h);
    this.acciones.forEach((a, k) => {
      if (k === this.accion) this.escribir(g, '▶', x + 6, y + 8 + k * 16, ROJO);
      this.escribir(g, a, x + 16, y + 8 + k * 16);
    });
  }

  // Tu equipo, para elegir a quién: nombre, nivel, PS y lo que lleva
  pintarEquipo(g) {
    const eq = this.equipo(), d = this.datos();
    this.ventana(g, 104, 0, 136, 112);
    eq.forEach((s, k) => {
      const y = 8 + k * 16, e = d?.especies?.[s.especie];
      if (k === this.quien) this.escribir(g, '▶', 108, y, ROJO);
      let n = texto(e?.n, 12) || '?';
      while (this.ancho(n) > 50 && n.length > 3) n = n.slice(0, -1);
      this.escribir(g, n, 118, y);
      let derecha = `Nv${s.nivel}`;
      if (this.uso?.accion === 'dar') derecha = s.objeto ? this.nombreObj(s.objeto).slice(0, 10) : '—';
      else if (Array.isArray(e?.b)) {
        const max = calcularStats(e.b, s.nivel, s.ivs, s.evs, s.naturaleza).ps;
        derecha = `${Number.isInteger(s.ps) ? s.ps : max}/${max}`;
      }
      this.escribir(g, derecha, 232, y + 2, s.ps === 0 ? ROJO : TINTA, 'derecha', 'pequena');
    });
  }

  pintarCantidad(g) {
    const c = this.cant, x = 136, y = 80;
    this.cajaCantidad = [x, y];
    this.ventana(g, x, y, 104, 32);
    this.escribir(g, `×${String(c.n).padStart(2, '0')}`, x + 10, y + 8);
    if (!c.tirar) this.escribir(g, `${c.n * c.precio}$`, x + 96, y + 8, TINTA, 'derecha');
    this.escribir(g, '', x + 2, y - 6, ROJO);
    this.escribir(g, '', x + 2, y + 18, ROJO);
  }
}
