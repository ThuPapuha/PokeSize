// El marcador de una partida con sus reglas aparte (el SAFARI, el concurso de bichos, el FRENTE BATALLA...): cómo vas, y el tiempo que queda (ms) o el que llevas (cuenta).
//   servidor -> navegador   { t: 'marcador', titulo, lineas, ms?, cuenta? }; sin título se quita
import { el } from './piezas.js';

const reloj = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

export class Marcador {
  constructor(caja) { this.caja = caja; this.corre = 0; }

  recibir(m) {
    clearInterval(this.corre);
    const titulo = typeof m.titulo === 'string' ? m.titulo.slice(0, 40) : '', lineas = (Array.isArray(m.lineas) ? m.lineas : []).filter((t) => typeof t === 'string').slice(0, 6);
    this.caja.hidden = !titulo;
    this.caja.replaceChildren();
    if (!titulo) return;
    this.caja.append(el('strong', '', titulo));
    if (Number.isFinite(m.ms)) {
      const hasta = Date.now() + m.ms, t = el('span', 'tiempo'), poner = () => {
        const queda = Math.max(0, hasta - Date.now());
        t.textContent = reloj(queda);
        t.classList.toggle('poco', queda < 60000);
        if (!queda) clearInterval(this.corre);
      };
      poner();
      this.corre = setInterval(poner, 500);
      this.caja.append(t);
    }
    if (Number.isFinite(m.cuenta)) {
      const desde = Date.now() - m.cuenta, t = el('span', 'tiempo'), poner = () => { t.textContent = reloj(Math.max(0, Date.now() - desde)); };
      poner();
      this.corre = setInterval(poner, 500);
      this.caja.append(t);
    }
    this.caja.append(...lineas.map((l) => el('span', '', l.slice(0, 60))));
  }
}
