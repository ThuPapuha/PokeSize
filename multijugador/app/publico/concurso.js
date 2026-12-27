// La ventana de los CONCURSOS POKéMON y la LICUABAYAS: la sala donde se espera a los amigos, el escenario (quién se exhibe, los
// corazones, a quién mira el JUEZ, el público), los cuadros del museo y la licuadora girando. El servidor lleva la función
// (servidor/concursos.mjs) y la mezcla (servidor/licuadora.mjs); aquí se ve paso a paso. También los POKéCUBOS y la condición de
// un POKéMON, para su ficha (publico/equipo.js).
import { el, boton, dibujoPk, iconoPk, iconoObjeto, marcaShiny, barra } from './piezas.js';
import { CATEGORIAS, RANGOS, SABORES, TURNOS, MAX_CUBOS, MAX_CONDICION, LICUA, Licuadora, marcaDe, condicion, cintas, colorCubo, nivelCubo, cuboValido, gustos } from './concursoReglas.js';

const PASO_MS = 1150, ENTRA_MS = 1500;
const FASES = new Set(['sala', 'empieza', 'turno', 'fin', 'cuadro']), FASES_LICUA = new Set(['elige', 'sala', 'gira', 'espera', 'cubo']);
const COLOR_MARCA = ['#ffd84a', '#58a8f0', '#f080a8', '#60c868'];
const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const texto = (v, n = 220) => (typeof v === 'string' ? v.slice(0, n).replace(/[\f\n]+/g, ' ') : '');
const lista = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
const cuatro = (v, a, b) => (Array.isArray(v) && v.length === 4 && v.every((x) => entero(x, a, b)) ? v : null);

// Los corazones de lo que lleva: rojos los que suman, negros los que restan (de diez en diez)
function corazones(v) {
  const n = Math.round(v / 10), c = el('span', `corazones${n < 0 ? ' menos' : ''}`, Math.abs(n) > 5 ? `♥×${Math.abs(n)}` : '♥'.repeat(Math.abs(n)) || '·');
  c.setAttribute('aria-label', `${n} corazones`);
  return c;
}

export function insigniaCategoria(k) { return el('span', `categoria k${k}`, CATEGORIAS[k] ?? '?'); }

export function dibujoCubo(cubo) {
  const c = el('span', `cubo ${colorCubo(cubo).id}`);
  c.setAttribute('aria-hidden', 'true');
  return c;
}
const sabe = (cubo) => cubo.f.map((v, k) => (v ? `${SABORES[k]} ${v}` : '')).filter(Boolean).join(', ');

// La pestaña CONCURSO de la ficha de un POKéMON: su condición, sus CINTAS y los POKéCUBOS del TUBO
export function pintarCondicion(c, s, cubos, { dar, tirar }) {
  const cc = condicion(s), ci = cintas(s), { gusta, disgusta } = gustos(s.naturaleza ?? 0), tabla = el('div', 'condicion');
  CATEGORIAS.forEach((n, k) => tabla.append(insigniaCategoria(k), barra(`pista k${k}`, cc[k] / MAX_CONDICION), el('span', 'valor', String(cc[k])), el('span', 'cinta', ci[k] ? `CINTA ${RANGOS[ci[k] - 1]}` : '')));
  tabla.append(el('span', 'categoria k5', 'BRILLO'), barra('pista k5', cc[5] / MAX_CONDICION), el('span', 'valor', String(cc[5])), el('span', 'cinta', ci[5] ? 'CINTA ARTISTA' : ''));
  c.append(tabla, el('p', 'nota', gusta < 0 ? 'Le gustan por igual todos los sabores.' : `Le gusta lo ${SABORES[gusta]} (sube más su ${CATEGORIAS[gusta]}) y no lo ${SABORES[disgusta]}.`));
  c.append(el('h3', 'titulo-seccion', `POKéCUBOS (${cubos.length}/${MAX_CUBOS})`));
  if (!cubos.length) { c.append(el('p', 'nota', 'No tienes. Se hacen con BAYAS en la LICUABAYAS de la SALA de CONCURSOS, en CIUDAD CALAGUA.')); return; }
  const ul = el('ul', 'lista-cubos'), lleno = cc[5] >= MAX_CONDICION;
  cubos.forEach((q, i) => {
    const li = el('li'), quien = el('div', 'quien');
    quien.append(el('b', null, `${colorCubo(q).nombre} · NV. ${nivelCubo(q)}`), el('small', null, `${sabe(q)} · textura ${q.t}`));
    const b = boton('Dar', () => dar(i), 'boton primario'), t = boton('Tirar', () => tirar(i));
    b.disabled = lleno;
    li.append(dibujoCubo(q), quien, b, t);
    ul.append(li);
  });
  if (lleno) c.append(el('p', 'nota', 'Su brillo está al máximo: ya no quiere comer más.'));
  c.append(ul);
}

