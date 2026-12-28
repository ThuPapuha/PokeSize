// El COMERCIO (tecla C): un tablón en medio de la pantalla donde se publican ofertas entre cuentas. Lo que das:
// hasta 3 Pokémon de tu equipo o tu caja, hasta 4 objetos de tu mochila y dinero del juego; lo que pides: Pokémon
// (especie y nivel mínimo), objetos y dinero. Lo revisa y lo hace todo el servidor (servidor/mercado.mjs); aquí solo
// se enseña y se pide. También están aquí la TIENDA de 5 Pokémon y el GTS (servidor/tiendaPk.mjs). Todo se arma con nodos y textContent; los valores que cambian van con style.setProperty.
import { el, boton, iconoPk, iconoObjeto, dibujoPk, tiposDe, marcaShiny, nombrePk } from './piezas.js';
import { botonFicha } from './fichas.js';
import { describirNaturaleza } from './crecimiento.js';

const MAX_PK = 3, MAX_OBJ = 4, MAX_DINERO = 999999, MAX_CANT = 999;
const BOLSILLO_CLAVE = 11, BOLSILLO_MT = 100;
const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const texto = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
export const dinero = (n) => `${(entero(n, 0, MAX_DINERO) ? n : 0).toLocaleString('es-MX')}$`;

// "hace 5 min", "hace 2 h", "hace 3 días"
export function haceCuanto(fecha, ahora = Date.now()) {
  const s = Math.max(0, Math.floor((ahora - fecha) / 1000));
  if (s < 60) return 'hace un momento';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  return `hace ${d} día${d === 1 ? '' : 's'}`;
}

// "4 h 59 min", "12 min", "menos de un minuto"
export function cuantoFalta(ms) {
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'menos de un minuto';
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
}

// Lo que te falta para aceptar una oferta (textos), según lo tuyo: { equipo, caja, mochila: [[id, n]], dinero }
export function teFalta(oferta, tuyo, numDe, nombreEsp, nombreObj) {
  if (!tuyo) return ['tu equipo de la historia'];
  const falta = [];
  const todos = [...tuyo.equipo, ...tuyo.caja];
  const usados = new Set();
  for (const p of oferta.pide.pk) {
    const i = todos.findIndex((s, k) => !usados.has(k) && numDe(s.especie) === numDe(p.sp) && s.nivel >= p.nv);
    if (i < 0) falta.push(`${nombreEsp(p.sp)}${p.nv > 1 ? ` Nv.${p.nv}+` : ''}`); else usados.add(i);
  }
  const mochila = new Map(tuyo.mochila);
  for (const [id, n] of oferta.pide.obj) if ((mochila.get(id) ?? 0) < n) falta.push(`${n} × ${nombreObj(id)}`);
  if (tuyo.dinero < oferta.pide.dinero) falta.push(dinero(oferta.pide.dinero));
  return falta;
}

// El mensaje 'mercado' del servidor, revisado
export function limpiarMercado(m) {
  const set = (s) => (s && typeof s === 'object' && entero(s.especie, 1, 4095) && entero(s.nivel, 1, 100) ? s : null);
  const espera = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(v, 864e5)) : 0);
  const objs = (l) => (Array.isArray(l) ? l : []).filter((p) => Array.isArray(p) && entero(p[0], 1, 4095) && entero(p[1], 1, MAX_CANT)).slice(0, 400);
  const lado = (x, pide) => ({
    pk: (Array.isArray(x?.pk) ? x.pk : []).slice(0, MAX_PK).map((p) => (pide ? (entero(p?.sp, 1, 4095) ? { sp: p.sp, nv: entero(p.nv, 1, 100) ? p.nv : 1 } : null) : set(p))).filter(Boolean),
    obj: objs(x?.obj).slice(0, MAX_OBJ),
    dinero: entero(x?.dinero, 0, MAX_DINERO) ? x.dinero : 0,
  });
  const r = {
    abierto: m.abierto === true, activo: m.activo === true, medallas: entero(m.medallas, 0, 99) ? m.medallas : 0,
    necesita: entero(m.necesita, 1, 8) ? m.necesita : 1, limite: entero(m.limite, 1, 99) ? m.limite : 6,
    ofertas: (Array.isArray(m.ofertas) ? m.ofertas : []).slice(0, 1000).map((o) => ({
      id: typeof o?.id === 'string' ? o.id.slice(0, 16) : '', nombre: texto(o?.nombre, 20) || '?', fecha: Number.isFinite(o?.fecha) ? o.fecha : 0,
      da: lado(o?.da, false), pide: lado(o?.pide, true), mia: o?.mia === true,
    })).filter((o) => o.id),
    entregas: entero(m.entregas, 0, 9999) ? m.entregas : 0,
    historial: (Array.isArray(m.historial) ? m.historial : []).slice(0, 30).map((h) => ({ texto: texto(h?.texto, 200), fecha: Number.isFinite(h?.fecha) ? h.fecha : 0 })),
    tuyo: null,
    tienda: {
      lote: Number.isFinite(m.tienda?.lote) ? m.tienda.lote : 0, faltan: espera(m.tienda?.faltan),
      lista: (Array.isArray(m.tienda?.lista) ? m.tienda.lista : []).slice(0, 12).map((x) => ({ set: set(x?.set), precio: entero(x?.precio, 1, MAX_DINERO) ? x.precio : MAX_DINERO, vendido: texto(x?.vendido, 20) })).filter((x) => x.set),
    },
    gts: { faltan: espera(m.gts?.faltan), dio: set(m.gts?.dio), recibio: set(m.gts?.recibio) },
    llego: Date.now(),
  };
  if (m.tuyo && typeof m.tuyo === 'object') {
    r.tuyo = {
      equipo: (Array.isArray(m.tuyo.equipo) ? m.tuyo.equipo : []).slice(0, 6).map(set).filter(Boolean),
      caja: (Array.isArray(m.tuyo.caja) ? m.tuyo.caja : []).slice(0, 200).map(set).filter(Boolean),
      mochila: objs(m.tuyo.mochila), dinero: entero(m.tuyo.dinero, 0, MAX_DINERO) ? m.tuyo.dinero : 0,
    };
  }
  return r;
}

