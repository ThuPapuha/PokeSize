// Tu equipo (E), como la pantalla de equipo de un juego de Pokémon: a la izquierda tus seis, a la derecha la ficha
// del elegido en pestañas (datos, características, movimientos y, en la historia, la caja).
// Los movimientos son como en el juego (publico/movimientos.js): solo se pueden poner los que ya aprendió por
// nivel y los de las MT que tienes. De invitado armas el equipo que quieras (especie, nivel, naturaleza, IV y EV);
// en la historia el equipo es el que atrapaste y solo se ordena y se le cambian movimientos y objetos.
// Lo que cambias se guarda solo (se manda al servidor, que lo vuelve a revisar todo).
// Los datos (especies, movimientos...) se piden solo cuando abres la ventana.
import { TIPOS, MOTE_MAX, NOMBRE_MAX, limpiarMote, limpiarTexto } from './reglas.js';
import {
  NATURALEZAS, STATS, MAX_IV, MAX_EV, MAX_EV_TOTAL, esNaturaleza, efectoNaturaleza, describirNaturaleza,
  ivsValidos, evsValidos, calcularStats, curvaValida, expParaNivel, expValida,
} from './crecimiento.js';
import { botonFicha } from './fichas.js';
import { Aprendizaje, MAX_MOVS, ppMaximos, fichaMov } from './movimientos.js';
import { limpiarConcurso, cuboValido, MAX_CUBOS } from './concursoReglas.js';
import { pintarCondicion } from './concurso.js';
import { el, boton, barraVentana, iconoPk, iconoObjeto, dibujoPk, insigniaTipo, tiposDe, barra, ranura, barraMov, marcaShiny, nombrePk, ESTADOS_PK } from './piezas.js';

const GUARDADO = 'quetzal-online-equipo';
const MAX = 6;
const ESPERA_GUARDAR = 400; // ms sin cambios antes de mandar el equipo
const NOMBRE_STAT = ['PS', 'Ataque', 'Defensa', 'At. Esp.', 'Def. Esp.', 'Velocidad'];
const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

function opcion(valor, texto) {
  const o = document.createElement('option');
  o.value = String(valor);
  o.textContent = texto;
  return o;
}

async function json(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`no pude cargar ${url}`);
  return r.json();
}

const IVS_MAX = [31, 31, 31, 31, 31, 31];
const SIN_EVS = [0, 0, 0, 0, 0, 0];

// Forma de un set guardado (sin revisar contra los datos: eso lo hace el servidor). Naturaleza, IV, EV y
// experiencia son opcionales (los equipos de antes no los traen).
function setValido(s) {
  return s && typeof s === 'object' && entero(s.especie, 1, 4095) && entero(s.nivel, 1, 100)
    && Array.isArray(s.movimientos) && s.movimientos.length >= 1 && s.movimientos.length <= 4 && s.movimientos.every((m) => entero(m, 1, 4095))
    && entero(s.habilidad, 0, 2) && entero(s.objeto ?? 0, 0, 4095) && entero(s.tera ?? 0, 0, 18)
    && (s.naturaleza === undefined || esNaturaleza(s.naturaleza)) && (s.ivs === undefined || ivsValidos(s.ivs))
    && (s.evs === undefined || evsValidos(s.evs)) && (s.exp === undefined || entero(s.exp, 0, 2 ** 31));
}

// Copia limpia de un set (con los valores por defecto de lo que falte). Los PS y el estado que le quedaron (en la
// historia los manda el servidor) se conservan para verlos; al servidor no se le mandan (ver paraEnviar).
function copiaSet(s) {
  const c = {
    especie: s.especie, nivel: s.nivel, movimientos: [...s.movimientos], habilidad: s.habilidad, objeto: s.objeto ?? 0, tera: s.tera ?? 0,
    naturaleza: esNaturaleza(s.naturaleza) ? s.naturaleza : 0, ivs: ivsValidos(s.ivs) ? [...s.ivs] : [...IVS_MAX], evs: evsValidos(s.evs) ? [...s.evs] : [...SIN_EVS],
  };
  if (entero(s.exp, 0, 2 ** 31)) c.exp = s.exp;
  if (s.shiny === true) c.shiny = true; // de otros colores (en la historia lo decide el servidor)
  const mote = limpiarMote(s.mote), eo = limpiarTexto(s.eo, NOMBRE_MAX); // cómo lo llamas y de quién era: igual
  if (mote) c.mote = mote;
  if (eo) c.eo = eo;
  if (['♀', '♂'].includes(s.genero)) c.genero = s.genero;
  limpiarConcurso(s, c); // su condición y sus CINTAS de los concursos
  if (entero(s.ps, 0, 999)) c.ps = s.ps;
  if (s.pp) c.pp = { ...s.pp };
  if (typeof s.estado === 'string' && ESTADOS_PK[s.estado]) c.estado = s.estado;
  return c;
}

function conPP(mov, s, id) {
  if (!mov || !s.movimientos.includes(id)) return mov;
  const max = ppMaximos(mov);
  return { ...mov, ppTexto: (s.pp?.[id] ?? max) + '/' + max };
}
const sinSalud = ({ ps, pp, estado, ...s }) => s;

export function equipoGuardado() {
  try {
    const e = JSON.parse(localStorage.getItem(GUARDADO) || 'null');
    if (Array.isArray(e) && e.length >= 1 && e.length <= MAX && e.every(setValido)) return e.map((s) => sinSalud(copiaSet(s)));
  } catch { /* nada guardado */ }
  return null;
}

export class EditorEquipo {
  // alCambiar(): el equipo cambió (para la barra de equipo de la izquierda)
  constructor({ raiz, enviar, alCerrar, alCambiar }) {
    Object.assign(this, { raiz, enviar, alCerrar, alCambiar });
    this.datos = null;
    this.reglas = null; // qué movimientos puede tener cada uno
    this.actual = [];
    this.bueno = null; // el último equipo que aceptó el servidor (si rechaza un cambio, se vuelve a este)
    this.inicial = [];
    this.equipables = [];
    this.mochila = null; // Set de objetos de tu mochila (la historia) o null (de invitado: todos)
    this.historia = false; // con cuenta en la historia: el equipo es el que atrapaste (lo guarda el servidor)
    this.caja = [];
    this.sel = 0; // el Pokémon elegido
    this.sigue = 0; // el lugar del que te sigue al caminar (-1 = nadie); lo guarda el servidor
    this.pestana = 'datos';
    this.movSel = null; // el movimiento elegido de los que sabe
    this.porAprender = null; // el que quiere aprender con los cuatro llenos: falta elegir cuál olvida
    this.cajaSel = null;
    this.reloj = 0;
    this.mensaje = null;
  }