export class PanelConcurso {
  constructor({ enviar, sonido, repintar, cerrar, nombreObjeto }) {
    Object.assign(this, { enviar, sonido, repintar, cerrarVentana: cerrar, nombreObjeto, fase: 'nada', reloj: 0, cuadro: 0, seguro: false });
  }

  // En plena función o con la BAYA ya puesta, la ventana no se cierra sola
  get ocupado() { return ['empieza', 'turno', 'gira', 'espera'].includes(this.fase); }

  // true si hay que tener la ventana abierta; false si hay que cerrarla; null si no cambia nada
  recibir(m) {
    if (m.t === 'licua') return this.recibirLicua(m);
    if (m.fase === 'nada') { this.parar(); this.fase = 'nada'; return false; }
    if (!FASES.has(m.fase)) return null;
    if (m.fase === 'sala') {
      this.parar();
      Object.assign(this, { fase: 'sala', sala: { titulo: `CONCURSO de ${CATEGORIAS[m.k] ?? ''}`, gente: lista(m.gente, 4).map((n) => texto(n, 20)), mia: m.mia === true, hasta: performance.now() + (entero(m.ms, 0, 1e6) ? m.ms : 0), de: 'concurso' } });
      return true;
    }
    if (m.fase === 'cuadro') { this.parar(); Object.assign(this, { fase: 'cuadro', obra: { sp: m.sp, n: texto(m.n, 20), ent: texto(m.ent, 20), k: m.k, shiny: m.shiny === true } }); return entero(m.sp, 1, 4095); }
    if (m.fase === 'empieza') return this.empezar(m);
    if (!this.f || !['empieza', 'turno'].includes(this.fase)) return null;
    this.siguiente(m);
    return null;
  }

  parar() { clearTimeout(this.reloj); clearInterval(this.tic); cancelAnimationFrame(this.cuadro); this.seguro = false; }

  pintar(c) {
    if (this.fase === 'nada') { c.append(el('p', 'nota', 'Aquí verás los CONCURSOS de la sala de CIUDAD CALAGUA.')); return; }
    if (this.nodo && ['empieza', 'turno', 'fin', 'gira', 'espera'].includes(this.fase)) { c.append(this.nodo); return; }
    this[`pintar_${this.fase}`](c);
  }

  // ---------------------------------------------------------------- la sala: esperando a los amigos

  pintar_sala(c) {
    const s = this.sala, cuenta = el('p', 'nota-casino'), fila = el('div', 'fila-elegir'), ul = el('ol', 'gente-sala');
    for (const n of s.gente) ul.append(el('li', null, n));
    for (let k = s.gente.length; k < 4; k++) ul.append(el('li', 'libre', s.de === 'licua' ? 'libre' : 'libre (lo pone la casa)'));
    const poner = () => { cuenta.textContent = `Empieza en ${Math.max(0, Math.ceil((s.hasta - performance.now()) / 1000))} s, o cuando estén los cuatro.`; };
    poner();
    clearInterval(this.tic);
    this.tic = setInterval(poner, 500);
    if (s.mia) fila.append(boton('Empezar ya', () => this.enviar({ t: s.de, accion: 'ya' }), 'boton primario'));
    fila.append(boton('Salir', () => { this.enviar({ t: s.de, accion: 'salir' }); this.fase = 'nada'; this.parar(); this.cerrarVentana(); }));
    c.append(el('h3', 'titulo-seccion', s.titulo), ul, cuenta, fila);
  }

  pintar_cuadro(c) {
    const o = this.obra, marco = el('figure', `cuadro-museo k${entero(o.k, 0, 4) ? o.k : 0}`), pie = el('figcaption', null, o.n);
    const brilla = marcaShiny({ shiny: o.shiny });
    if (brilla) pie.append(brilla);
    marco.append(dibujoPk(o.sp, 'dibujo-pk', o.shiny), pie);
    c.append(marco, el('p', 'nota', `POKéMON de ${o.ent}. Ganó en ${CATEGORIAS[o.k] ?? ''}, nivel EXPERTO.`));
  }