export class PanelMercado {
  // enviar(msg); sonido; datos(): { especies, habilidades, objetos } de los menús (o null); repintar(); nota(texto, error)
  constructor({ enviar, sonido, datos, repintar, nota }) {
    Object.assign(this, { enviar, sonido, datos, repintar, nota });
    this.estado = null;
    this.pestana = 'ofertas';
    this.filtro = { buscar: '', da: 'todo', puedo: false };
    this.borrador = this.nuevoBorrador();
    this.aceptando = null; // { oferta, elegidos: [{ de, i } | null] }
    this.seguro = ''; // lo que falta confirmar en la tienda o el GTS
    this.paraGts = null; // { de, i, sp, nv }: el que vas a dar
    this.reloj = 0;
    this.extra = null; // { movs, info } (nombres de movimientos y bolsillos de los objetos)
  }

  nuevoBorrador() { return { pk: [], obj: new Map(), dinero: 0, pidePk: [], pideObj: [], pideDinero: 0 }; }

  abrir() {
    this.enviar({ t: 'mercado' });
    if (!this.extra) {
      const json = (u) => fetch(u).then((r) => (r.ok ? r.json() : [])).catch(() => []);
      Promise.all([json('/datos/combate/movimientos.json'), json('/datos/combate/objetos-info.json')]).then(([movs, info]) => {
        this.extra = { movs: Array.isArray(movs) ? movs : [], info: Array.isArray(info) ? info : [] };
        this.repintar();
      });
    }
  }

  cerrar() { this.enviar({ t: 'mercado_cerrar' }); this.aceptando = null; this.seguro = ''; clearTimeout(this.reloj); }

  // Llegó el estado del servidor. Si estás armando una oferta no se borra lo que escribías: solo se ajusta.
  recibir(m) {
    const repintar = this.pestana !== 'publicar' || this.publicando || !this.estado;
    this.publicando = false;
    this.estado = limpiarMercado(m);
    if (this.aceptando && !this.estado.ofertas.some((o) => o.id === this.aceptando.oferta.id)) this.aceptando = null;
    this.ajustarBorrador();
    this.seguro = '';
    const p = this.paraGts, s = p && this.estado.tuyo?.[p.de][p.i];
    if (!s || s.especie !== p.sp || s.nivel !== p.nv) this.paraGts = null;
    return repintar;
  }

  // ---------------------------------------------------------------- nombres

  especie(sp) { return this.datos()?.especies?.[sp] ?? null; }
  nombreEsp(sp) { return texto(this.especie(sp)?.n, 24) || '???'; }
  numDe(sp) { return this.especie(sp)?.num ?? -sp; }
  nombreObj(id) { return texto(this.datos()?.objetos?.[id]?.n, 24) || '???'; }
  nombreMov(id) { return texto(this.extra?.movs?.[id]?.n, 24) || ''; }
  nombreHab(e, i) { const h = e?.h?.[i] ?? e?.h?.[0]; return texto(this.datos()?.habilidades?.[h]?.n, 24); }
  comerciable(id) {
    const b = this.extra?.info?.[id]?.b;
    const o = this.datos()?.objetos?.[id];
    return Boolean(o?.n) && !/^\?+$/.test(o.en ?? '') && b !== BOLSILLO_CLAVE && b !== BOLSILLO_MT;
  }

  // ---------------------------------------------------------------- pintar

  pintar(c) {
    const e = this.estado;
    const raiz = el('div', 'mercado');
    c.append(raiz);
    if (!e) { raiz.append(el('p', 'cargando-mercado', 'Abriendo el comercio...')); return; }
    if (!e.abierto) { raiz.append(this.candado(e)); return; }
    raiz.append(this.cabeza(e));
    if (e.entregas) {
      const aviso = el('div', 'por-recoger');
      aviso.append(el('span', null, `Tienes ${e.entregas} cosa(s) por recoger (no te cupieron).`),
        boton('Recoger', () => { this.sonido?.efecto?.('seleccion'); this.enviar({ t: 'mercado_recoger' }); }, 'boton chico'));
      raiz.append(aviso);
    }
    if (!e.activo) raiz.append(el('p', 'aviso-mercado', 'Puedes mirar, pero el comercio usa tu equipo, tu caja y tu mochila de la historia: entra a tu región con tu cuenta para comerciar.'));
    const cuerpo = el('div', 'cuerpo-mercado');
    raiz.append(cuerpo);
    clearTimeout(this.reloj);
    if (this.aceptando) { this.pintarAceptar(cuerpo); return; }
    this[`pintar_${this.pestana}`](cuerpo);
  }

  candado(e) {
    const caja = el('div', 'candado-mercado');
    const icono = el('div', 'candado');
    icono.setAttribute('aria-hidden', 'true');
    const pista = el('div', 'pista-medallas');
    for (let i = 0; i < e.necesita; i++) pista.append(el('span', `medalla-pista${i < e.medallas ? ' ganada' : ''}`));
    caja.append(icono, el('h3', 'titulo-candado', 'El comercio está cerrado'),
      el('p', null, `Se abre con la ${e.necesita}.ª medalla de cualquier región y, desde ese momento, queda abierto para siempre.`),
      pista, el('p', 'suave', `Llevas ${Math.min(e.medallas, e.necesita)} de ${e.necesita} en tu mejor región.`),
      el('p', 'suave', 'Ahí podrás publicar Pokémon, objetos o dinero del juego y pedir lo que buscas a cambio.'));
    return caja;
  }