  get abierto() { return !this.raiz.hidden; }

  // Los objetos de tu mochila ([[id, n]]; null de invitado): en la historia solo puedes darles esos y enseñarles
  // las MT que tengas
  ponerMochila(objetos) {
    if (objetos === null) this.mochila = null;
    else if (Array.isArray(objetos)) this.mochila = new Set(objetos.map((p) => p?.[0]).filter((x) => entero(x, 1, 4095)));
    else return;
    if (this.abierto && this.datos && this.pestana === 'movs') this.pintar();
  }

  // Quién te sigue según el servidor (si estás cambiando el orden, lo tuyo va en camino)
  ponerSigue(i) {
    if (!Number.isInteger(i) || i < -1 || i > MAX - 1 || this.reloj) return;
    this.sigue = i;
    if (this.abierto && this.datos) this.repintarLista();
  }

  // Que te siga el del lugar i (-1: que vuelva a su POKé BALL)
  elegirSigue(i) {
    this.sigue = i;
    this.enviar({ t: 'sigue', i });
    const s = this.actual[i];
    this.mostrar(s ? `${this.nombre(s)} te sigue al caminar.` : 'Nadie te sigue: tus POKéMON van en sus POKé BALLS.');
    this.repintarLista();
  }

  // Lo que manda el servidor en la bienvenida
  configurar(info, equipoActual, { historia = false, caja = [] } = {}) {
    clearTimeout(this.reloj);
    this.reloj = 0;
    this.historia = historia === true;
    this.caja = Array.isArray(caja) ? caja.filter(setValido).slice(0, 120).map(copiaSet) : [];
    this.activo = Boolean(info?.activo);
    this.inicial = Array.isArray(info?.equipo) ? info.equipo.filter(setValido) : [];
    this.equipables = Array.isArray(info?.equipables) ? info.equipables.filter((i) => entero(i, 1, 4095)) : [];
    this.actual = (equipoActual || this.inicial).filter(setValido).map(copiaSet);
    this.bueno = this.historia ? this.actual.map(copiaSet) : this.inicial.map(copiaSet);
    this.sel = 0;
    this.movSel = this.porAprender = this.cajaSel = null;
    this.alCambiar?.();
  }

  // La experiencia tiene que caer dentro del nivel; si no, se pone la mínima del nivel
  ajustarExp(s) {
    const curva = curvaValida(this.datos?.especies[s.especie]?.cr ?? 3);
    if (!expValida(curva, s.nivel, s.exp)) s.exp = expParaNivel(curva, s.nivel);
  }

  async cargar() {
    if (this.datos) return;
    if (!this.cargando) {
      this.cargando = Promise.all([
        ...['especies', 'aprendizaje', 'movimientos', 'habilidades', 'objetos'].map((n) => json(`/datos/combate/${n}.json`)),
        json('/datos/combate/objetos-info.json').catch(() => []), // qué enseña cada MT (los datos viejos no lo traen)
      ]).then(([especies, aprendizaje, movs, habilidades, objetos, infoObj]) => {
        this.reglas = new Aprendizaje({ especies, aprendizaje, infoObj });
        // nombres únicos para buscar (las formas regionales llevan su tipo)
        const porEtiqueta = new Map(), etiquetaDe = new Map(), vistos = new Set();
        especies.forEach((e, i) => {
          if (!e?.sel || !this.reglas.porNivel(i).length) return;
          const n = String(e.n).slice(0, 24);
          let etiqueta = n;
          if (vistos.has(n)) {
            etiqueta = `${n} (${e.t.filter((t, k) => k === 0 || t !== e.t[0]).map((t) => TIPOS[t]).join('/')})`;
            let k = 2;
            while (porEtiqueta.has(etiqueta.toLocaleLowerCase('es'))) etiqueta = `${n} (forma ${k++})`;
          }
          vistos.add(n);
          porEtiqueta.set(etiqueta.toLocaleLowerCase('es'), i);
          etiquetaDe.set(i, etiqueta);
        });
        this.datos = { especies, movs, habilidades, objetos, porEtiqueta, etiquetaDe };
      }).catch((e) => { this.cargando = null; throw e; });
    }
    await this.cargando;
  }

  // i: a quién ver al abrir (el de la barra de equipo en el que hiciste clic)
  async abrir(i = null) {
    if (entero(i, 0, MAX - 1)) { this.sel = i; this.movSel = this.porAprender = null; }
    this.raiz.hidden = false;
    this.mensaje = null;
    if (!this.datos) this.raiz.replaceChildren(barraVentana('Equipo', () => this.cerrar()), el('p', 'cargando', 'Cargando tus Pokémon...'));
    try { await this.cargar(); } catch (e) {
      this.raiz.replaceChildren(barraVentana('Equipo', () => this.cerrar()), el('p', 'vacio', e.message));
      return;
    }
    if (!this.abierto) return;
    if (this.sanear()) this.cambio('Se quitaron movimientos que tus Pokémon no pueden aprender.');
    this.pintar();
  }

  cerrar() {
    if (this.reloj) this.guardar(); // lo que faltaba por mandar
    this.porAprender = null;
    this.raiz.hidden = true;
    this.alCerrar?.();
  }

  // ------------------------------------------------------------ reglas de los movimientos

  // Las MT que cuentan: las de tu mochila en la historia; de invitado, todas
  get bolsa() { return this.historia ? this.mochila : null; }

