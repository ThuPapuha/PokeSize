// El panel de admin (tecla K; el botón solo sale si el servidor dice que eres admin, ver servidor/admin.mjs):
// los jugadores conectados (ir con ellos, traerlos, curar, sacar), regalar objetos, dinero y POKéMON (también
// shiny), la probabilidad de los shiny y un aviso para todos. El servidor revisa todo otra vez; aquí solo se arma
// lo que se pide. Lo que llega se pone con textContent.
import { el, boton, iconoPk, marcaShiny } from './piezas.js';
import { limpiarNombre } from './reglas.js';

const MAX_JUGADORES = 60;
const MAX_AVISO = 120;
const REFRESCO_MS = 4000;
// Probabilidades para elegir rápido (1 de N); también se puede escribir otra
export const TASAS = [[4096, 'normal (como los juegos)'], [2048, 'el doble'], [1024, '×4'], [512, '×8'], [256, '×16'], [100, 'evento'], [10, 'fiesta'], [1, 'todos shiny']];
const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
// El botón que manda su formulario (boton() de piezas.js hace botones que no lo mandan)
const mandar = (t) => { const b = el('button', 'boton', t); b.type = 'submit'; return b; };
const texto = (v, max = 60) => (typeof v === 'string' ? v.slice(0, max) : '');

// "Pikachu (25)" -> 25; si no trae el número, el primero con ese nombre exacto
export function idDeTexto(valor, nombres) {
  const v = String(valor ?? '').trim();
  const m = /\((\d{1,4})\)\s*$/.exec(v);
  if (m) { const id = Number(m[1]); return nombres[id] ? id : 0; }
  const minus = v.toLocaleLowerCase('es');
  const i = nombres.findIndex((n) => n && n.toLocaleLowerCase('es') === minus);
  return i > 0 ? i : 0;
}

// Lo que manda el servidor, ya limpio
export function limpiarAdmin(m) {
  const jugadores = (Array.isArray(m?.jugadores) ? m.jugadores : []).slice(0, MAX_JUGADORES).map((o) => ({
    id: entero(o?.id, 1, 2 ** 31) ? o.id : 0, nombre: limpiarNombre(o?.nombre), cuenta: o?.cuenta === true, admin: o?.admin === true,
    region: texto(o?.region, 20), lugar: texto(o?.lugar, 40), mapa: texto(o?.mapa, 10), x: entero(o?.x, 0, 1024) ? o.x : 0, y: entero(o?.y, 0, 1024) ? o.y : 0,
    pelea: o?.pelea === true, historia: o?.historia === true, dinero: entero(o?.dinero, 0, 999999) ? o.dinero : null,
    amuleto: entero(o?.amuleto, 0, 240) ? o.amuleto : 0,
    equipo: (Array.isArray(o?.equipo) ? o.equipo : []).slice(0, 6).filter((s) => Array.isArray(s) && entero(s[0], 1, 4095) && entero(s[1], 1, 100))
      .map(([especie, nivel, shiny]) => ({ especie, nivel, shiny: shiny === 1 })),
  })).filter((o) => o.id && o.nombre);
  return {
    jugadores, tasaShiny: entero(m?.tasaShiny, 1, 65536) ? m.tasaShiny : 4096,
    prob: texto(m?.prob, 30), probAmuleto: texto(m?.probAmuleto, 30),
  };
}

export class PanelAdmin {
  // enviar(m); datos(): { especies, objetos } de menus.js (o null mientras cargan); yo(): tu id; nota(texto, error)
  constructor({ enviar, datos, yo, nota }) {
    Object.assign(this, { enviar, datos, yo, nota });
    this.estado = null;
    this.para = 0; // a quién van los regalos (0 = a ti)
    this.reloj = 0;
    this.confirmar = null; // a quién se va a sacar (hay que pulsar dos veces)
    this.partes = null;
  }