  // ---------------------------------------------------------------- la función

  empezar(m) {
    const p = lista(m.p, 4).filter((q) => entero(q?.sp, 1, 4095)).map((q) => ({ n: texto(q.n, 20), ent: texto(q.ent, 20), sp: q.sp, shiny: q.shiny === true }));
    if (p.length !== 4 || !entero(m.yo, 0, 3) || !entero(m.k, 0, 4)) return null;
    this.parar();
    const f = { k: m.k, rango: entero(m.rango, 0, 3) ? m.rango : null, yo: m.yo, p, orden: cuatro(m.orden, 0, 3) ?? [0, 1, 2, 3], turno: 0, votos: cuatro(m.votos, 0, 12) ?? [1, 1, 1, 1], puede: true, usado: -1, cola: [],
      movs: lista(m.movs, 4).filter((v) => entero(v?.id, 0, 4095) && entero(v.k, 0, 4)).map((v) => ({ n: texto(v.n, 30), k: v.k, a: v.a | 0, s: v.s | 0, d: texto(v.d), combo: lista(v.combo, 4).map((x) => texto(x, 30)) })), totales: [0, 0, 0, 0] };
    Object.assign(this, { fase: 'empieza', f, piensa: entero(m.piensa, 0, 1e7) ? m.piensa : 0 });
    this.armar();
    const nada = { ap: [0, 0, 0, 0], f: [0, 0, 0, 0], j: [0, 0, 0, 0], n: [0, 0, 0, 0], p: 0 };
    f.foto = nada;
    const entran = lista(m.entran, 4).map((t, i) => ({ ...nada, t: texto(t), i, entra: true }));
    f.cola = [...entran, { ...nada, t: texto(m.votar), i: -1 }, { ...nada, t: texto(m.votando), i: -1, votos: true }, { ...nada, t: texto(m.exhibir), i: -1 }].filter((x) => x.t);
    this.correr();
    return true;
  }

  // El turno ya se jugó: se ve paso a paso y luego se elige otra vez (o acaba)
  siguiente(m) {
    const f = this.f, pasos = lista(m.pasos, 80).filter((q) => cuatro(q?.ap, -999, 999) && cuatro(q.j, 0, 1) && cuatro(q.n, 0, 1) && Array.isArray(q.f) && entero(q.p, 0, 5)).map((q) => ({ ...q, t: texto(q.t) }));
    f.cola.push(...pasos);
    const nada = { ap: [0, 0, 0, 0], f: pasos.at(-1)?.f ?? [0, 0, 0, 0], j: pasos.at(-1)?.j ?? [0, 0, 0, 0], n: [0, 0, 0, 0], p: pasos.at(-1)?.p ?? 0 };
    f.despues = { totales: cuatro(m.totales, -9999, 9999) ?? f.totales, orden: cuatro(m.orden, 0, 3) ?? f.orden, turno: entero(m.turno, 0, TURNOS) ? m.turno : f.turno + 1, puede: m.puede !== false, nada };
    if (m.fase === 'fin') {
      f.final = { gana: texto(m.gana), resultado: lista(m.resultado, 4).filter((r) => entero(r?.i, 0, 3)) };
      f.cola.push({ ...nada, t: texto(m.acaba), i: -1 }, { ...nada, t: texto(m.gracias), i: -1 });
    }
    if (entero(m.piensa, 0, 1e7)) this.piensa = m.piensa;
    this.fase = 'turno';
    this.elegir(false);
    if (!f.corre) this.correr();
  }