  // Deja en `s` solo movimientos que puede tener (y completa con los últimos de su nivel). true si cambió algo.
  sanearSet(s) {
    const legales = this.reglas.legales(s, null);
    const quedan = s.movimientos.filter((m, k, l) => legales.has(m) && l.indexOf(m) === k);
    if (quedan.length === s.movimientos.length) return false;
    for (const m of this.reglas.ultimos(s.especie, s.nivel).reverse()) if (quedan.length < MAX_MOVS && !quedan.includes(m)) quedan.push(m);
    if (!quedan.length) return false; // sin datos de esa especie: que decida el servidor
    s.movimientos = quedan;
    return true;
  }

  // De invitado, los equipos guardados antes podían traer cualquier movimiento: se arreglan al abrir. En la
  // historia no se toca nada (el servidor deja conservar lo que un Pokémon ya sabía).
  sanear() {
    if (this.historia || !this.reglas) return false;
    let cambio = false;
    for (const s of this.actual) cambio = this.sanearSet(s) || cambio;
    return cambio;
  }

  // El servidor no aceptó el equipo guardado en este navegador: se arregla y se manda otra vez. true si se mandó.
  async reparar() {
    try { await this.cargar(); } catch { return false; }
    if (!this.sanear()) return false;
    this.guardar();
    if (this.abierto) this.pintar();
    this.alCambiar?.();
    return true;
  }

  // ------------------------------------------------------------ guardar

  // Algo cambió: se manda al servidor en un momento (por si cambias varias cosas seguidas)
  cambio(texto = '') {
    this.aviso = texto;
    this.mostrar(texto || 'Guardando...');
    clearTimeout(this.reloj);
    this.reloj = setTimeout(() => this.guardar(), ESPERA_GUARDAR);
    this.alCambiar?.();
  }

  guardar() {
    clearTimeout(this.reloj);
    this.reloj = 0;
    if (!this.actual.length) return;
    const equipo = this.actual.map((s) => {
      const c = sinSalud({ ...copiaSet(s), movimientos: s.movimientos.filter((m) => m > 0) });
      this.ajustarExp(c);
      return c;
    });
    const vacio = equipo.findIndex((s) => !s.movimientos.length);
    if (vacio >= 0) { this.mostrar(`El Pokémon ${vacio + 1} necesita al menos un movimiento.`, true); return; }
    this.enviar({ t: 'equipo', equipo, sigue: this.sigue });
  }

  mostrar(texto, error = false) {
    this.mensaje = { texto, error };
    if (!this.estado) return;
    this.estado.textContent = texto;
    this.estado.classList.toggle('error', error);
  }

  recordar(equipo) {
    this.bueno = equipo.map(copiaSet);
    if (!this.historia) try { localStorage.setItem(GUARDADO, JSON.stringify(equipo.map((s) => sinSalud(copiaSet(s))))); } catch { /* sin almacenamiento */ }
  }

  // Respuestas del servidor
  aceptado(equipo) {
    if (!Array.isArray(equipo) || !equipo.every(setValido)) return;
    this.recordar(equipo);
    if (!this.reloj) { // (si ya cambiaste otra cosa, lo tuyo va en camino)
      // en su sitio: lo que está a la vista sigue apuntando a estos mismos sets
      if (equipo.length === this.actual.length) equipo.forEach((n, i) => { const a = this.actual[i]; delete a.ps; delete a.pp; delete a.estado; Object.assign(a, copiaSet(n)); });
      else { this.actual = equipo.map(copiaSet); if (this.abierto && this.datos) this.pintar(); }
    }
    this.mostrar(this.aviso ? `${this.aviso} Guardado.` : 'Equipo guardado.');
    this.aviso = '';
    this.alCambiar?.();
  }

  // El servidor cambió el equipo (subió de nivel, atrapaste uno o terminó un intercambio)
  // (la historia también: te dieron un Pokémon o moviste a la caja)
  actualizado(equipo, desde, caja) {
    if (!Array.isArray(equipo) || !equipo.every(setValido) || (!equipo.length && !this.historia)) return;
    clearTimeout(this.reloj);
    this.reloj = 0;
    this.actual = equipo.map(copiaSet);
    if (Array.isArray(caja)) this.caja = caja.filter(setValido).slice(0, 120).map(copiaSet);
    this.recordar(equipo);
    this.movSel = this.porAprender = this.cajaSel = null;
    this.mostrar({ comercio: 'Intercambio guardado.', historia: 'Tu equipo cambió.', caja: 'Listo: caja y equipo al día.', mote: 'Mote guardado.', mochila: 'Tu equipo cambió.', curar: 'Tu equipo está como nuevo.', evolucion: '¡Tu Pokémon evolucionó!', guarderia: 'Listo: equipo, caja y GUARDERÍA al día.' }[desde]
      ?? 'Tu equipo se actualizó tras la pelea.');
    if (this.abierto && this.datos) this.pintar();
    this.alCambiar?.();
  }

  rechazado(texto) {
    clearTimeout(this.reloj);
    this.reloj = 0;
    // de invitado se vuelve al último equipo bueno (en la historia el servidor ya mandó el de verdad)
    if (!this.historia && this.bueno?.length) {
      this.actual = this.bueno.map(copiaSet);
      this.movSel = this.porAprender = null;
      if (this.abierto && this.datos) this.pintar();
      this.alCambiar?.();
    }
    this.mostrar(texto || 'El servidor no aceptó el equipo.', true);
  }