  abrir() {
    this.pedir();
    clearInterval(this.reloj);
    this.reloj = setInterval(() => this.pedir(), REFRESCO_MS);
  }

  cerrar() { clearInterval(this.reloj); this.reloj = 0; this.partes = null; }

  pedir(accion = 'ver', extra = {}) { this.enviar({ t: 'admin', accion, ...extra }); }

  // Llegó el estado (y quizá el resultado de lo último): solo se rehace lo que cambia, para no borrar lo que escribes
  recibir(m) {
    this.estado = limpiarAdmin(m);
    if (typeof m.texto === 'string' && m.texto) this.nota(texto(m.texto, 160), m.error === true);
    this.pintarJugadores();
    this.pintarPara();
    this.pintarTasa();
  }

  // ---------------------------------------------------------------- dibujo

  pintar(c) {
    const p = this.partes = {};
    c.append(el('p', 'ayuda', 'Solo los admins ven esto. Todo queda anotado en la consola del servidor.'));
    // jugadores conectados
    p.tituloJugadores = el('h3', 'titulo-seccion', 'Conectados');
    p.lista = el('ul', 'lista-gente lista-admin');
    c.append(p.tituloJugadores, p.lista);
    // regalos
    c.append(el('h3', 'titulo-seccion', 'Regalar'));
    const para = el('label', 'fila-admin');
    p.para = el('select');
    p.para.addEventListener('change', () => { this.para = Number(p.para.value) || 0; });
    para.append(el('span', 'rotulo', 'A'), p.para);
    c.append(para, this.formaObjeto(), this.formaDinero(), this.formaPokemon());
    // shiny
    c.append(el('h3', 'titulo-seccion', 'Shiny'));
    p.tasa = el('p', 'tasa-admin');
    c.append(p.tasa, this.formaTasa());
    // aviso
    c.append(el('h3', 'titulo-seccion', 'Aviso para todos'), this.formaAviso());
    this.pintarJugadores();
    this.pintarPara();
    this.pintarTasa();
  }

  pintarJugadores() {
    const p = this.partes;
    if (!p) return;
    const lista = this.estado?.jugadores ?? null;
    p.tituloJugadores.textContent = lista ? `Conectados (${lista.length})` : 'Conectados';
    if (!lista) { p.lista.replaceChildren(el('li', 'vacio', 'Cargando...')); return; }
    p.lista.replaceChildren(...lista.map((o) => this.filaJugador(o)));
  }

  filaJugador(o) {
    const yo = o.id === this.yo();
    const li = el('li', `conectado${yo ? ' yo' : ''}`);
    const quien = el('span', 'quien');
    const nombre = el('b', null, `${o.nombre}${yo ? ' (tú)' : ''}`);
    const datos = [o.cuenta ? (o.historia ? 'cuenta' : 'cuenta sin historia') : 'invitado', o.region, o.lugar && `${o.lugar} (${o.x}, ${o.y})`,
      o.dinero !== null ? `${o.dinero}$` : '', o.amuleto ? `amuleto ${o.amuleto} min` : '', o.pelea ? 'peleando' : '', o.admin ? 'admin' : ''].filter(Boolean);
    const equipo = el('span', 'equipo-admin');
    for (const s of o.equipo) {
      const pk = el('span', 'pk-admin');
      pk.append(iconoPk(s.especie, s.shiny));
      const brilla = marcaShiny(s);
      if (brilla) pk.append(brilla);
      pk.title = `Nv. ${s.nivel}${s.shiny ? ' (shiny)' : ''}`;
      equipo.append(pk);
    }
    quien.append(nombre, el('small', null, datos.join(' · ')), equipo);
    const acciones = el('span', 'acciones-admin');
    const accion = (t, a, clase = 'boton') => {
      const b = boton(t, () => this.pedir(a, { id: o.id }), clase);
      return b;
    };
    if (!yo) acciones.append(accion('Ir', 'ir'), accion('Traer', 'traer'));
    acciones.append(accion('Curar', 'curar'));
    if (!yo) {
      const sacar = boton(this.confirmar === o.id ? '¿Seguro?' : 'Sacar', () => {
        if (this.confirmar !== o.id) { this.confirmar = o.id; this.nota(`Pulsa «¿Seguro?» para sacar a ${o.nombre} del servidor.`); this.pintarJugadores(); return; }
        this.confirmar = null;
        this.pedir('expulsar', { id: o.id });
      }, 'secundario');
      acciones.append(sacar);
    }
    li.append(el('span', 'luz'), quien, acciones);
    return li;
  }