  armar() { // la escena, una sola vez: después solo se cambian sus partes
    const f = this.f, n = el('div', 'concurso'), cabeza = el('div', 'cabeza-concurso');
    this.nodo = n;
    f.nTurno = el('span', 'turno-concurso');
    f.nPublico = el('span', 'publico-concurso');
    cabeza.append(insigniaCategoria(f.k), el('span', 'suave', f.rango === null ? 'con amigos' : `NIVEL ${RANGOS[f.rango]}`), f.nTurno, f.nPublico);
    f.nEscena = el('div', `escenario k${f.k}`);
    f.dibujos = f.p.map((q) => dibujoPk(q.sp, 'dibujo-pk', q.shiny));
    f.nEscena.append(...f.dibujos);
    f.nLista = el('ol', 'concursantes');
    f.filas = f.p.map((q, i) => {
      const li = el('li', i === f.yo ? 'mio' : ''), quien = el('div', 'quien');
      const x = { li, puesto: el('b', 'puesto'), ap: el('span', 'lleva'), marca: el('span', 'marcas'), total: el('span', 'total') };
      quien.append(el('b', null, q.n), el('small', null, q.ent));
      li.append(x.puesto, iconoPk(q.sp, q.shiny), quien, x.ap, x.marca, x.total);
      return x;
    });
    f.nLista.append(...f.filas.map((x) => x.li));
    f.nTexto = el('p', 'texto-concurso');
    f.nTexto.setAttribute('role', 'status');
    f.nPie = el('div', 'pie-concurso');
    for (const x of [f.nEscena, f.nTexto]) x.addEventListener('click', () => { if (f.corre) this.correr(); }); // con prisa: al siguiente paso
    n.append(cabeza, f.nEscena, f.nLista, f.nTexto, f.nPie);
    this.ordenar();
    this.marcar({ ap: [0, 0, 0, 0], f: [0, 0, 0, 0], j: [0, 0, 0, 0], n: [0, 0, 0, 0], p: 0, i: -1 });
  }

  ordenar() {
    const f = this.f;
    f.nTurno.textContent = `Turno ${Math.min(TURNOS, f.turno + 1)}/${TURNOS}`;
    f.orden.forEach((i, k) => { f.filas[i].puesto.textContent = String(k + 1); f.nLista.append(f.filas[i].li); });
    f.filas.forEach((x, i) => { x.total.textContent = f.totales[i] ? String(f.totales[i]) : ''; x.total.title = 'Puntos de sus exhibiciones'; });
  }

  marcar(q) {
    const f = this.f;
    f.filas.forEach((x, i) => {
      x.ap.replaceChildren(corazones(q.ap[i]));
      x.marca.replaceChildren(...(q.f[i] > 0 ? [Object.assign(el('span', 'forma', '★'.repeat(Math.min(3, q.f[i]))), { title: 'En forma: más corazones en cada exhibición' })] : []),
        ...(q.j[i] ? [Object.assign(el('span', 'atento', '◎'), { title: 'El JUEZ espera su combo' })] : []), ...(q.n[i] ? [Object.assign(el('span', 'nervioso', '!'), { title: 'Está nervioso' })] : []));
      x.li.classList.toggle('actua', q.i === i);
      f.dibujos[i].classList.toggle('actua', q.i === i);
    });
    f.nPublico.textContent = `PÚBLICO ${'●'.repeat(q.p)}${'○'.repeat(5 - q.p)}`;
    f.nEscena.classList.toggle('aplauso', q.aplauso > 0);
    f.nEscena.classList.toggle('susto', q.susto > 0);
  }

  correr() {
    const f = this.f, q = f.cola.shift();
    clearTimeout(this.reloj);
    f.corre = true;
    if (!q) { f.corre = false; this.trasLosPasos(); return; }
    this.marcar(q);
    f.nTexto.textContent = q.t;
    if (q.entra) this.sonido.grito?.(f.p[q.i].sp);
    else if (q.aplauso === 2) this.sonido.efecto('objeto');
    else if (q.m !== undefined || q.susto || q.aplauso) this.sonido.efecto('seleccion');
    if (q.votos) f.filas.forEach((x, i) => x.ap.replaceChildren(corazones(f.votos[i] * 10)));
    this.reloj = setTimeout(() => this.correr(), q.entra || q.i < 0 ? ENTRA_MS : PASO_MS);
  }

  trasLosPasos() {
    const f = this.f, d = f.despues;
    if (d) {
      Object.assign(f, { totales: d.totales, orden: d.orden, turno: d.turno, puede: d.puede, despues: null, usado: -1 });
      this.marcar({ ...d.nada, i: -1 });
      this.ordenar();
    }
    if (f.final) { this.acabar(); return; }
    this.elegir(true);
  }