  tecla(e) {
    if (!this.abierto) return false;
    if (e.code === 'Escape') {
      if (this.porAprender !== null) { this.porAprender = null; this.pintar(); } else this.cerrar();
      return true;
    }
    const escribiendo = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;
    if (escribiendo || e.ctrlKey || e.altKey || e.metaKey || !this.datos) return false;
    if (e.code === 'KeyE' && !e.repeat) { this.cerrar(); return true; }
    const n = /^Digit([1-6])$/.exec(e.code);
    if (n && Number(n[1]) <= this.actual.length) { this.elegir(Number(n[1]) - 1); return true; }
    if ((e.code === 'ArrowUp' || e.code === 'ArrowDown') && this.actual.length > 1 && !(e.target instanceof HTMLButtonElement)) {
      this.elegir((this.sel + (e.code === 'ArrowDown' ? 1 : -1) + this.actual.length) % this.actual.length);
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------ la ventana

  nombre(s) { return nombrePk(s, this.datos?.especies[s?.especie]); }
  especie(s) { return nombrePk(null, this.datos?.especies[s?.especie]); }
  nombreMov(m) { return String(this.datos?.movs[m]?.n ?? '???').slice(0, 24); }
  nombreObj(o) { return String(this.datos?.objetos[o]?.n ?? 'Objeto').slice(0, 24); }

  elegir(i) {
    if (i === this.sel) return;
    this.sel = i;
    this.movSel = this.porAprender = null;
    this.pintar();
  }

  pintar() {
    if (!this.datos) return;
    this.sel = Math.max(0, Math.min(this.sel, this.actual.length - 1));
    if (this.pestana === 'caja' && !this.historia) this.pestana = 'datos';
    // lo que estaba a la vista se queda donde estaba (la lista de movimientos es larga)
    const antes = this.contenido, clave = `${this.sel}|${this.pestana}`;
    const bajado = antes?.isConnected && this.claveVista === clave ? antes.scrollTop : 0;
    this.claveVista = clave;
    const cuerpo = el('div', 'cuerpo-equipo');
    cuerpo.append(this.pintarLista(), this.pintarFicha());
    const pie = el('div', 'pie-ventana');
    this.estado = el('p', 'estado');
    this.estado.setAttribute('role', 'status');
    if (this.mensaje) this.mostrar(this.mensaje.texto, this.mensaje.error);
    pie.append(this.estado);
    if (!this.historia) pie.append(boton('Equipo inicial', () => this.volverAlInicial(), 'boton gris'));
    pie.append(boton('Cerrar (E)', () => this.cerrar(), 'boton gris'));
    this.raiz.replaceChildren(barraVentana('Equipo', () => this.cerrar(), `${this.actual.length}/${MAX}`), cuerpo, pie);
    this.contenido.scrollTop = bajado;
  }

  // A la izquierda: tus seis (el primero es el que sale a pelear)
  pintarLista() {
    const d = this.datos, lista = el('div', 'lista-equipo');
    this.actual.forEach((s, i) => {
      const r = ranura(s, d.especies[s.especie], { elegida: i === this.sel, alClic: () => this.elegir(i) });
      if (i === this.sigue) { r.append(el('span', 'te-sigue', 'SIGUE')); r.title = 'Este POKéMON te sigue al caminar.'; }
      lista.append(r);
    });
    for (let k = this.actual.length; k < MAX; k++) {
      if (!this.historia && k === this.actual.length) lista.append(boton('+ Agregar Pokémon', () => this.agregar(), 'ranura vacia'));
      else lista.append(el('div', 'ranura vacia', 'Vacío'));
    }
    if (this.actual.length > 1) {
      const orden = el('div', 'orden');
      const subir = boton('Subir', () => this.mover(-1), 'boton chico gris'), bajar = boton('Bajar', () => this.mover(1), 'boton chico gris');
      subir.disabled = this.sel === 0;
      bajar.disabled = this.sel >= this.actual.length - 1;
      subir.title = bajar.title = 'Cambia el orden: el primero es el que sale a pelear.';
      orden.append(subir, bajar);
      lista.append(orden);
    }
    // quién camina detrás de ti
    if (this.actual[this.sel]) {
      const sigue = el('div', 'orden'), es = this.sel === this.sigue;
      const b = boton(es ? 'Que no me siga' : 'Que me siga', () => this.elegirSigue(es ? -1 : this.sel), 'boton chico gris');
      b.title = es ? 'Vuelve a su POKé BALL: nadie camina detrás de ti.' : 'Este POKéMON camina detrás de ti (los demás también lo ven).';
      sigue.append(b);
      lista.append(sigue);
    }
    this.nodoLista = lista;
    return lista;
  }

  repintarLista() {
    const vieja = this.nodoLista;
    if (vieja?.isConnected) vieja.replaceWith(this.pintarLista());
  }

  pintarFicha() {
    const ficha = el('div', 'ficha'), s = this.actual[this.sel];
    const pestanas = el('div', 'pestanas');
    pestanas.setAttribute('role', 'tablist');
    const lista = [['datos', 'Datos'], ['stats', 'Caract.'], ['movs', 'Movimientos']];
    if (this.historia) lista.push(['concurso', 'Concurso'], ['caja', `Caja (${this.caja.length})`]);
    for (const [id, t] of lista) {
      const b = boton(t, () => { this.pestana = id; this.porAprender = null; this.pintar(); }, null);
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(id === this.pestana));
      pestanas.append(b);
    }
    const c = el('div', 'contenido-ficha');
    this.contenido = c;
    if (this.pestana === 'caja') this.pintar_caja(c, s);
    else if (!s) c.append(el('p', 'vacio', this.historia ? 'Todavía no tienes Pokémon: sigue la historia (Q muestra tu objetivo).' : 'Agrega un Pokémon para empezar.'));
    else this[`pintar_${this.pestana}`](c, s);
    ficha.append(pestanas, c);
    return ficha;
  }

  // ---- Datos: quién es, su nivel, naturaleza, habilidad, objeto y teratipo
  pintar_datos(c, s) {
    const d = this.datos, e = d.especies[s.especie], libre = !this.historia;
    const retrato = el('div', 'retrato');
    const nombre = el('p', 'nombre', this.nombre(s)), brilla = marcaShiny(s);
    if (brilla) nombre.append(brilla);
    retrato.append(dibujoPk(s.especie, 'dibujo-pk', s.shiny), nombre, el('p', 'nv', `Nv. ${s.nivel}`), tiposDe(e.t));
    if (s.mote) nombre.after(el('p', 'suave de-especie', this.especie(s)));
    const filas = el('div', 'filas');
    const fila = (rotulo, nodo) => {
      const valor = el('div');
      valor.append(nodo);
      filas.append(el('span', 'rotulo', rotulo), valor);
      if (nodo instanceof HTMLElement && /^(INPUT|SELECT)$/.test(nodo.tagName)) nodo.setAttribute('aria-label', rotulo);
    };
    if (libre) { // especie y nivel: lo que quieras
      const lista = el('datalist');
      lista.id = 'lista-especies';
      for (const t of [...d.etiquetaDe.values()].sort((a, b) => a.localeCompare(b, 'es'))) lista.append(opcion(t, ''));
      const especie = el('input');
      especie.type = 'text';
      especie.setAttribute('list', 'lista-especies');
      especie.value = d.etiquetaDe.get(s.especie) || '';
      especie.placeholder = 'Escribe su nombre';
      especie.addEventListener('focus', () => especie.select());
      especie.addEventListener('change', () => {
        const sp = d.porEtiqueta.get(especie.value.trim().toLocaleLowerCase('es'));
        if (sp === undefined) { especie.value = d.etiquetaDe.get(s.especie) || ''; this.mostrar('No encuentro ese Pokémon.', true); return; }
        if (sp !== s.especie) this.cambiarEspecie(s, sp);
      });
      filas.append(lista);
      fila('Especie', especie);
      const nivel = el('input');
      nivel.type = 'number'; nivel.min = '1'; nivel.max = '100'; nivel.value = String(s.nivel);
      nivel.addEventListener('change', () => {
        const v = Math.round(Number(nivel.value));
        s.nivel = entero(v, 1, 100) ? v : 50;
        s.exp = undefined;
        this.ajustarExp(s);
        const quito = this.sanearSet(s);
        this.cambio(quito ? `A nivel ${s.nivel} todavía no sabe algunos movimientos: se cambiaron.` : '');
        this.pintar();
      });
      fila('Nivel', nivel);
    }
    // el mote: a los que llegaron por un intercambio no se les cambia
    if (s.eo) {
      if (s.mote) fila('Mote', el('span', null, s.mote));
      fila('EO', el('span', null, `${s.eo} (intercambiado: gana más XP)`));
    } else fila('Mote', this.campoMote(s));
    // experiencia hacia el siguiente nivel
    const curva = curvaValida(e.cr ?? 3);
    if (!entero(s.exp, 0, 2 ** 31)) this.ajustarExp(s);
    const exp = el('div', 'exp');
    if (s.nivel < 100) {
      const desde = expParaNivel(curva, s.nivel), hasta = expParaNivel(curva, s.nivel + 1);
      exp.append(barra('barra-exp', (s.exp - desde) / Math.max(1, hasta - desde)), el('span', 'suave', `Faltan ${Math.max(0, hasta - s.exp)} para el nivel ${s.nivel + 1}`));
    } else exp.append(el('span', 'suave', 'Nivel máximo'));
    exp.prepend(el('span', null, s.exp.toLocaleString('es-MX') + ' XP'));
    fila('Exp.', exp);
    // naturaleza
    if (libre) {
      const nat = el('select');
      NATURALEZAS.forEach((_, k) => nat.append(opcion(k, describirNaturaleza(k))));
      nat.value = String(s.naturaleza);
      nat.addEventListener('change', () => { s.naturaleza = Number(nat.value); this.cambio(); this.repintarLista(); });
      fila('Naturaleza', nat);
    } else fila('Naturaleza', el('span', null, describirNaturaleza(s.naturaleza)));
    // habilidad
    const habs = e.h.map((h, k) => [h, k]).filter(([h, k]) => h && (k === 0 || !e.h.slice(0, k).includes(h)));
    if (libre && habs.length > 1) {
      const hab = el('select');
      for (const [h, k] of habs) hab.append(opcion(k, d.habilidades[h]?.n || '?'));
      hab.value = String(s.habilidad);
      hab.addEventListener('change', () => { s.habilidad = Number(hab.value); this.cambio(); });
      fila('Habilidad', hab);
    } else fila('Habilidad', el('span', null, d.habilidades[e.h[s.habilidad] || e.h[0]]?.n || '—'));
    // objeto: en la historia, solo lo que tienes en la mochila (y lo que ya lleva)
    const obj = el('select');
    obj.append(opcion(0, '(sin objeto)'));
    const tengo = (x) => !this.mochila || this.mochila.has(x) || x === s.objeto;
    for (const o of [...this.equipables].filter((x) => d.objetos[x]?.n && tengo(x)).sort((a, b) => d.objetos[a].n.localeCompare(d.objetos[b].n, 'es'))) obj.append(opcion(o, d.objetos[o].n));
    obj.value = String(s.objeto || 0);
    obj.addEventListener('change', () => { s.objeto = Number(obj.value); this.cambio(); this.pintar(); });
    obj.setAttribute('aria-label', 'Objeto');
    const conIcono = el('div', 'con-icono');
    if (s.objeto) conIcono.append(iconoObjeto(s.objeto));
    conIcono.append(obj);
    fila('Objeto', conIcono);
    // teratipo
    const teraActual = entero(s.tera, 0, 18) && s.tera !== 9 ? s.tera : e.t[0];
    if (libre) {
      const tera = el('select');
      TIPOS.forEach((n, k) => { if (k !== 9) tera.append(opcion(k, n)); });
      tera.value = String(teraActual);
      tera.addEventListener('change', () => { s.tera = Number(tera.value); this.cambio(); });
      fila('Teratipo', tera);
    } else fila('Teratipo', insigniaTipo(teraActual));
    const datos = el('div', 'datos-pk');
    datos.append(retrato, filas);
    // sacarlo del equipo
    const acciones = el('div', 'acciones-pk');
    if (this.historia) {
      const aCaja = boton('Mandar a la caja', () => this.aLaCaja(this.sel), 'boton gris');
      aCaja.disabled = this.actual.length <= 1;
      acciones.append(aCaja);
    } else {
      const quitar = boton('Quitar del equipo', () => { this.actual.splice(this.sel, 1); this.cambio(); this.pintar(); }, 'boton peligro');
      quitar.disabled = this.actual.length <= 1;
      acciones.append(quitar);
    }
    // lo que sabe, de un vistazo (se cambian en su pestaña)
    const movs = el('div', 'resumen-movs');
    for (const m of s.movimientos) movs.append(barraMov(conPP(d.movs[m], s, m), { alClic: () => { this.pestana = 'movs'; this.pintar(); } }));
    c.append(datos, el('h3', 'titulo-seccion', 'Movimientos'), movs, acciones);
    if (libre) c.append(el('p', 'nota pie-stats', 'De invitado armas el equipo que quieras. Las megapiedras, los cristales Z y el teratipo se usan dentro de la pelea.'));
  }

  // Dónde se escribe el mote. Vacío, se llama como su especie
  campoMote(s) {
    const c = el('input');
    c.type = 'text';
    c.className = 'campo-mote';
    c.maxLength = MOTE_MAX;
    c.value = s.mote ?? '';
    c.placeholder = `${this.especie(s)} (sin mote)`;
    c.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') c.blur(); });
    c.addEventListener('change', () => {
      const mote = limpiarMote(c.value);
      if (c.value.trim() && !mote) { c.value = s.mote ?? ''; this.mostrar('Ese mote no se puede usar.', true); return; }
      if (mote === (s.mote ?? '')) return;
      if (this.historia) { this.enviar({ t: 'mote', i: this.actual.indexOf(s), mote }); return; } // lo guarda el servidor y vuelve con equipo_ok
      if (mote) s.mote = mote; else delete s.mote;
      this.cambio();
      this.pintar();
    });
    return c;
  }

  // El INSPECTOR de los MOTES: ese POKéMON, listo para escribir
  pedirMote(i) {
    this.pestana = 'datos';
    this.sel = i;
    this.movSel = this.porAprender = null;
    this.pintar();
    const c = this.contenido?.querySelector('.campo-mote');
    c?.focus();
    c?.select();
  }

  // ---- Características: las de verdad (con su naturaleza, IV y EV)
  pintar_stats(c, s) {
    const e = this.datos.especies[s.especie], libre = !this.historia;
    if (!ivsValidos(s.ivs)) s.ivs = [...IVS_MAX];
    if (!evsValidos(s.evs)) s.evs = [...SIN_EVS];
    const ef = efectoNaturaleza(s.naturaleza);
    const tabla = el('div', 'stats-pk');
    tabla.append(el('span'), el('span'), el('span', 'cab', 'Base'), el('span', 'cab', 'IV'), el('span', 'cab', 'EV'));
    const valores = [], pie = el('p', 'pie-stats');
    const refrescar = () => {
      const r = calcularStats(e.b, s.nivel, s.ivs, s.evs, s.naturaleza);
      STATS.forEach((k, n) => { valores[n].textContent = String(r[k]); });
      pie.textContent = `${describirNaturaleza(s.naturaleza)} · EV repartidos: ${s.evs.reduce((a, b) => a + b, 0)}/${MAX_EV_TOTAL}`;
    };
    const campo = (lista, n, max) => {
      if (!libre) return el('span', 'chico', String(s[lista][n]));
      const x = el('input');
      x.type = 'number'; x.min = '0'; x.max = String(max); x.step = lista === 'evs' ? '4' : '1';
      x.value = String(s[lista][n]);
      x.setAttribute('aria-label', `${lista === 'ivs' ? 'IV' : 'EV'} de ${NOMBRE_STAT[n]}`);
      x.addEventListener('change', () => {
        let v = Math.round(Number(x.value));
        if (!Number.isFinite(v)) v = 0;
        v = Math.max(0, Math.min(max, v));
        if (lista === 'evs') v = Math.min(v, MAX_EV_TOTAL - s.evs.reduce((a, b, k) => a + (k === n ? 0 : b), 0)); // sin pasarse de 510
        s[lista][n] = v;
        x.value = String(v);
        refrescar();
        this.cambio();
        this.repintarLista();
      });
      return x;
    };
    STATS.forEach((_, n) => {
      const valor = el('span', 'valor');
      valores.push(valor);
      const pista = barra(`pista${e.b[n] >= 100 ? ' alta' : e.b[n] < 60 ? ' baja' : ''}`, e.b[n] / 180);
      pista.title = `Base ${e.b[n]}`;
      tabla.append(el('span', `nombre-stat${ef?.sube === n ? ' sube' : ef?.baja === n ? ' baja' : ''}`, NOMBRE_STAT[n]), valor, pista, campo('ivs', n, MAX_IV), campo('evs', n, MAX_EV));
    });
    refrescar();
    c.append(tabla, pie, el('p', 'nota pie-stats', libre
      ? `IV de 0 a ${MAX_IV}. EV hasta ${MAX_EV} por característica y ${MAX_EV_TOTAL} en total.`
      : 'Al vencer a otros Pokémon los tuyos ganan experiencia y EV.'));
  }

  // ---- Concurso: su condición, sus CINTAS y los POKéCUBOS (publico/concurso.js)
  pintar_concurso(c, s) {
    if (!this.cubos) { this.cubos = []; this.enviar({ t: 'concurso', accion: 'cubos' }); }
    pintarCondicion(c, s, this.cubos, {
      dar: (k) => this.enviar({ t: 'concurso', accion: 'dar', i: this.actual.indexOf(s), c: k }), tirar: (k) => this.enviar({ t: 'concurso', accion: 'tirar', c: k }),
    });
  }

  recibirCubos(m) {
    this.cubos = (Array.isArray(m.cubos) ? m.cubos : []).slice(0, MAX_CUBOS).filter(cuboValido);
    if (this.abierto && this.datos && this.pestana === 'concurso') this.pintar();
    if (typeof m.dice === 'string') this.mostrar(m.dice.slice(0, 160));
  }

  // ---- Movimientos: los que sabe y los que puede aprender ahora (por nivel o con tus MT)
  pintar_movs(c, s) {
    const d = this.datos, opciones = this.reglas.opciones(s, this.bolsa);
    const origen = (m) => {
      const o = opciones.get(m);
      if (!o) return '';
      return o.mt !== undefined ? this.nombreObj(o.mt) : o.nivel > 0 ? `Nv. ${o.nivel}` : 'Evol.';
    };
    const sabe = el('div', 'columna'), puede = el('div', 'columna');
    sabe.append(el('h3', 'titulo-seccion', `Sabe (${s.movimientos.length}/${MAX_MOVS})`));
    if (this.porAprender !== null) {
      sabe.append(el('p', 'aviso-mov', `¿Cuál olvida para aprender ${this.nombreMov(this.porAprender)}? Elígelo aquí abajo (Esc: ninguno).`));
    }
    // la ficha del movimiento que señalas (o el elegido): clase, potencia, precisión, PP y la descripción de la ROM
    const detalle = el('div', 'detalle-mov');
    detalle.setAttribute('aria-live', 'polite');
    const mirar = (mov) => this.pintarDetalleMov(detalle, mov);
    s.movimientos.forEach((m, k) => sabe.append(barraMov(conPP(d.movs[m], s, m), { origen: origen(m), alClic: () => this.tocarSabido(s, k), clase: k === this.movSel ? ' elegido' : '', alMirar: mirar })));
    for (let k = s.movimientos.length; k < MAX_MOVS; k++) sabe.append(el('div', 'mov hueco', 'Vacío'));
    const acciones = el('div', 'acciones-mov');
    const olvidar = boton('Olvidar', () => this.olvidar(s), 'boton chico peligro');
    const subir = boton('Subir', () => this.moverMov(s, -1), 'boton chico gris'), bajar = boton('Bajar', () => this.moverMov(s, 1), 'boton chico gris');
    const hay = this.movSel !== null && this.movSel < s.movimientos.length;
    olvidar.disabled = !hay || s.movimientos.length <= 1;
    subir.disabled = !hay || this.movSel === 0;
    bajar.disabled = !hay || this.movSel >= s.movimientos.length - 1;
    acciones.append(olvidar, subir, bajar);
    const visto = this.porAprender ?? s.movimientos[hay ? this.movSel : 0];
    mirar(conPP(d.movs[visto], s, visto));
    sabe.append(acciones, detalle, el('p', 'nota', 'Como en el juego: lo que aprende por nivel lo puede recordar cuando quieras; lo demás, con su MT. Pasa el ratón por un movimiento para ver qué hace.'));
    // lo que puede aprender ahora: primero por nivel, luego con MT
    const lista = [...opciones].filter(([m]) => !s.movimientos.includes(m) && d.movs[m])
      .sort(([, a], [, b]) => (a.mt !== undefined) - (b.mt !== undefined) || (a.nivel ?? 0) - (b.nivel ?? 0) || (a.mt ?? 0) - (b.mt ?? 0));
    puede.append(el('h3', 'titulo-seccion', `Puede aprender (${lista.length})`));
    for (const [m] of lista) puede.append(barraMov(d.movs[m], { origen: origen(m), alClic: () => this.aprender(s, m), clase: m === this.porAprender ? ' elegido' : '', alMirar: mirar }));
    if (!lista.length) puede.append(el('p', 'vacio', 'Por ahora ya sabe todo lo que puede aprender.'));
    // lo que viene: al subir de nivel y con MT que todavía no tienes
    const proximos = this.reglas.porNivel(s.especie).filter(([m, nv]) => nv > s.nivel && d.movs[m] && !opciones.has(m))
      .filter(([m], k, l) => l.findIndex(([x]) => x === m) === k).sort((a, b) => a[1] - b[1]).slice(0, 6);
    if (proximos.length) {
      puede.append(el('h3', 'titulo-seccion', 'Al subir de nivel'));
      for (const [m, nv] of proximos) puede.append(barraMov(d.movs[m], { origen: `Nv. ${nv}`, clase: ' apagado', alMirar: mirar }));
    }
    if (this.historia) {
      const faltan = [...this.reglas.deMT(s.especie, null)].filter(([m]) => !opciones.has(m) && d.movs[m]).sort((a, b) => a[1] - b[1]);
      if (faltan.length) {
        puede.append(el('h3', 'titulo-seccion', 'Con MT que no tienes'));
        for (const [m, obj] of faltan) puede.append(barraMov(d.movs[m], { origen: this.nombreObj(obj), clase: ' apagado', alMirar: mirar }));
      }
    }
    const dos = el('div', 'movs-pk');
    dos.append(sabe, puede);
    c.append(dos);
  }

  // La ficha de un movimiento: tipo y nombre, sus cifras y la descripción de la ROM
  pintarDetalleMov(caja, mov) {
    const f = fichaMov(mov);
    if (!f) { caja.replaceChildren(el('p', 'suave', 'Pasa el ratón por un movimiento para ver qué hace.')); return; }
    const cabeza = el('div', 'cabeza-mov');
    cabeza.append(insigniaTipo(Number.isInteger(mov.t) && mov.t >= 0 && mov.t <= 18 ? mov.t : 0), el('b', 'nombre', f.nombre));
    const cifras = [f.clase, `Potencia ${f.potencia}`, `Precisión ${f.precision}`];
    if (f.pp) cifras.push(`PP ${mov.ppTexto ?? f.pp}`);
    if (f.prioridad) cifras.push(`Prioridad ${f.prioridad}`);
    if (f.contacto) cifras.push('Hace contacto');
    caja.replaceChildren(cabeza, el('p', 'cifras', cifras.join(' · ')), el('p', 'texto', f.descripcion || 'Sin descripción.'));
  }

  tocarSabido(s, k) {
    if (this.porAprender !== null) { // este es el que olvida
      const viejo = s.movimientos[k], nuevo = this.porAprender;
      s.movimientos[k] = nuevo;
      this.porAprender = this.movSel = null;
      this.cambio(`${this.nombre(s)} olvidó ${this.nombreMov(viejo)} y aprendió ${this.nombreMov(nuevo)}.`);
    } else this.movSel = this.movSel === k ? null : k;
    this.pintar();
  }

  aprender(s, m) {
    if (s.movimientos.includes(m)) return;
    if (s.movimientos.length < MAX_MOVS) {
      s.movimientos.push(m);
      this.cambio(`${this.nombre(s)} aprendió ${this.nombreMov(m)}.`);
    } else if (this.movSel !== null && this.movSel < s.movimientos.length) { // ya habías elegido cuál cambiar
      const viejo = s.movimientos[this.movSel];
      s.movimientos[this.movSel] = m;
      this.movSel = null;
      this.cambio(`${this.nombre(s)} olvidó ${this.nombreMov(viejo)} y aprendió ${this.nombreMov(m)}.`);
    } else this.porAprender = this.porAprender === m ? null : m;
    this.pintar();
  }

  olvidar(s) {
    if (this.movSel === null || s.movimientos.length <= 1) return;
    const [viejo] = s.movimientos.splice(this.movSel, 1);
    this.movSel = null;
    this.cambio(`${this.nombre(s)} olvidó ${this.nombreMov(viejo)}.`);
    this.pintar();
  }

  moverMov(s, d) {
    const a = this.movSel, b = a + d;
    if (a === null || b < 0 || b >= s.movimientos.length) return;
    [s.movimientos[a], s.movimientos[b]] = [s.movimientos[b], s.movimientos[a]];
    this.movSel = b;
    this.cambio();
    this.pintar();
  }

  // ---- Caja (la historia): lo que atrapas con el equipo lleno
  pintar_caja(c, s) {
    c.append(boton('GUARDERÍA: criar POKéMON', () => this.enviar({ t: 'guarderia', accion: 'abrir' }), 'boton abrir-guarderia'));
    const d = this.datos;
    if (!this.caja.length) c.append(el('p', 'vacio', 'La caja está vacía. Lo que atrapes con el equipo lleno llega aquí.'));
    else {
      const rejilla = el('div', 'caja-pk');
      this.caja.forEach((p, i) => {
        const b = boton('', () => { this.cajaSel = this.cajaSel === i ? null : i; this.pintar(); }, `celda-caja${i === this.cajaSel ? ' elegida' : ''}`);
        b.append(iconoPk(p.especie, p.shiny), el('span', 'nv', String(p.nivel)));
        const brilla = marcaShiny(p);
        if (brilla) b.append(brilla);
        b.title = `${this.nombre(p)}${p.shiny === true ? ' (shiny)' : ''} · Nv. ${p.nivel}`;
        b.setAttribute('aria-label', b.title);
        rejilla.append(b);
      });
      c.append(rejilla);
    }
    const detalle = el('div', 'detalle-caja');
    const p = this.cajaSel !== null ? this.caja[this.cajaSel] : null;
    if (p) {
      const quien = el('div', 'quien');
      quien.append(el('p', null, `${this.nombre(p)} · Nv. ${p.nivel}`), tiposDe(d.especies[p.especie]?.t));
      const sacar = boton('Al equipo', () => this.deLaCaja(this.cajaSel, -1), 'boton primario');
      sacar.disabled = this.actual.length >= MAX;
      sacar.title = sacar.disabled ? 'Tu equipo ya tiene seis: cámbialo por uno.' : '';
      detalle.append(quien, botonFicha(p, () => ({ ...d, movimientos: d.movs })), sacar);
      if (s) detalle.append(boton(`Cambiar por ${this.nombre(s)}`, () => this.deLaCaja(this.cajaSel, this.sel)));
    } else if (this.caja.length) detalle.append(el('p', 'nota quien', 'Elige uno de la caja para sacarlo o cambiarlo por el que tienes elegido a la izquierda.'));
    if (s) {
      const guardar = boton(`Guardar a ${this.nombre(s)}`, () => this.aLaCaja(this.sel), 'boton gris');
      guardar.disabled = this.actual.length <= 1;
      detalle.append(guardar);
    }
    c.append(detalle, el('p', 'nota pie-stats', 'En la caja descansan: al sacarlos vuelven con todos sus PS.'));
  }

  // Lo que quedaba por guardar se manda antes: el servidor contesta con el equipo entero
  aLaCaja(i) {
    if (this.reloj) this.guardar();
    this.mostrar('Moviendo...');
    this.enviar({ t: 'caja', guardar: true, i });
  }

  deLaCaja(i, por) {
    if (this.reloj) this.guardar();
    this.mostrar('Moviendo...');
    this.enviar({ t: 'caja', i, por });
  }

  // ------------------------------------------------------------ cambiar el equipo (de invitado)

  mover(d) {
    const a = this.sel, b = a + d;
    if (b < 0 || b >= this.actual.length) return;
    [this.actual[a], this.actual[b]] = [this.actual[b], this.actual[a]];
    if (this.sigue === a) this.sigue = b; else if (this.sigue === b) this.sigue = a; // el que te sigue es el mismo
    this.sel = b;
    this.cambio();
    this.pintar();
  }

  nuevo(sp, nivel = 50) {
    const e = this.datos.especies[sp];
    const s = { especie: sp, nivel, movimientos: this.reglas.ultimos(sp, nivel), habilidad: 0, objeto: 0, tera: e.t[0], naturaleza: 0, ivs: [...IVS_MAX], evs: [...SIN_EVS] };
    this.ajustarExp(s);
    return s;
  }

  agregar() {
    if (this.historia || this.actual.length >= MAX) return;
    const d = this.datos;
    const sp = d.porEtiqueta.get('pikachu') ?? [...d.etiquetaDe.keys()][0];
    this.actual.push(this.nuevo(sp));
    this.sel = this.actual.length - 1;
    this.pestana = 'datos';
    this.movSel = this.porAprender = null;
    this.cambio('Escribe el nombre del Pokémon que quieras en «Especie».');
    this.pintar();
  }

  cambiarEspecie(s, sp) {
    const e = this.datos.especies[sp];
    Object.assign(s, { especie: sp, habilidad: 0, tera: e.t[0], exp: undefined });
    delete s.shiny; // otro Pokémon (el editor libre): ya no es el shiny que tenías
    this.ajustarExp(s);
    const legales = this.reglas.legales(s, null);
    s.movimientos = s.movimientos.filter((m) => legales.has(m));
    for (const m of this.reglas.ultimos(sp, s.nivel).reverse()) if (s.movimientos.length < MAX_MOVS && !s.movimientos.includes(m)) s.movimientos.push(m);
    this.movSel = this.porAprender = null;
    this.cambio();
    this.pintar();
  }

  volverAlInicial() {
    if (this.historia || !this.inicial.length) return;
    this.actual = this.inicial.map(copiaSet);
    this.sel = 0;
    this.movSel = this.porAprender = null;
    this.cambio('Volviste al equipo inicial.');
    this.pintar();
  }
}