  pintarPara() {
    const p = this.partes;
    if (!p) return;
    const lista = this.estado?.jugadores ?? [];
    const yo = this.yo();
    if (this.para && !lista.some((o) => o.id === this.para)) this.para = 0;
    const opciones = [el('option', null, 'Ti')];
    opciones[0].value = '0';
    for (const o of lista) {
      if (o.id === yo) continue;
      const op = el('option', null, `${o.nombre}${o.historia ? '' : ' (sin mochila)'}`);
      op.value = String(o.id);
      opciones.push(op);
    }
    p.para.replaceChildren(...opciones);
    p.para.value = String(this.para);
  }

  pintarTasa() {
    const p = this.partes, e = this.estado;
    if (!p || !e) return;
    p.tasa.textContent = `Ahora sale shiny ${e.prob || `1 de ${e.tasaShiny}`}; con el Amuleto Iris activo, ${e.probAmuleto || '3 veces más'}.`;
    if (p.tasaElegida && document.activeElement !== p.tasaElegida) {
      p.tasaElegida.value = TASAS.some(([n]) => n === e.tasaShiny) ? String(e.tasaShiny) : '';
    }
  }

  // ---------------------------------------------------------------- formularios

  forma(clase, partes, alEnviar) {
    const f = el('form', `fila-admin ${clase}`);
    f.append(...partes);
    f.addEventListener('submit', (e) => { e.preventDefault(); alEnviar(); });
    return f;
  }

  campo(tipo, rotulo, { min, max, valor, lista, largo } = {}) {
    const i = el('input');
    i.type = tipo;
    i.autocomplete = 'off';
    i.setAttribute('aria-label', rotulo);
    if (min !== undefined) i.min = String(min);
    if (max !== undefined) i.max = String(max);
    if (valor !== undefined) i.value = String(valor);
    if (largo) i.maxLength = largo;
    if (lista) i.setAttribute('list', lista);
    i.placeholder = rotulo;
    return i;
  }

  // Las listas para escribir con sugerencias (una sola vez por página)
  listas() {
    const d = this.datos();
    if (!d || document.getElementById('admin-objetos')) return;
    const objetos = el('datalist');
    objetos.id = 'admin-objetos';
    d.objetos.forEach((o, id) => {
      const n = texto(o?.n, 30);
      if (!id || !n || /^\?+$/.test(n)) return;
      const op = el('option');
      op.value = `${n} (${id})`;
      objetos.append(op);
    });
    const especies = el('datalist');
    especies.id = 'admin-especies';
    d.especies.forEach((e, sp) => {
      const n = texto(e?.n, 30);
      if (!sp || !n || !e.sel) return;
      const op = el('option');
      op.value = `${n} (${sp})`;
      especies.append(op);
    });
    document.body.append(objetos, especies);
  }

