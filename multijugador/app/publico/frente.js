// La ventana del FRENTE BATALLA y las TIENDAS DE BATALLA: con quién entras (o los que te prestan), el trueque de la FÁBRICA, el
// cuadro de la CÚPULA, la BOLSA PIRÁMIDE, el canje de PUNTOS de BATALLA y los récords. Lo decide todo el servidor (servidor/partidas/frente.mjs).
import { el, boton, iconoPk, iconoObjeto } from './piezas.js';

const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const corto = (t, n = 60) => (typeof t === 'string' ? t.slice(0, n) : '');
const lista = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []).filter((x) => x && typeof x === 'object');
const RONDAS = ['1.ª ronda', '2.ª ronda', 'semifinal', 'final'];

export class PanelFrente {
  constructor({ enviar, sonido, repintar }) { Object.assign(this, { enviar, sonido, repintar, m: null, elegidos: [], nota: '', mal: false }); }

  // true: abrir la ventana; false: cerrarla; null: solo repintar
  recibir(m) {
    if (!m.modo) {
      if (typeof m.nota !== 'string' || m.n !== this.m?.n) { this.m = null; return false; }
      Object.assign(this, { nota: corto(m.nota, 200), mal: true });
      return null;
    }
    const n = entero(m.n, 1, 1e12) ? m.n : 0, mismo = this.m?.modo === m.modo && m.modo === 'canje';
    if (m.modo === 'elegir') {
      this.m = {
        modo: 'elegir', n, titulo: corto(m.titulo), texto: (Array.isArray(m.texto) ? m.texto : []).map((t) => corto(t, 400)).filter(Boolean).slice(0, 4), ok: corto(m.ok, 24) || 'Aceptar', no: corto(m.no, 24) || 'Salir',
        cuadro: lista(m.cuadro, 16).map((q) => ({ n: corto(q.n, 40), yo: q.yo === true, as: q.as === true, cae: entero(q.cae, 0, 3) ? q.cae : -1 })),
        grupos: lista(m.grupos, 3).map((g) => ({
          titulo: corto(g.titulo, 80), elige: entero(g.elige, 0, 6) ? g.elige : 0,
          lista: lista(g.lista, 12).map((p) => ({
            sp: entero(p.sp, 1, 4095) ? p.sp : 0, n: corto(p.n, 30), nv: entero(p.nv, 1, 100) ? p.nv : 1, det: corto(p.det, 24), shiny: p.shiny === true, obj: entero(p.obj, 1, 4095) ? p.obj : 0, objN: corto(p.objN, 24), nat: corto(p.nat, 16),
            movs: (Array.isArray(p.movs) ? p.movs : []).map((t) => corto(t, 24)).slice(0, 4), no: corto(p.no, 40),
          })),
        })),
      };
      this.elegidos = this.m.grupos.map(() => []);
    } else if (m.modo === 'canje') {
      this.m = { modo: 'canje', n, pb: entero(m.pb, 0, 9999) ? m.pb : 0, lista: lista(m.lista, 60).filter((o) => entero(o.obj, 1, 4095) && entero(o.v, 0, 9999)).map((o) => ({ obj: o.obj, n: corto(o.n, 30), v: o.v, hay: entero(o.hay, 0, 9999) ? o.hay : 0 })) };
    } else if (m.modo === 'records') {
      this.m = {
        modo: 'records', n, pb: entero(m.pb, 0, 9999) ? m.pb : 0, titulo: corto(m.titulo), simbolos: lista(m.simbolos, 7).map((s) => ({ n: corto(s.n, 20), v: entero(s.v, 0, 2) ? s.v : 0 })),
        tablas: lista(m.tablas, 24).map((t) => ({ titulo: corto(t.titulo), nivel: corto(t.nivel, 20), yo: entero(t.yo, 0, 9999) ? t.yo : 0, yoT: corto(t.yoT, 8), filas: lista(t.filas, 5).map((f) => ({ n: corto(f.n, 24), t: corto(f.t, 8), m: entero(f.m, 0, 9999) ? f.m : 0 })) })),
      };
    } else return null;
    Object.assign(this, { nota: corto(m.nota, 200), mal: m.mal === true });
    if (this.nota && !this.mal) this.sonido?.efecto('tienda');
    return mismo ? null : true;
  }

  pintar(c) {
    if (!this.m) return;
    c.classList.add('panel-frente');
    this[{ elegir: 'pintarElegir', canje: 'pintarCanje', records: 'pintarRecords' }[this.m.modo]](c);
  }

  aviso(texto) {
    const p = el('p', `nota nota-base${this.mal ? ' mal' : ''}`, this.nota || texto);
    p.setAttribute('role', 'status');
    return p;
  }

  // ------------------------------------------------------------ elegir

  pintarElegir(c) {
    const { m } = this;
    if (m.titulo) c.append(el('p', 'saldo-fichas', m.titulo));
    for (const t of m.texto) c.append(el('p', 'nota', t));
    if (m.cuadro.length) c.append(this.cuadro(m.cuadro));
    const caja = el('div', `grupos-frente${m.grupos.length > 1 ? ' dos' : ''}`);
    for (const [k, g] of m.grupos.entries()) {
      const s = el('section', 'grupo-frente'), ul = el('ul', 'lista-frente');
      s.append(el('h3', null, g.titulo));
      for (const [i, p] of g.lista.entries()) ul.append(this.ficha(p, g, k, i));
      s.append(ul);
      caja.append(s);
    }
    const listo = m.grupos.every((g, k) => this.elegidos[k].length === g.elige), pie = el('div', 'pie-base');
    const ok = boton(m.ok, () => this.enviar({ t: 'frente', n: m.n, elige: this.elegidos }), 'boton primario');
    ok.disabled = !listo;
    pie.append(ok, boton(m.no, () => this.enviar({ t: 'frente', n: m.n, no: true })));
    c.append(caja, this.aviso(''), pie);
  }