  elegir(si) {
    const f = this.f;
    f.nPie.replaceChildren();
    this.nodo.classList.toggle('eligiendo', si && f.puede);
    if (!si) return;
    if (!f.puede) { f.nTexto.textContent = `${f.p[f.yo].n} no puede exhibirse en este turno.`; this.pieSalir(); return; }
    f.nTexto.textContent = `¿Con qué se exhibe ${f.p[f.yo].n}?`;
    const caja = el('div', 'movs-concurso');
    f.movs.forEach((m, k) => {
      const b = boton('', () => {
        if (f.usado >= 0) return;
        f.usado = k;
        this.sonido.efecto('seleccion');
        this.enviar({ t: 'concurso', accion: 'elige', m: k, turno: f.turno });
        for (const x of caja.children) x.disabled = true;
        b.classList.add('elegida');
        f.nTexto.textContent = 'Listo. Esperando a los demás…';
      }, 'mov-concurso');
      const arriba = el('span', 'arriba'), nota = el('span', 'cuanto');
      arriba.append(el('b', null, m.n), insigniaCategoria(m.k));
      nota.append(corazones(m.a), ...(m.s ? [el('span', 'corazones menos', '♥'.repeat(Math.round(m.s / 10)))] : []));
      b.append(arriba, nota, el('small', null, m.d), ...(m.combo.length ? [el('small', 'combo', `Combo: luego ${m.combo.join(' o ')}`)] : []));
      caja.append(b);
    });
    f.nPie.append(caja);
    if (this.piensa && this.piensa < 120000) {
      const hasta = performance.now() + this.piensa, cuenta = el('p', 'nota'), poner = () => { cuenta.textContent = `Tienes ${Math.max(0, Math.ceil((hasta - performance.now()) / 1000))} s.`; };
      poner();
      clearInterval(this.tic);
      this.tic = setInterval(poner, 500);
      f.nPie.append(cuenta);
    }
    this.pieSalir();
  }

  pieSalir() {
    const b = boton('Abandonar', () => {
      if (!this.seguro) { this.seguro = true; b.textContent = '¿Seguro? Pulsa otra vez'; return; }
      this.enviar({ t: 'concurso', accion: 'salir' });
    }, 'boton abandonar');
    this.seguro = false;
    this.f.nPie.append(b);
  }

  acabar() {
    const f = this.f, { gana, resultado } = f.final, tope = Math.max(1, ...resultado.map((r) => r.total));
    clearInterval(this.tic);
    this.fase = 'fin';
    const tabla = el('ol', 'final-concurso');
    resultado.forEach((r, k) => {
      const li = el('li', r.i === f.yo ? 'mio' : ''), q = f.p[r.i], quien = el('div', 'quien');
      quien.append(el('b', null, q.n), el('small', null, q.ent));
      li.append(el('b', 'puesto', String(k + 1)), iconoPk(q.sp, q.shiny), quien, barra('pista', Math.max(0, r.total) / tope), el('span', 'total', String(r.total)));
      li.title = `Primera votación ${r.r1}, exhibiciones ${r.r2}`;
      tabla.append(li);
    });
    f.dibujos.forEach((x, i) => x.classList.toggle('actua', resultado[0]?.i === i));
    f.nEscena.classList.add('aplauso');
    f.nLista.replaceWith(tabla);
    f.nTexto.textContent = gana;
    f.nPie.replaceChildren(boton('Continuar', () => { this.enviar({ t: 'concurso', accion: 'cerrar' }); }, 'boton primario'));
    if (resultado[0]?.i === f.yo) this.sonido.efecto('objeto');
  }

  // ---------------------------------------------------------------- la LICUABAYAS

  recibirLicua(m) {
    if (m.fase === 'nada') { this.parar(); this.fase = 'nada'; return false; }
    if (!FASES_LICUA.has(m.fase)) return null;
    if (m.fase === 'sala') {
      this.parar();
      Object.assign(this, { fase: 'sala', sala: { titulo: 'LICUABAYAS con amigos', gente: lista(m.gente, 4).map((n) => texto(n, 20)), mia: m.mia === true, hasta: performance.now() + (entero(m.ms, 0, 1e6) ? m.ms : 0), de: 'licua' } });
      return true;
    }
    if (m.fase === 'elige') {
      this.parar();
      Object.assign(this, { fase: 'elige', bayas: lista(m.bayas, 80).filter((b) => entero(b?.[0], 1, 4095) && Array.isArray(b[2]) && b[2].length === 6) });
      return true;
    }
    if (m.fase === 'gira') return this.girar(m);
    if (m.fase === 'espera') { if (this.nota) this.nota.textContent = 'Listo. Esperando a los demás…'; this.fase = 'espera'; return null; }
    if (!cuboValido(m.cubo)) return null;
    this.parar();
    Object.assign(this, { fase: 'cubo', hecho: { cubo: m.cubo, rpm: Number(m.rpm) || 0, golpes: lista(m.golpes, 3), lleno: m.lleno === true } });
    this.sonido.efecto('objeto');
    return true;
  }