  formaObjeto() {
    this.listas();
    const nombre = this.campo('text', 'Objeto (escribe y elige)', { lista: 'admin-objetos', largo: 40 });
    const n = this.campo('number', 'Cuántos', { min: 1, max: 99, valor: 1 });
    n.className = 'numero';
    const amuleto = boton('Amuleto Iris', () => {
      const d = this.datos(), id = d?.objetos.findIndex((o) => o?.en === 'Shiny Charm') ?? -1;
      if (id > 0) this.pedir('objeto', { ...this.destino(), obj: id, n: 1 });
    }, 'secundario');
    amuleto.title = 'Le da un Amuleto Iris (al usarlo: shiny ×3 durante 30 minutos)';
    return this.forma('forma-objeto', [nombre, n, mandar('Dar'), amuleto], () => {
      const d = this.datos();
      if (!d) return this.nota('Todavía cargan los objetos...', true);
      const id = idDeTexto(nombre.value, d.objetos.map((o) => texto(o?.n, 30)));
      if (!id) return this.nota('No encontré ese objeto: escríbelo y elige uno de la lista.', true);
      this.pedir('objeto', { ...this.destino(), obj: id, n: Number(n.value) || 1 });
    });
  }

  formaDinero() {
    const n = this.campo('number', 'Dinero (negativo para quitar)', { min: -999999, max: 999999 });
    return this.forma('forma-dinero', [n, mandar('Dar dinero')], () => {
      const v = Number(n.value);
      if (!Number.isInteger(v) || !v) return this.nota('Escribe una cantidad (sin decimales).', true);
      this.pedir('dinero', { ...this.destino(), n: v });
    });
  }

  formaPokemon() {
    const nombre = this.campo('text', 'POKéMON (escribe y elige)', { lista: 'admin-especies', largo: 40 });
    const nivel = this.campo('number', 'Nivel', { min: 1, max: 100, valor: 5 });
    nivel.className = 'numero';
    const shiny = el('input');
    shiny.type = 'checkbox';
    const etiqueta = el('label', 'marca-admin');
    etiqueta.append(shiny, el('span', null, 'Shiny'));
    return this.forma('forma-pokemon', [nombre, nivel, etiqueta, mandar('Dar')], () => {
      const d = this.datos();
      if (!d) return this.nota('Todavía cargan los POKéMON...', true);
      const sp = idDeTexto(nombre.value, d.especies.map((e) => (e?.sel ? texto(e.n, 30) : '')));
      if (!sp) return this.nota('No encontré ese POKéMON: escríbelo y elige uno de la lista.', true);
      this.pedir('pokemon', { ...this.destino(), especie: sp, nivel: Number(nivel.value) || 5, shiny: shiny.checked });
    });
  }

  formaTasa() {
    const elegir = el('select');
    elegir.setAttribute('aria-label', 'Probabilidad de shiny');
    for (const [n, que] of TASAS) {
      const op = el('option', null, `1 de ${n} · ${que}`);
      op.value = String(n);
      elegir.append(op);
    }
    const otra = el('option', null, 'otra...');
    otra.value = '';
    elegir.append(otra);
    const propia = this.campo('number', '1 de...', { min: 1, max: 65536 });
    propia.className = 'numero';
    propia.hidden = true;
    elegir.addEventListener('change', () => { propia.hidden = elegir.value !== ''; if (!propia.hidden) propia.focus(); });
    this.partes.tasaElegida = elegir;
    if (this.estado) elegir.value = TASAS.some(([n]) => n === this.estado.tasaShiny) ? String(this.estado.tasaShiny) : '';
    return this.forma('forma-tasa', [elegir, propia, mandar('Cambiar')], () => {
      const v = Number(elegir.value || propia.value);
      if (!Number.isInteger(v) || v < 1 || v > 65536) return this.nota('Elige o escribe un número de 1 a 65536.', true);
      this.pedir('shiny', { tasa: v });
    });
  }

  formaAviso() {
    const t = this.campo('text', 'Lo que dice el aviso', { largo: MAX_AVISO });
    return this.forma('forma-aviso', [t, mandar('Enviar a todos')], () => {
      if (!t.value.trim()) return this.nota('Escribe el aviso.', true);
      this.pedir('anuncio', { texto: t.value.slice(0, MAX_AVISO) });
      t.value = '';
    });
  }

  // { id } del jugador elegido (sin id = a ti)
  destino() { return this.para ? { id: this.para } : {}; }
}