  ficha(p, g, k, i) {
    const li = el('li'), puesto = this.elegidos[k].indexOf(i), cosa = !p.sp && p.obj, b = g.elige ? boton('', () => this.tocar(g, k, i), 'ficha-frente') : el('div', 'ficha-frente'), quien = el('div', 'quien');
    const nombre = el('b', null, p.n);
    if (p.shiny) nombre.append(el('span', 'shiny-frente', ' ★'));
    quien.append(nombre, el('small', null, cosa ? p.det : [`Nv. ${p.nv}`, p.nat, p.det].filter(Boolean).join(' · ')));
    if (p.obj && !cosa) { const o = el('small', 'objeto-frente'); o.append(iconoObjeto(p.obj), p.objN); quien.append(o); }
    if (p.movs.length) quien.append(el('small', 'movs-frente', p.movs.join(' · ')));
    if (p.no) quien.append(el('small', 'mal', p.no));
    b.append(cosa ? iconoObjeto(p.obj) : iconoPk(p.sp, p.shiny), quien);
    if (g.elige) {
      b.disabled = Boolean(p.no);
      b.setAttribute('aria-pressed', String(puesto >= 0));
      if (puesto >= 0) b.append(el('span', 'puesto-frente', g.elige > 1 ? String(puesto + 1) : '✓'));
    }
    li.append(b);
    return li;
  }

  tocar(g, k, i) {
    const l = this.elegidos[k], ya = l.indexOf(i);
    Object.assign(this, { nota: '', mal: false });
    if (ya >= 0) l.splice(ya, 1); else if (g.elige === 1) l.splice(0, 1, i); else if (l.length < g.elige) l.push(i); else { this.sonido?.efecto('choque'); return; }
    this.sonido?.efecto('seleccion');
    this.repintar();
  }

  // El cuadro de la CÚPULA: de dos en dos, como se enfrentan en la primera ronda
  cuadro(gente) {
    const d = el('details', 'cuadro-cupula'), ol = el('ol');
    d.append(el('summary', null, 'Ver el cuadro del torneo'));
    for (const q of gente) {
      const li = el('li', [q.yo ? 'yo' : '', q.as ? 'as' : '', q.cae >= 0 ? 'fuera' : ''].filter(Boolean).join(' '), q.n);
      if (q.cae >= 0) li.append(el('small', null, ` cayó en ${RONDAS[q.cae]}`));
      ol.append(li);
    }
    d.append(ol);
    return d;
  }

  // ------------------------------------------------------------ el canje y los récords

  pintarCanje(c) {
    const { m } = this, ul = el('ul', 'lista-gente lista-deco');
    c.append(el('p', 'saldo-fichas', `PUNTOS de BATALLA: ${m.pb}`), this.aviso('Se ganan completando desafíos en el FRENTE BATALLA.'));
    for (const [k, o] of m.lista.entries()) {
      const li = el('li'), quien = el('div', 'quien'), b = boton('Canjear', () => this.enviar({ t: 'frente', n: m.n, compra: k }));
      quien.append(el('b', null, o.n), el('small', null, `${o.v} PB${o.hay ? ` · tienes ${o.hay}` : ''}`));
      b.disabled = o.v > m.pb;
      b.setAttribute('aria-label', `Canjear ${o.v} PUNTOS de BATALLA por ${o.n}`);
      li.append(iconoObjeto(o.obj), quien, b);
      ul.append(li);
    }
    c.append(ul);
  }

  pintarRecords(c) {
    const { m } = this, s = el('ul', 'simbolos-frente');
    if (m.titulo) c.append(el('p', 'saldo-fichas', m.titulo));
    else c.append(el('p', 'saldo-fichas', `PUNTOS de BATALLA: ${m.pb}`), el('h3', null, 'Tus SÍMBOLOS'));
    for (const q of m.simbolos) s.append(el('li', ['', 'plata', 'oro'][q.v], `${q.n}${q.v ? ` · ${['', 'plata', 'oro'][q.v]}` : ''}`));
    if (m.simbolos.length) c.append(s);
    c.append(el('h3', null, 'Los mejores'));
    if (!m.tablas.length) c.append(el('p', 'nota', 'Todavía nadie tiene un récord. ¡Sé la primera persona!'));
    const caja = el('div', 'records-frente');
    for (const t of m.tablas) {
      const d = el('section'), ol = el('ol');
      d.append(el('b', null, t.titulo), el('small', null, t.nivel));
      for (const f of t.filas) { const li = el('li', null, f.n); li.append(el('span', 'dato', f.t || String(f.m))); ol.append(li); }
      d.append(ol);
      if (t.yo || t.yoT) d.append(el('small', null, `Tu récord: ${t.yoT || t.yo}`));
      caja.append(d);
    }
    c.append(caja);
  }
}