  pintar_elige(c) {
    c.append(el('h3', 'titulo-seccion', '¿Qué BAYA pones?'));
    if (!this.bayas.length) { c.append(el('p', 'nota', 'No llevas BAYAS para licuar.')); return; }
    const ul = el('ul', 'lista-gente');
    for (const [obj, n, s] of this.bayas) {
      const li = el('li'), quien = el('div', 'quien');
      quien.append(el('b', null, `${this.nombreObjeto(obj)} ×${n}`), el('small', null, s.slice(0, 5).map((v, k) => (v ? `${SABORES[k]} ${v}` : '')).filter(Boolean).join(', ') || 'sin sabor'));
      li.append(iconoObjeto(obj), quien, boton('Licuar', () => { this.enviar({ t: 'licua', accion: 'baya', obj }); }, 'boton primario'));
      ul.append(li);
    }
    c.append(el('p', 'nota', 'Pulsa A, ESPACIO o toca la licuadora justo cuando la flecha pase por tu marca (arriba, la amarilla). Cuanto más rápido gire, mejor sale el POKéCUBO.'), ul);
  }

  girar(m) {
    const suertes = lista(m.suertes, 3).filter((s) => Array.isArray(s) && s.length && s.every((v) => entero(v, 0, 2)));
    const otros = lista(m.otros, 3).map((o) => ({ n: texto(o?.n, 20), obj: o?.obj }));
    if (suertes.length !== otros.length || !suertes.length) return null;
    this.parar();
    const n = el('div', 'licuadora'), lienzo = el('canvas', 'lienzo-licuadora'), rpm = el('p', 'rpm-licuadora'), nota = el('p', 'nota-casino', 'Espera la flecha…'), gente = el('div', 'gente-licua');
    lienzo.width = 240; lienzo.height = 240;
    lienzo.setAttribute('role', 'button');
    lienzo.setAttribute('aria-label', 'Licuadora: pulsa cuando la flecha pase por la marca amarilla');
    [{ n: 'TÚ', obj: m.obj }, ...otros].forEach((o, k) => { const q = el('span', 'quien-licua'); q.style.setProperty('--marca', COLOR_MARCA[k]); if (entero(o.obj, 1, 4095)) q.append(iconoObjeto(o.obj)); q.append(el('b', null, o.n)); gente.append(q); });
    n.append(gente, lienzo, rpm, nota);
    Object.assign(this, { fase: 'gira', nodo: n, nota, licua: { l: new Licuadora(suertes), desde: performance.now() + 1500, toques: [], ultimo: -1000, destello: 0, calidad: 0 } });
    lienzo.addEventListener('pointerdown', (e) => { e.preventDefault(); this.tocar(); });
    const g = lienzo.getContext('2d');
    const cuadro = () => {
      const q = this.licua, t = Math.floor(performance.now() - q.desde);
      if (this.fase !== 'gira') return;
      if (t > 0) q.l.avanzar(t);
      this.dibujarLicua(g, q);
      rpm.textContent = `${Math.round(q.l.rpm)} RPM · ${Math.min(100, Math.floor(q.l.lleva))} %`;
      if (q.l.acabo) { this.fase = 'espera'; nota.textContent = `¡Listo! Máximo: ${Math.round(q.l.max)} RPM`; this.enviar({ t: 'licua', accion: 'fin', toques: q.toques }); return; }
      this.cuadro = requestAnimationFrame(cuadro);
    };
    cuadro();
    return true;
  }