  cabeza(e) {
    const cab = el('div', 'cabeza-mercado');
    const pestanas = el('div', 'pestanas-mercado');
    pestanas.setAttribute('role', 'tablist');
    const mias = e.ofertas.filter((o) => o.mia).length;
    for (const [id, nombre] of [['ofertas', `Ofertas (${e.ofertas.filter((o) => !o.mia).length})`], ['tienda', 'Tienda'], ['gts', 'GTS'], ['publicar', 'Publicar'], ['mias', `Mis ofertas (${mias}/${e.limite})`], ['historial', 'Historial']]) {
      const b = boton(nombre, () => { this.pestana = id; this.aceptando = null; this.seguro = ''; this.sonido?.efecto?.('seleccion'); this.repintar(); }, `pestana-mercado${this.pestana === id ? ' activa' : ''}`);
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(this.pestana === id));
      pestanas.append(b);
    }
    const bolsa = el('div', 'bolsa-mercado');
    bolsa.append(el('span', 'moneda'), el('span', 'cifra', e.tuyo ? dinero(e.tuyo.dinero) : '—'));
    bolsa.title = 'Tu dinero';
    cab.append(pestanas, bolsa);
    return cab;
  }

  // ---- una oferta como tarjeta: lo que da a la izquierda, lo que pide a la derecha
  tarjeta(o, pie) {
    const t = el('article', `tarjeta-oferta${o.mia ? ' mia' : ''}`);
    const da = el('div', 'lado-oferta da'), pide = el('div', 'lado-oferta pide');
    da.append(el('h4', 'rotulo-lado', 'OFRECE'));
    pide.append(el('h4', 'rotulo-lado', 'PIDE'));
    for (const s of o.da.pk) da.append(this.piezaPk(s));
    for (const [id, n] of o.da.obj) da.append(this.piezaObj(id, n));
    if (o.da.dinero) da.append(this.piezaDinero(o.da.dinero));
    for (const p of o.pide.pk) pide.append(this.piezaPedida(p));
    for (const [id, n] of o.pide.obj) pide.append(this.piezaObj(id, n));
    if (o.pide.dinero) pide.append(this.piezaDinero(o.pide.dinero));
    const flecha = el('div', 'flecha-oferta', '⇄');
    flecha.setAttribute('aria-hidden', 'true');
    const mesa = el('div', 'mesa-oferta');
    mesa.append(da, flecha, pide);
    const quien = el('div', 'quien-oferta');
    quien.append(el('span', 'nombre', o.mia ? 'Tu oferta' : o.nombre), el('span', 'cuando', o.fecha ? haceCuanto(o.fecha) : ''));
    t.append(mesa, quien);
    if (pie) t.append(pie);
    return t;
  }

  // El nombre de un Pokémon tuyo para elegirlo (con la estrellita si es shiny)
  nombreCon(s) {
    const n = el('span', 'nombre', nombrePk(s, this.especie(s.especie))), brilla = marcaShiny(s);
    if (brilla) n.append(brilla);
    return n;
  }

  piezaPk(s) {
    const e = this.especie(s.especie);
    const p = el('div', 'pieza pieza-pk');
    const foto = el('div', 'foto-pk');
    foto.append(dibujoPk(s.especie, 'dibujo-mercado', s.shiny));
    if (entero(s.objeto, 1, 4095)) { const lleva = iconoObjeto(s.objeto, 'lleva-mercado'); foto.append(lleva); }
    const datos = el('div', 'datos-pk');
    const linea = el('div', 'linea-nombre');
    const nombre = el('b', 'nombre', this.nombreEsp(s.especie)), brilla = marcaShiny(s);
    if (brilla) nombre.append(brilla);
    linea.append(nombre, el('span', 'nv', `Nv.${s.nivel}`));
    datos.append(linea, tiposDe(e?.t));
    const extras = [];
    if (entero(s.naturaleza, 0, 24)) extras.push(describirNaturaleza(s.naturaleza).split(' (')[0]);
    const hab = this.nombreHab(e, s.habilidad);
    if (hab) extras.push(hab);
    if (entero(s.objeto, 1, 4095)) extras.push(`lleva ${this.nombreObj(s.objeto)}`);
    if (extras.filter(Boolean).length) datos.append(el('span', 'extra-pk', extras.filter(Boolean).join(' · ')));
    const movs = (Array.isArray(s.movimientos) ? s.movimientos : []).map((m) => this.nombreMov(m)).filter(Boolean);
    if (movs.length) {
      const l = el('div', 'movs-pk-mercado');
      for (const m of movs.slice(0, 4)) l.append(el('span', 'mov-chip', m));
      datos.append(l);
    }
    datos.append(botonFicha(s, this.datos));
    p.append(foto, datos);
    p.title = `${this.nombreEsp(s.especie)}${s.shiny === true ? ' shiny' : ''} Nv.${s.nivel}${movs.length ? `: ${movs.join(', ')}` : ''}`;
    return p;
  }

  piezaPedida(p) {
    const e = this.especie(p.sp);
    const x = el('div', 'pieza pieza-pk pedida');
    const foto = el('div', 'foto-pk');
    foto.append(dibujoPk(p.sp, 'dibujo-mercado'));
    const datos = el('div', 'datos-pk');
    const linea = el('div', 'linea-nombre');
    linea.append(el('b', 'nombre', this.nombreEsp(p.sp)), el('span', 'nv', p.nv > 1 ? `Nv.${p.nv}+` : 'cualquier nivel'));
    datos.append(linea, tiposDe(e?.t), el('span', 'extra-pk', 'o cualquiera de sus formas'));
    x.append(foto, datos);
    return x;
  }

  piezaObj(id, n) {
    const p = el('div', 'pieza pieza-obj');
    p.append(iconoObjeto(id, 'icono-obj-mercado'), el('span', 'nombre', this.nombreObj(id)), el('span', 'cantidad', `×${n}`));
    return p;
  }

  piezaDinero(n) {
    const p = el('div', 'pieza pieza-dinero');
    p.append(el('span', 'moneda'), el('span', 'cifra', dinero(n)));
    return p;
  }

  // ---------------------------------------------------------------- pestaña: ofertas

  pintar_ofertas(c) {
    const e = this.estado;
    const barra = el('div', 'filtros-mercado');
    const buscar = el('input');
    buscar.type = 'search';
    buscar.placeholder = 'Buscar Pokémon u objeto...';
    buscar.value = this.filtro.buscar;
    buscar.maxLength = 30;
    buscar.setAttribute('aria-label', 'Buscar en las ofertas');
    const da = el('select');
    da.setAttribute('aria-label', 'Qué ofrecen');
    for (const [v, t] of [['todo', 'Ofrecen de todo'], ['pk', 'Ofrecen Pokémon'], ['obj', 'Ofrecen objetos'], ['dinero', 'Ofrecen dinero']]) {
      const op = el('option', null, t);
      op.value = v;
      da.append(op);
    }
    da.value = this.filtro.da;
    const puedo = el('label', 'casilla-mercado');
    const chk = el('input');
    chk.type = 'checkbox';
    chk.checked = this.filtro.puedo;
    puedo.append(chk, el('span', null, 'Solo las que puedo pagar'));
    barra.append(buscar, da, puedo);
    const lista = el('div', 'tablero');
    c.append(barra, lista);
    const llenar = () => {
      lista.replaceChildren();
      const q = this.filtro.buscar.trim().toLocaleLowerCase('es');
      const ofertas = e.ofertas.filter((o) => !o.mia).filter((o) => {
        if (this.filtro.da === 'pk' && !o.da.pk.length) return false;
        if (this.filtro.da === 'obj' && !o.da.obj.length) return false;
        if (this.filtro.da === 'dinero' && !o.da.dinero) return false;
        if (this.filtro.puedo && teFalta(o, e.tuyo, (s) => this.numDe(s), (s) => this.nombreEsp(s), (i) => this.nombreObj(i)).length) return false;
        if (!q) return true;
        const nombres = [...o.da.pk.map((s) => this.nombreEsp(s.especie)), ...o.pide.pk.map((p) => this.nombreEsp(p.sp)),
          ...o.da.obj.map(([id]) => this.nombreObj(id)), ...o.pide.obj.map(([id]) => this.nombreObj(id)), o.nombre];
        return nombres.some((n) => n.toLocaleLowerCase('es').includes(q));
      });
      if (!ofertas.length) {
        lista.append(el('p', 'vacio-mercado', e.ofertas.some((o) => !o.mia) ? 'Ninguna oferta coincide con lo que buscas.' : 'Todavía nadie ha publicado nada. ¡Sé el primero en la pestaña «Publicar»!'));
        return;
      }
      for (const o of ofertas) lista.append(this.tarjeta(o, this.pieAceptar(o)));
    };
    buscar.addEventListener('input', () => { this.filtro.buscar = buscar.value; llenar(); });
    da.addEventListener('change', () => { this.filtro.da = da.value; llenar(); });
    chk.addEventListener('change', () => { this.filtro.puedo = chk.checked; llenar(); });
    llenar();
  }

  pieAceptar(o) {
    const pie = el('div', 'pie-oferta');
    const e = this.estado;
    const falta = e.activo ? teFalta(o, e.tuyo, (s) => this.numDe(s), (s) => this.nombreEsp(s), (i) => this.nombreObj(i)) : ['tu equipo de la historia'];
    const b = boton('Aceptar trato', () => this.empezarAceptar(o), 'boton chico');
    if (falta.length) {
      b.disabled = true;
      pie.append(el('span', 'falta', `Te falta: ${falta.join(', ')}`));
    }
    pie.append(b);
    return pie;
  }

  empezarAceptar(o) {
    this.sonido?.efecto?.('seleccion');
    if (!o.pide.pk.length) { this.confirmarAceptar(o, []); return; }
    // propone el primero que sirve para cada uno que piden (de los de menos nivel, para no dar al mejor sin querer)
    const tuyo = this.estado.tuyo, usados = new Set(), elegidos = [];
    const todos = [...tuyo.equipo.map((s, i) => ({ de: 'equipo', i, s })), ...tuyo.caja.map((s, i) => ({ de: 'caja', i, s }))];
    for (const p of o.pide.pk) {
      const sirven = todos.filter((x) => !usados.has(`${x.de}${x.i}`) && this.numDe(x.s.especie) === this.numDe(p.sp) && x.s.nivel >= p.nv)
        .sort((a, b) => (a.de === 'caja') - (b.de === 'caja') || a.s.nivel - b.s.nivel);
      const x = sirven.find((y) => y.de === 'caja') ?? sirven[0] ?? null;
      if (x) usados.add(`${x.de}${x.i}`);
      elegidos.push(x ? { de: x.de, i: x.i } : null);
    }
    this.aceptando = { oferta: o, elegidos };
    this.repintar();
  }

  pintarAceptar(c) {
    const { oferta: o, elegidos } = this.aceptando;
    const tuyo = this.estado.tuyo;
    c.append(el('h3', 'titulo-seccion', `Trato con ${o.nombre}: elige qué Pokémon das`));
    c.append(this.tarjeta(o, null));
    o.pide.pk.forEach((p, k) => {
      const caja = el('div', 'elegir-mercado');
      caja.append(el('h4', 'rotulo-lado', `Por ${this.nombreEsp(p.sp)}${p.nv > 1 ? ` (Nv.${p.nv}+)` : ''}, das:`));
      const fila = el('div', 'fila-elegir');
      const ocupados = new Set(elegidos.filter((x, i) => x && i !== k).map((x) => `${x.de}${x.i}`));
      for (const de of ['equipo', 'caja']) {
        (de === 'caja' ? tuyo.caja : tuyo.equipo).forEach((s, i) => {
          if (this.numDe(s.especie) !== this.numDe(p.sp) || s.nivel < p.nv || ocupados.has(`${de}${i}`)) return;
          const elegido = elegidos[k]?.de === de && elegidos[k]?.i === i;
          const b = boton('', () => { elegidos[k] = { de, i }; this.repintar(); }, `elegible${elegido ? ' elegida' : ''}`);
          b.append(iconoPk(s.especie, s.shiny), this.nombreCon(s), el('span', 'nv', `Nv.${s.nivel}`), el('span', 'origen', de === 'caja' ? 'Caja' : 'Equipo'));
          b.setAttribute('aria-pressed', String(elegido));
          fila.append(b);
        });
      }
      if (!fila.childElementCount) fila.append(el('p', 'vacio-mercado', 'No tienes ninguno que sirva.'));
      caja.append(fila);
      const seleccionado = elegidos[k];
      const actual = seleccionado && tuyo[seleccionado.de]?.[seleccionado.i];
      if (actual) caja.append(botonFicha(actual, this.datos));
      c.append(caja);
    });
    const pie = el('div', 'pie-oferta grande');
    const listo = elegidos.every(Boolean);
    const si = boton('Confirmar trato', () => this.confirmarAceptar(o, elegidos), 'boton');
    si.disabled = !listo;
    pie.append(boton('Volver', () => { this.aceptando = null; this.repintar(); }, 'boton gris'), si);
    c.append(pie);
  }

  confirmarAceptar(o, elegidos) {
    this.sonido?.efecto?.('seleccion');
    this.publicando = true;
    this.aceptando = null;
    this.enviar({ t: 'mercado_aceptar', id: o.id, pk: elegidos });
    this.nota('Haciendo el trato...');
  }

  // ---------------------------------------------------------------- pestaña: publicar

  // Lo que elegiste para dar puede ya no estar (lo usaste o cambió tu equipo): se quita del borrador
  ajustarBorrador() {
    const t = this.estado?.tuyo, b = this.borrador;
    if (!t) return;
    b.pk = b.pk.filter((x) => (x.de === 'caja' ? t.caja : t.equipo)[x.i]?.especie === x.especie);
    const tengo = new Map(t.mochila);
    for (const [id, n] of [...b.obj]) { const max = tengo.get(id) ?? 0; if (!max) b.obj.delete(id); else b.obj.set(id, Math.min(n, max)); }
    b.dinero = Math.min(b.dinero, t.dinero);
  }

  pintar_publicar(c) {
    const e = this.estado, b = this.borrador;
    if (!e.activo || !e.tuyo) { c.append(el('p', 'vacio-mercado', 'Para publicar necesitas estar en tu región con tu cuenta (tu equipo, tu caja y tu mochila de la historia).')); return; }
    const mesa = el('div', 'armar-oferta');
    const da = el('section', 'columna-oferta da'), pide = el('section', 'columna-oferta pide');
    mesa.append(da, pide);
    c.append(mesa);

    // ---- lo que das: tus Pokémon
    da.append(el('h3', 'titulo-columna', 'Lo que das'));
    da.append(el('h4', 'rotulo-lado', `Tus Pokémon (${b.pk.length}/${MAX_PK})`));
    const rejilla = el('div', 'rejilla-pk');
    const delEquipo = b.pk.filter((x) => x.de === 'equipo').length;
    for (const [de, lista] of [['equipo', e.tuyo.equipo], ['caja', e.tuyo.caja]]) {
      if (!lista.length) continue;
      rejilla.append(el('span', 'grupo-rejilla', de === 'caja' ? 'Caja' : 'Equipo'));
      lista.forEach((s, i) => {
        const k = b.pk.findIndex((x) => x.de === de && x.i === i);
        const elegido = k >= 0;
        const ultimo = de === 'equipo' && !elegido && delEquipo >= e.tuyo.equipo.length - 1;
        const btn = boton('', () => {
          if (elegido) b.pk.splice(k, 1);
          else if (b.pk.length < MAX_PK) b.pk.push({ de, i, especie: s.especie });
          this.sonido?.efecto?.('seleccion');
          this.repintar();
        }, `elegible${elegido ? ' elegida' : ''}`);
        btn.append(iconoPk(s.especie, s.shiny), this.nombreCon(s), el('span', 'nv', `Nv.${s.nivel}`));
        btn.disabled = !elegido && (b.pk.length >= MAX_PK || ultimo);
        if (ultimo) btn.title = 'Deja al menos un Pokémon en tu equipo';
        btn.setAttribute('aria-pressed', String(elegido));
        rejilla.append(btn);
      });
    }
    da.append(rejilla);

    // ---- lo que das: objetos
    const comerciables = e.tuyo.mochila.filter(([id]) => this.comerciable(id));
    da.append(el('h4', 'rotulo-lado', `Objetos de tu mochila (${b.obj.size}/${MAX_OBJ})`));
    const objs = el('div', 'lista-objetos-mercado');
    if (!comerciables.length) objs.append(el('p', 'vacio-mercado', 'No tienes objetos que se puedan comerciar (los objetos clave y las MT no se comercian).'));
    for (const [id, tengo] of comerciables) {
      const n = b.obj.get(id) ?? 0;
      const fila = el('div', `fila-objeto${n ? ' elegida' : ''}`);
      const menos = boton('−', () => { if (n > 1) b.obj.set(id, n - 1); else b.obj.delete(id); this.repintar(); }, 'paso-cant');
      const mas = boton('+', () => { if (n < tengo && (n || b.obj.size < MAX_OBJ)) b.obj.set(id, n + 1); this.repintar(); }, 'paso-cant');
      menos.disabled = !n;
      mas.disabled = n >= tengo || (!n && b.obj.size >= MAX_OBJ);
      menos.setAttribute('aria-label', `Uno menos de ${this.nombreObj(id)}`);
      mas.setAttribute('aria-label', `Uno más de ${this.nombreObj(id)}`);
      fila.append(iconoObjeto(id, 'icono-obj-mercado'), el('span', 'nombre', this.nombreObj(id)), el('span', 'tengo', `tienes ${tengo}`), menos, el('span', 'cant', String(n)), mas);
      objs.append(fila);
    }
    da.append(objs);

    // ---- lo que das: dinero
    da.append(el('h4', 'rotulo-lado', 'Dinero'));
    da.append(this.campoDinero(b.dinero, e.tuyo.dinero, (v) => { b.dinero = v; this.pintarResumen(); }));

    // ---- lo que pides
    pide.append(el('h3', 'titulo-columna', 'Lo que pides'));
    pide.append(el('h4', 'rotulo-lado', `Pokémon que buscas (${b.pidePk.length}/${MAX_PK})`));
    const chipsPk = el('div', 'chips-pedido');
    b.pidePk.forEach((p, k) => {
      const chip = el('div', 'chip-pedido');
      chip.append(iconoPk(p.sp), el('span', 'nombre', this.nombreEsp(p.sp)), el('span', 'nv', p.nv > 1 ? `Nv.${p.nv}+` : 'cualquier nivel'),
        boton('×', () => { b.pidePk.splice(k, 1); this.repintar(); }, 'quitar-chip'));
      chipsPk.append(chip);
    });
    pide.append(chipsPk);
    if (b.pidePk.length < MAX_PK) pide.append(this.agregarPk(b));
    pide.append(el('h4', 'rotulo-lado', `Objetos (${b.pideObj.length}/${MAX_OBJ})`));
    const chipsObj = el('div', 'chips-pedido');
    b.pideObj.forEach(([id, n], k) => {
      const chip = el('div', 'chip-pedido');
      chip.append(iconoObjeto(id, 'icono-obj-mercado'), el('span', 'nombre', this.nombreObj(id)), el('span', 'nv', `×${n}`),
        boton('×', () => { b.pideObj.splice(k, 1); this.repintar(); }, 'quitar-chip'));
      chipsObj.append(chip);
    });
    pide.append(chipsObj);
    if (b.pideObj.length < MAX_OBJ) pide.append(this.agregarObj(b));
    pide.append(el('h4', 'rotulo-lado', 'Dinero'));
    pide.append(this.campoDinero(b.pideDinero, MAX_DINERO, (v) => { b.pideDinero = v; this.pintarResumen(); }));

    // ---- cómo se verá y publicar
    this.resumen = el('div', 'resumen-oferta');
    c.append(el('h3', 'titulo-seccion', 'Así se verá tu oferta'), this.resumen);
    this.pintarResumen();
  }

  campoDinero(valor, max, alCambiar) {
    const caja = el('label', 'campo-dinero');
    const i = el('input');
    i.type = 'number';
    i.min = '0';
    i.max = String(max);
    i.step = '1';
    i.value = String(valor);
    i.setAttribute('aria-label', 'Dinero');
    i.addEventListener('input', () => {
      const v = Math.max(0, Math.min(max, Math.floor(Number(i.value) || 0)));
      alCambiar(v);
    });
    i.addEventListener('change', () => { i.value = String(Math.max(0, Math.min(max, Math.floor(Number(i.value) || 0)))); });
    caja.append(el('span', 'moneda'), i, el('span', 'suave', max < MAX_DINERO ? `de ${dinero(max)}` : '$'));
    return caja;
  }

  // Buscar una especie por su nombre (una lista con las que existen) y su nivel mínimo
  agregarPk(b) {
    const fila = el('div', 'agregar-pedido');
    const lista = el('datalist');
    lista.id = 'especies-mercado';
    const vistas = new Set();
    for (const e of this.datos()?.especies ?? []) {
      if (!e?.sel || typeof e.n !== 'string' || vistas.has(e.n)) continue;
      vistas.add(e.n);
      const op = el('option');
      op.value = e.n;
      lista.append(op);
      if (vistas.size > 2000) break;
    }
    const nombre = el('input');
    nombre.setAttribute('list', 'especies-mercado');
    nombre.placeholder = 'Especie (ej. Pikachu)';
    nombre.maxLength = 24;
    nombre.setAttribute('aria-label', 'Pokémon que buscas');
    const nv = el('input');
    nv.type = 'number'; nv.min = '1'; nv.max = '100'; nv.value = '1';
    nv.setAttribute('aria-label', 'Nivel mínimo');
    nv.title = 'Nivel mínimo';
    const agregar = boton('Añadir', () => {
      const n = nombre.value.trim().toLocaleLowerCase('es');
      const sp = (this.datos()?.especies ?? []).findIndex((e) => e?.sel && typeof e.n === 'string' && e.n.toLocaleLowerCase('es') === n);
      if (sp < 1) { this.nota('No conozco esa especie: elígela de la lista.', true); return; }
      b.pidePk.push({ sp, nv: Math.max(1, Math.min(100, Math.floor(Number(nv.value) || 1))) });
      this.sonido?.efecto?.('seleccion');
      this.repintar();
    }, 'boton chico');
    fila.append(lista, nombre, el('span', 'suave', 'Nv. mín.'), nv, agregar);
    return fila;
  }

  agregarObj(b) {
    const fila = el('div', 'agregar-pedido');
    const lista = el('datalist');
    lista.id = 'objetos-mercado';
    const vistos = new Set();
    for (const [id, o] of (this.datos()?.objetos ?? []).entries()) {
      if (!id || !this.comerciable(id) || vistos.has(o.n)) continue;
      vistos.add(o.n);
      const op = el('option');
      op.value = o.n;
      lista.append(op);
    }
    const nombre = el('input');
    nombre.setAttribute('list', 'objetos-mercado');
    nombre.placeholder = 'Objeto (ej. Poción)';
    nombre.maxLength = 24;
    nombre.setAttribute('aria-label', 'Objeto que buscas');
    const n = el('input');
    n.type = 'number'; n.min = '1'; n.max = String(MAX_CANT); n.value = '1';
    n.setAttribute('aria-label', 'Cantidad');
    const agregar = boton('Añadir', () => {
      const q = nombre.value.trim().toLocaleLowerCase('es');
      const id = (this.datos()?.objetos ?? []).findIndex((o, i) => i && typeof o?.n === 'string' && o.n.toLocaleLowerCase('es') === q && this.comerciable(i));
      if (id < 1) { this.nota('Ese objeto no existe o no se comercia: elígelo de la lista.', true); return; }
      if (b.pideObj.some(([x]) => x === id)) { this.nota('Ya lo pediste.', true); return; }
      b.pideObj.push([id, Math.max(1, Math.min(MAX_CANT, Math.floor(Number(n.value) || 1)))]);
      this.sonido?.efecto?.('seleccion');
      this.repintar();
    }, 'boton chico');
    fila.append(lista, nombre, el('span', 'suave', '×'), n, agregar);
    return fila;
  }

  pintarResumen() {
    if (!this.resumen?.isConnected || !this.estado?.tuyo) return;
    const b = this.borrador, t = this.estado.tuyo;
    const oferta = {
      nombre: 'Tú', fecha: 0, mia: true,
      da: { pk: b.pk.map((x) => (x.de === 'caja' ? t.caja : t.equipo)[x.i]).filter(Boolean), obj: [...b.obj], dinero: b.dinero },
      pide: { pk: b.pidePk, obj: b.pideObj, dinero: b.pideDinero },
    };
    const daAlgo = oferta.da.pk.length || oferta.da.obj.length || oferta.da.dinero;
    const pideAlgo = oferta.pide.pk.length || oferta.pide.obj.length || oferta.pide.dinero;
    const soloDinero = !oferta.da.pk.length && !oferta.da.obj.length && !oferta.pide.pk.length && !oferta.pide.obj.length;
    const pie = el('div', 'pie-oferta grande');
    const motivo = !daAlgo ? 'Elige algo que dar.' : !pideAlgo ? 'Di qué quieres a cambio.' : soloDinero ? 'Dinero por dinero no tiene sentido.' : '';
    if (motivo) pie.append(el('span', 'falta', motivo));
    pie.append(boton('Empezar de nuevo', () => { this.borrador = this.nuevoBorrador(); this.repintar(); }, 'boton gris'));
    const publicar = boton('Publicar oferta', () => {
      this.sonido?.efecto?.('seleccion');
      this.publicando = true;
      this.enviar({
        t: 'mercado_publicar',
        da: { pk: b.pk.map(({ de, i }) => ({ de, i })), obj: [...b.obj], dinero: b.dinero },
        pide: { pk: b.pidePk, obj: b.pideObj, dinero: b.pideDinero },
      });
      this.borrador = this.nuevoBorrador();
      this.pestana = 'mias';
      this.nota('Publicando...');
    }, 'boton');
    publicar.disabled = Boolean(motivo);
    pie.append(publicar);
    this.resumen.replaceChildren(daAlgo || pideAlgo ? this.tarjeta(oferta, pie) : el('p', 'vacio-mercado', 'Elige a la izquierda lo que das y a la derecha lo que pides.'));
    if (!daAlgo && !pideAlgo) this.resumen.append(pie);
  }

  // ---------------------------------------------------------------- pestañas: tienda y GTS

  // Cuánto falta de verdad (el servidor dijo cuánto faltaba cuando llegó el mensaje). Se repinta solo y, al llegar a
  // cero, se pregunta otra vez.
  falta(ms) {
    const queda = Math.max(0, ms - (Date.now() - this.estado.llego));
    clearTimeout(this.reloj);
    if (ms) this.reloj = setTimeout(() => (queda > 0 ? this.repintar() : this.enviar({ t: 'mercado' })), queda > 0 ? Math.min(30000, queda + 500) : 3000);
    return queda;
  }

  // Un botón que pide un segundo clic para estar seguros
  botonSeguro(clave, normal, seguro, hacer) {
    const listo = this.seguro === clave;
    return boton(listo ? seguro : normal, () => {
      this.sonido?.efecto?.('seleccion');
      if (listo) { this.seguro = ''; hacer(); } else this.seguro = clave;
      this.repintar();
    }, `boton chico${listo ? ' primario' : ''}`);
  }

  pintar_tienda(c) {
    const { tienda, tuyo, activo } = this.estado;
    c.append(el('p', 'ayuda-mercado', `Cada hora llegan cinco Pokémon al azar, uno solo de cada uno: el primero que lo compra se lo lleva. Pueden ser shiny. Llegan otros en ${cuantoFalta(this.falta(tienda.faltan))}.`));
    const lista = el('div', 'tablero');
    tienda.lista.forEach((x, i) => {
      const t = el('article', `tarjeta-oferta${x.vendido ? ' vendido' : ''}`), pie = el('div', 'pie-oferta');
      if (x.vendido) pie.append(el('span', 'falta', `Vendido a ${x.vendido}`));
      else {
        const b = this.botonSeguro(`tienda${tienda.lote}#${i}`, 'Comprar', `¿Seguro? ${dinero(x.precio)}`, () => this.enviar({ t: 'mercado_comprar', lote: tienda.lote, i }));
        b.disabled = !activo || (tuyo?.dinero ?? 0) < x.precio;
        if (activo && b.disabled) pie.append(el('span', 'falta', 'No te alcanza'));
        pie.append(b);
      }
      t.append(this.piezaPk(x.set), this.piezaDinero(x.precio), pie);
      lista.append(t);
    });
    c.append(lista);
  }

  pintar_gts(c) {
    const { gts, tuyo, activo } = this.estado, queda = this.falta(gts.faltan);
    c.append(el('p', 'ayuda-mercado', 'Una vez por hora, da uno de tus Pokémon y te llegará otro al azar que vale más o menos lo mismo: cuanto mejor sea su especie y sus IV, mejor será el que llegue, y si das un shiny es más fácil que llegue un shiny. No acepta legendarios. Lo que lleva puesto vuelve a tu mochila.'));
    if (gts.dio && gts.recibio) {
      const t = el('article', 'tarjeta-oferta'), mesa = el('div', 'mesa-oferta'), da = el('div', 'lado-oferta pide'), recibe = el('div', 'lado-oferta da');
      da.append(el('h4', 'rotulo-lado', 'DISTE'), this.piezaPk(gts.dio));
      recibe.append(el('h4', 'rotulo-lado', 'RECIBISTE'), this.piezaPk(gts.recibio));
      mesa.append(da, el('div', 'flecha-oferta', '⇄'), recibe);
      t.append(mesa);
      c.append(t);
    }
    if (queda > 0) { c.append(el('p', 'vacio-mercado', `Podrás usar el GTS otra vez en ${cuantoFalta(queda)}.`)); return; }
    if (!activo || !tuyo) return;
    for (const [de, rotulo] of [['equipo', 'De tu equipo'], ['caja', 'De tu caja']]) {
      if (!tuyo[de].length) continue;
      const fila = el('div', 'rejilla-pk');
      tuyo[de].forEach((s, i) => {
        const este = this.paraGts?.de === de && this.paraGts.i === i;
        const b = boton('', () => { this.paraGts = { de, i, sp: s.especie, nv: s.nivel }; this.seguro = ''; this.sonido?.efecto?.('seleccion'); this.repintar(); }, `celda-caja${este ? ' elegida' : ''}`);
        b.title = `${this.nombreEsp(s.especie)}${s.shiny ? ' shiny' : ''} Nv.${s.nivel}`;
        b.setAttribute('aria-label', b.title);
        b.setAttribute('aria-pressed', String(este));
        b.append(iconoPk(s.especie, s.shiny === true));
        fila.append(b);
      });
      c.append(el('h4', 'rotulo-lado', rotulo), fila);
    }
    const p = this.paraGts;
    if (!p) return;
    const t = el('article', 'tarjeta-oferta'), pie = el('div', 'pie-oferta');
    pie.append(this.botonSeguro(`gts${p.de}${p.i}`, 'Enviar al GTS', '¿Seguro? No se puede deshacer', () => this.enviar({ t: 'mercado_gts', ...p })));
    t.append(this.piezaPk(tuyo[p.de][p.i]), pie);
    c.append(t);
  }

  // ---------------------------------------------------------------- pestaña: mis ofertas e historial

  pintar_mias(c) {
    const mias = this.estado.ofertas.filter((o) => o.mia);
    c.append(el('p', 'ayuda-mercado', 'Lo que ofreces queda guardado en la oferta. Si alguien la acepta, lo que te paga te llega aunque no estés conectado; si la retiras, vuelve a ti.'));
    if (!mias.length) { c.append(el('p', 'vacio-mercado', 'No tienes ofertas publicadas.')); return; }
    const lista = el('div', 'tablero');
    for (const o of mias) {
      const pie = el('div', 'pie-oferta');
      pie.append(boton('Retirar', () => { this.sonido?.efecto?.('seleccion'); this.enviar({ t: 'mercado_retirar', id: o.id }); }, 'boton chico gris'));
      lista.append(this.tarjeta(o, pie));
    }
    c.append(lista);
  }

  pintar_historial(c) {
    const h = this.estado.historial;
    if (!h.length) { c.append(el('p', 'vacio-mercado', 'Aquí verás tus tratos hechos.')); return; }
    const lista = el('ul', 'historial-mercado');
    for (const x of h) {
      const li = el('li');
      li.append(el('span', 'cuando', x.fecha ? haceCuanto(x.fecha) : ''), el('span', null, x.texto));
      lista.append(li);
    }
    c.append(lista);
  }
}
