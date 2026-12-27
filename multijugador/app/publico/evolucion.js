// La ventana de la evolución: tu Pokémon quiere evolucionar y decides (Z que evolucione, X cancelarla), como en el juego
// con el botón B. También se ve aquí cuando se abre un HUEVO. Las que llegan juntas (varios subieron de nivel) se preguntan de una en una.
import { el, boton, dibujoPk, iconoObjeto } from './piezas.js';

const HUEVO = 889; // Huevo Misterioso (el icono)
const CAMBIO_MS = 1900; // lo que tarda en cambiar de forma (la animación está en estilo.css)
const especie = (v) => Number.isInteger(v) && v > 0 && v < 4096;
const nombre = (v) => (typeof v === 'string' ? v.slice(0, 24) : '');

export class PantallaEvolucion {
  constructor({ raiz, enviar, sonido }) {
    Object.assign(this, { raiz, enviar, sonido, cola: [], actual: null, reloj: 0 });
  }

  get abierta() { return this.actual !== null; }

  recibir(m) {
    if (m.t === 'huevo') { if (especie(m.a)) this.cola.push({ huevo: true, a: m.a, shiny: m.shiny === true, nuevo: nombre(m.nuevo), caja: m.caja === true }); return; }
    if (!Number.isInteger(m.clave) || !especie(m.de) || !especie(m.a)) return;
    const o = { clave: m.clave, de: m.de, a: m.a, shiny: m.shiny === true, nombre: nombre(m.nombre), nuevo: nombre(m.nuevo) };
    if (m.t === 'evolucion') this.cola.push(o);
    else if (this.actual?.clave === o.clave) this.cambiar(o);
  }

  // Cuando no hay nada más en pantalla (lo mira juego.js en cada cuadro)
  siguiente() {
    if (this.actual || !this.cola.length) return;
    const o = this.cola.shift();
    if (o.huevo) this.abrir(o); else this.preguntar(o);
  }

  // Se abre un HUEVO de la GUARDERÍA: tiembla y sale la cría
  abrir(o) {
    this.actual = { ...o, fase: 'cambia' };
    this.pintar(null, ['¿Eh?'], []);
    this.raiz.classList.add('cambiando');
    this.reloj = setTimeout(() => {
      this.raiz.classList.remove('cambiando');
      this.actual.fase = 'fin';
      this.sonido.efecto('evolucion');
      this.pintar(o.a, [`¡El HUEVO se abrió! ¡Es ${o.nuevo.toUpperCase()}!`, ...(o.caja ? ['Tu equipo está lleno: está en tu caja.'] : [])], [boton('Seguir (Z)', () => this.cerrar())]);
    }, CAMBIO_MS);
  }

  preguntar(o) {
    this.actual = { ...o, fase: 'pregunta' };
    this.pintar(o.de, [`¡Anda! ¡${o.nombre.toUpperCase()} está evolucionando!`], [
      boton('¡Que evolucione! (Z)', () => this.responder(true)),
      boton('Cancelar evolución (X)', () => this.responder(false)),
    ]);
    this.sonido.efecto('ventana');
  }

  responder(si) {
    const o = this.actual;
    if (o?.fase !== 'pregunta') return;
    this.enviar({ t: 'evolucionar', clave: o.clave, si });
    if (si) {
      o.fase = 'espera';
      for (const b of this.raiz.querySelectorAll('button')) b.disabled = true;
      this.reloj = setTimeout(() => this.cerrar(), 5000); // el servidor no la aceptó (ya dijo por qué)
      return;
    }
    o.fase = 'fin';
    this.sonido.efecto('seleccion');
    this.pintar(o.de, [`¿Eh? ¡La evolución de ${o.nombre.toUpperCase()} se detuvo!`, 'Se te volverá a preguntar cuando suba otro nivel.'], [boton('Seguir (Z)', () => this.cerrar())]);
  }

  cambiar(o) {
    clearTimeout(this.reloj);
    this.actual.fase = 'cambia';
    this.pintar(o.de, ['…'], []);
    this.raiz.classList.add('cambiando');
    this.reloj = setTimeout(() => {
      this.raiz.classList.remove('cambiando');
      this.actual.fase = 'fin';
      this.sonido.efecto('evolucion');
      this.pintar(o.a, [`¡Enhorabuena! ¡Tu ${o.nombre.toUpperCase()} evolucionó a ${o.nuevo.toUpperCase()}!`], [boton('Seguir (Z)', () => this.cerrar())]);
    }, CAMBIO_MS);
  }

  pintar(sp, textos, botones) {
    const o = this.actual, caja = el('div', 'forma-evolucion');
    caja.append(sp ? dibujoPk(sp, 'dibujo-pk', o.shiny) : iconoObjeto(HUEVO, 'dibujo-pk'));
    this.raiz.replaceChildren(caja, ...textos.map((t) => el('p', null, t)), ...botones);
    this.raiz.hidden = false;
    botones[0]?.focus();
  }

  // true si la tecla era suya (mientras está abierta, todas)
  tecla(e) {
    if (!this.actual) return false;
    const fase = this.actual.fase, a = ['KeyZ', 'Space', 'Enter', 'NumpadEnter'].includes(e.code), b = ['KeyX', 'Escape', 'Backspace'].includes(e.code);
    if (e.repeat || !(a || b)) return true;
    if (fase === 'pregunta') this.responder(a);
    else if (fase === 'fin') this.cerrar();
    return true;
  }

  cerrar() {
    clearTimeout(this.reloj);
    this.actual = null;
    this.raiz.classList.remove('cambiando');
    this.raiz.hidden = true;
    this.raiz.replaceChildren();
  }

  // Al salir del juego: lo que quedó sin contestar
  vaciar() { this.cola = []; this.cerrar(); }
}