  dibujarLicua(g, q) {
    const { l } = q, C = 120, rad = (a) => (a - 90) * Math.PI / 180;
    g.clearRect(0, 0, 240, 240);
    g.fillStyle = '#d8dce8'; g.beginPath(); g.arc(C, C, 112, 0, 7); g.fill();
    g.fillStyle = '#8890a8'; g.beginPath(); g.arc(C, C, 88, 0, 7); g.fill();
    const lleno = Math.min(1, l.lleva / LICUA.largo);
    g.fillStyle = '#c85878'; g.beginPath(); g.arc(C, C, 20 + 62 * lleno, 0, 7); g.fill();
    for (let k = 0; k < l.n; k++) { // la marca de cada quien
      const a = marcaDe(k, l.n), ancho = k ? 9 : LICUA.perfecto;
      if (!k) { g.strokeStyle = '#ffd84a66'; g.lineWidth = 22; g.beginPath(); g.arc(C, C, 100, rad(a - LICUA.bien), rad(a + LICUA.bien)); g.stroke(); }
      g.strokeStyle = COLOR_MARCA[k]; g.lineWidth = 22; g.beginPath(); g.arc(C, C, 100, rad(a - ancho), rad(a + ancho)); g.stroke();
    }
    g.save(); // la flecha
    g.translate(C, C); g.rotate(l.ang * Math.PI / 180);
    g.fillStyle = '#283048'; g.fillRect(-4, -78, 8, 90);
    g.beginPath(); g.moveTo(0, -104); g.lineTo(-15, -74); g.lineTo(15, -74); g.fill();
    g.restore();
    g.fillStyle = '#f8f8f8'; g.beginPath(); g.arc(C, C, 10, 0, 7); g.fill();
    if (performance.now() < q.destello) { g.strokeStyle = ['#e04848', '#58c868', '#ffd84a'][q.calidad]; g.lineWidth = 6; g.beginPath(); g.arc(C, C, 115, 0, 7); g.stroke(); }
  }

  tocar() {
    const q = this.licua, t = q ? Math.floor(performance.now() - q.desde) : 0;
    if (this.fase !== 'gira' || t <= 0 || t - q.ultimo < 80 || q.l.acabo || q.toques.length >= 600) return;
    q.ultimo = t;
    q.toques.push(t);
    q.calidad = q.l.tocar(t);
    q.destello = performance.now() + 180;
    this.nota.textContent = ['Fuera de tiempo', '¡Bien!', '¡Perfecto!'][q.calidad];
    this.sonido.efecto(q.calidad === 2 ? 'objeto' : 'seleccion');
  }

  pintar_cubo(c) {
    const { cubo, rpm, golpes, lleno } = this.hecho, q = el('div', 'cubo-hecho');
    q.append(dibujoCubo(cubo), el('b', null, `POKéCUBO ${colorCubo(cubo).nombre}, NV. ${nivelCubo(cubo)}`), el('p', 'suave', `${sabe(cubo)} · textura ${cubo.t}`), el('p', 'suave', `Máximo ${rpm} RPM · perfectos ${golpes[2] ?? 0}, buenos ${golpes[1] ?? 0}, fallos ${golpes[0] ?? 0}`),
      el('p', 'nota', lleno ? 'Tu TUBO está lleno: este no se pudo guardar.' : 'Guardado en el TUBO. Dáselo a un POKéMON en E → CONCURSO.'));
    c.append(el('h3', 'titulo-seccion', '¡Salió un POKéCUBO!'), q);
  }

  // Los botones del juego mientras gira o se elige
  tecla(e) {
    if (this.fase === 'gira' && ['Space', 'KeyE', 'Enter', 'KeyZ'].includes(e.code)) { if (!e.repeat) this.tocar(); return true; }
    if (['empieza', 'turno'].includes(this.fase) && ['Space', 'Enter', 'KeyZ'].includes(e.code) && e.target?.tagName !== 'BUTTON') { if (!e.repeat && this.f.corre) this.correr(); return true; }
    const n = /^Digit([1-4])$/.exec(e.code);
    if (n && ['empieza', 'turno'].includes(this.fase)) { this.nodo.querySelectorAll('.mov-concurso')[n[1] - 1]?.click(); return true; }
    return false;
  }

  // El jugador cerró la ventana (ya se revisó que se puede)
  alCerrar() {
    if (this.fase === 'nada') return;
    if (this.fase === 'fin') this.enviar({ t: 'concurso', accion: 'cerrar' });
    if (this.fase === 'elige') this.enviar({ t: 'licua', accion: 'salir' });
    if (this.fase === 'sala') this.enviar({ t: this.sala.de, accion: 'salir' });
    this.parar();
    this.fase = 'nada';
    this.nodo = null;
  }
}
