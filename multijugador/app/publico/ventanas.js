// Una pila por pantalla. El estado pertenece a la ventana, aunque cambie su contenido.
const CLAVE = 'quetzal-ventanas-v1';
export function limitar(x, y, w, h, ancho, alto) {
  const margen = 4;
  const eje = (n, max) => Math.max(0, Math.min(Math.max(margen, Math.round(n)), max - margen));
  return { x: eje(x, ancho - w), y: eje(y, alto - h) };
}

export const escribiendo = (el) => el?.matches?.('input,select,textarea,[contenteditable="true"]');

export class Ventanas {
  constructor(raiz) {
    this.raiz = raiz;
    this.orden = [];
    this.posiciones = {};
    try {
      const guardado = JSON.parse(localStorage.getItem(CLAVE));
      if (guardado && typeof guardado === 'object') this.posiciones = guardado;
    } catch { /* sin almacenamiento */ }
    this.medidas = new ResizeObserver(entries => {
      for (const {target} of entries) {
        if (target === raiz) this.orden.forEach(v => this.ajustar(v));
        else this.ajustar(target);
      }
    });
    this.medidas.observe(raiz);
    raiz.addEventListener('pointerdown', e => this.pulsar(e), true);
    raiz.addEventListener('pointermove', e => this.mover(e));
    for (const tipo of ['pointerup','pointercancel','lostpointercapture']) {
      raiz.addEventListener(tipo, e => this.soltar(e));
    }
    raiz.addEventListener('focusin', e => {
      const v = e.target.closest('[data-ventana]');
      if (v) this.frente(v);
    });
    raiz.addEventListener('click', e => {
      const b = e.target.closest('.plegar-ventana');
      if (b) this.plegar(b.closest('[data-ventana]'));
    });
  }

  registrar(v, id) {
    v.dataset.ventana = id;
    this.orden.push(v);
    this.medidas.observe(v);
    if (id === 'historia' && this.posiciones.minimizada === true) this.plegar(v, true);
    this.capas();
  }

  get activa() {
    return this.orden.findLast(v => !v.hidden && !v.hasAttribute('data-mini'));
  }

  capas() {
    this.orden.forEach((v,i) => { v.style.zIndex = 13 + i; });
  }

  frente(v) {
    this.foco = v;
    const i = this.orden.indexOf(v);
    if (i < 0 || i === this.orden.length-1) return;
    this.orden.splice(i,1);
    this.orden.push(v);
    this.capas();
  }

  mostrar(v) {
    v.hidden = false;
    this.plegar(v, false);
    // Escalona los paneles que se abren en la misma esquina.
    if (!v.style.left && v.classList.contains('panel-mmo') && !v.classList.contains('centro')) {
      const otros = this.orden.filter(o => o !== v && !o.hidden && o.matches('.panel-mmo:not([data-mini])'));
      if (otros.length) {
        const salto = Math.min(otros.length, 5) * 34;
        this.colocar(v, v.offsetLeft - salto, v.offsetTop - salto);
      }
    }
  }

  guardar() {
    try { localStorage.setItem(CLAVE, JSON.stringify(this.posiciones)); } catch { /* solo esta sesión */ }
  }

  plegar(v, mini = !v.hasAttribute('data-mini')) {
    if (mini && v.hasAttribute('data-en-juego')) return;
    if (!mini) v.removeAttribute('data-apartada');
    v.toggleAttribute('data-mini', mini);
    const boton = v.querySelector('.plegar-ventana');
    if (boton) {
      const accion = mini ? 'Restaurar' : 'Minimizar';
      boton.title = accion + ' ' + v.getAttribute('aria-label') + (v.dataset.ventana === 'historia' ? ' (Q)' : '');
      boton.setAttribute('aria-label', boton.title);
      boton.setAttribute('aria-expanded', String(!mini));
      boton.blur();
    }
    if (v.dataset.ventana === 'historia') {
      this.posiciones.minimizada = mini;
      this.guardar();
    }
    if (!v.hidden) this.frente(v);
    this.ajustar(v);
  }

  colocar(v,x,y) {
    const p = limitar(x,y,v.offsetWidth,v.offsetHeight,this.raiz.clientWidth,this.raiz.clientHeight);
    Object.assign(v.style, { margin: '0', right: 'auto', bottom: 'auto', left: p.x+'px', top: p.y+'px' });
  }

  ajustar(v) {
    if (v.hidden || this.arrastre?.v === v || !v.offsetWidth) return;
    const p = this.posiciones[v.dataset.ventana];
    if (Number.isFinite(p?.x) && Number.isFinite(p?.y)) this.colocar(v,p.x,p.y);
    else if (v.style.left) this.colocar(v,v.offsetLeft,v.offsetTop);
  }

  pulsar(e) {
    if (e.button !== 0 || !e.isPrimary) return;
    const v = e.target.closest('[data-ventana]');
    if (!v) { this.foco = null; return; }
    this.frente(v);
    if (!e.target.closest('.barra-ventana, .ventana-combate > .cabeza') || e.target.closest('button,input,select,a')) return;
    e.preventDefault();
    document.activeElement?.blur();
    this.arrastre = { v, id: e.pointerId, dx: e.clientX - v.offsetLeft, dy: e.clientY - v.offsetTop };
    v.setPointerCapture(e.pointerId);
    v.setAttribute('data-arrastre','');
  }

  mover(e) {
    const a = this.arrastre;
    if (a?.id !== e.pointerId) return;
    this.colocar(a.v, e.clientX - a.dx, e.clientY - a.dy);
    a.movida = true;
  }

  soltar(e) {
    const a = this.arrastre;
    if (a?.id !== e.pointerId) return;
    this.arrastre = null;
    const v = a.v;
    v.removeAttribute('data-arrastre');
    if (a.movida && !v.hidden) {
      this.posiciones[v.dataset.ventana] = { x:v.offsetLeft, y:v.offsetTop };
      this.guardar();
    }
    this.ajustar(v);
  }
}

export function botonPlegar(titulo) {
  const b = document.createElement('button');
  b.className = 'x plegar-ventana';
  b.type = 'button';
  b.title = 'Minimizar ' + titulo;
  b.setAttribute('aria-label', b.title);
  b.setAttribute('aria-expanded', 'true');
  return b;
}
